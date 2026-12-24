// darkchoco_painterly_bevel_fxaa_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.9 (차기 11탄)
//   「모서리 곡률 베벨 & 부드러운 엣지 림 · 감성적 회화 화법 색온도/LUT · 모바일 초경량 FXAA 3.11 + 미세 적응형 선명화」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~10탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0 · Math.random 없음 · DOM 없음 · 결정론.
//  · ①·② 는 렌더타깃/HalfFloat 없이 onBeforeCompile 인플레이스 패치(추가 드로우콜 0 · 텍스처 0 · 라이트 0).
//  · ③ 만 RenderTarget 1장(기본 UnsignedByte · halfFloat:true 옵션 시 HalfFloatType)을 사용한다.
//
//  ■ ① EdgeBevelSoftenerV49 — createEdgeBevelSoftener(THREE, opts) — 모서리 곡률 베벨 & 부드러운 엣지 림
//    · 건물·성벽·기둥의 90° 직각 모서리가 딱딱해 보이지 않도록, MeshStandardMaterial / MeshPhysicalMaterial 에
//      onBeforeCompile 인플레이스 패치(드로우콜 추가 0 · 지오메트리 추가 0 · 텍스처 0)로 적용한다.
//    · 프래그먼트 `#include <output_fragment>` 뒤에서 두 가지 곡률 원천을 합쳐 «모서리 마스크» 를 만든다.
//        (a) 화면 공간 노멀 미분(dFdx/dFdy): curv = |dFdx(N)| + |dFdy(N)| → edgeCurv = 1 − exp(−max(curv − threshold, 0) · edgeGain)
//            — 곡면(기둥·둥근 아치·구체)과, 쿼드 파생이 삼각형 경계를 넘는 GPU 의 90° 경계에서 동작.
//        (b) 로컬 공간 바운딩 박스 모서리 베벨: attach(mesh|group) 가 각 메시의 geometry.boundingBox 반치수를
//            mesh.onBeforeRender 로 uBevelBox(uBevelBoxCenter) 에 넘겨, 직각 박스 메시의 모든 모서리에서
//            «둥근 모서리 밴드»(두 번째로 가까운 면 거리 → 1 − smoothstep(0, bevelWidth, d))를 만든다.
//            — 파생이 삼각형 안에서만 계산되는 렌더러(소프트웨어·일부 타일 GPU)에서도 직각 모서리가 둥글게 빛을 받는다.
//        - edge = max(edgeCurv, boxEdge) · 미분 그래디언트 방향으로 노멀을 구부린 «베벨 노멀»(N_b = normalize(N − t · bend · edge))로
//          모서리 하이라이트(키라이트 스펙큘러 + 프레넬 림 + 랩)를 계산한다.
//        - 모서리 밴드에 부드러운 쿨 필(soft lift)과 초미세 디더를 더해 경계가 딱딱하지 않게 «미세 소프트닝» 한다.
//        - breathAmount 로 모서리 하이라이트가 은은히 숨 쉬는 톤 애니메이션(update/seek 결정론).
//      을 gl_FragColor.rgb 에 가산한다(톤매핑 전 선형 공간 · 실제 라이트 추가 0).
//    · 프리셋 stone(성벽·석조) · plaster(회벽·가옥) · iron(대장간 철물·기둥) · lightDir 은 월드 공간 분석적 키 라이트 방향.
//    · 앵커: 버텍스 `#include <common>` · `#include <project_vertex>`, 프래그먼트 `#include <common>` · `#include <output_fragment>`.
//    · 옵션(fail-closed): preset · edgeGain · edgeThreshold · bevelBend · softness · intensity · specPower · rimPower ·
//      wrapAmount · breathAmount · breathSpeed · ditherStrength · bevelWidth · lightDir · color · softColor · name.
//    · 런타임: attach(mesh|material|group) · detach(target) · createMaterial(params) · setPreset · setLightDir · setEdgeGain ·
//      setEdgeThreshold · setBevelBend · setSoftness · setIntensity · setSpecPower · setRimPower · setWrapAmount ·
//      setBreathAmount · setBreathSpeed · setDitherStrength · setBevelWidth · setColor · setSoftColor · setEnabled ·
//      update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeBevelOptions · bevelSampleCPU · bevelApplyCPU · injectBevelVertex · injectBevelFragment.
//
//  ■ ② PainterlyToneColorV49 — createPainterlyToneColor(THREE, opts) — 감성적 회화 화법 색온도·LUT 패치
//    · 오브젝트 재질의 MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 인플레이스 패치(드로우콜 추가 0 · 텍스처 0).
//    · 버텍스가 월드 위치(v49ToneWP · INSTANCING 반영)를 넘기고, 프래그먼트 `#include <output_fragment>` 뒤에서
//        - 채도 절제: 루마 기준으로 색을 모아(saturation<1) 눈 편한 자연 톤으로
//        - 부드러운 S 커브 대비: luma 의 smoothstep 커브를 contrast 만큼 섞어 계조를 정돈
//        - 온도 대비: 웜 키라이트 하이라이트(hi = smoothstep(pivot, min(pivot·1.4, 1), luma)) × 쿨 섀도우(sh = 1 − smoothstep(0, pivot, luma))
//        - 샴페인 골드·호박빛 감성 베일: 스크린 블렌드처럼 부드럽게 스며드는 veil + 저주파 공간 변조(pulse · 뭉침 방지)
//        - 하이라이트 롤오프: 밝은 영역이 뭉개지지 않게 부드러운 숄더
//        - 섀도우 리프트 + 초미세 디더: 쿨 그림자 공기감 · 색 계단/뭉침 방지
//      을 적용한다(톤매핑 전 선형 공간 · 하이라이트/섀도우 마스크는 선형 루마의 pivot 기준: hi = smoothstep(pivot, min(pivot·2.6, 1), luma)).
//    · 프리셋 dawn(새벽 로즈골드×라벤더) · dusk(석양 앰버×바이올렛) · amber_hearth(화로 호박빛×틸) · misty_arden(안개 아르덴).
//    · 앵커: 버텍스 `#include <common>` · `#include <project_vertex>`, 프래그먼트 `#include <common>` · `#include <output_fragment>`.
//    · 옵션(fail-closed): preset · saturation · contrast · warmStrength · coolStrength · veilStrength · shadowLift · pivot ·
//      highlightRolloff · ditherStrength · pulseAmount · pulseSpeed · warmColor · coolColor · veilColor · name.
//    · 런타임: attach · detach · createMaterial · setPreset · setSaturation · setContrast · setWarmStrength · setCoolStrength ·
//      setVeilStrength · setShadowLift · setPivot · setHighlightRolloff · setDitherStrength · setPulseAmount · setPulseSpeed ·
//      setWarmColor · setCoolColor · setVeilColor · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizePainterlyOptions · painterlySampleCPU · painterlyGradeCPU · injectToneVertex · injectToneFragment.
//
//  ■ ③ MobileLiteFXAAV49 — createMobileLiteFXAA(THREE, opts) — 모바일 초경량 안티앨리어싱 & 미세 적응형 선명화
//    · 후처리 블룸 사용 시 꺼지는 기본 MSAA 를 대체해, 발열 없이 대각선 지붕·성곽 첨탑·캐릭터 외곽선의 네모 계단을
//      부드럽게 깎는 1패스 초경량 FXAA 3.11 + 미세 적응형 선명화 셰이더(전체화면 쿼드 1드로우콜 · RenderTarget 1장).
//    · RenderTarget 은 기본 UnsignedByteType(RGBAFormat · LinearFilter · 스텐실 없음) · halfFloat:true 옵션 시에만 HalfFloatType.
//    · 셰이더:
//        - 4 모서리 + 중심 루마로 대각선 계단 방향(dir) 탐지 · 저대비 평면은 조기 종료(발열 절감)
//        - FXAA 3.11 코어: dirReduce · spanMax 클램프 · rgbA/rgbB 블렌드 + lumaB 구간 판정 · subpix 저대비 안티앨리어싱
//        - FXAA 후 4-탭 크로스 미세 적응형 선명화: |루마 델타| 적응(adaptFloor→1) · sharpClamp 로 헤일로 억제
//        - `#include <encodings_fragment>` 로 선형 RT → 화면 출력 인코딩(직접 렌더와 같은 색 파이프라인)
//    · render(renderer, scene, camera): 씬 → RT(1패스) → 전체화면 쿼드로 현재 뷰포트/렌더타깃에 출력(호출자 viewport/scissor 보존).
//      enabled=false 이면 FXAA 없이 씬을 직접 렌더.
//      레거시 색관리(THREE.ColorManagement.legacyMode)에서는 직접 렌더의 배경(클리어 컬러)이 sRGB 인코딩되지 않으므로,
//      RT 패스 동안만 scene.background(또는 clearColor) 를 선형으로 바꿔 quad 의 sRGB 출력과 배경이 정확히 맞도록 한다.
//    · present(renderer): 이미 렌더된 RT 텍스처를 전체화면 쿼드로 현재 타깃에 출력.
//    · 프리셋 balanced(기본 균형) · crisp(첨탑·외곽선 선명) · mobile(초경량 저발열).
//    · 옵션(fail-closed): preset · edgeThreshold · edgeThresholdMin · subpix · spanMax · sharpness · sharpClamp · sharpThreshold ·
//      sharpRadius · adaptFloor · maxBlend · halfFloat · width · height · name.
//    · 런타임: render · present · setSize · setPreset · setEdgeThreshold · setEdgeThresholdMin · setSubpix · setSpanMax ·
//      setSharpness · setSharpClamp · setSharpThreshold · setSharpRadius · setAdaptFloor · setMaxBlend · setEnabled ·
//      getState · getStats · stats · dispose(멱등 · RT/지오/재질/텍스처 해제).
//    · 순수 함수: normalizeFXAAOptions · fxaaLumaCPU · fxaaShouldBlendCPU · fxaaDetectCPU · fxaaSmoothCPU · fxaaChooseCPU · fxaaSharpenCPU.
//
//  · 생성 옵션·구조 입력은 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프.
//  · 검증: qa/test_darkchoco_v49_part11.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part11_preview.html + qa/smoke_darkchoco_v49_part11.py (Playwright WebGL2 1920×1080 실렌더 시트)
//          → /workspace/downloads/darkchoco-v49-part11.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_painterly_bevel_fxaa_v49';
export const MODULE_VERSION = '49.9.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const LUMA_REC709 = Object.freeze([0.2126, 0.7152, 0.0722]);
const LUMA_FXAA = Object.freeze([0.299, 0.587, 0.114]);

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
/** 결정론 정수 해시 [0,1) — 정수 좌표 + 정수 시드. */
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** vector helpers (CPU 미러용, 배열 [x,y,z]) */
function vnorm(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
}
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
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
   공용 onBeforeCompile 패치 키트 — Standard/PhysicalMaterial 인플레이스 패치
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
function createPatchKit(cfg) {
  const records = new Map(); // material → { onBeforeCompile, customProgramCacheKey }
  let patchSeq = 0;
  let compileCount = 0;
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupportedStandardMaterial(mat)) return false;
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
   ■ ① EdgeBevelSoftenerV49 — 모서리 곡률 베벨 & 부드러운 엣지 림
   ════════════════════════════════════════════════════════════════════════ */
const RAW_BEVEL_PRESETS = {
  stone: {
    edgeGain: 6.5, edgeThreshold: 0.03, bevelBend: 0.55, softness: 0.65, intensity: 1.15, specPower: 20, rimPower: 2.6,
    wrapAmount: 0.6, breathAmount: 0.06, breathSpeed: 1.3, ditherStrength: 0.02, bevelWidth: 0.085,
    lightDir: [0.420568, 0.720974, 0.550744], color: '#ffe6bd', softColor: '#aebfd8',
  },
  plaster: {
    edgeGain: 4.5, edgeThreshold: 0.02, bevelBend: 0.65, softness: 0.95, intensity: 0.85, specPower: 10, rimPower: 2.1,
    wrapAmount: 0.75, breathAmount: 0.05, breathSpeed: 1.1, ditherStrength: 0.02, bevelWidth: 0.11,
    lightDir: [0.339915, 0.67983, 0.649838], color: '#fff2d9', softColor: '#c6d2e2',
  },
  iron: {
    edgeGain: 9.0, edgeThreshold: 0.04, bevelBend: 0.45, softness: 0.45, intensity: 1.65, specPower: 30, rimPower: 3.2,
    wrapAmount: 0.45, breathAmount: 0.08, breathSpeed: 1.5, ditherStrength: 0.025, bevelWidth: 0.065,
    lightDir: [0.480264, 0.740407, 0.470259], color: '#ffe0ad', softColor: '#93a9cf',
  },
};
/** 프리셋 — stone(성벽·석조) · plaster(회벽·가옥) · iron(대장간 철물·기둥). */
export const BEVEL_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_BEVEL_PRESETS).map(([k, v]) => [
  k, Object.freeze(Object.assign({}, v, { lightDir: Object.freeze(vnorm(v.lightDir)) })),
])));
export const BEVEL_DEFAULTS = Object.freeze(Object.assign({ preset: 'stone' }, BEVEL_PRESETS.stone, { name: 'v49_edge_bevel' }));
export const BEVEL_RANGES = Object.freeze({
  edgeGain: Object.freeze([0.5, 30]), edgeThreshold: Object.freeze([0, 0.5]), bevelBend: Object.freeze([0, 1.5]),
  softness: Object.freeze([0, 2]), intensity: Object.freeze([0, 4]), specPower: Object.freeze([1, 64]),
  rimPower: Object.freeze([0.5, 8]), wrapAmount: Object.freeze([0, 1]), breathAmount: Object.freeze([0, 0.5]),
  breathSpeed: Object.freeze([0, 6]), ditherStrength: Object.freeze([0, 0.05]), bevelWidth: Object.freeze([0, 1]),
});
const BEVEL_OPTION_KEYS = Object.freeze([
  'preset', 'edgeGain', 'edgeThreshold', 'bevelBend', 'softness', 'intensity', 'specPower', 'rimPower',
  'wrapAmount', 'breathAmount', 'breathSpeed', 'ditherStrength', 'bevelWidth', 'lightDir', 'color', 'softColor', 'name',
]);
export const BEVEL_UNIFORM_NAMES = Object.freeze([
  'uBevelLightDir', 'uBevelColor', 'uBevelSoftColor', 'uBevelBox', 'uBevelBoxCenter',
  'uBevelParams', 'uBevelParams2', 'uBevelParams3', 'uBevelTime',
]);

export const BEVEL_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'uniform vec3 uBevelLightDir;',
    'varying vec3 v49BevelLView;',
    'varying vec3 v49BevelLocal;',
  ].join('\n'),
  vertexMain: [
    'v49BevelLView = normalize( ( viewMatrix * vec4( uBevelLightDir, 0.0 ) ).xyz );',
    'v49BevelLocal = position;',
  ].join('\n'),
  fragmentPars: [
    'uniform vec3 uBevelColor;',
    'uniform vec3 uBevelSoftColor;',
    'uniform vec4 uBevelBox;',       // (halfX, halfY, halfZ, bevelWidth) — 로컬 바운딩 박스 모서리 베벨
    'uniform vec3 uBevelBoxCenter;',
    'uniform vec4 uBevelParams;',   // (edgeGain, edgeThreshold, bevelBend, softness)
    'uniform vec4 uBevelParams2;',  // (intensity, specPower, rimPower, wrapAmount)
    'uniform vec4 uBevelParams3;',  // (breathAmount, breathSpeed, ditherStrength, enabled)
    'uniform float uBevelTime;',
    'varying vec3 v49BevelLView;',
    'varying vec3 v49BevelLocal;',
  ].join('\n'),
  fragmentInject: [
    '{',
    '  if ( uBevelParams3.w > 0.5 ) {',
    '    vec3 v49BN = normalize( normal );',
    '    vec3 v49BV = normalize( vViewPosition );',
    '    vec3 v49BL = normalize( v49BevelLView );',
    '    vec3 v49BdX = dFdx( v49BN );',
    '    vec3 v49BdY = dFdy( v49BN );',
    '    float v49Bcurv = length( v49BdX ) + length( v49BdY );',
    '    float v49BedgeCurv = 1.0 - exp( -max( v49Bcurv - uBevelParams.y, 0.0 ) * uBevelParams.x );',
    '    float v49BboxEdge = 0.0;',
    '    if ( uBevelBox.x > 0.0001 && uBevelBox.w > 0.0 ) {',
    '      vec3 v49Bbd = max( uBevelBox.xyz - abs( v49BevelLocal - uBevelBoxCenter ), 0.0 );',
    '      float v49Bmn = min( v49Bbd.x, min( v49Bbd.y, v49Bbd.z ) );',
    '      float v49Bmx = max( v49Bbd.x, max( v49Bbd.y, v49Bbd.z ) );',
    '      float v49Bsecond = v49Bbd.x + v49Bbd.y + v49Bbd.z - v49Bmn - v49Bmx;',
    '      if ( v49Bmn < 0.02 ) { v49BboxEdge = 1.0 - smoothstep( 0.0, uBevelBox.w, v49Bsecond ); }',
    '    }',
    '    float v49Bedge = clamp( max( v49BedgeCurv, v49BboxEdge ), 0.0, 1.0 );',
    '    vec3 v49Bgrad = v49BdX * 0.6 + v49BdY * 0.8;',
    '    float v49Bgl = length( v49Bgrad );',
    '    vec3 v49Bt = v49Bgl > 1e-4 ? v49Bgrad / v49Bgl : vec3( 0.0, 0.0, 0.0 );',
    '    v49Bt = v49Bt - v49BN * dot( v49Bt, v49BN );',
    '    float v49Btl = length( v49Bt );',
    '    if ( v49Btl > 1e-4 ) { v49Bt = v49Bt / v49Btl; }',
    '    vec3 v49Bnb = normalize( v49BN - v49Bt * ( uBevelParams.z * v49Bedge ) );',
    '    vec3 v49BH = normalize( v49BL + v49BV );',
    '    float v49Bspec = pow( max( dot( v49Bnb, v49BH ), 0.0 ), max( uBevelParams2.y, 1.0 ) );',
    '    float v49Brim = pow( 1.0 - clamp( dot( v49Bnb, v49BV ), 0.0, 1.0 ), max( uBevelParams2.z, 0.1 ) );',
    '    float v49Bndl = clamp( dot( v49BN, v49BL ), 0.0, 1.0 );',
    '    float v49Bwrap = pow( clamp( dot( v49BN, v49BL ) * 0.5 + 0.5, 0.0, 1.0 ), 2.0 );',
    '    float v49Bbreath = 1.0 + uBevelParams3.x * sin( uBevelTime * uBevelParams3.y + dot( v49BN, vec3( 1.7, 2.3, 3.1 ) ) );',
    '    float v49Bhi = v49Bedge * ( ( v49Bspec * 0.6 + v49Brim * 0.45 + 0.1 * v49Bwrap ) * ( 0.45 + 0.55 * v49Bndl ) );',
    '    vec3 v49Badd = uBevelColor * ( v49Bhi * uBevelParams2.x * v49Bbreath );',
    '    float v49Bsoft = v49Bedge * uBevelParams.w * ( 0.3 + 0.7 * v49Bwrap ) * uBevelParams2.w;',
    '    v49Badd += uBevelSoftColor * ( v49Bsoft * 0.32 * v49Bbreath );',
    '    float v49Bdith = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;',
    '    v49Badd += uBevelColor * ( v49Bdith * uBevelParams3.z * v49Bedge );',
    '    gl_FragColor.rgb += v49Badd;',
    '  }',
    '}',
  ].join('\n'),
  programKey: 'v49-edge-bevel-softener-1',
});
const BEVEL_PATCH_KEY = 'v49_edge_bevel_softener_v1';

export function injectBevelVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectBevelVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49BevelLView') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectBevelVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectBevelVertex: #include <project_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + BEVEL_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <project_vertex>', '#include <project_vertex>\n' + BEVEL_SHADER_SOURCES.vertexMain);
  return out;
}
export function injectBevelFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectBevelFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uBevelSoftColor') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectBevelFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <output_fragment>') < 0) throw new Error('injectBevelFragment: #include <output_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + BEVEL_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + BEVEL_SHADER_SOURCES.fragmentInject);
  return out;
}

export function normalizeBevelOptions(opts) {
  const label = 'normalizeBevelOptions';
  const o = assertOptionKeys(opts, BEVEL_OPTION_KEYS, label);
  let preset = BEVEL_DEFAULTS.preset;
  if (o.preset !== undefined) {
    if (typeof o.preset !== 'string' || !hasOwn(BEVEL_PRESETS, o.preset)) throw new TypeError(label + ': preset 은 stone|plaster|iron 중 하나여야 합니다');
    preset = o.preset;
  }
  const base = BEVEL_PRESETS[preset];
  const R = BEVEL_RANGES;
  const pick = (k) => (o[k] === undefined ? base[k] : readNumRange(o[k], R[k], k, label));
  const edgeGain = pick('edgeGain');
  const edgeThreshold = pick('edgeThreshold');
  const bevelBend = pick('bevelBend');
  const softness = pick('softness');
  const intensity = pick('intensity');
  const specPower = pick('specPower');
  const rimPower = pick('rimPower');
  const wrapAmount = pick('wrapAmount');
  const breathAmount = pick('breathAmount');
  const breathSpeed = pick('breathSpeed');
  const ditherStrength = pick('ditherStrength');
  const bevelWidth = pick('bevelWidth');
  const lightDir = o.lightDir === undefined ? base.lightDir.slice() : readVec3(o.lightDir, 'lightDir', label, false);
  const color = o.color === undefined ? base.color : readHexColor(o.color, 'color', label);
  const softColor = o.softColor === undefined ? base.softColor : readHexColor(o.softColor, 'softColor', label);
  const name = readName(o.name, BEVEL_DEFAULTS.name, label);
  return Object.freeze({
    preset, edgeGain, edgeThreshold, bevelBend, softness, intensity, specPower, rimPower, wrapAmount,
    breathAmount, breathSpeed, ditherStrength, bevelWidth,
    lightDir: Object.freeze(lightDir), color, softColor, name,
  });
}

/** CPU 미러용 옵션 해석 — 누락 키는 프리셋/기본값으로 채운다(예외 없음). */
function bevelOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const preset = typeof s.preset === 'string' && hasOwn(BEVEL_PRESETS, s.preset) ? s.preset : BEVEL_DEFAULTS.preset;
  const base = BEVEL_PRESETS[preset];
  const pick = (k) => (isFiniteNum(s[k]) ? clamp(s[k], BEVEL_RANGES[k][0], BEVEL_RANGES[k][1]) : base[k]);
  const hexOk = (v, fb) => (typeof v === 'string' && HEX_RE.test(v) ? v : fb);
  const ld = Array.isArray(s.lightDir) && s.lightDir.length === 3 && s.lightDir.every(isFiniteNum) ? vnorm(s.lightDir) : base.lightDir.slice();
  return {
    preset, edgeGain: pick('edgeGain'), edgeThreshold: pick('edgeThreshold'), bevelBend: pick('bevelBend'), softness: pick('softness'),
    intensity: pick('intensity'), specPower: pick('specPower'), rimPower: pick('rimPower'), wrapAmount: pick('wrapAmount'),
    breathAmount: pick('breathAmount'), breathSpeed: pick('breathSpeed'), ditherStrength: pick('ditherStrength'), bevelWidth: pick('bevelWidth'),
    lightDir: ld, color: hexOk(s.color, base.color), softColor: hexOk(s.softColor, base.softColor),
  };
}

/**
 * 모서리 베벨 CPU 미러 — GLSL 프래그먼트 주입과 같은 수식.
 * pose: { normal, view, light, dNdx, dNdy, frag?, time?, local?, box? } (모두 뷰 공간 벡터, light 는 이미 뷰 공간으로 변환된 키 방향).
 *   · local = 로컬 정점 위치 [x,y,z], box = { center:[x,y,z], half:[x,y,z], width } → 로컬 바운딩 박스 모서리 베벨 밴드.
 */
export function bevelSampleCPU(pose, opts) {
  const o = bevelOptsCPU(opts);
  const p = pose || {};
  const n = vnorm(Array.isArray(p.normal) ? p.normal : [0, 0, 1]);
  const v = vnorm(Array.isArray(p.view) ? p.view : [0, 0, 1]);
  const l = vnorm(Array.isArray(p.light) ? p.light : [0, 0, 1]);
  const dX = Array.isArray(p.dNdx) ? p.dNdx : [0, 0, 0];
  const dY = Array.isArray(p.dNdy) ? p.dNdy : [0, 0, 0];
  const frag = Array.isArray(p.frag) ? p.frag : [0, 0];
  const time = isFiniteNum(p.time) ? p.time : 0;
  const curv = vlen(dX) + vlen(dY);
  const edgeCurv = 1 - Math.exp(-Math.max(curv - o.edgeThreshold, 0) * o.edgeGain);
  let boxEdge = 0;
  const box = p.box;
  if (box && Array.isArray(p.local) && Array.isArray(box.half) && Array.isArray(box.center) && box.half.length === 3 && box.center.length === 3
    && box.half.every((h) => isFiniteNum(h) && h > 1e-4)) {
    const boxWidth = isFiniteNum(box.width) ? box.width : o.bevelWidth;
    if (boxWidth > 0) {
      const d = [0, 1, 2].map((i) => Math.max(box.half[i] - Math.abs(p.local[i] - box.center[i]), 0));
      const mn = Math.min(d[0], d[1], d[2]);
      const mx = Math.max(d[0], d[1], d[2]);
      const second = d[0] + d[1] + d[2] - mn - mx;
      if (mn < 0.02) boxEdge = 1 - sstep(0, boxWidth, second);
    }
  }
  const edge = clamp(Math.max(edgeCurv, boxEdge), 0, 1);
  const grad = [dX[0] * 0.6 + dY[0] * 0.8, dX[1] * 0.6 + dY[1] * 0.8, dX[2] * 0.6 + dY[2] * 0.8];
  const gl = vlen(grad);
  let t = gl > 1e-4 ? vscale(grad, 1 / gl) : [0, 0, 0];
  t = vsub(t, vscale(n, vdot(t, n)));
  const tl = vlen(t);
  if (tl > 1e-4) t = vscale(t, 1 / tl);
  const nb = vnorm(vsub(n, vscale(t, o.bevelBend * edge)));
  const H = vnorm(vadd(l, v));
  const spec = Math.pow(Math.max(vdot(nb, H), 0), Math.max(o.specPower, 1));
  const rim = Math.pow(1 - clamp(vdot(nb, v), 0, 1), Math.max(o.rimPower, 0.1));
  const ndl = clamp(vdot(n, l), 0, 1);
  const wrap = Math.pow(clamp(vdot(n, l) * 0.5 + 0.5, 0, 1), 2);
  const breath = 1 + o.breathAmount * Math.sin(time * o.breathSpeed + vdot(n, [1.7, 2.3, 3.1]));
  const hi = edge * (spec * 0.6 + rim * 0.45 + 0.1 * wrap) * (0.45 + 0.55 * ndl);
  const soft = edge * o.softness * (0.3 + 0.7 * wrap) * o.wrapAmount;
  const dith = fract(Math.sin(frag[0] * 12.9898 + frag[1] * 78.233) * 43758.5453) - 0.5;
  const cLin = hexToLinear(o.color);
  const sLin = hexToLinear(o.softColor);
  const add = [
    cLin[0] * (hi * o.intensity * breath) + sLin[0] * (soft * 0.32 * breath) + cLin[0] * (dith * o.ditherStrength * edge),
    cLin[1] * (hi * o.intensity * breath) + sLin[1] * (soft * 0.32 * breath) + cLin[1] * (dith * o.ditherStrength * edge),
    cLin[2] * (hi * o.intensity * breath) + sLin[2] * (soft * 0.32 * breath) + cLin[2] * (dith * o.ditherStrength * edge),
  ];
  return Object.freeze({
    curv, edgeCurv, boxEdge, edge, spec, rim, ndl, wrap, breath, hi, soft, dither: dith,
    add: Object.freeze(add),
  });
}

/** RGB 에 베벨 가산 결과를 더한 새 배열을 반환. */
export function bevelApplyCPU(rgb, pose, opts) {
  const s = bevelSampleCPU(pose, opts);
  return [rgb[0] + s.add[0], rgb[1] + s.add[1], rgb[2] + s.add[2]];
}

export function createEdgeBevelSoftener(THREE, opts) {
  const label = 'darkchoco_painterly_bevel_fxaa_v49.createEdgeBevelSoftener';
  assertThree(THREE, ['Color', 'Vector3', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeBevelOptions(opts);
  const U = {
    uBevelLightDir: { value: new THREE.Vector3().fromArray(o.lightDir) },
    uBevelColor: { value: new THREE.Color().fromArray(hexToLinear(o.color)) },
    uBevelSoftColor: { value: new THREE.Color().fromArray(hexToLinear(o.softColor)) },
    uBevelBox: { value: new THREE.Vector4(0, 0, 0, o.bevelWidth) }, // xyz = 반치수(메시별 onBeforeRender 가 채움) · w = bevelWidth
    uBevelBoxCenter: { value: new THREE.Vector3(0, 0, 0) },
    uBevelParams: { value: new THREE.Vector4(o.edgeGain, o.edgeThreshold, o.bevelBend, o.softness) },
    uBevelParams2: { value: new THREE.Vector4(o.intensity, o.specPower, o.rimPower, o.wrapAmount) },
    uBevelParams3: { value: new THREE.Vector4(o.breathAmount, o.breathSpeed, o.ditherStrength, 1) }, // w = enabled
    uBevelTime: { value: 0 },
  };
  const state = {
    preset: o.preset, color: o.color, softColor: o.softColor, bevelWidth: o.bevelWidth,
    enabled: true, time: 0, name: o.name,
  };
  let disposed = false;
  let report = null;
  const boxBindings = new Map(); // mesh → { prevOnBeforeRender }

  const kit = createPatchKit({
    uniforms: U, uniformNames: BEVEL_UNIFORM_NAMES, patchKey: BEVEL_PATCH_KEY, shaderFlag: '__v49BevelPatchId',
    injectVertex: injectBevelVertex, injectFragment: injectBevelFragment,
  });

  function collectMeshes(target, out) {
    if (!target) return out;
    if (target.isMesh && target.geometry) { out.push(target); return out; }
    if (target.isObject3D && typeof target.traverse === 'function') {
      target.traverse((node) => { if (node && node.isMesh && node.geometry) out.push(node); });
    }
    return out;
  }
  function bindMeshBox(mesh, effectiveMaterial, prevMaterial) {
    if (disposed || !mesh || boxBindings.has(mesh)) return;
    const prev = mesh.onBeforeRender;
    const hook = function v49BevelBoxBind(renderer, scene, camera, geometry, material, group) {
      if (typeof prev === 'function') prev.call(this, renderer, scene, camera, geometry, material, group);
      const g = geometry || (mesh && mesh.geometry);
      if (!g || typeof g.computeBoundingBox !== 'function') return;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      if (!bb || !bb.min || !bb.max) return;
      const hx = (bb.max.x - bb.min.x) * 0.5;
      const hy = (bb.max.y - bb.min.y) * 0.5;
      const hz = (bb.max.z - bb.min.z) * 0.5;
      const minHalf = Math.min(hx, hy, hz);
      const wEff = Math.min(state.bevelWidth, 0.45 * minHalf); // 얇은 판·작은 박스는 밴드 폭을 반치수 비례로 제한
      U.uBevelBox.value.set(Math.max(hx, 1e-4), Math.max(hy, 1e-4), Math.max(hz, 1e-4), Math.max(wEff, 1e-4));
      U.uBevelBoxCenter.value.set((bb.max.x + bb.min.x) * 0.5, (bb.max.y + bb.min.y) * 0.5, (bb.max.z + bb.min.z) * 0.5);
    };
    mesh.onBeforeRender = hook;
    boxBindings.set(mesh, { prevOnBeforeRender: prev, effectiveMaterial: effectiveMaterial || mesh.material, prevMaterial: prevMaterial || null });
  }
  function unbindOne(mesh) {
    const rec = boxBindings.get(mesh);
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
    boxBindings.delete(mesh);
  }
  function applyPreset(name) {
    const p = BEVEL_PRESETS[name];
    U.uBevelParams.value.set(p.edgeGain, p.edgeThreshold, p.bevelBend, p.softness);
    U.uBevelParams2.value.set(p.intensity, p.specPower, p.rimPower, p.wrapAmount);
    U.uBevelParams3.value.set(p.breathAmount, p.breathSpeed, p.ditherStrength, state.enabled ? 1 : 0);
    U.uBevelLightDir.value.fromArray(p.lightDir);
    U.uBevelColor.value.fromArray(hexToLinear(p.color));
    U.uBevelSoftColor.value.fromArray(hexToLinear(p.softColor));
    state.bevelWidth = p.bevelWidth;
    U.uBevelBox.value.w = p.bevelWidth;
    state.preset = name;
    state.color = p.color;
    state.softColor = p.softColor;
  }
  function attach(target) {
    if (disposed || !target) return 0;
    const added = kit.attach(target);
    const meshes = collectMeshes(target, []);
    const usedMats = new Set();
    for (const rec of boxBindings.values()) {
      const em = rec.effectiveMaterial;
      if (Array.isArray(em)) { for (const x of em) usedMats.add(x); } else if (em) usedMats.add(em);
    }
    let extra = 0;
    for (const mesh of meshes) {
      if (boxBindings.has(mesh)) continue;
      const orig = mesh.material;
      const mats = Array.isArray(orig) ? orig : [orig];
      if (!mats.some((m) => isSupportedStandardMaterial(m))) continue;
      // 하나의 재질을 여러 메시가 공유하면, 메시별 바운딩 박스 uniform 이 올바르게 갱신되도록
      // (r147 은 material.id 가 바뀔 때만 재질 uniform 을 업로드) 공유 재질을 메시별 클론으로 분리한다.
      let effective = orig;
      let cloned = false;
      if (Array.isArray(orig)) {
        effective = orig.map((m) => {
          if (!isSupportedStandardMaterial(m)) return m;
          if (usedMats.has(m)) { const c = m.clone(); kit.patchMaterial(c); cloned = true; extra += 1; return c; }
          usedMats.add(m);
          return m;
        });
      } else if (isSupportedStandardMaterial(orig)) {
        if (usedMats.has(orig)) { effective = orig.clone(); kit.patchMaterial(effective); cloned = true; extra += 1; }
        usedMats.add(effective);
      }
      if (cloned) mesh.material = effective;
      bindMeshBox(mesh, effective, cloned ? orig : null);
    }
    return added + extra;
  }
  function detach(target) {
    if (disposed || !target) return 0;
    if (target.isMaterial) return kit.detach(target);
    let removed = 0;
    for (const mesh of collectMeshes(target, [])) {
      if (!boxBindings.has(mesh)) continue;
      unbindOne(mesh);
      removed += 1;
    }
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
    if (disposed || typeof name !== 'string' || !hasOwn(BEVEL_PRESETS, name)) return state.preset;
    applyPreset(name);
    return state.preset;
  }
  function setLightDir(v) {
    const cur = [U.uBevelLightDir.value.x, U.uBevelLightDir.value.y, U.uBevelLightDir.value.z];
    if (disposed || !Array.isArray(v) || v.length !== 3 || !v.every(isFiniteNum)) return cur;
    const l = Math.hypot(v[0], v[1], v[2]);
    if (!(l > 1e-8)) return cur;
    U.uBevelLightDir.value.set(v[0] / l, v[1] / l, v[2] / l);
    return [U.uBevelLightDir.value.x, U.uBevelLightDir.value.y, U.uBevelLightDir.value.z];
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  const setEdgeGain = (v) => setVec4Comp(U.uBevelParams, 0, v, BEVEL_RANGES.edgeGain);
  const setEdgeThreshold = (v) => setVec4Comp(U.uBevelParams, 1, v, BEVEL_RANGES.edgeThreshold);
  const setBevelBend = (v) => setVec4Comp(U.uBevelParams, 2, v, BEVEL_RANGES.bevelBend);
  const setSoftness = (v) => setVec4Comp(U.uBevelParams, 3, v, BEVEL_RANGES.softness);
  const setIntensity = (v) => setVec4Comp(U.uBevelParams2, 0, v, BEVEL_RANGES.intensity);
  const setSpecPower = (v) => setVec4Comp(U.uBevelParams2, 1, v, BEVEL_RANGES.specPower);
  const setRimPower = (v) => setVec4Comp(U.uBevelParams2, 2, v, BEVEL_RANGES.rimPower);
  const setWrapAmount = (v) => setVec4Comp(U.uBevelParams2, 3, v, BEVEL_RANGES.wrapAmount);
  const setBreathAmount = (v) => setVec4Comp(U.uBevelParams3, 0, v, BEVEL_RANGES.breathAmount);
  const setBreathSpeed = (v) => setVec4Comp(U.uBevelParams3, 1, v, BEVEL_RANGES.breathSpeed);
  const setDitherStrength = (v) => setVec4Comp(U.uBevelParams3, 2, v, BEVEL_RANGES.ditherStrength);
  function setBevelWidth(v) {
    if (disposed || !isFiniteNum(v)) return state.bevelWidth;
    state.bevelWidth = clamp(v, BEVEL_RANGES.bevelWidth[0], BEVEL_RANGES.bevelWidth[1]);
    U.uBevelBox.value.w = state.bevelWidth;
    return state.bevelWidth;
  }
  function setColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uBevelColor.value.fromArray(hexToLinear(hex));
    state.color = hex;
    return true;
  }
  function setSoftColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uBevelSoftColor.value.fromArray(hexToLinear(hex));
    state.softColor = hex;
    return true;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uBevelParams3.value.w = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    state.time += clamp(dt, 0, 0.25);
    U.uBevelTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    U.uBevelTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset,
      edgeGain: U.uBevelParams.value.x, edgeThreshold: U.uBevelParams.value.y, bevelBend: U.uBevelParams.value.z, softness: U.uBevelParams.value.w,
      intensity: U.uBevelParams2.value.x, specPower: U.uBevelParams2.value.y, rimPower: U.uBevelParams2.value.z, wrapAmount: U.uBevelParams2.value.w,
      breathAmount: U.uBevelParams3.value.x, breathSpeed: U.uBevelParams3.value.y, ditherStrength: U.uBevelParams3.value.z,
      bevelWidth: state.bevelWidth,
      boxHalfExtents: Object.freeze([U.uBevelBox.value.x, U.uBevelBox.value.y, U.uBevelBox.value.z]),
      boxCenter: Object.freeze([U.uBevelBoxCenter.value.x, U.uBevelBoxCenter.value.y, U.uBevelBoxCenter.value.z]),
      lightDir: Object.freeze([U.uBevelLightDir.value.x, U.uBevelLightDir.value.y, U.uBevelLightDir.value.z]),
      color: state.color, softColor: state.softColor,
      enabled: state.enabled, time: state.time, attached: kit.attachedCount, compiled: kit.compiledCount, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 0, lightsAdded: 0, mappedUniforms: BEVEL_UNIFORM_NAMES.length,
      attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, halfFloatUsed: false,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    let meshes = 0;
    const recordsBefore = kit.records.size;
    try {
      for (const mesh of Array.from(boxBindings.keys())) { unbindOne(mesh); meshes += 1; }
      materials = recordsBefore; kit.removeAll(); // 원본 패치 + 공유 재질 클론 해제 카운트
    } catch (e) { errors += 1; }
    state.enabled = false;
    U.uBevelParams3.value.w = 0;
    report = Object.freeze({ disposed: true, materials, meshes, textures: 0, drawCallsAdded: 0, halfFloatUsed: false, errors });
    return report;
  }

  return {
    kind: 'edge_bevel_softener', name: o.name, uniforms: U,
    attach, detach, createMaterial,
    setPreset, setLightDir, setEdgeGain, setEdgeThreshold, setBevelBend, setSoftness, setIntensity, setSpecPower,
    setRimPower, setWrapAmount, setBreathAmount, setBreathSpeed, setDitherStrength, setBevelWidth, setColor, setSoftColor,
    setEnabled, update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② PainterlyToneColorV49 — 감성적 회화 화법 색온도·LUT 패치
   ════════════════════════════════════════════════════════════════════════ */
const RAW_PAINTERLY_PRESETS = {
  dawn: {
    saturation: 0.93, contrast: 0.16, warmStrength: 0.36, coolStrength: 0.28, veilStrength: 0.12, shadowLift: 0.035,
    pivot: 0.26, highlightRolloff: 0.55, ditherStrength: 0.006, pulseAmount: 0.10, pulseSpeed: 0.45,
    warmColor: '#ffd6ad', coolColor: '#8fa4d8', veilColor: '#f2c88e',
  },
  dusk: {
    saturation: 0.88, contrast: 0.22, warmStrength: 0.40, coolStrength: 0.36, veilStrength: 0.15, shadowLift: 0.03,
    pivot: 0.24, highlightRolloff: 0.60, ditherStrength: 0.006, pulseAmount: 0.12, pulseSpeed: 0.40,
    warmColor: '#ffbe7a', coolColor: '#6f78c4', veilColor: '#e8a86a',
  },
  amber_hearth: {
    saturation: 0.94, contrast: 0.18, warmStrength: 0.46, coolStrength: 0.28, veilStrength: 0.18, shadowLift: 0.03,
    pivot: 0.28, highlightRolloff: 0.50, ditherStrength: 0.006, pulseAmount: 0.14, pulseSpeed: 0.55,
    warmColor: '#ffc574', coolColor: '#5f7f9e', veilColor: '#ffb46a',
  },
  misty_arden: {
    saturation: 0.86, contrast: 0.12, warmStrength: 0.32, coolStrength: 0.32, veilStrength: 0.14, shadowLift: 0.045,
    pivot: 0.30, highlightRolloff: 0.45, ditherStrength: 0.006, pulseAmount: 0.08, pulseSpeed: 0.35,
    warmColor: '#f3dfbd', coolColor: '#9ab2c4', veilColor: '#e9d7b4',
  },
};
/** 프리셋 — dawn(새벽) · dusk(석양) · amber_hearth(화로) · misty_arden(안개 아르덴). */
export const PAINTERLY_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_PAINTERLY_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const PAINTERLY_DEFAULTS = Object.freeze(Object.assign({ preset: 'dawn' }, PAINTERLY_PRESETS.dawn, { name: 'v49_painterly_tone' }));
export const PAINTERLY_RANGES = Object.freeze({
  saturation: Object.freeze([0, 1.5]), contrast: Object.freeze([0, 1]), warmStrength: Object.freeze([0, 2]),
  coolStrength: Object.freeze([0, 2]), veilStrength: Object.freeze([0, 1]), shadowLift: Object.freeze([0, 0.5]),
  pivot: Object.freeze([0.05, 0.6]), highlightRolloff: Object.freeze([0, 1]), ditherStrength: Object.freeze([0, 0.05]),
  pulseAmount: Object.freeze([0, 0.5]), pulseSpeed: Object.freeze([0, 4]),
});
const PAINTERLY_OPTION_KEYS = Object.freeze([
  'preset', 'saturation', 'contrast', 'warmStrength', 'coolStrength', 'veilStrength', 'shadowLift', 'pivot',
  'highlightRolloff', 'ditherStrength', 'pulseAmount', 'pulseSpeed', 'warmColor', 'coolColor', 'veilColor', 'name',
]);
export const PAINTERLY_UNIFORM_NAMES = Object.freeze([
  'uToneWarm', 'uToneCool', 'uToneVeil', 'uToneParams', 'uToneParams2', 'uToneParams3', 'uToneTime',
]);

export const PAINTERLY_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'varying vec3 v49ToneWP;',
  ].join('\n'),
  vertexMain: [
    '{',
    '  vec4 v49ToneM = vec4( transformed, 1.0 );',
    '  #ifdef USE_INSTANCING',
    '    v49ToneM = instanceMatrix * v49ToneM;',
    '  #endif',
    '  v49ToneWP = ( modelMatrix * v49ToneM ).xyz;',
    '}',
  ].join('\n'),
  fragmentPars: [
    'uniform vec3 uToneWarm;',
    'uniform vec3 uToneCool;',
    'uniform vec3 uToneVeil;',
    'uniform vec4 uToneParams;',   // (saturation, contrast, warmStrength, coolStrength)
    'uniform vec4 uToneParams2;',  // (veilStrength, shadowLift, pivot, highlightRolloff)
    'uniform vec4 uToneParams3;',  // (ditherStrength, pulseAmount, pulseSpeed, enabled)
    'uniform float uToneTime;',
    'varying vec3 v49ToneWP;',
  ].join('\n'),
  fragmentInject: [
    '{',
    '  if ( uToneParams3.w > 0.5 ) {',
    '    vec3 v49Tc = max( gl_FragColor.rgb, vec3( 0.0 ) );',
    '    float v49Tl = max( dot( v49Tc, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0 );',
    '    float v49Tpivot = clamp( uToneParams2.z, 0.05, 0.6 );',
    '    float v49Thi = smoothstep( v49Tpivot, min( v49Tpivot * 1.4, 1.0 ), v49Tl );',
    '    float v49Tsh = 1.0 - smoothstep( 0.0, v49Tpivot, v49Tl );',
    '    vec3 v49Tg = vec3( v49Tl ) + ( v49Tc - vec3( v49Tl ) ) * uToneParams.x;',
    '    float v49Tgl = clamp( dot( v49Tg, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0, 1.0 );',
    '    float v49Tsc = v49Tgl * v49Tgl * ( 3.0 - 2.0 * v49Tgl );',
    '    float v49Tmap = mix( v49Tgl, v49Tsc, clamp( uToneParams.y, 0.0, 1.0 ) );',
    '    vec3 v49Tgc = v49Tgl > 1e-4 ? v49Tg * ( v49Tmap / v49Tgl ) : v49Tg;',
    '    float v49Tpulse = 0.5 + 0.5 * sin( v49ToneWP.x * 0.41 + v49ToneWP.z * 0.33 + uToneTime * uToneParams3.z );',
    '    float v49TveilMod = 1.0 + uToneParams3.y * ( v49Tpulse - 0.5 ) * 2.0;',
    '    vec3 v49Tv = v49Tgc + uToneWarm * ( v49Thi * uToneParams.z * 0.95 * v49TveilMod ) + uToneCool * ( v49Tsh * uToneParams.w * 0.38 );',
    '    float v49Tvm = clamp( uToneParams2.x * v49TveilMod * ( 0.10 + 0.90 * v49Thi ), 0.0, 1.0 );',
    '    v49Tv = v49Tv + ( 1.0 - clamp( v49Tv, 0.0, 1.0 ) ) * uToneVeil * v49Tvm;',
    '    float v49TrollL = max( dot( v49Tv, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0 );',
    '    v49Tv *= 1.0 / ( 1.0 + uToneParams2.w * max( v49TrollL - 0.72, 0.0 ) );',
    '    float v49Tlv = max( dot( v49Tv, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0 );',
    '    v49Tv += uToneCool * ( uToneParams2.y * ( 1.0 - smoothstep( 0.0, 0.35, v49Tlv ) ) );',
    '    float v49Tdith = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;',
    '    v49Tv += vec3( v49Tdith * uToneParams3.x );',
    '    gl_FragColor.rgb = max( v49Tv, vec3( 0.0 ) );',
    '  }',
    '}',
  ].join('\n'),
  programKey: 'v49-painterly-tone-color-1',
});
const PAINTERLY_PATCH_KEY = 'v49_painterly_tone_color_v1';

export function injectToneVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectToneVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49ToneWP') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectToneVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectToneVertex: #include <project_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + PAINTERLY_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <project_vertex>', '#include <project_vertex>\n' + PAINTERLY_SHADER_SOURCES.vertexMain);
  return out;
}
export function injectToneFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectToneFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uToneVeil') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectToneFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <output_fragment>') < 0) throw new Error('injectToneFragment: #include <output_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + PAINTERLY_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + PAINTERLY_SHADER_SOURCES.fragmentInject);
  return out;
}

export function normalizePainterlyOptions(opts) {
  const label = 'normalizePainterlyOptions';
  const o = assertOptionKeys(opts, PAINTERLY_OPTION_KEYS, label);
  let preset = PAINTERLY_DEFAULTS.preset;
  if (o.preset !== undefined) {
    if (typeof o.preset !== 'string' || !hasOwn(PAINTERLY_PRESETS, o.preset)) throw new TypeError(label + ': preset 은 dawn|dusk|amber_hearth|misty_arden 중 하나여야 합니다');
    preset = o.preset;
  }
  const base = PAINTERLY_PRESETS[preset];
  const R = PAINTERLY_RANGES;
  const pick = (k) => (o[k] === undefined ? base[k] : readNumRange(o[k], R[k], k, label));
  const saturation = pick('saturation');
  const contrast = pick('contrast');
  const warmStrength = pick('warmStrength');
  const coolStrength = pick('coolStrength');
  const veilStrength = pick('veilStrength');
  const shadowLift = pick('shadowLift');
  const pivot = pick('pivot');
  const highlightRolloff = pick('highlightRolloff');
  const ditherStrength = pick('ditherStrength');
  const pulseAmount = pick('pulseAmount');
  const pulseSpeed = pick('pulseSpeed');
  const warmColor = o.warmColor === undefined ? base.warmColor : readHexColor(o.warmColor, 'warmColor', label);
  const coolColor = o.coolColor === undefined ? base.coolColor : readHexColor(o.coolColor, 'coolColor', label);
  const veilColor = o.veilColor === undefined ? base.veilColor : readHexColor(o.veilColor, 'veilColor', label);
  const name = readName(o.name, PAINTERLY_DEFAULTS.name, label);
  return Object.freeze({
    preset, saturation, contrast, warmStrength, coolStrength, veilStrength, shadowLift, pivot, highlightRolloff,
    ditherStrength, pulseAmount, pulseSpeed, warmColor, coolColor, veilColor, name,
  });
}

/** CPU 미러용 옵션 해석 — 누락 키는 프리셋/기본값으로 채운다(예외 없음). */
function painterlyOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const preset = typeof s.preset === 'string' && hasOwn(PAINTERLY_PRESETS, s.preset) ? s.preset : PAINTERLY_DEFAULTS.preset;
  const base = PAINTERLY_PRESETS[preset];
  const pick = (k) => (isFiniteNum(s[k]) ? clamp(s[k], PAINTERLY_RANGES[k][0], PAINTERLY_RANGES[k][1]) : base[k]);
  const hexOk = (v, fb) => (typeof v === 'string' && HEX_RE.test(v) ? v : fb);
  return {
    preset, saturation: pick('saturation'), contrast: pick('contrast'), warmStrength: pick('warmStrength'), coolStrength: pick('coolStrength'),
    veilStrength: pick('veilStrength'), shadowLift: pick('shadowLift'), pivot: pick('pivot'), highlightRolloff: pick('highlightRolloff'),
    ditherStrength: pick('ditherStrength'), pulseAmount: pick('pulseAmount'), pulseSpeed: pick('pulseSpeed'),
    warmColor: hexOk(s.warmColor, base.warmColor), coolColor: hexOk(s.coolColor, base.coolColor), veilColor: hexOk(s.veilColor, base.veilColor),
  };
}

/**
 * 감성 화법 CPU 미러 — GLSL 프래그먼트 주입과 같은 수식(선형 RGB).
 * pose: { wp?, time?, frag? } (world position · 시간 · gl_FragCoord).
 */
export function painterlySampleCPU(rgb, opts, pose) {
  const o = painterlyOptsCPU(opts);
  const p = pose || {};
  const wp = Array.isArray(p.wp) ? p.wp : [0, 0, 0];
  const time = isFiniteNum(p.time) ? p.time : 0;
  const frag = Array.isArray(p.frag) ? p.frag : [0, 0];
  const c = [Math.max(rgb[0], 0), Math.max(rgb[1], 0), Math.max(rgb[2], 0)];
  const luma = Math.max(c[0] * LUMA_REC709[0] + c[1] * LUMA_REC709[1] + c[2] * LUMA_REC709[2], 0);
  const pivot = clamp(o.pivot, 0.05, 0.6);
  const hi = sstep(pivot, Math.min(pivot * 1.4, 1), luma);
  const sh = 1 - sstep(0, pivot, luma);
  const g = [luma + (c[0] - luma) * o.saturation, luma + (c[1] - luma) * o.saturation, luma + (c[2] - luma) * o.saturation];
  const gl = clamp(g[0] * LUMA_REC709[0] + g[1] * LUMA_REC709[1] + g[2] * LUMA_REC709[2], 0, 1);
  const sc = gl * gl * (3 - 2 * gl);
  const map = gl + (sc - gl) * clamp(o.contrast, 0, 1);
  const gc = gl > 1e-4 ? vscale(g, map / gl) : g;
  const pulse = 0.5 + 0.5 * Math.sin(wp[0] * 0.41 + wp[2] * 0.33 + time * o.pulseSpeed);
  const veilMod = 1 + o.pulseAmount * (pulse - 0.5) * 2;
  const warmLin = hexToLinear(o.warmColor);
  const coolLin = hexToLinear(o.coolColor);
  const veilLin = hexToLinear(o.veilColor);
  const warmAdd = vscale(warmLin, hi * o.warmStrength * 0.95 * veilMod);
  const coolAdd = vscale(coolLin, sh * o.coolStrength * 0.38);
  let v = [gc[0] + warmAdd[0] + coolAdd[0], gc[1] + warmAdd[1] + coolAdd[1], gc[2] + warmAdd[2] + coolAdd[2]];
  const vm = clamp(o.veilStrength * veilMod * (0.10 + 0.90 * hi), 0, 1);
  v = [
    v[0] + (1 - clamp(v[0], 0, 1)) * veilLin[0] * vm,
    v[1] + (1 - clamp(v[1], 0, 1)) * veilLin[1] * vm,
    v[2] + (1 - clamp(v[2], 0, 1)) * veilLin[2] * vm,
  ];
  const rollL = Math.max(v[0] * LUMA_REC709[0] + v[1] * LUMA_REC709[1] + v[2] * LUMA_REC709[2], 0);
  const rollK = 1 / (1 + o.highlightRolloff * Math.max(rollL - 0.72, 0)); // 휘도 기반 롤오프 — 색온도(웜 하이라이트) 보존
  v = [v[0] * rollK, v[1] * rollK, v[2] * rollK];
  const lv = Math.max(v[0] * LUMA_REC709[0] + v[1] * LUMA_REC709[1] + v[2] * LUMA_REC709[2], 0);
  const lift = o.shadowLift * (1 - sstep(0, 0.35, lv));
  v = [v[0] + coolLin[0] * lift, v[1] + coolLin[1] * lift, v[2] + coolLin[2] * lift];
  const dith = fract(Math.sin(frag[0] * 12.9898 + frag[1] * 78.233) * 43758.5453) - 0.5;
  const out = [
    Math.max(v[0] + dith * o.ditherStrength, 0),
    Math.max(v[1] + dith * o.ditherStrength, 0),
    Math.max(v[2] + dith * o.ditherStrength, 0),
  ];
  return Object.freeze({
    luma, hi, sh, saturated: Object.freeze(g), contrast: map, veilMod, veil: vm,
    warmAdd: Object.freeze(warmAdd), coolAdd: Object.freeze(coolAdd), out: Object.freeze(out),
  });
}

/** RGB 에 감성 화법 색보정을 적용한 새 선형 RGB 배열을 반환. */
export function painterlyGradeCPU(rgb, opts, pose) {
  const s = painterlySampleCPU(rgb, opts, pose);
  return [s.out[0], s.out[1], s.out[2]];
}

export function createPainterlyToneColor(THREE, opts) {
  const label = 'darkchoco_painterly_bevel_fxaa_v49.createPainterlyToneColor';
  assertThree(THREE, ['Color', 'Vector3', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizePainterlyOptions(opts);
  const U = {
    uToneWarm: { value: new THREE.Color().fromArray(hexToLinear(o.warmColor)) },
    uToneCool: { value: new THREE.Color().fromArray(hexToLinear(o.coolColor)) },
    uToneVeil: { value: new THREE.Color().fromArray(hexToLinear(o.veilColor)) },
    uToneParams: { value: new THREE.Vector4(o.saturation, o.contrast, o.warmStrength, o.coolStrength) },
    uToneParams2: { value: new THREE.Vector4(o.veilStrength, o.shadowLift, o.pivot, o.highlightRolloff) },
    uToneParams3: { value: new THREE.Vector4(o.ditherStrength, o.pulseAmount, o.pulseSpeed, 1) }, // w = enabled
    uToneTime: { value: 0 },
  };
  const state = {
    preset: o.preset, warmColor: o.warmColor, coolColor: o.coolColor, veilColor: o.veilColor,
    enabled: true, time: 0, name: o.name,
  };
  let disposed = false;
  let report = null;

  const kit = createPatchKit({
    uniforms: U, uniformNames: PAINTERLY_UNIFORM_NAMES, patchKey: PAINTERLY_PATCH_KEY, shaderFlag: '__v49TonePatchId',
    injectVertex: injectToneVertex, injectFragment: injectToneFragment,
  });

  function applyPreset(name) {
    const p = PAINTERLY_PRESETS[name];
    U.uToneParams.value.set(p.saturation, p.contrast, p.warmStrength, p.coolStrength);
    U.uToneParams2.value.set(p.veilStrength, p.shadowLift, p.pivot, p.highlightRolloff);
    U.uToneParams3.value.set(p.ditherStrength, p.pulseAmount, p.pulseSpeed, state.enabled ? 1 : 0);
    U.uToneWarm.value.fromArray(hexToLinear(p.warmColor));
    U.uToneCool.value.fromArray(hexToLinear(p.coolColor));
    U.uToneVeil.value.fromArray(hexToLinear(p.veilColor));
    state.preset = name;
    state.warmColor = p.warmColor;
    state.coolColor = p.coolColor;
    state.veilColor = p.veilColor;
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
    if (disposed || typeof name !== 'string' || !hasOwn(PAINTERLY_PRESETS, name)) return state.preset;
    applyPreset(name);
    return state.preset;
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  const setSaturation = (v) => setVec4Comp(U.uToneParams, 0, v, PAINTERLY_RANGES.saturation);
  const setContrast = (v) => setVec4Comp(U.uToneParams, 1, v, PAINTERLY_RANGES.contrast);
  const setWarmStrength = (v) => setVec4Comp(U.uToneParams, 2, v, PAINTERLY_RANGES.warmStrength);
  const setCoolStrength = (v) => setVec4Comp(U.uToneParams, 3, v, PAINTERLY_RANGES.coolStrength);
  const setVeilStrength = (v) => setVec4Comp(U.uToneParams2, 0, v, PAINTERLY_RANGES.veilStrength);
  const setShadowLift = (v) => setVec4Comp(U.uToneParams2, 1, v, PAINTERLY_RANGES.shadowLift);
  const setPivot = (v) => setVec4Comp(U.uToneParams2, 2, v, PAINTERLY_RANGES.pivot);
  const setHighlightRolloff = (v) => setVec4Comp(U.uToneParams2, 3, v, PAINTERLY_RANGES.highlightRolloff);
  const setDitherStrength = (v) => setVec4Comp(U.uToneParams3, 0, v, PAINTERLY_RANGES.ditherStrength);
  const setPulseAmount = (v) => setVec4Comp(U.uToneParams3, 1, v, PAINTERLY_RANGES.pulseAmount);
  const setPulseSpeed = (v) => setVec4Comp(U.uToneParams3, 2, v, PAINTERLY_RANGES.pulseSpeed);
  function setWarmColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uToneWarm.value.fromArray(hexToLinear(hex));
    state.warmColor = hex;
    return true;
  }
  function setCoolColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uToneCool.value.fromArray(hexToLinear(hex));
    state.coolColor = hex;
    return true;
  }
  function setVeilColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uToneVeil.value.fromArray(hexToLinear(hex));
    state.veilColor = hex;
    return true;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uToneParams3.value.w = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    state.time += clamp(dt, 0, 0.25);
    U.uToneTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    U.uToneTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset,
      saturation: U.uToneParams.value.x, contrast: U.uToneParams.value.y, warmStrength: U.uToneParams.value.z, coolStrength: U.uToneParams.value.w,
      veilStrength: U.uToneParams2.value.x, shadowLift: U.uToneParams2.value.y, pivot: U.uToneParams2.value.z, highlightRolloff: U.uToneParams2.value.w,
      ditherStrength: U.uToneParams3.value.x, pulseAmount: U.uToneParams3.value.y, pulseSpeed: U.uToneParams3.value.z,
      warmColor: state.warmColor, coolColor: state.coolColor, veilColor: state.veilColor,
      enabled: state.enabled, time: state.time, attached: kit.attachedCount, compiled: kit.compiledCount, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 0, lightsAdded: 0, mappedUniforms: PAINTERLY_UNIFORM_NAMES.length,
      attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, halfFloatUsed: false,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    try { materials = kit.removeAll(); } catch (e) { errors += 1; }
    state.enabled = false;
    U.uToneParams3.value.w = 0;
    report = Object.freeze({ disposed: true, materials, textures: 0, drawCallsAdded: 0, halfFloatUsed: false, errors });
    return report;
  }

  return {
    kind: 'painterly_tone_color', name: o.name, uniforms: U,
    attach, detach, createMaterial,
    setPreset, setSaturation, setContrast, setWarmStrength, setCoolStrength, setVeilStrength, setShadowLift, setPivot,
    setHighlightRolloff, setDitherStrength, setPulseAmount, setPulseSpeed, setWarmColor, setCoolColor, setVeilColor,
    setEnabled, update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ MobileLiteFXAAV49 — 모바일 초경량 FXAA 3.11 + 미세 적응형 선명화
   ════════════════════════════════════════════════════════════════════════ */
const RAW_FXAA_PRESETS = {
  balanced: {
    edgeThreshold: 0.105, edgeThresholdMin: 0.05, subpix: 0.75, spanMax: 8.0,
    sharpness: 0.22, sharpClamp: 0.08, sharpThreshold: 0.05, sharpRadius: 1.0, adaptFloor: 0.25, maxBlend: 0.85,
  },
  crisp: {
    edgeThreshold: 0.085, edgeThresholdMin: 0.03125, subpix: 0.5, spanMax: 8.0,
    sharpness: 0.42, sharpClamp: 0.12, sharpThreshold: 0.035, sharpRadius: 1.0, adaptFloor: 0.35, maxBlend: 1.0,
  },
  mobile: {
    edgeThreshold: 0.166, edgeThresholdMin: 0.0833, subpix: 1.0, spanMax: 4.0,
    sharpness: 0.12, sharpClamp: 0.05, sharpThreshold: 0.07, sharpRadius: 1.0, adaptFloor: 0.15, maxBlend: 0.7,
  },
};
/** 프리셋 — balanced(기본 균형) · crisp(첨탑·외곽선 선명) · mobile(초경량 저발열). */
export const FXAA_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_FXAA_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const FXAA_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'balanced', width: 960, height: 540, halfFloat: false, name: 'v49_mobile_lite_fxaa' }, FXAA_PRESETS.balanced,
));
export const FXAA_RANGES = Object.freeze({
  edgeThreshold: Object.freeze([0.01, 0.5]), edgeThresholdMin: Object.freeze([0, 0.3]), subpix: Object.freeze([0, 1.5]),
  spanMax: Object.freeze([2, 16]), sharpness: Object.freeze([0, 2]), sharpClamp: Object.freeze([0, 0.5]),
  sharpThreshold: Object.freeze([0, 0.3]), sharpRadius: Object.freeze([0.5, 3]), adaptFloor: Object.freeze([0, 1]),
  maxBlend: Object.freeze([0, 1]), width: Object.freeze([16, 8192]), height: Object.freeze([16, 8192]),
});
const FXAA_OPTION_KEYS = Object.freeze([
  'preset', 'edgeThreshold', 'edgeThresholdMin', 'subpix', 'spanMax', 'sharpness', 'sharpClamp', 'sharpThreshold',
  'sharpRadius', 'adaptFloor', 'maxBlend', 'halfFloat', 'width', 'height', 'name',
]);
export const FXAA_UNIFORM_NAMES = Object.freeze(['tDiffuse', 'uFxaaTexel', 'uFxaaParams', 'uFxaaParams2', 'uFxaaParams3']);

export const FXAA_VERTEX_SHADER = [
  'varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  gl_Position = vec4( position.xy, 0.0, 1.0 );',
  '}',
].join('\n');

export const FXAA_FRAGMENT_SHADER = [
  'uniform sampler2D tDiffuse;',
  'uniform vec2 uFxaaTexel;',
  'uniform vec4 uFxaaParams;',   // (edgeThreshold, edgeThresholdMin, subpix, spanMax)
  'uniform vec4 uFxaaParams2;',  // (sharpness, sharpClamp, sharpThreshold, sharpRadius)
  'uniform vec4 uFxaaParams3;',  // (adaptFloor, maxBlend, unused, enabled)
  'varying vec2 vUv;',
  'float v49FxaaLuma( vec3 c ) { return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }',
  'void main() {',
  '  vec2 v49Fuv = vUv;',
  '  vec3 v49Fc = texture2D( tDiffuse, v49Fuv ).rgb;',
  '  if ( uFxaaParams3.w > 0.5 ) {',
  '    // ── FXAA 3.11 (mobile lite) — 4 모서리 루마로 대각선 계단 탐지',
  '    vec3 v49FLw = texture2D( tDiffuse, v49Fuv + vec2( -1.0, -1.0 ) * uFxaaTexel ).rgb;',
  '    vec3 v49Fne = texture2D( tDiffuse, v49Fuv + vec2(  1.0, -1.0 ) * uFxaaTexel ).rgb;',
  '    vec3 v49Fsw = texture2D( tDiffuse, v49Fuv + vec2( -1.0,  1.0 ) * uFxaaTexel ).rgb;',
  '    vec3 v49Fse = texture2D( tDiffuse, v49Fuv + vec2(  1.0,  1.0 ) * uFxaaTexel ).rgb;',
  '    float v49Lw = v49FxaaLuma( v49Fc );',
  '    float v49LNW = v49FxaaLuma( v49FLw );',
  '    float v49LNE = v49FxaaLuma( v49Fne );',
  '    float v49LSW = v49FxaaLuma( v49Fsw );',
  '    float v49LSE = v49FxaaLuma( v49Fse );',
  '    float v49LMin = min( v49Lw, min( min( v49LNW, v49LNE ), min( v49LSW, v49LSE ) ) );',
  '    float v49LMax = max( v49Lw, max( max( v49LNW, v49LNE ), max( v49LSW, v49LSE ) ) );',
  '    float v49Range = v49LMax - v49LMin;',
  '    if ( v49Range >= max( uFxaaParams.y, v49LMax * uFxaaParams.x ) ) {',
  '      vec2 v49Fdir = vec2(',
  '        -( ( v49LNW + v49LNE ) - ( v49LSW + v49LSE ) ),',
  '        ( ( v49LNW + v49LSW ) - ( v49LNE + v49LSE ) )',
  '      );',
  '      float v49FdirReduce = max( ( v49LNW + v49LNE + v49LSW + v49LSE ) * 0.25 * 0.125, 1.0 / 128.0 );',
  '      float v49FrcpMin = 1.0 / ( min( abs( v49Fdir.x ), abs( v49Fdir.y ) ) + v49FdirReduce );',
  '      v49Fdir = clamp( v49Fdir * v49FrcpMin, vec2( -uFxaaParams.w ), vec2( uFxaaParams.w ) ) * uFxaaTexel;',
  '      vec3 v49FrgbA = 0.5 * (',
  '        texture2D( tDiffuse, v49Fuv + v49Fdir * ( 1.0 / 3.0 - 0.5 ) ).rgb +',
  '        texture2D( tDiffuse, v49Fuv + v49Fdir * ( 2.0 / 3.0 - 0.5 ) ).rgb',
  '      );',
  '      vec3 v49FrgbB = v49FrgbA * 0.5 + 0.25 * (',
  '        texture2D( tDiffuse, v49Fuv + v49Fdir * ( -0.5 ) ).rgb +',
  '        texture2D( tDiffuse, v49Fuv + v49Fdir * (  0.5 ) ).rgb',
  '      );',
  '      float v49LumaB = v49FxaaLuma( v49FrgbB );',
  '      vec3 v49Fpick = ( v49LumaB < v49LMin || v49LumaB > v49LMax ) ? v49FrgbA : v49FrgbB;',
  '      v49Fc = mix( v49FrgbA, v49Fpick, clamp( uFxaaParams3.y, 0.0, 1.0 ) );',
  '      // subpix — 저대비 계단을 모서리 평균으로 은은하게',
  '      float v49SubW = clamp( uFxaaParams.z * ( 1.0 - smoothstep( 0.06, 0.45, v49Range ) ) * 0.35, 0.0, 0.5 );',
  '      vec3 v49Favg4 = 0.25 * ( v49FLw + v49Fne + v49Fsw + v49Fse );',
  '      v49Fc = mix( v49Fc, v49Favg4, v49SubW );',
  '    }',
  '    // ── 미세 적응형 선명화 — 4-탭 크로스 · 헤일로 clamp',
  '    vec2 v49Soff = uFxaaTexel * uFxaaParams2.w;',
  '    vec3 v49Savg = 0.25 * (',
  '      texture2D( tDiffuse, v49Fuv + vec2( v49Soff.x, 0.0 ) ).rgb +',
  '      texture2D( tDiffuse, v49Fuv - vec2( v49Soff.x, 0.0 ) ).rgb +',
  '      texture2D( tDiffuse, v49Fuv + vec2( 0.0, v49Soff.y ) ).rgb +',
  '      texture2D( tDiffuse, v49Fuv - vec2( 0.0, v49Soff.y ) ).rgb',
  '    );',
  '    vec3 v49Sdelta = v49Fc - v49Savg;',
  '    float v49Scon = abs( v49FxaaLuma( v49Sdelta ) );',
  '    float v49Sadapt = mix( uFxaaParams3.x, 1.0, smoothstep( uFxaaParams2.z, uFxaaParams2.z * 3.0 + 0.02, v49Scon ) );',
  '    v49Fc = clamp( v49Fc + clamp( v49Sdelta * uFxaaParams2.x * v49Sadapt, vec3( -uFxaaParams2.y ), vec3( uFxaaParams2.y ) ), 0.0, 1.0 );',
  '    gl_FragColor = vec4( v49Fc, 1.0 );',
  '  } else {',
  '    gl_FragColor = vec4( v49Fc, 1.0 );',
  '  }',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const FXAA_SHADER_SOURCES = Object.freeze({
  vertex: FXAA_VERTEX_SHADER,
  fragment: FXAA_FRAGMENT_SHADER,
  uniforms: FXAA_UNIFORM_NAMES,
  programKey: 'v49-mobile-lite-fxaa-1',
});

export function normalizeFXAAOptions(opts) {
  const label = 'normalizeFXAAOptions';
  const o = assertOptionKeys(opts, FXAA_OPTION_KEYS, label);
  let preset = FXAA_DEFAULTS.preset;
  if (o.preset !== undefined) {
    if (typeof o.preset !== 'string' || !hasOwn(FXAA_PRESETS, o.preset)) throw new TypeError(label + ': preset 은 balanced|crisp|mobile 중 하나여야 합니다');
    preset = o.preset;
  }
  const base = FXAA_PRESETS[preset];
  const R = FXAA_RANGES;
  const pick = (k) => (o[k] === undefined ? base[k] : readNumRange(o[k], R[k], k, label));
  const edgeThreshold = pick('edgeThreshold');
  const edgeThresholdMin = pick('edgeThresholdMin');
  const subpix = pick('subpix');
  const spanMax = pick('spanMax');
  const sharpness = pick('sharpness');
  const sharpClamp = pick('sharpClamp');
  const sharpThreshold = pick('sharpThreshold');
  const sharpRadius = pick('sharpRadius');
  const adaptFloor = pick('adaptFloor');
  const maxBlend = pick('maxBlend');
  const width = o.width === undefined ? FXAA_DEFAULTS.width : readIntRange(o.width, R.width, 'width', label);
  const height = o.height === undefined ? FXAA_DEFAULTS.height : readIntRange(o.height, R.height, 'height', label);
  const halfFloat = o.halfFloat === undefined ? FXAA_DEFAULTS.halfFloat : readBool(o.halfFloat, 'halfFloat', label);
  const name = readName(o.name, FXAA_DEFAULTS.name, label);
  return Object.freeze({
    preset, edgeThreshold, edgeThresholdMin, subpix, spanMax, sharpness, sharpClamp, sharpThreshold, sharpRadius,
    adaptFloor, maxBlend, halfFloat, width, height, name,
  });
}

/** CPU 미러용 옵션 해석 — 누락 키는 프리셋/기본값으로 채운다(예외 없음). */
function fxaaOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const preset = typeof s.preset === 'string' && hasOwn(FXAA_PRESETS, s.preset) ? s.preset : FXAA_DEFAULTS.preset;
  const base = FXAA_PRESETS[preset];
  const pick = (k) => (isFiniteNum(s[k]) ? clamp(s[k], FXAA_RANGES[k][0], FXAA_RANGES[k][1]) : base[k]);
  return {
    preset, edgeThreshold: pick('edgeThreshold'), edgeThresholdMin: pick('edgeThresholdMin'), subpix: pick('subpix'),
    spanMax: pick('spanMax'), sharpness: pick('sharpness'), sharpClamp: pick('sharpClamp'), sharpThreshold: pick('sharpThreshold'),
    sharpRadius: pick('sharpRadius'), adaptFloor: pick('adaptFloor'), maxBlend: pick('maxBlend'),
    width: isFiniteNum(s.width) && isInt(s.width) ? clamp(s.width, FXAA_RANGES.width[0], FXAA_RANGES.width[1]) : FXAA_DEFAULTS.width,
    height: isFiniteNum(s.height) && isInt(s.height) ? clamp(s.height, FXAA_RANGES.height[0], FXAA_RANGES.height[1]) : FXAA_DEFAULTS.height,
  };
}

/** FXAA 루마 — Rec.601 가중(셰이더와 동일). */
export function fxaaLumaCPU(rgb) {
  return rgb[0] * LUMA_FXAA[0] + rgb[1] * LUMA_FXAA[1] + rgb[2] * LUMA_FXAA[2];
}

/** 저대비 평면 조기 종료 판정 — range >= max(edgeThresholdMin, lumaMax·edgeThreshold). */
export function fxaaShouldBlendCPU(range, lumaMax, opts) {
  const o = fxaaOptsCPU(opts);
  return range >= Math.max(o.edgeThresholdMin, lumaMax * o.edgeThreshold);
}

/** FXAA 3.11 방향 탐지 CPU 미러(4 모서리 루마). */
export function fxaaDetectCPU(lNW, lNE, lSW, lSE) {
  const lumaMin = Math.min(lNW, lNE, lSW, lSE);
  const lumaMax = Math.max(lNW, lNE, lSW, lSE);
  const dirX = -((lNW + lNE) - (lSW + lSE));
  const dirY = (lNW + lSW) - (lNE + lSE);
  const dirReduce = Math.max((lNW + lNE + lSW + lSE) * 0.25 * 0.125, 1 / 128);
  const rcpDirMin = 1 / (Math.min(Math.abs(dirX), Math.abs(dirY)) + dirReduce);
  return Object.freeze({ lumaMin, lumaMax, range: lumaMax - lumaMin, dirX, dirY, dirReduce, rcpDirMin });
}

/** FXAA 스무딩 전체 파라미터 미러 — 방향 벡터(UV 단위) · shouldBlend · subpix 가중. */
export function fxaaSmoothCPU(lNW, lNE, lSW, lSE, centerLuma, opts) {
  const o = fxaaOptsCPU(opts);
  const d = fxaaDetectCPU(lNW, lNE, lSW, lSE);
  const lMin = Math.min(d.lumaMin, isFiniteNum(centerLuma) ? centerLuma : d.lumaMin);
  const lMax = Math.max(d.lumaMax, isFiniteNum(centerLuma) ? centerLuma : d.lumaMax);
  const range = lMax - lMin;
  const shouldBlend = fxaaShouldBlendCPU(range, lMax, o);
  const maxSpan = o.spanMax;
  const dirX = clamp(d.dirX * d.rcpDirMin, -maxSpan, maxSpan) / o.width;
  const dirY = clamp(d.dirY * d.rcpDirMin, -maxSpan, maxSpan) / o.height;
  const subW = clamp(o.subpix * (1 - sstep(0.06, 0.45, range)) * 0.35, 0, 0.5);
  return Object.freeze({ lumaMin: lMin, lumaMax: lMax, range, shouldBlend, dirX, dirY, dirReduce: d.dirReduce, rcpDirMin: d.rcpDirMin, subW });
}

/** lumaB 가 [lumaMin, lumaMax] 밖이면 rgbA 채택(셰이더의 삼항 연산과 동일). */
export function fxaaChooseCPU(lumaB, lumaMin, lumaMax) {
  return lumaB < lumaMin || lumaMax < lumaB;
}

/** 미세 적응형 선명화 CPU 미러 — 4-탭 크로스 평균 대비 델타를 적응 게인·clamp 로 적용. */
export function fxaaSharpenCPU(center, avg, opts) {
  const o = fxaaOptsCPU(opts);
  const delta = [center[0] - avg[0], center[1] - avg[1], center[2] - avg[2]];
  const con = Math.abs(fxaaLumaCPU(delta));
  const thr = o.sharpThreshold;
  const adapt = lerp(o.adaptFloor, 1, sstep(thr, thr * 3 + 0.02, con));
  const g = o.sharpness * adapt;
  return [
    clamp(center[0] + clamp(delta[0] * g, -o.sharpClamp, o.sharpClamp), 0, 1),
    clamp(center[1] + clamp(delta[1] * g, -o.sharpClamp, o.sharpClamp), 0, 1),
    clamp(center[2] + clamp(delta[2] * g, -o.sharpClamp, o.sharpClamp), 0, 1),
  ];
}

export function createMobileLiteFXAA(THREE, opts) {
  const label = 'darkchoco_painterly_bevel_fxaa_v49.createMobileLiteFXAA';
  const ctors = ['Color', 'WebGLRenderTarget', 'ShaderMaterial', 'PlaneGeometry', 'Scene', 'OrthographicCamera', 'Mesh',
    'Vector2', 'Vector4', 'LinearFilter', 'RGBAFormat', 'UnsignedByteType', 'NoBlending'];
  assertThree(THREE, ctors, label);
  const o = normalizeFXAAOptions(opts);
  if (o.halfFloat) assertThree(THREE, ['HalfFloatType'], label);

  let disposed = false;
  let report = null;
  let renderCount = 0;
  const state = {
    preset: o.preset, enabled: true, width: o.width, height: o.height, halfFloat: o.halfFloat,
    renders: 0, disposed: false, name: o.name,
  };

  const rt = new THREE.WebGLRenderTarget(o.width, o.height, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: o.halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    stencilBuffer: false,
    depthBuffer: true,
  });
  const U = {
    tDiffuse: { value: rt.texture },
    uFxaaTexel: { value: new THREE.Vector2(1 / o.width, 1 / o.height) },
    uFxaaParams: { value: new THREE.Vector4(o.edgeThreshold, o.edgeThresholdMin, o.subpix, o.spanMax) },
    uFxaaParams2: { value: new THREE.Vector4(o.sharpness, o.sharpClamp, o.sharpThreshold, o.sharpRadius) },
    uFxaaParams3: { value: new THREE.Vector4(o.adaptFloor, o.maxBlend, 0, 1) }, // w = enabled
  };
  const material = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: FXAA_VERTEX_SHADER, fragmentShader: FXAA_FRAGMENT_SHADER,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  quadScene.add(quad);

  function applyPreset(name) {
    const p = FXAA_PRESETS[name];
    U.uFxaaParams.value.set(p.edgeThreshold, p.edgeThresholdMin, p.subpix, p.spanMax);
    U.uFxaaParams2.value.set(p.sharpness, p.sharpClamp, p.sharpThreshold, p.sharpRadius);
    U.uFxaaParams3.value.set(p.adaptFloor, p.maxBlend, 0, state.enabled ? 1 : 0);
    state.preset = name;
  }
  function setSize(width, height) {
    if (disposed) return false;
    if (!isFiniteNum(width) || !isInt(width) || !isFiniteNum(height) || !isInt(height)) return false;
    const w = clamp(width, FXAA_RANGES.width[0], FXAA_RANGES.width[1]);
    const h = clamp(height, FXAA_RANGES.height[0], FXAA_RANGES.height[1]);
    if (w === state.width && h === state.height) return true;
    state.width = w;
    state.height = h;
    rt.setSize(w, h);
    U.uFxaaTexel.value.set(1 / w, 1 / h);
    return true;
  }
  function present(renderer) {
    if (disposed || !renderer || typeof renderer.render !== 'function') return false;
    renderer.render(quadScene, quadCamera);
    return true;
  }
  function render(renderer, scene, camera) {
    if (disposed || !renderer || !scene || !camera) return false;
    if (!state.enabled) {
      renderer.render(scene, camera);
      return true;
    }
    const prevRT = typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null;
    const prevAutoClear = renderer.autoClear;
    const prevScissorTest = typeof renderer.getScissorTest === 'function' ? renderer.getScissorTest() : false;
    const prevViewport = new THREE.Vector4();
    const prevScissor = new THREE.Vector4();
    const hasVp = typeof renderer.getViewport === 'function';
    const hasSc = typeof renderer.getScissor === 'function';
    if (hasVp) renderer.getViewport(prevViewport);
    if (hasSc) renderer.getScissor(prevScissor);
    // 레거시 색관리: RT 패스의 배경(클리어)도 quad 에서 sRGB 출력되므로 배경색을 선형으로 바꿔 직접 렌더와 톤을 맞춘다.
    const legacy = !!(THREE.ColorManagement && THREE.ColorManagement.legacyMode !== false);
    let savedBackground = null;
    let savedClearColor = null;
    let savedClearAlpha = 1;
    if (legacy && typeof THREE.Color === 'function') {
      if (scene.background && scene.background.isColor) {
        savedBackground = scene.background;
        scene.background = savedBackground.clone().convertSRGBToLinear();
      } else if (!scene.background && typeof renderer.getClearColor === 'function' && typeof renderer.setClearColor === 'function') {
        savedClearColor = renderer.getClearColor(new THREE.Color()).clone();
        savedClearAlpha = typeof renderer.getClearAlpha === 'function' ? renderer.getClearAlpha() : 1;
        const lin = savedClearColor.clone().convertSRGBToLinear();
        renderer.setClearColor(lin, savedClearAlpha);
      }
    }
    // ── 1패스: 씬 → RenderTarget 1장
    renderer.setRenderTarget(rt);
    if (typeof renderer.setScissorTest === 'function') renderer.setScissorTest(false);
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if (savedBackground !== null) scene.background = savedBackground;
    if (savedClearColor !== null) renderer.setClearColor(savedClearColor, savedClearAlpha);
    // ── 전체화면 쿼드: RT 텍스처 → FXAA + 선명화 → 호출자 타깃/뷰포트
    renderer.setRenderTarget(prevRT);
    if (hasVp && typeof renderer.setViewport === 'function') renderer.setViewport(prevViewport);
    if (hasSc && typeof renderer.setScissor === 'function') renderer.setScissor(prevScissor);
    if (typeof renderer.setScissorTest === 'function') renderer.setScissorTest(prevScissorTest);
    renderer.autoClear = false;
    renderer.render(quadScene, quadCamera);
    renderer.autoClear = prevAutoClear;
    renderCount += 1;
    state.renders = renderCount;
    return true;
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  const setEdgeThreshold = (v) => setVec4Comp(U.uFxaaParams, 0, v, FXAA_RANGES.edgeThreshold);
  const setEdgeThresholdMin = (v) => setVec4Comp(U.uFxaaParams, 1, v, FXAA_RANGES.edgeThresholdMin);
  const setSubpix = (v) => setVec4Comp(U.uFxaaParams, 2, v, FXAA_RANGES.subpix);
  const setSpanMax = (v) => setVec4Comp(U.uFxaaParams, 3, v, FXAA_RANGES.spanMax);
  const setSharpness = (v) => setVec4Comp(U.uFxaaParams2, 0, v, FXAA_RANGES.sharpness);
  const setSharpClamp = (v) => setVec4Comp(U.uFxaaParams2, 1, v, FXAA_RANGES.sharpClamp);
  const setSharpThreshold = (v) => setVec4Comp(U.uFxaaParams2, 2, v, FXAA_RANGES.sharpThreshold);
  const setSharpRadius = (v) => setVec4Comp(U.uFxaaParams2, 3, v, FXAA_RANGES.sharpRadius);
  const setAdaptFloor = (v) => setVec4Comp(U.uFxaaParams3, 0, v, FXAA_RANGES.adaptFloor);
  const setMaxBlend = (v) => setVec4Comp(U.uFxaaParams3, 1, v, FXAA_RANGES.maxBlend);
  function setPreset(name) {
    if (disposed || typeof name !== 'string' || !hasOwn(FXAA_PRESETS, name)) return state.preset;
    applyPreset(name);
    return state.preset;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uFxaaParams3.value.w = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset, enabled: state.enabled, width: state.width, height: state.height, halfFloat: state.halfFloat,
      edgeThreshold: U.uFxaaParams.value.x, edgeThresholdMin: U.uFxaaParams.value.y, subpix: U.uFxaaParams.value.z, spanMax: U.uFxaaParams.value.w,
      sharpness: U.uFxaaParams2.value.x, sharpClamp: U.uFxaaParams2.value.y, sharpThreshold: U.uFxaaParams2.value.z, sharpRadius: U.uFxaaParams2.value.w,
      adaptFloor: U.uFxaaParams3.value.x, maxBlend: U.uFxaaParams3.value.y,
      renders: renderCount, disposed, name: state.name,
    });
  }
  function getStats() {
    return Object.freeze({
      renderTargets: 1, passes: 1, drawCallsAdded: 1, textures: 1, halfFloatUsed: o.halfFloat,
      rtWidth: state.width, rtHeight: state.height, quadVerts: geometry.attributes.position.count,
      quadTris: geometry.index ? geometry.index.count / 3 : 0, samples: 0, renders: renderCount, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    state.disposed = true;
    let errors = 0;
    try {
      quadScene.remove(quad);
      geometry.dispose();
      material.dispose();
      rt.dispose();
    } catch (e) { errors += 1; }
    state.enabled = false;
    U.uFxaaParams3.value.w = 0;
    report = Object.freeze({
      disposed: true, renderTargets: 1, geometries: 1, materials: 1, textures: 1, halfFloatUsed: o.halfFloat, errors,
    });
    return report;
  }

  return {
    kind: 'mobile_lite_fxaa', name: o.name, rt, renderTarget: rt, material, geometry, quad, quadScene, quadCamera, uniforms: U,
    render, present, setSize, setPreset, setEdgeThreshold, setEdgeThresholdMin, setSubpix, setSpanMax, setSharpness,
    setSharpClamp, setSharpThreshold, setSharpRadius, setAdaptFloor, setMaxBlend, setEnabled,
    getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const EdgeBevelSoftenerV49 = Object.freeze({
  id: 'EdgeBevelSoftenerV49', create: createEdgeBevelSoftener,
  defaults: BEVEL_DEFAULTS, ranges: BEVEL_RANGES, presets: BEVEL_PRESETS,
  uniformNames: BEVEL_UNIFORM_NAMES, shaderSources: BEVEL_SHADER_SOURCES,
  programKey: 'v49-edge-bevel-softener-1', patchKey: BEVEL_PATCH_KEY,
});
export const PainterlyToneColorV49 = Object.freeze({
  id: 'PainterlyToneColorV49', create: createPainterlyToneColor,
  defaults: PAINTERLY_DEFAULTS, ranges: PAINTERLY_RANGES, presets: PAINTERLY_PRESETS,
  uniformNames: PAINTERLY_UNIFORM_NAMES, shaderSources: PAINTERLY_SHADER_SOURCES,
  programKey: 'v49-painterly-tone-color-1', patchKey: PAINTERLY_PATCH_KEY,
});
export const MobileLiteFXAAV49 = Object.freeze({
  id: 'MobileLiteFXAAV49', create: createMobileLiteFXAA,
  defaults: FXAA_DEFAULTS, ranges: FXAA_RANGES, presets: FXAA_PRESETS,
  uniformNames: FXAA_UNIFORM_NAMES, shaderSources: FXAA_SHADER_SOURCES,
  programKey: 'v49-mobile-lite-fxaa-1', shaderKey: 'v49-mobile-lite-fxaa-1',
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION,
  BEVEL_PRESETS, BEVEL_DEFAULTS, BEVEL_RANGES, BEVEL_UNIFORM_NAMES, BEVEL_SHADER_SOURCES,
  PAINTERLY_PRESETS, PAINTERLY_DEFAULTS, PAINTERLY_RANGES, PAINTERLY_UNIFORM_NAMES, PAINTERLY_SHADER_SOURCES,
  FXAA_PRESETS, FXAA_DEFAULTS, FXAA_RANGES, FXAA_UNIFORM_NAMES, FXAA_SHADER_SOURCES,
  EdgeBevelSoftenerV49, PainterlyToneColorV49, MobileLiteFXAAV49,
  createEdgeBevelSoftener, createPainterlyToneColor, createMobileLiteFXAA,
  injectBevelVertex, injectBevelFragment, injectToneVertex, injectToneFragment,
  normalizeBevelOptions, normalizePainterlyOptions, normalizeFXAAOptions,
  bevelSampleCPU, bevelApplyCPU, painterlySampleCPU, painterlyGradeCPU,
  fxaaLumaCPU, fxaaShouldBlendCPU, fxaaDetectCPU, fxaaSmoothCPU, fxaaChooseCPU, fxaaSharpenCPU,
});
export default DEFAULT_EXPORT;
