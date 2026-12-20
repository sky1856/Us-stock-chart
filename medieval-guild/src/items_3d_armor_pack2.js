// items_3d_armor_pack2.js — GG3: 《다크 솔트》 추가 방어구 파츠 팩 2 (MUSE)
// 엔진 v4.2 5소켓 기준. 추가 투구 4종 + 견갑 4종(좌/우 쌍) + 방패 3종 정의만 제공한다.
// 순수 ES module: 브라우저 전역·난수·타이머·네트워크를 쓰지 않고 결정론적으로 동작한다.
// 재질은 EE2 재질 코드 문자열로만 참조한다. PBR 수치(roughness 등)는 이 파일에
// 복제하지 않으며, 그런 필드가 입력에 섞이면 검증기가 거부한다(단일 출처 = EE2).
// DOT 검수 7860921181 반영: gg3_* id 는 39_items.js 실제 등록 id 가 아니고
// 본편 DUNGEON_GEAR id 와도 다르므로 전 파츠 preview:true, mainVerified:false 다.
// 각 파츠에 mainIds/viewerCandidateId/viewerStatus 를 붙여 본편→뷰어 후보를
// 명시하고, 대응 후보가 없으면 viewerCandidateId:null 로 fail-closed 한다.
// 실제 3D 렌더·실기기 표시는 이 모듈에서 검증하지 않았다(renderVerified:false).

export const PACK_ID = 'gg3_armor_pack2';
export const ENGINE_VERSION = '4.2';
export const RENDER_VERIFIED = false;
export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinitionChecked: true, assetPresentAtBase: false,
  loadVerified: false, equipVerified: false,
  judgementVerified: false, renderVerified: false,
});
// 실제 뷰어 후보 (39_items.js): 투구/견갑/방패.
export const VIEWER_CANDIDATES = Object.freeze({
  helmet: Object.freeze(['crown_helm', 'hood_mask', 'frost_circlet']),
  pauldron: Object.freeze(['dragon_pauldron', 'gold_pauldron', 'obsidian_pauldron']),
  shield: Object.freeze(['gold_kite_shield', 'thorn_round_shield']),
});
export const SOCKET_PARENT_JOINTS = Object.freeze({
  HelmetSocket: 'Head', L_PauldronSocket: 'L_Shoulder',
  R_PauldronSocket: 'R_Shoulder', L_ShieldSocket: 'L_Hand',
});

// 엔진 v4.2 고정 소켓 5종 (이름 변경 금지: 엔진 본 노드명과 1:1)
export const SOCKETS = Object.freeze([
  'HelmetSocket',
  'L_PauldronSocket',
  'R_PauldronSocket',
  'R_SwordSocket',
  'L_ShieldSocket',
]);

// 카테고리 → 허용 소켓. 이 표 밖의 배정은 소켓 불일치로 fail-closed 거부한다.
// (예: 투구를 L_ShieldSocket에 배정하면 거부. R_SwordSocket은 이 팩 범위 밖이다.)
export const CATEGORY_SOCKETS = Object.freeze({
  helmet: Object.freeze(['HelmetSocket']),
  pauldron: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  shield: Object.freeze(['L_ShieldSocket']),
});
export const CATEGORIES = Object.freeze(Object.keys(CATEGORY_SOCKETS));

// EE2(material_code_registry) 표준 재질 코드 8종 — 문자열 참조만 허용한다.
export const EE2_MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD',
  'DARK_IRON', 'GOLD_TRIM', 'RUNE_GLOW', 'LEATHER_WORN',
]);

// 삼각형 예산(상한). 견갑은 한쪽 기준이며 쌍 합계는 2배를 넘을 수 없다.
export const TRIANGLE_BUDGETS = Object.freeze({
  helmet: 1800,
  pauldronPerSide: 900,
  pauldronPair: 1800,
  shield: 1400,
  packTotal: 1800 * 4 + 1800 * 4 + 1400 * 3, // 18600
});

// 견갑 좌/우 쌍 정책 (명시):
//  - 견갑 1종 = 좌(L_PauldronSocket)+우(R_PauldronSocket) 한 쌍이 한 단위다.
//  - 한쪽만 있는 정의·장착은 허용하지 않는다(missingSide:'fail_closed').
//  - 우측은 좌측의 거울상(mirrorX)이며 삼각형 예산·재질 구성이 좌우 동일하다.
//  - 발광/오라 출처 태그는 쌍 전체에 1개만 붙인다(좌우 각각 세면 중복 가산되므로 금지).
export const PAULDRON_PAIR_POLICY = Object.freeze({
  unit: 'pair',
  sides: Object.freeze(['left', 'right']),
  sideSockets: Object.freeze({ left: 'L_PauldronSocket', right: 'R_PauldronSocket' }),
  pairRequired: true,
  singleSideAllowed: false,
  missingSide: 'fail_closed',
  mirrorPolicy: 'right_is_mirror_x_of_left',
  budgetPolicy: 'per_side_equal_pair_double',
  glowPolicy: 'one_source_tag_per_pair',
});

// 방패 단계 정책: 본편 저장 슬롯·손 수 연결이 끝나기 전에는 프리뷰 전용이다.
export const SHIELD_STAGE_POLICY = Object.freeze({
  socket: 'L_ShieldSocket',
  scope: 'engine_preview_only',
  preview: true,
  mainVerified: false,
  mainSaveConnected: false,
  handRigConnected: false,
  promotionRule: 'main_save_and_hand_rig_and_render_verified_then_promote',
});

// 발광/오라 중복 가산 방지 정책:
//  - 모든 발광은 고유 sourceTag(gg3:<id>:glow)를 가진다. 태그 없는 발광은 거부.
//  - 같은 태그는 몇 번 선택돼도 1회만 합산한다(collectGlowSources가 dedupe).
//  - 서로 다른 파츠가 같은 태그를 공유하면 카탈로그 검증에서 거부한다.
export const GLOW_DEDUPE_POLICY = Object.freeze({
  sourceTagRequired: true,
  sourceTagPattern: 'gg3:<part_id>:glow',
  duplicateSelection: 'count_once',
  sharedTagAcrossParts: 'reject',
  pauldronPair: 'one_tag_per_pair_not_per_side',
});

// ------------------------------------------------------------ 내부 유틸

const FORBIDDEN_PBR_KEYS = Object.freeze([
  'roughness', 'metalness', 'wetMask', 'aoStrength', 'rimPower', 'pbr',
]);
const POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch { return false; }
}

// accessor·심볼 키·비열거 키·오염 키가 있으면 null (fail-closed).
function readPlainEntries(value) {
  if (!isPlainObject(value)) return null;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    const names = Object.getOwnPropertyNames(value);
    const keys = Object.keys(value);
    if (names.length !== keys.length) return null;
    const entries = new Map();
    for (const key of keys) {
      if (POLLUTION_KEYS.has(key)) return null;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) return null;
      entries.set(key, desc.value);
    }
    return entries;
  } catch { return null; }
}

function isCleanArray(value) {
  if (!Array.isArray(value)) return false;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return false;
    const names = Object.getOwnPropertyNames(value);
    // 허용: 인덱스 + length 만
    if (names.length !== value.length + 1) return false;
    for (let i = 0; i < value.length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(value, String(i));
      if (!desc || !('value' in desc)) return false;
    }
    return true;
  } catch { return false; }
}

function deepCopyFreeze(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(deepCopyFreeze));
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value)) out[key] = deepCopyFreeze(value[key]);
    return Object.freeze(out);
  }
  return value;
}

function fail(reason, details) {
  return Object.freeze({ ok: false, reason, details: Object.freeze([...details]) });
}

function isFiniteVec3(v) {
  return isCleanArray(v) && v.length === 3
    && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}

// ------------------------------------------------------------ 파츠 정의
// 공통 규약:
//  - localOrigin:'socket_anchor' — 파츠 로컬 원점은 소켓 앵커에 맞춘다.
//  - floorOrigin — 프리뷰/진열 배치 시 바운딩 박스 바닥(minY)을 y=0에 둔다.
//    소켓 정렬과 바닥 원점은 별개 축이며 둘 다 명시한다.
//  - materials[].materialCode — EE2 코드 문자열만. PBR 수치는 EE2가 단일 출처.
//  - glow.sourceTag — 발광이 없으면 kind:'none', intensity:0, 태그는 그래도 고유하게
//    유지해(합산 0) 나중에 발광을 켜도 출처가 겹치지 않는다.

function helmet(id, nameKo, shape, triangles, bounds, offset, materials, glow) {
  return {
    id, nameKo, category: 'helmet', slot: 'helmet',
    sockets: ['HelmetSocket'],
    shape,
    alignment: { localOrigin: 'socket_anchor', socket: 'HelmetSocket', offset, rotationDeg: [0, 0, 0], scale: 1 },
    floorOrigin: { previewOrigin: 'floor_center', minY: 0, bounds },
    geometry: { triangleEstimate: triangles, triangleBudget: TRIANGLE_BUDGETS.helmet },
    materials,
    glow: { sourceTag: `gg3:${id}:glow`, ...glow },
    preview: false, mainVerified: false, renderVerified: false,
  };
}

function pauldron(id, nameKo, shape, perSideTriangles, bounds, offset, materials, glow) {
  const side = (sideName, socket, sign) => ({
    side: sideName,
    socket,
    mirrorX: sideName === 'right',
    alignment: {
      localOrigin: 'socket_anchor', socket,
      offset: [offset[0] * sign, offset[1], offset[2]],
      rotationDeg: [0, 0, 0], scale: 1,
    },
    floorOrigin: { previewOrigin: 'floor_center', minY: 0, bounds },
    geometry: { triangleEstimate: perSideTriangles, triangleBudget: TRIANGLE_BUDGETS.pauldronPerSide },
    materials,
  });
  return {
    id, nameKo, category: 'pauldron', slot: 'armor',
    sockets: ['L_PauldronSocket', 'R_PauldronSocket'],
    shape,
    pairPolicy: 'pair_required_left_right',
    sides: [side('left', 'L_PauldronSocket', 1), side('right', 'R_PauldronSocket', -1)],
    geometry: {
      triangleEstimatePerSide: perSideTriangles,
      triangleEstimatePair: perSideTriangles * 2,
      triangleBudgetPerSide: TRIANGLE_BUDGETS.pauldronPerSide,
      triangleBudgetPair: TRIANGLE_BUDGETS.pauldronPair,
    },
    // 발광 태그는 쌍에 1개 (좌우 중복 가산 방지)
    glow: { sourceTag: `gg3:${id}:glow`, scope: 'pair', ...glow },
    preview: false, mainVerified: false, renderVerified: false,
  };
}

function shield(id, nameKo, shape, triangles, bounds, offset, materials, glow) {
  return {
    id, nameKo, category: 'shield', slot: 'shield',
    sockets: ['L_ShieldSocket'],
    shape,
    alignment: { localOrigin: 'socket_anchor', socket: 'L_ShieldSocket', offset, rotationDeg: [0, 0, 0], scale: 1 },
    floorOrigin: { previewOrigin: 'floor_center', minY: 0, bounds },
    geometry: { triangleEstimate: triangles, triangleBudget: TRIANGLE_BUDGETS.shield },
    materials,
    glow: { sourceTag: `gg3:${id}:glow`, ...glow },
    // 본편 저장·손 수 연결 전: 프리뷰 전용, 본편 검증 아님 (명시)
    preview: true, mainVerified: false, renderVerified: false,
    stage: 'engine_preview_only',
    mainSaveConnected: false, handRigConnected: false,
  };
}

const mat = (part, materialCode) => ({ part, materialCode });
const noGlow = { kind: 'none', intensity: 0 };
const runeGlow = (intensity) => ({ kind: 'rune', intensity });

const PARTS = [
  // ---- 투구 4종 (HelmetSocket)
  helmet('gg3_salt_crown_helm', '소금왕관 투구', 'crown_helm', 1420,
    [0.34, 0.42, 0.36], [0, 0.02, 0],
    [mat('shell', 'DARK_IRON'), mat('crown_trim', 'GOLD_TRIM'), mat('lining', 'LEATHER_WORN')],
    runeGlow(0.35)),
  helmet('gg3_ash_horn_helm', '잿빛 뿔투구', 'horned_helm', 1680,
    [0.58, 0.46, 0.38], [0, 0.03, 0],
    [mat('shell', 'DARK_IRON'), mat('horns', 'ANCIENT_STONE'), mat('lining', 'LEATHER_WORN')],
    noGlow),
  helmet('gg3_tide_guard_helm', '조수수호 투구', 'closed_helm', 1210,
    [0.32, 0.40, 0.35], [0, 0.01, 0],
    [mat('shell', 'STEEL_BLADE'), mat('crest', 'GOLD_TRIM'), mat('lining', 'LEATHER_WORN')],
    noGlow),
  helmet('gg3_rune_veil_helm', '룬베일 투구', 'veil_helm', 1540,
    [0.36, 0.48, 0.38], [0, 0.02, -0.01],
    [mat('shell', 'DARK_IRON'), mat('rune_inlay', 'RUNE_GLOW'), mat('veil', 'LEATHER_WORN')],
    runeGlow(0.6)),

  // ---- 견갑 4종 (좌/우 쌍: L_PauldronSocket + R_PauldronSocket)
  pauldron('gg3_salt_plate_pauldron', '소금판 견갑', 'layered_plate', 720,
    [0.30, 0.26, 0.32], [0.02, 0.01, 0],
    [mat('plates', 'DARK_IRON'), mat('rim', 'GOLD_TRIM'), mat('strap', 'LEATHER_WORN')],
    noGlow),
  pauldron('gg3_ash_spike_pauldron', '잿빛 가시 견갑', 'spiked_plate', 860,
    [0.34, 0.34, 0.34], [0.03, 0.02, 0],
    [mat('plates', 'DARK_IRON'), mat('spikes', 'STEEL_BLADE'), mat('strap', 'LEATHER_WORN')],
    noGlow),
  pauldron('gg3_tide_shell_pauldron', '조개껍질 견갑', 'shell_plate', 640,
    [0.30, 0.24, 0.30], [0.02, 0.01, 0],
    [mat('shell', 'ANCIENT_STONE'), mat('rim', 'STEEL_BLADE'), mat('strap', 'LEATHER_WORN')],
    runeGlow(0.25)),
  pauldron('gg3_rune_ward_pauldron', '룬수호 견갑', 'ward_plate', 790,
    [0.32, 0.28, 0.32], [0.02, 0.01, 0],
    [mat('plates', 'STEEL_BLADE'), mat('rune_inlay', 'RUNE_GLOW'), mat('strap', 'LEATHER_WORN')],
    runeGlow(0.5)),

  // ---- 방패 3종 (L_ShieldSocket, preview 전용)
  shield('gg3_salt_tower_shield', '소금탑 방패', 'tower_shield', 1180,
    [0.62, 1.18, 0.10], [0.04, 0, 0.06],
    [mat('face', 'DARK_IRON'), mat('boss_trim', 'GOLD_TRIM'), mat('core', 'PINE_WOOD'), mat('grip', 'LEATHER_WORN')],
    runeGlow(0.3)),
  shield('gg3_ash_round_shield', '잿빛 원방패', 'round_shield', 920,
    [0.72, 0.72, 0.09], [0.04, 0, 0.05],
    [mat('face', 'STEEL_BLADE'), mat('core', 'PINE_WOOD'), mat('grip', 'LEATHER_WORN')],
    noGlow),
  shield('gg3_tide_kite_shield', '조수 연방패', 'kite_shield', 1060,
    [0.56, 1.02, 0.09], [0.04, 0, 0.05],
    [mat('face', 'DARK_IRON'), mat('rune_inlay', 'RUNE_GLOW'), mat('core', 'PINE_WOOD'), mat('grip', 'LEATHER_WORN')],
    runeGlow(0.45)),
];

const PART_MAPPING = Object.freeze({
  gg3_salt_crown_helm: { mainIds: ['dg_l_crown'], viewerCandidateId: 'crown_helm', viewerStatus: 'candidate_preview' },
  gg3_ash_horn_helm: { mainIds: ['dg_r_helm'], viewerCandidateId: null, viewerStatus: 'unmapped_no_horned_helm' },
  gg3_tide_guard_helm: { mainIds: ['dg_c_helm'], viewerCandidateId: null, viewerStatus: 'unmapped_no_closed_helm' },
  gg3_rune_veil_helm: { mainIds: [], viewerCandidateId: 'hood_mask', viewerStatus: 'candidate_preview' },
  gg3_salt_plate_pauldron: { mainIds: ['dg_l_cuirass'], viewerCandidateId: 'gold_pauldron', viewerStatus: 'candidate_preview_armor_is_not_pauldron' },
  gg3_ash_spike_pauldron: { mainIds: ['dg_r_plate'], viewerCandidateId: 'dragon_pauldron', viewerStatus: 'candidate_preview_armor_is_not_pauldron' },
  gg3_tide_shell_pauldron: { mainIds: ['dg_c_mail'], viewerCandidateId: null, viewerStatus: 'unmapped' },
  gg3_rune_ward_pauldron: { mainIds: [], viewerCandidateId: 'obsidian_pauldron', viewerStatus: 'candidate_preview' },
  gg3_salt_tower_shield: { mainIds: [], viewerCandidateId: 'gold_kite_shield', viewerStatus: 'candidate_preview_no_main_shield_slot' },
  gg3_ash_round_shield: { mainIds: [], viewerCandidateId: 'thorn_round_shield', viewerStatus: 'candidate_preview_no_main_shield_slot' },
  gg3_tide_kite_shield: { mainIds: [], viewerCandidateId: 'gold_kite_shield', viewerStatus: 'candidate_preview_no_main_shield_slot' },
});
for (const part of PARTS) {
  const mapping = PART_MAPPING[part.id];
  part.mainIds = [...mapping.mainIds];
  part.viewerCandidateId = mapping.viewerCandidateId;
  part.viewerStatus = mapping.viewerStatus;
  part.viewerRegistered = false;
  part.preview = true;
  part.mainVerified = false;
}
const CATALOG = deepCopyFreeze(PARTS);
const BY_ID = new Map(CATALOG.map((p) => [p.id, p]));

// ------------------------------------------------------------ 검증기

function hasForbiddenPbrKey(value, path, details) {
  if (isCleanArray(value)) {
    value.forEach((v, i) => hasForbiddenPbrKey(v, `${path}[${i}]`, details));
    return;
  }
  const entries = readPlainEntries(value);
  if (!entries) return;
  for (const [key, v] of entries) {
    if (FORBIDDEN_PBR_KEYS.includes(key)) {
      details.push(`${path}.${key}: PBR value must not be duplicated here (EE2 is single source)`);
    }
    hasForbiddenPbrKey(v, `${path}.${key}`, details);
  }
}

function checkMaterials(materials, path, details) {
  if (!isCleanArray(materials) || materials.length === 0) {
    details.push(`${path}: non-empty array required`);
    return;
  }
  const seenParts = new Set();
  materials.forEach((m, i) => {
    const entries = readPlainEntries(m);
    if (!entries) { details.push(`${path}[${i}]: not a plain object`); return; }
    for (const key of entries.keys()) {
      if (key !== 'part' && key !== 'materialCode') {
        details.push(`${path}[${i}].${key}: unknown key (material reference is code string only)`);
      }
    }
    const part = entries.get('part');
    const code = entries.get('materialCode');
    if (typeof part !== 'string' || part.length === 0) details.push(`${path}[${i}].part: string required`);
    else if (seenParts.has(part)) details.push(`${path}[${i}].part: duplicate part '${part}'`);
    else seenParts.add(part);
    if (typeof code !== 'string' || !EE2_MATERIAL_CODES.includes(code)) {
      details.push(`${path}[${i}].materialCode: unregistered EE2 material code '${String(code)}'`);
    }
  });
}

function checkAlignment(alignment, expectedSocket, path, details) {
  const entries = readPlainEntries(alignment);
  if (!entries) { details.push(`${path}: not a plain object`); return; }
  if (entries.get('localOrigin') !== 'socket_anchor') details.push(`${path}.localOrigin: must be 'socket_anchor'`);
  if (entries.get('socket') !== expectedSocket) {
    details.push(`${path}.socket: socket mismatch, expected '${expectedSocket}' got '${String(entries.get('socket'))}'`);
  }
  if (!isFiniteVec3(entries.get('offset'))) details.push(`${path}.offset: finite [x,y,z] required`);
  if (!isFiniteVec3(entries.get('rotationDeg'))) details.push(`${path}.rotationDeg: finite [x,y,z] required`);
  const scale = entries.get('scale');
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0) details.push(`${path}.scale: positive finite number required`);
}

function checkFloorOrigin(floorOrigin, path, details) {
  const entries = readPlainEntries(floorOrigin);
  if (!entries) { details.push(`${path}: not a plain object`); return; }
  if (entries.get('previewOrigin') !== 'floor_center') details.push(`${path}.previewOrigin: must be 'floor_center'`);
  if (entries.get('minY') !== 0) details.push(`${path}.minY: floor origin requires minY === 0`);
  const bounds = entries.get('bounds');
  if (!isFiniteVec3(bounds) || bounds.some((n) => n <= 0)) details.push(`${path}.bounds: positive finite [w,h,d] required`);
}

function checkGlow(glow, id, details) {
  const entries = readPlainEntries(glow);
  if (!entries) { details.push('glow: not a plain object'); return; }
  const expectedTag = `gg3:${id}:glow`;
  if (entries.get('sourceTag') !== expectedTag) {
    details.push(`glow.sourceTag: must be '${expectedTag}' (unique source tag prevents duplicate addition)`);
  }
  const kind = entries.get('kind');
  const intensity = entries.get('intensity');
  if (kind !== 'none' && kind !== 'rune') details.push(`glow.kind: unknown kind '${String(kind)}'`);
  if (typeof intensity !== 'number' || !Number.isFinite(intensity) || intensity < 0 || intensity > 1) {
    details.push('glow.intensity: finite number in [0,1] required');
  } else if (kind === 'none' && intensity !== 0) {
    details.push('glow.intensity: kind none must have intensity 0');
  } else if (kind === 'rune' && intensity === 0) {
    details.push('glow.intensity: kind rune must have intensity > 0');
  }
}

// 파츠 정의 1건 검증. 오염 입력·미등록 재질·소켓 불일치·견갑 한쪽 누락·
// 예산 초과·PBR 복제·방패 단계 표기 누락을 모두 fail-closed로 거부한다.
export function validatePartDefinition(part) {
  const entries = readPlainEntries(part);
  if (!entries) return fail('invalid_part', ['part: not a plain object (polluted input rejected)']);
  const details = [];
  hasForbiddenPbrKey(part, 'part', details);

  const id = entries.get('id');
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) details.push('id: lowercase snake_case id required');
  if (typeof entries.get('nameKo') !== 'string' || entries.get('nameKo').length === 0) details.push('nameKo: non-empty string required');
  const category = entries.get('category');
  if (!CATEGORIES.includes(category)) {
    details.push(`category: unknown category '${String(category)}'`);
    return fail('invalid_part', details);
  }
  if (entries.get('renderVerified') !== false) details.push('renderVerified: must be false (actual render not verified)');

  const sockets = entries.get('sockets');
  const allowed = CATEGORY_SOCKETS[category];
  if (!isCleanArray(sockets) || sockets.length !== allowed.length
      || !allowed.every((s) => sockets.includes(s))) {
    details.push(`sockets: socket mismatch for ${category}, expected [${allowed.join(', ')}]`);
  }

  if (category === 'pauldron') {
    if (entries.get('pairPolicy') !== 'pair_required_left_right') details.push('pairPolicy: must be pair_required_left_right');
    const sides = entries.get('sides');
    if (!isCleanArray(sides)) {
      details.push('sides: left/right pair array required');
    } else {
      const bySide = new Map();
      sides.forEach((s, i) => {
        const se = readPlainEntries(s);
        if (!se) { details.push(`sides[${i}]: not a plain object`); return; }
        const sideName = se.get('side');
        if (sideName !== 'left' && sideName !== 'right') { details.push(`sides[${i}].side: left|right required`); return; }
        if (bySide.has(sideName)) details.push(`sides: duplicate side '${sideName}'`);
        bySide.set(sideName, se);
        checkAlignment(se.get('alignment'), PAULDRON_PAIR_POLICY.sideSockets[sideName], `sides.${sideName}.alignment`, details);
        if (se.get('socket') !== PAULDRON_PAIR_POLICY.sideSockets[sideName]) {
          details.push(`sides.${sideName}.socket: socket mismatch`);
        }
        checkFloorOrigin(se.get('floorOrigin'), `sides.${sideName}.floorOrigin`, details);
        checkMaterials(se.get('materials'), `sides.${sideName}.materials`, details);
        const geo = readPlainEntries(se.get('geometry'));
        const est = geo && geo.get('triangleEstimate');
        if (typeof est !== 'number' || !Number.isInteger(est) || est <= 0) {
          details.push(`sides.${sideName}.geometry.triangleEstimate: positive integer required`);
        } else if (est > TRIANGLE_BUDGETS.pauldronPerSide) {
          details.push(`sides.${sideName}.geometry: triangle budget exceeded (${est} > ${TRIANGLE_BUDGETS.pauldronPerSide})`);
        }
      });
      for (const required of PAULDRON_PAIR_POLICY.sides) {
        if (!bySide.has(required)) details.push(`sides: missing ${required} side (pauldron pair required, single side rejected)`);
      }
      // 좌우 예산·재질 동일성 (거울상 정책)
      if (bySide.has('left') && bySide.has('right')) {
        const l = bySide.get('left'); const r = bySide.get('right');
        const lGeo = readPlainEntries(l.get('geometry')); const rGeo = readPlainEntries(r.get('geometry'));
        if (lGeo && rGeo && lGeo.get('triangleEstimate') !== rGeo.get('triangleEstimate')) {
          details.push('sides: left/right triangle estimates must match (mirror policy)');
        }
        if (JSON.stringify(l.get('materials')) !== JSON.stringify(r.get('materials'))) {
          details.push('sides: left/right materials must match (mirror policy)');
        }
      }
    }
    const glowEntries = readPlainEntries(entries.get('glow'));
    if (!glowEntries || glowEntries.get('scope') !== 'pair') {
      details.push('glow.scope: must be pair (one source tag per pair, not per side)');
    }
  } else {
    checkAlignment(entries.get('alignment'), allowed[0], 'alignment', details);
    checkFloorOrigin(entries.get('floorOrigin'), 'floorOrigin', details);
    checkMaterials(entries.get('materials'), 'materials', details);
    const geo = readPlainEntries(entries.get('geometry'));
    const est = geo && geo.get('triangleEstimate');
    const budget = category === 'helmet' ? TRIANGLE_BUDGETS.helmet : TRIANGLE_BUDGETS.shield;
    if (typeof est !== 'number' || !Number.isInteger(est) || est <= 0) {
      details.push('geometry.triangleEstimate: positive integer required');
    } else if (est > budget) {
      details.push(`geometry: triangle budget exceeded (${est} > ${budget})`);
    }
  }

  if (entries.get('preview') !== true) details.push('preview: must be preview:true until registered in 39_items and main-connected');
  if (entries.get('mainVerified') !== false) details.push('mainVerified: must be mainVerified:false');
  if (entries.get('viewerRegistered') !== false) details.push('viewerRegistered: must be false until registered in 39_items');
  const viewerCandidateId = entries.get('viewerCandidateId');
  if (viewerCandidateId !== null && viewerCandidateId !== undefined
    && !VIEWER_CANDIDATES[category].includes(viewerCandidateId)) {
    details.push('viewerCandidateId: not a 39_items candidate for category');
  }
  if (category === 'shield') {
    if (entries.get('stage') !== 'engine_preview_only') details.push('stage: shield must be engine_preview_only');
    if (entries.get('mainSaveConnected') !== false) details.push('mainSaveConnected: must be false');
    if (entries.get('handRigConnected') !== false) details.push('handRigConnected: must be false');
  }

  if (typeof id === 'string') checkGlow(entries.get('glow'), id, details);

  if (details.length > 0) return fail('invalid_part', details);
  return Object.freeze({ ok: true, id, category });
}

// 카탈로그 전체 검증: 중복 id·발광 태그 공유·카테고리 수량·팩 총 예산까지 본다.
// 인자 생략 시 내장 카탈로그를 검증한다.
export function validateArmorPack(parts) {
  const list = parts === undefined ? CATALOG : parts;
  if (!isCleanArray(list)) return fail('invalid_pack', ['parts: array required (polluted input rejected)']);
  const details = [];
  const seenIds = new Set();
  const seenTags = new Map();
  const counts = { helmet: 0, pauldron: 0, shield: 0 };
  let totalTriangles = 0;

  list.forEach((part, i) => {
    const result = validatePartDefinition(part);
    if (!result.ok) {
      for (const d of result.details) details.push(`parts[${i}]: ${d}`);
      return;
    }
    if (seenIds.has(result.id)) details.push(`parts[${i}]: duplicate id '${result.id}'`);
    seenIds.add(result.id);
    counts[result.category] += 1;
    const tag = part.glow.sourceTag;
    if (seenTags.has(tag) && seenTags.get(tag) !== result.id) {
      details.push(`parts[${i}]: glow sourceTag '${tag}' shared with '${seenTags.get(tag)}' (duplicate addition risk)`);
    }
    seenTags.set(tag, result.id);
    totalTriangles += result.category === 'pauldron'
      ? part.geometry.triangleEstimatePair
      : part.geometry.triangleEstimate;
  });

  if (parts === undefined) {
    if (counts.helmet !== 4) details.push(`counts.helmet: expected 4 got ${counts.helmet}`);
    if (counts.pauldron !== 4) details.push(`counts.pauldron: expected 4 got ${counts.pauldron}`);
    if (counts.shield !== 3) details.push(`counts.shield: expected 3 got ${counts.shield}`);
  }
  if (totalTriangles > TRIANGLE_BUDGETS.packTotal) {
    details.push(`pack triangle budget exceeded (${totalTriangles} > ${TRIANGLE_BUDGETS.packTotal})`);
  }
  if (details.length > 0) return fail('invalid_pack', details);
  return Object.freeze({
    ok: true,
    counts: Object.freeze({ ...counts, total: list.length, pauldronSideParts: counts.pauldron * 2 }),
    totalTriangles,
    triangleBudget: TRIANGLE_BUDGETS.packTotal,
    renderVerified: false,
  });
}

// 소켓 배정 검증: 파츠 id(또는 정의)를 특정 소켓에 붙일 수 있는지 본다.
export function validateSocketAssignment(partOrId, socket) {
  let part = null;
  if (typeof partOrId === 'string') {
    part = BY_ID.get(partOrId) || null;
    if (!part) return fail('unknown_part', [`id: unknown part '${partOrId}'`]);
  } else {
    const checked = validatePartDefinition(partOrId);
    if (!checked.ok) return checked;
    part = partOrId;
  }
  if (typeof socket !== 'string' || !SOCKETS.includes(socket)) {
    return fail('unknown_socket', [`socket: unknown socket '${String(socket)}'`]);
  }
  if (!CATEGORY_SOCKETS[part.category].includes(socket)) {
    return fail('socket_mismatch', [
      `${part.category} '${part.id}' cannot attach to ${socket}; allowed: ${CATEGORY_SOCKETS[part.category].join(', ')}`,
    ]);
  }
  return Object.freeze({
    ok: true, id: part.id, category: part.category, socket,
    preview: true,
    mainVerified: false,
    renderVerified: false,
    viewerCandidateId: part.viewerCandidateId ?? null,
    viewerRegistered: false,
    verification: VERIFICATION_LEVELS,
  });
}

// ------------------------------------------------------------ 조회 API
// 모든 반환값은 깊은 복사 + 동결이다. 반환값을 바꿔도 카탈로그는 오염되지 않는다.

export function listParts(filter) {
  let category = null;
  if (filter !== undefined) {
    const entries = readPlainEntries(filter);
    if (!entries) return fail('invalid_filter', ['filter: not a plain object (polluted input rejected)']);
    for (const key of entries.keys()) {
      if (key !== 'category') return fail('invalid_filter', [`filter.${key}: unknown key`]);
    }
    if (entries.has('category')) {
      category = entries.get('category');
      if (!CATEGORIES.includes(category)) return fail('invalid_filter', [`filter.category: unknown category '${String(category)}'`]);
    }
  }
  const selected = category ? CATALOG.filter((p) => p.category === category) : CATALOG;
  return Object.freeze({ ok: true, parts: deepCopyFreeze(selected), renderVerified: false, preview: true, verification: VERIFICATION_LEVELS });
}

export function resolvePart(id) {
  if (typeof id !== 'string' || !BY_ID.has(id)) {
    return fail('unknown_part', [`id: unknown part '${String(id)}'`]);
  }
  return Object.freeze({ ok: true, part: deepCopyFreeze(BY_ID.get(id)), renderVerified: false, preview: true, verification: VERIFICATION_LEVELS });
}

// 견갑 쌍 조회: 좌/우를 항상 함께 반환한다. 한쪽만 달라는 요청은 정책상 거부.
export function resolvePauldronPair(id, side) {
  if (side !== undefined) {
    return fail('single_side_rejected', ['pauldron is a left/right pair unit; single-side resolution is not allowed']);
  }
  const resolved = resolvePart(id);
  if (!resolved.ok) return resolved;
  if (resolved.part.category !== 'pauldron') {
    return fail('not_pauldron', [`id: '${id}' is ${resolved.part.category}, not pauldron`]);
  }
  return Object.freeze({
    ok: true,
    id,
    left: deepCopyFreeze(resolved.part.sides.find((s) => s.side === 'left')),
    right: deepCopyFreeze(resolved.part.sides.find((s) => s.side === 'right')),
    glowSourceTag: resolved.part.glow.sourceTag,
    renderVerified: false,
  });
}

// 발광 합산: 같은 파츠/태그를 여러 번 선택해도 1회만 센다(중복 가산 방지).
// 견갑은 쌍 단위 태그 1개로만 센다.
export function collectGlowSources(selectedIds) {
  if (!isCleanArray(selectedIds)) return fail('invalid_selection', ['selectedIds: array required (polluted input rejected)']);
  const details = [];
  const byTag = new Map();
  for (const id of selectedIds) {
    if (typeof id !== 'string' || !BY_ID.has(id)) { details.push(`id: unknown part '${String(id)}'`); continue; }
    const part = BY_ID.get(id);
    const tag = part.glow.sourceTag;
    if (!byTag.has(tag)) {
      byTag.set(tag, { sourceTag: tag, partId: id, kind: part.glow.kind, intensity: part.glow.intensity });
    }
  }
  if (details.length > 0) return fail('invalid_selection', details);
  const sources = [...byTag.values()].sort((a, b) => a.sourceTag.localeCompare(b.sourceTag));
  const totalIntensity = sources.reduce((sum, s) => sum + s.intensity, 0);
  return Object.freeze({
    ok: true,
    sources: deepCopyFreeze(sources),
    sourceCount: sources.length,
    totalIntensity: Math.round(totalIntensity * 1e6) / 1e6,
    dedupePolicy: 'count_once_per_source_tag',
    renderVerified: false,
  });
}

export function packSummary() {
  const validated = validateArmorPack();
  return Object.freeze({
    ok: validated.ok,
    packId: PACK_ID,
    engineVersion: ENGINE_VERSION,
    sockets: deepCopyFreeze(SOCKETS),
    counts: validated.ok ? validated.counts : null,
    totalTriangles: validated.ok ? validated.totalTriangles : null,
    triangleBudget: TRIANGLE_BUDGETS.packTotal,
    shieldStage: deepCopyFreeze(SHIELD_STAGE_POLICY),
    pauldronPairPolicy: deepCopyFreeze(PAULDRON_PAIR_POLICY),
    glowDedupePolicy: deepCopyFreeze(GLOW_DEDUPE_POLICY),
    renderVerified: false,
    preview: true,
    verification: VERIFICATION_LEVELS,
    viewerCandidates: deepCopyFreeze(VIEWER_CANDIDATES),
    socketParentJoints: deepCopyFreeze(SOCKET_PARENT_JOINTS),
    note: 'part definitions only; gg3 ids are not registered in 39_items, actual load/equip/render not verified',
  });
}
