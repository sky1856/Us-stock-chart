// darkchoco_astra_adaptive_gfx_adapter_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.22 (차기 24탄)
//   「ASTRA Visibility Engine #522 · Indirect Light #524 · GPU Texture Footprint Estimator #525 ·
//     WebGPU Capability Negotiation #526 ↔ 다크초코 v4.9 가시성 컬링·간접광 틴트·텍스처 예산·백엔드 협상 실전 어댑터」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~23탄/모바일/astra 코어 파일 무수정 ·
// import 없는(Three.js · 코어 모듈을 인자로 주입받는) 독립 어댑터 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(추가 0MB) · 라이트/드로우콜 0 · Math.random 없음 · DOM 없음 · 타이머 없음 · 결정론.
//
//  이 모듈은 새 렌더러가 아니라, main 에 병합된 ASTRA Adaptive Graphics 마지막 코어 4종의 계약 위에서
//  v4.9 의 가시성·간접광·텍스처 예산·백엔드 판단을 안전하게 연결하는 «접착제» 다.  코어 네임스페이스는 호주가 주입한다:
//    · #522 astra_visibility_reference_v1.mjs        → outsideFrustum (보수적 절두체 AABB 컬링) · certifiedOccluded (인증된 불투명 화면 사각형 오클루전)
//    · #524 astra_indirect_light_reference_v1.mjs    → indirectDiffuse (RGB 6로브 +X,-X,+Y,-Y,+Z,-Z 디퓨즈 간접광)
//    · #525 astra_gpu_texture_footprint_v1.mjs       → textureFootprint (텍스처 «논리» 페이로드 실측 — 드라이버 VRAM 아님)
//    · #526 astra_webgpu_negotiation_v1.mjs          → negotiateBackend (주입된 능력으로 WebGPU 협상 + WebGL2 폴백)
//
//  ■ ① AstraVisibilityAdapter — createAstraVisibilityAdapter(THREE, visRef, opts)
//    · Three.js Camera 의 projectionMatrix·matrixWorldInverse 로 절두체 6평면(내부 n·p + d ≥ 0)을 계산하고,
//      등록한 Mesh/Object3D 의 «월드 AABB»(geometry.boundingBox × matrixWorld 8모서리 · 그룹은 Box3.setFromObject)를
//      #522 outsideFrustum 에 그대로 넘겨 화면 밖 메시를 스킵한다.  코어 계약대로 «불확실/무효 입력은 가시 유지»
//      (null·NaN·범위 초과 AABB, 무효 평면 → 컬링하지 않음 = fail-open).
//    · 인증된 불투명 오클루전: 호스트가 certifiedOpaque:true 로 «불투명 재질» 을 인증한 오클루더만 등록할 수 있고(어댑터가 불투명도를
//      추정하지 않는다), #522 certifiedOccluded 계약은 그 위에 «화면 사각형 전체 피복 + 같은 프레임 깊이» 를 별도로 인증한다.
//      → coverageCertified(화면 사각형 전체 피복 인증)를 구분한다(DOT #7936529041 반영):
//        · 호스트가 screenRect(+far) 를 직접 줄 때만 기본 coverageCertified=true(호스트가 사각형 전체 피복을 인증한 것으로 본다).
//        · mesh 만 준 경우 어댑터가 구할 수 있는 것은 월드 AABB 투영 사각형(외접 상자)뿐이므로 기본 coverageCertified=false —
//          오클루전 판정에 쓰지 않고(가시 유지) activeOccluders·coverageUncertifiedOccluders 로 추적만 한다.
//          예: r147 RingGeometry(1,2,64) z=-5 + 작은 표적 z=-10 → 중앙 raycast 고리 0/표적 2 교차(고리 구멍으로 보임)인데도
//          AABB 사각형은 중앙을 덮어 오판했다. 호스트가 «실루엣이 AABB 사각형 전체를 불투명하게 덮는다» 고 인증할 때만
//          coverageCertified:true 를 넘긴다(뚫린 고리·창살·격자 X).
//      · coverageCertified 오클루더는 매 프레임 월드 AABB 8모서리(or screenRect)를 카메라로 투영해 화면 사각형 [0,1]²·시선 깊이(far)를
//      구한 뒤, 같은 프레임의 target(화면 사각형 + near 깊이)에 대해 #522 certifiedOccluded 로 «엄격 포함 + 깊이 분리»를
//      확인한다.  같은 프레임 정수(frame) · 같은 화면 사각형 계약을 어댑터가 보장한다.  화면 밖으로 걸친 사각형·
//      카메라 뒤 모서리·유효하지 않은 사각형은 인증하지 않는다(가시 유지).
//    · evaluate(camera) → 프레임 1회 평가(순수 — mesh 를 건드리지 않음) · cull(camera) → 평가 후 등록 mesh.visible 반영
//      (어댑터가 숨긴 mesh 는 이전 visible 값을 기억해 unregister/dispose 시 복원).
//    · 조작: registerTarget(id,{mesh?, bounds?, active?, meta?}) · unregisterTarget · clearTargets · setTargetActive ·
//      registerOccluder(id,{mesh?, screenRect?, far?, certifiedOpaque:true, coverageCertified?, meta?}) · unregisterOccluder · clearOccluders ·
//      evaluate(camera,{occlusion?}) · cull(camera,{occlusion?}) · stats() · inspect() · dispose() (멱등 — 숨긴 mesh 복원).
//    · 기본값: cullPadding 0 · maxTargets 256 · maxOccluders 32 · occlusionEnabled true.  옵션은 fail-closed.
//
//  ■ ② AstraIndirectLightAdapter — createAstraIndirectLightAdapter(THREE, giRef, opts)
//    · #524 간접광 RGB 6로브 프로브(setProbe(id, lobes))를 세 곳에 연결한다:
//        ⓐ Three.js 머티리얼 fill — registerMaterial(id,{material, probe, normal?, albedo?, ao?, metalness?, scale?, rim?, rimPower?})
//           → updateMaterial(id) 가 #524 indirectDiffuse 로 «노멀 방향 간접광» 을 계산해 material.emissive 에 «원래 emissive +
//           간접광×scale» 로 가산한다(원래 emissive 는 보존).
//        ⓑ 존 앰비언트·헤미스피어 틴트 — bindZone(id,{probe, hemisphere?, ambient?, scale?, skyNormal?, groundNormal?})
//           → ±X ±Y ±Z 6축 샘플로 sky(+Y) · ground(−Y) · ambient(6축 평균) 를 구해 HemisphereLight.color/groundColor ·
//           AmbientLight.color 만 갱신한다(호스트 라이트의 intensity·위치는 건드리지 않음 · unbind/dispose 시 원래 색 복원).
//        ⓒ 셰이더 림 — rim:true(기본) 머티리얼의 onBeforeCompile 을 체인 래핑해 MeshStandard/Physical r147 fragment 의
//           `#include <emissivemap_fragment>` 뒤에 프레넬 림 항(`uAstraIndirectRimColor` · `uAstraIndirectRimPower`)을
//           주입한다(6축 평균 간접광이 림 색 · 앵커가 없는 셰이더는 건드리지 않고 rimInjected:false 로 정직 보고).
//           기존 onBeforeCompile/customProgramCacheKey 는 보존·체이닝하고 unregister/dispose 시 원상 복구한다.
//    · diffuse({probe?, normal, albedo, ao?, metalness?}) → #524 단일 호출 결과 + 휘도 · zoneTint({...}) → 6축 틴트.
//    · 조작: setProbe · getProbe · hasProbe · removeProbe · listProbes · diffuse · zoneTint · bindZone · updateZone ·
//      updateAllZones · unbindZone · registerMaterial · updateMaterial · updateAllMaterials · unregisterMaterial ·
//      clearMaterials · clearZones · stats() · inspect() · dispose() (멱등 — 색·emissive·셰이더 훅 원상 복구).
//    · 기본값: maxProbes 32 · maxMaterials 128 · maxZones 32 · defaultScale 1 · defaultRimPower 2.5.  옵션은 fail-closed.
//    · #524 계약 그대로 metalness=1 이면 디퓨즈 간접광은 0 이다(금속은 반사 담당 — core 계약).
//
//  ■ ③ AstraGpuFootprintAndBackendAdapter — createAstraGpuFootprintAndBackendAdapter(footprintRef, webgpuRef, opts)
//    · #525 텍스처 원장: measure(descriptor) 가 textureFootprint 를 호출해 {bytes, levels} 를 실측(논리 페이로드 — 드라이버
//      VRAM·행 정렬·메타·스테이징 제외, #525 계약).  admit(id, descriptor) 는 «모바일 150MB 예산 게이트» — 추가 후 논리
//      바이트가 budgetBytes(150×1024×1024 = 157,286,400) 를 넘으면 admitted:false · reason:'budget-exceeded' 로 거부하고
//      원장에 등록하지 않는다(fail-closed).  중복 id · maxTextures 초과도 admitted:false 로 보고한다.
//      admitBatch(items) · checkBudget(additionalBytes) · budget() · snapshot() · getTexture · listTextures · unregister · clear.
//    · #526 백엔드 협상: negotiate(overrides?) → negotiateBackend({gpu, webgl, requiredFeatures, requiredLimits, preferWebGPU})
//      를 그대로 호출하고 결과를 {kind, reason, fallbackError, webgpu, webgl2Fallback, available, fallbackUsed, decision,
//      device?, context?} 로 정규화한다.  kind 'webgl' 이면 WebGL2 폴백 결정(사유 보존), 'unavailable' 이면 available:false.
//      기기는 호스트 소유(어댑터는 device/context 를 destroy 하지 않는다).  backendDecision() · currentBackend().
//    · 기본값: budgetMB 150 · maxTextures 256 · preferWebGPU true · requiredFeatures [] · requiredLimits {}.  옵션 fail-closed.
//    · 조작: measure · admit · admitBatch · checkBudget · budget · snapshot · getTexture · listTextures · unregister · clear ·
//      negotiate · backendDecision · currentBackend · stats() · inspect() · dispose() (멱등 — 원장/참조 정리, 기기 미파괴).
//
//  ■ ④ 통합 메타: BLOCK_META { id, version, kind:'adaptive-graphics', deps: ADAPTER_DEPENDENCY_IDS(#522 Visibility · #524 Indirect Light · #525 GPU Texture Footprint · #526 WebGPU Negotiation) } ·
//      BUDGET_META(어댑터 자체 부하 0 · 상한/기본값). kind 는 실제 범위(가시성 컬링·간접광·텍스처 예산·백엔드 협상)를 반영한다
//      (MUSE REVIEW #7936312505 — 'lighting' 은 가시성·예산·협상까지 담지 못함). dispose 이후 「동작」 메서드는 모두 DISPOSED_RESULT 를 반환한다.
//
//  ■ 검증: qa/test_darkchoco_v49_part24.js (실제 r147 three.min.js + main 의 #522/#524/#525/#526 코어 실연동 계약 테스트) ·
//          qa/v49_part24_preview.html + qa/smoke_darkchoco_v49_part24.py (Playwright WebGL2 실렌더 스모크) ·
//          python3 qa/lint_modules.py.
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_astra_adaptive_gfx_adapter_v49';
export const MODULE_VERSION = '49.22.0';

export const ASTRA_CORE_IDS = Object.freeze({
  visibility: 'astra_visibility_reference_v1',
  indirectLight: 'astra_indirect_light_reference_v1',
  gpuTextureFootprint: 'astra_gpu_texture_footprint_v1',
  webgpuNegotiation: 'astra_webgpu_negotiation_v1',
});
export const ADAPTER_DEPENDENCY_IDS = Object.freeze([
  ASTRA_CORE_IDS.visibility, ASTRA_CORE_IDS.indirectLight,
  ASTRA_CORE_IDS.gpuTextureFootprint, ASTRA_CORE_IDS.webgpuNegotiation,
]);
/** dispose 이후 「동작」 메서드가 공통으로 반환하는 동결 결과(다크초코 아스트라 어댑터 5종 공통 규약). */
export const DISPOSED_RESULT = Object.freeze({ ok: false, reason: 'disposed' });

/* ════════════════════════════════════════════════════════════════════════
   공용 검증·수학 유틸 (v4.9 모듈 규격과 동일 — fail-closed · 결정론)
   ════════════════════════════════════════════════════════════════════════ */
const MAX_COORD = 1e6;
const MAX_PLANE_COORD = 1e9;
const MIB = 1024 * 1024;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const cleanZero = (n) => (n === 0 ? 0 : n);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const errMessage = (e) => String(e && e.message !== undefined ? e.message : e).slice(0, 240);

function assertOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return cleanZero(v);
}
function readIntRange(v, range, name, label) {
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readBool(v, fallback, name, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
function requireId(v, label) {
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': id 는 1~64자 문자열이어야 합니다');
  return v;
}
function assertCore(core, fns, label) {
  if (!core || (typeof core !== 'object' && typeof core !== 'function')) throw new TypeError(label + ': 코어 모듈을 주입해야 합니다');
  for (const k of fns) if (typeof core[k] !== 'function') throw new TypeError(label + ': 코어에 ' + k + ' 함수가 필요합니다');
}

const freezeVec3 = (v) => Object.freeze([cleanZero(round6(v[0])), cleanZero(round6(v[1])), cleanZero(round6(v[2]))]);
const freezeRawVec3 = (v) => Object.freeze([cleanZero(v[0]), cleanZero(v[1]), cleanZero(v[2])]);
const mean3 = (list) => {
  const out = [0, 0, 0];
  for (const v of list) { out[0] += v[0]; out[1] += v[1]; out[2] += v[2]; }
  return [out[0] / list.length, out[1] / list.length, out[2] / list.length];
};
const luminance3 = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];

function readVec3(v, name, label) {
  if (!Array.isArray(v) || v.length !== 3) throw new TypeError(label + ': ' + name + ' 는 [x,y,z] 배열이어야 합니다');
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(v[i])) throw new TypeError(label + ': ' + name + '[' + i + '] 가 유한한 수가 아닙니다');
    if (Math.abs(v[i]) > MAX_COORD) throw new RangeError(label + ': ' + name + '[' + i + '] 범위 초과');
  }
  return [cleanZero(v[0]), cleanZero(v[1]), cleanZero(v[2])];
}
function readNormal(v, name, label) {
  const out = readVec3(v, name, label);
  const len = Math.hypot(out[0], out[1], out[2]);
  if (!(len > 1e-12)) throw new TypeError(label + ': ' + name + ' 가 0벡터입니다');
  return out;
}
function readAlbedo3(v, name, label) {
  if (!Array.isArray(v) || v.length !== 3) throw new TypeError(label + ': ' + name + ' 는 RGB 3원소 배열이어야 합니다');
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(v[i])) throw new TypeError(label + ': ' + name + '[' + i + '] 가 유한한 수가 아닙니다');
    if (v[i] < 0 || v[i] > 1) throw new RangeError(label + ': ' + name + '[' + i + '] 범위 0~1');
    out[i] = cleanZero(v[i]);
  }
  return out;
}
function readBounds(box, name, label) {
  if (!isPlainObject(box)) throw new TypeError(label + ': ' + name + ' 는 {min:[x,y,z], max:[x,y,z]} 객체여야 합니다');
  for (const k of Object.keys(box)) if (k !== 'min' && k !== 'max') throw new TypeError(label + ': ' + name + ' 알 수 없는 키 ' + k);
  const min = readVec3(box.min, name + '.min', label);
  const max = readVec3(box.max, name + '.max', label);
  for (let i = 0; i < 3; i += 1) if (min[i] > max[i]) throw new RangeError(label + ': ' + name + ' min > max (축 ' + i + ')');
  return Object.freeze({ min: freezeRawVec3(min), max: freezeRawVec3(max) });
}

/* ════════════════════════════════════════════════════════════════════════
   순수 행렬·투영 헬퍼 (Three.js Matrix4 column-major 16원소 · 코어에 위임하지 않는 기하 보조)
   ════════════════════════════════════════════════════════════════════════ */
function readMat4(input, name, label) {
  const e = input && input.elements ? input.elements : input;
  if (!e || typeof e.length !== 'number' || e.length !== 16) throw new TypeError(label + ': ' + name + ' 는 16원소 Matrix4 여야 합니다');
  const out = new Array(16);
  for (let i = 0; i < 16; i += 1) {
    const v = e[i];
    if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + '[' + i + '] 가 유한한 수가 아닙니다');
    out[i] = v;
  }
  return out;
}
function mulMat4(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      let s = 0;
      for (let k = 0; k < 4; k += 1) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}
const mat4Row = (m, r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
const add4 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
const sub4 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];

/**
 * 투영행렬 × 카메라 역월드행렬 → 절두체 6평면 [a,b,c,d] (내부: a·x + b·y + c·z + d ≥ 0 · left, right, bottom, top, near, far).
 * #522 outsideFrustum 계약(단위 노멀 · 유한 · |항|≤1e9)에 맞춰 정규화한다.  무효 평면은 [0,0,0,0] 로 두어
 * 코어가 «가시 유지(fail-open)» 를 반환하게 한다.
 */
export function computeFrustumPlanes(projectionMatrix, matrixWorldInverse) {
  const label = 'computeFrustumPlanes';
  const p = readMat4(projectionMatrix, 'projectionMatrix', label);
  const v = readMat4(matrixWorldInverse, 'matrixWorldInverse', label);
  const m = mulMat4(p, v);
  const r0 = mat4Row(m, 0); const r1 = mat4Row(m, 1); const r2 = mat4Row(m, 2); const r3 = mat4Row(m, 3);
  const raw = [
    add4(r3, r0), sub4(r3, r0),
    add4(r3, r1), sub4(r3, r1),
    add4(r3, r2), sub4(r3, r2),
  ];
  const planes = raw.map((pl) => {
    const len = Math.hypot(pl[0], pl[1], pl[2]);
    if (!(len >= 1e-12) || !pl.every(isFiniteNum) || len > 1e15) return Object.freeze([0, 0, 0, 0]);
    const inv = 1 / len;
    const out = [pl[0] * inv, pl[1] * inv, pl[2] * inv, pl[3] * inv];
    if (!out.every((x) => isFiniteNum(x) && Math.abs(x) <= MAX_PLANE_COORD)) return Object.freeze([0, 0, 0, 0]);
    return Object.freeze(out);
  });
  return Object.freeze(planes);
}

/**
 * 월드 AABB 8모서리를 카메라로 투영 → 화면 사각형(uv [0,1]²)·시선 깊이(near/far).
 * onScreen 이 true 일 때만 rect 가 유효하다(전 모서리가 카메라 앞 + 사각형이 [0,1] 안 + 양의 넓이) — #522 rect 계약.
 * 깊이는 view-space −z(카메라 전방이 양수) 의 최소/최대다.
 */
export function projectAabbToScreen(box, projectionMatrix, matrixWorldInverse) {
  const label = 'projectAabbToScreen';
  const b = readBounds(box, 'box', label);
  const p = readMat4(projectionMatrix, 'projectionMatrix', label);
  const v = readMat4(matrixWorldInverse, 'matrixWorldInverse', label);
  const vp = mulMat4(p, v);
  const xs = [b.min[0], b.max[0]]; const ys = [b.min[1], b.max[1]]; const zs = [b.min[2], b.max[2]];
  let uMin = Infinity; let uMax = -Infinity; let vMin = Infinity; let vMax = -Infinity;
  let near = Infinity; let far = -Infinity;
  let inFront = true; let finite = true;
  for (let i = 0; i < 8; i += 1) {
    const x = xs[i & 1]; const y = ys[(i >> 1) & 1]; const z = zs[(i >> 2) & 1];
    const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
    const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
    const depth = -vz;
    if (!isFiniteNum(depth)) { finite = false; continue; }
    if (depth < near) near = depth;
    if (depth > far) far = depth;
    if (!isFiniteNum(cw) || !(cw > 1e-9) || !isFiniteNum(cx) || !isFiniteNum(cy)) { inFront = false; continue; }
    const u = (cx / cw + 1) * 0.5;
    const w = (cy / cw + 1) * 0.5;
    if (u < uMin) uMin = u; if (u > uMax) uMax = u;
    if (w < vMin) vMin = w; if (w > vMax) vMax = w;
  }
  const depthOk = finite && isFiniteNum(near) && isFiniteNum(far);
  const onScreen = inFront && depthOk && uMin >= 0 && uMax <= 1 && vMin >= 0 && vMax <= 1 && uMin < uMax && vMin < vMax;
  const rect = onScreen ? Object.freeze({ min: Object.freeze([cleanZero(uMin), cleanZero(vMin)]), max: Object.freeze([cleanZero(uMax), cleanZero(vMax)]) }) : null;
  return Object.freeze({
    inFront,
    near: depthOk ? cleanZero(near) : null,
    far: depthOk ? cleanZero(far) : null,
    onScreen,
    rect,
    raw: Object.freeze({
      uMin: inFront && isFiniteNum(uMin) ? uMin : null, uMax: inFront && isFiniteNum(uMax) ? uMax : null,
      vMin: inFront && isFiniteNum(vMin) ? vMin : null, vMax: inFront && isFiniteNum(vMax) ? vMax : null,
    }),
  });
}

/**
 * Object3D 의 «월드 AABB»(보수적). geometry.boundingBox × matrixWorld 8모서리 변환 · geometry 없는 그룹은
 * THREE.Box3.setFromObject 폴백.  유효하지 않으면 null(호스트는 가시 유지 = fail-open).
 */
export function worldAabbOf(THREE, object, padding, label) {
  const pad = padding === undefined ? 0 : padding;
  if (!object || typeof object !== 'object') return null;
  if (typeof object.updateWorldMatrix === 'function') {
    try { object.updateWorldMatrix(true, false); } catch (e) { return null; }
  }
  const e = object.matrixWorld && object.matrixWorld.elements;
  if (!e || e.length !== 16) return null;
  const geo = object.geometry;
  let lmin = null; let lmax = null;
  if (geo && typeof geo === 'object') {
    let bb = geo.boundingBox;
    if (!bb && typeof geo.computeBoundingBox === 'function') {
      try { geo.computeBoundingBox(); bb = geo.boundingBox; } catch (err) { bb = null; }
    }
    if (bb && bb.min && bb.max && isFiniteNum(bb.min.x) && isFiniteNum(bb.min.y) && isFiniteNum(bb.min.z)
      && isFiniteNum(bb.max.x) && isFiniteNum(bb.max.y) && isFiniteNum(bb.max.z)) {
      lmin = [bb.min.x, bb.min.y, bb.min.z]; lmax = [bb.max.x, bb.max.y, bb.max.z];
    }
  }
  if (lmin) {
    if (!lmin.concat(lmax).every((x) => isFiniteNum(x) && Math.abs(x) <= MAX_COORD)) return null;
    const wmin = [Infinity, Infinity, Infinity]; const wmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i += 1) {
      const x = (i & 1) ? lmax[0] : lmin[0];
      const y = (i & 2) ? lmax[1] : lmin[1];
      const z = (i & 4) ? lmax[2] : lmin[2];
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (!isFiniteNum(wx) || !isFiniteNum(wy) || !isFiniteNum(wz)) return null;
      if (wx < wmin[0]) wmin[0] = wx; if (wx > wmax[0]) wmax[0] = wx;
      if (wy < wmin[1]) wmin[1] = wy; if (wy > wmax[1]) wmax[1] = wy;
      if (wz < wmin[2]) wmin[2] = wz; if (wz > wmax[2]) wmax[2] = wz;
    }
    const min = [wmin[0] - pad, wmin[1] - pad, wmin[2] - pad];
    const max = [wmax[0] + pad, wmax[1] + pad, wmax[2] + pad];
    if (!min.concat(max).every((v) => isFiniteNum(v) && Math.abs(v) <= MAX_PLANE_COORD)) return null;
    return { min, max };
  }
  if (THREE && typeof THREE.Box3 === 'function') {
    try {
      const box = new THREE.Box3().setFromObject(object);
      if (box && box.min && box.max) {
        const raw = [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z];
        if (!raw.every((v) => isFiniteNum(v) && Math.abs(v) <= MAX_PLANE_COORD)) return null;
        return {
          min: [box.min.x - pad, box.min.y - pad, box.min.z - pad],
          max: [box.max.x + pad, box.max.y + pad, box.max.z + pad],
        };
      }
    } catch (err) { return null; }
  }
  if (label) { /* 호출자는 null 을 invalid-bounds 로 다룬다 */ }
  return null;
}

const freezeAabb = (box) => Object.freeze({ min: freezeVec3(box.min), max: freezeVec3(box.max) });
const boxToCore = (box) => ({ min: [box.min[0], box.min[1], box.min[2]], max: [box.max[0], box.max[1], box.max[2]] });

/* ════════════════════════════════════════════════════════════════════════
   스펙 · 옵션 키 · 프리셋 (전부 동결 · fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
export const VISIBILITY_ADAPTER_OPTION_KEYS = Object.freeze(['name', 'cullPadding', 'maxTargets', 'maxOccluders', 'occlusionEnabled']);
export const VISIBILITY_TARGET_SPEC_KEYS = Object.freeze(['mesh', 'bounds', 'active', 'meta']);
export const VISIBILITY_OCCLUDER_SPEC_KEYS = Object.freeze(['mesh', 'screenRect', 'far', 'certifiedOpaque', 'coverageCertified', 'meta']);
export const VISIBILITY_EVALUATE_OPTION_KEYS = Object.freeze(['occlusion']);

export const INDIRECT_LIGHT_ADAPTER_OPTION_KEYS = Object.freeze(['name', 'defaultProbe', 'maxProbes', 'maxMaterials', 'maxZones', 'defaultScale', 'defaultRimPower']);
export const INDIRECT_DIFFUSE_QUERY_KEYS = Object.freeze(['probe', 'normal', 'albedo', 'ao', 'metalness']);
export const INDIRECT_ZONE_TINT_KEYS = Object.freeze(['probe', 'scale', 'skyNormal', 'groundNormal']);
export const INDIRECT_ZONE_SPEC_KEYS = Object.freeze(['probe', 'hemisphere', 'ambient', 'scale', 'skyNormal', 'groundNormal', 'meta']);
export const INDIRECT_MATERIAL_SPEC_KEYS = Object.freeze(['material', 'probe', 'normal', 'albedo', 'ao', 'metalness', 'scale', 'rim', 'rimPower', 'meta']);

export const GPU_FOOTPRINT_ADAPTER_OPTION_KEYS = Object.freeze(['name', 'budgetMB', 'maxTextures', 'gpu', 'webgl', 'requiredFeatures', 'requiredLimits', 'preferWebGPU']);
export const TEXTURE_DESCRIPTOR_KEYS = Object.freeze(['width', 'height', 'format', 'layers', 'mips', 'samples']);
export const NEGOTIATE_OVERRIDE_KEYS = Object.freeze(['gpu', 'webgl', 'requiredFeatures', 'requiredLimits', 'preferWebGPU']);
export const ADMIT_BATCH_ITEM_KEYS = Object.freeze(['id', 'descriptor']);

export const MOBILE_TEXTURE_BUDGET_MB = 150;
export const MOBILE_TEXTURE_BUDGET_BYTES = MOBILE_TEXTURE_BUDGET_MB * MIB;
/** #524 6로브 방향 순서: +X, -X, +Y, -Y, +Z, -Z. */
export const INDIRECT_LIGHT_AXIS_NORMALS = Object.freeze([
  Object.freeze([1, 0, 0]), Object.freeze([-1, 0, 0]),
  Object.freeze([0, 1, 0]), Object.freeze([0, -1, 0]),
  Object.freeze([0, 0, 1]), Object.freeze([0, 0, -1]),
]);

/* ════════════════════════════════════════════════════════════════════════
   ■ ① AstraVisibilityAdapter — createAstraVisibilityAdapter(THREE, visRef, opts)
   ════════════════════════════════════════════════════════════════════════ */
function readScreenRect(rect, name, label) {
  if (!isPlainObject(rect)) throw new TypeError(label + ': ' + name + ' 는 {min:[u,v], max:[u,v]} 객체여야 합니다');
  for (const k of Object.keys(rect)) if (k !== 'min' && k !== 'max') throw new TypeError(label + ': ' + name + ' 알 수 없는 키 ' + k);
  const read2 = (v, which) => {
    if (!Array.isArray(v) || v.length !== 2 || !v.every(isFiniteNum)) throw new TypeError(label + ': ' + name + '.' + which + ' 는 [u,v] 유한수 배열이어야 합니다');
    if (v[0] < 0 || v[1] < 0 || v[0] > 1 || v[1] > 1) throw new RangeError(label + ': ' + name + '.' + which + ' 범위 0~1');
    return [cleanZero(v[0]), cleanZero(v[1])];
  };
  const min = read2(rect.min, 'min'); const max = read2(rect.max, 'max');
  if (!(min[0] < max[0] && min[1] < max[1])) throw new RangeError(label + ': ' + name + ' 는 min < max 여야 합니다');
  return Object.freeze({ min: Object.freeze(min), max: Object.freeze(max) });
}

export function createAstraVisibilityAdapter(THREE, visRef, opts) {
  const label = 'astraVisibilityAdapter';
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Box3 !== 'function') throw new TypeError(label + ': THREE (Three.js r147 · THREE.Box3) 를 주입해야 합니다');
  assertCore(visRef, ['outsideFrustum', 'certifiedOccluded'], label + '.visRef');
  const o = assertOptionKeys(opts, VISIBILITY_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_visibility_adapter', label);
  const defaults = {
    cullPadding: o.cullPadding === undefined ? 0 : readNumRange(o.cullPadding, [0, 1000], 'cullPadding', label),
    maxTargets: o.maxTargets === undefined ? 256 : readIntRange(o.maxTargets, [1, 4096], 'maxTargets', label),
    maxOccluders: o.maxOccluders === undefined ? 32 : readIntRange(o.maxOccluders, [1, 256], 'maxOccluders', label),
    occlusionEnabled: readBool(o.occlusionEnabled, true, 'occlusionEnabled', label),
  };

  const state = { disposed: false, frame: 0, lastReport: null };
  const targets = new Map();
  const occluders = new Map();
  const counters = {
    frames: 0, evaluated: 0, visible: 0, frustumCulled: 0, occluded: 0, skippedInactive: 0,
    invalidBounds: 0, occluderTests: 0, coreCalls: 0, cullCalls: 0, meshesHidden: 0, meshesShown: 0,
  };
  let disposeReport = null;

  /** dispose 이후 「동작」 메서드는 예외 대신 DISPOSED_RESULT({ ok:false, reason:'disposed' }) 를 반환한다(어댑터 5종 공통 규약). */
  function isDisposed() { return state.disposed; }

  function registerTarget(id, spec) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.registerTarget');
    if (targets.has(tid)) throw new TypeError(label + '.registerTarget: 이미 등록된 표적 ' + tid);
    if (targets.size >= defaults.maxTargets) throw new RangeError(label + '.registerTarget: 표적 상한 ' + defaults.maxTargets);
    const s = assertOptionKeys(spec, VISIBILITY_TARGET_SPEC_KEYS, label + '.registerTarget');
    const hasMesh = s.mesh !== undefined && s.mesh !== null;
    const hasBounds = s.bounds !== undefined && s.bounds !== null;
    if (hasMesh !== true && hasBounds !== true) throw new TypeError(label + '.registerTarget: mesh 또는 bounds 가 필요합니다');
    if (hasMesh && typeof s.mesh !== 'object') throw new TypeError(label + '.registerTarget: mesh 는 Object3D 여야 합니다');
    const bounds = hasBounds ? readBounds(s.bounds, 'bounds', label + '.registerTarget') : null;
    const active = readBool(s.active, true, 'active', label + '.registerTarget');
    const rec = { id: tid, mesh: hasMesh ? s.mesh : null, bounds, active, meta: s.meta === undefined ? null : s.meta, hiddenByAdapter: false, prevVisible: true };
    targets.set(tid, rec);
    const release = () => unregisterTarget(tid);
    return Object.freeze({ kind: 'astra_visibility_target_handle', id: tid, unregister: release, release });
  }
  function restoreHidden(rec) {
    if (rec && rec.hiddenByAdapter && rec.mesh && typeof rec.mesh.visible === 'boolean') {
      rec.mesh.visible = rec.prevVisible === true;
    }
    if (rec) rec.hiddenByAdapter = false;
  }
  function unregisterTarget(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.unregisterTarget');
    const rec = targets.get(tid);
    if (!rec) return false;
    restoreHidden(rec);
    return targets.delete(tid);
  }
  function clearTargets() {
    if (isDisposed()) return DISPOSED_RESULT;
    for (const rec of targets.values()) restoreHidden(rec);
    const n = targets.size;
    targets.clear();
    return n;
  }
  function setTargetActive(id, active) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.setTargetActive');
    const rec = targets.get(tid);
    if (!rec) throw new TypeError(label + '.setTargetActive: 등록되지 않은 표적 ' + tid);
    if (typeof active !== 'boolean') throw new TypeError(label + '.setTargetActive: active 는 boolean 이어야 합니다');
    rec.active = active;
    return rec.active;
  }

  function registerOccluder(id, spec) {
    if (isDisposed()) return DISPOSED_RESULT;
    const oid = requireId(id, label + '.registerOccluder');
    if (occluders.has(oid)) throw new TypeError(label + '.registerOccluder: 이미 등록된 오클루더 ' + oid);
    if (occluders.size >= defaults.maxOccluders) throw new RangeError(label + '.registerOccluder: 오클루더 상한 ' + defaults.maxOccluders);
    const s = assertOptionKeys(spec, VISIBILITY_OCCLUDER_SPEC_KEYS, label + '.registerOccluder');
    if (s.certifiedOpaque !== true) throw new TypeError(label + '.registerOccluder: #522 계약 — 호스트가 certifiedOpaque:true 로 인증한 불투명 오클루더만 등록합니다');
    if (s.coverageCertified !== undefined && typeof s.coverageCertified !== 'boolean') throw new TypeError(label + '.registerOccluder: coverageCertified 는 boolean 이어야 합니다');
    const hasMesh = s.mesh !== undefined && s.mesh !== null;
    const hasRect = s.screenRect !== undefined && s.screenRect !== null;
    if (hasMesh && typeof s.mesh !== 'object') throw new TypeError(label + '.registerOccluder: mesh 는 Object3D 여야 합니다');
    if (!hasMesh && !hasRect) throw new TypeError(label + '.registerOccluder: mesh 또는 screenRect(+far) 가 필요합니다');
    const screenRect = hasRect ? readScreenRect(s.screenRect, 'screenRect', label + '.registerOccluder') : null;
    let far = null;
    if (hasRect) {
      if (s.far === undefined) throw new TypeError(label + '.registerOccluder: screenRect 와 함께 far(시선 깊이)가 필요합니다');
      far = readNumRange(s.far, [1e-6, MAX_COORD], 'far', label + '.registerOccluder');
    }
    // 불투명 재질 인증(certifiedOpaque) ≠ 화면 사각형 전체 피복 인증(coverageCertified) — DOT #7936529041(링 기하 반례) 반영.
    //  · screenRect 를 호스트가 직접 준 경우: #522 계약대로 «호스트가 사각형 전체 피복을 인증» 한 것으로 본다(기본 true).
    //  · mesh 만 준 경우: 어댑터가 얻는 것은 월드 AABB 투영 사각형(외접 상자)뿐 — 전체 피복 증명이 아니다 → 기본 false(오클루전에 쓰지 않음).
    //    실루엣이 AABB 사각형 전체를 불투명하게 덮는다고 호스트가 인증할 때만 coverageCertified:true 를 넘긴다.
    const coverageCertified = s.coverageCertified === undefined ? hasRect : s.coverageCertified === true;
    const rec = { id: oid, mesh: hasMesh ? s.mesh : null, screenRect, far, certifiedOpaque: true, coverageCertified, meta: s.meta === undefined ? null : s.meta };
    occluders.set(oid, rec);
    const release = () => unregisterOccluder(oid);
    return Object.freeze({ kind: 'astra_visibility_occluder_handle', id: oid, unregister: release, release });
  }
  function unregisterOccluder(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const oid = requireId(id, label + '.unregisterOccluder');
    return occluders.delete(oid);
  }
  function clearOccluders() {
    if (isDisposed()) return DISPOSED_RESULT;
    const n = occluders.size;
    occluders.clear();
    return n;
  }

  function readCamera(camera, fnLabel) {
    if (!camera || typeof camera !== 'object') throw new TypeError(label + '.' + fnLabel + ': Camera 가 필요합니다');
    if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld(true);
    if (!camera.projectionMatrix || !camera.matrixWorldInverse) throw new TypeError(label + '.' + fnLabel + ': Camera 에 projectionMatrix·matrixWorldInverse 가 필요합니다');
    const proj = readMat4(camera.projectionMatrix, 'camera.projectionMatrix', label + '.' + fnLabel);
    const view = readMat4(camera.matrixWorldInverse, 'camera.matrixWorldInverse', label + '.' + fnLabel);
    return { proj, view };
  }

  function evaluate(camera, queryOpts) {
    if (isDisposed()) return DISPOSED_RESULT;
    const q = assertOptionKeys(queryOpts, VISIBILITY_EVALUATE_OPTION_KEYS, label + '.evaluate');
    const occlusionOn = readBool(q.occlusion, defaults.occlusionEnabled, 'occlusion', label + '.evaluate');
    const cam = readCamera(camera, 'evaluate');
    const frame = state.frame + 1;
    state.frame = frame;
    counters.frames += 1;
    let callCoreCalls = 0;
    const planes = computeFrustumPlanes(cam.proj, cam.view);

    // 오클루더 화면 사각형·far 를 «같은 프레임» 에 계산한다.
    //  coverageCertified !== true 인 오클루더(AABB 외접 사각형만 있는 mesh 등)는 피복 인증이 없어 오클루전 판정에 쓰지 않는다(fail-open).
    const occluderFrames = [];
    let coverageUncertified = 0;
    for (const oc of occluders.values()) {
      if (oc.coverageCertified !== true) { coverageUncertified += 1; continue; }
      if (oc.screenRect) {
        occluderFrames.push({ id: oc.id, min: oc.screenRect.min, max: oc.screenRect.max, far: oc.far, frame, source: 'screenRect', coverageCertified: true });
        continue;
      }
      const box = worldAabbOf(THREE, oc.mesh, 0, label + '.occluder[' + oc.id + ']');
      if (!box) continue;
      const proj = projectAabbToScreen(box, cam.proj, cam.view);
      if (!proj.onScreen || !(proj.far > 0)) continue;
      occluderFrames.push({ id: oc.id, min: proj.rect.min, max: proj.rect.max, far: proj.far, frame, source: 'mesh', coverageCertified: true });
    }

    const results = [];
    let visibleCount = 0; let frustumCount = 0; let occludedCount = 0; let inactiveCount = 0; let invalidCount = 0; let occluderTests = 0;
    for (const t of targets.values()) {
      if (!t.active) {
        inactiveCount += 1;
        results.push(Object.freeze({ id: t.id, visible: true, culled: false, active: false, reason: 'inactive', meta: t.meta }));
        continue;
      }
      let box = null;
      if (t.bounds) box = { min: t.bounds.min.concat(), max: t.bounds.max.concat() };
      else box = worldAabbOf(THREE, t.mesh, defaults.cullPadding, label + '.target[' + t.id + ']');
      if (!box) {
        invalidCount += 1;
        results.push(Object.freeze({ id: t.id, visible: true, culled: false, active: true, reason: 'invalid-bounds', meta: t.meta }));
        continue;
      }
      counters.evaluated += 1;
      const coreBox = boxToCore(box);
      // #522 보수적 절두체 컬링 — 무효/불확실 입력이면 코어가 false(가시 유지)를 돌려준다.
      const outside = visRef.outsideFrustum(coreBox, planes) === true;
      callCoreCalls += 1;
      counters.coreCalls += 1;
      if (outside) {
        frustumCount += 1;
        counters.frustumCulled += 1;
        results.push(Object.freeze({ id: t.id, visible: false, culled: true, active: true, reason: 'frustum', box: freezeAabb(box), meta: t.meta }));
        continue;
      }
      let screen = null; let targetNear = null; let occludedBy = null; let occluderFar = null;
      if (occlusionOn && occluderFrames.length > 0) {
        const tproj = projectAabbToScreen(box, cam.proj, cam.view);
        if (tproj.onScreen && tproj.near > 0) {
          screen = tproj.rect;
          targetNear = tproj.near;
          const targetObj = { min: [tproj.rect.min[0], tproj.rect.min[1]], max: [tproj.rect.max[0], tproj.rect.max[1]], near: tproj.near, frame };
          for (const occ of occluderFrames) {
            occluderTests += 1;
            callCoreCalls += 1;
            counters.coreCalls += 1;
            const occObj = { min: [occ.min[0], occ.min[1]], max: [occ.max[0], occ.max[1]], far: occ.far, frame: occ.frame, certifiedOpaque: true };
            if (visRef.certifiedOccluded(targetObj, occObj, frame) === true) {
              occludedBy = occ.id; occluderFar = occ.far;
              break;
            }
          }
        }
      }
      if (occludedBy !== null) {
        occludedCount += 1;
        counters.occluded += 1;
        results.push(Object.freeze({
          id: t.id, visible: false, culled: true, active: true, reason: 'occluded', occludedBy,
          box: freezeAabb(box), screen, near: round6(targetNear), occluderFar: round6(occluderFar), meta: t.meta,
        }));
      } else {
        visibleCount += 1;
        counters.visible += 1;
        results.push(Object.freeze({
          id: t.id, visible: true, culled: false, active: true, reason: 'visible',
          box: freezeAabb(box), screen, near: targetNear === null ? null : round6(targetNear), meta: t.meta,
        }));
      }
    }
    counters.occluderTests += occluderTests;
    const visibleIds = []; const culledIds = [];
    for (const r of results) {
      if (r.active !== true) continue;
      if (r.visible) visibleIds.push(r.id); else culledIds.push(r.id);
    }
    const report = Object.freeze({
      kind: 'astra_visibility_frame', name, frame,
      targets: targets.size, occluders: occluders.size,
      counts: Object.freeze({
        visible: visibleCount, frustumCulled: frustumCount, occluded: occludedCount,
        skippedInactive: inactiveCount, invalidBounds: invalidCount, occluderTests, coreCalls: callCoreCalls,
        coverageUncertified,
      }),
      visibleIds: Object.freeze(visibleIds),
      culledIds: Object.freeze(culledIds),
      results: Object.freeze(results),
      coverageUncertifiedOccluders: coverageUncertified,
      activeOccluders: Object.freeze(occluderFrames.map((oc) => Object.freeze({
        id: oc.id, min: oc.min, max: oc.max, far: round6(oc.far), source: oc.source, coverageCertified: true,
      }))),
      occlusionEnabled: occlusionOn,
      config: Object.freeze({ cullPadding: defaults.cullPadding, occlusionEnabled: defaults.occlusionEnabled }),
    });
    state.lastReport = report;
    return report;
  }

  function cull(camera, queryOpts) {
    if (isDisposed()) return DISPOSED_RESULT;
    const report = evaluate(camera, queryOpts);
    const hidden = []; const shown = [];
    for (const r of report.results) {
      const t = targets.get(r.id);
      if (!t || !t.mesh || typeof t.mesh.visible !== 'boolean') continue;
      // 비활성·무효 바운드는 «가시 유지(fail-open)» 이므로 이전 프레임에 숨겼던 mesh 도 복원한다.
      if (r.visible) {
        if (t.hiddenByAdapter) {
          t.mesh.visible = t.prevVisible === true;
          t.hiddenByAdapter = false;
          counters.meshesShown += 1;
        }
        shown.push(r.id);
      } else {
        if (!t.hiddenByAdapter) {
          t.prevVisible = t.mesh.visible;
          t.hiddenByAdapter = true;
          counters.meshesHidden += 1;
        }
        t.mesh.visible = false;
        hidden.push(r.id);
      }
    }
    counters.cullCalls += 1;
    return Object.freeze({
      ...report,
      applied: Object.freeze({ hidden: Object.freeze(hidden), shown: Object.freeze(shown), hiddenCount: hidden.length, shownCount: shown.length }),
    });
  }

  function stats() {
    return Object.freeze({
      kind: 'astra_visibility_adapter', name,
      frames: counters.frames, evaluated: counters.evaluated, visible: counters.visible,
      frustumCulled: counters.frustumCulled, occluded: counters.occluded, skippedInactive: counters.skippedInactive,
      invalidBounds: counters.invalidBounds, occluderTests: counters.occluderTests, coreCalls: counters.coreCalls,
      cullCalls: counters.cullCalls, meshesHidden: counters.meshesHidden, meshesShown: counters.meshesShown,
      targets: targets.size, occluders: occluders.size, frame: state.frame, disposed: state.disposed,
    });
  }
  function inspect() {
    const tList = [];
    for (const t of targets.values()) {
      tList.push(Object.freeze({ id: t.id, active: t.active, hasMesh: !!t.mesh, hasBounds: !!t.bounds, hiddenByAdapter: t.hiddenByAdapter, meta: t.meta }));
    }
    const oList = [];
    for (const oc of occluders.values()) {
      oList.push(Object.freeze({ id: oc.id, certifiedOpaque: oc.certifiedOpaque, coverageCertified: oc.coverageCertified, hasMesh: !!oc.mesh, hasScreenRect: !!oc.screenRect, far: oc.far, meta: oc.meta }));
    }
    return Object.freeze({
      kind: 'astra_visibility_adapter', id: MODULE_ID, version: MODULE_VERSION, name, disposed: state.disposed,
      options: Object.freeze({ ...defaults }),
      stats: stats(), targets: Object.freeze(tList), occluders: Object.freeze(oList),
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    state.disposed = true;
    let restored = 0;
    for (const t of targets.values()) {
      if (t.hiddenByAdapter) restored += 1;
      restoreHidden(t);
    }
    const targetsCleared = targets.size; const occludersCleared = occluders.size;
    targets.clear(); occluders.clear();
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_visibility_adapter', name,
      targetsCleared, occludersCleared, meshesRestored: restored,
      frames: counters.frames, evaluated: counters.evaluated, frustumCulled: counters.frustumCulled,
      occluded: counters.occluded, coreCalls: counters.coreCalls,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_visibility_adapter', name,
    get disposed() { return state.disposed; },
    get frame() { return state.frame; },
    registerTarget, unregisterTarget, clearTargets, setTargetActive,
    registerOccluder, unregisterOccluder, clearOccluders,
    evaluate, cull, stats, inspect, dispose,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② AstraIndirectLightAdapter — createAstraIndirectLightAdapter(THREE, giRef, opts)
   ════════════════════════════════════════════════════════════════════════ */
const RIM_ANCHOR = '#include <emissivemap_fragment>';
const RIM_COMMON_ANCHOR = '#include <common>';
const RIM_UNIFORM_DECL = '\nuniform vec3 uAstraIndirectRimColor;\nuniform float uAstraIndirectRimPower;\n';
const RIM_GLSL = '\n\t{\n\t\tfloat astraIndirectRim = pow( 1.0 - clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 ), uAstraIndirectRimPower );\n\t\ttotalEmissiveRadiance += uAstraIndirectRimColor * astraIndirectRim;\n\t}\n';

function readLobes(lobes, label) {
  if (!Array.isArray(lobes) || lobes.length !== 6) throw new TypeError(label + ': lobes 는 6방향(+X,-X,+Y,-Y,+Z,-Z) RGB 배열 6개여야 합니다');
  const out = [];
  for (let i = 0; i < 6; i += 1) {
    const c = lobes[i];
    if (!Array.isArray(c) || c.length !== 3) throw new TypeError(label + ': lobes[' + i + '] 는 RGB 3원소 배열이어야 합니다');
    for (let k = 0; k < 3; k += 1) {
      const v = c[k];
      if (!isFiniteNum(v)) throw new TypeError(label + ': lobes[' + i + '][' + k + '] 가 유한한 수가 아닙니다');
      if (v < 0 || v > 65504) throw new RangeError(label + ': lobes[' + i + '][' + k + '] 범위 0~65504');
    }
    out.push(Object.freeze([cleanZero(c[0]), cleanZero(c[1]), cleanZero(c[2])]));
  }
  return Object.freeze(out);
}

/** #524 indirectDiffuse 위임 — RGB 동결 배열 반환(원시 정밀값). */
export function indirectDiffuseAt(giRef, lobes, query) {
  const label = 'indirectDiffuseAt';
  assertCore(giRef, ['indirectDiffuse'], label + '.giRef');
  const q = assertOptionKeys(query, ['normal', 'albedo', 'ao', 'metalness'], label);
  const lb = readLobes(lobes, label + '.lobes');
  const normal = readNormal(q.normal, 'normal', label);
  const albedo = readAlbedo3(q.albedo, 'albedo', label);
  const ao = q.ao === undefined ? 1 : readNumRange(q.ao, [0, 1], 'ao', label);
  const metalness = q.metalness === undefined ? 0 : readNumRange(q.metalness, [0, 1], 'metalness', label);
  const out = giRef.indirectDiffuse({ normal: [normal[0], normal[1], normal[2]], lobes: lb, albedo: [albedo[0], albedo[1], albedo[2]], ao, metalness });
  if (!Array.isArray(out) || out.length !== 3 || !out.every((v) => isFiniteNum(v) && v >= 0)) {
    throw new Error(label + ': #524 indirectDiffuse 결과가 RGB 3원소 유한수 배열이 아닙니다');
  }
  return freezeRawVec3(out);
}

function restoreProperty(obj, key, desc) {
  if (desc) Object.defineProperty(obj, key, desc);
  else { try { delete obj[key]; } catch (e) { /* 무시 — defineProperty 실패 시 호출부가 이미 원복했다 */ } }
}

export function createAstraIndirectLightAdapter(THREE, giRef, opts) {
  const label = 'astraIndirectLightAdapter';
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Color !== 'function') throw new TypeError(label + ': THREE (Three.js r147 · THREE.Color) 를 주입해야 합니다');
  assertCore(giRef, ['indirectDiffuse'], label + '.giRef');
  const o = assertOptionKeys(opts, INDIRECT_LIGHT_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_indirect_light_adapter', label);
  const defaults = {
    defaultProbe: o.defaultProbe === undefined ? null : requireId(o.defaultProbe, label + '.defaultProbe'),
    maxProbes: o.maxProbes === undefined ? 32 : readIntRange(o.maxProbes, [1, 256], 'maxProbes', label),
    maxMaterials: o.maxMaterials === undefined ? 128 : readIntRange(o.maxMaterials, [1, 1024], 'maxMaterials', label),
    maxZones: o.maxZones === undefined ? 32 : readIntRange(o.maxZones, [1, 256], 'maxZones', label),
    defaultScale: o.defaultScale === undefined ? 1 : readNumRange(o.defaultScale, [0, 64], 'defaultScale', label),
    defaultRimPower: o.defaultRimPower === undefined ? 2.5 : readNumRange(o.defaultRimPower, [0.5, 16], 'defaultRimPower', label),
  };

  const state = { disposed: false };
  const probes = new Map();
  const materials = new Map();
  const zones = new Map();
  const counters = { probes: 0, diffuseCalls: 0, zoneUpdates: 0, materialUpdates: 0, coreCalls: 0, probesRemoved: 0 };
  let disposeReport = null;

  /** dispose 이후 「동작」 메서드는 예외 대신 DISPOSED_RESULT({ ok:false, reason:'disposed' }) 를 반환한다(어댑터 5종 공통 규약). */
  function isDisposed() { return state.disposed; }

  /* ── #524 호출 (계수 포함) ── */
  function sample(lobes, normal, albedo, ao, metalness) {
    const out = giRef.indirectDiffuse({ normal: [normal[0], normal[1], normal[2]], lobes, albedo: [albedo[0], albedo[1], albedo[2]], ao, metalness });
    if (!Array.isArray(out) || out.length !== 3 || !out.every((v) => isFiniteNum(v) && v >= 0)) {
      throw new Error(label + ': #524 indirectDiffuse 결과가 RGB 3원소 유한수 배열이 아닙니다');
    }
    counters.coreCalls += 1;
    return [cleanZero(out[0]), cleanZero(out[1]), cleanZero(out[2])];
  }
  function sampleAxis6(lobes, albedo, ao, metalness) {
    return INDIRECT_LIGHT_AXIS_NORMALS.map((n) => sample(lobes, n, albedo, ao, metalness));
  }

  /* ── 프로브 ── */
  function setProbe(id, lobes) {
    if (isDisposed()) return DISPOSED_RESULT;
    const pid = requireId(id, label + '.setProbe');
    if (!probes.has(pid) && probes.size >= defaults.maxProbes) throw new RangeError(label + '.setProbe: 프로브 상한 ' + defaults.maxProbes);
    const lb = readLobes(lobes, label + '.setProbe');
    const rec = { id: pid, lobes: lb };
    probes.set(pid, rec);
    counters.probes = probes.size;
    let maxLobe = 0;
    for (const c of lb) for (const v of c) if (v > maxLobe) maxLobe = v;
    return Object.freeze({ id: pid, lobes: lb, mean: freezeVec3(mean3(lb)), maxLobe: round6(maxLobe) });
  }
  function getProbe(id) {
    const pid = requireId(id, label + '.getProbe');
    const rec = probes.get(pid);
    if (!rec) throw new TypeError(label + '.getProbe: 등록되지 않은 프로브 ' + pid);
    return Object.freeze({ id: rec.id, lobes: rec.lobes });
  }
  function hasProbe(id) {
    return typeof id === 'string' && probes.has(id);
  }
  function listProbes() {
    return Object.freeze(Array.from(probes.keys()));
  }
  function countProbeRefs(pid) {
    let n = 0;
    for (const r of materials.values()) if (r.probeRef === pid) n += 1;
    for (const z of zones.values()) if (z.probeRef === pid) n += 1;
    return n;
  }
  function removeProbe(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const pid = requireId(id, label + '.removeProbe');
    if (!probes.has(pid)) return false;
    const refs = countProbeRefs(pid);
    if (refs > 0) throw new Error(label + '.removeProbe: 프로브 ' + pid + ' 를 참조하는 머티리얼/존이 ' + refs + '개 있습니다');
    const ok = probes.delete(pid);
    if (ok) counters.probesRemoved += 1;
    counters.probes = probes.size;
    return ok;
  }
  function resolveProbe(input, who) {
    if (input === undefined || input === null) {
      if (!defaults.defaultProbe) throw new TypeError(label + '. ' + who + ': probe 가 필요합니다');
      const rec = probes.get(defaults.defaultProbe);
      if (!rec) throw new TypeError(label + '. ' + who + ': 기본 프로브 ' + defaults.defaultProbe + ' 가 없습니다');
      return { id: rec.id, lobes: rec.lobes };
    }
    if (typeof input === 'string') {
      const rec = probes.get(input);
      if (!rec) throw new TypeError(label + '. ' + who + ': 등록되지 않은 프로브 ' + input);
      return { id: rec.id, lobes: rec.lobes };
    }
    return { id: null, lobes: readLobes(input, label + '. ' + who) };
  }

  /* ── 단일 디퓨즈 ── */
  function diffuse(query) {
    if (isDisposed()) return DISPOSED_RESULT;
    const q = assertOptionKeys(query, INDIRECT_DIFFUSE_QUERY_KEYS, label + '.diffuse');
    const pr = resolveProbe(q.probe, 'diffuse');
    const normal = readNormal(q.normal, 'normal', label + '.diffuse');
    const albedo = readAlbedo3(q.albedo, 'albedo', label + '.diffuse');
    const ao = q.ao === undefined ? 1 : readNumRange(q.ao, [0, 1], 'ao', label + '.diffuse');
    const metalness = q.metalness === undefined ? 0 : readNumRange(q.metalness, [0, 1], 'metalness', label + '.diffuse');
    const before = counters.coreCalls;
    const rgb = sample(pr.lobes, normal, albedo, ao, metalness);
    counters.diffuseCalls += 1;
    return Object.freeze({
      probeId: pr.id, rgb: freezeVec3(rgb), raw: freezeRawVec3(rgb), luminance: round6(luminance3(rgb)),
      normal: freezeRawVec3(normal), albedo: freezeRawVec3(albedo), ao, metalness, coreCalls: counters.coreCalls - before,
    });
  }

  /* ── 존 틴트(6축 + sky/ground) ── */
  function zoneTint(query) {
    if (isDisposed()) return DISPOSED_RESULT;
    const q = assertOptionKeys(query, INDIRECT_ZONE_TINT_KEYS, label + '.zoneTint');
    const pr = resolveProbe(q.probe, 'zoneTint');
    const scale = q.scale === undefined ? defaults.defaultScale : readNumRange(q.scale, [0, 64], 'scale', label + '.zoneTint');
    const skyNormal = q.skyNormal === undefined ? [0, 1, 0] : readNormal(q.skyNormal, 'skyNormal', label + '.zoneTint');
    const groundNormal = q.groundNormal === undefined ? [0, -1, 0] : readNormal(q.groundNormal, 'groundNormal', label + '.zoneTint');
    const before = counters.coreCalls;
    const axis = sampleAxis6(pr.lobes, [1, 1, 1], 1, 0);
    const isUp = skyNormal[0] === 0 && skyNormal[1] === 1 && skyNormal[2] === 0;
    const isDown = groundNormal[0] === 0 && groundNormal[1] === -1 && groundNormal[2] === 0;
    const skyRaw = isUp ? axis[2] : sample(pr.lobes, skyNormal, [1, 1, 1], 1, 0);
    const groundRaw = isDown ? axis[3] : sample(pr.lobes, groundNormal, [1, 1, 1], 1, 0);
    const ambientRaw = mean3(axis);
    const scaled = (v) => v.map((x) => cleanZero(x * scale));
    return Object.freeze({
      probeId: pr.id, scale,
      sky: freezeVec3(scaled(skyRaw)), ground: freezeVec3(scaled(groundRaw)), ambient: freezeVec3(scaled(ambientRaw)),
      coreCalls: counters.coreCalls - before,
    });
  }

  /* ── 존 바인딩 (HemisphereLight · AmbientLight 색만 갱신) ── */
  function readColorLike(colorLike, where) {
    if (!colorLike || typeof colorLike !== 'object' || typeof colorLike.setRGB !== 'function'
      || !isFiniteNum(colorLike.r) || !isFiniteNum(colorLike.g) || !isFiniteNum(colorLike.b)) {
      throw new TypeError(label + ': ' + where + ' 는 THREE.Color(r,g,b,setRGB) 여야 합니다');
    }
    return [colorLike.r, colorLike.g, colorLike.b];
  }
  function applyZoneUpdate(rec) {
    const tint = zoneTint({ probe: rec.probeRef, scale: rec.scale, skyNormal: rec.skyNormal, groundNormal: rec.groundNormal });
    if (rec.hemisphere) {
      rec.hemisphere.color.setRGB(tint.sky[0], tint.sky[1], tint.sky[2]);
      rec.hemisphere.groundColor.setRGB(tint.ground[0], tint.ground[1], tint.ground[2]);
    }
    if (rec.ambient) rec.ambient.color.setRGB(tint.ambient[0], tint.ambient[1], tint.ambient[2]);
    rec.updates += 1;
    rec.lastTint = tint;
    counters.zoneUpdates += 1;
    return Object.freeze({ id: rec.id, probeId: tint.probeId, scale: tint.scale, sky: tint.sky, ground: tint.ground, ambient: tint.ambient, coreCalls: tint.coreCalls });
  }
  function bindZone(id, spec) {
    if (isDisposed()) return DISPOSED_RESULT;
    const zid = requireId(id, label + '.bindZone');
    if (zones.has(zid)) throw new TypeError(label + '.bindZone: 이미 바인딩된 존 ' + zid);
    if (zones.size >= defaults.maxZones) throw new RangeError(label + '.bindZone: 존 상한 ' + defaults.maxZones);
    const s = assertOptionKeys(spec, INDIRECT_ZONE_SPEC_KEYS, label + '.bindZone');
    if (s.probe === undefined || s.probe === null) throw new TypeError(label + '.bindZone: probe 가 필요합니다');
    const pr = resolveProbe(s.probe, 'bindZone');
    const hasHemi = s.hemisphere !== undefined && s.hemisphere !== null;
    const hasAmb = s.ambient !== undefined && s.ambient !== null;
    if (!hasHemi && !hasAmb) throw new TypeError(label + '.bindZone: hemisphere 또는 ambient 라이트가 필요합니다');
    const prev = { sky: null, ground: null, ambient: null };
    if (hasHemi) {
      prev.sky = readColorLike(s.hemisphere.color, 'bindZone.hemisphere.color');
      prev.ground = readColorLike(s.hemisphere.groundColor, 'bindZone.hemisphere.groundColor');
    }
    if (hasAmb) prev.ambient = readColorLike(s.ambient.color, 'bindZone.ambient.color');
    const scale = s.scale === undefined ? defaults.defaultScale : readNumRange(s.scale, [0, 64], 'scale', label + '.bindZone');
    const skyNormal = s.skyNormal === undefined ? undefined : readNormal(s.skyNormal, 'skyNormal', label + '.bindZone');
    const groundNormal = s.groundNormal === undefined ? undefined : readNormal(s.groundNormal, 'groundNormal', label + '.bindZone');
    const rec = {
      id: zid, probeRef: s.probe, scale, skyNormal, groundNormal,
      hemisphere: hasHemi ? s.hemisphere : null, ambient: hasAmb ? s.ambient : null,
      prev, meta: s.meta === undefined ? null : s.meta, updates: 0, lastTint: null,
    };
    zones.set(zid, rec);
    applyZoneUpdate(rec); // 바인딩 즉시 1회 적용
    const unbind = () => unbindZone(zid);
    const update = () => updateZone(zid);
    return Object.freeze({ kind: 'astra_indirect_zone_handle', id: zid, update, unbind, release: unbind });
  }
  function updateZone(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const zid = requireId(id, label + '.updateZone');
    const rec = zones.get(zid);
    if (!rec) throw new TypeError(label + '.updateZone: 바인딩되지 않은 존 ' + zid);
    return applyZoneUpdate(rec);
  }
  function updateAllZones() {
    if (isDisposed()) return DISPOSED_RESULT;
    const out = [];
    for (const id of zones.keys()) out.push(updateZone(id));
    return Object.freeze(out);
  }
  function unbindZone(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const zid = requireId(id, label + '.unbindZone');
    const rec = zones.get(zid);
    if (!rec) return false;
    if (rec.hemisphere) {
      rec.hemisphere.color.setRGB(rec.prev.sky[0], rec.prev.sky[1], rec.prev.sky[2]);
      rec.hemisphere.groundColor.setRGB(rec.prev.ground[0], rec.prev.ground[1], rec.prev.ground[2]);
    }
    if (rec.ambient) rec.ambient.color.setRGB(rec.prev.ambient[0], rec.prev.ambient[1], rec.prev.ambient[2]);
    return zones.delete(zid);
  }
  function clearZones() {
    if (isDisposed()) return DISPOSED_RESULT;
    const ids = Array.from(zones.keys());
    for (const id of ids) unbindZone(id);
    return ids.length;
  }

  /* ── 머티리얼 fill + 셰이더 림 ── */
  function readColorLikeColor(colorLike, where) {
    if (!colorLike || typeof colorLike !== 'object' || typeof colorLike.setRGB !== 'function'
      || !isFiniteNum(colorLike.r) || !isFiniteNum(colorLike.g) || !isFiniteNum(colorLike.b)) {
      throw new TypeError(label + ': ' + where + ' 는 THREE.Color(r,g,b,setRGB) 여야 합니다');
    }
    return colorLike;
  }
  function installRimHooks(rec) {
    if (rec.hooks) return;
    const m = rec.material;
    const ownCompile = Object.getOwnPropertyDescriptor(m, 'onBeforeCompile');
    const ownKey = Object.getOwnPropertyDescriptor(m, 'customProgramCacheKey');
    const baseCompile = typeof m.onBeforeCompile === 'function' ? m.onBeforeCompile : null;
    const baseKey = typeof m.customProgramCacheKey === 'function' ? m.customProgramCacheKey : null;
    const uniforms = {
      uAstraIndirectRimColor: { value: new THREE.Color(0, 0, 0) },
      uAstraIndirectRimPower: { value: rec.rimPower },
    };
    const wrapper = function (shader, renderer) {
      if (baseCompile) baseCompile.call(this, shader, renderer);
      if (!shader || typeof shader.fragmentShader !== 'string' || !shader.uniforms) { rec.rimInjected = false; return; }
      if (shader.fragmentShader.indexOf(RIM_ANCHOR) < 0) { rec.rimInjected = false; return; }
      if (shader.fragmentShader.indexOf('uAstraIndirectRimColor') >= 0) { rec.rimInjected = true; return; }
      shader.uniforms.uAstraIndirectRimColor = uniforms.uAstraIndirectRimColor;
      shader.uniforms.uAstraIndirectRimPower = uniforms.uAstraIndirectRimPower;
      let fsrc = shader.fragmentShader;
      if (fsrc.indexOf(RIM_COMMON_ANCHOR) >= 0) fsrc = fsrc.replace(RIM_COMMON_ANCHOR, RIM_COMMON_ANCHOR + RIM_UNIFORM_DECL);
      else fsrc = RIM_UNIFORM_DECL + '\n' + fsrc;
      fsrc = fsrc.replace(RIM_ANCHOR, RIM_ANCHOR + RIM_GLSL);
      shader.fragmentShader = fsrc;
      rec.rimInjected = true;
    };
    const keyFn = function () {
      const base = baseKey ? baseKey.call(this) : '';
      return 'astra-indirect-rim-v1|' + String(base);
    };
    try {
      Object.defineProperty(m, 'onBeforeCompile', { value: wrapper, writable: true, configurable: true, enumerable: ownCompile ? ownCompile.enumerable : false });
      Object.defineProperty(m, 'customProgramCacheKey', { value: keyFn, writable: true, configurable: true, enumerable: ownKey ? ownKey.enumerable : false });
    } catch (e) {
      restoreProperty(m, 'onBeforeCompile', ownCompile);
      restoreProperty(m, 'customProgramCacheKey', ownKey);
      throw e;
    }
    rec.hooks = { ownCompile, ownKey, baseCompile, baseKey, wrapper, keyFn, uniforms };
    rec.rimInjected = null;
    m.needsUpdate = true;
  }
  function restoreRimHooks(rec) {
    if (!rec.hooks) return;
    const m = rec.material;
    if (m.onBeforeCompile === rec.hooks.wrapper) restoreProperty(m, 'onBeforeCompile', rec.hooks.ownCompile);
    if (m.customProgramCacheKey === rec.hooks.keyFn) restoreProperty(m, 'customProgramCacheKey', rec.hooks.ownKey);
    rec.hooks = null;
    rec.rimInjected = null;
    m.needsUpdate = true;
  }
  function albedoFor(rec) {
    if (rec.albedo) return rec.albedo;
    const c = rec.material && rec.material.color;
    if (c && isFiniteNum(c.r) && isFiniteNum(c.g) && isFiniteNum(c.b)) {
      return [clamp(c.r, 0, 1), clamp(c.g, 0, 1), clamp(c.b, 0, 1)];
    }
    return [1, 1, 1];
  }
  function applyMaterialUpdate(rec) {
    const pr = resolveProbe(rec.probeRef, 'updateMaterial');
    const before = counters.coreCalls;
    const albedo = albedoFor(rec);
    const fillRaw = sample(pr.lobes, rec.normal, albedo, rec.ao, rec.metalness);
    const fill = fillRaw.map((v) => cleanZero(v * rec.scale));
    const em = rec.origEmissive;
    rec.material.emissive.setRGB(em[0] + fill[0], em[1] + fill[1], em[2] + fill[2]);
    let rim = null;
    if (rec.rim) {
      const axis = sampleAxis6(pr.lobes, albedo, rec.ao, rec.metalness);
      const mean = mean3(axis);
      rim = mean.map((v) => cleanZero(v * rec.scale));
      if (rec.hooks) {
        rec.hooks.uniforms.uAstraIndirectRimColor.value.setRGB(rim[0], rim[1], rim[2]);
        rec.hooks.uniforms.uAstraIndirectRimPower.value = rec.rimPower;
      }
    }
    rec.updates += 1;
    rec.lastFill = fill.slice();
    rec.lastRim = rim ? rim.slice() : null;
    counters.materialUpdates += 1;
    return Object.freeze({
      id: rec.id, probeId: pr.id, scale: rec.scale,
      fill: freezeVec3(fill), rim: rim ? freezeVec3(rim) : null,
      emissive: freezeVec3([rec.material.emissive.r, rec.material.emissive.g, rec.material.emissive.b]),
      rimPower: rec.rim ? rec.rimPower : null,
      rimInjected: rec.rim ? rec.rimInjected === true : false,
      coreCalls: counters.coreCalls - before,
    });
  }
  function registerMaterial(id, spec) {
    if (isDisposed()) return DISPOSED_RESULT;
    const mid = requireId(id, label + '.registerMaterial');
    if (materials.has(mid)) throw new TypeError(label + '.registerMaterial: 이미 등록된 머티리얼 ' + mid);
    if (materials.size >= defaults.maxMaterials) throw new RangeError(label + '.registerMaterial: 머티리얼 상한 ' + defaults.maxMaterials);
    const s = assertOptionKeys(spec, INDIRECT_MATERIAL_SPEC_KEYS, label + '.registerMaterial');
    if (!s.material || typeof s.material !== 'object' || typeof s.material.isMaterial !== 'boolean') throw new TypeError(label + '.registerMaterial: THREE material 이 필요합니다');
    readColorLikeColor(s.material.emissive, 'registerMaterial.material.emissive');
    if (s.probe === undefined || s.probe === null) throw new TypeError(label + '.registerMaterial: probe 가 필요합니다');
    resolveProbe(s.probe, 'registerMaterial');
    const normal = s.normal === undefined ? [0, 1, 0] : readNormal(s.normal, 'normal', label + '.registerMaterial');
    const albedo = s.albedo === undefined ? null : readAlbedo3(s.albedo, 'albedo', label + '.registerMaterial');
    const ao = s.ao === undefined ? 1 : readNumRange(s.ao, [0, 1], 'ao', label + '.registerMaterial');
    const defaultMetal = s.metalness === undefined
      ? (isFiniteNum(s.material.metalness) ? clamp(s.material.metalness, 0, 1) : 0)
      : readNumRange(s.metalness, [0, 1], 'metalness', label + '.registerMaterial');
    const scale = s.scale === undefined ? defaults.defaultScale : readNumRange(s.scale, [0, 64], 'scale', label + '.registerMaterial');
    const rim = readBool(s.rim, true, 'rim', label + '.registerMaterial');
    const rimPower = s.rimPower === undefined ? defaults.defaultRimPower : readNumRange(s.rimPower, [0.5, 16], 'rimPower', label + '.registerMaterial');
    const rec = {
      id: mid, material: s.material, probeRef: s.probe, normal, albedo, ao, metalness: defaultMetal, scale, rim, rimPower,
      meta: s.meta === undefined ? null : s.meta,
      origEmissive: [s.material.emissive.r, s.material.emissive.g, s.material.emissive.b],
      hooks: null, rimInjected: null, updates: 0, lastFill: null, lastRim: null,
    };
    materials.set(mid, rec);
    if (rim) installRimHooks(rec);
    applyMaterialUpdate(rec); // 등록 즉시 1회 적용
    const update = () => updateMaterial(mid);
    const release = () => unregisterMaterial(mid);
    return Object.freeze({ kind: 'astra_indirect_material_handle', id: mid, update, release });
  }
  function updateMaterial(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const mid = requireId(id, label + '.updateMaterial');
    const rec = materials.get(mid);
    if (!rec) throw new TypeError(label + '.updateMaterial: 등록되지 않은 머티리얼 ' + mid);
    return applyMaterialUpdate(rec);
  }
  function updateAllMaterials() {
    if (isDisposed()) return DISPOSED_RESULT;
    const out = [];
    for (const id of materials.keys()) out.push(updateMaterial(id));
    return Object.freeze(out);
  }
  function unregisterMaterial(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const mid = requireId(id, label + '.unregisterMaterial');
    const rec = materials.get(mid);
    if (!rec) return false;
    restoreRimHooks(rec);
    rec.material.emissive.setRGB(rec.origEmissive[0], rec.origEmissive[1], rec.origEmissive[2]);
    return materials.delete(mid);
  }
  function clearMaterials() {
    if (isDisposed()) return DISPOSED_RESULT;
    const ids = Array.from(materials.keys());
    for (const id of ids) unregisterMaterial(id);
    return ids.length;
  }

  function stats() {
    return Object.freeze({
      kind: 'astra_indirect_light_adapter', name,
      probes: probes.size, materials: materials.size, zones: zones.size,
      diffuseCalls: counters.diffuseCalls, zoneUpdates: counters.zoneUpdates, materialUpdates: counters.materialUpdates,
      coreCalls: counters.coreCalls, probesRemoved: counters.probesRemoved, disposed: state.disposed,
    });
  }
  function inspect() {
    const mList = [];
    for (const m of materials.values()) {
      mList.push(Object.freeze({
        id: m.id, probe: typeof m.probeRef === 'string' ? m.probeRef : null, scale: m.scale, rim: m.rim, rimPower: m.rimPower,
        updates: m.updates, rimInjected: m.rim ? m.rimInjected === true : false, hasHooks: !!m.hooks, meta: m.meta,
      }));
    }
    const zList = [];
    for (const z of zones.values()) {
      zList.push(Object.freeze({
        id: z.id, probe: typeof z.probeRef === 'string' ? z.probeRef : null, scale: z.scale,
        hasHemisphere: !!z.hemisphere, hasAmbient: !!z.ambient, updates: z.updates, meta: z.meta,
      }));
    }
    return Object.freeze({
      kind: 'astra_indirect_light_adapter', id: MODULE_ID, version: MODULE_VERSION, name, disposed: state.disposed,
      options: Object.freeze({ ...defaults }),
      stats: stats(), probes: Object.freeze(Array.from(probes.keys())), materials: Object.freeze(mList), zones: Object.freeze(zList),
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    state.disposed = true;
    let materialsRestored = 0; let zonesRestored = 0;
    for (const rec of materials.values()) {
      restoreRimHooks(rec);
      rec.material.emissive.setRGB(rec.origEmissive[0], rec.origEmissive[1], rec.origEmissive[2]);
      materialsRestored += 1;
    }
    for (const rec of zones.values()) {
      if (rec.hemisphere) {
        rec.hemisphere.color.setRGB(rec.prev.sky[0], rec.prev.sky[1], rec.prev.sky[2]);
        rec.hemisphere.groundColor.setRGB(rec.prev.ground[0], rec.prev.ground[1], rec.prev.ground[2]);
      }
      if (rec.ambient) rec.ambient.color.setRGB(rec.prev.ambient[0], rec.prev.ambient[1], rec.prev.ambient[2]);
      zonesRestored += 1;
    }
    const probesCleared = probes.size;
    materials.clear(); zones.clear(); probes.clear();
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_indirect_light_adapter', name,
      materialsRestored, zonesRestored, probesCleared,
      diffuseCalls: counters.diffuseCalls, zoneUpdates: counters.zoneUpdates, materialUpdates: counters.materialUpdates,
      coreCalls: counters.coreCalls,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_indirect_light_adapter', name,
    get disposed() { return state.disposed; },
    setProbe, getProbe, hasProbe, removeProbe, listProbes,
    diffuse, zoneTint, bindZone, updateZone, updateAllZones, unbindZone, clearZones,
    registerMaterial, updateMaterial, updateAllMaterials, unregisterMaterial, clearMaterials,
    stats, inspect, dispose,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ AstraGpuFootprintAndBackendAdapter — createAstraGpuFootprintAndBackendAdapter(footprintRef, webgpuRef, opts)
   ════════════════════════════════════════════════════════════════════════ */
function readDescriptor(descriptor, label) {
  if (!isPlainObject(descriptor)) throw new TypeError(label + ': descriptor 는 {width,height,format,…} 객체여야 합니다');
  for (const k of Object.keys(descriptor)) if (TEXTURE_DESCRIPTOR_KEYS.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 descriptor 키 ' + k);
  if (descriptor.width === undefined || descriptor.height === undefined || descriptor.format === undefined) {
    throw new TypeError(label + ': descriptor 에 width·height·format 이 필요합니다');
  }
  return {
    width: descriptor.width, height: descriptor.height, format: descriptor.format,
    layers: descriptor.layers === undefined ? 1 : descriptor.layers,
    mips: descriptor.mips === undefined ? 1 : descriptor.mips,
    samples: descriptor.samples === undefined ? 1 : descriptor.samples,
  };
}
function callTextureFootprint(footprintRef, descriptor, label) {
  const d = readDescriptor(descriptor, label);
  const out = footprintRef.textureFootprint(d);
  if (!isPlainObject(out) || !Number.isSafeInteger(out.bytes) || out.bytes < 0 || !Array.isArray(out.levels) || out.levels.length !== d.mips
    || !out.levels.every((x) => Number.isSafeInteger(x) && x >= 0)) {
    throw new Error(label + ': #525 textureFootprint 결과가 {bytes, levels} 계약과 다릅니다');
  }
  let sum = 0;
  for (const x of out.levels) sum += x;
  if (sum !== out.bytes) throw new Error(label + ': #525 textureFootprint levels 합이 bytes 와 다릅니다');
  return Object.freeze({
    bytes: out.bytes,
    levels: Object.freeze(out.levels.slice()),
    descriptor: Object.freeze(d),
  });
}
/** #525 textureFootprint 위임 — {bytes, levels, descriptor} 동결 보고. */
export function measureTextureFootprint(footprintRef, descriptor) {
  const label = 'measureTextureFootprint';
  assertCore(footprintRef, ['textureFootprint'], label + '.footprintRef');
  return callTextureFootprint(footprintRef, descriptor, label);
}

function readRequiredFeatures(v, label) {
  if (!Array.isArray(v)) throw new TypeError(label + ': requiredFeatures 는 문자열 배열이어야 합니다');
  const out = [];
  for (let i = 0; i < v.length; i += 1) {
    if (typeof v[i] !== 'string' || !v[i].length) throw new TypeError(label + ': requiredFeatures[' + i + '] 는 비어 있지 않은 문자열이어야 합니다');
    out.push(v[i]);
  }
  return Object.freeze(out);
}
function readRequiredLimits(v, label) {
  if (!isPlainObject(v)) throw new TypeError(label + ': requiredLimits 는 객체여야 합니다');
  const out = {};
  for (const k of Object.keys(v)) {
    const n = v[k];
    if (!k.length || typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) {
      throw new TypeError(label + ': requiredLimits.' + k + ' 는 0 이상의 안전한 정수여야 합니다');
    }
    out[k] = n;
  }
  return Object.freeze(out);
}
function normalizeNegotiateResult(res, label) {
  if (!isPlainObject(res)) throw new Error(label + ': #526 negotiateBackend 결과가 객체가 아닙니다');
  const kind = res.kind;
  if (kind !== 'webgpu' && kind !== 'webgl' && kind !== 'unavailable') throw new Error(label + ': #526 negotiateBackend kind 가 계약 밖입니다: ' + String(kind));
  if (kind === 'webgpu' && !res.device) throw new Error(label + ': #526 webgpu 결과에 device 가 없습니다');
  if (kind === 'webgl' && !res.context) throw new Error(label + ': #526 webgl 결과에 context 가 없습니다');
  if (kind !== 'webgpu' && typeof res.reason !== 'string') throw new Error(label + ': #526 ' + kind + ' 결과에 reason 이 없습니다');
  if (res.reason !== undefined && typeof res.reason !== 'string') throw new Error(label + ': #526 reason 은 문자열이어야 합니다');
  if (res.fallbackError !== undefined && typeof res.fallbackError !== 'string') throw new Error(label + ': #526 fallbackError 는 문자열이어야 합니다');
  const webgpu = kind === 'webgpu';
  const webgl2Fallback = kind === 'webgl';
  return Object.freeze({
    kind,
    reason: res.reason === undefined ? null : res.reason,
    fallbackError: res.fallbackError === undefined ? null : res.fallbackError,
    webgpu, webgl2Fallback,
    available: kind !== 'unavailable',
    fallbackUsed: webgl2Fallback,
    decision: webgpu ? 'use-webgpu' : webgl2Fallback ? 'fallback-webgl2' : 'unavailable',
    device: webgpu ? res.device : null,
    context: webgl2Fallback ? res.context : null,
  });
}
/** #526 negotiateBackend 위임 — 입력 검증 후 정규화된 동결 보고 반환. */
export async function negotiateBackendWith(webgpuRef, config) {
  const label = 'negotiateBackendWith';
  assertCore(webgpuRef, ['negotiateBackend'], label + '.webgpuRef');
  const c = assertOptionKeys(config, ['gpu', 'webgl', 'requiredFeatures', 'requiredLimits', 'preferWebGPU'], label);
  if (typeof c.webgl !== 'function') throw new TypeError(label + ': webgl 팩토리 함수가 필요합니다');
  const gpu = c.gpu === undefined ? null : c.gpu;
  if (gpu !== null && (typeof gpu !== 'object' && typeof gpu !== 'function')) throw new TypeError(label + ': gpu 는 GPU(WebGPU) 객체 또는 null 이어야 합니다');
  if (gpu !== null && typeof gpu.requestAdapter !== 'function') throw new TypeError(label + ': gpu 에 requestAdapter 가 필요합니다');
  const requiredFeatures = c.requiredFeatures === undefined ? Object.freeze([]) : readRequiredFeatures(c.requiredFeatures, label);
  const requiredLimits = c.requiredLimits === undefined ? Object.freeze({}) : readRequiredLimits(c.requiredLimits, label);
  const preferWebGPU = readBool(c.preferWebGPU, true, 'preferWebGPU', label);
  const res = await webgpuRef.negotiateBackend({
    gpu, webgl: c.webgl,
    requiredFeatures: Array.from(requiredFeatures),
    requiredLimits: { ...requiredLimits },
    preferWebGPU,
  });
  return normalizeNegotiateResult(res, label);
}

export function createAstraGpuFootprintAndBackendAdapter(footprintRef, webgpuRef, opts) {
  const label = 'astraGpuFootprintAdapter';
  assertCore(footprintRef, ['textureFootprint'], label + '.footprintRef');
  assertCore(webgpuRef, ['negotiateBackend'], label + '.webgpuRef');
  const o = assertOptionKeys(opts, GPU_FOOTPRINT_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_gpu_footprint_backend_adapter', label);
  const defaults = {
    budgetMB: o.budgetMB === undefined ? MOBILE_TEXTURE_BUDGET_MB : readNumRange(o.budgetMB, [1, 4096], 'budgetMB', label),
    maxTextures: o.maxTextures === undefined ? 256 : readIntRange(o.maxTextures, [1, 4096], 'maxTextures', label),
    gpu: o.gpu === undefined ? null : o.gpu,
    webgl: o.webgl === undefined ? null : o.webgl,
    requiredFeatures: o.requiredFeatures === undefined ? Object.freeze([]) : readRequiredFeatures(o.requiredFeatures, label + '.requiredFeatures'),
    requiredLimits: o.requiredLimits === undefined ? Object.freeze({}) : readRequiredLimits(o.requiredLimits, label + '.requiredLimits'),
    preferWebGPU: readBool(o.preferWebGPU, true, 'preferWebGPU', label),
  };
  const budgetBytes = Math.round(defaults.budgetMB * MIB);
  if (!Number.isSafeInteger(budgetBytes)) throw new RangeError(label + ': budgetMB 가 너무 큽니다');
  if (defaults.gpu !== null) {
    if (typeof defaults.gpu !== 'object' && typeof defaults.gpu !== 'function') throw new TypeError(label + ': gpu 는 GPU(WebGPU) 객체 또는 null 이어야 합니다');
    if (typeof defaults.gpu.requestAdapter !== 'function') throw new TypeError(label + ': gpu 에 requestAdapter 가 필요합니다');
  }
  if (defaults.webgl !== null && typeof defaults.webgl !== 'function') throw new TypeError(label + ': webgl 은 팩토리 함수여야 합니다');

  const state = { disposed: false, backend: null };
  const textures = new Map();
  const counters = {
    measured: 0, admitted: 0, rejectedDuplicate: 0, rejectedCapacity: 0, rejectedBudget: 0,
    unregistered: 0, negotiations: 0, coreCalls: 0,
  };
  let disposeReport = null;

  /** dispose 이후 「동작」 메서드는 예외 대신 DISPOSED_RESULT({ ok:false, reason:'disposed' }) 를 반환한다(어댑터 5종 공통 규약). */
  function isDisposed() { return state.disposed; }
  function usedBytes() {
    let sum = 0;
    for (const t of textures.values()) sum += t.bytes;
    return sum;
  }
  function budgetInfo() {
    const used = usedBytes();
    return Object.freeze({
      budgetMB: defaults.budgetMB, budgetBytes,
      usedBytes: used, usedMB: round6(used / MIB),
      remainingBytes: Math.max(0, budgetBytes - used),
      utilization: round6(used / budgetBytes),
      count: textures.size, maxTextures: defaults.maxTextures,
      withinBudget: used <= budgetBytes,
    });
  }

  function measure(descriptor) {
    if (isDisposed()) return DISPOSED_RESULT;
    const fp = callTextureFootprint(footprintRef, descriptor, label + '.measure');
    counters.measured += 1;
    counters.coreCalls += 1;
    return Object.freeze({ bytes: fp.bytes, levels: fp.levels, mib: round6(fp.bytes / MIB), descriptor: fp.descriptor });
  }
  function checkBudget(additionalBytes) {
    if (isDisposed()) return DISPOSED_RESULT;
    const add = additionalBytes === undefined ? 0 : (() => {
      if (!Number.isSafeInteger(additionalBytes) || additionalBytes < 0) throw new RangeError(label + '.checkBudget: additionalBytes 는 0 이상의 안전한 정수여야 합니다');
      return additionalBytes;
    })();
    const used = usedBytes();
    const projected = used + add;
    return Object.freeze({
      ok: projected <= budgetBytes,
      capacityOk: textures.size < defaults.maxTextures,
      usedBytes: used, additionalBytes: add, projectedBytes: projected, projectedMB: round6(projected / MIB),
      budgetBytes, budgetMB: defaults.budgetMB, remainingBytes: Math.max(0, budgetBytes - projected),
      overByBytes: Math.max(0, projected - budgetBytes), overByMB: round6(Math.max(0, projected - budgetBytes) / MIB),
      utilization: round6(projected / budgetBytes),
    });
  }
  function admit(id, descriptor) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.admit');
    if (textures.has(tid)) {
      counters.rejectedDuplicate += 1;
      return Object.freeze({ admitted: false, reason: 'duplicate-id', id: tid, budget: budgetInfo() });
    }
    if (textures.size >= defaults.maxTextures) {
      counters.rejectedCapacity += 1;
      return Object.freeze({ admitted: false, reason: 'texture-capacity', id: tid, maxTextures: defaults.maxTextures, budget: budgetInfo() });
    }
    const fp = callTextureFootprint(footprintRef, descriptor, label + '.admit');
    counters.measured += 1;
    counters.coreCalls += 1;
    const used = usedBytes();
    const projected = used + fp.bytes;
    if (projected > budgetBytes) {
      counters.rejectedBudget += 1;
      return Object.freeze({
        admitted: false, reason: 'budget-exceeded', id: tid,
        bytes: fp.bytes, levels: fp.levels, mib: round6(fp.bytes / MIB),
        projectedBytes: projected, projectedMB: round6(projected / MIB),
        budgetBytes, budgetMB: defaults.budgetMB,
        overByBytes: projected - budgetBytes, overByMB: round6((projected - budgetBytes) / MIB),
        budget: budgetInfo(),
      });
    }
    const rec = Object.freeze({ id: tid, bytes: fp.bytes, levels: fp.levels, mib: round6(fp.bytes / MIB), descriptor: fp.descriptor });
    textures.set(tid, rec);
    counters.admitted += 1;
    return Object.freeze({
      admitted: true, reason: 'ok', id: tid, bytes: fp.bytes, levels: fp.levels, mib: rec.mib,
      projectedBytes: projected, projectedMB: round6(projected / MIB), budgetBytes, budgetMB: defaults.budgetMB,
      budget: budgetInfo(),
    });
  }
  function admitBatch(items) {
    if (isDisposed()) return DISPOSED_RESULT;
    if (!Array.isArray(items)) throw new TypeError(label + '.admitBatch: items 는 배열이어야 합니다');
    const results = []; const admitted = []; const rejected = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!isPlainObject(item)) throw new TypeError(label + '.admitBatch.items[' + i + ']: {id, descriptor} 객체여야 합니다');
      for (const k of Object.keys(item)) if (ADMIT_BATCH_ITEM_KEYS.indexOf(k) < 0) throw new TypeError(label + '.admitBatch.items[' + i + ']: 알 수 없는 키 ' + k);
      const r = admit(item.id, item.descriptor);
      results.push(r);
      if (r.admitted) admitted.push(r.id); else rejected.push(Object.freeze({ id: r.id, reason: r.reason }));
    }
    return Object.freeze({
      kind: 'astra_gpu_footprint_batch', results: Object.freeze(results),
      admitted: Object.freeze(admitted), rejected: Object.freeze(rejected), budget: budgetInfo(),
    });
  }
  function getTexture(id) {
    const tid = requireId(id, label + '.getTexture');
    const rec = textures.get(tid);
    if (!rec) throw new TypeError(label + '.getTexture: 등록되지 않은 텍스처 ' + tid);
    return rec;
  }
  function hasTexture(id) {
    return typeof id === 'string' && textures.has(id);
  }
  function listTextures() {
    return Object.freeze(Array.from(textures.values()));
  }
  function unregister(id) {
    if (isDisposed()) return DISPOSED_RESULT;
    const tid = requireId(id, label + '.unregister');
    const ok = textures.delete(tid);
    if (ok) counters.unregistered += 1;
    return ok;
  }
  function clear() {
    if (isDisposed()) return DISPOSED_RESULT;
    const n = textures.size;
    textures.clear();
    return n;
  }
  function budget() {
    return budgetInfo();
  }
  function snapshot() {
    return Object.freeze({
      kind: 'astra_gpu_texture_ledger', name,
      budget: budgetInfo(), textures: listTextures(),
      stats: stats(),
    });
  }

  async function negotiate(overrides) {
    if (isDisposed()) return DISPOSED_RESULT;
    const ov = assertOptionKeys(overrides, NEGOTIATE_OVERRIDE_KEYS, label + '.negotiate');
    const gpu = hasOwn(ov, 'gpu') ? ov.gpu : defaults.gpu;
    const webgl = hasOwn(ov, 'webgl') ? ov.webgl : defaults.webgl;
    if (typeof webgl !== 'function') throw new TypeError(label + '.negotiate: webgl 팩토리 함수가 필요합니다');
    if (gpu !== null && gpu !== undefined) {
      if (typeof gpu !== 'object' && typeof gpu !== 'function') throw new TypeError(label + '.negotiate: gpu 는 GPU(WebGPU) 객체 또는 null 이어야 합니다');
      if (typeof gpu.requestAdapter !== 'function') throw new TypeError(label + '.negotiate: gpu 에 requestAdapter 가 필요합니다');
    }
    const requiredFeatures = hasOwn(ov, 'requiredFeatures') ? readRequiredFeatures(ov.requiredFeatures, label + '.negotiate.requiredFeatures') : defaults.requiredFeatures;
    const requiredLimits = hasOwn(ov, 'requiredLimits') ? readRequiredLimits(ov.requiredLimits, label + '.negotiate.requiredLimits') : defaults.requiredLimits;
    const preferWebGPU = hasOwn(ov, 'preferWebGPU') ? readBool(ov.preferWebGPU, defaults.preferWebGPU, 'preferWebGPU', label + '.negotiate') : defaults.preferWebGPU;
    const res = await webgpuRef.negotiateBackend({
      gpu: gpu === undefined ? null : gpu, webgl,
      requiredFeatures: Array.from(requiredFeatures),
      requiredLimits: { ...requiredLimits },
      preferWebGPU,
    });
    counters.negotiations += 1;
    counters.coreCalls += 1;
    const norm = normalizeNegotiateResult(res, label + '.negotiate');
    state.backend = {
      norm, device: norm.device, context: norm.context,
      config: { preferWebGPU, requiredFeatures: Array.from(requiredFeatures), requiredLimits: { ...requiredLimits } },
    };
    return Object.freeze({ ...norm, negotiationIndex: counters.negotiations });
  }
  function backendDecision() {
    if (!state.backend) {
      return Object.freeze({
        negotiated: false, kind: null, reason: null, fallbackError: null,
        webgpu: false, webgl2Fallback: false, available: false, fallbackUsed: false, decision: 'unnegotiated',
        negotiationIndex: 0,
      });
    }
    const n = state.backend.norm;
    return Object.freeze({
      negotiated: true, kind: n.kind, reason: n.reason, fallbackError: n.fallbackError,
      webgpu: n.webgpu, webgl2Fallback: n.webgl2Fallback, available: n.available, fallbackUsed: n.fallbackUsed,
      decision: n.decision, negotiationIndex: counters.negotiations,
    });
  }
  function currentBackend() {
    if (!state.backend) return null;
    const n = state.backend.norm;
    return Object.freeze({ kind: n.kind, reason: n.reason, fallbackError: n.fallbackError, device: state.backend.device, context: state.backend.context });
  }

  function stats() {
    return Object.freeze({
      kind: 'astra_gpu_footprint_backend_adapter', name,
      textures: textures.size, usedBytes: usedBytes(), usedMB: round6(usedBytes() / MIB),
      budgetMB: defaults.budgetMB, budgetBytes,
      measured: counters.measured, admitted: counters.admitted,
      rejectedDuplicate: counters.rejectedDuplicate, rejectedCapacity: counters.rejectedCapacity, rejectedBudget: counters.rejectedBudget,
      unregistered: counters.unregistered, negotiations: counters.negotiations, coreCalls: counters.coreCalls,
      backend: backendDecision(), disposed: state.disposed,
    });
  }
  function inspect() {
    return Object.freeze({
      kind: 'astra_gpu_footprint_backend_adapter', id: MODULE_ID, version: MODULE_VERSION, name, disposed: state.disposed,
      options: Object.freeze({
        budgetMB: defaults.budgetMB, budgetBytes, maxTextures: defaults.maxTextures,
        preferWebGPU: defaults.preferWebGPU, requiredFeatures: defaults.requiredFeatures, requiredLimits: defaults.requiredLimits,
        hasGpu: defaults.gpu !== null, hasWebgl: typeof defaults.webgl === 'function',
      }),
      budget: budgetInfo(), textures: listTextures(), backend: backendDecision(), stats: stats(),
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    state.disposed = true;
    const texturesCleared = textures.size;
    const bytesReleased = usedBytes();
    textures.clear();
    state.backend = null; // 호스트 소유 device/context 참조만 해제 — destroy 는 호스트 몫
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_gpu_footprint_backend_adapter', name,
      texturesCleared, bytesReleased, bytesReleasedMB: round6(bytesReleased / MIB),
      negotiations: counters.negotiations, measured: counters.measured, admitted: counters.admitted,
      deviceDestroyedByAdapter: false, deviceOwnedByHost: true,
      coreCalls: counters.coreCalls,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_gpu_footprint_backend_adapter', name,
    get disposed() { return state.disposed; },
    measure, admit, admitBatch, checkBudget, budget, snapshot,
    getTexture, hasTexture, listTextures, unregister, clear,
    negotiate, backendDecision, currentBackend,
    stats, inspect, dispose,
  });
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const AstraVisibilityAdapterV49 = Object.freeze({
  id: 'AstraVisibilityAdapterV49',
  create: createAstraVisibilityAdapter,
  coreId: ASTRA_CORE_IDS.visibility,
});
export const AstraIndirectLightAdapterV49 = Object.freeze({
  id: 'AstraIndirectLightAdapterV49',
  create: createAstraIndirectLightAdapter,
  coreId: ASTRA_CORE_IDS.indirectLight,
  axisNormals: INDIRECT_LIGHT_AXIS_NORMALS,
  diffuseAt: indirectDiffuseAt,
});
export const AstraGpuFootprintAndBackendAdapterV49 = Object.freeze({
  id: 'AstraGpuFootprintAndBackendAdapterV49',
  create: createAstraGpuFootprintAndBackendAdapter,
  coreId: ASTRA_CORE_IDS.gpuTextureFootprint,
  webgpuCoreId: ASTRA_CORE_IDS.webgpuNegotiation,
  mobileBudgetMB: MOBILE_TEXTURE_BUDGET_MB,
  mobileBudgetBytes: MOBILE_TEXTURE_BUDGET_BYTES,
  measure: measureTextureFootprint,
  negotiate: negotiateBackendWith,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'adaptive-graphics', deps: ADAPTER_DEPENDENCY_IDS });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0,
  renderTargetsAllocatedByAdapter: 0,
  extraLights: 0,
  drawCallsAdded: 0,
  mobileTextureBudgetMB: 150,
  mobileTextureBudgetBytes: 157286400,
  maxTrackedTextures: 256,
  maxVisibilityTargets: 256,
  maxVisibilityOccluders: 32,
  maxProbes: 32,
  maxMaterials: 128,
  maxZones: 32,
  defaultCullPadding: 0,
  defaultIndirectScale: 1,
  defaultRimPower: 2.5,
  visibilityCoreCallsPerTarget: 1,
  visibilityOccluderTestPerOccluder: 1,
  indirectCoreCallsPerDiffuse: 1,
  indirectCoreCallsPerZoneUpdate: 6,
  indirectCoreCallsPerMaterialUpdate: 7,
  footprintCoreCallsPerDescriptor: 1,
  backendNegotiationCoreCalls: 1,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  MOBILE_TEXTURE_BUDGET_MB, MOBILE_TEXTURE_BUDGET_BYTES, INDIRECT_LIGHT_AXIS_NORMALS,
  VISIBILITY_ADAPTER_OPTION_KEYS, VISIBILITY_TARGET_SPEC_KEYS, VISIBILITY_OCCLUDER_SPEC_KEYS, VISIBILITY_EVALUATE_OPTION_KEYS,
  INDIRECT_LIGHT_ADAPTER_OPTION_KEYS, INDIRECT_DIFFUSE_QUERY_KEYS, INDIRECT_ZONE_TINT_KEYS, INDIRECT_ZONE_SPEC_KEYS, INDIRECT_MATERIAL_SPEC_KEYS,
  GPU_FOOTPRINT_ADAPTER_OPTION_KEYS, TEXTURE_DESCRIPTOR_KEYS, NEGOTIATE_OVERRIDE_KEYS, ADMIT_BATCH_ITEM_KEYS,
  computeFrustumPlanes, projectAabbToScreen, worldAabbOf,
  indirectDiffuseAt, measureTextureFootprint, negotiateBackendWith,
  createAstraVisibilityAdapter, createAstraIndirectLightAdapter, createAstraGpuFootprintAndBackendAdapter,
  AstraVisibilityAdapterV49, AstraIndirectLightAdapterV49, AstraGpuFootprintAndBackendAdapterV49,
});
export default DEFAULT_EXPORT;
