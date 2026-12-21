// test_darkchoco_v49_part8.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.6 (차기 8탄)
//   「구름 그림자·공기 산란 · 실시간 비 젖음/서리 표면 변조 · 보스전 3D 다중 장판/텔레그래프」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part8.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · no WebGLRenderTarget/HalfFloatType)
//  · ① CloudShadowScatterV49 — CPU 미러(바람 이동·그림자 배수·공기 산란) · 실제 r147 ShaderChunk 주입(멱등·앵커) ·
//       onBeforeCompile 실 r147(9 uniform · 훅 체이닝 · 캐시 키 · setter · update/seek · dispose)
//  · ② WeatherSurfaceModulatorV49 — 프리셋·보간·서리 마스크·roughness/albedo/sheen 미러 · 실제 meshphysical 주입 ·
//       실 onBeforeCompile · setWeather/snapWeather/update 전이 · setter · dispose
//  · ③ BossTelegraph3DV49 — 프레임/형상 마스크 미러 3종 · 셰이더 소스 · 실 r147 3메시/3재질 · facing 규약 ·
//       play/update(클램프·자동 종료)/seek/stop · dispose(부모 분리·멱등)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  CLOUD_DEFAULTS, CLOUD_RANGES, CLOUD_UNIFORM_NAMES, CLOUD_SHADER_SOURCES,
  injectCloudShadowVertex, injectCloudShadowFragment, normalizeCloudShadowOptions,
  cloudSampleCPU, cloudScatterCPU, cloudApplyCPU, createCloudShadowScatter, CloudShadowScatterV49,
  WSM_STATES, WSM_PRESETS, WSM_DEFAULTS, WSM_RANGES, WSM_UNIFORM_NAMES, WSM_SHADER_SOURCES,
  injectWeatherVertex, injectWeatherFragment, normalizeWeatherOptions,
  weatherStateTargetCPU, wsmBlendCPU, wsmFrostMaskCPU, wsmRoughnessCPU, wsmAlbedoCPU, wsmSheenCPU, wsmApplyCPU,
  createWeatherSurfaceModulator, WeatherSurfaceModulatorV49,
  TELEGRAPH_IDS, FAN_INNER_FRAC, TELEGRAPH_DEFS, TELEGRAPH_RANGES, TELEGRAPH_DEFAULTS, TELEGRAPH_OPTION_RANGES,
  TELEGRAPH_VERTEX_SHADER, FAN_FRAGMENT_SHADER, DONUT_FRAGMENT_SHADER, LANE_FRAGMENT_SHADER, TELEGRAPH_SHADER_SOURCES,
  normalizeBossTelegraphOptions, normalizeTelegraphParams, telegraphFrameCPU, telegraphShapeCPU,
  createBossTelegraph3D, BossTelegraph3DV49,
} from '../src/dungeon/darkchoco_atmosphere_wetness_boss_v49.js';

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
const DEG = Math.PI / 180;
const srgbToLinearT = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => { const n = parseInt(hex.slice(1), 16); return [srgbToLinearT(((n >> 16) & 255) / 255), srgbToLinearT(((n >> 8) & 255) / 255), srgbToLinearT((n & 255) / 255)]; };
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_atmosphere_wetness_boss_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('no WebGLRenderTarget / HalfFloatType usage', !/WebGLRenderTarget/.test(SRC) && !/HalfFloatType/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_atmosphere_wetness_boss_v49' && MODULE_VERSION === '49.6.0');
check('default export carries all three builders', V49 && V49.createCloudShadowScatter === createCloudShadowScatter
  && V49.createWeatherSurfaceModulator === createWeatherSurfaceModulator && V49.createBossTelegraph3D === createBossTelegraph3D
  && V49.injectCloudShadowFragment === injectCloudShadowFragment && V49.injectWeatherFragment === injectWeatherFragment
  && V49.telegraphFrameCPU === telegraphFrameCPU);
check('brief name handles exist & wired', ['CloudShadowScatterV49', 'WeatherSurfaceModulatorV49', 'BossTelegraph3DV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('CloudShadowScatterV49 handle', CloudShadowScatterV49.id === 'CloudShadowScatterV49' && CloudShadowScatterV49.create === createCloudShadowScatter
  && CloudShadowScatterV49.defaults === CLOUD_DEFAULTS && CloudShadowScatterV49.ranges === CLOUD_RANGES
  && CloudShadowScatterV49.shaderSources === CLOUD_SHADER_SOURCES && CloudShadowScatterV49.programKey === 'v49-cloud-shadow-scatter-1');
check('WeatherSurfaceModulatorV49 handle', WeatherSurfaceModulatorV49.id === 'WeatherSurfaceModulatorV49' && WeatherSurfaceModulatorV49.create === createWeatherSurfaceModulator
  && WeatherSurfaceModulatorV49.defaults === WSM_DEFAULTS && WeatherSurfaceModulatorV49.presets === WSM_PRESETS && WeatherSurfaceModulatorV49.states === WSM_STATES);
check('BossTelegraph3DV49 handle', BossTelegraph3DV49.id === 'BossTelegraph3DV49' && BossTelegraph3DV49.create === createBossTelegraph3D
  && BossTelegraph3DV49.ids === TELEGRAPH_IDS && BossTelegraph3DV49.defs === TELEGRAPH_DEFS && BossTelegraph3DV49.shaderSources === TELEGRAPH_SHADER_SOURCES);
check('constants deeply frozen', isFrozenDeep(CLOUD_DEFAULTS) && isFrozenDeep(CLOUD_RANGES) && isFrozenDeep(CLOUD_SHADER_SOURCES)
  && isFrozenDeep(WSM_DEFAULTS) && isFrozenDeep(WSM_RANGES) && isFrozenDeep(WSM_PRESETS) && isFrozenDeep(WSM_SHADER_SOURCES)
  && isFrozenDeep(TELEGRAPH_DEFS) && isFrozenDeep(TELEGRAPH_RANGES) && isFrozenDeep(TELEGRAPH_DEFAULTS) && isFrozenDeep(TELEGRAPH_OPTION_RANGES)
  && isFrozenDeep(TELEGRAPH_SHADER_SOURCES) && isFrozenDeep(TELEGRAPH_IDS) && isFrozenDeep(WSM_STATES));
check('TELEGRAPH ids exact', JSON.stringify(TELEGRAPH_IDS) === JSON.stringify(['fan_breath', 'donut_ring', 'charge_lane']));
check('WSM states exact', JSON.stringify(WSM_STATES) === JSON.stringify(['clear', 'rain', 'storm', 'freeze']));
check('uniform name lists', CLOUD_UNIFORM_NAMES.length === 9 && CLOUD_UNIFORM_NAMES.indexOf('uCloudTime') >= 0 && WSM_UNIFORM_NAMES.length === 7 && WSM_UNIFORM_NAMES.indexOf('uWsmState') >= 0);

/* ════════════════════ 2. ① CloudShadowScatterV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeCloudShadowOptions('x'), TypeError, 'cloud opts: non-object throws');
throwsType(() => normalizeCloudShadowOptions({ bogus: 1 }), TypeError, 'cloud opts: unknown key throws');
throwsType(() => normalizeCloudShadowOptions({ coverage: 2 }), RangeError, 'cloud opts: coverage range');
throwsType(() => normalizeCloudShadowOptions({ softness: NaN }), TypeError, 'cloud opts: softness NaN');
throwsType(() => normalizeCloudShadowOptions({ cloudScale: 0 }), RangeError, 'cloud opts: cloudScale range');
throwsType(() => normalizeCloudShadowOptions({ scatterPower: 99 }), RangeError, 'cloud opts: scatterPower range');
throwsType(() => normalizeCloudShadowOptions({ sunDir: [1, 0, 0] }), RangeError, 'cloud opts: sunDir must be above horizon');
throwsType(() => normalizeCloudShadowOptions({ sunDir: [0, 0, 0] }), RangeError, 'cloud opts: zero sunDir');
throwsType(() => normalizeCloudShadowOptions({ shadowTint: 'blue' }), TypeError, 'cloud opts: hex color');
throwsType(() => normalizeCloudShadowOptions({ seed: 1.5 }), TypeError, 'cloud opts: seed int');
throwsType(() => normalizeCloudShadowOptions({ name: '' }), TypeError, 'cloud opts: empty name');
{
  const o = normalizeCloudShadowOptions({ coverage: 0.7, windAngle: 90, windSpeed: 1.5, seed: 7, sunDir: [0, 2, 0] });
  check('cloud opts: frozen & values', Object.isFrozen(o) && o.coverage === 0.7 && o.windAngle === 90 && o.windSpeed === 1.5 && o.seed === 7 && near(o.sunDir[1], 1, 1e-9) && Object.isFrozen(o.sunDir));
  const d = normalizeCloudShadowOptions();
  check('cloud opts: default sunDir normalized unit', near(Math.hypot(d.sunDir[0], d.sunDir[1], d.sunDir[2]), 1, 1e-9) && d.sunDir[1] > 0.6 && d.coverage === 0.52 && d.scatterPower === 6);

  // ── cloudSampleCPU ──
  const s0 = cloudSampleCPU([2, 0, -1], 0, {});
  const s0b = cloudSampleCPU([2, 0, -1], 0, {});
  check('cloud sample: deterministic & in range', s0.density === s0b.density && s0.noise === s0b.noise && s0.density >= 0 && s0.density <= 1 && s0.noise >= 0 && s0.noise <= 1);
  check('cloud sample: wind offset = windDir·speed·t', near(s0.offset[0], 0, 1e-12) && near(s0.offset[1], 0, 1e-12)
    && near(cloudSampleCPU([0, 0, 0], 2, { windAngle: 0, windSpeed: 1.5 }).offset[0], 3, 1e-9)
    && near(cloudSampleCPU([0, 0, 0], 2, { windAngle: 90, windSpeed: 0.8 }).offset[1], 1.6, 1e-9));
  check('cloud sample: cloud drifts with time (uCloudTime)', (() => { const a = cloudSampleCPU([3, 0, 2], 0, { coverage: 0.5, softness: 0.05, seed: 3 }); const b = cloudSampleCPU([3, 0, 2], 4.2, { coverage: 0.5, softness: 0.05, seed: 3 }); return a.noise !== b.noise || a.density !== b.density; })());
  const cloudMean = (cov) => { let s = 0; let n = 0; for (let x = -60; x <= 60; x += 7.5) for (let z = -60; z <= 60; z += 7.5) { s += cloudSampleCPU([x, 0, z], 1.3, { coverage: cov, softness: 0.12, seed: 11 }).density; n += 1; } return s / n; };
  const mLow = cloudMean(0.15); const mHigh = cloudMean(0.9);
  check('cloud sample: higher coverage → denser cloud shadows', mHigh > mLow + 0.2, [mLow, mHigh]);
  const zeroStr = cloudSampleCPU([2, 0, -1], 0, { shadowStrength: 0 });
  check('cloud sample: shadowStrength 0 → mul [1,1,1]', near(zeroStr.mul[0], 1) && near(zeroStr.mul[1], 1) && near(zeroStr.mul[2], 1) && zeroStr.shade === 0);
  const tinted = cloudSampleCPU([2, 0, -1], 0, { coverage: 0.95, softness: 0.3, shadowStrength: 1, shadowTint: '#000000' });
  check('cloud sample: fully covered black tint darkens (mul < 1)', tinted.mul[0] < 0.999 && tinted.mul[1] < 0.999 && tinted.mul[2] < 0.999);
  const offS = cloudSampleCPU([2, 0, -1], 0, { enabled: false, coverage: 0.95, shadowStrength: 1 });
  check('cloud sample: enabled false → no shade', offS.shade === 0 && near(offS.mul[0], 1));
  const higherY = cloudSampleCPU([2, 5, -1], 0, {}); const lowerY = cloudSampleCPU([2, 0, -1], 0, {});
  check('cloud sample: height parallax shifts sample', higherY.noise !== lowerY.noise);

  // ── cloudScatterCPU ──
  const sd = normalizeCloudShadowOptions().sunDir;
  const toward = cloudScatterCPU([sd[0] * 10, sd[1] * 10, sd[2] * 10], [0, 0, 0], {});
  const away = cloudScatterCPU([-sd[0] * 10, -sd[1] * 10, -sd[2] * 10], [0, 0, 0], {});
  check('cloud scatter: toward sun → mu 1 & glow 1', near(toward.mu, 1, 1e-6) && near(toward.glow, 1, 1e-6) && toward.added[0] > 0);
  check('cloud scatter: away from sun → glow 0 & dimmer', away.glow === 0 && toward.added[0] > away.added[0] * 1.5);
  const expHaze = 1 - Math.exp(-10 * CLOUD_DEFAULTS.scatterDensity);
  check('cloud scatter: haze = 1−exp(−dist·density), amt = clamp(haze·strength)', near(toward.haze, expHaze, 1e-6) && near(toward.amt, Math.min(CLOUD_DEFAULTS.scatterMax, expHaze * CLOUD_DEFAULTS.scatterStrength), 1e-6));
  const far = cloudScatterCPU([sd[0] * 60, sd[1] * 60, sd[2] * 60], [0, 0, 0], {});
  check('cloud scatter: farther → more haze (clamped at scatterMax)', far.amt > toward.amt && far.amt <= CLOUD_DEFAULTS.scatterMax + 1e-9);
  check('cloud scatter: strength 0 → no added light', cloudScatterCPU([sd[0] * 10, sd[1] * 10, sd[2] * 10], [0, 0, 0], { scatterStrength: 0 }).added[0] === 0);
  check('cloud scatter: disabled → amt 0', cloudScatterCPU([sd[0] * 10, sd[1] * 10, sd[2] * 10], [0, 0, 0], { enabled: false }).amt === 0);
  const scRed = cloudScatterCPU([sd[0] * 10, sd[1] * 10, sd[2] * 10], [0, 0, 0], { scatterColor: '#ff0000' });
  check('cloud scatter: scatterColor tints added light', scRed.added[0] > 0 && scRed.added[1] === 0 && scRed.added[2] === 0);

  // ── cloudApplyCPU ──
  const applied = cloudApplyCPU([0.8, 0.8, 0.8], [sd[0] * 10, sd[1] * 10, sd[2] * 10], [0, 0, 0], 0, {});
  check('cloud apply: shadow multiply + scatter adds warm light', applied[0] !== 0.8 && applied.length === 3 && applied.every(Number.isFinite));
  const un = cloudApplyCPU([0.4, 0.5, 0.6], [1, 0, 1], [0, 2, 0], 0, { enabled: false });
  check('cloud apply: disabled → rgb unchanged', near(un[0], 0.4) && near(un[1], 0.5) && near(un[2], 0.6));
  const manualS = cloudSampleCPU([1, 0, 1], 0, {});
  const manualSc = cloudScatterCPU([1, 0, 1], [0, 2, 0], {});
  const manual = cloudApplyCPU([0.4, 0.5, 0.6], [1, 0, 1], [0, 2, 0], 0, {});
  check('cloud apply: matches sample×mul then scatter mix', near(manual[0], 0.4 * manualS.mul[0] * (1 - manualSc.amt * 0.45) + manualSc.added[0], 1e-9)
    && near(manual[1], 0.5 * manualS.mul[1] * (1 - manualSc.amt * 0.45) + manualSc.added[1], 1e-9));
}

/* ── r147 ShaderChunk 주입 ── */
{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vOut = injectCloudShadowVertex(vSrc);
  check('cloud inject vertex: varying + world pos inject', vOut.indexOf('varying vec3 v49CloudWorld;') >= 0 && vOut.indexOf('v49CloudWorld = (modelMatrix * v49CloudWP).xyz;') >= 0);
  check('cloud inject vertex: instancing branch present', vOut.indexOf('#ifdef USE_INSTANCING') >= 0 && vOut.indexOf('instanceMatrix * v49CloudWP') >= 0);
  check('cloud inject vertex: anchors preserved & order', vOut.indexOf('#include <common>') >= 0 && vOut.indexOf('#include <project_vertex>') >= 0 && vOut.indexOf('varying vec3 v49CloudWorld;') < vOut.indexOf('v49CloudWorld =') && vOut.indexOf('#include <project_vertex>') < vOut.indexOf('v49CloudWorld ='));
  check('cloud inject vertex: idempotent', injectCloudShadowVertex(vOut) === vOut);
  const fOut = injectCloudShadowFragment(fSrc);
  check('cloud inject fragment: uniforms + functions added', ['uniform float uCloudTime;', 'uniform vec4 uCloudWind;', 'uniform vec4 uCloudParams;', 'uniform vec4 uCloudScatter;', 'uniform vec3 uCloudSunDir;', 'uniform float uCloudEnabled;', 'float v49CloudDensity(vec3 wp)', 'vec3 v49CloudApplyShadow(vec3 albedo, vec3 wp)', 'vec3 v49CloudScatterApply(vec3 col, vec3 wp, vec3 camPos)'].every((s) => fOut.indexOf(s) >= 0));
  check('cloud inject fragment: shadow after map · scatter after output', fOut.indexOf('diffuseColor.rgb = v49CloudApplyShadow(diffuseColor.rgb, v49CloudWorld);') > fOut.indexOf('#include <map_fragment>') && fOut.indexOf('gl_FragColor.rgb = v49CloudScatterApply(gl_FragColor.rgb, v49CloudWorld, cameraPosition);') > fOut.indexOf('#include <output_fragment>'));
  check('cloud inject fragment: scatter before tonemapping & no texture sampler', fOut.indexOf('v49CloudScatterApply(gl_FragColor.rgb') < fOut.indexOf('#include <tonemapping_fragment>') && !/uniform\s+sampler/.test(CLOUD_SHADER_SOURCES.fragmentPars));
  check('cloud inject fragment: wind time (uCloudTime) & fbm present', fOut.indexOf('uCloudWind.z * uCloudTime') >= 0 && fOut.indexOf('v49CloudFbm(cp)') >= 0 && fOut.indexOf('pow(mu, uCloudScatter.y)') >= 0);
  check('cloud inject fragment: idempotent', injectCloudShadowFragment(fOut) === fOut);
  throwsType(() => injectCloudShadowVertex('void main(){}'), Error, 'cloud inject vertex: missing anchors throws');
  throwsType(() => injectCloudShadowVertex(123), TypeError, 'cloud inject vertex: non-string throws');
  throwsType(() => injectCloudShadowFragment('#include <common>\nvoid main(){}'), Error, 'cloud inject fragment: missing map anchor throws');
  throwsType(() => injectCloudShadowFragment('#include <common>\n#include <map_fragment>\nvoid main(){}'), Error, 'cloud inject fragment: missing output anchor throws');
  throwsType(() => injectCloudShadowFragment(null), TypeError, 'cloud inject fragment: non-string throws');
}

/* ── 실 r147 createCloudShadowScatter ── */
throwsType(() => createCloudShadowScatter(null), TypeError, 'cloud create: null THREE throws');
throwsType(() => createCloudShadowScatter({}), TypeError, 'cloud create: THREE without Color throws');
{
  const cs = createCloudShadowScatter(THREE);
  const st = cs.getState();
  check('cloud default state', st.coverage === 0.52 && st.softness === 0.2 && st.shadowStrength === 0.55 && st.cloudHeight === 26 && st.enabled === true && st.time === 0);
  check('cloud uniforms defaults', cs.uniforms.uCloudParams.value.x === 0.52 && cs.uniforms.uCloudParams.value.z === 0.55 && cs.uniforms.uCloudParams.value.w === 26
    && cs.uniforms.uCloudScatter.value.x === 0.6 && cs.uniforms.uCloudScatter.value.y === 6 && near(cs.uniforms.uCloudScatter.value.z, 0.012) && cs.uniforms.uCloudScatter.value.w === 0.75
    && near(cs.uniforms.uCloudWind.value.x, Math.cos(35 * DEG), 1e-6) && near(cs.uniforms.uCloudWind.value.y, Math.sin(35 * DEG), 1e-6)
    && cs.uniforms.uCloudWind.value.z === 0.55 && cs.uniforms.uCloudWind.value.w === 0.035 && cs.uniforms.uCloudEnabled.value === 1);
  check('cloud sun/tint uniforms linear', near(cs.uniforms.uCloudSunDir.value.y, CLOUD_DEFAULTS.sunDir[1] / Math.hypot(-0.42, 0.68, 0.6), 1e-3)
    && near(cs.uniforms.uCloudShadowTint.value.r, hexLin('#8090ad')[0], 1e-6) && near(cs.uniforms.uCloudScatterColor.value.b, hexLin('#ffd08a')[2], 1e-6));
  check('cloud stats: 0 drawcalls · 0 textures · no half float · frozen', Object.isFrozen(cs.stats) && cs.stats.drawCallsAdded === 0 && cs.stats.textures === 0 && cs.stats.halfFloatUsed === false && cs.stats.attachedMaterials === 0);

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  const origOB = mat.onBeforeCompile;
  const origKey = mat.customProgramCacheKey;
  const v0 = mat.version;
  check('cloud attach(mesh) → 1', cs.attach(mesh) === 1);
  check('cloud attach: onBeforeCompile replaced · needsUpdate bumped', mat.onBeforeCompile !== origOB && mat.version > v0);
  check('cloud attach: cache key carries v49 marker', String(mat.customProgramCacheKey()).indexOf('v49_cloud_shadow_scatter_v1') >= 0);
  check('cloud attach: double attach idempotent (0)', cs.attach(mesh) === 0 && cs.getState().attached === 1);
  const shader = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader);
  check('cloud compile: vertex/fragment patched', shader.vertexShader.indexOf('varying vec3 v49CloudWorld;') >= 0 && shader.fragmentShader.indexOf('vec3 v49CloudApplyShadow(') >= 0);
  check('cloud compile: 9 uniforms bound to shared objects', CLOUD_UNIFORM_NAMES.every((k) => shader.uniforms[k] === cs.uniforms[k]));
  check('cloud compile: count 1', cs.getState().compiled === 1);
  mat.onBeforeCompile(shader);
  check('cloud compile: same shader object not double injected', cs.getState().compiled === 1 && (shader.fragmentShader.match(/diffuseColor\.rgb = v49CloudApplyShadow\(/g) || []).length === 1);
  const shader2 = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader2);
  check('cloud compile: fresh shader counts 2', cs.getState().compiled === 2 && shader2.uniforms.uCloudTime === cs.uniforms.uCloudTime);

  const group = new THREE.Group();
  const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshPhysicalMaterial(), new THREE.MeshStandardMaterial()];
  for (const m of mats) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
  check('cloud attach(group): 3 standard/physical patched · basic skipped', cs.attach(group) === 3 && cs.getState().attached === 4);
  check('cloud attach(group): basic material untouched', group.children[3].material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
  check('cloud detach one material → 1', cs.detach(mats[0]) === 1 && cs.getState().attached === 3 && mats[0].onBeforeCompile === THREE.Material.prototype.onBeforeCompile);

  let chained = 0;
  const matC = new THREE.MeshStandardMaterial();
  matC.onBeforeCompile = function custom(sh) { chained += 1; sh.userData = (sh.userData || 0) + 1; };
  const csC = createCloudShadowScatter(THREE, { coverage: 0.8 });
  check('csC attach material with existing hook', csC.attach(matC) === 1);
  const shC = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matC.onBeforeCompile(shC);
  check('csC: previous onBeforeCompile chained', chained === 1 && shC.userData === 1 && shC.uniforms.uCloudParams.value.x === 0.8);
  csC.dispose();

  check('cloud setCoverage 0.7 → x', cs.setCoverage(0.7) === 0.7 && cs.uniforms.uCloudParams.value.x === 0.7);
  check('cloud setCoverage clamp 99 → 0.95 · invalid ignored', cs.setCoverage(99) === 0.95 && cs.setCoverage('a') === 0.95);
  check('cloud setSoftness 0.05 clamp 0 → 0.02', cs.setSoftness(0.05) === 0.05 && cs.setSoftness(-1) === 0.02);
  check('cloud setShadowStrength 0.8 · clamp 9 → 1', cs.setShadowStrength(0.8) === 0.8 && cs.setShadowStrength(9) === 1);
  check('cloud setCloudHeight 40 · clamp 999 → 120', cs.setCloudHeight(40) === 40 && cs.setCloudHeight(999) === 120);
  check('cloud setScatterStrength 1.2 · clamp 9 → 2', cs.setScatterStrength(1.2) === 1.2 && cs.setScatterStrength(9) === 2);
  check('cloud setScatterPower 8 · clamp 99 → 24', cs.setScatterPower(8) === 8 && cs.setScatterPower(99) === 24);
  check('cloud setScatterDensity 0.02 · clamp 1 → 0.05', cs.setScatterDensity(0.02) === 0.02 && cs.setScatterDensity(1) === 0.05);
  const sdRes = cs.setSunDir([0, 1, 0]);
  check('cloud setSunDir normalizes', sdRes && near(sdRes[1], 1) && cs.uniforms.uCloudSunDir.value.y === 1);
  check('cloud setSunDir invalid ignored (zero / below horizon)', cs.setSunDir([0, 0, 0]) === null && cs.setSunDir([1, -0.5, 0]) === null && cs.uniforms.uCloudSunDir.value.y === 1);
  const wRes = cs.setWind({ angle: 90, speed: 1.5, scale: 0.05 });
  check('cloud setWind angle 90 → dir [0,1] & speed/scale', near(wRes[0], 0, 1e-6) && near(wRes[1], 1, 1e-6) && wRes[2] === 1.5 && wRes[3] === 0.05);
  cs.setColors({ shadowTint: '#ff0000', scatterColor: '#0000ff' });
  check('cloud setColors linear', near(cs.uniforms.uCloudShadowTint.value.r, 1, 1e-6) && near(cs.uniforms.uCloudShadowTint.value.g, 0, 1e-6) && near(cs.uniforms.uCloudScatterColor.value.b, 1, 1e-6));
  cs.setEnabled(false);
  check('cloud setEnabled false → uniform 0 · true → 1', cs.uniforms.uCloudEnabled.value === 0 && cs.setEnabled(true) === true && cs.uniforms.uCloudEnabled.value === 1);
  check('cloud update clamps dt 0.5 → 0.25 & accumulates uCloudTime', cs.update(0.5) === 0.25 && cs.update(0.1) === 0.35 && cs.uniforms.uCloudTime.value === 0.35);
  check('cloud update invalid ignored · seek t', cs.update(NaN) === 0.35 && cs.seek(2.0) === 2.0 && cs.uniforms.uCloudTime.value === 2.0);
  const ownedMat = cs.createMaterial({ color: 0x8899aa, roughness: 0.8 });
  check('cloud createMaterial → patched MeshStandardMaterial', ownedMat.isMeshStandardMaterial === true && String(ownedMat.customProgramCacheKey()).indexOf('v49_cloud_shadow_scatter_v1') >= 0);
  throwsType(() => cs.createMaterial({ bogus: 1 }), TypeError, 'cloud createMaterial unknown key throws');
  const rep = cs.dispose();
  check('cloud dispose report: materials 4 · textures 0 · halfFloat false · errors 0', rep.disposed === true && rep.materials === 4 && rep.textures === 0 && rep.halfFloatUsed === false && rep.drawCallsAdded === 0 && rep.errors === 0);
  check('cloud dispose idempotent', cs.dispose() === rep && cs.getState().disposed === true);
  check('cloud after dispose: attach 0 · createMaterial null', cs.attach(mat) === 0 && cs.createMaterial() === null);
}

/* ════════════════════ 3. ② WeatherSurfaceModulatorV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeWeatherOptions('x'), TypeError, 'wsm opts: non-object throws');
throwsType(() => normalizeWeatherOptions({ bogus: 1 }), TypeError, 'wsm opts: unknown key throws');
throwsType(() => normalizeWeatherOptions({ weather: 'snow' }), RangeError, 'wsm opts: unknown weather throws');
throwsType(() => normalizeWeatherOptions({ blendTime: -1 }), RangeError, 'wsm opts: blendTime range');
throwsType(() => normalizeWeatherOptions({ wetRoughDrop: NaN }), TypeError, 'wsm opts: wetRoughDrop NaN');
throwsType(() => normalizeWeatherOptions({ frostEdgeLo: 0.8, frostEdgeHi: 0.6 }), RangeError, 'wsm opts: frostEdgeHi must exceed Lo');
throwsType(() => normalizeWeatherOptions({ sheenColor: 'blue' }), TypeError, 'wsm opts: sheenColor hex');
throwsType(() => normalizeWeatherOptions({ seed: 2.5 }), TypeError, 'wsm opts: seed int');
throwsType(() => normalizeWeatherOptions({ name: '' }), TypeError, 'wsm opts: empty name');
{
  const o = normalizeWeatherOptions({ weather: 'rain', blendTime: 0.5, sheenStrength: 1.1, frostAmount: 0.5, seed: 3 });
  check('wsm opts: frozen & values', Object.isFrozen(o) && o.weather === 'rain' && o.blendTime === 0.5 && o.sheenStrength === 1.1 && o.frostAmount === 0.5 && o.seed === 3);
  check('wsm presets: clear/rain/storm/freeze expected', WSM_PRESETS.clear.wetness === 0 && WSM_PRESETS.rain.wetness === 0.85 && WSM_PRESETS.rain.sheen === 0.85
    && WSM_PRESETS.storm.wetness === 1 && WSM_PRESETS.freeze.frost === 1 && WSM_PRESETS.freeze.wetness === 0.15);
  const tgt = weatherStateTargetCPU('storm');
  check('wsm state target: storm frozen {1,0,1} · unknown null', tgt && Object.isFrozen(tgt) && tgt.wetness === 1 && tgt.frost === 0 && tgt.sheen === 1 && weatherStateTargetCPU('snow') === null);
  const b0 = wsmBlendCPU({ wetness: 0, frost: 0, sheen: 0 }, WSM_PRESETS.rain, 1.3, 1.3);
  check('wsm blend: dt = blendTime → exact target', near(b0.wetness, 0.85) && near(b0.sheen, 0.85) && b0.frost === 0);
  const bHalf = wsmBlendCPU({ wetness: 0, frost: 0, sheen: 0 }, WSM_PRESETS.rain, 0.65, 1.3);
  check('wsm blend: half time → midpoint', near(bHalf.wetness, 0.425, 1e-9) && near(bHalf.sheen, 0.425, 1e-9));
  const bSnap = wsmBlendCPU({ wetness: 0, frost: 0, sheen: 0 }, WSM_PRESETS.freeze, 0.01, 0);
  check('wsm blend: blendTime 0 → immediate snap', bSnap.frost === 1 && bSnap.wetness === 0.15);

  const up = [0, 1, 0]; const down = [0, -1, 0];
  const rainState = { wetness: 0.85, frost: 0, sheen: 0.85 * WSM_DEFAULTS.sheenStrength };
  const freezeState = { wetness: 0.15, frost: 1, sheen: 0.35 * WSM_DEFAULTS.sheenStrength };
  const clearState = { wetness: 0, frost: 0, sheen: 0 };
  check('wsm frost mask: freeze up-facing > 0 · down-facing 0 · clear 0', wsmFrostMaskCPU([1, 0, 1], up, freezeState, {}) > 0.05 && wsmFrostMaskCPU([1, 0, 1], down, freezeState, {}) === 0 && wsmFrostMaskCPU([1, 0, 1], up, clearState, {}) === 0);
  const roughRain = wsmRoughnessCPU(0.9, [0, 0, 0], up, rainState, {});
  check('wsm roughness: rain lowers 0.9 → 0.9·(1−0.62·0.85)', near(roughRain, 0.9 * (1 - 0.62 * 0.85), 1e-9) && roughRain < 0.5);
  check('wsm roughness: storm wetness 1 → 0.9·(1−0.62) = 0.342', near(wsmRoughnessCPU(0.9, [0, 0, 0], up, { wetness: 1, frost: 0, sheen: 1 }, {}), 0.9 * 0.38, 1e-9));
  check('wsm roughness: clear unchanged · disabled unchanged', wsmRoughnessCPU(0.9, [0, 0, 0], up, clearState, {}) === 0.9 && wsmRoughnessCPU(0.9, [0, 0, 0], up, { ...rainState, enabled: false }, {}) === 0.9);
  const roughFreeze = wsmRoughnessCPU(0.9, [1, 0, 1], up, freezeState, {});
  check('wsm roughness: freeze frost raises roughness toward frostRough', roughFreeze > 0.9 * (1 - 0.62 * 0.15));
  const albBase = [0.5, 0.5, 0.5];
  const albRain = wsmAlbedoCPU(albBase, [0, 0, 0], up, rainState, {});
  check('wsm albedo: rain darkens (0.5·(1−0.34·0.85)) & cooler blue', albRain[0] < 0.4 && near(albRain[1], 0.5 * (1 - 0.34 * 0.85) * (1 - 0.02 * 0.85), 1e-6) && albRain[2] > albRain[0]);
  check('wsm albedo: clear unchanged · disabled unchanged', near(wsmAlbedoCPU(albBase, [0, 0, 0], up, clearState, {})[0], 0.5) && near(wsmAlbedoCPU(albBase, [0, 0, 0], up, { ...rainState, enabled: false }, {})[0], 0.5));
  const albFreeze = wsmAlbedoCPU(albBase, [1, 0, 1], up, freezeState, {});
  check('wsm albedo: freeze blends pale frost (blue > base)', albFreeze[2] > 0.5 && albFreeze[2] > albFreeze[0]);
  const sheenGraze = wsmSheenCPU(up, [0, 0, 0], [10, 0.4, 0], rainState, {});
  const sheenOver = wsmSheenCPU(up, [0, 0, 0], [0, 10, 0], rainState, {});
  check('wsm sheen: grazing angle bright · overhead 0 · clear 0', sheenGraze[2] > 0.05 && sheenOver[2] === 0 && wsmSheenCPU(up, [0, 0, 0], [10, 0.4, 0], clearState, {})[2] === 0);
  check('wsm sheen: blue-white sheenColor tint (b > r)', sheenGraze[2] > sheenGraze[0]);
  const sheenT2 = wsmSheenCPU(up, [0, 0, 0], [10, 0.4, 0], { ...rainState, time: 2.5 }, {});
  check('wsm sheen: time-varying wet glint', Math.abs(sheenT2[2] - sheenGraze[2]) > 1e-5);
  const appRain = wsmApplyCPU(albBase, [0, 0, 0], up, [10, 0.4, 0], rainState, {});
  check('wsm apply: albedo + sheen add up', near(appRain[2], albRain[2] + sheenGraze[2], 1e-9));
  const appClear = wsmApplyCPU(albBase, [0, 0, 0], up, [10, 0.4, 0], clearState, {});
  check('wsm apply: clear = base', near(appClear[0], 0.5) && near(appClear[1], 0.5) && near(appClear[2], 0.5));
}

/* ── r147 ShaderChunk 주입 ── */
{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vOut = injectWeatherVertex(vSrc);
  check('wsm inject vertex: world + normal varyings', vOut.indexOf('varying vec3 v49WsmWorld;') >= 0 && vOut.indexOf('varying vec3 v49WsmNormal;') >= 0 && vOut.indexOf('v49WsmWorld = (modelMatrix * v49WsmWP).xyz;') >= 0 && vOut.indexOf('v49WsmNormal = normalize(mat3(modelMatrix) * v49WsmON);') >= 0);
  check('wsm inject vertex: instancing branch + order', vOut.indexOf('instanceMatrix * v49WsmWP') >= 0 && vOut.indexOf('mat3(instanceMatrix)') >= 0 && vOut.indexOf('#include <common>') < vOut.indexOf('v49WsmNormal =') && vOut.indexOf('#include <beginnormal_vertex>') < vOut.indexOf('v49WsmNormal =') && vOut.indexOf('v49WsmNormal =') < vOut.indexOf('#include <project_vertex>') && vOut.indexOf('#include <project_vertex>') < vOut.indexOf('v49WsmWorld ='));
  check('wsm inject vertex: idempotent', injectWeatherVertex(vOut) === vOut);
  const fOut = injectWeatherFragment(fSrc);
  check('wsm inject fragment: uniforms + functions', ['uniform vec4 uWsmState;', 'uniform vec4 uWsmParams;', 'uniform vec4 uWsmFrost;', 'uniform vec3 uWsmSheenColor;', 'uniform vec3 uWsmFrostColor;', 'uniform float uWsmTime;', 'vec3 v49WsmApplyAlbedo(vec3 albedo, vec3 wp, vec3 wn)', 'float v49WsmRoughness(float rough, vec3 wp, vec3 wn)', 'vec3 v49WsmSheen(vec3 wn, vec3 wp, vec3 camPos)', 'float v49WsmFrostMask(vec3 wp, vec3 wn)'].every((s) => fOut.indexOf(s) >= 0));
  check('wsm inject fragment: albedo after map · roughness after roughnessmap · sheen after output', fOut.indexOf('diffuseColor.rgb = v49WsmApplyAlbedo(') > fOut.indexOf('#include <map_fragment>') && fOut.indexOf('roughnessFactor = v49WsmRoughness(') > fOut.indexOf('#include <roughnessmap_fragment>') && fOut.indexOf('gl_FragColor.rgb += v49WsmSheen(') > fOut.indexOf('#include <output_fragment>'));
  check('wsm inject fragment: sheen before tonemapping · order map < rough < output', fOut.indexOf('gl_FragColor.rgb += v49WsmSheen(') < fOut.indexOf('#include <tonemapping_fragment>') && fOut.indexOf('#include <map_fragment>') < fOut.indexOf('#include <roughnessmap_fragment>') && fOut.indexOf('#include <roughnessmap_fragment>') < fOut.indexOf('#include <output_fragment>'));
  check('wsm inject fragment: idempotent · no texture sampler', injectWeatherFragment(fOut) === fOut && !/uniform\s+sampler/.test(WSM_SHADER_SOURCES.fragmentPars));
  throwsType(() => injectWeatherVertex('void main(){}'), Error, 'wsm inject vertex: missing anchors throws');
  throwsType(() => injectWeatherVertex(null), TypeError, 'wsm inject vertex: non-string throws');
  throwsType(() => injectWeatherFragment('#include <common>\nvoid main(){}'), Error, 'wsm inject fragment: missing map anchor throws');
  throwsType(() => injectWeatherFragment('#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\nvoid main(){}'), Error, 'wsm inject fragment: missing output anchor throws');
  throwsType(() => injectWeatherFragment(42), TypeError, 'wsm inject fragment: non-string throws');
}

/* ── 실 r147 createWeatherSurfaceModulator ── */
throwsType(() => createWeatherSurfaceModulator(null), TypeError, 'wsm create: null THREE throws');
throwsType(() => createWeatherSurfaceModulator({}), TypeError, 'wsm create: THREE without Color throws');
{
  const wsm = createWeatherSurfaceModulator(THREE, { weather: 'clear' });
  check('wsm default state clear', wsm.getState().weather === 'clear' && wsm.getState().wetness === 0 && wsm.getState().frost === 0 && wsm.getState().sheenEffective === 0 && wsm.getState().enabled === true);
  check('wsm uniforms defaults', wsm.uniforms.uWsmState.value.w === 1 && wsm.uniforms.uWsmParams.value.x === 0.62 && wsm.uniforms.uWsmParams.value.y === 0.88 && wsm.uniforms.uWsmParams.value.z === 0.34 && wsm.uniforms.uWsmParams.value.w === 3.2
    && wsm.uniforms.uWsmFrost.value.x === 0.35 && wsm.uniforms.uWsmFrost.value.y === 0.8 && wsm.uniforms.uWsmFrost.value.z === 0.78 && wsm.uniforms.uWsmFrost.value.w === 0.55);
  check('wsm stats: 0 drawcalls · 0 textures · no half float · frozen', Object.isFrozen(wsm.stats) && wsm.stats.drawCallsAdded === 0 && wsm.stats.textures === 0 && wsm.stats.halfFloatUsed === false);

  const mat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  const origOB = mat.onBeforeCompile;
  const origKey = mat.customProgramCacheKey;
  const v0 = mat.version;
  check('wsm attach(mesh) → 1', wsm.attach(mesh) === 1);
  check('wsm attach: hook replaced · cache key marker · needsUpdate', mat.onBeforeCompile !== origOB && String(mat.customProgramCacheKey()).indexOf('v49_weather_surface_v1') >= 0 && mat.version > v0);
  check('wsm attach: double attach idempotent (0)', wsm.attach(mesh) === 0 && wsm.getState().attached === 1);
  const shader = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader);
  check('wsm compile: vertex/fragment patched · 7 uniforms bound', shader.vertexShader.indexOf('varying vec3 v49WsmWorld;') >= 0 && shader.fragmentShader.indexOf('float v49WsmRoughness(') >= 0 && WSM_UNIFORM_NAMES.every((k) => shader.uniforms[k] === wsm.uniforms[k]));
  check('wsm compile: count 1 · re-compile same shader not counted', wsm.getState().compiled === 1 && (mat.onBeforeCompile(shader), wsm.getState().compiled === 1));

  // 전이 — setWeather → update 보간
  check('wsm setWeather(rain) → target rain · invalid ignored', wsm.setWeather('rain') === 'rain' && wsm.getState().weather === 'rain' && wsm.getState().target.wetness === 0.85 && wsm.setWeather('bogus') === 'rain' && wsm.getState().weather === 'rain');
  wsm.update(0.25);
  const after1 = wsm.getState();
  check('wsm update: 0.25s → wetness 0.85·(0.25/1.3)', near(after1.wetness, 0.85 * (0.25 / 1.3), 1e-9) && near(wsm.uniforms.uWsmState.value.x, after1.wetness, 1e-9) && near(wsm.uniforms.uWsmTime.value, 0.25, 1e-9));
  check('wsm update clamps dt 0.5 → 0.25 & accumulates time', wsm.update(0.5) === 0.5 && wsm.update(NaN) === 0.5);
  for (let i = 0; i < 20; i += 1) wsm.update(0.25);
  check('wsm transition converges to rain target (wet 0.85, sheenEffective 0.85·0.85)', near(wsm.getState().wetness, 0.85, 1e-6) && near(wsm.getState().sheenEffective, 0.85 * 0.85, 1e-6) && wsm.getState().frost === 0);
  check('wsm snapWeather(freeze) immediate', wsm.snapWeather('freeze') === 'freeze' && wsm.getState().frost === 1 && wsm.getState().wetness === 0.15 && wsm.uniforms.uWsmState.value.y === 1);
  check('wsm snapWeather invalid ignored', wsm.snapWeather('nope') === 'freeze' && wsm.getState().weather === 'freeze');
  // 세터
  check('wsm setBlendTime 0.4 · clamp 99 → 10', wsm.setBlendTime(0.4) === 0.4 && wsm.setBlendTime(99) === 10);
  wsm.setBlendTime(0.4);
  check('wsm setSheenStrength clamp 99 → 2 · effective recomputed', wsm.setSheenStrength(99) === 2 && near(wsm.uniforms.uWsmState.value.z, 0.35 * 2 > 1 ? 1 : 0.7, 1e-6) && wsm.setSheenStrength('x') === 2);
  wsm.setSheenStrength(0.85);
  check('wsm setSheenPower clamp 99 → 12', wsm.setSheenPower(4) === 4 && wsm.setSheenPower(99) === 12 && wsm.uniforms.uWsmParams.value.w === 12);
  check('wsm setFrostAmount · clamp 9 → 1', wsm.setFrostAmount(0.6) === 0.6 && wsm.setFrostAmount(9) === 1);
  check('wsm setWetRoughDrop · setFrostRough · setWetDarken', wsm.setWetRoughDrop(0.5) === 0.5 && wsm.setFrostRough(0.7) === 0.7 && wsm.setWetDarken(0.2) === 0.2);
  const edge = wsm.setFrostEdge(0.2, 0.7);
  check('wsm setFrostEdge valid → [0.2, 0.7] · invalid hi<=lo ignored', edge[0] === 0.2 && edge[1] === 0.7 && wsm.setFrostEdge(0.9, 0.1)[0] === 0.2 && wsm.setFrostEdge(0.9, 0.1)[1] === 0.7);
  check('wsm setNoiseScale 1.2', wsm.setNoiseScale(1.2) === 1.2 && wsm.uniforms.uWsmFrost.value.w === 1.2);
  wsm.setColors({ sheenColor: '#ff0000', frostColor: '#00ff00' });
  check('wsm setColors linear', near(wsm.uniforms.uWsmSheenColor.value.r, 1, 1e-6) && near(wsm.uniforms.uWsmSheenColor.value.g, 0, 1e-6) && near(wsm.uniforms.uWsmFrostColor.value.g, 1, 1e-6));
  check('wsm setEnabled false → uniform 0 · state false · true → 1', wsm.setEnabled(false) === false && wsm.uniforms.uWsmState.value.w === 0 && wsm.getState().enabled === false && wsm.setEnabled(true) === true && wsm.uniforms.uWsmState.value.w === 1);
  check('wsm seek(2) sets time', wsm.seek(2) === 2 && wsm.uniforms.uWsmTime.value === 2);
  const owned = wsm.createMaterial({ color: 0x8899aa, roughness: 0.8 });
  check('wsm createMaterial patched', owned.isMeshStandardMaterial === true && String(owned.customProgramCacheKey()).indexOf('v49_weather_surface_v1') >= 0);
  throwsType(() => wsm.createMaterial({ bogus: 1 }), TypeError, 'wsm createMaterial unknown key throws');
  const rep = wsm.dispose();
  check('wsm dispose report: materials 2 · textures 0 · halfFloat false · errors 0', rep.disposed === true && rep.materials === 2 && rep.textures === 0 && rep.halfFloatUsed === false && rep.drawCallsAdded === 0 && rep.errors === 0);
  check('wsm dispose idempotent & post-dispose attach 0', wsm.dispose() === rep && wsm.attach(mat) === 0 && wsm.getState().disposed === true);
}

/* ════════════════════ 4. ③ BossTelegraph3DV49 — 옵션·프레임·형상 ════════════════════ */
throwsType(() => normalizeBossTelegraphOptions('x'), TypeError, 'tele opts: non-object throws');
throwsType(() => normalizeBossTelegraphOptions({ bogus: 1 }), TypeError, 'tele opts: unknown key throws');
throwsType(() => normalizeBossTelegraphOptions({ parent: {} }), TypeError, 'tele opts: parent must be Object3D');
throwsType(() => normalizeBossTelegraphOptions({ seed: 1.5 }), TypeError, 'tele opts: seed int');
throwsType(() => normalizeBossTelegraphOptions({ intensityScale: 99 }), RangeError, 'tele opts: intensityScale range');
throwsType(() => normalizeBossTelegraphOptions({ name: '' }), TypeError, 'tele opts: empty name');
throwsType(() => normalizeTelegraphParams('nope', {}), RangeError, 'tele params: unknown id');
throwsType(() => normalizeTelegraphParams('fan_breath', 'x'), TypeError, 'tele params: non-object');
throwsType(() => normalizeTelegraphParams('fan_breath', { bogus: 1 }), TypeError, 'tele params: unknown key');
throwsType(() => normalizeTelegraphParams('fan_breath', { radius: 99 }), RangeError, 'tele params: radius range');
throwsType(() => normalizeTelegraphParams('donut_ring', { innerRatio: 0.01 }), RangeError, 'tele params: innerRatio range');
throwsType(() => normalizeTelegraphParams('charge_lane', { width: NaN }), TypeError, 'tele params: width NaN');
throwsType(() => normalizeTelegraphParams('charge_lane', { radius: 5 }), TypeError, 'tele params: kind-specific key rejected');
{
  const o = normalizeBossTelegraphOptions({ seed: 7, intensityScale: 1.2, radiusScale: 1.1 });
  check('tele opts: frozen & values', Object.isFrozen(o) && o.seed === 7 && o.intensityScale === 1.2 && o.radiusScale === 1.1 && o.parent === null);
  const pr = normalizeTelegraphParams('fan_breath', { radius: 9, spreadDeg: 90, facing: 45, x: 1, z: -2, intensity: 1.4 });
  check('tele params: frozen & kind defaults filled', Object.isFrozen(pr) && pr.radius === 9 && pr.spreadDeg === 90 && pr.facing === 45 && pr.x === 1 && pr.z === -2 && pr.y === TELEGRAPH_DEFS.fan_breath.height && pr.duration === 2.1 && pr.chargeRatio === 0.62 && pr.intensity === 1.4 && pr.x !== undefined && !('outerRadius' in pr));
  const prD = normalizeTelegraphParams('donut_ring', {});
  check('tele params: donut defaults', prD.outerRadius === 8 && prD.innerRatio === 0.46 && prD.duration === 2.6 && prD.chargeRatio === 0.68);
  const prL = normalizeTelegraphParams('charge_lane', {});
  check('tele params: lane defaults', prL.length === 12 && prL.width === 2.4 && prL.duration === 1.9 && prL.chargeRatio === 0.58);

  // ── telegraphFrameCPU ──
  check('tele frame: unknown → null', telegraphFrameCPU('nope', 0, {}) === null);
  const fD = TELEGRAPH_DEFS.fan_breath.duration; const cD = TELEGRAPH_DEFS.fan_breath.chargeRatio;
  const f0 = telegraphFrameCPU('fan_breath', 0, {});
  const fEndCharge = telegraphFrameCPU('fan_breath', fD * cD, {});
  const fMidDet = telegraphFrameCPU('fan_breath', fD * cD + fD * (1 - cD) * 0.5, {});
  const fDone = telegraphFrameCPU('fan_breath', fD, {});
  const fOver = telegraphFrameCPU('fan_breath', fD + 5, {});
  check('tele frame: t=0 → telegraph · charge 0 · warning 1 · active', f0.phase === 'telegraph' && f0.charge === 0 && f0.flash === 0 && f0.warning === 1 && f0.active === true && f0.progress === 0);
  check('tele frame: charge end → charge 1 · flash 0 · still telegraph', fEndCharge.phase === 'telegraph' && near(fEndCharge.charge, 1, 1e-9) && fEndCharge.flash === 0 && fEndCharge.warning === 1 && fEndCharge.active === true);
  check('tele frame: detonate mid → flash 0.5^1.6 · warning 0 · phase detonate', fMidDet.phase === 'detonate' && near(fMidDet.flash, Math.pow(0.5, 1.6), 1e-6) && fMidDet.warning === 0 && near(fMidDet.charge, 1) && fMidDet.active === true);
  check('tele frame: at duration → done · inactive · flash 0', fDone.phase === 'done' && fDone.active === false && fDone.flash === 0 && fDone.progress === 1 && fOver.active === false && fOver.time === fD);
  check('tele frame: NaN t → time 0', telegraphFrameCPU('fan_breath', NaN, {}).time === 0);
  const fCustom = telegraphFrameCPU('donut_ring', 1, { duration: 4, chargeRatio: 0.5 });
  check('tele frame: custom duration/chargeRatio', fCustom.duration === 4 && near(fCustom.charge, 0.5, 1e-9) && fCustom.phase === 'telegraph');

  // ── telegraphShapeCPU ──
  check('tele shape: unknown → null', telegraphShapeCPU('nope', 0, 0, 0.5, {}) === null);
  const fanA = telegraphShapeCPU('fan_breath', 0, 0.5, 0.5, { spreadDeg: 90 });
  const fanOutAng = telegraphShapeCPU('fan_breath', 0.9, 0.1, 0.5, { spreadDeg: 90 });
  const fanOutR = telegraphShapeCPU('fan_breath', 0, 1.2, 0.5, { spreadDeg: 90 });
  const fanHole = telegraphShapeCPU('fan_breath', 0, 0.02, 0.5, { spreadDeg: 90 });
  const fanNotFilled = telegraphShapeCPU('fan_breath', 0, 0.8, 0.5, { spreadDeg: 90 });
  const fanRimEdge = telegraphShapeCPU('fan_breath', 0.6 * Math.sin(44.5 * DEG), 0.6 * Math.cos(44.5 * DEG), 0.5, { spreadDeg: 90 });
  const fanFront = telegraphShapeCPU('fan_breath', 0, 0.52, 0.5, { spreadDeg: 90 });
  check('fan shape: center-forward inside & filled at charge 0.5', fanA.inside === true && fanA.filled === true && near(fanA.fill, 0.06 + 0.94 * 0.5, 1e-9));
  check('fan shape: outside angle · outside radius · inner hole excluded', fanOutAng.inside === false && fanOutR.inside === false && fanHole.inside === false);
  check('fan shape: beyond fill radius not filled · front ring & angle rim detected', fanNotFilled.inside === true && fanNotFilled.filled === false && fanFront.front === true && fanRimEdge.rim === true);
  check('fan shape: spread 90° half-angle boundary at r 0.5', telegraphShapeCPU('fan_breath', 0.5 * Math.sin(44 * DEG), 0.5 * Math.cos(44 * DEG), 0, { spreadDeg: 90 }).inside === true
    && telegraphShapeCPU('fan_breath', 0.5 * Math.sin(47 * DEG), 0.5 * Math.cos(47 * DEG), 0, { spreadDeg: 90 }).inside === false);

  const dSafe = telegraphShapeCPU('donut_ring', 0, 0.2, 1, { innerRatio: 0.46 });
  const dRing0 = telegraphShapeCPU('donut_ring', 0, 0.6, 0, { innerRatio: 0.46 });
  const dRingHalf = telegraphShapeCPU('donut_ring', 0, 0.6, 0.5, { innerRatio: 0.46 });
  const dOut = telegraphShapeCPU('donut_ring', 0, 1.2, 1, { innerRatio: 0.46 });
  const dRim = telegraphShapeCPU('donut_ring', 0, 0.46, 0.2, { innerRatio: 0.46 });
  check('donut shape: inner safe zone not inside · outer beyond excluded', dSafe.inside === false && dSafe.safe === true && dOut.inside === false && dOut.safe === false);
  check('donut shape: ring inside · gauge fills inward→outward (0.5 fillR .73)', dRing0.inside === true && dRing0.filled === false && dRingHalf.filled === true && near(dRingHalf.fill, 0.73, 1e-9) && dRim.rim === true);

  const lIn = telegraphShapeCPU('charge_lane', 0.2, 0.5, 0.6, { length: 12 });
  const lFill = telegraphShapeCPU('charge_lane', 0.2, 0.5, 0.8, { length: 12 });
  const lBorder = telegraphShapeCPU('charge_lane', 0.95, 0, 0.5, { length: 12 });
  const lOut = telegraphShapeCPU('charge_lane', 1.2, 0, 0.5, { length: 12 });
  const lChev = telegraphShapeCPU('charge_lane', 0, 0.25, 0.5, { length: 12 });
  const lFront = telegraphShapeCPU('charge_lane', 0, 0.6, 0.8, { length: 12 });
  check('lane shape: inside · gauge fillY = -1+2c (c .6 → .2, .8 → .6)', lIn.inside === true && lIn.filled === false && lFill.filled === true && near(lFill.fill, 0.6, 1e-9));
  check('lane shape: border · outside · chevron band detected · front bar', lBorder.border === true && lOut.inside === false && lChev.chevron === true && lFront.front === true);

  check('tele shader sources wired', TELEGRAPH_SHADER_SOURCES.vertex === TELEGRAPH_VERTEX_SHADER && TELEGRAPH_SHADER_SOURCES.fanFragment === FAN_FRAGMENT_SHADER && TELEGRAPH_SHADER_SOURCES.donutFragment === DONUT_FRAGMENT_SHADER && TELEGRAPH_SHADER_SOURCES.laneFragment === LANE_FRAGMENT_SHADER);
  check('fan shader: sector · radial charge gauge · detonation shock', FAN_FRAGMENT_SHADER.indexOf('atan(p.x, p.y)') >= 0 && FAN_FRAGMENT_SHADER.indexOf('float fillR = mix(innerR, 1.0, uCharge);') >= 0 && FAN_FRAGMENT_SHADER.indexOf('float shockR = mix(0.18, 1.05, 1.0 - uFlash);') >= 0 && FAN_FRAGMENT_SHADER.indexOf('uShapeA.x') >= 0);
  check('donut shader: safe inner · ring gauge · shock ring', DONUT_FRAGMENT_SHADER.indexOf('float safeMask =') >= 0 && DONUT_FRAGMENT_SHADER.indexOf('float fillR = mix(inner, 1.0, uCharge);') >= 0 && DONUT_FRAGMENT_SHADER.indexOf('float shockR = mix(inner, 1.18, 1.0 - uFlash);') >= 0 && DONUT_FRAGMENT_SHADER.indexOf('swirl') >= 0);
  check('lane shader: chevron arrows · lengthwise gauge · flame trail', LANE_FRAGMENT_SHADER.indexOf('float chev =') >= 0 && LANE_FRAGMENT_SHADER.indexOf('float fillY = mix(-1.0, 1.0, uCharge);') >= 0 && LANE_FRAGMENT_SHADER.indexOf('float trail =') >= 0 && LANE_FRAGMENT_SHADER.indexOf('float det = uFlash * edge;') >= 0);
  check('telegraph vertex: local plane coords (+y forward after rotateX −90°)', TELEGRAPH_VERTEX_SHADER.indexOf('v49TgLocal = vec2(position.x, -position.z) * 2.0;') >= 0 && TELEGRAPH_VERTEX_SHADER.indexOf('gl_Position') >= 0);
}

/* ── 실 r147 createBossTelegraph3D ── */
throwsType(() => createBossTelegraph3D(null), TypeError, 'tele create: null THREE throws');
throwsType(() => createBossTelegraph3D({}), TypeError, 'tele create: THREE without Group throws');
{
  const parent = new THREE.Group();
  const tele = createBossTelegraph3D(THREE, { parent, seed: 7 });
  check('tele group attached to parent · 3 meshes', parent.children.length === 1 && tele.group.children.length === 3 && tele.group.parent === parent);
  const fan = tele.skills.fan_breath; const donut = tele.skills.donut_ring; const lane = tele.skills.charge_lane;
  check('tele meshes hidden initially · ShaderMaterial Additive', [fan, donut, lane].every((s) => s.mesh.visible === false && s.material.isShaderMaterial === true && s.material.transparent === true && s.material.depthWrite === false && s.material.blending === THREE.AdditiveBlending && s.material.side === THREE.DoubleSide));
  check('tele materials use exported shaders', fan.material.fragmentShader === FAN_FRAGMENT_SHADER && donut.material.fragmentShader === DONUT_FRAGMENT_SHADER && lane.material.fragmentShader === LANE_FRAGMENT_SHADER && fan.material.vertexShader === TELEGRAPH_VERTEX_SHADER);
  check('tele uniforms present · linear colors', [fan, donut, lane].every((s) => ['uTime', 'uProgress', 'uCharge', 'uFlash', 'uIntensity', 'uSeed', 'uShapeA', 'uShapeB', 'uColorA', 'uColorB', 'uColorC'].every((k) => s.uniforms[k] && s.uniforms[k].value !== undefined)) && near(fan.uniforms.uColorA.value.r, hexLin('#ffb347')[0], 1e-6) && near(donut.uniforms.uColorC.value.b, hexLin('#5fd4ff')[2], 1e-6));
  check('tele meshes: PlaneGeometry(1,1) rotated flat · [-0.5,0.5]² · y=0', (() => { const g = fan.geometry; g.computeBoundingBox(); const bb = g.boundingBox; return g.type === 'PlaneGeometry' && g.getAttribute('position').count === 4 && near(bb.min.y, 0) && near(bb.max.y, 0) && near(bb.min.x, -0.5) && near(bb.max.x, 0.5) && near(bb.min.z, -0.5) && near(bb.max.z, 0.5); })());
  check('tele geometries/materials distinct', fan.geometry !== donut.geometry && donut.geometry !== lane.geometry && fan.material !== donut.material);
  check('tele stats: 3 telegraphs · 3 geo · 3 mat · 0 textures · active 0', tele.stats.telegraphs === 3 && tele.stats.geometries === 3 && tele.stats.materials === 3 && tele.stats.textures === 0 && tele.stats.active === 0 && Object.isFrozen(tele.stats));

  check('tele play unknown → false', tele.play('nope') === false);
  check('tele play fan → true · active 1 · visible', tele.play('fan_breath', { x: 1, y: 0.08, z: -2, facing: 90, radius: 5, spreadDeg: 80, intensity: 1.4, duration: 2.0, chargeRatio: 0.5 }) === true && tele.getActive().length === 1 && fan.mesh.visible === true && fan.active === true);
  check('fan transform: pos · facing rotation.y = −90° · scale 2R', fan.mesh.position.x === 1 && fan.mesh.position.y === 0.08 && fan.mesh.position.z === -2 && near(fan.mesh.rotation.y, -90 * DEG, 1e-9) && fan.mesh.scale.x === 10 && fan.mesh.scale.y === 1 && fan.mesh.scale.z === 10);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(fan.mesh.quaternion);
  check('fan facing 90° → forward +X (local +y forward convention)', near(fwd.x, 1, 1e-6) && near(fwd.y, 0, 1e-6) && near(fwd.z, 0, 1e-6));
  check('fan uniforms: half angle · inner frac · intensity', near(fan.uniforms.uShapeA.value.x, 40 * DEG, 1e-9) && fan.uniforms.uShapeA.value.y === FAN_INNER_FRAC && fan.uniforms.uShapeB.value.x === 7 && fan.uniforms.uIntensity.value === 1.4 && fan.uniforms.uSeed.value === 7);
  check('tele play donut: scale 2·outerRadius · innerRatio', tele.play('donut_ring', { x: 0, y: 0.06, z: 0, outerRadius: 6, innerRatio: 0.5 }) === true && donut.mesh.scale.x === 12 && donut.mesh.scale.z === 12 && donut.uniforms.uShapeA.value.x === 0.5 && donut.uniforms.uShapeB.value.y === 3);
  check('tele play lane: scale (width, 1, length) · arrowCount', tele.play('charge_lane', { x: -2, y: 0.06, z: 1, length: 10, width: 2, facing: 0 }) === true && lane.mesh.scale.x === 2 && lane.mesh.scale.y === 1 && lane.mesh.scale.z === 10 && lane.uniforms.uShapeA.value.x === 5 && lane.uniforms.uShapeA.value.y === 0.9 && near(lane.mesh.rotation.y, 0));
  const fwd0 = new THREE.Vector3(0, 0, -1).applyQuaternion(lane.mesh.quaternion);
  check('lane facing 0 → forward −Z', near(fwd0.z, -1, 1e-6));
  // 클램프(런타임 무시/클램프)
  tele.play('fan_breath', { radius: 999, intensity: 99, facing: 9999, bogus: 'x' });
  const clampP = tele.getState().skills.fan_breath.params;
  check('tele play clamps runtime params & ignores unknown', clampP.radius === TELEGRAPH_RANGES.radius[1] && clampP.intensity === TELEGRAPH_RANGES.intensity[1] && clampP.facing === TELEGRAPH_RANGES.facing[1]);

  // update
  tele.stopAll();
  tele.play('fan_breath', { duration: 2.0, chargeRatio: 0.5 });
  tele.play('donut_ring', { duration: 2.0, chargeRatio: 0.5 });
  tele.play('charge_lane', { duration: 2.0, chargeRatio: 0.5 });
  const u1 = tele.update(1.0);
  check('tele update clamps dt 1.0 → 0.25 · updated 3 · active 3', u1.dt === 0.25 && u1.updated === 3 && u1.ended === 0 && u1.active === 3 && near(fan.time, 0.25));
  check('tele uniform progress/charge synced at 0.25s', near(fan.uniforms.uProgress.value, 0.125, 1e-9) && near(fan.uniforms.uCharge.value, 0.25, 1e-9) && fan.uniforms.uFlash.value === 0 && near(fan.uniforms.uTime.value, 0.25, 1e-9));
  tele.seek('fan_breath', 1.5);
  check('tele seek fan t=1.5 (charge end 1.0) → detonate · charge 1 · flash 0.5^1.6', near(fan.uniforms.uCharge.value, 1, 1e-9) && near(fan.uniforms.uFlash.value, Math.pow(0.5, 1.6), 1e-6) && near(fan.uniforms.uProgress.value, 0.75, 1e-9));
  // 자동 종료
  tele.stopAll();
  tele.play('fan_breath', { duration: 0.5, chargeRatio: 0.5 });
  tele.update(0.25);
  const endU = tele.update(0.25);
  check('tele update auto-finishes at duration · ended 1 · hidden', endU.ended === 1 && fan.active === false && fan.mesh.visible === false && tele.getActive().indexOf('fan_breath') < 0 && tele.getState().finished >= 1);
  check('tele seek to duration → inactive & hidden', (() => { tele.play('donut_ring', {}); const f = tele.seek('donut_ring', 2.6); return f && f.active === false && donut.mesh.visible === false && donut.active === false; })());
  check('tele seek invalid → null', tele.seek('nope', 0) === null && tele.seek('donut_ring', NaN) === null);
  tele.play('charge_lane', { x: 0, z: 0 });
  check('tele getFrame frozen with visible flag', Object.isFrozen(tele.getFrame('charge_lane')) && tele.getFrame('charge_lane').id === 'charge_lane' && tele.getFrame('charge_lane').active === true && tele.getFrame('charge_lane').visible === true);
  check('tele stop one & stopAll', (() => { tele.stopAll(); tele.play('donut_ring', {}); const a = tele.getActive().length === 1 && tele.stop('donut_ring') === true && tele.getActive().length === 0; tele.play('fan_breath', {}); tele.play('charge_lane', {}); return a && tele.stopAll() === 2 && tele.getActive().length === 0; })());
  check('tele stats drawCallsAdded = active count', (() => { tele.play('donut_ring', {}); const s = tele.getStats(); const ok = s.active === 1 && s.drawCallsAdded === 1 && s.textures === 0; tele.stopAll(); return ok; })());

  const rep = tele.dispose();
  check('tele dispose: 3 geo · 3 mat · parent removed · errors 0', rep.disposed === true && rep.geometries === 3 && rep.materials === 3 && rep.textures === 0 && rep.removedFromParent === 1 && rep.errors === 0 && parent.children.length === 0);
  check('tele dispose idempotent & post-dispose play false', tele.dispose() === rep && tele.play('fan_breath', {}) === false && tele.getState().disposed === true);
}

/* ════════════════════ 5. 통합 — 3대 기능 공존 ════════════════════ */
{
  const cs = createCloudShadowScatter(THREE, { coverage: 0.6, seed: 21 });
  const wsm = createWeatherSurfaceModulator(THREE, { weather: 'rain', seed: 21 });
  const tele = createBossTelegraph3D(THREE, { seed: 21 });
  const cloudMat = cs.createMaterial({ color: 0xc8c8c8 });
  const surfaceMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 });
  check('integration: cloud material patched · wsm attached · tele play', String(cloudMat.customProgramCacheKey()).indexOf('v49_cloud_shadow_scatter_v1') >= 0 && wsm.attach(surfaceMat) === 1 && tele.play('fan_breath', {}) === true);
  const shC = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  cloudMat.onBeforeCompile(shC);
  const shW = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  surfaceMat.onBeforeCompile(shW);
  check('integration: both onBeforeCompile patches compile cleanly', cs.getState().compiled === 1 && wsm.getState().compiled === 1 && shC.fragmentShader.indexOf('v49CloudApplyShadow(') >= 0 && shW.fragmentShader.indexOf('v49WsmRoughness(') >= 0);
  check('integration: shader patches report 0 added draw calls · tele 1', cs.getStats().drawCallsAdded === 0 && wsm.getStats().drawCallsAdded === 0 && tele.getStats().drawCallsAdded === 1);
  cs.update(0.016); wsm.update(0.016); tele.update(0.016);
  check('integration: all three update without throw', cs.getState().time === 0.016 && wsm.getState().time === 0.016 && tele.getState().skills.fan_breath.time === 0.016);
  const r1 = cs.dispose(); const r2 = wsm.dispose(); const r3 = tele.dispose();
  check('integration dispose reports clean', r1.errors === 0 && r2.errors === 0 && r3.errors === 0 && r1.disposed && r2.disposed && r3.disposed);
}

console.log('\nRESULT: ' + pass + ' PASS · ' + fail + ' FAIL');
if (fail > 0) process.exit(1);
