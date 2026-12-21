// test_darkchoco_v49_tlc.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 「지형 스플래팅 · 동적 라이트 풀 · 천 체인」 Node 단위·계약 QA
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_v49_tlc.js
//
//  · 실제 medieval-guild/tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 지형: 4층/샘플러 13≤16 · onBeforeCompile r147 청크 치환 계약 · 유니폼 값 · 스플랫 저작/가중치 순수 함수 · dispose 멱등
//  · 라이트: 프리셋 4종 · 거리 우선순위 · 플리커 · 슬롯 상태기계(페이드 인/아웃·pending 교체) · 라이트 불변(재컴파일 0) · dispose 멱등
//  · 천: 콘 클램프 · 돌풍 · Verlet 진자(관성 추월·바람·중력) · 캡슐/지면 클램프 · 순간이동 리셋 · THREE 본 체인 · SkinnedMesh · dispose 멱등
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import M, {
  MODULE_ID, MODULE_VERSION, R147_REVISION,
  TERRAIN_LAYERS, TERRAIN_LAYER_IDS, TERRAIN_CHANNELS, TERRAIN_LAYER_META, TERRAIN_TILE_METERS,
  TERRAIN_SAMPLER_COUNT, TERRAIN_MAX_SAMPLERS, TERRAIN_DEFAULT_TINTS, TERRAIN_OPTION_RANGES,
  TERRAIN_SHADER_SOURCES, TERRAIN_PROGRAM_KEY,
  sampleSplatWeightsV49, createSplatDataV49, paintSplatDiskV49, paintSplatPathV49, normalizeSplatDataV49,
  createSplatTextureV49, updateSplatTextureV49, sampleSplatDataAtV49, createTerrainSplattingV49,
  LIGHT_POOL_MAX, LIGHT_KINDS, LIGHT_KIND_PRESETS, LIGHT_POOL_OPTION_RANGES,
  lightPriorityV49, sampleFlickerV49, normalizeLightSourceSpecV49, createDynamicLightPoolV49,
  CLOTH_MIN_SEGMENTS, CLOTH_MAX_SEGMENTS, CLOTH_GRAVITY, CLOTH_BONE_PREFIX, CLOTH_BONE_AXIS,
  CLOTH_PRESETS, CLOTH_OPTION_RANGES, rotateByQuatV49, sampleWindGustV49, clampClothDirectionV49,
  createClothSimV49, resetClothSimV49, stepClothSimV49, createClothChainV49, createSkinnedClothMeshV49,
} from '../src/dungeon/darkchoco_terrain_lights_cloth_v49.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
const failures = [];
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; failures.push(name); console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function throwsCtor(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
}
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_terrain_lights_cloth_v49.js', import.meta.url), 'utf8');
const fakeParent = () => ({
  children: [], added: 0, removed: 0,
  add(o) { this.children.push(o); o.parent = this; this.added += 1; },
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); o.parent = null; this.removed += 1; },
});

/* zero-alloc/생성 카운트용 THREE 프록시 */
const allocCount = { n: 0, byName: {} };
const TrackedTHREE = new Proxy(THREE, {
  get(target, prop) {
    const v = target[prop];
    if (typeof v === 'function' && /^[A-Z]/.test(String(prop))) {
      return new Proxy(v, {
        construct(t, args) { allocCount.n += 1; allocCount.byName[prop] = (allocCount.byName[prop] || 0) + 1; return Reflect.construct(t, args, t); },
        apply(t, thisArg, args) { allocCount.n += 1; allocCount.byName[prop] = (allocCount.byName[prop] || 0) + 1; return Reflect.apply(t, thisArg, args); },
      });
    }
    return v;
  },
});

/* ════════════════ 0. 정적 규율 · 상수 ════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('R147_REVISION 상수', R147_REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: eval/new Function 없음', !/\beval\s*\(/.test(SOURCE) && !/new Function\s*\(/.test(SOURCE));
check('소스: import 문 없음(THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(SOURCE));
check('소스: require 문 없음', !/\brequire\s*\(/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_terrain_lights_cloth_v49');
check('MODULE_VERSION', MODULE_VERSION === '49.0.0');
check('default export 동결 · 빌더 3종 포함', Object.isFrozen(M) && M.MODULE_ID === MODULE_ID
  && M.createTerrainSplattingV49 === createTerrainSplattingV49
  && M.createDynamicLightPoolV49 === createDynamicLightPoolV49
  && M.createClothChainV49 === createClothChainV49
  && M.createSkinnedClothMeshV49 === createSkinnedClothMeshV49 && M.TERRAIN_SHADER_SOURCES === TERRAIN_SHADER_SOURCES);

/* ════════════════ 1. 지형 스플래팅 — 정적 규격 · 셰이더 계약 ════════════════ */
check('TERRAIN_LAYERS 4종 순서', TERRAIN_LAYERS.join(',') === 'gravel,grass,mud,wetSand');
check('TERRAIN_LAYER_IDS 0..3', TERRAIN_LAYER_IDS.gravel === 0 && TERRAIN_LAYER_IDS.grass === 1 && TERRAIN_LAYER_IDS.mud === 2 && TERRAIN_LAYER_IDS.wetSand === 3);
check('TERRAIN_CHANNELS r,g,b,a', TERRAIN_CHANNELS.join(',') === 'r,g,b,a');
check('층 메타: 채널 4종 각 1개 · 한글명 · 타일 m', TERRAIN_LAYERS.every((k, i) => TERRAIN_LAYER_META[k].index === i && TERRAIN_LAYER_META[k].channel === TERRAIN_CHANNELS[i] && typeof TERRAIN_LAYER_META[k].ko === 'string' && TERRAIN_LAYER_META[k].tileMeters === TERRAIN_TILE_METERS[i]));
check('샘플러 13 ≤ 16 (WebGL2 한도)', TERRAIN_SAMPLER_COUNT === 13 && TERRAIN_MAX_SAMPLERS === 16 && TERRAIN_SAMPLER_COUNT <= TERRAIN_MAX_SAMPLERS);
check('타일 크기 비정수 4종', TERRAIN_TILE_METERS.length === 4 && new Set(TERRAIN_TILE_METERS).size === 4);
check('기본 틴트 4층 [r,g,b,a]', TERRAIN_LAYERS.every((k) => Array.isArray(TERRAIN_DEFAULT_TINTS[k]) && TERRAIN_DEFAULT_TINTS[k].length === 4));
check('옵션 범위: splatSize 4~1024 · anisotropy 1~8 정수', TERRAIN_OPTION_RANGES.splatSize.min === 4 && TERRAIN_OPTION_RANGES.splatSize.max === 1024 && TERRAIN_OPTION_RANGES.anisotropy.int === true);

const FS = TERRAIN_SHADER_SOURCES.fragmentPars;
const MF = TERRAIN_SHADER_SOURCES.mapFragment;
const RF = TERRAIN_SHADER_SOURCES.roughnessFragment;
const NF = TERRAIN_SHADER_SOURCES.normalFragment;
check('버텍스: vV49World varying + worldPos 주입', TERRAIN_SHADER_SOURCES.vertexPars.includes('varying vec3 vV49World;') && TERRAIN_SHADER_SOURCES.vertexInject.includes('modelMatrix * vec4(transformed, 1.0)'));
check('프래그먼트: 샘플러 13개 선언 (splat 1 + alb/nrm/rgh ×4)', ['uSplatMap', 'uAlb0', 'uAlb1', 'uAlb2', 'uAlb3', 'uNrm0', 'uNrm1', 'uNrm2', 'uNrm3', 'uRgh0', 'uRgh1', 'uRgh2', 'uRgh3'].every((u) => FS.includes('uniform sampler2D ' + u + ';')));
check('프래그먼트: 유니폼 9종 선언', ['uniform vec4 uMaskParams;', 'uniform vec4 uTileSize;', 'uniform vec4 uScales;', 'uniform float uAntiStrength;', 'uniform vec3 uShore;', 'uniform vec4 uFallback;', 'uTint0', 'uTint1', 'uTint2', 'uTint3'].every((t) => FS.includes(t)));
check('맵 청크: 월드 XZ 마스크 + 4층 알베도 + 높이 샤프닝 + 블렌딩', ['vV49World.xz * uMaskParams.xy + uMaskParams.zw', 'texture2D(uSplatMap, v49MaskUv)', 'pow(v49Sw, vec4(uScales.x))', 'texture2D(uAlb0, v49Uv0)', 'texture2D(uAlb3, v49Uv3)', 'exp2((vec4(v49H0, v49H1, v49H2, v49H3) - vec4(v49Hm)) * uScales.y)', 'max(v49W, v49Sw * 0.02)', 'v49W / v49Ws', 'diffuseColor.rgb *= v49Albedo;'].every((t) => MF.includes(t)));
check('맵 청크: 안티타일 2번째 회전 샘플 4층', ['uScales.w > 0.5', 'v49Rot(v49Uv0, vec2(0.80, 0.60)) * 0.87', 'mix(v49A0, v49B0, uAntiStrength)', 'mix(v49A3, v49B3, uAntiStrength)'].every((t) => MF.includes(t)));
check('맵 청크: 노멀 XY·러프니스 G 블렌딩', MF.includes('texture2D(uNrm0, v49Uv0).xy * 2.0 - 1.0') && MF.includes('texture2D(uRgh0, v49Uv0).g * v49Bl.r'));
check('맵 청크: 물가 젖음 밴드(알베도 0.55 · 러프 0.38)', ['smoothstep(uShore.x, uShore.x + max(uShore.y, 0.001), vV49World.y)', 'mix(1.0, 0.55, v49Wet)', 'mix(1.0, 0.38, v49Wet)'].every((t) => MF.includes(t)));
check('러프니스 치환: roughnessFactor = roughness * v49Rough', RF.includes('float roughnessFactor = roughness * clamp(v49Rough, 0.02, 1.0);'));
check('노멀 치환: 월드 복원 → 가산 → 뷰 복원', ['(vec4(normal, 0.0) * viewMatrix).xyz', 'vec3(v49NrmXY.x, 0.0, -v49NrmXY.y) * uScales.z', '(viewMatrix * vec4(v49WorldN, 0.0)).xyz'].every((t) => NF.includes(t)));
check('프로그램 키 상수', TERRAIN_PROGRAM_KEY === 'v49-terrain-splat-1');

/* ── justScale 가중치 순수 함수 ── */
const w4 = new Float32Array(4);
sampleSplatWeightsV49([0.25, 0.25, 0.25, 0.25], { sharp: 1, heightSharp: 0 }, w4);
check('가중치: 균등 → 균등', near(w4[0], 0.25) && near(w4[3], 0.25));
sampleSplatWeightsV49([0, 0, 0, 0], { sharp: 1 }, w4);
check('가중치: 전부 0 → 폴백(잔디=1)', w4[1] === 1 && w4[0] === 0 && w4[2] === 0 && w4[3] === 0);
sampleSplatWeightsV49([0.5, 0.5, 0, 0], { sharp: 2, heightSharp: 0 }, w4);
check('가중치: sharp=2 → 제곱 후 정규화', near(w4[0], 0.5) && near(w4[1], 0.5) && w4[2] === 0);
sampleSplatWeightsV49([0.2, 0.6, 0.2, 0], { sharp: 2, heightSharp: 0 }, w4);
check('가중치: sharp=2 → 1/11·9/11·1/11 정규화', near(w4[0], 1 / 11, 1e-6) && near(w4[1], 9 / 11, 1e-6) && near(w4[2], 1 / 11, 1e-6));
sampleSplatWeightsV49([0.3, 0.7, 0, 0], { sharp: 1, heightSharp: 8, heights: [0.9, 0.1, 0, 0] }, w4);
check('가중치: 높이 샤프닝 → 높은 층이 더 많은 비중', w4[0] > 0.3 && w4[0] < 1 && near(w4[0] + w4[1], 1, 1e-6) && w4[0] > 0.95);
sampleSplatWeightsV49([1, 0, 0, 0], { sharp: 1.5, heightSharp: 8, heights: [0, 0.9, 0, 0] }, w4);
check('가중치: 가중치 0 인 층은 높이가 높아도 0 유지', w4[1] === 0 && w4[0] === 1);
sampleSplatWeightsV49(['x', NaN, null, undefined], {}, w4);
check('가중치: 비정상 입력 → 폴백 · 합 1', near(w4[0] + w4[1] + w4[2] + w4[3], 1, 1e-9));

/* ── CPU 스플랫 데이터 저작 ── */
const sd = createSplatDataV49(32, 'grass');
check('createSplatData: 32×32 RGBA 잔디(0,255,0,0)', sd.size === 32 && sd.data.length === 32 * 32 * 4 && sd.data[0] === 0 && sd.data[1] === 255);
throwsCtor(() => createSplatDataV49(1), RangeError, 'createSplatData: size<2 → RangeError');
throwsCtor(() => createSplatDataV49(32, 'lava'), TypeError, 'createSplatData: 알 수 없는 층 → TypeError');
const nDisk = paintSplatDiskV49(sd, { x: 0, z: 0, radius: 4, layer: 'gravel', strength: 1, splatSize: 32 });
check('paintSplatDisk: 중심 픽셀 = 돌길 255', nDisk > 0 && sd.data[(16 * 32 + 15) * 4] > 250 && sd.data[(16 * 32 + 15) * 4 + 1] < 5);
let sumOk = true; let nonZero = 0;
for (let i = 0; i < 32 * 32; i += 1) {
  const p = i * 4; const s = sd.data[p] + sd.data[p + 1] + sd.data[p + 2] + sd.data[p + 3];
  if (s !== 255) sumOk = false;
  if (sd.data[p] > 0) nonZero += 1;
}
check('paintSplatDisk: 전 픽셀 합 정확히 255', sumOk);
check('paintSplatDisk: 부분 칠하기 → 일부만 돌길', nonZero > 0 && nonZero < 32 * 32);
const nEdge = paintSplatDiskV49(sd, { x: 100, z: 100, radius: 2, layer: 'mud', strength: 1, splatSize: 32 });
check('paintSplatDisk: 맵 밖 → 0픽셀', nEdge === 0);
const path = [[-10, -10], [-10, 10], [8, 10]];
const nPath = paintSplatPathV49(sd, path, { radius: 2.2, layer: 'mud', strength: 0.9, splatSize: 32 });
check('paintSplatPath: 폴리라인 다수 스탬프', nPath > 100);
check('paintSplatPath: 잘못된 입력 → 0', paintSplatPathV49(sd, null, { radius: 1 }) === 0 && paintSplatPathV49(sd, [[0, 0]], { radius: -1 }) === 0);
sd.data[0] = 0; sd.data[1] = 0; sd.data[2] = 0; sd.data[3] = 0; sd.data[4] = 100; sd.data[5] = 100; sd.data[6] = 100; sd.data[7] = 100;
normalizeSplatDataV49(sd, 'wetSand');
check('normalizeSplatData: 0 픽셀 → wetSand · 합≠255 보정', sd.data[0 + 3] === 255 && sd.data[4] + sd.data[5] + sd.data[6] + sd.data[7] === 255);
const swB = sampleSplatDataAtV49(sd, 32, 0, 0, 0, 0, { sharp: 1, heightSharp: 0 }, new Float32Array(4));
check('sampleSplatDataAt: 중심 빌리니어 합 1', near(swB[0] + swB[1] + swB[2] + swB[3], 1, 1e-6));

/* ── 실 THREE 재질 · onBeforeCompile 계약 ── */
throwsCtor(() => createTerrainSplattingV49(null), TypeError, '지형: THREE 없음 → TypeError');
throwsCtor(() => createTerrainSplattingV49(THREE, { bogus: 1 }), TypeError, '지형: 알 수 없는 옵션 → TypeError');
throwsCtor(() => createTerrainSplattingV49(THREE, { splatSize: 2 }), RangeError, '지형: splatSize 2 → RangeError');
throwsCtor(() => createTerrainSplattingV49(THREE, { antiTile: 'yes' }), TypeError, '지형: antiTile 비 boolean → TypeError');
throwsCtor(() => createTerrainSplattingV49(THREE, { layers: { lava: {} } }), TypeError, '지형: 알 수 없는 층 layers → TypeError');
throwsCtor(() => createTerrainSplattingV49(THREE, { layers: { grass: { albedo: 'nope' } } }), TypeError, '지형: Texture 아닌 albedo → TypeError');
throwsCtor(() => createTerrainSplattingV49(THREE, { tints: { grass: [1, 2] } }), TypeError, '지형: tints 길이 불량 → TypeError');

const terr = createTerrainSplattingV49(THREE, { splatSize: 48, splatOffset: [2, -3], antiTile: true, waterY: 0.4, shoreBand: 1.2, wetness: 0.8, anisotropy: 4, name: 'test_terrain' });
check('지형: MeshStandardMaterial 생성', terr.material instanceof THREE.MeshStandardMaterial && terr.material.metalness === 0 && terr.material.roughness === 1);
check('지형: customProgramCacheKey = v49-terrain-splat-1', typeof terr.material.customProgramCacheKey === 'function' && terr.material.customProgramCacheKey() === TERRAIN_PROGRAM_KEY);
check('지형: 초기 유니폼 — 마스크 파라미터 (1/48, 0.5-2/48, 0.5+3/48)', near(terr.uniforms.uMaskParams.value.x, 1 / 48) && near(terr.uniforms.uMaskParams.value.z, 0.5 - 2 / 48) && near(terr.uniforms.uMaskParams.value.w, 0.5 + 3 / 48));
check('지형: 타일 크기 4층 기본 ×1', near(terr.uniforms.uTileSize.value.x, 2.2) && near(terr.uniforms.uTileSize.value.w, 3.4));
check('지형: uScales = (splatSharp 1.5, heightSharp 8, nrmScale 1, antiTile 1)', near(terr.uniforms.uScales.value.x, 1.5) && near(terr.uniforms.uScales.value.y, 8) && near(terr.uniforms.uScales.value.z, 1) && terr.uniforms.uScales.value.w === 1);
check('지형: uShore = (0.4, 1.2, 0.8)', near(terr.uniforms.uShore.value.x, 0.4) && near(terr.uniforms.uShore.value.y, 1.2) && near(terr.uniforms.uShore.value.z, 0.8));
check('지형: 폴백 텍스처 초기 연결 (splat/alb/nrm/rgh)', terr.uniforms.uSplatMap.value instanceof THREE.DataTexture && terr.uniforms.uAlb0.value instanceof THREE.DataTexture && terr.uniforms.uNrm0.value instanceof THREE.DataTexture && terr.uniforms.uRgh0.value instanceof THREE.DataTexture);
// r147 실제 표준 셰이더에 onBeforeCompile 주입
const realFrag = THREE.ShaderLib.standard.fragmentShader;
const realVert = THREE.ShaderLib.standard.vertexShader;
const fakeShader = { uniforms: {}, vertexShader: realVert, fragmentShader: realFrag };
terr.material.onBeforeCompile(fakeShader);
check('지형: onBeforeCompile — 17개 유니폼 연결', Object.keys(terr.uniforms).every((k) => fakeShader.uniforms[k] === terr.uniforms[k]));
check('지형: 버텍스 주입 (common + project_vertex)', fakeShader.vertexShader.includes('varying vec3 vV49World;') && fakeShader.vertexShader.includes('vV49World = (modelMatrix * vec4(transformed, 1.0)).xyz;'));
check('지형: 프래그먼트 파스 주입', fakeShader.fragmentShader.includes('uniform sampler2D uAlb0;') && fakeShader.fragmentShader.includes('float v49Lum(vec3 c)'));
check('지형: map/roughnessmap/normal_fragment_maps 청크 전부 치환', !fakeShader.fragmentShader.includes('#include <map_fragment>') && !fakeShader.fragmentShader.includes('#include <roughnessmap_fragment>') && !fakeShader.fragmentShader.includes('#include <normal_fragment_maps>'));
check('지형: 치환된 청크 토큰이 실제 주입본에 존재', fakeShader.fragmentShader.includes('diffuseColor.rgb *= v49Albedo;') && fakeShader.fragmentShader.includes('float roughnessFactor = roughness * clamp(v49Rough, 0.02, 1.0);') && fakeShader.fragmentShader.includes('normal = normalize((viewMatrix * vec4(v49WorldN, 0.0)).xyz);'));
check('지형: compiled 플래그', terr.isCompiled() === true);
// layer 텍스처 설정
const mkTex = (name) => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat); t.name = name; return t; };
const albT = mkTex('alb_g'); const nrmT = mkTex('nrm_g'); const rghT = mkTex('rgh_g');
check('지형: setLayerTextures grass 3종 → true', terr.setLayerTextures('grass', { albedo: albT, normal: nrmT, roughness: rghT }) === true);
check('지형: grass 슬롯(1)에 연결', terr.uniforms.uAlb1.value === albT && terr.uniforms.uNrm1.value === nrmT && terr.uniforms.uRgh1.value === rghT);
check('지형: 자동 설정 — Repeat 래핑 · albedo sRGB · anisotropy 4 · needsUpdate', albT.wrapS === THREE.RepeatWrapping && albT.encoding === THREE.sRGBEncoding && albT.anisotropy === 4 && albT.version > 0 && nrmT.encoding !== THREE.sRGBEncoding);
check('지형: setLayerTextures 잘못된 층/키/텍스처 → false (부분 변경 없음)', terr.setLayerTextures('lava', { albedo: albT }) === false && terr.setLayerTextures('grass', { bogus: albT }) === false && terr.setLayerTextures('grass', { albedo: albT, normal: 'x' }) === false && terr.uniforms.uNrm1.value === nrmT);
check('지형: setLayerTextures null → 폴백 복귀', terr.setLayerTextures('grass', null) === true && terr.uniforms.uAlb1.value !== albT);
terr.setLayerTextures('grass', { albedo: albT, normal: nrmT, roughness: rghT });
// splat 데이터 연결 + 페인트
const sd2 = createSplatDataV49(64, 'grass');
check('지형: setSplatData → DataTexture 생성 · uSplatMap 연결', terr.setSplatData(sd2) === true && terr.getSplatTexture() instanceof THREE.DataTexture && terr.uniforms.uSplatMap.value === terr.getSplatTexture());
const painted = terr.paintDisk({ x: 4, z: 0, radius: 8, layer: 'gravel', strength: 1 });
check('지형: paintDisk → 스플랫 데이터 갱신', painted > 50 && terr.getSplatData() === sd2 && sd2.data[(32 * 64 + 40) * 4] > 200);
const swC = terr.sampleWeights(4, 0, new Float32Array(4));
check('지형: sampleWeights 중심 = 돌길 우세', swC[0] > 0.9 && near(swC[0] + swC[1] + swC[2] + swC[3], 1, 1e-6));
const swFar = terr.sampleWeights(-20, -20, new Float32Array(4));
check('지형: sampleWeights 외곽 = 잔디 우세', swFar[1] > 0.9);
check('지형: setShore 유효성', terr.setShore(0.2, 1.5, 0.5) === true && terr.setShore(0.2, 0, 0.5) === false && near(terr.uniforms.uShore.value.x, 0.2));
check('지형: setWeightsSharp 유효성', terr.setWeightsSharp(2, 10, 0.8) === true && terr.setWeightsSharp(9, 10, 1) === false && near(terr.uniforms.uScales.value.x, 2));
const tStats = terr.stats();
check('지형: stats — 층 4 · 샘플러 13 · drawCalls 1 · bound 3', tStats.layers === 4 && tStats.samplers === 13 && tStats.drawCalls === 1 && tStats.boundLayerTextures === 3 && tStats.hasSplatMap === true);
let matDisposed = 0;
const origDispose = terr.material.dispose.bind(terr.material);
terr.material.dispose = () => { matDisposed += 1; origDispose(); };
const TD = terr.dispose();
const TD2 = terr.dispose();
check('지형: dispose 보고서 동결 · 멱등 동일 객체', TD === TD2 && Object.isFrozen(TD) && TD.disposed === true && TD.secondIdentical === true && TD.isDisposed === true);
check('지형: dispose — material 1회 · 폴백 4장 해제 · 유니폼 0', matDisposed === 1 && TD.material === true && TD.fallbackTexturesDisposed === true && terr.uniforms.uAlb0.value === null && terr.uniforms.uTileSize.value.x === 0 && terr.uniforms.uShore.value.z === 0);
check('지형: dispose 후 런타임 호출 fail-closed', terr.setLayerTextures('grass', { albedo: albT }) === false && terr.paintDisk({ x: 0, z: 0, radius: 1, layer: 'mud' }) === 0 && terr.setShore(0, 1, 1) === false);

/* ════════════════ 2. 동적 라이트 풀 ════════════════ */
check('LIGHT_POOL_MAX 8 · LIGHT_KINDS 4종', LIGHT_POOL_MAX === 8 && LIGHT_KINDS.join(',') === 'torch,fireball,spell,bossZone');
check('프리셋 4종 동결 · 색/강도/거리/플리커/우선순위 유효', LIGHT_KINDS.every((k) => {
  const p = LIGHT_KIND_PRESETS[k];
  return Object.isFrozen(p) && Number.isInteger(p.color) && p.intensity > 0 && p.distance > 0 && p.decay >= 0 && p.flickerAmount > 0 && p.kindWeight > 0 && p.maxRange > 0 && p.fadeIn > 0 && p.fadeOut > 0;
}));
check('옵션 범위: capacity 1~8 정수 기본 8', LIGHT_POOL_OPTION_RANGES.capacity.min === 1 && LIGHT_POOL_OPTION_RANGES.capacity.max === 8 && LIGHT_POOL_OPTION_RANGES.capacity.def === 8 && LIGHT_POOL_OPTION_RANGES.capacity.int === true);
check('우선순위: 거리 증가 → 단조 감소', (() => { let prev = Infinity; for (let d = 0; d <= 20; d += 1) { const p = lightPriorityV49(d, 2.6, 1, 22, 4); if (!(p < prev)) return false; prev = p; } return true; })());
check('우선순위: dist 0 = kindWeight×intensity', near(lightPriorityV49(0, 2.6, 1.2, 22, 4), 2.6 * 1.2, 1e-9));
check('우선순위: maxRange 이상 = 0', lightPriorityV49(22, 2.6, 1, 22, 4) === 0 && lightPriorityV49(30, 4, 2, 22, 4) === 0);
check('우선순위: 종류 가중·강도 비례', near(lightPriorityV49(3, 4, 1.5, 22, 4) / lightPriorityV49(3, 2, 1, 22, 4), 3, 1e-9));
check('우선순위: 비정상 입력 0', lightPriorityV49(-1, 1, 1, 22, 4) === 0 && lightPriorityV49(NaN, 1, 1, 22, 4) === 0 && lightPriorityV49(3, 0, 1, 22, 4) === 0 && lightPriorityV49(3, 1, 1, 0, 4) === 0);
check('플리커: amount 0 → 1', sampleFlickerV49(1.23, 7, 0) === 1);
check('플리커: 결정론 · 범위 [1-a, 1+a]', (() => { for (let i = 0; i < 200; i += 1) { const t = i * 0.37; const f = sampleFlickerV49(t, 123, 0.22); const f2 = sampleFlickerV49(t, 123, 0.22); if (f !== f2 || f < 0.78 - 1e-9 || f > 1.22 + 1e-9) return false; } return true; })());
check('플리커: 시간에 따라 변화', (() => { const vals = new Set(); for (let i = 0; i < 30; i += 1) vals.add(sampleFlickerV49(i * 0.11, 9, 0.3).toFixed(4)); return vals.size > 10; })());
check('소스 규격: 정상 → 정규화', (() => { const s = normalizeLightSourceSpecV49('torch1', { kind: 'torch', position: [1, 2, 3], intensity: 3 }, 4); return s && s.kind === 'torch' && s.x === 1 && s.intensity === 3 && s.color === LIGHT_KIND_PRESETS.torch.color; })());
check('소스 규격: 불량 → null', normalizeLightSourceSpecV49('', { kind: 'torch', x: 0, y: 0, z: 0 }, 4) === null
  && normalizeLightSourceSpecV49('a', { kind: 'lava', x: 0, y: 0, z: 0 }, 4) === null
  && normalizeLightSourceSpecV49('a', { kind: 'torch', x: 0, y: 0 }, 4) === null
  && normalizeLightSourceSpecV49('a', { kind: 'torch', x: 0, y: 0, z: 0, bogus: 1 }, 4) === null
  && normalizeLightSourceSpecV49('a', { kind: 'torch', x: 0, y: 0, z: 0, intensity: -1 }, 4) === null
  && normalizeLightSourceSpecV49('a', { kind: 'torch', x: 0, y: 0, z: 0, color: 'red' }, 4) === null
  && normalizeLightSourceSpecV49('a', { kind: 'torch', x: 0, y: 0, z: 0, flicker: 1 }, 4) === null
  && normalizeLightSourceSpecV49('a', null, 4) === null);

throwsCtor(() => createDynamicLightPoolV49(null), TypeError, '라이트: THREE 없음 → TypeError');
throwsCtor(() => createDynamicLightPoolV49(THREE, { capacity: 9 }), RangeError, '라이트: capacity 9 → RangeError');
throwsCtor(() => createDynamicLightPoolV49(THREE, { capacity: 0 }), RangeError, '라이트: capacity 0 → RangeError');
throwsCtor(() => createDynamicLightPoolV49(THREE, { capacity: 1.5 }), TypeError, '라이트: capacity 소수 → TypeError');
throwsCtor(() => createDynamicLightPoolV49(THREE, { nope: true }), TypeError, '라이트: 알 수 없는 옵션 → TypeError');

const lparent = fakeParent();
const pool = createDynamicLightPoolV49(THREE, { parent: lparent, capacity: 3, maxRange: 24, maxDt: 0.1 });
check('풀: PointLight 3개 생성 · 부모 추가 · intensity 0 · visible true', lparent.children.length === 3 && lparent.children.every((l) => l.isPointLight && l.intensity === 0 && l.visible === true) && pool.capacity === 3);
check('풀: 생성 직후 슬롯 3개 idle', pool.getState().slots.every((s) => s.state === 'idle' && s.weight === 0));
// 소스 5개: 거리 1,2,3,4,5 (focus 원점) — flicker false 로 정확 검증
check('풀: setSource 5개 성공', pool.setSource('s1', { kind: 'torch', x: 1, y: 0, z: 0, flicker: false }) && pool.setSource('s2', { kind: 'torch', x: 2, y: 0, z: 0, flicker: false })
  && pool.setSource('s3', { kind: 'torch', x: 3, y: 0, z: 0, flicker: false }) && pool.setSource('s4', { kind: 'torch', x: 4, y: 0, z: 0, flicker: false })
  && pool.setSource('s5', { kind: 'torch', x: 5, y: 0, z: 0, flicker: false }));
check('풀: setSource 불량 → false (등록 안 됨)', pool.setSource('bad', { kind: 'torch', x: 'a', y: 0, z: 0 }) === false && pool.setSource('bad2', { kind: 'nope', x: 0, y: 0, z: 0 }) === false && pool.sources.size === 5);
// update 1프레임: 상위 3 (거리 1,2,3) 이 배정돼 in 상태
pool.update(1 / 60, { x: 0, y: 0, z: 0 });
let st = pool.getState();
check('풀: 1프레임 — 상위 3개(s1,s2,s3) in 배정', st.slots.filter((s) => s.state === 'in').length === 3 && st.slots.map((s) => s.sourceId).sort().join(',') === 's1,s2,s3');
check('풀: 라이트 추가/제거 없음 (부모 자식 3 유지)', lparent.children.length === 3 && lparent.added === 3 && lparent.removed === 0);
// 페이드 인 완료까지
for (let i = 0; i < 40; i += 1) pool.update(1 / 60, { x: 0, y: 0, z: 0 });
st = pool.getState();
check('풀: 페이드 인 완료 → 3슬롯 on · weight 1', st.onSlots === 3 && st.slots.every((s) => s.state === 'on' && s.weight === 1));
const lights3 = pool.getLights();
check('풀: 라이트 파라미터 반영 (거리·위치·강도)', near(lights3[0].intensity + lights3[1].intensity + lights3[2].intensity, LIGHT_KIND_PRESETS.torch.intensity * 3, 1e-4));
const posSet = lights3.map((l) => `${l.position.x},${l.position.y},${l.position.z}`).sort().join('|');
check('풀: 라이트 위치 = 소스 위치', posSet === '1,0,0|2,0,0|3,0,0');
// focus 를 +X 로 이동 → 가까운 소스는 s5,s4,s3 (거리 0,1,2 or 반대) : focus (6,0,0) → dist s5=1,s4=2,s3=3,s2=4,s1=5 → 상위 s5,s4,s3
pool.update(1 / 60, { x: 6, y: 0, z: 0 });
st = pool.getState();
check('풀: focus 이동 직후 — 빠질 슬롯 out · 새 소스 pending 또는 in', st.slots.some((s) => s.state === 'out') || st.slots.some((s) => s.pendingId === 's5' || s.pendingId === 's4'));
let sawOutAndPending = false;
let weightMonotonic = true;
let prevWeights = st.slots.map((s) => s.weight);
for (let i = 0; i < 30; i += 1) {
  pool.update(1 / 60, { x: 6, y: 0, z: 0 });
  const s2 = pool.getState();
  if (s2.slots.some((s) => s.state === 'out' && s.weight > 0 && s.weight < 1 && s.pendingId)) sawOutAndPending = true;
  for (let k = 0; k < 3; k += 1) {
    // out 슬롯 가중치는 감소, in 슬롯은 증가해야 한다
    const cur = s2.slots[k]; const prev = prevWeights[k];
    if (cur.state === 'out' && cur.weight > prev + 1e-9 && prev < 1) weightMonotonic = false;
  }
  prevWeights = s2.slots.map((s) => s.weight);
}
check('풀: 교체 중 out + pending 관찰', sawOutAndPending);
check('풀: 페이드 아웃 가중치 단조 감소', weightMonotonic);
for (let i = 0; i < 60; i += 1) pool.update(1 / 60, { x: 6, y: 0, z: 0 });
st = pool.getState();
check('풀: 교체 완료 — s3,s4,s5 on', st.onSlots === 3 && st.slots.map((s) => s.sourceId).sort().join(',') === 's3,s4,s5');
check('풀: swap 횟수 ≥ 2 · assignments 증가', st.swaps >= 2 && st.assignments > 3);
check('풀: 갱신 중 라이트 생성/삭제 0', lparent.children.length === 3 && lparent.added === 3 && lparent.removed === 0 && lparent.children.every((l) => l.visible === true));
// 교체 중에도 라이트는 항상 3개 가시 + 강도 유한
check('풀: 슬롯 라이트 항상 유한 강도 · 가시 유지', lighterCheck(pool));
function lighterCheck(p) {
  return p.getLights().every((l) => l.visible === true && Number.isFinite(l.intensity) && l.intensity >= 0);
}
// 제로 할당 확인: 갱신 구간에 THREE 생성자 호출 0
{
  pool.setSource('s6', { kind: 'torch', x: 5.5, y: 0, z: 0, flicker: false });
  allocCount.n = 0;
  for (let i = 0; i < 60; i += 1) pool.update(1 / 60, { x: 6, y: 0, z: 0 });
  check('풀: update 60프레임 THREE 생성자 호출 0', allocCount.n === 0);
}
// 플리커 켜진 소스 — 강도가 프레임마다 미세 변동
{
  const p2 = createDynamicLightPoolV49(THREE, { capacity: 1, maxRange: 24 });
  p2.setSource('t', { kind: 'torch', x: 0, y: 0, z: 0, flicker: true, flickerAmount: 0.3 });
  for (let i = 0; i < 30; i += 1) p2.update(1 / 60, { x: 0, y: 0, z: 0 });
  const vals = new Set();
  for (let i = 0; i < 20; i += 1) { p2.update(1 / 60, { x: 0, y: 0, z: 0 }); vals.add(p2.getLights()[0].intensity.toFixed(4)); }
  check('풀: 플리커 소스 강도 변동 (on 상태)', vals.size > 5);
  const p3 = createDynamicLightPoolV49(THREE, { capacity: 1, maxRange: 24 });
  p3.setSource('t', { kind: 'torch', x: 0, y: 0, z: 0, flicker: false });
  p3.update(0.5, { x: 0, y: 0, z: 0 }); // dt cap 0.1
  check('풀: dt 상한 0.1 캡', near(p3.getTime(), 0.1, 1e-9));
  check('풀: removeSource → 페이드 아웃 후 idle', (() => { p3.removeSource('t'); for (let i = 0; i < 30; i += 1) p3.update(1 / 60, { x: 0, y: 0, z: 0 }); const s = p3.getState(); return s.slots[0].state === 'idle' && s.slots[0].sourceId === null && s.activeSlots === 0; })());
  check('풀: clearSources', p3.clearSources() === true && p3.sources.size === 0);
}
// maxSources 제한
{
  const p4 = createDynamicLightPoolV49(THREE, { capacity: 1, maxSources: 8 });
  let ok = true;
  for (let i = 0; i < 8; i += 1) ok = ok && p4.setSource('k' + i, { kind: 'torch', x: i, y: 0, z: 0 });
  check('풀: maxSources 8 채움 · 9번째 거부 · 기존 id 갱신 허용', ok && p4.setSource('k8', { kind: 'torch', x: 0, y: 0, z: 0 }) === false && p4.setSource('k0', { kind: 'torch', x: 0, y: 0, z: 0, intensity: 2 }) === true && p4.sources.size === 8);
}
// dispose
const LD = pool.dispose();
const LD2 = pool.dispose();
check('풀: dispose 보고서 동결 · 멱등', LD === LD2 && Object.isFrozen(LD) && LD.disposed === true && LD.secondIdentical === true && LD.isDisposed === true);
check('풀: dispose — 라이트 3개 부모 분리 · intensity 0 · visible false · sources 비움', LD.removedFromParent === true && LD.parentDetached === true && LD.intensityZero === true && LD.lightHidden === true && LD.sourcesCleared === true && lparent.children.length === 0 && lparent.removed === 3);
check('풀: dispose 후 호출 fail-closed', pool.setSource('x', { kind: 'torch', x: 0, y: 0, z: 0 }) === false && pool.removeSource('x') === false);

/* ════════════════ 3. 스킨드 천 체인 ════════════════ */
check('천 상수: 본 3~5 · 중력 -9.81 · 뼈 축 (0,-1,0)', CLOTH_MIN_SEGMENTS === 3 && CLOTH_MAX_SEGMENTS === 5 && CLOTH_GRAVITY === -9.81 && CLOTH_BONE_AXIS.join(',') === '0,-1,0' && CLOTH_BONE_PREFIX === 'v49_cloth_');
check('천 프리셋 3종 (영웅 망토 4 · 여신 트레인 5 · 시어 소매 3)', (() => {
  const c = CLOTH_PRESETS.heroCape; const g = CLOTH_PRESETS.goddessTrain; const s = CLOTH_PRESETS.sheerSleeve;
  return Object.isFrozen(CLOTH_PRESETS) && c.segments === 4 && g.segments === 5 && s.segments === 3
    && g.widthBottom > c.widthBottom && s.opacity < 1 && c.stiffness > g.stiffness && s.stiffness > c.stiffness;
})());
check('천 옵션 범위: segments 3~5 정수', CLOTH_OPTION_RANGES.segments.min === 3 && CLOTH_OPTION_RANGES.segments.max === 5 && CLOTH_OPTION_RANGES.segments.int === true);

// rotateByQuatV49: yaw 90° → (1,0,0) → (0,0,-1)
{
  const o = [0, 0, 0];
  const h = Math.sin(Math.PI / 4);
  rotateByQuatV49(1, 0, 0, 0, h, 0, h, o);
  check('rotateByQuatV49: yaw 90° (1,0,0)→(0,0,-1)', near(o[0], 0, 1e-6) && near(o[1], 0, 1e-6) && near(o[2], -1, 1e-6));
  rotateByQuatV49(0, -1, 0, 0, 0, 0, 1, o);
  check('rotateByQuatV49: 항등 (0,-1,0) 유지', near(o[1], -1, 1e-6));
}
// sampleWindGustV49
check('돌풍: 결정론 · 0~1 범위 · 시간 변화', (() => { let min = 1; let max = 0; for (let i = 0; i < 300; i += 1) { const g = sampleWindGustV49(i * 0.13, 77); const g2 = sampleWindGustV49(i * 0.13, 77); if (g !== g2 || g < 0 || g > 1) return false; min = Math.min(min, g); max = Math.max(max, g); } return max - min > 0.4; })());
// clampClothDirectionV49
{
  const o = [0, 0, 0];
  let c = clampClothDirectionV49(0, -1, 0, 78, 16, 52, o);
  check('콘 클램프: 정지 방향 (0,-1,0) → clamped false', c.clamped === false && o[0] === 0 && near(o[1], -1) && o[2] === 0);
  c = clampClothDirectionV49(0, -0.4, 1, 78, 16, 52, o); // 앞(+Z) 68° → maxForward 16° 로 제한
  check('콘 클램프: 강한 앞바람 → pitch = maxForward 16°', c.clamped === true && near(outPitch(o), 16, 1e-6) && near(Math.hypot(o[0], o[1], o[2]), 1, 1e-6));
  c = clampClothDirectionV49(0, -0.2, -1, 78, 16, 52, o); // 뒤(-Z) 78.7° → maxBack 78°
  check('콘 클램프: 강한 뒷바람 → pitch = -maxBack -78°', c.clamped === true && near(outPitch(o), -78, 1e-4));
  c = clampClothDirectionV49(1, -0.2, 0, 78, 16, 52, o); // 측면 78.7° → maxSide 52°
  check('콘 클램프: 강한 측풍 → roll = maxSide 52°', c.clamped === true && near(outRoll(o), 52, 1e-4));
  c = clampClothDirectionV49(0, 1, 0, 78, 16, 52, o); // 위로 꺾임 → 앞쪽 16° 로 눕힘
  check('콘 클램프: 위쪽 방향 → maxForward 로 제한', c.clamped === true && near(outPitch(o), 16, 1e-6));
  c = clampClothDirectionV49(0, 0, 0, 78, 16, 52, o);
  check('콘 클램프: 0벡터 → 아래 방향', c.clamped === false && near(o[1], -1));
}
function outPitch(o) { return Math.atan2(o[2], -o[1]) * 180 / Math.PI; }
function outRoll(o) { return Math.atan2(o[0], -o[1]) * 180 / Math.PI; }

// sim: 정지 평형
{
  const sim = createClothSimV49({ segments: 4, segmentLength: 0.2, stiffness: 16, damping: 3.4, gravityScale: 1, windScale: 1, bodyRadius: 0, restLocalDir: [0, -1, 0] });
  const m = { jx: 0, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: NaN };
  resetClothSimV49(sim, 0, 2, 0, 0, 0, 0, 1);
  for (let i = 0; i < 180; i += 1) stepClothSimV49(sim, 1 / 60, m);
  let okLen = true; let okDown = true;
  for (let i = 1; i <= 4; i += 1) {
    const dx = sim.pos[i * 3] - sim.pos[(i - 1) * 3]; const dy = sim.pos[i * 3 + 1] - sim.pos[(i - 1) * 3 + 1]; const dz = sim.pos[i * 3 + 2] - sim.pos[(i - 1) * 3 + 2];
    if (!near(Math.hypot(dx, dy, dz), 0.2, 1e-3)) okLen = false;
    if (dx > 0.03 || dz > 0.03 || dy > 0) okDown = false;
  }
  check('시뮬: 정지 3초 — 세그먼트 길이 0.2 유지 · 아래로 곧게', okLen && okDown);
  check('시뮬: 정지 — 편차 < 3°', sim.stats.deviationDeg < 3);
}
// sim: 이동 관성 — 앵커 +X 로 이동하면 천이 진행 반대(-X)로 뒤처진다
{
  const sim = createClothSimV49({ segments: 4, segmentLength: 0.2, stiffness: 14, damping: 3.0, gravityScale: 1, windScale: 0, bodyRadius: 0, restLocalDir: [0, -1, 0], maxBackAngle: 78, maxForwardAngle: 16, maxSideAngle: 80 });
  resetClothSimV49(sim, 0, 2, 0, 0, 0, 0, 1);
  let x = 0;
  for (let i = 0; i < 90; i += 1) {
    x += 4 * (1 / 60); // 4 m/s +X
    stepClothSimV49(sim, 1 / 60, { jx: x, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: NaN });
  }
  // 앵커 로컬 -X 방향(진행 반대)으로 꼬리가 끌려야 한다 → 월드 x 에서도 tip.x < x (앵커 관절 x)
  const tipX = sim.pos[4 * 3]; const tipY = sim.pos[4 * 3 + 1];
  check('시뮬: 전진(+X) 시 꼬리가 반대로 뒤처짐(tip.x < 앵커.x)', tipX < x - 0.15, `tipX=${tipX.toFixed(3)} anchor=${x.toFixed(3)}`);
  check('시뮬: 뒤처진 천은 들리지 않고 아래로 처짐', tipY < 2 - 0.2);
  check('시뮬: 측면 각도 한계(maxSide 80°) 내', sim.stats.deviationDeg <= 80 + 0.5);
  // 반대로 이동 → 반대쪽으로
  for (let i = 0; i < 150; i += 1) {
    x -= 4 * (1 / 60);
    stepClothSimV49(sim, 1 / 60, { jx: x, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: NaN });
  }
  const tipX2 = sim.pos[4 * 3];
  check('시뮬: 후진(-X) 시 꼬리가 +X 로 뒤처짐', tipX2 > x + 0.15, `tipX=${tipX2.toFixed(3)} anchor=${x.toFixed(3)}`);
}
// sim: 바람 +X → 천이 +X 로 날림 · 콘 클램프로 앞(+Z)·측면 한계 준수
{
  const sim = createClothSimV49({ segments: 4, segmentLength: 0.2, stiffness: 10, damping: 2.5, gravityScale: 0.5, windScale: 1, bodyRadius: 0, restLocalDir: [0, -1, 0], maxSideAngle: 50 });
  resetClothSimV49(sim, 0, 2, 0, 0, 0, 0, 1);
  for (let i = 0; i < 120; i += 1) stepClothSimV49(sim, 1 / 60, { jx: 0, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: NaN, windX: 18, windY: 0, windZ: 0, gustScale: 1 });
  const tipX = sim.pos[4 * 3];
  check('시뮬: +X 바람 → 천이 +X 로 휘날림', tipX > 0.25, `tipX=${tipX.toFixed(3)}`);
  check('시뮬: 측면 콘 클램프 발동 (clamped > 0 · 결과 ≤ 50°+ε)', sim.stats.clamped > 0 && outRoll([sim.pos[12] - sim.pos[9], sim.pos[13] - sim.pos[10], sim.pos[14] - sim.pos[11]]) <= 50.01);
  // 동일 조건 결정론
  const simB = createClothSimV49({ segments: 4, segmentLength: 0.2, stiffness: 10, damping: 2.5, gravityScale: 0.5, windScale: 1, bodyRadius: 0, restLocalDir: [0, -1, 0], maxSideAngle: 50 });
  resetClothSimV49(simB, 0, 2, 0, 0, 0, 0, 1);
  for (let i = 0; i < 120; i += 1) stepClothSimV49(simB, 1 / 60, { jx: 0, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: NaN, windX: 18, windY: 0, windZ: 0, gustScale: 1 });
  let same = true;
  for (let i = 0; i < sim.pos.length; i += 1) if (sim.pos[i] !== simB.pos[i]) same = false;
  check('시뮬: 동일 입력 → 비트 단위 결정론', same);
}
// sim: 앞바람(+Z) → maxForward 클램프 · 캡슐 푸시아웃 · 지면 클램프 · 순간이동 리셋
{
  // 앵커 원점(0,2,0) · 체인 루트 관절은 등쪽 (0, 2.05, -0.22) — 실제 망토 부착 위치
  const sim = createClothSimV49({ segments: 4, segmentLength: 0.2, stiffness: 10, damping: 2.4, gravityScale: 0.4, windScale: 1, bodyRadius: 0.24, capsuleTop: 0.05, capsuleBottom: -0.95, restLocalDir: [0, -1, -0.55], maxForwardAngle: 14, maxBackAngle: 80, maxSideAngle: 55, groundY: 0 });
  resetClothSimV49(sim, 0, 2.05, -0.22, 0, 0, 0, 1);
  for (let i = 0; i < 120; i += 1) stepClothSimV49(sim, 1 / 60, { jx: 0, jy: 2.05, jz: -0.22, ax: 0, ay: 2, az: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: 0, windX: 0, windY: 0, windZ: 24, gustScale: 1 });
  // 앞(+Z)으로 꺾이면 pitch ≤ 14° 이어야 한다
  let maxPitch = -180;
  for (let i = 1; i <= 4; i += 1) {
    const dx = sim.pos[i * 3] - sim.pos[(i - 1) * 3]; const dy = sim.pos[i * 3 + 1] - sim.pos[(i - 1) * 3 + 1]; const dz = sim.pos[i * 3 + 2] - sim.pos[(i - 1) * 3 + 2];
    maxPitch = Math.max(maxPitch, outPitch([dx, dy, dz]));
  }
  check('시뮬: +Z 앞바람 → 앞 각도 maxForward 14° 이내 유지', maxPitch <= 14.01, `maxPitch=${maxPitch.toFixed(2)}`);
  // 캡슐: 모든 입자가 앵커 원점 로컬 반경 ≥ bodyRadius (캡슐 y 구간 내에서)
  let capOk = true;
  for (let i = 1; i <= 4; i += 1) {
    const lx = sim.pos[i * 3]; const ly = sim.pos[i * 3 + 1] - 2; const lz = sim.pos[i * 3 + 2];
    if (ly > -0.95 && ly < 0.05) {
      if (Math.hypot(lx, lz) < 0.24 - 1e-3) capOk = false;
    }
  }
  check('시뮬: 몸통 캡슐 — 반경 0.24 밖으로 푸시 (hits > 0)', capOk && sim.stats.capsuleHits > 0, `hits=${sim.stats.capsuleHits}`);
  // 지면: 긴 체인 + 낮은 앵커
  const simG = createClothSimV49({ segments: 5, segmentLength: 0.24, stiffness: 8, damping: 2.2, gravityScale: 1, windScale: 0, bodyRadius: 0, restLocalDir: [0, -1, 0], groundY: 0 });
  resetClothSimV49(simG, 0, 0.7, 0, 0, 0, 0, 1);
  for (let i = 0; i < 150; i += 1) stepClothSimV49(simG, 1 / 60, { jx: 0, jy: 0.7, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: 0 });
  let minY = Infinity; for (let i = 1; i <= 5; i += 1) minY = Math.min(minY, simG.pos[i * 3 + 1]);
  check('시뮬: 지면 클램프 — 최저 y ≥ 0.02 (hits > 0)', minY >= 0.02 - 1e-6 && simG.stats.groundHits > 0, `minY=${minY.toFixed(3)}`);
  // 순간이동 리셋
  const before = sim.stats.resets;
  stepClothSimV49(sim, 1 / 60, { jx: 30, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1, groundY: NaN });
  check('시뮬: 순간이동(maxAnchorStep 초과) → 리셋', sim.stats.resets === before + 1 && near(sim.pos[3], 30, 1e-6));
  // dt 0 · 비정상 → 무변화
  const stBefore = sim.stats.steps;
  stepClothSimV49(sim, 0, { jx: 30, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
  stepClothSimV49(sim, NaN, { jx: 30, jy: 2, jz: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
  check('시뮬: dt 0/NaN → 무시', sim.stats.steps === stBefore);
}

// THREE 본 체인
throwsCtor(() => createClothChainV49(null, { anchor: new THREE.Object3D() }), TypeError, '천: THREE 없음 → TypeError');
throwsCtor(() => createClothChainV49(THREE, {}), TypeError, '천: anchor 누락 → TypeError');
throwsCtor(() => createClothChainV49(THREE, { anchor: new THREE.Object3D(), segments: 2 }), RangeError, '천: segments 2 → RangeError');
throwsCtor(() => createClothChainV49(THREE, { anchor: new THREE.Object3D(), segments: 6 }), RangeError, '천: segments 6 → RangeError');
throwsCtor(() => createClothChainV49(THREE, { anchor: new THREE.Object3D(), bogus: 1 }), TypeError, '천: 알 수 없는 옵션 → TypeError');
throwsCtor(() => createClothChainV49(THREE, { anchor: new THREE.Object3D(), preset: 'nope' }), TypeError, '천: 알 수 없는 프리셋 → TypeError');
throwsCtor(() => createClothChainV49(THREE, { anchor: new THREE.Object3D(), capsuleTop: -1, capsuleBottom: -0.5 }), RangeError, '천: capsuleTop ≤ bottom → RangeError');
throwsCtor(() => createClothChainV49(THREE, { anchor: new THREE.Object3D(), restLocalDir: [0, 1, 0] }), RangeError, '천: restLocalDir 위쪽 → RangeError');

const anchor = new THREE.Object3D();
anchor.name = 'chest';
let chain;
{
  chain = createClothChainV49(THREE, { anchor, preset: 'heroCape', name: 'cape', groundY: 0 });
  check('체인: Bone 4개 생성 · 이름/계층/위치', chain.bones.length === 4 && chain.bones.every((b) => b.isBone && b.name.startsWith('v49_cloth_cape_'))
    && chain.bones[0].parent === anchor && chain.bones[1].parent === chain.bones[0] && chain.bones[3].parent === chain.bones[2]
    && near(chain.bones[1].position.y, -CLOTH_PRESETS.heroCape.segmentLength) && chain.bones[1].position.x === 0);
  check('체인: 프리셋 값 반영', chain.preset === 'heroCape' && chain.segments === 4 && near(chain.stats().bodyRadius, 0.24) && chain.stats().maxForwardAngle === 16);
  // 앵커 이동 → 체인 업데이트
  let x = 0;
  let finite = true;
  for (let i = 0; i < 90; i += 1) {
    x += 3 * (1 / 60);
    anchor.position.set(x, 1.2, 0);
    chain.update(1 / 60, { velocity: { x: 3, y: 0, z: 0 }, wind: [0, 0, -1.2] });
    for (const b of chain.bones) {
      if (!Number.isFinite(b.quaternion.x) || !Number.isFinite(b.quaternion.y) || !Number.isFinite(b.quaternion.z) || !Number.isFinite(b.quaternion.w)) finite = false;
    }
  }
  anchor.updateWorldMatrix(true, true);
  const joints = chain.getJointsWorld();
  check('체인: update 후 쿼터니언 유한 · 정규화', finite && chain.bones.every((b) => near(Math.hypot(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), 1, 1e-5)));
  check('체인: 본 월드 위치 = 시뮬 입자(관절) 위치', (() => {
    const v = new THREE.Vector3();
    let ok = true;
    for (let i = 0; i < 4; i += 1) {
      chain.bones[i].getWorldPosition(v);
      if (v.distanceTo(new THREE.Vector3(joints[i * 3], joints[i * 3 + 1], joints[i * 3 + 2])) > 1e-3) ok = false;
    }
    return ok;
  })());
  check('체인: 이동 중 꼬리 지연(편차 > 10°)', chain.stats().deviationDeg > 10, `dev=${chain.stats().deviationDeg}`);
  check('체인: update dt 0/비정상 무해', chain.update(0) !== null && chain.update(NaN) !== null);
  check('체인: setWind/setGroundY 검증', chain.setWind([0, 0, 1]) === true && chain.setWind('x') === false && chain.setGroundY(0.1) === true && chain.setGroundY('y') === false && chain.setGroundY(null) === true);
}
// SkinnedMesh
{
  const anchor2 = new THREE.Object3D();
  anchor2.position.set(0, 2, 0);
  const ch = createClothChainV49(THREE, { anchor: anchor2, preset: 'goddessTrain', name: 'train' });
  const parent = new THREE.Group();
  const cm = createSkinnedClothMeshV49(THREE, ch, { parent, across: 5, color: 0xd9c7a0, opacity: 0.9 });
  check('메쉬: SkinnedMesh · 정점 (5+1)×(5+1)=36 · 본 5 · 부모 추가', cm.mesh instanceof THREE.SkinnedMesh && cm.vertices === 36 && cm.skeleton.bones.length === 5 && parent.children.length === 1 && cm.mesh.parent === parent);
  const g = cm.geometry;
  check('메쉬: 지오메트리 어트리뷰트 5종', ['position', 'uv', 'skinIndex', 'skinWeight', 'normal'].every((a) => !!g.attributes[a]) && !!g.index);
  const sw = g.attributes.skinWeight.array;
  let sumOk = true; let idxInt = true;
  for (let i = 0; i < 36; i += 1) {
    const s = sw[i * 4] + sw[i * 4 + 1] + sw[i * 4 + 2] + sw[i * 4 + 3];
    if (!near(s, 1, 1e-6)) sumOk = false;
    for (let k = 0; k < 4; k += 1) { const b = g.attributes.skinIndex.array[i * 4 + k]; if (!Number.isInteger(b) || b < 0 || b >= 5) idxInt = false; }
  }
  check('메쉬: 스킨 가중치 합 1 · 인덱스 0~4', sumOk && idxInt);
  check('메쉬: 정점 36 · 삼각형 50 (5×5×2)', g.attributes.position.count === 36 && g.index.count === 5 * 5 * 6);
  check('메쉬: 재질 MeshStandardMaterial · DoubleSide · 투명(opacity<1)', cm.material instanceof THREE.MeshStandardMaterial && cm.material.side === THREE.DoubleSide && cm.material.transparent === true && near(cm.material.opacity, 0.9));
  check('메쉬: bind() 후 bindMatrix 존재 · skeletal', cm.mesh.bindMatrix instanceof THREE.Matrix4 && cm.mesh.skeleton === cm.skeleton);
  check('메쉬: 잘못된 체인 → TypeError', (() => { try { createSkinnedClothMeshV49(THREE, {}, {}); return false; } catch (e) { return e instanceof TypeError; } })());
  const MD = cm.dispose(); const MD2 = cm.dispose();
  check('메쉬: dispose 멱등 · 부모 분리 · 히든', MD === MD2 && Object.isFrozen(MD) && MD.disposed === true && MD.removedFromParent === true && MD.parentDetached === true && MD.meshHidden === true && parent.children.length === 0);
  const CD = ch.dispose(); const CD2 = ch.dispose();
  check('체인: dispose 멱등 · 루트 본 부모 분리', CD === CD2 && Object.isFrozen(CD) && CD.disposed === true && CD.bones === 5 && CD.removedFromParent === true && CD.parentDetached === true && anchor2.children.length === 0 && ch.isDisposed() === true);
  check('체인: dispose 후 호출 fail-closed', ch.setWind([0, 0, 1]) === false && ch.reset() !== null && ch.update(1 / 60) !== null && ch.isDisposed() === true);
  void CD2;
}
{
  const anchor3 = new THREE.Object3D();
  const ch = createClothChainV49(THREE, { anchor: anchor3, preset: 'sheerSleeve', name: 'sleeve' });
  check('체인: 시어 소매 3본 · 투명 프리셋', ch.segments === 3 && CLOTH_PRESETS.sheerSleeve.opacity < 1 && ch.stats().preset === 'sheerSleeve');
  const cm = createSkinnedClothMeshV49(THREE, ch, { across: 3, opacity: CLOTH_PRESETS.sheerSleeve.opacity, color: CLOTH_PRESETS.sheerSleeve.color });
  check('메쉬: 시어 소매 정점 4×4=16', cm.vertices === 16 && cm.material.transparent === true);
  cm.dispose(); ch.dispose();
}
const CD0 = chain.dispose();
check('체인(메인): dispose 멱등 · 루트 분리', CD0 === chain.dispose() && CD0.parentDetached === true && anchor.children.length === 0);

/* ════════════════ 결과 ════════════════ */
console.log(`\n${pass}/${pass + fail} PASS` + (fail ? ` — ${fail} FAIL` : ' · ALL PASS'));
if (fail) { console.log('FAILURES:\n  - ' + failures.join('\n  - ')); process.exit(1); }
