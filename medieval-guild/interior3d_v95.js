// interior3d_v95.js — 《다크 솔트: 꺼져가는 등불의 순례》 v95 「소형 3D 실내 모듈 (여관 · 대장간 · 잡화점)」 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 피드백: "여관안에도 캐릭이 돌아다니게" · "저건 2d게임 느낌이지" · "실내구조물도 만들어야지"
//   → 마을 문(inn_door / smithy_door / supply_door) 안쪽에 들어갈 때 2D 배경 오버레이 대신,
//     캐릭터가 직접 걸어 다니는 소형 절차 3D 실내(여관 「잿빛 멧돼지」 · 대장간 「브란의 화덕」 · 잡화점 「만물상」)를 만든다.
//
// · 독립 신규 모듈 — town_v45.js · dungeon3d.js · viewer-*.html · village_interiors_v95.js 를 수정하지 않는다.
//   사용법:
//     import { createInterior3D } from './interior3d_v95.js';
//     const interior = createInterior3D({ container, onExit(roomId, info) { ... } });
//     interior.enterRoom('inn' | 'forge' | 'shop');   // 별칭: smithy→forge, supply→shop
//     interior.update(dt);                            // 브라우저는 자체 rAF 루프(manualLoop:false), Node 헤드리스는 수동 호출
//     interior.exit('button');                        // 프로그램 이탈(+onExit)
//     interior.dispose();                             // 렌더러·리스너·지오메트리/재질/텍스처 전부 해제
//
// · 컨테이너가 없거나 Node(헤드리스)면 WebGL 렌더러·입력 리스너 없이 씬 그래프와 시뮬레이션
//   (충돌 클램프 · 출입구 판정 · NPC 순찰 · 카메라 추적 · 자원 수명주기)만 동작한다 → qa/test_interior3d_v95.js 로 전부 검증.
//
// · 좌표계: 1유닛 = 1m, 바닥 y=0, +Z 가 남쪽(정면 출입구 쪽). 카메라는 남쪽 위에서 내려다보는 3/4 돌하우스 뷰로
//   벽 높이(3.4~3.6m)보다 항상 높은 위치(y=8.2+)에 있어 벽 뒤로 끼지 않는다. 남쪽 벽은 낮은 절단면(0.55m).
// · 난수는 전부 시드 PRNG(mulberry32)만 사용한다(Math.random 금지). 텍스처는 DataTexture 절차 생성(Node 에서도 동작),
//   글씨 간판(스프라이트)만 DOM canvas 사용(헤드리스에서는 생략).
// · 자원 수명주기: 방을 만들 때 생성한 모든 Geometry/Material/Texture 를 live 집합에 등록 →
//   방 전환·exit·dispose 시 전부 dispose 하고 live 에서 제거한다(전환 30회 뒤에도 live 수 일정 = 누수 0).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from './vendor/three/three.module.min.js';

export const MODULE_ID = 'interior3d_v95';
export const MODULE_VERSION = '95.2.0';

export const ROOM_IDS = Object.freeze(['inn', 'forge', 'shop']);
export const ROOM_ALIASES = Object.freeze({
  inn: 'inn', tavern: 'inn',
  forge: 'forge', smithy: 'forge',
  shop: 'shop', supply: 'shop', store: 'shop'
});

export const PLAYER_RADIUS = 0.30;
export const PLAYER_SPEED = 3.4;
export const MAX_DT = 0.05;
export const WALL_PAD = 0.02;
export const DEFAULT_SEED = 0x0dd5a17;

/* 카메라 — 3/4 돌하우스 뷰(항상 벽 위 · 소형 실내 전체가 프레임에 들어오는 거리) */
export const CAMERA = Object.freeze({ height: 9.5, dist: 11.0, lookY: 0.9, fov: 40, fovWide: 46 });

/* GLB 소품(선택) — ?v=94 성곽·소품 PR 이 병합되면 medieval-guild/assets/models/props/ 에 생긴다.
   없으면 절차 폴백(모루·무기 거치대)이 같은 자리·같은 충돌체로 그대로 보인다. */
export const PROP_PATHS = Object.freeze({
  anvil: 'assets/models/props/prop-anvil-sf3d.glb',
  weaponRack: 'assets/models/props/prop-weapon-rack-sf3d.glb'
});

/* ═══════════════════════════════════════════════════════════════════════════
   실내 3곳 데이터 — 단일 기준표(충돌체·출입구·스폰·NPC). 빌더와 테스트가 같은 숫자를 읽는다.
   ═══════════════════════════════════════════════════════════════════════════ */
const INN = Object.freeze({
  id: 'inn', no: '03', icon: '🏠',
  name: '여관 「잿빛 멧돼지」', en: 'THE ASHEN BOAR INN',
  tagline: '벽난로의 온기가 손끝까지 번지는 밤',
  bounds: Object.freeze({ minX: -8, maxX: 8, minZ: -6, maxZ: 6 }),
  wallHeight: 3.4,
  style: Object.freeze({ wall: 'stone', floor: 'wood', wainscot: true }),
  spawn: Object.freeze({ x: 0, z: 3.3, facing: Math.PI }),
  doorway: Object.freeze({ minX: -0.9, maxX: 0.9, minZ: 4.75, maxZ: 6.0, label: '나가기' }),
  colliders: Object.freeze([
    Object.freeze({ id: 'hearth', label: '벽난로', minX: -6.85, maxX: -3.95, minZ: -6.0, maxZ: -4.7, h: 1.7 }),
    Object.freeze({ id: 'bar', label: '술대', minX: -0.1, maxX: 4.9, minZ: -5.25, maxZ: -3.65, h: 1.2 }),
    Object.freeze({ id: 'stairs', label: '계단', minX: 5.3, maxX: 8.0, minZ: -6.0, maxZ: -4.1, h: 1.6 }),
    Object.freeze({ id: 'table1', label: '나무 테이블 1', minX: -5.85, maxX: -3.55, minZ: -1.02, maxZ: 1.42, h: 0.85 }),
    Object.freeze({ id: 'table2', label: '나무 테이블 2', minX: 0.55, maxX: 2.85, minZ: -0.65, maxZ: 1.65, h: 0.85 }),
    Object.freeze({ id: 'table3', label: '나무 테이블 3', minX: 4.2, maxX: 6.0, minZ: 1.6, maxZ: 3.6, h: 0.85 }),
    Object.freeze({ id: 'barrels', label: '오크통', minX: -7.95, maxX: -6.95, minZ: -3.1, maxZ: -1.15, h: 1.05 })
  ]),
  npcs: Object.freeze([
    Object.freeze({ id: 'innkeeper', name: '여관 주인 · 그렛', role: 'innkeeper', kind: 'innkeeper', x: 2.4, z: -5.62, facing: 0, motion: 'stationary', anim: 'wipe' }),
    Object.freeze({ id: 'companion', name: '용병 동료 · 로웬', role: 'companion', kind: 'companion', x: -1.6, z: 2.8, facing: Math.PI, motion: 'patrol', anim: 'idle', speed: 1.15, waits: Object.freeze([1.3, 2.6]), waypoints: Object.freeze([[ -1.6, 2.8 ], [ -1.6, -2.4 ], [ 3.65, -2.4 ], [ 3.65, 3.2 ]]) }),
    Object.freeze({ id: 'dog', name: '여관 개 「잿빛」', role: 'dog', kind: 'dog', x: -2.6, z: -3.2, facing: 0, motion: 'patrol', anim: 'dog', speed: 1.7, waits: Object.freeze([0.5, 1.5]), waypoints: Object.freeze([[ -2.6, -3.2 ], [ -0.9, -2.9 ], [ -1.6, -4.0 ], [ -3.6, -3.8 ]]) })
  ])
});

const FORGE = Object.freeze({
  id: 'forge', no: '02', icon: '🔨',
  name: '대장간 「브란의 화덕」', en: "BRAN'S FORGE",
  tagline: '쇠가 달궈지고 모루가 울리는 곳',
  bounds: Object.freeze({ minX: -7, maxX: 7, minZ: -5.5, maxZ: 5.5 }),
  wallHeight: 3.6,
  style: Object.freeze({ wall: 'soot', floor: 'slate', wainscot: false }),
  spawn: Object.freeze({ x: 0, z: 2.8, facing: Math.PI }),
  doorway: Object.freeze({ minX: -0.9, maxX: 0.9, minZ: 4.3, maxZ: 5.5, label: '나가기' }),
  colliders: Object.freeze([
    Object.freeze({ id: 'furnace', label: '화덕', minX: -5.9, maxX: -3.1, minZ: -5.5, maxZ: -4.15, h: 3.6 }),
    Object.freeze({ id: 'bellows', label: '풀무', minX: -3.05, maxX: -2.05, minZ: -5.5, maxZ: -4.55, h: 1.0 }),
    Object.freeze({ id: 'anvil', label: '모루', minX: -2.0, maxX: -1.0, minZ: -2.7, maxZ: -1.7, h: 0.95 }),
    Object.freeze({ id: 'quenchBarrel', label: '담금통', minX: -3.75, maxX: -2.85, minZ: -1.95, maxZ: -1.05, h: 0.9 }),
    Object.freeze({ id: 'weaponRack', label: '무기 거치대', minX: 3.5, maxX: 6.3, minZ: -5.5, maxZ: -4.35, h: 1.9 }),
    Object.freeze({ id: 'workTable', label: '작업대', minX: 0.0, maxX: 2.6, minZ: -3.8, maxZ: -2.8, h: 1.0 }),
    Object.freeze({ id: 'coalPile', label: '숯더미', minX: 2.5, maxX: 3.4, minZ: -5.5, maxZ: -4.7, h: 0.6 }),
    Object.freeze({ id: 'whetstone', label: '숫돌대', minX: -6.1, maxX: -5.3, minZ: 0.3, maxZ: 1.1, h: 1.0 }),
    Object.freeze({ id: 'trough', label: '물통', minX: 4.3, maxX: 6.1, minZ: 1.4, maxZ: 2.2, h: 0.7 }),
    Object.freeze({ id: 'crates', label: '상자 더미', minX: -6.6, maxX: -5.2, minZ: 3.5, maxZ: 4.9, h: 1.2 }),
    Object.freeze({ id: 'barrels', label: '오크통', minX: 5.2, maxX: 6.6, minZ: 3.6, maxZ: 5.0, h: 1.0 })
  ]),
  npcs: Object.freeze([
    Object.freeze({ id: 'blacksmith', name: '대장장이 · 브란', role: 'blacksmith', kind: 'blacksmith', x: -0.85, z: -3.05, facing: -0.588, motion: 'stationary', anim: 'hammer' }),
    Object.freeze({ id: 'apprentice', name: '견습생 · 픽', role: 'apprentice', kind: 'apprentice', x: 2.2, z: -2.25, facing: Math.PI, motion: 'stationary', anim: 'tinker' })
  ])
});

const SHOP = Object.freeze({
  id: 'shop', no: '04', icon: '🏪',
  name: '잡화점 「만물상」', en: 'THE GENERAL STORE',
  tagline: '온갖 약병과 지도가 먼지 냄새와 함께 쌓인 곳',
  bounds: Object.freeze({ minX: -7, maxX: 7, minZ: -5.5, maxZ: 5.5 }),
  wallHeight: 3.4,
  style: Object.freeze({ wall: 'plaster', floor: 'woodLight', wainscot: true }),
  spawn: Object.freeze({ x: 0, z: 2.8, facing: Math.PI }),
  doorway: Object.freeze({ minX: -0.9, maxX: 0.9, minZ: 4.3, maxZ: 5.5, label: '나가기' }),
  colliders: Object.freeze([
    Object.freeze({ id: 'backShelf', label: '약병 선반', minX: -5.6, maxX: 3.2, minZ: -5.5, maxZ: -4.75, h: 2.6 }),
    Object.freeze({ id: 'counter', label: '상점 카운터', minX: -2.4, maxX: 2.6, minZ: -1.9, maxZ: -0.9, h: 1.05 }),
    Object.freeze({ id: 'westShelf', label: '서쪽 선반', minX: -7.0, maxX: -6.2, minZ: -3.4, maxZ: 2.2, h: 2.4 }),
    Object.freeze({ id: 'cratesEast', label: '상자 더미', minX: 5.4, maxX: 6.7, minZ: -0.9, maxZ: 0.9, h: 1.3 }),
    Object.freeze({ id: 'displayTable', label: '진열대', minX: 2.9, maxX: 4.7, minZ: 1.4, maxZ: 2.6, h: 0.95 }),
    Object.freeze({ id: 'mapBarrel', label: '지도 통', minX: -5.0, maxX: -4.0, minZ: 2.3, maxZ: 3.3, h: 1.1 }),
    Object.freeze({ id: 'crateSW', label: '상자', minX: -6.6, maxX: -5.0, minZ: 3.9, maxZ: 5.1, h: 1.2 }),
    Object.freeze({ id: 'chest', label: '궤짝', minX: 3.4, maxX: 4.6, minZ: -5.5, maxZ: -4.6, h: 1.0 })
  ]),
  npcs: Object.freeze([
    Object.freeze({ id: 'merchant', name: '만물상 상인 · 모리', role: 'merchant', kind: 'merchant', x: 0.15, z: -2.45, facing: 0, motion: 'stationary', anim: 'greet' })
  ])
});

export const ROOMS = Object.freeze({ inn: INN, forge: FORGE, shop: SHOP });

export function resolveRoomId(id) {
  if (typeof id !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(ROOM_ALIASES, id) ? ROOM_ALIASES[id] : null;
}

/* ═══════════════════════════════════════════════════════════════════════════
   순수 함수 — 이동·충돌 클램프(테스트에서 직접 단위 검증)
   ═══════════════════════════════════════════════════════════════════════════ */
export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/** 축 분리 AABB 한 스텝(서브스텝 1회분) */
function stepAxisMove(bounds, colliders, x, z, nx, nz, r) {
  const pad = WALL_PAD;
  const minX = bounds.minX + r + pad, maxX = bounds.maxX - r - pad;
  const minZ = bounds.minZ + r + pad, maxZ = bounds.maxZ - r - pad;
  nx = clamp(nx, minX, maxX); nz = clamp(nz, minZ, maxZ);
  // X 축 먼저
  let tx = nx;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (z > c.minZ - r && z < c.maxZ + r && tx > c.minX - r && tx < c.maxX + r) {
      if (x <= c.minX - r) tx = Math.min(tx, c.minX - r);
      else if (x >= c.maxX + r) tx = Math.max(tx, c.maxX + r);
      else tx = x;
    }
  }
  // Z 축(슬라이드된 tx 기준)
  let fz = nz;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (tx > c.minX - r && tx < c.maxX + r && fz > c.minZ - r && fz < c.maxZ + r) {
      if (z <= c.minZ - r) fz = Math.min(fz, c.minZ - r);
      else if (z >= c.maxZ + r) fz = Math.max(fz, c.maxZ + r);
      else fz = z;
    }
  }
  return { x: clamp(tx, minX, maxX), z: clamp(fz, minZ, maxZ) };
}

/** 축 분리 AABB 충돌 클램프 — 벽(방 경계)과 가구 충돌체를 절대 뚫지 않는다.
 *  한 번에 0.08m 가 넘는 이동은 서브스텝으로 쪼개 터널링(얇은 장애물 통과)을 막는다.
 *  현재 자리가 이미 겹침이면 그대로 멈춘다. */
export function resolvePlayerMove(bounds, colliders, x, z, nx, nz, r = PLAYER_RADIUS) {
  const dist = Math.hypot(nx - x, nz - z);
  const n = Math.max(1, Math.ceil(dist / 0.08));
  let cx = x, cz = z;
  const sx = (nx - x) / n, sz = (nz - z) / n;
  for (let i = 0; i < n; i++) {
    const p = stepAxisMove(bounds, colliders, cx, cz, cx + sx, cz + sz, r);
    cx = p.x; cz = p.z;
  }
  return { x: cx, z: cz };
}

/** 점이 어떤 충돌체든 (r 여유 포함) 겹치는지 — 테스트·검증용 */
export function isBlocked(colliders, x, z, r = 0) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return c.id;
  }
  return null;
}

export function inDoorway(doorway, x, z) {
  return x >= doorway.minX && x <= doorway.maxX && z >= doorway.minZ && z <= doorway.maxZ;
}

/* ═══════════════════════════════════════════════════════════════════════════
   시드 PRNG / 해시 (Math.random 금지)
   ═══════════════════════════════════════════════════════════════════════════ */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* ═══════════════════════════════════════════════════════════════════════════
   절차 텍스처(DataTexture — DOM 없이 Node 에서도 생성 가능)
   ═══════════════════════════════════════════════════════════════════════════ */
function makeDataTex(w, h, fn, srgb = true) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = fn(x, y, w, h);
      const i = (y * w + x) * 4;
      data[i] = c[0] & 255; data[i + 1] = c[1] & 255; data[i + 2] = c[2] & 255; data[i + 3] = c.length > 3 ? (c[3] & 255) : 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function texWoodFloor(seed = 1) {
  const off = (seed * 37) % 128;
  return makeDataTex(128, 128, (x, y) => {
    const plank = Math.floor(y / 21.33);
    const seam = (y % 21.33) < 1.4 ? 0.5 : 1;
    const gx = (x + off + plank * 23) % 128;
    const joint = gx < 1.4 ? 0.58 : 1;
    const grain = 0.86 + 0.10 * Math.sin(y * 0.85 + Math.sin((x + plank * 31) * 0.12) * 2.6) + (((x * 7 + y * 13 + plank * 29) % 19) / 19 - 0.5) * 0.12;
    const v = seam * joint * grain;
    return [Math.round(118 * v), Math.round(74 * v), Math.round(40 * v)];
  });
}

function texWoodLight(seed = 2) {
  const off = (seed * 53) % 128;
  return makeDataTex(128, 128, (x, y) => {
    const plank = Math.floor(y / 25.6);
    const seam = (y % 25.6) < 1.4 ? 0.62 : 1;
    const gx = (x + off + plank * 41) % 128;
    const joint = gx < 1.4 ? 0.66 : 1;
    const grain = 0.88 + 0.1 * Math.sin(y * 0.9 + Math.sin((x + plank * 17) * 0.14) * 2.2) + (((x * 11 + y * 5 + plank * 13) % 21) / 21 - 0.5) * 0.1;
    const v = seam * joint * grain;
    return [Math.round(146 * v), Math.round(98 * v), Math.round(56 * v)];
  });
}

function texStoneWall(seed = 3) {
  return makeDataTex(128, 128, (x, y) => {
    const row = Math.floor(y / 32);
    const by = y % 32;
    const bx = (x + (row % 2) * 32) % 64;
    const mortar = (by < 2.4 || bx < 2.4) ? 0.48 : 1;
    const n = ((x * 13 + y * 7 + row * 31) % 23) / 23;
    const v = mortar * (0.82 + 0.2 * n);
    return [Math.round(116 * v), Math.round(106 * v), Math.round(92 * v)];
  });
}

function texSootStone(seed = 4) {
  return makeDataTex(128, 128, (x, y) => {
    const row = Math.floor(y / 26.6);
    const by = y % 26.6;
    const bx = (x + (row % 2) * 37) % 74;
    const mortar = (by < 2.4 || bx < 2.4) ? 0.42 : 1;
    const n = ((x * 17 + y * 11 + row * 29) % 19) / 19;
    const v = mortar * (0.72 + 0.26 * n);
    return [Math.round(92 * v), Math.round(84 * v), Math.round(78 * v)];
  });
}

function texPlaster(seed = 5) {
  return makeDataTex(128, 128, (x, y) => {
    const n = ((x * 5 + y * 7 + ((x >> 3) * 13)) % 17) / 17;
    const stain = Math.sin(x * 0.09) * Math.sin(y * 0.07) * 0.06;
    const v = 0.86 + 0.1 * n + stain;
    return [Math.round(196 * v), Math.round(172 * v), Math.round(134 * v)];
  });
}

function texSlateFloor(seed = 6) {
  return makeDataTex(128, 128, (x, y) => {
    const tx = Math.floor(x / 42.66), ty = Math.floor(y / 42.66);
    const jx = (x % 42.66) < 2.2, jy = (y % 42.66) < 2.2;
    const joint = (jx || jy) ? 0.42 : 1;
    const n = ((x * 7 + y * 13 + tx * 31 + ty * 17) % 23) / 23;
    const v = joint * (0.78 + 0.24 * n);
    return [Math.round(92 * v), Math.round(86 * v), Math.round(80 * v)];
  });
}

function texBrick(seed = 7) {
  return makeDataTex(128, 128, (x, y) => {
    const row = Math.floor(y / 21.33);
    const by = y % 21.33;
    const bx = (x + (row % 2) * 32) % 64;
    const mortar = (by < 3 || bx < 3) ? 0.45 : 1;
    const n = ((x * 11 + y * 5 + row * 41) % 17) / 17;
    const v = mortar * (0.8 + 0.26 * n);
    return [Math.round(158 * v), Math.round(84 * v), Math.round(58 * v)];
  });
}

function texRug() {
  return makeDataTex(128, 128, (x, y) => {
    const border = (x < 9 || x > 118 || y < 9 || y > 118);
    const border2 = (x < 14 || x > 113 || y < 14 || y > 113);
    const dx = Math.abs(x - 64), dy = Math.abs(y - 64);
    const ring = (dx + dy) < 30 && (dx + dy) > 22;
    const core = (dx + dy) < 14;
    const weave = ((x + y) % 2) * 0.07;
    let r = 124, g = 34, b = 28;
    if (border) { r = 66; g = 46; b = 24; }
    else if (border2) { r = 204; g = 162; b = 66; }
    else if (ring || core) { r = 196; g = 152; b = 62; }
    const v = 0.86 + weave;
    return [Math.round(r * v), Math.round(g * v), Math.round(b * v)];
  });
}

function texGlow() { // 흰빛 방사형(가산 블렌딩 스프라이트·불꽃·엠버)
  return makeDataTex(64, 64, (x, y) => {
    const dx = (x - 31.5) / 32, dy = (y - 31.5) / 32;
    const d = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    const a = Math.pow(d, 1.9);
    return [255, 255, 255, Math.round(a * 255)];
  }, false);
}

function texBlobShadow() { // 캐릭터 발밑 접지 그림자
  return makeDataTex(64, 64, (x, y) => {
    const dx = (x - 31.5) / 32, dy = (y - 31.5) / 32;
    const d = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    return [0, 0, 0, Math.round(Math.pow(d, 1.5) * 255)];
  }, false);
}

function texRing() { // 출입구 발광 링
  return makeDataTex(64, 64, (x, y) => {
    const dx = (x - 31.5) / 32, dy = (y - 31.5) / 32;
    const d = Math.sqrt(dx * dx + dy * dy);
    const a = d > 0.55 && d < 0.92 ? Math.sin((d - 0.55) / 0.37 * Math.PI) : 0;
    return [255, 255, 255, Math.round(Math.pow(a, 0.8) * 255)];
  }, false);
}

/* 브라우저에서만 글씨 간판(스프라이트) — 헤드리스(Node)에서는 null */
function makeLabelTexture(text, opts = {}) {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    const w = opts.w || 640, h = opts.h || 160;
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) return null;
    g.clearRect(0, 0, w, h);
    const px = opts.px || Math.floor(h * 0.56);
    g.font = `700 ${px}px "NanumGothic","Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = Math.max(4, px * 0.11);
    g.strokeStyle = opts.stroke || 'rgba(16,8,3,0.94)';
    g.strokeText(text, w / 2, h / 2 + 2);
    g.fillStyle = opts.color || '#ffdc92';
    g.fillText(text, w / 2, h / 2 + 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  } catch (e) { return null; }
}

/* ═══════════════════════════════════════════════════════════════════════════
   배치 병합(정적 구조물: 같은 재질끼리 비인덱스 지오메트리 하나로 합친다 → 드로우콜 절감)
   ═══════════════════════════════════════════════════════════════════════════ */
function mergeFlat(parts) {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0, o2 = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o2);
    o += g.attributes.position.array.length;
    o2 += g.attributes.position.count * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}

function createBatch() {
  const buckets = new Map();
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
  function add(unit, mat, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
    let list = buckets.get(mat);
    if (!list) buckets.set(mat, list = []);
    const g = unit.clone();
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s); g.applyMatrix4(_m);
    list.push(g);
  }
  function addB(unit, mat, x, y0, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
    add(unit, mat, x, y0 + sy / 2, z, sx, sy, sz, ry, rx, rz);
  }
  function flush(parent, addGeo) {
    for (const [mat, list] of buckets) {
      const merged = list.length === 1 ? list[0] : mergeFlat(list);
      if (list.length > 1) for (let i = 0; i < list.length; i++) list[i].dispose();
      const mesh = new THREE.Mesh(addGeo(merged), mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
    }
    buckets.clear();
  }
  return { add, addB, flush };
}

function createUnits() {
  const u = {
    box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12).toNonIndexed(),
    cylLo: new THREE.CylinderGeometry(0.5, 0.5, 1, 8).toNonIndexed(),
    taper: new THREE.CylinderGeometry(0.36, 0.5, 1, 12).toNonIndexed(),
    cone: new THREE.ConeGeometry(0.5, 1, 12).toNonIndexed(),
    sphere: new THREE.SphereGeometry(0.5, 12, 9).toNonIndexed(),
    plane: new THREE.PlaneGeometry(1, 1).toNonIndexed()
  };
  return u;
}

/* ═══════════════════════════════════════════════════════════════════════════
   createInterior3D — 메인 컨트롤러
   ═══════════════════════════════════════════════════════════════════════════ */
export function createInterior3D(opts = {}) {
  const container = opts.container || null;
  const headless = opts.headless === true || !container || typeof window === 'undefined' || typeof document === 'undefined';
  const seedBase = (typeof opts.seed === 'number' ? opts.seed : DEFAULT_SEED) >>> 0;
  const propBase = typeof opts.propBasePath === 'string' ? opts.propBasePath : './';
  const loadProps = opts.loadProps === true;
  const reducedMotion = opts.reducedMotion === true;

  /* ── 자원 수명주기 추적 ── */
  const live = { geo: new Set(), mat: new Set(), tex: new Set() };
  const created = { geo: 0, mat: 0, tex: 0 };
  const addGeo = (g) => { live.geo.add(g); created.geo++; return g; };
  const addMat = (m) => { live.mat.add(m); created.mat++; return m; };
  const addTex = (t) => { live.tex.add(t); created.tex++; return t; };

  function disposeMaterial(m) {
    if (!m) return;
    for (const key of ['map', 'alphaMap', 'emissiveMap', 'bumpMap', 'normalMap', 'roughnessMap']) {
      const t = m[key];
      if (t && live.tex.has(t)) { t.dispose(); live.tex.delete(t); }
    }
    if (live.mat.has(m)) { m.dispose(); live.mat.delete(m); }
  }
  function disposeTree(root) {
    root.traverse((o) => {
      if (o.geometry && live.geo.has(o.geometry)) { o.geometry.dispose(); live.geo.delete(o.geometry); }
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(disposeMaterial);
        else disposeMaterial(o.material);
      }
    });
  }
  function flushLive() {
    for (const g of [...live.geo]) g.dispose();
    for (const m of [...live.mat]) disposeMaterial(m);
    for (const t of [...live.tex]) t.dispose();
    live.geo.clear(); live.mat.clear(); live.tex.clear();
  }

  /* ── 상태 ── */
  const state = {
    disposed: false, time: 0, roomId: null, instance: 0, propToken: 0,
    exitCount: 0, lastExit: null, clickCount: 0
  };
  const player = { x: 0, z: 0, heading: Math.PI, moving: false, speed: 0, walkPhase: 0 };
  let target = null; // 클릭/터치 이동 목적지 {x,z}
  const keys = new Set();
  const virtual = { x: 0, z: 0 };
  const propStatus = { anvil: 'procedural', weaponRack: 'procedural' };

  let room = null; // 현재 방 컨텍스트

  /* ── Three 기본 ── */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0908);
  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 10, 0.1, 90);
  const view = { w: 1440, h: 900, aspect: 1440 / 900 };
  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hitVec = new THREE.Vector3();

  let renderer = null, canvas = null, rafId = 0, lastFrameT = 0;
  const isTouch = !headless && (typeof window !== 'undefined') && (('ontouchstart' in window) || (navigator && navigator.maxTouchPoints > 0));
  const isSmall = !headless && (typeof window !== 'undefined') && Math.min(window.innerWidth || 1440, window.innerHeight || 900) < 520;
  const shadowsOn = !headless && opts.shadows !== false && !(opts.quality === 'low') && !(isSmall && opts.mobileShadows !== true);

  if (!headless) {
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: opts.antialias !== false && !isSmall,
        powerPreference: 'high-performance',
        alpha: false
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = typeof opts.exposure === 'number' ? opts.exposure : 1.08;
      renderer.shadowMap.enabled = shadowsOn;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setPixelRatio(Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, opts.maxPixelRatio || 2));
      canvas = renderer.domElement;
      canvas.className = 'i3d-canvas';
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.touchAction = 'none';
      container.appendChild(canvas);
      resize();
      window.addEventListener('resize', resize);
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', clearKeys);
      if (!opts.manualLoop) startLoop();
    } catch (err) {
      renderer = null; canvas = null;
      if (typeof opts.onError === 'function') opts.onError(err);
    }
  }

  /* ── 카메라 ── */
  function cameraParams() {
    const aspect = view.aspect;
    const scale = aspect > 1.9 ? 0.9 : (aspect < 1.0 ? 1.15 : 1.0);
    return { height: CAMERA.height * scale, dist: CAMERA.dist * scale };
  }
  function cameraClamp(def) {
    const b = def.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const xr = Math.max(1.5, (b.maxX - b.minX) / 2 - 4.1);
    const tzC = b.maxZ - 4.85; // 방 전체(북쪽 벽 ~ 출입구 발광 패드)가 프레임에 들도록 남북은 중앙 고정 + 미세 추적
    return { minX: cx - xr, maxX: cx + xr, minZ: tzC - 0.2, maxZ: tzC + 0.2 };
  }
  function snapCamera() {
    if (!room) return;
    const p = player, cc = cameraClamp(room.def);
    room.cam.x = clamp(p.x, cc.minX, cc.maxX);
    room.cam.z = clamp(p.z, cc.minZ, cc.maxZ);
    applyCamera();
  }
  function applyCamera() {
    if (!room) return;
    const cp = cameraParams();
    camera.position.set(room.cam.x, cp.height, room.cam.z + cp.dist);
    camera.lookAt(room.cam.x, CAMERA.lookY, room.cam.z);
    camera.updateMatrixWorld();
  }
  function updateCamera(dt, snap = false) {
    if (!room) return;
    const p = player, cc = cameraClamp(room.def);
    const tx = clamp(p.x, cc.minX, cc.maxX);
    const tz = clamp(p.z, cc.minZ, cc.maxZ);
    const k = snap ? 1 : 1 - Math.exp(-dt * 4.5);
    room.cam.x += (tx - room.cam.x) * k;
    room.cam.z += (tz - room.cam.z) * k;
    applyCamera();
  }
  function resize() {
    if (!renderer || !container) return;
    const w = Math.max(1, container.clientWidth || window.innerWidth || 1);
    const h = Math.max(1, container.clientHeight || window.innerHeight || 1);
    renderer.setSize(w, h, false);
    view.w = w; view.h = h; view.aspect = w / h;
    camera.aspect = view.aspect;
    camera.fov = view.aspect > 1.9 ? CAMERA.fovWide : CAMERA.fov;
    camera.updateProjectionMatrix();
    applyCamera();
  }
  function updateProjection() {
    camera.aspect = view.aspect;
    camera.fov = view.aspect > 1.9 ? CAMERA.fovWide : CAMERA.fov;
    camera.updateProjectionMatrix();
  }
  updateProjection();

  /* ── 입력 ── */
  const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  function onKeyDown(ev) {
    if (state.disposed || !room) return;
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (MOVE_KEYS.has(ev.code)) {
      keys.add(ev.code);
      if (ev.preventDefault) ev.preventDefault();
    }
  }
  function onKeyUp(ev) { keys.delete(ev.code); }
  function clearKeys() { keys.clear(); virtual.x = 0; virtual.z = 0; }
  function onPointerDown(ev) {
    if (state.disposed || !room || !renderer || !canvas) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.ray.intersectPlane(floorPlane, hitVec);
    if (!hit) return;
    const b = room.def.bounds;
    const r = PLAYER_RADIUS + WALL_PAD;
    const x = clamp(hit.x, b.minX + r, b.maxX - r);
    const z = clamp(hit.z, b.minZ + r, b.maxZ - r);
    state.clickCount++;
    setMoveTarget(x, z);
    if (typeof opts.onFloorClick === 'function') opts.onFloorClick(x, z);
  }

  /* ── 팔레트(방마다 1회 생성, 전부 추적) ── */
  function buildPalette(ctx) {
    const S = (params) => addMat(new THREE.MeshStandardMaterial(params));
    const B = (params) => addMat(new THREE.MeshBasicMaterial(params));
    const P = {};
    // 목재·석재·금속
    P.woodDark = S({ color: 0x36221a, roughness: 0.86, metalness: 0.02 });
    P.wood = S({ color: 0x59381f, roughness: 0.8, metalness: 0.02 });
    P.woodLight = S({ color: 0x7c5331, roughness: 0.74, metalness: 0.02 });
    P.woodRed = S({ color: 0x6b3c24, roughness: 0.8 });
    P.iron = S({ color: 0x2b2b31, roughness: 0.46, metalness: 0.78 });
    P.steel = S({ color: 0x9198a2, roughness: 0.3, metalness: 0.85 });
    P.steelDark = S({ color: 0x565b63, roughness: 0.42, metalness: 0.8 });
    P.brass = S({ color: 0xc89b3c, roughness: 0.34, metalness: 0.82, emissive: 0x2a1c06, emissiveIntensity: 0.5 });
    P.gold = S({ color: 0xdba83c, roughness: 0.3, metalness: 0.72, emissive: 0x4a320a, emissiveIntensity: 0.6 });
    P.stoneDark = S({ color: 0x3f3b36, roughness: 0.95 });
    P.stone = S({ color: 0x5d5750, roughness: 0.93 });
    P.stoneLight = S({ color: 0x7d7568, roughness: 0.9 });
    P.soot = S({ color: 0x1e1b1a, roughness: 0.96 });
    P.leather = S({ color: 0x5b3c25, roughness: 0.8 });
    P.leatherDark = S({ color: 0x2e2117, roughness: 0.86 });
    // 천
    P.clothRed = S({ color: 0x8a2f26, roughness: 0.95 });
    P.clothGreen = S({ color: 0x3b5a3a, roughness: 0.95 });
    P.clothBlue = S({ color: 0x31476b, roughness: 0.95 });
    P.clothCream = S({ color: 0xd6c39c, roughness: 0.95 });
    P.clothDark = S({ color: 0x28221e, roughness: 0.95 });
    P.clothPurple = S({ color: 0x4c2f63, roughness: 0.95 });
    P.capeGold = S({ color: 0x9c7424, roughness: 0.6, metalness: 0.15, emissive: 0x2a1a05, emissiveIntensity: 0.65 });
    P.capeGreen = S({ color: 0x2f4a35, roughness: 0.85, emissive: 0x081208, emissiveIntensity: 0.3 });
    P.capeRed = S({ color: 0x5e1f1a, roughness: 0.85, emissive: 0x1a0503, emissiveIntensity: 0.3 });
    // 피부·머리·기타
    P.skin = S({ color: 0xd6a17a, roughness: 0.8 });
    P.skinTan = S({ color: 0xb9835c, roughness: 0.8 });
    P.hairDark = S({ color: 0x2c2018, roughness: 0.9 });
    P.hairGrey = S({ color: 0x8e8880, roughness: 0.9 });
    P.bone = S({ color: 0xd8cfb8, roughness: 0.7 });
    P.water = S({ color: 0x2b5670, roughness: 0.14, metalness: 0.12, emissive: 0x0c2030, emissiveIntensity: 0.6 });
    P.coal = S({ color: 0x1a181a, roughness: 0.9 });
    P.coalHot = S({ color: 0x3a1608, roughness: 0.7, emissive: 0xff5a14, emissiveIntensity: 2.2 }); // 불꽃 업데이터가 깜빡임 조절
    P.paper = S({ color: 0xd9cba8, roughness: 0.95 });
    P.paperBlue = S({ color: 0x5a7a9a, roughness: 0.95 });
    P.wax = S({ color: 0xe8d9b0, roughness: 0.6 });
    // 포션·약병(자체 발광)
    P.potionRed = S({ color: 0xe0455f, roughness: 0.22, emissive: 0xd01e3c, emissiveIntensity: 1.9 });
    P.potionBlue = S({ color: 0x45bdf0, roughness: 0.22, emissive: 0x1e8fd0, emissiveIntensity: 1.9 });
    P.potionGreen = S({ color: 0x77e45e, roughness: 0.22, emissive: 0x3aad30, emissiveIntensity: 1.75 });
    P.potionPurple = S({ color: 0xcb86f2, roughness: 0.22, emissive: 0x8a44b8, emissiveIntensity: 1.85 });
    P.potionAmber = S({ color: 0xf2bf45, roughness: 0.22, emissive: 0xc07818, emissiveIntensity: 1.85 });
    P.potionTeal = S({ color: 0x45e2cc, roughness: 0.22, emissive: 0x1a9a8a, emissiveIntensity: 1.7 });
    P.lampGlass = S({ color: 0xffe0a0, roughness: 0.25, emissive: 0xffb85a, emissiveIntensity: 2.0 });
    P.windowGlow = B({ color: 0xa9c6ff });
    P.flameCore = B({ color: 0xffe08a });
    P.flameMid = B({ color: 0xff9a3a });
    P.flameDeep = B({ color: 0xff5a1a });
    P.ember = B({ color: 0xffb050 });
    // 스프라이트·텍스처(방마다)
    P.glowTex = addTex(texGlow());
    P.blobTex = addTex(texBlobShadow());
    P.ringTex = addTex(texRing());
    P.blobMat = B({ map: P.blobTex, color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false });
    P.glowSprite = (color, opacity) => B({ map: P.glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    return P;
  }

  /* ── 캐릭터(인간형) ── */
  function buildHumanoid(ctx, P, cfg) {
    const U = ctx.u;
    const s = cfg.scale || 1;
    const wm = cfg.widthMul || 1;
    const root = new THREE.Group();
    const mk = (unit, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(unit, mat);
      m.position.set(x * wm, y, z); m.scale.set(sx * (sx > 0.3 ? wm : 1), sy, sz);
      m.rotation.set(rx, ry, rz); m.castShadow = true;
      return m;
    };
    // 접지 그림자(몸과 분리)
    const shadow = new THREE.Mesh(U.plane, P.blobMat);
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; shadow.scale.set(1.05 * s, 1.05 * s, 1);
    shadow.renderOrder = 1;
    root.add(shadow);

    const body = new THREE.Group();
    body.scale.setScalar(s);
    root.add(body);

    const legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(side * 0.115, 0.84, 0); body.add(pivot);
      pivot.add(mk(U.box, cfg.pants, 0, -0.42, 0, 0.155, 0.74, 0.17));
      pivot.add(mk(U.box, cfg.boots, 0, -0.78, 0.035, 0.175, 0.14, 0.27));
      legs.push(pivot);
    }
    body.add(mk(U.cyl, cfg.tunic, 0, 1.17, 0, 0.47, 0.64, 0.37));
    body.add(mk(U.box, cfg.tunic, 0, 0.84, 0, 0.44, 0.2, 0.32));
    body.add(mk(U.box, P.leatherDark, 0, 0.92, 0, 0.465, 0.08, 0.35));
    body.add(mk(U.box, P.brass, 0, 0.92, 0.175, 0.09, 0.09, 0.04));
    if (cfg.apron) {
      body.add(mk(U.box, cfg.apron, 0, 1.02, 0.185, 0.4, 0.78, 0.05));
      body.add(mk(U.box, cfg.apron, 0, 1.3, 0.165, 0.28, 0.34, 0.05));
    }
    if (cfg.pauldron) {
      body.add(mk(U.sphere, cfg.pauldron, -0.275, 1.44, 0, 0.25, 0.15, 0.26));
      body.add(mk(U.sphere, cfg.pauldron, 0.275, 1.44, 0, 0.25, 0.15, 0.26));
    }
    const arms = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(side * (0.31 * wm), 1.4, 0); body.add(pivot);
      pivot.add(mk(U.box, cfg.sleeves, 0, -0.28, 0, 0.115, 0.56, 0.125));
      pivot.add(mk(U.box, cfg.gloves || P.leather, 0, -0.53, 0, 0.125, 0.15, 0.135));
      arms.push(pivot);
    }
    // 머리
    const head = new THREE.Group(); head.position.set(0, 1.68, 0); body.add(head);
    head.add(mk(U.sphere, cfg.skin, 0, 0, 0.09, 0.24, 0.26, 0.23));
    if (cfg.headgear === 'hood') {
      head.add(mk(U.sphere, cfg.hood, 0, 0.04, -0.05, 0.34, 0.33, 0.33));
      head.add(mk(U.cone, cfg.hood, 0, 0.24, -0.14, 0.18, 0.22, 0.18, -0.55, 0, 0));
    } else if (cfg.headgear === 'bun') {
      head.add(mk(U.sphere, cfg.hair, 0, 0.06, -0.04, 0.3, 0.3, 0.3));
      head.add(mk(U.sphere, cfg.hair, 0, 0.2, -0.12, 0.17, 0.15, 0.17));
    } else if (cfg.headgear === 'bald') {
      // 민머리 — 기본 피부 두상만(가단 밴드 한 줄)
      head.add(mk(U.cyl, P.leatherDark, 0, 0.08, -0.05, 0.27, 0.05, 0.27, 0.1, 0, 0));
    } else if (cfg.headgear === 'hat') {
      head.add(mk(U.sphere, cfg.hair, 0, 0.04, -0.04, 0.29, 0.27, 0.29));
      head.add(mk(U.cyl, cfg.hat, 0, 0.17, 0, 0.56, 0.035, 0.56));
      head.add(mk(U.cone, cfg.hat, 0, 0.33, 0, 0.32, 0.34, 0.32));
    } else if (cfg.headgear === 'cap') {
      head.add(mk(U.sphere, cfg.hair, 0, 0.04, -0.04, 0.29, 0.27, 0.29));
      head.add(mk(U.cyl, cfg.hat, 0, 0.17, 0, 0.36, 0.1, 0.36));
    } else {
      head.add(mk(U.sphere, cfg.hair, 0, 0.05, -0.05, 0.31, 0.29, 0.3));
    }
    if (cfg.beard) head.add(mk(U.box, cfg.beard, 0, -0.11, 0.16, 0.2, 0.16, 0.1));
    // 망토(어깨 피봇 그룹: 몸 흔들림에 따라 밑단이 펄럭)
    let cape = null;
    if (cfg.cape) {
      cape = new THREE.Group();
      cape.position.set(0, 1.5, -0.14);
      cape.add(mk(U.box, cfg.cape, 0, -0.42, -0.06, 0.44, 0.84, 0.045));
      cape.add(mk(U.box, cfg.cape, 0, -0.88, -0.1, 0.52, 0.2, 0.045));
      cape.add(mk(U.box, P.brass, 0, -0.97, -0.115, 0.52, 0.05, 0.032));
      cape.rotation.x = 0.15;
      body.add(cape);
      body.add(mk(U.box, cfg.cape, 0, 1.47, -0.03, 0.62, 0.13, 0.42));
    }
    // 등에 멘 검
    if (cfg.sword) {
      const sw = mk(U.box, P.steel, 0.06, 1.22, -0.285, 0.06, 0.95, 0.025, 0, 0, 0.62);
      body.add(sw);
      body.add(mk(U.box, P.brass, 0.27, 1.59, -0.29, 0.17, 0.06, 0.05, 0, 0, 0.62));
      body.add(mk(U.box, P.leatherDark, 0.16, 1.63, -0.29, 0.16, 0.055, 0.055, 0, 0, 0.62));
    }
    // 망치(대장장이)
    let hammer = null;
    if (cfg.hammer) {
      hammer = mk(U.cyl, P.woodLight, 0, -0.6, 0.14, 0.045, 0.42, 0.045, Math.PI / 2, 0, 0);
      hammer.position.set(0, -0.5, 0.14);
      hammer.rotation.set(Math.PI / 2, 0, 0);
      arms[1].add(hammer);
      const hh = mk(U.box, P.steel, 0, -0.5, 0.36, 0.11, 0.19, 0.11);
      arms[1].add(hh);
    }
    return { root, body, legs, arms, head, cape, shadow, kind: cfg.kind || 'human', scale: s, hammer };
  }

  /* ── 강아지 ── */
  function buildDog(ctx, P) {
    const U = ctx.u;
    const root = new THREE.Group();
    const fur = addMat(new THREE.MeshStandardMaterial({ color: 0x6f5c48, roughness: 0.92 }));
    const furDark = addMat(new THREE.MeshStandardMaterial({ color: 0x3e3228, roughness: 0.92 }));
    const shadow = new THREE.Mesh(U.plane, P.blobMat);
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; shadow.scale.set(0.72, 0.72, 1);
    root.add(shadow);
    const body = new THREE.Group(); root.add(body);
    const mk = (unit, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(unit, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); m.castShadow = true; return m;
    };
    body.add(mk(U.box, fur, 0, 0.4, 0, 0.26, 0.3, 0.62));
    body.add(mk(U.box, fur, 0, 0.44, 0.14, 0.29, 0.31, 0.3));
    const head = new THREE.Group(); head.position.set(0, 0.62, 0.34); body.add(head);
    head.add(mk(U.box, fur, 0, 0, 0, 0.24, 0.24, 0.24));
    head.add(mk(U.box, furDark, 0, -0.04, 0.17, 0.12, 0.11, 0.15));
    head.add(mk(U.sphere, P.clothDark, 0, -0.03, 0.25, 0.07, 0.06, 0.06));
    head.add(mk(U.cone, furDark, -0.1, 0.15, -0.02, 0.1, 0.15, 0.08, 0, 0, 0.25));
    head.add(mk(U.cone, furDark, 0.1, 0.15, -0.02, 0.1, 0.15, 0.08, 0, 0, -0.25));
    const legs = [];
    for (const [lx, lz] of [[-0.11, 0.24], [0.11, 0.24], [-0.11, -0.24], [0.11, -0.24]]) {
      const pivot = new THREE.Group(); pivot.position.set(lx, 0.34, lz); body.add(pivot);
      pivot.add(mk(U.box, furDark, 0, -0.16, 0, 0.085, 0.32, 0.09));
      legs.push(pivot);
    }
    const tail = new THREE.Group(); tail.position.set(0, 0.5, -0.31); body.add(tail);
    tail.add(mk(U.box, furDark, 0, 0.1, -0.06, 0.07, 0.07, 0.32, -0.5, 0, 0));
    return { root, body, head, legs, tail, shadow, kind: 'dog', scale: 1 };
  }

  /* ── 캐릭터 생성(플레이어 + NPC) ── */
  function buildCharacters(ctx, P) {
    const def = ctx.def;
    // 플레이어 — 어두운 금빛 망토의 여행자
    const pr = buildHumanoid(ctx, P, {
      kind: 'player', scale: 1.0, tunic: addMat(new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.8 })),
      sleeves: P.leather, pants: P.clothDark, boots: P.leatherDark, skin: P.skin,
      headgear: 'hood', hood: addMat(new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 })),
      pauldron: P.steel, sword: true, cape: P.capeGold
    });
    pr.root.position.set(player.x, 0, player.z);
    pr.root.rotation.y = player.heading;
    ctx.group.add(pr.root);
    ctx.playerRig = pr;

    // NPC
    ctx.npcs = [];
    const rng = ctx.rng;
    def.npcs.forEach((n, i) => {
      let rig;
      if (n.kind === 'dog') rig = buildDog(ctx, P);
      else if (n.kind === 'innkeeper') rig = buildHumanoid(ctx, P, {
        kind: 'innkeeper', scale: 0.97, tunic: P.clothCream, sleeves: P.clothCream, pants: P.clothCream, boots: P.leatherDark, skin: P.skin,
        headgear: 'bun', hair: addMat(new THREE.MeshStandardMaterial({ color: 0x6b4326, roughness: 0.9 })), apron: addMat(new THREE.MeshStandardMaterial({ color: 0xdcd3c0, roughness: 0.95 })), cape: null
      });
      else if (n.kind === 'companion') rig = buildHumanoid(ctx, P, {
        kind: 'companion', scale: 1.02, tunic: P.leather, sleeves: P.clothGreen, pants: P.clothDark, boots: P.leatherDark, skin: P.skinTan,
        headgear: 'hood', hood: P.clothGreen, pauldron: P.leatherDark, sword: true, cape: P.capeGreen
      });
      else if (n.kind === 'blacksmith') rig = buildHumanoid(ctx, P, {
        kind: 'blacksmith', scale: 1.1, widthMul: 1.22, tunic: P.clothDark, sleeves: P.clothDark, pants: P.leatherDark, boots: P.leatherDark, skin: P.skinTan,
        headgear: 'bald', beard: addMat(new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.95 })), apron: P.leather, hammer: true, gloves: P.leatherDark
      });
      else if (n.kind === 'apprentice') rig = buildHumanoid(ctx, P, {
        kind: 'apprentice', scale: 0.93, tunic: P.woodRed, sleeves: P.clothCream, pants: P.clothDark, boots: P.leatherDark, skin: P.skin,
        headgear: 'cap', hair: P.hairDark, hat: P.clothGreen, apron: P.leather
      });
      else if (n.kind === 'merchant') rig = buildHumanoid(ctx, P, {
        kind: 'merchant', scale: 1.0, tunic: addMat(new THREE.MeshStandardMaterial({ color: 0x3a4074, roughness: 0.9 })), sleeves: addMat(new THREE.MeshStandardMaterial({ color: 0x3a4074, roughness: 0.9 })),
        pants: P.clothDark, boots: P.leatherDark, skin: P.skin, headgear: 'hat', hair: P.hairGrey, hat: addMat(new THREE.MeshStandardMaterial({ color: 0x2a2d52, roughness: 0.9 })),
        beard: P.hairGrey, cape: P.clothPurple, gloves: P.clothCream
      });
      else rig = buildHumanoid(ctx, P, { kind: n.kind, tunic: P.wood, sleeves: P.wood, pants: P.clothDark, boots: P.leatherDark, skin: P.skin });

      rig.root.position.set(n.x, 0, n.z);
      rig.root.rotation.y = n.facing || 0;
      ctx.group.add(rig.root);
      ctx.npcs.push({
        def: n, rig, x: n.x, z: n.z, heading: n.facing || 0,
        wpIndex: 1, wait: 0.5 + i * 0.7, moving: false, phase: i * 1.9,
        anim: n.anim || 'idle', seed: i * 2.13 + 0.7,
        rng: mulberry32((seedBase ^ hashSeed(def.id + ':' + n.id)) + i * 7919)
      });
      if (n.motion === 'patrol' && n.waypoints && n.waypoints.length > 1) {
        // 첫 목표는 현재 위치 다음 웨이포인트
        ctx.npcs[ctx.npcs.length - 1].wpIndex = 1 % n.waypoints.length;
      }
    });
  }

  /* ═════════════════════════════════════════════════════════════════════════
     공통 껍데기 — 바닥 · 벽 · 도어 프레임 · 출입구 발광 패드 · 창문 · 외부 바닥
     ═════════════════════════════════════════════════════════════════════════ */
  function buildBase(ctx, P) {
    const b = ctx.def.bounds, H = ctx.def.wallHeight, style = ctx.def.style;
    const W = b.maxX - b.minX, D = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const U = ctx.u, B = ctx.batch;

    // 외부 바닥(어두운 자갈) — 돌하우스 가장자리 채움
    const outerMat = addMat(new THREE.MeshStandardMaterial({ color: 0x1b1612, roughness: 1 }));
    B.addB(U.box, outerMat, cx, -0.12, cz, W + 30, 0.1, D + 24);

    // 실내 바닥(텍스처)
    let floorTex, floorRep;
    if (style.floor === 'slate') { floorTex = addTex(texSlateFloor(3)); floorRep = [W / 2.0, D / 2.0]; }
    else if (style.floor === 'woodLight') { floorTex = addTex(texWoodLight(4)); floorRep = [W / 2.6, D / 2.6]; }
    else { floorTex = addTex(texWoodFloor(5)); floorRep = [W / 2.6, D / 2.6]; }
    floorTex.repeat.set(floorRep[0], floorRep[1]);
    const floorMat = addMat(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.03 }));
    const floorGeo = addGeo(new THREE.PlaneGeometry(W, D));
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0.001, cz); floor.receiveShadow = true;
    ctx.group.add(floor);

    // 벽 재질(텍스처)
    let wallTex;
    if (style.wall === 'soot') wallTex = addTex(texSootStone(6));
    else if (style.wall === 'plaster') wallTex = addTex(texPlaster(7));
    else wallTex = addTex(texStoneWall(8));
    wallTex.repeat.set(style.wall === 'plaster' ? 4 : 11, style.wall === 'plaster' ? 2 : 5);
    const wallMat = addMat(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.94, metalness: 0.0 }));
    const wallT = 0.3;

    // 북쪽 · 서쪽 · 동쪽 벽 (남쪽은 낮은 절단면)
    B.addB(U.box, wallMat, cx, 0, b.minZ - wallT / 2, W + wallT * 2, H, wallT);
    B.addB(U.box, wallMat, b.minX - wallT / 2, 0, cz, wallT, H, D + wallT * 2);
    B.addB(U.box, wallMat, b.maxX + wallT / 2, 0, cz, wallT, H, D + wallT * 2);

    // 남쪽 절단 낮은 벽(문 틈 제외)
    const southH = 0.55;
    const dw = ctx.def.doorway;
    const doorHalf = 0.95;
    B.addB(U.box, wallMat, (b.minX + (-doorHalf)) / 2 - 0.15, 0, b.maxZ - wallT / 2, (Math.abs(b.minX - (-doorHalf)) + 0.15), southH, wallT);
    B.addB(U.box, wallMat, (b.maxX + doorHalf) / 2 + 0.15, 0, b.maxZ - wallT / 2, (Math.abs(b.maxX - doorHalf) + 0.15), southH, wallT);
    // 남쪽 벽 상단 나무 캡(밝은 목재 테두리 — 돌하우스 가장자리)
    B.addB(U.box, P.woodLight, (b.minX - doorHalf) / 2, southH, b.maxZ - wallT / 2, Math.abs(b.minX + doorHalf), 0.09, wallT + 0.12);
    B.addB(U.box, P.woodLight, (b.maxX + doorHalf) / 2, southH, b.maxZ - wallT / 2, Math.abs(b.maxX - doorHalf), 0.09, wallT + 0.12);

    // 벽 상단 트림 빔
    B.addB(U.box, P.woodDark, cx, H, b.minZ, W + 0.5, 0.24, 0.42);
    B.addB(U.box, P.woodDark, b.minX, H, cz, 0.42, 0.24, D + 0.5);
    B.addB(U.box, P.woodDark, b.maxX, H, cz, 0.42, 0.24, D + 0.5);

    // 모서리 기둥
    for (const [px, pz] of [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ]]) {
      B.addB(U.box, P.woodDark, px + Math.sign(cx - px) * 0.08, 0, pz + Math.sign(cz - pz) * 0.08, 0.36, H, 0.36);
    }

    // 벽 하부 목재 웨인스코팅
    if (style.wainscot) {
      const wH = 1.0;
      B.addB(U.box, P.wood, cx, 0, b.minZ + 0.05, W - 0.2, wH, 0.09);
      B.addB(U.box, P.wood, b.minX + 0.05, 0, cz, 0.09, wH, D - 0.2);
      B.addB(U.box, P.wood, b.maxX - 0.05, 0, cz, 0.09, wH, D - 0.2);
      B.addB(U.box, P.woodDark, cx, wH, b.minZ + 0.07, W - 0.2, 0.11, 0.14);
      B.addB(U.box, P.woodDark, b.minX + 0.07, wH, cz, 0.14, 0.11, D - 0.2);
      B.addB(U.box, P.woodDark, b.maxX - 0.07, wH, cz, 0.14, 0.11, D - 0.2);
      // 세로 기둥 띠
      for (let i = 1; i < 4; i++) {
        const px = b.minX + (W / 4) * i;
        B.addB(U.box, P.woodDark, px, 0, b.minZ + 0.11, 0.16, wH + 0.11, 0.06);
      }
      for (let i = 1; i < 3; i++) {
        const pz = b.minZ + (D / 3) * i;
        B.addB(U.box, P.woodDark, b.minX + 0.11, 0, pz, 0.06, wH + 0.11, 0.16);
        B.addB(U.box, P.woodDark, b.maxX - 0.11, 0, pz, 0.06, wH + 0.11, 0.16);
      }
    }

    // ── 정면 출입구 — 낮은 절단 프레임(돌하우스 카메라 시선을 가리지 않음) ──
    const dz = b.maxZ - wallT / 2;
    B.addB(U.box, P.woodDark, -doorHalf - 0.1, 0, dz, 0.26, 0.92, wallT + 0.12);
    B.addB(U.box, P.woodDark, doorHalf + 0.1, 0, dz, 0.26, 0.92, wallT + 0.12);
    B.addB(U.box, P.woodDark, 0, 0.92, dz, doorHalf * 2 + 0.55, 0.2, wallT + 0.16);
    B.addB(U.box, P.brass, 0, 1.15, dz + wallT / 2 + 0.05, doorHalf * 2 + 0.1, 0.05, 0.05);
    // 낮게 젖혀진 문짝 스텁 2장(밖으로 열림) — 시야 방해 없음
    B.addB(U.box, P.woodRed, -doorHalf - 0.36, 0.02, b.maxZ + 0.1, 0.8, 0.86, 0.09, 0.5);
    B.addB(U.box, P.woodRed, doorHalf + 0.36, 0.02, b.maxZ + 0.1, 0.8, 0.86, 0.09, -0.5);
    // 문 앞 석재 문지방
    B.addB(U.box, P.stoneLight, 0, 0, dz, doorHalf * 2, 0.06, wallT + 0.3);

    // ── 출입구 발광 패드(나가기) ──
    const padZ = b.maxZ - 0.55;
    const ringMat = addMat(new THREE.MeshBasicMaterial({ map: P.ringTex, color: 0xffc36a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    const ringGeo = addGeo(new THREE.PlaneGeometry(2.0, 2.0));
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.03, padZ); ring.renderOrder = 2;
    ctx.group.add(ring);
    const padGlowMat = P.glowSprite(0xffb45e, 0.5);
    const padGlow = new THREE.Sprite(padGlowMat); padGlow.position.set(0, 0.38, padZ); padGlow.scale.set(1.9, 1.3, 1); padGlow.renderOrder = 2;
    ctx.group.add(padGlow);
    const exitTex = addTexNullable(makeLabelTexture(ctx.def.doorway.label || '나가기', { color: '#ffd68a', px: 84, w: 512, h: 160 }));
    if (exitTex) {
      const em = addMat(new THREE.SpriteMaterial({ map: exitTex, transparent: true, depthWrite: false, depthTest: false }));
      const es = new THREE.Sprite(em); es.position.set(0, 1.52, b.maxZ - 0.5); es.scale.set(1.25, 0.39, 1); es.renderOrder = 8;
      ctx.group.add(es);
    }
    ctx.updaters.push((dt, t) => {
      const pulse = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(t * 2.6);
      ringMat.opacity = 0.72 * pulse + 0.18;
      ring.scale.setScalar(0.95 + 0.07 * pulse);
      padGlowMat.opacity = 0.42 + 0.16 * pulse;
    });

    // 이동 목적지 마커(클릭/터치 지점)
    const markMat = addMat(new THREE.MeshBasicMaterial({ map: P.ringTex, color: 0xffd27a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    const markGeo = addGeo(new THREE.PlaneGeometry(0.9, 0.9));
    const marker = new THREE.Mesh(markGeo, markMat);
    marker.rotation.x = -Math.PI / 2; marker.position.set(0, 0.04, 0); marker.visible = false; marker.renderOrder = 3;
    ctx.group.add(marker);
    ctx.marker = marker;
    ctx.updaters.push((dt, t) => {
      if (!target) { marker.visible = false; return; }
      marker.visible = true; marker.position.set(target.x, 0.04, target.z);
      marker.scale.setScalar(0.85 + 0.18 * Math.sin(t * 6));
    });
  }

  function addTexNullable(tex) { return tex ? addTex(tex) : null; }

  /* 방 이름 간판 — 북쪽 벽에 매단 나무 판자 + 황동 테 + 글씨 스프라이트(브라우저만) */
  function addRoomSign(ctx, P, text, x, y, z, scale = 1) {
    const U = ctx.u, B = ctx.batch;
    const w = 2.3 * scale, h = 0.58 * scale;
    B.addB(U.box, P.woodRed, x, y - h / 2, z, w, h, 0.1);
    B.addB(U.box, P.brass, x, y + h / 2 - 0.03 * scale, z + 0.06, w + 0.06, 0.055 * scale, 0.05);
    B.addB(U.box, P.brass, x, y - h / 2 - 0.025 * scale, z + 0.06, w + 0.06, 0.055 * scale, 0.05);
    B.addB(U.box, P.iron, x - w * 0.36, y + h / 2, z, 0.035, 0.28, 0.035);
    B.addB(U.box, P.iron, x + w * 0.36, y + h / 2, z, 0.035, 0.28, 0.035);
    const tex = addTexNullable(makeLabelTexture(text, { color: '#ffe4a0', px: 88, w: 640, h: 160 }));
    if (tex) {
      const sm = addMat(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      const sp = new THREE.Sprite(sm); sp.position.set(x, y, z + 0.12); sp.scale.set(w * 0.96, h * 0.96, 1); sp.renderOrder = 4;
      ctx.group.add(sp);
    }
  }

  /* 창문 — 벽면 밖 달빛 + 안쪽 유리 발광 */
  function addWindow(ctx, P, wall, pos, width, height, yCenter = 1.95) {
    const b = ctx.def.bounds, U = ctx.u, B = ctx.batch;
    if (wall === 'east') {
      const x = b.maxX - 0.06;
      const pane = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(width, height)), P.windowGlow);
      pane.position.set(x, yCenter, pos); pane.rotation.y = -Math.PI / 2;
      ctx.group.add(pane);
      B.addB(U.box, P.woodDark, b.maxX - 0.1, yCenter - height / 2 - 0.1, pos, 0.14, 0.14, width + 0.3);
      B.addB(U.box, P.woodDark, b.maxX - 0.1, yCenter + height / 2 + 0.0, pos, 0.14, 0.14, width + 0.3);
      B.addB(U.box, P.woodDark, b.maxX - 0.1, yCenter - height / 2 - 0.06, pos - width / 2 - 0.08, 0.14, height + 0.2, 0.14);
      B.addB(U.box, P.woodDark, b.maxX - 0.1, yCenter - height / 2 - 0.06, pos + width / 2 + 0.08, 0.14, height + 0.2, 0.14);
      B.addB(U.box, P.woodDark, b.maxX - 0.12, yCenter - 0.03, pos, 0.08, 0.07, width);
      B.addB(U.box, P.woodDark, b.maxX - 0.12, yCenter - height / 2, pos, 0.08, height, 0.07);
    } else if (wall === 'west') {
      const x = b.minX + 0.06;
      const pane = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(width, height)), P.windowGlow);
      pane.position.set(x, yCenter, pos); pane.rotation.y = Math.PI / 2;
      ctx.group.add(pane);
      B.addB(U.box, P.woodDark, b.minX + 0.1, yCenter - height / 2 - 0.1, pos, 0.14, 0.14, width + 0.3);
      B.addB(U.box, P.woodDark, b.minX + 0.1, yCenter + height / 2, pos, 0.14, 0.14, width + 0.3);
      B.addB(U.box, P.woodDark, b.minX + 0.1, yCenter - height / 2 - 0.06, pos - width / 2 - 0.08, 0.14, height + 0.2, 0.14);
      B.addB(U.box, P.woodDark, b.minX + 0.1, yCenter - height / 2 - 0.06, pos + width / 2 + 0.08, 0.14, height + 0.2, 0.14);
      B.addB(U.box, P.woodDark, b.minX + 0.12, yCenter - 0.03, pos, 0.08, 0.07, width);
      B.addB(U.box, P.woodDark, b.minX + 0.12, yCenter - height / 2, pos, 0.08, height, 0.07);
    }
  }

  /* 불꽃(스프라이트 3겹 + 점광 + 엠버 Points) — 업데이터 등록 */
  function addFire(ctx, P, fx, fy, fz, opts = {}) {
    const scale = opts.scale || 1;
    const lightColor = opts.lightColor || 0xff8a3c;
    const baseI = opts.intensity || 34;
    const flick = opts.flicker || 0.2;
    const uid = ctx.fxSeq = (ctx.fxSeq || 0) + 1;
    const rng = mulberry32((seedBase ^ hashSeed(ctx.id)) + uid * 131);
    const spr = [];
    const defs = [
      { mat: P.flameDeep, x: 0, y: 0.1, z: -0.02, sx: 1.5, sy: 1.7, sp: 6.1 },
      { mat: P.flameMid, x: -0.06, y: 0.06, z: 0.02, sx: 1.0, sy: 1.3, sp: 7.3 },
      { mat: P.flameCore, x: 0.04, y: 0.0, z: 0.04, sx: 0.55, sy: 0.8, sp: 8.4 }
    ];
    for (const d of defs) {
      const m = P.glowSprite(d.mat.color, 0.85);
      const s = new THREE.Sprite(m);
      s.position.set(fx + d.x * scale, fy + d.y * scale, fz + d.z * scale);
      s.scale.set(d.sx * scale, d.sy * scale, 1);
      s.renderOrder = 3;
      ctx.group.add(s);
      spr.push({ s, m, baseX: d.sx * scale, baseY: d.sy * scale, baseYPos: fy + d.y * scale, sp: d.sp, ph: rng() * 6.28 });
    }
    const light = new THREE.PointLight(lightColor, baseI, opts.distance || 14, opts.decay || 1.7);
    light.position.set(fx + (opts.lx || 0), fy + (opts.ly || 0.3) * scale, fz + (opts.lz || 0.35) * scale);
    ctx.group.add(light);
    // 엠버 파티클
    const N = opts.embers || 36;
    const pos = new Float32Array(N * 3);
    const data = [];
    for (let i = 0; i < N; i++) {
      const life = 1.6 + rng() * 2.4;
      data.push({ life, age: rng() * life, vx: (rng() - 0.5) * 0.25, vz: (rng() - 0.5) * 0.16, vy: 0.45 + rng() * 0.65, sx: (rng() - 0.5) * 0.9 * scale, sz: (rng() - 0.5) * 0.4 * scale, sw: rng() * 6.28 });
    }
    for (let i = 0; i < N; i++) {
      const d = data[i], k = (i * 3);
      pos[k] = fx + d.sx; pos[k + 1] = fy + rng() * 1.4 * scale; pos[k + 2] = fz + d.sz;
    }
    const pgeo = addGeo(new THREE.BufferGeometry());
    pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pmat = addMat(new THREE.PointsMaterial({ map: P.glowTex, color: 0xffa64a, size: 0.085 * scale, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    const points = new THREE.Points(pgeo, pmat);
    points.frustumCulled = false; points.renderOrder = 3;
    ctx.group.add(points);

    ctx.updaters.push((dt, t) => {
      // 불꽃 깜빡임(시드 위상)
      if (!reducedMotion) {
        for (let i = 0; i < spr.length; i++) {
          const q = spr[i];
          const n1 = Math.sin(t * q.sp + q.ph) * 0.5 + Math.sin(t * (q.sp * 1.73) + q.ph * 2.1) * 0.3 + Math.sin(t * 13.7 + q.ph * 0.7) * 0.2;
          q.s.scale.set(q.baseX * (1 + n1 * 0.09), q.baseY * (1 + n1 * 0.16), 1);
          q.s.position.y = q.baseYPos + n1 * 0.03 * scale;
          q.m.opacity = 0.72 + n1 * 0.16;
        }
        const lf = Math.sin(t * 9.3 + uid) * 0.5 + Math.sin(t * 17.1 + uid * 2.3) * 0.3 + Math.sin(t * 4.1 + uid * 0.7) * 0.2;
        light.intensity = baseI * (1 + lf * flick);
      }
      // 엠버 상승·리셋
      const arr = pgeo.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const d = data[i];
        d.age += dt;
        if (d.age >= d.life) { d.age = 0; d.sx = (rng() - 0.5) * 0.9 * scale; d.sz = (rng() - 0.5) * 0.4 * scale; }
        const k = i * 3;
        const kf = d.age / d.life;
        arr[k] = fx + d.sx + Math.sin(t * 1.7 + d.sw) * 0.12 * kf + d.vx * d.age;
        arr[k + 1] = fy + 0.15 * scale + d.vy * d.age * (0.6 + 0.4 * (1 - kf)) * scale;
        arr[k + 2] = fz + d.sz + d.vz * d.age;
      }
      pgeo.attributes.position.needsUpdate = true;
      pmat.opacity = 0.75 + 0.2 * Math.sin(t * 5.2);
    });
    return { light, points, lightBase: baseI };
  }

  /* 작은 촛불/랜턴(발광 메시 + 선택적 점광 + 스프라이트) */
  function addFlameTiny(ctx, P, x, y, z, scale = 0.22) {
    const m = P.glowSprite(0xffc46a, 0.9);
    const s = new THREE.Sprite(m); s.position.set(x, y, z); s.scale.set(scale * 1.6, scale * 2.4, 1); s.renderOrder = 3;
    ctx.group.add(s);
    const ph = (x * 3.1 + z * 1.7);
    ctx.updaters.push((dt, t) => {
      if (reducedMotion) return;
      const n = Math.sin(t * 11 + ph) * 0.5 + Math.sin(t * 7.3 + ph * 2) * 0.5;
      s.scale.set(scale * 1.6 * (1 + n * 0.12), scale * 2.4 * (1 + n * 0.18), 1);
      m.opacity = 0.78 + n * 0.18;
    });
    return s;
  }

  function addLantern(ctx, P, x, y, z, opts = {}) {
    const U = ctx.u, B = ctx.batch;
    const s = opts.scale || 1;
    // 철제 등롱: 상단 고리·뚜껑·4기둥·유리·하단
    B.addB(U.cyl, P.iron, x, y + 0.26 * s, z, 0.3 * s, 0.06 * s, 0.3 * s);
    B.addB(U.cone, P.iron, x, y + 0.32 * s, z, 0.36 * s, 0.14 * s, 0.36 * s);
    B.addB(U.box, P.lampGlass, x, y + 0.02 * s, z, 0.17 * s, 0.24 * s, 0.17 * s);
    B.addB(U.box, P.iron, x, y - 0.02 * s, z, 0.24 * s, 0.04 * s, 0.24 * s);
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.addB(U.box, P.iron, x + ox * 0.105 * s, y + 0.02 * s, z + oz * 0.105 * s, 0.03 * s, 0.26 * s, 0.03 * s);
    if (opts.chainTop) B.addB(U.box, P.iron, x, y + 0.44 * s, z, 0.028, Math.max(0.06, opts.chainTop - (y + 0.44 * s)), 0.028);
    else if (opts.chain) B.addB(U.box, P.iron, x, y + 0.44 * s, z, 0.025, opts.chain, 0.025);
    const glow = P.glowSprite(0xffb55e, 0.5);
    const gs = new THREE.Sprite(glow); gs.position.set(x, y + 0.12 * s, z); gs.scale.set(0.9 * s, 0.9 * s, 1); gs.renderOrder = 3;
    ctx.group.add(gs);
    let light = null;
    if (opts.light) {
      light = new THREE.PointLight(opts.color || 0xffb264, opts.intensity || 16, opts.distance || 10, 1.8);
      light.position.set(x, y + 0.1 * s, z);
      ctx.group.add(light);
      const base = opts.intensity || 16, ph = x * 2.3 + z;
      ctx.updaters.push((dt, t) => {
        if (reducedMotion) return;
        light.intensity = base * (1 + Math.sin(t * 8.3 + ph) * 0.07 + Math.sin(t * 13.1 + ph * 2) * 0.05);
      });
    }
    return { light, glow: gs };
  }

  /* 오크통 */
  function addBarrel(B, U, P, x, z, d = 0.78, h = 0.95, opts = {}) {
    B.addB(U.taper, opts.mat || P.wood, x, 0, z, d, h, d);
    B.addB(U.cylLo, P.iron, x, h * 0.14, z, d * 0.94, 0.06, d * 0.94);
    B.addB(U.cylLo, P.iron, x, h * 0.78, z, d * 0.94, 0.06, d * 0.94);
    B.addB(U.cylLo, P.woodDark, x, h - 0.01, z, d * 0.82, 0.04, d * 0.82);
  }

  /* 약병 */
  function addBottle(B, U, P, mat, x, y0, z, s = 1) {
    B.addB(U.cyl, mat, x, y0, z, 0.11 * s, 0.26 * s, 0.11 * s);
    B.addB(U.sphere, mat, x, y0 + 0.27 * s, z, 0.11 * s, 0.09 * s, 0.11 * s);
    B.addB(U.cyl, mat, x, y0 + 0.31 * s, z, 0.05 * s, 0.1 * s, 0.05 * s);
    B.addB(U.cyl, P.woodLight, x, y0 + 0.4 * s, z, 0.055 * s, 0.045 * s, 0.055 * s);
  }

  /* 원목 테이블 + 벤치 세트 */
  function addTableSet(ctx, P, cx, cz, w, d, opts = {}) {
    const U = ctx.u, B = ctx.batch;
    const topY = 0.76;
    B.addB(U.box, P.woodLight, cx, topY, cz, w, 0.09, d);
    B.addB(U.box, P.wood, cx, topY - 0.13, cz, w - 0.3, 0.08, d - 0.2);
    const lx = w / 2 - 0.28;
    for (const sx of [-1, 1]) {
      B.addB(U.box, P.woodDark, cx + sx * lx, 0, cz, 0.14, topY - 0.09, d * 0.72);
      B.addB(U.box, P.woodDark, cx + sx * lx, 0, cz, 0.22, 0.09, d * 0.86);
    }
    for (const sz of [-1, 1]) {
      const bz = cz + sz * (d / 2 + 0.30);
      B.addB(U.box, P.wood, cx, 0.44, bz, w - 0.1, 0.07, 0.32);
      B.addB(U.box, P.woodDark, cx - w / 2 + 0.25, 0, bz, 0.12, 0.44, 0.26);
      B.addB(U.box, P.woodDark, cx + w / 2 - 0.25, 0, bz, 0.12, 0.44, 0.26);
    }
    if (opts.items !== false) {
      // 머그컵 · 접시 · 촛대
      B.addB(U.cyl, P.steel, cx - w * 0.24, topY + 0.09, cz + d * 0.1, 0.11, 0.15, 0.11);
      B.addB(U.cyl, P.woodLight, cx + w * 0.2, topY + 0.09, cz - d * 0.1, 0.24, 0.03, 0.24);
      B.addB(U.cyl, P.clothCream, cx + w * 0.02, topY + 0.09, cz + d * 0.2, 0.09, 0.13, 0.09);
      if (opts.candle !== false) {
        B.addB(U.cyl, P.wax, cx + w * 0.3, topY + 0.09, cz + d * 0.16, 0.05, 0.16, 0.05);
        addFlameTiny(ctx, P, cx + w * 0.3, topY + 0.32, cz + d * 0.16, 0.16);
      }
    }
  }

  /* ═════════════════════════════════════════════════════════════════════════
     1) 여관 「잿빛 멧돼지」 — 벽난로 · 술대 · 테이블 3 · 계단/침구 · 룬 · NPC 3
     ═════════════════════════════════════════════════════════════════════════ */
  function buildInnScene(ctx, P) {
    const U = ctx.u, B = ctx.batch, b = ctx.def.bounds;
    const rng = mulberry32(seedBase ^ hashSeed('inn:scene'));

    // ── 벽난로 (충돌체 x -6.85..-3.95, z -6..-4.7) ──
    const fx = -5.4, fz = -5.45;
    B.addB(U.box, P.stone, fx, 0, fz, 2.9, 0.35, 1.1);
    B.addB(U.box, P.stoneLight, fx, 0, b.minZ + 0.55, 3.2, 0.16, 1.5); // 앞 화로대 판석
    B.addB(U.box, P.stoneDark, fx - 1.2, 0.1, fz - 0.05, 0.52, 1.45, 1.0);
    B.addB(U.box, P.stoneDark, fx + 1.2, 0.1, fz - 0.05, 0.52, 1.45, 1.0);
    B.addB(U.box, P.stoneDark, fx, 1.55, fz - 0.05, 3.05, 0.26, 1.14); // 상단 아치 빔
    B.addB(U.box, P.woodDark, fx, 1.81, fz + 0.1, 3.3, 0.16, 1.3); // 맨틀 선반
    B.addB(U.box, P.wood, fx, 1.97, fz + 0.1, 2.6, 0.06, 0.5);
    // 굴뚝 몸통(위로 벽까지)
    B.addB(U.box, P.stone, fx, 1.97, fz - 0.28, 2.15, ctx.def.wallHeight - 1.97, 0.68);
    // 화구(검은 입구) + 장작 + 숯불
    B.addB(U.box, P.soot, fx, 0.38, fz + 0.32, 1.62, 1.12, 0.34);
    B.addB(U.box, P.coalHot, fx, 0.42, fz + 0.34, 1.3, 0.16, 0.42);
    for (let i = 0; i < 4; i++) {
      B.addB(U.cyl, P.woodDark, fx - 0.45 + i * 0.3, 0.52, fz + 0.36, 0.16, 0.9, 0.16, 0, 0, Math.PI / 2 + (i - 1.5) * 0.16);
    }
    // 맨틀 위 소품 — 촛대 2 · 주전자 · 방패
    B.addB(U.cyl, P.brass, fx - 1.15, 1.97, fz + 0.12, 0.12, 0.2, 0.12);
    B.addB(U.cyl, P.wax, fx - 1.15, 2.17, fz + 0.12, 0.05, 0.16, 0.05);
    addFlameTiny(ctx, P, fx - 1.15, 2.42, fz + 0.12, 0.16);
    B.addB(U.cyl, P.brass, fx + 1.12, 1.97, fz + 0.12, 0.12, 0.2, 0.12);
    B.addB(U.cyl, P.wax, fx + 1.12, 2.17, fz + 0.12, 0.05, 0.16, 0.05);
    addFlameTiny(ctx, P, fx + 1.12, 2.42, fz + 0.12, 0.16);
    B.addB(U.cyl, P.steelDark, fx + 0.2, 1.97, fz + 0.1, 0.3, 0.34, 0.3);
    B.addB(U.box, P.woodRed, fx - 0.2, 2.08, fz - 0.9, 1.05, 0.7, 0.08); // 굴뚝 위 방패 문양 판
    B.addB(U.cyl, P.woodRed, fx - 0.2, 2.28, fz - 0.86, 0.95, 0.08, 0.95, 0, Math.PI / 2, 0);
    B.addB(U.cyl, P.brass, fx - 0.2, 2.28, fz - 0.83, 0.3, 0.05, 0.3, 0, Math.PI / 2, 0);
    // 장작 더미(좌측 난로대 위)
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) {
      B.addB(U.cyl, P.woodRed, fx - 1.28 + i * 0.17 + r * 0.08, 0.36 + r * 0.15, fz + 0.45, 0.14, 0.62, 0.14, 0, 0, Math.PI / 2);
    }
    addFire(ctx, P, fx, 0.62, fz + 0.5, { scale: 1.0, intensity: 46, distance: 15, embers: 40, lx: 0, ly: 0.45, lz: 0.55 });
    // 촛불 잔광(작은 점광)
    const cand = new THREE.PointLight(0xffb060, 6, 5, 2.0); cand.position.set(fx, 2.45, fz + 0.2); ctx.group.add(cand);

    // ── 술대(바) (충돌체 x -0.1..4.9, z -5.25..-3.65) ──
    const barX = 2.4, barZ = -4.55;
    B.addB(U.box, P.wood, barX, 0.06, barZ, 5.0, 1.0, 0.55);
    B.addB(U.box, P.woodDark, barX, 0.06, barZ - 0.26, 5.0, 1.0, 0.08);
    for (let i = 0; i < 5; i++) B.addB(U.box, P.woodDark, 0.35 + i * 1.02, 0.16, barZ + 0.29, 0.7, 0.8, 0.05);
    B.addB(U.box, P.woodLight, barX, 1.06, barZ, 5.24, 0.13, 0.92);
    B.addB(U.cyl, P.brass, barX, 0.24, barZ + 0.36, 0.06, 4.9, 0.06, 0, 0, Math.PI / 2); // 황동 발걸이
    // 바 뒤 선반 2단 + 병·머그
    B.addB(U.box, P.woodDark, barX, 1.52, -5.82, 4.9, 0.1, 0.32);
    B.addB(U.box, P.woodDark, barX, 2.06, -5.82, 4.9, 0.1, 0.32);
    const swatches = [P.potionAmber, P.potionGreen, P.potionRed, P.potionBlue, P.woodLight, P.potionPurple];
    for (let i = 0; i < 12; i++) {
      const x = 0.25 + i * 0.39;
      addBottle(B, U, P, swatches[i % swatches.length], x, 1.62, -5.83, 0.95 + rng() * 0.25);
    }
    for (let i = 0; i < 8; i++) {
      const x = 0.42 + i * 0.58;
      B.addB(U.cyl, i % 2 ? P.steel : P.clothCream, x, 2.16, -5.83, 0.1, 0.14, 0.1);
    }
    // 카운터 위 물건
    B.addB(U.cyl, P.clothCream, 0.7, 1.19, barZ + 0.1, 0.11, 0.15, 0.11);
    B.addB(U.cyl, P.clothCream, 1.45, 1.19, barZ - 0.1, 0.11, 0.15, 0.11);
    B.addB(U.cyl, P.steel, 3.4, 1.19, barZ + 0.08, 0.11, 0.15, 0.11);
    addBottle(B, U, P, P.potionAmber, 4.35, 1.19, barZ - 0.12, 1.1);
    addBottle(B, U, P, P.potionRed, 4.05, 1.19, barZ - 0.05, 0.9);
    addLantern(ctx, P, 2.4, 1.22, barZ - 0.15, { scale: 0.95, light: true, intensity: 11, distance: 7.5, color: 0xffb45e });
    // 바 앞 의자 3개(충돌체 bar 에 포함)
    for (const sx of [0.8, 2.4, 4.0]) {
      B.addB(U.cyl, P.woodDark, sx, 0, -3.95, 0.34, 0.62, 0.34);
      B.addB(U.cyl, P.woodLight, sx, 0.62, -3.95, 0.38, 0.07, 0.38);
    }

    addRoomSign(ctx, P, '잿빛 멧돼지', 2.4, 2.98, -5.72, 1.0);

    // ── 계단 + 침구(북동 코너) (충돌체 x 5.3..8, z -6..-4.1) ──
    for (let i = 0; i < 6; i++) {
      B.addB(U.box, P.wood, 6.6, 0, -4.35 - i * 0.28, 2.3, 0.24 * (i + 1), 0.3);
    }
    B.addB(U.box, P.woodDark, 6.6, 1.44, -5.78, 2.3, 0.06, 0.42); // 상단 착지
    B.addB(U.box, P.woodDark, 5.42, 0, -5.05, 0.14, 1.5, 1.95); // 옆 판
    // 난간 기둥 + 손잡이
    B.addB(U.box, P.woodDark, 5.42, 0, -4.35, 0.16, 1.2, 0.16);
    B.addB(U.box, P.woodDark, 5.42, 0, -4.68, 0.16, 1.5, 0.16);
    B.addB(U.box, P.woodDark, 5.42, 0, -5.0, 0.16, 1.8, 0.16);
    B.addB(U.box, P.woodLight, 5.42, 1.18, -4.7, 0.12, 0.12, 1.55, 0, 0.5, 0);
    // 착지 침구(접힌 담요·베개·촛불) — 휴식 분위기
    B.addB(U.box, P.clothRed, 6.25, 1.5, -5.82, 0.95, 0.16, 0.5);
    B.addB(U.box, P.clothCream, 6.25, 1.66, -5.82, 0.8, 0.08, 0.4);
    B.addB(U.sphere, P.clothCream, 7.2, 1.54, -5.84, 0.44, 0.24, 0.34);
    B.addB(U.cyl, P.wax, 6.95, 1.5, -5.62, 0.05, 0.16, 0.05);
    addFlameTiny(ctx, P, 6.95, 1.74, -5.62, 0.16);
    // 계단 아래 벽 등잔
    addLantern(ctx, P, 7.55, 1.95, -4.9, { scale: 0.8 });

    // ── 테이블 3세트 + 룬 ──
    addTableSet(ctx, P, -4.7, 0.2, 2.0, 0.95);
    addTableSet(ctx, P, 1.7, 0.5, 2.2, 0.95);
    addTableSet(ctx, P, 5.1, 2.6, 1.7, 0.85, { candle: false });
    const rugTex = addTex(texRug()); rugTex.repeat.set(1, 1);
    const rugMat = addMat(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.96 }));
    const rug = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(4.0, 2.5)), rugMat);
    rug.rotation.x = -Math.PI / 2; rug.position.set(-2.2, 0.012, -3.3); rug.receiveShadow = true;
    ctx.group.add(rug);
    // 문 앞 작은 러너
    const rug2 = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(2.0, 1.0)), rugMat);
    rug2.rotation.x = -Math.PI / 2; rug2.position.set(0, 0.013, 3.5); rug2.receiveShadow = true;
    ctx.group.add(rug2);

    // ── 서쪽 벽 오크통 2개 ──
    addBarrel(B, U, P, -7.42, -2.55, 0.82, 1.0);
    addBarrel(B, U, P, -7.42, -1.68, 0.78, 0.92);

    // ── 벽 장식: 동쪽 창문 + 달빛, 서쪽 깃발, 벽 토치 ──
    addWindow(ctx, P, 'east', -1.6, 2.6, 1.5, 2.05);
    // 초록/금 깃발(서쪽 벽)
    B.addB(U.box, P.clothGreen, b.minX + 0.16, 1.35, 1.4, 0.05, 1.55, 0.85);
    B.addB(U.box, P.brass, b.minX + 0.19, 2.55, 1.4, 0.05, 0.16, 0.95);
    B.addB(U.box, P.brass, b.minX + 0.19, 1.5, 1.4, 0.05, 0.09, 0.9);
    // 벽 토치(북서 벽)
    B.addB(U.box, P.iron, -7.35, 1.9, 3.3, 0.08, 0.5, 0.12);
    B.addB(U.box, P.iron, -7.24, 2.28, 3.3, 0.24, 0.08, 0.14);
    addFlameTiny(ctx, P, -7.16, 2.5, 3.3, 0.2);
    addLantern(ctx, P, 0.55, 2.5, 0.9, { scale: 1.05, chainTop: ctx.def.wallHeight, light: true, intensity: 26, distance: 12, color: 0xffb264 });
    addLantern(ctx, P, 4.7, 2.55, 0.5, { scale: 0.95, chainTop: ctx.def.wallHeight, light: true, intensity: 15, distance: 9, color: 0xffb264 });

    // ── 조명 ──
    const hemi = new THREE.HemisphereLight(0x3a4a70, 0x4a2c18, 0.85);
    ctx.group.add(hemi);
    const moon = new THREE.DirectionalLight(0x9fbaff, 1.55);
    moon.position.set(10.5, 7.0, 0.2);
    moon.target.position.set(-2.5, 0, -1.6);
    ctx.group.add(moon); ctx.group.add(moon.target);
    if (shadowsOn) {
      moon.castShadow = true;
      moon.shadow.mapSize.set(isSmall ? 512 : 1024, isSmall ? 512 : 1024);
      moon.shadow.camera.left = -10; moon.shadow.camera.right = 10; moon.shadow.camera.top = 8; moon.shadow.camera.bottom = -8;
      moon.shadow.camera.near = 1; moon.shadow.camera.far = 30;
      moon.shadow.bias = -0.0015;
    }
  }

  /* ═════════════════════════════════════════════════════════════════════════
     2) 대장간 「브란의 화덕」 — 벽돌 화덕 · 모루 · 무기 거치대 · 담금통 · 작업대
     ═════════════════════════════════════════════════════════════════════════ */
  function buildForgeScene(ctx, P) {
    const U = ctx.u, B = ctx.batch, b = ctx.def.bounds;
    const rng = mulberry32(seedBase ^ hashSeed('forge:scene'));

    // ── 벽돌 화덕 (충돌체 x -5.9..-3.1, z -5.5..-4.15) ──
    const fx = -4.5, fz = -4.86;
    const brickTex = addTex(texBrick()); brickTex.repeat.set(2.2, 2.0);
    const brickMat = addMat(new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.93 }));
    B.addB(U.box, brickMat, fx, 0, fz, 2.8, 2.25, 1.34);
    B.addB(U.box, brickMat, fx, 2.25, fz - 0.06, 2.55, 0.55, 1.16);
    B.addB(U.box, brickMat, fx, 2.8, fz - 0.1, 1.45, ctx.def.wallHeight - 2.8, 0.95);
    B.addB(U.box, P.stoneDark, fx, 2.2, fz + 0.56, 2.95, 0.14, 0.3); // 상단 선반
    // 아치 화구
    B.addB(U.box, P.soot, fx, 0.62, fz + 0.6, 1.72, 1.05, 0.3);
    B.addB(U.box, brickMat, fx - 0.98, 0.5, fz + 0.62, 0.3, 1.3, 0.26);
    B.addB(U.box, brickMat, fx + 0.98, 0.5, fz + 0.62, 0.3, 1.3, 0.26);
    B.addB(U.box, brickMat, fx, 1.62, fz + 0.62, 2.26, 0.3, 0.26);
    B.addB(U.box, P.coalHot, fx, 0.64, fz + 0.66, 1.42, 0.2, 0.42); // 숯불
    // 숯덩이 몇 개(빛나는 덩어리)
    for (let i = 0; i < 5; i++) {
      B.addB(U.box, i % 2 ? P.coalHot : P.coal, fx - 0.5 + i * 0.25, 0.8, fz + 0.68 + (rng() - 0.5) * 0.2, 0.2, 0.14, 0.2, rng());
    }
    addFire(ctx, P, fx, 0.92, fz + 0.74, { scale: 1.5, intensity: 62, distance: 16, embers: 54, lightColor: 0xff7a30, lx: 0, ly: 0.35, lz: 0.5 });
    // 화덕 위 아치 장식 쇠사슬
    B.addB(U.box, P.iron, fx - 0.98, 2.2, fz + 0.6, 0.05, 0.5, 0.05);
    B.addB(U.box, P.iron, fx + 0.98, 2.2, fz + 0.6, 0.05, 0.5, 0.05);

    // ── 풀무 (x -3.05..-2.05, z -5.5..-4.55) ──
    B.addB(U.box, P.woodDark, -2.55, 0, -5.0, 0.95, 0.14, 0.85);
    B.addB(U.box, P.wood, -2.55, 0.14, -5.0, 0.86, 0.5, 0.76);
    B.addB(U.box, P.leather, -2.55, 0.64, -5.0, 0.72, 0.2, 0.62);
    B.addB(U.box, P.woodDark, -2.55, 0.84, -5.0, 0.8, 0.07, 0.7);
    B.addB(U.box, P.woodLight, -2.55, 0.9, -4.92, 0.08, 0.66, 0.08, 0, 0.35, 0);
    B.addB(U.cyl, P.iron, -3.06, 0.5, -4.95, 0.12, 0.42, 0.12, 0, 0, Math.PI / 2);

    // ── 모루(절차 폴백 · GLB 교체 앵커) (충돌체 x -2.0..-1.0, z -2.7..-1.7) ──
    const anvilGroup = new THREE.Group(); anvilGroup.name = 'anvilAnchor'; anvilGroup.position.set(-1.5, 0, -2.2);
    ctx.group.add(anvilGroup);
    const anvilFallback = new THREE.Group(); anvilFallback.name = 'anvilFallback'; anvilGroup.add(anvilFallback);
    const keep = [];
    const addPart = (grp, unit, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(unit, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m;
    };
    addPart(anvilFallback, U.cyl, P.wood, 0, 0.26, 0, 0.68, 0.52, 0.68); // 참나무 토막
    addPart(anvilFallback, U.cyl, P.woodLight, 0, 0.53, 0, 0.64, 0.05, 0.64);
    addPart(anvilFallback, U.box, P.iron, 0, 0.62, 0, 0.34, 0.16, 0.3); // 모루 허리
    addPart(anvilFallback, U.box, P.steel, 0, 0.78, 0, 0.72, 0.16, 0.32); // 모루 상판
    addPart(anvilFallback, U.box, P.steelDark, 0, 0.79, 0, 0.86, 0.13, 0.26);
    addPart(anvilFallback, U.cone, P.steelDark, 0.5, 0.8, 0, 0.24, 0.42, 0.22, 0, 0, -Math.PI / 2); // 뿔
    addPart(anvilFallback, U.box, P.steelDark, -0.4, 0.8, 0, 0.2, 0.12, 0.24);
    addPart(anvilFallback, U.cyl, P.woodLight, -0.2, 0.9, 0.1, 0.05, 0.34, 0.05, 0.9, 0.3, 0.5); // 망치
    addPart(anvilFallback, U.box, P.iron, -0.03, 0.99, 0.22, 0.2, 0.09, 0.09, 0.9, 0.3, 0.5);
    ctx.anchors.anvil = { group: anvilGroup, fallback: anvilFallback, height: 0.98 };
    // 모루 옆 석탄 양동이
    addBarrel(B, U, P, -2.35, -2.05, 0.46, 0.42, { mat: P.woodDark });
    B.addB(U.sphere, P.coal, -2.35, 0.44, -2.05, 0.4, 0.16, 0.4);

    // ── 무기 거치대(절차 폴백 · GLB 교체 앵커) (충돌체 x 3.5..6.3, z -5.5..-4.35) ──
    const rackGroup = new THREE.Group(); rackGroup.name = 'weaponRackAnchor'; rackGroup.position.set(4.9, 0, -4.92);
    ctx.group.add(rackGroup);
    const rackFallback = new THREE.Group(); rackFallback.name = 'weaponRackFallback'; rackGroup.add(rackFallback);
    addPart(rackFallback, U.box, P.woodDark, 0, 0.08, 0, 2.5, 0.16, 0.56);
    addPart(rackFallback, U.box, P.woodDark, -1.1, 0.16, 0, 0.14, 1.78, 0.14);
    addPart(rackFallback, U.box, P.woodDark, 1.1, 0.16, 0, 0.14, 1.78, 0.14);
    addPart(rackFallback, U.box, P.wood, 0, 1.2, 0, 2.3, 0.11, 0.1);
    addPart(rackFallback, U.box, P.wood, 0, 1.72, 0, 2.3, 0.11, 0.1);
    // 검 3자루
    for (const sx of [-0.62, -0.2, 0.22]) {
      addPart(rackFallback, U.box, P.steel, sx, 1.0, 0.1, 0.085, 1.15, 0.03, 0, 0, sx === -0.2 ? 0.03 : -0.03);
      addPart(rackFallback, U.box, P.brass, sx, 1.56, 0.1, 0.26, 0.07, 0.06, 0, 0, 0.03);
      addPart(rackFallback, U.box, P.leatherDark, sx, 1.68, 0.1, 0.07, 0.22, 0.07);
    }
    // 도끼
    addPart(rackFallback, U.cyl, P.woodLight, 0.72, 1.12, 0.08, 0.07, 1.4, 0.07);
    addPart(rackFallback, U.box, P.steelDark, 0.72, 1.74, 0.08, 0.4, 0.26, 0.05);
    // 원형 방패
    addPart(rackFallback, U.cyl, P.woodRed, -0.72, 0.94, 0.16, 0.62, 0.08, 0.62, Math.PI / 2, 0, 0);
    addPart(rackFallback, U.cyl, P.brass, -0.72, 0.94, 0.2, 0.2, 0.05, 0.2, Math.PI / 2, 0, 0);
    ctx.anchors.weaponRack = { group: rackGroup, fallback: rackFallback, height: 1.9 };
    addRoomSign(ctx, P, '브란의 화덕', 4.9, 3.04, -5.34, 0.92);

    // ── 담금통 (x -3.75..-2.85, z -1.95..-1.05) ──
    addBarrel(B, U, P, -3.3, -1.5, 0.86, 0.86, { mat: P.woodDark });
    B.addB(U.cyl, P.water, -3.3, 0.83, -1.5, 0.74, 0.04, 0.74);
    // 수증기 스프라이트 3
    const steamMat = P.glowSprite(0xbfd6e6, 0.28);
    for (let i = 0; i < 3; i++) {
      const sm = P.glowSprite(0xbfd6e6, 0.26);
      const sp = new THREE.Sprite(sm); sp.position.set(-3.3 + (i - 1) * 0.14, 0.95 + i * 0.16, -1.5); sp.scale.set(0.5 + i * 0.16, 0.5 + i * 0.16, 1); sp.renderOrder = 2;
      ctx.group.add(sp);
      ctx.updaters.push((dt, t) => { if (reducedMotion) return; sp.position.y = 0.92 + i * 0.2 + ((t * 0.3 + i * 0.33) % 1) * 0.55; sm.opacity = 0.26 * (1 - ((t * 0.3 + i * 0.33) % 1)); });
    }

    // ── 작업대 (x 0..2.6, z -3.8..-2.8) ──
    const wx = 1.3, wz = -3.3;
    B.addB(U.box, P.woodDark, wx, 0.88, wz, 2.6, 0.14, 1.0);
    B.addB(U.box, P.wood, wx, 0.78, wz, 2.4, 0.1, 0.86);
    for (const [ox, oz] of [[-1.12, -0.38], [1.12, -0.38], [-1.12, 0.38], [1.12, 0.38]]) B.addB(U.box, P.woodDark, wx + ox, 0, wz + oz, 0.16, 0.78, 0.16);
    B.addB(U.box, P.wood, wx, 0.2, wz, 2.2, 0.08, 0.7);
    // 작업대 위: 망치 · 집게 · 쇠주괴 · 흉갑 · 도면
    B.addB(U.box, P.woodLight, wx - 0.75, 1.02, wz + 0.2, 0.06, 0.42, 0.06, 0.6);
    B.addB(U.box, P.steel, wx - 0.9, 1.04, wz + 0.33, 0.24, 0.1, 0.1, 0.6);
    B.addB(U.box, P.iron, wx - 0.25, 1.03, wz - 0.15, 0.05, 0.48, 0.05, 1.2);
    B.addB(U.box, P.iron, wx - 0.12, 1.03, wz - 0.15, 0.05, 0.48, 0.05, 1.35);
    B.addB(U.box, P.gold, wx + 0.35, 1.02, wz + 0.2, 0.3, 0.1, 0.14, 0.25);
    B.addB(U.box, P.gold, wx + 0.4, 1.12, wz + 0.18, 0.3, 0.1, 0.14, 0.25);
    B.addB(U.box, P.steelDark, wx + 0.42, 1.02, wz - 0.2, 0.3, 0.1, 0.14, -0.2);
    // 흉갑(간이)
    B.addB(U.cyl, P.steelDark, wx + 0.92, 1.02, wz - 0.05, 0.46, 0.4, 0.3);
    B.addB(U.sphere, P.steelDark, wx + 0.72, 1.32, wz - 0.05, 0.2, 0.14, 0.22);
    B.addB(U.sphere, P.steelDark, wx + 1.12, 1.32, wz - 0.05, 0.2, 0.14, 0.22);
    B.addB(U.box, P.paper, wx - 0.5, 1.02, wz - 0.26, 0.5, 0.02, 0.36, 0.18);

    // ── 숯더미 · 쇠주괴 (x 2.5..3.4, z -5.5..-4.7) ──
    B.addB(U.sphere, P.coal, 2.95, 0.14, -5.1, 0.95, 0.5, 0.8);
    B.addB(U.sphere, P.coal, 2.8, 0.4, -5.15, 0.5, 0.34, 0.45);
    B.addB(U.box, P.steelDark, 2.72, 0.02, -4.86, 0.34, 0.14, 0.18, 0.2);
    B.addB(U.box, P.steelDark, 2.78, 0.16, -4.86, 0.34, 0.14, 0.18, -0.1);
    B.addB(U.box, P.gold, 3.15, 0.02, -4.88, 0.32, 0.13, 0.17, 0.35);

    // ── 숫돌대 (x -6.1..-5.3, z 0.3..1.1) ──
    B.addB(U.box, P.woodDark, -5.7, 0, 0.7, 0.2, 0.66, 0.7);
    B.addB(U.box, P.woodDark, -5.7, 0, 0.36, 0.76, 0.2, 0.16);
    B.addB(U.box, P.woodDark, -5.7, 0, 1.04, 0.76, 0.2, 0.16);
    B.addB(U.cyl, P.stoneLight, -5.7, 0.66, 0.7, 0.72, 0.16, 0.72, 0, 0, Math.PI / 2);
    B.addB(U.box, P.water, -5.7, 0.98, 0.7, 0.5, 0.04, 0.36);

    // ── 물통 (x 4.3..6.1, z 1.4..2.2) ──
    B.addB(U.box, P.wood, 5.2, 0, 1.8, 1.8, 0.55, 0.78);
    B.addB(U.box, P.woodDark, 5.2, 0.55, 1.8, 1.9, 0.08, 0.88);
    B.addB(U.box, P.water, 5.2, 0.5, 1.8, 1.62, 0.05, 0.62);
    B.addB(U.cyl, P.iron, 4.7, 0.58, 1.8, 0.1, 0.5, 0.1, 0.5);

    // ── 자재 상자(남서) · 오크통(남동) ──
    B.addB(U.box, P.wood, -5.95, 0, 4.2, 1.15, 0.8, 1.15, 0.14);
    B.addB(U.box, P.woodDark, -5.86, 0.8, 4.12, 0.9, 0.36, 0.9, 0.14);
    B.addB(U.box, P.woodLight, -6.44, 0.64, 4.2, 0.3, 0.12, 1.2, 0.14);
    addBarrel(B, U, P, 5.68, 3.95, 0.8, 0.98);
    addBarrel(B, U, P, 6.2, 4.4, 0.74, 0.9, { mat: P.woodDark });
    addBarrel(B, U, P, 5.6, 4.5, 0.7, 0.84);

    // ── 서쪽 벽 걸이 도구(집게·망치 실루엣) ──
    B.addB(U.box, P.iron, b.minX + 0.18, 1.75, -2.0, 0.06, 0.08, 3.0);
    for (let i = 0; i < 5; i++) {
      const z = -3.2 + i * 0.6;
      B.addB(U.box, P.iron, b.minX + 0.2, 1.32, z, 0.04, 0.5, 0.045);
      B.addB(U.box, P.steel, b.minX + 0.2, 1.26 + (i % 2) * 0.1, z, 0.08, 0.16, 0.2);
    }
    // 동쪽 벽 창 2개 + 달빛
    addWindow(ctx, P, 'east', -2.4, 1.5, 1.35, 2.35);
    addWindow(ctx, P, 'east', 0.4, 1.5, 1.35, 2.35);
    // 천장 등잔(작업대 위) + 화덕 옆 등잔
    addLantern(ctx, P, 1.3, 2.62, -3.3, { scale: 1.15, chainTop: ctx.def.wallHeight, light: true, intensity: 20, distance: 11, color: 0xffa85a });
    addLantern(ctx, P, 4.3, 2.6, -4.3, { scale: 0.9, chainTop: ctx.def.wallHeight, light: true, intensity: 13, distance: 9, color: 0xffa85a });
    addLantern(ctx, P, 6.2, 2.55, 3.3, { scale: 0.8, chainTop: ctx.def.wallHeight, light: true, intensity: 12, distance: 8.5, color: 0xffa85a });
    // 벽 방패·표적 장식(북서 코너)
    B.addB(U.cyl, P.woodRed, b.minX + 0.22, 2.5, -4.0, 0.72, 0.08, 0.72, 0, 0, Math.PI / 2);
    B.addB(U.cyl, P.brass, b.minX + 0.26, 2.5, -4.0, 0.24, 0.04, 0.24, 0, 0, Math.PI / 2);

    // ── 조명 ──
    const hemi = new THREE.HemisphereLight(0x3e4e74, 0x4a2a1a, 1.35);
    ctx.group.add(hemi);
    ctx.group.add(new THREE.AmbientLight(0x40374a, 0.55));
    const moon = new THREE.DirectionalLight(0x8ea8e0, 1.25);
    moon.position.set(11, 7.2, 2.4);
    moon.target.position.set(-1.5, 0, -0.5);
    ctx.group.add(moon); ctx.group.add(moon.target);
    if (shadowsOn) {
      moon.castShadow = true;
      moon.shadow.mapSize.set(isSmall ? 512 : 1024, isSmall ? 512 : 1024);
      moon.shadow.camera.left = -10; moon.shadow.camera.right = 10; moon.shadow.camera.top = 8; moon.shadow.camera.bottom = -8;
      moon.shadow.camera.near = 1; moon.shadow.camera.far = 30;
      moon.shadow.bias = -0.0015;
    }
  }

  /* ═════════════════════════════════════════════════════════════════════════
     3) 잡화점 「만물상」 — 약병 선반 · 카운터(저울·장부) · 상자 · 지도 통 · 등롱
     ═════════════════════════════════════════════════════════════════════════ */
  function buildShopScene(ctx, P) {
    const U = ctx.u, B = ctx.batch, b = ctx.def.bounds;
    const rng = mulberry32(seedBase ^ hashSeed('shop:scene'));

    // ── 북쪽 약병 선반 (충돌체 x -5.6..3.2, z -5.5..-4.75) ──
    //   ※ 속이 뚫린 개방형 선반(뒤판·옆판·선반판만) — 안이 막힌 상자로 산출하면 약병이 묻힌다.
    const sx = -1.2, sz = -5.02, sw = 8.8;
    B.addB(U.box, P.wood, sx, 0, sz - 0.3, sw - 0.1, 2.6, 0.05); // 벽 쪽 뒤판
    B.addB(U.box, P.woodDark, sx - sw / 2 + 0.07, 0, sz + 0.02, 0.14, 2.6, 0.78); // 좌 옆판
    B.addB(U.box, P.woodDark, sx + sw / 2 - 0.07, 0, sz + 0.02, 0.14, 2.6, 0.78); // 우 옆판
    B.addB(U.box, P.woodDark, sx, 0, sz + 0.04, sw - 0.28, 0.12, 0.76); // 하부 받침
    B.addB(U.box, P.woodDark, sx, 2.6, sz + 0.02, sw + 0.14, 0.12, 0.84); // 상단 캡
    const shelfYs = [0.12, 0.74, 1.36, 1.98, 2.6];
    for (const y of shelfYs) B.addB(U.box, P.wood, sx, y, sz + 0.02, sw - 0.3, 0.07, 0.64);
    // 5단 × 약병·항아리·두루마리·책 — 4개 진열열(2.6m 판 위는 상단 캡)
    const potMats = [P.potionRed, P.potionBlue, P.potionGreen, P.potionPurple, P.potionAmber, P.potionTeal];
    for (let r = 0; r < 4; r++) {
      const y0 = shelfYs[r] + 0.075;
      let x = sx - sw / 2 + 0.62;
      let k = 0;
      while (x < sx + sw / 2 - 0.6) {
        const kind = Math.floor(rng() * 6);
        const s = 0.92 + rng() * 0.24;
        if (kind <= 3) {
          addBottle(B, U, P, potMats[Math.floor(rng() * potMats.length)], x, y0, sz + 0.04 + (rng() - 0.5) * 0.16, s);
          x += 0.38 + rng() * 0.08;
        } else if (kind === 4) {
          // 항아리
          B.addB(U.taper, P.stoneLight, x, y0, sz + 0.04, 0.32 * s, 0.28 * s, 0.32 * s);
          B.addB(U.cyl, P.wood, x, y0 + 0.28 * s, sz + 0.04, 0.24 * s, 0.035, 0.24 * s);
          x += 0.46;
        } else {
          // 책 3권
          const cols = [P.clothRed, P.clothBlue, P.clothGreen, P.clothPurple, P.woodLight];
          for (let j = 0; j < 3; j++) B.addB(U.box, cols[(k + j) % cols.length], x + 0.03, y0, sz + 0.04 + j * 0.16, 0.26, 0.24 + j * 0.03, 0.09);
          x += 0.5;
        }
        k++;
      }
    }
    // 간판(만물상) — 북쪽 벽 상단
    addRoomSign(ctx, P, '만물상', 0.0, 3.03, -5.38, 0.95);

    // ── 카운터 (충돌체 x -2.4..2.6, z -1.9..-0.9) ──
    const cx = 0.1, cz = -1.4;
    B.addB(U.box, P.wood, cx, 0.05, cz, 5.0, 1.0, 0.72);
    for (let i = 0; i < 5; i++) B.addB(U.box, P.woodDark, cx - 2.0 + i * 1.0, 0.14, cz + 0.37, 0.74, 0.8, 0.05);
    B.addB(U.box, P.woodLight, cx, 1.05, cz, 5.24, 0.12, 1.02);
    B.addB(U.box, P.brass, cx, 0.98, cz + 0.39, 5.1, 0.05, 0.05);
    // 카운터 위: 황동 저울 · 장부 · 깃펜 · 약병 · 등잔
    // 저울
    B.addB(U.cyl, P.brass, -1.6, 1.17, cz, 0.26, 0.05, 0.26);
    B.addB(U.cyl, P.brass, -1.6, 1.22, cz, 0.05, 0.42, 0.05);
    B.addB(U.box, P.brass, -1.6, 1.64, cz, 0.72, 0.045, 0.05);
    B.addB(U.cyl, P.brass, -1.93, 1.42, cz, 0.22, 0.03, 0.22);
    B.addB(U.cyl, P.brass, -1.27, 1.42, cz, 0.22, 0.03, 0.22);
    B.addB(U.box, P.iron, -1.93, 1.43, cz, 0.01, 0.22, 0.01);
    B.addB(U.box, P.iron, -1.27, 1.43, cz, 0.01, 0.22, 0.01);
    // 장부 + 깃펜 + 잉크병
    B.addB(U.box, P.leatherDark, -0.5, 1.17, cz + 0.05, 0.56, 0.06, 0.4, 0.12);
    B.addB(U.box, P.paper, -0.5, 1.2, cz + 0.05, 0.48, 0.03, 0.34, 0.12);
    B.addB(U.box, P.bone, 0.05, 1.22, cz + 0.16, 0.03, 0.03, 0.34, 0.5, 0.4, 0);
    B.addB(U.cyl, P.clothDark, 0.22, 1.17, cz + 0.05, 0.1, 0.1, 0.1);
    addBottle(B, U, P, P.potionTeal, 0.75, 1.17, cz - 0.05, 1.2);
    addBottle(B, U, P, P.potionRed, 1.05, 1.17, cz + 0.05, 1.0);
    addBottle(B, U, P, P.potionAmber, 1.33, 1.17, cz - 0.08, 1.15);
    // 가방·주머니
    B.addB(U.sphere, P.leather, 1.85, 1.28, cz, 0.34, 0.28, 0.28);
    B.addB(U.cyl, P.brass, 1.85, 1.43, cz, 0.14, 0.05, 0.14);
    addLantern(ctx, P, 2.15, 1.2, cz - 0.1, { scale: 0.8, light: true, intensity: 8, distance: 6.5, color: 0xffb45e });

    // ── 서쪽 벽 선반 (충돌체 x -7..-6.2, z -3.4..2.2) ──
    const wx = -6.6, wz = -0.6, wl = 5.6;
    B.addB(U.box, P.wood, wx - 0.28, 0, wz, 0.05, 2.4, wl - 0.1); // 벽 쪽 뒤판
    B.addB(U.box, P.woodDark, wx, 0, wz - wl / 2 + 0.07, 0.66, 2.4, 0.14);
    B.addB(U.box, P.woodDark, wx, 0, wz + wl / 2 - 0.07, 0.66, 2.4, 0.14);
    B.addB(U.box, P.woodDark, wx, 0, wz, 0.66, 0.12, wl - 0.2);
    B.addB(U.box, P.woodDark, wx, 2.4, wz, 0.72, 0.1, wl + 0.08);
    for (const y of [0.42, 0.94, 1.46, 1.98]) B.addB(U.box, P.wood, wx + 0.02, y, wz, 0.62, 0.07, wl - 0.24);
    // 서쪽 선반 물건: 자루·상자·랜턴·천 →
    for (let i = 0; i < 4; i++) {
      const zg = wz - wl / 2 + 0.7 + i * 1.45;
      B.addB(U.sphere, i % 2 ? P.clothCream : P.bone, wx + 0.02, 0.64 + (i % 2) * 0.04, zg, 0.4, 0.36, 0.4);
      B.addB(U.cyl, P.leatherDark, wx + 0.02, 0.84, zg, 0.16, 0.06, 0.16);
      B.addB(U.box, P.clothBlue, wx + 0.02, 1.07, zg + 0.1, 0.36, 0.26, 0.5, 0.15);
    }
    for (let i = 0; i < 3; i++) B.addB(U.box, P.wood, wx + 0.06, 1.53, wz - 1.6 + i * 1.7, 0.44, 0.28, 0.52, 0.1);
    for (let i = 0; i < 3; i++) addBottle(B, U, P, potMats[(i * 2) % potMats.length], wx + 0.08, 2.05, wz - 1.3 + i * 0.9, 1.05);
    addLantern(ctx, P, wx + 0.14, 2.06, wz - 1.7, { scale: 0.66 });
    addLantern(ctx, P, wx + 0.14, 2.06, wz + 1.5, { scale: 0.66 });

    // ── 동쪽 상자 더미 (충돌체 x 5.4..6.7, z -0.9..0.9) ──
    B.addB(U.box, P.wood, 5.95, 0, -0.3, 1.0, 0.82, 1.0, 0.1);
    B.addB(U.box, P.woodDark, 6.0, 0.82, -0.25, 0.8, 0.5, 0.8, -0.16);
    B.addB(U.box, P.woodLight, 5.75, 0, 0.5, 0.86, 0.62, 0.8, -0.22);
    B.addB(U.box, P.woodRed, 6.15, 0.55, 0.45, 0.55, 0.4, 0.55, 0.3);
    addBarrel(B, U, P, 6.35, 0.15, 0.7, 0.86);

    // ── 진열대 (충돌체 x 2.9..4.7, z 1.4..2.6) ──
    const dx = 3.8, dz = 2.0;
    B.addB(U.box, P.woodLight, dx, 0.72, dz, 1.7, 0.1, 1.0);
    B.addB(U.box, P.woodDark, dx, 0.62, dz, 1.5, 0.08, 0.8);
    for (const [ox, oz] of [[-0.7, -0.36], [0.7, -0.36], [-0.7, 0.36], [0.7, 0.36]]) B.addB(U.box, P.woodDark, dx + ox, 0, dz + oz, 0.12, 0.62, 0.12);
    addBottle(B, U, P, P.potionPurple, dx - 0.5, 0.82, dz - 0.1, 1.25);
    addBottle(B, U, P, P.potionGreen, dx - 0.15, 0.82, dz + 0.2, 1.0);
    addBottle(B, U, P, P.potionBlue, dx + 0.2, 0.82, dz - 0.15, 1.1);
    addBottle(B, U, P, P.potionRed, dx + 0.55, 0.82, dz + 0.18, 1.2);
    // 두루마리 지도 3개
    for (let i = 0; i < 3; i++) B.addB(U.cyl, i % 2 ? P.paper : P.paperBlue, dx - 0.35 + i * 0.34, 0.9, dz + 0.02, 0.1, 0.48, 0.1, 0, 0, Math.PI / 2 + 0.15 * (i - 1));

    // ── 지도 통 (충돌체 x -5.0..-4.0, z 2.3..3.3) ──
    addBarrel(B, U, P, -4.5, 2.8, 0.82, 0.96);
    for (let i = 0; i < 6; i++) {
      const ox = ((i % 3) - 1) * 0.16, oz = (Math.floor(i / 3) - 0.5) * 0.18;
      B.addB(U.cyl, i % 3 === 0 ? P.paperBlue : P.paper, -4.5 + ox, 1.05, 2.8 + oz, 0.12, 0.72 + (i % 2) * 0.2, 0.12, 0.14 * (i - 2.5), 0.1 * (i % 3 - 1), 0);
    }

    // ── 남서 상자·자루 (충돌체 x -6.6..-5.0, z 3.9..5.1) ──
    B.addB(U.box, P.wood, -5.85, 0, 4.5, 1.1, 0.86, 1.05, 0.1);
    B.addB(U.box, P.woodDark, -5.8, 0.86, 4.45, 0.85, 0.4, 0.85, -0.2);
    B.addB(U.sphere, P.clothCream, -5.35, 0.3, 4.2, 0.62, 0.62, 0.62);
    B.addB(U.cyl, P.leatherDark, -5.35, 0.6, 4.2, 0.16, 0.07, 0.16);

    // ── 북동 궤짝 (충돌체 x 3.4..4.6, z -5.5..-4.6) ──
    B.addB(U.box, P.wood, 4.0, 0, -5.05, 1.12, 0.62, 0.68);
    B.addB(U.box, P.woodDark, 4.0, 0.62, -5.05, 1.14, 0.3, 0.7);
    B.addB(U.box, P.iron, 3.65, 0.0, -5.05, 0.08, 0.94, 0.72);
    B.addB(U.box, P.iron, 4.35, 0.0, -5.05, 0.08, 0.94, 0.72);
    B.addB(U.box, P.gold, 4.0, 0.48, -4.69, 0.2, 0.22, 0.06);

    // ── 벽 장식: 천장 등롱 3 · 창문 동쪽 · 말린 양탄자 서쪽 ──
    addLantern(ctx, P, -3.7, 2.5, 0.2, { scale: 0.95, chainTop: ctx.def.wallHeight, light: true, intensity: 19, distance: 10.5, color: 0xffb264 });
    addLantern(ctx, P, 3.7, 2.55, 0.9, { scale: 1.0, chainTop: ctx.def.wallHeight, light: true, intensity: 20, distance: 11, color: 0xffb264 });
    addLantern(ctx, P, -1.8, 2.62, -3.9, { scale: 0.9, chainTop: ctx.def.wallHeight, light: true, intensity: 17, distance: 9.5, color: 0xffb264 });
    addWindow(ctx, P, 'east', 2.6, 1.6, 1.4, 2.15);
    // 말린 양탄자(서쪽 벽)
    B.addB(U.cyl, P.clothRed, b.minX + 0.28, 1.5, 3.4, 0.24, 1.9, 0.24, 0, 0, 0);
    B.addB(U.cyl, P.clothRed, b.minX + 0.28, 0.7, 3.62, 0.24, 1.7, 0.24);
    B.addB(U.cyl, P.brass, b.minX + 0.28, 1.5, 3.4, 0.27, 0.08, 0.27);
    B.addB(U.cyl, P.clothGreen, b.maxX - 0.28, 0.9, 1.8, 0.26, 1.8, 0.26);
    // 벽면 거울/액자
    B.addB(U.box, P.brass, b.minX + 0.2, 1.9, 0.4, 0.05, 0.9, 0.7);
    B.addB(U.box, P.paperBlue, b.minX + 0.23, 1.96, 0.4, 0.04, 0.76, 0.56);

    // ── 조명 ──
    const hemi = new THREE.HemisphereLight(0x3c4a70, 0x4a2f1c, 0.92);
    ctx.group.add(hemi);
    const moon = new THREE.DirectionalLight(0xa2bcff, 1.35);
    moon.position.set(10.5, 7.0, 2.4);
    moon.target.position.set(-1.5, 0, -1.2);
    ctx.group.add(moon); ctx.group.add(moon.target);
    if (shadowsOn) {
      moon.castShadow = true;
      moon.shadow.mapSize.set(isSmall ? 512 : 1024, isSmall ? 512 : 1024);
      moon.shadow.camera.left = -10; moon.shadow.camera.right = 10; moon.shadow.camera.top = 8; moon.shadow.camera.bottom = -8;
      moon.shadow.camera.near = 1; moon.shadow.camera.far = 30;
      moon.shadow.bias = -0.0015;
    }
  }

  /* ═════════════════════════════════════════════════════════════════════════
     방 로드 / 언로드
     ═════════════════════════════════════════════════════════════════════════ */
  function loadRoom(id) {
    const def = ROOMS[id];
    const rng = mulberry32((seedBase ^ hashSeed('room:' + id)) >>> 0);
    const group = new THREE.Group(); group.name = 'interior3d:' + id;
    const ctx = {
      id, def, rng, group,
      u: createUnits(),
      batch: createBatch(),
      updaters: [], npcs: [], anchors: {}, markers: null
    };
    // 단위 지오메트리 추적
    for (const k of Object.keys(ctx.u)) addGeo(ctx.u[k]);
    const P = buildPalette(ctx);
    ctx.P = P;
    propStatus.anvil = 'procedural'; propStatus.weaponRack = 'procedural';

    buildBase(ctx, P);
    if (id === 'inn') buildInnScene(ctx, P);
    else if (id === 'forge') buildForgeScene(ctx, P);
    else buildShopScene(ctx, P);
    buildCharacters(ctx, P);
    ctx.batch.flush(group, (g) => addGeo(g));

    scene.add(group);
    state.instance++;
    room = ctx;
    room.instance = state.instance;
    room.cam = { x: 0, z: 0 };
    state.roomId = id;

    // 플레이어 스폰
    player.x = def.spawn.x; player.z = def.spawn.z;
    player.heading = typeof def.spawn.facing === 'number' ? def.spawn.facing : Math.PI;
    player.moving = false; player.speed = 0;
    if (ctx.playerRig) { ctx.playerRig.root.position.set(player.x, 0, player.z); ctx.playerRig.root.rotation.y = player.heading; }
    target = null; keys.clear(); virtual.x = 0; virtual.z = 0;
    snapCamera();

    if (typeof opts.onRoomChange === 'function') { try { opts.onRoomChange(id, def); } catch (e) { /* noop */ } }

    // GLB 소품(선택) — 파일이 있을 때만(옵트인). 실패하면 절차 폴백 유지.
    if (loadProps && !headless && id === 'forge') loadPropsForge(def, room.instance);
    return summarizeRoom(id);
  }

  function summarizeRoom(id) {
    const def = ROOMS[id];
    return {
      id, name: def.name, en: def.en, tagline: def.tagline,
      bounds: def.bounds, doorway: def.doorway, spawn: def.spawn,
      colliders: def.colliders, npcs: def.npcs.map((n) => ({ id: n.id, name: n.name, role: n.role })),
      stats: getResourceStats()
    };
  }

  function unloadRoom() {
    if (!room) return;
    state.propToken++;
    const r = room;
    // GLB 소품 로딩 결과가 남아있으면 함께 정리
    disposeTree(r.group);
    scene.remove(r.group);
    room = null; state.roomId = null;
    target = null; keys.clear(); virtual.x = 0; virtual.z = 0;
    // 안전: 트리에서 남은 것(비부착 텍스처·스프라이트 재질 등) 전부 해제
    flushLive();
  }

  function leaveRoom(reason) {
    if (!room) return false;
    const id = state.roomId;
    unloadRoom();
    state.exitCount++;
    state.lastExit = { roomId: id, reason: typeof reason === 'string' ? reason : 'api', at: state.time };
    if (typeof opts.onExit === 'function') {
      try { opts.onExit(id, { reason: state.lastExit.reason }); } catch (e) { if (typeof console !== 'undefined') console.error(e); }
    }
    return true;
  }

  /* ── GLB 소품 로더(브라우저 + loadProps:true + forge) ── */
  function loadPropsForge(def, token) {
    const base = propBase.endsWith('/') ? propBase : propBase + '/';
    const urls = {
      anvil: base + PROP_PATHS.anvil,
      weaponRack: base + PROP_PATHS.weaponRack
    };
    import('./vendor/three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
      const loader = new GLTFLoader();
      const loadOne = (key) => new Promise((resolve) => {
        loader.load(urls[key], (gltf) => resolve({ key, ok: true, gltf }), undefined, () => resolve({ key, ok: false }));
      });
      Promise.all([loadOne('anvil'), loadOne('weaponRack')]).then((results) => {
        // 그 사이 방이 바뀌었거나 dispose 되었으면 결과를 버린다(누수 방지)
        for (const r of results) {
          if (!r.ok || !r.gltf) { if (r.ok && r.gltf) disposeDetachedGltf(r.gltf.scene); continue; }
          if (state.disposed || !room || room.instance !== token || state.roomId !== 'forge') { disposeDetachedGltf(r.gltf.scene); continue; }
          const anchor = room.anchors[r.key];
          if (!anchor) { disposeDetachedGltf(r.gltf.scene); continue; }
          try {
            const obj = r.gltf.scene;
            obj.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(obj);
            const size = new THREE.Vector3(); box.getSize(size);
            const targetH = anchor.height;
            const sc = size.y > 1e-4 ? targetH / size.y : 1;
            obj.scale.setScalar(sc);
            obj.updateMatrixWorld(true);
            const box2 = new THREE.Box3().setFromObject(obj);
            const ctr = new THREE.Vector3(); box2.getCenter(ctr);
            obj.position.x -= ctr.x; obj.position.z -= ctr.z; obj.position.y -= box2.min.y;
            obj.traverse((o) => {
              if (o.isMesh) {
                o.castShadow = true; o.receiveShadow = true;
                if (o.material) {
                  const mats = Array.isArray(o.material) ? o.material : [o.material];
                  mats.forEach((m) => { if (m && live.mat.has(m) === false) { /* GLB 고유 재질은 방 언로드 시 트리에서 dispose */ } });
                }
              }
            });
            // 재질·지오메트리를 live 집합에 등록해 방 전환 시 함께 해제
            obj.traverse((o) => {
              if (o.geometry) addGeo(o.geometry);
              if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                if (m && !live.mat.has(m)) { addMat(m); for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap']) { if (m[k]) addTexNested(m[k]); } }
              });
            });
            anchor.group.add(obj);
            anchor.group.name = r.key + 'Anchor(glb)';
            if (anchor.fallback) anchor.fallback.visible = false;
            // 절차 폴백 지오메트리는 이미 병합 전 개별 메시 — 여기서는 숨김만(해제는 방 언로드가 담당)
            propStatus[r.key] = 'glb';
            if (typeof opts.onPropStatus === 'function') opts.onPropStatus({ ...propStatus });
          } catch (e) { disposeDetachedGltf(r.gltf.scene); }
        }
      });
    }).catch(() => { /* GLTFLoader 모듈 import 실패 → 절차 폴백 유지 */ });
  }
  function addTexNested(t) { if (t && !live.tex.has(t)) addTex(t); }
  function disposeDetachedGltf(root) {
    if (!root) return;
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        if (!m) return;
        for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap']) if (m[k]) m[k].dispose();
        m.dispose();
      });
    });
  }

  /* ═════════════════════════════════════════════════════════════════════════
     시뮬레이션 — 플레이어 · NPC · 카메라
     ═════════════════════════════════════════════════════════════════════════ */
  function updatePlayer(dt) {
    const def = room.def, b = def.bounds;
    let ix = 0, iz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    ix += virtual.x; iz += virtual.z;
    const len = Math.hypot(ix, iz);
    let vx = 0, vz = 0;
    if (len > 0.01) {
      target = null;
      const mag = Math.min(1, len);
      vx = (ix / len) * PLAYER_SPEED * mag; vz = (iz / len) * PLAYER_SPEED * mag;
    } else if (target) {
      const dx = target.x - player.x, dz = target.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d <= 0.06) { target = null; }
      else {
        const sp = Math.min(PLAYER_SPEED, d / Math.max(dt, 1e-4));
        vx = dx / d * sp; vz = dz / d * sp;
      }
    }
    const ox = player.x, oz = player.z;
    let nx = player.x + vx * dt, nz = player.z + vz * dt;
    const res = resolvePlayerMove(b, def.colliders, player.x, player.z, nx, nz, PLAYER_RADIUS);
    player.x = res.x; player.z = res.z;
    const moved = Math.hypot(player.x - ox, player.z - oz);
    player.speed = dt > 1e-6 ? moved / dt : 0;
    player.moving = moved > 1e-4;
    if (player.moving) {
      const mdx = player.x - ox, mdz = player.z - oz;
      const heading = Math.atan2(mdx, mdz);
      player.heading = lerpAngle(player.heading, heading, 1 - Math.exp(-dt * 14));
      player.walkPhase += moved * 3.1;
    }
    // 도착했는데 목적지가 막힌 곳이면 잠시 후 포기(벽·가구 앞에서 제자리걸음 방지)
    if (target && !player.moving) {
      state.stuck = (state.stuck || 0) + dt;
      if (state.stuck > 0.35) { target = null; state.stuck = 0; }
    } else state.stuck = 0;

    const rig = room.playerRig;
    if (rig) {
      rig.root.position.set(player.x, 0, player.z);
      rig.root.rotation.y = player.heading;
      animateHumanoid(rig, { moving: player.moving, moveAmt: clamp(player.speed / PLAYER_SPEED, 0, 1), phase: player.walkPhase, t: state.time, anim: 'idle', seed: 0 });
    }
    // 출입구 도달 → 마을로 나가기
    if (inDoorway(def.doorway, player.x, player.z)) {
      leaveRoom('doorway');
    }
  }

  function updateNPCs(dt) {
    const t = state.time;
    for (let i = 0; i < room.npcs.length; i++) {
      const n = room.npcs[i];
      const isPatrol = n.def.motion === 'patrol' && n.def.waypoints && n.def.waypoints.length > 1;
      if (isPatrol) {
        if (n.wait > 0) {
          n.wait -= dt;
          n.moving = false;
        } else {
          const wp = n.def.waypoints[n.wpIndex];
          const dx = wp[0] - n.x, dz = wp[1] - n.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.09) {
            n.wpIndex = (n.wpIndex + 1) % n.def.waypoints.length;
            const w = n.def.waits || [1, 2];
            n.wait = w[0] + n.rng() * (w[1] - w[0]);
            n.moving = false;
          } else {
            const step = Math.min(d, (n.def.speed || 1.2) * dt);
            n.x += dx / d * step; n.z += dz / d * step;
            n.heading = lerpAngle(n.heading, Math.atan2(dx, dz), 1 - Math.exp(-dt * 10));
            n.phase += step * 3.3;
            n.moving = true;
          }
        }
        n.rig.root.position.set(n.x, 0, n.z);
        n.rig.root.rotation.y = n.heading;
      } else {
        n.moving = false;
      }
      if (n.rig.kind === 'dog') animateDog(n.rig, n.moving, n.phase, t, n.seed);
      else animateHumanoid(n.rig, { moving: n.moving, moveAmt: 1, phase: n.phase, t, anim: n.anim, seed: n.seed });
    }
  }

  function animateHumanoid(rig, o) {
    const { legs, arms, body, head, cape } = rig;
    if (o.moving) {
      const s = Math.sin(o.phase), c = Math.cos(o.phase);
      legs[0].rotation.x = s * 0.62 * o.moveAmt;
      legs[1].rotation.x = -s * 0.62 * o.moveAmt;
      arms[0].rotation.x = -s * 0.5 * o.moveAmt;
      arms[1].rotation.x = s * 0.5 * o.moveAmt;
      arms[0].rotation.z = 0.06; arms[1].rotation.z = -0.06;
      body.position.y = Math.abs(c) * 0.045 * o.moveAmt;
      body.rotation.z = s * 0.03 * o.moveAmt;
      body.rotation.x = 0.04 * o.moveAmt;
      head.rotation.y *= 0.85;
      if (cape) cape.rotation.x = 0.15 + 0.3 * o.moveAmt + Math.sin(o.phase * 2) * 0.05;
      return;
    }
    const t = o.t + o.seed;
    legs[0].rotation.x *= 0.82; legs[1].rotation.x *= 0.82;
    arms[0].rotation.x *= 0.82; arms[1].rotation.x *= 0.82;
    arms[0].rotation.z = 0.05; arms[1].rotation.z = -0.05;
    body.position.y = Math.sin(t * 1.7) * 0.012;
    body.rotation.z = 0; body.rotation.x = 0;
    head.rotation.y = Math.sin(t * 0.55) * 0.26;
    if (cape) cape.rotation.x = 0.15 + Math.sin(t * 1.3) * 0.02;
    switch (o.anim) {
      case 'hammer': {
        const p = (t * 0.85) % 1;
        const a = p < 0.68 ? -1.2 * (p / 0.68) : -1.2 + ((p - 0.68) / 0.32) * 1.5;
        arms[1].rotation.x = a; arms[1].rotation.z = -0.12;
        body.rotation.x = p < 0.68 ? -0.03 : 0.07;
        head.rotation.y = 0;
        break;
      }
      case 'wipe': {
        arms[1].rotation.x = -1.05; arms[1].rotation.z = 0.22 + Math.sin(t * 2.6) * 0.22;
        head.rotation.y = Math.sin(t * 0.4) * 0.35;
        break;
      }
      case 'greet': {
        arms[1].rotation.x = -0.65; arms[1].rotation.z = -0.45 + Math.sin(t * 2.2) * 0.16;
        head.rotation.y = Math.sin(t * 0.7) * 0.3;
        body.position.y = Math.sin(t * 1.7) * 0.02;
        break;
      }
      case 'tinker': {
        arms[0].rotation.x = -0.95 + Math.sin(t * 3.1) * 0.16;
        arms[1].rotation.x = -0.95 + Math.cos(t * 2.7) * 0.16;
        head.rotation.y = Math.sin(t * 0.9) * 0.14;
        break;
      }
      default: break;
    }
  }

  function animateDog(rig, moving, phase, t, seed) {
    const { legs, body, head, tail } = rig;
    if (moving) {
      const s = Math.sin(phase);
      legs[0].rotation.x = s * 0.7; legs[3].rotation.x = s * 0.7;
      legs[1].rotation.x = -s * 0.7; legs[2].rotation.x = -s * 0.7;
      body.position.y = Math.abs(Math.cos(phase)) * 0.025;
      body.rotation.x = Math.sin(phase * 2) * 0.02;
    } else {
      for (const l of legs) l.rotation.x *= 0.8;
      body.position.y = Math.sin(t * 2.1 + seed) * 0.005;
      body.rotation.x = 0;
    }
    tail.rotation.y = Math.sin(t * 9 + seed) * 0.6;
    tail.rotation.x = 0.15;
    head.rotation.y = moving ? Math.sin(t * 1.1 + seed) * 0.2 : Math.sin(t * 0.8 + seed) * 0.42;
    head.rotation.x = moving ? 0 : Math.sin(t * 0.6 + seed) * 0.1;
  }

  /* ── 프레임 업데이트 ── */
  function update(dtRaw) {
    if (state.disposed) return;
    const dt = clamp(typeof dtRaw === 'number' && isFinite(dtRaw) ? dtRaw : 0, 0, MAX_DT);
    if (!room) return;
    state.time += dt;
    updatePlayer(dt);
    if (!room) return; // 출입구로 나갔음
    updateNPCs(dt);
    const ups = room.updaters;
    for (let i = 0; i < ups.length; i++) ups[i](dt, state.time, room);
    updateCamera(dt);
    if (renderer) renderer.render(scene, camera);
  }

  function startLoop() {
    if (rafId || state.disposed || headless) return;
    lastFrameT = 0;
    const frame = (t) => {
      if (state.disposed) { rafId = 0; return; }
      rafId = requestAnimationFrame(frame);
      const dt = lastFrameT ? (t - lastFrameT) / 1000 : 0.016;
      lastFrameT = t;
      update(dt);
    };
    rafId = requestAnimationFrame(frame);
  }
  function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } }

  /* ═════════════════════════════════════════════════════════════════════════
     공개 API
     ═════════════════════════════════════════════════════════════════════════ */
  function enterRoom(roomId) {
    if (state.disposed) throw new Error('Interior3D: disposed');
    const id = resolveRoomId(roomId);
    if (!id) throw new Error('Interior3D: unknown room ' + String(roomId));
    if (room) unloadRoom();
    return loadRoom(id);
  }

  function exit(reason = 'api') {
    return leaveRoom(reason);
  }

  function setMoveTarget(x, z) {
    if (!room || !isFinite(x) || !isFinite(z)) return false;
    const b = room.def.bounds, r = PLAYER_RADIUS + WALL_PAD;
    target = { x: clamp(x, b.minX + r, b.maxX - r), z: clamp(z, b.minZ + r, b.maxZ - r) };
    state.stuck = 0;
    return true;
  }

  function setPlayerPos(x, z) {
    if (!room || !isFinite(x) || !isFinite(z)) return false;
    const b = room.def.bounds;
    player.x = clamp(x, b.minX + PLAYER_RADIUS, b.maxX - PLAYER_RADIUS);
    player.z = clamp(z, b.minZ + PLAYER_RADIUS, b.maxZ - PLAYER_RADIUS);
    player.moving = false; player.speed = 0;
    target = null; state.stuck = 0;
    if (room.playerRig) room.playerRig.root.position.set(player.x, 0, player.z);
    snapCamera();
    return true;
  }

  function setKey(code, down) {
    if (!room) return;
    if (down) keys.add(code); else keys.delete(code);
  }
  function setVirtualMove(x, z) {
    if (!room) return;
    virtual.x = clamp(typeof x === 'number' ? x : 0, -1, 1);
    virtual.z = clamp(typeof z === 'number' ? z : 0, -1, 1);
  }

  function getResourceStats() {
    let objects = 0, meshes = 0, lights = 0, sprites = 0, points = 0;
    for (let i = 0; i < scene.children.length; i++) {
      scene.children[i].traverse((o) => {
        objects++;
        if (o.isMesh) meshes++;
        if (o.isLight) lights++;
        if (o.isSprite) sprites++;
        if (o.isPoints) points++;
      });
    }
    return {
      geometries: live.geo.size, materials: live.mat.size, textures: live.tex.size,
      objects, meshes, lights, sprites, points,
      created: { geometries: created.geo, materials: created.mat, textures: created.tex }
    };
  }

  function getPlayer() {
    return { x: player.x, z: player.z, heading: player.heading, moving: player.moving, speed: player.speed, target: target ? { x: target.x, z: target.z } : null };
  }
  function getNPCs() {
    if (!room) return [];
    return room.npcs.map((n) => ({ id: n.def.id, name: n.def.name, role: n.def.role, kind: n.def.kind, x: n.x, z: n.z, heading: n.heading, moving: n.moving, waiting: n.wait > 0, waypoints: n.def.waypoints || null }));
  }
  function getCamera() {
    return { x: camera.position.x, y: camera.position.y, z: camera.position.z, targetX: room ? room.cam.x : 0, targetZ: room ? room.cam.z : 0, fov: camera.fov, aspect: view.aspect };
  }
  function getPropStatus() { return { ...propStatus }; }
  function getRenderInfo() {
    if (!renderer) return null;
    const info = renderer.info;
    return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs ? info.programs.length : 0 };
  }
  function getScene() { return scene; }
  function getRoomInfo(roomId) {
    const id = resolveRoomId(roomId);
    return id ? ROOMS[id] : null;
  }

  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    stopLoop();
    if (room) unloadRoom();
    flushLive();
    if (!headless) {
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', resize);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', clearKeys);
      }
      if (canvas) {
        canvas.removeEventListener('pointerdown', onPointerDown);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
      if (renderer) { try { renderer.dispose(); } catch (e) { /* noop */ } renderer = null; }
    }
    canvas = null;
  }

  const controller = {
    // 필수 API
    enterRoom, exit, update, dispose,
    // 입력·시뮬레이션 제어
    setMoveTarget, setPlayerPos, setKey, setVirtualMove,
    startLoop, stopLoop, resize,
    // 조회
    getActiveRoom: () => state.roomId,
    getRoomInfo, getPlayer, getNPCs, getCamera, getPropStatus, getRenderInfo, getScene,
    getResourceStats, getExitCount: () => state.exitCount, getLastExit: () => state.lastExit,
    isDisposed: () => state.disposed, isHeadless: () => headless, getTime: () => state.time,
    getState: () => ({ roomId: state.roomId, time: state.time, exitCount: state.exitCount, lastExit: state.lastExit, disposed: state.disposed }),
    getCanvas: () => canvas,
    constants: Object.freeze({ PLAYER_RADIUS, PLAYER_SPEED, MAX_DT, WALL_PAD, CAMERA, ROOM_IDS })
  };
  return controller;
}

export default createInterior3D;
