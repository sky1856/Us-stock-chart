// monster_3d_archetypes.js — EE3 몬스터 3D 아키타입 순수 데이터 모듈 (MUSE).
//
// 해골 전사·타락 궁수·잿빛 구울·지옥 사냥개·무덤 망령·액트 보스 6종의
// 3D 비율(proportions)·무기 소켓(weapon sockets)·색상/재질 코드(palette)·
// 공격 모션 타이밍(attack motions)을 결정론적 순수 데이터로 정의한다.
//
// - 순수 ES module: DOM 없음, 전역 난수 없음, 입력 -> 반환만 한다.
// - 재질 코드는 EE2 재질 코드 레지스트리와 이름만 맞춘 문자열 참조다.
//   파일 간 직접 import 의존은 만들지 않으며, 실제 재질 해석은 렌더러가
//   MATERIAL_CODE_REFS 이름으로 EE2 레지스트리를 조회해 수행한다.
// - 알 수 없는 아키타입/오염 입력은 fail-closed(null 또는 오류 목록)로 처리한다.
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 실제 3D 렌더링은 이 모듈 범위 밖이며 아직 검증되지 않았다.

export const MATERIAL_CODE_REFS = Object.freeze([
  'STEEL_BLADE',
  'DARK_IRON',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

export const WEAPON_KINDS = Object.freeze([
  'sword', 'greatsword', 'shield', 'bow', 'quiver', 'dagger',
  'staff', 'scythe', 'claw', 'bite',
]);

export const ARCHETYPE_LIMITS = Object.freeze({
  minArchetypes: 5,
  heightM: Object.freeze([0.5, 6]),
  radiusM: Object.freeze([0.1, 2]),
  segmentRatioSumTolerance: 0.021,
  socketOffsetM: Object.freeze([-3, 3]),
  socketRotationDeg: Object.freeze([-180, 180]),
  gripRadiusM: Object.freeze([0.01, 0.3]),
  windupMs: Object.freeze([80, 2000]),
  strikeMs: Object.freeze([40, 1000]),
  recoverMs: Object.freeze([80, 3000]),
  cooldownMs: Object.freeze([0, 10000]),
  rangeM: Object.freeze([0.3, 30]),
  arcDeg: Object.freeze([10, 360]),
  rootMotionM: Object.freeze([0, 5]),
  walkSpeedMps: Object.freeze([0, 8]),
  turnRateDegPerSec: Object.freeze([30, 720]),
  scaleMultiplier: Object.freeze([0.5, 3]),
  bossMinHeightM: 2.2,
  bossMinMotions: 3,
  minMotions: 2,
});

const POSTURES = Object.freeze(['biped', 'quadruped', 'floating']);
const TIERS = Object.freeze(['normal', 'elite', 'boss']);
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const ID_RE = /^[a-z][a-z0-9_]*$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// 비율(segmentRatios)은 전체 키(heightM)에 대한 머리/몸통/다리(또는 하체) 분율로
// 합이 1이어야 한다. 소켓 offset은 발밑 원점 기준 미터, rotation은 도(deg)다.
// 모션 hitAtMs는 모션 시작 기준 타격 판정 시점으로 windup 종료~strike 종료 사이이며,
// telegraphMs는 windupMs와 같아 예고가 선행 동작 전체를 덮는다.
const ARCHETYPES = [
  {
    id: 'skeleton_warrior',
    nameKo: '해골 전사',
    nameEn: 'Skeleton Warrior',
    tier: 'normal',
    posture: 'biped',
    heightM: 1.78,
    radiusM: 0.34,
    proportions: {
      segmentRatios: { head: 0.14, torso: 0.42, legs: 0.44 },
      shoulderWidthRatio: 0.26,
      stanceWidthRatio: 0.22,
      armLengthRatio: 0.42,
      hunchDeg: 8,
      bulk: 0.35,
    },
    sockets: [
      {
        id: 'right_hand', bone: 'hand_r', accepts: ['sword', 'dagger'],
        offsetM: { x: 0.34, y: 0.95, z: 0.05 },
        rotationDeg: { x: 0, y: 0, z: -90 }, gripRadiusM: 0.035,
      },
      {
        id: 'left_hand', bone: 'hand_l', accepts: ['shield'],
        offsetM: { x: -0.36, y: 1.0, z: 0.08 },
        rotationDeg: { x: 0, y: 90, z: 0 }, gripRadiusM: 0.04,
      },
      {
        id: 'back', bone: 'spine', accepts: ['greatsword', 'scythe'],
        offsetM: { x: 0.08, y: 1.35, z: -0.18 },
        rotationDeg: { x: 15, y: 0, z: 35 }, gripRadiusM: 0.035,
      },
    ],
    palette: [
      { slot: 'bone', materialCode: 'LEATHER_WORN', colorHex: '#D8CFB4', roughness: 0.85, metalness: 0.0, emissiveIntensity: 0 },
      { slot: 'armor', materialCode: 'DARK_IRON', colorHex: '#3A3F46', roughness: 0.55, metalness: 0.85, emissiveIntensity: 0 },
      { slot: 'blade', materialCode: 'STEEL_BLADE', colorHex: '#B9C2CC', roughness: 0.3, metalness: 0.95, emissiveIntensity: 0 },
      { slot: 'eyes', materialCode: 'RUNE_GLOW', colorHex: '#7FE7FF', roughness: 0.2, metalness: 0.0, emissiveIntensity: 1.6 },
      { slot: 'cloth', materialCode: 'LEATHER_WORN', colorHex: '#4A3A2C', roughness: 0.95, metalness: 0.0, emissiveIntensity: 0 },
    ],
    motions: [
      {
        id: 'slash', nameKo: '베기', socketId: 'right_hand',
        windupMs: 420, strikeMs: 180, recoverMs: 520, cooldownMs: 900,
        hitAtMs: 540, totalMs: 1120, rangeM: 1.9, arcDeg: 110,
        rootMotionM: 0.35, telegraphMs: 420, telegraphColorHex: '#FFD27F',
      },
      {
        id: 'shield_bash', nameKo: '방패 치기', socketId: 'left_hand',
        windupMs: 300, strikeMs: 140, recoverMs: 480, cooldownMs: 1600,
        hitAtMs: 400, totalMs: 920, rangeM: 1.4, arcDeg: 60,
        rootMotionM: 0.5, telegraphMs: 300, telegraphColorHex: '#FFB35C',
      },
    ],
    locomotion: { walkSpeedMps: 2.1, turnRateDegPerSec: 240, bobAmplitudeM: 0.03, bobFrequencyHz: 1.6 },
    hitbox: { radiusM: 0.36, heightM: 1.74 },
  },
  {
    id: 'fallen_archer',
    nameKo: '타락 궁수',
    nameEn: 'Fallen Archer',
    tier: 'normal',
    posture: 'biped',
    heightM: 1.72,
    radiusM: 0.3,
    proportions: {
      segmentRatios: { head: 0.13, torso: 0.43, legs: 0.44 },
      shoulderWidthRatio: 0.24,
      stanceWidthRatio: 0.2,
      armLengthRatio: 0.44,
      hunchDeg: 12,
      bulk: 0.3,
    },
    sockets: [
      {
        id: 'left_hand', bone: 'hand_l', accepts: ['bow'],
        offsetM: { x: -0.32, y: 1.15, z: 0.22 },
        rotationDeg: { x: 0, y: 0, z: 10 }, gripRadiusM: 0.03,
      },
      {
        id: 'right_hand', bone: 'hand_r', accepts: ['dagger'],
        offsetM: { x: 0.3, y: 0.9, z: 0.04 },
        rotationDeg: { x: 0, y: 0, z: -90 }, gripRadiusM: 0.03,
      },
      {
        id: 'back', bone: 'spine', accepts: ['quiver'],
        offsetM: { x: -0.1, y: 1.3, z: -0.2 },
        rotationDeg: { x: 20, y: 0, z: -30 }, gripRadiusM: 0.05,
      },
    ],
    palette: [
      { slot: 'hood', materialCode: 'LEATHER_WORN', colorHex: '#2E2A33', roughness: 0.95, metalness: 0.0, emissiveIntensity: 0 },
      { slot: 'armor', materialCode: 'LEATHER_WORN', colorHex: '#4C3B2A', roughness: 0.9, metalness: 0.05, emissiveIntensity: 0 },
      { slot: 'bow', materialCode: 'DARK_IRON', colorHex: '#241F1C', roughness: 0.6, metalness: 0.4, emissiveIntensity: 0 },
      { slot: 'arrowhead', materialCode: 'STEEL_BLADE', colorHex: '#AEB8C2', roughness: 0.35, metalness: 0.9, emissiveIntensity: 0 },
      { slot: 'eyes', materialCode: 'RUNE_GLOW', colorHex: '#B28CFF', roughness: 0.2, metalness: 0.0, emissiveIntensity: 1.4 },
    ],
    motions: [
      {
        id: 'aimed_shot', nameKo: '조준 사격', socketId: 'left_hand',
        windupMs: 850, strikeMs: 120, recoverMs: 650, cooldownMs: 1400,
        hitAtMs: 910, totalMs: 1620, rangeM: 18, arcDeg: 14,
        rootMotionM: 0, telegraphMs: 850, telegraphColorHex: '#FF5C5C',
      },
      {
        id: 'quick_shot', nameKo: '속사', socketId: 'left_hand',
        windupMs: 380, strikeMs: 100, recoverMs: 420, cooldownMs: 800,
        hitAtMs: 440, totalMs: 900, rangeM: 14, arcDeg: 22,
        rootMotionM: 0.1, telegraphMs: 380, telegraphColorHex: '#FFD27F',
      },
      {
        id: 'dagger_stab', nameKo: '단검 찌르기', socketId: 'right_hand',
        windupMs: 260, strikeMs: 130, recoverMs: 460, cooldownMs: 1100,
        hitAtMs: 350, totalMs: 850, rangeM: 1.5, arcDeg: 50,
        rootMotionM: 0.45, telegraphMs: 260, telegraphColorHex: '#FFB35C',
      },
    ],
    locomotion: { walkSpeedMps: 2.6, turnRateDegPerSec: 300, bobAmplitudeM: 0.025, bobFrequencyHz: 1.8 },
    hitbox: { radiusM: 0.32, heightM: 1.68 },
  },
  {
    id: 'ashen_ghoul',
    nameKo: '잿빛 구울',
    nameEn: 'Ashen Ghoul',
    tier: 'normal',
    posture: 'biped',
    heightM: 1.62,
    radiusM: 0.36,
    proportions: {
      segmentRatios: { head: 0.15, torso: 0.45, legs: 0.4 },
      shoulderWidthRatio: 0.3,
      stanceWidthRatio: 0.26,
      armLengthRatio: 0.52,
      hunchDeg: 34,
      bulk: 0.45,
    },
    sockets: [
      {
        id: 'right_claw', bone: 'hand_r', accepts: ['claw'],
        offsetM: { x: 0.4, y: 0.72, z: 0.18 },
        rotationDeg: { x: 20, y: 0, z: -60 }, gripRadiusM: 0.045,
      },
      {
        id: 'left_claw', bone: 'hand_l', accepts: ['claw'],
        offsetM: { x: -0.4, y: 0.72, z: 0.18 },
        rotationDeg: { x: 20, y: 0, z: 60 }, gripRadiusM: 0.045,
      },
      {
        id: 'jaw', bone: 'head', accepts: ['bite'],
        offsetM: { x: 0, y: 1.38, z: 0.22 },
        rotationDeg: { x: 10, y: 0, z: 0 }, gripRadiusM: 0.06,
      },
    ],
    palette: [
      { slot: 'hide', materialCode: 'LEATHER_WORN', colorHex: '#8A8D84', roughness: 0.92, metalness: 0.0, emissiveIntensity: 0 },
      { slot: 'claws', materialCode: 'STEEL_BLADE', colorHex: '#CFC8B0', roughness: 0.45, metalness: 0.1, emissiveIntensity: 0 },
      { slot: 'rags', materialCode: 'LEATHER_WORN', colorHex: '#3B3833', roughness: 1.0, metalness: 0.0, emissiveIntensity: 0 },
      { slot: 'eyes', materialCode: 'RUNE_GLOW', colorHex: '#FFD23F', roughness: 0.2, metalness: 0.0, emissiveIntensity: 1.2 },
    ],
    motions: [
      {
        id: 'claw_swipe', nameKo: '발톱 휘두르기', socketId: 'right_claw',
        windupMs: 340, strikeMs: 160, recoverMs: 440, cooldownMs: 700,
        hitAtMs: 450, totalMs: 940, rangeM: 1.7, arcDeg: 100,
        rootMotionM: 0.4, telegraphMs: 340, telegraphColorHex: '#FFD27F',
      },
      {
        id: 'lunge_bite', nameKo: '도약 물기', socketId: 'jaw',
        windupMs: 560, strikeMs: 240, recoverMs: 700, cooldownMs: 2000,
        hitAtMs: 720, totalMs: 1500, rangeM: 3.2, arcDeg: 45,
        rootMotionM: 2.2, telegraphMs: 560, telegraphColorHex: '#FF5C5C',
      },
    ],
    locomotion: { walkSpeedMps: 3.1, turnRateDegPerSec: 330, bobAmplitudeM: 0.05, bobFrequencyHz: 2.2 },
    hitbox: { radiusM: 0.38, heightM: 1.55 },
  },
  {
    id: 'hell_hound',
    nameKo: '지옥 사냥개',
    nameEn: 'Hell Hound',
    tier: 'elite',
    posture: 'quadruped',
    heightM: 1.05,
    radiusM: 0.55,
    proportions: {
      segmentRatios: { head: 0.2, torso: 0.5, legs: 0.3 },
      shoulderWidthRatio: 0.34,
      stanceWidthRatio: 0.3,
      armLengthRatio: 0.3,
      hunchDeg: 4,
      bulk: 0.55,
    },
    sockets: [
      {
        id: 'jaw', bone: 'head', accepts: ['bite'],
        offsetM: { x: 0, y: 0.82, z: 0.62 },
        rotationDeg: { x: 0, y: 0, z: 0 }, gripRadiusM: 0.07,
      },
      {
        id: 'front_right_claw', bone: 'paw_fr', accepts: ['claw'],
        offsetM: { x: 0.22, y: 0.12, z: 0.42 },
        rotationDeg: { x: 0, y: 0, z: 0 }, gripRadiusM: 0.05,
      },
      {
        id: 'front_left_claw', bone: 'paw_fl', accepts: ['claw'],
        offsetM: { x: -0.22, y: 0.12, z: 0.42 },
        rotationDeg: { x: 0, y: 0, z: 0 }, gripRadiusM: 0.05,
      },
    ],
    palette: [
      { slot: 'hide', materialCode: 'LEATHER_WORN', colorHex: '#2B2320', roughness: 0.95, metalness: 0.0, emissiveIntensity: 0 },
      { slot: 'fangs', materialCode: 'STEEL_BLADE', colorHex: '#E4DCC4', roughness: 0.4, metalness: 0.05, emissiveIntensity: 0 },
      { slot: 'collar', materialCode: 'DARK_IRON', colorHex: '#33272B', roughness: 0.5, metalness: 0.8, emissiveIntensity: 0 },
      { slot: 'ember', materialCode: 'RUNE_GLOW', colorHex: '#FF6A2A', roughness: 0.3, metalness: 0.0, emissiveIntensity: 2.2 },
    ],
    motions: [
      {
        id: 'bite', nameKo: '물기', socketId: 'jaw',
        windupMs: 300, strikeMs: 140, recoverMs: 420, cooldownMs: 650,
        hitAtMs: 390, totalMs: 860, rangeM: 1.6, arcDeg: 55,
        rootMotionM: 0.55, telegraphMs: 300, telegraphColorHex: '#FFB35C',
      },
      {
        id: 'ember_breath', nameKo: '불씨 숨결', socketId: 'jaw',
        windupMs: 900, strikeMs: 600, recoverMs: 800, cooldownMs: 3500,
        hitAtMs: 1200, totalMs: 2300, rangeM: 5.5, arcDeg: 40,
        rootMotionM: 0, telegraphMs: 900, telegraphColorHex: '#FF5C5C',
      },
    ],
    locomotion: { walkSpeedMps: 4.4, turnRateDegPerSec: 360, bobAmplitudeM: 0.04, bobFrequencyHz: 2.6 },
    hitbox: { radiusM: 0.58, heightM: 1.0 },
  },
  {
    id: 'grave_wraith',
    nameKo: '무덤 망령',
    nameEn: 'Grave Wraith',
    tier: 'elite',
    posture: 'floating',
    heightM: 1.95,
    radiusM: 0.32,
    proportions: {
      segmentRatios: { head: 0.12, torso: 0.4, legs: 0.48 },
      shoulderWidthRatio: 0.27,
      stanceWidthRatio: 0.12,
      armLengthRatio: 0.5,
      hunchDeg: 18,
      bulk: 0.22,
    },
    sockets: [
      {
        id: 'right_hand', bone: 'hand_r', accepts: ['staff', 'dagger'],
        offsetM: { x: 0.36, y: 1.25, z: 0.1 },
        rotationDeg: { x: 0, y: 0, z: -70 }, gripRadiusM: 0.03,
      },
      {
        id: 'left_hand', bone: 'hand_l', accepts: ['dagger'],
        offsetM: { x: -0.36, y: 1.2, z: 0.1 },
        rotationDeg: { x: 0, y: 0, z: 70 }, gripRadiusM: 0.03,
      },
    ],
    palette: [
      { slot: 'shroud', materialCode: 'LEATHER_WORN', colorHex: '#232A30', roughness: 0.98, metalness: 0.0, emissiveIntensity: 0 },
      { slot: 'chains', materialCode: 'DARK_IRON', colorHex: '#2E343A', roughness: 0.45, metalness: 0.9, emissiveIntensity: 0 },
      { slot: 'blade', materialCode: 'STEEL_BLADE', colorHex: '#C7D2DA', roughness: 0.25, metalness: 0.95, emissiveIntensity: 0 },
      { slot: 'eyes', materialCode: 'RUNE_GLOW', colorHex: '#8CFFD1', roughness: 0.2, metalness: 0.0, emissiveIntensity: 1.8 },
    ],
    motions: [
      {
        id: 'soul_drain', nameKo: '영혼 흡수', socketId: 'right_hand',
        windupMs: 1000, strikeMs: 500, recoverMs: 700, cooldownMs: 3000,
        hitAtMs: 1250, totalMs: 2200, rangeM: 7, arcDeg: 30,
        rootMotionM: 0, telegraphMs: 1000, telegraphColorHex: '#B28CFF',
      },
      {
        id: 'phase_stab', nameKo: '위상 찌르기', socketId: 'left_hand',
        windupMs: 480, strikeMs: 160, recoverMs: 560, cooldownMs: 1800,
        hitAtMs: 580, totalMs: 1200, rangeM: 2.4, arcDeg: 40,
        rootMotionM: 1.6, telegraphMs: 480, telegraphColorHex: '#FF5C5C',
      },
    ],
    locomotion: { walkSpeedMps: 2.8, turnRateDegPerSec: 270, bobAmplitudeM: 0.09, bobFrequencyHz: 0.9 },
    hitbox: { radiusM: 0.34, heightM: 1.85 },
  },
  {
    id: 'act_boss_ashen_lord',
    nameKo: '액트 보스: 잿빛 군주',
    nameEn: 'Act Boss: Ashen Lord',
    tier: 'boss',
    posture: 'biped',
    heightM: 2.85,
    radiusM: 0.62,
    proportions: {
      segmentRatios: { head: 0.11, torso: 0.45, legs: 0.44 },
      shoulderWidthRatio: 0.34,
      stanceWidthRatio: 0.28,
      armLengthRatio: 0.46,
      hunchDeg: 6,
      bulk: 0.8,
    },
    sockets: [
      {
        id: 'right_hand', bone: 'hand_r', accepts: ['greatsword', 'sword'],
        offsetM: { x: 0.58, y: 1.55, z: 0.1 },
        rotationDeg: { x: 0, y: 0, z: -90 }, gripRadiusM: 0.055,
      },
      {
        id: 'left_hand', bone: 'hand_l', accepts: ['shield', 'staff'],
        offsetM: { x: -0.6, y: 1.6, z: 0.12 },
        rotationDeg: { x: 0, y: 90, z: 0 }, gripRadiusM: 0.055,
      },
      {
        id: 'back', bone: 'spine', accepts: ['scythe', 'greatsword'],
        offsetM: { x: 0.14, y: 2.2, z: -0.3 },
        rotationDeg: { x: 15, y: 0, z: 35 }, gripRadiusM: 0.05,
      },
      {
        id: 'crown', bone: 'head', accepts: ['staff'],
        offsetM: { x: 0, y: 2.78, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 0 }, gripRadiusM: 0.08,
      },
    ],
    palette: [
      { slot: 'armor', materialCode: 'DARK_IRON', colorHex: '#23262B', roughness: 0.42, metalness: 0.9, emissiveIntensity: 0 },
      { slot: 'blade', materialCode: 'STEEL_BLADE', colorHex: '#D3DBE2', roughness: 0.22, metalness: 0.97, emissiveIntensity: 0 },
      { slot: 'cape', materialCode: 'LEATHER_WORN', colorHex: '#3A1F24', roughness: 0.95, metalness: 0.0, emissiveIntensity: 0 },
      { slot: 'runes', materialCode: 'RUNE_GLOW', colorHex: '#FF8A3D', roughness: 0.25, metalness: 0.0, emissiveIntensity: 2.4 },
      { slot: 'eyes', materialCode: 'RUNE_GLOW', colorHex: '#FF4A2A', roughness: 0.2, metalness: 0.0, emissiveIntensity: 2.0 },
    ],
    motions: [
      {
        id: 'overhead_slam', nameKo: '내리찍기', socketId: 'right_hand',
        windupMs: 1100, strikeMs: 260, recoverMs: 950, cooldownMs: 2600,
        hitAtMs: 1280, totalMs: 2310, rangeM: 3.4, arcDeg: 70,
        rootMotionM: 0.7, telegraphMs: 1100, telegraphColorHex: '#FF5C5C',
      },
      {
        id: 'sweeping_arc', nameKo: '휩쓸기', socketId: 'right_hand',
        windupMs: 720, strikeMs: 320, recoverMs: 800, cooldownMs: 2200,
        hitAtMs: 900, totalMs: 1840, rangeM: 3.8, arcDeg: 210,
        rootMotionM: 0.4, telegraphMs: 720, telegraphColorHex: '#FFB35C',
      },
      {
        id: 'rune_nova', nameKo: '룬 폭발', socketId: 'crown',
        windupMs: 1400, strikeMs: 420, recoverMs: 1100, cooldownMs: 6000,
        hitAtMs: 1600, totalMs: 2920, rangeM: 6.5, arcDeg: 360,
        rootMotionM: 0, telegraphMs: 1400, telegraphColorHex: '#B28CFF',
      },
    ],
    locomotion: { walkSpeedMps: 2.4, turnRateDegPerSec: 150, bobAmplitudeM: 0.02, bobFrequencyHz: 1.1 },
    hitbox: { radiusM: 0.66, heightM: 2.78 },
  },
];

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

deepFreeze(ARCHETYPES);
const BY_ID = new Map(ARCHETYPES.map((a) => [a.id, a]));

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

export function listMonsterArchetypeIds() {
  return Object.freeze(ARCHETYPES.map((a) => a.id));
}

export function hasMonsterArchetype(id) {
  return typeof id === 'string' && BY_ID.has(id);
}

export function getMonsterArchetype(id) {
  if (!hasMonsterArchetype(id)) return null;
  return cloneFrozen(BY_ID.get(id));
}

export function listMonsterArchetypes() {
  return cloneFrozen(ARCHETYPES);
}

export function getWeaponSocket(archetypeId, socketId) {
  const archetype = hasMonsterArchetype(archetypeId) ? BY_ID.get(archetypeId) : null;
  if (!archetype || typeof socketId !== 'string') return null;
  const socket = archetype.sockets.find((s) => s.id === socketId);
  return socket ? cloneFrozen(socket) : null;
}

export function getAttackMotion(archetypeId, motionId) {
  const archetype = hasMonsterArchetype(archetypeId) ? BY_ID.get(archetypeId) : null;
  if (!archetype || typeof motionId !== 'string') return null;
  const motion = archetype.motions.find((m) => m.id === motionId);
  return motion ? cloneFrozen(motion) : null;
}

// 결정론적 스펙 빌드: scaleMultiplier만 허용하고 길이 계열 수치만 비례시킨다.
// 타이밍/비율/색상은 스케일과 무관하게 유지된다. 오염 입력은 null(fail-closed).
export function buildMonster3dSpec(archetypeId, options) {
  if (!hasMonsterArchetype(archetypeId)) return null;
  let scale = 1;
  if (options !== undefined) {
    if (!isPlainObject(options) || hasPollutedKey(options)) return null;
    for (const key of Object.keys(options)) {
      if (key !== 'scaleMultiplier') return null;
    }
    if (options.scaleMultiplier !== undefined) {
      if (!inRange(options.scaleMultiplier, ARCHETYPE_LIMITS.scaleMultiplier)) return null;
      scale = options.scaleMultiplier;
    }
  }
  const spec = JSON.parse(JSON.stringify(BY_ID.get(archetypeId)));
  spec.scaleMultiplier = scale;
  spec.heightM *= scale;
  spec.radiusM *= scale;
  spec.hitbox.radiusM *= scale;
  spec.hitbox.heightM *= scale;
  for (const socket of spec.sockets) {
    socket.offsetM.x *= scale;
    socket.offsetM.y *= scale;
    socket.offsetM.z *= scale;
    socket.gripRadiusM *= scale;
  }
  for (const motion of spec.motions) {
    motion.rangeM *= scale;
    motion.rootMotionM *= scale;
  }
  spec.locomotion.bobAmplitudeM *= scale;
  return deepFreeze(spec);
}

export function validateMonsterArchetype(candidate) {
  const errors = [];
  try {
    validateOne(candidate, errors);
  } catch {
    errors.push('archetype: unreadable candidate');
  }
  return Object.freeze(errors);
}

export function validateMonster3dArchetypes(candidate) {
  const errors = [];
  try {
    const list = candidate === undefined ? ARCHETYPES : candidate;
    if (!Array.isArray(list)) return Object.freeze(['registry: not an array']);
    if (list.length < ARCHETYPE_LIMITS.minArchetypes) {
      errors.push(`registry: fewer than ${ARCHETYPE_LIMITS.minArchetypes} archetypes`);
    }
    const seen = new Set();
    for (const entry of list) {
      validateOne(entry, errors);
      if (isPlainObject(entry) && typeof entry.id === 'string') {
        if (seen.has(entry.id)) errors.push(`${entry.id}: duplicate id`);
        seen.add(entry.id);
      }
    }
    if (!list.some((a) => isPlainObject(a) && a.tier === 'boss')) {
      errors.push('registry: no boss archetype');
    }
  } catch {
    errors.push('registry: unreadable candidate');
  }
  return Object.freeze(errors);
}

function validateOne(a, errors) {
  if (!isPlainObject(a) || hasPollutedKey(a)) {
    errors.push('archetype: not a plain object');
    return;
  }
  const tag = typeof a.id === 'string' && ID_RE.test(a.id) ? a.id : 'archetype';
  const bad = (msg) => errors.push(`${tag}: ${msg}`);

  if (typeof a.id !== 'string' || !ID_RE.test(a.id)) bad('invalid id');
  if (typeof a.nameKo !== 'string' || a.nameKo.length === 0) bad('missing nameKo');
  if (typeof a.nameEn !== 'string' || a.nameEn.length === 0) bad('missing nameEn');
  if (!TIERS.includes(a.tier)) bad('invalid tier');
  if (!POSTURES.includes(a.posture)) bad('invalid posture');
  if (!inRange(a.heightM, ARCHETYPE_LIMITS.heightM)) bad('heightM out of range');
  if (!inRange(a.radiusM, ARCHETYPE_LIMITS.radiusM)) bad('radiusM out of range');
  if (a.tier === 'boss' && !(isFiniteNumber(a.heightM) && a.heightM >= ARCHETYPE_LIMITS.bossMinHeightM)) {
    bad('boss below min height');
  }

  const p = a.proportions;
  if (!isPlainObject(p) || !isPlainObject(p.segmentRatios)) {
    bad('missing proportions');
  } else {
    const seg = p.segmentRatios;
    let sum = 0;
    for (const key of ['head', 'torso', 'legs']) {
      if (!isFiniteNumber(seg[key]) || seg[key] <= 0 || seg[key] >= 1) bad(`segmentRatios.${key} out of range`);
      else sum += seg[key];
    }
    if (Math.abs(sum - 1) > ARCHETYPE_LIMITS.segmentRatioSumTolerance) bad('segmentRatios do not sum to 1');
    for (const key of ['shoulderWidthRatio', 'stanceWidthRatio', 'armLengthRatio']) {
      if (!isFiniteNumber(p[key]) || p[key] <= 0 || p[key] > 1.5) bad(`${key} out of range`);
    }
    if (!inRange(p.hunchDeg, [0, 60])) bad('hunchDeg out of range');
    if (!inRange(p.bulk, [0, 1])) bad('bulk out of range');
  }

  const socketIds = new Set();
  if (!Array.isArray(a.sockets) || a.sockets.length === 0) {
    bad('no weapon sockets');
  } else {
    for (const s of a.sockets) {
      if (!isPlainObject(s) || typeof s.id !== 'string' || !ID_RE.test(s.id)) { bad('invalid socket'); continue; }
      if (socketIds.has(s.id)) bad(`duplicate socket ${s.id}`);
      socketIds.add(s.id);
      if (typeof s.bone !== 'string' || s.bone.length === 0) bad(`socket ${s.id} missing bone`);
      if (!Array.isArray(s.accepts) || s.accepts.length === 0
        || !s.accepts.every((w) => WEAPON_KINDS.includes(w))) bad(`socket ${s.id} invalid accepts`);
      if (!isPlainObject(s.offsetM)
        || !['x', 'y', 'z'].every((k) => inRange(s.offsetM[k], ARCHETYPE_LIMITS.socketOffsetM))) {
        bad(`socket ${s.id} offset out of range`);
      }
      if (!isPlainObject(s.rotationDeg)
        || !['x', 'y', 'z'].every((k) => inRange(s.rotationDeg[k], ARCHETYPE_LIMITS.socketRotationDeg))) {
        bad(`socket ${s.id} rotation out of range`);
      }
      if (!inRange(s.gripRadiusM, ARCHETYPE_LIMITS.gripRadiusM)) bad(`socket ${s.id} gripRadiusM out of range`);
    }
  }

  if (!Array.isArray(a.palette) || a.palette.length === 0) {
    bad('empty palette');
  } else {
    const slots = new Set();
    for (const entry of a.palette) {
      if (!isPlainObject(entry) || typeof entry.slot !== 'string' || entry.slot.length === 0) {
        bad('invalid palette entry'); continue;
      }
      if (slots.has(entry.slot)) bad(`duplicate palette slot ${entry.slot}`);
      slots.add(entry.slot);
      if (!MATERIAL_CODE_REFS.includes(entry.materialCode)) bad(`palette ${entry.slot} unknown materialCode`);
      if (typeof entry.colorHex !== 'string' || !HEX_RE.test(entry.colorHex)) bad(`palette ${entry.slot} invalid colorHex`);
      if (!inRange(entry.roughness, [0, 1])) bad(`palette ${entry.slot} roughness out of range`);
      if (!inRange(entry.metalness, [0, 1])) bad(`palette ${entry.slot} metalness out of range`);
      if (!inRange(entry.emissiveIntensity, [0, 3])) bad(`palette ${entry.slot} emissiveIntensity out of range`);
      if (entry.materialCode === 'RUNE_GLOW' && !(entry.emissiveIntensity >= 0.5)) {
        bad(`palette ${entry.slot} RUNE_GLOW must emit`);
      }
      if (entry.materialCode !== 'RUNE_GLOW' && entry.emissiveIntensity > 0.5) {
        bad(`palette ${entry.slot} non-glow material emits too much`);
      }
    }
  }

  const minMotions = a.tier === 'boss' ? ARCHETYPE_LIMITS.bossMinMotions : ARCHETYPE_LIMITS.minMotions;
  if (!Array.isArray(a.motions) || a.motions.length < minMotions) {
    bad(`fewer than ${minMotions} motions`);
  } else {
    const motionIds = new Set();
    for (const m of a.motions) {
      if (!isPlainObject(m) || typeof m.id !== 'string' || !ID_RE.test(m.id)) { bad('invalid motion'); continue; }
      if (motionIds.has(m.id)) bad(`duplicate motion ${m.id}`);
      motionIds.add(m.id);
      if (typeof m.nameKo !== 'string' || m.nameKo.length === 0) bad(`motion ${m.id} missing nameKo`);
      if (!socketIds.has(m.socketId)) bad(`motion ${m.id} references unknown socket`);
      if (!inRange(m.windupMs, ARCHETYPE_LIMITS.windupMs)) bad(`motion ${m.id} windupMs out of range`);
      if (!inRange(m.strikeMs, ARCHETYPE_LIMITS.strikeMs)) bad(`motion ${m.id} strikeMs out of range`);
      if (!inRange(m.recoverMs, ARCHETYPE_LIMITS.recoverMs)) bad(`motion ${m.id} recoverMs out of range`);
      if (!inRange(m.cooldownMs, ARCHETYPE_LIMITS.cooldownMs)) bad(`motion ${m.id} cooldownMs out of range`);
      if (isFiniteNumber(m.windupMs) && isFiniteNumber(m.strikeMs) && isFiniteNumber(m.recoverMs)) {
        if (m.totalMs !== m.windupMs + m.strikeMs + m.recoverMs) bad(`motion ${m.id} totalMs mismatch`);
        if (!isFiniteNumber(m.hitAtMs) || m.hitAtMs < m.windupMs || m.hitAtMs > m.windupMs + m.strikeMs) {
          bad(`motion ${m.id} hitAtMs outside strike phase`);
        }
      } else {
        bad(`motion ${m.id} timing not finite`);
      }
      if (m.telegraphMs !== m.windupMs) bad(`motion ${m.id} telegraph must cover windup`);
      if (typeof m.telegraphColorHex !== 'string' || !HEX_RE.test(m.telegraphColorHex)) {
        bad(`motion ${m.id} invalid telegraphColorHex`);
      }
      if (!inRange(m.rangeM, ARCHETYPE_LIMITS.rangeM)) bad(`motion ${m.id} rangeM out of range`);
      if (!inRange(m.arcDeg, ARCHETYPE_LIMITS.arcDeg)) bad(`motion ${m.id} arcDeg out of range`);
      if (!inRange(m.rootMotionM, ARCHETYPE_LIMITS.rootMotionM)) bad(`motion ${m.id} rootMotionM out of range`);
    }
  }

  const loco = a.locomotion;
  if (!isPlainObject(loco)) {
    bad('missing locomotion');
  } else {
    if (!inRange(loco.walkSpeedMps, ARCHETYPE_LIMITS.walkSpeedMps)) bad('walkSpeedMps out of range');
    if (!inRange(loco.turnRateDegPerSec, ARCHETYPE_LIMITS.turnRateDegPerSec)) bad('turnRateDegPerSec out of range');
    if (!inRange(loco.bobAmplitudeM, [0, 0.3])) bad('bobAmplitudeM out of range');
    if (!inRange(loco.bobFrequencyHz, [0, 4])) bad('bobFrequencyHz out of range');
    if (a.posture === 'floating' && !(loco.bobAmplitudeM > 0)) bad('floating archetype must bob');
  }

  const hitbox = a.hitbox;
  if (!isPlainObject(hitbox)) {
    bad('missing hitbox');
  } else {
    if (!isFiniteNumber(hitbox.radiusM) || hitbox.radiusM <= 0) bad('hitbox radius invalid');
    if (isFiniteNumber(a.radiusM) && isFiniteNumber(hitbox.radiusM) && hitbox.radiusM > a.radiusM * 1.5) {
      bad('hitbox radius exceeds body radius');
    }
    if (!isFiniteNumber(hitbox.heightM) || hitbox.heightM <= 0) bad('hitbox height invalid');
    if (isFiniteNumber(a.heightM) && isFiniteNumber(hitbox.heightM)
      && (hitbox.heightM > a.heightM * 1.05 || hitbox.heightM < a.heightM * 0.5)) {
      bad('hitbox height inconsistent with heightM');
    }
  }
}
