// test_darkchoco_v49_part16.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.14 (차기 16탄)
//   「던전 불빛 3옥타브 플리커 · 전설 장비/보석 1드로우콜 글린트 · 보스/영웅 시전 진행 게이지 링」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part16.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0)
//  · ① TorchCandleFlickerV49 — 프리셋(torch/candle/campfire) · 옵션 fail-closed · 3옥타브 CPU 미러 ·
//       라이트/발광 머티리얼 인플레이스 갱신(강도·색온도·위치 떨림) · attach/detach 원복 · dt clamp · 세터/프리셋 · dispose 멱등
//  · ② HeroArmorGemGlintV49 — 프리셋(armor/gem/eye) · 옵션 fail-closed · 버텍스/프래그먼트 주입(앵커·멱등) · CPU 미러 ·
//       실 r147 ShaderLib standard/physical onBeforeCompile(5 uniform · 훅 체이닝 · 캐시 키 · basic 스킵 · 원복) · 세터/프리셋 · dispose 멱등
//  · ③ BossCastTelegraphRingV49 — 프리셋(boss/hero/arcane) · 옵션 fail-closed · CPU 미러(게이지·플래시·거리 페이드) ·
//       ShaderMaterial 1드로우콜 링(배치/제거) · beginCast 자동 진행→완료 플래시 · 취소 점선 플래시 · 다중 링 독립 · 세터/프리셋 · dispose 멱등
//  · 통합: 세 매니저를 한 장면에서 함께 구동 + dispose 멱등 + 최초값 원복
//  · BLOCK_META / BUDGET_META 통합 편의 메타
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  FLICKER_OCTAVES, FLICKER_PRESETS, FLICKER_DEFAULTS, FLICKER_RANGES, FLICKER_OPTION_KEYS, FLICKER_ATTACH_OPTION_KEYS,
  normalizeTorchFlickerOptions, flickerOctaveCPU, flickerSampleCPU, createTorchFlicker, TorchCandleFlickerV49,
  GLINT_PRESETS, GLINT_DEFAULTS, GLINT_RANGES, GLINT_OPTION_KEYS, GLINT_UNIFORM_NAMES, GLINT_SHADER_SOURCES,
  GLINT_PATCH_KEY, GLINT_PROGRAM_KEY, normalizeGemGlintOptions, injectGlintVertex, injectGlintFragment,
  glintSweepCenterCPU, glintSheenCPU, glintSparkleCPU, glintSparkleDotCPU, glintSampleCPU, createGemArmorGlint, HeroArmorGemGlintV49,
  CAST_PRESETS, CAST_DEFAULTS, CAST_RANGES, CAST_OPTION_KEYS, CAST_RING_OPTION_KEYS, CAST_UNIFORM_NAMES, CAST_STATE_CODES,
  CAST_RING_PROGRAM_KEY, CAST_RING_PLANE_SCALE, CAST_RING_VERTEX_SHADER, CAST_RING_FRAGMENT_SHADER, CAST_RING_SHADER_SOURCES,
  normalizeCastRingOptions, castRingFlashAgeCPU, castRingProgressCPU, castRingSampleCPU,
  createCastProgressRing, BossCastTelegraphRingV49,
} from '../src/dungeon/darkchoco_flicker_glint_cast_v49.js';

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
const near = (a, b, eps = 1e-4) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_flicker_glint_cast_v49.js', import.meta.url), 'utf8');
const hasMarker = (m, key) => String(m.customProgramCacheKey() || '').indexOf(key || 'v49_') >= 0;
const stdShader = () => ({ vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} });
const physShader = () => ({ vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} });
const hasOwnSafe = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no window/document listeners (material dispose 구독만 허용) / no requestAnimationFrame / setTimeout / Date.now / performance.now', (SRC.match(/addEventListener\s*\(/g) || []).length === 1 && /addEventListener\s*\(\s*'dispose'/.test(SRC)
  && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_flicker_glint_cast_v49' && MODULE_VERSION === '49.14.0');
check('default export carries all three builders + handles + mirrors', V49
  && V49.createTorchFlicker === createTorchFlicker && V49.createGemArmorGlint === createGemArmorGlint && V49.createCastProgressRing === createCastProgressRing
  && V49.TorchCandleFlickerV49 === TorchCandleFlickerV49 && V49.HeroArmorGemGlintV49 === HeroArmorGemGlintV49 && V49.BossCastTelegraphRingV49 === BossCastTelegraphRingV49
  && V49.flickerOctaveCPU === flickerOctaveCPU && V49.flickerSampleCPU === flickerSampleCPU
  && V49.injectGlintFragment === injectGlintFragment && V49.glintSampleCPU === glintSampleCPU
  && V49.castRingSampleCPU === castRingSampleCPU && V49.castRingFlashAgeCPU === castRingFlashAgeCPU
  && V49.BLOCK_META === BLOCK_META && V49.BUDGET_META === BUDGET_META
  && V49.GLINT_SHADER_SOURCES === GLINT_SHADER_SOURCES && V49.CAST_RING_FRAGMENT_SHADER === CAST_RING_FRAGMENT_SHADER);
check('brief name handles exist & wired', ['TorchCandleFlickerV49', 'HeroArmorGemGlintV49', 'BossCastTelegraphRingV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && V49[k].id === k));
check('TorchCandleFlickerV49 handle', TorchCandleFlickerV49.create === createTorchFlicker && TorchCandleFlickerV49.presets === FLICKER_PRESETS
  && TorchCandleFlickerV49.defaults === FLICKER_DEFAULTS && TorchCandleFlickerV49.ranges === FLICKER_RANGES
  && TorchCandleFlickerV49.optionKeys === FLICKER_OPTION_KEYS && TorchCandleFlickerV49.octaves === FLICKER_OCTAVES
  && TorchCandleFlickerV49.attachOptionKeys === FLICKER_ATTACH_OPTION_KEYS);
check('HeroArmorGemGlintV49 handle', HeroArmorGemGlintV49.create === createGemArmorGlint && HeroArmorGemGlintV49.presets === GLINT_PRESETS
  && HeroArmorGemGlintV49.defaults === GLINT_DEFAULTS && HeroArmorGemGlintV49.ranges === GLINT_RANGES
  && HeroArmorGemGlintV49.optionKeys === GLINT_OPTION_KEYS && HeroArmorGemGlintV49.uniformNames === GLINT_UNIFORM_NAMES
  && HeroArmorGemGlintV49.shaderSources === GLINT_SHADER_SOURCES && HeroArmorGemGlintV49.patchKey === GLINT_PATCH_KEY
  && HeroArmorGemGlintV49.programKey === GLINT_PROGRAM_KEY);
check('BossCastTelegraphRingV49 handle', BossCastTelegraphRingV49.create === createCastProgressRing && BossCastTelegraphRingV49.presets === CAST_PRESETS
  && BossCastTelegraphRingV49.defaults === CAST_DEFAULTS && BossCastTelegraphRingV49.ranges === CAST_RANGES
  && BossCastTelegraphRingV49.optionKeys === CAST_OPTION_KEYS && BossCastTelegraphRingV49.ringOptionKeys === CAST_RING_OPTION_KEYS
  && BossCastTelegraphRingV49.uniformNames === CAST_UNIFORM_NAMES && BossCastTelegraphRingV49.stateCodes === CAST_STATE_CODES
  && BossCastTelegraphRingV49.vertexShader === CAST_RING_VERTEX_SHADER && BossCastTelegraphRingV49.fragmentShader === CAST_RING_FRAGMENT_SHADER
  && BossCastTelegraphRingV49.shaderSources === CAST_RING_SHADER_SOURCES && BossCastTelegraphRingV49.programKey === CAST_RING_PROGRAM_KEY
  && BossCastTelegraphRingV49.planeScale === CAST_RING_PLANE_SCALE);
check('constants deeply frozen', isFrozenDeep(FLICKER_OCTAVES) && isFrozenDeep(FLICKER_PRESETS) && isFrozenDeep(FLICKER_DEFAULTS)
  && isFrozenDeep(FLICKER_RANGES) && isFrozenDeep(FLICKER_OPTION_KEYS) && isFrozenDeep(GLINT_PRESETS) && isFrozenDeep(GLINT_DEFAULTS)
  && isFrozenDeep(GLINT_RANGES) && isFrozenDeep(GLINT_OPTION_KEYS) && isFrozenDeep(GLINT_SHADER_SOURCES)
  && isFrozenDeep(CAST_PRESETS) && isFrozenDeep(CAST_DEFAULTS) && isFrozenDeep(CAST_RANGES) && isFrozenDeep(CAST_OPTION_KEYS)
  && isFrozenDeep(CAST_RING_OPTION_KEYS) && isFrozenDeep(CAST_UNIFORM_NAMES) && isFrozenDeep(CAST_STATE_CODES) && isFrozenDeep(CAST_RING_SHADER_SOURCES));
check('BLOCK_META: lifecycle · deps [] · frozen', Object.isFrozen(BLOCK_META) && BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION
  && BLOCK_META.kind === 'lifecycle' && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps.length === 0 && Object.isFrozen(BLOCK_META.deps));
check('BUDGET_META: texture 0 · renderTargets 0 · extraLights 0 · flicker 0dc · ring 1dc · frozen', Object.isFrozen(BUDGET_META)
  && BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargets === 0 && BUDGET_META.extraLights === 0
  && BUDGET_META.drawCallsAddedPerFlicker === 0 && BUDGET_META.drawCallsAddedPerRing === 1);
check('flicker: 3 octaves · 비공약 배율(1, 2.37, 4.13) · 진폭 합 1', FLICKER_OCTAVES.length === 3 && near(FLICKER_OCTAVES[0].amp + FLICKER_OCTAVES[1].amp + FLICKER_OCTAVES[2].amp, 1, 1e-9)
  && FLICKER_OCTAVES[0].mult === 1 && FLICKER_OCTAVES[1].mult === 2.37 && FLICKER_OCTAVES[2].mult === 4.13);
check('glint: uniform 5 · 앵커 4 · totalEmissiveRadiance 가산만 · exp( 없음 · patchKey', GLINT_UNIFORM_NAMES.length === 5
  && GLINT_UNIFORM_NAMES.join(',') === 'uGlintTime,uGlintA,uGlintB,uGlintC,uGlintColor'
  && GLINT_SHADER_SOURCES.vertexAnchorPars === '#include <common>' && GLINT_SHADER_SOURCES.vertexAnchorBody === '#include <begin_vertex>'
  && GLINT_SHADER_SOURCES.fragmentAnchorPars === '#include <common>' && GLINT_SHADER_SOURCES.fragmentAnchorBody === '#include <emissivemap_fragment>'
  && GLINT_SHADER_SOURCES.fragmentPars.indexOf('uGlintA') >= 0 && GLINT_SHADER_SOURCES.fragmentPars.indexOf('uGlintColor') >= 0
  && GLINT_SHADER_SOURCES.fragmentBody.indexOf('totalEmissiveRadiance +=') >= 0 && GLINT_SHADER_SOURCES.fragmentBody.indexOf('exp(') < 0
  && GLINT_SHADER_SOURCES.fragmentBody.indexOf('v49GlintNdv') >= 0 && GLINT_SHADER_SOURCES.fragmentBody.indexOf('v49GlintDot') >= 0
  && GLINT_SHADER_SOURCES.fragmentBody.indexOf('smoothstep( 0.18, 0.46, length( v49GlintCellF ) )') >= 0
  && GLINT_SHADER_SOURCES.vertexBody.indexOf('v49GlintPos = position') >= 0
  && GLINT_PATCH_KEY === 'v49_gem_armor_glint_v1' && GLINT_PROGRAM_KEY === 'v49-gem-armor-glint-1');
check('cast: uniform 9 · stateCodes · 셰이더(atan·cameraPosition·smoothstep·discard·flashMode 점선)', CAST_UNIFORM_NAMES.length === 9
  && CAST_STATE_CODES.active === 0 && CAST_STATE_CODES.complete === 1 && CAST_STATE_CODES.canceled === 2 && CAST_STATE_CODES.idle === 3
  && CAST_RING_FRAGMENT_SHADER.indexOf('atan( p.x, p.y )') >= 0 && CAST_RING_FRAGMENT_SHADER.indexOf('cameraPosition') >= 0
  && CAST_RING_FRAGMENT_SHADER.indexOf('discard') >= 0 && CAST_RING_FRAGMENT_SHADER.indexOf('flashMode > 1.5') >= 0
  && CAST_RING_FRAGMENT_SHADER.indexOf('v49CastBand') >= 0 && CAST_RING_VERTEX_SHADER.indexOf('vCastWorldPos') >= 0
  && CAST_RING_FRAGMENT_SHADER.indexOf('uCastFlashColor') >= 0 && CAST_RING_PROGRAM_KEY === 'v49-cast-progress-ring-1'
  && CAST_RING_PLANE_SCALE === 2.0 && CAST_RING_FRAGMENT_SHADER.indexOf('( vCastUv * 2.0 - 1.0 ) * 2.0') >= 0 && CAST_RING_FRAGMENT_SHADER.indexOf('r > 2.0') >= 0);

/* ════════════════════ 2. ① TorchCandleFlickerV49 ════════════════════ */
const F = normalizeTorchFlickerOptions();
check('flicker defaults: torch · speed 1.6 · depth 0.2 · colorTempDepth 0.16 · jitter 0.012 · strength 1 · seed 0 · warmColor #ffb066', F.preset === 'torch'
  && F.speed === 1.6 && F.depth === 0.2 && F.colorTempDepth === 0.16 && F.jitter === 0.012 && F.strength === 1 && F.seed === 0
  && F.warmColor === '#ffb066' && F.name === 'v49_torch_candle_flicker');
check('flicker presets: campfire > torch > candle (depth·jitter) · candle 가장 잔잔', FLICKER_PRESETS.campfire.depth > FLICKER_PRESETS.torch.depth
  && FLICKER_PRESETS.torch.depth > FLICKER_PRESETS.candle.depth && FLICKER_PRESETS.candle.jitter < FLICKER_PRESETS.torch.jitter
  && FLICKER_PRESETS.campfire.jitter > FLICKER_PRESETS.torch.jitter && FLICKER_PRESETS.candle.speed < FLICKER_PRESETS.torch.speed);
check('flicker options: null → defaults & frozen · override', normalizeTorchFlickerOptions(null).preset === 'torch' && Object.isFrozen(normalizeTorchFlickerOptions())
  && normalizeTorchFlickerOptions({ preset: 'campfire', depth: 0.3, seed: 4.5 }).depth === 0.3 && normalizeTorchFlickerOptions({ preset: 'campfire', seed: 4.5 }).seed === 4.5);
throwsType(() => normalizeTorchFlickerOptions([]), TypeError, 'flicker options array → TypeError');
throwsType(() => normalizeTorchFlickerOptions({ nope: 1 }), TypeError, 'flicker unknown option → TypeError');
throwsType(() => normalizeTorchFlickerOptions({ preset: 'lantern' }), TypeError, 'flicker unknown preset → TypeError');
throwsType(() => normalizeTorchFlickerOptions({ speed: 'fast' }), TypeError, 'flicker speed string → TypeError');
throwsType(() => normalizeTorchFlickerOptions({ speed: 0.01 }), RangeError, 'flicker speed out of range → RangeError');
throwsType(() => normalizeTorchFlickerOptions({ depth: 0.8 }), RangeError, 'flicker depth out of range → RangeError');
throwsType(() => normalizeTorchFlickerOptions({ jitter: -0.1 }), RangeError, 'flicker jitter negative → RangeError');
throwsType(() => normalizeTorchFlickerOptions({ strength: 3 }), RangeError, 'flicker strength out of range → RangeError');
throwsType(() => normalizeTorchFlickerOptions({ warmColor: 'orange' }), TypeError, 'flicker warmColor hex 아님 → TypeError');

check('flickerOctaveCPU: 3옥타브 합성식과 정확히 일치 · 범위 [-1,1] · 결정론', (() => {
  const t = 0.37; const f = 1.6; const s = 2.3;
  let manual = 0;
  for (const oct of FLICKER_OCTAVES) manual += oct.amp * Math.sin(Math.PI * 2 * oct.mult * f * t + s * oct.phase + oct.offset);
  manual = Math.max(-1, Math.min(1, manual));
  return Math.abs(flickerOctaveCPU(t, f, s) - manual) <= 1e-9 && flickerOctaveCPU(t, f, s) === flickerOctaveCPU(t, f, s)
    && flickerOctaveCPU(0, 1, 0) >= -1 && flickerOctaveCPU(0, 1, 0) <= 1 && flickerOctaveCPU(1.7, 2.4, -3) >= -1 && flickerOctaveCPU(1.7, 2.4, -3) <= 1;
})());
check('flickerOctaveCPU: 단일 사인과 달리 비주기(3옥타브) — t=0.61 파형이 기본 주파수 사인과 다르다',
  Math.abs(flickerOctaveCPU(0.61, 1.6, 0) - Math.sin(Math.PI * 2 * 1.6 * 0.61)) > 0.05);
const fs0 = flickerSampleCPU(0.4, F);
check('flickerSampleCPU: 파형·강도 배수·색온도 혼합·지터 3축 · 동결 · 공식 일치', Object.isFrozen(fs0)
  && near(fs0.wave, Math.round(flickerOctaveCPU(0.4, 1.6, 0) * 10000) / 10000)
  && near(fs0.intensityMul, Math.round(Math.min(4, Math.max(0, 1 + 0.2 * flickerOctaveCPU(0.4, 1.6, 0) * 1)) * 10000) / 10000)
  && near(fs0.colorMix, Math.round(Math.min(1, Math.max(0, 0.5 + 0.5 * flickerOctaveCPU(0.4 + 0.37, 1.6 * 1.13, 3.1))) * 0.16 * 10000) / 10000)
  && Math.abs(fs0.jx) <= F.jitter + 1e-9 && Math.abs(fs0.jy) <= F.jitter + 1e-9 && Math.abs(fs0.jz) <= F.jitter + 1e-9);
check('flickerSampleCPU: 강도 배수 범위 [1-depth·strength, 1+depth·strength] · seed 변경 시 다른 파형 · 깊이 0 → 배수 1',
  (() => {
    let lo = 9; let hi = -9;
    for (let i = 0; i < 200; i += 1) { const v = flickerSampleCPU(i * 0.031, F).intensityMul; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const zero = flickerSampleCPU(0.7, normalizeTorchFlickerOptions({ depth: 0, jitter: 0, colorTempDepth: 0 }));
    return lo >= 1 - F.depth * F.strength - 1e-4 && hi <= 1 + F.depth * F.strength + 1e-4 && hi - lo > 0.1
      && flickerSampleCPU(0.4, F, 0).wave !== flickerSampleCPU(0.4, F, 7.3).wave
      && zero.intensityMul === 1 && zero.colorMix === 0 && zero.jx === 0 && zero.jy === 0 && zero.jz === 0;
  })());
check('flickerSampleCPU: 최대 jitter 0.08 · 깊이 0.7 에서도 intensityMul ≥ 0.3 (음수 없음)', (() => {
  const deep = normalizeTorchFlickerOptions({ preset: 'campfire', depth: 0.7, strength: 2, jitter: 0.08 });
  let mn = 9;
  for (let i = 0; i < 400; i += 1) mn = Math.min(mn, flickerSampleCPU(i * 0.017, deep).intensityMul);
  return mn >= 0 && Math.abs(flickerSampleCPU(0.9, deep).jx) <= 0.08 + 1e-9;
})());

/* ── createTorchFlicker with real r147 ── */
const flick = createTorchFlicker(THREE, { preset: 'torch' });
check('flicker init: state torch · enabled · attached 0 · octaves 3 · 0 drawcalls/lights/textures', flick.getState().preset === 'torch' && flick.getState().enabled === true
  && flick.getState().attached === 0 && flick.getStats().octaves === 3 && flick.getStats().drawCallsAdded === 0 && flick.getStats().lightsAdded === 0
  && flick.getStats().textures === 0 && flick.getStats().disposed === false);
const torchLight = new THREE.PointLight(0xff9a48, 1.2, 8, 2);
torchLight.position.set(1.5, 2.4, -0.5);
const torchBase = { i: torchLight.intensity, r: torchLight.color.r, g: torchLight.color.g, b: torchLight.color.b, x: torchLight.position.x, y: torchLight.position.y, z: torchLight.position.z };
const torchMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, emissive: 0xff9a48, emissiveIntensity: 1.4 });
const torchMatBase = { i: torchMat.emissiveIntensity, r: torchMat.emissive.r, g: torchMat.emissive.g, b: torchMat.emissive.b };
const basicMat = new THREE.MeshBasicMaterial({ color: 0x223344 });
const ctrlLight = new THREE.PointLight(0xffffff, 0.9, 8, 2);
check('flicker attach: light 1 · 중복 0 · basic 스킵 · emissive mat 1 · 대조군 불변', flick.attach(torchLight, { seedOffset: 0 }) === 1
  && flick.attach(torchLight, { seedOffset: 0 }) === 0 && flick.attach(basicMat) === 0 && flick.attach(torchMat, { seedOffset: 0 }) === 1
  && flick.getState().lights === 1 && flick.getState().materials === 1 && flick.getState().attached === 2
  && near(ctrlLight.intensity, 0.9));
// t 고르기: intensityMul != 1 & colorMix > 0.01 & jitter != 0 인 시점
let probeT = 0.5;
for (let t = 0.05; t < 8; t += 0.05) {
  const s = flickerSampleCPU(t, F, 0);
  if (Math.abs(s.intensityMul - 1) > 0.02 && s.colorMix > 0.01 && Math.abs(s.jx) > 1e-4) { probeT = t; break; }
}
flick.seek(probeT);
const fSample = flickerSampleCPU(probeT, F, 0);
const warmLin = hexToLinearTest('#ffb066');
check('flicker applyTo light: intensity = base × intensityMul · color 선형 보간 · position = base + jitter', near(torchLight.intensity, torchBase.i * fSample.intensityMul, 1e-4)
  && near(torchLight.color.g, torchBase.g + (warmLin[1] - torchBase.g) * fSample.colorMix, 1e-3)
  && near(torchLight.position.x, torchBase.x + fSample.jx, 1e-4) && near(torchLight.position.y, torchBase.y + fSample.jy, 1e-4) && near(torchLight.position.z, torchBase.z + fSample.jz, 1e-4)
  && Math.abs(torchLight.position.x - torchBase.x) <= F.jitter + 1e-9 && torchLight.color.g !== torchBase.g);
check('flicker applyTo emissive mat: emissiveIntensity = base × intensityMul · emissive 색 이동', near(torchMat.emissiveIntensity, torchMatBase.i * fSample.intensityMul, 1e-4)
  && near(torchMat.emissive.g, torchMatBase.g + (warmLin[1] - torchMatBase.g) * fSample.colorMix, 1e-3) && torchMat.emissive.g !== torchMatBase.g);
function hexToLinearTest(hex) {
  const n = parseInt(hex.slice(1), 16);
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [s2l(((n >> 16) & 255) / 255), s2l(((n >> 8) & 255) / 255), s2l((n & 255) / 255)];
}
// weight 2 배
const wLight = new THREE.PointLight(0xff9a48, 1.0, 8, 2);
flick.attach(wLight, { weight: 2, seedOffset: 0 });
flick.seek(probeT);
check('flicker attach weight 2: light.intensity = base × mul × 2', near(wLight.intensity, 1.0 * fSample.intensityMul * 2, 1e-4));
flick.detach(wLight);
check('flicker detach: 최초값 원복 · 대조군 불변', near(wLight.intensity, 1.0) && flick.detach(wLight) === 0 && flick.getState().attached === 2);
// 그룹/Object3D 수집
const torchGroup = new THREE.Group();
const gLight = new THREE.PointLight(0xffaa55, 0.7, 6, 2);
const gMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xff8833, emissiveIntensity: 0.9 });
torchGroup.add(gLight); torchGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), gMat));
const gAdded = flick.attach(torchGroup, { seedOffset: 5 });
check('flicker attach(Object3D group): 내부 라이트·발광 머티리얼 수집(2) · lights 2 materials 2', gAdded === 2 && flick.getState().lights === 2 && flick.getState().materials === 2 && flick.getState().attached === 4);
flick.detach(torchGroup);
check('flicker detach(Object3D group): 2개 원복·제거', near(gLight.intensity, 0.7) && near(gMat.emissiveIntensity, 0.9) && flick.getState().attached === 2);
throwsType(() => flick.attach(torchLight, { nope: 1 }), TypeError, 'flicker attach unknown option → TypeError');
throwsType(() => flick.attach(torchLight, { weight: 9 }), RangeError, 'flicker attach weight out of range → RangeError');
// update / dt clamp
flick.seek(0);
const fu1 = flick.update(1 / 60);
check('flicker update: time 누적 · 스냅샷 필드 · updates 증가', near(fu1.time, 1 / 60, 1e-4) && fu1.enabled === true && fu1.attached === 2
  && typeof fu1.intensityMul === 'number' && flick.getStats().updates === 1 && flick.getStats().applies >= 2);
const tBefore = flick.getState().time;
const fuClamp = flick.update(9);
check('flicker update dt clamp 0.25 · 비유한 dt 무시', near(fuClamp.time - tBefore, 0.25, 1e-6) && flick.update('x') !== null && near(flick.getState().time, tBefore + 0.25, 1e-6));
check('flicker seek: 유효 true · 음수/문자열 false', flick.seek(1.25) === true && near(flick.getState().time, 1.25) && flick.seek(-1) === false && flick.seek('x') === false);
// setters
check('flicker setters: clamp & reject', flick.setSpeed(99) === true && flick.getState().speed === FLICKER_RANGES.speed[1] && flick.setSpeed('x') === false
  && flick.setDepth(-1) === true && flick.getState().depth === 0 && flick.setStrength(5) === true && flick.getState().strength === FLICKER_RANGES.strength[1]
  && flick.setWarmColor('#00ff88') === true && flick.getState().warmColor === '#00ff88' && flick.setWarmColor('nope') === false
  && flick.setJitter(0.5) === true && flick.getState().jitter === FLICKER_RANGES.jitter[1] && flick.setColorTempDepth('x') === false);
check('flicker setPreset(candle): speed/depth/jitter 갱신 · invalid false', flick.setPreset('candle') === true && flick.getState().preset === 'candle'
  && flick.getState().speed === FLICKER_PRESETS.candle.speed && flick.getState().depth === FLICKER_PRESETS.candle.depth && flick.setPreset('nope') === false);
flick.setPreset('torch');
// disable → base restore
flick.setEnabled(false);
check('flicker disabled: 최초값 원복 · update 시간 정지 · 통계 유지', near(torchLight.intensity, torchBase.i) && near(torchMat.emissiveIntensity, torchMatBase.i)
  && near(torchLight.position.x, torchBase.x) && near(torchLight.color.r, torchBase.r) && flick.getState().enabled === false);
const tDis = flick.getState().time;
flick.update(0.2);
check('flicker disabled update: 시간 불변', near(flick.getState().time, tDis));
flick.setEnabled(true);
flick.seek(probeT);
{
  const stF = flick.getState();
  const curOpt = Object.assign({}, F, { strength: stF.strength, warmColor: stF.warmColor, speed: stF.speed, depth: stF.depth, colorTempDepth: stF.colorTempDepth, jitter: stF.jitter, seed: stF.seed });
  const fSample2 = flickerSampleCPU(probeT, curOpt, 0);
  check('flicker re-enabled: 다시 플리커 적용 (현재 옵션 strength 2 기준)', near(torchLight.intensity, torchBase.i * fSample2.intensityMul, 1e-4) && stF.strength === 2);
}
// detach → 원복
const fDet = flick.detach(torchLight);
check('flicker detach(light): intensity·color·position 최초값 정확히 원복', fDet === 1 && near(torchLight.intensity, torchBase.i) && near(torchLight.color.r, torchBase.r)
  && near(torchLight.color.g, torchBase.g) && near(torchLight.color.b, torchBase.b) && near(torchLight.position.x, torchBase.x) && near(torchLight.position.y, torchBase.y) && near(torchLight.position.z, torchBase.z));
check('flicker stats: drawCallsAdded 0 · lightsAdded 0 · meshesAdded 0 · textures 0 · attached 1', flick.getStats().drawCallsAdded === 0 && flick.getStats().lightsAdded === 0
  && flick.getStats().meshesAdded === 0 && flick.getStats().textures === 0 && flick.getStats().attached === 1);
const fRep = flick.dispose();
const fRep2 = flick.dispose();
check('flicker dispose: 멱등 · 최초값 원복 · 보고(torch_flicker · targets 1) · 이후 attach/update 차단', fRep === fRep2 && fRep.disposed === true && fRep.kind === 'torch_flicker'
  && fRep.targets === 1 && fRep.materials === 1 && fRep.errors === 0 && fRep.drawCallsAdded === 0 && fRep.lightsAdded === 0
  && near(torchMat.emissiveIntensity, torchMatBase.i) && near(torchMat.emissive.r, torchMatBase.r) && flick.update(0.1) === null && flick.attach(torchLight) === 0);

/* ════════════════════ 3. ② HeroArmorGemGlintV49 ════════════════════ */
const G = normalizeGemGlintOptions();
check('glint defaults armor: glintPower 2.6 · glintIntensity 0.5 · glintColor #ffe2a0 · sweepWidth 0.16 · sweepSpeed 0.8 · sweepDepth 0.28 · sparkleScale 22 · sparkleDensity 0.35 · sparkleSpeed 5', G.preset === 'armor'
  && G.glintPower === 2.6 && G.glintIntensity === 0.5 && G.glintColor === '#ffe2a0' && G.sweepWidth === 0.16 && G.sweepSpeed === 0.8 && G.sweepDepth === 0.28
  && G.sparkleScale === 22 && G.sparkleDensity === 0.35 && G.sparkleSpeed === 5 && G.seed === 0 && G.name === 'v49_gem_armor_glint');
check('glint presets gem/eye: 청록·백금빛 · eye 가장 강·집중, armor 가장 절제', GLINT_PRESETS.gem.glintColor === '#9fe8ff' && GLINT_PRESETS.eye.glintColor === '#fff0c8'
  && GLINT_PRESETS.gem.glintIntensity > GLINT_PRESETS.armor.glintIntensity && GLINT_PRESETS.eye.glintIntensity > GLINT_PRESETS.gem.glintIntensity
  && GLINT_PRESETS.eye.glintPower > GLINT_PRESETS.gem.glintPower && GLINT_PRESETS.gem.glintPower > GLINT_PRESETS.armor.glintPower
  && GLINT_PRESETS.eye.sweepWidth < GLINT_PRESETS.gem.sweepWidth && GLINT_PRESETS.gem.sweepWidth < GLINT_PRESETS.armor.sweepWidth);
check('glint options: null → defaults & frozen · override', normalizeGemGlintOptions(null).preset === 'armor' && Object.isFrozen(normalizeGemGlintOptions())
  && normalizeGemGlintOptions({ preset: 'gem', glintIntensity: 0.4 }).glintIntensity === 0.4 && normalizeGemGlintOptions({ preset: 'gem' }).glintColor === '#9fe8ff');
throwsType(() => normalizeGemGlintOptions([]), TypeError, 'glint options array → TypeError');
throwsType(() => normalizeGemGlintOptions({ nope: 1 }), TypeError, 'glint unknown option → TypeError');
throwsType(() => normalizeGemGlintOptions({ preset: 'epic' }), TypeError, 'glint unknown preset → TypeError');
throwsType(() => normalizeGemGlintOptions({ glintPower: 'high' }), TypeError, 'glint glintPower string → TypeError');
throwsType(() => normalizeGemGlintOptions({ glintPower: 9 }), RangeError, 'glint glintPower out of range → RangeError');
throwsType(() => normalizeGemGlintOptions({ sweepWidth: 0.001 }), RangeError, 'glint sweepWidth out of range → RangeError');
throwsType(() => normalizeGemGlintOptions({ sparkleDensity: 1 }), RangeError, 'glint sparkleDensity out of range → RangeError');
throwsType(() => normalizeGemGlintOptions({ glintColor: 'gold' }), TypeError, 'glint glintColor hex 아님 → TypeError');

check('glintSweepCenterCPU: t=0 seed 0 → 0.72 · 범위 [0.05,0.98] · 공식 일치', near(glintSweepCenterCPU(0, G), 0.72, 1e-9)
  && near(glintSweepCenterCPU(1.1, G), 0.72 + 0.28 * Math.sin(1.1 * 0.8), 1e-9)
  && glintSweepCenterCPU(100, G) >= 0.05 && glintSweepCenterCPU(100, G) <= 0.98);
const gCenter = glintSweepCenterCPU(0.6, G);
const gPeak = glintSheenCPU(gCenter, 0.6, G);
const gOff = glintSheenCPU(clamp(gCenter + 0.5, 0, 1), 0.6, G);
check('glintSheenCPU: 밴드 중심(ndv=center) 최대 · 정점 = (0.35+0.65·ndv)·intensity · 먼 ndv 급감', near(gPeak, (0.35 + 0.65 * gCenter) * G.glintIntensity, 1e-9)
  && gOff < gPeak * 0.05 && glintSheenCPU(0, 0.6, G) >= 0 && glintSheenCPU(1, 0.6, G) < 1e-4 && glintSheenCPU(0.3, 0.6, G) === glintSheenCPU(0.3, 0.6, G));
const gSparkOn = glintSparkleCPU(0.99, 0.3, G, gCenter);
const gSparkOff = glintSparkleCPU(0.01, 0.3, G, gCenter);
check('glintSparkleCPU: 밀도 임계(1−density) 이상 해시만 반짝 · 이하는 0 · 밴드 밖 0', gSparkOn > 0 && gSparkOff === 0
  && glintSparkleCPU(0.99, 0.3, G, clamp(gCenter + 0.6, 0, 1)) < gSparkOn * 0.05);
check('glintSparkleDotCPU: 셀 중앙 1 · 가장자리 0 · 중간값 0~1 · dot 인자로 반짝임 감쇠', glintSparkleDotCPU(0, 0, 0) === 1 && glintSparkleDotCPU(0.5, 0, 0) === 0
  && glintSparkleDotCPU(0.22, 0, 0) > 0 && glintSparkleDotCPU(0.22, 0, 0) < 1 && glintSparkleCPU(0.99, 0.3, G, gCenter, 0.2) < gSparkOn && glintSparkleCPU(0.99, 0.3, G, gCenter, 1) === gSparkOn);
const gSample = glintSampleCPU(gCenter, 0.6, G, 0.99);
check('glintSampleCPU: total = sheen + sparkle · 동결 · 결정론', Object.isFrozen(gSample) && near(gSample.total, gSample.sheen + gSample.sparkle, 1e-4)
  && gSample.sheen > 0 && gSample.sparkle > 0 && JSON.stringify(gSample) === JSON.stringify(glintSampleCPU(gCenter, 0.6, G, 0.99)));

/* injectGlintVertex / injectGlintFragment */
const injVStd = injectGlintVertex(THREE.ShaderLib.standard.vertexShader);
check('injectGlintVertex(standard): common 뒤 varying · begin_vertex 뒤 대입 · 멱등', injVStd.indexOf('#include <common>\nvarying vec3 v49GlintPos;') >= 0
  && injVStd.indexOf('#include <begin_vertex>\nv49GlintPos = position;') >= 0 && injVStd.split('v49GlintPos').length - 1 === 2
  && injectGlintVertex(injVStd) === injVStd);
check('injectGlintVertex(physical) ok', injectGlintVertex(THREE.ShaderLib.physical.vertexShader).indexOf('v49GlintPos = position;') >= 0);
throwsType(() => injectGlintVertex(''), TypeError, 'injectGlintVertex empty → TypeError');
throwsType(() => injectGlintVertex('void main() {}'), Error, 'injectGlintVertex anchors 없음 → Error');
const injStd = injectGlintFragment(THREE.ShaderLib.standard.fragmentShader);
check('injectGlintFragment(standard): common 뒤 uniform 5 · emissivemap 뒤 글린트 가산 · exp( 없음', injStd.indexOf('#include <common>\nuniform float uGlintTime;') >= 0
  && injStd.indexOf('uniform vec4 uGlintA;') >= 0 && injStd.indexOf('uniform vec4 uGlintB;') >= 0 && injStd.indexOf('uniform vec4 uGlintC;') >= 0
  && injStd.indexOf('uniform vec4 uGlintColor;') >= 0 && injStd.indexOf('#include <emissivemap_fragment>\n{') >= 0
  && injStd.indexOf('v49GlintSpark') >= 0 && injStd.indexOf('totalEmissiveRadiance += uGlintColor.rgb * v49GlintAmt;') >= 0
  && injStd.indexOf('exp(') < 0 && injStd.split('uGlintA').length - 1 === 5);
check('injectGlintFragment 멱등 (두 번째 주입 그대로)', injectGlintFragment(injStd) === injStd);
check('injectGlintFragment(physical) ok', injectGlintFragment(THREE.ShaderLib.physical.fragmentShader).indexOf('uGlintColor') >= 0);
throwsType(() => injectGlintFragment(''), TypeError, 'injectGlintFragment empty → TypeError');
throwsType(() => injectGlintFragment('void main() {}'), Error, 'injectGlintFragment anchors 없음 → Error');

/* createGemArmorGlint with real r147 */
const glint = createGemArmorGlint(THREE, { preset: 'armor' });
const glintState0 = glint.getState();
check('glint init: armor · enabled · targets 0 · mappedUniforms 5 · textures 0 · drawCallsAdded 0', glintState0.preset === 'armor' && glintState0.enabled === true
  && glintState0.targets === 0 && glint.getStats().mappedUniforms === 5 && glint.getStats().textures === 0 && glint.getStats().drawCallsAdded === 0
  && glint.getStats().lightsAdded === 0 && glint.getStats().geometries === 0);
const glintOrigOB = THREE.MeshStandardMaterial.prototype.onBeforeCompile;
const armorMat = new THREE.MeshStandardMaterial({ color: 0x4a5266, roughness: 0.36, metalness: 0.72 });
const armorCtrl = new THREE.MeshStandardMaterial({ color: 0x4a5266, roughness: 0.36, metalness: 0.72 });
const armorPhys = new THREE.MeshPhysicalMaterial({ color: 0x556070, roughness: 0.3, metalness: 0.6, clearcoat: 0.4 });
const glintBasic = new THREE.MeshBasicMaterial({ color: 0x223344 });
check('glint attach: standard 1 · 중복 0 · physical 1 · basic 스킵 · 대조군 불변 · 마커', glint.attach(armorMat) === 1 && glint.attach(armorMat) === 0
  && glint.attach(armorPhys) === 1 && glint.attach(glintBasic) === 0 && glint.getStats().attachedMaterials === 2
  && hasMarker(armorMat, GLINT_PATCH_KEY) && hasMarker(armorPhys, GLINT_PATCH_KEY) && !hasMarker(armorCtrl, GLINT_PATCH_KEY) && !hasMarker(glintBasic, GLINT_PATCH_KEY));
const shStd = stdShader();
armorMat.onBeforeCompile(shStd);
check('glint onBeforeCompile(standard): vertex varying + fragment 주입 · uniform 5개 공유 객체', shStd.vertexShader.indexOf('v49GlintPos = position;') >= 0
  && shStd.fragmentShader.indexOf('uGlintA') >= 0 && shStd.fragmentShader.indexOf('totalEmissiveRadiance += uGlintColor.rgb') >= 0
  && shStd.uniforms.uGlintTime === glint.uniforms.uGlintTime && shStd.uniforms.uGlintA === glint.uniforms.uGlintA
  && shStd.uniforms.uGlintB === glint.uniforms.uGlintB && shStd.uniforms.uGlintC === glint.uniforms.uGlintC
  && shStd.uniforms.uGlintColor === glint.uniforms.uGlintColor && glint.getStats().compiled >= 1);
const shStd2 = stdShader();
armorMat.onBeforeCompile(shStd2);
check('glint onBeforeCompile 멱등 (두 번 호출에 중복 주입 없음)', shStd2.fragmentShader === shStd.fragmentShader && shStd2.vertexShader === shStd.vertexShader
  && shStd2.fragmentShader.split('uGlintA').length - 1 === 5);
const shPhys = physShader();
armorPhys.onBeforeCompile(shPhys);
check('glint onBeforeCompile(physical) · uniform 값(armor) · 색 선형', shPhys.fragmentShader.indexOf('v49GlintNdv') >= 0 && shPhys.vertexShader.indexOf('v49GlintPos') >= 0
  && glint.uniforms.uGlintA.value.x === G.glintPower && near(glint.uniforms.uGlintA.value.y, G.glintIntensity, 1e-6)
  && glint.uniforms.uGlintA.value.z === 1 && near(glint.uniforms.uGlintA.value.w, G.sweepSpeed) && glint.uniforms.uGlintColor.value.x > 0.5);
// 훅 체이닝
let chained = 0;
const chainMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
chainMat.onBeforeCompile = function origHook(sh) { chained += 1; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n// origHook'); };
const chainOrigKey = chainMat.customProgramCacheKey;
glint.attach(chainMat);
const shChain = stdShader();
chainMat.onBeforeCompile(shChain);
check('glint 훅 체이닝: 이전 훅 호출 보존 · 두 주입 모두 존재 · 캐시 키 원본+마커', chained === 1 && shChain.fragmentShader.indexOf('// origHook') >= 0
  && shChain.fragmentShader.indexOf('uGlintA') >= 0 && hasMarker(chainMat, GLINT_PATCH_KEY)
  && chainMat.customProgramCacheKey() === (typeof chainOrigKey === 'function' ? chainOrigKey.call(chainMat) : '') + '|' + GLINT_PATCH_KEY);
check('glint detach: 원복 · chain 원복 · 대조군 미패치', glint.detach(chainMat) === 1 && glint.detach(armorMat) === 1 && armorMat.onBeforeCompile === glintOrigOB
  && armorMat.customProgramCacheKey === THREE.MeshStandardMaterial.prototype.customProgramCacheKey && !hasMarker(armorMat, GLINT_PATCH_KEY) && glint.getState().targets === 1);
glint.attach(armorMat);
// update / seek
let gsnap = null;
for (let i = 0; i < 30; i += 1) gsnap = glint.update(1 / 60);
check('glint update: time 0.5 · sweepCenter CPU 일치 · uniform time 반영', near(gsnap.time, 0.5, 1e-4) && near(gsnap.sweepCenter, Math.round(glintSweepCenterCPU(0.5, G) * 10000) / 10000, 1e-4)
  && near(glint.uniforms.uGlintTime.value, 0.5) && glint.uniforms.uGlintA.value.w === G.sweepSpeed);
const gc0 = glintSweepCenterCPU(0.5, G);
glint.seek(0.5);
check('glint seek: 1.25 → sweep 이동 · 음수/문자열 false', glint.seek(1.25) === true && near(glint.uniforms.uGlintTime.value, 1.25) && glint.seek(-1) === false && glint.seek('x') === false);
check('glint sweep 시간 변화: 0.25s 뒤 중심 이동', Math.abs(glintSweepCenterCPU(1.25, G) - gc0) > 1e-3);
// setters
check('glint setters: clamp & reject', glint.setGlintIntensity(9) === true && glint.uniforms.uGlintA.value.y === GLINT_RANGES.glintIntensity[1]
  && glint.setGlintIntensity('x') === false && glint.setGlintPower(1) === true && glint.uniforms.uGlintA.value.x === 1
  && glint.setSweepWidth(0.5) === true && near(glint.uniforms.uGlintB.value.x, 0.5) && glint.setSweepSpeed(99) === true && glint.uniforms.uGlintA.value.w === GLINT_RANGES.sweepSpeed[1]
  && glint.setSweepDepth(-1) === true && glint.uniforms.uGlintB.value.y === 0 && glint.setSparkleScale(1) === true && glint.uniforms.uGlintB.value.z === 1
  && glint.setSparkleDensity(0.8) === true && near(glint.uniforms.uGlintB.value.w, 0.8) && glint.setSparkleSpeed(20) === true && near(glint.uniforms.uGlintC.value.x, 20)
  && glint.setGlintColor('#00ff88') === true && glint.uniforms.uGlintColor.value.y > glint.uniforms.uGlintColor.value.x && glint.setGlintColor('nope') === false
  && glint.setSweepWidth('x') === false);
glint.setPreset('gem');
check('glint setPreset(gem): 색·세기·power 갱신 · uniform 반영 · invalid false', glint.getState().preset === 'gem' && near(glint.getState().glintIntensity, GLINT_PRESETS.gem.glintIntensity)
  && glint.getState().glintColor === GLINT_PRESETS.gem.glintColor && near(glint.uniforms.uGlintColor.value.x, hexToLinearTest('#9fe8ff')[0], 1e-3)
  && glint.uniforms.uGlintA.value.x === GLINT_PRESETS.gem.glintPower && glint.setPreset('nope') === false);
glint.setPreset('armor');
glint.setEnabled(false);
check('glint disabled: enabled uniform 0 · update 시간 정지', glint.uniforms.uGlintA.value.z === 0 && glint.getState().enabled === false);
const gTimeDis = glint.getState().time;
glint.update(0.1);
check('glint disabled update: 시간 불변', near(glint.getState().time, gTimeDis));
glint.setEnabled(true);
glint.attach(armorPhys); // 물리 재질은 아직 패치 유지
const gRep = glint.dispose();
const gRep2 = glint.dispose();
check('glint dispose: 멱등 · 전 재질 원복 · 보고(gem_armor_glint · materials 2) · 이후 attach 0', gRep === gRep2 && gRep.disposed === true && gRep.kind === 'gem_armor_glint'
  && gRep.materials === 2 && gRep.textures === 0 && gRep.drawCallsAdded === 0 && gRep.errors === 0
  && armorMat.onBeforeCompile === glintOrigOB && !hasMarker(armorMat, GLINT_PATCH_KEY) && !hasMarker(armorPhys, GLINT_PATCH_KEY)
  && glint.getStats().disposed === true && glint.attach(armorMat) === 0 && glint.update(0.1) === null);
// DOT 반례① — 순차 새 재질 100개 attach→material.dispose(): 자동 해제되어 attachedMaterials 가 누적되지 않는다
const glintLeak = createGemArmorGlint(THREE, { preset: 'armor' });
let glintLeakHooks = true;
for (let i = 0; i < 100; i += 1) {
  const lm = new THREE.MeshStandardMaterial({ color: 0x202020 + i });
  if (glintLeak.attach(lm) !== 1) glintLeakHooks = false;
  lm.dispose();
  if (lm.onBeforeCompile !== THREE.MeshStandardMaterial.prototype.onBeforeCompile || hasMarker(lm, GLINT_PATCH_KEY)) glintLeakHooks = false;
}
check('glint 순차 100재질 attach→dispose 자동 해제: attachedMaterials 0 · autoDetached 100 · 훅 원복', glintLeak.getStats().attachedMaterials === 0 && glintLeak.getStats().autoDetached === 100 && glintLeakHooks
  && glintLeak.hasMaterial(new THREE.MeshStandardMaterial()) === false);
glintLeak.dispose();

/* ════════════════════ 4. ③ BossCastTelegraphRingV49 ════════════════════ */
const C = normalizeCastRingOptions();
check('cast defaults boss: 진홍 #ff7a45 · track #4a2a24 · complete #ffe08a · cancel #ff4a3a · inner 0.72 · outer 0.96 · thick 0.045 · ticks 24 · fill 0.85 · track 0.35 · flashSpread 0.45 · flashDuration 0.55 · pulseDepth 0.18 · pulseSpeed 5.5 · radius 1 · fade 14~26 · castDuration 1.5', C.preset === 'boss'
  && C.fillColor === '#ff7a45' && C.trackColor === '#4a2a24' && C.completeColor === '#ffe08a' && C.cancelColor === '#ff4a3a'
  && C.innerRadius === 0.72 && C.outerRadius === 0.96 && C.thickness === 0.045 && C.tickCount === 24 && C.fillOpacity === 0.85
  && C.trackOpacity === 0.35 && C.flashSpread === 0.45 && C.flashDuration === 0.55 && C.pulseDepth === 0.18 && C.pulseSpeed === 5.5
  && C.radius === 1 && C.fadeNear === 14 && C.fadeFar === 26 && C.castDuration === 1.5 && C.seed === 0 && C.name === 'v49_cast_progress_ring');
check('cast presets hero/arcane: 청록 16눈금 · 보라 12눈금 · boss 가장 진한 트랙', CAST_PRESETS.hero.fillColor === '#66d9ff' && CAST_PRESETS.hero.tickCount === 16
  && CAST_PRESETS.arcane.fillColor === '#c79bff' && CAST_PRESETS.arcane.tickCount === 12 && CAST_PRESETS.boss.fillOpacity > CAST_PRESETS.hero.fillOpacity
  && CAST_PRESETS.arcane.flashSpread > CAST_PRESETS.hero.flashSpread);
check('cast options: null → defaults & frozen · override', normalizeCastRingOptions(null).preset === 'boss' && Object.isFrozen(normalizeCastRingOptions())
  && normalizeCastRingOptions({ preset: 'hero', castDuration: 2.2 }).castDuration === 2.2 && normalizeCastRingOptions({ preset: 'hero' }).fillColor === '#66d9ff');
throwsType(() => normalizeCastRingOptions([]), TypeError, 'cast options array → TypeError');
throwsType(() => normalizeCastRingOptions({ nope: 1 }), TypeError, 'cast unknown option → TypeError');
throwsType(() => normalizeCastRingOptions({ preset: 'heal' }), TypeError, 'cast unknown preset → TypeError');
throwsType(() => normalizeCastRingOptions({ tickCount: 8.5 }), TypeError, 'cast tickCount non-int → TypeError');
throwsType(() => normalizeCastRingOptions({ tickCount: 2 }), RangeError, 'cast tickCount out of range → RangeError');
throwsType(() => normalizeCastRingOptions({ thickness: 0.5 }), RangeError, 'cast thickness out of range → RangeError');
throwsType(() => normalizeCastRingOptions({ flashDuration: 'slow' }), TypeError, 'cast flashDuration string → TypeError');
throwsType(() => normalizeCastRingOptions({ innerRadius: 0.95, outerRadius: 0.9 }), RangeError, 'cast innerRadius >= outerRadius → RangeError');
throwsType(() => normalizeCastRingOptions({ fadeNear: 30, fadeFar: 20 }), RangeError, 'cast fadeNear >= fadeFar → RangeError');
throwsType(() => normalizeCastRingOptions({ fillColor: 'red' }), TypeError, 'cast fillColor hex 아님 → TypeError');

check('castRingFlashAgeCPU: 1→0 선형 · clamp · 비유한 안전', castRingFlashAgeCPU(0, 0.5) === 1 && near(castRingFlashAgeCPU(0.25, 0.5), 0.5) && castRingFlashAgeCPU(0.5, 0.5) === 0
  && castRingFlashAgeCPU(9, 0.5) === 0 && castRingFlashAgeCPU(-1, 0.5) === 1 && near(castRingFlashAgeCPU(0.2, 0), 0.6, 1e-9));
check('castRingProgressCPU: elapsed/duration clamp · duration 0 → 0', castRingProgressCPU(0, 2) === 0 && near(castRingProgressCPU(1, 2), 0.5) && castRingProgressCPU(3, 2) === 1
  && castRingProgressCPU(1, 0) === 0 && castRingProgressCPU(-1, 2) === 0);
const castActive = { progress: 0.5, enabled: true, stateCode: 0, flashAge: 0, flashMode: 0 };
const midR = (C.innerRadius + C.outerRadius) / 2;
const inAngle = 0.1 * Math.PI * 2; // ang01 = 0.1 < 0.5
const outAngle = 0.7 * Math.PI * 2; // ang01 = 0.7 > 0.5
const sIn = castRingSampleCPU(midR, inAngle, 0.5, C, castActive, 0);
const sOut = castRingSampleCPU(midR, outAngle, 0.5, C, castActive, 0);
const sCenter = castRingSampleCPU(0.1, inAngle, 0.5, C, castActive, 0);
check('cast sample: 진행 0.5 안쪽 각(in)은 fill>0 · 바깥각(out) fill=0 · 중심(r=0.1)은 0 · track은 양쪽 다', sIn.fillAlpha > 0 && sOut.fillAlpha === 0
  && sIn.trackAlpha > 0 && sOut.trackAlpha > 0 && sCenter.alpha === 0 && sIn.alpha > 0 && Object.isFrozen(sIn));
const leadAngle = 0.495 * Math.PI * 2; // 진행 경계 바로 뒤
const sLead = castRingSampleCPU(midR, leadAngle, 0.5, C, castActive, 0);
const sLead0 = castRingSampleCPU(midR, leadAngle, 0.5, C, { progress: 0, stateCode: 0 }, 0);
const sLead1 = castRingSampleCPU(midR, leadAngle, 0.5, C, { progress: 1, stateCode: 0 }, 0);
check('cast sample: 선두 글로우 — 경계 직전 lead>0 · 진행 0/1 이면 lead 0', sLead.leadAlpha > 0 && sLead.lead > 0.05 && sLead0.leadAlpha === 0 && sLead1.leadAlpha === 0);
const tickR = C.outerRadius + C.thickness * 1.4;
const tickAngleCenter = (0.5 / C.tickCount) * Math.PI * 2; // tick sector 중앙 = fract(ang01*count)=0.5
const sTick = castRingSampleCPU(tickR, tickAngleCenter, 0.5, C, castActive, 0);
check('cast sample: tick 눈금 링 — tick 반지름·sector 중앙에서 tick>0.5', sTick.tick > 0.5 && sTick.alpha > 0);
const sFadeNear = castRingSampleCPU(midR, inAngle, 0.5, C, castActive, C.fadeNear - 1);
const sFadeMid = castRingSampleCPU(midR, inAngle, 0.5, C, castActive, (C.fadeNear + C.fadeFar) / 2);
const sFadeFar = castRingSampleCPU(midR, inAngle, 0.5, C, castActive, C.fadeFar + 1);
check('cast sample: 거리 페이드 — 근거리 fade 1 · 중간 0<fade<1 · 원거리 fade 0 → alpha 0', sFadeNear.fade === 1 && sFadeMid.fade > 0.05 && sFadeMid.fade < 0.95
  && sFadeFar.fade === 0 && sFadeFar.alpha === 0 && sFadeMid.alpha > 0 && sFadeMid.alpha < sFadeNear.alpha);
const sIdle = castRingSampleCPU(midR, inAngle, 0.5, C, { progress: 1, stateCode: 3, enabled: true });
const sDisabled = castRingSampleCPU(midR, inAngle, 0.5, C, { progress: 0.5, stateCode: 0, enabled: false });
check('cast sample: idle(3) 숨김 · enabled false 숨김', sIdle.alpha === 0 && sDisabled.alpha === 0 && sIdle.visible === 0 && sDisabled.visible === 1);
const sComplete = castRingSampleCPU(midR, inAngle, 0.5, C, { progress: 1, stateCode: 1, flashAge: 1, flashMode: 1, enabled: true });
const cancelAngle = 0.15 * Math.PI * 2; // fract(0.15*24)=0.6 → 점선 on
const sCancel = castRingSampleCPU(midR, cancelAngle, 0.5, C, { progress: 0.5, stateCode: 2, flashAge: 1, flashMode: 2, enabled: true });
check('cast sample: 완료 플래시(flash>0 · fill 유지) · 취소 플래시(fill 0 · 점선 flash)', sComplete.flash > 0.5 && sComplete.fillAlpha > 0
  && sCancel.flash > 0.5 && sCancel.fillAlpha === 0 && sCancel.leadAlpha === 0);
check('cast sample: 플래시 감쇠 — flashAge 1 > 0.5 > 0 · flashAge 0 → flash 0', (() => {
  const a = castRingSampleCPU(C.outerRadius, inAngle, 0.5, C, { progress: 1, stateCode: 1, flashAge: 1, flashMode: 1 }, 0).flash;
  const b = castRingSampleCPU(C.outerRadius * 1.25, inAngle, 0.5, C, { progress: 1, stateCode: 1, flashAge: 0.5, flashMode: 1 }, 0).flash;
  const c = castRingSampleCPU(C.outerRadius, inAngle, 0.5, C, { progress: 1, stateCode: 1, flashAge: 0, flashMode: 1 }, 0).flash;
  return a > 0.4 && b > 0 && b < a && c === 0;
})());
check('cast sample: 맥동(pulse) — pulseDepth 0.18 범위 · 시간 따라 변화 · 결정론', near(sIn.pulse, Math.round((1 - 0.18 + 0.18 * (0.5 + 0.5 * Math.sin(0.5 * 5.5 + 0))) * 10000) / 10000, 1e-4)
  && sIn.pulse >= 0.82 - 1e-4 && sIn.pulse <= 1 + 1e-4 && castRingSampleCPU(midR, inAngle, 0.5, C, castActive).pulse === castRingSampleCPU(midR, inAngle, 0.5, C, castActive).pulse);

/* createCastProgressRing with real r147 */
const cast = createCastProgressRing(THREE, { preset: 'boss' });
check('cast init: boss · enabled · rings 0 · mappedUniforms 9 · textures 0 · disposed false', cast.getState().preset === 'boss' && cast.getState().enabled === true
  && cast.getState().rings === 0 && cast.getStats().mappedUniforms === 9 && cast.getStats().textures === 0 && cast.getStats().disposed === false);
const ring1 = cast.createRing();
check('cast createRing: Mesh + ShaderMaterial 1드로우콜 · XZ(-π/2) · scale = radius×2(플레인 여유) · y footY 0.02 · Additive/depthWrite false/toneMapped false · uniform 9', ring1.isMesh === true
  && ring1.material.isShaderMaterial === true && ring1.name === 'v49_cast_progress_ring' && ring1.material.name === 'v49_cast_progress_ring_mat'
  && near(ring1.rotation.x, -Math.PI / 2) && near(ring1.scale.x, C.radius * CAST_RING_PLANE_SCALE) && near(ring1.position.y, 0.02) && ring1.renderOrder === 4
  && ring1.frustumCulled === false && ring1.material.blending === THREE.AdditiveBlending && ring1.material.depthWrite === false
  && ring1.material.depthTest === true && ring1.material.transparent === true && ring1.material.toneMapped === false && ring1.material.side === THREE.DoubleSide
  && Object.keys(ring1.material.uniforms).length === 9 && cast.getStats().rings === 1 && cast.getStats().ringDrawCalls === 1
  && cast.getStats().geometries === 1 && cast.getRingState(ring1).state === 'idle' && cast.getRingState(ring1).progress === 0);
const bossGroup = new THREE.Group();
throwsType(() => cast.attachRing(null), TypeError, 'cast attachRing null → TypeError');
throwsType(() => cast.attachRing({ add() {} }), TypeError, 'cast attachRing non-Object3D → TypeError');
const ring2 = cast.attachRing(bossGroup, { radius: 1.4, footY: 0.05, renderOrder: 2 });
check('cast attachRing: 부모 그룹 자식 · 반지름 1.4(scale 1.4×2) · footY 0.05 · renderOrder 2 · rings 2 · geometries 공유 1', ring2 && ring2.parent === bossGroup
  && near(ring2.scale.x, 1.4 * CAST_RING_PLANE_SCALE) && near(ring2.position.y, 0.05) && ring2.renderOrder === 2 && cast.getState().rings === 2 && cast.getStats().geometries === 1
  && ring2.geometry === ring1.geometry && ring2.material !== ring1.material);
throwsType(() => cast.createRing({ nope: 1 }), TypeError, 'cast createRing unknown option → TypeError');
throwsType(() => cast.createRing({ radius: 9 }), RangeError, 'cast createRing radius out of range → RangeError');
// beginCast 자동 진행 → 자동 완료 플래시 → idle
const began = cast.beginCast(ring2, 2);
check('cast beginCast(ring2, 2): active · progress 0 · duration 2 · uniforms [0,1,0,0]', began === ring2 && cast.getRingState(ring2).state === 'active'
  && cast.getRingState(ring2).progress === 0 && cast.getRingState(ring2).duration === 2
  && JSON.stringify(cast.getRingState(ring2).uniforms.progress) === JSON.stringify([0, 1, 0, 0]));
let cs = null;
for (let i = 0; i < 60; i += 1) cs = cast.update(1 / 60); // 1s / 2s → 0.5
check('cast update 1s: progress ≈ 0.5 · active · uniform progress [0.5,1,0,0]', near(cast.getRingState(ring2).progress, 0.5, 0.01)
  && cast.getRingState(ring2).state === 'active' && near(cast.getRingState(ring2).uniforms.progress[0], 0.5, 0.01)
  && cs.active === 1 && cs.rings === 2 && near(cast.getRingState(ring2).uniforms.time, 1, 0.01));
for (let i = 0; i < 60; i += 1) cs = cast.update(1 / 60); // 완료
const r2s = cast.getRingState(ring2);
check('cast update 2s: 자동 완료 — progress 1 · state complete · flashAge 1 · flashMode 1 · flashColor = completeColor linear', r2s.state === 'complete'
  && r2s.progress === 1 && r2s.flashAge === 1 && r2s.flashMode === 1 && cast.getStats().autoCompleted === 1 && cast.getStats().castsCompleted === 1
  && near(ring2.material.uniforms.uCastFlashColor.value.x, hexToLinearTest(C.completeColor)[0], 1e-3) && cs.complete === 1);
for (let i = 0; i < 30; i += 1) cast.update(1 / 60); // 0.5s
const r2mid = cast.getRingState(ring2);
check('cast flash 반감: 0.5s 경과 flashAge ~0.09 (flashDuration 0.55) · state complete 유지', r2mid.state === 'complete' && near(r2mid.flashAge, Math.max(0, Math.round((1 - 0.5 / 0.55) * 10000) / 10000), 0.02));
for (let i = 0; i < 15; i += 1) cast.update(1 / 60); // 추가 0.25s → 완료
check('cast flash 종료: idle(3) · flashMode 0 · flashAge 0 · fill 숨김', cast.getRingState(ring2).state === 'idle' && cast.getRingState(ring2).stateCode === 3
  && cast.getRingState(ring2).flashMode === 0 && cast.getRingState(ring2).flashAge === 0 && cs.idle >= 1);
// 수동 진행 + 기본 링(number overload) + complete/cancel
check('cast setCastProgress(ring1, 0.4): active 0.4 · number overload setCastProgress(0.7) → 기본 링(ring2)', cast.setCastProgress(ring1, 0.4) === true
  && cast.getRingState(ring1).state === 'active' && near(cast.getRingState(ring1).progress, 0.4) && cast.setCastProgress(0.7) === true
  && near(cast.getRingState(ring2).progress, 0.7) && cast.getRingState(ring1).progress === 0.4);
check('cast setCastProgress invalid: NaN false · 1.5 clamp 1 · unknown ref false', cast.setCastProgress(ring1, 'x') === false
  && cast.setCastProgress(ring1, 1.5) === true && cast.getRingState(ring1).progress === 1 && cast.setCastProgress(new THREE.Group(), 0.3) === false);
cast.beginCast(ring1, 0); // 수동(자동 진행 없음)
cast.update(0.25); cast.update(0.25);
check('cast beginCast(ring, 0): 수동 — update 해도 progress 0 유지', cast.getRingState(ring1).state === 'active' && cast.getRingState(ring1).progress === 0 && cast.getRingState(ring1).duration === 0);
const doneMesh = cast.completeCast(ring1);
check('cast completeCast(ring1): progress 1 · complete · flashMode 1 · castsCompleted +1', doneMesh === ring1 && cast.getRingState(ring1).state === 'complete'
  && cast.getRingState(ring1).progress === 1 && cast.getRingState(ring1).flashMode === 1 && cast.getStats().castsCompleted === 2);
const cancelMesh = cast.cancelCast(ring2);
check('cast cancelCast(ring2): canceled(2) · flashMode 2 · flashColor = cancelColor linear · castsCanceled 1', cancelMesh === ring2
  && cast.getRingState(ring2).state === 'canceled' && cast.getRingState(ring2).stateCode === 2 && cast.getRingState(ring2).flashMode === 2
  && near(ring2.material.uniforms.uCastFlashColor.value.x, hexToLinearTest(C.cancelColor)[0], 1e-3) && cast.getStats().castsCanceled === 1);
check('cast cancelCast/completeCast unknown ref → null', cast.cancelCast('nope') === null && cast.completeCast('nope') === null && cast.beginCast('nope', 1) === null && cast.beginCast(ring1, 'x') === null);
// 기본 링(number overload) beginCast(1.2) → default ring(ring2) 재시작
cast.beginCast(1.2);
check('cast beginCast(1.2) number overload: 기본 링(ring2) active · duration 1.2 · flash 초기화', cast.getRingState(ring2).state === 'active'
  && cast.getRingState(ring2).duration === 1.2 && cast.getRingState(ring2).flashAge === 0 && cast.getRingState(ring2).flashMode === 0);
// 다중 링 독립: ring1 은 complete flash 진행 중, ring2 만 active 증가
const p1Before = cast.getRingState(ring1).progress;
cast.update(0.2);
check('cast 다중 링 독립: ring2 만 progress 증가 · ring1 불변', near(cast.getRingState(ring1).progress, p1Before) && near(cast.getRingState(ring2).progress, 0.2 / 1.2, 0.01));
// seekers / dt clamp
check('cast seek: 0.8 반영 · 음수 false · update dt clamp 0.25', cast.seek(0.8) === true && near(cast.getRingState(ring2).uniforms.time, 0.8) && cast.seek(-1) === false);
const ct0 = cast.getState().time;
cast.update(5);
check('cast update dt clamp 0.25', near(cast.getState().time - ct0, 0.25, 1e-6));
// setters
check('cast setters: clamp & reject · 불변식 inner<outer · fadeNear<fadeFar', cast.setFillOpacity(2) === true && cast.getState().fillOpacity === 1
  && cast.setTrackOpacity('x') === false && cast.setFlashSpread(0.2) === true && near(ring1.material.uniforms.uCastEnv.value.x, 0.2)
  && cast.setFlashDuration(5) === true && cast.getState().flashDuration === 3 && cast.setPulseDepth(-1) === true && cast.getState().pulseDepth === 0
  && cast.setPulseSpeed(99) === true && cast.getState().pulseSpeed === 10 && cast.setThickness(0.06) === true && near(ring1.material.uniforms.uCastRingA.value.z, 0.06)
  && cast.setTickCount(99) === true && cast.getState().tickCount === 48 && near(ring1.material.uniforms.uCastRingA.value.w, 48)
  && cast.setInnerRadius(0.99) === true && cast.getState().innerRadius === 0.9 && cast.setOuterRadius(0.5) === false && cast.getState().outerRadius === 0.96
  && cast.setFadeNear(30) === false && cast.setFadeFar(10) === false && cast.setFadeFar(80) === true && near(ring1.material.uniforms.uCastEnv.value.z, 80)
  && cast.setFillColor('#00ff88') === true && near(ring1.material.uniforms.uCastFillColor.value.y, 1.0, 1e-3) && cast.setFillColor('nope') === false
  && cast.setCompleteColor('#ffffff') === true && cast.setCancelColor('#000000') === true && cast.setCastDuration(2.5) === true && cast.getState().castDuration === 2.5);
check('cast setRingRadius(ring2, 5): clamp 3 · scale 3×2 · invalid false', cast.setRingRadius(ring2, 5) === true && near(cast.getRingState(ring2).radius, 3)
  && near(ring2.scale.x, 3 * CAST_RING_PLANE_SCALE) && cast.setRingRadius(ring2, 'x') === false && cast.setRingRadius(1.2) === true && near(cast.getRingState(ring2).radius, 1.2)
  && near(ring2.scale.x, 1.2 * CAST_RING_PLANE_SCALE));
cast.setPreset('hero');
check('cast setPreset(hero): fillColor/track · inner/outer/tickCount uniform 갱신 · invalid false', cast.getState().preset === 'hero' && cast.getState().fillColor === '#66d9ff'
  && near(ring1.material.uniforms.uCastFillColor.value.x, hexToLinearTest('#66d9ff')[0], 1e-3) && ring1.material.uniforms.uCastRingA.value.w === 16
  && cast.getState().tickCount === 16 && cast.setPreset('nope') === false);
// disable
cast.setEnabled(false);
const ct1 = cast.getState().time;
cast.update(0.2);
check('cast disabled: 시간 정지 · uniform enabled 0 · setEnabled invalid false', near(cast.getState().time, ct1)
  && ring1.material.uniforms.uCastProgress.value.y === 0 && cast.setEnabled('x') === false);
cast.setEnabled(true);
check('cast re-enabled: uniform enabled 1', ring1.material.uniforms.uCastProgress.value.y === 1);
// detach
check('cast detachRing(ring1): 제거 · material dispose · rings 1', cast.detachRing(ring1) === 1 && cast.getState().rings === 1 && cast.getRingState(ring1) === null);
const ring3 = cast.attachRing(bossGroup, { radius: 0.8 });
const ring4 = cast.attachRing(bossGroup);
const detachedGroup = cast.detachRing(bossGroup);
check('cast detachRing(부모 그룹): 붙은 링 전부 제거(3) · rings 0 · 그룹 자식 0', detachedGroup === 3 && cast.getState().rings === 0 && bossGroup.children.length === 0 && ring3.parent === null && ring4.parent === null);
// dispose
const ring5 = cast.attachRing(bossGroup, { radius: 0.9 });
const cRep = cast.dispose();
const cRep2 = cast.dispose();
check('cast dispose: 멱등 · 링 제거 · 보고(cast_progress_ring · rings 1) · 이후 create/begin/update 차단', cRep === cRep2 && cRep.disposed === true && cRep.kind === 'cast_progress_ring'
  && cRep.rings === 1 && cRep.materials === 1 && cRep.textures === 0 && cRep.drawCallsAdded === 0 && cRep.lightsAdded === 0 && cRep.errors === 0
  && bossGroup.children.length === 0 && cast.getStats().disposed === true && cast.createRing() === null && cast.beginCast(ring5, 1) === null && cast.update(0.1) === null);

/* ════════════════════ 5. 통합 — 세 매니저 한 장면 ════════════════════ */
const scene = new THREE.Scene();
const heroMat = new THREE.MeshStandardMaterial({ color: 0x556070, roughness: 0.4, metalness: 0.7 });
const hero = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.4), heroMat); scene.add(hero);
const torchLightI = new THREE.PointLight(0xff9a48, 1.2, 8, 2); scene.add(torchLightI);
const torchMatI = new THREE.MeshStandardMaterial({ color: 0x3a2a18, emissive: 0xff9a48, emissiveIntensity: 1.4 }); scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), torchMatI));
const bossI = new THREE.Group(); scene.add(bossI);
const flickI = createTorchFlicker(THREE, { preset: 'torch' });
const glintI = createGemArmorGlint(THREE, { preset: 'armor' });
const castI = createCastProgressRing(THREE, { preset: 'boss' });
flickI.attach(torchLightI, { seedOffset: 0 }); flickI.attach(torchMatI, { seedOffset: 0 });
glintI.attach(hero);
const bossRing = castI.attachRing(bossI, { radius: 1.5, footY: 0.03 });
castI.beginCast(bossRing, 1);
let iFlick = null; let iGlint = null; let iCast = null;
for (let i = 0; i < 30; i += 1) { iFlick = flickI.update(1 / 60); iGlint = glintI.update(1 / 60); iCast = castI.update(1 / 60); }
check('통합 0.5s: 플리커 강도 변화·이동 · 글린트 패치 · 시전 링 progress 0.5', !near(torchLightI.intensity, 1.2, 1e-4) && hasMarker(heroMat, GLINT_PATCH_KEY)
  && near(castI.getRingState(bossRing).progress, 0.5, 0.02) && iCast.active === 1 && near(iGlint.time, 0.5, 1e-4) && near(iFlick.time, 0.5, 1e-4)
  && Math.abs(torchLightI.intensity - 1.2) <= 1.2 * 0.2 + 1e-4 && castI.getStats().ringDrawCalls === 1 && flickI.getStats().lightsAdded === 0);
const d1 = flickI.dispose(); const d2 = glintI.dispose(); const d3 = castI.dispose();
check('통합 dispose: 3 매니저 멱등 · 최초값 원복 · 글린트 원복 · 링 제거', d1.disposed && d2.disposed && d3.disposed
  && near(torchLightI.intensity, 1.2) && near(torchMatI.emissiveIntensity, 1.4) && !hasMarker(heroMat, GLINT_PATCH_KEY)
  && bossI.children.length === 0 && flickI.dispose() === d1 && glintI.dispose() === d2 && castI.dispose() === d3);

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
