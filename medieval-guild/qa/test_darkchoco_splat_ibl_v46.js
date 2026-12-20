// test_darkchoco_splat_ibl_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6
//   「4레이어 Height-lerp 지형 스플래팅 + PMREM IBL + Instanced 블롭 그림자」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_splat_ibl_v46.js
//
//  · 정적 규율: Math.random·import·DOM·타이머 없음, export 목록 고정
//  · 스플랫: 4레이어 규격 · 높이 가중 정규화(exp2 sharp 8~12 · 0.02 하한 · fail-closed) · 웅덩이 표면 상태 · 옵션 클램프
//  · GLSL 치환: r147 청크 6곳 · antiTile(WebGL2 textureGrad)/판석 회전 off · 누락 시 fail-closed
//  · IBL: 프리셋 패널 · envMapIntensity 등급표 · setupSceneIBL(부트/재베이크/dispose 멱등, environment 복원)
//  · 블롭: 방사형 프로파일 · 점프 높이 크기/투명도 감쇠 · 인스턴스 행렬 · 풀 update/dispose(1드로우콜 구조)
import { readFileSync } from 'node:fs';
import * as M from '../src/dungeon/darkchoco_splat_ibl_v46.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function throws(fn, Ctor, msgPart) {
  try { fn(); return false; } catch (e) {
    if (Ctor && !(e instanceof Ctor)) return false;
    if (msgPart && String(e.message).indexOf(msgPart) < 0) return false;
    return true;
  }
}
function sum4(a) { return a[0] + a[1] + a[2] + a[3]; }
function allFinite4(a) { for (let i = 0; i < 4; i += 1) if (!Number.isFinite(a[i])) return false; return true; }

/* ════════════════ 정적 규율 ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_splat_ibl_v46.js', import.meta.url), 'utf8');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: import 문 없음', !/^\s*import\s/m.test(SOURCE) && !/from\s+['".]/.test(SOURCE) && !/^\s*export\s+\*\s+from/m.test(SOURCE));
check('소스: export from 재수출 없음', !/export\s+\*\s*\{[^}]*\}\s*from/.test(SOURCE));
check('소스: document./window. 없음', !SOURCE.includes('document.') && !SOURCE.includes('window.'));
check('소스: Date.now/performance.now/setTimeout 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now') && !SOURCE.includes('setTimeout') && !SOURCE.includes('requestAnimationFrame'));
check('MODULE_ID', M.MODULE_ID === 'darkchoco_splat_ibl_v46');
check('MODULE_VERSION', M.MODULE_VERSION === '46.0.0');
check('R147_REVISION', M.R147_REVISION === '147');
check('default export = named 모음', M.default && M.default.MODULE_ID === M.MODULE_ID && typeof M.default.createTerrainSplatMaterial === 'function'
  && typeof M.default.setupSceneIBL === 'function' && typeof M.default.createBlobShadowPool === 'function');

/* ════════════════ 1. 스플랫 규격 ════════════════ */
check('레이어 4종 ID 순서', JSON.stringify(M.SPLAT_LAYER_IDS) === JSON.stringify(['mud', 'grass', 'slab', 'puddle']));
check('타일 크기 비정수배 2.2/2.6/1.8/1.6', JSON.stringify(M.SPLAT_TILE_METERS) === JSON.stringify([2.2, 2.6, 1.8, 1.6]));
check('판석 회전 off · 나머지 on', M.SPLAT_ROTATE[0] === true && M.SPLAT_ROTATE[1] === true && M.SPLAT_ROTATE[2] === false && M.SPLAT_ROTATE[3] === true);
check('메타 slab.rotate false', M.SPLAT_LAYER_META.slab.rotate === false && M.SPLAT_LAYER_META.slab.tileMeters === 1.8);
check('높이 sharp 범위 8~12 · 기본 10', M.HEIGHT_SHARP_RANGE[0] === 8 && M.HEIGHT_SHARP_RANGE[1] === 12 && M.HEIGHT_SHARP_DEFAULT === 10);
check('높이 하한 0.02', M.HEIGHT_WEIGHT_FLOOR === 0.02);
check('기본값 동결', Object.isFrozen(M.SPLAT_DEFAULTS) && Object.isFrozen(M.SPLAT_TILE_METERS) && Object.isFrozen(M.SPLAT_ROTATE)
  && Object.isFrozen(M.SPLAT_LAYER_META) && Object.isFrozen(M.SPLAT_LAYER_META.slab) && Object.isFrozen(M.SPLAT_PACK_FILES));
check('기본 웅덩이 roughness 0.055 · metal 0.86', M.SPLAT_DEFAULTS.puddleRoughness === 0.055 && M.SPLAT_DEFAULTS.puddleMetalness === 0.86);
check('기본 antiTile auto · rotSlab false · rotPuddle true', M.SPLAT_DEFAULTS.antiTile === 'auto' && M.SPLAT_DEFAULTS.rotSlab === false && M.SPLAT_DEFAULTS.rotPuddle === true);
check('팩 파일 4종 _ah/_nr', M.SPLAT_LAYER_IDS.every((id) => /_ah\.webp$/.test(M.SPLAT_PACK_FILES[id].ah) && /_nr\.webp$/.test(M.SPLAT_PACK_FILES[id].nr)));
check('splatPackUrls 기본', M.splatPackUrls('qa/splat-v46').ah[0] === 'qa/splat-v46/brown_mud_rocks_01_ah.webp' && M.splatPackUrls('qa/splat-v46/').nr[3] === 'qa/splat-v46/cobblestone_floor_04_nr.webp');
check('splatPackUrls 빈 base', M.splatPackUrls('').ah[1] === 'leafy_grass_ah.webp' && M.splatPackUrls(null).nr.length === 4);

/* ════════════════ 2. computeHeightWeights ════════════════ */
{
  const eq = M.computeHeightWeights([1, 1, 1, 1], [0.5, 0.5, 0.5, 0.5]);
  check('가중치 합 1 (동일)', near(sum4(eq), 1, 1e-6) && eq.every((v) => near(v, 0.25, 1e-6)));

  const w = M.computeHeightWeights([0.8, 0.5, 0.3, 0.1], [0.2, 0.9, 0.5, 0.1]);
  check('가중치 합 1', near(sum4(w), 1, 1e-6) && allFinite4(w));
  // 참조식(독립 구현) — h=clamp((h-0.5)*1.25+0.5), ww=w*2^((h-hMax)*10), ww=max(ww,w*0.02)
  {
    const ws = [0.8, 0.5, 0.3, 0.1]; const hs = [0.2, 0.9, 0.5, 0.1];
    const hh = hs.map((h) => Math.min(1, Math.max(0, (h - 0.5) * 1.25 + 0.5)));
    const hm = Math.max(...hh);
    const ww = ws.map((x, i) => Math.max(x * Math.pow(2, (hh[i] - hm) * 10), x * 0.02));
    const s = ww.reduce((a, b) => a + b, 0);
    check('참조식과 일치', w.every((v, i) => near(v, ww[i] / s, 1e-6)));
  }
  check('가장 높은 레이어가 최대 가중치', w[1] > w[0] && w[0] > w[2] && w[2] > w[3]);

  // 동일 마스크에서 sharp 8 vs 12 — 높이차 0.25 에서 sharp↑ → 높은 쪽 가중↑
  const s8 = M.computeHeightWeights([1, 1, 0.0001, 0.0001], [0.9, 0.4, 0.5, 0.5], { heightSharp: 8 });
  const s12 = M.computeHeightWeights([1, 1, 0.0001, 0.0001], [0.9, 0.4, 0.5, 0.5], { heightSharp: 12 });
  check('sharp↑ → 높은 레이어 가중↑', s12[0] > s8[0] && s8[0] > s8[1]);

  // research 수치 검증: 높이차 0.25 → 가중비 ≈ 2^(0.25*10)=5.66 (가중 0.25 경우)
  const ratioCase = M.computeHeightWeights([1, 1, 0.0000001, 0.0000001], [0.75, 0.5, 0.5, 0.5], { heightContrast: 1.0, heightSharp: 10 });
  check('높이차 0.25 → exp2(2.5)≈5.66 배', near(ratioCase[0] / ratioCase[1], Math.pow(2, 2.5), 0.02));

  // sharp 클램프: 99 == 12
  const c99 = M.computeHeightWeights([1, 1, 0.01, 0.01], [0.9, 0.3, 0.5, 0.5], { heightSharp: 99 });
  const c12 = M.computeHeightWeights([1, 1, 0.01, 0.01], [0.9, 0.3, 0.5, 0.5], { heightSharp: 12 });
  check('sharp 상한 클램프(99→12)', c99.every((v, i) => near(v, c12[i], 1e-9)));
  const c0 = M.computeHeightWeights([1, 1, 0.01, 0.01], [0.9, 0.3, 0.5, 0.5], { heightSharp: 1 });
  const c8 = M.computeHeightWeights([1, 1, 0.01, 0.01], [0.9, 0.3, 0.5, 0.5], { heightSharp: 8 });
  check('sharp 하한 클램프(1→8)', c0.every((v, i) => near(v, c8[i], 1e-9)));

  // 높이가 모두 같으면(0.5) 가중치는 마스크 비례
  const sameH = M.computeHeightWeights([0.4, 0.2, 0.1, 0.1], [0.5, 0.5, 0.5, 0.5]);
  check('높이 동일 → 마스크 비례(0.5/0.25/0.125)', near(sameH[0], 0.5, 1e-6) && near(sameH[1], 0.25, 1e-6) && near(sameH[2], 0.125, 1e-6));
  check('contrast 상한 클램프', near(M.computeHeightWeights([1, 1, 1, 1], [0.9, 0.1, 0.5, 0.5], { heightContrast: 99 })[0],
    M.computeHeightWeights([1, 1, 1, 1], [0.9, 0.1, 0.5, 0.5], { heightContrast: 3 })[0], 1e-9));

  // 0.02 하한: 낮은 레이어도 흙 가중의 2% 만큼은 유지 (흙 0.9 · 나머지 0.05)
  const fl = M.computeHeightWeights([0.9, 0.05, 0.05, 0.05], [1, 0, 0, 0], { heightContrast: 1.0, heightSharp: 12 });
  check('0.02 하한 — 낮은 레이어도 완전 0 아님', fl[1] > 0.0005 && fl[1] < 0.01 && near(fl[1], fl[2], 1e-9) && near(sum4(fl), 1, 1e-6));

  // fail-closed
  const nan = M.computeHeightWeights([NaN, -5, 'a', undefined], [NaN, Infinity, -Infinity, 'x']);
  check('NaN/음수/문자열 → 유한·합 1', allFinite4(nan) && near(sum4(nan), 1, 1e-6));
  const zeros = M.computeHeightWeights([0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5]);
  check('전부 0 마스크 → 균등 0.25', zeros.every((v) => near(v, 0.25, 1e-6)));
  const shortArr = M.computeHeightWeights([1, 2], [0.5]);
  check('짧은 배열 → 유한·합 1', allFinite4(shortArr) && near(sum4(shortArr), 1, 1e-6));
  const noArg = M.computeHeightWeights();
  check('인자 없음 → 유한·합 1', allFinite4(noArg) && near(sum4(noArg), 1, 1e-6));
  const d1 = M.computeHeightWeights([0.7, 0.4, 0.2, 0.9], [0.3, 0.8, 0.6, 0.1]);
  const d2 = M.computeHeightWeights([0.7, 0.4, 0.2, 0.9], [0.3, 0.8, 0.6, 0.1]);
  check('결정론(동일 입력 → 동일 출력)', d1.every((v, i) => v === d2[i]));
}

/* ════════════════ 3. applyPuddleSurface ════════════════ */
{
  const dry = M.applyPuddleSurface({ roughness: 0.8 }, 0, 0);
  check('건조: 러프니스 유지·금속 0·평탄화 0·알베도 1', near(dry.roughness, 0.8) && dry.metalness === 0 && dry.normalFlatten === 0 && near(dry.albedoMul, 1) && dry.fresnel === 0);

  const pud = M.applyPuddleSurface({ roughness: 0.8 }, 1, 0.5);
  check('웅덩이 1: 러프니스 0.055 쪽(0.0848)·금속 0.86', near(pud.roughness, 0.8 + (0.055 - 0.8) * 0.96, 1e-6) && near(pud.metalness, 0.86) && near(pud.albedoMul, 0.62));
  check('웅덩이 1: 노멀 0.94 평탄 · fresnel 0.55', near(pud.normalFlatten, 0.94, 1e-6) && near(pud.fresnel, 0.55, 1e-6));

  const wet = M.applyPuddleSurface({ roughness: 0.8 }, 0, 1);
  check('젖음만: 러프니스 ×0.55*0.70 감쇄(0.548)', near(wet.roughness, 0.8 + (0.8 * 0.55 - 0.8) * 0.70, 1e-6) && wet.metalness === 0);
  check('젖음만: 노멀 0.35 평탄 · fresnel 0.10', near(wet.normalFlatten, 0.35, 1e-6) && near(wet.fresnel, 0.10, 1e-6));

  const combo = M.applyPuddleSurface({ roughness: 0.8 }, 1, 1);
  check('웅덩이+젖음: 젖음 감쇄는 (1-p)로 0', near(combo.roughness, pud.roughness, 1e-6));

  const cl = M.applyPuddleSurface({ roughness: 0.8 }, 5, -3);
  check('범위 밖 클램프(5→1, -3→0)', near(cl.metalness, 0.86) && near(cl.normalFlatten, 0.94));
  const nf = M.applyPuddleSurface(null, NaN, NaN);
  check('fail-closed', nf.roughness === 0.8 && nf.metalness === 0 && nf.normalFlatten === 0 && Number.isFinite(nf.roughness));
  check('러프니스 최소 0.045 하한', M.applyPuddleSurface({ roughness: 0.01 }, 1, 0).roughness >= 0.045 - 1e-9);
}

/* ════════════════ 4. normalizeSplatOptions ════════════════ */
{
  const d = M.normalizeSplatOptions();
  check('기본값', d.heightSharp === 10 && d.heightContrast === 1.25 && d.nrmScale === 1 && d.antiTile === 'auto'
    && d.rotSlab === false && d.rotPuddle === true && d.puddleRoughness === 0.055 && d.puddleMetalness === 0.86
    && d.tiles[0] === 2.2 && d.tiles[3] === 1.6 && d.envTier === 'wet_ground');
  check('기본 envMapIntensity = wet_ground 등급값 1.85', near(d.envMapIntensity, 1.85));
  check('동결', Object.isFrozen(d) && Object.isFrozen(d.tiles) && Object.isFrozen(d.maskOffset) && Object.isFrozen(d.splatTint));
  const weird = M.normalizeSplatOptions({
    tiles: [NaN, -3, 1e9, 0], heightSharp: 99, heightContrast: -1, nrmScale: -5, antiTile: 'bogus', antiStrength: 9,
    antiScaleA: 0, antiScaleB: 99, maskScale: 0, maskOffset: [NaN, 1e9], puddleRoughness: 9, puddleMetalness: -2,
    wetStrength: 99, macroScale: 0, splatTint: [NaN, 4, -1], envTier: 'nope', envMapIntensity: 99, anisotropy: 0, time: -4,
  });
  check('클램프 tiles', weird.tiles[0] === 2.2 && weird.tiles[1] === 0.05 && weird.tiles[2] === 64 && weird.tiles[3] === 0.05);
  check('클램프 높이/노멀/안티', weird.heightSharp === 12 && weird.heightContrast === 0.5 && weird.nrmScale === 0 && weird.antiTile === 'auto'
    && weird.antiStrength === 1 && weird.antiScaleA === 0.25 && weird.antiScaleB === 2);
  check('클램프 마스크/표면', weird.maskScale === 1e-5 && weird.maskOffset[0] === 0 && weird.maskOffset[1] === 64
    && weird.puddleRoughness === 0.5 && weird.puddleMetalness === 0 && weird.wetStrength === 2 && weird.macroScale === 0.001);
  check('클램프 색/등급/환경', weird.splatTint[0] === 1 && weird.splatTint[1] === 4 && weird.splatTint[2] === 0
    && weird.envTier === 'wet_ground' && weird.envMapIntensity === 4 && weird.anisotropy === 1 && weird.time === 0);
  check('antiTile off/rot2 보존', M.normalizeSplatOptions({ antiTile: 'off' }).antiTile === 'off' && M.normalizeSplatOptions({ antiTile: 'rot2' }).antiTile === 'rot2');
  check('envMapIntensity override 클램프', near(M.normalizeSplatOptions({ envMapIntensity: 0.001 }).envMapIntensity, 0.05)
    && near(M.normalizeSplatOptions({ envTier: 'stone', envMapIntensity: 0.9 }).envMapIntensity, 0.9));
}

/* ════════════════ 5. GLSL · patchSplatFragment / Vertex ════════════════ */
const R147_FRAG_TEMPLATE = [
  '#define STANDARD', 'uniform vec3 diffuse;', 'varying vec3 vViewPosition;', '#include <common>', 'void main() {',
  '  vec4 diffuseColor = vec4( diffuse, opacity );', '  #include <map_fragment>', '  #include <color_fragment>',
  '  #include <roughnessmap_fragment>', '  #include <metalnessmap_fragment>', '  #include <normal_fragment_begin>',
  '  #include <normal_fragment_maps>', '  #include <lights_fragment_end>', '  #include <aomap_fragment>',
  '  #include <output_fragment>', '}',
].join('\n');
{
  const on = M.patchSplatFragment(R147_FRAG_TEMPLATE, { antiTile: true, rotSlab: false, rotPuddle: true });
  check('치환 성공(6청크)', on.ok && Object.values(on.applied).every(Boolean) && on.missing.length === 0);
  check('antiTile define + textureGrad', on.fragmentShader.includes('#define SPLAT_ANTITILE 1') && on.fragmentShader.includes('textureGrad(') && on.fragmentShader.includes('dFdx('));
  check('판석 회전 define 없음(기본 off)', !on.fragmentShader.includes('#define SPLAT_ROT_SLAB 1') && on.fragmentShader.includes('#ifdef SPLAT_ROT_SLAB'));
  check('웅덩이 회전 define 있음', on.fragmentShader.includes('#define SPLAT_ROT_PUDDLE 1'));
  check('색상 include 유지 + 스플랫 본문 삽입', on.fragmentShader.includes('#include <color_fragment>') && on.fragmentShader.includes('diffuseColor.rgb = spAlb;'));
  check('높이 exp2 가중식 포함', on.fragmentShader.includes('exp2( ( h - vec4( hMax ) ) * uHeightSharp )') && on.fragmentShader.includes('max( ww, w * 0.02 )'));
  check('러프/메탈 청크 대체', on.fragmentShader.includes('float roughnessFactor = clamp( spRough') && on.fragmentShader.includes('float metalnessFactor = mix( 0.0, uPuddleMetal, spPuddle )')
    && !on.fragmentShader.includes('#include <roughnessmap_fragment>') && !on.fragmentShader.includes('#include <metalnessmap_fragment>'));
  check('노멀/AO/라이트 대체', on.fragmentShader.includes('vec3 spNW = normalize') && on.fragmentShader.includes('float spAOc = mix( spAO, 1.0, spPuddle )') && on.fragmentShader.includes('float spFres = pow'));
  check('유니폼 선언 8샘플러', ['tAh0', 'tAh1', 'tAh2', 'tAh3', 'tNr0', 'tNr1', 'tNr2', 'tNr3', 'tSplat'].every((u) => on.fragmentShader.includes('uniform sampler2D ' + u)));
  check('uFieldTime 미사용(이름 충돌 회피)', !on.fragmentShader.includes('uFieldTime') && on.fragmentShader.includes('uSplatTime'));

  const rotSlabOn = M.patchSplatFragment(R147_FRAG_TEMPLATE, { antiTile: true, rotSlab: true, rotPuddle: false });
  check('판석 회전 on · 웅덩이 off', rotSlabOn.fragmentShader.includes('#define SPLAT_ROT_SLAB 1') && !rotSlabOn.fragmentShader.includes('#define SPLAT_ROT_PUDDLE 1'));

  const off = M.patchSplatFragment(R147_FRAG_TEMPLATE, { antiTile: false, rotSlab: true, rotPuddle: true });
  check('antiTile off → define 없음(ifdef 블록은 컴파일 제외)', off.ok && !off.fragmentShader.includes('#define SPLAT_ANTITILE') && !off.fragmentShader.includes('#define SPLAT_ROT_SLAB') && !off.fragmentShader.includes('#define SPLAT_ROT_PUDDLE'));
  check('antiTile off → 기본 샘플러 8회 유지', off.fragmentShader.includes('texture2D( tAh0, su0 )') && off.fragmentShader.includes('texture2D( tNr3, su3 )'));

  const noAo = M.patchSplatFragment(R147_FRAG_TEMPLATE.replace('  #include <aomap_fragment>\n', ''), { antiTile: true });
  check('청크 누락 → ok false · missing ao', noAo.ok === false && noAo.missing.includes('ao') && noAo.applied.ao === false);
  check('비문자열/빈 문자열 → ok false', M.patchSplatFragment(null, {}).ok === false && M.patchSplatFragment('', {}).ok === false && M.patchSplatFragment('', {}).fragmentShader === '');

  const vOn = M.patchSplatVertex('void main() { #include <begin_vertex> #include <project_vertex> }');
  check('버텍스 치환', vOn.ok && vOn.vertexShader.includes('varying vec3 vSplatPosW;') && vOn.vertexShader.includes('vSplatPosW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'));
  check('버텍스 누락 → ok false', M.patchSplatVertex('void main() {}').ok === false && M.patchSplatVertex(null).ok === false);
}
check('GLSL 상수: SPLAT_ROUGH/METAL', M.SPLAT_ROUGH_GLSL.includes('float roughnessFactor') && M.SPLAT_METAL_GLSL.includes('uPuddleMetal'));
check('GLSL 프로시저럴 폴백 마스크 포함', M.SPLAT_COLOR_GLSL.includes('uUseSplatMap > 0.5') && M.SPLAT_COLOR_GLSL.includes('mw = vec4( road, grassM, slabM, pud )'));
check('GLSL 스플랫 마스크 texture2D', M.SPLAT_COLOR_GLSL.includes('texture2D( tSplat, wp * uMaskScale + uMaskOffset )'));
check('GLSL 판석 tint 상수', M.SPLAT_COLOR_GLSL.includes('vec3 spT2 = vec3( 0.86, 0.93, 1.04 )'));

/* ════════════════ 6. 가짜 THREE (Node 단위 배선 검증용) ════════════════ */
function makeFakeTHREE() {
  const log = { pmrem: { fromScene: 0, fromEquirect: 0, disposed: 0, compiledEquirect: 0 }, rts: [], scenes: [], colors: [], geos: [], mats: [], meshes: [] };
  class Color {
    constructor(hex) { this.hex = hex; this.r = ((hex >> 16) & 255) / 255; this.g = ((hex >> 8) & 255) / 255; this.b = (hex & 255) / 255; this.mult = 1; log.colors.push(this); }
    multiplyScalar(s) { this.mult *= s; this.r *= s; this.g *= s; this.b *= s; return this; }
  }
  class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
  class Vector3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Vector4 { constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; } }
  class PlaneGeometry {
    constructor(w, h) { this.w = w; this.h = h; this.attrs = {}; this.rotX = 0; this.disposed = 0; log.geos.push(this); }
    rotateX(a) { this.rotX = a; return this; }
    setAttribute(k, v) { this.attrs[k] = v; }
    dispose() { this.disposed += 1; }
  }
  class MeshBasicMaterial {
    constructor(o) { Object.assign(this, o || {}); this.disposed = 0; log.mats.push(this); }
    dispose() { this.disposed += 1; }
  }
  class MeshStandardMaterial {
    constructor(o) { Object.assign(this, o || {}); this.userData = {}; this.needsUpdate = false; this.disposed = 0; log.mats.push(this); }
    dispose() { this.disposed += 1; }
  }
  class ShaderMaterial {
    constructor(o) { Object.assign(this, o || {}); this.userData = {}; this.disposed = 0; log.mats.push(this); }
    dispose() { this.disposed += 1; }
  }
  class Mesh {
    constructor(geo, mat) {
      this.geometry = geo; this.material = mat; this.position = new Vector3(); this.lookedAt = null; this.parent = null;
      log.meshes.push(this);
    }
    lookAt(x, y, z) { this.lookedAt = [x, y, z]; }
  }
  class Scene {
    constructor() { this.children = []; this.background = null; this.environment = null; log.scenes.push(this); }
    add(o) { this.children.push(o); o.parent = this; }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); o.parent = null; }
  }
  class InstancedBufferAttribute {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.usage = 0; this.needsUpdate = false; }
    setUsage(u) { this.usage = u; }
  }
  class InstancedMesh {
    constructor(geo, mat, count) {
      this.geometry = geo; this.material = mat; this.count = count; this.maxCount = count;
      this.instanceMatrix = { array: new Float32Array(count * 16), itemSize: 16, usage: 0, needsUpdate: false, setUsage(u) { this.usage = u; } };
      this.frustumCulled = true; this.renderOrder = 0; this.name = ''; this.visible = true; this.parent = null; this.userData = {};
    }
  }
  class PMREMGenerator {
    constructor(renderer) { this.renderer = renderer; this.disposed = 0; this.equirectCompiled = 0; }
    compileEquirectangularShader() { this.equirectCompiled += 1; log.pmrem.compiledEquirect += 1; }
    _rt() { const rt = { width: 768, height: 1024, texture: { isRenderTargetTexture: true, mapping: 306, isTexture: true }, disposed: 0, dispose() { this.disposed += 1; log.pmrem.disposed += 1; } }; log.rts.push(rt); return rt; }
    fromScene(scene, sigma) {
      log.pmrem.fromScene += 1; this.lastScene = scene; this.lastSigma = sigma;
      if (PMREMGenerator.failNext) { PMREMGenerator.failNext = false; throw new Error('fromScene boom'); }
      return this._rt();
    }
    fromEquirectangular(tex) { log.pmrem.fromEquirect += 1; this.lastEquirect = tex; return this._rt(); }
    dispose() { this.disposed += 1; }
  }
  PMREMGenerator.failNext = false;
  return {
    log, PMREMGenerator,
    Color, Vector2, Vector3, Vector4, PlaneGeometry, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial, Mesh, Scene, InstancedBufferAttribute, InstancedMesh,
    DoubleSide: 2, RepeatWrapping: 1000, LinearMipmapLinearFilter: 1008, LinearFilter: 1006, sRGBEncoding: 3001, LinearEncoding: 3000, DynamicDrawUsage: 35048,
    REVISION: '147',
  };
}
function makeTex(name, encoding) {
  return { name, wrapS: 0, wrapT: 0, minFilter: 0, magFilter: 0, anisotropy: 0, encoding, needsUpdate: false, generateMipmaps: false, disposed: 0, dispose() { this.disposed += 1; } };
}
function makePack() {
  const ah = []; const nr = [];
  for (let i = 0; i < 4; i += 1) { ah.push(makeTex('ah' + i, 0)); nr.push(makeTex('nr' + i, 0)); }
  return { ah, nr, splatMap: makeTex('mask', 0) };
}

/* ════════════════ 7. configureSplatTextures ════════════════ */
{
  const T = makeFakeTHREE();
  const pack = makePack();
  const ret = M.configureSplatTextures(T, pack, { anisotropy: 8 });
  check('configureSplatTextures 반환 = pack', ret === pack);
  check('ah sRGB · nr/mask 선형 encoding', pack.ah[0].encoding === T.sRGBEncoding && pack.nr[0].encoding === T.LinearEncoding && pack.splatMap.encoding === T.LinearEncoding);
  check('RepeatWrapping · 밉맵 · anisotropy', pack.ah[0].wrapS === T.RepeatWrapping && pack.nr[3].wrapT === T.RepeatWrapping && pack.nr[0].minFilter === T.LinearMipmapLinearFilter
    && pack.ah[2].anisotropy === 8 && pack.splatMap.generateMipmaps === true && pack.ah[1].needsUpdate === true);
  check('누락 팩 → TypeError', throws(() => M.configureSplatTextures(T, null), TypeError) && throws(() => M.configureSplatTextures(T, { ah: [1], nr: [] }), TypeError));
}

/* ════════════════ 8. createTerrainSplatMaterial ════════════════ */
{
  const T = makeFakeTHREE();
  const pack = makePack();
  const mat = M.createTerrainSplatMaterial(T, { ah: pack.ah, nr: pack.nr, splatMap: pack.splatMap, heightSharp: 11, maskScale: 1 / 64 });
  check('재질 생성 · MeshStandardMaterial', mat.environment === undefined && mat.roughness === 1 && mat.metalness === 0 && mat.side === T.DoubleSide);
  check('envMapIntensity = wet_ground 등급 1.85', near(mat.envMapIntensity, 1.85) && mat.userData.dcSplat && mat.userData.dcSplat.module === M.MODULE_ID);
  const U = mat.userData.dcSplat.uniforms;
  check('uTile = 1/타일m', near(U.uTile.value.x, 1 / 2.2) && near(U.uTile.value.y, 1 / 2.6) && near(U.uTile.value.z, 1 / 1.8) && near(U.uTile.value.w, 1 / 1.6));
  check('높이 유니폼', U.uHeightSharp.value === 11 && U.uHeightContrast.value === 1.25 && U.uNrmScale.value === 1);
  check('마스크 유니폼', U.uUseSplatMap.value === 1 && U.tSplat.value === pack.splatMap && near(U.uMaskScale.value.x, 1 / 64) && U.uMaskOffset.value.x === 0);
  check('8샘플러 바인딩', U.tAh0.value === pack.ah[0] && U.tNr3.value === pack.nr[3] && U.tAh2.value === pack.ah[2]);
  check('웅덩이 유니폼', U.uPuddleRough.value === 0.055 && U.uPuddleMetal.value === 0.86 && U.uWetStrength.value === 1);
  check('antiScale (0.86, 0.84)', near(U.uAntiScale.value.x, 0.86) && near(U.uAntiScale.value.y, 0.84));
  check('재질 텍스처 encoding 설정됨', pack.ah[0].encoding === T.sRGBEncoding && pack.nr[0].encoding === T.LinearEncoding);

  // onBeforeCompile — WebGL2 렌더러
  const shader = { uniforms: {}, vertexShader: 'void main(){ #include <begin_vertex> }', fragmentShader: R147_FRAG_TEMPLATE };
  const renderer2 = { capabilities: { isWebGL2: true } };
  mat.onBeforeCompile(shader, renderer2);
  check('onBeforeCompile WebGL2 → patched · anti on', mat.userData.dcSplat.state.patched === true && mat.userData.dcSplat.state.patchedAntiTile === true);
  check('shader.uniforms 에 유니폼 주입', shader.uniforms.uTile === U.uTile && shader.uniforms.tAh0 === U.tAh0 && shader.uniforms.uHeightSharp === U.uHeightSharp);
  check('버텍스/프래그먼트 기록', shader.vertexShader.includes('vSplatPosW') && shader.fragmentShader.includes('#define SPLAT_ANTITILE 1') && shader.fragmentShader.includes('textureGrad('));
  check('webgl2 · 판석 rot off', mat.userData.dcSplat.state.patchedRotSlab === false && !shader.fragmentShader.includes('#define SPLAT_ROT_SLAB 1'));

  // WebGL1 렌더러 → textureGrad 없이 컴파일 가능해야
  const mat1 = M.createTerrainSplatMaterial(T, { ah: makePack().ah, nr: makePack().nr, antiTile: 'rot2' });
  const sh1 = { uniforms: {}, vertexShader: 'void main(){ #include <begin_vertex> }', fragmentShader: R147_FRAG_TEMPLATE };
  mat1.onBeforeCompile(sh1, { capabilities: { isWebGL2: false } });
  check('WebGL1 → antiTile 자동 비활성(define 없음)', mat1.userData.dcSplat.state.patched === true && mat1.userData.dcSplat.state.patchedAntiTile === false && !sh1.fragmentShader.includes('#define SPLAT_ANTITILE'));
  check('마스크 없음 → uUseSplatMap 0', mat1.userData.dcSplat.uniforms.uUseSplatMap.value === 0 && mat1.userData.dcSplat.uniforms.tSplat.value === null);

  // 캐시 키
  const k1 = mat.customProgramCacheKey();
  check('cache key 문자열', typeof k1 === 'string' && k1.startsWith('dc46-splat|a'));
  mat.userData.dcSplat.setAntiTile('off');
  check('setAntiTile(off) → 키 변경 · needsUpdate', mat.customProgramCacheKey() !== k1 && mat.needsUpdate === true && mat.customProgramCacheKey().startsWith('dc46-splat|n'));
  check('setAntiTile 잘못된 값 → RangeError', throws(() => mat.userData.dcSplat.setAntiTile('zzz'), RangeError));
  mat.userData.dcSplat.setAntiTile('rot2');

  // setTime / setSplatMap / setEnvIntensity
  check('setTime', mat.userData.dcSplat.setTime(2.5) === 2.5 && U.uSplatTime.value === 2.5 && mat.userData.dcSplat.setTime(NaN) === 0);
  check('setSplatMap(null) → 절차 폴백', mat.userData.dcSplat.setSplatMap(null) === false && U.uUseSplatMap.value === 0 && U.tSplat.value === null);
  check('setSplatMap(tex) 복원', mat.userData.dcSplat.setSplatMap(pack.splatMap) === true && U.uUseSplatMap.value === 1);
  check('setEnvIntensity 클램프', mat.userData.dcSplat.setEnvIntensity(9) === 4 && mat.envMapIntensity === 4);

  // 청크 누락 실패 → 원본 유지(fail-closed)
  const matBad = M.createTerrainSplatMaterial(T, { ah: makePack().ah, nr: makePack().nr });
  const shBad = { uniforms: {}, vertexShader: 'void main(){ #include <begin_vertex> }', fragmentShader: 'void main() {}' };
  matBad.onBeforeCompile(shBad, renderer2);
  check('청크 누락 → patched false · 원본 유지', matBad.userData.dcSplat.state.patched === false && shBad.fragmentShader === 'void main() {}' && /fragment:/.test(matBad.userData.dcSplat.state.compileError));

  // dispose
  const d1 = mat.userData.dcSplat.dispose();
  check('dispose: 재질만 해제(ownsTextures false)', d1.disposed === true && d1.materialDisposed === true && d1.texturesDisposed === 0 && mat.disposed === 1);
  const d2 = mat.userData.dcSplat.dispose();
  check('dispose 멱등', d2.alreadyDisposed === true && mat.disposed === 1);

  const T2 = makeFakeTHREE();
  const p2 = makePack();
  const matOwn = M.createTerrainSplatMaterial(T2, { ah: p2.ah, nr: p2.nr, splatMap: p2.splatMap, ownsTextures: true });
  const dOwn = M.disposeTerrainSplatMaterial(matOwn, true);
  check('ownsTextures → 텍스처 9장 dispose', dOwn.texturesDisposed === 9 && p2.ah[0].disposed === 1 && p2.nr[3].disposed === 1 && p2.splatMap.disposed === 1);
  check('dispose(null) → 안전', M.disposeTerrainSplatMaterial(null).disposed === false);

  // layers 배열 형태 · 옵션 검증
  const T3 = makeFakeTHREE(); const p3 = makePack();
  const mLayers = M.createTerrainSplatMaterial(T3, { layers: [0, 1, 2, 3].map((i) => ({ ah: p3.ah[i], nr: p3.nr[i] })) });
  check('layers[] 형태 허용', mLayers.userData.dcSplat.uniforms.tAh1.value === p3.ah[1] && mLayers.userData.dcSplat.uniforms.uUseSplatMap.value === 0);
  check('rotSlab true 옵션', M.createTerrainSplatMaterial(T3, { ah: p3.ah, nr: p3.nr, rotSlab: true }).userData.dcSplat.flags.rotSlab === true);
  check('envTier stone → 0.85', near(M.createTerrainSplatMaterial(T3, { ah: p3.ah, nr: p3.nr, envTier: 'stone' }).envMapIntensity, 0.85));
  check('envMapIntensity 명시', near(M.createTerrainSplatMaterial(T3, { ah: p3.ah, nr: p3.nr, envMapIntensity: 1.6 }).envMapIntensity, 1.6));

  check('검증: THREE 없음 → TypeError', throws(() => M.createTerrainSplatMaterial(null, {}), TypeError));
  check('검증: 텍스처 누락 → TypeError', throws(() => M.createTerrainSplatMaterial(T, { ah: [p3.ah[0]], nr: p3.nr }), TypeError));
  check('검증: heightSharp 7 → RangeError', throws(() => M.createTerrainSplatMaterial(T, { ah: p3.ah, nr: p3.nr, heightSharp: 7 }), RangeError));
  check('검증: heightSharp 13 → RangeError', throws(() => M.createTerrainSplatMaterial(T, { ah: p3.ah, nr: p3.nr, heightSharp: 13 }), RangeError));
  check('검증: heightContrast 9 → RangeError', throws(() => M.createTerrainSplatMaterial(T, { ah: p3.ah, nr: p3.nr, heightContrast: 9 }), RangeError));
  check('검증: antiTile 이상값 → RangeError', throws(() => M.createTerrainSplatMaterial(T, { ah: p3.ah, nr: p3.nr, antiTile: 'hex' }), RangeError));
  check('검증: tiles 길이 → RangeError', throws(() => M.createTerrainSplatMaterial(T, { ah: p3.ah, nr: p3.nr, tiles: [1, 2, 3] }), RangeError));
  check('검증: envMapIntensity 10 → RangeError', throws(() => M.createTerrainSplatMaterial(T, { ah: p3.ah, nr: p3.nr, envMapIntensity: 10 }), RangeError));
  check('검증: 알 수 없는 옵션 → TypeError', throws(() => M.createTerrainSplatMaterial(T, { ah: p3.ah, nr: p3.nr, bogus: 1 }), TypeError));
  check('검증: 옵션 없음 → TypeError', throws(() => M.createTerrainSplatMaterial(T), TypeError));
}

/* ════════════════ 9. IBL — 등급표 · 프리셋 · setupSceneIBL ════════════════ */
{
  check('IBL 큐브 크기 256 고정', M.IBL_CUBE_SIZE_R147 === 256);
  check('등급 키 9종', JSON.stringify(M.ENV_INTENSITY_KEYS) === JSON.stringify(['steel', 'gold', 'stone', 'wood', 'leather', 'skin', 'dirt', 'wet_ground', 'rust']));
  check('등급표 동결 · min<=value<=max', Object.isFrozen(M.ENV_INTENSITY_TIERS) && M.ENV_INTENSITY_KEYS.every((k) => {
    const t = M.ENV_INTENSITY_TIERS[k]; return Object.isFrozen(t) && t.min <= t.value && t.value <= t.max && t.min > 0;
  }));
  check('research 수치: steel 1.2~1.6 · gold 1.3~1.7 · stone 0.7~1.0 · wood 0.6~0.9', M.ENV_INTENSITY_TIERS.steel.min === 1.2 && M.ENV_INTENSITY_TIERS.steel.max === 1.6
    && M.ENV_INTENSITY_TIERS.gold.min === 1.3 && M.ENV_INTENSITY_TIERS.gold.max === 1.7
    && M.ENV_INTENSITY_TIERS.stone.min === 0.7 && M.ENV_INTENSITY_TIERS.stone.max === 1.0
    && M.ENV_INTENSITY_TIERS.wood.min === 0.6 && M.ENV_INTENSITY_TIERS.wood.max === 0.9);
  check('wet_ground 1.5~2.2 · leather 0.6~0.9 · skin 0.5~0.7 · rust 0.8~1.1', M.ENV_INTENSITY_TIERS.wet_ground.min === 1.5 && M.ENV_INTENSITY_TIERS.wet_ground.max === 2.2
    && M.ENV_INTENSITY_TIERS.leather.min === 0.6 && M.ENV_INTENSITY_TIERS.leather.max === 0.9
    && M.ENV_INTENSITY_TIERS.skin.min === 0.5 && M.ENV_INTENSITY_TIERS.skin.max === 0.7
    && M.ENV_INTENSITY_TIERS.rust.min === 0.8 && M.ENV_INTENSITY_TIERS.rust.max === 1.1);
  check('getEnvIntensity 기본값', near(M.getEnvIntensity('steel'), 1.40) && near(M.getEnvIntensity('wet_ground'), 1.85) && near(M.getEnvIntensity('stone'), 0.85));
  check('getEnvIntensity override 클램프(등급 범위)', near(M.getEnvIntensity('steel', 5), 1.6) && near(M.getEnvIntensity('steel', 0.1), 1.2) && near(M.getEnvIntensity('stone', 0.9), 0.9));
  check('getEnvIntensity NaN override → 기본값', near(M.getEnvIntensity('gold', NaN), 1.5));
  check('getEnvIntensity 미지 등급 fail-closed', M.getEnvIntensity('unknown') === 1.0 && near(M.getEnvIntensity('unknown', 9), 4) && near(M.getEnvIntensity(null, NaN), 1.0));

  check('tierForMaterialName 규칙', M.tierForMaterialName('steel_armor') === 'steel' && M.tierForMaterialName('gold_ring') === 'gold'
    && M.tierForMaterialName('ancientStone_stone') === 'stone' && M.tierForMaterialName('pineWood_pine') === 'wood'
    && M.tierForMaterialName('leather_brown') === 'leather' && M.tierForMaterialName('wet_puddle') === 'wet_ground'
    && M.tierForMaterialName('iron_rusty') === 'rust' && M.tierForMaterialName('') === null && M.tierForMaterialName(null) === null);

  // applyEnvMapTiers
  const mats = [
    { name: 'steel_sword', userData: {}, envMapIntensity: 0 },
    { name: 'mystery', userData: { envTier: 'gold' }, envMapIntensity: 0 },
    { name: 'ancientStone_wall', userData: {}, envMapIntensity: 0 },
    { name: 'plain_thing', userData: {}, envMapIntensity: 0 },
    { name: 'override_me', userData: {}, envMapIntensity: 0 },
    null,
  ];
  const rep = M.applyEnvMapTiers(mats, { tiers: { override_me: 'stone' }, override: undefined });
  check('applyEnvMapTiers 적용 4 · skip 2(미지 이름 + null)', rep.applied === 4 && rep.skipped === 2 && rep.errors.length === 0);
  check('등급별 값', near(mats[0].envMapIntensity, 1.40) && near(mats[1].envMapIntensity, 1.50) && near(mats[2].envMapIntensity, 0.85) && near(mats[4].envMapIntensity, 0.85));
  check('tiers map 무시된 plain_thing 유지(0)', mats[3].envMapIntensity === 0);
  check('byTier 집계', rep.byTier.steel === 1 && rep.byTier.gold === 1 && rep.byTier.stone === 2);
  const rep2 = M.applyEnvMapTiers(new Set([{ name: 'x', userData: {}, envMapIntensity: 0 }]), { defaultTier: 'wood' });
  check('Set + defaultTier', rep2.applied === 1 && rep2.byTier.wood === 1);
  const rep3 = M.applyEnvMapTiers([{ name: 'x', userData: {}, envMapIntensity: 0 }], { tierOf: () => { throw new Error('boom'); } });
  check('tierOf 예외 격리', rep3.applied === 0 && rep3.skipped === 1 && rep3.errors.length === 1);
  check('applyEnvMapTiers(null) 안전', M.applyEnvMapTiers(null).applied === 0);

  // 프리셋
  check('프리셋 3종', JSON.stringify(M.IBL_PRESET_KEYS) === JSON.stringify(['field', 'dungeon', 'studio']) && Object.isFrozen(M.IBL_PRESETS));
  check('field 프리셋 — research 패널 6장 · bg 0x060d13 · sigma 0.04', M.IBL_PRESETS.field.panels.length === 6 && M.IBL_PRESETS.field.bg === 0x060d13 && M.IBL_PRESETS.field.sigma === 0.04);
  check('field 첫 패널 = 달빛 틈 0x9fc4ff ×1.55', M.IBL_PRESETS.field.panels[0].color === 0x9fc4ff && M.IBL_PRESETS.field.panels[0].intensity === 1.55
    && M.IBL_PRESETS.field.panels[0].pos[0] === -4.5 && M.IBL_PRESETS.field.panels[0].pos[1] === 6.6);
  check('모든 프리셋 패널 유효', M.IBL_PRESET_KEYS.every((k) => M.IBL_PRESETS[k].panels.length >= 4 && M.IBL_PRESETS[k].panels.every((p) => Number.isFinite(p.color) && p.intensity > 0 && p.w > 0 && p.h > 0 && p.pos.length === 3)));
}

/* ════════════════ 10. createEnvPanelScene · bakePanelEnv · setupSceneIBL ════════════════ */
{
  const T = makeFakeTHREE();
  const ps = M.createEnvPanelScene(T, 'field');
  check('패널 씬: scene · 6장 · 배경색', ps.panels === 6 && ps.scene instanceof T.Scene && ps.scene.children.length === 6 && ps.scene.background.hex === 0x060d13);
  check('패널 색 = color×intensity', near(ps.scene.children[0].material.color.r, (0x9f / 255) * 1.55) && ps.scene.children[0].lookedAt[0] === 0);
  check('바닥 패널 lookAt 지정', JSON.stringify(ps.scene.children[5].lookedAt) === JSON.stringify([0, 0, 0]));
  check('패널 double side', ps.scene.children[0].material.side === T.DoubleSide);
  const pd = ps.dispose();
  check('패널 씬 dispose — 지오 6 · 재질 6', pd.disposed === true && pd.geometries === 6 && pd.materials === 6 && ps.scene.children[0].geometry.disposed === 1 && ps.scene.children[0].material.disposed === 1);
  check('패널 씬 dispose 멱등', ps.dispose().alreadyDisposed === true && ps.scene.children[0].geometry.disposed === 1);
  check('알 수 없는 프리셋 → RangeError', throws(() => M.createEnvPanelScene(T, 'moon'), RangeError));
  check('형식 오류 → TypeError', throws(() => M.createEnvPanelScene(T, {}), TypeError) && throws(() => M.createEnvPanelScene(T, null), TypeError));
  check('커스텀 패널 허용', M.createEnvPanelScene(T, { bg: 0x000000, panels: [{ color: 0xffffff, intensity: 1, w: 2, h: 2, pos: [0, 3, 0], look: null }] }).panels === 1);

  // bakePanelEnv
  const Tb = makeFakeTHREE();
  const rt = M.bakePanelEnv(Tb, { fake: true }, 'dungeon');
  check('bakePanelEnv rt 반환 · PMREM.fromScene(sigma 0.04) · dispose', rt.width === 768 && rt.height === 1024 && Tb.log.pmrem.fromScene === 1 && Tb.log.rts.length === 1);
  check('패널 씬 정리됨(지오 5장 dispose)', Tb.log.geos.every((g) => g.disposed === 1) && Tb.log.mats.every((m) => m.disposed === 1));
  check('bakePanelEnv sigma 클램프', (() => { const T2 = makeFakeTHREE(); M.bakePanelEnv(T2, {}, 'field', 99); return T2.log.rts.length === 1; })());
  check('bakePanelEnv: THREE 없음 TypeError', throws(() => M.bakePanelEnv(null, {}, 'field'), TypeError));

  // setupSceneIBL 기본
  const Ti = makeFakeTHREE();
  const scene = new Ti.Scene();
  const rtx = M.setupSceneIBL(Ti, { renderer: true }, scene, { preset: 'field' });
  check('setupSceneIBL: environment 연결', scene.environment === rtx.texture && rtx.texture === Ti.log.rts[0].texture && Ti.log.rts[0].width === 768);
  const st0 = rtx.stats();
  check('stats: preset field · sigma 0.04 · bakeCount 1 · attached', st0.preset === 'field' && st0.sigma === 0.04 && st0.bakeCount === 1 && st0.textureAttached === true && st0.cubeSize === 256 && st0.mode === 'panels');
  check('이전 environment 기록(null)', st0.prevEnvironmentWasNull === true);

  // setTiers
  const tm = [{ name: 'steel_blade', userData: {}, envMapIntensity: 0 }, { name: 'fungus', userData: {}, envMapIntensity: 0 }];
  const tr = rtx.setTiers(tm, { defaultTier: 'wood' });
  check('handle.setTiers', tr.applied === 2 && near(tm[0].envMapIntensity, 1.40) && near(tm[1].envMapIntensity, 0.75) && rtx.stats().tiers.applied === 2);

  // rebake — 성공
  const oldRt = Ti.log.rts[0];
  const st1 = rtx.rebake('dungeon');
  check('rebake dungeon: 새 rt · 이전 rt dispose · 교체', st1.preset === 'dungeon' && st1.bakeCount === 2 && oldRt.disposed === 1 && scene.environment === Ti.log.rts[1].texture && Ti.log.rts[1].disposed === 0);
  // rebake — 알 수 없는 프리셋 → 기존 유지
  check('rebake 잘못된 프리셋 RangeError', throws(() => rtx.rebake({ preset: 'space' }), RangeError));
  check('실패 후 기존 환경/rt 유지', scene.environment === Ti.log.rts[1].texture && rtx.stats().preset === 'dungeon' && rtx.stats().bakeCount === 2);
  // rebake — bake 중 예외 → 기존 유지
  Ti.PMREMGenerator.failNext = true;
  check('bake 예외 전파', throws(() => rtx.rebake({ preset: 'studio' }), Error, 'boom'));
  check('예외 후 기존 환경 유지(fail-closed)', scene.environment === Ti.log.rts[1].texture && rtx.stats().preset === 'dungeon' && rtx.stats().bakeCount === 2 && rtx.stats().sigma === 0.04);

  // dispose — environment 복원 + rt dispose + 멱등
  const dd = rtx.dispose();
  check('dispose: rt dispose · environment null 복원', dd.disposed === true && dd.alreadyDisposed === false && dd.rtDisposed === true && dd.environmentRestored === true
    && Ti.log.rts[1].disposed === 1 && scene.environment === null);
  check('dispose 멱등(rt 중복 dispose 없음)', rtx.dispose().alreadyDisposed === true && Ti.log.rts[1].disposed === 1);
  check('dispose 후 stats.disposed', rtx.stats().disposed === true && rtx.stats().textureAttached === false);
  check('dispose 후 rebake → null', rtx.rebake('field') === null);

  // 이전 environment 가 있던 씬 — 복원 확인
  const scene2 = new Ti.Scene();
  const sentinel = { isSentinelEnv: true };
  scene2.environment = sentinel;
  const h2 = M.setupSceneIBL(Ti, { renderer: true }, scene2, { preset: 'studio' });
  check('기존 environment 위에 덮음', scene2.environment !== sentinel && h2.stats().prevEnvironmentWasNull === false && h2.stats().preset === 'studio' && h2.stats().sigma === 0.035);
  h2.dispose();
  check('dispose 시 기존 environment 복원', scene2.environment === sentinel);

  // applyTiers 옵션 한 번에
  const scene3 = new Ti.Scene();
  const mats3 = [{ name: 'gold_cup', userData: {}, envMapIntensity: 0 }];
  const h3 = M.setupSceneIBL(Ti, { renderer: true }, scene3, { preset: 'field', applyTiers: mats3 });
  check('setupSceneIBL applyTiers', near(mats3[0].envMapIntensity, 1.50) && h3.stats().tiers.applied === 1);
  h3.dispose();

  // HDRI 경로
  const scene4 = new Ti.Scene();
  const hdr = { isTexture: true, disposed: 0, dispose() { this.disposed += 1; } };
  const h4 = M.setupSceneIBL(Ti, { renderer: true }, scene4, { hdrTexture: hdr, disposeHdr: true });
  check('HDRI: fromEquirectangular · compileEquirectangularShader · 원본 dispose', Ti.log.pmrem.fromEquirect === 1 && Ti.log.pmrem.compiledEquirect === 1 && hdr.disposed === 1 && h4.stats().mode === 'hdr');
  h4.dispose();

  check('setupSceneIBL 검증: THREE 없음', throws(() => M.setupSceneIBL(null, {}, {}, {}), TypeError));
  check('setupSceneIBL 검증: renderer/scene 없음', throws(() => M.setupSceneIBL(Ti, null, {}, {}), TypeError) && throws(() => M.setupSceneIBL(Ti, {}, null, {}), TypeError));
  check('setupSceneIBL 검증: 알 수 없는 프리셋', throws(() => M.setupSceneIBL(Ti, {}, new Ti.Scene(), { preset: 'zzz' }), RangeError));
  check('setupSceneIBL 검증: 알 수 없는 옵션', throws(() => M.setupSceneIBL(Ti, {}, new Ti.Scene(), { foo: 1 }), TypeError));
}

/* ════════════════ 11. 블롭 섀도 — 순수 함수 ════════════════ */
{
  check('프로파일 r=0 → 0.88', near(M.blobAlphaAtRadius(0), 0.88));
  check('프로파일 r=0.55 → 0.48', near(M.blobAlphaAtRadius(0.55), 0.48, 1e-9));
  check('프로파일 r=0.275 → 0.68 (선형)', near(M.blobAlphaAtRadius(0.275), 0.68, 1e-9));
  check('프로파일 r=0.775 → 0.24', near(M.blobAlphaAtRadius(0.775), 0.24, 1e-9));
  check('프로파일 r=1 → 0', near(M.blobAlphaAtRadius(1), 0, 1e-9));
  check('프로파일 범위 밖 클램프', near(M.blobAlphaAtRadius(-2), 0.88) && near(M.blobAlphaAtRadius(3), 0));
  check('프로파일 NaN → 0', M.blobAlphaAtRadius(NaN) === 0);
  check('프로파일 단조 감소', (() => { let prev = 1; for (let i = 0; i <= 20; i += 1) { const a = M.blobAlphaAtRadius(i / 20); if (a > prev + 1e-12) return false; prev = a; } return true; })());

  const D = M.BLOB_DEFAULTS;
  check('블롭 기본값(64 · 1.25 · 0.65 · 0.012)', D.max === 64 && D.widthFactor === 1.25 && D.opacity === 0.65 && D.yOffset === 0.012 && D.jumpScale === 0.4 && D.jumpOpacityDecay === 0.5 && D.minOpacityFactor === 0.15);
  check('블롭 기본값 동결', Object.isFrozen(D));

  const e0 = M.computeBlobEntry({ x: 2, z: -1 });
  check('기본 액터: y=0.012 · scale 1.25 · opacity 0.65', e0.visible && e0.x === 2 && e0.z === -1 && near(e0.y, 0.012) && near(e0.scale, 1.25) && near(e0.opacity, 0.65) && e0.height === 0);
  const e1 = M.computeBlobEntry({ x: 0, z: 0, height: 1, groundY: 0.5 });
  check('h=1: scale 1.25×1.4=1.75 · opacity 0.325 · y=0.512', near(e1.scale, 1.75) && near(e1.opacity, 0.65 * 0.5) && near(e1.y, 0.512));
  const e2 = M.computeBlobEntry({ x: 0, z: 0, height: 2 });
  check('h=2: scale 1.25×1.8=2.25 · opacity 0.65×0.15', near(e2.scale, 2.25) && near(e2.opacity, 0.65 * 0.15));
  const eBig = M.computeBlobEntry({ x: 0, z: 0, height: 50 });
  check('h=50 → 하한 0.15 유지 · opacity 유한', near(eBig.opacity, 0.65 * 0.15) && near(eBig.scale, 1.25 * (1 + 50 * 0.4)));
  const eW = M.computeBlobEntry({ x: 0, z: 0, width: 1.6 });
  check('width 1.6 → scale 2.0', near(eW.scale, 1.6 * 1.25));
  check('radius → 지름', near(M.computeBlobEntry({ x: 0, z: 0, radius: 0.5 }).scale, 1.0 * 1.25) && near(M.computeBlobEntry({ x: 0, z: 0, size: 2 }).scale, 2.5));
  check('투명도 0 → visible false', M.computeBlobEntry({ x: 0, z: 0, opacity: 0 }).visible === false);
  check('visible:false / hidden → 제외', M.computeBlobEntry({ x: 0, z: 0, visible: false }).visible === false && M.computeBlobEntry({ x: 0, z: 0, hidden: true }).visible === false && M.computeBlobEntry(null).visible === false);
  const eNan = M.computeBlobEntry({ x: NaN, z: Infinity, height: -4, width: 'x', opacity: 5, groundY: 'q' });
  check('fail-closed NaN/음수/문자열', eNan.visible === true && eNan.x === 0 && eNan.z === 0 && eNan.height === 0 && near(eNan.scale, 1.25) && near(eNan.opacity, 1) && near(eNan.y, 0.012));
  const eOpt = M.computeBlobEntry({ x: 0, z: 0, height: 1 }, { widthFactor: 1.3, opacity: 0.6, yOffset: 0.02, jumpScale: 0.4, jumpOpacityDecay: 0.5, minOpacityFactor: 0.15, baseWidth: 1, dark: 1, renderOrder: 2, max: 64, name: 'x' });
  check('옵션 반영: widthFactor 1.3 · opacity 0.6 · yOffset 0.02', near(eOpt.scale, 1.3 * 1.4) && near(eOpt.opacity, 0.3) && near(eOpt.y, 0.02));
  const eRad = M.computeBlobEntry({ x: 0, z: 0, radius: 1.2, jump: 0.5 });
  check('radius + jump 별칭', near(eRad.scale, 2.4 * 1.25 * (1 + 0.5 * 0.4)) && near(eRad.opacity, 0.65 * 0.75));

  // 행렬
  const arr = new Float32Array(32);
  check('행렬 쓰기 idx 1', M.writeBlobInstanceMatrix(arr, 1, 3, 0.5, -2, 2.5) === true);
  const o = 16;
  check('행렬 값 diag(s,1,s)+이동', arr[o] === 2.5 && arr[o + 5] === 1 && arr[o + 10] === 2.5 && arr[o + 12] === 3 && arr[o + 13] === 0.5 && arr[o + 14] === -2 && arr[o + 15] === 1
    && arr[o + 1] === 0 && arr[o + 4] === 0 && arr[o + 8] === 0 && arr[o + 9] === 0);
  check('행렬 idx 0 기록', M.writeBlobInstanceMatrix(arr, 0, -1, 0.012, 4, 1.25) === true && arr[0] === 1.25 && arr[12] === -1 && near(arr[13], 0.012) && arr[14] === 4);
  check('행렬 범위 밖 → false', M.writeBlobInstanceMatrix(arr, 2, 0, 0, 0, 1) === false && M.writeBlobInstanceMatrix(null, 0, 0, 0, 0, 1) === false && M.writeBlobInstanceMatrix(arr, -1, 0, 0, 0, 1) === false);
  const arr2 = new Float32Array(16);
  M.writeBlobInstanceMatrix(arr2, 0, NaN, undefined, 'z', NaN);
  check('행렬 fail-closed', arr2[0] === 0 && Number.isFinite(arr2[12]) && arr2[13] === 0 && arr2[15] === 1);

  // normalizeBlobOptions
  const nb = M.normalizeBlobOptions({ max: 999, opacity: 5, widthFactor: 0.1, yOffset: -1, jumpScale: 9, minOpacityFactor: 3, dark: -2, renderOrder: 999, name: '' });
  check('옵션 클램프', nb.max === 256 && nb.opacity === 1 && nb.widthFactor === 0.5 && nb.yOffset === 0 && nb.jumpScale === 1.5 && nb.minOpacityFactor === 1 && nb.dark === 0 && nb.renderOrder === 100 && nb.name === D.name);
  check('옵션 NaN → 기본', (() => { const d = M.normalizeBlobOptions({ max: NaN, opacity: 'x' }); return d.max === 64 && d.opacity === 0.65; })());
  check('BLOB_PROFILE · 셰이더 상수 일치', M.BLOB_PROFILE.inner === 0.88 && M.BLOB_PROFILE.mid === 0.48 && M.BLOB_PROFILE.midRadius === 0.55
    && M.BLOB_FRAGMENT_SHADER.includes('mix( 0.88, 0.48, r / 0.55 )') && M.BLOB_FRAGMENT_SHADER.includes('mix( 0.48, 0.0, ( r - 0.55 ) / 0.45 )'));
  check('셰이더: aOpacity · instanceMatrix · discard · gl_FragColor', M.BLOB_VERTEX_SHADER.includes('attribute float aOpacity') && M.BLOB_VERTEX_SHADER.includes('instanceMatrix * vec4( position, 1.0 )')
    && M.BLOB_FRAGMENT_SHADER.includes('aOpacity') === false && M.BLOB_FRAGMENT_SHADER.includes('if ( a < 0.004 ) discard') && M.BLOB_FRAGMENT_SHADER.includes('gl_FragColor = vec4( 0.0, 0.0, 0.0, a )') && M.BLOB_FRAGMENT_SHADER.includes('uDark'));
}

/* ════════════════ 12. createBlobShadowPool ════════════════ */
{
  const T = makeFakeTHREE();
  const scene = new T.Scene();
  const pool = M.createBlobShadowPool(T, { scene, max: 64 });
  const mesh = pool.mesh;
  check('풀: InstancedMesh 1개 · max 64', mesh instanceof T.InstancedMesh && pool.max === 64 && mesh.count === 0 && scene.children.length === 1 && mesh.parent === scene);
  check('지오메트리 XZ 회전(-π/2) · aOpacity 인스턴스 속성', near(mesh.geometry.rotX, -Math.PI / 2) && mesh.geometry.attrs.aOpacity instanceof T.InstancedBufferAttribute
    && mesh.geometry.attrs.aOpacity.array.length === 64 && mesh.geometry.attrs.aOpacity.usage === T.DynamicDrawUsage);
  check('재질: transparent · depthWrite false · depthTest true · ShaderMaterial', mesh.material.transparent === true && mesh.material.depthWrite === false && mesh.material.depthTest === true && mesh.material.uniforms.uDark.value === 1);
  check('frustumCulled false · renderOrder 2 · DynamicDrawUsage', mesh.frustumCulled === false && mesh.renderOrder === 2 && mesh.instanceMatrix.usage === T.DynamicDrawUsage);
  check('1드로우콜 구조(stats.drawObjects=1)', pool.stats().drawObjects === 1 && pool.stats().max === 64 && pool.stats().count === 0);

  // update 64명
  const actors = [];
  for (let i = 0; i < 64; i += 1) actors.push({ x: (i % 8) * 1.5 - 5, z: Math.floor(i / 8) * 1.5 - 5, width: 1.0, height: (i % 5) * 0.5, groundY: 0 });
  const r1 = pool.update(actors);
  const im = mesh.instanceMatrix.array; const op = mesh.geometry.attrs.aOpacity.array;
  check('update 64 → count 64 · dropped 0', r1.count === 64 && r1.dropped === 0 && r1.total === 64 && mesh.count === 64 && pool.stats().peak === 64);
  check('needsUpdate 플래그', mesh.instanceMatrix.needsUpdate === true && mesh.geometry.attrs.aOpacity.needsUpdate === true);
  check('인스턴스 0 행렬/투명도', near(im[0], 1.25) && near(im[12], -5) && near(im[13], 0.012) && near(im[14], -5) && near(op[0], 0.65));
  // i=1 → height 0.5: scale 1.25*1.2=1.5, op 0.65*0.75=0.4875
  check('인스턴스 1 점프 0.5', near(im[16], 1.5) && near(im[16 + 12], -3.5) && near(op[1], 0.65 * 0.75));
  // i=4 → height 2.0: scale 2.25, op 0.65*0.15
  check('인스턴스 4 점프 2.0', near(im[4 * 16], 2.25) && near(op[4], 0.65 * 0.15));

  // 70명 → 상한 64
  const many = []; for (let i = 0; i < 70; i += 1) many.push({ x: i, z: 0 });
  const r2 = pool.update(many);
  check('70명 → 상한 64 · dropped 6', r2.count === 64 && r2.dropped === 6 && mesh.count === 64 && pool.stats().peak === 64);

  // 숨김 액터 건너뛰기
  const mixed = [{ x: 1, z: 1, visible: false }, { x: 2, z: 2 }, { x: 3, z: 3, hidden: true }, { x: 4, z: 4 }];
  const r3 = pool.update(mixed);
  check('숨김 2명 제외 → count 2', r3.count === 2 && mesh.count === 2 && near(im[16 + 12], 4) && near(op[1], 0.65));

  check('비배열 actors → count 0', pool.update(null).count === 0 && mesh.count === 0 && pool.update('abc').count === 0);
  check('clear → 0', pool.update(actors).count === 64 && pool.clear() === 0 && mesh.count === 0);
  check('setDark 클램프', pool.setDark(5) === 2 && mesh.material.uniforms.uDark.value === 2 && pool.setDark(NaN) === 1);
  check('setVisible', pool.setVisible(false) === false && mesh.visible === false && pool.setVisible(true) === true);

  // dispose
  const d = pool.dispose();
  check('dispose: 부모에서 제거 · 지오/재질 해제 · count 0', d.disposed === true && d.alreadyDisposed === false && d.removedFromParent === true && d.geometryDisposed && d.materialDisposed
    && scene.children.length === 0 && mesh.geometry.disposed === 1 && mesh.material.disposed === 1 && mesh.count === 0);
  check('dispose 멱등', pool.dispose().alreadyDisposed === true && mesh.geometry.disposed === 1 && mesh.material.disposed === 1);
  check('dispose 후 update → disposed', pool.update(actors).disposed === true && pool.count === 0 && pool.dispose().disposed === true);

  // parent 옵션 + 검증
  const T2 = makeFakeTHREE();
  const grp = new T2.Scene();
  const p2 = M.createBlobShadowPool(T2, { parent: grp, max: 8 });
  check('parent 옵션 · max 8', grp.children.length === 1 && p2.max === 8 && p2.mesh.instanceMatrix.array.length === 8 * 16);
  check('검증: max 0/300/1.5 → RangeError', throws(() => M.createBlobShadowPool(T2, { max: 0 }), RangeError) && throws(() => M.createBlobShadowPool(T2, { max: 300 }), RangeError) && throws(() => M.createBlobShadowPool(T2, { max: 1.5 }), RangeError));
  check('검증: opacity 2 · widthFactor 0.5 → RangeError', throws(() => M.createBlobShadowPool(T2, { opacity: 2 }), RangeError) && throws(() => M.createBlobShadowPool(T2, { widthFactor: 0.5 }), RangeError));
  check('검증: 알 수 없는 옵션 → TypeError', throws(() => M.createBlobShadowPool(T2, { blob: 1 }), TypeError));
  check('검증: THREE 없음 → TypeError', throws(() => M.createBlobShadowPool(null, {}), TypeError));
}

const hdrPanelRegression = (() => {
const extraTests=[];
const ok=(v,n)=>{if(!v)extraTests.push(n);};
const Ti=makeFakeTHREE();
const scene=new Ti.Scene();
const hdr={dispose(){this.disposed=true;}};
const h=M.setupSceneIBL(Ti,{},scene,{hdrTexture:hdr,disposeHdr:true});
const first=scene.environment;
let rejected=false;try{h.rebake({sigma:.2});}catch{rejected=true;}
ok(rejected&&scene.environment===first&&Ti.log.pmrem.fromEquirect===1,'no reuse of released HDR');
h.rebake('studio');
ok(Ti.log.pmrem.fromScene===1&&scene.environment!==first,'panel mode uses panel bake after HDR');
ok(h.preset==='studio'&&h.stats().preset==='studio'&&h.stats().mode==='panels','public preset and real mode agree');
h.rebake({sigma:.3});
ok(Ti.log.pmrem.fromScene===2&&Ti.log.pmrem.fromEquirect===1,'panel mode persists on sigma rebake');
return extraTests;
})();
check('HDR source lifecycle / preset consistency (4 cases)', hdrPanelRegression.length === 0);
if (hdrPanelRegression.length) console.log(hdrPanelRegression);

/* ════════════════ 결과 ════════════════ */
console.log((fail === 0 ? 'PASS ' : 'FAIL ') + pass + '/' + (pass + fail) + (fail ? ' (' + fail + ' failed)' : ''));
process.exit(fail === 0 ? 0 : 1);
