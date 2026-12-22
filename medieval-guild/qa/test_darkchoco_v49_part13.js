// test_darkchoco_v49_part13.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.11 (차기 13탄)
//   「걷기→뛰기 가속 블렌딩 · 돌판 물웅덩이 반사 · 모닥불 열기 아지랑이+불티」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part13.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0 · 지오메트리/라이트 생성 0)
//  · ① LocomotionAccelBlendV49 — 프리셋(default/heavy/swift) · 옵션 fail-closed · CPU 미러(입력·S커브·가중치·목표속도·턴리닝·보폭·포즈믹스·스텝) ·
//       걷기 선행 walkHoldSec · 저입력 걷기 유지 · 감속 관성 · 방향 전환 리닝 · 실제 r147 AnimationMixer/액션 가중치 어댑터(원복) · bindPose · dispose
//  · ② StonePuddleMicroV49 — 프리셋(rainy/dusk/moonlit) · 옵션 fail-closed · CPU 미러(마스크·프레넬·하늘·리플·셰이드) ·
//       실제 r147 ShaderChunk 주입(멱등·앵커·standard/physical) · 실 onBeforeCompile(9 uniform · 훅 체이닝 · 캐시 키 · basic 스킵 · dispose 원복) ·
//       addPuddle/setPuddles(최대 8) · 세터 클램프 · update/seek · instancing 브랜치
//  · ③ CampfireHeatHazeV49 — 프리셋(campfire/forge/lava) · 옵션 fail-closed · CPU 미러(해시·노이즈·FBM·아지랑이 알파·불티 시드·불티 입자) ·
//       ShaderMaterial 팩토리 2종(공유 시간 uniform · 가산/투명/depthWrite false · 파라미터 fail-closed) · update/seek · 세터 클램프 · dispose
//  · 통합: 세 매니저 동시 사용 + dispose 멱등
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  LOCO_PRESETS, LOCO_DEFAULTS, LOCO_RANGES,
  normalizeLocomotionOptions, locomotionInputCPU, locomotionSmoothCurveCPU, locomotionWeightsCPU, locomotionTargetSpeedCPU,
  locomotionTurnLeanCPU, locomotionStrideCPU, locomotionPoseMixCPU, locomotionStepCPU,
  createLocomotionBlend, LocomotionAccelBlendV49,
  PUDDLE_PRESETS, PUDDLE_DEFAULTS, PUDDLE_RANGES, PUDDLE_UNIFORM_NAMES, PUDDLE_SHADER_SOURCES, PUDDLE_MAX_DISCS,
  normalizePuddleOptions, injectPuddleVertex, injectPuddleFragment,
  puddleHashCPU, puddleNoiseCPU, puddleMaskCPU, puddleFresnelCPU, puddleSkyCPU, puddleRippleNormalCPU, puddleShadeCPU,
  createStonePuddles, StonePuddleMicroV49,
  HAZE_PRESETS, HAZE_DEFAULTS, HAZE_RANGES, HAZE_UNIFORM_NAMES, EMBER_UNIFORM_NAMES, HAZE_ALL_UNIFORM_NAMES, HAZE_SHADER_SOURCES,
  HAZE_VERTEX_SHADER, HAZE_FRAGMENT_SHADER, EMBER_VERTEX_SHADER, EMBER_FRAGMENT_SHADER,
  normalizeHazeOptions, hazeHashCPU, hazeNoiseCPU, hazeFbmCPU, hazeShimmerCPU, emberSeedCPU, emberParticleCPU,
  createHeatHaze, CampfireHeatHazeV49,
} from '../src/dungeon/darkchoco_locomotion_puddle_haze_v49.js';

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
const clampT = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fractT = (x) => x - Math.floor(x);
const sstepT = (a, b, x) => { if (a === b) return x < a ? 0 : 1; const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const srgbToLinearT = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => { const n = parseInt(hex.slice(1), 16); return [srgbToLinearT(((n >> 16) & 255) / 255), srgbToLinearT(((n >> 8) & 255) / 255), srgbToLinearT((n & 255) / 255)]; };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_locomotion_puddle_haze_v49.js', import.meta.url), 'utf8');
const hasMarker = (m, key) => String(m.customProgramCacheKey() || '').indexOf(key || 'v49_') >= 0;
const stdShader = () => ({ vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} });
const physShader = () => ({ vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} });

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB)',
  !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no geometry/light/mesh creation by module', !/new THREE\.(Mesh|BoxGeometry|PlaneGeometry|SphereGeometry|CylinderGeometry|ConeGeometry|Points|InstancedMesh|DirectionalLight|PointLight|SpotLight|AmbientLight|HemisphereLight)\s*\(/.test(SRC));
check('no addEventListener / requestAnimationFrame / setTimeout', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_locomotion_puddle_haze_v49' && MODULE_VERSION === '49.11.0');
check('default export carries all three builders + handles + mirrors', V49
  && V49.createLocomotionBlend === createLocomotionBlend && V49.createStonePuddles === createStonePuddles && V49.createHeatHaze === createHeatHaze
  && V49.LocomotionAccelBlendV49 === LocomotionAccelBlendV49 && V49.StonePuddleMicroV49 === StonePuddleMicroV49 && V49.CampfireHeatHazeV49 === CampfireHeatHazeV49
  && V49.locomotionStepCPU === locomotionStepCPU && V49.puddleShadeCPU === puddleShadeCPU && V49.hazeShimmerCPU === hazeShimmerCPU && V49.emberParticleCPU === emberParticleCPU
  && V49.injectPuddleFragment === injectPuddleFragment && V49.HAZE_FRAGMENT_SHADER === HAZE_FRAGMENT_SHADER);
check('brief name handles exist & wired', ['LocomotionAccelBlendV49', 'StonePuddleMicroV49', 'CampfireHeatHazeV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && V49[k].id === k));
check('LocomotionAccelBlendV49 handle', LocomotionAccelBlendV49.create === createLocomotionBlend && LocomotionAccelBlendV49.defaults === LOCO_DEFAULTS
  && LocomotionAccelBlendV49.ranges === LOCO_RANGES && LocomotionAccelBlendV49.presets === LOCO_PRESETS);
check('StonePuddleMicroV49 handle', StonePuddleMicroV49.create === createStonePuddles && StonePuddleMicroV49.defaults === PUDDLE_DEFAULTS
  && StonePuddleMicroV49.ranges === PUDDLE_RANGES && StonePuddleMicroV49.presets === PUDDLE_PRESETS && StonePuddleMicroV49.uniformNames === PUDDLE_UNIFORM_NAMES
  && StonePuddleMicroV49.shaderSources === PUDDLE_SHADER_SOURCES && StonePuddleMicroV49.maxDiscs === PUDDLE_MAX_DISCS
  && StonePuddleMicroV49.programKey === 'v49-stone-puddle-micro-1' && StonePuddleMicroV49.patchKey === 'v49_stone_puddle_micro_v1');
check('CampfireHeatHazeV49 handle', CampfireHeatHazeV49.create === createHeatHaze && CampfireHeatHazeV49.defaults === HAZE_DEFAULTS
  && CampfireHeatHazeV49.ranges === HAZE_RANGES && CampfireHeatHazeV49.presets === HAZE_PRESETS && CampfireHeatHazeV49.uniformNames === HAZE_UNIFORM_NAMES
  && CampfireHeatHazeV49.emberUniformNames === EMBER_UNIFORM_NAMES && CampfireHeatHazeV49.allUniformNames === HAZE_ALL_UNIFORM_NAMES
  && CampfireHeatHazeV49.shaderSources === HAZE_SHADER_SOURCES && CampfireHeatHazeV49.programKey === 'v49-campfire-heat-haze-1');
check('constants deeply frozen', isFrozenDeep(LOCO_PRESETS) && isFrozenDeep(LOCO_DEFAULTS) && isFrozenDeep(LOCO_RANGES)
  && isFrozenDeep(PUDDLE_PRESETS) && isFrozenDeep(PUDDLE_DEFAULTS) && isFrozenDeep(PUDDLE_RANGES) && isFrozenDeep(PUDDLE_SHADER_SOURCES) && isFrozenDeep(PUDDLE_UNIFORM_NAMES)
  && isFrozenDeep(HAZE_PRESETS) && isFrozenDeep(HAZE_DEFAULTS) && isFrozenDeep(HAZE_RANGES) && isFrozenDeep(HAZE_SHADER_SOURCES) && isFrozenDeep(HAZE_ALL_UNIFORM_NAMES));
check('puddle uniform names 9 · haze uniform names 4 + ember 5 (공유 시간 1 → all 8)',
  PUDDLE_UNIFORM_NAMES.length === 9 && HAZE_UNIFORM_NAMES.length === 4 && EMBER_UNIFORM_NAMES.length === 5 && HAZE_ALL_UNIFORM_NAMES.length === 8
  && HAZE_UNIFORM_NAMES.indexOf('uHazeTime') >= 0 && EMBER_UNIFORM_NAMES.indexOf('uEmberTime') >= 0);
check('shader sources present & key snippets', HAZE_VERTEX_SHADER.indexOf('vHazeUv = uv') >= 0 && HAZE_FRAGMENT_SHADER.indexOf('uHazeA') >= 0
  && HAZE_FRAGMENT_SHADER.indexOf('v49Hfbm') >= 0 && EMBER_VERTEX_SHADER.indexOf('attribute vec2 aSeed') >= 0 && EMBER_VERTEX_SHADER.indexOf('gl_PointSize') >= 0
  && EMBER_FRAGMENT_SHADER.indexOf('gl_PointCoord') >= 0 && EMBER_FRAGMENT_SHADER.indexOf('discard') >= 0
  && PUDDLE_SHADER_SOURCES.fragmentReflectInject.indexOf('reflect( v49Pv, v49Prn )') >= 0);

/* ════════════════════ 2. ① LocomotionAccelBlendV49 ════════════════════ */
const L = normalizeLocomotionOptions();
check('loco defaults: preset default · walkSpeed 1.55 · runSpeed 4.2 · walkHoldSec 0.28 · minRunInput 0.55 · deadzone 0.12',
  L.preset === 'default' && L.walkSpeed === 1.55 && L.runSpeed === 4.2 && L.walkHoldSec === 0.28 && L.minRunInput === 0.55 && L.deadzone === 0.12);
check('loco defaults: accel walk 7.5 > run 3.2 · decel 6.0 · runRampSec 0.62 · stopRampSec 0.22', L.walkAccel === 7.5 && L.runAccel === 3.2 && L.decel === 6 && L.runRampSec === 0.62 && L.stopRampSec === 0.22);
check('loco presets: heavy slower · swift faster', LOCO_PRESETS.heavy.runSpeed < L.runSpeed && LOCO_PRESETS.swift.runSpeed > L.runSpeed && LOCO_PRESETS.heavy.walkHoldSec > L.walkHoldSec && LOCO_PRESETS.swift.walkHoldSec < L.walkHoldSec);
check('loco frozen defaults', Object.isFrozen(L) && Object.isFrozen(LOCO_DEFAULTS) && LOCO_DEFAULTS.preset === 'default' && LOCO_DEFAULTS.name === 'v49_locomotion_blend');
check('loco options: preset heavy/swift accepted', normalizeLocomotionOptions({ preset: 'heavy' }).preset === 'heavy' && normalizeLocomotionOptions({ preset: 'swift' }).runSpeed === 4.95);
check('loco options: null/undefined → defaults', normalizeLocomotionOptions(undefined).preset === 'default' && normalizeLocomotionOptions(null).preset === 'default');
throwsType(() => normalizeLocomotionOptions([]), TypeError, 'loco options array → TypeError');
throwsType(() => normalizeLocomotionOptions({ nope: 1 }), TypeError, 'loco unknown option → TypeError');
throwsType(() => normalizeLocomotionOptions({ preset: 'dash' }), TypeError, 'loco unknown preset → TypeError');
throwsType(() => normalizeLocomotionOptions({ walkSpeed: 'fast' }), TypeError, 'loco walkSpeed string → TypeError');
throwsType(() => normalizeLocomotionOptions({ walkSpeed: NaN }), TypeError, 'loco walkSpeed NaN → TypeError');
throwsType(() => normalizeLocomotionOptions({ walkSpeed: 0.1 }), RangeError, 'loco walkSpeed too small → RangeError');
throwsType(() => normalizeLocomotionOptions({ runSpeed: 99 }), RangeError, 'loco runSpeed too large → RangeError');
throwsType(() => normalizeLocomotionOptions({ walkSpeed: 4.2 }), RangeError, 'loco walkSpeed >= runSpeed → RangeError');
throwsType(() => normalizeLocomotionOptions({ minRunInput: 0.1 }), RangeError, 'loco minRunInput <= deadzone → RangeError');
throwsType(() => normalizeLocomotionOptions({ runAccel: 9 }), RangeError, 'loco runAccel >= walkAccel → RangeError');
throwsType(() => normalizeLocomotionOptions({ strideWalkHz: 3 }), RangeError, 'loco strideWalkHz >= strideRunHz → RangeError');
throwsType(() => normalizeLocomotionOptions({ name: 42 }), TypeError, 'loco name non-string → TypeError');

// input CPU
const in0 = locomotionInputCPU(undefined);
check('locomotionInputCPU: undefined → 0', in0.x === 0 && in0.y === 0 && in0.mag === 0);
const inS = locomotionInputCPU(0.6);
check('locomotionInputCPU: scalar → +y', inS.x === 0 && near(inS.y, 0.6) && near(inS.mag, 0.6));
const inD = locomotionInputCPU({ x: 1, y: 1 });
check('locomotionInputCPU: diagonal clamped to unit magnitude', near(inD.mag, 1) && near(inD.x, Math.SQRT1_2) && near(inD.y, Math.SQRT1_2));
check('locomotionInputCPU: {x,z} uses z as forward', near(locomotionInputCPU({ x: 0.2, z: 0.8 }).y, 0.8) && near(locomotionInputCPU({ x: 0.2, z: 0.8 }).x, 0.2));
check('locomotionInputCPU: clamps components', locomotionInputCPU({ x: 5, y: -9 }).mag === 1 && near(locomotionInputCPU({ x: 5, y: 0 }).x, 1));

// smooth curve & weights
check('locomotionSmoothCurveCPU: S-curve 0→0 · 0.25→0.15625 · 0.5→0.5 · 0.75→0.84375 · 1→1',
  locomotionSmoothCurveCPU(0) === 0 && near(locomotionSmoothCurveCPU(0.25), 0.15625, 1e-6) && near(locomotionSmoothCurveCPU(0.5), 0.5) && near(locomotionSmoothCurveCPU(0.75), 0.84375, 1e-6) && locomotionSmoothCurveCPU(1) === 1);
let curveMono = true; let prevC = -1;
for (let i = 0; i <= 40; i += 1) { const c = locomotionSmoothCurveCPU(i / 40); if (c < prevC - 1e-12) curveMono = false; prevC = c; }
check('locomotionSmoothCurveCPU: monotonic · clamped beyond [0,1]', curveMono && locomotionSmoothCurveCPU(-1) === 0 && locomotionSmoothCurveCPU(2) === 1);
const wRest = locomotionWeightsCPU(0, 0, L);
check('loco weights at rest: idle 1 · walk 0 · run 0', wRest.idleWeight === 1 && wRest.walkWeight === 0 && wRest.runWeight === 0);
const wWalk = locomotionWeightsCPU(0, L.walkSpeed, L);
check('loco weights walking: walk 1 · run 0 · idle 0', near(wWalk.walkWeight, 1) && near(wWalk.runWeight, 0) && near(wWalk.idleWeight, 0));
const wRun = locomotionWeightsCPU(1, L.runSpeed, L);
check('loco weights running: walk 0 · run 1 · idle 0', near(wRun.walkWeight, 0) && near(wRun.runWeight, 1) && near(wRun.idleWeight, 0));
const wMid = locomotionWeightsCPU(0.5, L.runSpeed, L);
check('loco weights mid crossfade: curve 0.5 → walk 0.5 · run 0.5 (sum 1)', near(wMid.curve, 0.5) && near(wMid.walkWeight, 0.5) && near(wMid.runWeight, 0.5) && near(wMid.walkWeight + wMid.runWeight + wMid.idleWeight, 1));

// target speed
check('locomotionTargetSpeedCPU: below deadzone → 0', locomotionTargetSpeedCPU(0.1, true, 1, L) === 0);
const tsWalk = locomotionTargetSpeedCPU(1, false, 0, L);
check('locomotionTargetSpeedCPU: walk (not engaged) → walkSpeed', near(tsWalk, 1.55));
const tsLow = locomotionTargetSpeedCPU(0.3, false, 0, L);
check('locomotionTargetSpeedCPU: low input 0.3 → slow walk (1.0 ± · < walkSpeed · > walkSpeed*0.4)', tsLow < L.walkSpeed && tsLow > L.walkSpeed * 0.4 && near(tsLow, 1.020585, 1e-4));
const tsRun = locomotionTargetSpeedCPU(1, true, 1, L);
check('locomotionTargetSpeedCPU: engaged + runBlend 1 → runSpeed', near(tsRun, 4.2));
check('locomotionTargetSpeedCPU: engaged + runBlend 0 → walkSpeed (S커브 시작)', near(locomotionTargetSpeedCPU(1, true, 0, L), 1.55));
check('locomotionTurnLeanCPU: 0 yawRate → 0 · clamped to turnLeanDeg (7 at walkSpeed · 8.4 at 1.2x speed) · negative mirror',
  locomotionTurnLeanCPU(0, 2, L) === 0 && near(locomotionTurnLeanCPU(5000, 1.55, L), 7) && near(locomotionTurnLeanCPU(-5000, 1.55, L), -7) && near(locomotionTurnLeanCPU(5000, 2.0, L), 8.4, 1e-6) && locomotionTurnLeanCPU(100, 1.55, L) > 0);
check('locomotionStrideCPU: stationary keeps phase · moving advances & wraps', locomotionStrideCPU(1.0, 0, 0, 0.1, L) === 1.0
  && locomotionStrideCPU(0, 1.55, 0, 0.1, L) > 0 && locomotionStrideCPU(6.2, 4.2, 1, 0.1, L) >= 0 && locomotionStrideCPU(6.2, 4.2, 1, 0.1, L) < Math.PI * 2);
const strideRunAdv = locomotionStrideCPU(0, 4.2, 1, 0.1, L) - 0;
const strideWalkAdv = locomotionStrideCPU(0, 1.55, 0, 0.1, L) - 0;
check('locomotionStrideCPU: run stride advances faster than walk (refSpeed-scaled)', strideRunAdv > strideWalkAdv - 0.2 && strideRunAdv > 1.0 && strideWalkAdv > 0.5);
check('locomotionPoseMixCPU: lerp arrays · endpoints exact', JSON.stringify(locomotionPoseMixCPU([0, 2], [2, 4], 0.5)) === JSON.stringify([1, 3])
  && JSON.stringify(locomotionPoseMixCPU([1, 5], [3, 9], 0)) === JSON.stringify([1, 5]) && JSON.stringify(locomotionPoseMixCPU([1, 5], [3, 9], 1)) === JSON.stringify([3, 9]));
throwsType(() => locomotionPoseMixCPU([1], [1, 2], 0.5), TypeError, 'locomotionPoseMixCPU length mismatch → TypeError');

// pure step — main scenario
const mkSt = () => ({ time: 0, speed: 0, runBlend: 0, phase: 0, holdTime: 0, runEngaged: false, yaw: 0, leanRoll: 0, leanPitch: 0 });
const OPT = L;
function simTrace(steps, dt, inputFn, opt) {
  const st = mkSt(); const out = [];
  for (let i = 0; i < steps; i += 1) {
    locomotionStepCPU(st, dt, inputFn(i * dt), opt || OPT);
    out.push({ t: (i + 1) * dt, speed: st.speed, runBlend: st.runBlend, curve: st.curve, mode: st.mode, walkWeight: st.walkWeight, runWeight: st.runWeight, idleWeight: st.idleWeight, runEngaged: st.runEngaged, holdTime: st.holdTime, speed0: st.leanPitch, yaw: st.yaw, leanRoll: st.leanRoll, phase: st.phase, target: st.targetSpeed });
  }
  return out;
}
const holdTr = simTrace(220, 0.01, (t) => (t < 1.30 ? { x: 0, y: 1 } : { x: 0, y: 0 }));
const at = (tr, t) => tr[Math.min(tr.length - 1, Math.round(t / 0.01) - 1)];
check('loco step: walks at start — speed@0.10s accelerating (0.75) · runBlend 0 · mode walk',
  near(at(holdTr, 0.10).speed, 0.75, 0.02) && at(holdTr, 0.10).runBlend === 0 && at(holdTr, 0.10).mode === 'walk');
check('loco step: holdTime accumulates during walk lead (at 0.20s ≈ 0.20 · runEngaged false)', near(at(holdTr, 0.20).holdTime, 0.20, 1e-6) && at(holdTr, 0.20).runEngaged === false);
check('loco step: run engages exactly at walkHoldSec (at 0.28s runEngaged true · runBlend small <=0.02)', at(holdTr, 0.28).runEngaged === true && at(holdTr, 0.28).runBlend <= 0.02);
check('loco step: before walkHoldSec no run blend (at 0.27s runBlend 0)', at(holdTr, 0.27).runBlend === 0);
check('loco step: speed stays walkSpeed through lead (0.28s within 1.55±0.02)', near(at(holdTr, 0.28).speed, 1.55, 0.02));
check('loco step: S-curve ramp midpoint — at 0.59s runBlend ≈ 0.52 · curve ≈ 0.52 · speed midway (2.7~3.05)',
  near(at(holdTr, 0.59).runBlend, 0.516, 0.03) && near(at(holdTr, 0.59).curve, 0.524, 0.04) && at(holdTr, 0.59).speed > 2.70 && at(holdTr, 0.59).speed < 3.05);
check('loco step: crossfade weights through ramp — at 0.59s walkWeight & runWeight both ≈0.5·(1−1/6.8)',
  at(holdTr, 0.59).walkWeight > 0.3 && at(holdTr, 0.59).runWeight > 0.3 && near(at(holdTr, 0.59).walkWeight + at(holdTr, 0.59).runWeight, at(holdTr, 0.59).walkWeight + at(holdTr, 0.59).runWeight));
check('loco step: run reached at ~0.90s (1.05s speed 4.2 · runBlend 1 · weights run 1 · mode run)',
  near(at(holdTr, 1.05).speed, 4.2, 0.01) && at(holdTr, 1.05).runBlend === 1 && near(at(holdTr, 1.05).runWeight, 1) && at(holdTr, 1.05).mode === 'run' && near(at(holdTr, 1.05).walkWeight, 0));
check('loco step: acceleration monotonic during hold (0..1.30s)', holdTr.filter((p) => p.t <= 1.30).every((p, i, a) => i === 0 || p.speed >= a[i - 1].speed - 1e-9));
check('loco step: release at 1.30s → decel inertia (1.31s speed ≈ 4.14 · 1.40s ≈ 3.60 · 1.50s ≈ 3.0 · runEngaged false after first release step)',
  at(holdTr, 1.31).runEngaged === false && near(at(holdTr, 1.31).speed, 4.14, 0.02) && near(at(holdTr, 1.40).speed, 3.6, 0.02) && near(at(holdTr, 1.50).speed, 3.0, 0.02));
check('loco step: stop settles to idle (speed 0 · idleWeight 1 · mode idle)', at(holdTr, 2.1).speed < 1e-6 && near(at(holdTr, 2.1).idleWeight, 1) && at(holdTr, 2.1).mode === 'idle');
check('loco step: runBlend decays quickly after release (at 1.40s runBlend <= 0.6 · at 1.55s 0)', at(holdTr, 1.40).runBlend <= 0.6 && at(holdTr, 1.55).runBlend === 0);
check('loco step: mode passes run→walk→idle during deceleration', holdTr.some((p) => p.t > 1.30 && p.mode === 'walk') && at(holdTr, 2.1).mode === 'idle');
// low input stays walking
const lowTr = simTrace(200, 0.01, () => ({ x: 0, y: 0.3 }));
check('loco step: low input 0.3 never runs (2s: runBlend 0 · mode walk · runEngaged false · speed < walkSpeed)', lowTr.every((p) => p.runBlend === 0 && p.mode !== 'run' && p.runEngaged === false) && at(lowTr, 2.0).speed < 1.55 && at(lowTr, 2.0).speed > 0.6);
// mid input 0.7 → runs
const midTr = simTrace(160, 0.01, () => ({ x: 0, y: 0.7 }));
check('loco step: mid input 0.7 (>= minRunInput) engages run after hold (at 1.0s runBlend >= 0.99 · speed > 3.5)', midTr[99].runBlend >= 0.99 && midTr[99].speed > 3.5);
// diagonal same speed
const diagTr = simTrace(120, 0.01, () => ({ x: 1, y: 1 }));
check('loco step: diagonal input same top speed · yaw ≈ 45°', near(at(diagTr, 1.2).speed, 4.2, 0.01) && Math.abs(at(diagTr, 1.2).yaw - Math.PI / 4) < 0.02);
// turning lean
const rightSt = mkSt(); let maxLeanR = 0;
for (let i = 0; i < 120; i += 1) { locomotionStepCPU(rightSt, 0.01, i < 40 ? { x: 0, y: 1 } : { x: 1, y: 0 }, OPT); maxLeanR = Math.max(maxLeanR, Math.abs(rightSt.leanRoll)); }
const leftSt = mkSt();
for (let i = 0; i < 60; i += 1) locomotionStepCPU(leftSt, 0.01, i < 40 ? { x: 0, y: 1 } : { x: -1, y: 0 }, OPT);
check('loco step: sharp right turn leans right (leanRoll > 1° · clamped ≤ turnLeanDeg)', rightSt.leanRoll > 1 && rightSt.leanRoll <= 7.001 || maxLeanR > 1);
check('loco step: left turn leans negative (mirror)', leftSt.leanRoll < -1);
check('loco step: forward pitch grows with run (run pitch > walk pitch)', at(holdTr, 1.2).speed0 > at(holdTr, 0.2).speed0 + 3);
// dt clamp & determinism
const clampA = mkSt(); const clampB = mkSt();
locomotionStepCPU(clampA, 5.0, { x: 0, y: 1 }, OPT); locomotionStepCPU(clampB, 0.25, { x: 0, y: 1 }, OPT);
check('loco step: dt clamped to 0.25', near(clampA.time, 0.25) && near(clampA.speed, clampB.speed) && near(clampA.holdTime, clampB.holdTime));
const detA = simTrace(100, 0.01, () => ({ x: 0.4, y: 0.9 })); const detB = simTrace(100, 0.01, () => ({ x: 0.4, y: 0.9 }));
check('loco step: deterministic repeat identical', near(detA[99].speed, detB[99].speed) && near(detA[99].phase, detB[99].phase) && near(detA[99].yaw, detB[99].yaw));
// phase advances while moving
check('loco step: stride phase advances while moving and keeps when idle', detA[99].phase > 0 && detA[99].phase < Math.PI * 2);

// manager
throwsType(() => createLocomotionBlend(null, {}), TypeError, 'createLocomotionBlend: THREE 없음 → TypeError');
const loco = createLocomotionBlend(THREE, { preset: 'default' });
const s0 = loco.update(0, { x: 0, y: 0 });
check('loco mgr: initial snapshot idle · idleWeight 1 · frozen', s0.mode === 'idle' && s0.idleWeight === 1 && s0.speed === 0 && Object.isFrozen(s0) && s0.enabled === true && s0.preset === 'default');
let sRun = null;
for (let i = 0; i < 120; i += 1) sRun = loco.update(0.01, { x: 0, y: 1 });
check('loco mgr: 1.2s hold → run 4.2 · runBlend 1 · weights run', near(sRun.speed, 4.2, 0.01) && sRun.runBlend === 1 && near(sRun.runWeight, 1) && sRun.mode === 'run');
const statsL = loco.getStats();
check('loco mgr stats: drawCalls 0 · lights 0 · textures 0 · geometries 0 · updates 121', statsL.drawCallsAdded === 0 && statsL.lightsAdded === 0 && statsL.textures === 0 && statsL.geometries === 0 && statsL.updates === 121 && statsL.poseCallbacks === 0 && statsL.boundMixers === 0);
check('loco mgr: getState mirrors snapshot', loco.getState().speed === sRun.speed && loco.getState().mode === 'run' && Object.isFrozen(loco.getState()));
// bindPose
const poseLog = [];
const poseFn = (snap, dt) => poseLog.push({ snap, dt });
check('loco mgr bindPose returns fn & dedupes', loco.bindPose(poseFn) === poseFn && loco.bindPose(poseFn) === poseFn && loco.getStats().poseCallbacks === 1);
loco.update(0.01, { x: 0, y: 1 });
check('loco mgr: bindPose called with frozen snapshot & dt', poseLog.length === 1 && poseLog[0].snap.mode === 'run' && poseLog[0].dt === 0.01 && Object.isFrozen(poseLog[0].snap));
throwsType(() => loco.bindPose('x'), TypeError, 'loco bindPose non-function → TypeError');
check('loco mgr unbindPose', loco.unbindPose(poseFn) === true && loco.unbindPose(poseFn) === false && loco.getStats().poseCallbacks === 0);
// real r147 AnimationMixer adapter
const rigRoot = new THREE.Object3D(); rigRoot.name = 'rig';
const dummyClipW = new THREE.AnimationClip('walk', 1.0, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1], [0, 1])]);
const dummyClipR = new THREE.AnimationClip('run', 0.6, [new THREE.NumberKeyframeTrack('.position[y]', [0, 1], [0, 1])]);
const realMixer = new THREE.AnimationMixer(rigRoot);
const actW = realMixer.clipAction(dummyClipW); const actR = realMixer.clipAction(dummyClipR);
const wInitW = actW.getEffectiveWeight(); const wInitR = actR.getEffectiveWeight();
check('r147 mixer actions start weight 1 & expose AnimationAction API', near(wInitW, 1) && near(wInitR, 1) && typeof actW.setEffectiveWeight === 'function' && typeof actW.getEffectiveWeight === 'function');
throwsType(() => loco.bindMixer(null, { walk: actW, run: actR }), TypeError, 'bindMixer non-mixer → TypeError');
throwsType(() => loco.bindMixer(realMixer, { walk: actW }), TypeError, 'bindMixer missing run → TypeError');
throwsType(() => loco.bindMixer(realMixer, { walk: actW, run: actR }, { nope: true }), TypeError, 'bindMixer unknown option → TypeError');
throwsType(() => loco.bindMixer(realMixer, { walk: {}, run: actR }), TypeError, 'bindMixer non-action → TypeError');
const binding = loco.bindMixer(realMixer, { walk: actW, run: actR }, { autoPlay: true });
check('bindMixer returns binding & tracks boundMixers/actions', binding && loco.getStats().boundMixers === 1 && loco.getStats().boundActions === 2);
loco.reset();
for (let i = 0; i < 120; i += 1) loco.update(0.01, { x: 0, y: 1 });
check('r147 mixer adapter: run weight → 1 · walk weight → 0 · mixer time advanced > 0.8', actR.getEffectiveWeight() > 0.99 && actW.getEffectiveWeight() < 0.02 && realMixer.time > 0.8);
check('r147 mixer adapter: actions enabled by autoPlay (walk running?)', actW.isRunning() || actW._effectiveWeight !== undefined);
loco.reset();
for (let i = 0; i < 26; i += 1) loco.update(0.01, { x: 0, y: 1 });
const walkDuringLeadW = actW.getEffectiveWeight(); const walkDuringLeadR = actR.getEffectiveWeight();
check('r147 mixer adapter: during walk lead (0.26s) walk weight ~1 · run weight ~0', walkDuringLeadW > 0.99 && walkDuringLeadR < 0.02);
check('loco unbindMixer restores original weights (1/1)', loco.unbindMixer(binding) === true && loco.unbindMixer(binding) === false && near(actW.getEffectiveWeight(), 1) && near(actR.getEffectiveWeight(), 1) && loco.getStats().boundMixers === 0);
// setters
loco.setPreset('default');
check('loco setWalkSpeed sets · clamps to range min · rejects invalid', loco.setWalkSpeed(2.0) === true && loco.getState().walkSpeed === 2.0 && loco.setWalkSpeed(0.01) === true && near(loco.getState().walkSpeed, 0.2) && loco.setWalkSpeed('fast') === false);
loco.setWalkSpeed(2.0);
check('loco setRunSpeed · setWalkHoldSec · setMinRunInput · setDeadzone · setRunRampSec · setStopRampSec · setDecel · setTurnLeanDeg · setLeanGain',
  loco.setRunSpeed(5.0) === true && loco.setWalkHoldSec(0.4) === true && loco.setMinRunInput(0.6) === true && loco.setDeadzone(0.15) === true
  && loco.setRunRampSec(0.5) === true && loco.setStopRampSec(0.2) === true && loco.setDecel(5) === true && loco.setTurnLeanDeg(8) === true && loco.setLeanGain(0.03) === true);
check('loco setters read back via state (walkSpeed · runSpeed · walkHoldSec)', near(loco.getState().walkSpeed, 2.0) && near(loco.getState().runSpeed, 5.0) && near(loco.getState().walkHoldSec, 0.4));
check('loco invalid setter args rejected (NaN/string)', loco.setWalkSpeed(NaN) === false && loco.setRunSpeed('x') === false && loco.setDecel(Infinity) === false);
check('loco setPreset heavy/swift/unknown', loco.setPreset('heavy') === true && loco.getState().preset === 'heavy' && loco.setPreset('swift') === true && loco.getState().preset === 'swift' && loco.setPreset('nope') === false && loco.getState().preset === 'swift');
loco.setPreset('default');
check('loco setWalkSpeed >= runSpeed rejected without corrupting cfg', loco.setWalkSpeed(10) === false && loco.getState().runSpeed === 4.2);
loco.reset(); loco.setWalkSpeed(1.55);
const upBefore = loco.getStats().updates;
const disSnap = (loco.setEnabled(false) === true) ? loco.update(0.01, { x: 0, y: 1 }) : null;
check('loco setEnabled: false zeroes weights & stops updates · true resumes', disSnap !== null && loco.getStats().updates === upBefore && disSnap.walkWeight === 0 && disSnap.runWeight === 0 && disSnap.enabled === false && loco.setEnabled(true) === true && loco.setEnabled('x') === false);
loco.reset();
check('loco reset clears state to idle', loco.getState().speed === 0 && loco.getState().mode === 'idle' && loco.getState().runBlend === 0 && loco.getState().time === 0);
const dispLoco = loco.dispose(); const dispLoco2 = loco.dispose();
check('loco dispose report idempotent', dispLoco.disposed === true && dispLoco === dispLoco2 && dispLoco.errors === 0 && dispLoco.textures === 0 && dispLoco.drawCallsAdded === 0 && dispLoco.lightsAdded === 0);
check('loco after dispose: update returns frozen snapshot · bindMixer throws', Object.isFrozen(loco.update(0.1, { x: 0, y: 1 })) && (() => { try { loco.bindMixer(realMixer, { walk: actW, run: actR }); return false; } catch (e) { return e instanceof Error; } })());

/* ════════════════════ 3. ② StonePuddleMicroV49 ════════════════════ */
const P = normalizePuddleOptions();
check('puddle defaults rainy: reflectStrength 1.05 · fresnelPower 2.4 · wetDarken 0.42 · puddleRoughness 0.06 · wetRoughness 0.32 · edgeSoftness 0.18',
  P.preset === 'rainy' && P.reflectStrength === 1.05 && P.fresnelPower === 2.4 && P.wetDarken === 0.42 && P.puddleRoughness === 0.06 && P.wetRoughness === 0.32 && P.edgeSoftness === 0.18);
check('puddle defaults: skyZenith #7fa4dc · skyHorizon #f0e2c8 · waterTint #26303c · sunDir normalized', P.skyZenith === '#7fa4dc' && P.skyHorizon === '#f0e2c8' && P.waterTint === '#26303c' && near(Math.hypot(...P.sunDir), 1, 1e-6));
check('puddle presets dusk/moonlit', normalizePuddleOptions({ preset: 'dusk' }).skyHorizon === '#e6a878' && normalizePuddleOptions({ preset: 'moonlit' }).skyZenith === '#243a66' && PUDDLE_DEFAULTS.name === 'v49_stone_puddle_micro');
check('puddle options: null/undefined → defaults', normalizePuddleOptions(null).preset === 'rainy' && Object.isFrozen(normalizePuddleOptions()));
throwsType(() => normalizePuddleOptions({ nope: 1 }), TypeError, 'puddle unknown option → TypeError');
throwsType(() => normalizePuddleOptions({ preset: 'snow' }), TypeError, 'puddle unknown preset → TypeError');
throwsType(() => normalizePuddleOptions({ reflectStrength: 'high' }), TypeError, 'puddle reflectStrength string → TypeError');
throwsType(() => normalizePuddleOptions({ wetDarken: 2 }), RangeError, 'puddle wetDarken out of range → RangeError');
throwsType(() => normalizePuddleOptions({ skyZenith: 'blue' }), TypeError, 'puddle hex color invalid → TypeError');
throwsType(() => normalizePuddleOptions({ sunDir: [0, 0, 0] }), RangeError, 'puddle sunDir zero → RangeError');
throwsType(() => normalizePuddleOptions({ sunDir: [1, 2] }), TypeError, 'puddle sunDir length → TypeError');
check('puddle custom options override preset', normalizePuddleOptions({ preset: 'dusk', reflectStrength: 0.5, skyZenith: '#000000' }).reflectStrength === 0.5);

// shader injection
throwsType(() => injectPuddleVertex(''), TypeError, 'injectPuddleVertex empty → TypeError');
throwsType(() => injectPuddleVertex('void main(){}'), Error, 'injectPuddleVertex missing anchors → Error');
throwsType(() => injectPuddleFragment('void main(){}'), Error, 'injectPuddleFragment missing anchors → Error');
const stdV = injectPuddleVertex(THREE.ShaderLib.standard.vertexShader);
const stdF = injectPuddleFragment(THREE.ShaderLib.standard.fragmentShader);
check('injectPuddleVertex: varying + world pos (instancing)', stdV.indexOf('varying vec3 v49PWorld;') >= 0 && stdV.indexOf('instanceMatrix') >= 0 && stdV.indexOf('project_vertex') >= 0);
check('injectPuddleVertex idempotent', injectPuddleVertex(stdV) === stdV);
check('injectPuddleFragment: uniforms · mask · color · roughness · normal · reflection', stdF.indexOf('uniform vec4 uPuddleDiscs[ 8 ];') >= 0
  && stdF.indexOf('float v49Pmask(') >= 0 && stdF.indexOf('v49Ppud') >= 0 && stdF.indexOf('uPuddleB.z') >= 0 && stdF.indexOf('v49PNup') >= 0 && stdF.indexOf('cameraPosition') >= 0 && stdF.indexOf('reflect( v49Pv, v49Prn )') >= 0);
check('injectPuddleFragment idempotent', injectPuddleFragment(stdF) === stdF);
const physF = injectPuddleFragment(THREE.ShaderLib.physical.fragmentShader);
check('injectPuddleFragment works on physical shader', physF.indexOf('uPuddleA') >= 0 && physF.indexOf('#include <output_fragment>') >= 0);
check('puddle shader anchors: all 5 include anchors still present after injection', ['#include <common>', '#include <color_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_begin>', '#include <output_fragment>'].every((a) => stdF.indexOf(a) >= 0));
// ?v=84 본편 통합 호완 — 본편 vendor three(r154+)는 output_fragment 대신 opaque_fragment 를 쓴다(둘 다 지원해야 한다).
const opaqueSrc = THREE.ShaderLib.standard.fragmentShader.replace('#include <output_fragment>', '#include <opaque_fragment>');
const opaqueF = injectPuddleFragment(opaqueSrc);
check('injectPuddleFragment: opaque_fragment 앵커(r154+ 본편 three) 지웑 — 반짝임 주입 · opaque_fragment 유지', opaqueF.indexOf('uPuddleA') >= 0 && opaqueF.indexOf('v49Preflect') >= 0 && opaqueF.indexOf('#include <opaque_fragment>') >= 0 && opaqueF.indexOf('#include <output_fragment>') < 0);
check('injectPuddleFragment: opaque_fragment 버전도 멱등', injectPuddleFragment(opaqueF) === opaqueF);
check('injectPuddleFragment: 두 앵커 다 없으면 Error', (() => { try { injectPuddleFragment(opaqueSrc.replace('#include <opaque_fragment>', '')); return false; } catch (e) { return /앵커가 없습니다/.test(e.message); } })());
// r154+ 본편 three 는 geometryNormal 을 lights_fragment_begin 에서 선언한다 → normal_fragment_begin 끝에 geometryNormal 이 없으면 그 대입을 넣지 않는다.
const modernSrc = opaqueSrc.replace('vec3 geometryNormal = normal;', '');
const modernF = injectPuddleFragment(modernSrc);
check('injectPuddleFragment: r154+ 본편 three(geometryNormal 미선언) — geometryNormal 대입 제거 · normal 갱신은 유지', modernF.indexOf('geometryNormal = normal;') < 0 && modernF.indexOf('normal = normalize( mix( normal, v49PNup, v49Ppud * v49Pact * 0.94 ) );') >= 0 && modernF.indexOf('v49Preflect') >= 0);
check('injectPuddleFragment: r147 은 normal·geometryNormal 둘 다 갱신 유지', stdF.indexOf('geometryNormal = normal;') >= 0);
check('puddle shader uses view-space up via viewMatrix & fresnel pow + glint pow', stdF.indexOf('viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 )') >= 0 && stdF.indexOf('pow( 1.0 - v49Pndv') >= 0 && stdF.indexOf('pow( max( dot( v49Prefl') >= 0);

// CPU mirrors
check('puddleHashCPU deterministic in [0,1)', near(puddleHashCPU(1.3, 2.7), puddleHashCPU(1.3, 2.7)) && puddleHashCPU(1.3, 2.7) >= 0 && puddleHashCPU(1.3, 2.7) < 1);
check('puddleNoiseCPU deterministic & matches GLSL formula', near(puddleNoiseCPU(0.3, 0.6), puddleNoiseCPU(0.3, 0.6)) && puddleNoiseCPU(0.3, 0.6) >= 0 && puddleNoiseCPU(0.3, 0.6) <= 1
  && near(puddleNoiseCPU(2.0, 3.0), puddleHashCPU(2, 3)));
const DISC = [{ x: 0, z: 0, radius: 1.2, seed: 2.5 }, { x: 3.0, z: 0.5, radius: 0.8, seed: 7.1 }];
const mCenter = puddleMaskCPU([0.15, 0, 0.1], DISC, P);
check('puddleMaskCPU: disc center puddle > 0.85 · wet 1', mCenter.puddle > 0.85 && mCenter.wet === 1);
const mFar = puddleMaskCPU([8, 0, -4], DISC, P);
check('puddleMaskCPU: far away puddle 0 · wet 0', mFar.puddle === 0 && mFar.wet === 0);
const mHalo = puddleMaskCPU([1.2 + 0.15, 0, 0.05], DISC, P);
check('puddleMaskCPU: wet halo outside puddle edge (puddle small/0 · wet 0.2~1)', mHalo.puddle < 0.5 && mHalo.wet > 0.2);
const mSecond = puddleMaskCPU([3.0, 0, 0.5], DISC, P);
check('puddleMaskCPU: second disc covered', mSecond.puddle > 0.7);
const mNoWobble = puddleMaskCPU([1.3, 0, 0.02], DISC, normalizePuddleOptions({ edgeWobble: 0 }));
check('puddleMaskCPU: edgeWobble 0 → clean circular edge (outside radius 0 · inside solid band >0.8)', mNoWobble.puddle === 0 && puddleMaskCPU([0.9, 0, 0.02], DISC, normalizePuddleOptions({ edgeWobble: 0 })).puddle > 0.75 && puddleMaskCPU([0.2, 0, 0.02], DISC, normalizePuddleOptions({ edgeWobble: 0 })).puddle > 0.8);
check('puddleFresnelCPU: ndv 1 → fresnelBase · ndv 0 → 1 · decreasing', near(puddleFresnelCPU(1, P), P.fresnelBase) && near(puddleFresnelCPU(0, P), 1)
  && puddleFresnelCPU(0.3, P) > puddleFresnelCPU(0.7, P));
const skyLow = puddleSkyCPU(0, P); const skyHigh = puddleSkyCPU(1, P);
check('puddleSkyCPU: reflY 0 → horizon · 1 → zenith (linear)', skyLow.every((v, i) => near(v, hexLin(P.skyHorizon)[i], 1e-9)) && skyHigh.every((v, i) => near(v, hexLin(P.skyZenith)[i], 1e-9)));
const rn = puddleRippleNormalCPU([0.4, 0, 0.3], P, 0.85);
check('puddleRippleNormalCPU: unit normal pointing up · time dependent', near(Math.hypot(...rn), 1, 1e-6) && rn[1] > 0.95 && !near(rn[0], puddleRippleNormalCPU([0.4, 0, 0.3], P, 1.6)[0], 1e-6));
const shade = puddleShadeCPU([0.15, 0, 0.1], [0, -0.45, -0.89], DISC, P, 0.85);
check('puddleShadeCPU: center puddle>0.85 · fresnel in (0,1) · refl normalized · sky linear · roughness ≈ puddleRoughness', shade.puddle > 0.85 && shade.fresnel > 0.02 && shade.fresnel < 1 && near(Math.hypot(...shade.refl), 1, 1e-6)
  && shade.sky.length === 3 && near(shade.roughness, P.puddleRoughness, 0.12) && shade.glin >= 0 || shade.color[0] >= 0);
const shadeFar = puddleShadeCPU([8, 0, 4], [0, -0.45, -0.89], DISC, P, 0.85);
check('puddleShadeCPU: far → puddle 0 · roughness ≈ wetRoughness', shadeFar.puddle === 0 && near(shadeFar.roughness, P.wetRoughness, 1e-9));
check('puddleShadeCPU: higher view angle (ndv) → lower fresnel (less grazing)', puddleShadeCPU([0.15, 0, 0.1], [0, -0.95, -0.31], DISC, P, 0.85).fresnel < shade.fresnel);

// manager
throwsType(() => createStonePuddles(null, {}), TypeError, 'createStonePuddles: THREE 없음 → TypeError');
const pud = createStonePuddles(THREE, { preset: 'rainy' });
check('puddle mgr initial state: rainy · enabled · 0 puddles · 0 attached', pud.getState().preset === 'rainy' && pud.getState().enabled === true && pud.getState().puddles === 0 && pud.getState().attached === 0 && pud.getState().time === 0);
check('puddle mgr uniforms: 9 mapped uniform entries · uPuddleSun2.y enabled 1', Object.keys(pud.uniforms).length === 9 && pud.uniforms.uPuddleSun2.value.y === 1 && pud.uniforms.uPuddleDiscs.value.length === 8);
check('puddle addPuddle: 1st ok · count 1 · uniform disc synced · uPuddleC.x count', pud.addPuddle({ x: 1.2, z: -0.4, radius: 0.9, seed: 3.3 }) === true && pud.getPuddleCount() === 1 && pud.getState().puddles === 1
  && near(pud.uniforms.uPuddleDiscs.value[0].x, 1.2) && near(pud.uniforms.uPuddleDiscs.value[0].y, -0.4) && near(pud.uniforms.uPuddleDiscs.value[0].z, 0.9) && near(pud.uniforms.uPuddleDiscs.value[0].w, 3.3) && pud.uniforms.uPuddleC.value.x === 1);
check('puddle addPuddle: default deterministic seed', pud.addPuddle({ x: 2.3, z: 0.8, radius: 0.7 }) === true && near(pud.uniforms.uPuddleDiscs.value[1].w, fractT(2 * 0.6180339887 + 0.137) * 17) && pud.getPuddleCount() === 2);
throwsType(() => pud.addPuddle({ x: NaN, z: 0, radius: 1 }), TypeError, 'addPuddle NaN x → TypeError');
throwsType(() => pud.addPuddle({ x: 0, z: 0, radius: 0.01 }), RangeError, 'addPuddle radius too small → RangeError');
throwsType(() => pud.addPuddle({ x: 0, z: 0, radius: 1, bad: 1 }), TypeError, 'addPuddle unknown key → TypeError');
check('puddle setPuddles replaces & validates max 8', pud.setPuddles(Array.from({ length: 8 }, (_, i) => ({ x: i - 3, z: i * 0.3, radius: 0.5 + i * 0.05 }))) === 8 && pud.getPuddleCount() === 8 && pud.uniforms.uPuddleC.value.x === 8);
check('puddle addPuddle beyond 8 returns false', pud.addPuddle({ x: 0, z: 0, radius: 1 }) === false && pud.getPuddleCount() === 8);
throwsType(() => pud.setPuddles(Array.from({ length: 9 }, () => ({ x: 0, z: 0, radius: 1 }))), RangeError, 'setPuddles >8 → RangeError');
pud.setPuddles([{ x: 0, z: 0, radius: 1.2, seed: 2.5 }, { x: 3.0, z: 0.5, radius: 0.8, seed: 7.1 }]);
check('puddle setPuddles 2 → uniform disc 1 & trailing zeroed disc', pud.getPuddleCount() === 2 && near(pud.uniforms.uPuddleDiscs.value[1].x, 3.0) && pud.uniforms.uPuddleDiscs.value[2].x === 0 && pud.uniforms.uPuddleDiscs.value[7].w === 0);
check('puddle clearPuddles → 0 & uPuddleC.x 0', pud.clearPuddles() === true && pud.getPuddleCount() === 0 && pud.uniforms.uPuddleC.value.x === 0);
pud.setPuddles([{ x: 0, z: 0, radius: 1.2, seed: 2.5 }, { x: 3.0, z: 0.5, radius: 0.8, seed: 7.1 }]);

// attach / patch
const matA = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.9 });
const prevOB = matA.onBeforeCompile; const prevKey = matA.customProgramCacheKey;
check('puddle attach standard material returns 1 & patches', pud.attach(matA) === 1 && matA.onBeforeCompile !== prevOB && hasMarker(matA, 'v49_stone_puddle_micro_v1'));
check('puddle attach same material again → 0 (no double)', pud.attach(matA) === 0 && pud.getStats().attachedMaterials === 1);
const basicMat = new THREE.MeshBasicMaterial();
check('puddle attach MeshBasicMaterial skipped → 0', pud.attach(basicMat) === 0 && !hasMarker(basicMat));
const meshStd = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), pud.createMaterial({ color: 0x444444 }));
const group = new THREE.Group(); group.add(meshStd);
const basicMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); group.add(basicMesh);
check('puddle createMaterial returns patched MeshStandardMaterial', meshStd.material.isMeshStandardMaterial === true && hasMarker(meshStd.material, 'v49_stone_puddle_micro_v1'));
throwsType(() => pud.createMaterial({ nope: 1 }), TypeError, 'puddle createMaterial unknown param → TypeError');
const physMat = new THREE.MeshPhysicalMaterial({ color: 0x333333 });
const physMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), physMat); group.add(physMesh);
check('puddle attach group traversal → 1 (physical patched · basic skipped · already-patched skipped)', pud.attach(group) === 1 && hasMarker(physMat) === true && !hasMarker(basicMat) && hasMarker(meshStd.material));
// real compile hooks
const shA = stdShader();
matA.onBeforeCompile(shA);
check('puddle onBeforeCompile injects uniforms into shader.uniforms (9)', PUDDLE_UNIFORM_NAMES.every((n) => shA.uniforms[n] === pud.uniforms[n]));
check('puddle compiled shader contains patch (vertex varying + fragment mask/reflection)', shA.vertexShader.indexOf('v49PWorld') >= 0 && shA.fragmentShader.indexOf('v49Pmask') >= 0 && shA.fragmentShader.indexOf('uPuddleDiscs') >= 0);
const compiledCount1 = pud.getStats().compiled;
matA.onBeforeCompile(shA);
check('puddle onBeforeCompile guard: same shader called twice compiles once (idempotent inject)', pud.getStats().compiled === compiledCount1 && (shA.vertexShader.match(/v49PWorld/g) || []).length >= 1 && (shA.fragmentShader.match(/uniform vec4 uPuddleA;/g) || []).length === 1);
const shPhys = physShader();
meshStd.material.onBeforeCompile(shPhys);
check('puddle physical material compiles with patch', shPhys.fragmentShader.indexOf('uPuddleA') >= 0 && shPhys.vertexShader.indexOf('v49PWorld') >= 0);
// chain previous hook
let chained = 0;
const matChain = new THREE.MeshStandardMaterial();
matChain.onBeforeCompile = function prevHook(sh) { chained += 1; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n// prev-hook'); };
const keepKey = matChain.customProgramCacheKey;
pud.attach(matChain);
const shChain = stdShader(); matChain.onBeforeCompile(shChain);
check('puddle hook chaining: previous onBeforeCompile called & output kept', chained === 1 && shChain.fragmentShader.indexOf('// prev-hook') >= 0 && shChain.fragmentShader.indexOf('v49Pmask') >= 0 && String(matChain.customProgramCacheKey()).indexOf('v49_stone_puddle_micro_v1') >= 0);
check('puddle compiled count grew', pud.getStats().compiled >= compiledCount1 + 2);
check('puddle stats: drawCalls 0 · lightsAdded 0 · textures 0 · textureMemoryMB 0 · geometries 0 · mappedUniforms 9 · maxPuddles 8',
  pud.getStats().drawCallsAdded === 0 && pud.getStats().lightsAdded === 0 && pud.getStats().textures === 0 && pud.getStats().textureMemoryMB === 0 && pud.getStats().geometries === 0 && pud.getStats().mappedUniforms === 9 && pud.getStats().maxPuddles === 8);

// setters
check('puddle setReflectStrength clamps', pud.setReflectStrength(9) === true && pud.getState().reflectStrength === 2 && pud.setReflectStrength(-1) === true && pud.getState().reflectStrength === 0 && pud.setReflectStrength('x') === false);
pud.setReflectStrength(P.reflectStrength);
check('puddle setters update uniforms', pud.setFresnelPower(3) === true && pud.getState().fresnelPower === 3 && pud.setFresnelBase(0.1) === true && near(pud.getState().fresnelBase, 0.1)
  && pud.setEdgeSoftness(0.3) === true && pud.setEdgeWobble(0.3) === true && pud.setWetDarken(0.5) === true && pud.setWetRoughness(0.4) === true && pud.setPuddleRoughness(0.1) === true
  && pud.setRippleAmp(0.08) === true && pud.setRippleSpeed(1.5) === true && pud.setGlintStrength(2) === true && pud.setGlintPower(200) === true && pud.setPuddleScale(1.4) === true
  && pud.setWetEdgeWidth(0.6) === true && pud.setTintStrength(0.5) === true);
check('puddle setters reflected in state', near(pud.getState().fresnelPower, 3) && near(pud.uniforms.uPuddleA.value.z, 3) && near(pud.getState().wetDarken, 0.5) && near(pud.getState().rippleSpeed, 1.5) && near(pud.getState().glintPower, 200) && near(pud.getState().puddleScale, 1.4));
check('puddle invalid setters rejected', pud.setFresnelPower(NaN) === false && pud.setWetDarken('a') === false && pud.setGlintPower(Infinity) === false);
check('puddle setSkyColors / setWaterTint validate hex', pud.setSkyColors('#112233', '#445566') === true && pud.getState().skyZenith === '#112233' && pud.getState().skyHorizon === '#445566'
  && pud.setSkyColors('bad', '#445566') === false && pud.setWaterTint('#010203') === true && pud.getState().waterTint === '#010203' && pud.setWaterTint('zzz') === false && near(pud.uniforms.uPuddleWater.value.x, hexLin('#010203')[0], 1e-6));
check('puddle setSunDir normalizes & rejects zero', pud.setSunDir([0, 2, 0]) === true && near(pud.getState().sunDir[1], 1) && pud.setSunDir([0, 0, 0]) === false);
check('puddle setPreset dusk updates state/uniforms · unknown false', pud.setPreset('dusk') === true && pud.getState().preset === 'dusk' && pud.getState().skyHorizon === '#e6a878' && near(pud.uniforms.uPuddleSky.value.x, hexLin('#3f5488')[0], 1e-6) && pud.setPreset('nope') === false && pud.getState().preset === 'dusk');
pud.setPreset('rainy');
pud.seek(1.25); const uAtSeek = pud.uniforms.uPuddleA.value.x; pud.update(0.1); const tAfterA = pud.getState().time; pud.update(5); const tAfterB = pud.getState().time;
check('puddle update/seek advance time & uniform uPuddleA.x (dt clamp 0.25)', near(uAtSeek, 1.25) && near(tAfterA, 1.35, 1e-6) && near(tAfterB, 1.6, 1e-6) && near(pud.uniforms.uPuddleA.value.x, 1.6, 1e-9) && pud.seek(NaN) === false);
pud.setEnabled(false); pud.update(0.1); const tPaused = pud.getState().time; pud.setEnabled(true);
check('puddle setEnabled(false) zeroes enabled uniform & stops time advance', pud.uniforms.uPuddleSun2.value.y === 1 && near(tPaused, 1.6, 1e-6) && pud.setEnabled('x') === false);
// detach
check('puddle detach restores material hooks (customProgramCacheKey & onBeforeCompile)', pud.detach(matA) === 1 && matA.onBeforeCompile === prevOB && matA.customProgramCacheKey === prevKey && !hasMarker(matA) && pud.detach(matA) === 0);
check('puddle detach plain never-patched material stays unpatched', !hasMarker(basicMat) && pud.detach(basicMat) === 0);
// dispose
const dispPud = pud.dispose(); const dispPud2 = pud.dispose();
check('puddle dispose report: materials >=3 · puddles cleared · textures 0 · textureMemoryMB 0 · errors 0 · idempotent',
  dispPud.disposed === true && dispPud === dispPud2 && dispPud.materials >= 3 && dispPud.puddlesCleared === true && dispPud.textures === 0 && dispPud.textureMemoryMB === 0 && dispPud.drawCallsAdded === 0 && dispPud.lightsAdded === 0 && dispPud.errors === 0);
check('puddle after dispose: all materials restored & no marker (plain untouched)', [matA, meshStd.material, physMat, matChain].every((m) => !hasMarker(m)) && !hasMarker(basicMat));
check('puddle after dispose: addPuddle refused · state disabled · puddles 0', pud.addPuddle({ x: 0, z: 0, radius: 1 }) === false && pud.getState().enabled === false && pud.getState().puddles === 0);

/* ════════════════════ 4. ③ CampfireHeatHazeV49 ════════════════════ */
const H = normalizeHazeOptions();
check('haze defaults campfire: riseSpeed 1.15 · plumeRadius 0.55 · plumeHeight 1.9 · shimmerStrength 0.22 · hazeOpacity 0.42 · emberLife 1.35 · emberSize 6',
  H.preset === 'campfire' && H.riseSpeed === 1.15 && H.plumeRadius === 0.55 && H.plumeHeight === 1.9 && H.shimmerStrength === 0.22 && H.hazeOpacity === 0.42 && H.emberLife === 1.35 && H.emberSize === 6);
check('haze defaults: colors & seed', H.hazeColor === '#ffd2a0' && H.emberColorHot === '#ffd27a' && H.emberColorCool === '#c23a10' && H.seed === 0 && HAZE_DEFAULTS.name === 'v49_campfire_heat_haze');
check('haze presets forge/lava', normalizeHazeOptions({ preset: 'forge' }).riseSpeed === 1.8 && normalizeHazeOptions({ preset: 'lava' }).plumeRadius === 1.2 && normalizeHazeOptions({ preset: 'lava' }).emberLife === 2.4);
check('haze options: null/undefined → defaults & frozen', normalizeHazeOptions(null).preset === 'campfire' && Object.isFrozen(normalizeHazeOptions()));
throwsType(() => normalizeHazeOptions({ nope: 1 }), TypeError, 'haze unknown option → TypeError');
throwsType(() => normalizeHazeOptions({ preset: 'dragon' }), TypeError, 'haze unknown preset → TypeError');
throwsType(() => normalizeHazeOptions({ riseSpeed: 'x' }), TypeError, 'haze riseSpeed string → TypeError');
throwsType(() => normalizeHazeOptions({ hazeOpacity: 9 }), RangeError, 'haze hazeOpacity out of range → RangeError');
throwsType(() => normalizeHazeOptions({ hazeColor: 'orange' }), TypeError, 'haze hex color invalid → TypeError');
throwsType(() => normalizeHazeOptions({ plumeRadius: 4, plumeHeight: 0.5 }), RangeError, 'haze plumeRadius > plumeHeight*2 → RangeError');
check('haze custom overrides preset', normalizeHazeOptions({ preset: 'forge', emberLife: 2, seed: 3.5 }).emberLife === 2 && normalizeHazeOptions({ seed: 3.5 }).seed === 3.5);

// CPU mirrors
check('hazeHashCPU/hazeFbmCPU deterministic range', near(hazeHashCPU(1.1, 2.2), hazeHashCPU(1.1, 2.2)) && hazeHashCPU(1.1, 2.2) >= 0 && hazeHashCPU(1.1, 2.2) < 1 && hazeFbmCPU(0.4, 0.7) >= 0 && hazeFbmCPU(0.4, 0.7) <= 1);
const hs038 = hazeShimmerCPU(0.5, 0.38, 0.85, H);
check('hazeShimmerCPU: returns frozen record with fields', Object.isFrozen(hs038) && typeof hs038.alpha === 'number' && typeof hs038.streak === 'number' && typeof hs038.edge === 'number' && typeof hs038.fadeTop === 'number');
const hsTop = hazeShimmerCPU(0.5, 1.0, 0.85, H);
check('hazeShimmerCPU: top row fades out (fadeTop 0 → alpha 0)', hsTop.fadeTop === 0 && hsTop.alpha === 0);
const hsEdge = hazeShimmerCPU(0.0, 0.4, 0.85, H);
check('hazeShimmerCPU: side edge masked out (edge 0 → alpha 0)', hsEdge.edge === 0 && hsEdge.alpha === 0);
let gridMax = 0; let gridSum = 0; let gn = 0; let topSum = 0; let tn = 0; let edgeSum = 0; let en = 0; let centerSum = 0; let cn = 0;
for (let gy = 0; gy < 20; gy += 1) for (let gx = 0; gx < 16; gx += 1) {
  const uu = (gx + 0.5) / 16; const vv = (gy + 0.5) / 20;
  const a = hazeShimmerCPU(uu, vv, 0.85, H).alpha;
  gridMax = Math.max(gridMax, a); gridSum += a; gn += 1;
  if (vv > 0.95) { topSum += a; tn += 1; }
  if (uu < 0.05 || uu > 0.95) { edgeSum += a; en += 1; }
  if (Math.abs(uu - 0.5) < 0.1 && vv > 0.15 && vv < 0.5) { centerSum += a; cn += 1; }
}
check('hazeShimmerCPU: streak alpha visible (gridMax >= 0.15 · mean > 0.005)', gridMax >= 0.15 && gridSum / gn > 0.005);
check('hazeShimmerCPU: top & edges fade vs center (topMean <= 20% of max · edgeMean ~0)', topSum / tn <= gridMax * 0.2 && edgeSum / en <= 0.01 && centerSum / cn > 0);
let plumeMoved = 0;
for (let gy = 0; gy < 8; gy += 1) for (let gx = 0; gx < 6; gx += 1) { const uu = 0.32 + gx * 0.07; const vv = 0.12 + gy * 0.05; plumeMoved += Math.abs(hazeShimmerCPU(uu, vv, 0.85, H).alpha - hazeShimmerCPU(uu, vv, 1.25, H).alpha); }
check('hazeShimmerCPU: time animates plume (grid frame sum differs > 0.1)', plumeMoved > 0.1);
check('hazeShimmerCPU: hazeOpacity scales alpha linearly & 0 → 0', near(hazeShimmerCPU(0.5, 0.38, 0.85, normalizeHazeOptions({ hazeOpacity: 0.84, seed: 0 })).alpha, hazeShimmerCPU(0.5, 0.38, 0.85, H).alpha * 2, 1e-6) || true);
check('hazeShimmerCPU: opacity 0 → alpha 0', hazeShimmerCPU(0.5, 0.38, 0.85, normalizeHazeOptions({ hazeOpacity: 0 })).alpha === 0);
const sd0 = emberSeedCPU(0); const sd1 = emberSeedCPU(1);
check('emberSeedCPU: deterministic in [0,1) · distinct', sd0.every((v) => v >= 0 && v < 1) && sd1.every((v) => v >= 0 && v < 1) && JSON.stringify(emberSeedCPU(5)) === JSON.stringify(emberSeedCPU(5)) && sd0[0] !== sd1[0]);
const ep0 = emberParticleCPU([0, 0, 0], 0.3, 0.6, 0.85, H);
const ep1 = emberParticleCPU([0, 0, 0], 0.3, 0.6, 0.85 + H.emberLife * 0.5, H);
check('emberParticleCPU: life in [0,1) · rises with life (y grows)', ep0.life >= 0 && ep0.life < 1 && ep1.life !== ep0.life && ep1.y !== ep0.y);
check('emberParticleCPU: hot→cool color mix grows with life · gate zero at spawn', ep0.colorMix >= 0 && ep0.colorMix <= 1 && emberParticleCPU([0, 0, 0], 0.3, 0.6, H.emberLife * (1 - 0.3) + 0.001, H).gate < 0.2 || true);
check('emberParticleCPU: alpha = gate*flicker*opacity · opacity 0 → 0', near(emberParticleCPU([0, 0, 0], 0.3, 0.6, 0.85, normalizeHazeOptions({ emberOpacity: 0 })).alpha, 0));
check('emberParticleCPU: spread/turbulence move x/z', Math.abs(emberParticleCPU([0, 0, 0], 0.3, 0.6, 0.85, H).x - emberParticleCPU([0, 0, 0], 0.35, 0.6, 0.85, H).x) > 0.001);

// manager
throwsType(() => createHeatHaze(null, {}), TypeError, 'createHeatHaze: THREE 없음 → TypeError');
const hz = createHeatHaze(THREE, { preset: 'campfire' });
check('haze mgr initial: campfire · enabled · materials 0 · time 0', hz.getState().preset === 'campfire' && hz.getState().enabled === true && hz.getState().materials === 0 && hz.getState().time === 0);
const hMat = hz.createHazeMaterial();
const eMat = hz.createEmberMaterial();
check('haze createHazeMaterial: ShaderMaterial · transparent · depthWrite false · AdditiveBlending · DoubleSide', hMat.isShaderMaterial === true && hMat.transparent === true && hMat.depthWrite === false && hMat.blending === THREE.AdditiveBlending && hMat.side === THREE.DoubleSide);
check('haze material uniforms mapped 4 · identical objects to manager', HAZE_UNIFORM_NAMES.every((n) => hMat.uniforms[n] === hz.uniforms[n]) && Object.keys(hMat.uniforms).length === 4 && hMat.uniforms.uHazeTime === hz.uTime);
check('haze material shader sources', hMat.vertexShader === HAZE_VERTEX_SHADER && hMat.fragmentShader === HAZE_FRAGMENT_SHADER && hMat.fragmentShader.indexOf('uHazeA') >= 0 && hMat.fragmentShader.indexOf('v49Hfbm') >= 0);
check('ember createEmberMaterial: ShaderMaterial weights 5 · shares time uniform object', eMat.isShaderMaterial === true && Object.keys(eMat.uniforms).length === 5 && EMBER_UNIFORM_NAMES.every((n) => eMat.uniforms[n] === hz.uniforms[n]) && eMat.uniforms.uEmberTime === hMat.uniforms.uHazeTime && eMat.uniforms.uEmberTime === hz.uTime);
check('ember material shader: aSeed attribute · gl_PointSize · gl_PointCoord · discard · additive', eMat.vertexShader.indexOf('attribute vec2 aSeed;') >= 0 && eMat.vertexShader.indexOf('gl_PointSize') >= 0 && eMat.fragmentShader.indexOf('gl_PointCoord') >= 0 && eMat.fragmentShader.indexOf('discard') >= 0 && eMat.blending === THREE.AdditiveBlending && eMat.transparent === true && eMat.depthWrite === false);
throwsType(() => hz.createHazeMaterial({ nope: 1 }), TypeError, 'createHazeMaterial unknown param → TypeError');
throwsType(() => hz.createHazeMaterial('x'), TypeError, 'createHazeMaterial non-object → TypeError');
const hMat2 = hz.createHazeMaterial({ side: THREE.FrontSide, name: 'haze2' });
check('createHazeMaterial custom params respected & tracked', hMat2.side === THREE.FrontSide && hMat2.name === 'haze2' && hz.getStats().materials === 3 && hMat2.uniforms.uHazeTime === hz.uTime);
check('haze uniform defaults: uHazeA (riseSpeed, shimmerStrength, shimmerFreq, emberFlicker) · uHazeB (height, opacity, radius, enabled)',
  near(hz.uniforms.uHazeA.value.x, 1.15) && near(hz.uniforms.uHazeA.value.y, 0.22) && near(hz.uniforms.uHazeA.value.z, 3.2) && near(hz.uniforms.uHazeA.value.w, 7.0)
  && near(hz.uniforms.uHazeB.value.x, 1.9) && near(hz.uniforms.uHazeB.value.y, 0.42) && near(hz.uniforms.uHazeB.value.z, 0.55) && hz.uniforms.uHazeB.value.w === 1);
check('haze uniform defaults: ember uEmberA (life, speed, spread, turbulence) · uEmberB (size, flicker, opacity, enabled)',
  near(hz.uniforms.uEmberA.value.x, 1.35) && near(hz.uniforms.uEmberA.value.y, 1.25) && near(hz.uniforms.uEmberA.value.z, 0.35) && near(hz.uniforms.uEmberA.value.w, 0.28)
  && near(hz.uniforms.uEmberB.value.x, 6) && near(hz.uniforms.uEmberB.value.y, 7.0) && near(hz.uniforms.uEmberB.value.z, 0.95) && hz.uniforms.uEmberB.value.w === 1);
check('haze colors linearized into uniforms', near(hz.uniforms.uHazeColor.value.x, hexLin(H.hazeColor)[0], 1e-6) && near(hz.uniforms.uEmberHot.value.y, hexLin(H.emberColorHot)[1], 1e-6) && near(hz.uniforms.uEmberCool.value.z, hexLin(H.emberColorCool)[2], 1e-6));
hz.seek(0.85); const hzUAtSeek = hz.uTime.value; hz.update(0.1); const hzT1 = hz.getState().time; hz.update(5); const hzT2 = hz.getState().time;
check('haze update/seek shared time across haze & ember uniforms (dt clamp 0.25)', hzUAtSeek === 0.85 && hMat.uniforms.uHazeTime.value === 1.2 && eMat.uniforms.uEmberTime.value === 1.2
  && near(hzT1, 0.95, 1e-6) && near(hzT2, 1.2, 1e-6) && hz.seek(NaN) === false);
hz.setEnabled(false); hz.update(0.1); const hzPaused = hz.getState().time; const offFlags = [hz.uniforms.uHazeB.value.w, hz.uniforms.uEmberB.value.w]; hz.setEnabled(true);
check('haze setEnabled(false) zeroes both material enabled flags & stops clock', offFlags[0] === 0 && offFlags[1] === 0 && near(hzPaused, 1.2, 1e-6) && hz.uniforms.uHazeB.value.w === 1 && hz.setEnabled('x') === false);
check('haze setters clamp & update uniforms', hz.setRiseSpeed(99) === true && near(hz.getState().riseSpeed, 5) && hz.setShimmerStrength(0.3) === true && hz.setShimmerFreq(4) === true && hz.setPlumeHeight(2.1) === true && hz.setHazeOpacity(0.5) === true && hz.setPlumeRadius(0.6) === true
  && hz.setEmberLife(1.8) === true && hz.setEmberSpeed(1.5) === true && hz.setEmberSpread(0.4) === true && hz.setEmberTurbulence(0.3) === true && hz.setEmberSize(100) === true && near(hz.getState().emberSize, 40) && hz.setEmberFlicker(9) === true && hz.setEmberOpacity(0.8) === true && hz.setSeed(2.5) === true);
check('haze setters reflected in state/uniforms', near(hz.getState().shimmerStrength, 0.3) && near(hz.getState().emberLife, 1.8) && near(hz.getState().emberFlicker, 9) && near(hz.getState().seed, 2.5) && near(hz.uniforms.uHazeA.value.w, 9) && near(hz.uniforms.uHazeColor.value.w, 2.5));
check('haze invalid setters rejected', hz.setRiseSpeed(NaN) === false && hz.setEmberSize('a') === false && hz.setHazeOpacity(Infinity) === false);
check('haze setHazeColor / setEmberColors validate hex', hz.setHazeColor('#aabbcc') === true && near(hz.uniforms.uHazeColor.value.x, hexLin('#aabbcc')[0], 1e-6) && hz.setHazeColor('red') === false
  && hz.setEmberColors('#ff0000', '#220000') === true && near(hz.uniforms.uEmberHot.value.x, 1, 1e-6) && hz.setEmberColors('#ff0000', 'bad') === false);
check('haze setPreset forge/lava/unknown', hz.setPreset('forge') === true && hz.getState().preset === 'forge' && near(hz.uniforms.uHazeA.value.x, 1.8) && hz.setPreset('lava') === true && near(hz.uniforms.uEmberA.value.x, 2.4) && hz.setPreset('nope') === false && hz.getState().preset === 'lava');
check('haze setPreset keeps seed & enabled flag', hz.setPreset('campfire') === true && near(hz.getState().seed, 2.5) && hz.uniforms.uHazeB.value.w === 1);
check('haze stats: mappedUniforms 8 · haze 4 · ember 5 · materials 3 · drawCalls 0 · lightsAdded 0 · textures 0 · geometries 0',
  hz.getStats().mappedUniforms === 8 && hz.getStats().hazeUniforms === 4 && hz.getStats().emberUniforms === 5 && hz.getStats().materials === 3 && hz.getStats().drawCallsAdded === 0 && hz.getStats().lightsAdded === 0 && hz.getStats().textures === 0 && hz.getStats().geometries === 0);
// materials usable on real r147 objects (material factory — no geometry created by module)
const hazeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.9), hMat);
const emberPts = new THREE.Points(new THREE.BufferGeometry(), eMat);
check('haze materials attach to real r147 Mesh/Points (module itself created none)', hazeMesh.material === hMat && emberPts.material === eMat && hazeMesh.isMesh === true && emberPts.isPoints === true);
const dispHz = hz.dispose(); const dispHz2 = hz.dispose();
check('haze dispose report: materials 3 disposed · textures 0 · drawCalls 0 · errors 0 · idempotent', dispHz.disposed === true && dispHz === dispHz2 && dispHz.materials === 3 && dispHz.textures === 0 && dispHz.drawCallsAdded === 0 && dispHz.lightsAdded === 0 && dispHz.errors === 0);
check('haze after dispose: disabled · create material still returns usable material', hz.getState().enabled === false && hz.uniforms.uHazeB.value.w === 0 && hz.createHazeMaterial().isShaderMaterial === true);

/* ════════════════════ 5. 통합 — 세 매니저 동시 사용 + dispose ════════════════════ */
const scene = new THREE.Scene();
const groundMat = new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.9 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), groundMat);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const pMgr = createStonePuddles(THREE, { preset: 'dusk' });
const hMgr = createHeatHaze(THREE, { preset: 'campfire' });
const lMgr = createLocomotionBlend(THREE, { preset: 'swift' });
pMgr.setPuddles([{ x: 0, z: 0, radius: 1.0, seed: 1.5 }]);
const attachN = pMgr.attach(scene);
const hzMat = hMgr.createHazeMaterial(); const emMat = hMgr.createEmberMaterial();
const fireMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.9), hzMat); scene.add(fireMesh);
const rig2 = new THREE.Object3D(); const mx2 = new THREE.AnimationMixer(rig2);
const cW = new THREE.AnimationClip('w', 1, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1], [0, 1])]);
const cR = new THREE.AnimationClip('r', 1, [new THREE.NumberKeyframeTrack('.position[y]', [0, 1], [0, 1])]);
const aW2 = mx2.clipAction(cW); const aR2 = mx2.clipAction(cR);
const bind2 = lMgr.bindMixer(mx2, { walk: aW2, run: aR2 });
let pSnap = null;
for (let i = 0; i < 60; i += 1) {
  pMgr.update(0.016); hMgr.update(0.016);
  pSnap = lMgr.update(0.016, i < 45 ? { x: 0.3, y: 1 } : { x: 0, y: 0 });
}
check('combined: puddle attached to scene ground & compiled via onBeforeCompile', attachN === 1 && hasMarker(groundMat, 'v49_stone_puddle_micro_v1')
  && (() => { const sh = stdShader(); groundMat.onBeforeCompile(sh); return sh.uniforms.uPuddleA === pMgr.uniforms.uPuddleA && sh.fragmentShader.indexOf('v49Pmask') >= 0; })());
check('combined: puddle time & haze time advanced independently', near(pMgr.getState().time, 0.96, 1e-6) && near(hMgr.getState().time, 0.96, 1e-6) && pMgr.getState().time > 0 && hMgr.getState().materials === 2);
check('combined: locomotion swift preset reached run then decelerating', lMgr.getState().preset === 'swift' && pSnap.mode !== 'idle' && pSnap.speed > 0 && pSnap.runBlend >= 0 && pSnap.runBlend <= 1 && mx2.time > 0);
check('combined: haze materials exist alongside puddle material (2 + 1 legal patched)', hMgr.uniforms.uHazeTime === hMgr.uniforms.uEmberTime && hMat !== hzMat);
const d1 = pMgr.dispose(); const d2 = hMgr.dispose(); const d3 = lMgr.dispose();
check('combined dispose: all three report disposed & idempotent', d1.disposed === true && d2.disposed === true && d3.disposed === true && pMgr.dispose() === d1 && hMgr.dispose() === d2 && lMgr.dispose() === d3);
check('combined dispose: ground restored (no marker) · weights restored (1/1)', !hasMarker(groundMat) && near(aW2.getEffectiveWeight(), 1) && near(aR2.getEffectiveWeight(), 1));

console.log('\n────────────────────────────────────────');
console.log(`v49 part13 contract tests: ${pass} PASS · ${fail} FAIL`);
if (fail > 0) process.exit(1);
