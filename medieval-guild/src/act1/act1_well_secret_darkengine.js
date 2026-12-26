/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — 「우물 지하 비밀 수로」 다크엔진 3D 모듈 (신규)
 *   act1_well_secret_darkengine.js (v1.0.0)
 *
 *   박지훈 님 확정 1막 지하 비밀 구조 (2026-12-26 19:20):
 *     [마을 광장 우물] ── 사다리 하강 ──┐
 *                                       ▼
 *                       [우물 지하 비밀 수로] (소규모 비밀공간 · 보물상자·쪽지!)
 *                                       ▲
 *     [여관 지하창고] ── 비밀 계단 ─────┘
 *                                       │
 *                                  (깊숙한 철문)
 *                                       ▼
 *                        [1막 지하 묘지] (act1_dungeons_darkengine.js · 보스 「묘지의 수호기사」)
 *
 *   · 소규모 비밀 공간(18m × 13m) — 젖은 돌벽 · 얕은 반사 수면(GLSL) · 우물 사다리+채광 구멍 ·
 *     여관 지하창고로 오르는 비밀 계단 · 낡은 보물상자 1 · 벽돌 위 낡은 쪽지 · 깊숙한 철문(지하 묘지 직통)
 *   · 100% 한글 · Math.random 0 (시드 mulberry32) · DOM 0 (Node 헤드리스 계약 테스트 가능)
 *   · 진행형 DataTexture PBR (알베도 + 노멀 + 거칠기) — wetStone · wetFloor · wood · iron · parchment
 *   · createWellSecretScene(THREE?, opts?) → { group, update(dt,t), setChestOpen, setNoteTaken, getStats, dispose, ... }
 *   · 좌표계: 1유닛=1m · +X 동 · −Z 북 · yaw 0 = +Z(남쪽) · 바닥 y=0 · 수면 y = ROOM.waterLevel(-0.13)
 * ========================================================================== */
import * as THREE_NS from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'act1_well_secret_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x0a11e7;

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 방 치수 · 닻 · 충돌 · 상호작용
   ═══════════════════════════════════════════════════════════════════════════ */
export const ROOM = Object.freeze({
  minX: -9.0, maxX: 9.0, minZ: -6.5, maxZ: 6.5, wallH: 4.4, vaultH: 5.2,
  waterLevel: -0.13,
  water: Object.freeze({ minX: -7.6, maxX: 7.6, minZ: -5.3, maxZ: 5.6 }),
  /* 우물 사다리 + 채광 구멍 — 북벽(z=-6.5) 안쪽 */
  shaft: Object.freeze({ x: 0, z: -6.05, r: 1.0, topY: 4.5 }),
  /* 여관 지하창고로 오르는 비밀 계단 — 서벽 남서 모서리, −X 방향으로 상승 */
  stair: Object.freeze({ x0: -5.6, x1: -8.6, z0: 2.35, z1: 4.85, steps: 8, rise: 0.27 }),
  /* 깊숙한 철문 — 동벽(x=9) 안쪽, 지하 묘지 직통 */
  ironDoor: Object.freeze({ x: 8.86, z: -2.4, w: 2.3, h: 3.0 }),
  chest: Object.freeze({ x: -6.25, z: -5.45 }),
  note: Object.freeze({ x: 3.6, z: 2.6 }),
  pillars: Object.freeze([
    Object.freeze({ x: -4.6, z: -1.2, r: 0.46 }),
    Object.freeze({ x: 4.6, z: -0.2, r: 0.46 }),
    Object.freeze({ x: -1.4, z: 3.4, r: 0.42 }),
    Object.freeze({ x: 5.4, z: 3.9, r: 0.42 })
  ])
});

/** 플레이어 보행 경계(벽 안쪽 여유 0.65m) */
export const BOUNDS = Object.freeze({ minX: -8.35, maxX: 8.35, minZ: -5.85, maxZ: 5.85 });

/** 스폰 · 상호작용 닻 */
export const ANCHORS = Object.freeze({
  /* 사다리 밑 — 우물에서 내려온 자리 (남쪽 +Z 를 바라봄) */
  spawnWell: Object.freeze({ x: 0.0, z: -3.7, yaw: 0 }),
  /* 비밀 계단 밑 — 여관 지하창고에서 내려온 자리 (동쪽 +X 를 바라봄) */
  spawnInn: Object.freeze({ x: -4.7, z: 3.6, yaw: Math.PI / 2 }),
  /* 깊숙한 철문 안쪽 — 지하 묘지에서 돌아온 자리 (서쪽 −X 를 바라봄) */
  spawnCrypt: Object.freeze({ x: 6.1, z: -2.4, yaw: -Math.PI / 2 }),
  default: Object.freeze({ x: 0.0, z: -3.7, yaw: 0 }),
  ladder: Object.freeze({ x: 0.0, z: -5.1, r: 1.95 }),
  innStairs: Object.freeze({ x: -4.7, z: 3.6, r: 1.95 }),
  ironDoor: Object.freeze({ x: 7.1, z: -2.4, r: 2.0 }),
  chest: Object.freeze({ x: -5.55, z: -4.45, r: 2.0 }),
  note: Object.freeze({ x: 3.6, z: 2.6, r: 1.8 })
});

/** 상호작용 목록 — 100% 한글 (act1_combat.js 가 그대로 읽는다) */
export const INTERACTABLES = Object.freeze([
  Object.freeze({ id: 'wellLadder', type: 'ladder', action: 'goWell', label: '우물 사다리', prompt: '우물 사다리로 올라가기 — 마을 광장 우물', x: ANCHORS.ladder.x, z: ANCHORS.ladder.z, r: ANCHORS.ladder.r }),
  Object.freeze({ id: 'innStairs', type: 'stairs', action: 'goInn', label: '비밀 계단', prompt: '비밀 계단으로 올라가기 — 여관 「잿빛 멧돼지」 지하창고', x: ANCHORS.innStairs.x, z: ANCHORS.innStairs.z, r: ANCHORS.innStairs.r }),
  Object.freeze({ id: 'ironDoor', type: 'door', action: 'goCrypt', label: '깊숙한 철문', prompt: '깊숙한 철문 열기 — 잊혀진 지하 묘지로', x: ANCHORS.ironDoor.x, z: ANCHORS.ironDoor.z, r: ANCHORS.ironDoor.r }),
  Object.freeze({ id: 'secretChest', type: 'chest', action: 'openChest', label: '낡은 보물상자', prompt: '낡은 보물상자 열기', x: ANCHORS.chest.x, z: ANCHORS.chest.z, r: ANCHORS.chest.r }),
  Object.freeze({ id: 'oldNote', type: 'note', action: 'readNote', label: '낡은 쪽지', prompt: '낡은 쪽지 읽기', x: ANCHORS.note.x, z: ANCHORS.note.z, r: ANCHORS.note.r })
]);

/** 충돌 — 보행 경계 + 원형 장애물(상자 · 쪽지 궤짝 · 기둥 · 계단 단) */
export const COLLISION = Object.freeze({
  bounds: BOUNDS,
  circles: Object.freeze([
    Object.freeze({ id: 'chest', label: '낡은 보물상자', x: ROOM.chest.x, z: ROOM.chest.z, r: 0.95 }),
    Object.freeze({ id: 'crateA', label: '썩은 궤짝', x: -3.3, z: -5.75, r: 0.72 }),
    Object.freeze({ id: 'noteCrate', label: '쪽지 놓인 궤짝', x: ROOM.note.x, z: ROOM.note.z, r: 0.58 }),
    Object.freeze({ id: 'barrelA', label: '물에 잠긴 통', x: 2.3, z: 5.5, r: 0.7 }),
    Object.freeze({ id: 'barrelB', label: '물에 잠긴 통', x: 3.5, z: 5.75, r: 0.58 }),
    Object.freeze({ id: 'columnA', label: '석주', x: ROOM.pillars[0].x, z: ROOM.pillars[0].z, r: ROOM.pillars[0].r }),
    Object.freeze({ id: 'columnB', label: '석주', x: ROOM.pillars[1].x, z: ROOM.pillars[1].z, r: ROOM.pillars[1].r }),
    Object.freeze({ id: 'columnC', label: '석주', x: ROOM.pillars[2].x, z: ROOM.pillars[2].z, r: ROOM.pillars[2].r }),
    Object.freeze({ id: 'columnD', label: '석주', x: ROOM.pillars[3].x, z: ROOM.pillars[3].z, r: ROOM.pillars[3].r })
  ]),
  /* 비밀 계단 발치(서벽 쪽)는 올라가지 못하게 막는다 — 막 두께 0.36m */
  stairBarrier: Object.freeze({ x: -5.55, z0: 2.3, z1: 4.9 }),
  isBlocked(x, z, r = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return 'invalid';
    if (x < BOUNDS.minX + r || x > BOUNDS.maxX - r || z < BOUNDS.minZ + r || z > BOUNDS.maxZ - r) return 'bounds';
    if (x < COLLISION.stairBarrier.x + r && z > COLLISION.stairBarrier.z0 && z < COLLISION.stairBarrier.z1) return 'stairs';
    for (let i = 0; i < COLLISION.circles.length; i++) {
      const c = COLLISION.circles[i];
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < (c.r + r) * (c.r + r)) return c.id;
    }
    return null;
  }
});

/** 바닥 높이 — 비밀 수로는 평평한 판석 바닥(0). 물은 얕게 발목을 적신다(시각 -0.13m). */
export function getHeight(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  return 0;
}

/* ═══════════════════════════════════════════════════════════════════════════
   수학 · 시드 PRNG · 주기 노이즈 (다른 다크엔진 모듈과 동일 규약)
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
function ihash2(x, y, seed) {
  let h = Math.imul((x | 0) + 0x9e3779b9, 374761393) ^ Math.imul((y | 0) + 0x85ebca6b, 668265263) ^ Math.imul((seed | 0) + 0x27d4eb2f, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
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
  for (let i = 0; i < oct; i++) { s += amp * pn(u, v, Math.max(1, px << i), Math.max(1, py << i), seed + i * 101); tot += amp; amp *= 0.5; }
  return s / tot;
}
function c8(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }

/* ═══════════════════════════════════════════════════════════════════════════
   진행형 PBR 텍스처 (알베도 + 노멀 + 거칠기) — DOM 0 · DataTexture
   ═══════════════════════════════════════════════════════════════════════════ */
function createPBRFactory(registry, NS) {
  function register(tex) { registry.push(tex); return tex; }
  function mkDataTex(data, w, h, srgb) {
    const t = new NS.DataTexture(data, w, h, NS.RGBAFormat);
    t.wrapS = t.wrapT = NS.RepeatWrapping;
    t.magFilter = NS.LinearFilter;
    t.minFilter = NS.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = NS.SRGBColorSpace;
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
    const strength = opts.strength === undefined ? 2.4 : opts.strength;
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
  function createAlphaTex(w, h, fn) {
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
    const t = new NS.DataTexture(data, w, h, NS.RGBAFormat);
    t.wrapS = t.wrapT = NS.ClampToEdgeWrapping;
    t.magFilter = NS.LinearFilter;
    t.minFilter = NS.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return register(t);
  }
  return { register, createPBR, createAlphaTex };
}

function buildTextures(f) {
  const T = {};

  /* 젖은 석벽 — 어두운 청회색 강돌 블록 + 이끼 끼고 물기 밴 결(거칠기 낮음 = 번들거림) */
  T.wetWall = f.createPBR(128, (u, v) => {
    const row = Math.floor(v * 7);
    const off = (row % 2) * 0.5;
    const bu = (u * 5 + off) % 1, bv = (v * 7) % 1;
    const mortar = Math.min(Math.min(bu, 1 - bu) * 16, Math.min(bv, 1 - bv) * 22);
    const edge = smoothstep01(mortar / 2.2);
    const grain = pfbm(u, v, 12, 12, 711, 3);
    const blot = pfbm(u, v, 4, 4, 733, 3);
    const moss = smoothstep01((pfbm(u, v, 5, 5, 757, 3) - 0.58) * 6) * (0.55 + 0.45 * smoothstep01(v * 1.4));
    const base = 0.62 + 0.38 * grain + (blot - 0.5) * 0.34;
    let r = 48 * base + 8 * blot, g = 60 * base + 10 * blot, b = 64 * base + 12 * blot;
    r = lerp(r, 46, moss * 0.75); g = lerp(g, 72, moss * 0.75); b = lerp(b, 44, moss * 0.75);
    r *= 0.5 + 0.5 * edge; g *= 0.5 + 0.5 * edge; b *= 0.5 + 0.5 * edge;
    const wet = 0.42 + 0.34 * (1 - grain) - moss * 0.12;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.2 + edge * (0.55 * grain + 0.2) - moss * 0.08, rough: clamp(wet, 0.22, 0.9) };
  }, { strength: 2.8 });

  /* 젖은 판석 바닥 — 큰 판석 + 물 웅덩이(아주 매끈) */
  T.wetFloor = f.createPBR(128, (u, v) => {
    const cx = Math.floor(u * 5), cy = Math.floor(v * 5);
    const fx = u * 5 - cx, fy = v * 5 - cy;
    const jx = (ihash2(cx, cy, 811) - 0.5) * 0.18, jy = (ihash2(cx, cy, 823) - 0.5) * 0.18;
    const cu = clamp(fx + jx, 0, 1), cv = clamp(fy + jy, 0, 1);
    const seam = Math.min(Math.min(cu, 1 - cu), Math.min(cv, 1 - cv));
    const edge = smoothstep01(seam * 11);
    const grain = pfbm(u, v, 10, 10, 839, 3);
    const puddle = smoothstep01((pfbm(u, v, 3, 3, 853, 2) - 0.52) * 5.5);
    const tone = 0.7 + 0.3 * ihash2(cx, cy, 863);
    const base = (0.66 + 0.34 * grain) * tone;
    let r = 44 * base, g = 52 * base, b = 56 * base;
    r = lerp(r, 24, puddle * 0.5); g = lerp(g, 30, puddle * 0.5); b = lerp(b, 34, puddle * 0.5);
    const dark = 0.45 + 0.55 * edge;
    return { r: c8(r * dark), g: c8(g * dark), b: c8(b * dark), h: 0.35 + 0.5 * grain * edge, rough: clamp(0.78 - puddle * 0.66 - 0.1 * (1 - edge), 0.08, 0.95) };
  }, { strength: 2.2 });

  /* 축축한 고목 — 침수된 목재(짙은 갈색, 물기 밴 어두운 결) */
  T.wetWood = f.createPBR(64, (u, v) => {
    const warp = pfbm(u, v, 2, 3, 907, 2) - 0.5;
    const band = pfbm(u + warp * 0.1, v, 3, 12, 911, 3);
    const t = clamp(0.5 + (band - 0.5) * 1.8 + (pfbm(u, v, 2, 3, 919, 2) - 0.5) * 0.7, 0, 1);
    const r = lerp(44, 94, t), g = lerp(31, 68, t), b = lerp(22, 46, t);
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.22 + 0.6 * band, rough: 0.42 + 0.34 * (1 - t) };
  }, { strength: 2.0 });

  /* 녹슨 검은 철 — 깊숙한 철문 · 상자 철띠 · 사다리 못 */
  T.iron = f.createPBR(64, (u, v) => {
    const rust = smoothstep01((pfbm(u, v, 6, 6, 941, 3) - 0.52) * 5.5);
    const n = pfbm(u, v, 14, 14, 947, 2);
    const base = 0.72 + 0.28 * n;
    let r = 70 * base, g = 76 * base, b = 86 * base;
    r = lerp(r, 118, rust * 0.8); g = lerp(g, 68, rust * 0.8); b = lerp(b, 38, rust * 0.8);
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.4 + 0.35 * n + rust * 0.16, rough: clamp(0.42 + rust * 0.5, 0.2, 0.95) };
  }, { strength: 2.0 });

  /* 낡은 쪽지 — 누렇게 바랜 종이 + 얼룩 + 접힌 자국 */
  T.parchment = f.createPBR(64, (u, v) => {
    const stain = pfbm(u, v, 4, 4, 971, 3);
    const fold = Math.abs(Math.sin(v * Math.PI * 2)) * 0.06;
    const edge = smoothstep01(Math.min(Math.min(u, 1 - u), Math.min(v, 1 - v)) * 10);
    const t = 0.78 + 0.22 * stain - fold;
    const r = lerp(84, 206, t) * (0.72 + 0.28 * edge), g = lerp(70, 186, t) * (0.72 + 0.28 * edge), b = lerp(46, 140, t) * (0.72 + 0.28 * edge);
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.5 + fold * 2, rough: 0.9 };
  }, { strength: 0.6 });

  /* 알파 글로우 — 랜턴 광휘 · 채광 기둥 · 물 반사광 (방사형 그라디언트) */
  T.glow = f.createAlphaTex(64, 64, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const a = Math.pow(clamp(1 - d, 0, 1), 2.2);
    return [255, 255, 255, Math.round(a * 255)];
  });
  /* 물가 물방울 · 먼지 입자용 소형 글로우 */
  T.mote = f.createAlphaTex(32, 32, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const a = Math.pow(clamp(1 - d, 0, 1), 1.6);
    return [255, 255, 255, Math.round(a * 255)];
  });
  return T;
}

/* ═══════════════════════════════════════════════════════════════════════════
   물 셰이더 — 얕은 반사 수면 (이동하는 잔물결 + 채광 구멍 반사 + 등롱 반사)
   ═══════════════════════════════════════════════════════════════════════════ */
function makeWaterMaterial(NS) {
  return new NS.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new NS.Color(0x0a2028) },
      uShallow: { value: new NS.Color(0x2a5a66) },
      uGlint: { value: new NS.Color(0xc4ecf6) },
      uWarm: { value: new NS.Color(0xffb45a) },
      uShaft: { value: new NS.Vector2(ROOM.shaft.x, -5.0) },
      uLampA: { value: new NS.Vector2(-5.4, 1.0) },
      uLampB: { value: new NS.Vector2(3.6, 1.6) },
      uLampC: { value: new NS.Vector2(7.0, -2.4) }
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep, uShallow, uGlint, uWarm;
      uniform vec2 uShaft, uLampA, uLampB, uLampC;
      varying vec3 vWorld;
      float ring(vec2 p, vec2 c, float r) {
        float d = length(p - c);
        return exp(-pow((d - r) * 2.4, 2.0));
      }
      void main() {
        vec2 p = vWorld.xz;
        float t = uTime;
        /* 잔물결 — 두 겹 사인 + 느린 교차 */
        float w1 = sin(p.x * 1.7 + t * 0.8 + sin(p.y * 1.1 + t * 0.37) * 1.7);
        float w2 = sin(p.y * 2.3 - t * 0.55 + sin(p.x * 0.8 - t * 0.31) * 1.4);
        float w3 = sin((p.x + p.y) * 3.4 + t * 1.15);
        float caustic = pow(0.5 + 0.5 * sin((p.x - p.y) * 2.6 + w1 * 1.6 + t * 0.7), 7.0);
        float spark = pow(0.5 + 0.5 * w3, 18.0) * (0.5 + 0.5 * w1);
        vec3 col = mix(uDeep, uShallow, clamp(0.42 + 0.2 * (w1 + w2) * 0.5 + 0.22 * caustic, 0.0, 1.0));
        /* 채광 구멍(우물 사다리) 반사 — 밝은 청백색 세로 잔물빛 */
        float ds = length(p - uShaft);
        float shaft = exp(-ds * 0.44) * (0.62 + 0.16 * w1);
        col += uGlint * shaft * 0.85;
        /* 등롱 반사 — 따뜻한 금빛 물결 3곳 */
        col += uWarm * ring(p, uLampA, 1.15) * 0.34;
        col += uWarm * ring(p, uLampB, 1.0) * 0.26;
        col += vec3(0.45, 0.62, 0.9) * ring(p, uLampC, 1.35) * 0.42;
        /* 잔물결 스파클 */
        col += uGlint * spark * 0.35 * (0.35 + shaft + ring(p, uLampA, 1.15) * 0.6);
        float alpha = 0.9 - 0.12 * caustic;
        gl_FragColor = vec4(col, alpha);
      }`
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   createWellSecretScene — 메인 API
     a: THREE 네임스페이스(선택 · 없으면 모듈 내부 THREE_NS) / b: opts
   ═══════════════════════════════════════════════════════════════════════════ */
export function createWellSecretScene(a, b) {
  let NS = THREE_NS, opts = {};
  if (a && typeof a === 'object' && a.Scene && a.Mesh && a.Vector3) { NS = a; opts = b || {}; }
  else if (a && typeof a === 'object') opts = a;
  const seed = (opts.seed === undefined ? DEFAULT_SEED : opts.seed) >>> 0;
  const quality = opts.quality === 'low' ? 'low' : 'high';
  const reducedMotion = opts.reducedMotion === true;

  const registry = { tex: [], mats: [], geos: [] };
  const factory = createPBRFactory(registry.tex, NS);
  const T = buildTextures(factory);

  const M = {};
  function std(name, params) {
    const m = new NS.MeshStandardMaterial(params);
    m.name = name;
    registry.mats.push(m);
    M[name] = m;
    return m;
  }
  std('wall', { map: T.wetWall.map, normalMap: T.wetWall.normalMap, roughnessMap: T.wetWall.roughnessMap, roughness: 1.0, metalness: 0.06, color: 0xd6e2e6 });
  std('floor', { map: T.wetFloor.map, normalMap: T.wetFloor.normalMap, roughnessMap: T.wetFloor.roughnessMap, roughness: 1.0, metalness: 0.08, color: 0xd0e0e4 });
  std('wood', { map: T.wetWood.map, normalMap: T.wetWood.normalMap, roughnessMap: T.wetWood.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xb9a48c });
  std('iron', { map: T.iron.map, normalMap: T.iron.normalMap, roughnessMap: T.iron.roughnessMap, roughness: 1.0, metalness: 0.82, color: 0x9aa6b4 });
  std('ironDark', { color: 0x2b3138, roughness: 0.55, metalness: 0.85 });
  std('parchment', { map: T.parchment.map, normalMap: T.parchment.normalMap, roughness: 0.92, metalness: 0.0, color: 0xffffff, side: NS.DoubleSide });
  std('stoneDark', { color: 0x2f3a3e, roughness: 0.72, metalness: 0.05 });
  std('moss', { color: 0x2f4a33, roughness: 0.9, metalness: 0.0 });
  std('gold', { color: 0xd9b063, roughness: 0.32, metalness: 0.9, emissive: 0x5a3c10, emissiveIntensity: 0.5 });
  std('rune', { color: 0x7fb4e8, roughness: 0.4, metalness: 0.3, emissive: 0x2c5c9c, emissiveIntensity: 0.9 });

  const group = new NS.Group();
  group.name = 'WellSecretWaterway';
  const flickers = [];
  /* 냉기 가득한 지하 물기 분위기 — 가는 청회색 하늘빛 + 깊은 물빛 환경광 */
  {
    const hemi = new NS.HemisphereLight(0x8fb6c8, 0x0a1418, 0.75);
    hemi.name = 'WellHemiLight';
    group.add(hemi);
    const amb = new NS.AmbientLight(0x26424c, 0.6);
    amb.name = 'WellAmbient';
    group.add(amb);
  }
  const gWalls = new NS.Group(); gWalls.name = 'Walls';
  const gFloor = new NS.Group(); gFloor.name = 'Floor';
  const gWater = new NS.Group(); gWater.name = 'Water';
  const gProps = new NS.Group(); gProps.name = 'Props';
  const gFx = new NS.Group(); gFx.name = 'Fx';
  group.add(gWalls, gFloor, gWater, gProps, gFx);

  function geo(g) { registry.geos.push(g); return g; }
  function addBox(parent, w, h, d, mat, x, y, z, ry, rx) {
    const m = new NS.Mesh(geo(new NS.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    if (rx) m.rotation.x = rx;
    m.castShadow = false; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function addCyl(parent, rt, rb, h, seg, mat, x, y, z, rx, rz) {
    const m = new NS.Mesh(geo(new NS.CylinderGeometry(rt, rb, h, seg)), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (rz) m.rotation.z = rz;
    parent.add(m);
    return m;
  }
  function addGlow(parent, x, y, z, size, color, opacity) {
    const mat = new NS.SpriteMaterial({ map: T.glow, color, transparent: true, opacity, depthWrite: false, blending: NS.AdditiveBlending, fog: false });
    registry.mats.push(mat);
    const sp = new NS.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(size, size, 1);
    parent.add(sp);
    return sp;
  }

  const W = ROOM.maxX - ROOM.minX, D = ROOM.maxZ - ROOM.minZ;
  const cx = (ROOM.minX + ROOM.maxX) / 2, cz = (ROOM.minZ + ROOM.maxZ) / 2;

  /* ── 바닥 — 젖은 판석 ── */
  {
    const g = geo(new NS.PlaneGeometry(W, D, 1, 1));
    const floor = new NS.Mesh(g, M.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    floor.receiveShadow = true;
    floor.name = 'WetFlagstoneFloor';
    gFloor.add(floor);
  }

  /* ── 벽 4면(안쪽 면이 보이도록 두께 있는 상자) + 바닥 물막이 턱 + 아치 리브 — 카메라 컷어웨이용 벽별 그룹 ── */
  const wallT = 0.7;
  const gWN = new NS.Group(); gWN.name = 'WallNorth';
  const gWS = new NS.Group(); gWS.name = 'WallSouth';
  const gWW = new NS.Group(); gWW.name = 'WallWest';
  const gWE = new NS.Group(); gWE.name = 'WallEast';
  const gCeil = new NS.Group(); gCeil.name = 'Ceiling';
  gWalls.add(gWN, gWS, gWW, gWE, gCeil);
  addBox(gWN, W + wallT * 2, ROOM.wallH, wallT, M.wall, cx, ROOM.wallH / 2, ROOM.minZ - wallT / 2);   // 북벽
  addBox(gWS, W + wallT * 2, ROOM.wallH, wallT, M.wall, cx, ROOM.wallH / 2, ROOM.maxZ + wallT / 2);   // 남벽
  addBox(gWW, wallT, ROOM.wallH, D, M.wall, ROOM.minX - wallT / 2, ROOM.wallH / 2, cz);               // 서벽
  addBox(gWE, wallT, ROOM.wallH, D, M.wall, ROOM.maxX + wallT / 2, ROOM.wallH / 2, cz);               // 동벽
  /* 바닥 물막이 턱(걸레받이) */
  addBox(gWN, W, 0.34, 0.22, M.stoneDark, cx, 0.17, ROOM.minZ + 0.11);
  addBox(gWS, W, 0.34, 0.22, M.stoneDark, cx, 0.17, ROOM.maxZ - 0.11);
  addBox(gWW, 0.22, 0.34, D, M.stoneDark, ROOM.minX + 0.11, 0.17, cz);
  addBox(gWE, 0.22, 0.34, D, M.stoneDark, ROOM.maxX - 0.11, 0.17, cz);

  /* 천장 — 낮은 반원 볼트 느낌: 어두운 판 + 가로 아치 리브 5개 */
  addBox(gCeil, W + wallT * 2, 0.3, D + wallT * 2, M.stoneDark, cx, ROOM.wallH + 0.55, cz);
  for (let i = 0; i < 5; i++) {
    const rx = -7.0 + i * 3.5;
    for (let s = 0; s < 2; s++) {
      const sgn = s === 0 ? -1 : 1;
      const rib = addBox(gCeil, 0.34, 0.5, D * 0.52, M.stoneDark, rx, ROOM.wallH + 0.18, cz + sgn * D * 0.245, 0, 0);
      rib.rotation.x = sgn * -0.42;
      rib.position.y = ROOM.wallH + 0.08;
      rib.position.z = cz + sgn * (D * 0.25);
    }
  }
  /* 기둥 4개 — 천장까지 */
  for (const p of ROOM.pillars) {
    addCyl(gWalls, p.r * 0.92, p.r, ROOM.wallH + 0.3, 10, M.wall, p.x, (ROOM.wallH + 0.3) / 2, p.z);
    addBox(gWalls, p.r * 2.5, 0.24, p.r * 2.5, M.stoneDark, p.x, 0.12, p.z);
    addBox(gWalls, p.r * 2.6, 0.26, p.r * 2.6, M.stoneDark, p.x, ROOM.wallH + 0.02, p.z);
  }

  /* 카메라 컷어웨이 — 카메라가 벽 밖/천장 위에 있으면 그 벽·천장을 숨기고 방 안이 그대로 보이게 */
  function cullForCamera(cam) {
    if (!cam) return;
    const p = (cam.isVector3 || (typeof cam.x === 'number' && typeof cam.z === 'number')) ? cam : cam.position;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const py = Number.isFinite(p.y) ? p.y : 1.5;
    gWN.visible = !(p.z < ROOM.minZ - 0.2);
    gWS.visible = !(p.z > ROOM.maxZ + 0.2);
    gWW.visible = !(p.x < ROOM.minX - 0.2);
    gWE.visible = !(p.x > ROOM.maxX + 0.2);
    const insideXZ = p.x >= ROOM.minX - 0.2 && p.x <= ROOM.maxX + 0.2 && p.z >= ROOM.minZ - 0.2 && p.z <= ROOM.maxZ + 0.2;
    gCeil.visible = insideXZ && py < ROOM.wallH + 0.35;
  }

  /* ── 얕은 반사 수면 ── */
  const waterMat = makeWaterMaterial(NS);
  registry.mats.push(waterMat);
  {
    const wg = ROOM.water;
    const wmesh = new NS.Mesh(geo(new NS.PlaneGeometry(wg.maxX - wg.minX, wg.maxZ - wg.minZ, 1, 1)), waterMat);
    wmesh.rotation.x = -Math.PI / 2;
    wmesh.position.set((wg.minX + wg.maxX) / 2, ROOM.waterLevel, (wg.minZ + wg.maxZ) / 2);
    wmesh.renderOrder = 1;
    wmesh.name = 'ShallowReflectiveWater';
    gWater.add(wmesh);
  }

  /* ── 우물 사다리 + 채광 구멍(개구부) — 북벽 중앙 ── */
  const shaft = ROOM.shaft;
  {
    /* 벽에 난 아치형 구멍 프레임(석재) */
    addBox(gProps, 2.5, 0.36, 0.5, M.stoneDark, shaft.x, 3.55, ROOM.minZ + 0.16);
    addBox(gProps, 0.36, 4.0, 0.5, M.stoneDark, shaft.x - 1.07, 2.0, ROOM.minZ + 0.16);
    addBox(gProps, 0.36, 4.0, 0.5, M.stoneDark, shaft.x + 1.07, 2.0, ROOM.minZ + 0.16);
    /* 수직 굴 찰흙통(개방 원통) — 위쪽 우물로 이어지는 석회 통로 */
    const tube = new NS.Mesh(geo(new NS.CylinderGeometry(shaft.r, shaft.r * 1.06, 4.6, 16, 1, true)), M.wall.clone());
    tube.material.side = NS.BackSide;
    tube.material.color.setHex(0x8fa6ac);
    registry.mats.push(tube.material);
    tube.position.set(shaft.x, 2.3 + 1.4, shaft.z + 0.1);
    tube.name = 'WellShaftTube';
    gProps.add(tube);
    /* 사다리 — 좌우 레일 + 발판 11개 */
    const lz = ROOM.minZ + 0.34;
    addBox(gProps, 0.09, 4.7, 0.09, M.wood, shaft.x - 0.36, 2.35, lz);
    addBox(gProps, 0.09, 4.7, 0.09, M.wood, shaft.x + 0.36, 2.35, lz);
    for (let i = 0; i < 11; i++) {
      const ry = 0.42 + i * 0.4;
      addBox(gProps, 0.78, 0.075, 0.075, M.wood, shaft.x, ry, lz);
    }
    /* 사다리 못(철) */
    for (const sx of [-0.36, 0.36]) for (let i = 0; i < 3; i++) addBox(gProps, 0.05, 0.05, 0.11, M.ironDark, shaft.x + sx, 1.0 + i * 1.5, lz - 0.02);
    /* 개구부에서 쏟아지는 달빛 기둥(가산 빛기둥) */
    const beamMat = new NS.MeshBasicMaterial({ color: 0xcdeaf6, transparent: true, opacity: 0.16, blending: NS.AdditiveBlending, depthWrite: false, side: NS.DoubleSide, fog: false });
    registry.mats.push(beamMat);
    const beam = new NS.Mesh(geo(new NS.CylinderGeometry(0.55, 1.35, 4.4, 14, 1, true)), beamMat);
    beam.position.set(shaft.x, 2.1, shaft.z + 0.55);
    beam.name = 'ShaftMoonBeam';
    gFx.add(beam);
    /* 개구부 상단 광원 + 반사 글로우 */
    const shaftLight = new NS.PointLight(0xa9d9f0, 22, 15, 1.7);
    shaftLight.position.set(shaft.x, 3.9, shaft.z + 0.55);
    gFx.add(shaftLight);
    addGlow(gFx, shaft.x, 4.1, shaft.z + 0.35, 3.0, 0xc7ebff, 0.5);
    addGlow(gFx, shaft.x, 0.25, shaft.z + 1.5, 2.6, 0x9fd2e6, 0.22);
    /* 밝은 물빛 얼룩 — 바닥 수면 반영(평면 광휘) */
    const patchMat = new NS.MeshBasicMaterial({ map: T.glow, color: 0x9fd4ea, transparent: true, opacity: 0.26, blending: NS.AdditiveBlending, depthWrite: false, fog: false });
    registry.mats.push(patchMat);
    const patch = new NS.Mesh(geo(new NS.PlaneGeometry(3.2, 3.2)), patchMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(shaft.x, ROOM.waterLevel + 0.02, shaft.z + 1.35);
    gFx.add(patch);
  }

  /* ── 여관 지하창고로 오르는 비밀 계단 — 서벽 남서 모서리 ── */
  {
    const s = ROOM.stair;
    const len = s.z1 - s.z0, steps = s.steps, run = (s.x0 - s.x1) / steps;
    /* 계단 방 자체는 서벽을 밀어낸 반원 아치 안 — 계단 단 8개 */
    for (let i = 0; i < steps; i++) {
      const h = s.rise * (i + 1);
      addBox(gProps, run + 0.02, h, len, M.wall, s.x0 - run * (i + 0.5), h / 2, (s.z0 + s.z1) / 2);
      addBox(gProps, run + 0.04, 0.06, len + 0.04, M.stoneDark, s.x0 - run * (i + 0.5), h + 0.02, (s.z0 + s.z1) / 2);
    }
    /* 계단 상단 참나무 문(여관 지하창고) + 문틈 빛 */
    const topY = s.rise * steps;
    addBox(gProps, 0.24, 2.15, 1.5, M.wood, ROOM.minX + 0.1, topY + 1.1, (s.z0 + s.z1) / 2);
    addBox(gProps, 0.3, 2.3, 0.18, M.wood, ROOM.minX + 0.1, topY + 1.15, (s.z0 + s.z1) / 2 - 0.82);
    addBox(gProps, 0.3, 2.3, 0.18, M.wood, ROOM.minX + 0.1, topY + 1.15, (s.z0 + s.z1) / 2 + 0.82);
    addBox(gProps, 0.28, 0.18, 1.84, M.wood, ROOM.minX + 0.1, topY + 2.28, (s.z0 + s.z1) / 2);
    const seamMat = new NS.MeshBasicMaterial({ color: 0xffc478, transparent: true, opacity: 0.85, blending: NS.AdditiveBlending, depthWrite: false, fog: false });
    registry.mats.push(seamMat);
    addBox(gProps, 0.05, 2.0, 0.06, seamMat, ROOM.minX + 0.24, topY + 1.12, (s.z0 + s.z1) / 2 + 0.58);
    addBox(gProps, 0.05, 0.06, 1.5, seamMat, ROOM.minX + 0.24, topY + 2.12, (s.z0 + s.z1) / 2);
    /* 계단 옆 난간(나무) */
    addBox(gProps, 0.08, 0.08, len, M.wood, s.x0 - 0.1, 1.2, (s.z0 + s.z1) / 2).rotation.x = 0.44;
    for (let i = 0; i < 4; i++) addBox(gProps, 0.08, 0.95, 0.08, M.wood, s.x0 - 0.2 - i * 0.8, 0.6 + i * 0.22 + 0.38, s.z1 + 0.02);
    /* 계단 위 랜턴 */
    const lamp = addGlow(gFx, ROOM.minX + 0.6, topY + 2.05, (s.z0 + s.z1) / 2, 1.5, 0xffb765, 0.75);
    const ll = new NS.PointLight(0xffb066, 11, 11, 1.8);
    ll.position.set(ROOM.minX + 0.9, topY + 1.95, (s.z0 + s.z1) / 2);
    gFx.add(ll);
    flickers.push({ light: ll, base: 11, speed: 6.4, phase: 1.3, sprite: lamp, baseOp: 0.75 });
  }

  /* ── 깊숙한 철문 — 동벽, 지하 묘지 직통 ── */
  let doorGlow = null;
  {
    const d = ROOM.ironDoor;
    /* 석조 아치 프레임 */
    addBox(gProps, 0.5, 0.44, d.w + 0.75, M.stoneDark, d.x - 0.28, d.h + 0.3, d.z);
    addBox(gProps, 0.5, d.h + 0.2, 0.42, M.stoneDark, d.x - 0.28, d.h / 2 + 0.1, d.z - d.w / 2 - 0.2);
    addBox(gProps, 0.5, d.h + 0.2, 0.42, M.stoneDark, d.x - 0.28, d.h / 2 + 0.1, d.z + d.w / 2 + 0.2);
    /* 철문 두 짝 — 두껍고 무거운 철판 + 리벳 + 고리 손잡이 */
    for (const sgn of [-1, 1]) {
      const px = d.x - 0.26;
      const pz = d.z + sgn * d.w * 0.25;
      addBox(gProps, 0.2, d.h - 0.1, d.w * 0.48, M.iron, px, (d.h - 0.1) / 2 + 0.04, pz);
      /* 가로 철띠 3줄 */
      for (let k = 0; k < 3; k++) addBox(gProps, 0.26, 0.14, d.w * 0.48, M.ironDark, px, 0.55 + k * 0.95, pz);
      /* 리벳 8개 — 철판 좌우 가장자리 */
      for (let k = 0; k < 4; k++) {
        for (const off of [-0.36, 0.36]) addCyl(gProps, 0.045, 0.045, 0.08, 6, M.ironDark, px - 0.12, 0.3 + k * 0.78, pz + off, 0, Math.PI / 2);
      }
      /* 고리 손잡이 */
      const ring = new NS.Mesh(geo(new NS.TorusGeometry(0.17, 0.035, 6, 14)), M.ironDark);
      ring.position.set(px - 0.16, 1.45, pz + sgn * 0.22);
      ring.rotation.y = Math.PI / 2;
      gProps.add(ring);
    }
    /* 문틈 푸른 빛 — 지하 묘지의 냉기 */
    const seamMat2 = new NS.MeshBasicMaterial({ color: 0x6ea8ff, transparent: true, opacity: 0.55, blending: NS.AdditiveBlending, depthWrite: false, fog: false });
    registry.mats.push(seamMat2);
    doorGlow = addBox(gProps, 0.06, d.h - 0.5, 0.06, seamMat2, d.x - 0.34, d.h / 2 + 0.06, d.z);
    const dl = new NS.PointLight(0x6ea8ff, 8.5, 12, 1.9);
    dl.position.set(d.x - 0.9, 1.9, d.z);
    gFx.add(dl);
    flickers.push({ light: dl, base: 8.5, speed: 2.3, phase: 0.4, sprite: null, baseOp: 0.55, door: true });
    addGlow(gFx, d.x - 0.4, 1.5, d.z, 2.2, 0x7fb6ff, 0.3);
  }

  /* ── 낡은 보물상자 (1개) — 북서 모서리 ── */
  const chest = { group: new NS.Group(), lid: null, open: 0, opened: false, glow: null, light: null };
  {
    const c = ROOM.chest;
    chest.group.name = 'OldTreasureChest';
    chest.group.position.set(c.x, 0, c.z);
    chest.group.rotation.y = 0.42;
    /* 몸통 */
    addBox(chest.group, 1.0, 0.5, 0.64, M.wood, 0, 0.25, 0);
    for (const sx of [-0.34, 0.34]) addBox(chest.group, 0.1, 0.54, 0.68, M.iron, sx, 0.26, 0);
    addBox(chest.group, 1.04, 0.1, 0.68, M.iron, 0, 0.48, 0);
    /* 잠금판 */
    addBox(chest.group, 0.2, 0.2, 0.06, M.gold, 0, 0.36, 0.34);
    /* 뚜껑(뒤쪽 경첩 기준 회전) */
    const lid = new NS.Group();
    lid.position.set(0, 0.52, -0.32);
    const lidBody = addBox(lid, 1.0, 0.24, 0.64, M.wood, 0, 0.12, 0.32);
    void lidBody;
    for (const sx of [-0.34, 0.34]) addBox(lid, 0.1, 0.28, 0.68, M.iron, sx, 0.13, 0.32);
    addBox(lid, 1.04, 0.08, 0.06, M.iron, 0, 0.2, 0.64);
    chest.group.add(lid);
    chest.lid = lid;
    gProps.add(chest.group);
    chest.glow = addGlow(gFx, c.x, 0.95, c.z, 1.7, 0xffd27a, 0.4);
    const cl = new NS.PointLight(0xffc86a, 5.4, 8.0, 1.9);
    cl.position.set(c.x + 0.35, 1.05, c.z + 0.35);
    gFx.add(cl);
    chest.light = cl;
    flickers.push({ light: cl, base: 5.4, speed: 3.1, phase: 2.2, sprite: chest.glow, baseOp: 0.4 });
  }

  /* ── 낡은 쪽지 — 물에 잠긴 궤짝 위, 남동쪽 ── */
  const note = { mesh: null, taken: false };
  {
    const n = ROOM.note;
    /* 궤짝 */
    addBox(gProps, 0.95, 0.86, 0.95, M.wood, n.x, 0.43, n.z, 0.2);
    addBox(gProps, 1.0, 0.09, 1.0, M.ironDark, n.x, 0.86, n.z, 0.2);
    addBox(gProps, 0.96, 0.12, 0.1, M.ironDark, n.x + 0.1, 0.5, n.z + 0.42, 0.2);
    /* 쪽지(평면) */
    const pm = new NS.Mesh(geo(new NS.PlaneGeometry(0.5, 0.66)), M.parchment);
    pm.rotation.x = -Math.PI / 2 + 0.1;
    pm.rotation.z = 0.28;
    pm.position.set(n.x - 0.02, 0.925, n.z + 0.02);
    pm.name = 'OldNoteParchment';
    note.mesh = pm;
    gProps.add(pm);
    note.glow = addGlow(gFx, n.x, 1.12, n.z, 1.05, 0xffe2a8, 0.44);
    const nl = new NS.PointLight(0xffd898, 4.0, 6.0, 2.0);
    nl.position.set(n.x - 0.2, 1.3, n.z + 0.2);
    gFx.add(nl);
    flickers.push({ light: nl, base: 4.0, speed: 4.2, phase: 0.9, sprite: note.glow, baseOp: 0.44 });
  }

  /* ── 가장자리 소품 — 물에 잠긴 통 · 썩은 궤짝 · 이끼 낀 돌무더기 ── */
  {
    const rng = mulberry32((seed ^ 0x5eaa) >>> 0);
    for (const b of [[2.3, 5.5, 0.55], [3.5, 5.75, 0.48], [-3.3, -5.75, 0.6], [5.7, 5.3, 0.5], [-7.4, -5.6, 0.52]]) {
      addCyl(gProps, b[2], b[2] * 0.94, 0.86, 10, M.wood, b[0], 0.28, b[1]);
      addCyl(gProps, b[2] * 1.02, b[2] * 1.02, 0.08, 10, M.ironDark, b[0], 0.56, b[1]);
      addCyl(gProps, b[2] * 1.02, b[2] * 1.02, 0.08, 10, M.ironDark, b[0], 0.12, b[1]);
    }
    addBox(gProps, 1.15, 1.0, 0.95, M.wood, -3.3, 0.5, -5.75, 0.15);
    addBox(gProps, 1.2, 0.1, 1.0, M.ironDark, -3.3, 0.95, -5.75, 0.15);
    /* 돌무더기 + 이끼 */
    for (let i = 0; i < 10; i++) {
      const a = rng() * Math.PI * 2, rr = 0.5 + rng() * 1.1;
      const px = rng() < 0.5 ? -8.1 + rng() * 1.1 : 8.0 - rng() * 1.2;
      const pz = (rng() < 0.5 ? -5.8 + rng() * 1.2 : 5.8 - rng() * 1.0);
      const s = 0.22 + rng() * 0.3;
      const rock = addBox(gProps, s * 1.5, s, s * 1.25, rng() < 0.45 ? M.moss : M.stoneDark, px, s * 0.42, pz, rng() * 3);
      rock.rotation.z = (rng() - 0.5) * 0.4; void a; void rr;
    }
    /* 천장에서 내려온 뿌리 · 덩굴(가느다란 상자) */
    for (let i = 0; i < 9; i++) {
      const px = -7 + rng() * 14, pz = -5 + rng() * 10;
      const len = 0.7 + rng() * 1.2;
      addBox(gProps, 0.05, len, 0.05, M.moss, px, ROOM.wallH - len / 2, pz, rng() * 3).rotation.z = (rng() - 0.5) * 0.3;
    }
  }

  /* ── 추가 등롱 2개 — 분위기(서쪽 벽 · 남쪽 벽) ── */
  {
    const l1 = addGlow(gFx, -7.2, 2.3, 0.6, 1.7, 0xffb765, 0.72);
    const p1 = new NS.PointLight(0xffb066, 12.5, 13, 1.8);
    p1.position.set(-6.9, 2.2, 0.6);
    gFx.add(p1);
    flickers.push({ light: p1, base: 12.5, speed: 7.1, phase: 0.3, sprite: l1, baseOp: 0.72 });
    addBox(gProps, 0.16, 0.22, 0.16, M.ironDark, -7.45, 2.25, 0.6);
    const l2 = addGlow(gFx, 1.6, 2.35, 5.6, 1.7, 0xffb765, 0.66);
    const p2 = new NS.PointLight(0xffb066, 12.0, 13, 1.8);
    p2.position.set(1.6, 2.25, 5.2);
    gFx.add(p2);
    flickers.push({ light: p2, base: 12.0, speed: 5.7, phase: 2.7, sprite: l2, baseOp: 0.66 });
    addBox(gProps, 0.16, 0.22, 0.16, M.ironDark, 1.6, 2.3, 5.78);
  }

  /* ── 물방울 · 먼지 입자 (Points) ── */
  let drops = null, dropData = [];
  if (quality !== 'low' || true) {
    const rng = mulberry32((seed ^ 0xd709) >>> 0);
    const N = quality === 'low' ? 26 : 54;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const x = -7.5 + rng() * 15, z = -5.4 + rng() * 10.6, y0 = 0.4 + rng() * (ROOM.wallH - 0.6);
      dropData.push({ x, z, y0, v: 0.7 + rng() * 0.9, ph: rng() });
      pos[i * 3] = x; pos[i * 3 + 1] = y0; pos[i * 3 + 2] = z;
    }
    const pg = geo(new NS.BufferGeometry());
    pg.setAttribute('position', new NS.BufferAttribute(pos, 3));
    const pm = new NS.PointsMaterial({ map: T.mote, color: 0xbfe6f2, size: 0.075, transparent: true, opacity: 0.6, depthWrite: false, blending: NS.AdditiveBlending, sizeAttenuation: true, fog: false });
    registry.mats.push(pm);
    drops = new NS.Points(pg, pm);
    drops.name = 'DrippingDrops';
    gFx.add(drops);
  }

  /* ── 상태 · 업데이트 ── */
  const st = { time: 0, frames: 0, disposed: false };

  function setChestOpen(v) {
    const k = clamp(+v || 0, 0, 1);
    chest.open = k;
    if (chest.lid) chest.lid.rotation.x = -1.72 * k;
    if (k > 0.02) chest.opened = true;
    return chest.open;
  }
  function setNoteTaken(v) {
    note.taken = !!v;
    if (note.mesh) note.mesh.visible = !note.taken;
    if (note.glow) note.glow.visible = !note.taken;
    return note.taken;
  }

  function update(dtRaw, tRaw) {
    if (st.disposed) return;
    const dt = clamp(Number(dtRaw) || 0, 0, 0.05);
    st.time += dt; st.frames++;
    const t = (typeof tRaw === 'number' && Number.isFinite(tRaw)) ? tRaw : st.time;
    waterMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    for (let i = 0; i < flickers.length; i++) {
      const f = flickers[i];
      if (reducedMotion) { f.light.intensity = f.base; continue; }
      const n = 0.8 * Math.sin(t * f.speed + f.phase) + 0.2 * Math.sin(t * f.speed * 2.3 + f.phase * 1.7);
      f.light.intensity = f.base * (1 + n * (f.door ? 0.18 : 0.14));
      if (f.sprite) f.sprite.material.opacity = f.baseOp * (1 + n * 0.16);
    }
    /* 보물상자 뚜껑 보간 */
    if (chest.lid) {
      const target = chest.open;
      const cur = -chest.lid.rotation.x / 1.72;
      if (Math.abs(cur - target) > 0.002) {
        const nk = cur + (target - cur) * Math.min(1, dt * 8);
        chest.lid.rotation.x = -1.72 * nk;
      }
    }
    /* 물방울 낙하 */
    if (drops) {
      const arr = drops.geometry.attributes.position.array;
      for (let i = 0; i < dropData.length; i++) {
        const d = dropData[i];
        const u = ((t * d.v * 0.35 + d.ph) % 1);
        arr[i * 3 + 1] = d.y0 - u * (d.y0 - 0.05);
      }
      drops.geometry.attributes.position.needsUpdate = true;
      drops.material.opacity = reducedMotion ? 0.45 : 0.42 + 0.18 * Math.sin(t * 1.7);
    }
  }

  function getStats() {
    let meshes = 0, triangles = 0, sprites = 0, points = 0, lights = 0;
    group.traverse((o) => {
      if (o.isMesh) {
        meshes++;
        const g = o.geometry;
        if (g && g.index) triangles += g.index.count / 3;
        else if (g && g.attributes && g.attributes.position) triangles += g.attributes.position.count / 3;
      } else if (o.isSprite) sprites++;
      else if (o.isPoints) points++;
      else if (o.isLight) lights++;
    });
    return {
      module: MODULE_ID, version: MODULE_VERSION, meshes, sprites, points, lights,
      triangles: Math.round(triangles), materials: registry.mats.length, textures: registry.tex.length,
      chestOpen: chest.open, chestOpened: chest.opened, noteTaken: note.taken
    };
  }

  function getState() {
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION, time: +st.time.toFixed(3), frames: st.frames,
      chest: { open: +chest.open.toFixed(3), opened: chest.opened, x: ROOM.chest.x, z: ROOM.chest.z },
      note: { taken: note.taken, visible: !!(note.mesh && note.mesh.visible), x: ROOM.note.x, z: ROOM.note.z },
      anchors: ANCHORS, waterLevel: ROOM.waterLevel
    };
  }

  function dispose() {
    if (st.disposed) return;
    st.disposed = true;
    if (group.parent) group.parent.remove(group);
    group.traverse((o) => { if (o.geometry) { try { o.geometry.dispose(); } catch (e) { /* noop */ } } });
    for (const g of registry.geos) { try { g.dispose(); } catch (e) { /* noop */ } }
    for (const m of registry.mats) { try { m.dispose(); } catch (e) { /* noop */ } }
    for (const t of registry.tex) { try { t.dispose(); } catch (e) { /* noop */ } }
    flickers.length = 0;
  }

  update(0, 0);

  return {
    moduleId: MODULE_ID, version: MODULE_VERSION,
    group, room: ROOM, anchors: ANCHORS, bounds: BOUNDS, collision: COLLISION,
    interactables: INTERACTABLES, spawnPoint: ANCHORS.spawnWell,
    getHeight, getStats, getState, setChestOpen, setNoteTaken, update, cullForCamera, dispose
  };
}

function sign(v) { return v < 0 ? -1 : 1; }

export default createWellSecretScene;
