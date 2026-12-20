// JJ1 — 몬스터·보스 3D 아키타입 v4.3 팩 (순수 데이터 모듈).
// 본편 rules.js ENEMY_ORDER 5종 id를 그대로 쓰고, 다크초코 v4.3 규격
// (공용 23관절·5소켓, STD 재질 코드 8종, 스무딩 태그, 43_slash_vfx 속성색)에
// 맞춘 아키타입 "정의"만 제공한다. DOM·Math.random 없음, 기존 파일 수정 0.
//
// ⚠ 숫자는 전부 테스트 가설이다. 이 모듈 통과 = 데이터 정의 정합성만 뜻하며,
// 실제 GLB 로드·렌더·히트 판정·실기기 성능은 검증되지 않았다(VERIFICATION_LEVELS 참조).
// 기준 대조(수정 금지): medieval-guild/tools/darkchoco-v4/
//   30_character.js(23관절·5소켓) · 10_textures.js(STD.CODE_ORDER 8종)
//   20_geom.js(SMOOTH 태그) · 43_slash_vfx.js(VFX.CLASS_CFG 4속성) · README_v43.md

export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-qa',       // 이 모듈 QA가 확인하는 범위
  glbLoad: 'unverified',                  // 실제 GLB/메시 로드 미검증
  render: 'unverified',                   // 실제 3D 렌더·스무딩 적용 미검증
  hitJudgement: 'unverified',             // 히트박스/사거리 실제 판정 미검증
  realDevice: 'unverified',               // iPhone Safari 등 실기기 미검증
  numbersAreHypotheses: true,
});

/** v4.3 STD 재질 코드 8종 (10_textures.js STD.CODE_ORDER 대조). */
export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);

/** v4.3 선택적 곡면 스무딩 태그 (20_geom.js / README_v43 §1). null = 하드 엣지 유지. */
export const SMOOTH_TAGS = Object.freeze([
  'face', 'faceF', 'helmetDome', 'hood', 'pauldron', 'robe', 'kitRock', 'kitMoss', 'kitPine',
]);

/** 공용 23관절 (30_character.js CHAR.JOINTS 순서 그대로). */
export const JOINTS_23 = Object.freeze([
  'Root', 'Pelvis', 'Spine', 'Chest', 'Neck', 'Head',
  'L_Shoulder', 'L_UpperArm', 'L_Forearm', 'L_Hand',
  'R_Shoulder', 'R_UpperArm', 'R_Forearm', 'R_Hand',
  'L_Thigh', 'L_Shin', 'L_Foot', 'R_Thigh', 'R_Shin', 'R_Foot',
  'Cape_0', 'Cape_1', 'Cape_2',
]);

/** 공용 5소켓 (30_character.js CHAR.SOCKETS_BY_CLASS 공통 이름). */
export const SOCKETS_5 = Object.freeze([
  'HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket',
]);

/** 43_slash_vfx.js VFX.CLASS_CFG 4속성. */
export const VFX_CLASSES = Object.freeze({
  warrior: Object.freeze({ element: 'flame', ko: '화염' }),
  archer: Object.freeze({ element: 'frost', ko: '냉기' }),
  mage: Object.freeze({ element: 'arcane', ko: '아케인' }),
  assassin: Object.freeze({ element: 'dark', ko: '암흑' }),
});

/** 본편 rules.js ENEMY_ORDER 그대로. */
export const ENEMY_ORDER_V43 = Object.freeze([
  'skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath',
]);

const freezeDeep = (v) => {
  if (v && typeof v === 'object') { Object.values(v).forEach(freezeDeep); Object.freeze(v); }
  return v;
};
// 파츠: [id, ko, joint, socket|null, stdCode, smoothTag|null, tris(가설)]
const part = (id, ko, joint, socket, stdCode, smoothTag, tris) =>
  ({ id, ko, joint, socket, stdCode, smoothTag, tris });

// 공통 해골 몸통 파츠(스케일·재질만 아키타입별로 교체). 뼈는 STD 8종에 전용 코드가 없어
// ANCIENT_STONE을 프리뷰 프록시로 명시한다(실제 뼈 재질은 미매핑 — materialProxy 참조).
const skeletonBody = (boneCode, tris) => [
  part('skull', '두개골', 'Head', null, boneCode, 'face', tris.skull),
  part('jaw', '턱뼈', 'Head', null, boneCode, null, tris.jaw),
  part('ribcage', '늑골', 'Chest', null, boneCode, null, tris.ribcage),
  part('spine', '척추', 'Spine', null, boneCode, null, tris.spine),
  part('pelvis', '골반', 'Pelvis', null, boneCode, null, tris.pelvis),
  part('arm_l', '왼팔뼈', 'L_UpperArm', null, boneCode, null, tris.arm),
  part('arm_r', '오른팔뼈', 'R_UpperArm', null, boneCode, null, tris.arm),
  part('hand_l', '왼손뼈', 'L_Hand', null, boneCode, null, tris.hand),
  part('hand_r', '오른손뼈', 'R_Hand', null, boneCode, null, tris.hand),
  part('leg_l', '왼다리뼈', 'L_Thigh', null, boneCode, null, tris.leg),
  part('leg_r', '오른다리뼈', 'R_Thigh', null, boneCode, null, tris.leg),
  part('foot_l', '왼발뼈', 'L_Foot', null, boneCode, null, tris.foot),
  part('foot_r', '오른발뼈', 'R_Foot', null, boneCode, null, tris.foot),
];
const CAPE_UNMAPPED = ['Cape_0', 'Cape_1', 'Cape_2'].map((joint) =>
  ({ joint, reason: '망토 없음 — 관절은 유지하되 메시 미매핑(프리뷰에서 숨김)' }));
const alignedExcept = (unmapped) =>
  JOINTS_23.filter((j) => !unmapped.some((u) => u.joint === j));

function archetype(a) {
  a.jointMapping = { aligned: alignedExcept(a.unmappedJoints), unmapped: a.unmappedJoints };
  delete a.unmappedJoints;
  a.lod = { ...a.lod, full: a.parts.reduce((s, p) => s + p.tris, 0) };
  a.groundY = 0; // 발바닥 y=0 계약
  return freezeDeep(a);
}

export const ARCHETYPES = freezeDeep({
  skeleton_warrior: archetype({
    id: 'skeleton_warrior', ko: '해골 전사', en: 'SKELETON WARRIOR',
    scale: 1.0, heightM: 1.78, materialProxy: '뼈=ANCIENT_STONE 프리뷰 프록시(전용 뼈 코드 없음)',
    parts: [
      ...skeletonBody('ANCIENT_STONE', { skull: 1400, jaw: 300, ribcage: 1600, spine: 500, pelvis: 700, arm: 600, hand: 250, leg: 800, foot: 200 }),
      part('rusty_sword', '녹슨 검', 'R_Hand', 'R_SwordSocket', 'STEEL_BLADE', null, 900),
      part('wood_shield', '나무 방패', 'L_Hand', 'L_ShieldSocket', 'PINE_WOOD', null, 1100),
      part('torn_helm', '찢긴 투구', 'Head', 'HelmetSocket', 'DARK_IRON', 'helmetDome', 800),
    ],
    unmappedJoints: CAPE_UNMAPPED,
    socketMapping: { used: ['HelmetSocket', 'R_SwordSocket', 'L_ShieldSocket'],
      unused: [{ socket: 'L_PauldronSocket', reason: '견갑 없음' }, { socket: 'R_PauldronSocket', reason: '견갑 없음' }] },
    extraParts: [],
    motion: { idleSec: 2.4, runSec: 0.72, attack: { windupSec: 0.42, activeSec: 0.18, recoverSec: 0.55, hitAtSec: 0.51 } },
    vfxClass: 'warrior',
    lod: { lod0: 8200, mobile: 4600 },
    hitbox: { radius: 0.55, heightM: 1.78, range: 1.9, atkCdSec: 1.45, keepDist: null, ranged: false },
  }),
  skeleton_archer: archetype({
    id: 'skeleton_archer', ko: '해골 궁수', en: 'SKELETON ARCHER',
    scale: 0.97, heightM: 1.72, materialProxy: '뼈=ANCIENT_STONE 프리뷰 프록시(전용 뼈 코드 없음)',
    parts: [
      ...skeletonBody('ANCIENT_STONE', { skull: 1300, jaw: 280, ribcage: 1450, spine: 460, pelvis: 640, arm: 540, hand: 230, leg: 720, foot: 180 }),
      part('bone_bow', '뼈 활', 'L_Hand', 'L_ShieldSocket', 'PINE_WOOD', null, 1000),
      part('quiver', '화살통', 'Chest', null, 'PINE_WOOD', 'robe', 600),
      part('hood', '후드', 'Head', 'HelmetSocket', 'MOSS', 'hood', 700),
    ],
    unmappedJoints: CAPE_UNMAPPED,
    socketMapping: { used: ['HelmetSocket', 'L_ShieldSocket'],
      unused: [{ socket: 'L_PauldronSocket', reason: '견갑 없음' }, { socket: 'R_PauldronSocket', reason: '견갑 없음' },
        { socket: 'R_SwordSocket', reason: '활은 왼손 소켓 재사용, 오른손은 시위 당김' }] },
    extraParts: [{ part: 'arrow', anchorJoint: 'R_Hand', note: '투사체는 파츠가 아닌 별도 스폰 — 정의만 표기, 판정 미검증' }],
    motion: { idleSec: 2.8, runSec: 0.78, attack: { windupSec: 0.85, activeSec: 0.1, recoverSec: 0.45, hitAtSec: 0.9 } },
    vfxClass: 'archer',
    lod: { lod0: 7600, mobile: 4200 },
    hitbox: { radius: 0.5, heightM: 1.72, range: 9, atkCdSec: 2.1, keepDist: 6, ranged: true },
  }),
  skeleton_champion: archetype({
    id: 'skeleton_champion', ko: '심연의 기사', en: 'SKELETON CHAMPION',
    scale: 1.28, heightM: 2.28, materialProxy: '뼈=ANCIENT_STONE 프리뷰 프록시, 갑옷=DARK_IRON/GOLD_TRIM',
    parts: [
      ...skeletonBody('ANCIENT_STONE', { skull: 1800, jaw: 400, ribcage: 2200, spine: 700, pelvis: 950, arm: 900, hand: 350, leg: 1150, foot: 300 }),
      part('greatsword', '대검', 'R_Hand', 'R_SwordSocket', 'STEEL_BLADE', null, 1600),
      part('tower_shield', '타워 실드', 'L_Hand', 'L_ShieldSocket', 'DARK_IRON', null, 1900),
      part('horned_helm', '뿔 투구', 'Head', 'HelmetSocket', 'DARK_IRON', 'helmetDome', 1400),
      part('pauldron_l', '좌 폴드론', 'L_Shoulder', 'L_PauldronSocket', 'DARK_IRON', 'pauldron', 900),
      part('pauldron_r', '우 폴드론', 'R_Shoulder', 'R_PauldronSocket', 'DARK_IRON', 'pauldron', 900),
      part('gold_trim', '금테 장식', 'Chest', null, 'GOLD_TRIM', null, 500),
      part('tattered_cape', '너덜 망토', 'Cape_0', null, 'MOSS', 'robe', 1200),
    ],
    unmappedJoints: [],
    socketMapping: { used: [...SOCKETS_5], unused: [] },
    extraParts: [],
    motion: { idleSec: 3.0, runSec: 0.84, attack: { windupSec: 0.62, activeSec: 0.22, recoverSec: 0.7, hitAtSec: 0.73 } },
    vfxClass: 'warrior',
    lod: { lod0: 12800, mobile: 7200 },
    hitbox: { radius: 0.8, heightM: 2.28, range: 2.6, atkCdSec: 1.8, keepDist: null, ranged: false },
  }),
  corrupted_demon: archetype({
    id: 'corrupted_demon', ko: '임프·타락한 악마', en: 'CORRUPTED DEMON',
    scale: 0.92, heightM: 1.64, materialProxy: '피부 전용 코드 없음 — MOSS/RUNE_GLOW 프리뷰 프록시',
    parts: [
      part('demon_head', '악마 머리', 'Head', null, 'MOSS', 'face', 1600),
      part('horns', '뿔', 'Head', 'HelmetSocket', 'ANCIENT_STONE', null, 600),
      part('torso', '몸통', 'Chest', null, 'MOSS', 'robe', 2100),
      part('spine', '척추', 'Spine', null, 'MOSS', null, 600),
      part('pelvis', '골반', 'Pelvis', null, 'MOSS', null, 800),
      part('arm_l', '왼팔·발톱', 'L_UpperArm', null, 'MOSS', null, 900),
      part('arm_r', '오른팔·발톱', 'R_UpperArm', null, 'MOSS', null, 900),
      part('hand_l', '왼손 발톱', 'L_Hand', null, 'ANCIENT_STONE', null, 400),
      part('hand_r', '오른손 발톱', 'R_Hand', null, 'ANCIENT_STONE', null, 400),
      part('leg_l', '왼다리', 'L_Thigh', null, 'MOSS', null, 1000),
      part('leg_r', '오른다리', 'R_Thigh', null, 'MOSS', null, 1000),
      part('foot_l', '왼발', 'L_Foot', null, 'MOSS', null, 300),
      part('foot_r', '오른발', 'R_Foot', null, 'MOSS', null, 300),
      part('rune_scars', '룬 흉터 발광', 'Chest', null, 'RUNE_GLOW', null, 350),
    ],
    unmappedJoints: CAPE_UNMAPPED,
    socketMapping: { used: ['HelmetSocket'],
      unused: [{ socket: 'L_PauldronSocket', reason: '견갑 없음' }, { socket: 'R_PauldronSocket', reason: '견갑 없음' },
        { socket: 'R_SwordSocket', reason: '무기 없음(발톱)' }, { socket: 'L_ShieldSocket', reason: '방패 없음' }] },
    extraParts: [
      { part: 'wing_l', anchorJoint: 'Chest', note: '날개는 23관절에 없음 — Chest 앵커 추가 파츠, 전용 관절 미매핑' },
      { part: 'wing_r', anchorJoint: 'Chest', note: '날개는 23관절에 없음 — Chest 앵커 추가 파츠, 전용 관절 미매핑' },
      { part: 'tail', anchorJoint: 'Pelvis', note: '꼬리는 23관절에 없음 — Pelvis 앵커 추가 파츠, 전용 관절 미매핑' },
    ],
    motion: { idleSec: 1.9, runSec: 0.6, attack: { windupSec: 0.3, activeSec: 0.16, recoverSec: 0.42, hitAtSec: 0.38 } },
    vfxClass: 'assassin',
    lod: { lod0: 9200, mobile: 5100 },
    hitbox: { radius: 0.65, heightM: 1.64, range: 2.2, atkCdSec: 1.35, keepDist: null, ranged: false },
  }),
  azgorath: archetype({
    id: 'azgorath', ko: '불타는 심연의 군주 아즈고라스', en: 'AZGORATH, LORD OF THE BURNING ABYSS',
    scale: 2.35, heightM: 4.18, materialProxy: '갑옷=DARK_IRON/GOLD_TRIM, 균열 발광=RUNE_GLOW 프리뷰 프록시',
    parts: [
      part('boss_head', '군주 머리', 'Head', null, 'DARK_IRON', 'face', 2600),
      part('crown_helm', '왕관 투구', 'Head', 'HelmetSocket', 'GOLD_TRIM', 'helmetDome', 2200),
      part('torso_plate', '흉갑', 'Chest', null, 'DARK_IRON', 'robe', 4200),
      part('spine', '척추', 'Spine', null, 'DARK_IRON', null, 1100),
      part('pelvis', '골반 갑옷', 'Pelvis', null, 'DARK_IRON', null, 1500),
      part('arm_l', '왼팔 갑옷', 'L_UpperArm', null, 'DARK_IRON', null, 1700),
      part('arm_r', '오른팔 갑옷', 'R_UpperArm', null, 'DARK_IRON', null, 1700),
      part('gauntlet_l', '왼 건틀릿', 'L_Hand', null, 'GOLD_TRIM', null, 700),
      part('gauntlet_r', '오른 건틀릿', 'R_Hand', null, 'GOLD_TRIM', null, 700),
      part('leg_l', '왼다리 갑옷', 'L_Thigh', null, 'DARK_IRON', null, 2000),
      part('leg_r', '오른다리 갑옷', 'R_Thigh', null, 'DARK_IRON', null, 2000),
      part('foot_l', '왼 군화', 'L_Foot', null, 'DARK_IRON', null, 600),
      part('foot_r', '오른 군화', 'R_Foot', null, 'DARK_IRON', null, 600),
      part('hellfire_blade', '지옥불 대검', 'R_Hand', 'R_SwordSocket', 'STEEL_BLADE', null, 2600),
      part('abyss_shield', '심연 방패', 'L_Hand', 'L_ShieldSocket', 'DARK_IRON', null, 3000),
      part('pauldron_l', '좌 폴드론', 'L_Shoulder', 'L_PauldronSocket', 'DARK_IRON', 'pauldron', 1500),
      part('pauldron_r', '우 폴드론', 'R_Shoulder', 'R_PauldronSocket', 'DARK_IRON', 'pauldron', 1500),
      part('lava_cracks', '용암 균열 발광', 'Chest', null, 'RUNE_GLOW', null, 800),
      part('burning_cape', '불타는 망토', 'Cape_0', null, 'MOSS', 'robe', 2400),
    ],
    unmappedJoints: [],
    socketMapping: { used: [...SOCKETS_5], unused: [] },
    extraParts: [
      { part: 'wing_l', anchorJoint: 'Chest', note: '날개는 23관절에 없음 — Chest 앵커 추가 파츠, 전용 관절 미매핑' },
      { part: 'wing_r', anchorJoint: 'Chest', note: '날개는 23관절에 없음 — Chest 앵커 추가 파츠, 전용 관절 미매핑' },
      { part: 'tail', anchorJoint: 'Pelvis', note: '꼬리는 23관절에 없음 — Pelvis 앵커 추가 파츠, 전용 관절 미매핑' },
    ],
    motion: { idleSec: 3.6, runSec: 1.05, attack: { windupSec: 0.85, activeSec: 0.3, recoverSec: 0.9, hitAtSec: 1.0 } },
    vfxClass: 'warrior', // 화염 계열
    lod: { lod0: 24000, mobile: 13500 },
    hitbox: { radius: 1.9, heightM: 4.18, range: 4.8, atkCdSec: 2.3, keepDist: null, ranged: false },
    bossPhases: [
      { hpPctAtOrBelow: 70, hint: '망토·균열 발광 강화, 검기 VFX 화염 트레일 상시화(연출 힌트)' },
      { hpPctAtOrBelow: 40, hint: '날개 전개 연출 + 포효 Idle 변형, 폴드론 룬 발광(연출 힌트)' },
      { hpPctAtOrBelow: 15, hint: '전신 RUNE_GLOW 맥동 + 블룸 임계 하향 제안(연출 힌트, 판정 변경 아님)' },
    ],
  }),
});

/* ── 조회·검증 (오염 입력 fail-closed: 던지지 않고 ok:false) ── */
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function getArchetype(id) {
  if (typeof id !== 'string') return null;
  return ARCHETYPES[id] || null;
}

/** rules.js ENEMIES[id]와 대조. rulesEnemy가 없으면 내부 정합성만 검사한다. */
export function validateArchetype(a, rulesEnemy) {
  const errors = [];
  if (!isPlain(a)) return { ok: false, errors: ['archetype-not-object'] };
  if (!ENEMY_ORDER_V43.includes(a.id)) errors.push('unknown-id');
  if (a.groundY !== 0) errors.push('groundY-must-be-0');
  if (!isNum(a.scale) || a.scale <= 0) errors.push('bad-scale');
  if (!isNum(a.heightM) || a.heightM <= 0) errors.push('bad-height');
  if (!VFX_CLASSES[a.vfxClass]) errors.push('bad-vfxClass');
  if (!Array.isArray(a.parts) || a.parts.length === 0) errors.push('no-parts');
  else {
    const ids = new Set();
    for (const p of a.parts) {
      if (!isPlain(p) || typeof p.id !== 'string' || ids.has(p.id)) { errors.push('bad-or-duplicate-part'); continue; }
      ids.add(p.id);
      if (!JOINTS_23.includes(p.joint)) errors.push(`part-joint-unknown:${p.id}`);
      if (p.socket !== null && !SOCKETS_5.includes(p.socket)) errors.push(`part-socket-unknown:${p.id}`);
      if (!STD_CODES.includes(p.stdCode)) errors.push(`part-std-unknown:${p.id}`);
      if (p.smoothTag !== null && !SMOOTH_TAGS.includes(p.smoothTag)) errors.push(`part-smooth-unknown:${p.id}`);
      if (!Number.isInteger(p.tris) || p.tris <= 0) errors.push(`part-tris-bad:${p.id}`);
    }
  }
  const jm = a.jointMapping;
  if (!isPlain(jm) || !Array.isArray(jm.aligned) || !Array.isArray(jm.unmapped)) errors.push('bad-jointMapping');
  else {
    const covered = [...jm.aligned, ...jm.unmapped.map((u) => u && u.joint)];
    if (covered.length !== 23 || new Set(covered).size !== 23 ||
        !JOINTS_23.every((j) => covered.includes(j))) errors.push('joint-coverage-not-23');
    if (jm.unmapped.some((u) => !isPlain(u) || typeof u.reason !== 'string' || !u.reason)) errors.push('unmapped-joint-no-reason');
  }
  const sm = a.socketMapping;
  if (!isPlain(sm) || !Array.isArray(sm.used) || !Array.isArray(sm.unused)) errors.push('bad-socketMapping');
  else {
    const covered = [...sm.used, ...sm.unused.map((u) => u && u.socket)];
    if (covered.length !== 5 || new Set(covered).size !== 5 ||
        !SOCKETS_5.every((s) => covered.includes(s))) errors.push('socket-coverage-not-5');
    if (sm.unused.some((u) => !isPlain(u) || typeof u.reason !== 'string' || !u.reason)) errors.push('unused-socket-no-reason');
  }
  if (!Array.isArray(a.extraParts) ||
      a.extraParts.some((e) => !isPlain(e) || !JOINTS_23.includes(e.anchorJoint) || typeof e.note !== 'string' || !e.note)) {
    errors.push('bad-extraParts');
  }
  const m = a.motion;
  if (!isPlain(m) || !isNum(m.idleSec) || m.idleSec <= 0 || !isNum(m.runSec) || m.runSec <= 0 || !isPlain(m.attack)) {
    errors.push('bad-motion');
  } else {
    const at = m.attack;
    const total = at.windupSec + at.activeSec + at.recoverSec;
    if (![at.windupSec, at.activeSec, at.recoverSec, at.hitAtSec].every((v) => isNum(v) && v >= 0)) errors.push('bad-attack-timing');
    else {
      if (at.hitAtSec < at.windupSec || at.hitAtSec > at.windupSec + at.activeSec) errors.push('hitAt-outside-active');
      if (isPlain(a.hitbox) && isNum(a.hitbox.atkCdSec) && total > a.hitbox.atkCdSec) errors.push('attack-longer-than-atkCd');
    }
  }
  const lod = a.lod;
  if (!isPlain(lod) || ![lod.full, lod.lod0, lod.mobile].every((v) => Number.isInteger(v) && v > 0)) errors.push('bad-lod');
  else {
    if (!(lod.mobile < lod.lod0 && lod.lod0 < lod.full)) errors.push('lod-order');
    if (Array.isArray(a.parts) && lod.full !== a.parts.reduce((s, p) => s + (isPlain(p) && isNum(p.tris) ? p.tris : 0), 0)) errors.push('lod-full-not-parts-sum');
  }
  const hb = a.hitbox;
  if (!isPlain(hb) || !isNum(hb.radius) || hb.radius <= 0 || !isNum(hb.range) || hb.range <= 0 ||
      !isNum(hb.atkCdSec) || hb.atkCdSec <= 0 || hb.heightM !== a.heightM) errors.push('bad-hitbox');
  else if (hb.range < hb.radius) errors.push('range-smaller-than-radius');
  if (a.id === 'azgorath') {
    const th = Array.isArray(a.bossPhases) ? a.bossPhases.map((p) => p && p.hpPctAtOrBelow) : [];
    if (JSON.stringify(th) !== JSON.stringify([70, 40, 15])) errors.push('boss-phases-not-70-40-15');
    if (a.vfxClass !== 'warrior') errors.push('azgorath-must-be-flame-warrior');
  }
  if (rulesEnemy !== undefined) {
    if (!isPlain(rulesEnemy)) errors.push('rules-enemy-not-object');
    else if (isPlain(hb)) {
      if (hb.radius !== rulesEnemy.radius) errors.push('radius-mismatch-rules');
      if (hb.range !== rulesEnemy.range) errors.push('range-mismatch-rules');
      if (hb.atkCdSec !== rulesEnemy.atkCd) errors.push('atkCd-mismatch-rules');
      if ((rulesEnemy.keepDist ?? null) !== hb.keepDist) errors.push('keepDist-mismatch-rules');
      if (!!rulesEnemy.ranged !== hb.ranged) errors.push('ranged-mismatch-rules');
    }
  }
  return { ok: errors.length === 0, errors };
}

/** 팩 전체 검증. rulesEnemies(rules.js ENEMIES)를 주면 5종 수치까지 대조한다. */
export function validatePack(rulesEnemies) {
  const errors = [];
  if (Object.keys(ARCHETYPES).length !== 5) errors.push('pack-not-5');
  for (const id of ENEMY_ORDER_V43) {
    const a = ARCHETYPES[id];
    if (!a) { errors.push(`missing:${id}`); continue; }
    const r = validateArchetype(a, rulesEnemies === undefined ? undefined
      : isPlain(rulesEnemies) ? rulesEnemies[id] : null);
    errors.push(...r.errors.map((e) => `${id}:${e}`));
  }
  return { ok: errors.length === 0, errors, verification: VERIFICATION_LEVELS };
}

/** 보스 페이즈 연출 힌트. 오염 입력(범위 밖·비숫자)은 null로 fail-closed. */
export function bossPhaseHint(hpPct) {
  if (!isNum(hpPct) || hpPct < 0 || hpPct > 100) return null;
  const phases = ARCHETYPES.azgorath.bossPhases;
  let current = null;
  for (const p of phases) if (hpPct <= p.hpPctAtOrBelow) current = p;
  return current ? { ...current, verification: 'presentation-hint-only' } : null;
}

/** LOD 예산 조회. 알 수 없는 id/tier는 null. */
export function lodBudget(id, tier) {
  const a = getArchetype(id);
  if (!a || !['full', 'lod0', 'mobile'].includes(tier)) return null;
  return a.lod[tier];
}
