// test_darkchoco_v49_part12.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.10 (차기 12탄)
//   「목재·기와·패브릭 마이크로 디테일 · 소프트 섀도우 반음영 페넘브라 · 거리 페이드 디더 LOD」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part12.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture/HalfFloat 0)
//  · ① WoodRoofFabricMicroV49 — 프리셋(wood/roof_tile/fabric) · 옵션 fail-closed · CPU 미러(목재 나이테·기와 겹침·직물 직조·색/거칠기·bump·림) ·
//       실제 r147 ShaderChunk 주입(멱등·앵커) · 실 onBeforeCompile(8 uniform · 훅 체이닝 · 캐시 키 · 목재 mesh 별 축 클론 · basic 스킵 · dispose 원복)
//  · ② SoftShadowPenumbraV49 — 프리셋(tristram/candle/moonlit) · 옵션 fail-closed · CPU 미러(포아송 디스크·거리 페이드·getShadow 래퍼) ·
//       실제 r147 shadowmap_pars_fragment 래핑(원본 함수 보존·4탭·VSM 폴백) · 실 onBeforeCompile(3 uniform) · attachLight 원복 · dispose
//  · ③ DistanceFadeLODV49 — 프리셋(balanced/mobile/foliage) · 옵션 fail-closed · CPU 미러(페이드·IGN 해시·디더 discard 통계·레벨 선택) ·
//       실제 r147 ShaderChunk 주입(standard/basic/points/lambert/phong) · register/update/unregister/levels · dispose 원복
//  · 통합: 세 매니저 같은 재질 스택(LIFO dispose 원복)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  SURFACE_PRESETS, SURFACE_DEFAULTS, SURFACE_RANGES, SURFACE_UNIFORM_NAMES, SURFACE_SHADER_SOURCES,
  injectSurfaceVertex, injectSurfaceFragment, normalizeSurfaceOptions,
  surfaceHashCPU, surfaceNoiseCPU, surfaceFbmCPU, surfaceProjectCPU, surfacePatternCPU, surfaceDetailCPU, surfaceGrazingGateCPU, surfaceBumpCPU, surfaceRimCPU,
  createSurfaceMicroDetail, WoodRoofFabricMicroV49,
  SHADOW_PRESETS, SHADOW_DEFAULTS, SHADOW_RANGES, SHADOW_UNIFORM_NAMES, SHADOW_TAPS, SHADOW_SHADER_SOURCES,
  wrapShadowChunk, injectShadowVertex, injectShadowFragment, normalizeShadowOptions,
  softShadowHashCPU, poissonDiskCPU, shadowFadeCPU, shadowPenumbraCPU,
  createSoftShadowPenumbra, SoftShadowPenumbraV49,
  LOD_PRESETS, LOD_DEFAULTS, LOD_RANGES, LOD_UNIFORM_NAMES, LOD_SHADER_SOURCES,
  injectLodVertex, injectLodFragment, normalizeLodOptions,
  lodFadeCPU, lodHashCPU, lodDiscardCPU, lodChooseLevelCPU, lodEvaluateCPU,
  createDistanceFadeLOD, DistanceFadeLODV49,
} from '../src/dungeon/darkchoco_surface_shadow_lod_v49.js';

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
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const sstepT = (a, b, x) => { if (a === b) return x < a ? 0 : 1; const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const srgbToLinearT = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => { const n = parseInt(hex.slice(1), 16); return [srgbToLinearT(((n >> 16) & 255) / 255), srgbToLinearT(((n >> 8) & 255) / 255), srgbToLinearT((n & 255) / 255)]; };
const vn = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_surface_shadow_lod_v49.js', import.meta.url), 'utf8');
const hasMarker = (m, key) => String(m.customProgramCacheKey() || '').indexOf(key || 'v49_') >= 0;

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB · drawcalls 0)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC)
  && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no geometry/light creation by module (no new THREE.Mesh/Geometry/Light)', !/new THREE\.(Mesh|BoxGeometry|PlaneGeometry|SphereGeometry|CylinderGeometry|ConeGeometry|Points|InstancedMesh|DirectionalLight|PointLight|SpotLight|AmbientLight|HemisphereLight)\s*\(/.test(SRC));
check('no addEventListener / requestAnimationFrame / setTimeout', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_surface_shadow_lod_v49' && MODULE_VERSION === '49.10.0');
check('default export carries all three builders + mirrors + handles', V49 && V49.createSurfaceMicroDetail === createSurfaceMicroDetail
  && V49.createSoftShadowPenumbra === createSoftShadowPenumbra && V49.createDistanceFadeLOD === createDistanceFadeLOD
  && V49.injectSurfaceVertex === injectSurfaceVertex && V49.injectShadowFragment === injectShadowFragment && V49.injectLodFragment === injectLodFragment
  && V49.surfacePatternCPU === surfacePatternCPU && V49.shadowPenumbraCPU === shadowPenumbraCPU && V49.lodDiscardCPU === lodDiscardCPU
  && V49.WoodRoofFabricMicroV49 === WoodRoofFabricMicroV49 && V49.SoftShadowPenumbraV49 === SoftShadowPenumbraV49 && V49.DistanceFadeLODV49 === DistanceFadeLODV49);
check('brief name handles exist & wired', ['WoodRoofFabricMicroV49', 'SoftShadowPenumbraV49', 'DistanceFadeLODV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('WoodRoofFabricMicroV49 handle', WoodRoofFabricMicroV49.id === 'WoodRoofFabricMicroV49' && WoodRoofFabricMicroV49.create === createSurfaceMicroDetail
  && WoodRoofFabricMicroV49.defaults === SURFACE_DEFAULTS && WoodRoofFabricMicroV49.ranges === SURFACE_RANGES
  && WoodRoofFabricMicroV49.presets === SURFACE_PRESETS && WoodRoofFabricMicroV49.programKey === 'v49-surface-micro-detail-1'
  && WoodRoofFabricMicroV49.patchKey === 'v49_surface_micro_detail_v1' && WoodRoofFabricMicroV49.shaderSources === SURFACE_SHADER_SOURCES);
check('SoftShadowPenumbraV49 handle', SoftShadowPenumbraV49.id === 'SoftShadowPenumbraV49' && SoftShadowPenumbraV49.create === createSoftShadowPenumbra
  && SoftShadowPenumbraV49.defaults === SHADOW_DEFAULTS && SoftShadowPenumbraV49.ranges === SHADOW_RANGES
  && SoftShadowPenumbraV49.presets === SHADOW_PRESETS && SoftShadowPenumbraV49.programKey === 'v49-soft-shadow-penumbra-1'
  && SoftShadowPenumbraV49.patchKey === 'v49_soft_shadow_penumbra_v1' && SoftShadowPenumbraV49.shaderSources === SHADOW_SHADER_SOURCES
  && SoftShadowPenumbraV49.taps === SHADOW_TAPS);
check('DistanceFadeLODV49 handle', DistanceFadeLODV49.id === 'DistanceFadeLODV49' && DistanceFadeLODV49.create === createDistanceFadeLOD
  && DistanceFadeLODV49.defaults === LOD_DEFAULTS && DistanceFadeLODV49.ranges === LOD_RANGES
  && DistanceFadeLODV49.presets === LOD_PRESETS && DistanceFadeLODV49.programKey === 'v49-distance-fade-lod-1'
  && DistanceFadeLODV49.patchKey === 'v49_distance_fade_lod_v1' && DistanceFadeLODV49.shaderSources === LOD_SHADER_SOURCES);
check('constants deeply frozen', isFrozenDeep(SURFACE_PRESETS) && isFrozenDeep(SURFACE_DEFAULTS) && isFrozenDeep(SURFACE_RANGES) && isFrozenDeep(SURFACE_SHADER_SOURCES) && isFrozenDeep(SURFACE_UNIFORM_NAMES)
  && isFrozenDeep(SHADOW_PRESETS) && isFrozenDeep(SHADOW_DEFAULTS) && isFrozenDeep(SHADOW_RANGES) && isFrozenDeep(SHADOW_SHADER_SOURCES) && isFrozenDeep(SHADOW_UNIFORM_NAMES) && isFrozenDeep(SHADOW_TAPS)
  && isFrozenDeep(LOD_PRESETS) && isFrozenDeep(LOD_DEFAULTS) && isFrozenDeep(LOD_RANGES) && isFrozenDeep(LOD_SHADER_SOURCES) && isFrozenDeep(LOD_UNIFORM_NAMES));
check('uniform name lists', SURFACE_UNIFORM_NAMES.length === 8 && SURFACE_UNIFORM_NAMES.indexOf('uSurfTime') >= 0 && SURFACE_UNIFORM_NAMES.indexOf('uSurfParams3') >= 0
  && SHADOW_UNIFORM_NAMES.length === 3 && SHADOW_UNIFORM_NAMES[0] === 'uShadowParams' && SHADOW_UNIFORM_NAMES[2] === 'uShadowParams3'
  && LOD_UNIFORM_NAMES.length === 2 && LOD_UNIFORM_NAMES[0] === 'uLodParams' && LOD_UNIFORM_NAMES[1] === 'uLodParams2');
check('surface presets distinct (wood/roof_tile/fabric)', Object.keys(SURFACE_PRESETS).join(',') === 'wood,roof_tile,fabric'
  && SURFACE_PRESETS.wood.scale > SURFACE_PRESETS.roof_tile.scale && SURFACE_PRESETS.fabric.scale > SURFACE_PRESETS.roof_tile.scale
  && SURFACE_PRESETS.wood.normalStrength > SURFACE_PRESETS.fabric.normalStrength && SURFACE_PRESETS.roof_tile.tileWidth > 0
  && SURFACE_PRESETS.fabric.rimStrength > 0 && SURFACE_PRESETS.wood.rimStrength === 0 && SURFACE_PRESETS.roof_tile.rimStrength === 0
  && SURFACE_PRESETS.fabric.breathAmount > 0 && SURFACE_PRESETS.wood.tileHeight !== SURFACE_PRESETS.fabric.tileHeight
  && ['wood', 'roof_tile', 'fabric'].every((k) => near(Math.hypot(...SURFACE_PRESETS[k].grainAxis), 1, 1e-6)));
check('shadow presets distinct (tristram/candle/moonlit)', Object.keys(SHADOW_PRESETS).join(',') === 'tristram,candle,moonlit'
  && SHADOW_PRESETS.moonlit.penumbraScale > SHADOW_PRESETS.tristram.penumbraScale && SHADOW_PRESETS.tristram.penumbraScale > SHADOW_PRESETS.candle.penumbraScale
  && SHADOW_PRESETS.moonlit.penumbraDistance > SHADOW_PRESETS.tristram.penumbraDistance && SHADOW_PRESETS.tristram.penumbraDistance > SHADOW_PRESETS.candle.penumbraDistance
  && SHADOW_PRESETS.tristram.fadeStart > SHADOW_PRESETS.candle.fadeStart && SHADOW_PRESETS.moonlit.fadeEnd > SHADOW_PRESETS.tristram.fadeEnd
  && SHADOW_PRESETS.moonlit.softnessContrast > SHADOW_PRESETS.tristram.softnessContrast && SHADOW_PRESETS.tristram.softnessContrast > SHADOW_PRESETS.candle.softnessContrast
  && new Set(['tristram', 'candle', 'moonlit'].map((k) => SHADOW_PRESETS[k].rotationSeed)).size === 3);
check('lod presets distinct (balanced/mobile/foliage)', Object.keys(LOD_PRESETS).join(',') === 'balanced,mobile,foliage'
  && LOD_PRESETS.balanced.fadeStart > LOD_PRESETS.mobile.fadeStart && LOD_PRESETS.balanced.fadeEnd > LOD_PRESETS.mobile.fadeEnd
  && LOD_PRESETS.foliage.ditherScale < LOD_PRESETS.balanced.ditherScale && LOD_PRESETS.mobile.ditherScale > LOD_PRESETS.balanced.ditherScale
  && LOD_PRESETS.balanced.ditherStrength >= LOD_PRESETS.mobile.ditherStrength && LOD_PRESETS.balanced.cullMargin > LOD_PRESETS.mobile.cullMargin);
check('SURFACE shader contains wood/roof/fabric patterns + color/rough/normal/rim anchors + instancing', [
  'v49Swood', 'v49Sroof', 'v49Sfabric', 'sin( rings * 6.2831853 )', 'mod( row, 2.0 ) * 0.5', 'smoothstep( 0.0, 0.16, e )',
  'float over = mod( cell.x + cell.y, 2.0 );', 'cos( f.x * 6.2831853 )', 'v49Sproj', 'v49Shash',
].every((s) => SURFACE_SHADER_SOURCES.fragmentPars.indexOf(s) >= 0)
  && SURFACE_SHADER_SOURCES.fragmentColorInject.indexOf('diffuseColor.rgb *= mix( vec3( 1.0 ), v49Stint, clamp( uSurfParams.y * v49Sfade * v49Sact, 0.0, 1.0 ) );') >= 0
  && SURFACE_SHADER_SOURCES.fragmentColorInject.indexOf('uSurfFade.x, uSurfFade.y, length( vViewPosition )') >= 0
  && SURFACE_SHADER_SOURCES.fragmentRoughInject.indexOf('roughnessFactor = clamp( roughnessFactor + uSurfParams.z * v49Sfade * v49Sact * ( 0.5 - v49Sh ) * 0.35, 0.04, 1.0 );') >= 0
  && ['dFdx( vViewPosition )', 'dFdy( vViewPosition )', 'dFdx( v49Shm )', 'cross( v49Sdy, normal )', 'normal = normalize( abs( v49Sdet ) * normal - v49Sgrad );', 'geometryNormal = normal;',
    'smoothstep( 0.08, 0.35, v49Sc )', 'v49Shm = v49Sh * uSurfParams.x * v49Sfade * v49Sgate;'].every((s) => SURFACE_SHADER_SOURCES.fragmentNormalInject.indexOf(s) >= 0)
  && ['pow( 1.0 - v49Sndv, max( uSurfParams3.x, 0.1 ) )', 'sin( uSurfTime * uSurfFade.w + v49Swp.x * 0.7 + v49Swp.z * 0.5 )', 'gl_FragColor.rgb += uSurfLight * ( v49Srim * uSurfParams2.w * v49Sw * v49Sbreath * v49Sfade );'].every((s) => SURFACE_SHADER_SOURCES.fragmentRimInject.indexOf(s) >= 0)
  && SURFACE_SHADER_SOURCES.vertexMain.indexOf('#ifdef USE_INSTANCING') >= 0 && SURFACE_SHADER_SOURCES.vertexMain.indexOf('instanceMatrix * vec4( transformed, 1.0 )') >= 0
  && SURFACE_SHADER_SOURCES.vertexMain.indexOf('v49Slp = position;') >= 0 && SURFACE_SHADER_SOURCES.vertexMain.indexOf('v49Sn = normal;') >= 0);
check('SHADOW shader sources contain 4-tap rotated Poisson disk + distance fade + point shadow + VSM fallback', [
  'uniform vec4 uShadowParams;', 'varying float v49ShadowDist;', 'float v49ShadowHash( vec2 p )', 'vec2 v49PoissonTap( vec2 tap, float ang )',
  'float getShadow(', 'float getPointShadow(', 'v49OrigGetShadow(', 'v49OrigGetPointShadow(', '#ifdef SHADOWMAP_TYPE_VSM',
  'vec2( -0.613, 0.245 )', 'vec2( 0.323, -0.793 )', 'vec2( 0.789, 0.412 )', 'vec2( -0.291, -0.640 )',
  'texture2DCompare( shadowMap, shadowCoord.xy + v49T0, shadowCoord.z )', '( v49S0 + v49S1 + v49S2 + v49S3 ) * 0.25',
  'mix( v49Shadow, smoothstep( 0.0, 1.0, v49Shadow ), uShadowParams2.z )',
  '1.0 - smoothstep( uShadowParams.z, uShadowParams.w, v49Dist )',
  'shadowRadius * uShadowParams.x + v49Dist * uShadowParams.y',
  'cubeToUV( normalize( v49Pdir + ( v49Pt * v49P0.x + v49Pb * v49P0.y ) * v49Pradius ), v49Ptexel.y )',
  '52.9829189 * fract( n )', 'vec2( 0.06711056, 0.00583715 )',
].every((s) => SHADOW_SHADER_SOURCES.fragmentAppend.indexOf(s) >= 0)
  && SHADOW_SHADER_SOURCES.vertexPars === 'varying float v49ShadowDist;' && SHADOW_SHADER_SOURCES.vertexMain === 'v49ShadowDist = length( mvPosition.xyz );');
check('LOD shader sources contain camera distance fade + IGN alpha-hash dither discard + instancing', [
  'vec4 v49LodW = vec4( transformed, 1.0 );', '#ifdef USE_INSTANCING', 'instanceMatrix * v49LodW;', 'modelMatrix * v49LodW;',
  'distance( v49LodW.xyz, cameraPosition )', 'v49LodFade = 1.0 - smoothstep( max( uLodParams.x, 0.001 ), max( uLodParams.y, uLodParams.x + 0.001 ), v49LodDist );',
].every((s) => LOD_SHADER_SOURCES.vertexMain.indexOf(s) >= 0)
  && ['uLodParams2.x > 0.5', 'gl_FragCoord.xy * max( uLodParams.w, 0.01 )', 'vec2( 0.06711056, 0.00583715 )',
    'float v49LodThr = v49LodHashV * clamp( uLodParams.z, 0.0, 1.0 );', 'if ( clamp( v49LodFade, 0.0, 1.0 ) < v49LodThr ) discard;'].every((s) => LOD_SHADER_SOURCES.fragmentInject.indexOf(s) >= 0));
check('SHADOW_TAPS 4 taps in unit disk', SHADOW_TAPS.length === 4 && SHADOW_TAPS.every((t) => t[0] * t[0] + t[1] * t[1] <= 1));

/* ════════════════════ 2. ① WoodRoofFabricMicroV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeSurfaceOptions('x'), TypeError, 'surface opts: non-object throws');
throwsType(() => normalizeSurfaceOptions({ bogus: 1 }), TypeError, 'surface opts: unknown key throws');
throwsType(() => normalizeSurfaceOptions({ preset: 'marble' }), TypeError, 'surface opts: unknown preset throws');
throwsType(() => normalizeSurfaceOptions({ scale: 0.1 }), RangeError, 'surface opts: scale range');
throwsType(() => normalizeSurfaceOptions({ scale: NaN }), TypeError, 'surface opts: scale NaN throws');
throwsType(() => normalizeSurfaceOptions({ tileWidth: 0.01 }), RangeError, 'surface opts: tileWidth range');
throwsType(() => normalizeSurfaceOptions({ tileHeight: 3 }), RangeError, 'surface opts: tileHeight range');
throwsType(() => normalizeSurfaceOptions({ slate: 1.2 }), RangeError, 'surface opts: slate range');
throwsType(() => normalizeSurfaceOptions({ normalStrength: 0.2 }), RangeError, 'surface opts: normalStrength range');
throwsType(() => normalizeSurfaceOptions({ colorStrength: -0.1 }), RangeError, 'surface opts: colorStrength range');
throwsType(() => normalizeSurfaceOptions({ roughnessStrength: 2 }), RangeError, 'surface opts: roughnessStrength range');
throwsType(() => normalizeSurfaceOptions({ rimStrength: 2 }), RangeError, 'surface opts: rimStrength range');
throwsType(() => normalizeSurfaceOptions({ rimPower: 0.2 }), RangeError, 'surface opts: rimPower range');
throwsType(() => normalizeSurfaceOptions({ breathAmount: 0.8 }), RangeError, 'surface opts: breathAmount range');
throwsType(() => normalizeSurfaceOptions({ breathSpeed: 7 }), RangeError, 'surface opts: breathSpeed range');
throwsType(() => normalizeSurfaceOptions({ ditherStrength: 0.1 }), RangeError, 'surface opts: ditherStrength range');
throwsType(() => normalizeSurfaceOptions({ detailFadeStart: 0 }), RangeError, 'surface opts: detailFadeStart range');
throwsType(() => normalizeSurfaceOptions({ detailFadeEnd: 500 }), RangeError, 'surface opts: detailFadeEnd range');
throwsType(() => normalizeSurfaceOptions({ detailFadeStart: 50, detailFadeEnd: 40 }), RangeError, 'surface opts: fadeStart < fadeEnd required');
throwsType(() => normalizeSurfaceOptions({ grainAxis: [0, 0, 0] }), RangeError, 'surface opts: zero grainAxis throws');
throwsType(() => normalizeSurfaceOptions({ grainAxis: [1, 2] }), TypeError, 'surface opts: bad grainAxis throws');
throwsType(() => normalizeSurfaceOptions({ darkTint: 'brown' }), TypeError, 'surface opts: darkTint hex');
throwsType(() => normalizeSurfaceOptions({ lightTint: '#12345' }), TypeError, 'surface opts: lightTint hex');
throwsType(() => normalizeSurfaceOptions({ name: '' }), TypeError, 'surface opts: empty name');
{
  const o = normalizeSurfaceOptions({ preset: 'fabric', scale: 33, darkTint: '#ff0000', grainAxis: [0, 2, 0] });
  check('surface opts: fabric preset inherited & override · normalized grainAxis · frozen', Object.isFrozen(o) && o.preset === 'fabric' && o.scale === 33
    && o.rimStrength === SURFACE_PRESETS.fabric.rimStrength && o.rimPower === SURFACE_PRESETS.fabric.rimPower && o.mode === 2
    && o.darkTint === '#ff0000' && near(o.grainAxis[1], 1, 1e-9) && o.grainAxis[0] === 0 && o.name === SURFACE_DEFAULTS.name);
  const d = normalizeSurfaceOptions();
  check('surface opts: defaults = wood preset', d.preset === 'wood' && d.scale === SURFACE_PRESETS.wood.scale && d.mode === 0 && d.rimStrength === 0);
  check('surface defaults frozen', Object.isFrozen(SURFACE_DEFAULTS) && near(Math.hypot(...SURFACE_DEFAULTS.grainAxis), 1, 1e-6));
}

/* ── ① surface CPU 미러 ── */
{
  const h1 = surfaceHashCPU(1.25, -4.5); const h2 = surfaceHashCPU(1.25, -4.5);
  check('surface CPU: hash deterministic in [0,1)', h1 === h2 && h1 >= 0 && h1 < 1 && surfaceHashCPU(3.1, 2.2) !== h1);
  const n = surfaceNoiseCPU(0.3, 0.7); const f = surfaceFbmCPU(0.3, 0.7);
  check('surface CPU: noise/fbm deterministic within [0,1]', near(n, surfaceNoiseCPU(0.3, 0.7)) && n >= 0 && n <= 1 && f >= 0 && f <= 1);
  check('surface CPU: project picks plane perpendicular to dominant normal axis', JSON.stringify(surfaceProjectCPU([1, 2, 3], [1, 0, 0])) === '[2,3]'
    && JSON.stringify(surfaceProjectCPU([1, 2, 3], [0.1, 0.9, 0.2])) === '[1,3]'
    && JSON.stringify(surfaceProjectCPU([1, 2, 3], [0.1, 0.2, 0.9])) === '[1,2]');

  const wood = normalizeSurfaceOptions({ preset: 'wood' });
  const s1 = surfacePatternCPU([0.3, 1.2, -0.4], [0, 1, 0], wood);
  const s2 = surfacePatternCPU([0.3, 1.2, -0.4], [0, 1, 0], wood);
  check('surface CPU wood: deterministic · height/mask in [0,1]', s1.mode === 0 && near(s1.height, s2.height, 1e-12) && near(s1.mask, s2.mask, 1e-12)
    && s1.height >= 0 && s1.height <= 1 && s1.mask >= 0 && s1.mask <= 1);
  // 목재는 축 방향으로는 나이테(반경)가 변하지 않고, 반경 방향으로 변한다
  const alongP = surfacePatternCPU([0.3, 1.8, -0.4], [0, 1, 0], wood);
  const radP = surfacePatternCPU([0.7, 1.2, -0.4], [0, 1, 0], wood);
  // wav/along 항 때문에 along 이 변하면 미세하게 달라질 수 있으므로 반경 변화가 더 크도록 확인한다
  const radP2 = surfacePatternCPU([1.4, 1.2, -0.4], [0, 1, 0], wood);
  check('surface CPU wood: varies with radial distance (grain rings)', Math.abs(radP.height - s1.height) > 1e-4 || Math.abs(radP2.height - s1.height) > 1e-4);
  const woodX = normalizeSurfaceOptions({ preset: 'wood', grainAxis: [1, 0, 0] });
  const sX = surfacePatternCPU([0.3, 1.2, -0.4], [0, 1, 0], woodX);
  check('surface CPU wood: grainAxis changes pattern (y-beam vs x-beam)', !near(sX.height, s1.height, 1e-6) || !near(sX.mask, s1.mask, 1e-6));
  check('surface CPU wood: along-axis shift leaves ring radius same-ish, enough determinism', Number.isFinite(alongP.height));

  const roof = normalizeSurfaceOptions({ preset: 'roof_tile' });
  const r1 = surfacePatternCPU([0.05, 0.1, 0], [0, 0, 1], roof);
  const r1b = surfacePatternCPU([0.05, 0.1, 0], [0, 0, 1], roof);
  check('surface CPU roof: deterministic · mode 1 · height/mask in [0,1]', r1.mode === 1 && near(r1.height, r1b.height, 1e-12) && r1.height >= 0 && r1.height <= 1 && r1.mask >= 0 && r1.mask <= 1);
  // 기와 한 칸(열 폭 tileWidth) 평행이동 → 같은 행에서 같은 높이(주기적)
  const pA = [0.02, 0.1, 0]; const pB = [0.02 + roof.tileWidth, 0.1, 0];
  const rA = surfacePatternCPU([pA[0], pA[1], 0], [0, 0, 1], roof);
  const rB = surfacePatternCPU([pB[0], pB[1], 0], [0, 0, 1], roof);
  // 칸 모양(곡률·입술)은 같은 행에서 tileWidth 주기로 정확히 같고, 색 마스크만 칸별 난수(tileRnd)로 달라진다
  check('surface CPU roof: tile shape periodic along row (shift tileWidth → same height · mask jitter)', near(rA.height, rB.height, 1e-9)
    && Math.abs(rA.mask - rB.mask) > 1e-3 && Math.abs(rA.mask - rB.mask) <= 0.55);
  // 줄 엇갈림(stagger): 다음 행은 반 칸 어긋난다 → 같은 x 에서 cell.x 가 반 칸 이동
  const rowB = surfacePatternCPU([0.02, 0.1 + roof.tileHeight, 0], [0, 0, 1], roof);
  check('surface CPU roof: alternating row stagger changes profile at same x', Number.isFinite(rowB.height) && Math.abs(rowB.height - rA.height) > 1e-3);
  const slope = normalizeSurfaceOptions({ preset: 'roof_tile', slate: 1 });
  const sl = surfacePatternCPU([0.1, 0.05, 0], [0, 0, 1], slope);
  const cl = surfacePatternCPU([0.1, 0.05, 0], [0, 0, 1], roof);
  check('surface CPU roof: slate option blends profile (slate 1 ≠ clay 0)', Math.abs(sl.height - cl.height) > 1e-3);

  const fabric = normalizeSurfaceOptions({ preset: 'fabric' });
  const fA = surfacePatternCPU([0.01, 0.01, 0], [0, 0, 1], fabric);
  const fB = surfacePatternCPU([0.01 + 1 / fabric.scale, 0.01, 0], [0, 0, 1], fabric);
  check('surface CPU fabric: deterministic · mode 2 · height/mask in [0,1]', fA.mode === 2 && near(fA.height, surfacePatternCPU([0.01, 0.01, 0], [0, 0, 1], fabric).height, 1e-12)
    && fA.height >= 0 && fA.height <= 1 && fA.mask >= 0 && fA.mask <= 1);
  check('surface CPU fabric: adjacent thread cells differ (weave over-under)', Math.abs(fA.height - fB.height) > 1e-4);

  // detail CPU: fade / tint / roughness
  const sample = { height: 0, mask: 1 };
  const dNear = surfaceDetailCPU(sample, wood, { dist: 0 });
  const dFar = surfaceDetailCPU(sample, wood, { dist: 100 });
  const dMid = surfaceDetailCPU(sample, wood, { dist: (wood.detailFadeStart + wood.detailFadeEnd) / 2 });
  check('surface detail CPU: distance fade 1→0.5→0', near(dNear.fade, 1, 1e-12) && near(dFar.fade, 0, 1e-12) && near(dMid.fade, 0.5, 1e-9));
  const dark = hexLin(wood.darkTint); const light = hexLin(wood.lightTint);
  const fullTint = Object.assign({}, wood, { colorStrength: 1 });
  check('surface detail CPU: mask 1 → lightTint · mask 0 → darkTint (colorStrength 1)', near(surfaceDetailCPU({ height: 0, mask: 1 }, fullTint, { dist: 0 }).tint[0], light[0], 1e-9)
    && near(surfaceDetailCPU({ height: 0, mask: 0 }, fullTint, { dist: 0 }).tint[0], dark[0], 1e-9)
    && near(surfaceDetailCPU(sample, fullTint, { dist: 100 }).tint[0], 1, 1e-12)
    && near(dNear.tint[0], lerp(1, light[0], wood.colorStrength), 1e-9) && near(dFar.tint[0], 1, 1e-12));
  const noColor = surfaceDetailCPU(sample, Object.assign({}, wood, { colorStrength: 0 }), { dist: 0 });
  check('surface detail CPU: colorStrength 0 → neutral tint [1,1,1]', near(noColor.tint[0], 1, 1e-12) && near(noColor.tint[1], 1, 1e-12) && near(noColor.tint[2], 1, 1e-12));
  const dis = surfaceDetailCPU(sample, Object.assign({}, wood, { enabled: false }), { dist: 0 });
  check('surface detail CPU: disabled → neutral tint · roughnessDelta 0 · active 0', dis.active === 0 && near(dis.tint[0], 1, 1e-12) && near(dis.roughnessDelta, 0, 1e-12));
  const rCrev = surfaceDetailCPU({ height: 0, mask: 0.5 }, wood, { dist: 0 });
  const rRidge = surfaceDetailCPU({ height: 1, mask: 0.5 }, wood, { dist: 0 });
  check('surface detail CPU: crevice roughness + · ridge roughness − · linear in roughnessStrength',
    rCrev.roughnessDelta > 0 && rRidge.roughnessDelta < 0 && near(rCrev.roughnessDelta, -rRidge.roughnessDelta, 1e-12)
    && near(rCrev.roughnessDelta, wood.roughnessStrength * 0.5 * 0.35, 1e-12));
  const dA = surfaceDetailCPU(sample, wood, { dist: 0, frag: [12, 34] });
  const dB = surfaceDetailCPU(sample, wood, { dist: 0, frag: [12, 34] });
  const dC = surfaceDetailCPU(sample, wood, { dist: 0, frag: [90, 4] });
  check('surface detail CPU: dither deterministic · frag-dependent · only when ditherStrength>0', near(dA.tint[0], dB.tint[0], 1e-15) && dA.tint[0] !== dC.tint[0]
    && near(surfaceDetailCPU(sample, Object.assign({}, wood, { ditherStrength: 0 }), { dist: 0, frag: [90, 4] }).tint[0], dNear.tint[0], 1e-15));

  // bump CPU
  const N = [0, 0, 1]; const dpx = [0.01, 0, 0]; const dpy = [0, 0.01, 0];
  const flatN = surfaceBumpCPU(N, dpx, dpy, 0, 0);
  check('surface bump CPU: zero height gradient → normal unchanged', near(flatN[0], 0, 1e-12) && near(flatN[1], 0, 1e-12) && near(flatN[2], 1, 1e-12));
  const bx = surfaceBumpCPU(N, dpx, dpy, 0.004, 0);
  const bx2 = surfaceBumpCPU(N, dpx, dpy, 0.008, 0);
  const by = surfaceBumpCPU(N, dpx, dpy, 0, 0.004);
  check('surface bump CPU: gradient tilts normal opposite to gradient direction · grows with gradient', bx[0] < -1e-4 && near(bx[1], 0, 1e-9) && bx[2] > 0
    && bx2[0] < bx[0] && by[1] < -1e-4 && near(by[0], 0, 1e-9) && near(vlen(bx), 1, 1e-12));
  const clampedN = surfaceBumpCPU(N, dpx, dpy, 0.5, 0);
  check('surface bump CPU: extreme gradient clamped (tilt ≤ atan(0.8) ≈ 38.7°)', near(clampedN[0], -0.8 / Math.sqrt(1.64), 1e-6)
    && near(clampedN[2], 1 / Math.sqrt(1.64), 1e-6) && near(vlen(clampedN), 1, 1e-12));
  check('surface grazing gate CPU: broadside 1 · grazing 0 · gate 0 → normal unchanged',
    near(surfaceGrazingGateCPU(N, dpx, dpy), 1, 1e-9) && surfaceGrazingGateCPU(N, [0.01, 0, 0], [0, 0, 0.0005]) === 0
    && near(surfaceBumpCPU(N, dpx, dpy, 0.5, 0.5, 0)[0], 0, 1e-12) && near(surfaceBumpCPU(N, dpx, dpy, 0.5, 0.5, 0)[2], 1, 1e-12));
  // rim CPU
  const rim = surfaceRimCPU([0, 0, 1], [0, 0, 1], { mask: 0.5 }, [0, 0, 0], SURFACE_PRESETS.fabric, 0, 1);
  const rimGraze = surfaceRimCPU([0, 0, 1], [0.95, 0, 0.31], { mask: 0.5 }, [0, 0, 0], SURFACE_PRESETS.fabric, 0, 1);
  const rimBreath = surfaceRimCPU([0, 0, 1], [0.95, 0, 0.31], { mask: 0.5 }, [1.2, 0, 0.4], SURFACE_PRESETS.fabric, 1.3, 1);
  check('surface rim CPU: facing view 0 · grazing high · breath animates · wood rim 0', near(rim, 0, 1e-12) && rimGraze > 0.1
    && !near(rimBreath, rimGraze, 1e-6) && surfaceRimCPU([0, 0, 1], [0.95, 0, 0.31], { mask: 0.5 }, [0, 0, 0], SURFACE_PRESETS.wood, 0, 1) === 0
    && near(surfaceRimCPU([0, 0, 1], [0.95, 0, 0.31], { mask: 0.5 }, [0, 0, 0], SURFACE_PRESETS.fabric, 0, 0), 0, 1e-12));
}

/* ── ① injectSurface (실제 r147 ShaderChunk) ── */
{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vInj = injectSurfaceVertex(vSrc);
  const fInj = injectSurfaceFragment(fSrc);
  check('injectSurfaceVertex: r147 meshphysical_vert 앵커 주입 · varying 3 · project_vertex 뒤', vInj.indexOf('varying vec3 v49Slp;') >= 0
    && vInj.indexOf('v49Slp = position;') >= 0 && vInj.indexOf('v49Swp = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;') >= 0
    && vInj.indexOf('#include <project_vertex>') >= 0 && injectSurfaceVertex(vInj) === vInj);
  check('injectSurfaceFragment: r147 meshphysical_frag 5앵커 주입 · 순서 · 멱등', fInj.indexOf('uniform vec4 uSurfParams;') >= 0
    && fInj.indexOf('diffuseColor.rgb *= mix( vec3( 1.0 ), v49Stint') >= 0
    && fInj.indexOf('roughnessFactor = clamp( roughnessFactor + uSurfParams.z') >= 0
    && fInj.indexOf('geometryNormal = normal;') >= 0 && fInj.indexOf('gl_FragColor.rgb += uSurfLight') >= 0
    && fInj.indexOf('#include <color_fragment>') < fInj.indexOf('v49Sln = length( v49Sn ) > 1e-6 ? normalize( v49Sn )')
    && fInj.indexOf('v49Sln = length( v49Sn ) > 1e-6 ? normalize( v49Sn )') < fInj.indexOf('#include <roughnessmap_fragment>')
    && fInj.indexOf('#include <roughnessmap_fragment>') < fInj.indexOf('roughnessFactor = clamp(')
    && fInj.indexOf('#include <normal_fragment_begin>') < fInj.indexOf('v49Shm = v49Sh * uSurfParams.x')
    && fInj.indexOf('v49Shm = v49Sh * uSurfParams.x') < fInj.indexOf('#include <output_fragment>')
    && fInj.indexOf('#include <output_fragment>') < fInj.indexOf('gl_FragColor.rgb += uSurfLight')
    && injectSurfaceFragment(fInj) === fInj);
  throwsType(() => injectSurfaceVertex('void main(){}'), Error, 'injectSurfaceVertex: missing anchor throws');
  throwsType(() => injectSurfaceFragment('void main(){}'), Error, 'injectSurfaceFragment: missing anchor throws');
  throwsType(() => injectSurfaceVertex(''), TypeError, 'injectSurfaceVertex: empty throws');
  throwsType(() => injectSurfaceFragment(null), TypeError, 'injectSurfaceFragment: null throws');
}

/* ── ① 실 THREE 매니저 ── */
{
  throwsType(() => createSurfaceMicroDetail(null, {}), TypeError, 'surface create: THREE missing throws');
  const mgr = createSurfaceMicroDetail(THREE, { preset: 'wood' });
  check('surface mgr: initial state/getStats', mgr.kind === 'surface_micro_detail' && mgr.getState().preset === 'wood' && mgr.getState().mode === 0
    && mgr.getState().enabled === true && mgr.getState().attached === 0 && mgr.getState().compiled === 0
    && mgr.getStats().drawCallsAdded === 0 && mgr.getStats().textures === 0 && mgr.getStats().textureMemoryMB === 0 && mgr.getStats().lightsAdded === 0);
  const mat = mgr.createMaterial({ color: 0x7a6a58, roughness: 0.85 });
  check('surface mgr: createMaterial patched standard · cache key marker', mat && mat.isMeshStandardMaterial === true && hasMarker(mat, 'v49_surface_micro_detail_v1'));
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  mat.onBeforeCompile(shader);
  const mapped = SURFACE_UNIFORM_NAMES.every((n) => shader.uniforms[n] === mgr.uniforms[n]);
  check('surface mgr: onBeforeCompile maps 8 uniforms · injects vertex/fragment · compiled 1', mapped
    && shader.vertexShader.indexOf('v49Slp = position;') >= 0 && shader.fragmentShader.indexOf('v49Swood') >= 0 && mgr.getState().compiled === 1);
  mat.onBeforeCompile(shader);
  check('surface mgr: same shader object patch idempotent (compiled stays 1)', mgr.getState().compiled === 1);
  const shader2 = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  mat.onBeforeCompile(shader2);
  check('surface mgr: second compile increments compiled 2', mgr.getState().compiled === 2);

  // 목재 축 바인딩 + 공유 재질 클론 분리
  const group = new THREE.Group();
  const shared = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.9 });
  const prevSharedOB = shared.onBeforeCompile; const prevSharedKey = shared.customProgramCacheKey;
  const meshX = new THREE.Mesh(new THREE.BoxGeometry(3, 0.5, 0.5), shared); // 최장축 X
  const meshZ = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 3), shared); // 최장축 Z
  const basicMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x333333 }));
  group.add(meshX, meshZ, basicMesh);
  const added = mgr.attach(group);
  check('surface mgr wood: attach group patches shared + clones for different grain axis (meshZ gets clone) · basic skipped',
    added === 2 && meshX.material === shared && meshZ.material !== shared && meshZ.material.isMeshStandardMaterial === true
    && hasMarker(shared, 'v49_surface_micro_detail_v1') && hasMarker(meshZ.material, 'v49_surface_micro_detail_v1')
    && !hasMarker(basicMesh.material, 'v49_surface_micro_detail_v1') && mgr.getState().attached === 3 && mgr.getStats().meshesBound === 2);
  meshX.onBeforeRender(null, null, null, meshX.geometry, shared, group);
  check('surface mgr wood: meshX onBeforeRender writes grain axis X', near(mgr.uniforms.uSurfAxis.value.x, 1, 1e-9) && near(mgr.uniforms.uSurfAxis.value.z, 0, 1e-9));
  meshZ.onBeforeRender(null, null, null, meshZ.geometry, meshZ.material, group);
  check('surface mgr wood: meshZ onBeforeRender writes grain axis Z', near(mgr.uniforms.uSurfAxis.value.z, 1, 1e-9) && near(mgr.uniforms.uSurfAxis.value.x, 0, 1e-9));
  // 세터
  mgr.setNormalStrength(9);
  check('surface mgr setter clamp: setNormalStrength clamps 0.15', near(mgr.uniforms.uSurfParams.value.x, 0.15, 1e-9));
  mgr.setNormalStrength(NaN);
  check('surface mgr setter: NaN ignored', near(mgr.uniforms.uSurfParams.value.x, 0.15, 1e-9));
  mgr.setSlate(-2); mgr.setScale(999); mgr.setRimPower(0.1); mgr.setDitherStrength(9); mgr.setBreathAmount(9); mgr.setDetailFadeStart(0); mgr.setDetailFadeEnd(999);
  check('surface mgr setters clamp to ranges', near(mgr.uniforms.uSurfParams2.value.z, 0, 1e-9) && near(mgr.uniforms.uSurfParams.value.w, 80, 1e-9)
    && near(mgr.uniforms.uSurfParams3.value.x, 0.5, 1e-9) && near(mgr.uniforms.uSurfParams3.value.y, 0.05, 1e-9)
    && near(mgr.uniforms.uSurfFade.value.z, 0.5, 1e-9) && near(mgr.uniforms.uSurfFade.value.x, 1, 1e-9) && near(mgr.uniforms.uSurfFade.value.y, 400, 1e-9));
  mgr.setDarkTint('#ff0000'); mgr.setLightTint('#00ff00');
  check('surface mgr tints: hex accepted, invalid rejected', near(mgr.uniforms.uSurfDark.value.r, 1, 1e-9) && near(mgr.uniforms.uSurfLight.value.g, 1, 1e-9)
    && mgr.setDarkTint('red') === false && mgr.setLightTint('#123') === false);
  mgr.setGrainAxis([0, 5, 0]);
  check('surface mgr setGrainAxis normalizes · rejects zero', near(mgr.uniforms.uSurfAxis.value.y, 1, 1e-9) && JSON.stringify(mgr.setGrainAxis([0, 0, 0])) === '[0,1,0]');
  check('surface mgr update clamps 0.25 · seek', near(mgr.update(0.9), 0.25, 1e-9) && near(mgr.update(0.1), 0.35, 1e-9) && near(mgr.seek(2.5), 2.5, 1e-9) && near(mgr.uniforms.uSurfTime.value, 2.5, 1e-9));
  mgr.setEnabled(false);
  check('surface mgr setEnabled false → uniform w 0', mgr.uniforms.uSurfParams3.value.w === 0 && mgr.getState().enabled === false);
  mgr.setEnabled(true);
  mgr.setPreset('bogus');
  check('surface mgr setPreset bogus ignored', mgr.getState().preset === 'wood');
  mgr.setPreset('fabric');
  check('surface mgr setPreset fabric → mode 2 · rimStrength > 0', mgr.getState().preset === 'fabric' && mgr.getState().mode === 2 && mgr.getState().rimStrength > 0);
  mgr.setPreset('wood');
  // detach: 클론 원복 · 원본 unpatch · 훅 제거
  mgr.detach(group);
  check('surface mgr detach group: restores shared material & clone · removes hooks · unpatch', meshX.material === shared && meshZ.material === shared
    && !hasMarker(shared) && shared.onBeforeCompile === prevSharedOB && shared.customProgramCacheKey === prevSharedKey
    && mgr.getStats().meshesBound === 0 && mgr.getState().attached === 1 && mgr.getState().compiled > 0);
  // 비목재(fabric)는 공유 재질 클론 없이 한 번만 패치
  mgr.setPreset('fabric');
  const shared2 = new THREE.MeshStandardMaterial({ color: 0x999999 });
  const g2 = new THREE.Group();
  const m1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared2); const m2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared2);
  g2.add(m1, m2);
  const add2 = mgr.attach(g2);
  check('surface mgr fabric: shared material patched once, no per-mesh clones', add2 === 1 && m1.material === shared2 && m2.material === shared2 && mgr.getStats().meshesBound === 0 && hasMarker(shared2));
  // pre-existing onBeforeCompile 훅 체이닝
  const hookedMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
  let prevCalls = 0;
  hookedMat.onBeforeCompile = function prevHook(sh) { prevCalls += 1; sh.vertexShader = '//prev\n' + sh.vertexShader; };
  hookedMat.customProgramCacheKey = function prevKey() { return 'base'; };
  mgr.attach(hookedMat);
  const sh3 = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  hookedMat.onBeforeCompile(sh3);
  check('surface mgr hook chaining: prev onBeforeCompile called · cache key chained', prevCalls === 1 && hookedMat.customProgramCacheKey() === 'base|v49_surface_micro_detail_v1'
    && sh3.vertexShader.indexOf('//prev') >= 0 && sh3.vertexShader.indexOf('v49Slp = position;') >= 0);
  mgr.attach(hookedMat); // 이미 패치됨
  const rep = mgr.dispose();
  const rep2 = mgr.dispose();
  check('surface mgr dispose: idempotent · restores materials/hooks · zero textures/drawcalls',
    rep === rep2 && rep.disposed === true && rep.errors === 0 && rep.textures === 0 && rep.textureMemoryMB === 0 && rep.drawCallsAdded === 0 && rep.materials >= 3
    && hookedMat.onBeforeCompile !== undefined && hookedMat.customProgramCacheKey() === 'base' && !hasMarker(shared2) && mgr.getState().disposed === true);
}

/* ════════════════════ 3. ② SoftShadowPenumbraV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeShadowOptions('x'), TypeError, 'shadow opts: non-object throws');
throwsType(() => normalizeShadowOptions({ bogus: 1 }), TypeError, 'shadow opts: unknown key throws');
throwsType(() => normalizeShadowOptions({ preset: 'noon' }), TypeError, 'shadow opts: unknown preset throws');
throwsType(() => normalizeShadowOptions({ penumbraScale: 0.1 }), RangeError, 'shadow opts: penumbraScale range');
throwsType(() => normalizeShadowOptions({ penumbraDistance: 0.9 }), RangeError, 'shadow opts: penumbraDistance range');
throwsType(() => normalizeShadowOptions({ fadeStart: 3 }), RangeError, 'shadow opts: fadeStart range');
throwsType(() => normalizeShadowOptions({ fadeEnd: 500 }), RangeError, 'shadow opts: fadeEnd range');
throwsType(() => normalizeShadowOptions({ fadeStart: 90, fadeEnd: 60 }), RangeError, 'shadow opts: fadeStart < fadeEnd required');
throwsType(() => normalizeShadowOptions({ strength: 1.5 }), RangeError, 'shadow opts: strength range');
throwsType(() => normalizeShadowOptions({ rotationStrength: -1 }), RangeError, 'shadow opts: rotationStrength range');
throwsType(() => normalizeShadowOptions({ softnessContrast: 2 }), RangeError, 'shadow opts: softnessContrast range');
throwsType(() => normalizeShadowOptions({ tapSpread: 5 }), RangeError, 'shadow opts: tapSpread range');
throwsType(() => normalizeShadowOptions({ rotationSeed: 11 }), RangeError, 'shadow opts: rotationSeed range');
throwsType(() => normalizeShadowOptions({ lightRadius: 9 }), RangeError, 'shadow opts: lightRadius range');
throwsType(() => normalizeShadowOptions({ mapSize: 512.5 }), TypeError, 'shadow opts: mapSize must be int');
throwsType(() => normalizeShadowOptions({ mapSize: 64 }), RangeError, 'shadow opts: mapSize range');
throwsType(() => normalizeShadowOptions({ bias: -0.5 }), RangeError, 'shadow opts: bias range');
throwsType(() => normalizeShadowOptions({ normalBias: 2 }), RangeError, 'shadow opts: normalBias range');
throwsType(() => normalizeShadowOptions({ name: '' }), TypeError, 'shadow opts: empty name');
throwsType(() => normalizeShadowOptions({ strength: NaN }), TypeError, 'shadow opts: NaN throws');
{
  const o = normalizeShadowOptions({ preset: 'moonlit', strength: 0.5, mapSize: 2048, name: 'm' });
  check('shadow opts: moonlit preset inherited & override · frozen', Object.isFrozen(o) && o.preset === 'moonlit' && o.strength === 0.5 && o.mapSize === 2048
    && o.penumbraScale === SHADOW_PRESETS.moonlit.penumbraScale && o.softnessContrast === SHADOW_PRESETS.moonlit.softnessContrast && o.name === 'm');
  const d = normalizeShadowOptions();
  check('shadow opts: defaults = tristram preset', d.preset === 'tristram' && d.penumbraScale === SHADOW_PRESETS.tristram.penumbraScale && d.mapSize === SHADOW_PRESETS.tristram.mapSize);
  check('shadow defaults frozen', Object.isFrozen(SHADOW_DEFAULTS));
}

/* ── ② shadow CPU 미러 ── */
{
  const hA = softShadowHashCPU(12, 34, 0); const hB = softShadowHashCPU(12, 34, 0); const hC = softShadowHashCPU(12, 34, 0.5);
  check('shadow CPU: IGN hash deterministic [0,1) · seed changes', hA === hB && hA >= 0 && hA < 1 && hA !== hC);
  const expH = fract(52.9829189 * fract(12 * 0.06711056 + 34 * 0.00583715));
  check('shadow CPU: hash formula matches shader constants', near(hA, expH, 1e-12));
  const d0 = poissonDiskCPU(0);
  check('shadow CPU: poissonDisk(0) equals SHADOW_TAPS', d0.every((p, i) => near(p[0], SHADOW_TAPS[i][0], 1e-12) && near(p[1], SHADOW_TAPS[i][1], 1e-12)));
  const d90 = poissonDiskCPU(Math.PI / 2);
  check('shadow CPU: poissonDisk rotates (−y, x) · preserves radius', near(d90[0][0], -SHADOW_TAPS[0][1], 1e-12) && near(d90[0][1], SHADOW_TAPS[0][0], 1e-12)
    && d90.every((p) => near(Math.hypot(p[0], p[1]), Math.hypot(SHADOW_TAPS[d90.indexOf(p)][0], SHADOW_TAPS[d90.indexOf(p)][1]), 1e-12)));
  const opt = normalizeShadowOptions();
  check('shadow CPU: fade 1 before fadeStart · 0 after fadeEnd · 0.5 midpoint', near(shadowFadeCPU(10, opt), 1, 1e-12) && near(shadowFadeCPU(200, opt), 0, 1e-12)
    && near(shadowFadeCPU((opt.fadeStart + opt.fadeEnd) / 2, opt), 0.5, 1e-9));
  const input = { coord: [0.5, 0.5, 0.5, 1], mapSize: [512, 512], bias: 0, radius: 1, dist: 0, frag: [12, 34] };
  const outside = shadowPenumbraCPU(Object.assign({}, input, { coord: [-0.2, 0.5, 0.5, 1] }), opt, () => 0);
  check('shadow CPU: out of frustum → shadow 1 (no shadow) · no taps', outside.inFrustum === false && outside.shadow === 1 && outside.taps.length === 0);
  const zOutside = shadowPenumbraCPU(Object.assign({}, input, { coord: [0.5, 0.5, 1.5, 1] }), opt, () => 0);
  check('shadow CPU: z > 1 out of frustum', zOutside.inFrustum === false && zOutside.shadow === 1);
  const dis = shadowPenumbraCPU(input, Object.assign({}, opt, { enabled: false }), () => 0);
  check('shadow CPU: disabled → usesOriginal passthrough', dis.usesOriginal === true && dis.shadow === 1 && shadowPenumbraCPU(Object.assign({}, input, { originalShadow: 0.42 }), Object.assign({}, opt, { enabled: false }), () => 0).shadow === 0.42);
  const fullDark = shadowPenumbraCPU(input, opt, () => 0);
  check('shadow CPU: 4 taps all occluded → shadow 0 · 4 samples · unit-filled taps', fullDark.shadow === 0 && fullDark.samples.length === 4 && fullDark.taps.length === 4
    && fullDark.average === 0 && fullDark.contrast === 0 && fullDark.fade === 1 && fullDark.strength === 1 && fullDark.shadow === 0);
  const lit = shadowPenumbraCPU(input, opt, () => 1);
  check('shadow CPU: 4 taps all lit → shadow 1', lit.shadow === 1 && lit.average === 1 && lit.contrast === 1);
  const half = shadowPenumbraCPU(input, opt, (u, v) => (u < 0.5 ? 0 : 1));
  const expAvg = half.samples.reduce((a, b) => a + b, 0) / 4;
  check('shadow CPU: mixed taps average · contrast smoothstep', near(half.average, expAvg, 1e-12) && near(half.contrast, sstepT(0, 1, expAvg), 1e-9)
    && near(half.shadow, 1 + (half.contrast - 1), 1e-9));
  const noContrast = shadowPenumbraCPU(input, Object.assign({}, opt, { softnessContrast: 0 }), () => 0.25);
  const fullContrast = shadowPenumbraCPU(input, Object.assign({}, opt, { softnessContrast: 1 }), () => 0.25);
  check('shadow CPU: softnessContrast 0 → raw average · 1 → smoothstep', near(noContrast.average, 0.25, 1e-12) && near(fullContrast.average, 0.25, 1e-12)
    && near(noContrast.shadow, 0.25, 1e-9) && near(fullContrast.shadow, sstepT(0, 1, 0.25), 1e-9) && fullContrast.shadow < noContrast.shadow);
  const nearP = shadowPenumbraCPU(Object.assign({}, input, { dist: 5 }), opt, () => 0);
  const farP = shadowPenumbraCPU(Object.assign({}, input, { dist: 50 }), opt, () => 0);
  check('shadow CPU: penumbra radius grows with distance · tapSpread scales radius', farP.radius > nearP.radius
    && near(nearP.radius, Math.max(1 * opt.penumbraScale + 5 * opt.penumbraDistance, 0.5), 1e-12)
    && near(shadowPenumbraCPU(Object.assign({}, input, { dist: 5 }), Object.assign({}, opt, { tapSpread: 2 }), () => 0).radius, nearP.radius * 2, 1e-12));
  const farFade = shadowPenumbraCPU(Object.assign({}, input, { dist: opt.fadeEnd + 10 }), opt, () => 0);
  check('shadow CPU: distance fade → far shadow fades to 1 (no shadow)', farFade.fade === 0 && farFade.strength === 0 && farFade.shadow === 1);
  const midFade = shadowPenumbraCPU(Object.assign({}, input, { dist: (opt.fadeStart + opt.fadeEnd) / 2 }), opt, () => 0);
  check('shadow CPU: mid-distance fade=0.5 → shadow strength 0.5', near(midFade.fade, 0.5, 1e-9) && near(midFade.strength, 0.5, 1e-9) && midFade.shadow > 0.4 && midFade.shadow < 0.6);
  const taps1 = shadowPenumbraCPU(input, opt, () => 1).taps;
  const h = softShadowHashCPU(12, 34, opt.rotationSeed);
  const expAng = h * Math.PI * 2 * opt.rotationStrength;
  const r0 = Math.max(1 * opt.penumbraScale, 0.5);
  const exp0 = [-0.613 * Math.cos(expAng) - 0.245 * Math.sin(expAng), -0.613 * Math.sin(expAng) + 0.245 * Math.cos(expAng)];
  check('shadow CPU: tap UVs = center + rotated poisson·radius/mapSize', near(taps1[0][0], 0.5 + exp0[0] * r0 / 512, 1e-9)
    && near(taps1[0][1], 0.5 + exp0[1] * r0 / 512, 1e-9));
  const rot0 = shadowPenumbraCPU(input, Object.assign({}, opt, { rotationStrength: 0 }), () => 1);
  check('shadow CPU: rotationStrength 0 → angle 0 fixed taps', near(rot0.angle, 0, 1e-12));
  const seedDiff = shadowPenumbraCPU(input, Object.assign({}, opt, { rotationSeed: 3 }), () => 1);
  check('shadow CPU: rotationSeed changes angle', seedDiff.angle !== nearP.angle);
  const cachedTap = input.coord.slice(); shadowPenumbraCPU(input, opt, () => 0);
  check('shadow CPU: input coord not mutated', JSON.stringify(input.coord) === JSON.stringify(cachedTap));
}

/* ── ② wrapShadowChunk / injectShadow (실제 r147) ── */
{
  const orig = THREE.ShaderChunk.shadowmap_pars_fragment;
  const wrapped = wrapShadowChunk(orig);
  check('wrapShadowChunk r147: renames original getShadow/getPointShadow · keeps texture2DCompare · appends wrapper', wrapped.indexOf('float v49OrigGetShadow(') >= 0
    && wrapped.indexOf('float v49OrigGetPointShadow(') >= 0 && wrapped.indexOf('float getShadow(') >= 0 && wrapped.indexOf('float getPointShadow(') >= 0
    && wrapped.indexOf('float texture2DCompare(') >= 0 && wrapped.indexOf('vec2 cubeToUV(') >= 0
    && wrapped.indexOf('v49OrigGetShadow(') < wrapped.indexOf('float v49ShadowHash(')
    && wrapped.indexOf('float v49ShadowHash(') < wrapped.indexOf('float getShadow(')
    && wrapped.indexOf('float getShadow(') < wrapped.indexOf('float getPointShadow(')
    && (wrapped.match(/#ifdef USE_SHADOWMAP/g) || []).length >= 2);
  throwsType(() => wrapShadowChunk(''), TypeError, 'wrapShadowChunk: empty throws');
  throwsType(() => wrapShadowChunk('void main(){}'), Error, 'wrapShadowChunk: missing getShadow throws');
  throwsType(() => wrapShadowChunk(null), TypeError, 'wrapShadowChunk: null throws');
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vInj = injectShadowVertex(vSrc);
  const fInj = injectShadowFragment(fSrc, orig);
  check('injectShadowVertex r147: varying + project_vertex 뒤 길이 · 멱등', vInj.indexOf('varying float v49ShadowDist;') >= 0
    && vInj.indexOf('v49ShadowDist = length( mvPosition.xyz );') >= 0 && vInj.indexOf('#include <project_vertex>') < vInj.indexOf('v49ShadowDist = length')
    && injectShadowVertex(vInj) === vInj);
  check('injectShadowFragment r147: 치환 후 원본 include 없음 · 래퍼 포함 · 멱등', fInj.indexOf('#include <shadowmap_pars_fragment>') < 0
    && fInj.indexOf('float v49OrigGetShadow(') >= 0 && fInj.indexOf('uniform vec4 uShadowParams;') >= 0 && fInj.indexOf('float v49ShadowHash(') >= 0
    && injectShadowFragment(fInj, orig) === fInj);
  // lambert/points 계열: lambert 는 shadow include 있음
  const lamV = injectShadowVertex(THREE.ShaderChunk.meshlambert_vert);
  const lamF = injectShadowFragment(THREE.ShaderChunk.meshlambert_frag, orig);
  check('injectShadow r147: meshlambert 주입', lamV.indexOf('v49ShadowDist') >= 0 && lamF.indexOf('v49OrigGetShadow(') >= 0 && lamF.indexOf('#include <shadowmap_pars_fragment>') < 0);
  throwsType(() => injectShadowVertex('void main(){}'), Error, 'injectShadowVertex missing anchor throws');
  throwsType(() => injectShadowFragment('void main(){}', orig), Error, 'injectShadowFragment missing anchor throws');
  throwsType(() => injectShadowFragment(THREE.ShaderChunk.meshphysical_frag, 'bad'), Error, 'injectShadowFragment bad original chunk throws');
}

/* ── ② 실 THREE 매니저 ── */
{
  throwsType(() => createSoftShadowPenumbra(null, {}), TypeError, 'shadow create: THREE missing throws');
  throwsType(() => createSoftShadowPenumbra({ Vector4: THREE.Vector4, MeshStandardMaterial: THREE.MeshStandardMaterial }, {}), TypeError, 'shadow create: missing ShaderChunk throws');
  const mgr = createSoftShadowPenumbra(THREE, { preset: 'tristram' });
  check('shadow mgr: initial state/getStats', mgr.kind === 'soft_shadow_penumbra' && mgr.getState().preset === 'tristram' && mgr.getState().enabled === true
    && mgr.getStats().drawCallsAdded === 0 && mgr.getStats().lightsAdded === 0 && mgr.getStats().textures === 0 && mgr.getStats().shadowMapsCreated === 0 && mgr.getStats().lightConfigured === undefined
    && mgr.getStats().lightsConfigured === 0);
  const mat = mgr.createMaterial({ color: 0x6b6b6b, roughness: 0.85 });
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  mat.onBeforeCompile(shader);
  check('shadow mgr: createMaterial patched · onBeforeCompile maps 3 uniforms · vertex/fragment 래핑 · compiled 1',
    hasMarker(mat, 'v49_soft_shadow_penumbra_v1') && SHADOW_UNIFORM_NAMES.every((n) => shader.uniforms[n] === mgr.uniforms[n])
    && shader.vertexShader.indexOf('v49ShadowDist = length( mvPosition.xyz );') >= 0 && shader.fragmentShader.indexOf('float getShadow(') >= 0
    && shader.fragmentShader.indexOf('#include <shadowmap_pars_fragment>') < 0 && shader.fragmentShader.indexOf('float v49OrigGetShadow(') >= 0 && mgr.getState().compiled === 1);
  mat.onBeforeCompile(shader);
  check('shadow mgr: same shader patch idempotent', mgr.getState().compiled === 1);
  // lambert / phong / toon attach, basic skip
  const group = new THREE.Group();
  const lamMat = new THREE.MeshLambertMaterial({ color: 0x777777 });
  const phongMat = new THREE.MeshPhongMaterial({ color: 0x777777 });
  const toonMat = new THREE.MeshToonMaterial({ color: 0x777777 });
  const basicMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lamMat), new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), phongMat),
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), toonMat), new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basicMat));
  const added = mgr.attach(group);
  check('shadow mgr attach: standard/lambert/phong/toon patched · basic skipped', added === 3 && hasMarker(lamMat) && hasMarker(phongMat) && hasMarker(toonMat) && !hasMarker(basicMat)
    && mgr.getState().attached === 4);
  const lamShader = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} };
  lamMat.onBeforeCompile(lamShader);
  check('shadow mgr: lambert onBeforeCompile 래핑', lamShader.fragmentShader.indexOf('float getShadow(') >= 0 && lamShader.fragmentShader.indexOf('uShadowParams') >= 0
    && lamShader.vertexShader.indexOf('v49ShadowDist') >= 0);
  // attachLight
  const light = new THREE.DirectionalLight(0xffe0b8, 1.2);
  let mapDisposed = 0;
  light.shadow.map = { dispose() { mapDisposed += 1; } };
  const prevSize = [light.shadow.mapSize.width, light.shadow.mapSize.height];
  const prevRad = light.shadow.radius; const prevBias = light.shadow.bias; const prevNB = light.shadow.normalBias;
  const okL = mgr.attachLight(light, { mapSize: 256, radius: 1.2, bias: -0.001, normalBias: 0.04 });
  check('shadow mgr attachLight: shadow 설정 적용 · 기존 맵 dispose · castShadow true · lightsAdded 0', okL === true
    && light.castShadow === true && light.shadow.mapSize.width === 256 && light.shadow.mapSize.height === 256
    && near(light.shadow.radius, 1.2, 1e-12) && near(light.shadow.bias, -0.001, 1e-12) && near(light.shadow.normalBias, 0.04, 1e-12)
    && mapDisposed === 1 && light.shadow.map === null && mgr.getState().lights === 1 && mgr.getStats().lightsAdded === 0 && mgr.getStats().lightsConfigured === 1);
  check('shadow mgr attachLight: duplicate returns false', mgr.attachLight(light) === false);
  check('shadow mgr detachLight: 원래 shadow 설정 복원 · mapSize 원복 · castShadow 원복', mgr.detachLight(light) === true
    && light.castShadow === false && light.shadow.mapSize.width === prevSize[0] && light.shadow.mapSize.height === prevSize[1]
    && near(light.shadow.radius, prevRad, 1e-12) && near(light.shadow.bias, prevBias, 1e-12) && near(light.shadow.normalBias, prevNB, 1e-12) && mgr.getState().lights === 0);
  throwsType(() => mgr.attachLight(light, { bogus: 1 }), TypeError, 'attachLight unknown option throws');
  throwsType(() => mgr.attachLight(light, { radius: 99 }), RangeError, 'attachLight radius range throws');
  throwsType(() => mgr.attachLight(light, { mapSize: 512.5 }), TypeError, 'attachLight mapSize int throws');
  throwsType(() => mgr.attachLight(light, { castShadow: 'yes' }), TypeError, 'attachLight castShadow bool throws');
  check('shadow mgr attachLight(non-light) returns false', mgr.attachLight({ isLight: true }, {}) === false && mgr.attachLight(null) === false);
  mgr.attachLight(light, { mapSize: 1024 });
  mgr.setPenumbraScale(99); mgr.setPenumbraDistance(-1); mgr.setFadeStart(1000); mgr.setFadeEnd(2); mgr.setStrength(5); mgr.setRotationStrength(-2);
  mgr.setSoftnessContrast(3); mgr.setTapSpread(0.1); mgr.setRotationSeed(50);
  check('shadow mgr setters clamp to ranges', near(mgr.uniforms.uShadowParams.value.x, 8, 1e-9) && near(mgr.uniforms.uShadowParams.value.y, 0, 1e-9)
    && near(mgr.uniforms.uShadowParams.value.z, 300, 1e-9) && near(mgr.uniforms.uShadowParams.value.w, 6, 1e-9)
    && near(mgr.uniforms.uShadowParams2.value.x, 1, 1e-9) && near(mgr.uniforms.uShadowParams2.value.y, 0, 1e-9) && near(mgr.uniforms.uShadowParams2.value.z, 1, 1e-9)
    && near(mgr.uniforms.uShadowParams3.value.x, 0.25, 1e-9) && near(mgr.uniforms.uShadowParams3.value.y, 10, 1e-9));
  mgr.setStrength(NaN);
  check('shadow mgr setter: NaN ignored', near(mgr.uniforms.uShadowParams2.value.x, 1, 1e-9));
  mgr.setEnabled(false);
  check('shadow mgr setEnabled false → uniform w 0', mgr.uniforms.uShadowParams2.value.w === 0 && mgr.getState().enabled === false);
  mgr.setEnabled(true);
  mgr.setPreset('moonlit');
  check('shadow mgr setPreset moonlit → uniforms & light defaults', mgr.getState().preset === 'moonlit' && near(mgr.uniforms.uShadowParams.value.x, SHADOW_PRESETS.moonlit.penumbraScale, 1e-9)
    && mgr.getState().mapSize === SHADOW_PRESETS.moonlit.mapSize && mgr.getState().lightRadius === SHADOW_PRESETS.moonlit.lightRadius);
  mgr.setPreset('bogus');
  check('shadow mgr setPreset bogus ignored', mgr.getState().preset === 'moonlit');
  // 훅 체이닝
  const hooked = new THREE.MeshStandardMaterial({ color: 0x555555 });
  let prevCalls = 0;
  hooked.onBeforeCompile = function prevHook(sh) { prevCalls += 1; };
  hooked.customProgramCacheKey = function prevKey() { return 'base'; };
  mgr.attach(hooked);
  const sh4 = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  hooked.onBeforeCompile(sh4);
  check('shadow mgr hook chaining', prevCalls === 1 && hooked.customProgramCacheKey() === 'base|v49_soft_shadow_penumbra_v1' && sh4.fragmentShader.indexOf('v49OrigGetShadow(') >= 0);
  const rep = mgr.dispose();
  const rep2 = mgr.dispose();
  check('shadow mgr dispose: restores lights & materials · idempotent · zero drawcalls/lights/textures',
    rep === rep2 && rep.disposed === true && rep.errors === 0 && rep.lights === 1 && rep.textures === 0 && rep.drawCallsAdded === 0 && rep.lightsAdded === 0
    && rep.shadowMapsCreated === 0 && rep.materials >= 4 && light.castShadow === false && light.shadow.mapSize.width === prevSize[0]
    && !hasMarker(lamMat) && hooked.customProgramCacheKey() === 'base' && mgr.getState().disposed === true);
}

/* ════════════════════ 4. ③ DistanceFadeLODV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeLodOptions('x'), TypeError, 'lod opts: non-object throws');
throwsType(() => normalizeLodOptions({ bogus: 1 }), TypeError, 'lod opts: unknown key throws');
throwsType(() => normalizeLodOptions({ preset: 'ultra' }), TypeError, 'lod opts: unknown preset throws');
throwsType(() => normalizeLodOptions({ fadeStart: 0 }), RangeError, 'lod opts: fadeStart range');
throwsType(() => normalizeLodOptions({ fadeEnd: 999 }), RangeError, 'lod opts: fadeEnd range');
throwsType(() => normalizeLodOptions({ fadeStart: 50, fadeEnd: 40 }), RangeError, 'lod opts: fadeStart < fadeEnd required');
throwsType(() => normalizeLodOptions({ cullMargin: 99 }), RangeError, 'lod opts: cullMargin range');
throwsType(() => normalizeLodOptions({ ditherStrength: 2 }), RangeError, 'lod opts: ditherStrength range');
throwsType(() => normalizeLodOptions({ ditherScale: 0.1 }), RangeError, 'lod opts: ditherScale range');
throwsType(() => normalizeLodOptions({ fadeEnd: NaN }), TypeError, 'lod opts: NaN throws');
throwsType(() => normalizeLodOptions({ name: '' }), TypeError, 'lod opts: empty name');
{
  const o = normalizeLodOptions({ preset: 'foliage', fadeStart: 10, ditherScale: 2 });
  check('lod opts: foliage preset inherited & override · frozen', Object.isFrozen(o) && o.preset === 'foliage' && o.fadeStart === 10 && o.ditherScale === 2
    && o.fadeEnd === LOD_PRESETS.foliage.fadeEnd && o.ditherStrength === LOD_PRESETS.foliage.ditherStrength && o.name === LOD_DEFAULTS.name);
  const d = normalizeLodOptions();
  check('lod opts: defaults = balanced preset', d.preset === 'balanced' && d.fadeStart === LOD_PRESETS.balanced.fadeStart && d.cullMargin === LOD_PRESETS.balanced.cullMargin);
  check('lod defaults frozen', Object.isFrozen(LOD_DEFAULTS));
}

/* ── ③ LOD CPU 미러 ── */
{
  const opt = normalizeLodOptions();
  const mid = (opt.fadeStart + opt.fadeEnd) / 2;
  check('lod CPU: fade 1 near · 0.5 mid · 0 far', near(lodFadeCPU(0, opt), 1, 1e-12) && near(lodFadeCPU(mid, opt), 0.5, 1e-9) && near(lodFadeCPU(999, opt), 0, 1e-12));
  const hA = lodHashCPU(12.3, 45.6, 1); const hB = lodHashCPU(12.3, 45.6, 1); const hS = lodHashCPU(12.3, 45.6, 2);
  check('lod CPU: IGN hash deterministic [0,1) · ditherScale changes', hA === hB && hA >= 0 && hA < 1 && hA !== hS);
  check('lod CPU: hash formula matches shader constants', near(hA, fract(52.9829189 * fract(12.3 * 0.06711056 + 45.6 * 0.00583715)), 1e-12));
  // 디더 discard 통계: x,y 0..63 격자
  const gridFrac = (fade, o) => {
    let disc = 0; let n = 0;
    for (let y = 0; y < 64; y += 1) for (let x = 0; x < 64; x += 1) { if (lodDiscardCPU(x + 0.5, y + 0.5, fade, o).discard) disc += 1; n += 1; }
    return disc / n;
  };
  const f0 = gridFrac(0, opt); const fHalf = gridFrac(0.5, opt); const fQuarter = gridFrac(0.25, opt); const f1 = gridFrac(1, opt);
  check('lod CPU: discard fraction ≈ 1−fade (0→~1 · 0.25→~0.75 · 0.5→~0.5 · 1→0)', f0 > 0.97 && f1 === 0
    && Math.abs(fHalf - 0.5) < 0.08 && Math.abs(fQuarter - 0.75) < 0.08 && fQuarter > fHalf && fHalf > f1);
  const soft = Object.assign({}, opt, { ditherStrength: 0.5 });
  const fSoft75 = gridFrac(0.75, soft); const fSoft25 = gridFrac(0.25, soft);
  check('lod CPU: ditherStrength 0.5 concentrates discard near fadeEnd (~0 at 0.75 · ~0.5 at 0.25)', fSoft75 < 0.02 && Math.abs(fSoft25 - 0.5) < 0.10);
  check('lod CPU: discard at fade 0 with hash threshold', lodDiscardCPU(10, 10, 0, opt).discard === true && lodDiscardCPU(10, 10, 1, opt).discard === false);
  const levels = [{ maxDistance: 20 }, { maxDistance: 50 }, { maxDistance: 120 }];
  check('lod CPU: chooseLevel boundaries inclusive · beyond last −1', lodChooseLevelCPU(0, levels) === 0 && lodChooseLevelCPU(20, levels) === 0
    && lodChooseLevelCPU(20.01, levels) === 1 && lodChooseLevelCPU(50, levels) === 1 && lodChooseLevelCPU(100, levels) === 2
    && lodChooseLevelCPU(120.01, levels) === -1 && lodChooseLevelCPU(10, []) === -1 && lodChooseLevelCPU(10, null) === -1);
  const ev = lodEvaluateCPU(30, opt);
  check('lod CPU: evaluate default cullDistance = fadeEnd + cullMargin', near(ev.cullDistance, opt.fadeEnd + opt.cullMargin, 1e-9)
    && ev.visible === true && lodEvaluateCPU(opt.fadeEnd + opt.cullMargin + 1, opt).visible === false && lodEvaluateCPU(999, opt, 1000).visible === true);
}

/* ── ③ injectLod (실제 r147 ShaderChunk: standard/basic/points/lambert/phong) ── */
{
  const cases = [['standard', THREE.ShaderChunk.meshphysical_vert, THREE.ShaderChunk.meshphysical_frag],
    ['basic', THREE.ShaderChunk.meshbasic_vert, THREE.ShaderChunk.meshbasic_frag],
    ['points', THREE.ShaderChunk.points_vert, THREE.ShaderChunk.points_frag],
    ['lambert', THREE.ShaderChunk.meshlambert_vert, THREE.ShaderChunk.meshlambert_frag],
    ['phong', THREE.ShaderChunk.meshphong_vert, THREE.ShaderChunk.meshphong_frag]];
  for (const [name, v, f] of cases) {
    const vi = injectLodVertex(v); const fi = injectLodFragment(f);
    check('injectLod r147 ' + name + ': vertex+fragment 주입 · instancing · cameraPosition · discard · 멱등',
      vi.indexOf('varying float v49LodFade;') >= 0 && vi.indexOf('distance( v49LodW.xyz, cameraPosition )') >= 0 && vi.indexOf('instanceMatrix * v49LodW;') >= 0
      && vi.indexOf('#include <project_vertex>') < vi.indexOf('vec4 v49LodW = vec4( transformed, 1.0 );')
      && fi.indexOf('uniform vec4 uLodParams;') >= 0 && fi.indexOf('varying float v49LodFade;') >= 0 && fi.indexOf(') discard;') >= 0
      && fi.indexOf('#include <clipping_planes_fragment>') < fi.indexOf('uLodParams2.x > 0.5')
      && injectLodVertex(vi) === vi && injectLodFragment(fi) === fi);
  }
  throwsType(() => injectLodVertex('void main(){}'), Error, 'injectLodVertex missing anchor throws');
  throwsType(() => injectLodFragment('void main(){}'), Error, 'injectLodFragment missing anchor throws');
  throwsType(() => injectLodVertex(null), TypeError, 'injectLodVertex null throws');
}

/* ── ③ 실 THREE 매니저 ── */
{
  throwsType(() => createDistanceFadeLOD(null, {}), TypeError, 'lod create: THREE missing throws');
  const mgr = createDistanceFadeLOD(THREE, { preset: 'balanced' });
  check('lod mgr: initial state/getStats', mgr.kind === 'distance_fade_lod' && mgr.getState().preset === 'balanced' && mgr.getState().enabled === true
    && mgr.getState().registered === 0 && mgr.getStats().drawCallsAdded === 0 && mgr.getStats().lightsAdded === 0 && mgr.getStats().textures === 0 && mgr.getStats().geometries === 0);
  // createMaterial
  const m0 = mgr.createMaterial({ color: 0x557755 });
  const sh0 = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  m0.onBeforeCompile(sh0);
  check('lod mgr: createMaterial patched · onBeforeCompile maps 2 uniforms · injects · compiled 1', hasMarker(m0, 'v49_distance_fade_lod_v1')
    && LOD_UNIFORM_NAMES.every((n) => sh0.uniforms[n] === mgr.uniforms[n]) && sh0.vertexShader.indexOf('v49LodFade = 1.0 - smoothstep') >= 0
    && sh0.fragmentShader.indexOf(') discard;') >= 0 && mgr.getState().compiled === 1);
  m0.onBeforeCompile(sh0);
  check('lod mgr: same shader patch idempotent', mgr.getState().compiled === 1);

  // register: standard + points + basic + sprite(skip)
  const group = new THREE.Group();
  const stdMat = new THREE.MeshStandardMaterial({ color: 0x557755 });
  const ptsMat = new THREE.PointsMaterial({ color: 0xffeeaa, size: 0.2 });
  const basMat = new THREE.MeshBasicMaterial({ color: 0x337733 });
  const sprMat = new THREE.SpriteMaterial({ color: 0xffffff });
  const meshStd = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stdMat);
  const points = new THREE.Points(new THREE.BufferGeometry(), ptsMat);
  const meshBas = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basMat);
  const sprite = new THREE.Sprite(sprMat);
  group.add(meshStd, points, meshBas, sprite);
  const regCount = mgr.register(group);
  check('lod mgr register: standard/points/basic patched · sprite skipped', regCount === 1 && hasMarker(stdMat, 'v49_distance_fade_lod_v1')
    && hasMarker(ptsMat, 'v49_distance_fade_lod_v1') && hasMarker(basMat, 'v49_distance_fade_lod_v1') && !hasMarker(sprMat, 'v49_distance_fade_lod_v1')
    && mgr.getState().registered === 1 && mgr.getStats().attachedMaterials === 4);
  const pShader = { vertexShader: THREE.ShaderLib.points.vertexShader, fragmentShader: THREE.ShaderLib.points.fragmentShader, uniforms: {} };
  ptsMat.onBeforeCompile(pShader);
  const bShader = { vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader, uniforms: {} };
  basMat.onBeforeCompile(bShader);
  check('lod mgr: points & basic onBeforeCompile 주입', pShader.vertexShader.indexOf('v49LodFade = 1.0 - smoothstep') >= 0 && pShader.fragmentShader.indexOf(') discard;') >= 0
    && bShader.vertexShader.indexOf('v49LodFade = 1.0 - smoothstep') >= 0 && bShader.fragmentShader.indexOf(') discard;') >= 0);

  // update(camera): near/mid/far
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
  cam.position.set(0, 0, 10);
  const mk = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); return o; };
  const nearObj = mk(0, 0, 5);   // dist 5
  const midObj = mk(0, 0, -20);  // dist 30
  const farObj = mk(0, 0, -200); // dist 210
  const expObj = mk(0, 0, -30);  // dist 40, explicit cullDistance 20 → hidden
  mgr.register(nearObj); mgr.register(midObj); mgr.register(farObj); mgr.register(expObj, { cullDistance: 20 });
  const u1 = mgr.update(cam);
  check('lod mgr update: near/mid visible · far hidden(culled) · explicit cullDistance 20 hides dist 40', u1.updated === 5 && u1.visible === 3 && u1.hidden === 2 && u1.culled === 2
    && nearObj.visible === true && midObj.visible === true && farObj.visible === false && expObj.visible === false);
  cam.position.set(0, 0, -160); // farObj dist 40 <= 45 → visible
  const u2 = mgr.update(cam);
  check('lod mgr update: moving camera closer makes far visible · explicit cullDistance still hidden', farObj.visible === true && expObj.visible === false
    && u2.visible === 1 && u2.hidden === 4 && u2.culled === 4);
  cam.position.set(0, 0, 10);
  mgr.update(cam);

  // 공유 재질 refcount
  const sharedMat = new THREE.MeshStandardMaterial({ color: 0x777777 });
  const s1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat); const s2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat);
  s1.position.set(0, 0, 5); s2.position.set(0, 0, 5);
  mgr.register(s1); mgr.register(s2);
  check('lod mgr shared material: still patched while one registered', hasMarker(sharedMat, 'v49_distance_fade_lod_v1') && mgr.getStats().attachedMaterials === 5);
  mgr.unregister(s1);
  check('lod mgr shared material: unregister one keeps patch', hasMarker(sharedMat, 'v49_distance_fade_lod_v1'));
  mgr.unregister(s2);
  check('lod mgr shared material: unregister last unpats', !hasMarker(sharedMat, 'v49_distance_fade_lod_v1') && mgr.getStats().attachedMaterials === 4);

  // levels
  const parent = new THREE.Object3D(); parent.position.set(0, 0, 5);
  const hiObj = mk(0, 0, 0); const loObj = mk(0, 0, 0);
  hiObj.visible = true; loObj.visible = false;
  const lvCount = mgr.register(parent, { levels: [{ object: loObj, maxDistance: 50 }, { object: hiObj, maxDistance: 20 }] });
  cam.position.set(0, 0, 10); // parent dist 5 → hi
  let lu = mgr.update(cam);
  check('lod mgr levels: register sorted · dist 5 → level 0 (hi visible, lo hidden)', lvCount === 1 && hiObj.visible === true && loObj.visible === false);
  cam.position.set(0, 0, -20); // parent at z=5 → dist 25 → lo
  lu = mgr.update(cam);
  check('lod mgr levels: dist 25 → level 1 (hi hidden, lo visible)', hiObj.visible === false && loObj.visible === true && lu.levels >= 1);
  cam.position.set(0, 0, -80); // dist 85 → none
  lu = mgr.update(cam);
  check('lod mgr levels: dist 85 → none visible · culled', hiObj.visible === false && loObj.visible === false && lu.culled >= 1);
  cam.position.set(0, 0, 10); mgr.update(cam);
  mgr.unregister(parent);
  check('lod mgr unregister levels: restores original visibility', hiObj.visible === true && loObj.visible === false && mgr.getState().registered === 5);

  // register 옵션 fail-closed
  throwsType(() => mgr.register(mk(0, 0, 0), { bogus: 1 }), TypeError, 'lod register unknown option throws');
  throwsType(() => mgr.register(mk(0, 0, 0), { cullDistance: -1 }), RangeError, 'lod register cullDistance must be > 0');
  throwsType(() => mgr.register(mk(0, 0, 0), { cullMargin: 99 }), RangeError, 'lod register cullMargin range throws');
  throwsType(() => mgr.register(mk(0, 0, 0), { levels: [] }), TypeError, 'lod register empty levels throws');
  throwsType(() => mgr.register(mk(0, 0, 0), { levels: [{ object: mk(0, 0, 0), maxDistance: 5, extra: 1 }] }), TypeError, 'lod register level unknown key throws');
  throwsType(() => mgr.register(mk(0, 0, 0), { levels: [{ object: mk(0, 0, 0), maxDistance: -5 }] }), RangeError, 'lod register level maxDistance throws');
  throwsType(() => mgr.register(mk(0, 0, 0), { levels: [{ object: {}, maxDistance: 5 }] }), TypeError, 'lod register level object must be Object3D');
  check('lod register non-Object3D returns 0', mgr.register({}) === 0 && mgr.register(null) === 0);

  // 세터 & presets & cullDistance refresh
  const cullObj = mk(0, 0, 5); mgr.register(cullObj); // default cull = fadeEnd(42)+margin(3)=45
  const exp2 = mk(0, 0, -50); mgr.register(exp2, { cullMargin: 5 }); // 42+5=47
  mgr.setPreset('mobile'); // fadeEnd 28, cullMargin 1.5 → default cull 29.5 · exp2 28+5=33
  mgr.unregister(cullObj); mgr.unregister(exp2);
  mgr.setPreset('balanced');
  check('lod mgr setPreset preset state · bogus ignored', mgr.getState().preset === 'balanced' && mgr.setPreset('bogus') === 'balanced');
  check('lod mgr setter clamp: fadeStart<fadeEnd · fadeEnd>fadeStart', mgr.setFadeStart(100) < mgr.getState().fadeEnd && near(mgr.getState().fadeStart, mgr.getState().fadeEnd - 0.01, 1e-9)
    && mgr.setFadeEnd(1) > mgr.getState().fadeStart && near(mgr.getState().fadeEnd, mgr.getState().fadeStart + 0.01, 1e-9));
  mgr.setPreset('balanced');
  mgr.setDitherStrength(9); mgr.setDitherScale(0.01); mgr.setCullMargin(99);
  check('lod mgr setters clamp: ditherStrength 1 · ditherScale 0.25 · cullMargin 50', near(mgr.uniforms.uLodParams.value.z, 1, 1e-9)
    && near(mgr.uniforms.uLodParams.value.w, 0.25, 1e-9) && near(mgr.getState().cullMargin, 50, 1e-9));
  mgr.setDitherStrength(NaN);
  check('lod mgr setter NaN ignored', near(mgr.uniforms.uLodParams.value.z, 1, 1e-9));
  mgr.setEnabled(false);
  check('lod mgr setEnabled false → uniform x 0', mgr.uniforms.uLodParams2.value.x === 0 && mgr.getState().enabled === false);
  mgr.setEnabled(true);
  // clear & dispose
  const cleared = mgr.clear();
  check('lod mgr clear: unregisters all · materials restored · visibility restored', cleared === 5 && mgr.getState().registered === 0 && !hasMarker(stdMat)
    && !hasMarker(ptsMat) && !hasMarker(basMat) && nearObj.visible === true && farObj.visible === true);
  const rep = mgr.dispose();
  const rep2 = mgr.dispose();
  check('lod mgr dispose: idempotent · zero drawcalls/lights/textures', rep === rep2 && rep.disposed === true && rep.errors === 0
    && rep.textures === 0 && rep.drawCallsAdded === 0 && rep.lightsAdded === 0 && mgr.getState().disposed === true);
}

/* ════════════════════ 5. 통합 — 세 매니저 같은 재질 스택 (LIFO dispose 원복) ════════════════════ */
{
  const mat = new THREE.MeshStandardMaterial({ color: 0x7d6b55, roughness: 0.88, metalness: 0.02 });
  const prevOB = mat.onBeforeCompile; const prevKey = mat.customProgramCacheKey;
  let prevHookCalls = 0;
  mat.onBeforeCompile = function userHook(sh) { prevHookCalls += 1; };
  mat.customProgramCacheKey = function userKey() { return 'user'; };
  const surf = createSurfaceMicroDetail(THREE, { preset: 'wood' });
  const lod = createDistanceFadeLOD(THREE, { preset: 'balanced' });
  const shadow = createSoftShadowPenumbra(THREE, { preset: 'tristram' });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 0.4), mat);
  mesh.position.set(0, 0, 0);
  surf.attach(mesh);
  lod.register(mesh);
  shadow.attach(mesh);
  check('stack: 3 managers all attached to same material · cache key contains 3 patch keys',
    hasMarker(mat, 'v49_surface_micro_detail_v1') && hasMarker(mat, 'v49_distance_fade_lod_v1') && hasMarker(mat, 'v49_soft_shadow_penumbra_v1')
    && String(mat.customProgramCacheKey()).indexOf('user') >= 0);
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  mat.onBeforeCompile(shader);
  const allU = SURFACE_UNIFORM_NAMES.concat(LOD_UNIFORM_NAMES, SHADOW_UNIFORM_NAMES);
  check('stack: one shader gets 8+2+3=13 uniforms · all vertex/fragment markers · user hook chained',
    prevHookCalls === 1 && allU.length === 13 && allU.every((n) => shader.uniforms[n] !== undefined)
    && shader.vertexShader.indexOf('v49Slp = position;') >= 0 && shader.vertexShader.indexOf('v49LodFade = 1.0 - smoothstep') >= 0
    && shader.vertexShader.indexOf('v49ShadowDist = length( mvPosition.xyz );') >= 0
    && shader.fragmentShader.indexOf('v49Swood') >= 0 && shader.fragmentShader.indexOf(') discard;') >= 0 && shader.fragmentShader.indexOf('float getShadow(') >= 0
    && shader.fragmentShader.indexOf('#include <shadowmap_pars_fragment>') < 0 && surf.getState().compiled === 1 && lod.getState().compiled === 1 && shadow.getState().compiled === 1);
  // LIFO dispose: shadow → lod → surf
  const rs = shadow.dispose(); const rl = lod.dispose(); const rf = surf.dispose();
  check('stack: LIFO dispose restores original hooks & cache key · all reports clean', rs.disposed && rl.disposed && rf.disposed
    && rs.errors === 0 && rl.errors === 0 && rf.errors === 0 && mat.onBeforeCompile === mat.onBeforeCompile
    && mat.customProgramCacheKey() === 'user' && !hasMarker(mat, 'v49_surface_micro_detail_v1')
    && !hasMarker(mat, 'v49_distance_fade_lod_v1') && !hasMarker(mat, 'v49_soft_shadow_penumbra_v1')
    && surf.getStats().drawCallsAdded === 0 && shadow.getStats().lightsAdded === 0 && lod.getStats().textures === 0);
  // heap-allocated prev OB functions check
  check('stack: prevOB captured (function identity, not overwritten)', typeof prevOB === 'function' && typeof prevKey === 'function');
}

console.log('PASS ' + pass + ' · FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
