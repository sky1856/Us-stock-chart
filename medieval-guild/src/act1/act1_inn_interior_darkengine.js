// act1_inn_interior_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 고향 마을 여관 「잿빛 멧돼지」 실내 다크엔진 3D 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 기준(2026-12-25): "여관도 실내제작" · 이전 PR #727 여관은 "너무 각지고 퀄리티 떨어져" · "2d게임처럼 하지말라고"
//   → PR #757(아버지의 오두막 실내) · PR #762(촌장집 실내) 와 같은 다크엔진(0원, 절차 PBR 노멀/범프맵 · 베벨 곡면 · 따뜻한 호박빛 입체 조명) 퀄리티로 독립 제작.
//   추가 지시(박지훈 님 승인 "그럼 진행"): "2층 올라가나" → "휴식하면 뭐가좋나" → 2층 계단·다락(발코니)을 **실제로 걸어 올라가는** 공간으로.
//
// · 0원 재사용: viewer-vfx.html 의 3겹 노이즈 GLSL 화염 셰이더(NOISE_GLSL · FLAME_FRAG)를 그대로 쓰고
//   (EffectComposer / UnrealBloomPass / HalfFloat 미사용 — Three.js r169 로컬 벤더 ES 모듈, iOS Safari 안전),
//   interior3d_v95.js · act1_cabin_interior_darkengine.js 의 절차 DataTexture PBR · 배치 병합 · 자원 수명주기 패턴을 잇는다.
//
// · 사용법(미리보기: medieval-guild/inn-interior-preview.html):
//     import { createDarkEngineInnInterior, CAMERA_PRESETS, getHeight as innHeight } from './src/act1/act1_inn_interior_darkengine.js';
//     const inn = createDarkEngineInnInterior(THREE, { quality: 'high', onRest: (result) => {...} });   // 또는 (opts) 만 — 내부 THREE 사용
//     scene.add(inn.group);
//     inn.update(dt, t);                 // 3겹 화염 uTime · 화광/샹들리에/등롱/촛불 깜빡임 · 불티 · 연기 · 먼지
//     inn.cullForCamera(camera.position); // 또는 camera 객체 — 카메라가 벽 밖이면 가까운 벽·천장을 숨김(디오라마 컷어웨이 · 2층에서도 시야 안 가림)
//     inn.getHeight(x, z, y)             // 1층 바닥 0 → 목재 계단 경사 → 2층 다락(발코니) 2.80m (y 생략 시 높이 문맥 없이 조회)
//     inn.collision.isBlocked(x, z, r, y) // 경계 · 원형 장애물(1층/2층 구분) · 2층 난간 · 계단 옆 난간 · 계단 단차 규칙
//     inn.interactables → 바 카운터(여관 주인/소문) · 벽난로(휴식/요리) · 식탁 · 출입구(마을로 나가기) · 2층 침대(푹 쉬기)
//     inn.rest() / inn.interact('innBedRest') → HP·MP 100% 풀회복 + 「푹 쉰 몸」 버프(경험치·공격력 소폭 UP) + 아침 전환 + 동료/소문 갱신, opts.onRest 콜백 호출
//     inn.doorExit · inn.restZone · inn.spawnPoint · inn.collision · inn.dispose()
//
// · 좌표계: 1유닛 = 1m · y=0 1층 바닥 · +X 동 · -Z 북 · +Z 남(출입문) · 1층 홀 10.6 × 8.6m (벽 중심 x ±5.30 · z ±4.30)
//   · 1층: 서벽 대형 강돌 벽난로(z 0) · 북쪽 긴 참나무 바 카운터(+뒤편 선반·잔걸이·오크통 4기) · 원형 테이블 3세트 · 남벽 출입문(x 1.4)
//   · 2층 다락(발코니): z ≤ -1.00 북쪽 절반, 바닥 y = 2.80 · 동쪽 벽 목재 계단(x 4.05..5.05 · z 2.80 남쪽 바닥 → -1.00 꼭대기) · 침대 2 · 난간 · 등롱 · 러그
//   · 휴식 포인트(restZone): 2층 큰 침대 앞 (1.95, 2.80, -1.55) — E/탭 → 풀회복 + 「푹 쉰 몸」 + 아침 + 동료/소문 갱신 콜백
// · Math.random 금지(시드 mulberry32 고정) · 텍스처 전부 DataTexture 절차 생성(Node 헤드리스에서도 동작).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE_NS from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'act1_inn_interior_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x1bb0a5;
export const TAU = Math.PI * 2;
export const FLOOR2 = 2.80;

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 방 치수 · 2층 다락/계단 · 닻 · 카메라 프리셋
   ═══════════════════════════════════════════════════════════════════════════ */
export const ROOM = Object.freeze({
  minX: -5.30, maxX: 5.30, minZ: -4.30, maxZ: 4.30, height: 5.36,
  inner: Object.freeze({ minX: -5.05, maxX: 5.05, minZ: -4.05, maxZ: 4.05 }),
  floor2: FLOOR2,
  loft: Object.freeze({ minX: -5.05, maxX: 5.05, minZ: -4.05, maxZ: -1.00, edgeZ: -1.00, railX0: -5.05, railX1: 4.05 }),
  stair: Object.freeze({ x0: 4.05, x1: 5.05, zBottom: 2.80, zTop: -1.00, steps: 14, rise: 0.20, tread: 3.80 / 14 }),
  door: Object.freeze({ x: 1.40, halfW: 0.80, h: 2.34, z: 4.30 }),
  windows: Object.freeze({
    south: Object.freeze([
      Object.freeze({ id: 'S1', u: -3.20, w: 1.30, y0: 1.24, y1: 2.44 }),
      Object.freeze({ id: 'S2', u: -0.90, w: 1.30, y0: 1.24, y1: 2.44 }),
      Object.freeze({ id: 'S3', u: 3.55, w: 1.20, y0: 1.24, y1: 2.44 }),
      Object.freeze({ id: 'S4', u: -2.60, w: 1.20, y0: 3.55, y1: 4.65 }),
      Object.freeze({ id: 'S5', u: 1.40, w: 1.40, y0: 3.55, y1: 4.70 })
    ]),
    north: Object.freeze([Object.freeze({ id: 'N1', u: -0.80, w: 1.30, y0: 3.55, y1: 4.65 })]),
    west: Object.freeze([Object.freeze({ id: 'W1', u: 3.20, w: 1.10, y0: 1.24, y1: 2.44 })]),
    east: Object.freeze([Object.freeze({ id: 'E1', u: -2.50, w: 1.10, y0: 3.55, y1: 4.65 })])
  })
});

export const ANCHORS = Object.freeze({
  spawn: Object.freeze({ x: 1.40, y: 0, z: 3.50, yaw: Math.PI }),
  door: Object.freeze({ x: 1.40, y: 0, z: 4.30, outsideX: 1.40, outsideZ: 5.08 }),
  innkeeper: Object.freeze({ x: 0.20, y: 0, z: -3.32, yaw: 0 }),
  barFront: Object.freeze({ x: 0.35, y: 0, z: -1.72 }),
  hearth: Object.freeze({ x: -3.72, y: 0.14, z: 0.0, fireX: -4.96, fireZ: 0.0 }),
  tableA: Object.freeze({ x: -3.45, y: 0, z: 2.65 }),
  tableB: Object.freeze({ x: -0.55, y: 0, z: 1.20 }),
  tableC: Object.freeze({ x: 2.55, y: 0, z: 1.35 }),
  bed: Object.freeze({ x: 1.95, y: FLOOR2, z: -3.05 }),
  bedSingle: Object.freeze({ x: -2.90, y: FLOOR2, z: -3.50 }),
  rest: Object.freeze({ x: 1.95, y: FLOOR2, z: -1.55 }),
  stairBottom: Object.freeze({ x: 4.55, y: 0, z: 2.80 }),
  stairTop: Object.freeze({ x: 4.55, y: FLOOR2, z: -1.00 }),
  loftLantern: Object.freeze({ x: -2.20, y: 4.12, z: -2.65 }),
  chandelier: Object.freeze({ x: -0.20, y: 3.72, z: 1.35 })
});

export const CAMERA_PRESETS = Object.freeze({
  overview: Object.freeze({ id: 'overview', label: '전체 홀', icon: '🍺', theta: 0.72, phi: 0.53, dist: 13.4, fov: 48, target: [-0.35, 1.55, -0.30] }),
  bar: Object.freeze({ id: 'bar', label: '바 카운터', icon: '🍻', theta: 0.22, phi: 0.25, dist: 4.9, fov: 46, target: [0.35, 1.22, -2.50] }),
  hearth: Object.freeze({ id: 'hearth', label: '벽난로', icon: '🔥', theta: 1.14, phi: 0.22, dist: 5.0, fov: 52, target: [-4.25, 1.18, 0.0] }),
  loft: Object.freeze({ id: 'loft', label: '2층 다락 침대', icon: '🛏️', theta: -1.12, phi: 0.20, dist: 3.1, fov: 58, target: [1.90, 3.42, -3.00] })
});
export const PRESET_IDS = Object.freeze(['overview', 'bar', 'hearth', 'loft']);

/* ═══════════════════════════════════════════════════════════════════════════
   높이 질의 — 1층 바닥(0) → 목재 계단 경사 → 2층 다락(발코니 2.80m)
     · y 를 생략하면 높이 문맥 없이 조회(다락 좌표 → 2.80, 계단 → 경사, 그 외 0)
     · y 를 넘기면 "지금 서 있는 높이" 기준: 1층에서 다락 아래(바·주방 쪽)를 걸을 때는 0 을 돌려준다.
     · 계단은 x 4.05..5.05 · z 2.80(남쪽 바닥) → -1.00(꼭대기) 직선 경사, z 가 작아질수록 단조 증가.
   ═══════════════════════════════════════════════════════════════════════════ */
export function getHeight(x, z, y) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const s = ROOM.stair, l = ROOM.loft, F = FLOOR2;
  const e = 1e-6;
  if (x >= s.x0 - e && x <= s.x1 + e && z >= s.zTop - e && z <= s.zBottom + e) {
    const t = clamp((s.zBottom - z) / (s.zBottom - s.zTop), 0, 1);
    return F * t;
  }
  if (x >= l.minX - e && x <= l.maxX + e && z >= l.minZ - e && z <= l.maxZ + e) {
    if (!Number.isFinite(y)) return F;
    return y >= F * 0.42 ? F : 0;
  }
  return 0;
}

/** 카메라가 1층인지 2층인지 — 컷어웨이·시야 판단 보조 */
export function getFloorAt(x, z, y) {
  return getHeight(x, z, y) >= FLOOR2 - 0.55 ? 2 : 1;
}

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
   절차 PBR 텍스처 — 참나무 기둥/들보 · 참나무 가구재 · 널빤지 바닥 · 나이테 단면 · 강돌 석조 ·
   판석 · 그을린 화덕 돌 · 회반죽 벽 · 직조 러그 · 누비 이불 · 린넨 · 「잿빛 멧돼지」 문장 · 창 유리 · 문턱 매트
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

  // 1) 기둥·들보 통나무 겉면 (오래된 참나무 — 볕 든 꿀빛)
  T.woodLog = woodSet(160, 101, [84, 62, 40], [176, 140, 98], 8, 2.4);
  // 2) 참나무 가구재 (들보·바 카운터·계단·테이블 — 더 진하고 윤기 있는 호두빛)
  T.woodOak = woodSet(160, 211, [62, 44, 27], [152, 116, 74], 10, 2.2);
  // 3) 널빤지 바닥 (밝은 꿀참나무 — 조각별 재질 톤·UV 이동으로 판마다 결이 다르게)
  T.woodFloor = woodSet(160, 401, [102, 78, 52], [192, 158, 114], 7, 2.3);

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

  // 5) 강돌(riverstone) 석조 — 보로노이 셀 돌 + 어두운 메마름 (하단벽·벽난로)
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

  // 6) 큰 판석 — 화덕 앞·기단 (따뜻한 사암/점판암)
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

  // 8) 회반죽 벽 — 미장 흙손 결 + 은은한 얼룩 + 미세 입자 (상부 벽)
  T.plaster = f.createPBR(160, (u, v) => {
    const swirl = pfbm(u, v, 3, 3, 1701, 3);
    const fine = pn(u, v, 64, 64, 1703) - 0.5;
    const trowel = pfbm(u + swirl * 0.15, v, 2, 9, 1707, 2) - 0.5;
    const stain = pfbm(u, v, 5, 5, 1709, 2);
    const crack = Math.abs(pfbm(u, v, 2, 2, 1705, 2) - 0.5) < 0.0045 ? 0.86 : 1;
    const t = 0.90 + swirl * 0.13 + fine * 0.06 + trowel * 0.06 + (stain - 0.5) * 0.08;
    const r = 204 * t, g = 186 * t, b = 156 * t;
    return { r: c8(r * crack), g: c8(g * crack), b: c8(b * crack), h: 0.5 + swirl * 0.2 + trowel * 0.2 + fine * 0.07, rough: 0.86 };
  }, { strength: 1.2 });

  // 9) 직조 러그 — 전체 1장(타일 X). 테두리 3단 · 중심 메달리온 다이아 · 모서리 문양 · 술 장식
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

  // 10) 누비 이불 — 진홍 바탕 + 금빛/숲색 격자(타탄) + 바느질 홈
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

  // 11) 린넨 — 베갯잇 · 매트리스 · 행주
  T.linen = f.createPBR(112, (u, v) => {
    const weave = ((Math.floor(u * 120) + Math.floor(v * 120)) % 2) * 0.06 - 0.03;
    const thread = pn(u, v, 90, 12, 1101) * 0.5 + pn(u, v, 12, 90, 1103) * 0.5 - 0.5;
    const stain = pfbm(u, v, 2, 2, 1105, 2) * 0.1 - 0.05;
    const m = 1 + weave + thread * 0.16 + stain;
    return { r: c8(222 * m), g: c8(208 * m), b: c8(182 * m), h: 0.45 + weave * 2.2 + thread * 0.4, rough: 0.9 };
  }, { strength: 1.8 });

  // 12) 여관 간판 문장 — 「잿빛 멧돼지」: 잿빛 청록 바탕 · 금 테두리 · 밝은 잿빛 멧돼지(등털·엄니·꼬리)
  T.heraldry = f.createPBR(208, (u, v) => {
    // 2026-12-25 박지훈 님: 벽난로 위 문장이 뒤집혀 네 발이 위로 솟았다 →
    // DataTexture(v=0 = 첫 데이터 행 = 아래) 에서 v 가 곧 위쪽 좌표다. 종전 y = 1 - v 가 텍스처를 상하 반전시켰다.
    const x = u, y = v; // y 위쪽(0 = 아래·발굽, 1 = 위·등털)
    const weave = ((Math.floor(u * 140) + Math.floor(v * 140)) % 2) * 0.05 - 0.025;
    const n = (pfbm(u, v, 6, 6, 1201, 2) - 0.5) * 0.1;
    let r = 34, g = 46, b = 50, h = 0.4;
    const ed = Math.min(x, 1 - x, y, 1 - y);
    if (ed < 0.05) { r = 186; g = 148; b = 68; h = 0.62; }
    else if (ed < 0.07) { r = 52; g = 34; b = 20; h = 0.4; }
    if (ed >= 0.07) {
      // 잿빛 안개 능선 (아래 1/3)
      const hill = y < 0.34 + 0.04 * Math.sin(x * 9.0) ? 1 : 0;
      if (hill) { r = 46; g = 52; b = 48; h = 0.42; }
      // 멧돼지 몸통 (오른쪽을 향한다)
      const bx = (x - 0.455) / 0.255, by = (y - 0.50) / 0.15;
      const body = bx * bx + by * by;
      const hx = (x - 0.675) / 0.105, hy = (y - 0.505) / 0.095;
      const head = hx * hx + hy * hy;
      const snout = Math.hypot((x - 0.775) / 0.055, (y - 0.475) / 0.04);
      const legA = Math.abs(x - 0.335) < 0.032 && y > 0.235 && y < 0.40;
      const legB = Math.abs(x - 0.415) < 0.03 && y > 0.235 && y < 0.37;
      const legC = Math.abs(x - 0.555) < 0.032 && y > 0.25 && y < 0.405;
      const legD = Math.abs(x - 0.625) < 0.03 && y > 0.25 && y < 0.375;
      const tailD = Math.hypot(x - 0.215, y - 0.565) < 0.042;
      const tailI = Math.hypot(x - 0.215, y - 0.565) < 0.022;
      const bristle = y > 0.60 && y < 0.655 && x > 0.29 && x < 0.62;
      const boar = body < 1 || head < 1 || snout < 1 || legA || legB || legC || legD || (tailD && !tailI) || bristle;
      if (boar) { r = 172; g = 174; b = 168; h = 0.6; }
      // 엄니 (밝은 상아빛)
      if (Math.hypot((x - 0.765) / 0.026, (y - 0.53) / 0.04) < 1) { r = 240; g = 226; b = 188; h = 0.72; }
      // 눈 (어두운 점)
      if (Math.hypot(x - 0.705, y - 0.53) < 0.014) { r = 22; g = 20; b = 18; h = 0.5; }
      // 아래 그을린 띠
      if (y < 0.16) { r = lerp(r, 30, 0.5); g = lerp(g, 30, 0.5); b = lerp(b, 26, 0.5); }
    }
    const m = 1 + weave + n;
    return { r: c8(r * m), g: c8(g * m), b: c8(b * m), h, rough: 0.72 + 0.15 * (1 - h) };
  }, { strength: 1.7 });
  f.setClamp(T.heraldry);

  // 13) 창 유리 발광 — 황금빛 늦오후 하늘 + 바깥 숲·마을 지붕 실루엣
  T.glassGlow = f.createAlphaTex(128, 128, (u, vRaw) => {
    const v = 1 - vRaw;
    const cloud = pfbm(u, v, 3, 3, 1301, 3);
    const sunGlow = Math.exp(-((Math.pow((u - 0.42) / 0.28, 2) + Math.pow((v - 0.24) / 0.24, 2))));
    let r = lerp(255, 242, v), g = lerp(218, 160, v), b = lerp(138, 72, v);
    const cl = smoothstep01((cloud - 0.5) / 0.22) * (1 - smoothstep01((v - 0.5) / 0.2));
    r = lerp(r, 255, cl * 0.55); g = lerp(g, 232, cl * 0.55); b = lerp(b, 178, cl * 0.55);
    r = lerp(r, 255, sunGlow * 0.9); g = lerp(g, 244, sunGlow * 0.9); b = lerp(b, 200, sunGlow * 0.9);
    const hillEdge = 0.64 + 0.05 * Math.sin(u * 5.2 + 0.8) + 0.03 * pfbm(u, 0.1, 4, 2, 1311, 2);
    const hill = smoothstep01((v - hillEdge) / 0.03);
    r = lerp(r, 96, hill * 0.85); g = lerp(g, 104, hill * 0.85); b = lerp(b, 52, hill * 0.85);
    // 마을 지붕 실루엣
    const roofRow = (v > 0.80 && Math.abs(((u * 7.0) % 1) - 0.5) < 0.34 - (v - 0.80) * 0.6) ? 1 : 0;
    if (roofRow) { r = lerp(r, 46, 0.78); g = lerp(g, 40, 0.78); b = lerp(b, 34, 0.78); }
    const treeEdge = 0.78 + 0.09 * (pfbm(u, 0.3, 7, 3, 1313, 2) - 0.5) + 0.04 * Math.sin(u * 13.0 + 1.7);
    const leaf = smoothstep01((v - treeEdge) / 0.05) * (0.72 + 0.28 * pfbm(u, v, 16, 16, 1303, 2));
    r = lerp(r, 36, leaf * 0.93); g = lerp(g, 52, leaf * 0.93); b = lerp(b, 24, leaf * 0.93);
    const glint = leaf * Math.pow(Math.max(0, pfbm(u, v, 24, 24, 1321, 2) - 0.62), 2) * 6.0;
    r += glint * 190; g += glint * 160; b += glint * 60;
    const edge = Math.min(u, 1 - u, v, 1 - v) * 2;
    const vig = 0.58 + 0.42 * smoothstep01(edge / 0.22);
    return [c8(r * vig), c8(g * vig), c8(b * vig), 255];
  }, { srgb: true, wrapS: THREE_NS.ClampToEdgeWrapping, wrapT: THREE_NS.ClampToEdgeWrapping });

  // 14) 문턱 매트 — 바깥(+u)을 향한 금빛 화살표 문양 + 짚 직조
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
   재질 — 절차 PBR(알베도+노멀+거칠기) · 타일 크기(m) · 금속/유리/양초/천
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

  /* 목재 */
  pbr('logA', T.woodLog, 1.05);
  pbr('logB', T.woodLog, 1.05, { color: 0xe6d2b8 });
  pbr('logDark', T.woodLog, 1.05, { color: 0x9c8874 });
  pbr('logEnd', T.logEnd, 1, { color: 0xfff0dc, normalScale: new THREE_NS.Vector2(0.8, 0.8) });
  pbr('oak', T.woodOak, 0.95);
  pbr('oakDark', T.woodOak, 0.95, { color: 0xa8927c });
  pbr('oakPale', T.woodOak, 0.95, { color: 0xffe6c8 });
  pbr('floorA', T.woodFloor, 1.15);
  pbr('floorB', T.woodFloor, 1.15, { color: 0xe7d3ba });
  pbr('floorC', T.woodFloor, 1.15, { color: 0xcbb394 });
  pbr('floorD', T.woodFloor, 1.15, { color: 0xf2dfc4 });
  std('underFloor', { color: 0x120b07, roughness: 1 });

  /* 석조 · 회반죽 */
  pbr('stoneCore', T.riverstone, 0.9, { color: 0x77695a });
  pbr('stoneA', T.riverstone, 1, { normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('stoneB', T.riverstone, 1, { color: 0xdccdb8, normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('stoneC', T.riverstone, 1, { color: 0xb9b1a2, normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('stoneD', T.riverstone, 1, { color: 0xe7cfad, normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('wainscot', T.riverstone, 1.9, { color: 0xd8c8b2, normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('wainscotShade', T.riverstone, 1.9, { color: 0xb7a790, normalScale: new THREE_NS.Vector2(1.0, 1.0) });
  pbr('plinth', T.flagstone, 1.7, { color: 0xbdb0a0 });
  pbr('flag', T.flagstone, 1.35);
  pbr('flagDark', T.flagstone, 1.25, { color: 0xc4b3a0 });
  pbr('soot', T.sootStone, 0.85);
  pbr('plaster', T.plaster, 1.35, { color: 0xefe1c9, normalScale: new THREE_NS.Vector2(0.65, 0.65) });
  pbr('plasterWarm', T.plaster, 1.35, { color: 0xe2ccaf, normalScale: new THREE_NS.Vector2(0.65, 0.65) });
  pbr('plasterShade', T.plaster, 1.35, { color: 0xc8b294, normalScale: new THREE_NS.Vector2(0.65, 0.65) });
  pbr('plasterCool', T.plaster, 1.35, { color: 0xd6cebe, normalScale: new THREE_NS.Vector2(0.65, 0.65) });

  /* 불 · 금속 */
  std('char', { color: 0x1c130f, roughness: 0.96 });
  std('ember', { color: 0x2a0f06, emissive: 0xff5a10, emissiveIntensity: 2.3, roughness: 0.9 });
  std('ash', { color: 0x8a8078, roughness: 1 });
  std('iron', { color: 0x2c2a27, metalness: 0.82, roughness: 0.46 });
  std('ironDark', { color: 0x191817, metalness: 0.72, roughness: 0.58 });
  std('steel', { color: 0xa6a49e, metalness: 0.9, roughness: 0.34 });
  std('pewter', { color: 0x8f8e88, metalness: 0.82, roughness: 0.42 });
  std('brass', { color: 0xc08c3a, metalness: 0.85, roughness: 0.36 });
  std('copper', { color: 0xb06a3a, metalness: 0.82, roughness: 0.4 });
  std('gold', { color: 0xf0c466, metalness: 0.8, roughness: 0.3, emissive: 0x3a2405, emissiveIntensity: 0.35 });

  /* 천 · 가죽 · 소품 */
  pbr('quilt', T.quilt, 0.85, { normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('linen', T.linen, 0.55);
  pbr('rug', T.rug, 1, { normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('rugGreen', T.rug, 1, { color: 0xa9bfa2, normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('rugOchre', T.rug, 1, { color: 0xffcf9a, normalScale: new THREE_NS.Vector2(0.9, 0.9) });
  pbr('heraldry', T.heraldry, 1, { normalScale: new THREE_NS.Vector2(0.6, 0.6) });
  pbr('mat', T.mat, 0.7, { emissiveMap: T.mat.map, emissive: 0xffb24a, emissiveIntensity: 0.35 });
  std('leather', { color: 0x5c3a22, roughness: 0.72 });
  std('leatherDark', { color: 0x3c2414, roughness: 0.78 });
  std('clay', { color: 0xa9603c, roughness: 0.8 });
  std('clayDark', { color: 0x7e452a, roughness: 0.85 });
  std('ceramic', { color: 0xdac9a6, roughness: 0.5 });
  std('ceramicBlue', { color: 0x5e7386, roughness: 0.45 });
  std('ceramicGreen', { color: 0x6f8261, roughness: 0.45 });
  std('wax', { color: 0xefe4c8, roughness: 0.5 });
  std('bread', { color: 0xb0742f, roughness: 0.86 });
  std('breadDark', { color: 0x7a4a1c, roughness: 0.88 });
  std('cheese', { color: 0xd9b357, roughness: 0.7 });
  std('apple', { color: 0xa33628, roughness: 0.42 });
  std('pear', { color: 0xa9a13c, roughness: 0.5 });
  std('parchment', { color: 0xe0d0aa, roughness: 0.8 });
  std('herb', { color: 0x5f7e3e, roughness: 0.8 });
  std('flowerY', { color: 0xe4c04a, roughness: 0.7 });
  std('foam', { color: 0xf4ecd8, roughness: 0.75 });
  std('ale', { color: 0x9a5a1e, roughness: 0.35, emissive: 0x3a1e05, emissiveIntensity: 0.35 });
  std('bottleAmber', { color: 0x6b3a12, roughness: 0.22, metalness: 0.05 });
  std('bottleGreen', { color: 0x2d4a2a, roughness: 0.22, metalness: 0.05 });
  std('bottleBlue', { color: 0x2c3f5e, roughness: 0.25, metalness: 0.05 });
  std('rope', { color: 0x9a8560, roughness: 0.95 });
  std('hay', { color: 0xc2a55a, roughness: 0.95 });
  pbr('clothGreen', T.linen, 0.55, { color: 0x74906d });
  pbr('clothRed', T.linen, 0.55, { color: 0x9a4436 });
  pbr('clothOchre', T.linen, 0.55, { color: 0xc59a55 });
  pbr('clothBlue', T.linen, 0.55, { color: 0x5f7490 });
  pbr('clothCream', T.linen, 0.55, { color: 0xeee2c8 });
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

/** Extrude·Lathe 지오메트리 UV 를 바운딩박스 기준 0..1 로 재매핑(문장·간판 전면용) */
function remapPlanarUV01(g) {
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const w = bb.max.x - bb.min.x || 1, h = bb.max.y - bb.min.y || 1;
  const pos = g.attributes.position, uv = g.attributes.uv;
  let dmin = Infinity, dmax = -Infinity;
  const posZ = g.attributes.position;
  for (let i = 0; i < posZ.count; i++) { const z = posZ.getZ(i); if (z < dmin) dmin = z; if (z > dmax) dmax = z; }
  const dd = (dmax - dmin) || 1;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / w, (pos.getY(i) - bb.min.y) / h);
  }
  uv.needsUpdate = true;
  g.userData.uvBox = { minX: bb.min.x, maxX: bb.max.x, minY: bb.min.y, maxY: bb.max.y, minZ: dmin, maxZ: dmax };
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

/* ═══════════════════════════════════════════════════════════════════════════
   작은 소품 헬퍼 — 화분 · 촛대 · 촛불 · 맥주잔 · 병 · 접시 · 오크통 · 나무 상자 · 자루 · 약초 단 · 의자 · 벤치 · 등롱
   ═══════════════════════════════════════════════════════════════════════════ */
function addStrut(b, key, x1, y1, z1, x2, y2, z2, r, radial = 7) {
  const a = new THREE_NS.Vector3(x1, y1, z1), c = new THREE_NS.Vector3(x2, y2, z2);
  const dir = c.clone().sub(a); const len = dir.length();
  const q = new THREE_NS.Quaternion().setFromUnitVectors(new THREE_NS.Vector3(0, 1, 0), dir.clone().normalize());
  const mid = a.clone().add(c).multiplyScalar(0.5);
  const mat = new THREE_NS.Matrix4().compose(mid, q, new THREE_NS.Vector3(1, 1, 1));
  b.add(key, cylMGeo(r, r, len, radial), mat);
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

/** 촛대 없는 맨 양초 (샹들리에 접시·테이블 위) */
function addCandleSimple(ctx, b, x, y, z, scale = 1) {
  const h = 0.105 * scale;
  b.add('wax', cylMGeo(0.016 * scale, 0.019 * scale, h, 8), m4(x, y + h / 2, z));
  b.add('wax', sphereGeo(0.019 * scale, 6, 4), m4(x, y + h * 0.3, z + 0.008 * scale, 0, 0, 0.3, 1, 1.3, 0.7));
  return { flameY: y + h + 0.028 * scale, flameX: x, flameZ: z };
}

/** 맥주잔(탱커드) — 손잡이 둥근 손잡이 · 거품/꿀술 표면 · (pewter | ceramic | ceramicBlue) */
function addMug(ctx, b, x, y, z, ry = 0, matKey = 'pewter', scale = 1, foam = true) {
  const s = scale;
  b.add(matKey, cylMGeo(0.045 * s, 0.039 * s, 0.112 * s, 12), m4(x, y + 0.056 * s, z, 0, ry));
  b.add(matKey, cylMGeo(0.048 * s, 0.048 * s, 0.013 * s, 12), m4(x, y + 0.112 * s, z, 0, ry));
  b.add(matKey, cylMGeo(0.03 * s, 0.03 * s, 0.012 * s, 10), m4(x, y + 0.004 * s, z));
  const h = torusGeo(0.032 * s, 0.009 * s, 6, 12, Math.PI * 1.25);
  b.add(matKey, h, m4(x + Math.cos(ry) * 0.052 * s, y + 0.06 * s, z - Math.sin(ry) * 0.052 * s, 0, ry + Math.PI / 2, -0.4));
  if (foam) {
    b.add('foam', sphereGeo(0.041 * s, 10, 6), m4(x, y + 0.112 * s, z, 0, ry, 0, 1.0, 0.42, 1.0));
    b.add('foam', sphereGeo(0.022 * s, 8, 5), m4(x + 0.016 * s, y + 0.124 * s, z - 0.01 * s));
    b.add('foam', sphereGeo(0.018 * s, 8, 5), m4(x - 0.018 * s, y + 0.121 * s, z + 0.014 * s));
  } else {
    b.add('ale', cylMGeo(0.038 * s, 0.038 * s, 0.008 * s, 12), m4(x, y + 0.108 * s, z, 0, ry));
  }
}

/** 유리 병 — 병 키(key)와 크기 */
function addBottle(ctx, b, x, y, z, key = 'bottleAmber', scale = 1, ry = 0) {
  const s = scale;
  const prof = [[0.0, 0], [0.038, 0], [0.044, 0.02], [0.044, 0.13], [0.034, 0.17], [0.016, 0.2], [0.015, 0.27], [0.021, 0.28], [0.021, 0.295], [0.0, 0.295]];
  b.add(key, latheGeo(prof, 12), m4(x, y, z, 0, ry, 0, s, s, s));
  b.add('rope', torusGeo(0.017 * s, 0.005 * s, 5, 10), m4(x, y + 0.268 * s, z, Math.PI / 2, 0, 0));
  b.add('parchment', cylMGeo(0.019 * s, 0.019 * s, 0.045 * s, 10), m4(x, y + 0.092 * s, z));
}

/** 주석 접시 */
function addPlate(ctx, b, x, y, z, r = 0.12) {
  const plate = latheGeo([[0, 0], [r * 0.62, 0], [r * 0.95, 0.012], [r, 0.022], [r * 0.94, 0.026], [r * 0.6, 0.014], [0, 0.012]], 18);
  b.add('pewter', plate, m4(x, y, z, 0, ctx.rng() * 6, 0));
}

/** 나무 그릇 (과일·빵·스튜) */
function addBowl(ctx, b, x, y, z, r = 0.11, matKey = 'oakDark', fill = null) {
  const prof = [[0, 0], [r * 0.42, 0.004], [r * 0.86, 0.36 * r], [r, 0.62 * r], [r * 0.88, 0.62 * r], [r * 0.78, 0.42 * r], [r * 0.4, 0.2 * r]];
  b.add(matKey, latheGeo(prof, 16), m4(x, y, z));
  if (fill === 'fruit') {
    b.add('apple', sphereGeo(r * 0.42, 9, 6), m4(x - r * 0.26, y + r * 0.58, z));
    b.add('pear', sphereGeo(r * 0.42, 9, 6), m4(x + r * 0.22, y + r * 0.6, z + r * 0.14));
    b.add('apple', sphereGeo(r * 0.38, 9, 6), m4(x + r * 0.02, y + r * 0.66, z - r * 0.24));
  } else if (fill === 'nuts') {
    for (const [ox, oz] of [[-0.03, -0.02], [0.03, 0.012], [0.0, 0.03], [-0.02, 0.03]]) b.add('breadDark', sphereGeo(r * 0.24, 7, 5), m4(x + ox, y + r * 0.62, z + oz, 0.4, 0.2, 0.8, 1.2, 0.8, 1));
  }
}

function addBook(ctx, b, x, y, z, w = 0.24, d = 0.32, h = 0.05, ry = 0, coverKey = 'leather') {
  b.add(coverKey, bevelBoxGeo(w, h, d, 0.012, 2), m4(x, y + h / 2, z, 0, ry));
  b.add('parchment', bevelBoxGeo(w - 0.022, h - 0.02, d - 0.024, 0.006, 1), m4(x + 0.012 * Math.cos(ry), y + h / 2, z - 0.012 * Math.sin(ry), 0, ry));
  b.add('brass', bevelBoxGeo(0.022, h + 0.006, 0.075, 0.006, 1), m4(x + (w / 2 - 0.012) * Math.cos(ry), y + h / 2, z - (w / 2 - 0.012) * Math.sin(ry), 0, ry));
}

/** 오크통 — 배가 부른 라테 · 철테 4줄 · 뚜껑(나무 판) · 꼭지(선택) */
function addBarrel(ctx, b, x, y, z, scale = 1, ry = 0, opts = {}) {
  const s = scale;
  const R = 0.34 * s, H = 0.86 * s;
  const prof = [[0, 0], [R * 0.72, 0], [R * 0.86, 0.16 * s], [R * 0.96, 0.34 * s], [R, 0.44 * s], [R * 0.94, 0.62 * s], [R * 0.8, 0.8 * s], [R * 0.72, H], [0, H]];
  b.add('oak', latheGeo(prof, 18), m4(x, y, z, 0, ry, 0, 1, 1, 1));
  for (const [t, rr] of [[0.13, 0.80], [0.3, 0.93], [0.56, 0.965], [0.74, 0.85]]) {
    b.add('ironDark', torusGeo(R * rr + 0.004, 0.016 * s, 5, 22), m4(x, y + H * t, z, Math.PI / 2, 0, 0));
  }
  // 뚜껑 판 (판자 3장) — 살짝 들어간 상면
  if (!opts.open) {
    for (let i = -1; i <= 1; i++) b.add(i % 2 ? 'oakPale' : 'oakDark', boxM(R * 1.28, 0.03 * s, R * 0.4), m4(x + (i * R * 0.42) * Math.cos(ry), y + H - 0.01 * s, z - (i * R * 0.42) * Math.sin(ry), 0, ry));
    b.add('ironDark', torusGeo(R * 0.74, 0.018 * s, 5, 20), m4(x, y + H + 0.004, z, Math.PI / 2, 0, 0));
  }
  // 꼭지 (구리 수도꼭지)
  if (opts.tap) {
    b.add('copper', cylMGeo(0.03 * s, 0.03 * s, 0.1 * s, 8), m4(x, y + 0.4 * s, z + R * 0.95, 0, Math.PI / 2, 0));
    b.add('copper', cylMGeo(0.02 * s, 0.02 * s, 0.09 * s, 8), m4(x, y + 0.36 * s, z + 0.1 + R * 1.05));
    b.add('brass', torusGeo(0.045 * s, 0.012 * s, 5, 12, Math.PI), m4(x, y + 0.44 * s, z + R * 1.02, 0, 0, 0));
  }
  return { top: y + H };
}

/** 나무 상자 — 베벨 판 + 모서리 띠 + 쇠못 */
function addCrate(ctx, b, x, y, z, w = 0.56, h = 0.44, d = 0.5, ry = 0, key = 'oak') {
  b.add(key, bevelBoxGeo(w, h, d, 0.022, 2), m4(x, y + h / 2, z, 0, ry));
  for (const s of [-1, 1]) {
    b.add('oakDark', bevelBoxGeo(w * 0.98, 0.07, 0.03, 0.01, 1), m4(x, y + h * 0.14, z + s * (d / 2 + 0.004), 0, ry));
    b.add('oakDark', bevelBoxGeo(w * 0.98, 0.07, 0.03, 0.01, 1), m4(x, y + h * 0.86, z + s * (d / 2 + 0.004), 0, ry));
    b.add('oakDark', bevelBoxGeo(0.03, h * 0.98, 0.075, 0.01, 1), m4(x + s * (w / 2 + 0.004) * Math.cos(ry), y + h / 2, z - s * (w / 2 + 0.004) * Math.sin(ry), 0, ry));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('iron', sphereGeo(0.014, 6, 4), m4(x + sx * w * 0.4 * Math.cos(ry) - sz * d * 0.4 * Math.sin(ry), y + h * 0.86, z - sx * w * 0.4 * Math.sin(ry) - sz * d * 0.4 * Math.cos(ry)));
}

/** 밀가루·곡물 자루 (묶은 린넨) */
function addSack(ctx, b, x, y, z, scale = 1, ry = 0) {
  const s = scale;
  b.add('clothOchre', sphereGeo(1, 12, 8), m4(x, y + 0.3 * s, z, 0, ry, 0, 0.24 * s, 0.31 * s, 0.21 * s));
  b.add('clothOchre', sphereGeo(1, 10, 6), m4(x, y + 0.55 * s, z, 0, ry, 0.12, 0.11 * s, 0.1 * s, 0.1 * s));
  b.add('rope', torusGeo(0.07 * s, 0.014 * s, 5, 12), m4(x, y + 0.6 * s, z, Math.PI / 2, 0, 0));
  b.add('linen', sphereGeo(1, 8, 5), m4(x, y + 0.64 * s, z, 0, ry, 0.2, 0.08 * s, 0.055 * s, 0.07 * s));
}

/** 천장에 매단 약초·마늘 단 (y 는 매다는 꼭지점, 아래로 늘어짐) */
function addHerbBundle(ctx, b, x, y, z, scale = 1, kind = 0) {
  const s = scale;
  b.add('rope', cylMGeo(0.008 * s, 0.008 * s, 0.22 * s, 5), m4(x, y - 0.11 * s, z));
  if (kind === 0) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + ctx.rng() * 0.5;
      const lx = x + Math.cos(a) * 0.05 * s, lz = z + Math.sin(a) * 0.05 * s;
      b.add('herb', cylMGeo(0.007 * s, 0.01 * s, 0.28 * s, 5), m4(lx, y - 0.34 * s, lz, Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16));
      b.add('herb', icoGeo(0.045 * s, 0), m4(lx + Math.cos(a) * 0.025 * s, y - 0.44 * s, lz + Math.sin(a) * 0.025 * s, ctx.rng(), ctx.rng() * 6, ctx.rng(), 0.9, 1.5, 0.8));
    }
    b.add('flowerY', sphereGeo(0.02 * s, 6, 4), m4(x, y - 0.47 * s, z));
  } else {
    // 마늘·양파 꾸러미 (연한 린넨빛 구근 5개)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + ctx.rng() * 0.4;
      const lx = x + Math.cos(a) * 0.055 * s, lz = z + Math.sin(a) * 0.055 * s, ly = y - 0.2 * s - (i % 2) * 0.07 * s;
      b.add('clothCream', sphereGeo(0.05 * s, 8, 6), m4(lx, ly, lz, 0, a, 0.15, 1.0, 1.2, 1.0));
      b.add('parchment', cylMGeo(0.01 * s, 0.014 * s, 0.06 * s, 5), m4(lx, ly - 0.08 * s, lz));
    }
  }
}

/** 높은 바 의자 (회전 좌판 + 4다리 + 가로대) */
function addStool(ctx, b, x, z, ry = 0, seatY = 0.74, opts = {}) {
  const y0 = opts.baseY || 0;
  b.add('oak', slabGeo(0.40, 0.40, 0.06, 0.20, 0.02, 2), m4(x, y0 + seatY - 0.03, z, 0, ry));
  b.add('oakDark', torusGeo(0.175, 0.022, 6, 20), m4(x, y0 + seatY - 0.05, z, Math.PI / 2, 0, 0));
  for (let i = 0; i < 4; i++) {
    const a = ry + (i / 4) * TAU + Math.PI / 4;
    const r1 = 0.125, r2 = 0.185;
    addStrut(b, 'oakDark', x + Math.cos(a) * r1, y0 + seatY - 0.06, z + Math.sin(a) * r1, x + Math.cos(a) * r2, y0, z + Math.sin(a) * r2, 0.026, 8);
  }
  b.add('oakDark', torusGeo(0.155, 0.015, 5, 18), m4(x, y0 + seatY * 0.34, z, Math.PI / 2, 0, 0));
}

/** 등나무 긴 의자(벤치) — 베벨 좌판 · 나무 다리 2쌍 · 가로대 */
function addBench(ctx, b, cx, cz, len = 1.25, ry = 0, opts = {}) {
  const y0 = opts.baseY || 0;
  const seatY = opts.seatY === undefined ? 0.46 : opts.seatY;
  const c = Math.cos(ry), s = Math.sin(ry);
  b.add('oak', slabGeo(len, 0.36, 0.065, 0.045, 0.02, 2), m4(cx, y0 + seatY - 0.0325, cz, 0, ry));
  for (const sgn of [-1, 1]) {
    const ox = sgn * (len * 0.36);
    const px = cx + ox * c, pz = cz - ox * s;
    b.add('oakDark', bevelBoxGeo(0.07, seatY - 0.06, 0.3, 0.018, 2), m4(px, y0 + (seatY - 0.06) / 2, pz, 0, ry));
    b.add('oakDark', bevelBoxGeo(0.11, 0.05, 0.36, 0.016, 2), m4(px, y0 + 0.025, pz, 0, ry));
  }
  b.add('oakDark', logGeo(0.028, len * 0.72, 8), m4(cx, y0 + seatY * 0.42, cz, 0, ry, Math.PI / 2));
}

/** 벽부착 철제 벽등(등롱) — 벽면 (x,y,z) · 실내 법선 (nx,nz) · 밝은 유리 + 글로우 스프라이트 */
function addWallLantern(ctx, b, x, y, z, nx, nz, name = 'WallLantern', opts = {}) {
  const THREE = ctx.THREE;
  const parent = opts.parent || ctx.groups.main;
  const lx = x + nx * 0.34, lz = z + nz * 0.34, ly = y;
  const ry = Math.atan2(nx, nz);
  // 벽 판 + 곡선 팔
  b.add('iron', bevelBoxGeo(0.14, 0.26, 0.035, 0.012, 2), m4(x + nx * 0.02, y + 0.05, z + nz * 0.02, 0, ry));
  b.add('iron', cylMGeo(0.014, 0.014, 0.36, 7), m4(x + nx * 0.18, y + 0.14, z + nz * 0.18, 0, ry, Math.PI / 2));
  b.add('iron', torusGeo(0.055, 0.012, 6, 12, Math.PI * 0.9), m4(x + nx * 0.3, y + 0.08, z + nz * 0.3, 0, ry, -0.6));
  // 등롱 몸체 (4기둥 + 상판 + 지붕 + 꼭지 + 밑 꼭지)
  for (const ox of [-1, 1]) for (const oz of [-1, 1]) b.add('iron', bevelBoxGeo(0.022, 0.22, 0.022, 0.007, 1), m4(lx + ox * 0.075, ly, lz + oz * 0.075));
  b.add('iron', bevelBoxGeo(0.21, 0.035, 0.21, 0.012, 2), m4(lx, ly - 0.115, lz));
  b.add('iron', cylMGeo(0.03, 0.17, 0.1, 4), m4(lx, ly + 0.15, lz, 0, Math.PI / 4, 0));
  b.add('iron', sphereGeo(0.026, 7, 5), m4(lx, ly + 0.215, lz));
  b.add('iron', cylMGeo(0.014, 0.036, 0.045, 8), m4(lx, ly - 0.155, lz));
  // 발광 유리 + 스프라이트
  const glassMat = new THREE.MeshBasicMaterial({ color: 0xffc26a });
  glassMat.name = name + 'Glass';
  ctx.registry.mats.push(glassMat);
  const glass = new THREE.Mesh(boxM(0.13, 0.19, 0.13), glassMat);
  glass.position.set(lx, ly, lz);
  glass.name = name + 'Glass';
  parent.add(glass);
  const sm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffb264, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  sm.name = name + 'Glow';
  ctx.registry.mats.push(sm);
  const sp = new THREE.Sprite(sm);
  sp.position.set(lx, ly - 0.01, lz); sp.scale.set(0.86, 0.86, 1); sp.renderOrder = 4; sp.name = name + 'GlowSprite';
  parent.add(sp);
  const ph = lx * 1.7 + lz * 2.3 + ly;
  const marker = new THREE.Object3D();
  marker.name = name;
  marker.position.set(lx, ly, lz);
  parent.add(marker);
  ctx.updaters.push((dt, t) => {
    if (ctx.reducedMotion) return;
    const n = Math.sin(t * 7.9 + ph) * 0.5 + Math.sin(t * 13.3 + ph * 1.7) * 0.3 + Math.sin(t * 3.3 + ph) * 0.2;
    sm.opacity = 0.46 + n * 0.07;
    glassMat.color.setHex(0xffc26a).offsetHSL(0, 0, n * 0.04);
  });
  return { x: lx, y: ly, z: lz };
}

/** 사슬로 매단 철제 등롱 (천장 들보 (bx,by,bz) → 등롱 중심 (lx,ly,lz)) */
function addHangingLantern(ctx, b, bx, by, bz, lx, ly, lz, name = 'HangingLantern', opts = {}) {
  const THREE = ctx.THREE;
  // 사슬(고리 링크 8~10개) — 들보에서 등롱 지붕까지
  const links = opts.links || 9;
  for (let i = 0; i < links; i++) {
    const k = i / (links - 1);
    b.add('ironDark', torusGeo(0.032, 0.008, 5, 10), m4(bx + (lx - bx) * k, by + (ly + 0.26 - by) * k, bz + (lz - bz) * k, 0, (i % 2) * Math.PI / 2, 0));
  }
  b.add('iron', torusGeo(0.05, 0.013, 6, 14), m4(lx, ly + 0.275, lz));
  // 지붕 + 꼭지 + 4기둥 + 하판 + 밑 꼭지
  b.add('iron', cylMGeo(0.035, 0.21, 0.12, 12), m4(lx, ly + 0.185, lz));
  b.add('iron', sphereGeo(0.032, 8, 6), m4(lx, ly + 0.265, lz));
  for (const ox of [-1, 1]) for (const oz of [-1, 1]) b.add('iron', bevelBoxGeo(0.024, 0.25, 0.024, 0.008, 1), m4(lx + ox * 0.09, ly, lz + oz * 0.09));
  b.add('iron', bevelBoxGeo(0.25, 0.04, 0.25, 0.012, 2), m4(lx, ly - 0.14, lz));
  b.add('iron', cylMGeo(0.015, 0.04, 0.05, 8), m4(lx, ly - 0.175, lz));
  // 발광 유리 + 글로우
  const glassMat = new THREE.MeshBasicMaterial({ color: 0xffc26a });
  glassMat.name = name + 'Glass';
  ctx.registry.mats.push(glassMat);
  const glass = new THREE.Mesh(boxM(0.155, 0.22, 0.155), glassMat);
  glass.position.set(lx, ly, lz);
  glass.name = name + 'Glass';
  ctx.groups.main.add(glass);
  const sm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffb264, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  sm.name = name + 'Glow';
  ctx.registry.mats.push(sm);
  const sp = new THREE.Sprite(sm);
  sp.position.set(lx, ly - 0.01, lz); sp.scale.set(1.0, 1.0, 1); sp.renderOrder = 4; sp.name = name + 'GlowSprite';
  ctx.groups.main.add(sp);
  const ph = lx * 1.3 + lz * 1.9;
  const marker = new THREE.Object3D();
  marker.name = name;
  marker.position.set(lx, ly, lz);
  ctx.groups.main.add(marker);
  ctx.updaters.push((dt, t) => {
    if (ctx.reducedMotion) return;
    sm.opacity = 0.52 + Math.sin(t * 6.7 + ph) * 0.07;
  });
  return { x: lx, y: ly, z: lz };
}

/** 작은 불꿈 스프라이트 */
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

/* ═══════════════════════════════════════════════════════════════════════════
   1) 건축 — 기단 · 널빤지 바닥 · 반목조 벽(석조 하단 + 회반죽 상부 + 통나무 기둥) · 창문 · 출입문 · 천장 들보
   ═══════════════════════════════════════════════════════════════════════════ */
function wallFrame(side) {
  if (side === 'south') return { at: ROOM.maxZ, dir: 1, axis: 'x', uMin: -5.30, uMax: 5.30 };
  if (side === 'north') return { at: ROOM.minZ, dir: -1, axis: 'x', uMin: -5.30, uMax: 5.30 };
  if (side === 'east') return { at: ROOM.maxX, dir: 1, axis: 'z', uMin: -4.30, uMax: 4.30 };
  return { at: ROOM.minX, dir: -1, axis: 'z', uMin: -4.30, uMax: 4.30 };
}
function wallBoxAdd(b, F, key, du, dy, dn, u, y, n, bevel = 0.03, seg = 1) {
  if (F.axis === 'x') b.add(key, bevelBoxGeo(Math.max(0.01, du), Math.max(0.01, dy), Math.max(0.01, dn), bevel, seg), m4(u, y, F.at + n));
  else b.add(key, bevelBoxGeo(Math.max(0.01, dn), Math.max(0.01, dy), Math.max(0.01, du), bevel, seg), m4(F.at + n, y, u));
}
function stripSpans(uMin, uMax, cuts) {
  const sorted = cuts.slice().sort((a, b) => a.u0 - b.u0);
  const out = []; let cur = uMin;
  for (const c of sorted) {
    if (c.u0 > cur + 0.005) out.push({ u0: cur, u1: Math.min(c.u0, uMax) });
    cur = Math.max(cur, c.u1);
  }
  if (cur < uMax - 0.005) out.push({ u0: cur, u1: uMax });
  return out;
}

function addWindow(ctx, F, b, w, group) {
  const at = F.at, dir = F.dir, nin = -dir * 0.25;
  const u = w.u, h = w.y1 - w.y0, yc = (w.y0 + w.y1) / 2;
  const addB = (key, du, dy, dn, uu, yy, nn, bevel = 0.02, seg = 2) => wallBoxAdd(b, F, key, du, dy, dn, uu, yy, nn, bevel, seg);
  // 바깥 창틀(벽 두께를 채우는 깊은 목재)
  addB('oakDark', w.w + 0.28, 0.12, 0.52, u, w.y1 + 0.06, 0, 0.022, 2);
  addB('oakDark', w.w + 0.28, 0.13, 0.52, u, w.y0 - 0.065, 0, 0.022, 2);
  addB('oakDark', 0.13, h + 0.24, 0.52, u - w.w / 2 - 0.065, yc, 0, 0.022, 2);
  addB('oakDark', 0.13, h + 0.24, 0.52, u + w.w / 2 + 0.065, yc, 0, 0.022, 2);
  // 안쪽 창틀 마감 + 두툼한 창턱 선반
  addB('oak', w.w + 0.36, 0.07, 0.20, u, w.y0 - 0.035, nin - dir * 0.02, 0.02, 2);
  addB('oak', w.w + 0.30, 0.14, 0.10, u, w.y1 + 0.08, nin, 0.02, 2);
  addB('oak', 0.09, h + 0.12, 0.10, u - w.w / 2 - 0.065, yc, nin, 0.02, 2);
  addB('oak', 0.09, h + 0.12, 0.10, u + w.w / 2 + 0.065, yc, nin, 0.02, 2);
  addB('oakDark', w.w + 0.40, 0.09, 0.07, u, w.y0 - 0.10, nin - dir * 0.02, 0.018, 2);
  // 격자살 — 세로 1 · 가로 1 (2×2 창)
  addB('oakDark', 0.06, h, 0.07, u, yc, 0, 0.012, 2);
  addB('oakDark', w.w, 0.055, 0.07, u, yc, 0, 0.012, 2);
  // 유리 (발광 패널) — 양면
  const glass = new THREE_NS.Mesh(planeXYGeo(w.w, h), ctx.glassMat);
  if (F.axis === 'x') glass.position.set(u, yc, at - dir * 0.03);
  else { glass.position.set(at - dir * 0.03, yc, u); glass.rotation.y = Math.PI / 2; }
  glass.name = ctx.glassCount === 0 ? 'WindowGlass' : ('WindowGlass' + w.id);
  ctx.glassCount++;
  group.add(glass);
  return glass;
}

function addTimberPost(ctx, b, x, z, r = 0.15, y0 = 0, y1 = ROOM.height) {
  const { rng } = ctx;
  const h = y1 - y0;
  b.add('logA', logGeo(r, h, 12), m4(x, y0 + h / 2, z, 0, rng() * 6, 0));
  b.add('flagDark', cylMGeo(r * 1.55, r * 1.72, 0.24, 8), m4(x, y0 + 0.12, z));
  b.add('flagDark', bevelBoxGeo(r * 3.7, 0.09, r * 3.7, 0.03, 2), m4(x, y0 + 0.045, z));
  b.add('oakDark', torusGeo(r * 1.22, 0.026, 6, 16), m4(x, y0 + 0.28, z, Math.PI / 2, 0, 0));
}

function buildWall(ctx, side, openings) {
  const F = wallFrame(side);
  const b = ctx.wallB[side];
  const group = ctx.wallGroups[side];
  const top = ROOM.height;
  const solid = openings.slice().sort((a, b2) => a.u0 - b2.u0);

  /* 1) 하단 석조(베벨 판 + 기단 + 걸레받이) 0.08..1.18 — 문 개구부만 비운다 */
  const lowOpen = solid.filter(o => o.y0 < 1.15).map(o => ({ u0: o.u0, u1: o.u1 }));
  const lowSpans = stripSpans(F.uMin, F.uMax, lowOpen);
  let k = 0;
  for (const sp of lowSpans) {
    const len = sp.u1 - sp.u0; if (len < 0.06) continue;
    const mid = (sp.u0 + sp.u1) / 2;
    wallBoxAdd(b, F, 'plinth', len, 0.20, 0.56, mid, 0.11, -F.dir * 0.01, 0.04, 2);
    wallBoxAdd(b, F, k % 2 ? 'wainscot' : 'wainscotShade', len, 0.94, 0.50, mid, 0.66, -F.dir * 0.005, 0.04, 1);
    wallBoxAdd(b, F, 'oakDark', len, 0.085, 0.60, mid, 1.19, -F.dir * 0.01, 0.024, 2);
    k++;
  }
  // 하단벽 수직 참나무 띠장 (반목조 느낌)
  for (let u = F.uMin + 0.36; u < F.uMax - 0.22; u += 1.42) {
    if (u < F.uMin + 0.2 || u > F.uMax - 0.2) continue;
    if (lowOpen.some(o => u > o.u0 - 0.15 && u < o.u1 + 0.15)) continue;
    wallBoxAdd(b, F, 'oakDark', 0.075, 0.94, 0.54, u, 0.66, -F.dir * 0.012, 0.016, 2);
    wallBoxAdd(b, F, 'brass', 0.028, 0.028, 0.028, u, 1.02, -F.dir * 0.30, 0.008, 1);
    wallBoxAdd(b, F, 'brass', 0.028, 0.028, 0.028, u, 0.74, -F.dir * 0.30, 0.008, 1);
  }

  /* 2) 상부 회반죽 1.22..top — 개구부 둘레 분할 (베벨 판 + PBR 노멀) */
  const addPlaster = (u0, u1, y0, y1, key) => {
    if (u1 - u0 < 0.07 || y1 - y0 < 0.07) return;
    wallBoxAdd(b, F, key, u1 - u0, y1 - y0, 0.46, (u0 + u1) / 2, (y0 + y1) / 2, 0, 0.045, 1);
  };
  let cursor = F.uMin, pi = 0;
  for (const o of solid) {
    if (o.u0 > cursor + 0.01) addPlaster(cursor, Math.min(o.u0, F.uMax), 1.22, top, (pi++ % 2) ? 'plasterWarm' : 'plaster');
    if (o.y0 > 1.30) addPlaster(o.u0, o.u1, 1.26, o.y0 - 0.02, 'plasterWarm');
    if (o.y1 < top - 0.05) addPlaster(o.u0, o.u1, o.y1 + 0.02, top, 'plaster');
    cursor = Math.max(cursor, o.u1);
  }
  if (cursor < F.uMax - 0.01) addPlaster(cursor, F.uMax, 1.22, top, (pi++ % 2) ? 'plasterWarm' : 'plaster');

  /* 3) 창문 프레임 · 발광 유리 */
  for (const w of (ROOM.windows[side] || [])) addWindow(ctx, F, b, w, group);

  return F;
}

function buildDoor(ctx) {
  const { rng, M, mainB: B } = ctx;
  const EB = ctx.wallB.south;
  const F = wallFrame('south');
  const dx = ROOM.door.x, hw = ROOM.door.halfW, dh = ROOM.door.h, zAt = ROOM.maxZ;
  const zIn = zAt - 0.25; // 4.05
  // 문틀 기둥 · 상인방 · 문지방
  EB.add('oakDark', bevelBoxGeo(0.17, dh + 0.14, 0.56, 0.026, 2), m4(dx - hw - 0.075, (dh + 0.14) / 2, zAt));
  EB.add('oakDark', bevelBoxGeo(0.17, dh + 0.14, 0.56, 0.026, 2), m4(dx + hw + 0.075, (dh + 0.14) / 2, zAt));
  EB.add('oakDark', bevelBoxGeo(hw * 2 + 0.36, 0.18, 0.60, 0.028, 2), m4(dx, dh + 0.09, zAt));
  EB.add('oakDark', bevelBoxGeo(hw * 2 + 0.20, 0.06, 0.58, 0.02, 2), m4(dx, 0.04, zAt));
  // 안쪽 문틀 마감
  EB.add('oak', bevelBoxGeo(0.085, dh + 0.06, 0.11, 0.02, 2), m4(dx - hw - 0.05, dh / 2, zIn));
  EB.add('oak', bevelBoxGeo(0.085, dh + 0.06, 0.11, 0.02, 2), m4(dx + hw + 0.05, dh / 2, zIn));
  EB.add('oak', bevelBoxGeo(hw * 2 + 0.28, 0.12, 0.12, 0.02, 2), m4(dx, dh + 0.05, zIn));

  // 두 짝 문 (세로 널빤지 3장씩) — 안쪽 면 z = 4.085
  const leafW = hw - 0.025; // 0.775
  const leafZ = zAt - 0.035;
  for (const sgn of [-1, 1]) {
    const cx = dx + sgn * (leafW / 2 + 0.012);
    const keys = ['oak', 'oakDark', 'oakPale'];
    for (let i = 0; i < 3; i++) {
      const pw = leafW / 3 - 0.012;
      const px = cx - leafW / 2 + leafW / 6 + i * (leafW / 3);
      EB.add(keys[(i + (sgn > 0 ? 1 : 0)) % 3], bevelBoxGeo(pw, dh - 0.06, 0.075, 0.018, 2), m4(px, dh / 2 - 0.01, leafZ), [rng() * 3, rng() * 3, 1, 1]);
    }
    // 가로 띠장 2줄 + 철제 경첩 띠 + 황동 못
    for (const yy of [0.46, 1.86]) {
      EB.add('oakDark', bevelBoxGeo(leafW - 0.03, 0.15, 0.05, 0.018, 2), m4(cx, yy, leafZ - 0.055));
      EB.add('iron', bevelBoxGeo(leafW * 0.66, 0.085, 0.022, 0.008, 1), m4(cx + sgn * leaflessOffset(0.08), yy, leafZ - 0.082));
      EB.add('iron', cylMGeo(0.028, 0.028, 0.13, 10), m4(dx + sgn * (hw - 0.02), yy, leafZ - 0.04));
      for (let i = 0; i < 4; i++) EB.add('brass', sphereGeo(0.013, 6, 5), m4(cx - leafW * 0.32 + i * leafW * 0.21, yy, leafZ - 0.092));
    }
    // 철제 고리 손잡이 + 백플레이트
    EB.add('iron', bevelBoxGeo(0.10, 0.2, 0.028, 0.012, 2), m4(dx + sgn * 0.14, 1.12, leafZ - 0.062));
    EB.add('iron', torusGeo(0.066, 0.015, 7, 16), m4(dx + sgn * 0.14, 1.07, leafZ - 0.105, 0, 0, 0));
    EB.add('iron', sphereGeo(0.026, 8, 6), m4(dx + sgn * 0.14, 1.165, leafZ - 0.062));
    // 못 장식 줄
    for (let i = 0; i < 3; i++) EB.add('ironDark', sphereGeo(0.013, 6, 5), m4(cx - leafW * 0.3 + i * leafW * 0.3, dh - 0.12, leafZ - 0.04));
  }

  /* ── 문턱 발광 매트 (바닥) — 화살표가 바깥(+Z)을 가리킨다 ── */
  const matMesh = new THREE_NS.Mesh(planeXZGeo(0.92, 1.42), M.mat);
  matMesh.position.set(dx, 0.017, 3.54);
  matMesh.rotation.y = -Math.PI / 2;
  matMesh.receiveShadow = true;
  matMesh.name = 'ThresholdMat';
  ctx.groups.main.add(matMesh);
  ctx.matMesh = matMesh;
  // 문틈 빛줄 + 문 앞 빛웅덩이
  const leakMat = new THREE_NS.MeshBasicMaterial({ color: 0xffb45e, transparent: true, opacity: 0.7, toneMapped: false });
  leakMat.name = 'doorLeak';
  ctx.registry.mats.push(leakMat);
  const leak = new THREE_NS.Mesh(boxM(1.36, 0.022, 0.035), leakMat);
  leak.position.set(dx, 0.075, zIn - 0.02);
  leak.name = 'DoorLeak';
  ctx.groups.main.add(leak);
  ctx.doorLeakMat = leakMat;
  const poolMat = new THREE_NS.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffb45e, transparent: true, opacity: 0.32, blending: THREE_NS.AdditiveBlending, depthWrite: false });
  poolMat.name = 'doorGlowPool';
  ctx.registry.mats.push(poolMat);
  const pool = new THREE_NS.Mesh(planeXZGeo(1.9, 1.15), poolMat);
  pool.position.set(dx, 0.021, 3.55);
  pool.renderOrder = 3;
  pool.name = 'DoorGlowPool';
  ctx.groups.main.add(pool);
  ctx.doorPoolMat = poolMat;

  /* ── 문 위 「잿빛 멧돼지」 간판 (안쪽 벽면 z=4.05 앞) ── */
  {
    const sy = 2.94, sz = zIn - 0.075;
    const SG = new THREE_NS.Group();
    SG.name = 'TavernBoarSign';
    const sb = createBatch(M);
    sb.add('oakDark', bevelBoxGeo(1.02, 0.76, 0.07, 0.03, 2), m4(dx, sy, sz + 0.02));
    sb.add('oak', bevelBoxGeo(0.90, 0.64, 0.03, 0.02, 2), m4(dx, sy, sz - 0.025));
    // 위 철제 걸이 봉 + 사슬
    sb.add('iron', cylMGeo(0.016, 0.016, 1.3, 8), m4(dx, sy + 0.48, zIn - 0.06, 0, 0, Math.PI / 2));
    for (const ox of [-0.36, 0.36]) {
      sb.add('iron', torusGeo(0.03, 0.008, 5, 10), m4(dx + ox, sy + 0.44, zIn - 0.06));
      sb.add('iron', torusGeo(0.03, 0.008, 5, 10), m4(dx + ox, sy + 0.40, zIn - 0.06, 0, Math.PI / 2, 0));
    }
    for (const [bx, by] of [[-0.42, -0.30], [0.42, -0.30], [-0.42, 0.30], [0.42, 0.30]]) sb.add('brass', sphereGeo(0.02, 7, 5), m4(dx + bx, sy + by, sz - 0.04));
    sb.flush(SG, 'sign');
    // 문장면 (앞면 -Z 를 본다)
    const crestGeo = new THREE_NS.PlaneGeometry(0.80, 0.56);
    const crest = new THREE_NS.Mesh(crestGeo, M.heraldry);
    crest.position.set(dx, sy, sz - 0.046);
    crest.rotation.y = Math.PI;
    crest.name = 'TavernBoarCrest';
    SG.add(crest);
    ctx.groups.main.add(SG);
    ctx.signGroup = SG;
  }
}
function leaflessOffset(v) { return v; }

function buildCeiling(ctx) {
  const { rng } = ctx;
  const CB = ctx.ceilB;
  // 상부 도리 (벽 상단을 감싸는 통나무)
  for (const z of [-4.20, 4.20]) {
    CB.add('logDark', logGeo(0.16, 10.86, 12), m4(0, 5.30, z, 0, 0, Math.PI / 2));
    CB.add('logEnd', discGeo(0.16, 12), m4(5.44, 5.30, z, 0, Math.PI / 2, rng() * 6));
    CB.add('logEnd', discGeo(0.16, 12), m4(-5.44, 5.30, z, 0, -Math.PI / 2, rng() * 6));
  }
  for (const x of [-5.20, 5.20]) {
    CB.add('logDark', logGeo(0.16, 8.82, 12), m4(x, 5.30, 0, Math.PI / 2, 0, 0));
    CB.add('logEnd', discGeo(0.16, 12), m4(x, 5.30, 4.42, 0, 0, rng() * 6));
    CB.add('logEnd', discGeo(0.16, 12), m4(x, 5.30, -4.42, 0, Math.PI, rng() * 6));
  }
  // 서까래 9개 (남북 방향)
  for (const x of [-4.8, -3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6, 4.8]) {
    CB.add('oakDark', logGeo(0.10, 9.0, 10), m4(x, 5.46, 0, Math.PI / 2, 0, 0));
    CB.add('logEnd', discGeo(0.10, 10), m4(x, 5.46, 4.51, 0, 0, rng() * 6));
    CB.add('logEnd', discGeo(0.10, 10), m4(x, 5.46, -4.51, 0, Math.PI, rng() * 6));
  }
  // 가로대(타이빔) 2개 + 도리 1개 — 샹들리에·다락 등롱을 매다는 자리
  for (const z of [-2.65, 1.35]) {
    CB.add('oak', logGeo(0.13, 10.72, 12), m4(0, 5.14, z, 0, 0, Math.PI / 2));
    CB.add('logEnd', discGeo(0.13, 12), m4(5.37, 5.14, z, 0, Math.PI / 2, rng() * 6));
    CB.add('logEnd', discGeo(0.13, 12), m4(-5.37, 5.14, z, 0, -Math.PI / 2, rng() * 6));
    for (const sx of [-1, 1]) {
      CB.add('oakDark', bevelBoxGeo(0.10, 0.56, 0.10, 0.022, 2), m4(sx * 4.72, 4.95, z, 0, 0, sx * 0.62));
      CB.add('oakDark', bevelBoxGeo(0.12, 0.12, 0.26, 0.022, 2), m4(sx * 4.92, 5.06, z));
    }
  }
  CB.add('oak', logGeo(0.085, 10.9, 10), m4(0, 5.62, -0.65, 0, 0, Math.PI / 2));
  CB.add('logEnd', discGeo(0.085, 10), m4(5.46, 5.62, -0.65, 0, Math.PI / 2, rng() * 6));
  CB.add('logEnd', discGeo(0.085, 10), m4(-5.46, 5.62, -0.65, 0, -Math.PI / 2, rng() * 6));
}

function buildArchitecture(ctx) {
  const { rng, M, mainB: B } = ctx;
  const win = ROOM.windows;

  /* ── 기단 석조 + 바닥 밑판 + 주변 디오라마 바닥(검은 허공 방지) ── */
  B.add('flagDark', bevelBoxGeo(12.30, 0.34, 10.30, 0.05, 2), m4(0, -0.235, 0));
  B.add('stoneCore', bevelBoxGeo(12.56, 0.10, 10.56, 0.03), m4(0, -0.44, 0));
  B.add('underFloor', boxM(10.56, 0.05, 8.56), m4(0, -0.058, 0));
  {
    const bg = new THREE_NS.CircleGeometry(14.6, 56);
    bg.rotateX(-Math.PI / 2);
    B.add('backdrop', bg, m4(0, -0.492, 0));
  }

  /* ── 1층 널빤지 바닥 — 28줄 × 4조각(엇갈린 이음), 판마다 톤·결 방향 이동 ── */
  const rows = 28, zStart = -4.08, rowW = 8.16 / rows;
  for (let r = 0; r < rows; r++) {
    const zc = zStart + r * rowW;
    const wPlank = rowW - 0.010;
    const j = r % 2 === 0
      ? [-5.24, -2.75 + (rng() - 0.5) * 0.5, 0.25 + (rng() - 0.5) * 0.5, 2.85 + (rng() - 0.5) * 0.5, 5.24]
      : [-5.24, -3.85 + (rng() - 0.5) * 0.5, -0.85 + (rng() - 0.5) * 0.5, 1.95 + (rng() - 0.5) * 0.5, 5.24];
    for (let s = 0; s < 4; s++) {
      const xa = j[s] + (s > 0 ? 0.006 : 0), xb = j[s + 1] - (s < 3 ? 0.006 : 0);
      const w = xb - xa;
      if (w < 0.15) continue;
      const key = ['floorA', 'floorB', 'floorC', 'floorD'][(r * 3 + s * 2 + (rng() < 0.5 ? 1 : 0)) % 4];
      const yTop = (rng() - 0.5) * 0.003;
      B.add(key, boxM(w, 0.06, wPlank), m4((xa + xb) / 2, yTop - 0.03, zc + rowW / 2), [rng() * 4, rng() * 4, 1, 1]);
    }
  }

  /* ── 벽 4면 — 남 벽은 출입문 + 창 5개, 나머지는 창만 ── */
  const southOpen = [
    { u0: ROOM.door.x - ROOM.door.halfW, u1: ROOM.door.x + ROOM.door.halfW, y0: 0, y1: ROOM.door.h },
    ...win.south.map(w => ({ u0: w.u - w.w / 2, u1: w.u + w.w / 2, y0: w.y0, y1: w.y1 }))
  ];
  buildWall(ctx, 'south', southOpen);
  buildWall(ctx, 'north', win.north.map(w => ({ u0: w.u - w.w / 2, u1: w.u + w.w / 2, y0: w.y0, y1: w.y1 })));
  buildWall(ctx, 'west', win.west.map(w => ({ u0: w.u - w.w / 2, u1: w.u + w.w / 2, y0: w.y0, y1: w.y1 })));
  buildWall(ctx, 'east', win.east.map(w => ({ u0: w.u - w.w / 2, u1: w.u + w.w / 2, y0: w.y0, y1: w.y1 })));

  /* ── 통나무 기둥 (모서리 + 벽면 간격) ── */
  const S = ctx.wallB.south, N = ctx.wallB.north, E = ctx.wallB.east, W = ctx.wallB.west;
  addTimberPost(ctx, S, -4.93, 3.93, 0.17); addTimberPost(ctx, S, 4.93, 3.93, 0.17);
  addTimberPost(ctx, S, -1.92, 3.95, 0.15); addTimberPost(ctx, S, 2.62, 3.95, 0.15);
  addTimberPost(ctx, N, -4.93, -3.93, 0.17); addTimberPost(ctx, N, 4.93, -3.93, 0.17);
  addTimberPost(ctx, N, -4.18, -3.96, 0.15);
  addTimberPost(ctx, W, -4.93, -3.93, 0.17); addTimberPost(ctx, W, -4.93, 3.93, 0.17);
  addTimberPost(ctx, W, -4.97, -1.45, 0.15); addTimberPost(ctx, W, -4.97, 1.45, 0.15);
  addTimberPost(ctx, E, 4.93, 3.93, 0.17); addTimberPost(ctx, E, 4.93, -3.93, 0.17);
  addTimberPost(ctx, E, 4.97, 3.55, 0.15); addTimberPost(ctx, E, 4.97, -3.55, 0.15);

  buildDoor(ctx);
  buildCeiling(ctx);
}

/* ═══════════════════════════════════════════════════════════════════════════
   2) 서벽 대형 강돌 벽난로 — 아치 화구 · 3겹 GLSL 불꽃 · 무쇠 그릴 · 가마솥 · 장작 · 맨틀 소품 · 멧돼지 문장
   ═══════════════════════════════════════════════════════════════════════════ */
function buildHearth(ctx) {
  const { M, rng, mainB: B } = ctx;
  const THREE = ctx.THREE;
  const hx = -4.90;        // 화구 중심 x
  const fireX = -4.86;     // 불꽃 중심 x
  const frontX = -4.54;    // 앞면 클래딩 기준면

  /* ── 화덕 바닥 판석 + 앞 부뚜막 단 ── */
  B.add('flag', bevelBoxGeo(0.90, 0.14, 2.52, 0.03, 2), m4(-4.86, 0.07, 0));
  B.add('flag', slabGeo(0.72, 2.30, 0.06, 0.05, 0.018, 2), m4(-4.08, 0.03, 0));
  B.add('flagDark', slabGeo(0.66, 1.46, 0.025, 0.03, 0.01, 1), m4(-4.96, 0.152, 0));

  /* ── 좌·우 돌 기둥 코어 (안쪽 개구부 z -0.82..0.82) ── */
  for (const cz of [-1.04, 1.04]) B.add('stoneCore', boxM(0.72, 1.32, 0.42, 1), m4(-4.90, 0.80, cz));
  /* ── 화덕 내부 그을린 돌 (뒤·좌·우·천정) ── */
  B.add('soot', boxM(0.10, 1.24, 1.52, 1), m4(-5.28, 0.76, 0));
  B.add('soot', boxM(0.64, 1.24, 0.07, 1), m4(-4.95, 0.76, -0.80));
  B.add('soot', boxM(0.64, 1.24, 0.07, 1), m4(-4.95, 0.76, 0.80));
  B.add('soot', boxM(0.68, 0.08, 1.56, 1), m4(-4.95, 1.345, 0));

  /* ── 화덕 상부 돌벽(굴뚝 가슴) 코어 + 위쪽 굴뚝대 ── */
  B.add('stoneCore', boxM(0.66, 0.46, 2.02, 1), m4(-4.86, 1.52, 0));
  B.add('stoneCore', boxM(0.58, 3.72, 1.92, 1), m4(-4.84, 3.76, 0));
  B.add('flagDark', bevelBoxGeo(0.72, 0.08, 2.08, 0.025, 2), m4(-4.84, 5.64, 0));
  // 지붕 위로 솟은 굴뚝대 + 돌갓 + 테라코타 굴뚝관
  B.add('stoneCore', boxM(0.62, 0.82, 1.20, 1), m4(-4.84, 6.09, 0));
  B.add('flagDark', bevelBoxGeo(0.78, 0.09, 1.36, 0.025, 2), m4(-4.84, 6.545, 0));
  B.add('clayDark', cylMGeo(0.17, 0.14, 0.32, 12), m4(-4.84, 6.75, 0));
  B.add('clayDark', cylMGeo(0.19, 0.19, 0.05, 12), m4(-4.84, 6.93, 0));
  B.add('char', cylMGeo(0.13, 0.13, 0.02, 10), m4(-4.84, 6.955, 0));

  /* ── 강돌(riverstone) 입체 클래딩 — 앞면(+X)에 실제 둥근 돌을 줄지어 얹는다 ── */
  const stoneKeys = ['stoneA', 'stoneB', 'stoneC', 'stoneD'];
  function cladFaceX(u0, u1, y0, y1, at, dir) {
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
        B.add(key, geo, m4(at + dir * dOff, cy, cu, (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.45, spin, 0.15 + rng() * 0.05, rowH * 0.96, w * 1.03), uvS);
        p += w + 0.012;
      }
      y += rowH + 0.01;
    }
  }
  cladFaceX(-1.25, -0.83, 0.165, 1.445, frontX, 1);   // 왼쪽 기둥 앞면
  cladFaceX(0.83, 1.25, 0.165, 1.445, frontX, 1);     // 오른쪽 기둥 앞면
  cladFaceX(-0.96, 0.96, 1.84, 3.30, -4.55, 1);       // 굴뚝 가슴 앞면(맨틀 위)
  cladFaceX(-1.25, -0.84, 0.165, 1.445, -4.62, 0);    // (옆면 방향 보강)
  // 윗쪽 가슴 벽돌 줄무늬 마감(위로 갈수록 절제)
  B.add('wainscotShade', bevelBoxGeo(0.05, 1.36, 1.52, 0.02, 1), m4(-4.565, 3.98, 0));

  /* ── 화구 아치 · 곡석 문설주 (z-y 평면) ── */
  for (const cz of [-0.86, 0.86]) B.add('flagDark', bevelBoxGeo(0.22, 1.16, 0.125, 0.024, 2), m4(-4.50, 0.74, cz));
  const AR = 9;
  for (let i = 0; i < AR; i++) {
    const a = lerp(0.07, 0.93, i / (AR - 1)) * Math.PI;
    const pz = Math.cos(a) * 0.72, py = 1.30 + Math.sin(a) * 0.145;
    const key = i === Math.floor(AR / 2) ? 'flag' : (i % 2 ? 'flagDark' : 'flag');
    const sw = i === Math.floor(AR / 2) ? 0.195 : 0.16;
    B.add(key, bevelBoxGeo(0.235, 0.17, sw, 0.022, 2), m4(-4.50, py, pz, Math.PI / 2 - a, 0, 0));
  }
  B.add('brass', bevelBoxGeo(0.022, 0.075, 0.075, 0.008, 2), m4(-4.37, 1.455, 0, 0, Math.PI / 4, 0));

  /* ── 맨틀(두꺼운 참나무 들보 + 선반 + 곡면 버팀대) ── */
  B.add('oak', bevelBoxGeo(0.80, 0.17, 2.88, 0.035, 2), m4(-4.68, 1.66, 0));
  B.add('oak', slabGeo(0.76, 2.84, 0.055, 0.035, 0.016, 2), m4(-4.70, 1.775, 0));
  for (const sz of [-1, 1]) {
    B.add('oakDark', bevelBoxGeo(0.36, 0.22, 0.15, 0.03, 2), m4(-4.46, 1.48, sz * 1.12));
    B.add('oakDark', bevelBoxGeo(0.14, 0.11, 0.11, 0.025, 2), m4(-4.33, 1.58, sz * 1.2));
  }
  for (const sz of [-1, 1]) {
    B.add('iron', bevelBoxGeo(0.05, 0.2, 0.03, 0.01), m4(-4.30, 1.48, sz * 0.58));
    B.add('iron', torusGeo(0.05, 0.012, 6, 12, Math.PI * 1.2), m4(-4.3, 1.49, sz * 0.58, 0, 0, -0.5));
  }

  /* ── 맨틀 위 소품 (선반 상단 y = 1.803) ── */
  const my = 1.803;
  const cL = addCandleStick(ctx, B, -4.72, my, -1.20, 1.08);
  addFlameSprite(ctx, cL.flameX, cL.flameY, cL.flameZ, 0.09, 0xffd27a);
  const cR = addCandleStick(ctx, B, -4.72, my, 1.18, 0.92);
  addFlameSprite(ctx, cR.flameX, cR.flameY, cR.flameZ, 0.08, 0xffd27a);
  // 테라코타 물주전자
  const jug = latheGeo([[0, 0], [0.06, 0.006], [0.1, 0.075], [0.096, 0.145], [0.062, 0.19], [0.05, 0.225], [0.068, 0.245], [0.05, 0.245]], 14);
  B.add('clay', jug, m4(-4.72, my, -0.86, 0, 0.4, 0, 0.95, 0.95, 0.95));
  B.add('clay', torusGeo(0.058, 0.013, 6, 12, Math.PI * 1.1), m4(-4.62, my + 0.13, -0.86, 0, 0.4, -0.45));
  // 책 두 권 + 그릇 + 사과
  addBook(ctx, B, -4.7, my, 0.86, 0.25, 0.33, 0.05, 0.3, 'leather');
  addBook(ctx, B, -4.68, my + 0.05, 0.87, 0.21, 0.28, 0.044, -0.12, 'clothRed');
  addBowl(ctx, B, -4.72, my, -0.52, 0.12, 'oakDark', 'fruit');
  // 여관 마스코트 — 작은 잿빛 멧돼지 조각상 (멧돼지가 손님을 맞는다)
  {
    const zx = -4.70, zz = 0.36, zy = my;
    B.add('oakDark', slabGeo(0.26, 0.18, 0.035, 0.03, 0.01, 2), m4(zx, zy + 0.017, zz));
    B.add('pewter', sphereGeo(1, 12, 8), m4(zx, zy + 0.145, zz, 0, 0, 0, 0.145, 0.085, 0.095));
    B.add('pewter', sphereGeo(1, 10, 7), m4(zx + 0.11, zy + 0.16, zz, 0, 0, 0, 0.062, 0.055, 0.06));
    B.add('pewter', cylMGeo(0.038, 0.045, 0.05, 10), m4(zx + 0.175, zy + 0.15, zz, 0, 0, Math.PI / 2));
    B.add('brass', cylMGeo(0.008, 0.012, 0.05, 6), m4(zx + 0.16, zy + 0.122, zz + 0.028, 0.25, 0, 0.6));
    B.add('brass', cylMGeo(0.008, 0.012, 0.05, 6), m4(zx + 0.16, zy + 0.122, zz - 0.028, -0.25, 0, 0.6));
    B.add('char', sphereGeo(0.01, 6, 4), m4(zx + 0.13, zy + 0.18, zz + 0.038));
    B.add('char', sphereGeo(0.01, 6, 4), m4(zx + 0.13, zy + 0.18, zz - 0.038));
    for (const [ox, oz] of [[-0.09, 0.035], [-0.08, -0.045], [0.06, 0.04], [0.07, -0.04]]) B.add('pewter', cylMGeo(0.022, 0.018, 0.075, 7), m4(zx + ox, zy + 0.08, zz + oz));
    B.add('ironDark', torusGeo(0.018, 0.006, 5, 8, Math.PI * 1.4), m4(zx - 0.15, zy + 0.17, zz, 0, 0, 0.4));
  }

  /* ── 화덕 안: 숯·재·장작 4토막·불씨 금·무쇠 그릴·불판·가마솥 ── */
  B.add('ash', sphereGeo(0.5, 10, 6), m4(-4.95, 0.155, 0, 0, 0, 0, 0.62, 0.11, 1.15));
  const charLogs = [
    [-4.90, 0.215, -0.04, 0.07, 0.86, 0.06, 0.10],
    [-4.98, 0.225, 0.08, 0.065, 0.80, -0.08, -0.15],
    [-4.84, 0.335, 0.02, 0.06, 0.82, 0.14, 0.35],
    [-4.72, 0.30, 0.38, 0.07, 0.60, -0.5, 0.12]
  ];
  for (const [lx, ly, lz, lr, ll, tiltZ, ry] of charLogs) {
    B.add('char', logGeo(lr, ll, 8), m4(lx, ly, lz, Math.PI / 2 + tiltZ, ry, 0));
  }
  // 숨쉬는 불씨 금
  B.add('ember', boxM(0.036, 0.018, 0.34), m4(-4.92, 0.288, -0.16, 0, 0, 0.04));
  B.add('ember', boxM(0.034, 0.018, 0.30), m4(-4.86, 0.294, 0.12, 0, 0, -0.05));
  B.add('ember', boxM(0.03, 0.016, 0.26), m4(-4.90, 0.40, -0.04, 0, 0, 0.1));
  // 숯·불씨 돌밭
  for (let i = 0; i < 12; i++) {
    const ez = (rng() - 0.5) * 1.3, ex = -4.92 + (rng() - 0.5) * 0.5;
    B.add(i % 3 === 0 ? 'char' : 'ember', icoGeo(0.5, 0), m4(ex, 0.175, ez, rng(), rng() * 6, rng(), 0.11 + rng() * 0.04, 0.075, 0.15 + rng() * 0.06));
  }
  // 무쇠 그릴 (화구 앞 낮은 철제 바구니 격자)
  for (let i = 0; i < 5; i++) B.add('iron', cylMGeo(0.011, 0.011, 1.34, 6), m4(-4.620, 0.20 + i * 0.085, 0, Math.PI / 2, 0, 0));
  for (const cz of [-0.67, 0, 0.67]) B.add('iron', cylMGeo(0.012, 0.012, 0.5, 6), m4(-4.62, 0.36, cz));
  for (const cz of [-0.67, 0.67]) B.add('iron', bevelBoxGeo(0.04, 0.06, 0.16, 0.012, 1), m4(-4.62, 0.15, cz));
  // 무쇠 불판(반사판) + 화덕 뒤 고리
  B.add('ironDark', bevelBoxGeo(0.03, 0.56, 0.6, 0.014, 2), m4(-5.205, 0.85, 0, 0, 0, 0));
  B.add('iron', torusGeo(0.085, 0.012, 6, 18), m4(-5.17, 0.85, 0, 0, Math.PI / 2, 0));

  /* ── 3겹 노이즈 GLSL 화염 (viewer-vfx.html 그대로 · 크기 0.60) ── */
  const flame = makeFlameStack(THREE, 0.60);
  flame.group.position.set(fireX, 0.34, 0);
  flame.group.rotation.y = Math.PI / 2;
  ctx.groups.main.add(flame.group);
  ctx.flameMats = flame.mats;

  /* ── 화덕 입구 앞 가산 빛웅덩이 ── */
  const glowMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xff8a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  glowMat.name = 'hearthGlow';
  ctx.registry.mats.push(glowMat);
  const glowPlane = new THREE_NS.Mesh(planeXZGeo(1.02, 1.5), glowMat);
  glowPlane.position.set(-4.18, 0.072, 0);
  glowPlane.renderOrder = 2;
  glowPlane.name = 'HearthFloorGlow';
  ctx.groups.main.add(glowPlane);
  ctx.hearthGlowMat = glowMat;

  /* ── 불티(엠버) Points — 화덕 안에서 피어올라 사라진다 ── */
  const EN = 44;
  {
    const pos = new Float32Array(EN * 3);
    const data = [];
    for (let i = 0; i < EN; i++) {
      const life = 1.1 + rng() * 1.9;
      data.push({ life, age: rng() * life, dx: (rng() - 0.5) * 0.44, dz: (rng() - 0.5) * 1.0, vy: 0.35 + rng() * 0.6, ph: rng() * 6.28, sw: 0.05 + rng() * 0.09 });
    }
    for (let i = 0; i < EN; i++) { const d = data[i]; pos[i * 3] = fireX + d.dx; pos[i * 3 + 1] = 0.36; pos[i * 3 + 2] = d.dz; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: ctx.T.glow, color: 0xffa24a, size: 0.055, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    mat.name = 'embers';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 3; pts.name = 'HearthEmbers';
    ctx.groups.main.add(pts);
    ctx.emberFx = { geo, mat, data, hx: fireX };
  }

  /* ── 굴뚝 연기 — 아주 옅은 갈색 연기 뭉치가 위로 피어오른다 ── */
  const SN = 14;
  {
    const pos = new Float32Array(SN * 3);
    const data = [];
    for (let i = 0; i < SN; i++) {
      const life = 3.2 + rng() * 2.2;
      data.push({ life, age: rng() * life, dx: (rng() - 0.5) * 0.24, dz: (rng() - 0.5) * 0.22, rise: 1.4 + rng() * 0.8, drift: 0.12 + rng() * 0.22, ph: rng() * 6.28 });
    }
    for (let i = 0; i < SN; i++) { pos[i * 3] = -4.84; pos[i * 3 + 1] = 6.98; pos[i * 3 + 2] = 0; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: ctx.T.smoke, color: 0xcdbcab, size: 0.72, sizeAttenuation: true, transparent: true, opacity: 0.28, depthWrite: false });
    mat.name = 'chimneySmoke';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 2; pts.name = 'ChimneySmoke';
    ctx.groups.main.add(pts);
    ctx.smokeFx = { geo, mat, data, hx: -4.84 };
  }

  /* ── 무쇠 크레인 + 사슬 + 매다는 가마솥 (화구 남쪽 절반 — '요리' 상호작용) ── */
  {
    const cz = 0.46, cx = -4.66, cy = 0.66;
    B.add('iron', cylMGeo(0.022, 0.022, 1.02, 8), m4(-4.60, 0.68, 0.72));
    B.add('iron', torusGeo(0.035, 0.011, 6, 12), m4(-4.60, 0.52, 0.72, Math.PI / 2, 0, 0));
    B.add('iron', torusGeo(0.035, 0.011, 6, 12), m4(-4.60, 1.08, 0.72, Math.PI / 2, 0, 0));
    B.add('iron', cylMGeo(0.02, 0.02, 0.40, 8), m4(-4.78, 1.20, 0.72, 0, 0, Math.PI / 2));
    for (let i = 0; i < 4; i++) B.add('ironDark', torusGeo(0.022, 0.0065, 5, 10), m4(cx, 1.14 - i * 0.052, cz, 0, (i % 2) * Math.PI / 2, 0));
    const pot = latheGeo([[0.0, 0.0], [0.075, 0.008], [0.125, 0.05], [0.155, 0.105], [0.148, 0.155], [0.13, 0.178], [0.146, 0.19], [0.13, 0.19], [0.124, 0.17]], 16);
    B.add('iron', pot, m4(cx, cy - 0.02, cz, 0, 0, 0, 1.0, 1.0, 1.0));
    B.add('iron', torusGeo(0.148, 0.012, 6, 20, Math.PI), m4(cx, cy + 0.17, cz));
    B.add('iron', torusGeo(0.04, 0.01, 6, 12, Math.PI), m4(cx + 0.09, cy + 0.165, cz, 0, 0, -1.1));
    // 스튜 표면 (김이 오르는 호박빛)
    B.add('ale', cylMGeo(0.132, 0.132, 0.01, 14), m4(cx, cy + 0.145, cz));
  }

  /* ── 화덕 옆 장작 선반(남쪽 기둥 옆) + 장작 4단 피라미드 + 떨어진 장작 ── */
  {
    const rackX = -4.92, rz0 = 1.36, rz1 = 3.10;
    // 옆판 2 + 바닥 장선 + 앞 지지나무
    for (const sz of [rz0, rz1]) {
      B.add('oakDark', bevelBoxGeo(0.46, 0.74, 0.055, 0.018, 2), m4(rackX, 0.37, sz));
      B.add('oakDark', bevelBoxGeo(0.50, 0.06, 0.07, 0.02, 2), m4(rackX, 0.76, sz));
    }
    B.add('oakDark', bevelBoxGeo(0.46, 0.05, 1.80, 0.018, 2), m4(rackX, 0.03, (rz0 + rz1) / 2));
    B.add('oak', logGeo(0.034, 1.74, 8), m4(rackX + 0.24, 0.26, (rz0 + rz1) / 2, Math.PI / 2, 0, 0));
    const rowsDef = [[5, 0.155], [4, 0.305], [3, 0.45], [2, 0.59]];
    for (let r = 0; r < rowsDef.length; r++) {
      const [n, y] = rowsDef[r];
      const span = 1.5 - r * 0.16;
      for (let i = 0; i < n; i++) {
        const lz = (rz0 + 0.14) + (n > 1 ? (i / (n - 1)) * span : span / 2) + (rng() - 0.5) * 0.03;
        const lr = 0.068 + rng() * 0.022, ll = 0.42 + rng() * 0.03;
        const lx = rackX + (rng() - 0.5) * 0.025;
        B.add(r % 2 ? 'oak' : 'oakPale', logGeo(lr, ll, 10), m4(lx, y, lz, 0, 0, Math.PI / 2));
        B.add('logEnd', discGeo(lr * 0.99, 10), m4(lx + ll / 2 + 0.002, y, lz, 0, Math.PI / 2, rng() * 6.28));
      }
    }
    // 바닥에 떨어진 장작 두 개
    B.add('oak', logGeo(0.072, 0.52, 10), m4(-4.2, 0.075, 1.55, 0, 0.5, Math.PI / 2));
    B.add('logEnd', discGeo(0.072, 10), m4(-3.97, 0.075, 1.67, 0, Math.PI / 2, rng() * 6));
    B.add('oakPale', logGeo(0.066, 0.48, 10), m4(-4.26, 0.068, 1.34, 0, -0.35, Math.PI / 2));
    B.add('logEnd', discGeo(0.066, 10), m4(-4.03, 0.068, 1.25, 0, Math.PI / 2, rng() * 6));
  }

  /* ── 화덕 옆 쇠 붓·삽 (북쪽 기둥 옆) + 버드나무 장작 바구니 ── */
  {
    B.add('iron', cylMGeo(0.013, 0.013, 0.98, 6), m4(-4.26, 0.52, -1.5, 0, 0, -0.22));
    B.add('iron', torusGeo(0.042, 0.011, 6, 12), m4(-4.34, 1.02, -1.5, Math.PI / 2, 0, 0));
    B.add('iron', cylMGeo(0.012, 0.012, 0.86, 6), m4(-4.18, 0.48, -1.42, 0, 0, -0.22));
    B.add('iron', bevelBoxGeo(0.125, 0.17, 0.014, 0.008, 2), m4(-4.11, 0.12, -1.42, 0, 0, -0.22));
    B.add('iron', torusGeo(0.04, 0.011, 6, 12), m4(-4.26, 0.93, -1.42, Math.PI / 2, 0, 0));
    // 버드나무 장작 바구니
    const bk = latheGeo([[0.0, 0], [0.12, 0], [0.145, 0.03], [0.16, 0.2], [0.152, 0.235], [0.138, 0.235], [0.146, 0.2], [0.132, 0.04]], 14);
    B.add('oakPale', bk, m4(-4.62, 0.0, -1.78));
    B.add('ironDark', torusGeo(0.152, 0.012, 6, 18), m4(-4.62, 0.07, -1.78, Math.PI / 2, 0, 0));
    B.add('ironDark', torusGeo(0.158, 0.012, 6, 18), m4(-4.62, 0.2, -1.78, Math.PI / 2, 0, 0));
    for (let i = 0; i < 4; i++) B.add('oak', logGeo(0.035, 0.24, 7), m4(-4.62 + (rng() - 0.5) * 0.14, 0.2 + rng() * 0.03, -1.78 + (rng() - 0.5) * 0.12, rng() * 0.8, rng() * 3, 1.2 + rng() * 0.6));
  }

  /* ── 굴뚝 가슴 위 「잿빛 멧돼지」 나무 문장 판 (화구 위 주인 간판) ── */
  {
    // 2026-12-25 박지훈 님: 강돌 클래딩 돌 몇 개가 액자 위로 겹쳐 보임 → 법선(+X) 방향으로 0.10m 앞으로 빼
    // 돌 앞면 최대 x ≈ -4.40 · 액자 앞면 x = sx + 0.035 = -4.365 → 돌이 액자를 덮지 않는다
    const sy = 2.58, sx = -4.40;
    B.add('oakDark', bevelBoxGeo(0.07, 0.98, 1.12, 0.03, 2), m4(sx, sy, 0));
    for (const [bz, by] of [[-0.47, 0.42], [0.47, 0.42], [-0.47, -0.42], [0.47, -0.42]]) B.add('iron', sphereGeo(0.025, 7, 5), m4(sx + 0.045, sy + by, bz));
    const faceGeo = new THREE_NS.PlaneGeometry(0.92, 0.78);
    const face = new THREE_NS.Mesh(faceGeo, M.heraldry);
    face.position.set(sx + 0.048, sy, 0);
    face.rotation.y = Math.PI / 2;
    face.name = 'HearthBoarCrest';
    ctx.groups.main.add(face);
  }

  /* ── 화덕 위 촛대 스프라이트용 촛불 2 + 철제 화덕 고리 ── */
  B.add('iron', torusGeo(0.07, 0.016, 6, 16), m4(-4.32, 1.12, -1.02, 0, 0, 0));
  B.add('iron', torusGeo(0.07, 0.016, 6, 16), m4(-4.32, 1.12, 1.02, 0, 0, 0));
}

/* ═══════════════════════════════════════════════════════════════════════════
   3) 긴 참나무 바 카운터 — 6칸 돋음 패널 · 황동 못 · 꼭지 3 · 뒤편 선반·병·잔걸이 · 오크통 4기 · 바 의자 6
   ═══════════════════════════════════════════════════════════════════════════ */
function buildBar(ctx) {
  const { M, rng, mainB: MB } = ctx;
  const THREE = ctx.THREE;
  const bar = new THREE_NS.Group();
  bar.name = 'BarCounter';
  ctx.groups.main.add(bar);
  const B = createBatch(M);

  const x0 = -2.82, x1 = 3.06, cx = (x0 + x1) / 2; // 0.12
  const zF = -2.32, zB = -3.12, zc = (zF + zB) / 2; // -2.72
  const topY = 1.10;
  // 두툼한 상판 (베벨 + 라운드 모서리) · 아래 몸통 · 걸레받이
  B.add('oak', slabGeo(6.04, 1.00, 0.09, 0.09, 0.026, 2), m4(cx, topY - 0.045, zc));
  B.add('oakDark', bevelBoxGeo(5.86, 0.10, 0.72, 0.024, 2), m4(cx, 0.10, zc));
  B.add('oakDark', bevelBoxGeo(5.78, 0.86, 0.66, 0.03, 2), m4(cx, 0.58, zc));
  // 앞면 6칸 돋음 패널 + 황동 못 + 세로 기둥
  for (let i = 0; i < 6; i++) {
    const px = -2.34 + i * 0.98;
    B.add('oakDark', bevelBoxGeo(0.86, 0.78, 0.045, 0.022, 2), m4(px, 0.58, zF + 0.02));
    B.add('oak', bevelBoxGeo(0.70, 0.62, 0.035, 0.02, 2), m4(px, 0.58, zF + 0.055));
    for (const ox of [-0.29, 0.29]) for (const oy of [-0.25, 0.25]) B.add('brass', sphereGeo(0.015, 6, 5), m4(px + ox, 0.58 + oy, zF + 0.082));
    B.add('brass', sphereGeo(0.03, 8, 5), m4(px, 0.58, zF + 0.08, 0, 0, Math.PI / 4));
  }
  for (let i = 0; i <= 6; i++) {
    const bx = -2.83 + i * 0.985;
    B.add('oakDark', bevelBoxGeo(0.10, 0.88, 0.10, 0.02, 2), m4(bx, 0.58, zF + 0.005));
    B.add('oakDark', bevelBoxGeo(0.085, 0.18, 0.16, 0.02, 2), m4(bx, 0.985, zF + 0.03));
  }
  // 누름쇠(황동) 발걸이 레일 + 지지대
  B.add('brass', cylMGeo(0.024, 0.024, 5.5, 10), m4(cx, 0.17, zF + 0.11, 0, 0, Math.PI / 2));
  for (const bx of [-2.6, -1.3, 0, 1.3, 2.6]) {
    B.add('iron', bevelBoxGeo(0.05, 0.05, 0.14, 0.012, 1), m4(bx, 0.17, zF + 0.04));
    B.add('iron', torusGeo(0.04, 0.01, 5, 10), m4(bx, 0.17, zF + 0.1, 0, 0, 0));
  }
  // 상판 앞 모서리 황동 띠 + 리벳
  B.add('brass', bevelBoxGeo(5.94, 0.022, 0.02, 0.008, 1), m4(cx, topY - 0.10, zF + 0.475));
  for (let i = 0; i < 12; i++) B.add('brass', sphereGeo(0.012, 6, 5), m4(-2.7 + i * 0.49, topY - 0.10, zF + 0.49));

  /* ── 상 위 소품 (y = topY) ── */
  // 맥주 꼭지 타워 3개 (구리 수도꼭지 + 자작나무 손잡이)
  for (const tx of [-1.15, -0.78, -0.41]) {
    B.add('copper', cylMGeo(0.032, 0.04, 0.36, 10), m4(tx, topY + 0.18, -2.94));
    B.add('copper', bevelBoxGeo(0.1, 0.07, 0.2, 0.02, 2), m4(tx, topY + 0.36, -2.86));
    B.add('brass', cylMGeo(0.02, 0.026, 0.08, 8), m4(tx, topY + 0.40, -2.76, 0, 0, Math.PI / 2));
    B.add('oakDark', cylMGeo(0.018, 0.024, 0.2, 8), m4(tx, topY + 0.52, -2.82, 0.3, 0, 0));
    B.add('brass', sphereGeo(0.026, 7, 5), m4(tx, topY + 0.63, -2.85));
  }
  // 탱커드(거품 가득) · 촛대 · 병 · 접시 · 장부 · 그릇
  addMug(ctx, B, -2.35, topY, -2.46, 0.5, 'pewter', 1.12, true);
  addMug(ctx, B, -2.08, topY, -2.62, -1.1, 'pewter', 1.0, true);
  addMug(ctx, B, 0.42, topY, -2.44, 2.3, 'ceramic', 1.05, true);
  addMug(ctx, B, 0.74, topY, -2.62, 0.9, 'pewter', 1.1, true);
  addMug(ctx, B, 2.55, topY, -2.42, 1.7, 'ceramicBlue', 1.0, true);
  addMug(ctx, B, 2.25, topY, -2.6, -0.4, 'pewter', 0.95, true);
  for (const [tx, tz, sc] of [[-1.72, -2.52, 1.08], [1.02, -2.55, 1.02], [2.86, -2.9, 0.96]]) {
    const c = addCandleStick(ctx, B, tx, topY, tz, sc);
    addFlameSprite(ctx, c.flameX, c.flameY, c.flameZ, 0.085, 0xffd27a);
  }
  addBottle(ctx, B, -1.58, topY, -2.92, 'bottleAmber', 1.0, 0.4);
  addBottle(ctx, B, -1.44, topY, -2.86, 'bottleGreen', 0.92, 1.2);
  addBottle(ctx, B, 1.34, topY, -2.92, 'bottleAmber', 1.05, 2.1);
  addBottle(ctx, B, 1.52, topY, -2.84, 'bottleBlue', 0.9, 0.2);
  addPlate(ctx, B, -0.18, topY, -2.42, 0.14);
  addPlate(ctx, B, 1.86, topY, -2.5, 0.13);
  addBowl(ctx, B, 0.05, topY, -2.62, 0.115, 'oakDark', 'nuts');
  addBook(ctx, B, 1.78, topY, -2.82, 0.27, 0.36, 0.055, 0.25, 'leather');
  addBook(ctx, B, 1.79, topY + 0.055, -2.83, 0.22, 0.3, 0.046, -0.1, 'clothGreen');
  // 작은 술통 (카운터 오른쪽 끝, 꼭지 달린 미니 캐스크)
  addBarrel(ctx, B, 2.78, topY, -2.72, 0.46, 0.4, { tap: false });
  // 접은 행주 + 빵 도마
  B.add('linen', bevelBoxGeo(0.28, 0.035, 0.2, 0.014, 2), m4(-1.28, topY + 0.018, -2.42, 0, 0.25, 0));
  B.add('oakDark', slabGeo(0.5, 0.3, 0.03, 0.045, 0.01, 2), m4(1.45, topY + 0.015, -2.46, 0, -0.2, 0));
  B.add('bread', sphereGeo(1, 16, 10), m4(1.45, topY + 0.09, -2.46, 0, 0.2, 0, 0.19, 0.085, 0.11));
  for (const [sx, ry] of [[-0.075, 0.65], [0, 0], [0.075, -0.65]]) B.add('breadDark', bevelBoxGeo(0.022, 0.014, 0.11, 0.005, 1), m4(1.45 + sx, topY + 0.172, -2.46, 0, ry + 0.2, 0));

  B.flush(bar, 'bar');

  /* ── 뒤편 백바 선반 (북벽 내면 z=-4.05) ── */
  const back = new THREE_NS.Group();
  back.name = 'BarBackShelf';
  ctx.groups.main.add(back);
  const BB = createBatch(M);
  const wb = -3.80; // 캐비닛 중심 z
  // 하부 캐비닛 + 상판
  BB.add('oakDark', bevelBoxGeo(5.72, 0.92, 0.46, 0.03, 2), m4(0.10, 0.46, wb));
  BB.add('oak', slabGeo(5.86, 0.56, 0.065, 0.05, 0.02, 2), m4(0.10, 0.965, wb + 0.02));
  for (let i = 0; i < 4; i++) {
    const dx = -1.98 + i * 1.38;
    BB.add('oak', bevelBoxGeo(1.12, 0.70, 0.03, 0.02, 2), m4(dx, 0.5, wb + 0.235));
    BB.add('oakDark', bevelBoxGeo(0.86, 0.48, 0.025, 0.016, 2), m4(dx, 0.5, wb + 0.252));
    BB.add('brass', sphereGeo(0.03, 8, 5), m4(dx + 0.42, 0.52, wb + 0.272));
  }
  // 상부 선반 2단 + 버팀대 + 뒤판(나무)
  const sh1 = 1.56, sh2 = 2.04;
  BB.add('oakDark', bevelBoxGeo(5.60, 0.05, 0.28, 0.02, 2), m4(0.10, sh1 - 0.025, -3.88));
  BB.add('oakDark', bevelBoxGeo(5.60, 0.05, 0.28, 0.02, 2), m4(0.10, sh2 - 0.025, -3.88));
  for (const bx of [-2.6, -1.3, 0, 1.3, 2.6]) {
    for (const sy of [sh1, sh2]) BB.add('oakDark', bevelBoxGeo(0.07, 0.2, 0.2, 0.02, 2), m4(bx, sy - 0.15, -3.92));
  }
  BB.add('oakDark', bevelBoxGeo(5.66, 0.12, 0.06, 0.02, 2), m4(0.10, 2.30, -4.0));
  // 병 진열 (아래·위 선반)
  const bottleKeys = ['bottleAmber', 'bottleGreen', 'bottleBlue', 'bottleAmber', 'bottleGreen'];
  for (let row = 0; row < 2; row++) {
    const by = row === 0 ? sh1 : sh2;
    for (let i = 0; i < 21; i++) {
      const bx = -2.5 + i * 0.26 + (rng() - 0.5) * 0.07;
      if (row === 1 && bx > 1.2 && bx < 2.0) continue; // 위 선반 가운데는 촛대·주전자 자리
      if (rng() < 0.12) continue;
      addBottle(ctx, BB, bx, by, -3.9 + (rng() - 0.5) * 0.06, bottleKeys[(i + row * 2) % 5], 0.82 + rng() * 0.3, rng() * 6);
    }
  }
  // 캐비닛 상판 위 소품 (y=0.998): 큰 그릇·주전자·탱커드 줄·촛대 2
  addBowl(ctx, BB, -2.2, 1.0, -3.74, 0.17, 'clay', 'fruit');
  for (let i = 0; i < 5; i++) addMug(ctx, BB, -1.35 + i * 0.32, 1.0, -3.72 + (i % 2) * 0.05, rng() * 3, i % 2 ? 'ceramic' : 'pewter', 0.95, i < 3);
  const bc1 = addCandleStick(ctx, BB, 0.62, 1.0, -3.72, 1.05); addFlameSprite(ctx, bc1.flameX, bc1.flameY, bc1.flameZ, 0.085, 0xffd27a);
  const bc2 = addCandleStick(ctx, BB, 2.38, 1.0, -3.72, 0.95); addFlameSprite(ctx, bc2.flameX, bc2.flameY, bc2.flameZ, 0.08, 0xffd27a);
  const jug2 = latheGeo([[0, 0], [0.08, 0.006], [0.14, 0.09], [0.135, 0.19], [0.085, 0.25], [0.07, 0.3], [0.095, 0.33], [0.07, 0.33]], 16);
  BB.add('ceramicBlue', jug2, m4(1.52, 1.0, -3.74, 0, 0.3, 0, 1.1, 1.1, 1.1));
  BB.add('ceramicBlue', torusGeo(0.082, 0.018, 6, 12, Math.PI * 1.1), m4(1.66, 1.19, -3.73, 0, 0.3, -0.45));
  addBook(ctx, BB, 1.02, 1.0, -3.67, 0.24, 0.33, 0.05, 0.2, 'leather');
  BB.flush(back, 'backbar');

  /* ── 잔걸이(Mug Rack) — 위 선반 아래 매단 참나무 레일 + 황동 고리 + 매달린 탱커드 8 ── */
  const rack = new THREE_NS.Group();
  rack.name = 'MugRack';
  ctx.groups.main.add(rack);
  const RB = createBatch(M);
  const railY = 1.86, railZ = -3.66;
  RB.add('oakDark', bevelBoxGeo(5.3, 0.075, 0.075, 0.02, 2), m4(0.10, railY, railZ));
  for (let i = 0; i < 10; i++) {
    const hx = -2.25 + i * 0.52;
    RB.add('brass', torusGeo(0.035, 0.01, 5, 10), m4(hx, railY - 0.055, railZ));
    RB.add('brass', cylMGeo(0.01, 0.01, 0.1, 6), m4(hx, railY - 0.105, railZ));
  }
  RB.flush(rack, 'mugrack');
  // 매달린 탱커드 8개 (거꾸로 매달지 않고 고리에 손잡이를 걸어 살짝 기울여 늘어뜨린다)
  for (let i = 0; i < 10; i++) {
    if (i % 5 === 4) continue;
    const hx = -2.25 + i * 0.52;
    addMug(ctx, RB, hx, railY - 0.36 + (i % 2) * 0.03, railZ + 0.02, (i % 2 ? 0.4 : -0.4) + 0.5, i % 3 === 0 ? 'ceramicGreen' : (i % 2 ? 'pewter' : 'ceramic'), 0.92, false);
  }
  RB.flush(rack, 'mugrackHang');

  /* ── 오크통 4기 (바 오른쪽 뒤편 모퉁이) ── */
  addBarrel(ctx, MB, 3.55, 0, -3.65, 1.0, 0.2);
  addBarrel(ctx, MB, 4.35, 0, -3.62, 0.96, 1.1);
  addBarrel(ctx, MB, 3.55, 0, -2.86, 0.98, 2.0);
  addBarrel(ctx, MB, 4.38, 0, -2.84, 1.02, 0.7, { tap: true });
  // 통 위 머그·양동이
  const bucket = latheGeo([[0.0, 0], [0.105, 0], [0.13, 0.03], [0.145, 0.2], [0.135, 0.21], [0.125, 0.2], [0.11, 0.04]], 14);
  MB.add('oakDark', bucket, m4(4.28, 0.89, -3.66));
  MB.add('ironDark', torusGeo(0.137, 0.011, 5, 16, Math.PI), m4(4.28, 1.09, -3.66, 0, 0.4, 0));
  addMug(ctx, MB, 3.6, 0.862, -2.9, 0.4, 'pewter', 1.0, false);

  /* ── 바 의자 6 (높은 등받이 없는 회전 의자) ── */
  const stoolX = [-2.35, -1.45, -0.55, 0.35, 1.25, 2.15];
  for (let i = 0; i < stoolX.length; i++) addStool(ctx, MB, stoolX[i], -1.92, i * 0.7, 0.74);
}

/* ═══════════════════════════════════════════════════════════════════════════
   4) 원형 테이블 · 벤치 · 러그 3세트 — 호박빛 촛불 · 탱커드 · 빵·치즈·과일
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTableSet(ctx, idx, cx, cz, opts = {}) {
  const { M, rng } = ctx;
  const TG = new THREE_NS.Group();
  TG.name = 'TableSet' + idx;
  ctx.groups.main.add(TG);
  const B = createBatch(M);
  const topY = 0.802;

  /* ── 직조 러그 + 돋음 짠 가장자리 ── */
  const rugKey = opts.rugKey || 'rug';
  const rug = new THREE_NS.Mesh(planeXZGeo(2.56, 1.96), M[rugKey]);
  rug.position.set(cx, 0.012, cz);
  rug.rotation.y = opts.rugRot || 0;
  rug.receiveShadow = true;
  rug.name = 'Rug' + idx;
  TG.add(rug);
  B.add('clothOchre', ringSlabGeo(2.70, 2.10, 0.016, 0.06, 0.07, 0.006), m4(cx, 0.008, cz, 0, opts.rugRot || 0, 0));

  /* ── 원형 테이블 상판 (라테, 둥근 모서리) + 회전 다리 + 3발 ── */
  const topProf = [[0, 0], [0.575, 0], [0.645, 0.012], [0.675, 0.036], [0.675, 0.052], [0.648, 0.072], [0, 0.072]];
  B.add('oak', latheGeo(topProf, 36), m4(cx, topY - 0.072, cz));
  B.add('oakDark', torusGeo(0.648, 0.022, 6, 36), m4(cx, topY - 0.062, cz, Math.PI / 2, 0, 0));
  const ped = [[0, 0], [0.25, 0], [0.275, 0.045], [0.13, 0.09], [0.082, 0.2], [0.092, 0.35], [0.074, 0.49], [0.12, 0.61], [0.3, 0.67], [0.46, 0.71], [0.46, 0.73], [0, 0.73]];
  B.add('oakDark', latheGeo(ped, 20), m4(cx, 0, cz));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5 + idx * 0.4;
    addStrut(B, 'oakDark', cx + Math.cos(a) * 0.14, 0.12, cz + Math.sin(a) * 0.14, cx + Math.cos(a) * 0.5, 0.035, cz + Math.sin(a) * 0.5, 0.045, 9);
    B.add('oakDark', sphereGeo(0.062, 10, 6), m4(cx + Math.cos(a) * 0.5, 0.05, cz + Math.sin(a) * 0.5, 0, 0, 0, 1, 0.72, 1));
  }

  /* ── 긴 의자 2개 (남북) ── */
  addBench(ctx, B, cx, cz - 0.95, 1.28, 0);
  addBench(ctx, B, cx, cz + 0.95, 1.28, 0);

  /* ── 상 위 소품 (세트마다 다르게) ── */
  const p = (dx, dz) => [cx + dx, topY, cz + dz];
  const candleAt = (dx, dz, sc = 1.0) => {
    const c = addCandleStick(ctx, B, cx + dx, topY, cz + dz, sc);
    addFlameSprite(ctx, c.flameX, c.flameY, c.flameZ, 0.085, 0xffd27a);
  };
  if (idx === 1) {
    // 빵 도마 + 갓 구운 빵 + 칼 · 치즈 웨지 · 과일 그릇 · 탱커드 2 · 주전자
    B.add('oakDark', slabGeo(0.48, 0.3, 0.032, 0.045, 0.01, 2), m4(...p(-0.12, -0.14), 0, 0.2, 0));
    B.add('bread', sphereGeo(1, 16, 10), m4(cx - 0.14, topY + 0.1, cz - 0.14, 0, 0.2, 0, 0.17, 0.095, 0.105));
    for (const [sx, ry] of [[-0.065, 0.65], [0, 0], [0.065, -0.65]]) B.add('breadDark', bevelBoxGeo(0.02, 0.014, 0.1, 0.005, 1), m4(cx - 0.14 + sx, topY + 0.192, cz - 0.14, 0, ry + 0.2, 0));
    const ch = new THREE_NS.CylinderGeometry(0.115, 0.115, 0.07, 18, 1, false, 0, 0.95);
    B.add('cheese', ch, m4(cx + 0.14, topY + 0.062, cz - 0.24, 0, 0.7, 0));
    const ch2 = new THREE_NS.CylinderGeometry(0.115, 0.115, 0.072, 18, 1, true, 0, 0.95);
    B.add('breadDark', ch2, m4(cx + 0.14, topY + 0.062, cz - 0.24, 0, 0.7, 0));
    addBowl(ctx, B, cx - 0.22, topY, cz + 0.22, 0.13, 'oakDark', 'fruit');
    addMug(ctx, B, cx + 0.24, topY, cz + 0.12, 0.6, 'pewter', 1.05, true);
    addMug(ctx, B, cx + 0.36, topY, cz + 0.24, -0.4, 'ceramic', 1.0, true);
    addPlate(ctx, B, cx - 0.28, topY, cz - 0.28, 0.13);
    candleAt(0.02, 0.34, 1.06);
    addBottle(ctx, B, cx - 0.42, topY, cz + 0.02, 'bottleAmber', 0.95, 1.3);
  } else if (idx === 2) {
    // 스튜 그릇 2 · 탱커드 3 · 빵 · 양파 · 촛대 · 접시
    addBowl(ctx, B, cx - 0.2, topY, cz - 0.16, 0.145, 'clay', null);
    B.add('bread', cylMGeo(0.105, 0.105, 0.012, 16), m4(cx - 0.2, topY + 0.085, cz - 0.16));
    B.add('breadDark', torusGeo(0.105, 0.016, 5, 16), m4(cx - 0.2, topY + 0.085, cz - 0.16, Math.PI / 2, 0, 0));
    addBowl(ctx, B, cx + 0.26, topY, cz - 0.1, 0.14, 'clayDark', null);
    B.add('ale', cylMGeo(0.1, 0.1, 0.01, 14), m4(cx + 0.26, topY + 0.075, cz - 0.1));
    addMug(ctx, B, cx - 0.06, topY, cz + 0.36, 0.2, 'pewter', 1.05, true);
    addMug(ctx, B, cx + 0.2, topY, cz + 0.34, 1.4, 'ceramic', 0.98, true);
    addMug(ctx, B, cx + 0.42, topY, cz - 0.02, -0.9, 'pewter', 1.02, false);
    addBowl(ctx, B, cx - 0.32, topY, cz + 0.1, 0.11, 'oakDark', 'nuts');
    B.add('bread', sphereGeo(1, 14, 9), m4(cx - 0.35, topY + 0.085, cz - 0.3, 0, 0.6, 0, 0.14, 0.08, 0.09));
    candleAt(0.0, -0.02, 1.0);
    addPlate(ctx, B, cx + 0.36, topY, cz + 0.18, 0.125);
  } else {
    // 구운 고기 접시 · 감자 · 탱커드 3 · 꿀술 단지 · 카드·주사위 · 촛대
    addPlate(ctx, B, cx - 0.14, topY, cz - 0.02, 0.2);
    B.add('breadDark', sphereGeo(1, 14, 9), m4(cx - 0.16, topY + 0.075, cz - 0.02, 0, 0.4, 0, 0.17, 0.085, 0.115));
    B.add('cheese', sphereGeo(1, 10, 6), m4(cx - 0.02, topY + 0.07, cz + 0.08, 0, 0.2, 0.1, 0.08, 0.04, 0.06));
    for (const [ox, oz] of [[0.18, -0.2], [0.26, -0.14], [0.2, -0.1]]) B.add('bread', sphereGeo(1, 9, 6), m4(cx + ox, topY + 0.05, cz + oz, 0, 0, 0, 0.055, 0.04, 0.04));
    addMug(ctx, B, cx - 0.38, topY, cz + 0.22, 0.5, 'pewter', 1.08, true);
    addMug(ctx, B, cx + 0.02, topY, cz + 0.36, 2.0, 'pewter', 1.0, true);
    addMug(ctx, B, cx + 0.34, topY, cz + 0.26, 1.2, 'ceramicGreen', 1.0, true);
    const jug3 = latheGeo([[0, 0], [0.06, 0.006], [0.1, 0.075], [0.096, 0.145], [0.062, 0.19], [0.05, 0.225], [0.068, 0.245], [0.05, 0.245]], 14);
    B.add('clay', jug3, m4(cx - 0.38, topY, cz - 0.26, 0, 0.5, 0, 0.95, 0.95, 0.95));
    B.add('clay', torusGeo(0.058, 0.013, 6, 12, Math.PI * 1.1), m4(cx - 0.29, topY + 0.125, cz - 0.25, 0, 0.5, -0.45));
    // 카드 세 장 + 주사위 + 동전 몇 닢
    for (const [ox, oz, ry] of [[0.12, 0.06, 0.4], [0.17, 0.02, -0.3], [0.1, 0.0, 1.1]]) B.add('parchment', bevelBoxGeo(0.075, 0.006, 0.105, 0.004, 1), m4(cx + ox, topY + 0.006, cz + oz, 0, ry, 0));
    B.add('wax', bevelBoxGeo(0.03, 0.03, 0.03, 0.006, 1), m4(cx + 0.25, topY + 0.016, cz + 0.06, 0, 0.5, 0));
    for (const [ox, oz] of [[0.28, 0.0], [0.315, 0.03], [0.275, 0.045]]) B.add('gold', cylMGeo(0.016, 0.016, 0.006, 10), m4(cx + ox, topY + 0.004, cz + oz));
    candleAt(-0.02, -0.34, 1.0);
  }

  B.flush(TG, 'table' + idx);
  return TG;
}

function buildTables(ctx) {
  buildTableSet(ctx, 1, ANCHORS.tableA.x, ANCHORS.tableA.z, { rugKey: 'rug', rugRot: 0.03 });
  buildTableSet(ctx, 2, ANCHORS.tableB.x, ANCHORS.tableB.z, { rugKey: 'rugGreen', rugRot: -0.025 });
  buildTableSet(ctx, 3, ANCHORS.tableC.x, ANCHORS.tableC.z, { rugKey: 'rugOchre', rugRot: 0.02 });
}

/* ═══════════════════════════════════════════════════════════════════════════
   5) 2층 다락(발코니) · 목재 계단 · 난간 · 침대 2 · 객실 칸막이 · 러그 · 등롱
      — groups.loft 는 y = FLOOR2(2.80) 에 놓인 로컬 좌표계 (로컬 y=0 이 2층 마루)
      — 계단은 1층과 2층을 잇는 world 좌표 그룹 'Staircase'
   ═══════════════════════════════════════════════════════════════════════════ */
function buildStairs(ctx) {
  const { M, rng } = ctx;
  const SG = new THREE_NS.Group();
  SG.name = 'Staircase';
  ctx.groups.main.add(SG);
  const SB = createBatch(M);
  const s = ROOM.stair;
  const xc = (s.x0 + s.x1) / 2; // 4.55
  const w = (s.x1 - s.x0) - 0.08; // 0.92
  const N = s.steps, tread = s.tread, rise = s.rise;

  // 디딤판(베벨 참나무) + 디딤판 앞코 둥근 테 + 껴판(오크다크)
  for (let k = 0; k < N; k++) {
    const zFar = s.zBottom - k * tread;          // 남쪽(아래) 모서리
    const zNear = zFar - tread;                  // 북쪽(위) 모서리
    const yTop = (k + 1) * rise;
    const zc = (zFar + zNear) / 2;
    SB.add(k % 2 ? 'oak' : 'oakPale', bevelBoxGeo(w + 0.04, 0.062, tread + 0.045, 0.024, 2), m4(xc, yTop - 0.031, zc - 0.008), [rng() * 3, rng() * 3, 1, 1]);
    SB.add('oakDark', cylMGeo(0.026, 0.026, w + 0.02, 8), m4(xc, yTop - 0.045, zFar + 0.018, 0, 0, Math.PI / 2));
    SB.add('oakDark', bevelBoxGeo(w, 0.17, 0.036, 0.012, 1), m4(xc, yTop - rise + 0.085, zFar - 0.012));
  }
  // 양쪽 + 가운데 경사 받침대(스트링어)
  for (const sx of [s.x0 + 0.035, s.x1 - 0.035]) {
    addStrut(SB, 'oakDark', sx, 0.05, s.zBottom + 0.02, sx, FLOOR2 - 0.10, s.zTop - 0.02, 0.085, 8);
  }
  addStrut(SB, 'oakDark', xc, 0.02, s.zBottom, xc, FLOOR2 - 0.2, s.zTop, 0.06, 8);
  // 바닥 첫 단 앞 받침
  SB.add('oakDark', bevelBoxGeo(w + 0.12, 0.10, 0.14, 0.024, 2), m4(xc, 0.05, s.zBottom + 0.04));

  /* 안쪽(x = s.x0) 참나무 손잡이 난간 — 아래 뉴얼 기둥·위 뉴얼 기둥·손잡이·난간대 7개 */
  const newelProf = [[0, 0], [0.085, 0], [0.095, 0.05], [0.07, 0.12], [0.055, 0.25], [0.062, 0.5], [0.052, 0.82], [0.072, 0.92], [0.05, 0.98], [0, 0.98]];
  {
    const nx = s.x0;
    const nzB = s.zBottom + 0.05;
    SB.add('oakDark', latheGeo(newelProf, 14), m4(nx, 0, nzB));
    SB.add('oakDark', sphereGeo(0.075, 10, 7), m4(nx, 1.04, nzB));
    SB.add('brass', torusGeo(0.06, 0.012, 6, 14), m4(nx, 0.95, nzB, Math.PI / 2, 0, 0));
    // 위 뉴얼 (2층 마루 위)
    const nzT = s.zTop;
    SB.add('oakDark', latheGeo(newelProf, 14), m4(nx, FLOOR2, nzT));
    SB.add('oakDark', sphereGeo(0.075, 10, 7), m4(nx, FLOOR2 + 1.04, nzT));
    SB.add('brass', torusGeo(0.06, 0.012, 6, 14), m4(nx, FLOOR2 + 0.95, nzT, Math.PI / 2, 0, 0));
    // 경사 손잡이 (지름 0.045 참나무)
    addStrut(SB, 'oak', nx, 0.96, nzB, nx, FLOOR2 + 0.98, nzT, 0.045, 10);
    // 난간대 (난간 손잡이 → 계단 단면)
    for (let k = 0; k < 7; k++) {
      const zz = s.zBottom - (k + 0.5) * (3.8 / 7);
      const ramp = getHeight(xc, zz);
      addStrut(SB, 'oakDark', nx, ramp, zz, nx, ramp + 0.93, zz, 0.022, 7);
    }
  }
  /* 바깥(동벽) 쪽 손잡이 — 벽에 붙은 얇은 목재 레일 + 버팀 쇠 */
  {
    const wx = s.x1 - 0.045;
    addStrut(SB, 'oak', wx, 0.96, s.zBottom - 0.05, wx, FLOOR2 + 0.96, s.zTop + 0.05, 0.036, 9);
    for (const zz of [2.2, 1.2, 0.2, -0.8]) {
      const ramp = getHeight(xc, zz);
      SB.add('iron', bevelBoxGeo(0.08, 0.1, 0.05, 0.012, 1), m4(wx + 0.01, ramp + 0.94, zz));
      SB.add('iron', sphereGeo(0.02, 6, 5), m4(wx - 0.03, ramp + 0.94, zz));
    }
  }
  /* 계단 아래 보관 — 나무 상자 2 + 자루 1 + 바구니 1 */
  addCrate(ctx, SB, 4.42, 0, 1.62, 0.66, 0.46, 0.52, 0.1, 'oak');
  addCrate(ctx, SB, 4.46, 0.46, 1.60, 0.5, 0.36, 0.42, -0.2, 'oakDark');
  addSack(ctx, SB, 4.55, 0, 2.25, 0.74, 0.5);
  {
    const bk = latheGeo([[0.0, 0], [0.12, 0], [0.145, 0.03], [0.16, 0.2], [0.152, 0.235], [0.138, 0.235], [0.146, 0.2], [0.132, 0.04]], 14);
    SB.add('oakPale', bk, m4(4.48, 0, 0.98));
    SB.add('clothOchre', sphereGeo(0.13, 8, 5), m4(4.48, 0.2, 0.98, 0, 0, 0, 1.0, 0.5, 1.0));
  }
  SB.flush(SG, 'stair');

  /* 2층 마루 앞을 받치는 참나무 기둥 2개 (world 좌표 · mainB) */
  for (const px of [-2.95, 3.35]) {
    const B = ctx.mainB;
    B.add('oakDark', logGeo(0.125, 2.66, 10), m4(px, 1.33, -1.14));
    B.add('flagDark', bevelBoxGeo(0.44, 0.1, 0.44, 0.03, 2), m4(px, 0.05, -1.14));
    B.add('flagDark', cylMGeo(0.2, 0.23, 0.16, 8), m4(px, 0.13, -1.14));
    B.add('oakDark', bevelBoxGeo(0.13, 0.32, 0.46, 0.03, 2), m4(px, 2.62, -1.22));
    addStrut(B, 'oakDark', px, 2.24, -1.12, px, 2.64, -1.38, 0.05, 8);
    B.add('oakDark', bevelBoxGeo(0.3, 0.12, 0.3, 0.03, 2), m4(px, 2.70, -1.12));
  }
}

function buildLoftFloorAndRail(ctx) {
  const { M, rng } = ctx;
  const LG = ctx.groups.loft;
  const l = ROOM.loft;

  /* ── 2층 다락 마루 (로컬 y=0) ── */
  const FG = new THREE_NS.Group();
  FG.name = 'LoftFloor';
  LG.add(FG);
  const FB = createBatch(M);
  const rows = 10, zStart = l.minZ, zEnd = l.maxZ, rowW = (zEnd - zStart) / rows; // 3.05 / 10
  for (let r = 0; r < rows; r++) {
    const zc = zStart + (r + 0.5) * rowW;
    const wPlank = rowW - 0.010;
    const j = r % 2 === 0
      ? [-5.04, -2.5 + (rng() - 0.5) * 0.5, 0.05 + (rng() - 0.5) * 0.5, 2.6 + (rng() - 0.5) * 0.5, 5.04]
      : [-5.04, -3.6 + (rng() - 0.5) * 0.5, -0.9 + (rng() - 0.5) * 0.5, 1.8 + (rng() - 0.5) * 0.5, 5.04];
    for (let s = 0; s < 4; s++) {
      const xa = j[s] + (s > 0 ? 0.006 : 0), xb = j[s + 1] - (s < 3 ? 0.006 : 0);
      const w = xb - xa;
      if (w < 0.15) continue;
      const key = ['floorA', 'floorB', 'floorC', 'floorD'][(r * 3 + s * 2 + (rng() < 0.5 ? 1 : 0)) % 4];
      const yTop = (rng() - 0.5) * 0.003;
      FB.add(key, boxM(w, 0.06, wPlank), m4((xa + xb) / 2, yTop - 0.03, zc), [rng() * 4, rng() * 4, 1, 1]);
    }
  }
  // 마루 앞 가장자리 널 (계단 입구 x 4.05..5.05 는 비운다) + 장선 5개
  FB.add('oak', bevelBoxGeo(9.12, 0.26, 0.15, 0.03, 2), m4(-0.49, -0.17, l.edgeZ + 0.03));
  for (const jz of [-1.25, -1.95, -2.65, -3.35, -3.95]) {
    FB.add('oakDark', logGeo(0.105, 10.1, 10), m4(0, -0.14, jz, 0, 0, Math.PI / 2));
    FB.add('logEnd', discGeo(0.105, 10), m4(5.06, -0.14, jz, 0, Math.PI / 2, rng() * 6));
    FB.add('logEnd', discGeo(0.105, 10), m4(-5.06, -0.14, jz, 0, -Math.PI / 2, rng() * 6));
  }
  // 벽면 받침 레저 빔 (북·동·서)
  FB.add('oakDark', logGeo(0.09, 10.06, 9), m4(0, -0.28, l.minZ + 0.10, 0, 0, Math.PI / 2));
  FB.flush(FG, 'loftFloor');

  /* ── 2층 난간 (z = -1.0 · x -5.0..4.02) ── */
  const RG = new THREE_NS.Group();
  RG.name = 'LoftRailing';
  LG.add(RG);
  const RB = createBatch(M);
  const rz = l.edgeZ;
  const xA = -5.0, xB = 4.02;
  const railLen = xB - xA;
  RB.add('oak', bevelBoxGeo(railLen, 0.085, 0.125, 0.028, 2), m4((xA + xB) / 2, 1.0, rz));
  RB.add('oakDark', bevelBoxGeo(railLen, 0.07, 0.085, 0.022, 2), m4((xA + xB) / 2, 0.135, rz));
  RB.add('oakDark', bevelBoxGeo(railLen, 0.045, 0.06, 0.016, 2), m4((xA + xB) / 2, 0.56, rz));
  // 뉴얼 기둥 (서쪽 끝) — 동쪽 끝 뉴얼은 계단 그룹에 이미 있음
  const newelProf = [[0, 0], [0.085, 0], [0.095, 0.05], [0.07, 0.12], [0.055, 0.25], [0.062, 0.5], [0.052, 0.82], [0.072, 0.92], [0.05, 0.98], [0, 0.98]];
  RB.add('oakDark', latheGeo(newelProf, 14), m4(xA, 0, rz));
  RB.add('oakDark', sphereGeo(0.075, 10, 7), m4(xA, 1.04, rz));
  RB.add('brass', torusGeo(0.06, 0.012, 6, 14), m4(xA, 0.95, rz, Math.PI / 2, 0, 0));
  // 난간대(턴드 스핀들) 32개
  const spindle = [[0, 0], [0.028, 0], [0.032, 0.04], [0.02, 0.1], [0.03, 0.2], [0.018, 0.32], [0.03, 0.44], [0.018, 0.56], [0.03, 0.68], [0.02, 0.78], [0.026, 0.86], [0, 0.86]];
  for (let i = 0; i < 32; i++) {
    const bx = xA + 0.2 + i * ((railLen - 0.4) / 31);
    RB.add('oakDark', latheGeo(spindle, 8), m4(bx, 0.15, rz));
  }
  // 난간 끝 받침 대좌 4개
  for (const bx of [xA + 0.12, xA + railLen * 0.33, xA + railLen * 0.66, xB - 0.14]) {
    RB.add('oakDark', bevelBoxGeo(0.11, 0.16, 0.14, 0.026, 2), m4(bx, 0.08, rz));
  }
  RB.flush(RG, 'loftRail');

  /* ── 러그 + 휴식 지점 표시 (은은한 호박빛 고리) ── */
  const rug = new THREE_NS.Mesh(planeXZGeo(2.5, 1.36), M.rug);
  rug.position.set(1.95, 0.013, -2.32);
  rug.receiveShadow = true;
  rug.name = 'LoftRug';
  LG.add(rug);
  FB2AddBorder(ctx, LG);
  // 휴식 지점 표시 고리 (restZone = (1.95, -1.55))
  {
    const THREE = ctx.THREE;
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc774, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    ringMat.name = 'restZoneMarker';
    ctx.registry.mats.push(ringMat);
    const ring = new THREE.Mesh(torusGeo(0.44, 0.022, 6, 40), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(ANCHORS.rest.x, 0.04, ANCHORS.rest.z + 0.08);
    ring.renderOrder = 3;
    ring.name = 'RestZoneMarker';
    LG.add(ring);
    ctx.restMarkerMat = ringMat;
    const sm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffc774, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
    sm.name = 'restZoneGlow';
    ctx.registry.mats.push(sm);
    const sp = new THREE.Sprite(sm);
    sp.position.set(ANCHORS.rest.x, 0.36, ANCHORS.rest.z);
    sp.scale.set(1.5, 1.1, 1);
    sp.renderOrder = 4;
    sp.name = 'RestZoneGlowSprite';
    LG.add(sp);
    ctx.restMarkerSpriteMat = sm;
  }
}
function FB2AddBorder(ctx, LG) {
  // 러그 테두리 링 (로컬 y=0.008 → 월드 2.808)
  const M = ctx.M;
  const mesh = new THREE_NS.Mesh(ringSlabGeo(2.64, 1.50, 0.016, 0.06, 0.07, 0.006), M.clothOchre);
  mesh.position.set(1.95, 0.008, -2.32);
  mesh.receiveShadow = true;
  mesh.name = 'LoftRugBorder';
  LG.add(mesh);
}

function buildDoubleBed(ctx, LG) {
  const { M } = ctx;
  const root = new THREE_NS.Group();
  root.name = 'BedDouble';
  LG.add(root);
  const B = createBatch(M);
  const bx = 1.95, x0 = 1.10, x1 = 2.80, zH = -4.02, zF = -2.02;

  /* ── 아치 머리판 ── */
  {
    const s = new THREE_NS.Shape(); const w = 0.78;
    s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, 0.54);
    s.quadraticCurveTo(w * 0.86, 0.72, 0, 0.78);
    s.quadraticCurveTo(-w * 0.86, 0.72, -w, 0.54);
    s.closePath();
    const g = new THREE_NS.ExtrudeGeometry(s, { depth: 0.055, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, steps: 1, curveSegments: 8 });
    g.translate(0, 0, -0.0275);
    B.add('oak', g, m4(bx, 0.42, zH + 0.015));
    const s2 = new THREE_NS.Shape(); const w2 = 0.62;
    s2.moveTo(-w2, 0); s2.lineTo(w2, 0); s2.lineTo(w2, 0.42);
    s2.quadraticCurveTo(w2 * 0.8, 0.56, 0, 0.60);
    s2.quadraticCurveTo(-w2 * 0.8, 0.56, -w2, 0.42);
    s2.closePath();
    const g2 = new THREE_NS.ExtrudeGeometry(s2, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 2, steps: 1, curveSegments: 8 });
    g2.translate(0, 0, -0.01);
    B.add('oakPale', g2, m4(bx, 0.48, zH + 0.06));
    for (const px of [x0 + 0.04, x1 - 0.04]) {
      B.add('oakDark', cylMGeo(0.064, 0.07, 1.18, 12), m4(px, 0.59, zH + 0.07));
      B.add('oakDark', sphereGeo(0.08, 10, 7), m4(px, 1.225, zH + 0.07));
      B.add('brass', torusGeo(0.062, 0.012, 6, 14), m4(px, 1.14, zH + 0.07, Math.PI / 2, 0, 0));
    }
    B.add('oak', logGeo(0.054, (x1 - x0) + 0.1, 10), m4(bx, 1.13, zH + 0.07, 0, 0, Math.PI / 2));
    B.add('logEnd', discGeo(0.054, 10), m4(x1 + 0.03, 1.13, zH + 0.07, 0, Math.PI / 2, 0));
    B.add('logEnd', discGeo(0.054, 10), m4(x0 - 0.03, 1.13, zH + 0.07, 0, -Math.PI / 2, 0));
  }
  /* ── 발치판 ── */
  {
    for (const px of [x0 + 0.04, x1 - 0.04]) {
      B.add('oakDark', cylMGeo(0.058, 0.063, 0.70, 12), m4(px, 0.35, zF - 0.04));
      B.add('oakDark', sphereGeo(0.072, 10, 7), m4(px, 0.74, zF - 0.04));
    }
    B.add('oak', bevelBoxGeo(1.52, 0.34, 0.065, 0.024, 2), m4(bx, 0.42, zF - 0.02));
    B.add('oakPale', bevelBoxGeo(1.22, 0.2, 0.03, 0.016, 2), m4(bx, 0.42, zF + 0.025));
    B.add('oak', logGeo(0.048, (x1 - x0) + 0.08, 10), m4(bx, 0.68, zF - 0.03, 0, 0, Math.PI / 2));
    B.add('logEnd', discGeo(0.048, 10), m4(x1 + 0.02, 0.68, zF - 0.03, 0, Math.PI / 2, 0));
    B.add('logEnd', discGeo(0.048, 10), m4(x0 - 0.02, 0.68, zF - 0.03, 0, -Math.PI / 2, 0));
  }
  /* ── 옆 바퀴 · 매트리스 · 누비 이불 · 베개 ── */
  B.add('oakDark', bevelBoxGeo(0.065, 0.16, 1.96, 0.02, 2), m4(x0 + 0.035, 0.32, -3.02));
  B.add('oakDark', bevelBoxGeo(0.065, 0.16, 1.96, 0.02, 2), m4(x1 - 0.035, 0.32, -3.02));
  B.add('linen', bevelBoxGeo(1.63, 0.20, 1.92, 0.06, 3), m4(bx, 0.42, -3.01));
  B.add('quilt', bevelBoxGeo(1.68, 0.09, 1.46, 0.045, 2), m4(bx, 0.57, -2.92));
  B.add('quilt', bevelBoxGeo(0.055, 0.32, 1.40, 0.026, 2), m4(x0 - 0.02, 0.44, -2.94));
  B.add('quilt', bevelBoxGeo(0.055, 0.32, 1.40, 0.026, 2), m4(x1 + 0.02, 0.44, -2.94));
  B.add('quilt', bevelBoxGeo(1.68, 0.28, 0.055, 0.026, 2), m4(bx, 0.45, zF + 0.075));
  B.add('linen', bevelBoxGeo(1.69, 0.06, 0.25, 0.026, 2), m4(bx, 0.63, -3.62));
  B.add('linen', bevelBoxGeo(1.66, 0.05, 0.2, 0.024, 2), m4(bx, 0.665, -3.55));
  B.add('linen', sphereGeo(1, 14, 9), m4(bx - 0.36, 0.69, -3.80, 0, 0.05, 0.03, 0.42, 0.115, 0.25));
  B.add('linen', sphereGeo(1, 14, 9), m4(bx + 0.36, 0.69, -3.80, 0, -0.06, 0.03, 0.42, 0.115, 0.25));
  B.add('clothRed', sphereGeo(1, 12, 8), m4(bx + 0.02, 0.725, -3.52, 0, 0.12, 0.05, 0.26, 0.09, 0.17));
  B.add('clothOchre', bevelBoxGeo(1.66, 0.075, 0.36, 0.03, 2), m4(bx, 0.66, -2.32));
  B.add('linen', bevelBoxGeo(1.64, 0.045, 0.2, 0.02, 2), m4(bx, 0.715, -2.34));
  B.flush(root, 'bedDouble');
}

function buildSingleBed(ctx, LG) {
  const { M } = ctx;
  const root = new THREE_NS.Group();
  root.name = 'BedSingle';
  LG.add(root);
  const B = createBatch(M);
  const bx = -2.90, x0 = -3.40, x1 = -2.40, zH = -4.02, zF = -2.12;

  {
    const s = new THREE_NS.Shape(); const w = 0.44;
    s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, 0.48);
    s.quadraticCurveTo(w * 0.86, 0.64, 0, 0.70);
    s.quadraticCurveTo(-w * 0.86, 0.64, -w, 0.48);
    s.closePath();
    const g = new THREE_NS.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, steps: 1, curveSegments: 8 });
    g.translate(0, 0, -0.025);
    B.add('oak', g, m4(bx, 0.42, zH + 0.015));
    const s2 = new THREE_NS.Shape(); const w2 = 0.34;
    s2.moveTo(-w2, 0); s2.lineTo(w2, 0); s2.lineTo(w2, 0.4);
    s2.quadraticCurveTo(w2 * 0.8, 0.52, 0, 0.56);
    s2.quadraticCurveTo(-w2 * 0.8, 0.52, -w2, 0.4);
    s2.closePath();
    const g2 = new THREE_NS.ExtrudeGeometry(s2, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 2, steps: 1, curveSegments: 8 });
    g2.translate(0, 0, -0.01);
    B.add('oakPale', g2, m4(bx, 0.47, zH + 0.056));
    for (const px of [x0 + 0.035, x1 - 0.035]) {
      B.add('oakDark', cylMGeo(0.052, 0.058, 1.08, 12), m4(px, 0.54, zH + 0.06));
      B.add('oakDark', sphereGeo(0.066, 10, 7), m4(px, 1.12, zH + 0.06));
      B.add('brass', torusGeo(0.05, 0.011, 6, 14), m4(px, 1.05, zH + 0.06, Math.PI / 2, 0, 0));
    }
    B.add('oak', logGeo(0.048, (x1 - x0) + 0.08, 10), m4(bx, 1.04, zH + 0.06, 0, 0, Math.PI / 2));
    B.add('logEnd', discGeo(0.048, 10), m4(x1 + 0.02, 1.04, zH + 0.06, 0, Math.PI / 2, 0));
    B.add('logEnd', discGeo(0.048, 10), m4(x0 - 0.02, 1.04, zH + 0.06, 0, -Math.PI / 2, 0));
  }
  // 발치판
  for (const px of [x0 + 0.035, x1 - 0.035]) {
    B.add('oakDark', cylMGeo(0.05, 0.055, 0.62, 12), m4(px, 0.31, zF - 0.035));
    B.add('oakDark', sphereGeo(0.062, 10, 7), m4(px, 0.65, zF - 0.035));
  }
  B.add('oak', bevelBoxGeo(0.94, 0.3, 0.06, 0.022, 2), m4(bx, 0.38, zF - 0.018));
  B.add('oakPale', bevelBoxGeo(0.7, 0.16, 0.028, 0.014, 2), m4(bx, 0.38, zF + 0.02));
  // 매트리스 · 누비 이불 · 베개 · 초록 담요
  B.add('linen', bevelBoxGeo(0.9, 0.19, 1.86, 0.055, 3), m4(bx, 0.405, -3.09));
  B.add('quilt', bevelBoxGeo(0.96, 0.085, 1.36, 0.04, 2), m4(bx, 0.55, -2.95));
  B.add('quilt', bevelBoxGeo(0.05, 0.28, 1.28, 0.024, 2), m4(x0 - 0.005, 0.43, -2.97));
  B.add('quilt', bevelBoxGeo(0.05, 0.28, 1.28, 0.024, 2), m4(x1 + 0.005, 0.43, -2.97));
  B.add('quilt', bevelBoxGeo(0.96, 0.26, 0.05, 0.024, 2), m4(bx, 0.44, zF + 0.055));
  B.add('linen', bevelBoxGeo(0.97, 0.055, 0.22, 0.022, 2), m4(bx, 0.61, -3.6));
  B.add('linen', sphereGeo(1, 14, 9), m4(bx, 0.665, -3.82, 0, 0.05, 0.03, 0.32, 0.105, 0.21));
  B.add('clothGreen', bevelBoxGeo(0.95, 0.07, 0.32, 0.028, 2), m4(bx, 0.635, -2.3));
  // 침대 밑 작은 가방
  B.add('leather', bevelBoxGeo(0.42, 0.2, 0.26, 0.04, 2), m4(bx + 0.06, 0.11, -2.78, 0, 0.25, 0));
  B.add('leatherDark', bevelBoxGeo(0.3, 0.05, 0.06, 0.02, 1), m4(bx + 0.06, 0.21, -2.7, 0, 0.25, 0));
  B.flush(root, 'bedSingle');
}

function buildPrivacyScreen(ctx, LG) {
  const { M } = ctx;
  const G = new THREE_NS.Group();
  G.name = 'PrivacyScreen';
  LG.add(G);
  const B = createBatch(M);
  const panels = [
    { z: -3.46, x: 2.96, ry: 0.3, key: 'clothOchre' },
    { z: -3.08, x: 3.02, ry: -0.28, key: 'clothRed' },
    { z: -2.70, x: 2.96, ry: 0.3, key: 'clothOchre' }
  ];
  for (const p of panels) {
    const c = Math.cos(p.ry), s = Math.sin(p.ry);
    const y0 = 0;
    // 바깥 참나무 틀 4변 + 안쪽 천 패널
    B.add('oakDark', bevelBoxGeo(0.045, 1.56, 0.07, 0.016, 2), m4(p.x - 0.17 * s, y0 + 0.82, p.z - 0.17 * c, 0, p.ry, 0));
    B.add('oakDark', bevelBoxGeo(0.045, 1.56, 0.07, 0.016, 2), m4(p.x + 0.17 * s, y0 + 0.82, p.z + 0.17 * c, 0, p.ry, 0));
    B.add('oakDark', bevelBoxGeo(0.045, 0.08, 0.38, 0.016, 2), m4(p.x, y0 + 1.56, p.z, 0, p.ry, 0));
    B.add('oakDark', bevelBoxGeo(0.045, 0.14, 0.38, 0.016, 2), m4(p.x, y0 + 0.07, p.z, 0, p.ry, 0));
    B.add(p.key, bevelBoxGeo(0.02, 1.36, 0.28, 0.012, 1), m4(p.x, y0 + 0.82, p.z, 0, p.ry, 0));
    B.add('oak', bevelBoxGeo(0.03, 0.045, 0.30, 0.012, 1), m4(p.x, y0 + 1.2, p.z, 0, p.ry, 0));
    B.add('oak', bevelBoxGeo(0.03, 0.045, 0.30, 0.012, 1), m4(p.x, y0 + 0.46, p.z, 0, p.ry, 0));
    B.add('brass', sphereGeo(0.018, 6, 5), m4(p.x, y0 + 1.65, p.z));
  }
  // 사슬 힌지 (패널 사이)
  for (const hz of [-3.27, -2.89]) B.add('brass', cylMGeo(0.016, 0.016, 0.1, 8), m4(2.99, 1.42, hz));
  B.flush(G, 'privacyScreen');
}

function buildLoftFurniture(ctx, LG) {
  const { M, rng } = ctx;
  const LG2 = new THREE_NS.Group();
  LG2.name = 'LoftMisc';
  LG.add(LG2);
  const B = createBatch(M);

  /* ── 오래된 참나무 궤짝 (북벽 앞, 두 침대 사이) ── */
  {
    const tx = -1.05, tz = -3.72;
    B.add('oakDark', bevelBoxGeo(0.92, 0.07, 0.54, 0.02, 2), m4(tx, 0.045, tz));
    B.add('oak', bevelBoxGeo(0.86, 0.42, 0.5, 0.03, 2), m4(tx, 0.29, tz));
    B.add('oak', bevelBoxGeo(0.9, 0.17, 0.53, 0.055, 2), m4(tx, 0.585, tz));
    for (const ox of [-0.27, 0.27]) B.add('iron', bevelBoxGeo(0.075, 0.62, 0.54, 0.016, 1), m4(tx + ox, 0.34, tz));
    for (const ox of [-0.44, 0.44]) B.add('brass', sphereGeo(0.022, 7, 5), m4(tx + ox, 0.58, tz + 0.275));
    B.add('iron', bevelBoxGeo(0.14, 0.16, 0.03, 0.018, 2), m4(tx, 0.49, tz + 0.272));
    B.add('brass', bevelBoxGeo(0.08, 0.08, 0.02, 0.014, 2), m4(tx, 0.49, tz + 0.29, 0, 0, Math.PI / 4));
    B.add('char', sphereGeo(0.014, 6, 4), m4(tx, 0.49, tz + 0.3));
  }

  /* ── 창가 팔걸이 의자 (서쪽 난간 옆 — 홀을 내려다보는 자리) ── */
  {
    const ax = -4.28, az = -2.24;
    // 다리 4
    for (const ox of [-0.29, 0.29]) for (const oz of [-0.26, 0.26]) B.add('oakDark', bevelBoxGeo(0.075, 0.36, 0.075, 0.018, 2), m4(ax + ox, 0.18, az + oz));
    // 좌판 + 쿠션
    B.add('oak', bevelBoxGeo(0.68, 0.14, 0.64, 0.045, 2), m4(ax, 0.42, az));
    B.add('clothRed', bevelBoxGeo(0.56, 0.09, 0.52, 0.04, 2), m4(ax, 0.535, az + 0.01, 0, 0, 0));
    // 등받이 (뒤로 살짝 기울임) + 등쿠션
    B.add('oak', bevelBoxGeo(0.68, 0.82, 0.12, 0.045, 2), m4(ax, 0.88, az - 0.31, -0.12, 0, 0));
    B.add('clothRed', bevelBoxGeo(0.54, 0.58, 0.08, 0.035, 2), m4(ax, 0.9, az - 0.235, -0.12, 0, 0));
    for (const ox of [-0.33, 0.33]) {
      B.add('oakDark', bevelBoxGeo(0.11, 0.09, 0.64, 0.03, 2), m4(ax + ox, 0.72, az, 0, 0, 0));
      B.add('oakDark', bevelBoxGeo(0.09, 0.3, 0.09, 0.02, 2), m4(ax + ox, 0.57, az + 0.26));
      B.add('oak', sphereGeo(0.058, 9, 6), m4(ax + ox, 0.78, az + 0.3));
    }
  }

  /* ── 작은 곁탁자 (팔걸이 의자 옆) — 책 · 촛대 · 머그 ── */
  {
    const tx = -3.55, tz = -2.78;
    const ped = latheGeo([[0, 0], [0.14, 0], [0.15, 0.03], [0.06, 0.06], [0.04, 0.14], [0.045, 0.28], [0.04, 0.42], [0.07, 0.48], [0.12, 0.51], [0.13, 0.54], [0, 0.54]], 14);
    B.add('oakDark', ped, m4(tx, 0, tz));
    B.add('oak', slabGeo(0.5, 0.5, 0.045, 0.22, 0.016, 2), m4(tx, 0.5625, tz));
    addBook(ctx, B, tx + 0.05, 0.585, tz + 0.04, 0.21, 0.29, 0.05, 0.35, 'clothBlue');
    const c = addCandleStick(ctx, B, tx - 0.09, 0.585, tz - 0.06, 0.7);
    addFlameSprite(ctx, c.flameX, FLOOR2 + c.flameY, c.flameZ, 0.07, 0xffd27a);
    addMug(ctx, B, tx + 0.12, 0.585, tz - 0.09, 2.2, 'ceramicBlue', 0.85, true);
  }

  /* ── 침대 협탁 (큰 침대 서쪽 머리맡) — 촛불 · 책 · 머그 ── */
  {
    const tx = 0.66, tz = -3.80;
    const ped = latheGeo([[0, 0], [0.16, 0], [0.17, 0.03], [0.07, 0.06], [0.045, 0.14], [0.052, 0.28], [0.045, 0.42], [0.075, 0.48], [0.13, 0.51], [0.15, 0.54], [0.15, 0.58], [0, 0.58]], 16);
    B.add('oakDark', ped, m4(tx, 0, tz));
    B.add('oak', slabGeo(0.54, 0.54, 0.045, 0.25, 0.016, 2), m4(tx, 0.6025, tz));
    addBook(ctx, B, tx + 0.06, 0.625, tz + 0.05, 0.22, 0.3, 0.05, 0.35, 'leather');
    const c = addCandleStick(ctx, B, tx - 0.09, 0.625, tz - 0.06, 0.82);
    addFlameSprite(ctx, c.flameX, FLOOR2 + c.flameY, c.flameZ, 0.08, 0xffd27a);
    addMug(ctx, B, tx + 0.13, 0.625, tz - 0.08, 2.2, 'ceramicGreen', 0.85, true);
    // 작은 약병
    addBottle(ctx, B, tx - 0.15, 0.625, tz + 0.14, 'bottleGreen', 0.65, 1.1);
  }

  /* ── 침대 머리맡 벽 선반 (북벽) + 촛대 ── */
  {
    B.add('oak', bevelBoxGeo(1.5, 0.05, 0.22, 0.02, 2), m4(1.95, 1.62, -3.94));
    for (const bx of [1.35, 2.55]) B.add('oakDark', bevelBoxGeo(0.06, 0.18, 0.18, 0.02, 2), m4(bx, 1.5, -3.94));
    addBottle(ctx, B, 2.42, 1.645, -3.94, 'bottleAmber', 0.8, 0.2);
    addBook(ctx, B, 1.62, 1.645, -3.94, 0.2, 0.27, 0.045, 0.1, 'clothRed');
  }

  /* ── 계단 꼭대기 옆 행잉 등롱은 buildDecor 에서 (월드 좌표) ── */
  B.flush(LG2, 'loftMisc');
}

/* ═══════════════════════════════════════════════════════════════════════════
   6) 소품·분위기 보강 — 샹들리에 · 벽등 4 · 매단 등롱 2 · 페그 옷걸이 · 약초 단 · 자루·상자
   ═══════════════════════════════════════════════════════════════════════════ */
function buildDecor(ctx) {
  const { M, rng, T } = ctx;
  const THREE = ctx.THREE;
  const B = ctx.mainB;

  /* ── 1층 홀 대형 철제 샹들리에 (가로대 z=1.35 · y 5.14 에서 사슬로 매닮) ── */
  {
    const G = new THREE_NS.Group();
    G.name = 'Chandelier';
    ctx.groups.main.add(G);
    const CB = createBatch(M);
    const cx = ANCHORS.chandelier.x, cy = ANCHORS.chandelier.y, cz = ANCHORS.chandelier.z;
    // 사슬 5고리
    for (let i = 0; i < 5; i++) CB.add('ironDark', torusGeo(0.042, 0.009, 5, 10), m4(cx, 5.06 - i * 0.175, cz, 0, (i % 2) * Math.PI / 2, 0));
    CB.add('iron', torusGeo(0.065, 0.015, 6, 14), m4(cx, 4.12, cz));
    // 두 겹 철제 링 (바깥 0.80 · 안 0.48)
    CB.add('iron', torusGeo(0.80, 0.048, 7, 36), m4(cx, cy, cz, Math.PI / 2, 0, 0));
    CB.add('iron', torusGeo(0.48, 0.04, 7, 28), m4(cx, cy + 0.13, cz, Math.PI / 2, 0, 0));
    CB.add('iron', sphereGeo(0.085, 10, 7), m4(cx, cy + 0.14, cz));
    CB.add('iron', cylMGeo(0.05, 0.012, 0.3, 8), m4(cx, cy - 0.18, cz));
    // 스포크 8개 (바깥 링) + 4개 (안 링)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      CB.add('iron', cylMGeo(0.016, 0.016, 0.78, 6), m4(cx + Math.cos(a) * 0.4, cy + 0.06, cz + Math.sin(a) * 0.4, Math.PI / 2, Math.PI / 2 - a, 0));
      CB.add('iron', cylMGeo(0.012, 0.012, 0.5, 6), m4(cx + Math.cos(a + 0.39) * 0.24, cy + 0.14, cz + Math.sin(a + 0.39) * 0.24, Math.PI / 2, Math.PI / 2 - a - 0.39, 0));
      // 양초 접시 + 양초 + 불꽃
      const ox = cx + Math.cos(a) * 0.80, oz = cz + Math.sin(a) * 0.80;
      CB.add('iron', latheGeo([[0, 0], [0.072, 0], [0.082, 0.022], [0.03, 0.032], [0, 0.032]], 10), m4(ox, cy + 0.04, oz));
      CB.add('ironDark', torusGeo(0.05, 0.012, 5, 12, Math.PI * 0.9), m4(ox + Math.cos(a) * 0.085, cy - 0.02, oz + Math.sin(a) * 0.085, 0, -a, -0.5));
      const c = addCandleSimple(ctx, CB, ox, cy + 0.07, oz, 0.92);
      addFlameSprite(ctx, c.flameX, c.flameY, c.flameZ, 0.085, 0xffd27a);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const ox = cx + Math.cos(a) * 0.48, oz = cz + Math.sin(a) * 0.48;
      CB.add('iron', latheGeo([[0, 0], [0.066, 0], [0.076, 0.02], [0.028, 0.03], [0, 0.03]], 10), m4(ox, cy + 0.16, oz));
      const c = addCandleSimple(ctx, CB, ox, cy + 0.19, oz, 0.82);
      addFlameSprite(ctx, c.flameX, c.flameY, c.flameZ, 0.075, 0xffd890);
    }
    CB.flush(G, 'chandelier');
  }

  /* ── 벽등 4개 (문 양옆 · 계단 모서리 · 서벽 북쪽) ── */
  addWallLantern(ctx, ctx.wallB.south, 0.08, 2.16, 4.05, 0, -1, 'DoorLanternL', { parent: ctx.groups.south });
  addWallLantern(ctx, ctx.wallB.south, 2.62, 2.16, 4.05, 0, -1, 'DoorLanternR', { parent: ctx.groups.south });
  addWallLantern(ctx, ctx.wallB.south, 4.56, 2.10, 4.05, 0, -1, 'StairCornerLantern', { parent: ctx.groups.south });
  addWallLantern(ctx, ctx.wallB.west, -5.05, 2.06, -1.82, 1, 0, 'WestLantern', { parent: ctx.groups.west });

  /* ── 바 앞 · 다락 계단 위 매단 철제 등롱 ── */
  addHangingLantern(ctx, B, -2.35, 2.62, -1.08, -2.35, 2.24, -1.42, 'BarLanternL', { links: 3 });
  addHangingLantern(ctx, B, 2.45, 2.62, -1.08, 2.45, 2.24, -1.42, 'BarLanternR', { links: 3 });
  addHangingLantern(ctx, B, ANCHORS.loftLantern.x, 5.08, ANCHORS.loftLantern.z, ANCHORS.loftLantern.x, ANCHORS.loftLantern.y, ANCHORS.loftLantern.z, 'LoftLantern', { links: 8 });

  /* ── 남벽 페그 옷걸이 (서쪽 모퉁이) — 초록 망토 · 가죽 가방 · 바구니 ── */
  {
    const SB = ctx.wallB.south;
    const px0 = -4.32, pz = 4.05;
    SB.add('oakDark', bevelBoxGeo(0.86, 0.11, 0.05, 0.016, 2), m4(px0, 1.78, pz - 0.035));
    for (const ox of [-0.3, 0, 0.3]) {
      SB.add('oak', cylMGeo(0.017, 0.021, 0.14, 8), m4(px0 + ox, 1.78, pz - 0.125, Math.PI / 2, 0, 0));
      SB.add('oak', sphereGeo(0.027, 7, 5), m4(px0 + ox, 1.78, pz - 0.2));
    }
    // 초록 망토 + 두건
    SB.add('clothGreen', bevelBoxGeo(0.36, 0.2, 0.11, 0.05, 2), m4(px0, 1.65, pz - 0.16));
    SB.add('clothGreen', bevelBoxGeo(0.33, 0.74, 0.095, 0.04, 2), m4(px0, 1.2, pz - 0.175));
    SB.add('clothGreen', bevelBoxGeo(0.11, 0.6, 0.07, 0.03, 2), m4(px0 + 0.13, 1.2, pz - 0.15, 0, 0, 0.08));
    SB.add('clothGreen', sphereGeo(1, 10, 7), m4(px0 - 0.14, 1.6, pz - 0.21, 0, 0.2, 0.1, 0.15, 0.2, 0.11));
    SB.add('brass', cylMGeo(0.05, 0.05, 0.03, 10), m4(px0, 1.53, pz - 0.14, Math.PI / 2, 0, 0));
    // 가죽 가방
    SB.add('leather', bevelBoxGeo(0.26, 0.23, 0.11, 0.03, 2), m4(px0 - 0.3, 1.42, pz - 0.15));
    SB.add('leatherDark', bevelBoxGeo(0.27, 0.12, 0.03, 0.02, 2), m4(px0 - 0.3, 1.48, pz - 0.215, 0.12, 0, 0));
    SB.add('brass', bevelBoxGeo(0.035, 0.04, 0.02, 0.008, 1), m4(px0 - 0.3, 1.43, pz - 0.23));
    SB.add('leatherDark', torusGeo(0.072, 0.012, 5, 12, Math.PI), m4(px0 - 0.3, 1.54, pz - 0.12));
    // 바닥 버드나무 바구니(빨래감)
    const bk = latheGeo([[0.0, 0], [0.15, 0], [0.185, 0.04], [0.2, 0.24], [0.21, 0.26], [0.19, 0.26], [0.18, 0.24], [0.16, 0.05]], 16);
    SB.add('oakPale', bk, m4(-4.62, 0.0, 3.66));
    SB.add('linen', sphereGeo(0.16, 10, 7), m4(-4.63, 0.28, 3.65, 0, 0, 0, 1.1, 0.5, 1.0));
    SB.add('clothOchre', sphereGeo(0.12, 10, 7), m4(-4.54, 0.3, 3.68, 0, 0.4, 0, 1.0, 0.4, 0.9));
  }

  /* ── 북서 모퉁이 오크통 + 자루 + 사과 상자 ── */
  addBarrel(ctx, B, -4.55, 0, -3.52, 1.0, 0.4);
  addSack(ctx, B, -3.88, 0, -3.82, 1.0, 0.3);
  addSack(ctx, B, -3.6, 0, -3.86, 0.86, 1.1);
  addCrate(ctx, B, -4.48, 0, -2.95, 0.52, 0.4, 0.46, 0.15, 'oak');
  for (let i = 0; i < 5; i++) B.add(i % 2 ? 'apple' : 'pear', sphereGeo(0.062, 9, 6), m4(-4.56 + (i % 3) * 0.09, 0.44, -3.0 + Math.floor(i / 3) * 0.08));

  /* ── 2층 발코니 아래 모퉁이(동북) 나무 상자 더미 2 + 바구니 ── */
  addCrate(ctx, B, 4.55, 0, -1.72, 0.68, 0.5, 0.62, 0.08, 'oak');
  addCrate(ctx, B, 4.52, 0.5, -1.74, 0.5, 0.38, 0.46, -0.15, 'oakDark');
  addSack(ctx, B, 4.56, 0, -2.35, 0.72, 0.6);

  /* ── 매단 약초 단 (가로대 z=1.35 · 발코니 아래 장선) ── */
  addHerbBundle(ctx, B, -3.25, 5.02, 1.35, 1.0, 0);
  addHerbBundle(ctx, B, -2.78, 5.02, 1.35, 0.9, 1);
  addHerbBundle(ctx, B, -3.72, 5.02, 1.35, 0.95, 0);
  addHerbBundle(ctx, B, -2.55, 2.62, -1.55, 0.85, 1);
  addHerbBundle(ctx, B, 2.6, 2.62, -1.55, 0.85, 0);

  /* ── 1층 동벽 문 옆 작은 나무 걸이 (쟁반·빗자루) ── */
  {
    const EB = ctx.wallB.east;
    // 빗자루 (동벽 남쪽 모서리)
    EB.add('oakDark', cylMGeo(0.022, 0.026, 1.3, 8), m4(4.9, 0.72, 3.78, 0.06, 0, 0.08));
    EB.add('hay', latheGeo([[0, 0], [0.16, 0.03], [0.2, 0.14], [0.14, 0.3], [0.04, 0.32], [0, 0.3]], 12), m4(4.97, 0.0, 3.84, 0.08, 0, 0.08));
    EB.add('rope', torusGeo(0.055, 0.012, 5, 12), m4(4.86, 0.36, 3.73, 0.06, 0, 0.08));
  }
}

function beamQuadGeo(pS0, pS1, pE1, pE0) {
  const g = new THREE_NS.BufferGeometry();
  g.setAttribute('position', new THREE_NS.Float32BufferAttribute([...pS0, ...pS1, ...pE1, ...pE0], 3));
  g.setAttribute('uv', new THREE_NS.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 1, 0], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  g.computeVertexNormals();
  return g;
}

function buildAtmosphere(ctx) {
  const { rng, T, quality } = ctx;
  const THREE = ctx.THREE;
  const G = ctx.groups.main;

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xd9ceb8, 0x5a4632, 0.98);
  hemi.name = 'InnHemi';
  G.add(hemi);
  const amb = new THREE.AmbientLight(0x8f8476, 0.30);
  amb.name = 'InnAmbient';
  G.add(amb);
  // 남쪽 창으로 들어오는 늦오후 황금빛 햇살 (창틀·기둥 그림자가 바닥·러그에 그대로 드리운다)
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.55);
  sun.position.set(2.4, 8.4, 12.2);
  sun.target.position.set(-0.4, 0.5, -0.2);
  sun.name = 'InnSun';
  if (quality !== 'low' && ctx.opts.shadows !== false) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -7.6; sun.shadow.camera.right = 7.6;
    sun.shadow.camera.top = 7.6; sun.shadow.camera.bottom = -7.6;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 0.03;
  }
  G.add(sun); G.add(sun.target);
  ctx.sunLight = sun;

  // 벽난로 화광
  const hearth = new THREE.PointLight(0xffa054, 5.6, 12.5, 1.3);
  hearth.position.set(-4.2, 1.02, 0.0);
  hearth.name = 'HearthPointLight';
  G.add(hearth);
  ctx.hearthLight = hearth; ctx.hearthBase = 5.6;

  // 홀 대형 샹들리에 (호박빛)
  const chand = new THREE.PointLight(0xffbe78, 3.0, 14.5, 1.7);
  chand.position.set(ANCHORS.chandelier.x, ANCHORS.chandelier.y - 0.06, ANCHORS.chandelier.z);
  chand.name = 'ChandelierPointLight';
  G.add(chand);
  ctx.chandelierLight = chand; ctx.chandelierBase = 3.0;

  // 다락 등롱
  const loftL = new THREE.PointLight(0xffbe78, 2.1, 8.0, 1.8);
  loftL.position.set(ANCHORS.loftLantern.x, ANCHORS.loftLantern.y - 0.04, ANCHORS.loftLantern.z);
  loftL.name = 'LoftLanternLight';
  G.add(loftL);
  ctx.loftLanternLight = loftL; ctx.loftLanternBase = 2.1;

  // 바 앞 매단 등롱 (아래 두 등롱 사이)
  const barL = new THREE.PointLight(0xffb872, 2.2, 8.5, 1.8);
  barL.position.set(0.05, 2.15, -1.5);
  barL.name = 'BarLanternLight';
  G.add(barL);
  ctx.barLanternLight = barL; ctx.barLanternBase = 2.2;

  // 백바 선반 · 병 진열을 비추는 따뜻한 은은한 빛 (발코니 아래)
  const backBarL = new THREE.PointLight(0xffb060, 1.35, 5.2, 1.8);
  backBarL.position.set(0.10, 2.02, -3.18);
  backBarL.name = 'BackBarLight';
  G.add(backBarL);
  ctx.backBarLight = backBarL; ctx.backBarBase = 1.35;

  // 2층 침대 협탁 촛불
  const bedC = new THREE.PointLight(0xffc27a, 0.72, 3.6, 2.0);
  bedC.position.set(0.66, FLOOR2 + 0.95, -3.68);
  bedC.name = 'BedCandleLight';
  G.add(bedC);
  ctx.bedCandleLight = bedC; ctx.bedCandleBase = 0.72;
  if (quality === 'low') bedC.visible = false;

  /* ── 창발 햇살 기둥 (가산 셰이더) — 남창 3 + 다락 북창 1 ── */
  ctx.sunbeams = [];
  const defs = [
    { g: beamQuadGeo([-3.85, 2.47, 4.08], [-2.55, 2.47, 4.08], [-1.25, 0.035, 1.55], [-2.75, 0.035, 1.55]), op: 0.22, seed: 1.7 },
    { g: beamQuadGeo([-1.55, 2.47, 4.08], [-0.25, 2.47, 4.08], [0.75, 0.035, 1.5], [-0.85, 0.035, 1.5]), op: 0.19, seed: 5.3 },
    { g: beamQuadGeo([0.70, 4.72, 4.08], [2.10, 4.72, 4.08], [2.35, 0.04, 0.6], [0.25, 0.04, 0.6]), op: 0.16, seed: 9.1 },
    { g: beamQuadGeo([-1.45, 4.67, -4.08], [-0.15, 4.67, -4.08], [0.35, FLOOR2 + 0.04, -2.1], [-1.35, FLOOR2 + 0.04, -2.1]), op: 0.18, seed: 3.9 }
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

  /* ── 햇살 기둥 속을 떠도는 먼지 (1층 42 + 다락 14) ── */
  {
    const DN = 56;
    const pos = new Float32Array(DN * 3);
    const data = [];
    for (let i = 0; i < DN; i++) {
      let base;
      if (i < 42) base = [-3.8 + rng() * 6.4, 0.25 + rng() * 3.9, 0.7 + rng() * 3.3];
      else base = [-1.5 + rng() * 2.3, FLOOR2 + 0.15 + rng() * 1.65, -3.95 + rng() * 1.9];
      data.push({ base, ph: rng() * 6.28, sp: 0.16 + rng() * 0.22, amp: 0.03 + rng() * 0.05 });
      pos[i * 3] = base[0]; pos[i * 3 + 1] = base[1]; pos[i * 3 + 2] = base[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: T.glow, color: 0xffe6b0, size: 0.055, sizeAttenuation: true, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false });
    mat.name = 'dustMotes';
    ctx.registry.mats.push(mat);
    ctx.registry.geos.push(geo);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 7; pts.name = 'SunbeamDustMotes';
    G.add(pts);
    ctx.dustFx = { geo, mat, data };
  }

  /* ── 벽등·등롱·촛불 스프라이트 미세 깜빡임용 목록 ── */
  ctx.lanternSprites = [];
}

/* ═══════════════════════════════════════════════════════════════════════════
   충돌 기준표 · 상호작용 · 휴식 지점 · 출입구 · 스폰
   ═══════════════════════════════════════════════════════════════════════════ */
function distToSeg(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const l2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - x1) * dx + (pz - z1) * dz) / l2, 0, 1);
  return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
}

function circle(id, label, x, z, r, floor) {
  return Object.freeze({ id, label, x, z, r, floor });
}

export const COLLISION = Object.freeze({
  bounds: Object.freeze({ minX: -5.05, maxX: 5.05, minZ: -4.05, maxZ: 4.05 }),
  circles: Object.freeze([
    /* ── 1층 ── */
    circle('hearth', '강돌 벽난로', -4.85, 0.0, 0.95, 1),
    circle('firewoodRack', '장작 선반', -4.75, 2.24, 0.55, 1),
    circle('loftPostL', '다락 기둥(서)', -2.95, -1.14, 0.17, 1),
    circle('loftPostR', '다락 기둥(동)', 3.35, -1.14, 0.17, 1),
    circle('bar1', '바 카운터 1', -2.25, -2.72, 0.72, 1),
    circle('bar2', '바 카운터 2', -1.00, -2.72, 0.72, 1),
    circle('bar3', '바 카운터 3', 0.25, -2.72, 0.72, 1),
    circle('bar4', '바 카운터 4', 1.50, -2.72, 0.72, 1),
    circle('bar5', '바 카운터 5', 2.62, -2.72, 0.72, 1),
    circle('stool0', '바 의자 1', -2.35, -1.92, 0.22, 1),
    circle('stool1', '바 의자 2', -1.45, -1.92, 0.22, 1),
    circle('stool2', '바 의자 3', -0.55, -1.92, 0.22, 1),
    circle('stool3', '바 의자 4', 0.35, -1.92, 0.22, 1),
    circle('stool4', '바 의자 5', 1.25, -1.92, 0.22, 1),
    circle('stool5', '바 의자 6', 2.15, -1.92, 0.22, 1),
    circle('barrel1', '오크통 1', 3.55, -3.65, 0.42, 1),
    circle('barrel2', '오크통 2', 4.35, -3.62, 0.42, 1),
    circle('barrel3', '오크통 3', 3.55, -2.86, 0.42, 1),
    circle('barrel4', '오크통 4(꼭지)', 4.38, -2.84, 0.44, 1),
    circle('barrelNW', '오크통(북서)', -4.55, -3.52, 0.42, 1),
    circle('sackNW', '곡물 자루', -3.74, -3.84, 0.34, 1),
    circle('cratesNE', '나무 상자 더미', 4.55, -1.72, 0.52, 1),
    circle('table1', '원형 테이블 1', -3.45, 2.65, 0.70, 1),
    circle('bench1a', '벤치 1-북(서)', -3.85, 1.70, 0.34, 1),
    circle('bench1b', '벤치 1-북(동)', -3.05, 1.70, 0.34, 1),
    circle('bench1c', '벤치 1-남(서)', -3.85, 3.60, 0.34, 1),
    circle('bench1d', '벤치 1-남(동)', -3.05, 3.60, 0.34, 1),
    circle('table2', '원형 테이블 2', -0.55, 1.20, 0.70, 1),
    circle('bench2a', '벤치 2-북(서)', -0.95, 0.25, 0.34, 1),
    circle('bench2b', '벤치 2-북(동)', -0.15, 0.25, 0.34, 1),
    circle('bench2c', '벤치 2-남(서)', -0.95, 2.15, 0.34, 1),
    circle('bench2d', '벤치 2-남(동)', -0.15, 2.15, 0.34, 1),
    circle('table3', '원형 테이블 3', 2.55, 1.35, 0.70, 1),
    circle('bench3a', '벤치 3-북(서)', 2.15, 0.40, 0.34, 1),
    circle('bench3b', '벤치 3-북(동)', 2.95, 0.40, 0.34, 1),
    circle('bench3c', '벤치 3-남(서)', 2.15, 2.30, 0.34, 1),
    circle('bench3d', '벤치 3-남(동)', 2.95, 2.30, 0.34, 1),
    /* ── 2층 다락 ── */
    circle('bedDouble', '2층 큰 침대', 1.95, -3.05, 0.96, 2),
    circle('bedside', '침대 협탁', 0.66, -3.80, 0.30, 2),
    circle('bedSingle', '2층 작은 침대', -2.90, -3.50, 0.72, 2),
    circle('trunk', '참나무 궤짝', -1.05, -3.72, 0.46, 2),
    circle('armchair', '팔걸이 의자', -4.28, -2.24, 0.46, 2),
    circle('sideTable', '곁탁자', -3.55, -2.78, 0.28, 2)
  ]),
  rails: Object.freeze([
    Object.freeze({ id: 'loftRail', label: '2층 다락 난간', x1: -5.0, z1: -1.0, x2: 4.02, z2: -1.0, r: 0.12, floor: 2 }),
    Object.freeze({ id: 'stairRail', label: '계단 안쪽 난간', x1: 4.05, z1: -1.0, x2: 4.05, z2: 2.80, r: 0.10, floor: 0 }),
    Object.freeze({ id: 'privacyScreen', label: '객실 칸막이', x1: 2.98, z1: -3.58, x2: 2.98, z2: -2.62, r: 0.10, floor: 2 })
  ]),
  stair: ROOM.stair,
  loft: ROOM.loft,
  isBlocked(x, z, r = 0, y = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return 'invalid';
    const b = COLLISION.bounds;
    if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return 'bounds';
    const s = ROOM.stair, e = 1e-6;
    const inStair = x >= s.x0 - e && x <= s.x1 + e && z >= s.zTop - e && z <= s.zBottom + e;
    const h = getHeight(x, z, y);
    if (inStair) { if (Math.abs(h - y) > 0.55) return 'stair'; }
    else if (h - y > 0.55) return 'stair';
    for (let i = 0; i < COLLISION.rails.length; i++) {
      const rail = COLLISION.rails[i];
      if (rail.floor === 2 && y < FLOOR2 - 0.55) continue;
      if (rail.floor === 1 && y >= FLOOR2 - 0.55) continue;
      if (distToSeg(x, z, rail.x1, rail.z1, rail.x2, rail.z2) < rail.r + r) return rail.id;
    }
    const onLoft = y >= FLOOR2 - 0.55;
    for (let i = 0; i < COLLISION.circles.length; i++) {
      const c = COLLISION.circles[i];
      if (c.floor === 2 && !onLoft) continue;
      if (c.floor === 1 && onLoft) continue;
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < (c.r + r) * (c.r + r)) return c.id;
    }
    return null;
  }
});

export const REST_BUFF = Object.freeze({
  id: 'well_rested', label: '푹 쉰 몸', icon: '🛏️',
  xpMult: 1.10, atkMult: 1.05, durationSec: 600,
  desc: '경험치 +10% · 공격력 +5% (10분)'
});

export const REST_ZONE = Object.freeze({
  id: 'innBedRest', type: 'rest', action: 'rest',
  label: '2층 침대', prompt: '푹 쉬기 — HP·MP 완전 회복 · 아침',
  floor: 2, x: ANCHORS.rest.x, y: ANCHORS.rest.y, z: ANCHORS.rest.z, r: 1.05,
  facing: Math.PI, // 침대(-Z)를 바라본다
  bed: Object.freeze({ x: 1.95, y: FLOOR2, z: -3.05 }),
  heal: Object.freeze({ hp: 1, mp: 1, hpMode: 'full', mpMode: 'full' }),
  buff: REST_BUFF,
  morning: true, dayAdvance: 1, refreshCompanions: true, refreshRumors: true
});

export const INTERACTABLES = Object.freeze([
  Object.freeze({ id: 'innkeeper', type: 'npc', action: 'rumor', label: '여관 주인', prompt: '여관 주인과 이야기 · 소문 듣기', x: 0.80, y: 0, z: -1.35, r: 1.35, floor: 1 }),
  Object.freeze({ id: 'hearth', type: 'hearth', action: 'cook', label: '벽난로', prompt: '불 앞에서 요리하기 · 몸 녹이기', x: -3.50, y: 0, z: 0.0, r: 1.1, floor: 1 }),
  Object.freeze({ id: 'table', type: 'table', action: 'tavern_talk', label: '원형 테이블', prompt: '앉아서 한 잔 · 소문', x: 0.60, y: 0, z: 1.15, r: 1.2, floor: 1 }),
  Object.freeze({ id: 'innBedRest', type: 'rest', action: 'rest', label: '2층 침대', prompt: '푹 쉬기 — HP·MP 완전 회복 · 아침', x: ANCHORS.rest.x, y: ANCHORS.rest.y, z: ANCHORS.rest.z, r: 1.05, floor: 2 }),
  Object.freeze({ id: 'innDoor', type: 'exit', action: 'exit', label: '출입구', prompt: '마을로 나가기', x: 1.40, y: 0, z: 3.62, r: 1.0, floor: 1 })
]);

export const DOOR_EXIT = Object.freeze({
  id: 'innDoor', label: '출입구', prompt: '마을로 나가기', action: 'exit', type: 'exit',
  x: 1.40, y: 0, z: 4.30, innerX: 1.40, innerZ: 3.62, outsideX: 1.40, outsideZ: 5.08,
  yaw: 0, zone: 'hometown', to: 'village'
});

export const SPAWN_POINT = ANCHORS.spawn;

/* ═══════════════════════════════════════════════════════════════════════════
   createDarkEngineInnInterior(THREE, opts) — 메인 API
     opts: { seed, quality:'high'|'low', shadows, reducedMotion, onRest(result) }
   ═══════════════════════════════════════════════════════════════════════════ */
export function createDarkEngineInnInterior(a, b) {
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
  group.name = 'DarkEngineInnInterior';
  const groups = {
    main: new THREE.Group(), loft: new THREE.Group(), north: new THREE.Group(), south: new THREE.Group(),
    east: new THREE.Group(), west: new THREE.Group(), ceiling: new THREE.Group()
  };
  groups.main.name = 'InnMain';
  groups.loft.name = 'InnLoft';
  groups.north.name = 'InnNorth';
  groups.south.name = 'InnSouth';
  groups.east.name = 'InnEast';
  groups.west.name = 'InnWest';
  groups.ceiling.name = 'InnCeiling';
  groups.loft.position.y = FLOOR2;
  for (const k of Object.keys(groups)) group.add(groups[k]);
  const wallGroups = { north: groups.north, south: groups.south, east: groups.east, west: groups.west };
  const wallB = { north: createBatch(M), south: createBatch(M), east: createBatch(M), west: createBatch(M) };
  const ceilB = createBatch(M);
  const mainB = createBatch(M);

  const glassMat = new THREE.MeshBasicMaterial({ map: T.glassGlow, side: THREE.DoubleSide, color: 0xffffff, toneMapped: false });
  glassMat.name = 'windowGlassGlow';
  registry.mats.push(glassMat);

  const ctx = {
    THREE, opts, quality, reducedMotion, seed,
    rng: mulberry32((seed ^ hashSeed('inn-interior')) >>> 0),
    registry, T, M, group, groups, wallGroups, mainB, wallB, ceilB,
    glassMat, glassCount: 0,
    updaters: [], flameMats: [], sunbeams: [], lanternSprites: []
  };

  /* ── 씬 조립 ── */
  buildArchitecture(ctx);
  buildHearth(ctx);
  buildBar(ctx);
  buildTables(ctx);
  buildStairs(ctx);
  buildLoftFloorAndRail(ctx);
  buildDoubleBed(ctx, groups.loft);
  buildSingleBed(ctx, groups.loft);
  buildPrivacyScreen(ctx, groups.loft);
  buildLoftFurniture(ctx, groups.loft);
  buildDecor(ctx);
  buildAtmosphere(ctx);

  /* ── 정적 배치 병합 플러시(재질별 1메시) ── */
  mainB.flush(groups.main, 'innMain');
  for (const k of Object.keys(wallB)) wallB[k].flush(wallGroups[k], 'wall-' + k);
  ceilB.flush(groups.ceiling, 'ceiling');

  /* ── 상태 · 업데이트 ── */
  let time = 0, disposed = false, restCount = 0, lastRest = null;
  let onRestCb = typeof opts.onRest === 'function' ? opts.onRest : null;
  const fxRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);

  function update(dtRaw, tRaw) {
    if (disposed) return;
    const dt = clamp(Number(dtRaw) || 0, 0, 0.05);
    time += dt;
    const t = Number.isFinite(tRaw) ? tRaw : time;

    // 3겹 화염 셰이더 시간 · 깜빡임
    for (const m of ctx.flameMats) {
      m.uniforms.uTime.value = t;
      m.uniforms.uPulse.value = 1 + Math.sin(t * 5.1) * 0.06 + Math.sin(t * 11.3) * 0.03;
    }
    for (const s of ctx.sunbeams) s.material.uniforms.uTime.value = t;

    // 벽난로 화광 · 바닥 빛웅덩이
    const flick = Math.sin(t * 9.3) * 0.5 + Math.sin(t * 17.1) * 0.3 + Math.sin(t * 4.1 + 1.7) * 0.2;
    if (ctx.hearthLight) ctx.hearthLight.intensity = ctx.hearthBase * (1 + flick * 0.16);
    if (ctx.hearthGlowMat) ctx.hearthGlowMat.opacity = 0.42 + flick * 0.08;

    // 샹들리에 · 등롱 · 촛불
    if (ctx.chandelierLight) ctx.chandelierLight.intensity = ctx.chandelierBase * (1 + Math.sin(t * 6.1 + 0.4) * 0.05 + Math.sin(t * 10.7) * 0.03);
    if (ctx.loftLanternLight) ctx.loftLanternLight.intensity = ctx.loftLanternBase * (1 + Math.sin(t * 8.3 + 1.2) * 0.06 + Math.sin(t * 13.1) * 0.04);
    if (ctx.barLanternLight) ctx.barLanternLight.intensity = ctx.barLanternBase * (1 + Math.sin(t * 7.7 + 2.3) * 0.06 + Math.sin(t * 12.1) * 0.03);
    if (ctx.backBarLight) ctx.backBarLight.intensity = ctx.backBarBase * (1 + Math.sin(t * 8.9 + 0.9) * 0.05 + Math.sin(t * 12.7) * 0.03);
    if (ctx.bedCandleLight) ctx.bedCandleLight.intensity = ctx.bedCandleBase * (1 + Math.sin(t * 11.7 + 0.7) * 0.12 + Math.sin(t * 6.3) * 0.06);

    // 문턱 매트 · 문틈 빛줄 숨쉬기
    M.mat.emissiveIntensity = 0.34 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.2));
    if (ctx.doorLeakMat) ctx.doorLeakMat.opacity = 0.64 + 0.1 * Math.sin(t * 2.6);
    if (ctx.doorPoolMat) ctx.doorPoolMat.opacity = 0.28 + 0.06 * Math.sin(t * 2.2 + 1);

    // 숯불 · 불씨 밝기
    M.ember.emissiveIntensity = 2.1 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3.1) + 0.25 * Math.sin(t * 7.7));

    // 불티(엠버) 상승
    const ef = ctx.emberFx;
    if (ef) {
      const arr = ef.geo.attributes.position.array;
      for (let i = 0; i < ef.data.length; i++) {
        const d = ef.data[i];
        d.age += dt;
        if (d.age >= d.life) { d.age = 0; d.dx = (fxRng() - 0.5) * 0.44; d.dz = (fxRng() - 0.5) * 1.0; }
        const k = d.age / d.life;
        arr[i * 3] = ef.hx + d.dx + Math.sin(t * 2.1 + d.ph) * d.sw * (0.4 + k) * 0.7;
        arr[i * 3 + 1] = 0.34 + d.vy * d.age * (0.7 + 0.3 * (1 - k));
        arr[i * 3 + 2] = d.dz + Math.cos(t * 1.7 + d.ph) * 0.03;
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
        arr[i * 3 + 1] = 6.98 + d.rise * d.age;
        arr[i * 3 + 2] = 0 + d.dz + Math.cos(t * 0.8 + d.ph) * 0.06 * k;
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
      df.mat.opacity = 0.6 + 0.12 * Math.sin(t * 1.3);
    }

    // 휴식 지점 호박빛 고리 (천천히 숨쉬기)
    if (ctx.restMarkerMat) ctx.restMarkerMat.opacity = 0.36 + 0.16 * (0.5 + 0.5 * Math.sin(t * 2.1));
    if (ctx.restMarkerSpriteMat) ctx.restMarkerSpriteMat.opacity = 0.24 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2.1 + 0.7));

    // 촛불 스프라이트 업데이터
    for (const fn of ctx.updaters) fn(dt, t);
  }

  /** 휴식 — HP·MP 100% 풀회복 + 「푹 쉰 몸」 버프 + 아침 전환 + 동료/소문 갱신 요청. onRest 콜백 호출. */
  function rest(payload) {
    if (disposed) return null;
    restCount += 1;
    const p = (payload && typeof payload === 'object') ? payload : {};
    const result = {
      zone: REST_ZONE.id, type: 'rest', floor: 2,
      heal: { hp: 1, mp: 1, hpMode: 'full', mpMode: 'full' },
      buff: Object.assign({}, REST_BUFF),
      morning: true, dayAdvance: 1,
      refreshCompanions: true, refreshRumors: true,
      companionRefresh: true, rumorRefresh: true,
      restCount,
      day: Number.isFinite(p.day) ? p.day + 1 : null,
      at: { x: REST_ZONE.x, y: REST_ZONE.y, z: REST_ZONE.z }
    };
    lastRest = result;
    let callbackResult;
    if (typeof onRestCb === 'function') {
      try { callbackResult = onRestCb(result); }
      catch (e) { result.callbackError = String((e && e.message) || e); }
    }
    return Object.assign({}, result, callbackResult === undefined ? {} : { callbackResult });
  }

  /** 상호작용('innkeeper' | 'hearth' | 'table' | 'innBedRest' | 'innDoor') → 결과 객체 */
  function interact(id, payload) {
    if (disposed) return null;
    const it = INTERACTABLES.find(o => o.id === id);
    if (!it) return null;
    if (it.action === 'rest') return rest(payload);
    if (it.action === 'exit') return Object.assign({ ok: true }, DOOR_EXIT);
    if (it.action === 'rumor') return { ok: true, id: it.id, type: 'rumor', label: it.label, pool: 'inn_rumors', refresh: true };
    if (it.action === 'cook') return { ok: true, id: it.id, type: 'cook', label: it.label, station: 'hearth' };
    if (it.action === 'tavern_talk') return { ok: true, id: it.id, type: 'tavern_talk', label: it.label, pool: 'inn_rumors' };
    return { ok: true, id: it.id, type: it.type };
  }

  function setOnRest(fn) { onRestCb = typeof fn === 'function' ? fn : null; }

  /** 카메라가 벽 바깥으로 나가면 가까운 벽·천장을 숨겨 내부를 보여준다(컷어웨이).
   *  카메라 객체(camera) 또는 Vector3(position) 모두 받는다. 2층(다락)에서도 벽·천장이 시야를 가리지 않는다. */
  function cullForCamera(cam) {
    if (!cam) return;
    const p = (cam.isVector3 || (typeof cam.x === 'number' && typeof cam.z === 'number')) ? cam : cam.position;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const py = Number.isFinite(p.y) ? p.y : 1.5;
    groups.south.visible = !(p.z > ROOM.maxZ + 0.2);
    groups.north.visible = !(p.z < ROOM.minZ - 0.2);
    groups.east.visible = !(p.x > ROOM.maxX + 0.2);
    groups.west.visible = !(p.x < ROOM.minX - 0.2);
    // 방 밖(디오라마 조감)에서는 천장 서까래·들보를 숨겨 내부가 가리지 않게. 2층에 있으면(방 안 수평 경계 안) 천장은 그대로 보인다.
    const insideXZ = Math.abs(p.x) <= ROOM.maxX + 0.15 && Math.abs(p.z) <= ROOM.maxZ + 0.15;
    groups.ceiling.visible = insideXZ;
    // 2층 카메라(y ≥ 2.3)가 방 안에 있으면 다락 위 벽면·천장을 그대로 두어 2층 시야를 가리지 않는다
    if (insideXZ && py >= FLOOR2 - 0.5) {
      groups.south.visible = groups.south.visible && !(p.z > ROOM.maxZ - 0.05); // 방 안이면 이미 true
      groups.ceiling.visible = true;
    }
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
    ctx.sunbeams.length = 0;
  }

  // 초기 상태 반영
  update(0);

  return {
    moduleId: MODULE_ID, version: MODULE_VERSION,
    group,
    room: ROOM,
    presets: CAMERA_PRESETS,
    anchors: ANCHORS,
    interactables: INTERACTABLES,
    doorExit: DOOR_EXIT,
    restZone: REST_ZONE,
    spawnPoint: SPAWN_POINT,
    collision: COLLISION,
    colliders: COLLISION.circles,
    bounds: COLLISION.bounds,
    getHeight,
    getFloorAt,
    getStats,
    update,
    cullForCamera,
    rest,
    interact,
    setOnRest,
    getRestCount: () => restCount,
    getLastRest: () => lastRest,
    dispose
  };
}

export default createDarkEngineInnInterior;
