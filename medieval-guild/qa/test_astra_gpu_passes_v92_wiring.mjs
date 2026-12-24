// QA — darkchoco_astra_gpu_passes_v92.mjs 실배선 회귀 테스트(Node 전용 · THREE/renderer 모의 객체)
// 커버: 플래그/저해상도 계산/G-buffer 필터 · 던전 한정 활성/마을 무개입 · 모바일·저사양·WebGL1 폴백 ·
//       실제 4패스 호출 순서·합성 패스 토글 · 주기 머티리얼 체이닝/캐시키/원복 · 예외 시 즉시 폴백(무예외) ·
//       컨텍스트 손실/복구 · dispose 자원 해제(중복 안전).
import {
  createAstraGpuPasses, parseAstraGpuFlags, computeLowSize, shouldIncludeInGBuffer,
  patchAstraPeriodicMaterial, restoreAstraPeriodicMaterial, ASTRA_GPU_PASSES_ID,
} from '../src/dungeon/darkchoco_astra_gpu_passes_v92.mjs';

let passCount = 0;
const results = [];
function check(cond, label) {
  if (!cond) { results.push('FAIL ' + label); throw new Error('CHECK FAIL: ' + label); }
  passCount += 1;
}

/* ── 최소 THREE 모의 객체 ─────────────────────────────────────────────── */
function makeTHREEClass(name, init) {
  return class {
    constructor(...args) {
      this.__kind = name; this.__disposed = 0; this.__args = args;
      if (init) init.apply(this, args);
    }
    dispose() { this.__disposed += 1; }
  };
}
function makeFakeTHREE() {
  const T = {
    GLSL3: 'GLSL3', RGBAFormat: 1023, UnsignedByteType: 1009, FloatType: 1015, UnsignedIntType: 1014,
    NearestFilter: 1003, NoColorSpace: '', DoubleSide: 2, NoBlending: 0, DepthFormat: 1026,
  };
  T.Vector2 = class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; return this; } };
  T.Vector3 = class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  T.Color = class { constructor(c = 0) { this.c = c; } clone() { return new T.Color(this.c); } };
  T.WebGLRenderTarget = makeTHREEClass('WebGLRenderTarget', function (w, h, o) {
    this.width = w; this.height = h; this.options = o || {};
    this.texture = { name: '', colorSpace: '', dispose() { this.__disposed = (this.__disposed || 0) + 1; } };
    this.depthTexture = null;
  });
  T.DepthTexture = makeTHREEClass('DepthTexture', function (w, h) { this.width = w; this.height = h; this.type = 0; this.format = 0; });
  T.ShaderMaterial = makeTHREEClass('ShaderMaterial', function (o) {
    Object.assign(this, o || {});
    this.uniforms = this.uniforms || {};
    this.isShaderMaterial = true;
  });
  T.MeshNormalMaterial = makeTHREEClass('MeshNormalMaterial', function (o) { Object.assign(this, o || {}); });
  T.PlaneGeometry = makeTHREEClass('PlaneGeometry', function (w, h) { this.width = w; this.height = h; });
  T.Mesh = class { constructor(geo, mat) { this.geometry = geo; this.material = mat; this.isMesh = true; this.visible = true; this.frustumCulled = true; } };
  T.OrthographicCamera = class { constructor() { this.projectionMatrix = { __proj: true }; this.projectionMatrixInverse = { __inv: true }; } };
  T.Scene = class {
    constructor() { this.children = []; this.overrideMaterial = null; this.__clear = 0; }
    add(o) { this.children.push(o); return this; }
    clear() { this.children = []; this.__clear += 1; }
    traverse(fn) { for (const c of this.children) fn(c); }
  };
  return T;
}
function makeFakeRenderer(T, opt = {}) {
  const gl = {
    FRAMEBUFFER: 36160, FRAMEBUFFER_COMPLETE: 36053, MAX_TEXTURE_SIZE: 4096,
    FRAGMENT_SHADER: 35632, HIGH_FLOAT: 36338,
    getParameter(p) { return p === 4096 ? 8192 : 0; },
    getShaderPrecisionFormat() { return { precision: 23 }; },
    getExtension(name) { return name === 'EXT_color_buffer_float' ? (opt.noFloatExt ? null : {}) : null; },
    checkFramebufferStatus() { return opt.incomplete ? 36054 : 36053; },
    isContextLost() { return !!opt.contextLostLocal; },
  };
  let currentTarget = null;
  const renderer = {
    capabilities: { isWebGL2: opt.webgl2 !== false },
    shadowMap: { autoUpdate: true },
    autoClear: true,
    info: { memory: { textures: 0, geometries: 0 } },
    getContext() { return gl; },
    getDrawingBufferSize(v) { v.x = opt.w || 640; v.y = opt.h || 400; return v; },
    getRenderTarget() { return currentTarget; },
    setRenderTarget(rt) { currentTarget = rt; },
    render(scene, camera) {
      renderer.calls.push({ scene: scene && scene.__kind ? scene.__kind : 'scene', override: !!(scene && scene.overrideMaterial), target: currentTarget });
      if (opt.throwOnRenderCall && renderer.calls.length === opt.throwOnRenderCall) throw new Error('synthetic render failure');
    },
    calls: [],
    setClearColor() {}, getClearColor() { return new T.Color(0); }, getClearAlpha() { return 1; },
  };
  return renderer;
}
function makeScene(T) {
  const scene = new T.Scene();
  scene.__kind = 'scene';
  const opaque = new T.Mesh(new T.PlaneGeometry(1, 1), { isMeshStandardMaterial: true, transparent: false, depthWrite: true });
  const transparent = new T.Mesh(new T.PlaneGeometry(1, 1), { isMeshStandardMaterial: true, transparent: true, depthWrite: false });
  const shader = new T.Mesh(new T.PlaneGeometry(1, 1), { isShaderMaterial: true, transparent: false, depthWrite: true });
  scene.add(opaque); scene.add(transparent); scene.add(shader);
  scene.__opaque = opaque; scene.__transparent = transparent; scene.__shader = shader;
  return scene;
}
function makeCamera() { return { projectionMatrix: { __p: 1 }, projectionMatrixInverse: { __i: 1 } }; }

/* ── 1. 순수 헬퍼 ───────────────────────────────────────────────────── */
check(parseAstraGpuFlags('').enabled === true, 'default flag on');
check(parseAstraGpuFlags('?astra_gpu=0').enabled === false, 'flag off');
check(parseAstraGpuFlags('?astra_gpu=1').forced === true, 'flag forced');
check(parseAstraGpuFlags('?astra_gb=0.75').gbScale === 0.75, 'flag gbScale');
check(parseAstraGpuFlags('?astra_gb=9').gbScale === null, 'flag gbScale range reject');

check(JSON.stringify(computeLowSize(160, 100, 0.5, 262144)) === JSON.stringify({ w: 80, h: 50 }), 'low size half');
const capped = computeLowSize(4096, 2160, 0.5, 262144);
check(capped.w * capped.h <= 262144 && capped.w > 0 && capped.h > 0, 'low size maxPixels cap');
check(computeLowSize(1, 1, 0.5, 0) .w >= 1, 'low size min 1');

check(shouldIncludeInGBuffer({ isMesh: true, visible: true, material: { transparent: false, depthWrite: true } }) === true, 'gbuffer opaque include');
check(shouldIncludeInGBuffer({ isMesh: true, visible: true, material: { transparent: true } }) === false, 'gbuffer transparent exclude');
check(shouldIncludeInGBuffer({ isMesh: true, visible: true, material: { isShaderMaterial: true } }) === false, 'gbuffer shader exclude');
check(shouldIncludeInGBuffer({ isSprite: true, visible: true, material: {} }) === false, 'gbuffer sprite exclude');
check(shouldIncludeInGBuffer({ isMesh: true, visible: true, userData: { astraNoGBuffer: true }, material: { transparent: false } }) === false, 'gbuffer userData exclude');

/* ── 2. 주기 머티리얼 패치 체이닝/원복 ───────────────────────────────── */
{
  const T = makeFakeTHREE();
  let priorCalled = 0;
  const priorHook = function prior(shader) { priorCalled += 1; shader.fragmentShader = 'PRIOR\\n' + shader.fragmentShader.replace('#include <common>', '#include <common>\\nvarying vec3 vSplatPosW;'); };
  const mat = new T.ShaderMaterial({});
  mat.isMeshStandardMaterial = true; mat.transparent = false;
  mat.userData = { dcSplat: true };
  mat.onBeforeCompile = priorHook;
  mat.customProgramCacheKey = () => 'prior-key';
  const r = patchAstraPeriodicMaterial(mat, { octaves: 2, cellsX: 8, cellsY: 8, seed: 123, amount: 0.14 });
  check(r.ok === true, 'periodic patch ok');
  check(mat.onBeforeCompile !== priorHook, 'periodic hook chained');
  check(mat.customProgramCacheKey().indexOf('prior-key') === 0 && mat.customProgramCacheKey().indexOf('astraPeriodic92') > 0, 'periodic cache key chains prior');
  const shader = { fragmentShader: '#include <common>\\n#include <color_fragment>\\n#include <roughnessmap_fragment>\\n#include <dithering_fragment>', vertexShader: '' };
  mat.onBeforeCompile(shader, {});
  check(priorCalled === 1, 'prior onBeforeCompile called once');
  check(shader.fragmentShader.indexOf('ASTRA_PERIODIC_MATERIAL_V92') >= 0, 'periodic GLSL injected');
  check(shader.fragmentShader.indexOf('astraMaterialApplyAlbedo(diffuseColor.rgb, astraMatUv') > shader.fragmentShader.indexOf('#include <roughnessmap_fragment>'), 'periodic applied after color');
  check(shader.fragmentShader.indexOf('vSplatPosW.xz') >= 0, 'periodic uv from world xz');
  check(r.record.patched === true && r.record.compiles === 1, 'periodic compile recorded');
  check(patchAstraPeriodicMaterial(mat, {}).ok === false, 'periodic no double patch');
  const restored = restoreAstraPeriodicMaterial(r.record);
  check(restored === true, 'periodic restore ok');
  check(mat.onBeforeCompile === priorHook, 'prior hook restored');
  check(mat.customProgramCacheKey() === 'prior-key', 'prior cache key restored');
  check(!mat.userData.astraPeriodicV92, 'periodic userData cleanup');
  restoreAstraPeriodicMaterial(r.record);
  // UV 계약이 없는 재질은 거부
  const noUv = new T.ShaderMaterial({}); noUv.isMeshStandardMaterial = true; noUv.userData = {};
  check(patchAstraPeriodicMaterial(noUv, {}).ok === false, 'periodic rejects missing UV contract');
  // 실제 SplatIBL 처럼 userData.dcSplat 이 API 객체여도 허용
  const apiMat = new T.ShaderMaterial({}); apiMat.isMeshStandardMaterial = true; apiMat.userData = { dcSplat: { module: 'darkchoco_splat_ibl_v46' } };
  apiMat.onBeforeCompile = function () {};
  const rApi = patchAstraPeriodicMaterial(apiMat, {});
  check(rApi.ok === true, 'periodic accepts dcSplat API object');
  restoreAstraPeriodicMaterial(rApi.record);
}

/* ── 3. 어댑터 기본 흐름 · 폴백 · dispose ───────────────────────────── */
{
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, { w: 640, h: 400 });
  const scene = makeScene(T);
  const camera = makeCamera();
  const floorMat = new T.ShaderMaterial({});
  floorMat.isMeshStandardMaterial = true; floorMat.transparent = false;
  floorMat.userData = { dcSplat: true };
  floorMat.onBeforeCompile = function () {};
  let theme = 'crypt';
  let mobile = false, lowEnd = false, composerOn = true;
  const hooks = {
    getTheme: () => theme, isMobile: () => mobile, isLowEnd: () => lowEnd, canUseComposer: () => composerOn,
    getFloorMaterial: () => floorMat, getWorldScale: () => 1.5, getVolumeLight: () => ({ x: 1, y: 2, z: 3 }),
  };
  const A = createAstraGpuPasses(T, renderer, hooks, { search: '' });
  check(A.id === ASTRA_GPU_PASSES_ID, 'adapter id');
  const pass = A.createComposerPass();
  check(!!pass && pass.enabled === false && pass.needsSwap === true, 'pass initial off');

  // 마을·필드: 무개입 · 주기 패치 없음
  theme = 'village';
  check(A.prepare(scene, camera, 'village') === false, 'village prepare off');
  check(pass.enabled === false, 'village pass disabled');
  check(renderer.calls.length === 0, 'village no gpu work');
  check(A.debug().sizes === null, 'village no allocations');
  check(!floorMat.userData.astraPeriodicV92, 'village periodic untouched');

  // 던전 활성: G-buffer 1회 + AO/Volume/SSR + 합성
  theme = 'crypt';
  check(A.prepare(scene, camera, 'crypt') === true, 'crypt prepare on');
  check(pass.enabled === true, 'crypt pass enabled');
  let d = A.debug();
  check(d.stats.prepassRenders === 1 && d.stats.aoRenders === 1 && d.stats.volumeRenders === 1, 'first frame passes ran');
  check(d.stats.ssrRenders === 1 && d.ssrAvailable === true, 'ssr ran');
  check(d.sizes.drawing[0] === 640 && d.sizes.drawing[1] === 400, 'drawing size');
  check(d.sizes.gbuffer[0] === 320 && d.sizes.gbuffer[1] === 200, 'gbuffer half');
  check(d.sizes.low[0] === 160 && d.sizes.low[1] === 100, 'low quarter');
  check(scene.__transparent.visible === true && scene.__shader.visible === true && scene.__opaque.visible === true, 'visibility restored after prepass');
  check(scene.overrideMaterial === null, 'overrideMaterial restored');
  check(renderer.shadowMap.autoUpdate === true, 'shadow autoUpdate restored');
  check(d.periodic.patched === true && floorMat.userData.astraPeriodicV92, 'dungeon periodic patched');
  const gbCall = renderer.calls.find((c) => c.override === true);
  check(!!gbCall, 'gbuffer override render occurred');

  // 합성 패스 렌더 → writeBuffer 로 출력
  const write = { texture: { name: 'write' } }, read = { texture: { name: 'read' } };
  const before = renderer.calls.length;
  pass.render(renderer, write, read);
  check(renderer.calls.length === before + 1 && renderer.calls[renderer.calls.length - 1].target === write, 'composite renders into writeBuffer');
  check(A.debug().stats.compositeRenders === 1, 'composite counted');

  // 마을 전환 → 패스 비활성 + 주기 패치 원복
  theme = 'village';
  check(A.prepare(scene, camera, 'village') === false, 'back to village off');
  check(pass.enabled === false, 'back to village pass off');
  check(!floorMat.userData.astraPeriodicV92, 'periodic restored on village');

  // SSD/모바일/저사양/컴포저 불가 폴백
  mobile = true; check(A.prepare(scene, camera, 'crypt') === false, 'mobile fallback');
  mobile = false; lowEnd = true; check(A.prepare(scene, camera, 'crypt') === false, 'lowEnd fallback');
  lowEnd = false; composerOn = false; check(A.prepare(scene, camera, 'crypt') === false, 'no-composer fallback');
  composerOn = true;

  // 컨텍스트 손실 → 비활성, 복구 후 재활성
  A.onContextLost();
  check(A.debug().contextLost === true, 'context lost flag');
  check(A.prepare(scene, camera, 'crypt') === false, 'prepare off while context lost');
  A.onContextRestored();
  check(A.prepare(scene, camera, 'crypt') === true, 'prepare on after restore');

  // dispose → 자원 해제 + 원복 + 중복 안전
  const rep = A.dispose();
  check(rep.disposed === true, 'dispose report');
  check(A.debug().disposed === true, 'disposed flag');
  check(!floorMat.userData.astraPeriodicV92, 'periodic restored on dispose');
  check(pass.enabled === false, 'pass disabled on dispose');
  check(A.dispose().already === true, 'double dispose safe');
  check(A.prepare(scene, camera, 'crypt') === false, 'no work after dispose');
}

/* ── 4. 저수준 폴백: WebGL1 · 모바일 · 플래그 OFF · 예외 ────────────── */
{
  const T = makeFakeTHREE();
  const cam = makeCamera();

  const r1 = makeFakeRenderer(T, { webgl2: false });
  const floor1 = new T.ShaderMaterial({}); floor1.isMeshStandardMaterial = true; floor1.userData = { dcSplat: true }; floor1.onBeforeCompile = function () {};
  const A1 = createAstraGpuPasses(T, r1, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floor1 }, { search: '' });
  check(A1.prepare(makeScene(T), cam, 'crypt') === false, 'webgl1 fallback');
  check(A1.debug().permanentReason === 'webgl2-required', 'webgl1 reason recorded');
  check(A1.debug().sizes === null, 'webgl1 no allocations');
  check(!floor1.userData.astraPeriodicV92, 'webgl1 never injects periodic GLSL');
  A1.dispose();

  const r2 = makeFakeRenderer(T, {});
  const A2 = createAstraGpuPasses(T, r2, { getTheme: () => 'crypt', isMobile: () => true, canUseComposer: () => true }, { search: '' });
  check(A2.prepare(makeScene(T), cam, 'crypt') === false, 'mobile hook fallback');
  check(A2.debug().sizes === null, 'mobile no allocations');
  A2.dispose();

  const r3 = makeFakeRenderer(T, {});
  const A3 = createAstraGpuPasses(T, r3, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=0' });
  check(A3.prepare(makeScene(T), cam, 'crypt') === false, 'flag off fallback');
  check(A3.debug().sizes === null, 'flag off no allocations');
  A3.dispose();

  // lowEnd 라도 ?astra_gpu=1 강제 시도 가능
  const r3b = makeFakeRenderer(T, {});
  const A3b = createAstraGpuPasses(T, r3b, { getTheme: () => 'crypt', isLowEnd: () => true, canUseComposer: () => true }, { search: '?astra_gpu=1' });
  check(A3b.prepare(makeScene(T), cam, 'crypt') === true, 'forced flag attempts on lowEnd');
  A3b.dispose();

  // SSR float 미지원 → SSR 만 비활성, 나머지 정상
  const r4 = makeFakeRenderer(T, { noFloatExt: true });
  const A4 = createAstraGpuPasses(T, r4, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '' });
  check(A4.prepare(makeScene(T), cam, 'crypt') === true, 'no float ext still active');
  check(A4.debug().ssrAvailable === false && A4.debug().stats.ssrRenders === 0, 'ssr disabled without float ext');
  check(A4.debug().stats.aoRenders === 1 && A4.debug().stats.volumeRenders === 1, 'ao/volume still run without float ext');
  A4.dispose();

  // FBO 미완결 → 전체 비활성(폴백)
  const r5 = makeFakeRenderer(T, { incomplete: true });
  const A5 = createAstraGpuPasses(T, r5, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '' });
  check(A5.prepare(makeScene(T), cam, 'crypt') === false, 'incomplete fbo fallback');
  check(A5.debug().permanentReason && A5.debug().permanentReason.indexOf('fbo-incomplete') >= 0, 'fbo reason recorded');
  A5.dispose();

  // 렌더 중 예외 → 예외를 던지지 않고 즉시 폴백 + 패스 비활성
  const r6 = makeFakeRenderer(T, { throwOnRenderCall: 1 });
  const A6 = createAstraGpuPasses(T, r6, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '' });
  const p6 = A6.createComposerPass();
  let threw = false;
  try { A6.prepare(makeScene(T), cam, 'crypt'); } catch (e) { threw = true; }
  check(threw === false, 'prepare never throws on render failure');
  check(A6.debug().active === false && p6.enabled === false, 'fallback disables pass');
  check(A6.debug().stats.fallbacks >= 1 && A6.debug().suspended === true, 'failure suspend recorded');
  check(A6.prepare(makeScene(T), cam, 'crypt') === false, 'suspended frame stays off');
  A6.dispose();
}

results.push('PASS ' + passCount + ' checks · ' + ASTRA_GPU_PASSES_ID + ' wiring/fallback/dispose');
console.log(results.join('\n'));
