// act1_chief_house_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 「촌장집 — 실내」 다크엔진 3D 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 기준(2026-12-25): "촌장은 다른곳에서 만나야겠네" · "촌장집" · "건물안으로 들어가서 촌장만나" ·
//   "다크엔진 좋네" · "1막 완성해" → 광장 모닥불(여신 쵸코 성소)과 촌장을 분리하고,
//   촌장이 아버지의 옛 편지와 주퀘스트 「고향의 아침」을 건네는 따뜻한 촌장의 서재(실내) 모듈.
//
// · 시각 기준 = PR #757 (act1_cabin_interior_darkengine.js, 아버지의 오두막 실내) 과 동일한 SSS 퀄리티:
//   절차 DataTexture PBR(알베도+노멀+거칠기) · 베벨/라운드 지오메트리 · 재질별 배치 병합 ·
//   viewer-vfx.html 의 3겹 노이즈 GLSL 화염 셰이더 그대로 재사용(EffectComposer / UnrealBloomPass / HalfFloat 미사용).
//
// · 사용법(미리보기: medieval-guild/chief-house-preview.html):
//     import { createDarkEngineChiefHouse, CAMERA_PRESETS } from './src/act1/act1_chief_house_darkengine.js';
//     const chief = createDarkEngineChiefHouse(THREE, { quality: 'high' });   // 또는 (opts) 만 — 내부 THREE 사용
//     scene.add(chief.group);
//     chief.update(dt);                         // 화염 uTime · 화광 깜빡임 · 불티 · 연기 · 먼지 · 편지 금빛 잔광
//     chief.setLetterHighlight(0..1);           // 아버지의 편지 금빛 강조(0 = 은은한 잔광, 1 = 또렷한 빛)
//     chief.cullForCamera(camera.position);     // 카메라가 벽 밖으로 나가면 가까운 벽·천장을 숨김(컷어웨이)
//     chief.anchors → { spawn, chief, desk, door, hearth, letter } · chief.colliders(원형 충돌체 배열) · chief.bounds
//     chief.dispose();                          // 지오메트리·재질·텍스처 전부 해제
//
// · 좌표계: 1유닛 = 1m · y=0 바닥 · +X 동(문) · +Z 남(스폰) · -Z 북(벽난로·서재 책상·책장) · -X 서(높은 창)
//     방 8.0 × 6.8m (벽 중심 x ±4.0 · z ±3.4 · 천장 3.32m)
//     서재 책상 (0.85, -1.75) · 촌장 닻 (0.62, -2.60 · +Z 남쪽 응대) · 벽난로 (-2.55, 북벽) · 창문 (서벽 z -0.55..1.15) · 문 (동벽 z 0.95..2.08)
// · Math.random 금지(시드 mulberry32 고정) · 텍스처 전부 DataTexture 절차 생성(Node 헤드리스에서도 동작).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE_NS from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'act1_chief_house_darkengine';
export const MODULE_VERSION = '1.1.0';
export const DEFAULT_SEED = 0x0c41ef;
export const TAU = Math.PI * 2;

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 방 치수 · 닻 · 카메라 프리셋 · 가구 기준점
   ═══════════════════════════════════════════════════════════════════════════ */
export const ROOM = Object.freeze({
  minX: -4.0, maxX: 4.0, minZ: -3.4, maxZ: 3.4, height: 3.32,
  inner: Object.freeze({ minX: -3.80, maxX: 3.80, minZ: -3.20, maxZ: 3.20 }),
  plinthH: 0.52, sillH: 0.15, topH: 0.22, railY: 2.16, railT: 0.12,
  sillTop: 0.67, ceilBottom: 3.10,
  window: Object.freeze({ z0: -0.55, z1: 1.15, y0: 1.02, y1: 2.62 }),
  door: Object.freeze({ z0: 0.95, z1: 2.08, h: 2.22 }),
  hearth: Object.freeze({ x: -2.55, x0: -3.70, x1: -1.40, front: -2.80, depth: 0.60, openX0: -3.10, openX1: -2.00, openY0: 0.15, openY1: 1.35 }),
  shelf: Object.freeze({ x0: -1.12, x1: 3.32, depth: 0.34, front: -3.06, topY: 2.79, bays: 5 }),
  desk: Object.freeze({ x: 0.85, z: -1.75, w: 2.06, d: 0.96, topY: 0.86 })
});

export const ANCHORS = Object.freeze({
  spawn: Object.freeze({ x: 2.82, y: 0, z: 1.52, yaw: -2.59 }),
  chief: Object.freeze({ x: 0.62, y: 0, z: -2.60, yaw: 0 }),
  desk: Object.freeze({ x: 0.85, y: 0, z: -1.75, topY: 0.86 }),
  door: Object.freeze({ x: 4.0, y: 0, z: 1.515, outsideX: 4.3 }),
  hearth: Object.freeze({ x: -2.55, y: 0.15, z: -2.80 }),
  letter: Object.freeze({ x: 0.66, y: 0.885, z: -1.54 })
});

export const CAMERA_PRESETS = Object.freeze({
  overview: Object.freeze({ id: 'overview', label: '전체 실내', icon: '🏠', theta: 0.40, phi: 0.52, dist: 10.0, fov: 50, target: [-0.25, 0.92, -0.20] }),
  desk: Object.freeze({ id: 'desk', label: '촌장 책상 & 지도', icon: '🗺️', theta: 0.26, phi: 0.34, dist: 3.35, fov: 42, target: [0.86, 0.93, -1.80] }),
  hearth: Object.freeze({ id: 'hearth', label: '벽난로 & 창가', icon: '🔥', theta: 0.74, phi: 0.17, dist: 5.1, fov: 56, target: [-2.75, 1.22, -1.95] })
});
export const PRESET_IDS = Object.freeze(['overview', 'desk', 'hearth']);

/* ═══════════════════════════════════════════════════════════════════════════
   수학 · 시드 PRNG · 절차 노이즈
   ═══════════════════════════════════════════════════════════════════════════ */
export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function ihash2(x, y, seed) {
  let h = Math.imul((x | 0) + 0x9e3779b9, 374761393) ^ Math.imul((y | 0) + 0x85ebca6b, 668265263) ^ Math.imul((seed | 0) + 0x27d4eb2f, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 주기적 값 노이즈 — u,v ∈ [0,1) 에서 px×py 격자 주기로 완벽 타일링 */
function pn(u, v, px, py, seed) {
  const x = u * px, y = v * py;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const wx = ((x0 % px) + px) % px, wy = ((y0 % py) + py) % py;
  const wx1 = (wx + 1) % px, wy1 = (wy + 1) % py;
  const a = ihash2(wx, wy, seed), b = ihash2(wx1, wy, seed);
  const c = ihash2(wx, wy1, seed), d = ihash2(wx1, wy1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function pfbm(u, v, px, py, seed, oct = 3) {
  let s = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * pn(u, v, Math.max(1, px << i), Math.max(1, py << i), seed + i * 101);
    tot += amp; amp *= 0.5;
  }
  return s / tot;
}
function c8(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }

/** 포식성 보로노이 — 셀 경계 거리(edge)로 강돌(riverstone) 모양을 만든다 */
function voronoi(u, v, cells, seed) {
  const x = u * cells, y = v * cells;
  const xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox, cy = yi + oy;
      const wxc = ((cx % cells) + cells) % cells, wyc = ((cy % cells) + cells) % cells;
      const px = cx + 0.5 + (ihash2(wxc, wyc, seed) - 0.5) * 0.86;
      const py = cy + 0.5 + (ihash2(wxc, wyc, seed + 17) - 0.5) * 0.86;
      const d = Math.hypot(x - px, y - py);
      if (d < d1) { d2 = d1; d1 = d; id = wxc + wyc * cells; }
      else if (d < d2) { d2 = d; }
    }
  }
  return { d1, d2, id, edge: d2 - d1 };
}

/* ═══════════════════════════════════════════════════════════════════════════
   절차 PBR 텍스처 팩토리 — 알베도(map) + 노멀(normalMap) + 거칠기(roughnessMap)
   fn(u,v) → { r,g,b, h(0..1 높이), rough(0..1) }
   ═══════════════════════════════════════════════════════════════════════════ */
function createPBRFactory(registry) {
  function register(tex) { registry.push(tex); return tex; }
  function mkDataTex(data, w, h, srgb) {
    const t = new THREE_NS.DataTexture(data, w, h, THREE_NS.RGBAFormat);
    t.wrapS = t.wrapT = THREE_NS.RepeatWrapping;
    t.magFilter = THREE_NS.LinearFilter;
    t.minFilter = THREE_NS.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE_NS.SRGBColorSpace;
    t.needsUpdate = true;
    return register(t);
  }
  /** 정사각/직사각 절차 PBR 세트 생성 (W×H 픽셀) */
  function createPBRWH(W, H, fn, opts = {}) {
    const hgt = new Float32Array(W * H);
    const albedo = new Uint8Array(W * H * 4);
    const rough = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      const v = (y + 0.5) / H;
      for (let x = 0; x < W; x++) {
        const u = (x + 0.5) / W;
        const s = fn(u, v);
        const i = y * W + x;
        hgt[i] = s.h;
        albedo[i * 4] = c8(s.r); albedo[i * 4 + 1] = c8(s.g); albedo[i * 4 + 2] = c8(s.b); albedo[i * 4 + 3] = 255;
        const r8 = Math.round(clamp(s.rough, 0, 1) * 255);
        rough[i * 4] = r8; rough[i * 4 + 1] = r8; rough[i * 4 + 2] = r8; rough[i * 4 + 3] = 255;
      }
    }
    const nrm = new Uint8Array(W * H * 4);
    const strength = opts.strength === undefined ? 2.2 : opts.strength;
    for (let y = 0; y < H; y++) {
      const yd = ((y - 1 + H) % H) * W, yu = ((y + 1) % H) * W, yc = y * W;
      for (let x = 0; x < W; x++) {
        const xl = (x - 1 + W) % W, xr = (x + 1) % W;
        const dx = (hgt[yc + xl] - hgt[yc + xr]) * strength;
        const dy = (hgt[yd + x] - hgt[yu + x]) * strength;
        let nx = dx, ny = dy, nz = 1;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const i = (yc + x) * 4;
        nrm[i] = Math.round((nx * 0.5 + 0.5) * 255);
        nrm[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        nrm[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        nrm[i + 3] = 255;
      }
    }
    return {
      map: mkDataTex(albedo, W, H, true),
      normalMap: mkDataTex(nrm, W, H, false),
      roughnessMap: mkDataTex(rough, W, H, false)
    };
  }
  function createPBR(size, fn, opts = {}) { return createPBRWH(size, size, fn, opts); }
  /** 1채널(알파/그라디언트) DataTexture — 가산 글로우 · 연기 · 유리 발광 */
  function createAlphaTex(w, h, fn, opts = {}) {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const c = fn(u, v);
        const i = (y * w + x) * 4;
        data[i] = c[0] & 255; data[i + 1] = c[1] & 255; data[i + 2] = c[2] & 255; data[i + 3] = c.length > 3 ? (c[3] & 255) : 255;
      }
    }
    const t = new THREE_NS.DataTexture(data, w, h, THREE_NS.RGBAFormat);
    t.wrapS = opts.wrapS || THREE_NS.RepeatWrapping;
    t.wrapT = opts.wrapT || THREE_NS.RepeatWrapping;
    t.magFilter = THREE_NS.LinearFilter;
    t.minFilter = opts.mip === false ? THREE_NS.LinearFilter : THREE_NS.LinearMipmapLinearFilter;
    t.generateMipmaps = opts.mip !== false;
    t.anisotropy = 4;
    if (opts.srgb) t.colorSpace = THREE_NS.SRGBColorSpace;
    t.needsUpdate = true;
    return register(t);
  }
  function setClamp(set) {
    for (const k of ['map', 'normalMap', 'roughnessMap']) {
      if (set[k]) { set[k].wrapS = set[k].wrapT = THREE_NS.ClampToEdgeWrapping; }
    }
    return set;
  }
  return { register, createPBR, createPBRWH, createAlphaTex, setClamp };
}

/* ═══════════════════════════════════════════════════════════════════════════
   아덴 왕국 양피지 지도 (512×352) — 고향 마을 · 아덴 왕성 · 북부 검은 요새 · 나침반 · 표제 두루마리
   v=1 북쪽(위) · u=0 서쪽(왼쪽) · 데이터 첫 행(v≈0)이 남쪽(아래)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildMapSet(f) {
  const W = 512, H = 352, ASP = W / H;
  const FONT = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001']
  };
  const toM = (pts) => pts.map(p => [p[0] * ASP, p[1]]);
  function segD(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    let t = ((px - ax) * dx + (py - ay) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + dx * t, cy = ay + dy * t;
    return [Math.hypot(px - cx, py - cy), t];
  }
  /** 폴리라인까지의 최단 거리 + 호길이(가까운 점의 누적 길이) + 전체 길이 */
  function polyArc(px, py, pts) {
    let best = 9, arc = 0, acc = 0, total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [d, t] = segD(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      if (d < best) { best = d; arc = acc + t * L; }
      acc += L;
    }
    total = acc;
    return [best, arc, total];
  }
  const RIVER = toM([[0.555, 0.985], [0.525, 0.885], [0.495, 0.79], [0.455, 0.70], [0.40, 0.60], [0.335, 0.515], [0.30, 0.47], [0.272, 0.385], [0.252, 0.29], [0.232, 0.19], [0.212, 0.10], [0.185, 0.03]]);
  const ROADS = [
    toM([[0.30, 0.47], [0.37, 0.425], [0.46, 0.37], [0.55, 0.325], [0.64, 0.275], [0.72, 0.238]]),
    toM([[0.30, 0.47], [0.335, 0.55], [0.39, 0.64], [0.46, 0.72], [0.55, 0.795], [0.615, 0.835]]),
    toM([[0.30, 0.47], [0.22, 0.52], [0.14, 0.545], [0.06, 0.56]])
  ];
  const PEAKS = [[0.40, 0.90, 0.040], [0.455, 0.945, 0.046], [0.50, 0.85, 0.036], [0.78, 0.925, 0.046], [0.85, 0.895, 0.042], [0.84, 0.79, 0.038], [0.92, 0.845, 0.042], [0.935, 0.72, 0.038], [0.885, 0.645, 0.032], [0.975, 0.955, 0.040], [0.755, 0.80, 0.032], [0.33, 0.86, 0.030]];
  const FORESTS = [[0.135, 0.73, 0.085], [0.235, 0.64, 0.060], [0.415, 0.44, 0.065], [0.56, 0.60, 0.080], [0.60, 0.42, 0.060], [0.845, 0.44, 0.075], [0.16, 0.30, 0.050], [0.40, 0.79, 0.045]];
  const HOUSES = [[-0.032, -0.016, 1.0], [0.002, -0.024, 1.1], [0.033, -0.012, 0.95], [-0.015, 0.014, 0.9], [0.020, 0.016, 0.85]];
  const SPIKES = [[-0.050, 0.030, 0.013], [-0.026, 0.052, 0.013], [0.0, 0.075, 0.015], [0.027, 0.050, 0.013], [0.051, 0.028, 0.013]];
  function towerShape(dx, dy, cx, hw, yb, yt, gate) {
    const lx = dx - cx;
    if (Math.abs(lx) > hw) return 0;
    if (dy < yb) return 0;
    if (dy <= yt) {
      if (gate && Math.abs(lx) < hw * 0.42 && dy < yb + (yt - yb) * 0.42) return 3;
      return lx > 0 ? 2 : 1;
    }
    if (dy <= yt + 0.013) {
      const f = (((lx + hw) / (hw * 0.5)) % 1 + 1) % 1;
      return f < 0.6 ? (lx > 0 ? 2 : 1) : 0;
    }
    return 0;
  }
  function dashRow(u, v, cu, cv, hw, hh, seed) {
    if (Math.abs(v - cv) > hh) return false;
    if (Math.abs(u - cu) > hw) return false;
    const t = (u - (cu - hw)) / (2 * hw);
    const cell = Math.floor(t * 17);
    return ihash2(cell, seed, 3301) > 0.28 && (t * 17) % 1 < 0.74;
  }

  function sample(u, v) {
    const px = u * ASP, py = v;
    /* ── 양피지 바탕 ── */
    const n1 = pfbm(u, v, 3, 3, 3001, 4);
    const n2 = pfbm(u, v, 9, 9, 3003, 3);
    const fib = pn(u, v, 150, 110, 3005) - 0.5;
    const grain = pn(u, v, 256, 256, 3007) - 0.5;
    let r = lerp(198, 220, n1) + (n2 - 0.5) * 16 + fib * 14 + grain * 8;
    let g = lerp(174, 198, n1) + (n2 - 0.5) * 15 + fib * 12 + grain * 7;
    let b = lerp(128, 156, n1) + (n2 - 0.5) * 13 + fib * 10 + grain * 6;
    let h = 0.45 + fib * 0.25 + (n2 - 0.5) * 0.15;
    let rough = 0.87;
    const mixTo = (cr, cg, cb, a) => { r = lerp(r, cr, a); g = lerp(g, cg, a); b = lerp(b, cb, a); };
    const inked = (a) => { mixTo(40, 26, 15, a); rough = 0.64; if (h < 0.55) h = 0.55; };

    /* ── 접힌 자국(세로 2 · 가로 1) ── */
    for (const cu of [1 / 3, 2 / 3]) {
      const d = Math.abs(u - cu);
      if (d < 0.006) { const a = 1 - d / 0.006; r *= 1 - 0.13 * a; g *= 1 - 0.14 * a; b *= 1 - 0.15 * a; h -= 0.12 * a; }
      else if (d < 0.013) { const a = 1 - (d - 0.006) / 0.007; r += 9 * a; g += 8 * a; b += 6 * a; }
    }
    { const d = Math.abs(v - 0.505); if (d < 0.008) { const a = 1 - d / 0.008; r *= 1 - 0.12 * a; g *= 1 - 0.13 * a; b *= 1 - 0.14 * a; h -= 0.1 * a; } else if (d < 0.017) { const a = 1 - (d - 0.008) / 0.009; r += 8 * a; g += 7 * a; b += 5 * a; } }

    /* ── 남서 바다 ── */
    let coast = -1;
    if (u < 0.52) coast = 0.006 + 0.47 * Math.pow(1 - u / 0.52, 1.55);
    if (coast >= 0) {
      const dc = Math.abs(v - coast);
      if (v < coast) {
        const depth = clamp((coast - v) / 0.20, 0, 1);
        const rip = 0.5 + 0.5 * Math.sin(v * 185 + Math.sin(u * 26) * 2.2 + pfbm(u, v, 12, 12, 3011, 2) * 4);
        mixTo(106, 136, 138, 0.66 * (0.5 + 0.5 * depth));
        if (depth > 0.10 && rip > 0.84) mixTo(158, 180, 176, 0.5);
        h = lerp(h, 0.38, 0.6); rough = 0.8;
      } else if (v < coast + 0.02 && Math.sin((v - coast) * 430) > 0.25) {
        mixTo(98, 122, 122, 0.34 * (1 - (v - coast) / 0.02));
      }
      if (dc < 0.0075) inked(0.88 - (dc / 0.0075) * 0.15);
      else if (v >= coast && dc < 0.024) mixTo(150, 140, 110, 0.28 * (1 - dc / 0.024));
    }

    /* ── 강 ── */
    {
      const [rd] = polyArc(px, py, RIVER);
      const rw = 0.0052 + 0.0115 * smoothstep01((0.27 - v) / 0.25);
      if (rd < rw) { mixTo(64, 92, 108, 0.92); h = 0.4; rough = 0.64; }
      else if (rd < rw + 0.004) inked(0.42);
    }

    /* ── 길(점선) ── */
    for (const rp of ROADS) {
      const [d, arc] = polyArc(px, py, rp);
      if (d < 0.0068 && (arc % 0.042) < 0.025) { mixTo(92, 60, 34, 0.9); rough = 0.72; if (h < 0.52) h = 0.52; }
    }

    /* ── 숲 ── */
    for (const [fu, fv, fr] of FORESTS) {
      const dxf = (u - fu) * ASP, dyf = v - fv;
      const rr = Math.hypot(dxf, dyf);
      if (rr < fr * 1.12) {
        const a = smoothstep01((fr - rr) / (fr * 0.5));
        if (a > 0.02) {
          const cells = 0.019;
          const cx = Math.floor(px / cells), cy = Math.floor(py / cells);
          const ox = (cx + 0.5) * cells + (ihash2(cx, cy, 3101) - 0.5) * cells * 0.5;
          const oy = (cy + 0.5) * cells + (ihash2(cx, cy, 3103) - 0.5) * cells * 0.5;
          const dd = Math.hypot(px - ox, py - oy);
          const rad = cells * (0.30 + ihash2(cx, cy, 3105) * 0.16);
          if (dd < rad) { mixTo(58, 86, 50, 0.58 * a); if (h < 0.55) h = 0.55; }
          else if (dd < rad + 0.0018) mixTo(42, 62, 38, 0.4 * a);
        }
      }
    }

    /* ── 산맥 ── */
    for (const [pu, pv, ps] of PEAKS) {
      const dxm = (u - pu) * ASP, dym = v - pv, s = ps * 1.22;
      if (Math.abs(dxm) > s || dym < -0.012 || dym > ps * 1.45) continue;
      const top = ps * 1.3 * Math.max(0, 1 - Math.abs(dxm) / s);
      if (dym < top && dym > -0.008) {
        if (dxm < 0) mixTo(208, 190, 156, 0.9); else mixTo(150, 130, 100, 0.84);
        if (dym > top * 0.72) mixTo(246, 240, 226, 0.62);
        if (h < 0.6) h = 0.6;
        if (top - dym < 0.0045) inked(0.82);
      } else if (dym >= top && dym < top + 0.005 && dym > 0) inked(0.62);
    }

    /* ── 고향 마을 (0.30, 0.47) — 금빛 표식 고리 + 집 다섯 채 + 망루 ── */
    {
      const dxv = px - 0.30 * ASP, dyv = py - 0.47;
      const rv = Math.hypot(dxv, dyv);
      if (rv > 0.070 && rv < 0.081) { mixTo(204, 158, 62, 0.96); if (h < 0.58) h = 0.58; }
      else if (rv > 0.061 && rv < 0.067) inked(0.55);
      for (const [hx0, hy0, hs] of HOUSES) {
        const lx = dxv - hx0, ly = dyv - hy0;
        const hw = 0.014 * hs, hh = 0.017 * hs;
        if (Math.abs(lx) < hw && ly > -hh && ly < hh * 0.4) {
          mixTo(lx > 0 ? 214 : 240, lx > 0 ? 200 : 226, lx > 0 ? 172 : 198, 0.95);
          if (Math.abs(lx) > hw - 0.0022 || ly < -hh + 0.0022) inked(0.85);
          else if (Math.abs(lx) < 0.0026 && ly < -hh * 0.18 && ly > -hh * 0.68) inked(0.85);
        } else if (ly >= hh * 0.4 && ly < hh * 0.4 + (hw - Math.abs(lx)) * 1.3 + 0.0012 && Math.abs(lx) < hw) {
          mixTo(136, 54, 38, 0.95);
          if (hh * 0.4 + (hw - Math.abs(lx)) * 1.3 - ly < 0.0024) inked(0.72);
        }
      }
      { // 망루
        const lx = dxv + 0.004, ly = dyv - 0.020;
        if (Math.abs(lx) < 0.0082 && ly > 0 && ly < 0.034) { mixTo(lx > 0 ? 214 : 240, lx > 0 ? 200 : 226, lx > 0 ? 172 : 198, 0.95); if (Math.abs(lx) > 0.0062) inked(0.85); }
        else if (Math.abs(lx) < 0.0092 && ly >= 0.034 && ly < 0.034 + (0.0092 - Math.abs(lx)) * 1.7) { mixTo(136, 54, 38, 0.95); }
      }
    }

    /* ── 아덴 왕성 (0.72, 0.238) ── */
    {
      const dxc = px - 0.72 * ASP, dyc = py - 0.238;
      if (Math.abs(dxc) < 0.066 && Math.abs(dyc) < 0.115) {
        // 깃발
        if (dxc > -0.0022 && dxc < 0.0 && dyc > 0.056 && dyc < 0.095) inked(0.9);
        if (dxc >= 0.0 && dxc < 0.024 && dyc > 0.077 && dyc < 0.094 - dxc * 0.35) { mixTo(dxc > 0 ? 126 : 164, dxc > 0 ? 38 : 54, dxc > 0 ? 32 : 42, 0.95); }
        let t = towerShape(dxc, dyc, 0, 0.021, -0.040, 0.042, true);
        if (!t) t = towerShape(dxc, dyc, -0.040, 0.0165, -0.040, 0.050, false);
        if (!t) t = towerShape(dxc, dyc, 0.040, 0.0165, -0.040, 0.050, false);
        if (t === 1) { mixTo(244, 232, 204, 0.96); if (h < 0.6) h = 0.6; }
        else if (t === 2) { mixTo(198, 182, 152, 0.96); if (h < 0.6) h = 0.6; }
        else if (t === 3) inked(0.92);
        for (const cx of [-0.040, 0.040]) {
          const lx = dxc - cx, ly = dyc - 0.050;
          if (Math.abs(lx) < 0.0165 && ly > 0 && ly < (0.0165 - Math.abs(lx)) * 1.6) { mixTo(lx > 0 ? 122 : 160, lx > 0 ? 36 : 52, lx > 0 ? 30 : 42, 0.96); }
        }
        if (dyc > -0.0465 && dyc < -0.0405 && Math.abs(dxc) < 0.060) inked(0.5);
      }
    }

    /* ── 북부 검은 요새 (0.635, 0.835) — 어둠의 아우라 + 뾰족한 탑 + 불타는 문 ── */
    {
      const dxf = px - 0.635 * ASP, dyf = py - 0.835;
      const rf = Math.hypot(dxf, dyf);
      if (rf < 0.128) {
        const a = Math.pow(1 - rf / 0.128, 1.55) * 0.94;
        const swirl = 0.8 + 0.2 * Math.sin(Math.atan2(dyf, dxf) * 3 + rf * 58);
        mixTo(34, 20, 44, a * swirl);
        h = lerp(h, 0.5, a * 0.5);
        rough = lerp(rough, 0.6, a);
        const ang = Math.atan2(dyf, dxf);
        if (rf > 0.07 && Math.abs(Math.sin(ang * 5 + 1.3)) < 0.055) mixTo(12, 6, 16, 0.55 * (1 - rf / 0.128));
      }
      let sh = 0;
      for (const [sx0, sh0, sw0] of SPIKES) { const lx = dxf - sx0; sh = Math.max(sh, sh0 * Math.max(0, 1 - Math.abs(lx) / sw0)); }
      if (Math.abs(dxf) < 0.070 && dyf > -0.042 && dyf < 0.030 + sh) {
        mixTo(16, 10, 20, 0.97); h = 0.62; rough = 0.58;
        if (Math.abs(dxf) < 0.0085 && dyf < -0.042 + 0.020) mixTo(255, 86, 28, 0.96);
        else if (Math.abs(dxf) > 0.0675 || dyf > 0.030 + sh - 0.0028) mixTo(104, 72, 118, 0.62);
      }
      if (Math.abs(dyf + 0.047) < 0.0035 && Math.abs(dxf) < 0.062) inked(0.55);
    }

    /* ── 나침반 장미 (0.885, 0.70) ── */
    {
      const dxr = px - 0.885 * ASP, dyr = py - 0.70;
      const rr = Math.hypot(dxr, dyr);
      if (rr < 0.098) {
        const ang = Math.atan2(dyr, dxr);
        const step = Math.PI / 4;
        const k = Math.round(ang / step);
        const off = ang - k * step;
        const len = (k % 2 === 0 || k % 2 === -2 ? 0.084 : 0.050) * Math.max(0, 1 - Math.abs(off) / (Math.PI / 8));
        if (rr < len) {
          const pos = off >= 0;
          if (k % 2 === 0) { if (pos) mixTo(206, 160, 62, 0.96); else mixTo(58, 40, 24, 0.95); }
          else { if (pos) mixTo(172, 132, 60, 0.9); else mixTo(98, 76, 46, 0.9); }
          if (h < 0.6) h = 0.6;
        } else if (rr > 0.086 && rr < 0.091) inked(0.62);
        if (rr < 0.0115) { mixTo(206, 160, 62, 0.96); h = 0.62; }
        if (rr < 0.004) inked(0.9);
      }
    }

    /* ── 표제 두루마리(좌상단) — "ARDEN" + 등불 문장 ── */
    if (u > 0.046 && u < 0.324 && v > 0.856 && v < 0.972) {
      const ed = Math.min(u - 0.046, 0.324 - u, (v - 0.856) * ASP, (0.972 - v) * ASP);
      mixTo(238, 222, 186, 0.94); h = 0.5; rough = 0.85;
      if (ed < 0.0042) inked(0.9);
      else if (ed > 0.0085 && ed < 0.0115) mixTo(182, 140, 60, 0.9);
      const tu0 = 0.100, tv0 = 0.884, su = 0.0068, sv = 0.0104;
      const col = Math.floor((u - tu0) / su), rw = Math.floor((v - tv0) / sv);
      if (col >= 0 && col < 30 && rw >= 0 && rw < 7) {
        const ch = 'ARDEN'[Math.floor(col / 6)], ci = col % 6, ri = 6 - rw;
        if (ci < 5 && FONT[ch][ri] === '1') { mixTo(48, 30, 18, 0.96); h = 0.62; }
      }
      { // 등불 문장
        const lx = (u - 0.072) * ASP, ly = v - 0.917;
        if (Math.abs(lx) < 0.0165 && Math.abs(ly) < 0.021) {
          mixTo(204, 158, 62, 0.92);
          if (Math.abs(lx) < 0.0105 && Math.abs(ly) < 0.0145) mixTo(255, 214, 112, 0.96);
          if (Math.abs(lx) < 0.0032 && Math.abs(ly) < 0.0075) { mixTo(255, 248, 220, 0.95); }
        }
        if (Math.abs(lx) < 0.0022 && ly > 0.023 && ly < 0.033) inked(0.8);
      }
      if (v > 0.869 && v < 0.877 && u > 0.100 && u < 0.300 && ((u * 105) % 1) < 0.7) inked(0.55);
    }

    /* ── 지명 자막(점선 글자) ── */
    if (dashRow(u, v, 0.30, 0.412, 0.046, 0.0075, 3) || dashRow(u, v, 0.30, 0.396, 0.030, 0.006, 5)) inked(0.78);
    if (dashRow(u, v, 0.72, 0.188, 0.042, 0.0075, 7)) inked(0.78);
    if (dashRow(u, v, 0.635, 0.770, 0.042, 0.0075, 9)) mixTo(226, 200, 190, 0.82);

    /* ── 바다 위 돛단배 ── */
    {
      const sx = (u - 0.078) * ASP, sy = v - 0.072;
      if (Math.abs(sx) < 0.038 && sy > -0.014 && sy < -0.014 + (0.038 - Math.abs(sx)) * 0.42) mixTo(72, 54, 36, 0.88);
      if (Math.abs(sx) < 0.0024 && sy > -0.012 && sy < 0.055) inked(0.85);
      if (sx > 0.003 && sx < 0.003 + Math.max(0, 0.031 - (sy - 0.005) * 0.55) && sy > 0.005 && sy < 0.052) { mixTo(234, 222, 194, 0.95); if (sx > 0.003 + 0.031 - (sy - 0.005) * 0.55 - 0.0025) inked(0.6); }
      if (sx < -0.003 && sx > -0.003 - Math.max(0, 0.020 - (sy - 0.005) * 0.4) && sy > 0.005 && sy < 0.044) mixTo(208, 192, 160, 0.92);
    }

    /* ── 테두리 · 번진 가장자리 ── */
    const edgeM = Math.min(u * ASP, (1 - u) * ASP, v, 1 - v);
    if (edgeM < 0.007) { mixTo(82, 60, 38, 0.5); r *= 0.8; g *= 0.78; b *= 0.74; }
    else if (Math.abs(edgeM - 0.0145) < 0.0017 || Math.abs(edgeM - 0.0225) < 0.0011) inked(0.62);
    const vig = 1 - 0.16 * Math.pow(1 - clamp(edgeM / 0.09, 0, 1), 2);
    r *= vig; g *= vig; b *= vig;

    return { r: c8(r), g: c8(g), b: c8(b), h: clamp(h, 0, 1), rough: clamp(rough, 0, 1) };
  }
  return f.createPBRWH(W, H, sample, { strength: 1.5 });
}

/* ═══════════════════════════════════════════════════════════════════════════
   절차 PBR 텍스처 — 플라스터(회벽) · 목골 들보 · 참나무 가구재 · 널빤지 바닥 ·
   강돌 · 판석 · 그을린 화덕 돌 · 촌장 융단 · 마을 문장 배너 · 아덴 지도 · 편지 · 창 유리 · 문턱 매트
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTextures(f) {
  const T = {};

  /* 나뭇결 생성기 — u = 결을 따라(길이), v = 결을 가로질러 */
  function woodGrain(u, v, seed, fy = 9, fx = 2) {
    const warp = pfbm(u, v, 2, 3, seed + 3, 2) - 0.5;
    const bands = pfbm(u + warp * 0.12, v, fx, fy, seed, 3);
    const fine = pfbm(u + warp * 0.06, v, 4, fy * 3, seed + 31, 2);
    return clamp(0.5 + (bands - 0.5) * 1.9 + (fine - 0.5) * 0.75, 0, 1);
  }
  function woodSet(size, seed, lo, hi, fy, strength) {
    return f.createPBR(size, (u, v) => {
      const g = woodGrain(u, v, seed, fy, 2);
      let knot = 0;
      for (const [ku, kv, ks] of [[0.2, 0.32, 0.085], [0.64, 0.7, 0.07], [0.88, 0.1, 0.06]]) {
        let du = Math.abs(u - ku); du = Math.min(du, 1 - du);
        let dv = Math.abs(v - kv); dv = Math.min(dv, 1 - dv);
        const d = Math.hypot(du * 0.9, dv * 0.35) / ks;
        if (d < 1) knot = Math.max(knot, (1 - d) * (0.65 + 0.35 * Math.sin(d * 26)));
      }
      const t = clamp(g - knot * 0.6, 0, 1);
      const r = lerp(lo[0], hi[0], t), gg = lerp(lo[1], hi[1], t), b = lerp(lo[2], hi[2], t);
      const warm = 0.94 + 0.12 * pn(u, v, 3, 3, seed + 7);
      return { r: c8(r * warm), g: c8(gg * warm), b: c8(b * warm), h: 0.25 + g * 0.55 - knot * 0.35, rough: 0.72 + 0.2 * (1 - g) };
    }, { strength });
  }

  // 1) 목골 들보 — 어두운 월넛 참나무
  T.woodBeam = woodSet(160, 311, [44, 30, 20], [116, 86, 56], 9, 2.3);
  // 2) 참나무 가구재 (들보·책상·책장 — 윤기 있는 호두빛)
  T.woodOak = woodSet(160, 211, [64, 46, 29], [156, 120, 78], 10, 2.2);
  // 3) 널빤지 바닥 (밝은 꿀참나무)
  T.woodFloor = woodSet(160, 401, [100, 77, 51], [192, 158, 112], 7, 2.3);
  // 4) 밝은 참나무 (선반·패널 몰딩)
  T.woodPale = woodSet(128, 157, [108, 82, 52], [198, 162, 112], 9, 2.0);

  // 5) 회벽 플라스터 — 따뜻한 크림색 석회 회벽 + 흙손 결 + 얼룩 + 가는 균열
  T.plaster = f.createPBR(176, (u, v) => {
    const trowel = pfbm(u, v, 3, 3, 2001, 4);
    const coat = pfbm(u, v, 8, 8, 2003, 3);
    const grain = pn(u, v, 96, 96, 2005) - 0.5;
    const stain = smoothstep01((pfbm(u, v, 2, 2, 2007, 2) - 0.54) / 0.26);
    const crackM = Math.abs(pfbm(u, v, 4, 4, 2009, 3) - 0.5);
    const crack = crackM < 0.0016 ? 0.955 : 1;
    let r = lerp(214, 237, trowel) + (coat - 0.5) * 20 + grain * 14;
    let g = lerp(197, 221, trowel) + (coat - 0.5) * 18 + grain * 13;
    let b = lerp(166, 191, trowel) + (coat - 0.5) * 16 + grain * 11;
    r = lerp(r, r * 0.80, stain * 0.5); g = lerp(g, g * 0.78, stain * 0.5); b = lerp(b, b * 0.71, stain * 0.5);
    r *= crack; g *= crack; b *= crack;
    const hh = 0.5 + (coat - 0.5) * 0.5 + grain * 0.35 + (trowel - 0.5) * 0.3 - (crackM < 0.0016 ? 0.35 : 0);
    return { r: c8(r), g: c8(g), b: c8(b), h: hh, rough: 0.88 + grain * 0.1 };
  }, { strength: 1.6 });

  // 6) 강돌(riverstone) 석조 — 보로노이 셀 돌 + 어두운 메마름
  T.riverstone = f.createPBR(176, (u, v) => {
    const c = voronoi(u, v, 6, 601);
    const cellId = c.id % 7 + Math.floor(c.id / 7) % 7 * 11;
    const cellHash = ihash2(cellId, 3, 603);
    const edgeH = clamp(c.edge * 6.5, 0, 1);
    const stone = smoothstep01((c.edge - 0.035) / 0.11);
    const dome = Math.sqrt(clamp(edgeH, 0, 1));
    const tone = 0.74 + cellHash * 0.42;
    const gr = pfbm(u, v, 24, 24, 607, 2);
    let r = lerp(70, 150, 0.35 + 0.65 * dome) * tone + (gr - 0.5) * 26;
    let g = lerp(64, 140, 0.35 + 0.65 * dome) * tone + (gr - 0.5) * 24;
    let b = lerp(56, 126, 0.35 + 0.65 * dome) * tone + (gr - 0.5) * 20;
    const hue = ihash2(cellId, 9, 611);
    r += hue * 22 - 9; g += hue * 8 - 4; b += -hue * 12 + 4;
    r = lerp(46 + gr * 18, r, stone); g = lerp(38 + gr * 15, g, stone); b = lerp(30 + gr * 12, b, stone);
    return { r: c8(r), g: c8(g), b: c8(b), h: stone * (0.45 + 0.5 * edgeH) + gr * 0.08, rough: lerp(0.95, 0.8, stone) };
  }, { strength: 2.4 });

  // 7) 큰 판석 — 화덕 앞·기단 (따뜻한 사암/점판암)
  T.flagstone = f.createPBR(144, (u, v) => {
    const gx = 2, gy = 2;
    const px = u * gx, py = v * gy;
    const ix = Math.floor(px), iy = Math.floor(py);
    const fx = px - ix, fy = py - iy;
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const seam = edge < 0.035 ? 0.3 : edge < 0.075 ? lerp(0.6, 1, (edge - 0.035) / 0.04) : 1;
    const id = ix + iy * gx;
    const tone = 0.82 + ihash2(id, 5, 701) * 0.3;
    const n = pfbm(u, v, 6, 6, 703 + id * 5, 3);
    const fine = pn(u, v, 70, 70, 709);
    const crack = Math.abs(pfbm(u, v, 3, 3, 711, 2) - 0.5) < 0.008 ? 0.6 : 1;
    const v0 = lerp(82, 142, n) * tone * seam * crack;
    return { r: c8(v0 * 1.04), g: c8(v0 * 0.97), b: c8(v0 * 0.88), h: seam * (0.35 + n * 0.45) + fine * 0.08, rough: 0.86 + 0.1 * fine };
  }, { strength: 2.2 });

  // 8) 그을린 화덕 돌 — 숯 검정 + 재 회색
  T.sootStone = f.createPBR(112, (u, v) => {
    const row = Math.floor(v * 5), fy = v * 5 - row;
    const bx = (u + (row % 2) * 0.5) * 3, fx = bx - Math.floor(bx);
    const mortar = (Math.min(fy, 1 - fy) < 0.06 || Math.min(fx, 1 - fx) < 0.045) ? 0.42 : 1;
    const soot = pfbm(u, v, 4, 4, 801, 3);
    const grain = pn(u, v, 48, 48, 803);
    const v0 = lerp(8, 38, soot) * mortar + grain * 8;
    return { r: c8(v0 * 1.06), g: c8(v0 * 0.94), b: c8(v0 * 0.84), h: mortar * (0.4 + grain * 0.4), rough: 0.95 };
  }, { strength: 2.6 });

  // 9) 촌장의 직조 융단 — 진홍 바탕 · 금빛 테두리 · 격자 능형 · 중앙 팔각 메달리온 · 등불 문양
  T.carpet = f.createPBR(256, (u, v) => {
    const x = u - 0.5, y = v - 0.5;
    const ax = Math.abs(x), ay = Math.abs(y);
    const weave = ((Math.floor(u * 190) + Math.floor(v * 150)) % 2) * 0.07 - 0.035;
    const fuzz = (pn(u, v, 90, 80, 2201) - 0.5) * 0.12;
    const edge = Math.min(u, 1 - u, v, 1 - v);
    let r = 108, g = 34, b = 32, hh = 0.42;
    if (edge < 0.038) { r = 44; g = 28; b = 18; hh = 0.36; }
    else if (edge < 0.072) { r = 190; g = 148; b = 66; hh = 0.56; }
    else if (edge < 0.090) { r = 54; g = 30; b = 22; hh = 0.4; }
    else if (edge < 0.112) { r = 130; g = 44; b = 34; hh = 0.46; }
    else {
      const vv = 0.92 + 0.18 * (pfbm(u, v, 5, 4, 2203, 2) - 0.5);
      r = 106 * vv; g = 34 * vv; b = 32 * vv; hh = 0.42;
      const lat = (ax + ay * 0.62) * 9;
      const lm = lat - Math.floor(lat);
      if (lm > 0.47 && lm < 0.53) { r = 166; g = 122; b = 52; hh = 0.52; }
      const oct = Math.max(ax * 0.92 + ay * 0.60, ax * 0.60 + ay * 0.92);
      if (oct < 0.262 && oct > 0.238) { r = 196; g = 152; b = 64; hh = 0.58; }
      else if (oct < 0.206 && oct > 0.184) { r = 46; g = 74; b = 54; hh = 0.55; }
      else if (oct < 0.148 && oct > 0.130) { r = 196; g = 152; b = 64; hh = 0.58; }
      if (oct < 0.106) { r = 40; g = 30; b = 24; hh = 0.6; }
      if (ax + ay * 1.25 < 0.064) { r = 204; g = 160; b = 74; hh = 0.66; }
      if (ax + ay * 1.25 < 0.036) { r = 98; g = 28; b = 26; hh = 0.5; }
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const cx0 = sx * 0.32, cy0 = sy * 0.30;
        const qd = Math.abs(x - cx0) + Math.abs(y - cy0);
        if (qd < 0.075 && qd > 0.058) { r = 188; g = 144; b = 62; hh = 0.55; }
        if (qd < 0.030) { r = 60; g = 34; b = 26; hh = 0.5; }
      }
    }
    r += weave * 255 * 0.4 + fuzz * 110; g += weave * 255 * 0.34 + fuzz * 92; b += weave * 255 * 0.28 + fuzz * 76;
    if (v < 0.012 || v > 0.988) {
      const fr = 0.6 + 0.4 * Math.sin(u * 330);
      r = 202 * fr; g = 180 * fr; b = 140 * fr; hh = 0.3;
    }
    return { r: c8(clamp(r, 0, 255)), g: c8(clamp(g, 0, 255)), b: c8(clamp(b, 0, 255)), h: hh + weave * 2.2, rough: 0.95 };
  }, { strength: 2.0 });
  f.setClamp(T.carpet);

  // 10) 마을 문장 배너 — 짙은 숲초록 바탕 · 금 테두리 · 등불 문장 · 별 · 리본 · 술 장식
  T.banner = f.createPBR(192, (u, v) => {
    const x = u - 0.5, ax = Math.abs(x);
    const weave = ((Math.floor(u * 130) + Math.floor(v * 160)) % 2) * 0.05 - 0.025;
    const n = (pfbm(u, v, 5, 6, 2301, 2) - 0.5) * 0.09;
    const ed = Math.min(u, 1 - u, v, 1 - v);
    let r = 32, g = 64, b = 46, hh = 0.42;
    if (ed < 0.07) { r = 198; g = 158; b = 72; hh = 0.62; }
    else if (ed < 0.09) { r = 22; g = 34; b = 26; hh = 0.4; }
    else {
      // 리본 셰브런 (아래)
      const chevV = 0.235 + Math.abs(ax) * 0.55;
      if (Math.abs(v - chevV) < 0.032) { r = 198; g = 158; b = 72; hh = 0.6; }
      if (Math.abs(v - (chevV + 0.075)) < 0.016) { r = 168; g = 128; b = 58; hh = 0.56; }
      // 별 (위)
      const sy = v - 0.815, sxx = x * 1.0;
      const star = Math.abs(sxx) + Math.abs(sy) * 1.15;
      if ((star < 0.085 && star > 0.058) || Math.abs(sxx) + Math.abs(sy * 2.6) < 0.020 || Math.abs(sy) + Math.abs(sxx * 2.6) < 0.020) { r = 202; g = 164; b = 78; hh = 0.6; }
      // 등불: 고리 손잡이 · 갓 · 몸통 · 불꽃 · 광선
      if (Math.hypot(x, v - 0.672) < 0.042 && Math.hypot(x, v - 0.672) > 0.024) { r = 200; g = 160; b = 74; hh = 0.6; }
      if (v > 0.612 && v < 0.635 && ax < 0.115 - (v - 0.612) * 0.9) { r = 200; g = 160; b = 74; hh = 0.62; }
      if (v > 0.365 && v < 0.625 && ax < 0.130) {
        if (ax > 0.100 || v < 0.388 || v > 0.605) { r = 198; g = 158; b = 72; hh = 0.64; }
        else { r = 248; g = 206; b = 112; hh = 0.58; if (ax < 0.052 && Math.abs(v - 0.478) < 0.090 * (1 - ax / 0.052) + 0.008) { r = 255; g = 244; b = 206; hh = 0.66; } }
      }
      if (v > 0.335 && v < 0.365 && ax < 0.085) { r = 198; g = 158; b = 72; hh = 0.62; }
      // 광선 4개
      for (const [rx, ry] of [[0.185, 0], [-0.185, 0], [0.13, 0.16], [-0.13, 0.16]]) {
        if (Math.hypot(x - rx, v - 0.49 - ry) < 0.016) { r = 200; g = 162; b = 76; hh = 0.6; }
      }
      // 술 장식 띠
      if (v < 0.085 && v >= 0.07) { r = 198; g = 158; b = 72; hh = 0.58; }
      else if (v < 0.07) { const fr = 0.5 + 0.5 * Math.sin(u * 138); if (fr > 0.18) { r = 186 * (0.82 + 0.18 * fr); g = 146 * (0.82 + 0.18 * fr); b = 66 * (0.82 + 0.18 * fr); hh = 0.55; } else { r = 26; g = 40; b = 30; } }
    }
    const m = 1 + weave + n;
    return { r: c8(clamp(r * m, 0, 255)), g: c8(clamp(g * m, 0, 255)), b: c8(clamp(b * m, 0, 255)), h: hh, rough: 0.8 };
  }, { strength: 1.8 });
  f.setClamp(T.banner);

  // 11) 아덴 왕국 양피지 지도 (512×352)
  T.map = buildMapSet(f);
  f.setClamp(T.map);

  // 12) 아버지의 편지 — 접힌 양피지 + 잉크 필적 + 접힌 자국 (봉랍은 3D)
  T.letter = f.createPBR(128, (u, v) => {
    const n = pfbm(u, v, 4, 4, 4101, 3);
    const fib = pn(u, v, 70, 60, 4103) - 0.5;
    let r = 232 + (n - 0.5) * 14 + fib * 8, g = 216 + (n - 0.5) * 13 + fib * 7, b = 178 + (n - 0.5) * 12 + fib * 6;
    let hh = 0.45 + fib * 0.2, rough = 0.86;
    for (const cu of [0.5]) { const d = Math.abs(u - cu); if (d < 0.008) { r *= 0.86; g *= 0.85; b *= 0.84; hh -= 0.1; } else if (d < 0.016) { r += 10; g += 9; b += 7; } }
    { const d = Math.abs(v - 0.52); if (d < 0.008) { r *= 0.86; g *= 0.85; b *= 0.84; hh -= 0.1; } else if (d < 0.016) { r += 10; g += 9; b += 7; } }
    for (let li = 0; li < 5; li++) {
      const lv = 0.74 - li * 0.085;
      if (Math.abs(v - lv) < 0.014) {
        const wob = Math.sin(u * 44 + li * 1.7) * 0.004;
        const seg = Math.floor((u - 0.10) / 0.022);
        const wordCut = ihash2(seg, li, 4111) > 0.24;
        if (u > 0.105 && u < 0.895 && wordCut && Math.abs(v - lv - wob) < 0.0072) { r = 88; g = 62; b = 40; hh = 0.56; rough = 0.68; }
      }
    }
    // 서명 획 (오른쪽 아래)
    if (u > 0.60 && u < 0.88 && Math.abs(v - (0.20 + Math.sin((u - 0.6) * 30) * 0.018)) < 0.008) { r = 84; g = 58; b = 38; hh = 0.56; rough = 0.66; }
    const ed = Math.min(u, 1 - u, v, 1 - v);
    if (ed < 0.05) { const t = 1 - ed / 0.05; r *= 1 - 0.13 * t; g *= 1 - 0.15 * t; b *= 1 - 0.19 * t; }
    return { r: c8(r), g: c8(g), b: c8(b), h: hh, rough };
  }, { strength: 1.6 });
  f.setClamp(T.letter);

  // 13) 창 유리 발광 — 황금빛 늦오후 하늘 + 아덴 마을 지붕·첨탑·언덕 실루엣
  T.glassGlow = f.createAlphaTex(160, 160, (u, vRaw) => {
    const v = 1 - vRaw; // v=1 위(하늘)
    const cloud = pfbm(u, v, 3, 3, 1301, 3);
    const sunGlow = Math.exp(-((Math.pow((u - 0.38) / 0.25, 2) + Math.pow((v - 0.26) / 0.22, 2))));
    let r = lerp(255, 244, v), g = lerp(222, 166, v), b = lerp(146, 78, v);
    const cl = smoothstep01((cloud - 0.48) / 0.22) * (1 - smoothstep01((v - 0.55) / 0.2));
    r = lerp(r, 255, cl * 0.55); g = lerp(g, 234, cl * 0.55); b = lerp(b, 182, cl * 0.55);
    r = lerp(r, 255, sunGlow * 0.92); g = lerp(g, 246, sunGlow * 0.92); b = lerp(b, 206, sunGlow * 0.92);
    // 먼 능선
    const hillEdge = 0.60 + 0.07 * Math.sin(u * 4.6 + 0.9) + 0.03 * pfbm(u, 0.1, 4, 2, 1311, 2);
    const hill = smoothstep01((v - hillEdge) / 0.035);
    r = lerp(r, 150, hill * 0.8); g = lerp(g, 138, hill * 0.8); b = lerp(b, 82, hill * 0.8);
    // 마을 지붕·담장 실루엣
    const townEdge = 0.44 + 0.05 * (pfbm(u, 0.3, 9, 2, 1313, 2) - 0.5) + 0.03 * Math.sin(u * 21.0 + 1.3);
    const town = smoothstep01((v - townEdge) / 0.03);
    r = lerp(r, 70, town * 0.9); g = lerp(g, 62, town * 0.9); b = lerp(b, 48, town * 0.9);
    // 첨탑 (u 0.66) · 망루 (u 0.22)
    const spire = Math.max(0, 1 - Math.abs(u - 0.665) / 0.035) * 0.26;
    if (v > 0.40 && v < 0.40 + spire) { r = 52; g = 46; b = 40; }
    const tower = Math.max(0, 1 - Math.abs(u - 0.22) / 0.045) * 0.14;
    if (v > 0.40 && v < 0.40 + tower) { r = 58; g = 50; b = 40; }
    // 잎 틈 햇살 반점
    const leaf = smoothstep01((v - 0.36) / 0.05) * (0.7 + 0.3 * pfbm(u, v, 16, 16, 1303, 2));
    const glint = leaf * Math.pow(Math.max(0, pfbm(u, v, 22, 22, 1321, 2) - 0.6), 2) * 6.0;
    r += glint * 190; g += glint * 160; b += glint * 62;
    const edge = Math.min(u, 1 - u, v, 1 - v) * 2;
    const vig = 0.58 + 0.42 * smoothstep01(edge / 0.22);
    return [c8(r * vig), c8(g * vig), c8(b * vig), 255];
  }, { srgb: true, wrapS: THREE_NS.ClampToEdgeWrapping, wrapT: THREE_NS.ClampToEdgeWrapping });

  // 14) 문턱 매트 — 바깥(+u)을 향한 금빛 셰브런 화살표 + 짚 직조
  T.mat = f.createPBR(128, (u, v) => {
    const weave = ((Math.floor(u * 40) + Math.floor(v * 74)) % 2) * 0.08 - 0.04;
    const n = pn(u, v, 40, 70, 1401) - 0.5;
    const ed = Math.min(u, 1 - u, v, 1 - v);
    let r = 96, g = 74, b = 46, hh = 0.4;
    if (ed < 0.07) { r = 172; g = 130; b = 60; hh = 0.6; }
    else {
      const cv = u * 2.6 + Math.abs(v - 0.5) * 1.25;
      const fq = cv - Math.floor(cv);
      if (fq > 0.30 && fq < 0.56) { r = 198; g = 154; b = 70; hh = 0.56; }
    }
    const m = 1 + weave + n * 0.25;
    return { r: c8(r * m), g: c8(g * m), b: c8(b * m), h: hh, rough: 0.93 };
  }, { strength: 2.0 });
  f.setClamp(T.mat);

  // 15) 가산 글로우 · 연기 · 틈새 선글로우 (알파)
  T.glow = f.createAlphaTex(64, 64, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    return [255, 255, 255, c8(Math.pow(clamp(1 - d, 0, 1), 1.9) * 255)];
  });
  T.smoke = f.createAlphaTex(64, 64, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const n = pfbm(u, v, 3, 3, 1501, 3);
    const a = Math.pow(clamp(1 - d, 0, 1), 1.4) * clamp(0.35 + n * 1.2, 0, 1) * 0.9;
    return [255, 255, 255, c8(a * 255)];
  });
  T.seam = f.createAlphaTex(64, 16, (u, v) => {
    const au = Math.sin(clamp(u, 0, 1) * Math.PI);
    const av = Math.pow(Math.max(0, 1 - Math.abs(v - 0.5) * 2.2), 1.6);
    return [255, 255, 255, c8(Math.pow(au, 0.7) * av * 255)];
  }, { wrapS: THREE_NS.ClampToEdgeWrapping, wrapT: THREE_NS.ClampToEdgeWrapping });

  return T;
}

/* ═══════════════════════════════════════════════════════════════════════════
   재질 — 절차 PBR(알베도+노멀+거칠기) · 금속/유리/양초/가죽 책등
   ═══════════════════════════════════════════════════════════════════════════ */
function buildMaterials(T, registry) {
  const M = {};
  function std(key, p, tile = 1) {
    const m = new THREE_NS.MeshStandardMaterial(Object.assign({ metalness: 0, roughness: 1 }, p));
    m.name = key;
    m.userData.tile = tile;
    M[key] = m;
    registry.push(m);
    return m;
  }
  const pbr = (key, set, tile, extra = {}) => std(key, Object.assign({
    map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap,
    normalScale: new THREE_NS.Vector2(1.2, 1.2)
  }, extra), tile);

  pbr('plaster', T.plaster, 1.7, { normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('beam', T.woodBeam, 1.05);
  pbr('beamDark', T.woodBeam, 1.05, { color: 0xb49c84 });
  pbr('beamWarm', T.woodBeam, 1.05, { color: 0xffe0bc });

  pbr('oak', T.woodOak, 0.95);
  pbr('oakDark', T.woodOak, 0.95, { color: 0xa8927c });
  pbr('oakPale', T.woodOak, 0.95, { color: 0xffe6c8 });
  pbr('shelf', T.woodPale, 0.92);
  pbr('shelfDark', T.woodPale, 0.92, { color: 0xb09a80 });

  pbr('floorA', T.woodFloor, 1.15);
  pbr('floorB', T.woodFloor, 1.15, { color: 0xe7d3ba });
  pbr('floorC', T.woodFloor, 1.15, { color: 0xcbb394 });
  std('underFloor', { color: 0x120b07, roughness: 1 });

  pbr('stoneCore', T.riverstone, 0.9, { color: 0x77695a });
  pbr('stoneA', T.riverstone, 1, { normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('stoneB', T.riverstone, 1, { color: 0xdccdb8, normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('stoneC', T.riverstone, 1, { color: 0xb9b1a2, normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('stoneD', T.riverstone, 1, { color: 0xe7cfad, normalScale: new THREE_NS.Vector2(1.0, 1.0) });

  pbr('flag', T.flagstone, 1.35);
  pbr('flagDark', T.flagstone, 1.25, { color: 0xc4b3a0 });
  pbr('soot', T.sootStone, 0.85);

  std('char', { color: 0x1c130f, roughness: 0.96 });
  std('ember', { color: 0x2a0f06, emissive: 0xff5a10, emissiveIntensity: 2.3, roughness: 0.9 });
  std('ash', { color: 0x8a8078, roughness: 1 });

  std('iron', { color: 0x2c2a27, metalness: 0.82, roughness: 0.46 });
  std('ironDark', { color: 0x191817, metalness: 0.72, roughness: 0.58 });
  std('steel', { color: 0xa6a49e, metalness: 0.9, roughness: 0.34 });
  std('brass', { color: 0xc08c3a, metalness: 0.85, roughness: 0.36 });
  std('gold', { color: 0xf0c466, metalness: 0.8, roughness: 0.3, emissive: 0x3a2405, emissiveIntensity: 0.35 });
  std('copper', { color: 0xb46a3a, metalness: 0.8, roughness: 0.42 });

  pbr('carpet', T.carpet, 1, { normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('banner', T.banner, 1, { normalScale: new THREE_NS.Vector2(0.7, 0.7), emissiveMap: T.banner.map, emissive: 0x3a2c08, emissiveIntensity: 0.3 });
  pbr('map', T.map, 1, { normalScale: new THREE_NS.Vector2(1.1, 1.1), color: 0xeadcc4, emissiveMap: T.map.map, emissive: 0xffdcae, emissiveIntensity: 0.09 });
  pbr('letter', T.letter, 1, { normalScale: new THREE_NS.Vector2(0.8, 0.8), color: 0xeadfc8, emissiveMap: T.letter.map, emissive: 0xffb44a, emissiveIntensity: 0.1 });
  pbr('charter', T.letter, 1, { normalScale: new THREE_NS.Vector2(0.6, 0.6) });
  pbr('mat', T.mat, 0.75, { emissiveMap: T.mat.map, emissive: 0xffb24a, emissiveIntensity: 0.35 });

  // 가죽 책등 팔레트
  std('bookRed', { color: 0x7c2c24, roughness: 0.62 });
  std('bookGreen', { color: 0x2f5038, roughness: 0.62 });
  std('bookBlue', { color: 0x2a3f64, roughness: 0.62 });
  std('bookOchre', { color: 0xa47533, roughness: 0.66 });
  std('bookBrown', { color: 0x5c3a22, roughness: 0.66 });
  std('bookPlum', { color: 0x563050, roughness: 0.64 });
  std('bookIvory', { color: 0xd9c9a4, roughness: 0.7 });
  std('bookDark', { color: 0x2f2721, roughness: 0.68 });

  std('leather', { color: 0x5c3a22, roughness: 0.72 });
  std('leatherDark', { color: 0x3c2414, roughness: 0.78 });
  std('leatherGreen', { color: 0x2e4a35, roughness: 0.66 });
  std('leatherRed', { color: 0x6a2a24, roughness: 0.66 });
  std('clay', { color: 0xa9603c, roughness: 0.8 });
  std('clayDark', { color: 0x7e452a, roughness: 0.85 });
  std('ceramic', { color: 0xdac9a6, roughness: 0.5 });
  std('ceramicBlue', { color: 0x5e7386, roughness: 0.45 });
  std('ceramicGreen', { color: 0x6d8468, roughness: 0.48 });
  std('wax', { color: 0xefe4c8, roughness: 0.5 });
  std('waxRed', { color: 0x8e1f1c, roughness: 0.42 });
  std('ink', { color: 0x14121a, roughness: 0.22, metalness: 0.15 });
  std('feather', { color: 0xf1e8d4, roughness: 0.86 });
  std('featherDark', { color: 0x5a4c40, roughness: 0.82 });
  std('apple', { color: 0xa33628, roughness: 0.42 });
  std('pear', { color: 0xa9a13c, roughness: 0.5 });
  std('bread', { color: 0xb0742f, roughness: 0.86 });
  std('cheese', { color: 0xd9b357, roughness: 0.7 });
  std('parchment', { color: 0xe0d0aa, roughness: 0.8 });
  std('herb', { color: 0x5f7e3e, roughness: 0.8 });
  std('wheat', { color: 0xd8b25c, roughness: 0.8 });
  std('flowerY', { color: 0xe4c04a, roughness: 0.7 });
  pbr('clothGreen', T.plaster, 0.5, { color: 0x74906d, normalScale: new THREE_NS.Vector2(0.6, 0.6) });
  pbr('clothRed', T.plaster, 0.5, { color: 0x9a4436, normalScale: new THREE_NS.Vector2(0.6, 0.6) });
  pbr('clothOchre', T.plaster, 0.5, { color: 0xc59a55, normalScale: new THREE_NS.Vector2(0.6, 0.6) });
  pbr('clothBlue', T.plaster, 0.5, { color: 0x52688c, normalScale: new THREE_NS.Vector2(0.6, 0.6) });
  std('backdrop', { color: 0x241a12, roughness: 1 });

  return M;
}

/* ═══════════════════════════════════════════════════════════════════════════
   지오메트리 툴킷 — 미터 단위 UV · 베벨/라운드 상자 · 원통 · 배치 병합
   ═══════════════════════════════════════════════════════════════════════════ */
function boxM(w, h, d) {
  const g = new THREE_NS.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
  }
  return g;
}

function roundedRectShape(w, h, r) {
  const s = new THREE_NS.Shape();
  r = Math.max(0.001, Math.min(r, w / 2 - 0.001, h / 2 - 0.001));
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
}

/** 모서리를 깎은(베벨) 상자 — 각진 placeholder 금지. w(x) × h(y) × d(z). UV 미터. */
function bevelBoxGeo(w, h, d, bevel = 0.02, seg = 1) {
  const b = Math.min(bevel, w * 0.24, h * 0.24, d * 0.42);
  const sw = Math.max(0.002, w - 2 * b), sh = Math.max(0.002, h - 2 * b), sd = Math.max(0.002, d - 2 * b);
  const shape = roundedRectShape(sw, sh, Math.min(b * 0.85, 0.03));
  const g = new THREE_NS.ExtrudeGeometry(shape, { depth: sd, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, steps: 1, curveSegments: 2 });
  g.translate(0, 0, -sd / 2);
  return g;
}

/** 가로 슬래브 — xz 평면 footprint(w×d) · 두께 h(y) · 모서리 라운드 r · 베벨 */
function slabGeo(w, d, h, cornerR = 0.04, bevel = 0.016, seg = 2) {
  const b = Math.min(bevel, h * 0.42, w * 0.2, d * 0.2);
  const shape = roundedRectShape(Math.max(0.002, w - 2 * b), Math.max(0.002, d - 2 * b), Math.max(0.002, cornerR - b));
  const g = new THREE_NS.ExtrudeGeometry(shape, { depth: Math.max(0.002, h - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, steps: 1, curveSegments: 5 });
  g.translate(0, 0, -Math.max(0.002, h - 2 * b) / 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** 원통 — 미터 UV (u 둘레, v 높이) */
function cylMGeo(rTop, rBot, h, radial = 12, open = false) {
  const g = new THREE_NS.CylinderGeometry(rTop, rBot, h, radial, 1, open);
  const uv = g.attributes.uv, circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function discGeo(r, seg = 12) { return new THREE_NS.CircleGeometry(r, seg); }
function sphereGeo(r, ws = 10, hs = 7) { return new THREE_NS.SphereGeometry(r, ws, hs); }
function icoGeo(r, detail = 1) { return new THREE_NS.IcosahedronGeometry(r, detail); }
function torusGeo(r, tube, radial = 6, tubular = 18, arc = Math.PI * 2) { return new THREE_NS.TorusGeometry(r, tube, radial, tubular, arc); }
function latheGeo(pts, seg = 14) {
  const arr = pts.map(p => new THREE_NS.Vector2(p[0], p[1]));
  const g = new THREE_NS.LatheGeometry(arr, seg);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.8, uv.getY(i) * 0.8);
  return g;
}
function planeXZGeo(w, d, ws = 1, ds = 1) {
  const g = new THREE_NS.PlaneGeometry(w, d, ws, ds);
  g.rotateX(-Math.PI / 2);
  return g;
}
function planeXYGeo(w, h) { return new THREE_NS.PlaneGeometry(w, h); }

/** Extrude 지오메트리 UV 를 바운딩박스 기준 0..1 로 재매핑(문장·배너·편지 전면용) */
function remapPlanarUV01(g) {
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const w = bb.max.x - bb.min.x || 1, h = bb.max.y - bb.min.y || 1;
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / w, (pos.getY(i) - bb.min.y) / h);
  }
  uv.needsUpdate = true;
  return g;
}

/* 행렬 헬퍼 — 오일러 YXZ(기본). 스케일 선택 */
const _eul = new THREE_NS.Euler(), _quat = new THREE_NS.Quaternion(), _vp = new THREE_NS.Vector3(), _vs = new THREE_NS.Vector3();
function m4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _eul.set(rx, ry, rz, 'YXZ');
  _quat.setFromEuler(_eul);
  _vp.set(x, y, z); _vs.set(sx, sy, sz);
  return new THREE_NS.Matrix4().compose(_vp, _quat, _vs);
}
/** 로컬 변환을 부모 행렬에 곱한다 (회전된 가구 배치용) */
function mm(parent, local) { return parent.clone().multiply(local); }

/** 두 점을 잇는 베벨 들보 행렬 — 길이축 = 로컬 X (bevelBoxGeo(len, w, d)) */
function beamBetweenMatrix(x1, y1, z1, x2, y2, z2) {
  const mid = new THREE_NS.Vector3((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
  const dir = new THREE_NS.Vector3(x2 - x1, y2 - y1, z2 - z1).normalize();
  const q = new THREE_NS.Quaternion().setFromUnitVectors(new THREE_NS.Vector3(1, 0, 0), dir);
  return new THREE_NS.Matrix4().compose(mid, q, new THREE_NS.Vector3(1, 1, 1));
}
function beamBetweenLen(x1, y1, z1, x2, y2, z2) { return Math.hypot(x2 - x1, y2 - y1, z2 - z1); }

function mergeGeos(list) {
  let total = 0;
  for (let i = 0; i < list.length; i++) total += list[i].attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0, o2 = 0;
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, o);
    if (n) nor.set(n.array, o);
    if (u) uv.set(u.array, o2);
    o += p.array.length; o2 += p.count * 2;
  }
  const geo = new THREE_NS.BufferGeometry();
  geo.setAttribute('position', new THREE_NS.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE_NS.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE_NS.BufferAttribute(uv, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 배치 병합기 — 같은 재질 키끼리 모아 flush 시 재질별 1메시(드로우콜 절감) */
function createBatch(M) {
  const buckets = new Map();
  function add(key, geo, matrix, uvShift) {
    const mat = M[key];
    if (!mat) throw new Error('unknown batch material: ' + key);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (matrix) g.applyMatrix4(matrix);
    if (uvShift && g.attributes.uv) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvShift[2] + uvShift[0], uv.getY(i) * uvShift[3] + uvShift[1]);
    }
    const tile = mat.userData.tile || 1;
    if (tile !== 1 && g.attributes.uv) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
    }
    let list = buckets.get(key);
    if (!list) { list = []; buckets.set(key, list); }
    list.push(g);
  }
  function flush(parent, name = 'batch', opts = {}) {
    for (const [key, list] of buckets) {
      const merged = list.length === 1 ? list[0] : mergeGeos(list);
      if (list.length > 1) for (let i = 0; i < list.length; i++) list[i].dispose();
      const mesh = new THREE_NS.Mesh(merged, M[key]);
      mesh.castShadow = opts.castShadow !== false;
      mesh.receiveShadow = opts.receiveShadow !== false;
      mesh.name = name + ':' + key;
      parent.add(mesh);
    }
    buckets.clear();
  }
  return { add, flush };
}

/* ═══════════════════════════════════════════════════════════════════════════
   viewer-vfx.html 3겹 노이즈 GLSL 화염 셰이더 (PR #757 그대로 재사용) + 가산 빔 셰이더
   ═══════════════════════════════════════════════════════════════════════════ */
const NOISE_GLSL = `
vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute3(vec3 x){ return mod289(((x * 34.0) + 1.0) * x); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute3( permute3( i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
float fbm3(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) { s += a * snoise(p); p = R * p * 2.03 + 7.1; a *= 0.5; }
  return s;
}
float fbm4(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { s += a * snoise(p); p = R * p * 2.03 + 7.1; a *= 0.5; }
  return s;
}
`;
const VERT_UV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

const FLAME_FRAG = NOISE_GLSL + `
uniform float uTime, uSeed, uPulse, uIntensity;
uniform vec3 uCore, uMid, uTip;
varying vec2 vUv;
void main(){
  vec2 uv = vUv;
  float x = uv.x * 2.0 - 1.0;
  float y = uv.y;
  float t = uTime;
  vec2 p = vec2(x * 1.55 + uSeed, y * 2.15 - t * 1.15 + uSeed * 2.3);
  float w1 = fbm3(p + vec2(0.0, -t * 0.55));
  float w2 = snoise(p + vec2(7.1, 4.3) + vec2(-t * 0.35, 0.0));
  vec2 pw = p + vec2(w1 * 1.45 + x * 0.55 * (1.0 - y), w2 * 0.95);
  float n1 = fbm4(pw * 1.55 + 3.7);
  float n2 = snoise(pw * 3.6 + 13.1);
  float taper = mix(1.0, 0.05, pow(y, 0.92));
  float width = taper * (0.60 + 0.42 * (n1 * 0.5 + 0.5) + 0.22 * n2 + 0.16 * w1);
  float d = abs(x) / max(width, 0.02);
  float body = 1.0 - smoothstep(0.55, 1.12, d + y * 0.35 * n1);
  float topFade = 1.0 - smoothstep(0.50, 0.98, y + 0.33 * n1 + 0.16 * w2);
  float baseFade = smoothstep(0.0, 0.075, y);
  float alpha = clamp(body * topFade * baseFade, 0.0, 1.0);
  float coreMask = exp(-d * d * 1.6);
  float heat = coreMask * (1.0 - 0.72 * y) + n1 * 0.16 + n2 * 0.08 - 0.05;
  heat = clamp(heat, 0.0, 1.0);
  vec3 col = mix(uTip, uMid, smoothstep(0.04, 0.42, heat));
  col = mix(col, uCore, smoothstep(0.52, 0.92, heat));
  float flick = uPulse * (0.86 + 0.28 * (n1 * 0.5 + 0.5));
  gl_FragColor = vec4(col * uIntensity * flick, alpha);
}`;

const FIRE_LAYERS = [
  { key: 'outer', seed: 1.3, intensity: 0.88, core: 0xff8f30, mid: 0xdd3c0c, tip: 0x640e04 },
  { key: 'mid', seed: 4.7, intensity: 0.98, core: 0xffc64e, mid: 0xf56e14, tip: 0xa81f06 },
  { key: 'core', seed: 8.1, intensity: 1.12, core: 0xfff0bf, mid: 0xffcf50, tip: 0xff8418 }
];
const FLAME_DIMS = [[1.46, 1.70], [1.06, 1.34], [0.64, 0.98]];

function makeCrossedPlanesGeometry(THREE, w, h, planes = 3) {
  const pos = [], uv = [], idx = [];
  const n = planes;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    const base = pos.length / 3;
    const hw = w * 0.5;
    const pts = [[-hw, 0], [hw, 0], [hw, h], [-hw, h]];
    for (const q of pts) pos.push(q[0] * ca, q[1], -q[0] * sa);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** 3겹 노이즈 화염 스택 — 반환 { group, mats } (매 프레임 uniforms.uTime 갱신) */
function makeFlameStack(THREE, scale = 1) {
  const grp = new THREE.Group();
  grp.name = 'FlameStack3Layer';
  const mats = [];
  for (let i = 0; i < 3; i++) {
    const cfg = FIRE_LAYERS[i];
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSeed: { value: cfg.seed }, uPulse: { value: 1 },
        uIntensity: { value: cfg.intensity },
        uCore: { value: new THREE.Color(cfg.core) }, uMid: { value: new THREE.Color(cfg.mid) }, uTip: { value: new THREE.Color(cfg.tip) }
      },
      vertexShader: VERT_UV,
      fragmentShader: FLAME_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    mats.push(mat);
    const mesh = new THREE.Mesh(makeCrossedPlanesGeometry(THREE, FLAME_DIMS[i][0] * scale, FLAME_DIMS[i][1] * scale, 3), mat);
    mesh.renderOrder = 2 + i;
    mesh.frustumCulled = false;
    grp.add(mesh);
  }
  return { group: grp, mats };
}

/** 부피감 있는 황금빛 햇빛 기둥 셰이더 (가산 · 부드러운 가장자리 · 흔들리는 먼지결) */
const BEAM_FRAG = NOISE_GLSL + `
uniform float uTime, uOpacity, uSeed;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  float u = vUv.x;   // 0 = 창문, 1 = 바닥 끝
  float v = vUv.y;   // 창 폭 방향
  float edge = smoothstep(0.0, 0.16, v) * smoothstep(1.0, 0.84, v);
  float nearFade = smoothstep(0.0, 0.05, u);
  float farFade = 1.0 - smoothstep(0.52, 1.0, u);
  float n = 0.72 + 0.28 * fbm3(vec2(v * 2.4 + uSeed, u * 2.2 - uTime * 0.08));
  float streak = 0.82 + 0.18 * snoise(vec2(v * 9.0 + 1.3, u * 1.4 - uTime * 0.05 + uSeed));
  float a = edge * nearFade * farFade * n * streak * uOpacity;
  gl_FragColor = vec4(uColor * a, a);
}`;

/** 편지에서 피어오르는 금빛 실오라기 (가산 · 위로 갈수록 부드럽게 사라짐) */
const LETTER_BEAM_FRAG = NOISE_GLSL + `
uniform float uTime, uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  float u = vUv.x * 2.0 - 1.0;
  float h = vUv.y;
  float edge = smoothstep(1.0, 0.25, abs(u));
  float fade = pow(1.0 - h, 1.7) * smoothstep(0.0, 0.06, h);
  float n = 0.7 + 0.3 * fbm3(vec2(u * 1.8 + 2.0, h * 2.6 - uTime * 0.35));
  float a = edge * fade * n * uOpacity;
  gl_FragColor = vec4(uColor * a, a);
}`;

/* ═══════════════════════════════════════════════════════════════════════════
   작은 소품 헬퍼 — 화분 · 촛대 · 머그 · 책 · 서가 책 · 의자
   ═══════════════════════════════════════════════════════════════════════════ */
function addPottedHerb(ctx, b, x, y, z, scale = 1, kind = 0) {
  const { rng } = ctx;
  const pot = latheGeo([[0.0, 0.0], [0.062, 0.0], [0.085, 0.045], [0.098, 0.115], [0.105, 0.132], [0.09, 0.132], [0.082, 0.12]], 12);
  b.add(kind % 2 ? 'clay' : 'clayDark', pot, m4(x, y, z, 0, rng() * 6.28, 0, scale, scale, scale));
  b.add('char', cylMGeo(0.078 * scale, 0.078 * scale, 0.012 * scale, 10), m4(x, y + 0.118 * scale, z));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rng() * 0.9;
    const h = (0.13 + rng() * 0.1) * scale;
    const lx = x + Math.cos(a) * 0.035 * scale, lz = z + Math.sin(a) * 0.035 * scale;
    b.add('herb', cylMGeo(0.006 * scale, 0.008 * scale, h, 5), m4(lx, y + 0.12 * scale + h / 2, lz, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35));
    const leaf = icoGeo(0.034 * scale, 0);
    b.add('herb', leaf, m4(lx + Math.cos(a) * 0.05 * scale, y + 0.12 * scale + h, lz + Math.sin(a) * 0.05 * scale, rng(), rng() * 6, rng(), 1.3, 0.75, 1.0));
    if (i % 2 === 0) b.add('flowerY', sphereGeo(0.014 * scale, 6, 4), m4(lx + Math.cos(a) * 0.065 * scale, y + 0.14 * scale + h, lz + Math.sin(a) * 0.065 * scale));
  }
}

/** 양초 한 자루 촛대 (황동 접시 + 촛농) — 불꽃 스프라이트는 addFlameSprite 로 별도 */
function addCandleStick(ctx, b, x, y, z, scale = 1) {
  const brass = latheGeo([[0.0, 0], [0.062, 0], [0.066, 0.012], [0.03, 0.02], [0.018, 0.05], [0.014, 0.075], [0.045, 0.085], [0.05, 0.095], [0.02, 0.1], [0.0, 0.1]], 12);
  b.add('brass', brass, m4(x, y, z, 0, ctx.rng() * 6, 0, scale, scale, scale));
  const waxH = 0.105 * scale;
  b.add('wax', cylMGeo(0.021 * scale, 0.024 * scale, waxH, 9), m4(x, y + 0.1 * scale + waxH / 2, z));
  b.add('wax', sphereGeo(0.026 * scale, 7, 5), m4(x, y + 0.1 * scale + waxH * 0.4, z + 0.012 * scale, 0, 0, 0.3, 1, 1.3, 0.7));
  return { flameY: y + 0.1 * scale + waxH + 0.03 * scale, flameX: x, flameZ: z };
}

function addMug(ctx, b, x, y, z, ry = 0, matKey = 'ceramic') {
  b.add(matKey, cylMGeo(0.046, 0.04, 0.11, 12), m4(x, y + 0.055, z, 0, ry));
  b.add(matKey, cylMGeo(0.049, 0.049, 0.012, 12), m4(x, y + 0.106, z, 0, ry));
  const h = torusGeo(0.032, 0.009, 6, 12, Math.PI * 1.25);
  b.add(matKey, h, m4(x + Math.cos(ry) * 0.052, y + 0.06, z - Math.sin(ry) * 0.052, 0, ry + Math.PI / 2, -0.4));
  b.add('gold', cylMGeo(0.037, 0.037, 0.008, 12), m4(x, y + 0.102, z, 0, ry));
}

function addBookFlat(ctx, b, x, y, z, w = 0.24, d = 0.32, h = 0.05, ry = 0, coverKey = 'leather') {
  b.add(coverKey, bevelBoxGeo(w, h, d, 0.012, 2), m4(x, y + h / 2, z, 0, ry));
  b.add('parchment', bevelBoxGeo(w - 0.022, h - 0.02, d - 0.024, 0.006, 1), m4(x + 0.012 * Math.cos(ry), y + h / 2, z - 0.012 * Math.sin(ry), 0, ry));
  b.add('brass', bevelBoxGeo(0.022, h + 0.006, 0.075, 0.006, 1), m4(x + (w / 2 - 0.012) * Math.cos(ry), y + h / 2, z - (w / 2 - 0.012) * Math.sin(ry), 0, ry));
}

/** 서가에 꽂힌 책 — 책등(+z)이 방을 본다. 좌표는 로컬(중심x, 책꽂이 바닥 y, 책등 앞면 z) */
function addShelfBook(b, base, x, y0, zFront, w, h, d, matKey, lean = 0, band = 0) {
  const g = lean ? mm(base, m4(x, y0 + h / 2 + Math.abs(Math.sin(lean)) * w * 0.5, zFront - d / 2, 0, 0, lean)) : mm(base, m4(x, y0 + h / 2, zFront - d / 2));
  b.add(matKey, boxM(w, h, d), g);
  // 페이지 블록 (표지 안쪽으로 살짝 들어간 종이 몸통)
  b.add('parchment', boxM(w - 0.012, h - 0.024, d - 0.016), g);
  if (band) {
    for (const f of [0.2, 0.8]) b.add(band === 2 ? 'gold' : 'brass', boxM(w + 0.004, 0.011, 0.006), mm(base, m4(x, y0 + h * f, zFront - 0.002)));
    if (band === 2) b.add('brass', boxM(w * 0.5, 0.05, 0.005), mm(base, m4(x, y0 + h * 0.5, zFront - 0.002)));
  }
}

/** 촌장·방문객용 참나무 의자 — 가죽 방석 · 등받이(높은 등받이 옵션) */
function addChair(ctx, b, x, z, ry, opts = {}) {
  const base = m4(x, 0, z, 0, ry, 0);
  const hb = opts.highBack ? 0.98 : 0.62;      // 등받이 패드 높이
  const seatY = 0.47, seatW = 0.50, seatD = 0.48;
  const wood = opts.darkWood ? 'oakDark' : 'oak';
  // 다리 4 + 앞·뒤 당김대
  for (const [lx, lz] of [[-0.21, -0.19], [0.21, -0.19], [-0.21, 0.19], [0.21, 0.19]]) {
    b.add(wood, cylMGeo(0.03, 0.036, seatY, 10), mm(base, m4(lx, seatY / 2, lz)));
    b.add('oakDark', sphereGeo(0.04, 8, 6), mm(base, m4(lx, 0.035, lz)));
  }
  b.add('oakDark', bevelBoxGeo(seatW - 0.06, 0.045, 0.04, 0.012, 2), mm(base, m4(0, 0.2, 0.19)));
  b.add('oakDark', bevelBoxGeo(seatW - 0.06, 0.045, 0.04, 0.012, 2), mm(base, m4(0, 0.2, -0.19)));
  // 좌판 틀 + 가죽 방석
  b.add('oakDark', slabGeo(seatW, seatD, 0.055, 0.06, 0.016, 2), mm(base, m4(0, seatY - 0.02, 0)));
  const cush = opts.leather || 'leatherGreen';
  b.add(cush, slabGeo(seatW - 0.07, seatD - 0.07, 0.07, 0.07, 0.028, 3), mm(base, m4(0, seatY + 0.04, 0)));
  for (const [nx, nz] of [[-0.205, 0.18], [0.205, 0.18], [-0.205, -0.18], [0.205, -0.18]]) b.add('brass', sphereGeo(0.014, 6, 5), mm(base, m4(nx, seatY + 0.005, nz)));
  // 등받이 기둥 2 + 윗대 + 패드
  const tilt = -0.09;
  for (const sx of [-1, 1]) {
    b.add(wood, bevelBoxGeo(0.05, hb + 0.34, 0.05, 0.014, 2), mm(base, m4(sx * 0.215, seatY + (hb + 0.34) / 2, -0.215 - (hb + 0.34) * 0.045, tilt, 0, 0)));
  }
  const topY = seatY + hb + 0.22;
  b.add('oakDark', bevelBoxGeo(0.52, 0.09, 0.07, 0.024, 2), mm(base, m4(0, topY, -0.215 - hb * 0.06 - 0.075, tilt, 0, 0)));
  b.add('brass', bevelBoxGeo(0.14, 0.14, 0.02, 0.014, 1), mm(base, m4(0, topY - 0.04, -0.215 - hb * 0.06 - 0.04, tilt, 0, Math.PI / 4)));
  b.add(cush, bevelBoxGeo(0.34, hb - 0.08, 0.06, 0.028, 2), mm(base, m4(0, seatY + 0.08 + hb / 2, -0.20 - hb * 0.035, tilt, 0, 0)));
  for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) b.add('brass', sphereGeo(0.012, 6, 5), mm(base, m4(sx * 0.152, seatY + 0.12 + i * (hb - 0.08) / 4, -0.168 - (seatY + 0.12 + i * (hb - 0.08) / 4 - seatY) * 0.09)));
  // 팔걸이
  for (const sx of [-1, 1]) {
    b.add(wood, bevelBoxGeo(0.055, 0.045, 0.46, 0.014, 2), mm(base, m4(sx * 0.255, 0.69, -0.02)));
    b.add(wood, cylMGeo(0.026, 0.03, 0.22, 9), mm(base, m4(sx * 0.255, 0.575, 0.175)));
    b.add('brass', sphereGeo(0.032, 8, 6), mm(base, m4(sx * 0.255, 0.725, 0.19)));
    b.add(wood, cylMGeo(0.022, 0.026, 0.19, 8), mm(base, m4(sx * 0.255, 0.575, -0.19)));
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   1) 건축 — 기단 · 널빤지 바닥 · 반목조(플라스터+목골) 벽 4면 · 천장 들보 · 창 · 문 · 문턱 매트
   ═══════════════════════════════════════════════════════════════════════════ */
function wallFrame(axis, at, sign) {
  // axis 'x': 벽이 x축을 따라감(북/남벽) · axis 'z': z축을 따라감(서/동벽)
  const isX = axis === 'x';
  return {
    isX,
    wp(u, y, n) { return isX ? [u, y, at + sign * n] : [at + sign * n, y, u]; },
    pose(u, y, n) { const p = isX ? [u, y, at + sign * n] : [at + sign * n, y, u]; return isX ? m4(p[0], p[1], p[2]) : m4(p[0], p[1], p[2], 0, Math.PI / 2, 0); }
  };
}

function buildTimberWall(ctx, key, opts) {
  const R = ROOM, b = ctx.wallB[key], wf = wallFrame(opts.axis, opts.at, opts.sign);
  const H = R.height, L = opts.u1 - opts.u0, uc = (opts.u0 + opts.u1) / 2;
  const SILL = R.sillTop, CEIL = R.ceilBottom, RAIL = R.railY, RT = R.railT;
  const POST_W = 0.17, POST_D = 0.20;
  const openings = opts.openings || [];

  // 벽 상자 1개 — u = 벽 길이 방향 중심, y = 높이 중심, n = 벽 중심에서 실내쪽 법선 오프셋
  function box(mat, u, y, n, du, dy, dn, bevel, seg) {
    const bv = bevel === undefined ? Math.min(0.024, du * 0.24, dy * 0.24, dn * 0.4) : bevel;
    b.add(mat, bevelBoxGeo(du, dy, dn, bv, seg === undefined ? 2 : seg), wf.pose(u, y, n));
  }
  // 돌 기단(플린스)
  box('flagDark', uc, R.plinthH / 2 - 0.02, 0.075, L, R.plinthH + 0.04, 0.34, 0.03, 2);
  box('flag', uc, R.plinthH + 0.012, 0.09, L, 0.03, 0.30, 0.012, 1);
  // 하부 수평 들보(창대 들보) · 상부 수평 들보(천장 들보)
  box('beam', uc, SILL - R.sillH / 2, 0.055, L, R.sillH, 0.26, 0.024, 2);
  box('beam', uc, H - R.topH / 2, 0.055, L, R.topH, 0.28, 0.026, 2);
  box('beamDark', uc, H - R.topH - 0.035, 0.07, L, 0.07, 0.24, 0.016, 1);

  // 기둥(포스트)
  const posts = opts.posts;
  for (let i = 0; i < posts.length; i++) {
    const u = posts[i];
    const hPost = CEIL - SILL;
    box(i % 2 ? 'beam' : 'beamDark', u, SILL + hPost / 2, 0.06, POST_W, hPost, POST_D, 0.026, 2);
    // 기둥 밑·위 깎은 장식 (코벨)
    box('beam', u, SILL + 0.045, 0.085, POST_W + 0.06, 0.075, POST_D + 0.03, 0.02, 1);
    box('beam', u, CEIL - 0.045, 0.085, POST_W + 0.06, 0.075, POST_D + 0.03, 0.02, 1);
  }

  // 플라스터 패널 — 기둥 사이 갭을 채운다(개구부는 비워둠)
  const gaps = [];
  for (let i = 0; i < posts.length - 1; i++) gaps.push([posts[i] + POST_W / 2, posts[i + 1] - POST_W / 2]);
  function panel(u0, u1, y0, y1) {
    const du = u1 - u0, dy = y1 - y0;
    if (du < 0.03 || dy < 0.03) return;
    box('plaster', (u0 + u1) / 2, (y0 + y1) / 2, 0.0, du, dy, 0.12, 0.006, 1);
  }
  function rail(u0, u1) {
    const du = u1 - u0;
    if (du < 0.04) return;
    box('beam', (u0 + u1) / 2, RAIL, 0.045, du, RT, 0.17, 0.018, 1);
  }
  for (let gi = 0; gi < gaps.length; gi++) {
    const [ga, gb] = gaps[gi];
    const op = openings.find(o => o.u0 < gb - 0.02 && o.u1 > ga + 0.02);
    // 열린 구간의 좌우 보조 패널 조각
    let cuts = [[ga, gb, op || null]];
    if (op) {
      cuts = [];
      if (op.u0 > ga + 0.02) cuts.push([ga, op.u0, null]);
      cuts.push([Math.max(ga, op.u0), Math.min(gb, op.u1), op]);
      if (op.u1 < gb - 0.02) cuts.push([op.u1, gb, null]);
    }
    for (const [ca, cb, o] of cuts) {
      if (!o) {
        panel(ca, cb, SILL, RAIL - RT / 2);
        panel(ca, cb, RAIL + RT / 2, CEIL);
        rail(ca, cb);
      } else {
        // 개구부 위·아래 남는 플라스터
        if (o.y0 > SILL + 0.02) {
          if (o.y0 > RAIL + RT / 2 + 0.02) { panel(ca, cb, SILL, RAIL - RT / 2); panel(ca, cb, RAIL + RT / 2, o.y0); rail(ca, cb); }
          else if (o.y0 < RAIL - RT / 2 - 0.02) { panel(ca, cb, SILL, o.y0); }
          else { panel(ca, cb, SILL, o.y0); }
        }
        if (o.y1 < CEIL - 0.02) {
          if (o.y1 < RAIL - RT / 2 - 0.02) { panel(ca, cb, o.y1, RAIL - RT / 2); panel(ca, cb, RAIL + RT / 2, CEIL); rail(ca, cb); }
          else if (o.y1 > RAIL + RT / 2 + 0.02) { panel(ca, cb, o.y1, CEIL); }
          else { panel(ca, cb, o.y1, CEIL); }
        }
      }
    }
  }

  // 대각 버팀목(상부 밴드) — 짝수 갭마다 좌우 번갈아
  for (let gi = 0; gi < gaps.length; gi++) {
    const [ga, gb] = gaps[gi];
    const op = openings.find(o => o.u0 < gb - 0.02 && o.u1 > ga + 0.02);
    if (op) continue;
    const w = gb - ga;
    if (w < 0.42) continue;
    const yA = RAIL + RT / 2 + 0.07, yB = CEIL - 0.07;
    const flip = gi % 2;
    const uA = flip ? gb - 0.06 : ga + 0.06, uB = flip ? ga + 0.06 : gb - 0.06;
    const p1 = wf.wp(uA, yA, 0.055), p2 = wf.wp(uB, yB, 0.055);
    const len = beamBetweenLen(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    b.add('beam', bevelBoxGeo(len, 0.10, 0.15, 0.02, 2), beamBetweenMatrix(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]));
  }
}

function buildArchitecture(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const R = ROOM;

  /* ── 기단 석조 + 주변 디오라마 바닥(검은 허공 방지) ── */
  B.add('flagDark', bevelBoxGeo(9.24, 0.34, 8.04, 0.05, 2), m4(0, -0.235, 0));
  B.add('stoneCore', bevelBoxGeo(9.40, 0.10, 8.20, 0.03), m4(0, -0.44, 0));
  B.add('underFloor', boxM(8.06, 0.05, 6.86), m4(0, -0.058, 0));
  {
    const bg = new THREE.CircleGeometry(11.5, 48);
    bg.rotateX(-Math.PI / 2);
    B.add('backdrop', bg, m4(0, -0.492, 0));
  }

  /* ── 널빤지 바닥 — 13줄(엇갈린 이음), 판마다 톤·결 이동 ── */
  const rows = 13, zStart = -3.22, rowW = 6.44 / rows;
  for (let r = 0; r < rows; r++) {
    const zc = zStart + r * rowW;
    const wPlank = rowW - 0.012;
    const j = r % 2 === 0
      ? [-3.84, -1.95 + (rng() - 0.5) * 0.6, 0.15 + (rng() - 0.5) * 0.6, 1.95 + (rng() - 0.5) * 0.5, 3.84]
      : [-3.84, -0.95 + (rng() - 0.5) * 0.6, 1.05 + (rng() - 0.5) * 0.6, 2.95 + (rng() - 0.5) * 0.4, 3.84];
    for (let s = 0; s < 4; s++) {
      const xa = j[s] + (s > 0 ? 0.007 : 0), xb = j[s + 1] - (s < 3 ? 0.007 : 0);
      const w = xb - xa;
      if (w < 0.15) continue;
      const key = ['floorA', 'floorB', 'floorC'][(r * 3 + s * 2 + (rng() < 0.5 ? 1 : 0)) % 3];
      const yTop = (rng() - 0.5) * 0.0032;
      B.add(key, boxM(w, 0.06, wPlank), m4((xa + xb) / 2, yTop - 0.03, zc + rowW / 2), [rng() * 4, rng() * 4, 1, 1]);
    }
  }

  /* ── 반목조 벽 4면 ── */
  const W = R.window, D = R.door;
  buildTimberWall(ctx, 'north', {
    axis: 'x', at: R.minZ, sign: 1, u0: R.minX, u1: R.maxX,
    posts: [-3.915, -2.80, -1.68, -0.56, 0.56, 1.68, 2.80, 3.915]
  });
  buildTimberWall(ctx, 'south', {
    axis: 'x', at: R.maxZ, sign: -1, u0: R.minX, u1: R.maxX,
    posts: [-3.915, -2.80, -1.68, -0.56, 0.56, 1.68, 2.80, 3.915]
  });
  buildTimberWall(ctx, 'west', {
    axis: 'z', at: R.minX, sign: 1, u0: R.minZ, u1: R.maxZ,
    posts: [-3.315, -2.20, -1.08, W.z0 - 0.085, W.z1 + 0.085, 2.35, 3.315],
    openings: [{ u0: W.z0, u1: W.z1, y0: W.y0, y1: W.y1 }]
  });
  buildTimberWall(ctx, 'east', {
    axis: 'z', at: R.maxX, sign: -1, u0: R.minZ, u1: R.maxZ,
    posts: [-3.315, -2.20, -1.08, 0.04, D.z0 - 0.085, D.z1 + 0.085, 3.315],
    openings: [{ u0: D.z0, u1: D.z1, y0: 0.0, y1: D.h }]
  });

  /* ── 천장 — 장선 6 + 큰 가로보(등롱 걸이) + 곁버팀대 (카메라가 방 밖이면 숨김) ── */
  const CB = ctx.ceilB;
  for (const x of [-3.25, -1.95, -0.65, 0.65, 1.95, 3.25]) {
    const r = 0.085;
    CB.add('beam', cylMGeo(r, r, 7.0, 10), m4(x, 3.25, 0, Math.PI / 2, 0, 0));
    CB.add('beamDark', discGeo(r, 10), m4(x, 3.25, 3.505, 0, 0, rng() * 6));
    CB.add('beamDark', discGeo(r, 10), m4(x, 3.25, -3.505, 0, Math.PI, rng() * 6));
  }
  for (const z of [-1.4, 1.5]) {
    CB.add('beam', cylMGeo(0.065, 0.065, 8.1, 10), m4(0, 3.34, z, 0, 0, Math.PI / 2));
  }
  // 큰 가로보 (등롱을 거는 자리) + 곡선 곁버팀대
  CB.add('beam', cylMGeo(0.105, 0.105, 8.2, 12), m4(0, 3.02, 0.35, 0, 0, Math.PI / 2));
  CB.add('beamDark', discGeo(0.105, 12), m4(4.12, 3.02, 0.35, 0, Math.PI / 2, rng() * 6));
  CB.add('beamDark', discGeo(0.105, 12), m4(-4.12, 3.02, 0.35, 0, -Math.PI / 2, rng() * 6));
  for (const sx of [-1, 1]) {
    CB.add('beamDark', bevelBoxGeo(0.095, 0.56, 0.095, 0.02), m4(sx * 3.30, 2.80, 0.35, 0, 0, sx * 0.62));
    CB.add('beamDark', bevelBoxGeo(0.10, 0.10, 0.26, 0.02), m4(sx * 3.50, 2.92, 0.35));
  }
  // 도리 2겹 (벽 상단을 따라 도는 수평 목재)
  for (const z of [-1.4, 1.5]) {
    CB.add('beamDark', bevelBoxGeo(0.16, 0.14, 0.16, 0.02), m4(-3.55, 3.0, z));
    CB.add('beamDark', bevelBoxGeo(0.16, 0.14, 0.16, 0.02), m4(3.55, 3.0, z));
  }

  buildWindow(ctx);
  buildDoor(ctx);
}

/* ── 서벽 높은 격자 창 (3×4 칸) + 커튼 + 창턱 소품 ── */
function buildWindow(ctx) {
  const R = ROOM, W = R.window, wb = ctx.wallB.west;
  const THREE = ctx.THREE;
  const zc = (W.z0 + W.z1) / 2, wW = W.z1 - W.z0, hW = W.y1 - W.y0, yc = (W.y0 + W.y1) / 2;
  const xw = R.minX;
  // 바깥 창틀(깊은 목재 창살대)
  wb.add('beam', bevelBoxGeo(0.34, 0.12, wW + 0.34, 0.024, 2), m4(xw + 0.02, W.y0 - 0.06, zc));
  wb.add('beam', bevelBoxGeo(0.34, 0.13, wW + 0.34, 0.024, 2), m4(xw + 0.02, W.y1 + 0.065, zc));
  wb.add('beam', bevelBoxGeo(0.34, hW + 0.02, 0.13, 0.024, 2), m4(xw + 0.02, yc, W.z0 - 0.065));
  wb.add('beam', bevelBoxGeo(0.34, hW + 0.02, 0.13, 0.024, 2), m4(xw + 0.02, yc, W.z1 + 0.065));
  // 안쪽 창틀 마감 + 두툼한 창턱 선반
  wb.add('oak', bevelBoxGeo(0.20, 0.065, wW + 0.46, 0.02, 2), m4(xw + 0.14, W.y0 + 0.032, zc));
  wb.add('oak', bevelBoxGeo(0.085, 0.15, wW + 0.42, 0.02), m4(xw + 0.15, W.y1 + 0.085, zc));
  wb.add('oak', bevelBoxGeo(0.085, hW + 0.12, 0.14, 0.02), m4(xw + 0.15, yc + 0.04, W.z0 - 0.07));
  wb.add('oak', bevelBoxGeo(0.085, hW + 0.12, 0.14, 0.02), m4(xw + 0.15, yc + 0.04, W.z1 + 0.07));
  wb.add('oakDark', bevelBoxGeo(0.075, 0.12, wW + 0.46, 0.018), m4(xw + 0.145, W.y0 - 0.09, zc));
  // 격자살 — 세로 2 · 가로 3 (3×4 = 12칸)
  for (const dz of [-wW / 6, wW / 6]) wb.add('beam', bevelBoxGeo(0.07, hW, 0.06, 0.014, 2), m4(xw + 0.035, yc, zc + dz));
  for (const dy of [-hW / 4, 0, hW / 4]) wb.add('beam', bevelBoxGeo(0.07, 0.055, wW, 0.014, 2), m4(xw + 0.035, yc + dy, zc));
  // 유리(황금빛 하늘 발광 패널)
  const gMat = new THREE.MeshBasicMaterial({ map: ctx.T.glassGlow, side: THREE.DoubleSide, color: 0xffffff, toneMapped: false });
  gMat.name = 'windowGlassGlow';
  ctx.registry.mats.push(gMat);
  const glass = new THREE.Mesh(planeXYGeo(wW, hW), gMat);
  glass.position.set(xw - 0.085, yc, zc);
  glass.rotation.y = Math.PI / 2;
  glass.name = 'WindowGlass';
  ctx.wallGroups.west.add(glass);
  // 창턱 소품 — 화분 2 · 청동 소천구
  addPottedHerb(ctx, wb, xw + 0.15, W.y0 + 0.065, zc - 0.56, 0.95, 0);
  addPottedHerb(ctx, wb, xw + 0.15, W.y0 + 0.065, zc + 0.56, 0.82, 1);
  { // 작은 청동 천구(armillary)
    const gx = xw + 0.15, gy = W.y0 + 0.065, gz = zc + 0.02;
    wb.add('brass', latheGeo([[0, 0], [0.06, 0], [0.065, 0.012], [0.02, 0.028], [0.016, 0.06], [0.0, 0.06]], 12), m4(gx, gy, gz));
    wb.add('brass', torusGeo(0.075, 0.008, 6, 22), m4(gx, gy + 0.135, gz, 0, 0, 0.5));
    wb.add('brass', torusGeo(0.075, 0.007, 6, 22), m4(gx, gy + 0.135, gz, Math.PI / 2, 0, 0));
    wb.add('gold', sphereGeo(0.028, 10, 7), m4(gx, gy + 0.135, gz));
  }
  // 커튼 — 좌우 양쪽 겹친 주름 + 금빛 끈 (진홍)
  for (const s of [-1, 1]) {
    const zEdge = s < 0 ? W.z0 - 0.20 : W.z1 + 0.20;
    for (let i = 0; i < 4; i++) {
      const dzz = zEdge + s * (i - 1.5) * 0.062;
      const wob = (i % 2 ? 0.018 : -0.01);
      wb.add('clothRed', cylMGeo(0.05, 0.062, hW + 0.46, 8), m4(xw + 0.245 + wob, yc + 0.03, dzz));
    }
    wb.add('gold', torusGeo(0.075, 0.016, 6, 14), m4(xw + 0.24, yc - 0.26, zEdge));
  }
  // 커튼 봉 + 황동 링
  wb.add('ironDark', cylMGeo(0.02, 0.02, wW + 0.78, 8), m4(xw + 0.24, W.y1 + 0.20, zc, Math.PI / 2, 0, 0));
  for (const s of [-1, 1]) wb.add('brass', sphereGeo(0.04, 8, 6), m4(xw + 0.24, W.y1 + 0.20, zc + s * (wW / 2 + 0.40)));
}

/* ── 동벽 출입문 — 견고한 참나무 문틀 + 철제 경첩 문 + 문턱 매트 ── */
function buildDoor(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const R = ROOM, D = R.door, eb = ctx.wallB.east;
  const zc = (D.z0 + D.z1) / 2, wD = D.z1 - D.z0;
  const xe = R.maxX;
  // 문틀 기둥·상인방·문지방
  eb.add('beam', bevelBoxGeo(0.22, D.h + 0.06, 0.15, 0.026, 2), m4(xe - 0.01, (D.h + 0.06) / 2 + 0.02, D.z0 - 0.075));
  eb.add('beam', bevelBoxGeo(0.22, D.h + 0.06, 0.15, 0.026, 2), m4(xe - 0.01, (D.h + 0.06) / 2 + 0.02, D.z1 + 0.075));
  eb.add('beam', bevelBoxGeo(0.26, 0.17, wD + 0.36, 0.026, 2), m4(xe - 0.02, D.h + 0.085, zc));
  eb.add('beamDark', bevelBoxGeo(0.40, 0.055, wD + 0.16, 0.018, 2), m4(xe - 0.02, 0.032, zc));
  /* ── #50 문짝(널빤지 4장 + 띠장 + 경첩·고리 손잡이·못) — 별도 피벗(경첩 z0)으로 분리해 열고 닫을 때 스윙한다 ── */
  const HX = xe + 0.05, HZ = D.z0 + 0.04;
  const leaf = new THREE.Group(); leaf.name = 'ChiefDoorLeaf';
  leaf.position.set(HX, 0, HZ);
  ctx.groups.main.add(leaf);
  ctx.doorLeaf = leaf; ctx.doorHinge = { x: HX, z: HZ };
  const lb = createBatch(M);
  const plankKeys = ['oak', 'oakDark', 'oak', 'oakPale'];
  for (let i = 0; i < 4; i++) {
    const z = D.z0 + 0.14 + i * (wD - 0.03) / 4;
    lb.add(plankKeys[i], bevelBoxGeo(0.062, D.h - 0.16, (wD - 0.04) / 4, 0.016, 2), m4(xe + 0.05 - HX, (D.h - 0.16) / 2 + 0.05, z - HZ), [rng() * 3, rng() * 3, 1, 1]);
  }
  for (const yy of [0.45, 1.72]) {
    lb.add('oakDark', bevelBoxGeo(0.052, 0.15, wD - 0.04, 0.018, 2), m4(xe + 0.005 - HX, yy, zc - HZ));
    // 철제 경첩 띠 (안쪽 면) + 황동 못
    lb.add('iron', bevelBoxGeo(0.022, 0.085, 0.78, 0.008, 1), m4(xe - 0.022 - HX, yy, D.z0 + 0.46 - HZ));
    lb.add('iron', cylMGeo(0.029, 0.029, 0.13, 10), m4(xe + 0.02 - HX, yy, D.z0 + 0.04 - HZ));
    for (const zz of [D.z0 + 0.16, D.z0 + 0.44, D.z0 + 0.72, D.z0 + 0.96]) lb.add('brass', sphereGeo(0.0135, 6, 5), m4(xe - 0.036 - HX, yy, zz - HZ));
  }
  // 철제 고리 손잡이 + 백플레이트
  lb.add('iron', bevelBoxGeo(0.028, 0.20, 0.11, 0.012, 2), m4(xe - 0.005 - HX, 1.06, D.z1 - 0.17 - HZ));
  lb.add('iron', torusGeo(0.07, 0.016, 7, 16), m4(xe - 0.05 - HX, 1.02, D.z1 - 0.17 - HZ, 0, Math.PI / 2, 0));
  lb.add('iron', sphereGeo(0.027, 8, 6), m4(xe - 0.005 - HX, 1.11, D.z1 - 0.17 - HZ));
  // 문 전면 못 장식
  for (const yy of [0.24, 2.06]) for (let i = 0; i < 4; i++) lb.add('ironDark', sphereGeo(0.0135, 6, 5), m4(xe + 0.014 - HX, yy, D.z0 + 0.14 + i * (wD - 0.03) / 4 - HZ));
  lb.flush(leaf, 'chiefDoorLeaf');
  // 문틀 위 쇠못 장식
  eb.add('brass', sphereGeo(0.022, 7, 5), m4(xe - 0.13, D.h + 0.085, zc));

  // 문턱 발광 매트(바닥 그룹) + 문틈 빛샘 + 문 앞 빛웅덩이
  const matMesh = new THREE.Mesh(planeXZGeo(0.96, 1.32), M.mat);
  matMesh.position.set(xe - 0.62, 0.017, zc);
  matMesh.receiveShadow = true;
  matMesh.name = 'ThresholdMat';
  ctx.groups.main.add(matMesh);
  ctx.matMesh = matMesh;

  const leakMat = new THREE.MeshBasicMaterial({ color: 0xffb45e, transparent: true, opacity: 0.7, toneMapped: false });
  leakMat.name = 'doorLeak';
  ctx.registry.mats.push(leakMat);
  const leak = new THREE.Mesh(boxM(0.035, 0.022, 1.02), leakMat);
  leak.position.set(xe - 0.18, 0.07, zc);
  leak.name = 'DoorLeak';
  ctx.groups.main.add(leak);
  ctx.doorLeakMat = leakMat;

  const poolMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffb45e, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
  poolMat.name = 'doorGlowPool';
  ctx.registry.mats.push(poolMat);
  const pool = new THREE.Mesh(planeXZGeo(1.05, 1.7), poolMat);
  pool.position.set(xe - 0.36, 0.021, zc);
  pool.renderOrder = 3;
  pool.name = 'DoorGlowPool';
  ctx.groups.main.add(pool);
  ctx.doorPoolMat = poolMat;
}

/* ═══════════════════════════════════════════════════════════════════════════
   공용 소품 — 불꽃 스프라이트 · 문장 배너 지오메트리
   ═══════════════════════════════════════════════════════════════════════════ */
function addFlameSprite(ctx, x, y, z, scale = 0.12, color = 0xffcf7a, parent = null) {
  const THREE = ctx.THREE;
  const mat = new THREE.SpriteMaterial({ map: ctx.T.glow, color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  mat.name = 'candleFlame';
  ctx.registry.mats.push(mat);
  const s = new THREE.Sprite(mat);
  s.position.set(x, y, z);
  s.scale.set(scale * 1.5, scale * 2.5, 1);
  s.renderOrder = 4;
  s.name = 'CandleFlame';
  (parent || ctx.groups.main).add(s);
  const ph = x * 3.1 + z * 1.7 + y;
  ctx.updaters.push((dt, t) => {
    if (ctx.reducedMotion) return;
    const n = Math.sin(t * 11.3 + ph) * 0.5 + Math.sin(t * 7.1 + ph * 2.1) * 0.35 + Math.sin(t * 17.7 + ph * 0.6) * 0.15;
    s.scale.set(scale * 1.5 * (1 + n * 0.1), scale * 2.5 * (1 + n * 0.18), 1);
    mat.opacity = 0.82 + n * 0.14;
    s.position.x = x + n * 0.004;
  });
  return s;
}

function ringSlabGeo(w, d, h, r, band, bevel = 0.008) {
  const shape = roundedRectShape(w - 2 * bevel, d - 2 * bevel, Math.max(0.002, r - bevel));
  const hp = roundedRectShape(w - 2 * band, d - 2 * band, Math.max(0.002, r - band)).getPoints(12);
  shape.holes.push(new THREE_NS.Path(hp.slice().reverse()));
  const g = new THREE_NS.ExtrudeGeometry(shape, { depth: Math.max(0.002, h - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 6 });
  g.translate(0, 0, -Math.max(0.002, h - 2 * bevel) / 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

/* ═══════════════════════════════════════════════════════════════════════════
   2) 벽난로 — 강돌 아치 화구 · 3겹 GLSL 불꽃 · 맨틀 · 마을 문장 배너(돌 굴뚝 벽)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildHearth(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const H = ROOM.hearth, hx = H.x;

  /* ── 화덕 바닥 판석 + 앞 부뚜막 단 ── */
  B.add('flag', bevelBoxGeo(1.62, 0.15, 0.80, 0.03, 2), m4(hx, 0.075, -3.04));
  B.add('flag', slabGeo(2.16, 0.74, 0.055, 0.05, 0.018, 2), m4(hx, 0.0275, -2.38));
  B.add('flagDark', slabGeo(1.28, 0.62, 0.025, 0.03, 0.01, 1), m4(hx, 0.162, -3.06));

  /* ── 좌·우 돌 기둥 코어 (안쪽 개구부 -3.10..-2.00) ── */
  for (const cx of [H.x0 + 0.30, H.x1 - 0.30]) B.add('stoneCore', boxM(0.60, 1.36, H.depth - 0.02), m4(cx, 0.80, -3.11));
  /* ── 화덕 내부 그을린 돌 (뒤·좌·우·천정) ── */
  B.add('soot', boxM(1.16, 1.24, 0.10), m4(hx, 0.78, -3.35));
  B.add('soot', boxM(0.07, 1.24, 0.52), m4(H.openX0 + 0.02, 0.78, -3.08));
  B.add('soot', boxM(0.07, 1.24, 0.52), m4(H.openX1 - 0.02, 0.78, -3.08));
  B.add('soot', boxM(1.18, 0.08, 0.56), m4(hx, H.openY1 + 0.04, -3.08));

  /* ── 화덕 상부 돌벽(굴뚝 가슴) 코어 + 지붕 위 굴뚝대 ── */
  B.add('stoneCore', boxM(H.x1 - H.x0, 1.86, H.depth - 0.02), m4(hx, 2.36, -3.11));
  B.add('stoneCore', boxM(1.02, 0.86, 0.56), m4(hx, 3.74, -3.12));
  B.add('flagDark', bevelBoxGeo(1.20, 0.10, 0.68, 0.025, 2), m4(hx, 4.21, -3.12));
  B.add('clayDark', cylMGeo(0.16, 0.135, 0.30, 12), m4(hx, 4.41, -3.12));
  B.add('clayDark', cylMGeo(0.175, 0.175, 0.045, 12), m4(hx, 4.575, -3.12));
  B.add('char', cylMGeo(0.122, 0.122, 0.02, 10), m4(hx, 4.595, -3.12));

  /* ── 강돌 입체 클래딩 — 앞면에 실제 둥근 돌을 줄지어 얹는다 ── */
  const stoneKeys = ['stoneA', 'stoneB', 'stoneC', 'stoneD'];
  function cladFace(u0, u1, y0, y1, axis, at, dir) {
    let y = y0;
    while (y < y1 - 0.06) {
      const rowH = Math.min(0.16 + rng() * 0.03, y1 - y);
      let p = u0 + rng() * 0.025;
      while (p < u1 - 0.05) {
        const w = Math.min(0.17 + rng() * 0.14, u1 - p);
        if (w < 0.07) break;
        const cu = p + w / 2, cy = y + rowH / 2;
        const key = stoneKeys[Math.floor(rng() * 4)];
        const geo = icoGeo(0.5, 1);
        const dOff = 0.026 + rng() * 0.022;
        const spin = (rng() - 0.5) * 0.28;
        const uvS = [rng(), rng(), 0.42, 0.42];
        if (axis === 'z') B.add(key, geo, m4(cu, cy, at + dir * dOff, (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.45, spin, w * 1.03, rowH * 0.96, 0.15 + rng() * 0.05), uvS);
        else B.add(key, geo, m4(at + dir * dOff, cy, cu, spin, (rng() - 0.5) * 0.45, (rng() - 0.5) * 0.22, 0.15 + rng() * 0.05, rowH * 0.96, w * 1.03), uvS);
        p += w + 0.012;
      }
      y += rowH + 0.01;
    }
  }
  cladFace(H.x0 + 0.03, H.openX0 + 0.05, 0.17, 1.27, 'z', H.front, 1);   // 왼쪽 기둥 앞면(아치 어깨 위는 비워 둠)
  cladFace(H.openX1 - 0.05, H.x1 - 0.03, 0.17, 1.27, 'z', H.front, 1);   // 오른쪽 기둥 앞면
  cladFace(-3.32, -2.84, 0.17, 1.47, 'x', H.x1 - 0.01, 1);              // 오른쪽 기둥 옆면(방 중앙에서 보임)
  cladFace(H.x0 + 0.04, H.x1 - 0.04, 1.80, 3.24, 'z', H.front, 1);      // 굴뚝 가슴 앞면(맨틀 위)

  /* ── 화구 아치 · 곡석 문설주 ── */
  for (const cx of [H.openX0 - 0.05, H.openX1 + 0.05]) B.add('flagDark', bevelBoxGeo(0.13, 1.22, 0.22, 0.026, 2), m4(cx, 0.76, -2.86));
  const AR = 9;
  for (let i = 0; i < AR; i++) {
    const a = lerp(0.07, 0.93, i / (AR - 1)) * Math.PI;
    const px = hx + Math.cos(a) * 0.63, py = 1.33 + Math.sin(a) * 0.15;
    const key = i === Math.floor(AR / 2) ? 'flag' : (i % 2 ? 'flagDark' : 'flag');
    const sw = i === Math.floor(AR / 2) ? 0.20 : 0.165;
    B.add(key, bevelBoxGeo(sw, 0.175, 0.30, 0.026, 2), m4(px, py, -2.80, 0, 0, a - Math.PI / 2));
  }
  B.add('brass', bevelBoxGeo(0.08, 0.08, 0.024, 0.009, 2), m4(hx, 1.485, -2.655, 0, 0, Math.PI / 4));

  /* ── 맨틀(두꺼운 참나무 들보 + 선반 + 곡면 버팀대) ── */
  B.add('oak', bevelBoxGeo(2.56, 0.17, 0.94, 0.035, 2), m4(hx, 1.565, -2.70));
  B.add('oak', slabGeo(2.52, 0.88, 0.055, 0.035, 0.016, 2), m4(hx, 1.675, -2.72));
  for (const sx of [-1, 1]) {
    B.add('oakDark', bevelBoxGeo(0.15, 0.22, 0.38, 0.03, 2), m4(hx + sx * 1.08, 1.38, -2.46));
    B.add('oakDark', bevelBoxGeo(0.11, 0.11, 0.14, 0.025, 2), m4(hx + sx * 1.17, 1.485, -2.42));
  }
  for (const sx of [-1, 1]) {
    B.add('iron', bevelBoxGeo(0.03, 0.2, 0.05, 0.01), m4(hx + sx * 0.55, 1.38, -2.27));
    B.add('iron', torusGeo(0.05, 0.012, 6, 12, Math.PI * 1.2), m4(hx + sx * 0.55, 1.39, -2.24, 0, Math.PI / 2, -0.5));
  }

  /* ── 맨틀 위 소품 (선반 상단 y=1.703) ── */
  const my = 1.703;
  const cL = addCandleStick(ctx, B, hx - 1.02, my, -2.56, 1.05);
  addFlameSprite(ctx, cL.flameX, cL.flameY, cL.flameZ, 0.085, 0xffd27a);
  const cR = addCandleStick(ctx, B, hx + 1.02, my, -2.56, 0.88);
  addFlameSprite(ctx, cR.flameX, cR.flameY, cR.flameZ, 0.075, 0xffd27a);
  // 테라코타 물주전자
  const jug = latheGeo([[0, 0], [0.06, 0.006], [0.1, 0.075], [0.096, 0.145], [0.062, 0.19], [0.05, 0.225], [0.068, 0.245], [0.05, 0.245]], 14);
  B.add('clay', jug, m4(hx - 0.66, my, -2.70, 0, 0.4, 0, 0.95, 0.95, 0.95));
  B.add('clay', torusGeo(0.058, 0.013, 6, 12, Math.PI * 1.1), m4(hx - 0.56, my + 0.13, -2.70, 0, 0.4, -0.45));
  // 촌장의 큰 장부 2권
  addBookFlat(ctx, B, hx + 0.10, my, -2.70, 0.28, 0.36, 0.055, 0.24, 'leatherGreen');
  addBookFlat(ctx, B, hx + 0.12, my + 0.055, -2.69, 0.24, 0.31, 0.048, -0.1, 'leather');
  // 나무 그릇 + 붉은 사과
  const bowl = latheGeo([[0, 0], [0.045, 0.004], [0.085, 0.038], [0.094, 0.062], [0.082, 0.062], [0.072, 0.04], [0.04, 0.02]], 14);
  B.add('oakDark', bowl, m4(hx + 0.66, my, -2.62));
  for (const [bx, bz] of [[-0.03, -0.02], [0.028, 0.012], [-0.004, 0.03]]) B.add('apple', sphereGeo(0.026, 7, 5), m4(hx + 0.66 + bx, my + 0.055, -2.62 + bz));
  // 촌장의 황동 손종
  {
    const bx = hx - 0.24, bz = -2.60;
    B.add('oakDark', slabGeo(0.20, 0.15, 0.026, 0.025, 0.008, 1), m4(bx, my + 0.013, bz, 0, 0.2, 0));
    B.add('brass', latheGeo([[0.0, 0.0], [0.042, 0.004], [0.046, 0.02], [0.036, 0.055], [0.022, 0.075], [0.012, 0.08], [0.0, 0.08]], 14), m4(bx, my + 0.035, bz, 0, 0.2, 0));
    B.add('brass', cylMGeo(0.008, 0.008, 0.05, 6), m4(bx, my + 0.14, bz));
    B.add('oakDark', cylMGeo(0.012, 0.014, 0.085, 8), m4(bx, my + 0.195, bz));
    B.add('brass', sphereGeo(0.016, 7, 5), m4(bx, my + 0.243, bz));
  }

  /* ── 돌 굴뚝 벽에 매단 마을 문장 배너 (돌 클래딩 앞면보다 앞에 뜨도록) ── */
  {
    const by = 2.44, bz = H.front + 0.165;
    // 참나무 걸이 봉 + 황동 장식 꼭지
    B.add('oakDark', cylMGeo(0.028, 0.028, 0.96, 10), m4(hx, by + 0.62, bz, 0, 0, Math.PI / 2));
    for (const s of [-1, 1]) B.add('brass', sphereGeo(0.042, 9, 6), m4(hx + s * 0.50, by + 0.62, bz));
    for (const s of [-1, 1]) B.add('iron', cylMGeo(0.014, 0.014, 0.11, 6), m4(hx + s * 0.40, by + 0.56, bz - 0.02, 0.5, 0, 0));
    // 배너 천 (앞뒤 면 UV 0..1)
    const bg = bevelBoxGeo(0.66, 1.10, 0.028, 0.008, 2);
    remapPlanarUV01(bg);
    B.add('banner', bg, m4(hx, by, bz));
    // 아래 술 2개
    for (const s of [-1, 1]) {
      B.add('gold', cylMGeo(0.018, 0.03, 0.11, 8), m4(hx + s * 0.27, by - 0.60, bz));
      B.add('gold', sphereGeo(0.024, 7, 5), m4(hx + s * 0.27, by - 0.545, bz));
    }
  }

  /* ── 화덕 안: 숯·재·장작·불씨 금·무쇠 불판 ── */
  B.add('ash', sphereGeo(0.5, 10, 6), m4(hx, 0.175, -3.08, 0, 0, 0, 1.06, 0.11, 0.56));
  const charLogs = [
    [hx - 0.02, 0.235, -3.10, 0.07, 0.82, 0.06, 0.1],
    [hx + 0.06, 0.24, -2.98, 0.065, 0.78, -0.08, -0.15],
    [hx - 0.10, 0.355, -3.05, 0.06, 0.80, 0.14, 0.35],
    [hx + 0.30, 0.31, -3.06, 0.075, 0.66, -0.52, 0.12]
  ];
  for (const [lx, ly, lz, lr, ll, tiltZ, ry] of charLogs) B.add('char', cylMGeo(lr, lr, ll, 8), m4(lx, ly, lz, 0, ry, Math.PI / 2 + tiltZ));
  B.add('ember', boxM(0.34, 0.018, 0.036), m4(hx - 0.16, 0.308, -3.08, 0, 0.12, 0.04));
  B.add('ember', boxM(0.3, 0.018, 0.034), m4(hx + 0.12, 0.314, -3.02, 0, -0.1, -0.05));
  B.add('ember', boxM(0.26, 0.016, 0.03), m4(hx - 0.04, 0.42, -3.06, 0, 0.3, 0.1));
  for (let i = 0; i < 11; i++) {
    const ex = hx + (rng() - 0.5) * 0.86, ez = -3.06 + (rng() - 0.5) * 0.28;
    B.add(i % 3 === 0 ? 'char' : 'ember', icoGeo(0.5, 0), m4(ex, 0.195, ez, rng(), rng() * 6, rng(), 0.15 + rng() * 0.06, 0.075, 0.11 + rng() * 0.04));
  }
  // 무쇠 장작받침 (앤드런)
  for (const s of [-1, 1]) B.add('ironDark', bevelBoxGeo(0.06, 0.12, 0.44, 0.014, 1), m4(hx + s * 0.30, 0.23, -3.06));
  B.add('ironDark', bevelBoxGeo(0.68, 0.035, 0.05, 0.012, 1), m4(hx, 0.25, -3.22));
  B.add('ironDark', bevelBoxGeo(0.68, 0.035, 0.05, 0.012, 1), m4(hx, 0.25, -2.90));
  // 화덕 무쇠 불판(반사판)
  B.add('ironDark', bevelBoxGeo(0.56, 0.52, 0.03, 0.014, 2), m4(hx, 0.84, -3.29));
  B.add('iron', torusGeo(0.085, 0.012, 6, 18), m4(hx, 0.84, -3.27));

  // 화덕 입구 앞 가산 빛웅덩이
  const glowMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xff8a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  glowMat.name = 'hearthGlow';
  ctx.registry.mats.push(glowMat);
  const glowPlane = new THREE.Mesh(planeXZGeo(1.25, 0.82), glowMat);
  glowPlane.position.set(hx, 0.19, -3.02);
  glowPlane.renderOrder = 2;
  glowPlane.name = 'HearthFloorGlow';
  ctx.groups.main.add(glowPlane);
  ctx.hearthGlowMat = glowMat;

  /* ── 3겹 노이즈 GLSL 화염 (크기 0.60) ── */
  const flame = makeFlameStack(THREE, 0.60);
  flame.group.position.set(hx, 0.34, -3.05);
  ctx.groups.main.add(flame.group);
  ctx.flameMats = flame.mats;

  /* ── 불티(엠버) Points ── */
  const EN = 44;
  {
    const pos = new Float32Array(EN * 3);
    const data = [];
    for (let i = 0; i < EN; i++) {
      const life = 1.1 + rng() * 1.9;
      data.push({ life, age: rng() * life, sx: (rng() - 0.5) * 0.85, sz: -3.06 + (rng() - 0.5) * 0.3, vy: 0.35 + rng() * 0.6, ph: rng() * 6.28, sw: 0.06 + rng() * 0.1 });
    }
    for (let i = 0; i < EN; i++) { const d = data[i]; pos[i * 3] = hx + d.sx; pos[i * 3 + 1] = 0.38; pos[i * 3 + 2] = d.sz; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: ctx.T.glow, color: 0xffa24a, size: 0.055, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    mat.name = 'embers';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 3; pts.name = 'HearthEmbers';
    ctx.groups.main.add(pts);
    ctx.emberFx = { geo, mat, data, hx };
  }

  /* ── 굴뚝 연기 ── */
  {
    const SN = 12;
    const pos = new Float32Array(SN * 3);
    const data = [];
    for (let i = 0; i < SN; i++) {
      const life = 3.2 + rng() * 2.2;
      data.push({ life, age: rng() * life, dx: (rng() - 0.5) * 0.24, dz: (rng() - 0.5) * 0.22, rise: 1.4 + rng() * 0.8, drift: 0.12 + rng() * 0.22, ph: rng() * 6.28 });
    }
    for (let i = 0; i < SN; i++) { pos[i * 3] = hx; pos[i * 3 + 1] = 4.62; pos[i * 3 + 2] = -3.12; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: ctx.T.smoke, color: 0xcdbcab, size: 0.74, sizeAttenuation: true, transparent: true, opacity: 0.26, depthWrite: false });
    mat.name = 'chimneySmoke';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 2; pts.name = 'ChimneySmoke';
    ctx.groups.main.add(pts);
    ctx.smokeFx = { geo, mat, data, hx };
  }

  /* ── 화덕 오른쪽: 장작 더미 선반 ── */
  {
    const rackZ = -3.14, rx0 = -1.32, rx1 = -0.42;
    for (const sx of [rx0, rx1]) {
      B.add('oakDark', bevelBoxGeo(0.055, 0.74, 0.46, 0.018, 2), m4(sx, 0.37, rackZ));
      B.add('oakDark', bevelBoxGeo(0.07, 0.06, 0.5, 0.02, 2), m4(sx, 0.76, rackZ));
    }
    B.add('oakDark', bevelBoxGeo(0.94, 0.05, 0.46, 0.018, 2), m4((rx0 + rx1) / 2, 0.03, rackZ));
    B.add('oak', cylMGeo(0.034, 0.034, 0.92, 8), m4((rx0 + rx1) / 2, 0.26, rackZ + 0.24, 0, 0, Math.PI / 2));
    const rowsDef = [[4, 0.155], [3, 0.305], [2, 0.45]];
    for (let r = 0; r < rowsDef.length; r++) {
      const [n, y] = rowsDef[r];
      const span = 0.62 - r * 0.10;
      for (let i = 0; i < n; i++) {
        const lx = (rx0 + 0.10) + (n > 1 ? (i / (n - 1)) * span : span / 2) + (rng() - 0.5) * 0.03 - 0.02 * r;
        const lr = 0.068 + rng() * 0.022, ll = 0.42 + rng() * 0.03;
        const lz = rackZ + (rng() - 0.5) * 0.025;
        B.add(r % 2 ? 'oak' : 'oakPale', cylMGeo(lr, lr, ll, 10), m4(lx, y, lz, Math.PI / 2, 0, 0));
        B.add('oakPale', discGeo(lr * 0.72, 10), m4(lx, y, lz + ll / 2 + 0.002, 0, 0, rng() * 6.28));
      }
    }
    // 바닥에 떨어진 장작 두 개
    B.add('oak', cylMGeo(0.072, 0.072, 0.52, 10), m4(-1.12, 0.075, -2.62, Math.PI / 2, 0.5, 0));
    B.add('oakPale', cylMGeo(0.066, 0.066, 0.48, 10), m4(-1.26, 0.068, -2.48, Math.PI / 2, -0.35, 0));
  }

  /* ── 화덕 옆 쇠 붓·삽 거치대 + 왼쪽 모퉁이 장작 바구니 ── */
  {
    B.add('iron', cylMGeo(0.013, 0.013, 1.0, 6), m4(-1.36, 0.53, -2.56, -0.2, 0, 0));
    B.add('iron', torusGeo(0.042, 0.011, 6, 12), m4(-1.36, 1.04, -2.66, 0, Math.PI / 2, 0));
    B.add('iron', cylMGeo(0.012, 0.012, 0.88, 6), m4(-1.28, 0.49, -2.55, -0.2, 0, 0));
    B.add('iron', bevelBoxGeo(0.125, 0.17, 0.014, 0.008, 2), m4(-1.28, 0.13, -2.50, -0.2, 0, 0));
    B.add('iron', torusGeo(0.04, 0.011, 6, 12), m4(-1.28, 0.94, -2.64, 0, Math.PI / 2, 0));
    const bk = latheGeo([[0.0, 0], [0.12, 0], [0.145, 0.03], [0.16, 0.2], [0.152, 0.235], [0.138, 0.235], [0.146, 0.2], [0.132, 0.04]], 14);
    B.add('oakPale', bk, m4(-3.56, 0.0, -2.18));
    B.add('ironDark', torusGeo(0.152, 0.012, 6, 18), m4(-3.56, 0.07, -2.18, Math.PI / 2, 0, 0));
    B.add('ironDark', torusGeo(0.158, 0.012, 6, 18), m4(-3.56, 0.2, -2.18, Math.PI / 2, 0, 0));
    for (let i = 0; i < 4; i++) B.add('oak', cylMGeo(0.035, 0.035, 0.24, 7), m4(-3.56 + (rng() - 0.5) * 0.14, 0.2 + rng() * 0.03, -2.18 + (rng() - 0.5) * 0.12, rng() * 0.8, rng() * 3, 1.2 + rng() * 0.6));
  }
}

/* ── 책장·책·두루마리 ── */
function addScroll(ctx, b, base, x, y, z, r, len, axis = 'x', mat = 'parchment', tie = 'leatherRed') {
  const rot = axis === 'x' ? m4(x, y, z, 0, 0, Math.PI / 2) : m4(x, y, z, Math.PI / 2, 0, 0);
  b.add(mat, cylMGeo(r, r, len, 10), mm(base, rot));
  if (axis === 'x') {
    b.add('parchment', discGeo(r * 0.94, 10), mm(base, m4(x - len / 2 - 0.002, y, z, 0, -Math.PI / 2, 0)));
    b.add('leatherDark', torusGeo(r * 0.55, r * 0.14, 5, 10), mm(base, m4(x - len / 2 - 0.004, y, z, 0, -Math.PI / 2, 0)));
    if (tie) b.add(tie, torusGeo(r * 1.04, r * 0.16, 5, 12), mm(base, m4(x + len * 0.12, y, z, 0, Math.PI / 2, 0)));
  } else {
    b.add('parchment', discGeo(r * 0.94, 10), mm(base, m4(x, y, z + len / 2 + 0.002, 0, 0, 0)));
    b.add('leatherDark', torusGeo(r * 0.55, r * 0.14, 5, 10), mm(base, m4(x, y, z + len / 2 + 0.004, 0, 0, 0)));
    if (tie) b.add(tie, torusGeo(r * 1.04, r * 0.16, 5, 12), mm(base, m4(x, y, z + len * 0.12, Math.PI / 2, 0, 0)));
  }
}

function buildBookshelves(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const S = ROOM.shelf, y0 = 0, depth = S.depth, zBack = ROOM.minZ, zFront = S.front;
  const W = S.x1 - S.x0, bays = S.bays, bayW = W / bays;
  const topCab = 0.88;     // 캐비닛 상단(선반 시작)
  const crownY = 2.66;     // 선반부 상단
  const shelfYs = [topCab, 1.288, 1.672, 2.040, 2.384]; // 5칸 선반 바닥
  const endT = 0.055, divT = 0.045;

  /* ── 몸체 ── */
  B.add('oakDark', boxM(W, crownY, 0.03), m4((S.x0 + S.x1) / 2, crownY / 2 + 0.1, zBack + 0.03)); // 뒤판
  for (const sx of [S.x0 + endT / 2, S.x1 - endT / 2]) B.add('oak', bevelBoxGeo(endT, crownY + 0.12, depth + 0.02, 0.016, 2), m4(sx, (crownY + 0.12) / 2, zBack + depth / 2));
  for (let i = 1; i < bays; i++) {
    const x = S.x0 + i * bayW;
    B.add('oak', bevelBoxGeo(divT, crownY - topCab + 0.02, depth - 0.03, 0.014, 2), m4(x, (crownY + topCab) / 2, zBack + depth / 2 - 0.015));
  }
  // 하부 캐비닛 몸통 + 걸레받이
  B.add('oakDark', bevelBoxGeo(W, 0.09, depth + 0.02, 0.02, 2), m4((S.x0 + S.x1) / 2, 0.045, zBack + depth / 2 + 0.01));
  B.add('oak', bevelBoxGeo(W, topCab - 0.13, depth, 0.02, 2), m4((S.x0 + S.x1) / 2, 0.09 + (topCab - 0.13) / 2, zBack + depth / 2));
  // 상단 선반 캡 + 크라운 몰딩
  B.add('oak', slabGeo(W + 0.06, depth + 0.07, 0.05, 0.025, 0.016, 2), m4((S.x0 + S.x1) / 2, crownY + 0.035, zBack + depth / 2 + 0.02));
  B.add('oakDark', bevelBoxGeo(W + 0.12, 0.075, depth + 0.12, 0.026, 2), m4((S.x0 + S.x1) / 2, crownY + 0.10, zBack + depth / 2 + 0.04));
  B.add('oak', bevelBoxGeo(W + 0.16, 0.035, depth + 0.17, 0.014, 2), m4((S.x0 + S.x1) / 2, crownY + 0.155, zBack + depth / 2 + 0.055));
  // 카운터 상판(캐비닛 위)
  B.add('oak', slabGeo(W + 0.04, depth + 0.06, 0.045, 0.03, 0.016, 2), m4((S.x0 + S.x1) / 2, topCab - 0.0225, zBack + depth / 2 + 0.02));

  /* ── 하부 캐비닛 앞면: 서랍 + 두 짝 문 ── */
  for (let b = 0; b < bays; b++) {
    const xc = S.x0 + (b + 0.5) * bayW;
    const fw = bayW - divT - 0.06;
    const zf = zFront + 0.012;
    // 서랍
    B.add('oakPale', bevelBoxGeo(fw, 0.19, 0.03, 0.015, 2), m4(xc, 0.73, zf));
    B.add('oak', bevelBoxGeo(fw - 0.12, 0.115, 0.024, 0.012, 2), m4(xc, 0.73, zf + 0.012));
    B.add('brass', torusGeo(0.036, 0.009, 6, 12, Math.PI), m4(xc, 0.735, zf + 0.03, 0, 0, Math.PI));
    B.add('brass', sphereGeo(0.012, 6, 5), m4(xc, 0.735, zf + 0.028));
    // 문 2짝
    for (const s of [-1, 1]) {
      const dw = fw / 2 - 0.015;
      B.add('oak', bevelBoxGeo(dw, 0.40, 0.028, 0.014, 2), m4(xc + s * (fw / 4 + 0.004), 0.385, zf));
      B.add('oakPale', bevelBoxGeo(dw - 0.09, 0.28, 0.022, 0.012, 2), m4(xc + s * (fw / 4 + 0.004), 0.385, zf + 0.012));
      B.add('brass', sphereGeo(0.016, 7, 5), m4(xc + s * 0.045, 0.39, zf + 0.028));
    }
  }

  /* ── 선반 판 4장(위쪽) ── */
  for (let si = 1; si < shelfYs.length; si++) {
    const y = shelfYs[si];
    B.add('oak', bevelBoxGeo(W - endT, 0.034, depth - 0.05, 0.012, 1), m4((S.x0 + S.x1) / 2, y - 0.017, zBack + depth / 2 - 0.01));
  }

  /* ── 책·두루마리·소품 채우기 ── */
  const bookMats = ['bookRed', 'bookGreen', 'bookBlue', 'bookOchre', 'bookBrown', 'bookPlum', 'bookIvory', 'bookDark'];
  const bookZ = zFront - 0.055;   // 책등 앞면 z
  const clear = 0.34;             // 한 칸 높이(대략)
  for (let b = 0; b < bays; b++) {
    const bx0 = S.x0 + b * bayW + divT / 2 + (b === 0 ? endT / 2 : 0) + 0.02;
    const bx1 = S.x0 + (b + 1) * bayW - divT / 2 - (b === bays - 1 ? endT / 2 : 0) - 0.02;
    for (let r = 0; r < shelfYs.length; r++) {
      const sy = r === 0 ? topCab : shelfYs[r] + 0.0;
      const rowH = (r < shelfYs.length - 1 ? shelfYs[r + 1] - 0.034 : crownY) - sy - 0.03;
      const kind = (b * 7 + r * 3 + 2) % 9;
      if (kind === 4) {
        // 두루마리 더미 (가로로 눕힌 두루마리 + 묶음)
        let sx = bx0 + 0.10;
        const n = 2 + ((b + r) % 2);
        for (let k = 0; k < n; k++) {
          const rr = 0.036 + rng() * 0.012, ll = 0.27 + rng() * 0.05;
          addScroll(ctx, B, m4(0, 0, 0), sx, sy + rr + (k > 1 ? 0.07 : 0) + 0.005, bookZ - 0.14, rr, ll, 'x', 'parchment', k % 2 ? 'leatherRed' : 'leatherDark');
          sx += (k % 2 === 0 ? 0.085 : -0.02);
        }
        // 세워 꽂은 두루마리 한 묶음
        for (let k = 0; k < 3; k++) addScroll(ctx, B, m4(0, 0, 0), bx1 - 0.11 + k * 0.068, sy + 0.145, bookZ - 0.12, 0.030, 0.25, 'z', 'parchment', k === 1 ? 'leatherGreen' : 'leatherRed');
      } else if (kind === 7) {
        // 눕힌 책 더미 + 장식 소품
        const n = 3;
        let yy = sy + 0.004;
        for (let k = 0; k < n; k++) {
          const w = 0.22 - k * 0.02, h = 0.042 + rng() * 0.012, d = 0.20;
          B.add(bookMats[(b + r + k) % bookMats.length], bevelBoxGeo(w, h, d, 0.012, 1), m4(bx0 + 0.16 + (k % 2) * 0.01, yy + h / 2, bookZ - 0.14, 0, (rng() - 0.5) * 0.2, 0));
          B.add('parchment', bevelBoxGeo(w - 0.016, h - 0.016, d - 0.02, 0.005, 1), m4(bx0 + 0.165 + (k % 2) * 0.01, yy + h / 2, bookZ - 0.142, 0, (rng() - 0.5) * 0.2, 0));
          yy += h + 0.002;
        }
        // 소품(천구·모래시계·항아리) — bay·row 별
        const ox = bx1 - 0.15, oz = bookZ - 0.15;
        if ((b + r) % 3 === 0) { // 청동 천구
          B.add('brass', latheGeo([[0, 0], [0.055, 0], [0.06, 0.012], [0.018, 0.03], [0.015, 0.06], [0, 0.06]], 12), m4(ox, sy + 0.004, oz));
          B.add('brass', torusGeo(0.072, 0.008, 6, 20), m4(ox, sy + 0.135, oz, 0, 0.4, 0.5));
          B.add('brass', torusGeo(0.072, 0.007, 6, 20), m4(ox, sy + 0.135, oz, Math.PI / 2, 0, 0));
          B.add('gold', sphereGeo(0.03, 10, 7), m4(ox, sy + 0.135, oz));
        } else if ((b + r) % 3 === 1) { // 모래시계
          B.add('oakDark', slabGeo(0.10, 0.10, 0.016, 0.02, 0.006, 1), m4(ox, sy + 0.012, oz));
          B.add('oakDark', slabGeo(0.10, 0.10, 0.016, 0.02, 0.006, 1), m4(ox, sy + 0.196, oz));
          for (const sx of [-1, 1]) B.add('oakDark', cylMGeo(0.009, 0.009, 0.17, 6), m4(ox + sx * 0.042, sy + 0.104, oz));
          B.add('ceramic', latheGeo([[0, 0], [0.038, 0.005], [0.036, 0.035], [0.008, 0.078], [0.036, 0.12], [0.034, 0.145], [0, 0.15]], 12), m4(ox, sy + 0.024, oz));
          B.add('gold', sphereGeo(0.024, 8, 5), m4(ox, sy + 0.052, oz, 0, 0, 0, 1, 0.5, 1));
        } else { // 푸른 유약 항아리
          B.add('ceramicBlue', latheGeo([[0, 0], [0.045, 0], [0.065, 0.05], [0.058, 0.11], [0.03, 0.145], [0.036, 0.165], [0.026, 0.165]], 14), m4(ox, sy + 0.004, oz));
        }
      } else {
        // 빽빽한 책 — 가끔 기울임·틈
        let x = bx0 + 0.012;
        const endX = bx1 - 0.012 - ((kind === 2 || kind === 6) ? 0.10 : 0);
        let leanNext = -1;
        while (x < endX) {
          const w = 0.032 + rng() * 0.036;
          if (x + w > endX) break;
          if (rng() < 0.075) { x += 0.035 + rng() * 0.05; continue; }
          const h = Math.min(rowH - 0.03, 0.21 + rng() * 0.10);
          const d = 0.19 + rng() * 0.035;
          const mat = bookMats[Math.floor(rng() * bookMats.length)];
          const band = rng() < 0.45 ? (rng() < 0.45 ? 2 : 1) : 0;
          const lean = leanNext >= 0 ? leanNext : 0;
          addShelfBook(B, m4(0, 0, 0), x + w / 2, sy + 0.004, bookZ, w, h, d, mat, lean, band);
          x += w + 0.004;
          if (rng() < 0.10 && x < endX - 0.12) {
            // 마지막에 기울인 책 한 권
            const lw = 0.04;
            addShelfBook(B, m4(0, 0, 0), x + lw / 2 + 0.02, sy + 0.004, bookZ, lw, h * 0.92, d, bookMats[Math.floor(rng() * bookMats.length)], -0.28, 0);
            x += lw + 0.05;
          }
        }
        // 행 끝 소품(작은 촛대 or 책꽂이)
        if (kind === 2 || kind === 6) {
          const cx = bx1 - 0.065;
          B.add('brass', latheGeo([[0, 0], [0.04, 0], [0.044, 0.01], [0.018, 0.022], [0.012, 0.05], [0.03, 0.058], [0.03, 0.066], [0, 0.066]], 12), m4(cx, sy + 0.004, bookZ - 0.13));
          B.add('wax', cylMGeo(0.017, 0.02, 0.085, 8), m4(cx, sy + 0.07 + 0.043, bookZ - 0.13));
        }
      }
    }
  }

  /* ── 카운터 위 소품 (y = topCab ≈ 0.8575) ── */
  const cy = topCab;
  {
    // 왼쪽 끝: 큰 장부 3권 + 잉크병
    addBookFlat(ctx, B, S.x0 + 0.20, cy, zFront - 0.16, 0.28, 0.36, 0.055, 0.12, 'leatherGreen');
    addBookFlat(ctx, B, S.x0 + 0.21, cy + 0.055, zFront - 0.15, 0.26, 0.33, 0.05, -0.08, 'leather');
    addBookFlat(ctx, B, S.x0 + 0.20, cy + 0.105, zFront - 0.16, 0.23, 0.30, 0.045, 0.2, 'leatherRed');
    B.add('ceramic', latheGeo([[0, 0], [0.04, 0], [0.046, 0.02], [0.03, 0.05], [0.02, 0.06], [0.026, 0.068], [0, 0.068]], 12), m4(S.x0 + 0.50, cy, zFront - 0.14));
    // 가운데: 열린 장부 거치대
    {
      const lx = S.x0 + 1.05, lz = zFront - 0.17;
      B.add('oakDark', slabGeo(0.36, 0.26, 0.03, 0.03, 0.01, 1), m4(lx, cy + 0.015, lz));
      B.add('parchment', slabGeo(0.19, 0.24, 0.022, 0.012, 0.006, 1), m4(lx - 0.06, cy + 0.042, lz, 0, 0, 0.0));
      B.add('parchment', slabGeo(0.19, 0.24, 0.022, 0.012, 0.006, 1), m4(lx + 0.06, cy + 0.042, lz, 0, 0, 0.0));
      const lg = bevelBoxGeo(0.42, 0.30, 0.02, 0.008, 1); remapPlanarUV01(lg); lg.rotateX(-Math.PI / 2);
      B.add('letter', lg, m4(lx, cy + 0.062, lz));
      B.add('leatherRed', bevelBoxGeo(0.42, 0.025, 0.014, 0.008, 1), m4(lx, cy + 0.05, lz + 0.15));
    }
    // 오른쪽 끝: 밀 이삭 화병 + 말아둔 지도 다발
    {
      const vx = S.x1 - 0.34, vz = zFront - 0.16;
      B.add('ceramicGreen', latheGeo([[0, 0], [0.06, 0], [0.085, 0.07], [0.075, 0.15], [0.04, 0.2], [0.05, 0.225], [0.036, 0.225]], 14), m4(vx, cy, vz));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + 0.4;
        const hh = 0.24 + (i % 3) * 0.05;
        B.add('wheat', cylMGeo(0.005, 0.006, hh, 5), m4(vx + Math.cos(a) * 0.02, cy + 0.22 + hh / 2, vz + Math.sin(a) * 0.02, Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22));
        B.add('wheat', sphereGeo(0.028, 6, 5), m4(vx + Math.cos(a) * 0.075, cy + 0.22 + hh, vz + Math.sin(a) * 0.075, 0, 0, 0, 0.7, 2.1, 0.7));
      }
      for (let k = 0; k < 3; k++) addScroll(ctx, B, m4(0, 0, 0), S.x1 - 0.72 + k * 0.075, cy + 0.038, zFront - 0.14, 0.034, 0.30, 'x', 'parchment', k === 1 ? 'leatherGreen' : 'leatherRed');
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   3) 촌장의 큰 참나무 책상 — 아덴 지도 · 잉크병·깃펜 · 봉랍 편지(금빛 잔광) · 촛대 · 의자
   ═══════════════════════════════════════════════════════════════════════════ */
function buildDesk(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const D = ROOM.desk, DX = D.x, DZ = D.z, TY = D.topY;
  const W = D.w, Dp = D.d;
  const at = (lx, lz) => m4(DX + lx, 0, DZ + lz); // 로컬(책상 중심 기준) → 월드

  /* ── 상판 · 장선 · 아팩스 · 페데스탈 2 · 서랍 ── */
  B.add('oak', slabGeo(W, Dp, 0.085, 0.10, 0.024, 2), m4(DX, TY - 0.0425, DZ));
  B.add('oakDark', bevelBoxGeo(W - 0.04, 0.035, Dp - 0.04, 0.012, 2), m4(DX, TY - 0.10, DZ));
  // 앞·뒤 아팩스 + 앞면 조각 패널
  B.add('oakDark', bevelBoxGeo(0.86, 0.14, 0.05, 0.016, 2), m4(DX, TY - 0.155, DZ + Dp / 2 - 0.07));
  B.add('oakDark', bevelBoxGeo(0.86, 0.14, 0.05, 0.016, 2), m4(DX, TY - 0.155, DZ - Dp / 2 + 0.07));
  for (const [lx, w] of [[-0.27, 0.24], [0, 0.26], [0.27, 0.24]]) {
    B.add('oakPale', bevelBoxGeo(w, 0.10, 0.022, 0.012, 2), m4(DX + lx, TY - 0.155, DZ + Dp / 2 - 0.04));
    B.add('brass', sphereGeo(0.018, 7, 5), m4(DX + lx, TY - 0.155, DZ + Dp / 2 - 0.026));
  }
  for (const sx of [-1, 1]) {
    const px = DX + sx * 0.72;
    // 페데스탈 몸통
    B.add('oak', bevelBoxGeo(0.50, 0.62, Dp - 0.14, 0.022, 2), m4(px, 0.42, DZ));
    B.add('oakDark', bevelBoxGeo(0.55, 0.09, Dp - 0.08, 0.02, 2), m4(px, 0.055, DZ));
    for (const [fx, fz] of [[-0.20, -0.33], [0.20, -0.33], [-0.20, 0.33], [0.20, 0.33]]) {
      B.add('oakDark', latheGeo([[0, 0], [0.05, 0], [0.055, 0.02], [0.03, 0.04], [0.02, 0.06], [0, 0.06]], 10), m4(px + fx, 0.0, DZ + fz));
    }
    // 서랍 3개 + 황동 손잡이
    for (const [dy, dh] of [[0.20, 0.155], [0.39, 0.165], [0.585, 0.155]]) {
      B.add('oakPale', bevelBoxGeo(0.42, dh, 0.03, 0.016, 2), m4(px, dy, DZ + Dp / 2 - 0.06));
      B.add('oak', bevelBoxGeo(0.33, dh - 0.07, 0.024, 0.014, 2), m4(px, dy, DZ + Dp / 2 - 0.045));
      B.add('brass', bevelBoxGeo(0.10, 0.028, 0.016, 0.008, 1), m4(px, dy + 0.015, DZ + Dp / 2 - 0.026));
      B.add('brass', torusGeo(0.04, 0.009, 6, 12, Math.PI), m4(px, dy + 0.012, DZ + Dp / 2 - 0.012, 0, 0, Math.PI));
    }
    // 안쪽 옆면 패널
    B.add('oakPale', bevelBoxGeo(0.024, 0.46, Dp - 0.28, 0.012, 2), m4(px - sx * 0.255, 0.42, DZ));
  }
  // 무릎판(뒤 허리판) + 가운데 문장 장식
  B.add('oak', bevelBoxGeo(0.90, 0.56, 0.045, 0.016, 2), m4(DX, 0.44, DZ - Dp / 2 + 0.11));
  B.add('oakPale', bevelBoxGeo(0.62, 0.36, 0.022, 0.014, 2), m4(DX, 0.45, DZ - Dp / 2 + 0.14));
  B.add('brass', bevelBoxGeo(0.13, 0.13, 0.03, 0.02, 2), m4(DX, 0.45, DZ - Dp / 2 + 0.155, 0, 0, Math.PI / 4));

  /* ── 책상 위: 가죽 책받침 · 아덴 지도(펼친 양피지) · 말린 끝 ── */
  B.add('leatherGreen', slabGeo(0.66, 0.48, 0.012, 0.02, 0.005, 1), m4(DX - 0.69, TY + 0.006, DZ - 0.04));
  for (const dz of [-0.205, 0.205]) B.add('gold', bevelBoxGeo(0.56, 0.006, 0.016, 0.003, 1), m4(DX - 0.69, TY + 0.013, DZ - 0.04 + dz));
  for (const dx of [-0.26, 0.26]) B.add('gold', bevelBoxGeo(0.016, 0.006, 0.38, 0.003, 1), m4(DX - 0.69 + dx, TY + 0.013, DZ - 0.04));
  {
    // 지도 — 살짝 물결 + 양 끝이 살짝 말려 올라간다
    const MW = 1.20, MD = 0.80;
    const g = planeXZGeo(MW, MD, 18, 12);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const ex = Math.max(0, Math.abs(x) - MW * 0.42) / (MW * 0.08);
      const ez = Math.max(0, -(z + MD * 0.30)) / (MD * 0.20);
      pos.setY(i, 0.010 + 0.0045 * Math.sin(x * 4.4 + 0.5) + 0.0035 * Math.sin(z * 7.2 + 1.2) + 0.030 * ex * ex + 0.018 * ez * ez);
    }
    g.computeVertexNormals();
    const mapMesh = new THREE.Mesh(g, M.map);
    mapMesh.position.set(DX + 0.10, TY + 0.004, DZ - 0.06);
    mapMesh.rotation.y = 0.045;
    mapMesh.castShadow = false; mapMesh.receiveShadow = true;
    mapMesh.name = 'ArdenMap';
    ctx.groups.main.add(mapMesh);
    ctx.registry.geos.push(g);
    // 양 끝 말린 두루마리
    const mr = 0.030;
    for (const s of [-1, 1]) {
      B.add('parchment', cylMGeo(mr, mr * 1.05, MD * 0.96, 12), m4(DX + 0.10 + s * (MW / 2 - 0.012), TY + 0.036, DZ - 0.06, Math.PI / 2, 0, 0));
      B.add('parchment', discGeo(mr * 1.05, 12), m4(DX + 0.10 + s * (MW / 2 - 0.012), TY + 0.036, DZ - 0.06 + MD * 0.48 + 0.002));
      B.add('leatherDark', torusGeo(mr * 0.5, mr * 0.14, 5, 10), m4(DX + 0.10 + s * (MW / 2 - 0.012), TY + 0.036, DZ - 0.06 + MD * 0.48 + 0.004));
      B.add('clothOchre', torusGeo(mr * 1.06, 0.008, 5, 12), m4(DX + 0.10 + s * (MW / 2 - 0.012), TY + 0.036, DZ - 0.06 - MD * 0.36, Math.PI / 2, 0, 0));
    }
    // 황동 지도추 2개
    for (const s of [-1, 1]) B.add('brass', sphereGeo(0.032, 9, 6), m4(DX + 0.10 + s * 0.42, TY + 0.026, DZ - 0.06 - MD * 0.44, 0, 0, 0, 1, 0.7, 1));
  }

  /* ── 아버지의 편지 — 봉랍 봉인 · 은은한 금빛 잔광 (히어로 소품) ── */
  const LET = { lx: -0.19, lz: 0.21, ry: -0.16 };
  const lx = DX + LET.lx, lz = DZ + LET.lz, ly = TY + 0.030;
  {
    const lg = bevelBoxGeo(0.36, 0.27, 0.016, 0.006, 1);
    remapPlanarUV01(lg); lg.rotateX(-Math.PI / 2);
    B.add('letter', lg, m4(lx, ly, lz, 0, LET.ry, 0));
    // 봉랍 — 붉은 밀랍 덩어리 + 황금 등불 문양
    const sealY = ly + 0.012;
    B.add('waxRed', cylMGeo(0.044, 0.050, 0.012, 18), m4(lx + 0.005, sealY, lz + 0.008, 0, LET.ry, 0));
    B.add('waxRed', sphereGeo(0.05, 14, 8), m4(lx + 0.005, sealY - 0.003, lz + 0.008, 0, LET.ry, 0, 1, 0.24, 1));
    B.add('gold', torusGeo(0.026, 0.004, 6, 18), m4(lx + 0.005, sealY + 0.011, lz + 0.008, Math.PI / 2, 0, 0));
    B.add('gold', bevelBoxGeo(0.022, 0.008, 0.022, 0.004, 1), m4(lx + 0.005, sealY + 0.012, lz + 0.008, 0, LET.ry + Math.PI / 4, 0));
  }
  ctx.letterPos = { x: lx, y: ly, z: lz };
  // 우아한 금빛 잔광 — 가산 스프라이트 + 지도 위 빛무리 + 실오라기 빔 + 점광 + 반짝임
  {
    const shineMat = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffc978, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false });
    shineMat.name = 'letterShine';
    ctx.registry.mats.push(shineMat);
    const shine = new THREE.Sprite(shineMat);
    shine.position.set(lx, ly + 0.10, lz);
    shine.scale.set(0.78, 0.56, 1);
    shine.renderOrder = 4; shine.name = 'LetterShine';
    ctx.groups.main.add(shine);
    ctx.letterShineMat = shineMat;

    const poolMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffd186, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
    poolMat.name = 'letterPool';
    ctx.registry.mats.push(poolMat);
    const pool = new THREE.Mesh(planeXZGeo(0.72, 0.58), poolMat);
    pool.position.set(lx, ly + 0.004, lz);
    pool.rotation.y = LET.ry;
    pool.renderOrder = 3; pool.name = 'LetterGlowPool';
    ctx.groups.main.add(pool);
    ctx.letterPoolMat = poolMat;

    const beamMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.2 }, uColor: { value: new THREE.Color(0xffd58a) } },
      vertexShader: VERT_UV, fragmentShader: LETTER_BEAM_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    beamMat.name = 'letterBeam';
    ctx.registry.mats.push(beamMat);
    const beam = new THREE.Mesh(makeCrossedPlanesGeometry(THREE, 0.34, 0.62, 2), beamMat);
    beam.position.set(lx, ly + 0.012, lz);
    beam.renderOrder = 5; beam.frustumCulled = false; beam.name = 'LetterGoldenBeam';
    ctx.groups.main.add(beam);
    ctx.letterBeamMat = beamMat;

    const ll = new THREE.PointLight(0xffc46a, 0.55, 2.4, 2.0);
    ll.position.set(lx, ly + 0.28, lz);
    ll.name = 'LetterGlowLight';
    ctx.groups.main.add(ll);
    ctx.letterLight = ll;

    ctx.letterGlints = [];
    for (let i = 0; i < 4; i++) {
      const gm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffe2a0, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
      gm.name = 'letterGlint';
      ctx.registry.mats.push(gm);
      const s = new THREE.Sprite(gm);
      s.userData = { r: 0.16 + rng() * 0.10, a: (i / 4) * TAU + rng() * 0.8, y0: 0.10 + rng() * 0.12, sp: 0.35 + rng() * 0.3, ph: rng() * 6.28, sc: 0.045 + rng() * 0.03 };
      s.scale.setScalar(s.userData.sc);
      s.renderOrder = 4; s.name = 'LetterGlint';
      s.position.set(lx + Math.cos(s.userData.a) * s.userData.r, ly + s.userData.y0, lz + Math.sin(s.userData.a) * s.userData.r * 0.8);
      ctx.groups.main.add(s);
      ctx.letterGlints.push(s);
    }
  }

  /* ── 잉크병 + 깃펜 ── */
  {
    const ix = DX + 0.90, iz = DZ + 0.20, iy = TY;
    B.add('brass', latheGeo([[0, 0], [0.06, 0], [0.066, 0.012], [0.05, 0.03], [0.036, 0.052], [0.042, 0.066], [0.03, 0.068], [0.026, 0.06]], 14), m4(ix, iy, iz));
    B.add('ink', cylMGeo(0.026, 0.026, 0.01, 12), m4(ix, iy + 0.062, iz));
    // 깃펜: 잉크병에 꽂혀 오른쪽 위로 기운다
    const qx = ix + 0.01, qz = iz + 0.01;
    B.add('feather', cylMGeo(0.004, 0.007, 0.24, 6), m4(qx + 0.09, iy + 0.20, qz + 0.02, 0, 0.3, -0.62));
    B.add('ink', cylMGeo(0.003, 0.006, 0.06, 6), m4(qx + 0.005, iy + 0.085, qz, 0, 0.3, -0.62));
    // 깃 날개 — 둥근 깃촉 모양 평면 (양면)
    const fg = new THREE.Shape();
    fg.moveTo(0, 0);
    fg.quadraticCurveTo(0.036, 0.036, 0.032, 0.098);
    fg.quadraticCurveTo(0.020, 0.152, 0.0, 0.185);
    fg.quadraticCurveTo(-0.020, 0.152, -0.032, 0.098);
    fg.quadraticCurveTo(-0.036, 0.036, 0, 0);
    const fGeo = new THREE.ExtrudeGeometry(fg, { depth: 0.004, bevelEnabled: false });
    fGeo.translate(0, 0, -0.002);
    fGeo.rotateZ(-0.62);
    B.add('feather', fGeo, m4(qx + 0.086, iy + 0.205, qz + 0.02, 0.18, 0.3, 0));
    // 깃대 중심선
    B.add('featherDark', cylMGeo(0.0022, 0.003, 0.185, 5), m4(qx + 0.148, iy + 0.275, qz + 0.02, 0.18, 0.3, -0.62));
  }

  /* ── 황동 촛대 + 촛불 ── */
  const dc = addCandleStick(ctx, B, DX + 0.92, TY, DZ - 0.30, 1.18);
  addFlameSprite(ctx, dc.flameX, dc.flameY, dc.flameZ, 0.095, 0xffd27a);

  /* ── 왼쪽: 큰 장부 2권 + 열린 책 + 밀랍 막대·인장 ── */
  addBookFlat(ctx, B, DX - 0.84, TY + 0.012, DZ - 0.24, 0.25, 0.34, 0.058, 0.18, 'bookRed');
  addBookFlat(ctx, B, DX - 0.83, TY + 0.070, DZ - 0.23, 0.22, 0.30, 0.05, -0.08, 'bookGreen');
  {
    // 작은 봉랍 인장 + 밀랍 막대
    const sx0 = DX + 0.76, sz0 = DZ + 0.02;
    B.add('oakDark', latheGeo([[0, 0], [0.016, 0], [0.022, 0.02], [0.014, 0.05], [0.018, 0.085], [0.0, 0.095]], 10), m4(sx0, TY + 0.045, sz0, 0, 0, Math.PI / 2));
    B.add('brass', cylMGeo(0.028, 0.032, 0.03, 12), m4(sx0 - 0.062, TY + 0.045, sz0, 0, 0, Math.PI / 2));
    B.add('waxRed', cylMGeo(0.017, 0.017, 0.13, 9), m4(sx0 + 0.09, TY + 0.018, sz0 + 0.12, 0, 0.5, Math.PI / 2));
    B.add('waxRed', cylMGeo(0.017, 0.017, 0.09, 9), m4(sx0 + 0.13, TY + 0.018, sz0 + 0.03, 0, -0.4, Math.PI / 2));
  }
  /* ── 지도 위 작은 황동 나침반 ── */
  {
    const cx = DX + 0.52, cz = DZ + 0.16;
    B.add('brass', latheGeo([[0, 0], [0.05, 0], [0.054, 0.012], [0.046, 0.022], [0.0, 0.022]], 16), m4(cx, TY + 0.045, cz));
    B.add('gold', cylMGeo(0.04, 0.04, 0.006, 16), m4(cx, TY + 0.065, cz));
    B.add('ink', bevelBoxGeo(0.058, 0.006, 0.010, 0.003, 1), m4(cx, TY + 0.070, cz, 0, 0.9, 0));
    B.add('brass', torusGeo(0.05, 0.008, 6, 16), m4(cx, TY + 0.06, cz, Math.PI / 2, 0, 0));
  }

  /* ── 촌장의 높은 등받이 의자 (책상 뒤 오른쪽) ── */
  addChair(ctx, B, DX + 0.86, DZ - 0.60, 0.55, { highBack: true, darkWood: true });
  /* ── 방문객 의자 (책상 앞 왼쪽 · 촌장을 마주본다) ── */
  addChair(ctx, B, DX - 1.42, DZ + 1.02, Math.PI + 0.42, { highBack: false, leather: 'leatherRed' });
}

/* ═══════════════════════════════════════════════════════════════════════════
   4) 소품 — 융단 · 남벽 찬장·액자·걸이 옷걸이 · 등롱 · 서가 촛대 · 독서대 · 지도 통 · 벽 촛대
   ═══════════════════════════════════════════════════════════════════════════ */
function buildDecor(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const R = ROOM;

  /* ── 직조 융단 (방 가운데) + 돋음 짠 가장자리 링 ── */
  {
    const rug = new THREE.Mesh(planeXZGeo(3.10, 2.50), M.carpet);
    rug.position.set(0.30, 0.013, 0.50);
    rug.rotation.y = 0.02;
    rug.receiveShadow = true;
    rug.name = 'WovenRug';
    ctx.groups.main.add(rug);
    ctx.rugMesh = rug;
    B.add('clothOchre', ringSlabGeo(3.24, 2.64, 0.016, 0.06, 0.07, 0.006), m4(0.30, 0.008, 0.50, 0, 0.02, 0));
  }

  /* ── 남벽 찬장(사이드보드) + 그릇·촛대·양초 + 액자 + 페그 옷걸이 (남벽 그룹 — 컷어웨이 시 함께 숨김) ── */
  {
    const SB = ctx.wallB.south, sx = 0.30, sz = R.maxZ - 0.29, sw = 2.30, sd = 0.50, sh = 0.86;
    SB.add('oak', slabGeo(sw + 0.06, sd + 0.05, 0.055, 0.035, 0.018, 2), m4(sx, sh - 0.0275, sz));
    SB.add('oak', bevelBoxGeo(sw, sh - 0.14, sd, 0.022, 2), m4(sx, 0.11 + (sh - 0.14) / 2, sz));
    SB.add('oakDark', bevelBoxGeo(sw + 0.04, 0.09, sd + 0.03, 0.02, 2), m4(sx, 0.045, sz));
    for (const lx of [-sw / 2 + 0.10, sw / 2 - 0.10]) for (const lz of [-sd / 2 + 0.08, sd / 2 - 0.08]) SB.add('oakDark', latheGeo([[0, 0], [0.05, 0], [0.055, 0.02], [0.03, 0.04], [0.02, 0.05], [0, 0.05]], 10), m4(sx + lx, 0.0, sz + lz));
    for (let i = 0; i < 3; i++) {
      const dx = sx + (i - 1) * (sw / 3);
      const dw = sw / 3 - 0.10;
      SB.add('oak', bevelBoxGeo(dw, 0.52, 0.03, 0.014, 2), m4(dx, 0.50, sz - sd / 2 - 0.002));
      SB.add('oakPale', bevelBoxGeo(dw - 0.11, 0.38, 0.024, 0.012, 2), m4(dx, 0.50, sz - sd / 2 - 0.016));
      SB.add('brass', sphereGeo(0.018, 7, 5), m4(dx + (i === 2 ? -0.1 : 0.12), 0.52, sz - sd / 2 - 0.036));
    }
    // 찬장 위 소품
    const ty = sh;
    const jg = latheGeo([[0, 0], [0.065, 0.006], [0.11, 0.08], [0.105, 0.16], [0.065, 0.21], [0.052, 0.245], [0.072, 0.265], [0.052, 0.265]], 14);
    SB.add('clay', jg, m4(sx - 0.80, ty, sz + 0.02, 0, -0.4, 0, 0.92, 0.92, 0.92));
    const bowl = latheGeo([[0, 0], [0.05, 0.004], [0.095, 0.042], [0.105, 0.07], [0.09, 0.07], [0.08, 0.045], [0.045, 0.022]], 16);
    SB.add('copper', bowl, m4(sx - 0.34, ty, sz - 0.02));
    for (const [bx, bz, k] of [[-0.03, 0.0, 'pear'], [0.04, 0.03, 'apple'], [0.0, 0.05, 'pear']]) SB.add(k, sphereGeo(0.042, 9, 7), m4(sx - 0.34 + bx, ty + 0.07, sz - 0.02 + bz, 0, 0, 0, 1, 0.86, 1));
    addBookFlat(ctx, SB, sx + 0.14, ty, sz - 0.05, 0.24, 0.32, 0.05, 0.22, 'bookBlue');
    addBookFlat(ctx, SB, sx + 0.15, ty + 0.05, sz - 0.04, 0.21, 0.28, 0.042, -0.1, 'bookOchre');
    const sc = addCandleStick(ctx, SB, sx + 0.58, ty, sz - 0.05, 0.95);
    addFlameSprite(ctx, sc.flameX, sc.flameY, sc.flameZ, 0.08, 0xffd27a, ctx.groups.south);
    addMug(ctx, SB, sx + 0.86, ty, sz - 0.02, 2.1, 'ceramicBlue');
    for (let k = 0; k < 2; k++) addScroll(ctx, SB, m4(0, 0, 0), sx - 0.02, ty + 0.034 + k * 0.062, sz - 0.10, 0.034, 0.32, 'x', 'parchment', k ? 'leatherGreen' : 'leatherRed');

    // 벽면 액자 — 「마을 헌장」 (나무 액자 + 황동 모서리)
    {
      const fx = 0.30, fy = 1.95, fz = R.maxZ - 0.155, fw = 1.36, fh = 0.94;
      SB.add('oakDark', bevelBoxGeo(fw + 0.12, 0.085, 0.07, 0.02, 2), m4(fx, fy + fh / 2 + 0.04, fz));
      SB.add('oakDark', bevelBoxGeo(fw + 0.12, 0.085, 0.07, 0.02, 2), m4(fx, fy - fh / 2 - 0.04, fz));
      SB.add('oakDark', bevelBoxGeo(0.085, fh, 0.07, 0.02, 2), m4(fx - fw / 2 - 0.04, fy, fz));
      SB.add('oakDark', bevelBoxGeo(0.085, fh, 0.07, 0.02, 2), m4(fx + fw / 2 + 0.04, fy, fz));
      for (const [mx, my] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) SB.add('brass', bevelBoxGeo(0.10, 0.10, 0.03, 0.014, 1), m4(fx + mx * (fw / 2 + 0.04), fy + my * (fh / 2 + 0.04), fz - 0.035));
      const g = new THREE.PlaneGeometry(fw, fh);
      const ch = new THREE.Mesh(g, M.charter);
      ch.position.set(fx, fy, fz - 0.028);
      ch.rotation.y = Math.PI; // 남벽 → 방 안(-z)을 향해
      ch.name = 'VillageCharter';
      ctx.wallGroups.south.add(ch);
    }
    // 페그 옷걸이 + 촌장의 초록 망토
    {
      const px = 2.42, py = 1.72, pz = R.maxZ - 0.155;
      SB.add('oakDark', bevelBoxGeo(0.92, 0.10, 0.05, 0.016, 2), m4(px, py, pz));
      for (const dx of [-0.32, -0.08, 0.16, 0.36]) {
        SB.add('oak', cylMGeo(0.017, 0.02, 0.13, 8), m4(px + dx, py, pz - 0.085, Math.PI / 2, 0, 0));
        SB.add('oak', sphereGeo(0.026, 7, 5), m4(px + dx, py, pz - 0.15));
      }
      SB.add('clothGreen', bevelBoxGeo(0.44, 0.24, 0.11, 0.05, 2), m4(px + 0.02, py - 0.13, pz - 0.13, 0, 0, 0.03));
      SB.add('clothGreen', bevelBoxGeo(0.40, 0.76, 0.095, 0.04, 2), m4(px + 0.02, py - 0.60, pz - 0.15, 0, 0, 0.025));
      SB.add('clothGreen', bevelBoxGeo(0.13, 0.62, 0.07, 0.03, 2), m4(px + 0.17, py - 0.59, pz - 0.12, 0, 0, 0.08));
      SB.add('gold', torusGeo(0.05, 0.014, 6, 12), m4(px + 0.02, py - 0.25, pz - 0.115, Math.PI / 2, 0, 0));
      // 가죽 가방
      SB.add('leather', bevelBoxGeo(0.26, 0.23, 0.11, 0.03, 2), m4(px - 0.38, py - 0.34, pz - 0.125));
      SB.add('leatherDark', bevelBoxGeo(0.27, 0.12, 0.03, 0.02, 2), m4(px - 0.38, py - 0.28, pz - 0.19, 0.12, 0, 0));
      SB.add('brass', bevelBoxGeo(0.035, 0.04, 0.02, 0.008, 1), m4(px - 0.38, py - 0.33, pz - 0.205));
      SB.add('leatherDark', torusGeo(0.075, 0.012, 5, 12, Math.PI), m4(px - 0.38, py - 0.22, pz - 0.1));
    }
  }

  /* ── 천장 가로보에 매단 철제 등롱 (방 가운데 오른쪽) ── */
  {
    const lx = 1.55, lz = 0.35;
    for (let i = 0; i < 7; i++) B.add('ironDark', torusGeo(0.032, 0.008, 5, 10), m4(lx, 2.86 - i * 0.05, lz, 0, (i % 2) * Math.PI / 2, 0));
    B.add('iron', torusGeo(0.052, 0.013, 6, 14), m4(lx, 2.50, lz));
    B.add('iron', cylMGeo(0.035, 0.2, 0.115, 12), m4(lx, 2.40, lz));
    B.add('iron', sphereGeo(0.032, 8, 6), m4(lx, 2.475, lz));
    for (const ox of [-1, 1]) for (const oz of [-1, 1]) B.add('iron', bevelBoxGeo(0.024, 0.25, 0.024, 0.008, 1), m4(lx + ox * 0.092, 2.27, lz + oz * 0.092));
    B.add('iron', bevelBoxGeo(0.25, 0.04, 0.25, 0.012, 2), m4(lx, 2.14, lz));
    B.add('iron', cylMGeo(0.015, 0.04, 0.05, 8), m4(lx, 2.105, lz));
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xffc26a });
    glassMat.name = 'lanternGlass';
    ctx.registry.mats.push(glassMat);
    const glass = new THREE.Mesh(boxM(0.162, 0.22, 0.162), glassMat);
    glass.position.set(lx, 2.275, lz);
    glass.name = 'LanternGlass';
    ctx.groups.main.add(glass);
    const sm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffb264, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    sm.name = 'lanternGlow';
    ctx.registry.mats.push(sm);
    const sp = new THREE.Sprite(sm);
    sp.position.set(lx, 2.27, lz); sp.scale.set(1.1, 1.1, 1); sp.renderOrder = 4; sp.name = 'LanternGlow';
    ctx.groups.main.add(sp);
    ctx.lanternSpriteMat = sm;
    const ll = new THREE.PointLight(0xffbe78, 2.9, 8.5, 1.8);
    ll.position.set(lx, 2.22, lz);
    ll.name = 'LanternPointLight';
    ctx.groups.main.add(ll);
    ctx.lanternLight = ll; ctx.lanternBase = 2.9;
  }

  /* ── 북동 모퉁이 3촛대 촛불 스탠드 (황동 + 무쇠) ── */
  {
    const fx = 3.66, fz = -2.86;
    const base = latheGeo([[0, 0], [0.17, 0], [0.18, 0.03], [0.08, 0.06], [0.05, 0.1], [0.045, 0.2], [0.03, 0.24], [0.022, 0.26], [0, 0.26]], 14);
    B.add('ironDark', base, m4(fx, 0, fz));
    B.add('brass', cylMGeo(0.022, 0.026, 1.36, 10), m4(fx, 0.26 + 0.68, fz));
    B.add('brass', sphereGeo(0.045, 10, 7), m4(fx, 0.42, fz));
    B.add('brass', sphereGeo(0.045, 10, 7), m4(fx, 1.36, fz));
    // 세 갈래 팔 + 촛대 3
    const arms = [[-0.19, 0.02, 0.2], [0.19, 0.02, -0.2], [0.0, 0.16, 0]];
    for (let i = 0; i < arms.length; i++) {
      const [ax, az, ay] = arms[i];
      if (i < 2) {
        B.add('brass', cylMGeo(0.013, 0.013, 0.24, 7), m4(fx + ax * 0.5, 1.60, fz + az * 0.5, 0, 0, Math.PI / 2 + (i === 0 ? 0.5 : -0.5)));
      }
      const cx = fx + ax, cy = 1.78 + ay, cz = fz + az;
      B.add('brass', latheGeo([[0, 0], [0.05, 0], [0.054, 0.01], [0.022, 0.02], [0.016, 0.035], [0.012, 0.05], [0.03, 0.058], [0.032, 0.066], [0, 0.066]], 12), m4(cx, cy, cz));
      B.add('wax', cylMGeo(0.019, 0.022, 0.11, 9), m4(cx, cy + 0.066 + 0.055, cz));
      addFlameSprite(ctx, cx, cy + 0.066 + 0.11 + 0.032, cz, 0.08, 0xffd27a);
    }
    const cl = new THREE.PointLight(0xffc27a, 1.25, 4.8, 1.8);
    cl.position.set(fx - 0.02, 1.98, fz + 0.02);
    cl.name = 'CandelabraLight';
    ctx.groups.main.add(cl);
    ctx.candelabraLight = cl; ctx.candelabraBase = 1.25;
  }

  /* ── 창가–벽난로 사이 독서대 (촌장의 열람 장부) ── */
  {
    const lx = -3.48, lz = -1.62;
    B.add('oakDark', latheGeo([[0, 0], [0.22, 0], [0.23, 0.035], [0.09, 0.07], [0.05, 0.14], [0.045, 0.5], [0.055, 0.86], [0.09, 0.94], [0.15, 0.99], [0.15, 1.02], [0, 1.02]], 16), m4(lx, 0, lz));
    B.add('oak', slabGeo(0.52, 0.42, 0.04, 0.04, 0.014, 2), m4(lx, 1.06, lz, -0.38, 0, 0));
    B.add('parchment', slabGeo(0.21, 0.34, 0.02, 0.012, 0.006, 1), m4(lx - 0.035, 1.098, lz, -0.38, 0, 0.06));
    B.add('parchment', slabGeo(0.21, 0.34, 0.02, 0.012, 0.006, 1), m4(lx + 0.175, 1.098, lz, -0.38, 0, -0.06));
    B.add('leatherDark', slabGeo(0.44, 0.36, 0.022, 0.02, 0.008, 1), m4(lx + 0.07, 1.072, lz, -0.38, 0, 0));
    // 등잔 하나
    B.add('brass', latheGeo([[0, 0], [0.06, 0], [0.066, 0.012], [0.045, 0.032], [0.03, 0.06], [0.035, 0.075], [0.02, 0.08], [0, 0.08]], 12), m4(lx + 0.30, 1.06, lz - 0.12, -0.3, 0, 0));
    addFlameSprite(ctx, lx + 0.30, 1.185, lz - 0.155, 0.06, 0xffd27a);
  }

  /* ── 남서 모퉁이 지도 통 + 말아둔 지도 다발 ── */
  {
    const bx = -3.46, bz = 2.78;
    const barrel = latheGeo([[0.0, 0], [0.22, 0], [0.27, 0.18], [0.29, 0.38], [0.27, 0.58], [0.22, 0.74], [0, 0.74]], 18);
    B.add('oak', barrel, m4(bx, 0, bz));
    B.add('ironDark', torusGeo(0.282, 0.015, 5, 22), m4(bx, 0.14, bz, Math.PI / 2, 0, 0));
    B.add('ironDark', torusGeo(0.293, 0.015, 5, 22), m4(bx, 0.38, bz, Math.PI / 2, 0, 0));
    B.add('ironDark', torusGeo(0.282, 0.015, 5, 22), m4(bx, 0.63, bz, Math.PI / 2, 0, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.5;
      const rr = 0.042 + (i % 2) * 0.008;
      B.add('parchment', cylMGeo(rr, rr, 0.92, 10), m4(bx + Math.cos(a) * 0.09, 0.80, bz + Math.sin(a) * 0.09, Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18));
      B.add('parchment', discGeo(rr * 0.95, 10), m4(bx + Math.cos(a) * 0.17, 1.24, bz + Math.sin(a) * 0.17 + 0.02, 0.3, 0, 0));
      B.add(i % 2 ? 'leatherRed' : 'leatherGreen', torusGeo(rr * 1.05, 0.009, 5, 12), m4(bx + Math.cos(a) * 0.115, 1.05, bz + Math.sin(a) * 0.115, Math.PI / 2, 0, 0));
    }
  }

  /* ── 동벽 벽 촛대 (문 북쪽) ── */
  {
    const EB = ctx.wallB.east;
    const sx = R.maxX - 0.105, sy = 1.78, s0z = 0.42;
    EB.add('iron', bevelBoxGeo(0.028, 0.24, 0.11, 0.012, 2), m4(sx, sy, s0z));
    EB.add('iron', cylMGeo(0.014, 0.014, 0.19, 7), m4(sx - 0.095, sy - 0.06, s0z, 0, 0, Math.PI / 2));
    EB.add('iron', torusGeo(0.05, 0.012, 6, 12, Math.PI * 0.9), m4(sx - 0.05, sy - 0.03, s0z, 0, 0, -0.5));
    EB.add('iron', cylMGeo(0.052, 0.035, 0.05, 10), m4(sx - 0.19, sy - 0.04, s0z));
    EB.add('wax', cylMGeo(0.02, 0.024, 0.11, 9), m4(sx - 0.19, sy + 0.04, s0z));
    addFlameSprite(ctx, sx - 0.19, sy + 0.125, s0z, 0.07, 0xffd27a, ctx.groups.east);
  }
  /* ── 서벽(창 남쪽) 벽 촛대 ── */
  {
    const WB = ctx.wallB.west;
    const sx = R.minX + 0.105, sy = 1.78, s0z = 2.28;
    WB.add('iron', bevelBoxGeo(0.028, 0.24, 0.11, 0.012, 2), m4(sx, sy, s0z));
    WB.add('iron', cylMGeo(0.014, 0.014, 0.19, 7), m4(sx + 0.095, sy - 0.06, s0z, 0, 0, Math.PI / 2));
    WB.add('iron', torusGeo(0.05, 0.012, 6, 12, Math.PI * 0.9), m4(sx + 0.05, sy - 0.03, s0z, 0, 0, 0.5));
    WB.add('iron', cylMGeo(0.052, 0.035, 0.05, 10), m4(sx + 0.19, sy - 0.04, s0z));
    WB.add('wax', cylMGeo(0.02, 0.024, 0.11, 9), m4(sx + 0.19, sy + 0.04, s0z));
    addFlameSprite(ctx, sx + 0.19, sy + 0.125, s0z, 0.07, 0xffd27a, ctx.groups.west);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   5) 분위기 — 창발 햇살 기둥 + 먼지 · 따뜻한 황금시간 조명
   ═══════════════════════════════════════════════════════════════════════════ */
function beamQuadGeo(x0, y0, z0a, z0b, x1, y1, z1a, z1b) {
  const pos = [x0, y0, z0a, x0, y0, z0b, x1, y1, z1b, x1, y1, z1a];
  const uv = [0, 0, 0, 1, 1, 1, 1, 0];
  const idx = [0, 2, 1, 0, 3, 2];
  const g = new THREE_NS.BufferGeometry();
  g.setAttribute('position', new THREE_NS.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE_NS.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildAtmosphere(ctx) {
  const { rng, T, quality } = ctx;
  const THREE = ctx.THREE;
  const G = ctx.groups.main;
  const W = ROOM.window;

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xd8c8ac, 0x6a543c, 0.84);
  hemi.name = 'ChiefHouseHemi';
  G.add(hemi);
  const amb = new THREE.AmbientLight(0x9a8a72, 0.26);
  amb.name = 'ChiefHouseAmbient';
  G.add(amb);
  // 서쪽 높은 창으로 들어오는 늦오후 황금빛 햇살 — 남서쪽에서 낮게 들어와 책상·촌장 뒤 책장까지 사선으로 내리꽂힌다
  const sun = new THREE.DirectionalLight(0xffe4bd, 2.35);
  sun.position.set(-9.6, 5.45, 4.6);
  sun.target.position.set(0.9, 0.5, -1.6);
  sun.name = 'ChiefWindowSun';
  if (quality !== 'low' && ctx.opts.shadows !== false) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -5.6; sun.shadow.camera.right = 5.6;
    sun.shadow.camera.top = 5.6; sun.shadow.camera.bottom = -5.6;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 24;
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 0.025;
  }
  G.add(sun); G.add(sun.target);
  ctx.sunLight = sun;

  // 벽난로 화광 (깜빡임)
  const hearth = new THREE.PointLight(0xffa054, 5.6, 12, 1.3);
  hearth.position.set(ROOM.hearth.x, 1.05, -2.15);
  hearth.name = 'HearthPointLight';
  G.add(hearth);
  ctx.hearthLight = hearth; ctx.hearthBase = 5.6;

  // 책상 촛불 (작은 점광)
  const deskCandle = new THREE.PointLight(0xffc27a, 0.95, 3.6, 2.0);
  deskCandle.position.set(ROOM.desk.x + 0.92, ROOM.desk.topY + 0.42, ROOM.desk.z - 0.30);
  deskCandle.name = 'DeskCandleLight';
  G.add(deskCandle);
  ctx.deskCandleLight = deskCandle; ctx.deskCandleBase = 0.95;
  if (quality === 'low') deskCandle.visible = false;

  /* ── 창발 햇살 기둥 (위·아래 두 겹 사면체 띠 + 가운데 띠) — 창 → 책상·융단 앞으로 ── */
  /* #80 — 촌장집 입장 이팩트 보강: 기둥을 더 밝고 풍성하게(3겹) + 먼지·온기 후광 추가 */
  ctx.sunbeams = [];
  const defs = [
    { g: beamQuadGeo(-3.94, W.y1 - 0.02, W.z0 + 0.07, W.z1 - 0.07, 1.45, 0.03, -3.05, -1.75), op: 0.62, seed: 1.7 },
    { g: beamQuadGeo(-3.94, W.y0 + 0.06, W.z0 + 0.07, W.z1 - 0.07, -1.75, 0.03, -1.55, -0.30), op: 0.30, seed: 5.3 },
    { g: beamQuadGeo(-3.94, 1.92, W.z0 + 0.12, W.z1 - 0.12, -0.20, 0.03, -2.60, -1.35), op: 0.42, seed: 9.1 },
    { g: beamQuadGeo(-3.94, W.y1 - 0.04, 0.25, 0.78, 1.30, 0.03, -2.75, -2.30), op: 0.46, seed: 3.3 },
    /* #80 촌장 클로즈업 전용 사선 신광 — 책장 벽 앞을 가로질러 어깨 뒤로 내리꽂히는 황금 빛줄기 */
    { g: beamQuadGeo(-1.55, 2.75, -3.02, -2.70, 1.80, 0.72, -2.86, -2.52), op: 0.95, seed: 6.4 }
  ];
  for (const d of defs) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: d.op }, uSeed: { value: d.seed }, uColor: { value: new THREE.Color(1.0, 0.8, 0.52) } },
      vertexShader: VERT_UV, fragmentShader: BEAM_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    mat.name = 'sunbeam';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(d.g);
    const mesh = new THREE.Mesh(d.g, mat);
    mesh.userData.baseOp = d.op;
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    mesh.name = 'WindowSunbeam';
    G.add(mesh);
    ctx.sunbeams.push(mesh);
  }

  /* ── 햇살 기둥 속을 떠도는 먼지 (Points) ── */
  {
    const DN = 76;
    const pos = new Float32Array(DN * 3);
    const data = [];
    for (let i = 0; i < DN; i++) {
      const y0 = W.y0 + 0.06 + rng() * (W.y1 - W.y0 - 0.1);
      const z0 = W.z0 + 0.08 + rng() * (W.z1 - W.z0 - 0.16);
      const s = 0.06 + rng() * 0.9;
      const dx = 5.37, dy = -(W.y1 - 0.03), dz = -3.30;
      const base = [
        -3.92 + dx * s * ((y0 - 0.03) / (W.y1 - 0.03)) + (rng() - 0.5) * 0.06,
        y0 + (0.03 - y0) * s + (rng() - 0.5) * 0.05,
        z0 + dz * s * ((y0 - 0.03) / (W.y1 - 0.03)) + (rng() - 0.5) * 0.08
      ];
      data.push({ base, ph: rng() * 6.28, sp: 0.16 + rng() * 0.22, amp: 0.03 + rng() * 0.05, sc: 0.6 + rng() * 0.8 });
      pos[i * 3] = base[0]; pos[i * 3 + 1] = base[1]; pos[i * 3 + 2] = base[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: T.glow, color: 0xffe6b0, size: 0.08, sizeAttenuation: true, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
    mat.name = 'dustMotes';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 7; pts.name = 'SunbeamDustMotes';
    G.add(pts);
    ctx.dustFx = { geo, mat, data };
  }

  /* ── #80 클로즈업 신광 속 먼지 — 촌장 어깨 뒤 사선 빛줄기를 따라 반짝이는 입자 26개 ── */
  {
    const CN = 26;
    const pos = new Float32Array(CN * 3);
    const data = [];
    for (let i = 0; i < CN; i++) {
      const u = rng();
      const base = [
        -1.45 + 3.1 * u + (rng() - 0.5) * 0.26,
        2.60 - 1.80 * u + (rng() - 0.5) * 0.22,
        -2.86 + 0.12 * u + (rng() - 0.5) * 0.24
      ];
      data.push({ base, ph: rng() * 6.28, sp: 0.18 + rng() * 0.22, amp: 0.04 + rng() * 0.07 });
      pos[i * 3] = base[0]; pos[i * 3 + 1] = base[1]; pos[i * 3 + 2] = base[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: T.glow, color: 0xffe2a6, size: 0.082, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    mat.name = 'closeupDustMotes';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 8; pts.name = 'CloseupBeamDustMotes';
    G.add(pts);
    ctx.closeDustFx = { geo, mat, data };
  }

  /* ── #80 실내 공중을 천천히 떠도는 온기 먼지 (방 전체 44개) ── */
  {
    const AN = 44;
    const pos = new Float32Array(AN * 3);
    const data = [];
    for (let i = 0; i < AN; i++) {
      const base = [(-3.5 + rng() * 7.0), (0.35 + rng() * 2.55), (-2.9 + rng() * 5.9)];
      data.push({ base, ph: rng() * 6.28, sp: 0.10 + rng() * 0.16, amp: 0.05 + rng() * 0.10, sy: 0.03 + rng() * 0.05 });
      pos[i * 3] = base[0]; pos[i * 3 + 1] = base[1]; pos[i * 3 + 2] = base[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: T.glow, color: 0xffd9a4, size: 0.058, sizeAttenuation: true, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false });
    mat.name = 'ambientDustMotes';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 7; pts.name = 'AmbientWarmDust';
    G.add(pts);
    ctx.ambDustFx = { geo, mat, data };
  }

  /* ── #80 온기 후광 — 벽난로 입구 · 벽 촛대 2 · 책상 촛불 · 창가 햇빛 안개 ── */
  {
    ctx.haloFx = [];
    const halos = [
      { x: ROOM.hearth.x, y: 0.92, z: -2.68, sx: 2.15, sy: 1.75, color: 0xff9a48, op: 0.34, sp: 3.1, ph: 0.4 },
      { x: 3.79, y: 1.90, z: 0.42, sx: 0.62, sy: 0.74, color: 0xffc070, op: 0.36, sp: 6.4, ph: 1.3 },
      { x: -3.79, y: 1.90, z: 2.28, sx: 0.62, sy: 0.74, color: 0xffc070, op: 0.36, sp: 5.8, ph: 2.6 },
      { x: 1.77, y: 1.30, z: -2.05, sx: 0.66, sy: 0.72, color: 0xffd08a, op: 0.30, sp: 7.2, ph: 3.5 },
      { x: -3.72, y: 1.82, z: 0.30, sx: 1.45, sy: 2.05, color: 0xffe4b8, op: 0.20, sp: 1.4, ph: 0.8 }
    ];
    for (const h of halos) {
      const mat = new THREE.SpriteMaterial({ map: T.glow, color: h.color, transparent: true, opacity: h.op, blending: THREE.AdditiveBlending, depthWrite: false });
      mat.name = 'warmHalo';
      ctx.registry.mats.push(mat);
      const s = new THREE.Sprite(mat);
      s.position.set(h.x, h.y, h.z); s.scale.set(h.sx, h.sy, 1); s.renderOrder = 4; s.name = 'WarmHalo';
      G.add(s);
      ctx.haloFx.push({ mat, base: h.op, sp: h.sp, ph: h.ph });
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   충돌체 · 경계
   ═══════════════════════════════════════════════════════════════════════════ */
const COLLIDERS = Object.freeze([
  Object.freeze({ label: 'hearth', x: -2.55, z: -3.02, r: 1.22 }),
  Object.freeze({ label: 'firewood', x: -0.88, z: -3.12, r: 0.50 }),
  Object.freeze({ label: 'shelf1', x: -0.55, z: -3.18, r: 0.58 }),
  Object.freeze({ label: 'shelf2', x: 0.86, z: -3.18, r: 0.58 }),
  Object.freeze({ label: 'shelf3', x: 2.26, z: -3.18, r: 0.58 }),
  Object.freeze({ label: 'desk', x: 0.85, z: -1.75, r: 1.10 }),
  Object.freeze({ label: 'chiefChair', x: 1.71, z: -2.35, r: 0.34 }),
  Object.freeze({ label: 'guestChair', x: -0.57, z: -0.73, r: 0.32 }),
  Object.freeze({ label: 'sideboard', x: 0.30, z: 3.08, r: 0.78 }),
  Object.freeze({ label: 'candelabra', x: 3.66, z: -2.86, r: 0.30 }),
  Object.freeze({ label: 'lectern', x: -3.48, z: -1.62, r: 0.34 }),
  Object.freeze({ label: 'mapBarrel', x: -3.46, z: 2.78, r: 0.42 }),
  Object.freeze({ label: 'logBasket', x: -3.56, z: -2.18, r: 0.26 })
]);
const BOUNDS = Object.freeze({ minX: -3.74, maxX: 3.74, minZ: -3.14, maxZ: 3.14 });

/* ═══════════════════════════════════════════════════════════════════════════
   createDarkEngineChiefHouse(THREE, opts) — 메인 API
   ═══════════════════════════════════════════════════════════════════════════ */
export function createDarkEngineChiefHouse(a, b) {
  let THREE = THREE_NS, opts = {};
  if (a && typeof a === 'object' && a.Scene && a.Mesh && a.Vector3) { THREE = a; opts = b || {}; }
  else if (a && typeof a === 'object') opts = a;

  const seed = (opts.seed === undefined ? DEFAULT_SEED : opts.seed) >>> 0;
  const quality = opts.quality === 'low' ? 'low' : 'high';
  const reducedMotion = opts.reducedMotion === true;

  const registry = { tex: [], mats: [], geos: [] };
  const factory = createPBRFactory(registry.tex);
  const T = buildTextures(factory);
  const M = buildMaterials(T, registry.mats);

  const group = new THREE.Group();
  group.name = 'DarkEngineChiefHouse';
  const groups = {
    main: new THREE.Group(), north: new THREE.Group(), south: new THREE.Group(),
    east: new THREE.Group(), west: new THREE.Group(), ceiling: new THREE.Group()
  };
  groups.main.name = 'ChiefHouseMain';
  groups.north.name = 'ChiefHouseNorth';
  groups.south.name = 'ChiefHouseSouth';
  groups.east.name = 'ChiefHouseEast';
  groups.west.name = 'ChiefHouseWest';
  groups.ceiling.name = 'ChiefHouseCeiling';
  for (const k of Object.keys(groups)) group.add(groups[k]);
  const wallGroups = { north: groups.north, south: groups.south, east: groups.east, west: groups.west };
  const wallB = { north: createBatch(M), south: createBatch(M), east: createBatch(M), west: createBatch(M) };
  const ceilB = createBatch(M);
  const mainB = createBatch(M);

  const ctx = {
    THREE, opts, quality, reducedMotion, seed,
    rng: mulberry32((seed ^ hashSeed('chief-house')) >>> 0),
    registry, T, M, group, groups, wallGroups, mainB, wallB, ceilB,
    updaters: [], flameMats: [], letterGlints: [], sunbeams: []
  };

  /* ── 씬 조립 ── */
  buildArchitecture(ctx);
  buildHearth(ctx);
  buildBookshelves(ctx);
  buildDesk(ctx);
  buildDecor(ctx);
  buildAtmosphere(ctx);

  /* ── 정적 배치 병합 플러시(재질별 1메시) ── */
  mainB.flush(groups.main, 'chiefMain');
  for (const k of Object.keys(wallB)) wallB[k].flush(wallGroups[k], 'wall-' + k);
  ceilB.flush(groups.ceiling, 'ceiling');

  /* ── 상태 · 업데이트 ── */
  let time = 0, letterHL = 0, doorTarget = 0, doorCur = 0, disposed = false, entryFlare = 0;
  const fxRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);

  function update(dtRaw) {
    if (disposed) return;
    const dt = clamp(Number(dtRaw) || 0, 0, 0.05);
    time += dt;
    const t = time;
    /* #50 문짝 스윙 — 경첩 피벗 Y 회전 0(닫힘) → ~107°(바깥으로 열림) */
    doorCur += (doorTarget - doorCur) * Math.min(1, dt * 7.5);
    if (ctx.doorLeaf) ctx.doorLeaf.rotation.y = doorCur * 1.87;
    if (ctx.doorLeakMat) ctx.doorLeakMat.opacity = 0.64 + doorCur * 0.3;

    // 3겹 화염 셰이더 시간 · 깜빡임
    for (const m of ctx.flameMats) {
      m.uniforms.uTime.value = t;
      m.uniforms.uPulse.value = 1 + Math.sin(t * 5.1) * 0.06 + Math.sin(t * 11.3) * 0.03;
    }
    if (ctx.letterBeamMat) ctx.letterBeamMat.uniforms.uTime.value = t;
    /* #80 입장 플레어 감쇠 — 들어오는 순간 햇살·촛불·후광이 잠깐 환하게 번진다 */
    if (entryFlare > 0) entryFlare = Math.max(0, entryFlare - dt * 0.62);
    for (let bi = 0; bi < ctx.sunbeams.length; bi++) {
      const sb = ctx.sunbeams[bi];
      sb.material.uniforms.uTime.value = t;
      sb.material.uniforms.uOpacity.value = (sb.userData.baseOp || 0.2) * (0.88 + 0.12 * Math.sin(t * 0.6 + bi * 1.3)) * (1 + entryFlare * 0.85);
    }
    if (ctx.haloFx) {
      for (const h of ctx.haloFx) h.mat.opacity = h.base * (0.82 + 0.18 * Math.sin(t * h.sp + h.ph)) + entryFlare * 0.22;
    }

    // 벽난로 화광 깜빡임 · 바닥 빛웅덩이
    const flick = Math.sin(t * 9.3) * 0.5 + Math.sin(t * 17.1) * 0.3 + Math.sin(t * 4.1 + 1.7) * 0.2;
    if (ctx.hearthLight) ctx.hearthLight.intensity = ctx.hearthBase * (1 + flick * 0.22) + entryFlare * 3.2;
    if (ctx.hearthGlowMat) ctx.hearthGlowMat.opacity = 0.46 + flick * 0.1 + entryFlare * 0.25;

    // 등롱 · 촛불
    if (ctx.lanternLight) ctx.lanternLight.intensity = ctx.lanternBase * (1 + Math.sin(t * 8.3 + 1.2) * 0.06 + Math.sin(t * 13.1) * 0.04);
    if (ctx.lanternSpriteMat) ctx.lanternSpriteMat.opacity = 0.52 + Math.sin(t * 6.7) * 0.07;
    if (ctx.deskCandleLight) ctx.deskCandleLight.intensity = ctx.deskCandleBase * (1 + Math.sin(t * 11.7 + 0.7) * 0.12 + Math.sin(t * 6.3) * 0.06);
    if (ctx.candelabraLight) ctx.candelabraLight.intensity = ctx.candelabraBase * (1 + Math.sin(t * 9.7 + 2.1) * 0.08 + Math.sin(t * 14.3) * 0.04);

    // 문턱 매트 · 문틈 빛줄 숨쉬기
    M.mat.emissiveIntensity = 0.34 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.2));
    if (ctx.doorLeakMat) ctx.doorLeakMat.opacity = 0.64 + 0.1 * Math.sin(t * 2.6);
    if (ctx.doorPoolMat) ctx.doorPoolMat.opacity = 0.3 + 0.06 * Math.sin(t * 2.2 + 1);

    // 숯불 · 불씨 밝기
    M.ember.emissiveIntensity = 2.1 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3.1) + 0.25 * Math.sin(t * 7.7));

    // 불티(엠버) 상승
    const ef = ctx.emberFx;
    if (ef) {
      const arr = ef.geo.attributes.position.array;
      for (let i = 0; i < ef.data.length; i++) {
        const d = ef.data[i];
        d.age += dt;
        if (d.age >= d.life) { d.age = 0; d.sx = (fxRng() - 0.5) * 0.85; d.sz = -3.06 + (fxRng() - 0.5) * 0.3; }
        const k = d.age / d.life;
        arr[i * 3] = ef.hx + d.sx + Math.sin(t * 2.1 + d.ph) * d.sw * (0.4 + k);
        arr[i * 3 + 1] = 0.36 + d.vy * d.age * (0.7 + 0.3 * (1 - k));
        arr[i * 3 + 2] = d.sz + Math.cos(t * 1.7 + d.ph) * 0.03;
      }
      ef.geo.attributes.position.needsUpdate = true;
      ef.mat.opacity = 0.8 + 0.18 * Math.sin(t * 5.2);
    }

    // 굴뚝 연기
    const sf = ctx.smokeFx;
    if (sf) {
      const arr = sf.geo.attributes.position.array;
      for (let i = 0; i < sf.data.length; i++) {
        const d = sf.data[i];
        d.age += dt;
        if (d.age >= d.life) { d.age = 0; d.dx = (fxRng() - 0.5) * 0.24; d.dz = (fxRng() - 0.5) * 0.22; d.rise = 1.4 + fxRng() * 0.8; d.drift = 0.12 + fxRng() * 0.22; }
        const k = d.age / d.life;
        arr[i * 3] = sf.hx + d.dx + d.drift * d.age + Math.sin(t * 0.9 + d.ph) * 0.08 * k;
        arr[i * 3 + 1] = 4.62 + d.rise * d.age;
        arr[i * 3 + 2] = -3.12 + d.dz + Math.cos(t * 0.8 + d.ph) * 0.06 * k;
      }
      sf.geo.attributes.position.needsUpdate = true;
      sf.mat.opacity = 0.24 + 0.05 * Math.sin(t * 0.7);
    }

    // 햇살 속 먼지
    const df = ctx.dustFx;
    if (df && !reducedMotion) {
      const arr = df.geo.attributes.position.array;
      for (let i = 0; i < df.data.length; i++) {
        const d = df.data[i];
        arr[i * 3] = d.base[0] + Math.sin(t * d.sp + d.ph) * d.amp;
        arr[i * 3 + 1] = d.base[1] + Math.sin(t * d.sp * 0.7 + d.ph * 1.7) * d.amp + Math.sin(t * 0.25 + d.ph) * 0.03;
        arr[i * 3 + 2] = d.base[2] + Math.cos(t * d.sp * 0.9 + d.ph) * d.amp;
      }
      df.geo.attributes.position.needsUpdate = true;
      df.mat.opacity = 0.82 + 0.1 * Math.sin(t * 1.3) + entryFlare * 0.15;
    }
    // #80 실내 공중 온기 먼지 — 아주 느린 부유
    const adf = ctx.ambDustFx;
    if (adf && !reducedMotion) {
      const aarr = adf.geo.attributes.position.array;
      for (let i = 0; i < adf.data.length; i++) {
        const d = adf.data[i];
        aarr[i * 3] = d.base[0] + Math.sin(t * d.sp + d.ph) * d.amp;
        aarr[i * 3 + 1] = d.base[1] + Math.sin(t * d.sp * 0.6 + d.ph * 1.9) * d.sy;
        aarr[i * 3 + 2] = d.base[2] + Math.cos(t * d.sp * 0.8 + d.ph) * d.amp;
      }
      adf.geo.attributes.position.needsUpdate = true;
      adf.mat.opacity = 0.46 + 0.12 * Math.sin(t * 0.9 + 1.2) + entryFlare * 0.2;
    }
    // #80 클로즈업 신광 먼지
    const cdf = ctx.closeDustFx;
    if (cdf && !reducedMotion) {
      const carr = cdf.geo.attributes.position.array;
      for (let i = 0; i < cdf.data.length; i++) {
        const d = cdf.data[i];
        carr[i * 3] = d.base[0] + Math.sin(t * d.sp + d.ph) * d.amp;
        carr[i * 3 + 1] = d.base[1] + Math.sin(t * d.sp * 0.7 + d.ph * 1.6) * d.amp * 0.8;
        carr[i * 3 + 2] = d.base[2] + Math.cos(t * d.sp * 0.9 + d.ph) * d.amp * 0.6;
      }
      cdf.geo.attributes.position.needsUpdate = true;
      cdf.mat.opacity = 0.86 + 0.12 * Math.sin(t * 1.5 + 0.4) + entryFlare * 0.1;
    }

    // 아버지의 편지 금빛 잔광 (은은함 ↔ 강조)
    const pulse = 0.88 + 0.12 * Math.sin(t * 2.3);
    const hl = letterHL;
    if (ctx.letterShineMat) ctx.letterShineMat.opacity = (0.26 + hl * 0.34) * pulse;
    if (ctx.letterPoolMat) ctx.letterPoolMat.opacity = (0.2 + hl * 0.26) * pulse;
    if (ctx.letterBeamMat) ctx.letterBeamMat.uniforms.uOpacity.value = (0.16 + hl * 0.42) * (0.9 + 0.1 * Math.sin(t * 3.1));
    if (ctx.letterLight) ctx.letterLight.intensity = (0.5 + hl * 1.35) * pulse;
    M.letter.emissiveIntensity = 0.1 + hl * 0.5;
    if (ctx.letterGlints) {
      if (ctx.letterPos) {
        for (const s of ctx.letterGlints) {
          const u = s.userData;
          s.position.set(ctx.letterPos.x + Math.cos(u.a + t * u.sp) * u.r, ctx.letterPos.y + u.y0 + Math.sin(t * 0.6 + u.ph) * 0.05 + hl * 0.06, ctx.letterPos.z + Math.sin(u.a + t * u.sp) * u.r * 0.8);
          s.material.opacity = (0.2 + 0.22 * (0.5 + 0.5 * Math.sin(t * 1.9 + u.ph))) * (0.8 + hl * 0.6);
        }
      }
    }

    // 촛불 스프라이트 업데이터
    for (const fn of ctx.updaters) fn(dt, t);
  }

  /** 아버지의 편지 금빛 강조 0..1 (0 = 은은한 잔광, 1 = 주퀘스트 수령 순간의 또렷한 빛) */
  function setLetterHighlight(p) {
    letterHL = clamp(Number(p) || 0, 0, 1);
    if (ctx.letterBeamMat) ctx.letterBeamMat.uniforms.uOpacity.value = (0.16 + letterHL * 0.42);
    if (ctx.letterLight) ctx.letterLight.intensity = 0.5 + letterHL * 1.35;
    if (ctx.letterShineMat) ctx.letterShineMat.opacity = 0.26 + letterHL * 0.34;
    if (ctx.letterPoolMat) ctx.letterPoolMat.opacity = 0.2 + letterHL * 0.26;
    M.letter.emissiveIntensity = 0.1 + letterHL * 0.5;
    return letterHL;
  }

  /** #80 촌장집 입장 플레어 0..1 — 들어오는 순간 햇살·촛불·후광·먼지가 잠깐 환하게 번진다 */
  function setEntryFlare(p) {
    entryFlare = clamp(Number(p) || 0, 0, 1);
    return entryFlare;
  }
  /** #80 분위기 실측(QA) — 햇살 기둥·먼지·후광·플레어 */
  function atmoInfo() {
    return {
      version: MODULE_VERSION,
      sunbeams: ctx.sunbeams.length,
      beamOps: ctx.sunbeams.map(s => Math.round((s.material.uniforms.uOpacity.value || 0) * 1000) / 1000),
      dust: ctx.dustFx ? ctx.dustFx.data.length : 0,
      ambientDust: ctx.ambDustFx ? ctx.ambDustFx.data.length : 0,
      closeDust: ctx.closeDustFx ? ctx.closeDustFx.data.length : 0,
      halos: ctx.haloFx ? ctx.haloFx.length : 0,
      flare: Math.round(entryFlare * 100) / 100,
      hearth: ctx.hearthLight ? Math.round(ctx.hearthLight.intensity * 100) / 100 : 0,
      lantern: ctx.lanternLight ? Math.round(ctx.lanternLight.intensity * 100) / 100 : 0,
      sun: ctx.sunLight ? Math.round(ctx.sunLight.intensity * 100) / 100 : 0
    };
  }

  /** 카메라가 벽 바깥으로 나가면 가까운 벽을 숨겨 내부를 보여준다(컷어웨이) */
  function cullForCamera(p) {
    if (!p) return;
    groups.south.visible = !(p.z > ROOM.maxZ + 0.2);
    groups.north.visible = !(p.z < ROOM.minZ - 0.2);
    groups.east.visible = !(p.x > ROOM.maxX + 0.2);
    groups.west.visible = !(p.x < ROOM.minX - 0.2);
    // 방 밖(디오라마 조감)에서는 천장 들보를 숨겨 내부가 가리지 않게
    groups.ceiling.visible = Math.abs(p.x) <= ROOM.maxX + 0.15 && Math.abs(p.z) <= ROOM.maxZ + 0.15;
    if (ctx.doorLeaf) ctx.doorLeaf.visible = groups.east.visible || doorCur > 0.02;
  }

  function getStats() {
    let meshes = 0, triangles = 0, sprites = 0, points = 0, lights = 0;
    group.traverse(o => {
      if (o.isMesh) {
        meshes++;
        const g = o.geometry;
        if (g && g.index) triangles += g.index.count / 3;
        else if (g && g.attributes.position) triangles += g.attributes.position.count / 3;
      } else if (o.isSprite) sprites++;
      else if (o.isPoints) points++;
      else if (o.isLight) lights++;
    });
    return {
      meshes, sprites, points, lights,
      triangles: Math.round(triangles),
      materials: registry.mats.length,
      textures: registry.tex.length,
      drawCallsApprox: meshes + sprites + points
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (group.parent) group.parent.remove(group);
    group.traverse(o => { if (o.geometry) { try { o.geometry.dispose(); } catch (e) {} } });
    for (const g of registry.geos) { try { g.dispose(); } catch (e) {} }
    for (const m of registry.mats) { try { m.dispose(); } catch (e) {} }
    for (const t of registry.tex) { try { t.dispose(); } catch (e) {} }
    ctx.flameMats.length = 0;
    ctx.updaters.length = 0;
  }

  // 초기 상태 반영
  update(0);

  return {
    moduleId: MODULE_ID, version: MODULE_VERSION,
    group,
    anchors: ANCHORS,
    colliders: COLLIDERS,
    bounds: BOUNDS,
    room: ROOM,
    presets: CAMERA_PRESETS,
    update,
    setLetterHighlight,
    setEntryFlare,
    atmoInfo,
    getEntryFlare: () => entryFlare,
    getLetterHighlight: () => letterHL,
    setDoorOpen: (p) => { doorTarget = clamp(Number(p) || 0, 0, 1); return doorTarget; },
    getDoorOpen: () => doorCur,
    getDoorTarget: () => doorTarget,
    cullForCamera,
    getStats,
    dispose
  };
}

export default createDarkEngineChiefHouse;
