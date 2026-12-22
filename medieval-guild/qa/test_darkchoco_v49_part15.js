// test_darkchoco_v49_part15.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.13 (차기 15탄)
//   「날씨 순환 환경 디렉터 · 캐릭터 버프 오라(룬 링 + 프레넬 실루엣) · 모바일 셰이더 프리워밍 큐」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part15.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0)
//  · ① DarkChocoWeatherCycleV49 — 4상태(day/dusk/night/storm) · 옵션 fail-closed · CPU 미러(태양 방향·선형 색 보간·자동 순환) ·
//       setState 크로스페이드(smoothstep) · autoCycle 결정론 · applyTo(scene.fog·sun·ambient·torch·window·renderer) · dispose
//  · ② CharacterBuffAuraRimV49 — 프리셋(legendary/buff/enrage) · 옵션 fail-closed · 주입(제곱 프레넬 · 앵커 · 멱등) · CPU 미러 ·
//       실 r147 ShaderLib standard/physical onBeforeCompile(3 uniform · 훅 체이닝 · 캐시 키 · basic 스킵 · 원복) ·
//       룬 링 ShaderMaterial(공유 uniform · 배치 · 제거) · update/seek/세터/프리셋 · dispose 멱등
//  · ③ MobileShaderPrewarmV49 — 프리셋/옵션 fail-closed · CPU 미러(EMA · 배치 선택 · 프레임 계획) ·
//       material/object/callback 잡 · 예산 내 분할 · 우선순위 · 중복/상한 거부 · 오류 격리 · 실측 now · drainAll · dispose 멱등
//  · 통합: 세 매니저를 한 장면에서 함께 구동 + dispose 멱등
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  WEATHER_CYCLE_STATES, WEATHER_CYCLE_ORDER, WEATHER_CYCLE_DEFAULTS, WEATHER_CYCLE_RANGES, WEATHER_CYCLE_OPTION_KEYS,
  WEATHER_STATE_NUMERIC_KEYS, WEATHER_STATE_COLOR_KEYS,
  normalizeWeatherCycleOptions, weatherCycleEaseCPU, weatherCycleSunDirCPU, weatherCycleResolveStateCPU,
  weatherCycleBlendEnvCPU, weatherCycleAutoAtCPU, weatherCycleEnvAtCPU, createWeatherCycle, DarkChocoWeatherCycleV49,
  BUFF_AURA_PRESETS, BUFF_AURA_DEFAULTS, BUFF_AURA_RANGES, BUFF_AURA_OPTION_KEYS,
  AURA_RIM_UNIFORM_NAMES, AURA_RING_UNIFORM_NAMES, AURA_ALL_UNIFORM_NAMES, AURA_RIM_SHADER_SOURCES, AURA_RING_SHADER_SOURCES,
  AURA_RING_VERTEX_SHADER, AURA_RING_FRAGMENT_SHADER, AURA_RIM_PATCH_KEY, AURA_RIM_PROGRAM_KEY, AURA_RING_PROGRAM_KEY,
  normalizeBuffAuraOptions, injectAuraRimFragment, buffAuraPulseCPU, buffAuraFresnelCPU, buffAuraRingRotCPU, buffAuraRingSampleCPU,
  createBuffAuraRim, CharacterBuffAuraRimV49,
  PREWARM_PRESETS, PREWARM_DEFAULTS, PREWARM_RANGES, PREWARM_OPTION_KEYS, PREWARM_JOB_KINDS,
  normalizePrewarmOptions, prewarmEmaCPU, prewarmSelectBatchCPU, prewarmPlanCPU,
  createShaderPrewarm, MobileShaderPrewarmV49,
} from '../src/dungeon/darkchoco_weather_aura_prewarm_v49.js';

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
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_weather_aura_prewarm_v49.js', import.meta.url), 'utf8');
const hasMarker = (m, key) => String(m.customProgramCacheKey() || '').indexOf(key || 'v49_') >= 0;
const stdShader = () => ({ vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} });
const physShader = () => ({ vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} });

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no addEventListener / requestAnimationFrame / setTimeout / Date.now / performance.now', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_weather_aura_prewarm_v49' && MODULE_VERSION === '49.13.0');
check('default export carries all three builders + handles + mirrors', V49
  && V49.createWeatherCycle === createWeatherCycle && V49.createBuffAuraRim === createBuffAuraRim && V49.createShaderPrewarm === createShaderPrewarm
  && V49.DarkChocoWeatherCycleV49 === DarkChocoWeatherCycleV49 && V49.CharacterBuffAuraRimV49 === CharacterBuffAuraRimV49 && V49.MobileShaderPrewarmV49 === MobileShaderPrewarmV49
  && V49.weatherCycleBlendEnvCPU === weatherCycleBlendEnvCPU && V49.weatherCycleAutoAtCPU === weatherCycleAutoAtCPU
  && V49.injectAuraRimFragment === injectAuraRimFragment && V49.buffAuraRingSampleCPU === buffAuraRingSampleCPU
  && V49.prewarmPlanCPU === prewarmPlanCPU && V49.prewarmSelectBatchCPU === prewarmSelectBatchCPU
  && V49.AURA_RING_FRAGMENT_SHADER === AURA_RING_FRAGMENT_SHADER && V49.AURA_RIM_SHADER_SOURCES === AURA_RIM_SHADER_SOURCES
  && V49.WEATHER_CYCLE_STATES === WEATHER_CYCLE_STATES);
check('brief name handles exist & wired', ['DarkChocoWeatherCycleV49', 'CharacterBuffAuraRimV49', 'MobileShaderPrewarmV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && V49[k].id === k));
check('DarkChocoWeatherCycleV49 handle', DarkChocoWeatherCycleV49.create === createWeatherCycle && DarkChocoWeatherCycleV49.states === WEATHER_CYCLE_STATES
  && DarkChocoWeatherCycleV49.order === WEATHER_CYCLE_ORDER && DarkChocoWeatherCycleV49.defaults === WEATHER_CYCLE_DEFAULTS
  && DarkChocoWeatherCycleV49.ranges === WEATHER_CYCLE_RANGES && DarkChocoWeatherCycleV49.optionKeys === WEATHER_CYCLE_OPTION_KEYS);
check('CharacterBuffAuraRimV49 handle', CharacterBuffAuraRimV49.create === createBuffAuraRim && CharacterBuffAuraRimV49.presets === BUFF_AURA_PRESETS
  && CharacterBuffAuraRimV49.defaults === BUFF_AURA_DEFAULTS && CharacterBuffAuraRimV49.ranges === BUFF_AURA_RANGES
  && CharacterBuffAuraRimV49.rimUniformNames === AURA_RIM_UNIFORM_NAMES && CharacterBuffAuraRimV49.ringUniformNames === AURA_RING_UNIFORM_NAMES
  && CharacterBuffAuraRimV49.allUniformNames === AURA_ALL_UNIFORM_NAMES && CharacterBuffAuraRimV49.rimShaderSources === AURA_RIM_SHADER_SOURCES
  && CharacterBuffAuraRimV49.ringShaderSources === AURA_RING_SHADER_SOURCES && CharacterBuffAuraRimV49.patchKey === AURA_RIM_PATCH_KEY
  && CharacterBuffAuraRimV49.rimProgramKey === AURA_RIM_PROGRAM_KEY && CharacterBuffAuraRimV49.ringProgramKey === AURA_RING_PROGRAM_KEY);
check('MobileShaderPrewarmV49 handle', MobileShaderPrewarmV49.create === createShaderPrewarm && MobileShaderPrewarmV49.presets === PREWARM_PRESETS
  && MobileShaderPrewarmV49.defaults === PREWARM_DEFAULTS && MobileShaderPrewarmV49.ranges === PREWARM_RANGES
  && MobileShaderPrewarmV49.optionKeys === PREWARM_OPTION_KEYS && MobileShaderPrewarmV49.jobKinds === PREWARM_JOB_KINDS);
check('constants deeply frozen', isFrozenDeep(WEATHER_CYCLE_STATES) && isFrozenDeep(WEATHER_CYCLE_DEFAULTS) && isFrozenDeep(WEATHER_CYCLE_RANGES) && isFrozenDeep(WEATHER_CYCLE_ORDER)
  && isFrozenDeep(BUFF_AURA_PRESETS) && isFrozenDeep(BUFF_AURA_DEFAULTS) && isFrozenDeep(BUFF_AURA_RANGES) && isFrozenDeep(AURA_RIM_SHADER_SOURCES) && isFrozenDeep(AURA_RING_SHADER_SOURCES)
  && isFrozenDeep(AURA_ALL_UNIFORM_NAMES) && isFrozenDeep(PREWARM_PRESETS) && isFrozenDeep(PREWARM_DEFAULTS) && isFrozenDeep(PREWARM_RANGES) && isFrozenDeep(PREWARM_JOB_KINDS));
check('weather: 4 states order day→dusk→night→storm', WEATHER_CYCLE_ORDER.length === 4 && WEATHER_CYCLE_ORDER.join('>') === 'day>dusk>night>storm'
  && WEATHER_CYCLE_ORDER.every((s) => hasOwnSafe(WEATHER_CYCLE_STATES, s) && Object.isFrozen(WEATHER_CYCLE_STATES[s])));
function hasOwnSafe(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
check('weather: state keys complete (8 numeric + 4 color)', WEATHER_STATE_NUMERIC_KEYS.length === 8 && WEATHER_STATE_COLOR_KEYS.length === 4
  && WEATHER_CYCLE_ORDER.every((s) => WEATHER_STATE_COLOR_KEYS.every((k) => /^#[0-9a-f]{6}$/i.test(WEATHER_CYCLE_STATES[s][k]))));
check('aura: uniforms 7 (rim 3 + ring 5 − 공유 uAuraTime 1)', AURA_ALL_UNIFORM_NAMES.length === 7 && AURA_RIM_UNIFORM_NAMES.length === 3 && AURA_RING_UNIFORM_NAMES.length === 5
  && AURA_RIM_UNIFORM_NAMES.indexOf('uAuraTime') >= 0 && AURA_RING_UNIFORM_NAMES.indexOf('uAuraTime') >= 0 && AURA_RIM_PATCH_KEY === 'v49_buff_aura_rim_v1');
check('aura rim shader sources: 앵커 2 · 제곱 프레넬 실루엣 · 가산은 emissive만', AURA_RIM_SHADER_SOURCES.anchorPars === '#include <common>' && AURA_RIM_SHADER_SOURCES.anchorBody === '#include <emissivemap_fragment>'
  && AURA_RIM_SHADER_SOURCES.pars.indexOf('uAuraRimA') >= 0 && AURA_RIM_SHADER_SOURCES.pars.indexOf('uAuraTime') >= 0
  && AURA_RIM_SHADER_SOURCES.body.indexOf('pow( 1.0 - v49AuraNdv') >= 0 && AURA_RIM_SHADER_SOURCES.body.indexOf('v49AuraRim * v49AuraRim') >= 0
  && AURA_RIM_SHADER_SOURCES.body.indexOf('totalEmissiveRadiance +=') >= 0 && AURA_RIM_SHADER_SOURCES.body.indexOf('exp(') < 0);
check('aura ring shader: 룬 해시 3x3 · 회전 rot/spin · pulse · discard · 4 ring uniform', AURA_RING_FRAGMENT_SHADER.indexOf('uAuraRingA') >= 0 && AURA_RING_FRAGMENT_SHADER.indexOf('uAuraRingB') >= 0
  && AURA_RING_FRAGMENT_SHADER.indexOf('uAuraRingC') >= 0 && AURA_RING_FRAGMENT_SHADER.indexOf('uAuraRingColor') >= 0 && AURA_RING_FRAGMENT_SHADER.indexOf('v49AuraGlyphLayer') >= 0
  && AURA_RING_FRAGMENT_SHADER.indexOf('discard') >= 0 && AURA_RING_FRAGMENT_SHADER.indexOf('cos( rot )') >= 0 && AURA_RING_FRAGMENT_SHADER.indexOf('cos( spin )') >= 0
  && AURA_RING_FRAGMENT_SHADER.indexOf('sin( t * uAuraRingB.w') >= 0 && AURA_RING_VERTEX_SHADER.indexOf('vAuraUv = uv') >= 0);

/* ════════════════════ 2. ① DarkChocoWeatherCycleV49 ════════════════════ */
const W = normalizeWeatherCycleOptions();
check('weather defaults: state day · transitionSec 6 · holdSec 14 · autoCycle false · exposureScale 1 · name', W.state === 'day' && W.transitionSec === 6 && W.holdSec === 14 && W.autoCycle === false && W.exposureScale === 1 && W.name === 'v49_weather_cycle');
check('weather states: day brightest · night darkest ambient · storm densest fog · torch/window weight rises night', WEATHER_CYCLE_STATES.day.ambientIntensity > WEATHER_CYCLE_STATES.dusk.ambientIntensity
  && WEATHER_CYCLE_STATES.night.ambientIntensity < WEATHER_CYCLE_STATES.dusk.ambientIntensity && WEATHER_CYCLE_STATES.storm.fogDensity > WEATHER_CYCLE_STATES.day.fogDensity
  && WEATHER_CYCLE_STATES.night.torchGlow === 1 && WEATHER_CYCLE_STATES.night.windowGlow === 1 && WEATHER_CYCLE_STATES.dusk.sunElevation < 12 && WEATHER_CYCLE_STATES.day.sunElevation > 45);
check('weather options: null → defaults & frozen', normalizeWeatherCycleOptions(null).state === 'day' && Object.isFrozen(normalizeWeatherCycleOptions()));
check('weather options: autoCycle + custom override', normalizeWeatherCycleOptions({ state: 'storm', transitionSec: 2.5, autoCycle: true, exposureScale: 1.2 }).transitionSec === 2.5 && normalizeWeatherCycleOptions({ autoCycle: true }).autoCycle === true);
throwsType(() => normalizeWeatherCycleOptions([]), TypeError, 'weather options array → TypeError');
throwsType(() => normalizeWeatherCycleOptions({ nope: 1 }), TypeError, 'weather unknown option → TypeError');
throwsType(() => normalizeWeatherCycleOptions({ state: 'dawn' }), TypeError, 'weather unknown state → TypeError');
throwsType(() => normalizeWeatherCycleOptions({ transitionSec: 'fast' }), TypeError, 'weather transitionSec string → TypeError');
throwsType(() => normalizeWeatherCycleOptions({ transitionSec: 31 }), RangeError, 'weather transitionSec out of range → RangeError');
throwsType(() => normalizeWeatherCycleOptions({ holdSec: -1 }), RangeError, 'weather holdSec negative → RangeError');
throwsType(() => normalizeWeatherCycleOptions({ autoCycle: 'yes' }), TypeError, 'weather autoCycle non-bool → TypeError');
check('weatherCycleEaseCPU: 0→0 · 0.5→0.5 · 1→1 · clamp', weatherCycleEaseCPU(0) === 0 && weatherCycleEaseCPU(0.5) === 0.5 && weatherCycleEaseCPU(1) === 1 && weatherCycleEaseCPU(-2) === 0 && weatherCycleEaseCPU(3) === 1);
const dir90 = weatherCycleSunDirCPU(90, 0);
const dir0 = weatherCycleSunDirCPU(0, 0);
check('weatherCycleSunDirCPU: (90,0)→[0,1,0] · (0,0)→[0,0,1] · 단위 길이', near(dir90[0], 0) && near(dir90[1], 1) && near(dir90[2], 0) && near(dir0[0], 0) && near(dir0[1], 0) && near(dir0[2], 1)
  && near(Math.hypot(...weatherCycleSunDirCPU(58, 40)), 1, 1e-3));
const envDay = weatherCycleResolveStateCPU('day');
const envDusk = weatherCycleResolveStateCPU('dusk');
const envNight = weatherCycleResolveStateCPU('night');
const envStorm = weatherCycleResolveStateCPU('storm');
check('resolveStateCPU: hex + linear + sunDir frozen', envDay.state === 'day' && envDay.sunColor === '#fff2d4' && envDay.sunLinear.length === 3 && envDay.fogLinear.length === 3 && envDay.sunDir.length === 3 && Object.isFrozen(envDay) && Object.isFrozen(envDay.sunLinear));
throwsType(() => weatherCycleResolveStateCPU('nope'), TypeError, 'resolveStateCPU unknown → TypeError');
const midDayDusk = weatherCycleBlendEnvCPU(envDay, envDusk, 0.5);
check('blend mid: elevation mid 32.5 · intensity mid · color linear midpoint hex', near(midDayDusk.sunElevation, 32.5) && near(midDayDusk.sunIntensity, (WEATHER_CYCLE_STATES.day.sunIntensity + WEATHER_CYCLE_STATES.dusk.sunIntensity) / 2) && /^#[0-9a-f]{6}$/.test(midDayDusk.sunColor) && midDayDusk.sunColor !== envDay.sunColor && midDayDusk.sunColor !== envDusk.sunColor
  && midDayDusk.sunDir[1] > envDusk.sunDir[1] && midDayDusk.sunDir[1] < envDay.sunDir[1]);
check('blend clamp: t<0 → a · t>1 → b', weatherCycleBlendEnvCPU(envDay, envNight, -5).sunColor === envDay.sunColor && near(weatherCycleBlendEnvCPU(envDay, envNight, 9).sunIntensity, envNight.sunIntensity));
const auto0 = weatherCycleAutoAtCPU(0, W);
const autoMid = weatherCycleAutoAtCPU(14 + 3, W); // hold 14 + half transition (6/2=3)
const autoEnd = weatherCycleAutoAtCPU(20, W); // 14+6 → dusk hold 시작
const autoNight = weatherCycleAutoAtCPU(40, W); // 14+6+14+6=40 → night
const autoWrap = weatherCycleAutoAtCPU(80, W); // 4*20 = 80 → day
check('autoAt: t=0 day · 17s day→dusk blend 0.5 · 20s dusk · 40s night · 80s wrap day', auto0.from === 'day' && auto0.to === 'day' && auto0.blend === 0
  && autoMid.from === 'day' && autoMid.to === 'dusk' && near(autoMid.blend, 0.5) && autoEnd.state === 'dusk' && autoEnd.blend === 0
  && autoNight.state === 'night' && autoWrap.state === 'day' && autoWrap.index === 0);
check('autoAt env mirrors: envAt === autoAt.env', weatherCycleEnvAtCPU(17, W).sunColor === autoMid.env.sunColor && Object.isFrozen(auto0) && Object.isFrozen(auto0.env));

/* ── createWeatherCycle with real r147 ── */
const wc = createWeatherCycle(THREE, { state: 'day', transitionSec: 2 });
check('cycle state: day · enabled · not transitioning', wc.getState().state === 'day' && wc.getState().enabled === true && wc.getState().transitioning === false && Object.isFrozen(wc.getEnvironment()));
check('cycle setState: invalid false · valid dusk starts transition', wc.setState('dawn') === false && wc.getState().state === 'day' && wc.setState('dusk') === true && wc.getState().transitioning === true && wc.getState().to === 'dusk');
let wsnap = null;
for (let i = 0; i < 60; i += 1) wsnap = wc.update(1 / 60); // 1s of 2s → blend 0.5 (smoothstep(0.5)=0.5)
check('cycle update 1s: blend ≈ 0.5 · sunElevation ≈ mid · transitioning', near(wsnap.blend, 0.5, 0.01) && near(wsnap.environment.sunElevation, 32.5, 0.2) && wsnap.transitioning === true);
for (let i = 0; i < 60; i += 1) wsnap = wc.update(1 / 60); // 완료
check('cycle update 2s: state dusk · blend 0 · not transitioning', wsnap.state === 'dusk' && wsnap.blend === 0 && wsnap.transitioning === false && near(wsnap.environment.sunElevation, 7));
check('cycle setState dur 0: immediate snap', wc.setState('night', 0) === true && wc.getState().state === 'night' && wc.getEnvironment().sunColor === envNight.sunColor);
check('cycle update dt clamp/non-finite safe', wc.update('x') && wc.update(-5) && wc.getEnvironment().sunColor === envNight.sunColor);
check('cycle update/transition counters', wc.getStats().transitions >= 2 && wc.getStats().updates >= 120 && wc.getStats().drawCallsAdded === 0 && wc.getStats().lightsAdded === 0);
check('cycle setAutoCycle(true): resamples clock · auto sequence', wc.setAutoCycle(true) === true && wc.getState().autoCycle === true && wc.getState().state === 'day');
wc.seek(15); // transitionSec 2 → hold 14 + 전환 1s(절반) = 15
check('cycle seek(15) auto: day→dusk blend 0.5', near(wc.getState().blend, 0.5) && wc.getState().from === 'day' && wc.getState().to === 'dusk');
wc.seek(31); // seg 16 → 16(dusk) + 14(hold) = 30 + 1 = 31 → dusk→night 절반
check('cycle seek(31) auto: dusk→night 전환 중', wc.getState().from === 'dusk' && wc.getState().to === 'night' && near(wc.getState().blend, 0.5));
check('cycle setAutoCycle(false): stops auto', wc.setAutoCycle(false) === true && wc.getState().autoCycle === false);
wc.setState('storm', 0);
// applyTo targets
const fog = new THREE.FogExp2(0x000000, 0.01);
const applyScene = { fog };
const sun = new THREE.DirectionalLight(0xffffff, 1); applyScene.add ? null : null;
const amb = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
const torchMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xff8833, emissiveIntensity: 0.8 });
const windowMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffcc88, emissiveIntensity: 1.2 });
const rendererStub = { toneMappingExposure: 1.0 };
const applied = wc.applyTo({ scene: applyScene, sun, ambient: amb, torch: [torchMat], window: [windowMat], renderer: rendererStub, sunDistance: 20 });
check('applyTo returns env & writes fog(FogExp2) color/density', applied === wc.getEnvironment() && near(fog.density, envStorm.fogDensity, 1e-6) && near(fog.color.r, envStorm.fogLinear[0], 1e-3));
check('applyTo sun: position = sunDir*20 (y>0) · intensity · linear color', near(sun.intensity, envStorm.sunIntensity) && near(sun.position.length(), 20, 1e-2) && sun.position.y > 0 && near(sun.position.x, envStorm.sunDir[0] * 20, 0.01));
check('applyTo ambient(Hemisphere): sky/ground color + intensity', near(amb.intensity, envStorm.ambientIntensity) && near(amb.color.r, envStorm.ambientSkyLinear[0], 1e-3) && near(amb.groundColor.r, envStorm.ambientGroundLinear[0], 1e-3));
check('applyTo emissive weights: torch base0.8×0.85 · window base1.2×0.9', near(torchMat.emissiveIntensity, 0.8 * envStorm.torchGlow, 1e-6) && near(windowMat.emissiveIntensity, 1.2 * envStorm.windowGlow, 1e-6));
check('applyTo renderer exposure = base × env.exposure × exposureScale', near(rendererStub.toneMappingExposure, 1.0 * envStorm.exposure, 1e-6));
wc.applyTo({ torch: [torchMat], window: [windowMat], renderer: rendererStub, sun, ambient: amb, scene: applyScene });
check('applyTo idempotent emissive (base 고정 · 누적 없음)', near(torchMat.emissiveIntensity, 0.8 * envStorm.torchGlow, 1e-6));
wc.setEnabled(false);
check('cycle disabled: applyTo null · update no advance', wc.applyTo({ sun }) === null && near(wc.update(0.1).time, wc.getState().time, 1e-9));
throwsType(() => wc.update(0.1) && wc.setEnabled(true) && wc.applyTo(null), TypeError, 'applyTo null targets → TypeError');
const wcReport = wc.dispose();
const wcReport2 = wc.dispose();
check('cycle dispose idempotent', wcReport === wcReport2 && wcReport.disposed === true && wcReport.kind === 'weather_cycle' && wc.update(0.1) === null && wc.setState('day') === false);

/* ════════════════════ 3. ② CharacterBuffAuraRimV49 ════════════════════ */
const A = normalizeBuffAuraOptions();
check('aura defaults legendary: rimPower 2.8 · rimIntensity 0.62 · rimColor #ffd27a · ringOpacity 0.55 · runeCount 12 · rotSpeed 0.55', A.preset === 'legendary' && A.rimPower === 2.8 && A.rimIntensity === 0.62 && A.rimColor === '#ffd27a'
  && A.ringOpacity === 0.55 && A.ringColor === '#ffca6e' && A.ringRadius === 1.05 && A.runeCount === 12 && A.rotSpeed === 0.55 && A.pulseDepth === 0.22 && A.name === 'v49_buff_aura_rim');
check('aura presets buff/enrage: 청록 · 진홍 (enrage 가장 강함)', BUFF_AURA_PRESETS.buff.rimColor === '#8fe6ff' && BUFF_AURA_PRESETS.enrage.rimColor === '#ff5f4a'
  && BUFF_AURA_PRESETS.enrage.rimIntensity > BUFF_AURA_PRESETS.legendary.rimIntensity && BUFF_AURA_PRESETS.buff.rimIntensity < BUFF_AURA_PRESETS.legendary.rimIntensity
  && BUFF_AURA_PRESETS.enrage.ringRadius > BUFF_AURA_PRESETS.legendary.ringRadius);
check('aura options: null → defaults & frozen · preset override', normalizeBuffAuraOptions(null).preset === 'legendary' && Object.isFrozen(normalizeBuffAuraOptions()) && normalizeBuffAuraOptions({ preset: 'buff', rimIntensity: 0.3 }).preset === 'buff' && normalizeBuffAuraOptions({ preset: 'buff', rimIntensity: 0.3 }).rimIntensity === 0.3);
throwsType(() => normalizeBuffAuraOptions([]), TypeError, 'aura options array → TypeError');
throwsType(() => normalizeBuffAuraOptions({ nope: 1 }), TypeError, 'aura unknown option → TypeError');
throwsType(() => normalizeBuffAuraOptions({ preset: 'epic' }), TypeError, 'aura unknown preset → TypeError');
throwsType(() => normalizeBuffAuraOptions({ rimPower: 'high' }), TypeError, 'aura rimPower string → TypeError');
throwsType(() => normalizeBuffAuraOptions({ rimPower: 9 }), RangeError, 'aura rimPower out of range → RangeError');
throwsType(() => normalizeBuffAuraOptions({ runeCount: 4.5 }), TypeError, 'aura runeCount non-int → TypeError');
throwsType(() => normalizeBuffAuraOptions({ innerRadius: 0.95, outerRadius: 0.6 }), RangeError, 'aura innerRadius >= outerRadius → RangeError');
throwsType(() => normalizeBuffAuraOptions({ rimColor: 'gold' }), TypeError, 'aura rimColor hex 아님 → TypeError');

/* injectAuraRimFragment */
const injStd = injectAuraRimFragment(THREE.ShaderLib.standard.fragmentShader);
check('injectAuraRimFragment(standard): anchor 1개씩 · uniform 3 · 제곱 프레넬 · totalEmissiveRadiance 가산', injStd.indexOf('#include <common>\nuniform float uAuraTime;') >= 0
  && injStd.indexOf('uniform vec4 uAuraRimA;') >= 0 && injStd.indexOf('uniform vec4 uAuraRimColor;') >= 0
  && injStd.indexOf('#include <emissivemap_fragment>\n{') >= 0 && injStd.indexOf('v49AuraRim = v49AuraRim * v49AuraRim;') >= 0
  && injStd.indexOf('totalEmissiveRadiance += uAuraRimColor.rgb') >= 0 && injStd.split('uAuraRimA').length - 1 === 4);
check('injectAuraRimFragment 멱등 (두 번째 주입 그대로)', injectAuraRimFragment(injStd) === injStd);
const injPhys = injectAuraRimFragment(THREE.ShaderLib.physical.fragmentShader);
check('injectAuraRimFragment(physical) ok · 앵커 없으면 throw', injPhys.indexOf('uAuraRimA') >= 0 && injPhys.indexOf('v49AuraRim') >= 0);
throwsType(() => injectAuraRimFragment(''), TypeError, 'inject empty → TypeError');
throwsType(() => injectAuraRimFragment('void main() {}'), Error, 'inject without anchors → Error');

/* CPU mirrors */
check('buffAuraPulseCPU: 범위 1-depth ~ 1 · 결정론', buffAuraPulseCPU(0, A) === buffAuraPulseCPU(0, A) && near(buffAuraPulseCPU(0, A), 1 - 0.5 * A.pulseDepth, 1e-9)
  && buffAuraPulseCPU(1.7, A) >= 1 - A.pulseDepth - 1e-9 && buffAuraPulseCPU(1.7, A) <= 1 + 1e-9);
const f0 = buffAuraFresnelCPU(0, A, 0), f5 = buffAuraFresnelCPU(0.5, A, 0), f9 = buffAuraFresnelCPU(0.9, A, 0), f1 = buffAuraFresnelCPU(1, A, 0);
check('buffAuraFresnelCPU: 실루엣(ndv 0) 강 · 중앙(0.9) 거의 0 · ndv 1 → 0 · 제곱 감쇠', f0 > 0 && f5 < f0 && f9 < f5 * 0.05 && f1 === 0
  && near(buffAuraFresnelCPU(0.2, A, 0), Math.pow(0.8, A.rimPower) ** 2 * A.rimIntensity * buffAuraPulseCPU(0, A), 1e-6));
check('buffAuraRingRotCPU: rot = t·rotSpeed · counter = -t·rotSpeed·counterSpin', near(buffAuraRingRotCPU(2, A, false), 2 * A.rotSpeed) && near(buffAuraRingRotCPU(2, A, true), -2 * A.rotSpeed * A.counterSpin));
const rsOuter = buffAuraRingSampleCPU(A.outerRadius, 0.31, 0.5, A);
const rsInner = buffAuraRingSampleCPU(A.innerRadius, 0.31, 0.5, A);
const rsCenter = buffAuraRingSampleCPU(0.05, 0.31, 0.5, A);
const rsGlyphZone = buffAuraRingSampleCPU((A.innerRadius + A.outerRadius) * 0.5, 0.31, 0.5, A);
check('buffAuraRingSampleCPU: 외곽/내곽 링 alpha>0 · 중심 0 · 룬 밴드 안에서 켜짐 · alpha ≤ ringOpacity', rsOuter.alpha > 0.1 && rsInner.alpha > 0.05 && rsCenter.alpha === 0 && rsGlyphZone.glyph >= 0 && rsOuter.alpha <= A.ringOpacity + 1e-6);
check('buffAuraRingSampleCPU: 시간에 따라 회전(다른 각) · 결정론', JSON.stringify(buffAuraRingSampleCPU(A.outerRadius, 0.31, 0.5, A)) === JSON.stringify(rsOuter)
  && (buffAuraRingSampleCPU((A.innerRadius + A.outerRadius) * 0.5, 0.11, 0.5, A).glyph !== buffAuraRingSampleCPU((A.innerRadius + A.outerRadius) * 0.5, 0.11, 1.7, A).glyph
      || buffAuraRingSampleCPU(A.innerRadius * 0.68, 0.11, 0.5, A).innerDash !== buffAuraRingSampleCPU(A.innerRadius * 0.68, 0.11, 1.7, A).innerDash
      || buffAuraRingSampleCPU(A.innerRadius * 0.68, 0.21, 0.5, A).innerDash !== buffAuraRingSampleCPU(A.innerRadius * 0.68, 0.21, 0.5 + 0.4, A).innerDash));

/* createBuffAuraRim with real r147 */
const aura = createBuffAuraRim(THREE, { preset: 'legendary' });
const auraState0 = aura.getState();
check('aura state: legendary · enabled · targets 0 · rings 0 · uniform 7', auraState0.preset === 'legendary' && auraState0.enabled === true && auraState0.targets === 0 && auraState0.rings === 0
  && aura.getStats().mappedUniforms === 7 && aura.getStats().rimUniforms === 3 && aura.getStats().ringUniforms === 5 && aura.getStats().textures === 0 && aura.getStats().lightsAdded === 0);
const auraOrigOB = THREE.MeshStandardMaterial.prototype.onBeforeCompile;
const bodyMat = new THREE.MeshStandardMaterial({ color: 0x455066, roughness: 0.6, metalness: 0.2 });
const ctrlMat = new THREE.MeshStandardMaterial({ color: 0x455066, roughness: 0.6, metalness: 0.2 });
const basicMat = new THREE.MeshBasicMaterial({ color: 0x223344 });
const bodyGroup = new THREE.Group();
const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.4), bodyMat); bodyGroup.add(bodyMesh);
const ctrlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.4), ctrlMat);
const basicMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), basicMat);
check('aura attach: material → 1 패치 · 중복 0 · basic 스킵 · 대조군 불변', aura.attach(bodyMat) === 1 && aura.attach(bodyMat) === 0 && aura.attach(basicMat) === 0
  && aura.getStats().attachedMaterials === 1 && hasMarker(bodyMat, AURA_RIM_PATCH_KEY) && !hasMarker(ctrlMat, AURA_RIM_PATCH_KEY) && !hasMarker(basicMat, AURA_RIM_PATCH_KEY));
const shStd = stdShader();
const prevOB = bodyMat.onBeforeCompile;
bodyMat.onBeforeCompile(shStd);
check('aura onBeforeCompile(standard): fragment 에 주입 · uniform 3개 공유 객체', shStd.fragmentShader.indexOf('uAuraRimA') >= 0 && shStd.vertexShader === THREE.ShaderLib.standard.vertexShader
  && shStd.uniforms.uAuraTime === aura.uniforms.uAuraTime && shStd.uniforms.uAuraRimA === aura.uniforms.uAuraRimA && shStd.uniforms.uAuraRimColor === aura.uniforms.uAuraRimColor
  && aura.getStats().compiled >= 1);
const shStd2 = stdShader();
bodyMat.onBeforeCompile(shStd2);
check('aura onBeforeCompile 멱등 (두 번 호출에 fragment 중복 주입 없음)', shStd2.fragmentShader === shStd.fragmentShader && shStd2.fragmentShader.split('uAuraRimA').length - 1 === 4);
const shPhys = physShader();
bodyMat.onBeforeCompile(shPhys);
check('aura onBeforeCompile(physical) · rim 색 선형 · 세기 pulse 반영', shPhys.fragmentShader.indexOf('v49AuraRim * v49AuraRim') >= 0 && aura.uniforms.uAuraRimA.value.x === A.rimPower
  && near(aura.uniforms.uAuraRimA.value.y, A.rimIntensity, 1e-6) && aura.uniforms.uAuraRimA.value.z === 1 && aura.uniforms.uAuraRimColor.value.x > 0.5);
// 훅 체이닝
let chained = 0;
const chainMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
chainMat.onBeforeCompile = function origHook(sh) { chained += 1; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n// origHook'); };
const chainOrigKey = chainMat.customProgramCacheKey;
aura.attach(chainMat);
const shChain = stdShader();
chainMat.onBeforeCompile(shChain);
check('aura 훅 체이닝: 이전 훅 호출 보존 · 두 주입 모두 존재 · 캐시 키에 원본+마커', chained === 1 && shChain.fragmentShader.indexOf('// origHook') >= 0 && shChain.fragmentShader.indexOf('uAuraRimA') >= 0
  && hasMarker(chainMat, AURA_RIM_PATCH_KEY) && chainMat.customProgramCacheKey() === (typeof chainOrigKey === 'function' ? chainOrigKey.call(chainMat) : '') + '|' + AURA_RIM_PATCH_KEY);
check('aura detach: 원복 · 체인 재질 원복', aura.detach(chainMat) === 1 && chainMat.onBeforeCompile !== chainOrigKey && aura.detach(bodyMat) === 1 && bodyMat.onBeforeCompile === auraOrigOB && bodyMat.customProgramCacheKey === THREE.MeshStandardMaterial.prototype.customProgramCacheKey && !hasMarker(bodyMat, AURA_RIM_PATCH_KEY));
aura.attach(bodyMat);
// 룬 링
const ring = aura.createRuneRing();
check('aura createRuneRing: Mesh + ShaderMaterial · XZ 회전 · scale ringRadius · 공유 uniform', ring.isMesh === true && ring.material.isShaderMaterial === true
  && near(ring.rotation.x, -Math.PI / 2) && near(ring.scale.x, A.ringRadius) && near(ring.scale.y, A.ringRadius) && near(ring.scale.z, A.ringRadius)
  && ring.material.uniforms.uAuraTime === aura.uniforms.uAuraTime && ring.material.uniforms.uAuraRingA === aura.uniforms.uAuraRingA && ring.material.uniforms.uAuraRingColor === aura.uniforms.uAuraRingColor
  && ring.material.blending === THREE.AdditiveBlending && ring.material.depthWrite === false && ring.material.transparent === true && ring.material.toneMapped === false);
check('aura createRuneRing: material programKey · 상태 rings 1', ring.material.name === 'v49_buff_aura_ring_mat' && ring.name === 'v49_aura_rune_ring' && aura.getState().rings === 1 && aura.getStats().ringDrawCalls === 1 && aura.getStats().geometries === 1);
const ringAttached = aura.attachRuneRing(bodyGroup, { footY: 0.03 });
check('aura attachRuneRing: 자식 추가 · y=footY · rings 2', ringAttached && ringAttached.parent === bodyGroup && near(ringAttached.position.y, 0.03) && aura.getState().rings === 2);
check('aura detachRuneRing: 링 1개 제거 · group 나머지 정리', aura.detachRuneRing(ring) === 1 && aura.getState().rings === 1 && ring.parent === null && aura.detachRuneRing(bodyGroup) === 1 && aura.getState().rings === 0 && bodyGroup.children.length === 1 && bodyGroup.children[0] === bodyMesh);
aura.attachRuneRing(bodyGroup, { radius: 1.3, footY: 0.02 });
// update / seek / pulse
let asnap = null;
for (let i = 0; i < 30; i += 1) asnap = aura.update(1 / 60); // 0.5s
check('aura update: time 0.5 · pulse/rimIntensity/rotation 반영 · ring rotation', near(asnap.time, 0.5) && near(asnap.ringRotation, 0.5 * A.rotSpeed, 0.001) && near(asnap.ringCounterRotation, -0.5 * A.rotSpeed * A.counterSpin, 0.001)
  && near(asnap.pulse, buffAuraPulseCPU(0.5, A), 0.001) && near(asnap.rimIntensity, A.rimIntensity * asnap.pulse, 0.001) && near(aura.uniforms.uAuraTime.value, 0.5) && near(aura.uniforms.uAuraRimA.value.w, 0.5));
check('aura seek: 1.25 · rAF motor 없음 · 비유한 false', aura.seek(1.25) === true && near(aura.uniforms.uAuraTime.value, 1.25) && aura.seek(-1) === false && aura.seek('x') === false);
// setters / preset
check('aura setters: clamp & reject', aura.setRimIntensity(0.4) === true && near(aura.uniforms.uAuraRimA.value.y, 0.4) && aura.setRimIntensity('x') === false
  && aura.setRimPower(9) === true && aura.uniforms.uAuraRimA.value.x === BUFF_AURA_RANGES.rimPower[1] && aura.setRingThickness(0.05) === true && near(aura.uniforms.uAuraRingC.value.x, 0.05)
  && aura.setRotSpeed('x') === false && aura.setRimColor('#00ff88') === true && aura.uniforms.uAuraRimColor.value.y > aura.uniforms.uAuraRimColor.value.x && aura.setRimColor('nope') === false);
aura.setPreset('enrage');
const auraRingAfter = bodyGroup.children.find((c) => c.name === 'v49_aura_rune_ring');
check('aura setPreset(enrage): 색·세기·반지름 갱신 · 링 스케일 갱신', aura.getState().preset === 'enrage' && near(aura.getState().rimIntensity, BUFF_AURA_PRESETS.enrage.rimIntensity) && aura.getState().rimColor === BUFF_AURA_PRESETS.enrage.rimColor
  && near(aura.uniforms.uAuraRimColor.value.x, 1.0, 0.05) && auraRingAfter && near(auraRingAfter.scale.x, BUFF_AURA_PRESETS.enrage.ringRadius));
check('aura setPreset invalid false', aura.setPreset('nope') === false);
aura.setPreset('legendary');
aura.setEnabled(false);
check('aura disabled: uniform enabled 0 · update 시간 정지', aura.uniforms.uAuraRimA.value.z === 0 && aura.uniforms.uAuraRingC.value.y === 0 && aura.update(0.1).time === aura.getState().time && aura.getState().enabled === false);
aura.setEnabled(true);
const aRep = aura.dispose();
const aRep2 = aura.dispose();
check('aura dispose: 멱등 · 재질 원복 · 링 제거 · 보고', aRep === aRep2 && aRep.disposed === true && aRep.kind === 'buff_aura_rim' && aRep.materials === 1 && aRep.rings === 1 && aRep.textures === 0 && aRep.drawCallsAdded === 0
  && bodyMat.onBeforeCompile === auraOrigOB && !hasMarker(bodyMat, AURA_RIM_PATCH_KEY) && bodyGroup.children.length === 1 && bodyGroup.children[0] === bodyMesh && aura.getStats().disposed === true && aura.attach(bodyMat) === 0);

/* ════════════════════ 4. ③ MobileShaderPrewarmV49 ════════════════════ */
const P = normalizePrewarmOptions();
check('prewarm defaults: preset default · budgetMs 4 · maxJobsPerFrame 8 · defaultCostMs 2 · maxJobs 128 · alpha 0.35 · now null', P.preset === 'default' && P.budgetMs === 4 && P.maxJobsPerFrame === 8 && P.defaultCostMs === 2
  && P.maxJobs === 128 && P.alpha === 0.35 && P.now === null && P.name === 'v49_shader_prewarm');
check('prewarm presets mobile/desktop: 1.5ms/2 · 8ms/16', PREWARM_PRESETS.mobile.budgetMs === 1.5 && PREWARM_PRESETS.mobile.maxJobsPerFrame === 2 && PREWARM_PRESETS.desktop.budgetMs === 8 && PREWARM_PRESETS.desktop.maxJobsPerFrame === 16);
check('prewarm options: override & now fn', normalizePrewarmOptions({ preset: 'mobile', budgetMs: 3, now: () => 0 }).budgetMs === 3 && typeof normalizePrewarmOptions({ now: () => 0 }).now === 'function');
throwsType(() => normalizePrewarmOptions([]), TypeError, 'prewarm options array → TypeError');
throwsType(() => normalizePrewarmOptions({ nope: 1 }), TypeError, 'prewarm unknown option → TypeError');
throwsType(() => normalizePrewarmOptions({ preset: 'console' }), TypeError, 'prewarm unknown preset → TypeError');
throwsType(() => normalizePrewarmOptions({ budgetMs: 0 }), RangeError, 'prewarm budgetMs 0 → RangeError');
throwsType(() => normalizePrewarmOptions({ maxJobsPerFrame: 2.5 }), TypeError, 'prewarm maxJobsPerFrame non-int → TypeError');
throwsType(() => normalizePrewarmOptions({ now: 123 }), TypeError, 'prewarm now non-fn → TypeError');
check('prewarmEmaCPU: prev 비유한 → actual · 가중 평균 · 음수 0 클램프', prewarmEmaCPU(null, 5, 0.4) === 5 && near(prewarmEmaCPU(10, 20, 0.3), 13) && near(prewarmEmaCPU(10, -3, 0.3), 7));
check('prewarmSelectBatchCPU: empty 0 · 첫 잡 초과해도 1 · 예산 채움 · 상한', prewarmSelectBatchCPU([], 4, 8).count === 0 && prewarmSelectBatchCPU([9, 1], 4, 8).count === 1 && near(prewarmSelectBatchCPU([9], 4, 8).usedMs, 9)
  && prewarmSelectBatchCPU([2, 2, 2, 2, 2], 4, 8).count === 2 && prewarmSelectBatchCPU([1, 1, 1, 1, 1], 10, 3).count === 3 && prewarmSelectBatchCPU([1, 1, 1], 10, 3).usedMs === 3);
const plan = prewarmPlanCPU([2, 2, 2, 2, 2, 1.5, 1.5, 1.5], 4, 8);
check('prewarmPlanCPU: [2,2]→[2,2]→[2,1.5]→[1.5,1.5] 4프레임', plan.totalFrames === 4 && plan.totalJobs === 8 && plan.frames[0].count === 2 && plan.frames[1].count === 2 && plan.frames[2].count === 2 && plan.frames[3].count === 2
  && plan.frames.every((f) => f.usedMs <= 4 + 1e-9) && plan.frames[2].start === 4 && plan.frames[3].start === 6);

function makeMockRenderer() {
  const calls = [];
  return { calls, compile(scene, camera) { calls.push({ scene, camera }); return undefined; } };
}
const mockRenderer = makeMockRenderer();
const pre = createShaderPrewarm(THREE, mockRenderer, { budgetMs: 4, defaultCostMs: 2, maxJobsPerFrame: 8 });
check('prewarm init: state complete false · budget 4 · disposed false', pre.getState().complete === false && pre.getState().budgetMs === 4 && pre.getState().total === 0 && pre.pending() === 0 && pre.getStats().disposed === false);
const pm1 = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.5 });
const pm2 = new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.5 });
const pm3 = new THREE.MeshBasicMaterial({ color: 0x555555 });
const enq1 = pre.enqueueMaterial('skillAura', pm1);
const enq2 = pre.enqueueMaterial('bossPhase', pm2, { priority: 5 });
const enq3 = pre.enqueueMaterial('shock', pm3, { costMs: 1 });
const group = new THREE.Group();
group.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: 0x22aa66 })));
const enq4 = pre.enqueueObject('bossModel', group);
let cbSnap = null;
const enq5 = pre.enqueueCallback('custom', (s) => { cbSnap = { frame: s.frame, id: s.id, hasThree: s.THREE === THREE, hasRenderer: s.renderer === mockRenderer }; }, { costMs: 1 });
check('prewarm enqueue: 5 잡 ok · 중복 거부 · kinds', enq1.ok && enq2.ok && enq3.ok && enq4.ok && enq5.ok && enq2.priority === 5 && pre.pending() === 5
  && pre.enqueueMaterial('skillAura', pm1).reason === 'duplicate' && pre.getStats().rejects === 1);
throwsType(() => pre.enqueueMaterial('x', null), TypeError, 'prewarm enqueueMaterial null → TypeError');
throwsType(() => pre.enqueue({ id: 'bad' }), TypeError, 'prewarm enqueue no material/root/run → TypeError');
throwsType(() => pre.enqueue({ id: 'bad2', run: 'nope' }), TypeError, 'prewarm enqueue run non-fn → TypeError');
throwsType(() => pre.enqueue({ id: '__proto__', run: () => {} }), TypeError, 'prewarm enqueue forbidden id → TypeError');
throwsType(() => pre.enqueue({ id: 'bad3', run: () => {}, costMs: 0 }), RangeError, 'prewarm enqueue costMs 0 → RangeError');
const tick1 = pre.tickFrame();
// 우선순위: bossPhase(2) · skillAura(2) → 합 4 (budget 4). 나머지(1,2,1)는 다음 프레임
check('prewarm tick1: 우선순위 bossPhase·skillAura 2개 · used 4 · 예산 준수 · partial', tick1.ran === 2 && tick1.usedMs === 4 && tick1.ids[0] === 'bossPhase' && tick1.ids[1] === 'skillAura'
  && mockRenderer.calls.length === 2 && pre.isWarm('bossPhase') === true && pre.isWarm('skillAura') === true && pre.pending() === 3 && near(pre.progress(), 0.4) && tick1.complete === false);
check('prewarm tick1 compile: material 잡은 warmScene·warmCamera 로 compile', mockRenderer.calls[0].scene === pre.warmScene && mockRenderer.calls[0].camera === pre.warmCamera);
const tick2 = pre.tickFrame(); // 남은 비용 [1(shock),2(bossModel),1(custom)] → 1+2+1 = 4
check('prewarm tick2: 남은 3잡 전부(1+2+1=4) · complete true · progress 1', tick2.ran === 3 && tick2.complete === true && pre.pending() === 0 && near(pre.progress(), 1) && pre.getStats().done === 5);
check('prewarm object 잡 compile(root, warmCamera) · callback 스냅샷', mockRenderer.calls.length === 4 && mockRenderer.calls[3].scene === group && mockRenderer.calls[3].camera === pre.warmCamera && cbSnap !== null && cbSnap.id === 'custom' && cbSnap.hasThree === true && cbSnap.hasRenderer === true && cbSnap.frame === 2);
check('prewarm tick empty: ran 0 · complete true · state warm', tick1.frame === 1 && tick2.frame === 2 && pre.tickFrame().ran === 0 && pre.getState().complete === true && pre.getState().warm === true);

// 예산 초과 첫 잡 보장 + overflowRuns
const pre2 = createShaderPrewarm(THREE, makeMockRenderer(), { budgetMs: 1.5, defaultCostMs: 2, maxJobsPerFrame: 4 });
pre2.enqueueCallback('big', () => {}, { costMs: 3 });
pre2.enqueueCallback('small', () => {});
const t2a = pre2.tickFrame();
check('prewarm 첫 잡 > budget: 그래도 1개 실행 · ranOverBudget · overflowRuns 1 · 다음 프레임', t2a.ran === 1 && t2a.ranOverBudget === true && pre2.getStats().overflowRuns === 1 && t2a.ids[0] === 'big' && pre2.pending() === 1);
const t2b = pre2.tickFrame();
check('prewarm 예산 내 다음 잡: small 1개(2ms > 1.5 이지만 첫 잡 보장) · complete', t2b.ran === 1 && t2b.complete === true && pre2.getStats().done === 2);

// 결정론: 같은 비용 시퀀스 두 번 → 프레임 계획 동일
function runSeq() {
  const r = makeMockRenderer();
  const p = createShaderPrewarm(THREE, r, { budgetMs: 4, defaultCostMs: 2 });
  const costs = [2, 1, 2, 1.5, 0.5, 2, 1, 1];
  costs.forEach((c, i) => p.enqueueCallback('j' + i, () => {}, { costMs: c }));
  const frames = [];
  for (let i = 0; i < 12; i += 1) { const t = p.tickFrame(); frames.push(JSON.stringify({ f: t.frame, ran: t.ran, used: t.usedMs, ids: t.ids })); }
  const planCpu = prewarmPlanCPU(costs, 4, 8);
  p.dispose();
  return { frames, planCpu, calls: r.calls.length };
}
const seqA = runSeq(); const seqB = runSeq();
check('prewarm 결정론: 같은 시퀀스 두 번 완전 동일 · CPU plan과 프레임 수·배치 일치', seqA.frames.join('|') === seqB.frames.join('|') && seqA.calls === 0
  && seqA.frames[0].indexOf('"ids":["j0","j1"]') >= 0 && seqA.planCpu.totalFrames === 3
  && [0, 1, 2].every((i) => JSON.parse(seqA.frames[i]).ran === seqA.planCpu.frames[i].count && JSON.parse(seqA.frames[i]).used === seqA.planCpu.frames[i].usedMs)
  && seqA.frames.filter((s) => JSON.parse(s).ran > 0).length === 3);

// 오류 격리 + drainAll
const pre3 = createShaderPrewarm(THREE, makeMockRenderer(), { budgetMs: 10, defaultCostMs: 1 });
pre3.enqueueCallback('boom', () => { throw new Error('probe boom'); });
pre3.enqueueCallback('ok', () => {});
const t3 = pre3.tickFrame();
check('prewarm 오류 격리: 던진 잡은 오류 기록(0 done) · 다음 잡 정상 실행', t3.ran === 2 && pre3.getStats().errors === 1 && pre3.getErrors()[0].id === 'boom' && pre3.getErrors()[0].message.indexOf('probe boom') >= 0 && pre3.getState().done === 1 && pre3.isWarm('ok') === true);
pre3.enqueueCallback('d1', () => {}); pre3.enqueueCallback('d2', () => {});
const drain = pre3.drainAll();
check('prewarm drainAll: 남은 잡 전부 즉시 · complete', drain.ran === 2 && drain.complete === true && pre3.pending() === 0 && pre3.getState().done === 3);
// 실측 now
let clock = 0;
const pre4 = createShaderPrewarm(THREE, makeMockRenderer(), { budgetMs: 4, defaultCostMs: 1, now: () => clock });
pre4.enqueueCallback('measured', () => { clock += 2.4; }, { costMs: 1 });
const t4 = pre4.tickFrame();
check('prewarm now 실측: measuredLastFrame 2.4 · costEma callback 2.4 · 스케줄은 est(1) 기준', near(t4.measuredLastFrame, 2.4) && near(pre4.getStats().costEma.callback, 2.4) && t4.usedMs === 1 && t4.ran === 1);
// paused / reset / dispose
pre4.enqueueCallback('later', () => {});
pre4.setPaused(true);
check('prewarm paused: tick 실행 0', pre4.tickFrame().ran === 0 && pre4.pending() === 1);
pre4.setPaused(false);
check('prewarm reset: 큐·통계 초기화', pre4.reset() === true && pre4.pending() === 0 && pre4.getStats().done === 0 && pre4.getState().total === 0);
const fakeRenderer = makeMockRenderer();
const pre5 = createShaderPrewarm(THREE, fakeRenderer, { preset: 'mobile', maxJobs: 2, now: () => 0 });
pre5.enqueueCallback('a', () => {}); pre5.enqueueCallback('b', () => {});
check('prewarm maxJobs 상한: 3번째 full 거부', pre5.enqueueCallback('c', () => {}).reason === 'full' && pre5.getStats().rejects === 1);
check('prewarm setBudgets: clamp', pre5.setBudgetMs(100) === true && pre5.getState().budgetMs === PREWARM_RANGES.budgetMs[1] && pre5.setBudgetMs('x') === false && pre5.setMaxJobsPerFrame(0) === true && pre5.getState().maxJobsPerFrame === 1);
const pRep = pre5.dispose();
const pRep2 = pre5.dispose();
check('prewarm dispose: 멱등 · disposed · 이후 tick 0 · enqueue 거부', pRep === pRep2 && pRep.disposed === true && pRep.kind === 'shader_prewarm' && pRep.frames >= 0 && pre5.getStats().disposed === true
  && pre5.tickFrame().ran === 0 && pre5.enqueueCallback('z', () => {}).reason === 'disposed');
// DOT 반례② — 128개 완료 후에도 129~200번째 enqueue 가 full 로 막히지 않고 FIFO 로 정리된다
const pre6 = createShaderPrewarm(THREE, makeMockRenderer(), { budgetMs: 4, defaultCostMs: 1, maxJobs: 128, now: () => 0 });
let pre6ok = 0; let pre6full = 0;
for (let i = 0; i < 200; i += 1) {
  const m6 = new THREE.MeshStandardMaterial();
  const r6 = pre6.enqueueMaterial('f' + i, m6);
  if (r6.ok) pre6ok += 1; else if (r6.reason === 'full') pre6full += 1;
  pre6.tickFrame();
  m6.dispose();
}
check('prewarm 128 완료 후 129~200 연속: full 0 · ok 200 · jobs ≤ 128 · 최근 isWarm · 오래된 이력 정리', pre6ok === 200 && pre6full === 0 && pre6.getStats().done === 200
  && pre6.getStats().jobs <= 128 && pre6.getStats().completed <= 128 && pre6.isWarm('f199') === true && pre6.isWarm('f0') === false && pre6.pending() === 0);
pre6.dispose();
pre2.dispose(); pre3.dispose(); pre.dispose();
throwsType(() => createShaderPrewarm(THREE, null), TypeError, 'prewarm renderer 없음 → TypeError');
throwsType(() => createShaderPrewarm(THREE, {}), TypeError, 'prewarm renderer.compile 없음 → TypeError');

/* ════════════════════ 5. 통합 — 세 매니저 한 장면 ════════════════════ */
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x223344, 0.02);
const sunL = new THREE.DirectionalLight(0xffffff, 1); scene.add(sunL);
const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.5); scene.add(hemi);
const knightMat = new THREE.MeshStandardMaterial({ color: 0x556070, roughness: 0.5, metalness: 0.4 });
const knight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.4), knightMat); scene.add(knight);
const torchM = new THREE.MeshStandardMaterial({ color: 0x443322, emissive: 0xff9944, emissiveIntensity: 1.0 });
const rInteg = makeMockRenderer();
const wcI = createWeatherCycle(THREE, { state: 'day', transitionSec: 1, autoCycle: true, holdSec: 1 });
const auraI = createBuffAuraRim(THREE, { preset: 'legendary' });
const preI = createShaderPrewarm(THREE, rInteg, { budgetMs: 4, defaultCostMs: 2 });
auraI.attach(knight); auraI.attachRuneRing(knight, { footY: 0.02 });
preI.enqueueMaterial('knight', knightMat); preI.enqueueObject('scene', scene);
wcI.setState('storm', 0);
wcI.applyTo({ scene, sun: sunL, ambient: hemi, torch: [torchM], renderer: { toneMappingExposure: 1 } });
let iSnap = null;
for (let i = 0; i < 20; i += 1) { wcI.update(1 / 60); iSnap = auraI.update(1 / 60); }
preI.tickFrame(); const tInteg = preI.tickFrame();
check('통합: 폭풍우 안개 · 기사 오라 패치+룬링 · 프리워밍 2잡 완료', near(scene.fog.density, envStorm.fogDensity) && hasMarker(knightMat, AURA_RIM_PATCH_KEY) && auraI.getState().rings === 1
  && near(iSnap.time, 20 / 60, 0.001) && tInteg.complete === true && preI.getStats().done === 2 && rInteg.calls.length === 2);
const d1 = wcI.dispose(); const d2 = auraI.dispose(); const d3 = preI.dispose();
check('통합 dispose: 3 매니저 멱등 · 재질 원복 · 링 제거', d1.disposed && d2.disposed && d3.disposed && !hasMarker(knightMat, AURA_RIM_PATCH_KEY) && knight.children.length === 0 && wcI.dispose() === d1 && auraI.dispose() === d2 && preI.dispose() === d3);

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
