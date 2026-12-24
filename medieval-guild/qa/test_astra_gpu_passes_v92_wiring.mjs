// QA — darkchoco_astra_gpu_passes_v92.mjs 실배선 회귀 테스트(Node 전용 · THREE/renderer 모의 객체)
// 커버: 플래그/저해상도 계산/G-buffer 필터 · 던전 한정 활성/마을 무개입 · 모바일·저사양·WebGL1 폴백 ·
//       실제 4패스 호출 순서·합성 패스 토글 · 주기 머티리얼 체이닝/캐시키/원복 · 예외 시 즉시 폴백(무예외) ·
//       컨텍스트 손실/복구 · dispose 자원 해제(중복 안전) · DOT #8017126266 장애 주입 8개(F1~F8) ·
//       DOT #8017595608 마지막 3경로(a·b·c) 반례 회귀(F9~F12) · 기본 opt-in OFF(?astra_gpu=1 명시 시만 활성).
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createAstraGpuPasses, parseAstraGpuFlags, computeLowSize, shouldIncludeInGBuffer,
  patchAstraPeriodicMaterial, restoreAstraPeriodicMaterial, ASTRA_GPU_PASSES_ID,
} from '../src/dungeon/darkchoco_astra_gpu_passes_v92.mjs';

/** 실제 vendored THREE r169 ESM 을 Node 로 불러오기(.js → 임시 .mjs 복사 후 동적 import). */
async function loadVendoredThree169() {
  const src = new URL('../vendor/three/three.module.min.js', import.meta.url);
  const dir = mkdtempSync(join(tmpdir(), 'astra92-r169-'));
  const dst = join(dir, 'three.module.min.mjs');
  copyFileSync(src, dst);
  return import(pathToFileURL(dst).href);
}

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
    __paramCalls: 0, __precisionCalls: 0, __fboCalls: 0,
    getParameter(p) { this.__paramCalls += 1; return p === 4096 ? 8192 : 0; },
    getShaderPrecisionFormat() { this.__precisionCalls += 1; return { precision: 23 }; },
    getExtension(name) { return name === 'EXT_color_buffer_float' ? (opt.noFloatExt ? null : {}) : null; },
    checkFramebufferStatus() {
      this.__fboCalls += 1;
      if (opt.fboThrowOnCall && this.__fboCalls === opt.fboThrowOnCall) throw new Error('synthetic checkFramebufferStatus failure');
      return opt.incomplete ? 36054 : 36053;
    },
    isContextLost() { return !!opt.contextLostLocal; },
  };
  let currentTarget = null, currentFace = 0, currentMip = 0;
  const renderer = {
    capabilities: { isWebGL2: opt.webgl2 !== false },
    shadowMap: { autoUpdate: true },
    autoClear: true,
    info: { memory: { textures: 0, geometries: 0 } },
    debug: opt.debug || undefined,
    getContext() { return gl; },
    getDrawingBufferSize(v) { v.x = opt.w || 640; v.y = opt.h || 400; return v; },
    getRenderTarget() { return currentTarget; },
    getActiveCubeFace() { return currentFace; },
    getActiveMipmapLevel() { return currentMip; },
    setRenderTarget(rt, face, mip) { currentTarget = rt; currentFace = face || 0; currentMip = mip || 0; },
    render(scene, camera) {
      const m = scene && scene.children && scene.children[0] && scene.children[0].material ? scene.children[0].material : null;
      const matName = m && m.name ? String(m.name) : '';
      renderer.calls.push({ scene: scene && scene.__kind ? scene.__kind : 'scene', override: !!(scene && scene.overrideMaterial), target: currentTarget, material: matName });
      if (typeof opt.onRender === 'function') opt.onRender(scene, camera, renderer);
      if (opt.throwOnRenderCall && renderer.calls.length === opt.throwOnRenderCall) throw new Error('synthetic render failure');
      if (opt.throwOnMaterials && opt.throwOnMaterials.indexOf(matName) >= 0) throw new Error('synthetic material render failure: ' + matName);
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
check(parseAstraGpuFlags('').enabled === false && parseAstraGpuFlags('').forced === false && parseAstraGpuFlags('').explicitOff === false, 'default flag off (opt-in)');
check(parseAstraGpuFlags().enabled === false, 'missing search defaults off');
check(parseAstraGpuFlags('?astra_gpu=0').enabled === false && parseAstraGpuFlags('?astra_gpu=0').explicitOff === true, 'flag off');
check(parseAstraGpuFlags('?astra_gpu=1').enabled === true && parseAstraGpuFlags('?astra_gpu=1').forced === true, 'flag ?astra_gpu=1 enabled + forced');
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
  const A = createAstraGpuPasses(T, renderer, hooks, { search: '?astra_gpu=1' });
  check(A.id === ASTRA_GPU_PASSES_ID, 'adapter id');
  const pass = A.createComposerPass();
  check(!!pass && pass.enabled === false && pass.needsSwap === false, 'pass initial off; no write acknowledgement');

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
  mobile = false; lowEnd = false;
  // lowEnd 비강제 폴백 — A 는 ?astra_gpu=1(forced) 이라 저사양을 강제 시도하므로(§4 A3b) 별도 비강제 어댑터로 확인
  {
    const rLow = makeFakeRenderer(T, {});
    const ALow = createAstraGpuPasses(T, rLow, { getTheme: () => 'crypt', isLowEnd: () => true, canUseComposer: () => true }, { flags: { enabled: true, forced: false, explicitOff: false, gbScale: null } });
    check(ALow.prepare(makeScene(T), camera, 'crypt') === false, 'lowEnd fallback');
    check(ALow.debug().sizes === null, 'lowEnd no allocations');
    ALow.dispose();
  }
  composerOn = false; check(A.prepare(scene, camera, 'crypt') === false, 'no-composer fallback');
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

/* ── 3b. 기본 opt-in OFF 경로 — GPU 자원 할당 0 · 주기 머티리얼 무패치 ── */
{
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, { w: 640, h: 400 });
  const scene = makeScene(T);
  const camera = makeCamera();
  const floorMat = new T.ShaderMaterial({});
  floorMat.isMeshStandardMaterial = true; floorMat.transparent = false; floorMat.userData = { dcSplat: true };
  const priorHook = function priorHookDefaultOff() {};
  floorMat.onBeforeCompile = priorHook;
  let rts = 0, depths = 0, geos = 0, sms = 0;
  const BaseRT = T.WebGLRenderTarget, BaseDT = T.DepthTexture, BaseGeo = T.PlaneGeometry, BaseSM = T.ShaderMaterial;
  T.WebGLRenderTarget = class extends BaseRT { constructor(...a) { super(...a); rts += 1; } };
  T.DepthTexture = class extends BaseDT { constructor(...a) { super(...a); depths += 1; } };
  T.PlaneGeometry = class extends BaseGeo { constructor(...a) { super(...a); geos += 1; } };
  T.ShaderMaterial = class extends BaseSM { constructor(...a) { super(...a); sms += 1; } };
  const A = createAstraGpuPasses(T, renderer, {
    getTheme: () => 'crypt', isMobile: () => false, isLowEnd: () => false,
    canUseComposer: () => true, getFloorMaterial: () => floorMat,
  }, { search: '' });
  const pass = A.createComposerPass();
  check(A.debug().flags.enabled === false && A.debug().flags.forced === false && A.debug().flags.explicitOff === false, 'default-off flags (enabled=false, not forced)');
  check(A.prepare(scene, camera, 'crypt') === false, 'default-off prepare false in dungeon');
  check(A.debug().sizes === null, 'default-off no allocations');
  check(rts === 0 && depths === 0 && geos === 0 && sms === 0, 'default-off zero GPU objects created (' + [rts, depths, geos, sms].join('/') + ')');
  check(renderer.calls.length === 0, 'default-off zero renderer calls');
  check(A.debug().stats.prepassRenders === 0 && A.debug().stats.aoRenders === 0 && A.debug().stats.volumeRenders === 0 && A.debug().stats.ssrRenders === 0 && A.debug().stats.compositeRenders === 0, 'default-off no pass renders');
  check(pass.enabled === false, 'default-off pass disabled');
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'default-off periodic material untouched');
  check(A.debug().periodic.patched === false && A.debug().stats.periodicPatches === 0, 'default-off zero periodic patches');
  A.dispose();
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'default-off dispose leaves material untouched');
  // 옵션 자체를 생략해도 fail-closed(기본 OFF)
  const A0 = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floorMat });
  check(A0.debug().flags.enabled === false && A0.prepare(scene, camera, 'crypt') === false, 'omitted opts defaults off');
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'omitted opts periodic untouched');
  check(rts === 0 && depths === 0 && geos === 0 && sms === 0, 'omitted opts zero GPU objects created');
  A0.dispose();
}

/* ── 4. 저수준 폴백: WebGL1 · 모바일 · 플래그 OFF · 예외 ────────────── */
{
  const T = makeFakeTHREE();
  const cam = makeCamera();

  const r1 = makeFakeRenderer(T, { webgl2: false });
  const floor1 = new T.ShaderMaterial({}); floor1.isMeshStandardMaterial = true; floor1.userData = { dcSplat: true }; floor1.onBeforeCompile = function () {};
  const A1 = createAstraGpuPasses(T, r1, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floor1 }, { search: '?astra_gpu=1' });
  check(A1.prepare(makeScene(T), cam, 'crypt') === false, 'webgl1 fallback');
  check(A1.debug().permanentReason === 'webgl2-required', 'webgl1 reason recorded');
  check(A1.debug().sizes === null, 'webgl1 no allocations');
  check(!floor1.userData.astraPeriodicV92, 'webgl1 never injects periodic GLSL');
  A1.dispose();

  const r2 = makeFakeRenderer(T, {});
  const A2 = createAstraGpuPasses(T, r2, { getTheme: () => 'crypt', isMobile: () => true, canUseComposer: () => true }, { search: '?astra_gpu=1' });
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
  const A4 = createAstraGpuPasses(T, r4, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  check(A4.prepare(makeScene(T), cam, 'crypt') === true, 'no float ext still active');
  check(A4.debug().ssrAvailable === false && A4.debug().stats.ssrRenders === 0, 'ssr disabled without float ext');
  check(A4.debug().stats.aoRenders === 1 && A4.debug().stats.volumeRenders === 1, 'ao/volume still run without float ext');
  A4.dispose();

  // FBO 미완결 → 전체 비활성(폴백)
  const r5 = makeFakeRenderer(T, { incomplete: true });
  const A5 = createAstraGpuPasses(T, r5, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  check(A5.prepare(makeScene(T), cam, 'crypt') === false, 'incomplete fbo fallback');
  check(A5.debug().permanentReason && A5.debug().permanentReason.indexOf('fbo-incomplete') >= 0, 'fbo reason recorded');
  A5.dispose();

  // 렌더 중 예외 → 예외를 던지지 않고 즉시 폴백 + 패스 비활성
  const r6 = makeFakeRenderer(T, { throwOnRenderCall: 1 });
  const A6 = createAstraGpuPasses(T, r6, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  const p6 = A6.createComposerPass();
  let threw = false;
  try { A6.prepare(makeScene(T), cam, 'crypt'); } catch (e) { threw = true; }
  check(threw === false, 'prepare never throws on render failure');
  check(A6.debug().active === false && p6.enabled === false, 'fallback disables pass');
  check(A6.debug().stats.fallbacks >= 1 && A6.debug().suspended === true, 'failure suspend recorded');
  check(A6.prepare(makeScene(T), cam, 'crypt') === false, 'suspended frame stays off');
  A6.dispose();
}

/* ── 5. DOT #8017126266 장애 주입 8개 반례 회귀 단언 (F1~F8) ────────── */

// [F1] initResources 중 두 번째 ShaderMaterial 생성 예외 → 이미 생성된 DepthTexture·RT4·PlaneGeometry·ShaderMaterial
//      7개 rollback dispose 정확히 1회(adapter.dispose() 후에도 중복 0).
{
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, {});
  const scene = makeScene(T);
  const cam = makeCamera();
  const rts = [], depths = [], geos = [], mats = [];
  const BaseRT = T.WebGLRenderTarget, BaseDT = T.DepthTexture, BaseGeo = T.PlaneGeometry, BaseSM = T.ShaderMaterial;
  T.WebGLRenderTarget = class extends BaseRT { constructor(...a) { super(...a); rts.push(this); } };
  T.DepthTexture = class extends BaseDT { constructor(...a) { super(...a); depths.push(this); } };
  T.PlaneGeometry = class extends BaseGeo { constructor(...a) { super(...a); geos.push(this); } };
  let smCalls = 0;
  T.ShaderMaterial = class extends BaseSM {
    constructor(...a) {
      smCalls += 1;
      if (smCalls === 2) throw new Error('synthetic second ShaderMaterial failure');
      super(...a); mats.push(this);
    }
  };
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  const pass = A.createComposerPass();
  const rep = A.prepare(scene, cam, 'crypt');
  const created = [...depths, ...rts, ...geos, ...mats];
  check(rep === false, 'F1 init throw → prepare false');
  check(created.length === 7, 'F1 partial creation count = 7 (got ' + created.length + ')');
  check(created.every((o) => o.__disposed === 1), 'F1 rollback disposed each exactly once');
  check(A.debug().sizes === null && A.debug().permanentReason === 'init-throw', 'F1 no res, init-throw recorded');
  check(pass.enabled === false, 'F1 pass stays disabled');
  A.dispose();
  check(created.every((o) => o.__disposed === 1), 'F1 adapter.dispose does not double-dispose (still 1)');
}

// [F2] SSR checkFramebufferStatus(4번째 호출) throw → host RT 복원(폐기된 rtSSR 잔류 금지) + rtSSR 1회 해제 + SSR만 비활성.
{
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, { fboThrowOnCall: 4 });
  const scene = makeScene(T);
  const cam = makeCamera();
  const rts = [];
  const BaseRT = T.WebGLRenderTarget;
  T.WebGLRenderTarget = class extends BaseRT { constructor(...a) { super(...a); rts.push(this); } };
  const hostRT = { name: 'host_rt' };
  renderer.setRenderTarget(hostRT);
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  const ok = A.prepare(scene, cam, 'crypt');
  const d = A.debug();
  const ssrRT = rts.find((rt) => rt.texture && rt.texture.name === 'astra92_low_ssr');
  check(ok === true, 'F2 SSR check throw → AO/Volume active');
  check(!!ssrRT && ssrRT.__disposed === 1, 'F2 SSR RT disposed exactly once');
  check(renderer.getRenderTarget() === hostRT, 'F2 host RT restored (not disposed rtSSR)');
  check(d.ssrAvailable === false && d.stats.ssrRenders === 0, 'F2 SSR disabled only');
  check(d.stats.aoRenders === 1 && d.stats.volumeRenders === 1 && d.stats.activeFrames === 1, 'F2 AO/Volume still ran');
  check(renderer.calls.every((c) => c.target !== ssrRT), 'F2 no render issued to disposed SSR RT');
  let threw = false;
  try { renderer.setRenderTarget(null); renderer.render(scene, cam); } catch (e) { threw = true; }
  check(threw === false, 'F2 same renderer renders normally after SSR failure');
  A.dispose();
  check(ssrRT.__disposed === 1, 'F2 SSR RT still disposed once after dispose()');
  check(rts.filter((rt) => rt !== ssrRT).every((rt) => rt.__disposed === 1), 'F2 main RTs disposed once on dispose');
}

const THREE169 = await loadVendoredThree169();

// [F3] 컴파일 전 연속 patch 2회 → 두 번째 거부(already-patched), restore 후 원래 hook/캐시키 복구, 외부 소유 변경 존중.
{
  const mat = new THREE169.MeshStandardMaterial({ color: 0x808080 });
  mat.userData.dcSplat = true;
  const priorHook = mat.onBeforeCompile;
  const priorKey = mat.customProgramCacheKey;
  check(Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') === false, 'F3 r169 starts without own cache key');
  const r1 = patchAstraPeriodicMaterial(mat, {});
  check(r1.ok === true, 'F3 first patch ok');
  const r2 = patchAstraPeriodicMaterial(mat, {});
  check(r2.ok === false && r2.reason === 'already-patched', 'F3 second patch before compile rejected');
  check(mat.onBeforeCompile !== priorHook, 'F3 hook installed');
  const shader = { fragmentShader: '#include <common>\nvarying vec3 vSplatPosW;\n#include <color_fragment>\n#include <roughnessmap_fragment>', vertexShader: '' };
  mat.onBeforeCompile(shader, {});
  check(r1.record.compiles === 1 && r1.record.patched === true, 'F3 compiled once');
  check(shader.fragmentShader.indexOf('ASTRA_PERIODIC_MATERIAL_V92') >= 0, 'F3 GLSL injected');
  check(restoreAstraPeriodicMaterial(r1.record) === true, 'F3 restore ok');
  check(mat.onBeforeCompile === priorHook, 'F3 original hook restored (prototype)');
  check(mat.customProgramCacheKey === priorKey, 'F3 original cache key restored (prototype)');
  check(!mat.userData.astraPeriodicV92, 'F3 userData marker removed');
  check(restoreAstraPeriodicMaterial(r1.record) === false, 'F3 second restore false');
  // 외부 소유 변경 존중: patch 후 외부에서 hook/캐시키 교체 → restore 가 덮어쓰지 않음
  const r3 = patchAstraPeriodicMaterial(mat, {});
  check(r3.ok === true, 'F3 repatch after restore ok');
  const externalHook = function externalHook() {};
  const externalKey = () => 'external-key';
  mat.onBeforeCompile = externalHook;
  mat.customProgramCacheKey = externalKey;
  restoreAstraPeriodicMaterial(r3.record);
  check(mat.onBeforeCompile === externalHook, 'F3 external hook preserved on restore');
  check(mat.customProgramCacheKey === externalKey, 'F3 external cache key preserved on restore');
  check(!mat.userData.astraPeriodicV92, 'F3 marker removed on external-hook restore');
}

// [F4] record.mat 원형 참조 → JSON.stringify(mat.userData) / 실제 r169 mat.clone() 안전(직렬화 가능한 진단만).
{
  const mat = new THREE169.MeshStandardMaterial();
  mat.userData.dcSplat = true;
  const r = patchAstraPeriodicMaterial(mat, {});
  check(r.ok === true, 'F4 patch ok');
  let jsonOk = true, json = '';
  try { json = JSON.stringify(mat.userData); } catch (e) { jsonOk = false; }
  check(jsonOk, 'F4 JSON.stringify(mat.userData) does not throw');
  const parsed = JSON.parse(json);
  const marker = parsed.astraPeriodicV92 || {};
  check(Object.keys(marker).sort().join(',') === 'compiles,installed,token,version', 'F4 userData holds only serializable diagnostics (' + Object.keys(marker).sort().join(',') + ')');
  let clone = null, cloneErr = null;
  try { clone = mat.clone(); } catch (e) { cloneErr = e; }
  check(!cloneErr && !!clone, 'F4 real r169 mat.clone() succeeds' + (cloneErr ? (' (' + cloneErr.message + ')') : ''));
  check(clone.userData.astraPeriodicV92 && clone.userData.astraPeriodicV92.token === r.token, 'F4 clone copies diagnostic marker');
  check(patchAstraPeriodicMaterial(clone, {}).ok === false, 'F4 cloned marker rejects double patch');
  restoreAstraPeriodicMaterial(r.record);
  check(!mat.userData.astraPeriodicV92, 'F4 original marker removed');
  check(!!clone.userData.astraPeriodicV92, 'F4 clone untouched');
}

// [F5] composer OFF(또는 canUseComposer 예외) → 같은 프레임 periodic 패치 즉시 해제(fail-closed) + 마을 비활성 시 RT 해제 + capability 캐싱.
{
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, {});
  const gl = renderer.getContext();
  const scene = makeScene(T);
  const cam = makeCamera();
  const floorMat = new T.ShaderMaterial({});
  floorMat.isMeshStandardMaterial = true; floorMat.transparent = false; floorMat.userData = { dcSplat: true };
  const priorHook = function priorFloorHook() {};
  floorMat.onBeforeCompile = priorHook;
  let composerOn = true;
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => composerOn, getFloorMaterial: () => floorMat }, { search: '?astra_gpu=1' });
  check(A.prepare(scene, cam, 'crypt') === true, 'F5 active with composer on');
  check(!!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile !== priorHook, 'F5 periodic patched while active');
  composerOn = false;
  check(A.prepare(scene, cam, 'crypt') === false, 'F5 composer off → prepare false');
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'F5 composer off → periodic released same frame');
  check(A.debug().periodic.patched === false, 'F5 debug periodic off');
  composerOn = true;
  const Aerr = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => { throw new Error('composer probe throw'); }, getFloorMaterial: () => floorMat }, { search: '?astra_gpu=1' });
  check(Aerr.prepare(scene, cam, 'crypt') === false && !floorMat.userData.astraPeriodicV92, 'F5 canUseComposer throw → fail-closed');
  Aerr.dispose();
  check(A.debug().sizes !== null, 'F5 dungeon owns RTs');
  check(A.prepare(scene, cam, 'village') === false, 'F5 village off');
  check(A.debug().sizes === null, 'F5 village releases owned RTs');
  A.prepare(scene, cam, 'crypt'); A.prepare(scene, cam, 'crypt');
  check(gl.__paramCalls === 1 && gl.__precisionCalls === 1, 'F5 capability gl queries cached (' + gl.__paramCalls + '/' + gl.__precisionCalls + ')');
  A.dispose();
}

// [F6] floor getter null → 이전 재질 patch 즉시 해제(패스는 계속 활성).
{
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, {});
  const scene = makeScene(T);
  const cam = makeCamera();
  const floorMat = new T.ShaderMaterial({});
  floorMat.isMeshStandardMaterial = true; floorMat.transparent = false; floorMat.userData = { dcSplat: true };
  const priorHook = function priorFloorHook() {};
  floorMat.onBeforeCompile = priorHook;
  let floor = floorMat;
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floor }, { search: '?astra_gpu=1' });
  check(A.prepare(scene, cam, 'crypt') === true && !!floorMat.userData.astraPeriodicV92, 'F6 patched with floor material');
  floor = null;
  check(A.prepare(scene, cam, 'crypt') === true, 'F6 passes stay active when floor getter null');
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'F6 previous material patch released');
  check(A.debug().periodic.patched === false, 'F6 debug periodic off');
  check(A.debug().stats.aoRenders === 2, 'F6 AO still rendered on same frame');
  floor = floorMat;
  check(A.prepare(scene, cam, 'crypt') === true && !!floorMat.userData.astraPeriodicV92, 'F6 re-patch when floor returns');
  A.dispose();
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'F6 dispose restores hook');
}

// [F7] 첫 render 호출 throw → prepare false + 당해 프레임 periodic 패치 즉시 원복 + pass 비활성 + host RT 복원 + 같은 renderer 정상 렌더.
{
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, { throwOnRenderCall: 1 });
  const scene = makeScene(T);
  const cam = makeCamera();
  const floorMat = new T.ShaderMaterial({});
  floorMat.isMeshStandardMaterial = true; floorMat.transparent = false; floorMat.userData = { dcSplat: true };
  const priorHook = function priorFloorHook() {};
  floorMat.onBeforeCompile = priorHook;
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floorMat }, { search: '?astra_gpu=1' });
  const pass = A.createComposerPass();
  const hostRT = { name: 'host_rt' };
  renderer.setRenderTarget(hostRT);
  check(A.prepare(scene, cam, 'crypt') === false, 'F7 prepare false after render throw');
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'F7 periodic released in same failing frame');
  check(A.debug().periodic.patched === false, 'F7 debug periodic off in same frame');
  check(pass.enabled === false && A.debug().active === false, 'F7 pass disabled');
  check(A.debug().stats.fallbacks === 1 && A.debug().suspended === true && A.debug().failures === 1, 'F7 suspend recorded');
  check(renderer.getRenderTarget() === hostRT, 'F7 host RT restored after render throw');
  let threw = false;
  try { renderer.setRenderTarget(null); renderer.render(scene, cam); } catch (e) { threw = true; }
  check(threw === false, 'F7 same renderer renders normally after failure');
  for (let i = 0; i < 300; i += 1) A.prepare(scene, cam, 'crypt');
  check(A.prepare(scene, cam, 'crypt') === true, 'F7 resumes after suspend window');
  // DOT #8017595608 (b): 실패 카운터는 prepare 성공이 아니라 합성까지 실제 성공한 프레임에서 초기화한다.
  check(A.debug().failures === 1, 'F7 prepare success alone does not reset failures');
  check(!!floorMat.userData.astraPeriodicV92, 'F7 periodic re-patched on successful resume');
  const read7 = { texture: { name: 'read' } }, write7 = { texture: { name: 'write' } };
  pass.render(renderer, write7, read7);
  check(A.debug().stats.compositeRenders === 1, 'F7 composite succeeded on resumed frame');
  check(A.debug().failures === 0, 'F7 consecutive failures reset on composite-success frame');
  A.dispose();
}

// [F8] 합성 실패 + 복사 폴백마저 실패 → needsSwap=false(스왑 금지, stale writeBuffer 보호) + shader 컴파일/링크 진단 명시 감지.
{
  // (a) 합성·복사 모두 throw → needsSwap=false
  const T = makeFakeTHREE();
  const renderer = makeFakeRenderer(T, { throwOnMaterials: ['astra92_composite_material', 'astra92_copy_material'] });
  const scene = makeScene(T);
  const cam = makeCamera();
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  const pass = A.createComposerPass();
  check(A.prepare(scene, cam, 'crypt') === true, 'F8a prepare ok');
  const read = { texture: { name: 'read' } }, write = { texture: { name: 'write' } };
  pass.render(renderer, write, read);
  check(pass.needsSwap === false, 'F8a composite+copy fail → needsSwap=false (swap-safe)');
  check(pass.enabled === false && A.debug().active === false, 'F8a pass disabled after composite failure');
  check(A.debug().stats.compositeCopies === 0 && A.debug().stats.fallbacks === 1 && A.debug().suspended === true, 'F8a failure suspend recorded');
  let readBuf = read, writeBuf = write;
  if (pass.needsSwap) { const t = readBuf; readBuf = writeBuf; writeBuf = t; }
  check(readBuf === read && readBuf.texture.name === 'read', 'F8a current scene buffer preserved (stale write not swapped)');
  A.dispose();

  // (b) 합성만 throw → 복사 폴백 성공 + needsSwap=true
  const r2 = makeFakeRenderer(T, { throwOnMaterials: ['astra92_composite_material'] });
  const A2 = createAstraGpuPasses(T, r2, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  const p2 = A2.createComposerPass();
  check(A2.prepare(scene, cam, 'crypt') === true, 'F8b prepare ok');
  p2.render(r2, write, read);
  check(p2.needsSwap === true && A2.debug().stats.compositeCopies === 1 && p2.enabled === false, 'F8b copy fallback succeeds → swap allowed');
  A2.dispose();

  // (c) Three.js shader compile/link 오류는 render throw 가 아니라 renderer.debug.onShaderError 진단으로 온다 — 명시 감지 후 fail-closed.
  let prevShaderErrCalls = 0;
  const prevOnShaderError = function priorShaderError() { prevShaderErrCalls += 1; };
  let injected = 0;
  const r3 = makeFakeRenderer(T, {
    debug: { checkShaderErrors: true, onShaderError: prevOnShaderError },
    onRender: (s, c, rr) => {
      const m = s && s.children && s.children[0] && s.children[0].material;
      if (m && m.name === 'astra92_ao_material' && injected === 0) {
        injected += 1;
        rr.debug.onShaderError(rr.getContext(), { name: 'astra92_ao_material' }, null, null);
      }
    },
  });
  const A3 = createAstraGpuPasses(T, r3, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  const p3 = A3.createComposerPass();
  check(A3.prepare(scene, cam, 'crypt') === false, 'F8c shader diagnostic → prepare fail-closed');
  check(p3.enabled === false && A3.debug().active === false && A3.debug().stats.fallbacks === 1, 'F8c pass disabled on shader diagnostic');
  check(A3.debug().lastError && A3.debug().lastError.indexOf('shader-error') >= 0, 'F8c shader diagnostic captured in lastError');
  check(prevShaderErrCalls === 1 && r3.debug.onShaderError === prevOnShaderError, 'F8c previous onShaderError hook preserved and restored');
  A3.dispose();
}

/* ── 6. DOT #8017595608 마지막 3경로(a·b·c) 반례 회귀 단언 (F9~F12) ─────── */

// [F9] (a) isMobile 훅/getter throw → unknown을 desktop으로 분류하지 않고 모바일로 취급(fail-closed → prepare false/무할당).
{
  const T = makeFakeTHREE();
  const cam = makeCamera();

  // (i) isMobile 훅 함수가 throw
  const r1 = makeFakeRenderer(T, {});
  const floor1 = new T.ShaderMaterial({});
  floor1.isMeshStandardMaterial = true; floor1.transparent = false; floor1.userData = { dcSplat: true };
  const priorHook1 = function priorFloorHook9() {};
  floor1.onBeforeCompile = priorHook1;
  const A1 = createAstraGpuPasses(T, r1, {
    getTheme: () => 'crypt',
    isMobile: () => { throw new Error('synthetic isMobile hook throw'); },
    canUseComposer: () => true,
    getFloorMaterial: () => floor1,
  }, { search: '?astra_gpu=1' });
  const p1 = A1.createComposerPass();
  let threw1 = false, rep1 = null;
  try { rep1 = A1.prepare(makeScene(T), cam, 'crypt'); } catch (e) { threw1 = true; }
  check(threw1 === false, 'F9a isMobile throw does not propagate');
  check(rep1 === false, 'F9a isMobile hook throw → prepare false (fail-closed)');
  check(A1.debug().active === false && p1.enabled === false, 'F9a pass disabled');
  check(A1.debug().sizes === null && A1.debug().failures === 0, 'F9a no allocation / gate close is not a failure');
  check(r1.calls.length === 0, 'F9a no gpu work when mobile is unknown');
  check(!floor1.userData.astraPeriodicV92 && floor1.onBeforeCompile === priorHook1, 'F9a periodic never patched');
  A1.dispose();

  // (ii) isMobile 프로퍼티 getter 자체가 throw
  const r2 = makeFakeRenderer(T, {});
  const hooksG = { getTheme: () => 'crypt', canUseComposer: () => true };
  Object.defineProperty(hooksG, 'isMobile', { get() { throw new Error('synthetic isMobile getter throw'); } });
  const A2 = createAstraGpuPasses(T, r2, hooksG, { search: '?astra_gpu=1' });
  const p2 = A2.createComposerPass();
  check(A2.prepare(makeScene(T), cam, 'crypt') === false, 'F9b isMobile property getter throw → prepare false (fail-closed)');
  check(A2.debug().sizes === null && p2.enabled === false, 'F9b no allocation, pass disabled');
  A2.dispose();

  // (iii) isLowEnd throw 도 같은 원칙(fail-closed) — 강제(forced=false) 경로에서 isLowEnd 훅이 평가돼야 한다
  const r3 = makeFakeRenderer(T, {});
  const A3 = createAstraGpuPasses(T, r3, {
    getTheme: () => 'crypt', canUseComposer: () => true,
    isLowEnd: () => { throw new Error('synthetic isLowEnd throw'); },
  }, { flags: { enabled: true, forced: false, explicitOff: false, gbScale: null } });
  check(A3.prepare(makeScene(T), cam, 'crypt') === false, 'F9c isLowEnd throw → prepare false (fail-closed)');
  check(A3.debug().sizes === null, 'F9c no allocation');
  A3.dispose();
}

// [F10] (b) composite 지속 throw ×4(매회 300프레임 휴지 후 재개) → prepare 성공으로 실패 카운터가 초기화되지 않고
//       3회 연속 composite 실패에서 영구 비활성 · composite 실제 성공 프레임에서만 초기화.
{
  const T = makeFakeTHREE();
  const scene = makeScene(T);
  const cam = makeCamera();
  const read = { texture: { name: 'read' } }, write = { texture: { name: 'write' } };
  const floorMat = new T.ShaderMaterial({});
  floorMat.isMeshStandardMaterial = true; floorMat.transparent = false; floorMat.userData = { dcSplat: true };
  floorMat.onBeforeCompile = function priorFloorHook10() {};
  const renderer = makeFakeRenderer(T, { throwOnMaterials: ['astra92_composite_material'] });
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floorMat }, { search: '?astra_gpu=1' });
  const pass = A.createComposerPass();
  const cycle = (n) => {
    check(A.prepare(scene, cam, 'crypt') === true, 'F10 cycle' + n + ' prepare ok');
    pass.render(renderer, write, read);   // composite throw → copy fallback
  };
  const pause300 = () => { for (let i = 0; i < 300; i += 1) A.prepare(scene, cam, 'crypt'); };

  cycle(1);
  check(A.debug().failures === 1 && A.debug().permanentReason === null, 'F10 1st composite failure → failures=1, permanent=null');
  check(pass.enabled === false && A.debug().stats.fallbacks === 1, 'F10 suspended after 1st failure');
  pause300();
  check(A.debug().failures === 1, 'F10 failures stays 1 during 300-frame pause');
  cycle(2);
  check(A.debug().failures === 2 && A.debug().permanentReason === null, 'F10 prepare success did not reset failures → 2nd failure counts (failures=2)');
  pause300();
  cycle(3);
  check(A.debug().failures === 3 && typeof A.debug().permanentReason === 'string' && A.debug().permanentReason.indexOf('failures:') === 0, 'F10 3rd consecutive failure → permanent disable (permanentReason)');
  check(A.prepare(scene, cam, 'crypt') === false, 'F10 permanently disabled after 3rd failure');
  A.dispose();

  // composite 가 실제로 성공한 프레임에서는 초기화된다.
  const T2 = makeFakeTHREE();
  const scene2 = makeScene(T2);
  const floor2 = new T2.ShaderMaterial({});
  floor2.isMeshStandardMaterial = true; floor2.transparent = false; floor2.userData = { dcSplat: true };
  let failComposite = true;
  const r2 = makeFakeRenderer(T2, {
    onRender: (s) => {
      const m = s && s.children && s.children[0] && s.children[0].material;
      if (failComposite && m && m.name === 'astra92_composite_material') throw new Error('synthetic composite fail');
    },
  });
  const A2 = createAstraGpuPasses(T2, r2, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floor2 }, { search: '?astra_gpu=1' });
  const p2 = A2.createComposerPass();
  check(A2.prepare(scene2, cam, 'crypt') === true, 'F10 reset-case prepare ok');
  p2.render(r2, write, read);
  check(A2.debug().failures === 1, 'F10 reset-case failure counted');
  for (let i = 0; i < 300; i += 1) A2.prepare(scene2, cam, 'crypt');
  check(A2.prepare(scene2, cam, 'crypt') === true, 'F10 reset-case resume prepare ok');
  check(A2.debug().failures === 1, 'F10 reset-case still 1 before composite');
  failComposite = false;
  p2.render(r2, write, read);
  check(A2.debug().stats.compositeRenders === 1 && A2.debug().failures === 0, 'F10 failures reset on composite-success frame');
  A2.dispose();
}

// [F11] (c-1) 합성 throw → 복사 폴백 shader가 throw 없이 debug.onShaderError만 발생 → 폴백 실패로 처리(needsSwap=false, compositeCopies=0).
{
  const T = makeFakeTHREE();
  const scene = makeScene(T);
  const cam = makeCamera();
  const read = { texture: { name: 'read' } }, write = { texture: { name: 'write' } };
  let prevCalls = 0;
  const prevOnShaderError = function priorCopyShaderError() { prevCalls += 1; };
  let injectedCopy = 0;
  const renderer = makeFakeRenderer(T, {
    throwOnMaterials: ['astra92_composite_material'],
    debug: { checkShaderErrors: true, onShaderError: prevOnShaderError },
    onRender: (s, c, rr) => {
      const m = s && s.children && s.children[0] && s.children[0].material;
      if (m && m.name === 'astra92_copy_material' && injectedCopy === 0) {
        injectedCopy += 1;
        rr.debug.onShaderError(rr.getContext(), { name: 'astra92_copy_material' }, null, null);
      }
    },
  });
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true }, { search: '?astra_gpu=1' });
  const pass = A.createComposerPass();
  check(A.prepare(scene, cam, 'crypt') === true, 'F11 prepare ok');
  pass.render(renderer, write, read);
  check(injectedCopy === 1, 'F11 copy shader diagnostic injected');
  check(A.debug().stats.compositeCopies === 0, 'F11 copy with shader diagnostic is not counted as success');
  check(pass.needsSwap === false, 'F11 copy diagnostic failure → needsSwap=false (swap-safe)');
  check(pass.enabled === false && A.debug().active === false, 'F11 pass disabled');
  check(A.debug().stats.fallbacks === 1 && A.debug().failures === 1 && A.debug().suspended === true, 'F11 failure recorded');
  check(prevCalls === 1 && renderer.debug.onShaderError === prevOnShaderError, 'F11 previous onShaderError preserved and restored');
  A.dispose();
}

// [F12] (c-2) 메인 RenderPass(주기 머티리얼 셰이더 컴파일) 구간의 debug.onShaderError → 주기 패치 원복 + 합성 스킵(needsSwap=false) + fail-closed.
{
  const T = makeFakeTHREE();
  const scene = makeScene(T);
  const cam = makeCamera();
  const read = { texture: { name: 'read' } }, write = { texture: { name: 'write' } };
  const floorMat = new T.ShaderMaterial({});
  floorMat.isMeshStandardMaterial = true; floorMat.transparent = false; floorMat.userData = { dcSplat: true };
  const priorHook = function priorFloorHook12() {};
  floorMat.onBeforeCompile = priorHook;
  let prevCalls = 0;
  const prevOnShaderError = function priorMainShaderError() { prevCalls += 1; };
  const renderer = makeFakeRenderer(T, { debug: { checkShaderErrors: true, onShaderError: prevOnShaderError } });
  const A = createAstraGpuPasses(T, renderer, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floorMat }, { search: '?astra_gpu=1' });
  const pass = A.createComposerPass();
  check(A.prepare(scene, cam, 'crypt') === true, 'F12 prepare ok');
  check(!!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile !== priorHook, 'F12 periodic patched on prepare');
  check(renderer.debug.onShaderError !== prevOnShaderError, 'F12 diagnostics armed across main RenderPass window');
  // 메인 RenderPass에서 주기 머티리얼 셰이더 컴파일 오류(throw 없음) 시뮬레이션
  renderer.debug.onShaderError(renderer.getContext(), { name: 'MeshStandardMaterial' }, null, null);
  check(prevCalls === 1, 'F12 previous onShaderError called');
  pass.render(renderer, write, read);
  check(renderer.debug.onShaderError === prevOnShaderError, 'F12 onShaderError hook restored at composite pass');
  check(!floorMat.userData.astraPeriodicV92 && floorMat.onBeforeCompile === priorHook, 'F12 periodic patch rolled back on main RenderPass shader error');
  check(pass.enabled === false && pass.needsSwap === false, 'F12 composite skipped (needsSwap=false, current scene preserved)');
  check(A.debug().active === false && A.debug().stats.compositeRenders === 0 && A.debug().stats.compositeCopies === 0, 'F12 no composite/copy render');
  check(A.debug().stats.fallbacks === 1 && A.debug().failures === 1 && A.debug().suspended === true, 'F12 fail-closed suspend recorded');
  check(A.debug().lastError && A.debug().lastError.indexOf('shader-error') >= 0, 'F12 shader diagnostic captured in lastError');
  A.dispose();

  // 합성 패스가 실행되지 않고 다음 prepare가 시작돼도 남은 진단으로 fail-closed + 원복된다.
  const T2 = makeFakeTHREE();
  const scene2 = makeScene(T2);
  const floor2 = new T2.ShaderMaterial({});
  floor2.isMeshStandardMaterial = true; floor2.transparent = false; floor2.userData = { dcSplat: true };
  const priorHook2 = function priorFloorHook12b() {};
  floor2.onBeforeCompile = priorHook2;
  let prevCalls2 = 0;
  const prev2 = function priorMainShaderError2() { prevCalls2 += 1; };
  const r2 = makeFakeRenderer(T2, { debug: { checkShaderErrors: true, onShaderError: prev2 } });
  const A2 = createAstraGpuPasses(T2, r2, { getTheme: () => 'crypt', canUseComposer: () => true, getFloorMaterial: () => floor2 }, { search: '?astra_gpu=1' });
  const p2 = A2.createComposerPass();
  check(A2.prepare(scene2, cam, 'crypt') === true, 'F12b prepare ok');
  r2.debug.onShaderError(r2.getContext(), { name: 'MeshStandardMaterial' }, null, null);
  check(A2.prepare(scene2, cam, 'crypt') === false, 'F12b stale main-pass diagnostic → next prepare fail-closed');
  check(r2.debug.onShaderError === prev2 && prevCalls2 === 1, 'F12b hook restored by next prepare');
  check(!floor2.userData.astraPeriodicV92 && floor2.onBeforeCompile === priorHook2, 'F12b periodic rolled back');
  check(p2.enabled === false && A2.debug().failures === 1 && A2.debug().suspended === true, 'F12b fail-closed suspend recorded');
  A2.dispose();
}

results.push('PASS ' + passCount + ' checks · ' + ASTRA_GPU_PASSES_ID + ' wiring/fallback/dispose/faults(F1~F8)+recheck3(F9~F12)');
console.log(results.join('\n'));
