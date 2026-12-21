// test_darkchoco_v49_part2.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 2탄 「해안 물거품 · 마법진 장판 · 2본 발 접지 IK」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part2.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · 상대 import 만 · no window/document/eval) · 모듈 규격 · 프리셋 동결
//  · ① ShorelineFoamV49 — 셰이더 소스(FBM 4옥타브·박자 띠·젖은 스페큘러·톤맵) · 옵션 fail-closed ·
//       v4.7 깊이장 정합 정점 속성(aDepth/aEdge) · 확장 도메인 · 유니폼 · update/세터 · dispose 1회(멱등·예외 격리·부모 분리)
//  · ② MagicCircleDecalV49 — 4모드 GLSL(룬 링·충전 게이지 아크·헐스 필·힐 십자·버프 화살촉) · 옵션 fail-closed ·
//       1드로우콜(CircleGeometry 1 + ShaderMaterial 1 · Additive · toneMapped:false) · update 각도 · setCharge/Intensity/Visible/Position · dispose
//  · ③ FootIKV49 — solveTwoBoneIK 해석해(코사인 법칙·클램프·pole) · 지면 법선 유한차분 · 레이캐스트 표고 ·
//       실제 r147 Bone 리그(22본 좌표 규약)로 평지·경사(0.35x)·계단 충전 발 오차 0 · 골반 하강 · 발 지면 정렬 ·
//       restore 원복 정확 · weight 0/0.5 · 높이 함수 예외/NaN/벽 높이 무시 · groundMeshes 레이캐스트 접지 · scale 1.12 · dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  FOAM_PRESET_KEYS, FOAM_PRESETS, DEFAULT_FOAM_PRESET, FOAM_SIZE_RANGE, FOAM_SEGMENTS_RANGE, FOAM_SEED_RANGE,
  FOAM_MARGIN_RANGE, FOAM_INTENSITY_RANGE, FOAM_STRENGTH_RANGE, FOAM_SHADER_SOURCES, FOAM_VERTEX_SHADER, FOAM_FRAGMENT_SHADER,
  normalizeFoamOptions, createShorelineFoam,
  MAGIC_MODE_IDS, MAGIC_MODES, MAGIC_RANGES, MAGIC_SHADER_SOURCES, MAGIC_VERTEX_SHADER, MAGIC_FRAGMENT_SHADER,
  normalizeMagicOptions, createMagicCircleDecal,
  FOOT_IK_DEFAULTS, FOOT_IK_RANGES, FOOT_IK_BONE_KEYS,
  solveTwoBoneIK, groundNormalFromHeight, sampleGroundRaycast, normalizeFootIKOptions, createFootIK,
} from '../src/dungeon/darkchoco_waterfoam_decals_ik_v49.js';
import { WATER_PRESETS as W47_PRESETS, sampleWaterDepth as W47_depth, sampleWaterEdge as W47_edge } from '../src/dungeon/darkchoco_water_v47.js';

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
const allFinite = (arr) => { for (let i = 0; i < arr.length; i += 1) if (!Number.isFinite(arr[i])) return false; return true; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };

const SRC = readFileSync(new URL('../src/dungeon/darkchoco_waterfoam_decals_ik_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('only relative imports (no bare/three import)', (() => {
  const imports = [...SRC.matchAll(/^\s*import\s+[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
  return imports.length === 1 && imports[0] === './darkchoco_water_v47.js' && !/\brequire\s*\(/.test(SRC);
})());
check('module id/version', MODULE_ID === 'darkchoco_waterfoam_decals_ik_v49' && MODULE_VERSION === '49.0.0');
check('default export carries all three builders', V49 && V49.createShorelineFoam === createShorelineFoam
  && V49.createMagicCircleDecal === createMagicCircleDecal && V49.createFootIK === createFootIK
  && V49.solveTwoBoneIK === solveTwoBoneIK && V49.FOAM_PRESETS === FOAM_PRESETS && V49.MAGIC_MODES === MAGIC_MODES);
check('presets/modes deeply frozen', isFrozenDeep(FOAM_PRESETS) && isFrozenDeep(MAGIC_MODES) && Object.isFrozen(FOOT_IK_DEFAULTS) && Object.isFrozen(FOOT_IK_RANGES));
check('FOAM_PRESET_KEYS aligned with v4.7 water', JSON.stringify(FOAM_PRESET_KEYS) === JSON.stringify(['harbor', 'stream', 'puddle'])
  && FOAM_PRESET_KEYS.every((k) => FOAM_PRESETS[k].defaultWidth === W47_PRESETS[k].defaultWidth
    && FOAM_PRESETS[k].defaultLength === W47_PRESETS[k].defaultLength
    && FOAM_PRESETS[k].defaultSeed === W47_PRESETS[k].defaultSeed));
check('MAGIC_MODE_IDS exact', JSON.stringify(MAGIC_MODE_IDS) === JSON.stringify(['cast', 'telegraph', 'heal', 'buff'])
  && MAGIC_MODE_IDS.every((k, i) => MAGIC_MODES[k].index === i));

/* ════════════════════ 2. ① 물거품 셰이더 소스 · 프리셋 ════════════════════ */
const FVS = FOAM_SHADER_SOURCES.vertex;
const FFS = FOAM_SHADER_SOURCES.fragment;
check('foam vertex: aDepth/aEdge attributes · world pos varying', /attribute float aDepth;/.test(FVS) && /attribute float aEdge;/.test(FVS)
  && /varying vec3 vWorldPos;/.test(FVS) && /varying float vEdge;/.test(FVS));
check('foam fragment: FBM 4 octaves + value noise', /float fbm4\(vec2 p\)/.test(FFS) && /for \(int i = 0; i < 4; i\+\+\)/.test(FFS) && /float hash12\(vec2 p\)/.test(FFS));
check('foam fragment: lap band + secondary line + fleck', /float lap = sin\(uTime \* uFoamParams\.w/.test(FFS) && /float band2 =/.test(FFS) && /float fleck =/.test(FFS));
check('foam fragment: scrolling FBM coordinate', /vec2 fp = p \* uFoamDetail\.x - uFlowDir \* \(uTime \* uFoamDetail\.y/.test(FFS));
check('foam fragment: wet band + specular reflect', /float wetMask =/.test(FFS) && /vec3 R = reflect\(-V, N\)/.test(FFS) && /pow\(sdot, uWetParams\.z\)/.test(FFS) && /uSunColor \* \(\(sheen \+ glint\)/.test(FFS));
check('foam fragment: discards outside wet width & deep interior', /if \(edge < -wetWidth\) discard;/.test(FFS) && /if \(edge > 0\.0 && vDepth > 0\.995\) discard;/.test(FFS));
check('foam fragment: r147 tonemap + encodings include · no external sampler', /#include <tonemapping_fragment>/.test(FFS) && /#include <encodings_fragment>/.test(FFS) && !/sampler2D|texture2D|textureCube/.test(FVS + FFS));
check('foam fragment: no derivative extension dependency', !/dFdx|dFdy|fwidth/.test(FFS));

for (const key of FOAM_PRESET_KEYS) {
  const P = FOAM_PRESETS[key];
  check(key + ': foam band ordered (0.4 < start < end <= 0.95)', P.foamStart > 0.4 && P.foamStart < P.foamEnd && P.foamEnd <= 0.95);
  check(key + ': wet width & strengths valid', P.wetWidth > 0 && P.wetWidth <= 0.35 && P.foamStrength > 0 && P.wetStrength > 0
    && P.sheenStrength > 0 && P.sheenPower >= 8 && P.foamScale > 0.5 && P.foamSpeed >= 0 && P.lapSpeed > 0 && P.margin >= 0 && P.margin <= 0.4);
  check(key + ': colors #RRGGBB & sunDir unit', /^#[0-9a-f]{6}$/i.test(P.foamColor) && /^#[0-9a-f]{6}$/i.test(P.wetColor) && /^#[0-9a-f]{6}$/i.test(P.sunColor)
    && near(Math.hypot(P.sunDir[0], P.sunDir[1], P.sunDir[2]), 1, 1e-3));
  check(key + ': flowDir unit', near(Math.hypot(P.flowDir[0], P.flowDir[1]), 1, 1e-3));
}
check('stream foam faster than puddle/harbor', FOAM_PRESETS.stream.foamSpeed > FOAM_PRESETS.harbor.foamSpeed && FOAM_PRESETS.stream.foamSpeed > FOAM_PRESETS.puddle.foamSpeed
  && FOAM_PRESETS.stream.lapSpeed > FOAM_PRESETS.harbor.lapSpeed);
check('harbor foam widest scale band', FOAM_PRESETS.harbor.foamStrength > FOAM_PRESETS.puddle.foamStrength);

/* ════════════════════ 3. ① 옵션 fail-closed ════════════════════ */
const f0 = normalizeFoamOptions();
check('foam defaults: harbor preset & v4.7 sizes', f0.preset === 'harbor' && f0.width === 34 && f0.length === 24 && f0.segmentsX === 76 && f0.segmentsZ === 56 && f0.seed === 4703
  && f0.position[1] === 0.02 && f0.intensity === 1 && f0.margin === FOAM_PRESETS.harbor.margin);
throwsType(() => normalizeFoamOptions(null), TypeError, 'foam: null opts → TypeError');
throwsType(() => normalizeFoamOptions([]), TypeError, 'foam: array opts → TypeError');
throwsType(() => normalizeFoamOptions({ bogus: 1 }), TypeError, 'foam: unknown option → TypeError');
throwsType(() => normalizeFoamOptions({ preset: 'ocean' }), RangeError, 'foam: unknown preset → RangeError');
throwsType(() => normalizeFoamOptions({ preset: '__proto__' }), RangeError, 'foam: prototype preset → RangeError');
throwsType(() => normalizeFoamOptions({ width: 0.1 }), RangeError, 'foam: width min → RangeError');
throwsType(() => normalizeFoamOptions({ width: '5' }), TypeError, 'foam: width string → TypeError');
throwsType(() => normalizeFoamOptions({ length: Infinity }), TypeError, 'foam: length Infinity → TypeError');
throwsType(() => normalizeFoamOptions({ segmentsX: 7 }), RangeError, 'foam: segmentsX min → RangeError');
throwsType(() => normalizeFoamOptions({ segmentsZ: 201 }), RangeError, 'foam: segmentsZ max → RangeError');
throwsType(() => normalizeFoamOptions({ segmentsX: 12.5 }), TypeError, 'foam: segmentsX non-int → TypeError');
throwsType(() => normalizeFoamOptions({ seed: -1 }), RangeError, 'foam: seed negative → RangeError');
throwsType(() => normalizeFoamOptions({ seed: 4294967296 }), RangeError, 'foam: seed too large → RangeError');
throwsType(() => normalizeFoamOptions({ position: [1, 2] }), TypeError, 'foam: position length → TypeError');
throwsType(() => normalizeFoamOptions({ rotationY: NaN }), TypeError, 'foam: rotationY NaN → TypeError');
throwsType(() => normalizeFoamOptions({ intensity: 4 }), RangeError, 'foam: intensity max → RangeError');
throwsType(() => normalizeFoamOptions({ foamStrength: -1 }), RangeError, 'foam: foamStrength min → RangeError');
throwsType(() => normalizeFoamOptions({ wetStrength: 9 }), RangeError, 'foam: wetStrength max → RangeError');
throwsType(() => normalizeFoamOptions({ margin: 0.5 }), RangeError, 'foam: margin max → RangeError');
throwsType(() => normalizeFoamOptions({ sunDir: [0, 0, 0] }), RangeError, 'foam: sunDir zero → RangeError');
throwsType(() => normalizeFoamOptions({ sunColor: 'red' }), TypeError, 'foam: sunColor bad → TypeError');
throwsType(() => normalizeFoamOptions({ foamColor: '#fff' }), TypeError, 'foam: foamColor short hex → TypeError');
throwsType(() => normalizeFoamOptions({ wetColor: 0x112233 }), TypeError, 'foam: wetColor non-string → TypeError');
const fOk = normalizeFoamOptions({
  preset: 'stream', width: 8, length: 30, segmentsX: 24, segmentsZ: 40, seed: 99, position: [1, 0.03, -2], rotationY: 0.4,
  intensity: 1.3, foamStrength: 1.5, wetStrength: 0.7, sunDir: [0, 2, 0], sunColor: '#ffeedd', foamColor: '#ffffff', wetColor: '#101010', margin: 0.2,
});
check('foam valid options normalize', fOk.preset === 'stream' && fOk.width === 8 && fOk.seed === 99 && fOk.intensity === 1.3
  && near(fOk.sunDir[1], 1, 1e-9) && JSON.stringify(fOk.position) === '[1,0.03,-2]');

/* ════════════════════ 4. ① createShorelineFoam (실제 THREE r147) ════════════════════ */
throwsType(() => createShorelineFoam(null), TypeError, 'foam create: null THREE → TypeError');
throwsType(() => createShorelineFoam({}), TypeError, 'foam create: {} THREE → TypeError');
throwsType(() => createShorelineFoam({ ...THREE, ShaderMaterial: undefined }), TypeError, 'foam create: missing ShaderMaterial → TypeError');
throwsType(() => createShorelineFoam(THREE, { preset: 'ocean' }), RangeError, 'foam create: bad preset → RangeError');

const foamHandles = {};
for (const key of FOAM_PRESET_KEYS) {
  const P = FOAM_PRESETS[key];
  const h = createShorelineFoam(THREE, { preset: key });
  foamHandles[key] = h;
  const G = h.geometry;
  const A = G.attributes;
  const U = h.uniforms;
  const cols = h.segmentsX + 1;
  const rows = h.segmentsZ + 1;
  check(key + ': foam handle identity', h.kind === 'shoreline_foam' && h.preset === key && h.moduleId === MODULE_ID && h.ko === P.ko && h.seed === P.defaultSeed);
  check(key + ': foam single group/mesh', h.group.name === 'v49_shoreline_foam_' + key && h.group.children.length === 1 && h.mesh.geometry === G && h.mesh.material === h.material && h.mesh.renderOrder >= 1);
  check(key + ': foam stats 1 geometry/material/mesh/drawcall', h.stats.geometries === 1 && h.stats.materials === 1 && h.stats.meshes === 1 && h.stats.drawCalls === 1
    && h.stats.vertices === cols * rows && h.stats.triangles === h.segmentsX * h.segmentsZ * 2);
  check(key + ': foam has both foam & wet vertices', h.stats.foamVertices > 0 && h.stats.wetVertices > 0, h.stats);
  check(key + ': foam material flags', h.material.transparent === true && h.material.depthWrite === false && h.material.depthTest === true
    && h.material.side === THREE.DoubleSide && h.material.blending === THREE.NormalBlending
    && h.material.vertexShader === FOAM_VERTEX_SHADER && h.material.fragmentShader === FOAM_FRAGMENT_SHADER);
  check(key + ': foam geometry attributes', !!A.position && !!A.uv && !!A.aDepth && !!A.aEdge && G.index !== null
    && A.position.count === cols * rows && A.position.itemSize === 3 && A.aDepth.count === cols * rows && A.aEdge.count === cols * rows);
  check(key + ': foam index count', G.index.count === h.segmentsX * h.segmentsZ * 6);
  check(key + ': foam positions finite · y=0 · margin-extended domain', allFinite(A.position.array) && allFinite(A.aDepth.array) && allFinite(A.aEdge.array)
    && near(A.position.array[0], -(0.5 + h.margin) * h.width, 1e-3) && near(A.position.array[2], -(0.5 + h.margin) * h.length, 1e-3)
    && near(A.position.array[(cols * rows - 1) * 3], (0.5 + h.margin) * h.width, 1e-3));
  // 확장 격자 정점 2개의 (baseU, baseV) 를 복원해 v4.7 깊이장과 수치 일치 확인(웅덩이 정중앙은 atan2(0,0) 특이점이라 제외)
  const probeOk = [[Math.floor(cols * 0.35), Math.floor(rows * 0.62)], [Math.floor(cols * 0.72), Math.floor(rows * 0.28)]].every(([ii, jj]) => {
    const k = jj * cols + ii;
    const bu = -h.margin + (ii / h.segmentsX) * (1 + 2 * h.margin);
    const bv = -h.margin + (jj / h.segmentsZ) * (1 + 2 * h.margin);
    return near(A.aDepth.array[k], W47_depth(key, bu, bv, h.seed), 1e-4) && near(A.aEdge.array[k], W47_edge(key, bu, bv, h.seed), 1e-4);
  });
  check(key + ': foam aDepth/aEdge match v4.7 depth field', probeOk);
  check(key + ': foam uniforms initial', U.uTime.value === 0 && near(U.uIntensity.value, 1) && near(U.uFoamStrength.value, P.foamStrength)
    && near(U.uWetStrength.value, P.wetStrength) && near(U.uFoamParams.value[0], P.foamStart) && near(U.uFoamParams.value[1], P.foamEnd)
    && near(U.uFoamParams.value[2], P.foamPulse) && near(U.uFoamParams.value[3], P.lapSpeed) && near(U.uFoamDetail.value[0], P.foamScale)
    && near(U.uWetParams.value[0], P.wetWidth) && near(U.uWetParams.value[1], P.sheenStrength)
    && U.uFoamColor.value.length === 3 && U.uWetColor.value.length === 3 && U.uSunColor.value.length === 3
    && near(Math.hypot(U.uSunDir.value[0], U.uSunDir.value[1], U.uSunDir.value[2]), 1, 1e-4));

  // update · setters
  check(key + ': foam update valid', h.update(2.5) === 2.5 && U.uTime.value === 2.5 && h.getTime() === 2.5);
  check(key + ': foam update invalid ignored', h.update(NaN) === 2.5 && h.update(-2) === 2.5 && h.update(Infinity) === 2.5 && h.update('3') === 2.5 && U.uTime.value === 2.5);
  check(key + ': foam setIntensity clamp', h.setIntensity(2.2) === 2.2 && U.uIntensity.value === 2.2 && h.setIntensity(9) === 3 && h.setIntensity(-1) === 0 && h.setIntensity(NaN) === 0);
  check(key + ': foam setFoamStrength/setWetStrength', h.setFoamStrength(1.7) === 1.7 && U.uFoamStrength.value === 1.7 && h.setFoamStrength(99) === 3 && h.setWetStrength(0.4) === 0.4 && U.uWetStrength.value === 0.4);
  // 되돌리기
  h.setIntensity(1); h.setFoamStrength(P.foamStrength); h.setWetStrength(P.wetStrength);
  check(key + ': foam getState frozen & finite', Object.isFrozen(h.getState()) && h.getState().drawCalls === 1 && Number.isFinite(h.getState().intensity));
}

// dispose — 실제 THREE 이벤트 리스너로 정확히 1회 해제 확인 + 부모 씬 분리 + 멱등 + 예외 격리
{
  const h = foamHandles.harbor;
  const scene = new THREE.Scene();
  scene.add(h.group);
  let geoEv = 0; let matEv = 0;
  h.geometry.addEventListener('dispose', () => { geoEv += 1; });
  h.material.addEventListener('dispose', () => { matEv += 1; });
  const rep = h.dispose();
  check('foam dispose report', rep && rep.disposed === true && rep.geometries === 1 && rep.materials === 1 && rep.errors === 0 && Object.isFrozen(rep));
  check('foam dispose events exactly once · group emptied · parent removed', geoEv === 1 && matEv === 1 && h.group.children.length === 0 && h.group.parent === null && scene.children.length === 0 && h.isDisposed());
  const rep2 = h.dispose();
  check('foam dispose idempotent', rep2 === rep && geoEv === 1 && matEv === 1);
  check('foam update/setters after dispose ignored', h.update(9) === 2.5 && h.uniforms.uTime.value === 2.5 && h.setIntensity(0.5) === 1 && h.setFoamStrength(0.5) === FOAM_PRESETS.harbor.foamStrength);
}
{
  const h = foamHandles.stream; const rep = h.dispose(); const s2 = h.dispose();
  check('foam dispose stream idempotent & identical', rep === s2 && rep.geometries === 1 && rep.materials === 1 && h.isDisposed());
}
{
  const h = foamHandles.puddle;
  h.material.addEventListener('dispose', () => { throw new Error('material dispose listener boom'); });
  let geoEv = 0; h.geometry.addEventListener('dispose', () => { geoEv += 1; });
  const scene = new THREE.Scene(); scene.add(h.group);
  const rep = h.dispose();
  check('foam dispose exception isolated (geometry still disposed · report errors>=1 · group cleared)', geoEv === 1 && rep.geometries === 1 && rep.errors >= 1 && h.group.children.length === 0 && h.group.parent === null && h.dispose() === rep);
}
{
  // 독립 핸들: 생성 옵션 적용 & dispose 격리
  const a = createShorelineFoam(THREE, {
    preset: 'stream', width: 6, length: 24, segmentsX: 16, segmentsZ: 24, seed: 77, position: [2, 0.05, -1], rotationY: 0.6,
    intensity: 1.2, foamStrength: 1.4, wetStrength: 0.8, sunColor: '#ff0000', foamColor: '#ffffff', wetColor: '#000000', margin: 0.1,
  });
  const b = createShorelineFoam(THREE, { preset: 'puddle' });
  check('foam opts applied', a.group.position.x === 2 && a.group.position.y === 0.05 && a.group.position.z === -1 && a.group.rotation.y === 0.6
    && a.width === 6 && a.length === 24 && a.segmentsX === 16 && a.segmentsZ === 24 && a.seed === 77
    && near(a.uniforms.uIntensity.value, 1.2) && near(a.uniforms.uFoamStrength.value, 1.4) && near(a.uniforms.uWetStrength.value, 0.8)
    && near(a.uniforms.uSunColor.value[0], 1, 1e-4) && near(a.uniforms.uSunColor.value[1], 0, 1e-4));
  a.dispose();
  check('foam dispose isolation: b alive', a.isDisposed() && !b.isDisposed() && b.group.children.length === 1 && b.update(1.25) === 1.25);
  b.dispose();
  check('foam dispose isolation: b later clean', b.isDisposed() && b.group.children.length === 0);
}

/* ════════════════════ 5. ② 마법진 셰이더 소스 · 옵션 fail-closed ════════════════════ */
const MVS = MAGIC_SHADER_SOURCES.vertex;
const MFS = MAGIC_SHADER_SOURCES.fragment;
check('magic vertex: normalized plane varying', /varying vec2 vP;/.test(MVS) && /vP = position\.xy;/.test(MVS));
check('magic fragment: 4 mode branches', /uMode < 0\.5/.test(MFS) && /uMode < 1\.5/.test(MFS) && /uMode < 2\.5/.test(MFS) && /else \{/.test(MFS));
check('magic fragment: rotating rune band glyphs', /float runeBand\(float r, float a/.test(MFS) && /uRuneAngle/.test(MFS) && /uCastAngle/.test(MFS) && /segD\(q/.test(MFS));
check('magic fragment: telegraph charge gauge arc + ticks + head + fill', /float prog = fract\(\(-a \+ PI \* 0\.5\) \/ TAU \+ 1\.0\);/.test(MFS)
  && /float gauge = arcR \* step\(prog, ch\);/.test(MFS) && /float ticksLit =/.test(MFS) && /float head = /.test(MFS) && /float fill = /.test(MFS));
check('magic fragment: heal plus icons & rising waves', /boxD\(cp, vec2\(0\.075, 0\.018\)\)/.test(MFS) && /float waveR =/.test(MFS));
check('magic fragment: buff chevron arrows', /segD\(cp, vec2\(0\.020, 0\.062\), vec2\(0\.068, 0\.0\)\)/.test(MFS) && /float chev = /.test(MFS));
check('magic fragment: additive glow output · no external sampler/derivatives', /gl_FragColor = vec4\(col \* \(1\.15 \+ 0\.55 \* i\), i\);/.test(MFS) && !/sampler2D|texture2D|textureCube/.test(MVS + MFS) && !/dFdx|dFdy|fwidth/.test(MFS));

const m0 = normalizeMagicOptions();
check('magic defaults: cast preset', m0.mode === 'cast' && m0.radius === MAGIC_MODES.cast.defaultRadius && m0.charge === MAGIC_MODES.cast.charge
  && m0.runeCount === 24 && m0.y === 0.045 && m0.color === MAGIC_MODES.cast.color && m0.seed === 4917);
throwsType(() => normalizeMagicOptions(null), TypeError, 'magic: null opts → TypeError');
throwsType(() => normalizeMagicOptions({ nope: 1 }), TypeError, 'magic: unknown option → TypeError');
throwsType(() => normalizeMagicOptions({ mode: 'explode' }), RangeError, 'magic: unknown mode → RangeError');
throwsType(() => normalizeMagicOptions({ mode: 1 }), RangeError, 'magic: non-string mode → RangeError');
throwsType(() => normalizeMagicOptions({ radius: 0.1 }), RangeError, 'magic: radius min → RangeError');
throwsType(() => normalizeMagicOptions({ radius: 31 }), RangeError, 'magic: radius max → RangeError');
throwsType(() => normalizeMagicOptions({ radius: '2' }), TypeError, 'magic: radius string → TypeError');
throwsType(() => normalizeMagicOptions({ intensity: 0.1 }), RangeError, 'magic: intensity min → RangeError');
throwsType(() => normalizeMagicOptions({ charge: 1.1 }), RangeError, 'magic: charge max → RangeError');
throwsType(() => normalizeMagicOptions({ charge: -0.1 }), RangeError, 'magic: charge min → RangeError');
throwsType(() => normalizeMagicOptions({ runeCount: 7 }), RangeError, 'magic: runeCount min → RangeError');
throwsType(() => normalizeMagicOptions({ runeCount: 65 }), RangeError, 'magic: runeCount max → RangeError');
throwsType(() => normalizeMagicOptions({ runeCount: 12.5 }), TypeError, 'magic: runeCount non-int → TypeError');
throwsType(() => normalizeMagicOptions({ spin: 5 }), RangeError, 'magic: spin max → RangeError');
throwsType(() => normalizeMagicOptions({ pulseHz: 7 }), RangeError, 'magic: pulseHz max → RangeError');
throwsType(() => normalizeMagicOptions({ seed: -1 }), RangeError, 'magic: seed negative → RangeError');
throwsType(() => normalizeMagicOptions({ color: 'red' }), TypeError, 'magic: color bad → TypeError');
throwsType(() => normalizeMagicOptions({ hotColor: '#fff' }), TypeError, 'magic: hotColor short → TypeError');
throwsType(() => normalizeMagicOptions({ x: 501 }), RangeError, 'magic: x max → RangeError');
throwsType(() => normalizeMagicOptions({ y: 3 }), RangeError, 'magic: y max → RangeError');
const mOk = normalizeMagicOptions({ mode: 'telegraph', radius: 6, x: 3, y: 0.06, z: -4, intensity: 1.6, charge: 0.5, runeCount: 32, spin: 1.4, pulseHz: 2.5, seed: 12, color: '#ff0000', hotColor: '#ffff00' });
check('magic valid options normalize', mOk.mode === 'telegraph' && mOk.radius === 6 && mOk.x === 3 && mOk.z === -4 && mOk.charge === 0.5 && mOk.runeCount === 32 && mOk.color === '#ff0000');

/* ════════════════════ 6. ② createMagicCircleDecal (실제 THREE r147) ════════════════════ */
throwsType(() => createMagicCircleDecal(null), TypeError, 'magic create: null THREE → TypeError');
throwsType(() => createMagicCircleDecal({}), TypeError, 'magic create: {} THREE → TypeError');
throwsType(() => createMagicCircleDecal({ ...THREE, CircleGeometry: undefined }), TypeError, 'magic create: missing CircleGeometry → TypeError');
throwsType(() => createMagicCircleDecal(THREE, { mode: 'nope' }), RangeError, 'magic create: bad mode → RangeError');

const magicHandles = {};
for (const mode of MAGIC_MODE_IDS) {
  const M = MAGIC_MODES[mode];
  const h = createMagicCircleDecal(THREE, { mode, radius: 4, x: 1, y: 0.05, z: -2, seed: 55 });
  magicHandles[mode] = h;
  const U = h.uniforms;
  check(mode + ': magic handle identity', h.kind === 'magic_circle' && h.mode === mode && h.ko === M.ko && h.moduleId === MODULE_ID);
  check(mode + ': magic 1 drawcall (1 group child, 1 geo, 1 mat)', h.group.children.length === 1 && h.group.children[0] === h.mesh && h.stats.drawCalls === 1
    && h.stats.geometries === 1 && h.stats.materials === 1 && h.mesh.geometry === h.geometry && h.mesh.material === h.material);
  check(mode + ': magic geometry CircleGeometry(1,128) scaled to radius', h.geometry.type === 'CircleGeometry' && near(h.mesh.scale.x, 4) && near(h.mesh.scale.y, 4)
    && h.mesh.rotation.x === -Math.PI / 2 && h.group.position.x === 1 && h.group.position.z === -2 && h.group.position.y === 0.05);
  check(mode + ': magic additive emissive material (bloom-free)', h.material.isShaderMaterial === true && h.material.transparent === true && h.material.depthWrite === false
    && h.material.depthTest === true && h.material.blending === THREE.AdditiveBlending && h.material.side === THREE.FrontSide && h.material.toneMapped === false
    && h.material.vertexShader === MAGIC_VERTEX_SHADER && h.material.fragmentShader === MAGIC_FRAGMENT_SHADER);
  check(mode + ': magic uniforms initial', U.uMode.value === M.index && near(U.uCharge.value, M.charge) && near(U.uIntensity.value, M.intensity)
    && U.uRuneCount.value === M.runeCount && near(U.uPulseHz.value, M.pulseHz) && near(U.uSeed.value, 55.37)
    && U.uColor.value.isColor === true && U.uColor.value.getHexString() === new THREE.Color(M.color).getHexString()
    && U.uHot.value.getHexString() === new THREE.Color(M.hotColor).getHexString());
  // update(t)
  const s1 = h.update(2.5);
  check(mode + ': magic update(2.5) angles & time', s1.time === 2.5 && U.uTime.value === 2.5 && near(U.uCastAngle.value, 2.5 * 0.45 * M.spin, 1e-9)
    && near(U.uRuneAngle.value, -2.5 * 0.62 * M.spin, 1e-9));
  const s2 = h.update(NaN);
  check(mode + ': magic update invalid ignored', s2.time === 2.5 && U.uTime.value === 2.5 && h.update(-1).time === 2.5 && h.update(Infinity).time === 2.5 && h.update('1').time === 2.5);
  check(mode + ': magic setCharge clamp', h.setCharge(0.25) === 0.25 && U.uCharge.value === 0.25 && h.setCharge(1.5) === 1 && h.setCharge(-2) === 0
    && h.setCharge(0.7) === 0.7 && h.setCharge(NaN) === 0.7 && h.getCharge() === 0.7);
  check(mode + ': magic setIntensity clamp', h.setIntensity(2.0) === 2 && U.uIntensity.value === 2 && h.setIntensity(9) === 3 && h.setIntensity(0) === 0.2 && h.setIntensity(NaN) === 0.2);
  check(mode + ': magic setVisible', h.setVisible(false) === false && h.group.visible === false && h.setVisible(true) === true && h.group.visible === true);
  check(mode + ': magic setPosition valid/invalid', h.setPosition(2, 3, 0.1) === true && h.group.position.x === 2 && h.group.position.z === 3 && h.group.position.y === 0.1
    && h.setPosition(999, 0) === false && h.setPosition(NaN, 0) === false && h.group.position.x === 2);
  check(mode + ': magic getState frozen', Object.isFrozen(h.getState()) && h.getState().drawCalls === 1 && h.getState().mode === mode);
}
// dispose — 정확히 1회 · 멱등 · 이벤트 리스너 · 부모 분리 · 예외 격리 · 독립 핸들
{
  const h = magicHandles.telegraph;
  const scene = new THREE.Scene(); scene.add(h.group);
  let geoEv = 0; let matEv = 0;
  h.geometry.addEventListener('dispose', () => { geoEv += 1; });
  h.material.addEventListener('dispose', () => { matEv += 1; });
  const rep = h.dispose();
  check('magic dispose report & events once', rep.disposed === true && rep.geometries === 1 && rep.materials === 1 && rep.errors === 0 && Object.isFrozen(rep)
    && geoEv === 1 && matEv === 1 && h.group.children.length === 0 && h.group.parent === null && scene.children.length === 0 && h.isDisposed());
  check('magic dispose idempotent', h.dispose() === rep && geoEv === 1 && matEv === 1);
  check('magic after dispose ignored', h.update(5).time === 2.5 && h.uniforms.uTime.value === 2.5 && h.setCharge(0.1) === 0.7 && h.setIntensity(1) === 0.2 && h.setPosition(0, 0) === false);
}
for (const mode of ['cast', 'heal', 'buff']) {
  const h = magicHandles[mode]; const rep = h.dispose();
  check('magic dispose ' + mode + ' clean', rep.disposed === true && rep.geometries === 1 && rep.materials === 1 && h.dispose() === rep && h.isDisposed());
}
{
  const h = createMagicCircleDecal(THREE, { mode: 'heal', radius: 2 });
  h.material.addEventListener('dispose', () => { throw new Error('boom'); });
  let geoEv = 0; h.geometry.addEventListener('dispose', () => { geoEv += 1; });
  const rep = h.dispose();
  check('magic dispose exception isolated', geoEv === 1 && rep.geometries === 1 && rep.errors >= 1 && h.group.children.length === 0 && h.dispose() === rep);
}

/* ════════════════════ 7. ③ solveTwoBoneIK · 지면 법선 · 레이캐스트 순수 수학 ════════════════════ */
{
  const hip = [0, 1, 0]; const target = [0, 0.2, 0];
  const sol = solveTwoBoneIK(hip, target, 0.44, 0.385, [0, 0, 1]);
  check('IK reachable: end == target', sol && sol.clamped === false && near(dist3(sol.end, target), 0, 1e-9) && near(sol.reach, 0.8, 1e-9) && near(sol.reachRatio, 0.8 / 0.825, 1e-9));
  check('IK reachable: knee at thigh length & shin length', near(dist3(sol.knee, hip), 0.44, 1e-9) && near(dist3(sol.knee, target), 0.385, 1e-9));
  check('IK: pole hint bends knee toward +Z (forward)', sol.knee[2] > 0.09 && sol.knee[1] > 0.5 && sol.knee[1] < 0.7);
  check('IK: bend angle between 0 and 180 · straight leg → bend 0', sol.bendDeg > 20 && sol.bendDeg < 40
    && near(solveTwoBoneIK([0, 0.825, 0], [0, 0, 0], 0.44, 0.385, [0, 0, 1]).bendDeg, 0, 1e-4));
  // 도달 불가(멂) → 클램프
  const far = solveTwoBoneIK(hip, [0, -2, 0], 0.44, 0.385, [0, 0, 1]);
  check('IK too far clamped to max reach', far.clamped === true && near(dist3(far.end, hip), 0.825, 1e-9) && near(far.end[1], 1 - 0.825, 1e-9) && far.reach === 3);
  const nearTarget = solveTwoBoneIK(hip, [0, 0.99, 0], 0.44, 0.385, [0, 0, 1]);
  check('IK too close clamped to |l1-l2|', nearTarget.clamped === true && near(dist3(nearTarget.end, hip), Math.abs(0.44 - 0.385) + 1e-5, 1e-9));
  // 축과 평행한 pole → 결정론적 수직 (NaN 없음)
  const par = solveTwoBoneIK([0, 1, 0], [0, 0.2, 0], 0.44, 0.385, [0, -1, 0]);
  check('IK parallel pole deterministic & finite', par && par.knee.every(Number.isFinite) && near(dist3(par.knee, [0, 1, 0]), 0.44, 1e-9) && near(dist3(par.knee, [0, 0.2, 0]), 0.385, 1e-9));
  // pole 방향 반전 → 무릎이 반대쪽
  const back = solveTwoBoneIK(hip, target, 0.44, 0.385, [0, 0, -1]);
  check('IK pole flips knee side', back.knee[2] < -0.09 && sol.knee[2] > 0);
  // {x,y,z} 객체 입력 지원
  const objSol = solveTwoBoneIK({ x: 0, y: 1, z: 0 }, { x: 0, y: 0.2, z: 0 }, 0.44, 0.385, { x: 0, y: 0, z: 1 });
  check('IK accepts {x,y,z} objects', objSol && near(dist3(objSol.end, target), 0, 1e-9));
  // 잘못된 입력 → null
  check('IK invalid inputs → null', solveTwoBoneIK(null, target, 0.44, 0.385) === null && solveTwoBoneIK(hip, [1, 2], 0.44, 0.385) === null
    && solveTwoBoneIK(hip, target, 0, 0.385) === null && solveTwoBoneIK(hip, target, 0.44, -1) === null && solveTwoBoneIK(hip, target, NaN, 0.385) === null
    && solveTwoBoneIK(hip, target, 0.44, 0.385, ['a', 0, 0]) === null);
  // 결정론
  const s1 = solveTwoBoneIK(hip, target, 0.44, 0.385, [0, 0, 1]);
  const s2 = solveTwoBoneIK(hip, target, 0.44, 0.385, [0, 0, 1]);
  check('IK deterministic', JSON.stringify(s1) === JSON.stringify(s2));
}
{
  // 지면 법선 유한차분
  const flat = groundNormalFromHeight(() => 0.4, 1, 2);
  check('ground normal flat = [0,1,0]', flat && near(flat[0], 0, 1e-9) && near(flat[1], 1, 1e-9) && near(flat[2], 0, 1e-9));
  const slope = groundNormalFromHeight((x) => 0.35 * x, 0, 0);
  check('ground normal slope 0.35x', slope && slope[0] < -0.3 && near(slope[1], 1 / Math.hypot(0.35, 1), 1e-3) && slope[1] > 0.9);
  check('ground normal invalid heightFn → null', groundNormalFromHeight(null, 0, 0) === null && groundNormalFromHeight(() => NaN, 0, 0) === null
    && groundNormalFromHeight(() => { throw new Error('x'); }, 0, 0) === null);
}
{
  // 레이캐스트 표고 — 실제 r147 BoxGeometry 바닥
  const groundMesh = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 20), new THREE.MeshBasicMaterial());
  groundMesh.position.y = -0.2; // 윗면 y = 0
  groundMesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const y = sampleGroundRaycast(THREE, ray, [groundMesh], 1.5, -2.5, 3, 10);
  check('raycast ground height top face y=0', near(y, 0, 1e-6), y);
  check('raycast outside mesh → null', sampleGroundRaycast(THREE, ray, [groundMesh], 50, 0, 3, 10) === null);
  check('raycast above far → null', sampleGroundRaycast(THREE, ray, [groundMesh], 0, 0, 0.5, 0.2) === null);
  check('raycast invalid args → null', sampleGroundRaycast(null, ray, [groundMesh], 0, 0, 3, 10) === null
    && sampleGroundRaycast(THREE, ray, [], 0, 0, 3, 10) === null && sampleGroundRaycast(THREE, ray, [groundMesh], NaN, 0, 3, 10) === null);
}

/* ════════════════════ 8. ③ createFootIK — 실제 r147 Bone 리그 ════════════════════ */
// actors_3d_v47 22본 규약과 동일한 다리 좌표(자연 키 1.88 기준)
function buildLegRig(scale = 1, pos = [0, 0, 0]) {
  const root = new THREE.Group();
  root.name = 'v49_ik_test_root';
  root.position.set(pos[0], pos[1], pos[2]);
  root.scale.setScalar(scale);
  const B = {};
  const mk = (name, parent, p) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(p[0], p[1], p[2]); parent.add(b); B[name] = b; return b;
  };
  mk('pelvis', root, [0, 0.955, 0]);
  mk('thighL', B.pelvis, [0.105, -0.015, 0]);
  mk('shinL', B.thighL, [0, -0.44, 0]);
  mk('footL', B.shinL, [0, -0.385, 0]);
  mk('thighR', B.pelvis, [-0.105, -0.015, 0]);
  mk('shinR', B.thighR, [0, -0.44, 0]);
  mk('footR', B.shinR, [0, -0.385, 0]);
  root.updateMatrixWorld(true);
  return { root, bones: B };
}
function snapshotLocal(rig) {
  const out = { pelvis: rig.bones.pelvis.position.toArray(), q: {} };
  for (const k of FOOT_IK_BONE_KEYS) out.q[k] = rig.bones[k].quaternion.toArray();
  return out;
}
function sameLocal(rig, snap) {
  if (!near(rig.bones.pelvis.position.y, snap.pelvis[1], 1e-12) || !near(rig.bones.pelvis.position.x, snap.pelvis[0], 1e-12)) return false;
  return FOOT_IK_BONE_KEYS.every((k) => rig.bones[k].quaternion.toArray().every((v, i) => near(v, snap.q[k][i], 1e-12)));
}

// 옵션 fail-closed
{
  const { bones } = buildLegRig();
  const flat = () => 0;
  check('IK bone keys exact', JSON.stringify(FOOT_IK_BONE_KEYS) === JSON.stringify(['pelvis', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR']));
  throwsType(() => normalizeFootIKOptions(undefined), TypeError, 'IK opts: undefined → TypeError');
  throwsType(() => normalizeFootIKOptions({ heightFn: flat }), TypeError, 'IK opts: missing bones → TypeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, groundMeshes: [new THREE.Group()] }), TypeError, 'IK opts: both ground sources → TypeError');
  throwsType(() => normalizeFootIKOptions({ bones }), TypeError, 'IK opts: no ground source → TypeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: 'flat' }), TypeError, 'IK opts: heightFn non-function → TypeError');
  throwsType(() => normalizeFootIKOptions({ bones, groundMeshes: [] }), TypeError, 'IK opts: empty groundMeshes → TypeError');
  throwsType(() => normalizeFootIKOptions({ bones: { pelvis: bones.pelvis }, heightFn: flat }), TypeError, 'IK opts: incomplete bones → TypeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, ankleHeight: 0.01 }), RangeError, 'IK opts: ankleHeight min → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, ankleHeight: 1 }), RangeError, 'IK opts: ankleHeight max → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, pelvisFollow: 2 }), RangeError, 'IK opts: pelvisFollow max → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, maxReachRatio: 1 }), RangeError, 'IK opts: maxReachRatio max → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, footAlign: 1.5 }), RangeError, 'IK opts: footAlign max → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, maxFootAngleDeg: 90 }), RangeError, 'IK opts: maxFootAngleDeg max → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, maxStepHeight: 0 }), RangeError, 'IK opts: maxStepHeight min → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, weight: 2 }), RangeError, 'IK opts: weight max → RangeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, bogus: 1 }), TypeError, 'IK opts: unknown key → TypeError');
  throwsType(() => normalizeFootIKOptions({ bones, heightFn: flat, pelvisFollow: 'x' }), TypeError, 'IK opts: non-number → TypeError');
  throwsType(() => createFootIK(null, { bones, heightFn: flat }), TypeError, 'IK create: null THREE → TypeError');
  throwsType(() => createFootIK({}, { bones, heightFn: flat }), TypeError, 'IK create: {} THREE → TypeError');
  throwsType(() => createFootIK({ ...THREE, Quaternion: undefined }, { bones, heightFn: flat }), TypeError, 'IK create: missing Quaternion → TypeError');
  const noRay = { ...THREE, Raycaster: undefined };
  throwsType(() => createFootIK(noRay, { bones, groundMeshes: [new THREE.Group()] }), TypeError, 'IK create: groundMeshes without Raycaster → TypeError');
}

// ── 평지: 발이 지면(ankleHeight)에 정확히 닿고 골반이 살짝 내려간다
{
  const rig = buildLegRig(1);
  const ik = createFootIK(THREE, { bones: rig.bones, heightFn: () => 0, ankleHeight: 0.115 });
  const initialSnap = snapshotLocal(rig);
  check('IK flat: leg lengths calibrated from rig', near(ik.getLegLengths().L.l1, 0.44, 1e-9) && near(ik.getLegLengths().L.l2, 0.385, 1e-9)
    && near(ik.getLegLengths().R.l1, 0.44, 1e-9) && near(ik.getLegLengths().R.l2, 0.385, 1e-9));
  const rep = ik.update(0.016);
  check('IK flat: both legs valid & planted', rep.applied === true && rep.legs.L.valid && rep.legs.R.valid
    && near(rep.legs.L.footY, 0.115, 2e-4) && near(rep.legs.R.footY, 0.115, 2e-4) && rep.legs.L.error < 2e-4 && rep.legs.R.error < 2e-4,
    JSON.stringify(rep.legs.L));
  check('IK flat: pelvis drop = reach deficit ~0.004', rep.pelvisShiftY < 0 && near(rep.pelvisShiftY, -(0.44 + 0.385) * 0.005, 2e-4), rep.pelvisShiftY);
  check('IK flat: report frozen & time advanced', Object.isFrozen(rep) && Object.isFrozen(rep.legs) && Object.isFrozen(rep.legs.L) && near(rep.time, 0.016, 1e-12) && ik.isApplied());
  check('IK flat: invalid dt ignored (time stays)', ik.update(NaN).time === rep.time && ik.update(-1).time === rep.time && ik.update('x').time === rep.time);
  // restore → 로컬 변환 원복
  check('IK restore returns true', ik.restore() === true && ik.isApplied() === false && ik.restore() === false);
  check('IK restore leaves rig at original local transforms', sameLocal(rig, initialSnap));
  const flatRep = ik.update(0.016); // 동일 결과 재현성
  check('IK deterministic flat', near(flatRep.legs.L.footY, 0.115, 2e-4) && near(flatRep.legs.R.footY, 0.115, 2e-4) && near(flatRep.pelvisShiftY, rep.pelvisShiftY, 1e-12),
    JSON.stringify({ a: flatRep.pelvisShiftY, b: rep.pelvisShiftY, fy: flatRep.legs.L.footY }));
  ik.restore();
  check('IK restore (2nd) leaves rig at original local transforms', sameLocal(rig, initialSnap));
  const d = ik.dispose();
  check('IK dispose clean & idempotent', d.disposed === true && d.geometries === 0 && d.materials === 0 && Object.isFrozen(d) && ik.dispose() === d && ik.isDisposed() && ik.isApplied() === false);
  const repAfter = ik.update(1);
  check('IK after dispose returns last report', repAfter.applied === true && near(repAfter.time, 0.032, 1e-12));
}

// ── 경사(0.35x): 좌우 발 표고가 다르고, 무릎이 굽고, 발이 지면 법선으로 정렬
{
  const rig = buildLegRig(1);
  const slope = (x) => 0.35 * x;
  const ik = createFootIK(THREE, { bones: rig.bones, heightFn: slope, ankleHeight: 0.115 });
  const rep = ik.update(0.016);
  const L = rep.legs.L; const R = rep.legs.R;
  check('IK slope: left foot higher ground, right lower', L.valid && R.valid && near(L.groundY, 0.35 * 0.105, 1e-3) && near(R.groundY, -0.35 * 0.105, 1e-3) && L.groundY > R.groundY);
  check('IK slope: both feet planted at ground+ankle (error < 0.005)', L.error < 0.005 && R.error < 0.005 && near(L.footY, L.groundY + 0.115, 0.005) && near(R.footY, R.groundY + 0.115, 0.005),
    JSON.stringify({ Le: L.error, Re: R.error, Lf: L.footY, Rf: R.footY }));
  check('IK slope: pelvis lowered by reach deficit', rep.pelvisShiftY < -0.01 && rep.pelvisShiftY >= -0.45);
  check('IK slope: uphill knee bends more than downhill', L.bendDeg > R.bendDeg && L.bendDeg > 2);
  check('IK slope: feet aligned to ground normal (alignDot > 0.98)', L.alignDot > 0.98 && R.alignDot > 0.98 && L.groundNormal[0] < -0.3 && L.groundNormal[1] > 0.9,
    JSON.stringify({ La: L.alignDot, Ra: R.alignDot, n: L.groundNormal }));
  ik.restore(); ik.dispose();
}

// ── 계단: 한 발은 오르막 단, 다른 발은 아래 단 — 양발 접지 + 골반 하강
{
  const rig = buildLegRig(1);
  const stairs = (x, z) => (z > 0.20 ? 0.24 : (z < -0.20 ? -0.12 : 0));
  // 좌우 발의 z 위치를 다르게: 왼발은 앞(계단 위), 오른발은 뒤(아래 단)
  rig.bones.footL.parent.parent.position.z = 0; // thighL.z
  rig.bones.thighL.position.z = 0.30;
  rig.bones.thighR.position.z = -0.30;
  rig.root.updateMatrixWorld(true);
  const ik = createFootIK(THREE, { bones: rig.bones, heightFn: stairs, ankleHeight: 0.115 });
  const rep = ik.update(0.016);
  const L = rep.legs.L; const R = rep.legs.R;
  check('IK stairs: left on upper step 0.24 · right on lower step -0.12', L.valid && R.valid && near(L.groundY, 0.24, 1e-9) && near(R.groundY, -0.12, 1e-9), JSON.stringify({ Lg: L.groundY, Rg: R.groundY }));
  check('IK stairs: both feet reach their steps (error < 0.02)', L.error < 0.02 && R.error < 0.02 && near(L.footY, 0.24 + 0.115, 0.02) && near(R.footY, -0.12 + 0.115, 0.02),
    JSON.stringify({ Le: L.error, Re: R.error, Ly: L.footY, Ry: R.footY, p: rep.pelvisShiftY }));
  check('IK stairs: pelvis drop within clamps & not NaN', rep.pelvisShiftY <= 0.2 && rep.pelvisShiftY >= -0.45 && Number.isFinite(rep.pelvisShiftY), rep.pelvisShiftY);
  check('IK stairs: left knee bent (higher step)', L.bendDeg > 10 && Number.isFinite(L.bendDeg));
  ik.restore(); ik.dispose();
}

// ── 예외·무시 조건: 벽 높이(step-too-high) · 높이 함수 예외/NaN(no-ground)
{
  const rig = buildLegRig(1);
  const ik = createFootIK(THREE, { bones: rig.bones, heightFn: (x) => (x > 0 ? 5.0 : (x < -0.02 ? NaN : 0)), ankleHeight: 0.115 });
  const rep = ik.update(0.016);
  check('IK wall-height ignored (step-too-high) & NaN ground invalid (no-ground)', rep.legs.L.valid === false && rep.legs.L.reason === 'step-too-high'
    && rep.legs.R.valid === false && rep.legs.R.reason === 'no-ground', JSON.stringify({ L: rep.legs.L.reason, R: rep.legs.R.reason }));
  check('IK no valid legs → zero shift & still restorable', rep.pelvisShiftY === 0 && ik.restore() === true);
  ik.dispose();
  // 높이 함수가 던져도 예외 없이 무시
  const rig2 = buildLegRig(1);
  const ik2 = createFootIK(THREE, { bones: rig2.bones, heightFn: () => { throw new Error('terrain unavailable'); }, ankleHeight: 0.115 });
  const rep2 = ik2.update(0.016);
  check('IK throwing heightFn → no-ground (no exception)', rep2.legs.L.valid === false && rep2.legs.L.reason === 'no-ground' && rep2.legs.R.reason === 'no-ground');
  ik2.dispose();
}

// ── weight 0 / 0.5 · setWeight 클램프
{
  const rig = buildLegRig(1);
  const snap = snapshotLocal(rig);
  const ik = createFootIK(THREE, { bones: rig.bones, heightFn: () => 0.2, ankleHeight: 0.115, weight: 0 });
  check('IK weight initial 0', ik.getWeight() === 0);
  const rep0 = ik.update(0.016);
  check('IK weight 0: no shift & transforms untouched', rep0.pelvisShiftY === 0 && sameLocal(rig, snap) && rep0.legs.L.valid === true);
  ik.restore();
  check('IK setWeight clamps', ik.setWeight(0.5) === 0.5 && ik.setWeight(9) === 1 && ik.setWeight(-3) === 0 && ik.setWeight(NaN) === 0 && ik.getWeight() === 0);
  ik.setWeight(0.5);
  const repH = ik.update(0.016);
  check('IK weight 0.5: half pelvis shift', repH.pelvisShiftY !== 0 && Math.abs(repH.pelvisShiftY) <= FOOT_IK_DEFAULTS.pelvisDownMax);
  ik.dispose();
  check('IK dispose restores pose', sameLocal(rig, snap));
}

// ── groundMeshes 레이캐스트 접지 (실제 r147 Mesh) · scale 1.12 액터
{
  const rig = buildLegRig(1.12, [0, 0, 0]);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(30, 0.4, 30), new THREE.MeshBasicMaterial());
  floor.position.y = -0.2; // 윗면 y = 0
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.6), new THREE.MeshBasicMaterial());
  step.position.set(0, 0.30, 0.9); // 윗면 y = 0.6 · z 0.6..1.2 (발 위치 z=0 에서는 바닥이 먼저 맞는다)
  const scene = new THREE.Scene(); scene.add(floor); scene.add(step); scene.updateMatrixWorld(true);
  const ankle = 0.115 * 1.12;
  const ik = createFootIK(THREE, { bones: rig.bones, groundMeshes: [floor, step], ankleHeight: ankle, rayFromY: 2, rayLength: 6 });
  check('IK raycast: scaled leg lengths (×1.12)', near(ik.getLegLengths().L.l1, 0.44 * 1.12, 1e-6) && near(ik.getLegLengths().L.l2, 0.385 * 1.12, 1e-6));
  const rep = ik.update(0.016);
  const L = rep.legs.L; const R = rep.legs.R;
  check('IK raycast floor: feet grounded at y=ankle', L.valid && R.valid && near(L.groundY, 0, 1e-4) && near(R.groundY, 0, 1e-4)
    && near(L.footY, ankle, 3e-3) && near(R.footY, ankle, 3e-3) && L.error < 3e-3 && R.error < 3e-3,
    JSON.stringify({ Lg: L.groundY, Lf: L.footY, Le: L.error, Rf: R.footY, Re: R.error }));
  check('IK raycast flat normal ≈ [0,1,0] · alignDot > 0.999', L.groundNormal[1] > 0.999 && L.alignDot > 0.999 && R.alignDot > 0.999);
  ik.restore(); ik.dispose();
  // 계단 메시 위: 액터를 계단 위(z=0.9)로 옮겨 발이 y=0.6 에 닿는지
  rig.root.position.set(0, 0.6, 0.9); rig.root.updateMatrixWorld(true);
  const ik2 = createFootIK(THREE, { bones: rig.bones, groundMeshes: [floor, step], ankleHeight: ankle, rayFromY: 2, rayLength: 6 });
  const rep2 = ik2.update(0.016);
  check('IK raycast step mesh: both feet on step top y=0.6', rep2.legs.L.valid && rep2.legs.R.valid && near(rep2.legs.L.groundY, 0.6, 1e-4) && near(rep2.legs.R.groundY, 0.6, 1e-4)
    && near(rep2.legs.L.footY, 0.6 + ankle, 3e-3) && near(rep2.legs.R.footY, 0.6 + ankle, 3e-3), JSON.stringify({ Lg: rep2.legs.L.groundY, Lf: rep2.legs.L.footY }));
  ik2.restore(); ik2.dispose();
}

// ── restore 없이 연속 update(누적 없음) · 호스트가 다시 애니메이션한 뼈는 새 기준 유지
{
  const rig = buildLegRig(1);
  const ik = createFootIK(THREE, { bones: rig.bones, heightFn: () => 0, ankleHeight: 0.115 });
  const r1 = ik.update(0.016);
  const r2 = ik.update(0.016);
  check('IK consecutive update without restore is stable (no drift)', near(r2.legs.L.footY, 0.115, 2e-4) && near(r2.legs.R.footY, 0.115, 2e-4)
    && near(r2.pelvisShiftY, r1.pelvisShiftY, 1e-9) && r2.legs.L.error < 2e-4);
  const animQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.05);
  rig.bones.thighL.quaternion.copy(animQ);
  rig.root.updateMatrixWorld(true);
  const r3 = ik.update(0.016);
  ik.restore();
  check('IK host re-animated bone kept as base (no clobber)', near(rig.bones.thighL.quaternion.x, animQ.x, 1e-9) && near(rig.bones.thighL.quaternion.w, animQ.w, 1e-9)
    && near(r3.legs.L.footY, 0.115, 2e-4));
  ik.dispose();
}

// ── calibrate 재측정 · 통계 · config 동결
{
  const rig = buildLegRig(1);
  const ik = createFootIK(THREE, { bones: rig.bones, heightFn: () => 0 });
  check('IK stats & config frozen', ik.stats.bones === 7 && ik.stats.legs === 2 && ik.stats.geometries === 0 && Object.isFrozen(ik.stats) && Object.isFrozen(ik.config)
    && ik.kind === 'foot_ik' && ik.moduleId === MODULE_ID);
  ik.update(0.016);
  check('IK calibrate while applied restores then remeasures', ik.calibrate() === true && ik.isApplied() === false && near(ik.getLegLengths().L.l1, 0.44, 1e-9));
  ik.dispose();
}

console.log(`\nV49_PART2 TESTS: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
