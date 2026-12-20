// dungeon_realistic_v45.js — 《다크 솔트》 1막 던전 실사 PBR·소품 모듈 v4.5 (독립 모듈)
// ════════════════════════════════════════════════════════════════════════════
// 확정 시안: downloads/dungeon-catacomb-realistic.png (카타콤 1·2층)
//            downloads/dungeon-boss-sanctum-realistic.png (보스 성소 3층)
//
// 이 모듈은 THREE 를 인자로 주입받는 독립 ES 모듈이다(직접 import 없음).
// 본편 dungeon3d.js 는 PR #215 머지 후 아래 두 빌더만 호출해 group 을 scene 에 얹는다.
//
//   import { buildCatacombProps, buildBossSanctumProps } from './dungeon/dungeon_realistic_v45.js';
//   const cat = buildCatacombProps(THREE, { quality: 'high' });   // 1·2층
//   scene.add(cat.group); ... cat.update(t, dt); ... cat.dispose();
//   const snc = buildBossSanctumProps(THREE, { quality: 'high' }); // 3층
//
// 반환 handle:
//   { group, parts:{floor,walls,props,lights,fx}, lights, textures, materials,
//     lightPreset, fog, layout, bounds, obstacles, cameraHint, pacing,
//     stats, update(t,dt), dispose() }
//
// 규격:
//   · 좌표계: 미터(m) 단위, 원점 = 방 중앙 바닥 y=0. +x 동쪽, -z 북쪽(제단·안쪽), +z 남쪽(카메라·입구).
//   · 스케일(박지훈 님 지시 "던전도 넓고 크게"): 기존 FLOORS 대비 선형 1.6~3배·면적 3~4배.
//       카타콤(1·2층)  72×56 m  (기존 crypt 36×28 → 2.0× / 2.0×,  corridor 44×19 → 1.64× / 2.95×)
//       보스 성소(3층) 72×60 m  (기존 abyss 35×30 → 2.06× / 2.0×)
//     넓은 중앙 전투 광장 · 시원한 기둥/화로 간격(성소 화로 53 m·43 m 간격)을 기본값으로 한다.
//   · 텍스처: 프로시저럴 Canvas 512px(mobile) / 1024px(high). Math.random 금지 — 시드 PRNG만 사용.
//   · 자원 해제: dispose() 는 이 빌더가 만든 모든 geometry·material·texture 를 각 1회만 해제한다(멱등).
//   · 스폰·어그로 페이싱 상수: DUNGEON_PACING_V45 (구역별 3~5마리 분산·좁은 어그로·체인 제한·정예/보스 분리).
//
// 검증 범위: qa/test_dungeon_realistic_v45.js (Node 단위 테스트) ·
//            qa/smoke_dungeon_realistic_v45.py + qa/dungeon_realistic_v45.html (Playwright WebGL 1컷).
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'dungeon_realistic_v45';
export const MODULE_VERSION = '45.0.0';
export const TEXTURE_SIZE_HIGH = 1024;
export const TEXTURE_SIZE_MOBILE = 512;
export const TEXTURE_SIZE_RANGE = Object.freeze([512, 1024]);

/* ── 기존 규격(단일 기준표) 대비 확장 배율 ─────────────────────────────── */
export const LEGACY_BOUNDS = Object.freeze({
  crypt: Object.freeze({ x: 18, z: 14 }),
  corridor: Object.freeze({ x: 22, z: 9.5 }),
  abyss: Object.freeze({ x: 17.5, z: 15 }),
});
export const CATACOMB_DEFAULT_BOUNDS = Object.freeze({ x: 36, z: 28 }); // 72×56 m
export const SANCTUM_DEFAULT_BOUNDS = Object.freeze({ x: 36, z: 30 });  // 72×60 m
export const BOUNDS_LIMITS = Object.freeze({
  x: Object.freeze([27, 48]), // 최소 27 = crypt 18 × 1.5
  z: Object.freeze([22.5, 42]), // 최소 22.5 = abyss 15 × 1.5
});
export const SCALE_VS_LEGACY = Object.freeze({
  catacomb: Object.freeze({
    vsCrypt: Object.freeze({ x: 2.0, z: 2.0, area: 4.0 }),
    vsCorridor: Object.freeze({ x: 72 / 44, z: 56 / 19, area: (72 * 56) / (44 * 19) }),
  }),
  sanctum: Object.freeze({
    vsAbyss: Object.freeze({ x: 72 / 35, z: 60 / 30, area: (72 * 60) / (35 * 30) }),
  }),
});

export const QUALITY_TIERS = Object.freeze({
  high: Object.freeze({ id: 'high', textureSize: 1024, anisotropy: 4, flameLights: 4, brazierLights: 3, runeLights: 1, sparkScale: 1, rubbleScale: 1, mistCount: 10 }),
  mobile: Object.freeze({ id: 'mobile', textureSize: 512, anisotropy: 2, flameLights: 2, brazierLights: 1, runeLights: 1, sparkScale: 0.5, rubbleScale: 0.5, mistCount: 5 }),
});

/* ── 조명 프리셋 (시안 대비: 호박빛 횃불/화로 vs 상단 차가운 청록빛 · 성소 핏빛) ── */
export const LIGHT_PRESETS = Object.freeze({
  catacomb: Object.freeze({
    id: 'catacomb',
    ambient: Object.freeze({ color: '#46565f', intensity: 0.78 }),
    hemisphere: Object.freeze({ sky: '#6d9aa8', ground: '#2a2018', intensity: 0.75 }),
    key: Object.freeze({ color: '#86d2e0', intensity: 0.88, position: Object.freeze([-16, 30, -12]) }),
    rim: Object.freeze({ color: '#ff9a45', intensity: 0.4, position: Object.freeze([14, 10, 16]) }),
    torches: Object.freeze({ color: '#ff9a45', intensity: 62, distance: 34, decay: 1.7, flickerHz: 7.5, flickerAmp: 0.18 }),
    braziers: Object.freeze({ color: '#ff8a35', intensity: 80, distance: 32, decay: 1.7, flickerHz: 8.2, flickerAmp: 0.2 }),
    coolShafts: Object.freeze({ color: '#56c6d8', intensity: 60, distance: 50, decay: 1.65, flickerHz: 0.0, flickerAmp: 0.0 }),
    fog: Object.freeze({ color: '#111a1d', near: 34, far: 165 }),
    exposure: 1.12,
    background: '#060a0c',
    shaftOpacity: 0.2,
  }),
  sanctum: Object.freeze({
    id: 'sanctum',
    ambient: Object.freeze({ color: '#42262b', intensity: 1.35 }),
    hemisphere: Object.freeze({ sky: '#603a40', ground: '#1e0e0e', intensity: 1.05 }),
    key: Object.freeze({ color: '#a47a7a', intensity: 1.1, position: Object.freeze([-12, 32, -16]) }),
    rim: Object.freeze({ color: '#ff4a22', intensity: 0.6, position: Object.freeze([0, 12, 22]) }),
    braziers: Object.freeze({ color: '#ff5a22', intensity: 110, distance: 60, decay: 1.65, flickerHz: 8.5, flickerAmp: 0.22 }),
    rune: Object.freeze({ color: '#ff2f18', intensity: 72, distance: 52, decay: 1.85, pulseHz: 1.1 }),
    fog: Object.freeze({ color: '#160a0b', near: 36, far: 165 }),
    exposure: 1.15,
    background: '#050305',
    crackCore: Object.freeze([1.0, 0.34, 0.08]),
    crackEdge: Object.freeze([0.7, 0.06, 0.01]),
    crackIntensity: 0.8,
    runeOpacity: 1.0,
    mistColor: '#7a2318',
    mistOpacity: 0.3,
  }),
});

/* ── 내부 유틸 ────────────────────────────────────────────────────────── */
const TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function r2(v) { return Math.round(v * 100) / 100; }

function deepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

function mulberry32(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2i(x, y, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* 타일 가능한 value-noise fbm 필드(size×size, 0~1) — 시드 결정론 */
function makeNoiseField(size, cells, seed, octaves, gain) {
  const out = new Float32Array(size * size);
  const oct = octaves || 4;
  const g = gain === undefined ? 0.5 : gain;
  let ampSum = 0;
  for (let o = 0; o < oct; o += 1) {
    const cRaw = Math.round(cells * Math.pow(2, o));
    const c = Math.min(size, Math.max(2, cRaw));
    const amp = Math.pow(g, o);
    ampSum += amp;
    const lat = new Float32Array(c * c);
    const rnd = mulberry32((seed + o * 7919 + 17) >>> 0);
    for (let i = 0; i < lat.length; i += 1) lat[i] = rnd();
    const sc = c / size;
    for (let y = 0; y < size; y += 1) {
      const fy = y * sc; const iy = Math.floor(fy); const ty0 = fy - iy; const ty = ty0 * ty0 * (3 - 2 * ty0);
      const y0 = (iy % c) * c; const y1 = ((iy + 1) % c) * c;
      for (let x = 0; x < size; x += 1) {
        const fx = x * sc; const ix = Math.floor(fx); const tx0 = fx - ix; const tx = tx0 * tx0 * (3 - 2 * tx0);
        const x0 = ix % c; const x1 = (ix + 1) % c;
        const a = lat[y0 + x0]; const b = lat[y0 + x1]; const cc = lat[y1 + x0]; const d = lat[y1 + x1];
        const top = a + (b - a) * tx; const bot = cc + (d - cc) * tx;
        out[y * size + x] += amp * (top + (bot - top) * ty);
      }
    }
  }
  const inv = 1 / ampSum;
  for (let i = 0; i < out.length; i += 1) out[i] *= inv;
  return out;
}

function sampleField(field, size, u, v) {
  const fx = u * size; const fy = v * size;
  const ix = Math.floor(fx); const iy = Math.floor(fy);
  const tx = fx - ix; const ty = fy - iy;
  const x0 = ((ix % size) + size) % size; const x1 = (x0 + 1) % size;
  const y0 = ((iy % size) + size) % size; const y1 = (y0 + 1) % size;
  const a = field[y0 * size + x0]; const b = field[y0 * size + x1];
  const c = field[y1 * size + x0]; const d = field[y1 * size + x1];
  const top = a + (b - a) * tx; const bot = c + (d - c) * tx;
  return top + (bot - top) * ty;
}

function mkCanvas(doc, w, h) {
  const c = doc.createElement('canvas');
  c.width = w; c.height = h === undefined ? w : h;
  return c;
}

/* ── 옵션·입력 검증 (fail-closed: 잘못된 입력은 TypeError) ───────────────── */
const OPT_KEYS = Object.freeze(['quality', 'seed', 'bounds', 'document']);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  let p;
  try { p = Object.getPrototypeOf(v); } catch { return false; }
  return p === Object.prototype || p === null;
}
function isFiniteNum(v) { return typeof v === 'number' && Number.isFinite(v); }

function normalizeBounds(bounds, fallback, label) {
  if (bounds === undefined) return { x: fallback.x, z: fallback.z };
  if (!isPlainObject(bounds)) throw new TypeError('[dungeon_realistic_v45] ' + label + '.bounds must be a plain object {x,z}');
  const keys = Reflect.ownKeys(bounds);
  for (const k of keys) {
    if (k !== 'x' && k !== 'z') throw new TypeError('[dungeon_realistic_v45] unknown bounds key: ' + String(k));
  }
  const x = bounds.x === undefined ? fallback.x : bounds.x;
  const z = bounds.z === undefined ? fallback.z : bounds.z;
  if (!isFiniteNum(x) || x < BOUNDS_LIMITS.x[0] || x > BOUNDS_LIMITS.x[1]) {
    throw new RangeError('[dungeon_realistic_v45] bounds.x out of range [' + BOUNDS_LIMITS.x[0] + ',' + BOUNDS_LIMITS.x[1] + '] — 넓은 던전 규격(최소 1.5배)을 지켜야 합니다');
  }
  if (!isFiniteNum(z) || z < BOUNDS_LIMITS.z[0] || z > BOUNDS_LIMITS.z[1]) {
    throw new RangeError('[dungeon_realistic_v45] bounds.z out of range [' + BOUNDS_LIMITS.z[0] + ',' + BOUNDS_LIMITS.z[1] + '] — 넓은 던전 규격(최소 1.5배)을 지켜야 합니다');
  }
  return { x, z };
}

function normalizeOptions(kind, opts, defaultBounds) {
  const out = { quality: 'high', seed: kind === 'catacomb' ? 4501 : 4502, bounds: { x: defaultBounds.x, z: defaultBounds.z }, document: null };
  if (opts === undefined) return out;
  if (!isPlainObject(opts)) throw new TypeError('[dungeon_realistic_v45] opts must be a plain object');
  for (const k of Reflect.ownKeys(opts)) {
    if (typeof k !== 'string' || OPT_KEYS.indexOf(k) < 0) {
      throw new TypeError('[dungeon_realistic_v45] unknown option: ' + String(k));
    }
  }
  if (opts.quality !== undefined) {
    if (opts.quality !== 'high' && opts.quality !== 'mobile') {
      throw new RangeError('[dungeon_realistic_v45] quality must be "high" or "mobile"');
    }
    out.quality = opts.quality;
  }
  if (opts.seed !== undefined) {
    if (!isFiniteNum(opts.seed) || Math.floor(opts.seed) !== opts.seed || opts.seed < 0 || opts.seed > 0xFFFFFFFF) {
      throw new RangeError('[dungeon_realistic_v45] seed must be an unsigned 32-bit integer');
    }
    out.seed = opts.seed >>> 0;
  }
  if (opts.bounds !== undefined) out.bounds = normalizeBounds(opts.bounds, defaultBounds, kind);
  if (opts.document !== undefined) {
    if (!opts.document || typeof opts.document.createElement !== 'function') {
      throw new TypeError('[dungeon_realistic_v45] opts.document must provide createElement()');
    }
    out.document = opts.document;
  }
  return out;
}

function resolveDocument(o) {
  const doc = o.document || (typeof globalThis !== 'undefined' ? globalThis.document : null);
  if (!doc || typeof doc.createElement !== 'function') {
    throw new TypeError('[dungeon_realistic_v45] canvas document 가 필요합니다 (opts.document 또는 전역 document)');
  }
  return doc;
}

const REQUIRED_THREE = Object.freeze([
  'Group', 'Mesh', 'InstancedMesh', 'Sprite', 'Points', 'BufferGeometry', 'BufferAttribute',
  'BoxGeometry', 'PlaneGeometry', 'CylinderGeometry', 'SphereGeometry', 'CircleGeometry', 'RingGeometry',
  'TorusGeometry', 'ConeGeometry', 'IcosahedronGeometry', 'MeshStandardMaterial', 'MeshBasicMaterial',
  'ShaderMaterial', 'SpriteMaterial', 'PointsMaterial', 'CanvasTexture', 'AmbientLight', 'HemisphereLight',
  'DirectionalLight', 'PointLight', 'Matrix4', 'Quaternion', 'Euler', 'Vector3',
]);

function assertThree(THREE) {
  if (THREE === null || typeof THREE !== 'object') {
    throw new TypeError('[dungeon_realistic_v45] THREE 를 첫 번째 인자로 넘겨야 합니다');
  }
  for (const k of REQUIRED_THREE) {
    if (typeof THREE[k] !== 'function') throw new TypeError('[dungeon_realistic_v45] THREE.' + k + ' 가 없습니다');
  }
}

/* ════════════════════════════════════════════════════════════════════════
   레이아웃 — 넓어진 던전 좌표 설계(단위 m, 원점 = 방 중앙)
   ════════════════════════════════════════════════════════════════════════ */
export function getCatacombLayout(options) {
  let bounds = { x: CATACOMB_DEFAULT_BOUNDS.x, z: CATACOMB_DEFAULT_BOUNDS.z };
  if (options !== undefined) {
    if (!isPlainObject(options)) throw new TypeError('[dungeon_realistic_v45] layout options must be a plain object');
    for (const k of Reflect.ownKeys(options)) if (k !== 'bounds') throw new TypeError('[dungeon_realistic_v45] unknown layout option: ' + String(k));
    if (options.bounds !== undefined) bounds = normalizeBounds(options.bounds, CATACOMB_DEFAULT_BOUNDS, 'catacomb');
  }
  const bx = bounds.x, bz = bounds.z;
  const sx = bx / 36, sz = bz / 28, sc = (sx + sz) / 2;
  const X = (v) => r2(v * sx), Z = (v) => r2(v * sz), R = (v) => r2(v * sc);
  const P = (x, z, r, kind) => ({ x: X(x), z: Z(z), r: r === undefined ? undefined : R(r), kind });

  const pillars = [P(-20, -10.5, 1.45, 'pillar'), P(20, -10.5, 1.45, 'pillar'), P(-20, 10.5, 1.45, 'pillar'), P(20, 10.5, 1.45, 'pillar')];

  // 북벽 철창 감옥 5베이 (서쪽 절반) — 베이 폭 4.9 m + 교각 0.85 m
  const prisonCells = [];
  for (let i = 0; i < 5; i += 1) prisonCells.push({ x: X(-31.2 + i * 5.75), z: Z(-25.5), halfW: R(2.45), height: R(6.3), depth: R(2.5), index: i });

  // 북벽 해골 벽감(오수아리) 3개 (동쪽 절반)
  const ossuaryNiches = [
    { x: X(8.7), z: Z(-26.4), halfW: R(2.3), height: R(4.9) },
    { x: X(17.3), z: Z(-26.4), halfW: R(2.3), height: R(4.9) },
    { x: X(25.9), z: Z(-26.4), halfW: R(2.3), height: R(4.9) },
  ];

  const sarcophagi = [
    { x: X(14.5), z: Z(-15.5), rotY: 0.12, len: R(3.4), dais: true, kind: 'sarcophagus' },
    { x: X(8.5), z: Z(-21.5), rotY: 0.05, len: R(3.1), dais: false, kind: 'sarcophagus' },
    { x: X(25.5), z: Z(-18.5), rotY: -0.10, len: R(3.1), dais: false, kind: 'sarcophagus' },
    { x: X(-23.5), z: Z(17.0), rotY: 0.22, len: R(3.2), dais: false, kind: 'sarcophagus' },
    { x: X(1.5), z: Z(20.0), rotY: -0.06, len: R(3.2), dais: false, kind: 'sarcophagus' },
    { x: X(-31.0), z: Z(3.0), rotY: Math.PI / 2, len: R(3.0), dais: false, kind: 'sarcophagus' },
    { x: X(31.0), z: Z(5.5), rotY: Math.PI / 2, len: R(3.0), dais: false, kind: 'sarcophagus' },
  ];

  // 바닥 화롯대(삼발이) 4기
  const braziers = [
    { x: X(-7.5), z: Z(15.0), kind: 'brazier', light: true },
    { x: X(9.5), z: Z(14.0), kind: 'brazier', light: true },
    { x: X(17.5), z: Z(-6.5), kind: 'brazier', light: true },
    { x: X(-17.5), z: Z(-3.5), kind: 'brazier', light: false },
  ];

  // 벽 횃불 브래킷(장식 13기) — 이 중 일부만 실제 PointLight(라이트 예산)
  const torches = [
    { x: X(-28.2), z: Z(-25.3), side: 'n', light: true },
    { x: X(-16.85), z: Z(-25.3), side: 'n', light: true },
    { x: X(-5.7), z: Z(-25.3), side: 'n', light: false },
    { x: X(4.4), z: Z(-25.3), side: 'n', light: false },
    { x: X(12.9), z: Z(-25.9), side: 'n', light: true },
    { x: X(21.5), z: Z(-25.9), side: 'n', light: true },
    { x: X(33.4), z: Z(-25.3), side: 'n', light: false },
    { x: X(-35.2), z: Z(-12.0), side: 'w', light: false },
    { x: X(-35.2), z: Z(2.0), side: 'w', light: true },
    { x: X(-35.2), z: Z(16.0), side: 'w', light: false },
    { x: X(35.2), z: Z(-10.0), side: 'e', light: false },
    { x: X(35.2), z: Z(3.0), side: 'e', light: true },
    { x: X(35.2), z: Z(17.0), side: 'e', light: false },
  ];

  const coolShafts = [
    { x: X(-25.0), z: Z(-21.5), radius: R(3.4), height: R(13.0), light: true },
    { x: X(25.0), z: Z(-21.5), radius: R(3.4), height: R(13.0), light: true },
  ];

  const brokenArch = { x: X(-13.5), z: Z(16.5), rotY: 0.42, span: R(4.4), height: R(4.6) };
  const archPierR = R(0.62);
  const archPiers = [
    { x: r2(X(-13.5) + Math.cos(0.42) * R(2.2)), z: r2(Z(16.5) - Math.sin(0.42) * R(2.2)), r: archPierR, kind: 'arch_pier' },
    { x: r2(X(-13.5) - Math.cos(0.42) * R(2.2)), z: r2(Z(16.5) + Math.sin(0.42) * R(2.2)), r: archPierR, kind: 'arch_pier' },
  ];

  const brokenColumns = [
    { x: X(-27.5), z: Z(-13.0), height: R(3.8), r: R(1.0), kind: 'broken_column' },
    { x: X(30.5), z: Z(-23.0), height: R(2.6), r: R(1.0), kind: 'broken_column' },
    { x: X(-32.0), z: Z(22.5), height: R(2.2), r: R(1.0), kind: 'broken_column' },
  ];
  const fallenDrums = [
    { x: X(-30.5), z: Z(-19.5), rotY: 0.5, len: R(2.2), r: R(0.95) },
    { x: X(31.5), z: Z(20.5), rotY: -0.7, len: R(2.0), r: R(0.9) },
    { x: X(-10.5), z: Z(-10.0), rotY: 1.1, len: R(1.9), r: R(0.85) },
  ];

  const rubble = [
    { x: X(-33.0), z: Z(25.0), r: R(3.2), n: 16 },
    { x: X(33.0), z: Z(24.5), r: R(3.4), n: 18 },
    { x: X(32.5), z: Z(-25.0), r: R(2.8), n: 14 },
    { x: X(-33.5), z: Z(-9.0), r: R(2.6), n: 12 },
    { x: X(-27.5), z: Z(-13.0), r: R(2.4), n: 12 },
    { x: X(30.5), z: Z(-23.0), r: R(2.2), n: 10 },
    { x: X(-11.5), z: Z(15.2), r: R(2.0), n: 10 },
    { x: X(22.5), z: Z(21.0), r: R(2.4), n: 12 },
  ];

  // 웅덩이(월드 m) — 바닥 roughnessMap(전체 1:1) 과 반사 시인 플레인에 공용
  const puddles = [
    { x: X(2.0), z: Z(8.5), rx: R(6.2), rz: R(3.4) },
    { x: X(-6.5), z: Z(4.0), rx: R(3.2), rz: R(2.2) },
    { x: X(10.5), z: Z(1.0), rx: R(4.4), rz: R(2.6) },
    { x: X(-11.5), z: Z(-2.0), rx: R(2.8), rz: R(2.0) },
    { x: X(6.0), z: Z(-6.0), rx: R(3.0), rz: R(1.8) },
    { x: X(-2.0), z: Z(16.5), rx: R(4.6), rz: R(2.4) },
    { x: X(16.0), z: Z(12.5), rx: R(3.0), rz: R(2.0) },
    { x: X(-17.0), z: Z(11.5), rx: R(2.6), rz: R(1.8) },
    { x: X(0.5), z: Z(-3.0), rx: R(2.4), rz: R(1.6) },
  ];

  const obstacles = deepFreeze([
    ...pillars,
    ...sarcophagi.map((s) => ({ x: s.x, z: s.z, r: s.dais ? R(3.0) : R(1.45), kind: 'sarcophagus' })),
    ...braziers.map((b) => ({ x: b.x, z: b.z, r: R(0.75), kind: 'brazier' })),
    ...archPiers,
    ...brokenColumns.map((c) => ({ x: c.x, z: c.z, r: R(1.15), kind: 'broken_column' })),
    ...fallenDrums.map((d) => ({ x: d.x, z: d.z, r: R(1.05), kind: 'fallen_drum' })),
  ]);

  const layout = {
    id: 'catacomb',
    nameKo: '카타콤 대성소 — 고딕 지하묘지 · 피의 회랑',
    bounds: { x: bx, z: bz },
    legacy: { x: LEGACY_BOUNDS.crypt.x, z: LEGACY_BOUNDS.crypt.z },
    scale: { x: r2(bx / LEGACY_BOUNDS.crypt.x), z: r2(bz / LEGACY_BOUNDS.crypt.z) },
    playerStart: { x: 0, z: Z(22.5) },
    portal: { x: 0, z: Z(-25.2) },
    cameraHint: { fov: 40, position: { x: 0, y: r2(36 * sc), z: r2(30 * sz + 2) }, lookAt: { x: 0, y: 0, z: r2(1.0 * sz) }, pitchDeg: 51.6 },
    centralPlaza: { x: 0, z: 0, radius: R(12.5) },
    pillars, prisonCells, ossuaryNiches, sarcophagi, braziers, torches, coolShafts,
    brokenArch, brokenColumns, fallenDrums, rubble, puddles, obstacles,
  };
  return deepFreeze(layout);
}

export function getBossSanctumLayout(options) {
  let bounds = { x: SANCTUM_DEFAULT_BOUNDS.x, z: SANCTUM_DEFAULT_BOUNDS.z };
  if (options !== undefined) {
    if (!isPlainObject(options)) throw new TypeError('[dungeon_realistic_v45] layout options must be a plain object');
    for (const k of Reflect.ownKeys(options)) if (k !== 'bounds') throw new TypeError('[dungeon_realistic_v45] unknown layout option: ' + String(k));
    if (options.bounds !== undefined) bounds = normalizeBounds(options.bounds, SANCTUM_DEFAULT_BOUNDS, 'sanctum');
  }
  const bx = bounds.x, bz = bounds.z;
  const sx = bx / 36, sz = bz / 30, sc = (sx + sz) / 2;
  const X = (v) => r2(v * sx), Z = (v) => r2(v * sz), R = (v) => r2(v * sc);
  const P = (x, z, r, kind) => ({ x: X(x), z: Z(z), r: R(r), kind });

  const dais = { x: 0, z: 0, outerRadius: R(18.6), plazaRadius: R(17.2), runeRadius: R(14.5), height: R(0.3) };

  // 4모서리 거대 화로 — 간격: 좌우 53 m · 앞뒤 43 m
  const braziers = [
    { x: X(-26.5), z: Z(-21.5), corner: 'nw', pedestal: R(1.9) },
    { x: X(26.5), z: Z(-21.5), corner: 'ne', pedestal: R(1.9) },
    { x: X(-26.5), z: Z(21.5), corner: 'sw', pedestal: R(1.9) },
    { x: X(26.5), z: Z(21.5), corner: 'se', pedestal: R(1.9) },
  ];

  const columns = [
    { x: X(-11), z: Z(-26), height: R(11.0), broken: false, kind: 'column' },
    { x: X(11), z: Z(-26), height: R(11.0), broken: true, brokenH: R(5.2), kind: 'column' },
    { x: X(-29), z: Z(-4), height: R(11.0), broken: false, kind: 'column' },
    { x: X(29), z: Z(-4), height: R(11.0), broken: true, brokenH: R(4.1), kind: 'column' },
    { x: X(-31), z: Z(10), height: R(11.0), broken: false, kind: 'column' },
    { x: X(31), z: Z(10), height: R(11.0), broken: false, kind: 'column' },
    { x: X(-17), z: Z(25.5), height: R(11.0), broken: true, brokenH: R(3.2), kind: 'column' },
    { x: X(17), z: Z(25.5), height: R(11.0), broken: true, brokenH: R(3.2), kind: 'column' },
  ];

  const ruinedArch = { x: X(20), z: Z(-24.5), rotY: -0.25, span: R(6.2), height: R(6.6) };
  const archCos = Math.cos(-0.25), archSin = Math.sin(-0.25);
  const archPiers = [
    { x: r2(X(20) - archCos * R(3.1)), z: r2(Z(-24.5) - archSin * R(3.1)), r: R(0.85), kind: 'arch_pier' },
    { x: r2(X(20) + archCos * R(3.1)), z: r2(Z(-24.5) + archSin * R(3.1)), r: R(0.85), kind: 'arch_pier' },
  ];

  const statueHead = { x: X(-15.5), z: Z(-15.0), rotY: 0.55, scale: r2(1.55 * sc), collision: R(3.8) };
  const giantHand = { x: X(18.0), z: Z(3.5), rotY: -0.62, scale: r2(1.5 * sc), collision: R(3.3) };
  const fallenDrums = [
    { x: X(-30.0), z: Z(15.0), rotY: 0.4, len: R(2.6), r: R(1.05) },
    { x: X(25.0), z: Z(25.0), rotY: -0.3, len: R(2.4), r: R(1.0) },
    { x: X(-8.0), z: Z(-20.0), rotY: 1.0, len: R(2.4), r: R(1.0) },
    { x: X(24.0), z: Z(-14.0), rotY: 0.7, len: R(2.2), r: R(0.95) },
    { x: X(-23.0), z: Z(9.0), rotY: -0.9, len: R(2.0), r: R(0.9) },
  ];

  const rubble = [
    { x: X(-15.5), z: Z(-15.0), r: R(4.6), n: 26 },
    { x: X(18.0), z: Z(3.5), r: R(4.0), n: 20 },
    { x: X(20.0), z: Z(-24.5), r: R(4.2), n: 18 },
    { x: X(29.0), z: Z(-4.0), r: R(3.0), n: 12 },
    { x: X(11.0), z: Z(-26.0), r: R(2.8), n: 12 },
    { x: X(-31.0), z: Z(10.0), r: R(2.6), n: 10 },
    { x: X(-33.5), z: Z(-26.5), r: R(3.6), n: 16 },
    { x: X(34.0), z: Z(27.0), r: R(3.4), n: 14 },
    { x: X(-34.0), z: Z(27.5), r: R(3.4), n: 14 },
  ];

  // 핏빛 용암 균열 — 룬 원(반지름 14.5)에서 바깥으로 방사되는 10줄기
  const cracks = [];
  const crackAngles = [-2.76, -2.30, -1.88, -1.36, -0.91, -0.49, -0.14, 0.34, 0.78, 1.42, 2.06, 2.72];
  for (let i = 0; i < crackAngles.length; i += 1) {
    const a = crackAngles[i];
    const startR = R(13.7);
    const endR = R(a > -1.6 && a < 0.2 ? 31.5 : 27.5);
    cracks.push({
      index: i,
      angle: a,
      start: { x: X(Math.cos(a) * 13.7), z: Z(Math.sin(a) * 13.7) },
      length: r2(endR - startR),
      segments: 16,
      halfWidth: R(1.35),
      dirX: Math.cos(a),
      dirZ: Math.sin(a),
    });
  }

  const obstacles = deepFreeze([
    ...braziers.map((b) => ({ x: b.x, z: b.z, r: R(2.4), kind: 'giant_brazier' })),
    ...columns.map((c) => ({ x: c.x, z: c.z, r: R(1.55), kind: 'column' })),
    ...archPiers,
    { x: statueHead.x, z: statueHead.z, r: statueHead.collision, kind: 'statue_head' },
    { x: giantHand.x, z: giantHand.z, r: giantHand.collision, kind: 'giant_hand' },
    ...fallenDrums.map((d) => ({ x: d.x, z: d.z, r: R(1.65), kind: 'fallen_drum' })),
  ]);

  const layout = {
    id: 'sanctum',
    nameKo: '불타는 심연 제단 — 보스 성소',
    bounds: { x: bx, z: bz },
    legacy: { x: LEGACY_BOUNDS.abyss.x, z: LEGACY_BOUNDS.abyss.z },
    scale: { x: r2(bx / LEGACY_BOUNDS.abyss.x), z: r2(bz / LEGACY_BOUNDS.abyss.z) },
    playerStart: { x: 0, z: Z(25.5) },
    portal: null,
    cameraHint: { fov: 40, position: { x: 0, y: r2(38 * sc), z: r2(31 * sz + 2) }, lookAt: { x: 0, y: 0, z: r2(1.2 * sz) }, pitchDeg: 51.5 },
    dais,
    bossSpawn: { x: 0, z: Z(-8.5) },
    braziers, columns, ruinedArch, statueHead, giantHand, fallenDrums, rubble, cracks, obstacles,
  };
  return deepFreeze(layout);
}

/* ════════════════════════════════════════════════════════════════════════
   DUNGEON_PACING_V45 — 넓어진 던전용 권장 스폰·어그로 기준
   "몹이 우루루 몰려와 한 번에 끝나면 재미없어" 지시 반영:
   구역별 3~5마리 분산 스폰 · 좁은 어그로 반경 · 체인 어그로 제한 · 정예/보스 구역 분리.
   좌표는 기본 규격(카타콤 36×28 / 성소 36×30) 기준 m. bounds 를 바꾸면 getPacingForFloor 가 비례 확장한다.
   ════════════════════════════════════════════════════════════════════════ */
const S = (type, x, z) => ({ type, x, z });

export const DUNGEON_PACING_V45 = deepFreeze({
  version: 'v45',
  intent: '구역별 3~5마리 분산 스폰 + 좁은 어그로(4.5~7.5 m) + 체인 어그로 1마리 제한 — 한 번에 우루루 몰려와 끝나는 전투를 막는다.',
  aggro: {
    defaultAggroRadius: 4.5,
    eliteAggroRadius: 5.5,
    bossAggroRadius: 7.5,
    chainAggro: { enabled: true, maxLinkedPerPull: 1, linkRadius: 3.0, linkDelaySec: 0.35, chainCooldownSec: 5.0 },
    maxSimultaneousEngaged: 6,
    leashRadius: 11.0,
    leashReturnDelaySec: 2.0,
    aggroResetSec: 6.0,
    zoneActivationRadiusM: 16.0,
    minAnchorSpacingM: 3.0,
    zoneGapMinM: 8.0,
    spawnStaggerSec: 0.4,
  },
  floors: {
    1: {
      id: 'crypt', nameKo: '고딕 지하묘지', layout: 'catacomb', zoneTotal: 16,
      zones: [
        { id: 'crypt_z1_entry', nameKo: '남쪽 입구 홀', kind: 'trash', center: { x: 0, z: 13.5 }, radiusM: 8.0, aggroRadius: 4.5, maxSimultaneous: 3,
          spawns: [S('skeleton_warrior', -6.0, 12.5), S('skeleton_warrior', 6.5, 12.0), S('skeleton_archer', 0.0, 15.5)] },
        { id: 'crypt_z2_west_cells', nameKo: '서쪽 철창 감옥', kind: 'trash', center: { x: -24.0, z: -1.5 }, radiusM: 9.0, aggroRadius: 5.0, maxSimultaneous: 4,
          spawns: [S('skeleton_warrior', -18.0, -1.0), S('skeleton_warrior', -25.0, -4.0), S('skeleton_archer', -28.6, 1.4), S('corrupted_demon', -22.5, 4.5)] },
        { id: 'crypt_z3_east_ossuary', nameKo: '동쪽 해골 벽감', kind: 'trash', center: { x: 24.0, z: -15.0 }, radiusM: 9.0, aggroRadius: 5.0, maxSimultaneous: 4,
          spawns: [S('skeleton_warrior', 17.6, -12.3), S('skeleton_warrior', 26.0, -11.5), S('skeleton_archer', 21.5, -20.0), S('skeleton_archer', 30.0, -16.0)] },
        { id: 'crypt_z4_elite_dais', nameKo: '제단 앞 정예 구역', kind: 'elite', center: { x: 0.0, z: -16.5 }, radiusM: 10.0, aggroRadius: 5.5, maxSimultaneous: 5,
          spawns: [S('skeleton_champion', -6.5, -16.0), S('skeleton_champion', 6.5, -15.5), S('skeleton_warrior', -2.5, -21.0), S('skeleton_warrior', 3.0, -20.5), S('skeleton_archer', 12.0, -8.0)] },
      ],
    },
    2: {
      id: 'corridor', nameKo: '피의 회랑', layout: 'catacomb', zoneTotal: 19,
      zones: [
        { id: 'corridor_w1', nameKo: '서쪽 회랑', kind: 'trash', center: { x: -23.0, z: 5.0 }, radiusM: 9.0, aggroRadius: 5.0, maxSimultaneous: 5,
          spawns: [S('skeleton_warrior', -17.0, 3.0), S('skeleton_warrior', -22.0, 8.5), S('skeleton_archer', -27.5, 7.0), S('corrupted_demon', -25.5, 1.0), S('corrupted_demon', -18.5, -5.5)] },
        { id: 'corridor_c2', nameKo: '중앙 성찬홀', kind: 'trash', center: { x: 0.0, z: 0.0 }, radiusM: 11.0, aggroRadius: 5.0, maxSimultaneous: 5,
          spawns: [S('skeleton_warrior', -6.5, 3.5), S('skeleton_warrior', 6.5, 3.0), S('corrupted_demon', -2.5, -5.0), S('corrupted_demon', 3.5, -5.5), S('skeleton_archer', 0.0, 8.5)] },
        { id: 'corridor_e3', nameKo: '동쪽 회랑', kind: 'trash', center: { x: 23.0, z: 5.0 }, radiusM: 9.0, aggroRadius: 5.0, maxSimultaneous: 5,
          spawns: [S('skeleton_warrior', 17.0, 2.5), S('skeleton_warrior', 22.5, 8.5), S('skeleton_archer', 28.0, 8.0), S('corrupted_demon', 26.0, 2.0), S('corrupted_demon', 18.5, 7.5)] },
        { id: 'corridor_n4_elite', nameKo: '북쪽 정예 제단', kind: 'elite', center: { x: 0.0, z: -17.5 }, radiusM: 9.0, aggroRadius: 5.5, maxSimultaneous: 4,
          spawns: [S('skeleton_champion', -5.5, -16.5), S('skeleton_champion', 5.5, -16.0), S('skeleton_archer', -1.5, -21.5), S('corrupted_demon', 1.5, -20.5)] },
      ],
    },
    3: {
      id: 'sanctum', nameKo: '불타는 심연 제단', layout: 'sanctum', zoneTotal: 15,
      zones: [
        { id: 'sanctum_entry', nameKo: '성소 입구 호위', kind: 'trash', center: { x: 0.0, z: 17.5 }, radiusM: 7.0, aggroRadius: 4.5, maxSimultaneous: 4,
          spawns: [S('skeleton_warrior', -6.5, 18.5), S('skeleton_warrior', 6.5, 18.0), S('skeleton_archer', -2.0, 17.0), S('skeleton_archer', 3.0, 16.5)] },
        { id: 'sanctum_west_flank', nameKo: '서쪽 균열 경비', kind: 'trash', center: { x: -22.0, z: 2.0 }, radiusM: 8.0, aggroRadius: 5.0, maxSimultaneous: 3,
          spawns: [S('skeleton_warrior', -19.5, 3.5), S('skeleton_archer', -25.0, -1.0), S('corrupted_demon', -20.0, -3.0)] },
        { id: 'sanctum_east_flank', nameKo: '동쪽 거상의 손 경비', kind: 'trash', center: { x: 23.0, z: 6.0 }, radiusM: 8.0, aggroRadius: 5.0, maxSimultaneous: 3,
          spawns: [S('skeleton_warrior', 21.5, 9.5), S('skeleton_archer', 26.5, 3.0), S('corrupted_demon', 18.5, -2.0)] },
        { id: 'sanctum_boss_arena', nameKo: '아즈고라스 룬 마법진', kind: 'boss', center: { x: 0.0, z: -6.0 }, radiusM: 14.5, aggroRadius: 7.5, maxSimultaneous: 5,
          spawns: [],
          boss: S('azgorath', 0.0, -8.5),
          trigger: { type: 'enter_radius', center: { x: 0.0, z: 0.0 }, radiusM: 12.5 },
          arenaRadiusM: 14.5,
          reinforcements: [
            { atBossHpPct: 66, spawns: [S('corrupted_demon', -9.0, -4.0), S('corrupted_demon', 9.0, -4.0)] },
            { atBossHpPct: 33, spawns: [S('skeleton_archer', -7.0, -12.0), S('skeleton_archer', 7.0, -12.0)] },
          ] },
      ],
    },
  },
});

function getFloorPacingRaw(floor) {
  const f = Number(floor);
  if (!Number.isInteger(f) || !Object.prototype.hasOwnProperty.call(DUNGEON_PACING_V45.floors, f)) return null;
  return DUNGEON_PACING_V45.floors[f];
}

/* 층별 페이싱 — opts.bounds 로 던전을 확장하면 앵커·반경도 같은 비율로 확장한 사본을 돌려준다. */
export function getPacingForFloor(floor, options) {
  const raw = getFloorPacingRaw(floor);
  if (!raw) return null;
  let boundsOverride = null;
  if (options !== undefined) {
    if (!isPlainObject(options)) throw new TypeError('[dungeon_realistic_v45] pacing options must be a plain object');
    for (const k of Reflect.ownKeys(options)) if (k !== 'bounds') throw new TypeError('[dungeon_realistic_v45] unknown pacing option: ' + String(k));
    boundsOverride = options.bounds;
  }
  if (boundsOverride === undefined || boundsOverride === null) return raw;
  const isSanctum = raw.layout === 'sanctum';
  const def = isSanctum ? SANCTUM_DEFAULT_BOUNDS : CATACOMB_DEFAULT_BOUNDS;
  const b = normalizeBounds(boundsOverride, def, 'pacing');
  const sx = b.x / def.x, sz = b.z / def.z, sc = (sx + sz) / 2;
  const sxz = (p) => ({ x: Math.round(p.x * sx * 100) / 100, z: Math.round(p.z * sz * 100) / 100 });
  const SX = (p) => ({ type: p.type, ...sxz(p) });
  const zones = raw.zones.map((z) => {
    const out = { ...z, center: sxz(z.center), radiusM: r2(z.radiusM * sc), aggroRadius: r2(z.aggroRadius * sc), spawns: z.spawns.map(SX) };
    if (z.boss) out.boss = SX(z.boss);
    if (z.trigger) out.trigger = { ...z.trigger, center: sxz(z.trigger.center), radiusM: r2(z.trigger.radiusM * sc) };
    if (z.arenaRadiusM !== undefined) out.arenaRadiusM = r2(z.arenaRadiusM * sc);
    if (z.reinforcements) out.reinforcements = z.reinforcements.map((r) => ({ atBossHpPct: r.atBossHpPct, spawns: r.spawns.map(SX) }));
    return out;
  });
  const aggro = { ...DUNGEON_PACING_V45.aggro, defaultAggroRadius: r2(DUNGEON_PACING_V45.aggro.defaultAggroRadius * sc), eliteAggroRadius: r2(DUNGEON_PACING_V45.aggro.eliteAggroRadius * sc), bossAggroRadius: r2(DUNGEON_PACING_V45.aggro.bossAggroRadius * sc), chainAggro: { ...DUNGEON_PACING_V45.aggro.chainAggro, linkRadius: r2(DUNGEON_PACING_V45.aggro.chainAggro.linkRadius * sc) } };
  return deepFreeze({ ...raw, bounds: { x: b.x, z: b.z }, aggro, zones });
}

/* 페이싱 자체 검증 — QA 와 본편 통합 전 점검용. 오류 문자열 배열 반환. */
export function validatePacing() {
  const errors = [];
  const layoutCache = { catacomb: getCatacombLayout(), sanctum: getBossSanctumLayout() };
  const agg = DUNGEON_PACING_V45.aggro;
  if (!agg.chainAggro.enabled) errors.push('chainAggro:disabled');
  if (agg.chainAggro.maxLinkedPerPull > 1) errors.push('chainAggro:maxLinkedPerPull>1');
  if (agg.defaultAggroRadius > 5.5) errors.push('aggro:too-wide');
  if (agg.maxSimultaneousEngaged > 6) errors.push('aggro:maxSimultaneousEngaged>6');
  for (const floorKey of Object.keys(DUNGEON_PACING_V45.floors)) {
    const f = DUNGEON_PACING_V45.floors[floorKey];
    const layout = layoutCache[f.layout];
    if (!layout) { errors.push('floor' + floorKey + ':unknown-layout'); continue; }
    const bound = layout.bounds;
    let total = 0; let prev = null; let minGap = Infinity;
    for (const z of f.zones) {
      const isBoss = z.kind === 'boss';
      const count = z.spawns.length;
      total += count + (z.boss ? 1 : 0) + (z.reinforcements ? z.reinforcements.reduce((a, r) => a + r.spawns.length, 0) : 0);
      if (!isBoss && (count < 3 || count > 5)) errors.push(z.id + ':spawn-count-out-of-3-5:' + count);
      if (z.aggroRadius > agg.bossAggroRadius) errors.push(z.id + ':aggro-too-wide');
      if (z.kind === 'elite' && z.aggroRadius < agg.defaultAggroRadius) errors.push(z.id + ':elite-aggro-not-wider');
      for (let i = 0; i < z.spawns.length; i += 1) {
        const s = z.spawns[i];
        if (Math.abs(s.x) > bound.x - 3 || Math.abs(s.z) > bound.z - 3) errors.push(z.id + ':anchor-out-of-bounds:' + i);
        for (let j = i + 1; j < z.spawns.length; j += 1) {
          const d = Math.hypot(s.x - z.spawns[j].x, s.z - z.spawns[j].z);
          if (d < agg.minAnchorSpacingM) errors.push(z.id + ':anchor-too-close:' + i + '-' + j);
        }
        for (const ob of layout.obstacles) {
          const d = Math.hypot(s.x - ob.x, s.z - ob.z);
          if (d < ob.r + 1.2) errors.push(z.id + ':anchor-inside-obstacle:' + i + ':' + ob.kind);
        }
      }
      if (z.boss) {
        const bs = z.boss;
        if (Math.abs(bs.x) > bound.x - 3 || Math.abs(bs.z) > bound.z - 3) errors.push(z.id + ':boss-out-of-bounds');
        for (const ob of layout.obstacles) {
          if (Math.hypot(bs.x - ob.x, bs.z - ob.z) < ob.r + 2.0) errors.push(z.id + ':boss-inside-obstacle:' + ob.kind);
        }
        if (z.reinforcements) {
          for (const r of z.reinforcements) for (const s of r.spawns) {
            if (Math.hypot(s.x - z.center.x, s.z - z.center.z) > (z.arenaRadiusM || z.radiusM)) errors.push(z.id + ':reinforcement-outside-arena');
          }
        }
      }
      if (prev) {
        const gap = Math.hypot(z.center.x - prev.center.x, z.center.z - prev.center.z);
        minGap = Math.min(minGap, gap);
        if (gap < agg.zoneGapMinM) errors.push(z.id + ':zone-gap<min:' + prev.id);
      }
      prev = z;
    }
    if (total !== f.zoneTotal) errors.push('floor' + floorKey + ':zoneTotal-mismatch:' + total + '!=' + f.zoneTotal);
    // 같은 층 정예/보스 구역은 정확히 1개
    const special = f.zones.filter((z) => z.kind === 'elite' || z.kind === 'boss');
    if (special.length !== 1) errors.push('floor' + floorKey + ':special-zone-count:' + special.length);
    // 보스/정예 구역은 일반 구역과 충분히 떨어져야 한다
    for (const sp of special) {
      for (const z of f.zones) {
        if (z === sp) continue;
        const gap = Math.hypot(z.center.x - sp.center.x, z.center.z - sp.center.z);
        if (gap < sp.radiusM + agg.zoneGapMinM) errors.push('floor' + floorKey + ':special-not-separated:' + sp.id + ':' + z.id);
      }
      if (sp.kind === 'boss' && sp.trigger && Math.hypot(sp.trigger.center.x - sp.center.x, sp.trigger.center.z - sp.center.z) > 8) {
        errors.push(sp.id + ':trigger-too-far');
      }
    }
  }
  return errors;
}

/* ════════════════════════════════════════════════════════════════════════
   자원 레지스트리 · 텍스처 헬퍼
   ════════════════════════════════════════════════════════════════════════ */
function createRegistry() {
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  return {
    geos, mats, texs,
    geo(g) { geos.add(g); return g; },
    mat(m) { mats.add(m); return m; },
    tex(t) { texs.add(t); return t; },
  };
}

function makeTexture(reg, THREE, canvas, o) {
  const opt = o || {};
  const t = new THREE.CanvasTexture(canvas);
  const wrap = opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.wrapS = wrap; t.wrapT = wrap;
  if (t.repeat && typeof t.repeat.set === 'function') {
    t.repeat.set(opt.repeatX === undefined ? 1 : opt.repeatX, opt.repeatY === undefined ? 1 : opt.repeatY);
  }
  if (t.offset && typeof t.offset.set === 'function' && (opt.offsetX !== undefined || opt.offsetY !== undefined)) {
    t.offset.set(opt.offsetX || 0, opt.offsetY || 0);
  }
  t.colorSpace = opt.srgb === false ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = opt.anisotropy === undefined ? 4 : opt.anisotropy;
  if (opt.name) t.name = opt.name;
  t.needsUpdate = true;
  reg.tex(t);
  return t;
}

/* ════════════════════════════════════════════════════════════════════════
   프로시저럴 텍스처 페인터 (전부 시드 결정론 · 512/1024px)
   ════════════════════════════════════════════════════════════════════════ */

/* 카타콤 바닥 — 이끼 낀 젖은 고대 석판: albedo + bump (타일 가능) */
function paintCatacombFloorPair(doc, size, seed) {
  const cA = mkCanvas(doc, size, size);
  const cB = mkCanvas(doc, size, size);
  const ctxA = cA.getContext('2d');
  const ctxB = cB.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dA = imgA.data;
  const dB = imgB.data;
  const fLow = makeNoiseField(128, 4, (seed + 11) >>> 0, 4, 0.55);
  const fMid = makeNoiseField(128, 12, (seed + 23) >>> 0, 3, 0.5);
  const fHi = makeNoiseField(128, 40, (seed + 37) >>> 0, 2, 0.5);
  const COLS = 5, ROWS = 5;
  const base = [104, 110, 102];
  const moss = [64, 88, 50];
  const joint = [20, 24, 22];
  for (let y = 0; y < size; y += 1) {
    const v = (y + 0.5) / size;
    const rv = v * ROWS; const row = Math.floor(rv) % ROWS; const sv = (v * ROWS) - Math.floor(v * ROWS);
    const shift = (row % 2) * 0.5 + (hash2i(row, 17, seed) - 0.5) * 0.10;
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const lo = sampleField(fLow, 128, u, v);
      const mi = sampleField(fMid, 128, u, v);
      const hi = sampleField(fHi, 128, u, v);
      const ru = u * COLS + shift; const colRaw = Math.floor(ru); const su = ru - colRaw; const col = ((colRaw % COLS) + COLS) % COLS;
      const h1 = hash2i(col, row, (seed + 101) | 0);
      const h2 = hash2i(col, row, (seed + 211) | 0);
      const jw = 0.014 + 0.018 * mi;
      const wob = (mi - 0.5) * 0.05 + (hi - 0.5) * 0.02;
      const e = Math.min(su, 1 - su, sv, 1 - sv) + wob;
      const solid = smoothstep(jw, jw + 0.028, e);
      const tone = 0.72 + 0.52 * h1;
      let r = base[0] * tone, g = base[1] * tone, b = base[2] * tone;
      const mot = 0.82 + 0.36 * mi + 0.2 * (hi - 0.5);
      r *= mot; g *= mot; b *= mot;
      const edgeWear = smoothstep(jw + 0.07, jw + 0.012, e) * 0.18;
      r += 26 * edgeWear; g += 26 * edgeWear; b += 22 * edgeWear;
      // 이끼는 줄눈과 중주파(1~2m) 패치에만 — 16m 타일 반복감을 줄인다
      const mossField = mi * 0.52 + hi * 0.14 + (1 - solid) * 0.56 + (h2 - 0.5) * 0.14 + lo * 0.12;
      const mossAmt = smoothstep(0.56, 0.78, mossField) * 0.85;
      if (mossAmt > 0) {
        const mr = moss[0] * (0.8 + 0.4 * hi); const mg = moss[1] * (0.8 + 0.4 * mi); const mb = moss[2] * (0.74 + 0.36 * hi);
        r = lerp(r, mr, mossAmt); g = lerp(g, mg, mossAmt); b = lerp(b, mb, mossAmt);
      }
      const wet = smoothstep(0.46, 0.78, mi * 0.6 + hi * 0.25 + lo * 0.15);
      const wetMul = lerp(1, 0.8, wet);
      r *= wetMul; g *= wetMul; b *= wetMul;
      r = lerp(joint[0], r, solid); g = lerp(joint[1], g, solid); b = lerp(joint[2], b, solid);
      const sp = (hi - 0.5) * 24;
      const px4 = (y * size + x) * 4;
      dA[px4] = r + sp; dA[px4 + 1] = g + sp; dA[px4 + 2] = b + sp * 0.9; dA[px4 + 3] = 255;
      let h = 0.56 + 0.16 * h1 + 0.24 * (mi - 0.5) + 0.16 * (hi - 0.5);
      if (hi < 0.17) h -= (0.17 - hi) * 2.6;
      h = lerp(0.06, h, solid);
      const hb = clamp(h, 0, 1) * 255;
      dB[px4] = hb; dB[px4 + 1] = hb; dB[px4 + 2] = hb; dB[px4 + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  // 균열(벡터 오버레이) — 타일 좌표계에서 슬래브 안쪽으로 랜덤 워크
  const rnd = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const cracks = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (rnd() < 0.55) {
        const shift = (row % 2) * 0.5;
        let pu = ((((col - shift) + 0.5) / COLS) % 1 + 1) % 1;
        let pv = (row + 0.5) / ROWS;
        const pts = [[pu, pv]];
        let ang = 0.6 + rnd() * 1.9;
        for (let k = 0; k < 4; k += 1) {
          ang += (rnd() - 0.5) * 1.3;
          const st = 0.012 + rnd() * 0.018;
          pu += Math.cos(ang) * st; pv += Math.sin(ang) * st;
          pts.push([pu, pv]);
        }
        cracks.push(pts);
      }
    }
  }
  const drawCracks = (ctx, stroke, lw) => {
    ctx.save();
    ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const pts of cracks) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 1) {
        const X = pts[i][0] * size; const Y = pts[i][1] * size;
        if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
      }
      ctx.stroke();
    }
    ctx.restore();
  };
  drawCracks(ctxA, 'rgba(8,10,8,0.85)', Math.max(1.5, size / 400));
  drawCracks(ctxB, 'rgba(8,8,8,0.92)', Math.max(1.5, size / 360));
  return { albedo: cA, bump: cB };
}

/* 카타콤 바닥 roughnessMap — 방 전체 1:1(비타일) 로 웅덩이를 배치해 반복감을 없앤다 */
function paintCatacombRoughness(doc, size, seed, bx, bz, puddles) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const fLow = makeNoiseField(128, 5, (seed + 301) >>> 0, 4, 0.55);
  const fMid = makeNoiseField(128, 14, (seed + 311) >>> 0, 3, 0.5);
  for (let y = 0; y < size; y += 1) {
    const z = -bz + ((y + 0.5) / size) * bz * 2; // 캔버스 위 = 북(-z)
    for (let x = 0; x < size; x += 1) {
      const wx = -bx + ((x + 0.5) / size) * bx * 2;
      const u = (x + 0.5) / size; const v = (y + 0.5) / size;
      const lo = sampleField(fLow, 128, u, v); const mi = sampleField(fMid, 128, u, v);
      let r = 0.80 + 0.10 * (lo - 0.5) + 0.08 * (mi - 0.5) - 0.30 * smoothstep(0.42, 0.78, lo * 0.8 + mi * 0.2);
      let pm = 0;
      for (let k = 0; k < puddles.length; k += 1) {
        const p = puddles[k];
        const dx = (wx - p.x) / p.rx; const dz = (z - p.z) / p.rz;
        const dd = Math.sqrt(dx * dx + dz * dz) + (mi - 0.5) * 0.55 + (lo - 0.5) * 0.35;
        const m = 1 - smoothstep(0.62, 0.98, dd);
        if (m > pm) pm = m;
      }
      if (pm > 0) r = lerp(r, 0.05 + 0.05 * mi, pm);
      const gv = clamp(r, 0.02, 1) * 255;
      const i = (y * size + x) * 4;
      d[i] = gv; d[i + 1] = gv; d[i + 2] = gv; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* 카타콤 웅덩이 반사 오버레이 — 방 전체 1:1 투명 캔버스(어두운 물몸통 + 청록 반사 하이라이트)
   roughnessMap 의 낮은 거칠기 웅덩이와 같은 좌표를 써서 물빛이 시각적으로 읽히게 한다. */
function paintPuddleOverlay(doc, size, seed, bx, bz, puddles) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rnd = mulberry32((seed ^ 0x2f9a11c3) >>> 0);
  const SX = (x) => ((x + bx) / (bx * 2)) * size;
  const SY = (z) => ((z + bz) / (bz * 2)) * size;
  for (let pi = 0; pi < puddles.length; pi += 1) {
    const p = puddles[pi];
    const cx = SX(p.x); const cy = SY(p.z);
    const rx = (p.rx / (bx * 2)) * size; const ry = (p.rz / (bz * 2)) * size;
    for (let k = 0; k < 5; k += 1) {
      const ox = (rnd() - 0.5) * rx * 0.7; const oy = (rnd() - 0.5) * ry * 0.7;
      const rr = 0.62 + rnd() * 0.42;
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      const g = ctx.createRadialGradient(0, 0, rx * 0.08 * rr, 0, 0, rx * rr);
      g.addColorStop(0, 'rgba(12,26,32,0.5)');
      g.addColorStop(0.58, 'rgba(14,30,36,0.42)');
      g.addColorStop(0.86, 'rgba(24,44,50,0.18)');
      g.addColorStop(1, 'rgba(30,50,56,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * rr, ry * rr, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(cx, cy);
    // 물가 반사 테두리는 북쪽 절반에만 은은하게
    ctx.strokeStyle = 'rgba(140,205,215,0.16)';
    ctx.lineWidth = Math.max(1.5, size / 380);
    ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.8, ry * 0.8, 0, Math.PI * 0.92, Math.PI * 1.78); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,236,244,0.34)';
    ctx.lineWidth = Math.max(2, size / 300);
    ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.66, ry * 0.66, 0, Math.PI * 1.08, Math.PI * 1.6); ctx.stroke();
    for (let k = 0; k < 4; k += 1) {
      const lx = (rnd() - 0.5) * rx * 0.8; const ly = (rnd() - 0.5) * ry * 0.8;
      const lw = rx * (0.14 + rnd() * 0.22); const lh = Math.max(1.5, ry * 0.045);
      ctx.fillStyle = 'rgba(190,232,240,' + (0.1 + rnd() * 0.14).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(lx, ly, lw, lh, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  return c;
}

/* 벽체 아셜러 석조 — albedo + bump (타일 가능). 카타콤(회녹색) · 성소(흑적색) 공용 팔레트 */
function paintAshlarPair(doc, size, seed, pal) {
  const cA = mkCanvas(doc, size, size);
  const cB = mkCanvas(doc, size, size);
  const ctxA = cA.getContext('2d');
  const ctxB = cB.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dA = imgA.data;
  const dB = imgB.data;
  const fLow = makeNoiseField(128, 4, (seed + 51) >>> 0, 4, 0.55);
  const fMid = makeNoiseField(128, 10, (seed + 61) >>> 0, 3, 0.5);
  const fHi = makeNoiseField(128, 36, (seed + 71) >>> 0, 2, 0.5);
  const COLS = pal.cols || 3, ROWS = pal.rows || 5;
  for (let y = 0; y < size; y += 1) {
    const v = (y + 0.5) / size;
    const rv = v * ROWS; const row = Math.floor(rv) % ROWS; const sv = rv - Math.floor(rv);
    const shift = (row % 2) * 0.5 + (hash2i(row, 29, seed) - 0.5) * 0.08;
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const lo = sampleField(fLow, 128, u, v);
      const mi = sampleField(fMid, 128, u, v);
      const hi = sampleField(fHi, 128, u, v);
      const ru = u * COLS + shift; const colRaw = Math.floor(ru); const su = ru - colRaw; const col = ((colRaw % COLS) + COLS) % COLS;
      const h1 = hash2i(col, row, (seed + 401) | 0);
      const jw = 0.020 + 0.014 * mi;
      const wob = (mi - 0.5) * 0.04 + (hi - 0.5) * 0.018;
      const e = Math.min(su, 1 - su, sv, 1 - sv) + wob;
      const solid = smoothstep(jw, jw + 0.03, e);
      const tone = 0.72 + 0.56 * h1;
      let r = pal.base[0] * tone, g = pal.base[1] * tone, b = pal.base[2] * tone;
      const mot = 0.76 + 0.44 * mi + 0.22 * (hi - 0.5);
      r *= mot; g *= mot; b *= mot;
      // 상단 하이라이트 / 하단 그늘(블록 입체감)
      const bevel = smoothstep(jw + 0.05, jw + 0.012, e) * (sv < 0.5 ? 22 : -20);
      r += bevel; g += bevel; b += bevel * 0.94;
      // 물때 세로줄
      const streak = sampleField(fMid, 128, (u * 3) % 1, v) * 0.6 + lo * 0.4;
      const damp = smoothstep(0.48, 0.78, streak) * (pal.drip === undefined ? 0.5 : pal.drip);
      r *= lerp(1, 0.6, damp); g *= lerp(1, 0.62, damp); b *= lerp(1, 0.66, damp);
      // 이끼(또는 흑적 오염)
      const mossField = lo * 0.55 + mi * 0.45 + (1 - solid) * 0.45;
      const mossAmt = smoothstep(0.54, 0.76, mossField) * (pal.mossStrength === undefined ? 1 : pal.mossStrength);
      if (mossAmt > 0) {
        const mr = pal.moss[0] * (0.75 + 0.5 * hi); const mg = pal.moss[1] * (0.75 + 0.5 * mi); const mb = pal.moss[2] * (0.75 + 0.4 * hi);
        r = lerp(r, mr, mossAmt); g = lerp(g, mg, mossAmt); b = lerp(b, mb, mossAmt);
      }
      r = lerp(pal.joint[0], r, solid); g = lerp(pal.joint[1], g, solid); b = lerp(pal.joint[2], b, solid);
      const sp = (hi - 0.5) * 22;
      const px4 = (y * size + x) * 4;
      dA[px4] = r + sp; dA[px4 + 1] = g + sp; dA[px4 + 2] = b + sp * 0.95; dA[px4 + 3] = 255;
      let h = 0.58 + 0.18 * h1 + 0.26 * (mi - 0.5) + 0.18 * (hi - 0.5);
      if (hi < 0.16) h -= (0.16 - hi) * 2.4;
      h = lerp(0.05, h, solid);
      const hb = clamp(h, 0, 1) * 255;
      dB[px4] = hb; dB[px4 + 1] = hb; dB[px4 + 2] = hb; dB[px4 + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  // 물때·이끼 흘러내린 자국(벡터)
  const rnd = mulberry32((seed ^ 0x51ed270b) >>> 0);
  const drips = 22;
  for (let i = 0; i < drips; i += 1) {
    const x = rnd() * size; const w = 2 + rnd() * (size * 0.016); const len = size * (0.18 + rnd() * 0.55);
    ctxA.save();
    ctxA.fillStyle = i % 3 === 0 ? 'rgba(40,58,34,0.16)' : 'rgba(8,10,10,0.16)';
    ctxA.fillRect(x, 0, w, len);
    ctxA.restore();
  }
  return { albedo: cA, bump: cB };
}

/* 보스 성소 바닥 — 흑요석·대리석 광장: albedo + bump + roughness (타일 가능) */
function paintObsidianFloor(doc, size, seed) {
  const cA = mkCanvas(doc, size, size);
  const cB = mkCanvas(doc, size, size);
  const cR = mkCanvas(doc, size, size);
  const ctxA = cA.getContext('2d');
  const ctxB = cB.getContext('2d');
  const ctxR = cR.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const dA = imgA.data; const dB = imgB.data; const dR = imgR.data;
  const fLow = makeNoiseField(128, 4, (seed + 81) >>> 0, 4, 0.55);
  const fMid = makeNoiseField(128, 9, (seed + 91) >>> 0, 3, 0.5);
  const fHi = makeNoiseField(128, 34, (seed + 97) >>> 0, 2, 0.5);
  const COLS = 3, ROWS = 3;
  for (let y = 0; y < size; y += 1) {
    const v = (y + 0.5) / size;
    const rv = v * ROWS; const row = Math.floor(rv) % ROWS; const sv = rv - Math.floor(rv);
    const shift = (row % 2) * 0.5 + (hash2i(row, 37, seed) - 0.5) * 0.07;
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const lo = sampleField(fLow, 128, u, v);
      const mi = sampleField(fMid, 128, u, v);
      const hi = sampleField(fHi, 128, u, v);
      const ru = u * COLS + shift; const colRaw = Math.floor(ru); const su = ru - colRaw; const col = ((colRaw % COLS) + COLS) % COLS;
      const h1 = hash2i(col, row, (seed + 501) | 0);
      const jw = 0.010 + 0.012 * mi;
      const wob = (mi - 0.5) * 0.028 + (hi - 0.5) * 0.012;
      const e = Math.min(su, 1 - su, sv, 1 - sv) + wob;
      const solid = smoothstep(jw, jw + 0.02, e);
      const tone = 0.72 + 0.58 * h1;
      // 흑요석 남청색 + 대리석 밝은 결
      let r = 34 * tone, g = 38 * tone, b = 49 * tone;
      const mot = 0.78 + 0.42 * mi + 0.2 * (hi - 0.5);
      r *= mot; g *= mot; b *= mot;
      const veinA = 1 - smoothstep(0.0, 0.055, Math.abs(mi * 2 - 1));
      const veinB = 1 - smoothstep(0.0, 0.035, Math.abs(hi * 2 - 1));
      const vein = clamp(veinA * 0.8 + veinB * 0.38, 0, 1);
      r = lerp(r, 142, vein * 0.62); g = lerp(g, 140, vein * 0.62); b = lerp(b, 152, vein * 0.66);
      // 핏빛 얼룩
      const stain = smoothstep(0.56, 0.82, lo * 0.7 + mi * 0.3);
      r = lerp(r, 70 * (0.7 + 0.5 * hi), stain * 0.45); g = lerp(g, 14, stain * 0.45); b = lerp(b, 12, stain * 0.45);
      // 젖은 어둠
      const wet = smoothstep(0.40, 0.72, lo * 0.8 + mi * 0.2);
      const wetMul = lerp(1, 0.72, wet);
      r *= wetMul; g *= wetMul; b *= wetMul;
      r = lerp(6, r, solid); g = lerp(7, g, solid); b = lerp(10, b, solid);
      const sp = (hi - 0.5) * 12;
      const px4 = (y * size + x) * 4;
      dA[px4] = r + sp; dA[px4 + 1] = g + sp; dA[px4 + 2] = b + sp; dA[px4 + 3] = 255;
      // 대리석 광택면: 완만한 요철
      let h = 0.60 + 0.07 * h1 + 0.12 * (mi - 0.5) + 0.08 * (hi - 0.5) + 0.03 * vein;
      h = lerp(0.05, h, solid);
      const hb = clamp(h, 0, 1) * 255;
      dB[px4] = hb; dB[px4 + 1] = hb; dB[px4 + 2] = hb; dB[px4 + 3] = 255;
      // roughness: 젖은 흑요석 낮은 거칠기 + 건조 얼룩·줄눈 높음
      let ro = 0.27 + 0.34 * (lo - 0.5) + 0.14 * (mi - 0.5) + 0.10 * (hi - 0.5) - 0.14 * wet + 0.16 * vein;
      ro = lerp(0.72, ro, solid);
      const rv8 = clamp(ro, 0.05, 0.95) * 255;
      dR[px4] = rv8; dR[px4 + 1] = rv8; dR[px4 + 2] = rv8; dR[px4 + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  const rnd = mulberry32((seed ^ 0x7a3b1c5d) >>> 0);
  for (let i = 0; i < 26; i += 1) {
    const row = Math.floor(rnd() * ROWS); const col = Math.floor(rnd() * COLS);
    const shift = (row % 2) * 0.5;
    let pu = ((((col - shift) + 0.5) / COLS) % 1 + 1) % 1; let pv = (row + 0.5) / ROWS;
    const pts = [[pu, pv]]; let ang = rnd() * TAU;
    for (let k = 0; k < 5; k += 1) {
      ang += (rnd() - 0.5) * 1.2; const st = 0.012 + rnd() * 0.022;
      pu += Math.cos(ang) * st; pv += Math.sin(ang) * st; pts.push([pu, pv]);
    }
    for (const ctx of [ctxA, ctxB]) {
      ctx.save(); ctx.strokeStyle = ctx === ctxA ? 'rgba(4,4,6,0.85)' : 'rgba(6,6,6,0.9)'; ctx.lineWidth = Math.max(1.2, size / 520); ctx.lineCap = 'round'; ctx.beginPath();
      for (let i2 = 0; i2 < pts.length; i2 += 1) { const X = pts[i2][0] * size; const Y = pts[i2][1] * size; if (i2 === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
      ctx.stroke(); ctx.restore();
    }
  }
  return { albedo: cA, bump: cB, rough: cR };
}

/* 중앙 붉은 룬 마법진 (1024 투명 배경 · additive 발광) */
function paintRuneCircle(doc, size, seed) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const R = size * 0.5; const cx = R; const cy = R;
  const rnd = mulberry32((seed ^ 0x7712a1) >>> 0);
  const main = []; const fine = [];
  const seg = (arr, x1, y1, x2, y2) => { arr.push([x1, y1, x2, y2]); };
  const circle = (arr, r, n) => {
    const N = n || 84;
    for (let i = 0; i < N; i += 1) {
      const a0 = (i / N) * TAU; const a1 = ((i + 1) / N) * TAU;
      seg(arr, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
    }
  };
  const line = (arr, r0, a0, r1, a1) => seg(arr, cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1);
  const glyph = (arr, gx, gy, s, rot, idx) => {
    const cs = Math.cos(rot); const sn = Math.sin(rot);
    const put = (x, y) => [gx + x * cs - y * sn, gy + x * sn + y * cs];
    const addLocal = (x1, y1, x2, y2) => { const a = put(x1, y1); const b = put(x2, y2); seg(arr, a[0], a[1], b[0], b[1]); };
    addLocal(0, -s, 0, s);
    const strokes = 2 + (idx % 3);
    for (let k = 0; k < strokes; k += 1) {
      const y0 = -s + ((k + 0.5) / strokes) * 2 * s;
      const dir = rnd() < 0.5 ? -1 : 1;
      const len = s * (0.55 + rnd() * 0.5);
      addLocal(0, y0, dir * len, y0 + (rnd() - 0.5) * s * 1.1);
      if (rnd() < 0.45) addLocal(dir * len, y0, dir * len * 0.3, y0 + s * 0.6);
    }
  };
  // 외곽 원환
  circle(main, 0.955 * R);
  circle(main, 0.895 * R);
  circle(fine, 0.875 * R);
  circle(main, 0.80 * R);
  circle(fine, 0.785 * R);
  // 바깥 룬 띠(28자) — 반지름 0.84R
  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * TAU + 0.04;
    const rr = 0.84 * R;
    glyph(fine, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, R * 0.032, a + Math.PI / 2, i);
  }
  // 8개 시길 노드(0.655R) + 방사선 + 8/3 성형(별)
  const nodes = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + TAU / 16;
    nodes.push([cx + Math.cos(a) * 0.655 * R, cy + Math.sin(a) * 0.655 * R, a]);
  }
  for (let i = 0; i < 8; i += 1) {
    const [nx, ny, a] = nodes[i];
    const nr = 0.062 * R;
    for (let k = 0; k < 26; k += 1) {
      const t0 = (k / 26) * TAU; const t1 = ((k + 1) / 26) * TAU;
      seg(main, nx + Math.cos(t0) * nr, ny + Math.sin(t0) * nr, nx + Math.cos(t1) * nr, ny + Math.sin(t1) * nr);
    }
    glyph(fine, nx, ny, nr * 0.62, a + Math.PI / 2, i + 40);
    line(fine, 0.80 * R, a, 0.655 * R + nr, a);
    line(fine, 0.655 * R - nr, a, 0.50 * R, a);
    const [mx, my] = nodes[(i + 3) % 8];
    seg(main, nx, ny, mx, my);
  }
  circle(main, 0.50 * R);
  circle(fine, 0.485 * R);
  circle(main, 0.335 * R);
  circle(fine, 0.32 * R);
  // 안쪽 룬 띠(0.42R · 16자)
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * TAU;
    const rr = 0.42 * R;
    glyph(fine, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, R * 0.024, a + Math.PI / 2, i + 80);
  }
  // 내부 삼각 역성 + 중심
  for (let i = 0; i < 3; i += 1) {
    const a0 = -Math.PI / 2 + (i / 3) * TAU; const a1 = -Math.PI / 2 + ((i + 1) / 3) * TAU;
    seg(main, cx + Math.cos(a0) * 0.32 * R, cy + Math.sin(a0) * 0.32 * R, cx + Math.cos(a1) * 0.32 * R, cy + Math.sin(a1) * 0.32 * R);
    line(fine, 0.32 * R, a0, 0.20 * R, a0 + Math.PI / 3);
  }
  circle(main, 0.20 * R);
  circle(fine, 0.085 * R);
  // 외곽 창끝 장식(8방향) + 작은 구슬(16개)
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    const b = 0.115;
    line(fine, 0.955 * R, a - b, 1.0 * R, a);
    line(fine, 0.955 * R, a + b, 1.0 * R, a);
  }
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * TAU;
    const bx2 = cx + Math.cos(a) * 0.925 * R; const by2 = cy + Math.sin(a) * 0.925 * R; const br = 0.011 * R;
    for (let k = 0; k < 8; k += 1) {
      const t0 = (k / 8) * TAU; const t1 = ((k + 1) / 8) * TAU;
      seg(fine, bx2 + Math.cos(t0) * br, by2 + Math.sin(t0) * br, bx2 + Math.cos(t1) * br, by2 + Math.sin(t1) * br);
    }
  }
  // 외곽으로 번지는 균열 12줄기
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU + rnd() * 0.3;
    let rr = 0.955 * R; let aa = a;
    for (let k = 0; k < 3; k += 1) {
      aa += (rnd() - 0.5) * 0.12; const rr2 = rr + R * (0.012 + rnd() * 0.016);
      line(fine, rr, aa, rr2, aa); rr = rr2;
    }
  }
  // 은은한 내부 붉은 채움(중심 → 외곽)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const fill1 = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
  fill1.addColorStop(0, 'rgba(255,120,60,0.34)');
  fill1.addColorStop(0.28, 'rgba(230,44,20,0.16)');
  fill1.addColorStop(0.62, 'rgba(190,26,12,0.12)');
  fill1.addColorStop(0.9, 'rgba(150,16,8,0.16)');
  fill1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fill1;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
  const fill2 = ctx.createRadialGradient(cx, cy, R * 0.74, cx, cy, R * 0.90);
  fill2.addColorStop(0, 'rgba(255,70,26,0)'); fill2.addColorStop(0.5, 'rgba(255,70,26,0.14)'); fill2.addColorStop(1, 'rgba(255,70,26,0)');
  ctx.fillStyle = fill2;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.92, 0, TAU); ctx.fill();
  ctx.restore();
  // 발광 스트로크 4패스(헤일로 → 주홍 → 코어)
  const renderSegs = (arr, w) => {
    const passes = [
      [w * 5.4, 'rgba(255,40,14,0.08)'],
      [w * 2.6, 'rgba(255,52,18,0.22)'],
      [w, 'rgba(255,84,38,0.78)'],
      [Math.max(1, w * 0.34), 'rgba(255,176,128,0.42)'],
    ];
    for (const [lw, col] of passes) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < arr.length; i += 1) {
        const s = arr[i]; ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]);
      }
      ctx.stroke(); ctx.restore();
    }
  };
  renderSegs(main, Math.max(2, size * 0.0052));
  renderSegs(fine, Math.max(1.5, size * 0.0031));
  // 중심 코어
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.12);
  core.addColorStop(0, 'rgba(255,216,184,0.9)'); core.addColorStop(0.32, 'rgba(255,106,50,0.62)'); core.addColorStop(1, 'rgba(255,40,16,0)');
  ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, R * 0.12, 0, TAU); ctx.fill();
  ctx.restore();
  return c;
}

/* 불꽃 카드(스프라이트) — 팔레트별 호박빛/핏빛 */
function paintFlame(doc, size, pal) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(size * 0.5, size * 0.68, size * 0.02, size * 0.5, size * 0.6, size * 0.46);
  g.addColorStop(0, pal.core); g.addColorStop(0.3, pal.mid); g.addColorStop(0.62, pal.outer); g.addColorStop(1, pal.tip);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.03);
  ctx.bezierCurveTo(size * 0.82, size * 0.38, size * 0.9, size * 0.78, size * 0.5, size * 0.97);
  ctx.bezierCurveTo(size * 0.1, size * 0.78, size * 0.18, size * 0.38, size * 0.5, size * 0.03);
  ctx.fill();
  const g2 = ctx.createRadialGradient(size * 0.5, size * 0.74, 1, size * 0.5, size * 0.68, size * 0.26);
  g2.addColorStop(0, pal.hot); g2.addColorStop(0.5, pal.mid); g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.24);
  ctx.bezierCurveTo(size * 0.68, size * 0.52, size * 0.7, size * 0.8, size * 0.5, size * 0.93);
  ctx.bezierCurveTo(size * 0.3, size * 0.8, size * 0.32, size * 0.52, size * 0.5, size * 0.24);
  ctx.fill();
  ctx.restore();
  return c;
}

function paintGlow(doc, size, rgb, stops) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const st = stops || [[0, 1], [0.32, 0.6], [0.68, 0.18], [1, 0]];
  for (let i = 0; i < st.length; i += 1) {
    g.addColorStop(st[i][0], 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + st[i][1] + ')');
  }
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return c;
}

function paintShaft(doc, w, h, seed) {
  const c = mkCanvas(doc, w, h);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.45, 'rgba(255,255,255,0.42)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const gh = ctx.createLinearGradient(0, 0, w, 0);
  gh.addColorStop(0, 'rgba(0,0,0,0)'); gh.addColorStop(0.28, 'rgba(0,0,0,0.7)'); gh.addColorStop(0.5, 'rgba(0,0,0,1)'); gh.addColorStop(0.72, 'rgba(0,0,0,0.7)'); gh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = gh; ctx.fillRect(0, 0, w, h);
  const rnd = mulberry32(seed >>> 0);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 14; i += 1) {
    ctx.fillStyle = 'rgba(0,0,0,' + (0.1 + rnd() * 0.24).toFixed(3) + ')';
    ctx.fillRect(rnd() * w, 0, 2 + rnd() * 6, h);
  }
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function paintRust(doc, size, seed) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const f1 = makeNoiseField(128, 6, (seed + 5) >>> 0, 4, 0.55);
  const f2 = makeNoiseField(128, 20, (seed + 9) >>> 0, 3, 0.5);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size; const v = (y + 0.5) / size;
      const a = sampleField(f1, 128, u, v); const b = sampleField(f2, 128, u, v);
      const rust = smoothstep(0.42, 0.7, a * 0.7 + b * 0.3);
      const dk = smoothstep(0.2, 0.6, a);
      let r = lerp(24, 46, dk); let g = lerp(24, 36, dk); let bl = lerp(28, 30, dk);
      r = lerp(r, lerp(132, 172, b), rust); g = lerp(g, lerp(72, 104, b), rust); bl = lerp(bl, lerp(30, 46, b), rust);
      const sp = (b - 0.5) * 26;
      const i = (y * size + x) * 4;
      d[i] = r + sp; d[i + 1] = g + sp * 0.8; d[i + 2] = bl + sp * 0.6; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function paintFlutes(doc, size, seed) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const f1 = makeNoiseField(128, 6, (seed + 31) >>> 0, 4, 0.55);
  const f2 = makeNoiseField(128, 24, (seed + 41) >>> 0, 2, 0.5);
  const FL = 16;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size; const v = (y + 0.5) / size;
      const a = sampleField(f1, 128, u, v); const b = sampleField(f2, 128, u, v);
      const shade = Math.sin(u * TAU * FL);
      const groove = 0.6 + 0.4 * smoothstep(-0.9, 0.5, shade);
      const base = 0.85 + 0.3 * (a - 0.5) + 0.14 * (b - 0.5);
      const tone = groove * base;
      const i = (y * size + x) * 4;
      d[i] = 116 * tone + 14 * (a - 0.5); d[i + 1] = 114 * tone + 8 * (a - 0.5); d[i + 2] = 106 * tone; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const rnd = mulberry32((seed ^ 0x3c6ef372) >>> 0);
  ctx.save(); ctx.strokeStyle = 'rgba(10,10,10,0.6)'; ctx.lineWidth = Math.max(1, size / 400);
  for (let i = 0; i < 20; i += 1) {
    let px = rnd() * size; let py = 0; ctx.beginPath(); ctx.moveTo(px, py);
    while (py < size) { px += (rnd() - 0.5) * 14; py += 12 + rnd() * 26; ctx.lineTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
  return c;
}

function paintMist(doc, size, seed) {
  const c = mkCanvas(doc, size, size);
  const ctx = c.getContext('2d');
  const f1 = makeNoiseField(64, 5, (seed + 77) >>> 0, 4, 0.55);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size; const v = (y + 0.5) / size;
      const dx = u - 0.5; const dy = v - 0.5;
      const rad = Math.sqrt(dx * dx + dy * dy) * 2;
      const n = sampleField(f1, 64, u, v);
      const a = clamp((1 - smoothstep(0.22, 1.0, rad + (n - 0.5) * 0.55)) * (0.42 + 0.58 * n), 0, 1);
      const i = (y * size + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ════════════════════════════════════════════════════════════════════════
   메시·인스턴싱 헬퍼
   ════════════════════════════════════════════════════════════════════════ */
function hexToInt(hex) { return parseInt(String(hex).replace('#', ''), 16); }

function addMesh(c, parent, geo, mat, x, y, z, sx, sy, sz, rx, ry, rz) {
  const m = new c.THREE.Mesh(geo, mat);
  m.position.set(x || 0, y || 0, z || 0);
  if (sx !== undefined) {
    if (sy === undefined) m.scale.set(sx, sx, sx);
    else m.scale.set(sx, sy, sz === undefined ? sy : sz);
  }
  if (rx !== undefined) m.rotation.set(rx || 0, ry || 0, rz || 0);
  parent.add(m);
  return m;
}

function addSprite(c, parent, mat, x, y, z, sx, sy) {
  const sp = new c.THREE.Sprite(mat);
  sp.position.set(x, y, z);
  if (sy === undefined) sp.scale.set(sx, sx, 1); else sp.scale.set(sx, sy, 1);
  parent.add(sp);
  return sp;
}

function boxItem(x, y, z, sx, sy, sz, ry, rx, rz) {
  return { x, y, z, sx, sy, sz, ry: ry || 0, rx: rx || 0, rz: rz || 0 };
}
function rotXZ(cx, cz, rotY, lx, lz) {
  const cs = Math.cos(rotY); const sn = Math.sin(rotY);
  return { x: cx + lx * cs + lz * sn, z: cz - lx * sn + lz * cs };
}
function rotBoxItem(cx, cz, rotY, lx, ly, lz, sx, sy, sz) {
  const p = rotXZ(cx, cz, rotY, lx, lz);
  return boxItem(p.x, ly, p.z, sx, sy, sz, rotY);
}

function addInstanced(c, parent, geo, mat, items, name) {
  if (!items || items.length === 0) return null;
  const THREE = c.THREE;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler(); const p = new THREE.Vector3(); const s = new THREE.Vector3();
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    const sx = it.sx === undefined ? 1 : it.sx;
    p.set(it.x, it.y, it.z);
    e.set(it.rx || 0, it.ry || 0, it.rz || 0);
    q.setFromEuler(e);
    s.set(sx, it.sy === undefined ? sx : it.sy, it.sz === undefined ? sx : it.sz);
    m.compose(p, q, s);
    im.setMatrixAt(i, m);
  }
  if (im.instanceMatrix) im.instanceMatrix.needsUpdate = true;
  if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
  if (name) im.name = name;
  parent.add(im);
  return im;
}

/* 공유 단위 지오메트리 — 모든 빌더가 재사용하고 dispose()가 1회씩 해제한다 */
function createSharedGeo(c) {
  const T = c.THREE; const reg = c.reg;
  return {
    box: reg.geo(new T.BoxGeometry(1, 1, 1)),
    cyl: reg.geo(new T.CylinderGeometry(0.5, 0.5, 1, 12)),
    cyl8: reg.geo(new T.CylinderGeometry(0.5, 0.5, 1, 8)),
    sphere: reg.geo(new T.SphereGeometry(1, 14, 10)),
    sphereLow: reg.geo(new T.SphereGeometry(1, 9, 7)),
    rock: reg.geo(new T.IcosahedronGeometry(1, 0)),
  };
}

function computeStats(THREE, group, reg) {
  const stats = { geometries: reg.geos.size, materials: reg.mats.size, textures: reg.texs.size, meshes: 0, drawCalls: 0, instancedMeshes: 0, sprites: 0, points: 0, lights: 0, pointLights: 0, triangles: 0 };
  const triOf = (geo) => {
    if (!geo) return 0;
    try {
      if (geo.index && geo.index.count) return geo.index.count / 3;
      const pos = geo.attributes && geo.attributes.position;
      if (pos && pos.count) return pos.count / 3;
    } catch (e) { /* 추정 불가 */ }
    return 0;
  };
  const walk = (obj) => {
    if (!obj) return;
    if (obj.isMesh) {
      stats.meshes += 1; stats.drawCalls += 1;
      const inst = obj.isInstancedMesh ? obj.count : 1;
      stats.triangles += triOf(obj.geometry) * inst;
      if (obj.isInstancedMesh) stats.instancedMeshes += 1;
    } else if (obj.isSprite) { stats.sprites += 1; stats.drawCalls += 1; }
    else if (obj.isPoints) { stats.points += 1; stats.drawCalls += 1; }
    else if (obj.isLight) { stats.lights += 1; if (obj.isPointLight) stats.pointLights += 1; }
  };
  if (group && typeof group.traverse === 'function') group.traverse(walk);
  else walk(group);
  return stats;
}

function makeDisposer(group, reg) {
  let disposed = false;
  let report = null;
  return {
    isDisposed() { return disposed; },
    dispose() {
      if (disposed) return report;
      disposed = true;
      let geos = 0; let mats = 0; let texs = 0;
      for (const m of reg.mats) { if (m && typeof m.dispose === 'function') { m.dispose(); mats += 1; } }
      for (const g of reg.geos) { if (g && typeof g.dispose === 'function') { g.dispose(); geos += 1; } }
      for (const t of reg.texs) { if (t && typeof t.dispose === 'function') { t.dispose(); texs += 1; } }
      if (group && typeof group.clear === 'function') group.clear();
      else if (group && Array.isArray(group.children)) {
        while (group.children.length > 0) group.remove(group.children[group.children.length - 1]);
      }
      report = Object.freeze({ disposed: true, geometries: geos, materials: mats, textures: texs });
      return report;
    },
  };
}

function makeGlobalLights(c, preset) {
  const T = c.THREE;
  const g = new T.Group(); g.name = 'v45_global_lights';
  g.add(new T.AmbientLight(hexToInt(preset.ambient.color), preset.ambient.intensity));
  g.add(new T.HemisphereLight(hexToInt(preset.hemisphere.sky), hexToInt(preset.hemisphere.ground), preset.hemisphere.intensity));
  const key = new T.DirectionalLight(hexToInt(preset.key.color), preset.key.intensity);
  key.position.set(preset.key.position[0], preset.key.position[1], preset.key.position[2]);
  g.add(key);
  const rim = new T.DirectionalLight(hexToInt(preset.rim.color), preset.rim.intensity);
  rim.position.set(preset.rim.position[0], preset.rim.position[1], preset.rim.position[2]);
  g.add(rim);
  return g;
}

/* ════════════════════════════════════════════════════════════════════════
   1) 카타콤(1·2층) 빌더 — 확정 시안 downloads/dungeon-catacomb-realistic.png
   ════════════════════════════════════════════════════════════════════════ */
const ASHLAR_CATACOMB = { base: [84, 88, 82], joint: [20, 24, 22], moss: [50, 74, 40], mossStrength: 0.9, drip: 0.55, cols: 3, rows: 5 };
const ASHLAR_SANCTUM = { base: [58, 44, 44], joint: [10, 8, 9], moss: [70, 22, 18], mossStrength: 0.6, drip: 0.5, cols: 3, rows: 5 };

export function buildCatacombProps(THREE, opts) {
  assertThree(THREE);
  const o = normalizeOptions('catacomb', opts, CATACOMB_DEFAULT_BOUNDS);
  const doc = resolveDocument(o);
  const layout = getCatacombLayout({ bounds: o.bounds });
  const q = QUALITY_TIERS[o.quality];
  const preset = LIGHT_PRESETS.catacomb;
  const size = q.textureSize;
  const bx = layout.bounds.x; const bz = layout.bounds.z;
  const sx = bx / 36; const sz = bz / 28; const sc = (sx + sz) / 2;
  const seed = o.seed;
  const reg = createRegistry();
  const rnd = mulberry32((seed ^ 0xa11ce) >>> 0);
  const c = { THREE, reg, doc, rnd, seed, q, preset };
  const G = createSharedGeo(c);
  c.G = G;

  const group = new THREE.Group(); group.name = 'dungeon_realistic_v45_catacomb';
  const parts = {
    floor: new THREE.Group(), walls: new THREE.Group(), props: new THREE.Group(),
    lights: new THREE.Group(), fx: new THREE.Group(),
  };
  for (const k of Object.keys(parts)) { parts[k].name = 'v45_catacomb_' + k; group.add(parts[k]); }

  /* ── 텍스처 ── */
  const floorPair = paintCatacombFloorPair(doc, size, (seed + 1) >>> 0);
  const roughCanvas = paintCatacombRoughness(doc, size, (seed + 2) >>> 0, bx, bz, layout.puddles);
  const wallPair = paintAshlarPair(doc, size, (seed + 3) >>> 0, ASHLAR_CATACOMB);
  const rustCanvas = paintRust(doc, Math.min(size, 512), (seed + 4) >>> 0);
  const flameWarmCanvas = paintFlame(doc, 256, { core: 'rgba(255,252,235,1)', hot: 'rgba(255,255,240,0.95)', mid: 'rgba(255,188,84,0.95)', outer: 'rgba(255,104,22,0.72)', tip: 'rgba(120,20,0,0)' });
  const glowWarmCanvas = paintGlow(doc, 128, [255, 158, 70]);
  const glowCoolCanvas = paintGlow(doc, 128, [110, 210, 228]);
  const shaftCanvas = paintShaft(doc, 64, 256, (seed + 6) >>> 0);
  const puddleCanvas = paintPuddleOverlay(doc, size, (seed + 7) >>> 0, bx, bz, layout.puddles);

  const floorTRX = r2((bx * 2) / 20); const floorTRY = r2((bz * 2) / 20);
  const tex = {
    floorAlbedo: makeTexture(reg, THREE, floorPair.albedo, { repeatX: floorTRX, repeatY: floorTRY, anisotropy: q.anisotropy, name: 'cat_floor_albedo' }),
    floorBump: makeTexture(reg, THREE, floorPair.bump, { repeatX: floorTRX, repeatY: floorTRY, srgb: false, anisotropy: q.anisotropy, name: 'cat_floor_bump' }),
    floorRough: makeTexture(reg, THREE, roughCanvas, { clamp: true, srgb: false, anisotropy: q.anisotropy, name: 'cat_floor_rough' }),
    wallAlbedo: makeTexture(reg, THREE, wallPair.albedo, { repeatX: 8, repeatY: 2.2, anisotropy: q.anisotropy, name: 'cat_wall_albedo' }),
    wallBump: makeTexture(reg, THREE, wallPair.bump, { repeatX: 8, repeatY: 2.2, srgb: false, anisotropy: q.anisotropy, name: 'cat_wall_bump' }),
    pillarAlbedo: makeTexture(reg, THREE, wallPair.albedo, { repeatX: 1.2, repeatY: 3.0, anisotropy: q.anisotropy, name: 'cat_pillar_albedo' }),
    pillarBump: makeTexture(reg, THREE, wallPair.bump, { repeatX: 1.2, repeatY: 3.0, srgb: false, anisotropy: q.anisotropy, name: 'cat_pillar_bump' }),
    rust: makeTexture(reg, THREE, rustCanvas, { repeatX: 1, repeatY: 1, name: 'cat_rust' }),
    flameWarm: makeTexture(reg, THREE, flameWarmCanvas, { clamp: true, name: 'cat_flame_warm' }),
    glowWarm: makeTexture(reg, THREE, glowWarmCanvas, { clamp: true, name: 'cat_glow_warm' }),
    glowCool: makeTexture(reg, THREE, glowCoolCanvas, { clamp: true, name: 'cat_glow_cool' }),
    shaft: makeTexture(reg, THREE, shaftCanvas, { clamp: true, name: 'cat_shaft' }),
    puddleOverlay: makeTexture(reg, THREE, puddleCanvas, { clamp: true, anisotropy: q.anisotropy, name: 'cat_puddle_overlay' }),
  };

  /* ── 머티리얼 ── */
  const M = {
    floor: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_floor', map: tex.floorAlbedo, bumpMap: tex.floorBump, bumpScale: 0.24, roughnessMap: tex.floorRough, roughness: 1.0, metalness: 0.08, color: 0xffffff, emissive: 0x0a1014, emissiveIntensity: 0.22 })),
    wall: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_wall', map: tex.wallAlbedo, bumpMap: tex.wallBump, bumpScale: 0.32, roughness: 0.94, metalness: 0.03 })),
    pillar: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_pillar', map: tex.pillarAlbedo, bumpMap: tex.pillarBump, bumpScale: 0.3, roughness: 0.92, metalness: 0.04, color: 0xe8eae4 })),
    dark: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_dark', color: 0x1d211f, roughness: 0.97, metalness: 0.02 })),
    void: reg.mat(new THREE.MeshBasicMaterial({ name: 'cat_void', color: 0x030507 })),
    rust: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_rust', map: tex.rust, color: 0xc4b8ac, metalness: 0.5, roughness: 0.6 })),
    iron: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_iron', color: 0x34393e, metalness: 0.6, roughness: 0.55 })),
    bone: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_bone', color: 0xa79f8b, roughness: 0.88, metalness: 0.02, emissive: 0x0c0a06, emissiveIntensity: 0.2 })),
    coal: reg.mat(new THREE.MeshStandardMaterial({ name: 'cat_coal', color: 0x1a0c06, emissive: 0xff7a28, emissiveIntensity: 1.9, roughness: 0.8 })),
    flameWarm: reg.mat(new THREE.SpriteMaterial({ name: 'cat_flame_sprite', map: tex.flameWarm, color: 0xffb45a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })),
    glowWarm: reg.mat(new THREE.SpriteMaterial({ name: 'cat_glow_sprite', map: tex.glowWarm, color: 0xff9a45, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })),
    glowCool: reg.mat(new THREE.SpriteMaterial({ name: 'cat_glow_cool_sprite', map: tex.glowCool, color: 0x6fd0e0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })),
    shaft: reg.mat(new THREE.MeshBasicMaterial({ name: 'cat_shaft', map: tex.shaft, color: 0x66cede, transparent: true, opacity: preset.shaftOpacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
    puddleOverlay: reg.mat(new THREE.MeshBasicMaterial({ name: 'cat_puddle_overlay', map: tex.puddleOverlay, transparent: true, opacity: 0.8, depthWrite: false })),
  };

  const flickers = [];
  const flameSprites = [];
  let torchLightCount = 0;
  let brazierLightCount = 0;
  const wallH = r2(8.4 * sc);

  /* ── 바닥 ── */
  const floorGeo = reg.geo(new THREE.PlaneGeometry(bx * 2, bz * 2));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = addMesh(c, parts.floor, floorGeo, M.floor, 0, 0, 0);
  floorMesh.name = 'cat_floor';
  // 웅덩이 반사 오버레이 — roughnessMap 의 낮은 거칠기 웅덩이와 같은 좌표(방 전체 1:1)
  const overlayGeo = reg.geo(new THREE.PlaneGeometry(bx * 2, bz * 2));
  overlayGeo.rotateX(-Math.PI / 2);
  const overlayMesh = addMesh(c, parts.floor, overlayGeo, M.puddleOverlay, 0, 0.02, 0);
  overlayMesh.name = 'cat_puddle_overlay';

  /* ── 벽·기둥·난간 ── */
  const W = parts.walls;
  addMesh(c, W, G.box, M.wall, 0, wallH / 2, -(bz + 0.6), bx * 2 + 2.4, wallH, 1.2).name = 'cat_wall_north';
  addMesh(c, W, G.box, M.wall, -(bx + 0.6), wallH / 2, 0, 1.2, wallH, bz * 2 + 2.4).name = 'cat_wall_west';
  addMesh(c, W, G.box, M.wall, (bx + 0.6), wallH / 2, 0, 1.2, wallH, bz * 2 + 2.4).name = 'cat_wall_east';
  // 남쪽(카메라) 낮은 석조 난간 — 시야를 가리지 않는다
  addMesh(c, W, G.box, M.wall, 0, 0.55, bz + 0.6, bx * 2 + 2.4, 1.1, 1.2).name = 'cat_wall_south_rail';
  addMesh(c, W, G.box, M.dark, 0, 0.1, bz + 0.6, bx * 2 + 2.4, 0.2, 1.4).name = 'cat_wall_south_curb';

  const pillarItems = [];
  const darkItems = [];
  // 내부 대형 기둥 4개(여유 간격: 좌우 40 m · 앞뒤 21 m)
  for (const p of layout.pillars) {
    pillarItems.push(boxItem(p.x, 0.36, p.z, 3.0, 0.72, 3.0));
    pillarItems.push(boxItem(p.x, 0.95, p.z, 2.6, 0.46, 2.6));
    pillarItems.push(boxItem(p.x, 0.95 + 3.3, p.z, 2.15, 6.6, 2.15));
    pillarItems.push(boxItem(p.x, 7.75, p.z, 2.8, 0.5, 2.8));
    pillarItems.push(boxItem(p.x, 8.15, p.z, 3.1, 0.3, 3.1));
  }
  // 북벽 부벽·서/동벽 부벽(벽 횃불 위치와 일치)
  for (const t of layout.torches) {
    if (t.side === 'n') pillarItems.push(boxItem(t.x, wallH / 2, -(bz - 0.25), 1.5, wallH, 0.9));
    else if (t.side === 'w') pillarItems.push(boxItem(-(bx - 0.25), wallH / 2, t.z, 0.9, wallH, 1.5));
    else pillarItems.push(boxItem((bx - 0.25), wallH / 2, t.z, 0.9, wallH, 1.5));
  }
  // 모서리 부벽
  for (const cx of [-bx + 0.45, bx - 0.45]) {
    for (const cz of [-bz + 0.45, bz - 0.45]) pillarItems.push(boxItem(cx, wallH / 2, cz, 1.8, wallH, 1.8));
  }

  /* ── 철창 감옥 세그먼트 5베이 ── */
  const barItems = [];
  const crossItems = [];
  const skullItems = [];
  const boneItems = [];
  const chainItems = [];
  const cells = layout.prisonCells;
  const barH = r2(4.5 * sc);
  for (let ci = 0; ci < cells.length; ci += 1) {
    const cell = cells[ci];
    const zf = cell.z; // 철창 평면
    const hw = cell.halfW;
    // 측면 교각(왼쪽 하나 + 마지막 베이 오른쪽 하나)
    pillarItems.push(boxItem(cell.x - hw - 0.44, (wallH - 0.2) / 2, zf - 0.9, 0.9, wallH - 0.2, 2.8));
    if (ci === cells.length - 1) pillarItems.push(boxItem(cell.x + hw + 0.44, (wallH - 0.2) / 2, zf - 0.9, 0.9, wallH - 0.2, 2.8));
    // 상단 아치형 차양 벽
    pillarItems.push(boxItem(cell.x, wallH - 0.55, zf - 0.9, hw * 2 + 1.8, 1.1, 2.8));
    // 어두운 감방 내부
    addMesh(c, W, G.box, M.void, cell.x, (cell.height + 1.2) / 2, zf - 1.9, hw * 2 + 0.5, cell.height + 1.2, 1.6).name = 'cat_cell_void_' + ci;
    // 아치 링(개구부 상단)
    const archR = new THREE.TorusGeometry(hw, 0.34 * sc, 6, 16, Math.PI);
    reg.geo(archR);
    addMesh(c, W, archR, M.pillar, cell.x, barH, zf - 0.55, 1, 1, 1);
    // 수직 철창
    const nBars = Math.max(8, Math.round((hw * 2) / (0.46 * sc)));
    for (let b = 0; b < nBars; b += 1) {
      const bx2 = cell.x - hw + ((b + 0.5) / nBars) * hw * 2;
      barItems.push({ x: bx2, y: barH / 2, z: zf, sx: 0.17, sy: barH, sz: 0.17 });
    }
    // 가로대 2줄 + 자물쇠 판
    crossItems.push({ x: cell.x, y: barH * 0.32, z: zf + 0.05, sx: hw * 2, sy: 0.14, sz: 0.14 });
    crossItems.push({ x: cell.x, y: barH * 0.72, z: zf + 0.05, sx: hw * 2, sy: 0.14, sz: 0.14 });
    crossItems.push({ x: cell.x, y: barH * 0.5, z: zf + 0.14, sx: 0.34, sy: 0.42, sz: 0.1 });
    // 감방 안: 사슬·해골·뼈
    chainItems.push({ x: cell.x - hw * 0.45, y: barH * 0.72, z: zf - 1.0, sx: 0.1, sy: 1.7, sz: 0.1 });
    chainItems.push({ x: cell.x + hw * 0.38, y: barH * 0.66, z: zf - 1.25, sx: 0.1, sy: 2.1, sz: 0.1 });
    for (let k = 0; k < 3; k += 1) {
      const sxk = cell.x + (rnd() - 0.5) * hw * 1.5;
      skullItems.push({ x: sxk, y: 0.2, z: zf - 0.9 - rnd() * 0.8, sx: 0.27, sy: 0.24, sz: 0.27, ry: rnd() * TAU });
    }
    for (let k = 0; k < 4; k += 1) {
      boneItems.push({ x: cell.x + (rnd() - 0.5) * hw * 1.6, y: 0.09, z: zf - 0.8 - rnd() * 1.0, sx: 0.1, sy: 0.3, sz: 0.1, rz: Math.PI / 2, ry: rnd() * TAU, rx: 1.2 });
    }
  }
  addInstanced(c, parts.props, G.cyl8, M.rust, barItems, 'cat_prison_bars');
  addInstanced(c, parts.props, G.box, M.rust, crossItems, 'cat_prison_crossbars');
  addInstanced(c, parts.props, G.cyl8, M.iron, chainItems, 'cat_prison_chains');

  /* ── 오수아리(해골 벽감) 3개 ── */
  for (let ni = 0; ni < layout.ossuaryNiches.length; ni += 1) {
    const n = layout.ossuaryNiches[ni];
    const zw = -(bz - 1.55); // 벽면 앞
    const hw = n.halfW;
    // 어두운 벽감 배경
    addMesh(c, W, G.box, M.void, n.x, n.height / 2, zw - 0.55, hw * 2, n.height + 0.4, 0.6).name = 'cat_niche_void_' + ni;
    // 좌우 벽돌 기둥 + 아치 + 상인방
    pillarItems.push(boxItem(n.x - hw - 0.42, (n.height + 1.4) / 2, zw - 0.15, 0.84, n.height + 1.4, 1.3));
    pillarItems.push(boxItem(n.x + hw + 0.42, (n.height + 1.4) / 2, zw - 0.15, 0.84, n.height + 1.4, 1.3));
    pillarItems.push(boxItem(n.x, n.height + 0.42, zw - 0.15, hw * 2 + 1.7, 0.84, 1.3));
    const archR2 = new THREE.TorusGeometry(hw * 0.96, 0.3 * sc, 6, 16, Math.PI);
    reg.geo(archR2);
    addMesh(c, W, archR2, M.pillar, n.x, n.height - hw * 0.96 - 0.1, zw + 0.05, 1, 1, 1);
    // 선반 4단 + 해골·뼈
    const shelfY = [0.55, 1.7, 2.82, 3.95];
    for (let s = 0; s < shelfY.length; s += 1) {
      const sy = r2(shelfY[s] * sc);
      if (sy > n.height - 0.9) continue;
      darkItems.push({ x: n.x, y: sy, z: zw - 0.35, sx: hw * 2 - 0.1, sy: 0.14, sz: 1.0 });
      const cols = 6;
      for (let k = 0; k < cols; k += 1) {
        if (rnd() < 0.16) continue;
        const skx = n.x - hw + 0.45 + (k / (cols - 1)) * (hw * 2 - 0.9) + (rnd() - 0.5) * 0.12;
        skullItems.push({ x: skx, y: sy + 0.13 + 0.12 * sc, z: zw - 0.22, sx: 0.27 * sc, sy: 0.245 * sc, sz: 0.27 * sc, ry: (rnd() - 0.5) * 0.5 });
        if (k % 2 === 0) boneItems.push({ x: skx + 0.18, y: sy + 0.1, z: zw - 0.3, sx: 0.085, sy: 0.34, sz: 0.085, rz: Math.PI / 2, ry: rnd() * TAU });
      }
    }
  }
  // 벽감 상단 장식 돌출부
  for (const n of layout.ossuaryNiches) pillarItems.push(boxItem(n.x, n.height + 0.95, -(bz - 0.35), n.halfW * 2 + 2.2, 0.4, 1.0));

  /* ── 석관 7기 (+ 제단 단상) ── */
  for (const s of layout.sarcophagi) {
    const L = s.len; const ry = s.rotY;
    let baseY = 0;
    if (s.dais) {
      // 3단 단상
      pillarItems.push(rotBoxItem(s.x, s.z, ry, 0, 0.14, 0, L + 4.8, 0.28, 5.8));
      pillarItems.push(rotBoxItem(s.x, s.z, ry, 0, 0.42, 0, L + 3.7, 0.28, 4.7));
      pillarItems.push(rotBoxItem(s.x, s.z, ry, 0, 0.70, 0, L + 2.7, 0.28, 3.7));
      baseY = 0.84;
    }
    pillarItems.push(rotBoxItem(s.x, s.z, ry, 0, baseY + 0.11, 0, L + 0.42, 0.22, 1.52));
    pillarItems.push(rotBoxItem(s.x, s.z, ry, 0, baseY + 0.68, 0, L, 0.92, 1.18));
    pillarItems.push(rotBoxItem(s.x, s.z, ry, 0, baseY + 1.24, 0, L + 0.16, 0.2, 1.3));
    pillarItems.push(rotBoxItem(s.x, s.z, ry, 0, baseY + 1.39, 0, L + 0.06, 0.1, 0.52));
    darkItems.push(rotBoxItem(s.x, s.z, ry, 0, baseY + 1.46, 0, 0.15, 0.06, 0.5));
    darkItems.push(rotBoxItem(s.x, s.z, ry, 0, baseY + 1.46, 0, 0.5, 0.06, 0.15));
    // 모서리 장식
    for (const sgn of [-1, 1]) {
      pillarItems.push(rotBoxItem(s.x, s.z, ry, sgn * (L / 2 - 0.1), baseY + 1.2, 0, 0.26, 0.5, 1.34));
    }
  }

  /* ── 삼발이 화로 4기 ── */
  const bowlGeo = reg.geo(new THREE.CylinderGeometry(0.66, 0.34, 0.36, 12));
  for (let bi = 0; bi < layout.braziers.length; bi += 1) {
    const b = layout.braziers[bi];
    const y0 = 0.92 * sc;
    for (let k = 0; k < 3; k += 1) {
      const a = (k / 3) * TAU + 0.4;
      addMesh(c, parts.props, G.cyl8, M.iron, b.x + Math.cos(a) * 0.22 * sc, y0 * 0.55, b.z + Math.sin(a) * 0.22 * sc, 0.09 * sc, y0 * 1.18, 0.09 * sc, Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3);
    }
    addMesh(c, parts.props, bowlGeo, M.iron, b.x, y0 + 0.12, b.z, sc, sc, sc).name = 'cat_brazier_bowl_' + bi;
    addMesh(c, parts.props, G.sphereLow, M.coal, b.x, y0 + 0.27 * sc, b.z, 0.5 * sc, 0.17 * sc, 0.5 * sc).name = 'cat_brazier_coals_' + bi;
    const f1 = addSprite(c, parts.fx, M.flameWarm, b.x, y0 + 0.66 * sc, b.z, 1.9 * sc);
    const f2 = addSprite(c, parts.fx, M.flameWarm, b.x + 0.08, y0 + 0.95 * sc, b.z, 1.3 * sc);
    flameSprites.push({ sprite: f1, base: 1.9 * sc, seed: rnd() * 10 });
    flameSprites.push({ sprite: f2, base: 1.3 * sc, seed: rnd() * 10 });
    addSprite(c, parts.fx, M.glowWarm, b.x, y0 + 0.55 * sc, b.z, 4.8 * sc);
    if (b.light && brazierLightCount < q.brazierLights) {
      brazierLightCount += 1;
      const li = new THREE.PointLight(hexToInt(preset.braziers.color), preset.braziers.intensity, preset.braziers.distance, preset.braziers.decay);
      li.position.set(b.x, y0 + 1.05 * sc, b.z);
      li.name = 'cat_brazier_light_' + bi;
      parts.lights.add(li);
      flickers.push({ light: li, base: preset.braziers.intensity, hz: preset.braziers.flickerHz, amp: preset.braziers.flickerAmp, seed: rnd() * 12 });
    }
  }

  /* ── 벽 횃불 13기 (이 중 flameLights 만 실제 PointLight) ── */
  for (let ti = 0; ti < layout.torches.length; ti += 1) {
    const t = layout.torches[ti];
    const ty = 3.75 * sc;
    let fx = t.x; let fz = t.z; let px = t.x; let pz = t.z;
    if (t.side === 'n') { fz = t.z + 0.48; pz = t.z - 0.1; }
    else if (t.side === 'w') { fx = t.x + 0.48; px = t.x - 0.1; }
    else { fx = t.x - 0.48; px = t.x + 0.1; }
    // 철제 브래킷 + 횃대
    addMesh(c, parts.props, G.box, M.iron, px, ty - 0.42 * sc, pz, t.side === 'n' ? 0.2 : 0.5, 0.2, t.side === 'n' ? 0.5 : 0.2);
    addMesh(c, parts.props, G.cyl8, M.iron, fx, ty - 0.2 * sc, fz, 0.13 * sc, 0.42 * sc, 0.13 * sc, 0.35, 0, 0.2);
    const fl = addSprite(c, parts.fx, M.flameWarm, fx, ty + 0.3 * sc, fz, 1.55 * sc);
    flameSprites.push({ sprite: fl, base: 1.55 * sc, seed: rnd() * 10 });
    addSprite(c, parts.fx, M.glowWarm, fx, ty + 0.22 * sc, fz, 3.6 * sc);
    if (t.light && torchLightCount < q.flameLights) {
      torchLightCount += 1;
      const li = new THREE.PointLight(hexToInt(preset.torches.color), preset.torches.intensity, preset.torches.distance, preset.torches.decay);
      li.position.set(fx + (t.side === 'w' ? 0.6 : (t.side === 'e' ? -0.6 : 0)), ty + 0.3 * sc, fz + (t.side === 'n' ? 0.6 : 0));
      li.name = 'cat_torch_light_' + ti;
      parts.lights.add(li);
      flickers.push({ light: li, base: preset.torches.intensity, hz: preset.torches.flickerHz, amp: preset.torches.flickerAmp, seed: rnd() * 12 });
    }
  }

  /* ── 상단 차가운 청록빛 광주(라이트 샤프트 2개) ── */
  for (let si = 0; si < layout.coolShafts.length; si += 1) {
    const s = layout.coolShafts[si];
    const h = s.height;
    const shaftGeo = reg.geo(new THREE.CylinderGeometry(s.radius * 0.42, s.radius, h, 16, 1, true));
    const sm = addMesh(c, parts.fx, shaftGeo, M.shaft, s.x, h / 2, s.z);
    sm.name = 'cat_cool_shaft_' + si;
    // 천장 광원 구멍(발광 디스크)
    addSprite(c, parts.fx, M.glowCool, s.x, h - 0.4, s.z, s.radius * 2.6);
    addSprite(c, parts.fx, M.glowCool, s.x, 0.4, s.z, s.radius * 3.4);
    const li = new THREE.PointLight(hexToInt(preset.coolShafts.color), preset.coolShafts.intensity, preset.coolShafts.distance, preset.coolShafts.decay);
    li.position.set(s.x, h - 1.6, s.z);
    li.name = 'cat_cool_light_' + si;
    parts.lights.add(li);
  }

  /* ── 부서진 석조 아치(앞쪽 왼편) ── */
  {
    const ba = layout.brokenArch;
    const g = new THREE.Group(); g.name = 'cat_broken_arch';
    g.position.set(ba.x, 0, ba.z); g.rotation.set(0, ba.rotY, 0);
    parts.props.add(g);
    const span = ba.span; // 4.4
    const half = span / 2;
    addMesh(c, g, G.box, M.pillar, -half, ba.height / 2, 0, 1.1, ba.height, 1.1);
    addMesh(c, g, G.box, M.pillar, half, ba.height * 0.42, 0, 1.1, ba.height * 0.84, 1.1);
    addMesh(c, g, G.box, M.pillar, -half, 0.3, 0, 1.5, 0.6, 1.5);
    addMesh(c, g, G.box, M.pillar, half, 0.3, 0, 1.5, 0.6, 1.5);
    const archGeo2 = reg.geo(new THREE.TorusGeometry(half, 0.42 * sc, 6, 18, Math.PI * 0.72));
    addMesh(c, g, archGeo2, M.pillar, 0, ba.height * 0.84, 0, 1, 1, 1);
    addMesh(c, g, G.box, M.pillar, half * 0.62, ba.height + 1.45 * sc, 0, 0.9, 0.8, 1.0, 0, 0, -0.5);
  }

  /* ── 부러진 기둥 3 · 쓰러진 기둥 몸통 3 ── */
  for (let ki = 0; ki < layout.brokenColumns.length; ki += 1) {
    const col = layout.brokenColumns[ki];
    pillarItems.push(boxItem(col.x, 0.25, col.z, col.r * 2.6, 0.5, col.r * 2.6));
    const shaftGeo = reg.geo(new THREE.CylinderGeometry(col.r * 0.92, col.r * 1.04, col.height, 14));
    addMesh(c, parts.props, shaftGeo, M.pillar, col.x, 0.5 + col.height / 2, col.z).name = 'cat_broken_column_' + ki;
    for (let k = 0; k < 3; k += 1) {
      const a = rnd() * TAU;
      addMesh(c, parts.props, G.rock, M.wall, col.x + Math.cos(a) * col.r * 0.5, 0.5 + col.height + 0.08, col.z + Math.sin(a) * col.r * 0.5, 0.34 * sc, 0.2 * sc, 0.34 * sc, rnd() * 2, rnd() * 3, rnd() * 2);
    }
  }
  for (let di = 0; di < layout.fallenDrums.length; di += 1) {
    const d = layout.fallenDrums[di];
    const drumGeo = reg.geo(new THREE.CylinderGeometry(d.r, d.r, d.len, 14));
    addMesh(c, parts.props, drumGeo, M.pillar, d.x, d.r * 0.88, d.z, 1, 1, 1, 0, d.rotY, Math.PI / 2).name = 'cat_fallen_drum_' + di;
  }

  /* ── 잔해 더미(인스턴싱) ── */
  const rockItems = [];
  for (let ri = 0; ri < layout.rubble.length; ri += 1) {
    const rb = layout.rubble[ri];
    const n = Math.max(3, Math.round(rb.n * q.rubbleScale));
    for (let k = 0; k < n; k += 1) {
      const a = rnd() * TAU; const rr = Math.sqrt(rnd()) * rb.r;
      const s = (0.16 + rnd() * 0.42) * sc;
      rockItems.push({ x: rb.x + Math.cos(a) * rr, y: s * 0.5, z: rb.z + Math.sin(a) * rr, sx: s, sy: s * (0.55 + rnd() * 0.5), sz: s * (0.7 + rnd() * 0.5), rx: rnd() * 3, ry: rnd() * 3, rz: rnd() * 3 });
    }
  }

  /* ── 인스턴스 배치 생성 ── */
  addInstanced(c, parts.props, G.sphereLow, M.bone, skullItems, 'cat_skulls');
  addInstanced(c, parts.props, G.cyl8, M.bone, boneItems, 'cat_bones');
  addInstanced(c, parts.walls, G.box, M.pillar, pillarItems, 'cat_stone_blocks');
  addInstanced(c, parts.props, G.box, M.dark, darkItems, 'cat_dark_trims');
  addInstanced(c, parts.props, G.rock, M.wall, rockItems, 'cat_rubble');

  /* ── 전역 조명(프리셋) ── */
  parts.lights.add(makeGlobalLights(c, preset));

  /* ── handle 구성 ── */
  const disposer = makeDisposer(group, reg);
  const stats = computeStats(THREE, group, reg);
  const handle = {
    kind: 'catacomb', quality: o.quality, seed, moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    group, parts, textures: tex, materials: M,
    lights: { flickers, torchLightCount, brazierLightCount, coolLightCount: layout.coolShafts.length },
    lightPreset: preset, fog: preset.fog, background: preset.background, exposure: preset.exposure,
    layout, bounds: layout.bounds, obstacles: layout.obstacles, cameraHint: layout.cameraHint,
    pacing: getPacingForFloor(1, o.bounds.x === CATACOMB_DEFAULT_BOUNDS.x && o.bounds.z === CATACOMB_DEFAULT_BOUNDS.z ? undefined : { bounds: o.bounds }),
    stats,
    update(t /* , dt */) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return;
      for (let i = 0; i < flickers.length; i += 1) {
        const f = flickers[i];
        const k = 1 + f.amp * (Math.sin(t * f.hz + f.seed) * 0.6 + Math.sin(t * f.hz * 2.7 + f.seed * 1.7) * 0.4);
        f.light.intensity = f.base * k;
      }
      for (let i = 0; i < flameSprites.length; i += 1) {
        const s = flameSprites[i];
        const k = 0.93 + 0.07 * Math.sin(t * 9.3 + s.seed) + 0.04 * Math.sin(t * 17.1 + s.seed * 2.3);
        s.sprite.scale.set(s.base * k, s.base * k, 1);
      }
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   2) 보스 성소(3층) 빌더 — 확정 시안 downloads/dungeon-boss-sanctum-realistic.png
   ════════════════════════════════════════════════════════════════════════ */
const CRACK_VERTEX = [
  'varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n');
const CRACK_FRAGMENT = [
  'uniform float uTime;',
  'uniform vec3 uCore;',
  'uniform vec3 uEdge;',
  'uniform float uIntensity;',
  'varying vec2 vUv;',
  'float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = h21(i), b = h21(i + vec2(1.0, 0.0)), c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
  'float fbm2(vec2 p){ return vnoise(p) * 0.62 + vnoise(p * 2.13 + 7.1) * 0.38; }',
  'void main(){',
  '  float across = abs(vUv.y - 0.5) * 2.0;',
  '  float flow = fbm2(vec2(vUv.x * 13.0 - uTime * 0.32, 3.7 + uTime * 0.07));',
  '  float wide = 0.2 + 0.22 * fbm2(vec2(vUv.x * 6.0 - uTime * 0.18, 11.3));',
  '  float edgeNoise = (flow - 0.5) * 0.34;',
  '  float core = 1.0 - smoothstep(wide * 0.25, wide, across + edgeNoise);',
  '  float mid = 1.0 - smoothstep(wide, wide * 3.2, across + edgeNoise * 0.6);',
  '  float pulse = 0.78 + 0.22 * sin(uTime * 2.2 + vUv.x * 21.0 + flow * 4.0);',
  '  float taper = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));',
  '  vec3 col = mix(uEdge, uCore, clamp(core, 0.0, 1.0));',
  '  float a = clamp(core * 0.8 + mid * 0.55, 0.0, 1.0) * pulse * taper;',
  '  gl_FragColor = vec4(col * uIntensity * (0.45 + core * 0.9), a);',
  '}',
].join('\n');

function buildCrackRibbon(c, pts, halfWidths, yAt) {
  const THREE = c.THREE;
  const n = pts.length;
  const pos = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  const idx = [];
  for (let i = 0; i < n; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x; let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    const nx = -tz; const nz = tx;
    const w = halfWidths[i];
    const lx = pts[i].x + nx * w; const lz = pts[i].z + nz * w;
    const rx2 = pts[i].x - nx * w; const rz2 = pts[i].z - nz * w;
    pos[i * 6] = lx; pos[i * 6 + 1] = yAt(lx, lz); pos[i * 6 + 2] = lz;
    pos[i * 6 + 3] = rx2; pos[i * 6 + 4] = yAt(rx2, rz2); pos[i * 6 + 5] = rz2;
    uv[i * 4] = i / (n - 1); uv[i * 4 + 1] = 0;
    uv[i * 4 + 2] = i / (n - 1); uv[i * 4 + 3] = 1;
    if (i < n - 1) {
      const a = i * 2; const b = i * 2 + 1; const c2 = i * 2 + 2; const d = i * 2 + 3;
      idx.push(a, b, c2, c2, b, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  c.reg.geo(g);
  return g;
}

function buildStatueHead(c, M, G, scale) {
  const T = c.THREE;
  const g = new T.Group(); g.name = 'v45_statue_head';
  const s = scale;
  const put = (geo, mat, x, y, z, sx, sy, sz, rx, ry, rz) => addMesh(c, g, geo, mat, x * s, y * s, z * s, sx * s, sy * s, sz * s, rx || 0, ry || 0, rz || 0);
  put(G.sphere, M.statue, 0, 2.25, 0, 1.78, 1.98, 1.88);          // 두개골
  put(G.box, M.statue, 0, 2.56, 1.34, 2.45, 0.42, 0.8);             // 이마·미간
  put(G.box, M.statue, 0, 2.06, 1.74, 0.52, 1.28, 0.6, -0.18);      // 콧대
  put(G.box, M.statue, 0, 1.52, 1.94, 0.74, 0.4, 0.55);             // 콧방울
  put(G.sphereLow, M.void, -0.66, 2.2, 1.55, 0.46, 0.3, 0.3);       // 안와 좌
  put(G.sphereLow, M.void, 0.66, 2.2, 1.55, 0.46, 0.3, 0.3);        // 안와 우
  put(G.box, M.statue, -0.96, 1.74, 1.36, 0.62, 0.62, 0.66);        // 광대 좌
  put(G.box, M.statue, 0.96, 1.74, 1.36, 0.62, 0.62, 0.66);         // 광대 우
  put(G.box, M.statue, 0, 1.2, 1.63, 1.22, 0.36, 0.62);             // 윗입술
  put(G.box, M.void, 0, 1.04, 1.9, 0.74, 0.12, 0.12);               // 입술 틈
  put(G.box, M.statue, 0, 0.78, 1.53, 1.0, 0.44, 0.62);             // 턱
  put(G.box, M.statue, -0.96, 1.14, 0.96, 0.5, 0.8, 0.9);           // 좌 턱각
  put(G.box, M.statue, 0.96, 1.14, 0.96, 0.5, 0.8, 0.9);            // 우 턱각
  put(G.box, M.statue, -1.74, 2.0, 0.1, 0.28, 0.8, 0.62);           // 귀 좌
  put(G.box, M.statue, 1.74, 2.0, 0.1, 0.28, 0.8, 0.62);            // 귀 우
  put(G.box, M.statue, 0, 0.0, -0.36, 1.9, 0.9, 1.8);               // 부러진 목
  put(G.rock, M.statue, -0.7, 0.48, -0.5, 0.7, 0.5, 0.7, 0.4, 0.8, 0.2);
  put(G.rock, M.statue, 0.6, 0.42, -0.62, 0.6, 0.45, 0.6, 1.1, 0.2, 0.7);
  return g;
}

function buildGiantHand(c, M, G, scale) {
  const T = c.THREE;
  const g = new T.Group(); g.name = 'v45_giant_hand';
  const s = scale;
  const put = (geo, mat, x, y, z, sx, sy, sz, rx, ry, rz) => addMesh(c, g, geo, mat, x * s, y * s, z * s, sx * s, sy * s, sz * s, rx || 0, ry || 0, rz || 0);
  put(G.box, M.statue, 0, 0.42, 0, 2.7, 0.74, 2.3);                 // 손바닥
  put(G.sphereLow, M.statue, 0, 0.6, 0.95, 1.4, 0.46, 0.62);         // 손등 너클 능선
  put(G.sphereLow, M.statue, 0, 0.56, -0.3, 1.3, 0.5, 1.05);         // 손등 부풀림
  const fx = [-0.98, -0.33, 0.33, 0.98];
  const flen = [2.15, 2.45, 2.35, 1.95];
  for (let i = 0; i < 4; i += 1) {
    const L = flen[i];
    put(G.cyl, M.statue, fx[i], 0.36, 1.12 + L / 2, 0.66, L, 0.66, Math.PI / 2 + 0.12, 0, 0);
    put(G.sphereLow, M.statue, fx[i], 0.3, 1.12 + L, 0.34, 0.32, 0.4);
  }
  put(G.cyl, M.statue, 1.48, 0.34, 0.42, 0.74, 1.95, 0.74, Math.PI / 2, 0.95, 0); // 엄지
  put(G.sphereLow, M.statue, 2.02, 0.32, 1.18, 0.38, 0.34, 0.44);
  put(G.cyl, M.statue, 0, 0.42, -1.65, 2.0, 1.3, 2.0, Math.PI / 2, 0, 0);          // 부러진 손목
  put(G.rock, M.statue, -0.55, 0.45, -2.25, 0.62, 0.5, 0.55, 0.4, 0.3, 0.2);
  put(G.rock, M.statue, 0.6, 0.4, -2.2, 0.55, 0.42, 0.5, 0.8, 0.6, 0.1);
  return g;
}

export function buildBossSanctumProps(THREE, opts) {
  assertThree(THREE);
  const o = normalizeOptions('sanctum', opts, SANCTUM_DEFAULT_BOUNDS);
  const doc = resolveDocument(o);
  const layout = getBossSanctumLayout({ bounds: o.bounds });
  const q = QUALITY_TIERS[o.quality];
  const preset = LIGHT_PRESETS.sanctum;
  const size = q.textureSize;
  const bx = layout.bounds.x; const bz = layout.bounds.z;
  const sx = bx / 36; const sz = bz / 30; const sc = (sx + sz) / 2;
  const seed = o.seed;
  const reg = createRegistry();
  const rnd = mulberry32((seed ^ 0x5a4c70) >>> 0);
  const c = { THREE, reg, doc, rnd, seed, q, preset };
  const G = createSharedGeo(c);
  c.G = G;

  const group = new THREE.Group(); group.name = 'dungeon_realistic_v45_sanctum';
  const parts = {
    floor: new THREE.Group(), walls: new THREE.Group(), props: new THREE.Group(),
    lights: new THREE.Group(), fx: new THREE.Group(),
  };
  for (const k of Object.keys(parts)) { parts[k].name = 'v45_sanctum_' + k; group.add(parts[k]); }

  /* ── 텍스처 ── */
  const obs = paintObsidianFloor(doc, size, (seed + 11) >>> 0);
  const wallPair = paintAshlarPair(doc, size, (seed + 13) >>> 0, ASHLAR_SANCTUM);
  const runeCanvas = paintRuneCircle(doc, size, (seed + 15) >>> 0);
  const flutesCanvas = paintFlutes(doc, Math.min(size, 512), (seed + 17) >>> 0);
  const rustCanvas = paintRust(doc, Math.min(size, 512), (seed + 19) >>> 0);
  const flameRedCanvas = paintFlame(doc, 256, { core: 'rgba(255,246,228,1)', hot: 'rgba(255,238,210,0.95)', mid: 'rgba(255,104,38,0.95)', outer: 'rgba(214,40,12,0.74)', tip: 'rgba(90,8,0,0)' });
  const glowRedCanvas = paintGlow(doc, 128, [255, 84, 36]);
  const emberCanvas = paintGlow(doc, 64, [255, 190, 110], [[0, 1], [0.3, 0.85], [0.65, 0.3], [1, 0]]);
  const mistCanvas = paintMist(doc, 256, (seed + 23) >>> 0);

  const floorTRX = r2((bx * 2) / 12); const floorTRY = r2((bz * 2) / 12);
  const tex = {
    floorAlbedo: makeTexture(reg, THREE, obs.albedo, { repeatX: floorTRX, repeatY: floorTRY, anisotropy: q.anisotropy, name: 'snc_floor_albedo' }),
    floorBump: makeTexture(reg, THREE, obs.bump, { repeatX: floorTRX, repeatY: floorTRY, srgb: false, anisotropy: q.anisotropy, name: 'snc_floor_bump' }),
    floorRough: makeTexture(reg, THREE, obs.rough, { repeatX: floorTRX, repeatY: floorTRY, srgb: false, anisotropy: q.anisotropy, name: 'snc_floor_rough' }),
    wallAlbedo: makeTexture(reg, THREE, wallPair.albedo, { repeatX: 8, repeatY: 2.2, anisotropy: q.anisotropy, name: 'snc_wall_albedo' }),
    wallBump: makeTexture(reg, THREE, wallPair.bump, { repeatX: 8, repeatY: 2.2, srgb: false, anisotropy: q.anisotropy, name: 'snc_wall_bump' }),
    pillarAlbedo: makeTexture(reg, THREE, wallPair.albedo, { repeatX: 1.2, repeatY: 3.0, anisotropy: q.anisotropy, name: 'snc_pillar_albedo' }),
    pillarBump: makeTexture(reg, THREE, wallPair.bump, { repeatX: 1.2, repeatY: 3.0, srgb: false, anisotropy: q.anisotropy, name: 'snc_pillar_bump' }),
    rune: makeTexture(reg, THREE, runeCanvas, { clamp: true, anisotropy: q.anisotropy, name: 'snc_rune_circle' }),
    flutes: makeTexture(reg, THREE, flutesCanvas, { name: 'snc_column_flutes' }),
    rust: makeTexture(reg, THREE, rustCanvas, { name: 'snc_rust' }),
    flameRed: makeTexture(reg, THREE, flameRedCanvas, { clamp: true, name: 'snc_flame_red' }),
    glowRed: makeTexture(reg, THREE, glowRedCanvas, { clamp: true, name: 'snc_glow_red' }),
    ember: makeTexture(reg, THREE, emberCanvas, { clamp: true, name: 'snc_ember' }),
    mist: makeTexture(reg, THREE, mistCanvas, { clamp: true, name: 'snc_mist' }),
  };

  const crackUniforms = {
    uTime: { value: 0 },
    uCore: { value: new THREE.Vector3(preset.crackCore[0], preset.crackCore[1], preset.crackCore[2]) },
    uEdge: { value: new THREE.Vector3(preset.crackEdge[0], preset.crackEdge[1], preset.crackEdge[2]) },
    uIntensity: { value: preset.crackIntensity },
  };

  const M = {
    floor: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_floor', map: tex.floorAlbedo, bumpMap: tex.floorBump, bumpScale: 0.16, roughnessMap: tex.floorRough, roughness: 1.0, metalness: 0.16, color: 0xffffff, emissive: 0x0c0405, emissiveIntensity: 0.3 })),
    dais: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_dais', map: tex.floorAlbedo, bumpMap: tex.floorBump, bumpScale: 0.1, roughnessMap: tex.floorRough, roughness: 1.0, metalness: 0.22, color: 0xf2e6e6, emissive: 0x120505, emissiveIntensity: 0.35 })),
    wall: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_wall', map: tex.wallAlbedo, bumpMap: tex.wallBump, bumpScale: 0.32, roughness: 0.93, metalness: 0.04 })),
    pillar: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_pillar', map: tex.pillarAlbedo, bumpMap: tex.pillarBump, bumpScale: 0.3, roughness: 0.9, metalness: 0.05, color: 0xd9cfcf })),
    column: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_column', map: tex.flutes, roughness: 0.8, metalness: 0.08, color: 0xcfc5bf })),
    statue: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_statue', color: 0xb3aa9e, roughness: 0.8, metalness: 0.04 })),
    dark: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_dark', color: 0x171114, roughness: 0.96, metalness: 0.03 })),
    void: reg.mat(new THREE.MeshBasicMaterial({ name: 'snc_void', color: 0x030204 })),
    rust: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_rust', map: tex.rust, color: 0xb9a39a, metalness: 0.52, roughness: 0.58 })),
    iron: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_iron', color: 0x2c2426, metalness: 0.62, roughness: 0.5 })),
    coal: reg.mat(new THREE.MeshStandardMaterial({ name: 'snc_coal', color: 0x240904, emissive: 0xff4a16, emissiveIntensity: 2.6, roughness: 0.75 })),
    rune: reg.mat(new THREE.MeshBasicMaterial({ name: 'snc_rune', map: tex.rune, transparent: true, opacity: preset.runeOpacity, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffffff })),
    runeHalo: reg.mat(new THREE.MeshBasicMaterial({ name: 'snc_rune_halo', map: tex.glowRed, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xff3a1c })),
    crack: reg.mat(new THREE.ShaderMaterial({ name: 'snc_lava_crack_shader', uniforms: crackUniforms, vertexShader: CRACK_VERTEX, fragmentShader: CRACK_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })),
    flameRed: reg.mat(new THREE.SpriteMaterial({ name: 'snc_flame_sprite', map: tex.flameRed, color: 0xff8a4a, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false })),
    glowRed: reg.mat(new THREE.SpriteMaterial({ name: 'snc_glow_sprite', map: tex.glowRed, color: 0xff5a22, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })),
    ember: reg.mat(new THREE.PointsMaterial({ name: 'snc_ember_points', map: tex.ember, color: 0xffa050, size: 0.42 * sc, sizeAttenuation: true, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })),
    mist: reg.mat(new THREE.SpriteMaterial({ name: 'snc_mist_sprite', map: tex.mist, color: hexToInt(preset.mistColor), transparent: true, opacity: preset.mistOpacity, blending: THREE.AdditiveBlending, depthWrite: false })),
  };

  const flickers = [];
  const flameSprites = [];
  const sparkSystems = [];
  const mists = [];
  const wallH = r2(9.2 * sc);

  /* ── 바닥(흑요석·대리석 광장) ── */
  const floorGeo = reg.geo(new THREE.PlaneGeometry(bx * 2, bz * 2));
  floorGeo.rotateX(-Math.PI / 2);
  addMesh(c, parts.floor, floorGeo, M.floor, 0, 0, 0).name = 'snc_floor';

  const dais = layout.dais;
  const daisTop = r2(0.32 * sc);
  const step1Geo = reg.geo(new THREE.CylinderGeometry(dais.outerRadius, dais.outerRadius + 0.5, 0.14 * sc, 72));
  addMesh(c, parts.floor, step1Geo, M.dais, 0, 0.07 * sc, 0).name = 'snc_dais_step';
  const step2Geo = reg.geo(new THREE.CylinderGeometry(dais.plazaRadius, dais.plazaRadius, 0.18 * sc, 72));
  addMesh(c, parts.floor, step2Geo, M.dais, 0, 0.23 * sc, 0).name = 'snc_dais_plaza';
  const rimGeo = reg.geo(new THREE.TorusGeometry(dais.plazaRadius - 0.08, 0.2 * sc, 6, 72));
  addMesh(c, parts.floor, rimGeo, M.pillar, 0, daisTop - 0.04 * sc, 0, 1, 1, 1, Math.PI / 2, 0, 0).name = 'snc_dais_rim';
  // 룬 원 아래 붉은 발광 헤일로 + 룬 마법진
  const haloGeo = reg.geo(new THREE.CircleGeometry(dais.runeRadius * 1.14, 64));
  haloGeo.rotateX(-Math.PI / 2);
  addMesh(c, parts.fx, haloGeo, M.runeHalo, 0, daisTop + 0.008, 0).name = 'snc_rune_halo';
  const runeGeo = reg.geo(new THREE.CircleGeometry(dais.runeRadius, 64));
  runeGeo.rotateX(-Math.PI / 2);
  addMesh(c, parts.fx, runeGeo, M.rune, 0, daisTop + 0.016, 0).name = 'snc_rune_circle';
  // 룬 코어 발광
  const runeLight = new THREE.PointLight(hexToInt(preset.rune.color), preset.rune.intensity, preset.rune.distance, preset.rune.decay);
  runeLight.position.set(0, 4.0 * sc, 0);
  runeLight.name = 'snc_rune_light';
  parts.lights.add(runeLight);
  const runeOpacityBase = preset.runeOpacity;

  /* ── 핏빛 용암 균열(셰이더 리본) ── */
  const yAt = (x, z) => {
    const r = Math.hypot(x, z);
    if (r <= layout.dais.plazaRadius) return daisTop + 0.03;
    if (r <= layout.dais.outerRadius + 0.4) return 0.15 * sc;
    return 0.03;
  };
  for (let ci = 0; ci < layout.cracks.length; ci += 1) {
    const cr = layout.cracks[ci];
    const n = cr.segments + 1;
    const pts = [];
    const halfW = [];
    let ang = Math.atan2(cr.dirZ, cr.dirX);
    let x = cr.start.x; let z = cr.start.z;
    pts.push({ x, z });
    for (let i = 1; i < n; i += 1) {
      ang += (rnd() - 0.5) * 0.36 + Math.sin(i * 0.9 + cr.angle * 3) * 0.05;
      const st = 1 / (n - 1);
      x += Math.cos(ang) * cr.length * st; z += Math.sin(ang) * cr.length * st;
      pts.push({ x, z });
    }
    for (let i = 0; i < n; i += 1) halfW.push(cr.halfWidth * (1 - 0.86 * (i / (n - 1))) * (0.82 + 0.36 * rnd()));
    const geo = buildCrackRibbon(c, pts, halfW, yAt);
    const mesh = addMesh(c, parts.fx, geo, M.crack, 0, 0, 0);
    mesh.name = 'snc_lava_crack_' + ci;
  }

  /* ── 벽·외곽 폐허 ── */
  const W = parts.walls;
  addMesh(c, W, G.box, M.wall, 0, wallH / 2, -(bz + 0.6), bx * 2 + 2.4, wallH, 1.2).name = 'snc_wall_north';
  addMesh(c, W, G.box, M.wall, -(bx + 0.6), wallH / 2, 0, 1.2, wallH, bz * 2 + 2.4).name = 'snc_wall_west';
  addMesh(c, W, G.box, M.wall, (bx + 0.6), wallH / 2, 0, 1.2, wallH, bz * 2 + 2.4).name = 'snc_wall_east';
  addMesh(c, W, G.box, M.wall, 0, 0.6, bz + 0.6, bx * 2 + 2.4, 1.2, 1.2).name = 'snc_wall_south_rail';
  addMesh(c, W, G.box, M.dark, 0, 0.1, bz + 0.6, bx * 2 + 2.4, 0.2, 1.4).name = 'snc_wall_south_curb';
  // 벽면 부벽(성소 벽) — 넓은 간격
  const pillarItems = [];
  const darkItems = [];
  for (const px2 of [-27, -9, 9, 27]) pillarItems.push(boxItem(px2 * sx, wallH / 2, -(bz - 0.3), 1.8, wallH, 1.0));
  for (const pz2 of [-18, 0, 18]) { pillarItems.push(boxItem(-(bx - 0.3), wallH / 2, pz2 * sz, 1.0, wallH, 1.8)); pillarItems.push(boxItem((bx - 0.3), wallH / 2, pz2 * sz, 1.0, wallH, 1.8)); }
  for (const cx of [-bx + 0.5, bx - 0.5]) for (const cz of [-bz + 0.5, bz - 0.5]) pillarItems.push(boxItem(cx, wallH / 2, cz, 2.2, wallH, 2.2));

  /* ── 4모서리 거대 화로 ── */
  const bowlGeo = reg.geo(new THREE.CylinderGeometry(1.9, 1.0, 1.15, 18));
  const rimGeo2 = reg.geo(new THREE.TorusGeometry(1.9, 0.18, 8, 22));
  const sparkBase = Math.max(14, Math.round(46 * q.sparkScale));
  for (let bi = 0; bi < layout.braziers.length; bi += 1) {
    const b = layout.braziers[bi];
    const x = b.x; const z = b.z;
    pillarItems.push(boxItem(x, 0.25 * sc, z, 3.8 * sc, 0.5 * sc, 3.8 * sc));
    pillarItems.push(boxItem(x, 0.95 * sc, z, 3.0 * sc, 0.9 * sc, 3.0 * sc));
    pillarItems.push(boxItem(x, 1.57 * sc, z, 3.4 * sc, 0.34 * sc, 3.4 * sc));
    pillarItems.push(boxItem(x, 2.2 * sc, z, 2.0 * sc, 1.0 * sc, 2.0 * sc));
    const topY = 2.7 * sc;
    addMesh(c, parts.props, bowlGeo, M.rust, x, topY + 0.55 * sc, z, sc, sc, sc).name = 'snc_brazier_bowl_' + bi;
    addMesh(c, parts.props, rimGeo2, M.iron, x, topY + 1.12 * sc, z, sc, sc, sc, Math.PI / 2, 0, 0);
    addMesh(c, parts.props, G.sphereLow, M.coal, x, topY + 1.2 * sc, z, 1.66 * sc, 0.44 * sc, 1.66 * sc).name = 'snc_brazier_coals_' + bi;
    // 화염 스프라이트(다층) + 글로우
    const fy = topY + 1.5 * sc;
    const f1 = addSprite(c, parts.fx, M.flameRed, x, fy + 1.0 * sc, z, 3.6 * sc);
    const f2 = addSprite(c, parts.fx, M.flameRed, x - 0.55 * sc, fy + 0.45 * sc, z + 0.2 * sc, 2.5 * sc);
    const f3 = addSprite(c, parts.fx, M.flameRed, x + 0.5 * sc, fy + 0.55 * sc, z - 0.25 * sc, 2.3 * sc);
    const f4 = addSprite(c, parts.fx, M.flameRed, x, fy + 1.85 * sc, z, 1.8 * sc);
    flameSprites.push({ sprite: f1, base: 3.6 * sc, seed: rnd() * 10 });
    flameSprites.push({ sprite: f2, base: 2.5 * sc, seed: rnd() * 10 });
    flameSprites.push({ sprite: f3, base: 2.3 * sc, seed: rnd() * 10 });
    flameSprites.push({ sprite: f4, base: 1.8 * sc, seed: rnd() * 10 });
    addSprite(c, parts.fx, M.glowRed, x, fy + 0.6 * sc, z, 10 * sc);
    // 스파크 파티클
    const pos = new Float32Array(sparkBase * 3);
    const sys = { cx: x, cy: fy + 0.2 * sc, cz: z, count: sparkBase, angle: [], phase: [], speed: [], radius: [], rise: [], swirl: [] };
    for (let i = 0; i < sparkBase; i += 1) {
      sys.angle.push(rnd() * TAU); sys.phase.push(rnd()); sys.speed.push(0.16 + rnd() * 0.24);
      sys.radius.push((0.3 + rnd() * 1.4) * sc); sys.rise.push((2.8 + rnd() * 3.4) * sc); sys.swirl.push((rnd() - 0.5) * 2.4);
      pos[i * 3] = x; pos[i * 3 + 1] = sys.cy; pos[i * 3 + 2] = z;
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    reg.geo(spGeo);
    const pts = new THREE.Points(spGeo, M.ember);
    pts.name = 'snc_brazier_sparks_' + bi;
    pts.frustumCulled = false;
    parts.fx.add(pts);
    sys.attr = spGeo.attributes.position;
    sparkSystems.push(sys);
    // 붉은 화염 포인트 라이트
    const li = new THREE.PointLight(hexToInt(preset.braziers.color), preset.braziers.intensity, preset.braziers.distance, preset.braziers.decay);
    li.position.set(x, fy + 1.4 * sc, z);
    li.name = 'snc_brazier_light_' + bi;
    parts.lights.add(li);
    flickers.push({ light: li, base: preset.braziers.intensity, hz: preset.braziers.flickerHz, amp: preset.braziers.flickerAmp, seed: rnd() * 12 });
  }

  /* ── 원형 대리석 기둥 8기(일부 부러짐) ── */
  for (let ci = 0; ci < layout.columns.length; ci += 1) {
    const col = layout.columns[ci];
    const h = col.broken ? col.brokenH : col.height;
    pillarItems.push(boxItem(col.x, 0.32 * sc, col.z, 3.2 * sc, 0.64 * sc, 3.2 * sc));
    pillarItems.push(boxItem(col.x, 0.86 * sc, col.z, 2.5 * sc, 0.5 * sc, 2.5 * sc));
    const shaftGeo = reg.geo(new THREE.CylinderGeometry(0.92 * sc, 1.02 * sc, h, 18));
    addMesh(c, parts.props, shaftGeo, M.column, col.x, 1.1 * sc + h / 2, col.z).name = 'snc_column_' + ci;
    if (!col.broken) {
      pillarItems.push(boxItem(col.x, 1.1 * sc + h + 0.28 * sc, col.z, 2.6 * sc, 0.56 * sc, 2.6 * sc));
      pillarItems.push(boxItem(col.x, 1.1 * sc + h + 0.68 * sc, col.z, 3.0 * sc, 0.3 * sc, 3.0 * sc));
    } else {
      for (let k = 0; k < 3; k += 1) {
        const a = rnd() * TAU;
        addMesh(c, parts.props, G.rock, M.statue, col.x + Math.cos(a) * 0.6 * sc, 1.1 * sc + h + 0.1 * sc, col.z + Math.sin(a) * 0.6 * sc, 0.6 * sc, 0.36 * sc, 0.6 * sc, rnd() * 2, rnd() * 3, rnd() * 2);
      }
    }
  }

  /* ── 북동쪽 폐허 고딕 아치 ── */
  {
    const ra = layout.ruinedArch;
    const g = new THREE.Group(); g.name = 'snc_ruined_arch';
    g.position.set(ra.x, 0, ra.z); g.rotation.set(0, ra.rotY, 0);
    parts.props.add(g);
    const half = ra.span / 2;
    const h0 = ra.height;
    addMesh(c, g, G.box, M.pillar, -half, h0 / 2, 0, 1.5, h0, 1.5);
    addMesh(c, g, G.box, M.pillar, half, h0 / 2, 0, 1.5, h0, 1.5);
    addMesh(c, g, G.box, M.void, 0, (h0 + half) / 2, -0.55, half * 2, h0 + half, 0.4);
    const archGeo2 = reg.geo(new THREE.TorusGeometry(half, 0.55 * sc, 8, 22, Math.PI));
    addMesh(c, g, archGeo2, M.pillar, 0, h0, 0, 1, 1, 1);
    const traceryGeo = reg.geo(new THREE.TorusGeometry(half * 0.34, 0.18 * sc, 6, 16));
    addMesh(c, g, traceryGeo, M.pillar, 0, h0 + half * 0.52, 0, 1, 1, 1);
    addMesh(c, g, G.box, M.pillar, 0, h0 + half * 0.5, 0, 0.32, half * 1.0, 0.32);
    addMesh(c, g, G.box, M.pillar, -half * 0.55, h0 + half * 0.42, 0, 0.22, half * 0.84, 0.22);
    addMesh(c, g, G.box, M.pillar, half * 0.55, h0 + half * 0.42, 0, 0.22, half * 0.84, 0.22);
    // 부서진 외곽 벽체
    addMesh(c, g, G.box, M.wall, -half - 2.0, h0 * 0.34, -0.2, 2.4, h0 * 0.68, 1.2, 0, 0, 0.05);
    addMesh(c, g, G.box, M.wall, half + 2.2, h0 * 0.24, -0.2, 2.2, h0 * 0.48, 1.2, 0, 0, -0.04);
  }

  /* ── 부서진 고대 석상: 거대 머리 · 거대 손 · 기둥 몸통 ── */
  {
    const sh = layout.statueHead;
    const head = buildStatueHead(c, M, G, sh.scale);
    head.position.set(sh.x, 1.05 * sc, sh.z);
    head.rotation.set(0.12, sh.rotY, 1.16);
    parts.props.add(head);
    const gh = layout.giantHand;
    const hand = buildGiantHand(c, M, G, gh.scale);
    hand.position.set(gh.x, 0.12 * sc, gh.z);
    hand.rotation.set(0.02, gh.rotY, 0.05);
    parts.props.add(hand);
  }
  for (let di = 0; di < layout.fallenDrums.length; di += 1) {
    const d = layout.fallenDrums[di];
    const drumGeo = reg.geo(new THREE.CylinderGeometry(d.r, d.r, d.len, 16));
    addMesh(c, parts.props, drumGeo, M.column, d.x, d.r * 0.9, d.z, 1, 1, 1, 0, d.rotY, Math.PI / 2).name = 'snc_fallen_drum_' + di;
  }

  /* ── 잔해 더미 ── */
  const rockItems = [];
  for (let ri = 0; ri < layout.rubble.length; ri += 1) {
    const rb = layout.rubble[ri];
    const n = Math.max(4, Math.round(rb.n * q.rubbleScale));
    for (let k = 0; k < n; k += 1) {
      const a = rnd() * TAU; const rr = Math.sqrt(rnd()) * rb.r;
      const s = (0.2 + rnd() * 0.55) * sc;
      rockItems.push({ x: rb.x + Math.cos(a) * rr, y: s * 0.45, z: rb.z + Math.sin(a) * rr, sx: s, sy: s * (0.55 + rnd() * 0.5), sz: s * (0.7 + rnd() * 0.5), rx: rnd() * 3, ry: rnd() * 3, rz: rnd() * 3 });
    }
  }

  /* ── 붉은 안개 스프라이트 ── */
  for (let mi = 0; mi < q.mistCount; mi += 1) {
    const a = rnd() * TAU; const rr = (15.5 + rnd() * 9.5) * sc;
    const mx = Math.cos(a) * rr * sx; const mz = Math.sin(a) * rr * sz;
    const s = (7.5 + rnd() * 5.5) * sc;
    const sp = addSprite(c, parts.fx, M.mist, mx, 0.7 + rnd() * 0.6, mz, s, s * 0.45);
    sp.name = 'snc_mist_' + mi;
    mists.push({ sprite: sp, bx: mx, bz: mz, seed: rnd() * 10 });
  }

  /* ── 인스턴스 배치 ── */
  addInstanced(c, parts.props, G.box, M.pillar, pillarItems, 'snc_stone_blocks');
  addInstanced(c, parts.props, G.box, M.dark, darkItems, 'snc_dark_trims');
  addInstanced(c, parts.props, G.rock, M.wall, rockItems, 'snc_rubble');

  /* ── 전역 조명(프리셋) ── */
  parts.lights.add(makeGlobalLights(c, preset));

  const disposer = makeDisposer(group, reg);
  const stats = computeStats(THREE, group, reg);
  const handle = {
    kind: 'sanctum', quality: o.quality, seed, moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    group, parts, textures: tex, materials: M,
    lights: { flickers, flameSprites, sparkSystems, mists, runeLight, brazierLightCount: layout.braziers.length, runeLightCount: 1 },
    lightPreset: preset, fog: preset.fog, background: preset.background, exposure: preset.exposure,
    layout, bounds: layout.bounds, obstacles: layout.obstacles, cameraHint: layout.cameraHint,
    pacing: getPacingForFloor(3, o.bounds.x === SANCTUM_DEFAULT_BOUNDS.x && o.bounds.z === SANCTUM_DEFAULT_BOUNDS.z ? undefined : { bounds: o.bounds }),
    stats,
    update(t /* , dt */) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return;
      for (let i = 0; i < flickers.length; i += 1) {
        const f = flickers[i];
        const k = 1 + f.amp * (Math.sin(t * f.hz + f.seed) * 0.6 + Math.sin(t * f.hz * 2.7 + f.seed * 1.7) * 0.4);
        f.light.intensity = f.base * k;
      }
      for (let i = 0; i < flameSprites.length; i += 1) {
        const s = flameSprites[i];
        const k = 0.92 + 0.08 * Math.sin(t * 9.1 + s.seed) + 0.05 * Math.sin(t * 16.3 + s.seed * 2.1);
        s.sprite.scale.set(s.base * k, s.base * k, 1);
      }
      const pulse = 0.84 + 0.16 * Math.sin(t * preset.rune.pulseHz + 0.6);
      M.rune.opacity = clamp(runeOpacityBase * pulse, 0, 1);
      runeLight.intensity = preset.rune.intensity * pulse;
      M.crack.uniforms.uTime.value = t;
      for (let si = 0; si < sparkSystems.length; si += 1) {
        const sys = sparkSystems[si];
        const arr = sys.attr.array;
        for (let i = 0; i < sys.count; i += 1) {
          const life = (((t * sys.speed[i] + sys.phase[i]) % 1) + 1) % 1;
          const ang = sys.angle[i] + life * sys.swirl[i];
          const rad = sys.radius[i] * (0.2 + life * 0.9);
          arr[i * 3] = sys.cx + Math.cos(ang) * rad;
          arr[i * 3 + 1] = sys.cy + life * sys.rise[i];
          arr[i * 3 + 2] = sys.cz + Math.sin(ang) * rad;
        }
        sys.attr.needsUpdate = true;
      }
      for (let mi = 0; mi < mists.length; mi += 1) {
        const m = mists[mi];
        m.sprite.position.x = m.bx + Math.sin(t * 0.11 + m.seed) * 1.6;
        m.sprite.position.z = m.bz + Math.cos(t * 0.09 + m.seed * 1.3) * 1.2;
      }
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

export default {
  MODULE_ID, MODULE_VERSION, CATACOMB_DEFAULT_BOUNDS, SANCTUM_DEFAULT_BOUNDS, LIGHT_PRESETS,
  DUNGEON_PACING_V45, getCatacombLayout, getBossSanctumLayout, getPacingForFloor, validatePacing,
  buildCatacombProps, buildBossSanctumProps,
};

