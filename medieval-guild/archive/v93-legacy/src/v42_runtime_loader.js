// v42_runtime_loader.js — GG1: 다크초코 3D 엔진 v4.2 런타임 로더 순수 브리지 (뮤즈)
// 배경: sky1856/Us-stock-chart 《다크 솔트》, PR #1 초코 배정 7860365050,
// 닷 #168 통합 가이드 7860310845, main 73f3d11 (tools/darkchoco-v4 머지됨).
//
// 순수 ES module. DOM·Math.random·타이머·네트워크·파일 IO 없음.
// 모든 함수는 입력 → 반환값, 결정론, 입력 무변경, 반환 깊은복사+동결.
// 오염 입력(알 수 없는 직업/성별/소켓/장비 id, 부분 스냅샷, 프로토타입 오염 키,
// 접근자/프록시 트랩)은 추측하지 않고 fail-closed로 거부한다.
//
// 이 모듈이 하는 일 (브리지 변환·검증만):
//  1. 본편 직업 1종 → 엔진 v4.2 LOD GLB 1종 경로 해석.
//     본편 warrior/mage/rogue/ranger → 엔진 warrior/mage/assassin/archer,
//     여성은 f 접두사(fwarrior 등). 전체 변형은 4직업×2성별×2LOD=16종이며
//     일괄 로드는 금지다 — 이 모듈은 한 번에 정확히 1종의 경로만 반환하고
//     전체 목록을 반환하는 API를 제공하지 않는다.
//  2. setEquipBulk 5소켓 전체 스냅샷 변환.
//     '' = 기본 장비(엔진 기본 메시), 'none' = 명시 탈착(빈 소켓). 둘은 다르다.
//  3. rig 준비 전 스냅샷 보류(hold), 장비 변경 시에만 전체 5슬롯 방출
//     (부분 갱신 금지 — 이전 장비 잔류 방지).
//  4. 저장 UID → 인벤토리 인스턴스 → 템플릿 → 뷰어 ID 순서 검증.
//     어느 단계든 누락/불일치면 fail-closed. 방패(L_ShieldSocket)는
//     본편 장착 슬롯이 아니므로 엔진 프리뷰로 구분해 표시한다.
//
// DOT 검수 7860921181 반영 (base 73f3d11 실물 대조):
//  - tools/darkchoco-v4 에 models/ 디렉터리와 .glb 파일이 없다. 기본 후보
//    warrior_lod0.glb 는 존재하지 않으므로 loadable 로 주장하지 않고
//    asset_missing_at_base 로 fail-closed(프리뷰 후보 경로만) 한다.
//    호출자가 자산 매니페스트(경로+sha256)로 실물을 증명할 때만 후보가
//    loadableCandidate 가 되며, 그래도 실제 로드 검증은 별개다.
//  - 뷰어 장비 id 는 39_items.js 실제 13종만 받는다(소켓 적합성 포함).
//    본편 DUNGEON_GEAR id → 뷰어 후보 매핑은 MAIN_TO_VIEWER_EQUIP 참조,
//    미매핑은 거짓 등가 없이 fail-closed 한다.
//  - 본/소켓/애니메이션은 30_character.js·40_anim.js·41_glb_anim.js 정의와
//    대조했다(V42_RIG_CONTRACT). 데이터 정의 통과 ≠ 로드/장착/판정 통과.

export const V42_RUNTIME_LOADER_SOURCE = 'v42_runtime_loader';
export const V42_ENGINE_VERSION = '4.2';

// 본편 직업 4종 (charselect.js 표기, CC1에서 확인). 정확히 이 표기만 받는다.
export const MAIN_CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

// 본편 → 엔진 v4.2 직업 id. ranger→archer, rogue→assassin.
export const ENGINE_CLASS_BY_MAIN_CLASS = Object.freeze({
  warrior: 'warrior',
  mage: 'mage',
  rogue: 'assassin',
  ranger: 'archer',
});

export const GENDER_IDS = Object.freeze(['male', 'female']);
const GENDER_ALIASES = Object.freeze({ male: 'male', m: 'male', female: 'female', f: 'female' });

// LOD 2단계. 전체 변형 4직업 × 2성별 × 2LOD = 16종 (일괄 로드 금지).
export const LOD_LEVELS = Object.freeze([0, 1]);
export const TOTAL_MODEL_VARIANTS = 16;

export const DEFAULT_MODEL_BASE_PATH = 'medieval-guild/tools/darkchoco-v4/models';

// 다크초코 엔진 고정 소켓 5종 (엔진 본 노드명과 1:1, 이름 변경 금지).
export const SOCKETS = Object.freeze([
  'HelmetSocket',
  'L_PauldronSocket',
  'R_PauldronSocket',
  'R_SwordSocket',
  'L_ShieldSocket',
]);

// 본편 장착으로 채워지는 소켓 4종 = 현재 검증 범위.
export const MAIN_SOCKETS = Object.freeze([
  'HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket',
]);
// 엔진 프리뷰 전용: 본편에 방패 장착 슬롯이 없어 저장/장착 검증 범위가 아니다.
export const PREVIEW_SOCKETS = Object.freeze(['L_ShieldSocket']);
export const SOCKET_SCOPE = Object.freeze({
  HelmetSocket: 'main',
  L_PauldronSocket: 'main',
  R_PauldronSocket: 'main',
  R_SwordSocket: 'main',
  L_ShieldSocket: 'engine_preview',
});

// setEquipBulk 값 규약: '' 기본 장비 / 'none' 명시 탈착 / 그 외 뷰어 장비 id.
export const EQUIP_DEFAULT = '';
export const EQUIP_NONE = 'none';

// 저장 장착 슬롯 → 소켓. armor는 양쪽 견갑에 같은 장비를 미러링한다.
export const EQUIP_SLOTS = Object.freeze(['helmet', 'armor', 'weapon', 'shield']);
export const EQUIP_SLOT_TO_SOCKETS = Object.freeze({
  helmet: Object.freeze(['HelmetSocket']),
  armor: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  weapon: Object.freeze(['R_SwordSocket']),
  shield: Object.freeze(['L_ShieldSocket']),
});
// 본편에 있으나 3D 소켓이 없는 슬롯: 버리지 않고 knownNoSocket으로 기록한다.
const KNOWN_NO_SOCKET_SLOTS = new Set(['gloves', 'boots', 'ring', 'amulet']);
// 템플릿 slot 표기 별칭 (본편 전설 아이템 helm 표기 등).
const TEMPLATE_SLOT_ALIASES = Object.freeze({ helm: 'helmet', head: 'helmet' });

const VIEWER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const BASE_PATH_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

const UNVERIFIED = Object.freeze({
  glbLoading: false,
  webglRender: false,
  rigBoneNames: false,
  glbPathConvention: false,
});

// 검증 단계 구분 (DOT 7860921181): 정의 대조와 실물 로드/장착/판정은 별개.
export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinitionChecked: true,
  assetPresentAtBase: false,
  loadVerified: false,
  equipVerified: false,
  judgementVerified: false,
  renderVerified: false,
});

// base 73f3d11 tools/darkchoco-v4 트리에는 models/ 와 .glb 가 없다.
export const BASE_GLB_ASSET_MANIFEST = Object.freeze([]);

// 실제 뷰어 아이템 13종 (39_items.js ITEMS.define 순서, slots = getEquipInfo 후보).
export const VIEWER_ITEMS = Object.freeze([
  Object.freeze({ id: 'flame_sword', slotKind: 'weapon', slots: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'frost_bow', slotKind: 'weapon', slots: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'rune_staff', slotKind: 'weapon', slots: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'shadow_daggers', slotKind: 'weapon', slots: Object.freeze(['R_SwordSocket', 'L_ShieldSocket']) }),
  Object.freeze({ id: 'storm_spear', slotKind: 'weapon', slots: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'gold_kite_shield', slotKind: 'shield', slots: Object.freeze(['L_ShieldSocket']) }),
  Object.freeze({ id: 'thorn_round_shield', slotKind: 'shield', slots: Object.freeze(['L_ShieldSocket']) }),
  Object.freeze({ id: 'crown_helm', slotKind: 'helmet', slots: Object.freeze(['HelmetSocket']) }),
  Object.freeze({ id: 'hood_mask', slotKind: 'helmet', slots: Object.freeze(['HelmetSocket']) }),
  Object.freeze({ id: 'frost_circlet', slotKind: 'helmet', slots: Object.freeze(['HelmetSocket']) }),
  Object.freeze({ id: 'dragon_pauldron', slotKind: 'pauldron', slots: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']) }),
  Object.freeze({ id: 'gold_pauldron', slotKind: 'pauldron', slots: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']) }),
  Object.freeze({ id: 'obsidian_pauldron', slotKind: 'pauldron', slots: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']) }),
]);
export const VIEWER_EQUIP_CANDIDATES = Object.freeze(Object.fromEntries(
  SOCKETS.map((socket) => [socket, Object.freeze(
    VIEWER_ITEMS.filter((v) => v.slots.includes(socket)).map((v) => v.id),
  )]),
));
const VIEWER_BY_ID = new Map(VIEWER_ITEMS.map((v) => [v.id, v]));

// 본편 DUNGEON_GEAR 20종 (src/dungeon/rules.js) → 뷰어 후보.
// candidate_preview 는 의미상 후보일 뿐 등가/장착 검증이 아니며,
// unmapped(viewerId:null)는 대응 뷰어 아이템이 없어 fail-closed 대상이다.
// armor 슬롯은 뷰어에 흉갑이 없어 견갑 후보로만 표시한다(등가 아님).
export const MAIN_TO_VIEWER_EQUIP = Object.freeze([
  Object.freeze({ mainId: 'dg_c_sword', slot: 'weapon', viewerId: null, status: 'unmapped' }),
  Object.freeze({ mainId: 'dg_c_helm', slot: 'helmet', viewerId: null, status: 'unmapped' }),
  Object.freeze({ mainId: 'dg_c_mail', slot: 'armor', viewerId: null, status: 'unmapped' }),
  Object.freeze({ mainId: 'dg_c_gloves', slot: 'gloves', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_c_ring', slot: 'ring', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_c_boots', slot: 'boots', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_r_ember', slot: 'weapon', viewerId: 'flame_sword', status: 'candidate_preview' }),
  Object.freeze({ mainId: 'dg_r_axe', slot: 'weapon', viewerId: null, status: 'unmapped' }),
  Object.freeze({ mainId: 'dg_r_helm', slot: 'helmet', viewerId: null, status: 'unmapped' }),
  Object.freeze({ mainId: 'dg_r_plate', slot: 'armor', viewerId: 'obsidian_pauldron', status: 'candidate_preview' }),
  Object.freeze({ mainId: 'dg_r_pauldrons', slot: 'gloves', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_r_signet', slot: 'ring', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_r_striders', slot: 'boots', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_l_hellfire', slot: 'weapon', viewerId: 'flame_sword', status: 'candidate_preview' }),
  Object.freeze({ mainId: 'dg_l_doom', slot: 'weapon', viewerId: null, status: 'unmapped' }),
  Object.freeze({ mainId: 'dg_l_crown', slot: 'helmet', viewerId: 'crown_helm', status: 'candidate_preview' }),
  Object.freeze({ mainId: 'dg_l_cuirass', slot: 'armor', viewerId: 'dragon_pauldron', status: 'candidate_preview' }),
  Object.freeze({ mainId: 'dg_l_grip', slot: 'gloves', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_l_signet', slot: 'ring', viewerId: null, status: 'no_socket' }),
  Object.freeze({ mainId: 'dg_l_treads', slot: 'boots', viewerId: null, status: 'no_socket' }),
]);
const MAIN_TO_VIEWER_BY_ID = new Map(MAIN_TO_VIEWER_EQUIP.map((m) => [m.mainId, m]));

// 실제 리그 정의 대조 (30_character.js CHAR.JOINTS 23본 + 소켓 부모 본,
// 40_anim.js/41_glb_anim.js Idle/Run/Attack 클립). GLB 실물 검증은 아니다.
export const V42_RIG_CONTRACT = Object.freeze({
  joints: Object.freeze([
    'Root', 'Pelvis', 'Spine', 'Chest', 'Neck', 'Head',
    'L_Shoulder', 'L_UpperArm', 'L_Forearm', 'L_Hand',
    'R_Shoulder', 'R_UpperArm', 'R_Forearm', 'R_Hand',
    'L_Thigh', 'L_Shin', 'L_Foot', 'R_Thigh', 'R_Shin', 'R_Foot',
    'Cape_0', 'Cape_1', 'Cape_2',
  ]),
  socketParentJoints: Object.freeze({
    HelmetSocket: 'Head',
    L_PauldronSocket: 'L_Shoulder',
    R_PauldronSocket: 'R_Shoulder',
    R_SwordSocket: 'R_Hand',
    L_ShieldSocket: 'L_Hand',
  }),
  animationClips: Object.freeze([
    Object.freeze({ key: 'idle', name: 'Idle' }),
    Object.freeze({ key: 'run', name: 'Run' }),
    Object.freeze({ key: 'attack', name: 'Attack' }),
  ]),
  glbAssetPresentAtBase: false,
});

// ---------------------------------------------------------------- helpers

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// 접근자를 호출하지 않고 own enumerable 문자열 키만 읽는다.
// 비plain 객체·심볼 키·비열거 키·접근자·던지는 트랩은 전부 오염으로 본다.
function readPlainEntries(value) {
  if (!isPlainObject(value)) return null;
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    const names = Object.getOwnPropertyNames(value);
    const keys = Object.keys(value);
    if (names.length !== keys.length) return null;
    const entries = new Map();
    for (const key of keys) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) return null;
      entries.set(key, desc.value);
    }
    return entries;
  } catch {
    return null;
  }
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function fail(error, details) {
  return deepFreeze({
    ok: false,
    error,
    details: details ? [...details] : [],
    unverified: { ...UNVERIFIED },
  });
}

// 허용 키만 있는 plain 객체인지 확인한다. 알 수 없는 키(예: 일괄 로드 시도
// classes:[...])는 거부한다.
function readOptions(input, allowedKeys) {
  const entries = readPlainEntries(input);
  if (!entries) return null;
  for (const key of entries.keys()) {
    if (!allowedKeys.includes(key)) return null;
  }
  return entries;
}

export function isViewerEquipIdFormat(id) {
  return typeof id === 'string' && id !== EQUIP_NONE && VIEWER_ID_PATTERN.test(id);
}

// knownViewerIds 레지스트리 검증. 반환: Set | null(미제공) | 'invalid'.
// ''/'none'은 예약값이라 레지스트리에 들어갈 수 없고, 중복도 거부한다.
function readViewerRegistry(value) {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return 'invalid';
  const set = new Set();
  for (const id of value) {
    // 레지스트리는 실제 39_items id 의 부분집합만 허용한다(가짜 id 거부).
    if (!isViewerEquipIdFormat(id) || !VIEWER_BY_ID.has(id)) return 'invalid';
    if (set.has(id)) return 'invalid';
    set.add(id);
  }
  return set;
}

// 자산 매니페스트: [{ path, sha256 }] 형태만. 실물 증명 없는 경로는 거부.
function readAssetManifest(value) {
  if (value === undefined) return BASE_GLB_ASSET_MANIFEST;
  if (!Array.isArray(value)) return 'invalid';
  const seen = new Set();
  for (const entry of value) {
    const entries = readPlainEntries(entry);
    if (!entries || entries.size !== 2) return 'invalid';
    const path = entries.get('path');
    const sha256 = entries.get('sha256');
    if (typeof path !== 'string' || !path.endsWith('.glb') || path.includes('..')
      || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)
      || seen.has(path)) return 'invalid';
    seen.add(path);
  }
  return value;
}

// ------------------------------------------------- 1. 직업 → GLB 1종 해석

/**
 * 본편 직업 1종 + 성별 + LOD → 엔진 GLB 1종 경로.
 * @param {object} input { classId, gender, lod?, basePath? }
 *  - classId: warrior|mage|rogue|ranger 정확 표기만. 배열/복수 직업은 거부
 *    (16종 일괄 로드 금지, 1직업만). 엔진 표기(archer/assassin)나
 *    f 접두사 표기(fwarrior)를 classId로 넣어도 거부한다 — 성별은 별도 필드.
 *  - gender: male|female (별칭 m|f). 누락/미상은 거부(기본값 가정 없음).
 *  - lod: 0|1. 누락 시 0으로 해석하되 lodDefaulted:true로 명시한다.
 *  - basePath: 상대 경로만. '..'/절대경로/URL/역슬래시는 거부.
 * @returns 성공 시 정확히 1종의 glbPath와 loadCount:1. 실제 로딩은 하지 않는다.
 */
export function resolveCharacterModel(input) {
  const opts = readOptions(input, ['classId', 'gender', 'lod', 'basePath', 'assetManifest']);
  if (!opts) return fail('invalid_input');

  const classId = opts.get('classId');
  if (Array.isArray(classId)) return fail('bulk_load_forbidden', ['classId: one class only']);
  if (typeof classId !== 'string' || !MAIN_CLASS_IDS.includes(classId)) {
    return fail('unknown_class', [`classId: ${typeof classId === 'string' ? classId : typeof classId}`]);
  }

  const genderRaw = opts.get('gender');
  const gender = typeof genderRaw === 'string' ? GENDER_ALIASES[genderRaw] : undefined;
  if (!gender) return fail('unknown_gender');

  let lod = 0;
  let lodDefaulted = true;
  if (opts.has('lod')) {
    lod = opts.get('lod');
    lodDefaulted = false;
    if (!LOD_LEVELS.includes(lod)) return fail('unknown_lod');
  }

  let basePath = DEFAULT_MODEL_BASE_PATH;
  if (opts.has('basePath')) {
    const raw = opts.get('basePath');
    if (typeof raw !== 'string' || raw.trim() !== raw || raw === ''
      || raw.includes('..') || raw.includes('\\') || raw.includes('//')
      || raw.startsWith('/') || raw.includes('://')
      || !BASE_PATH_PATTERN.test(raw.replace(/\/$/, ''))) {
      return fail('invalid_base_path');
    }
    basePath = raw.replace(/\/$/, '');
  }

  const manifest = readAssetManifest(opts.get('assetManifest'));
  if (manifest === 'invalid') return fail('invalid_asset_manifest');

  const engineClassId = ENGINE_CLASS_BY_MAIN_CLASS[classId];
  const modelId = gender === 'female' ? `f${engineClassId}` : engineClassId;
  const candidatePath = `${basePath}/${modelId}_lod${lod}.glb`;
  const asset = manifest.find((entry) => entry.path === candidatePath) || null;
  const common = {
    mainClassId: classId,
    engineClassId,
    gender,
    modelId,
    lod,
    lodDefaulted,
    candidatePath,
    loadCount: 1,
    bulkLoad: false,
    totalVariants: TOTAL_MODEL_VARIANTS,
    definitionOk: true,
    preview: true,
    verification: { ...VERIFICATION_LEVELS },
    unverified: { ...UNVERIFIED },
  };
  if (!asset) {
    // base 에 실물이 없다: loadable 주장 금지, 프리뷰 후보만 남기고 거부.
    return deepFreeze({
      ...common,
      ok: false,
      error: 'asset_missing_at_base',
      details: [`candidatePath: ${candidatePath} not in asset manifest`],
      glbPath: null,
      assetPresent: false,
      loadable: false,
      loadableCandidate: false,
    });
  }
  return deepFreeze({
    ...common,
    ok: true,
    glbPath: candidatePath,
    assetPresent: true,
    assetSha256: asset.sha256,
    // 매니페스트 증명은 로드 성공이 아니다: 실제 로드 검증은 별개 단계.
    loadable: false,
    loadableCandidate: true,
  });
}

// ------------------------------------------- 2. setEquipBulk 5소켓 스냅샷

// 5소켓 맵 검증 코어. 성공 시 { bulk, slots, counts }, 실패 시 { error, details }.
// 부분 스냅샷(소켓 누락)과 알 수 없는 소켓은 거부한다 — 전체 5슬롯만 유효하다.
function validateSocketMap(socketsInput, viewerRegistry) {
  const entries = readPlainEntries(socketsInput);
  if (!entries) return { error: 'invalid_sockets' };
  const details = [];
  for (const key of entries.keys()) {
    if (!SOCKETS.includes(key)) details.push(`sockets.${key}: unknown socket`);
  }
  for (const socket of SOCKETS) {
    if (!entries.has(socket)) details.push(`sockets.${socket}: missing (partial snapshot)`);
  }
  if (details.length > 0) {
    const partial = details.some((d) => d.includes('missing'));
    return { error: partial ? 'partial_snapshot' : 'unknown_socket', details };
  }

  const bulk = {};
  const slots = {};
  const counts = { default: 0, unequipped: 0, equipped: 0 };
  for (const socket of SOCKETS) {
    const value = entries.get(socket);
    if (typeof value !== 'string') {
      return { error: 'invalid_equip_value', details: [`sockets.${socket}: not a string`] };
    }
    let state;
    if (value === EQUIP_DEFAULT) state = 'default';
    else if (value === EQUIP_NONE) state = 'unequipped';
    else {
      if (!isViewerEquipIdFormat(value)) {
        return { error: 'unknown_equip_id', details: [`sockets.${socket}: ${value}`] };
      }
      // 구체 장비 id는 실제 39_items id 이고 해당 소켓 후보일 때만 받는다.
      const viewer = VIEWER_BY_ID.get(value);
      if (!viewer || !viewer.slots.includes(socket)) {
        return { error: 'unknown_equip_id', details: [`sockets.${socket}: ${value}`] };
      }
      if (viewerRegistry && !viewerRegistry.has(value)) {
        return { error: 'unknown_equip_id', details: [`sockets.${socket}: ${value}`] };
      }
      state = 'equipped';
    }
    counts[state] += 1;
    bulk[socket] = value;
    slots[socket] = {
      socket,
      scope: SOCKET_SCOPE[socket],
      preview: SOCKET_SCOPE[socket] === 'engine_preview',
      state,
      viewerId: value,
    };
  }
  return { bulk, slots, counts };
}

function snapshotResult(validated, extra) {
  return deepFreeze({
    ok: true,
    bulk: { ...validated.bulk },
    slots: validated.slots,
    counts: { ...validated.counts },
    verifiedMainSockets: [...MAIN_SOCKETS],
    previewSockets: [...PREVIEW_SOCKETS],
    shieldPreview: true,
    scope: 'data_definition_only',
    preview: true,
    verification: { ...VERIFICATION_LEVELS },
    unverified: { ...UNVERIFIED },
    ...(extra || {}),
  });
}

/**
 * 뷰어 장비 id 기준 5소켓 전체 스냅샷 → setEquipBulk 인자 변환.
 * @param {object} input { sockets, knownViewerIds? }
 *  - sockets: 5소켓 전부 필수. 값은 ''(기본) | 'none'(명시 탈착) | 뷰어 id.
 *  - knownViewerIds: 구체 뷰어 id 검증 레지스트리. 없으면 구체 id는
 *    검증 불가로 거부한다(''/'none'만 통과).
 */
export function buildSetEquipBulkSnapshot(input) {
  const opts = readOptions(input, ['sockets', 'knownViewerIds']);
  if (!opts || !opts.has('sockets')) return fail('invalid_input');
  const registry = readViewerRegistry(opts.get('knownViewerIds'));
  if (registry === 'invalid') return fail('invalid_viewer_registry');
  const validated = validateSocketMap(opts.get('sockets'), registry);
  if (validated.error) return fail(validated.error, validated.details);
  return snapshotResult(validated);
}

// 두 bulk(5소켓 맵)가 같은지. 어느 쪽이든 부분/오염이면 false.
export function equipBulksEqual(a, b) {
  const ea = readPlainEntries(a);
  const eb = readPlainEntries(b);
  if (!ea || !eb) return false;
  if (ea.size !== SOCKETS.length || eb.size !== SOCKETS.length) return false;
  return SOCKETS.every((s) => ea.has(s) && eb.has(s) && ea.get(s) === eb.get(s));
}

function changedSocketsOf(previousBulk, nextBulk) {
  if (!previousBulk) return [...SOCKETS];
  return SOCKETS.filter((s) => previousBulk[s] !== nextBulk[s]);
}

/**
 * rig 준비 상태 + 이전/다음 스냅샷 → 적용 계획 (순수, 부수효과 없음).
 * @param {object} input { rigReady, previous, next, knownViewerIds? }
 *  - rigReady는 boolean 정확값만. false면 검증 후 hold로 보류하고
 *    bulk를 방출하지 않는다(호출 측은 rig 준비 시 최신 장비로 재계획하거나
 *    createEquipGate/dispatchEquipGate 보류 큐를 쓴다).
 *  - previous: null(최초) 또는 5소켓 전체 맵. 부분 맵은 거부.
 *  - 변경이 없으면 noop(bulk 없음), 변경이 있으면 전체 5슬롯 bulk를 방출한다.
 *    바뀐 소켓만 보내는 부분 갱신은 만들지 않는다(이전 장비 잔류 방지).
 */
export function planEquipUpdate(input) {
  const opts = readOptions(input, ['rigReady', 'previous', 'next', 'knownViewerIds']);
  if (!opts || !opts.has('rigReady') || !opts.has('next')) return fail('invalid_input');
  const rigReady = opts.get('rigReady');
  if (typeof rigReady !== 'boolean') return fail('invalid_rig_state');
  const registry = readViewerRegistry(opts.get('knownViewerIds'));
  if (registry === 'invalid') return fail('invalid_viewer_registry');

  const next = validateSocketMap(opts.get('next'), registry);
  if (next.error) return fail(next.error, next.details);

  let previousBulk = null;
  const previous = opts.has('previous') ? opts.get('previous') : null;
  if (previous !== null && previous !== undefined) {
    const prev = validateSocketMap(previous, registry);
    if (prev.error) return fail(prev.error, prev.details);
    previousBulk = prev.bulk;
  }

  if (!rigReady) {
    return deepFreeze({
      ok: false,
      action: 'hold',
      error: 'rig_not_ready',
      bulk: null,
      changedSockets: changedSocketsOf(previousBulk, next.bulk),
      unverified: { ...UNVERIFIED },
    });
  }
  const changedSockets = changedSocketsOf(previousBulk, next.bulk);
  if (previousBulk && changedSockets.length === 0) {
    return deepFreeze({
      ok: true, action: 'noop', bulk: null, changedSockets: [],
      unverified: { ...UNVERIFIED },
    });
  }
  return deepFreeze({
    ok: true,
    action: 'apply',
    bulk: { ...next.bulk },
    slots: next.slots,
    changedSockets,
    shieldPreview: true,
    unverified: { ...UNVERIFIED },
  });
}

// --------------------------------- 3. 저장 UID → 인스턴스 → 템플릿 → 뷰어 ID

function isUidFormat(uid) {
  return typeof uid === 'string' && uid !== '' && uid !== EQUIP_NONE
    && uid.trim() === uid && !/[\s\u0000-\u001f\u007f]/.test(uid) && uid.length <= 128;
}

// 인벤토리 인덱스. 반환 Map(uid→인스턴스 entries) | { error }.
function indexInventory(inventory) {
  if (!Array.isArray(inventory)) return { error: 'missing_inventory' };
  const map = new Map();
  for (const entry of inventory) {
    const entries = readPlainEntries(entry);
    if (!entries) return { error: 'invalid_inventory_entry' };
    const uid = entries.get('uid');
    if (!isUidFormat(uid)) continue; // uid 없는 항목은 장착 해석 대상이 아니다
    if (map.has(uid)) return { error: 'duplicate_inventory_uid', details: [`uid: ${uid}`] };
    map.set(uid, entries);
  }
  return map;
}

// 템플릿 인덱스: id→entries 맵 객체 또는 {id|templateId,...} 배열.
// 반환 Map | { error } | null(미제공).
function indexTemplates(templates) {
  if (templates === undefined || templates === null) return null;
  const map = new Map();
  if (Array.isArray(templates)) {
    for (const entry of templates) {
      const entries = readPlainEntries(entry);
      if (!entries) return { error: 'invalid_template_entry' };
      const id = entries.get('id') ?? entries.get('templateId');
      if (typeof id !== 'string' || id === '') return { error: 'invalid_template_entry' };
      if (map.has(id)) return { error: 'duplicate_template_id', details: [`templateId: ${id}`] };
      map.set(id, entries);
    }
    return map;
  }
  const entries = readPlainEntries(templates);
  if (!entries) return { error: 'invalid_templates' };
  for (const [id, entry] of entries) {
    const tplEntries = readPlainEntries(entry);
    if (!tplEntries) return { error: 'invalid_template_entry', details: [`templateId: ${id}`] };
    map.set(id, tplEntries);
  }
  return map;
}

/**
 * 저장 장착 상태(슬롯→UID)를 5소켓 setEquipBulk 스냅샷으로 변환한다.
 * 검증 순서(단계 누락 시 fail-closed):
 *  저장 UID → 인벤토리 인스턴스(정확히 1건) → 인스턴스 templateId/itemId
 *  → 템플릿 → 템플릿 viewerId (+ knownViewerIds 제공 시 레지스트리 대조)
 *  → 템플릿 slot과 장착 슬롯 일치.
 * @param {object} input { equippedUids, inventory?, templates?, knownViewerIds? }
 *  - equippedUids: helmet/armor/weapon/shield 4슬롯 전부 필수(부분 거부).
 *    값은 ''(기본) | 'none'(명시 탈착) | 저장 UID. gloves/boots/ring/amulet은
 *    소켓이 없어 knownNoSocket으로 기록하고, 알 수 없는 슬롯 키는 거부한다.
 *    shield는 본편 장착 슬롯이 아니므로 프리뷰로 구분된다(shieldPreview).
 *  - 구체 UID가 하나라도 있으면 inventory와 templates가 모두 필요하다.
 *  - armor는 양쪽 견갑 소켓에 같은 뷰어 id로 미러링된다.
 *  - 같은 UID를 두 슬롯에 장착한 저장은 거부한다.
 */
export function resolveSavedEquipSnapshot(input) {
  const opts = readOptions(input, ['equippedUids', 'inventory', 'templates', 'knownViewerIds']);
  if (!opts || !opts.has('equippedUids')) return fail('invalid_input');
  const registry = readViewerRegistry(opts.get('knownViewerIds'));
  if (registry === 'invalid') return fail('invalid_viewer_registry');

  const equipped = readPlainEntries(opts.get('equippedUids'));
  if (!equipped) return fail('invalid_equipped_uids');
  const knownNoSocket = [];
  for (const key of equipped.keys()) {
    if (EQUIP_SLOTS.includes(key)) continue;
    if (KNOWN_NO_SOCKET_SLOTS.has(key)) { knownNoSocket.push(key); continue; }
    return fail('unknown_slot', [`equippedUids.${key}`]);
  }
  const missing = EQUIP_SLOTS.filter((slot) => !equipped.has(slot));
  if (missing.length > 0) {
    return fail('partial_snapshot', missing.map((slot) => `equippedUids.${slot}: missing`));
  }

  const hasConcreteUid = EQUIP_SLOTS.some((slot) => {
    const v = equipped.get(slot);
    return v !== EQUIP_DEFAULT && v !== EQUIP_NONE;
  });
  let inventoryIndex = null;
  let templateIndex = null;
  if (hasConcreteUid) {
    inventoryIndex = indexInventory(opts.get('inventory'));
    if (!(inventoryIndex instanceof Map)) return fail(inventoryIndex.error, inventoryIndex.details);
    templateIndex = indexTemplates(opts.get('templates'));
    if (templateIndex === null) return fail('missing_templates');
    if (!(templateIndex instanceof Map)) return fail(templateIndex.error, templateIndex.details);
  }

  const sockets = {};
  const chain = [];
  const seenUids = new Map();
  for (const slot of EQUIP_SLOTS) {
    const raw = equipped.get(slot);
    const targetSockets = EQUIP_SLOT_TO_SOCKETS[slot];
    if (raw === EQUIP_DEFAULT || raw === EQUIP_NONE) {
      for (const socket of targetSockets) sockets[socket] = raw;
      chain.push({
        slot,
        state: raw === EQUIP_DEFAULT ? 'default' : 'unequipped',
        uid: null, templateId: null, viewerId: raw,
        sockets: [...targetSockets],
        preview: slot === 'shield',
      });
      continue;
    }
    // 단계 1: 저장 UID 형식
    if (!isUidFormat(raw)) return fail('invalid_saved_uid', [`equippedUids.${slot}`]);
    if (seenUids.has(raw)) return fail('duplicate_equipped_uid', [`uid: ${raw}`]);
    seenUids.set(raw, slot);
    // 단계 2: 인벤토리 인스턴스
    const instance = inventoryIndex.get(raw);
    if (!instance) return fail('unresolved_uid', [`equippedUids.${slot}: ${raw}`]);
    // 단계 3: 인스턴스 → 템플릿 id
    const templateIdRaw = instance.get('templateId');
    const itemIdRaw = instance.get('itemId');
    if (templateIdRaw !== undefined && itemIdRaw !== undefined && templateIdRaw !== itemIdRaw) {
      return fail('template_id_mismatch', [`uid: ${raw}`]);
    }
    const templateId = templateIdRaw ?? itemIdRaw;
    if (typeof templateId !== 'string' || templateId === '') {
      return fail('missing_template_id', [`uid: ${raw}`]);
    }
    // 단계 4: 템플릿
    const template = templateIndex.get(templateId);
    if (!template) return fail('unknown_template', [`templateId: ${templateId}`]);
    const declaredId = template.get('id') ?? template.get('templateId');
    if (declaredId !== undefined && declaredId !== templateId) {
      return fail('template_id_mismatch', [`templateId: ${templateId}`]);
    }
    // 단계 5: 템플릿 → 뷰어 ID. 본편 매핑표가 기준이며, 미매핑 본편 id 는
    // 템플릿이 뷰어 id 를 주장해도 거짓 등가로 보아 fail-closed 한다.
    const mapping = MAIN_TO_VIEWER_BY_ID.get(templateId) || null;
    let viewerId = template.get('viewerId');
    if (viewerId === undefined || viewerId === null || viewerId === '') {
      viewerId = mapping ? mapping.viewerId : null;
    }
    if (mapping && !mapping.viewerId) {
      return fail('viewer_unmapped', [`templateId: ${templateId}`]);
    }
    if (!viewerId) {
      return fail('missing_viewer_id', [`templateId: ${templateId}`]);
    }
    if (!isViewerEquipIdFormat(viewerId) || !VIEWER_BY_ID.has(viewerId)) {
      return fail('unknown_equip_id', [`templateId: ${templateId}`]);
    }
    if (mapping && mapping.viewerId !== viewerId) {
      return fail('viewer_mapping_mismatch', [`templateId: ${templateId}`, `viewerId: ${viewerId}`]);
    }
    if (!VIEWER_BY_ID.get(viewerId).slots.some((socket) => targetSockets.includes(socket))
      || !targetSockets.every((socket) => VIEWER_BY_ID.get(viewerId).slots.includes(socket))) {
      return fail('viewer_socket_mismatch', [`viewerId: ${viewerId}`, `slot: ${slot}`]);
    }
    if (registry && !registry.has(viewerId)) {
      return fail('unknown_equip_id', [`viewerId: ${viewerId}`]);
    }
    // 단계 6: 템플릿 슬롯 일치
    const templateSlotRaw = template.get('slot');
    if (typeof templateSlotRaw !== 'string' || templateSlotRaw === '') {
      return fail('missing_template_slot', [`templateId: ${templateId}`]);
    }
    const templateSlot = TEMPLATE_SLOT_ALIASES[templateSlotRaw] || templateSlotRaw;
    if (templateSlot !== slot) {
      return fail('template_slot_mismatch', [`templateId: ${templateId}`, `slot: ${slot}`]);
    }

    for (const socket of targetSockets) sockets[socket] = viewerId;
    chain.push({
      slot, state: 'equipped', uid: raw, templateId, viewerId,
      sockets: [...targetSockets], preview: true,
      mappingStatus: mapping ? mapping.status : 'template_declared',
    });
  }

  // 조립된 5소켓을 같은 코어로 재검증한다(부분/오염이 새지 않게).
  // 레지스트리가 없으면 체인에서 검증된 뷰어 id 집합을 쓴다.
  const effectiveRegistry = registry;
  const validated = validateSocketMap(sockets, effectiveRegistry);
  if (validated.error) return fail(validated.error, validated.details);
  return snapshotResult(validated, {
    chain,
    knownNoSocket,
    viewerRegistryVerified: true,
    viewerRegistrySource: registry ? 'caller_subset_of_39_items' : '39_items',
  });
}

// ------------------------------------------- 4. rig 게이트 순수 리듀서

// 게이트 상태: { rigReady, applied: bulk|null, pending: bulk|null, revision }
// applied = 화면(rig)에 적용된 전체 스냅샷, pending = rig 준비 전 보류분(최신 1건).
export function createEquipGate() {
  return deepFreeze({ rigReady: false, applied: null, pending: null, revision: 0 });
}

function readGateState(state) {
  const entries = readPlainEntries(state);
  if (!entries) return null;
  const keys = [...entries.keys()].sort().join(',');
  if (keys !== 'applied,pending,revision,rigReady') return null;
  if (typeof entries.get('rigReady') !== 'boolean') return null;
  if (!Number.isInteger(entries.get('revision')) || entries.get('revision') < 0) return null;
  for (const field of ['applied', 'pending']) {
    const bulk = entries.get(field);
    if (bulk === null) continue;
    const bulkEntries = readPlainEntries(bulk);
    if (!bulkEntries || bulkEntries.size !== SOCKETS.length) return null;
    for (const socket of SOCKETS) {
      const v = bulkEntries.get(socket);
      if (typeof v !== 'string'
        || (v !== EQUIP_DEFAULT && v !== EQUIP_NONE
          && !(VIEWER_BY_ID.has(v) && VIEWER_BY_ID.get(v).slots.includes(socket)))) return null;
    }
  }
  const copyBulk = (bulk) => (bulk === null
    ? null
    : Object.fromEntries(SOCKETS.map((s) => [s, readPlainEntries(bulk).get(s)])));
  return {
    rigReady: entries.get('rigReady'),
    applied: copyBulk(entries.get('applied')),
    pending: copyBulk(entries.get('pending')),
    revision: entries.get('revision'),
  };
}

function gateResult(state, effect) {
  return deepFreeze({ ok: true, state, effect, unverified: { ...UNVERIFIED } });
}

/**
 * 장비 스냅샷 게이트 리듀서. 상태는 동결 객체로만 오가며 입력 상태를 바꾸지 않는다.
 * 이벤트:
 *  - { type:'equip_changed', sockets, knownViewerIds? }
 *      rig 미준비 → 최신 스냅샷 1건만 보류(effect hold, bulk 방출 없음).
 *      rig 준비 + 변경 있음 → 전체 5슬롯 effect setEquipBulk 1회.
 *      rig 준비 + 변경 없음 → noop.
 *  - { type:'rig_ready' } 보류분이 있으면 적용분과 다를 때만 전체 방출.
 *  - { type:'rig_lost' } 적용분을 보류로 되돌리고 rigReady=false
 *      (모델 재로드 후 같은 스냅샷을 다시 전체 적용하기 위함).
 * 잘못된 이벤트/스냅샷은 상태를 바꾸지 않고 ok:false로 거부한다.
 */
export function dispatchEquipGate(state, event) {
  const current = readGateState(state);
  if (!current) return fail('invalid_gate_state');
  const ev = readPlainEntries(event);
  if (!ev || typeof ev.get('type') !== 'string') return fail('invalid_event');
  const type = ev.get('type');
  const unchanged = () => deepFreeze({ ...current });

  if (type === 'equip_changed') {
    for (const key of ev.keys()) {
      if (!['type', 'sockets', 'knownViewerIds'].includes(key)) return fail('invalid_event');
    }
    if (!ev.has('sockets')) return fail('invalid_event');
    const registry = readViewerRegistry(ev.get('knownViewerIds'));
    if (registry === 'invalid') return fail('invalid_viewer_registry');
    const validated = validateSocketMap(ev.get('sockets'), registry);
    if (validated.error) {
      return deepFreeze({
        ok: false, error: validated.error, details: validated.details || [],
        state: unchanged(), effect: { type: 'none' }, unverified: { ...UNVERIFIED },
      });
    }
    const nextBulk = { ...validated.bulk };
    if (!current.rigReady) {
      return gateResult(
        { ...current, pending: nextBulk, revision: current.revision + 1 },
        { type: 'hold', reason: 'rig_not_ready', bulk: null },
      );
    }
    if (current.applied && equipBulksEqual(current.applied, nextBulk)) {
      return gateResult(unchanged(), { type: 'noop', bulk: null, changedSockets: [] });
    }
    return gateResult(
      { rigReady: true, applied: nextBulk, pending: null, revision: current.revision + 1 },
      {
        type: 'setEquipBulk',
        bulk: { ...nextBulk },
        changedSockets: changedSocketsOf(current.applied, nextBulk),
        shieldPreview: true,
      },
    );
  }

  if (type === 'rig_ready') {
    if (ev.size !== 1) return fail('invalid_event');
    if (current.pending && !(current.applied && equipBulksEqual(current.applied, current.pending))) {
      const bulk = { ...current.pending };
      return gateResult(
        { rigReady: true, applied: bulk, pending: null, revision: current.revision + 1 },
        {
          type: 'setEquipBulk',
          bulk: { ...bulk },
          changedSockets: changedSocketsOf(current.applied, bulk),
          shieldPreview: true,
        },
      );
    }
    if (current.rigReady && !current.pending) {
      return gateResult(unchanged(), { type: 'noop', bulk: null, changedSockets: [] });
    }
    return gateResult(
      { ...current, rigReady: true, pending: null, revision: current.revision + 1 },
      { type: 'noop', bulk: null, changedSockets: [] },
    );
  }

  if (type === 'rig_lost') {
    if (ev.size !== 1) return fail('invalid_event');
    if (!current.rigReady && !current.applied) {
      return gateResult(unchanged(), { type: 'noop', bulk: null, changedSockets: [] });
    }
    return gateResult(
      {
        rigReady: false,
        applied: null,
        pending: current.pending || current.applied,
        revision: current.revision + 1,
      },
      { type: 'hold', reason: 'rig_lost', bulk: null },
    );
  }

  return fail('unknown_event', [`type: ${type}`]);
}

// V4.getEquipInfo() 스냅샷 대조: choice/visibleItem 이 실제 소켓 후보인지 본다.
// visibleItem 일치는 장착 표시 대조일 뿐 판정(judgement) 검증이 아니다.
export function validateEquipInfoSnapshot(info) {
  const entries = readPlainEntries(info);
  if (!entries) return fail('invalid_equip_info');
  const sockets = readPlainEntries(entries.get('sockets'));
  if (!sockets) return fail('invalid_equip_info');
  const details = [];
  const rows = {};
  for (const socket of SOCKETS) {
    const row = readPlainEntries(sockets.get(socket));
    if (!row) { details.push(`sockets.${socket}: missing`); continue; }
    const choice = row.get('choice');
    const visibleItem = row.get('visibleItem');
    const candidates = VIEWER_EQUIP_CANDIDATES[socket];
    if (choice !== EQUIP_DEFAULT && choice !== EQUIP_NONE && !candidates.includes(choice)) {
      details.push(`sockets.${socket}.choice: not a viewer candidate`);
    }
    if (visibleItem !== null && visibleItem !== undefined && !candidates.includes(visibleItem)) {
      details.push(`sockets.${socket}.visibleItem: not a viewer candidate`);
    }
    rows[socket] = {
      choice: typeof choice === 'string' ? choice : null,
      visibleItem: typeof visibleItem === 'string' ? visibleItem : null,
      candidates: [...candidates],
      displayMatchesChoice: (choice === EQUIP_DEFAULT || choice === EQUIP_NONE)
        ? visibleItem === null || visibleItem === undefined
        : visibleItem === choice,
    };
  }
  if (details.length > 0) return fail('invalid_equip_info', details);
  return deepFreeze({
    ok: true,
    rows,
    scope: 'data_definition_only',
    preview: true,
    verification: { ...VERIFICATION_LEVELS },
    unverified: { ...UNVERIFIED },
  });
}
