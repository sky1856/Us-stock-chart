// act1_arden_road_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 1→2막 연결 필드 2종
//   ① 노을 가도 (sunset_road)  — 고향 마을 동쪽 망루 너머 → 완만한 황혼 흙길 · 부서진 교역 마차 · 전령의 찢긴 천/랜턴 흔적 ·
//                                 들짐승/산적 잔당 · 남쪽으로 개울이 불어나 강줄기로 합류 시작 · 숨은 비밀상자 1 · 이동 포탈 자리 예약
//   ② 성문 언덕길 (gate_hill_road) — 노을 가도 → 완만한 돌길 언덕 · 멀리 아덴 내성·대성당 스카이라인 · 남쪽 아래 강줄기가
//                                 외성 운하·해자로 합류 · 대형 화로대 · 왕실 깃발 · 석궁병 · 성문 경비초소 · 숨은 비밀상자 1
// · 단일 월드 좌표표(notes/darksalt-world-coords.md) 기준: sunset_road (+4, 0, Y=0), gate_hill_road (+5, 0, Y=0→+0.5), arden_outer (+6, 0, 0) 예약.
// · 단일 기준표: 이 파일 하나가 지형 높이 · 경로 · 충돌 · 스폰 · 웨이포인트 예약 · 비밀상자 · 대기(하늘/안개/태양) · BGM 키를 모두 가진다.
// · 엔진 안전: EffectComposer/UnrealBloomPass 0건 · 외부 CDN/이미지 0건 · 순수 Three.js r169 로컬 벤더 + DataTexture 절차 PBR ·
//   Math.random 금지(시드 mulberry32) · 화면 흔들림 0 · 기존 파일 0줄 수정(신규 모듈) · 모든 지오/재질/텍스처는 ctx.track 으로 dispose.
// · 좌표계: 로컬 1유닛 = 1m · +X = 동쪽(아덴성 방향) · +Z = 남쪽 · 0 yaw = +Z.
//   노을 가도: 서쪽 진입 x≈2.6(망루 동쪽 출구) → 동쪽 출구 x≈172(성문 언덕길).
//   성문 언덕길: 서쪽 진입 x≈2.6(노을 가도) → 동쪽 아덴 외성 성문 x≈166.5(경비병 통제 · 2막 예약).
// · QA: qa/capture_arden_road_2fields.py (sunset · gatehill · boundary · mobile · shots)
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
import * as Nature from './nature_darkengine.js';

export const MODULE_ID = 'act1_arden_road_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x0a7de2;
export const TAU = Math.PI * 2;

/* ═══════════════════════════════════════════════════════════════════════════
   0. 수학 · 시드 노이즈 (Math.random 0)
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
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function pn(u, v, px, py, seed) {
  const x = u * px, y = v * py;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const wx = ((xi % px) + px) % px, wy = ((yi % py) + py) % py;
  const wx1 = (wx + 1) % px, wy1 = (wy + 1) % py;
  const a = ihash2(wx, wy, seed), b = ihash2(wx1, wy, seed), c = ihash2(wx, wy1, seed), d = ihash2(wx1, wy1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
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

export function distToPolyline(pts, x, z) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
    const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
    if (d < best) best = d;
  }
  return best;
}
/** x 단조 증가 폴리라인의 x 위치 중심 z 값 */
export function polylineZAtX(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (x <= b[0]) return lerp(a[1], b[1], (x - a[0]) / Math.max(1e-6, b[0] - a[0]));
  }
  return pts[pts.length - 1][1];
}

/* ═══════════════════════════════════════════════════════════════════════════
   1. 필드 단일 기준표 — 경로 · 물길 · 좌표표 정합
   ═══════════════════════════════════════════════════════════════════════════ */
export const FIELD_IDS = Object.freeze(['sunset_road', 'gate_hill_road']);

/** 메인 흙길/돌길 중심선 z(x) */
export function pathZSunset(x) {
  return 1.5 + 2.4 * Math.sin(x * 0.043 + 0.4) + 1.1 * Math.sin(x * 0.019 - 0.8);
}
export function pathZGateHill(x) {
  return 1.4 + 1.9 * Math.sin(x * 0.04 + 0.6) - 0.012 * x;
}
export function pathZ(field, x) { return field === 'gate_hill_road' ? pathZGateHill(x) : pathZSunset(x); }

/** ① 노을 가도 — 남쪽 개울이 동쪽으로 갈수록 불어나 강줄기가 된다 (x 114 → 190) */
export const SUNSET_STREAM = Object.freeze((() => {
  const pts = [];
  for (let x = 114; x <= 190; x += 8) {
    pts.push(Object.freeze([x, pathZSunset(x) + 10.2 + (x - 114) * 0.052 - 1.1 * Math.sin((x - 114) * 0.09)]));
  }
  return pts;
})());
/** ② 성문 언덕길 — 남쪽 아래 강줄기가 동쪽 성벽 밑 운하·해자로 합류 (x −10 → 186) */
export const GATE_RIVER = Object.freeze([
  Object.freeze([-10, 12.5]), Object.freeze([0, 13.5]), Object.freeze([22, 16.5]), Object.freeze([46, 14.2]),
  Object.freeze([70, 18.0]), Object.freeze([94, 15.2]), Object.freeze([118, 17.4]), Object.freeze([140, 14.6]),
  Object.freeze([158, 11.5]), Object.freeze([172, 10.2]), Object.freeze([186, 9.8])
]);
export function riverWidthSunset(x) { return 2.6 + smoothstep01((x - 112) / 62) * 5.2; }
export function riverWidthGate(x) { return 4.6 + smoothstep01((x - 60) / 80) * 4.4 + smoothstep01((x - 160) / 14) * 5.0; }
export function riverCenterZ(field, x) {
  return field === 'gate_hill_road' ? polylineZAtX(GATE_RIVER, x) : polylineZAtX(SUNSET_STREAM, x);
}
export function riverWidth(field, x) { return field === 'gate_hill_road' ? riverWidthGate(x) : riverWidthSunset(x); }
export function distToRiver(field, x, z) {
  return distToPolyline(field === 'gate_hill_road' ? GATE_RIVER : SUNSET_STREAM, x, z);
}

export const TERRAIN = Object.freeze({
  sizeX: 204, sizeZ: 152, centerX: 85, centerZ: 0, xMin: -17, xMax: 187, zMin: -76, zMax: 76
});

/* ── 지형 높이함수 ── */
function rawSunset(x, z) {
  const pc = pathZSunset(x);
  const dPath = Math.abs(z - pc);
  const roll = Math.sin(x * 0.06 + 0.5) * Math.cos(z * 0.05 - 0.3) * 0.34 + Math.sin(x * 0.025 + 1.1) * Math.sin(z * 0.03 + 0.6) * 0.5;
  const rise = smoothstep01(x / 175) * 1.5;
  const side = smoothstep01((dPath - 12) / 26) * (4.2 + 1.4 * Math.sin(x * 0.045 + z * 0.035));
  const dS = distToPolyline(SUNSET_STREAM, x, z);
  const w = riverWidthSunset(x);
  const carveAmt = smoothstep01((x - 112) / 14);
  const carve = (1 - smoothstep01((dS - w * 0.34) / 3.4)) * 1.25 * carveAmt;
  return roll + rise + side - carve;
}
const SUNSET_PAD = Object.freeze({ x: 36.0, z: pathZSunset(36) - 7.2 });
const SUNSET_PAD_H = rawSunset(SUNSET_PAD.x, SUNSET_PAD.z);
function rawGate(x, z) {
  const pc = pathZGateHill(x);
  const up = smoothstep01((x - 2) / 166) * 5.4 + smoothstep01((x - 70) / 100) * 1.0;
  const roll = Math.sin(x * 0.05 + 0.4) * Math.cos(z * 0.045 + 0.9) * 0.3 + Math.sin(x * 0.021 - 0.6) * Math.sin(z * 0.027 + 0.2) * 0.42;
  const north = smoothstep01((pc - z - 8) / 24) * (7.0 + 1.6 * Math.sin(x * 0.04 + 0.7));
  const w = riverWidthGate(x);
  const dR = distToPolyline(GATE_RIVER, x, z);
  const valleyDepth = 2.6 + smoothstep01((x - 100) / 70) * 1.2;
  const valley = (1 - smoothstep01((dR - w * 0.32) / 6.0)) * valleyDepth;
  return up + roll + north - valley;
}
const GATE_PAD = Object.freeze({ x: 148.0, z: pathZGateHill(148) - 6.2 });
const GATE_PAD_H = rawGate(GATE_PAD.x, GATE_PAD.z);

export function heightSunset(x, z) {
  let h = rawSunset(x, z);
  const flatW = 1 - smoothstep01((x - 5) / 8);
  h = lerp(h, 0.05, flatW * 0.92);
  const dw = Math.hypot(x - SUNSET_PAD.x, z - SUNSET_PAD.z);
  h = lerp(h, SUNSET_PAD_H, (1 - smoothstep01((dw - 3.2) / 4.6)) * 0.94);
  return h;
}
export function heightGateHill(x, z) {
  let h = rawGate(x, z);
  const flatW = 1 - smoothstep01((x - 5) / 8);
  const westH = rawGate(4, pathZGateHill(4));
  h = lerp(h, westH, flatW * 0.88);
  const dw = Math.hypot(x - GATE_PAD.x, z - GATE_PAD.z);
  h = lerp(h, GATE_PAD_H, (1 - smoothstep01((dw - 3.4) / 4.8)) * 0.94);
  /* 성문 앞 소광장 평탄 */
  const dg = Math.hypot((x - 161.5) * 0.85, z - pathZGateHill(161.5));
  h = lerp(h, rawGate(161.5, pathZGateHill(161.5)), (1 - smoothstep01((dg - 5.0) / 5.0)) * 0.9);
  return h;
}
export function getTerrainHeight(field, x, z) {
  return field === 'gate_hill_road' ? heightGateHill(x, z) : heightSunset(x, z);
}
export function waterSurfaceY(field, x) {
  const cz = riverCenterZ(field, x);
  return rawGateOrSunset(field, x, cz) + (field === 'gate_hill_road' ? 0.78 : 0.62);
}
function rawGateOrSunset(field, x, z) { return field === 'gate_hill_road' ? rawGate(x, z) : rawSunset(x, z); }

/* ═══════════════════════════════════════════════════════════════════════════
   2. 필드 기준표 — 좌표표 정합 · 스폰 · 충돌 · 웨이포인트 예약 · 비밀상자 · 대기
   ═══════════════════════════════════════════════════════════════════════════ */
export const WORLD_COORDS = Object.freeze({
  sunset_road: Object.freeze({ X: 4, Z: 0, Y: 0, note: '고향 마을 동쪽 망루(+3,0,0) 너머 — 1→2막 연결 가도' }),
  gate_hill_road: Object.freeze({ X: 5, Z: 0, Y: 0.5, note: '노을 가도 동쪽 — 아덴 외성(+6,0,0) 성문 앞 언덕길' }),
  arden_outer_reserved: Object.freeze({ X: 6, Z: 0, Y: 0, note: '아덴 외성 대도시 — 2막 예약 (성문 경비병 통제)' })
});

export const WAYPOINTS_RESERVED = Object.freeze({
  sunset_road: Object.freeze({ id: 'sunset_road_waypoint', field: 'sunset_road', x: SUNSET_PAD.x, z: SUNSET_PAD.z, r: 1.25, side: 'road-north-side', reserved: true, label: '고대 순례 표식', reservedFor: '#65 이동 포탈(웨이포인트) UI' }),
  gate_hill_road: Object.freeze({ id: 'gate_hill_road_waypoint', field: 'gate_hill_road', x: GATE_PAD.x, z: GATE_PAD.z, r: 1.25, side: 'road-north-side', reserved: true, label: '성문 경비초소 등불 표식', reservedFor: '#65 이동 포탈(웨이포인트) UI' })
});

export const HIDDEN_CHESTS = Object.freeze({
  sunset_road: Object.freeze({ id: 'sunset_road_chest', zone: 'sunset_road', x: 56.0, z: pathZSunset(56) - 8.4, grade: 2, name: '노을 가도 바위 그늘 비밀상자', hint: '노을 가도 · 중간 이정표 북쪽 바위 그늘' }),
  gate_hill_road: Object.freeze({ id: 'gate_hill_road_chest', zone: 'gate_hill_road', x: 112.0, z: pathZGateHill(112) - 6.6, grade: 3, name: '성문 언덕 바위 그늘 비밀상자', hint: '성문 언덕길 · 붉은 화로대 북쪽 바위 그늘' })
});

export const REGIONS = Object.freeze({
  sunset_road: Object.freeze([
    Object.freeze({ id: 'sunset_west', name: '황혼의 완만한 흙길', xMax: 86, tagline: '망루 너머로 이어지는 노을 가도 — 부서진 교역 마차와 전령의 흔적' }),
    Object.freeze({ id: 'sunset_stream', name: '강줄기 합류길', xMax: 999, tagline: '개울이 불어나 강이 되어 아덴의 운하로 흐른다' })
  ]),
  gate_hill_road: Object.freeze([
    Object.freeze({ id: 'gate_climb', name: '성문으로 오르는 돌길', xMax: 92, tagline: '왕실 깃발과 화로가 이어지는 완만한 언덕길' }),
    Object.freeze({ id: 'gate_skyline', name: '아덴 외성 성문 앞', xMax: 999, tagline: '저 멀리 내성과 대성당의 첨탑, 성벽 밑으로 흐르는 운하' })
  ])
});
export function getRegionAt(field, x) {
  const list = REGIONS[field] || REGIONS.sunset_road;
  for (let i = 0; i < list.length; i++) if (x < list[i].xMax) return list[i];
  return list[list.length - 1];
}

export const FIELD_GATE = Object.freeze({
  sunset_road: Object.freeze({ west: Object.freeze({ x: 2.6, z: pathZSunset(2.6) }), east: Object.freeze({ x: 171.6, z: pathZSunset(171.6) }) }),
  gate_hill_road: Object.freeze({ west: Object.freeze({ x: 2.6, z: pathZGateHill(2.6) }), east: Object.freeze({ x: 166.6, z: 1.2, label: '아덴 외성 성문', to: 'arden_outer', locked: true }) })
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 1→2막 실제 연결 (2026-12-28) — ② 성문 언덕길 아덴 외성 성문 · 경비병 통제 대화
 *   · 성문 앞 경비병에게 말을 걸면(act1_combat zoneTarget 'ardenGate') → act1_arden_gate.js 대화창
 *   · 정찰대장 토벌 전(locked) : PR #901 잠금 대사 유지 + [아덴 외성 구경하기 →]
 *   · 정찰대장 토벌 후(open)   : 성문 개방 대사 + [아덴 외성으로 들어가기 →]
 *   · 두 경우 모두 2막 페이지 act2_arden.html 로 이동 (이 모듈은 2막 파일을 수정하지 않는다)
 *   · 경비병 자리 (160.8, 1.2) — 성문 아치(166.2, 1.2 r2.3) 밖 · 경비초소 안전 캠프(157.0, 1.4 r8.0) 안
 * ═══════════════════════════════════════════════════════════════════════════ */
export const ARDEN_GATE_LINK = Object.freeze({
  id: 'arden_outer_gate',
  to: 'arden_outer',
  page: 'act2_arden.html',
  url: './act2_arden.html',
  gate: Object.freeze({ x: 166.6, z: 1.2 }),
  guard: Object.freeze({ x: 160.8, z: 1.2, radius: 4.8, role: '성문 경비', name: '아덴 외성 성문 경비병' }),
  prompt: '성문 경비병과 대화',
  labels: Object.freeze({ locked: '아덴 외성 구경하기 →', open: '아덴 외성으로 들어가기 →' }),
  lines: Object.freeze({
    locked: '아덴 외성 성문 — 경비병이 통행을 통제한다. 성문 너머로 아덴 대도시가 펼쳐진다.',
    open: '아덴성의 인장이 찍힌 명령서를 지녔군. 성문을 열어 주겠다 — 아덴 외성 대도시로 들어가 보게.'
  }),
  notes: Object.freeze({
    locked: '<span class="ng">통행 통제</span> — 2막 개방 예정. 동쪽 망루의 잿빛 깃발을 걷어 내기 전까지 성문 안으로는 들이지 않는다. 다만 성문 밖에서 <b>아덴 외성</b>을 먼저 둘러보는 것은 허락하지.',
    open: '<span class="ok">성문 개방</span> — 정찰대장을 꺾었다. 아덴 외성 대도시로 들어가는 길이 열렸다.'
  }),
  waypointId: 'arden_outer',
  waypointDef: 'act1_waypoint_ui.WAYPOINT_DEFS[arden_outer]'
});

function sp(field, x, z, yaw) {
  const zz = (z === undefined) ? pathZ(field, x) : z;
  return Object.freeze({ x, y: getTerrainHeight(field, x, zz), z: zz, yaw: (yaw === undefined ? Math.PI / 2 : yaw) });
}

export const SPAWNS = Object.freeze({
  sunset_road: Object.freeze({
    default: sp('sunset_road', 5.2, undefined, Math.PI / 2),
    fromWatchtower: sp('sunset_road', 5.2, undefined, Math.PI / 2),
    fromGateHill: sp('sunset_road', 169.4, undefined, -Math.PI / 2),
    waypoint: sp('sunset_road', SUNSET_PAD.x, SUNSET_PAD.z, Math.PI / 2),
    monsters: Object.freeze([
      Object.freeze({ id: 'road-boar-1', type: 'bandit', enemyType: 'road_boar', x: 30.0, z: pathZSunset(30) + 6.4 }),
      Object.freeze({ id: 'road-boar-2', type: 'bandit', enemyType: 'road_boar', x: 48.0, z: pathZSunset(48) - 6.8 }),
      Object.freeze({ id: 'road-wolf-1', type: 'dog', enemyType: 'young_wolf', x: 78.0, z: pathZSunset(78) + 6.0 }),
      Object.freeze({ id: 'road-wolf-2', type: 'dog', enemyType: 'young_wolf', x: 96.0, z: pathZSunset(96) - 6.4 }),
      Object.freeze({ id: 'road-bandit-1', type: 'bandit', enemyType: 'road_bandit', x: 118.0, z: pathZSunset(118) - 5.6 }),
      Object.freeze({ id: 'road-bandit-2', type: 'bandit', enemyType: 'road_bandit', x: 136.0, z: pathZSunset(136) + 5.8 }),
      Object.freeze({ id: 'road-bandit-3', type: 'bandit', enemyType: 'road_bandit', x: 156.0, z: pathZSunset(156) - 5.4 })
    ])
  }),
  gate_hill_road: Object.freeze({
    default: sp('gate_hill_road', 5.2, undefined, Math.PI / 2),
    fromSunsetRoad: sp('gate_hill_road', 5.2, undefined, Math.PI / 2),
    fromArdenGate: sp('gate_hill_road', 158.5, undefined, -Math.PI / 2),
    waypoint: sp('gate_hill_road', GATE_PAD.x, GATE_PAD.z, Math.PI / 2),
    monsters: Object.freeze([
      Object.freeze({ id: 'hill-wolf-1', type: 'dog', enemyType: 'young_wolf', x: 46.0, z: pathZGateHill(46) - 5.6 }),
      Object.freeze({ id: 'hill-bandit-1', type: 'bandit', enemyType: 'road_bandit', x: 62.0, z: pathZGateHill(62) + 5.2 }),
      Object.freeze({ id: 'hill-guard-1', type: 'bandit', enemyType: 'arden_crossbow_guard', x: 84.0, z: pathZGateHill(84) - 5.0 }),
      Object.freeze({ id: 'hill-guard-2', type: 'bandit', enemyType: 'arden_crossbow_guard', x: 106.0, z: pathZGateHill(106) + 5.4 }),
      Object.freeze({ id: 'hill-bandit-2', type: 'bandit', enemyType: 'road_bandit', x: 124.0, z: pathZGateHill(124) - 5.8 }),
      Object.freeze({ id: 'hill-guard-3', type: 'bandit', enemyType: 'arden_crossbow_guard', x: 142.0, z: pathZGateHill(142) - 4.6 })
    ])
  })
});

export const BOUNDS = Object.freeze({
  sunset_road: Object.freeze({ minX: 2.6, maxX: 173.0, minZ: -30, maxZ: 30 }),
  gate_hill_road: Object.freeze({ minX: 2.6, maxX: 163.6, minZ: -30, maxZ: 26 })
});

/** 충돌 원형체 — 문주 · 마차 잔해 · 바위 · 부축벽 등 (지형 높이 무관 수평 거리) */
function riverBlockers(field) {
  const out = [];
  const step = field === 'gate_hill_road' ? 5.5 : 6.5;
  const x0 = field === 'gate_hill_road' ? 0 : 116, x1 = field === 'gate_hill_road' ? 166 : 186;
  for (let x = x0; x <= x1; x += step) {
    const w = riverWidth(field, x);
    out.push(Object.freeze({ id: 'river_' + Math.round(x), label: '강줄기', x, z: riverCenterZ(field, x), r: w * 0.42 }));
  }
  return Object.freeze(out);
}
export const COLLISION = Object.freeze({
  sunset_road: Object.freeze({
    bounds: BOUNDS.sunset_road,
    circles: Object.freeze([
      Object.freeze({ id: 'gate_w_n', label: '서쪽 진입 문주(북)', x: 2.9, z: pathZSunset(2.9) - 2.3, r: 0.62 }),
      Object.freeze({ id: 'gate_w_s', label: '서쪽 진입 문주(남)', x: 2.9, z: pathZSunset(2.9) + 2.3, r: 0.62 }),
      Object.freeze({ id: 'gate_e_n', label: '동쪽 출구 문주(북)', x: 171.6, z: pathZSunset(171.6) - 2.3, r: 0.62 }),
      Object.freeze({ id: 'gate_e_s', label: '동쪽 출구 문주(남)', x: 171.6, z: pathZSunset(171.6) + 2.3, r: 0.62 }),
      Object.freeze({ id: 'wreck_cart', label: '부서진 교역 마차', x: 58.0, z: pathZSunset(58) + 3.6, r: 1.9 }),
      Object.freeze({ id: 'waypoint', label: '고대 순례 표식', x: SUNSET_PAD.x, z: SUNSET_PAD.z, r: 1.15 }),
      Object.freeze({ id: 'chest_rock', label: '비밀상자 바위', x: 57.4, z: pathZSunset(56) - 9.6, r: 1.1 }),
      Object.freeze({ id: 'herald_rock', label: '전령 흔적 바위', x: 88.0, z: pathZSunset(88) - 3.4, r: 1.0 }),
      ...riverBlockers('sunset_road')
    ])
  }),
  gate_hill_road: Object.freeze({
    bounds: BOUNDS.gate_hill_road,
    circles: Object.freeze([
      Object.freeze({ id: 'gate_w_n', label: '서쪽 진입 문주(북)', x: 2.9, z: pathZGateHill(2.9) - 2.3, r: 0.62 }),
      Object.freeze({ id: 'gate_w_s', label: '서쪽 진입 문주(남)', x: 2.9, z: pathZGateHill(2.9) + 2.3, r: 0.62 }),
      Object.freeze({ id: 'brazier_1', label: '대형 화로대 1', x: 44.0, z: pathZGateHill(44) - 3.4, r: 0.9 }),
      Object.freeze({ id: 'brazier_2', label: '대형 화로대 2', x: 92.0, z: pathZGateHill(92) - 3.6, r: 0.9 }),
      Object.freeze({ id: 'brazier_3', label: '대형 화로대 3', x: 134.0, z: pathZGateHill(134) - 3.5, r: 0.9 }),
      Object.freeze({ id: 'banner_1', label: '왕실 깃발 1', x: 56.0, z: pathZGateHill(56) + 3.2, r: 0.5 }),
      Object.freeze({ id: 'banner_2', label: '왕실 깃발 2', x: 104.0, z: pathZGateHill(104) + 3.4, r: 0.5 }),
      Object.freeze({ id: 'banner_3', label: '왕실 깃발 3', x: 146.0, z: pathZGateHill(146) + 3.2, r: 0.5 }),
      Object.freeze({ id: 'waypoint', label: '성문 경비초소 등불 표식', x: GATE_PAD.x, z: GATE_PAD.z, r: 1.15 }),
      Object.freeze({ id: 'chest_rock', label: '비밀상자 바위', x: 112.8, z: pathZGateHill(112) - 7.6, r: 1.1 }),
      Object.freeze({ id: 'gate_n', label: '아덴 성문 북탑', x: 166.6, z: 1.2 - 4.2, r: 2.6 }),
      Object.freeze({ id: 'gate_s', label: '아덴 성문 남탑', x: 166.6, z: 1.2 + 4.2, r: 2.6 }),
      Object.freeze({ id: 'gate_arch', label: '아덴 성문 쇠창살', x: 166.2, z: 1.2, r: 2.3 }),
      ...riverBlockers('gate_hill_road')
    ])
  })
});

export function isBlocked(field, x, z, r = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return 'invalid';
  const C = COLLISION[field]; if (!C) return 'invalid';
  const b = C.bounds;
  if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return 'bounds';
  const cs = C.circles;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz < (c.r + r) * (c.r + r)) return c.id;
  }
  return null;
}

/** 안전지대 — 서쪽 진입로(x < safeLineX) + 순례 표식/경비초소 쉼터 캠프 */
export const SAFE_AREA = Object.freeze({
  sunset_road: Object.freeze({ type: 'field', safeLineX: 7.5, camps: Object.freeze([Object.freeze({ id: 'sunset_camp', label: '고대 순례 표식 쉼터', x: SUNSET_PAD.x, z: SUNSET_PAD.z, r: 6.0 })]) }),
  gate_hill_road: Object.freeze({
    type: 'field', safeLineX: 7.5,
    camps: Object.freeze([
      Object.freeze({ id: 'gate_camp', label: '성문 경비초소 쉼터', x: GATE_PAD.x, z: GATE_PAD.z, r: 6.4 }),
      Object.freeze({ id: 'gate_guard_post', label: '아덴 성문 경비초소', x: 157.0, z: 1.4, r: 8.0 })
    ])
  })
});
export function isSafeAt(field, x, z, r = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
  const sa = SAFE_AREA[field]; if (!sa) return false;
  if (x < sa.safeLineX) return true;
  for (let i = 0; i < sa.camps.length; i++) {
    const c = sa.camps[i], dx = x - c.x, dz = z - c.z, rr = c.r + Math.max(0, r || 0);
    if (dx * dx + dz * dz <= rr * rr) return true;
  }
  return false;
}

/* ── 대기(하늘·안개·태양) — 필드별 황혼/석양 ── */
export const ATMOS = Object.freeze({
  sunset_road: Object.freeze({
    sunDir: [-0.42, 0.20, 0.62], sunColor: 0xffc583, sunIntensity: 3.35,
    skyTop: 0x6a7ba4, skyMid: 0xe8a97e, skyHorizon: 0xffdfae, skyGround: 0xd7a678,
    fogColor: 0xecc293, fogDensity: 0.0036,
    hemiSky: 0xbcc6db, hemiGround: 0x7a5f44, hemiIntensity: 0.98,
    fillColor: 0x96a2c8, fillIntensity: 0.66, bounceColor: 0xff9f66, bounceIntensity: 0.34,
    ambColor: 0x5f4e40, ambIntensity: 0.5, exposure: 1.22, shadowExtent: 32, center: [85, 0.4, 0]
  }),
  gate_hill_road: Object.freeze({
    sunDir: [-0.34, 0.17, 0.70], sunColor: 0xffbf7c, sunIntensity: 3.1,
    skyTop: 0x4c5d84, skyMid: 0xc88f78, skyHorizon: 0xffcf96, skyGround: 0xc19672,
    fogColor: 0xd7ad86, fogDensity: 0.0031,
    hemiSky: 0x9fb0cf, hemiGround: 0x66503e, hemiIntensity: 0.9,
    fillColor: 0x8a97c0, fillIntensity: 0.62, bounceColor: 0xff9a60, bounceIntensity: 0.32,
    ambColor: 0x54463c, ambIntensity: 0.5, exposure: 1.2, shadowExtent: 34, center: [85, 1.5, 0]
  })
});

export const CAMERA_PRESETS = Object.freeze({
  sunset_road: Object.freeze({ label: '① 노을 가도', target: [58.0, 2.6, 2.4], theta: -1.72, phi: 0.3, dist: 26, fov: 44 }),
  gate_hill_road: Object.freeze({ label: '② 성문 언덕길', target: [116.0, 6.2, 1.0], theta: -1.62, phi: 0.2, dist: 34, fov: 42 })
});

/** 도로 표지 · 지역 이름 */
export const FIELD_META = Object.freeze({
  sunset_road: Object.freeze({
    id: 'sunset_road', index: 1, name: '① 노을 가도', shortName: '노을 가도', icon: '🌅', lv: [10, 11], lvLabel: 'Lv 10~11',
    tagline: '고향 마을 동쪽 망루 너머 — 완만한 황혼 흙길 · 부서진 교역 마차와 전령의 흔적',
    bgm: 'sunset-road', world: WORLD_COORDS.sunset_road
  }),
  gate_hill_road: Object.freeze({
    id: 'gate_hill_road', index: 2, name: '② 성문 언덕길', shortName: '성문 언덕길', icon: '🏰', lv: [11, 12], lvLabel: 'Lv 11~12',
    tagline: '노을 가도 동쪽 — 왕실 화로와 깃발이 이어지는 언덕길, 저 멀리 아덴 내성과 대성당',
    bgm: 'gate-hill', world: WORLD_COORDS.gate_hill_road
  })
});

/* ═══════════════════════════════════════════════════════════════════════════
   3. 절차 PBR 텍스처 — 잔디 · 흙길 · 판석 · 석조 + 풀잎 알파 · 불씨 글로우
   ═══════════════════════════════════════════════════════════════════════════ */
function createTexFactory(registry) {
  function register(t) { registry.push(t); return t; }
  function mkDataTex(data, w, h, srgb) {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return register(t);
  }
  function createPBR(size, fn, opts = {}) {
    const N = size;
    const hgt = new Float32Array(N * N);
    const albedo = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) {
      const v = (y + 0.5) / N;
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N;
        const s = fn(u, v);
        const i = y * N + x;
        hgt[i] = s.h;
        albedo[i * 4] = c8(s.r); albedo[i * 4 + 1] = c8(s.g); albedo[i * 4 + 2] = c8(s.b); albedo[i * 4 + 3] = 255;
      }
    }
    const nrm = new Uint8Array(N * N * 4);
    const strength = opts.strength === undefined ? 2.0 : opts.strength;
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
        nrm[i] = Math.round((nx * 0.5 + 0.5) * 255); nrm[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        nrm[i + 2] = Math.round((nz * 0.5 + 0.5) * 255); nrm[i + 3] = 255;
      }
    }
    return { map: mkDataTex(albedo, N, N, true), normalMap: mkDataTex(nrm, N, N, false) };
  }
  return { register, createPBR, mkDataTex };
}

function buildTextures(factory) {
  const T = {};
  /* 잔디 — 밝은 중립 톤(정점 색이 색조를 결정) + 잎결 노멀 */
  T.grass = factory.createPBR(256, (u, v) => {
    const n1 = pfbm(u, v, 3, 3, 11, 3);
    const n2 = pfbm(u, v, 7, 7, 37, 2);
    const blades = pn(u, v, 92, 24, 53) * 0.55 + pn(u, v, 50, 16, 71) * 45 * 0.01;
    const fine = pn(u, v, 128, 128, 97);
    const t = smoothstep01((n1 - 0.32) / 0.4);
    let r = lerp(160, 214, t), g = lerp(170, 214, t), b = lerp(126, 168, t);
    const yel = smoothstep01((n2 - 0.54) / 0.3) * 0.3;
    r = lerp(r, 230, yel); g = lerp(g, 208, yel); b = lerp(b, 146, yel);
    const sh = 0.86 + 0.26 * blades + 0.1 * (fine - 0.5);
    r *= sh; g *= sh; b *= sh;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.3 + blades * 0.55 + fine * 0.1 };
  }, { strength: 1.7 });

  /* 짓밟힌 흙길 — 자갈 섞인 흙 */
  T.dirt = factory.createPBR(256, (u, v) => {
    const n1 = pfbm(u, v, 3, 3, 211, 3);
    const n2 = pfbm(u, v, 9, 9, 223, 2);
    const grit = pn(u, v, 120, 120, 227);
    let peb = 0, pebShade = 0;
    const gx = 9, gy = 9;
    const cx = Math.floor(u * gx), cy = Math.floor(v * gy);
    const wcx = ((cx % gx) + gx) % gx, wcy = ((cy % gy) + gy) % gy;
    if (ihash2(wcx, wcy, 233) > 0.5) {
      const px = (cx + 0.25 + 0.5 * ihash2(wcx, wcy, 239)) / gx, py = (cy + 0.25 + 0.5 * ihash2(wcx, wcy, 241)) / gy;
      const rr = 0.012 + 0.02 * ihash2(wcx, wcy, 251);
      const d = Math.hypot(u - px, v - py) / rr;
      if (d < 1) { peb = Math.sqrt(1 - d * d); pebShade = 0.72 + 0.5 * ihash2(wcx, wcy, 257); }
    }
    let r = lerp(150, 196, n1), g = lerp(120, 160, n1), b = lerp(86, 116, n1);
    const damp = smoothstep01((n2 - 0.54) / 0.2);
    r = lerp(r, r * 0.78, damp); g = lerp(g, g * 0.76, damp); b = lerp(b, b * 0.74, damp);
    const sh = 0.86 + 0.24 * grit + 0.1 * n2;
    r *= sh; g *= sh; b *= sh;
    if (peb > 0) { r = lerp(r, 200 * pebShade, peb); g = lerp(g, 186 * pebShade, peb); b = lerp(b, 160 * pebShade, peb); }
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.35 + n2 * 0.2 + grit * 0.12 + peb * 0.55 };
  }, { strength: 2.3 });

  /* 판석 · 조약돌 — 보로노이 석재 */
  T.cobble = factory.createPBR(256, (u, v) => {
    const cells = 7;
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
    let d1 = 9, d2 = 9, id = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox, cy = yi + oy;
      const wxc = ((cx % cells) + cells) % cells, wyc = ((cy % cells) + cells) % cells;
      const px = cx + 0.5 + (ihash2(wxc, wyc, 311) - 0.5) * 0.86;
      const py = cy + 0.5 + (ihash2(wxc, wyc, 317) - 0.5) * 0.86;
      const d = Math.hypot(x - px, y - py);
      if (d < d1) { d2 = d1; d1 = d; id = wxc + wyc * cells; } else if (d < d2) d2 = d;
    }
    const stone = smoothstep01(((d2 - d1) - 0.035) / 0.08);
    const hsh = ihash2(id, 7, 331);
    const shade = 0.78 + 0.4 * hsh;
    let r = 150 * shade, g = 142 * shade, b = 130 * shade;
    const grain = pn(u, v, 60, 60, 347);
    const sh = 0.88 + 0.22 * grain;
    r *= sh; g *= sh; b *= sh;
    const mr = 86 + 22 * grain, mg = 78 + 18 * grain, mb = 66 + 14 * grain;
    r = lerp(mr, r, stone); g = lerp(mg, g, stone); b = lerp(mb, b, stone);
    const dome = Math.sqrt(Math.max(0, stone));
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.18 + dome * 0.62 + grain * 0.08 };
  }, { strength: 2.8 });

  /* 풍화 석조 블록 — 성문·성벽·탑 */
  T.stone = factory.createPBR(256, (u, v) => {
    const rows = [0.22, 0.17, 0.21, 0.16, 0.24], cnts = [3, 4, 3, 4, 3];
    let acc = 0, row = 0, ly = 0;
    for (let i = 0; i < rows.length; i++) {
      if (v < acc + rows[i] || i === rows.length - 1) { row = i; ly = clamp((v - acc) / rows[i], 0, 1); break; }
      acc += rows[i];
    }
    const cnt = cnts[row], xs = u * cnt, ci = Math.floor(xs), wc = ((ci % cnt) + cnt) % cnt;
    const fx = xs - ci;
    const id = wc + row * 31;
    const gr = ihash2(id, 3, 401);
    const gr2 = ihash2(wc, row, 409);
    let r = lerp(132, 170, gr), g = lerp(122, 156, gr), b = lerp(106, 134, gr);
    const grain = pn(u, v, 48, 48, 421);
    const sh = 0.84 + 0.3 * grain;
    r *= sh; g *= sh; b *= sh;
    const edge = Math.min(1, Math.min(ly, 1 - ly) * 9) * Math.min(1, Math.min(fx, 1 - fx) * 9);
    const mortar = 1 - smoothstep01(edge);
    r = lerp(r, 62 + 20 * gr2, mortar * 0.85); g = lerp(g, 58 + 18 * gr2, mortar * 0.85); b = lerp(b, 52 + 16 * gr2, mortar * 0.85);
    /* 이끼 얼룩 */
    const moss = smoothstep01((pfbm(u, v, 3, 3, 431, 2) - 0.56) / 0.16) * (1 - ly) * 0.5;
    r = lerp(r, 78, moss * 0.6); g = lerp(g, 96, moss * 0.6); b = lerp(b, 56, moss * 0.6);
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.25 + edge * 0.55 + grain * 0.12 };
  }, { strength: 2.6 });

  return T;
}

function buildMaterials(T) {
  const M = {};
  M.dirt = new THREE.MeshStandardMaterial({ map: T.dirt.map, normalMap: T.dirt.normalMap, roughness: 0.94, metalness: 0.0, color: 0xffffff });
  M.cobble = new THREE.MeshStandardMaterial({ map: T.cobble.map, normalMap: T.cobble.normalMap, roughness: 0.88, metalness: 0.0, color: 0xffffff });
  M.stone = new THREE.MeshStandardMaterial({ map: T.stone.map, normalMap: T.stone.normalMap, roughness: 0.9, metalness: 0.02, color: 0xbcae98 });
  M.stoneDark = new THREE.MeshStandardMaterial({ map: T.stone.map, normalMap: T.stone.normalMap, roughness: 0.92, metalness: 0.04, color: 0x8b8172 });
  M.stoneCool = new THREE.MeshStandardMaterial({ map: T.stone.map, normalMap: T.stone.normalMap, roughness: 0.88, metalness: 0.05, color: 0x8f95a8 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x5a3f26, roughness: 0.88, metalness: 0.0 });
  M.woodDark = new THREE.MeshStandardMaterial({ color: 0x3a2818, roughness: 0.9, metalness: 0.0 });
  M.woodLight = new THREE.MeshStandardMaterial({ color: 0x7c5a36, roughness: 0.85, metalness: 0.0 });
  M.iron = new THREE.MeshStandardMaterial({ color: 0x2b2f37, roughness: 0.55, metalness: 0.75 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x6f7784, roughness: 0.42, metalness: 0.85 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xd9b063, roughness: 0.38, metalness: 0.8 });
  M.clothNavy = new THREE.MeshStandardMaterial({ color: 0x22335e, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
  M.clothGold = new THREE.MeshStandardMaterial({ color: 0xd9ad55, roughness: 0.62, metalness: 0.22, side: THREE.DoubleSide });
  M.clothCream = new THREE.MeshStandardMaterial({ color: 0xdccdaa, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide });
  M.clothRed = new THREE.MeshStandardMaterial({ color: 0x8f2f24, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide });
  M.roof = new THREE.MeshStandardMaterial({ color: 0x2c3a5c, roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide });
  M.roofBrown = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.86, metalness: 0.0 });
  M.plaster = new THREE.MeshStandardMaterial({ color: 0xb8aa92, roughness: 0.92, metalness: 0.0 });
  M.darkSilhouette = new THREE.MeshStandardMaterial({ color: 0x39415e, roughness: 0.9, metalness: 0.05 });
  M.window = new THREE.MeshBasicMaterial({ color: 0xffc46b });
  M.windowWarm = new THREE.MeshBasicMaterial({ color: 0xffdf9a });
  M.flame = new THREE.MeshBasicMaterial({ color: 0xffb44c, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  return M;
}

/* ═══════════════════════════════════════════════════════════════════════════
   4. 공용 절차 메시 빌더
   ═══════════════════════════════════════════════════════════════════════════ */
function makeGlowTexture(registry, inner, outer) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, inner || 'rgba(255,246,214,1)');
  gr.addColorStop(0.35, 'rgba(255,196,108,0.72)');
  gr.addColorStop(1, outer || 'rgba(255,150,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  registry.push(tex);
  return tex;
}
function makeMoteSprite(registry) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 1, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,240,200,0.95)'); gr.addColorStop(0.4, 'rgba(255,206,128,0.5)'); gr.addColorStop(1, 'rgba(255,180,90,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  registry.push(tex);
  return tex;
}
function makeGrassBladeTexture(registry) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  const rng = mulberry32(0x9e37);
  for (let i = 0; i < 26; i++) {
    const bx = 10 + rng() * 108;
    const h = 40 + rng() * 78;
    const lean = (rng() - 0.5) * 46;
    const w = 2.4 + rng() * 2.6;
    const grd = g.createLinearGradient(bx, 128, bx + lean, 128 - h);
    const tone = 0.78 + rng() * 0.24;
    grd.addColorStop(0, 'rgba(' + Math.round(98 * tone) + ',' + Math.round(118 * tone) + ',' + Math.round(52 * tone) + ',1)');
    grd.addColorStop(0.7, 'rgba(' + Math.round(164 * tone) + ',' + Math.round(168 * tone) + ',' + Math.round(84 * tone) + ',1)');
    grd.addColorStop(1, 'rgba(' + Math.round(206 * tone) + ',' + Math.round(180 * tone) + ',' + Math.round(108 * tone) + ',0.92)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(bx - w, 128);
    g.quadraticCurveTo(bx + lean * 0.4 - w * 0.5, 128 - h * 0.6, bx + lean, 128 - h);
    g.quadraticCurveTo(bx + lean * 0.4 + w * 0.5, 128 - h * 0.6, bx + w, 128);
    g.closePath(); g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  registry.push(tex);
  return tex;
}

function makeBox(w, h, d, mat, x, y, z, ry, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); if (ry) m.rotation.y = ry;
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function makeCyl(rt, rb, h, seg, mat, x, y, z, parent, open) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function makeCone(rt, h, seg, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(rt, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true;
  parent.add(m);
  return m;
}

/* ═══════════════════════════════════════════════════════════════════════════
   5. 하늘 · 조명 (동쪽 사냥터 다크엔진 하늘 셰이더 계열 — 구름·태양 글로우)
   ═══════════════════════════════════════════════════════════════════════════ */
const GLSL_SKY_FRAG = [
  'uniform vec3 uSunDir, uTop, uMid, uHorizon, uGround;',
  'uniform float uTime;',
  'varying vec3 vDir;',
  'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
  'float fbm4(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; } return s; }',
  'float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.07 + vec2(5.1, 13.4); a *= 0.5; } return s; }',
  'void main(){',
  '  vec3 d = normalize(vDir);',
  '  float h = d.y;',
  '  vec3 sd = normalize(uSunDir);',
  '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.18, h));',
  '  col = mix(col, uTop, smoothstep(0.14, 0.68, h));',
  '  float sdot = max(dot(d, sd), 0.0);',
  '  col += vec3(1.0, 0.80, 0.52) * (pow(sdot, 6.0) * 0.32 + pow(sdot, 40.0) * 0.66 + pow(sdot, 300.0) * 2.2);',
  '  float skyMask = smoothstep(0.008, 0.075, h);',
  '  vec2 cuv = d.xz / max(h + 0.10, 0.06);',
  '  vec2 puv = cuv * 0.80 + vec2(uTime * 0.008, 0.0);',
  '  float cb = fbm4(puv * 1.20 + vec2(3.1, 7.4));',
  '  float cd = fbm3(puv * 3.20 - vec2(1.7, 4.2));',
  '  float puff = smoothstep(0.44, 0.72, cb * 0.84 + cd * 0.34);',
  '  vec2 suv = vec2(cuv.x * 0.30 + uTime * 0.006, cuv.y * 1.45);',
  '  float streak = smoothstep(0.36, 0.60, fbm3(suv + vec2(9.3, 2.6)) * 0.80 + cb * 0.42);',
  '  float cov = mix(puff, streak, 0.72) * skyMask * 0.88;',
  '  float cloudShade = fbm3(puv * 2.20 + vec2(7.7, 1.3));',
  '  vec3 cloudLit = mix(vec3(1.0, 0.84, 0.66), uHorizon, 0.38);',
  '  vec3 cloudDark = mix(vec3(0.30, 0.25, 0.28), uTop, 0.42);',
  '  float litF = smoothstep(0.34, 0.72, cb * 0.58 + cloudShade * 0.52);',
  '  vec3 ccol = mix(cloudDark, cloudLit, clamp(litF * 0.82, 0.0, 1.0));',
  '  col = mix(col, ccol, cov * 0.82);',
  '  col = mix(uGround, col, smoothstep(-0.14, 0.01, h));',
  '  col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));',
  '  gl_FragColor = vec4(col, 1.0);',
  '}'
].join('\n');

function buildSkyAndLights(ctx) {
  const scene = ctx.scene;
  const sunDir = new THREE.Vector3(-0.42, 0.2, 0.62).normalize();
  ctx.sunDir = sunDir;
  const skyGeo = ctx.track(new THREE.SphereGeometry(420, 32, 16));
  const skyMat = ctx.track(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTop: { value: new THREE.Color(0x6a7ba4) }, uMid: { value: new THREE.Color(0xe8a97e) },
      uHorizon: { value: new THREE.Color(0xffdfae) }, uGround: { value: new THREE.Color(0xd7a678) },
      uTime: { value: 0 }
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: GLSL_SKY_FRAG
  }));
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.name = 'SkyDome'; sky.frustumCulled = false;
  scene.add(sky);
  ctx.sky = sky; ctx.skyMat = skyMat;

  scene.fog = new THREE.FogExp2(0xecc293, 0.0036);

  const hemi = new THREE.HemisphereLight(0xbcc6db, 0x7a5f44, 0.98); hemi.name = 'HemiLight'; scene.add(hemi);
  ctx.hemi = hemi;
  const sun = new THREE.DirectionalLight(0xffc583, 3.35); sun.name = 'SunLight';
  sun.castShadow = ctx.shadows !== false;
  const isLow = ctx.quality === 'low';
  sun.shadow.mapSize.set(isLow ? 1024 : 2048, isLow ? 1024 : 2048);
  sun.shadow.camera.left = -32; sun.shadow.camera.right = 32; sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 190;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 2.4;
  scene.add(sun); scene.add(sun.target);
  ctx.sun = sun;
  const fill = new THREE.DirectionalLight(0x96a2c8, 0.66); fill.name = 'FillLight'; fill.position.set(-28, 22, -24); scene.add(fill);
  const bounce = new THREE.DirectionalLight(0xff9f66, 0.34); bounce.name = 'BounceLight'; bounce.position.set(12, 9, 34); scene.add(bounce);
  const amb = new THREE.AmbientLight(0x5f4e40, 0.5); amb.name = 'AmbLight'; scene.add(amb);
  ctx.fill = fill; ctx.bounce = bounce; ctx.amb = amb;

  const glowTex = ctx.glowTex || makeGlowTexture(ctx.texRegistry, 'rgba(255,244,206,1)', 'rgba(255,150,60,0)');
  const glowMat = ctx.track(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
  const glow = new THREE.Sprite(glowMat); glow.name = 'SunGlow'; glow.scale.set(150, 150, 1); glow.renderOrder = -3;
  scene.add(glow);
  ctx.sunGlow = glow;
}

function applyAtmosphere(ctx, fieldId) {
  const a = ATMOS[fieldId] || ATMOS.sunset_road;
  const sunDir = ctx.sunDir.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).normalize();
  const focus = new THREE.Vector3(a.center[0], a.center[1], a.center[2]);
  ctx.sun.color.setHex(a.sunColor); ctx.sun.intensity = a.sunIntensity;
  ctx.sun.position.copy(focus).addScaledVector(sunDir, 82);
  ctx.sun.target.position.copy(focus); ctx.sun.target.updateMatrixWorld();
  const ext = a.shadowExtent || 32;
  ctx.sun.shadow.camera.left = -ext; ctx.sun.shadow.camera.right = ext;
  ctx.sun.shadow.camera.top = ext; ctx.sun.shadow.camera.bottom = -ext;
  ctx.sun.shadow.camera.updateProjectionMatrix();
  ctx.hemi.color.setHex(a.hemiSky); ctx.hemi.groundColor.setHex(a.hemiGround); ctx.hemi.intensity = a.hemiIntensity;
  ctx.fill.color.setHex(a.fillColor); ctx.fill.intensity = a.fillIntensity;
  ctx.bounce.color.setHex(a.bounceColor); ctx.bounce.intensity = a.bounceIntensity;
  ctx.amb.color.setHex(a.ambColor); ctx.amb.intensity = a.ambIntensity;
  if (ctx.scene.fog) { ctx.scene.fog.color.setHex(a.fogColor); ctx.scene.fog.density = a.fogDensity; }
  if (ctx.skyMat) {
    ctx.skyMat.uniforms.uSunDir.value.copy(sunDir);
    ctx.skyMat.uniforms.uTop.value.setHex(a.skyTop);
    ctx.skyMat.uniforms.uMid.value.setHex(a.skyMid);
    ctx.skyMat.uniforms.uHorizon.value.setHex(a.skyHorizon);
    ctx.skyMat.uniforms.uGround.value.setHex(a.skyGround);
  }
  if (ctx.sunGlow) {
    ctx.sunGlow.position.set(a.center[0] + sunDir.x * 340, Math.max(30, sunDir.y * 340), a.center[2] + sunDir.z * 340);
    ctx.sunGlow.material.color.setHex(a.sunColor);
  }
  if (ctx.renderer) ctx.renderer.toneMappingExposure = a.exposure;
  ctx.exposure = a.exposure;
}

/* ═══════════════════════════════════════════════════════════════════════════
   6. 원경 산맥 링 · 원경 평원 · 지형 · 길 · 강줄기
   ═══════════════════════════════════════════════════════════════════════════ */
function buildMountainRings(ctx, field, group, palette) {
  const rings = [
    { r: 300, h: 52, seed: 71, col: palette.far, seg: 200 },
    { r: 238, h: 42, seed: 43, col: palette.mid, seg: 190 },
    { r: 184, h: 28, seed: 29, col: palette.near, seg: 180 }
  ];
  const cxp = 85, czp = 0;
  rings.forEach((ring, ri) => {
    const seg = ring.seg;
    const pos = new Float32Array((seg + 1) * 2 * 3);
    const col = new Float32Array((seg + 1) * 2 * 3);
    const idx = [];
    const top = new THREE.Color(ring.col), base = new THREE.Color(palette.base);
    /* 발치도 능선 색을 살려 안개빛은 살짝만 섞는다 — 창백한 톱니가 아니라 켜켜이 쌓인 능선 실루엣 */
    const bottom = base.clone().lerp(top, 0.62);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const n = pfbm(i / seg * 9, ri * 0.37, 9, 3, ring.seed, 3);
      const spike = Math.pow(pfbm(i / seg * 20, 1.7 + ri, 14, 2, ring.seed + 9, 2), 2.0) * 0.32;
      const hgt = ring.h * (0.42 + 0.78 * n + spike);
      const x = cxp + Math.sin(a) * ring.r, z = czp + Math.cos(a) * ring.r;
      const yb = -6, yt = -4 + hgt;
      pos[i * 6] = x; pos[i * 6 + 1] = yb; pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x; pos[i * 6 + 4] = yt; pos[i * 6 + 5] = z;
      const bf = 0.82 + 0.18 * pfbm(i / seg * 5, 1.1, 5, 2, ring.seed + 5, 2);
      col[i * 6] = bottom.r * bf; col[i * 6 + 1] = bottom.g * bf; col[i * 6 + 2] = bottom.b * bf;
      const tf = 0.72 + 0.28 * pfbm(i / seg * 6, 2.3, 6, 2, ring.seed + 3, 2);
      col[i * 6 + 3] = top.r * tf; col[i * 6 + 4] = top.g * tf; col[i * 6 + 5] = top.b * tf;
      if (i < seg) {
        const b0 = i * 2, b1 = i * 2 + 1, b2 = (i + 1) * 2, b3 = (i + 1) * 2 + 1;
        idx.push(b0, b1, b2, b1, b3, b2);
      }
    }
    const geo = ctx.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    /* fog:false — 안개에 씻겨 창백해지지 않게 색 그라디언트(발치 안개빛 → 능선 보랏빛)를 그대로 보존 */
    const mat = ctx.track(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'MountainRing' + ri; mesh.frustumCulled = false;
    group.add(mesh);
  });
  /* 원경 평원 디스크 — 지형 가장자리와 산맥 발치 사이의 공백을 안개빛 대지로 */
  const discGeo = ctx.track(new THREE.CircleGeometry(390, 48));
  const discMat = ctx.track(new THREE.MeshBasicMaterial({ color: palette.ground, fog: true }));
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.rotation.x = -Math.PI / 2; disc.position.set(cxp, -6.2, czp); disc.name = 'FarPlain';
  group.add(disc);
}

/* 2026-12-31 경계선 스무스(영구 기준점) — 노을 가도·성문 언덕길 지형용 월드노이즈 블렌딩 GLSL.
 * 흙길 경계(해석적 pathZ + fbm), 마차 바퀴자국, 잔자갈 전환 띠, 개울 젖은 호안을 픽셀 단위로 스플래트한다. */
const RD_TERRAIN_NOISE_GLSL = `
float rdHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rdNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = rdHash(i), b = rdHash(i + vec2(1.0, 0.0)), c = rdHash(i + vec2(0.0, 1.0)), d = rdHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float rdFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * rdNoise(p); p = p * 2.07 + vec2(5.3, 9.1); a *= 0.5; } return s / 0.875; }
float rdSS(float e0, float e1, float x){ float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
`;
const RD_TERRAIN_BLEND_BLOCK = [
  '  vec2 rW = vRdWPos.xz;',
  '  float rNano = rdFbm(rW * 0.33 + vec2(3.1, 1.7));',
  '  float rMid = rdFbm(rW * 0.085 + vec2(7.0, 2.0));',
  '  float rN1 = rdFbm(rW * 0.55 + vec2(1.9, 4.3));',
  '  float rN2 = rdFbm(rW * 2.10 + vec2(8.2, 2.4));',
  '  float rN3 = rdNoise(rW * 9.0);',
  '  float rTexLum = dot(texture2D(map, rW / 7.5).rgb, vec3(0.30, 0.59, 0.11));',
  // 색 결정은 color_fragment 자리에서 한다: diffuseColor.rgb = 잔디 텍스처 map 결, vColor = 잔디/고원 색 변주
  '  vec3 rdTex = diffuseColor.rgb;',
  '  vec3 rdGrass = rdTex * vColor;',
  // 도로 중심선 z(x) — JS pathZSunset / pathZGateHill 과 같은 식(단일 기준표): 애니메이션 없음
  '  float rdPathZ = mix(1.5 + 2.4 * sin(rW.x * 0.043 + 0.4) + 1.1 * sin(rW.x * 0.019 - 0.8), 1.4 + 1.9 * sin(rW.x * 0.04 + 0.6) - 0.012 * rW.x, uRdGate);',
  '  float rdDP = abs(rW.y - rdPathZ);',
  // ① 흙길↔잔디 경계 — 월드 fbm 으로 흔든 경계(칼선 제거)
  '  float rdDirtK = 1.0 - smoothstep(1.50, 2.80, rdDP + (rN1 - 0.5) * 1.25 + (rN2 - 0.5) * 0.40 + (rNano - 0.5) * 0.20);',
  '  rdDirtK = clamp(rdDirtK * (0.78 + rN3 * 0.40), 0.0, 0.95);',
  // ② 도로 안쪽 옅은 마차 바퀴자국 2줄(중심선 ±0.86m)
  '  float rdRut = (1.0 - smoothstep(0.12, 0.52, abs(rdDP - 0.86 + (rN2 - 0.5) * 0.30))) * (0.45 + 0.55 * rN1);',
  '  vec3 rdDirt = rdTex * vec3(0.50, 0.34, 0.175);',
  '  rdDirt *= mix(1.0, 0.64, rdRut * rdDirtK);',
  '  vec3 rdCol = mix(rdGrass, rdDirt, rdDirtK);',
  // ③ 흙↔잔디 경계 자잘/모래 전환 띠
  '  float rdBand = rdDirtK * (1.0 - rdDirtK) * 4.0;',
  '  float rdGravel = smoothstep(0.28, 0.70, rdBand * (0.45 + rN3)) * (0.35 + 0.40 * rN3);',
  '  rdCol = mix(rdCol, rdTex * vec3(0.50, 0.45, 0.36), rdGravel * 0.55);',
  // ④ 개울 — 물가에서 뻗는 모래 둑(노이즈로 흔든 경계) + 젖은 호안(명도↓)
  '  float rwSun = 2.6 + rdSS(112.0, 174.0, rW.x) * 5.2;',
  '  float rwGate = 4.6 + rdSS(60.0, 140.0, rW.x) * 4.4 + rdSS(160.0, 174.0, rW.x) * 5.0;',
  '  float rdHalf = mix(rwSun, rwGate, uRdGate) * 0.5;',
  '  float rdD = 1.0e5;',
  '  for (int i = 0; i < 11; i++) {',
  '    if (i + 1 >= uRdRiverN) break;',
  '    vec2 ra = uRdRiver[i], rb = uRdRiver[i + 1];',
  '    vec2 rab = rb - ra; vec2 raw = rW - ra;',
  '    float rt = clamp(dot(raw, rab) / max(dot(rab, rab), 1.0e-4), 0.0, 1.0);',
  '    rdD = min(rdD, length(raw - rab * rt));',
  '  }',
  '  float rdEdge = rdD - rdHalf;',
  '  float rdSandy = 1.0 - smoothstep(-0.1, 1.7, rdEdge + (rN1 - 0.5) * 1.15 + (rN2 - 0.5) * 0.40);',
  '  rdCol = mix(rdCol, rdTex * vec3(0.44, 0.35, 0.215), rdSandy * 0.82);',
  '  float rdShore = smoothstep(0.60, 0.96, vRdWet + (rMid - 0.5) * 0.26 + (rNano - 0.5) * 0.10);',
  '  rdCol = mix(rdCol, rdCol * vec3(0.48, 0.58, 0.46) + vec3(0.002, 0.004, 0.002), rdShore * 0.80);',
  '  diffuseColor.rgb = rdCol;'
].join('\n');

function buildTerrain(ctx, field, group) {
  const T = TERRAIN;
  const segX = 128, segZ = 96;
  const geo = ctx.track(new THREE.PlaneGeometry(T.sizeX, T.sizeZ, segX, segZ));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const wets = new Float32Array(pos.count);
  const cA = new THREE.Color(), cB = new THREE.Color(), cC = new THREE.Color();
  const colGrassA = new THREE.Color(field === 'gate_hill_road' ? 0x8d8a56 : 0x99914f);
  const colGrassB = new THREE.Color(field === 'gate_hill_road' ? 0xa38a54 : 0xbf9354);
  const colGrassC = new THREE.Color(field === 'gate_hill_road' ? 0x6f7a48 : 0x7d8746);
  const colRock = new THREE.Color(0x8f8676);
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + T.centerX, wz = pos.getZ(i) + T.centerZ;
    const h = getTerrainHeight(field, wx, wz);
    pos.setY(i, h);
    uv.setXY(i, uv.getX(i) * (T.sizeX / 7.5), uv.getY(i) * (T.sizeZ / 7.5));
    const n1 = pfbm(wx * 0.031 + 5.1, wz * 0.031, 3, 3, field === 'gate_hill_road' ? 401 : 311, 3);
    const n2 = pfbm(wx * 0.014, wz * 0.014 + 2.2, 2, 2, field === 'gate_hill_road' ? 421 : 331, 2);
    cA.copy(colGrassA).lerp(colGrassB, smoothstep01((n1 - 0.36) / 0.32));
    cA.lerp(colGrassC, smoothstep01((0.44 - n2) / 0.24) * 0.7);
    const dPath = Math.abs(wz - pathZ(field, wx));
    const dR = distToRiver(field, wx, wz), rw = riverWidth(field, wx);
    void dPath;
    // 2026-12-31 경계선 스무스 — 정점 색은 잔디·고원 변주만 유지하고, 흙길·개울 둑 색은 셰이더
    // RD_TERRAIN_BLEND_BLOCK(color_fragment 자리)이 월드 노이즈로 픽셀 단위 칠한다(드로우콜 +0 · 텍스처 +0).
    const rockK = smoothstep01((h - 5.2) / 4.2) * 0.6;
    cA.lerp(colRock, rockK);
    // 개울 둑 젖은 호안 마스크(셰이더가 fbm 으로 흔들어 사용)
    wets[i] = 1 - smoothstep01((dR - rw * 0.30) / (rw * 0.30 + 0.85));
    colors[i * 3] = cA.r; colors[i * 3 + 1] = cA.g; colors[i * 3 + 2] = cA.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aRdWet', new THREE.BufferAttribute(wets, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.grass.map, normalMap: ctx.T.grass.normalMap, vertexColors: true, roughness: 0.95, metalness: 0.0 }));
  mat.name = 'terrainBlend:' + field;
  /* 경계선 스무스 — 도로·개울 폴리라인을 유니폼으로 넣어 같은 식으로 픽셀 스플래트 */
  const riverPts = field === 'gate_hill_road' ? GATE_RIVER : SUNSET_STREAM;
  const rArr = [];
  for (let i = 0; i < 12; i++) { const p = riverPts[Math.min(i, riverPts.length - 1)]; rArr.push(new THREE.Vector2(p[0], p[1])); }
  const rdU = {
    gate: { value: field === 'gate_hill_road' ? 1 : 0 },
    river: { value: rArr },
    riverN: { value: riverPts.length }
  };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRdGate = rdU.gate;
    sh.uniforms.uRdRiver = rdU.river;
    sh.uniforms.uRdRiverN = rdU.riverN;
    sh.vertexShader = 'varying vec3 vRdWPos;\nvarying float vRdWet;\nattribute float aRdWet;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRdWPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  vRdWet = aRdWet;');
    sh.fragmentShader = 'varying vec3 vRdWPos;\nvarying float vRdWet;\nuniform float uRdGate;\nuniform int uRdRiverN;\nuniform vec2 uRdRiver[12];\n' + RD_TERRAIN_NOISE_GLSL + sh.fragmentShader
      .replace('#include <color_fragment>', RD_TERRAIN_BLEND_BLOCK)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor *= mix(1.0, 0.42, rdShore);');
  };
  mat.customProgramCacheKey = () => 'ardenRoadTerrainBlend2:' + field;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'RoadTerrain:' + field; mesh.position.set(T.centerX, 0, T.centerZ);
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

/* 2026-12-31 경계선 스무스 — 도로 리본 직선 칼선 제거: 월드 fbm 알파 페더 + 가장자리 자잘 띠 + (흡길만) 마차 바퀴자국. */
const RD_RIBBON_NOISE_GLSL = `
float rpHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rpNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = rpHash(i), b = rpHash(i + vec2(1.0, 0.0)), c = rpHash(i + vec2(0.0, 1.0)), d = rpHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float rpFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * rpNoise(p); p = p * 2.07 + vec2(5.3, 9.1); a *= 0.5; } return s / 0.875; }
`;
function applyRoadRibbonBlend(ribMat, opts = {}) {
  const rut = opts.rut !== false;
  const ribRiver = opts.riverPts || SUNSET_STREAM;
  const ribU = {
    river: { value: Array.from({ length: 12 }, (_, i) => { const p = ribRiver[Math.min(i, ribRiver.length - 1)]; return new THREE.Vector2(p[0], p[1]); }) },
    riverN: { value: ribRiver.length }
  };
  ribMat.onBeforeCompile = (sh) => {
    sh.uniforms.uRdRiver = ribU.river;
    sh.uniforms.uRdRiverN = ribU.riverN;
    sh.vertexShader = 'varying vec3 vRpW;\nvarying vec2 vRpUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRpW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vRpUv = uv;');
    const lines = [
      '#include <map_fragment>',
      '  float rpEx = min(vRpUv.x, 1.0 - vRpUv.x);',
      '  float rpN1 = rpFbm(vRpW.xz * 0.62 + vec2(1.3, 4.7));',
      '  float rpN2 = rpFbm(vRpW.xz * 2.35 + vec2(3.7, 1.9));',
      '  float rpN3 = rpNoise(vRpW.xz * 11.0);',
      '  float rpEdge = rpEx + (rpN1 - 0.5) * 0.30 + (rpN2 - 0.5) * 0.13;'
    ];
    if (rut) {
      lines.push(
        '  float rpRut = (1.0 - smoothstep(0.030, 0.115, abs(abs(vRpUv.x - 0.5) - 0.20))) * (0.45 + 0.55 * rpN2);',
        '  diffuseColor.rgb *= mix(1.0, 0.62, rpRut);',
        '  diffuseColor.rgb *= mix(1.0, 0.86, 1.0 - smoothstep(0.0, 0.12, abs(vRpUv.x - 0.5)));'
      );
    }
    lines.push(
      '  float rpGravel = smoothstep(0.16, 0.32, rpEx) * (1.0 - smoothstep(0.30, 0.46, rpEx)) * smoothstep(0.30, 0.80, rpN2 + rpN3 * 0.35);',
      '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.22, 1.16, 1.05) + vec3(0.016, 0.014, 0.010), rpGravel * 0.62);',
      '  float rpAlpha = smoothstep(0.0, 0.30, rpEdge) * (0.74 + 0.26 * smoothstep(0.16, 0.58, rpEdge + (rpN1 - 0.5) * 0.22));'
    );
    let frag = 'varying vec3 vRpW;\nvarying vec2 vRpUv;\nuniform int uRdRiverN;\nuniform vec2 uRdRiver[12];\n' + RD_RIBBON_NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', lines.join('\n'));
    // 물가에 닿는 리본 가장자리는 젖은 둑처럼 어둡게(개울 폴리라인 거리) — 수면 위 노이즈 호안 띠와 같은 경계
    frag = frag.replace('#include <alphamap_fragment>', [
      '#include <alphamap_fragment>',
      '  float rpD = 1.0e5;',
      '  for (int i = 0; i < 11; i++) {',
      '    if (i + 1 >= uRdRiverN) break;',
      '    vec2 ra = uRdRiver[i], rb = uRdRiver[i + 1];',
      '    vec2 rab = rb - ra; vec2 raw = vRpW.xz - ra;',
      '    float rt = clamp(dot(raw, rab) / max(dot(rab, rab), 1.0e-4), 0.0, 1.0);',
      '    rpD = min(rpD, length(raw - rab * rt));',
      '  }',
      '  float rpWet = 1.0 - smoothstep(0.0, 3.2, rpD + (rpN1 - 0.5) * 2.0);',
      '  diffuseColor.rgb *= mix(1.0, 0.55, rpWet * 0.8);',
      '  diffuseColor.a *= rpAlpha;'
    ].join('\n'));
    sh.fragmentShader = frag;
  };
  ribMat.customProgramCacheKey = () => (opts.cacheKey || 'ardenRoadRibbonBlendV1');
  return ribMat;
}

/** 길 리본 — 중심선을 따라 지형에 붙는 도로 (흙길/판석) */
function buildPathRibbon(ctx, field, group, mat, width) {
  // 2026-12-31 경계선 스무스 — 공용 재질(M.dirt/M.cobble)은 그대로 두고 이 리본 전용 클론에만 알파 페더를 얹는다
  const ribMat = ctx.track(mat.clone());
  ribMat.name = 'roadRibbonBlend:' + field;
  ribMat.transparent = true;
  ribMat.depthWrite = false;
  ribMat.polygonOffset = true; ribMat.polygonOffsetFactor = -2; ribMat.polygonOffsetUnits = -2;
  applyRoadRibbonBlend(ribMat, {
    rut: field !== 'gate_hill_road',
    riverPts: field === 'gate_hill_road' ? GATE_RIVER : SUNSET_STREAM,
    cacheKey: 'ardenRoadRibbonBlendV1:' + field
  });
  const x0 = 1.0, x1 = 173.5, step = 2.0;
  const segs = Math.round((x1 - x0) / step);
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const x = x0 + (x1 - x0) * (i / segs);
    const zc = pathZ(field, x);
    const dzd = (pathZ(field, x + 0.5) - pathZ(field, x - 0.5));
    const len = Math.hypot(1, dzd);
    const nx = -dzd / len, nz = 1 / len;   // 좌측 법선(수평)
    for (let s = -1; s <= 1; s += 2) {
      const px = x + nx * (width * 0.5) * s, pz = zc + nz * (width * 0.5) * s;
      const py = getTerrainHeight(field, px, pz) + 0.045;
      pos.push(px, py, pz);
      uvs.push(s < 0 ? 0 : 1, x / (field === 'gate_hill_road' ? 2.4 : 2.8));
    }
    if (i < segs) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = ctx.track(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, ribMat);
  mesh.name = 'RoadPath:' + field; mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  group.add(mesh);
  return mesh;
}

/** 강줄기 — 지형을 따라 흐르는 반투명 물결 셰이더 */
const GLSL_WATER_VERT = [
  'varying vec2 vUv; varying vec3 vW;',
  'void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }'
].join('\n');
const GLSL_WATER_FRAG = [
  'uniform float uTime; uniform vec3 uShallow, uDeep, uGlint;',
  'uniform vec4 uDbg;', // xy=도개교 중심, zw=반폭(x, z) — 접선 거품 영역
  'varying vec2 vUv; varying vec3 vW;',
  'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
  'float rFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; } return s / 0.875; }',
  'void main(){',
  '  vec2 uv = vUv;',
  '  float flow = uTime * 0.42;',
  '  float r1 = vnoise(vec2(uv.x * 26.0 - flow, uv.y * 3.2 + sin(uv.x * 6.0 + uTime * 0.5) * 0.3));',
  '  float r2 = vnoise(vec2(uv.x * 52.0 - flow * 1.7, uv.y * 6.5 + 3.1));',
  '  float edge = min(uv.y, 1.0 - uv.y) * 2.0;',          // 0 물가 .. 1 중심
  // 2026-12-31 경계선 스무스(영구 기준점) — 수면 가장자리를 월드 fbm 으로 흔들어 직선 물가 제거(지형·충돌 무수정)
  '  float wN1 = rFbm(vW.xz * 0.42 + vec2(3.1, 1.7));',
  '  float wN2 = rFbm(vW.xz * 1.65 + vec2(8.2, 2.4));',
  '  float ew = edge + (wN1 - 0.5) * 0.55 + (wN2 - 0.5) * 0.18;',
  // 깊이(중심도) 기반: 물가 얕은 청록 → 중심 깊은 청남
  '  float dep = smoothstep(0.04, 0.86, clamp(ew, 0.0, 1.0));',
  '  vec3 col = mix(uShallow, uDeep, dep * 0.88 + (r1 - 0.5) * 0.12);',
  '  float glint = smoothstep(0.62, 0.86, r1 * 0.62 + r2 * 0.48) * 0.8;',
  '  col = mix(col, uGlint, glint * 0.6);',
  // 얇은 노이즈 레이스 물거품 — 물가 띠 + 도개교 접선
  '  float lace = (1.0 - smoothstep(0.05, 0.55, ew)) * smoothstep(0.34, 0.80, wN2 * 0.55 + r2 * 0.55);',
  '  vec2 db = abs(vW.xz - uDbg.xy) - uDbg.zw;',
  '  float dsd = max(db.x, db.y);',
  '  float contact = (1.0 - smoothstep(0.0, 0.9, abs(dsd))) * smoothstep(0.30, 0.72, wN2 * 0.70 + r2 * 0.50);',
  '  col = mix(col, vec3(0.92, 0.9, 0.82), clamp(lace * 0.55 + contact * 0.70, 0.0, 0.85));',
  '  col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));',
  // 소프트 알파 — 물가 노이즈 곡선을 따라 0으로 스밈
  '  float alpha = smoothstep(-0.04, 0.34, ew) * 0.90 + 0.02;',
  '  gl_FragColor = vec4(col, alpha);',
  '}'
].join('\n');

function buildRiver(ctx, field, group, opts) {
  const x0 = field === 'gate_hill_road' ? -8 : 110;
  const x1 = field === 'gate_hill_road' ? 172.5 : 190;
  const step = 2.0;
  const segs = Math.round((x1 - x0) / step);
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const x = x0 + (x1 - x0) * (i / segs);
    const zc = riverCenterZ(field, x);
    // 2026-12-31 경계선 스무스 — 수면 리본을 물리 폭의 1.6배로 넓게 깔고, uv.y 0/1 이 '원래 물가'를 가리키게 해
    // 가장자리 노이즈 알파 페더가 지오메트리 안에서 0으로 스며 사라지게 한다(직선 칼선 방지)
    const w = riverWidth(field, x) * 1.6;
    const wy = waterSurfaceY(field, x);
    for (let s = -1; s <= 1; s += 2) {
      pos.push(x, wy, zc + (w * 0.5) * s);
      uvs.push(x / 9.0, s < 0 ? -0.3 : 1.3);
    }
    if (i < segs) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  }
  const geo = ctx.track(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = ctx.track(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(opts.shallow) },
      uDeep: { value: new THREE.Color(opts.deep) },
      uGlint: { value: new THREE.Color(opts.glint) },
      // 2026-12-31 경계선 스무스 — 운하 도개교(성문 언덕길 전용) 접선 거품 영역. 노을 가도는 먼 좌표로 비활성
      uDbg: { value: field === 'gate_hill_road'
        ? new THREE.Vector4(170.2 - 4.6, riverCenterZ(field, 170.2), 1.2, riverWidth(field, 170.2) * 0.8 * 0.5 - 0.1)
        : new THREE.Vector4(9999, 9999, 0, 0) }
    },
    vertexShader: GLSL_WATER_VERT, fragmentShader: GLSL_WATER_FRAG
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'River:' + field; mesh.renderOrder = 1;
  group.add(mesh);
  ctx.waterMats.push(mat);
  return mesh;
}

/* ═══════════════════════════════════════════════════════════════════════════
   7. 소품 — 문 · 등불 · 순례 표식 · 마차 잔해 · 전령 흔적 · 화로/깃발 · 아덴 성문/스카이라인
   ═══════════════════════════════════════════════════════════════════════════ */
function buildRoadGate(ctx, field, group, x, label) {
  const M = ctx.M, zc = pathZ(field, x);
  const gy = getTerrainHeight(field, x, zc);
  const g = new THREE.Group(); g.name = 'RoadGate:' + field + ':' + Math.round(x);
  g.position.set(x, gy, zc);
  for (const s of [-1, 1]) {
    const pil = makeBox(0.86, 3.9, 0.86, M.stone, 0, 1.95, 2.3 * s, 0, g);
    makeBox(1.1, 0.34, 1.1, M.stoneDark, 0, 3.98, 2.3 * s, 0, g);
    makeBox(1.0, 0.3, 1.0, M.stoneDark, 0, 0.16, 2.3 * s, 0, g);
    makeCone(0.58, 0.9, 4, M.stoneDark, 0, 4.6, 2.3 * s, g);
    void pil;
  }
  makeBox(0.5, 0.56, 5.5, M.woodDark, 0, 4.28, 0, 0, g);
  makeBox(0.62, 0.22, 5.9, M.wood, 0, 4.62, 0, 0, g);
  /* 작은 왕실/순례 표지 판 */
  makeBox(0.14, 0.62, 1.5, M.woodLight, -0.34, 3.25, 0, 0, g);
  makeBox(0.16, 0.1, 1.0, M.gold, -0.36, 3.28, 0, 0, g);
  /* 횃불 2 */
  for (const s of [-1, 1]) {
    ctx.addFlame(g, x - 0.35, gy + 3.0, zc + 2.3 * s, 0.55);
    const L = new THREE.PointLight(0xffb765, 6.0, 11, 2.0);
    L.position.set(-0.45, 3.1, 2.3 * s); g.add(L);
    ctx.lights.push({ light: L, base: 6.0, speed: 5.3 + ctx.lights.length, phase: ctx.lights.length * 1.1, flicker: 0.16 });
  }
  void label;
  group.add(g);
  return g;
}

function buildLanternPost(ctx, field, group, x, z, opts = {}) {
  const M = ctx.M, gy = getTerrainHeight(field, x, z);
  const g = new THREE.Group(); g.name = 'LanternPost';
  g.position.set(x, gy, z);
  const h = opts.h || 3.0;
  makeCyl(0.09, 0.13, h, 6, M.iron, 0, h / 2, 0, g);
  makeBox(0.7, 0.08, 0.08, M.iron, 0.24, h - 0.08, 0, 0, g);
  const hook = makeBox(0.06, 0.34, 0.06, M.iron, 0.52, h - 0.26, 0, 0, g); void hook;
  const lx = 0.52, ly = h - 0.62;
  makeBox(0.24, 0.3, 0.24, M.iron, lx, ly, 0, 0, g);
  makeBox(0.18, 0.2, 0.18, M.windowWarm, lx, ly, 0, 0, g);
  makeCone(0.22, 0.2, 4, M.iron, lx, ly + 0.26, 0, g);
  ctx.addGlowSprite(g, x + lx, gy + ly, z + 0.0, 1.5, 0xffc27a, 0.66);
  const L = new THREE.PointLight(0xffb765, 5.6, 12, 2.0);
  L.position.set(lx, ly, 0); g.add(L);
  ctx.lights.push({ light: L, base: 5.6, speed: 4.7 + ctx.lights.length * 0.7, phase: ctx.lights.length * 1.3, flicker: 0.14 });
  group.add(g);
  return g;
}

function buildWaypointPad(ctx, field, group) {
  const WP = WAYPOINTS_RESERVED[field]; const M = ctx.M;
  const gy = getTerrainHeight(field, WP.x, WP.z);
  const g = new THREE.Group(); g.name = 'WaypointReservedPad:' + field;
  g.position.set(WP.x, gy + 0.03, WP.z);
  /* 고대 순례 표식 — 원형 석판 + 잠든 푸른 룬 링 + 작은 등불 기둥 */
  const disc = makeCyl(WP.r, WP.r + 0.12, 0.16, 20, M.stoneDark, 0, 0.08, 0, g);
  disc.receiveShadow = true;
  const ringMat = ctx.track(new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(WP.r * 0.55, WP.r * 0.72, 36), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.175; g.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(WP.r * 0.26, WP.r * 0.33, 24), ringMat.clone());
  ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.178; g.add(ring2);
  ctx.track(ring2.material);
  makeCyl(0.3, 0.42, 0.9, 8, M.stone, WP.r + 0.95, 0.45, 0, g);
  makeBox(0.16, 0.28, 0.16, M.windowWarm, WP.r + 0.95, 1.04, 0, 0, g);
  ctx.addGlowSprite(g, WP.x + WP.r + 0.95, gy + 1.12, WP.z, 1.3, 0x9fd4ff, 0.5);
  ctx.waypointRings.push({ mesh: ring, mat: ringMat, base: 0.42, phase: 0 });
  ctx.track({ dispose() { try { ring2.material.dispose(); } catch (e) {} } });
  group.add(g);
  return g;
}

/* ① 노을 가도 — 부서진 교역 마차 (절차: 기울어진 짐대·빠진 바퀴·쏟아진 상자·찢긴 천막) */
function buildBrokenWagon(ctx, field, group) {
  const M = ctx.M, x = 58.0, z = pathZ(field, 58) + 4.4;
  const gy = getTerrainHeight(field, x, z);
  const g = new THREE.Group(); g.name = 'BrokenTradeWagon';
  g.position.set(x, gy, z); g.rotation.y = -0.44; g.rotation.z = 0.16;
  /* 짐대 */
  makeBox(2.5, 0.16, 1.26, M.wood, 0, 0.82, 0, 0, g);
  makeBox(2.5, 0.5, 0.1, M.woodDark, 0, 1.12, 0.58, 0, g);
  makeBox(2.5, 0.5, 0.1, M.wood, 0, 1.12, -0.58, 0, g);
  /* 바퀴 — 뒤 바퀴 1개 온전 · 앞바퀴 1개 부러져 옆에 */
  const wheel = (wx, wy, wz, tilt) => {
    const w = new THREE.Group(); w.position.set(wx, wy, wz);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.07, 8, 18), M.woodDark); rim.rotation.y = Math.PI / 2; w.add(rim);
    for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.04, 0.07), M.wood); sp.rotation.x = (i / 6) * Math.PI; w.add(sp); }
    const hub = makeCyl(0.12, 0.12, 0.2, 8, M.iron, 0, 0, 0, w); hub.rotation.z = Math.PI / 2;
    w.rotation.z = tilt || 0; g.add(w); return w;
  };
  wheel(-0.72, 0.56, 0.76, 0.06); wheel(-0.72, 0.56, -0.76, 0);
  const broken = wheel(1.55, 0.28, 1.62, 1.28); broken.rotation.x = 0.5;
  /* 부러진 축 */
  const axle = makeCyl(0.06, 0.06, 1.0, 6, M.iron, 0.86, 0.52, 0.5, g); axle.rotation.x = 0.7;
  /* 쏟아진 궤짝·자루 */
  makeBox(0.66, 0.6, 0.66, M.woodLight, 1.25, 0.32, -0.7, 0.5, g);
  makeBox(0.5, 0.46, 0.5, M.woodLight, 1.85, 0.24, -0.28, -0.9, g);
  makeBox(0.62, 0.36, 0.44, M.clothCream, 2.1, 0.2, -1.15, 0.3, g);
  /* 찢긴 천막 캔버스 — 짐대에 걸쳐 늘어진 자루천 */
  makeBox(1.5, 0.05, 1.0, M.clothCream, -0.38, 1.38, 0.02, 0.12, g).rotation.z = 0.2;
  makeBox(1.1, 0.05, 0.8, M.clothRed, 0.82, 1.02, 0.26, -0.3, g).rotation.z = -0.34;
  group.add(g);

  /* 꺾인 바퀴 옆 전복된 교역 짐수레 GLB (b25-wooden-cargo-cart) — 기울여 부서진 느낌 */
  ctx.glbs.cart.push({ x: 59.4, z: z + 1.2, yaw: -0.2, tilt: 0.1 });
  void field;
  return g;
}

/* ① 노을 가도 — 전령의 찢긴 천 · 랜턴 흔적 · 떨어진 전갈 가방 */
function buildHeraldTraces(ctx, field, group) {
  const M = ctx.M, x = 88.0, z = pathZ(field, 88) - 4.2;
  const gy = getTerrainHeight(field, x, z);
  const g = new THREE.Group(); g.name = 'HeraldTraces';
  g.position.set(x, gy, z);
  /* 부러진 깃대 + 찢긴 전령 천 */
  const pole = makeCyl(0.055, 0.085, 2.3, 6, M.wood, 0, 1.15, 0, g); pole.rotation.z = 0.34;
  const clothGeo = ctx.track(new THREE.PlaneGeometry(1.15, 1.55, 6, 4));
  clothGeo.translate(0.6, 0.0, 0);
  const cloth = new THREE.Mesh(clothGeo, M.clothRed);
  cloth.position.set(0.42, 1.62, 0); cloth.rotation.z = -0.16; cloth.rotation.y = 0.3;
  cloth.castShadow = true; g.add(cloth);
  ctx.cloths.push({ mesh: cloth, base: Float32Array.from(clothGeo.attributes.position.array), w: 1.15, amp: 0.16, speed: 2.6, phase: 0.7 });
  /* 떨어진 전령 랜턴 — 이끼 낀 바닥에 굴러 누워 은은한 불씨 */
  const lg = new THREE.Group(); lg.position.set(-1.1, 0.2, 0.75); lg.rotation.z = 1.15;
  makeBox(0.26, 0.34, 0.26, M.iron, 0, 0, 0, 0, lg);
  makeBox(0.19, 0.22, 0.19, M.windowWarm, 0, 0, 0, 0, lg);
  makeCone(0.24, 0.2, 4, M.iron, 0, 0.28, 0, lg);
  g.add(lg);
  ctx.addGlowSprite(g, x - 1.1, gy + 0.42, z + 0.75, 1.7, 0xffb765, 0.62);
  const L = new THREE.PointLight(0xffb765, 4.4, 9, 2.0); L.position.set(-1.1, 0.5, 0.75); g.add(L);
  ctx.lights.push({ light: L, base: 4.4, speed: 5.9, phase: 1.7, flicker: 0.2 });
  /* 떨어진 가방 + 봉인 편지 */
  makeBox(0.52, 0.26, 0.34, M.woodDark, 0.9, 0.14, 0.9, 0.6, g);
  makeBox(0.3, 0.04, 0.22, M.clothCream, 1.35, 0.06, 1.2, 0.3, g);
  makeBox(0.12, 0.03, 0.1, M.gold, 1.35, 0.08, 1.2, 0.3, g);
  /* 이정표 돌 */
  makeCyl(0.26, 0.32, 1.1, 6, M.stone, 1.85, 0.55, -1.3, g);
  makeBox(0.46, 0.07, 0.1, M.gold, 1.85, 0.82, -1.28, 0.5, g);
  group.add(g);
  return g;
}

function buildMilestones(ctx, field, group) {
  const M = ctx.M;
  const xs = field === 'sunset_road' ? [20, 70, 112, 158] : [24, 76, 122, 156];
  xs.forEach((x, i) => {
    const z = pathZ(field, x) + (i % 2 === 0 ? -3.1 : 3.1);
    const gy = getTerrainHeight(field, x, z);
    const g = new THREE.Group(); g.name = 'Milestone';
    g.position.set(x, gy, z); g.rotation.y = (i % 2 === 0 ? 0.3 : -0.35);
    makeCyl(0.24, 0.3, 1.15, 6, M.stone, 0, 0.56, 0, g);
    makeCone(0.26, 0.26, 4, M.stoneDark, 0, 1.24, 0, g);
    makeBox(0.34, 0.06, 0.09, M.gold, 0, 0.86, 0.24, 0, g);
    group.add(g);
  });
}

/* ② 성문 언덕길 — 대형 화로대 (b24 brazier GLB + 절차 불꽃·조명) */
function buildBrazier(ctx, field, group, x, z, idx) {
  const M = ctx.M, gy = getTerrainHeight(field, x, z);
  const g = new THREE.Group(); g.name = 'Brazier' + idx;
  g.position.set(x, gy, z);
  /* 절차 폴백 화로대 (GLB 로드 전/실패 시) */
  const proc = new THREE.Group(); proc.name = 'brazierProc';
  makeCyl(0.16, 0.24, 1.5, 8, M.iron, 0, 0.75, 0, proc);
  makeCyl(0.72, 0.44, 0.44, 10, M.iron, 0, 1.72, 0, proc);
  makeCyl(0.66, 0.66, 0.08, 10, M.stoneDark, 0, 1.94, 0, proc);
  g.add(proc); ctx.glbs.brazier.push({ parent: g, proc, x, z, yaw: idx * 1.3, scale: 1.0 });
  /* 불기둥 · 불티 · 주황 조명 */
  const fy = 2.05;
  const flameMat = ctx.track(new THREE.MeshBasicMaterial({ color: 0xffa53c, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false }));
  const fl1 = new THREE.Mesh(ctx.billboardGeo, flameMat); fl1.position.set(0, fy + 0.36, 0); fl1.scale.set(0.72, 1.15, 1); g.add(fl1);
  const fl2 = new THREE.Mesh(ctx.billboardGeo, flameMat.clone()); fl2.position.set(0.12, fy + 0.28, 0.06); fl2.scale.set(0.42, 0.8, 1); g.add(fl2);
  ctx.track(fl2.material);
  ctx.flames.push({ mesh: fl1, mat: flameMat, base: 1.15, phase: idx * 1.7, speed: 7.4 });
  ctx.flames.push({ mesh: fl2, mat: fl2.material, base: 0.8, phase: idx * 2.3 + 0.6, speed: 9.1 });
  ctx.addGlowSprite(g, x, gy + fy + 0.42, z, 4.6, 0xffa040, 0.72, true);
  const L = new THREE.PointLight(0xff9540, 13.0, 22, 1.9); L.position.set(0, fy + 0.5, 0); g.add(L);
  ctx.lights.push({ light: L, base: 13.0, speed: 5.4 + idx, phase: idx * 1.9, flicker: 0.2 });
  group.add(g);
  return g;
}

function buildRoyalBanner(ctx, field, group, x, z, idx) {
  const M = ctx.M, gy = getTerrainHeight(field, x, z);
  const g = new THREE.Group(); g.name = 'RoyalBanner' + idx;
  g.position.set(x, gy, z); g.rotation.y = (idx % 2 === 0 ? 0.25 : -0.25);
  /* 절차 폴백 깃대 */
  const proc = new THREE.Group(); proc.name = 'bannerProc';
  makeCyl(0.06, 0.09, 3.5, 6, M.woodDark, 0, 1.75, 0, proc);
  makeBox(0.9, 0.06, 0.06, M.woodDark, 0.42, 3.42, 0, 0, proc);
  makeCyl(0.13, 0.16, 0.24, 8, M.gold, 0, 3.62, 0, proc);
  g.add(proc); ctx.glbs.banner.push({ parent: g, proc, x, z, yaw: idx * 0.9, scale: 1.0 });
  /* 남색·금빛 왕실 깃발 (b24 왕실 깃발 표식과 같은 색) — 바람에 물결 */
  const flagGeo = ctx.track(new THREE.PlaneGeometry(1.5, 2.0, 7, 5));
  flagGeo.translate(0.75, 0, 0);
  const flagMat = M.clothNavy;
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0.06, 2.5, 0); flag.castShadow = true; g.add(flag);
  /* 금빛 세로 띠 */
  const stripeGeo = ctx.track(new THREE.PlaneGeometry(0.24, 2.0, 1, 5));
  stripeGeo.translate(0.75, 0, 0);
  const stripe = new THREE.Mesh(stripeGeo, M.clothGold);
  stripe.position.set(0.07, 2.5, 0.012); g.add(stripe);
  ctx.cloths.push({ mesh: flag, base: Float32Array.from(flagGeo.attributes.position.array), w: 1.5, amp: 0.26, speed: 2.2, phase: idx * 1.3 });
  ctx.cloths.push({ mesh: stripe, base: Float32Array.from(stripeGeo.attributes.position.array), w: 1.5, amp: 0.26, speed: 2.2, phase: idx * 1.3 });
  group.add(g);
  return g;
}

function buildScenicGuard(ctx, field, group, x, z, yaw, idx) {
  const gy = getTerrainHeight(field, x, z);
  const g = new THREE.Group(); g.name = 'ScenicGuard' + idx;
  g.position.set(x, gy, z); g.rotation.y = yaw;
  const proc = new THREE.Group(); proc.name = 'guardProc';
  makeCyl(0.24, 0.3, 1.1, 8, ctx.M.iron, 0, 0.55, 0, proc);
  makeBox(0.5, 0.7, 0.32, ctx.M.clothNavy, 0, 1.25, 0, 0, proc);
  makeCyl(0.17, 0.19, 0.3, 8, ctx.M.steel, 0, 1.76, 0, proc);
  g.add(proc); ctx.glbs.guard.push({ parent: g, proc, x, z, yaw, scale: 1.0 });
  group.add(g);
  return g;
}

/* ② 성문 언덕길 — 아덴 외성 성문 (쌍탑 · 아치 · 쇠창살 · 왕실 깃발) + 원경 내성·대성당 스카이라인 */
function buildArdenGateAndSkyline(ctx, field, group) {
  const M = ctx.M;
  const GX = 166.6, GZ = 1.2;
  const baseY = rawGate(GX, GZ) - 0.2;
  const g = new THREE.Group(); g.name = 'ArdenOuterGate';
  g.position.set(GX, baseY, GZ);
  /* 성문 본체 — 아치 통로가 뚫린 벽 + 좌우 탑 */
  const wallH = 11.5, wallW = 4.2;
  makeBox(wallW, wallH, 9.2, M.stone, 0, wallH / 2, 0, 0, g);
  /* 아치 개구부(어두운 통로) + 쇠창살 */
  makeBox(1.2, 6.4, 4.4, new THREE.MeshBasicMaterial({ color: 0x120e0c }), -2.02, 3.2, 0, 0, g);
  for (let i = -2; i <= 2; i++) makeCyl(0.085, 0.085, 6.2, 6, M.iron, -2.3, 3.2, i * 0.78, g);
  for (let r = 0; r < 4; r++) makeBox(0.14, 0.14, 4.2, M.iron, -2.3, 1.4 + r * 1.5, 0, 0, g);
  /* 아치 머리 */
  const arch = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.42, 8, 16, Math.PI), M.stoneDark);
  arch.rotation.y = Math.PI / 2; arch.position.set(-2.05, 6.4, 0); g.add(arch);
  /* 좌우 탑 */
  for (const s of [-1, 1]) {
    const tz = 4.4 * s;
    makeCyl(2.3, 2.6, 15.5, 12, M.stone, -0.6, 7.75, tz, g);
    makeCyl(2.7, 2.7, 0.7, 12, M.stoneDark, -0.6, 15.5, tz, g);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      makeBox(0.62, 0.8, 0.62, M.stoneDark, -0.6 + Math.cos(a) * 2.45, 16.2, tz + Math.sin(a) * 2.45, -a, g);
    }
    makeCone(2.6, 4.6, 12, M.roof, -0.6, 18.8, tz, g);
    makeCyl(0.07, 0.07, 1.5, 5, M.gold, -0.6, 21.6, tz, g);
    /* 왕실 남색·금빛 배너 (탑 정면) */
    makeBox(0.1, 3.0, 1.05, M.clothNavy, -2.9, 10.4, tz, 0, g);
    makeBox(0.11, 0.36, 1.05, M.clothGold, -2.92, 11.7, tz, 0, g);
    makeBox(0.11, 0.2, 1.05, M.clothGold, -2.92, 9.3, tz, 0, g);
    /* 창문 불빛 */
    makeBox(0.08, 0.7, 0.34, M.window, -2.92, 8.2, tz, 0, g);
    makeBox(0.08, 0.5, 0.28, M.window, -2.92, 12.6, tz, 0, g);
  }
  /* 성벽 — 좌우로 길게 뻗어 외성 도시를 감싼다 (지형 높이 변화 따라 계단식) */
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const wz = s * (7.6 + k * 6.2);
      const wx = 0.8 + k * 0.5;
      const segH = 8.8 + (k % 2) * 0.4;
      makeBox(2.4, segH, 6.2, M.stone, wx, segH / 2, wz, 0, g);
      for (let m = 0; m < 4; m++) makeBox(2.5, 0.85, 0.86, M.stoneDark, wx, segH + 0.42, wz - 2.1 + m * 1.4, 0, g);
    }
  }
  /* 성문 앞 화로 2 + 경비 석궁병 2 */
  for (const s of [-1, 1]) {
    ctx.addGlowSprite(g, GX - 3.9, baseY + 2.2, GZ + 3.4 * s, 4.2, 0xffa040, 0.7, true);
    const L = new THREE.PointLight(0xff9540, 10.0, 20, 1.9); L.position.set(-3.9, 2.4, 3.4 * s); g.add(L);
    ctx.lights.push({ light: L, base: 10.0, speed: 5.1 + s, phase: 2.2 + s, flicker: 0.2 });
  }
  group.add(g);
  ctx.features.gate = { x: GX, z: GZ, arch: { x: GX - 2.3, z: GZ, halfW: 2.1, h: 6.2 }, towers: 2, locked: true, to: 'arden_outer' };

  /* ── 원경: 아덴 외성 대도시 지붕들 + 내성(성채) + 대성당 실루엣 (x 190 ~ 300, 동쪽) ── */
  const sky = new THREE.Group(); sky.name = 'ArdenSkyline';
  const rng = mulberry32(0x0a2de4);
  const winPos = [];
  /* 외성 시가지 — 성벽 안쪽 낮은 지붕·집·연기 굴뚝 (x 176 ~ 238) */
  for (let i = 0; i < 46; i++) {
    const bx = 176 + rng() * 62;
    const bz = (rng() * 2 - 1) * 52;
    const bh = 5.0 + rng() * 5.5;
    const bw = 4.0 + rng() * 4.2, bd = 4.0 + rng() * 4.2;
    const gy2 = 1.2 + smoothstep01((bx - 170) / 60) * 4.5;
    makeBox(bw, bh, bd, i % 3 === 0 ? M.plaster : M.stoneDark, bx, gy2 + bh / 2, bz, rng() * 0.8, sky);
    /* 박공 지붕 */
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(bw, bd) * 0.74, 2.6 + rng() * 1.6, 4), i % 4 === 0 ? M.roof : M.roofBrown);
    roof.rotation.y = Math.PI / 4; roof.position.set(bx, gy2 + bh + 1.2, bz); sky.add(roof);
    if (rng() < 0.7) winPos.push([bx - bw / 2 - 0.05, gy2 + bh * 0.55, bz, 0.42, 0.6]);
    if (rng() < 0.5) winPos.push([bx - bw / 2 - 0.05, gy2 + bh * 0.3, bz + 1.2, 0.38, 0.55]);
  }
  /* 내성 언덕 위 성채 (x 252 ~ 282, y 0 ~ 26) */
  const keepBaseY = 9.5;
  const KX = 262;
  makeBox(56, 9.5, 74, M.darkSilhouette, 236, keepBaseY / 2, 0, 0, sky);   // 언덕 성벽 기단
  for (let k = -4; k <= 4; k++) makeBox(2.0, 1.4, 6.4, M.darkSilhouette, 208, keepBaseY + 0.7, k * 8.2, 0, sky);
  /* 내성 성벽 (앞라인) */
  makeBox(3.0, 12.5, 66, M.stoneCool, 216, keepBaseY + 6.25, 0, 0, sky);
  for (let k = -5; k <= 5; k++) makeBox(3.2, 1.5, 3.2, M.stoneCool, 214.6, keepBaseY + 13.2, k * 6.2, 0, sky);
  /* 성채 본체 · 네 모서리 탑 · 중앙 첨탑 */
  makeBox(22, 23, 44, M.darkSilhouette, KX, keepBaseY + 11.5, 0, 0, sky);
  makeBox(24, 2.0, 46, M.stoneCool, KX, keepBaseY + 23.4, 0, 0, sky);
  const towers = [[KX - 13, -22], [KX - 13, 22], [KX + 11, -22], [KX + 11, 22]];
  towers.forEach((t, i) => {
    makeCyl(3.4, 3.8, 31 + (i % 2) * 3, 10, M.darkSilhouette, t[0], keepBaseY + (31 + (i % 2) * 3) / 2, t[1], sky);
    makeCyl(3.9, 3.9, 1.1, 10, M.stoneCool, t[0], keepBaseY + 32 + (i % 2) * 3, t[1], sky);
    makeCone(3.9, 8.5, 10, M.roof, t[0], keepBaseY + 36.6 + (i % 2) * 3, t[1], sky);
    makeCyl(0.12, 0.12, 3.2, 5, M.gold, t[0], keepBaseY + 42.4 + (i % 2) * 3, t[1], sky);
    for (let wy2 = 0; wy2 < 3; wy2++) winPos.push([t[0] - 3.5, keepBaseY + 14 + wy2 * 6.4, t[1], 0.5, 0.95]);
  });
  /* 중앙 대탑 — 금빛 첨탑 */
  makeCyl(5.2, 6.0, 36, 12, M.darkSilhouette, KX, keepBaseY + 18, 0, sky);
  makeCyl(6.2, 6.2, 1.3, 12, M.stoneCool, KX, keepBaseY + 36.6, 0, sky);
  makeCone(6.0, 14.5, 12, M.roof, KX, keepBaseY + 44.4, 0, sky);
  makeCyl(0.2, 0.2, 4.6, 6, M.gold, KX, keepBaseY + 53.4, 0, sky);
  makeBox(2.4, 1.4, 0.2, M.gold, KX, keepBaseY + 52.6, 0, 0, sky);
  for (let wy2 = 0; wy2 < 4; wy2++) winPos.push([KX - 5.1, keepBaseY + 18 + wy2 * 5.6, 0, 0.62, 1.15]);
  /* 대성당 — 긴 신랑 + 쌍첨탑 + 장미창 (남쪽 x 258, z 34) */
  const CX = 258, CZ = 36;
  makeBox(15, 17, 34, M.stoneCool, CX, keepBaseY + 8.5, CZ, 0, sky);
  const naveRoof = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.4, 34, 3, 1, false), M.roof);
  naveRoof.rotation.x = Math.PI / 2; naveRoof.rotation.z = Math.PI / 6; naveRoof.position.set(CX, keepBaseY + 18.6, CZ); sky.add(naveRoof);
  for (const s of [-1, 1]) {
    const tz = CZ + 15.6 * s;
    makeBox(5.4, 26, 5.4, M.stoneCool, CX - 1.6, keepBaseY + 13, tz, 0, sky);
    makeCone(4.2, 17, 8, M.roof, CX - 1.6, keepBaseY + 34.5, tz, sky);
    makeCyl(0.14, 0.14, 3.4, 5, M.gold, CX - 1.6, keepBaseY + 44.4, tz, sky);
  }
  /* 장미창 (금빛 원형 발광) */
  const rose = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20), M.window);
  rose.rotation.y = -Math.PI / 2; rose.position.set(CX - 7.62, keepBaseY + 14.5, CZ + 8.2); sky.add(rose);
  /* 대성당 아치 창 불빛 */
  for (let k = 0; k < 5; k++) winPos.push([CX - 7.62, keepBaseY + 10.5, CZ - 9 + k * 4.4, 0.5, 1.6]);
  /* 내성 창문 불빛 — InstancedMesh (한 번의 드로우콜) */
  const wgeo = ctx.track(new THREE.PlaneGeometry(1, 1));
  const wmat = ctx.track(new THREE.MeshBasicMaterial({ color: 0xffc46b, fog: true }));
  const wins = new THREE.InstancedMesh(wgeo, wmat, winPos.length);
  const dummy = new THREE.Object3D();
  winPos.forEach((p, i) => {
    dummy.position.set(p[0], p[1], p[2]);
    dummy.rotation.set(0, -Math.PI / 2, 0);
    dummy.scale.set(p[3], p[4], 1);
    dummy.updateMatrix(); wins.setMatrixAt(i, dummy.matrix);
  });
  wins.instanceMatrix.needsUpdate = true; wins.name = 'ArdenSkylineWindows';
  sky.add(wins);
  /* 내성 위로 펄럭이는 왕실 남색·금빛 대형 깃발 2 */
  for (const zf of [-11, 11]) {
    const fg = ctx.track(new THREE.PlaneGeometry(7.0, 4.0, 8, 4)); fg.translate(3.5, 0, 0);
    const fm = new THREE.Mesh(fg, M.clothNavy); fm.position.set(KX - 14.5, keepBaseY + 30, zf); fm.rotation.y = 0.0; sky.add(fm);
    const stg = ctx.track(new THREE.PlaneGeometry(1.0, 4.0, 1, 4)); stg.translate(3.5, 0, 0);
    const sm = new THREE.Mesh(stg, M.clothGold); sm.position.set(KX - 14.56, keepBaseY + 30, zf); sky.add(sm);
    ctx.cloths.push({ mesh: fm, base: Float32Array.from(fg.attributes.position.array), w: 7.0, amp: 0.7, speed: 1.4, phase: zf, big: true });
    ctx.cloths.push({ mesh: sm, base: Float32Array.from(stg.attributes.position.array), w: 7.0, amp: 0.7, speed: 1.4, phase: zf, big: true });
  }
  group.add(sky);
  ctx.features.skyline = { group: 'ArdenSkyline', towers: 4 + 1 + 2, spires: 1 + 2, houses: 46, windows: winPos.length, windowInstanced: true, keepX: KX, cathedralX: CX };
}

/* 물길 → 운하 합류 지점 (성벽 밑 아치 + 녹슨 쇠창살 — 바깥 운하 진입 차단) */
function buildCanalMouth(ctx, field, group) {
  const M = ctx.M;
  const x = 170.2, z = riverCenterZ(field, x), w = riverWidth(field, x);
  const gy = waterSurfaceY(field, x) - 0.4;
  const g = new THREE.Group(); g.name = 'ArdenCanalMouth';
  g.position.set(x, gy, z);
  /* 성벽 밑 물길 아치 */
  makeBox(2.6, 7.0, w + 5.0, M.stoneDark, 0, 3.5, 0, 0, g);
  makeBox(1.2, 4.4, w * 0.66, new THREE.MeshBasicMaterial({ color: 0x0c1116 }), -1.35, 2.2, 0, 0, g);
  /* 쇠창살 9봉 (녹슨 흑갈색) */
  for (let i = -4; i <= 4; i++) makeCyl(0.09, 0.09, 4.3, 6, M.iron, -1.55, 2.15, i * (w * 0.66 / 9), g);
  for (let r = 0; r < 3; r++) makeBox(0.16, 0.16, w * 0.66, M.iron, -1.55, 1.1 + r * 1.35, 0, 0, g);
  /* 아치 테두리 */
  const arch = new THREE.Mesh(new THREE.TorusGeometry(w * 0.33, 0.4, 8, 16, Math.PI), M.stoneCool);
  arch.rotation.y = Math.PI / 2; arch.position.set(-1.3, 4.4, 0); g.add(arch);
  /* 도개교(내려진 목교) — 운하 입구 앞을 가로지르는 판자 다리 + 쇠사슬 2줄 (원경 스카이라인 디테일) */
  const deckY = 1.5, deckLen = w * 0.8, deckW = 2.4, deckX = -4.6;
  makeBox(deckW, 0.18, deckLen, M.woodDark, deckX, deckY, 0, 0, g);
  for (let p = 0; p < 9; p++) makeBox(deckW + 0.12, 0.08, 0.42, M.wood, deckX, deckY + 0.13, -deckLen / 2 + 0.55 + p * ((deckLen - 1.1) / 8), 0, g);
  for (const s of [-1, 1]) {
    makeBox(0.2, 0.5, 0.2, M.woodDark, deckX - deckW / 2 + 0.12, deckY + 0.32, s * (deckLen / 2 - 0.4), 0, g);
    makeBox(0.2, 0.5, 0.2, M.woodDark, deckX + deckW / 2 - 0.12, deckY + 0.32, s * (deckLen / 2 - 0.4), 0, g);
    const ch = makeCyl(0.045, 0.045, 3.4, 5, M.iron, deckX - 1.6, deckY + 1.7, s * (deckLen / 2 - 0.4), g);
    ch.rotation.z = 0.72;
  }
  group.add(g);
  /* b25 waterway-grate GLB 도 성벽 아치 앞에 배치 */
  ctx.glbs.grate.push({ x: x - 1.62, z, y: waterSurfaceY(field, x) - 0.1, yaw: -Math.PI / 2, scale: 1.45 });
  ctx.features.canalMouth = { x, z, w, grate: true, barred: true, drawbridge: true };
  return g;
}

/* ═══════════════════════════════════════════════════════════════════════════
   8. 자연 — 다크엔진 수목 라이브러리 + scatterLandscape 산포 + 절단면 바위 풀
   ═══════════════════════════════════════════════════════════════════════════ */
function forestExclusionSunset(x, z) {
  if (distToRiver('sunset_road', x, z) < 5.8) return true;
  if (Math.abs(z - pathZSunset(x)) < 5.0) return true;
  if (Math.hypot(x - 58, z - (pathZSunset(58) + 4.4)) < 5.2) return true;      // 마차 잔해
  if (Math.hypot(x - 88, z - (pathZSunset(88) - 4.2)) < 4.4) return true;      // 전령 흔적
  if (Math.hypot(x - SUNSET_PAD.x, z - SUNSET_PAD.z) < 5.2) return true;       // 순례 표식
  if (Math.hypot(x - 56, z - (pathZSunset(56) - 8.4)) < 4.6) return true;      // 비밀상자 바위
  if (Math.hypot(x - 30, z - (pathZSunset(30) + 6.4)) < 3.0) return true;
  if (Math.hypot(x - 48, z - (pathZSunset(48) - 6.8)) < 3.0) return true;
  if (Math.hypot(x - 78, z - (pathZSunset(78) + 6.0)) < 3.0) return true;
  if (Math.hypot(x - 96, z - (pathZSunset(96) - 6.4)) < 3.0) return true;
  if (Math.hypot(x - 118, z - (pathZSunset(118) - 5.6)) < 3.0) return true;
  if (Math.hypot(x - 136, z - (pathZSunset(136) + 5.8)) < 3.0) return true;
  if (Math.hypot(x - 156, z - (pathZSunset(156) - 5.4)) < 3.0) return true;
  return false;
}
function forestExclusionGate(x, z) {
  if (distToRiver('gate_hill_road', x, z) < 6.6) return true;
  if (Math.abs(z - pathZGateHill(x)) < 5.2) return true;
  if (Math.hypot(x - 44, z - (pathZGateHill(44) - 3.4)) < 4.4) return true;
  if (Math.hypot(x - 92, z - (pathZGateHill(92) - 3.6)) < 4.4) return true;
  if (Math.hypot(x - 134, z - (pathZGateHill(134) - 3.5)) < 4.4) return true;
  if (Math.hypot(x - 56, z - (pathZGateHill(56) + 3.2)) < 3.0) return true;
  if (Math.hypot(x - 104, z - (pathZGateHill(104) + 3.4)) < 3.0) return true;
  if (Math.hypot(x - 146, z - (pathZGateHill(146) + 3.2)) < 3.0) return true;
  if (Math.hypot(x - GATE_PAD.x, z - GATE_PAD.z) < 5.4) return true;
  if (Math.hypot(x - 112, z - (pathZGateHill(112) - 6.6)) < 4.6) return true;
  if (x > 152) return true;   // 성문 앞 소광장 · 원경 시야 확보
  if (Math.hypot(x - 46, z - (pathZGateHill(46) - 5.6)) < 3.0) return true;
  if (Math.hypot(x - 62, z - (pathZGateHill(62) + 5.2)) < 3.0) return true;
  if (Math.hypot(x - 84, z - (pathZGateHill(84) - 5.0)) < 3.0) return true;
  if (Math.hypot(x - 106, z - (pathZGateHill(106) + 5.4)) < 3.0) return true;
  if (Math.hypot(x - 124, z - (pathZGateHill(124) - 5.8)) < 3.0) return true;
  if (Math.hypot(x - 142, z - (pathZGateHill(142) - 4.6)) < 3.0) return true;
  return false;
}

function buildNature(ctx, field, group) {
  const lib = ctx.nature.library, pool = ctx.nature.rockPool;
  const isGate = field === 'gate_hill_road';
  const pathPts = [];
  for (let x = 2; x <= 172; x += 6) pathPts.push([x, pathZ(field, x)]);
  const streamPts = isGate ? GATE_RIVER.map((p) => [p[0], p[1]]) : SUNSET_STREAM.map((p) => [p[0], p[1]]);
  const sc = Nature.scatterLandscape({
    seed: isGate ? 0x6a7e41d : 0x5e7c0d1,
    bounds: { minX: 4, maxX: isGate ? 164 : 184, minZ: -42, maxZ: isGate ? 30 : 34 },
    heightAt: (x, z) => getTerrainHeight(field, x, z),
    library: lib, rockPool: pool, rockPoolSize: pool.count,
    path: pathPts, pathClear: isGate ? 4.8 : 4.4,
    stream: { pts: streamPts, width: isGate ? 11.0 : 7.5, clear: 2.2 },
    exclusions: [(x, z) => (isGate ? forestExclusionGate(x, z) : forestExclusionSunset(x, z))],
    clearings: isGate
      ? [{ x: 160, z: 1.2, r: 13 }, { x: GATE_PAD.x, z: GATE_PAD.z, r: 6.0 }, { x: 120, z: -6, r: 6 }]
      : [{ x: SUNSET_PAD.x, z: SUNSET_PAD.z, r: 5.5 }, { x: 58, z: pathZSunset(58) + 3, r: 6.5 }, { x: 88, z: pathZSunset(88) - 3, r: 5.5 }],
    shadowCenter: [80, 0], shadowDistance: 95,
    treeCount: isGate ? 88 : 104, rockCount: isGate ? 34 : 30,
    deepDeadChance: 0.1, understory: true
  });
  sc.group.name = 'RoadNature:' + field;
  ctx.track(sc);
  group.add(sc.group);
  ctx.scatterByField[field] = sc;
  ctx.features.nature = Object.assign({}, ctx.nature.stats || {}, sc.stats ? { trees: sc.stats.trees.total, bySpecies: Object.assign({}, sc.stats.trees.bySpecies), exclusionViolations: sc.stats.exclusionViolations } : {});
  return sc;
}

function buildGrassTufts(ctx, field, group) {
  if (!ctx.grassTex) return 0;
  const rng = mulberry32(field === 'gate_hill_road' ? 0x9a55 : 0x7a55);
  const count = ctx.quality === 'low' ? 1150 : 2000;
  const geo = ctx.track((() => {
    const g1 = new THREE.PlaneGeometry(0.95, 0.72); g1.translate(0, 0.36, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 2.6);
    const g3 = g1.clone(); g3.rotateY(-Math.PI / 2.6);
    const merged = mergeGeos([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()]);
    return merged;
  })());
  const mat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.grassTex, alphaTest: 0.42, transparent: false, side: THREE.DoubleSide, roughness: 0.95, metalness: 0.0, color: field === 'gate_hill_road' ? 0xd8c890 : 0xf0d490 }));
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.name = 'RoadGrass:' + field;
  const dummy = new THREE.Object3D(); const col = new THREE.Color();
  let n = 0, guard = 0;
  while (n < count && guard++ < count * 12) {
    const x = 3 + rng() * (field === 'gate_hill_road' ? 156 : 176);
    const side = (rng() < 0.5 ? -1 : 1) * (2.0 + Math.pow(rng(), 1.6) * 17);
    const z = pathZ(field, x) + side;
    if (z < -34 || z > (field === 'gate_hill_road' ? 26 : 32)) continue;
    if (Math.abs(z - pathZ(field, x)) < 1.9) continue;
    if (distToRiver(field, x, z) < riverWidth(field, x) * 0.36) continue;
    if (field === 'gate_hill_road' && Math.hypot(x - 161.5, z - 1.2) < 6.5) continue;
    const y = getTerrainHeight(field, x, z);
    const s = 0.75 + rng() * 0.85;
    dummy.position.set(x, y, z); dummy.rotation.set(0, rng() * TAU, 0); dummy.scale.set(s, s * (0.85 + rng() * 0.4), s);
    dummy.updateMatrix(); inst.setMatrixAt(n, dummy.matrix);
    col.setRGB(0.72 + rng() * 0.36, 0.68 + rng() * 0.3, 0.46 + rng() * 0.22);
    inst.setColorAt(n, col);
    n++;
  }
  inst.count = n; inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.receiveShadow = false; inst.castShadow = false; inst.frustumCulled = false;
  group.add(inst);
  return n;
}

/* ═══════════════════════════════════════════════════════════════════════════
   9. 공통 필드 조립
   ═══════════════════════════════════════════════════════════════════════════ */
function buildField(ctx, field) {
  if (ctx.fieldGroups[field]) return ctx.fieldGroups[field];
  const group = new THREE.Group(); group.name = 'RoadField:' + field; group.visible = false;
  ctx.scene.add(group);
  ctx.fieldGroups[field] = group;

  const isGate = field === 'gate_hill_road';
  /* 원경 산맥 3겹 */
  const palette = isGate
    ? { far: 0x6d6994, mid: 0x56537e, near: 0x403e60, base: 0xd8a985, ground: 0xba8f70 }
    : { far: 0x8b7a9c, mid: 0x6d5e83, near: 0x54476a, base: 0xe8b88a, ground: 0xcf9f74 };
  const mtn = new THREE.Group(); mtn.name = 'MountainRings:' + field; group.add(mtn);
  buildMountainRings(ctx, field, mtn, palette);

  buildTerrain(ctx, field, group);
  buildPathRibbon(ctx, field, group, isGate ? ctx.M.cobble : ctx.M.dirt, isGate ? 3.5 : 3.4);
  buildRiver(ctx, field, group, isGate
    ? { shallow: 0x3f6d86, deep: 0x1f3f5c, glint: 0xffd9a0 }
    : { shallow: 0x4d7f8c, deep: 0x28506a, glint: 0xffd9a0 });

  /* 서쪽 진입 문 (공통) */
  buildRoadGate(ctx, field, group, 2.9, field);

  if (!isGate) {
    /* ① 노을 가도 — 동쪽 출구 문 · 부서진 마차 · 전령 흔적 · 등불 기둥 */
    buildRoadGate(ctx, field, group, 171.4, 'east-exit');
    buildBrokenWagon(ctx, field, group);
    buildHeraldTraces(ctx, field, group);
    [16, 42, 72, 104, 132, 162].forEach((x, i) => buildLanternPost(ctx, field, group, x, pathZSunset(x) + (i % 2 === 0 ? 3.0 : -3.0)));
    buildMilestones(ctx, field, group);
    buildWaypointPad(ctx, field, group);
    /* 비밀상자 바위 (몸을 가리는 바위 — 상자는 dog kitchen 모듈이 배치) */
    const cx = 57.2, cz = pathZSunset(56) - 9.6;
    const gy = getTerrainHeight(field, cx, cz);
    const rk = new THREE.Mesh(ctx.track(new THREE.IcosahedronGeometry(1.5, 0)), ctx.M.stoneDark);
    rk.position.set(cx, gy + 0.9, cz); rk.scale.set(1.25, 1.15, 0.95); rk.rotation.y = 0.7; rk.castShadow = true; rk.receiveShadow = true; rk.name = 'ChestRock';
    group.add(rk);
    /* 길가 바위 몇 */
    [[24, 8.6], [40, -9.5], [70, 9.0], [98, -10.5], [124, 9.5], [148, -8.5], [166, 8.0]].forEach((p, i) => {
      const bx = p[0], bz = pathZSunset(p[0]) + p[1];
      const by = getTerrainHeight(field, bx, bz);
      const b = new THREE.Mesh(ctx.track(new THREE.IcosahedronGeometry(0.9 + (i % 3) * 0.35, 0)), i % 2 ? ctx.M.stoneDark : ctx.M.stone);
      b.position.set(bx, by + 0.45, bz); b.rotation.set(0.3 * i, i * 0.8, 0.2); b.scale.set(1.2, 0.85, 1.0);
      b.castShadow = true; b.receiveShadow = true; b.name = 'RoadRock'; group.add(b);
    });
  } else {
    /* ② 성문 언덕길 — 화로 3 · 왕실 깃발 3 · 경비 석궁병 · 순례 표식 · 아덴 성문/스카이라인/운하 */
    buildBrazier(ctx, field, group, 44.0, pathZGateHill(44) - 3.4, 0);
    buildBrazier(ctx, field, group, 92.0, pathZGateHill(92) - 3.6, 1);
    buildBrazier(ctx, field, group, 134.0, pathZGateHill(134) - 3.5, 2);
    buildBrazier(ctx, field, group, 161.2, 1.2 - 3.6, 3);
    buildBrazier(ctx, field, group, 161.2, 1.2 + 3.6, 4);
    buildRoyalBanner(ctx, field, group, 56.0, pathZGateHill(56) + 3.2, 0);
    buildRoyalBanner(ctx, field, group, 104.0, pathZGateHill(104) + 3.4, 1);
    buildRoyalBanner(ctx, field, group, 146.0, pathZGateHill(146) + 3.2, 2);
    buildScenicGuard(ctx, field, group, 162.4, 1.2 - 2.4, -Math.PI / 2 + 0.2, 0);
    buildScenicGuard(ctx, field, group, 162.4, 1.2 + 2.4, -Math.PI / 2 - 0.2, 1);
    buildScenicGuard(ctx, field, group, 152.2, 1.2 - 4.4, -Math.PI / 2 + 0.45, 2);
    buildScenicGuard(ctx, field, group, 152.2, 1.2 + 4.4, -Math.PI / 2 - 0.45, 3);
    buildWaypointPad(ctx, field, group);
    [18, 64, 112, 140].forEach((x, i) => buildLanternPost(ctx, field, group, x, pathZGateHill(x) + (i % 2 === 0 ? 3.0 : -3.0)));
    buildMilestones(ctx, field, group);
    /* 비밀상자 바위 */
    const cx = 112.7, cz = pathZGateHill(112) - 7.6;
    const gy = getTerrainHeight(field, cx, cz);
    const rk = new THREE.Mesh(ctx.track(new THREE.IcosahedronGeometry(1.55, 0)), ctx.M.stoneDark);
    rk.position.set(cx, gy + 0.92, cz); rk.scale.set(1.2, 1.15, 1.0); rk.rotation.y = -0.5; rk.castShadow = true; rk.receiveShadow = true; rk.name = 'ChestRock';
    group.add(rk);
    buildArdenGateAndSkyline(ctx, field, group);
    buildCanalMouth(ctx, field, group);
    /* 길가 바위 */
    [[34, -8.2], [72, -9.0], [96, 10.2], [126, -9.4], [150, 9.0]].forEach((p, i) => {
      const bx = p[0], bz = pathZGateHill(p[0]) + p[1];
      const by = getTerrainHeight(field, bx, bz);
      const b = new THREE.Mesh(ctx.track(new THREE.IcosahedronGeometry(0.9 + (i % 3) * 0.3, 0)), i % 2 ? ctx.M.stoneDark : ctx.M.stone);
      b.position.set(bx, by + 0.45, bz); b.rotation.set(0.3 * i, i * 0.7, 0.2); b.scale.set(1.2, 0.85, 1.0);
      b.castShadow = true; b.receiveShadow = true; b.name = 'RoadRock'; group.add(b);
    });
  }

  /* 자연 산포 + 풀잎 + 먼지/불티 */
  buildNature(ctx, field, group);
  const tufts = buildGrassTufts(ctx, field, group);
  ctx.fieldStats[field] = { tufts, builtAt: Date.now() };
  buildMotes(ctx, field, group, isGate ? 150 : 170, isGate ? 0xffc27a : 0xffd9a0);
  return group;
}

function buildMotes(ctx, field, group, count, color) {
  const rng = mulberry32(field === 'gate_hill_road' ? 0x70e5 : 0x51e5);
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = 4 + rng() * 166;
    const z = pathZ(field, x) + (rng() * 2 - 1) * 18;
    pos[i * 3] = x; pos[i * 3 + 1] = getTerrainHeight(field, x, z) + 0.4 + rng() * 4.6; pos[i * 3 + 2] = z;
    seed[i] = rng() * 10;
  }
  const geo = ctx.track(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = ctx.track(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPixelScale: { value: 500 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: [
      'attribute float aSeed; uniform float uTime, uPixelScale; varying float vA;',
      'void main(){',
      '  vec3 p = position;',
      '  p.x += sin(uTime * 0.32 + aSeed * 2.1) * 0.9 + sin(uTime * 0.11 + aSeed) * 1.7;',
      '  p.y += sin(uTime * 0.5 + aSeed * 3.3) * 0.6;',
      '  p.z += cos(uTime * 0.27 + aSeed * 1.7) * 0.9;',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
      '  gl_Position = projectionMatrix * mv;',
      '  gl_PointSize = clamp(uPixelScale * (0.05 + 0.035 * sin(aSeed * 7.0)) / max(1.0, -mv.z), 1.0, 14.0);',
      '  vA = 0.45 + 0.4 * sin(uTime * 1.3 + aSeed * 5.0);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor; varying float vA;',
      'void main(){ float d = length(gl_PointCoord - 0.5); float a = (1.0 - smoothstep(0.05, 0.5, d)) * clamp(vA, 0.0, 1.0) * 0.62; gl_FragColor = vec4(uColor, a); }'
    ].join('\n')
  }));
  const pts = new THREE.Points(geo, mat); pts.name = 'RoadMotes:' + field; pts.frustumCulled = false;
  group.add(pts);
  ctx.moteMats.push(mat);
}

function mergeGeos(list) {
  let vc = 0, ic = 0;
  for (const g of list) { vc += g.attributes.position.count; ic += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(vc * 3), nrm = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
  const idx = vc > 65535 ? new Uint32Array(ic) : new Uint16Array(ic);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, vo * 3); if (n) nrm.set(n.array, vo * 3); if (u) uv.set(u.array, vo * 2);
    if (g.index) { for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo; io += g.index.count; }
    else { for (let i = 0; i < p.count; i++) idx[io + i] = vo + i; io += p.count; }
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════════
   10. GLB 실사 소품 로더 (b24 화로·깃발·석궁병 · b25 짐수레·가로등·쇠창살)
   ═══════════════════════════════════════════════════════════════════════════ */
const PROP_GLB = Object.freeze({
  brazier: Object.freeze({ url: 'assets/models/batch24/b24-arden-brazier-tall-sf3d.glb', h: 2.75 }),
  banner: Object.freeze({ url: 'assets/models/batch24/b24-arden-banner-stand-sf3d.glb', h: 3.6 }),
  guard: Object.freeze({ url: 'assets/models/batch24/b24-arden-crossbow-guard-sf3d.glb', h: 1.9 }),
  cart: Object.freeze({ url: 'assets/models/batch25/b25-arden-wooden-cargo-cart-sf3d.glb', h: 1.75 }),
  lantern: Object.freeze({ url: 'assets/models/batch25/b25-arden-street-lantern-post-sf3d.glb', h: 3.1 }),
  grate: Object.freeze({ url: 'assets/models/batch25/b25-arden-waterway-grate-sf3d.glb', h: 2.9 })
});

function normalizeRoadGlb(ctx, srcScene, def, key) {
  const obj = srcScene.clone(true);
  obj.rotation.y = Math.PI;
  obj.traverse((n) => {
    if (!n.isMesh) return;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    const cloned = mats.map((m) => {
      const c = m.clone();
      if (c.map) { c.map.anisotropy = 4; ctx.track(c.map); }
      if (c.roughness != null) c.roughness = clamp(c.roughness + 0.08, 0, 1);
      if (c.metalness != null) c.metalness = Math.min(c.metalness, 0.35);
      c.needsUpdate = true; ctx.track(c); return c;
    });
    n.material = Array.isArray(n.material) ? cloned : cloned[0];
    n.castShadow = true; n.receiveShadow = true;
    if (n.geometry) ctx.track(n.geometry);
  });
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj), size = new THREE.Vector3(); bb.getSize(size);
  const s = size.y > 1e-6 ? def.h / size.y : 1;
  obj.scale.multiplyScalar(s); obj.updateMatrixWorld(true);
  bb.setFromObject(obj); const c = new THREE.Vector3(); bb.getCenter(c);
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
  obj.name = 'roadGlb:' + key;
  return obj;
}

async function loadRoadGlbs(ctx) {
  if (ctx.loadGLB === false) return ctx.glbStatus;
  let loader = null;
  try {
    const mod = await import('../../vendor/three/addons/loaders/GLTFLoader.js');
    loader = new mod.GLTFLoader();
  } catch (e) { ctx.glbError = String((e && e.message) || e); }
  const keys = Object.keys(PROP_GLB); const srcs = {};
  if (loader) {
    await Promise.all(keys.map((k) => new Promise((resolve) => {
      try {
        loader.load(PROP_GLB[k].url, (gltf) => { srcs[k] = gltf; resolve(); }, undefined, () => { ctx.glbError = (ctx.glbError ? ctx.glbError + '; ' : '') + 'load-fail:' + k; resolve(); });
      } catch (e) { ctx.glbError = String((e && e.message) || e); resolve(); }
    })));
  }
  ctx.glbStatus = {};
  for (const k of keys) ctx.glbStatus[k] = srcs[k] ? 'glb' : 'fallback';

  /* 화로 */
  if (srcs.brazier) for (const rec of ctx.glbs.brazier) {
    try {
      const o = normalizeRoadGlb(ctx, srcs.brazier.scene, PROP_GLB.brazier, 'brazier');
      o.rotation.y = rec.yaw;
      rec.parent.add(o); if (rec.proc) rec.proc.visible = false; rec.glb = o;
    } catch (e) { ctx.glbError = String((e && e.message) || e); }
  }
  /* 왕실 깃발 거치대 */
  if (srcs.banner) for (const rec of ctx.glbs.banner) {
    try {
      const o = normalizeRoadGlb(ctx, srcs.banner.scene, PROP_GLB.banner, 'banner');
      o.rotation.y = rec.yaw; rec.parent.add(o); if (rec.proc) rec.proc.visible = false; rec.glb = o;
    } catch (e) { ctx.glbError = String((e && e.message) || e); }
  }
  /* 경비 석궁병 */
  if (srcs.guard) for (const rec of ctx.glbs.guard) {
    try {
      const o = normalizeRoadGlb(ctx, srcs.guard.scene, PROP_GLB.guard, 'guard');
      rec.parent.add(o); if (rec.proc) rec.proc.visible = false; rec.glb = o;
    } catch (e) { ctx.glbError = String((e && e.message) || e); }
  }
  /* 짐수레 (부서진 마차 옆) */
  if (srcs.cart) for (const rec of ctx.glbs.cart) {
    try {
      const o = normalizeRoadGlb(ctx, srcs.cart.scene, PROP_GLB.cart, 'cart');
      const f = ctx.fieldGroups.sunset_road; if (!f) continue;
      const gy = getTerrainHeight('sunset_road', rec.x, rec.z);
      o.position.set(rec.x, gy + 0.05, rec.z); o.rotation.y = rec.yaw; o.rotation.z = rec.tilt || 0;
      o.name = 'BrokenTradeCartGlb'; f.add(o);
    } catch (e) { ctx.glbError = String((e && e.message) || e); }
  }
  /* 가로등 기둥 (노을 가도 길가 보강) */
  if (srcs.lantern) {
    const f = ctx.fieldGroups.sunset_road;
    const spots = [[30, 3.4], [66, -3.4], [114, 3.2], [150, 3.4]];
    for (const sp of spots) {
      try {
        if (!f) continue;
        const o = normalizeRoadGlb(ctx, srcs.lantern.scene, PROP_GLB.lantern, 'lantern');
        const z = pathZSunset(sp[0]) + sp[1];
        o.position.set(sp[0], getTerrainHeight('sunset_road', sp[0], z), z); o.rotation.y = sp[1] > 0 ? 0 : Math.PI;
        o.name = 'RoadGlbLantern'; f.add(o);
      } catch (e) { ctx.glbError = String((e && e.message) || e); }
    }
  }
  /* 물길 쇠창살 */
  if (srcs.grate) for (const rec of ctx.glbs.grate) {
    try {
      const o = normalizeRoadGlb(ctx, srcs.grate.scene, PROP_GLB.grate, 'grate');
      const f = ctx.fieldGroups.gate_hill_road; if (!f) continue;
      o.position.set(rec.x, rec.y, rec.z); o.rotation.y = rec.yaw; o.scale.multiplyScalar(rec.scale || 1);
      o.name = 'CanalGrateGlb'; f.add(o);
    } catch (e) { ctx.glbError = String((e && e.message) || e); }
  }
  ctx.glbDone = true;
  ctx.glbLoaded = Object.values(ctx.glbStatus).filter((v) => v === 'glb').length;
  return ctx.glbStatus;
}

/* ═══════════════════════════════════════════════════════════════════════════
   11. 업데이트 — 바람 · 촛불 · 물결 · 불씨 · 회전
   ═══════════════════════════════════════════════════════════════════════════ */
function updateCloths(cloths, time, reducedMotion) {
  for (let c = 0; c < cloths.length; c++) {
    const cl = cloths[c], mesh = cl.mesh;
    const geo = mesh.geometry, pos = geo.attributes.position, base = cl.base;
    const w = cl.w || 1.5, amp = cl.amp || 0.2, sp = cl.speed || 2.2, ph = cl.phase || 0;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1];
      const k = Math.max(0, bx) / w;
      const wave = reducedMotion ? 0 : Math.sin(time * sp + bx * 1.9 + ph) * amp * k + Math.sin(time * sp * 1.9 + by * 1.3 + ph) * amp * 0.35 * k;
      pos.setZ(i, base[i * 3 + 2] + wave);
    }
    pos.needsUpdate = true;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   12. createArdenRoadScene — 오프너 (게임 본편은 externalCamera:true 로 카메라를 넘겨받는다)
   ═══════════════════════════════════════════════════════════════════════════ */
export function createArdenRoadScene(opts = {}) {
  const container = opts.container || null;
  const headless = !container || typeof window === 'undefined';
  const quality = opts.quality === 'low' ? 'low' : 'high';
  const reducedMotion = opts.reducedMotion === true;
  const manualLoop = opts.manualLoop === true || headless;
  const externalCamera = opts.externalCamera === true;
  const shadows = opts.shadows !== false;
  const renderScale = (Number.isFinite(+opts.renderScale) && +opts.renderScale > 0) ? Math.min(1, Math.max(0.25, +opts.renderScale)) : 1;

  const registry = [];
  const texRegistry = [];
  const factory = createTexFactory(registry);
  const T = buildTextures(factory);
  const M = buildMaterials(T);
  const glowTex = (typeof document !== 'undefined') ? makeGlowTexture(texRegistry) : null;
  const grassTex = (typeof document !== 'undefined') ? makeGrassBladeTexture(texRegistry) : null;

  const ctx = {
    headless, quality, reducedMotion, externalCamera, shadows, disposed: false,
    T, M, renderer: null, camera: null, skyMat: null,
    scene: new THREE.Scene(),
    _live: [], lights: [], flames: [], cloths: [], moteMats: [], waterMats: [], waypointRings: [],
    texRegistry, glowTex, grassTex, pointScale: 600,
    fieldGroups: {}, fieldStats: {}, scatterByField: {}, activeField: null,
    glbs: { brazier: [], banner: [], guard: [], cart: [], grate: [] },
    glbStatus: {}, glbDone: false, glbLoaded: 0, glbError: null,
    features: { skyline: null, gate: null, canalMouth: null, waypoint: null, nature: null },
    exposure: ATMOS.sunset_road.exposure,
    track(o) { this._live.push(o); return o; },
    addGlowSprite(parent, x, y, z, size, color, opacity, worldPos) {
      if (!ctx.glowTex) return null;
      const mat = ctx.track(new THREE.SpriteMaterial({ map: ctx.glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const sp = new THREE.Sprite(mat);
      if (worldPos) sp.position.set(x - parent.position.x, y - parent.position.y, z - parent.position.z); else sp.position.set(x, y, z);
      sp.scale.set(size, size, 1); sp.renderOrder = 3; parent.add(sp);
      ctx.glowSprites.push({ sprite: sp, mat, base: opacity, phase: ctx.glowSprites.length * 1.37 });
      return sp;
    },
    addFlame(parent, wx, wy, wz, size) {
      const mat = ctx.track(new THREE.MeshBasicMaterial({ color: 0xffb44c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      const m = new THREE.Mesh(ctx.billboardGeo, mat);
      m.position.set(wx - parent.position.x, wy - parent.position.y, wz - parent.position.z); m.scale.set(size, size * 1.5, 1);
      parent.add(m);
      ctx.flames.push({ mesh: m, mat, base: size * 1.5, phase: ctx.flames.length * 1.9, speed: 8.3 });
      return m;
    },
    glowSprites: []
  };
  /* 원형 불꽃 빌보드 지오 */
  ctx.billboardGeo = ctx.track(new THREE.PlaneGeometry(1, 1));
  ctx.glowSprites = [];

  /* 자연 라이브러리 (수목 5종 · 절단면 바위 풀) */
  const NATURE_SEED = (DEFAULT_SEED ^ 0x4e415455) >>> 0;
  ctx.nature = {
    seed: NATURE_SEED,
    library: ctx.track(Nature.createTreeLibrary({ seed: NATURE_SEED })),
    rockPool: ctx.track(Nature.createFracturedRockPool({ count: 18, seed: (NATURE_SEED ^ 0x0c0c) >>> 0 })),
    stats: null
  };

  buildSkyAndLights(ctx);

  /* 내부 카메라 (외부 카메라 모드에서는 게임 카메라 포즈를 복사받는다) */
  const camera = new THREE.PerspectiveCamera(CAMERA_PRESETS.sunset_road.fov, 16 / 9, 0.1, 900);
  camera.name = 'ArdenRoadCamera';
  ctx.camera = camera;
  const cam = { field: 'sunset_road', theta: CAMERA_PRESETS.sunset_road.theta, phi: CAMERA_PRESETS.sunset_road.phi, dist: CAMERA_PRESETS.sunset_road.dist, fov: CAMERA_PRESETS.sunset_road.fov, tx: 0, ty: 0, tz: 0, active: false };

  let renderer = null, ownRenderer = false;
  if (!headless) {
    if (opts.renderer && typeof opts.renderer.render === 'function') {
      /* 게임 본편: 사냥터(act1_east_field_darkengine)의 r169 렌더러·컨텍스트를 공유한다
       *  → #a1East3D 안에 WebGL 컨텍스트를 하나만 유지(모바일 메모리·컨텍스트 한도 보호) */
      renderer = opts.renderer; ownRenderer = false;
    } else {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = ctx.exposure;
        renderer.shadowMap.enabled = shadows;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.domElement.className = 'ardenroad-canvas';
        renderer.domElement.setAttribute('aria-label', '아덴성 연결 가도 3D 화면 — 노을 가도 · 성문 언덕길');
        container.appendChild(renderer.domElement);
        ownRenderer = true;
      } catch (e) { ctx.renderError = String((e && e.message) || e); renderer = null; }
    }
    if (!renderer && !ctx.renderError) ctx.renderError = 'webgl-renderer-unavailable';
  }
  ctx.renderer = renderer;

  function orbitPose() {
    const cp = Math.cos(cam.phi), sp = Math.sin(cam.phi);
    return {
      pos: new THREE.Vector3(cam.tx + cam.dist * cp * Math.sin(cam.theta), Math.max(0.5, cam.ty + cam.dist * sp), cam.tz + cam.dist * cp * Math.cos(cam.theta)),
      look: new THREE.Vector3(cam.tx, cam.ty, cam.tz), fov: cam.fov
    };
  }
  function snapInternalCamera() {
    const p = orbitPose();
    camera.position.copy(p.pos); camera.lookAt(p.look);
    if (Math.abs(camera.fov - p.fov) > 0.01) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
  }
  function setView(v = {}) {
    const presetKey = v.preset || cam.field;
    const base = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS[cam.field];
    if (base) { cam.theta = base.theta; cam.phi = base.phi; cam.dist = base.dist; cam.fov = base.fov; cam.tx = base.target[0]; cam.ty = base.target[1]; cam.tz = base.target[2]; }
    if (Array.isArray(v.target) && v.target.length === 3) { cam.tx = +v.target[0]; cam.ty = +v.target[1]; cam.tz = +v.target[2]; }
    if (Number.isFinite(+v.theta)) cam.theta = +v.theta;
    if (Number.isFinite(+v.phi)) cam.phi = clamp(+v.phi, 0.02, 1.35);
    if (Number.isFinite(+v.dist)) cam.dist = clamp(+v.dist, 1.2, 200);
    if (Number.isFinite(+v.fov)) cam.fov = clamp(+v.fov, 18, 80);
    snapInternalCamera();
    return getState();
  }

  function applyPresetForField(fieldId) {
    const p = CAMERA_PRESETS[fieldId]; if (!p) return;
    cam.field = fieldId; cam.theta = p.theta; cam.phi = p.phi; cam.dist = p.dist; cam.fov = p.fov;
    cam.tx = p.target[0]; cam.ty = p.target[1]; cam.tz = p.target[2];
    snapInternalCamera();
  }

  let time = 0, rafId = 0, last = 0;
  function update(dtRaw) {
    if (ctx.disposed) return;
    const dt = Math.min(0.05, Math.max(0.0001, dtRaw || 0.016));
    time += dt;
    if (ctx.skyMat && ctx.skyMat.uniforms.uTime) ctx.skyMat.uniforms.uTime.value = time;
    if (ctx.nature && ctx.nature.library) ctx.nature.library.setWindTime(reducedMotion ? 0 : time);
    for (let i = 0; i < ctx.waterMats.length; i++) ctx.waterMats[i].uniforms.uTime.value = time;
    for (let i = 0; i < ctx.moteMats.length; i++) ctx.moteMats[i].uniforms.uTime.value = time;
    if (!reducedMotion) {
      for (let i = 0; i < ctx.flames.length; i++) {
        const f = ctx.flames[i];
        const k = 0.86 + 0.12 * Math.sin(time * f.speed + f.phase) + 0.06 * Math.sin(time * f.speed * 1.77 + f.phase * 2.1);
        f.mesh.scale.y = f.base * k; f.mesh.scale.x = f.base * 0.62 * (1.06 - 0.06 * k);
        f.mat.opacity = 0.72 + 0.2 * Math.sin(time * f.speed * 0.9 + f.phase);
      }
      for (let i = 0; i < ctx.glowSprites.length; i++) {
        const g = ctx.glowSprites[i];
        g.mat.opacity = g.base * (0.84 + 0.16 * Math.sin(time * 4.7 + g.phase));
      }
    }
    for (let i = 0; i < ctx.lights.length; i++) {
      const L = ctx.lights[i];
      if (reducedMotion) { L.light.intensity = L.base; continue; }
      const n = Math.sin(time * L.speed + L.phase) * 0.5 + Math.sin(time * L.speed * 1.77 + L.phase * 2.3) * 0.3 + Math.sin(time * L.speed * 0.43 + L.phase * 0.7) * 0.2;
      L.light.intensity = L.base * (1 + n * (L.flicker || 0.14));
    }
    for (let i = 0; i < ctx.waypointRings.length; i++) {
      const w = ctx.waypointRings[i];
      w.mat.opacity = w.base * (0.72 + 0.28 * Math.sin(time * 1.5 + w.phase));
    }
    updateCloths(ctx.cloths, time, reducedMotion);
    /* 불씨 빌보드 — 카메라를 향한다(내부 카메라 기준) */
    if (!externalCamera && ctx.camera) { /* 외부 카메라 모드에서는 게임 카메라가 시선 처리 */ }
    if (renderer) renderer.render(ctx.scene, camera);
  }
  function frame(now) {
    if (ctx.disposed) return;
    rafId = requestAnimationFrame(frame);
    const dt = last ? (now - last) / 1000 : 0.016; last = now;
    update(dt);
  }
  function resize() {
    if (!renderer) return;
    const w = container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280) || 1280;
    const h = container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720) || 720;
    const pr = Math.min((typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1, opts.pixelRatioCap || 2);
    if (ownRenderer) {
      renderer.setPixelRatio(pr);
      renderer.setSize(Math.max(1, Math.round(w * renderScale)), Math.max(1, Math.round(h * renderScale)), false);
    }
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
    ctx.pointScale = (h * renderScale) * pr * 0.5 / Math.tan((camera.fov * Math.PI / 180) / 2);
    for (let i = 0; i < ctx.moteMats.length; i++) ctx.moteMats[i].uniforms.uPixelScale.value = ctx.pointScale;
  }

  function setField(fieldId, o = {}) {
    if (!FIELD_IDS.includes(fieldId)) return false;
    for (const id of FIELD_IDS) {
      if (id === fieldId) buildField(ctx, id);
      const g = ctx.fieldGroups[id]; if (g) g.visible = (id === fieldId);
    }
    ctx.activeField = fieldId;
    applyAtmosphere(ctx, fieldId);
    if (o.instant !== false) applyPresetForField(fieldId);
    else applyPresetForField(fieldId);
    const WP = WAYPOINTS_RESERVED[fieldId];
    ctx.features.waypoint = WP ? { id: WP.id, x: WP.x, z: WP.z, side: WP.side, reserved: true } : null;
    ctx.features.activeGate = FIELD_GATE[fieldId];
    ctx.features.field = fieldId;
    if (ctx.waypointRings.length) ctx.waypointRings[ctx.waypointRings.length - 1].phase = (WP ? WP.x : 0) * 0.1;
    resize();
    return true;
  }

  /* 준비 — 첫 필드(또는 opts.field)를 조립하고 GLB 비동기 로드 */
  const firstField = FIELD_IDS.includes(opts.field) ? opts.field : 'sunset_road';
  const ready = (async () => {
    if (headless) { setField(firstField, { instant: true }); return { headless: true, field: firstField, glb: null }; }
    if (!renderer) throw new Error('renderer-unavailable: ' + (ctx.renderError || 'webgl-context-failed'));
    setField(firstField, { instant: true });
    resize(); update(0.016);
    const jobs = [];
    if (opts.glbs !== false) jobs.push(loadRoadGlbs(ctx).then(() => { if (ctx.activeField && ctx.fieldGroups[ctx.activeField]) { /* 재렌더 */ } }).catch((e) => { ctx.glbError = String((e && e.message) || e); }));
    await Promise.all(jobs);
    if (ctx.disposed) return { disposed: true, field: ctx.activeField, glb: Object.assign({}, ctx.glbStatus) };
    resize(); update(0.016);
    return { field: ctx.activeField, built: Object.keys(ctx.fieldGroups), glb: Object.assign({}, ctx.glbStatus), features: JSON.parse(JSON.stringify({ skyline: ctx.features.skyline, gate: ctx.features.gate, canalMouth: ctx.features.canalMouth })) };
  })();
  ready.catch(() => {});

  if (!headless) {
    window.addEventListener('resize', resize);
    resize();
    if (!manualLoop) { last = performance.now(); rafId = requestAnimationFrame(frame); }
  }

  function getState() {
    return {
      module: MODULE_ID, version: MODULE_VERSION, field: ctx.activeField, activeField: ctx.activeField,
      time: +time.toFixed(2), built: Object.keys(ctx.fieldGroups),
      features: JSON.parse(JSON.stringify({ skyline: ctx.features.skyline, gate: ctx.features.gate, canalMouth: ctx.features.canalMouth, waypoint: ctx.features.waypoint, activeGate: ctx.features.activeGate })),
      waypoint: WAYPOINTS_RESERVED[ctx.activeField] ? Object.assign({}, WAYPOINTS_RESERVED[ctx.activeField]) : null,
      chest: HIDDEN_CHESTS[ctx.activeField] ? Object.assign({}, HIDDEN_CHESTS[ctx.activeField]) : null,
      region: ctx.activeField ? getRegionAt(ctx.activeField, 0) : null,
      camera: { pos: [camera.position.x, camera.position.y, camera.position.z], fov: camera.fov },
      glb: Object.assign({}, ctx.glbStatus), glbDone: !!ctx.glbDone, glbError: ctx.glbError
    };
  }
  function getStats() {
    let meshes = 0, points = 0, sprites = 0, lights = 0, instanced = 0;
    ctx.scene.traverse((o) => { if (o.isMesh) meshes++; if (o.isInstancedMesh) instanced++; if (o.isPoints) points++; if (o.isSprite) sprites++; if (o.isLight) lights++; });
    return {
      module: MODULE_ID, version: MODULE_VERSION, activeField: ctx.activeField, built: Object.keys(ctx.fieldGroups),
      meshes, instanced, points, sprites, lights, textures: registry.length + texRegistry.length,
      flames: ctx.flames.length, cloths: ctx.cloths.length, glows: ctx.glowSprites.length,
      fieldStats: Object.assign({}, ctx.fieldStats),
      nature: ctx.scatterByField[ctx.activeField] && ctx.scatterByField[ctx.activeField].stats ? Object.assign({}, ctx.scatterByField[ctx.activeField].stats) : null,
      features: JSON.parse(JSON.stringify({ skyline: ctx.features.skyline, gate: ctx.features.gate, canalMouth: ctx.features.canalMouth })),
      glb: Object.assign({}, ctx.glbStatus), glbDone: !!ctx.glbDone, glbError: ctx.glbError
    };
  }
  function dispose() {
    if (ctx.disposed) return;
    ctx.disposed = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (!headless) window.removeEventListener('resize', resize);
    if (renderer && ownRenderer) {
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
    for (let i = 0; i < ctx._live.length; i++) { try { ctx._live[i].dispose(); } catch (e) { /* noop */ } }
    for (let i = 0; i < registry.length; i++) { try { registry[i].dispose(); } catch (e) { /* noop */ } }
    for (let i = 0; i < texRegistry.length; i++) { try { texRegistry[i].dispose(); } catch (e) { /* noop */ } }
    ctx._live.length = 0;
  }

  return {
    ready, update, resize, setField, setView, getState, getStats, dispose,
    getScene: () => ctx.scene, getCamera: () => camera, getRenderer: () => renderer,
    getTerrainHeight: (x, z) => getTerrainHeight(ctx.activeField || firstField, x, z),
    getActiveField: () => ctx.activeField,
    context: ctx,
    fields: FIELD_META, spawns: SPAWNS, collision: COLLISION, waypoints: WAYPOINTS_RESERVED, chests: HIDDEN_CHESTS
  };
}

export default createArdenRoadScene;
