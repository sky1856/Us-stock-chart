// TT1 — 1막 정예·보스 3D 실루엣 파츠 스탠다드 (v4.6 물리·VFX 테스트실 연동 규격 제안)
// 순수 ES module: DOM 없음, Math.random 없음, 입력→반환만. 오염 입력은 fail-closed 거부.
// 피의 황야·카타콤 정예/보스의 뿔·갑각·무기·망토 앵커 규격 데이터/팩토리다.
// 소켓·본 이름은 제안 표기이며 본편 실제 이름과 대조해 매핑해야 한다.
// 숫자는 전부 테스트 가설이며 본편 통합·실렌더·물리 판정·실기기 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'catalog-and-validation-tests-only',
  integration: 'not-verified-main-game-socket-and-bone-names-need-mapping',
  render: 'not-verified-no-real-load-or-render',
  physics: 'not-verified-no-real-physics-or-vfx-testbed-run',
  device: 'not-verified-no-real-device',
});
export const SPEC_VERSION = 'v4.6-proposal';

// 본편 act_boss_3d_kit.js 대조: 1막 보스는 blood_lord(피의 군주)다.
export const CREATURES = Object.freeze({
  blood_lord: Object.freeze({ name: '피의 군주', tier: 'boss', zoneId: 'blood_wastes' }),
  gore_brute: Object.freeze({ name: '피투성이 거한', tier: 'elite', zoneId: 'blood_wastes' }),
  catacomb_warden: Object.freeze({ name: '카타콤 파수꾼', tier: 'elite', zoneId: 'catacombs' }),
});
export const CREATURE_IDS = Object.freeze(Object.keys(CREATURES));
export const ZONE_IDS = Object.freeze(['blood_wastes', 'catacombs']);
export const PART_KINDS = Object.freeze(['horn', 'carapace', 'weapon', 'mantle']);

// 파츠 종류별 앵커 소켓·본 제안. 종류와 어긋난 소켓/본은 거부한다.
export const KIND_ANCHORS = Object.freeze({
  horn: Object.freeze({ socket: 'HornSocket', bone: 'head', proposed: true }),
  carapace: Object.freeze({ socket: 'CarapaceSocket', bone: 'spine', proposed: true }),
  weapon: Object.freeze({ socket: 'WeaponSocketR', bone: 'hand_r', proposed: true }),
  mantle: Object.freeze({ socket: 'MantleSocket', bone: 'back', proposed: true }),
});
export const COLLIDER_SHAPES = Object.freeze(['sphere', 'capsule', 'box']);
export const VFX_ANCHOR_TAGS = Object.freeze([
  'vfx_horn_ember', 'vfx_carapace_dust', 'vfx_weapon_trail', 'vfx_mantle_smoke',
]);
export const KIND_VFX_TAG = Object.freeze({
  horn: 'vfx_horn_ember', carapace: 'vfx_carapace_dust',
  weapon: 'vfx_weapon_trail', mantle: 'vfx_mantle_smoke',
});
export const AURA_TAGS = Object.freeze(['aura_blood_lord_mantle']);
export const EXISTING_SMOOTHING_TAGS = Object.freeze(['smooth_armor', 'smooth_cloth']);
export const PROPOSED_SMOOTHING_TAGS = Object.freeze(['smooth_monster_rim']);
export const STD_CODE_PATTERN = /^STD_[A-Z]+_[A-Z0-9_]+$/;

// 실제 규모 상한(테스트 가설). 모바일은 전 축 desktop(near) 이하 + 절대 상한 이하.
export const PART_LIMITS = Object.freeze({
  nearTris: 8000, nearVerts: 6000, nearMeshes: 6,
  mobileTris: 3000, mobileVerts: 2400, mobileMeshes: 4,
  widthM: 4, depthM: 4, heightM: 4,
  offsetM: 2.5, scaleMin: 0.5, scaleMax: 1.5,
  attachRadiusMinM: 0.05, attachRadiusMaxM: 1.5,
  massKg: 80, colliderRadiusM: 2, detachImpulseNs: 500,
  planNearTris: 20000, planMobileTris: 8000, planMobileMeshes: 12,
});

const CREATURE_SET = new Set(CREATURE_IDS);
const KIND_SET = new Set(PART_KINDS);
const SHAPE_SET = new Set(COLLIDER_SHAPES);
const AURA_SET = new Set(AURA_TAGS);
const SMOOTHING_SET = new Set([...EXISTING_SMOOTHING_TAGS, ...PROPOSED_SMOOTHING_TAGS]);

function part(id, creatureId, kind, name, stdCode, smoothingTag, silhouette, anchor, physics, auraTag, lod) {
  return Object.freeze({
    id, creatureId, kind, name, stdCode, smoothingTag,
    silhouette: Object.freeze(silhouette),
    anchor: Object.freeze({
      socket: KIND_ANCHORS[kind].socket, bone: KIND_ANCHORS[kind].bone,
      offset: Object.freeze(anchor.offset), rotationDeg: Object.freeze(anchor.rotationDeg),
      scale: anchor.scale, attachRadiusM: anchor.attachRadiusM,
    }),
    physics: Object.freeze(physics),
    vfx: Object.freeze({ anchorTag: KIND_VFX_TAG[kind], auraTag }),
    lod: Object.freeze({
      near: Object.freeze(lod.near), mid: Object.freeze(lod.mid),
      far: Object.freeze(lod.far), mobile: Object.freeze(lod.mobile),
    }),
  });
}
const L = (nt, nv, nm, mt, mv, mm) => ({
  near: { tris: nt, verts: nv, meshes: nm },
  mid: { tris: Math.floor(nt / 2), verts: Math.floor(nv / 2), meshes: Math.max(1, nm - 1) },
  far: { tris: Math.floor(nt / 4), verts: Math.floor(nv / 4), meshes: 1 },
  mobile: { tris: mt, verts: mv, meshes: mm },
});

// 개체당 뿔·갑각·무기·망토 1종씩 총 12종. 오라는 보스 망토 1종만 가진다.
export const MONSTER_BOSS_PARTS_TT1 = Object.freeze([
  part('horn_blood_lord_crown', 'blood_lord', 'horn', '피의 군주 왕관뿔', 'STD_HORN_BLOOD_CROWN', 'smooth_monster_rim',
    { widthM: 1.1, depthM: 0.5, heightM: 0.7 }, { offset: [0, 0.32, 0], rotationDeg: [0, 0, 0], scale: 1.1, attachRadiusM: 0.42 },
    { massKg: 6, colliderShape: 'capsule', colliderRadiusM: 0.4, breakable: true, detachImpulseNs: 180 }, null, L(4200, 3200, 4, 1600, 1200, 3)),
  part('carapace_blood_lord_plate', 'blood_lord', 'carapace', '피의 군주 흉갑각', 'STD_CARAPACE_BLOOD_PLATE', 'smooth_armor',
    { widthM: 1.4, depthM: 0.7, heightM: 1.2 }, { offset: [0, 0.1, 0.08], rotationDeg: [4, 0, 0], scale: 1.1, attachRadiusM: 0.6 },
    { massKg: 22, colliderShape: 'box', colliderRadiusM: 0.75, breakable: false, detachImpulseNs: null }, null, L(6500, 4900, 5, 2400, 1800, 4)),
  part('weapon_blood_lord_greatsword', 'blood_lord', 'weapon', '피의 군주 대검', 'STD_WEAPON_BLOOD_GREATSWORD', 'smooth_armor',
    { widthM: 0.35, depthM: 0.12, heightM: 2.2 }, { offset: [0.05, 0, 0], rotationDeg: [0, 0, -90], scale: 1.15, attachRadiusM: 0.16 },
    { massKg: 14, colliderShape: 'capsule', colliderRadiusM: 0.18, breakable: false, detachImpulseNs: null }, null, L(3800, 2900, 3, 1500, 1150, 2)),
  part('mantle_blood_lord_cloak', 'blood_lord', 'mantle', '피의 군주 망토', 'STD_MANTLE_BLOOD_CLOAK', 'smooth_cloth',
    { widthM: 1.5, depthM: 0.6, heightM: 2.4 }, { offset: [0, -0.1, -0.35], rotationDeg: [10, 0, 0], scale: 1.1, attachRadiusM: 0.55 },
    { massKg: 4, colliderShape: 'box', colliderRadiusM: 0.8, breakable: true, detachImpulseNs: 90 }, 'aura_blood_lord_mantle', L(3000, 2300, 3, 1200, 900, 2)),
  part('horn_gore_brute_tusks', 'gore_brute', 'horn', '거한 엄니뿔', 'STD_HORN_GORE_TUSKS', 'smooth_monster_rim',
    { widthM: 0.9, depthM: 0.45, heightM: 0.55 }, { offset: [0, 0.24, 0.05], rotationDeg: [-6, 0, 0], scale: 1, attachRadiusM: 0.35 },
    { massKg: 5, colliderShape: 'capsule', colliderRadiusM: 0.35, breakable: true, detachImpulseNs: 140 }, null, L(3200, 2400, 4, 1300, 1000, 3)),
  part('carapace_gore_brute_hide', 'gore_brute', 'carapace', '거한 등갑각', 'STD_CARAPACE_GORE_HIDE', 'smooth_armor',
    { widthM: 1.3, depthM: 0.8, heightM: 1.1 }, { offset: [0, 0.05, -0.05], rotationDeg: [8, 0, 0], scale: 1, attachRadiusM: 0.55 },
    { massKg: 18, colliderShape: 'box', colliderRadiusM: 0.7, breakable: false, detachImpulseNs: null }, null, L(5200, 4000, 5, 2000, 1550, 3)),
  part('weapon_gore_brute_cleaver', 'gore_brute', 'weapon', '거한 도축칼', 'STD_WEAPON_GORE_CLEAVER', 'smooth_armor',
    { widthM: 0.4, depthM: 0.1, heightM: 1.4 }, { offset: [0.04, 0, 0], rotationDeg: [0, 0, -80], scale: 1, attachRadiusM: 0.14 },
    { massKg: 9, colliderShape: 'box', colliderRadiusM: 0.3, breakable: false, detachImpulseNs: null }, null, L(2800, 2100, 3, 1150, 880, 2)),
  part('mantle_gore_brute_rags', 'gore_brute', 'mantle', '거한 누더기 망토', 'STD_MANTLE_GORE_RAGS', 'smooth_cloth',
    { widthM: 1.2, depthM: 0.5, heightM: 1.8 }, { offset: [0, -0.08, -0.3], rotationDeg: [12, 0, 0], scale: 1, attachRadiusM: 0.48 },
    { massKg: 3, colliderShape: 'box', colliderRadiusM: 0.65, breakable: true, detachImpulseNs: 70 }, null, L(2400, 1850, 3, 1000, 760, 2)),
  part('horn_catacomb_warden_antlers', 'catacomb_warden', 'horn', '파수꾼 사슴뿔', 'STD_HORN_CATACOMB_ANTLERS', 'smooth_monster_rim',
    { widthM: 1.3, depthM: 0.4, heightM: 0.9 }, { offset: [0, 0.36, 0], rotationDeg: [0, 0, 0], scale: 1, attachRadiusM: 0.38 },
    { massKg: 4, colliderShape: 'capsule', colliderRadiusM: 0.5, breakable: true, detachImpulseNs: 120 }, null, L(3600, 2750, 5, 1450, 1100, 3)),
  part('carapace_catacomb_warden_bone', 'catacomb_warden', 'carapace', '파수꾼 뼈갑각', 'STD_CARAPACE_CATACOMB_BONE', 'smooth_armor',
    { widthM: 1.1, depthM: 0.6, heightM: 1.15 }, { offset: [0, 0.08, 0.04], rotationDeg: [2, 0, 0], scale: 1, attachRadiusM: 0.5 },
    { massKg: 15, colliderShape: 'box', colliderRadiusM: 0.62, breakable: false, detachImpulseNs: null }, null, L(4800, 3650, 5, 1900, 1450, 3)),
  part('weapon_catacomb_warden_halberd', 'catacomb_warden', 'weapon', '파수꾼 미늘창', 'STD_WEAPON_CATACOMB_HALBERD', 'smooth_armor',
    { widthM: 0.3, depthM: 0.1, heightM: 2.4 }, { offset: [0.05, 0, 0], rotationDeg: [0, 0, -90], scale: 1, attachRadiusM: 0.13 },
    { massKg: 8, colliderShape: 'capsule', colliderRadiusM: 0.15, breakable: false, detachImpulseNs: null }, null, L(3000, 2300, 3, 1250, 950, 2)),
  part('mantle_catacomb_warden_shroud', 'catacomb_warden', 'mantle', '파수꾼 수의 망토', 'STD_MANTLE_CATACOMB_SHROUD', 'smooth_cloth',
    { widthM: 1.25, depthM: 0.55, heightM: 2.1 }, { offset: [0, -0.1, -0.32], rotationDeg: [9, 0, 0], scale: 1, attachRadiusM: 0.5 },
    { massKg: 2.5, colliderShape: 'box', colliderRadiusM: 0.7, breakable: true, detachImpulseNs: 60 }, null, L(2600, 2000, 3, 1100, 840, 2)),
]);

// descriptor 스냅샷: getter를 실행하지 않고 데이터 속성만 읽는다. 오염 입력은 null.
function snapshot(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const own = Object.keys(value);
  if (own.length !== keys.length || !keys.every((k) => own.includes(k))) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !('value' in d)) return null;
    out[k] = d.value;
  }
  return out;
}
function denseArray(value) {
  if (!Array.isArray(value)) return null;
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !('value' in d)) return null;
  }
  return value;
}
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
function vec3(v, maxAbs) {
  const a = denseArray(v);
  return !!a && a.length === 3 && a.every((n) => isNum(n) && Math.abs(n) <= maxAbs);
}

const PART_KEYS = ['id', 'creatureId', 'kind', 'name', 'stdCode', 'smoothingTag', 'silhouette', 'anchor', 'physics', 'vfx', 'lod'];
export function validatePart(input) {
  const errors = [];
  const p = snapshot(input, PART_KEYS);
  if (!p) return { ok: false, errors: ['part:not-plain-exact-keys'] };
  if (typeof p.id !== 'string' || !/^[a-z][a-z0-9_]+$/.test(p.id)) errors.push('id:invalid');
  if (!CREATURE_SET.has(p.creatureId)) errors.push('creatureId:unregistered');
  if (!KIND_SET.has(p.kind)) errors.push('kind:unregistered');
  if (typeof p.name !== 'string' || !p.name.trim()) errors.push('name:invalid');
  if (typeof p.stdCode !== 'string' || !STD_CODE_PATTERN.test(p.stdCode)) errors.push('stdCode:invalid');
  if (!SMOOTHING_SET.has(p.smoothingTag)) errors.push('smoothingTag:unregistered');

  const sil = snapshot(p.silhouette, ['widthM', 'depthM', 'heightM']);
  if (!sil) errors.push('silhouette:invalid');
  else for (const k of ['widthM', 'depthM', 'heightM']) {
    if (!isNum(sil[k]) || sil[k] <= 0 || sil[k] > PART_LIMITS[k]) errors.push(`silhouette.${k}:out-of-range`);
  }

  const anchor = snapshot(p.anchor, ['socket', 'bone', 'offset', 'rotationDeg', 'scale', 'attachRadiusM']);
  if (!anchor) errors.push('anchor:invalid');
  else {
    if (KIND_SET.has(p.kind)) {
      if (anchor.socket !== KIND_ANCHORS[p.kind].socket) errors.push('anchor.socket:kind-mismatch');
      if (anchor.bone !== KIND_ANCHORS[p.kind].bone) errors.push('anchor.bone:kind-mismatch');
    }
    if (!vec3(anchor.offset, PART_LIMITS.offsetM)) errors.push('anchor.offset:invalid');
    if (!vec3(anchor.rotationDeg, 180)) errors.push('anchor.rotationDeg:invalid');
    if (!isNum(anchor.scale) || anchor.scale < PART_LIMITS.scaleMin || anchor.scale > PART_LIMITS.scaleMax) errors.push('anchor.scale:out-of-range');
    if (!isNum(anchor.attachRadiusM) || anchor.attachRadiusM < PART_LIMITS.attachRadiusMinM || anchor.attachRadiusM > PART_LIMITS.attachRadiusMaxM) errors.push('anchor.attachRadiusM:out-of-range');
  }

  const phys = snapshot(p.physics, ['massKg', 'colliderShape', 'colliderRadiusM', 'breakable', 'detachImpulseNs']);
  if (!phys) errors.push('physics:invalid');
  else {
    if (!isNum(phys.massKg) || phys.massKg <= 0 || phys.massKg > PART_LIMITS.massKg) errors.push('physics.massKg:out-of-range');
    if (!SHAPE_SET.has(phys.colliderShape)) errors.push('physics.colliderShape:unregistered');
    if (!isNum(phys.colliderRadiusM) || phys.colliderRadiusM <= 0 || phys.colliderRadiusM > PART_LIMITS.colliderRadiusM) errors.push('physics.colliderRadiusM:out-of-range');
    if (typeof phys.breakable !== 'boolean') errors.push('physics.breakable:invalid');
    else if (phys.breakable) {
      if (!isNum(phys.detachImpulseNs) || phys.detachImpulseNs <= 0 || phys.detachImpulseNs > PART_LIMITS.detachImpulseNs) errors.push('physics.detachImpulseNs:out-of-range');
    } else if (phys.detachImpulseNs !== null) errors.push('physics.detachImpulseNs:must-be-null-when-unbreakable');
  }

  const vfx = snapshot(p.vfx, ['anchorTag', 'auraTag']);
  if (!vfx) errors.push('vfx:invalid');
  else {
    if (KIND_SET.has(p.kind) && vfx.anchorTag !== KIND_VFX_TAG[p.kind]) errors.push('vfx.anchorTag:kind-mismatch');
    if (vfx.auraTag !== null && !AURA_SET.has(vfx.auraTag)) errors.push('vfx.auraTag:unregistered');
    if (vfx.auraTag !== null && !(p.creatureId === 'blood_lord' && p.kind === 'mantle')) errors.push('vfx.auraTag:only-boss-mantle');
  }

  const lod = snapshot(p.lod, ['near', 'mid', 'far', 'mobile']);
  if (!lod) errors.push('lod:invalid');
  else {
    const tiers = {};
    for (const t of ['near', 'mid', 'far', 'mobile']) {
      tiers[t] = snapshot(lod[t], ['tris', 'verts', 'meshes']);
      if (!tiers[t] || !['tris', 'verts', 'meshes'].every((k) => isPosInt(tiers[t][k]))) errors.push(`lod.${t}:invalid`);
    }
    if (Object.values(tiers).every(Boolean)) {
      if (tiers.near.tris > PART_LIMITS.nearTris || tiers.near.verts > PART_LIMITS.nearVerts || tiers.near.meshes > PART_LIMITS.nearMeshes) errors.push('lod.near:over-cap');
      if (tiers.mobile.tris > PART_LIMITS.mobileTris || tiers.mobile.verts > PART_LIMITS.mobileVerts || tiers.mobile.meshes > PART_LIMITS.mobileMeshes) errors.push('lod.mobile:over-cap');
      for (const k of ['tris', 'verts', 'meshes']) {
        if (tiers.mobile[k] > tiers.near[k]) errors.push(`lod.mobile.${k}:over-desktop`);
        if (!(tiers.near[k] >= tiers.mid[k] && tiers.mid[k] >= tiers.far[k])) errors.push(`lod.${k}:not-monotonic`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = MONSTER_BOSS_PARTS_TT1) {
  const errors = [];
  const arr = denseArray(input);
  if (!arr || arr.length === 0) return { ok: false, errors: ['catalog:empty-or-sparse'] };
  const ids = new Set(); const stdCodes = new Set(); const auras = new Set();
  const byCreatureKind = new Set();
  for (const item of arr) {
    const r = validatePart(item);
    if (!r.ok) { errors.push(...r.errors); continue; }
    if (ids.has(item.id)) errors.push(`id:duplicate:${item.id}`);
    ids.add(item.id);
    if (stdCodes.has(item.stdCode)) errors.push(`stdCode:duplicate:${item.stdCode}`);
    stdCodes.add(item.stdCode);
    const ck = `${item.creatureId}:${item.kind}`;
    if (byCreatureKind.has(ck)) errors.push(`creature-kind:duplicate:${ck}`);
    byCreatureKind.add(ck);
    if (item.vfx.auraTag) {
      if (auras.has(item.vfx.auraTag)) errors.push(`aura:duplicate:${item.vfx.auraTag}`);
      auras.add(item.vfx.auraTag);
    }
  }
  for (const c of CREATURE_IDS) for (const k of PART_KINDS) {
    if (!byCreatureKind.has(`${c}:${k}`)) errors.push(`catalog:missing:${c}:${k}`);
  }
  return { ok: errors.length === 0, errors };
}

export function getPart(id) {
  if (typeof id !== 'string') return null;
  return MONSTER_BOSS_PARTS_TT1.find((p) => p.id === id) || null;
}
export function listParts(filter = {}) {
  const f = snapshot(filter, Object.keys(filter || {}).filter((k) => ['creatureId', 'kind'].includes(k)));
  if (!f) return null;
  if (f.creatureId !== undefined && !CREATURE_SET.has(f.creatureId)) return null;
  if (f.kind !== undefined && !KIND_SET.has(f.kind)) return null;
  return MONSTER_BOSS_PARTS_TT1.filter((p) =>
    (f.creatureId === undefined || p.creatureId === f.creatureId) &&
    (f.kind === undefined || p.kind === f.kind));
}

// 개체 1종의 뿔·갑각·무기·망토 4종 부착 계획. 중복·타 개체·예산 초과는 거부.
export function planAttach(input) {
  const errors = [];
  const req = snapshot(input, ['creatureId', 'partIds']);
  if (!req) return { ok: false, errors: ['request:not-plain-exact-keys'], plan: null };
  if (!CREATURE_SET.has(req.creatureId)) errors.push('creatureId:unregistered');
  const partIds = denseArray(req.partIds);
  if (!partIds || partIds.length !== PART_KINDS.length) errors.push('partIds:must-be-4');
  const parts = [];
  if (partIds) {
    if (new Set(partIds).size !== partIds.length) errors.push('partIds:duplicate');
    for (const id of partIds) {
      const found = getPart(id);
      if (!found) { errors.push(`partIds:unregistered:${String(id)}`); continue; }
      if (found.creatureId !== req.creatureId) errors.push(`partIds:creature-mismatch:${id}`);
      parts.push(found);
    }
    const kinds = new Set(parts.map((p) => p.kind));
    for (const k of PART_KINDS) if (!kinds.has(k)) errors.push(`plan:missing-kind:${k}`);
  }
  if (errors.length) return { ok: false, errors, plan: null };
  const sum = (tier, k) => parts.reduce((a, p) => a + p.lod[tier][k], 0);
  const budget = {
    nearTris: sum('near', 'tris'), mobileTris: sum('mobile', 'tris'), mobileMeshes: sum('mobile', 'meshes'),
    totalMassKg: parts.reduce((a, p) => a + p.physics.massKg, 0),
  };
  if (budget.nearTris > PART_LIMITS.planNearTris) errors.push('plan:near-tris-over-cap');
  if (budget.mobileTris > PART_LIMITS.planMobileTris) errors.push('plan:mobile-tris-over-cap');
  if (budget.mobileMeshes > PART_LIMITS.planMobileMeshes) errors.push('plan:mobile-meshes-over-cap');
  if (parts.filter((p) => p.vfx.auraTag).length > 1) errors.push('plan:aura-over-1');
  if (errors.length) return { ok: false, errors, plan: null };
  return {
    ok: true, errors: [],
    plan: Object.freeze({
      creatureId: req.creatureId, zoneId: CREATURES[req.creatureId].zoneId,
      tier: CREATURES[req.creatureId].tier,
      attachments: Object.freeze(parts.map((p) => Object.freeze({
        partId: p.id, kind: p.kind, socket: p.anchor.socket, bone: p.anchor.bone,
        vfxAnchorTag: p.vfx.anchorTag, auraTag: p.vfx.auraTag,
      }))),
      budget: Object.freeze(budget),
      verification: VERIFICATION_LEVELS,
    }),
  };
}
