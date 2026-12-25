// monster_3d_builders.js — GG4 몬스터 3D 파츠 빌더 순수 데이터 모듈 (MUSE).
//
// EE3 monster_3d_archetypes의 몬스터 6종(해골 전사·타락 궁수·잿빛 구울·
// 지옥 사냥개·무덤 망령·액트 보스 잿빛 군주)에 대해 엔진 v4.2 공용
// 23관절 리그의 관절별 파츠(형태·비율·재질 코드 참조·삼각형 수)와
// 공용 5소켓 바인딩, 삼각형 예산을 결정론적 순수 데이터로 정의한다.
//
// 정렬 규칙 (파일 간 직접 import 없음, 문자열 참조만):
// - 아키타입/소켓/모션/팔레트 슬롯 이름은 EE3와 같은 문자열을 쓴다.
//   archetypeRef 'ee3:<id>', timingRef 'ee3:motions.<motionId>' 형태로
//   참조만 남기고, EE3 수치(소켓 offset, 모션 타이밍 등)는 복제하지 않는다.
//   모션 타이밍을 바꿔야 하면 motionRefs[].override에 reason과 함께
//   명시적으로 선언해야 하며, override 없는 타이밍 복제는 검증기가 거부한다.
// - 재질은 EE2 재질 코드(MATERIAL_CODE_REFS)만 참조한다. PBR 값
//   (roughness/metalness/emissive/colorHex)은 복제하지 않으며, 파츠에
//   그런 키가 있으면 검증기가 거부한다. 실제 재질 해석은 렌더러가
//   EE2 레지스트리를 조회해 수행한다.
// - 단위: lengthRatio/radiusRatio/segmentRatios는 전체 키(heightM)에 대한
//   무차원 분율, 삼각형 수는 개수, buildMonsterPartSpec의 lengthM/radiusM는
//   호출자가 넘긴 heightM(미터, EE3 spec에서 가져오는 값) 기준 미터다.
//   segmentRatios는 EE3 proportions.segmentRatios를 미러링한 값으로
//   합이 1이어야 하며, EE3 쪽이 바뀌면 이 파일도 함께 갱신해야 한다
//   (직접 import가 없어 드리프트를 자동 감지하지 못한다).
//
// - 순수 ES module: DOM 없음, 전역 난수 없음, 입력 -> 반환만 한다.
// - 알 수 없는 아키타입/오염 입력은 fail-closed(null 또는 오류 목록).
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 실제 3D 렌더링과 공격 판정 동기화(hitAtMs 시점의 실제 타격 적용)는
//   이 모듈 범위 밖이며 아직 검증되지 않았다.
// DOT 검수 7860921181 반영: 아래 소문자 관절/공용 소켓 이름은 실제
// tools/darkchoco-v4 리그(30_character.js 23본 PascalCase + 5장비 소켓)와
// 다르다. JOINT_TO_V42_BONE / COMMON_SOCKET_TO_V42 로 대조하면 jaw·tail·
// accessory 본과 back·jaw 소켓은 실제 리그에 없어 unmapped 다(Cape_0~2 는
// 망토 본이라 tail/accessory 등가가 아니다). validateAgainstV42Rig() 가
// 이 불일치를 fail-closed 프리뷰로 보고하며, 정의 통과 ≠ 로드/장착/판정 통과.

export const RIG_VERSION = '4.2';
export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinitionChecked: true, assetPresentAtBase: false,
  loadVerified: false, equipVerified: false,
  judgementVerified: false, renderVerified: false,
});
// 실제 V4 리그 (30_character.js CHAR.JOINTS / SOCKETS_BY_CLASS,
// 41_glb_anim.js Idle/Run/Attack). GLB 실물은 base 에 없다.
export const V42_BONES = Object.freeze([
  'Root', 'Pelvis', 'Spine', 'Chest', 'Neck', 'Head',
  'L_Shoulder', 'L_UpperArm', 'L_Forearm', 'L_Hand',
  'R_Shoulder', 'R_UpperArm', 'R_Forearm', 'R_Hand',
  'L_Thigh', 'L_Shin', 'L_Foot', 'R_Thigh', 'R_Shin', 'R_Foot',
  'Cape_0', 'Cape_1', 'Cape_2',
]);
export const V42_SOCKETS = Object.freeze([
  'HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket',
  'R_SwordSocket', 'L_ShieldSocket',
]);
export const V42_ANIMATION_CLIPS = Object.freeze(['Idle', 'Run', 'Attack']);
// 이 모듈 관절 → 실제 본. jaw/tail/accessory 는 실제 본이 없어 null.
export const JOINT_TO_V42_BONE = Object.freeze({
  root: 'Root', pelvis: 'Pelvis', spine: 'Spine', chest: 'Chest',
  neck: 'Neck', head: 'Head',
  shoulder_l: 'L_Shoulder', upper_arm_l: 'L_UpperArm',
  forearm_l: 'L_Forearm', hand_l: 'L_Hand',
  shoulder_r: 'R_Shoulder', upper_arm_r: 'R_UpperArm',
  forearm_r: 'R_Forearm', hand_r: 'R_Hand',
  thigh_l: 'L_Thigh', shin_l: 'L_Shin', foot_l: 'L_Foot',
  thigh_r: 'R_Thigh', shin_r: 'R_Shin', foot_r: 'R_Foot',
  jaw: null, tail: null, accessory: null,
});
// 이 모듈 공용 소켓 → 실제 장비 소켓. back/jaw 소켓은 실제 리그에 없다.
export const COMMON_SOCKET_TO_V42 = Object.freeze({
  socket_hand_r: 'R_SwordSocket', socket_hand_l: 'L_ShieldSocket',
  socket_head: 'HelmetSocket', socket_back: null, socket_jaw: null,
});
// 몬스터 id → 본편 적 id (src/dungeon/rules.js ENEMIES) / 뷰어 장비 후보.
export const MONSTER_MAIN_MAPPING = Object.freeze({
  skeleton_warrior: Object.freeze({ mainEnemyId: 'skeleton_warrior', status: 'exact_main_id', viewerEquipCandidates: Object.freeze(['flame_sword', 'gold_kite_shield']) }),
  fallen_archer: Object.freeze({ mainEnemyId: 'skeleton_archer', status: 'candidate_preview_name_mismatch', viewerEquipCandidates: Object.freeze(['frost_bow']) }),
  ashen_ghoul: Object.freeze({ mainEnemyId: null, status: 'unmapped_no_main_enemy', viewerEquipCandidates: Object.freeze([]) }),
  hell_hound: Object.freeze({ mainEnemyId: null, status: 'unmapped_no_main_enemy', viewerEquipCandidates: Object.freeze([]) }),
  grave_wraith: Object.freeze({ mainEnemyId: null, status: 'unmapped_no_main_enemy', viewerEquipCandidates: Object.freeze([]) }),
  act_boss_ashen_lord: Object.freeze({ mainEnemyId: 'azgorath', status: 'candidate_preview_name_mismatch', viewerEquipCandidates: Object.freeze(['flame_sword', 'crown_helm']) }),
});

// 엔진 v4.2 공용 23관절. 자세(biped/quadruped/floating)와 무관하게 같은
// 관절 집합을 쓰며, 자세 차이는 파츠 형태/비율로 표현한다.
// 예: 지옥 사냥개의 앞다리는 upper_arm/forearm/hand, 뒷다리는
// thigh/shin/foot를 쓰고, 무덤 망령의 다리는 수의(shroud) 자락이다.
// tail 관절은 이족 보행에서는 망토/자락, 사냥개에서는 실제 꼬리다.
export const JOINT_NAMES = Object.freeze([
  'root', 'pelvis', 'spine', 'chest', 'neck', 'head',
  'shoulder_l', 'upper_arm_l', 'forearm_l', 'hand_l',
  'shoulder_r', 'upper_arm_r', 'forearm_r', 'hand_r',
  'thigh_l', 'shin_l', 'foot_l',
  'thigh_r', 'shin_r', 'foot_r',
  'jaw', 'tail', 'accessory',
]);

export const JOINT_PARENTS = Object.freeze({
  root: null,
  pelvis: 'root',
  spine: 'pelvis',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  shoulder_l: 'chest',
  upper_arm_l: 'shoulder_l',
  forearm_l: 'upper_arm_l',
  hand_l: 'forearm_l',
  shoulder_r: 'chest',
  upper_arm_r: 'shoulder_r',
  forearm_r: 'upper_arm_r',
  hand_r: 'forearm_r',
  thigh_l: 'pelvis',
  shin_l: 'thigh_l',
  foot_l: 'shin_l',
  thigh_r: 'pelvis',
  shin_r: 'thigh_r',
  foot_r: 'shin_r',
  jaw: 'head',
  tail: 'pelvis',
  accessory: 'head',
});

// 제안 공용 5소켓(실제 V4 장비 소켓 아님, COMMON_SOCKET_TO_V42 참조). EE3 소켓 id는
// socketBindings에서 이 공용 소켓 중 하나에 바인딩되며, EE3의 bone
// 이름(paw_fr 등)은 ee3Bone 문자열로 함께 남겨 이름 정렬을 추적한다.
export const COMMON_SOCKETS = Object.freeze([
  Object.freeze({ id: 'socket_hand_r', joint: 'hand_r' }),
  Object.freeze({ id: 'socket_hand_l', joint: 'hand_l' }),
  Object.freeze({ id: 'socket_back', joint: 'spine' }),
  Object.freeze({ id: 'socket_head', joint: 'head' }),
  Object.freeze({ id: 'socket_jaw', joint: 'jaw' }),
]);

// EE2 재질 코드 중 몬스터가 쓰는 4종 (EE3 MATERIAL_CODE_REFS와 동일).
export const MATERIAL_CODE_REFS = Object.freeze([
  'STEEL_BLADE',
  'DARK_IRON',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

export const PART_SHAPES = Object.freeze([
  'box', 'capsule', 'sphere', 'cylinder', 'cone', 'wedge', 'plane',
]);

// 등급별 삼각형 예산 상한. 빌더의 triangleBudget은 이 상한을 넘을 수 없고,
// 파츠 삼각형 합은 triangleBudget을 넘을 수 없다.
export const TRIANGLE_BUDGETS = Object.freeze({
  normal: 6000,
  elite: 8500,
  boss: 14000,
});

// EE3 아키타입 6종의 id (문자열 참조). 레지스트리는 정확히 이 집합을 덮어야 한다.
export const EXPECTED_ARCHETYPE_IDS = Object.freeze([
  'skeleton_warrior',
  'fallen_archer',
  'ashen_ghoul',
  'hell_hound',
  'grave_wraith',
  'act_boss_ashen_lord',
]);

export const BUILDER_LIMITS = Object.freeze({
  jointCount: 23,
  socketCount: 5,
  segmentRatioSumTolerance: 0.021,
  lengthRatio: Object.freeze([0.005, 1]),
  radiusRatio: Object.freeze([0.005, 0.5]),
  partTriangles: Object.freeze([4, 4000]),
  heightM: Object.freeze([0.5, 6]),
  headLengthTolerance: 0.03,
  torsoLengthTolerance: 0.06,
  legsLengthTolerance: 0.05,
  minMotionRefs: 2,
  bossMinMotionRefs: 3,
});

const POSTURES = Object.freeze(['biped', 'quadruped', 'floating']);
const TIERS = Object.freeze(['normal', 'elite', 'boss']);
const ID_RE = /^[a-z][a-z0-9_]*$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// 복제 금지 키: EE2 PBR 값과 EE3 소켓 변환값. 엄격 키 검사가 함께 막지만,
// 오류 메시지를 명확히 하기 위해 따로 구분한다.
const PBR_KEYS = new Set(['roughness', 'metalness', 'emissiveIntensity', 'colorHex', 'wetMask', 'aoStrength', 'rimPower']);
const TIMING_KEYS = new Set(['windupMs', 'strikeMs', 'recoverMs', 'cooldownMs', 'hitAtMs', 'totalMs', 'telegraphMs']);
const TIMING_RANGES = Object.freeze({
  windupMs: [80, 2000], strikeMs: [40, 1000], recoverMs: [80, 3000],
  cooldownMs: [0, 10000], hitAtMs: [0, 3000], totalMs: [0, 6000], telegraphMs: [0, 2000],
});
const BUILDER_KEYS = new Set([
  'id', 'nameKo', 'tier', 'posture', 'archetypeRef', 'segmentRatios',
  'parts', 'socketBindings', 'motionRefs', 'triangleBudget',
]);
const PART_KEYS = new Set([
  'joint', 'parent', 'shape', 'lengthRatio', 'radiusRatio',
  'materialCode', 'paletteSlot', 'triangles',
]);
const BINDING_KEYS = new Set(['ee3SocketId', 'commonSocket', 'joint', 'ee3Bone']);
const MOTION_REF_KEYS = new Set(['motionId', 'timingRef', 'override']);

// 기본 파츠 표: [관절, 형태, lengthRatio, radiusRatio, 삼각형, 슬롯 그룹].
// 아키타입별 차이는 슬롯 그룹 매핑과 관절 override로 표현하고,
// composeBuilder가 23관절 전체 파츠 목록으로 펼친다.
const BASE_PARTS = [
  ['root', 'sphere', 0.01, 0.02, 12, 'body'],
  ['pelvis', 'box', 0.08, 0.085, 240, 'body'],
  ['spine', 'capsule', 0.14, 0.075, 180, 'body'],
  ['chest', 'box', 0.16, 0.105, 420, 'body'],
  ['neck', 'cylinder', 0.05, 0.04, 90, 'body'],
  ['head', 'sphere', 0.14, 0.07, 520, 'head'],
  ['shoulder_l', 'sphere', 0.06, 0.055, 120, 'body'],
  ['upper_arm_l', 'capsule', 0.17, 0.045, 220, 'limb'],
  ['forearm_l', 'capsule', 0.15, 0.04, 200, 'limb'],
  ['hand_l', 'box', 0.09, 0.035, 260, 'hand'],
  ['shoulder_r', 'sphere', 0.06, 0.055, 120, 'body'],
  ['upper_arm_r', 'capsule', 0.17, 0.045, 220, 'limb'],
  ['forearm_r', 'capsule', 0.15, 0.04, 200, 'limb'],
  ['hand_r', 'box', 0.09, 0.035, 260, 'hand'],
  ['thigh_l', 'capsule', 0.24, 0.06, 300, 'limb'],
  ['shin_l', 'capsule', 0.22, 0.045, 240, 'limb'],
  ['foot_l', 'wedge', 0.06, 0.04, 180, 'limb'],
  ['thigh_r', 'capsule', 0.24, 0.06, 300, 'limb'],
  ['shin_r', 'capsule', 0.22, 0.045, 240, 'limb'],
  ['foot_r', 'wedge', 0.06, 0.04, 180, 'limb'],
  ['jaw', 'wedge', 0.05, 0.045, 160, 'head'],
  ['tail', 'cone', 0.2, 0.04, 200, 'accent'],
  ['accessory', 'cone', 0.1, 0.05, 300, 'accent'],
];

// 슬롯 그룹 -> [EE3 팔레트 슬롯, EE2 재질 코드]. 슬롯의 재질 코드는
// EE3 palette의 materialCode와 같은 문자열이며, PBR 값은 가져오지 않는다.
function composeBuilder(def) {
  const parts = BASE_PARTS.map(([joint, shape, lengthRatio, radiusRatio, triangles, group]) => {
    const [paletteSlot, materialCode] = def.slots[group];
    const part = {
      joint,
      parent: JOINT_PARENTS[joint],
      shape,
      lengthRatio,
      radiusRatio: round4(radiusRatio * def.radiusScale),
      materialCode,
      paletteSlot,
      triangles: Math.max(4, Math.round(triangles * def.triangleScale)),
    };
    const override = def.partOverrides[joint];
    if (override) Object.assign(part, override);
    return part;
  });
  return {
    id: def.id,
    nameKo: def.nameKo,
    tier: def.tier,
    posture: def.posture,
    archetypeRef: `ee3:${def.id}`,
    segmentRatios: { ...def.segmentRatios },
    parts,
    socketBindings: def.socketBindings.map((b) => ({ ...b })),
    motionRefs: def.motionIds.map((motionId) => ({
      motionId,
      timingRef: `ee3:motions.${motionId}`,
      override: null,
    })),
    triangleBudget: TRIANGLE_BUDGETS[def.tier],
  };
}

const BUILDER_DEFS = [
  {
    id: 'skeleton_warrior', nameKo: '해골 전사', tier: 'normal', posture: 'biped',
    segmentRatios: { head: 0.14, torso: 0.42, legs: 0.44 },
    radiusScale: 0.8, triangleScale: 1.0,
    slots: {
      body: ['armor', 'DARK_IRON'], head: ['bone', 'LEATHER_WORN'],
      limb: ['bone', 'LEATHER_WORN'], hand: ['bone', 'LEATHER_WORN'],
      accent: ['cloth', 'LEATHER_WORN'],
    },
    partOverrides: {
      tail: { shape: 'plane' },
      accessory: { paletteSlot: 'armor', materialCode: 'DARK_IRON' },
    },
    socketBindings: [
      { ee3SocketId: 'right_hand', commonSocket: 'socket_hand_r', joint: 'hand_r', ee3Bone: 'hand_r' },
      { ee3SocketId: 'left_hand', commonSocket: 'socket_hand_l', joint: 'hand_l', ee3Bone: 'hand_l' },
      { ee3SocketId: 'back', commonSocket: 'socket_back', joint: 'spine', ee3Bone: 'spine' },
    ],
    motionIds: ['slash', 'shield_bash'],
  },
  {
    id: 'fallen_archer', nameKo: '타락 궁수', tier: 'normal', posture: 'biped',
    segmentRatios: { head: 0.13, torso: 0.43, legs: 0.44 },
    radiusScale: 0.75, triangleScale: 1.0,
    slots: {
      body: ['armor', 'LEATHER_WORN'], head: ['hood', 'LEATHER_WORN'],
      limb: ['armor', 'LEATHER_WORN'], hand: ['armor', 'LEATHER_WORN'],
      accent: ['hood', 'LEATHER_WORN'],
    },
    partOverrides: {
      head: { lengthRatio: 0.13 },
      upper_arm_l: { lengthRatio: 0.18 }, upper_arm_r: { lengthRatio: 0.18 },
      forearm_l: { lengthRatio: 0.16 }, forearm_r: { lengthRatio: 0.16 },
      hand_l: { lengthRatio: 0.1 }, hand_r: { lengthRatio: 0.1 },
      tail: { shape: 'plane' },
    },
    socketBindings: [
      { ee3SocketId: 'left_hand', commonSocket: 'socket_hand_l', joint: 'hand_l', ee3Bone: 'hand_l' },
      { ee3SocketId: 'right_hand', commonSocket: 'socket_hand_r', joint: 'hand_r', ee3Bone: 'hand_r' },
      { ee3SocketId: 'back', commonSocket: 'socket_back', joint: 'spine', ee3Bone: 'spine' },
    ],
    motionIds: ['aimed_shot', 'quick_shot', 'dagger_stab'],
  },
  {
    id: 'ashen_ghoul', nameKo: '잿빛 구울', tier: 'normal', posture: 'biped',
    segmentRatios: { head: 0.15, torso: 0.45, legs: 0.4 },
    radiusScale: 0.9, triangleScale: 1.05,
    slots: {
      body: ['hide', 'LEATHER_WORN'], head: ['hide', 'LEATHER_WORN'],
      limb: ['hide', 'LEATHER_WORN'], hand: ['claws', 'STEEL_BLADE'],
      accent: ['rags', 'LEATHER_WORN'],
    },
    partOverrides: {
      head: { lengthRatio: 0.15 },
      pelvis: { paletteSlot: 'rags' },
      upper_arm_l: { lengthRatio: 0.21 }, upper_arm_r: { lengthRatio: 0.21 },
      forearm_l: { lengthRatio: 0.2 }, forearm_r: { lengthRatio: 0.2 },
      hand_l: { lengthRatio: 0.11, shape: 'wedge' },
      hand_r: { lengthRatio: 0.11, shape: 'wedge' },
      thigh_l: { lengthRatio: 0.21 }, thigh_r: { lengthRatio: 0.21 },
      shin_l: { lengthRatio: 0.19 }, shin_r: { lengthRatio: 0.19 },
      tail: { shape: 'plane' },
    },
    socketBindings: [
      { ee3SocketId: 'right_claw', commonSocket: 'socket_hand_r', joint: 'hand_r', ee3Bone: 'hand_r' },
      { ee3SocketId: 'left_claw', commonSocket: 'socket_hand_l', joint: 'hand_l', ee3Bone: 'hand_l' },
      { ee3SocketId: 'jaw', commonSocket: 'socket_jaw', joint: 'jaw', ee3Bone: 'head' },
    ],
    motionIds: ['claw_swipe', 'lunge_bite'],
  },
  {
    id: 'hell_hound', nameKo: '지옥 사냥개', tier: 'elite', posture: 'quadruped',
    segmentRatios: { head: 0.2, torso: 0.5, legs: 0.3 },
    radiusScale: 1.0, triangleScale: 1.2,
    slots: {
      body: ['hide', 'LEATHER_WORN'], head: ['hide', 'LEATHER_WORN'],
      limb: ['hide', 'LEATHER_WORN'], hand: ['hide', 'LEATHER_WORN'],
      accent: ['ember', 'RUNE_GLOW'],
    },
    partOverrides: {
      pelvis: { lengthRatio: 0.1 },
      spine: { lengthRatio: 0.17 },
      chest: { lengthRatio: 0.17, radiusRatio: 0.11 },
      neck: { lengthRatio: 0.06, paletteSlot: 'collar', materialCode: 'DARK_IRON' },
      head: { lengthRatio: 0.2, radiusRatio: 0.085, shape: 'wedge' },
      jaw: { lengthRatio: 0.12, paletteSlot: 'fangs', materialCode: 'STEEL_BLADE' },
      upper_arm_l: { lengthRatio: 0.16 }, upper_arm_r: { lengthRatio: 0.16 },
      forearm_l: { lengthRatio: 0.14 }, forearm_r: { lengthRatio: 0.14 },
      hand_l: { lengthRatio: 0.07 }, hand_r: { lengthRatio: 0.07 },
      thigh_l: { lengthRatio: 0.16 }, thigh_r: { lengthRatio: 0.16 },
      shin_l: { lengthRatio: 0.14 }, shin_r: { lengthRatio: 0.14 },
      foot_l: { lengthRatio: 0.05 }, foot_r: { lengthRatio: 0.05 },
      tail: { lengthRatio: 0.28, shape: 'capsule', paletteSlot: 'hide', materialCode: 'LEATHER_WORN' },
    },
    socketBindings: [
      { ee3SocketId: 'jaw', commonSocket: 'socket_jaw', joint: 'jaw', ee3Bone: 'head' },
      { ee3SocketId: 'front_right_claw', commonSocket: 'socket_hand_r', joint: 'hand_r', ee3Bone: 'paw_fr' },
      { ee3SocketId: 'front_left_claw', commonSocket: 'socket_hand_l', joint: 'hand_l', ee3Bone: 'paw_fl' },
    ],
    motionIds: ['bite', 'ember_breath'],
  },
  {
    id: 'grave_wraith', nameKo: '무덤 망령', tier: 'elite', posture: 'floating',
    segmentRatios: { head: 0.12, torso: 0.4, legs: 0.48 },
    radiusScale: 0.65, triangleScale: 1.15,
    slots: {
      body: ['shroud', 'LEATHER_WORN'], head: ['shroud', 'LEATHER_WORN'],
      limb: ['shroud', 'LEATHER_WORN'], hand: ['shroud', 'LEATHER_WORN'],
      accent: ['chains', 'DARK_IRON'],
    },
    partOverrides: {
      head: { lengthRatio: 0.12 },
      upper_arm_l: { lengthRatio: 0.2 }, upper_arm_r: { lengthRatio: 0.2 },
      forearm_l: { lengthRatio: 0.19 }, forearm_r: { lengthRatio: 0.19 },
      hand_l: { lengthRatio: 0.11 }, hand_r: { lengthRatio: 0.11 },
      thigh_l: { lengthRatio: 0.26, shape: 'cone' }, thigh_r: { lengthRatio: 0.26, shape: 'cone' },
      shin_l: { lengthRatio: 0.22, shape: 'cone' }, shin_r: { lengthRatio: 0.22, shape: 'cone' },
      foot_l: { lengthRatio: 0.12, shape: 'cone' }, foot_r: { lengthRatio: 0.12, shape: 'cone' },
      tail: { lengthRatio: 0.3, paletteSlot: 'shroud', materialCode: 'LEATHER_WORN' },
    },
    socketBindings: [
      { ee3SocketId: 'right_hand', commonSocket: 'socket_hand_r', joint: 'hand_r', ee3Bone: 'hand_r' },
      { ee3SocketId: 'left_hand', commonSocket: 'socket_hand_l', joint: 'hand_l', ee3Bone: 'hand_l' },
    ],
    motionIds: ['soul_drain', 'phase_stab'],
  },
  {
    id: 'act_boss_ashen_lord', nameKo: '액트 보스: 잿빛 군주', tier: 'boss', posture: 'biped',
    segmentRatios: { head: 0.11, torso: 0.45, legs: 0.44 },
    radiusScale: 1.35, triangleScale: 2.2,
    slots: {
      body: ['armor', 'DARK_IRON'], head: ['armor', 'DARK_IRON'],
      limb: ['armor', 'DARK_IRON'], hand: ['armor', 'DARK_IRON'],
      accent: ['runes', 'RUNE_GLOW'],
    },
    partOverrides: {
      head: { lengthRatio: 0.11 },
      upper_arm_l: { lengthRatio: 0.19 }, upper_arm_r: { lengthRatio: 0.19 },
      forearm_l: { lengthRatio: 0.17 }, forearm_r: { lengthRatio: 0.17 },
      hand_l: { lengthRatio: 0.1 }, hand_r: { lengthRatio: 0.1 },
      tail: { shape: 'plane', paletteSlot: 'cape', materialCode: 'LEATHER_WORN' },
    },
    socketBindings: [
      { ee3SocketId: 'right_hand', commonSocket: 'socket_hand_r', joint: 'hand_r', ee3Bone: 'hand_r' },
      { ee3SocketId: 'left_hand', commonSocket: 'socket_hand_l', joint: 'hand_l', ee3Bone: 'hand_l' },
      { ee3SocketId: 'back', commonSocket: 'socket_back', joint: 'spine', ee3Bone: 'spine' },
      { ee3SocketId: 'crown', commonSocket: 'socket_head', joint: 'head', ee3Bone: 'head' },
    ],
    motionIds: ['overhead_slam', 'sweeping_arc', 'rune_nova'],
  },
];

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function cloneFrozen(value) {
  return deepFreeze(JSON.parse(JSON.stringify(value)));
}

const BUILDERS = BUILDER_DEFS.map(composeBuilder);
deepFreeze(BUILDERS);
const BY_ID = new Map(BUILDERS.map((b) => [b.id, b]));
const SOCKET_BY_ID = new Map(COMMON_SOCKETS.map((s) => [s.id, s]));

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function inRange(value, [min, max]) {
  return isFiniteNumber(value) && value >= min && value <= max;
}

function hasPollutedKey(obj) {
  return Object.keys(obj).some((k) => POLLUTED_KEYS.has(k));
}

export function listMonsterBuilderIds() {
  return Object.freeze(BUILDERS.map((b) => b.id));
}

export function hasMonsterBuilder(id) {
  return typeof id === 'string' && BY_ID.has(id);
}

export function getMonsterBuilder(id) {
  if (!hasMonsterBuilder(id)) return null;
  return cloneFrozen(BY_ID.get(id));
}

export function listMonsterBuilders() {
  return cloneFrozen(BUILDERS);
}

export function getJointPart(archetypeId, jointName) {
  const builder = hasMonsterBuilder(archetypeId) ? BY_ID.get(archetypeId) : null;
  if (!builder || typeof jointName !== 'string') return null;
  const part = builder.parts.find((p) => p.joint === jointName);
  return part ? cloneFrozen(part) : null;
}

export function getSocketBinding(archetypeId, ee3SocketId) {
  const builder = hasMonsterBuilder(archetypeId) ? BY_ID.get(archetypeId) : null;
  if (!builder || typeof ee3SocketId !== 'string') return null;
  const binding = builder.socketBindings.find((b) => b.ee3SocketId === ee3SocketId);
  return binding ? cloneFrozen(binding) : null;
}

// 파츠 목록의 삼각형 합. 오염/비정수 입력은 null(fail-closed).
export function computeTriangleTotal(parts) {
  if (!Array.isArray(parts)) return null;
  let total = 0;
  for (const part of parts) {
    if (!isPlainObject(part) || hasPollutedKey(part)) return null;
    if (!Number.isInteger(part.triangles) || part.triangles < 0) return null;
    total += part.triangles;
  }
  return total;
}

export function getTriangleReport(archetypeId) {
  if (!hasMonsterBuilder(archetypeId)) return null;
  const builder = BY_ID.get(archetypeId);
  const total = computeTriangleTotal(builder.parts);
  const perJoint = {};
  for (const part of builder.parts) perJoint[part.joint] = part.triangles;
  return deepFreeze({
    id: builder.id,
    tier: builder.tier,
    total,
    budget: builder.triangleBudget,
    withinBudget: total <= builder.triangleBudget,
    perJoint,
  });
}

// 결정론적 파츠 스펙 빌드. heightM은 호출자가 EE3 spec에서 가져와 넘기는
// 값이며, 생략하면 단위 키(1m) 기준 비율 그대로 반환한다.
// 오염 입력/알 수 없는 아키타입은 null(fail-closed).
export function buildMonsterPartSpec(archetypeId, options) {
  if (!hasMonsterBuilder(archetypeId)) return null;
  let heightM = 1;
  let heightSource = 'unit';
  if (options !== undefined) {
    if (!isPlainObject(options) || hasPollutedKey(options)) return null;
    for (const key of Object.keys(options)) {
      if (key !== 'heightM') return null;
    }
    if (options.heightM !== undefined) {
      if (!inRange(options.heightM, BUILDER_LIMITS.heightM)) return null;
      heightM = options.heightM;
      heightSource = 'caller';
    }
  }
  const builder = BY_ID.get(archetypeId);
  const total = computeTriangleTotal(builder.parts);
  return deepFreeze({
    id: builder.id,
    archetypeRef: builder.archetypeRef,
    rigVersion: RIG_VERSION,
    heightM,
    heightSource,
    segmentRatios: { ...builder.segmentRatios },
    parts: builder.parts.map((part) => ({
      ...part,
      lengthM: round4(part.lengthRatio * heightM),
      radiusM: round4(part.radiusRatio * heightM),
    })),
    socketBindings: builder.socketBindings.map((b) => ({ ...b })),
    motionRefs: builder.motionRefs.map((m) => ({ ...m })),
    triangleTotal: total,
    triangleBudget: builder.triangleBudget,
    withinBudget: total <= builder.triangleBudget,
    preview: true,
    verification: { ...VERIFICATION_LEVELS },
    mainMapping: MONSTER_MAIN_MAPPING[archetypeId],
  });
}

export function validateMonsterBuilder(candidate) {
  const errors = [];
  try {
    validateOne(candidate, errors);
  } catch {
    errors.push('builder: unreadable candidate');
  }
  return Object.freeze(errors);
}

export function validateMonsterBuilders(candidate) {
  const errors = [];
  try {
    const list = candidate === undefined ? BUILDERS : candidate;
    if (!Array.isArray(list)) return Object.freeze(['registry: not an array']);
    const seen = new Set();
    for (const entry of list) {
      validateOne(entry, errors);
      if (isPlainObject(entry) && typeof entry.id === 'string') {
        if (seen.has(entry.id)) errors.push(`${entry.id}: duplicate id`);
        seen.add(entry.id);
      }
    }
    for (const id of EXPECTED_ARCHETYPE_IDS) {
      if (!seen.has(id)) errors.push(`registry: missing archetype ${id}`);
    }
    if (list.length !== EXPECTED_ARCHETYPE_IDS.length) {
      errors.push(`registry: expected ${EXPECTED_ARCHETYPE_IDS.length} builders`);
    }
  } catch {
    errors.push('registry: unreadable candidate');
  }
  return Object.freeze(errors);
}

function checkStrictKeys(obj, allowed, tag, what, errors) {
  for (const key of Object.keys(obj)) {
    if (allowed.has(key)) continue;
    if (PBR_KEYS.has(key)) errors.push(`${tag}: ${what} copies PBR value ${key} (use EE2 material code only)`);
    else if (TIMING_KEYS.has(key)) errors.push(`${tag}: ${what} copies motion timing ${key} without explicit override`);
    else errors.push(`${tag}: ${what} has unknown key ${key}`);
  }
}

function validateOne(b, errors) {
  if (!isPlainObject(b) || hasPollutedKey(b)) {
    errors.push('builder: not a plain object');
    return;
  }
  const tag = typeof b.id === 'string' && ID_RE.test(b.id) ? b.id : 'builder';
  const bad = (msg) => errors.push(`${tag}: ${msg}`);
  checkStrictKeys(b, BUILDER_KEYS, tag, 'builder', errors);

  if (typeof b.id !== 'string' || !ID_RE.test(b.id)) bad('invalid id');
  else if (!EXPECTED_ARCHETYPE_IDS.includes(b.id)) bad('unknown archetype id (not in EE3 registry)');
  if (typeof b.nameKo !== 'string' || b.nameKo.length === 0) bad('missing nameKo');
  if (!TIERS.includes(b.tier)) bad('invalid tier');
  if (!POSTURES.includes(b.posture)) bad('invalid posture');
  if (b.archetypeRef !== `ee3:${b.id}`) bad('archetypeRef must reference EE3 id');

  const seg = b.segmentRatios;
  let segValid = false;
  if (!isPlainObject(seg) || hasPollutedKey(seg)) {
    bad('missing segmentRatios');
  } else {
    checkStrictKeys(seg, new Set(['head', 'torso', 'legs']), tag, 'segmentRatios', errors);
    let sum = 0;
    segValid = true;
    for (const key of ['head', 'torso', 'legs']) {
      if (!isFiniteNumber(seg[key]) || seg[key] <= 0 || seg[key] >= 1) {
        bad(`segmentRatios.${key} out of range`);
        segValid = false;
      } else sum += seg[key];
    }
    if (segValid && Math.abs(sum - 1) > BUILDER_LIMITS.segmentRatioSumTolerance) {
      bad('segmentRatios do not sum to 1');
      segValid = false;
    }
  }

  // 파츠: 정확히 23관절, 누락/중복/미지 관절 금지.
  const partByJoint = new Map();
  if (!Array.isArray(b.parts)) {
    bad('parts is not an array');
  } else {
    if (b.parts.length !== BUILDER_LIMITS.jointCount) {
      bad(`expected ${BUILDER_LIMITS.jointCount} joint parts, got ${b.parts.length}`);
    }
    for (const part of b.parts) {
      if (!isPlainObject(part) || hasPollutedKey(part)) { bad('invalid part'); continue; }
      checkStrictKeys(part, PART_KEYS, tag, `part ${String(part.joint)}`, errors);
      if (typeof part.joint !== 'string' || !JOINT_NAMES.includes(part.joint)) {
        bad(`unknown joint ${String(part.joint)}`);
        continue;
      }
      if (partByJoint.has(part.joint)) bad(`duplicate joint ${part.joint}`);
      partByJoint.set(part.joint, part);
      if (part.parent !== JOINT_PARENTS[part.joint]) bad(`part ${part.joint} parent mismatch`);
      if (!PART_SHAPES.includes(part.shape)) bad(`part ${part.joint} invalid shape`);
      if (!inRange(part.lengthRatio, BUILDER_LIMITS.lengthRatio)) bad(`part ${part.joint} lengthRatio out of range`);
      if (!inRange(part.radiusRatio, BUILDER_LIMITS.radiusRatio)) bad(`part ${part.joint} radiusRatio out of range`);
      if (!MATERIAL_CODE_REFS.includes(part.materialCode)) bad(`part ${part.joint} unknown materialCode`);
      if (typeof part.paletteSlot !== 'string' || !ID_RE.test(part.paletteSlot)) {
        bad(`part ${part.joint} invalid paletteSlot`);
      }
      if (!Number.isInteger(part.triangles)
        || part.triangles < BUILDER_LIMITS.partTriangles[0]
        || part.triangles > BUILDER_LIMITS.partTriangles[1]) {
        bad(`part ${part.joint} triangles out of range`);
      }
    }
    for (const joint of JOINT_NAMES) {
      if (!partByJoint.has(joint)) bad(`missing joint ${joint}`);
    }
  }

  // 비율 정렬: 파츠 길이 합이 EE3 구간 비율과 허용 오차 안에서 맞아야 한다.
  if (segValid && partByJoint.size === BUILDER_LIMITS.jointCount) {
    const len = (joint) => partByJoint.get(joint).lengthRatio;
    const lensValid = JOINT_NAMES.every((j) => isFiniteNumber(len(j)));
    if (lensValid) {
      if (Math.abs(len('head') - seg.head) > BUILDER_LIMITS.headLengthTolerance) {
        bad('head part lengthRatio misaligned with segmentRatios.head');
      }
      const torsoLen = len('pelvis') + len('spine') + len('chest') + len('neck');
      if (Math.abs(torsoLen - seg.torso) > BUILDER_LIMITS.torsoLengthTolerance) {
        bad('torso part lengths misaligned with segmentRatios.torso');
      }
      for (const side of ['l', 'r']) {
        const legsLen = len(`thigh_${side}`) + len(`shin_${side}`);
        if (Math.abs(legsLen - seg.legs) > BUILDER_LIMITS.legsLengthTolerance) {
          bad(`leg part lengths (${side}) misaligned with segmentRatios.legs`);
        }
      }
    }
  }

  // 삼각형 예산.
  if (!Number.isInteger(b.triangleBudget) || b.triangleBudget <= 0) {
    bad('invalid triangleBudget');
  } else if (TIERS.includes(b.tier) && b.triangleBudget > TRIANGLE_BUDGETS[b.tier]) {
    bad(`triangleBudget exceeds ${b.tier} cap ${TRIANGLE_BUDGETS[b.tier]}`);
  }
  if (Array.isArray(b.parts)) {
    const total = computeTriangleTotal(b.parts);
    if (total === null) bad('triangle total unreadable');
    else if (Number.isInteger(b.triangleBudget) && total > b.triangleBudget) {
      bad(`triangle total ${total} exceeds budget ${b.triangleBudget}`);
    }
  }

  // 소켓 바인딩: EE3 소켓 id -> 공용 5소켓 중 하나.
  if (!Array.isArray(b.socketBindings) || b.socketBindings.length === 0) {
    bad('no socket bindings');
  } else {
    const seenSockets = new Set();
    for (const binding of b.socketBindings) {
      if (!isPlainObject(binding) || hasPollutedKey(binding)) { bad('invalid socket binding'); continue; }
      checkStrictKeys(binding, BINDING_KEYS, tag, 'socket binding', errors);
      if (typeof binding.ee3SocketId !== 'string' || !ID_RE.test(binding.ee3SocketId)) {
        bad('invalid ee3SocketId');
        continue;
      }
      if (seenSockets.has(binding.ee3SocketId)) bad(`duplicate socket binding ${binding.ee3SocketId}`);
      seenSockets.add(binding.ee3SocketId);
      const common = SOCKET_BY_ID.get(binding.commonSocket);
      if (!common) bad(`binding ${binding.ee3SocketId} unknown common socket`);
      else if (binding.joint !== common.joint) bad(`binding ${binding.ee3SocketId} joint mismatch with common socket`);
      if (typeof binding.ee3Bone !== 'string' || !ID_RE.test(binding.ee3Bone)) {
        bad(`binding ${binding.ee3SocketId} invalid ee3Bone`);
      }
    }
  }

  // 모션 참조: 타이밍은 EE3 참조만. 복제는 override로 명시해야 한다.
  const minRefs = b.tier === 'boss' ? BUILDER_LIMITS.bossMinMotionRefs : BUILDER_LIMITS.minMotionRefs;
  if (!Array.isArray(b.motionRefs) || b.motionRefs.length < minRefs) {
    bad(`fewer than ${minRefs} motion refs`);
  } else {
    const seenMotions = new Set();
    for (const ref of b.motionRefs) {
      if (!isPlainObject(ref) || hasPollutedKey(ref)) { bad('invalid motion ref'); continue; }
      checkStrictKeys(ref, MOTION_REF_KEYS, tag, 'motion ref', errors);
      if (typeof ref.motionId !== 'string' || !ID_RE.test(ref.motionId)) { bad('invalid motionId'); continue; }
      if (seenMotions.has(ref.motionId)) bad(`duplicate motion ref ${ref.motionId}`);
      seenMotions.add(ref.motionId);
      if (ref.timingRef !== `ee3:motions.${ref.motionId}`) bad(`motion ${ref.motionId} timingRef must reference EE3`);
      if (ref.override !== null && ref.override !== undefined) {
        const o = ref.override;
        if (!isPlainObject(o) || hasPollutedKey(o)) {
          bad(`motion ${ref.motionId} override is not a plain object`);
        } else {
          if (typeof o.reason !== 'string' || o.reason.length === 0) {
            bad(`motion ${ref.motionId} override requires a reason`);
          }
          for (const key of Object.keys(o)) {
            if (key === 'reason') continue;
            if (!TIMING_KEYS.has(key)) bad(`motion ${ref.motionId} override has unknown key ${key}`);
            else if (!inRange(o[key], TIMING_RANGES[key])) bad(`motion ${ref.motionId} override ${key} out of range`);
          }
        }
      }
    }
  }
}

// 실제 V4 리그 대조: 미매핑 본/소켓/모션이 있으면 ok:false 프리뷰로 보고한다.
// 모션 id(slash 등)는 실제 클립명(Idle/Run/Attack)이 아니므로 전부 미매핑이다.
export function validateAgainstV42Rig(archetypeId) {
  const builder = hasMonsterBuilder(archetypeId) ? BY_ID.get(archetypeId) : null;
  if (!builder) return null;
  const unmappedJoints = builder.parts
    .map((part) => part.joint)
    .filter((joint) => !JOINT_TO_V42_BONE[joint]);
  const mappedJoints = builder.parts
    .map((part) => ({ joint: part.joint, v42Bone: JOINT_TO_V42_BONE[part.joint] }))
    .filter((row) => row.v42Bone);
  const socketRows = builder.socketBindings.map((binding) => ({
    ee3SocketId: binding.ee3SocketId,
    commonSocket: binding.commonSocket,
    v42Socket: COMMON_SOCKET_TO_V42[binding.commonSocket] || null,
    v42Bone: JOINT_TO_V42_BONE[binding.joint] || null,
  }));
  const unmappedSockets = socketRows.filter((row) => !row.v42Socket);
  const unmappedMotions = builder.motionRefs.map((ref) => ref.motionId);
  const ok = unmappedJoints.length === 0 && unmappedSockets.length === 0
    && unmappedMotions.length === 0;
  return deepFreeze({
    id: builder.id,
    ok,
    status: ok ? 'rig_matched' : 'preview_unmapped',
    preview: true,
    mappedJointCount: mappedJoints.length,
    unmappedJoints,
    socketRows,
    unmappedSockets: unmappedSockets.map((row) => row.ee3SocketId),
    animationClips: [...V42_ANIMATION_CLIPS],
    unmappedMotions,
    mainMapping: MONSTER_MAIN_MAPPING[builder.id],
    verification: { ...VERIFICATION_LEVELS },
  });
}
