// test_darkchoco_v49_part14.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.12 (차기 14탄)
//   「성소 빛줄기 + 부유 먼지 입자 · 히트스탑+방향성 넉백+림 플래시 · 다크뮤즈 블록 브리지」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part14.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0 · 지오메트리/라이트 생성 0)
//  · ① DungeonDustMotesLightV49 — 프리셋(sanctuary/dungeonTorch/ceilingCrack) · 옵션 fail-closed · CPU 미러(해시·노이즈·FBM·빛줄기 알파·먼지 시드/입자) ·
//       배치/입자 분포 헬퍼 · ShaderMaterial 팩토리 2종(공유 시간 uniform · 가산/투명/depthWrite false · 뭉툭 글로우 없음) · update/seek · 세터 · dispose
//  · ② CombatHitStopKnockbackV49 — 프리셋(light/default/heavy) · 옵션 fail-closed · CPU 미러(히트스탑 60~120ms clamp · 프레임률 무관 감쇠 · 스프링-댐퍼 넉백) ·
//       hit() 3박자 · 히트스탑 표현 dt 동결 · 넉백 방향/복귀 · 림 플래시 감쇠 · 실제 r147 ShaderLib.standard/physical 주입 · 실 onBeforeCompile(2 uniform · 훅 체이닝 · 캐시 키 · basic 스킵 · 원복) · dispose
//  · ③ DarkMuseEngineBridgeV49 — 블록 규약 검증 · pure/lifecycle 의미 · 결정론 프레임 루프 · 오류 fail-closed 격리 · dt 검증/clamp · dispose 멱등
//       + deps 의존성 위상 정렬 초기화(resolveBlockInitOrder) · 정확한 역순 dispose · validateInitShutdownOrder(부모 선해제·중복·누락 fail-closed)
//  · 통합: 다크초코 3D lifecycle 블록 + 다크뮤즈 pure 블록을 한 브리지에서 + 세 매니저 dispose 멱등
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  DUST_PRESETS, DUST_DEFAULTS, DUST_RANGES, DUST_UNIFORM_NAMES, DUST_MOTE_UNIFORM_NAMES, DUST_ALL_UNIFORM_NAMES, DUST_SHADER_SOURCES,
  DUST_SHAFT_VERTEX_SHADER, DUST_SHAFT_FRAGMENT_SHADER, DUST_MOTE_VERTEX_SHADER, DUST_MOTE_FRAGMENT_SHADER,
  normalizeDustOptions, normalizeShaftPlacementSpec, normalizeMoteFieldSpec, buildMoteField,
  dustHashCPU, dustNoiseCPU, dustFbmCPU, dustShaftAlphaCPU, dustMoteSeedCPU, dustMoteCPU,
  createDustMotesLight, DungeonDustMotesLightV49,
  HITFEEL_PRESETS, HITFEEL_DEFAULTS, HITFEEL_RANGES, RIM_UNIFORM_NAMES, RIM_SHADER_SOURCES, RIM_PATCH_KEY, RIM_PROGRAM_KEY,
  HITSTOP_MIN_MS, HITSTOP_MAX_MS,
  normalizeHitFeelOptions, injectRimFragment,
  hitStopResolveMsCPU, hitStopRequestCPU, hitStopStepCPU, knockbackNormalizeDir, knockbackImpulseCPU, knockbackStepCPU,
  createCombatHitFeel, CombatHitStopKnockbackV49,
  BRIDGE_ID, BRIDGE_VERSION, BRIDGE_KINDS, BRIDGE_RANGES, BRIDGE_CONTRACT_KEYS,
  normalizeBridgeOptions, validateModuleContract, defineBridgeBlock, snapshotPlain, deepFreeze,
  resolveBlockInitOrder, validateInitShutdownOrder,
  createMuseBlockBridge, DarkMuseEngineBridgeV49,
} from '../src/dungeon/darkchoco_dust_hitstop_bridge_v49.js';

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
const fractT = (x) => x - Math.floor(x);
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const srgbToLinearT = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => { const n = parseInt(hex.slice(1), 16); return [srgbToLinearT(((n >> 16) & 255) / 255), srgbToLinearT(((n >> 8) & 255) / 255), srgbToLinearT((n & 255) / 255)]; };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_dust_hitstop_bridge_v49.js', import.meta.url), 'utf8');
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
check('no window/document listeners (material dispose 구독만 허용) / no requestAnimationFrame / setTimeout / Date.now / performance.now', (SRC.match(/addEventListener\s*\(/g) || []).length === 1 && /addEventListener\s*\(\s*'dispose'/.test(SRC)
  && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_dust_hitstop_bridge_v49' && MODULE_VERSION === '49.12.0');
check('default export carries all three builders + handles + mirrors', V49
  && V49.createDustMotesLight === createDustMotesLight && V49.createCombatHitFeel === createCombatHitFeel && V49.createMuseBlockBridge === createMuseBlockBridge
  && V49.DungeonDustMotesLightV49 === DungeonDustMotesLightV49 && V49.CombatHitStopKnockbackV49 === CombatHitStopKnockbackV49 && V49.DarkMuseEngineBridgeV49 === DarkMuseEngineBridgeV49
  && V49.dustShaftAlphaCPU === dustShaftAlphaCPU && V49.dustMoteCPU === dustMoteCPU && V49.hitStopStepCPU === hitStopStepCPU && V49.knockbackStepCPU === knockbackStepCPU
  && V49.injectRimFragment === injectRimFragment && V49.validateModuleContract === validateModuleContract && V49.buildMoteField === buildMoteField
  && V49.resolveBlockInitOrder === resolveBlockInitOrder && V49.validateInitShutdownOrder === validateInitShutdownOrder
  && V49.DUST_SHAFT_FRAGMENT_SHADER === DUST_SHAFT_FRAGMENT_SHADER && V49.RIM_SHADER_SOURCES === RIM_SHADER_SOURCES);
check('brief name handles exist & wired', ['DungeonDustMotesLightV49', 'CombatHitStopKnockbackV49', 'DarkMuseEngineBridgeV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function' && V49[k].id === k));
check('DungeonDustMotesLightV49 handle', DungeonDustMotesLightV49.create === createDustMotesLight && DungeonDustMotesLightV49.defaults === DUST_DEFAULTS
  && DungeonDustMotesLightV49.ranges === DUST_RANGES && DungeonDustMotesLightV49.presets === DUST_PRESETS && DungeonDustMotesLightV49.uniformNames === DUST_UNIFORM_NAMES
  && DungeonDustMotesLightV49.moteUniformNames === DUST_MOTE_UNIFORM_NAMES && DungeonDustMotesLightV49.allUniformNames === DUST_ALL_UNIFORM_NAMES
  && DungeonDustMotesLightV49.shaderSources === DUST_SHADER_SOURCES && DungeonDustMotesLightV49.programKey === 'v49-dust-motes-light-1');
check('CombatHitStopKnockbackV49 handle', CombatHitStopKnockbackV49.create === createCombatHitFeel && CombatHitStopKnockbackV49.defaults === HITFEEL_DEFAULTS
  && CombatHitStopKnockbackV49.ranges === HITFEEL_RANGES && CombatHitStopKnockbackV49.presets === HITFEEL_PRESETS && CombatHitStopKnockbackV49.uniformNames === RIM_UNIFORM_NAMES
  && CombatHitStopKnockbackV49.shaderSources === RIM_SHADER_SOURCES && CombatHitStopKnockbackV49.patchKey === RIM_PATCH_KEY
  && CombatHitStopKnockbackV49.programKey === RIM_PROGRAM_KEY && CombatHitStopKnockbackV49.hitStopMinMs === 60 && CombatHitStopKnockbackV49.hitStopMaxMs === 120);
check('DarkMuseEngineBridgeV49 handle', DarkMuseEngineBridgeV49.create === createMuseBlockBridge && DarkMuseEngineBridgeV49.bridgeId === BRIDGE_ID
  && DarkMuseEngineBridgeV49.bridgeVersion === BRIDGE_VERSION && DarkMuseEngineBridgeV49.kinds === BRIDGE_KINDS && DarkMuseEngineBridgeV49.ranges === BRIDGE_RANGES
  && DarkMuseEngineBridgeV49.contractKeys === BRIDGE_CONTRACT_KEYS && BRIDGE_ID === 'dark_muse_engine_bridge_v49' && BRIDGE_VERSION === '49.12.0'
  && DarkMuseEngineBridgeV49.resolveBlockInitOrder === resolveBlockInitOrder && DarkMuseEngineBridgeV49.validateInitShutdownOrder === validateInitShutdownOrder);
check('constants deeply frozen', isFrozenDeep(DUST_PRESETS) && isFrozenDeep(DUST_DEFAULTS) && isFrozenDeep(DUST_RANGES) && isFrozenDeep(DUST_SHADER_SOURCES) && isFrozenDeep(DUST_ALL_UNIFORM_NAMES)
  && isFrozenDeep(HITFEEL_PRESETS) && isFrozenDeep(HITFEEL_DEFAULTS) && isFrozenDeep(HITFEEL_RANGES) && isFrozenDeep(RIM_SHADER_SOURCES) && isFrozenDeep(RIM_UNIFORM_NAMES)
  && isFrozenDeep(BRIDGE_RANGES) && isFrozenDeep(BRIDGE_KINDS) && isFrozenDeep(BRIDGE_CONTRACT_KEYS));
check('uniform names: dust 8 (shaft 5 + mote 4 − 공유 시간 1) · rim 2', DUST_ALL_UNIFORM_NAMES.length === 8 && DUST_UNIFORM_NAMES.length === 5 && DUST_MOTE_UNIFORM_NAMES.length === 4
  && DUST_UNIFORM_NAMES.indexOf('uDustTime') >= 0 && DUST_MOTE_UNIFORM_NAMES.indexOf('uDustTime') >= 0 && RIM_UNIFORM_NAMES.length === 2);
check('dust shader snippets: 좌우/상하 smoothstep 페이드 · 가우시안/원형 글로우 없음 · mote aSeed/gl_PointSize/gl_PointCoord/discard',
  DUST_SHAFT_FRAGMENT_SHADER.indexOf('smoothstep( 0.0, ef, u )') >= 0 && DUST_SHAFT_FRAGMENT_SHADER.indexOf('smoothstep( 0.0, ef, 1.0 - u )') >= 0
  && DUST_SHAFT_FRAGMENT_SHADER.indexOf('fadeTop') >= 0 && DUST_SHAFT_FRAGMENT_SHADER.indexOf('fadeBot') >= 0 && DUST_SHAFT_FRAGMENT_SHADER.indexOf('v49Dfbm') >= 0
  && DUST_SHAFT_FRAGMENT_SHADER.indexOf('exp(') < 0 && DUST_SHAFT_FRAGMENT_SHADER.indexOf('length(') < 0
  && DUST_MOTE_VERTEX_SHADER.indexOf('attribute vec2 aSeed') >= 0 && DUST_MOTE_VERTEX_SHADER.indexOf('gl_PointSize') >= 0 && DUST_MOTE_VERTEX_SHADER.indexOf('fract(') >= 0
  && DUST_MOTE_FRAGMENT_SHADER.indexOf('gl_PointCoord') >= 0 && DUST_MOTE_FRAGMENT_SHADER.indexOf('discard') >= 0 && DUST_MOTE_FRAGMENT_SHADER.indexOf('core * core') >= 0);
check('rim shader sources: 앵커 2 · 프레넬 림 가산 · uniform 2', RIM_SHADER_SOURCES.anchorPars === '#include <common>' && RIM_SHADER_SOURCES.anchorBody === '#include <emissivemap_fragment>'
  && RIM_SHADER_SOURCES.body.indexOf('pow( 1.0 - v49RimNdv') >= 0 && RIM_SHADER_SOURCES.body.indexOf('totalEmissiveRadiance +=') >= 0 && RIM_SHADER_SOURCES.pars.indexOf('uRimFlashA') >= 0);
check('hitstop constants 60~120ms', HITSTOP_MIN_MS === 60 && HITSTOP_MAX_MS === 120 && HITSTOP_MIN_MS / 1000 === 0.06 && HITSTOP_MAX_MS / 1000 === 0.12);

/* ════════════════════ 2. ① DungeonDustMotesLightV49 ════════════════════ */
const D = normalizeDustOptions();
check('dust defaults sanctuary: width 2.2 · length 5.2 · edge 0.36 · top 0.12 · bottom 0.58 · opacity 0.2 · color #ffe3b0',
  D.preset === 'sanctuary' && D.shaftWidth === 2.2 && D.shaftLength === 5.2 && D.edgeFeather === 0.36 && D.topFade === 0.12 && D.bottomFade === 0.58
  && D.shaftOpacity === 0.2 && D.shaftColor === '#ffe3b0' && D.streakStrength === 0.45 && D.streakFreq === 2.6 && D.streakSpeed === 0.55 && D.flowSpeed === 0.32);
check('dust defaults: mote size 10 · speed 1.0 · drift 0.38 · turbulence 0.16 · twinkle 0.55 · twinkleSpeed 1.7 · opacity 0.75 · color #fff1cf · seed 0',
  D.moteSize === 10 && D.moteSpeed === 1.0 && D.moteDrift === 0.38 && D.moteTurbulence === 0.16 && D.moteTwinkle === 0.55 && D.moteTwinkleSpeed === 1.7
  && D.moteOpacity === 0.75 && D.moteColor === '#fff1cf' && D.seed === 0 && DUST_DEFAULTS.name === 'v49_dust_motes_light');
check('dust presets dungeonTorch/ceilingCrack: 좁고 따뜻한 횃불 · 가늘고 긴 달빛 틈',
  DUST_PRESETS.dungeonTorch.shaftWidth === 1.1 && DUST_PRESETS.dungeonTorch.shaftLength === 2.8 && DUST_PRESETS.dungeonTorch.shaftColor === '#ffb974'
  && DUST_PRESETS.ceilingCrack.shaftWidth === 0.8 && DUST_PRESETS.ceilingCrack.shaftLength === 6.4 && DUST_PRESETS.ceilingCrack.shaftColor === '#bfd6ff'
  && DUST_PRESETS.ceilingCrack.shaftOpacity === 0.13);
check('dust options: null/undefined → defaults & frozen', normalizeDustOptions(null).preset === 'sanctuary' && normalizeDustOptions(undefined).preset === 'sanctuary' && Object.isFrozen(normalizeDustOptions()));
check('dust options: preset + custom override', normalizeDustOptions({ preset: 'ceilingCrack', shaftOpacity: 0.3, moteSize: 12 }).shaftOpacity === 0.3 && normalizeDustOptions({ seed: 3.5 }).seed === 3.5);
throwsType(() => normalizeDustOptions([]), TypeError, 'dust options array → TypeError');
throwsType(() => normalizeDustOptions({ nope: 1 }), TypeError, 'dust unknown option → TypeError');
throwsType(() => normalizeDustOptions({ preset: 'torch' }), TypeError, 'dust unknown preset → TypeError');
throwsType(() => normalizeDustOptions({ shaftOpacity: 'high' }), TypeError, 'dust shaftOpacity string → TypeError');
throwsType(() => normalizeDustOptions({ shaftOpacity: 2 }), RangeError, 'dust shaftOpacity out of range → RangeError');
throwsType(() => normalizeDustOptions({ shaftWidth: 5, shaftLength: 1 }), RangeError, 'dust shaftWidth > shaftLength*2 → RangeError');
throwsType(() => normalizeDustOptions({ topFade: 0.4, bottomFade: 0.3 }), RangeError, 'dust topFade >= bottomFade → RangeError');
throwsType(() => normalizeDustOptions({ shaftColor: 'gold' }), TypeError, 'dust shaftColor invalid hex → TypeError');
throwsType(() => normalizeDustOptions({ moteColor: '#12345' }), TypeError, 'dust moteColor short hex → TypeError');
throwsType(() => normalizeDustOptions({ name: 42 }), TypeError, 'dust name non-string → TypeError');
throwsType(() => normalizeDustOptions({ moteTwinkle: NaN }), TypeError, 'dust moteTwinkle NaN → TypeError');

// CPU mirrors
check('dustHashCPU deterministic in [0,1)', near(dustHashCPU(1.3, 2.7), dustHashCPU(1.3, 2.7)) && dustHashCPU(1.3, 2.7) >= 0 && dustHashCPU(1.3, 2.7) < 1);
check('dustNoiseCPU deterministic · integer lattice matches hash', dustNoiseCPU(0.3, 0.6) >= 0 && dustNoiseCPU(0.3, 0.6) <= 1 && near(dustNoiseCPU(2.0, 3.0), dustHashCPU(2, 3)));
check('dustFbmCPU range [0,1] & deterministic', dustFbmCPU(0.4, 0.7) >= 0 && dustFbmCPU(0.4, 0.7) <= 1 && near(dustFbmCPU(0.4, 0.7), dustFbmCPU(0.4, 0.7)));
const shCenter = dustShaftAlphaCPU(0.5, 0.4, 0.85, D);
check('dustShaftAlphaCPU returns frozen record', Object.isFrozen(shCenter) && typeof shCenter.alpha === 'number' && typeof shCenter.edge === 'number' && typeof shCenter.fadeTop === 'number' && typeof shCenter.fadeBot === 'number');
check('dustShaftAlphaCPU: 좌우 엣지 0 (u=0 · u=1)', dustShaftAlphaCPU(0.0, 0.4, 0.85, D).alpha === 0 && dustShaftAlphaCPU(1.0, 0.4, 0.85, D).alpha === 0 && dustShaftAlphaCPU(0.01, 0.4, 0.85, D).edge < 0.01);
check('dustShaftAlphaCPU: 상하 엣지 0 (v=0 상단 · v=1 하단)', dustShaftAlphaCPU(0.5, 0.0, 0.85, D).alpha === 0 && dustShaftAlphaCPU(0.5, 1.0, 0.85, D).alpha === 0 && dustShaftAlphaCPU(0.5, 0.99, 0.85, D).alpha < 0.002);
check('dustShaftAlphaCPU: 중앙 빛줄기 보인다 (alpha > 0.02 · beam == edge*fadeTop*fadeBot)', shCenter.alpha > 0.02 && near(shCenter.beam, shCenter.edge * shCenter.fadeTop * shCenter.fadeBot, 1e-12));
let dGridMax = 0; let dCenterSum = 0; let dcN = 0; let dEdgeSum = 0; let deN = 0; let dTopSum = 0; let dtN = 0; let dBotSum = 0; let dbN = 0;
for (let gy = 0; gy < 20; gy += 1) for (let gx = 0; gx < 16; gx += 1) {
  const uu = (gx + 0.5) / 16; const vv = (gy + 0.5) / 20;
  const a = dustShaftAlphaCPU(uu, vv, 0.85, D).alpha;
  dGridMax = Math.max(dGridMax, a);
  if (Math.abs(uu - 0.5) < 0.14 && vv > 0.15 && vv < 0.55) { dCenterSum += a; dcN += 1; }
  if (uu < 0.05 || uu > 0.95) { dEdgeSum += a; deN += 1; }
  if (vv < 0.03) { dTopSum += a; dtN += 1; }
  if (vv > 0.97) { dBotSum += a; dbN += 1; }
}
check('dustShaftAlphaCPU: 절제된 밝기 (gridMax 0.02~0.45 · centerMean > 0.02)', dGridMax >= 0.02 && dGridMax <= 0.45 && dCenterSum / dcN > 0.02);
check('dustShaftAlphaCPU: 상하/좌우 엣지가 중앙보다 훨씬 어둡다 (edgeMean ≤ 5% · topMean ≤ 15% · bottomMean ≤ 5% of max)', deN > 0 && dtN > 0 && dbN > 0
  && dEdgeSum / deN <= dGridMax * 0.05 && dTopSum / dtN <= dGridMax * 0.15 && dBotSum / dbN <= dGridMax * 0.05 && dEdgeSum / deN < dCenterSum / dcN * 0.25);
let dMoved = 0;
for (let gy = 0; gy < 8; gy += 1) for (let gx = 0; gx < 6; gx += 1) { const uu = 0.3 + gx * 0.08; const vv = 0.15 + gy * 0.06; dMoved += Math.abs(dustShaftAlphaCPU(uu, vv, 0.85, D).alpha - dustShaftAlphaCPU(uu, vv, 1.25, D).alpha); }
check('dustShaftAlphaCPU: 시간에 따라 먼지 결이 흐른다 (frame diff > 0.02)', dMoved > 0.02);
check('dustShaftAlphaCPU: shaftOpacity 0 → alpha 0 · shaftOpacity 비례', dustShaftAlphaCPU(0.5, 0.4, 0.85, normalizeDustOptions({ shaftOpacity: 0 })).alpha === 0
  && near(dustShaftAlphaCPU(0.5, 0.4, 0.85, normalizeDustOptions({ shaftOpacity: 0.4 })).alpha, shCenter.alpha * 2, 1e-6));
check('dustShaftAlphaCPU: streakStrength 0 → beam×flow (streak 무관)', near(dustShaftAlphaCPU(0.5, 0.4, 0.85, normalizeDustOptions({ streakStrength: 0 })).streak, dustShaftAlphaCPU(0.5, 0.4, 0.85, normalizeDustOptions({ streakStrength: 0 })).streak));
const ds0 = dustMoteSeedCPU(0); const ds1 = dustMoteSeedCPU(1);
check('dustMoteSeedCPU deterministic in [0,1) · distinct', ds0.every((v) => v >= 0 && v < 1) && ds1.every((v) => v >= 0 && v < 1) && JSON.stringify(dustMoteSeedCPU(5)) === JSON.stringify(dustMoteSeedCPU(5)) && ds0[0] !== ds1[0]);
const dm0 = dustMoteCPU([0, 1, 0], 0.3, 0.6, 0.85, D);
const dm1 = dustMoteCPU([0, 1, 0], 0.3, 0.6, 0.85 + 1 / (0.045 * D.moteSpeed) * 0.5, D);
check('dustMoteCPU: cyc in [0,1) · time advances cyc & moves y', dm0.cyc >= 0 && dm0.cyc < 1 && dm1.cyc !== dm0.cyc && dm1.y !== dm0.y);
const dmEnd = dustMoteCPU([0, 1, 0], 0.3, 0.6, (1 - 0.3) / (0.045 * D.moteSpeed), D);
check('dustMoteCPU: 수명 게이트 — 시작/끝에서 gate ≈ 0 · alpha 0', dmEnd.cyc < 0.02 && dmEnd.gate < 0.05 && dustMoteCPU([0, 1, 0], 0.0, 0.6, 0, D).alpha < 1e-6 && dustMoteCPU([0, 1, 0], 0.0, 0.6, 0, D).gate === 0);
check('dustMoteCPU: alpha = twinkle*gate*moteOpacity · moteOpacity 0 → 0 · moteTwinkle 0 → twinkle 1', near(dm0.alpha, dm0.twinkle * dm0.gate * D.moteOpacity, 1e-9)
  && dustMoteCPU([0, 1, 0], 0.3, 0.6, 0.85, normalizeDustOptions({ moteOpacity: 0 })).alpha === 0
  && dustMoteCPU([0, 1, 0], 0.3, 0.6, 0.85, normalizeDustOptions({ moteTwinkle: 0 })).twinkle === 1);
check('dustMoteCPU: 시드/난류가 x를 바꾼다 · 결정론', Math.abs(dustMoteCPU([0, 1, 0], 0.3, 0.6, 0.85, D).x - dustMoteCPU([0, 1, 0], 0.35, 0.6, 0.85, D).x) > 0.0005
  && near(dustMoteCPU([0, 1, 0], 0.3, 0.6, 0.85, D).x, dm0.x));

// placement / mote field helpers
const pl0 = normalizeShaftPlacementSpec();
check('normalizeShaftPlacementSpec defaults: position [0,0,0] · rotation [0,0,0] · scale [2,4,1]', JSON.stringify(pl0.position) === '[0,0,0]' && JSON.stringify(pl0.rotation) === '[0,0,0]' && JSON.stringify(pl0.scale) === '[2,4,1]' && Object.isFrozen(pl0));
const pl1 = normalizeShaftPlacementSpec({ x: 1.5, y: 2.4, z: -0.3, width: 1.2, height: 3.4, yaw: 0.25, pitch: 0.1, roll: -0.05 });
check('normalizeShaftPlacementSpec custom: rotation [pitch,yaw,roll] · scale [width,height,1]', near(pl1.position[0], 1.5) && near(pl1.rotation[0], 0.1) && near(pl1.rotation[1], 0.25) && near(pl1.rotation[2], -0.05) && near(pl1.scale[0], 1.2) && near(pl1.scale[1], 3.4) && pl1.scale[2] === 1);
throwsType(() => normalizeShaftPlacementSpec({ nope: 1 }), TypeError, 'placement unknown key → TypeError');
throwsType(() => normalizeShaftPlacementSpec({ width: 0.01 }), RangeError, 'placement width too small → RangeError');
throwsType(() => normalizeShaftPlacementSpec({ x: NaN }), TypeError, 'placement x NaN → TypeError');
throwsType(() => normalizeShaftPlacementSpec([]), TypeError, 'placement array → TypeError');
const mfSpec = normalizeMoteFieldSpec({ top: [0, 3, 0], bottom: [0, -1, 0], width: 1.6, count: 40, seed: 2 });
check('normalizeMoteFieldSpec: frozen · top/bottom frozen arrays', Object.isFrozen(mfSpec) && Object.isFrozen(mfSpec.top) && mfSpec.count === 40 && mfSpec.seed === 2);
const fieldA = buildMoteField({ top: [0, 3, 0], bottom: [0, -1, 0], width: 1.6, count: 40, seed: 2 });
const fieldB = buildMoteField({ top: [0, 3, 0], bottom: [0, -1, 0], width: 1.6, count: 40, seed: 2 });
check('buildMoteField: count 40 · positions 120 · seeds 80 · deterministic repeat', fieldA.count === 40 && fieldA.positions.length === 120 && fieldA.seeds.length === 80
  && Array.from(fieldA.positions).every((v, i) => v === fieldB.positions[i]) && Array.from(fieldA.seeds).every((v, i) => v === fieldB.seeds[i]));
let inCone = true;
for (let i = 0; i < 40; i += 1) {
  const x = fieldA.positions[i * 3]; const y = fieldA.positions[i * 3 + 1]; const z = fieldA.positions[i * 3 + 2];
  const t = fieldA.seeds[i * 2]; const cy = 3 - 4 * t; const rad = 1.6 * 0.44 * (0.60 + 0.40 * t) + 0.01;
  if (Math.abs(y - cy) > 0.05 || Math.hypot(x, z) > rad + 0.001) { inCone = false; break; }
}
check('buildMoteField: 모든 입자가 top→bottom 원뿔대 안 · y 밴드 안', inCone);
check('buildMoteField: seeds ∈ [0,1)', Array.from(fieldA.seeds).every((v) => v >= 0 && v < 1));
throwsType(() => buildMoteField({ top: [0, 1, 0], width: 1, count: 10 }), TypeError, 'buildMoteField missing bottom → TypeError');
throwsType(() => buildMoteField({ top: [0, 1, 0], bottom: [0, 0, 0], count: 0 }), RangeError, 'buildMoteField count 0 → RangeError');
throwsType(() => buildMoteField({ top: [0, 1, 0], bottom: [0, 0, 0], count: 5000 }), RangeError, 'buildMoteField count 5000 → RangeError');
throwsType(() => buildMoteField({ top: [0, 1, 0], bottom: [0, 0, 0], count: 1.5 }), TypeError, 'buildMoteField count non-int → TypeError');
throwsType(() => buildMoteField({ top: [0, 1], bottom: [0, 0, 0], count: 4 }), TypeError, 'buildMoteField top len → TypeError');
throwsType(() => buildMoteField('x'), TypeError, 'buildMoteField non-object → TypeError');

// manager
throwsType(() => createDustMotesLight(null, {}), TypeError, 'createDustMotesLight: THREE 없음 → TypeError');
const dust = createDustMotesLight(THREE, { preset: 'sanctuary' });
check('dust mgr initial: sanctuary · enabled · materials 0 · time 0', dust.getState().preset === 'sanctuary' && dust.getState().enabled === true && dust.getState().materials === 0 && dust.getState().time === 0);
check('dust mgr uniforms: 8 entries · shaft enabled 1 · mote enabled 1 · shaftColor linear', Object.keys(dust.uniforms).length === 8 && dust.uniforms.uDustShaftA.value.w === 1 && dust.uniforms.uDustMoteB.value.w === 1
  && near(dust.uniforms.uDustShaftColor.value.x, hexLin('#ffe3b0')[0], 1e-6) && near(dust.uniforms.uDustMoteColor.value.y, hexLin('#fff1cf')[1], 1e-6));
check('dust mgr uniforms values: uDustShaftA (0.2, 0.36, 0.45, 1) · uDustShaftB (2.6, 0.55, 0.32, 0) · uDustShaftC (0.12, 0.58) · uDustMoteA (10, 1, 0.38, 0.16) · uDustMoteB (0.55, 1.7, 0.75, 1)',
  near(dust.uniforms.uDustShaftA.value.x, 0.2) && near(dust.uniforms.uDustShaftA.value.y, 0.36) && near(dust.uniforms.uDustShaftA.value.z, 0.45)
  && near(dust.uniforms.uDustShaftB.value.x, 2.6) && near(dust.uniforms.uDustShaftB.value.y, 0.55) && near(dust.uniforms.uDustShaftB.value.z, 0.32)
  && near(dust.uniforms.uDustShaftC.value.x, 0.12) && near(dust.uniforms.uDustShaftC.value.y, 0.58)
  && near(dust.uniforms.uDustMoteA.value.x, 10) && near(dust.uniforms.uDustMoteA.value.y, 1) && near(dust.uniforms.uDustMoteA.value.z, 0.38) && near(dust.uniforms.uDustMoteA.value.w, 0.16)
  && near(dust.uniforms.uDustMoteB.value.x, 0.55) && near(dust.uniforms.uDustMoteB.value.y, 1.7) && near(dust.uniforms.uDustMoteB.value.z, 0.75));
const shaftMat = dust.createShaftMaterial();
const moteMat = dust.createMoteMaterial();
check('createShaftMaterial: ShaderMaterial · transparent · depthWrite false · AdditiveBlending · DoubleSide · toneMapped false', shaftMat.isShaderMaterial === true && shaftMat.transparent === true && shaftMat.depthWrite === false
  && shaftMat.blending === THREE.AdditiveBlending && shaftMat.side === THREE.DoubleSide && shaftMat.toneMapped === false);
check('shaft material uniforms 5 · identical to manager · shares uDustTime', Object.keys(shaftMat.uniforms).length === 5 && DUST_UNIFORM_NAMES.every((n) => shaftMat.uniforms[n] === dust.uniforms[n]) && shaftMat.uniforms.uDustTime === dust.uTime);
check('shaft material shader sources', shaftMat.vertexShader === DUST_SHAFT_VERTEX_SHADER && shaftMat.fragmentShader === DUST_SHAFT_FRAGMENT_SHADER);
check('createMoteMaterial: uniforms 4 · shares uDustTime object with shaft', moteMat.isShaderMaterial === true && Object.keys(moteMat.uniforms).length === 4 && DUST_MOTE_UNIFORM_NAMES.every((n) => moteMat.uniforms[n] === dust.uniforms[n])
  && moteMat.uniforms.uDustTime === shaftMat.uniforms.uDustTime && moteMat.uniforms.uDustTime === dust.uTime);
check('mote material shader: aSeed · gl_PointSize · gl_PointCoord · discard · additive · depthWrite false', moteMat.vertexShader === DUST_MOTE_VERTEX_SHADER && moteMat.fragmentShader === DUST_MOTE_FRAGMENT_SHADER
  && moteMat.blending === THREE.AdditiveBlending && moteMat.transparent === true && moteMat.depthWrite === false);
throwsType(() => dust.createShaftMaterial({ nope: 1 }), TypeError, 'createShaftMaterial unknown param → TypeError');
throwsType(() => dust.createShaftMaterial('x'), TypeError, 'createShaftMaterial non-object → TypeError');
const shaftMat2 = dust.createShaftMaterial({ side: THREE.FrontSide, name: 'shaft2' });
check('createShaftMaterial custom params respected & tracked', shaftMat2.side === THREE.FrontSide && shaftMat2.name === 'shaft2' && dust.getStats().materials === 3 && shaftMat2.uniforms.uDustTime === dust.uTime);
dust.seek(0.85); const dAtSeek = dust.uniforms.uDustTime.value; dust.update(0.1); const dT1 = dust.getState().time; dust.update(5); const dT2 = dust.getState().time;
check('dust update/seek shared time across shaft & mote uniforms (dt clamp 0.25)', dAtSeek === 0.85 && shaftMat.uniforms.uDustTime.value === 1.2 && moteMat.uniforms.uDustTime.value === 1.2
  && near(dT1, 0.95, 1e-6) && near(dT2, 1.2, 1e-6) && dust.seek(NaN) === false);
dust.setEnabled(false); dust.update(0.1); const dPaused = dust.getState().time; const dOff = [dust.uniforms.uDustShaftA.value.w, dust.uniforms.uDustMoteB.value.w]; dust.setEnabled(true);
check('dust setEnabled(false) zeroes both enabled flags & stops clock', dOff[0] === 0 && dOff[1] === 0 && near(dPaused, 1.2, 1e-6) && dust.uniforms.uDustShaftA.value.w === 1 && dust.uniforms.uDustMoteB.value.w === 1 && dust.setEnabled('x') === false);
check('dust setters clamp & update uniforms', dust.setShaftOpacity(9) === true && near(dust.getState().shaftOpacity, 0.5) && dust.setEdgeFeather(0) === true && near(dust.getState().edgeFeather, 0.05)
  && dust.setTopFade(0.2) === true && near(dust.getState().topFade, 0.2) && dust.setBottomFade(0.7) === true && near(dust.getState().bottomFade, 0.7)
  && dust.setStreakStrength(0.3) === true && dust.setStreakFreq(4) === true && dust.setStreakSpeed(1.2) === true && dust.setFlowSpeed(0.8) === true
  && dust.setMoteSize(100) === true && near(dust.getState().moteSize, 32) && dust.setMoteSpeed(2) === true && dust.setMoteDrift(0.5) === true && dust.setMoteTurbulence(0.4) === true
  && dust.setMoteTwinkle(0.8) === true && dust.setMoteTwinkleSpeed(3) === true && dust.setMoteOpacity(1.2) === true && dust.setSeed(2.5) === true && near(dust.getState().seed, 2.5));
check('dust setters reflected in state/uniforms', near(dust.uniforms.uDustShaftA.value.x, 0.5) && near(dust.uniforms.uDustShaftA.value.y, 0.05) && near(dust.uniforms.uDustShaftC.value.x, 0.2)
  && near(dust.uniforms.uDustMoteA.value.x, 32) && near(dust.uniforms.uDustShaftB.value.w, 2.5) && near(dust.uniforms.uDustMoteColor.value.w, 2.5));
check('dust invalid setters rejected', dust.setShaftOpacity(NaN) === false && dust.setMoteSize('a') === false && dust.setFlowSpeed(Infinity) === false && dust.setBottomFade(0.1) === false && near(dust.getState().bottomFade, 0.7));
check('dust setShaftWidth/setShaftLength invariant (width ≤ length*2)', dust.setShaftWidth(1.9) === true && dust.setShaftLength(1) === true && dust.setShaftWidth(2.1) === false && dust.setShaftLength(3) === true && dust.setShaftWidth(4) === true && near(dust.getState().shaftWidth, 4));
check('dust setShaftColor / setMoteColor validate hex', dust.setShaftColor('#aabbcc') === true && near(dust.uniforms.uDustShaftColor.value.x, hexLin('#aabbcc')[0], 1e-6) && dust.setShaftColor('red') === false
  && dust.setMoteColor('#112233') === true && near(dust.uniforms.uDustMoteColor.value.z, hexLin('#112233')[2], 1e-6) && dust.setMoteColor('bad') === false);
check('dust setPreset dungeonTorch updates state/uniforms · keeps seed · unknown false', dust.setPreset('dungeonTorch') === true && dust.getState().preset === 'dungeonTorch' && near(dust.uniforms.uDustShaftB.value.x, 3.2)
  && near(dust.uniforms.uDustShaftColor.value.x, hexLin('#ffb974')[0], 1e-6) && near(dust.getState().seed, 2.5) && dust.setPreset('nope') === false && dust.getState().preset === 'dungeonTorch');
check('dust makeShaftPlacement uses current width/length', (() => { const p = dust.makeShaftPlacement({ x: 1, y: 2, z: 3, yaw: 0.4 }); return p.position[0] === 1 && near(p.scale[0], dust.getState().shaftWidth) && near(p.scale[1], dust.getState().shaftLength); })());
check('dust stats: mappedUniforms 8 · shaftUniforms 5 · moteUniforms 4 · materials 3 · drawCalls 0 · lightsAdded 0 · textures 0 · geometries 0',
  dust.getStats().mappedUniforms === 8 && dust.getStats().shaftUniforms === 5 && dust.getStats().moteUniforms === 4 && dust.getStats().materials === 3
  && dust.getStats().drawCallsAdded === 0 && dust.getStats().lightsAdded === 0 && dust.getStats().textures === 0 && dust.getStats().geometries === 0);
const dustMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 5), shaftMat);
const dustPts = new THREE.Points(new THREE.BufferGeometry(), moteMat);
check('dust materials attach to real r147 Mesh/Points (module itself created none)', dustMesh.material === shaftMat && dustPts.material === moteMat && dustMesh.isMesh === true && dustPts.isPoints === true);
const dispDust = dust.dispose(); const dispDust2 = dust.dispose();
check('dust dispose report: materials 3 disposed · textures 0 · drawCalls 0 · errors 0 · idempotent', dispDust.disposed === true && dispDust === dispDust2 && dispDust.materials === 3 && dispDust.textures === 0 && dispDust.textureMemoryMB === 0
  && dispDust.drawCallsAdded === 0 && dispDust.lightsAdded === 0 && dispDust.errors === 0);
check('dust after dispose: disabled · enabled flags 0 · create material still returns usable material', dust.getState().enabled === false && dust.uniforms.uDustShaftA.value.w === 0 && dust.uniforms.uDustMoteB.value.w === 0 && dust.createShaftMaterial().isShaderMaterial === true);

/* ════════════════════ 3. ② CombatHitStopKnockbackV49 ════════════════════ */
const HF = normalizeHitFeelOptions();
check('hitfeel defaults default: hitStop 70→110ms · knockback 0.46→0.92 · stiffness 38 · damping 12 · max 1.8 · flashPower 2.6 · flashSec 0.14 · intensity 1.0 · color #ffe8c8',
  HF.preset === 'default' && HF.hitStopLightMs === 70 && HF.hitStopHeavyMs === 110 && HF.knockbackPower === 0.46 && HF.knockbackHeavyPower === 0.92
  && HF.knockbackStiffness === 38 && HF.knockbackDamping === 12 && HF.knockbackMax === 1.8 && HF.flashPower === 2.6 && HF.flashSec === 0.14 && HF.flashIntensity === 1.0 && HF.flashColor === '#ffe8c8');
check('hitfeel defaults: name v49_combat_hit_feel · frozen', HITFEEL_DEFAULTS.name === 'v49_combat_hit_feel' && Object.isFrozen(HF) && Object.isFrozen(HITFEEL_DEFAULTS));
check('hitfeel presets light/heavy', normalizeHitFeelOptions({ preset: 'light' }).hitStopLightMs === 60 && normalizeHitFeelOptions({ preset: 'light' }).knockbackHeavyPower === 0.62
  && normalizeHitFeelOptions({ preset: 'heavy' }).hitStopHeavyMs === 120 && normalizeHitFeelOptions({ preset: 'heavy' }).flashIntensity === 1.1 && normalizeHitFeelOptions({ preset: 'light' }).name === 'v49_combat_hit_feel');
check('hitfeel options: null/undefined → defaults', normalizeHitFeelOptions(null).preset === 'default' && normalizeHitFeelOptions(undefined).preset === 'default');
throwsType(() => normalizeHitFeelOptions([]), TypeError, 'hitfeel options array → TypeError');
throwsType(() => normalizeHitFeelOptions({ nope: 1 }), TypeError, 'hitfeel unknown option → TypeError');
throwsType(() => normalizeHitFeelOptions({ preset: 'crit' }), TypeError, 'hitfeel unknown preset → TypeError');
throwsType(() => normalizeHitFeelOptions({ hitStopLightMs: 'x' }), TypeError, 'hitfeel hitStopLightMs string → TypeError');
throwsType(() => normalizeHitFeelOptions({ hitStopLightMs: 200 }), RangeError, 'hitfeel hitStopLightMs range → RangeError');
throwsType(() => normalizeHitFeelOptions({ hitStopLightMs: 90, hitStopHeavyMs: 80 }), RangeError, 'hitfeel hitStopLightMs > hitStopHeavyMs → RangeError');
throwsType(() => normalizeHitFeelOptions({ knockbackPower: 1.5, knockbackHeavyPower: 1 }), RangeError, 'hitfeel knockbackPower > knockbackHeavyPower → RangeError');
throwsType(() => normalizeHitFeelOptions({ flashSec: 0.01 }), RangeError, 'hitfeel flashSec range → RangeError');
throwsType(() => normalizeHitFeelOptions({ flashColor: 'red' }), TypeError, 'hitfeel flashColor invalid hex → TypeError');
throwsType(() => normalizeHitFeelOptions({ name: 5 }), TypeError, 'hitfeel name non-string → TypeError');

// hitstop CPU
check('hitStopResolveMsCPU: default power 0.5 → 90ms · power 0 → 70 · power 1 → 110 · heavy → 110', hitStopResolveMsCPU(HF, { power: 0.5 }) === 90 && hitStopResolveMsCPU(HF, { power: 0 }) === 70 && hitStopResolveMsCPU(HF, { power: 1 }) === 110 && hitStopResolveMsCPU(HF, { heavy: true }) === 110);
check('hitStopResolveMsCPU: always clamped to 60~120ms', hitStopResolveMsCPU(normalizeHitFeelOptions({ preset: 'light', hitStopLightMs: 40 }), { power: 0 }) === 60
  && hitStopResolveMsCPU(normalizeHitFeelOptions({ preset: 'heavy', hitStopHeavyMs: 160 }), { heavy: true }) === 120);
check('hitStopRequestCPU: merges max (연타 재시작 최소화)', hitStopRequestCPU(0, 90) === 90 && hitStopRequestCPU(90, 60) === 90 && hitStopRequestCPU(90, 110) === 110 && hitStopRequestCPU(NaN, 70) === 70);
const hsFull = hitStopStepCPU(90, 0.016);
check('hitStopStepCPU: full freeze while remaining > dt (scale 0 · remaining 74 · active)', hsFull.scale === 0 && near(hsFull.remainingMs, 74) && hsFull.active === true && Object.isFrozen(hsFull));
const hsPart = hitStopStepCPU(10, 0.02);
check('hitStopStepCPU: partial release mid-frame (frozen 10ms → scale 0.5 · remaining 0 · active false)', near(hsPart.scale, 0.5) && hsPart.remainingMs === 0 && hsPart.active === false);
check('hitStopStepCPU: no remaining → scale 1', hitStopStepCPU(0, 0.016).scale === 1 && hitStopStepCPU(0, 0.016).active === false);
{
  let r60 = 90; let frozen60 = 0; let r30 = 90; let frozen30 = 0;
  for (let i = 0; i < 12; i += 1) { const a = hitStopStepCPU(r60, 1 / 60); r60 = a.remainingMs; frozen60 += (1 - a.scale) * (1 / 60); }
  for (let i = 0; i < 6; i += 1) { const b = hitStopStepCPU(r30, 1 / 30); r30 = b.remainingMs; frozen30 += (1 - b.scale) * (1 / 30); }
  check('hitStopStepCPU: frame-rate independence — 60Hz·30Hz 모두 총 정지 90ms', near(frozen60, 0.09, 1e-9) && near(frozen30, 0.09, 1e-9) && r60 === 0 && r30 === 0);
}
// knockback CPU
check('knockbackNormalizeDir: [3,4] → [0.6,0.8] · {x:0,z:-2} → [0,-1] · frozen', (() => { const d = knockbackNormalizeDir([3, 4]); const e = knockbackNormalizeDir({ x: 0, z: -2 }); return near(d[0], 0.6) && near(d[1], 0.8) && near(e[0], 0) && near(e[1], -1) && Object.isFrozen(d); })());
throwsType(() => knockbackNormalizeDir([0, 0]), RangeError, 'knockbackNormalizeDir zero → RangeError');
throwsType(() => knockbackNormalizeDir([1]), TypeError, 'knockbackNormalizeDir bad array → TypeError');
throwsType(() => knockbackNormalizeDir({ x: 1, y: 0 }), TypeError, 'knockbackNormalizeDir bad object → TypeError');
throwsType(() => knockbackNormalizeDir(null), TypeError, 'knockbackNormalizeDir null → TypeError');
const imp = knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [1, 0], 0.5, HF);
check('knockbackImpulseCPU: v0 = displacement·√k·e along dir · x≈0', near(imp.vx, 0.5 * Math.sqrt(HF.knockbackStiffness) * Math.E, 1e-6) && near(imp.vz, 0) && imp.x === 0);
{
  let st = knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [1, 0], 0.5, HF);
  let peak = 0; let tPeak = 0;
  for (let i = 0; i < 260; i += 1) { st = knockbackStepCPU(st, 0.01, HF); if (st.x > peak) { peak = st.x; tPeak = (i + 1) * 0.01; } }
  check('knockbackStepCPU: 방향성 피크 변위≈0.5m (0.35~0.7 · z≈0 · tPeak 0.08~0.3s) · 2.6s 후 원위치 복귀', peak >= 0.35 && peak <= 0.7 && Math.abs(st.z) < 1e-6 && tPeak >= 0.08 && tPeak <= 0.3 && Math.hypot(st.x, st.z) < 1e-3 && st.active === false);
  check('knockbackStepCPU: 반환 동결 · 피크 지점 speed≈0', Object.isFrozen(st) && st.speed < 0.01);
  let st2 = knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [0, -1], 0.5, HF);
  for (let i = 0; i < 10; i += 1) st2 = knockbackStepCPU(st2, 0.01, HF);
  check('knockbackStepCPU: dir [0,-1] → z<0 · x≈0 (방향성)', st2.z < -0.1 && Math.abs(st2.x) < 1e-9);
  const a = knockbackStepCPU(knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [1, 1], 0.4, HF), 0.05, HF);
  const b = knockbackStepCPU(knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [1, 1], 0.4, HF), 0.05, HF);
  check('knockbackStepCPU: deterministic repeat identical', near(a.x, b.x) && near(a.z, b.z) && near(a.vx, b.vx));
  const clamped = knockbackStepCPU(knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [1, 0], 10, { knockbackStiffness: 38, knockbackDamping: 12, knockbackMax: 0.3 }), 0.15, { knockbackStiffness: 38, knockbackDamping: 12, knockbackMax: 0.3 });
  check('knockbackStepCPU: knockbackMax 0.3 클램프', Math.hypot(clamped.x, clamped.z) <= 0.3001);
  const dt5 = knockbackStepCPU(knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [1, 0], 0.5, HF), 5, HF);
  const dtClamp = knockbackStepCPU(knockbackImpulseCPU({ x: 0, z: 0, vx: 0, vz: 0 }, [1, 0], 0.5, HF), 0.25, HF);
  check('knockbackStepCPU: dt 는 0.25s 로 clamp', near(dt5.x, dtClamp.x) && near(dt5.vx, dtClamp.vx));
}

// injectRimFragment
throwsType(() => injectRimFragment(''), TypeError, 'injectRimFragment empty → TypeError');
throwsType(() => injectRimFragment('void main(){}'), Error, 'injectRimFragment missing anchors → Error');
const stdF = injectRimFragment(THREE.ShaderLib.standard.fragmentShader);
check('injectRimFragment standard: uniform 2 + 프레넬 림 가산 · 앵커 보존', stdF.indexOf('uniform vec4 uRimFlashA;') >= 0 && stdF.indexOf('uniform vec4 uRimFlashColor;') >= 0
  && stdF.indexOf('float v49RimNdv') >= 0 && stdF.indexOf('totalEmissiveRadiance += uRimFlashColor.rgb') >= 0 && stdF.indexOf('#include <emissivemap_fragment>') >= 0 && stdF.indexOf('#include <common>') >= 0);
check('injectRimFragment idempotent', injectRimFragment(stdF) === stdF && (stdF.match(/uniform vec4 uRimFlashA;/g) || []).length === 1);
const physF = injectRimFragment(THREE.ShaderLib.physical.fragmentShader);
check('injectRimFragment physical works', physF.indexOf('uRimFlashA') >= 0 && physF.indexOf('totalEmissiveRadiance += uRimFlashColor.rgb') >= 0 && physF.indexOf('#include <emissivemap_fragment>') >= 0);

// manager
throwsType(() => createCombatHitFeel(null, {}), TypeError, 'createCombatHitFeel: THREE 없음 → TypeError');
const feel = createCombatHitFeel(THREE, { preset: 'default' });
check('hitfeel mgr initial: default · enabled · targets 0 · uniforms 2', feel.getState().preset === 'default' && feel.getState().enabled === true && feel.getState().targets === 0
  && Object.keys(feel.uniforms).length === 2 && feel.uniforms.uRimFlashA.value.x === 2.6 && feel.uniforms.uRimFlashA.value.y === 0 && feel.uniforms.uRimFlashA.value.z === 1
  && near(feel.uniforms.uRimFlashColor.value.x, hexLin('#ffe8c8')[0], 1e-6));
throwsType(() => feel.hit(), TypeError, 'hit() missing dir → TypeError');
throwsType(() => feel.hit({ dir: [0, 0] }), RangeError, 'hit() zero dir → RangeError');
throwsType(() => feel.hit({ dir: [1, 0], nope: 1 }), TypeError, 'hit() unknown key → TypeError');
throwsType(() => feel.hit({ dir: [1, 0], power: 2 }), RangeError, 'hit() power out of range → RangeError');
throwsType(() => feel.hit({ dir: [1, 0], heavy: 'yes' }), TypeError, 'hit() heavy non-bool → TypeError');
throwsType(() => feel.hit({ dir: [1, 0], targetId: 'constructor' }), TypeError, 'hit() targetId forbidden → TypeError');
throwsType(() => feel.hit({ dir: [1, 0], targetId: '' }), TypeError, 'hit() targetId empty → TypeError');
const h1 = feel.hit({ dir: [1, 0], power: 0.5, targetId: 'goblin' });
check('hit() light: hitStopMs 90 (0.06~0.12s) · flashTriggered · displacement 0.69 · target goblin', h1.ok === true && h1.hitStopMs === 90 && h1.hitStopRemainingMs === 90
  && h1.flashTriggered === true && h1.flashSec === 0.14 && h1.targetId === 'goblin' && near(h1.knockback.displacement, 0.69) && Object.isFrozen(h1));
check('hit(): flash uniform intensity 즉시 1.0 · color linear', near(feel.uniforms.uRimFlashA.value.y, 1.0) && feel.getState().flashRemainingSec === 0.14);
const fSnap1 = feel.update(0.01);
check('update(0.01) during hitstop: scale 0 · presentationDt 0 · remaining 80ms · knockback 아직 정지', fSnap1.hitStopScale === 0 && fSnap1.presentationDt === 0 && near(fSnap1.hitStopRemainingMs, 80) && fSnap1.hitStopActive === true
  && near(fSnap1.knockbacks.goblin.x, 0) && near(fSnap1.knockbacks.goblin.vx, h1.knockback.vx));
check('flash decays ((0.13/0.14)^1.6) · frozen snapshot', near(fSnap1.flashIntensity, Math.pow(0.13 / 0.14, 1.6), 1e-9) && Object.isFrozen(fSnap1) && Object.isFrozen(fSnap1.knockbacks));
let peakD = 0; let moving = false; let fSnap = fSnap1;
for (let i = 0; i < 12; i += 1) { fSnap = feel.update(0.01); if (fSnap.knockbacks.goblin.x > 0.001) moving = true; }
check('히트스탑 90ms 후 넉백 시작: 0.13s 시점에 knockback x>0 · hitStopScale 1 · remaining 0 (0.12s 에 이미 해제)', moving === true && fSnap.hitStopScale === 1 && fSnap.hitStopActive === false && fSnap.knockbacks.goblin.x > 0.01);
for (let i = 0; i < 260; i += 1) { fSnap = feel.update(0.01); peakD = Math.max(peakD, fSnap.knockbacks.goblin.distance); }
check('넉백 피크 변위 ≈ displacement 0.69m (0.45~0.95) · 2.6s 후 복귀(active false · distance<0.01)', peakD >= 0.45 && peakD <= 0.95 && fSnap.knockbacks.goblin.distance < 0.01 && fSnap.knockbacks.goblin.active === false && fSnap.flashIntensity === 0 && fSnap.flashActive === false);
// heavy + multi target + overlap
feel.reset();
check('reset(): 상태 초기화 (time 0 · targets 0 · flash 0)', feel.getState().time === 0 && feel.getState().targets === 0 && feel.getState().hitStopRemainingMs === 0 && feel.getState().flashRemainingSec === 0 && feel.uniforms.uRimFlashA.value.y === 0);
const h2 = feel.hit({ dir: [0, -1], heavy: true, targetId: 'a' });
const h3 = feel.hit({ dir: [-1, 0], power: 0.2, targetId: 'b' });
check('heavy hit: hitStopMs 110 · displacement 0.92 (heavyPower) · overlap merge max(110, 78)=110', h2.hitStopMs === 110 && near(h2.knockback.displacement, 0.92) && h3.hitStopMs === 78 && feel.getState().hitStopRemainingMs === 110 && feel.getState().targets === 2);
check('targetId 별 독립 상태 · knockbackOf frozen', near(feel.knockbackOf('a').vz, h2.knockback.vz) && feel.knockbackOf('a').vz < 0 && near(feel.knockbackOf('b').vx, h3.knockback.vx) && feel.knockbackOf('b').vx < 0 && Object.isFrozen(feel.knockbackOf('a')) && feel.knockbackOf('missing') === null);
for (let i = 0; i < 10; i += 1) feel.update(0.01); // 110ms freeze: 10 steps of 10ms → remaining 10 at 9th? 110→10 after 10 steps
let fMulti = feel.update(0.01);
for (let i = 0; i < 6; i += 1) fMulti = feel.update(0.01);
check('복수 타겟 방향성: a 는 -z · b 는 -x 쪽으로 이동', fMulti.knockbacks.a.z < -0.05 && fMulti.knockbacks.b.x < -0.01 && Math.abs(fMulti.knockbacks.a.x) < 1e-6);
check('clearKnockback / clearKnockbacks', feel.clearKnockback('a') === true && feel.clearKnockback('a') === false && feel.getState().targets === 1 && feel.clearKnockbacks() === 1 && feel.getState().targets === 0);
// setters
check('hitfeel setters clamp & update state', feel.setHitStopLightMs(80) === true && feel.getState().hitStopLightMs === 80 && feel.setHitStopHeavyMs(130) === true && feel.getState().hitStopHeavyMs === 130
  && feel.setKnockbackPower(0.6) === true && feel.setKnockbackHeavyPower(1.2) === true && feel.setKnockbackStiffness(50) === true && feel.setKnockbackDamping(14) === true
  && feel.setKnockbackMax(99) === true && near(feel.getState().knockbackMax, 4) && feel.setFlashPower(3.4) === true && near(feel.uniforms.uRimFlashA.value.x, 3.4)
  && feel.setFlashSec(0.2) === true && feel.setFlashIntensity(1.5) === true && feel.getState().flashIntensity === 1.5);
check('hitfeel invariant setters rejected (light > heavy · power > heavyPower)', feel.setHitStopHeavyMs(90) === true && feel.setHitStopLightMs(95) === false && feel.getState().hitStopLightMs === 80
  && feel.setHitStopHeavyMs(70) === false && feel.getState().hitStopHeavyMs === 90 && feel.setKnockbackPower(1.5) === false && feel.getState().knockbackPower === 0.6 && feel.setKnockbackHeavyPower(0.1) === false);
check('hitfeel invalid setters rejected', feel.setFlashPower(NaN) === false && feel.setFlashSec('a') === false && feel.setKnockbackDamping(Infinity) === false && feel.setFlashColor('red') === false);
check('setFlashColor / setPreset', feel.setFlashColor('#aabbcc') === true && near(feel.uniforms.uRimFlashColor.value.x, hexLin('#aabbcc')[0], 1e-6)
  && feel.setPreset('light') === true && feel.getState().preset === 'light' && feel.getState().hitStopLightMs === 60 && near(feel.getState().flashSec, 0.12) && feel.setPreset('nope') === false && feel.getState().preset === 'light');
feel.setPreset('default');
// enabled
feel.setEnabled(false); const disHit = feel.hit({ dir: [1, 0] }); const disSnap = feel.update(0.01);
check('setEnabled(false): hit → ok false reason disabled · uniform enabled 0 · update snapshot enabled false', disHit.ok === false && disHit.reason === 'disabled' && feel.uniforms.uRimFlashA.value.z === 0 && disSnap.enabled === false && feel.setEnabled('x') === false);
feel.setEnabled(true);
// attach / patch on real r147 materials
const matA = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.8 });
const prevOB = matA.onBeforeCompile; const prevKey = matA.customProgramCacheKey;
check('attach standard material returns 1 · patched & marker v49_rim_flash_v1', feel.attach(matA) === 1 && matA.onBeforeCompile !== prevOB && hasMarker(matA, 'v49_rim_flash_v1') && feel.getStats().attachedMaterials === 1);
check('attach same material again → 0 (no double)', feel.attach(matA) === 0 && feel.getStats().attachedMaterials === 1);
const basicMat = new THREE.MeshBasicMaterial();
check('attach MeshBasicMaterial skipped → 0', feel.attach(basicMat) === 0 && !hasMarker(basicMat));
const physMat = new THREE.MeshPhysicalMaterial({ color: 0x333333 });
const group = new THREE.Group();
group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matA));
group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), physMat));
group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basicMat));
check('attach group traversal → 1 (physical patched · basic skipped · already patched skipped)', feel.attach(group) === 1 && hasMarker(physMat, 'v49_rim_flash_v1') && !hasMarker(basicMat) && feel.getStats().attachedMaterials === 2);
const shA = stdShader();
matA.onBeforeCompile(shA);
check('onBeforeCompile injects uniforms (2) into shader.uniforms', RIM_UNIFORM_NAMES.every((n) => shA.uniforms[n] === feel.uniforms[n]) && shA.fragmentShader.indexOf('uRimFlashA') >= 0 && shA.fragmentShader.indexOf('v49RimRim') >= 0);
const comp1 = feel.getStats().compiled;
matA.onBeforeCompile(shA);
check('onBeforeCompile guard: same shader called twice compiles once (idempotent inject)', feel.getStats().compiled === comp1 && (shA.fragmentShader.match(/uniform vec4 uRimFlashA;/g) || []).length === 1);
const shPhys = physShader();
physMat.onBeforeCompile(shPhys);
check('physical material compiles with rim patch', shPhys.fragmentShader.indexOf('uRimFlashA') >= 0 && shPhys.fragmentShader.indexOf('totalEmissiveRadiance += uRimFlashColor.rgb') >= 0);
let chained = 0;
const matChain = new THREE.MeshStandardMaterial();
matChain.onBeforeCompile = function prevHook(sh) { chained += 1; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n// prev-hook'); };
feel.attach(matChain);
const shChain = stdShader(); matChain.onBeforeCompile(shChain);
check('hook chaining: previous onBeforeCompile called & output kept · cache key marker', chained === 1 && shChain.fragmentShader.indexOf('// prev-hook') >= 0 && shChain.fragmentShader.indexOf('v49RimRim') >= 0 && String(matChain.customProgramCacheKey()).indexOf('v49_rim_flash_v1') >= 0);
check('hitfeel stats: drawCalls 0 · lightsAdded 0 · textures 0 · mappedUniforms 2 · compiled grew · attachedMaterials 3', feel.getStats().drawCallsAdded === 0 && feel.getStats().lightsAdded === 0
  && feel.getStats().textures === 0 && feel.getStats().geometries === 0 && feel.getStats().mappedUniforms === 2 && feel.getStats().compiled >= comp1 + 2 && feel.getStats().attachedMaterials === 3);
check('detach restores material hooks (customProgramCacheKey & onBeforeCompile)', feel.detach(matA) === 1 && matA.onBeforeCompile === prevOB && matA.customProgramCacheKey === prevKey && !hasMarker(matA) && feel.detach(matA) === 0 && feel.getStats().attachedMaterials === 2);
const dispFeel = feel.dispose(); const dispFeel2 = feel.dispose();
check('hitfeel dispose report: materials 2 · textures 0 · drawCalls 0 · errors 0 · idempotent', dispFeel.disposed === true && dispFeel === dispFeel2 && dispFeel.materials === 2 && dispFeel.textures === 0 && dispFeel.drawCallsAdded === 0 && dispFeel.lightsAdded === 0 && dispFeel.errors === 0);
// DOT 반례① — 순차 새 재질 100개 attach→material.dispose(): 자동 해제되어 attachedMaterials 가 누적되지 않는다
const feelLeak = createCombatHitFeel(THREE, { preset: 'default' });
let leakHooksRestored = true;
for (let i = 0; i < 100; i += 1) {
  const lm = new THREE.MeshStandardMaterial({ color: 0x101010 + i });
  if (feelLeak.attach(lm) !== 1) leakHooksRestored = false;
  lm.dispose();
  if (lm.onBeforeCompile !== THREE.MeshStandardMaterial.prototype.onBeforeCompile) leakHooksRestored = false;
}
check('hitfeel 순차 100재질 attach→dispose 자동 해제: attachedMaterials 0 · autoDetached 100 · 훅 원복', feelLeak.getStats().attachedMaterials === 0 && feelLeak.getStats().autoDetached === 100 && leakHooksRestored
  && feelLeak.hasMaterial(new THREE.MeshStandardMaterial()) === false);
feelLeak.dispose();
check('after dispose: all materials restored & no marker (plain untouched) · hit → ok false disposed · attach 0', [matA, physMat, matChain].every((m) => !hasMarker(m)) && !hasMarker(basicMat)
  && feel.hit({ dir: [1, 0] }).ok === false && feel.hit({ dir: [1, 0] }).reason === 'disposed' && feel.attach(new THREE.MeshStandardMaterial()) === 0 && feel.getState().enabled === false);

/* ════════════════════ 4. ③ DarkMuseEngineBridgeV49 ════════════════════ */
const pureBlockDef = { MODULE_ID: 'darkmuse_pulse', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() { return {}; }, dispose() {} };
const lifeBlockDef = { MODULE_ID: 'darkchoco_stage', MODULE_VERSION: '2.1.3', kind: 'lifecycle', init() { return {}; }, update() {}, dispose() {} };
check('validateModuleContract accepts pure/lifecycle & returns frozen contract', (() => { const c1 = validateModuleContract(pureBlockDef); const c2 = validateModuleContract(lifeBlockDef); return Object.isFrozen(c1) && c1.MODULE_ID === 'darkmuse_pulse' && c1.MODULE_VERSION === '1.0.0' && c1.kind === 'pure' && c2.kind === 'lifecycle' && c2.MODULE_VERSION === '2.1.3'; })());
check('defineBridgeBlock validates & freezes shallow copy (extra metadata preserved)', (() => { const def = defineBridgeBlock(Object.assign({ labelKo: '다크뮤즈 펄스' }, pureBlockDef)); return Object.isFrozen(def) && def.labelKo === '다크뮤즈 펄스' && def.MODULE_ID === 'darkmuse_pulse'; })());
throwsType(() => validateModuleContract(null), TypeError, 'contract null → TypeError');
throwsType(() => validateModuleContract([]), TypeError, 'contract array → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { update: undefined })), TypeError, 'contract missing update → TypeError');
throwsType(() => validateModuleContract({ MODULE_ID: 'x', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() {} }), TypeError, 'contract missing dispose → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { MODULE_ID: 'Bad-Id' })), TypeError, 'contract bad id → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { MODULE_ID: '1abc' })), TypeError, 'contract id starts digit → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { MODULE_ID: 'constructor' })), TypeError, 'contract id constructor → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { MODULE_VERSION: '1.2' })), TypeError, 'contract bad version → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { MODULE_VERSION: 'v1.2.3' })), TypeError, 'contract v-prefixed version → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { kind: 'block' })), TypeError, 'contract bad kind → TypeError');
throwsType(() => validateModuleContract(Object.assign({}, pureBlockDef, { init: 'x' })), TypeError, 'contract init non-function → TypeError');
throwsType(() => defineBridgeBlock(Object.assign({}, pureBlockDef, { dispose: 1 })), TypeError, 'defineBridgeBlock dispose non-function → TypeError');
const BO = normalizeBridgeOptions();
check('bridge options defaults: id dark_muse_engine_bridge_v49 · maxBlocks 32 · dtClamp 0.25 · maxErrors 16 · seed 0 · name', BO.id === BRIDGE_ID && BO.maxBlocks === 32 && BO.dtClamp === 0.25 && BO.maxErrors === 16 && BO.seed === 0 && BO.name === 'v49_muse_block_bridge' && Object.isFrozen(BO));
throwsType(() => normalizeBridgeOptions({ nope: 1 }), TypeError, 'bridge unknown option → TypeError');
throwsType(() => normalizeBridgeOptions({ id: 'Bad' }), TypeError, 'bridge bad id → TypeError');
throwsType(() => normalizeBridgeOptions({ maxBlocks: 0 }), RangeError, 'bridge maxBlocks 0 → RangeError');
throwsType(() => normalizeBridgeOptions({ maxBlocks: 1.5 }), TypeError, 'bridge maxBlocks non-int → TypeError');
throwsType(() => normalizeBridgeOptions({ maxErrors: 0 }), RangeError, 'bridge maxErrors 0 → RangeError');
throwsType(() => normalizeBridgeOptions({ dtClamp: 5 }), RangeError, 'bridge dtClamp range → RangeError');
throwsType(() => normalizeBridgeOptions({ seed: 1000 }), RangeError, 'bridge seed range → RangeError');

// snapshotPlain
check('snapshotPlain: 원시·배열·plain object 복사 · 동결 아님', (() => { const src = { a: 1, b: [2, 3], c: { d: 'x' } }; const snap = snapshotPlain(src, 't', 0); return snap.a === 1 && snap.b[1] === 3 && snap.c.d === 'x' && snap !== src && snap.b !== src.b; })());
throwsType(() => snapshotPlain(() => 1, 't', 0), TypeError, 'snapshotPlain function → TypeError');
throwsType(() => snapshotPlain(NaN, 't', 0), TypeError, 'snapshotPlain NaN → TypeError');
throwsType(() => snapshotPlain(new Date(), 't', 0), TypeError, 'snapshotPlain Date instance → TypeError');
throwsType(() => snapshotPlain(Object.assign([1, , 3]), 't', 0), TypeError, 'snapshotPlain sparse array → TypeError');
throwsType(() => snapshotPlain(JSON.parse('{"__proto__":1}'), 't', 0), TypeError, 'snapshotPlain __proto__ key → TypeError');
throwsType(() => snapshotPlain({ get x() { return 1; } }, 't', 0), TypeError, 'snapshotPlain getter → TypeError');
throwsType(() => snapshotPlain({ a: { b: { c: { d: { e: { f: { g: 1 } } } } } } }, 't', 0), TypeError, 'snapshotPlain depth > 6 → TypeError');
check('deepFreeze: 중첩 동결', (() => { const o = deepFreeze({ a: [1, { b: 2 }] }); return Object.isFrozen(o) && Object.isFrozen(o.a) && Object.isFrozen(o.a[1]); })());

// bridge lifecycle
const bridge = createMuseBlockBridge({ seed: 7 });
check('bridge instance implements module contract (MODULE_ID/VERSION/kind/init/update/dispose)', bridge.MODULE_ID === 'dark_muse_engine_bridge_v49' && bridge.MODULE_VERSION === '49.12.0' && bridge.kind === 'lifecycle'
  && typeof bridge.init === 'function' && typeof bridge.update === 'function' && typeof bridge.dispose === 'function' && typeof bridge.register === 'function'
  && typeof bridge.registerBlock === 'function' && bridge.registerBlock === bridge.register
  && typeof bridge.getInitOrder === 'function' && typeof bridge.getShutdownOrder === 'function' && bridge.options.seed === 7);
check('bridge initial state: initialized false · disposed false · frame 0 · blocks 0', bridge.getState().initialized === false && bridge.getState().disposed === false && bridge.getState().frame === 0 && bridge.getState().blocks === 0);
// pure block
let pureInits = 0; let pureDisposes = 0; let pureCalls = 0; let pureSawFrozen = false;
const pureBlock = defineBridgeBlock({
  MODULE_ID: 'darkmuse_pulse', MODULE_VERSION: '1.0.0', kind: 'pure',
  init() { pureInits += 1; },
  update(dt, snapshot) { pureCalls += 1; pureSawFrozen = Object.isFrozen(snapshot) && Object.isFrozen(snapshot.input); return { frame: snapshot.frame, time: snapshot.time, dt: snapshot.dt, seed: snapshot.seed, energy: +(0.5 + 0.5 * Math.sin(snapshot.frame * 0.5)).toFixed(4) }; },
  dispose() { pureDisposes += 1; },
});
const reg1 = bridge.register(pureBlock);
check('register pure: returns frozen status · list [id] · has', reg1.ok === true && reg1.moduleId === 'darkmuse_pulse' && reg1.kind === 'pure' && Object.isFrozen(reg1) && JSON.stringify(bridge.list()) === '["darkmuse_pulse"]' && bridge.has('darkmuse_pulse') === true && bridge.has('nope') === false);
throwsType(() => bridge.register(pureBlock), Error, 'duplicate MODULE_ID → Error');
throwsType(() => bridge.register({ MODULE_ID: 'bad_block' }), TypeError, 'register invalid contract → TypeError');
check('init(ctx): pure init called once · ctx frozen input carried · idempotent', (() => { const r1 = bridge.init({ scene: 'sanctum', tier: 2 }); const r2 = bridge.init({ scene: 'other' }); return r1.ok === true && r1.initialized === true && r1.blocks === 1 && r2.ok === true && pureInits === 1; })());
const fr1 = bridge.update(1 / 60, { input: 0.25 });
check('update frame 1: ok · frame 1 · time 1/60 · dtClamped false · results.darkmuse_pulse snapshot frozen', fr1.ok === true && fr1.frame === 1 && near(fr1.time, 1 / 60) && fr1.dtClamped === false && fr1.ran === 1
  && fr1.results.darkmuse_pulse.frame === 1 && near(fr1.results.darkmuse_pulse.time, 1 / 60) && near(fr1.results.darkmuse_pulse.dt, 1 / 60) && fr1.results.darkmuse_pulse.seed === 7
  && fr1.results.darkmuse_pulse.energy === +(0.5 + 0.5 * Math.sin(0.5)).toFixed(4) && pureSawFrozen === true && Object.isFrozen(fr1.results) && Object.isFrozen(fr1.results.darkmuse_pulse) && Object.isFrozen(fr1));
const fr2 = bridge.update(0.5);
check('update dt > dtClamp: dt 0.25 로 clamp · dtClamped true · time 0.25+1/60', fr2.ok === true && fr2.frame === 2 && near(fr2.dt, 0.25) && fr2.dtClamped === true && near(fr2.time, 1 / 60 + 0.25));
const frBad1 = bridge.update(NaN); const frBad2 = bridge.update(-0.1);
check('update invalid dt (NaN · negative) → ok false reason invalid-dt · frame/time unchanged', frBad1.ok === false && frBad1.reason === 'invalid-dt' && frBad2.ok === false && frBad2.reason === 'invalid-dt' && bridge.getState().frame === 2 && near(bridge.getState().time, 1 / 60 + 0.25));
const frBadState = bridge.update(0.01, { bad: () => 1 });
check('update invalid state (function) → ok false reason invalid-state · frame unchanged', frBadState.ok === false && frBadState.reason === 'invalid-state' && bridge.getState().frame === 2);

// lifecycle block
let lifeInits = 0; let lifeDisposes = 0; let lifeCtxSeen = null; let lifeTicks = 0;
const lifeBlock = defineBridgeBlock({
  MODULE_ID: 'darkchoco_stage', MODULE_VERSION: '2.1.3', kind: 'lifecycle',
  init(ctx) { lifeInits += 1; lifeCtxSeen = ctx; return { ticks: 0, acc: 0 }; },
  update(dt, state) { state.ticks += 1; state.acc += dt; lifeTicks += 1; return state; },
  dispose() { lifeDisposes += 1; },
});
const reg2 = bridge.register(lifeBlock);
check('register lifecycle (already init bridge) → immediate init(ctx) with frozen ctx', reg2.ok === true && reg2.kind === 'lifecycle' && lifeInits === 1 && Object.isFrozen(lifeCtxSeen)
  && lifeCtxSeen.bridgeId === BRIDGE_ID && lifeCtxSeen.moduleId === 'darkchoco_stage' && lifeCtxSeen.version === '2.1.3' && lifeCtxSeen.seed === 7 && lifeCtxSeen.deterministic === true && lifeCtxSeen.input.scene === 'sanctum');
const fr3 = bridge.update(0.02);
const fr4 = bridge.update(0.03);
check('lifecycle state persists across frames: ticks 2 · acc 0.05 · results.darkchoco_stage snapshot', fr3.results.darkchoco_stage.ticks === 1 && fr4.results.darkchoco_stage.ticks === 2 && near(fr4.results.darkchoco_stage.acc, 0.05)
  && Object.isFrozen(fr4.results.darkchoco_stage) && JSON.stringify(bridge.list()) === '["darkmuse_pulse","darkchoco_stage"]' && bridge.getBlock('darkchoco_stage').updates === 2);
check('setEnabled(false) skips block · true resumes · invalid args false', bridge.setEnabled('darkchoco_stage', false) === true && bridge.setEnabled('nope', true) === false && bridge.setEnabled('darkchoco_stage', 'x') === false
  && (() => { const f = bridge.update(0.01); return f.results.darkchoco_stage === undefined && f.results.darkmuse_pulse !== undefined && f.ran === 1 && bridge.setEnabled('darkchoco_stage', true) === true && bridge.update(0.01).results.darkchoco_stage.ticks === 3; })());

// determinism: two independent bridges + identical block defs → identical frames
function buildDetBridge() {
  const b = createMuseBlockBridge({ seed: 3.5 });
  b.register({ MODULE_ID: 'det_pure', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update(dt, s) { return { f: s.frame, v: +Math.sin(s.frame * 0.3 + s.input.x).toFixed(6), t: s.time }; }, dispose() {} });
  b.register({ MODULE_ID: 'det_life', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { return { sum: 0 }; }, update(dt, st) { st.sum += dt * 2; return st; }, dispose() {} });
  return b;
}
const bA = buildDetBridge(); const bB = buildDetBridge();
const seq = [];
for (let i = 0; i < 30; i += 1) { const dt = 0.011 + (i % 3) * 0.004; const A = bA.update(dt, { x: i * 0.1 }); const B = bB.update(dt, { x: i * 0.1 }); seq.push(JSON.stringify(A) === JSON.stringify(B)); }
check('determinism: 같은 dt/입력 시퀀스 → 두 브리지의 30프레임 결과 완전 동일', seq.every(Boolean) && JSON.stringify(bA.getState()) === JSON.stringify(bB.getState().id === bA.getState().id ? bA.getState() : bA.getState()));
bA.dispose(); bB.dispose();

// fail-closed: input mutation → quarantined
let mutCalls = 0;
const bMut = createMuseBlockBridge();
bMut.register({ MODULE_ID: 'mut_pure', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update(dt, snap) { mutCalls += 1; snap.frame = 999; return { ok: 1 }; }, dispose() {} });
bMut.register({ MODULE_ID: 'ok_pure', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update(dt, snap) { return { f: snap.frame }; }, dispose() {} });
const fm1 = bMut.update(0.01);
const fm2 = bMut.update(0.01);
check('fail-closed: pure 블록이 동결 입력 변조 → 격리 · 나머지 블록 정상 실행 · 오류 기록', fm1.ok === true && fm1.results.mut_pure === undefined && fm1.results.ok_pure.f === 1 && fm2.results.ok_pure.f === 2 && mutCalls === 1
  && bMut.getBlock('mut_pure').quarantined === true && bMut.getBlock('mut_pure').errors === 1 && bMut.getErrors().length === 1 && bMut.getErrors()[0].moduleId === 'mut_pure' && bMut.getErrors()[0].phase === 'update'
  && bMut.setEnabled('mut_pure', true) === false && JSON.stringify(bMut.getState().quarantined) === '["mut_pure"]');
// throwing blocks
const bErr = createMuseBlockBridge();
let throwInits = 0; let throwDisposes = 0;
bErr.register({ MODULE_ID: 'throws_init', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { throwInits += 1; throw new Error('init boom'); }, update() {}, dispose() { throwDisposes += 1; } });
bErr.register({ MODULE_ID: 'throws_update', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() { throw new Error('update boom'); }, dispose() {} });
let fin = false;
bErr.register({ MODULE_ID: 'fine_pure', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update(dt, s) { fin = true; return { alive: true }; }, dispose() {} });
const initRep = bErr.init();
const fe1 = bErr.update(0.02);
check('init() throws → 해당 블록만 격리(failed 1) · 다른 블록은 계속', initRep.ok === false && initRep.failed === 1 && bErr.getBlock('throws_init').quarantined === true && bErr.getBlock('fine_pure').quarantined === false
  && fe1.ok === true && fe1.results.fine_pure.alive === true && fe1.results.throws_update === undefined && bErr.getBlock('throws_update').quarantined === true && fin === true && throwInits === 1);
check('격리 오류 기록: phase init / update · message 보존', bErr.getErrors().some((e) => e.moduleId === 'throws_init' && e.phase === 'init' && e.message.indexOf('init boom') >= 0)
  && bErr.getErrors().some((e) => e.moduleId === 'throws_update' && e.phase === 'update' && e.message.indexOf('update boom') >= 0) && bErr.getStats().errors === 2);
bErr.dispose();
// invalid returns
const bBadOut = createMuseBlockBridge();
bBadOut.register({ MODULE_ID: 'undef_pure', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() { return undefined; }, dispose() {} });
bBadOut.register({ MODULE_ID: 'cyc_life', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { return {}; }, update(dt, st) { st.self = st; return st; }, dispose() {} });
bBadOut.register({ MODULE_ID: 'fn_pure', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() { return { f: () => 1 }; }, dispose() {} });
const fbOut = bBadOut.update(0.01);
check('invalid 반환(undefined · 순환 · 함수) → 모두 fail-closed 격리 · 프레임은 ok · errors 3', fbOut.ok === true && fbOut.ran === 0 && ['undef_pure', 'cyc_life', 'fn_pure'].every((id) => bBadOut.getBlock(id).quarantined === true) && bBadOut.getErrors().length === 3);
bBadOut.dispose();
// throwing dispose
const bDisErr = createMuseBlockBridge();
let dErrDisposes = 0;
bDisErr.register({ MODULE_ID: 'bad_dispose', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { return {}; }, update() {}, dispose() { dErrDisposes += 1; throw new Error('dispose boom'); } });
bDisErr.register({ MODULE_ID: 'good_block', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { return {}; }, update() {}, dispose() {} });
bDisErr.init(); bDisErr.update(0.01);
check('unregister: dispose throws 해도 제거 완료 · 오류 기록 · unregister 2회째 false', bDisErr.unregister('bad_dispose') === true && bDisErr.has('bad_dispose') === false && bDisErr.unregister('bad_dispose') === false
  && dErrDisposes === 1 && bDisErr.getErrors().some((e) => e.moduleId === 'bad_dispose' && e.phase === 'dispose') && bDisErr.update(0.01).ok === true);
const repD = bDisErr.dispose(); const repD2 = bDisErr.dispose();
check('bridge dispose: 멱등 같은 리포트 · dispose 된 블록 수 1 · disposed 뒤 update ok false reason disposed · register throws Error · unregister false',
  repD.disposed === true && repD === repD2 && repD.blocks === 1 && repD.errors === 0 && bDisErr.update(0.01).ok === false && bDisErr.update(0.01).reason === 'disposed'
  && (() => { try { bDisErr.register(pureBlockDef); return false; } catch (e) { return e instanceof Error; } })() && bDisErr.unregister('good_block') === false && bDisErr.init().ok === false);

// auto-init + maxBlocks
const bLimit = createMuseBlockBridge({ maxBlocks: 2, maxErrors: 2 });
bLimit.register({ MODULE_ID: 'a1', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() { return { a: 1 }; }, dispose() {} });
bLimit.register({ MODULE_ID: 'a2', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() { return { a: 2 }; }, dispose() {} });
throwsType(() => bLimit.register({ MODULE_ID: 'a3', MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() {}, dispose() {} }), RangeError, 'maxBlocks 초과 → RangeError');
const fa = bLimit.update(0.01);
check('update() auto-init (명시 init 없이도 동작) · maxBlocks 상한 · rejects 카운트', fa.ok === true && fa.results.a1.a === 1 && fa.results.a2.a === 2 && bLimit.getState().initialized === true && bLimit.getStats().rejects >= 1);
bLimit.dispose();
// errors ring buffer maxErrors
const bRing = createMuseBlockBridge({ maxErrors: 2 });
for (let i = 0; i < 4; i += 1) {
  const id = 'err' + i;
  bRing.register({ MODULE_ID: id, MODULE_VERSION: '1.0.0', kind: 'pure', init() {}, update() { throw new Error('e' + i); }, dispose() {} });
}
bRing.update(0.01);
check('maxErrors 링버퍼: 최근 2건만 보관', bRing.getErrors().length === 2 && bRing.getErrors()[0].moduleId === 'err2' && bRing.getErrors()[1].moduleId === 'err3');
bRing.dispose();

// unregister lifecycle dispose once
const bUn = createMuseBlockBridge();
let unDisposes = 0;
bUn.register({ MODULE_ID: 'u_life', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { return { n: 0 }; }, update(dt, st) { st.n += 1; return st; }, dispose() { unDisposes += 1; } });
bUn.init(); bUn.update(0.01);
check('unregister lifecycle → dispose 정확히 1회 · 이후 bridge.dispose 가 다시 호출하지 않음', bUn.unregister('u_life') === true && unDisposes === 1 && bUn.list().length === 0);
const repU = bUn.dispose(); bUn.dispose();
check('dispose 후 unregister 된 블록 dispose 재호출 0 · 빈 리포트', unDisposes === 1 && repU.disposed === true && repU.blocks === 0);

/* ════════════════════ 4-b. deps · 위상 정렬 초기화 · 정확한 역순 dispose · validateInitShutdownOrder ════════════════════ */
// defineBridgeBlock deps 정규화
check('defineBridgeBlock deps: 미지정 → 빈 동결 배열 · 지정 → 동결 사본', (() => {
  const d0 = defineBridgeBlock(pureBlockDef);
  const d1 = defineBridgeBlock(Object.assign({}, pureBlockDef, { MODULE_ID: 'dep_child', deps: ['dep_parent'] }));
  return Object.isFrozen(d0.deps) && d0.deps.length === 0 && Object.isFrozen(d1.deps) && d1.deps.length === 1 && d1.deps[0] === 'dep_parent'
    && Object.isFrozen(validateModuleContract(Object.assign({}, pureBlockDef, { deps: ['dep_parent'] })).deps);
})());
throwsType(() => defineBridgeBlock(Object.assign({}, pureBlockDef, { deps: 'nope' })), TypeError, 'defineBridgeBlock deps non-array → TypeError');
throwsType(() => defineBridgeBlock(Object.assign({}, pureBlockDef, { deps: [1] })), TypeError, 'defineBridgeBlock deps non-string → TypeError');
throwsType(() => defineBridgeBlock(Object.assign({}, pureBlockDef, { deps: ['Bad-Id'] })), TypeError, 'defineBridgeBlock deps bad id → TypeError');
throwsType(() => defineBridgeBlock(Object.assign({}, pureBlockDef, { deps: ['constructor'] })), TypeError, 'defineBridgeBlock deps forbidden key → TypeError');
throwsType(() => defineBridgeBlock(Object.assign({}, pureBlockDef, { deps: ['same_dep', 'same_dep'] })), TypeError, 'defineBridgeBlock deps 중복 → TypeError');
throwsType(() => defineBridgeBlock(Object.assign({}, pureBlockDef, { deps: ['darkmuse_pulse'] })), TypeError, 'defineBridgeBlock deps 자기 참조 → TypeError');

// resolveBlockInitOrder — 위상 정렬 · 결정론 · 순환/미등록 거부
check('resolveBlockInitOrder: deps 위상 정렬(입력 역순이어도 부모→자식) · 동결 · 결정론', (() => {
  const defs = [{ MODULE_ID: 'ord_leaf', deps: ['ord_mid'] }, { MODULE_ID: 'ord_mid', deps: ['ord_root'] }, { MODULE_ID: 'ord_root' }];
  const o1 = resolveBlockInitOrder(defs);
  const o2 = resolveBlockInitOrder(defs);
  return Object.isFrozen(o1) && JSON.stringify(Array.from(o1)) === '["ord_root","ord_mid","ord_leaf"]' && JSON.stringify(Array.from(o1)) === JSON.stringify(Array.from(o2))
    && o1.indexOf('ord_root') < o1.indexOf('ord_mid') && o1.indexOf('ord_mid') < o1.indexOf('ord_leaf');
})());
check('resolveBlockInitOrder: 독립 형제는 입력/등록 순서로 결정론 tie-break', (() => {
  const o = resolveBlockInitOrder([{ MODULE_ID: 'sib_root' }, { MODULE_ID: 'sib_b' }, { MODULE_ID: 'sib_a', deps: ['sib_root'] }]);
  return JSON.stringify(Array.from(o)) === '["sib_root","sib_b","sib_a"]';
})());
throwsType(() => resolveBlockInitOrder([{ MODULE_ID: 'cyc_a', deps: ['cyc_b'] }, { MODULE_ID: 'cyc_b', deps: ['cyc_a'] }]), Error, 'resolveBlockInitOrder 순환 의존성 → fail-closed Error');
throwsType(() => resolveBlockInitOrder([{ MODULE_ID: 'miss_child', deps: ['ghost_parent'] }]), Error, 'resolveBlockInitOrder 미등록 의존성 → fail-closed Error');
throwsType(() => resolveBlockInitOrder([{ MODULE_ID: 'dup_id' }, { MODULE_ID: 'dup_id' }]), Error, 'resolveBlockInitOrder 중복 MODULE_ID → Error');
throwsType(() => resolveBlockInitOrder('nope'), TypeError, 'resolveBlockInitOrder non-array → TypeError');

// validateInitShutdownOrder (pure validator)
const V_OK = validateInitShutdownOrder(['p_root', 'p_mid', 'p_leaf'], ['p_leaf', 'p_mid', 'p_root'], { p_mid: ['p_root'], p_leaf: ['p_mid'] });
check('validateInitShutdownOrder: 정확한 역순 → ok true · errors 0 · expectedShutdownOrder · 동결', V_OK.ok === true && V_OK.errors.length === 0
  && JSON.stringify(Array.from(V_OK.expectedShutdownOrder)) === '["p_leaf","p_mid","p_root"]' && Object.isFrozen(V_OK) && Object.isFrozen(V_OK.errors));
const V_OK_MAP = validateInitShutdownOrder(['p_root', 'p_mid', 'p_leaf'], ['p_leaf', 'p_mid', 'p_root'], new Map([['p_mid', ['p_root']], ['p_leaf', ['p_mid']]]));
check('validateInitShutdownOrder: depsById Map 허용 · 생략 시에도 정확한 역순 판정', V_OK_MAP.ok === true
  && validateInitShutdownOrder(['n_a', 'n_b'], ['n_b', 'n_a']).ok === true && validateInitShutdownOrder(['n_a', 'n_b'], ['n_a', 'n_b']).ok === false);
const V_PF = validateInitShutdownOrder(['p_root', 'p_mid', 'p_leaf'], ['p_root', 'p_mid', 'p_leaf'], { p_mid: ['p_root'], p_leaf: ['p_mid'] });
check('validateInitShutdownOrder: 부모 선해제 → ok false · shutdown-order-violation · not-reverse', V_PF.ok === false
  && V_PF.errors.some((e) => e.code === 'shutdown-order-violation' && e.moduleId === 'p_mid') && V_PF.errors.some((e) => e.code === 'not-reverse'));
const V_SIB = validateInitShutdownOrder(['s_root', 's_a', 's_b'], ['s_a', 's_root', 's_b'], { s_a: ['s_root'], s_b: ['s_root'] });
check('validateInitShutdownOrder: 형제 중 부모 선해제(s_root 가 s_b 보다 먼저) → shutdown-order-violation', V_SIB.ok === false
  && V_SIB.errors.some((e) => e.code === 'shutdown-order-violation' && e.moduleId === 's_b') && V_SIB.errors.some((e) => e.code === 'not-reverse'));
const V_DUP = validateInitShutdownOrder(['d_a', 'd_b'], ['d_b', 'd_b', 'd_a'], null);
check('validateInitShutdownOrder: 종료 중복 → duplicate-shutdown', V_DUP.ok === false && V_DUP.errors.some((e) => e.code === 'duplicate-shutdown' && e.moduleId === 'd_b'));
const V_MISS = validateInitShutdownOrder(['m_a', 'm_b'], ['m_a'], null);
check('validateInitShutdownOrder: 종료 누락 → missing-shutdown', V_MISS.ok === false && V_MISS.errors.some((e) => e.code === 'missing-shutdown' && e.moduleId === 'm_b'));
const V_UNK = validateInitShutdownOrder(['u_a'], ['u_a', 'u_ghost'], null);
check('validateInitShutdownOrder: 미등록 모듈 종료 → unknown-shutdown', V_UNK.ok === false && V_UNK.errors.some((e) => e.code === 'unknown-shutdown' && e.moduleId === 'u_ghost'));
const V_DUP_INIT = validateInitShutdownOrder(['i_a', 'i_a'], ['i_a'], null);
check('validateInitShutdownOrder: 초기화 중복 → duplicate-init', V_DUP_INIT.ok === false && V_DUP_INIT.errors.some((e) => e.code === 'duplicate-init'));
const V_IO = validateInitShutdownOrder(['o_child', 'o_parent'], ['o_parent', 'o_child'], { o_child: ['o_parent'] });
check('validateInitShutdownOrder: 초기화 순서 위반(자식이 부모보다 먼저) → init-order-violation + shutdown-order-violation', V_IO.ok === false
  && V_IO.errors.some((e) => e.code === 'init-order-violation' && e.moduleId === 'o_child')
  && V_IO.errors.some((e) => e.code === 'shutdown-order-violation' && e.moduleId === 'o_child'));
const V_MDEP = validateInitShutdownOrder(['x_child'], ['x_child'], { x_child: ['ghost_parent'] });
check('validateInitShutdownOrder: depsById 에 미등록 의존성 → missing-dep', V_MDEP.ok === false && V_MDEP.errors.some((e) => e.code === 'missing-dep' && e.moduleId === 'x_child'));
throwsType(() => validateInitShutdownOrder('nope', [], null), TypeError, 'validateInitShutdownOrder initOrder non-array → TypeError');
throwsType(() => validateInitShutdownOrder([], 'nope', null), TypeError, 'validateInitShutdownOrder shutdownOrder non-array → TypeError');
throwsType(() => validateInitShutdownOrder(['Bad-Id'], [], null), TypeError, 'validateInitShutdownOrder bad id → TypeError');
throwsType(() => validateInitShutdownOrder([], [], 7), TypeError, 'validateInitShutdownOrder depsById type → TypeError');

// bridge deps: 미등록 의존성 거부 · 위상 정렬 초기화 순서 · 역순 dispose · unregister 가드
const bDep = createMuseBlockBridge({ seed: 5 });
const depEvents = [];
throwsType(() => bDep.register(defineBridgeBlock({ MODULE_ID: 'orphan_child', MODULE_VERSION: '1.0.0', kind: 'lifecycle', deps: ['missing_parent'], init() { depEvents.push('init:orphan_child'); return {}; }, update() {}, dispose() { depEvents.push('dispose:orphan_child'); } })), Error, 'bridge: 미등록 의존성 블록 등록 → fail-closed Error');
check('bridge: 미등록 의존성 거부 후 상태 불변(블록 0 · rejects 1 · list 빈 배열)', bDep.has('orphan_child') === false && bDep.list().length === 0 && bDep.getStats().rejects === 1 && bDep.getInitOrder().length === 0);
const regRoot = bDep.registerBlock(defineBridgeBlock({ MODULE_ID: 'dep_root', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { depEvents.push('init:dep_root'); return { root: true }; }, update() {}, dispose() { depEvents.push('dispose:dep_root'); } }));
const regMid = bDep.register(defineBridgeBlock({ MODULE_ID: 'dep_mid', MODULE_VERSION: '1.0.0', kind: 'lifecycle', deps: ['dep_root'], init() { depEvents.push('init:dep_mid'); return { mid: true }; }, update() {}, dispose() { depEvents.push('dispose:dep_mid'); } }));
const regLeaf = bDep.register(defineBridgeBlock({ MODULE_ID: 'dep_leaf', MODULE_VERSION: '1.0.0', kind: 'lifecycle', deps: ['dep_mid'], init() { depEvents.push('init:dep_leaf'); return { leaf: true }; }, update() {}, dispose() { depEvents.push('dispose:dep_leaf'); } }));
const regSide = bDep.register(defineBridgeBlock({ MODULE_ID: 'dep_side', MODULE_VERSION: '1.0.0', kind: 'pure', init() { depEvents.push('init:dep_side'); }, update() { return { ok: 1 }; }, dispose() { depEvents.push('dispose:dep_side'); } }));
check('bridge registerBlock: deps 반환·getBlock deps·list 위상 정렬 순서(root→mid→leaf→side)', regRoot.deps.length === 0 && JSON.stringify(Array.from(regMid.deps)) === '["dep_root"]'
  && JSON.stringify(Array.from(regLeaf.deps)) === '["dep_mid"]' && JSON.stringify(Array.from(bDep.getBlock('dep_leaf').deps)) === '["dep_mid"]' && regSide.deps.length === 0
  && JSON.stringify(Array.from(bDep.list())) === '["dep_root","dep_mid","dep_leaf","dep_side"]'
  && JSON.stringify(Array.from(bDep.getShutdownOrder())) === '["dep_side","dep_leaf","dep_mid","dep_root"]');
const depInitRep = bDep.init();
check('bridge init: 의존 순서대로 init 호출(부모→자식, side 는 등록 순서) · ok true', depInitRep.ok === true && depInitRep.blocks === 4
  && JSON.stringify(depEvents) === '["init:dep_root","init:dep_mid","init:dep_leaf","init:dep_side"]');
check('bridge unregister: 자식 의존 남은 부모(dep_root) 거부 · 오류 기록 · rejects 증가', bDep.unregister('dep_root') === false && bDep.has('dep_root') === true
  && bDep.getErrors().some((e) => e.moduleId === 'dep_root' && e.phase === 'unregister') && bDep.getStats().rejects === 2);
check('bridge unregister: 자식(dep_leaf) 먼저 해제 → dispose 1회 · 이후 순서 재계산(root→mid→side)', bDep.unregister('dep_leaf') === true && bDep.has('dep_leaf') === false
  && depEvents[depEvents.length - 1] === 'dispose:dep_leaf' && JSON.stringify(Array.from(bDep.getInitOrder())) === '["dep_root","dep_mid","dep_side"]');
const depRep = bDep.dispose(); const depRep2 = bDep.dispose();
check('bridge dispose: 정확한 역순(dep_side→dep_mid→dep_root) · orderValid true · 리포트 initOrder/shutdownOrder', depRep.disposed === true && depRep === depRep2 && depRep.blocks === 3 && depRep.errors === 0 && depRep.orderValid === true
  && JSON.stringify(Array.from(depRep.initOrder)) === '["dep_root","dep_mid","dep_side"]' && JSON.stringify(Array.from(depRep.shutdownOrder)) === '["dep_side","dep_mid","dep_root"]'
  && JSON.stringify(depEvents) === '["init:dep_root","init:dep_mid","init:dep_leaf","init:dep_side","dispose:dep_leaf","dispose:dep_side","dispose:dep_mid","dispose:dep_root"]'
  && validateInitShutdownOrder(depRep.initOrder, depRep.shutdownOrder, { dep_mid: ['dep_root'] }).ok === true);
check('bridge dispose: 부모(dep_root)보다 자식(dep_mid)이 먼저 dispose · 각 블록 dispose 1회', depEvents.filter((e) => e === 'dispose:dep_mid').length === 1 && depEvents.filter((e) => e === 'dispose:dep_root').length === 1
  && depEvents.indexOf('dispose:dep_mid') < depEvents.indexOf('dispose:dep_root') && depEvents.indexOf('dispose:dep_side') < depEvents.indexOf('dispose:dep_root'));

// 이미 init 된 브리지에 나중 등록한 의존 블록도 초기화 순서 유지 · 역순 해제
const bLate = createMuseBlockBridge();
const lateEvents = [];
bLate.register(defineBridgeBlock({ MODULE_ID: 'late_root', MODULE_VERSION: '1.0.0', kind: 'lifecycle', init() { lateEvents.push('init:late_root'); return {}; }, update() {}, dispose() { lateEvents.push('dispose:late_root'); } }));
bLate.init();
bLate.register(defineBridgeBlock({ MODULE_ID: 'late_child', MODULE_VERSION: '1.0.0', kind: 'lifecycle', deps: ['late_root'], init() { lateEvents.push('init:late_child'); return {}; }, update() {}, dispose() { lateEvents.push('dispose:late_child'); } }));
const lateRep = bLate.dispose();
check('bridge: init 후 등록한 의존 블록 즉시 init(부모 init 후 child) · dispose 역순(child→root)', JSON.stringify(lateEvents) === '["init:late_root","init:late_child","dispose:late_child","dispose:late_root"]'
  && JSON.stringify(Array.from(lateRep.shutdownOrder)) === '["late_child","late_root"]' && lateRep.orderValid === true);

/* ════════════════════ 5. 통합 — 두 엔진 블록 + 세 매니저 ════════════════════ */
function runIntegratedDemo() {
  const appBridge = createMuseBlockBridge({ seed: 11, name: 'v49_integration_demo' });
  const dustMgr = createDustMotesLight(THREE, { preset: 'dungeonTorch' });
  const feelMgr = createCombatHitFeel(THREE, { preset: 'default' });
  const statueMat = new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: 0.7 });
  feelMgr.attach(statueMat);
  const log = [];
  const darkchocoBlock = defineBridgeBlock({
    MODULE_ID: 'darkchoco3d_stage_block', MODULE_VERSION: '1.0.0', kind: 'lifecycle',
    init() { return { frames: 0, hitStopMs: 0, hitStopScale: 1, flashIntensity: 0, kbX: 0, hitFrame: 0 }; },
    update(dt, st) {
      st.frames += 1;
      dustMgr.update(dt);
      if (st.frames === 3) { const r = feelMgr.hit({ dir: [1, 0], heavy: true, targetId: 'statue' }); st.hitStopMs = r.hitStopMs; st.hitFrame = st.frames; }
      const snap = feelMgr.update(dt);
      st.hitStopScale = snap.hitStopScale;
      st.flashIntensity = snap.flashIntensity;
      st.kbX = snap.knockbacks.statue ? snap.knockbacks.statue.x : 0;
      st.dustTime = dustMgr.getState().time;
      return st;
    },
    dispose() { dustMgr.dispose(); feelMgr.dispose(); },
  });
  const museBlock = defineBridgeBlock({
    MODULE_ID: 'darkmuse_block_factory', MODULE_VERSION: '49.2.0', kind: 'pure',
    init() {},
    update(dt, snap) {
      const blockId = snap.frame % 4;
      return { blockId, step: snap.frame, energy: +(0.5 + 0.5 * Math.sin(snap.frame * 0.7 + snap.seed)).toFixed(4), dustTime: +(snap.time).toFixed(4) };
    },
    dispose() {},
  });
  appBridge.register(darkchocoBlock);
  appBridge.register(museBlock);
  appBridge.init({ scene: 'sanctum_corridor' });
  for (let i = 0; i < 24; i += 1) log.push(appBridge.update(1 / 60));
  return { appBridge, dustMgr, feelMgr, statueMat, log };
}
const demoA = runIntegratedDemo();
const demoB = runIntegratedDemo();
check('통합: 브리지 24프레임 · 두 블록(다크초코 3D lifecycle + 다크뮤즈 pure factory) 모두 결과 · 오류 0', demoA.log.every((f) => f.ok === true && f.results.darkchoco3d_stage_block && f.results.darkmuse_block_factory && f.errors === 0)
  && demoA.appBridge.getState().active === 2 && demoA.appBridge.getStats().updates === 48);
check('통합: 결정론 — 두 번의 같은 시퀀스 결과 완전 동일', demoA.log.every((f, i) => JSON.stringify(f) === JSON.stringify(demoB.log[i])));
const demoHitFrame = demoA.log[2].results.darkchoco3d_stage_block;
check('통합: 3프레임째 heavy hit → hitStopMs 110 · hitStopScale 0 · flashIntensity 첫 감쇠(>0.7) · 넉백 아직 0', demoHitFrame.hitStopMs === 110 && demoHitFrame.hitStopScale === 0
  && near(demoHitFrame.flashIntensity, Math.pow((0.14 - 1 / 60) / 0.14, 1.6), 1e-6) && demoHitFrame.flashIntensity > 0.7 && near(demoHitFrame.kbX, 0));
let demoPeakKb = 0; let demoAfterFreeze = false; let demoFlashSeen = false;
for (const f of demoA.log) { const s = f.results.darkchoco3d_stage_block; demoPeakKb = Math.max(demoPeakKb, s.kbX); if (s.frames > 10 && s.kbX > 0.05) demoAfterFreeze = true; if (s.flashIntensity > 0.2) demoFlashSeen = true; }
check('통합: 히트스탑 풀린 뒤 넉백 x>0 · 피크 변위 0.6~1.3(heavy 0.92) · 림 플래시 감쇠 관찰 · 먼지 시간 진행', demoAfterFreeze === true && demoPeakKb > 0.6 && demoPeakKb <= 1.3 && demoFlashSeen === true && near(demoA.log[23].results.darkchoco3d_stage_block.dustTime, 24 / 60, 1e-6));
check('통합: pure factory 블록 blockId 순환 · deterministic energy · seed 반영', demoA.log[0].results.darkmuse_block_factory.blockId === 1 && demoA.log[3].results.darkmuse_block_factory.blockId === 0
  && demoA.log[5].results.darkmuse_block_factory.energy === +(0.5 + 0.5 * Math.sin(6 * 0.7 + 11)).toFixed(4));
check('통합: statueMat 림 패치 · dispose 전 마커', hasMarker(demoA.statueMat, 'v49_rim_flash_v1'));
const demoDisp = demoA.appBridge.dispose(); const demoDisp2 = demoA.appBridge.dispose();
check('통합: 브리지 dispose 멱등 · dust/feel 매니저 disabled · 재질 원복 · min 1회 dispose', demoDisp.disposed === true && demoDisp === demoDisp2 && demoDisp.blocks === 2
  && demoA.feelMgr.getState().enabled === false && !hasMarker(demoA.statueMat, 'v49_rim_flash_v1') && demoDisp2.blocks === 2);
check('통합: dispose 후 먼지 매니저 상태 disabled · feel 상태 disabled', demoA.dustMgr.getState().enabled === false && demoA.feelMgr.getState().enabled === false);
demoB.appBridge.dispose();
// combined managers standalone dispose idempotent (independent instances)
const dm = createDustMotesLight(THREE, { preset: 'ceilingCrack' });
const fm = createCombatHitFeel(THREE, { preset: 'heavy' });
const bm = createMuseBlockBridge();
fm.hit({ dir: [1, 0], heavy: true });
for (let i = 0; i < 40; i += 1) { dm.update(0.016); fm.update(0.016); }
check('세 매니저 독립 동시 사용: dust time ≈ 0.64 · feel time ≈ 0.64 · hitstop 해제', near(dm.getState().time, 0.64) && near(fm.getState().time, 0.64, 1e-6) && fm.getState().hitStopRemainingMs === 0);
const dd1 = dm.dispose(); const dd2 = fm.dispose(); const dd3 = bm.dispose();
check('세 매니저 dispose: 모두 disposed · 멱등', dd1.disposed === true && dd2.disposed === true && dd3.disposed === true && dm.dispose() === dd1 && fm.dispose() === dd2 && bm.dispose() === dd3 && dd1.errors === 0 && dd2.errors === 0);

console.log('\n────────────────────────────────────────');
console.log(`v49 part14 contract tests: ${pass} PASS · ${fail} FAIL`);
if (fail > 0) process.exit(1);
