// darkchoco_surface_shadow_lod_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.10 (차기 12탄)
//   「목재·기와·패브릭 마이크로 디테일 · 소프트 섀도우 반음영 페넘브라 · 거리 페이드 디더 LOD」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~11탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · Math.random 없음 · DOM 없음 · 결정론.
//  · ①·②·③ 모두 onBeforeCompile 인플레이스 패치/래핑 — 추가 드로우콜 0 · 라이트 추가 0 · 지오메트리 추가 0 · RenderTarget 0.
//
//  ■ ① WoodRoofFabricMicroV49 — createSurfaceMicroDetail(THREE, opts) — 목재·기와·패브릭 절차적 마이크로 디테일
//    · 중세 마을 지붕 기와/슬레이트 · 대들보 목재 · 천막/깃발 직물(패브릭)의 표면에
//      «절차적 고해상도 노멀 · 거칠기 · 색상 변조» 를 MeshStandardMaterial / MeshPhysicalMaterial 의
//      onBeforeCompile 인플레이스 패치 1드로우콜로 입힌다(텍스처 메모리 추가 0MB · 지오메트리 0 · 라이트 0).
//    · 정점은 로컬 위치(v49Slp) · 로컬 노멀(v49Sn) · 월드 위치(v49Swp · INSTANCING 반영)를 넘긴다.
//      UV·텍스처에 의존하지 않고 로컬 공간 절차 패턴으로 그려 박스/원통 어디서나 끊김 없이 균일한 스케일을 유지한다.
//    · 3 프리셋:
//        - wood      : 대들보 목재 결 — 메시 최장 로컬 축(attach 가 boundingBox 로 추론, onBeforeRender 로 축 주입)을 따라
//                      흐르는 나이테(ring) + 섬유(fiber) + 옹이(knot) FBM. 목재 축이 다른 메시는 재질을 클론 분리.
//        - roof_tile : 지붕 기와/슬레이트 겹침 — 로컬 노멀 지배축 투영 2D 좌표에서 줄마다 반 칸 엇갈린(stagger) 기와 행,
//                      배럴 단면 곡률(barrel curve) + 겹침 입술(lip) 단차, slate 옵션(0..1)으로 평평한 슬레이트 베벨 블렌드.
//        - fabric    : 천막/깃발 직물 — 경사/위사(over-under) 직조감 + 부드러운 주름(fold) + 시선 각도 프레넬 «은은한 림라이트»
//                      (breathAmount 로 숨 쉬는 유광 — update/seek 결정론).
//    · 프래그먼트 `#include <color_fragment>` 뒤: 패턴 높이 h · 색 마스크 계산 → diffuseColor.rgb 에 darkTint~lightTint 색 변조.
//      `#include <roughnessmap_fragment>` 뒤: 요철 골에서 거칠게/마루에서 매끄럽게 roughnessFactor 변조.
//      `#include <normal_fragment_begin>` 뒤: 화면 공간 높이 미분(dFdx/dFdy vViewPosition · h) 기반 노멀 섭동(탄젠트 불필요) → normal/geometryNormal 갱신.
//      `#include <output_fragment>` 뒤: fabric 프리셋의 프레넬 림라이트를 gl_FragColor.rgb 에 가산(톤매핑 전 선형).
//    · 거리 감쇠(detailFadeStart~detailFadeEnd): 원거리에서 미세 디테일 강도를 부드럽게 줄여 모바일 shimmer 를 막는다(디테일 LOD).
//    · 프리셋 wood / roof_tile / fabric · 옵션(fail-closed): preset · scale · tileWidth · tileHeight · slate · normalStrength ·
//      colorStrength · roughnessStrength · rimStrength · rimPower · breathAmount · breathSpeed · ditherStrength ·
//      detailFadeStart · detailFadeEnd · grainAxis · darkTint · lightTint · name.
//    · 런타임: attach(mesh|material|group|scene) · detach(target) · createMaterial(params) · setPreset · setNormalStrength ·
//      setColorStrength · setRoughnessStrength · setScale · setTileWidth · setTileHeight · setSlate · setRimStrength · setRimPower ·
//      setBreathAmount · setBreathSpeed · setDitherStrength · setDetailFadeStart · setDetailFadeEnd · setGrainAxis ·
//      setDarkTint · setLightTint · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeSurfaceOptions · surfacePatternCPU · surfaceDetailCPU · surfaceBumpCPU · surfaceRimCPU ·
//      injectSurfaceVertex · injectSurfaceFragment.
//
//  ■ ② SoftShadowPenumbraV49 — createSoftShadowPenumbra(THREE, opts) — 4-탭 회전 포아송 디스크 소프트 페넘브라
//    · WebGL2 섀도우맵의 거친 계단 그림자를 «4-탭 회전 포아송 디스크 반음영(Soft Penumbra) + 거리 기반 페이드» 로 부드럽게 감싼다.
//      건물/등불의 긴 그림자(뉴 트리스트람 스타일)가 톱니 없이 고급스럽게 떨어지고, 먼 거리에서는 부드럽게 옅어진다.
//      드로우콜 0 · 라이트 추가 0 · 섀도우맵 추가 0 · 텍스처 0 — 이미 있는 라이트의 섀도우맵을 그대로 샘플링한다.
//    · 구현: 머티리얼 프래그먼트의 `#include <shadowmap_pars_fragment>` 를 «원본 청크 + 래퍼» 로 치환한다.
//        - 원본 r147 `getShadow`/`getPointShadow` 는 `v49OrigGetShadow`/`v49OrigGetPointShadow` 로 이름을 바꿔 보존하고,
//          새 `getShadow`/`getPointShadow` 가 비활성·VSM 일 때 원본으로 폴백한다(그 외 SHADOWMAP_TYPE_PCF / PCF_SOFT / BASIC 모두 대체).
//        - 프러스텀 검사 후 픽셀마다 IGN 해시 회전각으로 4-탭 포아송 디스크(-0.613,0.245)·(0.323,-0.793)·(0.789,0.412)·(-0.291,-0.640)을
//          회전·반경 확장해 texture2DCompare 4회 평균 → softnessContrast smoothstep 으로 반음영 대비 정돈.
//        - 페넘브라 반경 = shadowRadius · penumbraScale + 카메라 거리(v49ShadowDist) · penumbraDistance → 가까운 그림자는 또렷, 먼 그림자는 넓게.
//        - 거리 기반 페이드: fadeStart~fadeEnd 사이에서 그림자 강도를 smoothstep 으로 옅게 만든다(원거리 노이즈·발열 억제).
//        - 포인트 라이트(등불) 섀도우도 접선 기저로 회전한 4-탭 포아송 디스크로 같은 처리(큐브 섀도우맵 cubeToUV).
//    · 정점: `v49ShadowDist = length( mvPosition.xyz )` (뷰 공간 카메라 거리) varying 을 프래그먼트 래퍼가 사용.
//    · 프리셋 tristram(기본 · 긴 건물/등불 그림자) · candle(촛불·등불 실내 근거리, 좁고 또렷) · moonlit(달빛, 넓고 부드러움).
//    · 옵션(fail-closed): preset · penumbraScale · penumbraDistance · fadeStart · fadeEnd · strength · rotationStrength ·
//      softnessContrast · tapSpread · rotationSeed · lightRadius · mapSize · bias · normalBias · name.
//    · 라이트 설정(선택): attachLight(light, { radius, mapSize, bias, normalBias, castShadow }) — 기존 라이트의 shadow 설정만 바꾸고
//      detachLight/dispose 시 원래 값으로 되돌린다(라이트를 새로 만들지 않는다 · getStats().lightsAdded === 0).
//    · 런타임: attach(material|mesh|group|scene) · detach(target) · createMaterial(params) · attachLight · detachLight ·
//      setPreset · setPenumbraScale · setPenumbraDistance · setFadeStart · setFadeEnd · setStrength · setRotationStrength ·
//      setSoftnessContrast · setTapSpread · setRotationSeed · setEnabled · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeShadowOptions · softShadowHashCPU · poissonDiskCPU · shadowFadeCPU · shadowPenumbraCPU ·
//      wrapShadowChunk · injectShadowVertex · injectShadowFragment.
//
//  ■ ③ DistanceFadeLODV49 — createDistanceFadeLOD(THREE, opts) — 거리 페이드 알파-해시 디더 LOD 관리기
//    · 카메라 거리 기반으로 원경 소품·풀·파티클을 «부드러운 디더 알파 페이드(Alpha-Hash/Dither)» 로 자연스럽게 녹여
//      팝인(갑자기 툭 튀어나옴) 없이 모바일 프레임과 발열을 절약한다. 드로우콜 0 · 라이트 0 · 텍스처 0 · RenderTarget 0.
//    · 머티리얼 onBeforeCompile 패치(MeshStandard/Physical/Basic/Lambert/Phong/PointsMaterial):
//        - 정점 `#include <project_vertex>` 뒤: 로컬→(INSTANCING)→월드 위치를 구해 cameraPosition 까지의 거리로
//          `v49LodFade = 1 − smoothstep(fadeStart, fadeEnd, dist)` (1=가까움, 0=원거리) varying 전달.
//        - 프래그먼트 `#include <clipping_planes_fragment>` 뒤: IGN 해시(gl_FragCoord · ditherScale)로 픽셀 임계값을 만들어
//          `v49LodFade < hash · ditherStrength` 이면 discard → 페이드 밴드에서 픽셀이 점점 드문드문 빠지며 투명하게 녹는다.
//    · LOD 관리기(CPU · update(camera) · 제로 할당): register(object|array, { cullDistance, cullMargin, levels }) —
//        - 기본: 카메라→객체 월드 위치 거리가 cullDistance 를 넘으면 object.visible=false 로 컬(그리기 자체 생략).
//        - levels: [{ object, maxDistance }] 오름차순 레벨을 등록하면 거리에 따라 고/저 상세 객체를 전환(마지막 너머는 모두 숨김).
//    · 프리셋 balanced(기본 균형) · mobile(짧은 밴드 · 저발열) · foliage(풀·잎사귀 · 촘촘한 디더).
//    · 옵션(fail-closed): preset · fadeStart · fadeEnd · cullMargin · ditherStrength · ditherScale · name.
//    · 런타임: register · unregister · clear · update(camera) · createMaterial · setPreset · setFadeStart · setFadeEnd ·
//      setCullMargin · setDitherStrength · setDitherScale · setEnabled · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeLodOptions · lodFadeCPU · lodHashCPU · lodDiscardCPU · lodChooseLevelCPU · lodEvaluateCPU ·
//      injectLodVertex · injectLodFragment.
//
//  · 생성 옵션·구조 입력은 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프.
//  · 검증: qa/test_darkchoco_v49_part12.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part12_preview.html + qa/smoke_darkchoco_v49_part12.py (Playwright WebGL2 1920×1080 실렌더 시트)
//          → /workspace/downloads/darkchoco-v49-part12.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_surface_shadow_lod_v49';
export const MODULE_VERSION = '49.10.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** a→b 구간 smoothstep(x). a === b 이면 계단. */
function sstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}
/** vector helpers (CPU 미러용, 배열 [x,y,z]) */
function vnorm(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
}
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vlen(a) { return Math.hypot(a[0], a[1], a[2]); }

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 생성자/상수가 필요합니다');
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntRange(v, range, name, label) {
  if (!isFiniteNum(v) || !isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readBool(v, name, label) {
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return v;
}
function readVec3(v, name, label, allowZero) {
  let arr = null;
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) arr = [v[0], v[1], v[2]];
  else if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) arr = [v.x, v.y, v.z];
  if (!arr) throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개 배열([x,y,z]) 이어야 합니다');
  const len = Math.hypot(arr[0], arr[1], arr[2]);
  if (!allowZero && !(len > 1e-8)) throw new RangeError(label + ': ' + name + ' 는 0 벡터일 수 없습니다');
  const inv = len > 1e-8 ? 1 / len : 0;
  return [arr[0] * inv, arr[1] * inv, arr[2] * inv];
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
const MATERIAL_PARAM_KEYS = Object.freeze([
  'color', 'roughness', 'metalness', 'map', 'normalMap', 'normalScale', 'emissive', 'emissiveIntensity',
  'opacity', 'transparent', 'side', 'flatShading', 'vertexColors', 'envMapIntensity', 'aoMap', 'aoMapIntensity',
  'alphaTest', 'wireframe', 'name', 'userData', 'depthWrite', 'depthTest', 'toneMapped', 'fog', 'roughnessMap', 'metalnessMap',
  'size', 'sizeAttenuation',
]);
function assertMaterialParams(params, label) {
  if (params === undefined || params === null) return {};
  if (!isPlainObject(params)) throw new TypeError(label + ': createMaterial params 는 객체여야 합니다');
  for (const k of Object.keys(params)) {
    if (MATERIAL_PARAM_KEYS.indexOf(k) < 0) throw new TypeError(label + ': createMaterial 알 수 없는 파라미터 ' + k);
  }
  return params;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 onBeforeCompile 패치 키트 — 머티리얼 인플레이스 패치
   ════════════════════════════════════════════════════════════════════════ */
function collectTargetMaterials(target, out) {
  if (!target) return;
  if (Array.isArray(target)) { for (const t of target) collectTargetMaterials(t, out); return; }
  if (target.isMaterial) { out.push(target); return; }
  if (target.isObject3D && typeof target.traverse === 'function') {
    target.traverse((node) => {
      if (!node || !node.material) return;
      if (Array.isArray(node.material)) { for (const m of node.material) out.push(m); } else out.push(node.material);
    });
  }
}
function isSupportedStandardMaterial(mat) {
  return !!mat && !Array.isArray(mat) && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true) && typeof mat.onBeforeCompile === 'function';
}
function isSupportedShadowMaterial(mat) {
  return !!mat && !Array.isArray(mat)
    && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true
      || mat.isMeshLambertMaterial === true || mat.isMeshPhongMaterial === true || mat.isMeshToonMaterial === true)
    && typeof mat.onBeforeCompile === 'function';
}
function isSupportedLodMaterial(mat) {
  return !!mat && !Array.isArray(mat)
    && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true || mat.isMeshBasicMaterial === true
      || mat.isMeshLambertMaterial === true || mat.isMeshPhongMaterial === true || mat.isPointsMaterial === true)
    && typeof mat.onBeforeCompile === 'function';
}
function createPatchKit(cfg) {
  const records = new Map(); // material → { onBeforeCompile, customProgramCacheKey }
  const isSupported = typeof cfg.isSupported === 'function' ? cfg.isSupported : isSupportedStandardMaterial;
  let patchSeq = 0;
  let compileCount = 0;
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupported(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    records.set(mat, { onBeforeCompile: prevOB, customProgramCacheKey: prevKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49KitOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader[cfg.shaderFlag] === patchId) return;
      shader[cfg.shaderFlag] = patchId;
      shader.vertexShader = cfg.injectVertex(shader.vertexShader);
      shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49KitCacheKey() {
      const base = typeof prevKey === 'function' ? String(prevKey.call(this) || '') : '';
      return base + '|' + cfg.patchKey;
    };
    mat.needsUpdate = true;
    return true;
  }
  function unpatchMaterial(mat) {
    const rec = records.get(mat);
    if (!rec) return false;
    mat.onBeforeCompile = rec.onBeforeCompile;
    mat.customProgramCacheKey = rec.customProgramCacheKey;
    records.delete(mat);
    mat.needsUpdate = true;
    return true;
  }
  function attach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let added = 0;
    for (const m of mats) if (patchMaterial(m)) added += 1;
    return added;
  }
  function detach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let removed = 0;
    for (const m of mats) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  function removeAll() {
    let removed = 0;
    for (const m of Array.from(records.keys())) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  return {
    attach, detach, patchMaterial, unpatchMaterial, removeAll, records,
    get attachedCount() { return records.size; },
    get compiledCount() { return compileCount; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① WoodRoofFabricMicroV49 — 목재·기와·패브릭 절차적 마이크로 디테일
   ════════════════════════════════════════════════════════════════════════ */
const SURFACE_MODES = Object.freeze({ wood: 0, roof_tile: 1, fabric: 2 });
const RAW_SURFACE_PRESETS = {
  wood: {
    scale: 14, tileWidth: 0.36, tileHeight: 0.48, slate: 0, normalStrength: 0.035, colorStrength: 0.85,
    roughnessStrength: 0.55, rimStrength: 0, rimPower: 2.5, breathAmount: 0, breathSpeed: 1.0, ditherStrength: 0.012,
    detailFadeStart: 26, detailFadeEnd: 46, grainAxis: [0, 1, 0], darkTint: '#a5896a', lightTint: '#f2e2c8',
  },
  roof_tile: {
    scale: 1.0, tileWidth: 0.42, tileHeight: 0.40, slate: 0, normalStrength: 0.0045, colorStrength: 0.95,
    roughnessStrength: 0.6, rimStrength: 0, rimPower: 2.4, breathAmount: 0, breathSpeed: 1.0, ditherStrength: 0.012,
    detailFadeStart: 30, detailFadeEnd: 52, grainAxis: [0, 1, 0], darkTint: '#8f6f5c', lightTint: '#f3d9be',
  },
  fabric: {
    scale: 46, tileWidth: 0.34, tileHeight: 0.42, slate: 0, normalStrength: 0.010, colorStrength: 0.25,
    roughnessStrength: 0.3, rimStrength: 0.6, rimPower: 2.8, breathAmount: 0.22, breathSpeed: 1.5, ditherStrength: 0.012,
    detailFadeStart: 22, detailFadeEnd: 40, grainAxis: [0, 1, 0], darkTint: '#bfb3a0', lightTint: '#eef0f5',
  },
};
/** 프리셋 — wood(대들보 목재 결) · roof_tile(지붕 기와/슬레이트 겹침) · fabric(천막/깃발 직조 + 림라이트). */
export const SURFACE_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_SURFACE_PRESETS).map(([k, v]) => [
  k, Object.freeze(Object.assign({}, v, { grainAxis: Object.freeze(vnorm(v.grainAxis)) })),
])));
export const SURFACE_DEFAULTS = Object.freeze(Object.assign({ preset: 'wood', name: 'v49_surface_micro_detail' }, SURFACE_PRESETS.wood));
export const SURFACE_RANGES = Object.freeze({
  scale: Object.freeze([0.25, 80]), tileWidth: Object.freeze([0.05, 2]), tileHeight: Object.freeze([0.05, 2]), slate: Object.freeze([0, 1]),
  normalStrength: Object.freeze([0, 0.15]), colorStrength: Object.freeze([0, 1]), roughnessStrength: Object.freeze([0, 1.5]),
  rimStrength: Object.freeze([0, 1.5]), rimPower: Object.freeze([0.5, 8]), breathAmount: Object.freeze([0, 0.5]),
  breathSpeed: Object.freeze([0, 6]), ditherStrength: Object.freeze([0, 0.05]),
  detailFadeStart: Object.freeze([1, 200]), detailFadeEnd: Object.freeze([2, 400]),
});
const SURFACE_OPTION_KEYS = Object.freeze([
  'preset', 'scale', 'tileWidth', 'tileHeight', 'slate', 'normalStrength', 'colorStrength', 'roughnessStrength',
  'rimStrength', 'rimPower', 'breathAmount', 'breathSpeed', 'ditherStrength', 'detailFadeStart', 'detailFadeEnd',
  'grainAxis', 'darkTint', 'lightTint', 'name',
]);
export const SURFACE_UNIFORM_NAMES = Object.freeze([
  'uSurfDark', 'uSurfLight', 'uSurfAxis', 'uSurfParams', 'uSurfParams2', 'uSurfParams3', 'uSurfFade', 'uSurfTime',
]);

export const SURFACE_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'varying vec3 v49Slp;',
    'varying vec3 v49Sn;',
    'varying vec3 v49Swp;',
  ].join('\n'),
  vertexMain: [
    'v49Slp = position;',
    'v49Sn = normal;',
    '#ifdef USE_INSTANCING',
    '  v49Swp = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;',
    '#else',
    '  v49Swp = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
    '#endif',
  ].join('\n'),
  fragmentPars: [
    'uniform vec3 uSurfDark;',
    'uniform vec3 uSurfLight;',
    'uniform vec3 uSurfAxis;',
    'uniform vec4 uSurfParams;',   // (normalStrength, colorStrength, roughnessStrength, patternScale)
    'uniform vec4 uSurfParams2;',  // (tileWidth, tileHeight, slate, rimStrength)
    'uniform vec4 uSurfParams3;',  // (rimPower, ditherStrength, mode(0 wood/1 roof/2 fabric), enabled)
    'uniform vec4 uSurfFade;',     // (detailFadeStart, detailFadeEnd, breathAmount, breathSpeed)
    'uniform float uSurfTime;',
    'varying vec3 v49Slp;',
    'varying vec3 v49Sn;',
    'varying vec3 v49Swp;',
    'float v49Sfract( float x ) { return x - floor( x ); }',
    'float v49Shash( vec2 p ) { return v49Sfract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }',
    'float v49Snoise( vec2 p ) {',
    '  vec2 i = floor( p );',
    '  vec2 f = p - i;',
    '  vec2 u = f * f * ( 3.0 - 2.0 * f );',
    '  float a = v49Shash( i );',
    '  float b = v49Shash( i + vec2( 1.0, 0.0 ) );',
    '  float c = v49Shash( i + vec2( 0.0, 1.0 ) );',
    '  float d = v49Shash( i + vec2( 1.0, 1.0 ) );',
    '  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );',
    '}',
    'float v49Sfbm( vec2 p ) {',
    '  return 0.6 * v49Snoise( p ) + 0.3 * v49Snoise( p * 2.03 + vec2( 17.1, 5.3 ) ) + 0.1 * v49Snoise( p * 4.01 + vec2( 41.7, 9.7 ) );',
    '}',
    'vec2 v49Sproj( vec3 lp, vec3 ln ) {',
    '  vec3 an = abs( ln );',
    '  if ( an.x >= an.y && an.x >= an.z ) return lp.yz;',
    '  if ( an.y >= an.z ) return lp.xz;',
    '  return lp.xy;',
    '}',
    'float v49Swood( vec3 lp, out float maskOut ) {',
    '  float sc = uSurfParams.w;',
    '  float along = dot( lp, uSurfAxis );',
    '  vec3 perp = lp - uSurfAxis * along;',
    '  float radius = length( perp );',
    '  float wav = v49Sfbm( vec2( along * 1.7, radius * 2.3 ) + vec2( 3.1, 1.7 ) );',
    '  float rings = v49Sfract( radius * sc + wav * 0.85 + along * 0.15 );',
    '  float ringProfile = 0.5 + 0.5 * sin( rings * 6.2831853 );',
    '  float fibers = v49Snoise( vec2( along * 6.0, ( perp.x + perp.y ) * sc * 1.8 ) );',
    '  float knotN = v49Snoise( vec2( along * 1.1 + 5.3, radius * 1.9 + 2.2 ) );',
    '  float knot = smoothstep( 0.80, 0.97, knotN );',
    '  float h = ( 0.35 + 0.40 * ringProfile + 0.25 * fibers ) * ( 1.0 - 0.35 * knot );',
    '  h = clamp( h, 0.0, 1.0 );',
    '  maskOut = clamp( 0.15 + 0.55 * ringProfile + 0.30 * fibers - 0.30 * knot, 0.0, 1.0 );',
    '  return h;',
    '}',
    'float v49Sroof( vec2 p, out float maskOut ) {',
    '  float tw = max( uSurfParams2.x, 0.02 );',
    '  float th = max( uSurfParams2.y, 0.02 );',
    '  float sc = max( uSurfParams.w, 0.05 );',
    '  vec2 q = p * sc;',
    '  float rowF = q.y / th;',
    '  float row = floor( rowF );',
    '  float cy = rowF - row;',
    '  float rowT = smoothstep( 0.0, 0.14, cy ) * ( 1.0 - smoothstep( 0.86, 1.0, cy ) );',
    '  float u = q.x / tw + mod( row, 2.0 ) * 0.5 * rowT;',
    '  float col = floor( u );',
    '  float cx = u - col;',
    '  float curved = 0.5 - 0.5 * cos( cx * 6.2831853 );',
    '  float rowArc = 0.5 - 0.5 * cos( cy * 6.2831853 );',
    '  float e = min( min( cx, 1.0 - cx ), min( cy, 1.0 - cy ) * 1.4 );',
    '  float bevel = smoothstep( 0.0, 0.16, e );',
    '  float clay = 0.65 * curved + 0.35 * rowArc;',
    '  float slateP = 0.35 + 0.65 * bevel;',
    '  float prof = mix( clay, slateP, clamp( uSurfParams2.z, 0.0, 1.0 ) );',
    '  float tileRnd = v49Shash( vec2( col + 7.0, row + 3.0 ) );',
    '  float h = clamp( prof, 0.0, 1.0 );',
    '  maskOut = clamp( ( 0.30 + 0.40 * tileRnd + 0.45 * prof ) * ( 0.55 + 0.45 * rowArc ), 0.0, 1.0 );',
    '  return h;',
    '}',
    'float v49Sfabric( vec2 p, out float maskOut ) {',
    '  float sc = uSurfParams.w;',
    '  vec2 q = p * sc;',
    '  vec2 cell = floor( q );',
    '  vec2 f = q - cell - 0.5;',
    '  float over = mod( cell.x + cell.y, 2.0 );',
    '  float warp = 0.5 + 0.5 * cos( f.x * 6.2831853 );',
    '  float weft = 0.5 + 0.5 * cos( f.y * 6.2831853 );',
    '  float thread = mix( warp, weft, over );',
    '  float weave = mix( 0.5, thread, 0.85 );',
    '  float folds = 0.5 + 0.5 * sin( p.x * sc * 0.16 + p.y * sc * 0.05 + v49Snoise( p * 1.8 + vec2( 4.4, 2.1 ) ) * 2.4 );',
    '  float h = clamp( weave * 0.62 + folds * 0.38, 0.0, 1.0 );',
    '  maskOut = clamp( 0.45 + 0.25 * thread + 0.30 * folds, 0.0, 1.0 );',
    '  return h;',
    '}',
  ].join('\n'),
  fragmentColorInject: [
    'vec3 v49Sln = length( v49Sn ) > 1e-6 ? normalize( v49Sn ) : vec3( 0.0, 0.0, 1.0 );',
    'vec2 v49Sp2 = v49Sproj( v49Slp, v49Sln );',
    'float v49Smask = 0.0;',
    'float v49Sh = 0.0;',
    'if ( uSurfParams3.z < 0.5 ) {',
    '  v49Sh = v49Swood( v49Slp, v49Smask );',
    '} else if ( uSurfParams3.z < 1.5 ) {',
    '  v49Sh = v49Sroof( v49Sp2, v49Smask );',
    '} else {',
    '  v49Sh = v49Sfabric( v49Sp2, v49Smask );',
    '}',
    'float v49Sfade = 1.0 - smoothstep( uSurfFade.x, uSurfFade.y, length( vViewPosition ) );',
    'float v49Sact = uSurfParams3.w > 0.5 ? 1.0 : 0.0;',
    'float v49Sdith = ( v49Shash( gl_FragCoord.xy ) - 0.5 ) * uSurfParams3.y * 2.0;',
    'vec3 v49Stint = mix( uSurfDark, uSurfLight, clamp( v49Smask + v49Sdith, 0.0, 1.0 ) );',
    'diffuseColor.rgb *= mix( vec3( 1.0 ), v49Stint, clamp( uSurfParams.y * v49Sfade * v49Sact, 0.0, 1.0 ) );',
  ].join('\n'),
  fragmentRoughInject: [
    'roughnessFactor = clamp( roughnessFactor + uSurfParams.z * v49Sfade * v49Sact * ( 0.5 - v49Sh ) * 0.35, 0.04, 1.0 );',
  ].join('\n'),
  fragmentNormalInject: [
    'if ( v49Sact > 0.5 && uSurfParams.x * v49Sfade > 0.00001 ) {',
    '  float v49Shm = 0.0;',
    '  vec3 v49Sdx = dFdx( vViewPosition );',
    '  vec3 v49Sdy = dFdy( vViewPosition );',
    '  float v49Sdet = dot( v49Sdx, cross( v49Sdy, normal ) );',
    '  float v49Sc = abs( v49Sdet ) / max( length( v49Sdx ) * length( v49Sdy ), 1e-12 );',
    '  float v49Sgate = smoothstep( 0.08, 0.35, v49Sc );',
    '  v49Shm = v49Sh * uSurfParams.x * v49Sfade * v49Sgate;',
    '  float v49Sdhx = dFdx( v49Shm );',
    '  float v49Sdhy = dFdy( v49Shm );',
    '  vec3 v49Sr1 = cross( v49Sdy, normal );',
    '  vec3 v49Sr2 = cross( normal, v49Sdx );',
    '  vec3 v49Sgrad = sign( v49Sdet ) * ( v49Sdhx * v49Sr1 + v49Sdhy * v49Sr2 );',
    '  float v49Sgl = length( v49Sgrad );',
    '  float v49Slim = abs( v49Sdet ) * 0.8;',
    '  if ( v49Sgl > v49Slim && v49Sgl > 1e-9 ) { v49Sgrad *= v49Slim / v49Sgl; }',
    '  normal = normalize( abs( v49Sdet ) * normal - v49Sgrad );',
    '  geometryNormal = normal;',
    '}',
  ].join('\n'),
  fragmentRimInject: [
    'if ( uSurfParams3.w > 0.5 && uSurfParams2.w > 0.0 ) {',
    '  float v49Sndv = clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 );',
    '  float v49Srim = pow( 1.0 - v49Sndv, max( uSurfParams3.x, 0.1 ) );',
    '  float v49Sbreath = 1.0 + uSurfFade.z * sin( uSurfTime * uSurfFade.w + v49Swp.x * 0.7 + v49Swp.z * 0.5 );',
    '  float v49Sw = 0.55 + 0.45 * v49Smask;',
    '  gl_FragColor.rgb += uSurfLight * ( v49Srim * uSurfParams2.w * v49Sw * v49Sbreath * v49Sfade );',
    '}',
  ].join('\n'),
  programKey: 'v49-surface-micro-detail-1',
});
const SURFACE_PATCH_KEY = 'v49_surface_micro_detail_v1';

export function injectSurfaceVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectSurfaceVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49Slp') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectSurfaceVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectSurfaceVertex: #include <project_vertex> 앵커가 없습니다');
  return src
    .replace('#include <common>', '#include <common>\n' + SURFACE_SHADER_SOURCES.vertexPars)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + SURFACE_SHADER_SOURCES.vertexMain);
}
export function injectSurfaceFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectSurfaceFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uSurfParams3') >= 0) return src;
  for (const anchor of ['#include <common>', '#include <color_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_begin>', '#include <output_fragment>']) {
    if (src.indexOf(anchor) < 0) throw new Error('injectSurfaceFragment: ' + anchor + ' 앵커가 없습니다');
  }
  return src
    .replace('#include <common>', '#include <common>\n' + SURFACE_SHADER_SOURCES.fragmentPars)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + SURFACE_SHADER_SOURCES.fragmentColorInject)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + SURFACE_SHADER_SOURCES.fragmentRoughInject)
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + SURFACE_SHADER_SOURCES.fragmentNormalInject)
    .replace('#include <output_fragment>', '#include <output_fragment>\n' + SURFACE_SHADER_SOURCES.fragmentRimInject);
}

/** ① 옵션 정규화 — 알 수 없는 키·타입·범위 밖은 예외(fail-closed). */
export function normalizeSurfaceOptions(opts) {
  const label = 'surface';
  const input = assertOptionKeys(opts, SURFACE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? SURFACE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(SURFACE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = SURFACE_PRESETS[presetName];
  const pick = (key, rangeKeys) => {
    const v = input[key] === undefined ? preset[key] : input[key];
    return rangeKeys ? readNumRange(v, SURFACE_RANGES[key], key, label) : v;
  };
  const o = {
    preset: presetName,
    scale: pick('scale', true), tileWidth: pick('tileWidth', true), tileHeight: pick('tileHeight', true), slate: pick('slate', true),
    normalStrength: pick('normalStrength', true), colorStrength: pick('colorStrength', true), roughnessStrength: pick('roughnessStrength', true),
    rimStrength: pick('rimStrength', true), rimPower: pick('rimPower', true), breathAmount: pick('breathAmount', true),
    breathSpeed: pick('breathSpeed', true), ditherStrength: pick('ditherStrength', true),
    detailFadeStart: pick('detailFadeStart', true), detailFadeEnd: pick('detailFadeEnd', true),
    grainAxis: input.grainAxis === undefined ? preset.grainAxis.slice() : readVec3(input.grainAxis, 'grainAxis', label, false),
    darkTint: input.darkTint === undefined ? preset.darkTint : readHexColor(input.darkTint, 'darkTint', label),
    lightTint: input.lightTint === undefined ? preset.lightTint : readHexColor(input.lightTint, 'lightTint', label),
    name: readName(input.name, SURFACE_DEFAULTS.name, label),
    mode: SURFACE_MODES[presetName],
  };
  if (!(o.detailFadeStart < o.detailFadeEnd)) throw new RangeError(label + ': detailFadeStart 는 detailFadeEnd 보다 작아야 합니다');
  return Object.freeze(o);
}

/* ── ① CPU 미러 (GLSL v49S* 와 동일 수식) ── */
export function surfaceHashCPU(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}
export function surfaceNoiseCPU(x, y) {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx); const uy = fy * fy * (3 - 2 * fy);
  const a = surfaceHashCPU(ix, iy);
  const b = surfaceHashCPU(ix + 1, iy);
  const c = surfaceHashCPU(ix, iy + 1);
  const d = surfaceHashCPU(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function surfaceFbmCPU(x, y) {
  return 0.6 * surfaceNoiseCPU(x, y) + 0.3 * surfaceNoiseCPU(x * 2.03 + 17.1, y * 2.03 + 5.3) + 0.1 * surfaceNoiseCPU(x * 4.01 + 41.7, y * 4.01 + 9.7);
}
export function surfaceProjectCPU(localPos, localNormal) {
  const an = [Math.abs(localNormal[0]), Math.abs(localNormal[1]), Math.abs(localNormal[2])];
  if (an[0] >= an[1] && an[0] >= an[2]) return [localPos[1], localPos[2]];
  if (an[1] >= an[2]) return [localPos[0], localPos[2]];
  return [localPos[0], localPos[1]];
}
/** 절차 패턴 평가 — { mode, height, mask }. opt 는 normalizeSurfaceOptions 결과(또는 동일 필드). */
export function surfacePatternCPU(localPos, localNormal, opt) {
  const mode = isFiniteNum(opt.mode) ? opt.mode : (SURFACE_MODES[opt.preset] !== undefined ? SURFACE_MODES[opt.preset] : 0);
  const sc = opt.scale;
  let height = 0; let mask = 0;
  if (mode === 0) {
    const ax = opt.grainAxis && Math.hypot(opt.grainAxis[0], opt.grainAxis[1], opt.grainAxis[2]) > 1e-9 ? vnorm(opt.grainAxis) : [0, 1, 0];
    const along = vdot(localPos, ax);
    const perp = [localPos[0] - ax[0] * along, localPos[1] - ax[1] * along, localPos[2] - ax[2] * along];
    const radius = vlen(perp);
    const wav = surfaceFbmCPU(along * 1.7 + 3.1, radius * 2.3 + 1.7);
    const rings = fract(radius * sc + wav * 0.85 + along * 0.15);
    const ringProfile = 0.5 + 0.5 * Math.sin(rings * TAU);
    const fibers = surfaceNoiseCPU(along * 6.0, (perp[0] + perp[1]) * sc * 1.8);
    const knotN = surfaceNoiseCPU(along * 1.1 + 5.3, radius * 1.9 + 2.2);
    const knot = sstep(0.80, 0.97, knotN);
    height = clamp((0.35 + 0.40 * ringProfile + 0.25 * fibers) * (1 - 0.35 * knot), 0, 1);
    mask = clamp(0.15 + 0.55 * ringProfile + 0.30 * fibers - 0.30 * knot, 0, 1);
  } else if (mode === 1) {
    const p = surfaceProjectCPU(localPos, localNormal);
    const tw = Math.max(opt.tileWidth, 0.02); const th = Math.max(opt.tileHeight, 0.02); const s = Math.max(sc, 0.05);
    const qx = p[0] * s; const qy = p[1] * s;
    const rowF = qy / th;
    const row = Math.floor(rowF);
    const cy = rowF - row;
    const rowT = sstep(0, 0.14, cy) * (1 - sstep(0.86, 1, cy));
    const u = qx / tw + ((row % 2 + 2) % 2) * 0.5 * rowT;
    const col = Math.floor(u);
    const cx = u - col;
    const curved = 0.5 - 0.5 * Math.cos(cx * TAU);
    const rowArc = 0.5 - 0.5 * Math.cos(cy * TAU);
    const e = Math.min(Math.min(cx, 1 - cx), Math.min(cy, 1 - cy) * 1.4);
    const bevel = sstep(0, 0.16, e);
    const clay = 0.65 * curved + 0.35 * rowArc;
    const slateP = 0.35 + 0.65 * bevel;
    const prof = lerp(clay, slateP, clamp(opt.slate, 0, 1));
    const tileRnd = surfaceHashCPU(col + 7.0, row + 3.0);
    height = clamp(prof, 0, 1);
    mask = clamp((0.30 + 0.40 * tileRnd + 0.45 * prof) * (0.55 + 0.45 * rowArc), 0, 1);
  } else {
    const p = surfaceProjectCPU(localPos, localNormal);
    const qx = p[0] * sc; const qy = p[1] * sc;
    const cellX = Math.floor(qx); const cellY = Math.floor(qy);
    const fx = qx - cellX - 0.5; const fy = qy - cellY - 0.5;
    const over = ((cellX + cellY) % 2 + 2) % 2;
    const warp = 0.5 + 0.5 * Math.cos(fx * TAU);
    const weft = 0.5 + 0.5 * Math.cos(fy * TAU);
    const thread = lerp(warp, weft, over);
    const weave = lerp(0.5, thread, 0.85);
    const folds = 0.5 + 0.5 * Math.sin(p[0] * sc * 0.16 + p[1] * sc * 0.05 + surfaceNoiseCPU(p[0] * 1.8 + 4.4, p[1] * 1.8 + 2.1) * 2.4);
    height = clamp(weave * 0.62 + folds * 0.38, 0, 1);
    mask = clamp(0.45 + 0.25 * thread + 0.30 * folds, 0, 1);
  }
  return Object.freeze({ mode, height, mask });
}
/** 색·거칠기 변조 CPU 미러 — { fade, active, tint:[r,g,b], roughnessDelta }. */
export function surfaceDetailCPU(sample, opt, input) {
  const inp = input || {};
  const dist = inp.dist === undefined ? 0 : inp.dist;
  const fade = 1 - sstep(opt.detailFadeStart, opt.detailFadeEnd, dist);
  const active = opt.enabled === false ? 0 : 1;
  const ditherStrength = opt.ditherStrength === undefined ? 0 : opt.ditherStrength;
  const dith = inp.frag ? (surfaceHashCPU(inp.frag[0], inp.frag[1]) - 0.5) * ditherStrength * 2 : 0;
  const dark = hexToLinear(opt.darkTint);
  const light = hexToLinear(opt.lightTint);
  const m = clamp(sample.mask + dith, 0, 1);
  const k = clamp(opt.colorStrength * fade * active, 0, 1);
  const tint = [0, 0, 0];
  for (let i = 0; i < 3; i += 1) tint[i] = lerp(1, lerp(dark[i], light[i], m), k);
  const roughnessDelta = opt.roughnessStrength * fade * active * (0.5 - sample.height) * 0.35;
  return Object.freeze({ fade, active, tint: Object.freeze(tint), roughnessDelta });
}
/** 시선 각도 게이트(cosθ) — 스치듯 보는 면의 스크린 공간 높이 미분 노이즈를 억제. */
export function surfaceGrazingGateCPU(normal, dpdx, dpdy) {
  const r1 = vcross(dpdy, normal);
  const det = Math.abs(vdot(dpdx, r1));
  const denom = Math.max(vlen(dpdx) * vlen(dpdy), 1e-12);
  return sstep(0.08, 0.35, det / denom);
}
/** 화면 공간 높이 미분 기반 노멀 섭동 CPU 미러(Mikkelsen bump + 경사각 게이트 + 기울기 클램프). */
export function surfaceBumpCPU(normal, dpdx, dpdy, dhdx, dhdy, gate) {
  const g = gate === undefined ? 1 : gate;
  const r1 = vcross(dpdy, normal);
  const r2 = vcross(normal, dpdx);
  const det = vdot(dpdx, r1);
  const sgn = det > 0 ? 1 : (det < 0 ? -1 : 0);
  const gradRaw = [
    sgn * ((dhdx * g) * r1[0] + (dhdy * g) * r2[0]),
    sgn * ((dhdx * g) * r1[1] + (dhdy * g) * r2[1]),
    sgn * ((dhdx * g) * r1[2] + (dhdy * g) * r2[2]),
  ];
  const gl = vlen(gradRaw);
  const lim = Math.abs(det) * 0.8;
  const k = gl > lim && gl > 1e-9 ? lim / gl : 1;
  const grad = [gradRaw[0] * k, gradRaw[1] * k, gradRaw[2] * k];
  const out = [
    Math.abs(det) * normal[0] - grad[0],
    Math.abs(det) * normal[1] - grad[1],
    Math.abs(det) * normal[2] - grad[2],
  ];
  const l = vlen(out);
  return l > 1e-12 ? [out[0] / l, out[1] / l, out[2] / l] : [0, 0, 0];
}
/** fabric 프레넬 림라이트 CPU 미러. */
export function surfaceRimCPU(normal, view, sample, worldPos, opt, time, fade) {
  const n = vnorm(normal); const v = vnorm(view);
  const ndv = clamp(vdot(n, v), 0, 1);
  const rim = Math.pow(1 - ndv, Math.max(opt.rimPower, 0.1));
  const breathAmount = opt.breathAmount === undefined ? 0 : opt.breathAmount;
  const breathSpeed = opt.breathSpeed === undefined ? 1 : opt.breathSpeed;
  const t = time || 0; const wp = worldPos || [0, 0, 0]; const fd = fade === undefined ? 1 : fade;
  const breath = 1 + breathAmount * Math.sin(t * breathSpeed + wp[0] * 0.7 + wp[2] * 0.5);
  const w = 0.55 + 0.45 * sample.mask;
  return rim * (opt.rimStrength || 0) * w * breath * fd;
}

/* ════════════════════════════════════════════════════════════════════════
   ① 생성기 — createSurfaceMicroDetail(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createSurfaceMicroDetail(THREE, opts) {
  const label = 'darkchoco_surface_shadow_lod_v49.createSurfaceMicroDetail';
  assertThree(THREE, ['Color', 'Vector3', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeSurfaceOptions(opts);
  const U = {
    uSurfDark: { value: new THREE.Color().fromArray(hexToLinear(o.darkTint)) },
    uSurfLight: { value: new THREE.Color().fromArray(hexToLinear(o.lightTint)) },
    uSurfAxis: { value: new THREE.Vector3().fromArray(o.grainAxis) },
    uSurfParams: { value: new THREE.Vector4(o.normalStrength, o.colorStrength, o.roughnessStrength, o.scale) },
    uSurfParams2: { value: new THREE.Vector4(o.tileWidth, o.tileHeight, o.slate, o.rimStrength) },
    uSurfParams3: { value: new THREE.Vector4(o.rimPower, o.ditherStrength, o.mode, 1) }, // w = enabled
    uSurfFade: { value: new THREE.Vector4(o.detailFadeStart, o.detailFadeEnd, o.breathAmount, o.breathSpeed) },
    uSurfTime: { value: 0 },
  };
  const state = { preset: o.preset, darkTint: o.darkTint, lightTint: o.lightTint, enabled: true, time: 0, name: o.name };
  let disposed = false;
  let report = null;
  const meshBindings = new Map(); // mesh → { prevOnBeforeRender, effectiveMaterial, prevMaterial }

  const kit = createPatchKit({
    uniforms: U, uniformNames: SURFACE_UNIFORM_NAMES, patchKey: SURFACE_PATCH_KEY, shaderFlag: '__v49SurfPatchId',
    isSupported: isSupportedStandardMaterial,
    injectVertex: injectSurfaceVertex, injectFragment: injectSurfaceFragment,
  });

  function collectMeshes(target, out) {
    if (!target) return out;
    if (target.isMesh && target.geometry) { out.push(target); return out; }
    if (target.isObject3D && typeof target.traverse === 'function') {
      target.traverse((node) => { if (node && node.isMesh && node.geometry) out.push(node); });
    }
    return out;
  }
  function axisOfGeometry(geometry) {
    if (!geometry || typeof geometry.computeBoundingBox !== 'function') return [0, 1, 0];
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bb = geometry.boundingBox;
    if (!bb || !bb.min || !bb.max) return [0, 1, 0];
    const dx = bb.max.x - bb.min.x; const dy = bb.max.y - bb.min.y; const dz = bb.max.z - bb.min.z;
    if (dx >= dy && dx >= dz) return [1, 0, 0];
    if (dy >= dz) return [0, 1, 0];
    return [0, 0, 1];
  }
  function bindWoodAxis(mesh, effectiveMaterial, prevMaterial, axis) {
    if (disposed || !mesh || meshBindings.has(mesh)) return;
    const prev = mesh.onBeforeRender;
    const hook = function v49SurfAxisBind(renderer, scene, camera, geometry, material, group) {
      if (typeof prev === 'function') prev.call(this, renderer, scene, camera, geometry, material, group);
      U.uSurfAxis.value.set(axis[0], axis[1], axis[2]);
    };
    mesh.onBeforeRender = hook;
    meshBindings.set(mesh, { prevOnBeforeRender: prev, effectiveMaterial: effectiveMaterial || mesh.material, prevMaterial: prevMaterial || null, axis });
  }
  function unbindOne(mesh) {
    const rec = meshBindings.get(mesh);
    if (!rec) return;
    mesh.onBeforeRender = rec.prevOnBeforeRender;
    const eff = rec.effectiveMaterial;
    if (rec.prevMaterial) {
      const list = Array.isArray(eff) ? eff : [eff];
      for (const m of list) { if (isSupportedStandardMaterial(m)) { kit.unpatchMaterial(m); m.dispose(); } }
      mesh.material = rec.prevMaterial;
    } else if (eff) {
      const list = Array.isArray(eff) ? eff : [eff];
      for (const m of list) { if (isSupportedStandardMaterial(m)) kit.unpatchMaterial(m); }
    }
    meshBindings.delete(mesh);
  }
  function applyPreset(name) {
    const p = SURFACE_PRESETS[name];
    U.uSurfParams.value.set(p.normalStrength, p.colorStrength, p.roughnessStrength, p.scale);
    U.uSurfParams2.value.set(p.tileWidth, p.tileHeight, p.slate, p.rimStrength);
    U.uSurfParams3.value.set(p.rimPower, p.ditherStrength, SURFACE_MODES[name], state.enabled ? 1 : 0);
    U.uSurfFade.value.set(p.detailFadeStart, p.detailFadeEnd, p.breathAmount, p.breathSpeed);
    U.uSurfDark.value.fromArray(hexToLinear(p.darkTint));
    U.uSurfLight.value.fromArray(hexToLinear(p.lightTint));
    U.uSurfAxis.value.fromArray(p.grainAxis);
    state.preset = name;
    state.darkTint = p.darkTint;
    state.lightTint = p.lightTint;
  }
  function attach(target) {
    if (disposed || !target) return 0;
    const added = kit.attach(target);
    const woodMode = U.uSurfParams3.value.z < 0.5;
    if (!woodMode) return added;
    const meshes = collectMeshes(target, []);
    const usedMats = new Set();
    for (const rec of meshBindings.values()) {
      const em = rec.effectiveMaterial;
      if (Array.isArray(em)) { for (const x of em) usedMats.add(x); } else if (em) usedMats.add(em);
    }
    let extra = 0;
    for (const mesh of meshes) {
      if (meshBindings.has(mesh)) continue;
      const orig = mesh.material;
      if (!isSupportedStandardMaterial(orig)) continue; // 배열 재질은 kit 가 직접 패치(축 바인딩은 단일 재질 메시만)
      const axis = axisOfGeometry(mesh.geometry);
      let effective = orig;
      let cloned = false;
      if (usedMats.has(orig)) {
        effective = orig.clone();
        kit.patchMaterial(effective);
        cloned = true; extra += 1;
      }
      usedMats.add(effective);
      if (cloned) mesh.material = effective;
      bindWoodAxis(mesh, effective, cloned ? orig : null, axis);
    }
    return added + extra;
  }
  function detach(target) {
    if (disposed || !target) return 0;
    if (target.isMaterial) return kit.detach(target);
    let removed = 0;
    for (const mesh of collectMeshes(target, [])) {
      if (!meshBindings.has(mesh)) continue;
      unbindOne(mesh);
      removed += 1;
    }
    if (removed === 0) removed = kit.detach(target);
    return removed;
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }
  function setPreset(name) {
    if (disposed || typeof name !== 'string' || !hasOwn(SURFACE_PRESETS, name)) return state.preset;
    applyPreset(name);
    return state.preset;
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  const setNormalStrength = (v) => setVec4Comp(U.uSurfParams, 0, v, SURFACE_RANGES.normalStrength);
  const setColorStrength = (v) => setVec4Comp(U.uSurfParams, 1, v, SURFACE_RANGES.colorStrength);
  const setRoughnessStrength = (v) => setVec4Comp(U.uSurfParams, 2, v, SURFACE_RANGES.roughnessStrength);
  const setScale = (v) => setVec4Comp(U.uSurfParams, 3, v, SURFACE_RANGES.scale);
  const setTileWidth = (v) => setVec4Comp(U.uSurfParams2, 0, v, SURFACE_RANGES.tileWidth);
  const setTileHeight = (v) => setVec4Comp(U.uSurfParams2, 1, v, SURFACE_RANGES.tileHeight);
  const setSlate = (v) => setVec4Comp(U.uSurfParams2, 2, v, SURFACE_RANGES.slate);
  const setRimStrength = (v) => setVec4Comp(U.uSurfParams2, 3, v, SURFACE_RANGES.rimStrength);
  const setRimPower = (v) => setVec4Comp(U.uSurfParams3, 0, v, SURFACE_RANGES.rimPower);
  const setDitherStrength = (v) => setVec4Comp(U.uSurfParams3, 1, v, SURFACE_RANGES.ditherStrength);
  const setDetailFadeStart = (v) => setVec4Comp(U.uSurfFade, 0, v, SURFACE_RANGES.detailFadeStart);
  const setDetailFadeEnd = (v) => setVec4Comp(U.uSurfFade, 1, v, SURFACE_RANGES.detailFadeEnd);
  const setBreathAmount = (v) => setVec4Comp(U.uSurfFade, 2, v, SURFACE_RANGES.breathAmount);
  const setBreathSpeed = (v) => setVec4Comp(U.uSurfFade, 3, v, SURFACE_RANGES.breathSpeed);
  function setGrainAxis(v) {
    const cur = [U.uSurfAxis.value.x, U.uSurfAxis.value.y, U.uSurfAxis.value.z];
    if (disposed || !v) return cur;
    let arr = null;
    if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) arr = v;
    else if (typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) arr = [v.x, v.y, v.z];
    if (!arr) return cur;
    const l = Math.hypot(arr[0], arr[1], arr[2]);
    if (!(l > 1e-8)) return cur;
    U.uSurfAxis.value.set(arr[0] / l, arr[1] / l, arr[2] / l);
    return [U.uSurfAxis.value.x, U.uSurfAxis.value.y, U.uSurfAxis.value.z];
  }
  function setDarkTint(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uSurfDark.value.fromArray(hexToLinear(hex));
    state.darkTint = hex;
    return true;
  }
  function setLightTint(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uSurfLight.value.fromArray(hexToLinear(hex));
    state.lightTint = hex;
    return true;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uSurfParams3.value.w = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    state.time += clamp(dt, 0, 0.25);
    U.uSurfTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    U.uSurfTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset,
      normalStrength: U.uSurfParams.value.x, colorStrength: U.uSurfParams.value.y, roughnessStrength: U.uSurfParams.value.z, scale: U.uSurfParams.value.w,
      tileWidth: U.uSurfParams2.value.x, tileHeight: U.uSurfParams2.value.y, slate: U.uSurfParams2.value.z, rimStrength: U.uSurfParams2.value.w,
      rimPower: U.uSurfParams3.value.x, ditherStrength: U.uSurfParams3.value.y, mode: U.uSurfParams3.value.z,
      detailFadeStart: U.uSurfFade.value.x, detailFadeEnd: U.uSurfFade.value.y, breathAmount: U.uSurfFade.value.z, breathSpeed: U.uSurfFade.value.w,
      grainAxis: Object.freeze([U.uSurfAxis.value.x, U.uSurfAxis.value.y, U.uSurfAxis.value.z]),
      darkTint: state.darkTint, lightTint: state.lightTint,
      enabled: state.enabled, time: state.time, attached: kit.attachedCount, compiled: kit.compiledCount, disposed,
      name: state.name,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 0, textureMemoryMB: 0, lightsAdded: 0, geometries: 0,
      mappedUniforms: SURFACE_UNIFORM_NAMES.length, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount,
      meshesBound: meshBindings.size, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0; let meshes = 0;
    const recordsBefore = kit.records.size;
    try {
      for (const mesh of Array.from(meshBindings.keys())) { unbindOne(mesh); meshes += 1; }
      materials = recordsBefore; kit.removeAll();
    } catch (e) { errors += 1; }
    state.enabled = false;
    U.uSurfParams3.value.w = 0;
    report = Object.freeze({ disposed: true, materials, meshes, textures: 0, textureMemoryMB: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'surface_micro_detail', name: o.name, uniforms: U,
    attach, detach, createMaterial,
    setPreset, setNormalStrength, setColorStrength, setRoughnessStrength, setScale, setTileWidth, setTileHeight, setSlate,
    setRimStrength, setRimPower, setBreathAmount, setBreathSpeed, setDitherStrength, setDetailFadeStart, setDetailFadeEnd,
    setGrainAxis, setDarkTint, setLightTint, setEnabled, update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② SoftShadowPenumbraV49 — 4-탭 회전 포아송 디스크 소프트 페넘브라
   ════════════════════════════════════════════════════════════════════════ */
const RAW_SHADOW_PRESETS = {
  tristram: {
    penumbraScale: 1.3, penumbraDistance: 0.02, fadeStart: 60, fadeEnd: 95, strength: 1.0, rotationStrength: 1.0,
    softnessContrast: 0.35, tapSpread: 1.0, rotationSeed: 0.0, lightRadius: 1.5, mapSize: 1024, bias: -0.0007, normalBias: 0.025,
  },
  candle: {
    penumbraScale: 1.1, penumbraDistance: 0.015, fadeStart: 26, fadeEnd: 42, strength: 0.95, rotationStrength: 0.8,
    softnessContrast: 0.2, tapSpread: 0.85, rotationSeed: 0.37, lightRadius: 1.1, mapSize: 512, bias: -0.0005, normalBias: 0.02,
  },
  moonlit: {
    penumbraScale: 3.0, penumbraDistance: 0.05, fadeStart: 75, fadeEnd: 120, strength: 0.92, rotationStrength: 1.0,
    softnessContrast: 0.65, tapSpread: 1.15, rotationSeed: 0.71, lightRadius: 2.0, mapSize: 1024, bias: -0.0009, normalBias: 0.03,
  },
};
/** 프리셋 — tristram(긴 건물/등불 그림자) · candle(등불 실내 근거리) · moonlit(달빛 넓고 부드러움). */
export const SHADOW_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_SHADOW_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const SHADOW_DEFAULTS = Object.freeze(Object.assign({ preset: 'tristram', name: 'v49_soft_shadow_penumbra' }, SHADOW_PRESETS.tristram));
export const SHADOW_RANGES = Object.freeze({
  penumbraScale: Object.freeze([0.5, 8]), penumbraDistance: Object.freeze([0, 0.5]), fadeStart: Object.freeze([5, 300]),
  fadeEnd: Object.freeze([6, 400]), strength: Object.freeze([0, 1]), rotationStrength: Object.freeze([0, 1]),
  softnessContrast: Object.freeze([0, 1]), tapSpread: Object.freeze([0.25, 2.5]), rotationSeed: Object.freeze([0, 10]),
  lightRadius: Object.freeze([0, 8]), mapSize: Object.freeze([128, 4096]), bias: Object.freeze([-0.01, 0.01]), normalBias: Object.freeze([0, 1]),
});
const SHADOW_OPTION_KEYS = Object.freeze([
  'preset', 'penumbraScale', 'penumbraDistance', 'fadeStart', 'fadeEnd', 'strength', 'rotationStrength',
  'softnessContrast', 'tapSpread', 'rotationSeed', 'lightRadius', 'mapSize', 'bias', 'normalBias', 'name',
]);
export const SHADOW_UNIFORM_NAMES = Object.freeze(['uShadowParams', 'uShadowParams2', 'uShadowParams3']);
export const SHADOW_TAPS = Object.freeze([
  Object.freeze([-0.613, 0.245]), Object.freeze([0.323, -0.793]), Object.freeze([0.789, 0.412]), Object.freeze([-0.291, -0.640]),
]);
export const SHADOW_SHADER_SOURCES = Object.freeze({
  vertexPars: 'varying float v49ShadowDist;',
  vertexMain: 'v49ShadowDist = length( mvPosition.xyz );',
  fragmentAppend: [
    '#ifdef USE_SHADOWMAP',
    'uniform vec4 uShadowParams;',   // (penumbraScale, penumbraDistance, fadeStart, fadeEnd)
    'uniform vec4 uShadowParams2;',  // (strength, rotationStrength, softnessContrast, enabled)
    'uniform vec4 uShadowParams3;',  // (tapSpread, rotationSeed, 0, 0)
    'varying float v49ShadowDist;',
    'float v49ShadowHash( vec2 p ) {',
    '  float n = dot( p + vec2( uShadowParams3.y * 37.0 ), vec2( 0.06711056, 0.00583715 ) );',
    '  return fract( 52.9829189 * fract( n ) );',
    '}',
    'vec2 v49PoissonTap( vec2 tap, float ang ) {',
    '  float c = cos( ang );',
    '  float s = sin( ang );',
    '  return vec2( tap.x * c - tap.y * s, tap.x * s + tap.y * c );',
    '}',
    'float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {',
    '#ifdef SHADOWMAP_TYPE_VSM',
    '  return v49OrigGetShadow( shadowMap, shadowMapSize, shadowBias, shadowRadius, shadowCoord );',
    '#else',
    '  if ( uShadowParams2.w < 0.5 ) {',
    '    return v49OrigGetShadow( shadowMap, shadowMapSize, shadowBias, shadowRadius, shadowCoord );',
    '  }',
    '  shadowCoord.xyz /= shadowCoord.w;',
    '  shadowCoord.z += shadowBias;',
    '  bvec4 v49InFrustumVec = bvec4( shadowCoord.x >= 0.0, shadowCoord.x <= 1.0, shadowCoord.y >= 0.0, shadowCoord.y <= 1.0 );',
    '  bool v49InFrustum = all( v49InFrustumVec );',
    '  bvec2 v49FrustumTestVec = bvec2( v49InFrustum, shadowCoord.z <= 1.0 );',
    '  if ( ! all( v49FrustumTestVec ) ) { return 1.0; }',
    '  vec2 v49TexelSize = vec2( 1.0 ) / shadowMapSize;',
    '  float v49Dist = max( v49ShadowDist, 0.0 );',
    '  float v49Radius = max( ( shadowRadius * uShadowParams.x + v49Dist * uShadowParams.y ) * uShadowParams3.x, 0.5 );',
    '  float v49Ang = v49ShadowHash( gl_FragCoord.xy ) * 6.28318530718 * uShadowParams2.y;',
    '  vec2 v49T0 = v49PoissonTap( vec2( -0.613, 0.245 ), v49Ang ) * v49Radius * v49TexelSize;',
    '  vec2 v49T1 = v49PoissonTap( vec2( 0.323, -0.793 ), v49Ang ) * v49Radius * v49TexelSize;',
    '  vec2 v49T2 = v49PoissonTap( vec2( 0.789, 0.412 ), v49Ang ) * v49Radius * v49TexelSize;',
    '  vec2 v49T3 = v49PoissonTap( vec2( -0.291, -0.640 ), v49Ang ) * v49Radius * v49TexelSize;',
    '  float v49S0 = texture2DCompare( shadowMap, shadowCoord.xy + v49T0, shadowCoord.z );',
    '  float v49S1 = texture2DCompare( shadowMap, shadowCoord.xy + v49T1, shadowCoord.z );',
    '  float v49S2 = texture2DCompare( shadowMap, shadowCoord.xy + v49T2, shadowCoord.z );',
    '  float v49S3 = texture2DCompare( shadowMap, shadowCoord.xy + v49T3, shadowCoord.z );',
    '  float v49Shadow = ( v49S0 + v49S1 + v49S2 + v49S3 ) * 0.25;',
    '  v49Shadow = mix( v49Shadow, smoothstep( 0.0, 1.0, v49Shadow ), uShadowParams2.z );',
    '  float v49Fade = 1.0 - smoothstep( uShadowParams.z, uShadowParams.w, v49Dist );',
    '  return mix( 1.0, v49Shadow, clamp( uShadowParams2.x * v49Fade, 0.0, 1.0 ) );',
    '#endif',
    '}',
    'float getPointShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {',
    '#ifdef SHADOWMAP_TYPE_VSM',
    '  return v49OrigGetPointShadow( shadowMap, shadowMapSize, shadowBias, shadowRadius, shadowCoord, shadowCameraNear, shadowCameraFar );',
    '#else',
    '  if ( uShadowParams2.w < 0.5 ) {',
    '    return v49OrigGetPointShadow( shadowMap, shadowMapSize, shadowBias, shadowRadius, shadowCoord, shadowCameraNear, shadowCameraFar );',
    '  }',
    '  vec2 v49Ptexel = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );',
    '  vec3 v49Plight = shadowCoord.xyz;',
    '  float v49Pdp = ( length( v49Plight ) - shadowCameraNear ) / ( shadowCameraFar - shadowCameraNear );',
    '  v49Pdp += shadowBias;',
    '  vec3 v49Pdir = normalize( v49Plight );',
    '  float v49Pdist = max( v49ShadowDist, 0.0 );',
    '  float v49Pradius = max( ( shadowRadius * uShadowParams.x + v49Pdist * uShadowParams.y ) * uShadowParams3.x * v49Ptexel.y, 0.75 * v49Ptexel.y );',
    '  float v49Pang = v49ShadowHash( gl_FragCoord.xy ) * 6.28318530718 * uShadowParams2.y;',
    '  vec3 v49Pup = abs( v49Pdir.y ) < 0.95 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );',
    '  vec3 v49Pt = normalize( cross( v49Pup, v49Pdir ) );',
    '  vec3 v49Pb = cross( v49Pdir, v49Pt );',
    '  vec2 v49P0 = v49PoissonTap( vec2( -0.613, 0.245 ), v49Pang );',
    '  vec2 v49P1 = v49PoissonTap( vec2( 0.323, -0.793 ), v49Pang );',
    '  vec2 v49P2 = v49PoissonTap( vec2( 0.789, 0.412 ), v49Pang );',
    '  vec2 v49P3 = v49PoissonTap( vec2( -0.291, -0.640 ), v49Pang );',
    '  float v49Ps0 = texture2DCompare( shadowMap, cubeToUV( normalize( v49Pdir + ( v49Pt * v49P0.x + v49Pb * v49P0.y ) * v49Pradius ), v49Ptexel.y ), v49Pdp );',
    '  float v49Ps1 = texture2DCompare( shadowMap, cubeToUV( normalize( v49Pdir + ( v49Pt * v49P1.x + v49Pb * v49P1.y ) * v49Pradius ), v49Ptexel.y ), v49Pdp );',
    '  float v49Ps2 = texture2DCompare( shadowMap, cubeToUV( normalize( v49Pdir + ( v49Pt * v49P2.x + v49Pb * v49P2.y ) * v49Pradius ), v49Ptexel.y ), v49Pdp );',
    '  float v49Ps3 = texture2DCompare( shadowMap, cubeToUV( normalize( v49Pdir + ( v49Pt * v49P3.x + v49Pb * v49P3.y ) * v49Pradius ), v49Ptexel.y ), v49Pdp );',
    '  float v49Pshadow = ( v49Ps0 + v49Ps1 + v49Ps2 + v49Ps3 ) * 0.25;',
    '  v49Pshadow = mix( v49Pshadow, smoothstep( 0.0, 1.0, v49Pshadow ), uShadowParams2.z );',
    '  float v49Pfade = 1.0 - smoothstep( uShadowParams.z, uShadowParams.w, v49Pdist );',
    '  return mix( 1.0, v49Pshadow, clamp( uShadowParams2.x * v49Pfade, 0.0, 1.0 ) );',
    '#endif',
    '}',
    '#endif',
  ].join('\n'),
  programKey: 'v49-soft-shadow-penumbra-1',
});
const SHADOW_PATCH_KEY = 'v49_soft_shadow_penumbra_v1';

/** 원본 r147 `shadowmap_pars_fragment` 청크를 «원본(이름 보존) + 래퍼» 로 감싼다. */
export function wrapShadowChunk(originalChunk) {
  if (typeof originalChunk !== 'string' || !originalChunk.length) throw new TypeError('wrapShadowChunk: 원본 shadowmap_pars_fragment 문자열이 필요합니다');
  if (originalChunk.indexOf('float getShadow(') < 0) throw new Error('wrapShadowChunk: 원본에서 getShadow 를 찾지 못했습니다');
  if (originalChunk.indexOf('float getPointShadow(') < 0) throw new Error('wrapShadowChunk: 원본에서 getPointShadow 를 찾지 못했습니다');
  if (originalChunk.trimEnd().lastIndexOf('#endif') < 0) throw new Error('wrapShadowChunk: 원본 #endif 앵커가 없습니다');
  const renamed = originalChunk
    .replace('float getShadow(', 'float v49OrigGetShadow(')
    .replace('float getPointShadow(', 'float v49OrigGetPointShadow(');
  return renamed + '\n' + SHADOW_SHADER_SOURCES.fragmentAppend + '\n';
}
export function injectShadowVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectShadowVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49ShadowDist') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectShadowVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectShadowVertex: #include <project_vertex> 앵커가 없습니다');
  return src
    .replace('#include <common>', '#include <common>\n' + SHADOW_SHADER_SOURCES.vertexPars)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + SHADOW_SHADER_SOURCES.vertexMain);
}
export function injectShadowFragment(src, originalChunk) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectShadowFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uShadowParams') >= 0) return src;
  if (src.indexOf('#include <shadowmap_pars_fragment>') < 0) throw new Error('injectShadowFragment: #include <shadowmap_pars_fragment> 앵커가 없습니다');
  const wrapped = wrapShadowChunk(originalChunk);
  return src.replace('#include <shadowmap_pars_fragment>', wrapped);
}

/** ② 옵션 정규화 — fail-closed. */
export function normalizeShadowOptions(opts) {
  const label = 'shadow';
  const input = assertOptionKeys(opts, SHADOW_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? SHADOW_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(SHADOW_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = SHADOW_PRESETS[presetName];
  const num = (key, isIntKey) => {
    const v = input[key] === undefined ? preset[key] : input[key];
    return isIntKey ? readIntRange(v, SHADOW_RANGES[key], key, label) : readNumRange(v, SHADOW_RANGES[key], key, label);
  };
  const o = {
    preset: presetName,
    penumbraScale: num('penumbraScale'), penumbraDistance: num('penumbraDistance'), fadeStart: num('fadeStart'), fadeEnd: num('fadeEnd'),
    strength: num('strength'), rotationStrength: num('rotationStrength'), softnessContrast: num('softnessContrast'),
    tapSpread: num('tapSpread'), rotationSeed: num('rotationSeed'), lightRadius: num('lightRadius'), mapSize: num('mapSize', true),
    bias: num('bias'), normalBias: num('normalBias'), name: readName(input.name, SHADOW_DEFAULTS.name, label),
  };
  if (!(o.fadeStart < o.fadeEnd)) throw new RangeError(label + ': fadeStart 는 fadeEnd 보다 작아야 합니다');
  return Object.freeze(o);
}

/* ── ② CPU 미러 ── */
export function softShadowHashCPU(x, y, seed) {
  const s = (seed || 0) * 37.0;
  return fract(52.9829189 * fract((x + s) * 0.06711056 + (y + s) * 0.00583715));
}
export function poissonDiskCPU(angleRad) {
  const c = Math.cos(angleRad); const s = Math.sin(angleRad);
  return SHADOW_TAPS.map((t) => [t[0] * c - t[1] * s, t[0] * s + t[1] * c]);
}
export function shadowFadeCPU(dist, opt) {
  return 1 - sstep(opt.fadeStart, opt.fadeEnd, Math.max(dist, 0));
}
/** getShadow 래퍼 CPU 미러. sampler(u,v,z) → 0/1. */
export function shadowPenumbraCPU(input, opt, sampler) {
  const coord = input.coord;
  const invW = 1 / coord[3];
  const cx = coord[0] * invW; const cy = coord[1] * invW; const cz = coord[2] * invW + input.bias;
  const inFrustum = cx >= 0 && cx <= 1 && cy >= 0 && cy <= 1 && cz <= 1;
  if (!inFrustum) return Object.freeze({ inFrustum: false, shadow: 1, radius: 0, angle: 0, taps: Object.freeze([]), samples: Object.freeze([]), average: 1, contrast: 1, fade: 1, strength: 0 });
  if (opt.enabled === false) {
    return Object.freeze({ inFrustum: true, usesOriginal: true, shadow: input.originalShadow === undefined ? 1 : input.originalShadow, radius: 0, angle: 0, taps: Object.freeze([]), samples: Object.freeze([]), average: 0, contrast: 0, fade: 1, strength: 0 });
  }
  const dist = Math.max(input.dist === undefined ? 0 : input.dist, 0);
  const radius = Math.max((input.radius * opt.penumbraScale + dist * opt.penumbraDistance) * opt.tapSpread, 0.5);
  const fx = input.frag ? input.frag[0] : 0; const fy = input.frag ? input.frag[1] : 0;
  const angle = softShadowHashCPU(fx, fy, opt.rotationSeed) * TAU * opt.rotationStrength;
  const disk = poissonDiskCPU(angle);
  const taps = disk.map((p) => [cx + p[0] * radius / input.mapSize[0], cy + p[1] * radius / input.mapSize[1]]);
  const samples = taps.map((t) => clamp(sampler(t[0], t[1], cz), 0, 1));
  const average = (samples[0] + samples[1] + samples[2] + samples[3]) * 0.25;
  const contrast = lerp(average, sstep(0, 1, average), clamp(opt.softnessContrast, 0, 1));
  const fade = shadowFadeCPU(dist, opt);
  const strength = clamp(opt.strength * fade, 0, 1);
  const shadow = lerp(1, contrast, strength);
  return Object.freeze({
    inFrustum: true, usesOriginal: false, radius, angle, taps: Object.freeze(taps.map((t) => Object.freeze(t))),
    samples: Object.freeze(samples), average, contrast, fade, strength, shadow,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ② 생성기 — createSoftShadowPenumbra(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createSoftShadowPenumbra(THREE, opts) {
  const label = 'darkchoco_surface_shadow_lod_v49.createSoftShadowPenumbra';
  assertThree(THREE, ['Vector4', 'MeshStandardMaterial', 'ShaderChunk'], label);
  if (!THREE.ShaderChunk || typeof THREE.ShaderChunk.shadowmap_pars_fragment !== 'string') {
    throw new TypeError(label + ': THREE.ShaderChunk.shadowmap_pars_fragment 가 필요합니다');
  }
  const o = normalizeShadowOptions(opts);
  const shadowChunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  wrapShadowChunk(shadowChunk); // 생성 시점에 원본 청크 앵커 검증(빠른 실패)
  const U = {
    uShadowParams: { value: new THREE.Vector4(o.penumbraScale, o.penumbraDistance, o.fadeStart, o.fadeEnd) },
    uShadowParams2: { value: new THREE.Vector4(o.strength, o.rotationStrength, o.softnessContrast, 1) }, // w = enabled
    uShadowParams3: { value: new THREE.Vector4(o.tapSpread, o.rotationSeed, 0, 0) },
  };
  const state = { preset: o.preset, enabled: true, name: o.name, lightRadius: o.lightRadius, mapSize: o.mapSize, bias: o.bias, normalBias: o.normalBias };
  let disposed = false;
  let report = null;
  const lightRecords = new Map(); // light → { prev, applied }

  const kit = createPatchKit({
    uniforms: U, uniformNames: SHADOW_UNIFORM_NAMES, patchKey: SHADOW_PATCH_KEY, shaderFlag: '__v49ShadowPatchId',
    isSupported: isSupportedShadowMaterial,
    injectVertex: injectShadowVertex,
    injectFragment: (src) => injectShadowFragment(src, shadowChunk),
  });

  function applyPreset(name) {
    const p = SHADOW_PRESETS[name];
    U.uShadowParams.value.set(p.penumbraScale, p.penumbraDistance, p.fadeStart, p.fadeEnd);
    U.uShadowParams2.value.set(p.strength, p.rotationStrength, p.softnessContrast, state.enabled ? 1 : 0);
    U.uShadowParams3.value.set(p.tapSpread, p.rotationSeed, 0, 0);
    state.preset = name;
    state.lightRadius = p.lightRadius; state.mapSize = p.mapSize; state.bias = p.bias; state.normalBias = p.normalBias;
  }
  function restoreLightRecord(rec) {
    const sh = rec.light.shadow;
    sh.radius = rec.prev.radius;
    sh.bias = rec.prev.bias;
    sh.normalBias = rec.prev.normalBias;
    rec.light.castShadow = rec.prev.castShadow;
    if (rec.prev.mapSize[0] !== rec.applied.mapSize || rec.prev.mapSize[1] !== rec.applied.mapSize) {
      sh.mapSize.set(rec.prev.mapSize[0], rec.prev.mapSize[1]);
      if (sh.map && typeof sh.map.dispose === 'function') { sh.map.dispose(); sh.map = null; }
    }
  }
  function attachLight(light, lightOpts) {
    if (disposed || !light || light.isLight !== true || !light.shadow) return false;
    if (lightRecords.has(light)) return false;
    const allowed = ['radius', 'mapSize', 'bias', 'normalBias', 'castShadow'];
    const li = lightOpts === undefined || lightOpts === null ? {} : lightOpts;
    if (!isPlainObject(li)) throw new TypeError(label + ': attachLight 옵션은 객체여야 합니다');
    for (const k of Object.keys(li)) if (allowed.indexOf(k) < 0) throw new TypeError(label + ': attachLight 알 수 없는 옵션 ' + k);
    const radius = li.radius === undefined ? state.lightRadius : readNumRange(li.radius, SHADOW_RANGES.lightRadius, 'radius', label);
    const mapSize = li.mapSize === undefined ? state.mapSize : readIntRange(li.mapSize, SHADOW_RANGES.mapSize, 'mapSize', label);
    const bias = li.bias === undefined ? state.bias : readNumRange(li.bias, SHADOW_RANGES.bias, 'bias', label);
    const normalBias = li.normalBias === undefined ? state.normalBias : readNumRange(li.normalBias, SHADOW_RANGES.normalBias, 'normalBias', label);
    const castShadow = li.castShadow === undefined ? true : readBool(li.castShadow, 'castShadow', label);
    const sh = light.shadow;
    const prev = {
      radius: sh.radius, bias: sh.bias, normalBias: sh.normalBias, mapSize: [sh.mapSize.width, sh.mapSize.height], castShadow: light.castShadow === true,
    };
    const sizeChanged = prev.mapSize[0] !== mapSize || prev.mapSize[1] !== mapSize;
    sh.radius = radius;
    sh.bias = bias;
    sh.normalBias = normalBias;
    if (castShadow) light.castShadow = true;
    if (sizeChanged) {
      sh.mapSize.set(mapSize, mapSize);
      if (sh.map && typeof sh.map.dispose === 'function') { sh.map.dispose(); sh.map = null; }
    }
    lightRecords.set(light, { light, prev, applied: { radius, mapSize, bias, normalBias, castShadow } });
    return true;
  }
  function detachLight(light) {
    const rec = lightRecords.get(light);
    if (!rec) return false;
    restoreLightRecord(rec);
    lightRecords.delete(light);
    return true;
  }
  function attach(target) {
    if (disposed || !target) return 0;
    return kit.attach(target);
  }
  function detach(target) {
    if (disposed || !target) return 0;
    return kit.detach(target);
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }
  function setPreset(name) {
    if (disposed || typeof name !== 'string' || !hasOwn(SHADOW_PRESETS, name)) return state.preset;
    applyPreset(name);
    return state.preset;
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  const setPenumbraScale = (v) => setVec4Comp(U.uShadowParams, 0, v, SHADOW_RANGES.penumbraScale);
  const setPenumbraDistance = (v) => setVec4Comp(U.uShadowParams, 1, v, SHADOW_RANGES.penumbraDistance);
  const setFadeStart = (v) => setVec4Comp(U.uShadowParams, 2, v, SHADOW_RANGES.fadeStart);
  const setFadeEnd = (v) => setVec4Comp(U.uShadowParams, 3, v, SHADOW_RANGES.fadeEnd);
  const setStrength = (v) => setVec4Comp(U.uShadowParams2, 0, v, SHADOW_RANGES.strength);
  const setRotationStrength = (v) => setVec4Comp(U.uShadowParams2, 1, v, SHADOW_RANGES.rotationStrength);
  const setSoftnessContrast = (v) => setVec4Comp(U.uShadowParams2, 2, v, SHADOW_RANGES.softnessContrast);
  const setTapSpread = (v) => setVec4Comp(U.uShadowParams3, 0, v, SHADOW_RANGES.tapSpread);
  const setRotationSeed = (v) => setVec4Comp(U.uShadowParams3, 1, v, SHADOW_RANGES.rotationSeed);
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uShadowParams2.value.w = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset,
      penumbraScale: U.uShadowParams.value.x, penumbraDistance: U.uShadowParams.value.y, fadeStart: U.uShadowParams.value.z, fadeEnd: U.uShadowParams.value.w,
      strength: U.uShadowParams2.value.x, rotationStrength: U.uShadowParams2.value.y, softnessContrast: U.uShadowParams2.value.z,
      tapSpread: U.uShadowParams3.value.x, rotationSeed: U.uShadowParams3.value.y,
      lightRadius: state.lightRadius, mapSize: state.mapSize, bias: state.bias, normalBias: state.normalBias,
      enabled: state.enabled, attached: kit.attachedCount, compiled: kit.compiledCount, lights: lightRecords.size, disposed, name: state.name,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, textures: 0, shadowMapsCreated: 0, geometries: 0,
      mappedUniforms: SHADOW_UNIFORM_NAMES.length, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount,
      lightsConfigured: lightRecords.size, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0; let lights = 0;
    const recordsBefore = kit.records.size;
    try {
      for (const light of Array.from(lightRecords.keys())) { if (detachLight(light)) lights += 1; }
      materials = recordsBefore; kit.removeAll();
    } catch (e) { errors += 1; }
    state.enabled = false;
    U.uShadowParams2.value.w = 0;
    report = Object.freeze({ disposed: true, materials, lights, textures: 0, drawCallsAdded: 0, lightsAdded: 0, shadowMapsCreated: 0, errors });
    return report;
  }

  return {
    kind: 'soft_shadow_penumbra', name: o.name, uniforms: U,
    attach, detach, createMaterial, attachLight, detachLight,
    setPreset, setPenumbraScale, setPenumbraDistance, setFadeStart, setFadeEnd, setStrength, setRotationStrength,
    setSoftnessContrast, setTapSpread, setRotationSeed, setEnabled, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ DistanceFadeLODV49 — 거리 페이드 알파-해시 디더 LOD 관리기
   ════════════════════════════════════════════════════════════════════════ */
const RAW_LOD_PRESETS = {
  balanced: { fadeStart: 28, fadeEnd: 42, cullMargin: 3, ditherStrength: 1.0, ditherScale: 1.0 },
  mobile: { fadeStart: 18, fadeEnd: 28, cullMargin: 1.5, ditherStrength: 0.9, ditherScale: 1.25 },
  foliage: { fadeStart: 20, fadeEnd: 34, cullMargin: 2.5, ditherStrength: 1.0, ditherScale: 0.75 },
};
/** 프리셋 — balanced(기본 균형) · mobile(짧은 밴드·저발열) · foliage(풀·잎사귀). */
export const LOD_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_LOD_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const LOD_DEFAULTS = Object.freeze(Object.assign({ preset: 'balanced', name: 'v49_distance_fade_lod' }, LOD_PRESETS.balanced));
export const LOD_RANGES = Object.freeze({
  fadeStart: Object.freeze([1, 200]), fadeEnd: Object.freeze([2, 400]), cullMargin: Object.freeze([0, 50]),
  ditherStrength: Object.freeze([0, 1]), ditherScale: Object.freeze([0.25, 4]),
});
const LOD_OPTION_KEYS = Object.freeze(['preset', 'fadeStart', 'fadeEnd', 'cullMargin', 'ditherStrength', 'ditherScale', 'name']);
export const LOD_UNIFORM_NAMES = Object.freeze(['uLodParams', 'uLodParams2']);
export const LOD_SHADER_SOURCES = Object.freeze({
  vertexPars: 'uniform vec4 uLodParams;\nvarying float v49LodFade;',
  vertexMain: [
    'vec4 v49LodW = vec4( transformed, 1.0 );',
    '#ifdef USE_INSTANCING',
    '  v49LodW = instanceMatrix * v49LodW;',
    '#endif',
    'v49LodW = modelMatrix * v49LodW;',
    'float v49LodDist = distance( v49LodW.xyz, cameraPosition );',
    'v49LodFade = 1.0 - smoothstep( max( uLodParams.x, 0.001 ), max( uLodParams.y, uLodParams.x + 0.001 ), v49LodDist );',
  ].join('\n'),
  fragmentPars: 'uniform vec4 uLodParams;\nuniform vec4 uLodParams2;\nvarying float v49LodFade;',
  fragmentInject: [
    'if ( uLodParams2.x > 0.5 ) {',
    '  float v49LodHashV = fract( 52.9829189 * fract( dot( gl_FragCoord.xy * max( uLodParams.w, 0.01 ), vec2( 0.06711056, 0.00583715 ) ) ) );',
    '  float v49LodThr = v49LodHashV * clamp( uLodParams.z, 0.0, 1.0 );',
    '  if ( clamp( v49LodFade, 0.0, 1.0 ) < v49LodThr ) discard;',
    '}',
  ].join('\n'),
  programKey: 'v49-distance-fade-lod-1',
});
const LOD_PATCH_KEY = 'v49_distance_fade_lod_v1';

export function injectLodVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectLodVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49LodFade') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectLodVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectLodVertex: #include <project_vertex> 앵커가 없습니다');
  return src
    .replace('#include <common>', '#include <common>\n' + LOD_SHADER_SOURCES.vertexPars)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + LOD_SHADER_SOURCES.vertexMain);
}
export function injectLodFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectLodFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('v49LodFade') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectLodFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <clipping_planes_fragment>') < 0) throw new Error('injectLodFragment: #include <clipping_planes_fragment> 앵커가 없습니다');
  return src
    .replace('#include <common>', '#include <common>\n' + LOD_SHADER_SOURCES.fragmentPars)
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + LOD_SHADER_SOURCES.fragmentInject);
}

/** ③ 옵션 정규화 — fail-closed. */
export function normalizeLodOptions(opts) {
  const label = 'lod';
  const input = assertOptionKeys(opts, LOD_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? LOD_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(LOD_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = LOD_PRESETS[presetName];
  const pick = (key) => readNumRange(input[key] === undefined ? preset[key] : input[key], LOD_RANGES[key], key, label);
  const o = {
    preset: presetName, fadeStart: pick('fadeStart'), fadeEnd: pick('fadeEnd'), cullMargin: pick('cullMargin'),
    ditherStrength: pick('ditherStrength'), ditherScale: pick('ditherScale'), name: readName(input.name, LOD_DEFAULTS.name, label),
  };
  if (!(o.fadeStart < o.fadeEnd)) throw new RangeError(label + ': fadeStart 는 fadeEnd 보다 작아야 합니다');
  return Object.freeze(o);
}

/* ── ③ CPU 미러 ── */
export function lodFadeCPU(dist, opt) {
  return 1 - sstep(opt.fadeStart, opt.fadeEnd, Math.max(dist, 0));
}
export function lodHashCPU(px, py, ditherScale) {
  const s = ditherScale === undefined ? 1 : ditherScale;
  return fract(52.9829189 * fract(px * s * 0.06711056 + py * s * 0.00583715));
}
export function lodDiscardCPU(px, py, fade, opt) {
  const hash = lodHashCPU(px, py, opt.ditherScale);
  const threshold = hash * clamp(opt.ditherStrength, 0, 1);
  const fadeC = clamp(fade, 0, 1);
  return Object.freeze({ hash, threshold, fade: fadeC, discard: fadeC < threshold });
}
export function lodChooseLevelCPU(dist, levels) {
  if (!Array.isArray(levels) || !levels.length) return -1;
  for (let i = 0; i < levels.length; i += 1) {
    if (dist <= levels[i].maxDistance) return i;
  }
  return -1;
}
export function lodEvaluateCPU(dist, opt, cullDistance) {
  const fade = lodFadeCPU(dist, opt);
  const cull = cullDistance === undefined ? opt.fadeEnd + opt.cullMargin : cullDistance;
  return Object.freeze({ dist, fade, cullDistance: cull, visible: dist <= cull });
}

/* ════════════════════════════════════════════════════════════════════════
   ③ 생성기 — createDistanceFadeLOD(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createDistanceFadeLOD(THREE, opts) {
  const label = 'darkchoco_surface_shadow_lod_v49.createDistanceFadeLOD';
  assertThree(THREE, ['Vector4', 'Vector3', 'MeshStandardMaterial'], label);
  const o = normalizeLodOptions(opts);
  const U = {
    uLodParams: { value: new THREE.Vector4(o.fadeStart, o.fadeEnd, o.ditherStrength, o.ditherScale) },
    uLodParams2: { value: new THREE.Vector4(1, 0, 0, 0) }, // x = enabled
  };
  const state = { preset: o.preset, cullMargin: o.cullMargin, enabled: true, name: o.name };
  let disposed = false;
  let report = null;
  let updateCount = 0;
  const entries = new Map(); // object → { object, cullDistance, cullExplicit, cullMargin, levels, levelIndex, dist, materials: [] }
  const matRefs = new Map(); // material → ref count (등록 객체들이 공유하는 패치 재질)
  const tmpCam = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();

  const kit = createPatchKit({
    uniforms: U, uniformNames: LOD_UNIFORM_NAMES, patchKey: LOD_PATCH_KEY, shaderFlag: '__v49LodPatchId',
    isSupported: isSupportedLodMaterial,
    injectVertex: injectLodVertex, injectFragment: injectLodFragment,
  });

  function collectMaterials(target, out) {
    if (!target) return out;
    if (target.isMaterial) { out.push(target); return out; }
    if (target.isObject3D && typeof target.traverse === 'function') {
      target.traverse((node) => {
        if (!node || !node.material) return;
        if (Array.isArray(node.material)) { for (const m of node.material) out.push(m); } else out.push(node.material);
      });
    }
    return out;
  }
  function validateRegisterOpts(regOpts) {
    if (regOpts === undefined || regOpts === null) return { levels: null, cullDistance: null, cullMargin: null };
    if (!isPlainObject(regOpts)) throw new TypeError(label + ': register 옵션은 객체여야 합니다');
    const allowed = ['cullDistance', 'cullMargin', 'levels'];
    for (const k of Object.keys(regOpts)) if (allowed.indexOf(k) < 0) throw new TypeError(label + ': register 알 수 없는 옵션 ' + k);
    const out = { levels: null, cullDistance: null, cullMargin: null };
    if (regOpts.cullMargin !== undefined) out.cullMargin = readNumRange(regOpts.cullMargin, LOD_RANGES.cullMargin, 'cullMargin', label);
    if (regOpts.cullDistance !== undefined) {
      if (!isFiniteNum(regOpts.cullDistance) || regOpts.cullDistance <= 0) throw new RangeError(label + ': cullDistance 는 양수여야 합니다');
      out.cullDistance = regOpts.cullDistance;
    }
    if (regOpts.levels !== undefined) {
      if (!Array.isArray(regOpts.levels) || !regOpts.levels.length) throw new TypeError(label + ': levels 는 비어 있지 않은 배열이어야 합니다');
      const levels = regOpts.levels.map((lv, i) => {
        if (!isPlainObject(lv)) throw new TypeError(label + ': levels[' + i + '] 는 객체여야 합니다');
        for (const k of Object.keys(lv)) if (k !== 'object' && k !== 'maxDistance') throw new TypeError(label + ': levels[' + i + '] 알 수 없는 키 ' + k);
        if (!lv.object || lv.object.isObject3D !== true) throw new TypeError(label + ': levels[' + i + '].object 는 Object3D 여야 합니다');
        if (!isFiniteNum(lv.maxDistance) || lv.maxDistance <= 0) throw new RangeError(label + ': levels[' + i + '].maxDistance 는 양수여야 합니다');
        return { object: lv.object, maxDistance: lv.maxDistance };
      });
      levels.sort((a, b) => a.maxDistance - b.maxDistance);
      out.levels = levels;
    }
    return out;
  }
  function registerOne(obj, regOpts) {
    if (!obj || obj.isObject3D !== true) return false;
    if (entries.has(obj)) return false;
    const ro = validateRegisterOpts(regOpts);
    const entry = {
      object: obj, cullExplicit: ro.cullDistance !== null, cullMargin: ro.cullMargin === null ? null : ro.cullMargin,
      cullDistance: 0, levels: ro.levels, levelIndex: 0, dist: 0, materials: [], originalVisible: obj.visible === true,
    };
    entry.cullDistance = ro.cullDistance !== null ? ro.cullDistance : U.uLodParams.value.y + (ro.cullMargin === null ? state.cullMargin : ro.cullMargin);
    if (ro.levels) {
      entry.levels.forEach((lv) => { lv.originalVisible = lv.object.visible === true; });
    } else {
      const mats = collectMaterials(obj, []);
      // entry.materials 에는 ref count 를 올린 재질을 그대로 보관(중복 포함) — unregister 시 하나씩 감소.
      for (const m of mats) {
        if (!isSupportedLodMaterial(m)) continue;
        kit.patchMaterial(m);
        matRefs.set(m, (matRefs.get(m) || 0) + 1);
        entry.materials.push(m);
      }
    }
    entries.set(obj, entry);
    return true;
  }
  function register(target, regOpts) {
    if (disposed || !target) return 0;
    if (Array.isArray(target)) {
      let added = 0;
      for (const t of target) if (registerOne(t, regOpts)) added += 1;
      return added;
    }
    return registerOne(target, regOpts) ? 1 : 0;
  }
  function releaseMaterials(entry) {
    for (const m of entry.materials) {
      const n = matRefs.get(m) || 0;
      if (n <= 1) { matRefs.delete(m); kit.unpatchMaterial(m); }
      else matRefs.set(m, n - 1);
    }
    entry.materials = [];
  }
  function unregisterOne(obj) {
    const entry = entries.get(obj);
    if (!entry) return false;
    if (entry.levels) {
      for (const lv of entry.levels) lv.object.visible = lv.originalVisible;
    } else {
      obj.visible = entry.originalVisible;
      releaseMaterials(entry);
    }
    entries.delete(obj);
    return true;
  }
  function unregister(target) {
    if (!target) return 0;
    if (Array.isArray(target)) {
      let removed = 0;
      for (const t of target) if (unregisterOne(t)) removed += 1;
      return removed;
    }
    return unregisterOne(target) ? 1 : 0;
  }
  function clear() {
    let removed = 0;
    for (const obj of Array.from(entries.keys())) if (unregisterOne(obj)) removed += 1;
    return removed;
  }
  function refreshEntryCull(entry) {
    if (entry.cullExplicit) return;
    const margin = entry.cullMargin === null ? state.cullMargin : entry.cullMargin;
    entry.cullDistance = U.uLodParams.value.y + margin;
  }
  /** 카메라 거리 갱신 — 제로 할당 · { updated, visible, hidden, culled, levels } 반환. */
  function update(camera) {
    if (disposed || !camera || typeof camera.getWorldPosition !== 'function') return Object.freeze({ updated: 0, visible: 0, hidden: 0, culled: 0, levels: 0 });
    camera.getWorldPosition(tmpCam);
    let visibleCount = 0; let hiddenCount = 0; let culled = 0; let levelSwitches = 0;
    for (const entry of entries.values()) {
      entry.object.getWorldPosition(tmpPos);
      const dist = tmpPos.distanceTo(tmpCam);
      entry.dist = dist;
      if (entry.levels) {
        const want = lodChooseLevelCPU(dist, entry.levels);
        if (want !== entry.levelIndex) levelSwitches += 1;
        entry.levelIndex = want;
        for (let i = 0; i < entry.levels.length; i += 1) entry.levels[i].object.visible = (i === want);
        if (want >= 0) visibleCount += 1; else { hiddenCount += 1; culled += 1; }
      } else {
        const vis = dist <= entry.cullDistance;
        entry.object.visible = vis;
        if (vis) visibleCount += 1; else { hiddenCount += 1; culled += 1; }
      }
    }
    updateCount += 1;
    return Object.freeze({ updated: entries.size, visible: visibleCount, hidden: hiddenCount, culled, levels: levelSwitches });
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }
  function setPreset(name) {
    if (disposed || typeof name !== 'string' || !hasOwn(LOD_PRESETS, name)) return state.preset;
    const p = LOD_PRESETS[name];
    U.uLodParams.value.set(p.fadeStart, p.fadeEnd, p.ditherStrength, p.ditherScale);
    state.preset = name;
    state.cullMargin = p.cullMargin;
    for (const entry of entries.values()) refreshEntryCull(entry);
    return state.preset;
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  function setFadeStart(v) {
    if (disposed || !isFiniteNum(v)) return U.uLodParams.value.x;
    const val = clamp(v, LOD_RANGES.fadeStart[0], LOD_RANGES.fadeStart[1]);
    U.uLodParams.value.x = Math.min(val, U.uLodParams.value.y - 0.01);
    return U.uLodParams.value.x;
  }
  function setFadeEnd(v) {
    if (disposed || !isFiniteNum(v)) return U.uLodParams.value.y;
    const val = clamp(v, LOD_RANGES.fadeEnd[0], LOD_RANGES.fadeEnd[1]);
    U.uLodParams.value.y = Math.max(val, U.uLodParams.value.x + 0.01);
    for (const entry of entries.values()) refreshEntryCull(entry);
    return U.uLodParams.value.y;
  }
  const setDitherStrength = (v) => setVec4Comp(U.uLodParams, 2, v, LOD_RANGES.ditherStrength);
  const setDitherScale = (v) => setVec4Comp(U.uLodParams, 3, v, LOD_RANGES.ditherScale);
  function setCullMargin(v) {
    if (disposed || !isFiniteNum(v)) return state.cullMargin;
    state.cullMargin = clamp(v, LOD_RANGES.cullMargin[0], LOD_RANGES.cullMargin[1]);
    for (const entry of entries.values()) refreshEntryCull(entry);
    return state.cullMargin;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uLodParams2.value.x = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function getState() {
    let visible = 0; let hidden = 0;
    for (const entry of entries.values()) {
      if (entry.levels) { if (entry.levelIndex >= 0) visible += 1; else hidden += 1; }
      else if (entry.object.visible) visible += 1; else hidden += 1;
    }
    return Object.freeze({
      preset: state.preset,
      fadeStart: U.uLodParams.value.x, fadeEnd: U.uLodParams.value.y, ditherStrength: U.uLodParams.value.z, ditherScale: U.uLodParams.value.w,
      cullMargin: state.cullMargin, enabled: state.enabled,
      registered: entries.size, visible, hidden, updates: updateCount, attached: kit.attachedCount, compiled: kit.compiledCount, disposed, name: state.name,
    });
  }
  function getStats() {
    let visible = 0; let hidden = 0;
    for (const entry of entries.values()) {
      if (entry.levels) { if (entry.levelIndex >= 0) visible += 1; else hidden += 1; }
      else if (entry.object.visible) visible += 1; else hidden += 1;
    }
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, textures: 0, geometries: 0, mappedUniforms: LOD_UNIFORM_NAMES.length,
      registeredObjects: entries.size, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount,
      visible, hidden, updates: updateCount, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let entriesRemoved = 0; let errors = 0;
    try {
      for (const obj of Array.from(entries.keys())) { if (unregisterOne(obj)) entriesRemoved += 1; }
      materials = kit.records.size; kit.removeAll(); matRefs.clear();
    } catch (e) { errors += 1; }
    state.enabled = false;
    U.uLodParams2.value.x = 0;
    report = Object.freeze({ disposed: true, entries: entriesRemoved, materials, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'distance_fade_lod', name: o.name, uniforms: U,
    register, unregister, clear, update, createMaterial,
    setPreset, setFadeStart, setFadeEnd, setCullMargin, setDitherStrength, setDitherScale, setEnabled,
    getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const WoodRoofFabricMicroV49 = Object.freeze({
  id: 'WoodRoofFabricMicroV49', create: createSurfaceMicroDetail,
  defaults: SURFACE_DEFAULTS, ranges: SURFACE_RANGES, presets: SURFACE_PRESETS,
  uniformNames: SURFACE_UNIFORM_NAMES, shaderSources: SURFACE_SHADER_SOURCES,
  programKey: 'v49-surface-micro-detail-1', patchKey: SURFACE_PATCH_KEY,
});
export const SoftShadowPenumbraV49 = Object.freeze({
  id: 'SoftShadowPenumbraV49', create: createSoftShadowPenumbra,
  defaults: SHADOW_DEFAULTS, ranges: SHADOW_RANGES, presets: SHADOW_PRESETS,
  uniformNames: SHADOW_UNIFORM_NAMES, shaderSources: SHADOW_SHADER_SOURCES, taps: SHADOW_TAPS,
  programKey: 'v49-soft-shadow-penumbra-1', patchKey: SHADOW_PATCH_KEY,
});
export const DistanceFadeLODV49 = Object.freeze({
  id: 'DistanceFadeLODV49', create: createDistanceFadeLOD,
  defaults: LOD_DEFAULTS, ranges: LOD_RANGES, presets: LOD_PRESETS,
  uniformNames: LOD_UNIFORM_NAMES, shaderSources: LOD_SHADER_SOURCES,
  programKey: 'v49-distance-fade-lod-1', patchKey: LOD_PATCH_KEY,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION,
  SURFACE_PRESETS, SURFACE_DEFAULTS, SURFACE_RANGES, SURFACE_UNIFORM_NAMES, SURFACE_SHADER_SOURCES,
  SHADOW_PRESETS, SHADOW_DEFAULTS, SHADOW_RANGES, SHADOW_UNIFORM_NAMES, SHADOW_TAPS, SHADOW_SHADER_SOURCES,
  LOD_PRESETS, LOD_DEFAULTS, LOD_RANGES, LOD_UNIFORM_NAMES, LOD_SHADER_SOURCES,
  WoodRoofFabricMicroV49, SoftShadowPenumbraV49, DistanceFadeLODV49,
  createSurfaceMicroDetail, createSoftShadowPenumbra, createDistanceFadeLOD,
  normalizeSurfaceOptions, normalizeShadowOptions, normalizeLodOptions,
  injectSurfaceVertex, injectSurfaceFragment, injectShadowVertex, injectShadowFragment, wrapShadowChunk,
  injectLodVertex, injectLodFragment,
  surfaceHashCPU, surfaceNoiseCPU, surfaceFbmCPU, surfaceProjectCPU, surfacePatternCPU, surfaceDetailCPU, surfaceGrazingGateCPU, surfaceBumpCPU, surfaceRimCPU,
  softShadowHashCPU, poissonDiskCPU, shadowFadeCPU, shadowPenumbraCPU,
  lodFadeCPU, lodHashCPU, lodDiscardCPU, lodChooseLevelCPU, lodEvaluateCPU,
});
export default DEFAULT_EXPORT;
