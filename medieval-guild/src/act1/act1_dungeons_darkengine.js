// act1_dungeons_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 비정형 던전 3종 다크엔진 3D 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정(2026-12-25) — 네모 방 나열 금지! 1막 던전 3곳을 다크엔진(0원 · 절차 PBR · 베벨 곡면 · 입체 조명)으로 독립 제작:
//     1) wolf_den        「버려진 늑대 굴」  — 곡선 자연 동굴 · 천장 채광 구멍(오후 햇살 빔) · 계단식 바위 턱 · 지하 개울 · 뿌리 아치
//                                              · 입구 모닥불 횃불 · 보스 「잿빛 송곳니」 영역 · 마을 복귀 포탈
//     2) ore_vein        「숨겨진 광맥 굴」  — Y/T자 갱도 교차로 · 목재 갱도 지지대 · 곡선 광차 레일 + 광차 · 깜빡이는 벽 등롱
//                                              · 푸른 마석/철광석 광맥 · 경사 하강 터널 · 보스 「녹슨 곡괭이 거인」 영역 · 마을 복귀 포탈
//     3) forgotten_crypt 「잊혀진 지하 묘지」 — 14세기 고딕 아치 열주 회랑 · 깨진 석관 우회 동선 · 흔들리는 벽 횃불 · 철창 게이트(포트컬리스)
//                                              · 천장 쇠창살 푸른 달빛 · 원형/십자 제단 보스 홀 「묘지의 수호기사」 · 마을 복귀 포탈
//
// · 시각 기준표: downloads/dungeon1-wolf-den-concept.png · dungeon2-ore-vein-concept.png · dungeon3-forgotten-crypt-concept.png
// · 엔진 안전 규칙: UnrealBloomPass / EffectComposer / HalfFloat 0건 (iPhone Safari 60fps 안전) ·
//   외부 CDN·이미지 0건 (순수 Three.js r169 로컬 벤더 + 절차 DataTexture PBR/노멀/거칠기 + 범프) ·
//   PR #756 고향 마을 · PR #769 여관 실내 퀄리티 이상 · Math.random 금지(시드 mulberry32 고정).
// · 귀환 포탈: archive/v93-legacy/src/town_portal_return.js 규격의 푸른 타운 포탈(color 'blue' · entryRadius 1.5 ·
//   보스 격파 후 개방 → active 상태에서 걸어 들어가 마을 복귀 · to:'village'). archive 원본 무수정.
// · 파일 격리: 신규 파일 3개만 — 이 모듈 · medieval-guild/dungeons-preview.html · medieval-guild/qa/test_dungeons_darkengine.mjs
//   (act1.html · act1_hometown/east_field/inn_interior_darkengine.js 절대 무수정)
//
// · 공개 API:
//     import { createDungeonScene, DUNGEON_IDS, DUNGEON_META, getHeight, COLLISION, SPAWNS, PORTAL, CAMERA_PRESETS }
//       from './src/act1/act1_dungeons_darkengine.js';
//     const d = createDungeonScene('wolf_den', { quality: 'high', shadows: true });   // 또는 createDungeonScene(THREE, 'wolf_den', opts)
//     scene.add(d.group);
//     d.update(dt, t);                       // 3겹 GLSL 불꽃 · 햇살/달빛 빔 · 횃불/등롱 깜빡임 · 개울 흐름 · 마석 발광 · 포탈 소용돌이
//     d.cullForCamera(camera.position);      // 카메라가 밖이면 가까운 벽·천장을 숨김(디오라마 컷어웨이) · 안이면 전부 표시
//     d.getHeight(x, z);                     // 던전별 높이(계단식 바위 턱 · 경사 갱도 · 제단 단)
//     d.collision.isBlocked(x, z, r, y)      // 경계(비정형 외곽) · 원형 장애물 · 턱 단차 규칙
//     d.spawnPoint · d.bossAnchor · d.portal (return portal) · d.portalZone · d.interactables · d.presets
//     d.defeatBoss() / d.activatePortal() / d.returnToTown()   → 보스 격파 → 푸른 귀환 포탈 개방 → 마을 복귀
//     d.dispose()
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE_NS from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'act1_dungeons_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x0d0e6e05;
export const TAU = Math.PI * 2;

export const DUNGEON_IDS = Object.freeze(['wolf_den', 'ore_vein', 'forgotten_crypt']);

export const DUNGEON_META = Object.freeze({
  wolf_den: Object.freeze({
    id: 'wolf_den', name: '버려진 늑대 굴', icon: '🐺', tag: '1막 주 던전 · 곡선 자연 동굴',
    desc: '천장 채광 구멍으로 오후 햇살이 내려앉은 계단식 바위 턱 · 지하 개울 · 뿌리 아치',
    boss: Object.freeze({ id: 'boss_ashfang', name: '잿빛 송곳니', title: '우두머리 들개', icon: '🐺' }),
    clearReward: Object.freeze({ id: 'ashfang_ring', name: '잿빛 송곳니 반지', tier: 'unique' })
  }),
  ore_vein: Object.freeze({
    id: 'ore_vein', name: '숨겨진 광맥 굴', icon: '⛏️', tag: '반복 던전 · 하루 1회 리셋 · Y자 갱도',
    desc: '목재 지지대와 곡선 광차 레일이 갈라지는 갱도 교차로 · 푸른 마석 광맥 · 경사 하강 터널',
    boss: Object.freeze({ id: 'boss_rustpick', name: '녹슨 곡괭이 거인', title: '폐광의 주인', icon: '⛏️' }),
    clearReward: Object.freeze({ id: 'wind_boots', name: '바람 찢는 장화', tier: 'unique' })
  }),
  forgotten_crypt: Object.freeze({
    id: 'forgotten_crypt', name: '잊혀진 지하 묘지', icon: '💀', tag: '고난도 정예 던전 · 고딕 열주 회랑',
    desc: '14세기 고딕 아치 열주 회랑 · 깨진 석관 우회 동선 · 철창 게이트 · 푸른 달빛 원형 제단 홀',
    boss: Object.freeze({ id: 'boss_cryptguard', name: '묘지의 수호기사', title: '잠들지 않는 파수꾼', icon: '💀' }),
    clearReward: Object.freeze({ id: 'dawn_hearth_sword', name: '여명의 화덕 대검', tier: 'unique' })
  })
});

/* ═══════════════════════════════════════════════════════════════════════════
   수학 · 시드 PRNG · 주기 노이즈 (여관·고향 마을 모듈과 동일 규칙)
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
function distToSeg(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-12) return Math.hypot(px - x1, pz - z1);
  let t = ((px - x1) * dx + (pz - z1) * dz) / l2;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
}
/** 폴리라인 최근접 — 거리 d 와 진행 파라미터 t(0..1) 반환 */
function polyNearest(pts, x, z) {
  let best = { d: Infinity, t: 0, seg: 0, x: 0, z: 0 };
  let total = 0;
  const lens = [];
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); lens.push(l); total += l; }
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    let t = l2 > 1e-12 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l2 : 0;
    t = clamp(t, 0, 1);
    const qx = a[0] + dx * t, qz = a[1] + dz * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best.d) best = { d, t: (acc + lens[i] * t) / (total || 1), seg: i, x: qx, z: qz };
    acc += lens[i];
  }
  best.total = total;
  return best;
}

/* ═══════════════════════════════════════════════════════════════════════════
   던전별 높이 함수 — 계단식 바위 턱(wolf) · 경사 갱도(ore) · 제단 단(crypt)
   ═══════════════════════════════════════════════════════════════════════════ */
export const WOLF = Object.freeze({
  chamber: Object.freeze({ cx: 0, cz: 1.6, rx: 7.4, rz: 6.2 }),
  entrance: Object.freeze({ x0: 0, z0: 13.6, x1: 0, z1: 6.4, r: 2.05 }),
  corridor: Object.freeze({ pts: Object.freeze([[0.0, -2.8], [-1.6, -5.2], [-2.9, -7.2]]), r: 2.15 }),
  den: Object.freeze({ cx: -4.6, cz: -8.8, rx: 5.4, rz: 4.4 }),
  shelf: Object.freeze({ cx: 1.9, cz: -1.0, rx: 3.3, rz: 2.5, top: 0.95 }),
  stream: Object.freeze([[5.4, 6.6], [4.9, 4.0], [5.3, 1.4], [4.7, -1.2], [4.9, -3.4]]),
  streamHalf: 0.85, streamDepth: 0.55
});

export function heightWolfDen(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  let h = 0.045 * Math.sin(x * 0.55 + 0.4) * Math.cos(z * 0.47 - 0.3) + 0.03 * Math.sin(x * 1.3 + z * 0.9);
  // 계단식 바위 턱 — 중심은 평평, 가장자리 0.62 폭 경사(돌계단 메시가 이 경사를 덮는다)
  {
    const s = WOLF.shelf;
    const u = Math.hypot((x - s.cx) / s.rx, (z - s.cz) / s.rz);
    if (u < 1) {
      const k = 1 - smoothstep01((u - 0.80) / 0.20);
      h += s.top * k;
    }
  }
  // 지하 개울 — 가장자리에서 부드럽게 파인 trough
  {
    const q = polyNearest(WOLF.stream, x, z);
    const half = WOLF.streamHalf;
    if (q.d < half) {
      const k = 1 - smoothstep01((q.d - 0.28) / (half - 0.28));
      h -= WOLF.streamDepth * k;
    }
  }
  return h;
}

export const ORE = Object.freeze({
  junction: Object.freeze({ cx: 0, cz: 0.6, rx: 4.4, rz: 3.8 }),
  vestibule: Object.freeze({ cx: 0, cz: 11.6, rx: 3.0, rz: 2.4 }),
  entrance: Object.freeze({ pts: Object.freeze([[0, 12.4], [0, 8.4], [0.2, 5.2], [0, 2.6]]), r: 1.5, y0: 0, y1: 0 }),
  west: Object.freeze({ pts: Object.freeze([[-2.2, 0.4], [-5.0, -0.4], [-8.2, -2.2], [-10.6, -4.2]]), r: 1.4, y0: 0, y1: -1.5 }),
  north: Object.freeze({ pts: Object.freeze([[0.2, -1.6], [0.2, -4.0], [0.2, -6.2]]), r: 1.4, y0: 0, y1: 0 }),
  east: Object.freeze({ pts: Object.freeze([[2.2, 0.2], [4.6, -1.4], [6.2, -4.4], [7.6, -7.0]]), r: 1.5, y0: 0, y1: -2.2 }),
  boss: Object.freeze({ cx: 8.6, cz: -8.8, rx: 4.6, rz: 4.0, y: -2.2 })
});

function rampAlong(pts, x, z, y0, y1) {
  const q = polyNearest(pts, x, z);
  const t = smoothstep01(q.t);
  return lerp(y0, y1, t);
}
export function heightOreVein(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  let h = 0.03 * Math.sin(x * 0.9 + 0.5) * Math.cos(z * 0.8);
  // 보스 방(숨은 방) 바닥 -2.2
  const b = ORE.boss;
  const ub = Math.hypot((x - b.cx) / b.rx, (z - b.cz) / b.rz);
  if (ub < 1) h += b.y + 0.04 * Math.sin(x * 0.8) * Math.cos(z * 0.7);
  // 경사 터널은 각각 자기 구간에서만 경사를 적용(교차로 혼선 방지)
  const qe = polyNearest(ORE.east.pts, x, z);
  if (qe.d < ORE.east.r && ub >= 1) h += rampAlong(ORE.east.pts, x, z, ORE.east.y0, ORE.east.y1) + 0.02 * Math.sin(x * 0.8);
  const qw = polyNearest(ORE.west.pts, x, z);
  if (qw.d < ORE.west.r) h += rampAlong(ORE.west.pts, x, z, ORE.west.y0, ORE.west.y1) + 0.02 * Math.cos(z * 0.9);
  return h;
}

export const CRYPT = Object.freeze({
  nave: Object.freeze({ minX: -8.4, maxX: 8.4, minZ: -8.6, maxZ: 10.2 }),
  vestibule: Object.freeze({ minX: -3.2, maxX: 3.2, minZ: 10.2, maxZ: 13.2 }),
  apse: Object.freeze({ cx: 0, cz: -11.8, r: 5.2 }),
  dais: Object.freeze({ cx: 0, cz: -11.8, r0: 2.6, r1: 3.2, h0: 0.5, h1: 0.25 }),
  columnsX: 3.7,
  columnsZ: Object.freeze([7.6, 3.6, -0.4, -4.4]),
  gateZ: -8.05
});

export function heightCrypt(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const a = CRYPT.apse, d = CRYPT.dais;
  const r = Math.hypot(x - a.cx, z - a.cz);
  if (r <= d.r1) {
    if (r <= d.r0) return d.h0;
    const k = 1 - smoothstep01((r - d.r0) / (d.r1 - d.r0));
    return lerp(d.h1, d.h0, clamp(k * 1.0, 0, 1));
  }
  return 0;
}

export function getHeight(x, z, dungeonId = 'wolf_den') {
  if (dungeonId === 'ore_vein') return heightOreVein(x, z);
  if (dungeonId === 'forgotten_crypt') return heightCrypt(x, z);
  return heightWolfDen(x, z);
}

/* ═══════════════════════════════════════════════════════════════════════════
   절차 PBR 텍스처 팩토리 — 알베도 + 노멀 + 거칠기(DataTexture · 외부 이미지 0건)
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
   절차 PBR 텍스처 — 동굴 암반 · 이끼 · 자갈 바닥 · 개울물 · 나무뿌리 · 갱도 목재 · 녹슨 쇠 · 광석 ·
   고딕 판석 · 성벽 석재 · 조각석 · 묘지 문장 천 · 철창 · 공통 글로우/연기/빔
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTextures(f, id) {
  const T = {};

  /* — 공통 알파(글로우 · 연기 · 스월) — */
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
  /* 채광 구멍 햇살 — 부드러운 원형 그라디언트 (가산) */
  T.skylight = f.createAlphaTex(96, 96, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const n = 0.8 + 0.2 * pfbm(u, v, 5, 5, 9101, 2);
    const a = Math.pow(clamp(1 - d, 0, 1), 1.55) * n;
    return [255, 222, 168, c8(a * 255)];
  }, { wrapS: THREE_NS.ClampToEdgeWrapping, wrapT: THREE_NS.ClampToEdgeWrapping, srgb: true });
  /* 밤하늘 구멍 — 달빛 코어 + 짙푸른 가장자리 */
  T.night = f.createAlphaTex(96, 96, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const core = Math.pow(clamp(1 - d * 1.15, 0, 1), 2.4);
    const a = Math.pow(clamp(1 - d, 0, 1), 0.55);
    const r = lerp(40, 176, core), g = lerp(64, 206, core), b = lerp(112, 250, core);
    return [c8(r), c8(g), c8(b), c8(a * 255)];
  }, { wrapS: THREE_NS.ClampToEdgeWrapping, wrapT: THREE_NS.ClampToEdgeWrapping, srgb: true });

  if (id === 'wolf_den' || id === 'ore_vein') {
    /* 1) 동굴 암반 — 지층(strata) 줄무늬 + 균열 + 이끼 낀 음영 (회갈색) */
    const caveRockFn = (seed, base, stain) => (u, v) => {
      const warp = pfbm(u, v, 3, 3, seed + 5, 2) - 0.5;
      const strata = pfbm(u * 0.35 + warp * 0.2, v * 3.1 + warp * 0.6, 2, 6, seed, 3);
      const grain = pfbm(u, v, 26, 26, seed + 11, 3);
      const crackN = Math.abs(pfbm(u, v, 4, 4, seed + 23, 2) - 0.5);
      const crack = crackN < 0.018 ? 0.45 : crackN < 0.04 ? 0.78 : 1;
      const band = 0.5 + 0.5 * Math.sin((v * 7.0 + strata * 3.4) * TAU * 0.5);
      const t = clamp(0.32 + strata * 0.46 + band * 0.14 + (grain - 0.5) * 0.3, 0, 1);
      let r = lerp(base[0] * 0.55, base[0] * 1.32, t) * crack;
      let g = lerp(base[1] * 0.55, base[1] * 1.32, t) * crack;
      let b = lerp(base[2] * 0.55, base[2] * 1.32, t) * crack;
      const st = smoothstep01((pfbm(u, v, 3, 3, seed + 31, 2) - 0.52) / 0.24) * stain;
      r = lerp(r, 58, st * 0.55); g = lerp(g, 84, st * 0.55); b = lerp(b, 40, st * 0.55);
      const wet = smoothstep01((pfbm(u, v, 2, 2, seed + 41, 2) - 0.45) / 0.3);
      r *= 1 - wet * 0.18; g *= 1 - wet * 0.15; b *= 1 - wet * 0.08;
      return { r: c8(r), g: c8(g), b: c8(b), h: 0.25 + strata * 0.4 + grain * 0.3 - (crack < 1 ? 0.25 : 0), rough: lerp(0.94, 0.62, wet) };
    };
    T.caveRock = f.createPBR(160, caveRockFn(2101, [128, 116, 102], 0.75), { strength: 2.6 });
    T.caveRockWarm = f.createPBR(144, caveRockFn(2143, [152, 132, 104], 0.35), { strength: 2.4 });
    T.caveRockDark = f.createPBR(128, caveRockFn(2177, [92, 86, 82], 0.55), { strength: 2.8 });

    /* 2) 이끼 — 짙은 초록 벨벳 (욕조 덩어리) */
    T.moss = f.createPBR(128, (u, v) => {
      const cl = pfbm(u, v, 6, 6, 2203, 3);
      const fine = pn(u, v, 60, 60, 2207);
      const t = clamp(0.35 + cl * 0.7 + fine * 0.15, 0, 1);
      return { r: c8(lerp(28, 68, t)), g: c8(lerp(44, 92, t)), b: c8(lerp(20, 38, t)), h: 0.35 + cl * 0.4 + fine * 0.25, rough: 0.95 };
    }, { strength: 2.0 });

    /* 3) 동굴 바닥 — 자갈·흙 (따뜻한 흙빛 + 작은 돌) */
    T.gravel = f.createPBR(160, (u, v) => {
      const c = voronoi(u, v, 10, 2301);
      const pebble = smoothstep01((c.edge - 0.03) / 0.1);
      const idh = ihash2(c.id % 11, Math.floor(c.id / 11) % 11, 2303);
      const n = pfbm(u, v, 5, 5, 2307, 3);
      const fine = pn(u, v, 70, 70, 2309);
      let r = lerp(86, 132, n) * (0.86 + idh * 0.3);
      let g = lerp(70, 108, n) * (0.86 + idh * 0.28);
      let b = lerp(48, 76, n) * (0.86 + idh * 0.25);
      r = lerp(r * 0.78, r * 1.12, pebble); g = lerp(g * 0.78, g * 1.1, pebble); b = lerp(b * 0.78, b * 1.08, pebble);
      r += (fine - 0.5) * 26; g += (fine - 0.5) * 22; b += (fine - 0.5) * 16;
      return { r: c8(r), g: c8(g), b: c8(b), h: 0.3 + pebble * 0.35 + n * 0.25 + fine * 0.1, rough: 0.93 };
    }, { strength: 2.4 });

    /* 4) 개울물 — 짙은 청록 표면 + 잔물결 노멀 (UV 스크롤) */
    T.water = f.createPBR(128, (u, v) => {
      const w = pfbm(u + 0.13 * Math.sin(v * 6.0), v, 8, 4, 2401, 3);
      const rip = pfbm(u * 2, v * 1.2, 16, 8, 2405, 2);
      const t = 0.5 + 0.5 * Math.sin((w * 4 + rip * 2) * Math.PI);
      return { r: c8(16 + t * 28), g: c8(48 + t * 50), b: c8(58 + t * 58), h: 0.5 + (w - 0.5) * 0.7 + (rip - 0.5) * 0.4, rough: 0.12 + t * 0.08 };
    }, { strength: 1.5 });

    /* 5) 나무뿌리 껍질 — 그놈 꼬인 결 */
    T.bark = f.createPBR(128, (u, v) => {
      const warp = pfbm(u, v, 3, 3, 2501, 2) - 0.5;
      const ridge = pfbm(u + warp * 0.25, v * 3.4, 2, 10, 2503, 3);
      const fine = pn(u, v, 40, 12, 2507);
      const t = clamp(ridge * 1.1 + (fine - 0.5) * 0.2, 0, 1);
      return { r: c8(lerp(44, 104, t)), g: c8(lerp(34, 84, t)), b: c8(lerp(22, 54, t)), h: 0.3 + ridge * 0.6 + fine * 0.08, rough: 0.92 };
    }, { strength: 2.6 });

    /* 6) 뼈 — 누런 상아빛 + 얼룩 */
    T.bone = f.createPBR(96, (u, v) => {
      const n = pfbm(u, v, 5, 5, 2601, 2);
      const crack = Math.abs(pfbm(u, v, 3, 3, 2605, 2) - 0.5) < 0.02 ? 0.6 : 1;
      const t = 0.82 + n * 0.28;
      return { r: c8(196 * t * crack), g: c8(182 * t * crack), b: c8(148 * t * crack), h: 0.5 + n * 0.3, rough: 0.82 };
    }, { strength: 1.4 });
  }

  if (id === 'ore_vein') {
    /* 7) 갱도 목재 — 거친 기둥·들보 (짙은 참나무) */
    function woodGrain(u, v, seed, fy = 9, fx = 2) {
      const warp = pfbm(u, v, 2, 3, seed + 3, 2) - 0.5;
      const bands = pfbm(u + warp * 0.12, v, fx, fy, seed, 3);
      const fine = pfbm(u + warp * 0.06, v, 4, fy * 3, seed + 31, 2);
      return clamp(0.5 + (bands - 0.5) * 1.9 + (fine - 0.5) * 0.75, 0, 1);
    }
    T.timber = f.createPBR(144, (u, v) => {
      const g = woodGrain(u, v, 3101, 8, 2);
      const rot = smoothstep01((pfbm(u, v, 3, 3, 3103, 2) - 0.56) / 0.25);
      const r = lerp(62, 142, g), gg = lerp(44, 104, g), b = lerp(26, 62, g);
      return { r: c8(r * (1 - rot * 0.3)), g: c8(gg * (1 - rot * 0.25)), b: c8(b), h: 0.25 + g * 0.55, rough: 0.72 + 0.2 * (1 - g) };
    }, { strength: 2.4 });
    T.planks = f.createPBR(144, (u, v) => {
      const row = Math.floor(v * 5), fy = v * 5 - row;
      const seam = Math.min(fy, 1 - fy) < 0.045 ? 0.55 : 1;
      const g = woodGrain(u + row * 0.37, v, 3201 + row * 7, 7, 2);
      const knot = ihash2(Math.floor(u * 3), row, 3209) > 0.82 ? 1 : 0;
      const t = clamp(g - knot * 0.35, 0, 1);
      return { r: c8(lerp(70, 146, t) * seam), g: c8(lerp(50, 108, t) * seam), b: c8(lerp(30, 66, t) * seam), h: seam * (0.3 + t * 0.5), rough: 0.82 };
    }, { strength: 2.2 });

    /* 8) 녹슨 쇠 — 광차·레일·등롱 틀 */
    T.rust = f.createPBR(128, (u, v) => {
      const n = pfbm(u, v, 6, 6, 3301, 3);
      const f1 = pn(u, v, 48, 48, 3305);
      const patch = smoothstep01((pfbm(u, v, 4, 4, 3307, 2) - 0.48) / 0.2);
      let r = lerp(74, 132, patch) * (0.8 + n * 0.4);
      let g = lerp(70, 88, patch) * (0.8 + n * 0.4);
      let b = lerp(68, 52, patch) * (0.8 + n * 0.4);
      r += (f1 - 0.5) * 30;
      return { r: c8(r), g: c8(g), b: c8(b), h: 0.45 + n * 0.3 + f1 * 0.15, rough: lerp(0.55, 0.88, patch) };
    }, { strength: 2.0 });

    /* 9) 광석 암반 — 푸른 마석·금속 알갱이 박힌 어두운 바위 */
    T.oreRock = f.createPBR(160, (u, v) => {
      const strata = pfbm(u, v, 3, 7, 3401, 3);
      const grain = pfbm(u, v, 22, 22, 3403, 3);
      const c = voronoi(u, v, 12, 3405);
      const fleck = smoothstep01((c.edge - 0.02) / 0.05) * (ihash2(c.id % 13, 3, 3407) > 0.7 ? 1 : 0);
      const vn = pfbm(u, v, 5, 5, 3409, 2);
      const vein = Math.abs(vn - 0.5) < 0.022 ? 1 : 0;
      let r = lerp(62, 120, strata) * (0.8 + grain * 0.4);
      let g = lerp(60, 114, strata) * (0.8 + grain * 0.4);
      let b = lerp(66, 124, strata) * (0.8 + grain * 0.4);
      // 푸른 마석 광맥
      if (vein) { r = lerp(r, 60, 0.8); g = lerp(g, 150, 0.8); b = lerp(b, 240, 0.85); }
      if (fleck) { r = lerp(r, 90, 0.7); g = lerp(g, 170, 0.75); b = lerp(b, 250, 0.8); }
      return { r: c8(r), g: c8(g), b: c8(b), h: 0.3 + strata * 0.4 + grain * 0.25 + vein * 0.15 + fleck * 0.1, rough: vein || fleck ? 0.32 : 0.9 };
    }, { strength: 2.5 });
  }

  if (id === 'forgotten_crypt') {
    /* 10) 고딕 판석 바닥 — 큰 사각 판 + 균열 + 이끼 낀 틈 */
    T.floor = f.createPBR(176, (u, v) => {
      const gx = 2, gy = 2;
      const px = u * gx, py = v * gy;
      const ix = Math.floor(px), iy = Math.floor(py);
      const fx = px - ix, fy = py - iy;
      const ex = Math.min(fx, 1 - fx), ey = Math.min(fy, 1 - fy);
      const edge = Math.min(ex, ey);
      const seam = edge < 0.028 ? 0.32 : edge < 0.06 ? lerp(0.62, 1, (edge - 0.028) / 0.032) : 1;
      const id = (ix + 3) % gx + ((iy + 5) % gy) * gx;
      const tone = 0.8 + ihash2(id, 5, 4101) * 0.32;
      const n = pfbm(u, v, 6, 6, 4103 + id * 5, 3);
      const fine = pn(u, v, 68, 68, 4109);
      const crack = Math.abs(pfbm(u, v, 3, 3, 4111, 2) - 0.5) < 0.008 ? 0.55 : 1;
      const v0 = lerp(62, 118, n) * tone * seam * crack;
      const damp = smoothstep01((pfbm(u, v, 3, 3, 4113, 2) - 0.55) / 0.2);
      return { r: c8(v0 * 1.02 * (1 - damp * 0.25)), g: c8(v0 * 0.98 * (1 - damp * 0.16)), b: c8(v0 * 0.86 * (1 - damp * 0.05)), h: seam * (0.38 + n * 0.4) + fine * 0.08, rough: lerp(0.86, 0.38, damp) };
    }, { strength: 2.3 });

    /* 11) 성벽 석재(아실라) — 14세기 고딕 성채 쌓은 돌 */
    T.block = f.createPBR(160, (u, v) => {
      const rows = 5, cols = 3;
      const ry = v * rows; const row = Math.floor(ry), fy = ry - row;
      const off = (row % 2) * 0.5;
      const cx = (u * cols + off) % cols; const col = Math.floor(cx), fx = cx - col;
      const ex = Math.min(fx, 1 - fx), ey = Math.min(fy, 1 - fy);
      const mortar = (ex < 0.035 || ey < 0.06) ? 0.36 : (ex < 0.07 || ey < 0.1) ? 0.82 : 1;
      const bid = ((col % cols) + 7) % 7 + (((row % rows) + 9) % 9) * 11;
      const tone = 0.82 + ihash2(bid, 3, 4201) * 0.3;
      const n = pfbm(u, v, 7, 7, 4203, 3);
      const fine = pn(u, v, 60, 60, 4205);
      const v0 = lerp(72, 122, n) * tone * mortar;
      const grime = smoothstep01((pfbm(u, v, 3, 3, 4207, 2) - 0.56) / 0.25);
      let r = v0 * 1.02, g = v0 * 0.99, b = v0 * 0.9;
      r = lerp(r, r * 0.62, grime); g = lerp(g, g * 0.58, grime); b = lerp(b, b * 0.42, grime);
      return { r: c8(r), g: c8(g), b: c8(b), h: mortar * (0.35 + n * 0.42) + fine * 0.08, rough: 0.9 - grime * 0.15 };
    }, { strength: 2.4 });

    /* 12) 조각석 — 기둥·아치·관 재질 (매끄러운 회색 대리석/석회암) */
    T.dressed = f.createPBR(128, (u, v) => {
      const n = pfbm(u, v, 4, 4, 4301, 3);
      const fine = pn(u, v, 50, 50, 4303);
      const vein = Math.abs(pfbm(u, v, 2, 2, 4307, 2) - 0.5) < 0.02 ? 0.82 : 1;
      const t = 0.78 + n * 0.32;
      const damp = smoothstep01((pfbm(u, v, 3, 3, 4309, 2) - 0.58) / 0.2);
      return { r: c8(118 * t * vein * (1 - damp * 0.3)), g: c8(114 * t * vein * (1 - damp * 0.24)), b: c8(104 * t * vein * (1 - damp * 0.14)), h: 0.5 + n * 0.28 + fine * 0.1, rough: lerp(0.72, 0.45, damp) };
    }, { strength: 1.7 });

    /* 13) 묘지 문장 천 — 낡은 회청 자락 + 금빛 해골/십자 문장 */
    T.banner = f.createPBR(144, (u, vRaw) => {
      const v = 1 - vRaw;
      const weave = ((Math.floor(u * 110) + Math.floor(v * 110)) % 2) * 0.06 - 0.03;
      const n = (pfbm(u, v, 5, 5, 4401, 2) - 0.5) * 0.18;
      const rag = (v < 0.07 && ((Math.floor(u * 14) % 2) === 0)) ? 0.55 : 1;
      let r = 52, g = 58, b = 66, h = 0.4;
      const ed = Math.min(u, 1 - u);
      if (ed < 0.07) { r = 148; g = 120; b = 62; h = 0.55; }
      else if (ed < 0.1) { r = 30; g = 30; b = 34; h = 0.4; }
      if (ed >= 0.1) {
        // 십자 + 원형 문장
        const cx = u - 0.5, cy = v - 0.56;
        const ring = Math.abs(Math.hypot(cx, cy * 1.05) - 0.2) < 0.03;
        const cross = (Math.abs(cx) < 0.028 && Math.abs(cy) < 0.2) || (Math.abs(cy + 0.04) < 0.028 && Math.abs(cx) < 0.13);
        if (ring || cross) { r = 176; g = 144; b = 76; h = 0.6; }
        if (v < 0.16) { r = lerp(r, 26, 0.6); g = lerp(g, 24, 0.6); b = lerp(b, 22, 0.6); }
      }
      const m = (1 + weave + n) * rag;
      return { r: c8(r * m), g: c8(g * m), b: c8(b * m), h: h + weave * 2, rough: 0.94 };
    }, { strength: 1.8 });
    f.setClamp(T.banner);

    /* 14) 철창 — 검은 단조 철 + 녹 슬롯 */
    T.ironbar = f.createPBR(96, (u, v) => {
      const n = pfbm(u, v, 5, 5, 4501, 2);
      const rust = smoothstep01((n - 0.52) / 0.22);
      let r = lerp(42, 112, rust) * (0.8 + n * 0.3);
      let g = lerp(42, 76, rust) * (0.8 + n * 0.3);
      let b = lerp(44, 48, rust) * (0.8 + n * 0.3);
      return { r: c8(r), g: c8(g), b: c8(b), h: 0.5 + n * 0.3, rough: 0.6 + rust * 0.25 };
    }, { strength: 1.6 });
  }

  return T;
}

/* ═══════════════════════════════════════════════════════════════════════════
   재질 — 절차 PBR(알베도+노멀+거칠기) · 타일(m) · 금속/유리/발광/수면
   ═══════════════════════════════════════════════════════════════════════════ */
function buildMaterials(T, registry, id) {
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
    normalScale: new THREE_NS.Vector2(1.25, 1.25)
  }, extra), tile);

  /* 공통 불 · 금속 · 뼈 · 포탈 */
  std('char', { color: 0x1a120e, roughness: 0.96 });
  std('ember', { color: 0x2a0f06, emissive: 0xff5a10, emissiveIntensity: 2.2, roughness: 0.9 });
  std('ash', { color: 0x8a8078, roughness: 1 });
  std('iron', { color: 0x2c2a27, metalness: 0.82, roughness: 0.46 });
  std('ironDark', { color: 0x181715, metalness: 0.72, roughness: 0.58 });
  std('steel', { color: 0xa6a49e, metalness: 0.9, roughness: 0.34 });
  std('brass', { color: 0xc08c3a, metalness: 0.85, roughness: 0.36 });
  std('copper', { color: 0xb06a3a, metalness: 0.82, roughness: 0.4 });
  std('wood', { color: 0x6a4a2a, roughness: 0.82 });
  std('woodDark', { color: 0x402c18, roughness: 0.86 });
  std('rope', { color: 0x9a8560, roughness: 0.95 });
  std('bundle', { color: 0xbca86c, roughness: 0.95 });
  std('glassWarm', { color: 0xffdc9a, emissive: 0xffb24a, emissiveIntensity: 1.7, roughness: 0.4 });
  std('glassBlue', { color: 0xbfe0ff, emissive: 0x3f8cff, emissiveIntensity: 1.4, roughness: 0.3 });
  std('wax', { color: 0xefe4c8, roughness: 0.5 });
  std('runeBlue', { color: 0x4a8cff, emissive: 0x2f7cff, emissiveIntensity: 1.6, roughness: 0.35 });
  std('portalStone', { color: 0x4c5560, roughness: 0.8 });
  std('portalDark', { color: 0x1a2028, metalness: 0.5, roughness: 0.5 });
  std('puddle', { color: 0x0e1518, metalness: 0.5, roughness: 0.12 });

  if (id === 'wolf_den' || id === 'ore_vein') {
    pbr('rockA', T.caveRock, 2.6, { side: THREE_NS.DoubleSide });
    pbr('rockB', T.caveRockWarm, 2.6, { color: 0xfff0d8, side: THREE_NS.DoubleSide });
    pbr('rockDark', T.caveRockDark, 2.8, { color: 0xdad6d0, side: THREE_NS.DoubleSide });
    pbr('shelfRock', T.caveRockWarm, 2.2, { color: 0xffe8c4, side: THREE_NS.DoubleSide });
    pbr('moss', T.moss, 1.4, { color: 0x8f9c7c, side: THREE_NS.DoubleSide });
    pbr('gravel', T.gravel, 2.4, { side: THREE_NS.DoubleSide });
    pbr('gravelWet', T.gravel, 1.8, { color: 0x7e8c88, roughnessMap: null, roughness: 0.32, side: THREE_NS.DoubleSide });
    const wm = new THREE_NS.MeshStandardMaterial({ map: T.water.map, normalMap: T.water.normalMap, roughnessMap: T.water.roughnessMap, color: 0x9ed2da, emissive: 0x0b2428, emissiveIntensity: 0.42, roughness: 0.1, metalness: 0.32, transparent: true, opacity: 0.88, normalScale: new THREE_NS.Vector2(1.5, 1.5), side: THREE_NS.DoubleSide });
    wm.name = 'water'; wm.userData.tile = 1; registry.push(wm); M.water = wm;
    pbr('bark', T.bark, 0.9, { side: THREE_NS.DoubleSide });
    pbr('bone', T.bone, 0.6, { side: THREE_NS.DoubleSide });
    std('boneDark', { color: 0x8c8168, roughness: 0.86 });
  }
  if (id === 'ore_vein') {
    pbr('timber', T.timber, 0.95, { side: THREE_NS.DoubleSide });
    pbr('timberDark', T.timber, 0.95, { color: 0xa89480 });
    pbr('planks', T.planks, 0.95, { side: THREE_NS.DoubleSide });
    pbr('rust', T.rust, 0.8, { metalness: 0.45, side: THREE_NS.DoubleSide });
    pbr('oreRock', T.oreRock, 2.4, { side: THREE_NS.DoubleSide });
    std('crystalBlue', { color: 0x2e6fe0, emissive: 0x2f7cff, emissiveIntensity: 1.5, roughness: 0.18, metalness: 0.1 });
    std('crystalPale', { color: 0x8fc4ff, emissive: 0x6fb0ff, emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.05 });
    std('oreGold', { color: 0xc8a04a, metalness: 0.8, roughness: 0.42, emissive: 0x3a2a08, emissiveIntensity: 0.25 });
    std('oreIron', { color: 0x6f747a, metalness: 0.75, roughness: 0.5 });
    std('sack', { color: 0x9a8458, roughness: 0.95 });
  }
  if (id === 'forgotten_crypt') {
    pbr('cryptFloor', T.floor, 2.4, { side: THREE_NS.DoubleSide });
    pbr('cryptFloorDark', T.floor, 2.2, { color: 0xc8c2b4, side: THREE_NS.DoubleSide });
    pbr('block', T.block, 2.6, { side: THREE_NS.DoubleSide });
    pbr('blockDark', T.block, 2.6, { color: 0xb8b2a6, side: THREE_NS.DoubleSide });
    pbr('blockDamp', T.block, 2.2, { color: 0x9fb0a8, side: THREE_NS.DoubleSide });
    pbr('dressed', T.dressed, 1.5, { side: THREE_NS.DoubleSide });
    pbr('dressedDark', T.dressed, 1.5, { color: 0xb9b6ae, side: THREE_NS.DoubleSide });
    pbr('dressedPale', T.dressed, 1.5, { color: 0xfff2dc, side: THREE_NS.DoubleSide });
    pbr('banner', T.banner, 1, { side: THREE_NS.DoubleSide, normalScale: new THREE_NS.Vector2(0.6, 0.6) });
    pbr('ironbar', T.ironbar, 0.7, { metalness: 0.55, side: THREE_NS.DoubleSide });
    pbr('sarcophagus', T.dressed, 1.3, { color: 0xc6c2b8, side: THREE_NS.DoubleSide });
    pbr('sarcophagusDark', T.dressed, 1.3, { color: 0x9c9990, side: THREE_NS.DoubleSide });
    std('bone', { color: 0xd6cbb0, roughness: 0.85 });
    std('boneDark', { color: 0x8c8168, roughness: 0.86 });
    std('candleWax', { color: 0xe8dcc0, roughness: 0.55 });
    std('dust', { color: 0x9aa2a8, roughness: 1 });
  }
  return M;
}

/* ═══════════════════════════════════════════════════════════════════════════
   지오메트리 툴킷 — 미터 UV · 베벨 상자 · 원통 · 튜브 · 병합 배치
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
function cylMGeo(rTop, rBot, h, radial = 12, open = false) {
  const g = new THREE_NS.CylinderGeometry(rTop, rBot, h, radial, 1, open);
  const uv = g.attributes.uv, circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function logGeo(r, len, radial = 12) {
  const g = new THREE_NS.CylinderGeometry(r, r, len, radial, 1, true);
  const uv = g.attributes.uv, circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) { const u0 = uv.getX(i), v0 = uv.getY(i); uv.setXY(i, v0 * len, u0 * circ); }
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
function planeXZGeo(w, d, ws = 1, ds = 1) { const g = new THREE_NS.PlaneGeometry(w, d, ws, ds); g.rotateX(-Math.PI / 2); return g; }
function planeXYGeo(w, h) { return new THREE_NS.PlaneGeometry(w, h); }

/** Catmull-Rom 튜브 (뿌리 · 아치 리브 · 레일) — points: [x,y,z][] */
function tubeGeo(points, radius, tubular = 20, radial = 6, closed = false) {
  const curve = new THREE_NS.CatmullRomCurve3(points.map(p => new THREE_NS.Vector3(p[0], p[1], p[2])), closed);
  return new THREE_NS.TubeGeometry(curve, tubular, radius, radial, closed);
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
function addStrut(b, key, x1, y1, z1, x2, y2, z2, r, radial = 7) {
  const a = new THREE_NS.Vector3(x1, y1, z1), c = new THREE_NS.Vector3(x2, y2, z2);
  const dir = c.clone().sub(a); const len = dir.length();
  const q = new THREE_NS.Quaternion().setFromUnitVectors(new THREE_NS.Vector3(0, 1, 0), dir.clone().normalize());
  const mid = a.clone().add(c).multiplyScalar(0.5);
  const mat = new THREE_NS.Matrix4().compose(mid, q, new THREE_NS.Vector3(1, 1, 1));
  b.add(key, cylMGeo(r, r, len, radial), mat);
}
/** 물체를 점 p에서 q로 향하는 박스 빔(들보) — 단면 w×h · 길이 len */
function addBeamBetween(b, key, x1, y1, z1, x2, y2, z2, w = 0.2, h = 0.24) {
  const a = new THREE_NS.Vector3(x1, y1, z1), c = new THREE_NS.Vector3(x2, y2, z2);
  const dir = c.clone().sub(a); const len = dir.length();
  const q = new THREE_NS.Quaternion().setFromUnitVectors(new THREE_NS.Vector3(1, 0, 0), dir.clone().normalize());
  const mid = a.clone().add(c).multiplyScalar(0.5);
  const mat = new THREE_NS.Matrix4().compose(mid, q, new THREE_NS.Vector3(1, 1, 1));
  b.add(key, bevelBoxGeo(len, h, w, 0.025, 1), mat);
}

/* ═══════════════════════════════════════════════════════════════════════════
   GLSL — 3겹 노이즈 화염 · 가산 빛줄기(햇살/달빛) · 포탈 소용돌이
   (UnrealBloomPass/EffectComposer/HalfFloat 미사용 — iOS Safari 안전)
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

function makeCrossedPlanesGeometry(w, h, planes = 3) {
  const pos = [], uv = [], idx = [];
  for (let k = 0; k < planes; k++) {
    const a = (k / planes) * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    const base = pos.length / 3;
    const hw = w * 0.5;
    const pts = [[-hw, 0], [hw, 0], [hw, h], [-hw, h]];
    for (const q of pts) pos.push(q[0] * ca, q[1], -q[0] * sa);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE_NS.BufferGeometry();
  g.setAttribute('position', new THREE_NS.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE_NS.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** 3겹 노이즈 화염 스택 — 반환 { group, mats } */
function makeFlameStack(scale = 1) {
  const grp = new THREE_NS.Group();
  grp.name = 'FlameStack3Layer';
  const mats = [];
  for (let i = 0; i < 3; i++) {
    const cfg = FIRE_LAYERS[i];
    const mat = new THREE_NS.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSeed: { value: cfg.seed }, uPulse: { value: 1 }, uIntensity: { value: cfg.intensity },
        uCore: { value: new THREE_NS.Color(cfg.core) }, uMid: { value: new THREE_NS.Color(cfg.mid) }, uTip: { value: new THREE_NS.Color(cfg.tip) }
      },
      vertexShader: VERT_UV, fragmentShader: FLAME_FRAG,
      transparent: true, depthWrite: false, blending: THREE_NS.AdditiveBlending, side: THREE_NS.DoubleSide
    });
    mats.push(mat);
    const mesh = new THREE_NS.Mesh(makeCrossedPlanesGeometry(FLAME_DIMS[i][0] * scale, FLAME_DIMS[i][1] * scale, 3), mat);
    mesh.renderOrder = 2 + i;
    mesh.frustumCulled = false;
    grp.add(mesh);
  }
  return { group: grp, mats };
}

/** 가산 빛줄기(햇살·달빛) 원뿔 지오메트리 — u = 줄기 방향(0 위 → 1 아래), v = 둘레 */
function beamGeo(rTop, rBot, h, radial = 16, rings = 6) {
  const pos = [], uv = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const y = -t * h;
    const rad = lerp(rTop, rBot, t);
    for (let c = 0; c <= radial; c++) {
      const a = (c / radial) * TAU;
      pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
      uv.push(t, c / radial);
    }
  }
  for (let r = 0; r < rings; r++) for (let c = 0; c < radial; c++) {
    const a = r * (radial + 1) + c, b = a + 1, d = a + radial + 1, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE_NS.BufferGeometry();
  g.setAttribute('position', new THREE_NS.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE_NS.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const BEAM_FRAG = NOISE_GLSL + `
uniform float uTime, uOpacity, uSeed;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  float u = vUv.x;   // 0 = 위(천장 구멍) → 1 = 아래(바닥)
  float v = vUv.y;
  float w = sin(v * 6.2831853);
  float edge = 0.55 + 0.45 * smoothstep(0.0, 0.35, abs(w));
  float nearFade = smoothstep(0.0, 0.05, u);
  float farFade = 1.0 - smoothstep(0.55, 1.0, u);
  float n = 0.72 + 0.28 * fbm3(vec2(v * 2.4 + uSeed, u * 2.2 - uTime * 0.08));
  float streak = 0.82 + 0.18 * snoise(vec2(v * 9.0 + 1.3, u * 1.4 - uTime * 0.05 + uSeed));
  float a = edge * nearFade * farFade * n * streak * uOpacity;
  gl_FragColor = vec4(uColor * a, a);
}`;
function makeBeam(rTop, rBot, h, colorHex, opacity, seed) {
  const mat = new THREE_NS.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: opacity }, uSeed: { value: seed }, uColor: { value: new THREE_NS.Color(colorHex) } },
    vertexShader: VERT_UV, fragmentShader: BEAM_FRAG,
    transparent: true, depthWrite: false, blending: THREE_NS.AdditiveBlending, side: THREE_NS.DoubleSide
  });
  const mesh = new THREE_NS.Mesh(beamGeo(rTop, rBot, h, 16, 6), mat);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  return mesh;
}

/** 푸른 귀환 포탈 소용돌이 — 원판 셰이더 */
const PORTAL_FRAG = NOISE_GLSL + `
uniform float uTime, uActive, uSeed;
varying vec2 vUv;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float spin = a + (1.0 - r) * 3.4 - uTime * (0.55 + 0.35 * uActive);
  vec2 q = vec2(cos(spin), sin(spin)) * (0.35 + r * 1.8) + uSeed;
  float n = fbm3(q + vec2(0.0, -uTime * 0.35));
  float n2 = snoise(q * 2.6 + vec2(uTime * 0.5, 3.1));
  float swirl = 0.5 + 0.5 * sin(spin * 3.0 + n * 3.8 + r * 9.0);
  float core = smoothstep(0.92, 0.1, r);
  float ring = smoothstep(1.0, 0.86, r) * smoothstep(0.55, 0.86, r);
  vec3 deep = vec3(0.05, 0.24, 0.62);
  vec3 cyan = vec3(0.45, 0.82, 1.0);
  vec3 col = mix(deep, cyan, clamp(swirl * 0.7 + n * 0.35 + core * 0.45, 0.0, 1.0));
  col += vec3(0.9, 0.97, 1.0) * pow(max(0.0, 1.0 - r * 1.35), 3.0) * 0.9;
  col += cyan * ring * 0.5;
  float alpha = (core * 0.92 + ring * 0.35) * (0.55 + 0.45 * uActive) * (0.82 + 0.18 * n2);
  alpha *= smoothstep(1.0, 0.94, r);
  gl_FragColor = vec4(col * (0.9 + 0.6 * uActive), alpha);
}`;
function makePortalDisc(radius = 0.92, seed = 1.7) {
  const mat = new THREE_NS.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uActive: { value: 0.4 }, uSeed: { value: seed } },
    vertexShader: VERT_UV, fragmentShader: PORTAL_FRAG,
    transparent: true, depthWrite: false, blending: THREE_NS.AdditiveBlending, side: THREE_NS.DoubleSide
  });
  const mesh = new THREE_NS.Mesh(new THREE_NS.CircleGeometry(radius, 40), mat);
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  return mesh;
}

/* ═══════════════════════════════════════════════════════════════════════════
   암반 셸 빌더 — 비정형 자연 동굴(라디얼 돔 챔버) · 곡선 터널 셸 (네모 방 0건)
   ═══════════════════════════════════════════════════════════════════════════ */
function createSurf() {
  const buckets = new Map();
  function bk(key) {
    let b = buckets.get(key);
    if (!b) { b = { pos: [], uv: [], idx: [] }; buckets.set(key, b); }
    return b;
  }
  function pushV(b, p) {
    b.pos.push(p[0], p[1], p[2]);
    b.uv.push((p[0] + p[2]) * 0.16, p[1] * 0.28 + (p[0] - p[2]) * 0.06);
  }
  function quad(key, p0, p1, p2, p3) {
    const b = bk(key); const base = b.pos.length / 3;
    pushV(b, p0); pushV(b, p1); pushV(b, p2); pushV(b, p3);
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function tri(key, p0, p1, p2) {
    const b = bk(key); const base = b.pos.length / 3;
    pushV(b, p0); pushV(b, p1); pushV(b, p2);
    b.idx.push(base, base + 1, base + 2);
  }
  function flush(parent, M, name = 'surf') {
    if (buckets.size === 0) return;
    for (const [key, b] of buckets) {
      if (!M[key]) throw new Error('unknown surf material: ' + key);
      const geo = new THREE_NS.BufferGeometry();
      geo.setAttribute('position', new THREE_NS.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('uv', new THREE_NS.Float32BufferAttribute(b.uv, 2));
      geo.setIndex(b.idx);
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const mesh = new THREE_NS.Mesh(geo, M[key]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.name = name + ':' + key;
      parent.add(mesh);
    }
    buckets.clear();
  }
  return { quad, tri, flush };
}

function quadOf(x, z, cx, cz) {
  const dx = x - cx, dz = z - cz;
  return Math.abs(dz) > Math.abs(dx) ? (dz < 0 ? 0 : 2) : (dx > 0 ? 1 : 3);
}
function pickSurf(o, x, z, cx, cz) {
  if (o.surfs) return o.surfs[quadOf(x, z, cx, cz)];
  return o.surf;
}

/** 라디얼 암반 챔버 — 비정형 외곽 링 + 돔 천장. openings: [[angle, halfArc]] (열린 터널 입구) */
function addRockChamber(surf, o) {
  o = Object.assign({}, o, { surf });
  const { cx, cz, rx, rz, seed } = o;
  const baseY = o.baseY || 0;
  const segs = o.segs || 44;
  const openH = o.openH || (o.wallH * 0.72);
  const wallMat = o.wallMat || 'rockA';
  const domeMat = o.domeMat || wallMat;
  const lean = o.lean === undefined ? 0.5 : o.lean;
  const rows = 4;
  const colOpen = new Array(segs).fill(false);
  const bnd = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * TAU;
    for (const [oa, oh] of (o.openings || [])) {
      let da = a - oa; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) < oh) colOpen[i] = true;
    }
    const wob = 1 + (pfbm(Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5, 4, 4, seed, 2) - 0.5) * 0.26 + (ihash2(i % 13, 7, seed) - 0.5) * 0.05;
    const bx = cx + Math.cos(a) * rx * wob;
    const bz = cz + Math.sin(a) * rz * wob;
    const wh = colOpen[i] ? openH : o.wallH * (0.86 + 0.34 * pn(Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5, 3, 3, seed + 5));
    bnd.push({ x: bx, z: bz, wh, open: colOpen[i] });
  }
  const avgR = (rx + rz) * 0.5;
  const rings = [];
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const arr = [];
    for (let i = 0; i < segs; i++) {
      const b = bnd[i];
      const inward = lean * Math.pow(t, 2.2) + (pn(i * 0.27, r * 0.6 + 11, 64, 8, seed + 9) - 0.5) * 0.72 * Math.sin(Math.PI * clamp(t * 1.1 + 0.12, 0, 1));
      const sc = 1 - inward / avgR;
      const x = cx + (b.x - cx) * sc, z = cz + (b.z - cz) * sc;
      const y = baseY - 0.65 + (b.wh + 0.65) * t + (pn(i * 0.31, r * 0.5 + 3, 48, 16, seed + 13) - 0.5) * 0.34 * Math.sin(Math.PI * t);
      arr.push([x, y, z]);
    }
    rings.push(arr);
  }
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    if (colOpen[i] || colOpen[j]) continue;
    pickSurf(o, bnd[i].x, bnd[i].z, cx, cz).quad(wallMat, rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]);
  }
  // 돔 — 경계 상단 링에서 중심(domeTop)으로 3링
  const K = 3;
  const domeRings = [rings[rows - 1]];
  for (let k = 1; k <= K; k++) {
    const s = k / (K + 1);
    const arr = [];
    for (let i = 0; i < segs; i++) {
      const top = rings[rows - 1][i];
      const x = lerp(top[0], cx, s), z = lerp(top[2], cz, s);
      const y = lerp(top[1], o.domeTop, smoothstep01(s)) + (pn(i * 0.19, k * 0.7 + 5, 52, 18, seed + 17) - 0.5) * 0.5 * Math.sin(Math.PI * s);
      arr.push([x, y, z]);
    }
    domeRings.push(arr);
  }
  const hole = o.hole;
  function inHole(x, z) { return hole ? Math.hypot(x - hole.x, z - hole.z) < hole.r : false; }
  for (let k = 0; k < K; k++) for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    const a = domeRings[k][i], b = domeRings[k][j], c = domeRings[k + 1][j], d = domeRings[k + 1][i];
    const mx = (a[0] + b[0] + c[0] + d[0]) / 4, mz = (a[2] + b[2] + c[2] + d[2]) / 4;
    if (inHole(mx, mz)) continue;
    pickSurf(o, mx, mz, cx, cz).quad(domeMat, a, b, c, d);
  }
  // 중심 팬
  const last = domeRings[K];
  const apex = [cx, o.domeTop + 0.15, cz];
  const apexHole = inHole(cx, cz);
  if (!apexHole) for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    const a = last[i], b = last[j];
    const mx = (a[0] + b[0] + cx) / 3, mz = (a[2] + b[2] + cz) / 3;
    if (inHole(mx, mz)) continue;
    pickSurf(o, mx, mz, cx, cz).tri(domeMat, a, b, apex);
  }
  return { bnd, rings };
}

/** 곡선 암반 터널 셸 — centerline pts([[x,z],...]) · 반폭 halfW · 벽높이 wallH · 꼭대기 archH */
function addRockTunnel(surf, o) {
  o = Object.assign({}, o, { surf });
  const qcx = o.qcx === undefined ? o.pts[0][0] : o.qcx;
  const qcz = o.qcz === undefined ? o.pts[0][1] : o.qcz;
  const { pts, halfW, wallH, archH, seed } = o;
  const yFn = o.yFn || (() => 0);
  const mat = o.matKey || 'rockA';
  const step = o.step || 0.8;
  const curvePts = pts.map(p => new THREE_NS.Vector3(p[0], 0, p[1]));
  const curve = new THREE_NS.CatmullRomCurve3(curvePts, false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const N = clamp(Math.ceil(len / step), 4, 72);
  // 단면 프로파일: [lateral fraction, y fraction above floor]
  const prof = o.profile || [
    [-1.00, -0.6], [-0.99, 0.30], [-0.95, 0.62], [-0.72, 0.84], [-0.38, 0.96],
    [0.00, 1.00],
    [0.38, 0.96], [0.72, 0.84], [0.95, 0.62], [0.99, 0.30], [1.00, -0.6]
  ];
  const K = prof.length;
  const samples = [];
  for (let s = 0; s <= N; s++) {
    const t = s / N;
    const p = curve.getPointAt(t);
    const tg = curve.getTangentAt(t);
    const nx = -tg.z, nz = tg.x;
    const yF = yFn(p.x, p.z);
    const row = [];
    for (let c = 0; c < K; c++) {
      const tl = prof[c][0], yf = prof[c][1];
      const nz1 = (pn(s * 0.33, c * 0.41 + 2, 48, 16, seed + 7) - 0.5);
      const nz2 = (pn(s * 0.2, c * 0.3 + 9, 40, 12, seed + 19) - 0.5);
      const lat = tl * halfW * (1 + nz1 * 0.22);
      let y = yF + (yf < 0 ? yf : yf * (yf > 0.999 ? archH : wallH));
      if (yf > 0) y += nz2 * 0.34 * Math.sin(Math.PI * clamp(Math.abs(tl) * 1.02, 0, 1) * 0.9 + 0.25);
      row.push([p.x + nx * lat, y, p.z + nz * lat]);
    }
    samples.push(row);
  }
  for (let s = 0; s < N; s++) for (let c = 0; c < K - 1; c++) {
    const p0 = samples[s][c], p1 = samples[s][c + 1], p2 = samples[s + 1][c + 1], p3 = samples[s + 1][c];
    const mx = (p0[0] + p1[0] + p2[0] + p3[0]) / 4, mz = (p0[2] + p1[2] + p2[2] + p3[2]) / 4;
    pickSurf(o, mx, mz, qcx, qcz).quad(mat, p0, p1, p2, p3);
  }
  function cap(row, flip) {
    let mx = 0, my = 0, mz = 0;
    for (const p of row) { mx += p[0]; my += p[1]; mz += p[2]; }
    const cen = [mx / row.length, my / row.length, mz / row.length];
    const sf = pickSurf(o, cen[0], cen[2], qcx, qcz);
    for (let c = 0; c < K - 1; c++) {
      if (flip) sf.tri(mat, row[c], cen, row[c + 1]);
      else sf.tri(mat, row[c], row[c + 1], cen);
    }
  }
  if (o.capStart) cap(samples[0], true);
  if (o.capEnd) cap(samples[N], false);
  return { samples, curve, len };
}

/* ═══════════════════════════════════════════════════════════════════════════
   높이지형 바닥 메시 — getHeight 함수를 그대로 샘플(계단 턱·개울 trough·경사 갱도)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildFloorMesh(ctx, parent, matKey, rect, res, heightFn, insideFn, opts = {}) {
  const w = rect.maxX - rect.minX, d = rect.maxZ - rect.minZ;
  const ws = Math.max(2, Math.round(w / res)), ds = Math.max(2, Math.round(d / res));
  const g = new THREE_NS.PlaneGeometry(w, d, ws, ds);
  g.rotateX(-Math.PI / 2);
  const cx = (rect.minX + rect.maxX) / 2, cz = (rect.minZ + rect.maxZ) / 2;
  const pos = g.attributes.position, uv = g.attributes.uv;
  const tile = opts.tile || (ctx.M[matKey] && ctx.M[matKey].userData.tile) || 2.4;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    let y;
    if (insideFn(x, z)) {
      y = heightFn(x, z) + (pfbm(x * 0.35 + 5, z * 0.35 + 3, 20, 20, opts.seed || 77, 2) - 0.5) * (opts.rough === undefined ? 0.08 : opts.rough);
    } else {
      y = opts.outsideY === undefined ? -2.6 : opts.outsideY;
    }
    pos.setXYZ(i, x, y, z);
    if (uv) uv.setXY(i, x / tile, z / tile);
  }
  g.computeVertexNormals();
  g.computeBoundingBox(); g.computeBoundingSphere();
  const mesh = new THREE_NS.Mesh(g, ctx.M[matKey]);
  mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.name = 'floor:' + matKey;
  parent.add(mesh);
  return mesh;
}

/* ═══════════════════════════════════════════════════════════════════════════
   소품 헬퍼 — 횃불·모닥불·뼈·돌무더기·등롱·입자·귀환 포탈
   ═══════════════════════════════════════════════════════════════════════════ */
function makeParticles(ctx, count, spread, size, color, origin, opts = {}) {
  const arr = new Float32Array(count * 3);
  const data = [];
  const rng = ctx.rng;
  for (let i = 0; i < count; i++) {
    const d = {
      x: origin[0] + (rng() - 0.5) * spread[0], y: origin[1] + rng() * spread[1], z: origin[2] + (rng() - 0.5) * spread[2],
      ph: rng() * TAU, sp: 0.25 + rng() * 0.7, sw: 0.1 + rng() * 0.35, age: rng() * (opts.life || 4), life: (opts.life || 4) * (0.6 + rng() * 0.8),
      vy: opts.rise === undefined ? 0.25 : opts.rise
    };
    data.push(d);
    arr[i * 3] = d.x; arr[i * 3 + 1] = d.y; arr[i * 3 + 2] = d.z;
  }
  const geo = new THREE_NS.BufferGeometry();
  geo.setAttribute('position', new THREE_NS.BufferAttribute(arr, 3));
  const mat = new THREE_NS.PointsMaterial({ map: ctx.T.glow, color, size, transparent: true, opacity: opts.opacity === undefined ? 0.8 : opts.opacity, blending: THREE_NS.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE_NS.Points(geo, mat);
  pts.frustumCulled = false;
  pts.name = opts.name || 'Particles';
  ctx.updaters.push((dt, t) => {
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      d.age += dt;
      if (d.age >= d.life) { d.age = 0; d.x = origin[0] + (rng() - 0.5) * spread[0]; d.z = origin[2] + (rng() - 0.5) * spread[2]; }
      const k = d.age / d.life;
      arr[i * 3] = d.x + Math.sin(t * d.sp + d.ph) * d.sw * (0.3 + k * 0.8);
      arr[i * 3 + 1] = origin[1] + (opts.rise === undefined ? 0.25 : opts.rise) * d.age * (1 - k * 0.4) + (opts.bob || 0) * Math.sin(t * d.sp * 0.7 + d.ph);
      arr[i * 3 + 2] = d.z + Math.cos(t * d.sp * 0.8 + d.ph) * d.sw * (0.3 + k * 0.8);
    }
    geo.attributes.position.needsUpdate = true;
    mat.opacity = (opts.opacity === undefined ? 0.8 : opts.opacity) * (0.72 + 0.28 * Math.sin(t * 1.7));
  });
  return pts;
}

/** 벽 횃불/쇠그릇 — bracket + 손잡이 + 3겹 화염 + 스프라이트 글로우 (+ 선택적 point light) */
function addTorch(ctx, b, x, y, z, yaw = 0, opts = {}) {
  const scale = opts.scale || 1;
  const fx = Math.sin(yaw), fz = Math.cos(yaw); // 횃불이 뻗는 정면(벽 바깥)
  // 벽 브래킷 (뒤쪽 -Z 로 벽에 붙는다)
  b.add('ironDark', bevelBoxGeo(0.08, 0.44, 0.06, 0.015, 1), m4(x - fx * 0.03, y + 0.05, z - fz * 0.03, 0, yaw, 0));
  b.add('iron', bevelBoxGeo(0.06, 0.06, 0.34, 0.015, 1), m4(x + fx * 0.14, y + 0.22, z + fz * 0.14, 0, yaw, 0));
  // 손잡이(기울어진 횃불 자루)
  b.add('woodDark', cylMGeo(0.035 * scale, 0.045 * scale, 0.54 * scale, 8), m4(x + fx * 0.05, y + 0.13, z + fz * 0.05, 0.55, yaw, 0));
  // 쇠그릇
  b.add('iron', latheGeo([[0.0, 0.0], [0.06, 0.01], [0.11, 0.09], [0.125, 0.14], [0.10, 0.14], [0.04, 0.03]], 10), m4(x + fx * 0.23, y + 0.42, z + fz * 0.23, 0.55, yaw, 0, scale, scale, scale));
  b.add('ember', sphereGeo(0.05 * scale, 7, 5), m4(x + fx * 0.27, y + 0.50, z + fz * 0.27));
  const flame = makeFlameStack((opts.flameScale || 0.42) * scale);
  flame.group.position.set(x + fx * 0.27, y + 0.5, z + fz * 0.27);
  flame.group.rotation.y = yaw;
  ctx.groups.fx.add(flame.group);
  ctx.flameMats.push(...flame.mats);
  if (opts.light !== false) {
    const L = new THREE_NS.PointLight(opts.color || 0xffa64a, (opts.intensity || 9) * 1.45, (opts.distance || 10) * 1.3, 2);
    L.position.set(x + fx * 0.34, y + 0.76, z + fz * 0.34);
    ctx.groups.fx.add(L);
    ctx.flickers.push({ light: L, base: L.intensity, seed: (x * 3.1 + z * 1.7) });
  }
  return flame;
}

/** 입구 모닥불 횃불 — 나무 삼각대 + 매다는 쇠그릇 + 큰 3겹 화염 + 불티 */
function addCampfireTripod(ctx, b, x, y, z, opts = {}) {
  const H = opts.height || 1.7;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.4;
    const bx = x + Math.cos(a) * 0.62, bz = z + Math.sin(a) * 0.62;
    addStrut(b, 'woodDark', bx, y, bz, x + Math.cos(a) * 0.06, y + H, z + Math.sin(a) * 0.06, 0.038, 7);
  }
  b.add('iron', torusGeo(0.14, 0.022, 6, 14), m4(x, y + H, z, Math.PI / 2, 0, 0));
  b.add('ironDark', cylMGeo(0.012, 0.012, 0.5, 6), m4(x, y + H - 0.25, z));
  // 매다는 쇠그릇
  b.add('ironDark', latheGeo([[0.0, 0.0], [0.10, 0.0], [0.19, 0.07], [0.24, 0.19], [0.255, 0.26], [0.22, 0.26], [0.10, 0.08]], 14), m4(x, y + H - 0.72, z));
  b.add('char', sphereGeo(0.13, 8, 5), m4(x, y + H - 0.50, z, 0, 0, 0, 1, 0.45, 1));
  b.add('ember', sphereGeo(0.08, 8, 5), m4(x, y + H - 0.44, z, 0, 0, 0, 1.2, 0.5, 1.2));
  // 장작 더미
  for (let i = 0; i < 4; i++) {
    const a = i * 0.8 + 0.3;
    b.add('woodDark', cylMGeo(0.05, 0.06, 0.55, 7), m4(x + Math.cos(a) * 0.12, y + 0.12, z + Math.sin(a) * 0.12, 1.25, a, 0));
  }
  const flame = makeFlameStack((opts.flameScale || 0.78));
  flame.group.position.set(x, y + H - 0.50, z);
  ctx.groups.fx.add(flame.group);
  ctx.flameMats.push(...flame.mats);
  const L = new THREE_NS.PointLight(opts.color || 0xffa042, opts.intensity || 22, opts.distance || 16, 2);
  L.position.set(x, y + H - 0.2, z);
  ctx.groups.fx.add(L);
  ctx.flickers.push({ light: L, base: L.intensity, seed: x * 2.3 + z });
  // 불티
  const em = makeParticles(ctx, 22, [0.5, 0.2, 0.5], 0.085, 0xffb050, [x, y + H - 0.42, z], { rise: 0.75, life: 2.2, opacity: 0.9, name: 'CampfireEmbers' });
  ctx.groups.fx.add(em);
  return flame;
}

/** 해골 — 두개골 + 턱 */
function addSkull(b, x, y, z, scale = 1, yaw = 0) {
  b.add('bone', sphereGeo(0.115 * scale, 9, 7), m4(x, y + 0.10 * scale, z, 0.1, yaw, 0, 1, 0.92, 1.12));
  b.add('bone', bevelBoxGeo(0.115 * scale, 0.075 * scale, 0.13 * scale, 0.02, 1), m4(x + Math.sin(yaw) * 0.085 * scale, y + 0.045 * scale, z + Math.cos(yaw) * 0.085 * scale, 0.12, yaw, 0));
  b.add('char', sphereGeo(0.028 * scale, 6, 4), m4(x + Math.cos(yaw) * 0.045 * scale + Math.sin(yaw) * 0.09 * scale, y + 0.105 * scale, z - Math.sin(yaw) * 0.045 * scale + Math.cos(yaw) * 0.09 * scale));
  b.add('char', sphereGeo(0.028 * scale, 6, 4), m4(x - Math.cos(yaw) * 0.045 * scale + Math.sin(yaw) * 0.09 * scale, y + 0.105 * scale, z + Math.sin(yaw) * 0.045 * scale + Math.cos(yaw) * 0.09 * scale));
}
/** 갈비뼈 아치 한 쌍 + 등뼈 */
function addRibcage(b, x, y, z, scale = 1, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < 6; i++) {
    const off = (i - 2.5) * 0.11 * scale;
    const h = (0.55 - Math.abs(i - 2.5) * 0.07) * scale;
    const px = x + s * off, pz = z + c * off;
    const rib = torusGeo(0.23 * scale - Math.abs(i - 2.5) * 0.012, 0.026 * scale, 5, 14, Math.PI * 0.92);
    b.add('bone', rib, m4(px, y + 0.05, pz, 0, yaw + Math.PI / 2, i % 2 ? 0.12 : -0.12));
  }
  b.add('bone', cylMGeo(0.03 * scale, 0.035 * scale, 0.78 * scale, 6), m4(x, y + 0.06, z, 0, yaw, Math.PI / 2));
  addSkull(b, x + s * 0.58 * scale, y, z + c * 0.58 * scale, scale * 0.9, yaw + Math.PI);
}
/** 긴 뼈(팔다리) */
function addLongBone(b, x, y, z, len = 0.5, yaw = 0, tilt = 0) {
  b.add('bone', cylMGeo(0.032, 0.038, len, 6), m4(x, y + 0.04, z, Math.PI / 2 + tilt, yaw, 0));
  b.add('bone', sphereGeo(0.055, 6, 4), m4(x + Math.sin(yaw) * len / 2, y + 0.05, z + Math.cos(yaw) * len / 2, 0, 0, 0, 1.25, 0.9, 0.9));
  b.add('bone', sphereGeo(0.055, 6, 4), m4(x - Math.sin(yaw) * len / 2, y + 0.05, z - Math.cos(yaw) * len / 2, 0, 0, 0, 1.25, 0.9, 0.9));
}
/** 돌무더기 — 이코사 rocks 5~9개 */
function addRubble(ctx, b, x, y, z, radius = 0.8, count = 7, key = 'rockDark', scale = 1) {
  const rng = ctx.rng;
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU, d = Math.sqrt(rng()) * radius;
    const s = (0.16 + rng() * 0.3) * scale;
    b.add(key, icoGeo(s, 0), m4(x + Math.cos(a) * d, y + s * 0.45, z + Math.sin(a) * d, rng() * 3, rng() * 6, rng() * 3, 1 + rng() * 0.5, 0.6 + rng() * 0.5, 1 + rng() * 0.4));
  }
}

/** 푸른 귀환 포탈 — town_portal_return 규격(푸른 타운 포탈 · 반경 1.5 · 보스 격파 후 개방) */
function addReturnPortal(ctx, x, y, z, yaw = 0) {
  const g = new THREE_NS.Group();
  g.name = 'ReturnPortal';
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  const pb = createBatch(ctx.M);
  pb.add('portalStone', cylMGeo(1.44, 1.58, 0.16, 28), m4(0, 0.08, 0));
  pb.add('portalStone', cylMGeo(1.18, 1.28, 0.14, 24), m4(0, 0.22, 0));
  pb.add('portalDark', cylMGeo(0.94, 0.99, 0.08, 24), m4(0, 0.32, 0));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.31;
    pb.add('portalStone', bevelBoxGeo(0.2, 0.1, 0.3, 0.02, 1), m4(Math.cos(a) * 1.3, 0.2, Math.sin(a) * 1.0, 0, -a, 0));
  }
  // 세워진 석영석 링
  const ring = new THREE_NS.Mesh(torusGeo(1.02, 0.135, 12, 44), ctx.M.portalStone);
  ring.position.y = 1.44; ring.castShadow = true; ring.name = 'PortalRing';
  g.add(ring);
  const rim = new THREE_NS.Mesh(torusGeo(0.9, 0.05, 8, 40), ctx.M.portalDark);
  rim.position.y = 1.44; g.add(rim);
  // 룬 스터드 10개
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    pb.add('runeBlue', bevelBoxGeo(0.12, 0.2, 0.12, 0.02, 1), m4(Math.cos(a) * 1.02, 1.44 + Math.sin(a) * 1.02, 0, 0, 0, a + Math.PI / 2));
  }
  // 받침대 룬 띠
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    pb.add('runeBlue', bevelBoxGeo(0.16, 0.05, 0.1, 0.015, 1), m4(Math.cos(a) * 1.08, 0.33, Math.sin(a) * 1.08, 0, -a, 0));
  }
  pb.flush(g, 'portalBase');
  // 소용돌이 원판
  const disc = makePortalDisc(0.91, 1.7);
  disc.position.y = 1.44;
  g.add(disc);
  // 글로우 스프라이트
  const glowMat = new THREE_NS.SpriteMaterial({ map: ctx.T.glow, color: 0x66b8ff, transparent: true, opacity: 0.32, blending: THREE_NS.AdditiveBlending, depthWrite: false });
  const glow = new THREE_NS.Sprite(glowMat);
  glow.scale.set(3.4, 3.4, 1); glow.position.y = 1.44;
  g.add(glow);
  // 위로 솟는 빛기둥
  const beam = makeBeam(0.82, 1.32, 4.4, 0x62b2ff, 0.2, 2.3);
  beam.rotation.x = Math.PI;
  beam.position.y = 1.44 + 4.2;
  g.add(beam);
  // 맴도는 입자
  const arr = new Float32Array(26 * 3);
  const pm = [];
  for (let i = 0; i < 26; i++) pm.push({ a: ctx.rng() * TAU, r: 0.92 + ctx.rng() * 0.35, y: 0.4 + ctx.rng() * 2.2, sp: 0.4 + ctx.rng() * 0.9, ph: ctx.rng() * TAU });
  const pgeo = new THREE_NS.BufferGeometry();
  pgeo.setAttribute('position', new THREE_NS.BufferAttribute(arr, 3));
  const pmat = new THREE_NS.PointsMaterial({ map: ctx.T.glow, color: 0x9fd4ff, size: 0.1, transparent: true, opacity: 0.85, blending: THREE_NS.AdditiveBlending, depthWrite: false });
  const pts = new THREE_NS.Points(pgeo, pmat);
  pts.frustumCulled = false;
  g.add(pts);
  // 푸른 점광
  const light = new THREE_NS.PointLight(0x5aa8ff, 6, 10, 2);
  light.position.set(0, 1.6, 0.35);
  g.add(light);
  ctx.groups.props.add(g);
  const portal = {
    group: g, disc, glowMat, beamMat: beam.material, light, active: false,
    setActive(on) {
      portal.active = !!on;
      disc.material.uniforms.uActive.value = on ? 1 : 0.35;
      glowMat.opacity = on ? 0.72 : 0.26;
      beam.material.uniforms.uOpacity.value = on ? 0.34 : 0.12;
      light.intensity = on ? 16 : 4;
    }
  };
  ctx.portal = portal;
  ctx.updaters.push((dt, t) => {
    disc.material.uniforms.uTime.value = t;
    beam.material.uniforms.uTime.value = t;
    const act = portal.active ? 1 : 0.45;
    for (let i = 0; i < pm.length; i++) {
      const p = pm[i];
      p.a += dt * p.sp * (portal.active ? 1.4 : 0.6);
      arr[i * 3] = Math.cos(p.a) * p.r;
      arr[i * 3 + 1] = 0.35 + ((p.y + t * 0.18 * p.sp) % 2.4);
      arr[i * 3 + 2] = Math.sin(p.a) * p.r * 0.5;
    }
    pgeo.attributes.position.needsUpdate = true;
    pmat.opacity = 0.5 + 0.4 * act * (0.7 + 0.3 * Math.sin(t * 2.3));
    glowMat.opacity = (portal.active ? 0.62 : 0.26) + 0.1 * Math.sin(t * 2.0);
    light.intensity = (portal.active ? 16 : 4) * (1 + 0.08 * Math.sin(t * 3.1));
  });
  return portal;
}

/* ═══════════════════════════════════════════════════════════════════════════
   공통 — 비정형 걸음 영역(원·타원·캡슐·사각 합집합) 충돌 판정
   ═══════════════════════════════════════════════════════════════════════════ */
function insideShapes(shapes, x, z, r = 0) {
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.type === 'ellipse') {
      const rx = s.rx - r, rz = s.rz - r;
      if (rx <= 0 || rz <= 0) continue;
      const dx = (x - s.cx) / rx, dz = (z - s.cz) / rz;
      if (dx * dx + dz * dz <= 1) return true;
    } else if (s.type === 'cap') {
      if (distToSeg(x, z, s.x1, s.z1, s.x2, s.z2) <= s.r - r) return true;
    } else if (s.type === 'rect') {
      if (x >= s.minX + r && x <= s.maxX - r && z >= s.minZ + r && z <= s.maxZ - r) return true;
    } else if (s.type === 'circle') {
      if (Math.hypot(x - s.cx, z - s.cz) <= s.r - r) return true;
    }
  }
  return false;
}
function circleHit(circles, x, z, r) {
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    const dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz < (c.r + r) * (c.r + r)) return c.id;
  }
  return null;
}

/* ═══════════════════════════════════════════════════════════════════════════
   1) 버려진 늑대 굴 (wolf_den) — 곡선 자연 동굴 · 채광 구멍 · 계단식 바위 턱 · 지하 개울 · 뿌리 아치
   ═══════════════════════════════════════════════════════════════════════════ */
export const WOLF_SHAPES = Object.freeze([
  Object.freeze({ type: 'ellipse', cx: 0.2, cz: 11.4, rx: 3.55, rz: 3.1 }),
  Object.freeze({ type: 'cap', x1: 0.1, z1: 8.8, x2: 0.05, z2: 6.9, r: 1.95 }),
  Object.freeze({ type: 'ellipse', cx: 0, cz: 1.6, rx: 7.2, rz: 6.0 }),
  Object.freeze({ type: 'cap', x1: 0.0, z1: -2.6, x2: -2.9, z2: -7.2, r: 1.95 }),
  Object.freeze({ type: 'ellipse', cx: -4.6, cz: -8.8, rx: 5.2, rz: 4.2 })
]);
export const WOLF_OBSTACLES = Object.freeze([
  Object.freeze({ id: 'campfire', label: '삼각대 모닥불 횃불', x: -2.2, z: 9.9, r: 0.62 }),
  Object.freeze({ id: 'returnPortal', label: '마을 복귀 포탈', x: 2.45, z: 11.3, r: 0.98 }),
  Object.freeze({ id: 'boulderW', label: '큰 바위(서)', x: -5.4, z: 3.0, r: 1.05 }),
  Object.freeze({ id: 'boulderSE', label: '큰 바위(남동)', x: 3.1, z: 5.4, r: 0.85 }),
  Object.freeze({ id: 'boulderE', label: '큰 바위(동)', x: 6.3, z: 3.9, r: 0.75 }),
  Object.freeze({ id: 'boulderNW', label: '큰 바위(북서)', x: -6.1, z: -5.2, r: 1.1 }),
  Object.freeze({ id: 'rockStream', label: '개울 바위', x: 5.6, z: -3.0, r: 0.6 }),
  Object.freeze({ id: 'rootArchA', label: '뿌리 아치 줄기 A', x: 0.5, z: 1.7, r: 0.42 }),
  Object.freeze({ id: 'rootArchB', label: '뿌리 아치 줄기 B', x: -1.1, z: -0.9, r: 0.4 }),
  Object.freeze({ id: 'bonePile', label: '뼈 무더기(굴 안쪽)', x: -4.9, z: -12.2, r: 1.1 })
]);

export const CAMERA_PRESETS = Object.freeze({
  wolf_den: Object.freeze({
    overview: Object.freeze({ id: 'overview', label: '굴 전체', icon: '🐺', theta: 0.26, phi: 0.52, dist: 22.5, fov: 56, target: [-0.7, 1.3, -1.8] }),
    shelf: Object.freeze({ id: 'shelf', label: '햇살 바위 턱', icon: '☀️', theta: 0.2, phi: 0.34, dist: 6.4, fov: 56, target: [1.6, 1.5, -0.9] }),
    stream: Object.freeze({ id: 'stream', label: '지하 개울', icon: '💧', theta: 1.12, phi: 0.44, dist: 7.2, fov: 52, target: [4.9, 0.15, 1.3] }),
    boss: Object.freeze({ id: 'boss', label: '잿빛 송곳니 굴', icon: '👁️', theta: 0.86, phi: 0.32, dist: 5.0, fov: 62, target: [-4.6, 1.15, -9.8] })
  }),
  ore_vein: Object.freeze({
    overview: Object.freeze({ id: 'overview', label: '갱도 전체', icon: '⛏️', theta: 0.42, phi: 0.66, dist: 30.0, fov: 46, target: [0.2, -0.4, 1.2] }),
    junction: Object.freeze({ id: 'junction', label: 'Y자 교차로', icon: '🔀', theta: 0.5, phi: 0.32, dist: 3.5, fov: 68, target: [0.0, 1.0, 0.6] }),
    crystal: Object.freeze({ id: 'crystal', label: '푸른 마석 광맥', icon: '💎', theta: 0.16, phi: 0.26, dist: 7.4, fov: 54, target: [0.2, 1.35, -5.2] }),
    boss: Object.freeze({ id: 'boss', label: '녹슨 곡괭이 거인 방', icon: '🪓', theta: -0.78, phi: 0.32, dist: 4.6, fov: 64, target: [8.6, -1.1, -9.6] })
  }),
  forgotten_crypt: Object.freeze({
    overview: Object.freeze({ id: 'overview', label: '회랑 전체', icon: '💀', theta: 0.4, phi: 0.46, dist: 24.5, fov: 54, target: [0.0, 1.8, -3.2] }),
    nave: Object.freeze({ id: 'nave', label: '고딕 열주 회랑', icon: '🏛️', theta: 0.148, phi: 0.084, dist: 9.55, fov: 62, target: [0.0, 2.2, -1.0] }),
    gate: Object.freeze({ id: 'gate', label: '철창 게이트', icon: '⛓️', theta: 0.1, phi: 0.16, dist: 7.0, fov: 56, target: [0.0, 2.1, -7.6] }),
    boss: Object.freeze({ id: 'boss', label: '제단 보스 홀', icon: '⚔️', theta: 0.1, phi: 0.2, dist: 10.2, fov: 58, target: [0.0, 1.6, -11.6] })
  })
});
export const PRESET_IDS = Object.freeze({
  wolf_den: Object.freeze(['overview', 'shelf', 'stream', 'boss']),
  ore_vein: Object.freeze(['overview', 'junction', 'crystal', 'boss']),
  forgotten_crypt: Object.freeze(['overview', 'nave', 'gate', 'boss'])
});

export const SPAWNS = Object.freeze({
  wolf_den: Object.freeze({
    spawn: Object.freeze({ x: 0.2, y: heightWolfDen(0.2, 12.5), z: 12.5, yaw: Math.PI }),
    boss: Object.freeze({ x: -4.4, y: heightWolfDen(-4.4, -10.0), z: -10.0, yaw: 0 }),
    shelfTop: Object.freeze({ x: 1.9, y: heightWolfDen(1.9, -1.0), z: -1.0 }),
    streamMid: Object.freeze({ x: 4.9, y: heightWolfDen(4.9, 1.4), z: 1.4 }),
    campfire: Object.freeze({ x: -2.2, y: heightWolfDen(-2.2, 9.9), z: 9.9 })
  }),
  ore_vein: Object.freeze({
    spawn: Object.freeze({ x: 0.4, y: heightOreVein(0.4, 12.6), z: 12.6, yaw: Math.PI }),
    junction: Object.freeze({ x: 0.0, y: heightOreVein(0.0, 0.6), z: 0.6 }),
    boss: Object.freeze({ x: 8.4, y: heightOreVein(8.4, -8.8), z: -8.8, yaw: 0 }),
    crystalWall: Object.freeze({ x: 0.2, y: heightOreVein(0.2, -5.0), z: -5.0 }),
    westEnd: Object.freeze({ x: -10.0, y: heightOreVein(-10.0, -3.9), z: -3.9 })
  }),
  forgotten_crypt: Object.freeze({
    spawn: Object.freeze({ x: 0.2, y: 0, z: 12.2, yaw: Math.PI }),
    nave: Object.freeze({ x: 0.0, y: 0, z: 1.4 }),
    gate: Object.freeze({ x: 0.0, y: 0, z: -7.2 }),
    boss: Object.freeze({ x: 0.0, y: heightCrypt(0, -11.4), z: -11.4, yaw: 0 }),
    altar: Object.freeze({ x: 0.0, y: heightCrypt(0, -13.2), z: -13.2 })
  })
});

export const PORTAL = Object.freeze({
  wolf_den: Object.freeze({
    id: 'wolfDenPortal', dungeonId: 'wolf_den', label: '마을 복귀 포탈', prompt: '푸른 포탈로 마을로 복귀 — 보스 「잿빛 송곳니」 격파 후 개방',
    action: 'return_to_town', type: 'portal', to: 'village', zone: 'hometown', color: 'blue',
    entryRadius: 1.5, requiresBossDefeat: true, phaseOnEnter: 'RETURN_TO_TOWN',
    x: 2.45, y: heightWolfDen(2.45, 11.3), z: 11.3, yaw: -1.02
  }),
  ore_vein: Object.freeze({
    id: 'oreVeinPortal', dungeonId: 'ore_vein', label: '마을 복귀 포탈', prompt: '푸른 포탈로 마을로 복귀 — 보스 「녹슨 곡괭이 거인」 격파 후 개방',
    action: 'return_to_town', type: 'portal', to: 'village', zone: 'hometown', color: 'blue',
    entryRadius: 1.5, requiresBossDefeat: true, phaseOnEnter: 'RETURN_TO_TOWN',
    x: -2.0, y: heightOreVein(-2.0, 12.2), z: 12.2, yaw: 0.9
  }),
  forgotten_crypt: Object.freeze({
    id: 'cryptPortal', dungeonId: 'forgotten_crypt', label: '마을 복귀 포탈', prompt: '푸른 포탈로 마을로 복귀 — 보스 「묘지의 수호기사」 격파 후 개방',
    action: 'return_to_town', type: 'portal', to: 'village', zone: 'hometown', color: 'blue',
    entryRadius: 1.5, requiresBossDefeat: true, phaseOnEnter: 'RETURN_TO_TOWN',
    x: -2.0, y: 0, z: 11.9, yaw: 0.75
  })
});

export const COLLISION = Object.freeze({
  wolf_den: Object.freeze({
    shapes: WOLF_SHAPES,
    bounds: Object.freeze({ minX: -10.6, maxX: 8.6, minZ: -13.4, maxZ: 14.6 }),
    circles: WOLF_OBSTACLES,
    isBlocked(x, z, r = 0, y = 0) {
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return 'invalid';
      if (!insideShapes(WOLF_SHAPES, x, z, r)) return 'bounds';
      const h = heightWolfDen(x, z);
      if (h - y > 0.62) return 'ledge';
      return circleHit(WOLF_OBSTACLES, x, z, r);
    }
  }),
  ore_vein: Object.freeze({
    shapes: Object.freeze([
      Object.freeze({ type: 'ellipse', cx: 0, cz: 11.6, rx: 2.85, rz: 2.25 }),
      Object.freeze({ type: 'cap', x1: 0, z1: 12.2, x2: 0, z2: 2.6, r: 1.35 }),
      Object.freeze({ type: 'ellipse', cx: 0, cz: 0.6, rx: 4.2, rz: 3.6 }),
      Object.freeze({ type: 'cap', x1: -2.2, z1: 0.4, x2: -5.0, z2: -0.4, r: 1.25 }),
      Object.freeze({ type: 'cap', x1: -5.0, z1: -0.4, x2: -8.2, z2: -2.2, r: 1.25 }),
      Object.freeze({ type: 'cap', x1: -8.2, z1: -2.2, x2: -10.4, z2: -4.2, r: 1.25 }),
      Object.freeze({ type: 'cap', x1: 0.2, z1: -1.6, x2: 0.2, z2: -5.9, r: 1.25 }),
      Object.freeze({ type: 'cap', x1: 2.2, z1: 0.2, x2: 4.6, z2: -1.4, r: 1.55 }),
      Object.freeze({ type: 'cap', x1: 4.6, z1: -1.4, x2: 6.2, z2: -4.4, r: 1.55 }),
      Object.freeze({ type: 'cap', x1: 6.2, z1: -4.4, x2: 7.4, z2: -6.9, r: 1.55 }),
      Object.freeze({ type: 'ellipse', cx: 8.6, cz: -8.8, rx: 4.4, rz: 3.8 })
    ]),
    bounds: Object.freeze({ minX: -12.0, maxX: 13.4, minZ: -13.0, maxZ: 14.2 }),
    circles: Object.freeze([
      Object.freeze({ id: 'returnPortal', label: '마을 복귀 포탈', x: -2.0, z: 12.2, r: 0.98 }),
      Object.freeze({ id: 'brazier', label: '입구 화롯대', x: 1.7, z: 10.7, r: 0.5 }),
      Object.freeze({ id: 'cart', label: '광차', x: 5.1, z: -2.7, r: 0.82 }),
      Object.freeze({ id: 'crystalWallN', label: '북쪽 광맥 벽', x: 0.2, z: -6.3, r: 1.15 }),
      Object.freeze({ id: 'crystalVeinJ', label: '교차로 광맥 바위', x: -2.9, z: -2.2, r: 0.95 }),
      Object.freeze({ id: 'collapsedW', label: '무너진 서쪽 막장', x: -10.9, z: -4.4, r: 1.2 }),
      Object.freeze({ id: 'pickMonument', label: '거대 곡괭이', x: 9.0, z: -10.3, r: 1.25 }),
      Object.freeze({ id: 'cratesJ', label: '상자 더미', x: 2.9, z: 2.2, r: 0.85 }),
      Object.freeze({ id: 'barrelsJ', label: '오크통', x: -3.3, z: 2.3, r: 0.7 }),
      Object.freeze({ id: 'postS1', label: '목재 지지대 기둥', x: -1.23, z: 7.6, r: 0.26 }),
      Object.freeze({ id: 'postS2', label: '목재 지지대 기둥', x: 1.23, z: 7.6, r: 0.26 }),
      Object.freeze({ id: 'postS3', label: '목재 지지대 기둥', x: -1.09, z: 4.4, r: 0.26 }),
      Object.freeze({ id: 'postS4', label: '목재 지지대 기둥', x: 1.37, z: 4.4, r: 0.26 }),
      Object.freeze({ id: 'postW1', label: '서쪽 갱도 기둥', x: -4.72, z: -1.44, r: 0.26 }),
      Object.freeze({ id: 'postW2', label: '서쪽 갱도 기둥', x: -5.28, z: 0.64, r: 0.26 }),
      Object.freeze({ id: 'postW3', label: '서쪽 갱도 기둥', x: -7.51, z: -3.03, r: 0.26 }),
      Object.freeze({ id: 'postW4', label: '서쪽 갱도 기둥', x: -8.89, z: -1.37, r: 0.26 }),
      Object.freeze({ id: 'postE1', label: '동쪽 갱도 기둥', x: 2.92, z: 1.28, r: 0.26 }),
      Object.freeze({ id: 'postE2', label: '동쪽 갱도 기둥', x: 1.48, z: -0.88, r: 0.26 }),
      Object.freeze({ id: 'postE3', label: '동쪽 갱도 기둥', x: 5.74, z: -0.79, r: 0.26 }),
      Object.freeze({ id: 'postE4', label: '동쪽 갱도 기둥', x: 3.46, z: -2.01, r: 0.26 }),
      Object.freeze({ id: 'postE5', label: '동쪽 갱도 기둥', x: 7.34, z: -3.79, r: 0.26 }),
      Object.freeze({ id: 'postE6', label: '동쪽 갱도 기둥', x: 5.06, z: -5.01, r: 0.26 }),
      Object.freeze({ id: 'postN1', label: '북쪽 막장 기둥', x: -0.92, z: -3.2, r: 0.26 }),
      Object.freeze({ id: 'postN2', label: '북쪽 막장 기둥', x: 1.32, z: -3.2, r: 0.26 }),
      Object.freeze({ id: 'postN3', label: '북쪽 막장 기둥', x: -0.92, z: -5.2, r: 0.26 }),
      Object.freeze({ id: 'postN4', label: '북쪽 막장 기둥', x: 1.32, z: -5.2, r: 0.26 })
    ]),
    isBlocked(x, z, r = 0, y = 0) {
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return 'invalid';
      if (!insideShapes(COLLISION.ore_vein.shapes, x, z, r)) return 'bounds';
      const h = heightOreVein(x, z);
      if (Math.abs(h - y) > 0.7) return 'slope';
      return circleHit(COLLISION.ore_vein.circles, x, z, r);
    }
  }),
  forgotten_crypt: Object.freeze({
    shapes: Object.freeze([
      Object.freeze({ type: 'rect', minX: -8.2, maxX: 8.2, minZ: -8.5, maxZ: 10.45 }),
      Object.freeze({ type: 'rect', minX: -3.05, maxX: 3.05, minZ: 9.55, maxZ: 13.0 }),
      Object.freeze({ type: 'circle', cx: 0, cz: -11.8, r: 5.0 })
    ]),
    bounds: Object.freeze({ minX: -8.4, maxX: 8.4, minZ: -17.0, maxZ: 13.2 }),
    circles: Object.freeze([
      Object.freeze({ id: 'returnPortal', label: '마을 복귀 포탈', x: -2.0, z: 11.9, r: 0.98 }),
      Object.freeze({ id: 'colL0', label: '열주 기둥', x: -3.7, z: 7.6, r: 0.56 }),
      Object.freeze({ id: 'colL1', label: '열주 기둥', x: -3.7, z: 3.6, r: 0.56 }),
      Object.freeze({ id: 'colL2', label: '열주 기둥', x: -3.7, z: -0.4, r: 0.56 }),
      Object.freeze({ id: 'colL3', label: '열주 기둥', x: -3.7, z: -4.4, r: 0.56 }),
      Object.freeze({ id: 'colR0', label: '열주 기둥', x: 3.7, z: 7.6, r: 0.56 }),
      Object.freeze({ id: 'colR1', label: '열주 기둥', x: 3.7, z: 3.6, r: 0.56 }),
      Object.freeze({ id: 'colR2', label: '열주 기둥', x: 3.7, z: -0.4, r: 0.56 }),
      Object.freeze({ id: 'colR3', label: '열주 기둥', x: 3.7, z: -4.4, r: 0.56 }),
      Object.freeze({ id: 'gatePostL', label: '철창 게이트 기둥', x: -3.2, z: -8.0, r: 0.45 }),
      Object.freeze({ id: 'gatePostR', label: '철창 게이트 기둥', x: 3.2, z: -8.0, r: 0.45 }),
      Object.freeze({ id: 'sarcW0', label: '서쪽 회랑 석관', x: -6.25, z: 5.7, r: 1.12 }),
      Object.freeze({ id: 'sarcW1', label: '서쪽 회랑 석관', x: -6.1, z: 0.9, r: 1.12 }),
      Object.freeze({ id: 'sarcW2', label: '서쪽 회랑 석관', x: -6.3, z: -3.8, r: 1.12 }),
      Object.freeze({ id: 'sarcE0', label: '동쪽 회랑 석관', x: 6.2, z: 4.4, r: 1.12 }),
      Object.freeze({ id: 'sarcE1', label: '동쪽 회랑 석관', x: 6.05, z: -0.6, r: 1.12 }),
      Object.freeze({ id: 'sarcE2', label: '동쪽 회랑 석관', x: 6.25, z: -4.8, r: 1.12 }),
      Object.freeze({ id: 'sarcN0', label: '신도석 석관', x: -1.25, z: 5.5, r: 0.95 }),
      Object.freeze({ id: 'sarcN1', label: '신도석 석관', x: 1.35, z: 2.5, r: 0.95 }),
      Object.freeze({ id: 'sarcN2', label: '신도석 석관', x: -1.3, z: -1.0, r: 0.95 }),
      Object.freeze({ id: 'sarcN3', label: '신도석 석관', x: 1.45, z: -4.3, r: 0.95 }),
      Object.freeze({ id: 'altar', label: '십자 제단', x: 0.0, z: -13.3, r: 1.45 })
    ]),
    isBlocked(x, z, r = 0, y = 0) {
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return 'invalid';
      if (!insideShapes(COLLISION.forgotten_crypt.shapes, x, z, r)) return 'bounds';
      const h = heightCrypt(x, z);
      if (h - y > 0.62) return 'ledge';
      return circleHit(COLLISION.forgotten_crypt.circles, x, z, r);
    }
  })
});

/* ═══════════════════════════════════════════════════════════════════════════
   1) buildWolfDen — 버려진 늑대 굴
   ═══════════════════════════════════════════════════════════════════════════ */
function buildWolfDen(ctx) {
  const { M, groups, surfs: S, batches } = ctx;
  const pb = batches.props;
  const rng = ctx.rng;

  /* ── 비정형 암반 셸: 입구 챔버 → 짧은 터널 → 중앙 챔버(채광 구멍) → 굽은 터널 → 보스 굴 ── */
  addRockChamber(S, { surfs: S, cx: 0.2, cz: 11.4, rx: 3.7, rz: 3.2, baseY: 0, wallH: 4.3, domeTop: 6.1, openH: 3.6, seed: 5101, segs: 36, wallMat: 'rockA', domeMat: 'rockA', openings: [[-Math.PI / 2, 0.62]] });
  addRockTunnel(S, { surfs: S, qcx: 0, qcz: 0, pts: [[0.1, 8.9], [0.06, 6.9]], halfW: 2.05, wallH: 3.2, archH: 4.0, seed: 5111, yFn: heightWolfDen, matKey: 'rockA', step: 0.7 });
  addRockChamber(S, { surfs: S, cx: 0, cz: 1.6, rx: 7.4, rz: 6.2, baseY: 0, wallH: 5.4, domeTop: 8.3, openH: 4.0, seed: 5121, segs: 50, wallMat: 'rockA', domeMat: 'rockB', openings: [[Math.PI / 2, 0.36], [-Math.PI / 2, 0.36]], hole: { x: 1.2, z: 0.2, r: 1.55 } });
  addRockTunnel(S, { surfs: S, qcx: 0, qcz: 0, pts: [[0.0, -2.3], [-1.6, -5.2], [-2.9, -7.2]], halfW: 2.15, wallH: 3.6, archH: 4.1, seed: 5131, yFn: heightWolfDen, matKey: 'rockA', step: 0.7 });
  addRockChamber(S, { surfs: S, cx: -4.6, cz: -8.8, rx: 5.4, rz: 4.4, baseY: 0, wallH: 4.9, domeTop: 7.3, openH: 3.9, seed: 5141, segs: 42, wallMat: 'rockDark', domeMat: 'rockDark', openings: [[0.76, 0.46]] });

  /* ── 바닥 (getHeight 그대로: 계단식 바위 턱 + 개울 trough) ── */
  buildFloorMesh(ctx, groups.floor, 'gravel', { minX: -12, maxX: 12, minZ: -14.6, maxZ: 15.2 }, 0.55, heightWolfDen, (x, z) => insideShapes(WOLF_SHAPES, x, z, -0.6), { seed: 5201, rough: 0.07, outsideY: -1.6 });

  /* ── 지하 개울 — 흐르는 물 리본 + 자갈 둔덕 ── */
  {
    const curve = new THREE_NS.CatmullRomCurve3(WOLF.stream.map(p => new THREE_NS.Vector3(p[0], 0, p[1])));
    const N = 34, half = 0.68;
    const pos = [], uv = [], idx = [];
    let acc = 0, prev = null;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = curve.getPointAt(t), tg = curve.getTangentAt(t);
      const nx = -tg.z, nz = tg.x;
      if (prev) acc += Math.hypot(p.x - prev.x, p.z - prev.z);
      prev = p;
      const w = half * (0.84 + 0.3 * pn(t * 5.0, 0.3, 9, 1, 5211));
      const y = -0.335 + 0.012 * Math.sin(t * 26.0);
      pos.push(p.x - nx * w, y, p.z - nz * w, p.x + nx * w, y, p.z + nz * w);
      uv.push(acc * 0.45, 0, acc * 0.45, 1);
      if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new THREE_NS.BufferGeometry();
    g.setAttribute('position', new THREE_NS.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE_NS.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE_NS.Mesh(g, M.water);
    mesh.name = 'UndergroundStream';
    mesh.receiveShadow = true;
    groups.floor.add(mesh);
    // 흐르는 물결 — 노멀/알베도 스크롤
    ctx.updaters.push((dt, t) => {
      const nm = M.water.normalMap, mp = M.water.map;
      if (nm) nm.offset.y = (t * 0.16) % 1;
      if (mp) mp.offset.y = (t * 0.10) % 1;
      M.water.color.setHSL(0.5, 0.34, 0.6 + 0.05 * Math.sin(t * 1.3));
    });
    // 개울 자갈 둔덕 + 물가 이끼
    for (let i = 0; i < 46; i++) {
      const t = rng();
      const p = curve.getPointAt(t), tg = curve.getTangentAt(t);
      const side = rng() < 0.5 ? -1 : 1;
      const off = side * (0.62 + rng() * 0.35);
      const x = p.x + (-tg.z) * off, z = p.z + tg.x * off;
      const s = 0.07 + rng() * 0.12;
      pb.add(rng() < 0.6 ? 'rockDark' : 'rockA', icoGeo(s, 0), m4(x, heightWolfDen(x, z) + s * 0.35, z, rng() * 3, rng() * 6, rng() * 3, 1.3, 0.7, 1.1));
    }
  }

  /* ── 계단식 바위 턱 — 돌계단 5단 (경사면 위) ── */
  {
    const s = WOLF.shelf;
    const dx = 0.12, dz = 0.99;
    const dl = Math.hypot(dx, dz); const ux = dx / dl, uz = dz / dl;
    const k = Math.sqrt((ux / s.rx) ** 2 + (uz / s.rz) ** 2);
    const yaw = Math.atan2(ux, uz);
    for (let i = 0; i < 5; i++) {
      const u = 0.815 + i * 0.042;
      const t = u / k;
      const x = s.cx + ux * t, z = s.cz + uz * t;
      const top = s.top * (1 - (i + 0.35) / 5.15);
      pb.add(i % 2 ? 'shelfRock' : 'rockB', bevelBoxGeo(1.75 - i * 0.05, 0.17, 0.2, 0.03, 1), m4(x, top - 0.085, z, 0, yaw, 0));
      // 계단 옆 돌
      for (const side of [-1, 1]) {
        const ox = Math.cos(yaw) * side * (0.93 + rng() * 0.1), oz = -Math.sin(yaw) * side * (0.93 + rng() * 0.1);
        pb.add('rockB', icoGeo(0.16 + rng() * 0.08, 0), m4(x + ox, top - 0.1, z + oz, rng() * 2, rng() * 6, rng() * 2, 1.1, 0.7, 1.0));
      }
    }
    // 바위 턱 절벽면 바위 덩어리 (경사 둘레) — 턱이 돌로 쌓인 느낌
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU;
      const rx = s.rx * 0.9, rz = s.rz * 0.9;
      const x = s.cx + Math.cos(a) * rx * (0.92 + rng() * 0.1), z = s.cz + Math.sin(a) * rz * (0.92 + rng() * 0.1);
      if (Math.abs(Math.atan2(Math.sin(a - Math.atan2(uz, ux)), Math.cos(a - Math.atan2(uz, ux)))) < 0.42) continue; // 계단 앞은 비움
      const sc = 0.24 + rng() * 0.22;
      pb.add(rng() < 0.5 ? 'shelfRock' : 'rockB', icoGeo(sc, 0), m4(x, 0.46 + rng() * 0.35, z, rng() * 2, rng() * 6, rng() * 2, 1.1, 0.95, 1.0));
    }
    // 이끼 융단 — 바위 턱 위·가장자리·바닥
    const mossSpots = [[1.1, -0.1, 0.72, 0.46], [2.7, -1.9, 0.6, 0.4], [0.55, -1.5, 0.5, 0.32], [3.15, -0.3, 0.45, 0.3], [1.85, -2.65, 0.48, 0.28], [2.95, 0.2, 0.36, 0.24], [1.6, -0.6, 0.42, 0.28],
      [-2.8, 4.2, 0.78, 0.42], [4.0, 1.0, 0.58, 0.32], [-4.2, -0.4, 0.65, 0.36], [0.4, 5.2, 0.6, 0.36], [-6.4, -7.2, 0.7, 0.4], [-2.2, -10.6, 0.62, 0.36]];
    for (const [mx, mz, sx, sz] of mossSpots) {
      const y = heightWolfDen(mx, mz) + 0.035;
      const g = new THREE_NS.CircleGeometry(1, 14); g.rotateX(-Math.PI / 2);
      pb.add('moss', g, m4(mx, y, mz, 0, rng() * 6, 0, sx, 1, sz));
    }
  }

  /* ── 뿌리 아치 — 천장 구멍 둘레에서 바위 턱으로 내려오는 굵은 뿌리 + 늘어진 잔뿌리 ── */
  {
    const roots = [
      [[0.15, 7.6, 0.75], [-0.05, 5.4, 0.95], [0.2, 3.2, 1.35], [0.5, 1.55, 1.7], [0.5, 0.9, 1.75]],
      [[-0.65, 7.7, -0.15], [-0.75, 5.0, -0.35], [-1.05, 2.8, -0.7], [-1.1, 1.0, -0.9]],
      [[2.35, 7.3, 0.5], [2.7, 5.0, 0.4], [3.05, 2.9, 0.45], [3.4, 1.05, 0.4]],
      [[1.5, 7.5, -1.1], [1.75, 5.3, -1.5], [2.2, 3.4, -2.2], [2.6, 1.75, -2.4]],
      [[1.0, 7.45, 1.5], [0.9, 5.6, 1.9], [1.2, 3.6, 2.3], [1.5, 1.6, 2.5]]
    ];
    for (const pts of roots) pb.add('bark', tubeGeo(pts, 0.125 + rng() * 0.06, 22, 7), null);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rng() * 0.3;
      const r = 1.65 + rng() * 0.5;
      const x = 1.2 + Math.cos(a) * r, z = 0.2 + Math.sin(a) * r;
      const top = 7.25 - rng() * 0.4, len = 0.9 + rng() * 1.7;
      pb.add('bark', tubeGeo([[x, top, z], [x + (rng() - 0.5) * 0.4, top - len * 0.5, z + (rng() - 0.5) * 0.4], [x + (rng() - 0.5) * 0.7, top - len, z + (rng() - 0.5) * 0.7]], 0.035 + rng() * 0.025, 9, 5), null);
    }
  }

  /* ── 천장 채광 구멍 — 하늘 원판 + 오후 햇살 빔 + 스포트라이트 + 구멍 테두리 바위 ── */
  {
    const sky = new THREE_NS.Mesh(new THREE_NS.CircleGeometry(2.35, 24), new THREE_NS.MeshBasicMaterial({ map: ctx.T.skylight, color: 0xffe2b0, transparent: true, depthWrite: false, blending: THREE_NS.AdditiveBlending, side: THREE_NS.DoubleSide, toneMapped: false }));
    sky.rotation.x = Math.PI / 2; sky.position.set(1.2, 7.95, 0.2); sky.name = 'SkylightDisc'; sky.renderOrder = 3;
    ctx.registry.mats.push(sky.material);
    groups.fx.add(sky);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.2;
      const rr = 1.62 + rng() * 0.3;
      const sc = 0.28 + rng() * 0.26;
      pb.add('rockB', icoGeo(sc, 0), m4(1.2 + Math.cos(a) * rr, 7.55 + rng() * 0.25, 0.2 + Math.sin(a) * rr, rng() * 2, rng() * 6, rng() * 2, 1.2, 0.85, 1.1));
    }
    const beam = makeBeam(0.95, 2.9, 6.6, 0xffe2a8, 0.45, 1.3);
    beam.position.set(1.25, 7.35, 0.18);
    beam.rotation.x = 0.09; beam.rotation.z = -0.035;
    groups.fx.add(beam);
    ctx.beams.push(beam);
    const sun = new THREE_NS.SpotLight(0xffdf9f, 92, 26, 0.72, 0.65, 1.75);
    sun.position.set(1.25, 7.9, 0.18);
    sun.target.position.set(1.6, 0.9, -0.9);
    groups.fx.add(sun); groups.fx.add(sun.target);
    // 햇살 속 먼지
    const dust = makeParticles(ctx, 46, [2.6, 5.0, 2.6], 0.075, 0xffe8b8, [1.4, 1.5, 0.0], { rise: 0.04, bob: 0.3, life: 6, opacity: 0.6, name: 'SunDust' });
    groups.fx.add(dust);
    // 햇빛 받는 바닥 빛웅덩이 (가산 원판)
    const pool = new THREE_NS.Mesh(new THREE_NS.CircleGeometry(2.5, 24), new THREE_NS.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffd48a, transparent: true, opacity: 0.24, blending: THREE_NS.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(1.62, 1.01, -0.95); pool.renderOrder = 1;
    ctx.registry.mats.push(pool.material);
    groups.fx.add(pool);
    ctx.updaters.push((dt, t) => { pool.material.opacity = 0.2 + 0.05 * Math.sin(t * 0.9); });
  }

  /* ── 입구 모닥불 횃불 + 마을 복귀 포탈 ── */
  addCampfireTripod(ctx, pb, -2.2, heightWolfDen(-2.2, 9.9), 9.9, { height: 1.72, intensity: 30, distance: 17 });
  addReturnPortal(ctx, PORTAL.wolf_den.x, PORTAL.wolf_den.y, PORTAL.wolf_den.z, PORTAL.wolf_den.yaw);

  /* ── 큰 바위(충돌 기준표와 동일 좌표) ── */
  const boulders = [[-5.4, 3.0, 1.05, 1.18], [3.1, 5.4, 0.85, 0.95], [6.3, 3.9, 0.75, 0.82], [-6.1, -5.2, 1.1, 1.25], [5.6, -3.0, 0.6, 0.62]];
  for (const [bx, bz, br, bs] of boulders) {
    const y = heightWolfDen(bx, bz);
    pb.add('rockB', icoGeo(bs, 1), m4(bx, y + bs * 0.42, bz, 0.2, rng() * 6, 0.15, 1.15, 0.82, 1.05));
    pb.add('rockA', icoGeo(bs * 0.55, 0), m4(bx + bs * 0.62, y + bs * 0.25, bz + bs * 0.3, rng(), rng() * 6, rng(), 1, 0.8, 1));
    const mg = new THREE_NS.CircleGeometry(1, 12); mg.rotateX(-Math.PI / 2);
    pb.add('moss', mg, m4(bx, y + bs * 0.88, bz, 0, rng() * 6, 0, bs * 0.62, 1, bs * 0.52));
  }

  /* ── 종유석 — 각 챔버 돔에서 늘어난 석회 동굴 돌기둥 ── */
  {
    const stal = [
      // [x, z, ceilingY, len, radius]
      [-2.6, 2.2, 6.7, 1.5, 0.22], [2.8, 0.6, 6.9, 1.9, 0.26], [-3.4, 4.4, 5.6, 1.1, 0.2], [4.6, 1.4, 6.0, 1.6, 0.24],
      [-0.6, 5.4, 6.3, 1.25, 0.18], [5.2, -2.0, 5.9, 1.4, 0.22], [-1.8, -2.0, 7.4, 1.7, 0.24], [2.2, -3.0, 7.1, 1.5, 0.2],
      [-1.4, 11.0, 5.2, 1.2, 0.2], [1.9, 10.6, 5.0, 1.0, 0.16], [-5.2, -8.0, 6.0, 1.5, 0.22], [-3.0, -10.8, 6.1, 1.8, 0.26],
      [-6.8, -9.8, 5.6, 1.3, 0.2], [-4.6, -7.4, 6.4, 1.2, 0.18]
    ];
    for (const [sx, sz, cy, sl, sr] of stal) {
      const cone = new THREE_NS.ConeGeometry(sr, sl, 6);
      pb.add('rockA', cone, m4(sx, cy - sl / 2, sz, Math.PI, rng() * 6, 0, 1, 1, 1));
    }
  }

  /* ── 뼈 — 바위 턱 갈비뼈·해골, 바닥에 흩어진 뼈, 보스 굴 뼈 무더기 ── */
  addRibcage(pb, 2.35, heightWolfDen(2.35, -1.5), -1.5, 1.25, 0.5);
  addSkull(pb, 0.55, heightWolfDen(0.55, -0.35), -0.35, 0.9, 0.8);
  addSkull(pb, -3.2, heightWolfDen(-3.2, 6.6), 6.6, 1.0, 2.1);
  addSkull(pb, 3.4, heightWolfDen(3.4, 4.2), 4.2, 0.85, 4.0);
  addSkull(pb, -0.9, heightWolfDen(-0.9, 2.6), 2.6, 0.8, 1.2);
  addLongBone(pb, -0.6, heightWolfDen(-0.6, 3.1), 3.1, 0.55, 0.7, 0.08);
  addLongBone(pb, 1.7, heightWolfDen(1.7, 0.6), 0.6, 0.5, 2.0, -0.05);
  addLongBone(pb, 4.1, heightWolfDen(4.1, 0.1), 0.1, 0.6, 1.1, 0.1);
  addLongBone(pb, -2.6, heightWolfDen(-2.6, 8.6), 8.6, 0.48, 2.6, 0.0);
  addRibcage(pb, -4.9, heightWolfDen(-4.9, -12.2), -12.2, 1.7, 0.25);
  addSkull(pb, -6.3, heightWolfDen(-6.3, -11.2), -11.2, 1.05, 3.4);
  addSkull(pb, -3.6, heightWolfDen(-3.6, -11.4), -11.4, 1.0, 5.6);
  addLongBone(pb, -5.6, heightWolfDen(-5.6, -10.2), -10.2, 0.75, 0.4, 0.06);
  addLongBone(pb, -4.0, heightWolfDen(-4.0, -10.7), -10.7, 0.7, 2.3, -0.04);
  addRubble(ctx, pb, -4.9, heightWolfDen(-4.9, -12.2), -12.2, 1.3, 10, 'boneDark', 1.0);
  // 갈린 뼈 조각
  for (let i = 0; i < 10; i++) {
    const a = rng() * TAU, rr = 0.6 + rng() * 1.3;
    const x = -4.9 + Math.cos(a) * rr, z = -12.2 + Math.sin(a) * rr;
    addLongBone(pb, x, heightWolfDen(x, z), z, 0.2 + rng() * 0.25, rng() * TAU, rng() * 0.2);
  }

  /* ── 보스 굴 — 잿빛 송곳니의 붉은 눈 2쌍 + 보스 고리 ── */
  {
    const eyeMat = ctx.extraMat('eyeGlow', { color: 0x260a06, emissive: 0xff4422, emissiveIntensity: 2.4, roughness: 0.4 });
    const eyes = [[-5.9, 1.75, -12.0, 0.5, 0.08], [-5.35, 1.68, -11.95, -0.5, 0.07], [-3.9, 1.55, -12.25, 0.4, 0.055], [-3.48, 1.5, -12.2, -0.4, 0.05]];
    for (const [ex, ey, ez, tilt, er] of eyes) {
      pb.add('eyeGlow', sphereGeo(er, 8, 6), m4(ex, ey, ez, 0, 0, tilt, 1.25, 0.68, 0.6));
    }
    const ringMat = ctx.extraMat('bossRing', { color: 0x2a0c08, emissive: 0xff4a26, emissiveIntensity: 1.0, roughness: 0.6, transparent: true, opacity: 0.72, side: THREE_NS.DoubleSide });
    const ringGeo = new THREE_NS.RingGeometry(1.62, 1.9, 44); ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE_NS.Mesh(ringGeo, ringMat);
    ring.position.set(-4.4, heightWolfDen(-4.4, -10.0) + 0.05, -10.0);
    ring.name = 'BossMarkerRing';
    groups.fx.add(ring);
    ctx.updaters.push((dt, t) => { ringMat.emissiveIntensity = 0.8 + 0.35 * Math.sin(t * 1.9); ringMat.opacity = 0.58 + 0.18 * Math.sin(t * 1.9); });
    ctx.bossMarkers.push(ringMat);
    const denL = new THREE_NS.PointLight(0xff6a48, 8, 12, 2);
    denL.position.set(-5.0, 2.4, -10.6);
    groups.fx.add(denL);
    ctx.flickers.push({ light: denL, base: 8, seed: 4.2 });
  }

  /* ── 조명 — 한기 도는 동굴 반구광 + 개울의 푸른 반사광 ── */
  groups.fx.add(new THREE_NS.HemisphereLight(0xa6bcd2, 0x32281c, 0.98));
  const fill = new THREE_NS.DirectionalLight(0x9fb8d8, 0.42); fill.position.set(6, 12, 8); groups.fx.add(fill);
  const streamL = new THREE_NS.PointLight(0x5fb4c8, 9, 13, 2);
  streamL.position.set(5.0, 1.5, 1.2);
  groups.fx.add(streamL);

  /* ── 개울 물빛 반짝임 ── */
  const sparkle = makeParticles(ctx, 20, [1.4, 0.1, 4.5], 0.06, 0x9fe6f2, [4.94, -0.28, 1.6], { rise: 0.04, bob: 0.06, life: 3.2, opacity: 0.5, name: 'StreamSparkle' });
  groups.fx.add(sparkle);
}

/* ═══════════════════════════════════════════════════════════════════════════
   갱도 소품 — 목재 지지대 · 벽 등롱 · 푸른 마석 군집 · 광차 · 곡선 레일 · 오크통·상자
   ═══════════════════════════════════════════════════════════════════════════ */
function addTimberFrame(ctx, b, x1, z1, x2, z2, h, opts = {}) {
  const y1 = heightOreVein(x1, z1), y2 = heightOreVein(x2, z2);
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz); // 빔 방향
  // 기둥 2개
  b.add('timber', bevelBoxGeo(0.26, h + 0.7, 0.26, 0.035, 2), m4(x1, y1 + (h + 0.7) / 2 - 0.35, z1, 0, yaw + 0.12, (opts.lean || 0.03)));
  b.add('timber', bevelBoxGeo(0.26, h + 0.7, 0.26, 0.035, 2), m4(x2, y2 + (h + 0.7) / 2 - 0.35, z2, 0, yaw - 0.12, -(opts.lean || 0.03)));
  // 가로 들보 (기둥 밖으로 0.32 씩 내민)
  const ex = dx / len * 0.32, ez = dz / len * 0.32;
  addBeamBetween(b, 'timber', x1 - ex, y1 + h, z1 - ez, x2 + ex, y2 + h, z2 + ez, 0.26, 0.3);
  // 사각 버팀대
  addStrut(b, 'timberDark', x1, y1 + h * 0.58, z1, x1 + dx * 0.3, y1 + h - 0.1, z1 + dz * 0.3, 0.075, 6);
  addStrut(b, 'timberDark', x2, y2 + h * 0.58, z2, x2 - dx * 0.3, y2 + h - 0.1, z2 - dz * 0.3, 0.075, 6);
  // 윗널 + 쇠못 고리
  b.add('planks', bevelBoxGeo(0.7, 0.09, len * 0.72, 0.02, 1), m4((x1 + x2) / 2, (y1 + y2) / 2 + h + 0.2, (z1 + z2) / 2, 0, yaw, 0));
  for (const t of [0.22, 0.78]) {
    const px = x1 + dx * t, pz = z1 + dz * t, py = (y1 + y2) / 2 + h;
    b.add('rope', torusGeo(0.1, 0.028, 5, 10), m4(px, py, pz, 0, yaw + Math.PI / 2, 0));
  }
  // 허리 버팀목 (좌우 기둥 가운데 낮게)
  if (opts.railBeam) addBeamBetween(b, 'timberDark', x1, y1 + h * 0.42, z1, x2, y2 + h * 0.42, z2, 0.12, 0.14);
}

/** 벽/들보 걸이 등롱 — 쇠 프레임 + 호박색 유리 + 3겹 불꽃 대신 스프라이트 글로우 */
function addLantern(ctx, b, x, y, z, opts = {}) {
  const s = opts.scale || 1;
  // 위 고리 + 사슬
  b.add('ironDark', torusGeo(0.055 * s, 0.018, 5, 10), m4(x, y + 0.34 * s, z));
  b.add('ironDark', cylMGeo(0.02, 0.02, 0.24 * s, 5), m4(x, y + 0.2 * s, z));
  // 갓 (역피라미드)
  b.add('ironDark', latheGeo([[0.02, 0.0], [0.075, 0.02], [0.2, 0.12], [0.22, 0.15], [0.19, 0.15], [0.06, 0.05]], 8), m4(x, y + 0.02 * s, z, 0, 0, 0, s, s, s));
  // 유리 몸통
  b.add('glassWarm', bevelBoxGeo(0.17 * s, 0.24 * s, 0.17 * s, 0.03, 1), m4(x, y - 0.12 * s, z));
  // 쇠 세로창살 4개 + 밑판
  for (const [ox, oz] of [[0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]]) {
    b.add('ironDark', cylMGeo(0.014 * s, 0.014 * s, 0.28 * s, 4), m4(x + ox * s, y - 0.12 * s, z + oz * s));
  }
  b.add('ironDark', bevelBoxGeo(0.19 * s, 0.035 * s, 0.19 * s, 0.01, 1), m4(x, y - 0.27 * s, z));
  // 글로우 스프라이트
  const glowMat = new THREE_NS.SpriteMaterial({ map: ctx.T.glow, color: opts.glow || 0xffc26a, transparent: true, opacity: 0.55, blending: THREE_NS.AdditiveBlending, depthWrite: false });
  const sp = new THREE_NS.Sprite(glowMat);
  sp.position.set(x, y - 0.12 * s, z); sp.scale.set(1.25 * s, 1.25 * s, 1);
  ctx.groups.fx.add(sp);
  const ph = (x * 1.7 + z * 2.3);
  ctx.updaters.push((dt, t) => { glowMat.opacity = 0.42 + 0.16 * Math.sin(t * (5.2 + (ph % 3)) + ph) + 0.08 * Math.sin(t * 13.1 + ph * 2); });
  if (opts.light) {
    const L = new THREE_NS.PointLight(opts.color || 0xffb056, (opts.intensity || 10) * 1.5, (opts.distance || 11) * 1.3, 2);
    L.position.set(x, y - 0.1 * s, z);
    ctx.groups.fx.add(L);
    ctx.flickers.push({ light: L, base: L.intensity, seed: ph });
  }
}

/** 푸른 마석 군집 — 육각 수정 기둥 여러 개가 바위에서 뻗어 나온다 */
function addCrystalCluster(ctx, b, x, y, z, count = 7, scale = 1, opts = {}) {
  const rng = ctx.rng;
  b.add('oreRock', icoGeo(0.52 * scale, 1), m4(x, y + 0.2 * scale, z, rng(), rng() * 6, rng(), 1.25, 0.85, 1.1));
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU;
    const d = Math.sqrt(rng()) * 0.42 * scale;
    const tiltX = Math.cos(a) * (0.28 + rng() * 0.64);
    const tiltZ = Math.sin(a) * (0.28 + rng() * 0.64);
    const len = (0.38 + rng() * 0.72) * scale;
    const r = (0.055 + rng() * 0.06) * scale;
    const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    const key = rng() < 0.68 ? 'crystalBlue' : 'crystalPale';
    b.add(key, cylMGeo(r * 0.62, r, len * 0.74, 6), m4(bx, y + 0.18 * scale + len * 0.33, bz, tiltX, rng() * 6, tiltZ));
    b.add(key, new THREE_NS.ConeGeometry(r * 0.62, len * 0.3, 6), m4(bx + Math.sin(tiltZ) * len * 0.75 * 0.75, y + 0.18 * scale + len * 0.74, bz + Math.sin(tiltX) * len * 0.75 * 0.75, tiltX, rng() * 6, tiltZ));
  }
  // 부스러기 결정 + 금속 알갱이
  for (let i = 0; i < 3; i++) {
    const a = rng() * TAU, d = 0.5 * scale + rng() * 0.3 * scale;
    b.add(rng() < 0.5 ? 'oreGold' : 'oreIron', icoGeo(0.07 * scale + rng() * 0.05, 0), m4(x + Math.cos(a) * d, y + 0.06, z + Math.sin(a) * d, rng(), rng() * 6, rng()));
  }
}

/** 광차 — 호차 몸통 + 쇠 띠 + 바퀴 4 + 광석/마석 적재 */
function addMinecart(ctx, b, x, y, z, yaw, opts = {}) {
  const base = m4(x, y, z, 0, yaw, 0);
  const L = (lx, ly, lz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => base.clone().multiply(m4(lx, ly, lz, rx, ry, rz, sx, sy, sz));
  // 바닥 틀
  b.add('timberDark', bevelBoxGeo(1.02, 0.12, 1.42, 0.03, 1), L(0, 0.32, 0));
  // 몸통 (위가 넓은 사다리꼴 느낌 — 베벨 상자 + 경사판)
  b.add('rust', bevelBoxGeo(0.98, 0.62, 1.36, 0.05, 2), L(0, 0.68, 0));
  b.add('char', bevelBoxGeo(0.86, 0.5, 1.24, 0.03, 1), L(0, 0.76, 0));
  // 쇠 띠 3개
  b.add('ironDark', bevelBoxGeo(1.04, 0.08, 1.42, 0.02, 1), L(0, 0.44, 0));
  b.add('ironDark', bevelBoxGeo(1.04, 0.08, 1.42, 0.02, 1), L(0, 0.94, 0));
  b.add('ironDark', bevelBoxGeo(1.06, 0.07, 0.1, 0.02, 1), L(0, 0.7, 0.68));
  b.add('ironDark', bevelBoxGeo(1.06, 0.07, 0.1, 0.02, 1), L(0, 0.7, -0.68));
  // 바퀴 4개 (원통 축 = X)
  for (const wz of [-0.44, 0.44]) for (const wx of [-0.52, 0.52]) {
    b.add('rust', cylMGeo(0.2, 0.2, 0.09, 12), L(wx, 0.2, wz, 0, 0, Math.PI / 2));
    b.add('ironDark', cylMGeo(0.07, 0.07, 0.11, 8), L(wx, 0.2, wz, 0, 0, Math.PI / 2));
  }
  b.add('ironDark', cylMGeo(0.045, 0.045, 1.02, 6), L(0, 0.2, 0.44, 0, 0, Math.PI / 2));
  b.add('ironDark', cylMGeo(0.045, 0.045, 1.02, 6), L(0, 0.2, -0.44, 0, 0, Math.PI / 2));
  // 적재 광석
  const rng = ctx.rng;
  if (opts.load !== false) {
    for (let i = 0; i < 9; i++) {
      const lx = (rng() - 0.5) * 0.66, lz = (rng() - 0.5) * 1.0, ly = 0.98 + rng() * 0.14;
      const s = 0.11 + rng() * 0.11;
      b.add(rng() < 0.5 ? 'oreRock' : 'rockDark', icoGeo(s, 0), L(lx, ly, lz, rng() * 3, rng() * 6, rng() * 3, 1.15, 0.85, 1.05));
    }
    for (let i = 0; i < 3; i++) {
      const lx = (rng() - 0.5) * 0.5, lz = (rng() - 0.5) * 0.8;
      b.add('crystalBlue', cylMGeo(0.04, 0.06, 0.2, 6), L(lx, 1.12, lz, (rng() - 0.5) * 0.8, rng() * 6, (rng() - 0.5) * 0.8));
    }
  }
}

/** 곡선 광차 레일 — 두 줄 쇠레일(Tube) + 침목 + 뱃길 자갈 띠 */
function addRailLine(ctx, b, pts, opts = {}) {
  const yFn = opts.yFn || heightOreVein;
  const v3 = pts.map(p => new THREE_NS.Vector3(p[0], yFn(p[0], p[1]) + 0.075, p[1]));
  const curve = new THREE_NS.CatmullRomCurve3(v3, false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const N = Math.max(12, Math.round(len / 0.55));
  const gauge = opts.gauge || 0.42;
  const A = [], B = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t), tg = curve.getTangentAt(t);
    const nx = -tg.z, nz = tg.x;
    const nl = Math.hypot(nx, nz) || 1;
    A.push(new THREE_NS.Vector3(p.x + nx / nl * gauge, p.y, p.z + nz / nl * gauge));
    B.push(new THREE_NS.Vector3(p.x - nx / nl * gauge, p.y, p.z - nz / nl * gauge));
    // 침목
    if (i % 1 === 0) {
      const yaw = Math.atan2(tg.x, tg.z);
      b.add('timberDark', bevelBoxGeo(gauge * 2 + 0.3, 0.075, 0.19, 0.02, 1), m4(p.x, p.y - 0.045, p.z, 0, yaw, 0));
    }
  }
  const tubeA = new THREE_NS.TubeGeometry(new THREE_NS.CatmullRomCurve3(A), N * 2, 0.047, 5, false);
  const tubeB = new THREE_NS.TubeGeometry(new THREE_NS.CatmullRomCurve3(B), N * 2, 0.047, 5, false);
  b.add('rust', tubeA, null);
  b.add('rust', tubeB, null);
  return curve;
}

/** 오크통 · 상자 · 자루 */
function addBarrel(ctx, b, x, y, z, s = 1, yaw = 0) {
  b.add('timber', latheGeo([[0.0, 0.0], [0.3, 0.0], [0.38, 0.22], [0.42, 0.5], [0.38, 0.78], [0.3, 1.0], [0.0, 1.0]], 14), m4(x, y, z, 0, yaw, 0, s, s, s));
  for (const hy of [0.14, 0.5, 0.86]) b.add('ironDark', torusGeo(0.402 * s, 0.026 * s, 5, 16), m4(x, y + hy * s, z, Math.PI / 2, 0, 0));
  b.add('timberDark', cylMGeo(0.3 * s, 0.3 * s, 0.04 * s, 12), m4(x, y + 1.0 * s, z));
}
function addCrate(b, x, y, z, s = 0.72, yaw = 0) {
  b.add('planks', bevelBoxGeo(s, s, s, 0.035, 2), m4(x, y + s / 2, z, 0, yaw, 0));
  for (const [ox, oz] of [[s / 2 - 0.04, s / 2 - 0.04], [-s / 2 + 0.04, s / 2 - 0.04], [s / 2 - 0.04, -s / 2 + 0.04], [-s / 2 + 0.04, -s / 2 + 0.04]]) {
    b.add('timberDark', bevelBoxGeo(0.08, s + 0.02, 0.08, 0.02, 1), m4(x + ox * Math.cos(yaw) + oz * Math.sin(yaw), y + s / 2, z - ox * Math.sin(yaw) + oz * Math.cos(yaw), 0, yaw, 0));
  }
}
function addSack(ctx, b, x, y, z, s = 1, yaw = 0) {
  b.add('sack', latheGeo([[0.0, 0.0], [0.2, 0.03], [0.27, 0.2], [0.24, 0.42], [0.1, 0.55], [0.13, 0.64], [0.02, 0.68]], 12), m4(x, y, z, 0, yaw, 0, s, s, s));
  b.add('rope', torusGeo(0.11 * s, 0.026 * s, 5, 10), m4(x, y + 0.58 * s, z, Math.PI / 2, 0, 0));
}

/* ═══════════════════════════════════════════════════════════════════════════
   2) buildOreVein — 숨겨진 광맥 굴 (Y/T자 갱도 교차로 · 목재 지지대 · 곡선 레일 · 푸른 마석 광맥)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildOreVein(ctx) {
  const { M, groups, surfs: S, batches } = ctx;
  const pb = batches.props;
  const rng = ctx.rng;
  const wq = (x, z) => batches.w[quadOf(x, z, 0, 0)];

  /* ── 비정형 암반 셸 — 교차로 챔버 + 입구/서/북/동 터널 + 보스 숨은 방(광맥 암반) ── */
  addRockChamber(S, { surfs: S, cx: 0, cz: 0.6, rx: 4.4, rz: 3.8, baseY: 0, wallH: 4.2, domeTop: 6.0, openH: 3.4, seed: 6101, segs: 44, wallMat: 'rockA', domeMat: 'rockDark', openings: [[Math.PI / 2, 0.42], [-1.48, 0.42], [-3.05, 0.44], [-0.18, 0.46]] });
  addRockChamber(S, { surfs: S, cx: 0, cz: 11.6, rx: 3.05, rz: 2.45, baseY: 0, wallH: 3.8, domeTop: 5.3, openH: 3.2, seed: 6111, segs: 34, wallMat: 'rockA', domeMat: 'rockA', openings: [[-Math.PI / 2, 0.78]] });
  addRockTunnel(S, { surfs: S, qcx: 0, qcz: 0.5, pts: [[0, 11.2], [0, 8.4], [0.2, 5.2], [0, 2.8]], halfW: 1.5, wallH: 3.05, archH: 3.75, seed: 6121, yFn: heightOreVein, matKey: 'rockA', step: 0.8 });
  addRockTunnel(S, { surfs: S, qcx: 0, qcz: 0.5, pts: [[-2.2, 0.4], [-5.0, -0.4], [-8.2, -2.2], [-10.6, -4.2]], halfW: 1.4, wallH: 2.95, archH: 3.55, seed: 6131, yFn: heightOreVein, matKey: 'rockA', capEnd: true, step: 0.8 });
  addRockTunnel(S, { surfs: S, qcx: 0, qcz: 0.5, pts: [[0.2, -1.6], [0.2, -4.0], [0.2, -6.2]], halfW: 1.4, wallH: 2.95, archH: 3.55, seed: 6141, yFn: heightOreVein, matKey: 'rockA', capEnd: true, step: 0.8 });
  addRockTunnel(S, { surfs: S, qcx: 0, qcz: 0.5, pts: [[2.2, 0.2], [4.6, -1.4], [6.2, -4.4], [7.6, -7.0]], halfW: 1.6, wallH: 3.2, archH: 3.9, seed: 6151, yFn: heightOreVein, matKey: 'rockA', step: 0.8 });
  addRockChamber(S, { surfs: S, cx: 8.6, cz: -8.8, rx: 4.6, rz: 4.0, baseY: -2.2, wallH: 4.4, domeTop: 6.3, openH: 3.5, seed: 6161, segs: 42, wallMat: 'oreRock', domeMat: 'rockDark', openings: [[2.08, 0.46]] });

  /* ── 바닥 ── */
  buildFloorMesh(ctx, groups.floor, 'gravel', { minX: -13.5, maxX: 14, minZ: -13.8, maxZ: 15 }, 0.6, heightOreVein, (x, z) => insideShapes(COLLISION.ore_vein.shapes, x, z, -0.6), { seed: 6201, rough: 0.06 });

  /* ── 목재 갱도 지지대 — 충돌 기준표와 같은 좌표 ── */
  const frames = [
    [-1.23, 7.6, 1.23, 7.6, 2.95], [-1.09, 4.4, 1.37, 4.4, 2.9],
    [-4.72, -1.44, -5.28, 0.64, 2.85], [-7.51, -3.03, -8.89, -1.37, 2.8],
    [2.92, 1.28, 1.48, -0.88, 2.95], [5.74, -0.79, 3.46, -2.01, 2.9], [7.34, -3.79, 5.06, -5.01, 2.9],
    [-0.92, -3.2, 1.32, -3.2, 2.85], [-0.92, -5.2, 1.32, -5.2, 2.85]
  ];
  for (const [x1, z1, x2, z2, h] of frames) addTimberFrame(ctx, pb, x1, z1, x2, z2, h, { railBeam: true });
  // 교차로 벽면 대형 지지 프레임 + 머리 위 들보
  addTimberFrame(ctx, pb, -3.1, 2.55, -3.45, -0.7, 3.7);
  addTimberFrame(ctx, pb, 3.1, 2.7, 3.5, -0.5, 3.7);
  addBeamBetween(pb, 'timber', -4.0, 3.95, 0.65, 4.0, 3.95, 0.65, 0.3, 0.34);
  addStrut(pb, 'timberDark', -3.6, 4.0, 0.65, -3.1, 3.3, 2.3, 0.08, 6);
  addStrut(pb, 'timberDark', 3.6, 4.0, 0.65, 3.15, 3.35, 2.45, 0.08, 6);

  /* ── 곡선 광차 레일 (입구 → 교차로 → 동쪽 경사 → 보스 방 / 교차로 → 서쪽 막장) ── */
  addRailLine(ctx, pb, [[0, 12.0], [0, 9.0], [0.1, 6.2], [0.15, 3.6], [0.05, 2.2], [0.3, 1.2], [1.3, 0.7], [2.5, 0.05], [4.3, -1.35], [5.2, -2.9], [6.05, -4.5], [6.9, -6.2], [7.55, -7.3]]);
  addRailLine(ctx, pb, [[0.3, 1.0], [-1.2, 0.72], [-2.8, 0.15], [-4.6, -0.45], [-6.2, -1.2], [-7.6, -2.05]]);

  /* ── 광차 1대 (동쪽 경사 레일 위) + 부서진 광차 1대 (서쪽) ── */
  {
    const cx = 5.1, cz = -2.7;
    addMinecart(ctx, pb, cx, heightOreVein(cx, cz) + 0.035, cz, Math.atan2(1.0, -1.8));
    const bx = -6.6, bz = -1.55;
    addMinecart(ctx, pb, bx, heightOreVein(bx, bz) + 0.25, bz, 0.6, { load: false });
  }

  /* ── 푸른 마석 · 철광석 광맥 ── */
  // 1) 북쪽 막장(중앙 벽) — 교차로에서 바로 보이는 큰 광맥
  addCrystalCluster(ctx, wq(0.2, -6.2), 0.2, heightOreVein(0.2, -6.2), -6.25, 13, 1.25);
  addCrystalCluster(ctx, wq(-0.55, -5.9), -0.55, heightOreVein(-0.55, -5.9), -5.95, 6, 0.85);
  addCrystalCluster(ctx, wq(0.95, -5.9), 0.95, heightOreVein(0.95, -5.9), -5.95, 6, 0.85);
  // 2) 보스 숨은 방 — 거대 광맥 벽
  addCrystalCluster(ctx, wq(10.4, -11.6), 10.4, -2.2, -11.6, 18, 1.7);
  addCrystalCluster(ctx, wq(9.0, -12.3), 9.0, -2.2, -12.3, 9, 1.2);
  addCrystalCluster(ctx, wq(11.6, -10.2), 11.6, -2.2, -10.2, 8, 1.25);
  // 3) 교차로 서쪽 광맥 바위 + 동쪽 벽
  addCrystalCluster(ctx, wq(-2.9, -2.2), -2.9, heightOreVein(-2.9, -2.2), -2.2, 8, 1.0);
  addCrystalCluster(ctx, wq(3.9, 2.6), 3.9, heightOreVein(3.9, 2.6), 2.6, 5, 0.8);
  // 4) 서쪽 막장 무너진 광맥
  addCrystalCluster(ctx, wq(-10.7, -4.3), -10.7, heightOreVein(-10.7, -4.2), -4.3, 9, 1.1);
  // 5) 벽면 군데군데 작은 결정
  for (const [cx2, cz2, cs] of [[-4.1, 0.1, 0.6], [4.0, -1.6, 0.55], [-6.4, -0.7, 0.5], [0.2, -2.6, 0.45], [0.2, -1.2, 0.4], [8.2, -11.4, 0.8], [-8.4, -2.4, 0.55]]) {
    addCrystalCluster(ctx, wq(cx2, cz2), cx2, heightOreVein(cx2, cz2), cz2, 3, cs);
  }
  // 6) 흩어진 광석 덩어리(금속 알갱이)
  for (let i = 0; i < 16; i++) {
    const spots = [[0.2, -5.6, 0.7], [9.9, -11.0, 1.1], [-2.6, -1.9, 0.7], [-10.2, -4.0, 0.8], [3.8, 2.2, 0.6]];
    const sp = spots[i % spots.length];
    const x = sp[0] + (rng() - 0.5) * sp[2], z = sp[1] + (rng() - 0.5) * sp[2];
    const s = 0.1 + rng() * 0.12;
    pb.add(rng() < 0.45 ? 'oreGold' : rng() < 0.5 ? 'oreIron' : 'oreRock', icoGeo(s, 0), m4(x, heightOreVein(x, z) + s * 0.5, z, rng() * 3, rng() * 6, rng() * 3, 1.2, 0.8, 1.1));
  }

  /* ── 깜빡이는 벽 등롱 — 입구/교차로/서/북/동/보스 방 ── */
  addLantern(ctx, wq(-1.28, 6.5), -1.28, 2.35, 6.5, { light: true, intensity: 9, distance: 10 });
  addLantern(ctx, wq(1.36, 3.5), 1.36, 2.35, 3.5, {});
  addLantern(ctx, wq(-1.28, 3.5), -1.28, 2.35, 3.5, {});
  addLantern(ctx, wq(-3.95, 1.3), -3.95, 2.6, 1.3, { light: false });
  addLantern(ctx, wq(3.95, 1.6), 3.95, 2.6, 1.6, {});
  addLantern(ctx, wq(-3.1, -0.8), -3.1, 2.3, -0.8, {});
  addLantern(ctx, wq(-1.28, -4.4), -1.28, 2.35, -4.4, { light: false });
  addLantern(ctx, wq(1.38, -4.4), 1.38, 2.35, -4.4, {});
  addLantern(ctx, wq(3.78, -1.0), 3.78, 2.35, -1.0, { light: true, intensity: 10, distance: 11 });
  addLantern(ctx, wq(5.62, -3.0), 5.62, 2.35, -3.0, {});
  addLantern(ctx, wq(7.22, -5.4), 7.22, 2.35, -5.4, {});
  addLantern(ctx, wq(6.35, -7.45), 6.35, 1.25, -7.45, {});
  addLantern(ctx, wq(10.75, -8.0), 10.75, 1.2, -8.0, { light: false });
  addLantern(ctx, wq(6.45, -10.5), 6.45, 1.2, -10.5, {});
  // 교차로 들보 걸이 등롱 2
  addLantern(ctx, pb, 0.0, 3.7, 0.65, { light: true, intensity: 12, distance: 12, scale: 1.15 });
  addLantern(ctx, pb, -1.6, 3.45, 0.7, { scale: 0.95 });
  addLantern(ctx, pb, 1.7, 3.45, 0.6, { scale: 0.95 });

  /* ── 상자·오크통·자루·밧줄·곡괭이 (충돌 기준표 좌표) ── */
  addCrate(pb, 2.75, heightOreVein(2.75, 2.1), 2.1, 0.82, 0.25);
  addCrate(pb, 3.35, heightOreVein(3.35, 2.45), 2.45, 0.7, -0.3);
  addCrate(pb, 2.95, heightOreVein(2.95, 2.25) + 0.82, 2.25, 0.62, 0.5);
  addBarrel(ctx, pb, -3.35, heightOreVein(-3.35, 2.25), 2.25, 1.0, 0.3);
  addBarrel(ctx, pb, -3.85, heightOreVein(-3.85, 1.55), 1.55, 0.92, 1.2);
  addSack(ctx, pb, -2.85, heightOreVein(-2.85, 1.85), 1.85, 1.0, 0.7);
  addSack(ctx, pb, 3.9, heightOreVein(3.9, 1.5), 1.5, 0.85, 2.0);
  // 밧줄 감김
  for (const [rx, rz] of [[3.6, 1.9], [-2.6, 2.6]]) {
    for (let k = 0; k < 3; k++) pb.add('rope', torusGeo(0.32 - k * 0.02, 0.05, 5, 16), m4(rx, heightOreVein(rx, rz) + 0.06 + k * 0.085, rz, 0, k * 0.4, 0));
  }
  // 기대어 둔 곡괭이 (북쪽 벽 / 동쪽 경사)
  for (const [px, pz, pyaw, py] of [[-1.35, -5.6, 0.9, 0], [-4.9, -0.55, 0.4, 0], [6.0, -5.7, -0.4, 0]]) {
    const gy = heightOreVein(px, pz) + py;
    pb.add('wood', cylMGeo(0.032, 0.038, 1.15, 7), m4(px, gy + 0.55, pz, 0.32, pyaw, 0.12));
    pb.add('rust', bevelBoxGeo(0.55, 0.09, 0.07, 0.02, 1), m4(px + Math.sin(pyaw) * 0.05, gy + 1.08, pz + Math.cos(pyaw) * 0.05, 0.32, pyaw, 0.12));
  }

  /* ── 물웅덩이 (젖은 바닥) ── */
  for (const [wx, wz, s] of [[0.7, 8.9, 1.05], [-0.9, 3.0, 0.85], [3.4, -0.3, 0.9], [5.9, -4.6, 0.95], [-3.6, -0.8, 0.8], [0.1, 0.9, 0.7]]) {
    const g = new THREE_NS.CircleGeometry(1, 16); g.rotateX(-Math.PI / 2);
    pb.add('puddle', g, m4(wx, heightOreVein(wx, wz) + 0.022, wz, 0, rng() * 3, 0, s, 1, s * 0.68));
  }

  /* ── 보스 숨은 방 — 거대한 녹슨 곡괭이 기념비 + 보스 고리 ── */
  {
    const gy = heightOreVein(9.0, -10.3);
    // 자루 (기울어진 통나무)
    const handle = new THREE_NS.Group();
    pb.add('rust', cylMGeo(0.1, 0.14, 4.4, 9), m4(9.0, gy + 1.75, -10.3, 0, 0, -0.3));
    // 곡괭이 머리 — 좌우로 휜 날 (토러스 호 + 쐐기)
    pb.add('rust', torusGeo(1.15, 0.13, 7, 18, 1.9), m4(7.9, gy + 3.45, -10.3, 0, 0, 0.55));
    pb.add('ironDark', new THREE_NS.ConeGeometry(0.14, 0.95, 6), m4(7.0, gy + 2.85, -10.3, 0, 0, 2.35));
    pb.add('ironDark', new THREE_NS.ConeGeometry(0.14, 0.95, 6), m4(8.85, gy + 4.05, -10.3, 0, 0, -0.2));
    pb.add('ironDark', torusGeo(0.24, 0.06, 6, 12), m4(8.4, gy + 3.55, -10.3, 0, 0, -0.3));
    // 발치 광석·뼈
    addRubble(ctx, pb, 9.1, gy, -10.2, 1.15, 8, 'rockDark', 1.0);
    addCrystalCluster(ctx, wq(9.6, -10.7), 9.6, gy, -10.7, 5, 0.75);
    const ringMat = ctx.extraMat('bossRing', { color: 0x2a0c08, emissive: 0xff4a26, emissiveIntensity: 1.0, roughness: 0.6, transparent: true, opacity: 0.72, side: THREE_NS.DoubleSide });
    const ringGeo = new THREE_NS.RingGeometry(1.62, 1.9, 44); ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE_NS.Mesh(ringGeo, ringMat);
    ring.position.set(8.4, gy + 0.06, -8.8); ring.name = 'BossMarkerRing';
    groups.fx.add(ring);
    ctx.updaters.push((dt, t) => { ringMat.emissiveIntensity = 0.8 + 0.35 * Math.sin(t * 1.9); ringMat.opacity = 0.58 + 0.18 * Math.sin(t * 1.9); });
    ctx.bossMarkers.push(ringMat);
    const bl = new THREE_NS.PointLight(0xff5a36, 6, 11, 2);
    bl.position.set(8.6, gy + 2.6, -10.4);
    groups.fx.add(bl);
    ctx.flickers.push({ light: bl, base: 6, seed: 6.3 });
  }

  /* ── 입구 화롯대(삼각대 모닥불) — 갱도 입구를 데우는 주황빛 ── */
  addCampfireTripod(ctx, pb, 1.7, heightOreVein(1.7, 10.7), 10.7, { height: 1.55, flameScale: 0.68, intensity: 18, distance: 13 });

  /* ── 마을 복귀 포탈 ── */
  addReturnPortal(ctx, PORTAL.ore_vein.x, PORTAL.ore_vein.y, PORTAL.ore_vein.z, PORTAL.ore_vein.yaw);

  /* ── 조명 — 광산 한기 반구광 + 마석 푸른 빛 ── */
  groups.fx.add(new THREE_NS.HemisphereLight(0xa8bcd8, 0x322a1e, 1.05));
  const mfill = new THREE_NS.DirectionalLight(0xa8bcdc, 0.46); mfill.position.set(6, 12, 10); groups.fx.add(mfill);
  const c1 = new THREE_NS.PointLight(0x5aa8ff, 22, 13, 2); c1.position.set(0.2, 1.3, -5.4); groups.fx.add(c1);
  const c2 = new THREE_NS.PointLight(0x5aa8ff, 30, 15, 2); c2.position.set(10.0, -0.2, -11.0); groups.fx.add(c2);
  ctx.updaters.push((dt, t) => {
    const p = 1 + 0.14 * Math.sin(t * 1.6) + 0.06 * Math.sin(t * 4.3);
    c1.intensity = 22 * p; c2.intensity = 30 * p;
    g1.material.opacity = 0.34 + 0.1 * Math.sin(t * 1.7); g2.material.opacity = 0.4 + 0.12 * Math.sin(t * 1.4 + 0.8);
  });
  // 마석 광맥 블룸 대용 글로우 스프라이트
  const gm1 = new THREE_NS.SpriteMaterial({ map: ctx.T.glow, color: 0x56a2ff, transparent: true, opacity: 0.34, blending: THREE_NS.AdditiveBlending, depthWrite: false });
  const g1 = new THREE_NS.Sprite(gm1); g1.position.set(0.2, 1.5, -5.7); g1.scale.set(5.4, 4.2, 1); groups.fx.add(g1);
  const gm2 = new THREE_NS.SpriteMaterial({ map: ctx.T.glow, color: 0x56a2ff, transparent: true, opacity: 0.4, blending: THREE_NS.AdditiveBlending, depthWrite: false });
  const g2 = new THREE_NS.Sprite(gm2); g2.position.set(10.2, 0.0, -11.2); g2.scale.set(8.0, 6.0, 1); groups.fx.add(g2);
  ctx.registry.mats.push(gm1, gm2);
  // 마석 먼지 / 반짝임
  groups.fx.add(makeParticles(ctx, 26, [2.0, 2.2, 1.6], 0.06, 0x8fc8ff, [0.2, 0.4, -5.6], { rise: 0.12, bob: 0.2, life: 4.5, opacity: 0.55, name: 'CrystalMotes' }));
  groups.fx.add(makeParticles(ctx, 34, [4.5, 3.0, 3.4], 0.075, 0x8fc8ff, [9.4, -1.8, -10.4], { rise: 0.14, bob: 0.22, life: 5, opacity: 0.55, name: 'BossCrystalMotes' }));
  // 등롱 먼지
  groups.fx.add(makeParticles(ctx, 20, [6.0, 3.0, 5.0], 0.055, 0xffd08a, [0.0, 0.6, 1.0], { rise: 0.05, bob: 0.25, life: 5.5, opacity: 0.45, name: 'MineDust' }));
}

/* ═══════════════════════════════════════════════════════════════════════════
   고딕 묘지 건축 소품 — 첨두 아치 리브 · 클러스터 기둥 · 석관 · 촛불 · 벽 패널
   ═══════════════════════════════════════════════════════════════════════════ */
/** 첨두(고딕) 아치 곡선 샘플 — 스프링거 A → 첨두 apex → 스프링거 B */
function pointedArchPts(x1, y1, z1, x2, y2, z2, rise, n = 8) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, mz = (z1 + z2) / 2;
  const ay = my + rise;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const cx = x1 + (mx - x1) * 0.22, cz = z1 + (mz - z1) * 0.22;
    pts.push([u * u * x1 + 2 * u * t * cx + t * t * mx, u * u * y1 + 2 * u * t * ay + t * t * ay, u * u * z1 + 2 * u * t * cz + t * t * mz]);
  }
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const cx = x2 + (mx - x2) * 0.22, cz = z2 + (mz - z2) * 0.22;
    pts.push([u * u * mx + 2 * u * t * cx + t * t * x2, u * u * ay + 2 * u * t * ay + t * t * y2, u * u * mz + 2 * u * t * cz + t * t * z2]);
  }
  return pts;
}
function addPointedArch(b, key, x1, y1, z1, x2, y2, z2, rise, r = 0.09, depth = 0) {
  const pts = pointedArchPts(x1, y1, z1, x2, y2, z2, rise, 8);
  b.add(key, tubeGeo(pts, r, 26, 6), null);
  if (depth) {
    const dx = x2 - x1, dz = z2 - z1, l = Math.hypot(dx, dz) || 1;
    const ox = -dz / l * depth, oz = dx / l * depth;
    const pts2 = pts.map(p => [p[0] + ox, p[1], p[2] + oz]);
    b.add(key, tubeGeo(pts2, r, 26, 6), null);
  }
}

/** 고딕 클러스터 기둥 (본체 + 부속 소기둥 4 + 주춧돌 + 주두) — 꼭대기 y 반환 */
function addGothicColumn(ctx, b, x, z, h = 4.9) {
  b.add('dressedDark', cylMGeo(0.62, 0.7, 0.26, 8), m4(x, 0.13, z));
  b.add('dressedDark', cylMGeo(0.54, 0.6, 0.16, 8), m4(x, 0.34, z));
  b.add('dressed', cylMGeo(0.4, 0.44, h - 0.72, 12), m4(x, 0.42 + (h - 0.72) / 2, z));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const sx = x + Math.cos(a) * 0.42, sz = z + Math.sin(a) * 0.42;
    b.add('dressed', cylMGeo(0.095, 0.11, h - 0.9, 7), m4(sx, 0.5 + (h - 0.9) / 2, sz));
    b.add('dressedDark', torusGeo(0.11, 0.03, 5, 8), m4(sx, 0.52, sz, Math.PI / 2, 0, 0));
  }
  // 주두(카피털) — 나팔형
  b.add('dressedPale', latheGeo([[0.42, 0.0], [0.45, 0.1], [0.58, 0.30], [0.66, 0.42], [0.7, 0.46], [0.0, 0.46]], 12), m4(x, h - 0.5, z));
  b.add('dressedPale', bevelBoxGeo(1.36, 0.16, 1.36, 0.035, 1), m4(x, h - 0.0, z, 0, Math.PI / 4, 0));
  return h;
}

/** 석관 — 받침대 + 몸통 + 뚜껑 (broken: 뚜껑 금/기울어짐 · open: 열려 해골 보임) */
function addSarcophagus(ctx, b, x, z, yaw, opts = {}) {
  const y = heightCrypt(x, z);
  const base = m4(x, y, z, 0, yaw, 0);
  const L = (lx, ly, lz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => base.clone().multiply(m4(lx, ly, lz, rx, ry, rz, sx, sy, sz));
  b.add('sarcophagusDark', bevelBoxGeo(2.42, 0.2, 1.22, 0.04, 2), L(0, 0.1, 0));
  b.add('sarcophagus', bevelBoxGeo(2.16, 0.72, 0.98, 0.05, 2), L(0, 0.56, 0));
  b.add('sarcophagusDark', bevelBoxGeo(2.24, 0.1, 1.06, 0.03, 1), L(0, 0.95, 0));
  // 옆면 패널 음각 + 십자 문양
  b.add('dressedPale', bevelBoxGeo(0.07, 0.34, 0.46, 0.02, 1), L(0, 0.56, 0.5));
  b.add('dressedPale', bevelBoxGeo(0.07, 0.34, 0.46, 0.02, 1), L(0, 0.56, -0.5));
  if (opts.open) {
    // 뚜껑 밀쳐 열림 + 안쪽 해골
    b.add('char', bevelBoxGeo(1.86, 0.3, 0.76, 0.03, 1), L(0, 0.86, 0));
    b.add('sarcophagus', bevelBoxGeo(2.24, 0.15, 1.06, 0.035, 2), L(1.12, 0.42, 0.76, 0.12, 0.42, 1.28));
    addSkull(b, x - Math.sin(yaw) * 0.62, y + 0.78, z - Math.cos(yaw) * 0.62, 1.0, yaw + Math.PI / 2);
    addLongBone(b, x + Math.sin(yaw) * 0.35, y + 0.8, z + Math.cos(yaw) * 0.35, 0.55, yaw + 0.4, 0.05);
    addLongBone(b, x - Math.sin(yaw) * 0.15, y + 0.8, z - Math.cos(yaw) * 0.15, 0.48, yaw - 0.5, 0.0);
  } else if (opts.broken) {
    // 뚜껑 금 가고 반쯤 열쇠 돌
    b.add('sarcophagus', bevelBoxGeo(2.22, 0.15, 1.04, 0.04, 2), L(0.08, 1.07, 0.05, 0.04, 0.07, 0.03));
    b.add('sarcophagusDark', bevelBoxGeo(0.8, 0.14, 0.9, 0.035, 2), L(1.5, 0.3, 0.25, 0.2, -0.5, 0.85));
    addRubble(ctx, b, x + 0.9, y, z + 0.5, 0.55, 4, 'sarcophagusDark', 0.7);
  } else {
    b.add('sarcophagus', bevelBoxGeo(2.24, 0.16, 1.06, 0.045, 2), L(0, 1.07, 0));
    b.add('dressedPale', bevelBoxGeo(1.1, 0.05, 0.2, 0.02, 1), L(0, 1.17, 0));
    b.add('dressedPale', bevelBoxGeo(0.2, 0.05, 0.62, 0.02, 1), L(-0.15, 1.17, 0));
  }
  // 바닥 먼지·이끼
  if (ctx && ctx.rng() < 0.55) {
    const g = new THREE_NS.CircleGeometry(1, 12); g.rotateX(-Math.PI / 2);
    b.add('blockDamp', g, L((ctx.rng() - 0.5) * 1.4, 0.03, (ctx.rng() - 0.5) * 0.9, 0, ctx.rng() * 3, 0, 0.5, 1, 0.4));
  }
}

/** 촛불 무리 — 양초 3~6자루 + 작은 글로우 스프라이트 */
function addCandles(ctx, b, x, y, z, n = 4, spread = 0.22) {
  const rng = ctx.rng;
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, d = Math.sqrt(rng()) * spread;
    const h = 0.12 + rng() * 0.24;
    const cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;
    b.add('candleWax', cylMGeo(0.028, 0.038, h, 7), m4(cx, y + h / 2, cz));
    b.add('glassWarm', sphereGeo(0.045, 6, 4), m4(cx, y + h + 0.05, cz, 0, 0, 0, 0.7, 1.35, 0.7));
  }
  const glowMat = new THREE_NS.SpriteMaterial({ map: ctx.T.glow, color: 0xffc878, transparent: true, opacity: 0.5, blending: THREE_NS.AdditiveBlending, depthWrite: false });
  const sp = new THREE_NS.Sprite(glowMat);
  sp.position.set(x, y + 0.24, z); sp.scale.set(1.1, 1.1, 1);
  ctx.groups.fx.add(sp);
  const ph = x * 2.1 + z * 1.3;
  ctx.updaters.push((dt, t) => { glowMat.opacity = 0.4 + 0.14 * Math.sin(t * 7.1 + ph) + 0.06 * Math.sin(t * 15.3 + ph); });
}

/* ═══════════════════════════════════════════════════════════════════════════
   3) buildForgottenCrypt — 잊혀진 지하 묘지
   고딕 아치 열주 회랑 · 깨진 석관 우회 동선 · 흔들리는 벽 횃불 · 철창 게이트 · 푸른 달빛 · 원형/십자 제단
   ═══════════════════════════════════════════════════════════════════════════ */
function buildForgottenCrypt(ctx) {
  const { M, groups, surfs: S, batches } = ctx;
  const pb = batches.props;
  const rng = ctx.rng;
  const N = CRYPT.nave, V = CRYPT.vestibule, A = CRYPT.apse;
  const AISLE_H = 4.4, NAVE_H = 6.6, VEST_H = 5.4, APSE_WALL_H = 6.2, APSE_DOME = 8.2;
  const CX = CRYPT.columnsX, CZ = CRYPT.columnsZ;
  const wq = (x, z) => batches.w[quadOf(x, z, 0, 0)];
  const roof = createSurf();
  const roofBatch = createBatch(M);
  function roofQuad(key, x1, y1, z1, x2, y2, z2) { roof.quad(key, [x1, y1, z1], [x2, y1, z2], [x2, y2, z2], [x1, y2, z1]); }

  /* ── 벽 — 바깥 외벽 4면 + 회랑 격벽 + 제단 후진(원형 아프스) ── */
  function wallQ(x1, y1, z1, x2, y2, z2, key = 'block') {
    const sf = pickSurf({ surfs: S }, (x1 + x2) / 2, (z1 + z2) / 2, 0, 0);
    sf.quad(key, [x1, y1, z1], [x2, y1, z2], [x2, y2, z2], [x1, y2, z1]);
  }
  // 서벽·동벽 (회랑 높이 4.4)
  wallQ(N.minX, 0, N.minZ, N.minX, AISLE_H, N.maxZ);
  wallQ(N.maxX, 0, N.minZ, N.maxX, AISLE_H, N.maxZ);
  // 남벽(입구 쪽 z = 10.2) — 중앙 출입문 폭 6.4 비움
  wallQ(N.minX, 0, N.maxZ, V.minX, AISLE_H, N.maxZ);
  wallQ(V.maxX, 0, N.maxZ, N.maxX, AISLE_H, N.maxZ);
  wallQ(V.minX, 4.75, N.maxZ, V.maxX, NAVE_H, N.maxZ); // 출입문 상인방 위 벽
  // 북벽(z = -8.6) — 아프스 개구부 폭 6.4 비움
  wallQ(N.minX, 0, N.minZ, -3.2, AISLE_H, N.minZ);
  wallQ(3.2, 0, N.minZ, N.maxX, AISLE_H, N.minZ);
  wallQ(-3.2, 5.35, N.minZ, 3.2, NAVE_H, N.minZ); // 게이트 아치 위 벽
  // 전실(현관) 벽 3면 + 천장
  wallQ(V.minX, 0, V.minZ, V.minX, VEST_H, V.maxZ);
  wallQ(V.maxX, 0, V.minZ, V.maxX, VEST_H, V.maxZ);
  wallQ(V.minX, 0, V.maxZ, V.maxX, VEST_H, V.maxZ);
  roofQuad('blockDark', V.minX, VEST_H, V.minZ, V.maxX, VEST_H, V.maxZ);

  /* ── 아프스(반원 제단 홀) — 원형 석벽 + 돔 + 천장 안뜰(오쿨루스) ── */
  {
    const segs = 44, rows = 4;
    const colOpen = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * TAU;
      let da = a - Math.PI / 2; da = Math.atan2(Math.sin(da), Math.cos(da));
      colOpen.push(Math.abs(da) < 0.62);
    }
    const rings = [];
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const arr = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * TAU;
        const rr = A.r * (1 - 0.015 * t);
        arr.push([A.cx + Math.cos(a) * rr, t * APSE_WALL_H, A.cz + Math.sin(a) * rr]);
      }
      rings.push(arr);
    }
    for (let r = 0; r < rows - 1; r++) for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      if (colOpen[i] || colOpen[j]) continue;
      roof.quad('block', rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]);
    }
    // 돔 — 반지름 5.2 벽 상단에서 중심 천장 8.2 로, 중심에 오쿨루스 구멍(1.35) 남김
    const K = 4;
    const domeRings = [rings[rows - 1]];
    for (let k = 1; k <= K; k++) {
      const s = k / (K + 1);
      const arr = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * TAU;
        const rr = A.r * (1 - s * 0.82);
        arr.push([A.cx + Math.cos(a) * rr, APSE_WALL_H + (APSE_DOME - APSE_WALL_H) * Math.pow(s, 0.72), A.cz + Math.sin(a) * rr]);
      }
      domeRings.push(arr);
    }
    for (let k = 0; k < K; k++) for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const a = domeRings[k][i], b = domeRings[k][j], c = domeRings[k + 1][j], d = domeRings[k + 1][i];
      const mx = (a[0] + b[0] + c[0] + d[0]) / 4, mz = (a[2] + b[2] + c[2] + d[2]) / 4;
      if (Math.hypot(mx - A.cx, mz - A.cz) < 1.42) continue;
      roof.quad('dressed', a, b, c, d);
    }
    const last = domeRings[K];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const a = last[i], b = last[j];
      // 마지막 링 → 오쿨루스 테두리 링
      const a2 = [A.cx + (a[0] - A.cx) * 0.6, APSE_DOME, A.cz + (a[2] - A.cz) * 0.6];
      const b2 = [A.cx + (b[0] - A.cx) * 0.6, APSE_DOME, A.cz + (b[2] - A.cz) * 0.6];
      roof.quad('dressed', a, b, b2, a2);
    }
  }

  /* ── 바닥 — 판석 (getHeight: 제단 2단) ── */
  buildFloorMesh(ctx, groups.floor, 'cryptFloor', { minX: -9.2, maxX: 9.2, minZ: -17.4, maxZ: 13.8 }, 0.52, heightCrypt, (x, z) => insideShapes(COLLISION.forgotten_crypt.shapes, x, z, -0.45), { seed: 7201, rough: 0.03 });

  /* ── 천장 — 회랑 중앙 납골당 볼트(격자 구멍) · 회랑 측랑 낮은 천장 ── */
  {
    const yN = NAVE_H, yA = AISLE_H;
    // 측랑 천장 (서/동) — 아프스 안쪽까지는 덮지 않음
    roofQuad('blockDark', -N.maxX, yA, N.minZ, -CX, yA, N.maxZ);
    roofQuad('blockDark', CX, yA, N.minZ, N.maxX, yA, N.maxZ);
    // 중앙 볼트: (0, 2.0) 격자 구멍 2.6×2.6 남기고 4분할
    const hx0 = -1.3, hx1 = 1.3, hz0 = 0.7, hz1 = 3.3;
    roofQuad('blockDark', -CX, yN, N.minZ, CX, yN, hz0);
    roofQuad('blockDark', -CX, yN, hz1, CX, yN, N.maxZ);
    roofQuad('blockDark', -CX, yN, hz0, hx0, yN, hz1);
    roofQuad('blockDark', hx1, yN, hz0, CX, yN, hz1);
  }

  /* ── 열주 기둥 8본 + 첨두 아치(열주 방향 + 가로 아치) ── */
  for (const cx of [-CX, CX]) for (const cz of CZ) addGothicColumn(ctx, pb, cx, cz, 4.9);
  for (const cx of [-CX, CX]) {
    for (let i = 0; i < CZ.length - 1; i++) {
      const z1 = CZ[i], z2 = CZ[i + 1];
      addPointedArch(pb, 'dressed', cx, 4.92, z1, cx, 4.92, z2, 1.28, 0.11, 0.16);
      addPointedArch(pb, 'dressedDark', cx, 4.86, z1, cx, 4.86, z2, 1.24, 0.07, 0.0);
    }
    // 남쪽 끝 벽까지 이어지는 반 아치 (z 7.6 → 10.2)
    addPointedArch(pb, 'dressed', cx, 4.92, CZ[0], cx, 5.4, 10.15, 0.9, 0.1, 0.14);
    // 북쪽 게이트 쪽 아치 (z -4.4 → -8.0)
    addPointedArch(pb, 'dressed', cx, 4.92, CZ[3], cx, 5.4, -8.0, 1.0, 0.1, 0.14);
  }
  // 가로(회랑 횡단) 아치 — 각 기둥쌍 위로 첨두 아치
  for (const cz of CZ) {
    addPointedArch(pb, 'dressed', -CX, 4.92, cz, CX, 4.92, cz, 1.66, 0.1, 0.16);
    // 벽 쪽 보조 리브 (회랑 ↔ 측랑 벽 수직 리브)
    addPointedArch(pb, 'dressedDark', -CX, 4.9, cz, -N.maxX + 0.1, AISLE_H - 0.05, cz, 0.72, 0.07, 0);
    addPointedArch(pb, 'dressedDark', CX, 4.9, cz, N.maxX - 0.1, AISLE_H - 0.05, cz, 0.72, 0.07, 0);
    // 종선 리브(천장 능선까지)
    addPointedArch(pb, 'dressedDark', -CX, 4.95, cz, 0, NAVE_H - 0.12, cz, 0.85, 0.06, 0);
    addPointedArch(pb, 'dressedDark', CX, 4.95, cz, 0, NAVE_H - 0.12, cz, 0.85, 0.06, 0);
  }
  // 회랑 능선 들보 + 남북 끝 리브
  addBeamBetween(pb, 'dressedDark', 0, NAVE_H - 0.18, -8.5, 0, NAVE_H - 0.18, 10.1, 0.26, 0.28);
  addPointedArch(pb, 'dressed', -CX, 4.92, 10.1, CX, 4.92, 10.1, 1.5, 0.1, 0.14);

  /* ── 외벽 부벽(필라스터) + 벽면 블라인드 아치 ── */
  for (const wx of [-N.maxX + 0.22, N.maxX - 0.22]) {
    for (const wz of [7.6, 3.6, -0.4, -4.4]) {
      const wb = wq(wx, wz);
      wb.add('dressedDark', bevelBoxGeo(0.44, AISLE_H, 0.72, 0.04, 1), m4(wx, AISLE_H / 2, wz));
      wb.add('dressed', bevelBoxGeo(0.56, 0.18, 0.86, 0.03, 1), m4(wx, AISLE_H - 0.09, wz));
      wb.add('dressed', bevelBoxGeo(0.6, 0.22, 0.9, 0.03, 1), m4(wx, 0.11, wz));
    }
  }
  // 아프스 벽 필라스터 8 + 블라인드 아치 + 묘지 문장 천
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 2 + 0.78 + i * (TAU - 1.56) / 7;
    const px = A.cx + Math.cos(a) * (A.r - 0.28), pz = A.cz + Math.sin(a) * (A.r - 0.28);
    roofBatch.add('dressedDark', bevelBoxGeo(0.46, APSE_WALL_H, 0.4, 0.04, 1), m4(px, APSE_WALL_H / 2, pz, 0, -a + Math.PI / 2, 0));
    roofBatch.add('dressed', bevelBoxGeo(0.6, 0.2, 0.5, 0.03, 1), m4(px, APSE_WALL_H - 0.1, pz, 0, -a + Math.PI / 2, 0));
    // 필라스터 사이 문장 천
    if (i < 7) {
      const a2 = a + (TAU - 1.56) / 14;
      const bx = A.cx + Math.cos(a2) * (A.r - 0.34), bz = A.cz + Math.sin(a2) * (A.r - 0.34);
      const g = new THREE_NS.PlaneGeometry(1.15, 2.7, 1, 4);
      // 천 끝자락 물결
      const pp = g.attributes.position;
      for (let k = 0; k < pp.count; k++) { const yy = pp.getY(k); pp.setZ(k, Math.sin((yy + 1.35) * 3.4) * 0.05); }
      g.computeVertexNormals();
      roofBatch.add('banner', g, m4(bx, 3.55, bz, 0, -a2 - Math.PI / 2 + Math.PI, 0.02));
    }
  }

  /* ── 철창 게이트(포트컬리스) — 반쯤 올라간 쇠창살 + 석재 문틀 ── */
  {
    const gz = CRYPT.gateZ;
    // 석재 문틀 기둥 2 + 첨두 아치
    for (const gx of [-3.2, 3.2]) {
      pb.add('dressedDark', bevelBoxGeo(0.62, 5.3, 0.66, 0.05, 2), m4(gx, 2.65, gz));
      pb.add('dressed', bevelBoxGeo(0.8, 0.26, 0.84, 0.04, 1), m4(gx, 0.13, gz));
      pb.add('dressed', bevelBoxGeo(0.78, 0.22, 0.82, 0.04, 1), m4(gx, 5.2, gz));
    }
    addPointedArch(pb, 'dressed', -3.2, 5.28, gz, 3.2, 5.28, gz, 1.24, 0.16, 0.3);
    // 창살 — 세로 17줄 (밑 끝 y 1.72 · 위는 아치까지) + 가로 3줄 + 뾰족 창끝
    for (let i = 0; i < 17; i++) {
      const bx = -2.88 + i * 0.36;
      const topY = 5.15 + (i > 2 && i < 14 ? 0.5 - Math.abs(i - 8) * 0.075 : 0);
      const h = topY - 1.72;
      pb.add('ironbar', bevelBoxGeo(0.085, h, 0.085, 0.02, 1), m4(bx, 1.72 + h / 2, gz));
      pb.add('ironDark', new THREE_NS.ConeGeometry(0.062, 0.22, 4), m4(bx, 1.63, gz, Math.PI, 0.78, 0));
    }
    for (const hy of [2.16, 3.18, 4.2]) pb.add('ironbar', bevelBoxGeo(5.9, 0.09, 0.1, 0.02, 1), m4(0, hy, gz));
    // 올라간 사슬 (게이트 상단 → 천장)
    for (const cx of [-2.6, 2.6]) {
      for (let k = 0; k < 6; k++) pb.add('ironDark', torusGeo(0.075, 0.026, 5, 9), m4(cx, 5.25 + k * 0.22, gz, 0, k % 2 ? Math.PI / 2 : 0, 0));
    }
  }

  /* ── 천장 격자 구멍(회랑로 떨어지는 푸른 달빛) + 아프스 오쿨루스 달빛 ── */
  {
    function addGrate(ctx, b, cx, y, cz, sx, sz, n, frameKey) {
      for (let i = 0; i <= n; i++) {
        const x = cx - sx / 2 + (i / n) * sx;
        b.add('ironbar', bevelBoxGeo(0.075, 0.075, sz + 0.2, 0.02, 1), m4(x, y, cz));
      }
      for (let i = 0; i <= n; i++) {
        const z = cz - sz / 2 + (i / n) * sz;
        b.add('ironbar', bevelBoxGeo(sx + 0.2, 0.07, 0.075, 0.02, 1), m4(cx, y - 0.02, z));
      }
      // 테두리 석재 틀
      b.add(frameKey, bevelBoxGeo(sx + 0.52, 0.22, 0.3, 0.04, 1), m4(cx, y, cz - sz / 2 - 0.12));
      b.add(frameKey, bevelBoxGeo(sx + 0.52, 0.22, 0.3, 0.04, 1), m4(cx, y, cz + sz / 2 + 0.12));
      b.add(frameKey, bevelBoxGeo(0.3, 0.22, sz + 0.52, 0.04, 1), m4(cx - sx / 2 - 0.12, y, cz));
      b.add(frameKey, bevelBoxGeo(0.3, 0.22, sz + 0.52, 0.04, 1), m4(cx + sx / 2 + 0.12, y, cz));
    }
    const gq = () => groups.roof;
    addGrate(ctx, roofBatch, 0, NAVE_H - 0.05, 2.0, 2.6, 2.6, 9, 'dressedDark');
    addGrate(ctx, roofBatch, A.cx, APSE_DOME - 0.05, A.cz, 2.2, 2.2, 8, 'dressedDark');
    // 밤하늘 원판 (격자 위 그라디언트 — 천장과 같은 사분면 그룹이라 컷어웨이 때 함께 사라진다)
    const mkSky = (x, y, z, r) => {
      const mat = new THREE_NS.MeshBasicMaterial({ map: ctx.T.night, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE_NS.AdditiveBlending, side: THREE_NS.DoubleSide, toneMapped: false });
      const m = new THREE_NS.Mesh(new THREE_NS.CircleGeometry(r, 24), mat);
      m.rotation.x = Math.PI / 2; m.position.set(x, y, z); m.name = 'NightSkyDisc'; m.renderOrder = 3;
      ctx.registry.mats.push(mat);
      gq().add(m);
    };
    mkSky(0, NAVE_H + 0.42, 2.0, 3.0);
    mkSky(A.cx, APSE_DOME + 0.35, A.cz, 2.7);
    // 푸른 달빛 빔 2줄기
    const beam1 = makeBeam(1.05, 2.55, NAVE_H - 0.1, 0xa9ceff, 0.44, 4.2);
    beam1.position.set(0, NAVE_H - 0.1, 2.0);
    gq().add(beam1); ctx.beams.push(beam1);
    const beam2 = makeBeam(0.95, 2.7, APSE_DOME - 0.35, 0xb4d6ff, 0.46, 5.6);
    beam2.position.set(A.cx, APSE_DOME - 0.12, A.cz);
    gq().add(beam2); ctx.beams.push(beam2);
    // 달빛 웅덩이 (가산 원판)
    const mkPool = (x, y, z, r, op) => {
      const m = new THREE_NS.Mesh(new THREE_NS.CircleGeometry(r, 26), new THREE_NS.MeshBasicMaterial({ map: ctx.T.glow, color: 0x8fc0ff, transparent: true, opacity: op, blending: THREE_NS.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1;
      ctx.registry.mats.push(m.material); groups.fx.add(m);
      ctx.updaters.push((dt, t) => { m.material.opacity = op * (0.82 + 0.18 * Math.sin(t * 0.8)); });
    };
    mkPool(0, 0.045, 1.9, 2.5, 0.26);
    mkPool(A.cx, 0.56, A.cz, 2.6, 0.3);
    // 달빛 스포트라이트 2개
    const moon1 = new THREE_NS.SpotLight(0xaacdfa, 130, 22, 0.7, 0.68, 1.55);
    moon1.position.set(0, NAVE_H + 0.4, 2.0); moon1.target.position.set(0, 0, 1.8);
    groups.fx.add(moon1); groups.fx.add(moon1.target);
    const moon2 = new THREE_NS.SpotLight(0xb6d7ff, 145, 22, 0.7, 0.66, 1.5);
    moon2.position.set(A.cx, APSE_DOME + 0.2, A.cz); moon2.target.position.set(A.cx, 0.5, A.cz);
    groups.fx.add(moon2); groups.fx.add(moon2.target);
    // 달빛 속 먼지
    groups.fx.add(makeParticles(ctx, 40, [2.4, 5.2, 2.4], 0.07, 0xb8d4ff, [0, 1.2, 2.0], { rise: 0.04, bob: 0.28, life: 6, opacity: 0.55, name: 'MoonDustNave' }));
    groups.fx.add(makeParticles(ctx, 36, [2.6, 5.6, 2.6], 0.07, 0xb8d4ff, [A.cx, 1.0, A.cz], { rise: 0.04, bob: 0.26, life: 6, opacity: 0.55, name: 'MoonDustApse' }));
  }

  /* ── 깨진 석관 10기 — 우회 동선 (충돌 기준표와 같은 좌표) ── */
  addSarcophagus(ctx, pb, -6.25, 5.7, 0.06, { broken: true });
  addSarcophagus(ctx, pb, -6.1, 0.9, -0.08, { open: true });
  addSarcophagus(ctx, pb, -6.3, -3.8, 0.04, {});
  addSarcophagus(ctx, pb, 6.2, 4.4, -0.05, { open: true });
  addSarcophagus(ctx, pb, 6.05, -0.6, 0.07, { broken: true });
  addSarcophagus(ctx, pb, 6.25, -4.8, 0.02, {});
  addSarcophagus(ctx, pb, -1.25, 5.5, 0.26, {});
  addSarcophagus(ctx, pb, 1.35, 2.5, -0.2, { broken: true });
  addSarcophagus(ctx, pb, -1.3, -1.0, 0.18, { open: true });
  addSarcophagus(ctx, pb, 1.45, -4.3, -0.22, {});

  /* ── 원형 제단 단 + 십자 제단 + 보스 고리 ── */
  {
    // 2단 원형 단 (지름 6.4 / 5.2 · 높이 0.25 / 0.50)
    pb.add('dressedDark', cylMGeo(3.2, 3.3, 0.25, 40), m4(A.cx, 0.125, A.cz));
    pb.add('dressed', cylMGeo(2.6, 2.68, 0.25, 36), m4(A.cx, 0.375, A.cz));
    pb.add('dressedPale', torusGeo(2.62, 0.035, 5, 48), m4(A.cx, 0.5, A.cz, Math.PI / 2, 0, 0));
    // 십자 제단 — 제단 탁자 + 뒤편 거대 석십자 + 봉랍 촛대
    const ay = heightCrypt(0, -13.3);
    pb.add('sarcophagusDark', bevelBoxGeo(2.5, 0.2, 1.1, 0.04, 2), m4(0, ay + 0.1, -13.3));
    pb.add('sarcophagus', bevelBoxGeo(2.2, 0.86, 0.92, 0.05, 2), m4(0, ay + 0.63, -13.3));
    pb.add('dressedPale', bevelBoxGeo(2.34, 0.14, 1.04, 0.04, 2), m4(0, ay + 1.13, -13.3));
    pb.add('dressed', bevelBoxGeo(1.2, 0.05, 0.5, 0.02, 1), m4(0, ay + 1.225, -13.3));
    addCandles(ctx, pb, -0.8, ay + 1.2, -13.25, 3, 0.12);
    addCandles(ctx, pb, 0.82, ay + 1.2, -13.25, 3, 0.12);
    // 거대 석십자 (십자 제단 뒤)
    pb.add('dressedPale', bevelBoxGeo(0.46, 3.1, 0.34, 0.05, 2), m4(0, ay + 1.9, -13.75, -0.04, 0, 0));
    pb.add('dressedPale', bevelBoxGeo(1.85, 0.42, 0.32, 0.05, 2), m4(0, ay + 2.75, -13.73, -0.04, 0, 0));
    pb.add('dressed', torusGeo(0.36, 0.06, 6, 22), m4(0, ay + 2.75, -13.7, 0, 0, 0));
    addCandles(ctx, pb, 0, ay + 0.52, -13.72, 5, 0.3);
    // 보스 고리
    const ringMat = ctx.extraMat('bossRing', { color: 0x2a0c08, emissive: 0xff4a26, emissiveIntensity: 1.0, roughness: 0.6, transparent: true, opacity: 0.72, side: THREE_NS.DoubleSide });
    const ringGeo = new THREE_NS.RingGeometry(1.62, 1.9, 44); ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE_NS.Mesh(ringGeo, ringMat);
    ring.position.set(0, heightCrypt(0, -11.4) + 0.06, -11.4); ring.name = 'BossMarkerRing';
    groups.fx.add(ring);
    ctx.updaters.push((dt, t) => { ringMat.emissiveIntensity = 0.8 + 0.35 * Math.sin(t * 1.9); ringMat.opacity = 0.58 + 0.18 * Math.sin(t * 1.9); });
    ctx.bossMarkers.push(ringMat);
  }

  /* ── 흔들리는 벽 횃불 — 기둥·외벽·게이트·전실 10개 ── */
  addTorch(ctx, pb, -3.28, 2.52, 7.6, Math.PI / 2, { light: true, intensity: 12, distance: 12 });
  addTorch(ctx, pb, 3.28, 2.52, 7.6, -Math.PI / 2, { light: false });
  addTorch(ctx, pb, -4.12, 2.52, -0.4, -Math.PI / 2, { light: false });
  addTorch(ctx, pb, 4.12, 2.52, -0.4, Math.PI / 2, { light: false });
  addTorch(ctx, pb, -3.28, 2.52, 3.6, Math.PI / 2, { light: false });
  addTorch(ctx, pb, 3.28, 2.52, 3.6, -Math.PI / 2, { light: false });
  addTorch(ctx, wq(-8.32, 2.2), -8.32, 2.55, 2.2, Math.PI / 2, { light: false });
  addTorch(ctx, wq(8.32, 2.2), 8.32, 2.55, 2.2, -Math.PI / 2, { light: false });
  addTorch(ctx, wq(-8.32, -2.8), -8.32, 2.55, -2.8, Math.PI / 2, { light: false });
  addTorch(ctx, wq(8.32, -2.8), 8.32, 2.55, -2.8, -Math.PI / 2, { light: false });
  addTorch(ctx, wq(-3.14, 11.8), -3.14, 2.5, 11.8, Math.PI / 2, { light: false });
  addTorch(ctx, wq(3.14, 11.8), 3.14, 2.5, 11.8, -Math.PI / 2, { light: false });
  addTorch(ctx, pb, -2.86, 2.7, -7.68, 0.5, { light: true, intensity: 11, distance: 11 });
  addTorch(ctx, pb, 2.86, 2.7, -7.68, -0.5, { light: false });
  // 아프스 벽 횃불 2 (제단 양옆, 푸른 달빛과 대비되는 호박빛)
  addTorch(ctx, roofBatch, -4.4, 2.6, -10.6, 1.15, { light: false });
  addTorch(ctx, roofBatch, 4.4, 2.6, -10.6, -1.15, { light: false });

  /* ── 회랑·측랑 벽면 문장 천 8폭 ── */
  for (const wz of [7.6, 3.6, -0.4, -4.4]) {
    for (const side of [-1, 1]) {
      if (side === 1 && wz === -4.4) continue;
      const bx = side * (N.maxX - 0.16), bz = wz + 2.0;
      const g = new THREE_NS.PlaneGeometry(1.25, 2.9, 1, 4);
      const pp = g.attributes.position;
      for (let k = 0; k < pp.count; k++) { const yy = pp.getY(k); pp.setZ(k, Math.sin((yy + 1.45) * 3.2) * 0.06); }
      g.computeVertexNormals();
      wq(bx, bz).add('banner', g, m4(bx, 3.0, bz, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0.015));
      // 걸이 쇠봉
      wq(bx, bz).add('ironDark', cylMGeo(0.03, 0.03, 1.5, 6), m4(bx - side * 0.04, 4.46, bz, 0, 0, Math.PI / 2));
    }
  }

  /* ── 전실(현관) — 마을로 통하는 옛 문(닫힌 나무 문) + 촛대 불 ── */
  {
    const wb = wq(0, V.maxZ);
    wb.add('dressedDark', bevelBoxGeo(2.2, 3.6, 0.34, 0.05, 2), m4(0, 1.8, V.maxZ - 0.16));
    wb.add('woodDark', bevelBoxGeo(1.7, 3.15, 0.16, 0.04, 2), m4(0, 1.6, V.maxZ - 0.32));
    for (const hy of [0.7, 1.7, 2.7]) wb.add('ironbar', bevelBoxGeo(1.76, 0.1, 0.2, 0.02, 1), m4(0, hy, V.maxZ - 0.34));
    wb.add('ironDark', torusGeo(0.11, 0.03, 6, 12), m4(0.34, 1.55, V.maxZ - 0.44, 0, 0, 0));
    addPointedArch(wb, 'dressed', -1.1, 3.5, V.maxZ - 0.25, 1.1, 3.5, V.maxZ - 0.25, 1.02, 0.11, 0.08);
    addCandles(ctx, pb, -2.4, 0, 12.6, 4, 0.24);
    addCandles(ctx, pb, 2.4, 0, 12.6, 4, 0.24);
  }

  /* ── 제단 홀 촛대·바닥 뼈·무너진 돌조각 ── */
  addCandles(ctx, pb, -2.1, heightCrypt(-2.1, -10.2), -10.2, 5, 0.28);
  addCandles(ctx, pb, 2.1, heightCrypt(2.1, -10.2), -10.2, 5, 0.28);
  addCandles(ctx, pb, -3.6, 0, -8.9, 4, 0.24);
  addCandles(ctx, pb, 3.6, 0, -8.9, 4, 0.24);
  addSkull(pb, 3.1, 0, 0.6, 0.9, 1.2);
  addSkull(pb, -2.8, 0, -5.9, 0.95, 3.9);
  addLongBone(pb, 2.2, 0, -2.2, 0.55, 0.8, 0.05);
  addLongBone(pb, -3.1, 0, 6.9, 0.5, 2.1, 0.0);
  addSkull(pb, 0.9, heightCrypt(0.9, -9.4), -9.4, 0.85, 2.4);
  for (let i = 0; i < 28; i++) {
    const a = rng() * TAU, d = 1.6 + rng() * 3.4;
    const x = 9.33 * Math.cos(a) * 0.86, z = 0.4 + Math.sin(a) * 7.6;
    if (!insideShapes(COLLISION.forgotten_crypt.shapes, x, z, 0.35)) continue;
    const s = 0.1 + rng() * 0.16;
    pb.add(rng() < 0.5 ? 'dressedDark' : 'blockDark', icoGeo(s, 0), m4(x, heightCrypt(x, z) + s * 0.4, z, rng() * 3, rng() * 6, rng() * 3, 1.2, 0.6, 1));
  }
  // 벽 뿌리 이끼(축축한 벽)
  for (let i = 0; i < 14; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const x = side * (N.maxX - 0.03), z = -7.5 + rng() * 17;
    const g = new THREE_NS.PlaneGeometry(1.4, 1.1, 1, 1);
    wq(x, z).add('blockDamp', g, m4(x - side * 0.02, 0.5 + rng() * 0.8, z, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0));
  }

  /* ── 마을 복귀 포탈 ── */
  addReturnPortal(ctx, PORTAL.forgotten_crypt.x, PORTAL.forgotten_crypt.y, PORTAL.forgotten_crypt.z, PORTAL.forgotten_crypt.yaw);

  /* ── 지붕(천장·볼트·격자·밤하늘·달빛 빔) 병합 → groups.roof (밖에서 볼 땐 통째로 숨김) ── */
  roof.flush(groups.roof, M, 'cryptRoof');
  roofBatch.flush(groups.roof, 'cryptRoofProps');

  /* ── 조명 — 묘지 한기 반구광 + 푸른 달빛 ── */
  groups.fx.add(new THREE_NS.HemisphereLight(0xb0c2da, 0x34383f, 1.25));
  const cfill = new THREE_NS.DirectionalLight(0xc2cde0, 0.5); cfill.position.set(8, 14, 18); groups.fx.add(cfill);
  const naveGlow = new THREE_NS.PointLight(0xffe2bc, 34, 24, 1.7); naveGlow.position.set(0, 5.0, 1.8); groups.fx.add(naveGlow);
  const apseGlow = new THREE_NS.PointLight(0xbcd6ff, 44, 20, 1.7); apseGlow.position.set(A.cx, 4.2, A.cz + 0.5); groups.fx.add(apseGlow);
}

/* ═══════════════════════════════════════════════════════════════════════════
   던전별 상호작용 지점
   ═══════════════════════════════════════════════════════════════════════════ */
export const INTERACTABLES = Object.freeze({
  wolf_den: Object.freeze([
    Object.freeze({ id: 'returnPortal', type: 'portal', action: 'return_to_town', label: '마을 복귀 포탈', prompt: PORTAL.wolf_den.prompt, x: PORTAL.wolf_den.x, y: PORTAL.wolf_den.y, z: PORTAL.wolf_den.z, r: 1.6 }),
    Object.freeze({ id: 'boss', type: 'boss', action: 'boss_arena', label: DUNGEON_META.wolf_den.boss.name, prompt: '보스 「잿빛 송곳니」 영역 — 격파 시 「마을 복귀 포탈」 개방', x: SPAWNS.wolf_den.boss.x, y: SPAWNS.wolf_den.boss.y, z: SPAWNS.wolf_den.boss.z, r: 2.4 }),
    Object.freeze({ id: 'skylightShelf', type: 'scenic', action: 'inspect', label: '햇살 드는 바위 턱', prompt: '천장 채광 구멍 아래 이끼 낀 바위 턱 — 뼈와 뿌리 아치', x: 1.9, y: SPAWNS.wolf_den.shelfTop.y, z: -1.0, r: 2.2 }),
    Object.freeze({ id: 'undergroundStream', type: 'scenic', action: 'inspect', label: '지하 개울', prompt: '동굴 동쪽 벽을 따라 흐르는 차가운 개울', x: 4.9, y: SPAWNS.wolf_den.streamMid.y, z: 1.4, r: 1.8 })
  ]),
  ore_vein: Object.freeze([
    Object.freeze({ id: 'returnPortal', type: 'portal', action: 'return_to_town', label: '마을 복귀 포탈', prompt: PORTAL.ore_vein.prompt, x: PORTAL.ore_vein.x, y: PORTAL.ore_vein.y, z: PORTAL.ore_vein.z, r: 1.6 }),
    Object.freeze({ id: 'boss', type: 'boss', action: 'boss_arena', label: DUNGEON_META.ore_vein.boss.name, prompt: '보스 「녹슨 곡괭이 거인」 영역 — 격파 시 「마을 복귀 포탈」 개방', x: SPAWNS.ore_vein.boss.x, y: SPAWNS.ore_vein.boss.y, z: SPAWNS.ore_vein.boss.z, r: 2.4 }),
    Object.freeze({ id: 'crystalVein', type: 'harvest', action: 'mine', label: '푸른 마석 광맥', prompt: '북쪽 막장 푸른 마석 광맥 — 마석·철광석 채집', x: SPAWNS.ore_vein.crystalWall.x, y: SPAWNS.ore_vein.crystalWall.y, z: SPAWNS.ore_vein.crystalWall.z, r: 2.0 }),
    Object.freeze({ id: 'minecart', type: 'minecart', action: 'inspect', label: '광차', prompt: '곡선 레일 위 광석을 실은 광차', x: 5.1, y: 0, z: -2.7, r: 1.5 })
  ]),
  forgotten_crypt: Object.freeze([
    Object.freeze({ id: 'returnPortal', type: 'portal', action: 'return_to_town', label: '마을 복귀 포탈', prompt: PORTAL.forgotten_crypt.prompt, x: PORTAL.forgotten_crypt.x, y: PORTAL.forgotten_crypt.y, z: PORTAL.forgotten_crypt.z, r: 1.6 }),
    Object.freeze({ id: 'boss', type: 'boss', action: 'boss_arena', label: DUNGEON_META.forgotten_crypt.boss.name, prompt: '보스 「묘지의 수호기사」 영역 — 십자 제단 앞 원형 단', x: SPAWNS.forgotten_crypt.boss.x, y: SPAWNS.forgotten_crypt.boss.y, z: SPAWNS.forgotten_crypt.boss.z, r: 2.4 }),
    Object.freeze({ id: 'altar', type: 'altar', action: 'inspect', label: '십자 제단', prompt: '달빛이 떨어지는 십자 제단 — 전설 장비·성채 도면', x: SPAWNS.forgotten_crypt.altar.x, y: SPAWNS.forgotten_crypt.altar.y, z: SPAWNS.forgotten_crypt.altar.z, r: 1.9 }),
    Object.freeze({ id: 'portcullis', type: 'gate', action: 'inspect', label: '철창 게이트', prompt: '반쯤 올라간 철창 게이트(포트컬리스) — 제단 홀로 통하는 아치', x: 0, y: 0, z: CRYPT.gateZ, r: 2.4 })
  ])
});

/* ═══════════════════════════════════════════════════════════════════════════
   createDungeonScene(dungeonId, opts) — 메인 API
     opts: { seed, quality:'high'|'low', shadows, reducedMotion, onBossDefeat?, onPortal?, onReturn? }
   ═══════════════════════════════════════════════════════════════════════════ */
export function createDungeonScene(a, b, c) {
  let THREE = THREE_NS, dungeonId, opts = {};
  if (a && typeof a === 'object' && a.Scene && a.Mesh && a.Vector3) { THREE = a; dungeonId = b; opts = c || {}; }
  else { dungeonId = a; opts = b || {}; }
  if (!DUNGEON_IDS.includes(dungeonId)) throw new Error('unknown dungeonId: ' + String(dungeonId) + ' — use one of ' + DUNGEON_IDS.join(', '));

  const seed = (opts.seed === undefined ? DEFAULT_SEED : opts.seed) >>> 0;
  const quality = opts.quality === 'low' ? 'low' : 'high';
  const reducedMotion = opts.reducedMotion === true;
  const meta = DUNGEON_META[dungeonId];
  const portalInfo = PORTAL[dungeonId];
  const spawns = SPAWNS[dungeonId];

  const registry = { tex: [], mats: [], geos: [] };
  const factory = createPBRFactory(registry.tex);
  const T = buildTextures(factory, dungeonId);
  const M = buildMaterials(T, registry.mats, dungeonId);

  const group = new THREE.Group();
  group.name = 'DarkEngineDungeon:' + dungeonId;
  const gw = [0, 1, 2, 3].map(i => { const g = new THREE.Group(); g.name = 'WallQ' + i; return g; });
  const gFloor = new THREE.Group(); gFloor.name = 'Floor';
  const gRoof = new THREE.Group(); gRoof.name = 'Roof';
  const gProps = new THREE.Group(); gProps.name = 'Props';
  const gFx = new THREE.Group(); gFx.name = 'Fx';
  for (const g of [...gw, gFloor, gRoof, gProps, gFx]) group.add(g);

  const ctx = {
    THREE, opts, quality, reducedMotion, seed,
    rng: mulberry32((seed ^ hashSeed('dungeon:' + dungeonId)) >>> 0),
    registry, T, M, group,
    groups: { w: gw, floor: gFloor, roof: gRoof, props: gProps, fx: gFx },
    surfs: [createSurf(), createSurf(), createSurf(), createSurf()],
    batches: { props: createBatch(M), w: gw.map(() => createBatch(M)) },
    flameMats: [], beams: [], flickers: [], updaters: [], bossMarkers: [],
    portal: null,
    extraMat(key, p) {
      const m = new THREE_NS.MeshStandardMaterial(p);
      m.name = key;
      registry.mats.push(m);
      M[key] = m;
      return m;
    }
  };

  /* ── 씬 조립 ── */
  if (dungeonId === 'wolf_den') buildWolfDen(ctx);
  else if (dungeonId === 'ore_vein') buildOreVein(ctx);
  else buildForgottenCrypt(ctx);

  /* ── 정적 병합 플러시: 사분면 벽 셸/벽부착 소품 → gw[i], 일반 소품 → gProps ── */
  ctx.surfs.forEach((sf, i) => sf.flush(gw[i], M, 'shellQ' + i));
  ctx.batches.w.forEach((bt, i) => bt.flush(gw[i], 'wallPropQ' + i));
  ctx.batches.props.flush(gProps, 'props');

  /* ── 상태 ── */
  const st = { time: 0, frames: 0, disposed: false, bossDefeated: false, portalActive: false, returnCount: 0, lastReturn: null };

  function update(dtRaw, tRaw) {
    if (st.disposed) return;
    const dt = clamp(Number(dtRaw) || 0, 0, 0.05);
    st.time += dt;
    const t = Number.isFinite(tRaw) ? tRaw : st.time;
    for (let i = 0; i < ctx.flameMats.length; i++) {
      const m = ctx.flameMats[i];
      m.uniforms.uTime.value = t;
      m.uniforms.uPulse.value = 1 + Math.sin(t * 5.1 + i * 1.3) * 0.06 + Math.sin(t * 11.3 + i * 0.7) * 0.03;
    }
    for (let i = 0; i < ctx.beams.length; i++) ctx.beams[i].material.uniforms.uTime.value = t;
    for (let i = 0; i < ctx.flickers.length; i++) {
      const f = ctx.flickers[i];
      f.light.intensity = f.base * (1 + 0.12 * Math.sin(t * 8.1 + f.seed) + 0.07 * Math.sin(t * 13.7 + f.seed * 1.7) + 0.05 * Math.sin(t * 4.3 + f.seed * 0.6));
    }
    if (M.ember) M.ember.emissiveIntensity = 2.0 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3.1) + 0.25 * Math.sin(t * 7.7));
    if (M.crystalBlue) M.crystalBlue.emissiveIntensity = 1.35 + 0.32 * Math.sin(t * 1.7) + 0.12 * Math.sin(t * 4.1);
    if (M.crystalPale) M.crystalPale.emissiveIntensity = 1.1 + 0.26 * Math.sin(t * 1.9 + 0.8);
    if (M.glassWarm) M.glassWarm.emissiveIntensity = 1.65 + 0.2 * Math.sin(t * 5.3) + 0.1 * Math.sin(t * 11.7);
    if (!reducedMotion) for (let i = 0; i < ctx.updaters.length; i++) ctx.updaters[i](dt, t);
    st.frames++;
  }

  /** 카메라가 던전 바깥이면 가까운 쪽(카메라 방향) 사분면 벽·천장을 숨겨 내부를 드러낸다(디오라마 컷어웨이). 안이면 전부 표시. */
  function cullForCamera(cam) {
    if (!cam) return;
    const p = (cam.isVector3 || (typeof cam.x === 'number' && typeof cam.z === 'number')) ? cam : cam.position;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const py = Number.isFinite(p.y) ? p.y : 1.5;
    const shapes = COLLISION[dungeonId].shapes;
    const inside = insideShapes(shapes, p.x, p.z, -0.65) && py < 7.5;
    if (inside) {
      for (let i = 0; i < 4; i++) gw[i].visible = true;
      gRoof.visible = true;
      return;
    }
    gRoof.visible = py < 4.8;
    let dx = p.x, dz = p.z - (dungeonId === 'forgotten_crypt' ? 0 : 0.5);
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 0 북(-Z) · 1 동(+X) · 2 남(+Z) · 3 서(-X)
    for (let i = 0; i < 4; i++) {
      const d = dirs[i][0] * dx + dirs[i][1] * dz;
      gw[i].visible = !(d > 0.32);
    }
  }

  function emit(name, payload) {
    const cb = opts[name];
    if (typeof cb !== 'function') return undefined;
    try { return cb(payload); } catch (e) { payload.callbackError = String((e && e.message) || e); return undefined; }
  }

  /** 보스 격파 → 푸른 귀환 포탈 개방(requiresBossDefeat) */
  function defeatBoss() {
    if (st.disposed) return null;
    if (st.bossDefeated) return Object.assign({ ok: true, already: true, defeated: true, boss: Object.assign({}, meta.boss), reward: Object.assign({}, meta.clearReward) }, getState());
    st.bossDefeated = true;
    st.portalActive = true;
    if (ctx.portal) ctx.portal.setActive(true);
    const res = {
      ok: true, dungeonId, boss: Object.assign({}, meta.boss), defeated: true,
      reward: Object.assign({}, meta.clearReward),
      portal: Object.assign({}, portalInfo, { active: true, armed: false })
    };
    const cb = emit('onBossDefeat', res);
    if (cb !== undefined) res.callbackResult = cb;
    return res;
  }

  /** 포탈 직접 개방 — 보스 격파 전에는 열지 않는다(규칙) */
  function activatePortal() {
    if (st.disposed) return { ok: false, reason: 'disposed' };
    if (!st.bossDefeated) return { ok: false, reason: 'boss_not_defeated' };
    st.portalActive = true;
    if (ctx.portal) ctx.portal.setActive(true);
    return { ok: true, portal: Object.assign({}, portalInfo, { active: true }) };
  }

  /** 포탈 진입 → 마을 복귀 (to:'village' · color:'blue' · phase RETURN_TO_TOWN · town_portal_return 규격) */
  function returnToTown(payload) {
    if (st.disposed) return { ok: false, reason: 'disposed' };
    if (!st.portalActive) return { ok: false, reason: st.bossDefeated ? 'portal_closed' : 'boss_not_defeated' };
    st.returnCount += 1;
    const res = {
      ok: true, portalId: portalInfo.id, dungeonId, via: 'portal', phase: 'RETURN_TO_TOWN',
      to: portalInfo.to, zone: portalInfo.zone, color: 'blue', entryRadius: portalInfo.entryRadius,
      returnCount: st.returnCount,
      at: { x: portalInfo.x, y: portalInfo.y, z: portalInfo.z },
      bossDefeated: st.bossDefeated
    };
    if (payload && typeof payload === 'object' && payload.via) res.via = payload.via;
    st.lastReturn = res;
    const cb = emit('onReturn', res);
    if (cb !== undefined) res.callbackResult = cb;
    return res;
  }

  function interact(id, payload) {
    if (st.disposed) return null;
    const it = INTERACTABLES[dungeonId].find(o => o.id === id);
    if (!it) return null;
    if (it.action === 'return_to_town') return returnToTown(payload);
    if (it.action === 'boss_arena') return defeatBoss();
    return { ok: true, id: it.id, type: it.type, label: it.label, action: it.action };
  }

  function getState() {
    return {
      dungeonId, bossDefeated: st.bossDefeated, portalActive: st.portalActive,
      returnCount: st.returnCount, lastReturn: st.lastReturn,
      time: st.time, frames: st.frames
    };
  }

  function getStats() {
    let meshes = 0, triangles = 0, sprites = 0, points = 0, lights = 0;
    group.traverse(o => {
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
      meshes, sprites, points, lights,
      triangles: Math.round(triangles),
      materials: registry.mats.length,
      textures: registry.tex.length,
      drawCallsApprox: meshes + sprites + points
    };
  }

  function dispose() {
    if (st.disposed) return;
    st.disposed = true;
    if (group.parent) group.parent.remove(group);
    group.traverse(o => { if (o.geometry) { try { o.geometry.dispose(); } catch (e) {} } });
    for (const g of registry.geos) { try { g.dispose(); } catch (e) {} }
    for (const m of registry.mats) { try { m.dispose(); } catch (e) {} }
    for (const t of registry.tex) { try { t.dispose(); } catch (e) {} }
    ctx.flameMats.length = 0; ctx.beams.length = 0; ctx.flickers.length = 0; ctx.updaters.length = 0; ctx.bossMarkers.length = 0;
    ctx.portal = null;
  }

  // 초기 상태 반영
  update(0);

  const portalZone = Object.freeze({
    id: portalInfo.id, x: portalInfo.x, y: portalInfo.y, z: portalInfo.z,
    radius: portalInfo.entryRadius, color: portalInfo.color, to: portalInfo.to, zone: portalInfo.zone,
    requiresBossDefeat: portalInfo.requiresBossDefeat, phaseOnEnter: portalInfo.phaseOnEnter
  });

  return {
    moduleId: MODULE_ID, version: MODULE_VERSION,
    dungeonId, meta,
    group,
    presets: CAMERA_PRESETS[dungeonId],
    presetIds: PRESET_IDS[dungeonId],
    spawnPoint: spawns.spawn,
    bossAnchor: spawns.boss,
    spawns,
    portal: portalInfo,
    portalZone,
    interactables: INTERACTABLES[dungeonId],
    collision: COLLISION[dungeonId],
    shapes: COLLISION[dungeonId].shapes,
    circles: COLLISION[dungeonId].circles,
    bounds: COLLISION[dungeonId].bounds,
    getHeight: (x, z) => getHeight(x, z, dungeonId),
    getStats,
    update,
    cullForCamera,
    defeatBoss,
    activatePortal,
    returnToTown,
    interact,
    getState,
    dispose
  };
}

export default createDungeonScene;
