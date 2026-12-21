// test_darkchoco_v49_part11.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.9 (차기 11탄)
//   「모서리 곡률 베벨 & 부드러운 엣지 림 · 감성적 회화 화법 색온도/LUT · 모바일 초경량 FXAA 3.11 + 미세 적응형 선명화」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part11.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RT/HalfFloat 는 ③ FXAA 구역에만)
//  · ① EdgeBevelSoftenerV49 — 프리셋(stone/plaster/iron) · 옵션 fail-closed · CPU 미러(dFdx/dFdy 곡률·베벨 노멀·스펙큘러·림·랩·소프트·디더·호흡) ·
//       실제 r147 ShaderChunk 주입(멱등·앵커) · 실 onBeforeCompile(7 uniform · 훅 체이닝 · 캐시 키 · group traverse · basic 스킵 · dispose 원복)
//  · ② PainterlyToneColorV49 — 프리셋(dawn/dusk/amber_hearth/misty_arden) · CPU 미러(채도 절제·S커브 대비·웜 하이라이트/쿨 섀도우·베일·롤오프·리프트·디더·펄스) ·
//       실제 r147 주입(INSTANCING 월드 위치) · 실 onBeforeCompile(7 uniform · 캐시 키 · 전 세터 · dispose 원복)
//  · ③ MobileLiteFXAAV49 — 옵션 fail-closed · CPU 미러(루마·조기종료·방향 탐지·스무딩·rgbA/rgbB 선택·적응형 선명화) ·
//       RenderTarget 1장(기본 UnsignedByte · halfFloat:true → HalfFloatType) · 전체화면 쿼드 4 verts/2 tris · ShaderMaterial · render/present 스텁 렌더러 계약 · dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  BEVEL_PRESETS, BEVEL_DEFAULTS, BEVEL_RANGES, BEVEL_UNIFORM_NAMES, BEVEL_SHADER_SOURCES,
  injectBevelVertex, injectBevelFragment, normalizeBevelOptions, bevelSampleCPU, bevelApplyCPU,
  createEdgeBevelSoftener, EdgeBevelSoftenerV49,
  PAINTERLY_PRESETS, PAINTERLY_DEFAULTS, PAINTERLY_RANGES, PAINTERLY_UNIFORM_NAMES, PAINTERLY_SHADER_SOURCES,
  injectToneVertex, injectToneFragment, normalizePainterlyOptions, painterlySampleCPU, painterlyGradeCPU,
  createPainterlyToneColor, PainterlyToneColorV49,
  FXAA_PRESETS, FXAA_DEFAULTS, FXAA_RANGES, FXAA_UNIFORM_NAMES, FXAA_VERTEX_SHADER, FXAA_FRAGMENT_SHADER, FXAA_SHADER_SOURCES,
  normalizeFXAAOptions, fxaaLumaCPU, fxaaShouldBlendCPU, fxaaDetectCPU, fxaaSmoothCPU, fxaaChooseCPU, fxaaSharpenCPU,
  createMobileLiteFXAA, MobileLiteFXAAV49,
} from '../src/dungeon/darkchoco_painterly_bevel_fxaa_v49.js';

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
const fract = (x) => x - Math.floor(x);
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const srgbToLinearT = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => { const n = parseInt(hex.slice(1), 16); return [srgbToLinearT(((n >> 16) & 255) / 255), srgbToLinearT(((n >> 8) & 255) / 255), srgbToLinearT((n & 255) / 255)]; };
const vn = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_painterly_bevel_fxaa_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
{
  const codeStart = SRC.indexOf("'use strict'");
  const fxaaHead = SRC.indexOf('■ ③ MobileLiteFXAAV49', codeStart);
  check('RT / HalfFloatType only inside ③ MobileLiteFXAA section', codeStart > 0 && fxaaHead > codeStart
    && SRC.slice(codeStart, fxaaHead).indexOf('WebGLRenderTarget') < 0 && SRC.slice(codeStart, fxaaHead).indexOf('HalfFloatType') < 0
    && SRC.slice(fxaaHead).indexOf('WebGLRenderTarget') >= 0 && SRC.slice(fxaaHead).indexOf('HalfFloatType') >= 0);
  check('WebGLRenderTarget used exactly once (1 RT policy)', (SRC.match(/new THREE\.WebGLRenderTarget\(/g) || []).length === 1);
  check('no RenderTarget in ①·② patch kit', SRC.slice(codeStart, fxaaHead).indexOf('RenderTarget') < 0);
}
check('module id/version', MODULE_ID === 'darkchoco_painterly_bevel_fxaa_v49' && MODULE_VERSION === '49.9.0');
check('default export carries all three builders + mirrors + handles', V49 && V49.createEdgeBevelSoftener === createEdgeBevelSoftener
  && V49.createPainterlyToneColor === createPainterlyToneColor && V49.createMobileLiteFXAA === createMobileLiteFXAA
  && V49.injectBevelVertex === injectBevelVertex && V49.injectToneFragment === injectToneFragment
  && V49.bevelSampleCPU === bevelSampleCPU && V49.painterlyGradeCPU === painterlyGradeCPU && V49.fxaaSharpenCPU === fxaaSharpenCPU
  && V49.EdgeBevelSoftenerV49 === EdgeBevelSoftenerV49 && V49.PainterlyToneColorV49 === PainterlyToneColorV49 && V49.MobileLiteFXAAV49 === MobileLiteFXAAV49);
check('brief name handles exist & wired', ['EdgeBevelSoftenerV49', 'PainterlyToneColorV49', 'MobileLiteFXAAV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('EdgeBevelSoftenerV49 handle', EdgeBevelSoftenerV49.id === 'EdgeBevelSoftenerV49' && EdgeBevelSoftenerV49.create === createEdgeBevelSoftener
  && EdgeBevelSoftenerV49.defaults === BEVEL_DEFAULTS && EdgeBevelSoftenerV49.ranges === BEVEL_RANGES
  && EdgeBevelSoftenerV49.presets === BEVEL_PRESETS && EdgeBevelSoftenerV49.programKey === 'v49-edge-bevel-softener-1'
  && EdgeBevelSoftenerV49.patchKey === 'v49_edge_bevel_softener_v1' && EdgeBevelSoftenerV49.shaderSources === BEVEL_SHADER_SOURCES);
check('PainterlyToneColorV49 handle', PainterlyToneColorV49.id === 'PainterlyToneColorV49' && PainterlyToneColorV49.create === createPainterlyToneColor
  && PainterlyToneColorV49.defaults === PAINTERLY_DEFAULTS && PainterlyToneColorV49.ranges === PAINTERLY_RANGES
  && PainterlyToneColorV49.presets === PAINTERLY_PRESETS && PainterlyToneColorV49.programKey === 'v49-painterly-tone-color-1'
  && PainterlyToneColorV49.patchKey === 'v49_painterly_tone_color_v1' && PainterlyToneColorV49.shaderSources === PAINTERLY_SHADER_SOURCES);
check('MobileLiteFXAAV49 handle', MobileLiteFXAAV49.id === 'MobileLiteFXAAV49' && MobileLiteFXAAV49.create === createMobileLiteFXAA
  && MobileLiteFXAAV49.defaults === FXAA_DEFAULTS && MobileLiteFXAAV49.ranges === FXAA_RANGES
  && MobileLiteFXAAV49.presets === FXAA_PRESETS && MobileLiteFXAAV49.programKey === 'v49-mobile-lite-fxaa-1'
  && MobileLiteFXAAV49.uniformNames === FXAA_UNIFORM_NAMES && MobileLiteFXAAV49.shaderSources === FXAA_SHADER_SOURCES);
check('constants deeply frozen', isFrozenDeep(BEVEL_PRESETS) && isFrozenDeep(BEVEL_DEFAULTS) && isFrozenDeep(BEVEL_RANGES) && isFrozenDeep(BEVEL_SHADER_SOURCES) && isFrozenDeep(BEVEL_UNIFORM_NAMES)
  && isFrozenDeep(PAINTERLY_PRESETS) && isFrozenDeep(PAINTERLY_DEFAULTS) && isFrozenDeep(PAINTERLY_RANGES) && isFrozenDeep(PAINTERLY_SHADER_SOURCES) && isFrozenDeep(PAINTERLY_UNIFORM_NAMES)
  && isFrozenDeep(FXAA_PRESETS) && isFrozenDeep(FXAA_DEFAULTS) && isFrozenDeep(FXAA_RANGES) && isFrozenDeep(FXAA_SHADER_SOURCES) && isFrozenDeep(FXAA_UNIFORM_NAMES));
check('uniform name lists', BEVEL_UNIFORM_NAMES.length === 9 && BEVEL_UNIFORM_NAMES.indexOf('uBevelLightDir') >= 0 && BEVEL_UNIFORM_NAMES.indexOf('uBevelTime') >= 0
  && BEVEL_UNIFORM_NAMES.indexOf('uBevelBox') >= 0 && BEVEL_UNIFORM_NAMES.indexOf('uBevelBoxCenter') >= 0
  && PAINTERLY_UNIFORM_NAMES.length === 7 && PAINTERLY_UNIFORM_NAMES.indexOf('uToneVeil') >= 0 && PAINTERLY_UNIFORM_NAMES.indexOf('uToneTime') >= 0
  && FXAA_UNIFORM_NAMES.length === 5 && FXAA_UNIFORM_NAMES[0] === 'tDiffuse' && FXAA_UNIFORM_NAMES[4] === 'uFxaaParams3');
check('bevel presets distinct (stone/plaster/iron)', Object.keys(BEVEL_PRESETS).join(',') === 'stone,plaster,iron'
  && BEVEL_PRESETS.stone.color !== BEVEL_PRESETS.plaster.color && BEVEL_PRESETS.plaster.color !== BEVEL_PRESETS.iron.color
  && BEVEL_PRESETS.iron.intensity > BEVEL_PRESETS.stone.intensity && BEVEL_PRESETS.stone.intensity > BEVEL_PRESETS.plaster.intensity
  && BEVEL_PRESETS.iron.edgeGain > BEVEL_PRESETS.stone.edgeGain && BEVEL_PRESETS.stone.edgeGain > BEVEL_PRESETS.plaster.edgeGain
  && BEVEL_PRESETS.plaster.softness > BEVEL_PRESETS.stone.softness && BEVEL_PRESETS.stone.softness > BEVEL_PRESETS.iron.softness
  && BEVEL_PRESETS.plaster.bevelWidth > BEVEL_PRESETS.stone.bevelWidth && BEVEL_PRESETS.stone.bevelWidth > BEVEL_PRESETS.iron.bevelWidth
  && ['stone', 'plaster', 'iron'].every((k) => near(Math.hypot(...BEVEL_PRESETS[k].lightDir), 1, 1e-6)));
check('painterly presets distinct (dawn/dusk/amber_hearth/misty_arden)', Object.keys(PAINTERLY_PRESETS).join(',') === 'dawn,dusk,amber_hearth,misty_arden'
  && new Set(['dawn', 'dusk', 'amber_hearth', 'misty_arden'].map((k) => PAINTERLY_PRESETS[k].warmColor + PAINTERLY_PRESETS[k].coolColor + PAINTERLY_PRESETS[k].veilColor)).size === 4
  && PAINTERLY_PRESETS.amber_hearth.warmStrength > PAINTERLY_PRESETS.dusk.warmStrength && PAINTERLY_PRESETS.dusk.warmStrength > PAINTERLY_PRESETS.dawn.warmStrength
  && PAINTERLY_PRESETS.dawn.warmStrength > PAINTERLY_PRESETS.misty_arden.warmStrength
  && PAINTERLY_PRESETS.dusk.coolStrength > PAINTERLY_PRESETS.misty_arden.coolStrength && PAINTERLY_PRESETS.misty_arden.coolStrength > PAINTERLY_PRESETS.dawn.coolStrength
  && PAINTERLY_PRESETS.amber_hearth.veilStrength > PAINTERLY_PRESETS.dusk.veilStrength && PAINTERLY_PRESETS.dusk.veilStrength > PAINTERLY_PRESETS.dawn.veilStrength
  && PAINTERLY_PRESETS.misty_arden.saturation < PAINTERLY_PRESETS.dusk.saturation && PAINTERLY_PRESETS.dusk.saturation < PAINTERLY_PRESETS.amber_hearth.saturation);
check('fxaa presets distinct (balanced/crisp/mobile)', Object.keys(FXAA_PRESETS).join(',') === 'balanced,crisp,mobile'
  && FXAA_PRESETS.mobile.edgeThreshold > FXAA_PRESETS.balanced.edgeThreshold && FXAA_PRESETS.balanced.edgeThreshold > FXAA_PRESETS.crisp.edgeThreshold
  && FXAA_PRESETS.crisp.sharpness > FXAA_PRESETS.balanced.sharpness && FXAA_PRESETS.balanced.sharpness > FXAA_PRESETS.mobile.sharpness
  && FXAA_PRESETS.mobile.spanMax < FXAA_PRESETS.balanced.spanMax && FXAA_PRESETS.balanced.spanMax === FXAA_PRESETS.crisp.spanMax
  && FXAA_PRESETS.mobile.subpix > FXAA_PRESETS.balanced.subpix && FXAA_PRESETS.balanced.subpix > FXAA_PRESETS.crisp.subpix
  && FXAA_PRESETS.crisp.adaptFloor > FXAA_PRESETS.balanced.adaptFloor && FXAA_PRESETS.balanced.adaptFloor > FXAA_PRESETS.mobile.adaptFloor);
check('FXAA_SHADER_SOURCES mirror', FXAA_SHADER_SOURCES.vertex === FXAA_VERTEX_SHADER && FXAA_SHADER_SOURCES.fragment === FXAA_FRAGMENT_SHADER
  && FXAA_SHADER_SOURCES.uniforms === FXAA_UNIFORM_NAMES && FXAA_SHADER_SOURCES.programKey === 'v49-mobile-lite-fxaa-1');
check('FXAA shader contains 3.11 lite + adaptive sharpen + encodings', [
  'v49LNW', 'v49LNE', 'v49LSW', 'v49LSE', 'v49FdirReduce', 'v49FrcpMin', 'vec2( -uFxaaParams.w )', 'v49Lw',
].every((s) => FXAA_FRAGMENT_SHADER.indexOf(s) >= 0)
  && FXAA_FRAGMENT_SHADER.indexOf('v49FrgbA') >= 0 && FXAA_FRAGMENT_SHADER.indexOf('v49FrgbB') >= 0
  && FXAA_FRAGMENT_SHADER.indexOf('v49LumaB < v49LMin || v49LumaB > v49LMax') >= 0
  && FXAA_FRAGMENT_SHADER.indexOf('v49Savg') >= 0 && FXAA_FRAGMENT_SHADER.indexOf('v49Sadapt') >= 0 && FXAA_FRAGMENT_SHADER.indexOf('vec3( -uFxaaParams2.y )') >= 0
  && FXAA_FRAGMENT_SHADER.indexOf('#include <encodings_fragment>') >= 0 && FXAA_VERTEX_SHADER.indexOf('vUv = uv;') >= 0);
check('BEVEL shader contains dFdx/dFdy curvature + box-edge bevel + soft/dither + gate', [
  'dFdx( v49BN )', 'dFdy( v49BN )', 'length( v49BdX ) + length( v49BdY )', 'exp( -max( v49Bcurv - uBevelParams.y, 0.0 ) * uBevelParams.x )',
  'uBevelBox.x > 0.0001 && uBevelBox.w > 0.0', 'v49BevelLocal - uBevelBoxCenter', 'v49Bsecond', '1.0 - smoothstep( 0.0, uBevelBox.w, v49Bsecond )',
  'float v49Bedge = clamp( max( v49BedgeCurv, v49BboxEdge ), 0.0, 1.0 );',
  'v49Bnb = normalize( v49BN - v49Bt * ( uBevelParams.z * v49Bedge ) )', 'v49Bspec', 'v49Brim', 'v49Bwrap', 'v49Bsoft', 'v49Bdith',
  'uBevelParams3.w > 0.5', 'gl_FragColor.rgb += v49Badd;',
].every((s) => BEVEL_SHADER_SOURCES.fragmentInject.indexOf(s) >= 0)
  && BEVEL_SHADER_SOURCES.vertexPars.indexOf('varying vec3 v49BevelLView;') >= 0 && BEVEL_SHADER_SOURCES.vertexPars.indexOf('varying vec3 v49BevelLocal;') >= 0
  && BEVEL_SHADER_SOURCES.vertexMain.indexOf('viewMatrix * vec4( uBevelLightDir, 0.0 )') >= 0 && BEVEL_SHADER_SOURCES.vertexMain.indexOf('v49BevelLocal = position;') >= 0);
check('PAINTERLY shader contains saturation/contrast/temp/veil/rolloff/lift/dither + instancing', [
  'uToneParams3.w > 0.5', 'smoothstep( v49Tpivot, min( v49Tpivot * 1.4, 1.0 ), v49Tl )', '1.0 - smoothstep( 0.0, v49Tpivot, v49Tl )',
  'v49Tg = vec3( v49Tl ) + ( v49Tc - vec3( v49Tl ) ) * uToneParams.x', 'v49Tgl * v49Tgl * ( 3.0 - 2.0 * v49Tgl )',
  'uToneWarm', 'uToneCool', 'uToneVeil', 'max( v49TrollL - 0.72, 0.0 )', '( 0.10 + 0.90 * v49Thi )', 'uToneParams2.y * ( 1.0 - smoothstep( 0.0, 0.35, v49Tlv ) )',
  'v49Tdith', 'gl_FragColor.rgb = max( v49Tv, vec3( 0.0 ) );',
].every((s) => PAINTERLY_SHADER_SOURCES.fragmentInject.indexOf(s) >= 0)
  && PAINTERLY_SHADER_SOURCES.vertexMain.indexOf('#ifdef USE_INSTANCING') >= 0 && PAINTERLY_SHADER_SOURCES.vertexMain.indexOf('instanceMatrix * v49ToneM') >= 0
  && PAINTERLY_SHADER_SOURCES.vertexMain.indexOf('modelMatrix * v49ToneM') >= 0);

/* ════════════════════ 2. ① EdgeBevelSoftenerV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeBevelOptions('x'), TypeError, 'bevel opts: non-object throws');
throwsType(() => normalizeBevelOptions({ bogus: 1 }), TypeError, 'bevel opts: unknown key throws');
throwsType(() => normalizeBevelOptions({ preset: 'marble' }), TypeError, 'bevel opts: unknown preset throws');
throwsType(() => normalizeBevelOptions({ edgeGain: 0.1 }), RangeError, 'bevel opts: edgeGain range');
throwsType(() => normalizeBevelOptions({ edgeGain: NaN }), TypeError, 'bevel opts: edgeGain NaN throws');
throwsType(() => normalizeBevelOptions({ edgeThreshold: 0.6 }), RangeError, 'bevel opts: edgeThreshold range');
throwsType(() => normalizeBevelOptions({ bevelBend: -0.1 }), RangeError, 'bevel opts: bevelBend range');
throwsType(() => normalizeBevelOptions({ softness: 3 }), RangeError, 'bevel opts: softness range');
throwsType(() => normalizeBevelOptions({ intensity: 5 }), RangeError, 'bevel opts: intensity range');
throwsType(() => normalizeBevelOptions({ specPower: 0.5 }), RangeError, 'bevel opts: specPower range');
throwsType(() => normalizeBevelOptions({ rimPower: 9 }), RangeError, 'bevel opts: rimPower range');
throwsType(() => normalizeBevelOptions({ wrapAmount: 1.1 }), RangeError, 'bevel opts: wrapAmount range');
throwsType(() => normalizeBevelOptions({ breathAmount: 0.6 }), RangeError, 'bevel opts: breathAmount range');
throwsType(() => normalizeBevelOptions({ breathSpeed: 7 }), RangeError, 'bevel opts: breathSpeed range');
throwsType(() => normalizeBevelOptions({ ditherStrength: 0.1 }), RangeError, 'bevel opts: ditherStrength range');
throwsType(() => normalizeBevelOptions({ bevelWidth: 2 }), RangeError, 'bevel opts: bevelWidth range');
throwsType(() => normalizeBevelOptions({ lightDir: [0, 0, 0] }), RangeError, 'bevel opts: zero lightDir throws');
throwsType(() => normalizeBevelOptions({ lightDir: [1, 2] }), TypeError, 'bevel opts: bad lightDir throws');
throwsType(() => normalizeBevelOptions({ color: 'gold' }), TypeError, 'bevel opts: color hex');
throwsType(() => normalizeBevelOptions({ softColor: '#12345' }), TypeError, 'bevel opts: softColor hex');
throwsType(() => normalizeBevelOptions({ name: '' }), TypeError, 'bevel opts: empty name');
{
  const o = normalizeBevelOptions({ preset: 'iron', intensity: 2.5, color: '#ff0000', lightDir: [0, 2, 0] });
  check('bevel opts: iron preset inherited & override · normalized lightDir · frozen', Object.isFrozen(o) && o.preset === 'iron' && o.intensity === 2.5
    && o.edgeGain === BEVEL_PRESETS.iron.edgeGain && o.specPower === BEVEL_PRESETS.iron.specPower && o.softColor === BEVEL_PRESETS.iron.softColor
    && o.bevelWidth === BEVEL_PRESETS.iron.bevelWidth
    && o.color === '#ff0000' && near(o.lightDir[1], 1, 1e-9) && o.lightDir[0] === 0 && o.name === BEVEL_DEFAULTS.name);
  const d = normalizeBevelOptions();
  check('bevel opts: defaults = stone preset', d.preset === 'stone' && d.edgeGain === BEVEL_PRESETS.stone.edgeGain && d.intensity === BEVEL_PRESETS.stone.intensity
    && d.color === BEVEL_PRESETS.stone.color && d.softColor === BEVEL_PRESETS.stone.softColor);
  check('bevel defaults frozen & lightDir normalized', Object.isFrozen(BEVEL_DEFAULTS) && near(Math.hypot(...BEVEL_DEFAULTS.lightDir), 1, 1e-6));
}

/* ── ① bevel CPU 미러 ── */
{
  const baseOpt = { preset: 'stone', breathAmount: 0, ditherStrength: 0 };
  const flat = bevelSampleCPU({ normal: [0, 0, 1], view: [0, 0, 1], light: [0, 0, 1], dNdx: [0, 0, 0], dNdy: [0, 0, 0] }, baseOpt);
  check('bevel CPU: flat derivatives → edge 0 · add [0,0,0]', flat.curv === 0 && flat.edge === 0 && flat.hi === 0 && flat.soft === 0
    && near(flat.add[0], 0, 1e-12) && near(flat.add[1], 0, 1e-12) && near(flat.add[2], 0, 1e-12));
  const edgePose = { normal: [0, 0, 1], view: [0.35, 0.25, 0.9], light: [0.3, 0.5, 0.8], dNdx: [1, 0, 0], dNdy: [0, 1, 0] };
  const cur = bevelSampleCPU(edgePose, baseOpt);
  check('bevel CPU: corner derivatives → edge→1 · curv=2 · positive highlight add', cur.curv === 2 && cur.edge > 0.99 && cur.edge < 1 && cur.hi > 0
    && cur.add[0] > 0 && cur.add[1] > 0 && cur.add[2] > 0 && cur.spec >= 0 && cur.rim >= 0 && cur.wrap >= 0 && cur.breath === 1);
  const belowThr = bevelSampleCPU({ normal: [0, 0, 1], view: [0, 0, 1], light: [0, 0, 1], dNdx: [0.1, 0, 0], dNdy: [0.1, 0, 0] }, { preset: 'stone', edgeThreshold: 0.5, breathAmount: 0 });
  check('bevel CPU: curvature below edgeThreshold → edge 0', belowThr.curv < 0.5 + 1e-9 && belowThr.edge === 0 && near(belowThr.add[0], 0, 1e-12));
  const gLo = bevelSampleCPU({ normal: [0, 0, 1], view: [0, 0, 1], light: [0, 0, 1], dNdx: [0.2, 0, 0], dNdy: [0, 0, 0] }, { preset: 'stone', edgeGain: 2, breathAmount: 0 });
  const gHi = bevelSampleCPU({ normal: [0, 0, 1], view: [0, 0, 1], light: [0, 0, 1], dNdx: [0.2, 0, 0], dNdy: [0, 0, 0] }, { preset: 'stone', edgeGain: 12, breathAmount: 0 });
  check('bevel CPU: higher edgeGain → stronger edge mask & add', gHi.edge > gLo.edge && gHi.edge > 0 && gHi.add[0] > gLo.add[0]);
  // intensity 선형 (soft=0 · dither=0 · breath=0)
  const linOpt = { preset: 'stone', softness: 0, ditherStrength: 0, breathAmount: 0, edgeThreshold: 0 };
  const i1 = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 1 }));
  const i2 = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 2 }));
  check('bevel CPU: intensity linear on highlight add', near(i2.add[0], i1.add[0] * 2, 1e-9) && near(i2.add[1], i1.add[1] * 2, 1e-9));
  // softness 선형 (intensity=0)
  const s0 = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 0, softness: 0.4 }));
  const s1 = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 0, softness: 1.2 }));
  check('bevel CPU: softness linear on soft fill add', s1.soft > s0.soft && near(s1.add[0], s0.add[0] * 3, 1e-9) && s0.add[0] > 0);
  // wrapAmount 선형 on soft
  const w0 = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 0, softness: 0.8, wrapAmount: 0.2 }));
  const w1 = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 0, softness: 0.8, wrapAmount: 0.8 }));
  check('bevel CPU: wrapAmount linear on soft fill add', near(w1.add[0], w0.add[0] * 4, 1e-9) && w1.soft > w0.soft);
  // dither
  const dA = bevelSampleCPU(Object.assign({}, edgePose, { frag: [12, 34] }), { preset: 'stone', breathAmount: 0, ditherStrength: 0.03, softness: 0 });
  const dB = bevelSampleCPU(Object.assign({}, edgePose, { frag: [12, 34] }), { preset: 'stone', breathAmount: 0, ditherStrength: 0.03, softness: 0 });
  const dC = bevelSampleCPU(Object.assign({}, edgePose, { frag: [90, 4] }), { preset: 'stone', breathAmount: 0, ditherStrength: 0.03, softness: 0 });
  const dOffAlt = bevelSampleCPU(Object.assign({}, edgePose, { frag: [90, 4] }), baseOpt);
  check('bevel CPU: dither deterministic & frag-dependent · ditherStrength 0 → frag no effect', dA.dither === dB.dither && dA.add[0] === dB.add[0]
    && dA.dither !== dC.dither && dA.add[0] !== dC.add[0] && cur.add[0] === dOffAlt.add[0]);
  // dither analytic: fract(sin(dot)*43758.5453)-0.5
  const expDith = fract(Math.sin(12 * 12.9898 + 34 * 78.233) * 43758.5453) - 0.5;
  check('bevel CPU: dither formula matches shader constant', near(dA.dither, expDith, 1e-12));
  // breath
  const br0 = bevelSampleCPU(Object.assign({}, edgePose, { time: 0 }), { preset: 'stone', breathAmount: 0.2, breathSpeed: 2, ditherStrength: 0 });
  const br1 = bevelSampleCPU(Object.assign({}, edgePose, { time: 0.7 }), { preset: 'stone', breathAmount: 0.2, breathSpeed: 2, ditherStrength: 0 });
  check('bevel CPU: breath animates with time', br0.breath !== br1.breath && br0.add[0] !== br1.add[0]
    && near(br0.breath, 1 + 0.2 * Math.sin(vdot([0, 0, 1], [1.7, 2.3, 3.1])), 1e-12));
  // color channel
  const red = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { color: '#ff0000', softness: 0 }));
  const blue = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { color: '#0000ff', softness: 0 }));
  check('bevel CPU: color channel responds (red vs blue)', red.add[0] > red.add[2] * 20 && blue.add[2] > blue.add[0] * 20);
  const redSoft = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 0, softness: 0.8, softColor: '#ff0000' }));
  const blueSoft = bevelSampleCPU(edgePose, Object.assign({}, linOpt, { intensity: 0, softness: 0.8, softColor: '#0000ff' }));
  check('bevel CPU: softColor channel responds', redSoft.add[0] > redSoft.add[2] * 20 && blueSoft.add[2] > blueSoft.add[0] * 20);
  // bevelBend → normal bends → spec changes
  const bendPose = { normal: [0, 0, 1], view: [0, 0, 1], light: [0.70710678, 0, 0.70710678], dNdx: [1, 0, 0], dNdy: [0, 0, 0] };
  const b0 = bevelSampleCPU(bendPose, { preset: 'stone', bevelBend: 0, breathAmount: 0, ditherStrength: 0 });
  const b1 = bevelSampleCPU(bendPose, { preset: 'stone', bevelBend: 1.2, breathAmount: 0, ditherStrength: 0 });
  check('bevel CPU: bevelBend tilts normal → specular changes (shader: v49Bnb)', b1.spec < b0.spec && b0.spec > 0.05);
  // rim: grazing view bigger than frontal
  const rimFront = bevelSampleCPU({ normal: [0, 0, 1], view: [0, 0, 1], light: [0.3, 0.5, 0.8], dNdx: [1, 0, 0], dNdy: [0, 1, 0] }, { preset: 'stone', bevelBend: 0, breathAmount: 0 });
  const rimGraze = bevelSampleCPU({ normal: [0, 0, 1], view: [0.95, 0, 0.25], light: [0.3, 0.5, 0.8], dNdx: [1, 0, 0], dNdy: [0, 1, 0] }, { preset: 'stone', bevelBend: 0, breathAmount: 0 });
  check('bevel CPU: grazing view → stronger fresnel rim', rimGraze.rim > rimFront.rim);
  // ndl/wrap factor: aligned light > behind light
  const litFront = bevelSampleCPU({ normal: [0, 0, 1], view: [0, 0, 1], light: [0, 0, 1], dNdx: [1, 0, 0], dNdy: [0, 1, 0] }, { preset: 'stone', bevelBend: 0, breathAmount: 0 });
  const litBack = bevelSampleCPU({ normal: [0, 0, 1], view: [0, 0, 1], light: [0, 0, -1], dNdx: [1, 0, 0], dNdy: [0, 1, 0] }, { preset: 'stone', bevelBend: 0, breathAmount: 0 });
  check('bevel CPU: front light lift (0.45+0.55·ndl) & wrap', litBack.wrap < 0.5 && litFront.wrap > 0.9 && litFront.ndl === 1 && litBack.ndl === 0 && litFront.hi > litBack.hi);
  // apply
  const ap = bevelApplyCPU([0.1, 0.2, 0.3], edgePose, baseOpt);
  check('bevelApplyCPU adds sample.add to rgb', near(ap[0], 0.1 + cur.add[0], 1e-12) && near(ap[1], 0.2 + cur.add[1], 1e-12) && near(ap[2], 0.3 + cur.add[2], 1e-12));
  // CPU fallback clamps bogus opts without throwing
  const bogus = bevelSampleCPU(edgePose, { intensity: 999, edgeGain: -5, color: 'nope', preset: 'nope' });
  check('bevel CPU: bogus opts clamp/fallback without throwing', Number.isFinite(bogus.add[0]) && bogus.edge >= 0 && bogus.edge <= 1);
  // 로컬 바운딩 박스 모서리 베벨 (boxEdge) — 파생이 0 이어도 직각 박스 모서리에서 동작
  const boxOpt = { preset: 'stone', breathAmount: 0, ditherStrength: 0, softness: 0, edgeThreshold: 0.03 };
  const boxBase = { normal: [0, 0, 1], view: [0.1, 0.1, 1], light: [0.3, 0.4, 0.86], dNdx: [0, 0, 0], dNdy: [0, 0, 0], box: { center: [0, 0, 0], half: [1, 1, 1], width: 0.1 } };
  const bxEdge = bevelSampleCPU(Object.assign({}, boxBase, { local: [1.0, 0.2, 1.0] }), boxOpt);
  const bxHalf = bevelSampleCPU(Object.assign({}, boxBase, { local: [0.95, 0.2, 1.0] }), boxOpt);
  const bxMid = bevelSampleCPU(Object.assign({}, boxBase, { local: [0.2, 0.2, 1.0] }), boxOpt);
  const bxInner = bevelSampleCPU(Object.assign({}, boxBase, { local: [0.2, 0.2, 0.5] }), boxOpt);
  check('bevel CPU: box-edge band — exact edge boxEdge 1 · half width 0.5 · face middle 0 · inner face 0 (minD gate)',
    bxEdge.edgeCurv === 0 && bxEdge.boxEdge > 0.99 && bxEdge.edge === bxEdge.boxEdge && bxEdge.add[0] > 0
    && near(bxHalf.boxEdge, 0.5, 1e-6) && near(bxHalf.edge, 0.5, 1e-6)
    && bxMid.boxEdge === 0 && bxMid.edge === 0 && near(bxMid.add[0], 0, 1e-12) && bxInner.boxEdge === 0);
  const bxWide = bevelSampleCPU(Object.assign({}, boxBase, { local: [0.9, 0.2, 1.0], box: { center: [0, 0, 0], half: [1, 1, 1] } }), Object.assign({}, boxOpt, { bevelWidth: 0.2 }));
  const bxNarrow = bevelSampleCPU(Object.assign({}, boxBase, { local: [0.9, 0.2, 1.0], box: { center: [0, 0, 0], half: [1, 1, 1] } }), Object.assign({}, boxOpt, { bevelWidth: 0.05 }));
  check('bevel CPU: wider bevelWidth → broader band (boxEdge up · box.width 없으면 opts.bevelWidth)', bxWide.boxEdge > bxNarrow.boxEdge && near(bxWide.boxEdge, 0.5, 1e-6) && bxNarrow.boxEdge === 0);
  const bxCenterOffset = bevelSampleCPU(Object.assign({}, boxBase, { local: [3.0, 1.2, 2.0], box: { center: [2, 1, 1], half: [1, 1, 1], width: 0.1 } }), boxOpt);
  check('bevel CPU: box center offset respected', bxCenterOffset.boxEdge > 0.99);
  const bxMax = bevelSampleCPU(Object.assign({}, edgePose, { local: [1.0, 0.2, 1.0], box: { center: [0, 0, 0], half: [1, 1, 1], width: 0.1 } }), boxOpt);
  check('bevel CPU: max(edgeCurv, boxEdge) — curvature and box edge combine without exceeding 1', bxMax.edgeCurv > 0.99 && bxMax.boxEdge > 0.99 && bxMax.edge === 1);
  // preset differentiation (키라이트 정렬 포즈에서 iron 이 가장 강한 모서리 하이라이트)
  const alignPose = { normal: [0, 0, 1], view: [0, 0, 1], light: vn([-0.75, 0, 0.66]), dNdx: [1, 0, 0], dNdy: [0, 0, 0] };
  const pStone = bevelSampleCPU(alignPose, { preset: 'stone', breathAmount: 0, ditherStrength: 0 });
  const pIron = bevelSampleCPU(alignPose, { preset: 'iron', breathAmount: 0, ditherStrength: 0 });
  check('bevel CPU: aligned key light — iron preset stronger highlight than stone', pIron.add[0] > pStone.add[0] && pStone.add[0] > 0 && pStone.spec > 0.5 && pIron.spec > 0.5);
  check('bevelSampleCPU returns frozen', Object.isFrozen(cur) && Object.isFrozen(cur.add));
}

/* ── ① bevel shader injection (real r147 chunks) ── */
{
  const VCH = THREE.ShaderChunk.meshphysical_vert;
  const FCH = THREE.ShaderChunk.meshphysical_frag;
  const v1 = injectBevelVertex(VCH);
  const f1 = injectBevelFragment(FCH);
  check('bevel injectVertex: adds pars after common & main after project_vertex', v1.indexOf('uniform vec3 uBevelLightDir;') > v1.indexOf('#include <common>')
    && v1.indexOf('v49BevelLView = normalize') > v1.indexOf('#include <project_vertex>') && v1.indexOf('v49BevelLocal = position;') >= 0 && v1 !== VCH);
  check('bevel injectFragment: adds pars & output_fragment inject', f1.indexOf('uniform vec3 uBevelSoftColor;') > f1.indexOf('#include <common>')
    && f1.indexOf('uniform vec4 uBevelBox;') > f1.indexOf('#include <common>') && f1.indexOf('dFdx( v49BN )') > f1.indexOf('#include <output_fragment>')
    && f1.indexOf('gl_FragColor.rgb += v49Badd;') >= 0 && f1 !== FCH);
  check('bevel inject idempotent', injectBevelVertex(v1) === v1 && injectBevelFragment(f1) === f1);
  throwsType(() => injectBevelVertex(''), TypeError, 'bevel injectVertex: empty throws');
  throwsType(() => injectBevelVertex('void main(){}'), Error, 'bevel injectVertex: missing anchors throws');
  throwsType(() => injectBevelFragment('void main(){}'), Error, 'bevel injectFragment: missing anchors throws');
  throwsType(() => injectBevelFragment(null), TypeError, 'bevel injectFragment: null throws');
}

/* ── ① createEdgeBevelSoftener (real THREE + onBeforeCompile) ── */
function fakeShader() {
  return { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
}
throwsType(() => createEdgeBevelSoftener(null), TypeError, 'bevel create: missing THREE throws');
throwsType(() => createEdgeBevelSoftener({}, {}), TypeError, 'bevel create: missing THREE ctors throws');
{
  const mgr = createEdgeBevelSoftener(THREE, { preset: 'stone' });
  const U = mgr.uniforms;
  check('bevel mgr: 9 uniforms with expected types', BEVEL_UNIFORM_NAMES.every((n) => n in U)
    && U.uBevelLightDir.value.isVector3 && U.uBevelParams.value.isVector4 && U.uBevelParams2.value.isVector4 && U.uBevelParams3.value.isVector4
    && U.uBevelBox.value.isVector4 && U.uBevelBoxCenter.value.isVector3
    && U.uBevelColor.value.isColor && U.uBevelSoftColor.value.isColor && U.uBevelTime.value === 0);
  check('bevel mgr: initial uniform values match stone preset (box xyz 0 · w bevelWidth)', U.uBevelParams.value.toArray().join(',') === [BEVEL_PRESETS.stone.edgeGain, BEVEL_PRESETS.stone.edgeThreshold, BEVEL_PRESETS.stone.bevelBend, BEVEL_PRESETS.stone.softness].join(',')
    && U.uBevelParams2.value.toArray().join(',') === [BEVEL_PRESETS.stone.intensity, BEVEL_PRESETS.stone.specPower, BEVEL_PRESETS.stone.rimPower, BEVEL_PRESETS.stone.wrapAmount].join(',')
    && U.uBevelParams3.value.toArray().join(',') === [BEVEL_PRESETS.stone.breathAmount, BEVEL_PRESETS.stone.breathSpeed, BEVEL_PRESETS.stone.ditherStrength, 1].join(',')
    && U.uBevelBox.value.toArray().join(',') === [0, 0, 0, BEVEL_PRESETS.stone.bevelWidth].join(',')
    && U.uBevelBoxCenter.value.toArray().join(',') === [0, 0, 0].join(',')
    && near(U.uBevelColor.value.r, hexLin(BEVEL_PRESETS.stone.color)[0], 1e-6));
  // attach/detach/traverse
  const std = new THREE.MeshStandardMaterial({ color: 0x808080 });
  const phys = new THREE.MeshPhysicalMaterial({ color: 0x909090 });
  const basic = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), std));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), phys));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basic));
  check('bevel mgr: attach group traverses 3 → 2 patched (basic skipped) · box hooks bound on std/phys meshes only', mgr.attach(group) === 2 && mgr.getState().attached === 2
    && group.children[0].onBeforeRender.name === 'v49BevelBoxBind' && group.children[1].onBeforeRender.name === 'v49BevelBoxBind' && group.children[2].onBeforeRender.name !== 'v49BevelBoxBind');
  // 박스 바운드 훅: onBeforeRender 가 지오메트리 bbox 반치수·중심·bevelWidth 를 uniform 에 채운다
  {
    const wallMesh = group.children[0];
    const prevBB = wallMesh.geometry.boundingBox;
    wallMesh.geometry.computeBoundingBox();
    wallMesh.onBeforeRender(null, null, null, wallMesh.geometry, std, null);
    const bb = wallMesh.geometry.boundingBox;
    check('bevel mgr: box hook fills uBevelBox(half extents · bevelWidth) & center from geometry bbox',
      near(U.uBevelBox.value.x, (bb.max.x - bb.min.x) / 2, 1e-6) && near(U.uBevelBox.value.y, (bb.max.y - bb.min.y) / 2, 1e-6)
      && near(U.uBevelBox.value.z, (bb.max.z - bb.min.z) / 2, 1e-6) && near(U.uBevelBox.value.w, BEVEL_PRESETS.stone.bevelWidth, 1e-9)
      && near(U.uBevelBoxCenter.value.x, (bb.max.x + bb.min.x) / 2, 1e-6) && bb !== prevBB);
    check('bevel mgr: setBevelWidth clamps & writes uniform w', mgr.setBevelWidth(9) === 1 && near(U.uBevelBox.value.w, 1) && mgr.setBevelWidth(0.12) === 0.12
      && near(U.uBevelBox.value.w, 0.12) && mgr.setBevelWidth(NaN) === 0.12 && mgr.getState().bevelWidth === 0.12);
    mgr.setBevelWidth(BEVEL_PRESETS.stone.bevelWidth);
    wallMesh.onBeforeRender(null, null, null, wallMesh.geometry, std, null);
    check('bevel mgr: box hook uses current bevelWidth', near(U.uBevelBox.value.w, BEVEL_PRESETS.stone.bevelWidth, 1e-9));
  }
  check('bevel mgr: attach idempotent (second attach 0)', mgr.attach(group) === 0 && mgr.getState().attached === 2);
  check('bevel mgr: patched cache key carries patch marker · basic untouched', String(std.customProgramCacheKey()).indexOf('v49_edge_bevel_softener_v1') >= 0
    && String(phys.customProgramCacheKey()).indexOf('v49_edge_bevel_softener_v1') >= 0 && String(basic.customProgramCacheKey()).indexOf('v49_') < 0);
  // compile
  const sh = fakeShader();
  std.onBeforeCompile(sh);
  check('bevel onBeforeCompile: 7 shared uniforms injected & shaders patched', BEVEL_UNIFORM_NAMES.every((n) => sh.uniforms[n] === U[n])
    && sh.vertexShader.indexOf('v49BevelLView') >= 0 && sh.fragmentShader.indexOf('dFdx( v49BN )') >= 0 && mgr.getState().compiled === 1);
  const vAfter = sh.vertexShader; const fAfter = sh.fragmentShader;
  std.onBeforeCompile(sh);
  check('bevel onBeforeCompile: re-compile same shader skipped (flag) · compiled stays 1', sh.vertexShader === vAfter && sh.fragmentShader === fAfter && mgr.getState().compiled === 1);
  phys.onBeforeCompile(fakeShader());
  check('bevel onBeforeCompile: second material compile → compiled 2', mgr.getState().compiled === 2);
  // detach one mesh
  const mesh1 = group.children[0];
  check('bevel mgr: detach(mesh) → 1 restored · box hook removed', mgr.detach(mesh1) === 1 && mgr.getState().attached === 1 && String(std.customProgramCacheKey()).indexOf('v49_') < 0
    && mesh1.onBeforeRender.name !== 'v49BevelBoxBind');
  mgr.attach(mesh1);
  // hook chaining + base cache key preserved
  const prevOB = function (shader) { shader.chained = true; };
  const prevKey = function () { return 'baseKey'; };
  const chained = new THREE.MeshStandardMaterial();
  chained.onBeforeCompile = prevOB; chained.customProgramCacheKey = prevKey;
  const mgr2 = createEdgeBevelSoftener(THREE, { preset: 'plaster' });
  check('bevel mgr2: attach chained material', mgr2.attach(chained) === 1 && chained.customProgramCacheKey() === 'baseKey|v49_edge_bevel_softener_v1');
  const sh2 = fakeShader(); chained.onBeforeCompile(sh2);
  check('bevel mgr2: previous onBeforeCompile hook chained before injection', sh2.chained === true && sh2.fragmentShader.indexOf('uBevelSoftColor') >= 0);
  mgr2.dispose();
  check('bevel mgr2: dispose restores original hooks', chained.onBeforeCompile === prevOB && chained.customProgramCacheKey === prevKey);
  // createMaterial
  const cm = mgr.createMaterial({ color: 0x123456, roughness: 0.7, metalness: 0.2 });
  check('bevel mgr: createMaterial returns patched MeshStandardMaterial', !!cm && cm.isMeshStandardMaterial && String(cm.customProgramCacheKey()).indexOf('v49_edge_bevel_softener_v1') >= 0);
  throwsType(() => mgr.createMaterial({ bogus: 1 }), TypeError, 'bevel mgr: createMaterial unknown param throws');
  // setPreset
  check('bevel mgr: setPreset iron updates uniforms & state', mgr.setPreset('iron') === 'iron' && mgr.getState().preset === 'iron'
    && near(U.uBevelParams.value.x, BEVEL_PRESETS.iron.edgeGain) && near(U.uBevelParams2.value.x, BEVEL_PRESETS.iron.intensity)
    && mgr.setPreset('bogus') === 'iron');
  check('bevel mgr: setLightDir normalizes & rejects bad input', (() => { const r = mgr.setLightDir([0, 3, 0]); return near(r[1], 1, 1e-9) && r[0] === 0; })()
    && (() => { const before = mgr.getState().lightDir[1]; const r = mgr.setLightDir([0, 0, 0]); return r[1] === before; })());
  // setters clamp
  check('bevel mgr: setEdgeGain clamps to [0.5,30] & ignores NaN', mgr.setEdgeGain(999) === 30 && mgr.setEdgeGain(-5) === 0.5
    && mgr.setEdgeGain(4) === 4 && mgr.setEdgeGain(NaN) === 4);
  check('bevel mgr: setEdgeThreshold/BevelBend/Softness', mgr.setEdgeThreshold(9) === 0.5 && mgr.setBevelBend(-1) === 0 && mgr.setSoftness(99) === 2);
  check('bevel mgr: setIntensity/SpecPower/RimPower/WrapAmount', mgr.setIntensity(-1) === 0 && mgr.setSpecPower(999) === 64
    && mgr.setRimPower(0.1) === 0.5 && mgr.setWrapAmount(2) === 1);
  check('bevel mgr: setBreathAmount/BreathSpeed/DitherStrength', mgr.setBreathAmount(1) === 0.5 && mgr.setBreathSpeed(99) === 6 && mgr.setDitherStrength(-1) === 0);
  check('bevel mgr: setColor / setSoftColor validate hex', mgr.setColor('#112233') === true && mgr.setColor('nope') === false
    && mgr.getState().color === '#112233' && mgr.setSoftColor('#445566') === true && mgr.setSoftColor('#123') === false && mgr.getState().softColor === '#445566');
  // enabled
  check('bevel mgr: setEnabled toggles uniform gate w', mgr.setEnabled(false) === false && U.uBevelParams3.value.w === 0
    && mgr.setEnabled(true) === true && U.uBevelParams3.value.w === 1);
  // time
  check('bevel mgr: update clamps dt ≤0.25 · seek · ignores NaN', mgr.seek(0) === 0 && mgr.update(0.1) === 0.1 && mgr.update(5) === 0.35
    && mgr.update(NaN) === 0.35 && mgr.seek(2.5) === 2.5 && U.uBevelTime.value === 2.5 && mgr.seek(-3) === 0 && mgr.seek(NaN) === 0);
  const st = mgr.getState(); const sg = mgr.getStats();
  check('bevel mgr: getState & getStats contract', st.attached === 3 && st.compiled === 2 && st.disposed === false && st.enabled === true
    && st.boxHalfExtents.length === 3 && st.boxCenter.length === 3 && st.bevelWidth === BEVEL_PRESETS.iron.bevelWidth
    && sg.drawCallsAdded === 0 && sg.textures === 0 && sg.lightsAdded === 0 && sg.mappedUniforms === 9 && sg.halfFloatUsed === false && sg.attachedMaterials === 3);
  const rep = mgr.dispose();
  check('bevel mgr: dispose restores 3 materials (std·phys·cm) · 2 box-bound meshes · reports · idempotent', rep.disposed === true && rep.materials === 3 && rep.meshes === 2 && rep.errors === 0
    && rep.drawCallsAdded === 0 && rep.halfFloatUsed === false && mgr.dispose() === rep
    && String(std.customProgramCacheKey()).indexOf('v49_') < 0 && String(phys.customProgramCacheKey()).indexOf('v49_') < 0
    && String(cm.customProgramCacheKey()).indexOf('v49_') < 0 && std.onBeforeCompile.name !== 'v49KitOnBeforeCompile'
    && group.children[0].onBeforeRender.name !== 'v49BevelBoxBind' && group.children[1].onBeforeRender.name !== 'v49BevelBoxBind');
  check('bevel mgr: after dispose — attach 0 · createMaterial null · setters safe', mgr.attach(group) === 0 && mgr.createMaterial({}) === null
    && mgr.setIntensity(2) === U.uBevelParams2.value.x && mgr.update(0.1) === 0 && mgr.setEnabled(true) === false && mgr.getState().disposed === true);
  cm.dispose();
}
{
  // 공유 재질 분리(r147 은 material.id 가 바뀔 때만 재질 uniform 업로드) — 메시별 바운딩 박스가 올바로 적용되도록 클론
  const shareMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
  const shareGroup = new THREE.Group();
  const bigMesh = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), shareMat);
  const smallMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shareMat);
  shareGroup.add(bigMesh); shareGroup.add(smallMesh);
  const sm = createEdgeBevelSoftener(THREE, { preset: 'stone' });
  check('bevel share: attach clones shared material per mesh — returns 2 · materials distinct · original keeps first mesh', sm.attach(shareGroup) === 2
    && bigMesh.material !== smallMesh.material && bigMesh.material === shareMat && shareMat.isMeshStandardMaterial
    && String(bigMesh.material.customProgramCacheKey()).indexOf('v49_edge_bevel_softener_v1') >= 0 && String(smallMesh.material.customProgramCacheKey()).indexOf('v49_edge_bevel_softener_v1') >= 0
    && sm.getState().attached === 2 && bigMesh.onBeforeRender.name === 'v49BevelBoxBind' && smallMesh.onBeforeRender.name === 'v49BevelBoxBind');
  bigMesh.onBeforeRender(null, null, null, bigMesh.geometry, bigMesh.material, null);
  const boxBig = sm.uniforms.uBevelBox.value.toArray();
  smallMesh.onBeforeRender(null, null, null, smallMesh.geometry, smallMesh.material, null);
  const boxSmall = sm.uniforms.uBevelBox.value.toArray();
  check('bevel share: per-mesh box hook writes each geometry half extents (4×2×6 vs 1×1×1)', near(boxBig[0], 2, 1e-6) && near(boxBig[1], 1, 1e-6) && near(boxBig[2], 3, 1e-6)
    && near(boxSmall[0], 0.5, 1e-6) && near(boxSmall[1], 0.5, 1e-6) && near(boxSmall[2], 0.5, 1e-6)
    && near(boxBig[3], Math.min(BEVEL_PRESETS.stone.bevelWidth, 0.45 * 1), 1e-9) && near(boxSmall[3], Math.min(BEVEL_PRESETS.stone.bevelWidth, 0.45 * 0.5), 1e-9));
  const srep = sm.dispose();
  check('bevel share: dispose restores mesh.material & original patch · reports materials 2 · meshes 2 · idempotent', srep.disposed === true && srep.materials === 2 && srep.meshes === 2 && srep.errors === 0
    && sm.dispose() === srep && bigMesh.material === shareMat && smallMesh.material === shareMat
    && String(shareMat.customProgramCacheKey()).indexOf('v49_') < 0 && bigMesh.onBeforeRender.name !== 'v49BevelBoxBind');
  shareMat.dispose();
}

/* ════════════════════ 3. ② PainterlyToneColorV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizePainterlyOptions('x'), TypeError, 'tone opts: non-object throws');
throwsType(() => normalizePainterlyOptions({ bogus: 1 }), TypeError, 'tone opts: unknown key throws');
throwsType(() => normalizePainterlyOptions({ preset: 'noon' }), TypeError, 'tone opts: unknown preset throws');
throwsType(() => normalizePainterlyOptions({ saturation: 2 }), RangeError, 'tone opts: saturation range');
throwsType(() => normalizePainterlyOptions({ contrast: -0.1 }), RangeError, 'tone opts: contrast range');
throwsType(() => normalizePainterlyOptions({ warmStrength: 3 }), RangeError, 'tone opts: warmStrength range');
throwsType(() => normalizePainterlyOptions({ coolStrength: -1 }), RangeError, 'tone opts: coolStrength range');
throwsType(() => normalizePainterlyOptions({ veilStrength: 2 }), RangeError, 'tone opts: veilStrength range');
throwsType(() => normalizePainterlyOptions({ shadowLift: 1 }), RangeError, 'tone opts: shadowLift range');
throwsType(() => normalizePainterlyOptions({ pivot: 0.02 }), RangeError, 'tone opts: pivot range');
throwsType(() => normalizePainterlyOptions({ highlightRolloff: 2 }), RangeError, 'tone opts: highlightRolloff range');
throwsType(() => normalizePainterlyOptions({ ditherStrength: 0.1 }), RangeError, 'tone opts: ditherStrength range');
throwsType(() => normalizePainterlyOptions({ pulseAmount: 1 }), RangeError, 'tone opts: pulseAmount range');
throwsType(() => normalizePainterlyOptions({ pulseSpeed: 5 }), RangeError, 'tone opts: pulseSpeed range');
throwsType(() => normalizePainterlyOptions({ saturation: NaN }), TypeError, 'tone opts: NaN throws');
throwsType(() => normalizePainterlyOptions({ warmColor: 'gold' }), TypeError, 'tone opts: warmColor hex');
throwsType(() => normalizePainterlyOptions({ coolColor: '#12345' }), TypeError, 'tone opts: coolColor hex');
throwsType(() => normalizePainterlyOptions({ veilColor: 'white' }), TypeError, 'tone opts: veilColor hex');
throwsType(() => normalizePainterlyOptions({ name: '' }), TypeError, 'tone opts: empty name');
{
  const o = normalizePainterlyOptions({ preset: 'misty_arden', saturation: 0.5, warmColor: '#ff0000' });
  check('tone opts: misty_arden inherited & override · frozen', Object.isFrozen(o) && o.preset === 'misty_arden' && o.saturation === 0.5
    && o.contrast === PAINTERLY_PRESETS.misty_arden.contrast && o.warmStrength === PAINTERLY_PRESETS.misty_arden.warmStrength
    && o.coolColor === PAINTERLY_PRESETS.misty_arden.coolColor && o.warmColor === '#ff0000' && o.name === PAINTERLY_DEFAULTS.name);
  const d = normalizePainterlyOptions();
  check('tone opts: defaults = dawn preset', d.preset === 'dawn' && d.saturation === PAINTERLY_PRESETS.dawn.saturation && d.warmColor === PAINTERLY_PRESETS.dawn.warmColor);
}

/* ── ② tone CPU 미러 ── */
{
  const neutral = {
    preset: 'dawn', saturation: 1, contrast: 0, warmStrength: 0, coolStrength: 0, veilStrength: 0, shadowLift: 0,
    highlightRolloff: 0, ditherStrength: 0, pulseAmount: 0,
  };
  const g = painterlyGradeCPU([0.5, 0.5, 0.5], neutral, { wp: [1, 2, 3], time: 1, frag: [5, 6] });
  check('tone CPU: identity on neutral gray (all neutral params)', near(g[0], 0.5, 1e-9) && near(g[1], 0.5, 1e-9) && near(g[2], 0.5, 1e-9));
  const sat0 = painterlyGradeCPU([0.8, 0.4, 0.2], Object.assign({}, neutral, { saturation: 0 }), {});
  const lumaIn = 0.8 * 0.2126 + 0.4 * 0.7152 + 0.2 * 0.0722;
  check('tone CPU: saturation 0 → luma gray (채도 절제)', near(sat0[0], lumaIn, 1e-9) && near(sat0[1], lumaIn, 1e-9) && near(sat0[2], lumaIn, 1e-9));
  const satHalf = painterlyGradeCPU([0.8, 0.4, 0.2], Object.assign({}, neutral, { saturation: 0.5 }), {});
  check('tone CPU: saturation 0.5 halves chroma around luma', near(satHalf[0], lumaIn + (0.8 - lumaIn) * 0.5, 1e-9) && near(satHalf[2], lumaIn + (0.2 - lumaIn) * 0.5, 1e-9));
  const cDark = painterlyGradeCPU([0.2, 0.2, 0.2], Object.assign({}, neutral, { contrast: 0.6 }), {});
  const cMid = painterlyGradeCPU([0.5, 0.5, 0.5], Object.assign({}, neutral, { contrast: 0.6 }), {});
  const cHi = painterlyGradeCPU([0.8, 0.8, 0.8], Object.assign({}, neutral, { contrast: 0.6 }), {});
  check('tone CPU: S-curve contrast — dark darker · mid fixed · bright brighter', cDark[0] < 0.2 - 0.005 && near(cMid[0], 0.5, 1e-9) && cHi[0] > 0.8 + 0.005);
  check('tone CPU: contrast 0 leaves luma curve untouched', near(painterlyGradeCPU([0.3, 0.3, 0.3], neutral, {})[0], 0.3, 1e-9));
  // warm highlights × cool shadows masks
  const tmpOpt = { preset: 'dusk', ditherStrength: 0, pulseAmount: 0 };
  const grayHi = painterlyGradeCPU([0.85, 0.85, 0.85], tmpOpt, {});
  const grayMid = painterlyGradeCPU([PAINTERLY_PRESETS.dusk.pivot, PAINTERLY_PRESETS.dusk.pivot, PAINTERLY_PRESETS.dusk.pivot], tmpOpt, {});
  const grayLo = painterlyGradeCPU([0.04, 0.04, 0.04], tmpOpt, {});
  const sHi = painterlySampleCPU([0.85, 0.85, 0.85], tmpOpt, {});
  const sMid = painterlySampleCPU([PAINTERLY_PRESETS.dusk.pivot, PAINTERLY_PRESETS.dusk.pivot, PAINTERLY_PRESETS.dusk.pivot], tmpOpt, {});
  const sLo = painterlySampleCPU([0.04, 0.04, 0.04], tmpOpt, {});
  check('tone CPU: warm highlight mask (hi→1 at bright · 0 at dark) & cool shadow mask (sh→1 at dark · 0 at bright)',
    sHi.hi > 0.95 && sHi.sh === 0 && sLo.hi === 0 && sLo.sh > 0.85 && sMid.hi === 0 && sMid.sh === 0
    && sHi.warmAdd[0] > 0 && sHi.coolAdd[0] === 0 && sLo.coolAdd[2] > 0 && sLo.warmAdd[0] === 0);
  check('tone CPU: dusk bright pixel warmer (r>b) & dark pixel cooler (b>r)', grayHi[0] - grayHi[2] > 0.02 && grayLo[2] - grayLo[0] > 0.002);
  // warm/cool strength zero removes tint
  const noTint = painterlySampleCPU([0.85, 0.85, 0.85], Object.assign({}, tmpOpt, { warmStrength: 0, coolStrength: 0, veilStrength: 0, shadowLift: 0, contrast: 0, saturation: 1, highlightRolloff: 0 }), {});
  check('tone CPU: warm/cool/veil 0 → warmAdd & coolAdd zero', noTint.warmAdd[0] === 0 && noTint.coolAdd[0] === 0 && near(noTint.out[0], 0.85, 1e-9));
  // veil lifts (screen-like) & scales with highlight
  const veilOff = painterlySampleCPU([0.5, 0.5, 0.5], { preset: 'amber_hearth', ditherStrength: 0, pulseAmount: 0, warmStrength: 0, coolStrength: 0, shadowLift: 0, contrast: 0, saturation: 1, highlightRolloff: 0, veilStrength: 0 }, {});
  const veilOn = painterlySampleCPU([0.5, 0.5, 0.5], { preset: 'amber_hearth', ditherStrength: 0, pulseAmount: 0, warmStrength: 0, coolStrength: 0, shadowLift: 0, contrast: 0, saturation: 1, highlightRolloff: 0 }, {});
  check('tone CPU: veil screen-lifts mid tone & stays in bounds', veilOn.out[0] > veilOff.out[0] && veilOn.out[0] <= 1 && veilOn.veil > 0);
  const veilBright = painterlySampleCPU([0.9, 0.9, 0.9], Object.assign(tmpOpt, { warmStrength: 0, coolStrength: 0, shadowLift: 0, contrast: 0, saturation: 1, highlightRolloff: 0, pulseAmount: 0 }), {});
  const veilDark = painterlySampleCPU([0.1, 0.1, 0.1], Object.assign(tmpOpt, { warmStrength: 0, coolStrength: 0, shadowLift: 0, contrast: 0, saturation: 1, highlightRolloff: 0, pulseAmount: 0 }), {});
  check('tone CPU: veil stronger on highlights (0.35+0.65·hi)', veilBright.veil > veilDark.veil && veilDark.veil > 0);
  // highlight rolloff
  const roll0 = painterlyGradeCPU([1.2, 1.2, 1.2], Object.assign({}, neutral, { highlightRolloff: 0 }), {});
  const roll1 = painterlyGradeCPU([1.2, 1.2, 1.2], Object.assign({}, neutral, { highlightRolloff: 0.8 }), {});
  const rollLow = painterlyGradeCPU([0.6, 0.6, 0.6], Object.assign({}, neutral, { highlightRolloff: 0.8 }), {});
  check('tone CPU: highlight rolloff compresses only above 0.72 shoulder', roll1[0] < roll0[0] && near(rollLow[0], 0.6, 1e-9));
  // shadow lift
  const liftOn = painterlySampleCPU([0.02, 0.02, 0.02], Object.assign({}, neutral, { coolStrength: 0, shadowLift: 0.08 }), {});
  const liftOff = painterlySampleCPU([0.02, 0.02, 0.02], neutral, {});
  check('tone CPU: shadowLift raises dark with cool tint', liftOn.out[2] > liftOff.out[2] && liftOn.out[2] > liftOn.out[0]);
  // dither & pulse
  const dA = painterlySampleCPU([0.5, 0.5, 0.5], Object.assign({}, neutral, { ditherStrength: 0.01 }), { frag: [10, 20] });
  const dB = painterlySampleCPU([0.5, 0.5, 0.5], Object.assign({}, neutral, { ditherStrength: 0.01 }), { frag: [10, 20] });
  const dC = painterlySampleCPU([0.5, 0.5, 0.5], Object.assign({}, neutral, { ditherStrength: 0.01 }), { frag: [70, 30] });
  check('tone CPU: dither deterministic & frag-dependent', dA.out[0] === dB.out[0] && dA.out[0] !== dC.out[0]);
  const pA = painterlySampleCPU([0.5, 0.5, 0.5], { preset: 'dawn', ditherStrength: 0 }, { wp: [0, 0, 0], time: 0 });
  const pB = painterlySampleCPU([0.5, 0.5, 0.5], { preset: 'dawn', ditherStrength: 0 }, { wp: [0, 0, 0], time: 1.5 });
  const pC = painterlySampleCPU([0.5, 0.5, 0.5], { preset: 'dawn', ditherStrength: 0, pulseAmount: 0 }, { wp: [0, 0, 0], time: 1.5 });
  check('tone CPU: slow pulse modulates veil over time · pulseAmount 0 → veilMod 1', pA.veilMod !== pB.veilMod && pC.veilMod === 1 && pA.out[0] !== pB.out[0]);
  // presets differ in character
  const darkPix = [0.02, 0.02, 0.02];
  const brightPix = [0.85, 0.85, 0.85];
  const res = {};
  for (const k of ['dawn', 'dusk', 'amber_hearth', 'misty_arden']) {
    const sb = painterlySampleCPU(brightPix, { preset: k, ditherStrength: 0 }, {});
    const sd = painterlySampleCPU(darkPix, { preset: k, ditherStrength: 0 }, {});
    res[k] = { warm: sb.warmAdd[0], cool: sd.coolAdd[2], sat: sb.saturated };
  }
  check('tone CPU: amber_hearth warmest highlight · dusk coolest shadow · misty_arden softest saturation',
    res.amber_hearth.warm > res.dusk.warm && res.dusk.warm > res.dawn.warm && res.dawn.warm > res.misty_arden.warm
    && res.dusk.cool > res.misty_arden.cool && res.misty_arden.cool > res.amber_hearth.cool
    && PAINTERLY_PRESETS.misty_arden.saturation < PAINTERLY_PRESETS.dusk.saturation && PAINTERLY_PRESETS.dusk.saturation < PAINTERLY_PRESETS.amber_hearth.saturation);
  // output non-negative & HDR safe
  const hdr = painterlyGradeCPU([4, 2, 0.5], { preset: 'amber_hearth', ditherStrength: 0 }, {});
  check('tone CPU: HDR input graded safely non-negative (contrast clamped luma)', hdr.every((x) => Number.isFinite(x) && x >= 0));
  const sample = painterlySampleCPU([0.5, 0.5, 0.5], { preset: 'dusk' }, {});
  const grade = painterlyGradeCPU([0.5, 0.5, 0.5], { preset: 'dusk' }, {});
  check('tone CPU: grade equals sample.out · frozen', near(grade[0], sample.out[0], 1e-12) && Object.isFrozen(sample) && Object.isFrozen(sample.out));
  const bogus = painterlyGradeCPU([0.5, 0.5, 0.5], { preset: 'nope', saturation: 99, warmColor: 'x' }, {});
  check('tone CPU: bogus opts clamp/fallback without throwing', bogus.every((x) => Number.isFinite(x) && x >= 0));
}

/* ── ② tone shader injection (real r147 chunks) ── */
{
  const VCH = THREE.ShaderChunk.meshphysical_vert;
  const FCH = THREE.ShaderChunk.meshphysical_frag;
  const v1 = injectToneVertex(VCH);
  const f1 = injectToneFragment(FCH);
  check('tone injectVertex: varying after common & world-position block after project_vertex (instancing)',
    v1.indexOf('varying vec3 v49ToneWP;') > v1.indexOf('#include <common>') && v1.indexOf('v49ToneWP = ( modelMatrix * v49ToneM ).xyz;') > v1.indexOf('#include <project_vertex>')
    && v1.indexOf('instanceMatrix * v49ToneM') >= 0 && v1 !== VCH);
  check('tone injectFragment: pars after common & grade after output_fragment', f1.indexOf('uniform vec3 uToneVeil;') > f1.indexOf('#include <common>')
    && f1.indexOf('uToneParams3.w > 0.5') > f1.indexOf('#include <output_fragment>') && f1.indexOf('gl_FragColor.rgb = max( v49Tv, vec3( 0.0 ) );') >= 0 && f1 !== FCH);
  check('tone inject idempotent', injectToneVertex(v1) === v1 && injectToneFragment(f1) === f1);
  throwsType(() => injectToneVertex(''), TypeError, 'tone injectVertex: empty throws');
  throwsType(() => injectToneVertex('void main(){}'), Error, 'tone injectVertex: missing anchors throws');
  throwsType(() => injectToneFragment('void main(){}'), Error, 'tone injectFragment: missing anchors throws');
}

/* ── ② createPainterlyToneColor (real THREE + onBeforeCompile) ── */
throwsType(() => createPainterlyToneColor(null), TypeError, 'tone create: missing THREE throws');
throwsType(() => createPainterlyToneColor({}, {}), TypeError, 'tone create: missing THREE ctors throws');
{
  const mgr = createPainterlyToneColor(THREE, { preset: 'dawn' });
  const U = mgr.uniforms;
  check('tone mgr: 7 uniforms with expected types', PAINTERLY_UNIFORM_NAMES.every((n) => n in U)
    && U.uToneWarm.value.isColor && U.uToneCool.value.isColor && U.uToneVeil.value.isColor
    && U.uToneParams.value.isVector4 && U.uToneParams2.value.isVector4 && U.uToneParams3.value.isVector4 && U.uToneTime.value === 0);
  check('tone mgr: initial uniform values match dawn preset', U.uToneParams.value.toArray().join(',') === [PAINTERLY_PRESETS.dawn.saturation, PAINTERLY_PRESETS.dawn.contrast, PAINTERLY_PRESETS.dawn.warmStrength, PAINTERLY_PRESETS.dawn.coolStrength].join(',')
    && U.uToneParams2.value.toArray().join(',') === [PAINTERLY_PRESETS.dawn.veilStrength, PAINTERLY_PRESETS.dawn.shadowLift, PAINTERLY_PRESETS.dawn.pivot, PAINTERLY_PRESETS.dawn.highlightRolloff].join(',')
    && U.uToneParams3.value.toArray().join(',') === [PAINTERLY_PRESETS.dawn.ditherStrength, PAINTERLY_PRESETS.dawn.pulseAmount, PAINTERLY_PRESETS.dawn.pulseSpeed, 1].join(',')
    && near(U.uToneWarm.value.r, hexLin(PAINTERLY_PRESETS.dawn.warmColor)[0], 1e-6));
  const std = new THREE.MeshStandardMaterial({ color: 0x808080 });
  const phys = new THREE.MeshPhysicalMaterial({ color: 0x909090 });
  const basic = new THREE.MeshBasicMaterial();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), std));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), phys));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basic));
  check('tone mgr: attach group → 2 patched (basic skipped) · idempotent', mgr.attach(group) === 2 && mgr.attach(group) === 0 && mgr.getState().attached === 2);
  check('tone mgr: cache key marker on patched only', String(std.customProgramCacheKey()).indexOf('v49_painterly_tone_color_v1') >= 0
    && String(phys.customProgramCacheKey()).indexOf('v49_painterly_tone_color_v1') >= 0 && String(basic.customProgramCacheKey()).indexOf('v49_') < 0);
  const sh = fakeShader();
  std.onBeforeCompile(sh);
  check('tone onBeforeCompile: 7 shared uniforms · world-pos varying · grade injected', PAINTERLY_UNIFORM_NAMES.every((n) => sh.uniforms[n] === U[n])
    && sh.vertexShader.indexOf('v49ToneWP') >= 0 && sh.fragmentShader.indexOf('uToneParams3.w > 0.5') >= 0 && mgr.getState().compiled === 1);
  const vAfter = sh.vertexShader;
  std.onBeforeCompile(sh);
  check('tone onBeforeCompile: same shader re-compile skipped', sh.vertexShader === vAfter && mgr.getState().compiled === 1);
  phys.onBeforeCompile(fakeShader());
  check('tone onBeforeCompile: second material compile → 2', mgr.getState().compiled === 2);
  // hook chaining + base key
  const prevOB = function (shader) { shader.chainTone = true; };
  const prevKey = function () { return 'toneBase'; };
  const chained = new THREE.MeshStandardMaterial();
  chained.onBeforeCompile = prevOB; chained.customProgramCacheKey = prevKey;
  const mgr2 = createPainterlyToneColor(THREE, { preset: 'dusk' });
  mgr2.attach(chained);
  const sh2 = fakeShader(); chained.onBeforeCompile(sh2);
  check('tone mgr2: hook chaining & cache key compose', sh2.chainTone === true && sh2.fragmentShader.indexOf('uToneVeil') >= 0
    && chained.customProgramCacheKey() === 'toneBase|v49_painterly_tone_color_v1');
  mgr2.dispose();
  check('tone mgr2: dispose restores hooks', chained.onBeforeCompile === prevOB && chained.customProgramCacheKey === prevKey);
  const cm = mgr.createMaterial({ color: 0x334455, roughness: 0.85 });
  check('tone mgr: createMaterial patched · unknown param throws', !!cm && cm.isMeshStandardMaterial && String(cm.customProgramCacheKey()).indexOf('v49_painterly_tone_color_v1') >= 0);
  throwsType(() => mgr.createMaterial({ bogus: 1 }), TypeError, 'tone mgr: createMaterial unknown param throws');
  // presets
  let presetOk = true;
  for (const k of ['dusk', 'amber_hearth', 'misty_arden', 'dawn']) {
    mgr.setPreset(k);
    const p = PAINTERLY_PRESETS[k];
    if (mgr.getState().preset !== k || !near(U.uToneParams.value.x, p.saturation) || !near(U.uToneParams.value.z, p.warmStrength)
      || !near(U.uToneParams2.value.x, p.veilStrength) || mgr.getState().warmColor !== p.warmColor || mgr.getState().coolColor !== p.coolColor || mgr.getState().veilColor !== p.veilColor) presetOk = false;
  }
  check('tone mgr: setPreset cycles all 4 presets & updates uniforms/colors · invalid ignored', presetOk && mgr.setPreset('bogus') === 'dawn');
  // setters
  check('tone mgr: setSaturation/Contrast/WarmStrength/CoolStrength clamp', mgr.setSaturation(9) === 1.5 && mgr.setContrast(-1) === 0 && mgr.setWarmStrength(9) === 2 && mgr.setCoolStrength(9) === 2);
  check('tone mgr: setVeilStrength/ShadowLift/Pivot/HighlightRolloff clamp', mgr.setVeilStrength(9) === 1 && mgr.setShadowLift(9) === 0.5 && mgr.setPivot(0.01) === 0.05 && mgr.setHighlightRolloff(9) === 1);
  check('tone mgr: setDitherStrength/PulseAmount/PulseSpeed clamp & NaN ignored', mgr.setDitherStrength(9) === 0.05 && mgr.setDitherStrength(NaN) === 0.05
    && mgr.setPulseAmount(9) === 0.5 && mgr.setPulseSpeed(9) === 4);
  check('tone mgr: setWarmColor/CoolColor/VeilColor validate hex', mgr.setWarmColor('#ff8800') === true && mgr.setWarmColor('x') === false && mgr.getState().warmColor === '#ff8800'
    && mgr.setCoolColor('#0044ff') === true && mgr.setCoolColor('#123') === false && mgr.getState().coolColor === '#0044ff'
    && mgr.setVeilColor('#ffeecc') === true && mgr.setVeilColor(null) === false && mgr.getState().veilColor === '#ffeecc');
  check('tone mgr: setEnabled gate w', mgr.setEnabled(false) === false && U.uToneParams3.value.w === 0 && mgr.setEnabled(true) === true && U.uToneParams3.value.w === 1);
  check('tone mgr: update dt clamp · seek · NaN ignored', mgr.seek(0) === 0 && mgr.update(0.2) === 0.2 && mgr.update(1) === 0.45 && mgr.update('x') === 0.45
    && mgr.seek(3) === 3 && U.uToneTime.value === 3 && mgr.seek(-1) === 0 && mgr.seek(NaN) === 0);
  const st = mgr.getState(); const sg = mgr.getStats();
  check('tone mgr: getState/getStats contract', st.attached === 3 && st.compiled === 2 && st.disposed === false
    && sg.drawCallsAdded === 0 && sg.textures === 0 && sg.lightsAdded === 0 && sg.mappedUniforms === 7 && sg.halfFloatUsed === false && sg.attachedMaterials === 3);
  const rep = mgr.dispose();
  check('tone mgr: dispose restores 3 materials (std·phys·cm) · idempotent · setters safe after', rep.disposed === true && rep.materials === 3 && rep.errors === 0 && mgr.dispose() === rep
    && String(std.customProgramCacheKey()).indexOf('v49_') < 0 && String(phys.customProgramCacheKey()).indexOf('v49_') < 0 && String(cm.customProgramCacheKey()).indexOf('v49_') < 0
    && mgr.attach(group) === 0 && mgr.createMaterial({}) === null && mgr.setEnabled(true) === false);
  cm.dispose();
}

/* ════════════════════ 4. ③ MobileLiteFXAAV49 — 옵션·순수 함수 ════════════════════ */
throwsType(() => normalizeFXAAOptions('x'), TypeError, 'fxaa opts: non-object throws');
throwsType(() => normalizeFXAAOptions({ bogus: 1 }), TypeError, 'fxaa opts: unknown key throws');
throwsType(() => normalizeFXAAOptions({ preset: 'ultra' }), TypeError, 'fxaa opts: unknown preset throws');
throwsType(() => normalizeFXAAOptions({ edgeThreshold: 0.001 }), RangeError, 'fxaa opts: edgeThreshold range');
throwsType(() => normalizeFXAAOptions({ edgeThresholdMin: 0.4 }), RangeError, 'fxaa opts: edgeThresholdMin range');
throwsType(() => normalizeFXAAOptions({ subpix: 2 }), RangeError, 'fxaa opts: subpix range');
throwsType(() => normalizeFXAAOptions({ spanMax: 1 }), RangeError, 'fxaa opts: spanMax range');
throwsType(() => normalizeFXAAOptions({ sharpness: -0.1 }), RangeError, 'fxaa opts: sharpness range');
throwsType(() => normalizeFXAAOptions({ sharpClamp: 1 }), RangeError, 'fxaa opts: sharpClamp range');
throwsType(() => normalizeFXAAOptions({ sharpThreshold: 0.4 }), RangeError, 'fxaa opts: sharpThreshold range');
throwsType(() => normalizeFXAAOptions({ sharpRadius: 0.1 }), RangeError, 'fxaa opts: sharpRadius range');
throwsType(() => normalizeFXAAOptions({ adaptFloor: 1.5 }), RangeError, 'fxaa opts: adaptFloor range');
throwsType(() => normalizeFXAAOptions({ maxBlend: 1.2 }), RangeError, 'fxaa opts: maxBlend range');
throwsType(() => normalizeFXAAOptions({ halfFloat: 'yes' }), TypeError, 'fxaa opts: halfFloat must be boolean');
throwsType(() => normalizeFXAAOptions({ width: 8 }), RangeError, 'fxaa opts: width range');
throwsType(() => normalizeFXAAOptions({ height: 9000 }), RangeError, 'fxaa opts: height range');
throwsType(() => normalizeFXAAOptions({ width: 100.5 }), TypeError, 'fxaa opts: width must be integer');
throwsType(() => normalizeFXAAOptions({ edgeThreshold: NaN }), TypeError, 'fxaa opts: NaN throws');
throwsType(() => normalizeFXAAOptions({ name: '' }), TypeError, 'fxaa opts: empty name');
{
  const o = normalizeFXAAOptions({ preset: 'crisp', sharpness: 1.2, halfFloat: true, width: 480, height: 270 });
  check('fxaa opts: crisp inherited & override · frozen', Object.isFrozen(o) && o.preset === 'crisp' && o.sharpness === 1.2
    && o.edgeThreshold === FXAA_PRESETS.crisp.edgeThreshold && o.spanMax === FXAA_PRESETS.crisp.spanMax && o.adaptFloor === FXAA_PRESETS.crisp.adaptFloor
    && o.halfFloat === true && o.width === 480 && o.height === 270 && o.name === FXAA_DEFAULTS.name);
  const d = normalizeFXAAOptions();
  check('fxaa opts: defaults = balanced · 960×540 · unsigned byte default', d.preset === 'balanced' && d.edgeThreshold === FXAA_PRESETS.balanced.edgeThreshold
    && d.width === 960 && d.height === 540 && d.halfFloat === false && d.subpix === FXAA_PRESETS.balanced.subpix);
}

/* ── ③ fxaa CPU 미러 ── */
{
  check('fxaa CPU: luma Rec.601 weights', near(fxaaLumaCPU([1, 0, 0]), 0.299, 1e-12) && near(fxaaLumaCPU([0, 1, 0]), 0.587, 1e-12)
    && near(fxaaLumaCPU([0, 0, 1]), 0.114, 1e-12) && near(fxaaLumaCPU([0.5, 0.5, 0.5]), 0.5, 1e-12));
  check('fxaa CPU: shouldBlend threshold max(min, lumaMax·threshold)', fxaaShouldBlendCPU(0.07, 0.2, { preset: 'balanced' }) === true
    && fxaaShouldBlendCPU(0.04, 0.2, { preset: 'balanced' }) === false
    && fxaaShouldBlendCPU(0.13, 1.0, { preset: 'balanced' }) === true
    && fxaaShouldBlendCPU(0.10, 1.0, { preset: 'balanced' }) === false);
  const d = fxaaDetectCPU(0.1, 0.9, 0.1, 0.9);
  check('fxaa CPU: detect vertical edge (horizontal luma step)', near(d.lumaMin, 0.1) && near(d.lumaMax, 0.9) && near(d.range, 0.8)
    && near(d.dirX, 0) && near(d.dirY, -1.6, 1e-9) && near(d.dirReduce, 0.0625) && near(d.rcpDirMin, 16, 1e-9));
  const dd = fxaaDetectCPU(1, 0.5, 0.5, 0);
  check('fxaa CPU: detect diagonal direction (-1,+1)', near(dd.dirX, -1, 1e-9) && near(dd.dirY, 1, 1e-9) && near(dd.lumaMin, 0) && near(dd.lumaMax, 1));
  const sm = fxaaSmoothCPU(1, 0.5, 0.5, 0, 0.5, { preset: 'balanced' });
  check('fxaa CPU: smooth diagonal — dir in UV units · shouldBlend · dirReduce floor', sm.shouldBlend === true && near(sm.dirX, -0.94117647 / 960, 1e-9)
    && near(sm.dirY, 0.94117647 / 540, 1e-9) && near(sm.dirReduce, 0.0625) && sm.subW === 0);
  const smLowContrast = fxaaSmoothCPU(0.45, 0.55, 0.45, 0.55, 0.5, { preset: 'balanced' });
  check('fxaa CPU: low-contrast range → subpix blend weight > 0 (subW) & threshold check', smLowContrast.range > 0.06 && smLowContrast.subW > 0.05 && smLowContrast.subW <= 0.5);
  const smMobile = fxaaSmoothCPU(1, 1, 0, 0, 0.5, { preset: 'mobile' });
  const smCrisp = fxaaSmoothCPU(1, 1, 0, 0, 0.5, { preset: 'crisp' });
  check('fxaa CPU: spanMax clamps dir (mobile 4 < crisp 8)', Math.abs(smMobile.dirX) < Math.abs(smCrisp.dirX) && near(Math.abs(smCrisp.dirX), 8 / 960, 1e-9)
    && near(Math.abs(smMobile.dirX), 4 / 960, 1e-9));
  check('fxaa CPU: flat corners → dir 0 · shouldBlend false', (() => { const f = fxaaSmoothCPU(0.5, 0.5, 0.5, 0.5, 0.5, {}); return f.dirX === 0 && f.dirY === 0 && f.shouldBlend === false && f.range === 0; })());
  check('fxaa CPU: fxaaChooseCPU — lumaB outside [min,max] → rgbA', fxaaChooseCPU(1.2, 0.1, 0.9) === true && fxaaChooseCPU(0.0, 0.1, 0.9) === true
    && fxaaChooseCPU(0.5, 0.1, 0.9) === false);
  const sh0 = fxaaSharpenCPU([0.5, 0.5, 0.5], [0.5, 0.5, 0.5], { preset: 'balanced' });
  check('fxaa CPU: sharpen flat → unchanged', near(sh0[0], 0.5, 1e-12) && near(sh0[1], 0.5, 1e-12));
  const shHi = fxaaSharpenCPU([0.62, 0.62, 0.62], [0.5, 0.5, 0.5], { preset: 'balanced' });
  const shLow = fxaaSharpenCPU([0.505, 0.505, 0.505], [0.5, 0.5, 0.5], { preset: 'balanced' });
  check('fxaa CPU: sharpen boosts contrast on edges · adaptive weaker on tiny contrast', shHi[0] > 0.62 && shHi[0] <= 0.62 + FXAA_PRESETS.balanced.sharpClamp + 1e-12
    && (shHi[0] - 0.62) / 0.12 > (shLow[0] - 0.505) / 0.005 * 2);
  const shClamp = fxaaSharpenCPU([0.8, 0.8, 0.8], [0.0, 0.0, 0.0], { preset: 'crisp' });
  check('fxaa CPU: sharpClamp caps halo (0.8 + 0.18)', near(shClamp[0], 0.8 + FXAA_PRESETS.crisp.sharpClamp, 1e-9));
  const shZero = fxaaSharpenCPU([0.62, 0.62, 0.62], [0.5, 0.5, 0.5], { preset: 'balanced', sharpness: 0 });
  check('fxaa CPU: sharpness 0 → unchanged · output clamped 0..1', near(shZero[0], 0.62, 1e-12)
    && fxaaSharpenCPU([0.0, 0.0, 0.0], [0.5, 0.5, 0.5], { preset: 'crisp' })[0] >= 0
    && fxaaSharpenCPU([1.0, 1.0, 1.0], [0.0, 0.0, 0.0], { preset: 'crisp' })[0] <= 1);
  const shCrisp = fxaaSharpenCPU([0.62, 0.62, 0.62], [0.5, 0.5, 0.5], { preset: 'crisp' });
  const shMobile = fxaaSharpenCPU([0.62, 0.62, 0.62], [0.5, 0.5, 0.5], { preset: 'mobile' });
  check('fxaa CPU: crisp sharpens more than mobile', shCrisp[0] > shMobile[0] && shMobile[0] > 0.62);
}

/* ── ③ createMobileLiteFXAA (real THREE) ── */
throwsType(() => createMobileLiteFXAA(null), TypeError, 'fxaa create: missing THREE throws');
throwsType(() => createMobileLiteFXAA({}, {}), TypeError, 'fxaa create: missing THREE ctors throws');
{
  const noHF = Object.assign({}, THREE, { HalfFloatType: undefined });
  throwsType(() => createMobileLiteFXAA(noHF, { halfFloat: true }), TypeError, 'fxaa create: halfFloat true requires THREE.HalfFloatType');
  check('fxaa create: halfFloat false works without HalfFloatType', (() => { const f = createMobileLiteFXAA(noHF, { width: 64, height: 64 }); const ok = f.rt.texture.type === THREE.UnsignedByteType; f.dispose(); return ok; })());
}
{
  const mgr = createMobileLiteFXAA(THREE, {});
  const U = mgr.uniforms;
  check('fxaa mgr: 1 RenderTarget 960×540 UnsignedByte RGBA LinearFilter · no stencil · depth true',
    mgr.rt.isWebGLRenderTarget === true && mgr.rt.width === 960 && mgr.rt.height === 540
    && mgr.rt.texture.type === THREE.UnsignedByteType && mgr.rt.texture.type === 1009
    && mgr.rt.texture.format === THREE.RGBAFormat && mgr.rt.texture.minFilter === THREE.LinearFilter && mgr.rt.texture.magFilter === THREE.LinearFilter
    && mgr.rt.stencilBuffer === false && mgr.rt.depthBuffer === true);
  check('fxaa mgr: 5 uniforms wired — tDiffuse shares RT texture · texel 1/w,1/h · balanced params',
    FXAA_UNIFORM_NAMES.every((n) => n in U) && U.tDiffuse.value === mgr.rt.texture
    && near(U.uFxaaTexel.value.x, 1 / 960, 1e-12) && near(U.uFxaaTexel.value.y, 1 / 540, 1e-12)
    && U.uFxaaParams.value.toArray().join(',') === [FXAA_PRESETS.balanced.edgeThreshold, FXAA_PRESETS.balanced.edgeThresholdMin, FXAA_PRESETS.balanced.subpix, FXAA_PRESETS.balanced.spanMax].join(',')
    && U.uFxaaParams2.value.toArray().join(',') === [FXAA_PRESETS.balanced.sharpness, FXAA_PRESETS.balanced.sharpClamp, FXAA_PRESETS.balanced.sharpThreshold, FXAA_PRESETS.balanced.sharpRadius].join(',')
    && U.uFxaaParams3.value.toArray().join(',') === [FXAA_PRESETS.balanced.adaptFloor, FXAA_PRESETS.balanced.maxBlend, 0, 1].join(','));
  check('fxaa mgr: ShaderMaterial NoBlending depthTest/Write false toneMapped false · shaders exact',
    mgr.material.isShaderMaterial === true && mgr.material.blending === THREE.NoBlending && mgr.material.depthTest === false && mgr.material.depthWrite === false
    && mgr.material.toneMapped === false && mgr.material.vertexShader === FXAA_VERTEX_SHADER && mgr.material.fragmentShader === FXAA_FRAGMENT_SHADER
    && mgr.material.uniforms === U);
  check('fxaa mgr: fullscreen quad PlaneGeometry 4 verts / 2 tris · frustumCulled false · ortho camera · scene holds 1 quad',
    mgr.geometry.attributes.position.count === 4 && mgr.geometry.index.count === 6 && mgr.quad.frustumCulled === false
    && mgr.quadScene.children.length === 1 && mgr.quadScene.children[0] === mgr.quad && mgr.quadCamera.isOrthographicCamera === true
    && mgr.quad.geometry === mgr.geometry && mgr.quad.material === mgr.material);
  const st = mgr.getState(); const sg = mgr.getStats();
  check('fxaa mgr: initial state & stats', st.preset === 'balanced' && st.enabled === true && st.width === 960 && st.height === 540 && st.halfFloat === false
    && st.renders === 0 && st.disposed === false && sg.renderTargets === 1 && sg.passes === 1 && sg.drawCallsAdded === 1 && sg.textures === 1
    && sg.halfFloatUsed === false && sg.rtWidth === 960 && sg.rtHeight === 540 && sg.quadVerts === 4 && sg.quadTris === 2 && sg.samples === 0 && sg.renders === 0);
  // setSize
  check('fxaa mgr: setSize updates RT & texel & state', mgr.setSize(480, 320) === true && mgr.rt.width === 480 && mgr.rt.height === 320
    && near(U.uFxaaTexel.value.x, 1 / 480, 1e-12) && near(U.uFxaaTexel.value.y, 1 / 320, 1e-12) && mgr.getState().width === 480 && mgr.getState().height === 320);
  check('fxaa mgr: setSize same size ok · invalid rejected · clamps', mgr.setSize(480, 320) === true && mgr.setSize(NaN, 100) === false && mgr.setSize(100.5, 100) === false
    && mgr.setSize(10, 10) === true && mgr.rt.width === 16 && mgr.rt.height === 16
    && mgr.setSize(99999, 99999) === true && mgr.rt.width === 8192 && mgr.rt.height === 8192 && mgr.setSize(480, 320) === true && mgr.rt.width === 480);
  // presets
  check('fxaa mgr: setPreset crisp updates uniforms & state', mgr.setPreset('crisp') === 'crisp' && mgr.getState().preset === 'crisp'
    && near(U.uFxaaParams.value.x, FXAA_PRESETS.crisp.edgeThreshold) && near(U.uFxaaParams2.value.x, FXAA_PRESETS.crisp.sharpness)
    && mgr.setPreset('bogus') === 'crisp');
  mgr.setPreset('mobile');
  check('fxaa mgr: setPreset mobile spanMax 4 · subpix 1', near(U.uFxaaParams.value.w, 4) && near(U.uFxaaParams.value.z, 1));
  mgr.setPreset('balanced');
  // setters
  check('fxaa mgr: edge setters clamp', mgr.setEdgeThreshold(9) === 0.5 && mgr.setEdgeThresholdMin(-1) === 0 && mgr.setSubpix(9) === 1.5 && mgr.setSpanMax(1) === 2);
  check('fxaa mgr: sharp setters clamp', mgr.setSharpness(9) === 2 && mgr.setSharpClamp(9) === 0.5 && mgr.setSharpThreshold(9) === 0.3 && mgr.setSharpRadius(9) === 3);
  check('fxaa mgr: adaptFloor/maxBlend clamp & NaN ignored', mgr.setAdaptFloor(9) === 1 && mgr.setMaxBlend(-1) === 0 && mgr.setSharpness(NaN) === 2);
  check('fxaa mgr: setEnabled toggles gate w & state', mgr.setEnabled(false) === false && U.uFxaaParams3.value.w === 0 && mgr.getState().enabled === false
    && mgr.setEnabled(true) === true && U.uFxaaParams3.value.w === 1);
  // stub renderer contract
  function makeStub() {
    const calls = [];
    return {
      autoClear: false, calls,
      _rt: null, _vp: new THREE.Vector4(10, 20, 300, 200), _sc: new THREE.Vector4(10, 20, 300, 200), _sct: true,
      getRenderTarget() { return this._rt; },
      setRenderTarget(t) { calls.push(['setRT', t === mgr.rt ? 'rt' : (t === null ? 'null' : 'other')]); this._rt = t; },
      getViewport(v) { v.copy(this._vp); return v; },
      setViewport(v) { calls.push(['setVP', v.x, v.y, v.z, v.w]); },
      getScissor(v) { v.copy(this._sc); return v; },
      setScissor(v) { calls.push(['setSC', v.x, v.y, v.z, v.w]); },
      getScissorTest() { return this._sct; },
      setScissorTest(b) { calls.push(['setSCT', b]); this._sct = b; },
      render(sc, cam) { calls.push(['render', sc === mgr.quadScene ? 'quad' : (sc === fakeScene ? 'scene' : 'other'), cam === mgr.quadCamera ? 'quadCam' : 'cam']); },
    };
  }
  const fakeScene = { isScene: true }; const fakeCam = { isCamera: true };
  const stub = makeStub();
  check('fxaa mgr: render() returns true & increments renders', mgr.render(stub, fakeScene, fakeCam) === true && mgr.getState().renders === 1 && mgr.getStats().renders === 1);
  check('fxaa mgr: render() order — RT scene pass → restore viewport/scissor/scissorTest → quad pass → autoClear restored',
    stub.calls.map((c) => c.join(':')).join(' | ')
      === 'setRT:rt | setSCT:false | render:scene:cam | setRT:null | setVP:10:20:300:200 | setSC:10:20:300:200 | setSCT:true | render:quad:quadCam');
  check('fxaa mgr: render() restores renderer autoClear=false & scissorTest', stub.autoClear === false && stub._sct === true && stub._rt === null);
  // 레거시 색관리: RT 패스 동안 scene.background Color 를 선형으로 바꿔 quad sRGB 출력과 배경 톤을 맞춘다(후 복원)
  {
    const prevLegacy = THREE.ColorManagement.legacyMode;
    THREE.ColorManagement.legacyMode = true;
    const bg = new THREE.Color(0x06080d);
    const bgScene = { background: bg };
    let seenBg = null;
    const stubBg = makeStub();
    const origRender = stubBg.render;
    stubBg.render = function (sc, cam) { if (sc === bgScene) seenBg = bgScene.background; origRender.call(this, sc, cam); };
    mgr.render(stubBg, bgScene, fakeCam);
    check('fxaa mgr: legacy mode — RT pass uses linearized background color then restores original',
      seenBg !== null && seenBg !== bg && near(seenBg.r, srgbToLinearT(0x06 / 255), 1e-6) && near(seenBg.g, srgbToLinearT(0x08 / 255), 1e-6)
      && bgScene.background === bg && near(bg.r, 0x06 / 255, 1e-9));
    // 명시적 clearColor 경로 (scene.background 없음)
    const stubBg2 = makeStub();
    stubBg2._clear = new THREE.Color(0x06080d); stubBg2._clearA = 1;
    stubBg2.getClearColor = function (t) { return this._clear; };
    stubBg2.getClearAlpha = function () { return this._clearA; };
    stubBg2.setClearColor = function (c, a) { this._clear = c.isColor ? c.clone() : new THREE.Color(c); this._clearA = a; this.calls.push(['setClear', c.r]); };
    let seenClearR = null;
    const origRender2 = stubBg2.render;
    stubBg2.render = function (sc, cam) { if (sc === fakeScene) seenClearR = this._clear.r; origRender2.call(this, sc, cam); };
    mgr.render(stubBg2, fakeScene, fakeCam);
    check('fxaa mgr: legacy mode — null background linearizes renderer clearColor for RT pass then restores',
      seenClearR !== null && near(seenClearR, srgbToLinearT(0x06 / 255), 1e-6) && near(stubBg2._clear.r, 0x06 / 255, 1e-9));
    // 비레거시(정상 색관리)에서는 배경을 건드리지 않는다
    THREE.ColorManagement.legacyMode = false;
    const bg2 = new THREE.Color(0x06080d);
    const bgScene2 = { background: bg2 };
    let seenBg2 = null;
    const stubBg3 = makeStub();
    const origRender3 = stubBg3.render;
    stubBg3.render = function (sc, cam) { if (sc === bgScene2) seenBg2 = bgScene2.background; origRender3.call(this, sc, cam); };
    mgr.render(stubBg3, bgScene2, fakeCam);
    check('fxaa mgr: non-legacy color management leaves background untouched', seenBg2 === bg2 && bgScene2.background === bg2);
    THREE.ColorManagement.legacyMode = prevLegacy;
  }
  // disabled bypass
  const stub2 = makeStub();
  const rendersBeforeBypass = mgr.getState().renders;
  mgr.setEnabled(false);
  check('fxaa mgr: enabled=false bypasses RT (direct scene render only)', mgr.render(stub2, fakeScene, fakeCam) === true
    && stub2.calls.length === 1 && stub2.calls[0][0] === 'render' && stub2.calls[0][1] === 'scene' && mgr.getState().renders === rendersBeforeBypass && stub2.autoClear === false);
  mgr.setEnabled(true);
  // present
  const stub3 = makeStub();
  check('fxaa mgr: present() draws fullscreen quad only', mgr.present(stub3) === true && stub3.calls.length === 1 && stub3.calls[0][0] === 'render' && stub3.calls[0][1] === 'quad');
  check('fxaa mgr: render/present invalid args → false', mgr.render(null, fakeScene, fakeCam) === false && mgr.render(stub3, null, fakeCam) === false
    && mgr.render(stub3, fakeScene, null) === false && mgr.present(null) === false);
  // dispose
  const rep = mgr.dispose();
  check('fxaa mgr: dispose report · quadScene emptied · idempotent', rep.disposed === true && rep.renderTargets === 1 && rep.geometries === 1 && rep.materials === 1
    && rep.textures === 1 && rep.halfFloatUsed === false && rep.errors === 0 && mgr.dispose() === rep && mgr.quadScene.children.length === 0);
  check('fxaa mgr: after dispose — render/present/setSize false · getState disposed', mgr.render(stub3, fakeScene, fakeCam) === false && mgr.present(stub3) === false
    && mgr.setSize(100, 100) === false && mgr.getState().disposed === true && mgr.getState().enabled === false && mgr.setEnabled(true) === false);
}
{
  const hf = createMobileLiteFXAA(THREE, { halfFloat: true, width: 320, height: 180, preset: 'mobile' });
  check('fxaa mgr: halfFloat:true → HalfFloatType RT (1016) · stats halfFloatUsed true · state', hf.rt.texture.type === THREE.HalfFloatType
    && hf.rt.texture.type === 1016 && hf.rt.width === 320 && hf.rt.height === 180 && hf.getStats().halfFloatUsed === true && hf.getState().halfFloat === true
    && hf.getState().preset === 'mobile' && near(hf.uniforms.uFxaaTexel.value.x, 1 / 320, 1e-12));
  const rep = hf.dispose();
  check('fxaa mgr: halfFloat dispose report', rep.disposed === true && rep.renderTargets === 1 && rep.halfFloatUsed === true && rep.errors === 0);
}

/* ════════════════════ 5. 통합 — 대조군 미패치 · dispose 후 캐시 키 원복 ════════════════════ */
{
  const plain = new THREE.MeshStandardMaterial({ color: 0x808080 });
  const m1 = createEdgeBevelSoftener(THREE, { preset: 'stone' });
  const m2 = createPainterlyToneColor(THREE, { preset: 'amber_hearth' });
  const target = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xa0a0a0 });
  target.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wallMat));
  m1.attach(target);
  m2.attach(target);
  const sh = fakeShader();
  wallMat.onBeforeCompile(sh);
  check('통합: bevel+tone stacked on same material — both shaders injected, 7+7 uniforms', sh.fragmentShader.indexOf('dFdx( v49BN )') >= 0
    && sh.fragmentShader.indexOf('uToneParams3.w > 0.5') >= 0 && BEVEL_UNIFORM_NAMES.every((n) => n in sh.uniforms) && PAINTERLY_UNIFORM_NAMES.every((n) => n in sh.uniforms));
  m2.dispose(); m1.dispose();
  check('통합: dispose both (LIFO) restores original material & control never patched', String(wallMat.customProgramCacheKey()).indexOf('v49_') < 0
    && String(plain.customProgramCacheKey()).indexOf('v49_') < 0 && wallMat.onBeforeCompile.name !== 'v49KitOnBeforeCompile');
}

console.log('PASS ' + pass + ' · FAIL ' + fail);
if (fail > 0) process.exit(1);
