// hero_proportions_v48.js — 《다크 솔트》 3D 영웅 6.5~7등신 실사풍 비율 리거 (비파괴 · 런타임 본 변형)
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 피드백: "캐릭터 비율도" — 3~4등신 통짜/장난감 비율을 6.5~7등신 인체 비율로.
//   · 머리 크기 0.78배 (Head 본 스케일 + 투구 소켓 자동 동반)
//   · 다리(허벅지·정강이) 길이 연장 — Thigh 본 Y 스케일 + 보행 시 발이 바닥에 닿도록 발바닥 보정 liftY 반환
//   · 허리·몸통 길이 연장 — Spine 본 Y 스케일
//   · 상체·팔다리 실루엣 슬림화 — Spine/Chest X·Z 스케일 + 팔 두께 슬림
//
//  · hero3d_v43.js(자동 생성 파일)를 수정하지 않고, 생성된 리그(rig.nodes 본)에 비파괴로 적용·복원한다.
//  · 가방 3D 뷰어(equip_viewer_3d.js)가 소비하며, 본편 영웅에도 같은 함수를 그대로 쓸 수 있다.
//  · THREE 의존 없음(리그 노드의 position/scale/quaternion만 다룸) · DOM/Math.random 없음 · 결정론.
//
// 사용:
//   const m = applyHeroProportions(rig);      // 리그 생성 직후(또는 setHeroClass 후) 호출
//   holder.position.y = m.liftY;              // 애니메이션이 Pelvis.position 을 덮어써도 발바닥은 y=0
//   ... resetHeroProportions(rig)             // 원복(선택)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const HERO_PROPORTION_SOURCE = 'hero_proportions_v48';
export const HERO_PROPORTION_VERSION = '48.0.0';

// 기준값은 hero3d_v43.js rest 스켈레톤(CHAR.JOINTS) 수치.
export const HERO_REST = Object.freeze({
  pelvisY: 0.955,
  spineY: 0.135,
  chestY: 0.17,
  neckY: 0.325,
  headY: 0.07,
  thighY: 0.44,
  shinY: 0.385,
  ankleY: 0.115,
  headChinY: 1.648,
  headTopY: 1.925,
  headBoneY: 1.655,
});

export const HERO_PROPORTION_PRESET = Object.freeze({
  headScale: 0.78,        // 머리(투구 포함) 0.78배
  thighStretch: 1.12,     // 다리 길이 +12%
  waistStretch: 1.06,     // 허리·척추 +6%
  torsoScaleXZ: 0.87,     // 몸통·어깨 폭 슬림
  chestScaleXZ: 1.03,     // 가슴 폭 미세 보정(허리 대비)
  limbSlim: 0.94,         // 팔 추가 슬림(상체 스케일 위에 누적)
  armUpperStretch: 1.0,   // 팔 길이 보정(척추 스케일 상속분과 곱)
});

const REST_KEY = '_prop48Rest';
const FIELDS = ['position', 'scale', 'quaternion'];

function nodesOf(rig) {
  if (!rig) return null;
  if (rig.nodes && typeof rig.nodes === 'object') return rig.nodes;
  if (rig.inst && rig.inst.rig && rig.inst.rig.nodes) return rig.inst.rig.nodes;
  return null;
}

function snapshot(node) {
  if (!node) return null;
  if (!node.userData) node.userData = {};
  if (!node.userData[REST_KEY]) {
    const r = {};
    for (const f of FIELDS) r[f] = node[f] ? node[f].toArray() : null;
    node.userData[REST_KEY] = r;
  }
  return node.userData[REST_KEY];
}

/** 리그의 비율 변형을 원래 rest 값으로 되돌린다(멱등). */
export function resetHeroProportions(rig) {
  const nodes = nodesOf(rig);
  if (!nodes) return false;
  let n = 0;
  for (const name of Object.keys(nodes)) {
    const node = nodes[name];
    const r = node && node.userData && node.userData[REST_KEY];
    if (!r) continue;
    if (r.position && node.position) node.position.fromArray(r.position);
    if (r.scale && node.scale) node.scale.fromArray(r.scale);
    if (r.quaternion && node.quaternion) node.quaternion.fromArray(r.quaternion);
    n += 1;
  }
  return n > 0;
}

/**
 * 영웅 리그(rig.nodes)에 6.5~7등신 비율을 적용한다.
 * @param {object} rig  hero3d_v43 의 inst.rig (또는 { nodes })
 * @param {object} [opts]  HERO_PROPORTION_PRESET 부분 덮어쓰기
 * @returns {{applied:boolean, liftY:number, waistLift:number, legLift:number, headTopY:number, headBoneY:number,
 *            headHeight:number, totalHeight:number, headRatio:number, preset:object, nodesTouched:string[]}}
 */
export function applyHeroProportions(rig, opts) {
  const nodes = nodesOf(rig);
  const o = Object.assign({}, HERO_PROPORTION_PRESET, opts || {});
  if (!nodes) return { applied: false, liftY: 0, preset: o, nodesTouched: [] };
  // 항상 rest 스냅샷에서 다시 계산 → 반복 호출 멱등
  resetHeroProportions(rig);

  const touched = [];
  const setScale = (name, x, y, z) => {
    const n = nodes[name];
    if (!n || !n.scale) return false;
    snapshot(n);
    n.scale.set(x, y, z);
    touched.push(name);
    return true;
  };

  // 1) 다리 연장 — Thigh 본 Y 스케일이 정강이·발까지 같은 배율로 상속된다(관절 틈 없음).
  const legStretch = o.thighStretch;
  setScale('L_Thigh', o.torsoScaleXZ, legStretch, o.torsoScaleXZ);
  setScale('R_Thigh', o.torsoScaleXZ, legStretch, o.torsoScaleXZ);
  const legLift = (HERO_REST.thighY + HERO_REST.shinY) * (legStretch - 1);

  // 2) 허리·몸통 — Spine X·Z 슬림 + Y 로 허리 연장(상체가 함께 올라간다)
  const waistStretch = o.waistStretch;
  setScale('Spine', o.torsoScaleXZ, waistStretch, o.torsoScaleXZ);
  setScale('Chest', o.chestScaleXZ, 1, o.chestScaleXZ);
  // 허리 연장으로 Pelvis 위로 올라간 높이(Spine 위 모든 체인이 상속)
  const waistLift = (HERO_REST.chestY + HERO_REST.neckY + HERO_REST.headY) * (waistStretch - 1);

  // 3) 팔 슬림 — 상체 상속(0.86*1.03) 위에 추가 슬림. 길이는 척추 상속(waistStretch)을 보정.
  const spineXZ = o.torsoScaleXZ * o.chestScaleXZ;
  const armXZ = o.limbSlim / o.chestScaleXZ; // Chest 상속 x z 를 나눠 실효 = torsoScaleXZ*limbSlim
  const armY = o.armUpperStretch / waistStretch;
  setScale('L_UpperArm', armXZ, armY, armXZ);
  setScale('R_UpperArm', armXZ, armY, armXZ);
  setScale('L_Forearm', 1, 1, 1);
  setScale('R_Forearm', 1, 1, 1);

  // 4) 머리 0.78배 — 상속 스케일(Spine.XZ * Chest.XZ, Spine.Y)을 상쇄해 실효 균일 0.78 로 만든다.
  const inheritXZ = spineXZ;
  const inheritY = waistStretch;
  const hs = o.headScale;
  setScale('Head', hs / inheritXZ, hs / inheritY, hs / inheritXZ);

  // 결과 수치(이론값 — rest 스켈레톤 기준)
  const headBoneY = HERO_REST.pelvisY + HERO_REST.spineY + (HERO_REST.chestY + HERO_REST.neckY + HERO_REST.headY) * waistStretch;
  const headTopY = headBoneY + (HERO_REST.headTopY - HERO_REST.headBoneY) * hs;
  const headHeight = (HERO_REST.headTopY - HERO_REST.headChinY) * hs;
  const liftY = legLift;
  const totalHeight = headTopY + liftY;
  return {
    applied: true, liftY, legLift, waistLift, headTopY: headTopY + liftY, headBoneY: headBoneY + liftY,
    headHeight, totalHeight, headRatio: Math.round((totalHeight / headHeight) * 100) / 100,
    preset: o, nodesTouched: touched,
  };
}

export default { HERO_PROPORTION_SOURCE, HERO_PROPORTION_VERSION, HERO_REST, HERO_PROPORTION_PRESET, applyHeroProportions, resetHeroProportions };
