// test_darkchoco_v49_part24.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.22 (차기 24탄)
//   「ASTRA Visibility #522 · Indirect Light #524 · GPU Texture Footprint #525 · WebGPU Negotiation #526 ↔
//     다크초코 v4.9 가시성 컬링·간접광 틴트·텍스처 예산·백엔드 협상 실전 어댑터」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part24.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · main 에 병합된 실제 astra 코어 4종을 import 해 연동 계약을 그대로 검증
//    - astra_visibility_reference_v1.mjs (#522 outsideFrustum · certifiedOccluded)
//    - astra_indirect_light_reference_v1.mjs (#524 indirectDiffuse)
//    - astra_gpu_texture_footprint_v1.mjs (#525 textureFootprint)
//    - astra_webgpu_negotiation_v1.mjs (#526 negotiateBackend)
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · 텍스처/렌더타깃 0 · no timers)
//  · ① 순수 행렬·투영 헬퍼 — computeFrustumPlanes · projectAabbToScreen · worldAabbOf
//  · ② createAstraVisibilityAdapter — 절두체 컬링 · 인증 불투명 오클루전 · 같은 프레임 · fail-open · cull 반영·복원 ·
//       Object3D 부모 그룹 · bounds 오버라이드 · 비활성/무효 바운드 · 코어 실제 호출 · dispose 멱등
//  · ③ createAstraIndirectLightAdapter — 프로브 6로브 검증 · diffuse(6방향·대각·albedo/ao/metalness) ·
//       zoneTint(6축 sky/ground/ambient) · HemisphereLight/AmbientLight 색 갱신·복원 · 머티리얼 fill+셰이더 림 주입·
//       onBeforeCompile 체이닝·복원 · core 호출 수 · dispose 멱등
//  · ④ createAstraGpuFootprintAndBackendAdapter — textureFootprint 실측 · 150MB 예산 게이트 경계 · 중복/용량 거부 ·
//       admitBatch · negotiate(주입 능력: webgpu/webgl 폴백 사유 7종·unavailable·override) · backendDecision ·
//       기기 미파괴 dispose · 코어 실제 호출
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as VIS from '../src/dungeon/astra_visibility_reference_v1.mjs';
import * as GI from '../src/dungeon/astra_indirect_light_reference_v1.mjs';
import * as FP from '../src/dungeon/astra_gpu_texture_footprint_v1.mjs';
import * as WG from '../src/dungeon/astra_webgpu_negotiation_v1.mjs';
import ADAPTER, {
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  MOBILE_TEXTURE_BUDGET_MB, MOBILE_TEXTURE_BUDGET_BYTES, INDIRECT_LIGHT_AXIS_NORMALS,
  VISIBILITY_ADAPTER_OPTION_KEYS, VISIBILITY_TARGET_SPEC_KEYS, VISIBILITY_OCCLUDER_SPEC_KEYS, VISIBILITY_EVALUATE_OPTION_KEYS,
  INDIRECT_LIGHT_ADAPTER_OPTION_KEYS, INDIRECT_DIFFUSE_QUERY_KEYS, INDIRECT_ZONE_TINT_KEYS, INDIRECT_ZONE_SPEC_KEYS, INDIRECT_MATERIAL_SPEC_KEYS,
  GPU_FOOTPRINT_ADAPTER_OPTION_KEYS, TEXTURE_DESCRIPTOR_KEYS, NEGOTIATE_OVERRIDE_KEYS, ADMIT_BATCH_ITEM_KEYS,
  computeFrustumPlanes, projectAabbToScreen, worldAabbOf,
  indirectDiffuseAt, measureTextureFootprint, negotiateBackendWith,
  createAstraVisibilityAdapter, createAstraIndirectLightAdapter, createAstraGpuFootprintAndBackendAdapter,
  AstraVisibilityAdapterV49, AstraIndirectLightAdapterV49, AstraGpuFootprintAndBackendAdapterV49,
} from '../src/dungeon/darkchoco_astra_adaptive_gfx_adapter_v49.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
async function rejectsType(fn, ctor, name) {
  let err = null;
  try { await fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const near3 = (a, b, eps = 1e-5) => Array.isArray(a) && Array.isArray(b) && a.length === 3 && a.every((v, i) => near(v, b[i], eps));
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_astra_adaptive_gfx_adapter_v49.js', import.meta.url), 'utf8');
const S4 = readFileSync(new URL('../src/dungeon/astra_visibility_reference_v1.mjs', import.meta.url), 'utf8');
const TAN30 = Math.tan(Math.PI / 6);

/* ════════════════════ 1. 정적 규율 · 모듈 규격 · 메타 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('astra 코어 4종 실물 확인 (#522/#524/#525/#526)', typeof VIS.outsideFrustum === 'function' && typeof VIS.certifiedOccluded === 'function'
  && typeof GI.indirectDiffuse === 'function' && typeof FP.textureFootprint === 'function' && typeof WG.negotiateBackend === 'function' && S4.includes('certifiedOccluded'));
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget/Texture/HalfFloatType (texture memory 0)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no timers / listeners / rAF / clock', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version 49.22.0', MODULE_ID === 'darkchoco_astra_adaptive_gfx_adapter_v49' && MODULE_VERSION === '49.22.0');
check('ASTRA_CORE_IDS 4종 · 의존성 순서', ASTRA_CORE_IDS.visibility === 'astra_visibility_reference_v1' && ASTRA_CORE_IDS.indirectLight === 'astra_indirect_light_reference_v1'
  && ASTRA_CORE_IDS.gpuTextureFootprint === 'astra_gpu_texture_footprint_v1' && ASTRA_CORE_IDS.webgpuNegotiation === 'astra_webgpu_negotiation_v1'
  && ADAPTER_DEPENDENCY_IDS.length === 4 && ADAPTER_DEPENDENCY_IDS.join(',') === [ASTRA_CORE_IDS.visibility, ASTRA_CORE_IDS.indirectLight, ASTRA_CORE_IDS.gpuTextureFootprint, ASTRA_CORE_IDS.webgpuNegotiation].join(','));
check('BLOCK_META adaptive-graphics deps = ADAPTER_DEPENDENCY_IDS(4종) 동결', BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION && BLOCK_META.kind === 'adaptive-graphics'
  && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps === ADAPTER_DEPENDENCY_IDS && BLOCK_META.deps.length === 4
  && BLOCK_META.deps.join() === [ASTRA_CORE_IDS.visibility, ASTRA_CORE_IDS.indirectLight, ASTRA_CORE_IDS.gpuTextureFootprint, ASTRA_CORE_IDS.webgpuNegotiation].join()
  && Object.isFrozen(BLOCK_META) && Object.isFrozen(BLOCK_META.deps));
check('DISPOSED_RESULT 공통 규약(동결 · ok:false · reason disposed)', Object.isFrozen(DISPOSED_RESULT) && DISPOSED_RESULT.ok === false && DISPOSED_RESULT.reason === 'disposed' && ADAPTER.DISPOSED_RESULT === DISPOSED_RESULT);
check('BUDGET_META 예산 수치 · 동결', BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargetsAllocatedByAdapter === 0 && BUDGET_META.extraLights === 0
  && BUDGET_META.drawCallsAdded === 0 && BUDGET_META.mobileTextureBudgetMB === 150 && BUDGET_META.mobileTextureBudgetBytes === 157286400
  && BUDGET_META.maxTrackedTextures === 256 && BUDGET_META.maxVisibilityTargets === 256 && BUDGET_META.maxVisibilityOccluders === 32
  && BUDGET_META.maxProbes === 32 && BUDGET_META.maxMaterials === 128 && BUDGET_META.maxZones === 32 && BUDGET_META.defaultCullPadding === 0
  && BUDGET_META.defaultIndirectScale === 1 && BUDGET_META.defaultRimPower === 2.5 && BUDGET_META.visibilityCoreCallsPerTarget === 1
  && BUDGET_META.visibilityOccluderTestPerOccluder === 1 && BUDGET_META.indirectCoreCallsPerDiffuse === 1
  && BUDGET_META.indirectCoreCallsPerZoneUpdate === 6 && BUDGET_META.indirectCoreCallsPerMaterialUpdate === 7
  && BUDGET_META.footprintCoreCallsPerDescriptor === 1 && BUDGET_META.backendNegotiationCoreCalls === 1 && Object.isFrozen(BUDGET_META));
check('모바일 150MB 상수 · 6로브 축 순서', MOBILE_TEXTURE_BUDGET_MB === 150 && MOBILE_TEXTURE_BUDGET_BYTES === 150 * 1024 * 1024
  && INDIRECT_LIGHT_AXIS_NORMALS.length === 6 && INDIRECT_LIGHT_AXIS_NORMALS.map((n) => n.join('')).join('|') === '100|-100|010|0-10|001|00-1'
  && Object.isFrozen(INDIRECT_LIGHT_AXIS_NORMALS) && INDIRECT_LIGHT_AXIS_NORMALS.every(Object.isFrozen));
check('옵션/스펙 키 목록 동결', [VISIBILITY_ADAPTER_OPTION_KEYS, VISIBILITY_TARGET_SPEC_KEYS, VISIBILITY_OCCLUDER_SPEC_KEYS, VISIBILITY_EVALUATE_OPTION_KEYS,
  INDIRECT_LIGHT_ADAPTER_OPTION_KEYS, INDIRECT_DIFFUSE_QUERY_KEYS, INDIRECT_ZONE_TINT_KEYS, INDIRECT_ZONE_SPEC_KEYS, INDIRECT_MATERIAL_SPEC_KEYS,
  GPU_FOOTPRINT_ADAPTER_OPTION_KEYS, TEXTURE_DESCRIPTOR_KEYS, NEGOTIATE_OVERRIDE_KEYS, ADMIT_BATCH_ITEM_KEYS]
  .every((a) => Array.isArray(a) && Object.isFrozen(a) && a.length > 0));
check('default export 배선', ADAPTER && ADAPTER.createAstraVisibilityAdapter === createAstraVisibilityAdapter
  && ADAPTER.createAstraIndirectLightAdapter === createAstraIndirectLightAdapter
  && ADAPTER.createAstraGpuFootprintAndBackendAdapter === createAstraGpuFootprintAndBackendAdapter
  && ADAPTER.computeFrustumPlanes === computeFrustumPlanes && ADAPTER.projectAabbToScreen === projectAabbToScreen && ADAPTER.worldAabbOf === worldAabbOf
  && ADAPTER.indirectDiffuseAt === indirectDiffuseAt && ADAPTER.measureTextureFootprint === measureTextureFootprint && ADAPTER.negotiateBackendWith === negotiateBackendWith
  && ADAPTER.ASTRA_CORE_IDS === ASTRA_CORE_IDS && ADAPTER.BLOCK_META === BLOCK_META && ADAPTER.BUDGET_META === BUDGET_META
  && ADAPTER.AstraVisibilityAdapterV49 === AstraVisibilityAdapterV49 && ADAPTER.AstraIndirectLightAdapterV49 === AstraIndirectLightAdapterV49
  && ADAPTER.AstraGpuFootprintAndBackendAdapterV49 === AstraGpuFootprintAndBackendAdapterV49);
check('brief 핸들 3종 동결 · create 배선 · coreId', ['AstraVisibilityAdapterV49', 'AstraIndirectLightAdapterV49', 'AstraGpuFootprintAndBackendAdapterV49'].every((k) => ADAPTER[k] && Object.isFrozen(ADAPTER[k]) && ADAPTER[k].id === k)
  && AstraVisibilityAdapterV49.create === createAstraVisibilityAdapter && AstraVisibilityAdapterV49.coreId === 'astra_visibility_reference_v1'
  && AstraIndirectLightAdapterV49.create === createAstraIndirectLightAdapter && AstraIndirectLightAdapterV49.coreId === 'astra_indirect_light_reference_v1'
  && AstraIndirectLightAdapterV49.axisNormals === INDIRECT_LIGHT_AXIS_NORMALS && AstraIndirectLightAdapterV49.diffuseAt === indirectDiffuseAt
  && AstraGpuFootprintAndBackendAdapterV49.create === createAstraGpuFootprintAndBackendAdapter
  && AstraGpuFootprintAndBackendAdapterV49.coreId === 'astra_gpu_texture_footprint_v1' && AstraGpuFootprintAndBackendAdapterV49.webgpuCoreId === 'astra_webgpu_negotiation_v1'
  && AstraGpuFootprintAndBackendAdapterV49.mobileBudgetMB === 150 && AstraGpuFootprintAndBackendAdapterV49.mobileBudgetBytes === 157286400
  && AstraGpuFootprintAndBackendAdapterV49.measure === measureTextureFootprint && AstraGpuFootprintAndBackendAdapterV49.negotiate === negotiateBackendWith);

/* ════════════════════ 2. 순수 행렬·투영 헬퍼 ════════════════════ */
const CAM = new THREE.PerspectiveCamera(60, 1, 0.5, 60);
CAM.position.set(0, 0, 10); CAM.lookAt(0, 0, 0); CAM.updateMatrixWorld(true); CAM.updateProjectionMatrix();
{
  const planes = computeFrustumPlanes(CAM.projectionMatrix, CAM.matrixWorldInverse);
  check('computeFrustumPlanes: 6평면 · 단위 노멀 · 동결', planes.length === 6 && Object.isFrozen(planes) && planes.every(Object.isFrozen)
    && planes.every((p) => p.length === 4 && near(Math.hypot(p[0], p[1], p[2]), 1, 1e-9)));
  throwsType(() => computeFrustumPlanes(null, CAM.matrixWorldInverse), TypeError, 'computeFrustumPlanes: null 행렬 → TypeError');
  throwsType(() => computeFrustumPlanes(new Array(15), CAM.matrixWorldInverse), TypeError, 'computeFrustumPlanes: 15원소 → TypeError');
  throwsType(() => computeFrustumPlanes(CAM.projectionMatrix, [NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), TypeError, 'computeFrustumPlanes: NaN 원소 → TypeError');
  check('코어 실연동: 중심 상자 outsideFrustum false (가시)', VIS.outsideFrustum({ min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] }, planes) === false);
  check('코어 실연동: 카메라 뒤 상자 outsideFrustum true (컬링)', VIS.outsideFrustum({ min: [-0.5, -0.5, 20], max: [0.5, 0.5, 21] }, planes) === true);
  check('코어 실연동: 화면 오른쪽 밖 상자 outsideFrustum true', VIS.outsideFrustum({ min: [20, -0.5, -0.5], max: [21, 0.5, 0.5] }, planes) === true);

  const centerBox = { min: [-0.2, -0.2, -0.2], max: [0.2, 0.2, 0.2] };
  const proj = projectAabbToScreen(centerBox, CAM.projectionMatrix, CAM.matrixWorldInverse);
  const uvHalf = 0.2 / (9.8 * TAN30) / 2;
  check('projectAabbToScreen: 중심 상자 onScreen · rect 중심 0.5 · uv 폭 ≈ 공식', proj.onScreen && proj.rect && proj.inFront
    && near(proj.rect.min[0], 0.5 - uvHalf, 1e-4) && near(proj.rect.max[0], 0.5 + uvHalf, 1e-4)
    && near(proj.rect.min[1], 0.5 - uvHalf, 1e-4) && near(proj.rect.max[1], 0.5 + uvHalf, 1e-4)
    && near(proj.near, 9.8, 1e-9) && near(proj.far, 10.2, 1e-9) && Object.isFrozen(proj) && Object.isFrozen(proj.rect));
  const behind = projectAabbToScreen({ min: [-0.2, -0.2, 20], max: [0.2, 0.2, 20.4] }, CAM.projectionMatrix, CAM.matrixWorldInverse);
  check('projectAabbToScreen: 카메라 뒤 상자 → inFront false · onScreen false · rect null', behind.inFront === false && behind.onScreen === false && behind.rect === null);
  const huge = projectAabbToScreen({ min: [-30, -30, -1], max: [30, 30, 1] }, CAM.projectionMatrix, CAM.matrixWorldInverse);
  check('projectAabbToScreen: 화면 밖으로 걸친 상자 → onScreen false · rect null (인증 불가)', huge.inFront === true && huge.onScreen === false && huge.rect === null);
  throwsType(() => projectAabbToScreen({ min: [1, 0, 0], max: [0, 0, 0] }, CAM.projectionMatrix, CAM.matrixWorldInverse), RangeError, 'projectAabbToScreen: min>max → RangeError');
  throwsType(() => projectAabbToScreen({ min: [0, 0], max: [1, 1] }, CAM.projectionMatrix, CAM.matrixWorldInverse), TypeError, 'projectAabbToScreen: 2원소 상자 → TypeError');

  // worldAabbOf — 실제 Mesh / 부모 그룹 / geometry 없는 그룹 / padding
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), new THREE.MeshBasicMaterial());
  mesh.position.set(1, 2, 3); mesh.updateMatrixWorld(true);
  const wb = worldAabbOf(THREE, mesh, 0);
  check('worldAabbOf: BoxGeometry(1,2,3) @(1,2,3) → [0.5,1,1.5]~[1.5,3,4.5]', wb && near3(wb.min, [0.5, 1, 1.5]) && near3(wb.max, [1.5, 3, 4.5]));
  const wbPad = worldAabbOf(THREE, mesh, 0.25);
  check('worldAabbOf: padding 0.25 확장', wbPad && near3(wbPad.min, [0.25, 0.75, 1.25]) && near3(wbPad.max, [1.75, 3.25, 4.75]));
  const grp = new THREE.Group(); grp.position.set(20, 0, 0); const child = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); grp.add(child);
  const wbGrp = worldAabbOf(THREE, child, 0);
  check('worldAabbOf: 부모 그룹 월드 이동 반영 (x 19.5~20.5)', wbGrp && near(wbGrp.min[0], 19.5) && near(wbGrp.max[0], 20.5));
  check('worldAabbOf: geometry 없는 빈 그룹 → null (fail-open)', worldAabbOf(THREE, new THREE.Group(), 0) === null);
  check('worldAabbOf: null/문자열 → null', worldAabbOf(THREE, null, 0) === null && worldAabbOf(THREE, 'x', 0) === null);
}

/* ════════════════════ 3. createAstraVisibilityAdapter — #522 실연동 계약 ════════════════════ */
let visCoreCalls = { outsideFrustum: 0, certifiedOccluded: 0 };
const VIS_PROXY = {
  outsideFrustum(box, planes) { visCoreCalls.outsideFrustum += 1; return VIS.outsideFrustum(box, planes); },
  certifiedOccluded(target, occluder, frame) { visCoreCalls.certifiedOccluded += 1; return VIS.certifiedOccluded(target, occluder, frame); },
};
function mkBox(x, y, z, sx = 0.4, sy = 0.4, sz = 0.4) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial());
  m.position.set(x, y, z); return m;
}
{
  // 생성자 fail-closed
  throwsType(() => createAstraVisibilityAdapter(null, VIS, {}), TypeError, 'vis: THREE 누락 → TypeError');
  throwsType(() => createAstraVisibilityAdapter({}, VIS, {}), TypeError, 'vis: THREE.Box3 누락 → TypeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, null, {}), TypeError, 'vis: 코어 누락 → TypeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, {}, {}), TypeError, 'vis: 코어 함수 누락 → TypeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, { outsideFrustum() {} }, {}), TypeError, 'vis: certifiedOccluded 누락 → TypeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, VIS, { nope: 1 }), TypeError, 'vis: 알 수 없는 옵션 → TypeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, VIS, { cullPadding: -1 }), RangeError, 'vis: cullPadding 음수 → RangeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, VIS, { maxTargets: 0 }), RangeError, 'vis: maxTargets 0 → RangeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, VIS, { maxOccluders: 257 }), RangeError, 'vis: maxOccluders 257 → RangeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, VIS, { occlusionEnabled: 'yes' }), TypeError, 'vis: occlusionEnabled 문자열 → TypeError');
  throwsType(() => createAstraVisibilityAdapter(THREE, VIS, { name: '' }), TypeError, 'vis: 빈 name → TypeError');

  const ad = createAstraVisibilityAdapter(THREE, VIS_PROXY, { name: 'qa_vis' });
  check('vis: kind/name/frame/disposed 초기 · 동결', ad.kind === 'astra_visibility_adapter' && ad.name === 'qa_vis' && ad.frame === 0 && ad.disposed === false && Object.isFrozen(ad));

  // 등록 검증
  throwsType(() => ad.registerTarget('', { mesh: mkBox(0, 0, 0) }), TypeError, 'registerTarget: 빈 id → TypeError');
  throwsType(() => ad.registerTarget('t', {}), TypeError, 'registerTarget: mesh/bounds 누락 → TypeError');
  throwsType(() => ad.registerTarget('t', { mesh: 'x' }), TypeError, 'registerTarget: mesh 문자열 → TypeError');
  throwsType(() => ad.registerTarget('t', { mesh: mkBox(0, 0, 0), foo: 1 }), TypeError, 'registerTarget: 알 수 없는 키 → TypeError');
  throwsType(() => ad.registerTarget('t', { bounds: { min: [1, 0, 0], max: [0, 0, 0] } }), RangeError, 'registerTarget: bounds min>max → RangeError');
  throwsType(() => ad.registerTarget('t', { bounds: { min: [0, 0, 0], max: [0, 0] } }), TypeError, 'registerTarget: bounds 2원소 → TypeError');
  throwsType(() => ad.registerTarget('t', { mesh: mkBox(0, 0, 0), active: 1 }), TypeError, 'registerTarget: active 정수 → TypeError');
  throwsType(() => ad.registerOccluder('w', { mesh: mkBox(0, 0, 5, 4, 4, 0.2), certifiedOpaque: false }), TypeError, 'registerOccluder: certifiedOpaque false → TypeError');
  throwsType(() => ad.registerOccluder('w', { mesh: mkBox(0, 0, 5, 4, 4, 0.2) }), TypeError, 'registerOccluder: certifiedOpaque 누락 → TypeError');
  throwsType(() => ad.registerOccluder('w', { certifiedOpaque: true }), TypeError, 'registerOccluder: mesh/screenRect 누락 → TypeError');
  throwsType(() => ad.registerOccluder('w', { certifiedOpaque: true, screenRect: { min: [0.2, 0.2], max: [0.8, 0.8] } }), TypeError, 'registerOccluder: screenRect 인데 far 누락 → TypeError');
  throwsType(() => ad.registerOccluder('w', { certifiedOpaque: true, screenRect: { min: [0.8, 0.2], max: [0.2, 0.8] }, far: 5 }), RangeError, 'registerOccluder: screenRect min>=max → RangeError');
  throwsType(() => ad.registerOccluder('w', { certifiedOpaque: true, screenRect: { min: [-0.1, 0.2], max: [0.8, 0.8] }, far: 5 }), RangeError, 'registerOccluder: screenRect 범위 밖 → RangeError');
  throwsType(() => ad.registerOccluder('w', { certifiedOpaque: true, screenRect: { min: [0.2, 0.2], max: [0.8, 0.8] }, far: 0 }), RangeError, 'registerOccluder: far 0 → RangeError');

  // 표적 5개 + 오클루더 1개(불투명 벽 z=5 · 4×4)
  const tCenter = mkBox(0, 0, 0); const tBehind = mkBox(0, 0, 20); const tRight = mkBox(20, 0, 0);
  const tFront = mkBox(0, 0, 6, 0.3, 0.3, 0.3); const tBeside = mkBox(5, 0, 0);
  const h1 = ad.registerTarget('center', { mesh: tCenter, meta: { kind: 'hall' } });
  ad.registerTarget('behind', { mesh: tBehind });
  ad.registerTarget('right', { mesh: tRight });
  ad.registerTarget('front', { mesh: tFront });
  ad.registerTarget('beside', { mesh: tBeside });
  check('registerTarget: 핸들 동결·id·kind', Object.isFrozen(h1) && h1.id === 'center' && h1.kind === 'astra_visibility_target_handle' && typeof h1.unregister === 'function' && h1.release === h1.unregister);
  throwsType(() => ad.registerTarget('center', { mesh: mkBox(0, 0, 0) }), TypeError, 'registerTarget: 중복 id → TypeError');
  const hWall = ad.registerOccluder('wall', { mesh: mkBox(0, 0, 5, 4, 4, 0.2), certifiedOpaque: true, coverageCertified: true, meta: { opaque: 'stone' } });
  check('registerOccluder: 핸들 동결·kind', Object.isFrozen(hWall) && hWall.id === 'wall' && hWall.kind === 'astra_visibility_occluder_handle');
  throwsType(() => ad.registerOccluder('wall', { mesh: mkBox(0, 0, 5, 4, 4, 0.2), certifiedOpaque: true }), TypeError, 'registerOccluder: 중복 id → TypeError');

  const before = { ...visCoreCalls };
  const rep = ad.evaluate(CAM);
  check('evaluate #1: frame 1 · counts visible 2 / frustum 2 / occluded 1 · occluderTests 3 · coreCalls 8',
    rep.kind === 'astra_visibility_frame' && rep.frame === 1 && ad.frame === 1
    && rep.counts.visible === 2 && rep.counts.frustumCulled === 2 && rep.counts.occluded === 1
    && rep.counts.skippedInactive === 0 && rep.counts.invalidBounds === 0 && rep.counts.occluderTests === 3 && rep.counts.coreCalls === 8,
    JSON.stringify(rep.counts));
  check('evaluate #1: visibleIds [front, beside] · culledIds [center, behind, right]', rep.visibleIds.join(',') === 'front,beside' && rep.culledIds.join(',') === 'center,behind,right');
  const rCenter = rep.results.find((r) => r.id === 'center'); const rBehind = rep.results.find((r) => r.id === 'behind');
  const rRight = rep.results.find((r) => r.id === 'right'); const rFront = rep.results.find((r) => r.id === 'front');
  const rBeside = rep.results.find((r) => r.id === 'beside');
  check('evaluate #1: center → occluded by wall · screen rect 공식 일치 · near 9.8 · occluderFar 5.1',
    rCenter.reason === 'occluded' && rCenter.occludedBy === 'wall' && rCenter.visible === false && rCenter.culled === true
    && near(rCenter.near, 9.8, 1e-6) && near(rCenter.occluderFar, 5.1, 1e-6)
    && near(rCenter.screen.min[0], 0.5 - 0.2 / (9.8 * TAN30) / 2, 1e-3) && near(rCenter.screen.max[0], 0.5 + 0.2 / (9.8 * TAN30) / 2, 1e-3));
  check('evaluate #1: behind/right → frustum · front → visible(가까워 깊이 분리 실패) · beside → visible(오클루더 사각형 밖)',
    rBehind.reason === 'frustum' && rRight.reason === 'frustum'
    && rFront.reason === 'visible' && near(rFront.near, 3.85, 1e-6)
    && rBeside.reason === 'visible' && rBeside.screen && rBeside.screen.min[0] > 0.85);
  check('evaluate #1: activeOccluders wall rect [≈0.146,≈0.854] · far 5.1 · source mesh', rep.activeOccluders.length === 1 && rep.activeOccluders[0].id === 'wall'
    && near(rep.activeOccluders[0].min[0], 0.5 - 0.5 * (2 / (4.9 * TAN30)), 2e-3) && near(rep.activeOccluders[0].max[0], 0.5 + 0.5 * (2 / (4.9 * TAN30)), 2e-3)
    && near(rep.activeOccluders[0].far, 5.1, 1e-6) && rep.activeOccluders[0].source === 'mesh');
  check('evaluate #1: 코어 실제 호출 8회 (outside 5 + certified 3) · 반환 동결', visCoreCalls.outsideFrustum - before.outsideFrustum === 5
    && visCoreCalls.certifiedOccluded - before.certifiedOccluded === 3 && Object.isFrozen(rep) && Object.isFrozen(rep.results) && Object.isFrozen(rep.counts)
    && Object.isFrozen(rep.results[0]) && Object.isFrozen(rep.visibleIds) && Object.isFrozen(rep.culledIds));

  // evaluate 는 순수 — mesh.visible 변경 없음
  check('evaluate 는 mesh.visible 를 건드리지 않는다', tCenter.visible === true && tBehind.visible === true && tRight.visible === true);

  // occlusion:false → 오클루전 테스트 생략
  const noOcc = ad.evaluate(CAM, { occlusion: false });
  check('evaluate occlusion:false → occluderTests 0 · center visible · frame 2', noOcc.frame === 2 && noOcc.counts.occluderTests === 0 && noOcc.counts.occluded === 0
    && noOcc.results.find((r) => r.id === 'center').reason === 'visible');

  // cull → mesh.visible 반영 · 재호출 복원 · frame 증가
  const c1 = ad.cull(CAM);
  check('cull #1: applied.hidden [center, behind, right] · shown [front, beside] · center.visible false · front.visible true',
    c1.frame === 3 && c1.applied.hidden.join(',') === 'center,behind,right' && c1.applied.shown.join(',') === 'front,beside'
    && c1.applied.hiddenCount === 3 && c1.applied.shownCount === 2 && tCenter.visible === false && tBehind.visible === false && tRight.visible === false
    && tFront.visible === true && tBeside.visible === true && Object.isFrozen(c1.applied));
  ad.setTargetActive('center', true); // no-op — active 유지
  const c2 = ad.cull(CAM);
  check('cull #2: 동일 결과 · hidden 3 유지 (이미 숨김 재기록 없음)', c2.frame === 4 && c2.applied.hidden.join(',') === 'center,behind,right'
    && ad.stats().meshesHidden === 3 && ad.stats().meshesShown === 0);
  // center 를 비활성 → hidden 목록에서 빠지고 visible 복원
  check('setTargetActive: false 반환', ad.setTargetActive('center', false) === false);
  const c3 = ad.cull(CAM);
  const rCenter3 = c3.results.find((r) => r.id === 'center');
  check('cull #3: center inactive → reason inactive · visible true · mesh 복원 · skippedInactive 1',
    rCenter3.reason === 'inactive' && rCenter3.visible === true && rCenter3.active === false && c3.counts.skippedInactive === 1
    && tCenter.visible === true && c3.applied.shown.includes('center') && ad.stats().meshesShown === 1);
  ad.setTargetActive('center', true);
  throwsType(() => ad.setTargetActive('nope', true), TypeError, 'setTargetActive: 없는 표적 → TypeError');
  throwsType(() => ad.setTargetActive('center', 'on'), TypeError, 'setTargetActive: non-boolean → TypeError');

  // screenRect 명시 오클루더 + 미인증/무효 시나리오 (별도 어댑터)
  const ad2 = createAstraVisibilityAdapter(THREE, VIS, { name: 'qa_vis2' });
  ad2.registerTarget('small', { mesh: mkBox(0, 0, 0) });
  ad2.registerOccluder('rect', { certifiedOpaque: true, screenRect: { min: [0.2, 0.2], max: [0.8, 0.8] }, far: 4 });
  const r2a = ad2.evaluate(CAM);
  check('screenRect 오클루더(far 4): 중심 표적(near 9.8) → occluded by rect', r2a.results[0].reason === 'occluded' && r2a.results[0].occludedBy === 'rect');
  ad2.unregisterOccluder('rect');
  const backWall = ad2.registerOccluder('backWall', { mesh: mkBox(0, 0, -1, 4, 4, 0.2), certifiedOpaque: true, coverageCertified: true });
  const r2b = ad2.evaluate(CAM);
  check('표적보다 뒤의 오클루더(far 11.1 > near 9.8) → 가려지지 않음 (깊이 분리 실패 · 보수적 가시)', r2b.results[0].reason === 'visible' && backWall.id === 'backWall');
  ad2.unregisterOccluder('backWall');
  // 카메라 뒤로 걸친 오클루더 → 인증 불가(그래도 outsideFrustum 은 표적만)
  ad2.registerOccluder('behindCam', { mesh: mkBox(0, 0, 25, 4, 4, 0.2), certifiedOpaque: true, coverageCertified: true });
  const r2c = ad2.evaluate(CAM);
  check('카메라 뒤 오클루더 → activeOccluders 0 · 표적 visible', r2c.activeOccluders.length === 0 && r2c.results[0].reason === 'visible');
  ad2.clearOccluders();
  // 화면 밖으로 걸친 큰 오클루더(30×30 at z=5) → onScreen false → 인증 불가
  ad2.registerOccluder('hugeWall', { mesh: mkBox(0, 0, 5, 30, 30, 0.2), certifiedOpaque: true, coverageCertified: true });
  const r2d = ad2.evaluate(CAM);
  check('화면 밖으로 걸친 오클루더 → 사각형 [0,1] 밖 → 인증 불가 (표적 visible)', r2d.activeOccluders.length === 0 && r2d.results[0].reason === 'visible');
  ad2.clearOccluders();
  ad2.dispose();

  // bounds 오버라이드 · 부모 그룹 · 빈 그룹(무효 바운드) · near 걸침/근접 · padding
  const ad3 = createAstraVisibilityAdapter(THREE, VIS, { name: 'qa_vis3', cullPadding: 0.1 });
  ad3.registerTarget('boundsOnly', { bounds: { min: [-0.2, -0.2, -0.2], max: [0.2, 0.2, 0.2] } });
  const grp = new THREE.Group(); grp.position.set(20, 0, 0); const gChild = mkBox(0, 0, 0); grp.add(gChild);
  ad3.registerTarget('grouped', { mesh: gChild });
  ad3.registerTarget('emptyGroup', { mesh: new THREE.Group() });
  ad3.registerTarget('nearStraddle', { mesh: mkBox(0, 0, 9.9, 1, 1, 1) });
  ad3.registerTarget('beforeNear', { mesh: mkBox(0, 0, 9.85, 0.2, 0.2, 0.2) });
  const r3 = ad3.evaluate(CAM);
  const byId = (rep, id) => rep.results.find((r) => r.id === id);
  check('bounds 오버라이드 표적 → 가시 (mesh 없음)', byId(r3, 'boundsOnly').reason === 'visible');
  check('부모 그룹 월드 이동 표적(x 20) → frustum 컬링', byId(r3, 'grouped').reason === 'frustum');
  check('빈 그룹(무효 바운드) → fail-open 가시 · invalidBounds 1', byId(r3, 'emptyGroup').reason === 'invalid-bounds' && byId(r3, 'emptyGroup').visible === true && r3.counts.invalidBounds === 1);
  check('near 평면 걸친 AABB(z 9.4~10.4) → 보수적 가시 유지', byId(r3, 'nearStraddle').reason === 'visible');
  check('near 평면 앞(z 9.75~9.95, near 0.5 보다 가까움) → frustum 컬링', byId(r3, 'beforeNear').reason === 'frustum');
  check('cullPadding 옵션 보고', ad3.inspect().options.cullPadding === 0.1);
  ad3.dispose();

  // stats · inspect · dispose · dispose 후 fail-closed
  const st = ad.stats();
  check('stats: frames/evaluated/frustumCulled/occluded/coreCalls/cullCalls', st.kind === 'astra_visibility_adapter' && st.frames === 5 && st.frustumCulled >= 4
    && st.occluded >= 2 && st.coreCalls === visCoreCalls.outsideFrustum + visCoreCalls.certifiedOccluded && st.cullCalls === 3
    && st.targets === 5 && st.occluders === 1 && st.disposed === false && Object.isFrozen(st));
  const ins = ad.inspect();
  check('inspect: 옵션·표적 5·오클루더 1(인증)·동결', ins.id === MODULE_ID && ins.version === MODULE_VERSION && ins.targets.length === 5 && ins.occluders.length === 1
    && ins.occluders[0].certifiedOpaque === true && ins.options.maxTargets === 256 && ins.options.maxOccluders === 32 && ins.options.occlusionEnabled === true
    && Object.isFrozen(ins) && Object.isFrozen(ins.targets) && Object.isFrozen(ins.occluders));
  // 숨겨 둔 상태에서 dispose → mesh 복원
  ad.cull(CAM); // center/behind/right 다시 숨김
  check('dispose 전 center.visible false', tCenter.visible === false);
  const rep4 = ad.dispose();
  check('dispose: 보고 동결 · targetsCleared 5 · occludersCleared 1 · meshesRestored 3', rep4.disposed === true && rep4.kind === 'astra_visibility_adapter'
    && rep4.targetsCleared === 5 && rep4.occludersCleared === 1 && rep4.meshesRestored === 3 && ad.disposed === true && Object.isFrozen(rep4));
  check('dispose: 숨긴 mesh 전부 복원(visible true)', tCenter.visible === true && tBehind.visible === true && tRight.visible === true && tFront.visible === true);
  check('dispose 멱등: 두 번째 호출 같은 보고 객체', ad.dispose() === rep4);
  check('dispose 후 inspect 는 disposed 보고(던지지 않음)', ad.inspect().disposed === true);
  check('dispose 후 evaluate/registerTarget/registerOccluder 등 동작 메서드 모두 DISPOSED_RESULT 반환(예외 아님)', ad.evaluate(CAM) === DISPOSED_RESULT
    && ad.registerTarget('x', { mesh: mkBox(0, 0, 0) }) === DISPOSED_RESULT
    && ad.registerOccluder('x', { certifiedOpaque: true, screenRect: { min: [0.2, 0.2], max: [0.8, 0.8] }, far: 1 }) === DISPOSED_RESULT
    && ad.cull(CAM) === DISPOSED_RESULT && ad.unregisterTarget('x') === DISPOSED_RESULT && ad.clearTargets() === DISPOSED_RESULT && ad.setTargetActive('x', true) === DISPOSED_RESULT);

  // remove/unregister 반환값
  const ad4 = createAstraVisibilityAdapter(THREE, VIS, {});
  const hh = ad4.registerTarget('a', { mesh: mkBox(0, 0, 0) });
  check('unregisterTarget: 핸들 1회 true · 2회 false', hh.unregister() === true && ad4.unregisterTarget('a') === false);
  ad4.registerTarget('b', { mesh: mkBox(0, 0, 0) }); ad4.registerTarget('c', { mesh: mkBox(0, 0, 0) });
  check('clearTargets: 2개 제거', ad4.clearTargets() === 2 && ad4.stats().targets === 0);
  ad4.dispose();
}

/* ════════════════════ 3-b. 불투명 재질 인증 ≠ 화면 사각형 전체 피복 인증 — DOT #7936529041 반례 ════════════════════ */
{
  // r147 RingGeometry(1,2,64) z=-5 + 작은 표적 z=-10: 중앙 raycast는 고리 0 / 표적 교차(고리 구멍으로 보임).
  //  AABB 사각형은 중앙을 덮지만 그 사각형 전체를 실루엣이 덮지 않는다 → 불투명 인증만으로는 오클루전으로 쓰지 않는다.
  const ringAd = createAstraVisibilityAdapter(THREE, VIS, { name: 'qa_vis_ring' });
  const ringMesh = new THREE.Mesh(new THREE.RingGeometry(1, 2, 64), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  ringMesh.position.set(0, 0, -5); ringMesh.updateMatrixWorld(true);
  const holeTarget = mkBox(0, 0, -10, 0.2, 0.2, 0.2);
  holeTarget.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1), 0.1, 100);
  const ringHits = rc.intersectObject(ringMesh, false).length;
  const targetHits = rc.intersectObject(holeTarget, false).length;
  check('3-b ring 반례: 중앙 raycast 고리 0 교차 / 표적 1회 이상 교차 (구멍으로 보임)', ringHits === 0 && targetHits >= 1);
  ringAd.registerTarget('hole', { mesh: holeTarget });
  ringAd.registerOccluder('ring', { mesh: ringMesh, certifiedOpaque: true });
  const rr1 = ringAd.evaluate(CAM);
  check('3-b: certifiedOpaque 만true 로 mesh 오클루더 등록해도 피복 미인증 → 표적 visible(occluded 아님) · occluderTests 0 · coverageUncertifiedOccluders 1 · activeOccluders 0',
    rr1.results[0].reason === 'visible' && rr1.results[0].visible === true && rr1.counts.occluded === 0 && rr1.counts.occluderTests === 0
    && rr1.coverageUncertifiedOccluders === 1 && rr1.activeOccluders.length === 0);
  check('3-b: inspect — certifiedOpaque true · coverageCertified false (두 인증 구분)', ringAd.inspect().occluders.length === 1
    && ringAd.inspect().occluders[0].certifiedOpaque === true && ringAd.inspect().occluders[0].coverageCertified === false);
  throwsType(() => ringAd.registerOccluder('bad', { mesh: ringMesh, certifiedOpaque: true, coverageCertified: 'yes' }), TypeError, '3-b: coverageCertified 비boolean → TypeError');
  // 호스트가 «실루엣이 사각형 전체를 덮는다» 고 명시 인증한 경우에만 AABB 사각형 오클루전을 쓴다.
  ringAd.unregisterOccluder('ring');
  ringAd.registerOccluder('ringCertified', { mesh: ringMesh, certifiedOpaque: true, coverageCertified: true });
  const rr2 = ringAd.evaluate(CAM);
  check('3-b: coverageCertified:true 명시 시에만 AABB 사각형 오클루전 사용(occluded) · coverageUncertifiedOccluders 0',
    rr2.results[0].reason === 'occluded' && rr2.results[0].occludedBy === 'ringCertified' && rr2.counts.occluded === 1
    && rr2.coverageUncertifiedOccluders === 0 && rr2.activeOccluders.length === 1 && rr2.activeOccluders[0].coverageCertified === true);
  ringAd.clearOccluders();
  ringAd.registerOccluder('rect', { certifiedOpaque: true, screenRect: { min: [0.3, 0.3], max: [0.7, 0.7] }, far: 5 });
  check('3-b: screenRect 직접 제공 → 호스트 피복 인증으로 기본 coverageCertified true', ringAd.inspect().occluders[0].coverageCertified === true);
  const rr3 = ringAd.evaluate(CAM);
  check('3-b: screenRect 오클루더 → 표적 occluded', rr3.results[0].reason === 'occluded' && rr3.results[0].occludedBy === 'rect');
  ringAd.dispose();
}

/* ════════════════════ 4. createAstraIndirectLightAdapter — #524 실연동 계약 ════════════════════ */
let giCoreCalls = 0;
const GI_PROXY = { indirectDiffuse(args) { giCoreCalls += 1; return GI.indirectDiffuse(args); } };
const LOBES = [[1, 0, 0], [2, 0, 0], [0, 3, 0], [0, 4, 0], [0, 0, 5], [0, 0, 6]];
const PI = Math.PI;
{
  // 순수 위임 헬퍼
  const rgbX = indirectDiffuseAt(GI, LOBES, { normal: [1, 0, 0], albedo: [1, 1, 1] });
  check('indirectDiffuseAt: +X 로브 = [1/π,0,0] · 동결', near3(rgbX, [1 / PI, 0, 0]) && Object.isFrozen(rgbX));
  throwsType(() => indirectDiffuseAt(null, LOBES, { normal: [1, 0, 0], albedo: [1, 1, 1] }), TypeError, 'indirectDiffuseAt: 코어 누락 → TypeError');
  throwsType(() => indirectDiffuseAt(GI, LOBES, { normal: [0, 0, 0], albedo: [1, 1, 1] }), TypeError, 'indirectDiffuseAt: 0 노멀 → TypeError');
  throwsType(() => indirectDiffuseAt(GI, LOBES, { normal: [1, 0, 0], albedo: [1, 1, 2] }), RangeError, 'indirectDiffuseAt: albedo 2 → RangeError');
  throwsType(() => indirectDiffuseAt(GI, LOBES, { normal: [1, 0, 0], albedo: [1, 1, 1], foo: 1 }), TypeError, 'indirectDiffuseAt: 알 수 없는 옵션 → TypeError');

  // 생성자 fail-closed
  throwsType(() => createAstraIndirectLightAdapter(null, GI, {}), TypeError, 'gi: THREE 누락 → TypeError');
  throwsType(() => createAstraIndirectLightAdapter({}, GI, {}), TypeError, 'gi: THREE.Color 누락 → TypeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, null, {}), TypeError, 'gi: 코어 누락 → TypeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, {}, {}), TypeError, 'gi: 코어 함수 누락 → TypeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { nope: 1 }), TypeError, 'gi: 알 수 없는 옵션 → TypeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { maxProbes: 0 }), RangeError, 'gi: maxProbes 0 → RangeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { maxMaterials: 1025 }), RangeError, 'gi: maxMaterials 1025 → RangeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { maxZones: 0 }), RangeError, 'gi: maxZones 0 → RangeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { defaultScale: 65 }), RangeError, 'gi: defaultScale 65 → RangeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { defaultRimPower: 0.1 }), RangeError, 'gi: defaultRimPower 0.1 → RangeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { name: '' }), TypeError, 'gi: 빈 name → TypeError');
  throwsType(() => createAstraIndirectLightAdapter(THREE, GI, { defaultProbe: '' }), TypeError, 'gi: 빈 defaultProbe → TypeError');

  const ad = createAstraIndirectLightAdapter(THREE, GI_PROXY, { name: 'qa_gi' });
  check('gi: kind/name/disposed 초기 · 동결', ad.kind === 'astra_indirect_light_adapter' && ad.name === 'qa_gi' && ad.disposed === false && Object.isFrozen(ad));

  // 프로브 검증
  throwsType(() => ad.setProbe('', LOBES), TypeError, 'setProbe: 빈 id → TypeError');
  throwsType(() => ad.setProbe('p', LOBES.slice(0, 5)), TypeError, 'setProbe: 5로브 → TypeError');
  throwsType(() => ad.setProbe('p', [[1, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]), TypeError, 'setProbe: 로브 2원소 → TypeError');
  throwsType(() => ad.setProbe('p', [[-1, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]), RangeError, 'setProbe: 음수 로브 → RangeError');
  throwsType(() => ad.setProbe('p', [[65505, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]), RangeError, 'setProbe: 65505 로브 → RangeError');
  throwsType(() => ad.setProbe('p', [[NaN, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]), TypeError, 'setProbe: NaN 로브 → TypeError');
  const pr = ad.setProbe('p', LOBES);
  check('setProbe: 동결 보고 · mean/maxLobe', pr.id === 'p' && Object.isFrozen(pr) && Object.isFrozen(pr.lobes) && Object.isFrozen(pr.lobes[0])
    && near3(pr.mean, [(1 + 2) / 6, (3 + 4) / 6, (5 + 6) / 6]) && near(pr.maxLobe, 6));
  check('hasProbe/listProbes/getProbe', ad.hasProbe('p') === true && ad.hasProbe('x') === false && ad.listProbes().join(',') === 'p' && ad.getProbe('p').lobes === pr.lobes);
  throwsType(() => ad.getProbe('x'), TypeError, 'getProbe: 없는 프로브 → TypeError');
  // 고유 로브 덮어쓰기 가능(동적 GI 갱신)
  const prAgain = ad.setProbe('p', LOBES);
  check('setProbe 덮어쓰기(업서트) 허용', prAgain.id === 'p' && ad.listProbes().length === 1);

  // diffuse — 6방향 정확값
  const dirs = [
    ['+X', [1, 0, 0], [1 / PI, 0, 0]], ['-X', [-1, 0, 0], [2 / PI, 0, 0]],
    ['+Y', [0, 1, 0], [0, 3 / PI, 0]], ['-Y', [0, -1, 0], [0, 4 / PI, 0]],
    ['+Z', [0, 0, 1], [0, 0, 5 / PI]], ['-Z', [0, 0, -1], [0, 0, 6 / PI]],
  ];
  let dirOk = true;
  for (const [label, n, exp] of dirs) {
    const r = ad.diffuse({ probe: 'p', normal: n, albedo: [1, 1, 1] });
    if (!near3(r.rgb, exp, 2e-5)) { dirOk = false; console.log('  dir', label, r.rgb, exp); }
  }
  check('diffuse: 6방향 로브 = 각 로브/π (동결 보고 · raw)', dirOk);
  const dDiag = ad.diffuse({ probe: 'p', normal: [1, 1, 0], albedo: [1, 1, 1] });
  check('diffuse: 대각 [1,1,0] → w=1/2씩 → +X 로브 R 0.5/π · +Y 로브 G 1.5/π', near3(dDiag.rgb, [0.5 / PI, 1.5 / PI, 0], 2e-5) && Object.isFrozen(dDiag) && Object.isFrozen(dDiag.rgb));
  const dScaled = ad.diffuse({ probe: 'p', normal: [10, 0, 0], albedo: [1, 1, 1] });
  check('diffuse: 노멀 스케일 불변 ([10,0,0] == [1,0,0])', near(dScaled.rgb[0], 1 / PI, 2e-5));
  const dAlb = ad.diffuse({ probe: 'p', normal: [0, 1, 0], albedo: [0.5, 0.25, 0.1], ao: 0.5 });
  check('diffuse: albedo·ao 가산 (G 0.25×0.5×3/π)', near(dAlb.rgb[1], 0.25 * 0.5 * 3 / PI, 1e-6) && near(dAlb.rgb[0], 0) && near(dAlb.rgb[2], 0));
  const dMet0 = ad.diffuse({ probe: 'p', normal: [0, 1, 0], albedo: [1, 1, 1], metalness: 0 });
  const dMet1 = ad.diffuse({ probe: 'p', normal: [0, 1, 0], albedo: [1, 1, 1], metalness: 1 });
  const dMet025 = ad.diffuse({ probe: 'p', normal: [0, 1, 0], albedo: [1, 1, 1], metalness: 0.25 });
  check('diffuse: metalness=1 → 0 · 0.25 → 0.75배 (core 계약)', dMet1.rgb.every((v) => v === 0) && near(dMet025.rgb[1], dMet0.rgb[1] * 0.75, 1e-6));
  const dInline = ad.diffuse({ probe: LOBES, normal: [1, 0, 0], albedo: [1, 1, 1] });
  check('diffuse: 인라인 로브 배열 직접 전달 (probeId null)', near(dInline.rgb[0], 1 / PI, 2e-5) && dInline.probeId === null);
  const dLum = ad.diffuse({ probe: 'p', normal: [0, 0, 1], albedo: [1, 1, 1] });
  check('diffuse: luminance = 0.0722×B', near(dLum.luminance, 0.0722 * 5 / PI, 1e-5));
  throwsType(() => ad.diffuse({ probe: 'p', normal: [1, 0, 0], albedo: [1, 1, 1], foo: 1 }), TypeError, 'diffuse: 알 수 없는 쿼리 키 → TypeError');
  throwsType(() => ad.diffuse({ probe: 'p', normal: [0, 0, 0], albedo: [1, 1, 1] }), TypeError, 'diffuse: 0 노멀 → TypeError');
  throwsType(() => ad.diffuse({ probe: 'p', normal: [1, 0, 0], albedo: [1, 1, 1], ao: 2 }), RangeError, 'diffuse: ao 2 → RangeError');
  throwsType(() => ad.diffuse({ probe: 'nope', normal: [1, 0, 0], albedo: [1, 1, 1] }), TypeError, 'diffuse: 없는 프로브 → TypeError');
  throwsType(() => ad.diffuse({ normal: [1, 0, 0], albedo: [1, 1, 1] }), TypeError, 'diffuse: defaultProbe 없이 probe 누락 → TypeError');

  // zoneTint — 6축
  const t1 = ad.zoneTint({ probe: 'p' });
  check('zoneTint: sky=+Y [0,3/π,0] · ground=-Y [0,4/π,0] · ambient=6축 평균 [0.5/π, 7/(6π), 11/(6π)] · coreCalls 6',
    near3(t1.sky, [0, 3 / PI, 0], 2e-5) && near3(t1.ground, [0, 4 / PI, 0], 2e-5)
    && near3(t1.ambient, [0.5 / PI, 7 / (6 * PI), 11 / (6 * PI)], 2e-5) && t1.coreCalls === 6 && t1.scale === 1 && Object.isFrozen(t1));
  const t2 = ad.zoneTint({ probe: 'p', scale: 2 });
  check('zoneTint: scale 2 → 모든 채널 2배', near3(t2.ambient, t1.ambient.map((v) => v * 2), 1e-4) && near3(t2.sky, t1.sky.map((v) => v * 2), 1e-4));
  const t3 = ad.zoneTint({ probe: 'p', skyNormal: [0, 0, 1] });
  check('zoneTint: skyNormal [0,0,1] → sky=[0,0,5/π] · coreCalls 7 (축 6 + 추가 1)', near3(t3.sky, [0, 0, 5 / PI], 2e-5) && t3.coreCalls === 7);
  throwsType(() => ad.zoneTint({ probe: 'p', scale: 65 }), RangeError, 'zoneTint: scale 65 → RangeError');
  throwsType(() => ad.zoneTint({ probe: 'p', foo: 1 }), TypeError, 'zoneTint: 알 수 없는 키 → TypeError');

  // bindZone — HemisphereLight · AmbientLight 색 갱신 · 복원
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  hemi.color.setRGB(0.1, 0.2, 0.3); hemi.groundColor.setRGB(0.4, 0.5, 0.6);
  const amb = new THREE.AmbientLight(0xffffff, 1);
  amb.color.setRGB(0.7, 0.8, 0.9);
  const hz = ad.bindZone('crypt', { probe: 'p', hemisphere: hemi, ambient: amb, meta: { room: 'crypt' } });
  check('bindZone: 핸들 동결 · 즉시 1회 적용 (hemi.color=sky · ground=ground · amb=ambient)',
    Object.isFrozen(hz) && hz.kind === 'astra_indirect_zone_handle' && hz.id === 'crypt'
    && near(hemi.color.r, t1.sky[0], 1e-5) && near(hemi.color.g, t1.sky[1], 1e-5) && near(hemi.color.b, t1.sky[2], 1e-5)
    && near(hemi.groundColor.r, t1.ground[0], 1e-5) && near(hemi.groundColor.g, t1.ground[1], 1e-5)
    && near(amb.color.r, t1.ambient[0], 1e-5) && near(amb.color.g, t1.ambient[1], 1e-5) && near(amb.color.b, t1.ambient[2], 1e-5));
  const zu = hz.update();
  check('updateZone: 보고 동결 · coreCalls 6 · updates 2', Object.isFrozen(zu) && zu.id === 'crypt' && zu.coreCalls === 6 && ad.inspect().zones[0].updates === 2);
  // 프로브를 2배로 갱신 → updateZone 재계산
  ad.setProbe('p', LOBES.map((c) => c.map((v) => v * 2)));
  const zu2 = ad.updateZone('crypt');
  check('updateZone: 프로브 갱신 반영(2배) → hemi.color 2배', near(zu2.sky[1], 2 * t1.sky[1], 1e-4) && near(hemi.color.g, 2 * t1.sky[1], 1e-4));
  ad.setProbe('p', LOBES);
  check('updateAllZones: 1개 갱신', ad.updateAllZones().length === 1);
  throwsType(() => ad.bindZone('crypt', { probe: 'p', ambient: amb }), TypeError, 'bindZone: 중복 id → TypeError');
  throwsType(() => ad.bindZone('z2', { probe: 'p' }), TypeError, 'bindZone: 라이트 누락 → TypeError');
  throwsType(() => ad.bindZone('z2', { probe: 'nope', ambient: amb }), TypeError, 'bindZone: 없는 프로브 → TypeError');
  throwsType(() => ad.bindZone('z2', { ambient: amb }), TypeError, 'bindZone: probe 누락 → TypeError');
  throwsType(() => ad.bindZone('z2', { probe: 'p', ambient: { color: { r: 0, g: 0, b: 0 } } }), TypeError, 'bindZone: setRGB 없는 라이트 → TypeError');
  throwsType(() => ad.bindZone('z2', { probe: 'p', hemisphere: { color: amb.color } }), TypeError, 'bindZone: groundColor 없는 hemisphere → TypeError');
  throwsType(() => ad.bindZone('z2', { probe: 'p', ambient: amb, foo: 1 }), TypeError, 'bindZone: 알 수 없는 키 → TypeError');
  throwsType(() => ad.updateZone('nope'), TypeError, 'updateZone: 없는 존 → TypeError');
  // 프로브 제거는 참조 중이면 거부
  throwsType(() => ad.removeProbe('p'), Error, 'removeProbe: 존/머티리얼이 참조 중이면 Error');
  check('unbindZone: 원래 색 복원(0.1,0.2,0.3 · 0.4,0.5,0.6 · 0.7,0.8,0.9) · true', hz.unbind() === true
    && near(hemi.color.r, 0.1) && near(hemi.color.g, 0.2) && near(hemi.color.b, 0.3)
    && near(hemi.groundColor.r, 0.4) && near(hemi.groundColor.g, 0.5) && near(hemi.groundColor.b, 0.6)
    && near(amb.color.r, 0.7) && near(amb.color.g, 0.8) && near(amb.color.b, 0.9));
  check('unbindZone: 두 번째 호출 false', ad.unbindZone('crypt') === false);

  // 머티리얼 fill + 셰이더 림
  const mat = new THREE.MeshStandardMaterial({ color: 0x336699, roughness: 0.6, metalness: 0 });
  mat.emissive.setRGB(0.1, 0.05, 0.02);
  const albedo = [mat.color.r, mat.color.g, mat.color.b];
  check('머티리얼 색 초기값이 선형 0~1', albedo.every((v) => v >= 0 && v <= 1) && albedo[2] > albedo[1] && albedo[1] > albedo[0]);
  check('등록 전 onBeforeCompile 은 프로토타입 기본(own 아님)', !Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile'));
  const hm = ad.registerMaterial('armor', { material: mat, probe: 'p', meta: { who: 'knight' } });
  check('registerMaterial: 핸들 동결 · 즉시 1회 적용 · 훅 설치', Object.isFrozen(hm) && hm.kind === 'astra_indirect_material_handle' && hm.id === 'armor'
    && Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') && Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey')
    && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile);
  const mr = ad.updateMaterial('armor');
  const expFill = [0, albedo[1] * 3 / PI, 0]; // normal [0,1,0] · ao 1 · metalness 0
  const expRim = [albedo[0] * 3 / (6 * PI), albedo[1] * 7 / (6 * PI), albedo[2] * 11 / (6 * PI)];
  check('updateMaterial: fill = 노멀 +Y 간접광 × albedo · rim = 6축 평균 × albedo · coreCalls 7',
    near3(mr.fill, expFill, 2e-5) && near3(mr.rim, expRim, 2e-5) && mr.coreCalls === 7 && mr.scale === 1 && mr.rimPower === 2.5 && Object.isFrozen(mr));
  check('updateMaterial: emissive = 원래 emissive + fill (원래 값 보존 가산)',
    near(mat.emissive.r, 0.1 + expFill[0], 2e-5) && near(mat.emissive.g, 0.05 + expFill[1], 2e-5) && near(mat.emissive.b, 0.02 + expFill[2], 2e-5)
    && near3(mr.emissive, [0.1 + expFill[0], 0.05 + expFill[1], 0.02 + expFill[2]], 2e-5));
  // 가짜 셰이더 컴파일로 실제 주입 확인
  const fakeShader = {
    uniforms: {},
    fragmentShader: 'void main() {\n\t#include <common>\n\tvec3 normal = vec3( 0.0, 1.0, 0.0 );\n\t#include <emissivemap_fragment>\n\tgl_FragColor = vec4( 1.0 );\n}',
  };
  mat.onBeforeCompile(fakeShader, {});
  check('셰이더 림 주입: uniforms 등록 · uniform 선언은 common 뒤 · 림 항은 emissivemap_fragment 뒤',
    fakeShader.uniforms.uAstraIndirectRimColor && fakeShader.uniforms.uAstraIndirectRimPower
    && fakeShader.fragmentShader.includes('uniform vec3 uAstraIndirectRimColor;')
    && fakeShader.fragmentShader.includes('totalEmissiveRadiance += uAstraIndirectRimColor * astraIndirectRim;')
    && fakeShader.fragmentShader.indexOf('#include <common>') < fakeShader.fragmentShader.indexOf('uniform vec3 uAstraIndirectRimColor;')
    && fakeShader.fragmentShader.indexOf('#include <emissivemap_fragment>') < fakeShader.fragmentShader.indexOf('totalEmissiveRadiance += uAstraIndirectRimColor'));
  check('셰이더 림: uniform 색 = rim 보고값 · power 2.5 · 2회 컴파일 멱등(중복 주입 없음)',
    near(fakeShader.uniforms.uAstraIndirectRimColor.value.r, mr.rim[0], 2e-5)
    && near(fakeShader.uniforms.uAstraIndirectRimColor.value.g, mr.rim[1], 2e-5)
    && near(fakeShader.uniforms.uAstraIndirectRimColor.value.b, mr.rim[2], 2e-5)
    && fakeShader.uniforms.uAstraIndirectRimPower.value === 2.5
    && fakeShader.fragmentShader.split('totalEmissiveRadiance += uAstraIndirectRimColor').length - 1 === 1);
  const again = { uniforms: {}, fragmentShader: 'void main() {\n\t#include <common>\n\t#include <emissivemap_fragment>\n}' };
  mat.onBeforeCompile(again, {});
  check('셰이더 림: 재컴파일도 1회 주입 · inspect rimInjected true', again.fragmentShader.split('totalEmissiveRadiance += uAstraIndirectRimColor').length - 1 === 1
    && ad.inspect().materials[0].rimInjected === true && ad.inspect().materials[0].hasHooks === true);
  // 앵커 없는 셰이더 → 무수정 · rimInjected false
  const matNoAnchor = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0 });
  ad.registerMaterial('plain', { material: matNoAnchor, probe: 'p' });
  const basicShader = { uniforms: {}, fragmentShader: 'void main() {\n\tgl_FragColor = vec4( 1.0 );\n}' };
  matNoAnchor.onBeforeCompile(basicShader, {});
  check('앵커 없는 셰이더 → 무수정 · rimInjected false 정직 보고', basicShader.fragmentShader === 'void main() {\n\tgl_FragColor = vec4( 1.0 );\n}'
    && Object.keys(basicShader.uniforms).length === 0 && ad.inspect().materials.find((m) => m.id === 'plain').rimInjected === false);
  throwsType(() => ad.registerMaterial('basic', { material: new THREE.MeshBasicMaterial({ color: 0xffffff }), probe: 'p' }), TypeError, 'registerMaterial: emissive 없는 Basic 머티리얼 → TypeError');
  // 물리 머티리얼 + rim:false + 스펙 옵션
  const matRimOff = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0 });
  matRimOff.emissive.setRGB(0.2, 0.2, 0.2);
  ad.registerMaterial('rimOff', { material: matRimOff, probe: 'p', rim: false, normal: [1, 0, 0], albedo: [1, 1, 1], ao: 0.5, metalness: 0.5, scale: 2 });
  const mrOff = ad.updateMaterial('rimOff');
  check('rim:false → 훅 미설치 · rim null · fill = 1×0.5×0.5×2×(1/π) = 0.5/π · emissive 가산',
    !Object.prototype.hasOwnProperty.call(matRimOff, 'onBeforeCompile') && mrOff.rim === null
    && near(mrOff.fill[0], 0.5 / PI, 2e-5) && near(matRimOff.emissive.r, 0.2 + 0.5 / PI, 2e-5));
  // metalness 1 → fill·rim 0 (core 계약 정직 확인)
  const matMetal = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1 });
  matMetal.emissive.setRGB(0.3, 0.3, 0.3);
  ad.registerMaterial('metal', { material: matMetal, probe: 'p', rim: false });
  const mrMetal = ad.updateMaterial('metal');
  check('metalness 1 머티리얼: fill [0,0,0] · emissive 불변 (디퓨즈 0 · core 계약)', mrMetal.fill.every((v) => v === 0) && near(matMetal.emissive.r, 0.3) && near(matMetal.emissive.g, 0.3));

  // onBeforeCompile 체이닝 + customProgramCacheKey 체이닝 + 복원
  const matChain = new THREE.MeshStandardMaterial({ color: 0x808080 });
  matChain.emissive.setRGB(0.01, 0.02, 0.03);
  const order = [];
  const baseCompile = function (shader) { order.push('base'); shader.fragmentShader += '\n// base-hooked\n'; };
  const baseKey = function () { return 'base-key'; };
  matChain.onBeforeCompile = baseCompile;
  matChain.customProgramCacheKey = baseKey;
  const hChain = ad.registerMaterial('chain', { material: matChain, probe: 'p' });
  check('체이닝: 등록 후 wrapper 로 교체 · own 유지', matChain.onBeforeCompile !== baseCompile && matChain.customProgramCacheKey !== baseKey);
  const chainShader = { uniforms: {}, fragmentShader: 'void main() {\n\t#include <common>\n\t#include <emissivemap_fragment>\n}' };
  matChain.onBeforeCompile(chainShader, {});
  check('체이닝: 기존 onBeforeCompile 먼저 호출 후 림 주입 · cache key 체이닝',
    order.join(',') === 'base' && chainShader.fragmentShader.includes('// base-hooked') && chainShader.fragmentShader.includes('astraIndirectRim')
    && matChain.customProgramCacheKey().startsWith('astra-indirect-rim-v1|') && matChain.customProgramCacheKey().includes('base-key'));
  check('unregisterMaterial: 훅 원상 복구(기존 baseCompile/baseKey 유지) · emissive 원복',
    hChain.release() === true && matChain.onBeforeCompile === baseCompile && matChain.customProgramCacheKey === baseKey
    && near(matChain.emissive.r, 0.01) && near(matChain.emissive.g, 0.02) && near(matChain.emissive.b, 0.03));
  check('unregisterMaterial: 두 번째 호출 false', ad.unregisterMaterial('chain') === false);

  // 머티리얼 검증 fail-closed
  throwsType(() => ad.registerMaterial('', { material: mat, probe: 'p' }), TypeError, 'registerMaterial: 빈 id → TypeError');
  throwsType(() => ad.registerMaterial('armor', { material: mat, probe: 'p' }), TypeError, 'registerMaterial: 중복 id → TypeError');
  throwsType(() => ad.registerMaterial('x1', { probe: 'p' }), TypeError, 'registerMaterial: material 누락 → TypeError');
  throwsType(() => ad.registerMaterial('x1', { material: {}, probe: 'p' }), TypeError, 'registerMaterial: material.isMaterial 아님 → TypeError');
  throwsType(() => ad.registerMaterial('x1', { material: mat, probe: 'nope' }), TypeError, 'registerMaterial: 없는 프로브 → TypeError');
  throwsType(() => ad.registerMaterial('x1', { material: mat, probe: 'p', albedo: [1, 1, 2] }), RangeError, 'registerMaterial: albedo 2 → RangeError');
  throwsType(() => ad.registerMaterial('x1', { material: mat, probe: 'p', normal: [0, 0, 0] }), TypeError, 'registerMaterial: 0 노멀 → TypeError');
  throwsType(() => ad.registerMaterial('x1', { material: mat, probe: 'p', rimPower: 0.1 }), RangeError, 'registerMaterial: rimPower 0.1 → RangeError');
  throwsType(() => ad.registerMaterial('x1', { material: mat, probe: 'p', scale: 65 }), RangeError, 'registerMaterial: scale 65 → RangeError');
  throwsType(() => ad.registerMaterial('x1', { material: mat, probe: 'p', foo: 1 }), TypeError, 'registerMaterial: 알 수 없는 키 → TypeError');
  throwsType(() => ad.updateMaterial('nope'), TypeError, 'updateMaterial: 없는 머티리얼 → TypeError');

  // 통계 · inspect · dispose (전부 원복)
  const stAll = ad.stats();
  check('stats: 프로브/머티리얼/coreCalls=프록시 호출 수 · 동결', stAll.kind === 'astra_indirect_light_adapter' && stAll.coreCalls === giCoreCalls && stAll.probes === 1 && stAll.materials >= 4
    && stAll.zoneUpdates >= 3 && stAll.materialUpdates >= 4 && stAll.diffuseCalls >= 12 && Object.isFrozen(stAll));
  const insAll = ad.inspect();
  check('inspect: probes/materials/zones/options · 동결', insAll.id === MODULE_ID && insAll.version === MODULE_VERSION && insAll.probes.join(',') === 'p'
    && insAll.materials.length === 4 && insAll.zones.length === 0 && insAll.options.maxProbes === 32 && insAll.options.defaultRimPower === 2.5
    && Object.isFrozen(insAll) && Object.isFrozen(insAll.materials));
  const matArmorBefore = mat.emissive.g;
  const disp = ad.dispose();
  check('dispose: 머티리얼 4개 복원(emissive·훅) · 프로브 정리 · 보고 동결', disp.disposed === true && disp.kind === 'astra_indirect_light_adapter'
    && disp.materialsRestored === 4 && disp.probesCleared === 1 && disp.zonesRestored === 0 && ad.disposed === true && Object.isFrozen(disp));
  check('dispose: armor emissive 원복(0.1,0.05,0.02) · 훅 제거(own 아님)', near(mat.emissive.r, 0.1) && near(mat.emissive.g, 0.05) && near(mat.emissive.b, 0.02)
    && !Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') && !Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey')
    && mat.emissive.g !== matArmorBefore);
  check('dispose 멱등: 두 번째 호출 같은 보고 객체', ad.dispose() === disp);
  check('dispose 후 inspect 는 disposed 보고', ad.inspect().disposed === true);
  check('dispose 후 diffuse/setProbe 등 동작 메서드 모두 DISPOSED_RESULT 반환(예외 아님)', ad.diffuse({ probe: 'p', normal: [1, 0, 0], albedo: [1, 1, 1] }) === DISPOSED_RESULT
    && ad.setProbe('p', LOBES) === DISPOSED_RESULT && ad.removeProbe('p') === DISPOSED_RESULT && ad.clearZones() === DISPOSED_RESULT && ad.unbindZone('z') === DISPOSED_RESULT);

  // maxProbes / maxMaterials / maxZones 상한 + defaultProbe + removeProbe(미참조)
  const adSmall = createAstraIndirectLightAdapter(THREE, GI, { defaultProbe: 'def', maxProbes: 2, maxMaterials: 1, maxZones: 1 });
  adSmall.setProbe('def', LOBES); adSmall.setProbe('p2', LOBES);
  throwsType(() => adSmall.setProbe('p3', LOBES), RangeError, 'setProbe: 프로브 상한 2 → RangeError');
  check('defaultProbe: probe 생략 시 default 사용', near(adSmall.diffuse({ normal: [1, 0, 0], albedo: [1, 1, 1] }).rgb[0], 1 / PI, 2e-5));
  check('removeProbe(미참조): true · 다시 false', adSmall.removeProbe('p2') === true && adSmall.removeProbe('p2') === false);
  const am = new THREE.MeshStandardMaterial({ color: 0xffffff });
  adSmall.registerMaterial('m1', { material: am, probe: 'def', rim: false });
  throwsType(() => adSmall.registerMaterial('m2', { material: new THREE.MeshStandardMaterial(), probe: 'def', rim: false }), RangeError, 'registerMaterial: 머티리얼 상한 1 → RangeError');
  const hz1 = adSmall.bindZone('z1', { probe: 'def', ambient: new THREE.AmbientLight() });
  throwsType(() => adSmall.bindZone('z2', { probe: 'def', ambient: new THREE.AmbientLight() }), RangeError, 'bindZone: 존 상한 1 → RangeError');
  check('clearMaterials/clearZones: 각 1개 정리', adSmall.clearMaterials() === 1 && adSmall.clearZones() === 1 && hz1.id === 'z1');
  adSmall.dispose();
}

/* ════════════════════ 5. createAstraGpuFootprintAndBackendAdapter — #525/#526 실연동 계약 ════════════════════ */
let fpCoreCalls = 0; let wgCoreCalls = 0;
const FP_PROXY = { textureFootprint(d) { fpCoreCalls += 1; return FP.textureFootprint(d); } };
const WG_PROXY = { negotiateBackend(cfg) { wgCoreCalls += 1; return WG.negotiateBackend(cfg); } };
{
  // 순수 위임 헬퍼
  const m1 = measureTextureFootprint(FP, { width: 4, height: 4, format: 'rgba8' });
  check('measureTextureFootprint: 4×4 rgba8 = 64B · levels [64] · 동결', m1.bytes === 64 && m1.levels.join(',') === '64' && m1.descriptor.layers === 1 && Object.isFrozen(m1) && Object.isFrozen(m1.levels));
  check('measureTextureFootprint: mips 3 = 84B (64+16+4) · levels [64,16,4]', measureTextureFootprint(FP, { width: 4, height: 4, format: 'rgba8', mips: 3 }).bytes === 84
    && measureTextureFootprint(FP, { width: 4, height: 4, format: 'rgba8', mips: 3 }).levels.join(',') === '64,16,4');
  check('measureTextureFootprint: layers 6 = 384B · samples 4 = 256B · bc1 5×5 = 32B · astc6x6 1×1 = 16B',
    measureTextureFootprint(FP, { width: 4, height: 4, format: 'rgba8', layers: 6 }).bytes === 384
    && measureTextureFootprint(FP, { width: 4, height: 4, format: 'rgba8', samples: 4 }).bytes === 256
    && measureTextureFootprint(FP, { width: 5, height: 5, format: 'bc1' }).bytes === 32
    && measureTextureFootprint(FP, { width: 1, height: 1, format: 'astc6x6' }).bytes === 16);
  throwsType(() => measureTextureFootprint(null, { width: 4, height: 4, format: 'rgba8' }), TypeError, 'measureTextureFootprint: 코어 누락 → TypeError');
  throwsType(() => measureTextureFootprint(FP, { width: 4, height: 4, format: 'rgba8', foo: 1 }), TypeError, 'measureTextureFootprint: 모르는 키 → TypeError');
  throwsType(() => measureTextureFootprint(FP, { width: 4, height: 4 }), TypeError, 'measureTextureFootprint: format 누락 → TypeError');
  throwsType(() => measureTextureFootprint(FP, 'x'), TypeError, 'measureTextureFootprint: descriptor 비객체 → TypeError');
  throwsType(() => measureTextureFootprint(FP, { width: 0, height: 4, format: 'rgba8' }), TypeError, 'measureTextureFootprint: width 0 → core TypeError');
  throwsType(() => measureTextureFootprint(FP, { width: 4, height: 4, format: 'rgba8', mips: 4 }), TypeError, 'measureTextureFootprint: mips 4 → core TypeError');
  throwsType(() => measureTextureFootprint(FP, { width: 4, height: 4, format: 'toString' }), TypeError, 'measureTextureFootprint: format toString → core TypeError');

  // 생성자 fail-closed
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(null, WG, {}), TypeError, 'gpu: footprintRef 누락 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, null, {}), TypeError, 'gpu: webgpuRef 누락 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter({}, WG, {}), TypeError, 'gpu: footprintRef 함수 누락 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, {}, {}), TypeError, 'gpu: webgpuRef 함수 누락 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { nope: 1 }), TypeError, 'gpu: 알 수 없는 옵션 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { budgetMB: 0 }), RangeError, 'gpu: budgetMB 0 → RangeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { budgetMB: 4097 }), RangeError, 'gpu: budgetMB 4097 → RangeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { maxTextures: 0 }), RangeError, 'gpu: maxTextures 0 → RangeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { gpu: {} }), TypeError, 'gpu: requestAdapter 없는 gpu → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { webgl: 'x' }), TypeError, 'gpu: webgl 비함수 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { requiredFeatures: [''] }), TypeError, 'gpu: 빈 feature → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { requiredLimits: { maxBufferSize: -1 } }), TypeError, 'gpu: requiredLimits 음수 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { requiredLimits: { maxBufferSize: 1.5 } }), TypeError, 'gpu: requiredLimits 소수 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { preferWebGPU: 'yes' }), TypeError, 'gpu: preferWebGPU 문자열 → TypeError');
  throwsType(() => createAstraGpuFootprintAndBackendAdapter(FP, WG, { name: '' }), TypeError, 'gpu: 빈 name → TypeError');

  const ad = createAstraGpuFootprintAndBackendAdapter(FP_PROXY, WG_PROXY, { name: 'qa_gpu' });
  check('gpu: kind/name/disposed 초기 · 기본 150MB · 동결', ad.kind === 'astra_gpu_footprint_backend_adapter' && ad.name === 'qa_gpu' && ad.disposed === false
    && ad.budget().budgetMB === 150 && ad.budget().budgetBytes === 157286400 && Object.isFrozen(ad));
  check('backendDecision 초기: unnegotiated · currentBackend null', ad.backendDecision().negotiated === false && ad.backendDecision().decision === 'unnegotiated' && ad.currentBackend() === null);

  // 150MB 예산 게이트 — 4096² rgba8 = 64MiB 씩
  const big = { width: 4096, height: 4096, format: 'rgba8' };
  const a1 = ad.admit('hero_albedo', big);
  const a2 = ad.admit('hero_normal', big);
  const a3 = ad.admit('hero_detail', big);
  check('admit #1/#2: 64MiB ×2 = 128MiB 수용 · admitted true · projected 128MiB', a1.admitted === true && a2.admitted === true
    && a1.bytes === 67108864 && a2.projectedBytes === 134217728 && a2.projectedMB === 128 && ad.budget().usedMB === 128 && ad.budget().count === 2);
  check('admit #3: 3번째 64MiB → 150MiB 초과 거부 · reason budget-exceeded · projected 192MiB · over 44,040,192B (42MiB)',
    a3.admitted === false && a3.reason === 'budget-exceeded' && a3.projectedBytes === 201326592 && a3.projectedMB === 192
    && a3.overByBytes === 44040192 && a3.overByMB === 42 && ad.budget().count === 2 && ad.budget().usedBytes === 134217728
    && Object.isFrozen(a3) && Object.isFrozen(a3.budget));
  const aDup = ad.admit('hero_albedo', big);
  check('admit 중복 id → admitted false · reason duplicate-id', aDup.admitted === false && aDup.reason === 'duplicate-id');
  const cbOk = ad.checkBudget(23068672);
  const cbNo = ad.checkBudget(23068673);
  check('checkBudget: 남은 22MiB 정확 경계 수용 · +1B 초과 거부', cbOk.ok === true && cbOk.projectedBytes === 157286400 && cbOk.overByBytes === 0
    && cbNo.ok === false && cbNo.overByBytes === 1 && cbNo.overByMB > 0 && Object.isFrozen(cbOk));
  throwsType(() => ad.checkBudget(-1), RangeError, 'checkBudget: 음수 → RangeError');
  throwsType(() => ad.checkBudget(1.5), RangeError, 'checkBudget: 소수 → RangeError');
  check('admit: 용량 상한 미도달(2 < 256) → capacityOk true', cbOk.capacityOk === true);
  check('getTexture/hasTexture/listTextures', ad.hasTexture('hero_albedo') === true && ad.hasTexture('x') === false
    && ad.getTexture('hero_albedo').bytes === 67108864 && ad.listTextures().length === 2 && ad.listTextures()[0].levels.length === 1);
  throwsType(() => ad.getTexture('x'), TypeError, 'getTexture: 없는 텍스처 → TypeError');
  const snap = ad.snapshot();
  check('snapshot: 원장(2개)·예산·stats 동결', snap.kind === 'astra_gpu_texture_ledger' && snap.textures.length === 2 && snap.budget.usedMB === 128
    && snap.stats.admitted === 2 && snap.stats.rejectedBudget === 1 && snap.stats.rejectedDuplicate === 1 && Object.isFrozen(snap) && Object.isFrozen(snap.textures));
  check('unregister: hero_albedo 해제 true · 다시 false · used 64MiB', ad.unregister('hero_albedo') === true && ad.unregister('hero_albedo') === false && ad.budget().usedMB === 64);
  check('clear: 1개 제거 · 사용량 0', ad.clear() === 1 && ad.budget().usedBytes === 0 && ad.budget().count === 0);

  // 경계: budgetMB 1 정확히 1MiB 수용 · +1B 거부
  const ad1m = createAstraGpuFootprintAndBackendAdapter(FP_PROXY, WG_PROXY, { budgetMB: 1, maxTextures: 2 });
  const b1 = ad1m.admit('exact', { width: 512, height: 512, format: 'rgba8' });
  const b2 = ad1m.admit('one-byte', { width: 1, height: 1, format: 'r8' });
  const b3 = ad1m.admit('cap', { width: 1, height: 1, format: 'r8' });
  check('budgetMB 1: 1MiB 정확 수용(<=) · +1B 거부(over 1B) · 남은 0B 이면 추가도 예산 거부', b1.admitted === true && b1.projectedBytes === 1048576
    && b2.admitted === false && b2.reason === 'budget-exceeded' && b2.overByBytes === 1 && ad1m.budget().remainingBytes === 0
    && b3.admitted === false && b3.reason === 'budget-exceeded' && b3.overByBytes === 1);
  ad1m.dispose();
  const adCap = createAstraGpuFootprintAndBackendAdapter(FP_PROXY, WG_PROXY, { maxTextures: 2 });
  check('maxTextures 2: 작은 텍스처 2개 수용 후 3번째 capacity 거부', adCap.admit('t1', { width: 2, height: 2, format: 'r8' }).admitted === true
    && adCap.admit('t2', { width: 2, height: 2, format: 'r8' }).admitted === true
    && adCap.admit('t3', { width: 2, height: 2, format: 'r8' }).reason === 'texture-capacity');
  adCap.dispose();

  // admitBatch
  const adB = createAstraGpuFootprintAndBackendAdapter(FP_PROXY, WG_PROXY, { budgetMB: 1 });
  const batch = adB.admitBatch([
    { id: 'x', descriptor: { width: 512, height: 512, format: 'rgba8' } },
    { id: 'y', descriptor: { width: 512, height: 512, format: 'rgba8' } },
    { id: 'z', descriptor: { width: 256, height: 256, format: 'rgba8' } },
  ]);
  check('admitBatch: x 수용 · y/z budget-exceeded · admitted [x] · rejected 2 · 동결', batch.kind === 'astra_gpu_footprint_batch'
    && batch.admitted.join(',') === 'x' && batch.rejected.length === 2 && batch.rejected[0].id === 'y' && batch.rejected[0].reason === 'budget-exceeded'
    && batch.rejected[1].id === 'z' && batch.results.length === 3 && batch.budget.usedMB === 1 && Object.isFrozen(batch) && Object.isFrozen(batch.results));
  throwsType(() => adB.admitBatch('x'), TypeError, 'admitBatch: 비배열 → TypeError');
  throwsType(() => adB.admitBatch([{ id: 'q', descriptor: { width: 1, height: 1, format: 'r8' }, foo: 1 }]), TypeError, 'admitBatch: 알 수 없는 키 → TypeError');
  adB.dispose();

  // ── #526 negotiate ──
  const device = { kind: 'fake-device', destroy() { deviceDestroyed += 1; } };
  let deviceDestroyed = 0;
  const ctx = { kind: 'fake-webgl2-context' };
  const adapter = { features: new Set(['a', 'b']), limits: { maxBufferSize: 100 }, requestDevice: async () => device };
  const gpuObj = { requestAdapter: async () => adapter };
  const webglFactory = () => ctx;
  const adN = createAstraGpuFootprintAndBackendAdapter(FP_PROXY, WG_PROXY, { name: 'qa_backend', gpu: gpuObj, webgl: webglFactory, requiredFeatures: ['a'], requiredLimits: { maxBufferSize: 100 } });
  const fpStartN = fpCoreCalls; const wgStartN = wgCoreCalls;

  const n1 = await adN.negotiate();
  check('negotiate: webgpu 채택 · kind webgpu · device · decision use-webgpu · fallbackUsed false · negotiationIndex 1',
    n1.kind === 'webgpu' && n1.device === device && n1.webgpu === true && n1.webgl2Fallback === false && n1.available === true
    && n1.fallbackUsed === false && n1.decision === 'use-webgpu' && n1.reason === null && n1.fallbackError === null && n1.negotiationIndex === 1 && Object.isFrozen(n1));
  check('backendDecision: negotiated true · webgpu · currentBackend device', adN.backendDecision().negotiated === true && adN.backendDecision().kind === 'webgpu'
    && adN.currentBackend().device === device && adN.currentBackend().context === null);

  const n2 = await adN.negotiate({ preferWebGPU: false });
  check('negotiate preferWebGPU false → webgl 폴백 · reason disabled · fallbackUsed true · webgl2Fallback true · context · decision fallback-webgl2',
    n2.kind === 'webgl' && n2.reason === 'disabled' && n2.context === ctx && n2.webgpu === false && n2.webgl2Fallback === true
    && n2.fallbackUsed === true && n2.available === true && n2.decision === 'fallback-webgl2' && adN.backendDecision().decision === 'fallback-webgl2');

  const n3 = await adN.negotiate({ gpu: null });
  check('negotiate gpu null → webgl 폴백 · reason unavailable', n3.kind === 'webgl' && n3.reason === 'unavailable' && n3.fallbackUsed === true && adN.backendDecision().reason === 'unavailable');

  const n4 = await adN.negotiate({ gpu: { requestAdapter: async () => null } });
  check('negotiate no-adapter → webgl 폴백 · reason no-adapter', n4.kind === 'webgl' && n4.reason === 'no-adapter');

  const n5 = await adN.negotiate({ requiredFeatures: ['a', 'c'] });
  check('negotiate missing-feature → webgl 폴백 · reason missing-feature', n5.kind === 'webgl' && n5.reason === 'missing-feature');

  const n6 = await adN.negotiate({ requiredLimits: { maxBufferSize: 101 } });
  check('negotiate missing-limit → webgl 폴백 · reason missing-limit', n6.kind === 'webgl' && n6.reason === 'missing-limit');

  const n7 = await adN.negotiate({ gpu: { requestAdapter: async () => { throw new Error('boom'); } } });
  check('negotiate webgpu-init-failed → webgl 폴백 · reason webgpu-init-failed', n7.kind === 'webgl' && n7.reason === 'webgpu-init-failed');

  const n8 = await adN.negotiate({ gpu: { requestAdapter: async () => ({ ...adapter, requestDevice: async () => null }) } });
  check('negotiate no-device → webgl 폴백 · reason no-device', n8.kind === 'webgl' && n8.reason === 'no-device');

  const n9 = await adN.negotiate({ gpu: null, webgl: () => null });
  check('negotiate webgl null → kind unavailable · available false · decision unavailable · fallbackUsed false', n9.kind === 'unavailable' && n9.available === false
    && n9.decision === 'unavailable' && n9.fallbackUsed === false && n9.context === null && n9.device === null);
  check('backendDecision: unavailable 도 negotiated true', adN.backendDecision().negotiated === true && adN.backendDecision().available === false);

  const n10 = await adN.negotiate({ gpu: null, webgl: () => { throw new Error('gl boom'); } });
  check('negotiate webgl 예외 → unavailable · fallbackError webgl-init-failed · reason 보존(unavailable)', n10.kind === 'unavailable'
    && n10.fallbackError === 'webgl-init-failed' && n10.reason === 'unavailable');
  const n11 = await adN.negotiate({ gpu: null, webgl: async () => { throw new Error('gl boom async'); } });
  check('negotiate webgl async 예외 → unavailable · fallbackError webgl-init-failed', n11.kind === 'unavailable' && n11.fallbackError === 'webgl-init-failed');

  // 정렬 제약(min*=64 허용 ≤) — 별도 gpu
  const gAlign = { requestAdapter: async () => ({ features: new Set(), limits: { minUniformBufferOffsetAlignment: 64, minStorageBufferOffsetAlignment: 64 }, requestDevice: async () => device }) };
  const n12 = await adN.negotiate({ gpu: gAlign, requiredFeatures: [], requiredLimits: { minUniformBufferOffsetAlignment: 256 } });
  const n13 = await adN.negotiate({ gpu: gAlign, requiredFeatures: [], requiredLimits: { minStorageBufferOffsetAlignment: 32 } });
  check('negotiate 정렬 제약: 64 ≤ 256 webgpu · 64 > 32 missing-limit', n12.kind === 'webgpu' && n13.kind === 'webgl' && n13.reason === 'missing-limit');

  // override/인자 검증
  await rejectsType(() => adN.negotiate({ foo: 1 }), TypeError, 'negotiate: 알 수 없는 override 키 → TypeError');
  await rejectsType(() => adN.negotiate({ requiredFeatures: [1] }), TypeError, 'negotiate: requiredFeatures 비문자열 → TypeError');
  await rejectsType(() => adN.negotiate({ requiredLimits: { x: NaN } }), TypeError, 'negotiate: requiredLimits NaN → TypeError');
  await rejectsType(() => adN.negotiate({ preferWebGPU: 'x' }), TypeError, 'negotiate: preferWebGPU 문자열 → TypeError');
  await rejectsType(() => adN.negotiate({ webgl: 'nope' }), TypeError, 'negotiate: webgl 비함수 override → TypeError');
  await rejectsType(() => adN.negotiate({ gpu: {} }), TypeError, 'negotiate: requestAdapter 없는 gpu override → TypeError');
  const adNoWebgl = createAstraGpuFootprintAndBackendAdapter(FP, WG, {});
  await rejectsType(() => adNoWebgl.negotiate(), TypeError, 'negotiate: webgl 팩토리 없음 → TypeError');
  const n14 = await adNoWebgl.negotiate({ webgl: webglFactory, gpu: gpuObj });
  check('negotiate: per-call webgl/gpu override 로 동작 (webgpu)', n14.kind === 'webgpu' && adNoWebgl.currentBackend().device === device);
  adNoWebgl.dispose();

  // stats/inspect/dispose — 기기 미파괴 · dispose 멱등 · fail-closed
  const stN = adN.stats();
  check('stats: coreCalls=프록시 델타 합 · negotiations 13 · admitted 0 · 동결', stN.kind === 'astra_gpu_footprint_backend_adapter' && stN.negotiations === 13
    && stN.coreCalls === (fpCoreCalls - fpStartN) + (wgCoreCalls - wgStartN) && stN.admitted === 0 && stN.budgetMB === 150 && Object.isFrozen(stN));
  const insN = adN.inspect();
  check('inspect: 옵션(hasGpu/hasWebgl/requiredFeatures) · backend · 동결', insN.id === MODULE_ID && insN.version === MODULE_VERSION
    && insN.options.hasGpu === true && insN.options.hasWebgl === true && insN.options.requiredFeatures.join(',') === 'a'
    && insN.options.requiredLimits.maxBufferSize === 100 && insN.backend.negotiated === true && Object.isFrozen(insN) && Object.isFrozen(insN.options));
  adN.admit('kept', { width: 8, height: 8, format: 'rgba8' });
  const dispN = adN.dispose();
  check('dispose: 원장 1개(256B) 해제 · 기기 destroy 미호출(호스트 소유) · 멱등', dispN.disposed === true && dispN.texturesCleared === 1 && dispN.bytesReleased === 256
    && dispN.deviceDestroyedByAdapter === false && dispN.deviceOwnedByHost === true && deviceDestroyed === 0 && adN.dispose() === dispN && adN.disposed === true);
  check('dispose 후 admit/measure/negotiate 등 동작 메서드 모두 DISPOSED_RESULT 반환(Promise API 는 resolve)', adN.admit('x', { width: 1, height: 1, format: 'r8' }) === DISPOSED_RESULT
    && adN.measure({ width: 1, height: 1, format: 'r8' }) === DISPOSED_RESULT && adN.clear() === DISPOSED_RESULT && adN.unregister('x') === DISPOSED_RESULT
    && (await adN.negotiate({})) === DISPOSED_RESULT);
  check('dispose 후 inspect 는 disposed 보고', adN.inspect().disposed === true);

  // negotiateBackendWith 순수 위임 헬퍼
  const w1 = await negotiateBackendWith(WG, { gpu: gpuObj, webgl: webglFactory });
  check('negotiateBackendWith: webgpu 정규화 보고 동결', w1.kind === 'webgpu' && w1.decision === 'use-webgpu' && w1.device === device && Object.isFrozen(w1));
  await rejectsType(() => negotiateBackendWith(WG, { webgl: 'x' }), TypeError, 'negotiateBackendWith: webgl 비함수 → TypeError');
  await rejectsType(() => negotiateBackendWith(null, { webgl: webglFactory }), TypeError, 'negotiateBackendWith: 코어 누락 → TypeError');
  await rejectsType(() => negotiateBackendWith(WG, { webgl: webglFactory, foo: 1 }), TypeError, 'negotiateBackendWith: 알 수 없는 키 → TypeError');
  check('코어 실제 호출: FP_PROXY/WG_PROXY 카운트 일치', fpCoreCalls > 0 && wgCoreCalls > 0);
}

console.log('darkchoco_astra_adaptive_gfx_adapter_v49 QA ' + pass + '/' + (pass + fail) + ' PASS');
if (fail) throw Error('QA failed: ' + fail + ' FAIL');
