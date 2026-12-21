// test_darkchoco_v49_part19.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.17 (차기 19탄)
//   「성소 창살 빛줄기 + 부유 먼지 · 발밑 물결 링 풀 · 보스 페이즈 안개/하늘/키라이트 분위기」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part19.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0)
//  · ① CatacombLightShaftsV49 — 프리셋(catacomb/sanctum/crypt) · 옵션 fail-closed · 해시/배치/CPU 미러 · 셰이더 규격 ·
//       교차 쿼드 지오메트리(shafts×12 정점 · aBeam) · 부유 먼지 Points(aDust) · uniform 9 · 세터/프리셋/attach/detach · dispose 멱등
//  · ② WaterStepRippleV49 — 프리셋(puddle/coast/rainStone) · 옵션 fail-closed(end > start) · CPU 미러 · 링 풀 8슬롯(GC 0·재사용) ·
//       지연 동심원 겹 · 수명 회수 · update dt 클램프 · 세터/프리셋/dispose 멱등
//  · ③ BossPhaseAtmosphereV49 — 프리셋(standard/sanctum/abyss) · 옵션 fail-closed · 색온도(K) · CPU 미러 ·
//       Scene 자동 해석(fog/background) + keyLight · smoothstep 보간 · snap/setProgress · Strength 혼합 · 원복/dispose 멱등
//  · 통합: 세 매니저를 한 장면에서 함께 구동 + dispose 멱등 + 최초값 원복
//  · BLOCK_META / BUDGET_META 통합 편의 메타
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  SHAFT_PRESETS, SHAFT_DEFAULTS, SHAFT_RANGES, SHAFT_OPTION_KEYS, SHAFT_UNIFORM_NAMES, SHAFT_PROGRAM_KEY, DUST_PROGRAM_KEY,
  SHAFT_VERTEX_SHADER, SHAFT_FRAGMENT_SHADER, DUST_VERTEX_SHADER, DUST_FRAGMENT_SHADER, SHAFT_SHADER_SOURCES,
  normalizeLightShaftsOptions, shaftHashCPU, shaftLayoutCPU, shaftSampleCPU, shaftDustSeedCPU, createLightShafts, CatacombLightShaftsV49,
  RIPPLE_PRESETS, RIPPLE_DEFAULTS, RIPPLE_RANGES, RIPPLE_OPTION_KEYS, RIPPLE_UNIFORM_NAMES, RIPPLE_PROGRAM_KEY,
  RIPPLE_VERTEX_SHADER, RIPPLE_FRAGMENT_SHADER, RIPPLE_SHADER_SOURCES,
  normalizeStepRippleOptions, rippleSampleCPU, createStepRipples, WaterStepRippleV49,
  PHASE_PRESETS, PHASE_DEFAULTS, PHASE_RANGES, PHASE_OPTION_KEYS, PHASE_NAMES, PHASE_CHANNELS,
  normalizePhaseAtmosphereOptions, linearRGBToKelvinCPU, phaseAtmosphereSampleCPU, createPhaseAtmosphere, BossPhaseAtmosphereV49,
} from '../src/dungeon/darkchoco_shafts_ripples_phasesky_v49.js';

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
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_shafts_ripples_phasesky_v49.js', import.meta.url), 'utf8');
function hexToLinearTest(hex) {
  const n = parseInt(hex.slice(1), 16);
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [s2l(((n >> 16) & 255) / 255), s2l(((n >> 8) & 255) / 255), s2l((n & 255) / 255)];
}
function linearToHexTest(rgb) {
  const l2s = (c) => { const x = clamp(c, 0, 1); return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; };
  return '#' + rgb.map((v) => Math.round(clamp(l2s(v), 0, 1) * 255).toString(16).padStart(2, '0')).join('');
}

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no addEventListener / requestAnimationFrame / setTimeout / Date.now / performance.now', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_shafts_ripples_phasesky_v49' && MODULE_VERSION === '49.17.0');
check('default export carries all three builders + handles + mirrors', V49
  && V49.createLightShafts === createLightShafts && V49.createStepRipples === createStepRipples && V49.createPhaseAtmosphere === createPhaseAtmosphere
  && V49.CatacombLightShaftsV49 === CatacombLightShaftsV49 && V49.WaterStepRippleV49 === WaterStepRippleV49 && V49.BossPhaseAtmosphereV49 === BossPhaseAtmosphereV49
  && V49.shaftSampleCPU === shaftSampleCPU && V49.shaftLayoutCPU === shaftLayoutCPU && V49.shaftHashCPU === shaftHashCPU && V49.shaftDustSeedCPU === shaftDustSeedCPU
  && V49.rippleSampleCPU === rippleSampleCPU && V49.phaseAtmosphereSampleCPU === phaseAtmosphereSampleCPU && V49.linearRGBToKelvinCPU === linearRGBToKelvinCPU
  && V49.BLOCK_META === BLOCK_META && V49.BUDGET_META === BUDGET_META
  && V49.SHAFT_SHADER_SOURCES === SHAFT_SHADER_SOURCES && V49.RIPPLE_FRAGMENT_SHADER === RIPPLE_FRAGMENT_SHADER);
check('brief name handles exist & wired', ['CatacombLightShaftsV49', 'WaterStepRippleV49', 'BossPhaseAtmosphereV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && V49[k].id === k));
check('CatacombLightShaftsV49 handle', CatacombLightShaftsV49.create === createLightShafts && CatacombLightShaftsV49.presets === SHAFT_PRESETS
  && CatacombLightShaftsV49.defaults === SHAFT_DEFAULTS && CatacombLightShaftsV49.ranges === SHAFT_RANGES
  && CatacombLightShaftsV49.optionKeys === SHAFT_OPTION_KEYS && CatacombLightShaftsV49.uniformNames === SHAFT_UNIFORM_NAMES
  && CatacombLightShaftsV49.vertexShader === SHAFT_VERTEX_SHADER && CatacombLightShaftsV49.fragmentShader === SHAFT_FRAGMENT_SHADER
  && CatacombLightShaftsV49.dustVertexShader === DUST_VERTEX_SHADER && CatacombLightShaftsV49.dustFragmentShader === DUST_FRAGMENT_SHADER
  && CatacombLightShaftsV49.shaderSources === SHAFT_SHADER_SOURCES && CatacombLightShaftsV49.programKey === SHAFT_PROGRAM_KEY
  && CatacombLightShaftsV49.dustProgramKey === DUST_PROGRAM_KEY);
check('WaterStepRippleV49 handle', WaterStepRippleV49.create === createStepRipples && WaterStepRippleV49.presets === RIPPLE_PRESETS
  && WaterStepRippleV49.defaults === RIPPLE_DEFAULTS && WaterStepRippleV49.ranges === RIPPLE_RANGES
  && WaterStepRippleV49.optionKeys === RIPPLE_OPTION_KEYS && WaterStepRippleV49.uniformNames === RIPPLE_UNIFORM_NAMES
  && WaterStepRippleV49.vertexShader === RIPPLE_VERTEX_SHADER && WaterStepRippleV49.fragmentShader === RIPPLE_FRAGMENT_SHADER
  && WaterStepRippleV49.shaderSources === RIPPLE_SHADER_SOURCES && WaterStepRippleV49.programKey === RIPPLE_PROGRAM_KEY);
check('BossPhaseAtmosphereV49 handle', BossPhaseAtmosphereV49.create === createPhaseAtmosphere && BossPhaseAtmosphereV49.presets === PHASE_PRESETS
  && BossPhaseAtmosphereV49.defaults === PHASE_DEFAULTS && BossPhaseAtmosphereV49.ranges === PHASE_RANGES
  && BossPhaseAtmosphereV49.optionKeys === PHASE_OPTION_KEYS && BossPhaseAtmosphereV49.phases === PHASE_NAMES
  && BossPhaseAtmosphereV49.channels === PHASE_CHANNELS);
check('constants deeply frozen', isFrozenDeep(SHAFT_PRESETS) && isFrozenDeep(SHAFT_DEFAULTS) && isFrozenDeep(SHAFT_RANGES)
  && isFrozenDeep(SHAFT_OPTION_KEYS) && isFrozenDeep(SHAFT_UNIFORM_NAMES) && isFrozenDeep(SHAFT_SHADER_SOURCES)
  && isFrozenDeep(RIPPLE_PRESETS) && isFrozenDeep(RIPPLE_DEFAULTS) && isFrozenDeep(RIPPLE_RANGES)
  && isFrozenDeep(RIPPLE_OPTION_KEYS) && isFrozenDeep(RIPPLE_UNIFORM_NAMES) && isFrozenDeep(RIPPLE_SHADER_SOURCES)
  && isFrozenDeep(PHASE_PRESETS) && isFrozenDeep(PHASE_DEFAULTS) && isFrozenDeep(PHASE_RANGES)
  && isFrozenDeep(PHASE_OPTION_KEYS) && isFrozenDeep(PHASE_NAMES) && isFrozenDeep(PHASE_CHANNELS));
check('BLOCK_META: lifecycle · deps [] · frozen', Object.isFrozen(BLOCK_META) && BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION
  && BLOCK_META.kind === 'lifecycle' && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps.length === 0 && Object.isFrozen(BLOCK_META.deps));
check('BUDGET_META: texture 0 · renderTargets 0 · extraLights 0 · shafts 2dc · ripple 1dc · phase 0dc · maxRipples 8 · frozen', Object.isFrozen(BUDGET_META)
  && BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargets === 0 && BUDGET_META.extraLights === 0
  && BUDGET_META.drawCallsAddedPerLightShafts === 2 && BUDGET_META.drawCallsAddedPerStepRipple === 1
  && BUDGET_META.drawCallsAddedPerPhaseAtmosphere === 0 && BUDGET_META.maxStepRipples === 8);
check('shafts: uniform 9 · 셰이더 규격(edge/fresnel/top/bot/bars/streak/flick/discard) · programKey 2종', SHAFT_UNIFORM_NAMES.length === 9
  && SHAFT_UNIFORM_NAMES.join(',') === 'uShaftTime,uShaftA,uShaftB,uShaftC,uShaftD,uShaftColor,uDustA,uDustB,uDustColor'
  && SHAFT_VERTEX_SHADER.indexOf('aBeam') >= 0 && SHAFT_VERTEX_SHADER.indexOf('cameraPosition') >= 0 && SHAFT_VERTEX_SHADER.indexOf('modelMatrix') >= 0
  && SHAFT_FRAGMENT_SHADER.indexOf('pow( 1.0 - clamp( abs( vBeamV ), 0.0, 1.0 ), max( uShaftB.y, 0.01 ) )') >= 0
  && SHAFT_FRAGMENT_SHADER.indexOf('pow( clamp( v49SNdv, 0.0, 1.0 ), max( uShaftB.z, 0.01 ) )') >= 0
  && SHAFT_FRAGMENT_SHADER.indexOf('smoothstep( 0.0, max( uShaftC.x, 0.001 ), vBeamU )') >= 0
  && SHAFT_FRAGMENT_SHADER.indexOf('1.0 - smoothstep( 1.0 - max( uShaftC.y, 0.001 ), 1.0, vBeamU )') >= 0
  && SHAFT_FRAGMENT_SHADER.indexOf('v49SBarLine') >= 0 && SHAFT_FRAGMENT_SHADER.indexOf('v49SStreak') >= 0
  && SHAFT_FRAGMENT_SHADER.indexOf('v49SFlick') >= 0 && SHAFT_FRAGMENT_SHADER.indexOf('discard') >= 0
  && SHAFT_FRAGMENT_SHADER.indexOf('Additive') < 0 && SHAFT_PROGRAM_KEY === 'v49-catacomb-light-shafts-1' && DUST_PROGRAM_KEY === 'v49-catacomb-dust-motes-1'
  && DUST_VERTEX_SHADER.indexOf('gl_PointSize') >= 0 && DUST_VERTEX_SHADER.indexOf('aDust') >= 0
  && DUST_FRAGMENT_SHADER.indexOf('gl_PointCoord') >= 0 && DUST_FRAGMENT_SHADER.indexOf('uDustColor') >= 0
  && SHAFT_SHADER_SOURCES.shaftVertex === SHAFT_VERTEX_SHADER && SHAFT_SHADER_SOURCES.dustFragment === DUST_FRAGMENT_SHADER);
check('ripple: uniform 4 · 셰이더 규격(expend ease/band/fade/discard) · programKey', RIPPLE_UNIFORM_NAMES.length === 4
  && RIPPLE_UNIFORM_NAMES.join(',') === 'uRippleA,uRippleB,uRippleC,uRippleColor'
  && RIPPLE_VERTEX_SHADER.indexOf('aRipple') >= 0 && RIPPLE_VERTEX_SHADER.indexOf('aRippleMeta') >= 0
  && RIPPLE_VERTEX_SHADER.indexOf('1.0 - pow( 1.0 - v49RAge, max( uRippleB.y, 1.0 ) )') >= 0
  && RIPPLE_VERTEX_SHADER.indexOf('mix( uRippleA.x, uRippleA.y, v49REase )') >= 0
  && RIPPLE_VERTEX_SHADER.indexOf('v49RRad + max( uRippleA.z, 0.001 )') >= 0
  && RIPPLE_FRAGMENT_SHADER.indexOf('1.0 - smoothstep( v49RInner, v49RHalfW, abs( v49RDist - vRippleRadius ) )') >= 0
  && RIPPLE_FRAGMENT_SHADER.indexOf('pow( clamp( 1.0 - vRippleAge, 0.0, 1.0 ), max( uRippleB.z, 0.1 ) )') >= 0
  && RIPPLE_FRAGMENT_SHADER.indexOf('uRippleC.x') >= 0 && RIPPLE_FRAGMENT_SHADER.indexOf('discard') >= 0
  && RIPPLE_PROGRAM_KEY === 'v49-water-step-ripple-1' && RIPPLE_SHADER_SOURCES.vertex === RIPPLE_VERTEX_SHADER);
check('phase: channels 5 · phases 3 · 프리셋 3종 nested frozen', PHASE_NAMES.join(',') === 'phase1,phase2,enrage'
  && PHASE_CHANNELS.join(',') === 'fogColor,skyColor,keyColor,keyIntensity,fogDensity'
  && Object.keys(PHASE_PRESETS).join(',') === 'standard,sanctum,abyss'
  && Object.values(PHASE_PRESETS).every((p) => PHASE_NAMES.every((n) => p[n] && /^#[0-9a-f]{6}$/.test(p[n].fogColor) && /^#[0-9a-f]{6}$/.test(p[n].skyColor) && /^#[0-9a-f]{6}$/.test(p[n].keyColor))));

/* ════════════════════ 2. ① CatacombLightShaftsV49 ════════════════════ */
const S0 = normalizeLightShaftsOptions();
check('shaft defaults catacomb: opacity 0.10 · edge 1.6 · fresnel 1.5 · shafts 3 · width 0.72 · spread 1.7 · slant 0.36 · yaw 0.32 · originY 6.0 · length 6.5', S0.preset === 'catacomb'
  && S0.opacity === 0.1 && S0.edgePower === 1.6 && S0.fresnelPower === 1.5 && S0.shafts === 3 && S0.width === 0.72
  && S0.spread === 1.7 && S0.slant === 0.36 && S0.yaw === 0.32 && S0.originY === 6 && S0.length === 6.5);
check('shaft defaults: fadeTop 0.22 · fadeBottom 0.32 · barCount 3 · barStrength 0.38 · dustCount 64 · dustSize 9 · dustSpeed 0.35 · dustDrift 0.35 · dustOpacity 0.7',
  S0.fadeTop === 0.22 && S0.fadeBottom === 0.32 && S0.barCount === 3 && S0.barStrength === 0.38 && S0.dustCount === 64
  && S0.dustSize === 9 && S0.dustSpeed === 0.35 && S0.dustDrift === 0.35 && S0.dustOpacity === 0.7
  && S0.color === '#ffd9a0' && S0.dustColor === '#ffe9c4' && S0.seed === 0 && S0.name === 'v49_light_shafts' && Object.isFrozen(S0));
check('shaft presets sanctum/crypt', SHAFT_PRESETS.sanctum.opacity === 0.1 && SHAFT_PRESETS.sanctum.color === '#cfe3ff' && SHAFT_PRESETS.sanctum.slant === 0.3
  && SHAFT_PRESETS.crypt.opacity === 0.09 && SHAFT_PRESETS.crypt.color === '#d7c4ff' && SHAFT_PRESETS.crypt.slant === 0.42);
throwsType(() => normalizeLightShaftsOptions({ preset: 'nope' }), TypeError, 'shaft unknown preset throws TypeError');
throwsType(() => normalizeLightShaftsOptions({ bogus: 1 }), TypeError, 'shaft unknown option throws TypeError');
throwsType(() => normalizeLightShaftsOptions({ opacity: 1.5 }), RangeError, 'shaft opacity out of range throws RangeError');
throwsType(() => normalizeLightShaftsOptions({ shafts: 2.5 }), TypeError, 'shaft shafts non-int throws TypeError');
throwsType(() => normalizeLightShaftsOptions({ shafts: 0 }), RangeError, 'shaft shafts min 1 throws RangeError');
throwsType(() => normalizeLightShaftsOptions({ dustCount: 257 }), RangeError, 'shaft dustCount max 256 throws RangeError');
throwsType(() => normalizeLightShaftsOptions({ color: 'red' }), TypeError, 'shaft color bad throws TypeError');
throwsType(() => normalizeLightShaftsOptions({ name: '' }), TypeError, 'shaft name empty throws TypeError');
const S1 = normalizeLightShaftsOptions({ preset: 'sanctum', shafts: 5, dustCount: 0, seed: 7, name: 'my_shafts' });
check('shaft opts override: sanctum 5 shafts · dust 0 · seed 7 · name', S1.preset === 'sanctum' && S1.shafts === 5 && S1.dustCount === 0 && S1.seed === 7 && S1.name === 'my_shafts' && S1.color === '#cfe3ff');
check('shaftHashCPU: deterministic · 0<=h<1 · varies', typeof shaftHashCPU(3, 1.2) === 'number' && shaftHashCPU(3, 1.2) === shaftHashCPU(3, 1.2)
  && shaftHashCPU(0, 0) >= 0 && shaftHashCPU(0, 0) < 1 && shaftHashCPU(1, 0) !== shaftHashCPU(2, 0));
{
  const lay = shaftLayoutCPU(1, S0);
  const len = Math.hypot(lay.bottomX - lay.topX, lay.bottomY - lay.topY, lay.bottomZ - lay.topZ);
  const dl = Math.hypot(lay.dirX, lay.dirY, lay.dirZ);
  const rl = Math.hypot(lay.rightX, lay.rightY, lay.rightZ);
  const sl = Math.hypot(lay.sideX, lay.sideY, lay.sideZ);
  const dotR = lay.rightX * lay.dirX + lay.rightY * lay.dirY + lay.rightZ * lay.dirZ;
  const dotS = lay.sideX * lay.dirX + lay.sideY * lay.dirY + lay.sideZ * lay.dirZ;
  const dotRS = lay.rightX * lay.sideX + lay.rightY * lay.sideY + lay.rightZ * lay.sideZ;
  check('shaftLayoutCPU: 길이≈length · dir/right/side 단위 · 서로 직교 · homing bottom = top+dir·length',
    near(len, S0.length, 2e-3) && near(dl, 1, 2e-3) && near(rl, 1, 2e-3) && near(sl, 1, 2e-3) && Math.abs(dotR) < 2e-3 && Math.abs(dotS) < 2e-3 && Math.abs(dotRS) < 2e-3
    && near(lay.bottomX, lay.topX + lay.dirX * S0.length, 2e-3) && near(lay.bottomY, lay.topY + lay.dirY * S0.length, 2e-3)
    && lay.dirY < 0 && near(lay.topY, S0.originY, 1e-6) && near(lay.widthTop, S0.width, 1e-6) && near(lay.widthBottom, S0.width * S0.spread, 1e-6));
  const lay0 = shaftLayoutCPU(0, S0); const lay2 = shaftLayoutCPU(2, S0);
  check('shaftLayoutCPU: 좌우 대칭(3줄기) · topX 부호 반대', near(lay0.topX, -lay2.topX, 2e-3) && lay0.topX < 0 && lay2.topX > 0 && near(lay.topX, 0, 1e-6));
}
{
  const sd = shaftHashCPU(1, S0.seed + 0.5);
  const center = shaftSampleCPU(0.5, 0, 0.95, 1.0, S0, sd);
  const edgeV = shaftSampleCPU(0.5, 0.95, 0.95, 1.0, S0, sd);
  const grazing = shaftSampleCPU(0.5, 0, 0.1, 1.0, S0, sd);
  const top = shaftSampleCPU(0, 0, 0.95, 1.0, S0, sd);
  const bot = shaftSampleCPU(1, 0, 0.95, 1.0, S0, sd);
  check('shaftSampleCPU: 중심 alpha > 가장자리(v 0.95) alpha · 프레넬 정면(0.95) > 스침(0.1)',
    center.alpha > edgeV.alpha && edgeV.alpha < 0.01 && center.alpha > grazing.alpha * 2 && center.edge === 1 && edgeV.edge < 0.01
    && center.fresnel > grazing.fresnel && grazing.fresnel < 0.1);
  check('shaftSampleCPU: 상하 페이드(u=0 → topFade 0 · u=1 → botFade 0) · 중앙 alpha ≤ opacity', top.alpha === 0 && bot.alpha === 0
    && center.topFade === 1 && center.botFade === 1 && center.alpha <= S0.opacity + 1e-4 && center.alpha > 0.02);
  const barsOn = shaftSampleCPU(0.15, 1 / 3, 0.95, 1.0, Object.assign({}, S0, { barStrength: 0.8 }), sd);
  const barsOff = shaftSampleCPU(0.15, 1 / 3, 0.95, 1.0, Object.assign({}, S0, { barStrength: 0 }), sd);
  check('shaftSampleCPU: 창살(bar) 감쇠 — barStrength 0.8 < 0 (같은 지점)', barsOn.bars < barsOff.bars && barsOn.alpha < barsOff.alpha);
  const dis = shaftSampleCPU(0.5, 0, 0.95, 1.0, Object.assign({}, S0, { enabled: false }), sd);
  check('shaftSampleCPU: enabled false → alpha 0', dis.alpha === 0);
  check('shaftSampleCPU: seed/시간 결정론 · 반환 동결', Object.isFrozen(center) && shaftSampleCPU(0.5, 0, 0.95, 1.0, S0, sd).alpha === center.alpha);
  const d0 = shaftDustSeedCPU(0, S0);
  const d0b = shaftDustSeedCPU(0, S0);
  const d1 = shaftDustSeedCPU(1, S0);
  check('shaftDustSeedCPU: 결정론 · u 0.05~0.95 · shaftIndex 0..2 · 위치 유한', d0.x === d0b.x && d0.shaftIndex >= 0 && d0.shaftIndex <= 2
    && d0.u >= 0.05 && d0.u <= 0.95 && Number.isFinite(d0.x) && Number.isFinite(d0.y) && Number.isFinite(d0.z) && d0.x !== d1.x);
}

/* ── ① 생성기 (실제 r147) ── */
{
  const mgr = createLightShafts(THREE, { preset: 'catacomb' });
  const st = mgr.getStats();
  check('shafts create: group/mesh/points · 지오메트리 정점 shafts×12=36 · aBeam vec4 · position/normal', mgr.group.name === 'v49_light_shafts_group'
    && mgr.shaftMesh instanceof THREE.Mesh && mgr.dustPoints instanceof THREE.Points
    && mgr.shaftGeometry.attributes.position.count === 36 && mgr.shaftGeometry.attributes.aBeam.itemSize === 4
    && !!mgr.shaftGeometry.attributes.normal && !!mgr.shaftGeometry.attributes.position);
  check('shafts create: dust points 64 · position/aDust itemSize 4', mgr.dustGeometry.attributes.position.count === 64 && mgr.dustGeometry.attributes.aDust.itemSize === 4 && mgr.dustGeometry.attributes.aDust.count === 64);
  check('shafts create: material ShaderMaterial Additive · depthWrite false · DoubleSide · toneMapped false', mgr.shaftMaterial instanceof THREE.ShaderMaterial
    && mgr.shaftMaterial.blending === THREE.AdditiveBlending && mgr.shaftMaterial.depthWrite === false && mgr.shaftMaterial.side === THREE.DoubleSide
    && mgr.shaftMaterial.transparent === true && mgr.shaftMaterial.toneMapped === false && mgr.dustMaterial.blending === THREE.AdditiveBlending
    && mgr.dustMaterial.depthWrite === false && mgr.dustMaterial.toneMapped === false);
  check('shafts create: uniform 9 names mapped · values match options', SHAFT_UNIFORM_NAMES.every((n) => mgr.uniforms[n] && mgr.uniforms[n].value !== undefined)
    && mgr.uniforms.uShaftA.value.toArray().every((v, i) => near(v, [S0.length, S0.width, S0.spread, S0.slant][i], 1e-5))
    && near(mgr.uniforms.uShaftB.value.x, 0.1) && mgr.uniforms.uShaftB.value.w === 1 && near(mgr.uniforms.uShaftC.value.z, 3)
    && near(mgr.uniforms.uShaftColor.value.x, hexToLinearTest('#ffd9a0')[0], 1e-5) && near(mgr.uniforms.uDustColor.value.x, hexToLinearTest('#ffe9c4')[0], 1e-5)
    && mgr.uniforms.uDustB.value.y === 1 && near(mgr.uniforms.uDustA.value.w, 0.7));
  check('shafts create: stats drawCallsAdded 2 · textures 0 · geometries 2 · mappedUniforms 9 · lightsAdded 0 · rebuilds 1',
    st.drawCallsAdded === 2 && st.shaftDrawCalls === 1 && st.dustDrawCalls === 1 && st.textures === 0 && st.textureMemoryMB === 0
    && st.geometries === 2 && st.mappedUniforms === 9 && st.lightsAdded === 0 && st.rebuilds === 1 && st.renderTargets === 0 && st.vertexCount === 36);
  const p = new THREE.Object3D();
  const g = mgr.attach(p);
  check('shafts attach: group parent · detach', g === mgr.group && mgr.group.parent === p && mgr.getState().attached === true && mgr.detach() === true && mgr.group.parent === null && mgr.getState().attached === false);
  mgr.seek(2.0);
  check('shafts seek(2): time 2 · uniform time 2', mgr.getState().time === 2 && mgr.uniforms.uShaftTime.value === 2 && mgr.seek(-1) === false);
  mgr.update(1.0);
  check('shafts update(dt) 클램프: dt 1 → 0.25 만 진행', near(mgr.getState().time, 2.25, 1e-6));
  mgr.setEnabled(false);
  check('shafts setEnabled(false): uShaftB.w 0 · uDustB.y 0 · update 정지', mgr.uniforms.uShaftB.value.w === 0 && mgr.uniforms.uDustB.value.y === 0
    && mgr.update(0.1).time === 2.25 && mgr.setEnabled(true) === true && mgr.uniforms.uShaftB.value.w === 1);
  check('shafts setPreset(sanctum): preset·color·uniform·stats 갱신', mgr.setPreset('sanctum') === true && mgr.getState().preset === 'sanctum'
    && mgr.getState().color === '#cfe3ff' && near(mgr.uniforms.uShaftB.value.x, 0.1) && mgr.setPreset('nope') === false);
  mgr.setShafts(5);
  check('shafts setShafts(5): rebuild → 정점 60 · rebuilds 3', mgr.shaftGeometry.attributes.position.count === 60 && mgr.getStats().rebuilds === 3);
  mgr.setDustCount(0);
  check('shafts setDustCount(0): 먼지 제거 · drawCallsAdded 1 · points 0', mgr.dustPoints === null && mgr.getStats().drawCallsAdded === 1 && mgr.getStats().points === 0 && mgr.getStats().geometries === 1);
  mgr.setDustCount(16);
  check('shafts setDustCount(16): 먼지 재생성 16 · drawCallsAdded 2', mgr.dustPoints !== null && mgr.dustGeometry.attributes.position.count === 16 && mgr.getStats().drawCallsAdded === 2);
  check('shafts setters: clamp · invalid false · color invalid false', mgr.setOpacity(9) === true && near(mgr.getState().opacity, 0.6) && mgr.uniforms.uShaftB.value.x === 0.6
    && mgr.setOpacity('x') === false && mgr.setColor('bad') === false && mgr.setColor('#112233') === true && mgr.getState().color === '#112233'
    && mgr.setEdgePower(9) === true && mgr.getState().edgePower === 4 && mgr.setBarCount(9) === true && mgr.getState().barCount === 8
    && mgr.setSlant(9) === true && mgr.getState().slant === 1.4 && mgr.setDustSize(99) === true && mgr.getState().dustSize === 40 && mgr.setDustColor('#abcdef') === true);
  const d1 = mgr.dispose(); const d2 = mgr.dispose();
  check('shafts dispose: 멱등 · report(light_shafts · disposed · drawCallsAdded · textures 0 · errors 0) · group 비움', d1 === d2 && d1.disposed === true
    && d1.kind === 'light_shafts' && d1.textures === 0 && d1.lightsAdded === 0 && d1.errors === 0 && mgr.group.children.length === 0 && mgr.getStats().disposed === true);
}

/* ════════════════════ 3. ② WaterStepRippleV49 ════════════════════ */
const R0 = normalizeStepRippleOptions();
check('ripple defaults puddle: opacity 0.62 · life 0.85 · start 0.22 · end 1.35 · width 0.13 · expand 2.2 · fade 1.5 · soft 0.55 · rps 2 · max 8', R0.preset === 'puddle'
  && R0.opacity === 0.62 && R0.life === 0.85 && R0.startRadius === 0.22 && R0.endRadius === 1.35 && R0.ringWidth === 0.13
  && R0.expandPower === 2.2 && R0.fadePower === 1.5 && R0.edgeSoftness === 0.55 && R0.ringsPerStep === 2 && R0.maxRings === 8
  && R0.strength === 1 && R0.yOffset === 0.02 && R0.color === '#bfe8ff' && R0.seed === 0 && R0.name === 'v49_step_ripples' && Object.isFrozen(R0));
check('ripple presets coast/rainStone', RIPPLE_PRESETS.coast.life === 1.05 && RIPPLE_PRESETS.coast.endRadius === 1.75 && RIPPLE_PRESETS.coast.ringsPerStep === 3
  && RIPPLE_PRESETS.rainStone.life === 0.62 && RIPPLE_PRESETS.rainStone.color === '#cfe0f2' && RIPPLE_PRESETS.rainStone.ringsPerStep === 2);
throwsType(() => normalizeStepRippleOptions({ preset: 'nope' }), TypeError, 'ripple unknown preset throws TypeError');
throwsType(() => normalizeStepRippleOptions({ bogus: 1 }), TypeError, 'ripple unknown option throws TypeError');
throwsType(() => normalizeStepRippleOptions({ maxRings: 9 }), RangeError, 'ripple maxRings 9 throws RangeError');
throwsType(() => normalizeStepRippleOptions({ maxRings: 2.2 }), TypeError, 'ripple maxRings non-int throws TypeError');
throwsType(() => normalizeStepRippleOptions({ ringsPerStep: 4 }), RangeError, 'ripple ringsPerStep 4 throws RangeError');
throwsType(() => normalizeStepRippleOptions({ opacity: 0 }), RangeError, 'ripple opacity 0 throws RangeError');
throwsType(() => normalizeStepRippleOptions({ startRadius: 1.2, endRadius: 0.9 }), RangeError, 'ripple endRadius <= startRadius throws RangeError');
const R1 = normalizeStepRippleOptions({ preset: 'coast', maxRings: 6, seed: 3 });
check('ripple opts override: coast 6 rings · seed 3', R1.preset === 'coast' && R1.maxRings === 6 && R1.seed === 3 && R1.ringsPerStep === 3);
{
  const a0 = rippleSampleCPU(0, 0.22, R0);
  const a0c = rippleSampleCPU(0, 2.0, R0);
  const midR = rippleSampleCPU(0.5, 0, R0).radius;
  const aMid = rippleSampleCPU(0.5, midR, R0);
  const a1 = rippleSampleCPU(1, 1.35, R0);
  check('rippleSampleCPU: age 0 radius=start 0.22 · age 1 radius=end 1.35 · ease 단조', a0.radius === 0.22 && a1.radius === 1.35 && a0.ease === 0 && a1.ease === 1
    && aMid.radius > 0.22 && aMid.radius < 1.35);
  check('rippleSampleCPU: 링 중심(dist≈radius) band 1 · 먼 곳 band 0 · age 1 fade 0 · age 0 alpha=opacity', a0.band === 1 && a0c.band === 0
    && aMid.band === 1 && aMid.radius === midR && a1.fade === 0 && a1.alpha === 0 && near(a0.alpha, 0.62, 1e-4));
  check('rippleSampleCPU: 반경 밖(dist=radius+ringWidth 이상) band 0', rippleSampleCPU(0.5, midR + R0.ringWidth + 0.05, R0).band === 0);
  check('rippleSampleCPU: strength 배율 · enabled false → 0 · 동결', near(rippleSampleCPU(0, 0.22, R0, 0.5).alpha, 0.31, 1e-4)
    && rippleSampleCPU(0, 0.22, Object.assign({}, R0, { enabled: false })).alpha === 0 && Object.isFrozen(a0));
}
{
  const mgr = createStepRipples(THREE, { preset: 'puddle' });
  const st = mgr.getStats();
  check('ripple create: 그룹/mesh · 정점 8×6=48 · attr position/aRipple(4)/aRippleMeta(2)', mgr.group.name === 'v49_step_ripple_group' && mgr.mesh instanceof THREE.Mesh
    && mgr.geometry.attributes.position.count === 48 && mgr.geometry.attributes.aRipple.itemSize === 4 && mgr.geometry.attributes.aRippleMeta.itemSize === 2
    && mgr.geometry.attributes.position.count === mgr.geometry.attributes.aRipple.count);
  check('ripple create: material Additive · depthWrite false · DoubleSide · toneMapped false · uniform 4', mgr.material instanceof THREE.ShaderMaterial
    && mgr.material.blending === THREE.AdditiveBlending && mgr.material.depthWrite === false && mgr.material.side === THREE.DoubleSide
    && mgr.material.toneMapped === false && RIPPLE_UNIFORM_NAMES.every((n) => mgr.uniforms[n] && mgr.uniforms[n].value !== undefined)
    && near(mgr.uniforms.uRippleB.value.x, 0.62) && near(mgr.uniforms.uRippleA.value.y, 1.35) && mgr.uniforms.uRippleC.value.x === 1);
  check('ripple create: stats drawCallsAdded 1 · textures 0 · maxRings 8 · mappedUniforms 4 · poolRebuilds 0 · rebuilds 1',
    st.drawCallsAdded === 1 && st.textures === 0 && st.maxRings === 8 && st.mappedUniforms === 4 && st.poolRebuilds === 0 && st.rebuilds === 1 && st.vertexCount === 48);
  const parent = new THREE.Object3D();
  mgr.attach(parent);
  check('ripple attach: group parent · detach', mgr.group.parent === parent && mgr.getState().attached === true && mgr.detach() === true && mgr.group.parent === null);
  const idx0 = mgr.spawn({ x: -2, z: 0.5 });
  check('ripple spawn(object): 첫 슬롯 0 · ringsPerStep 2겹 생성 · ringsSpawned 2 · 기본 strength 1', idx0 === 0 && mgr.getStats().ringsSpawned === 2
    && mgr.getState().ages[0] === 0 && mgr.getState().ages[1] < 0 && mgr.getState().active[0] === true && mgr.getState().active[1] === false);
  const attr0 = mgr.geometry.attributes.aRipple.array;
  check('ripple spawn: aRipple attr center/active · aRippleMeta strength/centerY', near(attr0[0], -2, 1e-6) && near(attr0[1], 0.5, 1e-6) && attr0[3] === 1
    && near(attr0[4], -2, 1e-6) && near(attr0[8 + 1], 0.5, 1e-6) && near(mgr.geometry.attributes.aRippleMeta.array[0], 1, 1e-6)
    && near(mgr.geometry.attributes.aRippleMeta.array[1], 0.02, 1e-6) && near(mgr.geometry.attributes.aRippleMeta.array[12], 0.82, 1e-6));
  mgr.update(0.14);
  check('ripple update(0.14): 지연 겹 age −0.119 → −0.021+0.14 … 활성 · 첫 겹 age 0.14 · activeRings 2', mgr.getState().activeRings === 2 && near(mgr.getState().ages[0], 0.14, 1e-4));
  mgr.update(0.25);
  const after = mgr.getState();
  check('ripple update 클램프(0.25): ages[0] 0.39 · ageNorm 0.39/0.85', near(after.ages[0], 0.39, 1e-4) && near(mgr.geometry.attributes.aRipple.array[2], 0.39 / 0.85, 1e-4));
  mgr.spawn([1.5, 0, -0.5]);
  mgr.spawn(new THREE.Object3D());
  mgr.spawn({ x: 2, z: 2 }, 0.5, 0.05);
  mgr.spawn({ x: -1, z: 1 });
  const stAfter = mgr.getStats();
  check('ripple 풀: 8슬롯 초과 spawn → recycles ≥ 2 · activeRings ≤ 8 · poolRebuilds 0 · ringsSpawned 10', stAfter.ringsSpawned === 10
    && stAfter.recycles >= 2 && mgr.getState().activeRings <= 8 && stAfter.poolRebuilds === 0 && mgr.getState().maxRings === 8);
  mgr.update(2.0);
  check('ripple update(2.0) 클램프 0.25 · 수명 경과 슬롯 회수', mgr.getState().activeRings <= 8);
  for (let i = 0; i < 8; i += 1) mgr.update(0.25);
  check('ripple 수명 경과: activeRings 0 (최대 2초 경과)', mgr.getState().activeRings === 0);
  mgr.spawn({ x: 0, z: 0 });
  const cl = mgr.clear();
  check('ripple clear: 활성 링 반환(≥1) · activeRings 0 · clears 1', cl >= 1 && mgr.getState().activeRings === 0 && mgr.getStats().clears === 1);
  mgr.setMaxRings(6);
  check('ripple setMaxRings(6): rebuild 정점 36 · rebuilds 2 · slots 6', mgr.geometry.attributes.position.count === 36 && mgr.getStats().rebuilds === 2 && mgr.getState().maxRings === 6);
  check('ripple setters: start/end 불변식 · clamp · invalid false', mgr.setStartRadius(0.3) === true && near(mgr.getState().startRadius, 0.3)
    && mgr.setEndRadius(2.2) === true && near(mgr.getState().endRadius, 2.2) && mgr.setEndRadius(0.4) === true && near(mgr.getState().endRadius, 0.4)
    && mgr.setStartRadius(1.0) === false && near(mgr.getState().startRadius, 0.3)
    && mgr.setOpacity(99) === true && near(mgr.getState().opacity, 1) && mgr.setColor('bad') === false && mgr.setColor('#00ffcc') === true
    && mgr.setRingsPerStep(9) === true && mgr.getState().ringsPerStep === 3 && mgr.setLife('a') === false && mgr.setEnabled(false) === true
    && mgr.spawn({ x: 0, z: 0 }) === -1 && mgr.setEnabled(true) === true);
  mgr.setPreset('rainStone');
  check('ripple setPreset(rainStone): color·life·uniform 갱신 · preset 유지', mgr.getState().preset === 'rainStone' && mgr.getState().color === '#cfe0f2'
    && near(mgr.getState().life, 0.62) && mgr.setPreset('nope') === false);
  const d1 = mgr.dispose(); const d2 = mgr.dispose();
  check('ripple dispose: 멱등 · report(step_ripple · disposed · drawCallsAdded 1 · textures 0 · errors 0) · group 비움', d1 === d2 && d1.disposed === true
    && d1.kind === 'step_ripple' && d1.drawCallsAdded === 1 && d1.textures === 0 && d1.lightsAdded === 0 && d1.errors === 0 && mgr.group.children.length === 0);
}

/* ════════════════════ 4. ③ BossPhaseAtmosphereV49 ════════════════════ */
const A0 = normalizePhaseAtmosphereOptions();
check('phase defaults: standard · duration 1.8 · strengths 1 · scales 1 · name', A0.preset === 'standard' && A0.duration === 1.8
  && A0.fogStrength === 1 && A0.skyStrength === 1 && A0.keyStrength === 1 && A0.keyIntensityScale === 1
  && A0.fogDensityScale === 1 && A0.name === 'v49_phase_atmosphere' && Object.isFrozen(A0));
check('phase preset standard: phase1 #16202e/#0d1420/#dfe8ff · 1.0/1.0 → phase2 #2a1d1c/#1a1010/#ffd9b0 · 0.94/1.25 → enrage #3a1212/#240a0a/#ff8a6a · 1.15/1.58',
  PHASE_PRESETS.standard.phase1.fogColor === '#16202e' && PHASE_PRESETS.standard.phase1.skyColor === '#0d1420'
  && PHASE_PRESETS.standard.phase1.keyColor === '#dfe8ff' && PHASE_PRESETS.standard.phase1.keyIntensity === 1
  && PHASE_PRESETS.standard.phase2.fogColor === '#2a1d1c' && PHASE_PRESETS.standard.phase2.keyColor === '#ffd9b0'
  && PHASE_PRESETS.standard.phase2.keyIntensity === 0.94 && PHASE_PRESETS.standard.phase2.fogDensity === 1.25
  && PHASE_PRESETS.standard.enrage.fogColor === '#3a1212' && PHASE_PRESETS.standard.enrage.skyColor === '#240a0a'
  && PHASE_PRESETS.standard.enrage.keyColor === '#ff8a6a' && PHASE_PRESETS.standard.enrage.keyIntensity === 1.15
  && PHASE_PRESETS.standard.enrage.fogDensity === 1.58);
check('phase presets sanctum/abyss', PHASE_PRESETS.sanctum.enrage.keyColor === '#e0a8ff' && PHASE_PRESETS.sanctum.phase2.keyColor === '#ffe0a0'
  && PHASE_PRESETS.abyss.enrage.fogColor === '#33120f' && PHASE_PRESETS.abyss.phase1.keyColor === '#bfe6e0');
throwsType(() => normalizePhaseAtmosphereOptions({ preset: 'nope' }), TypeError, 'phase unknown preset throws TypeError');
throwsType(() => normalizePhaseAtmosphereOptions({ bogus: 1 }), TypeError, 'phase unknown option throws TypeError');
throwsType(() => normalizePhaseAtmosphereOptions({ duration: 0.1 }), RangeError, 'phase duration 0.1 throws RangeError');
throwsType(() => normalizePhaseAtmosphereOptions({ fogStrength: 1.5 }), RangeError, 'phase fogStrength 1.5 throws RangeError');
throwsType(() => normalizePhaseAtmosphereOptions({ keyIntensityScale: 3 }), RangeError, 'phase keyIntensityScale 3 throws RangeError');
throwsType(() => normalizePhaseAtmosphereOptions({ fogDensityScale: 4 }), RangeError, 'phase fogDensityScale 4 throws RangeError');
const A1 = normalizePhaseAtmosphereOptions({ preset: 'sanctum', duration: 2.5, fogStrength: 0.5, skyStrength: 0.25, keyStrength: 0.75, keyIntensityScale: 1.2, fogDensityScale: 0.8 });
check('phase opts override: sanctum 2.5 · strengths · scales', A1.preset === 'sanctum' && A1.duration === 2.5 && A1.fogStrength === 0.5 && A1.skyStrength === 0.25 && A1.keyStrength === 0.75 && A1.keyIntensityScale === 1.2 && A1.fogDensityScale === 0.8);
{
  const kw = linearRGBToKelvinCPU(hexToLinearTest('#ff8a6a'));
  const kc = linearRGBToKelvinCPU(hexToLinearTest('#dfe8ff'));
  const kf = linearRGBToKelvinCPU(hexToLinearTest('#e6f0ff'));
  check('linearRGBToKelvinCPU: 웜 키(#ff8a6a) < 쿨 키(#dfe8ff) · 정수 · 1500~12000', Number.isInteger(kw) && Number.isInteger(kc) && kw < kc && kw > 1500 && kc <= 12000 && kf > kw);
  const s0 = phaseAtmosphereSampleCPU(0, 'standard', A0, 'phase1', 'phase2');
  const s1 = phaseAtmosphereSampleCPU(1, 'standard', A0, 'phase1', 'phase2');
  const sh = phaseAtmosphereSampleCPU(0.5, 'standard', A0, 'phase1', 'phase2');
  check('phaseAtmosphereSampleCPU: p=0 → phase1 hex (#16202e/#0d1420/#dfe8ff) · p=1 → phase2 hex (#2a1d1c/#1a1010/#ffd9b0)', s0.fogHex === '#16202e'
    && s0.skyHex === '#0d1420' && s0.keyHex === '#dfe8ff' && s1.fogHex === '#2a1d1c' && s1.skyHex === '#1a1010' && s1.keyHex === '#ffd9b0');
  const expMid = hexToLinearTest('#16202e').map((v, i) => (v + hexToLinearTest('#2a1d1c')[i]) / 2);
  check('phaseAtmosphereSampleCPU: p=0.5 eased 0.5 · 선형 중점 · keyIntensityMul 0.97 · fogDensityMul 1.125', sh.eased === 50 / 100
    && sh.fog.every((v, i) => near(v, round4Test(expMid[i]), 1e-4)) && near(sh.keyIntensityMul, 0.97, 1e-4) && near(sh.fogDensityMul, 1.125, 1e-4));
  const origin = { fog: [0.01, 0.01, 0.02], sky: [0.005, 0.005, 0.01], key: [0.9, 0.9, 1.0] };
  const sm = phaseAtmosphereSampleCPU(1, 'sanctum', A1, 'phase1', 'phase2', origin);
  check('phaseAtmosphereSampleCPU: Strength 혼합(fog 0.5 · key 0.75) · scale 반영', near(sm.fog[0], (0.01 + hexToLinearTest('#2c2418')[0]) / 2, 1e-4)
    && near(sm.key[0], 0.9 + (hexToLinearTest('#ffe0a0')[0] - 0.9) * 0.75, 1e-4) && near(sm.keyIntensityMul, 0.95 * 1.2, 1e-4) && near(sm.fogDensityMul, 1.22 * 0.8, 1e-4));
  throwsType(() => phaseAtmosphereSampleCPU(0.5, 'nope', A0), TypeError, 'phaseAtmosphereSampleCPU unknown preset throws');
  throwsType(() => phaseAtmosphereSampleCPU(0.5, 'standard', A0, 'nope', 'phase2'), TypeError, 'phaseAtmosphereSampleCPU unknown phase throws');
}
function round4Test(v) { return Math.round(v * 10000) / 10000; }

/* ── ③ 생성기 (실제 r147) ── */
{
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f18);
  scene.fog = new THREE.FogExp2(0x0b0f18, 0.022);
  const key = new THREE.DirectionalLight(0xdfe8ff, 1.3);
  const origFog = scene.fog.color.clone();
  const origSky = scene.background.clone();
  const origKey = key.color.clone();
  const origFogRGB = [origFog.r, origFog.g, origFog.b];
  const origSkyRGB = [origSky.r, origSky.g, origSky.b];
  const origKeyRGB = [origKey.r, origKey.g, origKey.b];
  const origInt = key.intensity;
  const origDens = scene.fog.density;
  const atm = createPhaseAtmosphere(THREE, { preset: 'standard' });
  const att = atm.attach({ scene, keyLight: key });
  check('phase attach: Scene 자동 해석(fog/background) + keyLight · 반환 플래그', att.scene === true && att.fog === true && att.sky === true && att.keyLight === true);
  let st = atm.getState();
  check('phase attach: phase1 즉시 적용 — fogColor #16202e · skyColor #0d1420 · keyColor #dfe8ff · fogRGB 선형 일치',
    st.phase === 'phase1' && st.fogColor === '#16202e' && st.skyColor === '#0d1420' && st.keyColor === '#dfe8ff'
    && st.fogRGB.every((v, i) => near(v, round4Test(hexToLinearTest('#16202e')[i]), 1e-4))
    && near(st.keyIntensity, 1.3, 1e-4) && near(st.fogDensity, 0.022, 1e-5) && st.transitioning === false && st.progress === 1
    && st.attached.scene === true && st.attached.fog === true && st.attached.sky === true && st.attached.keyLight === true);
  check('phase attach: 실제 씬 Color components 갱신(선형 setRGB)', near(scene.fog.color.r, hexToLinearTest('#16202e')[0], 1e-5)
    && near(scene.fog.color.b, hexToLinearTest('#16202e')[2], 1e-5) && near(scene.background.r, hexToLinearTest('#0d1420')[0], 1e-5)
    && near(key.color.r, hexToLinearTest('#dfe8ff')[0], 1e-5));
  check('phase setPhase(phase2, 2.0): transitioning · progress 0 · transitions 1', atm.setPhase('phase2', 2.0) === true
    && atm.getState().phase === 'phase2' && atm.getState().fromPhase === 'phase1' && atm.getState().transitioning === true
    && atm.getState().progress === 0 && atm.getStats().transitions === 1 && atm.getState().duration === 2);
  // update(dt≤0.25) 클램프 — 1.0s 는 0.25s × 4회로 진행한다.
  let u1 = null;
  for (let i = 0; i < 4; i += 1) u1 = atm.update(0.25);
  st = atm.getState();
  const cpuMid = phaseAtmosphereSampleCPU(0.5, 'standard', A0, 'phase1', 'phase2', { fog: origFogRGB, sky: origSkyRGB, key: origKeyRGB });
  check('phase update(0.25×4 = 1.0s): progress 0.5 · eased 0.5 · 색·온도·강도 CPU 미러 일치', near(u1.progress, 0.5, 1e-4) && near(st.progress, 0.5, 1e-4)
    && st.fogRGB.every((v, i) => near(v, cpuMid.fog[i], 2e-3)) && st.skyRGB.every((v, i) => near(v, cpuMid.sky[i], 2e-3))
    && st.keyRGB.every((v, i) => near(v, cpuMid.key[i], 2e-3)) && Math.abs(st.keyKelvin - cpuMid.keyKelvin) <= 2
    && near(st.fogDensity, origDens * cpuMid.fogDensityMul, 2e-4) && near(st.keyIntensity, origInt * cpuMid.keyIntensityMul, 2e-4));
  let u2 = null;
  for (let i = 0; i < 4; i += 1) u2 = atm.update(0.25);
  st = atm.getState();
  check('phase update(1.0) 완료: phase2 색 #2a1d1c/#1a1010/#ffd9b0 · keyIntensity 1.3×0.94 · fogDensity 0.022×1.25 · transitioning false',
    u2.transitioning === false && st.transitioning === false && st.fogColor === '#2a1d1c' && st.skyColor === '#1a1010' && st.keyColor === '#ffd9b0'
    && near(st.keyIntensity, 1.3 * 0.94, 2e-4) && near(st.fogDensity, 0.022 * 1.25, 2e-5) && st.fromPhase === 'phase2');
  check('phase setPhase(enrage) + setProgress(0.5) + setProgress(1) → #3a1212 · 1.15 · 1.58', atm.setPhase('enrage', 2.0) === true
    && atm.setProgress(0.5) === true && near(atm.getState().progress, 0.5, 1e-4) && atm.getState().transitioning === true
    && atm.setProgress(1) === true && atm.getState().transitioning === false && atm.getState().fogColor === '#3a1212'
    && near(atm.getState().keyIntensity, 1.3 * 1.15, 2e-4) && near(atm.getState().fogDensity, 0.022 * 1.58, 1e-4));
  check('phase setPhase 숫자/별칭: 0→phase1 · 1→phase2 · "3"→enrage · 잘못된 값 false', atm.snap(0) === true && atm.getState().phase === 'phase1'
    && atm.snap('2') === true && atm.getState().phase === 'phase2' && atm.snap('3') === true && atm.getState().phase === 'enrage'
    && atm.setPhase('nope') === false && atm.snap(9) === false);
  atm.snap('phase1');
  check('phase snap(phase1): 원 팔레트 색 복원 · fogDensity 원본 1.0 배', atm.getState().fogColor === '#16202e' && near(atm.getState().fogDensity, 0.022, 1e-5)
    && near(atm.getState().keyIntensity, 1.3, 1e-4) && atm.getStats().appliedFrames > 0);
  check('phase setEnabled(false): 원본 색/강도/density 정확 복원 · setEnabled(true) 재적용', atm.setEnabled(false) === true
    && near(scene.fog.color.r, origFog.r, 1e-6) && near(scene.fog.color.g, origFog.g, 1e-6) && near(scene.fog.color.b, origFog.b, 1e-6)
    && near(scene.background.r, origSky.r, 1e-6) && near(scene.background.b, origSky.b, 1e-6)
    && near(key.color.r, origKey.r, 1e-6) && near(key.intensity, origInt, 1e-6) && near(scene.fog.density, origDens, 1e-8)
    && atm.getState().keyColor === linearToHexTest(origKeyRGB) && atm.setEnabled(true) === true && atm.getState().fogColor === '#16202e');
  atm.setPreset('sanctum');
  check('phase setPreset(sanctum): phase1 #1a2430/#101722/#e6f0ff 즉시 반영 · setPreset(nope) false', atm.getState().preset === 'sanctum'
    && atm.getState().fogColor === '#1a2430' && atm.getState().skyColor === '#101722' && atm.getState().keyColor === '#e6f0ff' && atm.setPreset('nope') === false);
  atm.setFogStrength(0);
  check('phase setFogStrength(0): fog 는 원본 유지 · sky/key 는 팔레트', near(scene.fog.color.r, origFog.r, 1e-6) && near(scene.fog.color.g, origFog.g, 1e-6)
    && near(scene.background.r, hexToLinearTest('#101722')[0], 1e-5) && near(key.color.r, hexToLinearTest('#e6f0ff')[0], 1e-5));
  atm.setFogStrength(1);
  atm.setKeyIntensityScale(2);
  check('phase setKeyIntensityScale(2): key.intensity = orig×phase×2', near(atm.getState().keyIntensity, origInt * 1.0 * 2, 1e-4) && atm.setKeyIntensityScale('x') === false);
  atm.setKeyIntensityScale(1);
  atm.setDuration(3.0);
  check('phase setDuration(3.0) · 접근자 clamp · invalid false', atm.getState().duration === 3 && atm.setDuration(99) === true && atm.getState().duration === 8
    && atm.setFogStrength(9) === true && atm.getState().fogStrength === 1 && atm.setSkyStrength(-1) === true && atm.getState().skyStrength === 0 && atm.setSkyStrength(1) === true);
  atm.setDuration(1.8);
  const st2 = atm.getStats();
  check('phase stats: drawCallsAdded 0 · passes 0 · textures 0 · renderTargets 0 · lightsAdded 0 · updates/transitions/appliedFrames/restores > 0',
    st2.drawCallsAdded === 0 && st2.passes === 0 && st2.textures === 0 && st2.textureMemoryMB === 0 && st2.renderTargets === 0 && st2.lightsAdded === 0
    && st2.updates > 0 && st2.transitions >= 2 && st2.appliedFrames > 0 && st2.restores >= 1);
  // dispose → 원본 정확 복원
  const d1 = atm.dispose(); const d2 = atm.dispose();
  check('phase dispose: 멱등 · report(phase_atmosphere · restored true · errors 0) · 원본 색/강도/density 완전 원복', d1 === d2 && d1.disposed === true
    && d1.kind === 'phase_atmosphere' && d1.restored === true && d1.drawCallsAdded === 0 && d1.lightsAdded === 0 && d1.textures === 0 && d1.errors === 0
    && near(scene.fog.color.r, origFog.r, 1e-7) && near(scene.fog.color.g, origFog.g, 1e-7) && near(scene.fog.color.b, origFog.b, 1e-7)
    && near(scene.background.r, origSky.r, 1e-7) && near(scene.background.g, origSky.g, 1e-7) && near(scene.background.b, origSky.b, 1e-7)
    && near(key.color.r, origKey.r, 1e-7) && near(key.color.g, origKey.g, 1e-7) && near(key.color.b, origKey.b, 1e-7)
    && near(key.intensity, origInt, 1e-7) && near(scene.fog.density, origDens, 1e-9) && atm.getStats().disposed === true);
}
{
  // Scene 직접 attach (fog/background 자동 · sky 없음)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020408);
  const atm = createPhaseAtmosphere(THREE, { preset: 'abyss', fogStrength: 0.6 });
  const r = atm.attach(scene);
  check('phase attach(scene): fog 없음 → sky 만 · bogus target throws TypeError', r.scene === true && r.fog === false && r.sky === true && r.keyLight === false
    && atm.getState().fogColor === null && atm.getState().skyColor === '#081214');
  throwsType(() => createPhaseAtmosphere(THREE, { duration: 1 }).attach({ sky: 123 }), TypeError, 'phase attach bad sky throws TypeError');
  throwsType(() => createPhaseAtmosphere(THREE, { duration: 1 }).attach({ fog: 123 }), TypeError, 'phase attach bad fog throws TypeError');
  const d = atm.dispose();
  check('phase dispose(scene attach): restored · sky 원본 복원', d.restored === true && near(scene.background.r, new THREE.Color(0x020408).r, 1e-7));
}

/* ════════════════════ 5. 통합 — 한 장면에서 세 매니저 함께 ════════════════════ */
{
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0e16);
  scene.fog = new THREE.FogExp2(0x0a0e16, 0.02);
  const key = new THREE.DirectionalLight(0xdfe8ff, 1.2);
  const origFog = scene.fog.color.clone();
  const origBg = scene.background.clone();
  const origKey = key.color.clone();
  const origInt = key.intensity;
  const origDens = scene.fog.density;
  const shafts = createLightShafts(THREE, { preset: 'catacomb', shafts: 2, dustCount: 24 });
  const ripple = createStepRipples(THREE, { preset: 'puddle' });
  const atm = createPhaseAtmosphere(THREE, { preset: 'standard' });
  shafts.attach(scene);
  ripple.attach(scene);
  atm.attach({ scene, keyLight: key });
  const RATION = { ok: true };
  ripple.spawn({ x: 0.5, z: 0.4 });
  ripple.update(0.2);
  shafts.seek(1.0);
  atm.setPhase('phase2', 1.0);
  atm.update(0.25); atm.update(0.25);
  const stats = { shafts: shafts.getStats(), ripple: ripple.getStats(), atm: atm.getStats() };
  check('통합: 세 매니저 구동 · drawCalls 2/1/0 · textures 0 · phase transitioning 0.5', stats.shafts.drawCallsAdded === 2
    && stats.ripple.drawCallsAdded === 1 && stats.atm.drawCallsAdded === 0 && stats.shafts.textures === 0 && stats.ripple.textures === 0
    && stats.atm.textures === 0 && atm.getState().transitioning === true && near(atm.getState().progress, 0.5, 1e-4) && ripple.getState().activeRings === 2);
  const dS = shafts.dispose(); const dR = ripple.dispose(); const dA = atm.dispose();
  check('통합 dispose: 3보고서 disposed · errors 0 · 씬 비움 · 분위기 원본 복원', dS.disposed && dR.disposed && dA.disposed && dS.errors === 0 && dR.errors === 0 && dA.errors === 0
    && scene.children.length === 0 && near(scene.fog.color.r, origFog.r, 1e-7) && near(scene.background.r, origBg.r, 1e-7)
    && near(key.color.r, origKey.r, 1e-7) && near(key.intensity, origInt, 1e-7) && near(scene.fog.density, origDens, 1e-9)
    && [shafts, ripple, atm].every((m) => m.getStats().disposed === true));
  RATION.ok = true;
}

console.log(`\n=== v4.9.17 (19탄) 계약 테스트: ${pass} PASS · ${fail} FAIL ===`);
if (fail > 0) process.exit(1);
