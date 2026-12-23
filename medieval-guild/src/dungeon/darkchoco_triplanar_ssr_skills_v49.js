// darkchoco_triplanar_ssr_skills_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.5 (차기 7탄)
//   「트라이플래너 3축 매핑 절벽 셰이더 · 경량 수면 반사/글린트 · 고화질 3D 스킬 셰이더 VFX 3종」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~6탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(전부 절차 DataTexture) · Math.random 없음 · DOM 없음 · 결정론.
//
//  ■ ① TriplanarCliffV49 — createTriplanarCliff(THREE, opts) — 트라이플래너 3축 매핑 절벽/성벽/기둥 셰이더 (1드로우콜)
//    · MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 로 셰이더 패치를 얹는다(추가 메시·추가 드로우콜 0).
//      언덕·절벽·성벽·기둥의 세로 면에서 UV 가 길게 늘어지는 왜곡을 없애기 위해, 텍스처를 UV 대신
//      **월드 좌표**로 3축(X·Y·Z) 투영한다: 측면(X면→ZY, Z면→XY) = 바위 텍스처, 윗면(Y면→XZ) = 잔디/돌 텍스처.
//    · 축 가중치 bw = |worldNormal|^sharpness 정규화(트라이플래너) · 경사도 블렌드 slope = smoothstep(blendLo, blendHi, worldNormal.y)
//      → 윗면은 잔디(또는 돌) · 측면은 바위가 자동으로 부드럽게 섞인다. (평탄면 1.0, 수직면 0.0)
//    · InstancedMesh(USE_INSTANCING) 의 instanceMatrix 도 반영 → 기둥 수십 개를 1드로우콜로 그려도 월드 매핑 일관.
//    · 절차 텍스처 2장(내부 소유 DataTexture · 기본 128² · RGBA8 · sRGB · RepeatWrapping · 밉맵):
//        top  — topStyle 'grass'(잔디 이끼 얼룩) 또는 'stone'(판석 블록) · side — 층리·균열·반점 바위.
//      setTextures({top, side}) 로 외부 텍스처 교체 가능(교체 시 소유 절차 텍스처는 해제하지 않고 보관).
//    · roughness: roughnessFactor *= mix(roughSide, roughTop, slope) × (0.86 + 0.28 × albedo 휘도) — 텍스처 0 추가.
//    · 옵션(fail-closed): scale · blendLo · blendHi · sharpness · topStyle · roughTop · roughSide · textureSize · seed ·
//      tintTop · tintSide · anisotropy · name.
//    · 런타임: attach(mesh|material|group) → 새 패치 수 · detach(target) · createMaterial(params) ·
//      setTopStyle('grass'|'stone') · setScale · setBlend(lo,hi) · setRoughness(top,side) · setTints/RGB · setEnabled · setTextures ·
//      getTextures · getState · getStats · stats · dispose(멱등 · 원복 · 소유 텍스처 해제).
//    · 순수 함수: triplanarWeightsCPU · triplanarSlopeBlendCPU · triplanarSampleCPU · injectTriplanarVertex · injectTriplanarFragment ·
//      normalizeTriplanarOptions.
//
//  ■ ② WaterPlanarReflectionV49 — createWaterPlanarReflection(THREE, opts) — 경량 수면 평면 반사 & 글린트 (기존 물 셰이더 패치)
//    · 기존 THREE.ShaderMaterial 물 셰이더(darkchoco_water_v47 등)의 버텍스/프래그먼트 문자열에 반사 블록을 주입한다:
//      추가 드로우콜 0 · 추가 텍스처 0 · 렌더타깃/FBO 0 · HalfFloat 0(모바일 안전) · 전부 해석적(analytic) 근사.
//    · 반사광 R = reflect(-V, N) · N = 미세 출렁임 노멀(결정론 다중 사인 3겹) · 프레넬 k = (0.10 + 0.90·(1−N·V)^p)·strength.
//    · 반사원 3종:
//        하늘   — R.y 로 zenith↔horizon 그라데이션(일몰/야간 색 프리셋)
//        성벽   — R 방위각(atan(R.x,R.z)) 기준 실루엣: setWalls([{azimuth°, halfWidth°, height, color}]) 최대 4개 구간
//                 (성가퀴 총안 톱니 포함) 또는 기본 파노라마 스카이라인(panorama:true)
//        횃불   — 최대 4개 횃불 위치·색으로 수면 위 스페큘러 글린트(sharp pow(sd, glintPower)) + 넓은 글로우(pow(sd,6)·broad)
//    · 수면 글린트 — 해시 셀 반짝임(sparkleScale·sparkleRate·glint) 이 프레넬에 비례해 더해짐.
//    · 기존 물 셰이더의 월드 좌표 varying(vWorldPos)을 자동 감지해 재사용하고, 없으면 v49WprWorld 를 버텍스에 주입한다.
//      출력 앵커: `#include <tonemapping_fragment>` 앞(없으면 마지막 `}` 앞)에서 `gl_FragColor.rgb = v49WprApply(...)`.
//    · 옵션(fail-closed): strength · fresnelPower · rippleScale · rippleSpeed · skyMix · wallMix · torchMix · glint ·
//      zenithColor · horizonColor · wallColor · wallHeight · panorama · sparkleScale · sparkleRate · seed ·
//      torchFalloff · torchGlintPower · torchBroad · torches · walls.
//    · 런타임: attach(material) → 1/0 · detach(material) · setTorches(list≤4) · setWalls(list≤4) · setSky({zenith,horizon,wallColor}) ·
//      setStrength · setGlint · setFresnelPower · setRipple · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats ·
//      dispose(멱등 · 원본 셰이더 문자열/uniform 복원).
//    · 순수 함수: wprRippleGradCPU · wprSurfaceNormalCPU · wprSkyColorCPU · wprWallSilhouetteCPU · wprTorchGlintCPU ·
//      wprSparkleCPU · wprApplyCPU · injectWaterReflectionVertex · injectWaterReflectionFragment · normalizeWaterReflectionOptions.
//
//  ■ ③ SkillVFX3DV49 — createSkillVFX(THREE, opts) — 고화질 3D 스킬 셰이더 VFX 3종 (각 1드로우콜)
//    · warrior_whirl  「전사 회전 베기」   — 이중 호 검기 웨이브 2줄기(정반대 위상 · 뒤로 갈수록 가늘고 흐려지는 초승달 궤적) · 수평 쿼드 1장.
//    · archer_meteor  「궁수 유성 화살비」 — 수직 낙하 광선 다발(11레인 · 랜덤 위상 낙하) + 지면 충격파 링 2겹 + 방사형 균열.
//                                            원통 셸 + 지면 안ulus 를 합친 단일 BufferGeometry(1드로우콜 · texture 0).
//    · mage_blackhole 「마법사 비전 블랙홀/메테오 코어」 — 어두운 코어 + 소용돌이 임계 림 + 흔들리는 왜곡 링 2겹 + 궤도 파편 회전 + 종말 섬광.
//                                            카메라 빌보드 쿼드 1장(1드로우콜).
//    · 3종 모두 ShaderMaterial · 외부 텍스처 0 · 결정론(해시 기반) · 1회성 재생(duration) · play(id,{x,y,z,radius,facing,intensity}) ·
//      update(dt≤0.25) 자동 종료 · seek(id,t) 결정론 프레임 · setCamera(camera) 빌보드 · getFrame · getActive · getState · getStats ·
//      stats · dispose(멱등 · 지오메트리/재질 해제 · 부모 분리).
//    · 순수 함수: skillEnvelopeCPU · sampleSkillFrame · normalizeSkillVFXVFX? (normalizeSkillVFXOptions) · inject 없음(자체 셰이더).
//
//  · 생성 옵션은 전부 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프(예외 없음).
//  · 검증: qa/test_darkchoco_v49_part7.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part7_preview.html + qa/smoke_darkchoco_v49_part7.py (Playwright WebGL2 1920×1080 실렌더 시트)
//          → /workspace/downloads/darkchoco-v49-part7.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_triplanar_ssr_skills_v49';
export const MODULE_VERSION = '49.5.0';

const TAU = Math.PI * 2;
const DEG2RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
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
/** 결정론 해시 [0,1) — 정수 좌표 + 정수 시드. */
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 주기 타일 값노이즈 — period 격자에서 래핑(타일링 경계 이음매 없음). */
function tileNoise(x, y, period, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const p = Math.max(1, period | 0);
  const w = (i, j) => hash2i(((i % p) + p) % p, ((j % p) + p) % p, seed);
  const a = w(xi, yi);
  const b = w(xi + 1, yi);
  const c = w(xi, yi + 1);
  const d = w(xi + 1, yi + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function tileFbm(u, v, period, octaves, seed) {
  let sum = 0;
  let amp = 0.55;
  let norm = 0;
  let p = period;
  let fu = u;
  let fv = v;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * tileNoise(fu, fv, p, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    fu *= 2;
    fv *= 2;
    p *= 2;
  }
  return norm > 0 ? sum / norm : 0;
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
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return v;
}
function readVec3(v, name, label, allowZero) {
  let arr = null;
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) arr = [v[0], v[1], v[2]];
  else if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) arr = [v.x, v.y, v.z];
  if (!arr) throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개 배열([x,y,z]) 이어야 합니다');
  const len = Math.hypot(arr[0], arr[1], arr[2]);
  if (!allowZero && !(len > 1e-8)) throw new RangeError(label + ': ' + name + ' 는 0 벡터일 수 없습니다');
  const inv = len > 1e-8 ? 1 / len : 0;
  return [arr[0] * inv, arr[1] * inv, arr[2] * inv];
}
function isTextureLike(v) {
  return !!v && typeof v === 'object' && (typeof v.isTexture === 'boolean' || (v.image !== undefined && v.version !== undefined));
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① TriplanarCliffV49 — 트라이플래너 3축 매핑 절벽/성벽/기둥 셰이더
   ════════════════════════════════════════════════════════════════════════ */
export const TRI_TOP_STYLES = Object.freeze(['grass', 'stone']);
export const TRI_DEFAULTS = Object.freeze({
  scale: 0.36, blendLo: 0.28, blendHi: 0.62, sharpness: 4, topStyle: 'grass',
  roughTop: 0.84, roughSide: 0.76, textureSize: 128, seed: 11, anisotropy: 4,
  tintTop: '#ffffff', tintSide: '#ffffff', name: 'v49_triplanar_cliff',
});
export const TRI_RANGES = Object.freeze({
  scale: Object.freeze([0.02, 4]), blendLo: Object.freeze([0, 0.9]), blendHi: Object.freeze([0.05, 1]), sharpness: Object.freeze([1, 16]),
  roughTop: Object.freeze([0.05, 1]), roughSide: Object.freeze([0.05, 1]), textureSize: Object.freeze([32, 256]), seed: Object.freeze([0, 1000000]), anisotropy: Object.freeze([1, 8]),
});
const TRI_OPTION_KEYS = Object.freeze([
  'scale', 'blendLo', 'blendHi', 'sharpness', 'topStyle', 'roughTop', 'roughSide',
  'textureSize', 'seed', 'anisotropy', 'tintTop', 'tintSide', 'name',
]);

export const TRI_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'varying vec3 v49TriWorld;',
    'varying vec3 v49TriNormal;',
  ].join('\n'),
  vertexNormal: [
    'vec3 v49TriON = objectNormal;',
    '#ifdef USE_INSTANCING',
    '  v49TriON = mat3(instanceMatrix) * v49TriON;',
    '#endif',
    'v49TriNormal = normalize(mat3(modelMatrix) * v49TriON);',
  ].join('\n'),
  vertexPos: [
    'vec4 v49TriWP = vec4(transformed, 1.0);',
    '#ifdef USE_INSTANCING',
    '  v49TriWP = instanceMatrix * v49TriWP;',
    '#endif',
    'v49TriWorld = (modelMatrix * v49TriWP).xyz;',
  ].join('\n'),
  fragmentPars: [
    'uniform sampler2D uTriTop;',
    'uniform sampler2D uTriSide;',
    'uniform vec3 uTriTintTop;',
    'uniform vec3 uTriTintSide;',
    'uniform vec4 uTriParams;',   // (scale, blendLo, blendHi, sharpness)
    'uniform vec4 uTriRough;',    // (roughTop, roughSide, enabled, 0)
    'varying vec3 v49TriWorld;',
    'varying vec3 v49TriNormal;',
    'float v49TriLum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',
    'vec4 v49TriSample(vec3 wp, vec3 wn) {',
    '  vec3 bw = pow(abs(wn), vec3(uTriParams.w));',
    '  bw /= max(bw.x + bw.y + bw.z, 1e-4);',
    '  vec3 p = wp * uTriParams.x;',
    '  vec3 sx = texture2D(uTriSide, p.zy).rgb * uTriTintSide;',
    '  vec3 sz = texture2D(uTriSide, p.xy).rgb * uTriTintSide;',
    '  float sw = max(bw.x + bw.z, 1e-4);',
    '  vec3 side = (sx * bw.x + sz * bw.z) / sw;',
    '  vec3 top = texture2D(uTriTop, p.xz).rgb * uTriTintTop;',
    '  float slope = smoothstep(uTriParams.y, uTriParams.z, wn.y);',
    '  vec3 col = mix(side, top, slope);',
    '  float rough = mix(uTriRough.y, uTriRough.x, slope);',
    '  return vec4(col, rough);',
    '}',
  ].join('\n'),
  albedoInject: [
    'vec4 v49Tri = v49TriSample(v49TriWorld, normalize(v49TriNormal));',
    'if (uTriRough.z > 0.5) diffuseColor.rgb *= v49Tri.rgb;',
  ].join('\n'),
  roughnessInject: [
    'if (uTriRough.z > 0.5) {',
    '  float v49TriL = v49TriLum(v49Tri.rgb);',
    '  roughnessFactor = clamp(roughnessFactor * v49Tri.a * (0.86 + 0.28 * v49TriL), 0.03, 1.0);',
    '}',
  ].join('\n'),
  programKey: 'v49-triplanar-cliff-1',
});

/** 월드 노멀 → 3축 가중치(정규화). 셰이더 pow(abs(wn), sharpness) 미러. */
export function triplanarWeightsCPU(nx, ny, nz, sharpness, out) {
  const s = isFiniteNum(sharpness) && sharpness > 0 ? sharpness : 4;
  const ax = Math.pow(Math.abs(isFiniteNum(nx) ? nx : 0), s);
  const ay = Math.pow(Math.abs(isFiniteNum(ny) ? ny : 0), s);
  const az = Math.pow(Math.abs(isFiniteNum(nz) ? nz : 0), s);
  const sum = ax + ay + az;
  const dst = out && out.length >= 3 ? out : new Float32Array(3);
  if (!(sum > 1e-8)) { dst[0] = 0; dst[1] = 1; dst[2] = 0; return dst; }
  dst[0] = ax / sum; dst[1] = ay / sum; dst[2] = az / sum;
  return dst;
}
/** 경사도 블렌드 — 윗면(ny→1) 가중치. */
export function triplanarSlopeBlendCPU(ny, lo, hi) {
  return sstep(lo, hi, isFiniteNum(ny) ? ny : 0);
}
function sampleTexBilinearCPU(tex, u, v, out) {
  const size = tex.size | 0;
  const data = tex.data;
  const uu = u * size;
  const vv = v * size;
  const ix = Math.floor(uu);
  const iy = Math.floor(vv);
  const fx = uu - ix;
  const fy = vv - iy;
  const x0 = ((ix % size) + size) % size;
  const y0 = ((iy % size) + size) % size;
  const x1 = (x0 + 1) % size;
  const y1 = (y0 + 1) % size;
  const idx = (ix2, iy2) => (iy2 * size + ix2) * 4;
  const i00 = idx(x0, y0); const i10 = idx(x1, y0); const i01 = idx(x0, y1); const i11 = idx(x1, y1);
  const dst = out && out.length >= 3 ? out : [0, 0, 0];
  for (let c = 0; c < 3; c += 1) {
    const top = lerp(data[i00 + c], data[i10 + c], fx);
    const bot = lerp(data[i01 + c], data[i11 + c], fx);
    dst[c] = lerp(top, bot, fy) / 255;
  }
  return dst;
}
/** GPU v49TriSample 미러 — 텍스처는 { size, data(RGBA Uint8) } · 반환 { rgb:[r,g,b], rough, weights:[..], slope, sideMix:[..] }. */
export function triplanarSampleCPU(sample, out) {
  const s = sample || {};
  const size = 1;
  let nx = s.nx; let ny = s.ny; let nz = s.nz;
  const len = Math.hypot(nx || 0, ny || 0, nz || 0) || 1;
  nx = (nx || 0) / len; ny = (ny || 0) / len; nz = (nz || 0) / len;
  const bw = triplanarWeightsCPU(nx, ny, nz, s.sharpness, new Float32Array(3));
  const scale = isFiniteNum(s.scale) ? s.scale : TRI_DEFAULTS.scale;
  const px = (s.x || 0) * scale; const py = (s.y || 0) * scale; const pz = (s.z || 0) * scale;
  const sx = sampleTexBilinearCPU(s.side, pz, py, [0, 0, 0]);
  const sz = sampleTexBilinearCPU(s.side, px, py, [0, 0, 0]);
  const sw = Math.max(bw[0] + bw[2], 1e-4);
  const side = [0, 0, 0];
  for (let c = 0; c < 3; c += 1) side[c] = (sx[c] * bw[0] + sz[c] * bw[2]) / sw;
  const top = sampleTexBilinearCPU(s.top, px, pz, [0, 0, 0]);
  const lo = isFiniteNum(s.blendLo) ? s.blendLo : TRI_DEFAULTS.blendLo;
  const hi = isFiniteNum(s.blendHi) ? s.blendHi : TRI_DEFAULTS.blendHi;
  const slope = sstep(lo, hi, ny);
  const tintTop = s.tintTop || [1, 1, 1];
  const tintSide = s.tintSide || [1, 1, 1];
  const rgb = [0, 0, 0];
  for (let c = 0; c < 3; c += 1) {
    const sideC = side[c] * tintSide[c];
    const topC = top[c] * tintTop[c];
    rgb[c] = lerp(sideC, topC, slope);
  }
  const rt = isFiniteNum(s.roughTop) ? s.roughTop : TRI_DEFAULTS.roughTop;
  const rs = isFiniteNum(s.roughSide) ? s.roughSide : TRI_DEFAULTS.roughSide;
  const rough = lerp(rs, rt, slope);
  const res = {
    rgb, rough, slope,
    weights: [bw[0], bw[1], bw[2]],
    sideMix: [bw[0] / sw, bw[2] / sw],
    topUv: [px, pz], sideUvX: [pz, py], sideUvZ: [px, py],
  };
  if (out && typeof out === 'object') { Object.assign(out, res); return out; }
  return res;
}

export function injectTriplanarVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectTriplanarVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49TriWorld') >= 0 || src.indexOf('v49TriNormal') >= 0) return src; // 멱등
  if (src.indexOf('#include <common>') < 0) throw new Error('injectTriplanarVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <begin_vertex>') < 0) throw new Error('injectTriplanarVertex: #include <begin_vertex> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectTriplanarVertex: #include <project_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + TRI_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TRI_SHADER_SOURCES.vertexNormal);
  out = out.replace('#include <project_vertex>', '#include <project_vertex>\n' + TRI_SHADER_SOURCES.vertexPos);
  return out;
}
export function injectTriplanarFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectTriplanarFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('v49TriSample(') >= 0) return src; // 멱등
  if (src.indexOf('#include <common>') < 0) throw new Error('injectTriplanarFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <map_fragment>') < 0) throw new Error('injectTriplanarFragment: #include <map_fragment> 앵커가 없습니다');
  if (src.indexOf('#include <roughnessmap_fragment>') < 0) throw new Error('injectTriplanarFragment: #include <roughnessmap_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + TRI_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <map_fragment>', '#include <map_fragment>\n' + TRI_SHADER_SOURCES.albedoInject);
  out = out.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + TRI_SHADER_SOURCES.roughnessInject);
  return out;
}

export function normalizeTriplanarOptions(opts) {
  const label = 'normalizeTriplanarOptions';
  const o = assertOptionKeys(opts, TRI_OPTION_KEYS, label);
  const R = TRI_RANGES;
  const scale = o.scale === undefined ? TRI_DEFAULTS.scale : readNumRange(o.scale, R.scale, 'scale', label);
  const blendLo = o.blendLo === undefined ? TRI_DEFAULTS.blendLo : readNumRange(o.blendLo, R.blendLo, 'blendLo', label);
  const blendHi = o.blendHi === undefined ? TRI_DEFAULTS.blendHi : readNumRange(o.blendHi, R.blendHi, 'blendHi', label);
  if (!(blendHi > blendLo)) throw new RangeError(label + ': blendHi 는 blendLo 보다 커야 합니다');
  const sharpness = o.sharpness === undefined ? TRI_DEFAULTS.sharpness : readNumRange(o.sharpness, R.sharpness, 'sharpness', label);
  const topStyle = o.topStyle === undefined ? TRI_DEFAULTS.topStyle : o.topStyle;
  if (TRI_TOP_STYLES.indexOf(topStyle) < 0) throw new RangeError(label + ': topStyle 은 ' + TRI_TOP_STYLES.join(' · ') + ' 중 하나여야 합니다');
  const roughTop = o.roughTop === undefined ? TRI_DEFAULTS.roughTop : readNumRange(o.roughTop, R.roughTop, 'roughTop', label);
  const roughSide = o.roughSide === undefined ? TRI_DEFAULTS.roughSide : readNumRange(o.roughSide, R.roughSide, 'roughSide', label);
  const textureSize = o.textureSize === undefined ? TRI_DEFAULTS.textureSize : readIntRange(o.textureSize, R.textureSize, 'textureSize', label);
  const seed = o.seed === undefined ? TRI_DEFAULTS.seed : readIntRange(o.seed, R.seed, 'seed', label);
  const anisotropy = o.anisotropy === undefined ? TRI_DEFAULTS.anisotropy : readIntRange(o.anisotropy, R.anisotropy, 'anisotropy', label);
  const tintTop = readHexColor(o.tintTop === undefined ? TRI_DEFAULTS.tintTop : o.tintTop, 'tintTop', label);
  const tintSide = readHexColor(o.tintSide === undefined ? TRI_DEFAULTS.tintSide : o.tintSide, 'tintSide', label);
  let name = TRI_DEFAULTS.name;
  if (o.name !== undefined) {
    if (typeof o.name !== 'string' || !o.name) throw new TypeError(label + ': name 은 비어 있지 않은 문자열이어야 합니다');
    name = o.name;
  }
  return Object.freeze({ scale, blendLo, blendHi, sharpness, topStyle, roughTop, roughSide, textureSize, seed, anisotropy, tintTop, tintSide, name });
}

/** 절차 잔디/판석 톱 텍스처 픽셀 기록 — RGBA8 (sRGB). */
function fillTopTextureData(data, size, seed, style) {
  const isGrass = style === 'grass';
  const period = 6;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const i = (y * size + x) * 4;
      if (isGrass) {
        const n1 = tileFbm(u * period, v * period, period, 4, seed);
        const n2 = tileFbm(u * period * 2.7, v * period * 2.7, Math.round(period * 2.7) || 16, 2, seed + 53);
        const blade = tileNoise(u * period * 6, v * period * 6, period * 6, seed + 91);
        const t = clamp(n1 * 0.72 + n2 * 0.28, 0, 1);
        const g = 72 + t * 74 + (blade - 0.5) * 22;
        const r = 28 + t * 34 + (n2 - 0.5) * 10;
        const b = 22 + t * 26;
        data[i] = clamp(Math.round(r), 0, 255);
        data[i + 1] = clamp(Math.round(g), 0, 255);
        data[i + 2] = clamp(Math.round(b), 0, 255);
        data[i + 3] = 255;
      } else {
        // 판석(flagstone): 4×4 블록 + 어두운 줄눈 + 얼룩
        const cells = 4;
        const gx = u * cells;
        const gy = v * cells;
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        const fx = fract(gx);
        const fy = fract(gy);
        const joint = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy));
        const jm = sstep(0.015, 0.065, joint); // 0=줄눈
        const h = hash2i(ix, iy, seed + 5);
        const n = tileFbm(u * period, v * period, period, 3, seed + 31);
        const base = 104 + h * 42 + (n - 0.5) * 34;
        const rr = base * 1.02;
        const gg = base * 1.0;
        const bb = base * 1.06;
        const jointCol = 34;
        data[i] = clamp(Math.round(lerp(jointCol, rr, jm)), 0, 255);
        data[i + 1] = clamp(Math.round(lerp(jointCol, gg, jm)), 0, 255);
        data[i + 2] = clamp(Math.round(lerp(jointCol + 4, bb, jm)), 0, 255);
        data[i + 3] = 255;
      }
    }
  }
}
/** 절차 바위(층리·균열·반점) 사이드 텍스처 픽셀 기록 — RGBA8. */
function fillSideTextureData(data, size, seed) {
  const period = 5;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const i = (y * size + x) * 4;
      const n = tileFbm(u * period, v * period, period, 4, seed);
      const n2 = tileFbm(u * period * 2.3 + 0.37, v * period * 2.3, Math.round(period * 2.3) || 12, 2, seed + 29);
      // 층리: v 를 따라 가로 줄무늬(월드 Y 높이 = 지층). 비스듬한 뒤틀림 포함.
      const warp = (n - 0.5) * 0.55;
      const strata = 0.5 + 0.5 * Math.sin((v + warp) * TAU * 5 + n2 * 3.2);
      const crackN = tileNoise(u * period * 3.1, (v + warp * 0.4) * period * 3.1, Math.round(period * 3.1) || 16, seed + 71);
      const crack = sstep(0.045, 0.0, Math.abs(crackN - 0.5)) * 0.75;
      let base = 48 + n * 46 + n2 * 16 + strata * 14 - crack * 34;
      const r = base * 1.06 + 5;
      const g = base * 0.98 + 2;
      const b = base * 0.92 + 8;
      data[i] = clamp(Math.round(r), 0, 255);
      data[i + 1] = clamp(Math.round(g), 0, 255);
      data[i + 2] = clamp(Math.round(b), 0, 255);
      data[i + 3] = 255;
    }
  }
}

function makeTriDataTexture(THREE, data, size, anisotropy) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (typeof THREE.sRGBEncoding === 'number') tex.encoding = THREE.sRGBEncoding;
  if (anisotropy > 1) tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

const TRI_PATCH_KEY = 'v49_triplanar_cliff_v1';

export function createTriplanarCliff(THREE, opts) {
  const label = 'darkchoco_triplanar_ssr_skills_v49.createTriplanarCliff';
  assertThree(THREE, ['DataTexture', 'Color', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeTriplanarOptions(opts);

  // ── 절차 텍스처(내부 소유) ──
  const topData = new Uint8Array(o.textureSize * o.textureSize * 4);
  const sideData = new Uint8Array(o.textureSize * o.textureSize * 4);
  fillTopTextureData(topData, o.textureSize, o.seed, o.topStyle);
  fillSideTextureData(sideData, o.textureSize, o.seed + 101);
  const topTex = makeTriDataTexture(THREE, topData, o.textureSize, o.anisotropy);
  const sideTex = makeTriDataTexture(THREE, sideData, o.textureSize, o.anisotropy);
  topTex.name = 'v49_tri_top_' + o.topStyle;
  sideTex.name = 'v49_tri_side_rock';

  const tintTopLin = hexToLinear(o.tintTop);
  const tintSideLin = hexToLinear(o.tintSide);
  const U = {
    uTriTop: { value: topTex },
    uTriSide: { value: sideTex },
    uTriTintTop: { value: new THREE.Color().fromArray(tintTopLin) },
    uTriTintSide: { value: new THREE.Color().fromArray(tintSideLin) },
    uTriParams: { value: new THREE.Vector4(o.scale, o.blendLo, o.blendHi, o.sharpness) },
    uTriRough: { value: new THREE.Vector4(o.roughTop, o.roughSide, 1, 0) },
  };
  const UNIFORM_NAMES = ['uTriTop', 'uTriSide', 'uTriTintTop', 'uTriTintSide', 'uTriParams', 'uTriRough'];

  const state = {
    topStyle: o.topStyle, scale: o.scale, blendLo: o.blendLo, blendHi: o.blendHi, sharpness: o.sharpness,
    roughTop: o.roughTop, roughSide: o.roughSide, enabled: true,
    ownTop: true, ownSide: true, externalTop: null, externalSide: null,
  };
  const records = new Map(); // material → { onBeforeCompile, customProgramCacheKey }
  const ownedMaterials = new Set();
  let patchSeq = 0;
  let compileCount = 0;
  let disposed = false;
  let report = null;

  function isSupportedMaterial(mat) {
    return !!mat && !Array.isArray(mat) && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true) && typeof mat.onBeforeCompile === 'function';
  }
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupportedMaterial(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    records.set(mat, { onBeforeCompile: prevOB, customProgramCacheKey: prevKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49TriplanarOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader.__v49TriPatchId === patchId) return;
      shader.__v49TriPatchId = patchId;
      shader.vertexShader = injectTriplanarVertex(shader.vertexShader);
      shader.fragmentShader = injectTriplanarFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of UNIFORM_NAMES) shader.uniforms[n] = U[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49TriplanarCacheKey() {
      const base = typeof prevKey === 'function' ? String(prevKey.call(this) || '') : '';
      return base + '|' + TRI_PATCH_KEY;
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

  /** 메쉬 · 머티리얼 · 그룹(Object3D) 에 트라이플래너 패치를 입힌다. 반환: 새로 패치된 머티리얼 수. */
  function attach(target) {
    if (disposed || !target) return 0;
    let added = 0;
    if (target.isMaterial) {
      if (Array.isArray(target)) { for (const m of target) if (patchMaterial(m)) added += 1; }
      else if (patchMaterial(target)) added += 1;
      return added;
    }
    if (Array.isArray(target)) {
      for (const t of target) added += attach(t);
      return added;
    }
    if (target.isMesh) {
      const mats = Array.isArray(target.material) ? target.material : [target.material];
      for (const m of mats) if (patchMaterial(m)) added += 1;
      return added;
    }
    if (typeof target.traverse === 'function') {
      target.traverse((obj) => {
        if (obj && obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) if (patchMaterial(m)) added += 1;
        }
      });
    }
    return added;
  }
  function detach(target) {
    if (!target) return 0;
    let removed = 0;
    if (target.isMaterial) {
      if (Array.isArray(target)) { for (const m of target) if (unpatchMaterial(m)) removed += 1; }
      else if (unpatchMaterial(target)) removed += 1;
      return removed;
    }
    if (target.isMesh) {
      const mats = Array.isArray(target.material) ? target.material : [target.material];
      for (const m of mats) if (unpatchMaterial(m)) removed += 1;
      return removed;
    }
    if (typeof target.traverse === 'function') {
      target.traverse((obj) => {
        if (obj && obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) if (unpatchMaterial(m)) removed += 1;
        }
      });
    }
    return removed;
  }
  /** 새 MeshStandardMaterial 을 만들어 바로 패치해 돌려준다. */
  function createMaterial(mopts) {
    if (disposed) return null;
    const mo = assertOptionKeys(mopts, ['color', 'roughness', 'metalness', 'name'], label + '.createMaterial');
    const params = { color: 0xffffff, roughness: 1.0, metalness: 0.0, name: o.name };
    if (mo.color !== undefined) params.color = mo.color;
    if (mo.roughness !== undefined) params.roughness = readNumRange(mo.roughness, [0, 1], 'roughness', label);
    if (mo.metalness !== undefined) params.metalness = readNumRange(mo.metalness, [0, 1], 'metalness', label);
    if (mo.name !== undefined) {
      if (typeof mo.name !== 'string' || !mo.name) throw new TypeError(label + ': name 은 비어 있지 않은 문자열');
      params.name = mo.name;
    }
    const mat = new THREE.MeshStandardMaterial(params);
    patchMaterial(mat);
    ownedMaterials.add(mat);
    return mat;
  }

  function setTopStyle(style) {
    if (disposed || TRI_TOP_STYLES.indexOf(style) < 0) return state.topStyle;
    state.topStyle = style;
    if (state.ownTop) {
      fillTopTextureData(topData, o.textureSize, o.seed, style);
      topTex.needsUpdate = true;
      topTex.name = 'v49_tri_top_' + style;
    }
    return state.topStyle;
  }
  function setScale(v) {
    if (disposed || !isFiniteNum(v)) return state.scale;
    state.scale = clamp(v, TRI_RANGES.scale[0], TRI_RANGES.scale[1]);
    U.uTriParams.value.x = state.scale;
    return state.scale;
  }
  function setBlend(lo, hi) {
    if (disposed || !isFiniteNum(lo) || !isFiniteNum(hi)) return [state.blendLo, state.blendHi];
    const l = clamp(lo, TRI_RANGES.blendLo[0], TRI_RANGES.blendLo[1] - 0.05);
    const h = clamp(hi, Math.max(TRI_RANGES.blendHi[0], l + 0.05), TRI_RANGES.blendHi[1]);
    state.blendLo = l; state.blendHi = h;
    U.uTriParams.value.y = l; U.uTriParams.value.z = h;
    return [state.blendLo, state.blendHi];
  }
  function setSharpness(v) {
    if (disposed || !isFiniteNum(v)) return state.sharpness;
    state.sharpness = clamp(v, TRI_RANGES.sharpness[0], TRI_RANGES.sharpness[1]);
    U.uTriParams.value.w = state.sharpness;
    return state.sharpness;
  }
  function setRoughness(rt, rs) {
    if (disposed) return [state.roughTop, state.roughSide];
    if (isFiniteNum(rt)) state.roughTop = clamp(rt, TRI_RANGES.roughTop[0], TRI_RANGES.roughTop[1]);
    if (isFiniteNum(rs)) state.roughSide = clamp(rs, TRI_RANGES.roughSide[0], TRI_RANGES.roughSide[1]);
    U.uTriRough.value.x = state.roughTop;
    U.uTriRough.value.y = state.roughSide;
    return [state.roughTop, state.roughSide];
  }
  function setTints(t) {
    if (disposed || !t || typeof t !== 'object') return false;
    if (typeof t.top === 'string' && /^#[0-9a-fA-F]{6}$/.test(t.top)) {
      const c = hexToLinear(t.top);
      U.uTriTintTop.value.setRGB(c[0], c[1], c[2]);
    }
    if (typeof t.side === 'string' && /^#[0-9a-fA-F]{6}$/.test(t.side)) {
      const c = hexToLinear(t.side);
      U.uTriTintSide.value.setRGB(c[0], c[1], c[2]);
    }
    return true;
  }
  function setEnabled(en) {
    if (disposed) return state.enabled;
    state.enabled = !!en;
    U.uTriRough.value.z = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function setTextures(t) {
    if (disposed || !t || typeof t !== 'object') return false;
    const keys = Object.keys(t);
    for (const k of keys) {
      if (k !== 'top' && k !== 'side') throw new TypeError(label + '.setTextures: 알 수 없는 키 ' + k);
      const v = t[k];
      if (v !== null && v !== undefined && !isTextureLike(v)) throw new TypeError(label + '.setTextures.' + k + ': Texture 가 아닙니다');
    }
    if (hasOwn(t, 'top')) {
      if (t.top) {
        state.externalTop = t.top; state.ownTop = false;
        U.uTriTop.value = t.top;
      } else {
        state.externalTop = null; state.ownTop = true;
        fillTopTextureData(topData, o.textureSize, o.seed, state.topStyle);
        topTex.needsUpdate = true;
        U.uTriTop.value = topTex;
      }
    }
    if (hasOwn(t, 'side')) {
      if (t.side) {
        state.externalSide = t.side; state.ownSide = false;
        U.uTriSide.value = t.side;
      } else {
        state.externalSide = null; state.ownSide = true;
        fillSideTextureData(sideData, o.textureSize, o.seed + 101);
        sideTex.needsUpdate = true;
        U.uTriSide.value = sideTex;
      }
    }
    return true;
  }
  function getTextures() {
    return { top: U.uTriTop.value, side: U.uTriSide.value, owned: { top: state.ownTop, side: state.ownSide } };
  }
  function getState() {
    return Object.freeze({
      topStyle: state.topStyle, scale: state.scale, blendLo: state.blendLo, blendHi: state.blendHi,
      sharpness: state.sharpness, roughTop: state.roughTop, roughSide: state.roughSide, enabled: state.enabled,
      attached: records.size, compiled: compileCount, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      attachedMaterials: records.size, patches: patchSeq, compiles: compileCount,
      drawCallsAdded: 0, textures: 2, texturesOwned: (state.ownTop ? 1 : 0) + (state.ownSide ? 1 : 0),
      programKey: TRI_PATCH_KEY,
    });
  }

  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0;
    let errors = 0;
    for (const mat of Array.from(records.keys())) {
      try { if (unpatchMaterial(mat)) materials += 1; } catch (e) { errors += 1; }
    }
    for (const mat of Array.from(ownedMaterials)) {
      try { if (mat.dispose) mat.dispose(); } catch (e) { errors += 1; }
    }
    ownedMaterials.clear();
    let textures = 0;
    try { if (state.ownTop && topTex.dispose) { topTex.dispose(); textures += 1; } } catch (e) { errors += 1; }
    try { if (state.ownSide && sideTex.dispose) { sideTex.dispose(); textures += 1; } } catch (e) { errors += 1; }
    report = Object.freeze({ disposed: true, materials, textures, drawCallsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'triplanar_cliff',
    uniforms: U,
    state,
    attach, detach, createMaterial,
    setTopStyle, setScale, setBlend, setSharpness, setRoughness, setTints, setEnabled, setTextures, getTextures,
    getState, getStats,
    stats: getStats(),
    dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② WaterPlanarReflectionV49 — 경량 수면 평면 반사 & 글린트
   ════════════════════════════════════════════════════════════════════════ */
export const WPR_MAX_TORCHES = 4;
export const WPR_MAX_WALLS = 4;
export const WPR_DEFAULTS = Object.freeze({
  strength: 0.85, fresnelPower: 3.0, rippleScale: 0.55, rippleSpeed: 0.8,
  skyMix: 0.9, wallMix: 0.9, torchMix: 1.0, glint: 0.7,
  zenithColor: '#1b3055', horizonColor: '#ff9a5a', wallColor: '#2b3042',
  wallHeight: 0.09, panorama: true, sparkleScale: 5.5, sparkleRate: 2.4, seed: 3,
  torchFalloff: 0.02, torchGlintPower: 70, torchBroad: 0.35,
});
export const WPR_RANGES = Object.freeze({
  strength: Object.freeze([0, 2]), fresnelPower: Object.freeze([0.5, 8]), rippleScale: Object.freeze([0, 3]), rippleSpeed: Object.freeze([0, 4]),
  skyMix: Object.freeze([0, 2]), wallMix: Object.freeze([0, 2]), torchMix: Object.freeze([0, 3]), glint: Object.freeze([0, 3]),
  wallHeight: Object.freeze([0, 0.5]), sparkleScale: Object.freeze([1, 20]), sparkleRate: Object.freeze([0, 10]), seed: Object.freeze([0, 1000000]),
  torchFalloff: Object.freeze([0.0005, 0.5]), torchGlintPower: Object.freeze([2, 300]), torchBroad: Object.freeze([0, 3]),
});
const WPR_OPTION_KEYS = Object.freeze([
  'strength', 'fresnelPower', 'rippleScale', 'rippleSpeed', 'skyMix', 'wallMix', 'torchMix', 'glint',
  'zenithColor', 'horizonColor', 'wallColor', 'wallHeight', 'panorama', 'sparkleScale', 'sparkleRate', 'seed',
  'torchFalloff', 'torchGlintPower', 'torchBroad', 'torches', 'walls',
]);

export const WPR_FRAGMENT_PARS = Object.freeze([
  'uniform float uWprTime;',
  'uniform vec4 uWprParams;',    // (strength, fresnelPower, rippleScale, glint)
  'uniform vec4 uWprParams2;',   // (skyMix, wallMix, torchMix, 0)
  'uniform vec4 uWprRipple;',    // (rippleSpeed, sparkleScale, sparkleRate, seed)
  'uniform vec3 uWprZenith;',
  'uniform vec3 uWprHorizon;',
  'uniform vec3 uWprWallColor;',
  'uniform vec4 uWprWallParams;', // (wallHeight, 0, wallCount, panorama)
  'uniform float uWprTorchCount;',
  'uniform vec3 uWprTorchPos[4];',
  'uniform vec3 uWprTorchCol[4];',
  'uniform vec4 uWprTorchParams;', // (falloff, glintPower, 0, broadAmount)
  'uniform vec2 uWprWallAz[4];',   // (centerRad, halfWidthRad)
  'uniform vec4 uWprWallH[4];',    // (height, 0, 0, 0)
  'uniform vec3 uWprWallCol[4];',
  'float v49WprHash(vec2 p) {',
  '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
  '  p3 += dot(p3, p3.yzx + 33.33);',
  '  return fract((p3.x + p3.y) * p3.z);',
  '}',
  'vec2 v49WprRippleGrad(vec2 p, float t) {',
  '  float tt = t * uWprRipple.x;',
  '  float s = uWprRipple.w;',
  '  vec2 g = vec2(0.0);',
  '  g += vec2(cos(p.x * 1.7 + tt * 1.1 + s), cos(p.y * 1.4 - tt * 0.9 + s * 1.7)) * 0.50;',
  '  g += vec2(cos(p.x * 3.1 - p.y * 2.3 + tt * 1.8 + s * 0.7), cos(p.y * 2.9 + p.x * 1.9 - tt * 1.5 + s * 1.3)) * 0.30;',
  '  g += vec2(cos(p.x * 6.3 + p.y * 4.1 - tt * 2.6 + s * 2.1), cos(p.y * 5.7 - p.x * 3.7 + tt * 2.2 + s * 0.9)) * 0.16;',
  '  return g * (uWprParams.z * uWprRipple.x);',
  '}',
  'vec3 v49WprSky(vec3 R) {',
  '  float h = clamp(R.y, 0.0, 1.0);',
  '  vec3 c = mix(uWprHorizon, uWprZenith, pow(h, 0.55));',
  '  c = mix(uWprWallColor * 0.55, c, smoothstep(-0.12, 0.03, R.y));',
  '  return c * uWprParams2.x;',
  '}',
  'vec4 v49WprWallSeg(vec3 R, float az, vec2 spec, vec4 hspec, vec3 col) {',
  '  float d = atan(sin(az - spec.x), cos(az - spec.x));',
  '  float inSeg = 1.0 - smoothstep(spec.y - 0.05, spec.y + 0.05, abs(d));',
  '  float merlon = 0.90 + 0.10 * step(0.0, sin(az * 46.0 + spec.x * 3.0));',
  '  float top = hspec.x * merlon;',
  '  float m = inSeg * (1.0 - smoothstep(top - 0.018, top + 0.018, R.y)) * smoothstep(-0.015, 0.012, R.y);',
  '  return vec4(col, m);',
  '}',
  'void v49WprWall(vec3 R, out float vis, out vec3 col) {',
  '  vis = 0.0;',
  '  col = uWprWallColor;',
  '  float az = atan(R.x, R.z);',
  '  if (uWprWallParams.z > 0.5) {',
  '    vec4 s0 = v49WprWallSeg(R, az, uWprWallAz[0], uWprWallH[0], uWprWallCol[0]);',
  '    if (s0.a > vis) { vis = s0.a; col = s0.rgb; }',
  '    if (uWprWallParams.z > 1.5) {',
  '      vec4 s1 = v49WprWallSeg(R, az, uWprWallAz[1], uWprWallH[1], uWprWallCol[1]);',
  '      if (s1.a > vis) { vis = s1.a; col = s1.rgb; }',
  '    }',
  '    if (uWprWallParams.z > 2.5) {',
  '      vec4 s2 = v49WprWallSeg(R, az, uWprWallAz[2], uWprWallH[2], uWprWallCol[2]);',
  '      if (s2.a > vis) { vis = s2.a; col = s2.rgb; }',
  '    }',
  '    if (uWprWallParams.z > 3.5) {',
  '      vec4 s3 = v49WprWallSeg(R, az, uWprWallAz[3], uWprWallH[3], uWprWallCol[3]);',
  '      if (s3.a > vis) { vis = s3.a; col = s3.rgb; }',
  '    }',
  '  } else if (uWprWallParams.w > 0.5) {',
  '    float top = uWprWallParams.x * (0.62 + 0.22 * sin(az * 3.0 + 1.7) + 0.10 * sin(az * 11.0 + 0.4) + 0.06 * sin(az * 23.0 + 2.1));',
  '    vis = (1.0 - smoothstep(top - 0.018, top + 0.018, R.y)) * smoothstep(-0.015, 0.012, R.y);',
  '  }',
  '}',
  'vec3 v49WprTorchOne(vec3 lp, vec3 lc, vec3 R, vec3 wpos) {',
  '  vec3 L = lp - wpos;',
  '  float d2 = max(dot(L, L), 1e-4);',
  '  vec3 Ld = L * inversesqrt(d2);',
  '  float atten = 1.0 / (1.0 + d2 * uWprTorchParams.x);',
  '  float sd = max(dot(R, Ld), 0.0);',
  '  float glint = pow(sd, uWprTorchParams.y);',
  '  float broad = pow(sd, 6.0) * uWprTorchParams.w;',
  '  return lc * ((glint + broad) * atten);',
  '}',
  'vec3 v49WprTorchGlint(vec3 R, vec3 wpos) {',
  '  vec3 acc = vec3(0.0);',
  '  if (uWprTorchCount > 0.5) acc += v49WprTorchOne(uWprTorchPos[0], uWprTorchCol[0], R, wpos);',
  '  if (uWprTorchCount > 1.5) acc += v49WprTorchOne(uWprTorchPos[1], uWprTorchCol[1], R, wpos);',
  '  if (uWprTorchCount > 2.5) acc += v49WprTorchOne(uWprTorchPos[2], uWprTorchCol[2], R, wpos);',
  '  if (uWprTorchCount > 3.5) acc += v49WprTorchOne(uWprTorchPos[3], uWprTorchCol[3], R, wpos);',
  '  return acc * uWprParams2.z;',
  '}',
  'float v49WprSparkle(vec2 p, float t) {',
  '  vec2 cell = floor(p * uWprRipple.y);',
  '  float rnd = v49WprHash(cell + vec2(floor(t * uWprRipple.z), floor(t * uWprRipple.z) * 1.37));',
  '  return smoothstep(0.84, 1.0, rnd);',
  '}',
  'vec3 v49WprApply(vec3 col, float alpha, vec3 wpos, vec3 camPos) {',
  '  if (uWprParams.x <= 0.0001) return col;',
  '  vec2 p = wpos.xz;',
  '  vec2 g = v49WprRippleGrad(p, uWprTime);',
  '  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));',
  '  vec3 V = normalize(camPos - wpos);',
  '  vec3 R = reflect(-V, N);',
  '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
  '  float fres = pow(1.0 - ndv, uWprParams.y);',
  '  vec3 refl = v49WprSky(R);',
  '  float wvis = 0.0;',
  '  vec3 wcol = uWprWallColor;',
  '  v49WprWall(R, wvis, wcol);',
  '  refl = mix(refl, wcol, clamp(wvis * uWprParams2.y, 0.0, 1.0));',
  '  refl += v49WprTorchGlint(R, wpos);',
  '  float k = clamp((0.06 + 0.60 * fres) * uWprParams.x, 0.0, 0.72) * smoothstep(0.0, 0.25, alpha);',
  '  vec3 outCol = mix(col, refl, k);',
  '  float sp = v49WprSparkle(p + R.xz * 1.7, uWprTime);',
  '  outCol += (uWprHorizon * 0.55 + uWprZenith * 0.35 + vec3(0.10)) * (sp * uWprParams.w * (0.30 + 0.70 * fres) * smoothstep(0.0, 0.25, alpha));',
  '  return outCol;',
  '}',
].join('\n'));

export const WPR_SHADER_SOURCES = Object.freeze({
  fragmentPars: WPR_FRAGMENT_PARS,
  varyingNoWorld: 'varying vec3 v49WprWorld;',
  vertexVarying: 'varying vec3 v49WprWorld;',
  vertexInject: 'v49WprWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
  applyMarker: 'v49WprApply(',
  uniformNames: Object.freeze([
    'uWprTime', 'uWprParams', 'uWprParams2', 'uWprRipple', 'uWprZenith', 'uWprHorizon', 'uWprWallColor',
    'uWprWallParams', 'uWprTorchCount', 'uWprTorchPos', 'uWprTorchCol', 'uWprTorchParams',
    'uWprWallAz', 'uWprWallH', 'uWprWallCol',
  ]),
});

/** 사인 다중 3겹 출렁임 기울기 — 셰이더 v49WprRippleGrad 미러. */
export function wprRippleGradCPU(x, z, time, opts, out) {
  const o = opts || {};
  const rippleScale = isFiniteNum(o.rippleScale) ? o.rippleScale : WPR_DEFAULTS.rippleScale;
  const rippleSpeed = isFiniteNum(o.rippleSpeed) ? o.rippleSpeed : WPR_DEFAULTS.rippleSpeed;
  const s = isFiniteNum(o.seed) ? o.seed : WPR_DEFAULTS.seed;
  const tt = (isFiniteNum(time) ? time : 0) * rippleSpeed;
  let gx = Math.cos(x * 1.7 + tt * 1.1 + s) * 0.50 + Math.cos(x * 3.1 - z * 2.3 + tt * 1.8 + s * 0.7) * 0.30 + Math.cos(x * 6.3 + z * 4.1 - tt * 2.6 + s * 2.1) * 0.16;
  let gz = Math.cos(z * 1.4 - tt * 0.9 + s * 1.7) * 0.50 + Math.cos(z * 2.9 + x * 1.9 - tt * 1.5 + s * 1.3) * 0.30 + Math.cos(z * 5.7 - x * 3.7 + tt * 2.2 + s * 0.9) * 0.16;
  const k = rippleScale * rippleSpeed;
  gx *= k; gz *= k;
  const dst = out && out.length >= 2 ? out : [0, 0];
  dst[0] = gx; dst[1] = gz;
  return dst;
}
export function wprSurfaceNormalCPU(x, z, time, opts, out) {
  const g = wprRippleGradCPU(x, z, time, opts, [0, 0]);
  const nx = -g[0]; const ny = 1; const nz = -g[1];
  const len = Math.hypot(nx, ny, nz) || 1;
  const dst = out && out.length >= 3 ? out : [0, 0, 0];
  dst[0] = nx / len; dst[1] = ny / len; dst[2] = nz / len;
  return dst;
}
export function wprSkyColorCPU(rx, ry, rz, opts, out) {
  const o = opts || {};
  const skyMix = isFiniteNum(o.skyMix) ? o.skyMix : WPR_DEFAULTS.skyMix;
  const zen = hexToLinear(isFiniteNum(o.zenithColor) ? o.zenithColor : (o.zenithColor || WPR_DEFAULTS.zenithColor));
  const hor = hexToLinear(isFiniteNum(o.horizonColor) ? o.horizonColor : (o.horizonColor || WPR_DEFAULTS.horizonColor));
  const wc = hexToLinear(typeof o.wallColor === 'string' ? o.wallColor : WPR_DEFAULTS.wallColor);
  const h = clamp(isFiniteNum(ry) ? ry : 0, 0, 1);
  const t = Math.pow(h, 0.55);
  const g = sstep(-0.12, 0.03, isFiniteNum(ry) ? ry : 0); // 지평선 아래로 향하는 반사광 → 어두운 지면/벽 기저
  const dst = out && out.length >= 3 ? out : [0, 0, 0];
  for (let c = 0; c < 3; c += 1) dst[c] = lerp(wc[c] * 0.55, lerp(hor[c], zen[c], t), g) * skyMix;
  return dst;
}
/** 성벽 실루엣 — 반환 { vis, color:[r,g,b] }. walls 가 비면 파노라마 스카이라인. */
export function wprWallSilhouetteCPU(rx, ry, rz, opts, out) {
  const o = opts || {};
  const walls = Array.isArray(o.walls) ? o.walls : [];
  const panorama = o.panorama === undefined ? WPR_DEFAULTS.panorama : !!o.panorama;
  const wallColorHex = typeof o.wallColor === 'string' ? o.wallColor : WPR_DEFAULTS.wallColor;
  const defaultCol = hexToLinear(wallColorHex);
  const az = Math.atan2(rx, rz);
  let vis = 0;
  let color = defaultCol;
  const hEdge = sstep(-0.015, 0.012, ry);
  if (walls.length > 0) {
    for (let i = 0; i < walls.length && i < WPR_MAX_WALLS; i += 1) {
      const w = walls[i];
      const cAz = w.azimuth * DEG2RAD;
      const halfW = w.halfWidth * DEG2RAD;
      const d = Math.atan2(Math.sin(az - cAz), Math.cos(az - cAz));
      const inSeg = 1 - sstep(halfW - 0.05, halfW + 0.05, Math.abs(d));
      const merlon = 0.90 + 0.10 * (Math.sin(az * 46 + cAz * 3) >= 0 ? 1 : 0);
      const top = w.height * merlon;
      const m = inSeg * (1 - sstep(top - 0.018, top + 0.018, ry)) * hEdge;
      if (m > vis) { vis = m; color = hexToLinear(w.color); }
    }
  } else if (panorama) {
    const wh = isFiniteNum(o.wallHeight) ? o.wallHeight : WPR_DEFAULTS.wallHeight;
    const top = wh * (0.62 + 0.22 * Math.sin(az * 3.0 + 1.7) + 0.10 * Math.sin(az * 11.0 + 0.4) + 0.06 * Math.sin(az * 23.0 + 2.1));
    vis = (1 - sstep(top - 0.018, top + 0.018, ry)) * hEdge;
  }
  const res = { vis, color };
  if (out && typeof out === 'object') { out.vis = vis; out.color = color; return out; }
  return res;
}
function torchLinearColorCPU(T) {
  if (T && Array.isArray(T.linearColor) && T.linearColor.length === 3) return T.linearColor;
  const color = T && T.color !== undefined ? T.color : '#ffb060';
  const intensity = isFiniteNum(T && T.intensity) ? clamp(T.intensity, 0, 8) : 1;
  let lin;
  if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)) lin = hexToLinear(color);
  else if (Array.isArray(color) && color.length === 3 && color.every(isFiniteNum)) lin = color.map((c) => srgbToLinear(clamp(c, 0, 1)));
  else lin = hexToLinear('#ffb060');
  return [lin[0] * intensity, lin[1] * intensity, lin[2] * intensity];
}
export function wprTorchGlintCPU(R, wpos, opts, out) {
  const o = opts || {};
  const torches = Array.isArray(o.torches) ? o.torches : [];
  const torchMix = isFiniteNum(o.torchMix) ? o.torchMix : WPR_DEFAULTS.torchMix;
  const falloff = isFiniteNum(o.torchFalloff) ? o.torchFalloff : WPR_DEFAULTS.torchFalloff;
  const glintPow = isFiniteNum(o.torchGlintPower) ? o.torchGlintPower : WPR_DEFAULTS.torchGlintPower;
  const broadAmt = isFiniteNum(o.torchBroad) ? o.torchBroad : WPR_DEFAULTS.torchBroad;
  const dst = out && out.length >= 3 ? out : [0, 0, 0];
  dst[0] = 0; dst[1] = 0; dst[2] = 0;
  for (let i = 0; i < torches.length && i < WPR_MAX_TORCHES; i += 1) {
    const T = torches[i];
    const lp = T.position;
    const Lx = lp[0] - wpos[0]; const Ly = lp[1] - wpos[1]; const Lz = lp[2] - wpos[2];
    const d2 = Math.max(Lx * Lx + Ly * Ly + Lz * Lz, 1e-4);
    const inv = 1 / Math.sqrt(d2);
    const sd = Math.max(R[0] * Lx * inv + R[1] * Ly * inv + R[2] * Lz * inv, 0);
    const atten = 1 / (1 + d2 * falloff);
    const glint = Math.pow(sd, glintPow);
    const broad = Math.pow(sd, 6) * broadAmt;
    const col = torchLinearColorCPU(T);
    const w = (glint + broad) * atten * torchMix;
    dst[0] += col[0] * w; dst[1] += col[1] * w; dst[2] += col[2] * w;
  }
  return dst;
}
export function wprSparkleCPU(x, z, time, opts) {
  const o = opts || {};
  const scale = isFiniteNum(o.sparkleScale) ? o.sparkleScale : WPR_DEFAULTS.sparkleScale;
  const rate = isFiniteNum(o.sparkleRate) ? o.sparkleRate : WPR_DEFAULTS.sparkleRate;
  const cx = Math.floor(x * scale); const cz = Math.floor(z * scale);
  const ft = Math.floor((isFiniteNum(time) ? time : 0) * rate);
  const rnd = wprHashJS(cx + ft, cz + ft * 1.37);
  return sstep(0.84, 1.0, rnd);
}
/** GLSL v49WprHash(vec2) 미러(부동소수 근사). */
function wprHashJS(x, y) {
  let p3x = fract(x * 0.1031);
  let p3y = fract(y * 0.1031);
  let p3z = fract(x * 0.1031);
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  p3x += d; p3y += d; p3z += d;
  return fract((p3x + p3y) * p3z);
}
/** GPU v49WprApply 미러 — opts = normalizeWaterReflectionOptions 결과(+torches/walls) + time. */
export function wprApplyCPU(col, alpha, wpos, camPos, time, opts, out) {
  const o = opts || {};
  const strength = isFiniteNum(o.strength) ? o.strength : WPR_DEFAULTS.strength;
  const dst = out && out.length >= 3 ? out : [0, 0, 0];
  if (!(strength > 0.0001)) { dst[0] = col[0]; dst[1] = col[1]; dst[2] = col[2]; return dst; }
  const fresnelPower = isFiniteNum(o.fresnelPower) ? o.fresnelPower : WPR_DEFAULTS.fresnelPower;
  const glint = isFiniteNum(o.glint) ? o.glint : WPR_DEFAULTS.glint;
  const wallMix = isFiniteNum(o.wallMix) ? o.wallMix : WPR_DEFAULTS.wallMix;
  const N = wprSurfaceNormalCPU(wpos[0], wpos[2], time, o, [0, 0, 0]);
  let Vx = camPos[0] - wpos[0]; let Vy = camPos[1] - wpos[1]; let Vz = camPos[2] - wpos[2];
  const vl = Math.hypot(Vx, Vy, Vz) || 1;
  Vx /= vl; Vy /= vl; Vz /= vl;
  const ndv = clamp(N[0] * Vx + N[1] * Vy + N[2] * Vz, 0, 1);
  // R = reflect(-V, N) = -V - 2*dot(-V,N)*N = 2*dot(V,N)*N - V
  const d = Vx * N[0] + Vy * N[1] + Vz * N[2];
  const Rx = 2 * d * N[0] - Vx; const Ry = 2 * d * N[1] - Vy; const Rz = 2 * d * N[2] - Vz;
  const fres = Math.pow(1 - ndv, fresnelPower);
  const refl = wprSkyColorCPU(Rx, Ry, Rz, o, [0, 0, 0]);
  const ws = wprWallSilhouetteCPU(Rx, Ry, Rz, o, {});
  const wm = clamp(ws.vis * wallMix, 0, 1);
  const R3 = [Rx, Ry, Rz];
  const tg = wprTorchGlintCPU(R3, wpos, o, [0, 0, 0]);
  const rcol = [0, 0, 0];
  for (let c = 0; c < 3; c += 1) rcol[c] = lerp(refl[c], ws.color[c], wm) + tg[c];
  const am = sstep(0.0, 0.25, alpha);
  const k = clamp((0.06 + 0.60 * fres) * strength, 0, 0.72) * am;
  const hor = hexToLinear(typeof o.horizonColor === 'string' ? o.horizonColor : WPR_DEFAULTS.horizonColor);
  const zen = hexToLinear(typeof o.zenithColor === 'string' ? o.zenithColor : WPR_DEFAULTS.zenithColor);
  const sp = wprSparkleCPU(wpos[0] + Rx * 1.7, wpos[2] + Rz * 1.7, time, o);
  const gk = sp * glint * (0.30 + 0.70 * fres) * am;
  for (let c = 0; c < 3; c += 1) {
    const outC = lerp(col[c], rcol[c], k) + (hor[c] * 0.55 + zen[c] * 0.35 + 0.10) * gk;
    dst[c] = outC;
  }
  return dst;
}

/** 버텍스 주입 — 기존 vWorldPos varying 이 있으면 그대로 두고, 없으면 v49WprWorld 를 선언+계산한다. */
export function injectWaterReflectionVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectWaterReflectionVertex: 소스 문자열이 필요합니다');
  if (/varying\s+vec3\s+vWorldPos\s*;/.test(src)) return src; // 기존 월드 varying 재사용
  if (src.indexOf('v49WprWorld') >= 0) return src; // 멱등
  const mainIdx = src.indexOf('void main');
  if (mainIdx < 0) throw new Error('injectWaterReflectionVertex: void main 앵커가 없습니다');
  const gp = src.indexOf('gl_Position');
  if (gp < 0) throw new Error('injectWaterReflectionVertex: gl_Position 앵커가 없습니다');
  let out = src.slice(0, mainIdx) + WPR_SHADER_SOURCES.vertexVarying + '\n' + src.slice(mainIdx);
  const gp2 = out.indexOf('gl_Position');
  out = out.slice(0, gp2) + WPR_SHADER_SOURCES.vertexInject + ' ' + out.slice(gp2);
  return out;
}
/** 프래그먼트 주입 — 월드 varying 자동 감지, tonemapping 앞(또는 마지막 } 앞)에서 v49WprApply 적용. 멱등. */
export function injectWaterReflectionFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectWaterReflectionFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('v49WprApply(') >= 0) return src; // 멱등
  const mainIdx = src.indexOf('void main');
  if (mainIdx < 0) throw new Error('injectWaterReflectionFragment: void main 앵커가 없습니다');
  if (src.indexOf('gl_FragColor') < 0) throw new Error('injectWaterReflectionFragment: gl_FragColor 앵커가 없습니다');
  const hasWorld = /varying\s+vec3\s+vWorldPos\s*;/.test(src);
  const worldExpr = hasWorld ? 'vWorldPos' : 'v49WprWorld';
  let pars = WPR_FRAGMENT_PARS;
  if (!hasWorld) pars = 'varying vec3 v49WprWorld;\n' + pars;
  let out = src.slice(0, mainIdx) + pars + '\n' + src.slice(mainIdx);
  const applyLine = '  gl_FragColor.rgb = v49WprApply(gl_FragColor.rgb, gl_FragColor.a, ' + worldExpr + ', cameraPosition);\n';
  const tonemapIdx = out.indexOf('#include <tonemapping_fragment>');
  if (tonemapIdx >= 0) {
    const lineStart = out.lastIndexOf('\n', tonemapIdx) + 1;
    out = out.slice(0, lineStart) + applyLine + out.slice(lineStart);
  } else {
    const endIdx = out.lastIndexOf('}');
    if (endIdx < 0) throw new Error('injectWaterReflectionFragment: 출력 앵커가 없습니다');
    out = out.slice(0, endIdx) + '\n' + applyLine + out.slice(endIdx);
  }
  return out;
}

function normalizeTorchListCPU(list, label, field) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new TypeError(label + ': ' + field + ' 는 배열이어야 합니다');
  if (list.length > WPR_MAX_TORCHES) throw new RangeError(label + ': ' + field + ' 최대 ' + WPR_MAX_TORCHES + '개');
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i];
    if (!isPlainObject(t)) throw new TypeError(label + ': ' + field + '[' + i + '] 는 객체여야 합니다');
    for (const k of Object.keys(t)) {
      if (['position', 'color', 'intensity'].indexOf(k) < 0) throw new TypeError(label + ': ' + field + '[' + i + '] 알 수 없는 키 ' + k);
    }
    let pos;
    if (Array.isArray(t.position) && t.position.length === 3 && t.position.every(isFiniteNum)) pos = [t.position[0], t.position[1], t.position[2]];
    else if (t.position && isFiniteNum(t.position.x) && isFiniteNum(t.position.y) && isFiniteNum(t.position.z)) pos = [t.position.x, t.position.y, t.position.z];
    else throw new TypeError(label + ': ' + field + '[' + i + '].position 은 [x,y,z] 여야 합니다');
    let colorHex = '#ffb060';
    const color = t.color === undefined ? null : t.color;
    if (color !== null) {
      if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)) colorHex = color;
      else if (Array.isArray(color) && color.length === 3 && color.every(isFiniteNum)) {
        colorHex = '#' + color.map((c) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
      } else throw new TypeError(label + ': ' + field + '[' + i + '].color 는 #RRGGBB 또는 [r,g,b] 0~1');
    }
    const intensity = t.intensity === undefined ? 1 : readNumRange(t.intensity, [0, 8], field + '[' + i + '].intensity', label);
    const lin = hexToLinear(colorHex).map((c) => c * intensity);
    out.push(Object.freeze({ position: Object.freeze(pos), colorHex, intensity, linearColor: Object.freeze(lin) }));
  }
  return out;
}
function normalizeWallListCPU(list, label) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new TypeError(label + ': walls 는 배열이어야 합니다');
  if (list.length > WPR_MAX_WALLS) throw new RangeError(label + ': walls 최대 ' + WPR_MAX_WALLS + '개');
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const w = list[i];
    if (!isPlainObject(w)) throw new TypeError(label + ': walls[' + i + '] 는 객체여야 합니다');
    for (const k of Object.keys(w)) {
      if (['azimuth', 'halfWidth', 'height', 'color'].indexOf(k) < 0) throw new TypeError(label + ': walls[' + i + '] 알 수 없는 키 ' + k);
    }
    if (!isFiniteNum(w.azimuth)) throw new TypeError(label + ': walls[' + i + '].azimuth 는 유한한 수(도)여야 합니다');
    const halfWidth = w.halfWidth === undefined ? 20 : readNumRange(w.halfWidth, [2, 120], 'walls[' + i + '].halfWidth', label);
    const height = w.height === undefined ? 0.09 : readNumRange(w.height, [0.005, 0.4], 'walls[' + i + '].height', label);
    const color = readHexColor(w.color === undefined ? '#2b3042' : w.color, 'walls[' + i + '].color', label);
    out.push(Object.freeze({ azimuth: w.azimuth, halfWidth, height, color, azimuthRad: w.azimuth * DEG2RAD, halfWidthRad: halfWidth * DEG2RAD }));
  }
  return out;
}

export function normalizeWaterReflectionOptions(opts) {
  const label = 'normalizeWaterReflectionOptions';
  const o = assertOptionKeys(opts, WPR_OPTION_KEYS, label);
  const R = WPR_RANGES;
  const num = (k) => (o[k] === undefined ? WPR_DEFAULTS[k] : readNumRange(o[k], R[k], k, label));
  const strength = num('strength');
  const fresnelPower = num('fresnelPower');
  const rippleScale = num('rippleScale');
  const rippleSpeed = num('rippleSpeed');
  const skyMix = num('skyMix');
  const wallMix = num('wallMix');
  const torchMix = num('torchMix');
  const glint = num('glint');
  const wallHeight = num('wallHeight');
  const sparkleScale = num('sparkleScale');
  const sparkleRate = num('sparkleRate');
  const seed = num('seed');
  const torchFalloff = num('torchFalloff');
  const torchGlintPower = num('torchGlintPower');
  const torchBroad = num('torchBroad');
  const zenithColor = readHexColor(o.zenithColor === undefined ? WPR_DEFAULTS.zenithColor : o.zenithColor, 'zenithColor', label);
  const horizonColor = readHexColor(o.horizonColor === undefined ? WPR_DEFAULTS.horizonColor : o.horizonColor, 'horizonColor', label);
  const wallColor = readHexColor(o.wallColor === undefined ? WPR_DEFAULTS.wallColor : o.wallColor, 'wallColor', label);
  let panorama = WPR_DEFAULTS.panorama;
  if (o.panorama !== undefined) {
    if (typeof o.panorama !== 'boolean') throw new TypeError(label + ': panorama 는 boolean 이어야 합니다');
    panorama = o.panorama;
  }
  const torches = normalizeTorchListCPU(o.torches, label, 'torches');
  const walls = normalizeWallListCPU(o.walls, label);
  return Object.freeze({
    strength, fresnelPower, rippleScale, rippleSpeed, skyMix, wallMix, torchMix, glint,
    zenithColor, horizonColor, wallColor, wallHeight, panorama, sparkleScale, sparkleRate, seed,
    torchFalloff, torchGlintPower, torchBroad, torches, walls,
  });
}

export function createWaterPlanarReflection(THREE, opts) {
  const label = 'darkchoco_triplanar_ssr_skills_v49.createWaterPlanarReflection';
  assertThree(THREE, ['Color', 'Vector3', 'Vector2', 'Vector4', 'ShaderMaterial'], label);
  const o = normalizeWaterReflectionOptions(opts);

  const zeroTorchPos = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const zeroTorchCol = [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)];
  const zeroWallAz = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  const zeroWallH = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
  const zeroWallCol = [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)];

  const U = {
    uWprTime: { value: 0 },
    uWprParams: { value: new THREE.Vector4(o.strength, o.fresnelPower, o.rippleScale, o.glint) },
    uWprParams2: { value: new THREE.Vector4(o.skyMix, o.wallMix, o.torchMix, 0) },
    uWprRipple: { value: new THREE.Vector4(o.rippleSpeed, o.sparkleScale, o.sparkleRate, o.seed) },
    uWprZenith: { value: new THREE.Color().fromArray(hexToLinear(o.zenithColor)) },
    uWprHorizon: { value: new THREE.Color().fromArray(hexToLinear(o.horizonColor)) },
    uWprWallColor: { value: new THREE.Color().fromArray(hexToLinear(o.wallColor)) },
    uWprWallParams: { value: new THREE.Vector4(o.wallHeight, 0, 0, o.panorama ? 1 : 0) },
    uWprTorchCount: { value: 0 },
    uWprTorchPos: { value: zeroTorchPos },
    uWprTorchCol: { value: zeroTorchCol },
    uWprTorchParams: { value: new THREE.Vector4(o.torchFalloff, o.torchGlintPower, 0, o.torchBroad) },
    uWprWallAz: { value: zeroWallAz },
    uWprWallH: { value: zeroWallH },
    uWprWallCol: { value: zeroWallCol },
  };
  const UNIFORM_NAMES = WPR_SHADER_SOURCES.uniformNames;

  const state = {
    time: 0, strength: o.strength, fresnelPower: o.fresnelPower, rippleScale: o.rippleScale, rippleSpeed: o.rippleSpeed,
    skyMix: o.skyMix, wallMix: o.wallMix, torchMix: o.torchMix, glint: o.glint,
    zenithColor: o.zenithColor, horizonColor: o.horizonColor, wallColor: o.wallColor, wallHeight: o.wallHeight,
    panorama: o.panorama, sparkleScale: o.sparkleScale, sparkleRate: o.sparkleRate, seed: o.seed,
    torchFalloff: o.torchFalloff, torchGlintPower: o.torchGlintPower, torchBroad: o.torchBroad,
    torches: o.torches, walls: o.walls, enabled: true,
  };
  const records = new Map(); // material → { vertexShader, fragmentShader, uniforms(keys), hadUniforms }
  let disposed = false;
  let report = null;

  function applyTorchesToUniform(list) {
    for (let i = 0; i < WPR_MAX_TORCHES; i += 1) {
      if (i < list.length) {
        U.uWprTorchPos.value[i].set(list[i].position[0], list[i].position[1], list[i].position[2]);
        const c = list[i].linearColor;
        U.uWprTorchCol.value[i].setRGB(c[0], c[1], c[2]);
      } else {
        U.uWprTorchPos.value[i].set(0, 0, 0);
        U.uWprTorchCol.value[i].setRGB(0, 0, 0);
      }
    }
    U.uWprTorchCount.value = list.length;
  }
  function applyWallsToUniform(list) {
    for (let i = 0; i < WPR_MAX_WALLS; i += 1) {
      if (i < list.length) {
        U.uWprWallAz.value[i].set(list[i].azimuthRad, list[i].halfWidthRad);
        U.uWprWallH.value[i].set(list[i].height, 0, 0, 0);
        const c = hexToLinear(list[i].color);
        U.uWprWallCol.value[i].setRGB(c[0], c[1], c[2]);
      } else {
        U.uWprWallAz.value[i].set(0, 0);
        U.uWprWallH.value[i].set(0, 0, 0, 0);
        U.uWprWallCol.value[i].setRGB(0, 0, 0);
      }
    }
    U.uWprWallParams.value.z = list.length;
  }
  applyTorchesToUniform(state.torches);
  applyWallsToUniform(state.walls);

  function refreshParams() {
    U.uWprParams.value.set(state.strength, state.fresnelPower, state.rippleScale, state.glint);
    U.uWprParams2.value.set(state.skyMix, state.wallMix, state.torchMix, 0);
    U.uWprRipple.value.set(state.rippleSpeed, state.sparkleScale, state.sparkleRate, state.seed);
    U.uWprWallParams.value.set(state.wallHeight, 0, state.walls.length, state.panorama ? 1 : 0);
    U.uWprTorchParams.value.set(state.torchFalloff, state.torchGlintPower, 0, state.torchBroad);
  }

  /** 기존 물 ShaderMaterial 에 반사 패치를 입힌다. 반환: 새로 패치된 재질 수(0|1). */
  function attach(material) {
    if (disposed || !material || material.isShaderMaterial !== true) return 0;
    if (records.has(material)) return 0;
    if (typeof material.vertexShader !== 'string' || typeof material.fragmentShader !== 'string') return 0;
    const orig = {
      vertexShader: material.vertexShader,
      fragmentShader: material.fragmentShader,
      addedUniforms: [],
      hadUniforms: !!material.uniforms,
    };
    let vOut; let fOut;
    try {
      vOut = injectWaterReflectionVertex(material.vertexShader);
      fOut = injectWaterReflectionFragment(material.fragmentShader);
    } catch (e) {
      return 0;
    }
    material.vertexShader = vOut;
    material.fragmentShader = fOut;
    if (!material.uniforms) material.uniforms = {};
    const names = [];
    for (const n of UNIFORM_NAMES) {
      if (!hasOwn(material.uniforms, n)) orig.addedUniforms.push(n);
      material.uniforms[n] = U[n];
      names.push(n);
    }
    material.needsUpdate = true;
    records.set(material, orig);
    return 1;
  }
  function detach(material) {
    const rec = records.get(material);
    if (!rec) return 0;
    material.vertexShader = rec.vertexShader;
    material.fragmentShader = rec.fragmentShader;
    if (material.uniforms) {
      for (const n of rec.addedUniforms) delete material.uniforms[n];
    }
    material.needsUpdate = true;
    records.delete(material);
    return 1;
  }

  function setTorches(list) {
    if (disposed) return state.torches.length;
    try {
      const clean = normalizeTorchListCPU(list, label, 'torches');
      state.torches = clean;
      applyTorchesToUniform(clean);
      return clean.length;
    } catch (e) {
      return state.torches.length;
    }
  }
  function setWalls(list) {
    if (disposed) return state.walls.length;
    try {
      const clean = normalizeWallListCPU(list, label);
      state.walls = clean;
      applyWallsToUniform(clean);
      return clean.length;
    } catch (e) {
      return state.walls.length;
    }
  }
  function setSky(sky) {
    if (disposed || !sky || typeof sky !== 'object') return false;
    if (typeof sky.zenith === 'string' && /^#[0-9a-fA-F]{6}$/.test(sky.zenith)) {
      state.zenithColor = sky.zenith;
      const c = hexToLinear(sky.zenith);
      U.uWprZenith.value.setRGB(c[0], c[1], c[2]);
    }
    if (typeof sky.horizon === 'string' && /^#[0-9a-fA-F]{6}$/.test(sky.horizon)) {
      state.horizonColor = sky.horizon;
      const c = hexToLinear(sky.horizon);
      U.uWprHorizon.value.setRGB(c[0], c[1], c[2]);
    }
    if (typeof sky.wallColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(sky.wallColor)) {
      state.wallColor = sky.wallColor;
      const c = hexToLinear(sky.wallColor);
      U.uWprWallColor.value.setRGB(c[0], c[1], c[2]);
    }
    return true;
  }
  function setStrength(v) {
    if (disposed || !isFiniteNum(v)) return state.strength;
    state.strength = clamp(v, WPR_RANGES.strength[0], WPR_RANGES.strength[1]);
    refreshParams();
    return state.strength;
  }
  function setGlint(v) {
    if (disposed || !isFiniteNum(v)) return state.glint;
    state.glint = clamp(v, WPR_RANGES.glint[0], WPR_RANGES.glint[1]);
    refreshParams();
    return state.glint;
  }
  function setFresnelPower(v) {
    if (disposed || !isFiniteNum(v)) return state.fresnelPower;
    state.fresnelPower = clamp(v, WPR_RANGES.fresnelPower[0], WPR_RANGES.fresnelPower[1]);
    refreshParams();
    return state.fresnelPower;
  }
  function setRipple(scale, speed) {
    if (disposed) return [state.rippleScale, state.rippleSpeed];
    if (isFiniteNum(scale)) state.rippleScale = clamp(scale, WPR_RANGES.rippleScale[0], WPR_RANGES.rippleScale[1]);
    if (isFiniteNum(speed)) state.rippleSpeed = clamp(speed, WPR_RANGES.rippleSpeed[0], WPR_RANGES.rippleSpeed[1]);
    refreshParams();
    return [state.rippleScale, state.rippleSpeed];
  }
  function setEnabled(en) {
    if (disposed) return state.enabled;
    state.enabled = !!en;
    U.uWprParams.value.x = state.enabled ? state.strength : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    const d = clamp(dt, 0, 0.25);
    state.time += d;
    U.uWprTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = t;
    U.uWprTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      time: state.time, strength: state.enabled ? state.strength : 0, enabled: state.enabled,
      fresnelPower: state.fresnelPower, rippleScale: state.rippleScale, rippleSpeed: state.rippleSpeed,
      skyMix: state.skyMix, wallMix: state.wallMix, torchMix: state.torchMix, glint: state.glint,
      zenithColor: state.zenithColor, horizonColor: state.horizonColor, wallColor: state.wallColor,
      wallHeight: state.wallHeight, panorama: state.panorama, torches: state.torches.length, walls: state.walls.length,
      attached: records.size, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      attachedMaterials: records.size, drawCallsAdded: 0, textures: 0, renderTargets: 0, halfFloatUsed: false,
      torches: state.torches.length, walls: state.walls.length,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    for (const mat of Array.from(records.keys())) {
      try { if (detach(mat)) materials += 1; } catch (e) { errors += 1; }
    }
    report = Object.freeze({ disposed: true, materials, textures: 0, renderTargets: 0, halfFloatUsed: false, errors });
    return report;
  }

  return {
    kind: 'water_planar_reflection',
    uniforms: U,
    state,
    attach, detach, setTorches, setWalls, setSky,
    setStrength, setGlint, setFresnelPower, setRipple, setEnabled, update, seek,
    getState, getStats,
    stats: getStats(),
    dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ SkillVFX3DV49 — 고화질 3D 스킬 셰이더 VFX 3종 (각 1드로우콜)
   ════════════════════════════════════════════════════════════════════════ */
export const SKILL_VFX_IDS = Object.freeze(['warrior_whirl', 'archer_meteor', 'mage_blackhole']);
export const SKILL_VFX_DEFS = Object.freeze({
  warrior_whirl: Object.freeze({
    id: 'warrior_whirl', label: '전사 회전 베기', duration: 0.72, radius: 3.2, height: 1.05,
    colorA: '#ffc26b', colorB: '#ff7a1f', colorC: '#c83a12', sweepTurns: 1.12, arcSpanStart: 1.95, arcSpanEnd: 1.25,
  }),
  archer_meteor: Object.freeze({
    id: 'archer_meteor', label: '궁수 유성 화살비', duration: 1.25, radius: 3.6, height: 7.0,
    colorA: '#eaffff', colorB: '#7fe0ff', colorC: '#ffd27a', lanes: 11,
  }),
  mage_blackhole: Object.freeze({
    id: 'mage_blackhole', label: '마법사 비전 블랙홀/메테오 코어', duration: 1.5, radius: 2.8, height: 1.6,
    colorA: '#f3d8ff', colorB: '#9a5cff', colorC: '#ff5fd2', shardLanes: 10,
  }),
});
export const SKILL_VFX_RANGES = Object.freeze({
  radius: Object.freeze([0.5, 12]), intensity: Object.freeze([0.2, 3]), facing: Object.freeze([-360, 360]), height: Object.freeze([0.5, 16]),
});
export const SKILL_VFX_DEFAULTS = Object.freeze({ seed: 7, radiusScale: 1, intensityScale: 1 });
const SKILL_VFX_OPTION_KEYS = Object.freeze(['parent', 'seed', 'radiusScale', 'intensityScale']);

export const SKILL_VFX_VERTEX_QUAD = Object.freeze([
  'varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n'));
export const SKILL_VFX_VERTEX_PART = Object.freeze([
  'attribute float aPart;',
  'varying vec2 vUv;',
  'varying float vPart;',
  'void main() {',
  '  vUv = uv;',
  '  vPart = aPart;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n'));

export const SKILL_WHIRL_FRAGMENT = Object.freeze([
  'uniform float uTime;',
  'uniform float uProgress;',
  'uniform float uIntensity;',
  'uniform float uSpin;',
  'uniform vec3 uColorA;',
  'uniform vec3 uColorB;',
  'uniform vec3 uColorC;',
  'varying vec2 vUv;',
  'float v49Arc(float ang, float lead, float r, float span) {',
  '  float d = mod(lead - ang, 6.2831853);',
  '  if (d > span) return 0.0;',
  '  float u = d / span;',
  '  float trail = pow(1.0 - u, 1.7);',
  '  float rCenter = 0.90 - 0.20 * pow(u, 1.3);',
  '  float halfW = 0.11 * (1.0 - 0.55 * u) + 0.025;',
  '  return smoothstep(halfW, halfW * 0.25, abs(r - rCenter)) * trail;',
  '}',
  'void main() {',
  '  vec2 q = vUv * 2.0 - 1.0;',
  '  float r = length(q);',
  '  float ang = atan(q.y, q.x);',
  '  float sweep = uSpin + uProgress * 6.2831853 * 1.12;',
  '  float span = mix(1.95, 1.25, uProgress);',
  '  float a1 = v49Arc(ang, sweep, r, span);',
  '  float a2 = v49Arc(ang, sweep + 3.14159265, r, span);',
  '  float core = a1 + a2;',
  '  if (core <= 0.002) discard;',
  '  float edge = smoothstep(0.5, 1.0, core);',
  '  vec3 col = mix(uColorC, uColorB, smoothstep(0.0, 0.55, core));',
  '  col = mix(col, uColorA, edge * 0.55);',
  '  float env = uIntensity * smoothstep(0.0, 0.10, uProgress) * (1.0 - smoothstep(0.72, 1.0, uProgress));',
  '  gl_FragColor = vec4(col * (0.62 + 0.85 * core) * env, clamp(core * 1.25, 0.0, 1.0) * env);',
  '}',
].join('\n'));

export const SKILL_ARCHER_FRAGMENT = Object.freeze([
  'uniform float uTime;',
  'uniform float uProgress;',
  'uniform float uIntensity;',
  'uniform float uSeed;',
  'uniform vec3 uColorA;',
  'uniform vec3 uColorB;',
  'uniform vec3 uColorC;',
  'varying vec2 vUv;',
  'varying float vPart;',
  'float v49Hash12(vec2 p) {',
  '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
  '  p3 += dot(p3, p3.yzx + 33.33);',
  '  return fract((p3.x + p3.y) * p3.z);',
  '}',
  'void main() {',
  '  vec3 outCol = vec3(0.0);',
  '  float outA = 0.0;',
  '  if (vPart < 0.5) {',
  '    float lanes = 11.0;',
  '    float x = vUv.x * lanes;',
  '    float id = floor(x);',
  '    float fr = fract(x) - 0.5;',
  '    float rnd = v49Hash12(vec2(id, floor(uSeed)));',
  '    float rnd2 = v49Hash12(vec2(id + 7.0, floor(uSeed) + 3.0));',
  '    float lane = smoothstep(0.42, 0.05, abs(fr));',
  '    float speed = 1.6 + rnd * 1.2;',
  '    float fall = fract(rnd2 + uProgress * speed * 1.35);',
  '    float yHead = 1.0 - fall;',
  '    float above = step(yHead, vUv.y);',
  '    float trail = pow(max(1.0 - (vUv.y - yHead) * 2.6, 0.0), 1.6) * above;',
  '    float head = smoothstep(0.10, 0.0, abs(vUv.y - yHead));',
  '    float beam = lane * (trail * 0.85 + head * 1.3) * step(0.15, rnd + 0.15);',
  '    float impact = lane * smoothstep(0.10, 0.0, vUv.y) * smoothstep(0.22, 0.0, abs(fall - 0.92)) * 1.6;',
  '    float I = (beam + impact) * uIntensity;',
  '    vec3 col = mix(uColorB, uColorA, clamp(head + impact, 0.0, 1.0));',
  '    col = mix(col, uColorC, clamp(trail * 0.45, 0.0, 1.0));',
  '    outCol = col * (0.9 + 1.2 * I) * I;',
  '    outA = clamp(I, 0.0, 1.0);',
  '  } else {',
  '    float rr = vUv.y;',
  '    float ang = vUv.x * 6.2831853;',
  '    float wave1 = fract(uProgress * 0.9);',
  '    float ringPos = 0.08 + wave1 * 0.92;',
  '    float ring = smoothstep(0.075, 0.0, abs(rr - ringPos)) * (1.0 - wave1 * 0.85);',
  '    float wave2 = fract(uProgress * 0.9 + 0.5);',
  '    float ringPos2 = 0.08 + wave2 * 0.92;',
  '    float ring2 = smoothstep(0.05, 0.0, abs(rr - ringPos2)) * (1.0 - wave2 * 0.9) * 0.55;',
  '    float spokes = pow(0.5 + 0.5 * cos(ang * 14.0 + v49Hash12(vec2(floor(ang * 2.2), 3.0)) * 6.0), 8.0);',
  '    float crack = spokes * smoothstep(0.85, 0.0, rr) * smoothstep(0.02, 0.12, rr) * (1.0 - uProgress) * 0.9;',
  '    float I = (ring + ring2 + crack) * uIntensity * smoothstep(0.0, 0.08, uProgress) * (1.0 - smoothstep(0.86, 1.0, uProgress));',
  '    vec3 col = mix(uColorB, uColorA, clamp(ring + ring2 + crack, 0.0, 1.0));',
  '    col = mix(col, uColorC, ring * 0.35);',
  '    outCol = col * (0.9 + 1.1 * I) * I;',
  '    outA = clamp(I, 0.0, 1.0);',
  '  }',
  '  if (outA <= 0.002) discard;',
  '  gl_FragColor = vec4(outCol, outA);',
  '}',
].join('\n'));

export const SKILL_MAGE_FRAGMENT = Object.freeze([
  'uniform float uTime;',
  'uniform float uProgress;',
  'uniform float uIntensity;',
  'uniform float uSeed;',
  'uniform vec3 uColorA;',
  'uniform vec3 uColorB;',
  'uniform vec3 uColorC;',
  'varying vec2 vUv;',
  'float v49Hash12(vec2 p) {',
  '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
  '  p3 += dot(p3, p3.yzx + 33.33);',
  '  return fract((p3.x + p3.y) * p3.z);',
  '}',
  'void main() {',
  '  vec2 q = vUv * 2.0 - 1.0;',
  '  float r = length(q);',
  '  if (r > 1.02) discard;',
  '  float ang = atan(q.y, q.x);',
  '  float p = uProgress;',
  '  float env = smoothstep(0.0, 0.12, p) * (1.0 - smoothstep(0.86, 1.0, p));',
  '  float coreR = mix(0.16, 0.34, smoothstep(0.0, 0.7, p));',
  '  float core = 1.0 - smoothstep(coreR - 0.03, coreR + 0.03, r);',
  '  float swirl = ang * 3.0 + p * 6.2831853 * 2.4 + r * 9.0 - uTime * 1.5;',
  '  float rim = smoothstep(coreR + 0.10, coreR - 0.02, r) * smoothstep(coreR - 0.12, coreR - 0.01, r);',
  '  float rimTex = 0.65 + 0.35 * sin(swirl);',
  '  vec3 rimCol = mix(uColorB, uColorA, rim * rimTex);',
  '  float w1 = 0.58 + 0.05 * sin(ang * 5.0 + p * 12.0 + uSeed) + 0.025 * sin(ang * 11.0 - p * 16.0);',
  '  float ring1 = smoothstep(0.045, 0.0, abs(r - w1)) * (0.55 + 0.45 * sin(ang * 3.0 + p * 20.0));',
  '  float w2 = 0.80 + 0.03 * sin(ang * 4.0 - p * 10.0 + 1.3);',
  '  float ring2 = smoothstep(0.03, 0.0, abs(r - w2)) * (0.45 + 0.55 * sin(ang * 7.0 - p * 14.0 + 0.7));',
  '  float lanes = 10.0;',
  '  float aRot = ang / 6.2831853 + p * 1.7;',
  '  float id = floor(fract(aRot) * lanes);',
  '  float fr = fract(fract(aRot) * lanes) - 0.5;',
  '  float sr = 0.46 + 0.40 * v49Hash12(vec2(id, 5.0 + floor(uSeed)));',
  '  float slen = 0.10 + 0.10 * v49Hash12(vec2(id + 3.0, 9.0));',
  '  float arcMask = smoothstep(slen, 0.0, abs(fr) * (6.2831853 / lanes) * sr);',
  '  float radMask = smoothstep(0.045, 0.01, abs(r - sr));',
  '  float shard = arcMask * radMask * step(0.35, v49Hash12(vec2(id + 11.0, 2.0)));',
  '  float flash = smoothstep(0.78, 0.90, p) * (1.0 - smoothstep(0.90, 1.0, p));',
  '  float flashCore = flash * smoothstep(0.85, 0.0, r);',
  '  vec3 col = vec3(0.03, 0.01, 0.06) * core;',
  '  col += rimCol * rim * (0.8 + 0.5 * rimTex);',
  '  col += uColorB * ring1 * 0.9 + uColorC * ring2 * 0.8;',
  '  col += uColorA * shard * 1.1;',
  '  col += mix(uColorA, uColorC, 0.5) * flashCore * 2.2;',
  '  float alpha = clamp(core * 0.92 + rim + ring1 + ring2 + shard + flashCore, 0.0, 1.0);',
  '  gl_FragColor = vec4(col * (0.7 + 0.9 * uIntensity) * env, alpha * env);',
  '}',
].join('\n'));

export const SKILL_SHADER_SOURCES = Object.freeze({
  vertexQuad: SKILL_VFX_VERTEX_QUAD,
  vertexPart: SKILL_VFX_VERTEX_PART,
  whirlFragment: SKILL_WHIRL_FRAGMENT,
  archerFragment: SKILL_ARCHER_FRAGMENT,
  mageFragment: SKILL_MAGE_FRAGMENT,
});

/** 스킬 시간 엔벨로프(0..1) — 시작 페이드 인 · 끝 페이드 아웃. */
export function skillEnvelopeCPU(skillId, progress) {
  const p = clamp(progress, 0, 1);
  if (skillId === 'warrior_whirl') return sstep(0.0, 0.10, p) * (1 - sstep(0.72, 1.0, p));
  if (skillId === 'archer_meteor') return sstep(0.0, 0.08, p) * (1 - sstep(0.86, 1.0, p));
  if (skillId === 'mage_blackhole') return sstep(0.0, 0.12, p) * (1 - sstep(0.86, 1.0, p));
  return 0;
}
/** 결정론 스킬 프레임 샘플 — 셰이더 uniform·테스트 미러. */
export function sampleSkillFrame(skillId, t, params) {
  const def = SKILL_VFX_DEFS[skillId];
  if (!def) return null;
  const pr = params || {};
  const time = isFiniteNum(t) ? Math.max(0, t) : 0;
  const radius = isFiniteNum(pr.radius) ? clamp(pr.radius, SKILL_VFX_RANGES.radius[0], SKILL_VFX_RANGES.radius[1]) : def.radius;
  const intensity = isFiniteNum(pr.intensity) ? clamp(pr.intensity, SKILL_VFX_RANGES.intensity[0], SKILL_VFX_RANGES.intensity[1]) : 1;
  const facing = isFiniteNum(pr.facing) ? pr.facing : 0;
  const active = time >= 0 && time < def.duration;
  const progress = clamp(time / def.duration, 0, 1);
  const envelope = skillEnvelopeCPU(skillId, progress);
  if (skillId === 'warrior_whirl') {
    const sweep = facing * DEG2RAD + progress * TAU * def.sweepTurns;
    const arcSpan = lerp(def.arcSpanStart, def.arcSpanEnd, progress);
    return Object.freeze({ id: skillId, active, duration: def.duration, time, progress, envelope, sweep, arcSpan, arc2: sweep + Math.PI, radius, intensity, facing });
  }
  if (skillId === 'archer_meteor') {
    return Object.freeze({
      id: skillId, active, duration: def.duration, time, progress, envelope,
      beamPhase: progress, shockRadius: 0.08 + fract(progress * 0.9) * 0.92, shockAlpha: envelope,
      radius, height: def.height, intensity,
    });
  }
  // mage_blackhole
  const coreRadius = lerp(0.16, 0.34, sstep(0.0, 0.7, progress));
  const flash = sstep(0.78, 0.90, progress) * (1 - sstep(0.90, 1.0, progress));
  return Object.freeze({
    id: skillId, active, duration: def.duration, time, progress, envelope,
    coreRadius, ringPhase: progress * TAU * 2.4, shardAngle: progress * TAU * 1.7, flash, radius, intensity,
  });
}
export function normalizeSkillVFXOptions(opts) {
  const label = 'normalizeSkillVFXOptions';
  const o = assertOptionKeys(opts, SKILL_VFX_OPTION_KEYS, label);
  let parent = null;
  if (o.parent !== undefined && o.parent !== null) {
    if (typeof o.parent !== 'object' || typeof o.parent.add !== 'function') throw new TypeError(label + ': parent 는 Object3D 여야 합니다');
    parent = o.parent;
  }
  const seed = o.seed === undefined ? SKILL_VFX_DEFAULTS.seed : readIntRange(o.seed, [0, 1000000], 'seed', label);
  const radiusScale = o.radiusScale === undefined ? SKILL_VFX_DEFAULTS.radiusScale : readNumRange(o.radiusScale, [0.25, 4], 'radiusScale', label);
  const intensityScale = o.intensityScale === undefined ? SKILL_VFX_DEFAULTS.intensityScale : readNumRange(o.intensityScale, [0.25, 4], 'intensityScale', label);
  return Object.freeze({ parent, seed, radiusScale, intensityScale });
}

/** 궁수 유성 화살비 단일 BufferGeometry — 원통 셸(aPart=0) + 지면 안ulus(aPart=1) · 단위 반경 1 · 높이 1. */
function buildArcherUnitGeometry(THREE) {
  const segs = 48;
  const pos = [];
  const uvs = [];
  const parts = [];
  const idx = [];
  // ── 원통 셸: y 0..1, 반경 1, uv.x = 각도 0..1, uv.y = 높이 0..1
  const shellBase = 0;
  for (let i = 0; i <= segs; i += 1) {
    const u = i / segs;
    const a = u * TAU;
    const x = Math.cos(a); const z = Math.sin(a);
    pos.push(x, 0, z); uvs.push(u, 0); parts.push(0);
    pos.push(x, 1, z); uvs.push(u, 1); parts.push(0);
  }
  for (let i = 0; i < segs; i += 1) {
    const a = shellBase + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  // ── 지면 안ulus: 반경 0.10..1.40, y=0.004, uv.x = 각도, uv.y = 0(안)..1(밖)
  const ringBase = pos.length / 3;
  const rIn = 0.10; const rOut = 1.40;
  for (let i = 0; i <= segs; i += 1) {
    const u = i / segs;
    const a = u * TAU;
    const cx = Math.cos(a); const cz = Math.sin(a);
    pos.push(cx * rIn, 0.004, cz * rIn); uvs.push(u, 0); parts.push(1);
    pos.push(cx * rOut, 0.004, cz * rOut); uvs.push(u, 1); parts.push(1);
  }
  for (let i = 0; i < segs; i += 1) {
    const a = ringBase + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

export function createSkillVFX(THREE, opts) {
  const label = 'darkchoco_triplanar_ssr_skills_v49.createSkillVFX';
  assertThree(THREE, ['Group', 'Mesh', 'BufferGeometry', 'Float32BufferAttribute', 'PlaneGeometry', 'ShaderMaterial', 'Color', 'AdditiveBlending', 'NormalBlending', 'DoubleSide', 'Vector3'], label);
  const o = normalizeSkillVFXOptions(opts);
  const group = new THREE.Group();
  group.name = 'v49_skill_vfx';

  const skills = {};
  let activeCount = 0;
  let disposed = false;
  let report = null;
  let cameraRef = null;
  let updateCalls = 0;
  let playCount = 0;
  let finishedCount = 0;

  function makeColor(hex) {
    const c = hexToLinear(hex);
    return new THREE.Color().fromArray(c);
  }
  function makeUniforms(def) {
    const U = {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uIntensity: { value: 1 },
      uSeed: { value: o.seed },
      uColorA: { value: makeColor(def.colorA) },
      uColorB: { value: makeColor(def.colorB) },
      uColorC: { value: makeColor(def.colorC) },
    };
    if (def.id === 'warrior_whirl') U.uSpin = { value: 0 };
    return U;
  }
  function buildSkill(def) {
    let geometry;
    let vertexShader;
    let fragmentShader;
    let blending;
    if (def.id === 'warrior_whirl') {
      geometry = new THREE.PlaneGeometry(1, 1);
      vertexShader = SKILL_VFX_VERTEX_QUAD;
      fragmentShader = SKILL_WHIRL_FRAGMENT;
      blending = THREE.AdditiveBlending;
    } else if (def.id === 'archer_meteor') {
      geometry = buildArcherUnitGeometry(THREE);
      vertexShader = SKILL_VFX_VERTEX_PART;
      fragmentShader = SKILL_ARCHER_FRAGMENT;
      blending = THREE.AdditiveBlending;
    } else {
      geometry = new THREE.PlaneGeometry(1, 1);
      vertexShader = SKILL_VFX_VERTEX_QUAD;
      fragmentShader = SKILL_MAGE_FRAGMENT;
      blending = THREE.NormalBlending;
    }
    const uniforms = makeUniforms(def);
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending,
      side: THREE.DoubleSide,
      name: 'v49_skill_' + def.id,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'v49_skill_mesh_' + def.id;
    mesh.visible = false;
    mesh.frustumCulled = false;
    if (def.id === 'warrior_whirl') mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    return {
      id: def.id, def, mesh, geometry, material, uniforms,
      active: false, time: 0, params: { x: 0, y: def.height, z: 0, radius: def.radius, facing: 0, intensity: 1 },
    };
  }
  for (const id of SKILL_VFX_IDS) skills[id] = buildSkill(SKILL_VFX_DEFS[id]);
  if (o.parent) o.parent.add(group);

  function applyUniforms(sk) {
    const p = sk.time / sk.def.duration;
    const frame = sampleSkillFrame(sk.id, sk.time, sk.params);
    sk.uniforms.uTime.value = sk.time;
    sk.uniforms.uProgress.value = clamp(p, 0, 1);
    sk.uniforms.uIntensity.value = frame ? frame.intensity : 1;
    if (sk.id === 'warrior_whirl') sk.uniforms.uSpin.value = (frame && frame.sweep) ? sk.params.facing * DEG2RAD : 0;
    return frame;
  }
  function activate(sk, params) {
    const pr = params && typeof params === 'object' ? params : {};
    const def = sk.def;
    const x = isFiniteNum(pr.x) ? pr.x : 0;
    const y = isFiniteNum(pr.y) ? pr.y : def.height;
    const z = isFiniteNum(pr.z) ? pr.z : 0;
    const radius = (isFiniteNum(pr.radius) ? clamp(pr.radius, SKILL_VFX_RANGES.radius[0], SKILL_VFX_RANGES.radius[1]) : def.radius) * o.radiusScale;
    const intensity = (isFiniteNum(pr.intensity) ? clamp(pr.intensity, SKILL_VFX_RANGES.intensity[0], SKILL_VFX_RANGES.intensity[1]) : 1) * o.intensityScale;
    const facing = isFiniteNum(pr.facing) ? pr.facing : 0;
    sk.params = { x, y, z, radius, facing, intensity };
    sk.time = 0;
    sk.mesh.position.set(x, y, z);
    if (sk.id === 'warrior_whirl') {
      sk.mesh.scale.set(radius * 2, radius * 2, 1);
    } else if (sk.id === 'archer_meteor') {
      sk.mesh.scale.set(radius, isFiniteNum(pr.height) ? clamp(pr.height, SKILL_VFX_RANGES.height[0], SKILL_VFX_RANGES.height[1]) : def.height, radius);
    } else {
      sk.mesh.scale.set(radius * 2, radius * 2, 1);
    }
    applyUniforms(sk);
    sk.mesh.visible = true;
    sk.active = true;
    playCount += 1;
  }
  function refreshActiveCount() {
    let n = 0;
    for (const id of SKILL_VFX_IDS) if (skills[id].active) n += 1;
    activeCount = n;
    return n;
  }

  /** 스킬 재생. 반환: 재생 시작 여부(boolean). */
  function play(skillId, params) {
    if (disposed || !hasOwn(skills, skillId)) return false;
    activate(skills[skillId], params);
    refreshActiveCount();
    return true;
  }
  function stop(skillId) {
    if (disposed || !hasOwn(skills, skillId)) return false;
    const sk = skills[skillId];
    sk.active = false;
    sk.mesh.visible = false;
    refreshActiveCount();
    return true;
  }
  function stopAll() {
    if (disposed) return 0;
    let n = 0;
    for (const id of SKILL_VFX_IDS) { if (skills[id].active) n += 1; skills[id].active = false; skills[id].mesh.visible = false; }
    refreshActiveCount();
    return n;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return null;
    const d = clamp(dt, 0, 0.25);
    updateCalls += 1;
    let updated = 0; let ended = 0;
    for (const id of SKILL_VFX_IDS) {
      const sk = skills[id];
      if (!sk.active) continue;
      sk.time += d;
      if (sk.time >= sk.def.duration) {
        sk.time = sk.def.duration;
        applyUniforms(sk);
        sk.active = false;
        sk.mesh.visible = false;
        ended += 1;
        finishedCount += 1;
        continue;
      }
      applyUniforms(sk);
      updated += 1;
    }
    if (cameraRef && skills.mage_blackhole.mesh.visible) skills.mage_blackhole.mesh.quaternion.copy(cameraRef.quaternion);
    if (ended > 0 || updated > 0) refreshActiveCount();
    return Object.freeze({ frame: updateCalls, dt: d, updated, ended, active: activeCount });
  }
  /** 결정론 시킹 — t 시점 프레임으로 즉시 맞춘다(테스트·프리뷰용). */
  function seek(skillId, t) {
    if (disposed || !hasOwn(skills, skillId) || !isFiniteNum(t)) return null;
    const sk = skills[skillId];
    sk.time = clamp(t, 0, sk.def.duration);
    const frame = applyUniforms(sk);
    sk.active = sk.time < sk.def.duration;
    sk.mesh.visible = sk.active;
    refreshActiveCount();
    return frame;
  }
  function setCamera(camera) {
    if (disposed) return false;
    cameraRef = camera && camera.isCamera ? camera : null;
    return !!cameraRef;
  }
  function getFrame(skillId) {
    if (!hasOwn(skills, skillId)) return null;
    const sk = skills[skillId];
    const f = sampleSkillFrame(skillId, sk.time, sk.params);
    return f ? Object.freeze(Object.assign({}, f, { visible: sk.mesh.visible, active: sk.active })) : null;
  }
  function getActive() {
    const list = [];
    for (const id of SKILL_VFX_IDS) if (skills[id].active) list.push(id);
    return Object.freeze(list);
  }
  function getState() {
    const st = {};
    for (const id of SKILL_VFX_IDS) {
      const sk = skills[id];
      st[id] = Object.freeze({ active: sk.active, time: sk.time, duration: sk.def.duration, visible: sk.mesh.visible, params: Object.freeze(Object.assign({}, sk.params)) });
    }
    return Object.freeze({ activeCount, active: getActive(), skills: Object.freeze(st), plays: playCount, finished: finishedCount, updates: updateCalls, disposed });
  }
  function getStats() {
    return Object.freeze({
      skills: SKILL_VFX_IDS.length, geometries: 3, materials: 3, textures: 0,
      drawCallsAdded: activeCount, active: activeCount, plays: playCount, finished: finishedCount,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let geometries = 0; let materials = 0; let errors = 0; let removed = 0;
    for (const id of SKILL_VFX_IDS) {
      const sk = skills[id];
      try { if (sk.geometry && sk.geometry.dispose) { sk.geometry.dispose(); geometries += 1; } } catch (e) { errors += 1; }
      try { if (sk.material && sk.material.dispose) { sk.material.dispose(); materials += 1; } } catch (e) { errors += 1; }
      sk.active = false; sk.mesh.visible = false;
    }
    try {
      if (group.parent && typeof group.parent.remove === 'function') { group.parent.remove(group); removed = 1; }
    } catch (e) { errors += 1; }
    activeCount = 0;
    cameraRef = null;
    report = Object.freeze({ disposed: true, geometries, materials, textures: 0, removedFromParent: removed, errors });
    return report;
  }

  return {
    kind: 'skill_vfx_3d',
    group, skills,
    play, stop, stopAll, update, seek, setCamera, getFrame, getActive, getState, getStats,
    stats: getStats(),
    dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 export
   ════════════════════════════════════════════════════════════════════════ */
export const TriplanarCliffV49 = Object.freeze({
  id: 'TriplanarCliffV49', create: createTriplanarCliff, defaults: TRI_DEFAULTS, ranges: TRI_RANGES,
  topStyles: TRI_TOP_STYLES, shaderSources: TRI_SHADER_SOURCES, programKey: TRI_SHADER_SOURCES.programKey,
});
export const WaterPlanarReflectionV49 = Object.freeze({
  id: 'WaterPlanarReflectionV49', create: createWaterPlanarReflection, defaults: WPR_DEFAULTS, ranges: WPR_RANGES,
  maxTorches: WPR_MAX_TORCHES, maxWalls: WPR_MAX_WALLS, shaderSources: WPR_SHADER_SOURCES,
});
export const SkillVFX3DV49 = Object.freeze({
  id: 'SkillVFX3DV49', create: createSkillVFX, defaults: SKILL_VFX_DEFAULTS, ranges: SKILL_VFX_RANGES,
  ids: SKILL_VFX_IDS, defs: SKILL_VFX_DEFS, shaderSources: SKILL_SHADER_SOURCES,
});

export default {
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
};
