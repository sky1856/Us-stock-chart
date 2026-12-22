// test_darkchoco_v49_part17.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.15 (차기 17탄)
//   「수면 바닥 물빛 커스틱스 · 아르덴 낙엽/황무지 재·불씨 GPU 드리프트 · 보스 아레나 룬 결계 벽」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part17.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0)
//  · ① WaterCausticsGroundV49 — 프리셋(fountain/puddle/basin) · 옵션 fail-closed · CPU 미러 · 버텍스/프래그먼트 주입 ·
//       실 r147 ShaderLib standard/physical onBeforeCompile(uniform 4 · 훅 체이닝 · 캐시 키 · basic 스킵 · 원복) · 세터/프리셋 · dispose 멱등
//  · ② AmbientLeafAshDriftV49 — 프리셋(town/wasteland/abyss) · 옵션 fail-closed · 해시/시드 결정론 · CPU 미러 ·
//       THREE.Points + BufferGeometry(attributes) + ShaderMaterial(uniform 7) · attach/detach · 재빌드(setCount/면적) · 세터/프리셋 · dispose 멱등
//  · ③ BossArenaBarrierV49 — 프리셋(boss/sanctum/abyss) · 옵션 fail-closed · 육각 격자 CPU 미러 · 거리 반응(접촉 근접) ·
//       ShaderMaterial 1드로우콜 원통 결계 벽 · raise/lower 전개 · 접촉 setContact/clearContact · 세터/프리셋 · dispose 멱등
//  · 통합: 세 매니저를 한 장면에서 함께 구동 + dispose 멱등 + 최초값 원복
//  · BLOCK_META / BUDGET_META 통합 편의 메타
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  CAUSTICS_PRESETS, CAUSTICS_DEFAULTS, CAUSTICS_RANGES, CAUSTICS_OPTION_KEYS, CAUSTICS_UNIFORM_NAMES,
  CAUSTICS_SHADER_SOURCES, CAUSTICS_PATCH_KEY, CAUSTICS_PROGRAM_KEY,
  normalizeWaterCausticsOptions, injectCausticsVertex, injectCausticsFragment, causticSampleCPU,
  createWaterCaustics, WaterCausticsGroundV49,
  DRIFT_PRESETS, DRIFT_SHAPES, DRIFT_SHAPE_CODES, DRIFT_DEFAULTS, DRIFT_RANGES, DRIFT_OPTION_KEYS, DRIFT_UNIFORM_NAMES,
  DRIFT_PROGRAM_KEY, DRIFT_VERTEX_SHADER, DRIFT_FRAGMENT_SHADER, DRIFT_SHADER_SOURCES,
  normalizeAmbientDriftOptions, driftHashCPU, driftSeedCPU, driftSampleCPU,
  createAmbientDrift, AmbientLeafAshDriftV49,
  BARRIER_PRESETS, BARRIER_DEFAULTS, BARRIER_RANGES, BARRIER_OPTION_KEYS, BARRIER_UNIFORM_NAMES, BARRIER_PROGRAM_KEY,
  BARRIER_PHASES, BARRIER_VERTEX_SHADER, BARRIER_FRAGMENT_SHADER, BARRIER_SHADER_SOURCES,
  normalizeArenaBarrierOptions, barrierHexCPU, barrierSampleCPU,
  createArenaBarrier, BossArenaBarrierV49,
} from '../src/dungeon/darkchoco_caustics_embers_barrier_v49.js';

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
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_caustics_embers_barrier_v49.js', import.meta.url), 'utf8');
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
check('module id/version', MODULE_ID === 'darkchoco_caustics_embers_barrier_v49' && MODULE_VERSION === '49.15.0');
check('default export carries all three builders + handles + mirrors', V49
  && V49.createWaterCaustics === createWaterCaustics && V49.createAmbientDrift === createAmbientDrift && V49.createArenaBarrier === createArenaBarrier
  && V49.WaterCausticsGroundV49 === WaterCausticsGroundV49 && V49.AmbientLeafAshDriftV49 === AmbientLeafAshDriftV49 && V49.BossArenaBarrierV49 === BossArenaBarrierV49
  && V49.causticSampleCPU === causticSampleCPU && V49.driftSampleCPU === driftSampleCPU && V49.driftSeedCPU === driftSeedCPU
  && V49.barrierHexCPU === barrierHexCPU && V49.barrierSampleCPU === barrierSampleCPU
  && V49.BLOCK_META === BLOCK_META && V49.BUDGET_META === BUDGET_META
  && V49.CAUSTICS_SHADER_SOURCES === CAUSTICS_SHADER_SOURCES && V49.DRIFT_FRAGMENT_SHADER === DRIFT_FRAGMENT_SHADER
  && V49.BARRIER_FRAGMENT_SHADER === BARRIER_FRAGMENT_SHADER);
check('brief name handles exist & wired', ['WaterCausticsGroundV49', 'AmbientLeafAshDriftV49', 'BossArenaBarrierV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && V49[k].id === k));
check('WaterCausticsGroundV49 handle', WaterCausticsGroundV49.create === createWaterCaustics && WaterCausticsGroundV49.presets === CAUSTICS_PRESETS
  && WaterCausticsGroundV49.defaults === CAUSTICS_DEFAULTS && WaterCausticsGroundV49.ranges === CAUSTICS_RANGES
  && WaterCausticsGroundV49.optionKeys === CAUSTICS_OPTION_KEYS && WaterCausticsGroundV49.uniformNames === CAUSTICS_UNIFORM_NAMES
  && WaterCausticsGroundV49.shaderSources === CAUSTICS_SHADER_SOURCES && WaterCausticsGroundV49.patchKey === CAUSTICS_PATCH_KEY
  && WaterCausticsGroundV49.programKey === CAUSTICS_PROGRAM_KEY);
check('AmbientLeafAshDriftV49 handle', AmbientLeafAshDriftV49.create === createAmbientDrift && AmbientLeafAshDriftV49.presets === DRIFT_PRESETS
  && AmbientLeafAshDriftV49.defaults === DRIFT_DEFAULTS && AmbientLeafAshDriftV49.ranges === DRIFT_RANGES
  && AmbientLeafAshDriftV49.optionKeys === DRIFT_OPTION_KEYS && AmbientLeafAshDriftV49.shapes === DRIFT_SHAPES
  && AmbientLeafAshDriftV49.shapeCodes === DRIFT_SHAPE_CODES && AmbientLeafAshDriftV49.uniformNames === DRIFT_UNIFORM_NAMES
  && AmbientLeafAshDriftV49.vertexShader === DRIFT_VERTEX_SHADER && AmbientLeafAshDriftV49.fragmentShader === DRIFT_FRAGMENT_SHADER
  && AmbientLeafAshDriftV49.shaderSources === DRIFT_SHADER_SOURCES && AmbientLeafAshDriftV49.programKey === DRIFT_PROGRAM_KEY);
check('BossArenaBarrierV49 handle', BossArenaBarrierV49.create === createArenaBarrier && BossArenaBarrierV49.presets === BARRIER_PRESETS
  && BossArenaBarrierV49.defaults === BARRIER_DEFAULTS && BossArenaBarrierV49.ranges === BARRIER_RANGES
  && BossArenaBarrierV49.optionKeys === BARRIER_OPTION_KEYS && BossArenaBarrierV49.uniformNames === BARRIER_UNIFORM_NAMES
  && BossArenaBarrierV49.phases === BARRIER_PHASES && BossArenaBarrierV49.vertexShader === BARRIER_VERTEX_SHADER
  && BossArenaBarrierV49.fragmentShader === BARRIER_FRAGMENT_SHADER && BossArenaBarrierV49.shaderSources === BARRIER_SHADER_SOURCES
  && BossArenaBarrierV49.programKey === BARRIER_PROGRAM_KEY);
check('constants deeply frozen', isFrozenDeep(CAUSTICS_PRESETS) && isFrozenDeep(CAUSTICS_DEFAULTS) && isFrozenDeep(CAUSTICS_RANGES)
  && isFrozenDeep(CAUSTICS_OPTION_KEYS) && isFrozenDeep(CAUSTICS_UNIFORM_NAMES) && isFrozenDeep(CAUSTICS_SHADER_SOURCES)
  && isFrozenDeep(DRIFT_PRESETS) && isFrozenDeep(DRIFT_SHAPES) && isFrozenDeep(DRIFT_SHAPE_CODES) && isFrozenDeep(DRIFT_DEFAULTS)
  && isFrozenDeep(DRIFT_RANGES) && isFrozenDeep(DRIFT_OPTION_KEYS) && isFrozenDeep(DRIFT_UNIFORM_NAMES) && isFrozenDeep(DRIFT_SHADER_SOURCES)
  && isFrozenDeep(BARRIER_PRESETS) && isFrozenDeep(BARRIER_DEFAULTS) && isFrozenDeep(BARRIER_RANGES) && isFrozenDeep(BARRIER_OPTION_KEYS)
  && isFrozenDeep(BARRIER_UNIFORM_NAMES) && isFrozenDeep(BARRIER_PHASES) && isFrozenDeep(BARRIER_SHADER_SOURCES));
check('BLOCK_META: lifecycle · deps [] · frozen', Object.isFrozen(BLOCK_META) && BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION
  && BLOCK_META.kind === 'lifecycle' && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps.length === 0 && Object.isFrozen(BLOCK_META.deps));
check('BUDGET_META: texture 0 · renderTargets 0 · extraLights 0 · caustics 0dc · drift 1dc · barrier 1dc · frozen', Object.isFrozen(BUDGET_META)
  && BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargets === 0 && BUDGET_META.extraLights === 0
  && BUDGET_META.drawCallsAddedPerCaustics === 0 && BUDGET_META.drawCallsAddedPerDrift === 1 && BUDGET_META.drawCallsAddedPerBarrier === 1);
check('caustics: uniform 4 · 앵커 4 · totalEmissiveRadiance 가산만 · exp( 없음 · patchKey', CAUSTICS_UNIFORM_NAMES.length === 4
  && CAUSTICS_UNIFORM_NAMES.join(',') === 'uCaustTime,uCaustA,uCaustB,uCaustColor'
  && CAUSTICS_SHADER_SOURCES.vertexAnchorPars === '#include <common>' && CAUSTICS_SHADER_SOURCES.vertexAnchorBody === '#include <begin_vertex>'
  && CAUSTICS_SHADER_SOURCES.fragmentAnchorPars === '#include <common>' && CAUSTICS_SHADER_SOURCES.fragmentAnchorBody === '#include <emissivemap_fragment>'
  && CAUSTICS_SHADER_SOURCES.fragmentBody.indexOf('totalEmissiveRadiance +=') >= 0 && CAUSTICS_SHADER_SOURCES.fragmentBody.indexOf('exp(') < 0
  && CAUSTICS_SHADER_SOURCES.fragmentBody.indexOf('v49CaustS1') >= 0 && CAUSTICS_SHADER_SOURCES.fragmentBody.indexOf('v49CaustPulse') >= 0
  && CAUSTICS_SHADER_SOURCES.vertexBody.indexOf('modelMatrix * vec4( transformed, 1.0 )') >= 0
  && CAUSTICS_PATCH_KEY === 'v49_water_caustics_v1' && CAUSTICS_PROGRAM_KEY === 'v49-water-caustics-1');
check('drift: uniform 7 · attribute aSeed · Points gl_PointSize/gl_PointCoord · shape 분기 · accentMix', DRIFT_UNIFORM_NAMES.length === 7
  && DRIFT_UNIFORM_NAMES.join(',') === 'uDriftTime,uDriftA,uDriftB,uDriftC,uDriftD,uDriftColorA,uDriftColorB'
  && DRIFT_VERTEX_SHADER.indexOf('attribute vec4 aSeed;') >= 0 && DRIFT_VERTEX_SHADER.indexOf('gl_PointSize') >= 0
  && DRIFT_VERTEX_SHADER.indexOf('swirlLift') >= 0 && DRIFT_VERTEX_SHADER.indexOf('mod( position.x') >= 0
  && DRIFT_FRAGMENT_SHADER.indexOf('gl_PointCoord') >= 0 && DRIFT_FRAGMENT_SHADER.indexOf('uDriftD.y < 0.5') >= 0
  && DRIFT_FRAGMENT_SHADER.indexOf('uDriftD.y < 1.5') >= 0 && DRIFT_FRAGMENT_SHADER.indexOf('glow = 1.2') >= 0
  && DRIFT_FRAGMENT_SHADER.indexOf('1.0 - uDriftD.z') < 0 && DRIFT_VERTEX_SHADER.indexOf('1.0 - uDriftD.z') >= 0
  && DRIFT_PROGRAM_KEY === 'v49-ambient-drift-1');
check('barrier: uniform 7 · 셰이더(atan·벌집 격자·근접 smoothstep·접촉 색·discard)', BARRIER_UNIFORM_NAMES.length === 7
  && BARRIER_UNIFORM_NAMES.join(',') === 'uBarrierTime,uBarrierA,uBarrierB,uBarrierC,uBarrierContact,uBarrierColor,uBarrierContactColor'
  && BARRIER_VERTEX_SHADER.indexOf('vBarrierWorld') >= 0 && BARRIER_FRAGMENT_SHADER.indexOf('atan( vBarrierLocal.x, vBarrierLocal.z )') >= 0
  && BARRIER_FRAGMENT_SHADER.indexOf('1.7320508') >= 0 && BARRIER_FRAGMENT_SHADER.indexOf('uBarrierContact') >= 0
  && BARRIER_FRAGMENT_SHADER.indexOf('distance( vBarrierWorld, uBarrierContact.xyz )') >= 0 && BARRIER_FRAGMENT_SHADER.indexOf('discard') >= 0
  && BARRIER_FRAGMENT_SHADER.indexOf('v49HexEdge') >= 0 && BARRIER_FRAGMENT_SHADER.indexOf('v49BContactAmt') >= 0
  && BARRIER_FRAGMENT_SHADER.indexOf('uBarrierContactColor') >= 0 && BARRIER_PROGRAM_KEY === 'v49-arena-barrier-1'
  && BARRIER_PHASES.join(',') === 'hidden,rising,active,lowering');

/* ════════════════════ 2. ① WaterCausticsGroundV49 ════════════════════ */
const C0 = normalizeWaterCausticsOptions();
check('caustics defaults fountain: scale 1.15 · speed 0.85 · intensity 0.55 · color #a6e8ff · warp 0.42 · sharpness 2.6', C0.preset === 'fountain'
  && C0.causticScale === 1.15 && C0.causticSpeed === 0.85 && C0.causticIntensity === 0.55 && C0.causticColor === '#a6e8ff'
  && C0.warpStrength === 0.42 && C0.sharpness === 2.6 && C0.seed === 0 && C0.name === 'v49_water_caustics');
check('caustics presets: basin > fountain > puddle (intensity) · puddle scale 가장 촘촘 · basin sharpest', CAUSTICS_PRESETS.basin.causticIntensity > CAUSTICS_PRESETS.fountain.causticIntensity
  && CAUSTICS_PRESETS.fountain.causticIntensity > CAUSTICS_PRESETS.puddle.causticIntensity && CAUSTICS_PRESETS.puddle.causticScale > CAUSTICS_PRESETS.fountain.causticScale
  && CAUSTICS_PRESETS.basin.sharpness > CAUSTICS_PRESETS.fountain.sharpness && CAUSTICS_PRESETS.fountain.sharpness > CAUSTICS_PRESETS.puddle.sharpness);
check('caustics options: null → defaults & frozen · override', normalizeWaterCausticsOptions(null).preset === 'fountain' && Object.isFrozen(normalizeWaterCausticsOptions())
  && normalizeWaterCausticsOptions({ preset: 'basin', causticIntensity: 0.9, seed: 3.5 }).causticIntensity === 0.9
  && normalizeWaterCausticsOptions({ preset: 'puddle' }).causticColor === '#8fd8ff');
throwsType(() => normalizeWaterCausticsOptions([]), TypeError, 'caustics options array → TypeError');
throwsType(() => normalizeWaterCausticsOptions({ nope: 1 }), TypeError, 'caustics unknown option → TypeError');
throwsType(() => normalizeWaterCausticsOptions({ preset: 'ocean' }), TypeError, 'caustics unknown preset → TypeError');
throwsType(() => normalizeWaterCausticsOptions({ causticScale: 'big' }), TypeError, 'caustics causticScale string → TypeError');
throwsType(() => normalizeWaterCausticsOptions({ causticScale: 0.01 }), RangeError, 'caustics causticScale out of range → RangeError');
throwsType(() => normalizeWaterCausticsOptions({ causticSpeed: -1 }), RangeError, 'caustics causticSpeed negative → RangeError');
throwsType(() => normalizeWaterCausticsOptions({ causticIntensity: 3 }), RangeError, 'caustics causticIntensity out of range → RangeError');
throwsType(() => normalizeWaterCausticsOptions({ warpStrength: 2 }), RangeError, 'caustics warpStrength out of range → RangeError');
throwsType(() => normalizeWaterCausticsOptions({ sharpness: 0.1 }), RangeError, 'caustics sharpness out of range → RangeError');
throwsType(() => normalizeWaterCausticsOptions({ causticColor: 'blue' }), TypeError, 'caustics causticColor hex 아님 → TypeError');

check('causticSampleCPU: 공식 1:1 일치 · 동결 · 결정론 · 필드 범위', (() => {
  const t = 0.73; const x = 0.42; const z = -0.31; const seed = 0;
  const scale = C0.causticScale; const speed = C0.causticSpeed; const warp = C0.warpStrength;
  const px = x * scale + seed; const pz = z * scale + seed; const tt = t * speed;
  const wx = Math.sin(pz * 1.31 + tt * 0.71) * warp; const wz = Math.cos(px * 1.17 - tt * 0.63) * warp;
  const qx = px + wx; const qz = pz + wz;
  const s1 = Math.sin(qx * 1.43 + tt * 1.07) + Math.sin(qz * 1.27 - tt * 0.93);
  const s2 = Math.sin((qx + qz) * 0.91 - tt * 0.77) + Math.sin((qx - qz) * 1.13 + tt * 0.59);
  const field = (Math.abs(s1) + Math.abs(s2)) * 0.5;
  const line = Math.pow(clamp(1 - field * 0.5, 0, 1), C0.sharpness);
  const pulse = 0.78 + 0.22 * Math.sin(tt * 0.9 + px * 0.37 + pz * 0.41);
  const s = causticSampleCPU(x, z, t, C0);
  return Object.isFrozen(s) && near(s.field, Math.round(field * 10000) / 10000, 1e-4) && near(s.line, Math.round(line * 10000) / 10000, 1e-4)
    && near(s.pulse, Math.round(pulse * 10000) / 10000, 1e-4) && near(s.intensity, Math.round(line * pulse * C0.causticIntensity * 10000) / 10000, 1e-4)
    && s.field >= 0 && s.field <= 2 && s.line >= 0 && s.line <= 1 && s.line === causticSampleCPU(x, z, t, C0).line;
})());
check('causticSampleCPU: 시간 흐름·시드로 무늬 변화 · 강도 0 → 0 · 깊이(sharpness) 조절', (() => {
  const a = causticSampleCPU(0.7, 0.2, 0.3, C0); const b = causticSampleCPU(0.7, 0.2, 1.1, C0);
  const c = causticSampleCPU(0.7, 0.2, 0.3, C0, 5.5); const z0 = causticSampleCPU(0.7, 0.2, 0.3, normalizeWaterCausticsOptions({ causticIntensity: 0 }));
  const sharp = causticSampleCPU(0.7, 0.2, 0.3, normalizeWaterCausticsOptions({ sharpness: 5 }));
  let mx = 0; for (let i = 0; i < 60; i += 1) mx = Math.max(mx, causticSampleCPU(i * 0.31, i * 0.17, 0.5, C0).line);
  return (a.line !== b.line || a.warpedX !== b.warpedX) && a.warpedX !== c.warpedX && z0.intensity === 0 && z0.line === a.line
    && sharp.line <= a.line + 1e-9 && mx > 0.4;
})());

/* injectCausticsVertex / injectCausticsFragment */
const injCV = injectCausticsVertex(THREE.ShaderLib.standard.vertexShader);
check('injectCausticsVertex(standard): common 뒤 varying · begin_vertex 뒤 월드 좌표 · 멱등', injCV.indexOf('#include <common>\nvarying vec3 v49CaustWorld;') >= 0
  && injCV.indexOf('#include <begin_vertex>\nv49CaustWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;') >= 0
  && injCV.split('v49CaustWorld').length - 1 === 2 && injectCausticsVertex(injCV) === injCV);
check('injectCausticsVertex(physical) ok', injectCausticsVertex(THREE.ShaderLib.physical.vertexShader).indexOf('v49CaustWorld =') >= 0);
throwsType(() => injectCausticsVertex(''), TypeError, 'injectCausticsVertex empty → TypeError');
throwsType(() => injectCausticsVertex('void main() {}'), Error, 'injectCausticsVertex anchors 없음 → Error');
const injCF = injectCausticsFragment(THREE.ShaderLib.standard.fragmentShader);
check('injectCausticsFragment(standard): common 뒤 uniform 4 · emissivemap 뒤 가산 · exp( 없음 · 멱등', injCF.indexOf('#include <common>\nuniform float uCaustTime;') >= 0
  && injCF.indexOf('uniform vec4 uCaustA;') >= 0 && injCF.indexOf('uniform vec4 uCaustB;') >= 0 && injCF.indexOf('uniform vec4 uCaustColor;') >= 0
  && injCF.indexOf('varying vec3 v49CaustWorld;') >= 0 && injCF.indexOf('#include <emissivemap_fragment>\n{') >= 0
  && injCF.indexOf('totalEmissiveRadiance += uCaustColor.rgb * v49CaustAmt;') >= 0 && injCF.indexOf('exp(') < 0
  && injectCausticsFragment(injCF) === injCF);
check('injectCausticsFragment(physical) ok', injectCausticsFragment(THREE.ShaderLib.physical.fragmentShader).indexOf('uCaustColor') >= 0);
throwsType(() => injectCausticsFragment(''), TypeError, 'injectCausticsFragment empty → TypeError');
throwsType(() => injectCausticsFragment('void main() {}'), Error, 'injectCausticsFragment anchors 없음 → Error');

/* createWaterCaustics with real r147 */
const caust = createWaterCaustics(THREE, { preset: 'fountain' });
const caustState0 = caust.getState();
check('caustics init: fountain · enabled · targets 0 · mappedUniforms 4 · textures 0 · drawCallsAdded 0', caustState0.preset === 'fountain' && caustState0.enabled === true
  && caustState0.targets === 0 && caust.getStats().mappedUniforms === 4 && caust.getStats().textures === 0 && caust.getStats().drawCallsAdded === 0
  && caust.getStats().lightsAdded === 0 && caust.getStats().geometries === 0 && caust.getStats().meshesAdded === 0);
const caustOrigOB = THREE.MeshStandardMaterial.prototype.onBeforeCompile;
const floorMat = new THREE.MeshStandardMaterial({ color: 0x4a5266, roughness: 0.8, metalness: 0.05 });
const floorCtrl = new THREE.MeshStandardMaterial({ color: 0x4a5266, roughness: 0.8, metalness: 0.05 });
const floorPhys = new THREE.MeshPhysicalMaterial({ color: 0x556070, roughness: 0.5, metalness: 0.1, clearcoat: 0.3 });
const caustBasic = new THREE.MeshBasicMaterial({ color: 0x223344 });
check('caustics attach: standard 1 · 중복 0 · physical 1 · basic 스킵 · 대조군 불변 · 마커', caust.attach(floorMat) === 1 && caust.attach(floorMat) === 0
  && caust.attach(floorPhys) === 1 && caust.attach(caustBasic) === 0 && caust.getStats().attachedMaterials === 2
  && hasMarker(floorMat, CAUSTICS_PATCH_KEY) && hasMarker(floorPhys, CAUSTICS_PATCH_KEY)
  && !hasMarker(floorCtrl, CAUSTICS_PATCH_KEY) && !hasMarker(caustBasic, CAUSTICS_PATCH_KEY));
const shCStd = stdShader();
floorMat.onBeforeCompile(shCStd);
check('caustics onBeforeCompile(standard): vertex varying + 월드 · fragment uniform 4 공유 · 가산', shCStd.vertexShader.indexOf('v49CaustWorld = ( modelMatrix') >= 0
  && shCStd.fragmentShader.indexOf('uCaustA') >= 0 && shCStd.fragmentShader.indexOf('totalEmissiveRadiance += uCaustColor.rgb') >= 0
  && shCStd.uniforms.uCaustTime === caust.uniforms.uCaustTime && shCStd.uniforms.uCaustA === caust.uniforms.uCaustA
  && shCStd.uniforms.uCaustB === caust.uniforms.uCaustB && shCStd.uniforms.uCaustColor === caust.uniforms.uCaustColor
  && caust.getStats().compiled >= 1);
const shCStd2 = stdShader();
floorMat.onBeforeCompile(shCStd2);
check('caustics onBeforeCompile 멱등 (두 번 호출 중복 주입 없음)', shCStd2.fragmentShader === shCStd.fragmentShader && shCStd2.vertexShader === shCStd.vertexShader
  && shCStd2.fragmentShader.split('uCaustA').length - 1 === 5);
const shCPhys = physShader();
floorPhys.onBeforeCompile(shCPhys);
check('caustics onBeforeCompile(physical) · uniform 값(fountain) · 색 선형', shCPhys.fragmentShader.indexOf('v49CaustS1') >= 0 && shCPhys.vertexShader.indexOf('v49CaustWorld') >= 0
  && caust.uniforms.uCaustA.value.x === C0.causticScale && near(caust.uniforms.uCaustA.value.y, C0.causticSpeed, 1e-6)
  && near(caust.uniforms.uCaustA.value.z, C0.causticIntensity, 1e-6) && near(caust.uniforms.uCaustA.value.w, C0.sharpness, 1e-6)
  && near(caust.uniforms.uCaustB.value.x, C0.warpStrength, 1e-6) && caust.uniforms.uCaustB.value.y === 1 && caust.uniforms.uCaustB.value.z === 0
  && near(caust.uniforms.uCaustColor.value.x, hexToLinearTest('#a6e8ff')[0], 1e-3));
// 훅 체이닝
let cChained = 0;
const cChainMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
cChainMat.onBeforeCompile = function origHook(sh) { cChained += 1; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n// causticsOrigHook'); };
const cChainOrigKey = cChainMat.customProgramCacheKey;
caust.attach(cChainMat);
const shCChain = stdShader();
cChainMat.onBeforeCompile(shCChain);
check('caustics 훅 체이닝: 이전 훅 호출 보존 · 두 주입 모두 존재 · 캐시 키 원본+마커', cChained === 1 && shCChain.fragmentShader.indexOf('// causticsOrigHook') >= 0
  && shCChain.fragmentShader.indexOf('uCaustA') >= 0 && hasMarker(cChainMat, CAUSTICS_PATCH_KEY)
  && cChainMat.customProgramCacheKey() === (typeof cChainOrigKey === 'function' ? cChainOrigKey.call(cChainMat) : '') + '|' + CAUSTICS_PATCH_KEY);
check('caustics detach: 원복 · chain 원복 · 대조군 미패치', caust.detach(cChainMat) === 1 && caust.detach(floorMat) === 1 && floorMat.onBeforeCompile === caustOrigOB
  && floorMat.customProgramCacheKey === THREE.MeshStandardMaterial.prototype.customProgramCacheKey && !hasMarker(floorMat, CAUSTICS_PATCH_KEY)
  && caust.getState().targets === 1);
caust.attach(floorMat);
// update / seek
let csnap = null;
for (let i = 0; i < 30; i += 1) csnap = caust.update(1 / 60);
check('caustics update: time 0.5 · uniform time 반영 · sample0 CPU 일치', near(csnap.time, 0.5, 1e-4) && near(caust.uniforms.uCaustTime.value, 0.5)
  && near(csnap.sample0.line, causticSampleCPU(0, 0, 0.5, C0).line, 1e-4));
check('caustics seek: 1.25 반영 · 음수/문자열 false', caust.seek(1.25) === true && near(caust.uniforms.uCaustTime.value, 1.25) && caust.seek(-1) === false && caust.seek('x') === false);
const ctBefore = caust.getState().time;
caust.update(9);
check('caustics update dt clamp 0.25 · 비유한 dt 안전', near(caust.getState().time - ctBefore, 0.25, 1e-6) && caust.update('x') !== null && near(caust.getState().time, ctBefore + 0.25, 1e-6));
// setters
check('caustics setters: clamp & reject', caust.setCausticIntensity(9) === true && caust.uniforms.uCaustA.value.z === CAUSTICS_RANGES.causticIntensity[1]
  && caust.setCausticIntensity('x') === false && caust.setCausticScale(0.01) === true && caust.uniforms.uCaustA.value.x === CAUSTICS_RANGES.causticScale[0]
  && caust.setCausticSpeed(99) === true && caust.uniforms.uCaustA.value.y === CAUSTICS_RANGES.causticSpeed[1]
  && caust.setWarpStrength(0.8) === true && near(caust.uniforms.uCaustB.value.x, 0.8) && caust.setSharpness(5) === true && caust.uniforms.uCaustA.value.w === 5
  && caust.setCausticColor('#00ff88') === true && near(caust.uniforms.uCaustColor.value.y, 1.0, 1e-3) && caust.setCausticColor('nope') === false
  && caust.setCausticScale('x') === false);
caust.setPreset('puddle');
check('caustics setPreset(puddle): scale·색·세기 갱신 · uniform 반영 · invalid false', caust.getState().preset === 'puddle'
  && near(caust.getState().causticScale, CAUSTICS_PRESETS.puddle.causticScale) && caust.getState().causticColor === CAUSTICS_PRESETS.puddle.causticColor
  && near(caust.uniforms.uCaustColor.value.x, hexToLinearTest('#8fd8ff')[0], 1e-3) && caust.uniforms.uCaustA.value.x === CAUSTICS_PRESETS.puddle.causticScale
  && caust.setPreset('nope') === false);
caust.setEnabled(false);
const cTimeDis = caust.getState().time;
caust.update(0.1);
check('caustics disabled: enabled uniform 0 · 시간 정지', caust.uniforms.uCaustB.value.y === 0 && near(caust.getState().time, cTimeDis) && caust.getState().enabled === false);
caust.setEnabled(true);
check('caustics re-enabled: enabled uniform 1', caust.uniforms.uCaustB.value.y === 1);
const cRep = caust.dispose();
const cRep2 = caust.dispose();
check('caustics dispose: 멱등 · 전 재질 원복 · 보고(water_caustics · materials 2) · 이후 attach/update 차단', cRep === cRep2 && cRep.disposed === true && cRep.kind === 'water_caustics'
  && cRep.materials === 2 && cRep.textures === 0 && cRep.drawCallsAdded === 0 && cRep.lightsAdded === 0 && cRep.errors === 0
  && floorMat.onBeforeCompile === caustOrigOB && !hasMarker(floorMat, CAUSTICS_PATCH_KEY) && !hasMarker(floorPhys, CAUSTICS_PATCH_KEY)
  && caust.getStats().disposed === true && caust.attach(floorMat) === 0 && caust.update(0.1) === null);

/* ════════════════════ 3. ② AmbientLeafAshDriftV49 ════════════════════ */
const D0 = normalizeAmbientDriftOptions();
check('drift defaults town: count 96 · 16×12 · height 6 · leaf · #a3bd72/#f2c6d8 · accentMix 0.35 · fall 0.35', D0.preset === 'town'
  && D0.count === 96 && D0.areaX === 16 && D0.areaZ === 12 && D0.height === 6 && D0.shape === 'leaf'
  && D0.colorA === '#a3bd72' && D0.colorB === '#f2c6d8' && D0.accentMix === 0.35 && D0.accentGlow === 0.15
  && D0.fallSpeed === 0.35 && D0.windX === 0.35 && D0.windZ === 0.12 && D0.swirlRadius === 0.6 && D0.swirlSpeed === 0.5
  && D0.size === 14 && D0.opacity === 0.75 && D0.seed === 0 && D0.name === 'v49_ambient_drift');
check('drift presets: town leaf · wasteland ash · abyss ember · accentMix abyss > town > wasteland · wind 세기', DRIFT_PRESETS.town.shape === 'leaf'
  && DRIFT_PRESETS.wasteland.shape === 'ash' && DRIFT_PRESETS.abyss.shape === 'ember'
  && DRIFT_PRESETS.abyss.accentMix > DRIFT_PRESETS.town.accentMix && DRIFT_PRESETS.town.accentMix > DRIFT_PRESETS.wasteland.accentMix
  && DRIFT_PRESETS.wasteland.windX > DRIFT_PRESETS.town.windX && DRIFT_PRESETS.wasteland.colorB === '#ff9a48'
  && DRIFT_SHAPES.length === 3 && DRIFT_SHAPE_CODES.leaf === 0 && DRIFT_SHAPE_CODES.ash === 1 && DRIFT_SHAPE_CODES.ember === 2);
check('drift options: null → defaults & frozen · override', normalizeAmbientDriftOptions(null).preset === 'town' && Object.isFrozen(normalizeAmbientDriftOptions())
  && normalizeAmbientDriftOptions({ preset: 'wasteland', count: 64, seed: 2.5 }).count === 64
  && normalizeAmbientDriftOptions({ preset: 'abyss' }).shape === 'ember' && normalizeAmbientDriftOptions({ preset: 'abyss', seed: 2.5 }).seed === 2.5);
throwsType(() => normalizeAmbientDriftOptions([]), TypeError, 'drift options array → TypeError');
throwsType(() => normalizeAmbientDriftOptions({ nope: 1 }), TypeError, 'drift unknown option → TypeError');
throwsType(() => normalizeAmbientDriftOptions({ preset: 'forest' }), TypeError, 'drift unknown preset → TypeError');
throwsType(() => normalizeAmbientDriftOptions({ shape: 'star' }), TypeError, 'drift unknown shape → TypeError');
throwsType(() => normalizeAmbientDriftOptions({ count: 12.5 }), TypeError, 'drift count non-int → TypeError');
throwsType(() => normalizeAmbientDriftOptions({ count: 8 }), RangeError, 'drift count out of range → RangeError');
throwsType(() => normalizeAmbientDriftOptions({ areaX: 1 }), RangeError, 'drift areaX out of range → RangeError');
throwsType(() => normalizeAmbientDriftOptions({ fallSpeed: 'fast' }), TypeError, 'drift fallSpeed string → TypeError');
throwsType(() => normalizeAmbientDriftOptions({ opacity: 0.001 }), RangeError, 'drift opacity out of range → RangeError');
throwsType(() => normalizeAmbientDriftOptions({ accentMix: 1.5 }), RangeError, 'drift accentMix out of range → RangeError');
throwsType(() => normalizeAmbientDriftOptions({ size: 99 }), RangeError, 'drift size out of range → RangeError');
throwsType(() => normalizeAmbientDriftOptions({ colorA: 'green' }), TypeError, 'drift colorA hex 아님 → TypeError');

check('driftHashCPU: 0..1 · 결정론 · 인덱스/솔트로 분산', (() => {
  const a = driftHashCPU(3, 1.3); const b = driftHashCPU(3, 1.3); const c = driftHashCPU(4, 1.3); const d = driftHashCPU(3, 7.9);
  return a >= 0 && a < 1 && a === b && a !== c && a !== d;
})());
const sd0 = driftSeedCPU(5, 0);
check('driftSeedCPU: baseX/Z ∈ [-0.5, 0.5] · phase/rate/swirl/kind ∈ [0, 1] · 결정론 · 동결', Object.isFrozen(sd0)
  && Math.abs(sd0.baseX) <= 0.5 && Math.abs(sd0.baseZ) <= 0.5 && sd0.phase >= 0 && sd0.phase <= 1 && sd0.rate >= 0 && sd0.rate <= 1
  && sd0.swirl >= 0 && sd0.swirl <= 1 && sd0.kind >= 0 && sd0.kind <= 1
  && JSON.stringify(sd0) === JSON.stringify(driftSeedCPU(5, 0)) && JSON.stringify(sd0) !== JSON.stringify(driftSeedCPU(5, 7)));
check('driftSampleCPU: 공식 1:1 미러 · accent = kind ≥ 1−accentMix · fade 양끝 0 · 결정론', (() => {
  const aSeed = [0.25, 0.4, 0.6, 0.9];
  const t = 1.3; const bx = 0.7; const bz = -0.4;
  const rate = 0.65 + (1.35 - 0.65) * 0.4;
  const phase = (() => { const v = 0.25 + t * D0.fallSpeed * rate / D0.height; return v - Math.floor(v); })();
  const y0 = D0.baseY + D0.height * (1 - phase);
  const modp = (x, mm) => ((x % mm) + mm) % mm;
  const wrapX = modp(bx + D0.windX * t * rate + D0.areaX * 8, D0.areaX) - 0.5 * D0.areaX;
  const wrapZ = modp(bz + D0.windZ * t * rate + D0.areaZ * 8, D0.areaZ) - 0.5 * D0.areaZ;
  const sw = t * D0.swirlSpeed * (0.7 + 0.6 * 0.9) + 0.6 * Math.PI * 2;
  const lift = 0.35 + 0.65 * Math.sin(phase * Math.PI);
  const ex = wrapX + Math.sin(sw) * D0.swirlRadius * lift;
  const ey = y0 + Math.sin(sw * 1.3 + 1.7) * D0.swirlRadius * 0.18;
  const ez = wrapZ + Math.cos(sw * 0.9) * D0.swirlRadius * lift;
  const s = driftSampleCPU(bx, bz, aSeed, t, D0);
  const low = driftSampleCPU(bx, bz, [0.25, 0.4, 0.6, 0.01], t, D0);
  const mid = driftSampleCPU(bx, bz, [0.04, 0.4, 0.6, 0.5], t, D0);
  return Object.isFrozen(s) && near(s.phase, Math.round(phase * 10000) / 10000, 1e-4) && near(s.x, Math.round(ex * 10000) / 10000, 1e-3)
    && near(s.y, Math.round(ey * 10000) / 10000, 1e-3) && near(s.z, Math.round(ez * 10000) / 10000, 1e-3)
    && near(s.wrapX, Math.round(wrapX * 10000) / 10000, 1e-4) && near(s.wrapZ, Math.round(wrapZ * 10000) / 10000, 1e-4)
    && s.accent === 1 && low.accent === 0 && s.accent !== mid.accent
    && s.fade >= 0 && s.fade <= 1 && s.twinkle >= 0.5 && s.twinkle <= 1 && s.sizeMul > 0 && JSON.stringify(s) === JSON.stringify(driftSampleCPU(bx, bz, aSeed, t, D0));
})());
check('driftSampleCPU: phase 0/1 페이드 0 · 중간 페이드 1 · 시간 따라 이동 · 영역 + 소용돌이 안', (() => {
  const edge0 = driftSampleCPU(0, 0, [0, 0.4, 0.3, 0.2], 0, D0); // phase = 0
  const midP = driftSampleCPU(0, 0, [0.5, 0.4, 0.3, 0.2], 0, D0);
  const a = driftSampleCPU(0.2, 0.1, [0.3, 0.5, 0.1, 0.2], 0.5, D0);
  const b = driftSampleCPU(0.2, 0.1, [0.3, 0.5, 0.1, 0.2], 1.7, D0);
  return edge0.fade === 0 && midP.fade === 1 && (a.x !== b.x || a.y !== b.y || a.z !== b.z)
    && Math.abs(a.x) <= D0.areaX * 0.5 + D0.swirlRadius + 0.01 && Math.abs(a.z) <= D0.areaZ * 0.5 + D0.swirlRadius + 0.01
    && a.y >= D0.baseY - D0.swirlRadius * 0.18 - 0.01 && a.y <= D0.baseY + D0.height + D0.swirlRadius * 0.18 + 0.01;
})());

/* createAmbientDrift with real r147 */
const drift = createAmbientDrift(THREE, { preset: 'town' });
const driftState0 = drift.getState();
check('drift init: town · count 96 · Points 1 · geometry attributes position+aSeed · stats points 1 drawCalls 1 textures 0 mappedUniforms 7', driftState0.preset === 'town'
  && driftState0.count === 96 && drift.points && drift.points.isPoints === true && drift.points.name === 'v49_ambient_drift'
  && drift.points.frustumCulled === false && drift.points.renderOrder === 3 && drift.geometry.getAttribute('position').count === 96
  && drift.geometry.getAttribute('aSeed').count === 96 && drift.geometry.getAttribute('aSeed').itemSize === 4
  && drift.getStats().points === 1 && drift.getStats().particles === 96 && drift.getStats().drawCallsAdded === 1
  && drift.getStats().geometries === 1 && drift.getStats().materials === 1 && drift.getStats().textures === 0
  && drift.getStats().mappedUniforms === 7 && drift.material.isShaderMaterial === true
  && drift.material.transparent === true && drift.material.depthWrite === false && drift.material.toneMapped === false
  && drift.material.blending === THREE.NormalBlending && driftState0.attached === false);
check('drift uniforms(town): A 16/12/6/0.05 · B 0.35/0.35/0.12/0.6 · C 0.5/14/0.75/1 · D 0/0/0.35/0.15 · colors 선형', drift.uniforms.uDriftA.value.toArray().join(',') === '16,12,6,0.05'
  && near(drift.uniforms.uDriftB.value.x, 0.35, 1e-6) && near(drift.uniforms.uDriftB.value.y, 0.35, 1e-6) && near(drift.uniforms.uDriftB.value.z, 0.12, 1e-6)
  && near(drift.uniforms.uDriftB.value.w, 0.6, 1e-6) && near(drift.uniforms.uDriftC.value.x, 0.5, 1e-6) && drift.uniforms.uDriftC.value.y === 14
  && near(drift.uniforms.uDriftC.value.z, 0.75, 1e-6) && drift.uniforms.uDriftC.value.w === 1 && drift.uniforms.uDriftD.value.x === 0
  && drift.uniforms.uDriftD.value.y === 0 && near(drift.uniforms.uDriftD.value.z, 0.35, 1e-6) && near(drift.uniforms.uDriftD.value.w, 0.15, 1e-6)
  && near(drift.uniforms.uDriftColorA.value.x, hexToLinearTest('#a3bd72')[0], 1e-3) && near(drift.uniforms.uDriftColorB.value.y, hexToLinearTest('#f2c6d8')[1], 1e-3));
// determinism: 같은 옵션 두 매니저의 position/aSeed 배열 동일
{
  const driftB = createAmbientDrift(THREE, { preset: 'town' });
  const pa = drift.geometry.getAttribute('position').array; const pb = driftB.geometry.getAttribute('position').array;
  const sa = drift.geometry.getAttribute('aSeed').array; const sb = driftB.geometry.getAttribute('aSeed').array;
  let same = pa.length === pb.length && sa.length === sb.length;
  for (let i = 0; same && i < pa.length; i += 1) if (pa[i] !== pb[i]) same = false;
  for (let i = 0; same && i < sa.length; i += 1) if (sa[i] !== sb[i]) same = false;
  check('drift 결정론: 같은 seed 두 매니저 position·aSeed 배열 완전 동일', same);
  driftB.dispose();
}
const driftGroup = new THREE.Group();
throwsType(() => drift.attach(null), TypeError, 'drift attach null → TypeError');
throwsType(() => drift.attach({ add() {} }), TypeError, 'drift attach non-Object3D → TypeError');
check('drift attach(group): 자식 추가 · attached true · 재attach 중복 0', drift.attach(driftGroup) === drift.points && driftGroup.children.length === 1
  && drift.getState().attached === true && drift.attach(driftGroup) === drift.points && driftGroup.children.length === 1);
check('drift detach: 제거 · attached false', drift.detach() === true && driftGroup.children.length === 0 && drift.getState().attached === false && drift.detach() === false);
drift.attach(driftGroup);
// update / seek
let dsnap = null;
for (let i = 0; i < 30; i += 1) dsnap = drift.update(1 / 60);
check('drift update: time 0.5 · uniform time · count/points/drawCalls 스냅샷', near(dsnap.time, 0.5, 1e-4) && near(drift.uniforms.uDriftTime.value, 0.5)
  && dsnap.count === 96 && dsnap.points === 1 && dsnap.drawCallsAdded === 1 && dsnap.attached === true && dsnap.enabled === true);
check('drift seek: 1.25 반영 · 음수/문자열 false', drift.seek(1.25) === true && near(drift.uniforms.uDriftTime.value, 1.25) && drift.seek(-1) === false && drift.seek('x') === false);
const dtBefore = drift.getState().time;
drift.update(9);
check('drift update dt clamp 0.25 · 비유한 dt 안전', near(drift.getState().time - dtBefore, 0.25, 1e-6) && drift.update('x') !== null && near(drift.getState().time, dtBefore + 0.25, 1e-6));
// setters
check('drift setters: clamp & reject', drift.setCount(9999) === true && drift.getState().count === DRIFT_RANGES.count[1]
  && drift.setCount('x') === false && drift.geometry.getAttribute('position').count === DRIFT_RANGES.count[1]
  && drift.setHeight(99) === true && drift.uniforms.uDriftA.value.z === DRIFT_RANGES.height[1] && drift.setBaseY(-2) === true && drift.uniforms.uDriftA.value.w === -2
  && drift.setFallSpeed(99) === true && drift.uniforms.uDriftB.value.x === DRIFT_RANGES.fallSpeed[1] && drift.setWind(9, -9) === true
  && drift.uniforms.uDriftB.value.y === DRIFT_RANGES.windX[1] && drift.uniforms.uDriftB.value.z === DRIFT_RANGES.windZ[0]
  && drift.setSwirlRadius(-1) === true && drift.uniforms.uDriftB.value.w === 0 && drift.setSwirlSpeed(99) === true && drift.uniforms.uDriftC.value.x === DRIFT_RANGES.swirlSpeed[1]
  && drift.setSize(1) === true && drift.uniforms.uDriftC.value.y === 1 && drift.setOpacity(0.001) === true && drift.uniforms.uDriftC.value.z === DRIFT_RANGES.opacity[0]
  && drift.setAccentMix(9) === true && drift.uniforms.uDriftD.value.z === 1 && drift.setAccentGlow(9) === true && drift.uniforms.uDriftD.value.w === 2
  && drift.setColorA('#00ff88') === true && near(drift.uniforms.uDriftColorA.value.y, 1.0, 1e-3) && drift.setColorA('nope') === false
  && drift.setColorB('#0000ff') === true && drift.setOpacity('x') === false);
check('drift setAreaSize(8, 6): rebuild position·areaX/Z uniform · invalid false', drift.setAreaSize(8, 6) === true && drift.uniforms.uDriftA.value.x === 8
  && drift.uniforms.uDriftA.value.y === 6 && drift.setAreaSize('x', 6) === false);
const geomBeforePreset = drift.geometry;
drift.setPreset('wasteland');
const geomAfterPreset = drift.geometry;
check('drift setPreset(wasteland): count 128 재빌드 · shapeCode 1 · 색·uniform 갱신 · invalid false', drift.getState().preset === 'wasteland'
  && drift.getState().count === 128 && geomAfterPreset !== geomBeforePreset && geomAfterPreset.getAttribute('position').count === 128
  && drift.uniforms.uDriftD.value.y === 1 && drift.getState().shape === 'ash' && drift.getState().colorA === '#a49c92'
  && near(drift.uniforms.uDriftColorB.value.x, hexToLinearTest('#ff9a48')[0], 1e-3) && drift.points.geometry === geomAfterPreset && drift.setPreset('nope') === false);
drift.setPreset('abyss');
check('drift setPreset(abyss): shapeCode 2 · accentMix 0.42 · count 112', drift.getState().shape === 'ember' && drift.uniforms.uDriftD.value.y === 2
  && near(drift.uniforms.uDriftD.value.z, 0.42, 1e-6) && drift.getState().count === 112);
drift.setEnabled(false);
const dTimeDis = drift.getState().time;
drift.update(0.1);
check('drift disabled: enabled uniform 0 · 시간 정지', drift.uniforms.uDriftC.value.w === 0 && near(drift.getState().time, dTimeDis) && drift.getState().enabled === false);
drift.setEnabled(true);
check('drift re-enabled: enabled uniform 1', drift.uniforms.uDriftC.value.w === 1);
const dRep = drift.dispose();
const dRep2 = drift.dispose();
const snapAfter = drift.update(0.1);
check('drift dispose: 멱등 · 그룹에서 제거 · 보고(ambient_drift · points 1) · 이후 attach/update 차단', dRep === dRep2 && dRep.disposed === true && dRep.kind === 'ambient_drift'
  && dRep.points === 1 && dRep.geometries === 1 && dRep.materials === 1 && dRep.textures === 0 && dRep.drawCallsAdded === 1 && dRep.lightsAdded === 0 && dRep.errors === 0
  && driftGroup.children.length === 0 && drift.getStats().disposed === true && snapAfter === null && drift.attach(driftGroup) === null);

/* ════════════════════ 4. ③ BossArenaBarrierV49 ════════════════════ */
const B0 = normalizeArenaBarrierOptions();
check('barrier defaults boss: #8fd6ff/#eaf8ff · radius 6 · height 3.2 · segments 96 · opacity 0.62 · hexScale 1.25 · lineWidth 0.09 · proximity 2.6 · pulse 0.12/1.6 · edgeFade 0.22 · rise 0.9', B0.preset === 'boss'
  && B0.baseColor === '#8fd6ff' && B0.contactColor === '#eaf8ff' && B0.radius === 6 && B0.height === 3.2 && B0.segments === 96
  && B0.opacity === 0.62 && B0.hexScale === 1.25 && B0.lineWidth === 0.09 && B0.proximityRadius === 2.6 && B0.pulseDepth === 0.12
  && B0.pulseSpeed === 1.6 && B0.edgeFade === 0.22 && B0.riseDuration === 0.9 && B0.contactStrength === 0 && B0.seed === 0 && B0.name === 'v49_arena_barrier');
check('barrier presets: sanctum 황금 #ffd98a · abyss 보라 #b58cff · abyss 반지름/높이 최대', BARRIER_PRESETS.sanctum.baseColor === '#ffd98a'
  && BARRIER_PRESETS.abyss.baseColor === '#b58cff' && BARRIER_PRESETS.abyss.radius > BARRIER_PRESETS.boss.radius
  && BARRIER_PRESETS.abyss.height > BARRIER_PRESETS.boss.height && BARRIER_PRESETS.sanctum.hexScale > BARRIER_PRESETS.boss.hexScale
  && BARRIER_PRESETS.abyss.opacity > BARRIER_PRESETS.boss.opacity);
check('barrier options: null → defaults & frozen · override', normalizeArenaBarrierOptions(null).preset === 'boss' && Object.isFrozen(normalizeArenaBarrierOptions())
  && normalizeArenaBarrierOptions({ preset: 'sanctum', radius: 4.5 }).radius === 4.5 && normalizeArenaBarrierOptions({ preset: 'abyss' }).contactColor === '#f2e4ff');
throwsType(() => normalizeArenaBarrierOptions([]), TypeError, 'barrier options array → TypeError');
throwsType(() => normalizeArenaBarrierOptions({ nope: 1 }), TypeError, 'barrier unknown option → TypeError');
throwsType(() => normalizeArenaBarrierOptions({ preset: 'arena' }), TypeError, 'barrier unknown preset → TypeError');
throwsType(() => normalizeArenaBarrierOptions({ segments: 32.5 }), TypeError, 'barrier segments non-int → TypeError');
throwsType(() => normalizeArenaBarrierOptions({ segments: 8 }), RangeError, 'barrier segments out of range → RangeError');
throwsType(() => normalizeArenaBarrierOptions({ radius: 0.5 }), RangeError, 'barrier radius out of range → RangeError');
throwsType(() => normalizeArenaBarrierOptions({ height: 20 }), RangeError, 'barrier height out of range → RangeError');
throwsType(() => normalizeArenaBarrierOptions({ opacity: 'x' }), TypeError, 'barrier opacity string → TypeError');
throwsType(() => normalizeArenaBarrierOptions({ lineWidth: 0.9 }), RangeError, 'barrier lineWidth out of range → RangeError');
throwsType(() => normalizeArenaBarrierOptions({ edgeFade: 0.9 }), RangeError, 'barrier edgeFade out of range → RangeError');
throwsType(() => normalizeArenaBarrierOptions({ contactStrength: 3 }), RangeError, 'barrier contactStrength out of range → RangeError');
throwsType(() => normalizeArenaBarrierOptions({ baseColor: 'blue' }), TypeError, 'barrier baseColor hex 아님 → TypeError');

check('barrierHexCPU: 셀 중심(0,0) edgeDist 0.5 · 경계(0.5,0) edgeDist 0 · 0≤edgeDist≤0.5 · 결정론', (() => {
  const c = barrierHexCPU(0, 0, 1); const b = barrierHexCPU(0.5, 0, 1);
  return near(c.edgeDist, 0.5, 1e-3) && near(c.gvX, 0, 1e-4) && near(c.gvY, 0, 1e-4)
    && near(b.edgeDist, 0, 1e-3) && c.edgeDist >= 0 && c.edgeDist <= 0.5
    && JSON.stringify(c) === JSON.stringify(barrierHexCPU(0, 0, 1)) && Object.isFrozen(c);
})());

/* barrierSampleCPU */
const bNoContact = barrierSampleCPU({ x: 0, y: 1.6, z: 6 }, 0.5, B0, null, 0, 1);
check('barrierSampleCPU(무접촉): proximity 0 · contactAmt 0 · 중단 높이 base·alpha > 0 · colorMix 0', bNoContact.proximity === 0 && bNoContact.contactAmt === 0
  && bNoContact.baseAmt > 0 && bNoContact.alpha > 0 && bNoContact.colorMix === 0 && Object.isFrozen(bNoContact));
const bContactPt = { x: 0, y: 1.6, z: 6 };
const bNear = barrierSampleCPU({ x: 0.2, y: 1.6, z: 6 }, 0.5, B0, bContactPt, 1, 1);
const bFar = barrierSampleCPU({ x: 4.0, y: 1.6, z: 6 }, 0.5, B0, bContactPt, 1, 1);
const bZeroStr = barrierSampleCPU({ x: 0.2, y: 1.6, z: 6 }, 0.5, B0, bContactPt, 0, 1);
check('barrierSampleCPU(접촉): 근접 proximity>0 · contactAmt>0 · alpha > 무접촉 · colorMix>0 · 원거리/힘0 → 0', bNear.proximity > 0.5 && bNear.contactAmt > 0
  && bNear.alpha > bNoContact.alpha && bNear.colorMix > 0 && bFar.proximity === 0 && bFar.contactAmt === 0
  && bFar.alpha === barrierSampleCPU({ x: 4.0, y: 1.6, z: 6 }, 0.5, B0, null, 0, 1).alpha
  && bZeroStr.proximity === 0 && bZeroStr.contactAmt === 0);
check('barrierSampleCPU(전개 reveal): 0 → alpha 0 · 0.5 는 하단만 · 1 → 상단까지 · y01 경계', (() => {
  const low = barrierSampleCPU({ x: 0, y: 0.8, z: 6 }, 0.5, B0, null, 0, 0.5);
  const high = barrierSampleCPU({ x: 0, y: 2.6, z: 6 }, 0.5, B0, null, 0, 0.5);
  const hidden = barrierSampleCPU({ x: 0, y: 1.6, z: 6 }, 0.5, B0, null, 0, 0);
  const full = barrierSampleCPU({ x: 0, y: 2.6, z: 6 }, 0.5, B0, null, 0, 1);
  return low.rise > 0.9 && low.alpha > 0 && high.rise === 0 && high.alpha === 0 && hidden.alpha === 0 && full.rise > 0.9 && full.alpha > 0;
})());
check('barrierSampleCPU(가장자리 페이드): 바닥 y=0 edgeMask 0 → alpha 0 · y 상단 edgeMask 0 · 중단 edgeMask 1', (() => {
  const bot = barrierSampleCPU({ x: 0, y: 0, z: 6 }, 0.5, B0, null, 0, 1);
  const top = barrierSampleCPU({ x: 0, y: 3.2, z: 6 }, 0.5, B0, null, 0, 1);
  return bot.edgeMask === 0 && bot.baseAmt === 0 && top.edgeMask === 0 && bNoContact.edgeMask === 1;
})());
check('barrierSampleCPU(육각 패턴): 접촉부 셀 경계 vs 셀 중심 → 경계 hexEdge 높고 contactAmt 큼 · 시간 따라 pulse 변화·범위', (() => {
  // 육각 셀 중심 hp(0.5, 2.598) · 이웃과의 경계 hp(0.75, 2.165) — arc = hp.x/hexScale · y = hp.y/hexScale
  const scale = B0.hexScale; const rad = B0.radius;
  const ptAt = (hpx, hpy) => { const arc = hpx / scale; const ang = arc / rad; const y = hpy / scale; return { x: Math.sin(ang) * rad, y, z: Math.cos(ang) * rad }; };
  const pEdge = ptAt(0.75, 2.165); const pCenter = ptAt(0.5, 2.598);
  const sEdge = barrierSampleCPU(pEdge, 0.5, B0, pEdge, 1, 1);
  const sCenter = barrierSampleCPU(pCenter, 0.5, B0, pCenter, 1, 1);
  const a = barrierSampleCPU(pCenter, 0.1, B0, pCenter, 1, 1);
  const b = barrierSampleCPU(pCenter, 1.4, B0, pCenter, 1, 1);
  return sEdge.hexEdge > 0.8 && sEdge.contactAmt > sCenter.contactAmt && sCenter.hexCore > 0.5
    && a.pulse !== b.pulse && a.pulse >= 1 - B0.pulseDepth - 1e-4 && a.pulse <= 1 + 1e-4;
})());

/* createArenaBarrier with real r147 */
const barrier = createArenaBarrier(THREE, { preset: 'boss' });
const barrierState0 = barrier.getState();
check('barrier init: boss · hidden · reveal 0 · ShaderMaterial 1드로우콜 · CylinderGeometry open-ended · scale=(6,3.2,6) · y=1.6 · uniform 7', barrierState0.preset === 'boss'
  && barrierState0.phase === 'hidden' && barrierState0.reveal === 0 && barrier.mesh.isMesh === true && barrier.mesh.name === 'v49_arena_barrier'
  && barrier.mesh.material.isShaderMaterial === true && barrier.mesh.material.name === 'v49_arena_barrier_mat'
  && barrier.mesh.geometry.type === 'CylinderGeometry' && barrier.mesh.geometry.parameters.openEnded === true
  && barrier.mesh.geometry.parameters.radiusTop === 1 && barrier.mesh.geometry.parameters.radiusBottom === 1 && barrier.mesh.geometry.parameters.height === 1
  && near(barrier.mesh.scale.x, B0.radius) && near(barrier.mesh.scale.y, B0.height) && near(barrier.mesh.scale.z, B0.radius)
  && near(barrier.mesh.position.y, B0.height / 2) && barrier.mesh.frustumCulled === false && barrier.mesh.renderOrder === 4
  && barrier.mesh.material.blending === THREE.AdditiveBlending && barrier.mesh.material.depthWrite === false && barrier.mesh.material.depthTest === true
  && barrier.mesh.material.side === THREE.DoubleSide && barrier.mesh.material.transparent === true && barrier.mesh.material.toneMapped === false
  && Object.keys(barrier.mesh.material.uniforms).length === 7 && barrier.getStats().drawCallsAdded === 1 && barrier.getStats().meshes === 1
  && barrier.getStats().geometries === 1 && barrier.getStats().materials === 1 && barrier.getStats().mappedUniforms === 7
  && barrier.getStats().textures === 0 && barrier.getStats().disposed === false && barrierState0.attached === false
  && barrier.uniforms.uBarrierA.value.toArray().join(',') === '6,3.2,0,1'
  && near(barrier.uniforms.uBarrierColor.value.x, hexToLinearTest('#8fd6ff')[0], 1e-3));
const arenaGroup = new THREE.Group();
throwsType(() => barrier.attach(null), TypeError, 'barrier attach null → TypeError');
throwsType(() => barrier.attach({ add() {} }), TypeError, 'barrier attach non-Object3D → TypeError');
check('barrier attach(group): 자식 추가 · 재attach 중복 0 · detach 제거', barrier.attach(arenaGroup) === barrier.mesh && arenaGroup.children.length === 1
  && barrier.getState().attached === true && barrier.attach(arenaGroup) === barrier.mesh && arenaGroup.children.length === 1
  && barrier.detach() === true && arenaGroup.children.length === 0 && barrier.detach() === false);
barrier.attach(arenaGroup);
// raise / lower 흐름
check('barrier raise(0.8): rising · reveal 0 · target 1 · raises 1 · 유효하지 않은 인자 false', barrier.raise(0.8) === true && barrier.getState().phase === 'rising'
  && barrier.getState().reveal === 0 && barrier.getState().revealTarget === 1 && barrier.getStats().raises === 1 && barrier.raise(-1) === false && barrier.raise('x') === false);
barrier.update(0.25); barrier.update(0.25);
const bHalf = barrier.getState();
check('barrier update 0.5s / 0.8s: reveal 0.625 · rising · uniform A.z 동일', near(bHalf.reveal, 0.625, 1e-4) && bHalf.phase === 'rising'
  && near(barrier.uniforms.uBarrierA.value.z, 0.625, 1e-4) && near(bHalf.time, 0.5, 1e-4));
barrier.update(0.25); barrier.update(0.25);
const bActive = barrier.getState();
check('barrier update 1.0s: reveal 1 도달 · phase active · uniform A.z 1', bActive.reveal === 1 && bActive.phase === 'active' && barrier.uniforms.uBarrierA.value.z === 1);
// lower
check('barrier lower(0.6): lowering · target 0', (() => {
  const ok = barrier.lower(0.6); return ok === true && barrier.getState().phase === 'lowering' && barrier.getState().revealTarget === 0 && barrier.getStats().lowers === 1;
})());
barrier.update(0.25); barrier.update(0.25); barrier.update(0.25);
check('barrier lower 완료: reveal 0 · phase hidden · uniform A.z 0', barrier.getState().reveal === 0 && barrier.getState().phase === 'hidden' && barrier.uniforms.uBarrierA.value.z === 0);
barrier.raise(0);
check('barrier raise(0): 즉시 reveal 1 · active', barrier.getState().reveal === 1 && barrier.getState().phase === 'active' && barrier.uniforms.uBarrierA.value.z === 1);
// contact
check('barrier setContact({x,y,z}): true · contactStrength 1 · uniform contact [x,y,z,1]', barrier.setContact({ x: 0.4, y: 1.5, z: 5.9 }) === true
  && near(barrier.getState().contactStrength, 1) && near(barrier.uniforms.uBarrierContact.value.x, 0.4) && near(barrier.uniforms.uBarrierContact.value.y, 1.5)
  && near(barrier.uniforms.uBarrierContact.value.z, 5.9) && near(barrier.uniforms.uBarrierContact.value.w, 1));
const contactObj = new THREE.Object3D(); contactObj.position.set(-2.2, 0.9, 4.8); contactObj.updateMatrixWorld(true);
check('barrier setContact(Object3D, 1.5): getWorldPosition 좌표 · strength 1.5', barrier.setContact(contactObj, 1.5) === true && near(barrier.uniforms.uBarrierContact.value.x, -2.2)
  && near(barrier.uniforms.uBarrierContact.value.y, 0.9) && near(barrier.uniforms.uBarrierContact.value.z, 4.8) && near(barrier.uniforms.uBarrierContact.value.w, 1.5));
check('barrier setContact invalid → false · clearContact → strength 0', barrier.setContact(null) === false && barrier.setContact({ x: 'a', y: 0, z: 0 }) === false
  && barrier.setContact({ x: 0, y: 0, z: 0 }, 'x') === false && barrier.clearContact() === true && barrier.getState().contactStrength === 0
  && barrier.uniforms.uBarrierContact.value.w === 0 && barrier.setContact([1, 2, 3], 9) === true && barrier.uniforms.uBarrierContact.value.w === 2);
// update dt clamp & seek
check('barrier seek: 0.8 반영 · 음수 false · update dt clamp 0.25', barrier.seek(0.8) === true && near(barrier.uniforms.uBarrierTime.value, 0.8) && barrier.seek(-1) === false);
const bt0 = barrier.getState().time;
barrier.update(9);
check('barrier update dt clamp 0.25 · 비유한 dt 안전', near(barrier.getState().time - bt0, 0.25, 1e-6) && barrier.update('x') !== null && near(barrier.getState().time, bt0 + 0.25, 1e-6));
// setters
check('barrier setters: clamp & reject', barrier.setRadius(99) === true && barrier.getState().radius === BARRIER_RANGES.radius[1] && near(barrier.mesh.scale.x, BARRIER_RANGES.radius[1])
  && barrier.setHeight(99) === true && barrier.getState().height === BARRIER_RANGES.height[1] && near(barrier.mesh.scale.y, BARRIER_RANGES.height[1])
  && near(barrier.mesh.position.y, BARRIER_RANGES.height[1] / 2) && barrier.setOpacity(9) === true && barrier.uniforms.uBarrierB.value.y === 1
  && barrier.setHexScale(9) === true && barrier.uniforms.uBarrierB.value.x === BARRIER_RANGES.hexScale[1] && barrier.setLineWidth(0) === true && near(barrier.uniforms.uBarrierB.value.w, 0.02)
  && barrier.setProximityRadius(99) === true && barrier.uniforms.uBarrierB.value.z === BARRIER_RANGES.proximityRadius[1]
  && barrier.setPulseDepth(9) === true && barrier.uniforms.uBarrierC.value.x === 0.5 && barrier.setPulseSpeed(99) === true && barrier.uniforms.uBarrierC.value.y === 8
  && barrier.setEdgeFade(9) === true && near(barrier.uniforms.uBarrierC.value.z, 0.6) && barrier.setRiseDuration(99) === true && barrier.getState().riseDuration === 5
  && barrier.setContactStrength(9) === true && barrier.getState().contactStrength === 2 && barrier.setContactStrength('x') === false
  && barrier.setBaseColor('#00ff88') === true && near(barrier.uniforms.uBarrierColor.value.y, 1.0, 1e-3) && barrier.setBaseColor('nope') === false
  && barrier.setContactColor('#ffffff') === true && barrier.setContactColor('nope') === false && barrier.setRadius('x') === false);
check('barrier setPosition(1.5, 0.2, -2): mesh 위치 = (1.5, 0.2+height/2, -2) · invalid false', barrier.setPosition(1.5, 0.2, -2) === true
  && near(barrier.mesh.position.x, 1.5) && near(barrier.mesh.position.z, -2) && near(barrier.mesh.position.y, 0.2 + barrier.getState().height / 2)
  && barrier.setPosition('x', 0, 0) === false && barrier.setPosition(0, 0, 0) === true);
barrier.setPreset('sanctum');
check('barrier setPreset(sanctum): 색·반지름·hexScale 갱신 · uniform 반영 · invalid false', barrier.getState().preset === 'sanctum'
  && barrier.getState().baseColor === '#ffd98a' && near(barrier.getState().radius, BARRIER_PRESETS.sanctum.radius)
  && near(barrier.mesh.scale.x, BARRIER_PRESETS.sanctum.radius) && near(barrier.uniforms.uBarrierColor.value.x, hexToLinearTest('#ffd98a')[0], 1e-3)
  && near(barrier.uniforms.uBarrierB.value.x, BARRIER_PRESETS.sanctum.hexScale) && barrier.setPreset('nope') === false);
barrier.setEnabled(false);
const bTimeDis = barrier.getState().time;
barrier.update(0.1);
check('barrier disabled: enabled uniform 0 · 시간 정지', barrier.uniforms.uBarrierA.value.w === 0 && near(barrier.getState().time, bTimeDis) && barrier.setEnabled('x') === false);
barrier.setEnabled(true);
check('barrier re-enabled: enabled uniform 1', barrier.uniforms.uBarrierA.value.w === 1);
const bRep = barrier.dispose();
const bRep2 = barrier.dispose();
check('barrier dispose: 멱등 · 링/메시 제거 · 보고(arena_barrier · meshes 1) · 이후 attach/raise/update 차단', bRep === bRep2 && bRep.disposed === true && bRep.kind === 'arena_barrier'
  && bRep.meshes === 1 && bRep.materials === 1 && bRep.textures === 0 && bRep.drawCallsAdded === 1 && bRep.lightsAdded === 0 && bRep.errors === 0
  && arenaGroup.children.length === 0 && barrier.getStats().disposed === true && barrier.attach(arenaGroup) === null && barrier.raise(1) === false && barrier.update(0.1) === null);

/* ════════════════════ 5. 통합 — 세 매니저 한 장면 ════════════════════ */
const scene = new THREE.Scene();
const poolMat = new THREE.MeshStandardMaterial({ color: 0x2b3a44, roughness: 0.7, metalness: 0.05 });
const pool = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), poolMat); pool.rotation.x = -Math.PI / 2; scene.add(pool);
const poolCtrl = new THREE.MeshStandardMaterial({ color: 0x2b3a44 });
const poolCtrlMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), poolCtrl); scene.add(poolCtrlMesh);
const driftGroupI = new THREE.Group(); scene.add(driftGroupI);
const arenaGroupI = new THREE.Group(); scene.add(arenaGroupI);
const caustI = createWaterCaustics(THREE, { preset: 'fountain' });
const driftI = createAmbientDrift(THREE, { preset: 'abyss' });
const barrierI = createArenaBarrier(THREE, { preset: 'boss' });
caustI.attach(pool);
driftI.attach(driftGroupI);
barrierI.attach(arenaGroupI);
barrierI.raise(0.5);
let iC = null; let iD = null; let iB = null;
for (let i = 0; i < 30; i += 1) { iC = caustI.update(1 / 60); iD = driftI.update(1 / 60); iB = barrierI.update(1 / 60); }
check('통합 0.5s: 커스틱스 패치(풀만) · 드리프트 Points 자식 · 결계 active·reveal 1·접촉 반응', hasMarker(poolMat, CAUSTICS_PATCH_KEY) && !hasMarker(poolCtrl, CAUSTICS_PATCH_KEY)
  && driftGroupI.children.length === 1 && arenaGroupI.children.length === 1 && barrierI.getState().phase === 'active' && barrierI.getState().reveal === 1
  && near(iC.time, 0.5, 1e-4) && near(iD.time, 0.5, 1e-4) && near(iB.time, 0.5, 1e-4) && caustI.getStats().attachedMaterials === 1
  && driftI.getStats().drawCallsAdded === 1 && barrierI.getStats().drawCallsAdded === 1 && caustI.getStats().drawCallsAdded === 0
  && BUDGET_META.drawCallsAddedPerCaustics + BUDGET_META.drawCallsAddedPerDrift + BUDGET_META.drawCallsAddedPerBarrier === 2);
const d1 = caustI.dispose(); const d2 = driftI.dispose(); const d3 = barrierI.dispose();
check('통합 dispose: 3 매니저 멱등 · 최초값 원복 · 글린트 원복 · 링 제거', d1.disposed && d2.disposed && d3.disposed
  && !hasMarker(poolMat, CAUSTICS_PATCH_KEY) && driftGroupI.children.length === 0 && arenaGroupI.children.length === 0
  && caustI.dispose() === d1 && driftI.dispose() === d2 && barrierI.dispose() === d3
  && caustI.getStats().disposed === true && driftI.getStats().disposed === true && barrierI.getStats().disposed === true);

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
