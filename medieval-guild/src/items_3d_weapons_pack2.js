// items_3d_weapons_pack2.js — GG2: 《다크 솔트》 추가 무기 6종 3D 장비 정의 (뮤즈)
// 엔진 v4.2 장비 규격: 5소켓, 소켓 노드의 자식 rigid 메시, 전용 재질 /
// 발광 코어 / 가산(additive) 오라.
// DOT 검수 7860921181 반영: 이 팩 id 6종은 tools/darkchoco-v4/39_items.js
// 실제 등록 id 가 아니므로 V4.setEquip(sock, id) 로 바로 장착할 수 없다.
// buildSetEquipCatalog 는 등록 카탈로그가 아니라 프리뷰 카탈로그이며
// registerable:false 를 명시한다. 본편 id/뷰어 후보 매핑은 각 정의의
// mainIds/viewerCandidateId/viewerStatus 참조(미매핑은 null fail-closed).
// 좌표 프레임도 실제 뷰어 프레임(검: 그립 원점·날 -Y, 활: ±Y, 스태프: +Y,
// 39_items.js)과 대조해 frameVerified:false 로 남긴다(정의 통과 ≠ 장착 통과).
//
// 순수 ES module: DOM·난수·타이머·네트워크·I/O 없음. 입력 무변경, 결정론.
// 오염 입력(접근자/프록시/프로토타입 오염 키/심볼 키/비유한 수/미등록 재질/
// hands 누락·범위 밖/중복 id/예산 초과/비율 합 불일치)은 fail-closed로 거부한다.
// 모든 반환값은 깊은 복사 + 깊은 동결이다.
//
// 재질은 EE2 material_code_registry의 코드 문자열 참조만 쓴다.
// PBR 수치(roughness 등)는 복제하지 않으며, 정의에 그런 키가 있으면 거부한다.
//
// 좌표 기준: 원점 = 주 그립 중심(grip origin), +Y = 무기 장축 위쪽,
// +Z = 날/전방, 단위 미터. 바닥 전시 시에는 floorOffsetY(= -bounds.min[1])만큼
// 올려 바닥 원점에 맞춘다. 쌍검 파츠 좌표는 각 소켓 로컬 기준이다.
//
// 실제 렌더 미검증: 이 모듈은 정의 데이터와 검증만 제공한다. 엔진 v4.2에서의
// 실제 메시 생성·소켓 부착·발광/오라 렌더는 여기서 검증되지 않았다.

export const PACK_ID = 'GG2_WEAPONS_PACK2';
export const PACK_VERSION = 1;
export const ENGINE_VERSION = '4.2';
export const RENDER_VERIFIED = false;
export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinitionChecked: true, assetPresentAtBase: false,
  loadVerified: false, equipVerified: false,
  judgementVerified: false, renderVerified: false,
});
// 실제 뷰어 무기 후보 (39_items.js, V4.getEquipInfo R_SwordSocket 후보).
export const VIEWER_WEAPON_CANDIDATES = Object.freeze([
  'flame_sword', 'frost_bow', 'rune_staff', 'shadow_daggers', 'storm_spear',
]);
export const VIEWER_SOCKET_PARENTS = Object.freeze({
  R_SwordSocket: 'R_Hand', L_ShieldSocket: 'L_Hand',
});
export const VIEWER_ANIMATION_CLIPS = Object.freeze(['Idle', 'Run', 'Attack']);

// 엔진 v4.2 고정 소켓 5종 (노드명 1:1, 이름 변경 금지).
export const SOCKETS = Object.freeze([
  'HelmetSocket',
  'L_PauldronSocket',
  'R_PauldronSocket',
  'R_SwordSocket',
  'L_ShieldSocket',
]);
export const PRIMARY_SOCKET = 'R_SwordSocket';
export const OFFHAND_SOCKET = 'L_ShieldSocket';

// EE2 재질 코드 (문자열 참조 전용, PBR 값 복제 금지).
export const MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE',
  'WET_COBBLE',
  'ANCIENT_STONE',
  'PINE_WOOD',
  'DARK_IRON',
  'GOLD_TRIM',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

export const TRIANGLE_BUDGET_CAP = 6000;
export const MAX_PARTS_PER_WEAPON = 24;
export const RATIO_SUM_TOLERANCE = 1e-6;

export const SOCKET_POLICIES = Object.freeze([
  'single_hand_main',
  'two_hand_main_shield_suppressed',
  'dual_wield_both_hands_shield_suppressed',
]);

// 쌍검 정책(명시): 혈맹 쌍검은 양손 무기다(hands:2). 주검은 R_SwordSocket,
// 보조검은 L_ShieldSocket 노드에 rigid 자식으로 붙이며, 그 소켓의 방패 표시는
// 억제(suppressShield:true)되고 보조검이 그 자리를 대체한다. 두 검은 하나의
// 장비 id로 함께 장착/해제되며, 한쪽만 따로 장착할 수 없다. 파츠 좌표는
// 각 소켓 로컬 그립 원점 기준이고, 보조검은 mirror:true로 좌우 반전한다.
export const DUAL_WIELD_POLICY = Object.freeze({
  appliesTo: 'blood_pact_twin_swords',
  hands: 2,
  sockets: Object.freeze([PRIMARY_SOCKET, OFFHAND_SOCKET]),
  primarySocket: PRIMARY_SOCKET,
  offhandSocket: OFFHAND_SOCKET,
  offhandReplacesShield: true,
  suppressShield: true,
  equipAsSingleItem: true,
  partialEquipAllowed: false,
  partCoordinates: 'per_socket_local_grip_origin',
  offhandMirror: true,
});

const SHAPES = Object.freeze([
  'box', 'cylinder', 'cone', 'sphere', 'wedge', 'torus', 'prism', 'disc',
]);
const ID_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/;
// PBR 수치 복제 차단용 키 목록 (값이 아니라 키 이름만 안다).
const PBR_KEYS = Object.freeze([
  'roughness', 'metalness', 'wetMask', 'aoStrength', 'rimPower',
]);

// ------------------------------------------------------------------ helpers

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// 접근자를 호출하지 않고 own enumerable 문자열 키만 읽는다. 오염 입력이면 null.
function readPlainEntries(value) {
  if (!isPlainObject(value)) return null;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    const names = Object.getOwnPropertyNames(value);
    const keys = Object.keys(value);
    if (names.length !== keys.length) return null;
    const entries = new Map();
    for (const key of keys) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return null;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) return null;
      entries.set(key, desc.value);
    }
    return entries;
  } catch {
    return null;
  }
}

// 배열도 접근자/구멍/심볼/추가 키가 있으면 오염으로 본다.
function readPlainArray(value) {
  if (!Array.isArray(value)) return null;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    const names = Object.getOwnPropertyNames(value);
    if (names.length !== value.length + 1) return null; // indices + length
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(value, String(i));
      if (!desc || !('value' in desc)) return null;
      out.push(desc.value);
    }
    return out;
  } catch {
    return null;
  }
}

function deepCopyFreeze(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(deepCopyFreeze));
  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) out[key] = deepCopyFreeze(value[key]);
    return Object.freeze(out);
  }
  return value === 0 ? 0 : value;
}

function fail(error, details) {
  return deepCopyFreeze({ ok: false, error, details: details ? [...details] : [] });
}

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const normZero = (n) => (n === 0 ? 0 : n);

function readVec3(value) {
  const arr = readPlainArray(value);
  if (!arr || arr.length !== 3 || !arr.every(isFiniteNumber)) return null;
  return arr.map(normZero);
}

// ------------------------------------------------------------- weapon data
// part: id / role / shape / materialCode(EE2 코드) / ratio(파츠 비율, 합=1) /
// triangles / position·size·rotationEuler(그립 원점 기준, 미터·라디안) /
// parentSocket / rigid(소켓 노드 자식 rigid 메시) / mirror(쌍검 보조검만 true)

function part(id, role, shape, materialCode, ratio, triangles, position, size, rotationEuler, parentSocket, mirror) {
  return {
    id, role, shape, materialCode, ratio, triangles,
    position, size, rotationEuler,
    parentSocket: parentSocket || PRIMARY_SOCKET,
    rigid: true,
    mirror: mirror === true,
  };
}

function glowCore(partId, color, emissiveIntensity, auraRadius, auraIntensity) {
  return {
    partId,
    materialCode: 'RUNE_GLOW',
    color,
    emissiveIntensity,
    aura: { blending: 'additive', color, radius: auraRadius, intensity: auraIntensity },
  };
}

function frame(boundsMin, boundsMax) {
  return {
    origin: 'grip_center',
    upAxis: '+Y',
    forwardAxis: '+Z',
    units: 'meters',
    gripPoint: [0, 0, 0],
    bounds: { min: boundsMin, max: boundsMax },
    floorOffsetY: normZero(-boundsMin[1]),
  };
}

const WEAPON_DEFS = [
  {
    id: 'hellfire_axe',
    mainIds: ['dg_r_axe', 'dg_l_hellfire'], viewerCandidateId: null, viewerStatus: 'unmapped_no_viewer_axe',
    viewerRegistered: false, preview: true, frameVerified: false,
    nameKo: '지옥불 도끼',
    kind: 'axe',
    hands: 2,
    suppressShield: true,
    socket: PRIMARY_SOCKET,
    sockets: [PRIMARY_SOCKET],
    socketPolicy: 'two_hand_main_shield_suppressed',
    coordinateFrame: frame([-0.34, -0.55, -0.06], [0.34, 0.95, 0.06]),
    triangleBudget: 4200,
    totalTriangles: 3560,
    parts: [
      part('haft', 'handle', 'cylinder', 'PINE_WOOD', 0.30, 640, [0, 0.18, 0], [0.045, 1.45, 0.045], [0, 0, 0]),
      part('grip_wrap', 'grip', 'cylinder', 'LEATHER_WORN', 0.12, 420, [0, -0.08, 0], [0.055, 0.42, 0.055], [0, 0, 0]),
      part('axe_head', 'head', 'wedge', 'DARK_IRON', 0.24, 980, [0.10, 0.78, 0], [0.52, 0.36, 0.07], [0, 0, -0.06]),
      part('cutting_edge', 'blade', 'wedge', 'STEEL_BLADE', 0.16, 760, [0.28, 0.78, 0], [0.16, 0.40, 0.03], [0, 0, -0.06]),
      part('collar', 'trim', 'torus', 'GOLD_TRIM', 0.08, 380, [0, 0.62, 0], [0.09, 0.09, 0.09], [1.5708, 0, 0]),
      part('ember_core', 'glow_core', 'sphere', 'RUNE_GLOW', 0.10, 380, [0.02, 0.78, 0.045], [0.11, 0.11, 0.05], [0, 0, 0]),
    ],
    glowCores: [glowCore('ember_core', '#ff5a1f', 2.6, 0.55, 0.85)],
  },
  {
    id: 'frost_scythe',
    mainIds: [], viewerCandidateId: null, viewerStatus: 'unmapped_no_main_or_viewer',
    viewerRegistered: false, preview: true, frameVerified: false,
    nameKo: '서리 낫',
    kind: 'scythe',
    hands: 2,
    suppressShield: true,
    socket: PRIMARY_SOCKET,
    sockets: [PRIMARY_SOCKET],
    socketPolicy: 'two_hand_main_shield_suppressed',
    coordinateFrame: frame([-0.08, -0.85, -0.05], [0.85, 1.05, 0.05]),
    triangleBudget: 4600,
    totalTriangles: 3920,
    parts: [
      part('snath', 'handle', 'cylinder', 'PINE_WOOD', 0.32, 680, [0, 0.10, 0], [0.04, 1.85, 0.04], [0, 0, 0.03]),
      part('grip_wrap', 'grip', 'cylinder', 'LEATHER_WORN', 0.10, 400, [0, -0.18, 0], [0.05, 0.38, 0.05], [0, 0, 0.03]),
      part('blade', 'blade', 'wedge', 'STEEL_BLADE', 0.30, 1240, [0.42, 0.96, 0], [0.86, 0.16, 0.025], [0, 0, -0.22]),
      part('blade_spine', 'head', 'box', 'DARK_IRON', 0.12, 620, [0.36, 1.02, 0], [0.72, 0.05, 0.045], [0, 0, -0.22]),
      part('ferrule', 'trim', 'cylinder', 'GOLD_TRIM', 0.06, 340, [0, 0.92, 0], [0.065, 0.12, 0.065], [0, 0, 0.03]),
      part('frost_core', 'glow_core', 'sphere', 'RUNE_GLOW', 0.10, 640, [0.05, 0.94, 0.04], [0.10, 0.10, 0.05], [0, 0, 0]),
    ],
    glowCores: [glowCore('frost_core', '#7fd8ff', 2.2, 0.50, 0.75)],
  },
  {
    id: 'holy_light_mace',
    mainIds: [], viewerCandidateId: null, viewerStatus: 'unmapped_no_main_or_viewer',
    viewerRegistered: false, preview: true, frameVerified: false,
    nameKo: '성광 철퇴',
    kind: 'mace',
    hands: 1,
    suppressShield: false,
    socket: PRIMARY_SOCKET,
    sockets: [PRIMARY_SOCKET],
    socketPolicy: 'single_hand_main',
    coordinateFrame: frame([-0.16, -0.28, -0.16], [0.16, 0.72, 0.16]),
    triangleBudget: 3800,
    totalTriangles: 3180,
    parts: [
      part('handle', 'handle', 'cylinder', 'PINE_WOOD', 0.22, 520, [0, 0.10, 0], [0.042, 0.62, 0.042], [0, 0, 0]),
      part('grip_wrap', 'grip', 'cylinder', 'LEATHER_WORN', 0.12, 400, [0, -0.06, 0], [0.052, 0.26, 0.052], [0, 0, 0]),
      part('shaft_core', 'shaft', 'cylinder', 'DARK_IRON', 0.14, 480, [0, 0.36, 0], [0.035, 0.30, 0.035], [0, 0, 0]),
      part('flanged_head', 'head', 'prism', 'GOLD_TRIM', 0.28, 980, [0, 0.60, 0], [0.30, 0.26, 0.30], [0, 0.3927, 0]),
      part('head_stone', 'head', 'sphere', 'ANCIENT_STONE', 0.12, 460, [0, 0.60, 0], [0.17, 0.20, 0.17], [0, 0, 0]),
      part('holy_core', 'glow_core', 'sphere', 'RUNE_GLOW', 0.12, 340, [0, 0.60, 0.10], [0.09, 0.09, 0.05], [0, 0, 0]),
    ],
    glowCores: [glowCore('holy_core', '#ffe9a3', 2.8, 0.48, 0.80)],
  },
  {
    id: 'dark_crossbow',
    mainIds: ['w_crossbow'], viewerCandidateId: null, viewerStatus: 'unmapped_bow_is_not_crossbow',
    viewerRegistered: false, preview: true, frameVerified: false,
    nameKo: '암흑 석궁',
    kind: 'crossbow',
    hands: 2,
    suppressShield: true,
    socket: PRIMARY_SOCKET,
    sockets: [PRIMARY_SOCKET],
    socketPolicy: 'two_hand_main_shield_suppressed',
    coordinateFrame: frame([-0.46, -0.22, -0.55], [0.46, 0.20, 0.42]),
    triangleBudget: 5200,
    totalTriangles: 4480,
    parts: [
      part('stock', 'body', 'box', 'PINE_WOOD', 0.30, 880, [0, 0.02, -0.05], [0.09, 0.13, 0.92], [0, 0, 0]),
      part('grip', 'grip', 'box', 'LEATHER_WORN', 0.10, 420, [0, -0.10, -0.22], [0.055, 0.20, 0.07], [0.35, 0, 0]),
      part('limb_left', 'limb', 'wedge', 'DARK_IRON', 0.14, 720, [-0.26, 0.06, 0.34], [0.46, 0.05, 0.07], [0, 0.18, 0]),
      part('limb_right', 'limb', 'wedge', 'DARK_IRON', 0.14, 720, [0.26, 0.06, 0.34], [0.46, 0.05, 0.07], [0, -0.18, 0]),
      part('bolt', 'projectile', 'cylinder', 'STEEL_BLADE', 0.12, 560, [0, 0.10, 0.08], [0.022, 0.022, 0.66], [1.5708, 0, 0]),
      part('stirrup', 'trim', 'torus', 'GOLD_TRIM', 0.08, 440, [0, -0.02, 0.42], [0.14, 0.14, 0.03], [0, 0, 0]),
      part('sight_core', 'glow_core', 'sphere', 'RUNE_GLOW', 0.12, 740, [0, 0.14, -0.34], [0.06, 0.06, 0.06], [0, 0, 0]),
    ],
    glowCores: [glowCore('sight_core', '#b06bff', 2.0, 0.38, 0.65)],
  },
  {
    id: 'lightning_staff',
    mainIds: [], viewerCandidateId: 'rune_staff', viewerStatus: 'candidate_preview',
    viewerRegistered: false, preview: true, frameVerified: false,
    nameKo: '번개 지팡이',
    kind: 'staff',
    hands: 1,
    suppressShield: false,
    socket: PRIMARY_SOCKET,
    sockets: [PRIMARY_SOCKET],
    socketPolicy: 'single_hand_main',
    coordinateFrame: frame([-0.14, -0.95, -0.14], [0.14, 1.05, 0.14]),
    triangleBudget: 4400,
    totalTriangles: 3740,
    parts: [
      part('shaft', 'handle', 'cylinder', 'PINE_WOOD', 0.34, 720, [0, 0.05, 0], [0.038, 1.95, 0.038], [0, 0, 0]),
      part('grip_wrap', 'grip', 'cylinder', 'LEATHER_WORN', 0.10, 400, [0, -0.05, 0], [0.048, 0.34, 0.048], [0, 0, 0]),
      part('prong_left', 'head', 'cone', 'GOLD_TRIM', 0.12, 560, [-0.09, 0.98, 0], [0.05, 0.26, 0.05], [0, 0, 0.35]),
      part('prong_right', 'head', 'cone', 'GOLD_TRIM', 0.12, 560, [0.09, 0.98, 0], [0.05, 0.26, 0.05], [0, 0, -0.35]),
      part('orb_housing', 'head', 'torus', 'ANCIENT_STONE', 0.12, 620, [0, 0.94, 0], [0.20, 0.20, 0.05], [0, 0, 0]),
      part('ferrule', 'trim', 'cylinder', 'DARK_IRON', 0.08, 340, [0, -0.90, 0], [0.055, 0.12, 0.055], [0, 0, 0]),
      part('storm_core', 'glow_core', 'sphere', 'RUNE_GLOW', 0.12, 540, [0, 0.94, 0], [0.13, 0.13, 0.13], [0, 0, 0]),
    ],
    glowCores: [glowCore('storm_core', '#ffe14d', 3.0, 0.58, 0.90)],
  },
  {
    id: 'blood_pact_twin_swords',
    mainIds: [], viewerCandidateId: 'shadow_daggers', viewerStatus: 'candidate_preview',
    viewerRegistered: false, preview: true, frameVerified: false,
    nameKo: '혈맹 쌍검',
    kind: 'twin_swords',
    hands: 2,
    suppressShield: true,
    socket: PRIMARY_SOCKET,
    sockets: [PRIMARY_SOCKET, OFFHAND_SOCKET],
    socketPolicy: 'dual_wield_both_hands_shield_suppressed',
    coordinateFrame: frame([-0.09, -0.24, -0.04], [0.09, 0.98, 0.04]),
    triangleBudget: 5600,
    totalTriangles: 4880,
    parts: [
      part('main_blade', 'blade', 'wedge', 'STEEL_BLADE', 0.24, 980, [0, 0.52, 0], [0.055, 0.92, 0.018], [0, 0, 0], PRIMARY_SOCKET, false),
      part('main_guard', 'guard', 'box', 'DARK_IRON', 0.07, 380, [0, 0.07, 0], [0.17, 0.035, 0.045], [0, 0, 0], PRIMARY_SOCKET, false),
      part('main_grip', 'grip', 'cylinder', 'LEATHER_WORN', 0.07, 360, [0, -0.05, 0], [0.04, 0.22, 0.04], [0, 0, 0], PRIMARY_SOCKET, false),
      part('main_pommel', 'trim', 'sphere', 'GOLD_TRIM', 0.04, 300, [0, -0.19, 0], [0.055, 0.055, 0.055], [0, 0, 0], PRIMARY_SOCKET, false),
      part('main_core', 'glow_core', 'sphere', 'RUNE_GLOW', 0.08, 420, [0, 0.07, 0.035], [0.05, 0.05, 0.03], [0, 0, 0], PRIMARY_SOCKET, false),
      part('off_blade', 'blade', 'wedge', 'STEEL_BLADE', 0.24, 980, [0, 0.52, 0], [0.055, 0.92, 0.018], [0, 0, 0], OFFHAND_SOCKET, true),
      part('off_guard', 'guard', 'box', 'DARK_IRON', 0.07, 380, [0, 0.07, 0], [0.17, 0.035, 0.045], [0, 0, 0], OFFHAND_SOCKET, true),
      part('off_grip', 'grip', 'cylinder', 'LEATHER_WORN', 0.07, 360, [0, -0.05, 0], [0.04, 0.22, 0.04], [0, 0, 0], OFFHAND_SOCKET, true),
      part('off_pommel', 'trim', 'sphere', 'GOLD_TRIM', 0.04, 300, [0, -0.19, 0], [0.055, 0.055, 0.055], [0, 0, 0], OFFHAND_SOCKET, true),
      part('off_core', 'glow_core', 'sphere', 'RUNE_GLOW', 0.08, 420, [0, 0.07, 0.035], [0.05, 0.05, 0.03], [0, 0, 0], OFFHAND_SOCKET, true),
    ],
    glowCores: [
      glowCore('main_core', '#ff2e4d', 2.4, 0.42, 0.78),
      glowCore('off_core', '#ff2e4d', 2.4, 0.42, 0.78),
    ],
  },
];

export const WEAPON_IDS = Object.freeze(WEAPON_DEFS.map((w) => w.id));

// -------------------------------------------------------------- validation

const WEAPON_KEYS = Object.freeze([
  'id', 'mainIds', 'viewerCandidateId', 'viewerStatus', 'viewerRegistered',
  'preview', 'frameVerified',
  'nameKo', 'kind', 'hands', 'suppressShield', 'socket', 'sockets',
  'socketPolicy', 'coordinateFrame', 'triangleBudget', 'totalTriangles',
  'parts', 'glowCores',
]);
const PART_KEYS = Object.freeze([
  'id', 'role', 'shape', 'materialCode', 'ratio', 'triangles', 'position',
  'size', 'rotationEuler', 'parentSocket', 'rigid', 'mirror',
]);
const FRAME_KEYS = Object.freeze([
  'origin', 'upAxis', 'forwardAxis', 'units', 'gripPoint', 'bounds', 'floorOffsetY',
]);
const GLOW_KEYS = Object.freeze(['partId', 'materialCode', 'color', 'emissiveIntensity', 'aura']);
const AURA_KEYS = Object.freeze(['blending', 'color', 'radius', 'intensity']);

function checkExactKeys(entries, allowed, path, details) {
  for (const key of [...entries.keys()].sort()) {
    if (PBR_KEYS.includes(key)) details.push(`${path}.${key}: PBR value copy forbidden, use materialCode`);
    else if (!allowed.includes(key)) details.push(`${path}.${key}: unknown key`);
  }
  for (const key of allowed) {
    if (!entries.has(key)) details.push(`${path}.${key}: missing`);
  }
}

function validatePart(raw, path, weaponSockets, details) {
  const entries = readPlainEntries(raw);
  if (!entries) { details.push(`${path}: not a plain object`); return null; }
  checkExactKeys(entries, PART_KEYS, path, details);
  const id = entries.get('id');
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) details.push(`${path}.id: invalid part id`);
  if (typeof entries.get('role') !== 'string' || entries.get('role') === '') {
    details.push(`${path}.role: missing role`);
  }
  if (!SHAPES.includes(entries.get('shape'))) details.push(`${path}.shape: unknown shape`);
  if (!MATERIAL_CODES.includes(entries.get('materialCode'))) {
    details.push(`${path}.materialCode: unregistered material code`);
  }
  const ratio = entries.get('ratio');
  if (!isFiniteNumber(ratio) || ratio <= 0 || ratio > 1) details.push(`${path}.ratio: out of range (0, 1]`);
  const triangles = entries.get('triangles');
  if (!Number.isInteger(triangles) || triangles <= 0) details.push(`${path}.triangles: not a positive integer`);
  if (!readVec3(entries.get('position'))) details.push(`${path}.position: not a finite vec3`);
  const size = readVec3(entries.get('size'));
  if (!size || size.some((v) => v <= 0)) details.push(`${path}.size: not a positive vec3`);
  if (!readVec3(entries.get('rotationEuler'))) details.push(`${path}.rotationEuler: not a finite vec3`);
  if (!weaponSockets.includes(entries.get('parentSocket'))) {
    details.push(`${path}.parentSocket: not one of weapon sockets`);
  }
  if (entries.get('rigid') !== true) details.push(`${path}.rigid: socket child mesh must be rigid`);
  if (typeof entries.get('mirror') !== 'boolean') details.push(`${path}.mirror: not a boolean`);
  return { id, ratio, triangles };
}

function validateGlowCore(raw, path, partIds, details) {
  const entries = readPlainEntries(raw);
  if (!entries) { details.push(`${path}: not a plain object`); return; }
  checkExactKeys(entries, GLOW_KEYS, path, details);
  if (!partIds.has(entries.get('partId'))) details.push(`${path}.partId: glow core part not found`);
  if (entries.get('materialCode') !== 'RUNE_GLOW') {
    details.push(`${path}.materialCode: glow core must use RUNE_GLOW`);
  }
  if (typeof entries.get('color') !== 'string' || !COLOR_PATTERN.test(entries.get('color'))) {
    details.push(`${path}.color: not a #rrggbb color`);
  }
  const intensity = entries.get('emissiveIntensity');
  if (!isFiniteNumber(intensity) || intensity <= 0 || intensity > 4) {
    details.push(`${path}.emissiveIntensity: out of range (0, 4]`);
  }
  const aura = readPlainEntries(entries.get('aura'));
  if (!aura) { details.push(`${path}.aura: not a plain object`); return; }
  checkExactKeys(aura, AURA_KEYS, `${path}.aura`, details);
  if (aura.get('blending') !== 'additive') details.push(`${path}.aura.blending: must be additive`);
  if (typeof aura.get('color') !== 'string' || !COLOR_PATTERN.test(aura.get('color'))) {
    details.push(`${path}.aura.color: not a #rrggbb color`);
  }
  const radius = aura.get('radius');
  if (!isFiniteNumber(radius) || radius <= 0 || radius > 2) details.push(`${path}.aura.radius: out of range (0, 2]`);
  const auraIntensity = aura.get('intensity');
  if (!isFiniteNumber(auraIntensity) || auraIntensity < 0 || auraIntensity > 1) {
    details.push(`${path}.aura.intensity: out of range [0, 1]`);
  }
}

function validateFrame(raw, path, details) {
  const entries = readPlainEntries(raw);
  if (!entries) { details.push(`${path}: not a plain object`); return; }
  checkExactKeys(entries, FRAME_KEYS, path, details);
  if (entries.get('origin') !== 'grip_center') details.push(`${path}.origin: must be grip_center`);
  if (entries.get('upAxis') !== '+Y') details.push(`${path}.upAxis: must be +Y`);
  if (entries.get('forwardAxis') !== '+Z') details.push(`${path}.forwardAxis: must be +Z`);
  if (entries.get('units') !== 'meters') details.push(`${path}.units: must be meters`);
  const grip = readVec3(entries.get('gripPoint'));
  if (!grip || grip.some((v) => v !== 0)) details.push(`${path}.gripPoint: must be [0, 0, 0]`);
  const bounds = readPlainEntries(entries.get('bounds'));
  if (!bounds) { details.push(`${path}.bounds: not a plain object`); return; }
  checkExactKeys(bounds, ['min', 'max'], `${path}.bounds`, details);
  const min = readVec3(bounds.get('min'));
  const max = readVec3(bounds.get('max'));
  if (!min || !max || min.some((v, i) => v >= max[i])) {
    details.push(`${path}.bounds: min must be below max on every axis`);
    return;
  }
  if (min[1] > 0 || max[1] < 0) details.push(`${path}.bounds: grip origin must lie within Y bounds`);
  const floorOffsetY = entries.get('floorOffsetY');
  if (!isFiniteNumber(floorOffsetY) || Math.abs(floorOffsetY - (-min[1])) > 1e-9) {
    details.push(`${path}.floorOffsetY: must equal -bounds.min[1] (floor origin)`);
  }
}

// 무기 정의 1건 검증. 오염/불일치면 ok:false + details (예외 없음, fail-closed).
export function validateWeapon(def) {
  const details = [];
  const entries = readPlainEntries(def);
  if (!entries) return fail('invalid_weapon', ['weapon: not a plain object']);
  checkExactKeys(entries, WEAPON_KEYS, 'weapon', details);

  const id = entries.get('id');
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) details.push('weapon.id: invalid id');
  if (typeof entries.get('nameKo') !== 'string' || entries.get('nameKo').trim() === '') {
    details.push('weapon.nameKo: missing name');
  }
  if (typeof entries.get('kind') !== 'string' || !ID_PATTERN.test(entries.get('kind'))) {
    details.push('weapon.kind: invalid kind');
  }

  const mainIds = readPlainArray(entries.get('mainIds'));
  if (!mainIds || mainIds.some((m) => typeof m !== 'string' || !ID_PATTERN.test(m))) {
    details.push('weapon.mainIds: main equipment id array required');
  }
  const viewerCandidateId = entries.get('viewerCandidateId');
  if (viewerCandidateId !== null && !VIEWER_WEAPON_CANDIDATES.includes(viewerCandidateId)) {
    details.push('weapon.viewerCandidateId: not a 39_items viewer candidate');
  }
  if (entries.get('viewerRegistered') !== false) {
    details.push('weapon.viewerRegistered: must be false until registered in 39_items');
  }
  if (entries.get('preview') !== true || entries.get('frameVerified') !== false) {
    details.push('weapon.preview: must stay preview with frameVerified:false');
  }
  const hands = entries.get('hands');
  if (hands !== 1 && hands !== 2) details.push('weapon.hands: must be 1 or 2');
  const suppressShield = entries.get('suppressShield');
  if (typeof suppressShield !== 'boolean') {
    details.push('weapon.suppressShield: must be a boolean');
  } else if ((hands === 1 || hands === 2) && suppressShield !== (hands === 2)) {
    details.push('weapon.suppressShield: two-handed weapons must suppress shield, one-handed must not');
  }

  if (entries.get('socket') !== PRIMARY_SOCKET) {
    details.push(`weapon.socket: primary socket must be ${PRIMARY_SOCKET}`);
  }
  const sockets = readPlainArray(entries.get('sockets'));
  const policy = entries.get('socketPolicy');
  if (!SOCKET_POLICIES.includes(policy)) details.push('weapon.socketPolicy: unknown policy');
  if (!sockets || sockets.some((s) => !SOCKETS.includes(s))
    || new Set(sockets).size !== sockets.length || sockets[0] !== PRIMARY_SOCKET) {
    details.push('weapon.sockets: invalid socket list');
  } else if (policy === 'single_hand_main') {
    if (hands !== 1 || sockets.length !== 1) details.push('weapon.socketPolicy: single_hand_main requires hands:1 and one socket');
  } else if (policy === 'two_hand_main_shield_suppressed') {
    if (hands !== 2 || sockets.length !== 1) details.push('weapon.socketPolicy: two-hand requires hands:2 and one socket');
  } else if (policy === 'dual_wield_both_hands_shield_suppressed') {
    if (hands !== 2 || sockets.length !== 2 || sockets[1] !== OFFHAND_SOCKET) {
      details.push(`weapon.socketPolicy: dual wield requires hands:2 and [${PRIMARY_SOCKET}, ${OFFHAND_SOCKET}]`);
    }
  }

  validateFrame(entries.get('coordinateFrame'), 'weapon.coordinateFrame', details);

  const budget = entries.get('triangleBudget');
  if (!Number.isInteger(budget) || budget <= 0 || budget > TRIANGLE_BUDGET_CAP) {
    details.push(`weapon.triangleBudget: out of range (0, ${TRIANGLE_BUDGET_CAP}]`);
  }
  const total = entries.get('totalTriangles');
  if (!Number.isInteger(total) || total <= 0) details.push('weapon.totalTriangles: not a positive integer');

  const parts = readPlainArray(entries.get('parts'));
  const partIds = new Set();
  let ratioSum = 0;
  let triangleSum = 0;
  if (!parts || parts.length === 0 || parts.length > MAX_PARTS_PER_WEAPON) {
    details.push(`weapon.parts: must be 1..${MAX_PARTS_PER_WEAPON} parts`);
  } else {
    const weaponSockets = sockets && sockets.every((s) => SOCKETS.includes(s)) ? sockets : [PRIMARY_SOCKET];
    parts.forEach((rawPart, i) => {
      const checked = validatePart(rawPart, `weapon.parts[${i}]`, weaponSockets, details);
      if (!checked) return;
      if (typeof checked.id === 'string') {
        if (partIds.has(checked.id)) details.push(`weapon.parts[${i}].id: duplicate part id`);
        partIds.add(checked.id);
      }
      if (isFiniteNumber(checked.ratio)) ratioSum += checked.ratio;
      if (Number.isInteger(checked.triangles)) triangleSum += checked.triangles;
    });
    if (Math.abs(ratioSum - 1) > RATIO_SUM_TOLERANCE) {
      details.push(`weapon.parts: ratio sum must be 1 (got ${ratioSum})`);
    }
    if (Number.isInteger(total) && triangleSum !== total) {
      details.push(`weapon.totalTriangles: must equal parts triangle sum ${triangleSum}`);
    }
    if (Number.isInteger(budget) && triangleSum > budget) {
      details.push(`weapon.triangleBudget: exceeded (${triangleSum} > ${budget})`);
    }
    // 쌍검: 양쪽 소켓 모두에 파츠가 있어야 하고 보조검 파츠는 mirror여야 한다.
    if (policy === 'dual_wield_both_hands_shield_suppressed') {
      const partEntries = parts.map((p) => readPlainEntries(p)).filter(Boolean);
      for (const socket of [PRIMARY_SOCKET, OFFHAND_SOCKET]) {
        if (!partEntries.some((e) => e.get('parentSocket') === socket)) {
          details.push(`weapon.parts: dual wield needs parts on ${socket}`);
        }
      }
      for (const e of partEntries) {
        if (e.get('parentSocket') === OFFHAND_SOCKET && e.get('mirror') !== true) {
          details.push('weapon.parts: offhand parts must be mirror:true');
        }
        if (e.get('parentSocket') === PRIMARY_SOCKET && e.get('mirror') !== false) {
          details.push('weapon.parts: main-hand parts must be mirror:false');
        }
      }
    }
  }

  const glowCores = readPlainArray(entries.get('glowCores'));
  if (!glowCores || glowCores.length === 0) {
    details.push('weapon.glowCores: at least one glow core required');
  } else {
    glowCores.forEach((rawCore, i) => validateGlowCore(rawCore, `weapon.glowCores[${i}]`, partIds, details));
    if (policy === 'dual_wield_both_hands_shield_suppressed' && glowCores.length < 2) {
      details.push('weapon.glowCores: dual wield needs a glow core per blade');
    }
  }

  if (details.length > 0) return fail('invalid_weapon', details);
  return deepCopyFreeze({ ok: true, id, hands, totalTriangles: total, triangleBudget: budget });
}

// 팩 전체 검증. 인자가 없으면 내장 6종, 배열이면 그 목록(중복 id 포함)을 검증한다.
export function validatePack(defs) {
  const list = defs === undefined ? WEAPON_DEFS : readPlainArray(defs);
  if (!list || list.length === 0) return fail('invalid_pack', ['pack: must be a non-empty array']);
  const details = [];
  const seen = new Set();
  list.forEach((def, i) => {
    const result = validateWeapon(def);
    if (!result.ok) {
      for (const d of result.details) details.push(`pack[${i}]: ${d}`);
      return;
    }
    if (seen.has(result.id)) details.push(`pack[${i}]: duplicate id ${result.id}`);
    seen.add(result.id);
  });
  if (details.length > 0) return fail('invalid_pack', details);
  return deepCopyFreeze({ ok: true, count: list.length, ids: [...seen] });
}

// ------------------------------------------------------------------ access

export function listWeapons() {
  return deepCopyFreeze({
    ok: true,
    packId: PACK_ID,
    engineVersion: ENGINE_VERSION,
    renderVerified: RENDER_VERIFIED,
    preview: true, registerable: false, verification: VERIFICATION_LEVELS,
    weapons: WEAPON_DEFS.map((w) => ({
      id: w.id, mainIds: [...w.mainIds], viewerCandidateId: w.viewerCandidateId,
      viewerStatus: w.viewerStatus, viewerRegistered: false, preview: true,
      nameKo: w.nameKo, kind: w.kind, hands: w.hands,
      suppressShield: w.suppressShield, socket: w.socket,
      sockets: [...w.sockets], socketPolicy: w.socketPolicy,
      totalTriangles: w.totalTriangles, triangleBudget: w.triangleBudget,
    })),
  });
}

export function getWeapon(id) {
  if (typeof id !== 'string') return fail('unknown_weapon_id');
  const def = WEAPON_DEFS.find((w) => w.id === id);
  if (!def) return fail('unknown_weapon_id');
  return deepCopyFreeze({ ok: true, renderVerified: RENDER_VERIFIED, preview: true, registerable: false, verification: VERIFICATION_LEVELS, weapon: def });
}

// 프리뷰 카탈로그 { [id]: entry }: 39_items 에 등록되지 않아
// V4.setEquip(sock, id) 로 장착할 수 없다(registerable:false).
// 인자로 외부 정의를 주면 검증 통과분만 등록하고, 하나라도 실패하면 전체 거부.
export function buildSetEquipCatalog(defs) {
  const list = defs === undefined ? WEAPON_DEFS : readPlainArray(defs);
  if (!list) return fail('invalid_pack', ['pack: must be an array']);
  const checked = validatePack(list);
  if (!checked.ok) return checked;
  const catalog = {};
  for (const def of list) {
    catalog[def.id] = {
      id: def.id,
      mainIds: def.mainIds, viewerCandidateId: def.viewerCandidateId,
      viewerStatus: def.viewerStatus, viewerRegistered: false,
      preview: true, registerable: false, frameVerified: false,
      nameKo: def.nameKo,
      kind: def.kind,
      slot: 'weapon',
      hands: def.hands,
      suppressShield: def.suppressShield,
      socket: def.socket,
      sockets: def.sockets,
      socketPolicy: def.socketPolicy,
      coordinateFrame: def.coordinateFrame,
      triangleBudget: def.triangleBudget,
      totalTriangles: def.totalTriangles,
      parts: def.parts,
      glowCores: def.glowCores,
    };
  }
  return deepCopyFreeze({
    ok: true,
    packId: PACK_ID,
    engineVersion: ENGINE_VERSION,
    renderVerified: RENDER_VERIFIED,
    preview: true, registerable: false, verification: VERIFICATION_LEVELS,
    catalog,
  });
}
