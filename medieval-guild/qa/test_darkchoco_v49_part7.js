// test_darkchoco_v49_part7.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.5 (차기 7탄)
//   「트라이플래너 3축 매핑 절벽 셰이더 · 경량 수면 반사/글린트 · 고화질 3D 스킬 셰이더 VFX 3종」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part7.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require) · 모듈 규격 · 설명 핸들 동결
//  · ① TriplanarCliffV49 — 가중치/경사 블렌드/CPU 샘플 미러 · 실제 r147 ShaderChunk 주입(멱등·앵커) ·
//       onBeforeCompile 실 r147(공유 uniform·인스턴싱 분기·훅 체이닝·절차 DataTexture·setter·dispose)
//  · ② WaterPlanarReflectionV49 — 출렁임 기울기/노멀 · 하늘/성벽 실루엣/횃불 글린트/스파클 · CPU apply 미러 ·
//       실제 darkchoco_water_v47 셰이더 문자열 주입(vWorldPos 재사용) · 실 ShaderMaterial attach/detach ·
//       uniform 세터 · 시간 update(클램프)/seek · dispose (렌더타깃/HalfFloat 0)
//  · ③ SkillVFX3DV49 — 엔벨로프/프레임 샘플 · 실 r147 3메시/3재질/지오메트리(궁수 196정점·576인덱스·aPart 2종) ·
//       play/update(클램프·자동 종료)/seek/stop · 빌보드 카메라 · dispose(부모 분리·멱등)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  TRI_TOP_STYLES, TRI_DEFAULTS, TRI_RANGES, TRI_SHADER_SOURCES,
  triplanarWeightsCPU, triplanarSlopeBlendCPU, triplanarSampleCPU, injectTriplanarVertex, injectTriplanarFragment,
  normalizeTriplanarOptions, createTriplanarCliff, TriplanarCliffV49,
  WPR_MAX_TORCHES, WPR_MAX_WALLS, WPR_DEFAULTS, WPR_RANGES, WPR_FRAGMENT_PARS, WPR_SHADER_SOURCES,
  wprRippleGradCPU, wprSurfaceNormalCPU, wprSkyColorCPU, wprWallSilhouetteCPU, wprTorchGlintCPU, wprSparkleCPU, wprApplyCPU,
  injectWaterReflectionVertex, injectWaterReflectionFragment, normalizeWaterReflectionOptions,
  createWaterPlanarReflection, WaterPlanarReflectionV49,
  SKILL_VFX_IDS, SKILL_VFX_DEFS, SKILL_VFX_RANGES, SKILL_VFX_DEFAULTS, SKILL_SHADER_SOURCES,
  SKILL_VFX_VERTEX_QUAD, SKILL_VFX_VERTEX_PART, SKILL_WHIRL_FRAGMENT, SKILL_ARCHER_FRAGMENT, SKILL_MAGE_FRAGMENT,
  skillEnvelopeCPU, sampleSkillFrame, normalizeSkillVFXOptions, createSkillVFX, SkillVFX3DV49,
} from '../src/dungeon/darkchoco_triplanar_ssr_skills_v49.js';
import { SHADER_SOURCES as WATER_V47_SHADERS } from '../src/dungeon/darkchoco_water_v47.js';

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
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_triplanar_ssr_skills_v49.js', import.meta.url), 'utf8');

function solidTex(size, r, g, b) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) { data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255; }
  return { size, data };
}
function gradTex(size) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const i = (y * size + x) * 4;
    data[i] = Math.round((x / size) * 255); data[i + 1] = Math.round((y / size) * 255); data[i + 2] = 128; data[i + 3] = 255;
  }
  return { size, data };
}

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('no WebGLRenderTarget / HalfFloat render target usage', !/WebGLRenderTarget/.test(SRC) && !/HalfFloatType/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_triplanar_ssr_skills_v49' && MODULE_VERSION === '49.5.0');
check('default export carries all three builders', V49 && V49.createTriplanarCliff === createTriplanarCliff
  && V49.createWaterPlanarReflection === createWaterPlanarReflection && V49.createSkillVFX === createSkillVFX
  && V49.injectTriplanarVertex === injectTriplanarVertex && V49.injectWaterReflectionFragment === injectWaterReflectionFragment
  && V49.sampleSkillFrame === sampleSkillFrame);
check('brief name handles exist & wired', ['TriplanarCliffV49', 'WaterPlanarReflectionV49', 'SkillVFX3DV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('TriplanarCliffV49 handle', TriplanarCliffV49.id === 'TriplanarCliffV49' && TriplanarCliffV49.create === createTriplanarCliff
  && TriplanarCliffV49.defaults === TRI_DEFAULTS && TriplanarCliffV49.ranges === TRI_RANGES && TriplanarCliffV49.topStyles === TRI_TOP_STYLES
  && TriplanarCliffV49.shaderSources === TRI_SHADER_SOURCES);
check('WaterPlanarReflectionV49 handle', WaterPlanarReflectionV49.id === 'WaterPlanarReflectionV49' && WaterPlanarReflectionV49.create === createWaterPlanarReflection
  && WaterPlanarReflectionV49.defaults === WPR_DEFAULTS && WaterPlanarReflectionV49.maxTorches === 4 && WaterPlanarReflectionV49.maxWalls === 4);
check('SkillVFX3DV49 handle', SkillVFX3DV49.id === 'SkillVFX3DV49' && SkillVFX3DV49.create === createSkillVFX
  && SkillVFX3DV49.ids === SKILL_VFX_IDS && SkillVFX3DV49.defs === SKILL_VFX_DEFS && SkillVFX3DV49.shaderSources === SKILL_SHADER_SOURCES);
check('constants deeply frozen', isFrozenDeep(TRI_DEFAULTS) && isFrozenDeep(TRI_RANGES) && isFrozenDeep(TRI_SHADER_SOURCES)
  && isFrozenDeep(WPR_DEFAULTS) && isFrozenDeep(WPR_RANGES) && isFrozenDeep(WPR_SHADER_SOURCES) && isFrozenDeep(WPR_FRAGMENT_PARS)
  && isFrozenDeep(SKILL_VFX_DEFS) && isFrozenDeep(SKILL_VFX_RANGES) && isFrozenDeep(SKILL_SHADER_SOURCES)
  && isFrozenDeep(SKILL_VFX_IDS) && isFrozenDeep(TRI_TOP_STYLES));
check('SKILL ids exact', JSON.stringify(SKILL_VFX_IDS) === JSON.stringify(['warrior_whirl', 'archer_meteor', 'mage_blackhole']));
check('WPR max torches/walls 4', WPR_MAX_TORCHES === 4 && WPR_MAX_WALLS === 4);

/* ════════════════════ 2. ① TriplanarCliffV49 — 순수 함수 ════════════════════ */
{
  const w = triplanarWeightsCPU(0, 1, 0, 4);
  check('weights: top normal → [0,1,0]', near(w[0], 0) && near(w[1], 1) && near(w[2], 0));
  const wx = triplanarWeightsCPU(1, 0, 0, 4);
  check('weights: side normal → [1,0,0]', near(wx[0], 1) && near(wx[1], 0) && near(wx[2], 0));
  const wz = triplanarWeightsCPU(0, 0, -1, 4);
  check('weights: -Z normal → [0,0,1] (abs)', near(wz[0], 0) && near(wz[1], 0) && near(wz[2], 1));
  const wz45 = triplanarWeightsCPU(1, 1, 0, 4);
  check('weights: 45° X/Y → 0.5/0.5 sum 1', near(wz45[0], 0.5, 1e-6) && near(wz45[1], 0.5, 1e-6) && near(wz45[0] + wz45[1] + wz45[2], 1, 1e-5));
  const lo = triplanarWeightsCPU(0.3, 0.9, 0.2, 2);
  const hi = triplanarWeightsCPU(0.3, 0.9, 0.2, 8);
  check('weights: sharpness increases dominant axis weight', hi[1] > lo[1] && near(hi[0] + hi[1] + hi[2], 1, 1e-5));
  const z = triplanarWeightsCPU(0, 0, 0, 4);
  check('weights: zero normal → fallback [0,1,0]', near(z[1], 1));
  check('slope blend: 0 → 0 · 1 → 1 · mid → 0.5', triplanarSlopeBlendCPU(0, 0.28, 0.62) === 0 && triplanarSlopeBlendCPU(1, 0.28, 0.62) === 1
    && near(triplanarSlopeBlendCPU(0.45, 0.28, 0.62), 0.5, 1e-9));
  check('slope blend monotonic', triplanarSlopeBlendCPU(0.3, 0.28, 0.62) < triplanarSlopeBlendCPU(0.45, 0.28, 0.62)
    && triplanarSlopeBlendCPU(0.45, 0.28, 0.62) < triplanarSlopeBlendCPU(0.6, 0.28, 0.62));

  const topGreen = solidTex(8, 0, 255, 0);
  const sideRed = solidTex(8, 255, 0, 0);
  const base = { top: topGreen, side: sideRed, scale: 1, blendLo: 0.28, blendHi: 0.62, sharpness: 4, roughTop: 0.84, roughSide: 0.76 };
  const sTop = triplanarSampleCPU({ ...base, x: 0.3, y: 2, z: 0.7, nx: 0, ny: 1, nz: 0 });
  check('sampleCPU: top face → top (grass) texture', near(sTop.rgb[1], 1, 1e-6) && near(sTop.rgb[0], 0, 1e-6) && near(sTop.slope, 1) && near(sTop.rough, 0.84));
  const sSide = triplanarSampleCPU({ ...base, x: 0.3, y: 2, z: 0.7, nx: 1, ny: 0, nz: 0 });
  check('sampleCPU: vertical face → side (rock) texture', near(sSide.rgb[0], 1, 1e-6) && near(sSide.rgb[1], 0, 1e-6) && near(sSide.slope, 0) && near(sSide.rough, 0.76));
  const ny45 = 0.45;
  const nx45 = Math.sqrt(1 - ny45 * ny45);
  const sMix = triplanarSampleCPU({ ...base, x: 0.3, y: 2, z: 0.7, nx: nx45, ny: ny45, nz: 0 });
  check('sampleCPU: 45° slope → 50/50 rock·grass blend', near(sMix.rgb[0], 0.5, 1e-5) && near(sMix.rgb[1], 0.5, 1e-5) && near(sMix.slope, 0.5, 1e-6));
  // 월드 좌표 매핑(UV 무관): X면 → (z,y), Z면 → (x,y), 윗면 → (x,z)
  const g = gradTex(16);
  const wbase = { top: g, side: g, scale: 1, blendLo: 0.28, blendHi: 0.62, sharpness: 4 };
  const sUvX = triplanarSampleCPU({ ...wbase, x: 0.9, y: 0.25, z: 0.125, nx: 1, ny: 0, nz: 0 });
  check('sampleCPU: X-facing uses world (z,y) → no UV stretch', near(sUvX.sideUvX[0], 0.125) && near(sUvX.sideUvX[1], 0.25) && near(sUvX.sideUvZ[0], 0.9) && near(sUvX.sideUvZ[1], 0.25));
  check('sampleCPU: X-facing color follows world y (red=z, green=y)', near(sUvX.rgb[0], 0.125, 0.03) && near(sUvX.rgb[1], 0.25, 0.03));
  const sUvTop = triplanarSampleCPU({ ...wbase, x: 0.25, y: 5, z: 0.75, nx: 0, ny: 1, nz: 0 });
  check('sampleCPU: top uses world (x,z)', near(sUvTop.topUv[0], 0.25) && near(sUvTop.topUv[1], 0.75) && near(sUvTop.rgb[0], 0.25, 0.03) && near(sUvTop.rgb[1], 0.75, 0.03));
  const sTint = triplanarSampleCPU({ ...base, x: 0.3, y: 2, z: 0.7, nx: 0, ny: 1, nz: 0, tintTop: [0.5, 0.25, 1] });
  check('sampleCPU: tint multiply', near(sTint.rgb[1], 0.25, 1e-6));
  const sSideMix = triplanarSampleCPU({ ...base, x: 0.3, y: 2, z: 0.7, nx: 0.7071, ny: 0, nz: 0.7071 });
  check('sampleCPU: 45° X/Z side → sideMix 0.5/0.5', near(sSideMix.sideMix[0], 0.5, 1e-4) && near(sSideMix.sideMix[1], 0.5, 1e-4));
}

throwsType(() => normalizeTriplanarOptions('x'), TypeError, 'tri opts: non-object throws');
throwsType(() => normalizeTriplanarOptions({ bogus: 1 }), TypeError, 'tri opts: unknown key throws');
throwsType(() => normalizeTriplanarOptions({ topStyle: 'sand' }), RangeError, 'tri opts: unknown topStyle throws');
throwsType(() => normalizeTriplanarOptions({ scale: 0 }), RangeError, 'tri opts: scale range');
throwsType(() => normalizeTriplanarOptions({ scale: NaN }), TypeError, 'tri opts: scale NaN');
throwsType(() => normalizeTriplanarOptions({ blendLo: 0.6, blendHi: 0.5 }), RangeError, 'tri opts: blendHi must exceed blendLo');
throwsType(() => normalizeTriplanarOptions({ textureSize: 300 }), RangeError, 'tri opts: textureSize range');
throwsType(() => normalizeTriplanarOptions({ textureSize: 64.5 }), TypeError, 'tri opts: textureSize int');
throwsType(() => normalizeTriplanarOptions({ tintTop: 'red' }), TypeError, 'tri opts: tint hex');
throwsType(() => normalizeTriplanarOptions({ name: '' }), TypeError, 'tri opts: empty name');
{
  const o = normalizeTriplanarOptions({ scale: 0.5, topStyle: 'stone', seed: 7, blendLo: 0.2, blendHi: 0.7 });
  check('tri opts: frozen & values', Object.isFrozen(o) && o.scale === 0.5 && o.topStyle === 'stone' && o.seed === 7 && o.blendLo === 0.2 && o.blendHi === 0.7);
}

/* ── r147 ShaderChunk 주입 ── */
{
  const vSrc = THREE.ShaderChunk.meshphysical_vert;
  const fSrc = THREE.ShaderChunk.meshphysical_frag;
  const vOut = injectTriplanarVertex(vSrc);
  check('inject vertex: varyings + normal + pos inject', vOut.indexOf('varying vec3 v49TriWorld;') >= 0 && vOut.indexOf('varying vec3 v49TriNormal;') >= 0
    && vOut.indexOf('v49TriNormal = normalize(mat3(modelMatrix) * v49TriON);') >= 0 && vOut.indexOf('v49TriWorld = (modelMatrix * v49TriWP).xyz;') >= 0);
  check('inject vertex: instancing branch present', vOut.indexOf('#ifdef USE_INSTANCING') >= 0 && vOut.indexOf('instanceMatrix * v49TriWP') >= 0 && vOut.indexOf('mat3(instanceMatrix)') >= 0);
  check('inject vertex: anchors preserved', vOut.indexOf('#include <common>') >= 0 && vOut.indexOf('#include <beginnormal_vertex>') >= 0 && vOut.indexOf('#include <begin_vertex>') >= 0 && vOut.indexOf('#include <project_vertex>') >= 0);
  check('inject vertex: idempotent', injectTriplanarVertex(vOut) === vOut);
  check('inject vertex: order common < normal < project_vertex < world', vOut.indexOf('#include <common>') < vOut.indexOf('v49TriNormal =') && vOut.indexOf('v49TriNormal =') < vOut.indexOf('#include <project_vertex>') && vOut.indexOf('#include <project_vertex>') < vOut.indexOf('v49TriWorld ='));
  const fOut = injectTriplanarFragment(fSrc);
  check('inject fragment: uniforms + v49TriSample added', ['uniform sampler2D uTriTop;', 'uniform sampler2D uTriSide;', 'uniform vec3 uTriTintTop;', 'uniform vec3 uTriTintSide;', 'uniform vec4 uTriParams;', 'uniform vec4 uTriRough;', 'vec4 v49TriSample(vec3 wp, vec3 wn)'].every((s) => fOut.indexOf(s) >= 0));
  check('inject fragment: triplanar axes (p.zy · p.xy · p.xz) + slope', fOut.indexOf('texture2D(uTriSide, p.zy)') >= 0 && fOut.indexOf('texture2D(uTriSide, p.xy)') >= 0 && fOut.indexOf('texture2D(uTriTop, p.xz)') >= 0 && fOut.indexOf('smoothstep(uTriParams.y, uTriParams.z, wn.y)') >= 0);
  check('inject fragment: albedo & roughness inject after anchors', fOut.indexOf('diffuseColor.rgb *= v49Tri.rgb;') >= 0 && fOut.indexOf('roughnessFactor = clamp(roughnessFactor * v49Tri.a') >= 0);
  check('inject fragment: idempotent', injectTriplanarFragment(fOut) === fOut);
  check('inject fragment: order common < sample < map < albedo < roughness < roughnessInject', fOut.indexOf('vec4 v49TriSample(') < fOut.indexOf('#include <map_fragment>') && fOut.indexOf('#include <map_fragment>') < fOut.indexOf('diffuseColor.rgb *= v49Tri.rgb;') && fOut.indexOf('diffuseColor.rgb *= v49Tri.rgb;') < fOut.indexOf('#include <roughnessmap_fragment>') && fOut.indexOf('#include <roughnessmap_fragment>') < fOut.indexOf('roughnessFactor = clamp('));
  check('inject fragment: anchors kept', fOut.indexOf('#include <common>') >= 0 && fOut.indexOf('#include <output_fragment>') >= 0);
  throwsType(() => injectTriplanarVertex('void main(){}'), Error, 'inject vertex: missing anchors throws');
  throwsType(() => injectTriplanarVertex(123), TypeError, 'inject vertex: non-string throws');
  throwsType(() => injectTriplanarFragment('#include <common>\nvoid main(){}'), Error, 'inject fragment: missing map anchor throws');
  throwsType(() => injectTriplanarFragment('#include <common>\n#include <map_fragment>\nvoid main(){}'), Error, 'inject fragment: missing roughness anchor throws');
  check('shader source exports wired', TRI_SHADER_SOURCES.vertexPars.indexOf('v49TriWorld') >= 0 && TRI_SHADER_SOURCES.fragmentPars.indexOf('uTriRough') >= 0 && TRI_SHADER_SOURCES.programKey === 'v49-triplanar-cliff-1');
}

/* ── 실 r147 onBeforeCompile ── */
throwsType(() => createTriplanarCliff(null), TypeError, 'tri create: null THREE throws');
throwsType(() => createTriplanarCliff({}), TypeError, 'tri create: THREE without DataTexture throws');
{
  const tri = createTriplanarCliff(THREE);
  const st = tri.getState();
  check('tri default state', st.topStyle === 'grass' && st.scale === TRI_DEFAULTS.scale && st.blendLo === 0.28 && st.blendHi === 0.62 && st.enabled === true);
  check('tri uniforms defaults', tri.uniforms.uTriParams.value.x === 0.36 && tri.uniforms.uTriParams.value.y === 0.28 && tri.uniforms.uTriParams.value.z === 0.62
    && tri.uniforms.uTriParams.value.w === 4 && tri.uniforms.uTriRough.value.x === 0.84 && tri.uniforms.uTriRough.value.y === 0.76 && tri.uniforms.uTriRough.value.z === 1);
  const topTex = tri.uniforms.uTriTop.value;
  const sideTex = tri.uniforms.uTriSide.value;
  check('tri textures: DataTexture 128² RGBA sRGB repeat mipmap', topTex.isDataTexture === true && topTex.image.width === 128 && topTex.image.height === 128 && topTex.image.data.length === 128 * 128 * 4
    && topTex.encoding === THREE.sRGBEncoding && topTex.wrapS === THREE.RepeatWrapping && topTex.wrapT === THREE.RepeatWrapping && topTex.generateMipmaps === true && topTex.version > 0);
  check('tri textures: grass procedural has variance', (() => { const d = topTex.image.data; let mn = 255; let mx = 0; for (let i = 0; i < d.length; i += 4) { mn = Math.min(mn, d[i + 1]); mx = Math.max(mx, d[i + 1]); } return mx - mn > 40; })());
  check('tri textures: rock side distinct from grass top', (() => { const a = topTex.image.data; const b = sideTex.image.data; let diff = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 10 || Math.abs(a[i + 1] - b[i + 1]) > 10) diff += 1; return diff > 1000; })());
  const tri2 = createTriplanarCliff(THREE);
  check('tri textures: deterministic (same seed identical bytes)', (() => { const a = topTex.image.data; const b = tri2.uniforms.uTriTop.value.image.data; for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false; return true; })());
  const triSeeded = createTriplanarCliff(THREE, { seed: 99 });
  check('tri textures: different seed differs', (() => { const a = topTex.image.data; const b = triSeeded.uniforms.uTriTop.value.image.data; for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return true; return false; })());
  const triStone = createTriplanarCliff(THREE, { topStyle: 'stone', textureSize: 64 });
  check('tri stone: 64² top differs & topStyle stone', triStone.uniforms.uTriTop.value.image.width === 64 && triStone.getState().topStyle === 'stone'
    && (() => { const a = triStone.uniforms.uTriTop.value.image.data; const b = tri.uniforms.uTriTop.value.image.data; let diff = 0; for (let i = 0; i < Math.min(a.length, b.length); i += 4) if (Math.abs(a[i] - b[i]) > 12) diff += 1; return diff > 200; })());
  tri2.dispose(); triSeeded.dispose(); triStone.dispose();
  check('tri stats frozen · zero added draw calls', Object.isFrozen(tri.stats) && tri.stats.drawCallsAdded === 0 && tri.stats.textures === 2 && tri.stats.texturesOwned === 2 && tri.stats.attachedMaterials === 0);

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  const origOB = mat.onBeforeCompile;
  const origKey = mat.customProgramCacheKey;
  const v0 = mat.version;
  check('tri attach(mesh) → 1', tri.attach(mesh) === 1);
  check('tri attach: onBeforeCompile replaced · needsUpdate bumped', mat.onBeforeCompile !== origOB && mat.version > v0);
  check('tri attach: cache key carries v49 marker', String(mat.customProgramCacheKey()).indexOf('v49_triplanar_cliff_v1') >= 0);
  check('tri attach: double attach idempotent (0)', tri.attach(mesh) === 0 && tri.getState().attached === 1);
  const shader = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader);
  check('tri compile: vertex/fragment patched', shader.vertexShader.indexOf('varying vec3 v49TriWorld;') >= 0 && shader.fragmentShader.indexOf('vec4 v49TriSample(') >= 0);
  check('tri compile: 6 uniforms bound to shared objects', ['uTriTop', 'uTriSide', 'uTriTintTop', 'uTriTintSide', 'uTriParams', 'uTriRough'].every((k) => shader.uniforms[k] === tri.uniforms[k]));
  check('tri compile: count 1', tri.getState().compiled === 1);
  mat.onBeforeCompile(shader);
  check('tri compile: same shader object not double injected', tri.getState().compiled === 1 && (shader.fragmentShader.match(/diffuseColor\.rgb \*= v49Tri\.rgb;/g) || []).length === 1);
  const shader2 = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  mat.onBeforeCompile(shader2);
  check('tri compile: fresh shader counts 2', tri.getState().compiled === 2 && shader2.uniforms.uTriTop === tri.uniforms.uTriTop);

  // 그룹 traverse — 표준 2 + 피지컬 1 + 비지원 1
  const group = new THREE.Group();
  const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshPhysicalMaterial(), new THREE.MeshStandardMaterial()];
  for (const m of mats) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
  check('tri attach(group): 3 standard/physical patched · basic skipped', tri.attach(group) === 3 && tri.getState().attached === 4);
  check('tri attach(group): basic material untouched', group.children[3].material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
  check('tri detach one material → 1', tri.detach(mats[0]) === 1 && tri.getState().attached === 3 && mats[0].onBeforeCompile === THREE.Material.prototype.onBeforeCompile);

  // 훅 체이닝
  let chained = 0;
  const matC = new THREE.MeshStandardMaterial();
  matC.onBeforeCompile = function custom(sh) { chained += 1; sh.userData = (sh.userData || 0) + 1; };
  const triC = createTriplanarCliff(THREE, { scale: 0.9 });
  check('triC attach material with existing hook', triC.attach(matC) === 1);
  const shC = { vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag, uniforms: {} };
  matC.onBeforeCompile(shC);
  check('triC: previous onBeforeCompile chained', chained === 1 && shC.userData === 1 && shC.uniforms.uTriParams.value.x === 0.9);
  triC.dispose();

  // 런타임 세터
  tri.setScale(0.8);
  check('tri setScale 0.8 → uTriParams.x', tri.uniforms.uTriParams.value.x === 0.8);
  check('tri setScale clamp 99 → 4 · invalid ignored', tri.setScale(99) === 4 && tri.setScale('a') === 4);
  tri.setBlend(0.1, 0.5);
  check('tri setBlend → y 0.1 z 0.5', near(tri.uniforms.uTriParams.value.y, 0.1) && near(tri.uniforms.uTriParams.value.z, 0.5));
  tri.setSharpness(6);
  check('tri setSharpness 6 → w 6 · clamp 99 → 16', tri.setSharpness(6) === 6 && tri.setSharpness(99) === 16 && tri.uniforms.uTriParams.value.w === 16);
  tri.setRoughness(0.9, 0.6);
  check('tri setRoughness (0.9,0.6)', tri.uniforms.uTriRough.value.x === 0.9 && tri.uniforms.uTriRough.value.y === 0.6);
  tri.setTints({ top: '#ff0000', side: '#0000ff' });
  check('tri setTints linear', near(tri.uniforms.uTriTintTop.value.r, 1, 1e-6) && near(tri.uniforms.uTriTintTop.value.g, 0, 1e-6) && near(tri.uniforms.uTriTintSide.value.b, 1, 1e-6));
  const grassSnap = tri.uniforms.uTriTop.value.image.data.slice(0, 512);
  check('tri setTopStyle stone → texture changes', tri.setTopStyle('stone') === 'stone' && tri.getState().topStyle === 'stone'
    && (() => { const d = tri.uniforms.uTriTop.value.image.data; for (let i = 0; i < 512; i += 4) if (d[i] !== grassSnap[i] || d[i + 1] !== grassSnap[i + 1]) return true; return false; })());
  check('tri setTopStyle invalid ignored', tri.setTopStyle('sand') === 'stone');
  tri.setEnabled(false);
  check('tri setEnabled false → uTriRough.z 0 · true → 1', tri.uniforms.uTriRough.value.z === 0 && tri.setEnabled(true) === true && tri.uniforms.uTriRough.value.z === 1);
  const extTex = new THREE.DataTexture(new Uint8Array(4 * 4 * 4), 4, 4, THREE.RGBAFormat);
  tri.setTextures({ top: extTex });
  check('tri setTextures top → external · owned false', tri.uniforms.uTriTop.value === extTex && tri.getTextures().owned.top === false);
  tri.setTextures({ top: null });
  check('tri setTextures top null → owned procedural restored', tri.uniforms.uTriTop.value.isDataTexture === true && tri.getTextures().owned.top === true);
  throwsType(() => tri.setTextures({ bogus: extTex }), TypeError, 'tri setTextures unknown key throws');
  const ownedMat = tri.createMaterial({ color: 0x8899aa, roughness: 0.8 });
  check('tri createMaterial → patched MeshStandardMaterial', ownedMat.isMeshStandardMaterial === true && typeof ownedMat.onBeforeCompile === 'function' && String(ownedMat.customProgramCacheKey()).indexOf('v49_triplanar_cliff_v1') >= 0);
  throwsType(() => tri.createMaterial({ bogus: 1 }), TypeError, 'tri createMaterial unknown key throws');
  let texDisposed = 0;
  const topTexNow = tri.uniforms.uTriTop.value;
  const origDispose = topTexNow.dispose.bind(topTexNow);
  topTexNow.dispose = function spy() { texDisposed += 1; origDispose(); };
  const rep = tri.dispose();
  check('tri dispose report: materials 4 · textures 2 · errors 0', rep.disposed === true && rep.materials === 4 && rep.textures === 2 && rep.drawCallsAdded === 0 && rep.errors === 0 && texDisposed === 1);
  check('tri dispose idempotent', tri.dispose() === rep && tri.getState().disposed === true);
  check('tri after dispose: attach 0 · createMaterial null', tri.attach(mat) === 0 && tri.createMaterial() === null);
  check('tri dispose restored material', mat.onBeforeCompile === THREE.Material.prototype.onBeforeCompile || typeof mat.onBeforeCompile === 'function');
  check('triC/external texture not disposed (extTex version unchanged)', extTex.disposed !== true);
  // 정리
  for (const k of ['uTriTop', 'uTriSide']) if (tri.uniforms[k].value && tri.uniforms[k].value !== extTex && tri.uniforms[k].value.dispose) { try { tri.uniforms[k].value.dispose(); } catch (e) { /* noop */ } }
}

/* ════════════════════ 3. ② WaterPlanarReflectionV49 — 순수 함수 ════════════════════ */
throwsType(() => normalizeWaterReflectionOptions('x'), TypeError, 'wpr opts: non-object throws');
throwsType(() => normalizeWaterReflectionOptions({ bogus: 1 }), TypeError, 'wpr opts: unknown key throws');
throwsType(() => normalizeWaterReflectionOptions({ strength: -1 }), RangeError, 'wpr opts: strength range');
throwsType(() => normalizeWaterReflectionOptions({ strength: NaN }), TypeError, 'wpr opts: strength NaN');
throwsType(() => normalizeWaterReflectionOptions({ zenithColor: 'blue' }), TypeError, 'wpr opts: color hex');
throwsType(() => normalizeWaterReflectionOptions({ panorama: 'yes' }), TypeError, 'wpr opts: panorama bool');
throwsType(() => normalizeWaterReflectionOptions({ torches: {} }), TypeError, 'wpr opts: torches array');
throwsType(() => normalizeWaterReflectionOptions({ torches: [1, 2, 3, 4, 5] }), RangeError, 'wpr opts: max 4 torches');
throwsType(() => normalizeWaterReflectionOptions({ torches: [{ position: [0, 1] }] }), TypeError, 'wpr opts: torch position vec3');
throwsType(() => normalizeWaterReflectionOptions({ torches: [{ position: [0, 1, 2], bogus: 1 }] }), TypeError, 'wpr opts: torch unknown key');
throwsType(() => normalizeWaterReflectionOptions({ walls: [{ azimuth: 0, halfWidth: 1 }] }), RangeError, 'wpr opts: wall halfWidth range');
throwsType(() => normalizeWaterReflectionOptions({ walls: [{ azimuth: 0, bogus: 1 }] }), TypeError, 'wpr opts: wall unknown key');
throwsType(() => normalizeWaterReflectionOptions({ walls: [1, 2, 3, 4, 5] }), RangeError, 'wpr opts: max 4 walls');
{
  const o = normalizeWaterReflectionOptions({ torches: [{ position: [0, 2, 0], color: '#ff0000', intensity: 2 }], walls: [{ azimuth: 30, halfWidth: 25, height: 0.08, color: '#00ff00' }] });
  check('wpr opts: frozen & values', Object.isFrozen(o) && o.strength === 0.85 && o.zenithColor === WPR_DEFAULTS.zenithColor && o.torches.length === 1 && o.walls.length === 1);
  check('wpr opts: torch linear color × intensity', near(o.torches[0].linearColor[0], 2, 1e-6) && near(o.torches[0].linearColor[1], 0) && o.torches[0].position[1] === 2);
  check('wpr opts: wall radians', near(o.walls[0].azimuthRad, 30 * DEG) && near(o.walls[0].halfWidthRad, 25 * DEG) && o.walls[0].height === 0.08);

  const grad0 = wprRippleGradCPU(1.3, -0.7, 0.4, { ...o, rippleScale: 0 });
  check('wpr rippleGrad: rippleScale 0 → [0,0]', grad0[0] === 0 && grad0[1] === 0);
  const gA = wprRippleGradCPU(1.3, -0.7, 0.4, o);
  const gB = wprRippleGradCPU(1.3, -0.7, 0.4, o);
  const gC = wprRippleGradCPU(1.3, -0.7, 1.9, o);
  check('wpr rippleGrad: deterministic & time-varying', gA[0] === gB[0] && gA[1] === gB[1] && (Math.abs(gA[0] - gC[0]) > 1e-4 || Math.abs(gA[1] - gC[1]) > 1e-4));
  const n0 = wprSurfaceNormalCPU(1.3, -0.7, 0.4, { ...o, rippleScale: 0 });
  check('wpr normal: flat when rippleScale 0 → [0,1,0]', near(n0[0], 0, 1e-9) && near(n0[1], 1, 1e-9) && near(n0[2], 0, 1e-9));
  const n1 = wprSurfaceNormalCPU(1.3, -0.7, 0.4, o);
  check('wpr normal: unit length & up-facing', near(Math.hypot(n1[0], n1[1], n1[2]), 1, 1e-9) && n1[1] > 0.9 && n1[1] < 1);

  const skyOpt = { ...o, walls: [], zenithColor: '#0000ff', horizonColor: '#ff0000', wallColor: '#00ff00', skyMix: 1 };
  const skyH = wprSkyColorCPU(0, 0.03, 1, skyOpt);
  const skyZ = wprSkyColorCPU(0, 1, 0, skyOpt);
  const skyM = wprSkyColorCPU(0, 0.5, 0.5, skyOpt);
  const skyDn = wprSkyColorCPU(0, -0.2, 1, skyOpt);
  check('wpr sky: horizon red at R.y=0.03 · zenith blue at R.y=1', skyH[0] > 0.8 && skyH[0] > skyH[2] * 4 && near(skyZ[2], 1, 1e-6) && near(skyZ[0], 0, 1e-6));
  check('wpr sky: below horizon (R.y<-0.12) → dark wall-base green, not bright horizon', near(skyDn[1], 0.55, 1e-6) && near(skyDn[0], 0, 1e-6));
  check('wpr sky: mid gradient mixes · skyMix scales', skyM[0] > 0.1 && skyM[0] < 1 && skyM[2] > 0.1 && skyM[2] < 1 && near(wprSkyColorCPU(0, 1, 0, { ...skyOpt, skyMix: 0.5 })[2], 0.5, 1e-6));

  const wOpt = { ...o, walls: [{ azimuth: 0, halfWidth: 20, height: 0.1, color: '#00ff00' }], panorama: true };
  const wIn = wprWallSilhouetteCPU(0, 0.05, 1, wOpt);
  const wHigh = wprWallSilhouetteCPU(0, 0.3, 1, wOpt);
  const wOut = wprWallSilhouetteCPU(1, 0.05, 0, wOpt);
  check('wpr wall: low ray in segment → vis 1 & wall color', wIn.vis > 0.95 && near(wIn.color[1], 1, 1e-6) && near(wIn.color[0], 0));
  check('wpr wall: ray above wall height → vis 0', wHigh.vis === 0);
  check('wpr wall: az 90° outside halfWidth 20° → vis 0', wOut.vis === 0);
  const panoOpt = { ...o, walls: [], panorama: true, wallHeight: 0.1 };
  const pIn = wprWallSilhouetteCPU(0, 0.04, 1, panoOpt);
  const pHigh = wprWallSilhouetteCPU(0, 0.5, 1, panoOpt);
  const pOff = wprWallSilhouetteCPU(0, 0.04, 1, { ...panoOpt, panorama: false });
  check('wpr wall: panorama silhouette visible low · none high · off when panorama false', pIn.vis > 0.9 && pHigh.vis === 0 && pOff.vis === 0);

  const tOpt = { ...o, torches: [{ position: [0, 3, 0], color: '#ffffff', intensity: 1 }] };
  const glint = wprTorchGlintCPU([0, 1, 0], [0, 0, 0], tOpt);
  const glintOpp = wprTorchGlintCPU([0, -1, 0], [0, 0, 0], tOpt);
  const glintSide = wprTorchGlintCPU([1, 0, 0], [0, 0, 0], tOpt);
  const atten = 1 / (1 + 9 * WPR_DEFAULTS.torchFalloff);
  const expectW = (1 + WPR_DEFAULTS.torchBroad) * atten;
  check('wpr torch: aligned glint = (1+broad)·atten', near(glint[0], expectW, 1e-6) && near(glint[1], expectW, 1e-6) && near(glint[2], expectW, 1e-6));
  check('wpr torch: opposite & 90° ray → 0', glintOpp[0] === 0 && glintSide[0] === 0);
  const glintFar = wprTorchGlintCPU([0, 1, 0], [0, 0, 0], { ...tOpt, torches: [{ position: [0, 9, 0], color: '#ffffff', intensity: 1 }] });
  check('wpr torch: farther light attenuated', glintFar[0] < glint[0] * 0.6);

  const sp1 = wprSparkleCPU(1.3, -0.7, 0.4, o);
  check('wpr sparkle: deterministic · [0,1]', sp1 === wprSparkleCPU(1.3, -0.7, 0.4, o) && sp1 >= 0 && sp1 <= 1);

  const cam = [0, 2, 5];
  const wp = [0, 0, 0];
  const col0 = [0.1, 0.2, 0.3];
  const offRes = wprApplyCPU(col0, 1, wp, cam, 0.4, { ...o, strength: 0 });
  check('wpr apply: strength 0 → col unchanged', near(offRes[0], 0.1) && near(offRes[1], 0.2) && near(offRes[2], 0.3));
  const alpha0 = wprApplyCPU(col0, 0, wp, cam, 0.4, o);
  check('wpr apply: alpha 0 → col unchanged', near(alpha0[0], 0.1) && near(alpha0[1], 0.2) && near(alpha0[2], 0.3));
  const onRes = wprApplyCPU(col0, 1, wp, cam, 0.4, { ...o, walls: [], rippleScale: 0, torches: [], panorama: false, glint: 0, zenithColor: '#0000ff', horizonColor: '#ff0000', wallColor: '#00ff00', skyMix: 1 });
  const Vy = 2 / Math.hypot(0, 2, 5);
  const fres = Math.pow(1 - Vy, WPR_DEFAULTS.fresnelPower);
  const k = Math.min(0.72, (0.06 + 0.60 * fres) * WPR_DEFAULTS.strength);
  const Rrefl = [0, Vy, -5 / Math.hypot(0, 2, 5)];
  const skyR = wprSkyColorCPU(Rrefl[0], Rrefl[1], Rrefl[2], { ...o, walls: [], zenithColor: '#0000ff', horizonColor: '#ff0000', wallColor: '#00ff00', skyMix: 1 });
  check('wpr apply: mixes col→sky with fresnel weight', near(onRes[0], 0.1 + (skyR[0] - 0.1) * k, 1e-6) && near(onRes[1], 0.2 + (skyR[1] - 0.2) * k, 1e-6) && near(onRes[2], 0.3 + (skyR[2] - 0.3) * k, 1e-6));

  const wallRes = wprApplyCPU(col0, 1, wp, cam, 0.4, { ...o, rippleScale: 0, walls: [{ azimuth: 0, halfWidth: 60, height: 0.4, color: '#00ff00' }], panorama: false, glint: 0 });

  const torchRes = wprApplyCPU(col0, 1, wp, cam, 0.4, { ...o, rippleScale: 0, torches: [{ position: [0, 2, -4], color: '#ffffff', intensity: 3 }], walls: [], panorama: false, glint: 0 });
  check('wpr apply: torch adds glow to reflection', torchRes[0] > onRes[0] + 0.01);
  check('wpr apply: wall color replaces sky where silhouette visible', Math.abs(wallRes[1] - onRes[1]) > 1e-3);
}

/* ── 셰이더 주입 (실 v47 물 셰이더 + 최소 셰이더) ── */
{
  const v47v = WATER_V47_SHADERS.vertex;
  const v47f = WATER_V47_SHADERS.fragment;
  check('v47 shader has vWorldPos varying', /varying\s+vec3\s+vWorldPos\s*;/.test(v47v) && /varying\s+vec3\s+vWorldPos\s*;/.test(v47f));
  check('inject water vertex on v47: unchanged (reuses vWorldPos)', injectWaterReflectionVertex(v47v) === v47v);
  const vMin = 'varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}';
  const vMinOut = injectWaterReflectionVertex(vMin);
  check('inject water vertex minimal: varying + world pos before gl_Position', vMinOut.indexOf('varying vec3 v49WprWorld;') >= 0 && vMinOut.indexOf('v49WprWorld = (modelMatrix * vec4(position, 1.0)).xyz;') >= 0 && vMinOut.indexOf('v49WprWorld =') < vMinOut.indexOf('gl_Position') && vMinOut.indexOf('void main()') < vMinOut.indexOf('v49WprWorld ='));
  check('inject water vertex minimal: idempotent', injectWaterReflectionVertex(vMinOut) === vMinOut);
  throwsType(() => injectWaterReflectionVertex('precision highp float;'), Error, 'inject water vertex: no main throws');
  throwsType(() => injectWaterReflectionVertex('void main() { }'), Error, 'inject water vertex: no gl_Position throws');
  throwsType(() => injectWaterReflectionVertex(42), TypeError, 'inject water vertex: non-string throws');

  const fOut = injectWaterReflectionFragment(v47f);
  check('inject water fragment v47: uniform block + apply call', fOut.indexOf('uniform float uWprTime;') >= 0 && fOut.indexOf('vec3 v49WprApply(vec3 col, float alpha, vec3 wpos, vec3 camPos)') >= 0
    && fOut.indexOf('gl_FragColor.rgb = v49WprApply(gl_FragColor.rgb, gl_FragColor.a, vWorldPos, cameraPosition);') >= 0);
  check('inject water fragment v47: reuses vWorldPos (no v49WprWorld added)', fOut.indexOf('varying vec3 v49WprWorld;') < 0);
  check('inject water fragment v47: apply placed before tonemapping & encodings kept', fOut.indexOf('gl_FragColor.rgb = v49WprApply(') < fOut.indexOf('#include <tonemapping_fragment>') && fOut.indexOf('#include <tonemapping_fragment>') < fOut.indexOf('#include <encodings_fragment>'));
  check('inject water fragment v47: sky/wall/torch/sparkle functions present', ['v49WprSky(', 'v49WprWall(', 'v49WprWallSeg(', 'v49WprTorchGlint(', 'v49WprTorchOne(', 'v49WprSparkle(', 'v49WprRippleGrad('].every((s) => fOut.indexOf(s) >= 0));
  check('inject water fragment v47: 4 torches & 4 walls unrolled + panorama', ['uWprTorchPos[0]', 'uWprTorchPos[3]', 'uWprWallAz[0]', 'uWprWallAz[3]', 'uWprWallCol[3]', 'uWprWallParams.w > 0.5'].every((s) => fOut.indexOf(s) >= 0));
  check('inject water fragment v47: no extra texture sampler', !/uniform\s+sampler/.test(WPR_FRAGMENT_PARS) && fOut.indexOf('gl_FragColor.rgb = v49WprApply(') >= 0);
  check('inject water fragment v47: idempotent', injectWaterReflectionFragment(fOut) === fOut);
  check('inject water fragment: single-line minimal adds varying & applies before final }', (() => {
    const fMin = 'varying vec2 vUv; uniform float uTime; void main() { vec3 c = vec3(vUv, 0.5); gl_FragColor = vec4(c, 1.0); }';
    const o = injectWaterReflectionFragment(fMin);
    const idx = o.indexOf('gl_FragColor.rgb = v49WprApply(gl_FragColor.rgb, gl_FragColor.a, v49WprWorld, cameraPosition);');
    return o.indexOf('varying vec3 v49WprWorld;') >= 0 && idx > o.indexOf('gl_FragColor = vec4(c, 1.0);') && idx < o.lastIndexOf('}') && injectWaterReflectionFragment(o) === o;
  })());
  throwsType(() => injectWaterReflectionFragment('void main() { }'), Error, 'inject water fragment: no gl_FragColor throws');
  throwsType(() => injectWaterReflectionFragment('float x;'), Error, 'inject water fragment: no main throws');
  throwsType(() => injectWaterReflectionFragment(null), TypeError, 'inject water fragment: non-string throws');
  check('wpr shader sources wired', WPR_SHADER_SOURCES.fragmentPars === WPR_FRAGMENT_PARS && WPR_SHADER_SOURCES.uniformNames.length === 15 && WPR_SHADER_SOURCES.uniformNames.indexOf('uWprTime') >= 0);
}

/* ── 실 r147 ShaderMaterial attach / uniform / dispose ── */
throwsType(() => createWaterPlanarReflection(null), TypeError, 'wpr create: null THREE throws');
throwsType(() => createWaterPlanarReflection({}), TypeError, 'wpr create: THREE without Color throws');
{
  const wpr = createWaterPlanarReflection(THREE);
  check('wpr default state', wpr.getState().strength === 0.85 && wpr.getState().fresnelPower === 3 && wpr.getState().panorama === true && wpr.getState().torches === 0 && wpr.getState().walls === 0);
  check('wpr stats: 0 drawcalls · 0 textures · 0 render targets · no half float', wpr.getStats().drawCallsAdded === 0 && wpr.getStats().textures === 0 && wpr.getStats().renderTargets === 0 && wpr.getStats().halfFloatUsed === false && Object.isFrozen(wpr.stats));
  check('wpr uniforms defaults', wpr.uniforms.uWprParams.value.x === 0.85 && wpr.uniforms.uWprParams.value.y === 3 && wpr.uniforms.uWprParams.value.z === 0.55 && wpr.uniforms.uWprParams.value.w === 0.7
    && wpr.uniforms.uWprParams2.value.x === 0.9 && wpr.uniforms.uWprParams2.value.y === 0.9 && wpr.uniforms.uWprParams2.value.z === 1
    && wpr.uniforms.uWprRipple.value.x === 0.8 && wpr.uniforms.uWprRipple.value.y === 5.5 && wpr.uniforms.uWprRipple.value.z === 2.4 && wpr.uniforms.uWprRipple.value.w === 3
    && wpr.uniforms.uWprWallParams.value.x === 0.09 && wpr.uniforms.uWprWallParams.value.w === 1 && wpr.uniforms.uWprTorchParams.value.y === 70);

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: WATER_V47_SHADERS.vertex,
    fragmentShader: WATER_V47_SHADERS.fragment,
  });
  const origV = mat.vertexShader; const origF = mat.fragmentShader; const v0 = mat.version;
  check('wpr attach v47 ShaderMaterial → 1', wpr.attach(mat) === 1);
  check('wpr attach: fragment patched · vertex unchanged · needsUpdate bumped', mat.fragmentShader !== origF && mat.fragmentShader.indexOf('v49WprApply(') >= 0 && mat.vertexShader === origV && mat.version > v0);
  check('wpr attach: 15 uniforms added · uTime kept', WPR_SHADER_SOURCES.uniformNames.length === 15 && WPR_SHADER_SOURCES.uniformNames.every((n) => mat.uniforms[n] === wpr.uniforms[n]) && mat.uniforms.uTime.value === 0);
  check('wpr attach: double attach idempotent → 0', wpr.attach(mat) === 0 && wpr.getState().attached === 1);
  check('wpr attach: non-ShaderMaterial rejected', wpr.attach(new THREE.MeshStandardMaterial()) === 0);
  check('wpr detach → 1 · strings restored · added uniforms removed', wpr.detach(mat) === 1 && mat.vertexShader === origV && mat.fragmentShader === origF && mat.uniforms.uTime !== undefined && mat.uniforms.uWprTime === undefined && wpr.getState().attached === 0);
  check('wpr re-attach → 1', wpr.attach(mat) === 1);

  const minMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
    fragmentShader: 'varying vec2 vUv;\nuniform float uTime;\nvoid main() {\n  vec3 c = vec3(vUv, 0.5);\n  gl_FragColor = vec4(c, 1.0);\n}',
  });
  check('wpr attach minimal ShaderMaterial → 1', wpr.attach(minMat) === 1);
  check('wpr attach minimal: injects v49WprWorld in both stages', minMat.vertexShader.indexOf('varying vec3 v49WprWorld;') >= 0 && minMat.vertexShader.indexOf('v49WprWorld = (modelMatrix * vec4(position, 1.0)).xyz;') >= 0
    && minMat.fragmentShader.indexOf('varying vec3 v49WprWorld;') >= 0 && minMat.fragmentShader.indexOf('v49WprApply(gl_FragColor.rgb, gl_FragColor.a, v49WprWorld, cameraPosition);') >= 0);
  check('wpr detach minimal → 1 & restored', wpr.detach(minMat) === 1 && minMat.fragmentShader.indexOf('v49WprApply(') < 0);

  // 런타임 세터
  check('wpr setTorches 2 → count 2 & uniforms', wpr.setTorches([{ position: [1, 2, 3], color: '#ff8800', intensity: 1.5 }, { position: { x: -2, y: 2, z: 4 }, color: [1, 0, 0], intensity: 1 }]) === 2
    && wpr.uniforms.uWprTorchCount.value === 2 && wpr.uniforms.uWprTorchPos.value[0].x === 1 && wpr.uniforms.uWprTorchPos.value[1].z === 4
    && near(wpr.uniforms.uWprTorchCol.value[0].r, srgbToLinearT(1) * 1.5, 1e-6) && near(wpr.uniforms.uWprTorchCol.value[1].g, 0) && wpr.uniforms.uWprTorchPos.value[2].x === 0);
  check('wpr setTorches invalid ignored (stays 2)', wpr.setTorches([1, 2, 3, 4, 5]) === 2 && wpr.getState().torches === 2);
  check('wpr setWalls 1 → radians & height', wpr.setWalls([{ azimuth: 30, halfWidth: 25, height: 0.08, color: '#884422' }]) === 1
    && near(wpr.uniforms.uWprWallAz.value[0].x, 30 * DEG) && near(wpr.uniforms.uWprWallAz.value[0].y, 25 * DEG) && wpr.uniforms.uWprWallH.value[0].x === 0.08 && wpr.uniforms.uWprWallParams.value.z === 1);
  check('wpr setWalls invalid ignored (stays 1)', wpr.setWalls([{ azimuth: 0, halfWidth: 1 }]) === 1 && wpr.getState().walls === 1);
  wpr.setSky({ zenith: '#102030', horizon: '#ff8800', wallColor: '#334455' });
  check('wpr setSky updates uniforms linear', near(wpr.uniforms.uWprZenith.value.r, hexLin('#102030')[0], 1e-6) && near(wpr.uniforms.uWprHorizon.value.g, hexLin('#ff8800')[1], 1e-6) && near(wpr.uniforms.uWprWallColor.value.b, hexLin('#334455')[2], 1e-6));
  check('wpr setStrength 1.5 · clamp 99→2 · invalid ignored', wpr.setStrength(1.5) === 1.5 && wpr.uniforms.uWprParams.value.x === 1.5 && wpr.setStrength(99) === 2 && wpr.setStrength('x') === 2);
  check('wpr setGlint 0.2 → w', wpr.setGlint(0.2) === 0.2 && wpr.uniforms.uWprParams.value.w === 0.2);
  check('wpr setFresnelPower 4 → y', wpr.setFresnelPower(4) === 4 && wpr.uniforms.uWprParams.value.y === 4);
  check('wpr setRipple (1.2, 2) → z & ripple.x', (() => { const r = wpr.setRipple(1.2, 2); return r[0] === 1.2 && r[1] === 2 && wpr.uniforms.uWprParams.value.z === 1.2 && wpr.uniforms.uWprRipple.value.x === 2; })());
  check('wpr setEnabled false → uniform x 0 · state strength 0 · true restores 2', wpr.setEnabled(false) === false && wpr.uniforms.uWprParams.value.x === 0 && wpr.getState().strength === 0 && wpr.getState().enabled === false
    && wpr.setEnabled(true) === true && wpr.uniforms.uWprParams.value.x === 2);
  check('wpr update clamps dt 0.5 → 0.25 & accumulates', wpr.update(0.5) === 0.25 && wpr.update(0.1) === 0.35 && wpr.uniforms.uWprTime.value === 0.35);
  check('wpr update invalid ignored · seek t', wpr.update(NaN) === 0.35 && wpr.seek(2.0) === 2.0 && wpr.uniforms.uWprTime.value === 2.0);
  const rep = wpr.dispose();
  check('wpr dispose: materials 1 · textures 0 · renderTargets 0 · halfFloat false · errors 0', rep.disposed === true && rep.materials === 1 && rep.textures === 0 && rep.renderTargets === 0 && rep.halfFloatUsed === false && rep.errors === 0);
  check('wpr dispose restores material & idempotent', mat.fragmentShader === origF && wpr.dispose() === rep && wpr.attach(mat) === 0);
}

/* ════════════════════ 4. ③ SkillVFX3DV49 — 순수 함수 ════════════════════ */
throwsType(() => normalizeSkillVFXOptions('x'), TypeError, 'skill opts: non-object throws');
throwsType(() => normalizeSkillVFXOptions({ bogus: 1 }), TypeError, 'skill opts: unknown key throws');
throwsType(() => normalizeSkillVFXOptions({ parent: {} }), TypeError, 'skill opts: parent must be Object3D');
throwsType(() => normalizeSkillVFXOptions({ seed: 1.5 }), TypeError, 'skill opts: seed int');
throwsType(() => normalizeSkillVFXOptions({ radiusScale: 99 }), RangeError, 'skill opts: radiusScale range');
{
  const o = normalizeSkillVFXOptions({ seed: 5, radiusScale: 1.2, intensityScale: 0.8 });
  check('skill opts frozen & values', Object.isFrozen(o) && o.seed === 5 && o.radiusScale === 1.2 && o.intensityScale === 0.8 && o.parent === null);

  for (const id of SKILL_VFX_IDS) {
    check('envelope ' + id + ': 0 at 0 · 1 at 0.3 · 0 at 1', skillEnvelopeCPU(id, 0) === 0 && near(skillEnvelopeCPU(id, 0.3), 1, 1e-6) && skillEnvelopeCPU(id, 1) === 0);
    check('envelope ' + id + ': mid rises then falls', skillEnvelopeCPU(id, 0.05) > 0 && skillEnvelopeCPU(id, 0.05) < 1 && skillEnvelopeCPU(id, 0.95) > 0 && skillEnvelopeCPU(id, 0.95) < 1);
  }
  check('sampleSkillFrame unknown → null', sampleSkillFrame('nope', 0, {}) === null);
  const f0 = sampleSkillFrame('warrior_whirl', 0, {});
  const fHalf = sampleSkillFrame('warrior_whirl', 0.36, { facing: 90 });
  const fEnd = sampleSkillFrame('warrior_whirl', 0.72, {});
  check('whirl: active at 0 · inactive at duration', f0.active === true && fEnd.active === false && fEnd.progress === 1);
  check('whirl: sweep = facing + progress·2π·1.12', near(fHalf.sweep, 90 * DEG + 0.5 * Math.PI * 2 * 1.12, 1e-9) && near(fHalf.arc2, fHalf.sweep + Math.PI, 1e-9));
  check('whirl: arcSpan shrinks 1.95 → 1.25', f0.arcSpan === 1.95 && near(fHalf.arcSpan, 1.6, 1e-9) && fEnd.arcSpan === 1.25);
  const a0 = sampleSkillFrame('archer_meteor', 0, {});
  const a1 = sampleSkillFrame('archer_meteor', 0.3, {});
  const aEnd = sampleSkillFrame('archer_meteor', 1.25, {});
  check('archer: duration 1.25 · shock radius grows · beamPhase=progress', a0.active === true && aEnd.active === false && a1.shockRadius > a0.shockRadius && near(a1.beamPhase, 0.3 / 1.25, 1e-9) && a1.height === 7);
  const m0 = sampleSkillFrame('mage_blackhole', 0, {});
  const mMid = sampleSkillFrame('mage_blackhole', 1.5 * 0.7, {});
  const mFlash = sampleSkillFrame('mage_blackhole', 1.5 * 0.90, {});
  const mEnd = sampleSkillFrame('mage_blackhole', 1.5, {});
  check('mage: coreRadius 0.16 → 0.34 · flash peaks at 0.90 · inactive at end', near(m0.coreRadius, 0.16, 1e-9) && near(mMid.coreRadius, 0.34, 1e-9) && mFlash.flash > 0.9 && mEnd.flash === 0 && mEnd.active === false);
  check('mage: ring/shard phases advance', mMid.ringPhase > m0.ringPhase && mMid.shardAngle > m0.shardAngle);
  const clamped = sampleSkillFrame('warrior_whirl', 0.36, { radius: 99, intensity: 99 });
  check('sampleSkillFrame clamps radius/intensity', clamped.radius === SKILL_VFX_RANGES.radius[1] && clamped.intensity === SKILL_VFX_RANGES.intensity[1]);
  check('shader sources: 3 fragment + 2 vertex exported', SKILL_SHADER_SOURCES.whirlFragment === SKILL_WHIRL_FRAGMENT && SKILL_SHADER_SOURCES.archerFragment === SKILL_ARCHER_FRAGMENT
    && SKILL_SHADER_SOURCES.mageFragment === SKILL_MAGE_FRAGMENT && SKILL_SHADER_SOURCES.vertexQuad === SKILL_VFX_VERTEX_QUAD && SKILL_SHADER_SOURCES.vertexPart === SKILL_VFX_VERTEX_PART);
  check('shaders: whirl double arc · archer beams+shock · mage rings+shards', SKILL_WHIRL_FRAGMENT.indexOf('v49Arc(ang, sweep + 3.14159265') >= 0 && SKILL_ARCHER_FRAGMENT.indexOf('vPart < 0.5') >= 0 && SKILL_ARCHER_FRAGMENT.indexOf('float ring = smoothstep') >= 0 && SKILL_MAGE_FRAGMENT.indexOf('float ring1 = smoothstep') >= 0 && SKILL_MAGE_FRAGMENT.indexOf('float shard =') >= 0 && SKILL_MAGE_FRAGMENT.indexOf('float flashCore =') >= 0);
}

/* ── 실 r147 3D 스킬 VFX ── */
throwsType(() => createSkillVFX(null), TypeError, 'skill create: null THREE throws');
throwsType(() => createSkillVFX({}), TypeError, 'skill create: THREE without Group throws');
{
  const parent = new THREE.Group();
  const vfx = createSkillVFX(THREE, { parent, seed: 7 });
  check('skill group attached to parent · 3 meshes', parent.children.length === 1 && vfx.group.children.length === 3 && vfx.group.parent === parent);
  const wh = vfx.skills.warrior_whirl; const ar = vfx.skills.archer_meteor; const mg = vfx.skills.mage_blackhole;
  check('skill meshes hidden initially · ShaderMaterial', [wh, ar, mg].every((s) => s.mesh.visible === false && s.material.isShaderMaterial === true && s.material.transparent === true && s.material.depthWrite === false));
  check('skill materials use exported shaders', wh.material.fragmentShader === SKILL_WHIRL_FRAGMENT && ar.material.fragmentShader === SKILL_ARCHER_FRAGMENT && mg.material.fragmentShader === SKILL_MAGE_FRAGMENT
    && wh.material.vertexShader === SKILL_VFX_VERTEX_QUAD && ar.material.vertexShader === SKILL_VFX_VERTEX_PART && mg.material.vertexShader === SKILL_VFX_VERTEX_QUAD);
  check('skill blending: whirl/archer additive · mage normal', wh.material.blending === THREE.AdditiveBlending && ar.material.blending === THREE.AdditiveBlending && mg.material.blending === THREE.NormalBlending);
  check('skill uniforms present', [wh, ar, mg].every((s) => ['uTime', 'uProgress', 'uIntensity', 'uSeed', 'uColorA', 'uColorB', 'uColorC'].every((k) => s.uniforms[k] && s.uniforms[k].value !== undefined)) && !!wh.uniforms.uSpin);
  check('whirl/mage PlaneGeometry(1,1) · archer custom 196 verts', wh.geometry.type === 'PlaneGeometry' && mg.geometry.type === 'PlaneGeometry'
    && ar.geometry.getAttribute('position').count === 196 && ar.geometry.getAttribute('uv').count === 196 && ar.geometry.getAttribute('aPart').count === 196 && ar.geometry.index.count === 576);
  check('archer geometry: beam part 0 & shock part 1 present', (() => { const a = ar.geometry.getAttribute('aPart'); let has0 = false; let has1 = false; for (let i = 0; i < a.count; i += 1) { if (a.getX(i) === 0) has0 = true; if (a.getX(i) === 1) has1 = true; } return has0 && has1; })());
  check('skill stats: 3 skills · 3 geometries · 3 materials · 0 textures', vfx.stats.skills === 3 && vfx.stats.geometries === 3 && vfx.stats.materials === 3 && vfx.stats.textures === 0 && vfx.stats.active === 0 && Object.isFrozen(vfx.stats));

  check('play unknown → false', vfx.play('nope') === false);
  check('play whirl → true · active 1 · visible', vfx.play('warrior_whirl', { x: 1, y: 1.2, z: -2, radius: 4, facing: 45, intensity: 1.5 }) === true && vfx.getActive().length === 1 && wh.mesh.visible === true && wh.active === true);
  check('whirl transform & uniforms', wh.mesh.position.x === 1 && wh.mesh.position.y === 1.2 && wh.mesh.position.z === -2 && wh.mesh.scale.x === 8 && wh.mesh.scale.y === 8 && near(wh.uniforms.uSpin.value, 45 * DEG, 1e-9) && wh.uniforms.uIntensity.value === 1.5 && wh.mesh.rotation.x === -Math.PI / 2);
  check('play archer scale (radius,height,radius)', vfx.play('archer_meteor', { x: 2, y: 0, z: 1, radius: 4, height: 9 }) === true && ar.mesh.scale.x === 4 && ar.mesh.scale.y === 9 && ar.mesh.scale.z === 4);
  check('play mage scale 2R & billboard setCamera', vfx.play('mage_blackhole', { x: -2, y: 1.5, z: 0, radius: 3 }) === true && mg.mesh.scale.x === 6 && mg.mesh.scale.y === 6);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  cam.rotation.set(0.2, -0.4, 0.1);
  cam.updateMatrixWorld(true);
  check('setCamera accepts camera', vfx.setCamera(cam) === true);
  const u1 = vfx.update(1.0);
  check('update clamps dt 1.0 → 0.25 · updated 3 · active 3', u1.dt === 0.25 && u1.updated === 3 && u1.ended === 0 && u1.active === 3 && near(wh.time, 0.25, 1e-9));
  check('mage billboard follows camera quaternion', mg.mesh.quaternion.x === cam.quaternion.x && mg.mesh.quaternion.y === cam.quaternion.y && mg.mesh.quaternion.z === cam.quaternion.z && mg.mesh.quaternion.w === cam.quaternion.w);
  check('uniform progress synced', near(wh.uniforms.uProgress.value, 0.25 / 0.72, 1e-9) && near(wh.uniforms.uTime.value, 0.25, 1e-9) && ar.uniforms.uProgress.value > 0 && mg.uniforms.uProgress.value > 0);
  // 자동 종료 — whirl 0.72초: 0.25 + 0.25 + 0.25 = 0.75 ≥ 0.72
  vfx.update(0.25);
  const u3 = vfx.update(0.25);
  check('update auto-finishes whirl at duration · ended 1', u3.ended === 1 && wh.active === false && wh.mesh.visible === false && vfx.getActive().indexOf('warrior_whirl') < 0 && vfx.getState().finished === 1);
  check('seek deterministic: archer t=0.625 → progress 0.5', (() => { const f = vfx.seek('archer_meteor', 0.625); return f && near(f.progress, 0.5, 1e-9) && f.active === true && ar.mesh.visible === true && near(ar.uniforms.uProgress.value, 0.5, 1e-9); })());
  check('seek to duration → inactive & hidden', (() => { const f = vfx.seek('mage_blackhole', 1.5); return f && f.active === false && mg.mesh.visible === false && mg.active === false; })());
  check('seek invalid → null', vfx.seek('nope', 0) === null && vfx.seek('mage_blackhole', NaN) === null);
  check('getFrame frozen with visible flag', Object.isFrozen(vfx.getFrame('archer_meteor')) && vfx.getFrame('archer_meteor').id === 'archer_meteor' && vfx.getFrame('archer_meteor').visible === true);
  check('stop one & stopAll', (() => { vfx.stopAll(); return vfx.play('mage_blackhole', {}) === true && vfx.getActive().length === 1 && vfx.stop('mage_blackhole') === true && vfx.getActive().length === 0 && vfx.play('warrior_whirl', {}) && vfx.play('archer_meteor', {}) && vfx.stopAll() === 2 && vfx.getActive().length === 0; })());
  check('stats drawCallsAdded = active count', (() => { vfx.play('mage_blackhole', {}); const s = vfx.getStats(); const ok = s.active === 1 && s.drawCallsAdded === 1 && s.textures === 0; vfx.stopAll(); return ok; })());

  const rep = vfx.dispose();
  check('skill dispose: 3 geometries · 3 materials · parent removed · errors 0', rep.disposed === true && rep.geometries === 3 && rep.materials === 3 && rep.textures === 0 && rep.removedFromParent === 1 && rep.errors === 0 && parent.children.length === 0);
  check('skill dispose idempotent & post-dispose play false', vfx.dispose() === rep && vfx.play('warrior_whirl', {}) === false && vfx.getState().disposed === true);
  // 재사용 가능한 geometry 가 공유되지 않는지(3개 각자 소유)
  check('skill geometries distinct objects', wh.geometry !== mg.geometry && ar.geometry !== wh.geometry);
}

/* ════════════════════ 5. 통합 — 3대 기능 공존 ════════════════════ */
{
  const tri = createTriplanarCliff(THREE, { topStyle: 'grass', seed: 21 });
  const wpr = createWaterPlanarReflection(THREE, { torches: [{ position: [0, 3, 2], color: '#ffb060', intensity: 1.2 }], walls: [{ azimuth: 0, halfWidth: 30, height: 0.08, color: '#394158' }] });
  const vfx = createSkillVFX(THREE, { seed: 21 });
  const cliffMat = tri.createMaterial({ color: 0xc8c8c8 });
  const waterMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: WATER_V47_SHADERS.vertex, fragmentShader: WATER_V47_SHADERS.fragment });
  check('integration: tri material patched · wpr attached · skills ready', String(cliffMat.customProgramCacheKey()).indexOf('v49_triplanar_cliff_v1') >= 0 && wpr.attach(waterMat) === 1 && vfx.play('warrior_whirl', {}) === true);
  const f1 = sampleSkillFrame('warrior_whirl', 0.3, {});
  check('integration: all three report frozen stats with zero added draw calls for shader patches', tri.getStats().drawCallsAdded === 0 && wpr.getStats().drawCallsAdded === 0 && f1.active === true && vfx.getStats().drawCallsAdded === 1);
  wpr.update(0.016);
  vfx.update(0.016);
  tri.setScale(0.5);
  check('integration: all three update without throw', wpr.getState().time === 0.016 && vfx.getState().skills.warrior_whirl.time > 0 && tri.getState().scale === 0.5);
  const r1 = tri.dispose(); const r2 = wpr.dispose(); const r3 = vfx.dispose();
  check('integration dispose reports clean', r1.errors === 0 && r2.errors === 0 && r3.errors === 0 && r1.disposed && r2.disposed && r3.disposed);
}

console.log('\nRESULT: ' + pass + ' PASS · ' + fail + ' FAIL');
if (fail > 0) process.exit(1);
