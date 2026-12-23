// test_darkchoco_v49_mobile_lite.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 「모바일 경량 상용화급 엔진」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_mobile_lite.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require) · 모듈 규격 · 설명 핸들 동결
//  · ① MobileTextureBudgetV49 — estimateTextureBytes · downscaledSize · roleCapFor · downsamplePixelData(박스 필터) ·
//       옵션 fail-closed · 실 r147 DataTexture 등록 즉시 role 상한 다운스케일(알베도 512 · 노멀/러프니스 256) ·
//       예산 이내 enforceBudget ZERO_ENFORCE(할당 0) · 예산 초과 다운스케일 · LRU idle 해제 · 하드캡 LRU · pinned overBudget ·
//       callbacks · setBudgetMB · disposeEntry · disposeAll(멱등)
//  · ② AdaptiveResolutionScalerV49 — computeFrameP95(선형보간) · 옵션 fail-closed · 20ms 지속 → 1.5→1.25→1.0 ·
//       10ms 회복 → 단계 복구 · 15ms 히스테리시스 유지 · 40ms 급격한 스파이크 즉시 하향 → 바닥 0.85 → 30fps 모드 → 60fps 복구 ·
//       reset · startLevel · apply · dispose
//  · ③ MobileLODControllerV49 — lodLevelForDistance(경계 14/26m · 히스테리시스) · 프로필(60/30/15Hz · 그림자 · 입자) ·
//       옵션 fail-closed · 실 THREE.Group 메시 castShadow·세부 장식·visible 적용 · 거리 3단계 · 애니메이션 60/30/15Hz 스로틀 ·
//       드로우콜 35·트라이앵글 65k 예산 가드(priority·거리 순 컬링) · 예산 복원 · removeTarget 원복 · dispose
//  · ④ MobileSafeRenderPassV49 — 셰이더 안전 검사(gl_FragData/HalfFloat 금지) · GlowBatch(가산 · 1드로우콜 · 빌보드) ·
//       ContactShadowBatch(1드로우콜) · InstanceBatch(InstancedMesh 1드로우콜 · 행렬 · triangles) · 파사드 configureRenderer(sRGB·PCF) ·
//       capabilityReport · 집계 stats · dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  TEXTURE_BUDGET_PRESETS, TEXTURE_ROLES, TEXTURE_BUDGET_DEFAULTS, TEXTURE_BUDGET_RANGES,
  isPowerOfTwo, floorPow2, estimateTextureBytes, downscaledSize, roleCapFor, downsamplePixelData,
  normalizeTextureBudgetOptions, createMobileTextureBudget, MobileTextureBudgetV49,
  PIXEL_RATIO_STEPS, SCALER_DEFAULTS, SCALER_RANGES, percentileOfSorted, computeFrameP95,
  normalizeScalerOptions, createAdaptiveResolutionScaler, AdaptiveResolutionScalerV49,
  LOD_LEVEL_NAMES, LOD_STATE_NAMES, LOD_PROFILES, LOD_DEFAULTS, LOD_RANGES,
  lodLevelForDistance, lodProfileFor, normalizeLodOptions, createMobileLODController, MobileLODControllerV49,
  GLOW_VERTEX_SHADER, GLOW_FRAGMENT_SHADER, CONTACT_VERTEX_SHADER, CONTACT_FRAGMENT_SHADER, MOBILE_SAFE_SHADERS,
  isMobileSafeShaderSource, MOBILE_SAFE_DEFAULTS, MOBILE_SAFE_RANGES,
  createGlowBatch, createContactShadowBatch, createInstanceBatch, createMobileSafeRenderPass, MobileSafeRenderPassV49,
} from '../src/dungeon/darkchoco_mobile_lite_v49.js';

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
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_mobile_lite_v49.js', import.meta.url), 'utf8');

function makeDataTex(w, h, fn, format) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = fn(x, y);
      const o = (y * w + x) * 4;
      data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2]; data[o + 3] = p[3];
    }
  }
  const tex = new THREE.DataTexture(data, w, h, format || THREE.RGBAFormat, THREE.UnsignedByteType);
  return tex;
}
function makeGroup() {
  const group = new THREE.Group();
  const main = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  main.castShadow = true;
  const detail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0xffcc66 }));
  detail.visible = true;
  group.add(main); group.add(detail);
  return { group, main, detail };
}

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_mobile_lite_v49' && MODULE_VERSION === '49.0.0');
check('default export carries all four builders', V49
  && V49.createMobileTextureBudget === createMobileTextureBudget
  && V49.createAdaptiveResolutionScaler === createAdaptiveResolutionScaler
  && V49.createMobileLODController === createMobileLODController
  && V49.createMobileSafeRenderPass === createMobileSafeRenderPass
  && V49.createGlowBatch === createGlowBatch && V49.createContactShadowBatch === createContactShadowBatch
  && V49.createInstanceBatch === createInstanceBatch
  && V49.downsamplePixelData === downsamplePixelData && V49.lodLevelForDistance === lodLevelForDistance
  && V49.computeFrameP95 === computeFrameP95 && V49.isMobileSafeShaderSource === isMobileSafeShaderSource);
check('brief name handles exist & wired', ['MobileTextureBudgetV49', 'AdaptiveResolutionScalerV49', 'MobileLODControllerV49', 'MobileSafeRenderPassV49']
  .every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && typeof V49[k].id === 'string'));
check('handles wired to builders/defaults', MobileTextureBudgetV49.create === createMobileTextureBudget && MobileTextureBudgetV49.defaults === TEXTURE_BUDGET_DEFAULTS
  && AdaptiveResolutionScalerV49.create === createAdaptiveResolutionScaler && AdaptiveResolutionScalerV49.steps === PIXEL_RATIO_STEPS
  && MobileLODControllerV49.create === createMobileLODController && MobileLODControllerV49.profiles === LOD_PROFILES
  && MobileSafeRenderPassV49.create === createMobileSafeRenderPass && MobileSafeRenderPassV49.shaders === MOBILE_SAFE_SHADERS);
check('constants deeply frozen', isFrozenDeep(TEXTURE_BUDGET_DEFAULTS) && isFrozenDeep(TEXTURE_BUDGET_RANGES) && isFrozenDeep(TEXTURE_BUDGET_PRESETS)
  && isFrozenDeep(TEXTURE_ROLES) && isFrozenDeep(SCALER_DEFAULTS) && isFrozenDeep(SCALER_RANGES) && isFrozenDeep(PIXEL_RATIO_STEPS)
  && isFrozenDeep(LOD_DEFAULTS) && isFrozenDeep(LOD_RANGES) && isFrozenDeep(LOD_PROFILES) && isFrozenDeep(MOBILE_SAFE_DEFAULTS)
  && isFrozenDeep(MOBILE_SAFE_RANGES) && isFrozenDeep(MOBILE_SAFE_SHADERS));
check('brief defaults: 96/128MB · 1.5→1.25→1.0→0.85 · 14/26m · 35/65k', TEXTURE_BUDGET_DEFAULTS.budgetMB === 96
  && TEXTURE_BUDGET_PRESETS.lite === 96 && TEXTURE_BUDGET_PRESETS.standard === 128
  && JSON.stringify(PIXEL_RATIO_STEPS) === JSON.stringify([1.5, 1.25, 1.0, 0.85])
  && LOD_DEFAULTS.highDist === 14 && LOD_DEFAULTS.midDist === 26 && LOD_DEFAULTS.maxDrawCalls === 35 && LOD_DEFAULTS.maxTriangles === 65000
  && LOD_PROFILES.high.animHz === 60 && LOD_PROFILES.mid.animHz === 30 && LOD_PROFILES.low.animHz === 15);

/* ════════════════════ 2. ① MobileTextureBudgetV49 ════════════════════ */
check('isPowerOfTwo', isPowerOfTwo(1) && isPowerOfTwo(256) && isPowerOfTwo(512) && !isPowerOfTwo(300) && !isPowerOfTwo(0) && !isPowerOfTwo(-4) && !isPowerOfTwo(2.5));
check('floorPow2', floorPow2(512) === 512 && floorPow2(500) === 256 && floorPow2(256) === 256 && floorPow2(1) === 1 && floorPow2(0) === 1 && floorPow2(1023) === 512);
check('estimateTextureBytes: 512² RGBA8 no-mip = 1MiB', estimateTextureBytes(512, 512, 4, 1, false) === 1048576);
check('estimateTextureBytes: 512² RGBA8 mip = 4/3', estimateTextureBytes(512, 512, 4, 1, true) === Math.round((1048576 * 4) / 3));
check('estimateTextureBytes: 1024² RGBA half-float no-mip = 8MiB', estimateTextureBytes(1024, 1024, 4, 2, false) === 8388608);
check('estimateTextureBytes: 300×300 non-POT mip → no 4/3', estimateTextureBytes(300, 300, 4, 1, true) === 360000);
check('estimateTextureBytes: invalid → 0', estimateTextureBytes(0, 10) === 0 && estimateTextureBytes(NaN, 10) === 0);

const ds1 = downscaledSize(1024, 1024, 512);
check('downscaledSize 1024² → 512²', ds1.width === 512 && ds1.height === 512 && near(ds1.ratio, 0.25));
const ds2 = downscaledSize(1024, 512, 512);
check('downscaledSize 1024×512 → 512×256', ds2.width === 512 && ds2.height === 256 && near(ds2.ratio, 0.25));
const ds3 = downscaledSize(1024, 1024, 384);
check('downscaledSize 1024² target 384 → floorPow2 256²', ds3.width === 256 && ds3.height === 256);
const ds4 = downscaledSize(256, 256, 512);
check('downscaledSize under target identity', ds4.width === 256 && ds4.height === 256 && ds4.ratio === 1);
const ds5 = downscaledSize(300, 600, 300);
check('downscaledSize non-POT proportional', ds5.width === 150 && ds5.height === 300);

check('roleCapFor: albedo 512 · normal 256 · roughness 256', roleCapFor('albedo') === 512 && roleCapFor('normal') === 256 && roleCapFor('roughness') === 256
  && roleCapFor('emissive') === 512 && roleCapFor('other') === 512);
check('roleCapFor: divisor 1 → 512 · divisor 4 → 128', roleCapFor('normal', { maxTextureSize: 512, normalDivisor: 1, minTextureSize: 32 }) === 512
  && roleCapFor('roughness', { maxTextureSize: 512, roughnessDivisor: 4, minTextureSize: 32 }) === 128);
check('roleCapFor: min clamps', roleCapFor('normal', { maxTextureSize: 64, normalDivisor: 4, minTextureSize: 32 }) === 32);
check('roleCapFor: unknown role → other', roleCapFor('mystery', { maxTextureSize: 256, minTextureSize: 16 }) === 256);

// downsamplePixelData — 박스(면적 가중) 필터
{
  const src = new Uint8Array([0, 10, 20, 30, 100, 110, 120, 130, 200, 210, 220, 230, 40, 50, 60, 70]); // 2×2 RGBA
  const half = downsamplePixelData(src, 2, 2, 4, 1, 1);
  check('downsamplePixelData 2×2→1×1 = RGBA 평균', half.length === 4 && half[0] === 85 && half[1] === 95 && half[2] === 105 && half[3] === 115);
  const same = downsamplePixelData(src, 2, 2, 4, 2, 2);
  check('downsamplePixelData same size = copy', same !== src && same.length === 16 && same[15] === 70 && same[0] === 0);
  // 4×4 R 채널 체커 → 2×2: 각 2×2 블록 평균 127.5 → 반올림 128 / 0
  const chk = new Uint8Array(4 * 4 * 1);
  for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) chk[y * 4 + x] = (x + y) % 2 === 0 ? 255 : 0;
  const chkHalf = downsamplePixelData(chk, 4, 4, 1, 2, 2);
  check('downsamplePixelData 4×4 checker → 2×2 [128,128,128,128]', chkHalf.length === 4 && Array.from(chkHalf).every((v) => v === 128));
  // 상수 보존(512² RGBA)
  const big = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < big.length; i += 4) { big[i] = 12; big[i + 1] = 99; big[i + 2] = 201; big[i + 3] = 255; }
  const bigHalf = downsamplePixelData(big, 64, 64, 4, 32, 32);
  let constOk = bigHalf.length === 32 * 32 * 4;
  for (let i = 0; i < bigHalf.length && constOk; i += 4) if (bigHalf[i] !== 12 || bigHalf[i + 1] !== 99 || bigHalf[i + 2] !== 201 || bigHalf[i + 3] !== 255) constOk = false;
  check('downsamplePixelData 상수 보존', constOk);
  // 3채널(RGB) + 비정수 배율 5→2
  const rgb = new Uint8Array(25 * 3).fill(200);
  const rgbHalf = downsamplePixelData(rgb, 5, 5, 3, 2, 2);
  check('downsamplePixelData RGB 5→2 상수', rgbHalf.length === 12 && Array.from(rgbHalf).every((v) => v === 200));
  throwsType(() => downsamplePixelData(big, 64, 64, 4, 0, 32), TypeError, 'downsamplePixelData dw=0 → TypeError');
  throwsType(() => downsamplePixelData(new Uint8Array(3), 4, 4, 4, 2, 2), RangeError, 'downsamplePixelData length mismatch → RangeError');
}

// 옵션 fail-closed
throwsType(() => normalizeTextureBudgetOptions({ bogus: 1 }), TypeError, 'budget opts: unknown key → TypeError');
throwsType(() => normalizeTextureBudgetOptions({ budgetMB: 1000 }), RangeError, 'budget opts: budgetMB 1000 → RangeError');
throwsType(() => normalizeTextureBudgetOptions({ budgetMB: 'x' }), TypeError, 'budget opts: budgetMB string → TypeError');
throwsType(() => normalizeTextureBudgetOptions({ normalDivisor: 1.5 }), TypeError, 'budget opts: normalDivisor 1.5 → TypeError');
throwsType(() => normalizeTextureBudgetOptions({ maxTextureSize: 64, minTextureSize: 512 }), RangeError, 'budget opts: min > max → RangeError');
throwsType(() => normalizeTextureBudgetOptions({ onEvict: 'x' }), TypeError, 'budget opts: onEvict non-fn → TypeError');
const nb = normalizeTextureBudgetOptions({ budgetMB: 128, maxTextureSize: 1024, normalDivisor: 2 });
check('budget opts normalize 128MB/1024/2', nb.budgetMB === 128 && nb.maxTextureSize === 1024 && nb.normalDivisor === 2 && nb.minTextureSize === 32);

/* ── 실제 r147 DataTexture 로 생성 핸들 검증 ── */
{
  const calls = { down: 0, evict: 0 };
  const budget = createMobileTextureBudget(THREE, { budgetMB: 96, onDownscale: () => { calls.down += 1; }, onEvict: () => { calls.evict += 1; } });
  check('budget default stats 96MB', budget.stats().budgetMB === 96 && budget.getBudgetBytes() === 96 * 1024 * 1024 && budget.getUsedBytes() === 0);
  // 알베도 512 — 상한 이내(다운스케일 없음)
  const albedo512 = makeDataTex(512, 512, (x, y) => [x & 255, y & 255, 128, 255]);
  const idA = budget.register(albedo512, { key: 'hero_albedo', role: 'albedo' });
  check('register albedo 512 → key id · no downscale', idA === 'hero_albedo' && budget.getUsedBytes() === 1048576 && calls.down === 0);
  // 알베도 1024 — 상한 512 로 등록 즉시 자동 다운스케일
  const albedo1024 = makeDataTex(1024, 1024, (x, y) => [((x >> 2) & 255), ((y >> 2) & 255), 64, 255]);
  const idB = budget.register(albedo1024, { key: 'hero_albedo_big', role: 'albedo' });
  const eB = budget.getEntries().find((e) => e.id === idB);
  check('register albedo 1024 → auto 512 (downscales 1)', eB.width === 512 && eB.height === 512 && eB.downscales === 1 && eB.bytes === 1048576 && calls.down === 1);
  check('DataTexture image mutated to 512² × 4', albedo1024.image.width === 512 && albedo1024.image.height === 512
    && albedo1024.image.data.length === 512 * 512 * 4 && albedo1024.version > 0);
  // 픽셀 검증 — 1024² 에서 4×4 블록이 같은 값(x>>2, y>>2)이었으므로 512² 결과도 같은 값
  {
    const d = albedo1024.image.data;
    let ok = true;
    for (let i = 0; i < 200; i += 1) {
      const x = (i * 37) % 512; const y = (i * 91) % 512;
      const o = (y * 512 + x) * 4;
      if (d[o] !== ((x >> 1) & 255) || d[o + 1] !== ((y >> 1) & 255) || d[o + 2] !== 64 || d[o + 3] !== 255) { ok = false; break; }
    }
    check('data texture box-filter preserves 4×4-block pattern', ok);
  }
  // 노멀 512 → 상한 256 자동 다운스케일(절반 해상도)
  const normal512 = makeDataTex(512, 512, () => [128, 128, 255, 255]);
  const idN = budget.register(normal512, { key: 'hero_normal', role: 'normal' });
  const eN = budget.getEntries().find((e) => e.id === idN);
  check('register normal 512 → auto 256 (half res)', eN.width === 256 && eN.height === 256 && eN.bytes === 256 * 256 * 4 && normal512.image.width === 256);
  // 러프니스 512 → 256
  const rough512 = makeDataTex(512, 512, () => [77, 77, 77, 255]);
  const idR = budget.register(rough512, { key: 'hero_rough', role: 'roughness' });
  check('register roughness 512 → auto 256', budget.getEntries().find((e) => e.id === idR).width === 256 && rough512.image.data[0] === 77);
  check('usedBytes = 2 × 1MiB + 2 × 256KiB', budget.getUsedBytes() === 2 * 1048576 + 2 * 262144);
  check('stats utilization · downscales 3 · registerCount 4', budget.stats().downscales === 3 && budget.stats().registerCount === 4 && near(budget.stats().utilization, 2.5 / 96, 1e-3));
  // 예산 이내 enforceBudget — ZERO_ENFORCE 동일 객체(할당 0)
  const z1 = budget.enforceBudget(10);
  const z2 = budget.gc(11);
  check('under-budget enforceBudget returns ZERO_ENFORCE (same frozen object)', z1 === z2 && z1.skipped === true && Object.isFrozen(z1) && z1.usedBytes === 0);
  // applyCaps idempotent
  check('applyCaps already capped → 0', budget.applyCaps() === 0);
  // touch · beginFrame
  check('touch by texture · by id · unknown false', budget.touch(albedo512, 50) === true && budget.touch('hero_normal', 60) === true && budget.touch('nope') === false && budget.getEntries().find((e) => e.id === 'hero_albedo').lastUseFrame === 50);
  check('beginFrame increments/assigns', budget.beginFrame() === 12 && budget.beginFrame(500) === 500 && budget.getFrame() === 500);
  check('getTextureId', budget.getTextureId(rough512) === 'hero_rough' && budget.getTextureId({}) === null);
  // register 실패들
  throwsType(() => budget.register({}), TypeError, 'register non-texture → TypeError');
  throwsType(() => budget.register(makeDataTex(8, 8, () => [0, 0, 0, 255]), { key: 'hero_albedo', role: 'other' }), Error, 'register duplicate key → Error');
  throwsType(() => budget.register(makeDataTex(8, 8, () => [0, 0, 0, 255]), { role: 'bogus' }), TypeError, 'register unknown role → TypeError');
  throwsType(() => budget.register(makeDataTex(8, 8, () => [0, 0, 0, 255]), { pinned: 'yes' }), TypeError, 'register pinned non-bool → TypeError');
  throwsType(() => budget.register(albedo512, { role: 'albedo' }), Error, 'register same texture twice → Error');
  throwsType(() => budget.register(makeDataTex(8, 8, () => [0, 0, 0, 255]), { bogus: 1 }), TypeError, 'register unknown option → TypeError');
  // setBudgetMB
  check('setBudgetMB 128 → 128MB', budget.setBudgetMB(128) === 128 && budget.getBudgetBytes() === 128 * 1024 * 1024);
  check('setBudgetMB clamps/ignores', budget.setBudgetMB(1000) === 192 && budget.setBudgetMB(NaN) === 192 && budget.setBudgetMB(48) === 48);
  // disposeEntry / disposeAll
  check('disposeEntry removes and disposes texture', budget.disposeEntry('hero_rough') === true && budget.getEntries().length === 3 && calls.evict === 1 && budget.stats().evictions === 1);
  const rep = budget.disposeAll();
  check('disposeAll disposes all · report · idempotent', rep.disposed === true && rep.registerCount === 4 && budget.getUsedBytes() === 0 && budget.getEntries().length === 0
    && budget.disposeAll() === rep && budget.isDisposed() === true && calls.evict === 4);
  throwsType(() => budget.register(makeDataTex(8, 8, () => [0, 0, 0, 255])), Error, 'register after disposeAll → Error');
}

/* ── 예산 초과: 다운스케일 반복 → 하드캡 해제 · LRU idle ── */
{
  // 4 × 2048² RGBA(16MB) = 64MB > 48MB 예산, idle 아님 → 다운스케일 2회(12MB 씩 절감)
  const budget = createMobileTextureBudget(THREE, { budgetMB: 48, maxTextureSize: 2048, lruIdleFrames: 180 });
  const texs = [];
  for (let i = 0; i < 4; i += 1) {
    const t = makeDataTex(2048, 2048, () => [i * 10, 20, 30, 255]);
    texs.push(t);
    budget.register(t, { key: 'big' + i, role: 'albedo' });
  }
  check('4 × 2048² = 64MB over 48MB budget', budget.getUsedBytes() === 64 * 1048576 && budget.stats().overBudget === true);
  const sum = budget.enforceBudget(10);
  check('enforceBudget: 2 downscales · no eviction · under budget', sum.downscales === 2 && sum.evictions === 0 && sum.overBudget === false && sum.skipped === false && sum.usedBytes === 40 * 1048576 && budget.getUsedBytes() === 40 * 1048576);
  const entries = budget.getEntries();
  const halves = entries.filter((e) => e.width === 1024).length;
  check('two largest downscaled 2048→1024 · other two stay 2048', halves === 2 && entries.filter((e) => e.width === 2048).length === 2
    && entries.reduce((s, e) => s + e.bytes, 0) === budget.getUsedBytes());
  check('downscaled DataTexture data length 1024² × 4', texs.some((t) => t.image.width === 1024 && t.image.data.length === 1024 * 1024 * 4));
  // 이제 within budget → ZERO
  check('after enforce → ZERO_ENFORCE', budget.enforceBudget(11).skipped === true);
  budget.disposeAll();
}
{
  // LRU idle 해제 우선: 48MB 예산 · lruIdleFrames 50 · 4 × 2048²(16MB)
  let disposedCount = 0;
  const evicted = [];
  const budget = createMobileTextureBudget(THREE, { budgetMB: 48, maxTextureSize: 2048, lruIdleFrames: 50, onEvict: (id) => evicted.push(id) });
  const mk = (key, frame) => {
    budget.beginFrame(frame);
    const t = makeDataTex(2048, 2048, () => [1, 2, 3, 255]);
    const orig = t.dispose.bind(t);
    t.dispose = () => { disposedCount += 1; orig(); };
    budget.register(t, { key, role: 'albedo' });
    return t;
  };
  mk('A', 0); mk('B', 100);
  budget.beginFrame(200);
  budget.touch('A', 200); // A 최근 사용
  mk('C', 200);
  check('A+B+C = 48MB exactly → not over', budget.getUsedBytes() === 48 * 1048576 && budget.stats().overBudget === false);
  mk('D', 200); // 64MB > 48MB
  const sum = budget.gc(200);
  check('gc evicts idle LRU (B age 100 ≥ 50) first · 1 eviction · 0 downscale', sum.evictions === 1 && sum.downscales === 0 && evicted.length === 1 && evicted[0] === 'B'
    && sum.usedBytes === 48 * 1048576 && disposedCount === 1 && budget.getUsedBytes() === 48 * 1048576);
  check('A·C·D remain', budget.getEntries().map((e) => e.id).sort().join(',') === 'A,C,D');
  budget.disposeAll();
  check('disposeAll disposes remaining 3', disposedCount === 4);
}
{
  // 하드캡 — 예산 초과 + idle 없음 + downscale 불가(Float32 DataTexture) → 가장 오래된 비고정 LRU 해제
  const budget = createMobileTextureBudget(THREE, { budgetMB: 48, maxTextureSize: 2048, lruIdleFrames: 100000 });
  for (let i = 0; i < 4; i += 1) {
    budget.beginFrame(i);
    const ft = new THREE.DataTexture(new Float32Array(1024 * 1024 * 4), 1024, 1024, THREE.RGBAFormat, THREE.FloatType);
    budget.register(ft, { key: 'H' + i, role: 'albedo' }); // 1024² RGBA float = 16MB
  }
  check('Float32 DataTexture registered as 16MB each → 64MB over 48MB', budget.getUsedBytes() === 64 * 1048576 && budget.stats().overBudget === true);
  const sum = budget.enforceBudget(10);
  check('hard cap: no idle · float not downscalable → evicts oldest unpinned LRU H0', sum.evictions === 1 && sum.downscales === 0 && sum.usedBytes === 48 * 1048576 && budget.getEntries().map((e) => e.id).sort().join(',') === 'H1,H2,H3');
  budget.disposeAll();
}
{
  // 전부 pinned → overBudget 보고
  const budget = createMobileTextureBudget(THREE, { budgetMB: 48, maxTextureSize: 2048 });
  for (let i = 0; i < 4; i += 1) budget.register(makeDataTex(2048, 2048, () => [9, 9, 9, 255]), { key: 'P' + i, role: 'albedo', pinned: true });
  const sum = budget.enforceBudget(1);
  check('all pinned → overBudget true · nothing evicted', sum.overBudget === true && sum.evictions === 0 && sum.downscales === 0 && budget.getEntries().length === 4);
  check('pinned skipped by downscale/down', budget.downscale('P0', 512) === true && budget.getEntries().find((e) => e.id === 'P0').width === 512);
  budget.disposeAll();
}

/* ════════════════════ 3. ② AdaptiveResolutionScalerV49 ════════════════════ */
{
  const vals = []; for (let i = 1; i <= 30; i += 1) vals.push(i);
  const p95 = computeFrameP95(vals, 30);
  check('computeFrameP95(1..30) = 28.55', near(p95, 28.55, 1e-9));
  check('percentileOfSorted median', near(percentileOfSorted([1, 2, 3, 4], 4, 0.5), 2.5, 1e-12) && percentileOfSorted([5], 1, 0.95) === 5 && percentileOfSorted([], 0, 0.95) === 0);
}
throwsType(() => normalizeScalerOptions({ bogus: 1 }), TypeError, 'scaler opts: unknown key → TypeError');
throwsType(() => normalizeScalerOptions({ windowSize: 4 }), RangeError, 'scaler opts: windowSize 4 → RangeError');
throwsType(() => normalizeScalerOptions({ upThresholdMs: 16.6 }), RangeError, 'scaler opts: up >= down → RangeError');
throwsType(() => normalizeScalerOptions({ severeMs: 10 }), RangeError, 'scaler opts: severe < down → RangeError');
throwsType(() => normalizeScalerOptions({ steps: [1.0, 1.5] }), RangeError, 'scaler opts: steps not descending → RangeError');
throwsType(() => normalizeScalerOptions({ steps: [1.5] }), TypeError, 'scaler opts: steps length 1 → TypeError');
throwsType(() => normalizeScalerOptions({ onChange: 'x' }), TypeError, 'scaler opts: onChange non-fn → TypeError');
{
  const ns = normalizeScalerOptions({ startLevel: 3, steps: [1.2, 1.0] });
  throwsType(() => normalizeScalerOptions({ startLevel: 9 }), RangeError, 'scaler opts: startLevel 9 → RangeError');
  check('scaler opts: startLevel clamped to steps length', ns.startLevel === 1 && ns.steps.length === 2);
  const nd = normalizeScalerOptions();
  check('scaler defaults 30/16.6/13.2/30/2/3/30', nd.windowSize === 30 && nd.downThresholdMs === 16.6 && nd.upThresholdMs === 13.2 && nd.severeMs === 30
    && nd.downStreakWindows === 2 && nd.upStreakWindows === 3 && nd.minHoldFrames === 30);
}
{
  // 20ms 지속 → 30프레임 경계마다 streak → 프레임 60 에 1.5→1.25, 프레임 120 에 1.25→1.0
  const changes = [];
  const s = createAdaptiveResolutionScaler({ onChange: (r, prev, st) => changes.push([prev, r, st.frame]) });
  check('initial 1.5', s.getPixelRatio() === 1.5 && s.getLevel() === 0 && s.getTargetFps() === 60 && near(s.getFrameIntervalMs(), 16.6667, 1e-3));
  let snap = null;
  for (let i = 0; i < 30; i += 1) snap = s.record(20);
  check('30 frames @20ms: p95 20 · no change yet · downStreak 1', snap.p95Ms === 20 && snap.level === 0 && snap.changes === 0 && snap.downStreak === 1 && snap.samples === 30);
  for (let i = 0; i < 29; i += 1) snap = s.record(20);
  check('59 frames @20ms: still 1.5', snap.level === 0 && snap.changes === 0);
  snap = s.record(20);
  check('60th frame @20ms: 1.5 → 1.25', snap.level === 1 && snap.pixelRatio === 1.25 && snap.changes === 1 && snap.lastDirection === 'down'
    && changes.length === 1 && changes[0][0] === 1.5 && changes[0][1] === 1.25 && changes[0][2] === 60);
  for (let i = 0; i < 30; i += 1) snap = s.record(20); // 61..90 (90: 쿨다운 해제, streak 1)
  for (let i = 0; i < 30; i += 1) snap = s.record(20); // 91..120 → streak 2 → 1.0
  check('120th frame @20ms: 1.25 → 1.0', snap.level === 2 && snap.pixelRatio === 1.0 && snap.changes === 2);
  // 회복: 10ms 90프레임 → 창 3회 → 1.25 복구
  for (let i = 0; i < 59; i += 1) s.record(10);
  snap = s.record(10); // boundary 180? let's just check it has not yet recovered before 90 frames
  check('after 60 frames @10ms still 1.0 (upStreak 2)', snap.level === 2 && snap.upStreak === 2);
  for (let i = 0; i < 29; i += 1) snap = s.record(10);
  snap = s.record(10);
  check('90 frames @10ms: recovered 1.0 → 1.25 · direction up', snap.level === 1 && snap.pixelRatio === 1.25 && snap.lastDirection === 'up' && snap.changes === 3);
  // apply(renderer)
  let applied = 0;
  const ratio = s.apply({ setPixelRatio(v) { applied = v; } });
  check('apply(renderer) sets pixelRatio', ratio === 1.25 && applied === 1.25);
  // reset
  const r0 = s.reset();
  check('reset restores startLevel · clears ring & counters', r0.level === 0 && r0.pixelRatio === 1.5 && r0.samples === 0 && r0.changes === 0
    && r0.targetFps === 60 && s.getRatioHistory().length === 0 && s.getFpsHistory().length === 0);
  // NaN/음수 무시
  const before = s.getState().samples;
  s.record(NaN); s.record(-3);
  check('invalid frameMs ignored', s.getState().samples === before);
  const rep = s.dispose();
  check('scaler dispose idempotent', rep.disposed === true && s.dispose() === rep && s.isDisposed() === true);
  throwsType(() => s.record(16), Error, 'record after dispose → Error');
}
{
  // 히스테리시스 대역(13.2~16.6ms)에서는 절대 변하지 않는다
  const s = createAdaptiveResolutionScaler();
  let snap = null;
  for (let i = 0; i < 300; i += 1) snap = s.record(15);
  check('300 frames @15ms (hysteresis band): no change ever', snap.changes === 0 && snap.level === 0 && snap.pixelRatio === 1.5 && snap.downStreak === 0 && snap.upStreak === 0);
}
{
  // 급격한 스파이크(40ms): 30프레임 즉시 하향 → 60 → 90 바닥 0.85 → 150 30fps → 10ms 회복 시 60fps + 1.0
  const fpsEvents = [];
  const s = createAdaptiveResolutionScaler({ onFpsChange: (fps, prev, st) => fpsEvents.push([prev, fps, st.frame]) });
  let snap = null;
  for (let i = 0; i < 30; i += 1) snap = s.record(40);
  check('frame 30 @40ms: immediate step 1.5 → 1.25', snap.level === 1 && snap.changes === 1 && snap.lastDirection === 'down');
  for (let i = 0; i < 30; i += 1) snap = s.record(40);
  check('frame 60 @40ms: 1.25 → 1.0', snap.level === 2 && snap.changes === 2);
  for (let i = 0; i < 30; i += 1) snap = s.record(40);
  check('frame 90 @40ms: 1.0 → 0.85 (floor)', snap.level === 3 && snap.pixelRatio === 0.85 && snap.changes === 3);
  for (let i = 0; i < 60; i += 1) snap = s.record(40); // 91..150 → 150: fps mode 30
  check('frame 150 @40ms at floor: 30fps pacing mode', snap.targetFps === 30 && snap.fpsChanges === 1 && snap.lastDirection === 'fps-down'
    && near(snap.frameIntervalMs, 33.333, 1e-3) && near(s.getFrameIntervalMs(), 33.333333, 1e-3) && fpsEvents.length === 1 && fpsEvents[0][1] === 30);
  for (let i = 0; i < 90; i += 1) snap = s.record(10); // 151..240 → 회복
  check('90 frames @10ms: 0.85 → 1.0 and 60fps restored', snap.level === 2 && snap.pixelRatio === 1.0 && snap.targetFps === 60 && snap.fpsChanges === 2
    && fpsEvents.length === 2 && fpsEvents[1][1] === 60);
}
{
  // 바닥 고정: 계속 20ms → 0.85 아래로 내려가지 않는다
  const s = createAdaptiveResolutionScaler({ startLevel: 0 });
  let snap = null;
  for (let i = 0; i < 600; i += 1) snap = s.record(20);
  check('overload never goes below 0.85 · changes 3', snap.level === 3 && snap.pixelRatio === 0.85 && snap.changes === 3);
  // startLevel 2 → 1.0 시작 · 10ms 회복 → 1.25
  const s2 = createAdaptiveResolutionScaler({ startLevel: 2 });
  check('startLevel 2 → 1.0', s2.getPixelRatio() === 1.0 && s2.getLevel() === 2);
  for (let i = 0; i < 90; i += 1) snap = s2.record(10);
  check('startLevel 2 + 10ms × 90 → 1.25', snap.level === 1 && snap.pixelRatio === 1.25);
}

/* ════════════════════ 4. ③ MobileLODControllerV49 ════════════════════ */
check('lodLevelForDistance boundaries (h=0): <14 high · <26 mid · ≥26 low', lodLevelForDistance(0, 14, 26, -1, 0) === 0
  && lodLevelForDistance(13.999, 14, 26, -1, 0) === 0 && lodLevelForDistance(14, 14, 26, -1, 0) === 1
  && lodLevelForDistance(25.999, 14, 26, -1, 0) === 1 && lodLevelForDistance(26, 14, 26, -1, 0) === 2
  && lodLevelForDistance(100, 14, 26, -1, 0) === 2 && lodLevelForDistance(NaN, 14, 26, -1, 0) === 2);
check('lodLevelForDistance hysteresis prev high(0): stays high < 15.2 · mid < 27.2', lodLevelForDistance(15.1, 14, 26, 0, 1.2) === 0
  && lodLevelForDistance(15.3, 14, 26, 0, 1.2) === 1 && lodLevelForDistance(27.1, 14, 26, 0, 1.2) === 1 && lodLevelForDistance(27.3, 14, 26, 0, 1.2) === 2);
check('lodLevelForDistance hysteresis prev mid(1): high < 12.8 · stays mid < 27.2', lodLevelForDistance(13.0, 14, 26, 1, 1.2) === 1
  && lodLevelForDistance(12.7, 14, 26, 1, 1.2) === 0 && lodLevelForDistance(27.1, 14, 26, 1, 1.2) === 1 && lodLevelForDistance(27.3, 14, 26, 1, 1.2) === 2);
check('lodLevelForDistance hysteresis prev low(2): mid < 24.8 · high < 12.8', lodLevelForDistance(24.9, 14, 26, 2, 1.2) === 2
  && lodLevelForDistance(24.7, 14, 26, 2, 1.2) === 1 && lodLevelForDistance(12.81, 14, 26, 2, 1.2) === 1 && lodLevelForDistance(12.7, 14, 26, 2, 1.2) === 0);
check('lod profile values', lodProfileFor('high').animHz === 60 && lodProfileFor('high').shadow === true && lodProfileFor('high').detail === true && lodProfileFor('high').particleScale === 1.0
  && lodProfileFor('mid').animHz === 30 && lodProfileFor('mid').shadow === false && lodProfileFor('mid').detail === false && near(lodProfileFor('mid').particleScale, 0.6)
  && lodProfileFor('low').animHz === 15 && lodProfileFor('low').shadow === false && lodProfileFor('low').detail === false && near(lodProfileFor('low').particleScale, 0.3)
  && lodProfileFor('hidden').animHz === 0 && lodProfileFor('hidden').particleScale === 0);
check('lodProfileFor numeric / invalid', lodProfileFor(0) === LOD_PROFILES.high && lodProfileFor(1) === LOD_PROFILES.mid && lodProfileFor(2) === LOD_PROFILES.low
  && lodProfileFor(3) === LOD_PROFILES.hidden && lodProfileFor('bogus') === LOD_PROFILES.hidden && lodProfileFor(99) === LOD_PROFILES.hidden);

throwsType(() => normalizeLodOptions({ bogus: 1 }), TypeError, 'lod opts: unknown key → TypeError');
throwsType(() => normalizeLodOptions({ highDist: 20, midDist: 20 }), RangeError, 'lod opts: midDist <= highDist → RangeError');
throwsType(() => normalizeLodOptions({ highDist: 1 }), RangeError, 'lod opts: highDist 1 → RangeError');
throwsType(() => normalizeLodOptions({ maxDrawCalls: 3.5 }), TypeError, 'lod opts: maxDrawCalls 3.5 → TypeError');
throwsType(() => normalizeLodOptions({ maxTriangles: 100 }), RangeError, 'lod opts: maxTriangles 100 → RangeError');
check('lod hysteresis clamped to half gap', normalizeLodOptions({ highDist: 10, midDist: 12, hysteresis: 5 }).hysteresis === 1);

{
  // 기본 3단계 LOD 적용 — 실 THREE.Group
  const ctrl = createMobileLODController();
  const gA = makeGroup(); const gB = makeGroup(); const gC = makeGroup();
  const lodLog = [];
  const idA = ctrl.addTarget({ id: 'A', position: [0, 0, 6], object: gA.group, detailNodes: [gA.detail], drawCalls: 2, triangles: 3000, onLod: (name) => lodLog.push('A:' + name) });
  const idB = ctrl.addTarget({ id: 'B', position: [0, 0, 20], object: gB.group, detailNodes: [gB.detail], drawCalls: 1, triangles: 1500, onLod: (name) => lodLog.push('B:' + name) });
  const idC = ctrl.addTarget({ id: 'C', position: [0, 0, 40], object: gC.group, detailNodes: [gC.detail], drawCalls: 1, triangles: 600, onLod: (name) => lodLog.push('C:' + name) });
  check('addTarget returns ids', idA === 'A' && idB === 'B' && idC === 'C' && ctrl.getCount() === 3);
  const sum = ctrl.update({ x: 0, y: 0, z: 0 }, 16.67);
  const stA = ctrl.getTargetState('A'); const stB = ctrl.getTargetState('B'); const stC = ctrl.getTargetState('C');
  check('distances 6/20/40 → high/mid/low', stA.state === 'high' && stB.state === 'mid' && stC.state === 'low' && stA.level === 0 && stB.level === 1 && stC.level === 2);
  check('profiles applied: castShadow high only', gA.main.castShadow === true && gB.main.castShadow === false && gC.main.castShadow === false);
  check('profiles applied: detail nodes high only', gA.detail.visible === true && gB.detail.visible === false && gC.detail.visible === false);
  check('all visible · counts 1/1/1/0 · drawCalls 4 · triangles 5100', gA.group.visible && gB.group.visible && gC.group.visible
    && sum.counts.high === 1 && sum.counts.mid === 1 && sum.counts.low === 1 && sum.counts.hidden === 0 && sum.drawCalls === 4 && sum.triangles === 5100 && sum.overBudget === false);
  check('onLod fired for first assignment', lodLog.join(',') === 'A:high,B:mid,C:low' && stA.animHz === 60 && stB.animHz === 30 && stC.animHz === 15
    && near(stB.particleScale, 0.6) && stC.shadow === false);
  // 카메라를 z=-10 으로 → A 거리 16(mid), B 30(low), C 50(low)
  lodLog.length = 0;
  const sum2 = ctrl.update({ x: 0, y: 0, z: -10 }, 16.67);
  check('camera move → A mid · B low · C low · onLod only changed', ctrl.getTargetState('A').state === 'mid' && ctrl.getTargetState('B').state === 'low'
    && ctrl.getTargetState('C').state === 'low' && lodLog.join(',') === 'A:mid,B:low' && gA.main.castShadow === false && gA.detail.visible === false);
  check('counts after move 0/1/2', sum2.counts.high === 0 && sum2.counts.mid === 1 && sum2.counts.low === 2 && sum2.levelChanges === 5);
  // A 가시성 유지
  check('A group still visible', gA.group.visible === true);
  // removeTarget → 원복
  check('removeTarget A restores shadow/detail/visible', ctrl.removeTarget('A') === true && gA.main.castShadow === true && gA.detail.visible === true && gA.group.visible === true && ctrl.getCount() === 2);
  check('removeTarget unknown false', ctrl.removeTarget('nope') === false);
  ctrl.clear();
  check('clear empties', ctrl.getCount() === 0);
  const rep = ctrl.dispose();
  check('lod dispose idempotent', rep.disposed === true && ctrl.dispose() === rep && ctrl.isDisposed() === true && ctrl.update({ x: 0, y: 0, z: 0 }, 16) === null);
  throwsType(() => ctrl.addTarget({ position: [0, 0, 1] }), Error, 'addTarget after dispose → Error');
}
{
  // 히스테리시스 실동작 + 신규 타깃 경계
  const ctrl = createMobileLODController();
  ctrl.addTarget({ id: 'H', position: [0, 0, 13.9] });
  ctrl.addTarget({ id: 'N', position: [0, 0, 14.5] });
  ctrl.addTarget({ id: 'M', position: [0, 0, 13.5] });
  ctrl.update({ x: 0, y: 0, z: 0 }, 16);
  check('new target 14.5 → mid · 13.5 → high', ctrl.getTargetState('N').state === 'mid' && ctrl.getTargetState('M').state === 'high' && ctrl.getTargetState('H').state === 'high');
  ctrl.update({ x: 0, y: 0, z: -1.1 }, 16); // H 거리 15.0 (< 14+1.2) → high 유지 · N 15.6 → mid 유지 · M 14.6 (< 15.2) → high 유지
  check('prev high at 15.0 → stays high · N 15.6 · M 14.6 stay', ctrl.getTargetState('H').state === 'high' && ctrl.getTargetState('N').state === 'mid' && ctrl.getTargetState('M').state === 'high');
  ctrl.update({ x: 0, y: 0, z: -1.5 }, 16); // H 15.4 → mid
  check('prev high at 15.4 → mid', ctrl.getTargetState('H').state === 'mid');
  ctrl.update({ x: 0, y: 0, z: -0.7 }, 16); // H 14.6, prev mid → stays mid (needs < 12.8)
  check('prev mid at 14.6 → stays mid (no flap)', ctrl.getTargetState('H').state === 'mid');
  ctrl.update({ x: 0, y: 0, z: 1.3 }, 16); // H 12.6 < 12.8 → high
  check('prev mid at 12.6 → high', ctrl.getTargetState('H').state === 'high');
  ctrl.dispose();
}
{
  // 애니메이션 스로틀 60 / 30 / 15Hz + mixer 누적 시간
  const ctrl = createMobileLODController();
  const mixers = { A: { total: 0, update(dt) { this.total += dt; } }, B: { total: 0, update(dt) { this.total += dt; } }, C: { total: 0, update(dt) { this.total += dt; } } };
  const animCounts = { A: 0, B: 0, C: 0 };
  ctrl.addTarget({ id: 'A', position: [0, 0, 6], mixer: mixers.A, onAnimation: () => { animCounts.A += 1; } });
  ctrl.addTarget({ id: 'B', position: [0, 0, 20], mixer: mixers.B, onAnimation: () => { animCounts.B += 1; } });
  ctrl.addTarget({ id: 'C', position: [0, 0, 40], mixer: mixers.C, onAnimation: () => { animCounts.C += 1; } });
  let totalSteps = 0;
  for (let i = 0; i < 60; i += 1) { const s = ctrl.update({ x: 0, y: 0, z: 0 }, 16.67); totalSteps += s.animSteps; }
  check('1초(60프레임) 스로틀: high 60 · mid 30 · low 15', ctrl.getTargetState('A').animStepped === 60 && ctrl.getTargetState('B').animStepped === 30
    && ctrl.getTargetState('C').animStepped === 15 && animCounts.A === 60 && animCounts.B === 30 && animCounts.C === 15 && totalSteps === 105);
  check('mixer 적분 시간 ≈ 1.0s (60/30/15Hz 모두)', near(mixers.A.total, 1.0002, 0.02) && near(mixers.B.total, 1.0002, 0.03) && near(mixers.C.total, 1.0002, 0.05));
  ctrl.dispose();
}
{
  // 드로우콜/트라이앵글 예산 가드 — 60타깃(각 1드로우콜 · 1200트라이앵글) → 35드로우콜 제한
  const ctrl = createMobileLODController();
  const objs = [];
  for (let i = 0; i < 60; i += 1) {
    const angle = (i / 60) * Math.PI * 2;
    const r = 3 + (i % 5) * 0.6;
    const g = makeGroup(); objs.push(g);
    ctrl.addTarget({ id: 'T' + String(i).padStart(2, '0'), position: [Math.cos(angle) * r, 0, 5 + Math.sin(angle) * r], priority: i < 10 ? 10 : 0,
      drawCalls: 1, triangles: 1200, object: g.group, detailNodes: [g.detail] });
  }
  const sum = ctrl.update({ x: 0, y: 0, z: 0 }, 16.67);
  check('60 targets: 60 calls/72k tris → culls to ≤35 calls & ≤65k tris', sum.drawCalls === 35 && sum.triangles <= 65000 && sum.counts.high === 35
    && sum.counts.hidden === 25 && sum.culled === 25 && sum.overBudget === false && sum.targetCount === 60);
  let highPrioHidden = 0; let hiddenObjsInvisible = 0;
  for (let i = 0; i < 60; i += 1) {
    const st = ctrl.getTargetState('T' + String(i).padStart(2, '0'));
    if (st.hidden && i < 10) highPrioHidden += 1;
    if (st.hidden && objs[i].group.visible === false) hiddenObjsInvisible += 1;
  }
  check('priority 10 targets never culled', highPrioHidden === 0);
  check('culled targets object.visible=false', hiddenObjsInvisible === 25);
  const sumB = ctrl.update({ x: 0, y: 0, z: 0 }, 16.67);
  check('repeat update stable (same 35 visible · 25 hidden)', sumB.counts.high === 35 && sumB.counts.hidden === 25 && sumB.drawCalls === 35);
  // 예산 확대 → 전원 복원
  ctrl.setBudget(80, 100000);
  const sumC = ctrl.update({ x: 0, y: 0, z: 0 }, 16.67);
  check('budget 80/100k → all 60 restored visible', sumC.counts.hidden === 0 && sumC.counts.high === 60 && sumC.drawCalls === 60 && sumC.triangles === 72000 && sumC.overBudget === false);
  let restoredVisible = 0; for (let i = 0; i < 60; i += 1) if (objs[i].group.visible === true) restoredVisible += 1;
  check('restored groups visible', restoredVisible === 60);
  // 다시 35/65k → 컬링 + 숨겨진 타깃은 애니메이션 정지
  ctrl.setBudget(35, 65000);
  const animBefore = {};
  for (let i = 0; i < 60; i += 1) animBefore['T' + String(i).padStart(2, '0')] = ctrl.getTargetState('T' + String(i).padStart(2, '0')).animStepped;
  ctrl.update({ x: 0, y: 0, z: 0 }, 16.67);
  for (let i = 0; i < 20; i += 1) ctrl.update({ x: 0, y: 0, z: 0 }, 16.67);
  let hiddenAnimAdvanced = 0; let visibleAnimAdvanced = 0;
  for (let i = 0; i < 60; i += 1) {
    const id = 'T' + String(i).padStart(2, '0');
    const st = ctrl.getTargetState(id);
    const delta = st.animStepped - animBefore[id];
    if (st.hidden && delta > 0) hiddenAnimAdvanced += 1;
    if (!st.hidden && delta > 0) visibleAnimAdvanced += 1;
  }
  check('hidden targets do not animate · visible ones do', hiddenAnimAdvanced === 0 && visibleAnimAdvanced > 0);
  const lastSum = ctrl.update({ x: 0, y: 0, z: 0 }, 0);
  const stats = ctrl.getStats();
  check('stats expose budget & last summary', stats.budget.maxDrawCalls === 35 && stats.budget.maxTriangles === 65000 && stats.last === lastSum
    && stats.cullEvents > 0 && stats.levelChanges >= 60);
  ctrl.dispose();
}
{
  // 트라이앵글 예산만 초과(드로우콜 여유) → 먼 것부터 컬링
  const ctrl = createMobileLODController({ maxDrawCalls: 300, maxTriangles: 5000, highDist: 14, midDist: 26 });
  for (let i = 0; i < 10; i += 1) ctrl.addTarget({ id: 'X' + i, position: [0, 0, 5 + i], drawCalls: 1, triangles: 1000 });
  const sum = ctrl.update({ x: 0, y: 0, z: 0 }, 16.67);
  check('tri budget 5000: 10×1000 → 5 hidden (farthest) · 5000 tris', sum.triangles === 5000 && sum.counts.hidden === 5 && sum.culled === 5 && sum.overBudget === false);
  const hiddenIds = []; for (let i = 0; i < 10; i += 1) if (ctrl.getTargetState('X' + i).hidden) hiddenIds.push('X' + i);
  check('farthest targets X5..X9 hidden', hiddenIds.join(',') === 'X5,X6,X7,X8,X9');
  ctrl.dispose();
}
{
  // addTarget fail-closed
  const ctrl = createMobileLODController();
  throwsType(() => ctrl.addTarget({}), TypeError, 'addTarget missing position → TypeError');
  throwsType(() => ctrl.addTarget({ position: [0, 0, 1], bogus: 1 }), TypeError, 'addTarget unknown key → TypeError');
  throwsType(() => ctrl.addTarget({ position: [0, 0, 1], object: {} }), TypeError, 'addTarget object not Object3D → TypeError');
  throwsType(() => ctrl.addTarget({ position: [0, 0, 1], detailNodes: 'x' }), TypeError, 'addTarget detailNodes non-array → TypeError');
  throwsType(() => ctrl.addTarget({ position: [0, 0, 1], mixer: {} }), TypeError, 'addTarget mixer without update → TypeError');
  throwsType(() => ctrl.addTarget({ position: [0, 0, 1], drawCalls: 200 }), RangeError, 'addTarget drawCalls 200 → RangeError');
  ctrl.addTarget({ id: 'dup', position: [0, 0, 1] });
  throwsType(() => ctrl.addTarget({ id: 'dup', position: [0, 0, 1] }), Error, 'addTarget duplicate id → Error');
  throwsType(() => ctrl.update(null, 16), TypeError, 'update null camera → TypeError');
  ctrl.dispose();
}

/* ════════════════════ 5. ④ MobileSafeRenderPassV49 ════════════════════ */
check('shaders safe (no MRT / HalfFloat extensions)', [GLOW_VERTEX_SHADER, GLOW_FRAGMENT_SHADER, CONTACT_VERTEX_SHADER, CONTACT_FRAGMENT_SHADER]
  .every((s) => isMobileSafeShaderSource(s)));
check('unsafe shader detection', isMobileSafeShaderSource('void main(){ gl_FragData[0] = vec4(1.0); }') === false
  && isMobileSafeShaderSource('#extension GL_EXT_draw_buffers : require') === false
  && isMobileSafeShaderSource('#extension GL_EXT_color_buffer_half_float : enable') === false
  && isMobileSafeShaderSource('float x = 1.0;') === true && isMobileSafeShaderSource(null) === false);
check('fragment shaders include r147 tonemapping/encodings', GLOW_FRAGMENT_SHADER.includes('#include <tonemapping_fragment>')
  && GLOW_FRAGMENT_SHADER.includes('#include <encodings_fragment>') && CONTACT_FRAGMENT_SHADER.includes('#include <encodings_fragment>'));

{
  // GlowBatch
  const parent = new THREE.Group();
  const glow = createGlowBatch(THREE, { capacity: 8, parent });
  check('glow: mesh & geometry & material', glow.mesh.isMesh === true && glow.geometry.isInstancedBufferGeometry === true && glow.material.isShaderMaterial === true
    && glow.material.blending === THREE.AdditiveBlending && glow.material.depthWrite === false && glow.material.transparent === true
    && glow.mesh.frustumCulled === false && glow.mesh.renderOrder === 10 && parent.children.indexOf(glow.mesh) >= 0);
  check('glow: instanced attrs aCenter/aParams/aColor', ['aCenter', 'aParams', 'aColor'].every((k) => glow.geometry.attributes[k] && glow.geometry.attributes[k].isInstancedBufferAttribute));
  check('glow: initial stats count 0 drawCalls 0', glow.getCount() === 0 && glow.stats().drawCalls === 0 && glow.geometry.instanceCount === 0);
  const i0 = glow.add({ position: [1, 2, 3], color: '#ff0000', size: 2, intensity: 0.5 });
  check('glow add → index 0', i0 === 0 && glow.getCount() === 1 && glow.geometry.instanceCount === 1);
  const cAttr = glow.geometry.attributes.aCenter.array;
  const pAttr = glow.geometry.attributes.aParams.array;
  const colAttr = glow.geometry.attributes.aColor.array;
  check('glow aCenter/aParams written', cAttr[0] === 1 && cAttr[1] === 2 && cAttr[2] === 3 && pAttr[0] === 2 && pAttr[1] === 0.5);
  check('glow color linear red ≈ [1,0,0]', near(colAttr[0], 1, 1e-4) && colAttr[1] === 0 && colAttr[2] === 0);
  check('glow stats: 1 drawcall · 2 tris · safe flags', glow.stats().drawCalls === 1 && glow.stats().triangles === 2 && glow.stats().halfFloat === false
    && glow.stats().mrt === false && glow.stats().renderTargets === 0 && glow.stats().singlePass === true && glow.stats().additive === true);
  const i1 = glow.add({ position: { x: 4, y: 5, z: 6 } });
  check('glow add default gold · index 1', i1 === 1 && colAttr[3] > 0.5 && colAttr[5] > 0.15 && glow.getCount() === 2);
  check('glow invalid position → -1 · count unchanged', glow.add({ position: 'bad' }) === -1 && glow.getCount() === 2);
  check('glow setGlow updates', glow.setGlow(0, { position: [7, 8, 9], color: 0x0000ff, size: 3, intensity: 2 }) === true && cAttr[0] === 7 && pAttr[0] === 3
    && near(colAttr[2], 1, 1e-4) && colAttr[0] === 0 && glow.setGlow(5, { position: [0, 0, 0] }) === false);
  while (glow.getCount() < 8) glow.add({ position: [0, 1, 0] });
  check('glow full → add -1', glow.getCount() === 8 && glow.add({ position: [0, 1, 0] }) === -1);
  // removeGlow swap
  glow.removeGlow(0);
  check('glow removeGlow(0) swaps last into 0 · count 7', glow.getCount() === 7 && cAttr[0] === 0 && cAttr[1] === 1 && glow.geometry.instanceCount === 7
    && glow.removeGlow(99) === false);
  check('glow clear', glow.clear() === 7 && glow.getCount() === 0 && glow.geometry.instanceCount === 0);
  const rep = glow.dispose();
  check('glow dispose idempotent · removed from parent', rep.disposed === true && glow.dispose() === rep && glow.isDisposed() === true && parent.children.indexOf(glow.mesh) < 0 && glow.add({ position: [0, 0, 0] }) === -1);
  throwsType(() => createGlowBatch(THREE, { capacity: 2 }), RangeError, 'glow capacity 2 → RangeError');
  throwsType(() => createGlowBatch(THREE, { bogus: 1 }), TypeError, 'glow unknown key → TypeError');
  throwsType(() => createGlowBatch(THREE, { parent: {} }), TypeError, 'glow invalid parent → TypeError');
}
{
  // ContactShadowBatch
  const parent = new THREE.Group();
  const contact = createContactShadowBatch(THREE, { capacity: 4, parent });
  check('contact: material lowest-cost shadow settings', contact.material.isShaderMaterial === true && contact.material.blending === THREE.NormalBlending
    && contact.material.depthWrite === false && contact.material.transparent === true && contact.material.polygonOffset === true && contact.mesh.frustumCulled === false);
  const i0 = contact.addShadow({ x: 1, y: 0, z: 2, radius: 1.5, opacity: 0.4, yaw: 0.3 });
  const cAttr = contact.geometry.attributes.aCenter.array;
  const pAttr = contact.geometry.attributes.aParams.array;
  check('contact addShadow → index 0 · center y lifted · radius/opacity/yaw', i0 === 0 && contact.getCount() === 1 && cAttr[0] === 1 && near(cAttr[1], 0.02, 1e-5) && cAttr[2] === 2
    && near(pAttr[0], 1.5, 1e-5) && near(pAttr[1], 0.4, 1e-5) && near(pAttr[2], 0.3, 1e-5));
  check('contact add via position array · default radius/opacity', contact.add({ position: [3, 0.5, 4] }) === 1 && near(pAttr[4], 1.2, 1e-5) && near(pAttr[5], 0.5, 1e-5) && near(cAttr[4], 0.52, 1e-5));
  check('contact stats 1 drawcall', contact.stats().drawCalls === 1 && contact.stats().count === 2 && contact.stats().halfFloat === false && contact.stats().mrt === false);
  check('contact invalid → -1', contact.addShadow({}) === -1 && contact.setShadow(0, { x: 1, y: 0, z: 2, radius: 2 }) === true && pAttr[0] === 2 && contact.setShadow(9, { x: 0, y: 0, z: 0 }) === false);
  contact.removeShadow(0);
  check('contact removeShadow swap · count 1', contact.getCount() === 1 && cAttr[0] === 3);
  check('contact clear/dispose', contact.clear() === 1 && contact.getCount() === 0 && contact.dispose().disposed === true && contact.dispose() === contact.dispose() && parent.children.length === 0);
}
{
  // InstanceBatch — InstancedMesh 1드로우콜
  const parent = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  let geoDisposed = 0;
  geo.addEventListener('dispose', () => { geoDisposed += 1; });
  const mat = new THREE.MeshBasicMaterial({ color: 0x88aa66 });
  let matDisposed = 0;
  const origMatDispose = mat.dispose.bind(mat);
  mat.dispose = () => { matDisposed += 1; origMatDispose(); };
  const batch = createInstanceBatch(THREE, geo, mat, { capacity: 4, parent, castShadow: true, receiveShadow: false });
  check('batch mesh InstancedMesh capacity 4 count 0', batch.mesh.isInstancedMesh === true && batch.mesh.count === 0 && batch.mesh.castShadow === true && batch.mesh.receiveShadow === false
    && parent.children.indexOf(batch.mesh) >= 0 && batch.getCount() === 0);
  const b0 = batch.add({ position: [1, 2, 3], rotationY: Math.PI / 2, scale: 2 });
  const b1 = batch.add({ position: { x: -1, y: 0, z: 0 }, scale: [1, 2, 3] });
  const b2 = batch.add({ matrix: new THREE.Matrix4().makeTranslation(5, 6, 7) });
  check('batch add 3 → indices 0,1,2 · count 3', b0 === 0 && b1 === 1 && b2 === 2 && batch.getCount() === 3 && batch.mesh.count === 3);
  const m = new THREE.Matrix4();
  batch.mesh.getMatrixAt(0, m);
  check('batch matrix 0 translation/scale', near(m.elements[12], 1) && near(m.elements[13], 2) && near(m.elements[14], 3) && near(new THREE.Vector3().setFromMatrixScale(m).x, 2, 1e-5));
  batch.mesh.getMatrixAt(1, m);
  check('batch matrix 1 scale [1,2,3]', near(new THREE.Vector3().setFromMatrixScale(m).y, 2, 1e-5) && near(new THREE.Vector3().setFromMatrixScale(m).z, 3, 1e-5));
  batch.mesh.getMatrixAt(2, m);
  check('batch matrix 2 direct Matrix4', near(m.elements[12], 5) && near(m.elements[13], 6) && near(m.elements[14], 7));
  const st = batch.stats();
  check('batch stats: 1 drawcall · 12 tris/inst · 36 total', st.drawCalls === 1 && st.trianglesPerInstance === 12 && st.totalTriangles === 36 && st.count === 3
    && st.halfFloat === false && st.mrt === false && st.renderTargets === 0);
  batch.setAt(1, { position: [9, 9, 9] });
  batch.mesh.getMatrixAt(1, m);
  check('batch setAt', near(m.elements[12], 9) && near(m.elements[13], 9) && near(m.elements[14], 9) && batch.setAt(9, { position: [0, 0, 0] }) === false);
  check('batch add 4th fills capacity', batch.add({ position: [0, 0, 0] }) === 3 && batch.add({ position: [0, 0, 0] }) === -1);
  // removeAt(0) swap last into 0
  batch.removeAt(0);
  batch.mesh.getMatrixAt(0, m);
  check('batch removeAt swap · count 3', batch.getCount() === 3 && near(m.elements[12], 0) && near(m.elements[13], 0));
  check('batch setCount / finalize / clear', batch.setCount(2) === 2 && batch.mesh.count === 2 && batch.finalize() === 2 && batch.clear() === 2 && batch.getCount() === 0 && batch.mesh.count === 0);
  check('batch invalid add → -1', batch.add({ position: 'bad' }) === -1 && batch.add({}) === -1);
  const rep = batch.dispose();
  check('batch dispose (ownsResources false) → geometry/material kept', rep.disposed === true && geoDisposed === 0 && matDisposed === 0 && parent.children.length === 0 && batch.dispose() === rep);
  // ownsResources true
  const batch2 = createInstanceBatch(THREE, geo, mat, { capacity: 2, ownsResources: true });
  batch2.add({ position: [0, 0, 0] });
  batch2.dispose();
  check('batch ownsResources true disposes geometry & material', geoDisposed === 1 && matDisposed === 1 && batch2.add({ position: [0, 0, 0] }) === -1);
  throwsType(() => createInstanceBatch(THREE, null, mat), TypeError, 'batch null geometry → TypeError');
  throwsType(() => createInstanceBatch(THREE, geo, mat, { capacity: 0 }), RangeError, 'batch capacity 0 → RangeError');
  throwsType(() => createInstanceBatch(THREE, geo, mat, { bogus: 1 }), TypeError, 'batch unknown key → TypeError');
}
{
  // 파사드 — configureRenderer · capability report · 집계 · dispose
  const parent = new THREE.Group();
  const pass = createMobileSafeRenderPass(THREE, { parent, glowCapacity: 16, contactCapacity: 16, maxBatchInstances: 32 });
  check('pass defaults & config', pass.config.glowCapacity === 16 && pass.config.contactCapacity === 16 && pass.config.maxBatchInstances === 32);
  const fakeRenderer = { capabilities: { isWebGL2: true, maxTextureSize: 4096 }, outputEncoding: 0, shadowMap: { type: 0 } };
  const capBefore = pass.getCapabilityReport(fakeRenderer);
  check('capability report (non-mutating): webgl2 · no halfFloat/mrt', capBefore.webgl2 === true && capBefore.maxTextureSize === 4096 && capBefore.halfFloat === false && capBefore.mrt === false && fakeRenderer.outputEncoding === 0);
  const cfg = pass.configureRenderer(fakeRenderer);
  check('configureRenderer → sRGB · PCF · halfFloat false / mrt false', fakeRenderer.outputEncoding === THREE.sRGBEncoding && fakeRenderer.shadowMap.type === THREE.PCFShadowMap
    && cfg.webgl2 === true && cfg.outputEncoding === THREE.sRGBEncoding && cfg.shadowMapType === THREE.PCFShadowMap && cfg.halfFloat === false && cfg.mrt === false && cfg.renderTargets === 0);
  const g = pass.createGlowBatch();
  g.add({ position: [0, 2, 0] }); g.add({ position: [1, 2, 0] });
  const c = pass.createContactShadowBatch();
  c.addShadow({ x: 0, y: 0, z: 0, radius: 1 });
  const b = pass.createInstanceBatch(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  b.add({ position: [0, 0, 0] }); b.add({ position: [1, 0, 0] }); b.add({ position: [2, 0, 0] });
  const st = pass.stats();
  check('pass aggregated stats: 3 batches · counts 2/1/3 · drawCalls 3 · safe', st.glowBatches === 1 && st.contactBatches === 1 && st.instanceBatches === 1
    && st.glowCount === 2 && st.contactCount === 1 && st.instanceCount === 3 && st.drawCalls === 3
    && st.safe.halfFloat === false && st.safe.mrt === false && st.safe.renderTargets === 0 && st.safe.singlePass === true && st.configured === cfg);
  check('pass maxBatchInstances caps instance batch capacity', b.capacity === 32);
  const rep = pass.dispose();
  check('pass dispose disposes all batches · idempotent', rep.disposed === true && g.isDisposed() && c.isDisposed() && b.isDisposed() && pass.dispose() === rep && pass.isDisposed() === true && parent.children.length === 0);
  throwsType(() => pass.createGlowBatch(), Error, 'pass createGlowBatch after dispose → Error');
  throwsType(() => createMobileSafeRenderPass(THREE, { glowCapacity: 1 }), RangeError, 'pass glowCapacity 1 → RangeError');
  throwsType(() => createMobileSafeRenderPass(THREE, { bogus: 1 }), TypeError, 'pass unknown key → TypeError');
  throwsType(() => createMobileSafeRenderPass(null), TypeError, 'pass null THREE → TypeError');
  throwsType(() => pass.configureRenderer(null), TypeError, 'configureRenderer null → TypeError');
}
{
  // THREE 없이 호출하면 fail-closed
  throwsType(() => createMobileTextureBudget(null), TypeError, 'createMobileTextureBudget(null) → TypeError');
  throwsType(() => createGlowBatch({}), TypeError, 'createGlowBatch({}) → TypeError');
  throwsType(() => createContactShadowBatch({}), TypeError, 'createContactShadowBatch({}) → TypeError');
  throwsType(() => createMobileSafeRenderPass({}), TypeError, 'createMobileSafeRenderPass({}) → TypeError');
}

console.log('RESULT: ' + pass + ' PASS · ' + fail + ' FAIL');
if (fail > 0) process.exit(1);
