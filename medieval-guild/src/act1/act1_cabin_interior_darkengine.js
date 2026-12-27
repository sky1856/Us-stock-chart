// act1_cabin_interior_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 「아버지의 외진 오두막 — 실내」 다크엔진 3D 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 기준(2026-12-25): "사실적으로 만들어" · "너무 각지고 퀄리티 떨어져" · "2d게임처럼 하지말라고" ·
//   "마을은 휴식공간 따뜻한 느낌" · "필요한 각만 살리고 라운드 필요한 부분은 부드럽게" · "오두막은?"
//   → 평면·각진 박스 placeholder(act1_world.js buildIndoor)를 대체하는 실사 다크엔진 오두막 실내 모듈.
//
// · 0원 재사용: viewer-vfx.html 의 3겹 노이즈 GLSL 화염 셰이더(NOISE_GLSL · FLAME_FRAG)를 그대로 쓰고
//   (EffectComposer / UnrealBloomPass / HalfFloat 미사용 — Three.js r169 로컬 벤더 ES 모듈, iOS 60fps 안전),
//   interior3d_v95.js 의 절차 DataTexture PBR · 배치 병합 · 자원 수명주기 패턴을 잇는다.
//
// · 사용법(미리보기: medieval-guild/cabin-interior-preview.html):
//     import { createDarkEngineCabinInterior, CAMERA_PRESETS } from './src/act1/act1_cabin_interior_darkengine.js';
//     const cabin = createDarkEngineCabinInterior(THREE, { quality: 'high' });   // 또는 (opts) 만 — 내부 THREE 사용
//     scene.add(cabin.group);
//     cabin.update(dt);                       // 불꽃 uTime · 횃불 깜빡임 · 불티 · 연기 · 먼지 · 상자 잔광
//     cabin.setChestOpen(0..1);               // 참나무 유품 상자 뚜껑 열림(애니메이션) — 1 = 활짝
//     cabin.cullForCamera(camera.position);   // 카메라가 벽 밖으로 나가면 가까운 통나무 벽을 숨김(컷어웨이)
//     cabin.anchors → { spawn, chest, door, hearth }  ·  cabin.colliders (원형 충돌체 배열)  ·  cabin.bounds
//     cabin.dispose();                        // 지오메트리·재질·텍스처·라이트 전부 해제
//
// · 좌표계: 1유닛 = 1m · y=0 바닥 · +X 동(문) · +Z 남(스폰). 1막 act1_config.js WORLD.cabin 닻과 같은 자리:
//     방 6.5 × 5.5m (벽 중심 x ±3.25 · z ±2.75) · 유품 상자 (-0.15, -1.35) · 문 (3.25, 1.45) · 스폰 (-0.25, 1.55)
//     벽난로 (북벽 중앙 -1.95, 앞면 z -1.85) · 창문 (서벽 z 0.225, y 1.09..2.38)
// · Math.random 금지(시드 mulberry32 고정) · 텍스처 전부 DataTexture 절차 생성(Node 헤드리스에서도 동작).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE_NS from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'act1_cabin_interior_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x0cab1d;
export const TAU = Math.PI * 2;

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 방 치수 · 닻 · 카메라 프리셋 · 충돌체
   ═══════════════════════════════════════════════════════════════════════════ */
export const ROOM = Object.freeze({
  minX: -3.25, maxX: 3.25, minZ: -2.75, maxZ: 2.75, height: 2.94,
  inner: Object.freeze({ minX: -3.06, maxX: 3.06, minZ: -2.57, maxZ: 2.57 }),
  logR: 0.146, logStep: 0.265, logRows: 11,
  window: Object.freeze({ z0: -0.50, z1: 0.95, y0: 1.086, y1: 2.384 }),
  door: Object.freeze({ z0: 0.92, z1: 1.98, h: 2.12 })
});

/* ══════════════════════════════════════════════════════════════════════════
   참나무 침대 기준표(동결) — 2026-12-26 박지훈 님 실기기 IMG_3634 "침대가 작아"
   · 길이 1.92→2.52m(+0.60) · 폭 1.16→1.36m(+0.20) — 머리판 zH=-2.56(북벽) 고정, 발치판을 −0.64→−0.04 로 늘림
   · lie — 누운 자세 기준점(발바닥 y=0 원점 · rotX −1.52): 머리는 베개(z −2.07) 위, 발은 발치판 안쪽 여유 ~0.48m
   · wake — 기상 후 침대 옆에 서는 자리(확장한 침대 충돌체 밖으로 물러남 · yaw 는 config 값 유지)
   · wakeCam — 기상 클로즈업 카메라(확장 침대가 프레임 안에 들어오도록 보정)
   ══════════════════════════════════════════════════════════════════════ */
export const BED = Object.freeze({
  bx: 2.325, x0: 1.645, x1: 3.005, zH: -2.56, zF: -0.04,
  length: 2.52, width: 1.36,
  lie: Object.freeze({ x: 2.325, y: 0.66, z: -0.52, rotX: -1.52 }),
  wake: Object.freeze({ x: 1.20, z: 0.00 }),
  wakeCam: Object.freeze({ pos: Object.freeze([0.40, 2.40, -0.40]), aim: Object.freeze([2.10, 0.60, -1.10]) })
});

export const ANCHORS = Object.freeze({
  spawn: Object.freeze({ x: -0.25, y: 0, z: 1.55, yaw: Math.PI }),
  chest: Object.freeze({ x: -0.15, y: 0, z: -1.35 }),
  door: Object.freeze({ x: 3.25, y: 0, z: 1.45, outsideX: 3.55 }),
  hearth: Object.freeze({ x: -1.95, y: 0.14, z: -2.15 }),
  bed: BED
});

export const CAMERA_PRESETS = Object.freeze({
  overview: Object.freeze({ id: 'overview', label: '전체 실내', icon: '🏠', theta: 0.46, phi: 0.50, dist: 7.5, fov: 50, target: [-0.30, 0.86, -0.25] }),
  chest: Object.freeze({ id: 'chest', label: '유품 상자', icon: '📦', theta: 0.42, phi: 0.30, dist: 3.15, fov: 42, target: [-0.15, 0.60, -1.32] }),
  hearth: Object.freeze({ id: 'hearth', label: '벽난로 & 창가', icon: '🔥', theta: 0.67, phi: 0.20, dist: 3.72, fov: 56, target: [-2.15, 1.12, -1.45] })
});
export const PRESET_IDS = Object.freeze(['overview', 'chest', 'hearth']);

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
  function createPBR(size, fn, opts = {}) {
    const N = size;
    const hgt = new Float32Array(N * N);
    const albedo = new Uint8Array(N * N * 4);
    const rough = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) {
      const v = (y + 0.5) / N;
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N;
        const s = fn(u, v);
        const i = y * N + x;
        hgt[i] = s.h;
        albedo[i * 4] = c8(s.r); albedo[i * 4 + 1] = c8(s.g); albedo[i * 4 + 2] = c8(s.b); albedo[i * 4 + 3] = 255;
        const r8 = Math.round(clamp(s.rough, 0, 1) * 255);
        rough[i * 4] = r8; rough[i * 4 + 1] = r8; rough[i * 4 + 2] = r8; rough[i * 4 + 3] = 255;
      }
    }
    const nrm = new Uint8Array(N * N * 4);
    const strength = opts.strength === undefined ? 2.2 : opts.strength;
    for (let y = 0; y < N; y++) {
      const yd = ((y - 1 + N) % N) * N, yu = ((y + 1) % N) * N, yc = y * N;
      for (let x = 0; x < N; x++) {
        const xl = (x - 1 + N) % N, xr = (x + 1) % N;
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
      map: mkDataTex(albedo, N, N, true),
      normalMap: mkDataTex(nrm, N, N, false),
      roughnessMap: mkDataTex(rough, N, N, false)
    };
  }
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
  return { register, createPBR, createAlphaTex, setClamp };
}

/* ═══════════════════════════════════════════════════════════════════════════
   절차 PBR 텍스처 — 오래된 통나무 · 참나무 가구재 · 널빤지 바닥 · 통나무 단면(나이테) ·
   강돌 석조 · 큰 판석 · 그을린 화덕 돌 · 직조 러그 · 누비 이불 · 린넨 · 가문 문장 · 창 유리 · 문턱 매트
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

  // 1) 통나무 겉면 (오래된 벌목 참나무 — 볕 든 꿀빛 참나무)
  T.woodLog = woodSet(160, 101, [80, 60, 39], [172, 136, 96], 8, 2.4);
  // 2) 참나무 가구재 (들보·상자·테이블 — 더 진하고 윤기 있는 호두빛)
  T.woodOak = woodSet(160, 211, [64, 46, 29], [154, 118, 76], 10, 2.2);
  // 3) 널빤지 바닥 (밝은 꿀참나무 — 조각별 재질 톤·UV 이동으로 판마다 결이 다르게)
  T.woodFloor = woodSet(160, 401, [100, 77, 51], [190, 156, 112], 7, 2.3);

  // 4) 통나무 단면 — 나이테 + 방사 균열 + 껍질 테두리
  T.logEnd = f.createPBR(128, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const r = Math.hypot(dx, dy) * 2;
    const a = Math.atan2(dy, dx);
    const wob = pfbm(Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5, 4, 4, 501, 2) * 0.09;
    const rings = 0.5 + 0.5 * Math.sin((r + wob) * 34);
    const crack = Math.pow(1 - Math.abs(Math.sin(a * 3 + 0.6)), 8) * smoothstep01((r - 0.25) / 0.5);
    const barkEdge = smoothstep01((r - 0.8) / 0.18);
    const t = clamp(rings * 0.75 + 0.25 * pfbm(u, v, 8, 8, 503, 2) - crack * 0.55, 0, 1);
    let rC = lerp(132, 212, t), gC = lerp(98, 172, t), bC = lerp(62, 120, t);
    rC = lerp(rC, 72, barkEdge * 0.82); gC = lerp(gC, 52, barkEdge * 0.82); bC = lerp(bC, 34, barkEdge * 0.82);
    return { r: c8(rC), g: c8(gC), b: c8(bC), h: 0.5 + rings * 0.25 - crack * 0.4, rough: 0.78 + 0.14 * (1 - t) };
  }, { strength: 1.8 });

  // 5) 강돌(riverstone) 석조 — 보로노이 셀 돌 + 어두운 메마름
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

  // 6) 큰 판석 — 화덕 앞·바닥 판석 (따뜻한 사암/점판암)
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
    const v0 = lerp(78, 138, n) * tone * seam * crack;
    return { r: c8(v0 * 1.04), g: c8(v0 * 0.97), b: c8(v0 * 0.88), h: seam * (0.35 + n * 0.45) + fine * 0.08, rough: 0.86 + 0.1 * fine };
  }, { strength: 2.2 });

  // 7) 그을린 화덕 돌 — 숯 검정 + 재 회색 (거의 새까만 화덕 안)
  T.sootStone = f.createPBR(112, (u, v) => {
    const row = Math.floor(v * 5), fy = v * 5 - row;
    const bx = (u + (row % 2) * 0.5) * 3, fx = bx - Math.floor(bx);
    const mortar = (Math.min(fy, 1 - fy) < 0.06 || Math.min(fx, 1 - fx) < 0.045) ? 0.42 : 1;
    const soot = pfbm(u, v, 4, 4, 801, 3);
    const grain = pn(u, v, 48, 48, 803);
    const v0 = lerp(8, 38, soot) * mortar + grain * 8;
    return { r: c8(v0 * 1.06), g: c8(v0 * 0.94), b: c8(v0 * 0.84), h: mortar * (0.4 + grain * 0.4), rough: 0.95 };
  }, { strength: 2.6 });

  // 8) 직조 러그 — 전체 1장(타일 X). 테두리 3단 · 중심 메달리온 다이아 · 모서리 문양 · 술 장식
  T.rug = f.createPBR(256, (u, v) => {
    const x = u - 0.5, y = v - 0.5;
    const ax = Math.abs(x), ay = Math.abs(y);
    const weave = ((Math.floor(u * 160) + Math.floor(v * 128)) % 2) * 0.075 - 0.038;
    const fuzz = (pn(u, v, 90, 80, 901) - 0.5) * 0.14;
    const edge = Math.min(u, 1 - u, v, 1 - v);
    let r = 110, g = 40, b = 30, h = 0.42;
    if (edge < 0.045) { r = 52; g = 32; b = 19; h = 0.38; }
    else if (edge < 0.085) { r = 184; g = 140; b = 64; h = 0.56; }
    else if (edge < 0.108) { r = 60; g = 31; b = 20; h = 0.4; }
    if (edge >= 0.108) {
      const vv = 0.9 + 0.22 * (pfbm(u, v, 5, 4, 903, 2) - 0.5);
      r = 112 * vv; g = 40 * vv; b = 30 * vv;
      const dm = ax + ay;
      if (dm < 0.30 && dm > 0.262) { r = 196; g = 150; b = 64; h = 0.55; }
      else if (dm < 0.228 && dm > 0.204) { r = 62; g = 80; b = 52; h = 0.55; }
      else if (dm < 0.162) { r = 188; g = 142; b = 60; h = 0.55; }
      if (dm < 0.088) { r = 58; g = 34; b = 26; h = 0.6; }
      if (dm < 0.042) { r = 206; g = 164; b = 82; h = 0.65; }
      if (Math.abs((ax - 0.405) + (ay - 0.415)) < 0.028) { r = 190; g = 146; b = 64; h = 0.55; }
      if (Math.abs(ax - 0.245) + Math.abs(ay - 0.245) < 0.036) { r = 192; g = 148; b = 66; h = 0.55; }
      if (Math.abs(ax - 0.245) + Math.abs(ay - 0.245) < 0.014) { r = 60; g = 32; b = 22; h = 0.45; }
    }
    r += weave * 255 * 0.4 + fuzz * 120; g += weave * 255 * 0.34 + fuzz * 100; b += weave * 255 * 0.28 + fuzz * 80;
    if (v < 0.012 || v > 0.988) {
      const fr = 0.6 + 0.4 * Math.sin(u * 330);
      r = 200 * fr; g = 178 * fr; b = 138 * fr; h = 0.3;
    }
    return { r: c8(clamp(r, 0, 255)), g: c8(clamp(g, 0, 255)), b: c8(clamp(b, 0, 255)), h: h + weave * 2.2, rough: 0.95 };
  }, { strength: 2.0 });
  f.setClamp(T.rug);

  // 9) 누비 이불 — 진홍 바탕 + 금빛/숲색 격자(타탄) + 바느질 홈
  T.quilt = f.createPBR(144, (u, v) => {
    const stitch = ((u * 28) % 1 < 0.08 || (v * 28) % 1 < 0.08) ? 0.86 : 1;
    const mu = Math.abs(((u * 2) % 1) - 0.25) < 0.06 || Math.abs(((u * 2) % 1) - 0.75) < 0.06;
    const mv = Math.abs(((v * 2) % 1) - 0.25) < 0.06 || Math.abs(((v * 2) % 1) - 0.75) < 0.06;
    let r = 122, g = 44, b = 36;
    if (mu) { r = 178; g = 132; b = 58; }
    if (mv) { r = lerp(r, 64, 0.55); g = lerp(g, 82, 0.55); b = lerp(b, 52, 0.55); }
    if (mu && mv) { r = 202; g = 158; b = 80; }
    const weave = ((Math.floor(u * 170) + Math.floor(v * 130)) % 2) * 0.07 - 0.035;
    const weave2 = pn(u, v, 48, 48, 1001) - 0.5;
    const m = (0.9 + weave + weave2 * 0.2) * stitch;
    return { r: c8(r * m), g: c8(g * m), b: c8(b * m), h: 0.45 + weave * 2.4 + weave2 * 0.3, rough: 0.94 };
  }, { strength: 2.0 });

  // 10) 린넨 — 베갯잇 · 매트리스 · 망토
  T.linen = f.createPBR(112, (u, v) => {
    const weave = ((Math.floor(u * 120) + Math.floor(v * 120)) % 2) * 0.06 - 0.03;
    const thread = pn(u, v, 90, 12, 1101) * 0.5 + pn(u, v, 12, 90, 1103) * 0.5 - 0.5;
    const stain = pfbm(u, v, 2, 2, 1105, 2) * 0.1 - 0.05;
    const m = 1 + weave + thread * 0.16 + stain;
    return { r: c8(222 * m), g: c8(208 * m), b: c8(182 * m), h: 0.45 + weave * 2.2 + thread * 0.4, rough: 0.9 };
  }, { strength: 1.8 });

  // 11) 퇴역 전설 기사 가문의 문장 — 감청 바탕 · 금 테두리 · 진홍 셰브런 · 검 + 등불
  T.heraldry = f.createPBR(208, (u, v) => {
    const x = u, y = 1 - v;
    const weave = ((Math.floor(u * 140) + Math.floor(v * 140)) % 2) * 0.05 - 0.025;
    const n = (pfbm(u, v, 6, 6, 1201, 2) - 0.5) * 0.1;
    let r = 26, g = 40, b = 72, h = 0.4;
    const ed = Math.min(x, 1 - x, y, 1 - y);
    if (ed < 0.045) { r = 178; g = 136; b = 58; h = 0.6; }
    else if (ed < 0.062) { r = 54; g = 34; b = 20; h = 0.4; }
    if (ed >= 0.062) {
      const cyv = 0.27 + (0.5 - Math.abs(x - 0.5)) * 0.92;
      const dd = Math.abs(y - cyv);
      if (dd < 0.062) { r = 122; g = 32; b = 26; h = 0.55; }
      if (dd >= 0.045 && dd < 0.062) { r = 190; g = 148; b = 66; h = 0.6; }
      if (Math.abs(x - 0.5) < 0.017 && y > 0.10) { r = 206; g = 206; b = 198; h = 0.75; }
      if (Math.abs(x - 0.5) < 0.11 && Math.abs(y - 0.275) < 0.018) { r = 196; g = 154; b = 68; h = 0.7; }
      if (Math.hypot(x - 0.5, y - 0.235) < 0.032) { r = 196; g = 154; b = 68; h = 0.7; }
      const lx = Math.abs(x - 0.5), ly = y - 0.675;
      if (lx < 0.05 && Math.abs(ly) < 0.075) { r = 250; g = 210; b = 110; h = 0.85; }
      if (lx < 0.075 && Math.abs(Math.abs(ly) - 0.085) < 0.016) { r = 196; g = 154; b = 68; h = 0.7; }
      if (lx < 0.06 && Math.abs(ly) < 0.012) { r = 196; g = 154; b = 68; h = 0.7; }
      if (Math.hypot(x - 0.5, y - 0.795) < 0.026) { r = 196; g = 154; b = 68; h = 0.7; }
      for (const [sx, sy] of [[0.22, 0.8], [0.78, 0.8], [0.5, 0.87]]) {
        if (Math.hypot(x - sx, y - sy) < 0.024) { r = 210; g = 170; b = 80; h = 0.65; }
      }
    }
    const m = 1 + weave + n;
    return { r: c8(r * m), g: c8(g * m), b: c8(b * m), h, rough: 0.72 + 0.15 * (1 - h) };
  }, { strength: 1.7 });
  f.setClamp(T.heraldry);

  // 12) 창 유리 발광 — 황금빛 늦오후 하늘 + 바깥 숲 실루엣(대비 강한 원화풍 패널 · toneMapped=false 로 그대로 발광)
  T.glassGlow = f.createAlphaTex(128, 128, (u, vRaw) => {
    const v = 1 - vRaw; // DataTexture flipY=false → v=1 이 화면 위(하늘), v=0 이 아래(숲)
    const cloud = pfbm(u, v, 3, 3, 1301, 3);
    const sunGlow = Math.exp(-((Math.pow((u - 0.4) / 0.26, 2) + Math.pow((v - 0.24) / 0.24, 2))));
    // 하늘: 윗쪽 연한 황금 → 아랫쪽 주홍빛 노을
    let r = lerp(255, 242, v), g = lerp(218, 160, v), b = lerp(138, 72, v);
    // 구름 띠
    const cl = smoothstep01((cloud - 0.5) / 0.22) * (1 - smoothstep01((v - 0.5) / 0.2));
    r = lerp(r, 255, cl * 0.55); g = lerp(g, 232, cl * 0.55); b = lerp(b, 178, cl * 0.55);
    // 해 고리
    r = lerp(r, 255, sunGlow * 0.9); g = lerp(g, 244, sunGlow * 0.9); b = lerp(b, 200, sunGlow * 0.9);
    // 먼 능선 + 울창한 숲 실루엣(아래 45%)
    const hillEdge = 0.66 + 0.06 * Math.sin(u * 5.2 + 0.8) + 0.03 * pfbm(u, 0.1, 4, 2, 1311, 2);
    const hill = smoothstep01((v - hillEdge) / 0.03);
    const treeEdge = 0.5 + 0.1 * (pfbm(u, 0.3, 7, 3, 1313, 2) - 0.5) + 0.06 * Math.sin(u * 13.0 + 1.7);
    const leaf = smoothstep01((v - treeEdge) / 0.05) * (0.72 + 0.28 * pfbm(u, v, 16, 16, 1303, 2));
    r = lerp(r, 92, hill * 0.85); g = lerp(g, 102, hill * 0.85); b = lerp(b, 48, hill * 0.85);
    r = lerp(r, 38, leaf * 0.93); g = lerp(g, 56, leaf * 0.93); b = lerp(b, 26, leaf * 0.93);
    // 잎사귀 틈으로 사는 햇살 반점
    const glint = leaf * Math.pow(Math.max(0, pfbm(u, v, 24, 24, 1321, 2) - 0.62), 2) * 6.0;
    r += glint * 190; g += glint * 160; b += glint * 60;
    // 창틀 가장자리 그림자
    const edge = Math.min(u, 1 - u, v, 1 - v) * 2;
    const vig = 0.58 + 0.42 * smoothstep01(edge / 0.22);
    return [c8(r * vig), c8(g * vig), c8(b * vig), 255];
  }, { srgb: true, wrapS: THREE_NS.ClampToEdgeWrapping, wrapT: THREE_NS.ClampToEdgeWrapping });

  // 13) 문턱 매트 — 바깥(+u)을 향한 금빛 화살표 문양 + 짚 직조
  T.mat = f.createPBR(128, (u, v) => {
    const weave = ((Math.floor(u * 40) + Math.floor(v * 74)) % 2) * 0.08 - 0.04;
    const n = pn(u, v, 40, 70, 1401) - 0.5;
    const ed = Math.min(u, 1 - u, v, 1 - v);
    let r = 96, g = 74, b = 46, h = 0.4;
    if (ed < 0.07) { r = 172; g = 130; b = 60; h = 0.6; }
    else {
      const cv = u * 2.3 + Math.abs(v - 0.5) * 1.3;
      const fq = cv - Math.floor(cv);
      if (fq > 0.30 && fq < 0.55) { r = 198; g = 154; b = 70; h = 0.56; }
    }
    const m = 1 + weave + n * 0.25;
    return { r: c8(r * m), g: c8(g * m), b: c8(b * m), h, rough: 0.93 };
  }, { strength: 2.0 });
  f.setClamp(T.mat);

  // 14) 가산 글로우 · 연기 · 상자 틈새 선글로우 (알파)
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
   재질 — 절차 PBR(알베도+노멀+거칠기) · 타일 크기(m) · 금속/유리/양초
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

  pbr('logA', T.woodLog, 1.05);
  pbr('logB', T.woodLog, 1.05, { color: 0xe2cdb4 });
  pbr('logEnd', T.logEnd, 1, { color: 0xfff0dc, normalScale: new THREE_NS.Vector2(0.8, 0.8) });

  pbr('oak', T.woodOak, 0.95);
  pbr('oakDark', T.woodOak, 0.95, { color: 0xa8927c });
  pbr('oakPale', T.woodOak, 0.95, { color: 0xffe6c8 });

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

  pbr('quilt', T.quilt, 0.85, { normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('linen', T.linen, 0.55);
  pbr('rug', T.rug, 1, { normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('heraldry', T.heraldry, 1, { normalScale: new THREE_NS.Vector2(0.6, 0.6) });
  pbr('mat', T.mat, 0.7, { emissiveMap: T.mat.map, emissive: 0xffb24a, emissiveIntensity: 0.35 });

  std('leather', { color: 0x5c3a22, roughness: 0.72 });
  std('leatherDark', { color: 0x3c2414, roughness: 0.78 });
  std('clay', { color: 0xa9603c, roughness: 0.8 });
  std('clayDark', { color: 0x7e452a, roughness: 0.85 });
  std('ceramic', { color: 0xdac9a6, roughness: 0.5 });
  std('ceramicBlue', { color: 0x5e7386, roughness: 0.45 });
  std('wax', { color: 0xefe4c8, roughness: 0.5 });
  std('bread', { color: 0xb0742f, roughness: 0.86 });
  std('breadDark', { color: 0x7a4a1c, roughness: 0.88 });
  std('cheese', { color: 0xd9b357, roughness: 0.7 });
  std('apple', { color: 0xa33628, roughness: 0.42 });
  std('pear', { color: 0xa9a13c, roughness: 0.5 });
  std('parchment', { color: 0xe0d0aa, roughness: 0.8 });
  std('herb', { color: 0x5f7e3e, roughness: 0.8 });
  std('flowerY', { color: 0xe4c04a, roughness: 0.7 });
  pbr('clothGreen', T.linen, 0.55, { color: 0x74906d });
  pbr('clothRed', T.linen, 0.55, { color: 0x9a4436 });
  pbr('clothOchre', T.linen, 0.55, { color: 0xc59a55 });
  std('backdrop', { color: 0x241a12, roughness: 1 });

  M.iron.name = 'iron';
  return M;
}

/* ═══════════════════════════════════════════════════════════════════════════
   지오메트리 툴킷 — 미터 단위 UV · 베벨/라운드 상자 · 통나무 · 배치 병합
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

/** 통나무 원통 — 길이축 = 로컬 Y. uv.x = 길이(m), uv.y = 둘레(m) → 나뭇결이 길이를 따라간다 */
function logGeo(r, len, radial = 12) {
  const g = new THREE_NS.CylinderGeometry(r, r, len, radial, 1, true);
  const uv = g.attributes.uv, circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) {
    const u0 = uv.getX(i), v0 = uv.getY(i);
    uv.setXY(i, v0 * len, u0 * circ);
  }
  return g;
}

/** 원통 — 미터 UV (u 둘레, v 높이) */
function cylMGeo(rTop, rBot, h, radial = 12, open = false) {
  const g = new THREE_NS.CylinderGeometry(rTop, rBot, h, radial, 1, open);
  const uv = g.attributes.uv, circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}

/** 통나무 단면 원판 (법선 +Z, uv 0..1) */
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

/** Extrude 지오메트리 UV 를 바운딩박스 기준 0..1 로 재매핑(문장·방패 전면용) */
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
   viewer-vfx.html 3겹 노이즈 GLSL 화염 셰이더 (그대로 재사용) + 가산 빔 셰이더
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

/** 상자에서 솟는 유품 빛기둥 (가산 · 위로 갈수록 부드럽게 사라짐) */
const CHEST_BEAM_FRAG = NOISE_GLSL + `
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
   작은 소품 헬퍼 — 화분 · 촛불 · 양초 스탠드 · 장작 · 머그
   ═══════════════════════════════════════════════════════════════════════════ */
function addPottedHerb(ctx, b, x, y, z, scale = 1, kind = 0) {
  const { M, rng } = ctx;
  // 손으로 빚은 듯한 둥근 테라코타 화분 (라테)
  const pot = latheGeo([[0.0, 0.0], [0.062, 0.0], [0.085, 0.045], [0.098, 0.115], [0.105, 0.132], [0.09, 0.132], [0.082, 0.12]], 12);
  b.add(kind % 2 ? 'clay' : 'clayDark', pot, m4(x, y, z, 0, rng() * 6.28, 0, scale, scale, scale));
  b.add('char', cylMGeo(0.078 * scale, 0.078 * scale, 0.012 * scale, 10), m4(x, y + 0.118 * scale, z));
  // 잎 줄기 3~4개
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

/** 머그컵 — 손에 잡히는 둥근 손잡이 + 열기 오르는 음료 표면 */
function addMug(ctx, b, x, y, z, ry = 0, matKey = 'ceramic') {
  b.add(matKey, cylMGeo(0.046, 0.04, 0.11, 12), m4(x, y + 0.055, z, 0, ry));
  b.add(matKey, cylMGeo(0.049, 0.049, 0.012, 12), m4(x, y + 0.106, z, 0, ry));
  const h = torusGeo(0.032, 0.009, 6, 12, Math.PI * 1.25);
  b.add(matKey, h, m4(x + Math.cos(ry) * 0.052, y + 0.06, z - Math.sin(ry) * 0.052, 0, ry + Math.PI / 2, -0.4));
  // 따뜻한 꿀술 표면 (은은한 자체 발광)
  b.add('gold', cylMGeo(0.037, 0.037, 0.008, 12), m4(x, y + 0.102, z, 0, ry));
}

/* ═══════════════════════════════════════════════════════════════════════════
   1) 건축 — 기단·널빤지 바닥·통나무 벽(모서리 엇물림)·서까래·창문·문·문턱 매트
   ═══════════════════════════════════════════════════════════════════════════ */
function buildArchitecture(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const R = ROOM, wB = ctx.wallB;

  /* ── 기단 석조 + 바닥 밑판 + 주변 디오라마 바닥(검은 허공 방지) ── */
  B.add('flagDark', bevelBoxGeo(7.66, 0.34, 6.66, 0.05, 2), m4(0, -0.235, 0));
  B.add('stoneCore', bevelBoxGeo(7.8, 0.1, 6.8, 0.03), m4(0, -0.44, 0));
  B.add('underFloor', boxM(6.62, 0.05, 5.62), m4(0, -0.058, 0));
  {
    const bg = new THREE.CircleGeometry(9.5, 48);
    bg.rotateX(-Math.PI / 2);
    B.add('backdrop', bg, m4(0, -0.492, 0));
  }

  /* ── 널빤지 바닥 — 12줄 × 2~3조각(엇갈린 이음), 판마다 톤·결 방향 이동 ── */
  const rows = 12, zStart = -2.62, rowW = 5.24 / rows;
  for (let r = 0; r < rows; r++) {
    const zc = zStart + r * rowW;
    const wPlank = rowW - 0.012;
    const j = r % 2 === 0
      ? [-3.14, -1.55 + (rng() - 0.5) * 0.55, 0.62 + (rng() - 0.5) * 0.55, 3.14]
      : [-3.14, -0.52 + (rng() - 0.5) * 0.55, 1.58 + (rng() - 0.5) * 0.55, 3.14];
    for (let s = 0; s < 3; s++) {
      const xa = j[s] + (s > 0 ? 0.007 : 0), xb = j[s + 1] - (s < 2 ? 0.007 : 0);
      const w = xb - xa;
      if (w < 0.15) continue;
      const key = ['floorA', 'floorB', 'floorC'][(r * 3 + s * 2 + (rng() < 0.5 ? 1 : 0)) % 3];
      const yTop = (rng() - 0.5) * 0.0032;
      B.add(key, boxM(w, 0.06, wPlank), m4((xa + xb) / 2, yTop - 0.03, zc + rowW / 2), [rng() * 4, rng() * 4, 1, 1]);
    }
  }

  /* ── 통나무 벽 — 11겹, 모서리에서 0.40m 씩 엇물려 튀어나온 통나무 끝(나이테 단면 원판) ── */
  const logR = R.logR, step = R.logStep, rowsN = R.logRows;
  const rowY = i => logR + i * step;
  function addLogX(b, x0, x1, y, z, r, key) {
    b.add(key, logGeo(r, x1 - x0, 12), m4((x0 + x1) / 2, y, z, 0, 0, Math.PI / 2));
    b.add('logEnd', discGeo(r * 0.99, 12), m4(x1 + 0.002, y, z, 0, Math.PI / 2, rng() * 6.28));
    b.add('logEnd', discGeo(r * 0.99, 12), m4(x0 - 0.002, y, z, 0, -Math.PI / 2, rng() * 6.28));
  }
  function addLogZ(b, z0, z1, x, y, r, key) {
    b.add(key, logGeo(r, z1 - z0, 12), m4(x, y, (z0 + z1) / 2, Math.PI / 2, 0, 0));
    b.add('logEnd', discGeo(r * 0.99, 12), m4(x, y, z1 + 0.002, 0, 0, rng() * 6.28));
    b.add('logEnd', discGeo(r * 0.99, 12), m4(x, y, z0 - 0.002, 0, Math.PI, rng() * 6.28));
  }

  // 북벽 · 남벽 (x -3.65..3.65, 끝이 0.40m 씩 튀어나온다)
  for (let i = 0; i < rowsN; i++) {
    const r = logR * (0.955 + rng() * 0.07), y = rowY(i) + (rng() - 0.5) * 0.008;
    addLogX(wB.north, -3.65, 3.65, y, -2.75, r, i % 2 ? 'logA' : 'logB');
    const r2 = logR * (0.955 + rng() * 0.07), y2 = rowY(i) + (rng() - 0.5) * 0.008;
    addLogX(wB.south, -3.65, 3.65, y2, 2.75, r2, i % 2 ? 'logB' : 'logA');
  }
  // 서벽 (x=-3.25) — 창문 개구부 4~8행, z -0.50..0.95
  const win = R.window;
  for (let i = 0; i < rowsN; i++) {
    const r = logR * (0.955 + rng() * 0.07), y = rowY(i) + (rng() - 0.5) * 0.008;
    const key = i % 2 ? 'logA' : 'logB';
    if (i >= 4 && i <= 8) {
      addLogZ(wB.west, -3.15, win.z0, -3.25, y, r, key);
      addLogZ(wB.west, win.z1, 3.15, -3.25, y, r * (0.97 + rng() * 0.05), key);
    } else addLogZ(wB.west, -3.15, 3.15, -3.25, y, r, key);
  }
  // 동벽 (x=3.25) — 문 개구부 0~7행, z 0.92..1.98
  const dr = R.door;
  for (let i = 0; i < rowsN; i++) {
    const r = logR * (0.955 + rng() * 0.07), y = rowY(i) + (rng() - 0.5) * 0.008;
    const key = i % 2 ? 'logB' : 'logA';
    if (i <= 7) {
      addLogZ(wB.east, -3.15, dr.z0, 3.25, y, r, key);
      addLogZ(wB.east, dr.z1, 3.15, 3.25, y, r * (0.97 + rng() * 0.05), key);
    } else addLogZ(wB.east, -3.15, 3.15, 3.25, y, r, key);
  }

  /* ── 천장 서까래 · 도리 · 가로보 (열린 천장 디오라마) — 카메라가 방 밖일 때는 숨겨 컷어웨이 ── */
  const CB = ctx.ceilB;
  for (const x of [-2.5, -1.25, 0, 1.25, 2.5]) {
    const r = 0.085;
    CB.add('oakDark', logGeo(r, 6.36, 10), m4(x, 3.02, 0, Math.PI / 2, 0, 0));
    CB.add('logEnd', discGeo(r, 10), m4(x, 3.02, 3.182, 0, 0, rng() * 6));
    CB.add('logEnd', discGeo(r, 10), m4(x, 3.02, -3.182, 0, Math.PI, rng() * 6));
  }
  for (const z of [-1.15, 1.3]) {
    CB.add('oak', logGeo(0.065, 7.1, 10), m4(0, 3.165, z, 0, 0, Math.PI / 2));
    CB.add('logEnd', discGeo(0.065, 10), m4(3.55, 3.165, z, 0, Math.PI / 2, rng() * 6));
    CB.add('logEnd', discGeo(0.065, 10), m4(-3.55, 3.165, z, 0, -Math.PI / 2, rng() * 6));
  }
  // 큰 가로보 (등롱을 거는 자리) + 곡선 곁버팀대
  CB.add('oak', logGeo(0.105, 6.9, 12), m4(0, 2.8, 0.15, 0, 0, Math.PI / 2));
  CB.add('logEnd', discGeo(0.105, 12), m4(3.45, 2.8, 0.15, 0, Math.PI / 2, rng() * 6));
  CB.add('logEnd', discGeo(0.105, 12), m4(-3.45, 2.8, 0.15, 0, -Math.PI / 2, rng() * 6));
  for (const sx of [-1, 1]) {
    CB.add('oakDark', bevelBoxGeo(0.09, 0.52, 0.09, 0.02), m4(sx * 2.72, 2.62, 0.15, 0, 0, sx * 0.62));
    CB.add('oakDark', bevelBoxGeo(0.1, 0.1, 0.24, 0.02), m4(sx * 2.9, 2.72, 0.15));
  }

  /* ══════════ 서벽 창문 — 황금빛 늦오후 햇살이 드는 격자 창 ══════════ */
  {
    const wb = wB.west;
    const zc = (win.z0 + win.z1) / 2; // 0.225
    const wW = win.z1 - win.z0;       // 1.45
    const hW = win.y1 - win.y0;       // 1.298
    const yc = (win.y0 + win.y1) / 2; // 1.735
    // 창틀 상하·좌우 (깊은 목재 창살대)
    wb.add('oakDark', bevelBoxGeo(0.38, 0.10, wW + 0.30, 0.022, 2), m4(-3.22, win.y0 - 0.05, zc));
    wb.add('oakDark', bevelBoxGeo(0.38, 0.12, wW + 0.30, 0.022, 2), m4(-3.22, win.y1 + 0.06, zc));
    wb.add('oakDark', bevelBoxGeo(0.38, hW + 0.02, 0.12, 0.022, 2), m4(-3.22, yc, win.z0 - 0.06));
    wb.add('oakDark', bevelBoxGeo(0.38, hW + 0.02, 0.12, 0.022, 2), m4(-3.22, yc, win.z1 + 0.06));
    // 안쪽 창틀 마감(방 안쪽 x≈-3.05) + 두툼한 창턱 선반
    wb.add('oak', bevelBoxGeo(0.17, 0.06, wW + 0.42, 0.02, 2), m4(-3.035, win.y0 + 0.03, zc));
    wb.add('oak', bevelBoxGeo(0.085, 0.14, wW + 0.36, 0.02), m4(-3.05, win.y1 + 0.08, zc));
    wb.add('oak', bevelBoxGeo(0.085, hW + 0.10, 0.13, 0.02), m4(-3.05, yc + 0.04, win.z0 - 0.065));
    wb.add('oak', bevelBoxGeo(0.085, hW + 0.10, 0.13, 0.02), m4(-3.05, yc + 0.04, win.z1 + 0.065));
    wb.add('oakDark', bevelBoxGeo(0.075, 0.11, wW + 0.40, 0.018), m4(-3.055, win.y0 - 0.085, zc));
    // 격자살 (세로 1 · 가로 2 → 6칸 창)
    wb.add('oakDark', bevelBoxGeo(0.065, hW, 0.055, 0.012, 2), m4(-3.165, yc, zc));
    for (const yy of [yc - 0.215, yc + 0.215]) wb.add('oakDark', bevelBoxGeo(0.065, 0.05, wW, 0.012, 2), m4(-3.165, yy, zc));
    // 유리(안팎 양면) — 황금빛 하늘 발광 패널
    const gMat = new THREE.MeshBasicMaterial({ map: ctx.T.glassGlow, side: THREE.DoubleSide, color: 0xffffff, toneMapped: false });
    gMat.name = 'windowGlassGlow';
    ctx.registry.mats.push(gMat);
    const glass = new THREE.Mesh(planeXYGeo(wW, hW), gMat);
    glass.position.set(-3.315, yc, zc);
    glass.rotation.y = Math.PI / 2;
    glass.name = 'WindowGlass';
    ctx.wallGroups.west.add(glass);
    // 창턱 화분 2개
    addPottedHerb(ctx, wb, -3.14, win.y0 + 0.06, -0.06, 0.92, 0);
    addPottedHerb(ctx, wb, -3.14, win.y0 + 0.06, 0.56, 0.8, 1);
  }

  /* ══════════ 동벽 출입문 — 견고한 참나무 프레임 + 철제 경첩 문 ══════════ */
  {
    const eb = wB.east;
    const zc = 1.45;
    // 문틀 기둥·상인방·문지방
    eb.add('oakDark', bevelBoxGeo(0.18, 2.16, 0.15, 0.024, 2), m4(3.21, 1.08, dr.z0 - 0.075));
    eb.add('oakDark', bevelBoxGeo(0.18, 2.16, 0.15, 0.024, 2), m4(3.21, 1.08, dr.z1 + 0.075));
    eb.add('oakDark', bevelBoxGeo(0.22, 0.15, dr.z1 - dr.z0 + 0.34, 0.024, 2), m4(3.20, 2.085, zc));
    eb.add('oakDark', bevelBoxGeo(0.36, 0.055, 1.34, 0.018, 2), m4(3.21, 0.032, zc));
    /* ── #50 문짝(널빤지 4장 + 띠장 2개 + 경첩·고리 손잡이·못) — 별도 피벗(경첩 z0)으로 분리해 열고 닫을 때 스윙한다 ── */
    const HX = 3.28, HZ = dr.z0 + 0.02;
    const leaf = new THREE.Group(); leaf.name = 'CabinDoorLeaf';
    leaf.position.set(HX, 0, HZ);
    ctx.groups.main.add(leaf);
    ctx.doorLeaf = leaf; ctx.doorHinge = { x: HX, z: HZ };
    const lb = createBatch(M);
    const plankKeys = ['oak', 'oakDark', 'oak', 'oakPale'];
    for (let i = 0; i < 4; i++) {
      const z = dr.z0 + 0.125 + i * 0.255;
      lb.add(plankKeys[i], bevelBoxGeo(0.062, 1.98, 0.247, 0.016, 2), m4(3.30 - HX, 1.07, z - HZ), [rng() * 3, rng() * 3, 1, 1]);
    }
    for (const yy of [0.42, 1.66]) {
      lb.add('oakDark', bevelBoxGeo(0.052, 0.145, 0.99, 0.018, 2), m4(3.255 - HX, yy, zc - HZ));
      // 철제 경첩 띠 (안쪽 면) + 황동 못
      lb.add('iron', bevelBoxGeo(0.02, 0.08, 0.73, 0.008, 1), m4(3.228 - HX, yy, 1.55 - HZ));
      lb.add('iron', cylMGeo(0.027, 0.027, 0.12, 10), m4(3.268 - HX, yy, 0.945 - HZ));
      for (const zz of [1.03, 1.32, 1.6, 1.86]) lb.add('brass', sphereGeo(0.0125, 6, 5), m4(3.214 - HX, yy, zz - HZ));
    }
    // 철제 고리 손잡이 + 백플레이트
    lb.add('iron', bevelBoxGeo(0.026, 0.19, 0.10, 0.012, 2), m4(3.247 - HX, 1.04, 1.86 - HZ));
    lb.add('iron', torusGeo(0.066, 0.015, 7, 16), m4(3.205 - HX, 1.0, 1.86 - HZ, 0, Math.PI / 2, 0.0));
    lb.add('iron', sphereGeo(0.026, 8, 6), m4(3.247 - HX, 1.085, 1.86 - HZ));
    // 문 전면 못 장식 2줄
    for (const yy of [0.24, 1.94]) for (let i = 0; i < 4; i++) lb.add('ironDark', sphereGeo(0.0125, 6, 5), m4(3.262 - HX, yy, dr.z0 + 0.125 + i * 0.255 - HZ));
    lb.flush(leaf, 'cabinDoorLeaf');
    // 문틀 위 쇠못 장식
    eb.add('brass', sphereGeo(0.02, 7, 5), m4(3.085, 2.085, zc));
  }

  /* ── 문턱 발광 매트 (바닥 그룹) + 문틈 빛샘 ── */
  {
    const matMat = M.mat;
    const matMesh = new THREE.Mesh(planeXZGeo(0.86, 1.24), matMat);
    matMesh.position.set(2.70, 0.017, 1.45);
    matMesh.receiveShadow = true;
    matMesh.name = 'ThresholdMat';
    ctx.groups.main.add(matMesh);
    ctx.matMesh = matMesh;

    // 문틈 아래로 새는 따뜻한 빛줄 (얇은 발광 띠)
    const leakMat = new THREE.MeshBasicMaterial({ color: 0xffb45e, transparent: true, opacity: 0.7, toneMapped: false });
    leakMat.name = 'doorLeak';
    ctx.registry.mats.push(leakMat);
    const leak = new THREE.Mesh(boxM(0.035, 0.022, 0.98), leakMat);
    leak.position.set(3.07, 0.07, 1.45);
    leak.name = 'DoorLeak';
    ctx.groups.main.add(leak);
    ctx.doorLeakMat = leakMat;

    // 문 앞 바깥쪽(+x)으로 퍼지는 부드러운 빛웅덩이
    const poolMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffb45e, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
    poolMat.name = 'doorGlowPool';
    ctx.registry.mats.push(poolMat);
    const pool = new THREE.Mesh(planeXZGeo(0.9, 1.55), poolMat);
    pool.position.set(2.86, 0.021, 1.45);
    pool.renderOrder = 3;
    pool.name = 'DoorGlowPool';
    ctx.groups.main.add(pool);
    ctx.doorPoolMat = poolMat;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   공용 소품 — 작은 불꿈 스프라이트 · 책 · 방패 모양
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

function addBook(ctx, b, x, y, z, w = 0.24, d = 0.32, h = 0.05, ry = 0, coverKey = 'leather') {
  // 표지(두꺼운 가죽) + 종이 몸통 + 금빛 모서리
  b.add(coverKey, bevelBoxGeo(w, h, d, 0.012, 2), m4(x, y + h / 2, z, 0, ry));
  b.add('parchment', bevelBoxGeo(w - 0.022, h - 0.02, d - 0.024, 0.006, 1), m4(x + 0.012 * Math.cos(ry), y + h / 2, z - 0.012 * Math.sin(ry), 0, ry));
  b.add('brass', bevelBoxGeo(0.022, h + 0.006, 0.075, 0.006, 1), m4(x + (w / 2 - 0.012) * Math.cos(ry), y + h / 2, z - (w / 2 - 0.012) * Math.sin(ry), 0, ry));
}

function shieldGeo(scale = 1, depth = 0.07, bevel = 0.018) {
  const s = new THREE_NS.Shape();
  const W = 0.31 * scale, T = 0.36 * scale, C = 0.06 * scale, P = 0.44 * scale;
  s.moveTo(-W, T);
  s.lineTo(W, T);
  s.lineTo(W, T - 0.37 * scale);
  s.quadraticCurveTo(W * 0.94, -T + 0.15 * scale, 0, -P);
  s.quadraticCurveTo(-W * 0.94, -T + 0.15 * scale, -W, T - 0.37 * scale);
  s.closePath();
  const b = Math.min(bevel, depth * 0.4);
  const g = new THREE_NS.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, steps: 1, curveSegments: 12 });
  g.translate(0, 0, -(depth - 2 * b) / 2);
  return g;
}

/* ═══════════════════════════════════════════════════════════════════════════
   2) 강돌 벽난로 — 아치 화구 · 3겹 GLSL 불꽃 · 무쇠 가마솥 · 장작 더미 · 맨틀 소품 · 문장 방패
   ═══════════════════════════════════════════════════════════════════════════ */
function buildHearth(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const hx = -1.95;

  /* ── 화덕 바닥 판석 + 앞 부뚜막 단 ── */
  B.add('flag', bevelBoxGeo(1.74, 0.14, 1.00, 0.03, 2), m4(hx, 0.07, -2.26));
  B.add('flag', slabGeo(2.36, 0.58, 0.06, 0.05, 0.018, 2), m4(hx, 0.03, -1.50));
  B.add('flagDark', slabGeo(1.50, 0.80, 0.025, 0.03, 0.01, 1), m4(hx, 0.152, -2.30));

  /* ── 좌·우 돌 기둥 코어 (안쪽 개구부 x -2.64..-1.26) ── */
  for (const cx of [-2.85, -1.05]) {
    B.add('stoneCore', boxM(0.40, 1.32, 0.70, 1), m4(cx, 0.80, -2.385));
  }
  /* ── 화덕 내부 그을린 돌 (뒤·좌·우·천정) ── */
  B.add('soot', boxM(1.44, 1.24, 0.10, 1), m4(hx, 0.76, -2.665));
  B.add('soot', boxM(0.07, 1.24, 0.62, 1), m4(-2.655, 0.76, -2.32));
  B.add('soot', boxM(0.07, 1.24, 0.62, 1), m4(-1.245, 0.76, -2.32));
  B.add('soot', boxM(1.46, 0.08, 0.66, 1), m4(hx, 1.345, -2.34));

  /* ── 화덕 상부 돌벽(굴뚝 가슴) 코어 + 꼭대기 ── */
  B.add('stoneCore', boxM(1.86, 1.48, 0.48, 1), m4(hx, 2.18, -2.51));
  B.add('flagDark', bevelBoxGeo(2.0, 0.08, 0.58, 0.025, 2), m4(hx, 2.95, -2.51));
  // 지붕 위로 솟은 바깥 굴뚝대 + 돌갓 + 테라코타 굴뚝관
  B.add('stoneCore', boxM(0.92, 0.76, 0.50, 1), m4(hx, 3.32, -2.50));
  B.add('flagDark', bevelBoxGeo(1.10, 0.09, 0.64, 0.025, 2), m4(hx, 3.735, -2.50));
  B.add('clayDark', cylMGeo(0.15, 0.125, 0.28, 12), m4(hx, 3.92, -2.50));
  B.add('clayDark', cylMGeo(0.165, 0.165, 0.045, 12), m4(hx, 4.075, -2.50));
  B.add('char', cylMGeo(0.115, 0.115, 0.02, 10), m4(hx, 4.095, -2.50));

  /* ── 강돌(riverstone) 입체 클래딩 — 앞면·옆면에 실제 둥근 돌을 줄지어 얹는다 ── */
  const stoneKeys = ['stoneA', 'stoneB', 'stoneC', 'stoneD'];
  function cladFace(u0, u1, y0, y1, axis, at, dir) {
    let y = y0;
    while (y < y1 - 0.06) {
      const rowH = Math.min(0.158 + rng() * 0.03, y1 - y);
      let p = u0 + rng() * 0.025;
      while (p < u1 - 0.05) {
        const w = Math.min(0.165 + rng() * 0.135, u1 - p);
        if (w < 0.07) break;
        const cu = p + w / 2, cy = y + rowH / 2;
        const key = stoneKeys[Math.floor(rng() * 4)];
        const geo = icoGeo(0.5, 1);
        const dOff = 0.026 + rng() * 0.022;
        const spin = (rng() - 0.5) * 0.28;
        const uvS = [rng(), rng(), 0.42, 0.42];
        if (axis === 'z') {
          B.add(key, geo, m4(cu, cy, at + dir * dOff, (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.45, spin, w * 1.03, rowH * 0.96, 0.15 + rng() * 0.05), uvS);
        } else {
          B.add(key, geo, m4(at + dir * dOff, cy, cu, spin, (rng() - 0.5) * 0.45, (rng() - 0.5) * 0.22, 0.15 + rng() * 0.05, rowH * 0.96, w * 1.03), uvS);
        }
        p += w + 0.012;
      }
      y += rowH + 0.01;
    }
  }
  cladFace(-3.05, -2.65, 0.165, 1.445, 'z', -2.035, 1);   // 왼쪽 기둥 앞면
  cladFace(-1.25, -0.85, 0.165, 1.445, 'z', -2.035, 1);   // 오른쪽 기둥 앞면
  cladFace(-2.72, -2.04, 0.165, 1.445, 'x', -0.845, 1);   // 오른쪽 기둥 옆면
  cladFace(-2.87, -1.03, 1.685, 2.905, 'z', -2.275, 1);   // 굴뚝 가슴 앞면(맨틀 위)

  /* ── 화구 아치 · 곡석(段石) 문설주 ── */
  for (const cx of [-2.655, -1.245]) B.add('flagDark', bevelBoxGeo(0.125, 1.16, 0.20, 0.024, 2), m4(cx, 0.74, -1.99));
  const AR = 9;
  for (let i = 0; i < AR; i++) {
    const a = lerp(0.07, 0.93, i / (AR - 1)) * Math.PI;
    const px = hx + Math.cos(a) * 0.675, py = 1.30 + Math.sin(a) * 0.145;
    const key = i === Math.floor(AR / 2) ? 'flag' : (i % 2 ? 'flagDark' : 'flag');
    const sw = i === Math.floor(AR / 2) ? 0.195 : 0.16;
    B.add(key, bevelBoxGeo(sw, 0.17, 0.235, 0.022, 2), m4(px, py, -1.985, 0, 0, a - Math.PI / 2));
  }
  // 쐐기돌 황금 다이아몬드
  B.add('brass', bevelBoxGeo(0.075, 0.075, 0.022, 0.008, 2), m4(hx, 1.455, -1.855, 0, 0, Math.PI / 4));

  /* ── 맨틀(두꺼운 참나무 들보 + 선반 + 곡면 버팀대) ── */
  B.add('oak', bevelBoxGeo(2.56, 0.17, 0.94, 0.035, 2), m4(hx, 1.545, -2.315));
  B.add('oak', slabGeo(2.52, 0.86, 0.055, 0.035, 0.016, 2), m4(hx, 1.655, -2.33));
  for (const sx of [-1, 1]) {
    B.add('oakDark', bevelBoxGeo(0.15, 0.22, 0.36, 0.03, 2), m4(hx + sx * 1.07, 1.36, -2.01));
    B.add('oakDark', bevelBoxGeo(0.11, 0.11, 0.14, 0.025, 2), m4(hx + sx * 1.16, 1.465, -1.985));
  }
  // 맨틀 밑 철제 코벨 브래킷 2개
  for (const sx of [-1, 1]) {
    B.add('iron', bevelBoxGeo(0.03, 0.2, 0.05, 0.01), m4(hx + sx * 0.55, 1.36, -1.895));
    B.add('iron', torusGeo(0.05, 0.012, 6, 12, Math.PI * 1.2), m4(hx + sx * 0.55, 1.37, -1.87, 0, Math.PI / 2, -0.5));
  }

  /* ── 맨틀 위 소품 (선반 상단 y=1.683) ── */
  const my = 1.683;
  const cL = addCandleStick(ctx, B, -2.86, my, -2.24, 1.05);
  addFlameSprite(ctx, cL.flameX, cL.flameY, cL.flameZ, 0.085, 0xffd27a);
  const cR = addCandleStick(ctx, B, -1.07, my, -2.22, 0.88);
  addFlameSprite(ctx, cR.flameX, cR.flameY, cR.flameZ, 0.075, 0xffd27a);
  // 테라코타 물주전자
  const jug = latheGeo([[0, 0], [0.06, 0.006], [0.1, 0.075], [0.096, 0.145], [0.062, 0.19], [0.05, 0.225], [0.068, 0.245], [0.05, 0.245]], 14);
  B.add('clay', jug, m4(-2.55, my, -2.36, 0, 0.4, 0, 0.95, 0.95, 0.95));
  B.add('clay', torusGeo(0.058, 0.013, 6, 12, Math.PI * 1.1), m4(-2.45, my + 0.13, -2.36, 0, 0.4, -0.45));
  // 책 두 권
  addBook(ctx, B, -1.62, my, -2.36, 0.25, 0.33, 0.048, 0.3, 'leather');
  addBook(ctx, B, -1.6, my + 0.048, -2.35, 0.21, 0.28, 0.042, -0.12, 'clothRed');
  // 나무 그릇 + 붉은 열매
  const bowl = latheGeo([[0, 0], [0.045, 0.004], [0.085, 0.038], [0.094, 0.062], [0.082, 0.062], [0.072, 0.04], [0.04, 0.02]], 14);
  B.add('oakDark', bowl, m4(-1.34, my, -2.24));
  for (const [bx, bz] of [[-0.03, -0.02], [0.028, 0.012], [-0.004, 0.03]]) B.add('apple', sphereGeo(0.026, 7, 5), m4(-1.34 + bx, my + 0.055, -2.24 + bz));

  /* ── 화덕 안: 숯·재· 장작불 · 장작 4토막 · 불씨 금 · 화덕 앞 빛웅덩이 ── */
  B.add('ash', sphereGeo(0.5, 10, 6), m4(hx, 0.155, -2.28, 0, 0, 0, 1.1, 0.11, 0.62));
  const charLogs = [
    [hx - 0.02, 0.215, -2.33, 0.07, 0.82, 0.06, 0.1],
    [hx + 0.06, 0.22, -2.21, 0.065, 0.78, -0.08, -0.15],
    [hx - 0.10, 0.335, -2.27, 0.06, 0.80, 0.14, 0.35],
    [hx + 0.34, 0.30, -2.28, 0.075, 0.70, -0.52, 0.12]
  ];
  for (const [lx, ly, lz, lr, ll, tiltZ, ry] of charLogs) {
    B.add('char', logGeo(lr, ll, 8), m4(lx, ly, lz, 0, ry, Math.PI / 2 + tiltZ));
  }
  // 숨쉬는 불씨 금
  B.add('ember', boxM(0.34, 0.018, 0.036), m4(hx - 0.16, 0.288, -2.30, 0, 0.12, 0.04));
  B.add('ember', boxM(0.3, 0.018, 0.034), m4(hx + 0.12, 0.294, -2.24, 0, -0.1, -0.05));
  B.add('ember', boxM(0.26, 0.016, 0.03), m4(hx - 0.04, 0.4, -2.28, 0, 0.3, 0.1));
  // 숯·불씨 돌밭
  for (let i = 0; i < 11; i++) {
    const ex = hx + (rng() - 0.5) * 0.86, ez = -2.28 + (rng() - 0.5) * 0.28;
    B.add(i % 3 === 0 ? 'char' : 'ember', icoGeo(0.5, 0), m4(ex, 0.175, ez, rng(), rng() * 6, rng(), 0.15 + rng() * 0.06, 0.075, 0.11 + rng() * 0.04));
  }
  // 화덕 무쇠 불판(반사판)
  B.add('ironDark', bevelBoxGeo(0.56, 0.52, 0.03, 0.014, 2), m4(hx, 0.82, -2.605));
  B.add('iron', torusGeo(0.085, 0.012, 6, 18), m4(hx, 0.82, -2.585));

  // 화덕 입구 앞 가산 빛웅덩이 (바닥에 떨어지는 불빛 깜빡임)
  const glowMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xff8a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  glowMat.name = 'hearthGlow';
  ctx.registry.mats.push(glowMat);
  const glowPlane = new THREE.Mesh(planeXZGeo(1.25, 0.78), glowMat);
  glowPlane.position.set(hx, 0.186, -2.22);
  glowPlane.renderOrder = 2;
  glowPlane.name = 'HearthFloorGlow';
  ctx.groups.main.add(glowPlane);
  ctx.hearthGlowMat = glowMat;

  /* ── 3겹 노이즈 GLSL 화염 (viewer-vfx.html 그대로 · 크기 0.56) ── */
  const flame = makeFlameStack(THREE, 0.56);
  flame.group.position.set(hx, 0.32, -2.27);
  ctx.groups.main.add(flame.group);
  ctx.flameMats = flame.mats;

  /* ── 불티(엠버) Points — 화덕 안에서 피어올라 사라진다 ── */
  const EN = 44;
  {
    const pos = new Float32Array(EN * 3);
    const data = [];
    for (let i = 0; i < EN; i++) {
      const life = 1.1 + rng() * 1.9;
      data.push({ life, age: rng() * life, sx: (rng() - 0.5) * 0.85, sz: -2.28 + (rng() - 0.5) * 0.3, vy: 0.35 + rng() * 0.6, ph: rng() * 6.28, sw: 0.06 + rng() * 0.1 });
    }
    for (let i = 0; i < EN; i++) { const d = data[i]; pos[i * 3] = hx + d.sx; pos[i * 3 + 1] = 0.36; pos[i * 3 + 2] = d.sz; }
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

  /* ── 굴뚝 연기 — 아주 옅은 갈색 연기 뭉치가 위로 피어오른다 ── */
  {
    const SN = 14;
    const pos = new Float32Array(SN * 3);
    const data = [];
    for (let i = 0; i < SN; i++) {
      const life = 3.2 + rng() * 2.2;
      data.push({ life, age: rng() * life, dx: (rng() - 0.5) * 0.24, dz: (rng() - 0.5) * 0.22, rise: 1.4 + rng() * 0.8, drift: 0.12 + rng() * 0.22, ph: rng() * 6.28 });
    }
    for (let i = 0; i < SN; i++) { pos[i * 3] = hx; pos[i * 3 + 1] = 4.1; pos[i * 3 + 2] = -2.50; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: ctx.T.smoke, color: 0xcdbcab, size: 0.72, sizeAttenuation: true, transparent: true, opacity: 0.28, depthWrite: false });
    mat.name = 'chimneySmoke';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 2; pts.name = 'ChimneySmoke';
    ctx.groups.main.add(pts);
    ctx.smokeFx = { geo, mat, data, hx };
  }

  /* ── 무쇠 크레인 + 사슬 + 매다는 가마솥 (화구 안 왼쪽) ── */
  {
    const cx = -2.56, cz = -2.10;
    B.add('iron', cylMGeo(0.022, 0.022, 1.06, 8), m4(cx, 0.71, cz));
    B.add('iron', torusGeo(0.035, 0.011, 6, 12), m4(cx, 0.55, cz, Math.PI / 2, 0, 0));
    B.add('iron', torusGeo(0.035, 0.011, 6, 12), m4(cx, 1.1, cz, Math.PI / 2, 0, 0));
    B.add('iron', cylMGeo(0.02, 0.02, 0.34, 8), m4(cx + 0.15, 1.24, cz, 0, 0, Math.PI / 2));
    B.add('iron', torusGeo(0.03, 0.01, 6, 12, Math.PI * 1.4), m4(cx + 0.30, 1.215, cz, 0, 0, 0.5));
    // 사슬 고리 4개
    for (let i = 0; i < 4; i++) B.add('ironDark', torusGeo(0.022, 0.0065, 5, 10), m4(cx + 0.30, 1.17 - i * 0.052, cz, 0, (i % 2) * Math.PI / 2, 0));
    // 가마솥 본체 (둥근 배)
    const px = cx + 0.30, py = 0.67, pz = cz + 0.02;
    const pot = latheGeo([[0.0, 0.0], [0.085, 0.008], [0.14, 0.05], [0.176, 0.115], [0.168, 0.172], [0.148, 0.198], [0.165, 0.212], [0.147, 0.212], [0.14, 0.19]], 16);
    B.add('iron', pot, m4(px, py, pz, 0, 0, 0, 1.06, 1.06, 1.06));
    B.add('iron', torusGeo(0.166, 0.013, 6, 20, Math.PI), m4(px, py + 0.212, pz, 0, 0, 0));
    B.add('iron', torusGeo(0.045, 0.011, 6, 12, Math.PI), m4(px + 0.10, py + 0.205, pz, 0, 0, -1.1));
  }

  /* ── 화덕 오른쪽: 장작 더미 선반 (통나무 단면이 방을 본다) ── */
  {
    const rackZ = -2.385, rx0 = -0.62, rx1 = 0.46;
    // 옆판 2 + 바닥 장선 + 앞 지지나무
    for (const sx of [rx0, rx1]) {
      B.add('oakDark', bevelBoxGeo(0.055, 0.74, 0.46, 0.018, 2), m4(sx, 0.37, rackZ));
      B.add('oakDark', bevelBoxGeo(0.07, 0.06, 0.5, 0.02, 2), m4(sx, 0.76, rackZ));
    }
    B.add('oakDark', bevelBoxGeo(1.14, 0.05, 0.46, 0.018, 2), m4((rx0 + rx1) / 2, 0.03, rackZ));
    B.add('oak', logGeo(0.034, 1.14, 8), m4((rx0 + rx1) / 2, 0.26, rackZ + 0.24, 0, 0, Math.PI / 2));
    // 통나무 4단 피라미드 (축 z · 앞면 z=-2.165 에 나이테 단면)
    const rowsDef = [[5, 0.155], [4, 0.305], [3, 0.45], [2, 0.59]];
    for (let r = 0; r < rowsDef.length; r++) {
      const [n, y] = rowsDef[r];
      const span = 0.88 - r * 0.09;
      for (let i = 0; i < n; i++) {
        const lx = (rx0 + 0.085) + (n > 1 ? (i / (n - 1)) * span : span / 2) + (rng() - 0.5) * 0.03 - 0.02 * r;
        const lr = 0.068 + rng() * 0.022, ll = 0.42 + rng() * 0.03;
        const lz = rackZ + (rng() - 0.5) * 0.025;
        B.add(r % 2 ? 'oak' : 'oakPale', logGeo(lr, ll, 10), m4(lx, y, lz, Math.PI / 2, 0, 0));
        const zf = lz + ll / 2 + 0.002;
        B.add('logEnd', discGeo(lr * 0.99, 10), m4(lx, y, zf, 0, 0, rng() * 6.28));
      }
    }
    // 바닥에 떨어진 장작 두 개
    B.add('oak', logGeo(0.072, 0.52, 10), m4(-0.38, 0.075, -1.86, Math.PI / 2, 0.5, 0));
    B.add('logEnd', discGeo(0.072, 10), m4(-0.27, 0.075, -1.64, 0, 0, rng() * 6));
    B.add('oakPale', logGeo(0.066, 0.48, 10), m4(-0.52, 0.068, -1.72, Math.PI / 2, -0.35, 0));
    B.add('logEnd', discGeo(0.066, 10), m4(-0.605, 0.068, -1.5, 0, 0, rng() * 6));
  }

  /* ── 화덕 옆 쇠 붓·삽 + 왼쪽 모퉁이 장작 바구니 ── */
  {
    B.add('iron', cylMGeo(0.013, 0.013, 0.98, 6), m4(-0.77, 0.52, -1.86, -0.22, 0, 0));
    B.add('iron', torusGeo(0.042, 0.011, 6, 12), m4(-0.77, 1.02, -1.965, 0, Math.PI / 2, 0));
    B.add('iron', cylMGeo(0.012, 0.012, 0.86, 6), m4(-0.69, 0.48, -1.85, -0.22, 0, 0));
    B.add('iron', bevelBoxGeo(0.125, 0.17, 0.014, 0.008, 2), m4(-0.69, 0.12, -1.80, -0.22, 0, 0));
    B.add('iron', torusGeo(0.04, 0.011, 6, 12), m4(-0.69, 0.93, -1.945, 0, Math.PI / 2, 0));
    // 왼쪽 모퉁이 버드나무 바구니 (장작 패·부스러기)
    const bk = latheGeo([[0.0, 0], [0.12, 0], [0.145, 0.03], [0.16, 0.2], [0.152, 0.235], [0.138, 0.235], [0.146, 0.2], [0.132, 0.04]], 14);
    B.add('oakPale', bk, m4(-3.0, 0.0, -1.62));
    B.add('ironDark', torusGeo(0.152, 0.012, 6, 18), m4(-3.0, 0.07, -1.62, Math.PI / 2, 0, 0));
    B.add('ironDark', torusGeo(0.158, 0.012, 6, 18), m4(-3.0, 0.2, -1.62, Math.PI / 2, 0, 0));
    for (let i = 0; i < 4; i++) B.add('oak', logGeo(0.035, 0.24, 7), m4(-3.0 + (rng() - 0.5) * 0.14, 0.2 + rng() * 0.03, -1.62 + (rng() - 0.5) * 0.12, rng() * 0.8, rng() * 3, 1.2 + rng() * 0.6));
  }

  /* ── 맨틀 위 퇴역 전설 기사 가문의 문장 방패 + 교차한 두 검 ── */
  {
    const sy = 2.2, sz = -2.1;
    // 나무 장착 판
    B.add('oakDark', bevelBoxGeo(0.92, 1.04, 0.06, 0.025, 2), m4(hx, sy + 0.02, -2.155));
    for (const [bx, by] of [[-0.42, 0.5], [0.42, 0.5], [-0.42, -0.46], [0.42, -0.46]]) B.add('iron', sphereGeo(0.025, 7, 5), m4(hx + bx, sy + by, -2.122));
    // 교차한 검 2자루 (방패 뒤에서 V자로)
    for (const sgn of [1, -1]) {
      const rz = sgn * 0.80;
      const px = hx - sgn * 0.06, py = sy - 0.42;
      const L = 0.98;
      const bg = bevelBoxGeo(0.05, L, 0.016, 0.008, 2); bg.translate(0, L / 2 + 0.07, 0);
      B.add('steel', bg, m4(px, py, sz + 0.005, 0, 0, rz));
      const gg = bevelBoxGeo(0.2, 0.04, 0.034, 0.012, 2); gg.translate(0, 0.055, 0);
      B.add('brass', gg, m4(px, py, sz + 0.005, 0, 0, rz));
      const gr = cylMGeo(0.018, 0.018, 0.15, 7); gr.translate(0, -0.07, 0);
      B.add('leatherDark', gr, m4(px, py, sz + 0.005, 0, 0, rz));
      const pm = sphereGeo(0.03, 7, 5); pm.translate(0, -0.17, 0);
      B.add('brass', pm, m4(px, py, sz + 0.005, 0, 0, rz));
    }
    // 문장 방패 — 나무 테두리(뒤) + 문장면(앞)
    B.add('oak', shieldGeo(1.14, 0.055, 0.02), m4(hx, sy, sz - 0.055));
    const face = shieldGeo(1.0, 0.07, 0.022);
    remapPlanarUV01(face);
    B.add('heraldry', face, m4(hx, sy, sz + 0.005));
    // 방패 위 장착 철제 걸쇠
    B.add('iron', bevelBoxGeo(0.12, 0.10, 0.025, 0.01), m4(hx, sy + 0.39, sz + 0.05));
    B.add('brass', sphereGeo(0.022, 7, 5), m4(hx, sy + 0.39, sz + 0.07));
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   3) 중심 소품 — 참나무 유품 상자 「Lv 1 아버지의 유품」 (둥근 배럴 뚜껑 · 철테 · 자물쇠 · 은은한 호박빛 잔광)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildChest(ctx) {
  const { M, rng } = ctx;
  const THREE = ctx.THREE;
  const A = ANCHORS.chest;
  const root = new THREE.Group();
  root.name = 'HeirloomChest';
  root.position.set(A.x, 0, A.z);
  ctx.groups.main.add(root);
  ctx.chestRoot = root;

  const B = createBatch(M);
  /* ── 본체 (로컬 좌표: +z 가 방·스폰을 본다) ── */
  // 둥근 발 4개
  const foot = latheGeo([[0, 0], [0.06, 0], [0.07, 0.03], [0.062, 0.06], [0.046, 0.075], [0.056, 0.085], [0, 0.085]], 12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('oakDark', latheGeo([[0, 0], [0.06, 0], [0.07, 0.03], [0.062, 0.06], [0.046, 0.075], [0.056, 0.085], [0, 0.085]], 12), m4(sx * 0.40, 0, sz * 0.2));
  // 바닥 굽도리 + 몸통
  B.add('oakDark', bevelBoxGeo(1.07, 0.065, 0.63, 0.022, 2), m4(0, 0.093, 0));
  B.add('oak', bevelBoxGeo(1.0, 0.335, 0.56, 0.022, 2), m4(0, 0.2875, 0));
  // 상단 테두리 (뚜껑이 닫히는 림)
  B.add('oakPale', bevelBoxGeo(1.04, 0.03, 0.07, 0.012, 2), m4(0, 0.465, 0.265));
  B.add('oakPale', bevelBoxGeo(1.04, 0.03, 0.07, 0.012, 2), m4(0, 0.465, -0.265));
  B.add('oakPale', bevelBoxGeo(0.07, 0.03, 0.462, 0.012, 2), m4(0.485, 0.465, 0));
  B.add('oakPale', bevelBoxGeo(0.07, 0.03, 0.462, 0.012, 2), m4(-0.485, 0.465, 0));
  // 앞면 돋음 패널 틀 (좌우 대칭) — 각 패널에 양각 센터패널 + 황동 로제트
  B.add('oakPale', bevelBoxGeo(0.062, 0.26, 0.024, 0.01, 2), m4(0, 0.292, 0.284));
  for (const sx of [-1, 1]) {
    B.add('oakPale', bevelBoxGeo(0.07, 0.26, 0.024, 0.01, 2), m4(sx * 0.455, 0.292, 0.284));
    B.add('oakPale', bevelBoxGeo(0.385, 0.048, 0.024, 0.01, 2), m4(sx * 0.242, 0.432, 0.284));
    B.add('oakPale', bevelBoxGeo(0.385, 0.048, 0.024, 0.01, 2), m4(sx * 0.242, 0.152, 0.284));
    B.add('oakDark', bevelBoxGeo(0.385, 0.225, 0.02, 0.012, 2), m4(sx * 0.242, 0.292, 0.283));
    B.add('oak', bevelBoxGeo(0.29, 0.14, 0.022, 0.014, 2), m4(sx * 0.242, 0.292, 0.296));
    for (const dx of [-0.155, 0.155]) for (const dy of [-0.085, 0.085]) B.add('brass', sphereGeo(0.0125, 6, 5), m4(sx * 0.242 + dx, 0.292 + dy, 0.302));
    // 옆면 돋음 패널
    B.add('oakPale', bevelBoxGeo(0.024, 0.24, 0.42, 0.012, 2), m4(sx * 0.507, 0.292, 0));
    B.add('oak', bevelBoxGeo(0.022, 0.14, 0.3, 0.012, 2), m4(sx * 0.52, 0.292, 0));
  }
  // ═══ 철테(검은 단철) — 뚜껑의 3개 호밴드와 x 좌표를 맞춘다 ═══
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // 수직 철테
      B.add('iron', bevelBoxGeo(0.08, 0.36, 0.026, 0.01, 1), m4(sx * 0.41, 0.285, sz * 0.284));
      // 상단 모서리 ㄱ자 철제 모서리 대
      B.add('iron', bevelBoxGeo(0.105, 0.08, 0.032, 0.012, 1), m4(sx * 0.458, 0.438, sz * 0.273));
      B.add('iron', bevelBoxGeo(0.032, 0.08, 0.09, 0.012, 1), m4(sx * 0.503, 0.438, sz * 0.252));
      // 하단 가로 철테
      B.add('iron', bevelBoxGeo(1.035, 0.055, 0.022, 0.008, 1), m4(0, 0.135, sz * 0.287));
    }
    // 옆면 철테 수직
    B.add('iron', bevelBoxGeo(0.026, 0.36, 0.085, 0.01, 1), m4(sx * 0.512, 0.285, 0));
    // 수직 철테 황동 못
    for (const yy of [0.175, 0.285, 0.395]) for (const sz of [-1, 1]) B.add('brass', sphereGeo(0.0125, 6, 5), m4(sx * 0.41, yy, sz * 0.3));
    // 옆 철제 손잡이 고리
    B.add('iron', bevelBoxGeo(0.03, 0.12, 0.11, 0.012, 2), m4(sx * 0.528, 0.36, 0));
    B.add('iron', torusGeo(0.072, 0.015, 7, 16), m4(sx * 0.555, 0.335, 0, 0, Math.PI / 2, sx * 0.28));
    B.add('iron', sphereGeo(0.024, 7, 5), m4(sx * 0.545, 0.4, 0));
  }
  // 앞면 자물쇠판 + 황동 장식 + 열쇠구멍
  B.add('iron', bevelBoxGeo(0.18, 0.2, 0.028, 0.022, 2), m4(0, 0.385, 0.292));
  B.add('brass', bevelBoxGeo(0.12, 0.12, 0.02, 0.02, 2), m4(0, 0.385, 0.31, 0, 0, Math.PI / 4));
  B.add('char', sphereGeo(0.02, 8, 5), m4(0, 0.395, 0.324, 0, 0, 0, 0.75, 1.05, 0.4));
  B.add('char', boxM(0.014, 0.04, 0.012), m4(0, 0.365, 0.324));
  // ═══ 상자 안: 붉은 벨벳 천 위에 유품 검 한 자루 + 양피지 두루마리 ═══
  B.add('clothRed', slabGeo(0.86, 0.44, 0.03, 0.02, 0.008, 1), m4(0, 0.458, 0));
  B.add('parchment', cylMGeo(0.034, 0.034, 0.34, 10), m4(-0.24, 0.482, 0.08, 0, 0.28, Math.PI / 2));
  B.add('clothOchre', torusGeo(0.036, 0.008, 5, 12), m4(-0.24, 0.482, 0.08, 0, 0.28 + Math.PI / 2, 0));
  // 케이스에 든 옛 기사단장의 검 (작고 단아한 유품)
  B.add('steel', bevelBoxGeo(0.60, 0.014, 0.058, 0.006, 2), m4(-0.03, 0.482, -0.03));
  B.add('brass', bevelBoxGeo(0.036, 0.034, 0.17, 0.012, 2), m4(0.29, 0.482, -0.03));
  B.add('leatherDark', cylMGeo(0.02, 0.02, 0.13, 8), m4(0.365, 0.482, -0.03, 0, 0, Math.PI / 2));
  B.add('brass', sphereGeo(0.03, 8, 6), m4(0.445, 0.482, -0.03));
  B.add('gold', bevelBoxGeo(0.02, 0.02, 0.062, 0.006, 1), m4(0.29, 0.482, -0.03));
  B.flush(root, 'chestBody');

  /* ── 뚜껑 (뒤쪽 경첩 축 피벗 → rotation.x 음수로 열린다) ── */
  const lidPivot = new THREE.Group();
  lidPivot.name = 'ChestLidPivot';
  lidPivot.position.set(0, 0.48, -0.27);
  root.add(lidPivot);
  ctx.chestLidPivot = lidPivot;
  const LB = createBatch(M);
  // 반원통 배럴 뚜껑 (참나무)
  {
    const lg = new THREE.CylinderGeometry(0.29, 0.29, 1.04, 28, 1, false, 0, Math.PI);
    lg.rotateZ(Math.PI / 2); lg.scale(1, 0.88, 1); lg.translate(0, 0, 0.27);
    LB.add('oak', lg, null, [0.15, 0.25, 1, 1]);
  }
  // 뚜껑 밑면 막음 판 + 앞·뒤 테두리 목재
  LB.add('oakDark', bevelBoxGeo(1.02, 0.05, 0.56, 0.018, 2), m4(0, 0.026, 0.27));
  LB.add('oakDark', bevelBoxGeo(1.05, 0.075, 0.05, 0.022, 2), m4(0, 0.038, 0.55));
  LB.add('oakDark', bevelBoxGeo(1.05, 0.07, 0.05, 0.022, 2), m4(0, 0.035, 0.006));
  // 뚜껑 위 철테 3줄 (x = -0.41 · 0 · +0.41) — 원통 셸을 뚜껑과 같은 변형으로
  for (const bx of [-0.41, 0, 0.41]) {
    const band = new THREE.CylinderGeometry(0.303, 0.303, 0.078, 28, 1, true, 0, Math.PI);
    band.rotateZ(Math.PI / 2); band.scale(1, 0.88, 1); band.translate(0, 0, 0.27);
    LB.add('iron', band, m4(bx, 0, 0));
  }
  // 뚜껑 앞 철테 띠 + 걸쇠(해스프)
  LB.add('iron', bevelBoxGeo(1.06, 0.055, 0.032, 0.01, 1), m4(0, 0.035, 0.577));
  LB.add('iron', cylMGeo(0.023, 0.023, 0.13, 10), m4(0, 0.06, 0.588, 0, 0, Math.PI / 2));
  LB.add('iron', bevelBoxGeo(0.09, 0.21, 0.028, 0.014, 2), m4(0, 0.02, 0.6));
  LB.add('iron', bevelBoxGeo(0.062, 0.05, 0.03, 0.012, 2), m4(0, -0.075, 0.606));
  LB.add('brass', sphereGeo(0.014, 6, 5), m4(0, -0.06, 0.625));
  const barrelY = zz => 0.255 * Math.sqrt(Math.max(0, 1 - Math.pow((zz - 0.27) / 0.29, 2)));
  for (const bx of [-0.41, 0, 0.41]) for (const zz of [0.38, 0.50]) LB.add('brass', sphereGeo(0.0115, 6, 5), m4(bx, barrelY(zz) + 0.006, zz));
  LB.flush(lidPivot, 'chestLid');

  /* ── 은은한 호박·금빛 잔광 (만화처럼 번지지 않게 절제) ── */
  const seamMat = new THREE.MeshBasicMaterial({ map: ctx.T.seam, color: 0xffc869, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  seamMat.name = 'chestSeamGlow';
  ctx.registry.mats.push(seamMat);
  const seam = new THREE.Mesh(planeXYGeo(0.98, 0.065), seamMat);
  seam.position.set(0, 0.492, 0.292);
  seam.renderOrder = 4; seam.name = 'ChestSeamGlow';
  root.add(seam);
  ctx.chestSeamMat = seamMat;

  const glowSpriteMat = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffc978, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
  glowSpriteMat.name = 'chestGlowSprite';
  ctx.registry.mats.push(glowSpriteMat);
  const glowSprite = new THREE.Sprite(glowSpriteMat);
  glowSprite.position.set(0, 0.6, 0.38);
  glowSprite.scale.set(1.35, 1.05, 1);
  glowSprite.renderOrder = 4; glowSprite.name = 'ChestGlowSprite';
  root.add(glowSprite);
  ctx.chestGlowSpriteMat = glowSpriteMat;

  const innerMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffd27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  innerMat.name = 'chestInnerGlow';
  ctx.registry.mats.push(innerMat);
  const inner = new THREE.Mesh(planeXZGeo(0.9, 0.5), innerMat);
  inner.position.set(0, 0.492, 0.01);
  inner.renderOrder = 3; inner.name = 'ChestInnerGlow';
  root.add(inner);
  ctx.chestInnerMat = innerMat;

  const floorGlowMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffc46a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  floorGlowMat.name = 'chestFloorGlow';
  ctx.registry.mats.push(floorGlowMat);
  const fglow = new THREE.Mesh(planeXZGeo(1.55, 1.15), floorGlowMat);
  fglow.position.set(0, 0.027, 0.26);
  fglow.renderOrder = 2; fglow.name = 'ChestFloorGlow';
  root.add(fglow);
  ctx.chestFloorGlowMat = floorGlowMat;

  // 열렸을 때 피어오르는 유품 빛기둥 (교차 2면 · 가산 셰이더)
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xffd58a) } },
    vertexShader: VERT_UV, fragmentShader: CHEST_BEAM_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  beamMat.name = 'chestRelicBeam';
  ctx.registry.mats.push(beamMat);
  const beam = new THREE.Mesh(makeCrossedPlanesGeometry(THREE, 0.66, 1.4, 2), beamMat);
  beam.position.set(0, 0.47, 0.0);
  beam.renderOrder = 5; beam.frustumCulled = false; beam.name = 'ChestRelicBeam';
  root.add(beam);
  ctx.chestBeamMat = beamMat;

  // 떠도는 황금빛 먼지 반짝임 4개
  ctx.chestGlints = [];
  for (let i = 0; i < 4; i++) {
    const gm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffe2a0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    gm.name = 'chestGlint';
    ctx.registry.mats.push(gm);
    const s = new THREE.Sprite(gm);
    const a = (i / 4) * TAU + rng() * 0.8;
    s.userData = { r: 0.38 + rng() * 0.14, a, y0: 0.55 + rng() * 0.3, sp: 0.35 + rng() * 0.35, ph: rng() * 6.28, sc: 0.07 + rng() * 0.05 };
    s.scale.setScalar(s.userData.sc);
    s.position.set(Math.cos(a) * 0.4, s.userData.y0, 0.15 + Math.sin(a) * 0.3);
    s.renderOrder = 4; s.name = 'ChestGlint';
    root.add(s);
    ctx.chestGlints.push(s);
  }

  const light = new THREE.PointLight(0xffcf7a, 0.55, 3.2, 1.8);
  light.position.set(0, 0.8, 0.3);
  light.name = 'ChestGlowLight';
  root.add(light);
  ctx.chestLight = light;
}

/* ═══════════════════════════════════════════════════════════════════════════
   구조 보조 — 두 점을 잇는 둥근 목재 버팀대(기둥다리·가새)
   ═══════════════════════════════════════════════════════════════════════════ */
function addStrut(b, key, x1, y1, z1, x2, y2, z2, r, radial = 7) {
  const a = new THREE_NS.Vector3(x1, y1, z1), c = new THREE_NS.Vector3(x2, y2, z2);
  const dir = c.clone().sub(a); const len = dir.length();
  const q = new THREE_NS.Quaternion().setFromUnitVectors(new THREE_NS.Vector3(0, 1, 0), dir.clone().normalize());
  const mid = a.clone().add(c).multiplyScalar(0.5);
  const mat = new THREE_NS.Matrix4().compose(mid, q, new THREE_NS.Vector3(1, 1, 1));
  b.add(key, cylMGeo(r, r, len, radial), mat);
}

/* ═══════════════════════════════════════════════════════════════════════════
   4) 참나무 침대 (둥근 통나무 틀 · 아치 머리판 · 누비 이불 · 베개 켜켜) + 작은 협탁
   ═══════════════════════════════════════════════════════════════════════════ */
function buildBed(ctx) {
  const { M, rng, mainB: B } = ctx;
  /* 2026-12-26 IMG_3634 "침대가 작아" — BED 기준표(길이 1.92→2.52 · 폭 1.16→1.36)가 단일 기준 */
  const { bx, x0, x1, zH, zF } = BED;
  const bedCz = (zH + zF) / 2;
  const headRail = 1.46, footRail = 1.42;

  /* ── 머리판 아치 패널 ── */
  {
    const s = new THREE_NS.Shape();
    const w = 0.60;
    s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, 0.52);
    s.quadraticCurveTo(w * 0.86, 0.68, 0, 0.72);
    s.quadraticCurveTo(-w * 0.86, 0.68, -w, 0.52);
    s.closePath();
    const g = new THREE_NS.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, steps: 1, curveSegments: 8 });
    g.translate(0, 0, -0.025);
    B.add('oak', g, m4(bx, 0.42, zH + 0.0));
    // 아치 안쪽 판금 장식 테
    const s2 = new THREE_NS.Shape();
    const w2 = 0.47;
    s2.moveTo(-w2, 0); s2.lineTo(w2, 0); s2.lineTo(w2, 0.4);
    s2.quadraticCurveTo(w2 * 0.8, 0.52, 0, 0.55);
    s2.quadraticCurveTo(-w2 * 0.8, 0.52, -w2, 0.4);
    s2.closePath();
    const g2 = new THREE_NS.ExtrudeGeometry(s2, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 2, steps: 1, curveSegments: 8 });
    g2.translate(0, 0, -0.01);
    B.add('oakPale', g2, m4(bx, 0.48, zH + 0.045));
    // 머리판 기둥 2 + 꼭지 · 천장 레일 나무
    for (const px of [x0 + 0.02, x1 - 0.02]) {
      B.add('oakDark', cylMGeo(0.062, 0.068, 1.12, 12), m4(px, 0.56, zH + 0.05));
      B.add('oakDark', sphereGeo(0.078, 10, 7), m4(px, 1.17, zH + 0.05));
      B.add('brass', torusGeo(0.06, 0.012, 6, 14), m4(px, 1.1, zH + 0.05, Math.PI / 2, 0, 0));
    }
    B.add('oak', logGeo(0.052, headRail, 10), m4(bx, 1.1, zH + 0.05, 0, 0, Math.PI / 2));
    B.add('logEnd', discGeo(0.052, 10), m4(bx + headRail / 2 + 0.002, 1.1, zH + 0.05, 0, Math.PI / 2, 0));
    B.add('logEnd', discGeo(0.052, 10), m4(bx - headRail / 2 - 0.002, 1.1, zH + 0.05, 0, -Math.PI / 2, 0));
  }
  /* ── 발치판 (둥근 기둥 + 돋음 패널) ── */
  {
    for (const px of [x0 + 0.02, x1 - 0.02]) {
      B.add('oakDark', cylMGeo(0.056, 0.06, 0.66, 12), m4(px, 0.33, zF - 0.04));
      B.add('oakDark', sphereGeo(0.07, 10, 7), m4(px, 0.69, zF - 0.04));
    }
    B.add('oak', bevelBoxGeo(1.24, 0.30, 0.065, 0.022, 2), m4(bx, 0.39, zF - 0.02));
    B.add('oakPale', bevelBoxGeo(0.90, 0.18, 0.03, 0.016, 2), m4(bx, 0.39, zF + 0.02));
    B.add('oak', logGeo(0.046, footRail, 10), m4(bx, 0.63, zF - 0.03, 0, 0, Math.PI / 2));
    B.add('logEnd', discGeo(0.046, 10), m4(bx + footRail / 2 + 0.002, 0.63, zF - 0.03, 0, Math.PI / 2, 0));
    B.add('logEnd', discGeo(0.046, 10), m4(bx - footRail / 2 - 0.002, 0.63, zF - 0.03, 0, -Math.PI / 2, 0));
  }
  /* ── 옆 바퀴 · 매트리스 · 누비 이불 · 베개 ── */
  B.add('oakDark', bevelBoxGeo(0.06, 0.15, 2.48, 0.02, 2), m4(x0 + 0.03, 0.3, bedCz));
  B.add('oakDark', bevelBoxGeo(0.06, 0.15, 2.48, 0.02, 2), m4(x1 - 0.03, 0.3, bedCz));
  // 매트리스 (린넨) — 1.28 × 0.19 × 2.46 · 상면 y 0.495
  B.add('linen', bevelBoxGeo(1.28, 0.19, 2.46, 0.055, 3), m4(bx, 0.4, bedCz));
  // 누비 이불 본체 + 옆·발치 드레이프 — 머리맡 -2.16 ~ 발치 쪽 -0.16 · 상면 y 0.59
  const qHead = -2.16, qFoot = zF - 0.12;
  const qLen = qFoot - qHead, qCz = (qHead + qFoot) / 2;
  B.add('quilt', bevelBoxGeo(1.33, 0.09, qLen, 0.04, 2), m4(bx, 0.545, qCz));
  B.add('quilt', bevelBoxGeo(0.055, 0.3, qLen - 0.06, 0.026, 2), m4(x0 - 0.025, 0.42, qCz));
  B.add('quilt', bevelBoxGeo(0.055, 0.3, qLen - 0.06, 0.026, 2), m4(x1 + 0.025, 0.42, qCz));
  B.add('quilt', bevelBoxGeo(1.33, 0.26, 0.05, 0.026, 2), m4(bx, 0.43, zF + 0.055));
  // 접어 올린 윗시트(린넨) 2겹 — 머리판 쪽(베개 북쪽)
  B.add('linen', bevelBoxGeo(1.32, 0.055, 0.22, 0.022, 2), m4(bx, 0.6, -2.45));
  B.add('linen', bevelBoxGeo(1.30, 0.045, 0.18, 0.02, 2), m4(bx, 0.635, -2.39));
  // 베개 — 머리 아래 중앙 등베개(상면 y 0.705) + 머리맡 양옆 작은 베개·붉은 쿠션(몸통과 겹침 0)
  B.add('linen', sphereGeo(1, 16, 10), m4(bx, 0.6, -2.07, 0, 0.03, 0, 0.46, 0.105, 0.235));
  B.add('linen', sphereGeo(1, 14, 9), m4(bx + 0.48, 0.615, -2.33, 0, -0.2, 0.04, 0.2, 0.085, 0.16));
  B.add('clothRed', sphereGeo(1, 12, 8), m4(bx - 0.5, 0.6, -2.33, 0, 0.2, 0.05, 0.16, 0.075, 0.13));
  // 발치에 접은 담요 (주인공 발 앞·이불 발치 끝 — 발과 겹침 0)
  B.add('clothOchre', bevelBoxGeo(1.31, 0.075, 0.36, 0.03, 2), m4(bx, 0.63, -0.27));
  B.add('linen', bevelBoxGeo(1.29, 0.045, 0.2, 0.02, 2), m4(bx, 0.688, -0.27));

  /* ── 협탁 (둥근 받침 다리 + 책 · 초 · 컵) ── */
  {
    const tx = 0.92, tz = -2.36;
    const ped = latheGeo([[0, 0], [0.16, 0], [0.17, 0.03], [0.07, 0.06], [0.045, 0.14], [0.052, 0.28], [0.045, 0.42], [0.075, 0.48], [0.13, 0.51], [0.15, 0.54], [0.15, 0.57], [0, 0.57]], 16);
    B.add('oakDark', ped, m4(tx, 0, tz));
    B.add('oak', slabGeo(0.56, 0.56, 0.045, 0.27, 0.016, 2), m4(tx, 0.5925, tz));
    addBook(ctx, B, tx + 0.06, 0.615, tz + 0.04, 0.22, 0.3, 0.05, 0.35, 'leather');
    const c = addCandleStick(ctx, B, tx - 0.1, 0.615, tz - 0.07, 0.72);
    addFlameSprite(ctx, c.flameX, c.flameY, c.flameZ, 0.065, 0xffd27a);
    addMug(ctx, B, tx + 0.12, 0.615, tz - 0.09, 2.2, 'ceramicBlue');
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   5) 참나무 식탁 + 둥근 발치 의자 3 + 왕복 포도 빵 · 치즈 · 꿀술 머그 · 촛불
   ═══════════════════════════════════════════════════════════════════════════ */
function addStool(ctx, x, z, ry = 0) {
  const { rng, mainB: B } = ctx;
  // 둥근 좌판 (모서리 라운드 슬래브 + 테두리 고리)
  B.add('oak', slabGeo(0.42, 0.42, 0.06, 0.21, 0.02, 2), m4(x, 0.452, z, 0, ry));
  B.add('oakDark', torusGeo(0.185, 0.024, 6, 20), m4(x, 0.43, z, Math.PI / 2, 0, 0));
  // 발목으로 벌어진 3개 둥근 기둥다리
  for (let i = 0; i < 3; i++) {
    const a = ry + (i / 3) * TAU + 0.35;
    const r1 = 0.125, r2 = 0.195;
    addStrut(B, 'oakDark', x + Math.cos(a) * r1, 0.44, z + Math.sin(a) * r1, x + Math.cos(a) * r2, 0.0, z + Math.sin(a) * r2, 0.028, 8);
  }
  // 발치 고리 (가로대)
  B.add('oakDark', torusGeo(0.16, 0.016, 5, 18), m4(x, 0.17, z, Math.PI / 2, 0, 0));
}

function buildTable(ctx) {
  const { M, rng, mainB: B } = ctx;
  const cx = -1.85, cz = 1.3, topY = 0.802;

  /* ── 상판 · 다리 · 아팩스 · H자 가로대 ── */
  B.add('oak', slabGeo(1.44, 0.94, 0.075, 0.11, 0.022, 2), m4(cx, topY - 0.0375, cz));
  B.add('oakDark', bevelBoxGeo(1.46, 0.03, 0.96, 0.012, 2), m4(cx, topY - 0.086, cz));
  const legPts = [[-0.58, -0.34], [0.58, -0.34], [-0.58, 0.34], [0.58, 0.34]];
  for (const [lx, lz] of legPts) {
    const leg = latheGeo([[0, 0], [0.045, 0], [0.052, 0.03], [0.038, 0.07], [0.05, 0.16], [0.042, 0.3], [0.055, 0.42], [0.045, 0.56], [0.06, 0.69], [0.06, 0.72], [0, 0.72]], 12);
    B.add('oakDark', leg, m4(cx + lx, 0, cz + lz));
  }
  B.add('oakDark', bevelBoxGeo(1.16, 0.075, 0.035, 0.012, 2), m4(cx, 0.69, cz + 0.345));
  B.add('oakDark', bevelBoxGeo(1.16, 0.075, 0.035, 0.012, 2), m4(cx, 0.69, cz - 0.345));
  B.add('oakDark', bevelBoxGeo(0.035, 0.075, 0.66, 0.012, 2), m4(cx + 0.575, 0.69, cz));
  B.add('oakDark', bevelBoxGeo(0.035, 0.075, 0.66, 0.012, 2), m4(cx - 0.575, 0.69, cz));
  B.add('oakDark', bevelBoxGeo(1.14, 0.05, 0.05, 0.014, 2), m4(cx, 0.24, cz));
  B.add('oakDark', bevelBoxGeo(0.05, 0.05, 0.66, 0.014, 2), m4(cx + 0.575, 0.24, cz));
  B.add('oakDark', bevelBoxGeo(0.05, 0.05, 0.66, 0.014, 2), m4(cx - 0.575, 0.24, cz));

  /* ── 상 위 소품 — 빵 · 치즈 · 과일 · 꿀술 머그 · 촛불 · 책 · 물주전자 ── */
  // 빵 도마 + 동글동글 갓 구운 빵 + 칼
  B.add('oakDark', slabGeo(0.48, 0.3, 0.032, 0.045, 0.01, 2), m4(-2.1, topY + 0.016, 1.16));
  B.add('bread', sphereGeo(1, 16, 10), m4(-2.14, topY + 0.1, 1.16, 0, 0.2, 0, 0.17, 0.095, 0.105));
  for (const [sx, ry] of [[-0.065, 0.65], [0, 0], [0.065, -0.65]]) B.add('breadDark', bevelBoxGeo(0.02, 0.014, 0.1, 0.005, 1), m4(-2.14 + sx, topY + 0.192, 1.16, 0, ry + 0.2, 0));
  // 잘린 빵 두 조각
  for (const [sx, sz, yy] of [[0.06, 0.06, 0.02], [0.1, -0.02, 0.04]]) {
    B.add('bread', cylMGeo(0.06, 0.06, 0.016, 14), m4(-2.0 + sx, topY + 0.03 + yy, 1.15 + sz));
    B.add('breadDark', torusGeo(0.06, 0.011, 5, 14), m4(-2.0 + sx, topY + 0.03 + yy, 1.15 + sz, Math.PI / 2, 0, 0));
  }
  B.add('steel', bevelBoxGeo(0.25, 0.012, 0.036, 0.006, 2), m4(-1.82, topY + 0.02, 1.06, 0, 0.28, 0));
  B.add('leatherDark', bevelBoxGeo(0.105, 0.028, 0.034, 0.01, 2), m4(-1.655, topY + 0.027, 1.106, 0, 0.28, 0));
  // 나무 그릇 + 사과 · 배
  const fbowl = latheGeo([[0, 0], [0.045, 0.004], [0.09, 0.04], [0.105, 0.072], [0.09, 0.072], [0.08, 0.045], [0.04, 0.02]], 16);
  B.add('oakDark', fbowl, m4(-1.66, topY, 1.0));
  B.add('apple', sphereGeo(0.056, 10, 7), m4(-1.7, topY + 0.078, 1.0));
  B.add('pear', sphereGeo(0.056, 10, 7), m4(-1.62, topY + 0.08, 1.04));
  B.add('apple', sphereGeo(0.05, 10, 7), m4(-1.66, topY + 0.09, 0.95));
  // 치즈 웨지 + 작은 도마
  B.add('oakDark', slabGeo(0.3, 0.22, 0.026, 0.035, 0.01, 2), m4(-1.5, topY + 0.013, 1.52, 0, 0.2));
  {
    const ch = new THREE_NS.CylinderGeometry(0.12, 0.12, 0.07, 18, 1, false, 0, 0.95);
    B.add('cheese', ch, m4(-1.5, topY + 0.062, 1.52, 0, 0.7, 0));
    const ch2 = new THREE_NS.CylinderGeometry(0.12, 0.12, 0.072, 18, 1, true, 0, 0.95);
    B.add('breadDark', ch2, m4(-1.5, topY + 0.062, 1.52, 0, 0.7, 0));
    B.add('cheese', cylMGeo(0.03, 0.03, 0.05, 8), m4(-1.39, topY + 0.052, 1.6));
  }
  // 꿀술 머그 (은은한 호박빛 잔광 스프라이트)
  addMug(ctx, B, -1.46, topY, 1.3, 0.6, 'ceramic');
  addMug(ctx, B, -1.58, topY, 1.36, -0.4, 'ceramicBlue');
  addFlameSprite(ctx, -1.52, topY + 0.135, 1.33, 0.075, 0xffb45a);
  // 촛불 촛대 (점광은 buildAtmosphere에서)
  const cnd = addCandleStick(ctx, B, -1.98, topY, 1.46, 1.1);
  addFlameSprite(ctx, cnd.flameX, cnd.flameY, cnd.flameZ, 0.09, 0xffd27a);
  // 책 + 테라코타 물주전자
  addBook(ctx, B, -2.32, topY, 1.5, 0.25, 0.36, 0.055, 0.4, 'leather');
  addBook(ctx, B, -2.31, topY + 0.055, 1.51, 0.21, 0.3, 0.045, 0.18, 'clothGreen');
  const jug = latheGeo([[0, 0], [0.06, 0.006], [0.1, 0.075], [0.096, 0.145], [0.062, 0.19], [0.05, 0.225], [0.068, 0.245], [0.05, 0.245]], 14);
  B.add('clay', jug, m4(-2.33, topY, 1.2, 0, -0.5, 0, 0.86, 0.86, 0.86));
  B.add('clay', torusGeo(0.058, 0.013, 6, 12, Math.PI * 1.1), m4(-2.245, topY + 0.11, 1.22, 0, -0.5, -0.45));
  B.add('linen', bevelBoxGeo(0.2, 0.03, 0.14, 0.012, 2), m4(-1.94, topY + 0.015, 1.12, 0, 0.3)); // 접은 행주

  /* ── 둥근 발치 의자 3개 ── */
  addStool(ctx, -1.02, 1.12, 0.4);
  addStool(ctx, -2.55, 1.02, -0.3);
  addStool(ctx, -1.55, 2.02, 0.1);
}

/* ═══════════════════════════════════════════════════════════════════════════
   6) 소품 — 직조 러그 · 창가 벤치 · 매단 철제 등롱 · 벽 촉대 · 페그 옷걸이 · 오크통
   ═══════════════════════════════════════════════════════════════════════════ */
function ringSlabGeo(w, d, h, r, band, bevel = 0.008) {
  const shape = roundedRectShape(w - 2 * bevel, d - 2 * bevel, Math.max(0.002, r - bevel));
  const hp = roundedRectShape(w - 2 * band, d - 2 * band, Math.max(0.002, r - band)).getPoints(12);
  shape.holes.push(new THREE_NS.Path(hp.slice().reverse()));
  const g = new THREE_NS.ExtrudeGeometry(shape, { depth: Math.max(0.002, h - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 6 });
  g.translate(0, 0, -Math.max(0.002, h - 2 * bevel) / 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

function buildDecor(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;

  /* ── 직조 러그 (방 가운데 · 상자 앞) + 돋음 짠 가장자리 링 ── */
  {
    const rug = new THREE.Mesh(planeXZGeo(2.92, 2.06), M.rug);
    rug.position.set(0.18, 0.013, 0.44);
    rug.rotation.y = 0.025;
    rug.receiveShadow = true;
    rug.name = 'WovenRug';
    ctx.groups.main.add(rug);
    ctx.rugMesh = rug;
    B.add('clothOchre', ringSlabGeo(3.06, 2.20, 0.016, 0.06, 0.07, 0.006), m4(0.18, 0.008, 0.44, 0, 0.025, 0));
  }

  /* ── 창가 벤치 (서벽 창 아래) + 접은 담요 · 바구니 · 책 ── */
  {
    const bx = -2.94, bz = 0.22;
    B.add('oak', slabGeo(0.44, 1.34, 0.055, 0.05, 0.018, 2), m4(bx, 0.47, bz));
    for (const lx of [-0.15, 0.15]) for (const lz of [-0.56, 0.56]) B.add('oakDark', bevelBoxGeo(0.06, 0.44, 0.06, 0.016, 2), m4(bx + lx, 0.22, bz + lz));
    B.add('oakDark', bevelBoxGeo(0.05, 0.05, 1.12, 0.014, 2), m4(bx, 0.17, bz));
    B.add('oakDark', bevelBoxGeo(0.34, 0.04, 0.05, 0.012, 2), m4(bx, 0.13, bz));
    // 접은 담요 2장
    B.add('linen', bevelBoxGeo(0.34, 0.062, 0.3, 0.022, 2), m4(bx, 0.53, -0.2, 0, 0.05, 0));
    B.add('quilt', bevelBoxGeo(0.32, 0.055, 0.28, 0.022, 2), m4(bx, 0.587, -0.19, 0, -0.04, 0));
    // 버드나무 바구니 + 털실 2덩이
    const bk = latheGeo([[0.0, 0], [0.115, 0], [0.14, 0.03], [0.155, 0.17], [0.165, 0.19], [0.15, 0.19], [0.14, 0.17], [0.125, 0.04]], 14);
    B.add('oakPale', bk, m4(bx, 0.4975, 0.6));
    B.add('oakDark', torusGeo(0.16, 0.013, 5, 18), m4(bx, 0.68, 0.6, Math.PI / 2, 0, 0));
    B.add('clothRed', sphereGeo(0.062, 10, 7), m4(bx + 0.03, 0.71, 0.56));
    B.add('clothOchre', sphereGeo(0.055, 10, 7), m4(bx - 0.05, 0.7, 0.65));
    addBook(ctx, B, bx + 0.02, 0.4975, 0.1, 0.21, 0.29, 0.045, 0.22, 'clothRed');
  }

  /* ── 가로보에 매단 철제 등롱 (방 가운데 · 따뜻한 호박빛) ── */
  {
    const lx = 0.55, lz = 0.15;
    // 사슬 고리 6개 (엇갈려)?
    for (let i = 0; i < 6; i++) B.add('ironDark', torusGeo(0.032, 0.008, 5, 10), m4(lx, 2.65 - i * 0.05, lz, 0, (i % 2) * Math.PI / 2, 0));
    B.add('iron', torusGeo(0.052, 0.013, 6, 14), m4(lx, 2.325, lz));
    // 모자 지붕(원추) + 꼭지
    B.add('iron', cylMGeo(0.035, 0.2, 0.115, 12), m4(lx, 2.225, lz));
    B.add('iron', sphereGeo(0.032, 8, 6), m4(lx, 2.3, lz));
    // 4각 기둥 4개 + 하판 + 밑 꼭지
    for (const ox of [-1, 1]) for (const oz of [-1, 1]) B.add('iron', bevelBoxGeo(0.024, 0.24, 0.024, 0.008, 1), m4(lx + ox * 0.088, 2.1, lz + oz * 0.088));
    B.add('iron', bevelBoxGeo(0.24, 0.04, 0.24, 0.012, 2), m4(lx, 1.975, lz));
    B.add('iron', cylMGeo(0.015, 0.04, 0.05, 8), m4(lx, 1.94, lz));
    // 따뜻한 발광 유리 (별도 메시)
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xffc26a });
    glassMat.name = 'lanternGlass';
    ctx.registry.mats.push(glassMat);
    const glass = new THREE.Mesh(boxM(0.155, 0.215, 0.155), glassMat);
    glass.position.set(lx, 2.1, lz);
    glass.name = 'LanternGlass';
    ctx.groups.main.add(glass);
    // 가산 광휘 스프라이트
    const sm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffb264, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    sm.name = 'lanternGlow';
    ctx.registry.mats.push(sm);
    const sp = new THREE.Sprite(sm);
    sp.position.set(lx, 2.09, lz); sp.scale.set(1.05, 1.05, 1); sp.renderOrder = 4; sp.name = 'LanternGlow';
    ctx.groups.main.add(sp);
    ctx.lanternSpriteMat = sm;
    // 등롱 점광 (따뜻한 호박빛 · 미세 깜빡임)
    const ll = new THREE.PointLight(0xffbe78, 2.6, 7.5, 1.8);
    ll.position.set(lx, 2.05, lz);
    ll.name = 'LanternPointLight';
    ctx.groups.main.add(ll);
    ctx.lanternLight = ll; ctx.lanternBase = 2.6;
  }

  /* ── 동벽 벽 촉대 (문 북쪽) — 동벽 그룹에 넣어 벽이 숨으면 같이 숨는다 ── */
  {
    const EB = ctx.wallB.east;
    const sx = 3.085, sy = 1.7, sz = -0.2;
    EB.add('iron', bevelBoxGeo(0.028, 0.24, 0.11, 0.012, 2), m4(sx, sy, sz));
    EB.add('iron', cylMGeo(0.014, 0.014, 0.19, 7), m4(sx - 0.095, sy - 0.06, sz, 0, 0, Math.PI / 2));
    EB.add('iron', torusGeo(0.05, 0.012, 6, 12, Math.PI * 0.9), m4(sx - 0.05, sy - 0.03, sz, 0, 0, -0.5));
    EB.add('iron', cylMGeo(0.052, 0.035, 0.05, 10), m4(sx - 0.19, sy - 0.04, sz));
    EB.add('wax', cylMGeo(0.02, 0.024, 0.11, 9), m4(sx - 0.19, sy + 0.04, sz));
    addFlameSprite(ctx, sx - 0.19, sy + 0.125, sz, 0.07, 0xffd27a, ctx.groups.east);
  }

  /* ── 남벽 페그 옷걸이 — 망토 · 가방 · 버드나무 바구니 (남벽 그룹) ── */
  {
    const SB = ctx.wallB.south;
    const wz = 2.586;
    SB.add('oakDark', bevelBoxGeo(0.98, 0.1, 0.05, 0.016, 2), m4(1.18, 1.72, wz));
    for (const px of [0.82, 1.06, 1.32, 1.56]) {
      SB.add('oak', cylMGeo(0.017, 0.02, 0.13, 8), m4(px, 1.72, wz - 0.085, Math.PI / 2, 0, 0));
      SB.add('oak', sphereGeo(0.026, 7, 5), m4(px, 1.72, wz - 0.15));
    }
    // 초록 망토 (어깨→끝으로 살짝 퍼지는 두꺼운 천 + 두건)
    SB.add('clothGreen', bevelBoxGeo(0.46, 0.24, 0.11, 0.05, 2), m4(1.32, 1.59, wz - 0.13, 0, 0, 0.03));
    SB.add('clothGreen', bevelBoxGeo(0.42, 0.74, 0.095, 0.04, 2), m4(1.32, 1.14, wz - 0.15, 0, 0, 0.025));
    SB.add('clothGreen', bevelBoxGeo(0.13, 0.6, 0.07, 0.03, 2), m4(1.47, 1.15, wz - 0.12, 0, 0, 0.08));
    SB.add('clothGreen', sphereGeo(1, 10, 7), m4(1.16, 1.55, wz - 0.19, 0, 0.2, 0.1, 0.15, 0.2, 0.11));
    SB.add('brass', cylMGeo(0.05, 0.05, 0.03, 10), m4(1.32, 1.47, wz - 0.115, Math.PI / 2, 0, 0));
    // 가죽 가방
    SB.add('leather', bevelBoxGeo(0.28, 0.24, 0.11, 0.03, 2), m4(0.84, 1.36, wz - 0.125));
    SB.add('leatherDark', bevelBoxGeo(0.29, 0.13, 0.03, 0.02, 2), m4(0.84, 1.42, wz - 0.19, 0.12, 0, 0));
    SB.add('brass', bevelBoxGeo(0.035, 0.04, 0.02, 0.008, 1), m4(0.84, 1.37, wz - 0.205));
    SB.add('leatherDark', torusGeo(0.075, 0.012, 5, 12, Math.PI), m4(0.84, 1.48, wz - 0.1, 0, 0, 0));
    // 바닥 버드나무 바구니 (빨래감)
    const bk = latheGeo([[0.0, 0], [0.15, 0], [0.185, 0.04], [0.2, 0.24], [0.21, 0.26], [0.19, 0.26], [0.18, 0.24], [0.16, 0.05]], 16);
    SB.add('oakPale', bk, m4(1.7, 0.03, 2.38));
    SB.add('linen', sphereGeo(0.16, 10, 7), m4(1.69, 0.31, 2.37, 0, 0, 0, 1.1, 0.5, 1.0));
    SB.add('clothOchre', sphereGeo(0.12, 10, 7), m4(1.78, 0.33, 2.4, 0, 0.4, 0, 1.0, 0.4, 0.9));
  }

  /* ── 남동 모퉁이 오크통 ── */
  {
    const bx = 2.84, bz = 2.36;
    const barrel = latheGeo([[0.0, 0], [0.225, 0], [0.28, 0.2], [0.3, 0.4], [0.28, 0.6], [0.225, 0.78], [0, 0.78]], 18);
    B.add('oak', barrel, m4(bx, 0, bz));
    B.add('ironDark', torusGeo(0.292, 0.015, 5, 22), m4(bx, 0.14, bz, Math.PI / 2, 0, 0));
    B.add('ironDark', torusGeo(0.303, 0.015, 5, 22), m4(bx, 0.4, bz, Math.PI / 2, 0, 0));
    B.add('ironDark', torusGeo(0.292, 0.015, 5, 22), m4(bx, 0.665, bz, Math.PI / 2, 0, 0));
    B.add('oakPale', slabGeo(0.54, 0.54, 0.03, 0.26, 0.01, 2), m4(bx, 0.79, bz));
    B.add('oakDark', cylMGeo(0.03, 0.03, 0.05, 8), m4(bx, 0.825, bz));
    // 그 위 나무 양동이
    const bucket = latheGeo([[0.0, 0], [0.105, 0], [0.13, 0.03], [0.145, 0.2], [0.135, 0.21], [0.125, 0.2], [0.11, 0.04]], 14);
    B.add('oakDark', bucket, m4(bx + 0.04, 0.805, bz - 0.02));
    B.add('ironDark', torusGeo(0.137, 0.011, 5, 16, Math.PI), m4(bx + 0.04, 0.95, bz - 0.02, 0, 0.4, 0));
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   7) 분위기 — 창발 햇살 기둥 + 먼지 · 따뜻한 조명(헤미·앰비언트·태양·벽난로·촛불)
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
  const { M, rng, mainB: B, T, quality } = ctx;
  const THREE = ctx.THREE;
  const G = ctx.groups.main;

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xc6bdac, 0x5e4e3c, 1.1);
  hemi.name = 'CabinHemi';
  G.add(hemi);
  const amb = new THREE.AmbientLight(0x8f8476, 0.34);
  amb.name = 'CabinAmbient';
  G.add(amb);
  // 창으로 들어오는 늦오후 황금빛 햇살 (창 격자 그림자가 바닥·러그에 그대로 드리운다)
  const sun = new THREE.DirectionalLight(0xffe6c4, 2.55);
  sun.position.set(-8.2, 4.6, 0.55);
  sun.target.position.set(0.9, 0.15, 0.35);
  sun.name = 'CabinWindowSun';
  if (quality !== 'low' && ctx.opts.shadows !== false) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4.6; sun.shadow.camera.right = 4.6;
    sun.shadow.camera.top = 4.6; sun.shadow.camera.bottom = -4.6;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 20;
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 0.025;
  }
  G.add(sun); G.add(sun.target);
  ctx.sunLight = sun;

  // 벽난로 화광 (깜빡임)
  const hearth = new THREE.PointLight(0xffa054, 5.2, 11, 1.3);
  hearth.position.set(-1.95, 1.0, -1.55);
  hearth.name = 'HearthPointLight';
  G.add(hearth);
  ctx.hearthLight = hearth; ctx.hearthBase = 5.2;

  // 식탁 촛불 (작은 점광)
  const tableCandle = new THREE.PointLight(0xffc27a, 0.8, 3.2, 2.0);
  tableCandle.position.set(-1.98, 1.14, 1.46);
  tableCandle.name = 'TableCandleLight';
  G.add(tableCandle);
  ctx.tableCandleLight = tableCandle; ctx.tableCandleBase = 0.8;
  if (quality === 'low') tableCandle.visible = false;

  /* ── 창발 햇살 기둥 (위·아래 두 겹 사면체 띠) — 창 → 러그/상자 앞으로 골고루 흐른다 ── */
  ctx.sunbeams = [];
  const defs = [
    { // 윗 띠: 창 상단 → 바닥 먼쪽
      g: beamQuadGeo(-3.13, 2.36, -0.42, 0.87, 1.58, 0.03, -0.53, 0.76),
      op: 0.30, seed: 1.7
    },
    { // 아랫 띠: 창 하단 → 바닥 가까운 쪽
      g: beamQuadGeo(-3.13, 1.12, -0.42, 0.87, -0.95, 0.03, -0.47, 0.82),
      op: 0.16, seed: 5.3
    }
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
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    mesh.name = 'WindowSunbeam';
    G.add(mesh);
    ctx.sunbeams.push(mesh);
  }

  /* ── 햇살 기둥 속을 떠도는 먼지 먼지 (Points) ── */
  {
    const DN = 46;
    const pos = new Float32Array(DN * 3);
    const data = [];
    for (let i = 0; i < DN; i++) {
      const y0 = 1.14 + rng() * 1.16;
      const z0 = -0.40 + rng() * 1.24;
      const s = 0.08 + rng() * 0.86;
      const tf = (y0 - 0.03) / 4.45;
      const base = [
        -3.12 + 9.1 * tf * s + (rng() - 0.5) * 0.06,
        y0 + (0.03 - y0) * s + (rng() - 0.5) * 0.05,
        z0 - 0.2 * tf * s + (rng() - 0.5) * 0.08
      ];
      data.push({ base, ph: rng() * 6.28, sp: 0.16 + rng() * 0.22, amp: 0.03 + rng() * 0.05, sc: 0.6 + rng() * 0.8 });
      pos[i * 3] = base[0]; pos[i * 3 + 1] = base[1]; pos[i * 3 + 2] = base[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: T.glow, color: 0xffe6b0, size: 0.052, sizeAttenuation: true, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
    mat.name = 'dustMotes';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 7; pts.name = 'SunbeamDustMotes';
    G.add(pts);
    ctx.dustFx = { geo, mat, data };
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   충돌체 · 경계
   ═══════════════════════════════════════════════════════════════════════════ */
const COLLIDERS = Object.freeze([
  Object.freeze({ label: 'hearth', x: -1.95, z: -2.42, r: 0.98 }),
  Object.freeze({ label: 'firewood', x: -0.08, z: -2.42, r: 0.62 }),
  Object.freeze({ label: 'chest', x: -0.15, z: -1.35, r: 0.68 }),
  Object.freeze({ label: 'bedside', x: 0.92, z: -2.36, r: 0.34 }),
  /* 2026-12-26 IMG_3634 — 침대 확장(2.52×1.36)에 맞춰 머리 쪽·발치 쪽 두 원으로 덮는다(각 r<1.2 · 기상 착지 wake 1.20,0.00 은 두 원 밖·상자 자동 클로즈업(1.45m) 밖) */
  Object.freeze({ label: 'bed', x: 2.325, z: -1.98, r: 1.06 }),
  Object.freeze({ label: 'bedFoot', x: 2.325, z: -0.62, r: 0.92 }),
  Object.freeze({ label: 'table', x: -1.85, z: 1.30, r: 0.86 }),
  Object.freeze({ label: 'stool1', x: -1.02, z: 1.12, r: 0.26 }),
  Object.freeze({ label: 'stool2', x: -2.55, z: 1.02, r: 0.26 }),
  Object.freeze({ label: 'stool3', x: -1.55, z: 2.02, r: 0.26 }),
  Object.freeze({ label: 'bench', x: -2.94, z: 0.22, r: 0.5 }),
  Object.freeze({ label: 'barrel', x: 2.84, z: 2.36, r: 0.38 }),
  Object.freeze({ label: 'kindling', x: -3.0, z: -1.62, r: 0.26 })
]);
const BOUNDS = Object.freeze({ minX: -3.02, maxX: 3.02, minZ: -2.52, maxZ: 2.52 });

/* ═══════════════════════════════════════════════════════════════════════════
   createDarkEngineCabinInterior(THREE, opts) — 메인 API
   ═══════════════════════════════════════════════════════════════════════════ */
export function createDarkEngineCabinInterior(a, b) {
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
  group.name = 'DarkEngineCabinInterior';
  const groups = {
    main: new THREE.Group(), north: new THREE.Group(), south: new THREE.Group(),
    east: new THREE.Group(), west: new THREE.Group(), ceiling: new THREE.Group()
  };
  groups.main.name = 'CabinMain';
  groups.ceiling.name = 'CabinCeiling';
  for (const k of Object.keys(groups)) group.add(groups[k]);
  const wallGroups = { north: groups.north, south: groups.south, east: groups.east, west: groups.west };
  const wallB = { north: createBatch(M), south: createBatch(M), east: createBatch(M), west: createBatch(M) };
  const ceilB = createBatch(M);
  const mainB = createBatch(M);

  const ctx = {
    THREE, opts, quality, reducedMotion, seed,
    rng: mulberry32((seed ^ hashSeed('cabin-interior')) >>> 0),
    registry, T, M, group, groups, wallGroups, mainB, wallB, ceilB,
    updaters: [], flameMats: [], chestGlints: [], sunbeams: []
  };

  /* ── 씬 조립 ── */
  buildArchitecture(ctx);
  buildHearth(ctx);
  buildChest(ctx);
  buildBed(ctx);
  buildTable(ctx);
  buildDecor(ctx);
  buildAtmosphere(ctx);

  /* ── 정적 배치 병합 플러시(재질별 1메시) ── */
  mainB.flush(groups.main, 'cabinMain');
  for (const k of Object.keys(wallB)) wallB[k].flush(wallGroups[k], 'wall-' + k);
  ceilB.flush(groups.ceiling, 'ceiling');

  /* ── 상태 · 업데이트 ── */
  let time = 0, chestOpen = 0, doorTarget = 0, doorCur = 0, disposed = false;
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
    if (ctx.chestBeamMat) ctx.chestBeamMat.uniforms.uTime.value = t;
    for (const s of ctx.sunbeams) s.material.uniforms.uTime.value = t;

    // 벽난로 화광 깜빡임 · 바닥 빛웅덩이
    const flick = Math.sin(t * 9.3) * 0.5 + Math.sin(t * 17.1) * 0.3 + Math.sin(t * 4.1 + 1.7) * 0.2;
    if (ctx.hearthLight) ctx.hearthLight.intensity = ctx.hearthBase * (1 + flick * 0.16);
    if (ctx.hearthGlowMat) ctx.hearthGlowMat.opacity = 0.4 + flick * 0.08;

    // 등롱 · 촛불
    if (ctx.lanternLight) ctx.lanternLight.intensity = ctx.lanternBase * (1 + Math.sin(t * 8.3 + 1.2) * 0.06 + Math.sin(t * 13.1) * 0.04);
    if (ctx.lanternSpriteMat) ctx.lanternSpriteMat.opacity = 0.52 + Math.sin(t * 6.7) * 0.07;
    if (ctx.tableCandleLight) ctx.tableCandleLight.intensity = ctx.tableCandleBase * (1 + Math.sin(t * 11.7 + 0.7) * 0.12 + Math.sin(t * 6.3) * 0.06);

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
        if (d.age >= d.life) { d.age = 0; d.sx = (fxRng() - 0.5) * 0.85; d.sz = -2.28 + (fxRng() - 0.5) * 0.3; }
        const k = d.age / d.life;
        arr[i * 3] = ef.hx + d.sx + Math.sin(t * 2.1 + d.ph) * d.sw * (0.4 + k);
        arr[i * 3 + 1] = 0.34 + d.vy * d.age * (0.7 + 0.3 * (1 - k));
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
        arr[i * 3 + 1] = 4.1 + d.rise * d.age;
        arr[i * 3 + 2] = -2.50 + d.dz + Math.cos(t * 0.8 + d.ph) * 0.06 * k;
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
      df.mat.opacity = 0.62 + 0.12 * Math.sin(t * 1.3);
    }

    // 상자 잔광 · 빛기둥 · 반짝임
    const pulse = 0.9 + 0.1 * Math.sin(t * 2.3);
    if (ctx.chestLight) ctx.chestLight.intensity = (0.55 + chestOpen * 1.9) * pulse;
    if (ctx.chestSeamMat) ctx.chestSeamMat.opacity = ((1 - chestOpen) * 0.42 + 0.12) * (0.85 + 0.15 * Math.sin(t * 2.7));
    if (ctx.chestBeamMat) ctx.chestBeamMat.uniforms.uOpacity.value = chestOpen * (0.56 + 0.06 * Math.sin(t * 3.1));
    if (ctx.chestGlowSpriteMat) ctx.chestGlowSpriteMat.opacity = 0.3 - chestOpen * 0.08 + 0.05 * Math.sin(t * 2.4);
    for (const s of ctx.chestGlints) {
      const u = s.userData;
      s.position.set(Math.cos(u.a + t * u.sp) * u.r, u.y0 + Math.sin(t * 0.6 + u.ph) * 0.1 + chestOpen * 0.25, 0.15 + Math.sin(u.a + t * u.sp) * u.r * 0.8);
      s.material.opacity = (0.22 + 0.24 * (0.5 + 0.5 * Math.sin(t * 1.9 + u.ph))) * (0.75 + chestOpen * 0.5);
    }

    // 촛불 스프라이트 업데이터
    for (const fn of ctx.updaters) fn(dt, t);
  }

  /** 유품 상자 뚜껑 열림 0..1 (0=닫힘, 1=활짝) — 즉시 반영 */
  function setChestOpen(p) {
    chestOpen = clamp(Number(p) || 0, 0, 1);
    if (ctx.chestLidPivot) ctx.chestLidPivot.rotation.x = -chestOpen * 1.84;
    if (ctx.chestInnerMat) ctx.chestInnerMat.opacity = chestOpen * 0.5;
    if (ctx.chestBeamMat) ctx.chestBeamMat.uniforms.uOpacity.value = chestOpen * 0.6;
    if (ctx.chestFloorGlowMat) ctx.chestFloorGlowMat.opacity = 0.2 + chestOpen * 0.16;
    if (ctx.chestLight) ctx.chestLight.intensity = 0.55 + chestOpen * 1.9;
    return chestOpen;
  }

  /** 카메라가 벽 바깥으로 나가면 가까운 통나무 벽을 숨겨 내부를 보여준다(컷어웨이) */
  function cullForCamera(p) {
    if (!p) return;
    groups.south.visible = !(p.z > ROOM.maxZ + 0.2);
    groups.north.visible = !(p.z < ROOM.minZ - 0.2);
    groups.east.visible = !(p.x > ROOM.maxX + 0.2);
    groups.west.visible = !(p.x < ROOM.minX - 0.2);
    // 방 밖(디오라마 조감)에서는 천장 서까래·가로보를 숨겨 내부가 가리지 않게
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
    setChestOpen,
    getChestOpen: () => chestOpen,
    setDoorOpen: (p) => { doorTarget = clamp(Number(p) || 0, 0, 1); return doorTarget; },
    getDoorOpen: () => doorCur,
    getDoorTarget: () => doorTarget,
    cullForCamera,
    getStats,
    dispose
  };
}

export default createDarkEngineCabinInterior;

