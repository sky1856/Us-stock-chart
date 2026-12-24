// test_darkchoco_v49_part9.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.7 (차기 9탄)
//   「실시간 지면 발자국 패임 · 피격 림 플래시 & 육각 에너지 쉴드 · 3D 횃불 불씨/연기 플룸」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part9.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · no WebGLRenderTarget/HalfFloatType)
//  · ① GroundTrailDeformV49 — 표면 프리셋 · CPU 미러(press/rim/색 배수) · 실제 r147 ShaderChunk 주입(멱등·앵커) ·
//       DataTexture 32×1 Float 링버퍼(addPoint/덮어쓰기/fade) · 실 onBeforeCompile(5 uniform · 훅 체이닝 · 캐시 키 · dispose)
//  · ② CombatShieldRimV49 — 림 플래시 감쇠/프레넬 미러 · 대상별 독립 레코드 · 실제 meshphysical_frag 주입 ·
//       육각 타일/리플/쉴드 조각 CPU 미러 · 실 ShaderMaterial 구·캡슐 · hitShield 로컬 방향 · setRippleAge · dispose
//  · ③ TorchPlume3DV49 — 옵션 fail-closed · LOD/flicker/smoke/ember CPU 미러 · 인스턴스드 속성 분포 ·
//       CustomBlending premultiplied · addTorch/move/intensity/remove · setLod/setWind · seek/update · dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  TRAIL_MAX_POINTS, TRAIL_SURFACES, TRAIL_DEFAULTS, TRAIL_RANGES, TRAIL_UNIFORM_NAMES, TRAIL_SHADER_SOURCES,
  injectTrailVertex, injectTrailFragment, normalizeTrailOptions, trailSampleCPU, trailApplyCPU,
  createGroundTrailDeform, GroundTrailDeformV49,
  SHIELD_SHAPES, RIM_DEFAULTS, RIM_RANGES, RIM_UNIFORM_NAMES, SHIELD_UNIFORM_NAMES, RIM_SHADER_SOURCES,
  SHIELD_VERTEX_SHADER, SHIELD_FRAGMENT_SHADER, SHIELD_SHADER_SOURCES,
  injectRimFragment, normalizeShieldOptions, normalizeRimOptions, rimFlashCPU, rimFresnelCPU, rimApplyCPU,
  shieldHexCPU, shieldRippleAmpCPU, shieldRippleCPU, shieldApplyCPU, createCombatShieldRim, CombatShieldRimV49,
  PLUME_KINDS, PLUME_DEFAULTS, PLUME_RANGES, PLUME_UNIFORM_NAMES, PLUME_VERTEX_SHADER, PLUME_FRAGMENT_SHADER, PLUME_SHADER_SOURCES,
  normalizePlumeOptions, validateTorchInput, plumeLodCPU, plumeFlickerCPU, plumeFlameCPU, plumeSmokeCPU, plumeEmberCPU,
  createTorchPlume3D, TorchPlume3DV49,
} from '../src/dungeon/darkchoco_trails_shield_plume_v49.js';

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
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_trails_shield_plume_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('no WebGLRenderTarget / HalfFloatType usage', !/WebGLRenderTarget/.test(SRC) && !/HalfFloatType/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_trails_shield_plume_v49' && MODULE_VERSION === '49.7.0');
check('default export carries all three builders', V49 && V49.createGroundTrailDeform === createGroundTrailDeform
  && V49.createCombatShieldRim === createCombatShieldRim && V49.createTorchPlume3D === createTorchPlume3D
  && V49.injectTrailVertex === injectTrailVertex && V49.injectRimFragment === injectRimFragment
  && V49.trailSampleCPU === trailSampleCPU && V49.shieldHexCPU === shieldHexCPU && V49.plumeLodCPU === plumeLodCPU);
check('brief name handles exist & wired', ['GroundTrailDeformV49', 'CombatShieldRimV49', 'TorchPlume3DV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('GroundTrailDeformV49 handle', GroundTrailDeformV49.id === 'GroundTrailDeformV49' && GroundTrailDeformV49.create === createGroundTrailDeform
  && GroundTrailDeformV49.defaults === TRAIL_DEFAULTS && GroundTrailDeformV49.ranges === TRAIL_RANGES
  && GroundTrailDeformV49.surfaces === TRAIL_SURFACES && GroundTrailDeformV49.maxPoints === 32 && GroundTrailDeformV49.programKey === 'v49-ground-trail-deform-1');
check('CombatShieldRimV49 handle', CombatShieldRimV49.id === 'CombatShieldRimV49' && CombatShieldRimV49.create === createCombatShieldRim
  && CombatShieldRimV49.defaults === RIM_DEFAULTS && CombatShieldRimV49.shapes === SHIELD_SHAPES
  && CombatShieldRimV49.rimShaderSources === RIM_SHADER_SOURCES && CombatShieldRimV49.shieldShaderSources === SHIELD_SHADER_SOURCES
  && CombatShieldRimV49.programKey === 'v49-combat-shield-rim-1');
check('TorchPlume3DV49 handle', TorchPlume3DV49.id === 'TorchPlume3DV49' && TorchPlume3DV49.create === createTorchPlume3D
  && TorchPlume3DV49.defaults === PLUME_DEFAULTS && TorchPlume3DV49.kinds === PLUME_KINDS && TorchPlume3DV49.shaderSources === PLUME_SHADER_SOURCES);
check('constants deeply frozen', isFrozenDeep(TRAIL_DEFAULTS) && isFrozenDeep(TRAIL_RANGES) && isFrozenDeep(TRAIL_SURFACES) && isFrozenDeep(TRAIL_SHADER_SOURCES)
  && isFrozenDeep(RIM_DEFAULTS) && isFrozenDeep(RIM_RANGES) && isFrozenDeep(RIM_SHADER_SOURCES) && isFrozenDeep(SHIELD_SHADER_SOURCES)
  && isFrozenDeep(PLUME_DEFAULTS) && isFrozenDeep(PLUME_RANGES) && isFrozenDeep(PLUME_SHADER_SOURCES) && isFrozenDeep(PLUME_KINDS) && isFrozenDeep(SHIELD_SHAPES));
check('SHIELD_SHAPES exact', JSON.stringify(SHIELD_SHAPES) === JSON.stringify(['sphere', 'capsule']) && JSON.stringify(PLUME_KINDS) === JSON.stringify(['flame', 'smoke', 'ember']));
check('uniform name lists', TRAIL_UNIFORM_NAMES.length === 5 && TRAIL_UNIFORM_NAMES.indexOf('uTrailTex') >= 0
  && RIM_UNIFORM_NAMES.length === 4 && RIM_UNIFORM_NAMES.indexOf('uHitFlash') >= 0
  && SHIELD_UNIFORM_NAMES.length === 7 && SHIELD_UNIFORM_NAMES.indexOf('uShieldRipple') >= 0
  && PLUME_UNIFORM_NAMES.length === 10 && PLUME_UNIFORM_NAMES.indexOf('uPlumeLod') >= 0);
check('normalizeRimOptions alias', normalizeRimOptions === normalizeShieldOptions && SHIELD_SHADER_SOURCES.uniformNames === SHIELD_UNIFORM_NAMES);

/* ════════════════════ 2. ① GroundTrailDeformV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeTrailOptions('x'), TypeError, 'trail opts: non-object throws');
throwsType(() => normalizeTrailOptions({ bogus: 1 }), TypeError, 'trail opts: unknown key throws');
throwsType(() => normalizeTrailOptions({ surface: 'ice' }), TypeError, 'trail opts: unknown surface throws');
throwsType(() => normalizeTrailOptions({ deformDepth: 1 }), RangeError, 'trail opts: deformDepth range');
throwsType(() => normalizeTrailOptions({ innerFrac: 0 }), RangeError, 'trail opts: innerFrac range');
throwsType(() => normalizeTrailOptions({ trailLife: 0 }), RangeError, 'trail opts: trailLife range');
throwsType(() => normalizeTrailOptions({ pointRadius: NaN }), TypeError, 'trail opts: pointRadius NaN');
throwsType(() => normalizeTrailOptions({ pointStrength: 5 }), RangeError, 'trail opts: pointStrength range');
throwsType(() => normalizeTrailOptions({ tint: 'blue' }), TypeError, 'trail opts: tint hex');
throwsType(() => normalizeTrailOptions({ rimColor: '#12345' }), TypeError, 'trail opts: rimColor hex');
throwsType(() => normalizeTrailOptions({ name: '' }), TypeError, 'trail opts: empty name');
{
  const o = normalizeTrailOptions({ surface: 'mud', trailLife: 20, tint: '#223344' });
  check('trail opts: mud preset inherited & override, frozen', Object.isFrozen(o) && o.surface === 'mud' && o.deformDepth === TRAIL_SURFACES.mud.deformDepth && o.darken === TRAIL_SURFACES.mud.darken && o.rimStrength === TRAIL_SURFACES.mud.rimStrength && o.innerFrac === TRAIL_SURFACES.mud.innerFrac && o.pointRadius === TRAIL_SURFACES.mud.pointRadius && o.pointStrength === TRAIL_SURFACES.mud.pointStrength && o.trailLife === 20 && o.tint === '#223344' && o.rimColor === TRAIL_SURFACES.mud.rimColor && o.name === TRAIL_DEFAULTS.name);
  const d = normalizeTrailOptions();
  check('trail opts: defaults = snow surface', d.surface === 'snow' && d.deformDepth === 0.085 && d.darken === 0.5 && d.rimStrength === 0.045 && d.innerFrac === 0.24 && d.trailLife === 11 && d.pointRadius === 0.44 && d.pointStrength === 0.95);
  check('trail surfaces: snow/mud/sand distinct presets', TRAIL_SURFACES.snow.deformDepth < TRAIL_SURFACES.mud.deformDepth && TRAIL_SURFACES.sand.deformDepth < TRAIL_SURFACES.snow.deformDepth
    && TRAIL_SURFACES.mud.darken > TRAIL_SURFACES.snow.darken && TRAIL_SURFACES.snow.darken > TRAIL_SURFACES.sand.darken
    && TRAIL_SURFACES.snow.rimStrength > TRAIL_SURFACES.mud.rimStrength && TRAIL_SURFACES.snow.tint !== TRAIL_SURFACES.mud.tint && TRAIL_SURFACES.mud.tint !== TRAIL_SURFACES.sand.tint);

  // ── trailSampleCPU / trailApplyCPU ──
  const pts = [{ x: 0, z: 0, radius: 0.5, strength: 1 }];
  const s0 = trailSampleCPU(0, 0, pts, { surface: 'snow' });
  const s0b = trailSampleCPU(0, 0, pts, { surface: 'snow' });
  check('trail sample: deterministic · center press 1 · flat bottom rim 0', s0.press === s0b.press && near(s0.press, 1, 1e-6) && near(s0.rim, 0, 1e-9) && near(s0.depth, TRAIL_SURFACES.snow.deformDepth, 1e-9));
  check('trail sample: inner flat zone d≤r·innerFrac press 1', near(trailSampleCPU(0.12, 0, pts, {}).press, 1, 1e-6) && near(trailSampleCPU(0, 0.1, pts, {}).press, 1, 1e-6));
  const sEdge = trailSampleCPU(0.35, 0, pts, {});
  check('trail sample: slope zone 0<press<1 · rim>0', sEdge.press > 0.05 && sEdge.press < 0.95 && sEdge.rim > 0.2 && near(trailSampleCPU(0.25, 0, pts, {}).rim, 0.7905, 0.01));
  check('trail sample: outside radius → 0', trailSampleCPU(0.6, 0, pts, {}).press === 0 && trailSampleCPU(0.5, 0, pts, {}).press <= 1e-6 && trailSampleCPU(2, -2, pts, {}).rim === 0);
  check('trail sample: strength 0.5 scales press & keeps rim ≤1', near(trailSampleCPU(0, 0, [{ x: 0, z: 0, radius: 0.5, strength: 0.5 }], {}).press, 0.5, 1e-6)
    && near(trailSampleCPU(0, 0, [{ x: 0, z: 0, radius: 0.5, strength: 0.5 }], {}).rim, 1, 1e-6));
  check('trail sample: strength ≤0.001 skipped (matches shader skip)', trailSampleCPU(0, 0, [{ x: 0, z: 0, radius: 0.5, strength: 0.001 }], {}).press === 0);
  check('trail sample: max over multiple points (nearest wins)', near(trailSampleCPU(0.5, 0, [{ x: 0, z: 0, radius: 0.5, strength: 0.4 }, { x: 0.6, z: 0, radius: 0.5, strength: 1 }], {}).press, trailSampleCPU(0.5, 0, [{ x: 0.6, z: 0, radius: 0.5, strength: 1 }], {}).press, 1e-9));
  check('trail sample: array point form accepted', near(trailSampleCPU(0, 0, [[0, 0, 0.5, 1]], {}).press, 1, 1e-6));
  check('trail sample: enabled false → 0', trailSampleCPU(0, 0, pts, { enabled: false }).press === 0 && trailSampleCPU(0, 0, pts, { enabled: false }).rim === 0);
  check('trail sample: empty points → 0', trailSampleCPU(0, 0, [], {}).press === 0 && trailSampleCPU(0, 0, null, {}).press === 0);
  const mudC = trailSampleCPU(0, 0, pts, { surface: 'mud' });
  const sandC = trailSampleCPU(0, 0, pts, { surface: 'sand' });
  check('trail sample: mud darkens more than snow & sand (colorMul lower)', mudC.colorMul[0] < s0.colorMul[0] && s0.colorMul[0] < sandC.colorMul[0] && near(mudC.colorMul[0], 1 - 0.66 + 0.66 * hexLin('#3b2b1d')[0], 1e-6));
  check('trail sample: snow blue shadow tint (b > r in mul)', s0.colorMul[2] > s0.colorMul[0]);
  const app = trailApplyCPU([0.7, 0.7, 0.7], 0.35, 0, pts, { surface: 'snow' });
  check('trail apply: darker inside + rim add ≥ base', app[0] < 0.7 + 0.05 && app[0] > 0 && trailApplyCPU([0.7, 0.7, 0.7], 5, 5, pts, {}).every((v) => near(v, 0.7, 1e-9)));
  const appMud = trailApplyCPU([0.7, 0.7, 0.7], 0, 0, pts, { surface: 'mud' });
  check('trail apply: mud center much darker (0.7·lerp(tint,66%))', appMud[0] < 0.27 && appMud[1] < 0.26 && near(appMud[0], 0.7 * (1 - 0.66 + 0.66 * hexLin('#3b2b1d')[0]), 1e-6));
}

/* ── trail r147 ShaderChunk 주입 ── */
{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vOut = injectTrailVertex(vSrc);
  check('trail inject vertex: sampler + sample function + varyings added', ['uniform highp sampler2D uTrailTex;', 'uniform vec4 uTrailMeta;', 'uniform vec4 uTrailParams;', 'varying float v49TrailPress;', 'varying float v49TrailRim;', 'void v49TrailSampleXY('].every((s) => vOut.indexOf(s) >= 0));
  check('trail inject vertex: 32-texel ring loop + texture2D read + smoothstep press/rim', vOut.indexOf('for ( int i = 0; i < 32; i++ )') >= 0 && vOut.indexOf('texture2D( uTrailTex, vec2( ( float( i ) + 0.5 ) / 32.0, 0.5 ) )') >= 0
    && vOut.indexOf('1.0 - smoothstep( r * uTrailParams.w, r, d )') >= 0 && vOut.indexOf('f * ( 1.0 - f ) * 4.0') >= 0 && vOut.indexOf('if ( s <= 0.001 ) continue;') >= 0);
  check('trail inject vertex: world pos with instancing · deform along objectNormal', vOut.indexOf('#ifdef USE_INSTANCING') >= 0 && vOut.indexOf('instanceMatrix * v49TrailWP4') >= 0 && vOut.indexOf('( modelMatrix * v49TrailWP4 ).xyz') >= 0
    && vOut.indexOf('transformed -= objectNormal * ( v49TrailP * uTrailParams.x );') >= 0 && vOut.indexOf('uTrailMeta.z > 0.5') >= 0);
  check('trail inject vertex: anchors preserved & order (common→decl, begin_vertex→main)', vOut.indexOf('varying float v49TrailPress;') > vOut.indexOf('#include <common>') && vOut.indexOf('v49TrailWP4') > vOut.indexOf('#include <begin_vertex>') && vOut.indexOf('#include <begin_vertex>') < vOut.indexOf('v49TrailWP4'));
  check('trail inject vertex: idempotent', injectTrailVertex(vOut) === vOut);
  const fOut = injectTrailFragment(fSrc);
  check('trail inject fragment: uniforms + varying added', ['uniform vec4 uTrailParams;', 'uniform vec3 uTrailTint;', 'uniform vec3 uTrailRimColor;', 'varying float v49TrailPress;', 'varying float v49TrailRim;'].every((s) => fOut.indexOf(s) >= 0));
  check('trail inject fragment: albedo tint + rim add after map_fragment', fOut.indexOf('diffuseColor.rgb *= mix( vec3( 1.0 ), uTrailTint, v49TrailPc * uTrailParams.y );') > fOut.indexOf('#include <map_fragment>') && fOut.indexOf('diffuseColor.rgb += uTrailRimColor * ( v49TrailRc * uTrailParams.z );') > fOut.indexOf('#include <map_fragment>'));
  check('trail inject fragment: no sampler declared in fragment · idempotent', !/uniform\s+\w*\s*sampler/.test(TRAIL_SHADER_SOURCES.fragmentPars) && injectTrailFragment(fOut) === fOut);
  throwsType(() => injectTrailVertex('void main(){}'), Error, 'trail inject vertex: missing anchors throws');
  throwsType(() => injectTrailVertex(123), TypeError, 'trail inject vertex: non-string throws');
  throwsType(() => injectTrailFragment('#include <map_fragment>\nvoid main(){}'), Error, 'trail inject fragment: missing common anchor throws');
  throwsType(() => injectTrailFragment('#include <common>\nvoid main(){}'), Error, 'trail inject fragment: missing map anchor throws');
  throwsType(() => injectTrailFragment(null), TypeError, 'trail inject fragment: non-string throws');
}

/* ── 실 r147 createGroundTrailDeform ── */
throwsType(() => createGroundTrailDeform(null), TypeError, 'trail create: null THREE throws');
throwsType(() => createGroundTrailDeform({}), TypeError, 'trail create: THREE without DataTexture throws');
{
  const tr = createGroundTrailDeform(THREE);
  const st = tr.getState();
  check('trail default state', st.surface === 'snow' && st.enabled === true && st.points === 0 && st.head === 0 && st.pushed === 0 && st.deformDepth === 0.085 && st.darken === 0.5 && st.rimStrength === 0.045 && st.innerFrac === 0.24 && st.trailLife === 11 && st.attached === 0 && st.disposed === false);
  const tx = tr.texture;
  check('trail DataTexture: 32×1 RGBA Float · NEAREST · no mipmap · no flipY', tx.isDataTexture === true && tx.image.width === 32 && tx.image.height === 1 && tx.type === THREE.FloatType && tx.format === THREE.RGBAFormat
    && tx.magFilter === THREE.NearestFilter && tx.minFilter === THREE.NearestFilter && tx.generateMipmaps === false && tx.flipY === false && tx.image.data instanceof Float32Array && tx.image.data.length === 128);
  check('trail uniforms defaults', tr.uniforms.uTrailTex.value === tx && tr.uniforms.uTrailMeta.value.x === 0 && tr.uniforms.uTrailMeta.value.y === 0 && tr.uniforms.uTrailMeta.value.z === 1
    && tr.uniforms.uTrailParams.value.x === 0.085 && tr.uniforms.uTrailParams.value.y === 0.5 && tr.uniforms.uTrailParams.value.z === 0.045 && tr.uniforms.uTrailParams.value.w === 0.24
    && near(tr.uniforms.uTrailTint.value.r, hexLin('#7c92bd')[0], 1e-6) && near(tr.uniforms.uTrailRimColor.value.b, hexLin('#a8bce0')[2], 1e-6));
  check('trail stats: 0 drawcalls · 1 texture(float32) · no half float · frozen', Object.isFrozen(tr.stats) && tr.stats.drawCallsAdded === 0 && tr.stats.textures === 1 && tr.stats.textureWidth === 32 && tr.stats.textureHeight === 1 && tr.stats.textureType === 'float32' && tr.stats.halfFloatUsed === false && tr.stats.attachedMaterials === 0);

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4, 8, 8), mat);
  const origOB = mat.onBeforeCompile;
  const origKey = mat.customProgramCacheKey;
  const v0 = mat.version;
  check('trail attach(mesh) → 1 · onBeforeCompile replaced · needsUpdate bumped', tr.attach(mesh) === 1 && mat.onBeforeCompile !== origOB && mat.version > v0);
  check('trail attach: cache key carries v49 marker', String(mat.customProgramCacheKey()).indexOf('v49_ground_trail_deform_v1') >= 0);
  check('trail attach: double attach idempotent (0)', tr.attach(mesh) === 0 && tr.getState().attached === 1);
  const shader = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader);
  check('trail compile: vertex/fragment patched', shader.vertexShader.indexOf('v49TrailSampleXY') >= 0 && shader.fragmentShader.indexOf('uTrailRimColor') >= 0);
  check('trail compile: 5 uniforms bound to shared objects', TRAIL_UNIFORM_NAMES.every((k) => shader.uniforms[k] === tr.uniforms[k]));
  check('trail compile: count 1 · same shader object not double-injected', tr.getState().compiled === 1 && (shader.vertexShader.match(/void v49TrailSampleXY\(/g) || []).length === 1);
  mat.onBeforeCompile(shader);
  const shader2 = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader2);
  check('trail compile: fresh shader counts 2', tr.getState().compiled === 2 && shader2.uniforms.uTrailTex === tr.uniforms.uTrailTex);

  const group = new THREE.Group();
  const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshPhysicalMaterial(), new THREE.MeshStandardMaterial()];
  for (const m of mats) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
  check('trail attach(group): 3 standard/physical patched · basic skipped', tr.attach(group) === 3 && tr.getState().attached === 4);
  check('trail attach(group): basic material untouched', group.children[3].material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
  check('trail detach one material → 1 · restored', tr.detach(mats[0]) === 1 && tr.getState().attached === 3 && mats[0].onBeforeCompile === THREE.Material.prototype.onBeforeCompile && String(mats[0].customProgramCacheKey() || '').indexOf('v49_') < 0);

  let chained = 0;
  const matC = new THREE.MeshStandardMaterial();
  matC.onBeforeCompile = function custom(sh) { chained += 1; sh.userData = (sh.userData || 0) + 1; };
  const trC = createGroundTrailDeform(THREE, { surface: 'mud' });
  check('trC (mud) attach material with existing hook', trC.attach(matC) === 1);
  const shC = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matC.onBeforeCompile(shC);
  check('trC: previous onBeforeCompile chained · mud uniforms shared', chained === 1 && shC.userData === 1 && shC.uniforms.uTrailParams.value.x === TRAIL_SURFACES.mud.deformDepth && shC.uniforms.uTrailTex === trC.uniforms.uTrailTex);
  trC.dispose();

  // ── 링버퍼 addPoint / addPoints / clearTrail ──
  check('trail addPoint → slot 0 · state points 1 head 1 pushed 1', tr.addPoint(1.5, -2, { radius: 0.6, strength: 0.8 }) === 0 && tr.getState().points === 1 && tr.getState().head === 1 && tr.getState().pushed === 1);
  check('trail addPoint: writes texel (x,z,radius,strength) & needsUpdate', (() => { const d = tx.image.data; return d[0] === 1.5 && d[1] === -2 && near(d[2], 0.6, 1e-6) && near(d[3], 0.8, 1e-6) && tx.version > 0; })());
  check('trail addPoint invalid ignored', tr.addPoint(NaN, 1) === -1 && tr.addPoint('a', 1) === -1 && tr.getState().points === 1);
  check('trail addPoint clamps radius/strength', tr.addPoint(0, 0, { radius: 99, strength: 99 }) === 1 && tx.image.data[4 + 2] === 1.5 && tx.image.data[4 + 3] === 1);
  check('trail getPoints reflects ring (strength>0)', tr.getPoints().length === 2 && near(tr.getPoints()[0].x, 1.5) && near(tr.getPoints()[0].strength, 0.8));
  check('trail sample CPU with handle points: press at footprint center', tr.addPoint(5, 5, { radius: 0.5, strength: 1 }) === 2 && trailSampleCPU(5, 5, tr.getPoints(), { surface: 'snow' }).press > 0.99);
  tr.clearTrail();
  check('trail clearTrail: zeroed & meta reset', tr.getState().points === 0 && tr.getState().head === 0 && tr.getPoints().length === 0 && tx.image.data.every((v) => v === 0));
  for (let i = 1; i <= 35; i += 1) tr.addPoint(i, 0, { radius: 0.5, strength: 1 });
  check('trail ring buffer: 35 pushes → count capped 32 · head 3 · pushed 38', tr.getState().points === 32 && tr.getState().head === 3 && tr.getState().pushed === 38);
  check('trail ring buffer: oldest slots overwritten (slot0 = 33rd point x=33, slot1 = 34, slot2 = 35)', tx.image.data[0] === 33 && tx.image.data[4] === 34 && tx.image.data[8] === 35 && tx.image.data[4 * 31] === 32 && tx.image.data[4 * 3] === 4);
  tr.clearTrail();
  const added = tr.addPoints([[0, 0, 0.5, 1], { x: 1, z: 1, radius: 0.4, strength: 0.5 }, 'bad', [NaN, 1]]);
  check('trail addPoints mixed list: 2 valid added · invalid skipped', added === 2 && tr.getState().points === 2 && tr.getPoints().length === 2);

  // ── update 페이드 ──
  check('trail update dt clamp 0.5→0.25 · accumulates', tr.update(0.5) === 0.25 && tr.getState().time === 0.25);
  const stAfter = tx.image.data[3];
  check('trail update fades strength by dt/trailLife', near(stAfter, 1 - 0.25 / 11, 1e-6) && near(tx.image.data[4 + 3], 0.5 - 0.25 / 11, 1e-6));
  check('trail update invalid ignored', tr.update(NaN) === 0.25 && tr.update('x') === 0.25);
  const trShort = createGroundTrailDeform(THREE, { surface: 'sand' });
  trShort.setTrailLife(1);
  trShort.addPoint(0, 0, { strength: 1 });
  for (let i = 0; i < 8; i += 1) trShort.update(0.25);
  check('trail short life: strength hits 0 after trailLife seconds → getPoints empty', trShort.getState().time === 2 && trShort.getPoints().length === 0 && trShort.getState().points === 1);
  trShort.dispose();

  // ── setter 전수 ──
  check('trail setDeformDepth 0.2 · clamp 9→0.4 · invalid ignored', tr.setDeformDepth(0.2) === 0.2 && tr.setDeformDepth(9) === 0.4 && tr.setDeformDepth('x') === 0.4 && tr.uniforms.uTrailParams.value.x === 0.4);
  check('trail setDarken 0.7 · clamp -1→0', tr.setDarken(0.7) === 0.7 && tr.setDarken(-1) === 0 && tr.uniforms.uTrailParams.value.y === 0);
  check('trail setRimStrength 0.5 · clamp 9→1', tr.setRimStrength(0.5) === 0.5 && tr.setRimStrength(9) === 1);
  check('trail setInnerFrac 0.4 · clamp 0→0.05 · 9→0.9', tr.setInnerFrac(0.4) === 0.4 && tr.setInnerFrac(0) === 0.05 && tr.setInnerFrac(9) === 0.9);
  check('trail setPointRadius 0.6 · clamp 99→1.5', tr.setPointRadius(0.6) === 0.6 && tr.setPointRadius(99) === 1.5 && tr.getState().pointRadius === 1.5);
  check('trail setPointStrength 0.5 · clamp 0→0.05', tr.setPointStrength(0.5) === 0.5 && tr.setPointStrength(0) === 0.05);
  check('trail setTrailLife 5 · clamp 999→60', tr.setTrailLife(5) === 5 && tr.setTrailLife(999) === 60 && tr.getState().trailLife === 60);
  check('trail setTint / setRimColor linear · invalid false', tr.setTint('#ff0000') === true && near(tr.uniforms.uTrailTint.value.r, 1, 1e-6) && near(tr.uniforms.uTrailTint.value.g, 0, 1e-6) && tr.setTint('red') === false && tr.setRimColor('#00ff00') === true && near(tr.uniforms.uTrailRimColor.value.g, 1, 1e-6) && tr.setRimColor(null) === false);
  check('trail setSurface(mud) applies preset uniforms · invalid ignored', tr.setSurface('mud') === 'mud' && tr.getState().surface === 'mud' && tr.uniforms.uTrailParams.value.x === TRAIL_SURFACES.mud.deformDepth && near(tr.uniforms.uTrailTint.value.r, hexLin('#3b2b1d')[0], 1e-6) && tr.getState().trailLife === TRAIL_SURFACES.mud.trailLife && tr.setSurface('lava') === 'mud');
  check('trail setEnabled false → meta.z 0 · true → 1', tr.setEnabled(false) === false && tr.uniforms.uTrailMeta.value.z === 0 && tr.setEnabled(true) === true && tr.uniforms.uTrailMeta.value.z === 1);
  const ownedMat = tr.createMaterial({ color: 0x8899aa, roughness: 0.9 });
  check('trail createMaterial → patched MeshStandardMaterial', ownedMat.isMeshStandardMaterial === true && String(ownedMat.customProgramCacheKey()).indexOf('v49_ground_trail_deform_v1') >= 0);
  throwsType(() => tr.createMaterial({ bogus: 1 }), TypeError, 'trail createMaterial unknown key throws');
  const rep = tr.dispose();
  check('trail dispose report: materials 4 · textures 1 · errors 0', rep.disposed === true && rep.materials === 4 && rep.textures === 1 && rep.drawCallsAdded === 0 && rep.halfFloatUsed === false && rep.errors === 0);
  check('trail dispose idempotent · disposed state', tr.dispose() === rep && tr.getState().disposed === true);
  check('trail after dispose: attach 0 · createMaterial null · addPoint -1', tr.attach(mesh) === 0 && tr.createMaterial() === null && tr.addPoint(0, 0) === -1);
  check('trail after dispose: materials restored', mat.onBeforeCompile === origOB && String(mat.customProgramCacheKey() || '').indexOf('v49_') < 0 && mats[1].onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
}

/* ════════════════════ 3. ② CombatShieldRimV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeShieldOptions('x'), TypeError, 'rim opts: non-object throws');
throwsType(() => normalizeShieldOptions({ bogus: 1 }), TypeError, 'rim opts: unknown key throws');
throwsType(() => normalizeShieldOptions({ shieldShape: 'cube' }), TypeError, 'rim opts: unknown shieldShape throws');
throwsType(() => normalizeShieldOptions({ hitDuration: 0.01 }), RangeError, 'rim opts: hitDuration range');
throwsType(() => normalizeShieldOptions({ hitRimPower: 0.1 }), RangeError, 'rim opts: hitRimPower range');
throwsType(() => normalizeShieldOptions({ shieldOpacity: 2 }), RangeError, 'rim opts: shieldOpacity range');
throwsType(() => normalizeShieldOptions({ shieldHexScale: 0.5 }), RangeError, 'rim opts: shieldHexScale range');
throwsType(() => normalizeShieldOptions({ rippleSpeed: NaN }), TypeError, 'rim opts: rippleSpeed NaN');
throwsType(() => normalizeShieldOptions({ hitColor: 'red' }), TypeError, 'rim opts: hitColor hex');
throwsType(() => normalizeShieldOptions({ shieldColor: '#12345' }), TypeError, 'rim opts: shieldColor hex');
throwsType(() => normalizeShieldOptions({ parent: {} }), TypeError, 'rim opts: parent must be Object3D');
throwsType(() => normalizeShieldOptions({ name: '' }), TypeError, 'rim opts: empty name');
{
  const o = normalizeShieldOptions({ shieldShape: 'capsule', shieldColor: '#ff8844', hitDuration: 0.2, shieldOpacity: 0.5, parent: new THREE.Scene() });
  check('rim opts: values & frozen', Object.isFrozen(o) && o.shieldShape === 'capsule' && o.shieldColor === '#ff8844' && o.hitDuration === 0.2 && o.shieldOpacity === 0.5 && o.parent && o.parent.isScene === true);
  const d = normalizeShieldOptions();
  check('rim opts: defaults', d.hitColor === '#ff5a3c' && d.hitColorCrit === '#fff2e6' && d.hitRimPower === 2.4 && d.hitStrength === 1.6 && d.hitDuration === 0.12 && d.shieldShape === 'sphere' && d.shieldColor === '#5cc8ff' && d.shieldOpacity === 0.95 && d.shieldHexScale === 7 && d.shieldLineWidth === 0.085 && d.rippleSpeed === 3.6 && d.rippleWidth === 0.32 && d.rippleLife === 1.1 && d.parent === null);

  // ── rimFlashCPU ──
  check('rimFlash: 0 → 1 · midpoint → 0.25 · duration → 0 · beyond → 0', rimFlashCPU(0, 0.12) === 1 && near(rimFlashCPU(0.06, 0.12), 0.25, 1e-9) && rimFlashCPU(0.12, 0.12) === 0 && rimFlashCPU(0.5, 0.12) === 0);
  check('rimFlash: monotonic decay · invalid 0', rimFlashCPU(0.03, 0.12) > rimFlashCPU(0.06, 0.12) && rimFlashCPU(0.06, 0.12) > rimFlashCPU(0.09, 0.12) && rimFlashCPU(NaN, 0.12) === 0 && rimFlashCPU(0, 0) === 0);
  check('rimFlash: duration 0.12s default exactly (0.12 → 0, 0.119 → tiny)', rimFlashCPU(0.119, RIM_DEFAULTS.hitDuration) > 0 && rimFlashCPU(0.119, RIM_DEFAULTS.hitDuration) < 0.001);

  // ── rimFresnelCPU / rimApplyCPU ──
  check('rimFresnel: facing (N·V=1) → 0 · edge (N·V=0) → 1 · 45° → (1−0.707)^p', rimFresnelCPU([0, 1, 0], [0, 1, 0], 2.4) === 0 && rimFresnelCPU([1, 0, 0], [0, 1, 0], 2.4) === 1 && near(rimFresnelCPU([1, 0, 0], [1, 1, 0], 2.4), Math.pow(1 - Math.SQRT1_2, 2.4), 1e-9));
  check('rimFresnel: negative dot uses abs (double-sided)', near(rimFresnelCPU([0, -1, 0], [0, 1, 0], 2.4), 0, 1e-9) && near(rimFresnelCPU([0, -1, 0], [0.3, 0.4, 0], 2.4), rimFresnelCPU([0, 1, 0], [0.3, 0.4, 0], 2.4), 1e-9) && rimFresnelCPU([0, -1, 0], [0.3, 0.4, 0], 2.4) > 0);
  const rfBase = [0.2, 0.2, 0.2];
  const rfEdge = rimApplyCPU(rfBase, [1, 0, 0], [0, 1, 0], 1, {});
  check('rimApply: edge flash adds red-dominant color', rfEdge[0] > rfBase[0] + 0.5 && rfEdge[1] < rfEdge[0] && near(rfEdge[2], hexLin('#ff5a3c')[2] * RIM_DEFAULTS.hitStrength + 0.2, 1e-6));
  check('rimApply: facing unchanged · flash 0 unchanged', rimApplyCPU(rfBase, [0, 1, 0], [0, 1, 0], 1, {}).every((v) => near(v, 0.2, 1e-9)) && rimApplyCPU(rfBase, [1, 0, 0], [0, 1, 0], 0, {}).every((v) => near(v, 0.2, 1e-9)));
  const rfWhite = rimApplyCPU(rfBase, [1, 0, 0], [0, 1, 0], 1, { color: '#fff2e6' });
  check('rimApply: crit white color (r≈g≈b high)', rfWhite[1] > 0.8 * RIM_DEFAULTS.hitStrength && Math.abs(rfWhite[0] - rfWhite[1]) < 0.35 * RIM_DEFAULTS.hitStrength);
  check('rimApply: strength/power respected', rimApplyCPU(rfBase, [1, 0, 0], [0, 1, 0], 0.5, { hitStrength: 2 }).every((v, i) => near(v, 0.2 + hexLin('#ff5a3c')[i] * 1, 1e-6)));

  // ── shieldHexCPU ──
  const hc = shieldHexCPU(0.5, 0.8660254, 1, 1, 0.085);
  const he = shieldHexCPU(0.0, 0.8660254, 1, 1, 0.085);
  check('shieldHex: cell center dist≈0 edge 0 · cell edge dist≈0.5 edge 1', near(hc.dist, 0, 1e-5) && hc.edge === 0 && near(he.dist, 0.5, 1e-5) && near(he.edge, 1, 1e-9));
  check('shieldHex: cell hash deterministic [0,1) · same cell same hash · neighbours differ', hc.cellHash >= 0 && hc.cellHash < 1 && shieldHexCPU(0.5, 0.8660254, 1, 1, 0.085).cellHash === hc.cellHash && hc.cellHash !== shieldHexCPU(1.0, 0.8660254, 1, 1, 0.085).cellHash);
  check('shieldHex: scale 7 → center/edge same proportions (uv 0.5/7, 0.866/(7·0.55))', near(shieldHexCPU(0.5 / 7, 0.8660254 / (7 * 0.55), 7, 7 * 0.55, 0.085).dist, 0, 1e-5) && near(shieldHexCPU(0 / 7, 0.8660254 / (7 * 0.55), 7, 7 * 0.55, 0.085).dist, 0.5, 1e-5));
  check('shieldHex: thinner lineWidth → edge lower at dist 0.45 point', shieldHexCPU(0.95, 0.8660254, 1, 1, 0.02).edge < shieldHexCPU(0.95, 0.8660254, 1, 1, 0.2).edge && near(shieldHexCPU(0.95, 0.8660254, 1, 1, 0.085).dist, 0.45, 1e-5));

  // ── shieldRippleAmpCPU / shieldRippleCPU ──
  check('shieldRippleAmp: 0 → 1 · half → 0.35355 · life → 0 · beyond 0', shieldRippleAmpCPU(0, 1.1) === 1 && near(shieldRippleAmpCPU(0.55, 1.1), Math.pow(0.5, 1.5), 1e-9) && shieldRippleAmpCPU(1.1, 1.1) === 0 && shieldRippleAmpCPU(-0.1, 1.1) === 0 && shieldRippleAmpCPU(2, 1.1) === 0);
  const ringPeak = shieldRippleCPU(1.26, 0.35, 0.6, 3.6, 0.32);
  const ringAway = shieldRippleCPU(0, 0.35, 0.6, 3.6, 0.32);
  check('shieldRipple: peak at ang = age·speed · ≈amp · far ≈0', near(ringPeak, 0.6, 1e-6) && ringAway < 1e-4 && near(shieldRippleCPU(1.26, 0.35, 0.5, 3.6, 0.32), 0.5, 1e-6));
  check('shieldRipple: narrower width → smaller off-peak', shieldRippleCPU(1.26 + 0.3, 0.35, 1, 3.6, 0.15) < shieldRippleCPU(1.26 + 0.3, 0.35, 1, 3.6, 0.5) && shieldRippleCPU(0, 0, 1, 3.6, 0.32) === 1);

  // ── shieldApplyCPU ──
  const shieldSt = { time: 1.5, opacity: 0.95, hexScale: 7, hexAspect: 0.55, lineWidth: 0.085, rippleAge: 0.35, rippleAmp: 0.56, rippleSpeed: 3.6, rippleWidth: 0.32, hitFlash: 0, hitDir: [0, 1, 0], colorLinear: [0.1, 0.5, 1], enabled: true };
  const uvCenter = [0.5 / 7, 0.8660254 / (7 * 0.55)];
  const uvEdge = [0 / 7, 0.8660254 / (7 * 0.55)];
  const apC = shieldApplyCPU(uvCenter, [0, 1, 0], 0.2, shieldSt);
  const apE = shieldApplyCPU(uvEdge, [0, 1, 0], 0.2, shieldSt);
  check('shieldApply: hex edge brighter than cell center (edge 1 vs 0)', apE.edge === 1 && apC.edge === 0 && apE.energy > apC.energy * 2 && apE.alpha > apC.alpha);
  check('shieldApply: fresnel rim raises grazing facing (facing 0 vs 0.2 → larger rim)', shieldApplyCPU(uvCenter, [0, 1, 0], 0.0, shieldSt).rim > shieldApplyCPU(uvCenter, [0, 1, 0], 0.8, shieldSt).rim);
  const apR = shieldApplyCPU(uvCenter, [Math.sin(1.26), Math.cos(1.26), 0], 0.2, shieldSt);
  check('shieldApply: ripple ring boosts energy at hit direction distance (ring≈0.56)', apR.ring > 0.55 && apR.ring < 0.57 && apR.energy > apC.energy * 1.5 && apR.alpha > apC.alpha);
  const apF = shieldApplyCPU(uvCenter, [0, 1, 0], 0.2, Object.assign({}, shieldSt, { hitFlash: 1, rippleAmp: 0 }));
  check('shieldApply: hitFlash adds energy · opacity scales alpha', apF.energy > apC.energy + 0.5 && apF.alpha > apC.alpha && shieldApplyCPU(uvCenter, [0, 1, 0], 0.2, Object.assign({}, shieldSt, { opacity: 0, rippleAmp: 0 })).alpha < 0.06);
  check('shieldApply: alpha clamped ≤1 · disabled → zero', apE.alpha <= 1 && apF.alpha <= 1 && JSON.stringify(shieldApplyCPU(uvCenter, [0, 1, 0], 0.2, { enabled: false })) === JSON.stringify({ rgb: [0, 0, 0], alpha: 0, energy: 0, edge: 0, ring: 0, rim: 0, pulse: 0, dist: 0, cellHash: 0 }));
  check('shieldApply: time pulse varies energy (t+1.3 differs)', Math.abs(shieldApplyCPU(uvCenter, [0, 1, 0], 0.2, Object.assign({}, shieldSt, { time: 2.8, rippleAmp: 0 })).energy - apC.energy) > 1e-4);
}

/* ── rim r147 meshphysical_frag 주입 · 쉴드 셰이더 소스 ── */
{
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const fOut = injectRimFragment(fSrc);
  check('rim inject fragment: uniforms added', ['uniform float uHitFlash;', 'uniform float uHitRimPower;', 'uniform float uHitStrength;', 'uniform vec3 uHitColor;'].every((s) => fOut.indexOf(s) >= 0));
  check('rim inject fragment: fresnel uses normal·vViewPosition & adds after output_fragment', fOut.indexOf('normalize( normal )') >= 0 && fOut.indexOf('normalize( vViewPosition )') >= 0 && fOut.indexOf('gl_FragColor.rgb += uHitColor * ( v49Rim * clamp( uHitFlash, 0.0, 1.0 ) * uHitStrength );') > fOut.indexOf('#include <output_fragment>'));
  check('rim inject fragment: before tonemapping · idempotent', fOut.indexOf('v49RimNdotV') < fOut.indexOf('#include <tonemapping_fragment>') && injectRimFragment(fOut) === fOut);
  throwsType(() => injectRimFragment('#include <common>\nvoid main(){}'), Error, 'rim inject fragment: missing output anchor throws');
  throwsType(() => injectRimFragment('#include <output_fragment>\nvoid main(){}'), Error, 'rim inject fragment: missing common anchor throws');
  throwsType(() => injectRimFragment(123), TypeError, 'rim inject fragment: non-string throws');
  check('shield vertex shader: uv/local/normal/world varyings + modelMatrix', ['varying vec2 v49ShieldUv;', 'varying vec3 v49ShieldLocal;', 'varying vec3 v49ShieldNormal;', 'varying vec3 v49ShieldWorld;', 'v49ShieldUv = uv;', 'v49ShieldLocal = normalize( position );', 'modelMatrix * vec4( position, 1.0 )', 'mat3( modelMatrix ) * normal'].every((s) => SHIELD_VERTEX_SHADER.indexOf(s) >= 0));
  check('shield fragment shader: hex tiling + hash + ripple ring + discard + 7 uniforms', ['v49ShieldHex(', 'v49ShieldHash(', 'uShieldRipple.x * uShieldRipple.z', 'exp( -( waveR * waveR )', 'if ( uShieldEnabled < 0.5 ) discard;', 'pow( 1.0 - abs( dot( N, V ) ), 2.2 )', 'uShieldParams.y', 'uShieldHitFlash', 'gl_FragColor = vec4( col, alpha );'].every((s) => SHIELD_FRAGMENT_SHADER.indexOf(s) >= 0));
  check('shield fragment shader: all 7 shield uniforms declared', SHIELD_UNIFORM_NAMES.every((u) => SHIELD_FRAGMENT_SHADER.indexOf('uniform ') >= 0 && SHIELD_FRAGMENT_SHADER.indexOf(u) >= 0));
}

/* ── 실 r147 createCombatShieldRim ── */
throwsType(() => createCombatShieldRim(null), TypeError, 'rim create: null THREE throws');
throwsType(() => createCombatShieldRim({}), TypeError, 'rim create: THREE without ShaderMaterial throws');
{
  const scene = new THREE.Scene();
  const rim = createCombatShieldRim(THREE, { parent: scene });
  const st = rim.getState();
  check('rim default state: no attachments · shield sphere visible · stats 1 draw call · 1 geo · 1 mat · 0 textures', st.attachedMaterials === 0 && st.compiled === 0 && st.activeFlashes === 0 && st.primaryFlash === 0 && st.hitDuration === 0.12 && st.hitRimPower === 2.4 && st.hitStrength === 1.6
    && st.shield && st.shield.shape === 'sphere' && st.shield.visible === true && st.shield.opacity === 0.95 && st.shield.hexScale === 7 && near(st.shield.hexScaleV, 7 * 0.55, 1e-9) && st.shield.lineWidth === 0.085
    && rim.stats.drawCallsAdded === 1 && rim.stats.patchDrawCallsAdded === 0 && rim.stats.textures === 0 && rim.stats.geometries === 1 && rim.stats.materials === 1 && rim.stats.attachedMaterials === 0);
  check('rim hit uniforms default: flash 0 · power 2.4 · strength 1.6 · red linear', rim.hitUniforms.uHitFlash.value === 0 && rim.hitUniforms.uHitRimPower.value === 2.4 && rim.hitUniforms.uHitStrength.value === 1.6 && near(rim.hitUniforms.uHitColor.value.r, 1, 1e-6) && near(rim.hitUniforms.uHitColor.value.g, hexLin('#ff5a3c')[1], 1e-6));
  check('rim shield mesh: Mesh + ShaderMaterial additive translucent · sphere geometry · removed from scene on dispose later', rim.shieldMesh.isMesh === true && rim.shieldMesh.material === rim.shieldMaterial && rim.shieldMesh.material.isShaderMaterial === true && rim.shieldMaterial.transparent === true && rim.shieldMaterial.depthWrite === false && rim.shieldMaterial.side === THREE.DoubleSide && rim.shieldMaterial.blending === THREE.AdditiveBlending && rim.shieldMesh.frustumCulled === false && rim.shieldMesh.renderOrder === 6 && rim.shieldMesh.geometry.attributes.position.count === 1617 && !!rim.shieldMesh.geometry.attributes.uv && scene.children.indexOf(rim.shieldMesh) >= 0);
  check('rim shield uniforms: 7 names bound & defaults', SHIELD_UNIFORM_NAMES.every((k) => rim.shieldUniforms[k] !== undefined) && rim.shieldUniforms.uShieldTime.value === 0 && rim.shieldUniforms.uShieldEnabled.value === 1 && rim.shieldUniforms.uShieldHitFlash.value === 0 && rim.shieldUniforms.uShieldRipple.value.z === 3.6 && rim.shieldUniforms.uShieldRipple.value.w === 0.32 && near(rim.shieldUniforms.uShieldColor.value.b, hexLin('#5cc8ff')[2], 1e-6));

  // ── 림 패치 ──
  const matA = new THREE.MeshStandardMaterial({ color: 0x8899aa, roughness: 0.5, metalness: 0.6 });
  const meshA = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.5), matA);
  const origOB = matA.onBeforeCompile;
  const origKey = matA.customProgramCacheKey;
  const v0 = matA.version;
  check('rim attach(groupA) → 1 · onBeforeCompile replaced · needsUpdate · cache key marker', rim.attach(meshA) === 1 && matA.onBeforeCompile !== origOB && matA.version > v0 && String(matA.customProgramCacheKey()).indexOf('v49_combat_shield_rim_v1') >= 0);
  check('rim attach: double attach idempotent (0)', rim.attach(meshA) === 0 && rim.getState().attachedMaterials === 1);
  const shA = { fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matA.onBeforeCompile(shA);
  check('rim compile: fragment patched · 4 uniforms bound to target record', shA.fragmentShader.indexOf('v49RimNdotV') >= 0 && RIM_UNIFORM_NAMES.every((k) => shA.uniforms[k] !== undefined) && shA.uniforms.uHitFlash !== rim.hitUniforms.uHitFlash);
  check('rim compile: count 1 · same shader not double injected', rim.getState().compiled === 1 && (shA.fragmentShader.match(/float v49RimNdotV/g) || []).length === 1);
  rim.attach(meshA);
  matA.onBeforeCompile(shA);
  check('rim compile: repeated onBeforeCompile on same shader counts no extra', rim.getState().compiled === 1);
  check('rim object→shader uniforms: uHitFlash shared with record (value updates)', shA.uniforms.uHitFlash === shA.uniforms.uHitFlash && (() => { rim.hit(meshA); return shA.uniforms.uHitFlash.value === 1; })());
  rim.clearHits();

  // 대상별 독립 레코드
  const groupA = new THREE.Group();
  const groupB = new THREE.Group();
  const matB = new THREE.MeshStandardMaterial({ color: 0xaa8866 });
  const meshB = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.5), matB);
  const matA2 = new THREE.MeshStandardMaterial({ color: 0x667788 });
  const meshA2 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.5), matA2);
  groupA.add(meshA2); groupA.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
  groupB.add(meshB);
  check('rim attach(groupA) 1 standard · basic skipped · attach(groupB) 1', rim.attach(groupA) === 1 && rim.attach(groupB) === 1 && rim.getState().attachedMaterials === 3 && rim.getState().targets === 3);
  check('rim attach(groupA): basic untouched', groupA.children[1].material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
  const shA2 = { fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matA2.onBeforeCompile(shA2);
  const shB = { fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matB.onBeforeCompile(shB);
  check('rim per-target records are independent objects', shA2.uniforms.uHitFlash !== shB.uniforms.uHitFlash);
  check('rim hit(groupA) → only groupA flash 1 · groupB stays 0', rim.hit(groupA) === true && shA2.uniforms.uHitFlash.value === 1 && shB.uniforms.uHitFlash.value === 0 && rim.getState().activeFlashes === 1);
  check('rim hit(child mesh) resolves parent record', rim.hit(meshA2) === true && shA2.uniforms.uHitFlash.value === 1 && shB.uniforms.uHitFlash.value === 0);
  check('rim hit returns false for unattached target', rim.hit(new THREE.Group()) === false);
  rim.clearHits();
  check('rim clearHits → count cleared · all 0', shA2.uniforms.uHitFlash.value === 0 && shB.uniforms.uHitFlash.value === 0 && rim.getState().activeFlashes === 0);

  // 감쇠 · crit 색
  rim.hit(groupA);
  rim.update(0.06);
  check('rim update(0.06): flash decays to (1−0.5)² = 0.25', near(shA2.uniforms.uHitFlash.value, 0.25, 1e-9) && shB.uniforms.uHitFlash.value === 0);
  rim.update(0.06);
  check('rim update: flash 0 after duration · activeFlashes 0', shA2.uniforms.uHitFlash.value === 0 && rim.getState().activeFlashes === 0);
  rim.hit(groupB, { crit: true });
  check('rim hit crit: white flash color linear (r,g high)', shB.uniforms.uHitColor.value.r > 0.9 && shB.uniforms.uHitColor.value.g > 0.85 && shB.uniforms.uHitColor.value.b > 0.75 && rim.getState().hitColorCrit === '#fff2e6');
  rim.hit(groupB, { color: '#00ff00', strength: 3, duration: 0.2 });
  check('rim hit custom: color green · strength 3 · duration 0.2 recorded', near(shB.uniforms.uHitColor.value.g, 1, 1e-6) && shB.uniforms.uHitStrength.value === 3 && shB.uniforms.uHitFlash.value === 1);
  rim.update(0.1);
  check('rim hit custom duration 0.2: at 0.1 → flash 0.25 still active', near(shB.uniforms.uHitFlash.value, 0.25, 1e-9) && rim.getState().activeFlashes === 1);
  rim.update(0.1);
  check('rim hit custom duration 0.2: at 0.2 → 0', shB.uniforms.uHitFlash.value === 0);
  rim.clearHits();
  check('rim hit(null) → primary record flash · createMaterial uses primary record', rim.hit() === true && rim.hitUniforms.uHitFlash.value === 1);
  const ownedMat = rim.createMaterial({ color: 0x99aabb, roughness: 0.4, metalness: 0.8 });
  check('rim createMaterial → patched MeshStandardMaterial', ownedMat.isMeshStandardMaterial === true && String(ownedMat.customProgramCacheKey()).indexOf('v49_combat_shield_rim_v1') >= 0);
  const shOwned = { fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  ownedMat.onBeforeCompile(shOwned);
  check('rim createMaterial shader → primary record uniforms shared', shOwned.uniforms.uHitFlash === rim.hitUniforms.uHitFlash && shOwned.uniforms.uHitFlash.value === 1 && shOwned.uniforms.uHitColor === rim.hitUniforms.uHitColor);
  throwsType(() => rim.createMaterial({ bogus: 1 }), TypeError, 'rim createMaterial unknown key throws');
  rim.clearHits();

  // ── 육각 쉴드 · hitShield · 리플 ──
  rim.setShieldPosition(0, 1, 0);
  rim.setShieldScale(1.35);
  const dir = rim.hitShield([0, 2.5, 0]);
  check('rim hitShield: local dir normalized toward [0,1,0] for point above center', Array.isArray(dir) && Object.isFrozen(dir) && near(dir[1], 1, 1e-6) && near(dir[0], 0, 1e-6) && near(dir[2], 0, 1e-6));
  check('rim hitShield: ripple age 0 amp 1 · hitFlash 1 · uShieldHitDir set', rim.shieldUniforms.uShieldRipple.value.x === 0 && rim.shieldUniforms.uShieldRipple.value.y === 1 && rim.shieldUniforms.uShieldHitFlash.value === 1 && near(rim.shieldUniforms.uShieldHitDir.value.y, 1, 1e-6) && rim.getState().shield.rippleAmp === 1);
  const dirSide = rim.hitShield({ x: 1.5, y: 1.0, z: 0 });
  check('rim hitShield: object point → local dir [1,0,0]', dirSide && near(dirSide[0], 1, 1e-6) && near(dirSide[1], 0, 1e-6));
  check('rim hitShield invalid point → null', rim.hitShield([1, 2]) === null && rim.hitShield('x') === null && rim.hitShield(null) === null);
  rim.update(0.25);
  check('rim update: ripple age 0.25 · amp decays (1−0.25/1.1)^1.5 · hitFlash 1−0.25/0.35', near(rim.shieldUniforms.uShieldRipple.value.x, 0.25, 1e-9) && near(rim.shieldUniforms.uShieldRipple.value.y, Math.pow(1 - 0.25 / 1.1, 1.5), 1e-9) && near(rim.shieldUniforms.uShieldHitFlash.value, 1 - 0.25 / 0.35, 1e-9));
  rim.update(0.5);
  check('rim update: dt clamp 0.25 → age 0.5 · time accumulates', near(rim.shieldUniforms.uShieldRipple.value.x, 0.5, 1e-9) && near(rim.getState().shield.time, 0.82, 1e-9));
  for (let i = 0; i < 4; i += 1) rim.update(0.25);
  check('rim update: ripple ends after rippleLife 1.1 · amp 0 · hitFlash 0', rim.shieldUniforms.uShieldRipple.value.y === 0 && rim.shieldUniforms.uShieldHitFlash.value === 0 && rim.getState().shield.rippleAmp === 0);
  check('rim setRippleAge(0.55) → amp 0.5^1.5', near(rim.setRippleAge(0.55), Math.pow(0.5, 1.5), 1e-9) && near(rim.shieldUniforms.uShieldRipple.value.x, 0.55, 1e-9));
  check('rim setRippleAge(beyond) → amp 0 · active false', rim.setRippleAge(5) === 0 && rim.getState().shield.rippleAmp === 0);
  check('rim update invalid ignored · seek(t) sets shield time', rim.update(NaN) === null && rim.seek(9.25) === 9.25 && rim.shieldUniforms.uShieldTime.value === 9.25 && rim.update(0.25) && rim.getState().shield.time === 9.5);

  // ── 쉴드/림 setter ──
  check('rim setRippleSpeed 5 · clamp 99→12', rim.setRippleSpeed(5) === 5 && rim.setRippleSpeed(99) === 12 && rim.shieldUniforms.uShieldRipple.value.z === 12);
  check('rim setRippleWidth 0.4 · clamp 0→0.05', rim.setRippleWidth(0.4) === 0.4 && rim.setRippleWidth(0) === 0.05 && rim.shieldUniforms.uShieldRipple.value.w === 0.05);
  const oldGeo = rim.shieldMesh.geometry;
  let oldDisposed = 0;
  const oldDispose = oldGeo.dispose.bind(oldGeo);
  oldGeo.dispose = function wrappedDispose() { oldDisposed += 1; oldDispose(); };
  check('rim setShieldShape(capsule) → geometry swapped · old disposed · capsule caps', rim.setShieldShape('capsule') === 'capsule' && rim.shieldMesh.geometry !== oldGeo && oldDisposed === 1 && rim.shieldMesh.geometry.type === 'CapsuleGeometry' && rim.shieldMesh.geometry.attributes.position.count === 1050 && rim.getState().shield.shape === 'capsule');
  check('rim setShieldShape invalid / same → unchanged', rim.setShieldShape('box') === 'capsule' && rim.setShieldShape('capsule') === 'capsule');
  check('rim setShieldShape(sphere) back', rim.setShieldShape('sphere') === 'sphere' && rim.shieldMesh.geometry.type === 'SphereGeometry');
  check('rim setShieldEnabled false → visible false · uniform 0 · drawCalls 0 · true restores', rim.setShieldEnabled(false) === false && rim.shieldMesh.visible === false && rim.shieldUniforms.uShieldEnabled.value === 0 && rim.getStats().drawCallsAdded === 0 && rim.setShieldEnabled(true) === true && rim.shieldMesh.visible === true && rim.getStats().drawCallsAdded === 1);
  check('rim setShieldColor green · invalid false', rim.setShieldColor('#00ff00') === true && near(rim.shieldUniforms.uShieldColor.value.g, 1, 1e-6) && rim.setShieldColor('x') === false && rim.getState().shield.color === '#00ff00');
  check('rim setShieldOpacity 0.5 · clamp 9→1', rim.setShieldOpacity(0.5) === 0.5 && rim.setShieldOpacity(9) === 1 && rim.shieldUniforms.uShieldParams.value.x === 1);
  check('rim setShieldHexScale 9 → scaleV 9·0.55 · clamp 999→40', rim.setShieldHexScale(9) === 9 && near(rim.shieldUniforms.uShieldParams.value.y, 9) && near(rim.shieldUniforms.uShieldParams.value.z, 9 * 0.55) && rim.setShieldHexScale(999) === 40);
  check('rim setShieldLineWidth 0.12 · clamp 9→0.3', rim.setShieldLineWidth(0.12) === 0.12 && rim.setShieldLineWidth(9) === 0.3 && rim.shieldUniforms.uShieldParams.value.w === 0.3);
  check('rim setShieldPosition/Scale · clamp scale 0.1..10', rim.setShieldPosition(1, 2, 3) === true && rim.shieldMesh.position.x === 1 && rim.shieldMesh.position.y === 2 && rim.setShieldScale(2) === 2 && rim.shieldMesh.scale.x === 2 && rim.setShieldScale(999) === 10 && rim.setShieldPosition(NaN, 0, 0) === false);
  check('rim setHitDuration 0.3 · clamp 9→0.5', rim.setHitDuration(0.3) === 0.3 && rim.setHitDuration(9) === 0.5 && rim.getState().hitDuration === 0.5);
  check('rim setHitRimPower 3.5 → all records updated', rim.setHitRimPower(3.5) === 3.5 && shA2.uniforms.uHitRimPower.value === 3.5 && shB.uniforms.uHitRimPower.value === 3.5 && rim.hitUniforms.uHitRimPower.value === 3.5 && shA2.uniforms.uHitRimPower !== rim.hitUniforms.uHitRimPower);
  check('rim setHitStrength 2.2 → all records updated · clamp 99→6', rim.setHitStrength(2.2) === 2.2 && shB.uniforms.uHitStrength.value === 2.2 && rim.setHitStrength(99) === 6);
  check('rim setHitColor / setHitCritColor validated', rim.setHitColor('#112233') === true && rim.getState().hitColor === '#112233' && rim.setHitColor('x') === false && rim.setHitCritColor('#ffffff') === true && rim.getState().hitColorCrit === '#ffffff' && rim.setHitCritColor(null) === false);

  // ── detach / dispose ──
  check('rim detach(groupB) → 1 · restores material · groupB targets removed', rim.detach(groupB) === 1 && rim.getState().attachedMaterials === 3 && rim.getState().targets === 2 && matB.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && String(matB.customProgramCacheKey() || '').indexOf('v49_') < 0);
  const rep = rim.dispose();
  check('rim dispose report: unpatched 3 · shieldMaterials 1 · geometries 1 · textures 0 · removedFromParent 1 · errors 0', rep.disposed === true && rep.unpatchedMaterials === 3 && rep.shieldMaterials === 1 && rep.geometries === 1 && rep.textures === 0 && rep.removedFromParent === 1 && rep.errors === 0);
  check('rim dispose idempotent & state disposed', rim.dispose() === rep && rim.getState().disposed === true);
  check('rim after dispose: meshes restored · shield removed from scene · mesh hidden', matA2.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && String(matA2.customProgramCacheKey() || '').indexOf('v49_') < 0 && matA.onBeforeCompile === origOB && matA.customProgramCacheKey === origKey && scene.children.indexOf(rim.shieldMesh) < 0 && rim.shieldMesh.visible === false);
  check('rim after dispose: attach 0 · hit false · hitShield null · createMaterial null', rim.attach(meshA) === 0 && rim.hit() === false && rim.hitShield([0, 0, 0]) === null && rim.createMaterial() === null);
  const rim2 = createCombatShieldRim(THREE, { shieldShape: 'capsule' });
  check('rim2 capsule no-parent: geometry CapsuleGeometry · dispose removedFromParent 0', rim2.shieldMesh.geometry.type === 'CapsuleGeometry' && rim2.dispose().removedFromParent === 0 && rim2.dispose().errors === 0);
}

/* ════════════════════ 4. ③ TorchPlume3DV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizePlumeOptions('x'), TypeError, 'plume opts: non-object throws');
throwsType(() => normalizePlumeOptions({ bogus: 1 }), TypeError, 'plume opts: unknown key throws');
throwsType(() => normalizePlumeOptions({ maxTorches: 0 }), RangeError, 'plume opts: maxTorches range');
throwsType(() => normalizePlumeOptions({ maxTorches: 1.5 }), TypeError, 'plume opts: maxTorches int');
throwsType(() => normalizePlumeOptions({ flamesPerTorch: 9 }), RangeError, 'plume opts: flamesPerTorch range');
throwsType(() => normalizePlumeOptions({ flameHeight: 0.1 }), RangeError, 'plume opts: flameHeight range');
throwsType(() => normalizePlumeOptions({ opacity: 2 }), RangeError, 'plume opts: opacity range');
throwsType(() => normalizePlumeOptions({ emberFadeStart: 0 }), RangeError, 'plume opts: emberFadeStart range');
throwsType(() => normalizePlumeOptions({ lodNear: 20, lodFar: 10 }), RangeError, 'plume opts: lodNear < lodFar required');
throwsType(() => normalizePlumeOptions({ lodFar: 60, cullDist: 46 }), RangeError, 'plume opts: lodFar < cullDist required');
throwsType(() => normalizePlumeOptions({ flameCoreColor: 'white' }), TypeError, 'plume opts: flameCoreColor hex');
throwsType(() => normalizePlumeOptions({ seed: 1.5 }), TypeError, 'plume opts: seed int');
throwsType(() => normalizePlumeOptions({ parent: {} }), TypeError, 'plume opts: parent must be Object3D');
throwsType(() => normalizePlumeOptions({ name: '' }), TypeError, 'plume opts: empty name');
throwsType(() => validateTorchInput({ bogus: 1 }, 'addTorch'), TypeError, 'addTorch: unknown key throws');
throwsType(() => validateTorchInput({ scale: 0.1 }, 'addTorch'), RangeError, 'addTorch: scale range');
throwsType(() => validateTorchInput({ intensity: 5 }, 'addTorch'), RangeError, 'addTorch: intensity range');
throwsType(() => validateTorchInput({ x: NaN }, 'addTorch'), TypeError, 'addTorch: x NaN');
{
  const o = normalizePlumeOptions({ maxTorches: 3, flamesPerTorch: 4, smokePerTorch: 2, embersPerTorch: 3, flameHeight: 1.2, lodNear: 5, lodFar: 20, cullDist: 30, seed: 12, parent: new THREE.Scene() });
  check('plume opts: values & frozen', Object.isFrozen(o) && o.maxTorches === 3 && o.flamesPerTorch === 4 && o.smokePerTorch === 2 && o.embersPerTorch === 3 && o.flameHeight === 1.2 && o.lodNear === 5 && o.lodFar === 20 && o.cullDist === 30 && o.seed === 12 && o.parent && o.parent.isScene === true);
  const d = normalizePlumeOptions();
  check('plume opts: defaults', d.maxTorches === 4 && d.flamesPerTorch === 5 && d.smokePerTorch === 4 && d.embersPerTorch === 7 && d.flameHeight === 0.9 && d.smokeHeight === 1.9 && d.flicker === 0.55 && d.opacity === 1 && d.lodNear === 9 && d.lodFar === 28 && d.cullDist === 46 && d.emberFadeStart === 0.42 && d.flameCoreColor === '#fff0b8' && d.flameMidColor === '#ff8a2e' && d.flameTipColor === '#c63a12' && d.smokeColor === '#4a4038' && d.emberColor === '#ffb44a' && d.seed === 497);
  const tv = validateTorchInput({ x: 1, y: 2, z: 3, scale: 1.5, intensity: 1.25 }, 'addTorch');
  check('addTorch input validated: defaults & custom', JSON.stringify(validateTorchInput(undefined, 'addTorch')) === JSON.stringify({ x: 0, y: 0, z: 0, scale: 1, intensity: 1 }) && tv.x === 1 && tv.scale === 1.5 && tv.intensity === 1.25);

  // ── plumeLodCPU ──
  const lod5 = plumeLodCPU(5, {});
  const lod20 = plumeLodCPU(20, {});
  const lod30 = plumeLodCPU(30, {});
  const lod40 = plumeLodCPU(40, {});
  const lod50 = plumeLodCPU(50, {});
  check('plumeLod: near → lod 1 · mid between · ≥ lodFar → lod 0 · fade ~1 before cull fade', lod5.lod === 1 && lod20.lod > 0.05 && lod20.lod < 0.95 && lod30.lod === 0 && lod30.fade === 1 && lod30.culled === false && near(lod20.fade, 1, 1e-9));
  check('plumeLod: fade decreases approaching cull · culled beyond cullDist', lod40.fade > 0 && lod40.fade < 1 && lod50.fade === 0 && lod50.culled === true && near(lod20.fade, 1, 1e-9));

  // ── plumeFlickerCPU / plumeFlameCPU ──
  check('plumeFlicker: deterministic · within [0.48,1.08] · varies with t', plumeFlickerCPU(1.2, 0.33, 0.5) === plumeFlickerCPU(1.2, 0.33, 0.5) && (() => { for (let i = 0; i < 40; i += 1) { const f = plumeFlickerCPU(i * 0.13, 0.3, 0.2); if (f < 0.48 || f > 1.08) return false; } return true; })() && plumeFlickerCPU(1.2, 0.33, 0.5) !== plumeFlickerCPU(1.4, 0.33, 0.5));
  const fl0 = plumeFlameCPU(1.0, 0.33, 0.5, 0, {});
  const fl8 = plumeFlameCPU(1.0, 0.33, 0.5, 0.8, {});
  check('plumeFlame: sway 0 at base (h=0) · nonzero at h=0.8 · tongues 0.8..1.0', fl0.sway === 0 && Math.abs(fl8.sway) > 1e-3 && Math.abs(fl8.sway) <= 0.55 * 0.64 + 1e-6 && fl8.tongues >= 0.8 && fl8.tongues <= 1.0 && fl8.flick === plumeFlickerCPU(1.0, 0.33, 0.5));

  // ── plumeSmokeCPU / plumeEmberCPU ──
  const sm1 = plumeSmokeCPU(1.0, 0.0, 1, 10, 1, {});
  check('plumeSmoke: life = fract(t/2.6 + phase) · y = life·smokeHeight', near(sm1.life, 1.0 / 2.6, 1e-9) && near(sm1.y, sm1.life * 0.9 * 0 + sm1.life * PLUME_DEFAULTS.smokeHeight, 1e-9) && near(sm1.grow, (0.16 + (0.62 - 0.16) * sm1.life), 1e-9));
  const smA = plumeSmokeCPU(0.1, 0.0, 1, 10, 1, {});
  const smB = plumeSmokeCPU(0.9, 0.0, 1, 10, 1, {});
  check('plumeSmoke: rises & grows within cycle · fades in/out', smB.y > smA.y && smB.grow > smA.grow && smA.alphaMul > 0 && plumeSmokeCPU(2.55, 0.0, 1, 10, 1, {}).alphaMul < 0.05);
  const smWind = plumeSmokeCPU(1.0, 0.0, 1, 10, 1, { windX: 1, windZ: -1 });
  check('plumeSmoke: wind drift shifts x/z · intensity & opacity scale alpha', smWind.x > sm1.x && smWind.z < sm1.z && plumeSmokeCPU(1.0, 0.0, 1, 10, 0.5, {}).alphaMul < sm1.alphaMul && plumeSmokeCPU(1.0, 0.0, 1, 10, 1, { opacity: 0.5 }).alpha < sm1.alpha * 0.6);
  check('plumeSmoke: LOD reduces alpha near · culled → 0', plumeSmokeCPU(1.0, 0.0, 1, 30, 1, {}).alphaMul < sm1.alphaMul && plumeSmokeCPU(1.0, 0.0, 1, 50, 1, {}).alpha === 0 && plumeSmokeCPU(1.0, 0.0, 1, 50, 1, {}).culled === true);
  const em1 = plumeEmberCPU(1.0, 0.0, 1, 10, 1, {});
  const emA = plumeEmberCPU(0.05, 0.0, 1, 10, 1, {});
  const emB = plumeEmberCPU(0.9, 0.0, 1, 10, 1, {});
  check('plumeEmber: life = fract(t/1.35 + phase) · rises & spirals (angle 2.4·life)', near(em1.life, 1.0 / 1.35, 1e-9) && near(em1.y, em1.life * PLUME_DEFAULTS.smokeHeight * 0.85, 1e-9) && near(em1.ang, em1.life * 2.4, 1e-9) && emB.y > emA.y && em1.rad > emA.rad);
  check('plumeEmber: embers fade first on LOD (lod 0.3 → 0 · lod 0.5 → 1) · culled → 0', plumeEmberCPU(1.0, 0.2, 1, 20, 1, {}).emberLod === 0 && plumeEmberCPU(1.0, 0.2, 1, 10, 1, {}).emberLod === 1 && plumeEmberCPU(1.0, 0.2, 1, 50, 1, {}).alpha === 0);
}

/* ── 플룸 셰이더 소스 ── */
{
  check('plume vertex shader: instanced attributes + uniforms', ['attribute float aKind;', 'attribute float aIntensity;', 'attribute vec4 aSeed;', 'uniform float uTime;', 'uniform vec4 uPlumeParams;', 'uniform vec4 uPlumeLod;', 'uniform vec2 uPlumeWind;', 'uniform float uPlumeEnabled;'].every((s) => PLUME_VERTEX_SHADER.indexOf(s) >= 0));
  check('plume vertex shader: instanceMatrix culling (scale 0 · cullDist · LOD smoothstep)', PLUME_VERTEX_SHADER.indexOf('length( instanceMatrix[0].xyz )') >= 0 && PLUME_VERTEX_SHADER.indexOf('uPlumeLod.z ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }') >= 0 && PLUME_VERTEX_SHADER.indexOf('1.0 - smoothstep( uPlumeLod.x, uPlumeLod.y, v49Dist )') >= 0 && PLUME_VERTEX_SHADER.indexOf('1.0 - smoothstep( uPlumeLod.z * 0.72, uPlumeLod.z, v49Dist )') >= 0);
  check('plume vertex shader: 3 kind branches flame/smoke/ember + cycles', PLUME_VERTEX_SHADER.indexOf('if ( aKind < 0.5 )') >= 0 && PLUME_VERTEX_SHADER.indexOf('} else if ( aKind < 1.5 )') >= 0 && PLUME_VERTEX_SHADER.indexOf('fract( uTime / 2.6 + v49Phase )') >= 0 && PLUME_VERTEX_SHADER.indexOf('fract( uTime / 1.35 + v49Phase )') >= 0 && PLUME_VERTEX_SHADER.indexOf('smoothstep( uPlumeLod.w, min( 1.0, uPlumeLod.w + 0.25 ), v49Lod )') >= 0);
  check('plume vertex shader: world via modelMatrix·instanceMatrix · no texture sampler', PLUME_VERTEX_SHADER.indexOf('modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 )') >= 0 && PLUME_VERTEX_SHADER.indexOf('instanceMatrix * vec4( v49Lp, 1.0 )') >= 0 && !/sampler/.test(PLUME_VERTEX_SHADER) && !/texture/.test(PLUME_FRAGMENT_SHADER));
  check('plume fragment shader: premultiplied 3 kinds · discard · flame ramp/ember glow/smoke soft', ['if ( alpha <= 0.002 ) discard;', 'uPlumeFlameCore', 'uPlumeFlameMid', 'uPlumeFlameTip', 'uPlumeSmokeColor', 'uPlumeEmberColor', 'gl_FragColor = vec4( flame * a * ( 1.15 + 0.6 * center ), a );', 'gl_FragColor = vec4( sc * a, a );', 'gl_FragColor = vec4( ec * a, a );'].every((s) => PLUME_FRAGMENT_SHADER.indexOf(s) >= 0));
  check('plume fragment shader: uPlumeParams.w opacity · cameraPosition view dir', PLUME_FRAGMENT_SHADER.indexOf('float alpha = v49Alpha * uPlumeParams.w;') >= 0 && PLUME_FRAGMENT_SHADER.indexOf('normalize( cameraPosition - v49World )') >= 0);
}

/* ── 실 r147 createTorchPlume3D ── */
throwsType(() => createTorchPlume3D(null), TypeError, 'plume create: null THREE throws');
throwsType(() => createTorchPlume3D({}), TypeError, 'plume create: THREE without InstancedMesh throws');
{
  const scene = new THREE.Scene();
  const pl = createTorchPlume3D(THREE, { parent: scene });
  const st = pl.getState();
  check('plume default state & stats', st.torches === 0 && st.time === 0 && st.enabled === true && st.capacity === 64 && st.particlesPerTorch === 16 && st.flamesPerTorch === 5 && st.smokePerTorch === 4 && st.embersPerTorch === 7 && st.flameHeight === 0.9 && st.smokeHeight === 1.9 && st.flicker === 0.55 && st.opacity === 1
    && pl.stats.drawCallsAdded === 0 && pl.stats.textures === 0 && pl.stats.geometries === 1 && pl.stats.materials === 1 && pl.stats.instances === 64 && pl.stats.activeInstances === 0 && pl.stats.flameInstances === 20 && pl.stats.smokeInstances === 16 && pl.stats.emberInstances === 28);
  check('plume geometry: IcosahedronGeometry 240 verts + instanced attrs (aKind 1 · aIntensity 1 · aSeed 4)', pl.geometry.attributes.position.count === 240 && pl.attributes.aKind.isInstancedBufferAttribute === true && pl.attributes.aKind.count === 64 && pl.attributes.aKind.itemSize === 1 && pl.attributes.aIntensity.count === 64 && pl.attributes.aSeed.isInstancedBufferAttribute === true && pl.attributes.aSeed.count === 64 && pl.attributes.aSeed.itemSize === 4 && pl.geometry.attributes.aKind === pl.attributes.aKind && pl.geometry.attributes.aSeed === pl.attributes.aSeed);
  const kindsArr = pl.attributes.aKind.array;
  let kc0 = 0; let kc1 = 0; let kc2 = 0;
  for (let i = 0; i < kindsArr.length; i += 1) { if (kindsArr[i] === 0) kc0 += 1; else if (kindsArr[i] === 1) kc1 += 1; else if (kindsArr[i] === 2) kc2 += 1; }
  check('plume instance kind distribution: 20 flames · 16 smoke · 28 embers per capacity', kc0 === 20 && kc1 === 16 && kc2 === 28);
  const seedArr = pl.attributes.aSeed.array;
  let seedOk = true;
  for (let i = 0; i < 64; i += 1) { if (!(seedArr[i * 4] >= 0 && seedArr[i * 4] < 1) || !(seedArr[i * 4 + 2] >= 0 && seedArr[i * 4 + 2] < 1.2) || !(seedArr[i * 4 + 3] >= 0.72 && seedArr[i * 4 + 3] < 1.28)) seedOk = false; }
  check('plume instance seeds deterministic in range (seed [0,1) · phase [0,1.2) · scaleVar [0.72,1.28))', seedOk && pl.attributes.aKind.array === kindsArr);
  check('plume material: ShaderMaterial premultiplied CustomBlending · transparent · depthWrite false · DoubleSide', pl.material.isShaderMaterial === true && pl.material.transparent === true && pl.material.depthWrite === false && pl.material.depthTest === true && pl.material.side === THREE.DoubleSide
    && pl.material.blending === THREE.CustomBlending && pl.material.blendEquation === THREE.AddEquation && pl.material.blendSrc === THREE.OneFactor && pl.material.blendDst === THREE.OneMinusSrcAlphaFactor && pl.material.blendSrcAlpha === THREE.OneFactor && pl.material.blendDstAlpha === THREE.OneMinusSrcAlphaFactor && pl.material.vertexShader === PLUME_VERTEX_SHADER && pl.material.fragmentShader === PLUME_FRAGMENT_SHADER);
  check('plume mesh: InstancedMesh count 64 · zero matrices initially · frustumCulled false · renderOrder 6 · in scene', pl.mesh.isInstancedMesh === true && pl.mesh.count === 64 && pl.mesh.instanceMatrix.count === 64 && pl.mesh.instanceMatrix.array.length === 64 * 16 && pl.mesh.frustumCulled === false && pl.mesh.renderOrder === 6 && scene.children.indexOf(pl.mesh) >= 0
    && (() => { const m = new THREE.Matrix4(); pl.mesh.getMatrixAt(0, m); return m.elements[0] === 0 && m.elements[12] === 0; })());
  check('plume uniforms defaults', pl.uniforms.uTime.value === 0 && pl.uniforms.uPlumeParams.value.x === 0.9 && pl.uniforms.uPlumeParams.value.y === 1.9 && pl.uniforms.uPlumeParams.value.z === 0.55 && pl.uniforms.uPlumeParams.value.w === 1
    && pl.uniforms.uPlumeLod.value.x === 9 && pl.uniforms.uPlumeLod.value.y === 28 && pl.uniforms.uPlumeLod.value.z === 46 && pl.uniforms.uPlumeLod.value.w === 0.42
    && pl.uniforms.uPlumeWind.value.x === 0 && pl.uniforms.uPlumeWind.value.y === 0 && pl.uniforms.uPlumeEnabled.value === 1 && near(pl.uniforms.uPlumeFlameMid.value.r, hexLin('#ff8a2e')[0], 1e-6) && near(pl.uniforms.uPlumeEmberColor.value.b, hexLin('#ffb44a')[2], 1e-6));
  check('plume uniform name list all present', PLUME_UNIFORM_NAMES.every((k) => pl.uniforms[k] !== undefined));

  // ── addTorch / move / intensity / remove ──
  check('plume addTorch → slot 0 · torchCount 1 · activeInstances 16 · drawCalls 1', pl.addTorch({ x: 2, y: 3, z: 4, scale: 1.1, intensity: 1.2 }) === 0 && pl.getState().torches === 1 && pl.getStats().activeInstances === 16 && pl.getStats().drawCallsAdded === 1);
  const tm = new THREE.Matrix4();
  pl.mesh.getMatrixAt(0, tm);
  const tm15 = new THREE.Matrix4();
  pl.mesh.getMatrixAt(15, tm15);
  check('plume addTorch writes matrix (scale 1.1 · position 2,3,4) to its 16 instances', near(tm.elements[0], 1.1, 1e-6) && near(tm.elements[5], 1.1, 1e-6) && near(tm.elements[10], 1.1, 1e-6) && tm.elements[12] === 2 && tm.elements[13] === 3 && tm.elements[14] === 4 && tm15.elements[12] === 2 && tm15.elements[13] === 3);
  check('plume addTorch writes aIntensity for its 16 instances (1.2) & next untouched', near(pl.attributes.aIntensity.array[0], 1.2, 1e-6) && near(pl.attributes.aIntensity.array[15], 1.2, 1e-6) && pl.attributes.aIntensity.array[16] === 1);
  throwsType(() => pl.addTorch({ bogus: 1 }), TypeError, 'plume addTorch unknown key throws');
  throwsType(() => pl.addTorch({ scale: 9 }), RangeError, 'plume addTorch scale range throws');
  check('plume addTorch slot 1 · slot 2', pl.addTorch({ x: -2, y: 1.5, z: -1 }) === 1 && pl.addTorch({ x: 5 }) === 2 && pl.getState().torches === 3);
  check('plume moveTorch(0) updates matrices & clamps scale · invalid id false', pl.moveTorch(0, { x: 7, y: 2.5, z: -3, scale: 99 }) === true && near(pl.getState().slots[0].x, 7) && pl.getState().slots[0].scale === 4);
  pl.mesh.getMatrixAt(15, tm);
  check('plume moveTorch matrix translation updated', tm.elements[12] === 7 && tm.elements[13] === 2.5 && tm.elements[14] === -3 && pl.moveTorch(9, { x: 1 }) === false && pl.moveTorch(1, null) === false);
  check('plume setTorchIntensity(1, 1.8) → attr updated · clamp 9→2', pl.setTorchIntensity(1, 1.8) === 1.8 && near(pl.attributes.aIntensity.array[16], 1.8, 1e-6) && near(pl.attributes.aIntensity.array[31], 1.8, 1e-6) && pl.setTorchIntensity(1, 9) === 2 && pl.setTorchIntensity(9, 1) === -1);
  pl.mesh.getMatrixAt(16, tm);
  check('plume removeTorch(1) zeroes matrices · count 2 · returns true · again false', pl.removeTorch(1) === true && (() => { pl.mesh.getMatrixAt(16, tm); return tm.elements[0] === 0 && tm.elements[12] === 0; })() && pl.getState().torches === 2 && pl.removeTorch(1) === false && pl.getState().slots[1] === null);
  check('plume addTorch reuses freed slot 1', pl.addTorch({ x: 0, y: 1, z: 0 }) === 1 && pl.getState().torches === 3 && pl.getState().slots[1].y === 1);
  const pl1 = createTorchPlume3D(THREE, { maxTorches: 1 });
  check('plume maxTorches 1: second addTorch returns -1', pl1.addTorch({ x: 0, y: 0, z: 0 }) === 0 && pl1.addTorch({ x: 1, y: 0, z: 0 }) === -1);
  check('plume clearTorches: returns 1 · count 0 · drawCalls 0', pl1.clearTorches() === 1 && pl1.getState().torches === 0 && pl1.getStats().drawCallsAdded === 0);
  pl1.dispose();

  // ── setter ──
  check('plume setWind clamps [-2,2] · returns [x,z]', JSON.stringify(pl.setWind(1.5, -1.5)) === JSON.stringify([1.5, -1.5]) && JSON.stringify(pl.setWind(9, -9)) === JSON.stringify([2, -2]) && pl.uniforms.uPlumeWind.value.x === 2);
  const lr = pl.setLod(6, 22, 40, 0.5);
  check('plume setLod valid → [6,22,40,0.5] · invalid order → null (unchanged)', Array.isArray(lr) && lr[0] === 6 && lr[1] === 22 && lr[2] === 40 && lr[3] === 0.5 && pl.setLod(30, 10, 40) === null && pl.uniforms.uPlumeLod.value.y === 22 && pl.setLod(1, 40, 39) === null && pl.uniforms.uPlumeLod.value.z === 40);
  check('plume setLod clamps to ranges (lodNear 0→1 · cull 999→500)', (() => { const r = pl.setLod(0, 300, 999); return r && r[0] === 1 && r[1] === 300 && r[2] === 500; })());
  pl.setLod(9, 28, 46, 0.42);
  check('plume setFlameHeight 1.3 · clamp 99→3', pl.setFlameHeight(1.3) === 1.3 && pl.setFlameHeight(99) === 3 && pl.uniforms.uPlumeParams.value.x === 3);
  check('plume setSmokeHeight 2.5 · clamp 0→0.4', pl.setSmokeHeight(2.5) === 2.5 && pl.setSmokeHeight(0) === 0.4);
  check('plume setFlicker 0.8 · clamp 99→1.5', pl.setFlicker(0.8) === 0.8 && pl.setFlicker(99) === 1.5);
  check('plume setOpacity 0.7 · clamp 9→1', pl.setOpacity(0.7) === 0.7 && pl.setOpacity(9) === 1 && pl.uniforms.uPlumeParams.value.w === 1);
  check('plume setColors valid updates linear & state · invalid false', pl.setColors({ flameMidColor: '#00ff00', smokeColor: '#112233' }) === true && near(pl.uniforms.uPlumeFlameMid.value.g, 1, 1e-6) && pl.getState().colors.smokeColor === '#112233' && pl.getState().colors.emberColor === '#ffb44a' && pl.setColors({ flameMidColor: 'bad' }) === false && pl.setColors(null) === false);
  check('plume setEnabled false → uniform 0 · drawCalls 0 · true restores', pl.setEnabled(false) === false && pl.uniforms.uPlumeEnabled.value === 0 && pl.getStats().drawCallsAdded === 0 && pl.setEnabled(true) === true && pl.uniforms.uPlumeEnabled.value === 1 && pl.getStats().drawCallsAdded === 1);
  check('plume update clamps dt 0.5→0.25 · accumulates uTime · invalid ignored', pl.update(0.5) === 0.25 && pl.update(0.1) === 0.35 && pl.uniforms.uTime.value === 0.35 && pl.update(NaN) === 0.35);
  check('plume seek(t) sets time deterministically · negative → 0', pl.seek(12.5) === 12.5 && pl.uniforms.uTime.value === 12.5 && pl.seek(-4) === 0 && pl.getState().time === 0);
  check('plume state frozen & slots frozen', Object.isFrozen(pl.getState()) && Object.isFrozen(pl.getState().slots) && Object.isFrozen(pl.getState().colors) && Object.isFrozen(pl.stats));
  const rep = pl.dispose();
  check('plume dispose report: geometries 1 · materials 1 · textures 0 · removedFromParent 1 · errors 0', rep.disposed === true && rep.geometries === 1 && rep.materials === 1 && rep.textures === 0 && rep.removedFromParent === 1 && rep.errors === 0);
  check('plume dispose idempotent · mesh removed · state cleared', pl.dispose() === rep && scene.children.indexOf(pl.mesh) < 0 && pl.getState().disposed === true && pl.getState().torches === 0 && pl.getStats().drawCallsAdded === 0);
  check('plume after dispose: addTorch -1 · update ignored · setWind null', pl.addTorch({ x: 0, y: 0, z: 0 }) === -1 && pl.update(0.1) === 0 && pl.setWind(1, 1) === null);
}

/* ════════════════════ 5. 통합 — 3대 기능 동시 생성·컴파일·업데이트·dispose ════════════════════ */
{
  const scene = new THREE.Scene();
  const trail = createGroundTrailDeform(THREE, { surface: 'mud' });
  const rim = createCombatShieldRim(THREE, { parent: scene, shieldShape: 'capsule', shieldColor: '#ff7a3c' });
  const plume = createTorchPlume3D(THREE, { parent: scene, maxTorches: 2 });
  const groundMat = trail.createMaterial({ color: 0x4a3a2c, roughness: 0.92 });
  const heroMat = rim.createMaterial({ color: 0x9aa3b2, roughness: 0.45, metalness: 0.8 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 6, 12, 12), groundMat);
  const hero = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1, 4, 8), heroMat);
  scene.add(ground); scene.add(hero);
  const shG = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  groundMat.onBeforeCompile(shG);
  const shH = { fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  heroMat.onBeforeCompile(shH);
  trail.addPoints([[0, 0], [0.4, 0.3], [0.8, 0.6]]);
  rim.hit(hero);
  rim.hitShield([0.2, 1.2, 1.0]);
  plume.addTorch({ x: -1, y: 1.5, z: -1, scale: 1 });
  plume.addTorch({ x: 1, y: 1.5, z: -1, scale: 1.1, intensity: 1.3 });
  let ok = true;
  try {
    for (let i = 0; i < 20; i += 1) { trail.update(0.25); rim.update(0.25); plume.update(0.25); }
  } catch (e) { ok = false; }
  check('통합: 3대 기능 동시 생성·컴파일·업데이트 오류 0 (trail 5 uniform · rim 4 · shield 7 · plume 10)', ok && Object.keys(shG.uniforms).length === 5 && Object.keys(shH.uniforms).length === 4 && plume.addTorch({ x: 0, y: 0, z: 0 }) === -1);
  check('통합: trail fade 5s 후 mud 3점 strength 감소', trail.getPoints().every((p) => p.strength < 0.5));
  check('통합: rim update 5s → hits/flash 종료 · shield ripple 종료', rim.getState().activeFlashes === 0 && rim.getState().primaryFlash === 0 && rim.getState().shield.rippleAmp === 0 && near(rim.getState().shield.time, 5, 1e-9));
  check('통합: plume time 5s · torches 2 · drawCalls 1', plume.getState().time === 5 && plume.getStats().torches === 2 && plume.getStats().drawCallsAdded === 1 && plume.getStats().activeInstances === 32);
  const r1 = trail.dispose(); const r2 = rim.dispose(); const r3 = plume.dispose();
  check('통합: dispose 오류 0 · 신 3종 각 1회 해제', r1.errors === 0 && r1.disposed === true && r2.errors === 0 && r2.disposed === true && r3.errors === 0 && r3.disposed === true && scene.children.length === 2);
  check('통합: dispose 후 머티리얼 원복 · scene 정리(ground+hero만 남음)', String(groundMat.customProgramCacheKey() || '').indexOf('v49_') < 0 && String(heroMat.customProgramCacheKey() || '').indexOf('v49_') < 0 && scene.children.indexOf(ground) >= 0 && scene.children.indexOf(hero) >= 0 && scene.children.indexOf(rim.shieldMesh) < 0 && scene.children.indexOf(plume.mesh) < 0);
}

console.log('\n' + pass + ' PASS · ' + fail + ' FAIL');
if (fail > 0) process.exit(1);
