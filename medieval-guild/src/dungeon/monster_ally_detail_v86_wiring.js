// monster_ally_detail_v86_wiring.js — ?v=86 본편 배선 어댑터(몬스터·동료 3D 디테일 v86)
// ════════════════════════════════════════════════════════════════════════════
// · dungeon3d.js makeSpriteActor 가 createActor3D(THREE, aKind, ...) 직후 1회 호출한다.
//   (call: wireMonsterAllyDetailV86(THREE, model, { lod: MOBILE_TIER ? 'mobile' : 'desktop', fresnel: V48.fresnel }))
// · attachMonsterAllyDetailV86(THREE, model, { lod }) — 대상 12종(몬스터 5 · 동료 7)만 ok:true.
//   그 외 kind(주민·경비·AI 모험가 등)는 모듈이 fail-closed(ok:false)로 거부한다 → 기존 모델 그대로 유지.
// · DOT 체크 포인트 반영(피격 발광 hit flash):
//   v86 소유 대비 재질(trim/shade)은 a3dBaseEmissive/a3dBaseIntensity 메타를 보유하므로
//   v47 applyFlash 가 순회하는 재질 목록(model.matsList === matsObj.list)에 합류시켜
//   기존 액터 재질과 같은 타이밍으로 깜빡이게 한다(신규 재질 누락 0).
//   * V48 프레넬 피격 림 뱅크(fresnel.patch)도 같은 재질에 적용한다(기존 createActor3D 직후 규칙과 동일).
// · 수명주기:
//   - model.dispose() 를 감싸 v86 핸들(지오메트리 dispose · 대비 재질 dispose · boneInverses 원복 ·
//     DetailV86_* 메시 detach)을 먼저 정리한 뒤 기존 v47 dispose 를 실행한다.
//     재질 목록에서 v86 재질을 먼저 빼 v47 dispose 와의 중복 dispose 를 막는다.
//   - 재부착(wire 2회) 시 이전 v86 대비 재질을 model.matsList 에서 제거하고 새 재질만 남긴다.
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { attachMonsterAllyDetailV86, V86_CONTRAST_MAT_KEYS } from './monster_ally_detail_v86.js';

export const V86_WIRING_ID = 'monster_ally_detail_v86_wiring';
export const V86_WIRING_VERSION = '86.0.0';

function v86MatsOf(handle) {
  if (!handle || !handle.ok || !handle.materials) return [];
  const out = [];
  for (const k of V86_CONTRAST_MAT_KEYS) { const mt = handle.materials[k]; if (mt) out.push(mt); }
  return out;
}

/**
 * wireMonsterAllyDetailV86(THREE, model, { lod, fresnel }) — 본편 배선 1회 호출.
 *  · lod: 'desktop' | 'mobile' (본편 DEVICE_TIER/MOBILE_TIER 기준)
 *  · fresnel: { has(m), patch(m) } 선택 — V48 프레넬 피격 림 뱅크(없으면 생략)
 *  · 반환: attach 핸들(실패 시 ok:false 핸들 또는 null). 실패해도 model 은 기존 v47 외형 그대로 유지한다.
 */
export function wireMonsterAllyDetailV86(THREE, model, opts = {}) {
  if (!THREE || (typeof THREE !== 'object' && typeof THREE !== 'function')) return null;
  if (!model || model.isActor3D !== true) return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const lod = o.lod === 'mobile' ? 'mobile' : 'desktop';

  // 이전 배선(v86) 대비 재질 — 재부착 시 matsList 정리용(attach 성공 후에만 제거).
  let prevMats = [];
  try { prevMats = v86MatsOf(model.detailV86); } catch (e) { prevMats = []; }

  let h = null;
  try {
    h = attachMonsterAllyDetailV86(THREE, model, { lod });
  } catch (e) { h = null; }
  if (!h || !h.ok) return h || null;

  const mats = V86_CONTRAST_MAT_KEYS.map((k) => h.materials && h.materials[k]).filter(Boolean);

  // 1) V48 프레넬 피격 림 뱅크(선택) — 기존 액터 재질과 같은 공유 uniform 패치
  try {
    const fresnel = o.fresnel;
    if (fresnel && typeof fresnel.patch === 'function') {
      for (const mt of mats) {
        if (mt.isMeshStandardMaterial && (typeof fresnel.has !== 'function' || !fresnel.has(mt))) fresnel.patch(mt);
      }
    }
  } catch (e) { /* noop */ }

  // 2) 피격 발광(hit flash) 재질 목록 합류 — v47 applyFlash 가 순회하는 matsObj.list(model.matsList)
  try {
    const list = model.matsList;
    if (Array.isArray(list)) {
      for (const pm of prevMats) {
        if (mats.indexOf(pm) < 0) { const i = list.indexOf(pm); if (i >= 0) list.splice(i, 1); }
      }
      for (const mt of mats) { if (list.indexOf(mt) < 0) list.push(mt); }
    }
  } catch (e) { /* noop */ }

  // 3) dispose 훅 — v86 핸들 먼저 정리 후 기존 v47 dispose 실행
  try {
    const baseDispose = model.dispose;
    model.dispose = () => {
      try {
        const list = model.matsList;
        if (Array.isArray(list)) {
          for (const mt of v86MatsOf(h)) { const i = list.indexOf(mt); if (i >= 0) list.splice(i, 1); }
        }
      } catch (e) { /* noop */ }
      try { if (model.detailV86 && typeof model.detailV86.dispose === 'function') model.detailV86.dispose(); } catch (e) { /* noop */ }
      if (typeof baseDispose === 'function') baseDispose();
    };
  } catch (e) { /* noop */ }

  return h;
}

export default Object.freeze({ V86_WIRING_ID, V86_WIRING_VERSION, wireMonsterAllyDetailV86 });
