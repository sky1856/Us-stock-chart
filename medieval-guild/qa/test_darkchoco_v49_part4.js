// test_darkchoco_v49_part4.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 4탄 「던전 포그-오브-워 · 전투 지면 데칼 풀 · 군집 회피 스티어링」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part4.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require) · 모듈 규격 · 설명 핸들 동결
//  · ① FogOfWarV49 — fogVisionFalloff · composeFogLight · boxBlur2D(브루트포스 대조) · 옵션 fail-closed ·
//       createFogOfWar 실 r147(DataTexture RGBA 128² · 행=res−1−iz 규약 · 탐험 누적 반음영 · 현재 시야 1 · 미탐험 0 ·
//       블러 경계 완화 · revealAt · reset · getStateAt/isExplored · 미니맵 비트맵 3색·revision·row-flip DataTexture · dispose)
//  · ② CombatGroundDecalsV49 — decalAlphaAt/decalScaleAt(15초 유지 → 3·4초 페이드) · 절차 텍스처 3종(결정론·색 서명·커버리지) ·
//       옵션 fail-closed · InstancedMesh 1드로우콜 128슬롯 링버퍼 · stamp/링랩/덮어쓰기 · 15초 유지·페이드 타임라인 · seek·update 클램프 ·
//       clear · dispose(텍스처 3장·부모 분리·멱등)
//  · ③ CrowdRVO2DV49 — 옵션 fail-closed · add/remove/set · 단독 목표 도달(도착 감속) · 두 요원 헤드온 교차 비충돌 ·
//       초기 겹침 분리 반발 · 경계 클램프 · 44마리 몰림 OFF(전원 겹침) vs ON(겹침 0 · 거리비 ≥ 0.98 · 목표 반경 2.8m 팩) ·
//       결정론(비트 일치) · step Zero-alloc(소스 검사) · 50마리 평균 < 0.1ms/step · dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  FOG_DEFAULTS, FOG_RANGES, FOG_MINIMAP_COLORS, FOG_SHADER_SOURCES, FOG_VERTEX_SHADER, FOG_FRAGMENT_SHADER,
  fogVisionFalloff, composeFogLight, boxBlur2D, normalizeFogOptions, createFogOfWar, FogOfWarV49,
  DECAL_TYPES, DECAL_TYPE_IDS, DECAL_CAP, DECAL_LIFT, DECAL_DEFAULTS, DECAL_RANGES, DECAL_GROW_TIME,
  DECAL_SHADER_SOURCES, DECAL_VERTEX_SHADER, DECAL_FRAGMENT_SHADER,
  decalAlphaAt, decalScaleAt, generateDecalTextureData, normalizeDecalOptions, createCombatGroundDecals, CombatGroundDecalsV49,
  CROWD_DEFAULTS, CROWD_RANGES, normalizeCrowdOptions, createCrowdRVO, CrowdRVO2DV49,
} from '../src/dungeon/darkchoco_fogofwar_decals_rvo_v49.js';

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

const SRC = readFileSync(new URL('../src/dungeon/darkchoco_fogofwar_decals_rvo_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('module id/version', MODULE_ID === 'darkchoco_fogofwar_decals_rvo_v49' && MODULE_VERSION === '49.0.0');
check('default export carries all three builders', V49 && V49.createFogOfWar === createFogOfWar
  && V49.createCombatGroundDecals === createCombatGroundDecals && V49.createCrowdRVO === createCrowdRVO
  && V49.boxBlur2D === boxBlur2D && V49.generateDecalTextureData === generateDecalTextureData && V49.decalAlphaAt === decalAlphaAt);
check('brief name handles exist & wired', ['FogOfWarV49', 'CombatGroundDecalsV49', 'CrowdRVO2DV49'].every((k) => V49[k] && Object.isFrozen(V49[k]) && typeof V49[k].create === 'function'));
check('FogOfWarV49 handle', FogOfWarV49.id === 'FogOfWarV49' && FogOfWarV49.create === createFogOfWar && FogOfWarV49.defaults === FOG_DEFAULTS && FogOfWarV49.shaderSources === FOG_SHADER_SOURCES);
check('CombatGroundDecalsV49 handle', CombatGroundDecalsV49.id === 'CombatGroundDecalsV49' && CombatGroundDecalsV49.create === createCombatGroundDecals && CombatGroundDecalsV49.types === DECAL_TYPES);
check('CrowdRVO2DV49 handle', CrowdRVO2DV49.id === 'CrowdRVO2DV49' && CrowdRVO2DV49.create === createCrowdRVO && CrowdRVO2DV49.defaults === CROWD_DEFAULTS);
check('constants deeply frozen', isFrozenDeep(FOG_DEFAULTS) && isFrozenDeep(FOG_MINIMAP_COLORS) && isFrozenDeep(DECAL_DEFAULTS)
  && isFrozenDeep(DECAL_TYPE_IDS) && isFrozenDeep(CROWD_DEFAULTS) && isFrozenDeep(CROWD_RANGES) && isFrozenDeep(FOG_SHADER_SOURCES));
check('DECAL_TYPES exact & ids aligned', JSON.stringify(DECAL_TYPES) === JSON.stringify(['blood', 'scorch', 'frost'])
  && DECAL_TYPES.every((k, i) => DECAL_TYPE_IDS[k] === i));
check('every decal type holds 15s then fades', DECAL_TYPES.every((k) => DECAL_DEFAULTS[k].hold === 15 && DECAL_DEFAULTS[k].fade >= 2.5 && DECAL_DEFAULTS[k].fade <= 4.5));
check('DECAL_CAP 128', DECAL_CAP === 128 && DECAL_RANGES.capacity[0] === 16 && DECAL_RANGES.capacity[1] === 256);

/* ════════════════════ 2. ① 순수 함수 (감쇠 · 밝기 · 박스 블러) ════════════════════ */
check('falloff: center 1', fogVisionFalloff(0, 10, 0.35) === 1);
check('falloff: inner plateau 1', fogVisionFalloff(6.4, 10, 0.35) === 1 && fogVisionFalloff(6.5, 10, 0.35) === 1);
check('falloff: radius or beyond 0', fogVisionFalloff(10, 10, 0.35) === 0 && fogVisionFalloff(10.0001, 10, 0.35) === 0 && fogVisionFalloff(99, 10, 0.35) === 0);
const midR = 10 - 0.35 * 10 * 0.5; // inner 와 radius 의 정확한 중점
check('falloff: smooth midpoint 0.5', near(fogVisionFalloff(midR, 10, 0.35), 0.5, 1e-9));
let monoOk = true; let prevF = 2;
for (let d = 0; d <= 10.5; d += 0.1) { const f = fogVisionFalloff(d, 10, 0.35); if (f > prevF + 1e-12 || f < 0 || f > 1) monoOk = false; prevF = f; }
check('falloff: monotonic decreasing · [0,1]', monoOk);
check('falloff: softness 0 cliff', fogVisionFalloff(9.999, 10, 0) === 1 && fogVisionFalloff(10, 10, 0) === 0);
check('falloff: invalid → 0', fogVisionFalloff(NaN, 10, 0.3) === 0 && fogVisionFalloff(-1, 10, 0.3) === 0 && fogVisionFalloff(1, 0, 0.3) === 0 && fogVisionFalloff(1, Infinity, 0.3) === 0);

check('light: unexplored 0', composeFogLight(0, 0, 0.5) === 0);
check('light: explored half shade', composeFogLight(1, 0, 0.5) === 0.5 && composeFogLight(0.8, 0, 0.5) === 0.4);
check('light: visible 1 wins', composeFogLight(1, 1, 0.5) === 1 && composeFogLight(0.2, 0.9, 0.5) === 0.9);
check('light: clamps garbage', composeFogLight(2, -1, 0.5) === 0.5 && composeFogLight(NaN, NaN, 0.5) === 0 && composeFogLight(1, 0, 5) === 1);

{
  // boxBlur2D — 브루트포스 참조 구현과 일치 · 상수 보존 · radius 0 복사
  const res = 9;
  const src = new Float32Array(res * res);
  for (let i = 0; i < res * res; i += 1) src[i] = (i % 4 === 0 ? 1 : 0) + (i % 7) * 0.05;
  const tmp = new Float32Array(res * res);
  const out = new Float32Array(res * res);
  let refMax = 0;
  for (const r of [1, 2, 4]) {
    boxBlur2D(src, res, r, tmp, out);
    let maxDiff = 0;
    for (let iz = 0; iz < res; iz += 1) for (let ix = 0; ix < res; ix += 1) {
      let s = 0; let cnt = 0;
      for (let k = -r; k <= r; k += 1) {
        const cz = Math.min(res - 1, Math.max(0, iz + k));
        for (let q = -r; q <= r; q += 1) {
          const cx = Math.min(res - 1, Math.max(0, ix + q));
          s += src[cz * res + cx]; cnt += 1;
        }
      }
      maxDiff = Math.max(maxDiff, Math.abs(out[iz * res + ix] - s / cnt));
    }
    if (maxDiff > refMax) refMax = maxDiff;
  }
  check('boxBlur2D: separable == brute-force reference (r=1,2,4)', refMax < 1e-5);
  const constSrc = new Float32Array(res * res).fill(0.37);
  boxBlur2D(constSrc, res, 2, tmp, out);
  check('boxBlur2D: constant preserved at edges', out.every((v) => near(v, 0.37, 1e-6)));
  const copyOut = new Float32Array(res * res);
  boxBlur2D(src, res, 0, tmp, copyOut);
  check('boxBlur2D: radius 0 copies', copyOut.every((v, i) => v === src[i]));
  // 임펄스 확산 — 중심 1 이웃 반경 2 박스 전체가 1/25
  const imp = new Float32Array(res * res); imp[Math.floor(res / 2) * res + Math.floor(res / 2)] = 1;
  boxBlur2D(imp, res, 2, tmp, out);
  check('boxBlur2D: impulse spreads 5×5 box', near(out[Math.floor(res / 2) * res + Math.floor(res / 2)], 1 / 25, 1e-6)
    && near(out[Math.floor(res / 2) * res + Math.floor(res / 2) + 2], 1 / 25, 1e-6)
    && out[Math.floor(res / 2) * res + Math.floor(res / 2) + 3] === 0);
}

/* ════════════════════ 3. ① FOG 옵션 fail-closed ════════════════════ */
const fg0 = normalizeFogOptions();
check('fog defaults', fg0.resolution === 128 && fg0.worldSize === 60 && fg0.visionRadius === 9 && fg0.exploredShade === 0.5
  && fg0.blurRadius === 2 && fg0.edgeSoftness === 0.35 && fg0.minimapSize === 64 && fg0.opacity === 0.96
  && fg0.center[0] === 0 && fg0.center[1] === 0 && fg0.fogColor === '#04060c' && fg0.shadeColor === '#1b2436' && fg0.parent === null);
throwsType(() => normalizeFogOptions(null), TypeError, 'fog: null opts → TypeError');
throwsType(() => normalizeFogOptions([]), TypeError, 'fog: array opts → TypeError');
throwsType(() => normalizeFogOptions({ bogus: 1 }), TypeError, 'fog: unknown option → TypeError');
throwsType(() => normalizeFogOptions({ resolution: 16 }), RangeError, 'fog: resolution min → RangeError');
throwsType(() => normalizeFogOptions({ resolution: 257 }), RangeError, 'fog: resolution max → RangeError');
throwsType(() => normalizeFogOptions({ resolution: 64.5 }), TypeError, 'fog: resolution non-int → TypeError');
throwsType(() => normalizeFogOptions({ worldSize: 7 }), RangeError, 'fog: worldSize min → RangeError');
throwsType(() => normalizeFogOptions({ worldSize: '60' }), TypeError, 'fog: worldSize string → TypeError');
throwsType(() => normalizeFogOptions({ worldSize: Infinity }), TypeError, 'fog: worldSize Infinity → TypeError');
throwsType(() => normalizeFogOptions({ center: [1] }), TypeError, 'fog: center length → TypeError');
throwsType(() => normalizeFogOptions({ center: [NaN, 0] }), TypeError, 'fog: center NaN → TypeError');
throwsType(() => normalizeFogOptions({ visionRadius: 0.5 }), RangeError, 'fog: visionRadius min → RangeError');
throwsType(() => normalizeFogOptions({ visionRadius: 9, worldSize: 8 }), RangeError, 'fog: visionRadius > worldSize → RangeError');
throwsType(() => normalizeFogOptions({ exploredShade: 0.05 }), RangeError, 'fog: exploredShade min → RangeError');
throwsType(() => normalizeFogOptions({ blurRadius: 5 }), RangeError, 'fog: blurRadius max → RangeError');
throwsType(() => normalizeFogOptions({ blurRadius: 1.5 }), TypeError, 'fog: blurRadius non-int → TypeError');
throwsType(() => normalizeFogOptions({ edgeSoftness: 0.01 }), RangeError, 'fog: edgeSoftness min → RangeError');
throwsType(() => normalizeFogOptions({ minimapSize: 8 }), RangeError, 'fog: minimapSize min → RangeError');
throwsType(() => normalizeFogOptions({ overlayY: 500 }), RangeError, 'fog: overlayY max → RangeError');
throwsType(() => normalizeFogOptions({ opacity: 1.5 }), RangeError, 'fog: opacity max → RangeError');
throwsType(() => normalizeFogOptions({ fogColor: 'black' }), TypeError, 'fog: fogColor bad → TypeError');
throwsType(() => normalizeFogOptions({ shadeColor: '#12345' }), TypeError, 'fog: shadeColor short → TypeError');
throwsType(() => normalizeFogOptions({ parent: {} }), TypeError, 'fog: parent without add → TypeError');
const fgOk = normalizeFogOptions({ resolution: 48, worldSize: 30, center: { x: 5, z: -2 }, visionRadius: 6, exploredShade: 0.4, blurRadius: 1, edgeSoftness: 0.2, minimapSize: 24, overlayY: 0.2, opacity: 0.8, fogColor: '#000010', shadeColor: '#202030' });
check('fog valid options normalize', fgOk.resolution === 48 && fgOk.worldSize === 30 && fgOk.center[0] === 5 && fgOk.center[1] === -2
  && fgOk.visionRadius === 6 && fgOk.exploredShade === 0.4 && fgOk.blurRadius === 1 && fgOk.minimapSize === 24 && fgOk.opacity === 0.8);

/* ════════════════════ 4. ① createFogOfWar (실제 THREE r147) ════════════════════ */
throwsType(() => createFogOfWar(null), TypeError, 'fog create: null THREE → TypeError');
throwsType(() => createFogOfWar({}), TypeError, 'fog create: {} THREE → TypeError');
throwsType(() => createFogOfWar({ ...THREE, DataTexture: undefined }), TypeError, 'fog create: missing DataTexture → TypeError');
throwsType(() => createFogOfWar({ ...THREE, ShaderMaterial: undefined }), TypeError, 'fog create: missing ShaderMaterial → TypeError');
throwsType(() => createFogOfWar(THREE, { bogus: 1 }), TypeError, 'fog create: bad option → TypeError');

check('fog shaders: vertex uv pass', /varying vec2 vUv;/.test(FOG_VERTEX_SHADER) && /vUv = uv;/.test(FOG_VERTEX_SHADER));
check('fog shaders: 5-tap cross blur + light alpha + color mix', /fogSampleMask/.test(FOG_FRAGMENT_SHADER) && /c \* 0\.4 \+ \(l \+ r \+ d \+ u\) \* 0\.15/.test(FOG_FRAGMENT_SHADER)
  && /\(1\.0 - light\) \* uOpacity/.test(FOG_FRAGMENT_SHADER) && /mix\(uFogColor, uShadeColor, smoothstep\(0\.0, 0\.6, explored\)\)/.test(FOG_FRAGMENT_SHADER));
check('fog shaders: r147 tonemap + encodings include', /#include <tonemapping_fragment>/.test(FOG_FRAGMENT_SHADER) && /#include <encodings_fragment>/.test(FOG_FRAGMENT_SHADER));
check('fog shaders: single sampler (DataTexture mask only)', (FOG_VERTEX_SHADER + FOG_FRAGMENT_SHADER).match(/sampler2D/g).length === 1);

{
  const RES = 64;
  const WORLD = 40;
  const scene = new THREE.Scene();
  const fog = createFogOfWar(THREE, {
    resolution: RES, worldSize: WORLD, center: [0, 0], visionRadius: 6, exploredShade: 0.5,
    blurRadius: 0, edgeSoftness: 0.05, minimapSize: 32, opacity: 0.96, parent: scene,
  });
  const cell = WORLD / RES;
  const idxCell = (ix, iz) => ((RES - 1 - iz) * RES + ix) * 4;
  const data = fog.texture.image.data;
  check('fog: DataTexture RGBA res²', fog.texture.isDataTexture === true && fog.texture.image.width === RES && fog.texture.image.height === RES
    && data.length === RES * RES * 4 && fog.texture.format === THREE.RGBAFormat);
  check('fog: texture filtering Linear/Clamp · no mipmaps', fog.texture.magFilter === THREE.LinearFilter && fog.texture.minFilter === THREE.LinearFilter
    && fog.texture.wrapS === THREE.ClampToEdgeWrapping && fog.texture.generateMipmaps === false);
  check('fog: minimap texture Nearest/Clamp', fog.minimapTexture.magFilter === THREE.NearestFilter && fog.minimapTexture.minFilter === THREE.NearestFilter
    && fog.minimapTexture.image.width === 32);
  check('fog: overlay mesh 1드로우콜 셰이더', fog.overlay.isMesh === true && fog.material.isShaderMaterial === true
    && fog.material.transparent === true && fog.material.depthWrite === false && fog.material.blending === THREE.NormalBlending);
  check('fog: overlay parented & positioned', fog.overlay.parent === scene && near(fog.overlay.position.x, 0) && near(fog.overlay.position.z, 0)
    && near(fog.overlay.position.y, FOG_DEFAULTS.overlayY));
  check('fog: uniforms bound to textures', fog.uniforms.uMask.value === fog.texture && near(fog.uniforms.uTexel.value.x, 1 / RES)
    && near(fog.uniforms.uOpacity.value, 0.96) && fog.uniforms.uFogColor.value.isColor === true);
  check('fog: stats 1/1/1 · 2 textures', fog.stats.drawCalls === 1 && fog.stats.meshes === 1 && fog.stats.textures === 2 && fog.stats.resolution === RES);
  check('fog: bounds exact', near(fog.bounds.minX, -20) && near(fog.bounds.maxX, 20) && near(fog.bounds.minZ, -20) && near(fog.bounds.maxZ, 20) && near(fog.cellSize, cell));

  // 초기(플레이어 0,0) — 중심 밝음 · 최외곽 미탐험
  const cIx = Math.floor((0 - (-20)) / cell); const cIz = Math.floor((0 - (-20)) / cell); // 32,32 → 셀 중심 (0.3125, 0.3125) 근방
  const dCenter = idxCell(cIx, cIz);
  check('fog: center cell visible (R,G,B ≈ 255)', data[dCenter] > 250 && data[dCenter + 1] > 250 && data[dCenter + 2] > 250 && data[dCenter + 3] === 255);
  const dCorner = idxCell(1, 1);
  check('fog: corner cell unexplored (0,0,0)', data[dCorner] === 0 && data[dCorner + 1] === 0 && data[dCorner + 2] === 0 && data[dCorner + 3] === 255);
  const stCenter0 = fog.getStateAt(0, 0);
  check('fog: getStateAt center — visible 1 · light 1', stCenter0.inside === true && near(stCenter0.visibility, 1, 0.02) && near(stCenter0.light, 1, 0.02) && stCenter0.exploredPct >= 99);
  const stOut0 = fog.getStateAt(0, 7.5);
  check('fog: getStateAt beyond radius — light 0', stOut0.visibility === 0 && stOut0.light === 0 && stOut0.explored == 0);
  const stFar0 = fog.getStateAt(0, 3.2); // inner(5.7) 안쪽 → 1
  check('fog: falloff plateau inside inner radius', near(stFar0.visibility, 1, 1e-6));
  const stEdge0 = fog.getStateAt(0, 5.4); // inner..radius 사이 → 0<v<1
  check('fog: soft edge intermediate visibility', stEdge0.visibility > 0.05 && stEdge0.visibility < 0.95);
  check('fog: isExplored center true · corner false', fog.isExplored(0, 0) === true && fog.isExplored(-19, -19) === false);
  check('fog: getStateAt outside world → inside false · invalid → null', fog.getStateAt(100, 0).inside === false && fog.getStateAt(NaN, 0) === null && fog.getStateAt(0, Infinity) === null);
  check('fog: getStateAt outside light 0', fog.getStateAt(-20.5, 0).light === 0 && fog.getStateAt(-20.5, 0).inside === false);

  // 같은 위치 재호출 → 재빌드 스킵(revision 유지)
  const rev0 = fog.getState().revision;
  fog.update(0.016, 0, 0);
  check('fog: same-position update skips rebuild', fog.getState().revision === rev0);
  fog.update(0.016);
  check('fog: dt-only update keeps player & skips rebuild', fog.getState().revision === rev0 && fog.getState().player[0] === 0);

  // 플레이어를 북쪽(0, -15)으로 이동 → 이전 중심은 탐험 완료(반음영)만 남는다
  fog.update(0.016, 0, -15);
  const rev1 = fog.getState().revision;
  check('fog: move rebuild increments revision', rev1 === rev0 + 1);
  const dOld = idxCell(cIx, cIz);
  check('fog: old center now explored half-shade (R=255,G=0,B≈128)', data[dOld] >= 253 && data[dOld + 1] === 0 && near(data[dOld + 2], 128, 2));
  const stOld = fog.getStateAt(0, 0);
  check('fog: getStateAt old center — explored ~1 · visibility 0 · light 0.5', near(stOld.explored, 1, 0.02) && stOld.visibility === 0 && near(stOld.light, 0.5, 0.02));
  // 행 = res−1−iz 규약: 북쪽(0,−15) 셀이 보이려면 행 r = res−1−izNorth 에 G>250, 대칭 남쪽 셀은 0
  const izN = Math.floor((-15 - (-20)) / cell); // 8
  const ixN = Math.floor((0 - (-20)) / cell);   // 32
  const dN = idxCell(ixN, izN);
  const dS = idxCell(ixN, RES - 1 - izN);
  check('fog: DataTexture row = res−1−iz (north cell visible at flipped row)', data[dN + 1] > 250 && data[dN + 2] > 250 && data[dS + 1] === 0, 'izN=' + izN + ' G=' + data[dN + 1] + ' S=' + data[dS + 1]);
  check('fog: north player state visible 1', fog.getStateAt(0, -15).visibility > 0.99 && fog.getStateAt(0, -15).light > 0.99);
  check('fog: exploredRatio grows after moving', fog.getExploredRatio() > 0.02 && fog.getExploredRatio() < 0.4);

  // 미니맵 비트맵
  const bmp = fog.getMinimapBitmap();
  check('fog: minimap bitmap 32×32 RGBA · revision', bmp.width === 32 && bmp.height === 32 && bmp.data.length === 32 * 32 * 4 && bmp.revision === fog.getMinimapRevision() && bmp.revision > 0);
  const mpix = (mx, my) => { const i = (my * 32 + mx) * 4; return [bmp.data[i], bmp.data[i + 1], bmp.data[i + 2], bmp.data[i + 3]]; };
  const curMx = Math.floor(((0 - (-20)) / WORLD) * 32); const curMy = Math.floor(((-15 - (-20)) / WORLD) * 32);
  const pVis = mpix(curMx, curMy);
  check('fog: minimap visible pixel ≈ visible color', near(pVis[0], 238, 24) && near(pVis[1], 224, 24) && near(pVis[2], 178, 24) && pVis[3] === 255);
  const oldMx = Math.floor(((0.5 - (-20)) / WORLD) * 32); const oldMy = Math.floor(((0.5 - (-20)) / WORLD) * 32);
  const pExp = mpix(oldMx, oldMy);
  check('fog: minimap explored pixel ≈ explored color', near(pExp[0], 70, 26) && near(pExp[1], 88, 26) && near(pExp[2], 118, 26) && pExp[3] === 255);
  const pUnexp = mpix(1, 1);
  check('fog: minimap unexplored pixel ≈ unexplored color', pUnexp[0] === 4 && pUnexp[1] === 6 && pUnexp[2] === 12 && pUnexp[3] === 255);
  check('fog: minimap pixel categories present', bmp.visiblePixels > 0 && bmp.exploredPixels > 0 && bmp.visiblePixels + bmp.exploredPixels < 32 * 32);
  check('fog: minimap colors frozen on bitmap', bmp.colors === FOG_MINIMAP_COLORS);
  // minimapTexture 는 비트맵의 행 반전(포그 평면과 같은 UV 규약)
  const texData = bmp.texture.image.data;
  let flipOk = true;
  for (let my = 0; my < 32 && flipOk; my += 1) for (let mx = 0; mx < 32; mx += 1) {
    const a = (my * 32 + mx) * 4; const b = ((31 - my) * 32 + mx) * 4;
    if (texData[b] !== bmp.data[a] || texData[b + 1] !== bmp.data[a + 1] || texData[b + 2] !== bmp.data[a + 2]) { flipOk = false; break; }
  }
  check('fog: minimapTexture rows flipped vs bitmap image', flipOk);

  // revealAt — 시야 밖 일시 탐험 표시
  const before = fog.getStateAt(14, 14).explored;
  check('fog: revealAt returns true & reveals', fog.revealAt(14, 14, 4) === true);
  const stRev = fog.getStateAt(14, 14);
  check('fog: revealed area explored ~1 · visibility 0 · light 0.5', before === 0 && stRev.explored > 0.95 && stRev.visibility === 0 && near(stRev.light, 0.5 * stRev.explored, 0.02));
  check('fog: revealAt invalid ignored', fog.revealAt(NaN, 0, 2) === false && fog.revealAt(0, 0, -1) === false && fog.revealAt(0, 0, 0) === false);
  check('fog: isExplored revealed true', fog.isExplored(14, 14) === true);

  // 세터 · 클램프
  check('fog: setVisionRadius clamps & rebuilds', fog.setVisionRadius(100) === 40 && fog.getVisionRadius() === 40 && fog.setVisionRadius(0) === 1 && fog.setVisionRadius(NaN) === 1);
  fog.setVisionRadius(6);
  check('fog: setOpacity clamps', fog.setOpacity(0.5) === 0.5 && fog.uniforms.uOpacity.value === 0.5 && fog.setOpacity(5) === 1 && fog.setOpacity(-1) === 0 && fog.setOpacity(NaN) === 0);
  fog.setOpacity(0.96);
  check('fog: setVisible toggles mesh.visible', fog.setVisible(false) === false && fog.overlay.visible === false && fog.setVisible(true) === true && fog.overlay.visible === true);
  const shadeBefore = fog.getStateAt(0, 0).light;
  fog.setExploredShade(0.8);
  check('fog: setExploredShade recomposites light', near(fog.getStateAt(0, 0).light, 0.8, 0.02) && shadeBefore < 0.55 && fog.setExploredShade(9) === 0.9 && fog.setExploredShade(0) === 0.1);
  fog.setExploredShade(0.5);

  // reset — 탐험 초기화 후 현재 시야만
  fog.reset();
  check('fog: reset clears exploration (revealed gone)', fog.getStateAt(14, 14).explored === 0 && fog.getStateAt(0, 0).explored < 0.01);
  check('fog: reset keeps current vision', fog.getStateAt(0, -15).visibility > 0.99 && fog.getStateAt(0, -15).light > 0.99);
  check('fog: setPlayer returns true & rebuilds', fog.setPlayer(10, 10) === true && fog.getStateAt(10, 10).visibility > 0.99 && fog.setPlayer(NaN, 0) === false);
  check('fog: setPlayer clamps to world', fog.setPlayer(999, 0) === true && fog.getPlayer()[0] === 20 && fog.setPlayer(-999, 0) === true && fog.getPlayer()[0] === -20);

  const d1 = fog.dispose();
  const d2 = fog.dispose();
  check('fog: dispose report 1 geom 1 mat 2 tex · removed parent', d1.disposed === true && d1.geometries === 1 && d1.materials === 1 && d1.textures === 2 && d1.removedFromParent === 1 && d1.errors === 0);
  check('fog: dispose idempotent same report · isDisposed', d1 === d2 && fog.isDisposed() === true && fog.overlay.parent === null);
  check('fog: post-dispose update/seek no-op', fog.update(1, 5, 5).disposed === true && fog.revealAt(0, 0, 2) === false && fog.reset() === false && fog.setPlayer(1, 1) === false);
}

{
  // 블러 경계 완화 — blurRadius 0 vs 2: 중간값 셀 수(0.02<v<0.98)가 블러에서 더 많고, 이웃 최대 점프가 더 작다
  const make = (blurRadius) => createFogOfWar(THREE, { resolution: 64, worldSize: 40, visionRadius: 8, blurRadius, edgeSoftness: 0.2, minimapSize: 16 });
  const sharp = make(0); const soft = make(2);
  const countMid = (arr) => { let c = 0; for (let i = 0; i < arr.length; i += 1) if (arr[i] > 0.02 && arr[i] < 0.98) c += 1; return c; };
  const maxJump = (arr, res) => { let m = 0; for (let iz = 0; iz < res; iz += 1) for (let ix = 0; ix < res - 1; ix += 1) { const d = Math.abs(arr[iz * res + ix + 1] - arr[iz * res + ix]); if (d > m) m = d; } return m; };
  const vSharp = sharp.getVisibilityData(); const vSoft = soft.getVisibilityData();
  check('fog blur: soft has more intermediate edge cells', countMid(vSoft) > countMid(vSharp) * 1.5, countMid(vSharp) + ' → ' + countMid(vSoft));
  check('fog blur: soft max neighbor jump smaller', maxJump(vSoft, 64) < maxJump(vSharp, 64), maxJump(vSharp).toFixed(3) + ' → ' + maxJump(vSoft).toFixed(3));
  check('fog blur: soft center still ~1 & outside 0', soft.getStateAt(0, 0).visibility > 0.98 && soft.getVisibilityData()[0] === 0);
  check('fog blur: soft dataTexture G channel smoothed', soft.getTextureData()[((64 - 1 - 32) * 64 + 32) * 4 + 1] > 240);
  sharp.dispose(); soft.dispose();
}

/* ════════════════════ 5. ② 데칼 순수 함수 · 절차 텍스처 ════════════════════ */
check('decalAlphaAt: 0..hold → 1', decalAlphaAt(0, 15, 3) === 1 && decalAlphaAt(14.99, 15, 3) === 1 && decalAlphaAt(15, 15, 3) === 1);
check('decalAlphaAt: fade midpoint 0.5', near(decalAlphaAt(16.5, 15, 3), 0.5, 1e-9));
check('decalAlphaAt: fade quarter ~0.84 / three-quarter ~0.16', near(decalAlphaAt(15.75, 15, 3), 1 - (0.25 * 0.25 * (3 - 0.5)), 1e-9) && decalAlphaAt(17.25, 15, 3) < 0.2);
check('decalAlphaAt: end & beyond 0', decalAlphaAt(18, 15, 3) === 0 && decalAlphaAt(30, 15, 3) === 0);
check('decalAlphaAt: monotonic decreasing through fade', (() => { let p = 2; for (let a = 14.9; a <= 18.1; a += 0.05) { const v = decalAlphaAt(a, 15, 3); if (v > p + 1e-12) return false; p = v; } return true; })());
check('decalAlphaAt: invalid → 0', decalAlphaAt(-1, 15, 3) === 0 && decalAlphaAt(NaN, 15, 3) === 0 && decalAlphaAt(16, 15, 0) === 0 && decalAlphaAt(5, NaN, 3) === 0);
check('decalScaleAt: pop-in 0.82 → 1.0', near(decalScaleAt(0, 0.18), 0.82, 1e-9) && near(decalScaleAt(0.18, 0.18), 1, 1e-9) && near(decalScaleAt(5, 0.18), 1, 1e-9) && decalScaleAt(0.09, 0.18) > 0.82 && decalScaleAt(0.09, 0.18) < 1);
check('decalScaleAt: default grow time 0.18', DECAL_GROW_TIME === 0.18 && near(decalScaleAt(0.18, undefined), 1, 1e-9));

const TEX_CACHE = {};
for (const kind of DECAL_TYPES) {
  const t1 = generateDecalTextureData(kind, 64, 4904);
  const t2 = generateDecalTextureData(kind, 64, 4904);
  TEX_CACHE[kind] = t1;
  check(kind + ': texture deterministic (2 calls identical)', t1.data.length === 64 * 64 * 4 && t1.data.every((v, i) => v === t2.data[i]));
  const d = t1.data;
  let borderZero = true; let centerA = 0; let cov = 0; let sumR = 0; let sumG = 0; let sumB = 0; let nA = 0; let warm = 0; let dark = 0;
  for (let y = 0; y < 64; y += 1) for (let x = 0; x < 64; x += 1) {
    const i = (y * 64 + x) * 4;
    const a = d[i + 3];
    if ((x === 0 || y === 0 || x === 63 || y === 63) && a !== 0) borderZero = false;
    if (a > 128) cov += 1;
    if (a > 128) { sumR += d[i]; sumG += d[i + 1]; sumB += d[i + 2]; nA += 1; }
    if (d[i] > 100 && d[i] > d[i + 1] * 1.4 && d[i + 1] > d[i + 2] && a > 60) warm += 1;
    const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    if (lum < 44 && a > 150) dark += 1;
  }
  centerA = d[((32 * 64) + 32) * 4 + 3];
  check(kind + ': border alpha 0 · center alpha > 128', borderZero && centerA > 128, 'centerA=' + centerA);
  check(kind + ': coverage in 6%..85%', cov / (64 * 64) > 0.06 && cov / (64 * 64) < 85 / 100, (cov / (64 * 64)).toFixed(3));
  if (kind === 'blood') check('blood: crimson dominant (r >> g)', sumR / nA > (sumG / nA) * 1.8 + 4 && sumR / nA > 20, (sumR / nA).toFixed(1) + ' vs ' + (sumG / nA).toFixed(1));
  if (kind === 'frost') check('frost: icy blue (b > r)', sumB / nA > (sumR / nA) * 1.05 && sumB / nA > 120, (sumB / nA).toFixed(1) + ' vs ' + (sumR / nA).toFixed(1));
  if (kind === 'scorch') check('scorch: dark char pixels + warm ember cracks', dark > 200 && warm > 8, 'dark=' + dark + ' warm=' + warm);
  check(kind + ': some transparent outside (alpha 0 pixels exist)', (() => { let z = 0; for (let i = 3; i < d.length; i += 4) if (d[i] === 0) z += 1; return z > 500; })());
}
check('seed changes texture', (() => { const a = generateDecalTextureData('frost', 48, 1).data; const b = generateDecalTextureData('frost', 48, 2).data; let diff = 0; for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) diff += 1; return diff > a.length * 0.2; })());
throwsType(() => generateDecalTextureData('lava', 64, 1), RangeError, 'tex: unknown kind → RangeError');
throwsType(() => generateDecalTextureData('blood', 16, 1), RangeError, 'tex: size min → RangeError');
throwsType(() => generateDecalTextureData('blood', 64.5, 1), TypeError, 'tex: size non-int → TypeError');
throwsType(() => generateDecalTextureData('blood', 64, -1), RangeError, 'tex: seed negative → RangeError');

/* ════════════════════ 6. ② DECAL 옵션 fail-closed ════════════════════ */
const dl0 = normalizeDecalOptions();
check('decal defaults: capacity 128 · textureSize 96', dl0.capacity === 128 && dl0.textureSize === 96 && dl0.seed === 4904 && dl0.parent === null);
throwsType(() => normalizeDecalOptions(null), TypeError, 'decal: null opts → TypeError');
throwsType(() => normalizeDecalOptions([]), TypeError, 'decal: array opts → TypeError');
throwsType(() => normalizeDecalOptions({ bogus: 1 }), TypeError, 'decal: unknown option → TypeError');
throwsType(() => normalizeDecalOptions({ capacity: 8 }), RangeError, 'decal: capacity min → RangeError');
throwsType(() => normalizeDecalOptions({ capacity: 257 }), RangeError, 'decal: capacity max → RangeError');
throwsType(() => normalizeDecalOptions({ capacity: 32.5 }), TypeError, 'decal: capacity non-int → TypeError');
throwsType(() => normalizeDecalOptions({ seed: 4294967296 }), RangeError, 'decal: seed too large → RangeError');
throwsType(() => normalizeDecalOptions({ textureSize: 16 }), RangeError, 'decal: textureSize min → RangeError');
throwsType(() => normalizeDecalOptions({ textureSize: 256 }), RangeError, 'decal: textureSize max → RangeError');
throwsType(() => normalizeDecalOptions({ parent: 5 }), TypeError, 'decal: parent invalid → TypeError');
check('decal valid options', normalizeDecalOptions({ capacity: 64, seed: 7, textureSize: 48 }).textureSize === 48);

/* ════════════════════ 7. ② createCombatGroundDecals (실제 THREE r147) ════════════════════ */
throwsType(() => createCombatGroundDecals(null), TypeError, 'decal create: null THREE → TypeError');
throwsType(() => createCombatGroundDecals({}), TypeError, 'decal create: {} THREE → TypeError');
throwsType(() => createCombatGroundDecals({ ...THREE, InstancedMesh: undefined }), TypeError, 'decal create: missing InstancedMesh → TypeError');
throwsType(() => createCombatGroundDecals({ ...THREE, InstancedBufferAttribute: undefined }), TypeError, 'decal create: missing InstancedBufferAttribute → TypeError');
throwsType(() => createCombatGroundDecals(THREE, { capacity: 5 }), RangeError, 'decal create: bad capacity → RangeError');

check('decal shader: per-instance attrs + instanceMatrix guard', /attribute vec4 aState;/.test(DECAL_VERTEX_SHADER) && /attribute vec4 aParams;/.test(DECAL_VERTEX_SHADER)
  && /#ifdef USE_INSTANCING/.test(DECAL_VERTEX_SHADER) && /instanceMatrix \* p/.test(DECAL_VERTEX_SHADER) && /uGrowTime/.test(DECAL_VERTEX_SHADER));
check('decal shader: hold→fade smoothstep curve', /float t = clamp\(\(age - aState\.y\) \/ max\(aState\.z, 0\.0001\), 0\.0, 1\.0\)/.test(DECAL_VERTEX_SHADER)
  && /fade = 1\.0 - t \* t \* \(3\.0 - 2\.0 \* t\)/.test(DECAL_VERTEX_SHADER) && /grow = 0\.82 \+ 0\.18/.test(DECAL_VERTEX_SHADER));
check('decal shader: 3 type textures + discard + seed flip + r147 includes', /uniform sampler2D uTexBlood;/.test(DECAL_FRAGMENT_SHADER)
  && /uniform sampler2D uTexScorch;/.test(DECAL_FRAGMENT_SHADER) && /uniform sampler2D uTexFrost;/.test(DECAL_FRAGMENT_SHADER)
  && /if \(a < 0\.004\) discard;/.test(DECAL_FRAGMENT_SHADER) && /fract\(seed \* 7\.31/.test(DECAL_FRAGMENT_SHADER)
  && /#include <tonemapping_fragment>/.test(DECAL_FRAGMENT_SHADER) && /#include <encodings_fragment>/.test(DECAL_FRAGMENT_SHADER));

{
  const scene = new THREE.Scene();
  const decals = createCombatGroundDecals(THREE, { capacity: 16, seed: 4904, textureSize: 48, parent: scene });
  check('decal: InstancedMesh 1드로우콜', decals.mesh.isInstancedMesh === true && decals.mesh.count === 16 && decals.mesh.parent === scene
    && decals.mesh.renderOrder === 985 && decals.mesh.frustumCulled === false);
  check('decal: material ShaderMaterial transparent · NormalBlending · depthWrite false · polygonOffset', decals.material.isShaderMaterial === true
    && decals.material.transparent === true && decals.material.depthWrite === false && decals.material.blending === THREE.NormalBlending
    && decals.material.polygonOffset === true && decals.material.polygonOffsetFactor < 0);
  const gState = decals.geometry.getAttribute('aState');
  const gParams = decals.geometry.getAttribute('aParams');
  check('decal: InstancedBufferAttribute aState(vec4)·aParams(vec4)', gState && gState.isInstancedBufferAttribute === true && gState.itemSize === 4 && gState.count === 16
    && gParams && gParams.isInstancedBufferAttribute === true && gParams.itemSize === 4 && gParams.count === 16);
  check('decal: 3 procedural DataTextures RGBA 48²', DECAL_TYPES.every((k) => decals.textures[k] && decals.textures[k].isDataTexture === true
    && decals.textures[k].image.width === 48 && decals.textures[k].image.height === 48 && decals.textures[k].image.data.length === 48 * 48 * 4
    && decals.textures[k].magFilter === THREE.LinearFilter && decals.textures[k].generateMipmaps === false));
  check('decal: uniforms bound to 3 textures + uTime 0', decals.uniforms.uTexBlood.value === decals.textures.blood && decals.uniforms.uTexScorch.value === decals.textures.scorch
    && decals.uniforms.uTexFrost.value === decals.textures.frost && decals.uniforms.uTime.value === 0 && decals.uniforms.uGrowTime.value === DECAL_GROW_TIME);
  check('decal: stats 1/1/1 · 3 textures · capacity', decals.stats.drawCalls === 1 && decals.stats.textures === 3 && decals.stats.capacity === 16 && decals.stats.meshes === 1);
  check('decal: initial alive 0 · all slots inactive', decals.getAliveCount() === 0 && decals.getSlotInfo(0).active === false && decals.getSlotInfo(0).stamped === false && decals.getStats().stamps === 0);
  check('decal: inactive matrices zero-scaled', (() => { const m = new THREE.Matrix4(); decals.mesh.getMatrixAt(15, m); return m.elements[0] === 0 && m.elements[5] === 0 && m.elements[10] === 0 && m.elements[12] === 0; })());

  // 잘못된 입력 거부
  check('decal: stamp unknown type → -1 & rejected', decals.stamp('lava', 0, 0, 0) === -1 && decals.stamp(null, 1, 0, 1) === -1 && decals.getStats().rejected === 2);
  check('decal: stamp NaN coords → -1 & rejected', decals.stamp('blood', NaN, 0, 0) === -1 && decals.stamp('blood', 0, Infinity, 0) === -1 && decals.getStats().rejected === 4);
  check('decal: getSlotInfo invalid → null', decals.getSlotInfo(-1) === null && decals.getSlotInfo(16) === null && decals.getSlotInfo(1.5) === null);

  // 타임라인: seek 로 시각을 옮기며 3종 스탬프
  decals.seek(0);
  const s0 = decals.stamp('blood', 1.5, 0, -2.5, { size: 2, opacity: 0.8, yaw: 0.5 });
  check('decal: stamp blood → slot 0', s0 === 0 && decals.getStats().byType.blood === 1 && decals.getStats().stamps === 1);
  const m0 = new THREE.Matrix4();
  decals.mesh.getMatrixAt(0, m0);
  check('decal: matrix position = (x, y+DECAL_LIFT, z) · scale=size', near(m0.elements[12], 1.5, 1e-6) && near(m0.elements[13], DECAL_LIFT, 1e-6) && near(m0.elements[14], -2.5, 1e-6)
    && near(Math.hypot(m0.elements[0], m0.elements[2]), 2, 1e-5));
  decals.seek(5);
  const s1 = decals.stampScorch(4, 0, 3, { size: 3.4 });
  check('decal: stampScorch → slot 1 (default size 2.7 overridden 3.4)', s1 === 1 && decals.getStats().byType.scorch === 1);
  decals.seek(10);
  const s2 = decals.stampFrost(-3, 0, 2);
  check('decal: stampFrost → slot 2', s2 === 2 && decals.getStats().byType.frost === 1);
  const info0 = decals.getSlotInfo(0);
  check('decal: slot0 info — type/birth/hold/fade/life/age', info0.type === 'blood' && info0.birth === 0 && info0.hold === 15 && info0.fade === 3 && info0.life === 18 && near(info0.age, 10) && info0.active === true);
  check('decal: slot0 alpha at age 10 = opacity 0.8 (hold 중 1)', near(info0.alpha, 0.8, 1e-6) && info0.scale === 1);
  const g0 = decals.geometry.getAttribute('aState');
  check('decal: aState/aParams GPU attributes written', g0.array[0] === 0 && g0.array[1] === 15 && g0.array[2] === 3 && g0.array[3] === 0
    && near(decals.geometry.getAttribute('aParams').array[0], 0.8, 1e-6));

  // 15초 유지 → 페이드 타임라인
  decals.seek(15);
  check('decal: at age 15 (hold boundary) alpha still 0.8 · alive 3', near(decals.getSlotInfo(0).alpha, 0.8, 1e-6) && decals.getAliveCount() === 3);
  decals.seek(16.5);
  check('decal: at age 16.5 (fade midpoint) alpha 0.8×0.5', near(decals.getSlotInfo(0).alpha, 0.4, 1e-6) && decals.getSlotInfo(0).alpha > 0);
  decals.seek(17.9);
  const lateA = decals.getSlotInfo(0).alpha;
  check('decal: at age 17.9 almost gone (0 < alpha < 0.02)', lateA > 0 && lateA < 0.02, lateA);
  decals.seek(18);
  check('decal: at age 18 expired → inactive · alpha 0 · alive 2', decals.getSlotInfo(0).active === false && decals.getSlotInfo(0).alpha === 0 && decals.getAliveCount() === 2);
  decals.seek(24);
  check('decal: scorch (fade 4 → life 19) expired at age 19 · frost alive', decals.getSlotInfo(1).active === false && decals.getSlotInfo(2).active === true && decals.getAliveCount() === 1);
  decals.seek(28);
  check('decal: all expired → alive 0', decals.getAliveCount() === 0 && decals.getSlotInfo(2).active === false);

  // update(dt) 클램프 · uniform 동기화
  decals.seek(0);
  check('decal: update advances time & uTime', decals.update(0.1) === 1 && near(decals.getTime(), 0.1, 1e-9) && near(decals.uniforms.uTime.value, 0.1, 1e-9));
  decals.update(0.5);
  check('decal: update dt clamped to 0.25', near(decals.getTime(), 0.35, 1e-9));
  decals.update(-1); decals.update(NaN); decals.update(Infinity);
  check('decal: invalid dt ignored', near(decals.getTime(), 0.35, 1e-9));
  check('decal: seek negative/NaN ignored', decals.seek(-5) === decals.getAliveCount() && near(decals.getTime(), 0.35, 1e-9));
  check('decal: update after dispose no-op', decals.dispose().disposed === true);
  check('decal: post-dispose stamp → -1 & update 0', decals.stamp('blood', 0, 0, 0) === -1 && decals.update(0.1) === 0 && decals.seek(1) === 0);
  check('decal: dispose report · removed parent · idempotent · isDisposed', decals.isDisposed() === true && decals.mesh.parent === null);
}

{
  // 링버퍼 랩 · 덮어쓰기 카운트 · clear · 부모 분리 dispose 보고
  const scene = new THREE.Scene();
  const d = createCombatGroundDecals(THREE, { capacity: 16, seed: 77, textureSize: 32, parent: scene });
  for (let i = 0; i < 16; i += 1) d.stamp(i % 3 === 0 ? 'blood' : (i % 3 === 1 ? 'scorch' : 'frost'), i * 0.5, 0, 0, { yaw: i });
  check('decal: ring fills slots 0..15 · head wraps to 0', d.getSlotInfo(15).active === true && d.getStats().head === 0 && d.getStats().overwrites === 0);
  for (let i = 0; i < 4; i += 1) d.stamp('blood', 10 + i, 0, 0);
  check('decal: ring overwrite counts alive evictions (4)', d.getStats().overwrites === 4 && d.getStats().head === 4 && d.getStats().stamps === 20);
  check('decal: overwritten slot 0 has latest birth', d.getSlotInfo(0).birth === d.getTime() && d.getSlotInfo(0).type === 'blood');
  d.seek(100);
  check('decal: all expired at t=100', d.getAliveCount() === 0);
  d.stamp('frost', 0, 0, 0);
  check('decal: overwriting dead slot not counted as overwrite', d.getStats().overwrites === 4);
  d.setVisible(false);
  check('decal: setVisible false', d.mesh.visible === false);
  d.setVisible(true);
  d.clear();
  check('decal: clear resets slots/head/alive · cleared++', d.getAliveCount() === 0 && d.getStats().head === 0 && d.getStats().cleared === 1 && d.getSlotInfo(0).stamped === false);
  const r1 = d.dispose(); const r2 = d.dispose();
  check('decal: dispose report 1/1/3 · removed parent', r1.disposed === true && r1.geometries === 1 && r1.materials === 1 && r1.textures === 3 && r1.removedFromParent === 1 && r1.errors === 0);
  check('decal: dispose idempotent · parent null', r1 === r2 && d.mesh.parent === null && d.isDisposed() === true);
}

/* ════════════════════ 8. ③ CROWD 옵션 fail-closed ════════════════════ */
const cr0 = normalizeCrowdOptions();
check('crowd defaults', cr0.capacity === 64 && cr0.maxNeighbors === 8 && cr0.timeHorizon === 1.6 && cr0.separationStrength === 0.85
  && cr0.avoidance === 1 && cr0.overlapSlop === 0.02 && cr0.bounds === null);
throwsType(() => normalizeCrowdOptions(null), TypeError, 'crowd: null opts → TypeError');
throwsType(() => normalizeCrowdOptions([]), TypeError, 'crowd: array opts → TypeError');
throwsType(() => normalizeCrowdOptions({ bogus: 1 }), TypeError, 'crowd: unknown option → TypeError');
throwsType(() => normalizeCrowdOptions({ capacity: 1 }), RangeError, 'crowd: capacity min → RangeError');
throwsType(() => normalizeCrowdOptions({ capacity: 257 }), RangeError, 'crowd: capacity max → RangeError');
throwsType(() => normalizeCrowdOptions({ capacity: 16.5 }), TypeError, 'crowd: capacity non-int → TypeError');
throwsType(() => normalizeCrowdOptions({ maxNeighbors: 0 }), RangeError, 'crowd: maxNeighbors min → RangeError');
throwsType(() => normalizeCrowdOptions({ maxNeighbors: 33 }), RangeError, 'crowd: maxNeighbors max → RangeError');
throwsType(() => normalizeCrowdOptions({ capacity: 8, maxNeighbors: 10 }), RangeError, 'crowd: maxNeighbors > capacity → RangeError');
throwsType(() => normalizeCrowdOptions({ timeHorizon: 0.1 }), RangeError, 'crowd: timeHorizon min → RangeError');
throwsType(() => normalizeCrowdOptions({ neighborDist: 0.2 }), RangeError, 'crowd: neighborDist min → RangeError');
throwsType(() => normalizeCrowdOptions({ separationStrength: 3 }), RangeError, 'crowd: separationStrength max → RangeError');
throwsType(() => normalizeCrowdOptions({ overlapSlop: 0.6 }), RangeError, 'crowd: overlapSlop max → RangeError');
throwsType(() => normalizeCrowdOptions({ avoidance: 2 }), RangeError, 'crowd: avoidance max → RangeError');
throwsType(() => normalizeCrowdOptions({ arrivalRadius: 9 }), RangeError, 'crowd: arrivalRadius max → RangeError');
throwsType(() => normalizeCrowdOptions({ bounds: { minX: 0 } }), TypeError, 'crowd: bounds missing keys → TypeError');
throwsType(() => normalizeCrowdOptions({ bounds: { minX: 2, maxX: 1, minZ: 0, maxZ: 1 } }), RangeError, 'crowd: bounds min>=max → RangeError');
throwsType(() => normalizeCrowdOptions({ bounds: { minX: 0, maxX: 1, minZ: 0, maxZ: 1, y: 1 } }), TypeError, 'crowd: bounds extra key → TypeError');

/* ════════════════════ 9. ③ createCrowdRVO — 동작 · 결정론 · 성능 ════════════════════ */
check('crowd: step zero-alloc source (no new/push/slice/map inside <zero-alloc-step>)', (() => {
  const a = SRC.indexOf('/* <zero-alloc-step> */');
  const b = SRC.indexOf('/* </zero-alloc-step> */');
  if (a < 0 || b < 0 || b <= a) return false;
  const body = SRC.slice(a, b);
  return !/\bnew\s+[A-Za-z_(]/.test(body) && !/\.(push|slice|map|filter|concat|splice)\s*\(/.test(body) && !/\]\s*=\s*\[/.test(body) && !/=\s*\{\s*[a-zA-Z]*\s*:/.test(body);
})());

{
  // 기본 API · capacity · 클램프
  const s = createCrowdRVO({ capacity: 4, maxNeighbors: 4 });
  check('crowd: addAgent returns sequential index', s.addAgent(1, 2, { goalX: 5, goalZ: 6 }) === 0 && s.addAgent(3, 4) === 1 && s.getCount() === 2);
  check('crowd: addAgent invalid → -1', s.addAgent(NaN, 0) === -1 && s.addAgent(0, Infinity) === -1 && s.getCount() === 2);
  check('crowd: getAgent snapshot', (() => { const a = s.getAgent(0); return a.active === true && a.x === 1 && a.z === 2 && a.goalX === 5 && a.goalZ === 6 && near(a.radius, 0.42, 1e-6) && near(a.maxSpeed, 3.2, 1e-6) && near(a.prefSpeed, 2.0, 1e-6); })());
  check('crowd: capacity full → -1', s.addAgent(9, 9) === 2 && s.addAgent(9, 9) === 3 && s.addAgent(9, 9) === -1 && s.getCount() === 4);
  check('crowd: getAgent out of range → null', s.getAgent(-1) === null && s.getAgent(4) === null && s.getAgent(1.5) === null);
  check('crowd: setGoal/setGoalAll/setPosition/setRadius/setMaxSpeed/setPrefSpeed', s.setGoal(1, 7, 8) === true && s.getAgent(1).goalX === 7
    && s.setGoalAll(2, 3) === true && s.getAgent(0).goalX === 2 && s.getAgent(1).goalZ === 3 && s.getAgent(2).goalX === 2
    && s.setPosition(1, 10, 11) === true && s.getAgent(1).x === 10 && s.getAgent(1).vx === 0
    && s.setRadius(1, 99) === true && s.getAgent(1).radius === 5 && s.setRadius(1, 0.001) === true && near(s.getAgent(1).radius, 0.05, 1e-6)
    && s.setMaxSpeed(1, 100) === true && s.getAgent(1).maxSpeed === 30 && s.getAgent(1).prefSpeed <= 30 + 1e-4
    && s.setPrefSpeed(1, 999) === true && s.getAgent(1).prefSpeed === s.getAgent(1).maxSpeed
    && s.setPrefSpeed(1, -5) === true && s.getAgent(1).prefSpeed === 0);
  check('crowd: setters invalid → false', s.setGoal(1, NaN, 0) === false && s.setPosition(1, 0, NaN) === false && s.setGoal(99, 1, 1) === false && s.setRadius(1, NaN) === false);
  check('crowd: setAvoidance/setSeparationStrength clamp', s.setAvoidance(5) === 1 && s.setAvoidance(-1) === 0 && s.setAvoidance(0.5) === 0.5
    && s.setSeparationStrength(9) === 2 && s.setSeparationStrength(0.7) === 0.7);
  check('crowd: setArrivalRadius clamp', s.setArrivalRadius(99) === 5 && s.setArrivalRadius(0.2) === 0.2);
  check('crowd: removeAgent frees slot', s.removeAgent(1) === true && s.getCount() === 3 && s.getAgent(1).active === false && s.removeAgent(1) === false && s.addAgent(0, 0) === 1);
  check('crowd: clear resets', s.clear() === true && s.getCount() === 0 && s.getStats().steps === 0 && s.getTime() === 0);
  check('crowd: step invalid dt → count unchanged', s.addAgent(0, 0) === 0 && s.step(0) === 1 && s.step(-1) === 1 && s.step(NaN) === 1 && s.getStats().steps === 0 && s.getTime() === 0);
  check('crowd: step dt clamped to 0.1 (return count)', s.step(5) === 1 && near(s.getTime(), 0.1, 1e-9));
  check('crowd: exposed SoA arrays are typed', s.positionsX instanceof Float32Array && s.positionsZ.length === 4 && s.velocitiesX instanceof Float32Array
    && s.radii instanceof Float32Array && s.goalsX instanceof Float32Array && s.activeMask instanceof Uint8Array && s.config.capacity === 4);
  check('crowd: stats.zeroAllocStep flag', s.stats.zeroAllocStep === true && s.stats.algorithm === 'ORCA + separation');
  const r1 = s.dispose(); const r2 = s.dispose();
  check('crowd: dispose idempotent · post-dispose no-op', r1 === r2 && r1.disposed === true && s.isDisposed() === true && s.step(1 / 60) === 0 && s.addAgent(0, 0) === -1 && s.getCount() === 0);
}

{
  // 단독 요원 — 목표 도달 · 도착 감속 · 최대 속도
  const s = createCrowdRVO({ capacity: 8 });
  s.addAgent(5, 0, { radius: 0.4, maxSpeed: 3, prefSpeed: 2, goalX: 0, goalZ: 0 });
  let maxV = 0;
  for (let k = 0; k < 240; k += 1) { s.step(1 / 60); const a = s.getAgent(0); const sp = Math.hypot(a.vx, a.vz); if (sp > maxV) maxV = sp; }
  const end = s.getAgent(0);
  check('crowd: single agent reaches goal (≤ 0.05m in 4s)', Math.hypot(end.x, end.z) <= 0.05, Math.hypot(end.x, end.z));
  check('crowd: single agent speed ≤ maxSpeed & reaches prefSpeed', maxV <= 3 + 1e-6 && maxV >= 1.999);
  // 도착 감속: 목표 0.2m 앞(arrivalRadius 0.35) → 선호 속도가 비례 감소
  const s2 = createCrowdRVO({ capacity: 8, arrivalRadius: 0.35 });
  s2.addAgent(0.175, 0, { maxSpeed: 3, prefSpeed: 2, goalX: 0, goalZ: 0 });
  s2.step(1 / 60);
  const vv = Math.hypot(s2.velocitiesX[0], s2.velocitiesZ[0]);
  check('crowd: arrival damping halves speed at half arrivalRadius', near(vv, 1.0, 0.02), vv);
}

{
  // 헤드온 교차 — 서로 다른 목표로 마주 지나가며 부딪히지 않는다
  const s = createCrowdRVO({ capacity: 16, maxNeighbors: 8 });
  s.addAgent(-0.12, -5, { radius: 0.42, maxSpeed: 3.0, prefSpeed: 2.0, goalX: -0.12, goalZ: 5 });
  s.addAgent(0.12, 5, { radius: 0.42, maxSpeed: 3.0, prefSpeed: 2.0, goalX: 0.12, goalZ: -5 });
  let minD = Infinity;
  let finite = true;
  for (let k = 0; k < 400; k += 1) {
    s.step(1 / 60);
    const a = s.getAgent(0); const b = s.getAgent(1);
    if (![a.x, a.z, a.vx, a.vz, b.x, b.z, b.vx, b.vz].every(Number.isFinite)) finite = false;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < minD) minD = d;
  }
  const a = s.getAgent(0); const b = s.getAgent(1);
  check('crowd: head-on pair never penetrates (minD ≥ 0.84 − 0.01)', minD >= 0.83 && finite, minD.toFixed(4));
  check('crowd: head-on pair swaps sides and reaches goals', a.z > 4.7 && b.z < -4.7, a.z.toFixed(2) + ' / ' + b.z.toFixed(2));
  check('crowd: measure() overlaps 0 after crossing', s.measure().overlaps === 0);
}

{
  // 초기 겹침 분리 반발 — 한 점에 겹쳐도 몇 초 안에 밀려난다(Zero-allocation step 경유)
  const s = createCrowdRVO({ capacity: 16 });
  check('crowd: identical-position agents get deterministic separation direction', s.addAgent(0, 0, { goalX: 0, goalZ: 0, prefSpeed: 0 }) === 0
    && s.addAgent(0.01, 0, { goalX: 0.01, goalZ: 0, prefSpeed: 0 }) === 1);
  s.step(1 / 60);
  check('crowd: 1 step pushes apart', Math.hypot(s.positionsX[0] - s.positionsX[1], s.positionsZ[0] - s.positionsZ[1]) > 0.01);
  for (let k = 0; k < 90; k += 1) s.step(1 / 60);
  const dist = Math.hypot(s.positionsX[0] - s.positionsX[1], s.positionsZ[0] - s.positionsZ[1]);
  check('crowd: separation settles at ≥ minD − slop (0.82)', dist >= 0.82 - 1e-3 && dist < 0.9, dist.toFixed(4));
  check('crowd: separation finite & overlaps 0', [s.positionsX[0], s.positionsZ[0], s.positionsX[1], s.positionsZ[1]].every(Number.isFinite) && s.measure().overlaps === 0);
  const s2 = createCrowdRVO({ capacity: 16, separationStrength: 0, avoidance: 0 });
  s2.addAgent(0, 0, { prefSpeed: 0, goalX: 0, goalZ: 0 }); s2.addAgent(0.05, 0, { prefSpeed: 0, goalX: 0.05, goalZ: 0 });
  for (let k = 0; k < 10; k += 1) s2.step(1 / 60);
  check('crowd: separationStrength 0 → stays overlapped', Math.hypot(s2.positionsX[0] - s2.positionsX[1], s2.positionsZ[0] - s2.positionsZ[1]) < 0.051);
}

{
  // 경계 클램프
  const s = createCrowdRVO({ capacity: 8, bounds: { minX: -2, maxX: 2, minZ: -2, maxZ: 2 } });
  s.addAgent(0, 0, { radius: 0.4, maxSpeed: 3, prefSpeed: 2, goalX: 10, goalZ: 0 });
  for (let k = 0; k < 300; k += 1) s.step(1 / 60);
  const a = s.getAgent(0);
  check('crowd: bounds clamp to maxX − radius & zero outward velocity', near(a.x, 1.6, 1e-4) && a.vx === 0, a.x);
  check('crowd: setBounds runtime accepted & invalid rejected', s.setBounds({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }) === true && s.setBounds({ minX: 1 }) === false && s.setBounds(null) === true);
}

{
  // 44마리 몰림 — OFF(전원 겹침) vs ON(겹침 0 · 거리비 ≥ 0.98 · 목표 반경 팩)
  const arcSpawn = (i, n) => { const a = -0.9 + (i / (n - 1)) * 1.8 + Math.PI; const r = 7.5 + (i % 3) * 0.8; return [Math.cos(a) * r, Math.sin(a) * r]; };
  const build = (n, opts) => {
    const s = createCrowdRVO(Object.assign({ capacity: 64 }, opts));
    for (let i = 0; i < n; i += 1) { const p = arcSpawn(i, n); s.addAgent(p[0], p[1], { radius: 0.42, maxSpeed: 3.2, prefSpeed: 2.2, goalX: 0, goalZ: 0 }); }
    return s;
  };
  const off = build(44, { avoidance: 0 });
  const on = build(44);
  for (let k = 0; k < 420; k += 1) { off.step(1 / 60); on.step(1 / 60); }
  const mOff = off.measure(); const mOn = on.measure();
  check('crowd OFF: collapses into one blob (overlaps ≥ 900 · meanGoalDist < 0.01)', mOff.overlaps >= 900 && mOff.meanGoalDist < 0.01, JSON.stringify(mOff));
  check('crowd ON: zero overlaps after 7s swarm', mOn.overlaps === 0, JSON.stringify(mOn));
  check('crowd ON: min distance ratio ≥ 0.98 (packed, no sinking)', mOn.minDistRatio >= 0.98, mOn.minDistRatio);
  check('crowd ON: packed disc around goal (1.8 ≤ meanGoalDist ≤ 4.0)', mOn.meanGoalDist >= 1.8 && mOn.meanGoalDist <= 4.0, mOn.meanGoalDist);
  check('crowd ON: all finite & inside spawn span', (() => { for (let i = 0; i < 44; i += 1) { if (!Number.isFinite(on.positionsX[i]) || !Number.isFinite(on.positionsZ[i])) return false; if (Math.hypot(on.positionsX[i], on.positionsZ[i]) > 14) return false; } return true; })());
  check('crowd ON: contacts (touching within slop) limited', mOn.contacts < 44, mOn.contacts);

  // 결정론 — 같은 초기 조건 → 비트 일치
  const again = build(44);
  for (let k = 0; k < 420; k += 1) again.step(1 / 60);
  let same = true;
  for (let i = 0; i < 44; i += 1) if (again.positionsX[i] !== on.positionsX[i] || again.positionsZ[i] !== on.positionsZ[i]) same = false;
  check('crowd: bit-exact deterministic across runs', same);

  // 성능 — 50마리 평균 step < 0.1ms (워밍업 후 300스텝)
  const perf = build(50);
  for (let k = 0; k < 40; k += 1) perf.step(1 / 60);
  const t0 = performance.now();
  for (let k = 0; k < 300; k += 1) perf.step(1 / 60);
  const avg = (performance.now() - t0) / 300;
  console.log('  [perf] 50 agents ORCA+separation avg ms/step = ' + avg.toFixed(4));
  check('crowd: 50 agents < 0.1ms per step', avg < 0.1, avg.toFixed(4));
  check('crowd: perf run still overlap-free', perf.measure().overlaps === 0 && perf.measure().minDistRatio >= 0.98);

  // 안정성 — 2000스텝 뒤에도 NaN 없음 · 속도 상한 유지
  for (let k = 0; k < 1580; k += 1) on.step(1 / 60);
  let ok = true;
  for (let i = 0; i < 44; i += 1) {
    if (!Number.isFinite(on.positionsX[i]) || !Number.isFinite(on.positionsZ[i]) || !Number.isFinite(on.velocitiesX[i])) ok = false;
    if (Math.hypot(on.velocitiesX[i], on.velocitiesZ[i]) > 3.2 + 1e-3) ok = false;
  }
  check('crowd: 2000 steps stable (finite · speed cap)', ok && on.measure().overlaps === 0, JSON.stringify(on.measure()));
}

/* ════════════════════ 결과 ════════════════════ */
console.log('\n════════════════════════════════════════');
console.log('  v4.9 part4 contract: ' + pass + ' PASS · ' + fail + ' FAIL');
console.log('════════════════════════════════════════');
if (fail > 0) process.exit(1);
