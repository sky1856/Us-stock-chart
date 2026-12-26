// nature_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 다크엔진 공식 자연·조경 표준 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 지시(2026-12-26): "배운거 스텐다드화하고 기준선 정하고 다크엔진에 업데이트"
//   + "거북이 등껍질(감자) 돌" · "원뿔 소나무" · "종이 나무" 탈출 기준선을 코드로 고정한다.
//
//   ① createFracturedRockPool({ count = 20, seed }) — 감자/거북이 돌 탈출
//      · 정다면체 구(IcoSphere detail 2, welded vertices) + 3D fbm 변위 + 비등방 스케일
//      · 무작위 평면 3~6개 절단(Plane Cuts) → 각진 파단면(facet) + Fracture Normals(절단면 노멀 가중)
//      · 밑면 납작 압축 접지 + Cavity 정점 속성(틈새 어둡게 / 모서리 밝게) + aCut 속성
//      · onBeforeCompile: 오브젝트 공간 Triplanar 지층·결 + 월드 공간 윗면/비바람 방향 이끼 + cut/weathered roughness 분리
//   ② createTreeLibrary() — 원뿔/종이 탈출 공통 수목 5종
//      · pine(소나무) · oak(참나무) · birch(자작나무) · willow(개울가 버드나무) · dead(폐허 고사목)
//      · 큰·중간·작은 가지 묶음 알파 카드(256px 절차 캔버스 아틀라스 2×2, alphaTest 0.5, transparent false, DoubleSide)
//      · 구형/반구형 버텍스 노멀(Spherical Normals)로 종이 티 0 · 안쪽 굵은 가지가 틈새로 비침 · 밑동 뿌리 퍼짐 + 껍질 이끼
//      · 높이/기울기/수관 색 변주 + 버텍스 바람 흔들림 셰이더 훅(aSway · uTime)
//   ③ scatterLandscape() — 중세 조경 6대 공식 산포기
//      · 저주파 노이즈 군락(Clustering) + 빈 여백 / 침엽수·활엽수 패치 분리
//      · 밑동 3단 식재(관목·고사리·작은 돌) · 줄기 밀도 트릭(숲 안쪽 dead 혼합)
//      · 제외 구역 우선 필터(도로·물·스폰·전투 시야 중심 100% 비움) · 원거리 castShadow = false 성능 옵션
//
// · 외부 이미지 0 · 외부 URL 0 · 순수 Three.js r169 로컬 벤더 · Math.random 금지(시드 mulberry32)
// · 미리보기: medieval-guild/nature-showcase.html · QA: qa/test_nature_darkengine.mjs
// · 기존 게임 파일(act1.html · act1_hometown_darkengine.js · act1_east_field_darkengine.js) 무수정
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'nature_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x0a7c0de;
export const TAU = Math.PI * 2;

export const SPECIES_IDS = Object.freeze(['pine', 'oak', 'birch', 'willow', 'dead']);

export const SPECIES = Object.freeze({
  pine: Object.freeze({ id: 'pine', label: '소나무', en: 'Pine', height: 8.2, trunkR: 0.17, crownBase: 0.42, crownR: 2.5, kind: 'conifer', tag: '한국 소나무 · 비늘잎 가지 패드' }),
  oak: Object.freeze({ id: 'oak', label: '참나무', en: 'Oak', height: 7.0, trunkR: 0.22, crownBase: 0.36, crownR: 2.9, kind: 'broadleaf', tag: '둥근 수관 · 갈잎 군집' }),
  birch: Object.freeze({ id: 'birch', label: '자작나무', en: 'Birch', height: 7.4, trunkR: 0.11, crownBase: 0.40, crownR: 1.9, kind: 'broadleaf', tag: '흰 수피 · 가는 잎 카드' }),
  willow: Object.freeze({ id: 'willow', label: '버드나무', en: 'Willow', height: 6.2, trunkR: 0.20, crownBase: 0.30, crownR: 2.7, kind: 'riparian', tag: '개울가 · 늘어진 잎 커튼' }),
  dead: Object.freeze({ id: 'dead', label: '고사목', en: 'Dead', height: 5.2, trunkR: 0.15, crownBase: 0.35, crownR: 1.9, kind: 'dead', tag: '폐허 · 꺾인 줄기와 마른 가지' })
});

/** 다크엔진 자연·조경 기준선 — QA(test_nature_darkengine.mjs)가 이 수치로 통과/실패를 판정한다. */
export const NATURE_STANDARD = Object.freeze({
  version: '1.0.0',
  rock: Object.freeze({
    poolSize: 20,
    icoDetail: 2,
    cutsMin: 3,
    cutsMax: 6,
    displaceLow: 0.52,
    displaceHigh: 0.22,
    cutKeepMin: 0.58,
    cutKeepSpan: 0.22,
    baseFlattenFrac: 0.15,
    baseCompress: 0.06,
    maxTris: 640,
    minRadialCV: 0.11,
    minFacetRatio: 0.14,
    minSharpEdgeRate: 0.20,
    minBaseContact: 0.05,
    minFractureDot: 0.985,
    cavityMinBelow: 0.25,
    cavityMaxAbove: 0.80
  }),
  tree: Object.freeze({
    species: SPECIES_IDS,
    cardSize: 256,
    atlasCells: 4,
    alphaTest: 0.5,
    cardsMin: 12,
    cardsMax: 52,
    innerLimbsMin: 2,
    rootsMin: 4,
    minRootFlareRatio: 1.8,
    minOpaqueCoverage: 0.10,
    minBBoxFillX: 0.80,
    minBBoxFillY: 0.80,
    minSphericalDot: 0.90,
    maxSphericalDot: 0.999
  }),
  scatter: Object.freeze({
    forestCoverage: 0.42,
    deepForestFraction: 0.32,
    deepDeadChance: 0.22,
    pathClear: 2.8,
    streamClearPad: 1.8,
    minSpacing: 1.9,
    shadowDistance: 26,
    understory: Object.freeze({ shrubMin: 1, shrubMax: 3, fernMin: 2, fernMax: 5, rockMin: 1, rockMax: 2 })
  })
});

/* ═════════════════════════════════════════════════════════════════════════════
   0. 결정적 난수 · 노이즈 유틸 (Math.random 금지)
   ═════════════════════════════════════════════════════════════════════════════ */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function hash3i(ix, iy, iz, seed) {
  let h = (seed >>> 0) ^ Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(iz | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 2D 값 노이즈 [0,1] */
export function valueNoise2(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash3i(xi, yi, 0, seed), b = hash3i(xi + 1, yi, 0, seed);
  const c = hash3i(xi, yi + 1, 0, seed), d = hash3i(xi + 1, yi + 1, 0, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** 2D fbm [0,1] (평균 ≈ 0.5) */
export function fbm2(x, y, seed = 0, oct = 4, lac = 2.03, gain = 0.5) {
  let s = 0, a = 1, n = 0, fx = x, fy = y;
  for (let o = 0; o < oct; o++) {
    s += a * valueNoise2(fx, fy, (seed + o * 131) >>> 0);
    n += a; a *= gain; fx = fx * lac + 11.7; fy = fy * lac + 5.3;
  }
  return s / n;
}
/** 3D 값 노이즈 [0,1] */
export function valueNoise3(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const c000 = hash3i(xi, yi, zi, seed), c100 = hash3i(xi + 1, yi, zi, seed);
  const c010 = hash3i(xi, yi + 1, zi, seed), c110 = hash3i(xi + 1, yi + 1, zi, seed);
  const c001 = hash3i(xi, yi, zi + 1, seed), c101 = hash3i(xi + 1, yi, zi + 1, seed);
  const c011 = hash3i(xi, yi + 1, zi + 1, seed), c111 = hash3i(xi + 1, yi + 1, zi + 1, seed);
  const x00 = c000 + (c100 - c000) * u, x10 = c010 + (c110 - c010) * u;
  const x01 = c001 + (c101 - c001) * u, x11 = c011 + (c111 - c011) * u;
  const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}
/** 3D fbm [0,1] */
export function fbm3(x, y, z, seed = 0, oct = 3, lac = 2.03, gain = 0.5) {
  let s = 0, a = 1, n = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    s += a * valueNoise3(x * f, y * f, z * f, (seed + o * 197) >>> 0);
    n += a; a *= gain; f *= lac;
  }
  return s / n;
}

function sRGB(r, g, b) {
  const c = new THREE.Color();
  c.setRGB(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1), THREE.SRGBColorSpace);
  return [c.r, c.g, c.b];
}

/* ═════════════════════════════════════════════════════════════════════════════
   1. 공통 절차 노이즈 텍스처 (타일링 가능 · 지층/결/점박/매크로 4채널)
   ═════════════════════════════════════════════════════════════════════════════ */
function tileNoise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = (i) => ((i % period) + period) % period;
  const a = hash3i(m(xi), m(yi), 0, seed), b = hash3i(m(xi + 1), m(yi), 0, seed);
  const c = hash3i(m(xi), m(yi + 1), 0, seed), d = hash3i(m(xi + 1), m(yi + 1), 0, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function tileFbm(u, v, basePeriod, seed, oct = 4) {
  let s = 0, a = 1, n = 0, p = basePeriod;
  for (let o = 0; o < oct; o++) {
    s += a * tileNoise(u * p, v * p, p, (seed + o * 53) >>> 0);
    n += a; a *= 0.5; p *= 2;
  }
  return s / n;
}
/** 256px RGBA DataTexture — R:매크로 얼룩 · G:미세 결 · B:점박/균열 · A:보조 */
function makeProceduralNoiseTexture(seed, size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      const macro = tileFbm(u, v, 3, seed ^ 0x11, 4);
      const grain = tileFbm(u, v, 12, seed ^ 0x22, 3);
      const speck = tileFbm(u, v, 24, seed ^ 0x33, 2);
      const crack = 1 - Math.abs(tileFbm(u, v, 5, seed ^ 0x44, 3) * 2 - 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round(clamp(macro, 0, 1) * 255);
      data[i + 1] = Math.round(clamp(grain, 0, 1) * 255);
      data[i + 2] = Math.round(clamp(speck * 0.6 + crack * 0.4, 0, 1) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. ① createFracturedRockPool — 감자/거북이 돌 탈출 (각진 파단면 바위 20종)
   ═════════════════════════════════════════════════════════════════════════════ */
function weldGeometry(geo) {
  const p = geo.attributes.position;
  const n = p.count;
  const map = new Map();
  const verts = [];
  const remap = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const key = Math.round(x * 1e4) + ',' + Math.round(y * 1e4) + ',' + Math.round(z * 1e4);
    let idx = map.get(key);
    if (idx === undefined) { idx = verts.length / 3; verts.push(x, y, z); map.set(key, idx); }
    remap[i] = idx;
  }
  const faces = [];
  for (let i = 0; i < n; i += 3) faces.push(remap[i], remap[i + 1], remap[i + 2]);
  return { V: new Float64Array(verts), faces };
}

function buildFracturedRock(index, seed, detail, radius) {
  const R = NATURE_STANDARD.rock;
  const rng = mulberry32((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const welded = weldGeometry(ico);
  ico.dispose();
  const V = welded.V;
  const F0 = welded.faces;
  const vCount = V.length / 3;
  const rkSeed = (seed + index * 7919) >>> 0;

  // ── (1) 비등방 스케일 + 3D fbm 변위
  const ax = 0.86 + rng() * 0.30, ay = 0.66 + rng() * 0.32, az = 0.86 + rng() * 0.30;
  const off = [rng() * 40, rng() * 40, rng() * 40];
  for (let i = 0; i < vCount; i++) {
    let x = V[i * 3], y = V[i * 3 + 1], z = V[i * 3 + 2];
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const low = fbm3(x * 1.55 + off[0], y * 1.55 + off[1], z * 1.55 + off[2], rkSeed, 3);
    const hi = fbm3(x * 3.4 + off[1], y * 3.4 + off[2], z * 3.4 + off[0], rkSeed + 17, 2);
    const r = 1 + (low - 0.5) * R.displaceLow + (hi - 0.5) * R.displaceHigh;
    V[i * 3] = x * r * ax; V[i * 3 + 1] = y * r * ay; V[i * 3 + 2] = z * r * az;
  }

  // ── (2) 무작위 평면 3~6개 절단 (Plane Cuts) — 각진 파단면
  const cuts = R.cutsMin + Math.floor(rng() * (R.cutsMax - R.cutsMin + 1));
  const planes = [];
  let guard = 0;
  while (planes.length < cuts && guard++ < 240) {
    const azim = rng() * TAU;
    const ny = -0.42 + rng() * 1.12;                 // -0.42 .. 0.70 (밑면은 뒤에서 따로 납작하게)
    const h = Math.sqrt(Math.max(0.01, 1 - ny * ny));
    const nx = Math.cos(azim) * h, nz = Math.sin(azim) * h;
    let parallel = false;
    for (const pl of planes) if (Math.abs(pl.nx * nx + pl.ny * ny + pl.nz * nz) > 0.70) { parallel = true; break; }
    if (parallel) continue;
    let maxDot = 0;
    for (let i = 0; i < vCount; i++) {
      const dd = V[i * 3] * nx + V[i * 3 + 1] * ny + V[i * 3 + 2] * nz;
      if (dd > maxDot) maxDot = dd;
    }
    const keep = R.cutKeepMin + rng() * R.cutKeepSpan;   // 이 방향 최외곽의 64~86%에서 자른다
    planes.push({ nx, ny, nz, d: maxDot * keep });
  }
  for (const pl of planes) {
    for (let i = 0; i < vCount; i++) {
      const s = V[i * 3] * pl.nx + V[i * 3 + 1] * pl.ny + V[i * 3 + 2] * pl.nz - pl.d;
      if (s > 0) { V[i * 3] -= pl.nx * s; V[i * 3 + 1] -= pl.ny * s; V[i * 3 + 2] -= pl.nz * s; }
    }
  }
  // 절단면 위에 놓인 정점 판별
  const onPlane = new Int16Array(vCount).fill(-1);
  for (let i = 0; i < vCount; i++) {
    let best = -1, bestDist = 0.006;
    for (let k = 0; k < planes.length; k++) {
      const pl = planes[k];
      const dd = Math.abs(V[i * 3] * pl.nx + V[i * 3 + 1] * pl.ny + V[i * 3 + 2] * pl.nz - pl.d);
      if (dd < bestDist) { bestDist = dd; best = k; }
    }
    onPlane[i] = best;
  }
  // 절단 후 찌그러진(면적 0) 삼각형 제거
  const faces = [];
  for (let f = 0; f < F0.length; f += 3) {
    const a = F0[f] * 3, b = F0[f + 1] * 3, c = F0[f + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
    const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (area2 < 0.0016) continue;
    faces.push(F0[f], F0[f + 1], F0[f + 2]);
  }

  // ── (3) 밑면 납작 압축 접지 + XZ 중앙 + 최대 변 정규화(지름 = 2·radius)
  const bboxOf = () => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < vCount; i++) {
      const x = V[i * 3], y = V[i * 3 + 1], z = V[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    return { minX, maxX, minY, maxY, minZ, maxZ };
  };
  let bb = bboxOf();
  const by = bb.minY + (bb.maxY - bb.minY) * R.baseFlattenFrac;
  for (let i = 0; i < vCount; i++) {
    const y = V[i * 3 + 1];
    if (y < by) {
      V[i * 3 + 1] = by - (by - y) * R.baseCompress;
      if (onPlane[i] >= 0) onPlane[i] = -1;
    }
  }
  bb = bboxOf();
  const cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
  const maxDim = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY, bb.maxZ - bb.minZ) || 1;
  const norm = (radius * 2) / maxDim;
  for (let i = 0; i < vCount; i++) {
    V[i * 3] = (V[i * 3] - cx) * norm;
    V[i * 3 + 1] = (V[i * 3 + 1] - bb.minY) * norm;
    V[i * 3 + 2] = (V[i * 3 + 2] - cz) * norm;
  }
  bb = bboxOf();
  const height = bb.maxY - bb.minY;

  // ── (4) 면 법선 + 웰디드 스무스 노멀 + Fracture Normals(절단면 노멀 가중)
  const fCount = faces.length;
  const faceNormals = new Float64Array(fCount);       // 면당 3
  const smooth = new Float64Array(vCount * 3);
  for (let f = 0; f < fCount; f += 3) {
    const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
    const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    faceNormals[f] = nx; faceNormals[f + 1] = ny; faceNormals[f + 2] = nz;
    for (const vi of [a, b, c]) { smooth[vi] += nx; smooth[vi + 1] += ny; smooth[vi + 2] += nz; }
    // 이웃 절단면 전파(Fracture Normals: 절단면 근처 노멀을 평면 법선 쪽으로 기울인다)
  }
  for (let i = 0; i < vCount; i++) {
    const l = Math.hypot(smooth[i * 3], smooth[i * 3 + 1], smooth[i * 3 + 2]) || 1;
    smooth[i * 3] /= l; smooth[i * 3 + 1] /= l; smooth[i * 3 + 2] /= l;
  }
  const neighborPlane = new Int16Array(vCount).fill(-1);
  for (let f = 0; f < fCount; f += 3) {
    for (let e = 0; e < 3; e++) {
      const i = faces[f + e], j = faces[f + (e + 1) % 3];
      if (onPlane[i] < 0 && onPlane[j] >= 0) neighborPlane[i] = onPlane[j];
      if (onPlane[j] < 0 && onPlane[i] >= 0) neighborPlane[j] = onPlane[i];
    }
  }
  const nFinal = new Float64Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    let nx = smooth[i * 3], ny = smooth[i * 3 + 1], nz = smooth[i * 3 + 2];
    if (onPlane[i] >= 0) {
      const pl = planes[onPlane[i]]; nx = pl.nx; ny = pl.ny; nz = pl.nz;
    } else if (neighborPlane[i] >= 0) {
      const pl = planes[neighborPlane[i]];
      const w = 0.38;
      let mx = nx * (1 - w) + pl.nx * w, my = ny * (1 - w) + pl.ny * w, mz = nz * (1 - w) + pl.nz * w;
      const ml = Math.hypot(mx, my, mz) || 1; nx = mx / ml; ny = my / ml; nz = mz / ml;
    }
    nFinal[i * 3] = nx; nFinal[i * 3 + 1] = ny; nFinal[i * 3 + 2] = nz;
  }

  // ── (5) Cavity 정점 속성 — 틈새(오목) 어둡게 / 볼록 모서리(절단면 교차 능선) 밝게
  const sumN = new Float64Array(vCount * 3);
  const cntN = new Uint32Array(vCount);
  for (let f = 0; f < fCount; f += 3) {
    const a = faces[f], b = faces[f + 1], c = faces[f + 2];
    for (const [vi, vj, vk] of [[a, b, c], [b, c, a], [c, a, b]]) {
      sumN[vi * 3] += V[vj * 3] + V[vk * 3];
      sumN[vi * 3 + 1] += V[vj * 3 + 1] + V[vk * 3 + 1];
      sumN[vi * 3 + 2] += V[vj * 3 + 2] + V[vk * 3 + 2];
      cntN[vi] += 2;
    }
  }
  const cavRaw = new Float32Array(vCount);
  let cavMinRaw = Infinity, cavMaxRaw = -Infinity;
  for (let i = 0; i < vCount; i++) {
    const inv = cntN[i] > 0 ? 1 / cntN[i] : 0;
    let mx = sumN[i * 3] * inv - V[i * 3], my = sumN[i * 3 + 1] * inv - V[i * 3 + 1], mz = sumN[i * 3 + 2] * inv - V[i * 3 + 2];
    const ml = Math.hypot(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml;
    const conc = mx * smooth[i * 3] + my * smooth[i * 3 + 1] + mz * smooth[i * 3 + 2];   // +면 오목(틈새)
    let ridge = 0;
    if (onPlane[i] >= 0) {
      let near = 0;
      for (let k = 0; k < planes.length; k++) {
        const pl = planes[k];
        const dd = Math.abs(V[i * 3] * pl.nx + V[i * 3 + 1] * pl.ny + V[i * 3 + 2] * pl.nz - pl.d);
        if (dd < 0.055) near++;
      }
      ridge = clamp((near - 1) * 0.7, 0, 1);
    } else if (neighborPlane[i] >= 0) {
      ridge = 0.25;
    }
    let raw = clamp(0.5 + conc * 5.2 + ridge * 0.42, 0, 1);
    if (V[i * 3 + 1] < height * 0.12) raw *= 0.80;    // 지면 닿는 밑동은 살짝 가라앉게
    cavRaw[i] = raw;
    if (raw < cavMinRaw) cavMinRaw = raw; if (raw > cavMaxRaw) cavMaxRaw = raw;
  }
  const cavSpan = Math.max(1e-4, cavMaxRaw - cavMinRaw);
  const cavity = new Float32Array(vCount);
  for (let i = 0; i < vCount; i++) cavity[i] = 0.05 + 0.93 * ((cavRaw[i] - cavMinRaw) / cavSpan);

  // ── (6) 비인덱스 최종 지오메트리 조립 (position · normal · uv · aCut · aCavity)
  const tris = fCount / 3;
  const pos = new Float32Array(tris * 9), nor = new Float32Array(tris * 9), uv = new Float32Array(tris * 6);
  const aCut = new Float32Array(tris * 3), aCavity = new Float32Array(tris * 3);
  let o = 0, o2 = 0, o3 = 0;
  let facetTris = 0, fractureDotSum = 0, fractureDotN = 0;
  const emitV = (vi, u, v) => {
    pos[o] = V[vi * 3]; pos[o + 1] = V[vi * 3 + 1]; pos[o + 2] = V[vi * 3 + 2];
    nor[o] = nFinal[vi * 3]; nor[o + 1] = nFinal[vi * 3 + 1]; nor[o + 2] = nFinal[vi * 3 + 2];
    uv[o2] = u; uv[o2 + 1] = v;
    aCut[o3] = onPlane[vi] >= 0 ? 1 : (neighborPlane[vi] >= 0 ? 0.35 : 0);
    aCavity[o3] = cavity[vi];
    o += 3; o2 += 2; o3 += 1;
  };
  for (let f = 0; f < fCount; f += 3) {
    let ia = faces[f], ib = faces[f + 1], ic = faces[f + 2];
    const fnx = faceNormals[f], fny = faceNormals[f + 1], fnz = faceNormals[f + 2];
    // 면 법선이 정점 노멀 합과 반대면 감기 순서 교체(FrontSide 안전)
    const an = nFinal[ia * 3] + nFinal[ib * 3] + nFinal[ic * 3];
    const bn = nFinal[ia * 3 + 1] + nFinal[ib * 3 + 1] + nFinal[ic * 3 + 1];
    const cn = nFinal[ia * 3 + 2] + nFinal[ib * 3 + 2] + nFinal[ic * 3 + 2];
    if (fnx * an + fny * bn + fnz * cn < 0) { const tmp = ib; ib = ic; ic = tmp; }
    emitV(ia, 0, 0); emitV(ib, 1, 0); emitV(ic, 0.5, 1);
    const pa = onPlane[ia], pb = onPlane[ib], pc = onPlane[ic];
    if (pa >= 0 && pa === pb && pb === pc) {
      facetTris++;
      const pl = planes[pa];
      // 최종 면 법선(감기 후)과 절단면 법선의 정렬도
      const ux = V[ib * 3] - V[ia * 3], uy = V[ib * 3 + 1] - V[ia * 3 + 1], uz = V[ib * 3 + 2] - V[ia * 3 + 2];
      const vx = V[ic * 3] - V[ia * 3], vy = V[ic * 3 + 1] - V[ia * 3 + 1], vz = V[ic * 3 + 2] - V[ia * 3 + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      fractureDotSum += Math.abs(nx * pl.nx + ny * pl.ny + nz * pl.nz);
      fractureDotN++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aCut', new THREE.BufferAttribute(aCut, 1));
  geo.setAttribute('aCavity', new THREE.BufferAttribute(aCavity, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  // ── (7) 계측 — QA 기준선 수치
  // radialCV (구형 대비 편차: 클수록 감자 아님)
  let meanR = 0;
  for (let i = 0; i < tris * 3; i++) meanR += Math.hypot(pos[i * 3] - 0, pos[i * 3 + 1] - height / 2, pos[i * 3 + 2] - 0);
  meanR /= tris * 3;
  let varR = 0;
  for (let i = 0; i < tris * 3; i++) { const rr = Math.hypot(pos[i * 3], pos[i * 3 + 1] - height / 2, pos[i * 3 + 2]) - meanR; varR += rr * rr; }
  const radialCV = Math.sqrt(varR / (tris * 3)) / (meanR || 1);

  // 날카로운 모서리(이면각 > 25°) 비율
  const edgeOwner = new Map();
  let edgeCount = 0, sharpCount = 0;
  const vKey = (vi) => vi;
  for (let f = 0; f < faces.length; f += 3) {
    const a = vKey(faces[f]), b = vKey(faces[f + 1]), c = vKey(faces[f + 2]);
    const fn = [faceNormals[f], faceNormals[f + 1], faceNormals[f + 2]];
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      const key = i < j ? i + '_' + j : j + '_' + i;
      const prev = edgeOwner.get(key);
      if (prev) {
        edgeCount++;
        const dot = clamp(Math.abs(prev[0] * fn[0] + prev[1] * fn[1] + prev[2] * fn[2]), 0, 1);
        if (Math.acos(dot) > (25 * Math.PI) / 180) sharpCount++;
      } else edgeOwner.set(key, fn);
    }
  }
  // 밑면 접지 비율
  let baseCount = 0;
  for (let i = 0; i < vCount; i++) if (V[i * 3 + 1] <= height * 0.02) baseCount++;
  const baseContact = baseCount / vCount;

  let cavMin = Infinity, cavMax = -Infinity;
  for (let i = 0; i < tris * 3; i++) { if (aCavity[i] < cavMin) cavMin = aCavity[i]; if (aCavity[i] > cavMax) cavMax = aCavity[i]; }

  // 지문 해시(중복 없는 20종 판별)
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < pos.length; i += 17) { hash ^= Math.round(pos[i] * 1000) | 0; hash = Math.imul(hash, 16777619) >>> 0; }

  const meta = {
    id: index,
    cuts: planes.length,
    tris,
    verts: tris * 3,
    radialCV,
    facetRatio: facetTris / tris,
    sharpEdges: sharpCount,
    sharpEdgeRate: sharpCount / Math.max(1, edgeCount),
    baseContact,
    fractureDot: fractureDotN > 0 ? fractureDotSum / fractureDotN : 0,
    cavityMin: cavMin,
    cavityMax: cavMax,
    height,
    widthX: bb.maxX - bb.minX,
    widthZ: bb.maxZ - bb.minZ,
    radius: Math.max(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2,
    hash: hash >>> 0
  };
  return { id: index, geometry: geo, meta };
}

const ROCK_VERT_HEAD = `
attribute float aCut;
attribute float aCavity;
varying float vRockCut;
varying float vRockCavity;
varying vec3 vRockObjPos;
varying vec3 vRockObjNormal;
varying vec3 vRockWPos;
varying vec3 vRockWNormal;
`;
const ROCK_VERT_BLOCK = `#include <begin_vertex>
  vRockCut = aCut;
  vRockCavity = aCavity;
  vRockObjPos = position;
  vRockObjNormal = normal;
  mat4 rkWorldMat = modelMatrix;
  #ifdef USE_INSTANCING
    rkWorldMat = modelMatrix * instanceMatrix;
  #endif
  vec4 rkWorldPos4 = rkWorldMat * vec4(position, 1.0);
  vRockWPos = rkWorldPos4.xyz;
  vRockWNormal = normalize(mat3(rkWorldMat) * normal);
`;
const ROCK_FRAG_HEAD = `
uniform sampler2D uRockNoise;
uniform float uRockScale;
uniform float uRockStrata;
uniform vec3 uMossColor;
uniform vec3 uMossWindDir;
uniform float uMossStrength;
uniform float uCutRoughness;
varying float vRockCut;
varying float vRockCavity;
varying vec3 vRockObjPos;
varying vec3 vRockObjNormal;
varying vec3 vRockWPos;
varying vec3 vRockWNormal;
`;
const ROCK_COLOR_BLOCK = `#include <color_fragment>
  vec3 rkObjN = normalize(vRockObjNormal);
  vec3 rkTriW = pow(abs(rkObjN), vec3(4.0));
  rkTriW /= max(1e-4, rkTriW.x + rkTriW.y + rkTriW.z);
  vec4 rkTri = texture2D(uRockNoise, vRockObjPos.yz * uRockScale) * rkTriW.x
             + texture2D(uRockNoise, vRockObjPos.xz * uRockScale) * rkTriW.y
             + texture2D(uRockNoise, vRockObjPos.xy * uRockScale) * rkTriW.z;
  // 오브젝트 공간 지층(수평 결) + 미세 결 + 점박
  float rkBand = 0.5 + 0.5 * sin(vRockObjPos.y * uRockStrata + rkTri.r * 5.5);
  float rkShade = 0.64 + 0.44 * rkTri.g + 0.24 * (rkBand - 0.5);
  rkShade *= mix(0.44, 1.20, clamp(vRockCavity, 0.0, 1.0));
  vec3 rkBase = diffuseColor.rgb * rkShade;
  rkBase = mix(rkBase, rkBase * vec3(0.84, 0.89, 0.95), vRockCut * 0.55);
  // 월드 공간 윗면 이끼 + 비바람 맞는 면 이끼
  vec4 rkMacro = texture2D(uRockNoise, vRockWPos.xz * 0.11 + vec2(0.37, 0.61));
  vec3 rkWN = normalize(vRockWNormal);
  float rkUp = smoothstep(0.16, 0.78, rkWN.y);
  float rkLee = max(dot(rkWN, normalize(uMossWindDir)), 0.0);
  float rkMossRaw = smoothstep(0.46, 0.80, rkMacro.r * 0.58 + rkMacro.g * 0.22 + rkUp * 0.30 + rkLee * 0.20 + rkTri.b * 0.10);
  float rkMossOut = clamp(rkMossRaw * (0.35 + 0.65 * rkUp) * uMossStrength * (1.0 - vRockCut * 0.55), 0.0, 0.86);
  vec3 rkMossCol = uMossColor * (0.68 + 0.55 * rkTri.b) * (0.78 + 0.40 * rkMacro.g);
  diffuseColor.rgb = mix(rkBase, rkMossCol, rkMossOut);
`;
const ROCK_ROUGH_BLOCK = `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor * (0.86 + 0.22 * rkTri.g), uCutRoughness, vRockCut);
  roughnessFactor = mix(roughnessFactor, 0.96, rkMossOut * 0.7);
`;

/** 바위 머티리얼 — onBeforeCompile 훅(오브젝트 Triplanar 지층 + 월드 이끼 + cut/weathered roughness) */
export function createRockMaterial(opts = {}) {
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const noiseTexture = opts.noiseTexture || makeProceduralNoiseTexture((seed ^ 0x51ab) >>> 0);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(0.56, 0.55, 0.52, THREE.SRGBColorSpace),
    roughness: 0.92,
    metalness: 0.0
  });
  material.name = 'nature_rock_triplanar';
  const uniforms = {
    uRockNoise: { value: noiseTexture },
    uRockScale: { value: opts.rockScale ?? 0.86 },
    uRockStrata: { value: opts.rockStrata ?? 23.0 },
    uMossColor: { value: new THREE.Color(0x55632e) },
    uMossWindDir: { value: new THREE.Vector3(-0.62, 0.22, 0.75).normalize() },
    uMossStrength: { value: opts.mossStrength ?? 0.92 },
    uCutRoughness: { value: opts.cutRoughness ?? 0.56 }
  };
  material.userData.natureKind = 'rock';
  material.userData.uniforms = uniforms;
  material.userData.noiseTexture = noiseTexture;
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uRockNoise = uniforms.uRockNoise;
    sh.uniforms.uRockScale = uniforms.uRockScale;
    sh.uniforms.uRockStrata = uniforms.uRockStrata;
    sh.uniforms.uMossColor = uniforms.uMossColor;
    sh.uniforms.uMossWindDir = uniforms.uMossWindDir;
    sh.uniforms.uMossStrength = uniforms.uMossStrength;
    sh.uniforms.uCutRoughness = uniforms.uCutRoughness;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + ROCK_VERT_HEAD)
      .replace('#include <begin_vertex>', ROCK_VERT_BLOCK);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + ROCK_FRAG_HEAD)
      .replace('#include <color_fragment>', ROCK_COLOR_BLOCK)
      .replace('#include <roughnessmap_fragment>', ROCK_ROUGH_BLOCK);
  };
  material.customProgramCacheKey = () => 'natureRockTriplanarV1';
  return material;
}

/** 바위 20종 풀 — 서로 다른 절단면 바위 지오메트리 + 공용 삼면체/이끼 머티리얼 */
export function createFracturedRockPool(opts = {}) {
  const count = opts.count ?? NATURE_STANDARD.rock.poolSize;
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const detail = opts.detail ?? NATURE_STANDARD.rock.icoDetail;
  const radius = opts.radius ?? 1.0;
  const noiseTexture = makeProceduralNoiseTexture((seed ^ 0x51ab) >>> 0);
  const material = createRockMaterial({ noiseTexture, seed, rockScale: opts.rockScale, rockStrata: opts.rockStrata, mossStrength: opts.mossStrength });
  const rocks = [];
  for (let i = 0; i < count; i++) rocks.push(buildFracturedRock(i, seed, detail, radius));
  const stats = {
    count,
    tris: rocks.map((r) => r.meta.tris),
    totalTris: rocks.reduce((s, r) => s + r.meta.tris, 0),
    cuts: rocks.map((r) => r.meta.cuts),
    radialCVMin: Math.min(...rocks.map((r) => r.meta.radialCV)),
    radialCVAvg: rocks.reduce((s, r) => s + r.meta.radialCV, 0) / count,
    facetRatioMin: Math.min(...rocks.map((r) => r.meta.facetRatio)),
    facetRatioAvg: rocks.reduce((s, r) => s + r.meta.facetRatio, 0) / count,
    sharpEdgeRateMin: Math.min(...rocks.map((r) => r.meta.sharpEdgeRate)),
    baseContactMin: Math.min(...rocks.map((r) => r.meta.baseContact)),
    fractureDotMin: Math.min(...rocks.map((r) => r.meta.fractureDot)),
    uniqueHashes: new Set(rocks.map((r) => r.meta.hash)).size
  };
  return {
    id: 'fracturedRockPool',
    seed, count, detail, radius,
    rocks,
    geometries: rocks.map((r) => r.geometry),
    material,
    noiseTexture,
    stats,
    dispose() {
      for (const r of rocks) r.geometry.dispose();
      material.dispose();
      noiseTexture.dispose();
    }
  };
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. ② createTreeLibrary — 원뿔/종이 탈출 공통 수목 5종
   ═════════════════════════════════════════════════════════════════════════════ */

/* ── 3-1. 256px 절차 알파 카드 페인터 (RGBA float 버퍼 · 브라우저=CanvasTexture / Node=DataTexture) ── */
function paintCell(species, cellIndex, seed) {
  const S = 256;
  const data = new Float32Array(S * S * 4);
  const rng = mulberry32((seed ^ hashSeed(species + ':cell:' + cellIndex)) >>> 0);

  function px(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= S || y >= S || a <= 0.002) return;
    const i = (y * S + x) * 4;
    const da = data[i + 3];
    const na = a + da * (1 - a);
    if (na <= 0) return;
    const w1 = a / na, w0 = (da * (1 - a)) / na;
    data[i] = clamp(r * w1 + data[i] * w0, 0, 1);
    data[i + 1] = clamp(g * w1 + data[i + 1] * w0, 0, 1);
    data[i + 2] = clamp(b * w1 + data[i + 2] * w0, 0, 1);
    data[i + 3] = na;
  }
  // 원형/타원 잎 블롭 — 극좌표 로브(lobes)로 참나무 톱니잎까지
  function leafBlob(cx, cy, len, wid, ang, col, col2, lobes = 0, lobeAmp = 0, phase = 0, midrib = true) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const R = Math.ceil(Math.max(len, wid) * 0.62 + 2);
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(S - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(S - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
      const u = lx / (len * 0.5), v = ly / (wid * 0.5);
      const rr = Math.hypot(u, v);
      if (rr > 1.35) continue;
      let shaped = rr;
      if (lobes > 0) shaped = rr * (1 - lobeAmp * Math.cos(lobes * Math.atan2(v, u) + phase));
      if (shaped >= 1.04) continue;
      const edge = clamp((1.04 - shaped) / 0.12, 0, 1);
      const t = clamp(lx / (len * 0.5) * 0.5 + 0.5, 0, 1);
      let r = col[0] + (col2[0] - col[0]) * t, g = col[1] + (col2[1] - col[1]) * t, b = col[2] + (col2[2] - col[2]) * t;
      if (midrib && Math.abs(v) < 0.10) { r *= 0.78; g *= 0.80; b *= 0.72; }
      px(x, y, r, g, b, edge);
    }
  }
  // 가는 선(가지·잎자루·솔잎) — 폭이 시작→끝으로 가늘어짐
  function stroke(x0, y0, x1, y1, w0, w1, col, col2 = null, alpha = 1) {
    const minX = Math.floor(Math.min(x0, x1) - w0 - 1), maxX = Math.ceil(Math.max(x0, x1) + w0 + 1);
    const minY = Math.floor(Math.min(y0, y1) - w0 - 1), maxY = Math.ceil(Math.max(y0, y1) + w0 + 1);
    const vx = x1 - x0, vy = y1 - y0;
    const L2 = vx * vx + vy * vy || 1;
    for (let y = Math.max(0, minY); y <= Math.min(S - 1, maxY); y++) for (let x = Math.max(0, minX); x <= Math.min(S - 1, maxX); x++) {
      const px0 = x + 0.5 - x0, py0 = y + 0.5 - y0;
      const t = clamp((px0 * vx + py0 * vy) / L2, 0, 1);
      const qx = px0 - vx * t, qy = py0 - vy * t;
      const d = Math.hypot(qx, qy);
      const hw = (w0 + (w1 - w0) * t) * 0.5;
      if (d > hw + 0.7) continue;
      const a = clamp((hw + 0.7 - d) / 0.9, 0, 1) * alpha;
      let r = col[0], g = col[1], b = col[2];
      if (col2) { r += (col2[0] - col[0]) * t; g += (col2[1] - col[1]) * t; b += (col2[2] - col[2]) * t; }
      px(x, y, r, g, b, a);
    }
  }
  const c = (r, g, b) => sRGB(r, g, b);
  const jitter = (col, amt = 0.16) => [col[0] + (rng() - 0.5) * amt, col[1] + (rng() - 0.5) * amt, col[2] + (rng() - 0.5) * amt * 0.8];

  const CX = 128, CY = 128;
  const fillR = 84;          // 모든 셀 공통 외곽 반경 — 빈 여백 최소화(카드 가장자리까지 채움)

  if (species === 'pine') {
    // 한국 소나무 — 바늘 다발(패드) 여러 덩이 + 굵은 가지 한 줄기
    const tufts = [16, 11, 7, 18][cellIndex];
    const needleBase = c(0.24, 0.42, 0.22), needleTip = c(0.50, 0.65, 0.34), needleLight = c(0.70, 0.78, 0.50);
    const twig = c(0.40, 0.29, 0.18), twig2 = c(0.55, 0.41, 0.25);
    const centers = [];
    for (let i = 0; i < tufts; i++) {
      const a = (i / tufts) * TAU + rng() * 0.9;
      const rad = Math.sqrt(0.12 + rng() * 0.88) * fillR;
      centers.push({ x: CX + Math.cos(a) * rad * 0.98, y: CY + Math.sin(a) * rad * 0.86, a });
    }
    // 굵은 가지: 아래 중앙에서 중심으로
    for (const t of centers.slice(0, 4)) stroke(CX - 8, 238, t.x, t.y, 6.5, 1.8, twig, twig2, 0.95);
    for (const t of centers) {
      const dirBase = Math.atan2(t.y - CY, t.x - CX);
      // 다발 속살(어두운 바늘 덩이) — 빈 여백 없이 속이 차게
      leafBlob(t.x, t.y, 36, 29, rng() * 3, jitter(needleBase, 0.08), jitter(needleTip, 0.10), 7, 0.14, rng() * 6.28, false);
      const nn = 26 + Math.floor(rng() * 10);
      for (let n = 0; n < nn; n++) {
        const ang = dirBase + (rng() - 0.5) * 2.6 + (n % 2 ? 0.18 : -0.18);
        const len = (25 + rng() * 19) * (cellIndex === 2 ? 0.94 : 1);
        const x1 = t.x + Math.cos(ang) * len, y1 = t.y + Math.sin(ang) * len;
        const col0 = jitter(needleBase, 0.10), col1 = rng() < 0.22 ? jitter(needleLight, 0.10) : jitter(needleTip, 0.12);
        stroke(t.x, t.y, x1, y1, 3.3, 1.1, col0, col1, 1);
      }
      // 다발 중심 눈(작은 갈색 봉오리)
      leafBlob(t.x, t.y, 9, 7, rng() * 3, twig2, twig, 0, 0, 0, false);
    }
  } else if (species === 'oak' || species === 'birch') {
    const isOak = species === 'oak';
    const counts = isOak ? [56, 40, 26, 66] : [104, 68, 42, 118];
    const lenBase = isOak ? [40, 56] : [21, 31];
    const widBase = isOak ? [24, 34] : [12, 18];
    const dark = isOak ? c(0.28, 0.44, 0.19) : c(0.42, 0.58, 0.24);
    const midc = isOak ? c(0.44, 0.60, 0.29) : c(0.58, 0.72, 0.36);
    const light = isOak ? c(0.66, 0.77, 0.43) : c(0.80, 0.88, 0.54);
    const twig = isOak ? c(0.40, 0.30, 0.20) : c(0.50, 0.43, 0.34);
    // 가는 가지 골격
    const nTwig = isOak ? 7 : 9;
    for (let i = 0; i < nTwig; i++) {
      const a = (i / nTwig) * TAU + rng() * 0.6;
      const r1 = fillR * (0.55 + rng() * 0.42);
      stroke(CX + (rng() - 0.5) * 14, CY + (rng() - 0.5) * 14, CX + Math.cos(a) * r1, CY + Math.sin(a) * r1 * 0.92, isOak ? 4.2 : 2.8, 1.2, twig, twig, 0.9);
    }
    const n = counts[cellIndex];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU * 3.0 + rng() * 1.2;
      const rad = Math.sqrt(0.035 + rng() * 0.965) * 108;
      const x = CX + Math.cos(a) * rad, y = CY + Math.sin(a) * rad * 0.9;
      const len = lenBase[0] + rng() * (lenBase[1] - lenBase[0]);
      const wid = widBase[0] + rng() * (widBase[1] - widBase[0]);
      const ang = rng() * TAU;
      // 위쪽·중심이 밝고 아래·가장자리가 어둡게
      const up = clamp(0.5 - (y - CY) / 220 + (rng() - 0.5) * 0.5, 0, 1);
      const col = jitter(up > 0.55 ? midc : dark, 0.10);
      const col2 = jitter(up > 0.42 ? light : midc, 0.12);
      if (isOak) leafBlob(x, y, len, wid, ang, col, col2, 5, 0.22, rng() * 6.28, true);
      else leafBlob(x, y, len, wid, ang, col, col2, 0, 0, 0, true);
    }
  } else if (species === 'willow') {
    // 개울가 버드나무 — 늘어진 버들잎 가닥(세로 커튼)
    const strands = [22, 16, 9, 26][cellIndex];
    const colDark = c(0.36, 0.50, 0.24), colMid = c(0.55, 0.69, 0.40), colLight = c(0.78, 0.85, 0.62);
    const twig = c(0.48, 0.42, 0.28);
    const anchors = [];
    for (let s = 0; s < strands; s++) {
      const xTop = 16 + (s + 0.5) / strands * (S - 32) + (rng() - 0.5) * 8;
      const yTop = 12 + rng() * 30;
      const len = 150 + rng() * 78;
      const sway = (rng() - 0.5) * 26;
      anchors.push({ xTop, yTop, len, sway });
      // 가는 가지(가닥 축)
      let prevX = xTop, prevY = yTop;
      const pts = [];
      for (let k = 1; k <= 8; k++) {
        const t = k / 8;
        const px2 = xTop + sway * Math.sin(t * 2.2 + s) * t;
        const py2 = yTop + len * t;
        pts.push({ x: px2, y: py2, t });
      }
      for (let k = 0; k < pts.length; k++) stroke(prevX, prevY, pts[k].x, pts[k].y, 2.2, 1.0, twig, twig, 0.9);
      // 버들잎: 가닥을 따라 좌우로 늘어짐
      for (const p of pts) {
        for (let l = 0; l < 3; l++) {
          const lx = p.x + (rng() - 0.5) * 12, ly = p.y + (rng() - 0.5) * 10;
          const ang = Math.PI / 2 + (rng() - 0.5) * 1.0 + (l % 2 ? 0.35 : -0.35);
          const t = clamp(1 - p.t * 0.7 + (rng() - 0.5) * 0.3, 0, 1);
          const col = jitter(t > 0.5 ? colMid : colDark, 0.10);
          const col2 = jitter(t > 0.35 ? colLight : colMid, 0.10);
          leafBlob(lx, ly, 15 + rng() * 9, 5.2 + rng() * 2.2, ang, col, col2, 0, 0, 0, true);
        }
      }
    }
  } else if (species === 'dead') {
    // 폐허 고사목 — 마른 가지 골격(재귀 3단)
    const bark = c(0.42, 0.36, 0.29), bark2 = c(0.70, 0.64, 0.54);
    function branch(x0, y0, ang, len, w, depth) {
      const bend = (rng() - 0.5) * 0.5;
      const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
      const mx = (x0 + x1) / 2 + Math.cos(ang + 1.57) * len * bend * 0.25;
      const my = (y0 + y1) / 2 + Math.sin(ang + 1.57) * len * bend * 0.25;
      const col = jitter(depth === 0 ? bark : bark2, 0.10);
      stroke(x0, y0, mx, my, w, w * 0.72, col, col, 1);
      stroke(mx, my, x1, y1, w * 0.72, w * 0.35, col, bark2, 1);
      if (depth < 2) {
        const kids = depth === 0 ? 4 : 2;
        for (let k = 0; k < kids; k++) {
          const na = ang + (k - (kids - 1) / 2) * (depth === 0 ? 0.72 : 0.9) + (rng() - 0.5) * 0.35;
          branch(x1, y1, na, len * (0.55 + rng() * 0.2), Math.max(1.2, w * 0.52), depth + 1);
        }
      }
    }
    // 아래 중앙에서 위로 갈라지는 줄기 3갈래 — 셀을 꽉 채움
    branch(CX - 6, 252, -Math.PI / 2 - 0.18, 104, 11.5, 0);
    branch(CX + 4, 252, -Math.PI / 2 + 0.30, 92, 9.5, 0);
    branch(CX, 246, -Math.PI / 2 + 0.02, 116, 7.5, 1);
    branch(CX - 20, 253, -Math.PI / 2 - 0.55, 76, 6.0, 1);
    branch(CX + 22, 253, -Math.PI / 2 + 0.62, 72, 5.6, 1);
  }
  return data;
}

function cellStats(data, S = 256) {
  let opaque = 0, minX = S, maxX = -1, minY = S, maxY = -1;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = data[(y * S + x) * 4 + 3];
    if (a > 0.5) {
      opaque++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const coverage = opaque / (S * S);
  const fillX = maxX >= minX ? (maxX - minX + 1) / S : 0;
  const fillY = maxY >= minY ? (maxY - minY + 1) / S : 0;
  return { coverage, fillX, fillY, bboxFill: fillX * fillY, minX, maxX, minY, maxY };
}

function bufferToTexture(buf, S, { atlas = false } = {}) {
  const rgba = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    rgba[i * 4] = Math.round(clamp(buf[i * 4], 0, 1) * 255);
    rgba[i * 4 + 1] = Math.round(clamp(buf[i * 4 + 1], 0, 1) * 255);
    rgba[i * 4 + 2] = Math.round(clamp(buf[i * 4 + 2], 0, 1) * 255);
    rgba[i * 4 + 3] = Math.round(clamp(buf[i * 4 + 3], 0, 1) * 255);
  }
  let tex;
  const hasDoc = typeof document !== 'undefined' && typeof document.createElement === 'function';
  if (hasDoc) {
    const canvas = document.createElement('canvas');
    canvas.width = S; canvas.height = S;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(S, S);
    img.data.set(rgba);
    ctx.putImageData(img, 0, 0);
    tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.userData.canvas = canvas;
  } else {
    tex = new THREE.DataTexture(rgba, S, S, THREE.RGBAFormat);
  }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = atlas ? THREE.ClampToEdgeWrapping : THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.userData.rgba = rgba;
  tex.needsUpdate = true;
  return tex;
}

/** 수종별 2×2 아틀라스(512px = 256px 셀 × 4) — 셀 0:큰 · 1:중간 · 2:작은 · 3:속 채움 */
function makeFoliageAtlas(species, seed, cellSize = 256) {
  const S = cellSize;
  const SIZE = S * 2;
  const atlas = new Float32Array(SIZE * SIZE * 4);
  const stats = [];
  for (let cell = 0; cell < 4; cell++) {
    const buf = paintCell(species, cell, (seed ^ hashSeed('atlas:' + species)) >>> 0);
    stats.push(cellStats(buf, S));
    const ox = (cell % 2) * S, oy = Math.floor(cell / 2) * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const si = (y * S + x) * 4, di = ((y + oy) * SIZE + (x + ox)) * 4;
      atlas[di] = buf[si]; atlas[di + 1] = buf[si + 1]; atlas[di + 2] = buf[si + 2]; atlas[di + 3] = buf[si + 3];
    }
  }
  const tex = bufferToTexture(atlas, SIZE, { atlas: true });
  tex.userData.cellSize = S;
  tex.userData.atlasSize = SIZE;
  tex.userData.cells = 4;
  tex.userData.cellStats = stats;
  return tex;
}

/** 단일 256px 카드(관목·고사리) — scatter 밑동 3단 식재용 */
function makeUnderstoryTexture(kind, seed, cellSize = 256) {
  const S = cellSize;
  const rng = mulberry32((seed ^ hashSeed('under:' + kind)) >>> 0);
  const buf = new Float32Array(S * S * 4);
  function px(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= S || y >= S || a <= 0.002) return;
    const i = (y * S + x) * 4; const da = buf[i + 3]; const na = a + da * (1 - a); if (na <= 0) return;
    const w1 = a / na, w0 = (da * (1 - a)) / na;
    buf[i] = clamp(r * w1 + buf[i] * w0, 0, 1); buf[i + 1] = clamp(g * w1 + buf[i + 1] * w0, 0, 1); buf[i + 2] = clamp(b * w1 + buf[i + 2] * w0, 0, 1); buf[i + 3] = na;
  }
  function blob(cx, cy, len, wid, ang, col, col2) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const R = Math.ceil(len * 0.58 + 2);
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(S - 1, Math.ceil(cy + R)); y++)
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(S - 1, Math.ceil(cx + R)); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
        const u = lx / (len * 0.5), v = ly / (wid * 0.5);
        const rr = Math.hypot(u, v);
        if (rr >= 1.04) continue;
        const edge = clamp((1.04 - rr) / 0.12, 0, 1);
        const t = clamp(lx / (len * 0.5) * 0.5 + 0.5, 0, 1);
        px(x, y, col[0] + (col2[0] - col[0]) * t, col[1] + (col2[1] - col[1]) * t, col[2] + (col2[2] - col[2]) * t, edge);
      }
  }
  function line(x0, y0, x1, y1, w0, w1, col, col2) {
    const minX = Math.floor(Math.min(x0, x1) - w0), maxX = Math.ceil(Math.max(x0, x1) + w0);
    const minY = Math.floor(Math.min(y0, y1) - w0), maxY = Math.ceil(Math.max(y0, y1) + w0);
    const vx = x1 - x0, vy = y1 - y0, L2 = vx * vx + vy * vy || 1;
    for (let y = Math.max(0, minY); y <= Math.min(S - 1, maxY); y++) for (let x = Math.max(0, minX); x <= Math.min(S - 1, maxX); x++) {
      const px0 = x + 0.5 - x0, py0 = y + 0.5 - y0;
      const t = clamp((px0 * vx + py0 * vy) / L2, 0, 1);
      const d = Math.hypot(px0 - vx * t, py0 - vy * t);
      const hw = (w0 + (w1 - w0) * t) * 0.5;
      if (d > hw + 0.7) continue;
      px(x, y, col[0] + (col2[0] - col[0]) * t, col[1] + (col2[1] - col[1]) * t, col[2] + (col2[2] - col[2]) * t, clamp((hw + 0.7 - d) / 0.9, 0, 1));
    }
  }
  const jit = (col, a = 0.12) => [col[0] + (rng() - 0.5) * a, col[1] + (rng() - 0.5) * a, col[2] + (rng() - 0.5) * a * 0.8];
  if (kind === 'shrub') {
    const dark = sRGB(0.28, 0.44, 0.19), mid = sRGB(0.44, 0.60, 0.29), light = sRGB(0.66, 0.77, 0.43);
    const twig = sRGB(0.42, 0.32, 0.20);
    for (let i = 0; i < 6; i++) line(128 + (rng() - 0.5) * 20, 246, 128 + (rng() - 0.5) * 120, 240 - rng() * 150, 4, 1.2, twig, twig);
    for (let i = 0; i < 34; i++) {
      const a = rng() * TAU, rad = Math.sqrt(rng()) * 96;
      const x = 128 + Math.cos(a) * rad, y = 132 + Math.sin(a) * rad * 0.72;
      const len = 26 + rng() * 22, wid = 17 + rng() * 13;
      const up = clamp(0.5 - (y - 132) / 190 + (rng() - 0.5) * 0.5, 0, 1);
      blob(x, y, len, wid, rng() * TAU, jit(up > 0.55 ? mid : dark), jit(up > 0.4 ? light : mid));
    }
  } else {
    // fern — 아래 중앙 뿌리에서 부챗살처럼 뻗는 우상복엽(잎깃 2열)
    const dark = sRGB(0.26, 0.45, 0.19), mid = sRGB(0.42, 0.62, 0.29), light = sRGB(0.68, 0.82, 0.44);
    const stem = sRGB(0.46, 0.50, 0.26);
    const fronds = 8;
    for (let f = 0; f < fronds; f++) {
      const spread = -Math.PI / 2 + ((f + 0.5) / fronds - 0.5) * 2.55 + (rng() - 0.5) * 0.15;
      const len = 104 + rng() * 26;
      const bx = 128 + (rng() - 0.5) * 14, by = 246;
      const cx1 = bx + Math.cos(spread) * len * 0.55, cy1 = by + Math.sin(spread) * len * 0.55 - 10;
      const tx = bx + Math.cos(spread) * len, ty = by + Math.sin(spread) * len;
      line(bx, by, cx1, cy1, 3.0, 2.2, stem, stem);
      line(cx1, cy1, tx, ty, 2.2, 0.8, stem, stem);
      const steps = 13;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const qx = bx + (tx - bx) * t + Math.cos(spread + 1.57) * (10 * Math.sin(t * 3.1));
        const qy = by + (ty - by) * t;
        const plen = (26 - 16 * t) * (0.8 + rng() * 0.4);
        for (const side of [-1, 1]) {
          const ang = spread + side * 1.18 + (rng() - 0.5) * 0.2;
          const col = jit(t > 0.5 ? mid : dark, 0.10), col2 = jit(t > 0.3 ? light : mid, 0.10);
          blob(qx + Math.cos(ang) * plen * 0.42, qy + Math.sin(ang) * plen * 0.42, plen, 8.5 - 3.5 * t, ang, col, col2);
        }
      }
    }
  }
  const tex = bufferToTexture(buf, S, { atlas: false });
  tex.userData.cellStats = [cellStats(buf, S)];
  return tex;
}

/* ── 3-2. 껍질/잎 바람 셰이더 훅 ── */
export function createBarkMaterial(opts = {}) {
  const noiseTexture = opts.noiseTexture || makeProceduralNoiseTexture((DEFAULT_SEED ^ 0x7a11) >>> 0);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
  material.name = 'nature_bark';
  const uniforms = {
    uBarkNoise: { value: noiseTexture },
    uBarkMossColor: { value: new THREE.Color(0x4e5c2c) }
  };
  material.userData.natureKind = 'bark';
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uBarkNoise = uniforms.uBarkNoise;
    sh.uniforms.uBarkMossColor = uniforms.uBarkMossColor;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBarkMoss;\nvarying float vBarkMoss;\nvarying vec3 vBarkPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBarkMoss = aBarkMoss;\n  vBarkPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uBarkNoise;\nuniform vec3 uBarkMossColor;\nvarying float vBarkMoss;\nvarying vec3 vBarkPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 bkUv = vec2(vBarkPos.x * 0.9 + vBarkPos.z * 0.9, vBarkPos.y * 0.55);
  vec4 bk = texture2D(uBarkNoise, bkUv);
  vec4 bk2 = texture2D(uBarkNoise, vec2(vBarkPos.x * 2.3 + vBarkPos.z * 2.1, vBarkPos.y * 0.22));
  float bkGrain = 0.72 + 0.34 * bk.g + 0.20 * (bk2.r - 0.5);
  diffuseColor.rgb *= bkGrain;
  float bkMoss = smoothstep(0.30, 0.78, vBarkMoss * (0.55 + 0.75 * bk2.r) + bk.g * 0.25);
  diffuseColor.rgb = mix(diffuseColor.rgb, uBarkMossColor * (0.65 + 0.6 * bk.b), bkMoss * 0.85);
`);
  };
  material.customProgramCacheKey = () => 'natureBarkV1';
  return material;
}

export function createFoliageMaterial(texture, opts = {}) {
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: 0xffffff,
    alphaTest: NATURE_STANDARD.tree.alphaTest,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    vertexColors: true,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: texture,
    emissiveIntensity: opts.emissiveIntensity ?? 0.20
  });
  material.name = opts.name || 'nature_foliage';
  const uniforms = {
    uTime: { value: opts.time ?? 0 },
    uWindStrength: { value: opts.windStrength ?? 1.0 },
    uWindDir: { value: new THREE.Vector3(0.92, 0.0, 0.42).normalize() }
  };
  material.userData.natureKind = 'foliage';
  material.userData.uniforms = uniforms;
  material.userData.swingEnabled = opts.sway !== false;
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uWindStrength = uniforms.uWindStrength;
    sh.uniforms.uWindDir = uniforms.uWindDir;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec3 uWindDir;\nattribute float aSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vec4 folW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    folW = instanceMatrix * folW;
  #endif
  folW = modelMatrix * folW;
  float folPhase = folW.x * 0.31 + folW.z * 0.27 + folW.y * 0.11;
  float folWave = sin(uTime * 1.45 + folPhase) * 0.55 + sin(uTime * 2.35 + folPhase * 1.9 + 1.3) * 0.22 + 0.30;
  transformed += uWindDir * (folWave * aSway * uWindStrength);
`);
  };
  material.customProgramCacheKey = () => 'natureFoliageV1';
  return material;
}

/* ── 3-3. 지오메트리 어큐뮬레이터 · 튜브/카드 프리미티브 ── */
function newAcc() { return { pos: [], nor: [], uv: [], col: [], moss: [], sway: [] }; }

function finishGeo(acc, kind) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  if (kind === 'bark') g.setAttribute('aBarkMoss', new THREE.Float32BufferAttribute(acc.moss, 1));
  else g.setAttribute('aSway', new THREE.Float32BufferAttribute(acc.sway, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function pushTube(acc, pts, radii, radial, colorFn, mossFn, uvScale = 0.6, swayAmt = 0) {
  const n = pts.length;
  const ringLen = [0];
  for (let i = 1; i < n; i++) ringLen.push(ringLen[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const totalLen = Math.max(ringLen[n - 1], 1e-4);
  const rings = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
    let tx = p1[0] - p0[0], ty = p1[1] - p0[1], tz = p1[2] - p0[2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const ref = Math.abs(ty) > 0.92 ? [1, 0, 0] : [0, 1, 0];
    let sx = ty * ref[2] - tz * ref[1], sy = tz * ref[0] - tx * ref[2], sz = tx * ref[1] - ty * ref[0];
    const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    const ux = sy * tz - sz * ty, uy = sz * tx - sx * tz, uz = sx * ty - sy * tx;
    const t = i / (n - 1);
    const ring = [];
    // 각도별 색/이끼를 심 메시 방향으로 계산
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const dx = sx * ca + ux * sa, dy = sy * ca + uy * sa, dz = sz * ca + uz * sa;
      const p = [pts[i][0] + dx * radii[i], pts[i][1] + dy * radii[i], pts[i][2] + dz * radii[i]];
      const col = colorFn(t, j / radial, p);
      const moss = mossFn ? mossFn(t, p) : 0;
      ring.push({ x: p[0], y: p[1], z: p[2], nx: dx, ny: dy, nz: dz, u: j / radial, v: ringLen[i] * uvScale, col, moss, t });
    }
    rings.push(ring);
  }
  const emit = (A, B, C) => {
    // 감기 검증: 면 법선이 정점 노멀 평균과 반대면 교체
    const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z;
    const vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
    const fnx = uy * vz - uz * vy, fny = uz * vx - ux * vz, fnz = ux * vy - uy * vx;
    const ax = A.nx + B.nx + C.nx, ay = A.ny + B.ny + C.ny, az = A.nz + B.nz + C.nz;
    let ord = [A, B, C];
    if (fnx * ax + fny * ay + fnz * az < 0) ord = [A, C, B];
    for (const P of ord) {
      acc.pos.push(P.x, P.y, P.z);
      acc.nor.push(P.nx, P.ny, P.nz);
      acc.uv.push(P.u, P.v);
      acc.col.push(P.col[0], P.col[1], P.col[2]);
      if (acc.moss) acc.moss.push(P.moss);
      if (acc.sway) acc.sway.push(P.t * swayAmt);
    }
  };
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const A = rings[i][j], B = rings[i][j + 1], C = rings[i + 1][j], D = rings[i + 1][j + 1];
      emit(A, C, B); emit(B, C, D);
    }
  }
}

/** 알파 카드 쿼드 — 구형 노멀 + 아틀라스 셀 UV + 수관 색 변주 + 바람 무게 */
function pushCard(acc, o) {
  const {
    x = 0, y = 0, z = 0, w = 1.6, h = 1.4,
    yaw = 0, pitch = 0, roll = 0,
    cell = 0, atlas = true,
    crown = [0, 4, 0], upBias = 0.22,
    tint = [1, 1, 1], brightness = 1, variation = 1,
    sway = 0.14, swayAnchorY = 1.2, heightRef = 7, trunkX = 0, trunkZ = 0
  } = o;
  const eul = new THREE.Euler(pitch, yaw, roll, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(eul);
  const local = [[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]];
  const pad = 0.004;
  let u0, u1, v0, v1;
  if (atlas) {
    const c0 = cell % 2, r0 = Math.floor(cell / 2) % 2;
    u0 = c0 * 0.5 + pad; u1 = (c0 + 1) * 0.5 - pad;
    v0 = r0 * 0.5 + pad; v1 = (r0 + 1) * 0.5 - pad;
  } else { u0 = pad; u1 = 1 - pad; v0 = pad; v1 = 1 - pad; }
  // 정점 순서: 0 좌하 · 1 우하 · 2 우상 · 3 좌상 (v0 = 이미지 위, flipY=false)
  const uvs = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
  const order = [0, 1, 2, 0, 2, 3];
  const P = [];
  for (let k = 0; k < 4; k++) {
    const v = new THREE.Vector3(local[k][0], local[k][1], local[k][2]).applyQuaternion(q);
    P.push([x + v.x, y + v.y, z + v.z]);
  }
  for (const k of order) {
    const p = P[k];
    let dx = p[0] - crown[0], dy = p[1] - crown[1], dz = p[2] - crown[2];
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    let nx = dx, ny = dy + upBias, nz = dz;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const hd = Math.hypot(p[0] - trunkX, p[2] - trunkZ);
    const hf = clamp((p[1] - swayAnchorY) / Math.max(0.5, heightRef - swayAnchorY), 0, 1);
    const hs = clamp(hd / 3.0, 0, 1);
    const sw = sway * (0.30 + 0.70 * hf) * (0.45 + 0.55 * hs);
    const br = brightness * (0.94 + 0.10 * variation);
    acc.pos.push(p[0], p[1], p[2]);
    acc.nor.push(nx, ny, nz);
    acc.uv.push(uvs[k][0], uvs[k][1]);
    acc.col.push(tint[0] * br, tint[1] * br, tint[2] * br);
    if (acc.sway) acc.sway.push(sw);
  }
}

function makeTrunkPts(rng, height, baseR, leanX = 0, leanZ = 0, bendAmp = 0.14, segs = 8, flare = 1) {
  const phase = rng() * TAU, phase2 = rng() * TAU;
  const pts = [], radii = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const bendFade = Math.pow(t, 1.25) * Math.sin(Math.PI * Math.min(1, t * 1.08));
    const x = leanX * t + Math.sin(t * 3.1 + phase) * bendAmp * bendFade;
    const z = leanZ * t + Math.cos(t * 2.4 + phase2) * bendAmp * 0.7 * bendFade;
    const y = height * t;
    pts.push([x, y, z]);
    const fl = (1 + 0.95 * Math.exp(-t * 22) + 0.22 * Math.exp(-t * 8)) * flare;
    const taper = Math.max(0.06, 1 - 0.86 * Math.pow(t, 0.88));
    radii.push(Math.max(0.012, baseR * fl * taper));
  }
  return { pts, radii, height };
}
function sampleTrunk(tp, t) {
  const n = tp.pts.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f)), k = f - i;
  const a = tp.pts[i], b = tp.pts[i + 1];
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, r: tp.radii[i] + (tp.radii[i + 1] - tp.radii[i]) * k };
}

function pushRoots(acc, rng, count, baseR, colorFn, H) {
  const az0 = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const az = az0 + (i / count) * TAU + (rng() - 0.5) * 0.55;
    const reach = baseR * (2.6 + rng() * 1.9);
    const cs = Math.cos(az), sn = Math.sin(az);
    const start = [cs * baseR * 0.45, baseR * 1.55, sn * baseR * 0.45];
    const mid = [cs * reach * 0.58, baseR * 0.72, sn * reach * 0.58];
    const end = [cs * reach, 0.015, sn * reach];
    pushTube(acc, [start, mid, end], [baseR * 0.62, baseR * 0.42, baseR * 0.12], 5, colorFn, (t) => 0.95 - t * 0.72, 1.0);
  }
}

/* ── 3-4. 수종별 빌더 ── */
function barkPalette(species, rng) {
  const jit = (c, a = 0.12) => [clamp(c[0] * (1 + (rng() - 0.5) * a * 2), 0, 1), clamp(c[1] * (1 + (rng() - 0.5) * a * 2), 0, 1), clamp(c[2] * (1 + (rng() - 0.5) * a * 2), 0, 1)];
  if (species === 'pine') {
    const low = sRGB(0.40, 0.29, 0.20), hi = sRGB(0.29, 0.22, 0.16);
    return (t) => jit(lerp3(low, hi, clamp(t * 1.15, 0, 1)));
  }
  if (species === 'oak') {
    const a = sRGB(0.37, 0.32, 0.25), b = sRGB(0.29, 0.25, 0.20);
    return (t) => jit(lerp3(a, b, Math.sin(t * 9.0) * 0.5 + 0.5));
  }
  if (species === 'birch') {
    const w = sRGB(0.88, 0.87, 0.82), g = sRGB(0.70, 0.68, 0.63), k = sRGB(0.14, 0.13, 0.12);
    return (t, ang) => {
      const r = rng();
      if (r < 0.10) return jit(k, 0.08);
      if (r < 0.22) return jit(g, 0.08);
      return jit(w, 0.05);
    };
  }
  if (species === 'willow') {
    const a = sRGB(0.32, 0.28, 0.20), b = sRGB(0.24, 0.21, 0.16);
    return (t) => jit(lerp3(a, b, t));
  }
  // dead
  const a = sRGB(0.51, 0.48, 0.43), b = sRGB(0.36, 0.33, 0.29);
  return (t) => jit(lerp3(a, b, Math.abs(Math.sin(t * 7.0 + rng() * 0.4)) * 0.6));
}
function mossBaseFn(H, scale = 1.15) {
  return (t, p) => clamp(1 - p[1] / (scale * (H * 0.16 + 0.45)), 0, 1);
}

function buildPineTree(seed) {
  const H = SPECIES.pine.height;
  const rng = mulberry32((seed ^ 0x901e) >>> 0);
  const trunk = newAcc(), fol = newAcc();
  const bark = barkPalette('pine', rng);
  const crown = [0, H * 0.56, 0];
  const tp = makeTrunkPts(rng, H * 0.92, SPECIES.pine.trunkR, 0.16 * (rng() - 0.5), 0.16 * (rng() - 0.5), 0.14, 8);
  pushTube(trunk, tp.pts, tp.radii, 7, bark, mossBaseFn(H), 0.55);
  pushRoots(trunk, rng, 5, SPECIES.pine.trunkR, bark, H);
  let big = 0, med = 0, small = 0, limbs = 0;
  const cardTint = [0.94, 1.0, 0.92];
  // 가지 7개 — 아래가 길고 위로 갈수록 짧아지는 소나무 층
  const NB = 7;
  for (let b = 0; b < NB; b++) {
    const t = 0.42 + (b / (NB - 1)) * 0.45 + (rng() - 0.5) * 0.03;
    const az = b * 2.399 + rng() * 0.55;
    const base = sampleTrunk(tp, t);
    const len = (1.95 - (t - 0.42) * 1.45) * (0.9 + rng() * 0.22);
    const rise = 0.30 + rng() * 0.24;
    const cs = Math.cos(az), sn = Math.sin(az), cr = Math.cos(rise), sr = Math.sin(rise);
    const dir = [cs * cr, sr, sn * cr];
    const bpts = [
      [base.x, base.y, base.z],
      [base.x + dir[0] * len * 0.34, base.y + dir[1] * len * 0.34 + 0.05, base.z + dir[2] * len * 0.34],
      [base.x + dir[0] * len * 0.68, base.y + dir[1] * len * 0.66, base.z + dir[2] * len * 0.68],
      [base.x + dir[0] * len, base.y + dir[1] * len * 0.92 + 0.02, base.z + dir[2] * len]
    ];
    const r0 = Math.max(0.028, base.r * 0.55);
    pushTube(trunk, bpts, [r0, r0 * 0.72, r0 * 0.46, r0 * 0.2], 5, bark, () => 0, 0.8);
    const tip = bpts[3];
    const px = tip[0] - dir[0] * 0.35, py = tip[1] + 0.16, pz = tip[2] - dir[2] * 0.35;
    // 큰 카드 2 (위를 향해 눕힌 소나무 잎 패드)
    pushCard(fol, { x: px, y: py + 0.16, z: pz, w: 1.72, h: 1.4, yaw: az + 0.2, pitch: -1.12 + rng() * 0.25, roll: (rng() - 0.5) * 0.9, cell: 0, crown, tint: cardTint, brightness: 0.98, variation: rng(), sway: 0.15, heightRef: H, trunkX: 0, trunkZ: 0 });
    big++;
    pushCard(fol, { x: px + Math.cos(az + 1.57) * 0.34, y: py + 0.02, z: pz + Math.sin(az + 1.57) * 0.34, w: 1.5, h: 1.25, yaw: az + (rng() - 0.5) * 0.7, pitch: -1.0 + rng() * 0.45, roll: (rng() - 0.5) * 1.3, cell: 0, crown, tint: cardTint, brightness: 0.9, variation: rng(), sway: 0.15, heightRef: H });
    big++;
    // 중간 2
    pushCard(fol, { x: px - Math.cos(az + 1.57) * 0.32, y: py + 0.05, z: pz - Math.sin(az + 1.57) * 0.32, w: 1.24, h: 1.04, yaw: az + 1.2, pitch: -0.85 + rng() * 0.5, roll: (rng() - 0.5) * 1.5, cell: 1, crown, tint: cardTint, brightness: 0.84, variation: rng(), sway: 0.17, heightRef: H });
    med++;
    pushCard(fol, { x: px + dir[0] * 0.28, y: py + 0.3, z: pz + dir[2] * 0.28, w: 1.12, h: 0.95, yaw: az - 0.4, pitch: -1.2 + rng() * 0.3, roll: (rng() - 0.5) * 1.0, cell: 1, crown, tint: cardTint, brightness: 0.9, variation: rng(), sway: 0.16, heightRef: H });
    med++;
    // 작은 1
    pushCard(fol, { x: px, y: py - 0.12, z: pz, w: 0.86, h: 0.74, yaw: rng() * TAU, pitch: -0.8 + rng() * 0.7, roll: (rng() - 0.5) * 2.0, cell: 2, crown, tint: cardTint, brightness: 0.8, variation: rng(), sway: 0.19, heightRef: H });
    small++;
  }
  // 꼭대기 수관 4장
  const top = sampleTrunk(tp, 0.95);
  pushCard(fol, { x: top.x, y: top.y + 0.34, z: top.z, w: 1.5, h: 1.25, yaw: rng() * TAU, pitch: -1.05 + rng() * 0.2, roll: rng() * TAU, cell: 0, crown, tint: cardTint, brightness: 1.0, variation: rng(), sway: 0.2, heightRef: H });
  big++;
  pushCard(fol, { x: top.x + 0.25, y: top.y + 0.05, z: top.z - 0.2, w: 1.3, h: 1.1, yaw: rng() * TAU, pitch: -0.55 + rng() * 0.3, roll: rng() * TAU, cell: 1, crown, tint: cardTint, brightness: 0.94, variation: rng(), sway: 0.2, heightRef: H });
  med++;
  pushCard(fol, { x: top.x - 0.3, y: top.y - 0.05, z: top.z + 0.2, w: 1.22, h: 1.02, yaw: rng() * TAU, pitch: -0.45 + rng() * 0.3, roll: rng() * TAU, cell: 1, crown, tint: cardTint, brightness: 0.9, variation: rng(), sway: 0.2, heightRef: H });
  med++;
  pushCard(fol, { x: top.x, y: top.y - 0.35, z: top.z + 0.25, w: 0.9, h: 0.78, yaw: rng() * TAU, pitch: 0.3 + rng() * 0.4, roll: rng() * TAU, cell: 2, crown, tint: cardTint, brightness: 0.84, variation: rng(), sway: 0.18, heightRef: H });
  small++;
  // 안쪽 굵은 가지 3본 — 잎 카드 틈새로 비쳐 보인다
  for (let i = 0; i < 3; i++) {
    const t = 0.52 + i * 0.075;
    const base = sampleTrunk(tp, t);
    const az = i * 2.1 + 0.5 + rng() * 0.4;
    const len = 1.28 - i * 0.12;
    const rise = 0.24 + rng() * 0.12;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    pushTube(trunk, [
      [base.x, base.y, base.z],
      [base.x + dir[0] * len * 0.5, base.y + dir[1] * len * 0.5, base.z + dir[2] * len * 0.5],
      [base.x + dir[0] * len, base.y + dir[1] * len * 0.9, base.z + dir[2] * len]
    ], [Math.max(0.034, base.r * 0.62), Math.max(0.026, base.r * 0.42), 0.016], 5, bark, () => 0, 0.8);
    limbs++;
  }
  return { trunk, foliage: fol, meta: { cards: { big, medium: med, small, total: big + med + small }, innerLimbs: limbs, roots: 5, crownCenter: crown, crownRadius: SPECIES.pine.crownR, rootFlareRatio: tp.radii[0] / tp.radii[4], foliageKind: 'needles' } };
}

function buildOakTree(seed) {
  const H = SPECIES.oak.height;
  const rng = mulberry32((seed ^ 0x0ac) >>> 0);
  const trunk = newAcc(), fol = newAcc();
  const bark = barkPalette('oak', rng);
  const crown = [0, H * 0.66, 0];
  const tp = makeTrunkPts(rng, H * 0.66, SPECIES.oak.trunkR, 0.1 * (rng() - 0.5), 0.1 * (rng() - 0.5), 0.16, 8);
  pushTube(trunk, tp.pts, tp.radii, 7, bark, mossBaseFn(H), 0.55);
  pushRoots(trunk, rng, 6, SPECIES.oak.trunkR, bark, H);
  let big = 0, med = 0, small = 0, limbs = 0;
  const tint = [0.96, 1.0, 0.9];
  // 1차 굵은 가지 4~5본 + 2차 가지
  const NP = 5;
  for (let i = 0; i < NP; i++) {
    const t = 0.44 + (i / NP) * 0.14 + (rng() - 0.5) * 0.02;
    const base = sampleTrunk(tp, t);
    const az = i * (TAU / NP) * 0.98 + rng() * 0.4 + 0.3;
    const rise = 0.62 + rng() * 0.26;
    const len = 2.05 + (rng() - 0.5) * 0.4;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    const p1 = [base.x + dir[0] * len * 0.42, base.y + dir[1] * len * 0.46 + 0.08, base.z + dir[2] * len * 0.42];
    const p2 = [base.x + dir[0] * len * 0.78, base.y + dir[1] * len * 0.86 + 0.12, base.z + dir[2] * len * 0.78];
    const p3 = [base.x + dir[0] * len, base.y + dir[1] * len * 1.12 + 0.1, base.z + dir[2] * len];
    const r0 = Math.max(0.05, base.r * 0.66);
    pushTube(trunk, [[base.x, base.y, base.z], p1, p2, p3], [r0, r0 * 0.72, r0 * 0.46, r0 * 0.2], 6, bark, () => 0, 0.75);
    // 2차 가는 가지 2본
    for (let k = 0; k < 2; k++) {
      const start = k === 0 ? p1 : p2;
      const a2 = az + (k === 0 ? 0.85 : -0.8) + (rng() - 0.5) * 0.3;
      const r2 = 0.45 + rng() * 0.35;
      const l2 = 0.95 + rng() * 0.45;
      const d2 = [Math.cos(a2) * Math.cos(r2), Math.sin(r2), Math.sin(a2) * Math.cos(r2)];
      pushTube(trunk, [start, [start[0] + d2[0] * l2 * 0.55, start[1] + d2[1] * l2 * 0.55 + 0.06, start[2] + d2[2] * l2 * 0.55], [start[0] + d2[0] * l2, start[1] + d2[1] * l2 + 0.1, start[2] + d2[2] * l2]], [r0 * 0.34, r0 * 0.22, r0 * 0.1], 5, bark, () => 0, 0.8);
    }
  }
  // 안쪽 굵은 가지 3본(수관 속 골격)
  for (let i = 0; i < 3; i++) {
    const t = 0.52 + i * 0.055;
    const base = sampleTrunk(tp, t);
    const az = i * 2.2 + 0.9 + rng() * 0.3;
    const rise = 0.72 + rng() * 0.2, len = 1.35 + rng() * 0.3;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    pushTube(trunk, [[base.x, base.y, base.z], [base.x + dir[0] * len * 0.55, base.y + dir[1] * len * 0.55, base.z + dir[2] * len * 0.55], [base.x + dir[0] * len, base.y + dir[1] * len * 0.95, base.z + dir[2] * len]], [Math.max(0.036, base.r * 0.6), Math.max(0.026, base.r * 0.4), 0.016], 5, bark, () => 0, 0.8);
    limbs++;
  }
  // 수관 껍질 카드 — 큰 7 · 중간 12 · 작은 10
  for (let i = 0; i < 7; i++) {
    const az = (i / 7) * TAU + rng() * 0.4;
    const rad = 1.8 + rng() * 0.45;
    const y = H * (0.58 + rng() * 0.25);
    pushCard(fol, { x: Math.cos(az) * rad, y, z: Math.sin(az) * rad, w: 2.5, h: 2.15, yaw: Math.PI / 2 - az + (rng() - 0.5) * 0.5, pitch: (rng() - 0.5) * 0.5, roll: (rng() - 0.5) * 1.1, cell: 0, crown, tint, brightness: 0.94 + rng() * 0.08, variation: rng(), sway: 0.16, heightRef: H });
    big++;
  }
  for (let i = 0; i < 12; i++) {
    const az = rng() * TAU, rad = 0.9 + rng() * 1.55;
    const y = H * (0.53 + rng() * 0.33);
    pushCard(fol, { x: Math.cos(az) * rad, y, z: Math.sin(az) * rad, w: 1.72, h: 1.5, yaw: Math.PI / 2 - az + (rng() - 0.5) * 0.9, pitch: (rng() - 0.5) * 0.95, roll: (rng() - 0.5) * 1.6, cell: 1, crown, tint, brightness: 0.78 + rng() * 0.18, variation: rng(), sway: 0.18, heightRef: H });
    med++;
  }
  for (let i = 0; i < 10; i++) {
    const az = rng() * TAU, rad = 1.2 + rng() * 1.7;
    const y = H * (0.6 + rng() * 0.3);
    pushCard(fol, { x: Math.cos(az) * rad, y, z: Math.sin(az) * rad, w: 1.16, h: 1.0, yaw: rng() * TAU, pitch: (rng() - 0.5) * 1.1, roll: rng() * TAU, cell: 2, crown, tint, brightness: 0.8 + rng() * 0.18, variation: rng(), sway: 0.2, heightRef: H });
    small++;
  }
  return { trunk, foliage: fol, meta: { cards: { big, medium: med, small, total: big + med + small }, innerLimbs: limbs, roots: 6, crownCenter: crown, crownRadius: SPECIES.oak.crownR, rootFlareRatio: tp.radii[0] / tp.radii[4], foliageKind: 'broadleaf' } };
}

function buildBirchTree(seed) {
  const H = SPECIES.birch.height;
  const rng = mulberry32((seed ^ 0x1b1c) >>> 0);
  const trunk = newAcc(), fol = newAcc();
  const bark = barkPalette('birch', rng);
  const leanX = 0.48;
  const crown = [leanX * 0.82, H * 0.66, 0];
  const tp = makeTrunkPts(rng, H * 0.94, SPECIES.birch.trunkR, leanX, 0.12 * (rng() - 0.5), 0.10, 9);
  pushTube(trunk, tp.pts, tp.radii, 7, bark, mossBaseFn(H, 0.8), 0.58);
  pushRoots(trunk, rng, 4, SPECIES.birch.trunkR, bark, H);
  let big = 0, med = 0, small = 0, limbs = 0;
  const tint = [1.0, 1.02, 0.9];
  // 가는 가지 7본(위쪽 절반만)
  for (let b = 0; b < 7; b++) {
    const t = 0.52 + (b / 6) * 0.36 + (rng() - 0.5) * 0.02;
    const base = sampleTrunk(tp, t);
    const az = b * 2.399 + rng() * 0.6;
    const len = (1.25 - (t - 0.52) * 0.9) * (0.85 + rng() * 0.3);
    const rise = 0.62 + rng() * 0.35;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    const bpts = [
      [base.x, base.y, base.z],
      [base.x + dir[0] * len * 0.5, base.y + dir[1] * len * 0.5 + 0.06, base.z + dir[2] * len * 0.5],
      [base.x + dir[0] * len, base.y + dir[1] * len + 0.05, base.z + dir[2] * len]
    ];
    const r0 = Math.max(0.022, base.r * 0.52);
    pushTube(trunk, bpts, [r0, r0 * 0.6, r0 * 0.24], 5, bark, () => 0, 0.8);
    const tip = bpts[2];
    // 가지 끝마다 중간·작은 카드
    pushCard(fol, { x: (base.x + tip[0]) / 2, y: (base.y + tip[1]) / 2 + 0.12, z: (base.z + tip[2]) / 2, w: 1.06, h: 0.95, yaw: Math.PI / 2 - az + (rng() - 0.5) * 0.8, pitch: (rng() - 0.5) * 0.7, roll: rng() * TAU * 0.35, cell: 1, crown, tint, brightness: 0.88 + rng() * 0.16, variation: rng(), sway: 0.19, heightRef: H, trunkX: base.x, trunkZ: base.z });
    med++;
    pushCard(fol, { x: tip[0], y: tip[1] + 0.12, z: tip[2], w: 0.74, h: 0.66, yaw: rng() * TAU, pitch: (rng() - 0.5) * 0.9, roll: rng() * TAU, cell: 2, crown, tint, brightness: 0.84 + rng() * 0.18, variation: rng(), sway: 0.22, heightRef: H, trunkX: base.x, trunkZ: base.z });
    small++;
  }
  // 수관 큰 카드 4 + 중간 3 + 작은 3
  for (let i = 0; i < 4; i++) {
    const y = H * (0.6 + i * 0.075);
    const s = sampleTrunk(tp, clamp(y / (H * 0.94), 0, 1));
    const az = i * 1.9 + 0.4;
    pushCard(fol, { x: s.x + Math.cos(az) * 0.5, y, z: s.z + Math.sin(az) * 0.5, w: 1.36, h: 1.22, yaw: Math.PI / 2 - az + (rng() - 0.5) * 0.7, pitch: (rng() - 0.5) * 0.5, roll: (rng() - 0.5) * 1.4, cell: 0, crown, tint, brightness: 0.94 + rng() * 0.1, variation: rng(), sway: 0.2, heightRef: H, trunkX: s.x, trunkZ: s.z });
    big++;
  }
  for (let i = 0; i < 3; i++) {
    const y = H * (0.66 + i * 0.1);
    const s = sampleTrunk(tp, clamp(y / (H * 0.94), 0, 1));
    const az = rng() * TAU;
    pushCard(fol, { x: s.x + Math.cos(az) * 0.35, y, z: s.z + Math.sin(az) * 0.35, w: 1.0, h: 0.9, yaw: rng() * TAU, pitch: (rng() - 0.5) * 0.8, roll: rng() * TAU, cell: 1, crown, tint, brightness: 0.82 + rng() * 0.16, variation: rng(), sway: 0.21, heightRef: H, trunkX: s.x, trunkZ: s.z });
    med++;
  }
  for (let i = 0; i < 3; i++) {
    const y = H * (0.64 + rng() * 0.32);
    const s = sampleTrunk(tp, clamp(y / (H * 0.94), 0, 1));
    const az = rng() * TAU;
    pushCard(fol, { x: s.x + Math.cos(az) * 0.6, y, z: s.z + Math.sin(az) * 0.6, w: 0.72, h: 0.64, yaw: rng() * TAU, pitch: (rng() - 0.5) * 1.0, roll: rng() * TAU, cell: 2, crown, tint, brightness: 0.8 + rng() * 0.18, variation: rng(), sway: 0.24, heightRef: H, trunkX: s.x, trunkZ: s.z });
    small++;
  }
  // 안쪽 가는 굵은 가지 2본
  for (let i = 0; i < 2; i++) {
    const base = sampleTrunk(tp, 0.62 + i * 0.14);
    const az = i * 2.6 + 1.2;
    const len = 0.95, rise = 0.7;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    pushTube(trunk, [[base.x, base.y, base.z], [base.x + dir[0] * len * 0.6, base.y + dir[1] * len * 0.6, base.z + dir[2] * len * 0.6], [base.x + dir[0] * len, base.y + dir[1] * len, base.z + dir[2] * len]], [Math.max(0.02, base.r * 0.55), Math.max(0.016, base.r * 0.36), 0.012], 5, bark, () => 0, 0.8);
    limbs++;
  }
  return { trunk, foliage: fol, meta: { cards: { big, medium: med, small, total: big + med + small }, innerLimbs: limbs, roots: 4, crownCenter: crown, crownRadius: SPECIES.birch.crownR, rootFlareRatio: tp.radii[0] / tp.radii[4], foliageKind: 'broadleaf' } };
}

function buildWillowTree(seed) {
  const H = SPECIES.willow.height;
  const rng = mulberry32((seed ^ 0x1b11) >>> 0);
  const trunk = newAcc(), fol = newAcc();
  const bark = barkPalette('willow', rng);
  const crown = [0.7, H * 0.6, 0];
  const tp = makeTrunkPts(rng, H * 0.68, SPECIES.willow.trunkR, 0.85, 0.1 * (rng() - 0.5), 0.14, 8);
  pushTube(trunk, tp.pts, tp.radii, 7, bark, mossBaseFn(H), 0.55);
  pushRoots(trunk, rng, 5, SPECIES.willow.trunkR, bark, H);
  let big = 0, med = 0, small = 0, limbs = 0;
  const tint = [0.98, 1.02, 0.92];
  // 수양버들 — 위로 휘었다가 아래로 처지는 4본 + 안쪽 2본
  const NARCH = 4;
  for (let i = 0; i < NARCH; i++) {
    const t = 0.55 + (i / NARCH) * 0.2;
    const base = sampleTrunk(tp, t);
    const az = i * 1.72 + 0.35 + rng() * 0.4;
    const len = 1.9 + rng() * 0.45;
    const rise = 0.55;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise) * 0.9, Math.sin(az) * Math.cos(rise)];
    const p1 = [base.x + dir[0] * len * 0.42, base.y + dir[1] * len * 0.85, base.z + dir[2] * len * 0.42];
    const p2 = [base.x + dir[0] * len * 0.8, base.y + dir[1] * len * 0.72, base.z + dir[2] * len * 0.8];
    const p3 = [base.x + dir[0] * len * 1.02, base.y + dir[1] * len * 0.05, base.z + dir[2] * len * 1.02];
    const r0 = Math.max(0.05, base.r * 0.62);
    pushTube(trunk, [[base.x, base.y, base.z], p1, p2, p3], [r0, r0 * 0.7, r0 * 0.42, r0 * 0.16], 6, bark, () => 0, 0.75);
    // 가지 끝마다 대표 늘어진 커튼 카드
    pushCard(fol, { x: p3[0], y: p3[1] - 0.85, z: p3[2], w: 1.08, h: 2.55, yaw: Math.PI / 2 - az + (rng() - 0.5) * 0.5, pitch: (rng() - 0.5) * 0.25, roll: (rng() - 0.5) * 0.5, cell: 0, crown, upBias: 0.18, tint, brightness: 0.92 + rng() * 0.1, variation: rng(), sway: 0.26, swayAnchorY: 1.0, heightRef: H, trunkX: base.x, trunkZ: base.z });
    big++;
  }
  for (let i = 0; i < 2; i++) {
    const base = sampleTrunk(tp, 0.6 + i * 0.07);
    const az = i * 2.8 + 1.9;
    const len = 1.3, rise = 0.6;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    pushTube(trunk, [[base.x, base.y, base.z], [base.x + dir[0] * len * 0.6, base.y + dir[1] * len * 0.6, base.z + dir[2] * len * 0.6], [base.x + dir[0] * len, base.y + dir[1] * len * 0.55, base.z + dir[2] * len]], [Math.max(0.036, base.r * 0.58), Math.max(0.026, base.r * 0.38), 0.014], 5, bark, () => 0, 0.8);
    limbs++;
  }
  // 둘레를 감싸는 늘어진 잎 커튼 — 큰 14 · 중간 8 · 작은 4
  for (let i = 0; i < 14; i++) {
    const az = (i / 14) * TAU + rng() * 0.35;
    const rad = 1.35 + rng() * 0.9;
    const topY = H * (0.72 + rng() * 0.16);
    pushCard(fol, { x: crown[0] + Math.cos(az) * rad, y: topY - 1.3, z: crown[2] + Math.sin(az) * rad * 0.95, w: 1.04, h: 2.7, yaw: Math.PI / 2 - az + (rng() - 0.5) * 0.35, pitch: (rng() - 0.5) * 0.22, roll: (rng() - 0.5) * 0.42, cell: 0, crown, upBias: 0.18, tint, brightness: 0.86 + rng() * 0.16, variation: rng(), sway: 0.27, swayAnchorY: 0.8, heightRef: H, trunkX: 0.6, trunkZ: 0 });
    big++;
  }
  for (let i = 0; i < 8; i++) {
    const az = rng() * TAU;
    const rad = 0.7 + rng() * 1.1;
    const topY = H * (0.66 + rng() * 0.16);
    pushCard(fol, { x: crown[0] + Math.cos(az) * rad, y: topY - 1.0, z: crown[2] + Math.sin(az) * rad, w: 0.95, h: 2.05, yaw: rng() * TAU, pitch: (rng() - 0.5) * 0.3, roll: (rng() - 0.5) * 0.6, cell: 1, crown, upBias: 0.18, tint, brightness: 0.78 + rng() * 0.16, variation: rng(), sway: 0.28, swayAnchorY: 0.8, heightRef: H });
    med++;
  }
  for (let i = 0; i < 4; i++) {
    const az = rng() * TAU;
    const rad = 1.0 + rng() * 1.2;
    const topY = H * (0.64 + rng() * 0.18);
    pushCard(fol, { x: crown[0] + Math.cos(az) * rad, y: topY - 0.72, z: crown[2] + Math.sin(az) * rad, w: 0.72, h: 1.5, yaw: rng() * TAU, pitch: (rng() - 0.5) * 0.4, roll: (rng() - 0.5) * 0.8, cell: 2, crown, upBias: 0.18, tint, brightness: 0.8 + rng() * 0.16, variation: rng(), sway: 0.3, swayAnchorY: 0.8, heightRef: H });
    small++;
  }
  return { trunk, foliage: fol, meta: { cards: { big, medium: med, small, total: big + med + small }, innerLimbs: limbs, roots: 5, crownCenter: crown, crownRadius: SPECIES.willow.crownR, rootFlareRatio: tp.radii[0] / tp.radii[4], foliageKind: 'drape' } };
}

function buildDeadTree(seed) {
  const H = SPECIES.dead.height;
  const rng = mulberry32((seed ^ 0xdead) >>> 0);
  const trunk = newAcc(), fol = newAcc();
  const bark = barkPalette('dead', rng);
  const crown = [0, H * 0.6, 0];
  const tp = makeTrunkPts(rng, H * 0.74, SPECIES.dead.trunkR, 0.34, 0.16 * (rng() - 0.5), 0.2, 8);
  pushTube(trunk, tp.pts, tp.radii, 7, bark, mossBaseFn(H, 0.9), 0.55);
  pushRoots(trunk, rng, 4, SPECIES.dead.trunkR, bark, H);
  let big = 0, med = 0, small = 0, limbs = 0;
  const tint = [1.0, 0.98, 0.94];
  // 꺾인 윗동 — 삐죽한 세 가닥 파편
  const topP = sampleTrunk(tp, 1.0);
  for (let i = 0; i < 3; i++) {
    const az = i * 2.1 + 0.5;
    const splinterH = 0.32 + rng() * 0.4;
    const lx = Math.cos(az) * 0.16, lz = Math.sin(az) * 0.16;
    pushTube(trunk, [[topP.x, topP.y, topP.z], [topP.x + lx * 0.5, topP.y + splinterH * 0.5, topP.z + lz * 0.5], [topP.x + lx, topP.y + splinterH, topP.z + lz]], [topP.r * 0.72, topP.r * 0.4, 0.006], 5, bark, () => 0, 0.9);
  }
  // 비틀린 마른 가지 6본 + 잔가지
  const NB = 6;
  for (let b = 0; b < NB; b++) {
    const t = 0.42 + (b / (NB - 1)) * 0.5 + (rng() - 0.5) * 0.03;
    const base = sampleTrunk(tp, t);
    const az = b * 2.399 + rng() * 0.5;
    const len = 1.55 - (t - 0.42) * 0.85 + rng() * 0.3;
    const rise = 0.34 + rng() * 0.5;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    // 중간에 꺾임
    const kink = (rng() - 0.5) * 0.5;
    const perp = [-Math.sin(az), 0, Math.cos(az)];
    const p1 = [base.x + dir[0] * len * 0.4 + perp[0] * kink * 0.3, base.y + dir[1] * len * 0.4 + 0.05, base.z + dir[2] * len * 0.4 + perp[2] * kink * 0.3];
    const p2 = [base.x + dir[0] * len * 0.72 - perp[0] * kink * 0.3, base.y + dir[1] * len * 0.78, base.z + dir[2] * len * 0.72 - perp[2] * kink * 0.3];
    const p3 = [base.x + dir[0] * len + perp[0] * kink * 0.2, base.y + dir[1] * len * 1.05 + 0.08, base.z + dir[2] * len + perp[2] * kink * 0.2];
    const r0 = Math.max(0.03, base.r * 0.55);
    pushTube(trunk, [[base.x, base.y, base.z], p1, p2, p3], [r0, r0 * 0.66, r0 * 0.4, r0 * 0.16], 5, bark, () => 0, 0.75);
    // 잔가지 2본
    const tips = [];
    for (let k = 0; k < 2; k++) {
      const st = k === 0 ? p2 : p3;
      const a2 = az + (k === 0 ? 0.7 : -0.55) + (rng() - 0.5) * 0.4;
      const r2 = 0.35 + rng() * 0.5, l2 = 0.55 + rng() * 0.45;
      const d2 = [Math.cos(a2) * Math.cos(r2), Math.sin(r2), Math.sin(a2) * Math.cos(r2)];
      const tip2 = [st[0] + d2[0] * l2, st[1] + d2[1] * l2 + 0.06, st[2] + d2[2] * l2];
      pushTube(trunk, [st, [(st[0] + tip2[0]) / 2 + (rng() - 0.5) * 0.15, (st[1] + tip2[1]) / 2 + 0.05, (st[2] + tip2[2]) / 2], tip2], [r0 * 0.34, r0 * 0.22, 0.006], 4, bark, () => 0, 0.85);
      tips.push({ p: tip2, az: a2 });
    }
    // 마른 가지 알파 카드 2장(끝·중간)
    pushCard(fol, { x: p3[0], y: p3[1] + 0.1, z: p3[2], w: 1.2, h: 1.1, yaw: Math.PI / 2 - az + (rng() - 0.5) * 0.8, pitch: (rng() - 0.5) * 0.6, roll: (rng() - 0.5) * 1.0, cell: 0, crown, tint, brightness: 0.94 + rng() * 0.1, variation: rng(), sway: 0.035, heightRef: H });
    big++;
    const tp2 = tips[Math.floor(rng() * 2)];
    pushCard(fol, { x: tp2.p[0], y: tp2.p[1] + 0.1, z: tp2.p[2], w: 0.86, h: 0.78, yaw: Math.PI / 2 - tp2.az + (rng() - 0.5) * 1.0, pitch: (rng() - 0.5) * 0.8, roll: (rng() - 0.5) * 1.4, cell: 2, crown, tint, brightness: 0.86 + rng() * 0.12, variation: rng(), sway: 0.045, heightRef: H });
    small++;
  }
  // 안쪽 굵은 부러진 가지 2본
  for (let i = 0; i < 2; i++) {
    const base = sampleTrunk(tp, 0.56 + i * 0.08);
    const az = i * 2.4 + 1.1;
    const len = 0.95, rise = 0.5;
    const dir = [Math.cos(az) * Math.cos(rise), Math.sin(rise), Math.sin(az) * Math.cos(rise)];
    pushTube(trunk, [[base.x, base.y, base.z], [base.x + dir[0] * len * 0.55, base.y + dir[1] * len * 0.6, base.z + dir[2] * len * 0.55], [base.x + dir[0] * len, base.y + dir[1] * len * 0.9, base.z + dir[2] * len]], [Math.max(0.034, base.r * 0.6), Math.max(0.024, base.r * 0.4), 0.012], 5, bark, () => 0, 0.8);
    limbs++;
  }
  return { trunk, foliage: fol, meta: { cards: { big, medium: med, small, total: big + med + small }, innerLimbs: limbs, roots: 4, crownCenter: crown, crownRadius: SPECIES.dead.crownR, rootFlareRatio: tp.radii[0] / tp.radii[4], foliageKind: 'twigs' } };
}

const SPECIES_BUILDERS = { pine: buildPineTree, oak: buildOakTree, birch: buildBirchTree, willow: buildWillowTree, dead: buildDeadTree };

/* ── 3-5. 밑동 3단 식재용 관목·고사리 지오메트리 ── */
function buildShrubGeo() {
  const acc = newAcc();
  const w = 1.35, h = 1.05;
  // 십자 카드 3장 + 눕힌 상단 카드 1장
  for (let i = 0; i < 3; i++) {
    const az = (i / 3) * Math.PI + 0.3;
    pushCard(acc, { x: 0, y: h * 0.5, z: 0, w, h, yaw: az, pitch: 0, roll: 0, cell: 0, atlas: false, crown: [0, 0.25, 0], upBias: 0.5, tint: [0.92, 1.0, 0.86], brightness: 0.95, variation: 0.5, sway: 0.05, swayAnchorY: 0.0, heightRef: 1.1, trunkX: 0, trunkZ: 0 });
  }
  pushCard(acc, { x: 0, y: h * 0.72, z: 0, w: w * 0.85, h: h * 0.85, yaw: 0.8, pitch: -1.2, roll: 0.2, cell: 0, atlas: false, crown: [0, 0.25, 0], upBias: 0.5, tint: [0.95, 1.0, 0.88], brightness: 1.0, variation: 0.4, sway: 0.04, swayAnchorY: 0.0, heightRef: 1.1 });
  return finishGeo(acc, 'foliage');
}
function buildFernGeo() {
  const acc = newAcc();
  const fronds = 6;
  for (let i = 0; i < fronds; i++) {
    const az = (i / fronds) * TAU + 0.3;
    const tilt = 0.92 + (i % 2) * 0.2;           // 지면에서 45~65° 젖힘
    const h = 0.72;
    pushCard(acc, { x: Math.cos(az) * 0.2, y: h * 0.44, z: Math.sin(az) * 0.2, w: 0.62, h, yaw: az, pitch: 0, roll: 0, cell: 0, atlas: false, crown: [0, 0.1, 0], upBias: 0.45, tint: [0.88, 1.0, 0.84], brightness: 0.92, variation: 0.5, sway: 0.06, swayAnchorY: 0.0, heightRef: 0.9, trunkX: 0, trunkZ: 0 });
    // 카드 윗부분을 바깥으로 젖힌 효과: 회전은 카드 yaw만으로 충분(십자형 부챗살)
    void tilt;
  }
  return finishGeo(acc, 'foliage');
}

/** 공통 수목 라이브러리 — 5종 지오메트리/머티리얼 + 관목·고사리 + 바람 갱신 */
export function createTreeLibrary(opts = {}) {
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const cellSize = opts.cardSize ?? NATURE_STANDARD.tree.cardSize;
  const noiseTexture = makeProceduralNoiseTexture((seed ^ 0x7a11) >>> 0);
  const barkMaterial = createBarkMaterial({ noiseTexture });
  const species = {};
  const textures = {};
  const foliageMaterials = {};
  for (const id of SPECIES_IDS) {
    const tex = makeFoliageAtlas(id, (seed ^ hashSeed('tree:' + id)) >>> 0, cellSize);
    const mat = createFoliageMaterial(tex, { name: 'nature_foliage_' + id });
    const built = SPECIES_BUILDERS[id]((seed ^ hashSeed('build:' + id)) >>> 0);
    const trunkGeo = finishGeo(built.trunk, 'bark');
    const foliageGeo = finishGeo(built.foliage, 'foliage');
    let swayMax = 0;
    const sa = foliageGeo.attributes.aSway;
    for (let i = 0; i < sa.count; i++) if (sa.getX(i) > swayMax) swayMax = sa.getX(i);
    species[id] = {
      id,
      label: SPECIES[id].label,
      height: SPECIES[id].height,
      trunkGeo,
      foliageGeo,
      foliageMaterial: mat,
      texture: tex,
      meta: Object.assign({}, built.meta, {
        swayMax,
        tris: { trunk: trunkGeo.attributes.position.count / 3, foliage: foliageGeo.attributes.position.count / 3 },
        cellStats: tex.userData.cellStats
      })
    };
    textures[id] = tex;
    foliageMaterials[id] = mat;
  }
  const shrubTex = makeUnderstoryTexture('shrub', seed, cellSize);
  const fernTex = makeUnderstoryTexture('fern', seed, cellSize);
  const shrubMat = createFoliageMaterial(shrubTex, { name: 'nature_understory_shrub' });
  const fernMat = createFoliageMaterial(fernTex, { name: 'nature_understory_fern' });
  const shrubGeo = buildShrubGeo();
  const fernGeo = buildFernGeo();
  const windUniforms = [];
  for (const id of SPECIES_IDS) windUniforms.push(foliageMaterials[id].userData.uniforms);
  windUniforms.push(shrubMat.userData.uniforms, fernMat.userData.uniforms);

  const library = {
    id: 'treeLibrary',
    seed,
    cardSize: cellSize,
    species,
    textures,
    materials: { bark: barkMaterial, foliage: foliageMaterials, shrub: shrubMat, fern: fernMat },
    understory: {
      shrub: { geometry: shrubGeo, material: shrubMat, texture: shrubTex, height: 1.05, meta: { cellStats: shrubTex.userData.cellStats } },
      fern: { geometry: fernGeo, material: fernMat, texture: fernTex, height: 0.8, meta: { cellStats: fernTex.userData.cellStats } }
    },
    /** 단일 수목 인스턴스 — 높이 스케일 · 기울기 · 수관 색 변주 */
    build(speciesId, o = {}) {
      const sp = species[speciesId];
      if (!sp) throw new Error('unknown tree species: ' + speciesId);
      const g = new THREE.Group();
      g.name = 'Tree:' + speciesId;
      const scaleY = (o.height ?? sp.height) / sp.height;
      const scaleXZ = scaleY * (o.widthScale ?? 1);
      g.scale.set(scaleXZ, scaleY, scaleXZ);
      g.rotation.set(o.tiltX ?? 0, o.yaw ?? 0, o.tiltZ ?? 0, 'YXZ');
      if (o.position) g.position.set(o.position[0], o.position[1], o.position[2]);
      const trunk = new THREE.Mesh(sp.trunkGeo, barkMaterial);
      trunk.name = 'trunk'; trunk.castShadow = true; trunk.receiveShadow = true;
      let mat = sp.foliageMaterial;
      if (o.canopyTint != null) {
        mat = sp.foliageMaterial.clone();
        mat.color.set(o.canopyTint);
        mat.userData = Object.assign({}, sp.foliageMaterial.userData, { uniforms: sp.foliageMaterial.userData.uniforms });
        mat.userData.natureKind = 'foliage';
        mat.onBeforeCompile = sp.foliageMaterial.onBeforeCompile;
        mat.customProgramCacheKey = sp.foliageMaterial.customProgramCacheKey;
      }
      const foliage = new THREE.Mesh(sp.foliageGeo, mat);
      foliage.name = 'foliage'; foliage.castShadow = true; foliage.receiveShadow = true;
      g.add(trunk, foliage);
      g.userData.natureTree = { species: speciesId, height: sp.height * scaleY, crownCenter: sp.meta.crownCenter, crownRadius: sp.meta.crownRadius };
      return g;
    },
    /** 모든 잎 머티리얼의 바람 시계 갱신 */
    setWindTime(t) {
      for (const u of windUniforms) u.uTime.value = t;
      return t;
    },
    update(dt) {
      for (const u of windUniforms) u.uTime.value += dt;
      return windUniforms[0].uTime.value;
    },
    dispose() {
      for (const id of SPECIES_IDS) {
        species[id].trunkGeo.dispose();
        species[id].foliageGeo.dispose();
        foliageMaterials[id].dispose();
        textures[id].dispose();
      }
      shrubGeo.dispose(); fernGeo.dispose();
      shrubMat.dispose(); fernMat.dispose();
      shrubTex.dispose(); fernTex.dispose();
      barkMaterial.dispose();
      noiseTexture.dispose();
    }
  };
  return library;
}

/* ═════════════════════════════════════════════════════════════════════════════
   4. ③ scatterLandscape — 중세 조경 6대 공식 산포기
   ═════════════════════════════════════════════════════════════════════════════ */
/** 폴리라인까지 최단 거리 */
export function distanceToPolyline(points, x, z) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const ax = points[i][0], az = points[i][1], bx = points[i + 1][0], bz = points[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const L2 = vx * vx + vz * vz || 1e-9;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1);
    const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
    if (d < best) best = d;
  }
  return best;
}
/** 폴리라인 위 가장 가까운 점 */
export function nearestOnPolyline(points, x, z) {
  let best = Infinity, bx = x, bz = z;
  for (let i = 0; i < points.length - 1; i++) {
    const ax = points[i][0], az = points[i][1], cx = points[i + 1][0], cz = points[i + 1][1];
    const vx = cx - ax, vz = cz - az;
    const L2 = vx * vx + vz * vz || 1e-9;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1);
    const qx = ax + vx * t, qz = az + vz * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best) { best = d; bx = qx; bz = qz; }
  }
  return { dist: best, x: bx, z: bz };
}

function scatterFields(seed) {
  const s1 = (seed ^ 0x1f3a5) >>> 0, s2 = (seed ^ 0x2b7c9) >>> 0, s3 = (seed ^ 0x3c9e1) >>> 0, s4 = (seed ^ 0x4d1f3) >>> 0;
  return {
    cluster: (x, z) => fbm2(x * 0.030 + 13.7, z * 0.030 + 7.3, s1, 3),
    patch: (x, z) => fbm2(x * 0.021 + 3.1, z * 0.021 + 9.9, s2, 2),
    rock: (x, z) => fbm2(x * 0.052 + 1.7, z * 0.052 + 4.2, s3, 2),
    under: (x, z) => fbm2(x * 0.075 + 5.5, z * 0.075 + 2.8, s4, 2)
  };
}

/**
 * 중세 조경 산포기.
 * 반환: { group, stats, instances, setWindTime, update, dispose, _test }
 */
export function scatterLandscape(opts = {}) {
  const seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
  const S = NATURE_STANDARD.scatter;
  const bounds = Object.assign({ minX: -45, maxX: 45, minZ: -35, maxZ: 35 }, opts.bounds || {});
  const heightAt = typeof opts.heightAt === 'function' ? opts.heightAt : () => 0;
  const ownsLibrary = !opts.library;
  const library = opts.library || createTreeLibrary({ seed });
  const ownsRockPool = !opts.rockPool;
  const rockPool = opts.rockPool || createFracturedRockPool({ seed: (seed ^ 0x0c0c) >>> 0, count: opts.rockPoolSize ?? 12 });
  const rng = mulberry32((seed ^ 0x5ca77e) >>> 0);
  const fields = scatterFields(seed);

  const path = Array.isArray(opts.path) && opts.path.length >= 2 ? opts.path : null;
  const pathClear = opts.pathClear ?? S.pathClear;
  const stream = opts.stream
    ? (Array.isArray(opts.stream)
      ? { pts: opts.stream, width: opts.streamWidth ?? 3.2, clear: opts.streamClear ?? S.streamClearPad }
      : { pts: opts.stream.pts, width: opts.stream.width ?? 3.2, clear: opts.stream.clear ?? S.streamClearPad })
    : null;
  const streamClear = stream ? stream.width / 2 + stream.clear : 0;
  const exclusions = Array.isArray(opts.exclusions) ? opts.exclusions : [];
  const clearings = Array.isArray(opts.clearings) ? opts.clearings : [];
  const treeTarget = opts.treeCount ?? 140;
  const rockTarget = opts.rockCount ?? 30;
  const minSpacing = opts.minSpacing ?? S.minSpacing;
  const forestCoverage = clamp(opts.forestCoverage ?? S.forestCoverage, 0.12, 0.7);
  const shadowCenter = Array.isArray(opts.shadowCenter) ? opts.shadowCenter : [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2];
  const shadowDistance = opts.shadowDistance ?? S.shadowDistance;
  const deepDeadChance = opts.deepDeadChance ?? S.deepDeadChance;
  const understoryOn = opts.understory !== false;

  /* ── 제외 구역 우선 필터 ── */
  function outOfBounds(x, z, margin = 1.2) {
    return x < bounds.minX + margin || x > bounds.maxX - margin || z < bounds.minZ + margin || z > bounds.maxZ - margin;
  }
  function insideExclusion(x, z, pad = 0) {
    for (const c of clearings) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return 'clearing';
    for (const e of exclusions) {
      if (typeof e === 'function') { if (e(x, z)) return 'exclusion'; continue; }
      if (e.r != null) { if (Math.hypot(x - e.x, z - e.z) < e.r + pad) return 'exclusion'; }
      else if (e.minX != null) { if (x >= e.minX - pad && x <= e.maxX + pad && z >= e.minZ - pad && z <= e.maxZ + pad) return 'exclusion'; }
    }
    if (path) { if (distanceToPolyline(path, x, z) < pathClear + pad) return 'path'; }
    if (stream) { if (distanceToPolyline(stream.pts, x, z) < streamClear + pad) return 'stream'; }
    return null;
  }
  function hardExcluded(x, z, pad = 0) {
    if (outOfBounds(x, z, 1.0)) return 'bounds';
    return insideExclusion(x, z, pad);
  }

  /* ── 군락 임계값: 표본 분위수로 고정 → 빈 여백/군락 비율이 시드와 무관하게 보장 ── */
  const fieldSamples = [];
  const patchSamples = [];
  const GX = 48, GZ = 36;
  for (let gx = 0; gx < GX; gx++) for (let gz = 0; gz < GZ; gz++) {
    const x = bounds.minX + ((gx + 0.5) / GX) * (bounds.maxX - bounds.minX);
    const z = bounds.minZ + ((gz + 0.5) / GZ) * (bounds.maxZ - bounds.minZ);
    if (outOfBounds(x, z, 1.2) || insideExclusion(x, z, 0)) continue;
    fieldSamples.push(fields.cluster(x, z));
    patchSamples.push(fields.patch(x, z));
  }
  fieldSamples.sort((a, b) => a - b);
  patchSamples.sort((a, b) => a - b);
  const quantile = (arr, q) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(q * arr.length)))];
  const fieldThreshold = quantile(fieldSamples, 1 - forestCoverage);
  const deepThreshold = quantile(fieldSamples, 1 - forestCoverage * S.deepForestFraction);
  const patchThreshold = quantile(patchSamples, 0.5);
  // 실제 숲 면적 비율(제외 구역 밖 표본 기준)
  let forestSamples = 0;
  for (const f of fieldSamples) if (f >= fieldThreshold) forestSamples++;
  const measuredForestCoverage = forestSamples / Math.max(1, fieldSamples.length);

  /* ── 공간 해시 (간격 검사) ── */
  const gridCell = 2.4;
  const treeGrid = new Map();
  const gkey = (x, z) => Math.floor(x / gridCell) + ',' + Math.floor(z / gridCell);
  function spacingOk(x, z, minD) {
    const cx = Math.floor(x / gridCell), cz = Math.floor(z / gridCell);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const arr = treeGrid.get((cx + dx) + ',' + (cz + dz));
      if (!arr) continue;
      for (const t of arr) if (Math.hypot(t.x - x, t.z - z) < minD) return false;
    }
    return true;
  }

  /* ── 수종 선택: 침엽수/활엽수 패치 분리 + 물가 버드나무 + 숲 안쪽 고사목 혼합 ── */
  function chooseSpecies(x, z, F, P, dStream, deep) {
    if (deep && rng() < deepDeadChance) return 'dead';
    if (stream && dStream < streamClear + 5.5) {
      const r = rng();
      if (r < 0.55) return 'willow';
      if (r < 0.8) return 'birch';
      if (r < 0.92) return 'oak';
      return 'pine';
    }
    if (P >= patchThreshold) {           // 침엽수 패치
      const r = rng();
      if (r < 0.78) return 'pine';
      if (r < 0.92) return 'birch';
      return 'oak';
    }
    // 활엽수 패치 — 버드나무는 물가 전용(개울가 종)
    const r = rng();
    if (r < 0.44) return 'oak';
    if (r < 0.74) return 'birch';
    if (r < 0.88) return 'pine';
    if (r < 0.93) return 'dead';
    return 'oak';
  }

  const rejects = { bounds: 0, clearing: 0, exclusion: 0, path: 0, stream: 0, cluster: 0, spacing: 0, rockField: 0, rockSpacing: 0 };
  const trees = [];
  const treeTiltMax = 0.052;

  /* ── 1) 교목 배치 ── */
  let attempts = 0, deepTrees = 0, deadInDeep = 0;
  const maxAttempts = treeTarget * 40;
  while (trees.length < treeTarget && attempts < maxAttempts) {
    attempts++;
    const x = bounds.minX + 2 + rng() * (bounds.maxX - bounds.minX - 4);
    const z = bounds.minZ + 2 + rng() * (bounds.maxZ - bounds.minZ - 4);
    const ex = hardExcluded(x, z, 0);
    if (ex) { rejects[ex]++; continue; }
    const dPath = path ? distanceToPolyline(path, x, z) : Infinity;
    const dStream = stream ? distanceToPolyline(stream.pts, x, z) : Infinity;
    let F = fields.cluster(x, z);
    // S자 흙길 유도선 프레이밍 — 길 가장자리 4~9m 띠에 군락 밀도를 살짝 올린다
    if (Number.isFinite(dPath)) F += 0.075 * Math.exp(-Math.pow((dPath - (pathClear + 3.0)) / 2.4, 2));
    if (F < fieldThreshold) { rejects.cluster++; continue; }
    if (!spacingOk(x, z, minSpacing)) { rejects.spacing++; continue; }
    const P = fields.patch(x, z);
    const deep = fields.cluster(x, z) >= deepThreshold;
    const species = chooseSpecies(x, z, F, P, dStream, deep);
    const sp = library.species[species];
    const scale = (0.84 + rng() * 0.36) * (species === 'dead' ? 0.92 : 1);
    const height = sp.height * scale;
    // 기울기: 소량 무작위 + 버드나무는 물 쪽으로 기웃
    let tiltX = (rng() * 2 - 1) * treeTiltMax, tiltZ = (rng() * 2 - 1) * treeTiltMax;
    if (species === 'willow' && stream) {
      const near = nearestOnPolyline(stream.pts, x, z);
      const dx = near.x - x, dz = near.z - z;
      const dl = Math.hypot(dx, dz) || 1;
      const lean = 0.10 + rng() * 0.07;
      tiltX = (dz / dl) * lean; tiltZ = -(dx / dl) * lean;
    }
    // 수관 색 변주: 패치/깊이에 따라 살짝 다르게
    const shade = 0.86 + rng() * 0.22;
    const warm = species === 'pine' ? 0.0 : (species === 'oak' ? 0.03 : (species === 'willow' ? -0.02 : 0.01));
    const tint = [shade * (1 + warm), shade * (1 + rng() * 0.08), shade * (0.88 + rng() * 0.1)];
    const yaw = rng() * TAU;
    const tree = {
      species, x, z, y: heightAt(x, z) - 0.05, scale, height, yaw,
      tiltX, tiltZ, tint, deep, field: fields.cluster(x, z), patch: P,
      distShadow: Math.hypot(x - shadowCenter[0], z - shadowCenter[1])
    };
    trees.push(tree);
    const k = gkey(x, z);
    if (!treeGrid.has(k)) treeGrid.set(k, []);
    treeGrid.get(k).push(tree);
    if (deep) { deepTrees++; if (species === 'dead') deadInDeep++; }
  }

  /* ── 2) 밑동 3단 식재 + 빈터 관목·고사리 ── */
  const understory = { shrubs: [], ferns: [], smallRocks: [], ambientShrubs: 0, ambientFerns: 0 };
  const underGrid = new Map();
  const UG = 0.9;
  const ukey = (x, z) => Math.floor(x / UG) + ',' + Math.floor(z / UG);
  function underSpacingOk(x, z, minD) {
    const cx = Math.floor(x / UG), cz = Math.floor(z / UG);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const arr = underGrid.get((cx + dx) + ',' + (cz + dz));
      if (!arr) continue;
      for (const u of arr) if (Math.hypot(u.x - x, u.z - z) < minD) return false;
    }
    return true;
  }
  function pushUnder(list, x, z, extra) {
    const rec = Object.assign({ x, z, y: heightAt(x, z) }, extra);
    list.push(rec);
    const k = ukey(x, z);
    if (!underGrid.has(k)) underGrid.set(k, []);
    underGrid.get(k).push(rec);
    return rec;
  }
  function nearAnyTree(x, z, r) {
    for (const t of trees) if (Math.abs(t.x - x) < r && Math.abs(t.z - z) < r && Math.hypot(t.x - x, t.z - z) < r) return true;
    return false;
  }

  // 작은 돌 풀(지오메트리 0..3 재사용)
  const SMALL_ROCK_GEOS = Math.min(4, rockPool.count);
  if (understoryOn) {
    const US = S.understory;
    for (const t of trees) {
      const nShrub = US.shrubMin + Math.floor(rng() * (US.shrubMax - US.shrubMin + 1));
      for (let i = 0; i < nShrub; i++) {
        for (let tries = 0; tries < 12; tries++) {
          const a = rng() * TAU, r = 0.85 + rng() * 2.0;
          const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
          if (hardExcluded(x, z, 0)) continue;
          if (!underSpacingOk(x, z, 0.5)) continue;
          pushUnder(understory.shrubs, x, z, { scale: 0.72 + rng() * 0.6, yaw: rng() * TAU, tint: [0.86 + rng() * 0.2, 0.92 + rng() * 0.16, 0.8 + rng() * 0.16], tree: t.species, tier: 'base' });
          break;
        }
      }
      const nFern = US.fernMin + Math.floor(rng() * (US.fernMax - US.fernMin + 1));
      for (let i = 0; i < nFern; i++) {
        for (let tries = 0; tries < 12; tries++) {
          const a = rng() * TAU, r = 0.75 + rng() * 2.25;
          const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
          if (hardExcluded(x, z, 0)) continue;
          if (!underSpacingOk(x, z, 0.42)) continue;
          pushUnder(understory.ferns, x, z, { scale: 0.72 + rng() * 0.62, yaw: rng() * TAU, tint: [0.84 + rng() * 0.2, 0.94 + rng() * 0.14, 0.8 + rng() * 0.16], tree: t.species, tier: 'base' });
          break;
        }
      }
      const nRock = US.rockMin + Math.floor(rng() * (US.rockMax - US.rockMin + 1));
      for (let i = 0; i < nRock; i++) {
        for (let tries = 0; tries < 18; tries++) {
          const a = rng() * TAU, r = 0.6 + rng() * 2.25;
          const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
          if (hardExcluded(x, z, 0)) continue;
          if (!underSpacingOk(x, z, 0.42)) continue;
          const gi = Math.floor(rng() * SMALL_ROCK_GEOS);
          const sc = 0.13 + rng() * 0.17;
          pushUnder(understory.smallRocks, x, z, { geoIndex: gi, scale: sc, yaw: rng() * TAU, tiltX: (rng() - 0.5) * 0.3, tiltZ: (rng() - 0.5) * 0.3, y: heightAt(x, z) - sc * 0.06, tree: t.species, tier: 'base' });
          break;
        }
      }
    }
    // 빈터 관목·고사리 — 군락 안쪽에 자연 보강
    const ambShrubTarget = Math.floor(treeTarget * 0.75), ambFernTarget = Math.floor(treeTarget * 1.15);
    for (let i = 0, guard = 0; i < ambShrubTarget && guard < ambShrubTarget * 30; guard++) {
      const x = bounds.minX + 2 + rng() * (bounds.maxX - bounds.minX - 4);
      const z = bounds.minZ + 2 + rng() * (bounds.maxZ - bounds.minZ - 4);
      if (hardExcluded(x, z, 0)) continue;
      const F = fields.cluster(x, z);
      if (F < fieldThreshold - 0.01) continue;
      if (!underSpacingOk(x, z, 0.6)) continue;
      pushUnder(understory.shrubs, x, z, { scale: 0.66 + rng() * 0.55, yaw: rng() * TAU, tint: [0.84 + rng() * 0.2, 0.92 + rng() * 0.16, 0.8 + rng() * 0.16], tree: null, tier: 'ambient' });
      understory.ambientShrubs++; i++;
    }
    for (let i = 0, guard = 0; i < ambFernTarget && guard < ambFernTarget * 30; guard++) {
      const x = bounds.minX + 2 + rng() * (bounds.maxX - bounds.minX - 4);
      const z = bounds.minZ + 2 + rng() * (bounds.maxZ - bounds.minZ - 4);
      if (hardExcluded(x, z, 0)) continue;
      const F = fields.cluster(x, z);
      if (F < fieldThreshold - 0.04) continue;
      if (!underSpacingOk(x, z, 0.45)) continue;
      pushUnder(understory.ferns, x, z, { scale: 0.68 + rng() * 0.6, yaw: rng() * TAU, tint: [0.84 + rng() * 0.2, 0.94 + rng() * 0.14, 0.8 + rng() * 0.16], tree: null, tier: 'ambient' });
      understory.ambientFerns++; i++;
    }
  }

  /* ── 3) 바위 — 군락 가장자리·개울 둑에 군집 ── */
  const boulders = [];
  const rockCount = rockPool.count;
  let rockTries = 0;
  while (boulders.length < rockTarget && rockTries < rockTarget * 60) {
    rockTries++;
    const x = bounds.minX + 2 + rng() * (bounds.maxX - bounds.minX - 4);
    const z = bounds.minZ + 2 + rng() * (bounds.maxZ - bounds.minZ - 4);
    const ex = hardExcluded(x, z, 0);
    if (ex) { rejects[ex]++; continue; }
    const dStream = stream ? distanceToPolyline(stream.pts, x, z) : Infinity;
    const dPath = path ? distanceToPolyline(path, x, z) : Infinity;
    let R = fields.rock(x, z);
    if (stream) R += 0.20 * Math.exp(-Math.pow((dStream - (streamClear + 1.2)) / 2.6, 2));
    if (path) R += 0.06 * Math.exp(-Math.pow((dPath - (pathClear + 1.6)) / 1.8, 2));
    if (R < 0.53) { rejects.rockField++; continue; }
    // 나무·다른 바위와 겹치지 않게
    let clash = false;
    for (const t of trees) if (Math.hypot(t.x - x, t.z - z) < 1.15) { clash = true; break; }
    if (!clash) for (const b of boulders) if (Math.hypot(b.x - x, b.z - z) < 1.5) { clash = true; break; }
    if (clash) { rejects.rockSpacing++; continue; }
    const gi = Math.floor(rng() * rockCount);
    const sc = 0.5 + Math.pow(rng(), 1.5) * 0.95;
    boulders.push({
      geoIndex: gi, x, z, scale: sc, yaw: rng() * TAU,
      tiltX: (rng() - 0.5) * 0.22, tiltZ: (rng() - 0.5) * 0.22,
      y: heightAt(x, z) - sc * 0.055,
      kind: 'boulder',
      distShadow: Math.hypot(x - shadowCenter[0], z - shadowCenter[1])
    });
  }

  /* ── 4) InstancedMesh 조립 — 근거리(그림자) / 원거리(castShadow=false) 분리 ── */
  const group = new THREE.Group();
  group.name = 'NatureScatter';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const meshes = [];
  function makeMatrix(x, y, z, tiltX, yaw, tiltZ, sc) {
    _e.set(tiltX, yaw, tiltZ, 'YXZ'); _q.setFromEuler(_e);
    _p.set(x, y, z); _s.set(sc, sc, sc);
    return new THREE.Matrix4().compose(_p, _q, _s);
  }
  function addIM(name, geometry, material, list, o = {}) {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geometry, material, list.length);
    im.name = name;
    for (let i = 0; i < list.length; i++) {
      im.setMatrixAt(i, list[i].matrix);
      if (o.tinted) im.setColorAt(i, list[i].color);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = o.castShadow !== false;
    im.receiveShadow = o.receiveShadow !== false;
    im.frustumCulled = false;
    im.userData.natureKind = o.kind || 'scatter';
    im.userData.tier = o.tier || 'near';
    im.userData.species = o.species || null;
    group.add(im);
    meshes.push(im);
    return im;
  }

  // 교목 — 수종별 · near/far · (줄기 / 잎) 
  const treeBySpecies = {};
  for (const id of SPECIES_IDS) treeBySpecies[id] = { near: [], far: [] };
  for (const t of trees) {
    t.far = t.distShadow > shadowDistance;
    (t.far ? treeBySpecies[t.species].far : treeBySpecies[t.species].near).push(t);
  }
  const shadowStats = { shadowDistance, shadowCenter, nearTrees: 0, farTrees: 0, nearBoulders: 0, farBoulders: 0 };
  for (const id of SPECIES_IDS) {
    const sp = library.species[id];
    for (const tier of ['near', 'far']) {
      const list = treeBySpecies[id][tier];
      if (!list.length) continue;
      const mats = list.map((t) => ({ matrix: makeMatrix(t.x, t.y, t.z, t.tiltX, t.yaw, t.tiltZ, t.scale), color: new THREE.Color(t.tint[0], t.tint[1], t.tint[2]) }));
      addIM(`trees:${id}:${tier}:trunk`, sp.trunkGeo, library.materials.bark, mats, { castShadow: tier === 'near', tinted: false, kind: 'tree', tier, species: id });
      addIM(`trees:${id}:${tier}:foliage`, sp.foliageGeo, sp.foliageMaterial, mats, { castShadow: tier === 'near', tinted: true, kind: 'tree', tier, species: id });
      if (tier === 'near') shadowStats.nearTrees += list.length; else shadowStats.farTrees += list.length;
    }
  }
  // 바위(큰 바위 + 작은 돌) — 지오메트리별 · near/far
  const rockInstances = boulders.concat(understory.smallRocks.map((r) => ({ geoIndex: r.geoIndex, x: r.x, z: r.z, y: r.y, scale: r.scale, yaw: r.yaw, tiltX: r.tiltX, tiltZ: r.tiltZ, kind: 'smallRock', distShadow: Math.hypot(r.x - shadowCenter[0], r.z - shadowCenter[1]) })));
  const rockByGeo = new Map();
  for (const r of rockInstances) {
    r.far = r.kind === 'boulder' ? r.distShadow > shadowDistance : false;
    const key = r.geoIndex + ':' + r.kind + ':' + (r.far ? 'far' : 'near');
    if (!rockByGeo.has(key)) rockByGeo.set(key, []);
    rockByGeo.get(key).push(r);
  }
  for (const [key, list] of rockByGeo) {
    const [giStr, kind, tier] = key.split(':');
    const gi = Number(giStr);
    const mats = list.map((r) => ({ matrix: makeMatrix(r.x, r.y, r.z, r.tiltX, r.yaw, r.tiltZ, r.scale) }));
    addIM(`rocks:${kind}:${gi}:${tier}`, rockPool.geometries[gi], rockPool.material, mats, { castShadow: tier === 'near' && kind === 'boulder', tinted: false, kind, tier });
    if (kind === 'boulder') { if (tier === 'near') shadowStats.nearBoulders += list.length; else shadowStats.farBoulders += list.length; }
  }
  // 관목 · 고사리
  const shrubList = understory.shrubs.map((u) => ({ matrix: makeMatrix(u.x, u.y - 0.04, u.z, 0, u.yaw, 0, u.scale), color: new THREE.Color(u.tint[0], u.tint[1], u.tint[2]) }));
  addIM('understory:shrubs', library.understory.shrub.geometry, library.understory.shrub.material, shrubList, { castShadow: false, tinted: true, kind: 'shrub', tier: 'near' });
  const fernList = understory.ferns.map((u) => ({ matrix: makeMatrix(u.x, u.y - 0.03, u.z, 0, u.yaw, 0, u.scale), color: new THREE.Color(u.tint[0], u.tint[1], u.tint[2]) }));
  addIM('understory:ferns', library.understory.fern.geometry, library.understory.fern.material, fernList, { castShadow: false, tinted: true, kind: 'fern', tier: 'near' });

  /* ── 5) 감사(audit) — 제외 구역 100% 비움 검증용 ── */
  let exclusionViolations = 0, pathMin = Infinity, streamMin = Infinity, clearingMin = Infinity;
  const allPoints = [];
  for (const t of trees) allPoints.push(t);
  for (const r of boulders) allPoints.push(r);
  for (const u of understory.shrubs) allPoints.push(u);
  for (const u of understory.ferns) allPoints.push(u);
  for (const u of understory.smallRocks) allPoints.push(u);
  for (const p of allPoints) {
    if (insideExclusion(p.x, p.z, 0)) exclusionViolations++;
    if (path) { const d = distanceToPolyline(path, p.x, p.z); if (d < pathMin) pathMin = d; if (d < pathClear - 1e-9) exclusionViolations++; }
    if (stream) { const d = distanceToPolyline(stream.pts, p.x, p.z); if (d < streamMin) streamMin = d; if (d < streamClear - 1e-9) exclusionViolations++; }
    for (const c of clearings) { const d = Math.hypot(p.x - c.x, p.z - c.z) - c.r; if (d < clearingMin) clearingMin = d; }
  }

  /* ── 6) 통계 ── */
  const bySpecies = {};
  for (const id of SPECIES_IDS) bySpecies[id] = 0;
  for (const t of trees) bySpecies[t.species]++;
  let coniferN = 0, coniferPine = 0, broadN = 0, broadOak = 0;
  for (const t of trees) {
    if (t.patch >= patchThreshold) { coniferN++; if (t.species === 'pine') coniferPine++; }
    else { broadN++; if (t.species === 'oak' || t.species === 'birch') broadOak++; }
  }
  const perTree = trees.length > 0 ? {
    shrubs: understory.shrubs.filter((u) => u.tree).length / trees.length,
    ferns: understory.ferns.filter((u) => u.tree).length / trees.length,
    rocks: understory.smallRocks.length / trees.length
  } : { shrubs: 0, ferns: 0, rocks: 0 };

  const stats = {
    seed,
    bounds,
    trees: {
      total: trees.length, bySpecies, near: shadowStats.nearTrees, far: shadowStats.farTrees,
      deep: deepTrees, deadInDeep, deadInDeepFrac: deepTrees > 0 ? deadInDeep / deepTrees : 0,
      meanHeight: trees.reduce((s, t) => s + t.height, 0) / Math.max(1, trees.length)
    },
    understory: {
      shrubs: understory.shrubs.length, ferns: understory.ferns.length, smallRocks: understory.smallRocks.length,
      ambientShrubs: understory.ambientShrubs, ambientFerns: understory.ambientFerns,
      perTree
    },
    boulders: { total: boulders.length, near: shadowStats.nearBoulders, far: shadowStats.farBoulders, byGeometry: rockCount },
    cluster: {
      fieldThreshold, deepThreshold, patchThreshold,
      forestCoverage: measuredForestCoverage, gladeCoverage: 1 - measuredForestCoverage,
      coniferCount: coniferN, broadleafCount: broadN,
      coniferPineFrac: coniferN > 0 ? coniferPine / coniferN : 0,
      broadleafOakBirchFrac: broadN > 0 ? broadOak / broadN : 0
    },
    shadow: shadowStats,
    rejects,
    attempts: { trees: attempts, rocks: rockTries },
    exclusionViolations,
    minDistances: { path: pathMin, stream: streamMin, clearing: clearingMin },
    meshCount: meshes.length
  };

  let windTime = opts.windTime ?? 0;
  library.setWindTime(windTime);

  return {
    id: 'scatterLandscape',
    group,
    stats,
    meshes,
    instances: {
      trees, boulders,
      smallRocks: understory.smallRocks,
      shrubs: understory.shrubs,
      ferns: understory.ferns
    },
    exclusion: { pathClear, streamClear, clearings, exclusions, path, stream, bounds },
    setWindTime(t) { windTime = t; library.setWindTime(t); return t; },
    update(dt) { windTime += dt; library.setWindTime(windTime); return windTime; },
    dispose() {
      for (const m of meshes) { group.remove(m); m.dispose(); }
      meshes.length = 0;
      if (ownsLibrary) library.dispose();
      if (ownsRockPool) rockPool.dispose();
    },
    _test: { heightAt, hardExcluded, insideExclusion, fieldAt: fields.cluster, patchAt: fields.patch, rockFieldAt: fields.rock }
  };
}

export default Object.freeze({
  MODULE_ID, MODULE_VERSION,
  createFracturedRockPool,
  createTreeLibrary,
  scatterLandscape
});
