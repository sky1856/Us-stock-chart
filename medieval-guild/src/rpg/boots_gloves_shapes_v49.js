// QQQ4 — 장갑·장화 각 4종(천·가죽·강철 건틀릿·전설 룬 건틀릿/그리브) 파츠·금속 반사 (v4.9 규격 제안)
// 순수 ES module: DOM 없음, 무작위 없음, 입력→반환만. 오염 입력은 fail-closed 거부.
// 숫자는 전부 테스트 가설이며 본편 통합·실렌더·장착 판정·실기기 성능은 미검증이다.
// 소켓 이름은 제안 표기다: 본편 실제 소켓명(hands/feet 칸)과 대조해 매핑해야 하며,
// 이 모듈만으로 장착·반사 렌더가 된다고 주장하지 않는다. 좌우 쌍(pair) 대칭을 검증한다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'catalog-and-validation-tests-only',
  integration: 'not-verified-main-game-socket-names-need-mapping',
  render: 'not-verified-no-real-load-or-render',
  device: 'not-verified-no-real-device',
});

export const ITEM_KINDS = Object.freeze(['gloves', 'boots']);
export const MATERIALS = Object.freeze(['cloth', 'leather', 'steel', 'rune']);
export const GRADES = Object.freeze(['common', 'rare', 'epic', 'legendary']);

// 소재↔등급 1:1 고정. 천=일반, 가죽=희귀, 강철=영웅, 룬=전설. 어긋나면 거부.
export const MATERIAL_GRADE = Object.freeze({
  cloth: 'common', leather: 'rare', steel: 'epic', rune: 'legendary',
});
export const MATERIAL_LABELS = Object.freeze({
  cloth: '천', leather: '가죽', steel: '강철', rune: '룬',
});
export const KIND_LABELS = Object.freeze({ gloves: '장갑', boots: '장화' });

// 장착 칸·소켓 제안. 장갑=hands 칸 좌/우 손 소켓, 장화=feet 칸 좌/우 발 소켓.
export const KIND_SOCKETS = Object.freeze({
  gloves: Object.freeze({ slot: 'hands', sockets: Object.freeze(['HandSocketL', 'HandSocketR']), proposed: true }),
  boots: Object.freeze({ slot: 'feet', sockets: Object.freeze(['FootSocketL', 'FootSocketR']), proposed: true }),
});

// 파츠 구성요소 허용 목록(종류별). 미등록·중복 구성요소는 거부한다.
export const PART_COMPONENTS = Object.freeze({
  gloves: Object.freeze(['cuff', 'palm', 'fingers', 'thumb', 'knuckle_plate', 'wrist_strap', 'rune_inlay']),
  boots: Object.freeze(['shaft', 'toe_cap', 'sole', 'heel', 'shin_plate', 'ankle_strap', 'rune_inlay']),
});
export const COMPONENT_LABELS = Object.freeze({
  cuff: '손목 커프', palm: '손바닥', fingers: '손가락', thumb: '엄지',
  knuckle_plate: '너클 플레이트', wrist_strap: '손목 끈', rune_inlay: '룬 상감',
  shaft: '목통', toe_cap: '앞코', sole: '밑창', heel: '뒤축',
  shin_plate: '정강이 플레이트', ankle_strap: '발목 끈',
});

// 금속 반사 태그. 전설 룬 발광 태그는 rune 소재에서만 허용한다.
export const REFLECT_TAGS = Object.freeze([
  'reflect_matte', 'reflect_satin', 'reflect_polished_steel', 'reflect_rune_glow',
]);
export const MATERIAL_REFLECT_TAG = Object.freeze({
  cloth: 'reflect_matte', leather: 'reflect_satin',
  steel: 'reflect_polished_steel', rune: 'reflect_rune_glow',
});

// 소재별 반사 파라미터 허용 범위(테스트 가설). 금속성·거칠기·환경맵 강도.
export const REFLECT_RANGES = Object.freeze({
  cloth: Object.freeze({ metalness: Object.freeze([0, 0.05]), roughness: Object.freeze([0.8, 1]), envMapIntensity: Object.freeze([0, 0.3]) }),
  leather: Object.freeze({ metalness: Object.freeze([0, 0.15]), roughness: Object.freeze([0.55, 0.85]), envMapIntensity: Object.freeze([0.2, 0.6]) }),
  steel: Object.freeze({ metalness: Object.freeze([0.85, 1]), roughness: Object.freeze([0.2, 0.45]), envMapIntensity: Object.freeze([0.8, 1.5]) }),
  rune: Object.freeze({ metalness: Object.freeze([0.7, 1]), roughness: Object.freeze([0.15, 0.4]), envMapIntensity: Object.freeze([1, 2]) }),
});

// 실제 규모 상한(테스트 가설). 모바일은 전 축 desktop(near) 이하 + 절대 상한 이하.
export const ITEM_LIMITS = Object.freeze({
  nearTris: 4000, nearVerts: 3000, nearMeshes: 10,
  mobileTris: 1600, mobileVerts: 1200, mobileMeshes: 6,
  widthM: 0.6, depthM: 0.6, heightM: 0.7,
  offsetM: 0.4, scaleMin: 0.5, scaleMax: 1.5,
  maxComponents: 7, maxCatalog: 32,
});

const KIND_SET = new Set(ITEM_KINDS);
const MATERIAL_SET = new Set(MATERIALS);
const GRADE_SET = new Set(GRADES);
const REFLECT_SET = new Set(REFLECT_TAGS);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const ITEM_KEYS = Object.freeze(['id', 'kind', 'name', 'grade', 'material', 'reflectTag',
  'components', 'reflect', 'silhouette', 'pair', 'lod']);
const REFLECT_KEYS = Object.freeze(['metalness', 'roughness', 'envMapIntensity']);
const SILHOUETTE_KEYS = Object.freeze(['widthM', 'depthM', 'heightM']);
const PAIR_KEYS = Object.freeze(['left', 'right']);
const SIDE_KEYS = Object.freeze(['socket', 'offset', 'rotationDeg', 'scale', 'tris']);
const LOD_KEYS = Object.freeze(['near', 'mid', 'far', 'mobile']);
const TIER_KEYS = Object.freeze(['tris', 'verts', 'meshes']);

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function item(id, kind, name, material, components, reflect, silhouette, sideTris, offsetX, lod) {
  const sockets = KIND_SOCKETS[kind].sockets;
  return deepFreeze({
    id, kind, name,
    grade: MATERIAL_GRADE[material],
    material,
    reflectTag: MATERIAL_REFLECT_TAG[material],
    components: [...components],
    reflect: { ...reflect },
    silhouette: { ...silhouette },
    // 좌우 쌍: x 오프셋·z 회전만 거울 대칭, 나머지 동일해야 한다.
    pair: {
      left: { socket: sockets[0], offset: [-offsetX, 0, 0], rotationDeg: [0, 0, -4], scale: 1, tris: sideTris },
      right: { socket: sockets[1], offset: [offsetX, 0, 0], rotationDeg: [0, 0, 4], scale: 1, tris: sideTris },
    },
    lod: {
      near: { ...lod.near }, mid: { ...lod.mid },
      far: { ...lod.far }, mobile: { ...lod.mobile },
    },
  });
}

// 장갑 4종 + 장화 4종 = 8종. 전설은 룬 건틀릿·룬 그리브 2종뿐이다.
export const BOOTS_GLOVES_CATALOG = Object.freeze([
  item('gloves_cloth', 'gloves', '천 장갑', 'cloth',
    ['cuff', 'palm', 'fingers', 'thumb'],
    { metalness: 0, roughness: 0.95, envMapIntensity: 0.1 },
    { widthM: 0.22, depthM: 0.1, heightM: 0.28 }, 350, 0.21,
    { near: { tris: 700, verts: 540, meshes: 4 }, mid: { tris: 380, verts: 300, meshes: 2 }, far: { tris: 160, verts: 130, meshes: 1 }, mobile: { tris: 320, verts: 250, meshes: 2 } }),
  item('gloves_leather', 'gloves', '가죽 장갑', 'leather',
    ['cuff', 'palm', 'fingers', 'thumb', 'wrist_strap'],
    { metalness: 0.05, roughness: 0.7, envMapIntensity: 0.4 },
    { widthM: 0.23, depthM: 0.11, heightM: 0.3 }, 500, 0.21,
    { near: { tris: 1000, verts: 760, meshes: 6 }, mid: { tris: 540, verts: 420, meshes: 4 }, far: { tris: 230, verts: 180, meshes: 2 }, mobile: { tris: 460, verts: 360, meshes: 4 } }),
  item('gloves_steel_gauntlet', 'gloves', '강철 건틀릿', 'steel',
    ['cuff', 'palm', 'fingers', 'thumb', 'knuckle_plate', 'wrist_strap'],
    { metalness: 0.95, roughness: 0.32, envMapIntensity: 1.2 },
    { widthM: 0.26, depthM: 0.14, heightM: 0.36 }, 800, 0.22,
    { near: { tris: 1600, verts: 1220, meshes: 8 }, mid: { tris: 860, verts: 660, meshes: 6 }, far: { tris: 370, verts: 290, meshes: 3 }, mobile: { tris: 720, verts: 550, meshes: 5 } }),
  item('gloves_rune_gauntlet', 'gloves', '전설 룬 건틀릿', 'rune',
    ['cuff', 'palm', 'fingers', 'thumb', 'knuckle_plate', 'wrist_strap', 'rune_inlay'],
    { metalness: 0.9, roughness: 0.25, envMapIntensity: 1.6 },
    { widthM: 0.27, depthM: 0.15, heightM: 0.38 }, 1000, 0.22,
    { near: { tris: 2000, verts: 1520, meshes: 10 }, mid: { tris: 1080, verts: 830, meshes: 7 }, far: { tris: 460, verts: 360, meshes: 3 }, mobile: { tris: 900, verts: 690, meshes: 6 } }),

  item('boots_cloth', 'boots', '천 장화', 'cloth',
    ['shaft', 'toe_cap', 'sole', 'heel'],
    { metalness: 0, roughness: 0.92, envMapIntensity: 0.1 },
    { widthM: 0.24, depthM: 0.32, heightM: 0.34 }, 400, 0.11,
    { near: { tris: 800, verts: 610, meshes: 4 }, mid: { tris: 430, verts: 340, meshes: 2 }, far: { tris: 180, verts: 145, meshes: 1 }, mobile: { tris: 360, verts: 280, meshes: 2 } }),
  item('boots_leather', 'boots', '가죽 장화', 'leather',
    ['shaft', 'toe_cap', 'sole', 'heel', 'ankle_strap'],
    { metalness: 0.05, roughness: 0.65, envMapIntensity: 0.45 },
    { widthM: 0.25, depthM: 0.33, heightM: 0.38 }, 575, 0.11,
    { near: { tris: 1150, verts: 880, meshes: 6 }, mid: { tris: 620, verts: 480, meshes: 4 }, far: { tris: 260, verts: 205, meshes: 2 }, mobile: { tris: 520, verts: 400, meshes: 4 } }),
  item('boots_steel_greaves', 'boots', '강철 그리브', 'steel',
    ['shaft', 'toe_cap', 'sole', 'heel', 'shin_plate', 'ankle_strap'],
    { metalness: 0.95, roughness: 0.3, envMapIntensity: 1.25 },
    { widthM: 0.27, depthM: 0.35, heightM: 0.46 }, 900, 0.12,
    { near: { tris: 1800, verts: 1370, meshes: 8 }, mid: { tris: 970, verts: 745, meshes: 6 }, far: { tris: 410, verts: 320, meshes: 3 }, mobile: { tris: 810, verts: 620, meshes: 5 } }),
  item('boots_rune_greaves', 'boots', '전설 룬 그리브', 'rune',
    ['shaft', 'toe_cap', 'sole', 'heel', 'shin_plate', 'ankle_strap', 'rune_inlay'],
    { metalness: 0.9, roughness: 0.22, envMapIntensity: 1.7 },
    { widthM: 0.28, depthM: 0.36, heightM: 0.48 }, 1100, 0.12,
    { near: { tris: 2200, verts: 1680, meshes: 10 }, mid: { tris: 1190, verts: 915, meshes: 7 }, far: { tris: 500, verts: 390, meshes: 3 }, mobile: { tris: 990, verts: 760, meshes: 6 } }),
]);

// --- fail-closed descriptor 스냅샷: 접근자(getter)는 실행하지 않고 거부한다 ---
function snapshotObject(value, errors, label, allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${label}:not-object`);
    return null;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    errors.push(`${label}:prototype-not-plain`);
    return null;
  }
  // 숨은(non-enumerable) 속성으로 검사를 우회하는 변조도 거부한다.
  if (Object.getOwnPropertyNames(value).length !== Object.keys(value).length
    || Object.getOwnPropertySymbols(value).length > 0) {
    errors.push(`${label}:hidden-property`);
    return null;
  }
  const out = {};
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) { errors.push(`${label}:forbidden-key:${key}`); return null; }
    if (allowedKeys && !allowedKeys.includes(key)) { errors.push(`${label}:unknown-key:${key}`); return null; }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) { errors.push(`${label}:accessor:${key}`); return null; }
    out[key] = desc.value;
  }
  if (allowedKeys) {
    for (const key of allowedKeys) {
      if (!Object.prototype.hasOwnProperty.call(out, key)) errors.push(`${label}:missing-key:${key}`);
    }
  }
  return out;
}

function snapshotArray(value, errors, label, maxLength) {
  if (!Array.isArray(value)) { errors.push(`${label}:not-array`); return null; }
  if (value.length > maxLength) { errors.push(`${label}:too-long`); return null; }
  for (const key of Object.keys(value)) {
    if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length) {
      errors.push(`${label}:extra-key:${key}`);
      return null;
    }
  }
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
function isNonEmptyString(v) { return typeof v === 'string' && v.trim().length > 0 && v.length <= 64; }
function inRange(v, range) { return isFiniteNumber(v) && v >= range[0] && v <= range[1]; }

function validateVec3(value, errors, label, cap) {
  const vec = snapshotArray(value, errors, label, 3);
  if (!vec) return null;
  if (vec.length !== 3 || vec.some((v) => !isFiniteNumber(v) || Math.abs(v) > cap)) {
    errors.push(`${label}:out-of-range`);
    return null;
  }
  return vec;
}

function validateSide(value, errors, label, expectedSocket) {
  const side = snapshotObject(value, errors, label, SIDE_KEYS);
  if (!side) return null;
  if (side.socket !== expectedSocket) errors.push(`${label}:socket-mismatch`);
  const offset = validateVec3(side.offset, errors, `${label}.offset`, ITEM_LIMITS.offsetM);
  const rotation = validateVec3(side.rotationDeg, errors, `${label}.rotationDeg`, 180);
  if (!isFiniteNumber(side.scale) || side.scale < ITEM_LIMITS.scaleMin || side.scale > ITEM_LIMITS.scaleMax) {
    errors.push(`${label}:scale-out-of-range`);
  }
  if (!Number.isInteger(side.tris) || side.tris <= 0 || side.tris > ITEM_LIMITS.nearTris) {
    errors.push(`${label}:tris-invalid`);
  }
  return { ...side, offset, rotationDeg: rotation };
}

// 좌우 쌍 대칭: 소켓 좌/우, x 오프셋·z 회전 거울, y/z 오프셋·x/y 회전·스케일·트라이 동일.
export function validatePairSymmetry(kind, pairInput) {
  const errors = [];
  if (!KIND_SET.has(kind)) return { ok: false, errors: ['kind:unregistered'] };
  const pair = snapshotObject(pairInput, errors, 'pair', PAIR_KEYS);
  if (!pair) return { ok: false, errors };
  const sockets = KIND_SOCKETS[kind].sockets;
  const left = validateSide(pair.left, errors, 'pair.left', sockets[0]);
  const right = validateSide(pair.right, errors, 'pair.right', sockets[1]);
  if (left && right && left.offset && right.offset && left.rotationDeg && right.rotationDeg) {
    const eps = 1e-9;
    if (Math.abs(left.offset[0] + right.offset[0]) > eps) errors.push('pair:offset-x-not-mirrored');
    if (Math.abs(left.offset[1] - right.offset[1]) > eps) errors.push('pair:offset-y-differs');
    if (Math.abs(left.offset[2] - right.offset[2]) > eps) errors.push('pair:offset-z-differs');
    if (Math.abs(left.rotationDeg[0] - right.rotationDeg[0]) > eps) errors.push('pair:rotation-x-differs');
    if (Math.abs(left.rotationDeg[1] - right.rotationDeg[1]) > eps) errors.push('pair:rotation-y-differs');
    if (Math.abs(left.rotationDeg[2] + right.rotationDeg[2]) > eps) errors.push('pair:rotation-z-not-mirrored');
    if (left.scale !== right.scale) errors.push('pair:scale-differs');
    if (left.tris !== right.tris) errors.push('pair:tris-differs');
    if (left.offset[0] >= 0 || right.offset[0] <= 0) errors.push('pair:left-right-swapped');
  }
  return { ok: errors.length === 0, errors };
}

function validateLodTier(value, errors, label) {
  const tier = snapshotObject(value, errors, label, TIER_KEYS);
  if (!tier) return null;
  for (const axis of TIER_KEYS) {
    if (!Number.isInteger(tier[axis]) || tier[axis] <= 0 || tier[axis] > 100000) {
      errors.push(`${label}:${axis}-invalid`);
    }
  }
  return tier;
}

export function validateItem(input) {
  const errors = [];
  const p = snapshotObject(input, errors, 'item', ITEM_KEYS);
  if (!p) return { ok: false, errors };

  if (!isNonEmptyString(p.id) || !/^[a-z][a-z0-9_]*$/.test(p.id)) errors.push('id:invalid');
  if (!KIND_SET.has(p.kind)) errors.push('kind:unregistered');
  if (!isNonEmptyString(p.name)) errors.push('name:invalid');
  if (!GRADE_SET.has(p.grade)) errors.push('grade:unregistered');
  if (!MATERIAL_SET.has(p.material)) errors.push('material:unregistered');

  if (MATERIAL_SET.has(p.material)) {
    if (p.grade !== MATERIAL_GRADE[p.material]) errors.push('grade:material-mismatch');
    if (p.reflectTag !== MATERIAL_REFLECT_TAG[p.material]) errors.push('reflectTag:material-mismatch');
    if (KIND_SET.has(p.kind) && isNonEmptyString(p.id)
      && !p.id.startsWith(`${p.kind}_`)) errors.push('id:kind-prefix-mismatch');
  }
  if (!REFLECT_SET.has(p.reflectTag)) errors.push('reflectTag:unregistered');
  if (p.reflectTag === 'reflect_rune_glow' && p.material !== 'rune') {
    errors.push('reflectTag:rune-glow-only-rune');
  }

  const components = snapshotArray(p.components, errors, 'components', ITEM_LIMITS.maxComponents);
  if (components) {
    if (components.length === 0) errors.push('components:empty');
    const seen = new Set();
    for (const c of components) {
      if (typeof c !== 'string' || (KIND_SET.has(p.kind) && !PART_COMPONENTS[p.kind].includes(c))) {
        errors.push(`components:unregistered:${String(c)}`);
      }
      if (seen.has(c)) errors.push(`components:duplicate:${String(c)}`);
      seen.add(c);
    }
    if (seen.has('rune_inlay') && p.material !== 'rune') errors.push('components:rune-inlay-only-rune');
    if (p.material === 'rune' && !seen.has('rune_inlay')) errors.push('components:rune-requires-inlay');
    if ((p.material === 'cloth' || p.material === 'leather')
      && (seen.has('knuckle_plate') || seen.has('shin_plate'))) {
      errors.push('components:metal-plate-requires-steel-or-rune');
    }
  }

  const reflect = snapshotObject(p.reflect, errors, 'reflect', REFLECT_KEYS);
  if (reflect && MATERIAL_SET.has(p.material)) {
    for (const axis of REFLECT_KEYS) {
      if (!inRange(reflect[axis], REFLECT_RANGES[p.material][axis])) {
        errors.push(`reflect:${axis}-out-of-range-for-material`);
      }
    }
  }

  const sil = snapshotObject(p.silhouette, errors, 'silhouette', SILHOUETTE_KEYS);
  if (sil) {
    for (const [axis, cap] of [['widthM', ITEM_LIMITS.widthM], ['depthM', ITEM_LIMITS.depthM], ['heightM', ITEM_LIMITS.heightM]]) {
      if (!isFiniteNumber(sil[axis]) || sil[axis] <= 0 || sil[axis] > cap) {
        errors.push(`silhouette:${axis}-out-of-range`);
      }
    }
  }

  if (KIND_SET.has(p.kind)) {
    const pairResult = validatePairSymmetry(p.kind, p.pair);
    errors.push(...pairResult.errors);
  } else {
    snapshotObject(p.pair, errors, 'pair', PAIR_KEYS);
  }

  const lod = snapshotObject(p.lod, errors, 'lod', LOD_KEYS);
  if (lod) {
    const tiers = {};
    for (const name of LOD_KEYS) tiers[name] = validateLodTier(lod[name], errors, `lod.${name}`);
    if (LOD_KEYS.every((name) => tiers[name])) {
      for (const axis of TIER_KEYS) {
        if (!(tiers.near[axis] >= tiers.mid[axis] && tiers.mid[axis] >= tiers.far[axis])) {
          errors.push(`lod:not-monotonic:${axis}`);
        }
        if (tiers.mobile[axis] > tiers.near[axis]) errors.push(`lod:mobile-exceeds-desktop:${axis}`);
      }
      if (tiers.near.tris > ITEM_LIMITS.nearTris) errors.push('lod:near-tris-over-cap');
      if (tiers.near.verts > ITEM_LIMITS.nearVerts) errors.push('lod:near-verts-over-cap');
      if (tiers.near.meshes > ITEM_LIMITS.nearMeshes) errors.push('lod:near-meshes-over-cap');
      if (tiers.mobile.tris > ITEM_LIMITS.mobileTris) errors.push('lod:mobile-tris-over-cap');
      if (tiers.mobile.verts > ITEM_LIMITS.mobileVerts) errors.push('lod:mobile-verts-over-cap');
      if (tiers.mobile.meshes > ITEM_LIMITS.mobileMeshes) errors.push('lod:mobile-meshes-over-cap');
      // 쌍 합산 트라이가 near 트라이와 일치해야 한다(한쪽만 부풀리는 변조 거부).
      const pair = snapshotObject(p.pair, [], 'pair', PAIR_KEYS);
      if (pair) {
        const left = snapshotObject(pair.left, [], 'pair.left', SIDE_KEYS);
        const right = snapshotObject(pair.right, [], 'pair.right', SIDE_KEYS);
        if (left && right && Number.isInteger(left.tris) && Number.isInteger(right.tris)
          && left.tris + right.tris !== tiers.near.tris) {
          errors.push('pair:tris-sum-not-near-tris');
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = BOOTS_GLOVES_CATALOG) {
  const errors = [];
  const items = snapshotArray(input, errors, 'catalog', ITEM_LIMITS.maxCatalog);
  if (!items) return { ok: false, errors };
  if (items.length === 0) errors.push('catalog:empty');

  const ids = new Set();
  const names = new Set();
  const coverage = new Map(); // kind -> Set(material)
  for (const raw of items) {
    const result = validateItem(raw);
    if (!result.ok) { errors.push(...result.errors); continue; }
    const snap = snapshotObject(raw, [], 'item', ITEM_KEYS);
    if (ids.has(snap.id)) errors.push(`catalog:duplicate-id:${snap.id}`);
    ids.add(snap.id);
    if (names.has(snap.name)) errors.push(`catalog:duplicate-name:${snap.name}`);
    names.add(snap.name);
    if (!coverage.has(snap.kind)) coverage.set(snap.kind, new Set());
    if (coverage.get(snap.kind).has(snap.material)) {
      errors.push(`catalog:duplicate-material:${snap.kind}:${snap.material}`);
    }
    coverage.get(snap.kind).add(snap.material);
  }
  for (const kind of ITEM_KINDS) {
    for (const material of MATERIALS) {
      if (!coverage.get(kind)?.has(material)) errors.push(`catalog:missing:${kind}:${material}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function getItem(id) {
  if (!isNonEmptyString(id)) return null;
  return BOOTS_GLOVES_CATALOG.find((entry) => entry.id === id) ?? null;
}

export function listItems(filter = {}) {
  const errors = [];
  const f = snapshotObject(filter, errors, 'filter', ['kind', 'material', 'grade']);
  if (!f) return { ok: false, errors, items: [] };
  // listItems 필터는 부분 지정 허용: missing-key 오류는 제외한다.
  const realErrors = errors.filter((e) => !e.startsWith('filter:missing-key:'));
  if (f.kind !== undefined && !KIND_SET.has(f.kind)) realErrors.push('filter:kind-unregistered');
  if (f.material !== undefined && !MATERIAL_SET.has(f.material)) realErrors.push('filter:material-unregistered');
  if (f.grade !== undefined && !GRADE_SET.has(f.grade)) realErrors.push('filter:grade-unregistered');
  if (realErrors.length) return { ok: false, errors: realErrors, items: [] };
  const items = BOOTS_GLOVES_CATALOG.filter((entry) =>
    (f.kind === undefined || entry.kind === f.kind)
    && (f.material === undefined || entry.material === f.material)
    && (f.grade === undefined || entry.grade === f.grade));
  return { ok: true, errors: [], items };
}

// 장착 계획(순수 함수): 장갑 1쌍 + 장화 1쌍, hands/feet 칸·좌우 소켓 배정.
// 실제 장착·저장·렌더는 본편 통합에서 검증해야 하며 여기서 수행하지 않는다.
export function planEquip(glovesId, bootsId) {
  const errors = [];
  const plan = [];
  for (const [kind, id] of [['gloves', glovesId], ['boots', bootsId]]) {
    const found = getItem(id);
    if (!found) { errors.push(`${kind}:unregistered:${String(id)}`); continue; }
    if (found.kind !== kind) { errors.push(`${kind}:kind-mismatch:${id}`); continue; }
    const socket = KIND_SOCKETS[kind];
    plan.push(Object.freeze({
      itemId: found.id, kind, name: found.name, grade: found.grade,
      material: found.material, slot: socket.slot, sockets: socket.sockets,
      pair: found.pair, reflectTag: found.reflectTag, reflect: found.reflect,
      components: found.components,
    }));
  }
  return { ok: errors.length === 0, errors, plan: errors.length === 0 ? plan : [] };
}
