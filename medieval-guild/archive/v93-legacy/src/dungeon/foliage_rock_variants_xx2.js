// XX2 foliage/rock variants: pine/oak/moss-rock multi-variant spec data.
// Pure ES module, no DOM, no Math.random. Numbers are test hypotheses.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  render: 'unverified',
  device: 'unverified',
});
export const VARIANT_KINDS = Object.freeze(['pine', 'oak', 'moss_rock']);
const KIND_SET = new Set(VARIANT_KINDS);
export const REQUIRED_COUNTS = Object.freeze({ pine: 4, oak: 4, moss_rock: 4 });
export const LIMITS = Object.freeze({
  maxHeightM: 18, maxFootprintM: 8, maxClusters: 24, maxBranches: 16,
  desktopTris: 6000, mobileTris: 2500, desktopVerts: 4500, mobileVerts: 2000,
  desktopMeshes: 12, mobileMeshes: 6, desktopTexture: 1024, mobileTexture: 512,
});
const STD_CODES = new Set(['STD_BARK', 'STD_LEAF_ALPHA', 'STD_ROCK', 'STD_MOSS']);
const SMOOTHING = new Set(['smooth_trunk', 'flat_rock', 'alpha_leaf', 'moss_soft']);
const ID_RE = /^(pine|oak|moss_rock)_[a-z0-9_]+$/;
const KO_RE = /^[가-힣][가-힣 ]*$/;

function snap(v, depth = 0) {
  if (depth > 6) throw new Error('deep');
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) throw new Error('sparse-or-accessor');
      out[i] = snap(d.value, depth + 1);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) throw new Error('non-plain');
  const out = {};
  for (const k of Object.keys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !('value' in d)) throw new Error('accessor');
    out[k] = snap(d.value, depth + 1);
  }
  return out;
}
const isNum = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const pow2 = (x) => isInt(x, 64, 4096) && (x & (x - 1)) === 0;

function lodErrors(lod, e) {
  if (!lod || typeof lod !== 'object') { e.push('lod:missing'); return; }
  for (const tier of ['desktop', 'mobile']) {
    const t = lod[tier];
    if (!t || typeof t !== 'object') { e.push(`lod.${tier}:missing`); continue; }
    const cap = tier === 'desktop'
      ? [LIMITS.desktopTris, LIMITS.desktopVerts, LIMITS.desktopMeshes]
      : [LIMITS.mobileTris, LIMITS.mobileVerts, LIMITS.mobileMeshes];
    if (!isInt(t.tris, 1, cap[0])) e.push(`lod.${tier}.tris`);
    if (!isInt(t.verts, 1, cap[1])) e.push(`lod.${tier}.verts`);
    if (!isInt(t.meshes, 1, cap[2])) e.push(`lod.${tier}.meshes`);
  }
  const d = lod.desktop, m = lod.mobile;
  if (d && m) for (const k of ['tris', 'verts', 'meshes'])
    if (isNum(m[k], 0, 1e9) && isNum(d[k], 0, 1e9) && m[k] > d[k]) e.push(`lod.mobile>${k}`);
}

export function validateVariant(input) {
  let v;
  try { v = snap(input); } catch { return { ok: false, errors: ['polluted-input'] }; }
  const e = [];
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, errors: ['not-object'] };
  if (typeof v.id !== 'string' || !ID_RE.test(v.id)) e.push('id');
  if (!KIND_SET.has(v.kind)) e.push('kind:unregistered');
  else if (typeof v.id === 'string' && !v.id.startsWith(v.kind + '_')) e.push('id:kind-mismatch');
  if (typeof v.nameKo !== 'string' || !KO_RE.test(v.nameKo)) e.push('nameKo');
  if (!isNum(v.footprintM, 0.2, LIMITS.maxFootprintM)) e.push('footprintM');
  if (!isNum(v.collisionRadiusM, 0, LIMITS.maxFootprintM / 2)) e.push('collisionRadiusM');
  else if (isNum(v.footprintM, 0, 1e9) && v.collisionRadiusM > v.footprintM / 2) e.push('collision>footprint/2');
  if (!Array.isArray(v.stdCodes) || v.stdCodes.length === 0 || v.stdCodes.some((c) => !STD_CODES.has(c))) e.push('stdCodes');
  else if (new Set(v.stdCodes).size !== v.stdCodes.length) e.push('stdCodes:duplicate');
  if (!Array.isArray(v.smoothingTags) || v.smoothingTags.length === 0 || v.smoothingTags.some((c) => !SMOOTHING.has(c))) e.push('smoothingTags');
  lodErrors(v.lod, e);

  if (v.kind === 'pine' || v.kind === 'oak') {
    const t = v.trunk, f = v.foliage;
    if (!t || typeof t !== 'object') e.push('trunk:missing');
    else {
      if (!isNum(t.heightM, 2, LIMITS.maxHeightM)) e.push('trunk.heightM');
      if (!isNum(t.radiusM, 0.05, 1.2)) e.push('trunk.radiusM');
      if (!isNum(t.leanDeg, -12, 12)) e.push('trunk.leanDeg');
      if (!isInt(t.segments, 3, 8)) e.push('trunk.segments');
      if (!isInt(t.branchCount, 2, LIMITS.maxBranches)) e.push('trunk.branchCount');
      if (!isNum(t.branchLengthM, 0.3, 5)) e.push('trunk.branchLengthM');
      if (!isNum(t.branchAngleDeg, 15, 80)) e.push('trunk.branchAngleDeg');
      if (v.kind === 'pine' && isNum(t.branchAngleDeg, 0, 90) && t.branchAngleDeg > 55) e.push('pine:branch-angle');
      if (v.kind === 'oak' && isNum(t.branchAngleDeg, 0, 90) && t.branchAngleDeg < 35) e.push('oak:branch-angle');
    }
    if (!f || typeof f !== 'object') e.push('foliage:missing');
    else {
      const want = v.kind === 'pine' ? 'needle' : 'broadleaf';
      if (f.clusterKind !== want) e.push('foliage.clusterKind');
      if (!isInt(f.clusterCount, 3, LIMITS.maxClusters)) e.push('foliage.clusterCount');
      if (!isNum(f.clusterRadiusM, 0.3, 3.5)) e.push('foliage.clusterRadiusM');
      if (!isNum(f.alphaTest, 0.2, 0.8)) e.push('foliage.alphaTest');
      if (!pow2(f.textureDesktop) || f.textureDesktop > LIMITS.desktopTexture) e.push('foliage.textureDesktop');
      if (!pow2(f.textureMobile) || f.textureMobile > LIMITS.mobileTexture) e.push('foliage.textureMobile');
      if (isNum(f.textureMobile, 0, 1e9) && isNum(f.textureDesktop, 0, 1e9) && f.textureMobile > f.textureDesktop) e.push('foliage.textureMobile>desktop');
      if (!isNum(f.windSwayM, 0, 0.4)) e.push('foliage.windSwayM');
      if (isNum(f.windSwayM, 0, 9) && isNum(f.clusterRadiusM, 0, 9) && f.windSwayM >= f.clusterRadiusM) e.push('foliage:sway>=cluster');
    }
    if (v.rock !== null) e.push('rock:must-be-null-for-tree');
  } else if (v.kind === 'moss_rock') {
    if (v.trunk !== null) e.push('trunk:must-be-null-for-rock');
    if (v.foliage !== null) e.push('foliage:must-be-null-for-rock');
    const r = v.rock;
    if (!r || typeof r !== 'object') e.push('rock:missing');
    else {
      if (!isNum(r.widthM, 0.3, LIMITS.maxFootprintM)) e.push('rock.widthM');
      if (!isNum(r.heightM, 0.2, 5)) e.push('rock.heightM');
      if (!isNum(r.depthM, 0.3, LIMITS.maxFootprintM)) e.push('rock.depthM');
      if (!isInt(r.facetCount, 6, 48)) e.push('rock.facetCount');
      if (!isNum(r.mossCoveragePct, 5, 90)) e.push('rock.mossCoveragePct');
      if (isNum(r.widthM, 0, 99) && isNum(v.footprintM, 0, 99) && r.widthM > v.footprintM) e.push('rock:width>footprint');
    }
  }
  return { ok: e.length === 0, errors: e };
}

function tree(id, kind, nameKo, h, clusters, cr, branches, angle, dt, mt) {
  return {
    id, kind, nameKo, footprintM: kind === 'pine' ? 2.4 : 3.6,
    collisionRadiusM: kind === 'pine' ? 0.45 : 0.7,
    stdCodes: ['STD_BARK', 'STD_LEAF_ALPHA'],
    smoothingTags: ['smooth_trunk', 'alpha_leaf'],
    trunk: { heightM: h, radiusM: kind === 'pine' ? 0.28 : 0.45, leanDeg: 3, segments: 5, branchCount: branches, branchLengthM: kind === 'pine' ? 1.8 : 2.6, branchAngleDeg: angle },
    foliage: { clusterKind: kind === 'pine' ? 'needle' : 'broadleaf', clusterCount: clusters, clusterRadiusM: cr, alphaTest: 0.45, textureDesktop: 1024, textureMobile: 512, windSwayM: 0.12 },
    rock: null,
    lod: { desktop: { tris: dt, verts: Math.round(dt * 0.7), meshes: 6 }, mobile: { tris: mt, verts: Math.round(mt * 0.7), meshes: 3 } },
  };
}
function rock(id, nameKo, w, h, facets, moss, dt, mt) {
  return {
    id, kind: 'moss_rock', nameKo, footprintM: w, collisionRadiusM: Math.min(w / 2, 1.4),
    stdCodes: ['STD_ROCK', 'STD_MOSS'], smoothingTags: ['flat_rock', 'moss_soft'],
    trunk: null, foliage: null,
    rock: { widthM: w, heightM: h, depthM: w * 0.8, facetCount: facets, mossCoveragePct: moss },
    lod: { desktop: { tris: dt, verts: Math.round(dt * 0.6), meshes: 2 }, mobile: { tris: mt, verts: Math.round(mt * 0.6), meshes: 1 } },
  };
}
export const VARIANTS = Object.freeze([
  tree('pine_tall_straight', 'pine', '곧은 소나무', 11, 9, 1.4, 8, 40, 3200, 1400),
  tree('pine_windswept', 'pine', '바람맞은 소나무', 8.5, 7, 1.2, 6, 48, 2600, 1100),
  tree('pine_young', 'pine', '어린 소나무', 4.5, 5, 0.9, 5, 42, 1800, 800),
  tree('pine_old_gnarled', 'pine', '노송', 9.5, 11, 1.6, 10, 38, 4200, 1800),
  tree('oak_broad_canopy', 'oak', '넓은 참나무', 9, 12, 2.2, 9, 55, 4800, 2000),
  tree('oak_twin_trunk', 'oak', '쌍줄기 참나무', 7.5, 10, 1.9, 8, 60, 4000, 1700),
  tree('oak_young', 'oak', '어린 참나무', 5, 6, 1.3, 5, 50, 2200, 950),
  tree('oak_ancient', 'oak', '고목 참나무', 12, 16, 2.8, 12, 52, 5600, 2400),
  rock('moss_rock_small', '작은 이끼 바위', 1.2, 0.7, 12, 45, 700, 320),
  rock('moss_rock_boulder', '큰 이끼 바위', 3.2, 2.1, 24, 60, 1800, 800),
  rock('moss_rock_flat', '납작한 이끼 바위', 2.4, 0.9, 16, 70, 1100, 500),
  rock('moss_rock_cluster', '이끼 바위 무더기', 4.0, 1.8, 36, 55, 2600, 1200),
].map((v) => Object.freeze(v)));

export function validateCatalog(input = VARIANTS) {
  let list;
  try { list = snap(input); } catch { return { ok: false, errors: ['polluted-input'] }; }
  const e = [];
  if (!Array.isArray(list) || list.length === 0) return { ok: false, errors: ['catalog:empty'] };
  const ids = new Set(), counts = { pine: 0, oak: 0, moss_rock: 0 }, silhouettes = new Set();
  for (const v of list) {
    const r = validateVariant(v);
    if (!r.ok) e.push(`${v && v.id}:` + r.errors.join(','));
    if (v && typeof v.id === 'string') { if (ids.has(v.id)) e.push('duplicate:' + v.id); ids.add(v.id); }
    if (v && KIND_SET.has(v.kind)) counts[v.kind]++;
    if (v) {
      const sig = v.kind === 'moss_rock'
        ? `r:${v.rock && v.rock.facetCount}:${v.rock && v.rock.mossCoveragePct}`
        : `t:${v.trunk && v.trunk.heightM}:${v.foliage && v.foliage.clusterCount}:${v.trunk && v.trunk.branchCount}`;
      if (silhouettes.has(sig)) e.push('duplicate-silhouette:' + v.id);
      silhouettes.add(sig);
    }
  }
  for (const k of VARIANT_KINDS) if (counts[k] !== REQUIRED_COUNTS[k]) e.push(`count:${k}=${counts[k]}`);
  return { ok: e.length === 0, errors: e, counts };
}
export function getVariant(id) {
  if (typeof id !== 'string') return null;
  return VARIANTS.find((v) => v.id === id) || null;
}
export function listVariants(kind) {
  if (kind === undefined) return [...VARIANTS];
  if (!KIND_SET.has(kind)) return [];
  return VARIANTS.filter((v) => v.kind === kind);
}
// Deterministic instance plan (no Math.random): scale/rotation from integer seed.
export function planInstances(id, count, seed) {
  const v = getVariant(id);
  if (!v || !isInt(count, 1, 200) || !isInt(seed, 0, 2147483647)) return { ok: false, errors: ['invalid-plan-input'] };
  let s = seed >>> 0 || 1;
  const next = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const instances = [];
  for (let i = 0; i < count; i++) {
    instances.push({
      variantId: id,
      scale: Math.round((0.85 + next() * 0.35) * 1000) / 1000,
      rotationDeg: Math.round(next() * 3600) / 10,
      leanOffsetDeg: Math.round((next() * 6 - 3) * 10) / 10,
    });
  }
  return { ok: true, variantId: id, instances };
}
