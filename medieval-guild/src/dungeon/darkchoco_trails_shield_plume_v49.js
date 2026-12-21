// darkchoco_trails_shield_plume_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.7 (차기 9탄)
//   「실시간 지면 발자국 패임 · 피격 림 플래시 & 육각 에너지 쉴드 · 3D 횃불 불씨/연기 플룸」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~8탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0 · Math.random 없음 · DOM 없음 · 결정론 · HalfFloat/렌더타깃 0.
//
//  ■ ① GroundTrailDeformV49 — createGroundTrailDeform(THREE, opts) — 실시간 지면 눈/진흙/모래 발자국 패임 (1드로우콜 패치)
//    · 캐릭터/보스 이동 궤적을 최대 32포인트 링버퍼(32×1 RGBA Float DataTexture · 자체 1장)로 담아
//      지면 MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 인플레이스 패치로 전달한다(추가 메시·추가 드로우콜 0).
//    · 버텍스 셰이더가 각 지면 정점의 월드 XZ 와 32포인트를 비교해 press = max( (1 − smoothstep(r·innerFrac, r, d)) · strength ) 와
//      rim = max( press·(1−press)·4 ) 를 구하고, transformed −= objectNormal · press·deformDepth 로 지면을 살짝 패이게 한다.
//      (INSTANCING 반영 · 월드 좌표는 modelMatrix 로 계산 · 원래 픽셀/드로우콜 변화 없음 · mobile safe: NEAREST Float 샘플만 사용)
//    · 프래그먼트는 varying press/rim 으로 diffuseColor.rgb *= mix(1, uTrailTint, press·darken) + uTrailRimColor·rim·rimStrength —
//      안쪽은 어두운 젖음/그림자 톤, 가장자리는 살짝 밝은 압축 림(눈·모래). 표면 프리셋 snow · mud · sand.
//    · 앵커: 버텍스 `#include <common>` · `#include <begin_vertex>`, 프래그먼트 `#include <common>` · `#include <map_fragment>`.
//    · 데이터: DataTexture(32, 1, RGBAFormat, FloatType) · 각 텍셀 (x, z, radius, strength) · addPoint 가 head 를 돌며 덮어쓰고
//      update(dt≤0.25) 가 strength 를 1/trailLife 씩 감쇠 · strength ≤ 0.001 은 셰이더가 건너뜀 · clearTrail 로 비움.
//    · 옵션(fail-closed): surface · deformDepth · darken · rimStrength · innerFrac · pointRadius · pointStrength · trailLife ·
//      tint · rimColor · name.
//    · 런타임: attach(mesh|material|group) · detach(target) · createMaterial(params) · addPoint(x,z,{radius,strength}) · addPoints(list) ·
//      clearTrail · getPoints · setSurface · setDeformDepth · setDarken · setRimStrength · setInnerFrac · setPointRadius ·
//      setPointStrength · setTrailLife · setTint · setRimColor · setEnabled · update(dt≤0.25) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: trailSampleCPU · trailApplyCPU · injectTrailVertex · injectTrailFragment · normalizeTrailOptions.
//
//  ■ ② CombatShieldRimV49 — createCombatShieldRim(THREE, opts) — 피격 히트 플래시 & 육각형 에너지 쉴드 셰이더
//    · 0.12s 흰/붉은 림 플래시(스태거 피드백) — MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 인플레이스 패치(추가 드로우콜 0).
//      프래그먼트 `#include <output_fragment>` 뒤에서 fresnel rim = pow(1 − |N·V|, uHitRimPower) 를 gl_FragColor.rgb 에 가산.
//      대상(target)마다 독립 레코드( uniform 4: uHitFlash · uHitRimPower · uHitStrength · uHitColor )를 배정해 한 대상을 맞혀도
//      다른 대상은 깜빡이지 않는다. hit(target, { crit?, color?, strength?, duration?, point? }) → flash = 1,
//      update(dt≤0.25) 가 rimFlashCPU(elapsed, duration) = (1 − t)² 로 감쇠시켜 duration(기본 0.12s) 뒤 0.
//      crit:true 면 흰색(hitColorCrit), 기본은 붉은색(hitColor).
//    · 육각형 에너지 쉴드 — 마법사/보스용 반투명 3D 쉴드 구(SphereGeometry) / 캡슐(CapsuleGeometry) ShaderMaterial 1개(1드로우콜 · 텍스처 0 · Additive).
//      uv 기반 절차 육각 타일(셀 엣지 라인 + 셀별 해시 펄스) · fresnel 림 · 피격 지점 파동 리플(uShieldHitDir 로컬 방향 기준
//      각거리 ang 에서 exp(−(ang − age·speed)² / width²)·amp 링) · 피격 순간 쉴드 섬광(uShieldHitFlash).
//      hitShield(pointWorld) 가 월드 피격점을 쉴드 로컬 단위방향으로 바꿔 uShieldHitDir 에 저장.
//    · 옵션(fail-closed): hitColor · hitColorCrit · hitRimPower · hitStrength · hitDuration · shieldShape('sphere'|'capsule') ·
//      shieldColor · shieldOpacity · shieldHexScale · shieldHexAspect · shieldLineWidth · rippleSpeed · rippleWidth · rippleAmp ·
//      rippleLife · shieldFlashTime · parent · name.
//    · 런타임: attach/detach/createMaterial · hit(target,opts) · clearHits · setHitDuration · setHitRimPower · setHitStrength ·
//      setHitColor · setHitCritColor · hitShield(point) · setRippleAge · setRippleSpeed · setRippleWidth · setShieldShape ·
//      setShieldEnabled · setShieldColor · setShieldOpacity · setShieldHexScale · setShieldLineWidth · setShieldPosition ·
//      setShieldScale · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·부모 분리·재질 원복).
//    · 순수 함수: rimFlashCPU · rimFresnelCPU · rimApplyCPU · shieldHexCPU · shieldRippleAmpCPU · shieldRippleCPU · shieldApplyCPU ·
//      injectRimFragment · normalizeShieldOptions · normalizeRimOptions.
//
//  ■ ③ TorchPlume3DV49 — createTorchPlume3D(THREE, opts) — 3D 던전 횃불 불씨·연기 플룸 (인스턴스드 1드로우콜)
//    · 모든 횃불의 모든 입자(3D 화염 혀 · 상승 연기 기둥 · 불씨 스파크)를 단일 InstancedMesh 1드로우콜로 그린다(지오 1 · 재질 1 · 텍스처 0).
//      기본 지오는 IcosahedronGeometry(1,1) 을 버텍스 셰이더에서 종류별로 변형:
//        kind 0 화염 혀 — 구를 물방울(teardrop)로 빼고 tipTaper·flick·sway·tongues 로 흔들리는 3D 불꽃 혀(다중 인스턴스로 여러 혀)
//        kind 1 연기 퍼프 — 2.6s 주기로 상승·팽창·바람 편류하는 반투명 연기(아래쪽은 불빛으로 따뜻하게)
//        kind 2 불씨 스파크 — 1.35s 주기로 나선 상승하며 흔들리는 작은 발광 스파크
//      인스턴스별 aKind · aSeed(seed, order, phase, scaleVar) · aIntensity(InstancedBufferAttribute) · 모든 애니메이션 GPU 시간 uTime.
//    · 거리 LOD·자동 페이드 — 카메라↔인스턴스 중심 거리로 lod = 1 − smoothstep(lodNear, lodFar, d),
//      fade = 1 − smoothstep(cullDist·0.72, cullDist, d), d > cullDist 는 클립 밖으로 컬링 · 불씨는 emberFadeStart 위에서 먼저 사라짐.
//    · 혼합: CustomBlending(One, OneMinusSrcAlpha · premultiplied) — 화염/불씨는 가산처럼 밝게, 연기는 어둡게 얹힌다(투명 · depthWrite false · DoubleSide).
//    · 옵션(fail-closed): maxTorches · flamesPerTorch · smokePerTorch · embersPerTorch · flameHeight · smokeHeight · flicker · opacity ·
//      windX · windZ · lodNear · lodFar · cullDist · emberFadeStart · flameCoreColor · flameMidColor · flameTipColor · smokeColor ·
//      emberColor · seed · parent · name.
//    · 런타임: addTorch({x,y,z,scale,intensity}) · moveTorch(id,{x,y,z,scale}) · setTorchIntensity(id,v) · removeTorch(id) · clearTorches ·
//      setWind(x,z) · setLod(near,far,cull,emberStart) · setFlameHeight · setSmokeHeight · setFlicker · setOpacity · setColors ·
//      setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·부모 분리).
//    · 순수 함수: plumeLodCPU · plumeFlickerCPU · plumeFlameCPU · plumeSmokeCPU · plumeEmberCPU · normalizePlumeOptions.
//
//  · 생성 옵션·구조 입력은 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프.
//  · 검증: qa/test_darkchoco_v49_part9.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part9_preview.html + qa/smoke_darkchoco_v49_part9.py (Playwright WebGL2 1920×1080 실렌더 시트)
//          → /workspace/downloads/darkchoco-v49-part9.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_trails_shield_plume_v49';
export const MODULE_VERSION = '49.7.0';

const TAU = Math.PI * 2;
const DEG2RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
/** a→b 구간 smoothstep(x). a === b 이면 계단. */
function sstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}
/** 결정론 정수 해시 [0,1) — 정수 좌표 + 정수 시드. */
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 생성자/상수가 필요합니다');
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntRange(v, range, name, label) {
  if (!isFiniteNum(v) || !isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v) throw new TypeError(label + ': name 은 비어 있지 않은 문자열이어야 합니다');
  return v;
}
function readParent(v, label) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || typeof v.add !== 'function') throw new TypeError(label + ': parent 는 Object3D(.add) 여야 합니다');
  return v;
}
const MATERIAL_PARAM_KEYS = Object.freeze([
  'color', 'roughness', 'metalness', 'map', 'normalMap', 'normalScale', 'emissive', 'emissiveIntensity',
  'opacity', 'transparent', 'side', 'flatShading', 'vertexColors', 'envMapIntensity', 'aoMap', 'aoMapIntensity',
  'alphaTest', 'wireframe', 'name', 'userData', 'depthWrite', 'depthTest', 'toneMapped', 'fog', 'roughnessMap', 'metalnessMap',
]);
function assertMaterialParams(params, label) {
  if (params === undefined || params === null) return {};
  if (!isPlainObject(params)) throw new TypeError(label + ': createMaterial params 는 객체여야 합니다');
  for (const k of Object.keys(params)) {
    if (MATERIAL_PARAM_KEYS.indexOf(k) < 0) throw new TypeError(label + ': createMaterial 알 수 없는 파라미터 ' + k);
  }
  return params;
}
function collectTargetMaterials(target, out) {
  if (!target) return;
  if (Array.isArray(target)) { for (const t of target) collectTargetMaterials(t, out); return; }
  if (target.isMaterial) { out.push(target); return; }
  if (target.isObject3D && typeof target.traverse === 'function') {
    target.traverse((node) => {
      if (!node || !node.material) return;
      if (Array.isArray(node.material)) { for (const m of node.material) out.push(m); } else out.push(node.material);
    });
  }
}
function isSupportedStandardMaterial(mat) {
  return !!mat && !Array.isArray(mat) && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true) && typeof mat.onBeforeCompile === 'function';
}
/** 공용 onBeforeCompile 패치 키트 — 공유 uniform 세트로 Standard/PhysicalMaterial 인플레이스 패치. */
function createPatchKit(cfg) {
  const records = new Map(); // material → { onBeforeCompile, customProgramCacheKey }
  let patchSeq = 0;
  let compileCount = 0;
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupportedStandardMaterial(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    records.set(mat, { onBeforeCompile: prevOB, customProgramCacheKey: prevKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49KitOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader[cfg.shaderFlag] === patchId) return;
      shader[cfg.shaderFlag] = patchId;
      shader.vertexShader = cfg.injectVertex(shader.vertexShader);
      shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49KitCacheKey() {
      const base = typeof prevKey === 'function' ? String(prevKey.call(this) || '') : '';
      return base + '|' + cfg.patchKey;
    };
    mat.needsUpdate = true;
    return true;
  }
  function unpatchMaterial(mat) {
    const rec = records.get(mat);
    if (!rec) return false;
    mat.onBeforeCompile = rec.onBeforeCompile;
    mat.customProgramCacheKey = rec.customProgramCacheKey;
    records.delete(mat);
    mat.needsUpdate = true;
    return true;
  }
  function attach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let added = 0;
    for (const m of mats) if (patchMaterial(m)) added += 1;
    return added;
  }
  function detach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let removed = 0;
    for (const m of mats) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  function removeAll() {
    let removed = 0;
    for (const m of Array.from(records.keys())) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  return {
    attach, detach, patchMaterial, unpatchMaterial, removeAll, records,
    get attachedCount() { return records.size; },
    get compiledCount() { return compileCount; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① GroundTrailDeformV49 — 실시간 지면 눈/진흙/모래 발자국 패임
   ════════════════════════════════════════════════════════════════════════ */
export const TRAIL_MAX_POINTS = 32;

/** 표면 프리셋 — snow(눈 파임·푸른 그림자·밝은 압축 림) · mud(진흙 깊은 패임·젖은 검정) · sand(모래 얕은 패임·젖은 모래색). */
export const TRAIL_SURFACES = Object.freeze({
  snow: Object.freeze({
    deformDepth: 0.085, darken: 0.5, rimStrength: 0.045, innerFrac: 0.24,
    pointRadius: 0.44, pointStrength: 0.95, trailLife: 11, tint: '#7c92bd', rimColor: '#a8bce0',
  }),
  mud: Object.freeze({
    deformDepth: 0.115, darken: 0.66, rimStrength: 0.035, innerFrac: 0.3,
    pointRadius: 0.48, pointStrength: 1.0, trailLife: 9, tint: '#3b2b1d', rimColor: '#8a6f50',
  }),
  sand: Object.freeze({
    deformDepth: 0.06, darken: 0.42, rimStrength: 0.04, innerFrac: 0.26,
    pointRadius: 0.46, pointStrength: 0.9, trailLife: 7, tint: '#6f5b3b', rimColor: '#d8c49a',
  }),
});
export const TRAIL_DEFAULTS = Object.freeze(Object.assign({ surface: 'snow' }, TRAIL_SURFACES.snow, { name: 'v49_ground_trail' }));
export const TRAIL_RANGES = Object.freeze({
  deformDepth: Object.freeze([0, 0.4]), darken: Object.freeze([0, 1]), rimStrength: Object.freeze([0, 1]),
  innerFrac: Object.freeze([0.05, 0.9]), pointRadius: Object.freeze([0.08, 1.5]), pointStrength: Object.freeze([0.05, 1]),
  trailLife: Object.freeze([1, 60]),
});
const TRAIL_OPTION_KEYS = Object.freeze([
  'surface', 'deformDepth', 'darken', 'rimStrength', 'innerFrac', 'pointRadius', 'pointStrength', 'trailLife', 'tint', 'rimColor', 'name',
]);
export const TRAIL_UNIFORM_NAMES = Object.freeze([
  'uTrailTex', 'uTrailMeta', 'uTrailParams', 'uTrailTint', 'uTrailRimColor',
]);

export const TRAIL_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'uniform highp sampler2D uTrailTex;',
    'uniform vec4 uTrailMeta;',       // (count, head, enabled, reserved)
    'uniform vec4 uTrailParams;',     // (deformDepth, darken, rimStrength, innerFrac)
    'varying float v49TrailPress;',
    'varying float v49TrailRim;',
    'void v49TrailSampleXY( vec2 xz, out float press, out float rim ) {',
    '  press = 0.0;',
    '  rim = 0.0;',
    '  if ( uTrailMeta.z < 0.5 ) return;',
    '  int v49TrailCnt = int( uTrailMeta.x + 0.5 );',
    '  for ( int i = 0; i < 32; i++ ) {',
    '    if ( i >= v49TrailCnt ) break;',
    '    vec4 pt = texture2D( uTrailTex, vec2( ( float( i ) + 0.5 ) / 32.0, 0.5 ) );',
    '    float s = pt.w;',
    '    if ( s <= 0.001 ) continue;',
    '    float r = max( pt.z, 0.001 );',
    '    float d = distance( xz, pt.xy );',
    '    float f = ( 1.0 - smoothstep( r * uTrailParams.w, r, d ) ) * s;',
    '    press = max( press, f );',
    '    rim = max( rim, f * ( 1.0 - f ) * 4.0 );',
    '  }',
    '}',
  ].join('\n'),
  vertexMain: [
    'vec4 v49TrailWP4 = vec4( transformed, 1.0 );',
    '#ifdef USE_INSTANCING',
    '  v49TrailWP4 = instanceMatrix * v49TrailWP4;',
    '#endif',
    'vec3 v49TrailWP = ( modelMatrix * v49TrailWP4 ).xyz;',
    'float v49TrailP = 0.0;',
    'float v49TrailR = 0.0;',
    'v49TrailSampleXY( v49TrailWP.xz, v49TrailP, v49TrailR );',
    'if ( uTrailMeta.z > 0.5 ) {',
    '  transformed -= objectNormal * ( v49TrailP * uTrailParams.x );',
    '}',
    'v49TrailPress = v49TrailP;',
    'v49TrailRim = v49TrailR;',
  ].join('\n'),
  fragmentPars: [
    'uniform vec4 uTrailParams;',
    'uniform vec3 uTrailTint;',
    'uniform vec3 uTrailRimColor;',
    'varying float v49TrailPress;',
    'varying float v49TrailRim;',
  ].join('\n'),
  fragmentInject: [
    '{',
    '  float v49TrailPc = clamp( v49TrailPress, 0.0, 1.0 );',
    '  float v49TrailRc = clamp( v49TrailRim, 0.0, 1.0 );',
    '  if ( v49TrailPc > 0.0005 ) {',
    '    diffuseColor.rgb *= mix( vec3( 1.0 ), uTrailTint, v49TrailPc * uTrailParams.y );',
    '    diffuseColor.rgb += uTrailRimColor * ( v49TrailRc * uTrailParams.z );',
    '  }',
    '}',
  ].join('\n'),
  programKey: 'v49-ground-trail-deform-1',
});
const TRAIL_PATCH_KEY = 'v49_ground_trail_deform_v1';

export function injectTrailVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectTrailVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49TrailSampleXY') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectTrailVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <begin_vertex>') < 0) throw new Error('injectTrailVertex: #include <begin_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + TRAIL_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TRAIL_SHADER_SOURCES.vertexMain);
  return out;
}
export function injectTrailFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectTrailFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uTrailRimColor') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectTrailFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <map_fragment>') < 0) throw new Error('injectTrailFragment: #include <map_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + TRAIL_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <map_fragment>', '#include <map_fragment>\n' + TRAIL_SHADER_SOURCES.fragmentInject);
  return out;
}

export function normalizeTrailOptions(opts) {
  const label = 'normalizeTrailOptions';
  const o = assertOptionKeys(opts, TRAIL_OPTION_KEYS, label);
  let surface = TRAIL_DEFAULTS.surface;
  if (o.surface !== undefined) {
    if (typeof o.surface !== 'string' || !hasOwn(TRAIL_SURFACES, o.surface)) throw new TypeError(label + ': surface 는 snow|mud|sand 중 하나여야 합니다');
    surface = o.surface;
  }
  const base = TRAIL_SURFACES[surface];
  const R = TRAIL_RANGES;
  const pick = (k) => (o[k] === undefined ? base[k] : readNumRange(o[k], R[k], k, label));
  const deformDepth = pick('deformDepth');
  const darken = pick('darken');
  const rimStrength = pick('rimStrength');
  const innerFrac = pick('innerFrac');
  const pointRadius = pick('pointRadius');
  const pointStrength = pick('pointStrength');
  const trailLife = pick('trailLife');
  const tint = o.tint === undefined ? base.tint : readHexColor(o.tint, 'tint', label);
  const rimColor = o.rimColor === undefined ? base.rimColor : readHexColor(o.rimColor, 'rimColor', label);
  const name = readName(o.name, TRAIL_DEFAULTS.name, label);
  return Object.freeze({ surface, deformDepth, darken, rimStrength, innerFrac, pointRadius, pointStrength, trailLife, tint, rimColor, name });
}

/** CPU 미러용 옵션 해석 — 누락 키는 프리셋/기본값으로 채운다(예외 없음). */
function trailOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const surface = typeof s.surface === 'string' && hasOwn(TRAIL_SURFACES, s.surface) ? s.surface : TRAIL_DEFAULTS.surface;
  const base = TRAIL_SURFACES[surface];
  const pick = (k) => (isFiniteNum(s[k]) ? s[k] : base[k]);
  const tint = typeof s.tint === 'string' && HEX_RE.test(s.tint) ? s.tint : base.tint;
  const rimColor = typeof s.rimColor === 'string' && HEX_RE.test(s.rimColor) ? s.rimColor : base.rimColor;
  return {
    surface, deformDepth: pick('deformDepth'), darken: pick('darken'), rimStrength: pick('rimStrength'), innerFrac: pick('innerFrac'),
    pointRadius: pick('pointRadius'), pointStrength: pick('pointStrength'), trailLife: pick('trailLife'),
    tintLinear: hexToLinear(tint), rimColorLinear: hexToLinear(rimColor),
    enabled: s.enabled === undefined ? true : !!s.enabled,
  };
}

/** 지면 점 (x,z) 에서 32포인트 링버퍼의 press·rim·색 배수·깊이 — GPU v49TrailSampleXY + fragment 미러. */
export function trailSampleCPU(x, z, points, opts) {
  const o = trailOptsCPU(opts);
  let press = 0;
  let rim = 0;
  if (o.enabled) {
    const list = Array.isArray(points) ? points : [];
    for (const p of list) {
      let px; let pz; let pr; let ps;
      if (Array.isArray(p)) { px = p[0]; pz = p[1]; pr = p[2]; ps = p[3]; }
      else if (p && typeof p === 'object') { px = p.x; pz = p.z; pr = p.radius; ps = p.strength; }
      else continue;
      if (!isFiniteNum(px) || !isFiniteNum(pz) || !isFiniteNum(ps) || ps <= 0.001) continue;
      const r = Math.max(isFiniteNum(pr) ? pr : 0.001, 0.001);
      const d = Math.hypot(x - px, z - pz);
      const f = (1 - sstep(r * o.innerFrac, r, d)) * ps;
      if (f > press) press = f;
      const rr = f * (1 - f) * 4;
      if (rr > rim) rim = rr;
    }
  }
  const pc = clamp(press, 0, 1);
  const rc = clamp(rim, 0, 1);
  const k = pc * o.darken;
  const colorMul = [lerp(1, o.tintLinear[0], k), lerp(1, o.tintLinear[1], k), lerp(1, o.tintLinear[2], k)];
  const rgbAdd = [o.rimColorLinear[0] * rc * o.rimStrength, o.rimColorLinear[1] * rc * o.rimStrength, o.rimColorLinear[2] * rc * o.rimStrength];
  return { press: pc, rim: rc, depth: pc * o.deformDepth, colorMul, rgbAdd };
}
/** 종합 적용 미러 — rgb 를 패인 지면 색(어두운 젖음/그림자 톤 + 압축 림)으로 변조. */
export function trailApplyCPU(rgb, x, z, points, opts) {
  const s = trailSampleCPU(x, z, points, opts);
  return [
    rgb[0] * s.colorMul[0] + s.rgbAdd[0],
    rgb[1] * s.colorMul[1] + s.rgbAdd[1],
    rgb[2] * s.colorMul[2] + s.rgbAdd[2],
  ];
}

export function createGroundTrailDeform(THREE, opts) {
  const label = 'darkchoco_trails_shield_plume_v49.createGroundTrailDeform';
  assertThree(THREE, ['DataTexture', 'Vector4', 'Color', 'MeshStandardMaterial', 'FloatType', 'RGBAFormat', 'NearestFilter', 'ClampToEdgeWrapping'], label);
  const o = normalizeTrailOptions(opts);
  const trailData = new Float32Array(TRAIL_MAX_POINTS * 4); // [x, z, radius, strength] × 32
  const tex = new THREE.DataTexture(trailData, TRAIL_MAX_POINTS, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.name = 'V49TrailRing32';
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  const U = {
    uTrailTex: { value: tex },
    uTrailMeta: { value: new THREE.Vector4(0, 0, 1, 0) }, // (count, head, enabled, reserved)
    uTrailParams: { value: new THREE.Vector4(o.deformDepth, o.darken, o.rimStrength, o.innerFrac) },
    uTrailTint: { value: new THREE.Color().fromArray(hexToLinear(o.tint)) },
    uTrailRimColor: { value: new THREE.Color().fromArray(hexToLinear(o.rimColor)) },
  };
  const state = {
    time: 0, head: 0, count: 0, pushed: 0, enabled: true, surface: o.surface,
    pointRadius: o.pointRadius, pointStrength: o.pointStrength, trailLife: o.trailLife, name: o.name,
  };
  let disposed = false;
  let report = null;

  const kit = createPatchKit({
    uniforms: U, uniformNames: TRAIL_UNIFORM_NAMES, patchKey: TRAIL_PATCH_KEY, shaderFlag: '__v49TrailPatchId',
    injectVertex: injectTrailVertex, injectFragment: injectTrailFragment,
  });

  function attach(target) {
    if (disposed || !target) return 0;
    return kit.attach(target);
  }
  function detach(target) {
    if (disposed || !target) return 0;
    return kit.detach(target);
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }

  function addPoint(x, z, popts) {
    if (disposed || !isFiniteNum(x) || !isFiniteNum(z)) return -1;
    let radius = state.pointRadius;
    let strength = state.pointStrength;
    if (popts && typeof popts === 'object') {
      if (isFiniteNum(popts.radius)) radius = clamp(popts.radius, TRAIL_RANGES.pointRadius[0], TRAIL_RANGES.pointRadius[1]);
      if (isFiniteNum(popts.strength)) strength = clamp(popts.strength, TRAIL_RANGES.pointStrength[0], TRAIL_RANGES.pointStrength[1]);
    }
    const slot = state.head;
    const base = slot * 4;
    trailData[base] = x;
    trailData[base + 1] = z;
    trailData[base + 2] = radius;
    trailData[base + 3] = strength;
    state.head = (state.head + 1) % TRAIL_MAX_POINTS;
    if (state.count < TRAIL_MAX_POINTS) state.count += 1;
    state.pushed += 1;
    U.uTrailMeta.value.x = state.count;
    U.uTrailMeta.value.y = state.head;
    tex.needsUpdate = true;
    return slot;
  }
  function addPoints(list) {
    if (disposed || !Array.isArray(list)) return 0;
    let n = 0;
    for (const p of list) {
      let x; let z; let po;
      if (Array.isArray(p)) { x = p[0]; z = p[1]; po = { radius: p[2], strength: p[3] }; }
      else if (p && typeof p === 'object') { x = p.x; z = p.z; po = { radius: p.radius, strength: p.strength }; }
      else continue;
      if (addPoint(x, z, po) >= 0) n += 1;
    }
    return n;
  }
  function clearTrail() {
    if (disposed) return false;
    trailData.fill(0);
    state.head = 0;
    state.count = 0;
    U.uTrailMeta.value.x = 0;
    U.uTrailMeta.value.y = 0;
    tex.needsUpdate = true;
    return true;
  }
  function getPoints() {
    const out = [];
    for (let i = 0; i < TRAIL_MAX_POINTS; i += 1) {
      const b = i * 4;
      if (trailData[b + 3] > 0) {
        out.push(Object.freeze({ x: trailData[b], z: trailData[b + 1], radius: trailData[b + 2], strength: trailData[b + 3] }));
      }
    }
    return Object.freeze(out);
  }

  function setSurface(kind) {
    if (disposed || typeof kind !== 'string' || !hasOwn(TRAIL_SURFACES, kind)) return state.surface;
    const p = TRAIL_SURFACES[kind];
    state.surface = kind;
    state.pointRadius = p.pointRadius;
    state.pointStrength = p.pointStrength;
    state.trailLife = p.trailLife;
    U.uTrailParams.value.set(p.deformDepth, p.darken, p.rimStrength, p.innerFrac);
    U.uTrailTint.value.fromArray(hexToLinear(p.tint));
    U.uTrailRimColor.value.fromArray(hexToLinear(p.rimColor));
    return state.surface;
  }
  function setDeformDepth(v) {
    if (disposed || !isFiniteNum(v)) return U.uTrailParams.value.x;
    U.uTrailParams.value.x = clamp(v, TRAIL_RANGES.deformDepth[0], TRAIL_RANGES.deformDepth[1]);
    return U.uTrailParams.value.x;
  }
  function setDarken(v) {
    if (disposed || !isFiniteNum(v)) return U.uTrailParams.value.y;
    U.uTrailParams.value.y = clamp(v, TRAIL_RANGES.darken[0], TRAIL_RANGES.darken[1]);
    return U.uTrailParams.value.y;
  }
  function setRimStrength(v) {
    if (disposed || !isFiniteNum(v)) return U.uTrailParams.value.z;
    U.uTrailParams.value.z = clamp(v, TRAIL_RANGES.rimStrength[0], TRAIL_RANGES.rimStrength[1]);
    return U.uTrailParams.value.z;
  }
  function setInnerFrac(v) {
    if (disposed || !isFiniteNum(v)) return U.uTrailParams.value.w;
    U.uTrailParams.value.w = clamp(v, TRAIL_RANGES.innerFrac[0], TRAIL_RANGES.innerFrac[1]);
    return U.uTrailParams.value.w;
  }
  function setPointRadius(v) {
    if (disposed || !isFiniteNum(v)) return state.pointRadius;
    state.pointRadius = clamp(v, TRAIL_RANGES.pointRadius[0], TRAIL_RANGES.pointRadius[1]);
    return state.pointRadius;
  }
  function setPointStrength(v) {
    if (disposed || !isFiniteNum(v)) return state.pointStrength;
    state.pointStrength = clamp(v, TRAIL_RANGES.pointStrength[0], TRAIL_RANGES.pointStrength[1]);
    return state.pointStrength;
  }
  function setTrailLife(v) {
    if (disposed || !isFiniteNum(v)) return state.trailLife;
    state.trailLife = clamp(v, TRAIL_RANGES.trailLife[0], TRAIL_RANGES.trailLife[1]);
    return state.trailLife;
  }
  function setTint(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uTrailTint.value.fromArray(hexToLinear(hex));
    return true;
  }
  function setRimColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uTrailRimColor.value.fromArray(hexToLinear(hex));
    return true;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uTrailMeta.value.z = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    const d = clamp(dt, 0, 0.25);
    state.time += d;
    const drop = state.trailLife > 0 ? d / state.trailLife : 0;
    let dirty = false;
    for (let i = 0; i < TRAIL_MAX_POINTS; i += 1) {
      const idx = i * 4 + 3;
      const s = trailData[idx];
      if (s > 0) {
        const ns = Math.max(0, s - drop);
        if (ns !== s) { trailData[idx] = ns; dirty = true; }
      }
    }
    if (dirty) tex.needsUpdate = true;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      surface: state.surface, enabled: state.enabled, time: state.time, points: state.count, head: state.head, pushed: state.pushed,
      deformDepth: U.uTrailParams.value.x, darken: U.uTrailParams.value.y, rimStrength: U.uTrailParams.value.z, innerFrac: U.uTrailParams.value.w,
      pointRadius: state.pointRadius, pointStrength: state.pointStrength, trailLife: state.trailLife,
      attached: kit.attachedCount, compiled: kit.compiledCount, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 1, textureWidth: TRAIL_MAX_POINTS, textureHeight: 1, textureType: 'float32',
      halfFloatUsed: false, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, points: state.count,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0; let textures = 0;
    try { materials = kit.removeAll(); } catch (e) { errors += 1; }
    try { if (tex && typeof tex.dispose === 'function') { tex.dispose(); textures = 1; } } catch (e) { errors += 1; }
    state.enabled = false;
    U.uTrailMeta.value.z = 0;
    report = Object.freeze({ disposed: true, materials, textures, drawCallsAdded: 0, halfFloatUsed: false, errors });
    return report;
  }

  return {
    kind: 'ground_trail_deform', name: o.name, uniforms: U, texture: tex,
    attach, detach, createMaterial, addPoint, addPoints, clearTrail, getPoints,
    setSurface, setDeformDepth, setDarken, setRimStrength, setInnerFrac, setPointRadius, setPointStrength, setTrailLife,
    setTint, setRimColor, setEnabled, update, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② CombatShieldRimV49 — 피격 히트 플래시 & 육각형 에너지 쉴드
   ════════════════════════════════════════════════════════════════════════ */
export const SHIELD_SHAPES = Object.freeze(['sphere', 'capsule']);
export const RIM_DEFAULTS = Object.freeze({
  hitColor: '#ff5a3c', hitColorCrit: '#fff2e6', hitRimPower: 2.4, hitStrength: 1.6, hitDuration: 0.12,
  shieldShape: 'sphere', shieldColor: '#5cc8ff', shieldOpacity: 0.95, shieldHexScale: 7, shieldHexAspect: 0.55,
  shieldLineWidth: 0.085, rippleSpeed: 3.6, rippleWidth: 0.32, rippleAmp: 1.0, rippleLife: 1.1, shieldFlashTime: 0.35,
  name: 'v49_combat_shield_rim',
});
export const RIM_RANGES = Object.freeze({
  hitRimPower: Object.freeze([0.5, 12]), hitStrength: Object.freeze([0, 6]), hitDuration: Object.freeze([0.04, 0.5]),
  shieldOpacity: Object.freeze([0, 1]), shieldHexScale: Object.freeze([1, 40]), shieldHexAspect: Object.freeze([0.1, 2]),
  shieldLineWidth: Object.freeze([0.01, 0.3]), rippleSpeed: Object.freeze([0.5, 12]), rippleWidth: Object.freeze([0.05, 1.5]),
  rippleAmp: Object.freeze([0, 3]), rippleLife: Object.freeze([0.1, 4]), shieldFlashTime: Object.freeze([0.05, 2]),
});
const RIM_OPTION_KEYS = Object.freeze([
  'hitColor', 'hitColorCrit', 'hitRimPower', 'hitStrength', 'hitDuration', 'shieldShape', 'shieldColor', 'shieldOpacity',
  'shieldHexScale', 'shieldHexAspect', 'shieldLineWidth', 'rippleSpeed', 'rippleWidth', 'rippleAmp', 'rippleLife',
  'shieldFlashTime', 'parent', 'name',
]);
export const RIM_UNIFORM_NAMES = Object.freeze(['uHitFlash', 'uHitRimPower', 'uHitStrength', 'uHitColor']);
export const SHIELD_UNIFORM_NAMES = Object.freeze([
  'uShieldTime', 'uShieldColor', 'uShieldParams', 'uShieldRipple', 'uShieldHitDir', 'uShieldHitFlash', 'uShieldEnabled',
]);

export const RIM_SHADER_SOURCES = Object.freeze({
  fragmentPars: [
    'uniform float uHitFlash;',
    'uniform float uHitRimPower;',
    'uniform float uHitStrength;',
    'uniform vec3 uHitColor;',
  ].join('\n'),
  fragmentInject: [
    '{',
    '  float v49RimNdotV = clamp( abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 0.0, 1.0 );',
    '  float v49Rim = pow( 1.0 - v49RimNdotV, uHitRimPower );',
    '  gl_FragColor.rgb += uHitColor * ( v49Rim * clamp( uHitFlash, 0.0, 1.0 ) * uHitStrength );',
    '}',
  ].join('\n'),
  programKey: 'v49-combat-shield-rim-1',
});
const RIM_PATCH_KEY = 'v49_combat_shield_rim_v1';

export function injectRimFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectRimFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('v49RimNdotV') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectRimFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <output_fragment>') < 0) throw new Error('injectRimFragment: #include <output_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + RIM_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + RIM_SHADER_SOURCES.fragmentInject);
  return out;
}

export function normalizeShieldOptions(opts) {
  const label = 'normalizeShieldOptions';
  const o = assertOptionKeys(opts, RIM_OPTION_KEYS, label);
  const R = RIM_RANGES;
  const D = RIM_DEFAULTS;
  const num = (k) => (o[k] === undefined ? D[k] : readNumRange(o[k], R[k], k, label));
  const hitColor = o.hitColor === undefined ? D.hitColor : readHexColor(o.hitColor, 'hitColor', label);
  const hitColorCrit = o.hitColorCrit === undefined ? D.hitColorCrit : readHexColor(o.hitColorCrit, 'hitColorCrit', label);
  const shieldColor = o.shieldColor === undefined ? D.shieldColor : readHexColor(o.shieldColor, 'shieldColor', label);
  let shieldShape = D.shieldShape;
  if (o.shieldShape !== undefined) {
    if (typeof o.shieldShape !== 'string' || SHIELD_SHAPES.indexOf(o.shieldShape) < 0) throw new TypeError(label + ': shieldShape 는 sphere|capsule 중 하나여야 합니다');
    shieldShape = o.shieldShape;
  }
  const parent = readParent(o.parent, label);
  const name = readName(o.name, D.name, label);
  return Object.freeze({
    hitColor, hitColorCrit, hitRimPower: num('hitRimPower'), hitStrength: num('hitStrength'), hitDuration: num('hitDuration'),
    shieldShape, shieldColor, shieldOpacity: num('shieldOpacity'), shieldHexScale: num('shieldHexScale'),
    shieldHexAspect: num('shieldHexAspect'), shieldLineWidth: num('shieldLineWidth'),
    rippleSpeed: num('rippleSpeed'), rippleWidth: num('rippleWidth'), rippleAmp: num('rippleAmp'), rippleLife: num('rippleLife'),
    shieldFlashTime: num('shieldFlashTime'), parent, name,
  });
}
export const normalizeRimOptions = normalizeShieldOptions;

/** 피격 림 플래시 감쇠 — elapsed 0→duration 에서 (1−t)², 이후 0. */
export function rimFlashCPU(elapsed, duration) {
  if (!isFiniteNum(elapsed) || !isFiniteNum(duration) || duration <= 0) return 0;
  const t = clamp(elapsed / duration, 0, 1);
  return (1 - t) * (1 - t);
}
/** 프레넬 림 — normal·viewDir(표면→카메라) 의 |N·V| 로 pow(1−|N·V|, power). 두 벡터는 정규화해 사용한다. */
export function rimFresnelCPU(normal, viewDir, power) {
  const n = Array.isArray(normal) ? normal : [0, 1, 0];
  const v = Array.isArray(viewDir) ? viewDir : [0, 0, 1];
  const nl = Math.hypot(n[0], n[1], n[2]) || 1;
  const vl = Math.hypot(v[0], v[1], v[2]) || 1;
  const d = clamp(Math.abs((n[0] * v[0] + n[1] * v[1] + n[2] * v[2]) / (nl * vl)), 0, 1);
  const p = isFiniteNum(power) && power > 0 ? power : RIM_DEFAULTS.hitRimPower;
  return Math.pow(1 - d, p);
}
/** 림 플래시 적용 미러 — rgb + color·rim·flash·strength. */
export function rimApplyCPU(rgb, normal, viewDir, flash, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const power = isFiniteNum(o.hitRimPower) ? o.hitRimPower : RIM_DEFAULTS.hitRimPower;
  const strength = isFiniteNum(o.hitStrength) ? o.hitStrength : RIM_DEFAULTS.hitStrength;
  const hex = typeof o.color === 'string' && HEX_RE.test(o.color) ? o.color : RIM_DEFAULTS.hitColor;
  const col = hexToLinear(hex);
  const k = rimFresnelCPU(normal, viewDir, power) * clamp(isFiniteNum(flash) ? flash : 0, 0, 1) * strength;
  return [rgb[0] + col[0] * k, rgb[1] + col[1] * k, rgb[2] + col[2] * k];
}

export const SHIELD_VERTEX_SHADER = [
  'varying vec2 v49ShieldUv;',
  'varying vec3 v49ShieldLocal;',
  'varying vec3 v49ShieldNormal;',
  'varying vec3 v49ShieldWorld;',
  'void main() {',
  '  v49ShieldUv = uv;',
  '  v49ShieldLocal = normalize( position );',
  '  vec4 v49ShieldWP = modelMatrix * vec4( position, 1.0 );',
  '  v49ShieldWorld = v49ShieldWP.xyz;',
  '  v49ShieldNormal = normalize( mat3( modelMatrix ) * normal );',
  '  gl_Position = projectionMatrix * viewMatrix * v49ShieldWP;',
  '}',
].join('\n');

export const SHIELD_FRAGMENT_SHADER = [
  'uniform float uShieldTime;',
  'uniform vec3 uShieldColor;',
  'uniform vec4 uShieldParams;',     // (opacity, hexScaleU, hexScaleV, lineWidth)
  'uniform vec4 uShieldRipple;',     // (age, amp, speed, width)
  'uniform vec3 uShieldHitDir;',
  'uniform float uShieldHitFlash;',
  'uniform float uShieldEnabled;',
  'varying vec2 v49ShieldUv;',
  'varying vec3 v49ShieldLocal;',
  'varying vec3 v49ShieldNormal;',
  'varying vec3 v49ShieldWorld;',
  'vec4 v49ShieldHex( vec2 p ) {',
  '  vec2 s = vec2( 1.0, 1.7320508 );',
  '  vec4 hC = floor( vec4( p, p - vec2( 0.5, 1.0 ) ) / s.xyxy ) + 0.5;',
  '  vec4 h = vec4( p - hC.xy * s, p - ( hC.zw + 0.5 ) * s );',
  '  return dot( h.xy, h.xy ) < dot( h.zw, h.zw ) ? vec4( h.xy, hC.xy ) : vec4( h.zw, hC.zw + 0.5 );',
  '}',
  'float v49ShieldHash( vec2 p ) {',
  '  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );',
  '}',
  'void main() {',
  '  if ( uShieldEnabled < 0.5 ) discard;',
  '  vec2 hp = vec2( v49ShieldUv.x * uShieldParams.y, v49ShieldUv.y * uShieldParams.z );',
  '  vec4 hc = v49ShieldHex( hp );',
  '  float hd = max( abs( hc.x ), abs( hc.x ) * 0.5 + abs( hc.y ) * 0.8660254 );',
  '  float edge = smoothstep( 0.5 - uShieldParams.w, 0.5, hd );',
  '  float cellId = v49ShieldHash( hc.zw );',
  '  float pulse = 0.65 + 0.35 * sin( uShieldTime * 2.4 + cellId * 6.2831853 + ( hc.z + hc.w ) * 0.9 );',
  '  vec3 V = normalize( cameraPosition - v49ShieldWorld );',
  '  vec3 N = normalize( v49ShieldNormal );',
  '  float rim = pow( 1.0 - abs( dot( N, V ) ), 2.2 );',
  '  float ang = acos( clamp( dot( normalize( v49ShieldLocal ), normalize( uShieldHitDir ) ), -1.0, 1.0 ) );',
  '  float waveR = ang - uShieldRipple.x * uShieldRipple.z;',
  '  float ring = exp( -( waveR * waveR ) / max( 1e-5, uShieldRipple.w * uShieldRipple.w ) ) * uShieldRipple.y;',
  '  float flash = clamp( uShieldHitFlash, 0.0, 1.0 ) * ( 0.5 + 0.5 * edge + 0.8 * rim );',
  '  float cells = ( edge * 1.15 + 0.12 ) * pulse;',
  '  float energy = cells * ( 0.55 + 0.45 * rim ) + rim * 0.4 + ring * ( 0.7 + 0.9 * edge ) + flash;',
  '  vec3 col = uShieldColor * energy * ( 1.0 + ring * 1.5 );',
  '  float alpha = clamp( ( edge * 0.55 + 0.06 + rim * 0.35 ) * uShieldParams.x + ring * 0.6 + flash * 0.3, 0.0, 1.0 );',
  '  gl_FragColor = vec4( col, alpha );',
  '}',
].join('\n');

export const SHIELD_SHADER_SOURCES = Object.freeze({
  vertex: SHIELD_VERTEX_SHADER,
  fragment: SHIELD_FRAGMENT_SHADER,
  hexGlsl: 'v49ShieldHex',
  rippleGlsl: 'uShieldRipple',
  uniformNames: SHIELD_UNIFORM_NAMES,
});

/** 육각 타일 CPU 미러 — uv·스케일에서 셀 중심 상대좌표(hx,hy)·셀 id·엣지 라인(0..1)·해시. */
export function shieldHexCPU(u, v, scaleU, scaleV, lineWidth) {
  const su = isFiniteNum(scaleU) ? scaleU : RIM_DEFAULTS.shieldHexScale;
  const sv = isFiniteNum(scaleV) ? scaleV : su * RIM_DEFAULTS.shieldHexAspect;
  const lw = isFiniteNum(lineWidth) ? lineWidth : RIM_DEFAULTS.shieldLineWidth;
  const px = (isFiniteNum(u) ? u : 0) * su;
  const py = (isFiniteNum(v) ? v : 0) * sv;
  const sx = 1;
  const sy = 1.7320508;
  const ax = Math.floor(px / sx) + 0.5;
  const ay = Math.floor(py / sy) + 0.5;
  const bx = Math.floor((px - 0.5) / sx) + 0.5;
  const by = Math.floor((py - 1.0) / sy) + 0.5;
  const hax = px - ax * sx;
  const hay = py - ay * sy;
  const hbx = px - (bx + 0.5) * sx;
  const hby = py - (by + 0.5) * sy;
  let hx; let hy; let idX; let idY;
  if (hax * hax + hay * hay < hbx * hbx + hby * hby) { hx = hax; hy = hay; idX = ax; idY = ay; }
  else { hx = hbx; hy = hby; idX = bx + 0.5; idY = by + 0.5; }
  const dist = Math.max(Math.abs(hx), Math.abs(hx) * 0.5 + Math.abs(hy) * 0.8660254);
  const edge = sstep(0.5 - lw, 0.5, dist);
  const cellHash = fract(Math.sin(idX * 127.1 + idY * 311.7) * 43758.5453);
  return { hx, hy, idX, idY, dist, edge, cellHash };
}
/** 피격 리플 진폭 감쇠 — age 0→life 에서 (1 − age/life)^1.5, 이후 0. */
export function shieldRippleAmpCPU(age, life) {
  if (!isFiniteNum(age) || !isFiniteNum(life) || life <= 0 || age < 0 || age >= life) return 0;
  return Math.pow(1 - age / life, 1.5);
}
/** 피격 파동 링 — ang(피격방향에서 각거리) 에서 age·speed 반경 가우시안 링. */
export function shieldRippleCPU(angle, age, amp, speed, width) {
  const a = isFiniteNum(angle) ? angle : 0;
  const ag = isFiniteNum(age) ? age : 0;
  const am = isFiniteNum(amp) ? amp : 0;
  const sp = isFiniteNum(speed) ? speed : RIM_DEFAULTS.rippleSpeed;
  const w = isFiniteNum(width) && width > 0 ? width : RIM_DEFAULTS.rippleWidth;
  const waveR = a - ag * sp;
  return Math.exp(-(waveR * waveR) / Math.max(1e-5, w * w)) * am;
}
/** 쉴드 조각 미러 — uv · 로컬 방향 · facing(|N·V|) · 상태로 { rgb, alpha, energy, edge, ring, rim } 계산. */
export function shieldApplyCPU(uv, localDir, facing, state) {
  const st = state && typeof state === 'object' ? state : {};
  const enabled = st.enabled === undefined ? true : !!st.enabled;
  if (!enabled) {
    return { rgb: [0, 0, 0], alpha: 0, energy: 0, edge: 0, ring: 0, rim: 0, pulse: 0, dist: 0, cellHash: 0 };
  }
  const opacity = isFiniteNum(st.opacity) ? st.opacity : RIM_DEFAULTS.shieldOpacity;
  const hexScale = isFiniteNum(st.hexScale) ? st.hexScale : RIM_DEFAULTS.shieldHexScale;
  const aspect = isFiniteNum(st.hexAspect) ? st.hexAspect : RIM_DEFAULTS.shieldHexAspect;
  const lineWidth = isFiniteNum(st.lineWidth) ? st.lineWidth : RIM_DEFAULTS.shieldLineWidth;
  const time = isFiniteNum(st.time) ? st.time : 0;
  const hex = shieldHexCPU(Array.isArray(uv) ? uv[0] : 0, Array.isArray(uv) ? uv[1] : 0, hexScale, hexScale * aspect, lineWidth);
  const pulse = 0.65 + 0.35 * Math.sin(time * 2.4 + hex.cellHash * TAU + (hex.idX + hex.idY) * 0.9);
  const f = clamp(Math.abs(isFiniteNum(facing) ? facing : 0), 0, 1);
  const rim = Math.pow(1 - f, 2.2);
  const ld = Array.isArray(localDir) ? localDir : [0, 1, 0];
  const hd = Array.isArray(st.hitDir) ? st.hitDir : [0, 1, 0];
  const ll = Math.hypot(ld[0], ld[1], ld[2]) || 1;
  const hl = Math.hypot(hd[0], hd[1], hd[2]) || 1;
  const dot = clamp((ld[0] * hd[0] + ld[1] * hd[1] + ld[2] * hd[2]) / (ll * hl), -1, 1);
  const ang = Math.acos(dot);
  const ring = shieldRippleCPU(ang, st.rippleAge, st.rippleAmp, st.rippleSpeed, st.rippleWidth);
  const flash = clamp(isFiniteNum(st.hitFlash) ? st.hitFlash : 0, 0, 1) * (0.5 + 0.5 * hex.edge + 0.8 * rim);
  const cells = (hex.edge * 1.15 + 0.12) * pulse;
  const energy = cells * (0.55 + 0.45 * rim) + rim * 0.4 + ring * (0.7 + 0.9 * hex.edge) + flash;
  const col = Array.isArray(st.colorLinear) ? st.colorLinear : hexToLinear(RIM_DEFAULTS.shieldColor);
  const gain = energy * (1 + ring * 1.5);
  const rgb = [col[0] * gain, col[1] * gain, col[2] * gain];
  const alpha = clamp((hex.edge * 0.55 + 0.06 + rim * 0.35) * opacity + ring * 0.6 + flash * 0.3, 0, 1);
  return { rgb, alpha, energy, edge: hex.edge, ring, rim, pulse, dist: hex.dist, cellHash: hex.cellHash };
}

export function createCombatShieldRim(THREE, opts) {
  const label = 'darkchoco_trails_shield_plume_v49.createCombatShieldRim';
  assertThree(THREE, ['Color', 'Vector3', 'Vector4', 'MeshStandardMaterial', 'ShaderMaterial', 'SphereGeometry', 'CapsuleGeometry', 'Mesh'], label);
  const o = normalizeShieldOptions(opts);
  const rimOpts = {
    hitColor: o.hitColor, hitColorCrit: o.hitColorCrit, hitRimPower: o.hitRimPower, hitStrength: o.hitStrength,
    hitDuration: o.hitDuration, rippleSpeed: o.rippleSpeed, rippleWidth: o.rippleWidth, rippleAmp: o.rippleAmp,
    rippleLife: o.rippleLife, shieldFlashTime: o.shieldFlashTime, shieldHexAspect: o.shieldHexAspect, shieldColor: o.shieldColor,
  };
  const matRecords = new Map(); // material → { prevOB, prevKey, record, patchId }
  const targetRecords = new Map(); // target → record
  const allRecords = new Set();
  let patchSeq = 0;
  let compileCount = 0;
  let disposed = false;
  let report = null;

  function makeRecord() {
    const U = {
      uHitFlash: { value: 0 },
      uHitRimPower: { value: rimOpts.hitRimPower },
      uHitStrength: { value: rimOpts.hitStrength },
      uHitColor: { value: new THREE.Color().fromArray(hexToLinear(rimOpts.hitColor)) },
    };
    const rec = { uniforms: U, timer: 0, duration: rimOpts.hitDuration, active: false };
    allRecords.add(rec);
    return rec;
  }
  const primaryRecord = makeRecord();

  /* ── 육각 에너지 쉴드 ── */
  const SU = {
    uShieldTime: { value: 0 },
    uShieldColor: { value: new THREE.Color().fromArray(hexToLinear(o.shieldColor)) },
    uShieldParams: { value: new THREE.Vector4(o.shieldOpacity, o.shieldHexScale, o.shieldHexScale * o.shieldHexAspect, o.shieldLineWidth) },
    uShieldRipple: { value: new THREE.Vector4(0, 0, o.rippleSpeed, o.rippleWidth) },
    uShieldHitDir: { value: new THREE.Vector3(0, 1, 0) },
    uShieldHitFlash: { value: 0 },
    uShieldEnabled: { value: 1 },
  };
  const shieldState = { shape: o.shieldShape, enabled: true, time: 0, rippleAge: 0, rippleActive: false, ripplePeak: o.rippleAmp, hitFlashTimer: o.shieldFlashTime };
  function buildShieldGeometry(shape) {
    if (shape === 'capsule') return new THREE.CapsuleGeometry(0.5, 1.15, 10, 24);
    return new THREE.SphereGeometry(1, 48, 32);
  }
  let shieldGeometry = buildShieldGeometry(shieldState.shape);
  const shieldMaterial = new THREE.ShaderMaterial({
    uniforms: SU, vertexShader: SHIELD_VERTEX_SHADER, fragmentShader: SHIELD_FRAGMENT_SHADER,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    name: 'v49_hex_shield',
  });
  const shieldMesh = new THREE.Mesh(shieldGeometry, shieldMaterial);
  shieldMesh.name = 'v49_hex_shield_mesh';
  shieldMesh.frustumCulled = false;
  shieldMesh.renderOrder = 6;
  if (o.parent && typeof o.parent.add === 'function') o.parent.add(shieldMesh);

  function patchRimMaterial(mat, rec) {
    if (matRecords.has(mat)) return false;
    if (!isSupportedStandardMaterial(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    const patchId = ++patchSeq;
    matRecords.set(mat, { prevOB, prevKey, record: rec, patchId });
    mat.onBeforeCompile = function v49RimOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader.__v49RimPatchId === patchId) return;
      shader.__v49RimPatchId = patchId;
      shader.fragmentShader = injectRimFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of RIM_UNIFORM_NAMES) shader.uniforms[n] = rec.uniforms[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49RimCacheKey() {
      const base = typeof prevKey === 'function' ? String(prevKey.call(this) || '') : '';
      return base + '|' + RIM_PATCH_KEY;
    };
    mat.needsUpdate = true;
    return true;
  }
  function unpatchRimMaterial(mat) {
    const r = matRecords.get(mat);
    if (!r) return false;
    mat.onBeforeCompile = r.prevOB;
    mat.customProgramCacheKey = r.prevKey;
    matRecords.delete(mat);
    mat.needsUpdate = true;
    return true;
  }
  function attach(target) {
    if (disposed || !target) return 0;
    const mats = [];
    collectTargetMaterials(target, mats);
    const fresh = mats.filter((m) => isSupportedStandardMaterial(m) && !matRecords.has(m));
    if (!fresh.length) return 0;
    let rec = targetRecords.get(target);
    if (!rec) { rec = makeRecord(); targetRecords.set(target, rec); }
    let added = 0;
    for (const m of fresh) if (patchRimMaterial(m, rec)) added += 1;
    return added;
  }
  function detach(target) {
    if (disposed || !target) return 0;
    const mats = [];
    collectTargetMaterials(target, mats);
    let removed = 0;
    for (const m of mats) {
      const r = matRecords.get(m);
      if (!r) continue;
      if (targetRecords.has(target) && targetRecords.get(target) !== r.record) continue;
      if (unpatchRimMaterial(m)) removed += 1;
    }
    if (targetRecords.has(target) && removed > 0) targetRecords.delete(target);
    return removed;
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!patchRimMaterial(mat, primaryRecord)) return null;
    return mat;
  }
  function resolveRecord(target) {
    if (target === undefined || target === null) return primaryRecord;
    let rec = targetRecords.get(target);
    if (rec) return rec;
    if (target.isMaterial && matRecords.has(target)) return matRecords.get(target).record;
    let node = target;
    while (node && node.parent) {
      node = node.parent;
      if (targetRecords.has(node)) return targetRecords.get(node);
    }
    return null;
  }
  function hit(target, hopts) {
    if (disposed) return false;
    const rec = resolveRecord(target);
    if (!rec) return false;
    const hp = hopts && typeof hopts === 'object' ? hopts : {};
    rec.timer = 0;
    rec.duration = isFiniteNum(hp.duration) ? clamp(hp.duration, RIM_RANGES.hitDuration[0], RIM_RANGES.hitDuration[1]) : rimOpts.hitDuration;
    rec.active = true;
    rec.uniforms.uHitFlash.value = 1;
    let hex = hp.crit ? rimOpts.hitColorCrit : rimOpts.hitColor;
    if (typeof hp.color === 'string' && HEX_RE.test(hp.color)) hex = hp.color;
    rec.uniforms.uHitColor.value.fromArray(hexToLinear(hex));
    if (isFiniteNum(hp.strength)) rec.uniforms.uHitStrength.value = clamp(hp.strength, RIM_RANGES.hitStrength[0], RIM_RANGES.hitStrength[1]);
    if (hp.point !== undefined) hitShield(hp.point);
    return true;
  }
  function clearHits() {
    if (disposed) return 0;
    let n = 0;
    for (const rec of allRecords) {
      if (rec.active) n += 1;
      rec.active = false;
      rec.timer = 0;
      rec.uniforms.uHitFlash.value = 0;
    }
    return n;
  }
  function countActiveFlashes() {
    let n = 0;
    for (const rec of allRecords) if (rec.active) n += 1;
    return n;
  }

  function hitShield(point) {
    if (disposed || !shieldMesh) return null;
    let arr = null;
    if (Array.isArray(point) && point.length === 3 && point.every(isFiniteNum)) arr = point;
    else if (point && typeof point === 'object' && isFiniteNum(point.x) && isFiniteNum(point.y) && isFiniteNum(point.z)) arr = [point.x, point.y, point.z];
    if (!arr) return null;
    try {
      if (shieldMesh.parent && typeof shieldMesh.parent.updateMatrixWorld === 'function') shieldMesh.parent.updateMatrixWorld(true);
      shieldMesh.updateMatrixWorld(true);
      const v = new THREE.Vector3(arr[0], arr[1], arr[2]);
      shieldMesh.worldToLocal(v);
      if (!(v.lengthSq() > 1e-12)) v.set(0, 1, 0);
      v.normalize();
      SU.uShieldHitDir.value.set(v.x, v.y, v.z);
      shieldState.rippleAge = 0;
      shieldState.rippleActive = true;
      shieldState.ripplePeak = rimOpts.rippleAmp;
      SU.uShieldRipple.value.set(0, shieldState.ripplePeak, rimOpts.rippleSpeed, rimOpts.rippleWidth);
      shieldState.hitFlashTimer = 0;
      SU.uShieldHitFlash.value = 1;
      return Object.freeze([v.x, v.y, v.z]);
    } catch (e) {
      return null;
    }
  }
  function setRippleAge(age) {
    if (disposed || !shieldMesh || !isFiniteNum(age)) return -1;
    shieldState.rippleAge = Math.max(0, age);
    const amp = shieldState.ripplePeak * shieldRippleAmpCPU(shieldState.rippleAge, rimOpts.rippleLife);
    shieldState.rippleActive = shieldState.rippleAge < rimOpts.rippleLife;
    SU.uShieldRipple.value.set(shieldState.rippleAge, amp, rimOpts.rippleSpeed, rimOpts.rippleWidth);
    return amp;
  }
  function setRippleSpeed(v) {
    if (disposed || !isFiniteNum(v)) return rimOpts.rippleSpeed;
    rimOpts.rippleSpeed = clamp(v, RIM_RANGES.rippleSpeed[0], RIM_RANGES.rippleSpeed[1]);
    SU.uShieldRipple.value.z = rimOpts.rippleSpeed;
    return rimOpts.rippleSpeed;
  }
  function setRippleWidth(v) {
    if (disposed || !isFiniteNum(v)) return rimOpts.rippleWidth;
    rimOpts.rippleWidth = clamp(v, RIM_RANGES.rippleWidth[0], RIM_RANGES.rippleWidth[1]);
    SU.uShieldRipple.value.w = rimOpts.rippleWidth;
    return rimOpts.rippleWidth;
  }
  function setShieldShape(shape) {
    if (disposed || typeof shape !== 'string' || SHIELD_SHAPES.indexOf(shape) < 0) return shieldState.shape;
    if (shape === shieldState.shape) return shieldState.shape;
    const next = buildShieldGeometry(shape);
    const old = shieldGeometry;
    shieldGeometry = next;
    shieldMesh.geometry = next;
    try { if (old && typeof old.dispose === 'function') old.dispose(); } catch (e) { /* noop */ }
    shieldState.shape = shape;
    return shieldState.shape;
  }
  function setShieldEnabled(flag) {
    if (disposed) return shieldState.enabled;
    shieldState.enabled = !!flag;
    SU.uShieldEnabled.value = shieldState.enabled ? 1 : 0;
    if (shieldMesh) shieldMesh.visible = shieldState.enabled;
    return shieldState.enabled;
  }
  function setShieldColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    SU.uShieldColor.value.fromArray(hexToLinear(hex));
    rimOpts.shieldColor = hex;
    return true;
  }
  function setShieldOpacity(v) {
    if (disposed || !isFiniteNum(v)) return SU.uShieldParams.value.x;
    SU.uShieldParams.value.x = clamp(v, RIM_RANGES.shieldOpacity[0], RIM_RANGES.shieldOpacity[1]);
    return SU.uShieldParams.value.x;
  }
  function setShieldHexScale(v) {
    if (disposed || !isFiniteNum(v)) return SU.uShieldParams.value.y;
    const s = clamp(v, RIM_RANGES.shieldHexScale[0], RIM_RANGES.shieldHexScale[1]);
    SU.uShieldParams.value.y = s;
    SU.uShieldParams.value.z = s * rimOpts.shieldHexAspect;
    return s;
  }
  function setShieldLineWidth(v) {
    if (disposed || !isFiniteNum(v)) return SU.uShieldParams.value.w;
    SU.uShieldParams.value.w = clamp(v, RIM_RANGES.shieldLineWidth[0], RIM_RANGES.shieldLineWidth[1]);
    return SU.uShieldParams.value.w;
  }
  function setShieldPosition(x, y, z) {
    if (disposed || !shieldMesh || !isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) return false;
    shieldMesh.position.set(x, y, z);
    return true;
  }
  function setShieldScale(s) {
    if (disposed || !shieldMesh || !isFiniteNum(s)) return false;
    const v = clamp(s, 0.1, 10);
    shieldMesh.scale.setScalar(v);
    return v;
  }
  function setHitDuration(v) {
    if (disposed || !isFiniteNum(v)) return rimOpts.hitDuration;
    rimOpts.hitDuration = clamp(v, RIM_RANGES.hitDuration[0], RIM_RANGES.hitDuration[1]);
    return rimOpts.hitDuration;
  }
  function setHitRimPower(v) {
    if (disposed || !isFiniteNum(v)) return rimOpts.hitRimPower;
    rimOpts.hitRimPower = clamp(v, RIM_RANGES.hitRimPower[0], RIM_RANGES.hitRimPower[1]);
    for (const rec of allRecords) rec.uniforms.uHitRimPower.value = rimOpts.hitRimPower;
    return rimOpts.hitRimPower;
  }
  function setHitStrength(v) {
    if (disposed || !isFiniteNum(v)) return rimOpts.hitStrength;
    rimOpts.hitStrength = clamp(v, RIM_RANGES.hitStrength[0], RIM_RANGES.hitStrength[1]);
    for (const rec of allRecords) rec.uniforms.uHitStrength.value = rimOpts.hitStrength;
    return rimOpts.hitStrength;
  }
  function setHitColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    rimOpts.hitColor = hex;
    return true;
  }
  function setHitCritColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    rimOpts.hitColorCrit = hex;
    return true;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return null;
    const d = clamp(dt, 0, 0.25);
    shieldState.time += d;
    SU.uShieldTime.value = shieldState.time;
    for (const rec of allRecords) {
      if (!rec.active) continue;
      rec.timer += d;
      if (rec.timer >= rec.duration) {
        rec.active = false;
        rec.uniforms.uHitFlash.value = 0;
      } else {
        rec.uniforms.uHitFlash.value = rimFlashCPU(rec.timer, rec.duration);
      }
    }
    if (shieldState.rippleActive) {
      shieldState.rippleAge += d;
      const amp = shieldState.ripplePeak * shieldRippleAmpCPU(shieldState.rippleAge, rimOpts.rippleLife);
      SU.uShieldRipple.value.set(shieldState.rippleAge, amp, rimOpts.rippleSpeed, rimOpts.rippleWidth);
      if (shieldState.rippleAge >= rimOpts.rippleLife) shieldState.rippleActive = false;
    }
    if (shieldState.hitFlashTimer < rimOpts.shieldFlashTime) {
      shieldState.hitFlashTimer += d;
      SU.uShieldHitFlash.value = Math.max(0, 1 - shieldState.hitFlashTimer / rimOpts.shieldFlashTime);
    } else {
      SU.uShieldHitFlash.value = 0;
    }
    return Object.freeze({ dt: d, activeFlashes: countActiveFlashes(), shieldTime: shieldState.time });
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return shieldState.time;
    shieldState.time = Math.max(0, t);
    SU.uShieldTime.value = shieldState.time;
    return shieldState.time;
  }
  function getState() {
    return Object.freeze({
      attachedMaterials: matRecords.size, targets: targetRecords.size, compiled: compileCount,
      activeFlashes: countActiveFlashes(), primaryFlash: primaryRecord.uniforms.uHitFlash.value,
      hitDuration: rimOpts.hitDuration, hitRimPower: rimOpts.hitRimPower, hitStrength: rimOpts.hitStrength,
      hitColor: rimOpts.hitColor, hitColorCrit: rimOpts.hitColorCrit,
      shield: shieldMesh ? Object.freeze({
        shape: shieldState.shape, visible: shieldMesh.visible, enabled: shieldState.enabled, time: shieldState.time,
        opacity: SU.uShieldParams.value.x, hexScale: SU.uShieldParams.value.y, hexScaleV: SU.uShieldParams.value.z,
        lineWidth: SU.uShieldParams.value.w, rippleAge: shieldState.rippleAge, rippleAmp: SU.uShieldRipple.value.y,
        rippleSpeed: rimOpts.rippleSpeed, rippleWidth: rimOpts.rippleWidth, hitFlash: SU.uShieldHitFlash.value,
        hitDir: Object.freeze([SU.uShieldHitDir.value.x, SU.uShieldHitDir.value.y, SU.uShieldHitDir.value.z]),
        color: rimOpts.shieldColor,
      }) : null,
      disposed,
    });
  }
  function getStats() {
    const shieldOn = !!(shieldMesh && shieldMesh.visible && shieldState.enabled && !disposed);
    return Object.freeze({
      drawCallsAdded: shieldOn ? 1 : 0, patchDrawCallsAdded: 0, textures: 0,
      geometries: shieldMesh ? 1 : 0, materials: shieldMesh ? 1 : 0,
      attachedMaterials: matRecords.size, compiled: compileCount, activeFlashes: countActiveFlashes(),
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let unpatchedMaterials = 0; let errors = 0;
    for (const mat of Array.from(matRecords.keys())) {
      try { if (unpatchRimMaterial(mat)) unpatchedMaterials += 1; } catch (e) { errors += 1; }
    }
    matRecords.clear();
    targetRecords.clear();
    allRecords.clear();
    let geometries = 0; let shieldMaterials = 0; let removedFromParent = 0;
    try { if (shieldGeometry && typeof shieldGeometry.dispose === 'function') { shieldGeometry.dispose(); geometries += 1; } } catch (e) { errors += 1; }
    try { if (shieldMaterial && typeof shieldMaterial.dispose === 'function') { shieldMaterial.dispose(); shieldMaterials += 1; } } catch (e) { errors += 1; }
    try {
      if (shieldMesh && shieldMesh.parent && typeof shieldMesh.parent.remove === 'function') { shieldMesh.parent.remove(shieldMesh); removedFromParent = 1; }
    } catch (e) { errors += 1; }
    shieldMesh.visible = false;
    shieldState.enabled = false;
    SU.uShieldEnabled.value = 0;
    report = Object.freeze({ disposed: true, unpatchedMaterials, shieldMaterials, geometries, textures: 0, removedFromParent, errors });
    return report;
  }

  return {
    kind: 'combat_shield_rim', name: o.name,
    hitUniforms: primaryRecord.uniforms, shieldUniforms: SU, shieldMesh, shieldMaterial,
    attach, detach, createMaterial, hit, clearHits, hitShield, setRippleAge, setRippleSpeed, setRippleWidth,
    setShieldShape, setShieldEnabled, setShieldColor, setShieldOpacity, setShieldHexScale, setShieldLineWidth,
    setShieldPosition, setShieldScale, setHitDuration, setHitRimPower, setHitStrength, setHitColor, setHitCritColor,
    update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ TorchPlume3DV49 — 3D 던전 횃불 불씨·연기 플룸 (인스턴스드 1드로우콜)
   ════════════════════════════════════════════════════════════════════════ */
export const PLUME_KINDS = Object.freeze(['flame', 'smoke', 'ember']);
export const PLUME_DEFAULTS = Object.freeze({
  maxTorches: 4, flamesPerTorch: 5, smokePerTorch: 4, embersPerTorch: 7,
  flameHeight: 0.9, smokeHeight: 1.9, flicker: 0.55, opacity: 1, windX: 0, windZ: 0,
  lodNear: 9, lodFar: 28, cullDist: 46, emberFadeStart: 0.42,
  flameCoreColor: '#fff0b8', flameMidColor: '#ff8a2e', flameTipColor: '#c63a12',
  smokeColor: '#4a4038', emberColor: '#ffb44a', seed: 497, name: 'v49_torch_plume',
});
export const PLUME_RANGES = Object.freeze({
  maxTorches: Object.freeze([1, 16]), flamesPerTorch: Object.freeze([1, 8]), smokePerTorch: Object.freeze([0, 8]),
  embersPerTorch: Object.freeze([0, 12]), flameHeight: Object.freeze([0.25, 3]), smokeHeight: Object.freeze([0.4, 5]),
  flicker: Object.freeze([0, 1.5]), opacity: Object.freeze([0, 1]), windX: Object.freeze([-2, 2]), windZ: Object.freeze([-2, 2]),
  lodNear: Object.freeze([1, 120]), lodFar: Object.freeze([2, 300]), cullDist: Object.freeze([3, 500]),
  emberFadeStart: Object.freeze([0.05, 0.9]), seed: Object.freeze([0, 1000000]),
});
const PLUME_OPTION_KEYS = Object.freeze([
  'maxTorches', 'flamesPerTorch', 'smokePerTorch', 'embersPerTorch', 'flameHeight', 'smokeHeight', 'flicker', 'opacity',
  'windX', 'windZ', 'lodNear', 'lodFar', 'cullDist', 'emberFadeStart', 'flameCoreColor', 'flameMidColor', 'flameTipColor',
  'smokeColor', 'emberColor', 'seed', 'parent', 'name',
]);
const TORCH_OPTION_KEYS = Object.freeze(['x', 'y', 'z', 'scale', 'intensity']);
export const PLUME_UNIFORM_NAMES = Object.freeze([
  'uTime', 'uPlumeParams', 'uPlumeLod', 'uPlumeWind', 'uPlumeEnabled',
  'uPlumeFlameCore', 'uPlumeFlameMid', 'uPlumeFlameTip', 'uPlumeSmokeColor', 'uPlumeEmberColor',
]);

export const PLUME_VERTEX_SHADER = [
  'attribute float aKind;',
  'attribute float aIntensity;',
  'attribute vec4 aSeed;',
  'uniform float uTime;',
  'uniform vec4 uPlumeParams;',   // (flameHeight, smokeHeight, flicker, opacity)
  'uniform vec4 uPlumeLod;',      // (lodNear, lodFar, cullDist, emberFadeStart)
  'uniform vec2 uPlumeWind;',
  'uniform float uPlumeEnabled;',
  'varying float v49Kind;',
  'varying float v49Life;',
  'varying float v49Alpha;',
  'varying vec3 v49NormalW;',
  'varying vec3 v49World;',
  'void main() {',
  '  if ( uPlumeEnabled < 0.5 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }',
  '  float v49ScaleW = length( instanceMatrix[0].xyz );',
  '  if ( v49ScaleW < 1e-5 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }',
  '  vec3 v49Center = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;',
  '  float v49Dist = distance( cameraPosition, v49Center );',
  '  if ( v49Dist > uPlumeLod.z ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }',
  '  float v49Lod = 1.0 - smoothstep( uPlumeLod.x, uPlumeLod.y, v49Dist );',
  '  float v49Fade = 1.0 - smoothstep( uPlumeLod.z * 0.72, uPlumeLod.z, v49Dist );',
  '  float v49Seed = aSeed.x;',
  '  float v49Phase = aSeed.z;',
  '  float v49ScaleVar = aSeed.w;',
  '  float v49Inten = clamp( aIntensity, 0.0, 2.0 );',
  '  float v49IntenScale = 0.55 + 0.45 * v49Inten;',
  '  vec3 v49P = position;',
  '  vec3 v49Lp;',
  '  float v49AlphaMul;',
  '  float v49LifeOut;',
  '  if ( aKind < 0.5 ) {',
  '    float h = clamp( v49P.y * 0.5 + 0.5, 0.0, 1.0 );',
  '    float taper = mix( 1.0, 0.08, pow( h, 1.35 ) );',
  '    float flick = 0.78 + 0.22 * sin( uTime * ( 7.0 + v49Seed * 3.0 ) + v49Phase * 6.2831853 ) + 0.08 * sin( uTime * 17.0 + v49Seed * 11.0 );',
  '    float sway = sin( uTime * ( 4.5 + v49Seed * 2.0 ) + v49Phase * 6.2831853 + h * 3.2 ) * uPlumeParams.z * h * h;',
  '    float tongues = 0.9 + 0.1 * sin( uTime * 9.0 + v49Seed * 5.0 );',
  '    v49Lp = vec3(',
  '      v49P.x * taper * 0.34 * v49ScaleVar * tongues + sway * 0.55 + sin( v49Phase * 6.2831853 ) * 0.11 * ( 0.35 + 0.65 * h ),',
  '      ( h * 0.95 + 0.02 ) * uPlumeParams.x * flick * v49ScaleVar,',
  '      v49P.z * taper * 0.34 * v49ScaleVar * tongues + sway * 0.55 + cos( v49Phase * 6.2831853 ) * 0.11 * ( 0.35 + 0.65 * h )',
  '    );',
  '    v49Lp *= v49IntenScale;',
  '    v49AlphaMul = mix( 0.82, 1.0, v49Lod );',
  '    v49LifeOut = h;',
  '  } else if ( aKind < 1.5 ) {',
  '    float life = fract( uTime / 2.6 + v49Phase );',
  '    float grow = mix( 0.16, 0.62, life ) * v49ScaleVar;',
  '    float curl = life * life;',
  '    v49Lp = vec3(',
  '      v49P.x * grow + sin( uTime * 0.9 + v49Phase * 6.2831853 + life * 3.0 ) * 0.22 * curl + uPlumeWind.x * life * 0.9,',
  '      life * uPlumeParams.y + v49P.y * grow,',
  '      v49P.z * grow + cos( uTime * 0.7 + v49Phase * 6.2831853 ) * 0.20 * curl + uPlumeWind.y * life * 0.9',
  '    );',
  '    v49Lp *= v49IntenScale;',
  '    float inFade = smoothstep( 0.0, 0.12, life );',
  '    float outFade = 1.0 - smoothstep( 0.55, 1.0, life );',
  '    v49AlphaMul = inFade * outFade * mix( 0.35, 1.0, v49Lod );',
  '    v49LifeOut = life;',
  '  } else {',
  '    float life = fract( uTime / 1.35 + v49Phase );',
  '    float ang = v49Phase * 6.2831853 + life * 2.4;',
  '    float rad = ( 0.12 + 0.32 * life ) * v49ScaleVar;',
  '    v49Lp = vec3(',
  '      cos( ang ) * rad + uPlumeWind.x * life * 1.4,',
  '      life * uPlumeParams.y * 0.85 + v49P.y * 0.028 * v49ScaleVar,',
  '      sin( ang ) * rad + uPlumeWind.y * life * 1.4',
  '    );',
  '    float inFade = smoothstep( 0.0, 0.06, life );',
  '    float outFade = 1.0 - smoothstep( 0.6, 1.0, life );',
  '    float emberLod = smoothstep( uPlumeLod.w, min( 1.0, uPlumeLod.w + 0.25 ), v49Lod );',
  '    v49AlphaMul = inFade * outFade * emberLod;',
  '    v49LifeOut = life;',
  '  }',
  '  v49AlphaMul *= clamp( 0.55 + 0.45 * v49Inten, 0.0, 1.0 );',
  '  vec4 v49Lp4 = instanceMatrix * vec4( v49Lp, 1.0 );',
  '  vec3 wp = ( modelMatrix * v49Lp4 ).xyz;',
  '  v49World = wp;',
  '  v49NormalW = normalize( mat3( modelMatrix ) * ( mat3( instanceMatrix ) * normal ) );',
  '  v49Kind = aKind;',
  '  v49Life = v49LifeOut;',
  '  v49Alpha = v49Fade * v49AlphaMul;',
  '  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );',
  '}',
].join('\n');

export const PLUME_FRAGMENT_SHADER = [
  'uniform vec4 uPlumeParams;',   // (flameHeight, smokeHeight, flicker, opacity)
  'uniform vec3 uPlumeFlameCore;',
  'uniform vec3 uPlumeFlameMid;',
  'uniform vec3 uPlumeFlameTip;',
  'uniform vec3 uPlumeSmokeColor;',
  'uniform vec3 uPlumeEmberColor;',
  'varying float v49Kind;',
  'varying float v49Life;',
  'varying float v49Alpha;',
  'varying vec3 v49NormalW;',
  'varying vec3 v49World;',
  'void main() {',
  '  float alpha = v49Alpha * uPlumeParams.w;',
  '  if ( alpha <= 0.002 ) discard;',
  '  vec3 V = normalize( cameraPosition - v49World );',
  '  vec3 N = normalize( v49NormalW );',
  '  float facing = abs( dot( N, V ) );',
  '  if ( v49Kind < 0.5 ) {',
  '    float h = clamp( v49Life, 0.0, 1.0 );',
  '    float center = pow( facing, 1.4 );',
  '    vec3 flame = mix( uPlumeFlameCore, uPlumeFlameMid, smoothstep( 0.02, 0.38, h ) );',
  '    flame = mix( flame, uPlumeFlameTip, smoothstep( 0.38, 0.95, h ) );',
  '    float a = alpha * smoothstep( 0.03, 0.48, facing ) * ( 0.78 + 0.22 * ( 1.0 - h ) );',
  '    gl_FragColor = vec4( flame * a * ( 1.15 + 0.6 * center ), a );',
  '  } else if ( v49Kind < 1.5 ) {',
  '    float life = clamp( v49Life, 0.0, 1.0 );',
  '    float soft = smoothstep( 0.02, 0.72, facing );',
  '    vec3 sc = mix( uPlumeSmokeColor * 1.45, uPlumeSmokeColor * 0.85, smoothstep( 0.0, 0.55, life ) );',
  '    sc += uPlumeFlameMid * 0.18 * ( 1.0 - smoothstep( 0.0, 0.25, life ) );',
  '    float a = alpha * soft * 0.5 * ( 1.0 - 0.35 * life );',
  '    gl_FragColor = vec4( sc * a, a );',
  '  } else {',
  '    float glow = pow( facing, 1.6 );',
  '    vec3 ec = uPlumeEmberColor * ( 0.85 + 1.9 * glow );',
  '    float a = alpha * clamp( glow * 1.15 + 0.3, 0.0, 1.0 );',
  '    gl_FragColor = vec4( ec * a, a );',
  '  }',
  '}',
].join('\n');

export const PLUME_SHADER_SOURCES = Object.freeze({
  vertex: PLUME_VERTEX_SHADER,
  fragment: PLUME_FRAGMENT_SHADER,
  kinds: PLUME_KINDS,
  uniformNames: PLUME_UNIFORM_NAMES,
  blending: 'premultiplied-custom',
});

export function normalizePlumeOptions(opts) {
  const label = 'normalizePlumeOptions';
  const o = assertOptionKeys(opts, PLUME_OPTION_KEYS, label);
  const R = PLUME_RANGES;
  const D = PLUME_DEFAULTS;
  const num = (k) => (o[k] === undefined ? D[k] : readNumRange(o[k], R[k], k, label));
  const intv = (k) => (o[k] === undefined ? D[k] : readIntRange(o[k], R[k], k, label));
  const maxTorches = intv('maxTorches');
  const flamesPerTorch = intv('flamesPerTorch');
  const smokePerTorch = intv('smokePerTorch');
  const embersPerTorch = intv('embersPerTorch');
  const flameHeight = num('flameHeight');
  const smokeHeight = num('smokeHeight');
  const flicker = num('flicker');
  const opacity = num('opacity');
  const windX = num('windX');
  const windZ = num('windZ');
  const lodNear = num('lodNear');
  const lodFar = num('lodFar');
  const cullDist = num('cullDist');
  const emberFadeStart = num('emberFadeStart');
  if (!(lodNear < lodFar && lodFar < cullDist)) throw new RangeError(label + ': lodNear < lodFar < cullDist 이어야 합니다');
  const col = (k) => (o[k] === undefined ? D[k] : readHexColor(o[k], k, label));
  const flameCoreColor = col('flameCoreColor');
  const flameMidColor = col('flameMidColor');
  const flameTipColor = col('flameTipColor');
  const smokeColor = col('smokeColor');
  const emberColor = col('emberColor');
  const seed = intv('seed');
  const parent = readParent(o.parent, label);
  const name = readName(o.name, D.name, label);
  return Object.freeze({
    maxTorches, flamesPerTorch, smokePerTorch, embersPerTorch, flameHeight, smokeHeight, flicker, opacity, windX, windZ,
    lodNear, lodFar, cullDist, emberFadeStart, flameCoreColor, flameMidColor, flameTipColor, smokeColor, emberColor, seed, parent, name,
  });
}
export function validateTorchInput(input, label) {
  const t = assertOptionKeys(input, TORCH_OPTION_KEYS, label);
  const x = t.x === undefined ? 0 : readNumRange(t.x, [-10000, 10000], 'x', label);
  const y = t.y === undefined ? 0 : readNumRange(t.y, [-10000, 10000], 'y', label);
  const z = t.z === undefined ? 0 : readNumRange(t.z, [-10000, 10000], 'z', label);
  const scale = t.scale === undefined ? 1 : readNumRange(t.scale, [0.25, 4], 'scale', label);
  const intensity = t.intensity === undefined ? 1 : readNumRange(t.intensity, [0.25, 2], 'intensity', label);
  return { x, y, z, scale, intensity };
}

/** CPU 미러용 옵션 해석 — 누락 키는 기본값으로 채운다(예외 없음). */
function plumeOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const D = PLUME_DEFAULTS;
  const pick = (k) => (isFiniteNum(s[k]) ? s[k] : D[k]);
  const hex = (k) => (typeof s[k] === 'string' && HEX_RE.test(s[k]) ? s[k] : D[k]);
  return {
    flameHeight: pick('flameHeight'), smokeHeight: pick('smokeHeight'), flicker: pick('flicker'), opacity: pick('opacity'),
    windX: pick('windX'), windZ: pick('windZ'), lodNear: pick('lodNear'), lodFar: pick('lodFar'), cullDist: pick('cullDist'),
    emberFadeStart: pick('emberFadeStart'), flameCoreColor: hex('flameCoreColor'), flameMidColor: hex('flameMidColor'),
    flameTipColor: hex('flameTipColor'), smokeColor: hex('smokeColor'), emberColor: hex('emberColor'), seed: pick('seed'),
    enabled: s.enabled === undefined ? true : !!s.enabled,
  };
}

/** 거리 LOD — lod = 1 − smoothstep(lodNear, lodFar, d), fade = 1 − smoothstep(cull·0.72, cull, d), culled = d > cull. */
export function plumeLodCPU(dist, opts) {
  const o = plumeOptsCPU(opts);
  const d = isFiniteNum(dist) ? dist : 0;
  return {
    lod: 1 - sstep(o.lodNear, o.lodFar, d),
    fade: 1 - sstep(o.cullDist * 0.72, o.cullDist, d),
    culled: d > o.cullDist,
  };
}
/** 화염 흔들림 flick — GPU flick 미러. */
export function plumeFlickerCPU(t, seed, phase) {
  const tt = isFiniteNum(t) ? t : 0;
  const sd = isFiniteNum(seed) ? seed : 0;
  const ph = isFiniteNum(phase) ? phase : 0;
  return 0.78 + 0.22 * Math.sin(tt * (7 + sd * 3) + ph * TAU) + 0.08 * Math.sin(tt * 17 + sd * 11);
}
/** 화염 혀 형상 미러 — h(0..1) 높이에서 flick·sway·tongues. */
export function plumeFlameCPU(t, seed, phase, h, opts) {
  const o = plumeOptsCPU(opts);
  const tt = isFiniteNum(t) ? t : 0;
  const sd = isFiniteNum(seed) ? seed : 0;
  const ph = isFiniteNum(phase) ? phase : 0;
  const hh = isFiniteNum(h) ? clamp(h, 0, 1) : 0.5;
  return {
    flick: plumeFlickerCPU(tt, sd, ph),
    sway: Math.sin(tt * (4.5 + sd * 2) + ph * TAU + hh * 3.2) * o.flicker * hh * hh,
    tongues: 0.9 + 0.1 * Math.sin(tt * 9 + sd * 5),
  };
}
/** 연기 퍼프 미러 — life·상승·팽창·편류·LOD 알파. */
export function plumeSmokeCPU(t, phase, scaleVar, dist, intensity, opts) {
  const o = plumeOptsCPU(opts);
  const tt = isFiniteNum(t) ? t : 0;
  const ph = isFiniteNum(phase) ? phase : 0;
  const sv = isFiniteNum(scaleVar) ? scaleVar : 1;
  const inten = clamp(isFiniteNum(intensity) ? intensity : 1, 0, 2);
  const l = plumeLodCPU(dist, o);
  const life = fract(tt / 2.6 + ph);
  const grow = lerp(0.16, 0.62, life) * sv;
  const curl = life * life;
  const x = Math.sin(tt * 0.9 + ph * TAU + life * 3) * 0.22 * curl + o.windX * life * 0.9;
  const z = Math.cos(tt * 0.7 + ph * TAU) * 0.2 * curl + o.windZ * life * 0.9;
  const y = life * o.smokeHeight;
  const inFade = sstep(0, 0.12, life);
  const outFade = 1 - sstep(0.55, 1, life);
  const intenMul = clamp(0.55 + 0.45 * inten, 0, 1);
  const alphaMul = inFade * outFade * lerp(0.35, 1, l.lod) * intenMul;
  return { life, x, y, z, grow, curl, lod: l.lod, fade: l.fade, culled: l.culled, alphaMul, alpha: l.culled || !o.enabled ? 0 : alphaMul * l.fade * o.opacity };
}
/** 불씨 스파크 미러 — life·나선 상승·LOD(불씨 먼저 소멸) 알파. */
export function plumeEmberCPU(t, phase, scaleVar, dist, intensity, opts) {
  const o = plumeOptsCPU(opts);
  const tt = isFiniteNum(t) ? t : 0;
  const ph = isFiniteNum(phase) ? phase : 0;
  const sv = isFiniteNum(scaleVar) ? scaleVar : 1;
  const inten = clamp(isFiniteNum(intensity) ? intensity : 1, 0, 2);
  const l = plumeLodCPU(dist, o);
  const life = fract(tt / 1.35 + ph);
  const ang = ph * TAU + life * 2.4;
  const rad = (0.12 + 0.32 * life) * sv;
  const x = Math.cos(ang) * rad + o.windX * life * 1.4;
  const z = Math.sin(ang) * rad + o.windZ * life * 1.4;
  const y = life * o.smokeHeight * 0.85;
  const inFade = sstep(0, 0.06, life);
  const outFade = 1 - sstep(0.6, 1, life);
  const emberLod = sstep(o.emberFadeStart, Math.min(1, o.emberFadeStart + 0.25), l.lod);
  const intenMul = clamp(0.55 + 0.45 * inten, 0, 1);
  const alphaMul = inFade * outFade * emberLod * intenMul;
  return { life, ang, rad, x, y, z, lod: l.lod, fade: l.fade, culled: l.culled, emberLod, alphaMul, alpha: l.culled || !o.enabled ? 0 : alphaMul * l.fade * o.opacity };
}

export function createTorchPlume3D(THREE, opts) {
  const label = 'darkchoco_trails_shield_plume_v49.createTorchPlume3D';
  assertThree(THREE, ['IcosahedronGeometry', 'InstancedMesh', 'InstancedBufferAttribute', 'ShaderMaterial', 'Vector4', 'Vector2', 'Color', 'Matrix4'], label);
  const o = normalizePlumeOptions(opts);
  const particlesPerTorch = o.flamesPerTorch + o.smokePerTorch + o.embersPerTorch;
  const capacity = o.maxTorches * particlesPerTorch;
  const kinds = new Float32Array(capacity);
  const intensities = new Float32Array(capacity);
  const seeds = new Float32Array(capacity * 4);
  const seedAttr = o.seed;
  let instCursor = 0;
  function fillInstance(idx, kind, torchIdx, j, count) {
    const h1 = hash2i(torchIdx * 131 + j * 17 + kind * 53 + 1, 7, seedAttr);
    const h2 = hash2i(torchIdx * 211 + j * 29 + kind * 71 + 2, 11, seedAttr);
    const order = count > 0 ? j / count : 0;
    kinds[idx] = kind;
    intensities[idx] = 1;
    seeds[idx * 4] = h1;
    seeds[idx * 4 + 1] = order;
    seeds[idx * 4 + 2] = order + h2 * 0.12;
    seeds[idx * 4 + 3] = 0.72 + h2 * 0.55;
  }
  for (let t = 0; t < o.maxTorches; t += 1) {
    let k = 0;
    for (let j = 0; j < o.flamesPerTorch; j += 1, k += 1) fillInstance(instCursor + k, 0, t, j, o.flamesPerTorch);
    for (let j = 0; j < o.smokePerTorch; j += 1, k += 1) fillInstance(instCursor + k, 1, t, j, o.smokePerTorch);
    for (let j = 0; j < o.embersPerTorch; j += 1, k += 1) fillInstance(instCursor + k, 2, t, j, o.embersPerTorch);
    instCursor += particlesPerTorch;
  }
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const aKind = new THREE.InstancedBufferAttribute(kinds, 1);
  const aIntensity = new THREE.InstancedBufferAttribute(intensities, 1);
  const aSeed = new THREE.InstancedBufferAttribute(seeds, 4);
  if (THREE.DynamicDrawUsage !== undefined) {
    if (typeof aIntensity.setUsage === 'function') aIntensity.setUsage(THREE.DynamicDrawUsage);
  }
  geometry.setAttribute('aKind', aKind);
  geometry.setAttribute('aIntensity', aIntensity);
  geometry.setAttribute('aSeed', aSeed);

  const PU = {
    uTime: { value: 0 },
    uPlumeParams: { value: new THREE.Vector4(o.flameHeight, o.smokeHeight, o.flicker, o.opacity) },
    uPlumeLod: { value: new THREE.Vector4(o.lodNear, o.lodFar, o.cullDist, o.emberFadeStart) },
    uPlumeWind: { value: new THREE.Vector2(o.windX, o.windZ) },
    uPlumeEnabled: { value: 1 },
    uPlumeFlameCore: { value: new THREE.Color().fromArray(hexToLinear(o.flameCoreColor)) },
    uPlumeFlameMid: { value: new THREE.Color().fromArray(hexToLinear(o.flameMidColor)) },
    uPlumeFlameTip: { value: new THREE.Color().fromArray(hexToLinear(o.flameTipColor)) },
    uPlumeSmokeColor: { value: new THREE.Color().fromArray(hexToLinear(o.smokeColor)) },
    uPlumeEmberColor: { value: new THREE.Color().fromArray(hexToLinear(o.emberColor)) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: PU, vertexShader: PLUME_VERTEX_SHADER, fragmentShader: PLUME_FRAGMENT_SHADER,
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    name: 'v49_torch_plume',
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'v49_torch_plume_mesh';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < capacity; i += 1) mesh.setMatrixAt(i, zeroMatrix);
  mesh.instanceMatrix.needsUpdate = true;
  if (o.parent && typeof o.parent.add === 'function') o.parent.add(mesh);

  const torches = new Array(o.maxTorches).fill(null);
  const state = {
    time: 0, enabled: true, torchCount: 0, name: o.name,
    colors: Object.freeze({
      flameCoreColor: o.flameCoreColor, flameMidColor: o.flameMidColor, flameTipColor: o.flameTipColor,
      smokeColor: o.smokeColor, emberColor: o.emberColor,
    }),
  };
  let disposed = false;
  let report = null;

  function writeTorchMatrices(slot) {
    const t = torches[slot];
    const base = slot * particlesPerTorch;
    if (!t) {
      for (let k = 0; k < particlesPerTorch; k += 1) mesh.setMatrixAt(base + k, zeroMatrix);
    } else {
      const m = new THREE.Matrix4().makeScale(t.scale, t.scale, t.scale);
      m.setPosition(t.x, t.y, t.z);
      for (let k = 0; k < particlesPerTorch; k += 1) mesh.setMatrixAt(base + k, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  function writeTorchIntensity(slot) {
    const t = torches[slot];
    const base = slot * particlesPerTorch;
    if (!t) return;
    for (let k = 0; k < particlesPerTorch; k += 1) intensities[base + k] = t.intensity;
    aIntensity.needsUpdate = true;
  }

  function addTorch(input) {
    if (disposed) return -1;
    const p = validateTorchInput(input, label + '.addTorch');
    let slot = -1;
    for (let i = 0; i < o.maxTorches; i += 1) if (!torches[i]) { slot = i; break; }
    if (slot < 0) return -1;
    torches[slot] = { x: p.x, y: p.y, z: p.z, scale: p.scale, intensity: p.intensity };
    state.torchCount += 1;
    writeTorchMatrices(slot);
    writeTorchIntensity(slot);
    return slot;
  }
  function moveTorch(id, patch) {
    if (disposed || !isInt(id) || id < 0 || id >= o.maxTorches || !torches[id] || !patch || typeof patch !== 'object') return false;
    const t = torches[id];
    if (isFiniteNum(patch.x) && Math.abs(patch.x) <= 10000) t.x = patch.x;
    if (isFiniteNum(patch.y) && Math.abs(patch.y) <= 10000) t.y = patch.y;
    if (isFiniteNum(patch.z) && Math.abs(patch.z) <= 10000) t.z = patch.z;
    if (isFiniteNum(patch.scale)) t.scale = clamp(patch.scale, 0.25, 4);
    writeTorchMatrices(id);
    return true;
  }
  function setTorchIntensity(id, v) {
    if (disposed || !isInt(id) || id < 0 || id >= o.maxTorches || !torches[id] || !isFiniteNum(v)) return -1;
    torches[id].intensity = clamp(v, 0.25, 2);
    writeTorchIntensity(id);
    return torches[id].intensity;
  }
  function removeTorch(id) {
    if (disposed || !isInt(id) || id < 0 || id >= o.maxTorches || !torches[id]) return false;
    torches[id] = null;
    state.torchCount -= 1;
    writeTorchMatrices(id);
    return true;
  }
  function clearTorches() {
    if (disposed) return 0;
    let n = 0;
    for (let i = 0; i < o.maxTorches; i += 1) if (torches[i]) { torches[i] = null; writeTorchMatrices(i); n += 1; }
    state.torchCount = 0;
    return n;
  }
  function setWind(x, z) {
    if (disposed) return null;
    if (isFiniteNum(x)) PU.uPlumeWind.value.x = clamp(x, PLUME_RANGES.windX[0], PLUME_RANGES.windX[1]);
    if (isFiniteNum(z)) PU.uPlumeWind.value.y = clamp(z, PLUME_RANGES.windZ[0], PLUME_RANGES.windZ[1]);
    return [PU.uPlumeWind.value.x, PU.uPlumeWind.value.y];
  }
  function setLod(near, far, cull, emberStart) {
    if (disposed || !isFiniteNum(near) || !isFiniteNum(far) || !isFiniteNum(cull)) return null;
    const n = clamp(near, PLUME_RANGES.lodNear[0], PLUME_RANGES.lodNear[1]);
    const f = clamp(far, PLUME_RANGES.lodFar[0], PLUME_RANGES.lodFar[1]);
    const c = clamp(cull, PLUME_RANGES.cullDist[0], PLUME_RANGES.cullDist[1]);
    if (!(n < f && f < c)) return null;
    let e = PU.uPlumeLod.value.w;
    if (isFiniteNum(emberStart)) e = clamp(emberStart, PLUME_RANGES.emberFadeStart[0], PLUME_RANGES.emberFadeStart[1]);
    PU.uPlumeLod.value.set(n, f, c, e);
    return [n, f, c, e];
  }
  function setFlameHeight(v) {
    if (disposed || !isFiniteNum(v)) return PU.uPlumeParams.value.x;
    PU.uPlumeParams.value.x = clamp(v, PLUME_RANGES.flameHeight[0], PLUME_RANGES.flameHeight[1]);
    return PU.uPlumeParams.value.x;
  }
  function setSmokeHeight(v) {
    if (disposed || !isFiniteNum(v)) return PU.uPlumeParams.value.y;
    PU.uPlumeParams.value.y = clamp(v, PLUME_RANGES.smokeHeight[0], PLUME_RANGES.smokeHeight[1]);
    return PU.uPlumeParams.value.y;
  }
  function setFlicker(v) {
    if (disposed || !isFiniteNum(v)) return PU.uPlumeParams.value.z;
    PU.uPlumeParams.value.z = clamp(v, PLUME_RANGES.flicker[0], PLUME_RANGES.flicker[1]);
    return PU.uPlumeParams.value.z;
  }
  function setOpacity(v) {
    if (disposed || !isFiniteNum(v)) return PU.uPlumeParams.value.w;
    PU.uPlumeParams.value.w = clamp(v, PLUME_RANGES.opacity[0], PLUME_RANGES.opacity[1]);
    return PU.uPlumeParams.value.w;
  }
  function setColors(cols) {
    if (disposed || !cols || typeof cols !== 'object') return false;
    let any = false;
    const map = [
      ['flameCoreColor', 'uPlumeFlameCore'], ['flameMidColor', 'uPlumeFlameMid'], ['flameTipColor', 'uPlumeFlameTip'],
      ['smokeColor', 'uPlumeSmokeColor'], ['emberColor', 'uPlumeEmberColor'],
    ];
    const next = Object.assign({}, state.colors);
    for (const [k, u] of map) {
      if (typeof cols[k] === 'string' && HEX_RE.test(cols[k])) {
        PU[u].value.fromArray(hexToLinear(cols[k]));
        next[k] = cols[k];
        any = true;
      }
    }
    if (any) state.colors = Object.freeze(next);
    return any;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    PU.uPlumeEnabled.value = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    const d = clamp(dt, 0, 0.25);
    state.time += d;
    PU.uTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    PU.uTime.value = state.time;
    return state.time;
  }
  function getState() {
    const slots = [];
    for (let i = 0; i < o.maxTorches; i += 1) slots.push(torches[i] ? Object.freeze(Object.assign({}, torches[i])) : null);
    return Object.freeze({
      time: state.time, enabled: state.enabled, torches: state.torchCount, slots: Object.freeze(slots),
      capacity, particlesPerTorch, flamesPerTorch: o.flamesPerTorch, smokePerTorch: o.smokePerTorch, embersPerTorch: o.embersPerTorch,
      flameHeight: PU.uPlumeParams.value.x, smokeHeight: PU.uPlumeParams.value.y, flicker: PU.uPlumeParams.value.z, opacity: PU.uPlumeParams.value.w,
      wind: Object.freeze([PU.uPlumeWind.value.x, PU.uPlumeWind.value.y]),
      lod: Object.freeze([PU.uPlumeLod.value.x, PU.uPlumeLod.value.y, PU.uPlumeLod.value.z, PU.uPlumeLod.value.w]),
      colors: state.colors, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: state.torchCount > 0 && state.enabled ? 1 : 0, textures: 0, geometries: 1, materials: 1,
      instances: capacity, particlesPerTorch, torches: state.torchCount, activeInstances: state.torchCount * particlesPerTorch,
      flameInstances: o.maxTorches * o.flamesPerTorch, smokeInstances: o.maxTorches * o.smokePerTorch, emberInstances: o.maxTorches * o.embersPerTorch,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let geometries = 0; let materials = 0; let removedFromParent = 0; let errors = 0;
    try { if (geometry && typeof geometry.dispose === 'function') { geometry.dispose(); geometries += 1; } } catch (e) { errors += 1; }
    try { if (material && typeof material.dispose === 'function') { material.dispose(); materials += 1; } } catch (e) { errors += 1; }
    try {
      if (mesh && mesh.parent && typeof mesh.parent.remove === 'function') { mesh.parent.remove(mesh); removedFromParent = 1; }
    } catch (e) { errors += 1; }
    for (let i = 0; i < o.maxTorches; i += 1) torches[i] = null;
    state.torchCount = 0;
    state.enabled = false;
    PU.uPlumeEnabled.value = 0;
    report = Object.freeze({ disposed: true, geometries, materials, textures: 0, removedFromParent, errors });
    return report;
  }

  return {
    kind: 'torch_plume_3d', name: o.name, mesh, material, geometry, uniforms: PU,
    attributes: { aKind, aIntensity, aSeed },
    addTorch, moveTorch, setTorchIntensity, removeTorch, clearTorches,
    setWind, setLod, setFlameHeight, setSmokeHeight, setFlicker, setOpacity, setColors, setEnabled,
    update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 export
   ════════════════════════════════════════════════════════════════════════ */
export const GroundTrailDeformV49 = Object.freeze({
  id: 'GroundTrailDeformV49', create: createGroundTrailDeform, defaults: TRAIL_DEFAULTS, ranges: TRAIL_RANGES,
  surfaces: TRAIL_SURFACES, maxPoints: TRAIL_MAX_POINTS, shaderSources: TRAIL_SHADER_SOURCES,
  uniformNames: TRAIL_UNIFORM_NAMES, programKey: TRAIL_SHADER_SOURCES.programKey,
});
export const CombatShieldRimV49 = Object.freeze({
  id: 'CombatShieldRimV49', create: createCombatShieldRim, defaults: RIM_DEFAULTS, ranges: RIM_RANGES,
  shapes: SHIELD_SHAPES, rimShaderSources: RIM_SHADER_SOURCES, shieldShaderSources: SHIELD_SHADER_SOURCES,
  rimUniformNames: RIM_UNIFORM_NAMES, shieldUniformNames: SHIELD_UNIFORM_NAMES, programKey: RIM_SHADER_SOURCES.programKey,
});
export const TorchPlume3DV49 = Object.freeze({
  id: 'TorchPlume3DV49', create: createTorchPlume3D, defaults: PLUME_DEFAULTS, ranges: PLUME_RANGES,
  kinds: PLUME_KINDS, shaderSources: PLUME_SHADER_SOURCES, uniformNames: PLUME_UNIFORM_NAMES,
});

export default {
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
};
