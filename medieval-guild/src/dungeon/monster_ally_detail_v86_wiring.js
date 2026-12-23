// monster_ally_detail_v86_wiring.js — ?v=86 본편 배선 어댑터(몬스터·동료 3D 디테일 v86) + 프레넬 뱅크 수명주기 정리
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
// · 수명주기(DOT REVIEW #7975851667 보완 — 강참조 Map 누수 차단):
//   - V48 createFresnelRimBank 는 Material 을 강참조 Map(patched)에 들고, material.dispose() 가
//     unpatch 를 자동 호출하지 않는다 → 소유 대비 재질(trim/shade)의 `dispose` 이벤트 1회 훅으로
//     (a) 그 재질을 fresnel.unpatch (b) model.matsList 에서 제거 — 둘 다 각각 try/catch 로 예외에서도 수행.
//     → handle.dispose() 직접 호출 · model.dispose() 어느 경로든 exactly-once 로 정리되어
//       층 이동·동료 재소환 100회 후에도 bank.patchedCount() 가 baseline 으로 돌아온다.
//   - 직접 handle.dispose() 뒤 재부착(rewire): 소유 레코드를 WeakMap(_wireState)으로 추적하므로
//     model.detailV86 이 지워져도 이전 trim/shade 를 찾아 matsList 에서 제거 · unpatch 한다(중복 0 · disposed 재질 피격 갱신 0).
//   - model.dispose() 래퍼: v86 핸들(지오메트리 dispose · 대비 재질 dispose · boneInverses 원복 · DetailV86_* detach)을
//     먼저 정리한 뒤 기존 v47 dispose 실행.
//   - bindActorFresnelCleanup(model, fresnel): 모든 액터(v47 일반 재질 포함)용 — dispose 시 model.matsList
//     (= 그 모델이 소유한 matsObj.list)의 재질만 fresnel.unpatch 한다. 그룹에 공유 재질이 섞여 있어도
//     소유 목록 밖이므로 premature unpatch 0(다른 모델의 공유 재질은 유지).
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { attachMonsterAllyDetailV86, V86_CONTRAST_MAT_KEYS } from './monster_ally_detail_v86.js';

export const V86_WIRING_ID = 'monster_ally_detail_v86_wiring';
export const V86_WIRING_VERSION = '86.1.0';

// model 별 현재 배선 레코드 { model, handle, mats, fresnel, cleaned, hooks }
const _wireState = new WeakMap();
// model.dispose 래퍼 설치 여부(v86 배선 래퍼)
const _disposeWrapped = new WeakSet();
// bindActorFresnelCleanup 설치 여부
const _fresnelCleanupBound = new WeakSet();

function v86MatsOf(handle) {
  if (!handle || !handle.ok || !handle.materials) return [];
  const out = [];
  for (const k of V86_CONTRAST_MAT_KEYS) { const mt = handle.materials[k]; if (mt) out.push(mt); }
  return out;
}

function matDisposeHook(mt, fn) {
  if (!mt || typeof mt.addEventListener !== 'function') return null;
  const onDispose = () => { try { fn(); } catch (e) { /* noop */ } };
  try { mt.addEventListener('dispose', onDispose); } catch (e) { return null; }
  return () => { try { mt.removeEventListener('dispose', onDispose); } catch (e) { /* noop */ } };
}

/** 레코드의 대비 재질 정리 — (a) matsList 제거 (b) fresnel.unpatch · 각각 독립 try/catch · exactly-once. */
function cleanupContrast(rec) {
  if (!rec || rec.cleaned) return false;
  rec.cleaned = true;
  const hooks = Array.isArray(rec.hooks) ? rec.hooks : [];
  rec.hooks = [];
  for (const off of hooks) { try { if (typeof off === 'function') off(); } catch (e) { /* noop */ } }
  const mats = Array.isArray(rec.mats) ? rec.mats : [];
  const model = rec.model;
  const fresnel = rec.fresnel;
  for (const mt of mats) {
    try {
      const list = model && model.matsList;
      if (Array.isArray(list)) { const i = list.indexOf(mt); if (i >= 0) list.splice(i, 1); }
    } catch (e) { /* noop */ }
    try {
      if (fresnel && typeof fresnel.unpatch === 'function' && typeof fresnel.has === 'function' && fresnel.has(mt)) fresnel.unpatch(mt);
    } catch (e) { /* noop */ }
  }
  return true;
}

/**
 * bindActorFresnelCleanup(model, fresnel) — 모든 액터의 dispose 시 그 모델이 소유한
 * 피격 발광 목록(model.matsList = matsObj.list, createMats 가 액터별로 새로 만든 재질들)만
 * fresnel.unpatch 한다. 그룹에 섞인 공유 재질은 이 목록에 없으므로 premature unpatch 0.
 * @returns {boolean} 새로 설치했으면 true
 */
export function bindActorFresnelCleanup(model, fresnel) {
  if (!model || typeof model !== 'object' || !fresnel || typeof fresnel.unpatch !== 'function') return false;
  if (_fresnelCleanupBound.has(model)) return false;
  const baseDispose = model.dispose;
  try {
    model.dispose = () => {
      try {
        const list = model.matsList;
        if (Array.isArray(list) && typeof fresnel.has === 'function') {
          for (const mt of list.slice()) {
            try { if (mt && fresnel.has(mt)) fresnel.unpatch(mt); } catch (e) { /* noop */ }
          }
        }
      } catch (e) { /* noop */ }
      if (typeof baseDispose === 'function') baseDispose();
    };
    _fresnelCleanupBound.add(model);
    return true;
  } catch (e) { return false; }
}

/**
 * wireMonsterAllyDetailV86(THREE, model, { lod, fresnel }) — 본편 배선 1회 호출.
 *  · lod: 'desktop' | 'mobile' (본편 DEVICE_TIER/MOBILE_TIER 기준)
 *  · fresnel: createFresnelRimBank 핸들(패치 + dispose 시 unpatch) — 없으면 생략
 *  · 반환: attach 핸들(실패 시 ok:false 핸들 또는 null). 실패해도 model 은 기존 v47 외형 그대로 유지한다.
 */
export function wireMonsterAllyDetailV86(THREE, model, opts = {}) {
  if (!THREE || (typeof THREE !== 'object' && typeof THREE !== 'function')) return null;
  if (!model || model.isActor3D !== true) return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const lod = o.lod === 'mobile' ? 'mobile' : 'desktop';
  const fresnel = (o.fresnel && typeof o.fresnel === 'object') ? o.fresnel : null;

  // 이전 배선 레코드 · 이전 대비 재질(직접 handle.dispose() 로 model.detailV86 이 지워졌어도 WeakMap 으로 추적)
  const prevRec = _wireState.get(model) || null;
  const prevHandle = model.detailV86 || null;
  let prevMats = prevRec ? (prevRec.mats || []) : v86MatsOf(prevHandle);

  let h = null;
  try {
    h = attachMonsterAllyDetailV86(THREE, model, { lod });
  } catch (e) { h = null; }
  if (!h || !h.ok) return h || null;

  const mats = V86_CONTRAST_MAT_KEYS.map((k) => h.materials && h.materials[k]).filter(Boolean);

  // 1) V48 프레넬 피격 림 뱅크(선택) — 기존 액터 재질과 같은 공유 uniform 패치
  try {
    if (fresnel && typeof fresnel.patch === 'function') {
      for (const mt of mats) {
        if (mt.isMeshStandardMaterial && (typeof fresnel.has !== 'function' || !fresnel.has(mt))) fresnel.patch(mt);
      }
    }
  } catch (e) { /* noop */ }

  // 2) 새 레코드 — 소유 대비 재질 dispose 이벤트 1회 훅(어느 경로로 dispose 되어도 matsList 제거 + bank.unpatch)
  const rec = { model, handle: h, mats, fresnel, cleaned: false, hooks: [] };
  try {
    for (const mt of mats) {
      const off = matDisposeHook(mt, () => { cleanupContrast(rec); });
      if (typeof off === 'function') rec.hooks.push(off);
    }
  } catch (e) { /* noop */ }

  // 3) 이전 배선 대비 재질 정리(attach 가 내부에서 prevHandle.dispose() 를 호출해 이미 dispose 이벤트로 정리됐을 수 있음 — 멱등)
  try { if (prevRec) cleanupContrast(prevRec); } catch (e) { /* noop */ }
  for (const pm of prevMats) {
    try {
      const list = model.matsList;
      if (Array.isArray(list) && mats.indexOf(pm) < 0) { const i = list.indexOf(pm); if (i >= 0) list.splice(i, 1); }
    } catch (e) { /* noop */ }
    try {
      if (fresnel && typeof fresnel.unpatch === 'function' && typeof fresnel.has === 'function' && fresnel.has(pm)) fresnel.unpatch(pm);
    } catch (e) { /* noop */ }
  }

  // 4) 피격 발광(hit flash) 재질 목록 합류 — v47 applyFlash 가 순회하는 matsObj.list(model.matsList)
  try {
    const list = model.matsList;
    if (Array.isArray(list)) {
      for (const mt of mats) { if (list.indexOf(mt) < 0) list.push(mt); }
    }
  } catch (e) { /* noop */ }

  _wireState.set(model, rec);

  // 5) dispose 래퍼(모델당 1회 설치 — 재부착 시 중첩 래퍼 없음)
  try {
    if (!_disposeWrapped.has(model)) {
      const baseDispose = model.dispose;
      model.dispose = () => {
        try {
          const cur = _wireState.get(model);
          if (cur) cleanupContrast(cur);
        } catch (e) { /* noop */ }
        try { if (model.detailV86 && typeof model.detailV86.dispose === 'function') model.detailV86.dispose(); } catch (e) { /* noop */ }
        if (typeof baseDispose === 'function') baseDispose();
      };
      _disposeWrapped.add(model);
    }
  } catch (e) { /* noop */ }

  return h;
}

export default Object.freeze({ V86_WIRING_ID, V86_WIRING_VERSION, wireMonsterAllyDetailV86, bindActorFresnelCleanup });
