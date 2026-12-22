// test_darkchoco_v49_part18.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.16 (차기 18탄)
//   「눈/모래/화산재 상향 법선 덮임 오버레이 · 대쉬 림 잔상 풀 · 전투 맥동 비네트」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part18.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0)
//  · ① SnowSandSlopeOverlayV49 — 프리셋(snow/sand/ash) · 옵션 fail-closed · 해시/노이즈/CPU 미러 · 버텍스·프래그먼트 주입 ·
//       실 r147 ShaderLib standard/physical onBeforeCompile(uniform 5 · 훅 체이닝 · 캐시 키 · basic 스킵 · 원복) · 세터/프리셋 · dispose 멱등
//  · ② HeroDashAfterimageV49 — 프리셋(dash/dodge/charge) · 옵션 fail-closed · CPU 미러 · CapsuleGeometry 풀(최대 4단) ·
//       trigger(Object3D/배열/객체) · 슬롯 수명·회수·재사용(GC 0) · clear/attach/detach · 세터/프리셋 · dispose 멱등
//  · ③ CombatPulseVignetteV49 — 프리셋(standard/cinematic/hardcore) · 옵션 fail-closed · CPU 미러(중앙 alpha 0) ·
//       전체화면 쿼드 1패스 · pulse(피격)·setHealth(<30%)·setBossMode · render(autoClear 보존) · 세터/프리셋 · dispose 멱등
//  · 통합: 세 매니저를 한 장면에서 함께 구동 + dispose 멱등 + 최초값 원복
//  · BLOCK_META / BUDGET_META 통합 편의 메타
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  SLOPE_PRESETS, SLOPE_DEFAULTS, SLOPE_RANGES, SLOPE_OPTION_KEYS, SLOPE_UNIFORM_NAMES, SLOPE_SHADER_SOURCES,
  SLOPE_PATCH_KEY, SLOPE_PROGRAM_KEY,
  normalizeSlopeOverlayOptions, injectSlopeVertex, injectSlopeFragment, snowHashCPU, snowNoiseCPU, snowSampleCPU,
  createSlopeOverlay, SnowSandSlopeOverlayV49,
  AFTERIMAGE_PRESETS, AFTERIMAGE_DEFAULTS, AFTERIMAGE_RANGES, AFTERIMAGE_OPTION_KEYS, AFTERIMAGE_UNIFORM_NAMES,
  AFTERIMAGE_PROGRAM_KEY, AFTERIMAGE_VERTEX_SHADER, AFTERIMAGE_FRAGMENT_SHADER, AFTERIMAGE_SHADER_SOURCES,
  normalizeAfterimageOptions, afterimageSampleCPU, createDashAfterimage, HeroDashAfterimageV49,
  VIGNETTE_PRESETS, VIGNETTE_DEFAULTS, VIGNETTE_RANGES, VIGNETTE_OPTION_KEYS, VIGNETTE_UNIFORM_NAMES, VIGNETTE_PROGRAM_KEY,
  VIGNETTE_MODES, VIGNETTE_VERTEX_SHADER, VIGNETTE_FRAGMENT_SHADER, VIGNETTE_SHADER_SOURCES,
  normalizeCombatVignetteOptions, vignetteSampleCPU, createCombatVignette, CombatPulseVignetteV49,
} from '../src/dungeon/darkchoco_snow_afterimage_vignette_v49.js';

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
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_snow_afterimage_vignette_v49.js', import.meta.url), 'utf8');
const hasMarker = (m, key) => String(m.customProgramCacheKey() || '').indexOf(key || 'v49_') >= 0;
const stdShader = () => ({ vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} });
const physShader = () => ({ vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} });
function hexToLinearTest(hex) {
  const n = parseInt(hex.slice(1), 16);
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [s2l(((n >> 16) & 255) / 255), s2l(((n >> 8) & 255) / 255), s2l((n & 255) / 255)];
}

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no addEventListener / requestAnimationFrame / setTimeout / Date.now / performance.now', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_snow_afterimage_vignette_v49' && MODULE_VERSION === '49.16.0');
check('default export carries all three builders + handles + mirrors', V49
  && V49.createSlopeOverlay === createSlopeOverlay && V49.createDashAfterimage === createDashAfterimage && V49.createCombatVignette === createCombatVignette
  && V49.SnowSandSlopeOverlayV49 === SnowSandSlopeOverlayV49 && V49.HeroDashAfterimageV49 === HeroDashAfterimageV49 && V49.CombatPulseVignetteV49 === CombatPulseVignetteV49
  && V49.snowSampleCPU === snowSampleCPU && V49.snowHashCPU === snowHashCPU && V49.snowNoiseCPU === snowNoiseCPU
  && V49.afterimageSampleCPU === afterimageSampleCPU && V49.vignetteSampleCPU === vignetteSampleCPU
  && V49.injectSlopeVertex === injectSlopeVertex && V49.injectSlopeFragment === injectSlopeFragment
  && V49.BLOCK_META === BLOCK_META && V49.BUDGET_META === BUDGET_META
  && V49.SLOPE_SHADER_SOURCES === SLOPE_SHADER_SOURCES && V49.AFTERIMAGE_FRAGMENT_SHADER === AFTERIMAGE_FRAGMENT_SHADER
  && V49.VIGNETTE_FRAGMENT_SHADER === VIGNETTE_FRAGMENT_SHADER);
check('brief name handles exist & wired', ['SnowSandSlopeOverlayV49', 'HeroDashAfterimageV49', 'CombatPulseVignetteV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && V49[k].id === k));
check('SnowSandSlopeOverlayV49 handle', SnowSandSlopeOverlayV49.create === createSlopeOverlay && SnowSandSlopeOverlayV49.presets === SLOPE_PRESETS
  && SnowSandSlopeOverlayV49.defaults === SLOPE_DEFAULTS && SnowSandSlopeOverlayV49.ranges === SLOPE_RANGES
  && SnowSandSlopeOverlayV49.optionKeys === SLOPE_OPTION_KEYS && SnowSandSlopeOverlayV49.uniformNames === SLOPE_UNIFORM_NAMES
  && SnowSandSlopeOverlayV49.shaderSources === SLOPE_SHADER_SOURCES && SnowSandSlopeOverlayV49.patchKey === SLOPE_PATCH_KEY
  && SnowSandSlopeOverlayV49.programKey === SLOPE_PROGRAM_KEY);
check('HeroDashAfterimageV49 handle', HeroDashAfterimageV49.create === createDashAfterimage && HeroDashAfterimageV49.presets === AFTERIMAGE_PRESETS
  && HeroDashAfterimageV49.defaults === AFTERIMAGE_DEFAULTS && HeroDashAfterimageV49.ranges === AFTERIMAGE_RANGES
  && HeroDashAfterimageV49.optionKeys === AFTERIMAGE_OPTION_KEYS && HeroDashAfterimageV49.uniformNames === AFTERIMAGE_UNIFORM_NAMES
  && HeroDashAfterimageV49.vertexShader === AFTERIMAGE_VERTEX_SHADER && HeroDashAfterimageV49.fragmentShader === AFTERIMAGE_FRAGMENT_SHADER
  && HeroDashAfterimageV49.shaderSources === AFTERIMAGE_SHADER_SOURCES && HeroDashAfterimageV49.programKey === AFTERIMAGE_PROGRAM_KEY);
check('CombatPulseVignetteV49 handle', CombatPulseVignetteV49.create === createCombatVignette && CombatPulseVignetteV49.presets === VIGNETTE_PRESETS
  && CombatPulseVignetteV49.defaults === VIGNETTE_DEFAULTS && CombatPulseVignetteV49.ranges === VIGNETTE_RANGES
  && CombatPulseVignetteV49.optionKeys === VIGNETTE_OPTION_KEYS && CombatPulseVignetteV49.uniformNames === VIGNETTE_UNIFORM_NAMES
  && CombatPulseVignetteV49.modes === VIGNETTE_MODES && CombatPulseVignetteV49.vertexShader === VIGNETTE_VERTEX_SHADER
  && CombatPulseVignetteV49.fragmentShader === VIGNETTE_FRAGMENT_SHADER && CombatPulseVignetteV49.shaderSources === VIGNETTE_SHADER_SOURCES
  && CombatPulseVignetteV49.programKey === VIGNETTE_PROGRAM_KEY);
check('constants deeply frozen', isFrozenDeep(SLOPE_PRESETS) && isFrozenDeep(SLOPE_DEFAULTS) && isFrozenDeep(SLOPE_RANGES)
  && isFrozenDeep(SLOPE_OPTION_KEYS) && isFrozenDeep(SLOPE_UNIFORM_NAMES) && isFrozenDeep(SLOPE_SHADER_SOURCES)
  && isFrozenDeep(AFTERIMAGE_PRESETS) && isFrozenDeep(AFTERIMAGE_DEFAULTS) && isFrozenDeep(AFTERIMAGE_RANGES)
  && isFrozenDeep(AFTERIMAGE_OPTION_KEYS) && isFrozenDeep(AFTERIMAGE_UNIFORM_NAMES) && isFrozenDeep(AFTERIMAGE_SHADER_SOURCES)
  && isFrozenDeep(VIGNETTE_PRESETS) && isFrozenDeep(VIGNETTE_DEFAULTS) && isFrozenDeep(VIGNETTE_RANGES)
  && isFrozenDeep(VIGNETTE_OPTION_KEYS) && isFrozenDeep(VIGNETTE_UNIFORM_NAMES) && isFrozenDeep(VIGNETTE_MODES) && isFrozenDeep(VIGNETTE_SHADER_SOURCES));
check('BLOCK_META: lifecycle · deps [] · frozen', Object.isFrozen(BLOCK_META) && BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION
  && BLOCK_META.kind === 'lifecycle' && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps.length === 0 && Object.isFrozen(BLOCK_META.deps));
check('BUDGET_META: texture 0 · renderTargets 0 · extraLights 0 · overlay 0dc · ghost 1dc · vignette 1dc · maxGhosts 4 · frozen', Object.isFrozen(BUDGET_META)
  && BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargets === 0 && BUDGET_META.extraLights === 0
  && BUDGET_META.drawCallsAddedPerSlopeOverlay === 0 && BUDGET_META.drawCallsAddedPerAfterimageGhost === 1
  && BUDGET_META.drawCallsAddedPerVignette === 1 && BUDGET_META.maxAfterimageGhosts === 4);
check('slope: uniform 5 · 앵커 8 · 상향 법선 dot(up) 마스크 · diffuse/roughness/metalness/emissive 패치 · patchKey', SLOPE_UNIFORM_NAMES.length === 5
  && SLOPE_UNIFORM_NAMES.join(',') === 'uSnowTime,uSnowA,uSnowB,uSnowC,uSnowColor'
  && SLOPE_SHADER_SOURCES.vertexAnchorPars === '#include <common>' && SLOPE_SHADER_SOURCES.vertexAnchorNormal === '#include <beginnormal_vertex>'
  && SLOPE_SHADER_SOURCES.vertexAnchorWorld === '#include <begin_vertex>' && SLOPE_SHADER_SOURCES.fragmentAnchorPars === '#include <common>'
  && SLOPE_SHADER_SOURCES.fragmentAnchorBody === '#include <map_fragment>' && SLOPE_SHADER_SOURCES.fragmentAnchorRoughness === '#include <roughnessmap_fragment>'
  && SLOPE_SHADER_SOURCES.fragmentAnchorMetalness === '#include <metalnessmap_fragment>' && SLOPE_SHADER_SOURCES.fragmentAnchorEmissive === '#include <emissivemap_fragment>'
  && SLOPE_SHADER_SOURCES.vertexBodyNormal.indexOf('objectNormal') >= 0 && SLOPE_SHADER_SOURCES.vertexBodyNormal.indexOf('modelMatrix') >= 0
  && SLOPE_SHADER_SOURCES.fragmentBody.indexOf('normalize( v49SnowNormal ).y') >= 0 && SLOPE_SHADER_SOURCES.fragmentBody.indexOf('smoothstep(') >= 0
  && SLOPE_SHADER_SOURCES.fragmentBody.indexOf('diffuseColor.rgb = mix(') >= 0 && SLOPE_SHADER_SOURCES.fragmentBody.indexOf('exp(') < 0
  && SLOPE_SHADER_SOURCES.fragmentRoughness.indexOf('roughnessFactor = mix(') >= 0 && SLOPE_SHADER_SOURCES.fragmentMetalness.indexOf('metalnessFactor = mix(') >= 0
  && SLOPE_SHADER_SOURCES.fragmentEmissive.indexOf('totalEmissiveRadiance +=') >= 0
  && SLOPE_PATCH_KEY === 'v49_slope_overlay_v1' && SLOPE_PROGRAM_KEY === 'v49-snow-slope-overlay-1');
check('afterimage: uniform 5 · 프레넬 림 · fade pow · additive/depthWrite false · discard · programKey', AFTERIMAGE_UNIFORM_NAMES.length === 5
  && AFTERIMAGE_UNIFORM_NAMES.join(',') === 'uGhostAge,uGhostA,uGhostB,uGhostColor,uGhostRimColor'
  && AFTERIMAGE_VERTEX_SHADER.indexOf('vGhostWorld') >= 0 && AFTERIMAGE_VERTEX_SHADER.indexOf('vGhostNormal') >= 0
  && AFTERIMAGE_VERTEX_SHADER.indexOf('cameraPosition') >= 0
  && AFTERIMAGE_FRAGMENT_SHADER.indexOf('dot( v49Gn, v49Gv )') >= 0 && AFTERIMAGE_FRAGMENT_SHADER.indexOf('pow( 1.0 - clamp(') >= 0
  && AFTERIMAGE_FRAGMENT_SHADER.indexOf('pow( clamp( 1.0 - uGhostAge, 0.0, 1.0 ),') >= 0 && AFTERIMAGE_FRAGMENT_SHADER.indexOf('discard') >= 0
  && AFTERIMAGE_FRAGMENT_SHADER.indexOf('uGhostRimColor') >= 0 && AFTERIMAGE_PROGRAM_KEY === 'v49-dash-afterimage-1');
check('vignette: uniform 6 · 중앙 alpha 0(innerRadius smoothstep) · 심박 lub/dub · 피격 sin(34) · 보스 breath · NormalBlending · programKey', VIGNETTE_UNIFORM_NAMES.length === 6
  && VIGNETTE_UNIFORM_NAMES.join(',') === 'uVigTime,uVigA,uVigB,uVigC,uVigColor,uVigDark'
  && VIGNETTE_MODES.join(',') === 'hit,lowHealth,boss'
  && VIGNETTE_VERTEX_SHADER.indexOf('gl_Position = vec4( position.xy, 0.0, 1.0 )') >= 0
  && VIGNETTE_FRAGMENT_SHADER.indexOf('smoothstep( uVigA.x, max( uVigA.y, uVigA.x + 0.001 ), v49Vd )') >= 0
  && VIGNETTE_FRAGMENT_SHADER.indexOf('exp( -90.0 *') >= 0 && VIGNETTE_FRAGMENT_SHADER.indexOf('exp( -160.0 *') >= 0
  && VIGNETTE_FRAGMENT_SHADER.indexOf('sin( uVigTime * 34.0 )') >= 0 && VIGNETTE_FRAGMENT_SHADER.indexOf('uVigC.z') >= 0
  && VIGNETTE_FRAGMENT_SHADER.indexOf('discard') >= 0 && VIGNETTE_FRAGMENT_SHADER.indexOf('uVigB.w') >= 0
  && VIGNETTE_PROGRAM_KEY === 'v49-combat-vignette-1');

/* ════════════════════ 2. ① SnowSandSlopeOverlayV49 ════════════════════ */
const S0 = normalizeSlopeOverlayOptions();
check('slope defaults snow: coverage 0.82 · softness 0.16 · amount 0.92 · noiseScale 0.55 · drift 0.35 · sparkle 0.35 · grain 0.6 · #eef4ff', S0.preset === 'snow'
  && S0.coverage === 0.82 && S0.softness === 0.16 && S0.amount === 0.92 && S0.noiseScale === 0.55 && S0.driftSpeed === 0.35
  && S0.sparkle === 0.35 && S0.grain === 0.6 && S0.color === '#eef4ff' && S0.seed === 0 && S0.name === 'v49_slope_overlay');
check('slope presets: snow 최대 coverage · sand 최소 noiseScale · ash 최대 grain · colors', SLOPE_PRESETS.snow.coverage > SLOPE_PRESETS.ash.coverage
  && SLOPE_PRESETS.ash.coverage > SLOPE_PRESETS.sand.coverage && SLOPE_PRESETS.sand.noiseScale < SLOPE_PRESETS.ash.noiseScale
  && SLOPE_PRESETS.ash.grain > SLOPE_PRESETS.snow.grain && SLOPE_PRESETS.snow.color === '#eef4ff'
  && SLOPE_PRESETS.sand.color === '#e2c184' && SLOPE_PRESETS.ash.color === '#7b746c');
check('slope options: null → defaults & frozen · override', normalizeSlopeOverlayOptions(null).preset === 'snow' && Object.isFrozen(normalizeSlopeOverlayOptions())
  && normalizeSlopeOverlayOptions({ preset: 'ash', coverage: 0.9, seed: 2.5 }).coverage === 0.9
  && normalizeSlopeOverlayOptions({ preset: 'sand' }).color === '#e2c184' && normalizeSlopeOverlayOptions({ preset: 'ash', seed: 2.5 }).seed === 2.5);
throwsType(() => normalizeSlopeOverlayOptions([]), TypeError, 'slope options array → TypeError');
throwsType(() => normalizeSlopeOverlayOptions({ nope: 1 }), TypeError, 'slope unknown option → TypeError');
throwsType(() => normalizeSlopeOverlayOptions({ preset: 'moss' }), TypeError, 'slope unknown preset → TypeError');
throwsType(() => normalizeSlopeOverlayOptions({ coverage: 'big' }), TypeError, 'slope coverage string → TypeError');
throwsType(() => normalizeSlopeOverlayOptions({ coverage: 1.5 }), RangeError, 'slope coverage out of range → RangeError');
throwsType(() => normalizeSlopeOverlayOptions({ softness: 0 }), RangeError, 'slope softness out of range → RangeError');
throwsType(() => normalizeSlopeOverlayOptions({ amount: 3 }), RangeError, 'slope amount out of range → RangeError');
throwsType(() => normalizeSlopeOverlayOptions({ noiseScale: 0.001 }), RangeError, 'slope noiseScale out of range → RangeError');
throwsType(() => normalizeSlopeOverlayOptions({ driftSpeed: -1 }), RangeError, 'slope driftSpeed out of range → RangeError');
throwsType(() => normalizeSlopeOverlayOptions({ sparkle: 9 }), RangeError, 'slope sparkle out of range → RangeError');
throwsType(() => normalizeSlopeOverlayOptions({ color: 'white' }), TypeError, 'slope color hex 아님 → TypeError');

check('snowHashCPU: 0..1 · 결정론 · 입력 따라 분산', (() => {
  const a = snowHashCPU(3.2, 1.7); const b = snowHashCPU(3.2, 1.7); const c = snowHashCPU(4.2, 1.7); const d = snowHashCPU(3.2, 2.7);
  return a >= 0 && a < 1 && a === b && a !== c && a !== d;
})());
check('snowNoiseCPU: 0..1 · 결정론 · 정수 격자에서 해시 일치 · 연속 보간', (() => {
  const n0 = snowNoiseCPU(0, 0); const h0 = snowHashCPU(0, 0);
  const mid = snowNoiseCPU(0.5, 0.5); const a = snowNoiseCPU(1.25, 2.5); const b = snowNoiseCPU(1.25, 2.5);
  return near(n0, h0, 1e-12) && mid >= 0 && mid <= 1 && a === b && a >= 0 && a <= 1;
})());

check('snowSampleCPU: 공식 1:1 미러 · 동결 · 결정론 · 윗면(up 1) 덮임 > 0', (() => {
  const t = 0.6; const wx = 1.2; const wz = -0.7;
  const o = S0;
  const px = wx * o.noiseScale + o.seed + o.driftSpeed * t * 0.11;
  const pz = wz * o.noiseScale + o.seed + o.driftSpeed * t * 0.07;
  const n1 = snowNoiseCPU(px, pz);
  const n2 = snowNoiseCPU(px * 2.37 + 13.1 - o.driftSpeed * t * 0.17, pz * 2.37 + 7.7 - o.driftSpeed * t * 0.13);
  const patch = clamp((n1 + (n2 - n1) * o.grain * 0.55) * 1.12, 0, 1);
  const thr = 1 - o.coverage * 0.55;
  const edge = sstep(thr - o.softness, Math.min(1, thr + o.softness), 1);
  const pm = sstep(0.3, 0.78, patch);
  const cover = clamp(edge * (0.42 + (1 - 0.42) * pm) * o.amount, 0, 1);
  const s = snowSampleCPU([0, 1, 0], [wx, 3, wz], t, o);
  return Object.isFrozen(s) && s.up === 1 && near(s.patch, Math.round(patch * 10000) / 10000, 1e-4)
    && near(s.n1, Math.round(n1 * 10000) / 10000, 1e-4) && near(s.n2, Math.round(n2 * 10000) / 10000, 1e-4)
    && near(s.cover, Math.round(cover * 10000) / 10000, 1e-4) && s.cover > 0 && s.cover <= 1
    && JSON.stringify(s) === JSON.stringify(snowSampleCPU([0, 1, 0], [wx, 3, wz], t, o));
})());
check('snowSampleCPU: 수직 벽(up 0) · 아랫면(up 0) → cover 0 · 45° 미끄러운 면(up 0.45) 중간값 · 중앙 눈(up 1) 최대', (() => {
  const wall = snowSampleCPU([1, 0, 0], [0, 0, 0], 0.5, S0);
  const down = snowSampleCPU([0, -1, 0], [0, 0, 0], 0.5, S0);
  const slope = snowSampleCPU([0, 0.45, 0.893], [0, 0, 0], 0.5, S0);
  const top = snowSampleCPU([0, 1, 0], [0, 0, 0], 0.5, S0);
  return wall.cover === 0 && down.cover === 0 && slope.cover > 0 && slope.cover < top.cover && top.cover > 0.3;
})());
check('snowSampleCPU: 시간·시드로 패치 변화 · amount 0 → 0 · enabled false → 0 · 옵션 객체 입력', (() => {
  const a = snowSampleCPU({ x: 0, y: 1, z: 0 }, { x: 2.2, z: 1.1 }, 0.2, S0);
  const b = snowSampleCPU({ x: 0, y: 1, z: 0 }, { x: 2.2, z: 1.1 }, 1.4, S0);
  const c = snowSampleCPU([0, 1, 0], [2.2, 0, 1.1], 0.2, S0, 7.5);
  const z0 = snowSampleCPU([0, 1, 0], [2.2, 0, 1.1], 0.2, normalizeSlopeOverlayOptions({ amount: 0 }));
  const off = snowSampleCPU([0, 1, 0], [2.2, 0, 1.1], 0.2, Object.assign({}, S0, { enabled: false }));
  return (a.patch !== b.patch || a.n2 !== b.n2) && a.patch !== c.patch && z0.cover === 0 && off.cover === 0 && a.emissive >= 0;
})());

/* injectSlopeVertex / injectSlopeFragment */
const injSV = injectSlopeVertex(THREE.ShaderLib.standard.vertexShader);
check('injectSlopeVertex(standard): common 뒤 varying · beginnormal_vertex 뒤 월드 법선 · begin_vertex 뒤 월드 좌표 · 멱등', injSV.indexOf('#include <common>\nvarying vec3 v49SnowWorld;\nvarying vec3 v49SnowNormal;') >= 0
  && injSV.indexOf('#include <beginnormal_vertex>\nv49SnowNormal = normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz );') >= 0
  && injSV.indexOf('#include <begin_vertex>\nv49SnowWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;') >= 0
  && injSV.split('v49SnowWorld').length - 1 === 2 && injSV.split('v49SnowNormal').length - 1 === 2 && injectSlopeVertex(injSV) === injSV);
check('injectSlopeVertex(physical) ok', injectSlopeVertex(THREE.ShaderLib.physical.vertexShader).indexOf('v49SnowNormal = normalize(') >= 0);
throwsType(() => injectSlopeVertex(''), TypeError, 'injectSlopeVertex empty → TypeError');
throwsType(() => injectSlopeVertex('void main() {}'), Error, 'injectSlopeVertex anchors 없음 → Error');
const injSF = injectSlopeFragment(THREE.ShaderLib.standard.fragmentShader);
check('injectSlopeFragment(standard): common 뒤 uniform 5+노이즈 · map 뒤 상향 법선 덮임 · roughness/metalness · emissive 반짝임 · 멱등', injSF.indexOf('#include <common>\nuniform float uSnowTime;') >= 0
  && injSF.indexOf('uniform vec4 uSnowA;') >= 0 && injSF.indexOf('uniform vec4 uSnowB;') >= 0 && injSF.indexOf('uniform vec4 uSnowC;') >= 0
  && injSF.indexOf('uniform vec4 uSnowColor;') >= 0 && injSF.indexOf('float v49SnowHash( vec2 p )') >= 0 && injSF.indexOf('float v49SnowNoise( vec2 p )') >= 0
  && injSF.indexOf('#include <map_fragment>\nfloat v49SnowUp = clamp( normalize( v49SnowNormal ).y, 0.0, 1.0 );') >= 0
  && injSF.indexOf('diffuseColor.rgb = mix( diffuseColor.rgb, uSnowColor.rgb') >= 0
  && injSF.indexOf('#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.93, v49SnowCover );') >= 0
  && injSF.indexOf('#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, 0.0, v49SnowCover );') >= 0
  && injSF.indexOf('#include <emissivemap_fragment>\n{') >= 0 && injSF.indexOf('totalEmissiveRadiance += uSnowColor.rgb * v49SnowSp') >= 0
  && injSF.indexOf('exp(') < 0 && injectSlopeFragment(injSF) === injSF);
check('injectSlopeFragment(physical) ok', injectSlopeFragment(THREE.ShaderLib.physical.fragmentShader).indexOf('uSnowColor') >= 0);
throwsType(() => injectSlopeFragment(''), TypeError, 'injectSlopeFragment empty → TypeError');
throwsType(() => injectSlopeFragment('void main() {}'), Error, 'injectSlopeFragment anchors 없음 → Error');

/* createSlopeOverlay with real r147 */
const overlay = createSlopeOverlay(THREE, { preset: 'snow' });
const ovState0 = overlay.getState();
check('slope init: snow · enabled · targets 0 · mappedUniforms 5 · textures 0 · drawCallsAdded 0 · lights 0 · geometries 0 · meshes 0', ovState0.preset === 'snow'
  && ovState0.enabled === true && ovState0.targets === 0 && overlay.getStats().mappedUniforms === 5 && overlay.getStats().textures === 0
  && overlay.getStats().drawCallsAdded === 0 && overlay.getStats().lightsAdded === 0 && overlay.getStats().geometries === 0
  && overlay.getStats().meshesAdded === 0 && overlay.getStats().textureMemoryMB === 0);
const ovOrigOB = THREE.MeshStandardMaterial.prototype.onBeforeCompile;
const rockMat = new THREE.MeshStandardMaterial({ color: 0x4a5266, roughness: 0.8, metalness: 0.05 });
const rockCtrl = new THREE.MeshStandardMaterial({ color: 0x4a5266, roughness: 0.8, metalness: 0.05 });
const rockPhys = new THREE.MeshPhysicalMaterial({ color: 0x556070, roughness: 0.5, metalness: 0.1, clearcoat: 0.3 });
const rockBasic = new THREE.MeshBasicMaterial({ color: 0x223344 });
check('slope attach: standard 1 · 중복 0 · physical 1 · basic 스킵 · 대조군 불변 · 마커', overlay.attach(rockMat) === 1 && overlay.attach(rockMat) === 0
  && overlay.attach(rockPhys) === 1 && overlay.attach(rockBasic) === 0 && overlay.getStats().attachedMaterials === 2
  && hasMarker(rockMat, SLOPE_PATCH_KEY) && hasMarker(rockPhys, SLOPE_PATCH_KEY)
  && !hasMarker(rockCtrl, SLOPE_PATCH_KEY) && !hasMarker(rockBasic, SLOPE_PATCH_KEY));
const shSStd = stdShader();
rockMat.onBeforeCompile(shSStd);
check('slope onBeforeCompile(standard): vertex 월드 법선+좌표 · fragment uniform 5 공유 · 알베도/러프/메탈/emissive 패치', shSStd.vertexShader.indexOf('v49SnowNormal = normalize(') >= 0
  && shSStd.vertexShader.indexOf('v49SnowWorld = ( modelMatrix') >= 0 && shSStd.fragmentShader.indexOf('uSnowA') >= 0
  && shSStd.fragmentShader.indexOf('diffuseColor.rgb = mix( diffuseColor.rgb, uSnowColor.rgb') >= 0
  && shSStd.fragmentShader.indexOf('roughnessFactor = mix( roughnessFactor, 0.93, v49SnowCover )') >= 0
  && shSStd.fragmentShader.indexOf('totalEmissiveRadiance += uSnowColor.rgb') >= 0
  && shSStd.uniforms.uSnowTime === overlay.uniforms.uSnowTime && shSStd.uniforms.uSnowA === overlay.uniforms.uSnowA
  && shSStd.uniforms.uSnowB === overlay.uniforms.uSnowB && shSStd.uniforms.uSnowC === overlay.uniforms.uSnowC
  && shSStd.uniforms.uSnowColor === overlay.uniforms.uSnowColor && overlay.getStats().compiled >= 1);
const shSStd2 = stdShader();
rockMat.onBeforeCompile(shSStd2);
check('slope onBeforeCompile 멱등 (두 번 호출 중복 주입 없음)', shSStd2.fragmentShader === shSStd.fragmentShader && shSStd2.vertexShader === shSStd.vertexShader
  && shSStd2.fragmentShader.split('v49SnowUp').length - 1 === shSStd.fragmentShader.split('v49SnowUp').length - 1);
const shSPhys = physShader();
rockPhys.onBeforeCompile(shSPhys);
check('slope onBeforeCompile(physical) · uniform 값(snow) · 색 선형 · roughness/metalness 패치', shSPhys.fragmentShader.indexOf('v49SnowNoise') >= 0
  && shSPhys.vertexShader.indexOf('v49SnowWorld') >= 0 && shSPhys.fragmentShader.indexOf('roughnessFactor = mix( roughnessFactor, 0.93') >= 0
  && shSPhys.fragmentShader.indexOf('metalnessFactor = mix( metalnessFactor, 0.0') >= 0
  && near(overlay.uniforms.uSnowA.value.x, 0.82, 1e-6) && near(overlay.uniforms.uSnowA.value.y, 0.16, 1e-6)
  && near(overlay.uniforms.uSnowA.value.z, 0.92, 1e-6) && near(overlay.uniforms.uSnowA.value.w, 0.55, 1e-6)
  && near(overlay.uniforms.uSnowB.value.x, 0.35, 1e-6) && near(overlay.uniforms.uSnowB.value.y, 0.35, 1e-6)
  && near(overlay.uniforms.uSnowB.value.z, 0.6, 1e-6) && overlay.uniforms.uSnowB.value.w === 1
  && overlay.uniforms.uSnowC.value.x === 0 && near(overlay.uniforms.uSnowColor.value.x, hexToLinearTest('#eef4ff')[0], 1e-3));
// 훅 체이닝
let sChained = 0;
const sChainMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
sChainMat.onBeforeCompile = function origSnowHook(sh) { sChained += 1; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n// snowOrigHook'); };
const sChainOrigKey = sChainMat.customProgramCacheKey;
overlay.attach(sChainMat);
const shSChain = stdShader();
sChainMat.onBeforeCompile(shSChain);
check('slope 훅 체이닝: 이전 훅 호출 보존 · 두 주입 모두 존재 · 캐시 키 원본+마커', sChained === 1 && shSChain.fragmentShader.indexOf('// snowOrigHook') >= 0
  && shSChain.fragmentShader.indexOf('uSnowA') >= 0 && hasMarker(sChainMat, SLOPE_PATCH_KEY)
  && sChainMat.customProgramCacheKey() === (typeof sChainOrigKey === 'function' ? sChainOrigKey.call(sChainMat) : '') + '|' + SLOPE_PATCH_KEY);
check('slope detach: 원복 · chain 원복 · 대조군 미패치', overlay.detach(sChainMat) === 1 && overlay.detach(rockMat) === 1 && rockMat.onBeforeCompile === ovOrigOB
  && rockMat.customProgramCacheKey === THREE.MeshStandardMaterial.prototype.customProgramCacheKey && !hasMarker(rockMat, SLOPE_PATCH_KEY)
  && overlay.getState().targets === 1);
overlay.attach(rockMat);
// update / seek
let osnap = null;
for (let i = 0; i < 30; i += 1) osnap = overlay.update(1 / 60);
check('slope update: time 0.5 · uniform time 반영 · sample0 CPU 일치', near(osnap.time, 0.5, 1e-4) && near(overlay.uniforms.uSnowTime.value, 0.5)
  && near(osnap.sample0.cover, snowSampleCPU([0, 1, 0], [0, 0, 0], 0.5, S0).cover, 1e-4));
check('slope seek: 1.25 반영 · 음수/문자열 false', overlay.seek(1.25) === true && near(overlay.uniforms.uSnowTime.value, 1.25)
  && overlay.seek(-1) === false && overlay.seek('x') === false);
const otBefore = overlay.getState().time;
overlay.update(9);
check('slope update dt clamp 0.25 · 비유한 dt 안전', near(overlay.getState().time - otBefore, 0.25, 1e-6) && overlay.update('x') !== null
  && near(overlay.getState().time, otBefore + 0.25, 1e-6));
// setters
check('slope setters: clamp & reject', overlay.setCoverage(9) === true && overlay.uniforms.uSnowA.value.x === 1
  && overlay.setCoverage('x') === false && overlay.setSoftness(0) === true && overlay.uniforms.uSnowA.value.y === SLOPE_RANGES.softness[0]
  && overlay.setAmount(99) === true && overlay.uniforms.uSnowA.value.z === SLOPE_RANGES.amount[1]
  && overlay.setNoiseScale(99) === true && overlay.uniforms.uSnowA.value.w === SLOPE_RANGES.noiseScale[1]
  && overlay.setDriftSpeed(99) === true && overlay.uniforms.uSnowB.value.x === SLOPE_RANGES.driftSpeed[1]
  && overlay.setSparkle(99) === true && overlay.uniforms.uSnowB.value.y === SLOPE_RANGES.sparkle[1]
  && overlay.setGrain(99) === true && overlay.uniforms.uSnowB.value.z === 1
  && overlay.setColor('#00ff88') === true && near(overlay.uniforms.uSnowColor.value.y, 1.0, 1e-3)
  && overlay.setColor('nope') === false && overlay.setSoftness('x') === false);
overlay.setPreset('sand');
check('slope setPreset(sand): coverage·noiseScale·색 갱신 · uniform 반영 · invalid false', overlay.getState().preset === 'sand'
  && near(overlay.getState().coverage, SLOPE_PRESETS.sand.coverage) && overlay.getState().color === SLOPE_PRESETS.sand.color
  && near(overlay.uniforms.uSnowColor.value.x, hexToLinearTest('#e2c184')[0], 1e-3)
  && near(overlay.uniforms.uSnowA.value.x, SLOPE_PRESETS.sand.coverage) && overlay.setPreset('nope') === false);
overlay.setEnabled(false);
const oTimeDis = overlay.getState().time;
overlay.update(0.1);
check('slope disabled: enabled uniform 0 · 시간 정지', overlay.uniforms.uSnowB.value.w === 0 && near(overlay.getState().time, oTimeDis)
  && overlay.getState().enabled === false && overlay.setEnabled('x') === false);
overlay.setEnabled(true);
check('slope re-enabled: enabled uniform 1', overlay.uniforms.uSnowB.value.w === 1);
const oRep = overlay.dispose();
const oRep2 = overlay.dispose();
check('slope dispose: 멱등 · 전 재질 원복 · 보고(slope_overlay · materials 2) · 이후 attach/update 차단', oRep === oRep2 && oRep.disposed === true
  && oRep.kind === 'slope_overlay' && oRep.materials === 2 && oRep.textures === 0 && oRep.drawCallsAdded === 0 && oRep.lightsAdded === 0 && oRep.errors === 0
  && rockMat.onBeforeCompile === ovOrigOB && !hasMarker(rockMat, SLOPE_PATCH_KEY) && !hasMarker(rockPhys, SLOPE_PATCH_KEY)
  && overlay.getStats().disposed === true && overlay.attach(rockMat) === 0 && overlay.update(0.1) === null);

/* ════════════════════ 3. ② HeroDashAfterimageV49 ════════════════════ */
const A0 = normalizeAfterimageOptions();
check('afterimage defaults dash: maxGhosts 4 · life 0.35 · opacity 0.55 · bodyAlpha 0.26 · rimPower 3.2 · fadePower 1.6 · #4f9fe8/#c9ecff · yOffset 1.08', A0.preset === 'dash'
  && A0.maxGhosts === 4 && A0.life === 0.35 && A0.opacity === 0.55 && A0.bodyAlpha === 0.26 && A0.rimPower === 3.2 && A0.fadePower === 1.6
  && A0.color === '#4f9fe8' && A0.rimColor === '#c9ecff' && A0.yOffset === 1.08 && A0.scale === 1 && A0.seed === 0 && A0.name === 'v49_dash_afterimage');
check('afterimage presets: charge 최대 opacity·bodyAlpha · dodge 최단 life · 색상 3종', AFTERIMAGE_PRESETS.charge.opacity > AFTERIMAGE_PRESETS.dash.opacity
  && AFTERIMAGE_PRESETS.charge.opacity > AFTERIMAGE_PRESETS.dodge.opacity && AFTERIMAGE_PRESETS.charge.bodyAlpha > AFTERIMAGE_PRESETS.dash.bodyAlpha
  && AFTERIMAGE_PRESETS.dodge.life < AFTERIMAGE_PRESETS.dash.life && AFTERIMAGE_PRESETS.dodge.color === '#4fd8a0'
  && AFTERIMAGE_PRESETS.charge.color === '#ff9a3c' && AFTERIMAGE_PRESETS.dash.color === '#4f9fe8');
check('afterimage options: null → defaults & frozen · override', normalizeAfterimageOptions(null).preset === 'dash' && Object.isFrozen(normalizeAfterimageOptions())
  && normalizeAfterimageOptions({ preset: 'dodge', life: 0.5, maxGhosts: 2 }).maxGhosts === 2
  && normalizeAfterimageOptions({ preset: 'charge' }).color === '#ff9a3c' && normalizeAfterimageOptions({ preset: 'dodge', seed: 2.5 }).seed === 2.5);
throwsType(() => normalizeAfterimageOptions([]), TypeError, 'afterimage options array → TypeError');
throwsType(() => normalizeAfterimageOptions({ nope: 1 }), TypeError, 'afterimage unknown option → TypeError');
throwsType(() => normalizeAfterimageOptions({ preset: 'blink' }), TypeError, 'afterimage unknown preset → TypeError');
throwsType(() => normalizeAfterimageOptions({ maxGhosts: 2.5 }), TypeError, 'afterimage maxGhosts non-int → TypeError');
throwsType(() => normalizeAfterimageOptions({ maxGhosts: 5 }), RangeError, 'afterimage maxGhosts out of range → RangeError');
throwsType(() => normalizeAfterimageOptions({ life: 0.01 }), RangeError, 'afterimage life out of range → RangeError');
throwsType(() => normalizeAfterimageOptions({ opacity: 2 }), RangeError, 'afterimage opacity out of range → RangeError');
throwsType(() => normalizeAfterimageOptions({ rimPower: 0.1 }), RangeError, 'afterimage rimPower out of range → RangeError');
throwsType(() => normalizeAfterimageOptions({ fadePower: 9 }), RangeError, 'afterimage fadePower out of range → RangeError');
throwsType(() => normalizeAfterimageOptions({ color: 'blue' }), TypeError, 'afterimage color hex 아님 → TypeError');
throwsType(() => normalizeAfterimageOptions({ rimColor: 'bright' }), TypeError, 'afterimage rimColor hex 아님 → TypeError');

check('afterimageSampleCPU: 공식 1:1 미러 · 동결 · 결정론 · age/ndotv 경계', (() => {
  const age = 0.4; const nv = 0.25;
  const fres = Math.pow(1 - nv, A0.rimPower);
  const fade = Math.pow(1 - age, A0.fadePower);
  const alpha = clamp((A0.bodyAlpha + fres * (1 - A0.bodyAlpha * 0.5)) * A0.opacity * fade, 0, 1);
  const s = afterimageSampleCPU(age, nv, A0);
  return Object.isFrozen(s) && near(s.fresnel, Math.round(fres * 10000) / 10000, 1e-4) && near(s.fade, Math.round(fade * 10000) / 10000, 1e-4)
    && near(s.rimMix, Math.round(clamp(fres * 1.15, 0, 1) * 10000) / 10000, 1e-4) && near(s.alpha, Math.round(alpha * 10000) / 10000, 1e-4)
    && JSON.stringify(s) === JSON.stringify(afterimageSampleCPU(age, nv, A0));
})());
check('afterimageSampleCPU: age 0 alpha 최대 → age 1 alpha 0 · ndotv 0(림) > ndotv 1(중앙) · enabled false → 0', (() => {
  const fresh = afterimageSampleCPU(0, 0.4, A0); const old = afterimageSampleCPU(1, 0.4, A0);
  const rim = afterimageSampleCPU(0, 0, A0); const center = afterimageSampleCPU(0, 1, A0);
  const mid = afterimageSampleCPU(0.2, 0.4, A0);
  const off = afterimageSampleCPU(0, 0, Object.assign({}, A0, { enabled: false }));
  return fresh.alpha > mid.alpha && mid.alpha > old.alpha && old.alpha === 0 && old.fade === 0
    && rim.alpha > center.alpha && rim.fresnel === 1 && rim.rimMix === 1 && center.fresnel === 0 && center.rimMix === 0 && off.alpha === 0;
})());

/* createDashAfterimage with real r147 */
const after = createDashAfterimage(THREE, { preset: 'dash' });
const aState0 = after.getState();
check('afterimage init: dash · pool 4 meshes · CapsuleGeometry 공유 1 · visible false · ShaderMaterial(Additive·depthWrite false·toneMapped false·FrontSide) · uniform 5', aState0.preset === 'dash'
  && after.group.children.length === 4 && after.meshes.length === 4 && after.group.children.every((m) => m.isMesh === true && m.visible === false && m.frustumCulled === false && m.renderOrder === 5)
  && after.meshes.every((m) => m.geometry === after.geometry) && after.geometry.type === 'CapsuleGeometry'
  && after.meshes.every((m) => m.material.isShaderMaterial === true && m.material.transparent === true && m.material.depthWrite === false
    && m.material.depthTest === true && m.material.toneMapped === false && m.material.blending === THREE.AdditiveBlending && m.material.side === THREE.FrontSide)
  && after.meshes.every((m) => Object.keys(m.material.uniforms).length === 5 && m.material.uniforms.uGhostAge.value === 1)
  && after.getStats().drawCallsAdded === 1 && after.getStats().maxDrawCalls === 4 && after.getStats().ghosts === 4
  && after.getStats().meshes === 4 && after.getStats().geometries === 1 && after.getStats().materials === 4
  && after.getStats().mappedUniforms === 5 && after.getStats().textures === 0 && after.getStats().textureMemoryMB === 0
  && after.getStats().lightsAdded === 0 && after.getStats().poolRebuilds === 0 && aState0.attached === false && aState0.activeGhosts === 0);
const aU0 = after.meshes[0].material.uniforms;
check('afterimage uniforms(dash): A 0.55/0.26/3.2/1.6 · B 1/0.35/0/0 · colors 선형', near(aU0.uGhostA.value.x, 0.55, 1e-6) && near(aU0.uGhostA.value.y, 0.26, 1e-6)
  && near(aU0.uGhostA.value.z, 3.2, 1e-6) && near(aU0.uGhostA.value.w, 1.6, 1e-6) && aU0.uGhostB.value.x === 1
  && near(aU0.uGhostB.value.y, 0.35, 1e-6) && near(aU0.uGhostColor.value.x, hexToLinearTest('#4f9fe8')[0], 1e-3)
  && near(aU0.uGhostRimColor.value.x, hexToLinearTest('#c9ecff')[0], 1e-3));
const afterParent = new THREE.Group();
throwsType(() => after.attach(null), TypeError, 'afterimage attach null → TypeError');
throwsType(() => after.attach({ add() {} }), TypeError, 'afterimage attach non-Object3D → TypeError');
check('afterimage attach(parent): 그룹 자식 1 · attached true · 재attach 중복 0 · detach 제거', after.attach(afterParent) === after.group && afterParent.children.length === 1
  && after.getState().attached === true && after.attach(afterParent) === after.group && afterParent.children.length === 1
  && after.detach() === true && afterParent.children.length === 0 && after.detach() === false);
after.attach(afterParent);
// trigger(Object3D)
const heroObj = new THREE.Object3D();
heroObj.position.set(1.0, 0.2, -3.0); heroObj.rotation.y = 0.7; heroObj.scale.setScalar(1.2); heroObj.updateMatrixWorld(true);
check('afterimage trigger(Object3D): 슬롯 0 · world 위치+quaternion+scale 복사 · yOffset 1.08×scale · uGhostAge 0 · visible', after.trigger(heroObj) === 0
  && after.meshes[0].visible === true && near(after.meshes[0].position.x, 1.0, 1e-4) && near(after.meshes[0].position.y, 0.2 + 1.08 * 1.2, 1e-4)
  && near(after.meshes[0].position.z, -3.0, 1e-4) && near(after.meshes[0].scale.x, 1.2, 1e-4) && near(after.meshes[0].scale.y, 1.2, 1e-4)
  && near(after.meshes[0].quaternion.y, Math.sin(0.35), 1e-4) && near(after.meshes[0].quaternion.w, Math.cos(0.35), 1e-4)
  && after.meshes[0].material.uniforms.uGhostAge.value === 0 && after.getState().activeGhosts === 1);
// trigger(array) · trigger(object with yaw/scale)
check('afterimage trigger(배열/객체): 위치·yaw·scale 반영 · 잘못된 입력 -1', after.trigger([2, 0, 1]) === 1
  && near(after.meshes[1].position.x, 2) && near(after.meshes[1].position.y, 1.08) && near(after.meshes[1].position.z, 1)
  && after.trigger({ x: 3, y: 0, z: 1, yaw: Math.PI / 2, scale: 0.8 }) === 2
  && near(after.meshes[2].position.y, 1.08 * 0.8) && near(after.meshes[2].scale.y, 0.8) && near(after.meshes[2].quaternion.y, Math.sin(Math.PI / 4), 1e-4)
  && after.getState().activeGhosts === 3 && after.trigger(null) === -1 && after.trigger({ x: 'a', y: 0, z: 0 }) === -1);
check('afterimage trigger(재사용): 4슬롯 가득 후 5번째는 가장 오래된 슬롯 재사용 · 풀 크기 불변 · GC 0(poolRebuilds 0)', (() => {
  const before = after.group.children.length;
  const geoBefore = after.geometry; const matBefore = after.meshes[0].material;
  const r4 = after.trigger([4, 0, 0]); const r5 = after.trigger([5, 0, 0]);
  return r4 === 3 && r5 === 0 && after.group.children.length === before && after.geometry === geoBefore
    && after.meshes[0].material === matBefore && after.getStats().poolRebuilds === 0 && after.getStats().recycles === 1
    && after.getState().activeGhosts === 4 && near(after.meshes[0].position.x, 5, 1e-4);
})());
// update / 수명 페이드아웃
let asnap = null;
for (let i = 0; i < 10; i += 1) asnap = after.update(0.025);
check('afterimage update 0.25s: age 0.25 · uGhostAge 0.7143 · activeGhosts 4 유지', near(asnap.time, 0.25, 1e-4) && near(asnap.ages[0], 0.25, 1e-4)
  && near(after.meshes[0].material.uniforms.uGhostAge.value, 0.25 / 0.35, 1e-4) && asnap.activeGhosts === 4);
after.update(0.1);
const aExpired = after.getState();
check('afterimage 수명 0.35s 도달: 슬롯 회수(activeGhosts 0 · visible false · uGhostAge 1)', aExpired.activeGhosts === 0
  && after.meshes.every((m) => m.visible === false) && after.meshes.every((m) => m.material.uniforms.uGhostAge.value === 1));
after.trigger([-1, 0, 2]); after.update(0.05); after.trigger([0, 0, 2]);
check('afterimage 계단 잔상: 오래된 슬롯 age > 새 슬롯 age · uGhostAge 비율 반영', (() => {
  const st = after.getState(); return st.activeGhosts === 2 && st.ages[0] > st.ages[1] && near(st.ages[0], 0.05, 1e-4) && st.ages[1] === 0;
})());
check('afterimage update dt clamp 0.25 · 비유한 dt 안전 · clear() 회수', (() => {
  const t0 = after.getState().time; after.update(9);
  const c = after.clear(); const t1 = after.getState().time;
  return near(t1 - t0, 0.25, 1e-6) && after.update('x') !== null && c === 2 && after.getState().activeGhosts === 0;
})());
// setters
check('afterimage setters: clamp & reject', after.setLife(99) === true && near(after.meshes[0].material.uniforms.uGhostB.value.y, AFTERIMAGE_RANGES.life[1])
  && after.setLife('x') === false && after.setOpacity(9) === true && after.meshes[0].material.uniforms.uGhostA.value.x === 1
  && after.setBodyAlpha(9) === true && after.meshes[0].material.uniforms.uGhostA.value.y === 1
  && after.setRimPower(99) === true && after.meshes[0].material.uniforms.uGhostA.value.z === 8
  && after.setFadePower(99) === true && after.meshes[0].material.uniforms.uGhostA.value.w === 4
  && after.setYOffset(99) === true && after.getState().yOffset === 3 && after.setScale(99) === true && after.getState().scale === 3
  && after.setColor('#00ff88') === true && near(after.meshes[0].material.uniforms.uGhostColor.value.y, 1.0, 1e-3)
  && after.setColor('nope') === false && after.setRimColor('#ffffff') === true && after.setRimColor('nope') === false
  && after.setOpacity('x') === false);
after.setPreset('dodge');
check('afterimage setPreset(dodge): 색·life·opacity 갱신 · uniform 반영 · invalid false', after.getState().preset === 'dodge'
  && after.getState().color === '#4fd8a0' && near(after.getState().life, AFTERIMAGE_PRESETS.dodge.life)
  && near(after.meshes[0].material.uniforms.uGhostColor.value.x, hexToLinearTest('#4fd8a0')[0], 1e-3)
  && near(after.meshes[0].material.uniforms.uGhostB.value.y, AFTERIMAGE_PRESETS.dodge.life) && after.setPreset('nope') === false);
after.setEnabled(false);
check('afterimage disabled: enabled uniform 0 · trigger -1 · 시간 정지', after.meshes[0].material.uniforms.uGhostB.value.x === 0
  && after.trigger([0, 0, 0]) === -1 && after.setEnabled('x') === false);
const aTimeDis = after.getState().time;
after.update(0.1);
check('afterimage disabled 시간 정지 · re-enabled uniform 1', near(after.getState().time, aTimeDis) && after.setEnabled(true) === true
  && after.meshes[0].material.uniforms.uGhostB.value.x === 1);
const aRep = after.dispose();
const aRep2 = after.dispose();
check('afterimage dispose: 멱등 · 그룹에서 제거 · 보고(dash_afterimage · ghosts 4) · 이후 trigger/update 차단', aRep === aRep2 && aRep.disposed === true
  && aRep.kind === 'dash_afterimage' && aRep.ghosts === 4 && aRep.meshes === 4 && aRep.geometries === 1 && aRep.materials === 4
  && aRep.textures === 0 && aRep.drawCallsAdded === 1 && aRep.lightsAdded === 0 && aRep.errors === 0
  && afterParent.children.length === 0 && after.group.children.length === 0 && after.getStats().disposed === true
  && after.trigger([0, 0, 0]) === -1 && after.update(0.1) === null);

/* ════════════════════ 4. ③ CombatPulseVignetteV49 ════════════════════ */
const V0 = normalizeCombatVignetteOptions();
check('vignette defaults standard: inner 0.46 · outer 0.98 · curve 1.25 · aspect 1.7778 · #ff3030/#04060b · hitDuration 0.45 · threshold 0.30 · lowStrength 0.8 · boss 0.5 · heart 1.25→2.1 · breath 0.9', V0.preset === 'standard'
  && V0.innerRadius === 0.46 && V0.outerRadius === 0.98 && V0.curvePower === 1.25 && V0.aspect === 1.7778
  && V0.hitColor === '#ff3030' && V0.darkColor === '#04060b' && V0.hitDuration === 0.45 && V0.lowHealthThreshold === 0.3
  && V0.lowHealthStrength === 0.8 && V0.bossStrength === 0.5 && V0.heartRateBase === 1.25 && V0.heartRateMax === 2.1
  && V0.bossBreathRate === 0.9 && V0.seed === 0 && V0.name === 'v49_combat_vignette');
check('vignette presets: cinematic 보스 강조 · hardcore 저체력·심박 최대 · 색상 3종', VIGNETTE_PRESETS.cinematic.bossStrength > VIGNETTE_PRESETS.standard.bossStrength
  && VIGNETTE_PRESETS.hardcore.lowHealthStrength > VIGNETTE_PRESETS.standard.lowHealthStrength
  && VIGNETTE_PRESETS.hardcore.lowHealthThreshold === 0.35 && VIGNETTE_PRESETS.hardcore.heartRateMax === 2.4
  && VIGNETTE_PRESETS.cinematic.darkColor === '#02040a' && VIGNETTE_PRESETS.hardcore.hitColor === '#ff1e1e');
check('vignette options: null → defaults & frozen · override', normalizeCombatVignetteOptions(null).preset === 'standard' && Object.isFrozen(normalizeCombatVignetteOptions())
  && normalizeCombatVignetteOptions({ preset: 'cinematic', innerRadius: 0.5, outerRadius: 1.0 }).innerRadius === 0.5
  && normalizeCombatVignetteOptions({ preset: 'hardcore' }).hitColor === '#ff1e1e' && normalizeCombatVignetteOptions({ preset: 'cinematic', seed: 2.5 }).seed === 2.5);
throwsType(() => normalizeCombatVignetteOptions([]), TypeError, 'vignette options array → TypeError');
throwsType(() => normalizeCombatVignetteOptions({ nope: 1 }), TypeError, 'vignette unknown option → TypeError');
throwsType(() => normalizeCombatVignetteOptions({ preset: 'neon' }), TypeError, 'vignette unknown preset → TypeError');
throwsType(() => normalizeCombatVignetteOptions({ innerRadius: 0.05 }), RangeError, 'vignette innerRadius out of range → RangeError');
throwsType(() => normalizeCombatVignetteOptions({ outerRadius: 0.3 }), RangeError, 'vignette outerRadius out of range → RangeError');
throwsType(() => normalizeCombatVignetteOptions({ innerRadius: 0.7, outerRadius: 0.6 }), RangeError, 'vignette outer <= inner → RangeError');
throwsType(() => normalizeCombatVignetteOptions({ curvePower: 'x' }), TypeError, 'vignette curvePower string → TypeError');
throwsType(() => normalizeCombatVignetteOptions({ aspect: 9 }), RangeError, 'vignette aspect out of range → RangeError');
throwsType(() => normalizeCombatVignetteOptions({ hitDuration: 5 }), RangeError, 'vignette hitDuration out of range → RangeError');
throwsType(() => normalizeCombatVignetteOptions({ lowHealthThreshold: 0.9 }), RangeError, 'vignette lowHealthThreshold out of range → RangeError');
throwsType(() => normalizeCombatVignetteOptions({ bossStrength: 9 }), RangeError, 'vignette bossStrength out of range → RangeError');
throwsType(() => normalizeCombatVignetteOptions({ hitColor: 'red' }), TypeError, 'vignette hitColor hex 아님 → TypeError');

check('vignetteSampleCPU: 중앙 시야 가림 0 (중앙·내곽 alpha 0) · 모서리 alpha > 0', (() => {
  const frame = { hitPulse: 1, lowHealth: 0.8, boss: 0.7, enabled: true };
  const c = vignetteSampleCPU(0.5, 0.5, 0.3, V0, frame);
  const c2 = vignetteSampleCPU(0.5, 0.55, 0.3, V0, frame);
  const corner = vignetteSampleCPU(0, 0, 0.3, V0, frame);
  return c.alpha === 0 && c.redAmt === 0 && c.darkAmt === 0 && c2.alpha === 0 && corner.alpha > 0 && corner.edge === 1
    && corner.redAmt > 0 && corner.darkAmt > 0 && Object.isFrozen(c);
})());
check('vignetteSampleCPU: 공식 1:1 미러 · 결정론 · enabled false → alpha 0', (() => {
  const u = 0.08; const v = 0.92; const t = 0.37; const frame = { hitPulse: 0.6, lowHealth: 0.8, boss: 0.5, heartRate: 1.8, enabled: true };
  const o = Object.assign({}, V0, { aspect: 1.6 });
  const px = (u * 2 - 1) * o.aspect; const py = v * 2 - 1;
  const d = Math.hypot(px, py) / Math.hypot(o.aspect, 1);
  const edge = Math.pow(sstep(o.innerRadius, o.outerRadius, d), o.curvePower);
  const ph = fract(t * 1.8 + o.seed * 0.113);
  const beat = clamp(Math.exp(-90 * (ph - 0.12) * (ph - 0.12)) + 0.55 * Math.exp(-160 * (ph - 0.31) * (ph - 0.31)), 0, 1);
  const lowAmt = 0.8 * (0.55 + 0.45 * beat);
  const hitAmt = 0.6 * (0.78 + 0.22 * Math.sin(t * 34));
  const bossAmt = 0.5 * (0.86 + 0.14 * Math.sin(t * o.bossBreathRate + o.seed * 0.37));
  const redAmt = clamp(edge * (hitAmt + lowAmt), 0, 1);
  const darkAmt = clamp(edge * (bossAmt + lowAmt * 0.22 + hitAmt * 0.18), 0, 1);
  const alpha = clamp(darkAmt * 0.92 + redAmt * 0.85, 0, 1);
  const s = vignetteSampleCPU(u, v, t, o, frame);
  const off = vignetteSampleCPU(u, v, t, o, Object.assign({}, frame, { enabled: false }));
  return near(s.d, Math.round(d * 10000) / 10000, 1e-4) && near(s.edge, Math.round(edge * 10000) / 10000, 1e-4)
    && near(s.beat, Math.round(beat * 10000) / 10000, 1e-4) && near(s.redAmt, Math.round(redAmt * 10000) / 10000, 1e-4)
    && near(s.darkAmt, Math.round(darkAmt * 10000) / 10000, 1e-4) && near(s.alpha, Math.round(alpha * 10000) / 10000, 1e-4)
    && off.alpha === 0 && JSON.stringify(s) === JSON.stringify(vignetteSampleCPU(u, v, t, o, frame));
})());
check('vignetteSampleCPU: 저체력 심장박동 — 박동 피크(hbPh 0.12) > 이완기(0.55) · heartRate 로 심박 위상 변화', (() => {
  const peak = vignetteSampleCPU(0.05, 0.05, 0.12, V0, { lowHealth: 0.8, heartRate: 1.0 });
  const gap = vignetteSampleCPU(0.05, 0.05, 0.55, V0, { lowHealth: 0.8, heartRate: 1.0 });
  const fast = vignetteSampleCPU(0.05, 0.05, 0.12 / 2, V0, { lowHealth: 0.8, heartRate: 2.0 });
  return peak.beat > 0.9 && gap.beat < 0.05 && peak.redAmt > gap.redAmt && near(fast.beat, peak.beat, 1e-4);
})());
check('vignetteSampleCPU: 피격 붉은 맥동(redAmt > darkAmt · mixT > 0.7) · 보스전(어두움 우세 · mixT 작음)', (() => {
  const hit = vignetteSampleCPU(0, 0, 0.1, V0, { hitPulse: 1 });
  const boss = vignetteSampleCPU(0, 0, 0.1, V0, { boss: 0.8 });
  return hit.redAmt > 0 && hit.mixT > 0.7 && boss.darkAmt > 0 && boss.mixT < 0.15 && hit.alpha > 0 && boss.alpha > 0;
})());

/* createCombatVignette with real r147 */
const vig = createCombatVignette(THREE, { preset: 'standard' });
const vState0 = vig.getState();
check('vignette init: standard · 전체화면 쿼드 PlaneGeometry(2,2) · OrthographicCamera · ShaderMaterial(Normal·depthTest false·depthWrite false·toneMapped false) · renderOrder 10 · uniform 6', vState0.preset === 'standard'
  && vig.mesh.isMesh === true && vig.mesh.name === 'v49_combat_vignette' && vig.mesh.frustumCulled === false && vig.mesh.renderOrder === 10
  && vig.geometry.type === 'PlaneGeometry' && vig.geometry.parameters.width === 2 && vig.geometry.parameters.height === 2
  && vig.camera.isOrthographicCamera === true && vig.scene.children.length === 1 && vig.scene.children[0] === vig.mesh
  && vig.material.isShaderMaterial === true && vig.material.name === 'v49_combat_vignette_mat' && vig.material.transparent === true
  && vig.material.depthTest === false && vig.material.depthWrite === false && vig.material.toneMapped === false
  && vig.material.blending === THREE.NormalBlending && Object.keys(vig.material.uniforms).length === 6
  && vig.getStats().drawCallsAdded === 1 && vig.getStats().passes === 1 && vig.getStats().meshes === 1 && vig.getStats().geometries === 1
  && vig.getStats().materials === 1 && vig.getStats().mappedUniforms === 6 && vig.getStats().textures === 0
  && vig.getStats().renderTargets === 0 && vig.getStats().textureMemoryMB === 0 && vig.getStats().lightsAdded === 0
  && vig.uniforms.uVigA.value.toArray().join(',') === '0.46,0.98,1.7778,1.25' && vig.uniforms.uVigB.value.toArray().join(',') === '0,0,0,1'
  && near(vig.uniforms.uVigColor.value.x, hexToLinearTest('#ff3030')[0], 1e-3) && near(vig.uniforms.uVigDark.value.x, hexToLinearTest('#04060b')[0], 1e-3));
// pulse
check('vignette pulse(0.8, 0.5): hitPulse 0.8 · uVigB.x 0.8 · pulses 1 · invalid false', vig.pulse(0.8, 0.5) === true && near(vig.getState().hitPulse, 0.8, 1e-4)
  && near(vig.uniforms.uVigB.value.x, 0.8, 1e-4) && vig.getStats().pulses === 1 && vig.pulse('x') === false && vig.pulse(1, 0) === false);
vig.update(0.25);
check('vignette update 0.25s: hitAge 0.25 · hitPulse 0.4(선형 감쇠) · modes hit', near(vig.getState().hitAge, 0.25, 1e-4)
  && near(vig.getState().hitPulse, 0.4, 1e-4) && near(vig.uniforms.uVigB.value.x, 0.4, 1e-4) && vig.getState().modes.indexOf('hit') >= 0);
vig.update(0.25);
check('vignette hitDuration 0.5s 경과: hitPulse 0 · hitActive false', vig.getState().hitPulse === 0 && vig.getState().hitActive === false
  && vig.uniforms.uVigB.value.x === 0);
// health
check('vignette setHealth(0.25 <30%): lowHealthAmount > 0 · heartRate 상승 · uniform 반영', vig.setHealth(0.25) === true
  && vig.getState().lowHealthAmount > 0.05 && vig.getState().lowHealthAmount < 0.2 && vig.getState().heartRate > V0.heartRateBase
  && near(vig.uniforms.uVigB.value.y, vig.getState().lowHealthAmount, 1e-4) && vig.getState().modes.indexOf('lowHealth') >= 0);
const low25 = vig.getState();
vig.setHealth(0.9);
check('vignette setHealth(0.9): lowHealthAmount 0 · heartRate heartRateBase 복귀', vig.getState().lowHealthAmount === 0
  && near(vig.getState().heartRate, V0.heartRateBase, 1e-6) && vig.uniforms.uVigB.value.y === 0);
vig.setHealth(0.1);
check('vignette setHealth(0.1): 저체력 더 깊어짐(lowHealthAmount↑) · 심박 heartRateMax 쪽으로 상승 · invalid false', vig.getState().lowHealthAmount > low25.lowHealthAmount
  && vig.getState().heartRate > low25.heartRate && vig.getState().heartRate <= V0.heartRateMax && vig.setHealth('x') === false && vig.setHealth(5) === true
  && vig.getState().healthRatio === 1);
// boss
check('vignette setBossMode(true): bossAmount 0.5 · uVigB.z 0.5 · modes boss · strength 덮어쓰기 · false 해제', vig.setBossMode(true) === true
  && near(vig.getState().bossAmount, 0.5, 1e-6) && near(vig.uniforms.uVigB.value.z, 0.5, 1e-6) && vig.getState().modes.indexOf('boss') >= 0
  && vig.setBossMode(true, 1.0) === true && near(vig.getState().bossAmount, 1.0, 1e-6) && vig.setBossMode('x') === false
  && vig.setBossMode(false) === true && vig.getState().bossAmount === 0 && vig.uniforms.uVigB.value.z === 0);
// render
const mockRenderer = {
  autoClear: true, calls: 0, lastScene: null, lastCamera: null,
  getSize(v) { v.set(1920, 1080); return v; },
  render(scene, cam) { this.calls += 1; this.lastScene = scene; this.lastCamera = cam; },
};
check('vignette render(renderer) 비활성(효과 0) → false · 호출 0', vig.render(mockRenderer) === false && mockRenderer.calls === 0);
vig.pulse(1); vig.setHealth(0.1); vig.setBossMode(true);
check('vignette render(renderer): 1패스 성공 · autoClear 복원(true) · scene/camera 전달 · aspect 자동 1.7778 · renders 1', vig.render(mockRenderer) === true
  && mockRenderer.autoClear === true && mockRenderer.calls === 1 && mockRenderer.lastScene === vig.scene && mockRenderer.lastCamera === vig.camera
  && vig.getStats().renders === 1 && near(vig.uniforms.uVigA.value.z, 1.7778, 1e-4) && near(vig.getState().aspect, 1.7778, 1e-4));
check('vignette render 비유효 renderer → false · setEnabled(false) → render false · uniform w 0', vig.render(null) === false && vig.render({}) === false
  && vig.setEnabled(false) === true && vig.uniforms.uVigB.value.w === 0 && vig.render(mockRenderer) === false && mockRenderer.calls === 1);
vig.setEnabled(true);
check('vignette update 스냅샷 3모드 동시: modes hit+lowHealth+boss · uniform 6 유지', (() => {
  const s = vig.update(0.05); return s.modes.join(',') === 'hit,lowHealth,boss' && near(s.time, 0.55, 1e-4) && near(vig.uniforms.uVigB.value.x, 1 - 0.05 / 0.45, 1e-4);
})());
// seek / dt clamp
check('vignette seek: 1.5 반영 · 음수/문자열 false', vig.seek(1.5) === true && near(vig.uniforms.uVigTime.value, 1.5) && vig.seek(-1) === false && vig.seek('x') === false);
const vt0 = vig.getState().time;
vig.update(9);
check('vignette update dt clamp 0.25 · 비유한 dt 안전', near(vig.getState().time - vt0, 0.25, 1e-6) && vig.update('x') !== null && near(vig.getState().time, vt0 + 0.25, 1e-6));
// setters
check('vignette setters: clamp & reject', vig.setInnerRadius(99) === true && vig.uniforms.uVigA.value.x === 0.9
  && vig.setOuterRadius(99) === true && vig.uniforms.uVigA.value.y === 1.2 && vig.setCurvePower(99) === true && vig.uniforms.uVigA.value.w === 4
  && vig.setHitColor('#00ff88') === true && near(vig.uniforms.uVigColor.value.y, 1.0, 1e-3) && vig.setHitColor('nope') === false
  && vig.setDarkColor('#101010') === true && vig.setDarkColor('nope') === false
  && vig.setHitDuration(99) === true && vig.getState().hitDuration === 2 && vig.setHitDuration('x') === false
  && vig.setLowHealthThreshold(99) === true && vig.getState().lowHealthThreshold === 0.6
  && vig.setLowHealthStrength(99) === true && vig.getState().lowHealthStrength === 1.5
  && vig.setBossStrength(99) === true && vig.getState().bossStrength === 1.5 && near(vig.getState().bossAmount, 1.5, 1e-6)
  && vig.setHeartRateBase(99) === true && vig.getState().heartRateBase === 3 && vig.setHeartRateMax(99) === true && vig.getState().heartRateMax === 4
  && vig.setBossBreathRate(99) === true && vig.uniforms.uVigC.value.z === 3 && vig.setAspect(99) === true && vig.getState().aspect === 4
  && vig.setAspect('x') === false && vig.setEnabled('x') === false && vig.setInnerRadius('x') === false);
vig.setPreset('cinematic');
check('vignette setPreset(cinematic): 색·bossStrength·innerRadius 갱신 · uniform 반영 · invalid false', vig.getState().preset === 'cinematic'
  && vig.getState().hitColor === VIGNETTE_PRESETS.cinematic.hitColor && near(vig.getState().innerRadius, VIGNETTE_PRESETS.cinematic.innerRadius)
  && near(vig.uniforms.uVigColor.value.x, hexToLinearTest(VIGNETTE_PRESETS.cinematic.hitColor)[0], 1e-3)
  && near(vig.uniforms.uVigA.value.x, VIGNETTE_PRESETS.cinematic.innerRadius) && vig.setPreset('nope') === false);
const vRep = vig.dispose();
const vRep2 = vig.dispose();
check('vignette dispose: 멱등 · 씬에서 메시 제거 · 보고(combat_vignette · passes 1) · 이후 pulse/render/update 차단', vRep === vRep2 && vRep.disposed === true
  && vRep.kind === 'combat_vignette' && vRep.passes === 1 && vRep.meshes === 1 && vRep.materials === 1 && vRep.textures === 0
  && vRep.renderTargets === 0 && vRep.drawCallsAdded === 1 && vRep.lightsAdded === 0 && vRep.errors === 0
  && vig.scene.children.length === 0 && vig.getStats().disposed === true && vig.pulse(1) === false && vig.render(mockRenderer) === false && vig.update(0.1) === null);

/* ════════════════════ 5. 통합 — 세 매니저 한 장면 ════════════════════ */
const scene = new THREE.Scene();
const roofMat = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.85, metalness: 0.05 });
const roofCtrl = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.85, metalness: 0.05 });
const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(3, 0.4, 2), roofMat); roofMesh.position.y = 2; scene.add(roofMesh);
const ctrlMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), roofCtrl); scene.add(ctrlMesh);
const ghostGroup = new THREE.Group(); scene.add(ghostGroup);
const overlayI = createSlopeOverlay(THREE, { preset: 'snow' });
const afterI = createDashAfterimage(THREE, { preset: 'dash' });
const vigI = createCombatVignette(THREE, { preset: 'hardcore' });
overlayI.attach(roofMesh);
afterI.attach(ghostGroup);
vigI.pulse(1); vigI.setHealth(0.2); vigI.setBossMode(true);
const heroI = new THREE.Object3D(); heroI.position.set(0.5, 0, 0.25); heroI.updateMatrixWorld(true);
const slotI = afterI.trigger(heroI);
let iO = null; let iA = null; let iV = null;
for (let i = 0; i < 30; i += 1) { if (i === 18) afterI.trigger(heroI); iO = overlayI.update(1 / 60); iA = afterI.update(1 / 60); iV = vigI.update(1 / 60); }
check('통합 0.5s: 덮임 패치(지붕만) · 잔상 재트리거 후 활성(age 0.2) · 비네트 3모드 · BUDGET 합(0+1+1=2)', hasMarker(roofMat, SLOPE_PATCH_KEY) && !hasMarker(roofCtrl, SLOPE_PATCH_KEY)
  && ghostGroup.children.length === 1 && slotI === 0 && iA.activeGhosts === 1 && near(iA.ages[1], 0.2, 1e-4)
  && vigI.getState().modes.join(',') === 'hit,lowHealth,boss' && near(iO.time, 0.5, 1e-4) && near(iA.time, 0.5, 1e-4) && near(iV.time, 0.5, 1e-4)
  && overlayI.getStats().drawCallsAdded === 0 && afterI.getStats().drawCallsAdded === 1 && vigI.getStats().drawCallsAdded === 1
  && BUDGET_META.drawCallsAddedPerSlopeOverlay + BUDGET_META.drawCallsAddedPerAfterimageGhost + BUDGET_META.drawCallsAddedPerVignette === 2);
const d1 = overlayI.dispose(); const d2 = afterI.dispose(); const d3 = vigI.dispose();
check('통합 dispose: 3 매니저 멱등 · 재질 원복 · 잔상 그룹 제거 · 비네트 씬 비움', d1.disposed && d2.disposed && d3.disposed
  && !hasMarker(roofMat, SLOPE_PATCH_KEY) && ghostGroup.children.length === 0 && vigI.scene.children.length === 0
  && overlayI.dispose() === d1 && afterI.dispose() === d2 && vigI.dispose() === d3
  && overlayI.getStats().disposed === true && afterI.getStats().disposed === true && vigI.getStats().disposed === true);

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
