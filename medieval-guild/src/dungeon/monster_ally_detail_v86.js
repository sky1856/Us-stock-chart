// monster_ally_detail_v86.js — 《다크 솔트》 몬스터·동료 3D 모델 디테일 고도화 v86 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "계속 업그레이드 진행" — 몬스터·동료 3D 모델 디테일 업그레이드
//   (다층 파츠 · 실루엣 · 재질 대비 보강).
//
// · 기존 darkchoco_actors_3d_v47.js(전 액터 3D 관절 모델)를 "읽기 전용" 으로 참조만 하고
//   본편 index.html · gear_variety_v83.js(gear_detail/shellGeoV85 · PR #552) · muse/* 파일은
//   전혀 건드리지 않는 신규 독립 모듈(Draft PR). 배선은 후속 PR에서 호출 한 줄로 붙일 수 있게
//   attachMonsterAllyDetailV86(THREE, model, { lod }) 인터페이스만 제공한다.
// · 대상 12종 — 몬스터 5종(skeleton_warrior/archer/champion, corrupted_demon, azgorath)
//   + 동료 7종(ally_lia, ally_korban, ally_valen, ally_mage_f, ally_mage_m, ally_ranger_m, ally_warrior_m).
// · 각 파츠는 3레이어로 분류된다:
//     plate      — 다층 판금/가죽 겹침(고르갯·흉갑 상판·2층 견갑·터셋·브레이서·무릎장 등)
//     silhouette — 실루엣을 깨는 돌출부(투구 관모·뿔·견갑 스파이크·찢긴 망토 자락·후드 끝 등)
//     contrast   — 재질 대비 포인트(금장 트림·보석·발광 균열·스트랩·버클·문장 등)
// · 재질 대비: 기존 액터 재질(model.mats)을 대부분 재사용(피격 발광 호환)하고,
//   v86 소유 대비 재질 2종을 추가한다 — `trim`(밝은 연마 금속, roughness 0.24/metalness 0.90)
//   와 `shade`(깊은 무광 원단, roughness 0.96/metalness 0.00).
// · 리그 스케일 정합(fitScale, 기본 ON · opts.fitScale:false 로 해제):
//   v47 은 액터 키 보정(sf = spec.h / 1.88)을 "본 위치 × sf" 로만 해 v47 스킨드 지오메트리의
//   파츠 크기는 그대로 두었다. 그래서 sf 가 1에서 먼 대형 몬스터(타락한 악마 sf 1.46 ·
//   아즈고라스 sf 2.53)는 파츠가 본 거리만큼 벌어져 이격돼 보인다. v86 은 boneInverses 를
//   S(sf) 로 좌승(premultiply)해 rest 자세의 스킨 행렬을 sf 균일 스케일로 만든다
//   (v47 파일 무수정 · 이 모듈이 부착될 때만 · 스켈레톤은 액터별 소유라 타인 영향 0).
// · 모바일 LOD: 부품별 skipMobile 과 lowGeo(세그먼트 절반)로 PC/모바일 삼각형 예산을 분리한다.
//   DOT PR #552 지적(예산 초과)을 반복하지 않도록 실측 기반 DETAIL_V86_BUDGETS 를 모듈에 못 박고
//   QA 계약 테스트가 실제 생성 삼각형 수 ≤ 예산을 강제한다.
// · 지오메트리 검증(노멀 방향 불일치 0 · 중복 삼각 0 · rimQuad 0 · 퇴화 삼각 0 · NaN 0):
//   v86은 rimQuad/외곽 림을 생성하지 않으며, 닫힌 기본체(box/cyl/cone/sph/torus/octa)만 사용한다.
// · 순수 ES module · Math.random 없음 · DOM 없음. 알 수 없는 kind/오염 입력은 fail-closed.
// · 부착 수명주기 계약(PR #555 DOT REVIEW 반영):
//   - dispose() 멱등(disposed 가드 · fitScaleApplied reset · 원본 boneInverses 스냅샷 복원)
//   - 모델별 소유권 토큰으로 stale handle 의 dispose 가 새 모델의 boneInverses·mesh 를 건드리지 않음
//   - 원자적 교체 — 파츠 생성·병합·스킨 bind·메시 생성·rigRoot.add 가 전부 성공하고 소유권/상태 이전
//     (_v86ModelState · model.detailV86 · boneInverses)이 확정된 뒤에만 기존 handle 을 정리(정리 시점엔
//     stale dispose 가 되어 새 상태를 건드리지 않음), rigRoot.add 도중 throw 시 방금 추가한 새 mesh 만
//     remove·생성 지오메트리/재질 전부 롤백하고 이전 handle·boneInverses·model.detailV86 은 그대로 보존
//   - 애니메이션 안전 bake — 현재 포즈가 아닌 rest/bind pose(원본 boneInverses 역행렬) 기준으로 굽는다
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { BONES_22, NATURAL_HEIGHT, kindSpec } from './darkchoco_actors_3d_v47.js';

export const MODULE_ID = 'monster_ally_detail_v86';
export const MODULE_VERSION = '86.0.0';

export const DETAIL_V86_MONSTER_KINDS = Object.freeze([
  'skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath',
]);
export const DETAIL_V86_ALLY_KINDS = Object.freeze([
  'ally_lia', 'ally_korban', 'ally_valen', 'ally_mage_f', 'ally_mage_m', 'ally_ranger_m', 'ally_warrior_m',
]);
export const DETAIL_V86_KINDS = Object.freeze([...DETAIL_V86_MONSTER_KINDS, ...DETAIL_V86_ALLY_KINDS]);
export const DETAIL_V86_LAYERS = Object.freeze(['plate', 'silhouette', 'contrast']);
export const DETAIL_V86_LODS = Object.freeze(['desktop', 'mobile']);
export const V86_CONTRAST_MAT_KEYS = Object.freeze(['trim', 'shade']);

/** v86 은 rimQuad 를 생성하지 않는다 (증분 rimQuad 0 · 중복 0 보장). */
export const RIM_QUAD_V86 = 0;

/** 모바일 LOD 는 같은 액터의 데스크톱 추가분 대비 이 비율 이하를 유지한다. */
export const DETAIL_V86_MOBILE_RATIO_MAX = 0.6;

/* ════════════════════════════════════════════════════════════════════════════
   0. 지오메트리 지표 · 모바일 저해상도 변환
   ════════════════════════════════════════════════════════════════════════════ */

/** 지오메트리 튜플 → 삼각형 수 (r147 기본체 공식, 닫힌 기본체만 허용). */
export function estimateTris(geo) {
  if (!Array.isArray(geo) || geo.length < 2) return 0;
  const t = geo[0];
  const seg = (v, min) => Math.max(min, Math.round(v));
  if (t === 'box') return 12;
  if (t === 'octa') return 8;
  if (t === 'cyl') { const s = seg(geo[4] || 8, 3); return geo[5] ? s * 2 : s * 4; }
  if (t === 'cone') { const s = seg(geo[3] || 8, 3); return s * 2; }
  if (t === 'sph') { const ws = seg(geo[2] || 8, 3), hs = seg(geo[3] || 6, 2); return ws * (hs - 1) * 2; }
  if (t === 'torus') { const rs = seg(geo[3] || 5, 3), ts = seg(geo[4] || 10, 3); return rs * ts * 2; }
  return 0;
}

/** 모바일 LOD — 세그먼트를 절반으로 줄인다(box/octa 는 그대로). */
export function lowGeoV86(geo) {
  if (!Array.isArray(geo)) return geo;
  const t = geo[0];
  const half = (v, min) => Math.max(min, Math.ceil((v || min) / 2));
  if (t === 'cyl') return Object.freeze(['cyl', geo[1], geo[2], geo[3], half(geo[4], 4), !!geo[5]]);
  if (t === 'cone') return Object.freeze(['cone', geo[1], geo[2], half(geo[3], 4)]);
  if (t === 'sph') return Object.freeze(['sph', geo[1], half(geo[2], 5), half(geo[3], 4)]);
  if (t === 'torus') return Object.freeze(['torus', geo[1], geo[2], geo[3], half(geo[4], 6)]);
  return Object.freeze(geo.slice());
}

/* ════════════════════════════════════════════════════════════════════════════
   1. 파츠 스펙 DSL — 결정론적 순수 데이터
   ════════════════════════════════════════════════════════════════════════════ */

function P(id, layer, bone, geo, mat, pos, opt = {}) {
  return Object.freeze({
    id: Object.freeze(id),
    layer: Object.freeze(layer),
    bone: Object.freeze(bone),
    geo: Object.freeze(geo.slice()),
    mat: Object.freeze(mat),
    pos: Object.freeze((pos || [0, 0, 0]).slice()),
    rot: Object.freeze((opt.rot || [0, 0, 0]).slice()),
    scale: Object.freeze((opt.scale || [1, 1, 1]).slice()),
    skipMobile: !!opt.skipMobile,
  });
}

/** 같은 본 위 좌우 대칭 파츠 (예: head 의 좌우 볼가드). */
function LR(id, layer, bone, geo, mat, pos, opt = {}) {
  const [x, y, z] = pos || [0, 0, 0];
  const [rx, ry, rz] = opt.rot || [0, 0, 0];
  return [
    P(id + '_l', layer, bone, geo, mat, [x, y, z], opt),
    P(id + '_r', layer, bone, geo, mat, [-x, y, z], { ...opt, rot: [rx, -ry, -rz] }),
  ];
}

/** 좌우 본(…L / …R)에 거울 배치되는 파츠 (예: shoulderL/shoulderR 견갑). */
function LIMB(id, layer, bonePrefix, geo, mat, pos, opt = {}) {
  const [x, y, z] = pos || [0, 0, 0];
  const [rx, ry, rz] = opt.rot || [0, 0, 0];
  return [
    P(id + '_l', layer, bonePrefix + 'L', geo, mat, [x, y, z], opt),
    P(id + '_r', layer, bonePrefix + 'R', geo, mat, [-x, y, z], { ...opt, rot: [rx, -ry, -rz] }),
  ];
}

const HALF_PI = Math.PI / 2;

/* ── 몬스터 5종 ─────────────────────────────────────────────────────────── */

// skeleton_warrior — 녹슨 반투구·외견갑·찢긴 주름 골격 병사
const SPEC_SKELETON_WARRIOR = [
  // 실루엣
  P('sw_helm_crest', 'silhouette', 'head', ['box', 0.02, 0.075, 0.17], 'rust', [0, 0.268, -0.02]),
  P('sw_helm_crest_tip', 'silhouette', 'head', ['cone', 0.02, 0.08, 5], 'rust', [0, 0.29, -0.09], { rot: [-0.55, 0, 0], skipMobile: true }),
  LIMB('sw_shoulder_spike', 'silhouette', 'shoulder', ['cone', 0.03, 0.09, 5], 'rust', [0.06, 0.055, 0], { rot: [0, 0, -0.55] }),
  P('sw_skirt_strip_b', 'silhouette', 'pelvis', ['box', 0.075, 0.2, 0.022], 'shade', [0.0, -0.375, 0.092], { rot: [0.06, 0, 0] }),
  P('sw_skirt_strip_a', 'silhouette', 'pelvis', ['box', 0.07, 0.16, 0.022], 'shade', [-0.07, -0.355, 0.085], { rot: [0.05, 0, 0.06], skipMobile: true }),
  P('sw_skirt_strip_c', 'silhouette', 'pelvis', ['box', 0.07, 0.14, 0.022], 'shade', [0.075, -0.345, 0.085], { rot: [0.05, 0, -0.07], skipMobile: true }),
  P('sw_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.075, 0.26, 0.018], 'cloth', [-0.04, -0.36, -0.012]),
  P('sw_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.07, 0.2, 0.018], 'cloth', [-0.115, -0.33, -0.01], { rot: [0, 0, 0.05] }),
  P('sw_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.075, 0.22, 0.018], 'cloth', [0.04, -0.34, -0.012], { rot: [0, 0, -0.04] }),
  P('sw_cape_tatter_d', 'silhouette', 'cape3', ['box', 0.065, 0.17, 0.018], 'cloth', [0.105, -0.315, -0.01], { rot: [0, 0, -0.08], skipMobile: true }),
  // 다층 판금(plate)
  LR('sw_helm_rim', 'plate', 'head', ['box', 0.02, 0.085, 0.1], 'rust', [0.1, 0.155, 0.005], { rot: [0, 0, -0.12] }),
  LR('sw_cheek_plate', 'plate', 'head', ['box', 0.018, 0.06, 0.055], 'rust', [0.095, 0.115, 0.03], { rot: [0, 0, -0.1] }),
  LIMB('sw_pauldron_rim', 'plate', 'shoulder', ['torus', 0.078, 0.012, 4, 10], 'rust', [0.02, -0.04, 0], { rot: [HALF_PI, 0, 0] }),
  P('sw_gorget', 'plate', 'chest', ['torus', 0.118, 0.016, 4, 12], 'rust', [0, 0.297, 0.002], { rot: [HALF_PI, 0, 0], scale: [1, 0.7, 1] }),
  P('sw_rib_plate', 'plate', 'chest', ['box', 0.19, 0.09, 0.03], 'rust', [0, 0.225, 0.112], { rot: [0.04, 0, 0] }),
  LR('sw_tasset', 'plate', 'pelvis', ['box', 0.075, 0.15, 0.03], 'rust', [0.118, -0.115, 0.055], { rot: [0.06, 0, 0.12] }),
  LR('sw_hip_plate', 'plate', 'pelvis', ['sph', 0.07, 7, 5], 'rust', [0.135, -0.02, 0.02], { scale: [0.5, 0.9, 0.9], skipMobile: true }),
  LIMB('sw_bracer', 'plate', 'forearm', ['cyl', 0.035, 0.03, 0.12, 6, true], 'rust', [0, -0.16, 0]),
  LIMB('sw_knee', 'plate', 'shin', ['sph', 0.046, 7, 5], 'rust', [0, 0.005, 0.025], { scale: [1, 0.95, 1.15] }),
  // 대비(contrast)
  P('sw_harness', 'contrast', 'chest', ['box', 0.036, 0.36, 0.03], 'leather2', [0.025, 0.15, 0.114], { rot: [0, 0, 0.55] }),
  P('sw_medallion', 'contrast', 'chest', ['octa', 0.03], 'trim', [0, 0.225, 0.128], { scale: [1, 1.25, 0.55] }),
  P('sw_jaw', 'contrast', 'head', ['box', 0.075, 0.026, 0.055], 'bone2', [0, 0.043, 0.05]),
  LR('sw_fang', 'contrast', 'head', ['cone', 0.008, 0.026, 4], 'bone', [0.022, 0.062, 0.088], { rot: [Math.PI, 0, 0], skipMobile: true }),
  LIMB('sw_shin_band', 'contrast', 'shin', ['torus', 0.036, 0.009, 4, 8], 'leather2', [0, -0.12, 0], { rot: [HALF_PI, 0, 0] }),
];

// skeleton_archer — 후드·어깨망토·활·화살통 골격 궁수
const SPEC_SKELETON_ARCHER = [
  // 실루엣
  P('sa_hood_tip', 'silhouette', 'head', ['cone', 0.026, 0.09, 5], 'cloth', [0, 0.35, -0.2], { rot: [-0.75, 0, 0] }),
  LR('sa_hood_fold', 'silhouette', 'head', ['box', 0.032, 0.16, 0.05], 'shade', [0.098, 0.13, 0.0], { rot: [0, 0, -0.1], skipMobile: true }),
  P('sa_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.08, 0.24, 0.018], 'cloth', [0, -0.35, -0.012]),
  P('sa_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.075, 0.18, 0.018], 'cloth', [-0.1, -0.32, -0.01], { rot: [0, 0, 0.06] }),
  P('sa_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.07, 0.16, 0.018], 'cloth', [0.095, -0.31, -0.01], { rot: [0, 0, -0.06], skipMobile: true }),
  P('sa_quiver_arrow_a', 'silhouette', 'chest', ['cyl', 0.007, 0.007, 0.26, 4], 'wood', [0.07, 0.5, -0.145], { rot: [-0.12, 0, 0.32] }),
  P('sa_quiver_arrow_b', 'silhouette', 'chest', ['cyl', 0.007, 0.007, 0.24, 4], 'wood', [0.115, 0.475, -0.155], { rot: [-0.12, 0, 0.32], skipMobile: true }),
  // 다층 판
  P('sa_cowl', 'plate', 'chest', ['torus', 0.155, 0.022, 4, 12], 'cloth2', [0, 0.305, -0.005], { rot: [HALF_PI, 0, 0], scale: [1, 0.85, 1] }),
  LIMB('sa_pauldron', 'plate', 'shoulder', ['box', 0.1, 0.035, 0.11], 'leather', [0.03, 0.055, 0], { rot: [0, 0, -0.3] }),
  LIMB('sa_pauldron_rim', 'plate', 'shoulder', ['torus', 0.075, 0.011, 4, 10], 'leather2', [0.02, -0.03, 0], { rot: [HALF_PI, 0, 0] }),
  LR('sa_tasset', 'plate', 'pelvis', ['box', 0.07, 0.14, 0.026], 'leather', [0.11, -0.123, 0.06], { rot: [0.05, 0, 0.12] }),
  LIMB('sa_bracer', 'plate', 'forearm', ['cyl', 0.045, 0.038, 0.13, 6, true], 'leather2', [0, -0.16, 0]),
  LIMB('sa_knee', 'plate', 'shin', ['sph', 0.048, 7, 5], 'leather', [0, 0.0, 0.028], { scale: [1, 0.95, 1.12] }),
  LIMB('sa_thigh_strap', 'plate', 'thigh', ['torus', 0.058, 0.01, 4, 9], 'leather2', [0, -0.11, 0], { rot: [HALF_PI, 0, 0], skipMobile: true }),
  // 대비
  P('sa_hood_rim', 'contrast', 'head', ['torus', 0.088, 0.012, 4, 12], 'cloth2', [0, 0.135, 0.058], { rot: [0.15, 0, 0] }),
  P('sa_jaw', 'contrast', 'head', ['box', 0.07, 0.024, 0.05], 'bone2', [0, 0.043, 0.048]),
  P('sa_bandolier', 'contrast', 'chest', ['box', 0.04, 0.42, 0.03], 'leather2', [-0.02, 0.16, 0.112], { rot: [0, 0, -0.5] }),
  P('sa_quiver_fletch_a', 'contrast', 'chest', ['cone', 0.02, 0.07, 4], 'cloth2', [0.028, 0.635, -0.137], { rot: [-0.12, 0, 0.32] }),
  P('sa_quiver_fletch_b', 'contrast', 'chest', ['cone', 0.018, 0.06, 4], 'cloth2', [0.068, 0.6, -0.152], { rot: [-0.12, 0, 0.32], skipMobile: true }),
  P('sa_pouch', 'contrast', 'pelvis', ['sph', 0.045, 7, 5], 'leather2', [0.135, 0.03, 0.085], { scale: [0.9, 1.1, 0.7] }),
  LIMB('sa_bracer_band', 'contrast', 'forearm', ['torus', 0.043, 0.009, 4, 8], 'trim', [0, -0.105, 0], { rot: [HALF_PI, 0, 0] }),
];

// skeleton_champion — 흑철 갑주·뿔투구·대검·핏빛 망토 정예
const SPEC_SKELETON_CHAMPION = [
  // 실루엣
  P('sc_crown_fin_a', 'silhouette', 'head', ['cone', 0.03, 0.2, 5], 'horn', [0, 0.335, 0.035], { rot: [0.25, 0, 0] }),
  P('sc_crown_fin_b', 'silhouette', 'head', ['cone', 0.026, 0.16, 5], 'horn', [0, 0.355, -0.03], { rot: [-0.05, 0, 0], skipMobile: true }),
  P('sc_crown_fin_c', 'silhouette', 'head', ['cone', 0.024, 0.13, 5], 'horn', [0, 0.32, -0.1], { rot: [-0.45, 0, 0], skipMobile: true }),
  LIMB('sc_spike_extra_a', 'silhouette', 'shoulder', ['cone', 0.027, 0.15, 5], 'horn', [0.15, 0.1, -0.05], { rot: [0, 0, -0.9], skipMobile: true }),
  LIMB('sc_spike_extra_b', 'silhouette', 'shoulder', ['cone', 0.024, 0.13, 5], 'horn', [0.13, 0.115, 0.09], { rot: [0.35, 0, -0.7], skipMobile: true }),
  P('sc_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.1, 0.32, 0.02], 'cape', [-0.06, -0.39, -0.012]),
  P('sc_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.1, 0.3, 0.02], 'cape', [0.05, -0.385, -0.012], { rot: [0, 0, -0.03] }),
  P('sc_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.09, 0.24, 0.02], 'cape', [-0.165, -0.35, -0.01], { rot: [0, 0, 0.07] }),
  P('sc_cape_tatter_d', 'silhouette', 'cape3', ['box', 0.085, 0.22, 0.02], 'shade', [0.155, -0.345, -0.01], { rot: [0, 0, -0.08], skipMobile: true }),
  LIMB('sc_knee_spike', 'silhouette', 'shin', ['cone', 0.032, 0.11, 5], 'horn', [0, 0.015, 0.07], { rot: [0.55, 0, 0] }),
  // 다층 판금
  LR('sc_cheek_blade', 'plate', 'head', ['box', 0.024, 0.14, 0.095], 'armor2', [0.112, 0.1, 0.015], { rot: [0, 0, -0.08] }),
  P('sc_visor_brow', 'plate', 'head', ['box', 0.16, 0.026, 0.03], 'armor2', [0, 0.175, 0.1], { rot: [0.15, 0, 0] }),
  P('sc_gorget', 'plate', 'chest', ['torus', 0.125, 0.022, 5, 12], 'armor', [0, 0.312, 0.004], { rot: [HALF_PI, 0, 0], scale: [1, 0.72, 1] }),
  P('sc_chest_upper_plate', 'plate', 'chest', ['cyl', 0.198, 0.166, 0.1, 10, true], 'armor2', [0, 0.252, 0.008], { scale: [1, 1, 0.71] }),
  LIMB('sc_pauldron_layer', 'plate', 'shoulder', ['sph', 0.142, 10, 6], 'armor2', [0.052, 0.055, 0], { rot: [0, 0, -0.3], scale: [0.84, 0.46, 1.0] }),
  LR('sc_tasset', 'plate', 'pelvis', ['box', 0.105, 0.2, 0.032], 'armor', [0.115, -0.185, 0.1], { rot: [0.08, 0, 0.1] }),
  P('sc_belt_band', 'plate', 'pelvis', ['torus', 0.165, 0.018, 4, 12], 'armor2', [0, 0.01, 0], { rot: [HALF_PI, 0, 0], scale: [1, 0.78, 1] }),
  LIMB('sc_bracer_layer', 'plate', 'forearm', ['cyl', 0.061, 0.051, 0.12, 8, true], 'armor2', [0, -0.225, 0]),
  LIMB('sc_shin_plate', 'plate', 'shin', ['box', 0.078, 0.19, 0.032], 'armor2', [0, -0.235, 0.062]),
  LIMB('sc_thigh_plate', 'plate', 'thigh', ['box', 0.098, 0.2, 0.034], 'armor2', [0, -0.2, 0.088], { skipMobile: true }),
  // 대비
  P('sc_chest_trim', 'contrast', 'chest', ['torus', 0.176, 0.014, 4, 12], 'trim', [0, 0.2, 0.008], { rot: [HALF_PI, 0, 0], scale: [1, 0.72, 1] }),
  LR('sc_eye_ember', 'contrast', 'head', ['sph', 0.013, 5, 4], 'lavaS', [0.038, 0.145, 0.104]),
  LR('sc_rune_gem', 'contrast', 'chest', ['octa', 0.024], 'lavaS', [0.085, 0.185, 0.128], { scale: [0.8, 1.2, 0.6] }),
  P('sc_crack_a', 'contrast', 'chest', ['box', 0.022, 0.16, 0.02], 'lavaS', [0.07, 0.1, 0.13], { rot: [0, 0, 0.55], skipMobile: true }),
  P('sc_crack_b', 'contrast', 'chest', ['box', 0.018, 0.12, 0.02], 'lavaS', [-0.075, 0.085, 0.13], { rot: [0, 0, -0.6], skipMobile: true }),
  LIMB('sc_pauldron_rim', 'contrast', 'shoulder', ['torus', 0.108, 0.016, 4, 12], 'trim', [0.052, -0.018, 0], { rot: [HALF_PI, 0, 0] }),
  LR('sc_tasset_trim', 'contrast', 'pelvis', ['box', 0.107, 0.03, 0.036], 'trim', [0.115, -0.285, 0.105], { rot: [0.08, 0, 0.1], skipMobile: true }),
  P('sc_belt_gem', 'contrast', 'pelvis', ['octa', 0.032], 'lavaS', [0, 0.02, 0.155], { scale: [1, 1.2, 0.6] }),
  P('sc_cape_ember_a', 'contrast', 'cape3', ['box', 0.06, 0.05, 0.024], 'lavaS', [-0.06, -0.535, -0.013]),
  P('sc_cape_ember_b', 'contrast', 'cape3', ['box', 0.05, 0.045, 0.024], 'lavaS', [0.05, -0.525, -0.013], { skipMobile: true }),
  LIMB('sc_bracer_trim', 'contrast', 'forearm', ['torus', 0.058, 0.012, 4, 10], 'trim', [0, -0.16, 0], { rot: [HALF_PI, 0, 0] }),
];

// corrupted_demon — 어깨 가시 갑주·가슴 균열·갈라진 날개·거대 도끼 악마
const SPEC_CORRUPTED_DEMON = [
  // 실루엣
  P('cd_crest_a', 'silhouette', 'head', ['cone', 0.03, 0.16, 5], 'horn', [0, 0.3, 0.045], { rot: [0.3, 0, 0] }),
  P('cd_crest_b', 'silhouette', 'head', ['cone', 0.026, 0.13, 5], 'horn', [0, 0.315, -0.03], { rot: [-0.15, 0, 0], skipMobile: true }),
  LR('cd_cheek_spine', 'silhouette', 'head', ['cone', 0.02, 0.09, 4], 'horn', [0.098, 0.1, 0.028], { rot: [0, 0, -1.25], skipMobile: true }),
  LIMB('cd_pauldron_spike', 'silhouette', 'shoulder', ['cone', 0.036, 0.18, 5], 'horn', [0.1, 0.115, 0], { rot: [0, 0, -0.55] }),
  LR('cd_wing_spur', 'silhouette', 'cape1', ['cone', 0.03, 0.15, 5], 'horn', [0.44, -0.22, -0.02], { rot: [0, 0, -2.1] }),
  LR('cd_wing_tip', 'silhouette', 'cape2', ['cone', 0.026, 0.14, 4], 'cloth', [0.395, -0.34, -0.03], { rot: [0, 0, Math.PI + 0.4], skipMobile: true }),
  LIMB('cd_forearm_spike', 'silhouette', 'forearm', ['cone', 0.026, 0.12, 5], 'horn', [0, -0.1, -0.06], { rot: [-1.0, 0, 0] }),
  LIMB('cd_knee_spike', 'silhouette', 'shin', ['cone', 0.032, 0.12, 5], 'horn', [0, 0.005, 0.062], { rot: [0.45, 0, 0] }),
  // 다층 갑피
  LR('cd_brow_ridge', 'plate', 'head', ['box', 0.055, 0.02, 0.03], 'skin2', [0.04, 0.17, 0.088], { rot: [0, 0, 0.22] }),
  P('cd_collar', 'plate', 'chest', ['torus', 0.138, 0.02, 4, 12], 'armor', [0, 0.312, 0.0], { rot: [HALF_PI, 0, 0], scale: [1, 0.75, 1] }),
  LR('cd_rib_plate_a', 'plate', 'chest', ['box', 0.085, 0.026, 0.03], 'skin2', [0.075, 0.25, 0.1], { rot: [0, 0, 0.14] }),
  LR('cd_rib_plate_b', 'plate', 'chest', ['box', 0.08, 0.024, 0.03], 'skin2', [0.07, 0.205, 0.1], { rot: [0, 0, 0.12] }),
  LR('cd_rib_plate_c', 'plate', 'chest', ['box', 0.07, 0.022, 0.03], 'skin2', [0.062, 0.16, 0.098], { rot: [0, 0, 0.1], skipMobile: true }),
  P('cd_waist_band', 'plate', 'spine', ['torus', 0.135, 0.018, 4, 12], 'armor2', [0, 0.11, 0], { rot: [HALF_PI, 0, 0], scale: [1, 0.72, 1] }),
  LIMB('cd_pauldron', 'plate', 'shoulder', ['sph', 0.118, 9, 6], 'armor', [0.045, 0.03, 0], { rot: [0, 0, -0.2], scale: [0.86, 0.78, 0.98] }),
  LR('cd_wing_rib', 'plate', 'cape1', ['box', 0.022, 0.44, 0.03], 'armor2', [0.27, 0.04, -0.034], { rot: [0, 0, 0.55] }),
  LR('cd_tasset', 'plate', 'pelvis', ['box', 0.09, 0.18, 0.032], 'leather2', [0.1, -0.17, 0.095], { rot: [0.08, 0, 0.1] }),
  LIMB('cd_bracer_layer', 'plate', 'forearm', ['cyl', 0.068, 0.06, 0.11, 8, true], 'armor2', [0, -0.225, 0]),
  LIMB('cd_shin_plate', 'plate', 'shin', ['box', 0.082, 0.17, 0.034], 'armor2', [0, -0.25, 0.058]),
  // 대비
  LR('cd_lower_fang', 'contrast', 'head', ['cone', 0.012, 0.055, 4], 'bone', [0.018, 0.02, 0.086], { rot: [Math.PI, 0, 0] }),
  P('cd_core', 'contrast', 'chest', ['octa', 0.036], 'lavaS', [0, 0.235, 0.128], { scale: [1, 1.2, 0.6] }),
  LIMB('cd_pauldron_rim', 'contrast', 'shoulder', ['torus', 0.088, 0.014, 4, 10], 'trim', [0.045, -0.02, 0], { rot: [HALF_PI, 0, 0] }),
  P('cd_belt_ring', 'contrast', 'pelvis', ['octa', 0.03], 'trim', [0, 0.05, 0.13], { scale: [1, 1.1, 0.5] }),
];

// azgorath — 흑요석 판금·용암 균열·초대형 뿔투구·양날 도끼·불타는 망토 보스
const SPEC_AZGORATH = [
  // 실루엣
  P('az_crown_fin_a', 'silhouette', 'head', ['cone', 0.045, 0.24, 6], 'horn', [0, 0.44, 0.02], { rot: [0.15, 0, 0] }),
  P('az_crown_fin_b', 'silhouette', 'head', ['cone', 0.038, 0.2, 6], 'horn', [0, 0.47, -0.05], { rot: [-0.15, 0, 0], skipMobile: true }),
  LR('az_cheek_horn', 'silhouette', 'head', ['cone', 0.032, 0.15, 5], 'horn', [0.135, 0.08, 0.03], { rot: [0, 0, -1.28] }),
  LR('az_collar_spike_front', 'silhouette', 'chest', ['cone', 0.03, 0.13, 5], 'horn', [0.09, 0.35, 0.085], { rot: [0.4, 0, -0.4] }),
  LR('az_collar_spike_back', 'silhouette', 'chest', ['cone', 0.028, 0.12, 5], 'horn', [0.13, 0.35, -0.03], { rot: [-0.3, 0, -0.6], skipMobile: true }),
  LIMB('az_spike_extra_a', 'silhouette', 'shoulder', ['cone', 0.04, 0.24, 6], 'horn', [0.19, 0.115, 0.055], { rot: [0.2, 0, -0.6] }),
  LIMB('az_spike_extra_b', 'silhouette', 'shoulder', ['cone', 0.034, 0.2, 5], 'horn', [0.165, 0.125, -0.085], { rot: [-0.3, 0, -0.55], skipMobile: true }),
  P('az_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.14, 0.4, 0.025], 'cape', [-0.09, -0.44, -0.018]),
  P('az_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.14, 0.36, 0.025], 'cape', [0.08, -0.42, -0.018], { rot: [0, 0, -0.04] }),
  P('az_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.13, 0.3, 0.025], 'cape', [-0.24, -0.38, -0.015], { rot: [0, 0, 0.08] }),
  P('az_cape_tatter_d', 'silhouette', 'cape3', ['box', 0.12, 0.28, 0.025], 'shade', [0.23, -0.37, -0.015], { rot: [0, 0, -0.08], skipMobile: true }),
  LIMB('az_bracer_fin', 'silhouette', 'forearm', ['cone', 0.032, 0.15, 5], 'horn', [0, -0.12, -0.075], { rot: [-0.9, 0, 0] }),
  LIMB('az_knee_spike', 'silhouette', 'shin', ['cone', 0.042, 0.16, 6], 'horn', [0, 0.01, 0.075], { rot: [0.45, 0, 0] }),
  // 다층 판금
  P('az_brow_plate', 'plate', 'head', ['box', 0.16, 0.036, 0.035], 'armor2', [0, 0.19, 0.105], { rot: [0.15, 0, 0] }),
  LR('az_brow_side', 'plate', 'head', ['box', 0.085, 0.034, 0.03], 'armor2', [0.062, 0.182, 0.1], { rot: [0.1, 0, 0.24] }),
  P('az_jaw_guard', 'plate', 'head', ['box', 0.15, 0.052, 0.05], 'armor2', [0, 0.055, 0.105]),
  P('az_gorget', 'plate', 'chest', ['cyl', 0.222, 0.2, 0.085, 10, true], 'armor2', [0, 0.305, 0.006], { scale: [1, 1, 0.72] }),
  LIMB('az_pauldron_layer', 'plate', 'shoulder', ['sph', 0.192, 11, 7], 'armor2', [0.072, 0.07, 0], { rot: [0, 0, -0.3], scale: [0.82, 0.48, 1.0] }),
  P('az_belt_band', 'plate', 'pelvis', ['torus', 0.19, 0.022, 4, 12], 'armor2', [0, 0.04, 0], { rot: [HALF_PI, 0, 0], scale: [1, 0.78, 1] }),
  LR('az_tasset', 'plate', 'pelvis', ['box', 0.12, 0.25, 0.036], 'armor', [0.122, -0.2, 0.112], { rot: [0.08, 0, 0.1] }),
  LR('az_cape_clasp', 'plate', 'chest', ['sph', 0.048, 7, 5], 'armor2', [0.16, 0.3, -0.13], { scale: [1, 1, 0.6] }),
  LIMB('az_bracer_layer', 'plate', 'forearm', ['cyl', 0.082, 0.07, 0.13, 8, true], 'armor2', [0, -0.235, 0]),
  LIMB('az_shin_plate', 'plate', 'shin', ['box', 0.098, 0.2, 0.04], 'armor2', [0, -0.25, 0.078]),
  LIMB('az_thigh_plate', 'plate', 'thigh', ['box', 0.125, 0.2, 0.034], 'armor2', [0, -0.26, 0.098]),
  // 대비
  P('az_forehead_gem', 'contrast', 'head', ['octa', 0.038], 'lavaS', [0, 0.225, 0.115], { scale: [1, 1.2, 0.6] }),
  P('az_chest_trim', 'contrast', 'chest', ['torus', 0.205, 0.018, 4, 12], 'trim', [0, 0.19, 0.008], { rot: [HALF_PI, 0, 0], scale: [1, 0.73, 1] }),
  LR('az_rune_gem', 'contrast', 'chest', ['octa', 0.028], 'lavaS', [0.125, 0.245, 0.128], { scale: [0.85, 1.2, 0.55] }),
  P('az_core_gem', 'contrast', 'chest', ['octa', 0.03], 'lavaS', [0, 0.105, 0.14], { scale: [1, 1.1, 0.55] }),
  P('az_crack_side_l', 'contrast', 'chest', ['box', 0.04, 0.2, 0.025], 'lavaS', [0.095, 0.16, 0.138], { rot: [0, 0, 0.4], skipMobile: true }),
  P('az_crack_side_r', 'contrast', 'chest', ['box', 0.036, 0.16, 0.025], 'lavaS', [-0.1, 0.15, 0.136], { rot: [0, 0, -0.45], skipMobile: true }),
  LIMB('az_pauldron_rim', 'contrast', 'shoulder', ['torus', 0.135, 0.019, 5, 12], 'trim', [0.062, -0.018, 0], { rot: [HALF_PI, 0, 0] }),
  LR('az_tasset_trim', 'contrast', 'pelvis', ['box', 0.122, 0.036, 0.04], 'trim', [0.122, -0.31, 0.117], { rot: [0.08, 0, 0.1], skipMobile: true }),
  P('az_belt_gem', 'contrast', 'pelvis', ['octa', 0.036], 'lavaS', [0, 0.015, 0.165], { scale: [1, 1.2, 0.6] }),
  LR('az_belt_ring', 'contrast', 'pelvis', ['torus', 0.048, 0.013, 4, 9], 'trim', [0.13, 0.01, 0.14], { rot: [0.2, 0, 0.1], skipMobile: true }),
  P('az_cape_ember_a', 'contrast', 'cape3', ['box', 0.085, 0.06, 0.03], 'lavaS', [-0.09, -0.645, -0.02]),
  P('az_cape_ember_b', 'contrast', 'cape3', ['box', 0.075, 0.055, 0.03], 'lavaS', [0.08, -0.6, -0.02], { skipMobile: true }),
];

/* ── 동료 7종 ───────────────────────────────────────────────────────────── */

// ranger (ally_lia · ally_ranger_m) — 가죽 흉갑·후드·활·화살통
function rangerSpec(prefix) {
  const q = prefix;
  return [
    // 실루엣
    P(q + '_hood_peak', 'silhouette', 'head', ['cone', 0.024, 0.07, 5], 'cape', [0, 0.345, -0.175], { rot: [-0.8, 0, 0] }),
    LR(q + '_hood_fold', 'silhouette', 'head', ['box', 0.028, 0.15, 0.06], 'shade', [0.103, 0.13, -0.02], { rot: [0, 0, -0.12], skipMobile: true }),
    LIMB(q + '_shoulder_feather', 'silhouette', 'shoulder', ['cone', 0.018, 0.075, 4], 'accent', [0.062, 0.09, -0.03], { rot: [-0.2, 0, -0.65], skipMobile: true }),
    P(q + '_quiver_arrow_a', 'silhouette', 'chest', ['cyl', 0.007, 0.007, 0.26, 4], 'wood', [0.075, 0.5, -0.145], { rot: [-0.12, 0, 0.32] }),
    P(q + '_quiver_arrow_b', 'silhouette', 'chest', ['cyl', 0.007, 0.007, 0.24, 4], 'wood', [0.12, 0.475, -0.155], { rot: [-0.12, 0, 0.32], skipMobile: true }),
    P(q + '_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.075, 0.25, 0.018], 'cape', [-0.01, -0.36, -0.012]),
    P(q + '_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.07, 0.18, 0.018], 'cape', [-0.1, -0.32, -0.01], { rot: [0, 0, 0.06] }),
    P(q + '_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.07, 0.19, 0.018], 'shade', [0.085, -0.325, -0.01], { rot: [0, 0, -0.05], skipMobile: true }),
    // 다층 판
    P(q + '_mantle', 'plate', 'chest', ['torus', 0.16, 0.024, 4, 12], 'cape', [0, 0.305, -0.01], { rot: [HALF_PI, 0, 0], scale: [1.02, 0.84, 1] }),
    LIMB(q + '_pauldron', 'plate', 'shoulder', ['box', 0.1, 0.03, 0.105], 'leather2', [0.03, 0.058, 0], { rot: [0, 0, -0.32] }),
    LIMB(q + '_pauldron_trim', 'plate', 'shoulder', ['torus', 0.072, 0.011, 4, 10], 'leather2', [0.02, -0.032, 0], { rot: [HALF_PI, 0, 0] }),
    LR(q + '_tasset', 'plate', 'pelvis', ['box', 0.07, 0.15, 0.028], 'leather', [0.112, -0.135, 0.07], { rot: [0.05, 0, 0.12] }),
    LIMB(q + '_bracer', 'plate', 'forearm', ['cyl', 0.045, 0.037, 0.12, 6, true], 'leather2', [0, -0.14, 0]),
    LIMB(q + '_knee', 'plate', 'shin', ['sph', 0.048, 7, 5], 'leather', [0, 0.005, 0.028], { scale: [1, 0.95, 1.12] }),
    LIMB(q + '_thigh_strap', 'plate', 'thigh', ['torus', 0.058, 0.01, 4, 9], 'leather2', [0, -0.12, 0], { rot: [HALF_PI, 0, 0], skipMobile: true }),
    // 대비
    P(q + '_hood_rim', 'contrast', 'head', ['torus', 0.086, 0.011, 4, 10], 'accent', [0, 0.135, 0.056], { rot: [0.16, 0, 0] }),
    P(q + '_chest_buckle', 'contrast', 'chest', ['box', 0.055, 0.055, 0.03], 'trim', [0.02, 0.16, 0.118], { rot: [0, 0, 0.62] }),
    P(q + '_quiver_fletch_a', 'contrast', 'chest', ['cone', 0.02, 0.07, 4], 'accent', [0.032, 0.635, -0.137], { rot: [-0.12, 0, 0.32] }),
    P(q + '_quiver_fletch_b', 'contrast', 'chest', ['cone', 0.018, 0.06, 4], 'accent', [0.072, 0.6, -0.152], { rot: [-0.12, 0, 0.32], skipMobile: true }),
    P(q + '_belt_pouch', 'contrast', 'pelvis', ['sph', 0.048, 7, 5], 'leather2', [0.125, 0.02, 0.1], { scale: [0.9, 1.15, 0.72] }),
    LIMB(q + '_bracer_band', 'contrast', 'forearm', ['torus', 0.043, 0.009, 4, 8], 'trim', [0, -0.085, 0], { rot: [HALF_PI, 0, 0] }),
  ];
}

// ally_lia 전용 — 후드 아래 흘러내리는 머리채 보강
const LIA_EXTRA = [
  P('lia_hair_braid', 'silhouette', 'head', ['cone', 0.032, 0.17, 5], 'hair', [0, -0.19, -0.075], { rot: [0.32, 0, 0] }),
  LR('lia_hair_lock', 'silhouette', 'head', ['box', 0.028, 0.22, 0.045], 'hair', [0.082, 0.0, -0.02], { rot: [0.12, 0, -0.05], skipMobile: true }),
];

// ally_korban — 개방형 투구·수염·판금·붉은 망토·검+카이트 방패
const SPEC_ALLY_KORBAN = [
  // 실루엣
  P('ko_helm_crest', 'silhouette', 'head', ['cone', 0.026, 0.14, 5], 'cloth', [0, 0.3, 0.03], { rot: [-0.3, 0, 0] }),
  P('ko_helm_crest_tip', 'silhouette', 'head', ['cone', 0.028, 0.16, 5], 'cloth', [0, 0.31, -0.05], { rot: [-0.6, 0, 0] }),
  P('ko_helm_crest_tail', 'silhouette', 'head', ['cone', 0.022, 0.14, 5], 'cloth', [0, 0.285, -0.125], { rot: [-0.95, 0, 0], skipMobile: true }),
  LR('ko_helm_wing', 'silhouette', 'head', ['cone', 0.024, 0.1, 5], 'trim', [0.115, 0.2, -0.01], { rot: [0, 0, -1.05], skipMobile: true }),
  P('ko_beard_braid', 'silhouette', 'head', ['cone', 0.028, 0.11, 5], 'hair', [0, -0.02, 0.07], { rot: [0.32, 0, 0] }),
  LIMB('ko_pauldron_spike', 'silhouette', 'shoulder', ['cone', 0.028, 0.11, 5], 'metal2', [0.085, 0.085, 0], { rot: [0, 0, -0.7] }),
  P('ko_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.1, 0.3, 0.02], 'cape', [0, -0.38, -0.014]),
  P('ko_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.095, 0.22, 0.02], 'cape', [-0.14, -0.34, -0.012], { rot: [0, 0, 0.06] }),
  P('ko_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.095, 0.24, 0.02], 'shade', [0.14, -0.35, -0.012], { rot: [0, 0, -0.06], skipMobile: true }),
  // 다층 판
  LR('ko_helm_cheek', 'plate', 'head', ['box', 0.026, 0.14, 0.095], 'metal2', [0.1, 0.115, 0.015], { rot: [0, 0, -0.05] }),
  P('ko_gorget', 'plate', 'chest', ['torus', 0.13, 0.022, 5, 12], 'metal2', [0, 0.31, 0.004], { rot: [HALF_PI, 0, 0], scale: [1, 0.8, 1] }),
  P('ko_chest_upper', 'plate', 'chest', ['cyl', 0.19, 0.16, 0.1, 10, true], 'metal2', [0, 0.25, 0.006], { scale: [1, 1, 0.69] }),
  LIMB('ko_pauldron_layer', 'plate', 'shoulder', ['sph', 0.122, 10, 6], 'metal2', [0.05, 0.058, 0], { rot: [0, 0, -0.3], scale: [0.88, 0.46, 0.96] }),
  LR('ko_tasset_plate', 'plate', 'pelvis', ['box', 0.095, 0.19, 0.032], 'metal2', [0.115, -0.15, 0.1], { rot: [0.08, 0, 0.1] }),
  LIMB('ko_bracer_layer', 'plate', 'forearm', ['cyl', 0.056, 0.048, 0.11, 8, true], 'metal2', [0, -0.235, 0]),
  LIMB('ko_knee', 'plate', 'shin', ['sph', 0.062, 8, 5], 'metal2', [0, 0.0, 0.03], { scale: [1, 0.95, 1.15] }),
  LIMB('ko_thigh_plate', 'plate', 'thigh', ['box', 0.09, 0.17, 0.034], 'metal2', [0, -0.2, 0.088]),
  // 대비
  P('ko_crest_plate', 'contrast', 'chest', ['box', 0.05, 0.24, 0.03], 'trim', [0, 0.17, 0.118]),
  P('ko_crest_emblem', 'contrast', 'chest', ['sph', 0.05, 8, 5], 'trim', [0, 0.225, 0.125], { scale: [1.05, 1.2, 0.45] }),
  LIMB('ko_pauldron_trim', 'contrast', 'shoulder', ['torus', 0.096, 0.014, 4, 12], 'trim', [0.05, -0.02, 0], { rot: [HALF_PI, 0, 0] }),
  P('ko_belt_buckle', 'contrast', 'pelvis', ['octa', 0.032], 'trim', [0, 0.065, 0.118], { scale: [1, 1.15, 0.5] }),
  P('ko_cape_clasp', 'contrast', 'chest', ['box', 0.17, 0.035, 0.04], 'trim', [0, 0.302, -0.137]),
];

// ally_valen — 밀폐 기사 투구·창·판금·푸른 망토 창기사
const SPEC_ALLY_VALEN = [
  // 실루엣
  P('va_helm_fin', 'silhouette', 'head', ['box', 0.03, 0.12, 0.32], 'trim', [0, 0.3, -0.03]),
  P('va_helm_fin_tip', 'silhouette', 'head', ['cone', 0.028, 0.1, 5], 'trim', [0, 0.31, -0.215], { rot: [-0.9, 0, 0], skipMobile: true }),
  LR('va_helm_wing', 'silhouette', 'head', ['cone', 0.03, 0.13, 5], 'trim', [0.145, 0.23, -0.02], { rot: [0, 0, -0.85] }),
  P('va_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.1, 0.3, 0.02], 'cape', [0.0, -0.38, -0.014]),
  P('va_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.095, 0.22, 0.02], 'cape', [-0.13, -0.34, -0.012], { rot: [0, 0, 0.06] }),
  P('va_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.09, 0.22, 0.02], 'shade', [0.13, -0.34, -0.012], { rot: [0, 0, -0.06], skipMobile: true }),
  // 다층 판
  LR('va_helm_cheek', 'plate', 'head', ['box', 0.024, 0.13, 0.11], 'metal2', [0.106, 0.105, 0.01]),
  P('va_gorget', 'plate', 'chest', ['torus', 0.132, 0.022, 5, 12], 'metal2', [0, 0.312, 0.004], { rot: [HALF_PI, 0, 0], scale: [1, 0.8, 1] }),
  P('va_chest_upper', 'plate', 'chest', ['cyl', 0.192, 0.163, 0.1, 10, true], 'metal2', [0, 0.252, 0.006], { scale: [1, 1, 0.69] }),
  P('va_tabard', 'plate', 'pelvis', ['box', 0.14, 0.34, 0.03], 'cloth', [0, -0.16, 0.105], { rot: [0.06, 0, 0] }),
  LIMB('va_pauldron_layer', 'plate', 'shoulder', ['sph', 0.126, 10, 6], 'metal2', [0.05, 0.058, 0], { rot: [0, 0, -0.3], scale: [0.88, 0.46, 0.96] }),
  LR('va_cape_clasp', 'plate', 'chest', ['sph', 0.045, 7, 5], 'metal2', [0.145, 0.3, -0.125], { scale: [1, 1, 0.6] }),
  LR('va_tasset', 'plate', 'pelvis', ['box', 0.095, 0.2, 0.032], 'metal2', [0.118, -0.15, 0.095], { rot: [0.08, 0, 0.1] }),
  LIMB('va_bracer_layer', 'plate', 'forearm', ['cyl', 0.058, 0.05, 0.12, 8, true], 'metal2', [0, -0.23, 0]),
  LIMB('va_knee', 'plate', 'shin', ['sph', 0.062, 8, 5], 'metal2', [0, 0.0, 0.028], { scale: [1, 0.95, 1.15] }),
  LIMB('va_thigh_plate', 'plate', 'thigh', ['box', 0.088, 0.17, 0.032], 'metal2', [0, -0.2, 0.086]),
  // 대비
  P('va_tabard_trim', 'contrast', 'pelvis', ['box', 0.035, 0.34, 0.034], 'trim', [0, -0.16, 0.108], { rot: [0.06, 0, 0] }),
  LIMB('va_pauldron_trim', 'contrast', 'shoulder', ['torus', 0.098, 0.014, 4, 12], 'trim', [0.05, -0.02, 0], { rot: [HALF_PI, 0, 0] }),
  P('va_belt_buckle', 'contrast', 'pelvis', ['octa', 0.03], 'trim', [0, 0.065, 0.118], { scale: [1, 1.15, 0.5] }),
];

// mage (ally_mage_f · ally_mage_m) — 로브·망토·지팡이
function mageSpec(prefix) {
  const q = prefix;
  return [
    // 실루엣
    P(q + '_robe_hem_a', 'silhouette', 'pelvis', ['box', 0.09, 0.14, 0.024], 'cloth', [0.0, -0.705, 0.235], { rot: [-0.12, 0, 0] }),
    P(q + '_robe_hem_b', 'silhouette', 'pelvis', ['box', 0.09, 0.1, 0.024], 'shade', [0.11, -0.685, 0.19], { rot: [-0.12, 0, 0.08], skipMobile: true }),
    P(q + '_robe_hem_c', 'silhouette', 'pelvis', ['box', 0.09, 0.1, 0.024], 'shade', [-0.11, -0.685, 0.19], { rot: [-0.12, 0, -0.08], skipMobile: true }),
    P(q + '_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.09, 0.27, 0.02], 'cape', [0, -0.35, -0.014]),
    P(q + '_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.085, 0.2, 0.02], 'cape', [-0.1, -0.32, -0.012], { rot: [0, 0, 0.05] }),
    P(q + '_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.08, 0.19, 0.02], 'cape', [0.095, -0.315, -0.012], { rot: [0, 0, -0.05], skipMobile: true }),
    // 다층 판
    P(q + '_mantle_torus', 'plate', 'chest', ['torus', 0.17, 0.024, 5, 12], 'cloth2', [0, 0.305, -0.005], { rot: [HALF_PI, 0, 0], scale: [1.06, 0.82, 1] }),
    LIMB(q + '_capelet', 'plate', 'shoulder', ['sph', 0.098, 9, 6], 'cloth', [0.045, 0.022, 0], { scale: [1.0, 0.5, 0.98] }),
    LIMB(q + '_sleeve_cuff', 'plate', 'forearm', ['torus', 0.058, 0.014, 4, 10], 'cloth2', [0, -0.19, 0], { rot: [HALF_PI, 0, 0] }),
    LR(q + '_robe_panel', 'plate', 'pelvis', ['box', 0.1, 0.36, 0.03], 'cloth', [0.1, -0.43, 0.212], { rot: [-0.08, 0, 0.05] }),
    P(q + '_robe_trim_l', 'contrast', 'pelvis', ['box', 0.022, 0.37, 0.028], 'accent', [0.148, -0.43, 0.22], { rot: [-0.08, 0, 0.05], skipMobile: true }),
    P(q + '_robe_trim_r', 'contrast', 'pelvis', ['box', 0.022, 0.37, 0.028], 'accent', [-0.148, -0.43, 0.22], { rot: [-0.08, 0, -0.05], skipMobile: true }),
    P(q + '_belt_cord', 'plate', 'pelvis', ['torus', 0.145, 0.016, 4, 12], 'cloth2', [0, 0.02, 0], { rot: [HALF_PI, 0, 0], scale: [1, 0.78, 1] }),
    // 대비
    P(q + '_sash', 'contrast', 'chest', ['box', 0.048, 0.4, 0.03], 'shade', [0.015, 0.16, 0.118], { rot: [0, 0, 0.5] }),
    P(q + '_brooch', 'contrast', 'chest', ['octa', 0.032], 'trim', [0, 0.265, 0.117], { scale: [1, 1.2, 0.6] }),
    P(q + '_belt_gem', 'contrast', 'pelvis', ['octa', 0.026], 'trim', [0, 0.02, 0.118], { scale: [1, 1.2, 0.55] }),
  ];
}

const MAGE_F_EXTRA = [
  P('mf_hair_braid', 'silhouette', 'head', ['cone', 0.035, 0.16, 5], 'hair', [0, -0.22, -0.065], { rot: [0.3, 0, 0] }),
  LR('mf_hair_lock', 'silhouette', 'head', ['box', 0.03, 0.22, 0.04], 'hair', [0.09, 0.03, -0.02], { rot: [0.1, 0, -0.06], skipMobile: true }),
  P('mf_circlet_gem', 'contrast', 'head', ['octa', 0.022], 'accent', [0, 0.192, 0.088], { scale: [1, 1.1, 0.6] }),
];

const MAGE_M_EXTRA = [
  P('mm_hat_tip', 'silhouette', 'head', ['cone', 0.03, 0.11, 5], 'cloth', [0, 0.5, -0.14], { rot: [-0.62, 0, 0] }),
  P('mm_hat_brim_rim', 'plate', 'head', ['torus', 0.25, 0.012, 4, 14], 'cloth2', [0, 0.208, -0.012], { rot: [HALF_PI - 0.12, 0, 0] }),
  P('mm_hat_gem', 'contrast', 'head', ['octa', 0.026], 'accent', [0, 0.262, 0.036], { scale: [1, 1, 0.6] }),
];

// ally_warrior_m — 기사 투구·판금·붉은 망토·검+카이트 방패
const SPEC_ALLY_WARRIOR_M = [
  // 실루엣
  P('wa_helm_crest', 'silhouette', 'head', ['box', 0.032, 0.11, 0.3], 'trim', [0, 0.295, -0.02]),
  P('wa_helm_crest_tip', 'silhouette', 'head', ['cone', 0.028, 0.1, 5], 'trim', [0, 0.3, -0.2], { rot: [-0.9, 0, 0], skipMobile: true }),
  LR('wa_helm_horn', 'silhouette', 'head', ['cone', 0.028, 0.11, 5], 'metal2', [0.13, 0.24, -0.02], { rot: [0, 0, -0.8] }),
  P('wa_cape_tatter_b', 'silhouette', 'cape3', ['box', 0.1, 0.3, 0.02], 'cape', [0.0, -0.38, -0.014]),
  P('wa_cape_tatter_a', 'silhouette', 'cape3', ['box', 0.095, 0.22, 0.02], 'cape', [-0.13, -0.34, -0.012], { rot: [0, 0, 0.06] }),
  P('wa_cape_tatter_c', 'silhouette', 'cape3', ['box', 0.09, 0.22, 0.02], 'shade', [0.13, -0.34, -0.012], { rot: [0, 0, -0.06], skipMobile: true }),
  // 다층 판
  LR('wa_helm_cheek', 'plate', 'head', ['box', 0.024, 0.13, 0.11], 'metal2', [0.106, 0.105, 0.01]),
  P('wa_gorget', 'plate', 'chest', ['torus', 0.132, 0.022, 5, 12], 'metal2', [0, 0.312, 0.004], { rot: [HALF_PI, 0, 0], scale: [1, 0.8, 1] }),
  P('wa_chest_upper', 'plate', 'chest', ['cyl', 0.192, 0.163, 0.1, 10, true], 'metal2', [0, 0.252, 0.006], { scale: [1, 1, 0.69] }),
  LIMB('wa_pauldron_layer', 'plate', 'shoulder', ['sph', 0.126, 10, 6], 'metal2', [0.05, 0.058, 0], { rot: [0, 0, -0.3], scale: [0.88, 0.46, 0.96] }),
  LR('wa_cape_clasp', 'plate', 'chest', ['sph', 0.045, 7, 5], 'metal2', [0.145, 0.3, -0.125], { scale: [1, 1, 0.6] }),
  LR('wa_tasset', 'plate', 'pelvis', ['box', 0.095, 0.2, 0.032], 'metal2', [0.118, -0.15, 0.095], { rot: [0.08, 0, 0.1] }),
  LIMB('wa_bracer_layer', 'plate', 'forearm', ['cyl', 0.058, 0.05, 0.12, 8, true], 'metal2', [0, -0.23, 0]),
  LIMB('wa_knee', 'plate', 'shin', ['sph', 0.062, 8, 5], 'metal2', [0, 0.0, 0.028], { scale: [1, 0.95, 1.15] }),
  LIMB('wa_thigh_plate', 'plate', 'thigh', ['box', 0.088, 0.17, 0.032], 'metal2', [0, -0.2, 0.086]),
  // 대비
  P('wa_chest_emblem', 'contrast', 'chest', ['sph', 0.048, 8, 5], 'trim', [0, 0.22, 0.122], { scale: [1.05, 1.2, 0.45] }),
  LIMB('wa_pauldron_trim', 'contrast', 'shoulder', ['torus', 0.098, 0.014, 4, 12], 'trim', [0.05, -0.02, 0], { rot: [HALF_PI, 0, 0] }),
  P('wa_belt_buckle', 'contrast', 'pelvis', ['octa', 0.03], 'trim', [0, 0.065, 0.118], { scale: [1, 1.15, 0.5] }),
];

const SPECS_RAW = Object.freeze({
  skeleton_warrior: SPEC_SKELETON_WARRIOR,
  skeleton_archer: SPEC_SKELETON_ARCHER,
  skeleton_champion: SPEC_SKELETON_CHAMPION,
  corrupted_demon: SPEC_CORRUPTED_DEMON,
  azgorath: SPEC_AZGORATH,
  ally_lia: [...rangerSpec('lia'), ...LIA_EXTRA],
  ally_korban: SPEC_ALLY_KORBAN,
  ally_valen: SPEC_ALLY_VALEN,
  ally_mage_f: [...mageSpec('mf'), ...MAGE_F_EXTRA],
  ally_mage_m: [...mageSpec('mm'), ...MAGE_M_EXTRA],
  ally_ranger_m: rangerSpec('rgm'),
  ally_warrior_m: SPEC_ALLY_WARRIOR_M,
});

/* ════════════════════════════════════════════════════════════════════════════
   2. LOD 해석 · 스펙 조회 · 실측 기반 예산표
   ════════════════════════════════════════════════════════════════════════════ */

export function resolveDetailLodV86(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (o.lod === 'mobile') return 'mobile';
  if (o.lod === 'desktop') return 'desktop';
  return o.mobile === true || o.mobileTier === true ? 'mobile' : 'desktop';
}

/** kind + lod → 실제 생성될 파츠 목록(동결). 미등록 kind 는 null (fail-closed). */
export function buildDetailSpecV86(kind, opts = {}) {
  const raw = Object.prototype.hasOwnProperty.call(SPECS_RAW, kind) ? SPECS_RAW[kind] : null;
  if (!raw) return null;
  const lod = resolveDetailLodV86(opts);
  const out = [];
  for (const part of raw.flat(Infinity)) {
    if (lod === 'mobile') {
      if (part.skipMobile) continue;
      out.push(Object.freeze({ ...part, geo: lowGeoV86(part.geo) }));
    } else {
      out.push(part);
    }
  }
  return Object.freeze(out);
}

export function detailSpecStatsV86(kind, opts = {}) {
  const parts = buildDetailSpecV86(kind, opts);
  if (!parts) return null;
  const layers = { plate: 0, silhouette: 0, contrast: 0 };
  let tris = 0;
  for (const p of parts) { tris += estimateTris(p.geo); layers[p.layer] += estimateTris(p.geo); }
  return Object.freeze({ kind, lod: resolveDetailLodV86(opts), parts: parts.length, tris, layers });
}

// 실측 기반 예산표 — v47 원본 액터 실측 삼각형(baseTris) + v86 추가분(desktopTris / mobileTris) 상한.
// QA 계약(monster_ally_v86_preview.html › testContract · qa/test_monster_ally_detail_v86.js)이
// 실제 생성값 ≤ 예산을 강제한다. 상한은 실측 + 약 4~6% 헤드룸(데스크톱 746~1456 / 모바일 368~674 실측).
export const DETAIL_V86_BUDGETS = Object.freeze({
  //                       baseTris(실측)  desktop 추가 상한  mobile 추가 상한
  skeleton_warrior: Object.freeze({ baseTris: 2806, desktop: Object.freeze({ tris: 940, meshes: 7 }), mobile: Object.freeze({ tris: 540, meshes: 6 }) }),
  skeleton_archer: Object.freeze({ baseTris: 2970, desktop: Object.freeze({ tris: 1050, meshes: 8 }), mobile: Object.freeze({ tris: 550, meshes: 7 }) }),
  skeleton_champion: Object.freeze({ baseTris: 3240, desktop: Object.freeze({ tris: 1380, meshes: 7 }), mobile: Object.freeze({ tris: 710, meshes: 6 }) }),
  corrupted_demon: Object.freeze({ baseTris: 2344, desktop: Object.freeze({ tris: 940, meshes: 9 }), mobile: Object.freeze({ tris: 540, meshes: 8 }) }),
  azgorath: Object.freeze({ baseTris: 4007, desktop: Object.freeze({ tris: 1520, meshes: 7 }), mobile: Object.freeze({ tris: 700, meshes: 6 }) }),
  ally_lia: Object.freeze({ baseTris: 3153, desktop: Object.freeze({ tris: 1080, meshes: 8 }), mobile: Object.freeze({ tris: 550, meshes: 7 }) }),
  ally_korban: Object.freeze({ baseTris: 3495, desktop: Object.freeze({ tris: 1010, meshes: 6 }), mobile: Object.freeze({ tris: 520, meshes: 5 }) }),
  ally_valen: Object.freeze({ baseTris: 3365, desktop: Object.freeze({ tris: 1030, meshes: 5 }), mobile: Object.freeze({ tris: 550, meshes: 4 }) }),
  ally_mage_f: Object.freeze({ baseTris: 3404, desktop: Object.freeze({ tris: 780, meshes: 7 }), mobile: Object.freeze({ tris: 390, meshes: 7 }) }),
  ally_mage_m: Object.freeze({ baseTris: 3394, desktop: Object.freeze({ tris: 870, meshes: 6 }), mobile: Object.freeze({ tris: 450, meshes: 6 }) }),
  ally_ranger_m: Object.freeze({ baseTris: 3125, desktop: Object.freeze({ tris: 1040, meshes: 7 }), mobile: Object.freeze({ tris: 540, meshes: 6 }) }),
  ally_warrior_m: Object.freeze({ baseTris: 3421, desktop: Object.freeze({ tris: 1070, meshes: 4 }), mobile: Object.freeze({ tris: 550, meshes: 3 }) }),
});

export function checkBudgetV86(kind, lod, addedTris, meshCount) {
  const row = Object.prototype.hasOwnProperty.call(DETAIL_V86_BUDGETS, kind) ? DETAIL_V86_BUDGETS[kind] : null;
  if (!row) return { ok: false, reason: 'unsupported_kind' };
  const L = lod === 'mobile' ? 'mobile' : 'desktop';
  const cap = row[L];
  const ok = addedTris >= 0 && addedTris <= cap.tris && meshCount >= 0 && meshCount <= cap.meshes;
  return {
    ok, kind, lod: L, addedTris, meshCount,
    capTris: cap.tris, capMeshes: cap.meshes,
    totalTris: row.baseTris + addedTris,
    overBy: Math.max(0, addedTris - cap.tris),
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   3. 지오메트리 생성 · 대비 재질
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * 퇴화 삼각 0 인 닫힌 원뿔(측면 seg + 밑면 fan seg = 2*seg 삼각).
 * r147 ConeGeometry 는 꼭짓점에서 접힌 삼각(면적 0)을 seg 개 만들기 때문에 v86 은 자체 생성기를 쓴다.
 * 면별 평탄 노멀(정점 노멀 = 면 노멀)로 노멀 방향 불일치 0 을 보장한다.
 */
export function makeConeGeomV86(THREE, r, h, seg) {
  const n = Math.max(3, Math.round(seg));
  const pos = [], nor = [], uv = [];
  const half = h / 2;
  const pushTri = (a, b, c, ex, ey, ez) => {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz);
    if (!(l > 1e-14)) return false;
    nx /= l; ny /= l; nz /= l;
    if (nx * ex + ny * ey + nz * ez < 0) {
      const t = b; b = c; c = t;
      nx = -nx; ny = -ny; nz = -nz;
    }
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k += 1) nor.push(nx, ny, nz);
    uv.push(0.5, 1, 0, 0, 1, 0);
    return true;
  };
  const apex = [0, half, 0];
  const ring = [];
  for (let i = 0; i < n; i += 1) {
    const th = (i / n) * Math.PI * 2;
    ring.push([Math.sin(th) * r, -half, Math.cos(th) * r]);
  }
  let tris = 0;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i], b = ring[(i + 1) % n];
    const mx = (a[0] + b[0]) * 0.5, mz = (a[2] + b[2]) * 0.5;
    if (pushTri(apex, a, b, mx, 0, mz)) tris += 1;
    if (pushTri([0, -half, 0], a, b, 0, -1, 0)) tris += 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.userData.v86Tris = tris;
  return g;
}

function makeGeomV86(THREE, geo) {
  const t = geo[0];
  switch (t) {
    case 'box': return new THREE.BoxGeometry(geo[1], geo[2], geo[3]);
    case 'cyl': return new THREE.CylinderGeometry(geo[1], geo[2], geo[3], geo[4], 1, !!geo[5]);
    case 'cone': return makeConeGeomV86(THREE, geo[1], geo[2], geo[3]);
    case 'sph': return new THREE.SphereGeometry(geo[1], geo[2], geo[3]);
    case 'torus': return new THREE.TorusGeometry(geo[1], geo[2], geo[3], geo[4]);
    case 'octa': return new THREE.OctahedronGeometry(geo[1], 0);
    default: return null;
  }
}

/** v86 대비 재질 2종 — baseMats(model.mats) 색에서 파생. 소유 재질이므로 dispose()로 해제한다.
 *  trim 생성 후 shade 생성이 throw 하면 이미 만든 trim 을 즉시 dispose 하고 rethrow 한다(누수 0). */
export function createDetailMaterialsV86(THREE, baseMats) {
  const col = (m, fallback) => (m && m.color && typeof m.color.clone === 'function' ? m.color.clone() : new THREE.Color(fallback));
  const accent = col(baseMats && baseMats.accent, 0xc9a24a);
  const metal = col(baseMats && baseMats.metal, 0x9aa4b4);
  const cloth = col(baseMats && baseMats.cloth, 0x3a3228);
  const white = new THREE.Color(0xffffff);
  let trim = null;
  let shade = null;
  try {
    trim = new THREE.MeshStandardMaterial({
      color: accent.clone().lerp(metal, 0.45).lerp(white, 0.24),
      roughness: 0.24, metalness: 0.9,
    });
    trim.name = 'a3d_v86_trim';
    trim.userData.a3dBaseEmissive = new THREE.Color(0x000000);
    trim.userData.a3dBaseIntensity = 0;
    shade = new THREE.MeshStandardMaterial({
      color: cloth.clone().multiplyScalar(0.52),
      roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide,
    });
    shade.name = 'a3d_v86_shade';
    shade.userData.a3dBaseEmissive = new THREE.Color(0x000000);
    shade.userData.a3dBaseIntensity = 0;
    return { trim, shade };
  } catch (err) {
    // 생성 즉시 소유 추적 — 중간 실패 시 이미 만든 재질을 남기지 않는다.
    if (trim && typeof trim.dispose === 'function') { try { trim.dispose(); } catch (e) { /* noop */ } }
    if (shade && typeof shade.dispose === 'function') { try { shade.dispose(); } catch (e) { /* noop */ } }
    throw err;
  }
}

function resolveMatV86(key, baseMats, ownedMats) {
  if (key === 'trim' || key === 'shade') return ownedMats[key];
  return baseMats && baseMats[key] ? baseMats[key] : null;
}

/* ════════════════════════════════════════════════════════════════════════════
   4. 부착 — 기존 액터의 22본 스켈레톤에 스킨드 메시로 결합(드로우콜 = 재질 버킷 수)
   ════════════════════════════════════════════════════════════════════════════ */

const _identityBindByThree = new WeakMap();
// model 별 현재 유효 handle 소유권 레코드 — stale handle dispose 로부터 새 모델을 보호한다.
const _v86ModelState = new WeakMap();

function snapshotBoneInverseElements(skeleton) {
  if (!skeleton || !Array.isArray(skeleton.boneInverses)) return null;
  return skeleton.boneInverses.map((m) => (m && m.elements ? Array.prototype.slice.call(m.elements) : null));
}

function failHandle(reason) {
  return { ok: false, reason: String(reason), kind: null, lod: null, parts: 0, triangles: 0, meshes: [], geos: [], materials: null, matsList: [], disposed: true, dispose() {} };
}

/**
 * attachMonsterAllyDetailV86(THREE, model, { lod, fitScale }) — 원본 액터에 v86 디테일 레이어를 부착한다.
 *
 * 부착 계약(contract):
 *  · 원자적 교체(atomic swap) — 모든 파츠 생성 · 재질 버킷 병합 · 스킨 bind · 메시 생성 · rigRoot.add 가
 *    전부 성공하고 소유권/상태 이전(_v86ModelState · model.detailV86 · boneInverses)이 확정된 뒤에만 기존
 *    handle 을 정리한다(그 시점엔 새 소유권 토큰 때문에 stale dispose 가 되어 새 상태를 건드리지 않음).
 *    rigRoot.add 도중 throw 되면 방금 추가한 새 mesh 만 remove 하고 생성 지오메트리 · 재질을 전부
 *    dispose 하며, 이전 handle · boneInverses · model.detailV86 은 온전히 보존한다.
 *  · dispose 멱등 — disposed 가드로 2회 이상 호출해도 완전한 no-op. fitScaleApplied 는 dispose 시 0 으로
 *    리셋되고, boneInverses 는 부착 직전 스냅샷에서 직접 복원한다(역스케일 역곱 누적 금지).
 *  · 소유권 토큰 — handle 은 model 별 소유권 토큰을 가지며, 새 handle 이 부착된 뒤 오래된(stale)
 *    handle.dispose() 를 호출해도 새 handle 의 mesh · boneInverses · model.detailV86 를 건드리지 않는다.
 *  · 애니메이션 안전 bake — 파츠 지오메트리는 현재 애니메이션 포즈(bone.matrixWorld)가 아니라
 *    bind/rest pose(원본 boneInverses 스냅샷의 역행렬 = 스켈레톤 생성 시 rest 행렬) 기준으로 bake 한다.
 *    따라서 update() 로 애니메이션이 진행된 뒤 재부착해도 현재 포즈가 geometry 에 이중으로 굽히지 않는다.
 *    (생성 직후 1회 부착을 권장하며, 애니메이션 중 재부착도 안전하다.)
 * @returns {object} handle { ok, kind, lod, parts, triangles, layers, meshes, geos, materials, fitScale, budget, disposed, dispose }
 */
export function attachMonsterAllyDetailV86(THREE, model, opts = {}) {
  if (!THREE || typeof THREE.Group !== 'function' || typeof THREE.BufferGeometry !== 'function') return failHandle('no_three');
  if (!model || !model.isActor3D || !model.bones || !model.group) return failHandle('invalid_model');
  const kind = model.actorKind;
  if (!Object.prototype.hasOwnProperty.call(SPECS_RAW, kind)) return failHandle('unsupported_kind:' + String(kind));
  const lod = resolveDetailLodV86(opts);
  const parts = buildDetailSpecV86(kind, { lod });
  if (!parts || !parts.length) return failHandle('empty_spec');

  const B = model.bones;
  let rigRoot = null;
  if (B.pelvis) {
    let p = B.pelvis.parent;
    while (p) { if (p.name === 'Actors3D_RigRoot') { rigRoot = p; break; } p = p.parent; }
    if (!rigRoot) rigRoot = B.pelvis.parent;
  }
  if (!rigRoot) return failHandle('no_rig_root');

  const spec = kindSpec(kind);
  const sf = (spec && spec.h ? spec.h : NATURAL_HEIGHT) / NATURAL_HEIGHT;
  const skeleton = (rigRoot.userData && rigRoot.userData.actor3DSkeleton) ? rigRoot.userData.actor3DSkeleton : null;
  const hasSkin = !!(skeleton && typeof THREE.SkinnedMesh === 'function' && typeof THREE.Skeleton === 'function');

  // 현재 부착되어 있는 이전 handle — 커밋(모든 생성 성공) 시점에만 dispose 한다(실패 시 보존).
  const prevState = _v86ModelState.get(model) || null;
  const prevHandle = prevState
    ? prevState.handle
    : (model.detailV86 && typeof model.detailV86.dispose === 'function' ? model.detailV86 : null);

  // 원본 boneInverses 스냅샷(fitScale 적용 전) — dispose 복원용 + bind pose bake 기준.
  let baselineElems = null;
  if (hasSkin) {
    baselineElems = (prevState && prevState.skeleton === skeleton && prevState.baselineInverses)
      ? prevState.baselineInverses
      : snapshotBoneInverseElements(skeleton);
  }
  // bind/rest pose 행렬(rig-local) = inverse(boneInverse at skeleton creation).
  // 현재 애니메이션 포즈가 아니라 rest 기준으로 bake 하므로 애니메이션 중 재부착에도 안전하다.
  const bindPose = hasSkin && baselineElems
    ? baselineElems.map((el) => {
      if (!el) return null;
      try { return new THREE.Matrix4().fromArray(el).invert(); } catch (e) { return null; }
    })
    : null;
  const invRoot = new THREE.Matrix4().copy(rigRoot.matrixWorld).invert();

  const skipped = [];
  const layers = { plate: 0, silhouette: 0, contrast: 0 };
  const buckets = new Map(); // key = matKey -> { mat, parts: [{ g, boneIndex }] }
  const geos = [];           // 최종 병합 지오메트리(handle 소유)
  const meshes = [];         // 최종 SkinnedMesh/Mesh(handle 소유)
  const liveGeos = new Set(); // 임시 + 최종 — 아직 dispose 되지 않은 모든 지오메트리
  const matsList = [];
  let ownedMats = null;
  let addedTris = 0;

  const killGeo = (g) => {
    if (!g) return;
    if (liveGeos.has(g)) { liveGeos.delete(g); try { g.dispose(); } catch (e) { /* noop */ } }
  };
  const rollback = () => {
    for (const m of meshes) { try { if (m.parent) m.parent.remove(m); } catch (e) { /* noop */ } }
    meshes.length = 0;
    for (const g of Array.from(liveGeos)) killGeo(g);
    liveGeos.clear();
    for (const mt of matsList) { try { mt.dispose(); } catch (e) { /* noop */ } }
    matsList.length = 0;
  };

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _rel = new THREE.Matrix4();

  try {
    ownedMats = createDetailMaterialsV86(THREE, model.mats || {});
    matsList.push(ownedMats.trim, ownedMats.shade);

    // ── 1) 파츠 생성(아직 rigRoot 에 부착하지 않는다) ───────────────────────
    for (const part of parts) {
      const bone = B[part.bone];
      if (!bone) { skipped.push(part.id + ':bone:' + part.bone); continue; }
      const mat = resolveMatV86(part.mat, model.mats, ownedMats);
      if (!mat) { skipped.push(part.id + ':mat:' + part.mat); continue; }
      const boneIndex = hasSkin ? BONES_22.indexOf(part.bone) : -1;
      if (hasSkin && (boneIndex < 0 || !bindPose || !bindPose[boneIndex])) { skipped.push(part.id + ':boneIndex'); continue; }
      const g0 = makeGeomV86(THREE, part.geo);
      if (!g0) { skipped.push(part.id + ':geo:' + part.geo[0]); continue; }
      liveGeos.add(g0);
      _e.set(part.rot[0], part.rot[1], part.rot[2], 'XYZ');
      _q.setFromEuler(_e);
      _p.set(part.pos[0], part.pos[1], part.pos[2]);
      _s.set(part.scale[0], part.scale[1], part.scale[2]);
      _m.compose(_p, _q, _s);
      if (hasSkin) {
        // bind/rest pose 기준 bake (애니메이션 중 재부착에도 현재 포즈를 굽지 않는다)
        _rel.copy(bindPose[boneIndex]).multiply(_m);
        g0.applyMatrix4(_rel);
      } else {
        _rel.copy(invRoot).multiply(bone.matrixWorld).multiply(_m);
        g0.applyMatrix4(_rel);
      }
      let g = g0;
      if (g0.index) {
        g = g0.toNonIndexed();
        liveGeos.add(g);
        killGeo(g0);
      }
      if (!g.attributes || !g.attributes.position || !g.attributes.normal) { killGeo(g); skipped.push(part.id + ':attrs'); continue; }
      const tri = Math.floor(g.attributes.position.count / 3);
      let bk = buckets.get(part.mat);
      if (!bk) { bk = { mat, parts: [] }; buckets.set(part.mat, bk); }
      bk.parts.push({ g, boneIndex, boneName: part.bone, id: part.id });
      layers[part.layer] += tri;
      addedTris += tri;
    }

    // ── 2) 재질 버킷 병합 + SkinnedMesh 생성/bind (detached — 아직 add 안 함) ──
    for (const [matKey, bk] of buckets.entries()) {
      let total = 0, hasUv = true;
      for (const pt of bk.parts) { total += pt.g.attributes.position.count; if (!pt.g.attributes.uv) hasUv = false; }
      if (!total) { for (const pt of bk.parts) killGeo(pt.g); continue; }
      const pos = new Float32Array(total * 3);
      const nor = new Float32Array(total * 3);
      const uv = hasUv ? new Float32Array(total * 2) : null;
      const si = hasSkin ? new Uint16Array(total * 4) : null;
      const sw = hasSkin ? new Float32Array(total * 4) : null;
      let o3 = 0, o2 = 0, vo = 0;
      for (const pt of bk.parts) {
        const n = pt.g.attributes.position.count;
        pos.set(pt.g.attributes.position.array, o3);
        nor.set(pt.g.attributes.normal.array, o3);
        o3 += n * 3;
        if (uv) { uv.set(pt.g.attributes.uv.array, o2); o2 += n * 2; }
        if (hasSkin) {
          for (let i = 0; i < n; i += 1) { si[(vo + i) * 4] = pt.boneIndex; sw[(vo + i) * 4] = 1; }
        }
        vo += n;
        killGeo(pt.g); // 병합 버퍼로 복사 완료 → 임시 지오메트리 즉시 해제
      }
      const geo = new THREE.BufferGeometry();
      liveGeos.add(geo);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (hasSkin) {
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      }
      geo.computeBoundingSphere();
      if (geo.boundingSphere) geo.boundingSphere.radius += 1.2;
      geo.userData.actor3DV86Detail = true;
      geo.userData.v86MatKey = matKey;
      geo.userData.v86RimQuad = 0;
      geo.userData.v86PartIds = bk.parts.map((p) => p.id);
      let mesh;
      if (hasSkin) {
        mesh = new THREE.SkinnedMesh(geo, bk.mat);
        mesh.name = 'DetailV86_' + kind + '_' + matKey;
        mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
        // bind(skeleton) 만 호출하면 r147 이 skeleton.calculateInverses() 로 boneInverses 를 재계산해
        // (현재 본은 이미 sf 스케일된 상태) 원본 v47 스킨드 메시의 바인드가 깨진다.
        // 항등 bindMatrix 를 명시해 기존 boneInverses(바인드 공간)를 그대로 공유한다.
        let identityBind = _identityBindByThree.get(THREE);
        if (!identityBind) { identityBind = new THREE.Matrix4(); _identityBindByThree.set(THREE, identityBind); }
        mesh.bind(skeleton, identityBind);
      } else {
        mesh = new THREE.Mesh(geo, bk.mat);
        mesh.name = 'DetailV86_' + kind + '_' + matKey;
        mesh.castShadow = false; mesh.receiveShadow = false;
      }
      geos.push(geo); meshes.push(mesh);
    }
    buckets.clear();
  } catch (err) {
    // ── 실패 롤백: 생성한 지오메트리 · 재질 · 메시 전부 해제. 이전 handle · 모델 상태는 무변경. ──
    rollback();
    return failHandle('attach_failed:' + (err && err.message ? err.message : String(err)));
  }

  // ── 3) 커밋(원자적 교체) ──────────────────────────────────────────────────
  //   순서: 3a) 새 메시 전부 rigRoot.add → 3b) boneInverses·소유권/모델 상태 이전 확정
  //         → 3c) 그 뒤에만 기존 handle 정리(소유권이 넘어간 뒤라 stale dispose 가 되어
  //               새 boneInverses · _v86ModelState · model.detailV86 · 새 mesh 를 건드리지 않는다).
  //   어느 단계에서 throw 되어도 방금 붙인 새 mesh 만 remove 하고 생성한 geos/ownedMats 를
  //   전부 dispose 하며, 이전 handle · boneInverses · model.detailV86 은 온전히 보존한다.
  const applyFit = hasSkin && opts.fitScale !== false && Number.isFinite(sf) && Math.abs(sf - 1) > 1e-6;
  const S = applyFit ? new THREE.Matrix4().makeScale(sf, sf, sf) : null;
  const budget = checkBudgetV86(kind, lod, addedTris, meshes.length);
  let fitScaleApplied = 0;
  let disposed = false;
  let token = null;
  let handle = null;

  // ── 3a) 새 메시 부착 — 실패 시 방금 붙인 것만 떼고 롤백(기존 handle · boneInverses 무변경) ──
  const attached = [];
  try {
    for (const m of meshes) { rigRoot.add(m); attached.push(m); }
  } catch (err) {
    for (const m of attached) { try { if (m.parent) m.parent.remove(m); } catch (e) { /* noop */ } }
    rollback();
    return failHandle('attach_commit_failed:' + (err && err.message ? err.message : String(err)));
  }

  // ── 3b) 상태 이전 확정 — boneInverses 는 baseline 스냅샷에서 새 fitScale 로 다시 쓴다(누적 없음). ──
  let priorInverses = null;
  let stateSet = false;
  try {
    if (hasSkin && skeleton && Array.isArray(skeleton.boneInverses) && baselineElems) {
      priorInverses = snapshotBoneInverseElements(skeleton);
      const n = Math.min(skeleton.boneInverses.length, baselineElems.length);
      for (let i = 0; i < n; i += 1) {
        const el = baselineElems[i];
        const mtx = skeleton.boneInverses[i];
        if (!el || !mtx || !mtx.elements) continue;
        for (let e = 0; e < 16; e += 1) mtx.elements[e] = el[e];
        if (applyFit) {
          if (typeof mtx.premultiply === 'function') mtx.premultiply(S);
          else { for (let e = 0; e < 16; e += 1) if (e % 4 !== 3) mtx.elements[e] *= sf; }
        }
      }
      if (applyFit) fitScaleApplied = sf;
    } else if (applyFit && skeleton && Array.isArray(skeleton.boneInverses)) {
      for (let i = 0; i < skeleton.boneInverses.length; i += 1) skeleton.boneInverses[i].premultiply(S);
      fitScaleApplied = sf;
    }
    token = {};
    handle = {
      ok: true, moduleId: MODULE_ID, moduleVersion: MODULE_VERSION, kind, lod, parts: parts.length, skipped,
      triangles: addedTris, layers, meshes, geos,
      materials: ownedMats, matsList,
      fitScale: fitScaleApplied,
      budget,
      disposed: false,
      dispose() {
        if (disposed) return; // 멱등 — 2회 이상 호출해도 완전한 no-op
        disposed = true;
        handle.disposed = true;
        const st = _v86ModelState.get(model);
        const owns = !!(st && st.token === token && st.handle === handle);
        if (owns) {
          // boneInverses 는 부착 전 스냅샷에서 직접 복원(역스케일 역곱 누적 없음)
          if (fitScaleApplied && skeleton && baselineElems && Array.isArray(skeleton.boneInverses)) {
            const n = Math.min(skeleton.boneInverses.length, baselineElems.length);
            for (let i = 0; i < n; i += 1) {
              const el = baselineElems[i];
              const m = skeleton.boneInverses[i];
              if (el && m && m.elements) { for (let e = 0; e < 16; e += 1) m.elements[e] = el[e]; }
            }
          }
          fitScaleApplied = 0;
          handle.fitScale = 0;
          _v86ModelState.delete(model);
          if (model.detailV86 === handle) { try { delete model.detailV86; } catch (e) { model.detailV86 = undefined; } }
        } else {
          // stale handle — 새 모델의 skeleton · boneInverses · model.detailV86 는 절대 건드리지 않는다.
          fitScaleApplied = 0;
          handle.fitScale = 0;
        }
        // 자기 소유 리소스만 1회 정리(메시 detach · 지오메트리/재질 dispose)
        for (const m of meshes) { try { if (m.parent) m.parent.remove(m); } catch (e) { /* noop */ } }
        for (const g of geos) { try { g.dispose(); } catch (e) { /* noop */ } }
        for (const mt of matsList) { try { mt.dispose(); } catch (e) { /* noop */ } }
        meshes.length = 0; geos.length = 0;
      },
    };
    _v86ModelState.set(model, { token, handle, skeleton: hasSkin ? skeleton : null, baselineInverses: baselineElems });
    stateSet = true;
    model.detailV86 = handle;
  } catch (err) {
    // 상태 이전 실패 — 직전 boneInverses 복원 · 새 메시 detach · 생성 리소스 롤백 · 이전 상태 유지
    if (stateSet) {
      if (prevState) _v86ModelState.set(model, prevState); else _v86ModelState.delete(model);
    }
    if (priorInverses && skeleton && Array.isArray(skeleton.boneInverses)) {
      const n = Math.min(skeleton.boneInverses.length, priorInverses.length);
      for (let i = 0; i < n; i += 1) {
        const el = priorInverses[i]; const mm = skeleton.boneInverses[i];
        if (el && mm && mm.elements) { for (let e = 0; e < 16; e += 1) mm.elements[e] = el[e]; }
      }
    }
    for (const m of attached) { try { if (m.parent) m.parent.remove(m); } catch (e) { /* noop */ } }
    rollback();
    return failHandle('attach_commit_failed:' + (err && err.message ? err.message : String(err)));
  }

  // ── 3c) 기존 handle 정리 — 소유권 이전 뒤라 stale handle dispose 가 된다.
  //        새 모델의 boneInverses · _v86ModelState · model.detailV86 · 새 mesh 는 절대 건드리지 않는다. ──
  if (prevHandle && prevHandle !== handle) {
    try { prevHandle.dispose(); } catch (e) { /* noop */ }
  }
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════════
   5. 지오메트리 검증 — 노멀 방향 불일치 · 중복 삼각 · 퇴화 · NaN · rimQuad
   ════════════════════════════════════════════════════════════════════════════ */

export function validateDetailGeometryV86(THREE, handle, opts = {}) {
  const out = {
    ok: false, checkedMeshes: 0, triangles: 0,
    normalMismatch: 0, normalLengthBad: 0, degenerate: 0, duplicateFaces: 0,
    rimQuads: 0, rimQuadDuplicates: 0, nanCount: 0, negativeScale: 0,
    perMesh: [],
  };
  if (!handle || !handle.ok || !Array.isArray(handle.meshes)) return out;
  const epsArea = 1e-12;
  for (const mesh of handle.meshes) {
    const g = mesh && mesh.geometry;
    if (!g || !g.attributes || !g.attributes.position || !g.attributes.normal) continue;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const idx = g.index ? g.index.array : null;
    const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(pos.length / 9);
    out.checkedMeshes += 1;
    out.triangles += triCount;
    if (g.userData && g.userData.v86RimQuad) out.rimQuads += g.userData.v86RimQuad;
    if (mesh.scale && (mesh.scale.x < 0 || mesh.scale.y < 0 || mesh.scale.z < 0)) out.negativeScale += 1;
    const seen = new Set();
    const q = (v) => Math.round(v * 10000);
    const vx = [0, 0, 0], vy = [0, 0, 0], vz = [0, 0, 0];
    for (let t = 0; t < triCount; t += 1) {
      const i0 = idx ? idx[t * 3] : t * 3;
      const i1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
      const i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      for (let k = 0; k < 3; k += 1) {
        const p = (k === 0 ? i0 : k === 1 ? i1 : i2) * 3;
        const nx = nor[p], ny = nor[p + 1], nz = nor[p + 2];
        const px = pos[p], py = pos[p + 1], pz = pos[p + 2];
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) || !Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) out.nanCount += 1;
        const nl = Math.hypot(nx, ny, nz);
        if (Math.abs(nl - 1) > 1e-3) out.normalLengthBad += 1;
        if (k === 0) { vx[0] = px; vy[0] = py; vz[0] = pz; }
        else if (k === 1) { vx[1] = px; vy[1] = py; vz[1] = pz; }
        else { vx[2] = px; vy[2] = py; vz[2] = pz; }
      }
      const ax = vx[1] - vx[0], ay = vy[1] - vy[0], az = vz[1] - vz[0];
      const bx = vx[2] - vx[0], by = vy[2] - vy[0], bz = vz[2] - vz[0];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
      const area2 = Math.hypot(cx, cy, cz);
      if (!(area2 > epsArea)) { out.degenerate += 1; continue; }
      const inv = 1 / area2;
      const fnx = cx * inv, fny = cy * inv, fnz = cz * inv;
      // 면 법선(CCW 외향)과 정점 노멀 평균의 방향 일치 검사
      let snx = 0, sny = 0, snz = 0;
      const ids = [i0, i1, i2];
      for (let k = 0; k < 3; k += 1) { const p = ids[k] * 3; snx += nor[p]; sny += nor[p + 1]; snz += nor[p + 2]; }
      const sl = Math.hypot(snx, sny, snz) || 1;
      const dot = (fnx * snx + fny * sny + fnz * snz) / sl;
      if (!(dot > 0.0)) out.normalMismatch += 1;
      // 중복 삼각(동일 3 정점 집합 — 방향 무관)
      const tri = [[q(vx[0]), q(vy[0]), q(vz[0])], [q(vx[1]), q(vy[1]), q(vz[1])], [q(vx[2]), q(vy[2]), q(vz[2])]];
      tri.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]));
      const key = tri[0].join(',') + '|' + tri[1].join(',') + '|' + tri[2].join(',');
      if (seen.has(key)) out.duplicateFaces += 1; else seen.add(key);
    }
    out.perMesh.push({ name: mesh.name || '', tris: triCount, mat: mesh.material && mesh.material.name ? mesh.material.name : '' });
  }
  out.rimQuadDuplicates = out.rimQuads > 0 ? out.rimQuads : 0;
  out.ok = out.checkedMeshes > 0 && out.triangles > 0
    && out.normalMismatch === 0 && out.normalLengthBad === 0 && out.degenerate === 0
    && out.duplicateFaces === 0 && out.rimQuads === 0 && out.rimQuadDuplicates === 0
    && out.nanCount === 0 && out.negativeScale === 0;
  void opts;
  return out;
}

export default {
  MODULE_ID, MODULE_VERSION, DETAIL_V86_KINDS, DETAIL_V86_BUDGETS, RIM_QUAD_V86,
  estimateTris, lowGeoV86, resolveDetailLodV86, buildDetailSpecV86, detailSpecStatsV86,
  checkBudgetV86, createDetailMaterialsV86, attachMonsterAllyDetailV86, validateDetailGeometryV86,
};
