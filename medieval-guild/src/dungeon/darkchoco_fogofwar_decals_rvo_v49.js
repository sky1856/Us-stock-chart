// darkchoco_fogofwar_decals_rvo_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 4탄 「던전 포그-오브-워 · 전투 지면 데칼 풀 · 군집 회피 스티어링」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1·2·3탄 파일 무수정 · THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(전부 절차 생성) · Math.random 없음 · DOM 없음 · 결정론.
//
//  ■ ① FogOfWarV49 — createFogOfWar(THREE, opts) — 던전 탐험 시야 & 포그-오브-워 (DataTexture 탐험 마스크)
//    · 월드 영역(기본 60×60 · 중심 [0,0])을 격자(기본 128×128)로 나눠
//      (a) explored 누적(한 번이라도 본 구역), (b) 현재 시야(플레이어 중심 원형, edgeSoftness 만큼 부드러운 감쇠), (c) 밝기(light)를 계산한다.
//      밝기 = max(현재 시야, explored × exploredShade) → 미탐험 = 어둠(0) · 탐험 완료 = 반음영(0.5) · 현재 시야 = 밝음(1).
//    · RGBA Uint8 DataTexture(1장 · LinearFilter · ClampToEdge): R = explored, G = 현재 시야(블러 후), B = 밝기(light), A = 255.
//      시야 경계는 (1) 원형 smoothstep 감쇠 + (2) 분리형 박스 블러(boxBlur2D · blurRadius 기본 2셀) + (3) 오버레이 셰이더의 5탭 십자 블러 + (4) LinearFilter 바이리니어로 이중으로 부드럽게 만든다.
//    · 오버레이: 바닥에 눕힌 PlaneGeometry(월드 크기) 1장 + ShaderMaterial 1개 = 1드로우콜.
//      alpha = (1 − light) × opacity, 색 = mix(미탐험 어둠색, 탐험 반음영색, explored) → 지면 위에 덮여 미탐험 구역을 가리고, 탐험 구역은 반투명 베일, 현재 시야는 완전 투명.
//      r147 tonemapping/encodings include · NormalBlending · depthWrite:false · polygonOffset.
//    · 미니맵 연동: getMinimapBitmap() → { width, height, data: Uint8ClampedArray RGBA(행 0 = 북), revision, visiblePixels, exploredPixels }
//      ctx.putImageData(new ImageData(bmp.data, bmp.width, bmp.height), 0, 0) 로 바로 그릴 수 있는 비트맵 +
//      minimapTexture(THREE.DataTexture · NearestFilter · 포그 오버레이와 같은 UV 규약: v=0 행 = 남쪽) 를 함께 갱신.
//    · 격자 규약: ix = 서→동(월드 +X), iz = 북→남(월드 +Z). 데이터 텍스처 행 = res−1−iz (평면을 rotateX(−π/2) 로 눕힌 UV 와 일치 · 북쪽이 위).
//    · 옵션(fail-closed): resolution · worldSize · center[x,z] · visionRadius · exploredShade · blurRadius · edgeSoftness · minimapSize · overlayY · opacity · fogColor · shadeColor · parent.
//    · 런타임: update(dt, x?, z?) · revealAt(x, z, radius) · reset() · setVisionRadius · setPlayer · getStateAt(x,z) · isExplored(x,z) ·
//              getExploredRatio · getMinimapBitmap · setOpacity · setVisible · getState · dispose(멱등).
//
//  ■ ② CombatGroundDecalsV49 — createCombatGroundDecals(THREE, opts) — 전투 지면 핏자국 · 화염 그을림 · 얼음 서리 지속 데칼 풀 (1드로우콜)
//    · 기존 1회성 발자국 풀(v4.8)과 별개 — 전투 중 적 타격(blood) · 화염 폭발(scorch) · 냉기 폭발(frost) 자리에 남는 3종 절차 텍스처 데칼.
//    · 3종 절차 RGBA DataTexture(기본 96² · 해시 값노이즈 + FBM 4옥타브 · DOM 없음): 응고된 혈흔 풀·림·비산 핏방울 / 숯 그을림·재 테두리·잔불 균열 / 6방향 서리 결정·결빙 막·서리 알갱이.
//      텍스처 색은 선형(linear)으로 저장하고 셰이더가 tonemapping/encodings include 로 최종 출력.
//    · InstancedMesh 1개(PlaneGeometry 1장 · ShaderMaterial 1개) = 1드로우콜 · 기본 128슬롯 링버퍼(capacity 16~256).
//      슬롯당 InstancedBufferAttribute: aState=(birth, hold, fade, typeId) · aParams=(opacity, seed, 0, 0) · 인스턴스 행렬=(위치 · yaw · 크기).
//      수명: hold(기본 15초) 동안 완전 불투명 유지 → fade(blood 3 · scorch 4 · frost 3초) 동안 smoothstep 으로 서서히 알파 0.
//      등장 직후 0.18초 동안 0.82→1.0 크기 팝 인. 만료 슬롯은 버텍스 셰이더에서 vInfo.y=0 → 프래그먼트 discard.
//    · 옵션(fail-closed): capacity · seed · textureSize · parent.  런타임 stamp(type, x, y, z, { size, opacity, yaw, hold, fade }) → 슬롯 인덱스(−1 거부).
//    · 런타임: stamp · stampBlood · stampScorch · stampFrost · update(dt)(dt ≤ 0.25 클램프) · seek(t)(결정론 시각) · clear · getSlotInfo(i) · stats · dispose.
//    · 순수 함수: generateDecalTextureData(kind, size, seed) · decalAlphaAt(age, hold, fade) · decalScaleAt(age, growTime).
//
//  ■ ③ CrowdRVO2DV49 — createCrowdRVO(opts) — 동료/몬스터 군집 회피 스티어링 (ORCA 속도 장애물 + 분리 반발 · Zero-alloc)
//    · 2D SoA TypedArray(px·pz·vx·vz·goal·radius·maxSpeed·prefSpeed·active) · THREE 비의존 순수 수학.
//    · 매 step: ① 목표 방향 선호 속도(도착 반경 감속) ② 최근접 이웃 최대 maxNeighbors(기본 8)를 거리순 삽입 정렬로 수집(neighborDist 이내)
//      ③ 이웃마다 ORCA 반평면 구성(충돌/컷오프 원/좌·우 다리 투영) → 2D 선형계획 linearProgram2(+실패 시 linearProgram3) 으로
//         |v − vPref|² 최소 속도 선택 ④ 적분 ⑤ 위치 분리 반발 패스(겹침의 절반씩 push + 닫힘 상대속도 제거) ⑥ 경계 클램프.
//    · step(dt) 안에서 객체·배열 할당 0 — 모든 스크래치(이웃 인덱스·ORCA 라인·투영 라인)는 생성 시 Float32Array/Int32Array 로 사전할당.
//    · O(N²) 이웃 스캔 · 50마리 기준 < 0.1ms 목표(실측은 계약 테스트·스모크에서 기록).
//    · 옵션(fail-closed): capacity · maxNeighbors · timeHorizon · neighborDist · separationStrength · overlapSlop · avoidance · arrivalRadius · bounds{minX,maxX,minZ,maxZ}.
//    · 런타임: addAgent(x,z,{radius,maxSpeed,prefSpeed,goalX,goalZ}) → index · removeAgent(i) · setPosition(i,x,z) · setGoal(i,x,z) · setGoalAll(x,z) ·
//              setRadius · setMaxSpeed · setPrefSpeed · setAvoidance(w) · clear · step(dt) → count · getAgent(i) · measure() · stats · dispose.
//
//  · 생성 옵션은 전부 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프(예외 없음).
//  · 검증: qa/test_darkchoco_v49_part4.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part4_preview.html + qa/smoke_darkchoco_v49_part4.py (Playwright WebGL2 1920×1080 실렌더 시트)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_fogofwar_decals_rvo_v49';
export const MODULE_VERSION = '49.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** a→b 구간 smoothstep(x). a > b 이면 감소(반대 방향) 구간. a === b 이면 계단. */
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

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 · 셰이더 호환 유틸
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, consts, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  for (const k of consts) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 상수가 필요합니다');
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
function readBool(v, name, label) {
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return hexToLinear(v);
}
function readVec2(v, name, label) {
  if (Array.isArray(v) && v.length === 2 && v.every(isFiniteNum)) return [v[0], v[1]];
  if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.z)) return [v.x, v.z];
  throw new TypeError(label + ': ' + name + ' 는 유한한 수 2개 배열([x,z]) 이어야 합니다');
}
function compatFragmentShader(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}
/** 결정론 해시 2D [0,1) — 시드 포함. 정수 격자 좌표. */
function hash2i(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 값 노이즈 2D [0,1] */
function valueNoise2D(x, y, s) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy, s);
  const b = hash2i(ix + 1, iy, s);
  const c = hash2i(ix, iy + 1, s);
  const d = hash2i(ix + 1, iy + 1, s);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
/** FBM [0,1] — 옥타브 기본 4 */
function fbm2D(x, y, s, octaves) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * valueNoise2D(x * freq, y * freq, s + i * 131);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① FogOfWarV49 — 던전 탐험 시야 · 포그-오브-워 DataTexture 마스크
   ════════════════════════════════════════════════════════════════════════ */
export const FOG_DEFAULTS = Object.freeze({
  resolution: 128, worldSize: 60, center: Object.freeze([0, 0]),
  visionRadius: 9, exploredShade: 0.5, blurRadius: 2, edgeSoftness: 0.35,
  minimapSize: 64, overlayY: 0.045, opacity: 0.96,
  fogColor: '#04060c', shadeColor: '#1b2436',
});
export const FOG_RANGES = Object.freeze({
  resolution: Object.freeze([32, 256]),
  worldSize: Object.freeze([8, 400]),
  visionRadius: Object.freeze([1, 60]),
  exploredShade: Object.freeze([0.1, 0.9]),
  blurRadius: Object.freeze([0, 4]),
  edgeSoftness: Object.freeze([0.05, 0.95]),
  minimapSize: Object.freeze([16, 256]),
  overlayY: Object.freeze([-1, 100]),
  opacity: Object.freeze([0, 1]),
});
/** 미니맵 비트맵 색(불투명 RGBA 0..255) — 미탐험 = 깊은 어둠 · 탐험 = 반음영 청회색 · 현재 시야 = 밝은 양피지 */
export const FOG_MINIMAP_COLORS = Object.freeze({
  unexplored: Object.freeze([4, 6, 12, 255]),
  explored: Object.freeze([70, 88, 118, 255]),
  visible: Object.freeze([238, 224, 178, 255]),
});

export const FOG_VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const FOG_FRAGMENT_SHADER = `
uniform sampler2D uMask;
uniform vec2 uTexel;
uniform float uOpacity;
uniform vec3 uFogColor;
uniform vec3 uShadeColor;
varying vec2 vUv;

// 5탭 십자 블러(중심 0.4 + 상하좌우 0.15) — DataTexture 의 R(탐험)·B(밝기)를 한 번 더 부드럽게
vec4 fogSampleMask(vec2 uv) {
  vec4 c = texture2D(uMask, uv);
  vec4 l = texture2D(uMask, uv + vec2(-uTexel.x, 0.0));
  vec4 r = texture2D(uMask, uv + vec2( uTexel.x, 0.0));
  vec4 d = texture2D(uMask, uv + vec2(0.0, -uTexel.y));
  vec4 u = texture2D(uMask, uv + vec2(0.0,  uTexel.y));
  return c * 0.4 + (l + r + d + u) * 0.15;
}

void main() {
  vec4 m = fogSampleMask(vUv);
  float explored = clamp(m.r, 0.0, 1.0);
  float light = clamp(m.b, 0.0, 1.0);
  float alpha = clamp((1.0 - light) * uOpacity, 0.0, 1.0);
  vec3 col = mix(uFogColor, uShadeColor, smoothstep(0.0, 0.6, explored));
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}
`;

export const FOG_SHADER_SOURCES = Object.freeze({ vertex: FOG_VERTEX_SHADER, fragment: FOG_FRAGMENT_SHADER });

/** 플레이어 거리 dist 에서의 원형 시야 감쇠 [0,1]. inner = radius×(1−softness) 안쪽은 1, radius 밖은 0, 사이는 smoothstep. 순수·결정론. */
export function fogVisionFalloff(dist, radius, softness) {
  if (!isFiniteNum(dist) || !isFiniteNum(radius) || !(radius > 0) || dist < 0) return 0;
  if (dist >= radius) return 0;
  const soft = clamp(isFiniteNum(softness) ? softness : 0.35, 0, 0.999);
  const inner = radius * (1 - soft);
  if (dist <= inner) return 1;
  const t = (radius - dist) / (radius - inner);
  return t * t * (3 - 2 * t);
}

/** 밝기 합성: light = max(현재 시야, 탐험 × shade) — 미탐험 0 · 탐험 완료 shade(0.5) · 현재 시야 1 */
export function composeFogLight(explored, visibility, shade) {
  const e = clamp(isFiniteNum(explored) ? explored : 0, 0, 1);
  const v = clamp(isFiniteNum(visibility) ? visibility : 0, 0, 1);
  const sh = clamp(isFiniteNum(shade) ? shade : 0.5, 0, 1);
  return Math.max(v, e * sh);
}

/**
 * 분리형 박스 블러(반경 radius 셀 · 경계는 clamp-to-edge) — 순수·Zero-alloc(out/tmp 재사용).
 * @param {Float32Array} src res²
 * @returns {Float32Array} out
 */
export function boxBlur2D(src, res, radius, tmp, out) {
  const n = res * res;
  const r = Math.max(0, Math.round(radius));
  if (r <= 0) { out.set(src); return out; }
  const inv = 1 / (2 * r + 1);
  const last = res - 1;
  // 가로
  for (let iz = 0; iz < res; iz += 1) {
    const row = iz * res;
    let sum = 0;
    for (let k = -r; k <= r; k += 1) sum += src[row + clamp(k, 0, last)];
    for (let ix = 0; ix < res; ix += 1) {
      tmp[row + ix] = sum * inv;
      const addIdx = ix + r + 1;
      const subIdx = ix - r;
      sum += src[row + (addIdx > last ? last : addIdx)] - src[row + (subIdx < 0 ? 0 : subIdx)];
    }
  }
  // 세로
  for (let ix = 0; ix < res; ix += 1) {
    let sum = 0;
    for (let k = -r; k <= r; k += 1) sum += tmp[clamp(k, 0, last) * res + ix];
    for (let iz = 0; iz < res; iz += 1) {
      out[iz * res + ix] = sum * inv;
      const addIdx = iz + r + 1;
      const subIdx = iz - r;
      sum += tmp[(addIdx > last ? last : addIdx) * res + ix] - tmp[(subIdx < 0 ? 0 : subIdx) * res + ix];
    }
  }
  if (n < 0) return out;
  return out;
}

const FOG_OPTION_KEYS = ['resolution', 'worldSize', 'center', 'visionRadius', 'exploredShade', 'blurRadius', 'edgeSoftness',
  'minimapSize', 'overlayY', 'opacity', 'fogColor', 'shadeColor', 'parent'];

export function normalizeFogOptions(opts) {
  const label = 'normalizeFogOptions';
  const o = assertOptionKeys(opts, FOG_OPTION_KEYS, label);
  const resolution = o.resolution === undefined ? FOG_DEFAULTS.resolution : readIntRange(o.resolution, FOG_RANGES.resolution, 'resolution', label);
  const worldSize = o.worldSize === undefined ? FOG_DEFAULTS.worldSize : readNumRange(o.worldSize, FOG_RANGES.worldSize, 'worldSize', label);
  const center = o.center === undefined ? FOG_DEFAULTS.center.slice() : readVec2(o.center, 'center', label);
  const visionRadius = o.visionRadius === undefined ? FOG_DEFAULTS.visionRadius : readNumRange(o.visionRadius, FOG_RANGES.visionRadius, 'visionRadius', label);
  if (visionRadius > worldSize) throw new RangeError(label + ': visionRadius 는 worldSize(' + worldSize + ') 이하여야 합니다');
  const exploredShade = o.exploredShade === undefined ? FOG_DEFAULTS.exploredShade : readNumRange(o.exploredShade, FOG_RANGES.exploredShade, 'exploredShade', label);
  const blurRadius = o.blurRadius === undefined ? FOG_DEFAULTS.blurRadius : readIntRange(o.blurRadius, FOG_RANGES.blurRadius, 'blurRadius', label);
  const edgeSoftness = o.edgeSoftness === undefined ? FOG_DEFAULTS.edgeSoftness : readNumRange(o.edgeSoftness, FOG_RANGES.edgeSoftness, 'edgeSoftness', label);
  const minimapSize = o.minimapSize === undefined ? FOG_DEFAULTS.minimapSize : readIntRange(o.minimapSize, FOG_RANGES.minimapSize, 'minimapSize', label);
  const overlayY = o.overlayY === undefined ? FOG_DEFAULTS.overlayY : readNumRange(o.overlayY, FOG_RANGES.overlayY, 'overlayY', label);
  const opacity = o.opacity === undefined ? FOG_DEFAULTS.opacity : readNumRange(o.opacity, FOG_RANGES.opacity, 'opacity', label);
  const fogColor = o.fogColor === undefined ? FOG_DEFAULTS.fogColor : (() => { readHexColor(o.fogColor, 'fogColor', label); return o.fogColor; })();
  const shadeColor = o.shadeColor === undefined ? FOG_DEFAULTS.shadeColor : (() => { readHexColor(o.shadeColor, 'shadeColor', label); return o.shadeColor; })();
  let parent = null;
  if (o.parent !== undefined && o.parent !== null) {
    if (typeof o.parent !== 'object' || typeof o.parent.add !== 'function') throw new TypeError(label + ': parent 는 THREE.Object3D 여야 합니다');
    parent = o.parent;
  }
  return Object.freeze({
    resolution, worldSize, center: Object.freeze(center), visionRadius, exploredShade, blurRadius, edgeSoftness,
    minimapSize, overlayY, opacity, fogColor, shadeColor, parent,
  });
}

export function createFogOfWar(THREE, opts) {
  const label = 'darkchoco_fogofwar_decals_rvo_v49.createFogOfWar';
  assertThree(THREE, ['DataTexture', 'ShaderMaterial', 'PlaneGeometry', 'Mesh', 'Vector2', 'Color'],
    ['RGBAFormat', 'LinearFilter', 'NearestFilter', 'ClampToEdgeWrapping', 'DoubleSide', 'NormalBlending'], label);
  const o = normalizeFogOptions(opts);

  const res = o.resolution;
  const n = res * res;
  const cell = o.worldSize / res;
  const minX = o.center[0] - o.worldSize / 2;
  const minZ = o.center[1] - o.worldSize / 2;

  const explored = new Float32Array(n);
  const visRaw = new Float32Array(n);
  const visTmp = new Float32Array(n);
  const visBlur = new Float32Array(n);

  // ── DataTexture (R=탐험, G=현재 시야, B=밝기, A=255) — 행 = res−1−iz ──
  const fogData = new Uint8Array(n * 4);
  for (let i = 0; i < n; i += 1) fogData[i * 4 + 3] = 255;
  const fogTexture = new THREE.DataTexture(fogData, res, res, THREE.RGBAFormat);
  fogTexture.name = 'v49_fog_mask';
  fogTexture.magFilter = THREE.LinearFilter;
  fogTexture.minFilter = THREE.LinearFilter;
  fogTexture.wrapS = THREE.ClampToEdgeWrapping;
  fogTexture.wrapT = THREE.ClampToEdgeWrapping;
  fogTexture.generateMipmaps = false;
  fogTexture.needsUpdate = true;

  // ── 미니맵 비트맵(행 0 = 북) + 미니맵 DataTexture(v=0 = 남) ──
  const mSize = o.minimapSize;
  const minimapImage = new Uint8ClampedArray(mSize * mSize * 4);
  const minimapTexData = new Uint8Array(mSize * mSize * 4);
  const minimapTexture = new THREE.DataTexture(minimapTexData, mSize, mSize, THREE.RGBAFormat);
  minimapTexture.name = 'v49_fog_minimap';
  minimapTexture.magFilter = THREE.NearestFilter;
  minimapTexture.minFilter = THREE.NearestFilter;
  minimapTexture.wrapS = THREE.ClampToEdgeWrapping;
  minimapTexture.wrapT = THREE.ClampToEdgeWrapping;
  minimapTexture.generateMipmaps = false;
  minimapTexture.needsUpdate = true;

  // ── 오버레이 평면(1드로우콜) ──
  const geometry = new THREE.PlaneGeometry(o.worldSize, o.worldSize);
  if (typeof geometry.rotateX === 'function') geometry.rotateX(-Math.PI / 2);
  const fCol = hexToLinear(o.fogColor);
  const sCol = hexToLinear(o.shadeColor);
  const uniforms = {
    uMask: { value: fogTexture },
    uTexel: { value: new THREE.Vector2(1 / res, 1 / res) },
    uOpacity: { value: o.opacity },
    uFogColor: { value: new THREE.Color().fromArray(fCol) },
    uShadeColor: { value: new THREE.Color().fromArray(sCol) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FOG_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, FOG_FRAGMENT_SHADER),
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.name = 'v49_fog_overlay_material';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'v49_fog_overlay';
  mesh.position.set(o.center[0], o.overlayY, o.center[1]);
  mesh.renderOrder = 950;
  mesh.frustumCulled = false;
  if (typeof mesh.updateMatrix === 'function') mesh.updateMatrix();
  if (o.parent) o.parent.add(mesh);

  // ── 상태 ──
  const state = {
    time: 0,
    exploredShade: o.exploredShade,
    blurRadius: o.blurRadius,
    edgeSoftness: o.edgeSoftness,
    visionRadius: o.visionRadius,
    opacity: o.opacity,
    visible: true,
  };
  let playerX = o.center[0];
  let playerZ = o.center[1];
  let builtForX = NaN;
  let builtForZ = NaN;
  let builtRadius = NaN;
  let dirty = true;
  let revision = 0;
  let minimapRevision = 0;
  let exploredRatio = 0;
  let visibleCells = 0;
  let minimapVisiblePx = 0;
  let minimapExploredPx = 0;
  let disposed = false;
  let report = null;

  function insideWorld(x, z) {
    return x >= minX && x <= minX + o.worldSize && z >= minZ && z <= minZ + o.worldSize;
  }
  function sampleGrid(arr, x, z) {
    const fx = clamp((x - minX) / cell - 0.5, 0, res - 1);
    const fz = clamp((z - minZ) / cell - 0.5, 0, res - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = x0 + 1 > res - 1 ? res - 1 : x0 + 1;
    const z1 = z0 + 1 > res - 1 ? res - 1 : z0 + 1;
    const tx = fx - x0;
    const tz = fz - z0;
    const a = arr[z0 * res + x0];
    const b = arr[z0 * res + x1];
    const c = arr[z1 * res + x0];
    const d = arr[z1 * res + x1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }

  function rebuildMinimap() {
    const U = FOG_MINIMAP_COLORS.unexplored;
    const E = FOG_MINIMAP_COLORS.explored;
    const V = FOG_MINIMAP_COLORS.visible;
    let visPx = 0;
    let expPx = 0;
    for (let my = 0; my < mSize; my += 1) {
      const wz = minZ + ((my + 0.5) / mSize) * o.worldSize;
      for (let mx = 0; mx < mSize; mx += 1) {
        const wx = minX + ((mx + 0.5) / mSize) * o.worldSize;
        const e = sampleGrid(explored, wx, wz);
        const v = sampleGrid(visBlur, wx, wz);
        const expW = sstep(0.05, 0.35, e);
        const visW = sstep(0.25, 0.85, v);
        let r = lerp(U[0], E[0], expW);
        let g = lerp(U[1], E[1], expW);
        let b = lerp(U[2], E[2], expW);
        r = lerp(r, V[0], visW);
        g = lerp(g, V[1], visW);
        b = lerp(b, V[2], visW);
        const ri = (r + 0.5) | 0;
        const gi = (g + 0.5) | 0;
        const bi = (b + 0.5) | 0;
        const imgOff = (my * mSize + mx) * 4;
        minimapImage[imgOff] = ri;
        minimapImage[imgOff + 1] = gi;
        minimapImage[imgOff + 2] = bi;
        minimapImage[imgOff + 3] = 255;
        const texOff = ((mSize - 1 - my) * mSize + mx) * 4;
        minimapTexData[texOff] = ri;
        minimapTexData[texOff + 1] = gi;
        minimapTexData[texOff + 2] = bi;
        minimapTexData[texOff + 3] = 255;
        if (v > 0.35) visPx += 1;
        else if (e > 0.15) expPx += 1;
      }
    }
    minimapVisiblePx = visPx;
    minimapExploredPx = expPx;
    minimapRevision += 1;
    minimapTexture.needsUpdate = true;
  }

  function composite() {
    const shade = state.exploredShade;
    let expCells = 0;
    let visCount = 0;
    for (let iz = 0; iz < res; iz += 1) {
      const rowOff = (res - 1 - iz) * res * 4;
      const row = iz * res;
      for (let ix = 0; ix < res; ix += 1) {
        const idx = row + ix;
        const v = visBlur[idx];
        let e = explored[idx];
        if (v > e) { e = v; explored[idx] = v; }
        const light = v > e * shade ? v : e * shade;
        const d = rowOff + ix * 4;
        fogData[d] = (e * 255 + 0.5) | 0;
        fogData[d + 1] = (v * 255 + 0.5) | 0;
        fogData[d + 2] = (light * 255 + 0.5) | 0;
        if (e > 0.25) expCells += 1;
        if (v > 0.25) visCount += 1;
      }
    }
    exploredRatio = expCells / n;
    visibleCells = visCount;
    fogTexture.needsUpdate = true;
    rebuildMinimap();
    revision += 1;
  }

  function buildVisibility() {
    visRaw.fill(0);
    const R = state.visionRadius;
    const soft = state.edgeSoftness;
    const fx = (playerX - minX) / cell - 0.5;
    const fz = (playerZ - minZ) / cell - 0.5;
    const rc = R / cell;
    const ix0 = Math.max(0, Math.floor(fx - rc - 1));
    const ix1 = Math.min(res - 1, Math.ceil(fx + rc + 1));
    const iz0 = Math.max(0, Math.floor(fz - rc - 1));
    const iz1 = Math.min(res - 1, Math.ceil(fz + rc + 1));
    for (let iz = iz0; iz <= iz1; iz += 1) {
      const dz = minZ + (iz + 0.5) * cell - playerZ;
      const row = iz * res;
      for (let ix = ix0; ix <= ix1; ix += 1) {
        const dx = minX + (ix + 0.5) * cell - playerX;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < R) visRaw[row + ix] = fogVisionFalloff(d, R, soft);
      }
    }
    boxBlur2D(visRaw, res, state.blurRadius, visTmp, visBlur);
    builtForX = playerX;
    builtForZ = playerZ;
    builtRadius = R;
    dirty = false;
    composite();
  }

  function ensureBuilt() {
    if (dirty || playerX !== builtForX || playerZ !== builtForZ || state.visionRadius !== builtRadius) buildVisibility();
  }

  function getState() {
    return Object.freeze({
      time: state.time, player: Object.freeze([playerX, playerZ]), visionRadius: state.visionRadius,
      exploredRatio, visibleCells, revision, minimapRevision, disposed,
    });
  }

  function update(dt, x, z) {
    if (disposed) return getState();
    if (isFiniteNum(dt) && dt > 0) state.time += clamp(dt, 0, 0.25);
    if (isFiniteNum(x) && isFiniteNum(z)) {
      playerX = clamp(x, minX, minX + o.worldSize);
      playerZ = clamp(z, minZ, minZ + o.worldSize);
    }
    ensureBuilt();
    return getState();
  }

  function setPlayer(x, z) {
    if (disposed || !isFiniteNum(x) || !isFiniteNum(z)) return false;
    playerX = clamp(x, minX, minX + o.worldSize);
    playerZ = clamp(z, minZ, minZ + o.worldSize);
    ensureBuilt();
    return true;
  }

  function setVisionRadius(r) {
    if (disposed || !isFiniteNum(r)) return state.visionRadius;
    state.visionRadius = clamp(r, FOG_RANGES.visionRadius[0], Math.min(FOG_RANGES.visionRadius[1], o.worldSize));
    dirty = true;
    ensureBuilt();
    return state.visionRadius;
  }

  function revealAt(x, z, radius) {
    if (disposed || !isFiniteNum(x) || !isFiniteNum(z) || !isFiniteNum(radius) || radius <= 0) return false;
    const fx = (x - minX) / cell - 0.5;
    const fz = (z - minZ) / cell - 0.5;
    const rc = Math.min(radius, o.worldSize) / cell + 1;
    const ix0 = Math.max(0, Math.floor(fx - rc));
    const ix1 = Math.min(res - 1, Math.ceil(fx + rc));
    const iz0 = Math.max(0, Math.floor(fz - rc));
    const iz1 = Math.min(res - 1, Math.ceil(fz + rc));
    const soft = Math.min(0.5, state.edgeSoftness);
    for (let iz = iz0; iz <= iz1; iz += 1) {
      const dz = minZ + (iz + 0.5) * cell - z;
      const row = iz * res;
      for (let ix = ix0; ix <= ix1; ix += 1) {
        const dx = minX + (ix + 0.5) * cell - x;
        const d = Math.sqrt(dx * dx + dz * dz);
        const val = fogVisionFalloff(d, radius, soft);
        if (val > explored[row + ix]) explored[row + ix] = val;
      }
    }
    composite();
    return true;
  }

  function reset() {
    if (disposed) return false;
    explored.fill(0);
    visRaw.fill(0);
    visTmp.fill(0);
    visBlur.fill(0);
    for (let i = 0; i < n; i += 1) { fogData[i * 4] = 0; fogData[i * 4 + 1] = 0; fogData[i * 4 + 2] = 0; }
    builtForX = NaN;
    builtForZ = NaN;
    dirty = true;
    ensureBuilt();
    return true;
  }

  function getStateAt(x, z) {
    if (!isFiniteNum(x) || !isFiniteNum(z)) return null;
    if (!insideWorld(x, z)) {
      return Object.freeze({ inside: false, explored: 0, visibility: 0, light: 0, exploredPct: 0, visiblePct: 0 });
    }
    const e = sampleGrid(explored, x, z);
    const v = sampleGrid(visBlur, x, z);
    const light = Math.max(v, e * state.exploredShade);
    return Object.freeze({
      inside: true, explored: e, visibility: v, light,
      exploredPct: Math.round(e * 1000) / 10, visiblePct: Math.round(v * 1000) / 10,
    });
  }
  function isExplored(x, z, threshold) {
    if (!isFiniteNum(x) || !isFiniteNum(z) || !insideWorld(x, z)) return false;
    const th = isFiniteNum(threshold) ? threshold : 0.5;
    return sampleGrid(explored, x, z) >= th;
  }
  function getExploredRatio() { return exploredRatio; }
  function getExploredData() { return explored; }
  function getVisibilityData() { return visBlur; }
  function getTextureData() { return fogData; }
  function getMinimapBitmap() {
    return {
      width: mSize, height: mSize, data: minimapImage, texture: minimapTexture,
      revision: minimapRevision, visiblePixels: minimapVisiblePx, exploredPixels: minimapExploredPx,
      totalPixels: mSize * mSize, colors: FOG_MINIMAP_COLORS,
    };
  }
  function setOpacity(v) {
    if (disposed || !isFiniteNum(v)) return state.opacity;
    state.opacity = clamp(v, 0, 1);
    uniforms.uOpacity.value = state.opacity;
    return state.opacity;
  }
  function setVisible(v) {
    state.visible = !!v;
    mesh.visible = state.visible;
    return state.visible;
  }
  function setExploredShade(v) {
    if (disposed || !isFiniteNum(v)) return state.exploredShade;
    state.exploredShade = clamp(v, FOG_RANGES.exploredShade[0], FOG_RANGES.exploredShade[1]);
    if (!dirty) composite();
    return state.exploredShade;
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    let errors = 0;
    try { geometry.dispose(); } catch (e) { errors += 1; }
    try { material.dispose(); } catch (e) { errors += 1; }
    try { fogTexture.dispose(); } catch (e) { errors += 1; }
    try { minimapTexture.dispose(); } catch (e) { errors += 1; }
    let removed = 0;
    try {
      if (mesh.parent && typeof mesh.parent.remove === 'function') { mesh.parent.remove(mesh); removed = 1; }
    } catch (e) { errors += 1; }
    report = Object.freeze({
      module: MODULE_ID, kind: 'fog_of_war', disposed: true,
      geometries: 1, materials: 1, textures: 2, removedFromParent: removed, errors,
    });
    return report;
  }

  const stats = Object.freeze({
    geometries: 1, materials: 1, meshes: 1, drawCalls: 1, textures: 2,
    resolution: res, minimapSize: mSize,
    vertices: geometry.attributes && geometry.attributes.position ? geometry.attributes.position.count : 0,
    triangles: geometry.index ? geometry.index.count / 3 : 2,
  });

  // 초기 상태 만들기(플레이어 위치 시야 1회 계산)
  buildVisibility();

  return {
    kind: 'fog_of_war', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    overlay: mesh, mesh, geometry, material, uniforms,
    texture: fogTexture, minimapTexture,
    resolution: res, cellSize: cell, minimapSize: mSize,
    bounds: Object.freeze({ minX, maxX: minX + o.worldSize, minZ, maxZ: minZ + o.worldSize }),
    stats,
    config: Object.freeze(Object.assign({}, o, { center: o.center.slice(), parent: undefined })),
    update, revealAt, reset, setPlayer, setVisionRadius, getStateAt, isExplored,
    getExploredRatio, getExploredData, getVisibilityData, getTextureData, getMinimapBitmap,
    setOpacity, setVisible, setExploredShade, getState,
    getPlayer() { return Object.freeze([playerX, playerZ]); },
    getVisionRadius() { return state.visionRadius; },
    getMinimapRevision() { return minimapRevision; },
    isDisposed() { return report !== null; },
    dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② CombatGroundDecalsV49 — 전투 지면 데칼 풀 (혈흔 · 화염 그을림 · 서리)
   ════════════════════════════════════════════════════════════════════════ */
export const DECAL_TYPES = Object.freeze(['blood', 'scorch', 'frost']);
export const DECAL_TYPE_IDS = Object.freeze({ blood: 0, scorch: 1, frost: 2 });
export const DECAL_CAP = 128;
export const DECAL_LIFT = 0.016;
export const DECAL_DEFAULTS = Object.freeze({
  blood: Object.freeze({ size: 1.8, hold: 15, fade: 3.0, opacity: 0.94 }),
  scorch: Object.freeze({ size: 2.7, hold: 15, fade: 4.0, opacity: 0.92 }),
  frost: Object.freeze({ size: 2.3, hold: 15, fade: 3.0, opacity: 0.9 }),
});
export const DECAL_RANGES = Object.freeze({
  capacity: Object.freeze([16, 256]),
  textureSize: Object.freeze([32, 128]),
  seed: Object.freeze([0, 4294967295]),
  size: Object.freeze([0.2, 8]),
  opacity: Object.freeze([0.05, 1]),
  hold: Object.freeze([1, 60]),
  fade: Object.freeze([0.25, 15]),
  growTime: Object.freeze([0.02, 2]),
});
export const DECAL_GROW_TIME = 0.18;

export const DECAL_VERTEX_SHADER = `
uniform float uTime;
uniform float uGrowTime;
attribute vec4 aState;   // birth, hold, fade, typeId
attribute vec4 aParams;  // opacity, seed, 0, 0
varying vec2 vUv;
varying vec3 vInfo;      // typeId, effectiveAlpha, seed

void main() {
  vUv = uv;
  float age = uTime - aState.x;
  float life = aState.y + aState.z;
  float fade = 0.0;
  float grow = 1.0;
  if (aState.x > -1.0e8 && age >= 0.0 && age < life) {
    float t = clamp((age - aState.y) / max(aState.z, 0.0001), 0.0, 1.0);
    fade = 1.0 - t * t * (3.0 - 2.0 * t);
    float g = clamp(age / max(uGrowTime, 0.0001), 0.0, 1.0);
    grow = 0.82 + 0.18 * g * g * (3.0 - 2.0 * g);
  }
  vInfo = vec3(aState.w, fade * aParams.x, aParams.y);
  vec4 p = vec4(position.x * grow, position.y * grow, position.z * grow, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

export const DECAL_FRAGMENT_SHADER = `
uniform sampler2D uTexBlood;
uniform sampler2D uTexScorch;
uniform sampler2D uTexFrost;
varying vec2 vUv;
varying vec3 vInfo;      // typeId, effectiveAlpha, seed

void main() {
  float typeId = vInfo.x;
  float alpha = vInfo.y;
  float seed = vInfo.z;
  float flip = step(0.5, fract(seed * 7.31 + 0.17));
  vec2 uv = vec2(mix(vUv.x, 1.0 - vUv.x, flip), vUv.y);
  vec4 tBlood = texture2D(uTexBlood, uv);
  vec4 tScorch = texture2D(uTexScorch, uv);
  vec4 tFrost = texture2D(uTexFrost, uv);
  vec4 c = mix(tBlood, tScorch, step(0.5, typeId));
  c = mix(c, tFrost, step(1.5, typeId));
  float a = c.a * alpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c.rgb, a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}
`;

export const DECAL_SHADER_SOURCES = Object.freeze({ vertex: DECAL_VERTEX_SHADER, fragment: DECAL_FRAGMENT_SHADER });

/** 데칼 알파 커브 — age ≤ hold 면 1, 이후 fade 구간에서 smoothstep 으로 1→0. 순수·결정론. */
export function decalAlphaAt(age, hold, fade) {
  if (!isFiniteNum(age) || age < 0) return 0;
  if (!isFiniteNum(hold) || hold < 0) return 0;
  if (age <= hold) return 1;
  if (!isFiniteNum(fade) || fade <= 0) return 0;
  const t = clamp((age - hold) / fade, 0, 1);
  return 1 - t * t * (3 - 2 * t);
}
/** 등장 팝 인 크기 배율 — 0.18초 동안 0.82 → 1.0 */
export function decalScaleAt(age, growTime) {
  const g = clamp((isFiniteNum(age) ? age : 0) / (isFiniteNum(growTime) && growTime > 0 ? growTime : DECAL_GROW_TIME), 0, 1);
  return 0.82 + 0.18 * g * g * (3 - 2 * g);
}

/**
 * 절차 데칼 텍스처 데이터(RGBA · size² · 색은 선형(linear) · 알파 = 마스크).
 * kind: 'blood' | 'scorch' | 'frost'. 결정론(해시 시드) · 외부 에셋 0 · DOM 0.
 * @returns {{ kind: string, size: number, seed: number, data: Uint8Array }}
 */
export function generateDecalTextureData(kind, size, seed) {
  const label = 'generateDecalTextureData';
  if (DECAL_TYPES.indexOf(kind) < 0) throw new RangeError(label + ': 알 수 없는 데칼 종류 ' + kind);
  const S = size === undefined ? 96 : readIntRange(size, DECAL_RANGES.textureSize, 'size', label);
  const sd = seed === undefined ? 4904 : readIntRange(seed, DECAL_RANGES.seed, 'seed', label);
  const data = new Uint8Array(S * S * 4);
  for (let py = 0; py < S; py += 1) {
    const v = ((py + 0.5) / S) * 2 - 1;
    for (let px = 0; px < S; px += 1) {
      const u = ((px + 0.5) / S) * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      const th = Math.atan2(v, u);
      const ct = Math.cos(th);
      const st = Math.sin(th);
      let cr = 0;
      let cg = 0;
      let cb = 0;
      let alpha = 0;

      if (kind === 'blood') {
        // 응고된 핏물 풀(불규칙 경계) + 가장자리 비산 핏줄기 + 바깥 핏방울 + 약한 젖은 광택
        const angN = fbm2D(ct * 1.6 + 7.3, st * 1.6 + 2.1, sd, 4);
        const edge = 0.5 + 0.3 * (angN - 0.5) * 2;
        const detail = fbm2D(u * 6 + 3.1, v * 6 + 9.7, sd + 17, 3);
        const pool = sstep(edge, edge - 0.10, r);
        const inner = sstep(edge - 0.18, edge - 0.34, r);
        const rimBand = clamp(pool - inner, 0, 1);
        const clot = sstep(edge * 0.52, 0.0, r);
        const streakN = fbm2D(ct * 7.0 + 11.0, st * 7.0 + 5.0, sd + 23, 3);
        const streak = sstep(0.56, 0.76, streakN) * sstep(edge + 0.32, edge + 0.05, r) * sstep(edge - 0.02, edge + 0.05, r);
        const dropN = fbm2D(u * 9 + 1.3, v * 9 + 4.4, sd + 31, 3);
        const drops = sstep(0.66, 0.80, dropN) * sstep(0.93, 0.70, r) * sstep(edge + 0.02, edge + 0.12, r);
        const spec = sstep(0.70, 0.86, detail) * pool * 0.22;
        cr = 0.46 + 0.10 * (detail - 0.5);
        cg = 0.035 + 0.02 * detail;
        cb = 0.035 + 0.015 * detail;
        const dark = (1 - 0.45 * rimBand) * (1 - 0.22 * clot * (0.4 + 0.6 * detail));
        cr *= dark; cg *= dark; cb *= dark;
        const sW = clamp(streak + drops, 0, 1);
        cr = lerp(cr, 0.56, sW * 0.6);
        cg = lerp(cg, 0.07, sW * 0.6);
        cb = lerp(cb, 0.055, sW * 0.6);
        cr += 0.22 * spec; cg += 0.18 * spec; cb += 0.18 * spec;
        alpha = clamp(pool * (0.86 + 0.14 * detail) + streak * 0.85 + drops * 0.82, 0, 1);
        alpha *= sstep(1.0, 0.86, r);
      } else if (kind === 'scorch') {
        // 숯 그을림(검은 중심 + 갈색 숯 알갱이) + 잿빛 테두리 + 안쪽 잔불 균열
        const angN = fbm2D(ct * 2.0 + 3.7, st * 2.0 + 8.9, sd, 4);
        const edge = 0.5 + 0.3 * (angN - 0.5) * 2;
        const grain = fbm2D(u * 14 + 0.7, v * 14 + 2.3, sd + 13, 3);
        const charMask = sstep(edge, edge - 0.22, r);
        const halo = sstep(edge + 0.26, edge - 0.02, r) * (0.42 + 0.58 * fbm2D(u * 9 + 2.1, v * 9 + 7.3, sd + 5, 3));
        const ridgeRaw = fbm2D(u * 4.2 + 1.7, v * 4.2 + 3.3, sd + 11, 3);
        const ridge = 1 - Math.abs(ridgeRaw * 2 - 1);
        const crack = Math.pow(clamp(ridge, 0, 1), 3.6) * sstep(edge * 0.86, edge * 0.12, r) * sstep(0.22, 0.5, grain);
        cr = 0.085 + 0.055 * grain;
        cg = 0.073 + 0.044 * grain;
        cb = 0.064 + 0.036 * grain;
        const ashW = clamp(halo * (1 - charMask), 0, 1);
        cr = lerp(cr, 0.30 + 0.10 * grain, ashW);
        cg = lerp(cg, 0.27 + 0.09 * grain, ashW);
        cb = lerp(cb, 0.24 + 0.08 * grain, ashW);
        const ember = clamp(crack * 1.05, 0, 1);
        cr = lerp(cr, 1.0, ember);
        cg = lerp(cg, 0.40, ember);
        cb = lerp(cb, 0.09, ember);
        alpha = clamp(charMask * (0.80 + 0.16 * grain) + halo * 0.34 + ember * 0.42, 0, 1);
        alpha *= sstep(1.0, 0.84, r);
      } else {
        // 얼음 서리 — 결빙 막 + 6방향 서리 결정 가지 + 잔가지 + 서리 알갱이
        const angN = fbm2D(ct * 1.8 + 5.5, st * 1.8 + 1.2, sd, 3);
        const edge = 0.58 + 0.22 * (angN - 0.5) * 2;
        const filmN = fbm2D(u * 7 + 3.2, v * 7 + 8.1, sd + 9, 3);
        const patch = sstep(edge, edge - 0.30, r);
        const film = patch * (0.55 + 0.45 * filmN);
        const warp = (fbm2D(u * 2.5 + 1.1, v * 2.5 + 6.2, sd + 4, 2) - 0.5) * 2;
        const th2 = th + warp * 0.35;
        const arm = Math.pow(Math.abs(Math.cos(3 * th2)), 9);
        const armLen = 0.86 + 0.08 * Math.sin(th2 * 3 + 1.0);
        const crystalN = fbm2D(u * 16 + 4.1, v * 16 + 2.7, sd + 21, 2);
        const crystal = arm * sstep(armLen, 0.12, r) * (0.55 + 0.45 * crystalN);
        const branch = Math.pow(Math.abs(Math.cos(3 * th2 + 1.5708)), 14) * sstep(0.58, 0.14, r) * 0.5;
        const sparkN = fbm2D(u * 24 + 2.3, v * 24 + 9.1, sd + 33, 2);
        const spark = sstep(0.72, 0.86, sparkN) * sstep(0.96, 0.80, r);
        const iceW = clamp(crystal + branch, 0, 1);
        const coreW = sstep(0.34, 0.05, r) * iceW;
        cr = lerp(0.40, 0.76, iceW);
        cg = lerp(0.60, 0.90, iceW);
        cb = lerp(0.92, 1.0, iceW);
        cr = lerp(cr, 0.86, coreW);
        cg = lerp(cg, 0.96, coreW);
        cb = lerp(cb, 1.0, coreW);
        cr = lerp(cr, 0.95, spark);
        cg = lerp(cg, 0.98, spark);
        cb = lerp(cb, 1.0, spark);
        alpha = clamp(film * 0.46 + crystal * 0.85 + branch * 0.6 + spark * 0.7, 0, 1);
        alpha *= sstep(1.0, 0.82, r);
      }

      if (r >= 1) alpha = 0;
      const i = (py * S + px) * 4;
      data[i] = (srgbToLinear(clamp(cr, 0, 1)) * 255 + 0.5) | 0;
      data[i + 1] = (srgbToLinear(clamp(cg, 0, 1)) * 255 + 0.5) | 0;
      data[i + 2] = (srgbToLinear(clamp(cb, 0, 1)) * 255 + 0.5) | 0;
      data[i + 3] = (clamp(alpha, 0, 1) * 255 + 0.5) | 0;
    }
  }
  return { kind, size: S, seed: sd, data };
}

const DECAL_OPTION_KEYS = ['capacity', 'seed', 'textureSize', 'parent'];
export function normalizeDecalOptions(opts) {
  const label = 'normalizeDecalOptions';
  const o = assertOptionKeys(opts, DECAL_OPTION_KEYS, label);
  const capacity = o.capacity === undefined ? DECAL_CAP : readIntRange(o.capacity, DECAL_RANGES.capacity, 'capacity', label);
  const seed = o.seed === undefined ? 4904 : readIntRange(o.seed, DECAL_RANGES.seed, 'seed', label);
  const textureSize = o.textureSize === undefined ? 96 : readIntRange(o.textureSize, DECAL_RANGES.textureSize, 'textureSize', label);
  let parent = null;
  if (o.parent !== undefined && o.parent !== null) {
    if (typeof o.parent !== 'object' || typeof o.parent.add !== 'function') throw new TypeError(label + ': parent 는 THREE.Object3D 여야 합니다');
    parent = o.parent;
  }
  return Object.freeze({ capacity, seed, textureSize, parent });
}

export function createCombatGroundDecals(THREE, opts) {
  const label = 'darkchoco_fogofwar_decals_rvo_v49.createCombatGroundDecals';
  assertThree(THREE, ['InstancedMesh', 'PlaneGeometry', 'ShaderMaterial', 'InstancedBufferAttribute', 'DataTexture', 'Matrix4', 'Vector3'],
    ['RGBAFormat', 'LinearFilter', 'ClampToEdgeWrapping', 'NormalBlending', 'DoubleSide'], label);
  const o = normalizeDecalOptions(opts);
  const capacity = o.capacity;

  const geometry = new THREE.PlaneGeometry(1, 1);
  if (typeof geometry.rotateX === 'function') geometry.rotateX(-Math.PI / 2);

  const aState = new Float32Array(capacity * 4);   // birth, hold, fade, typeId
  const aParams = new Float32Array(capacity * 4);  // opacity, seed, 0, 0
  for (let i = 0; i < capacity; i += 1) { aState[i * 4] = -1e9; aState[i * 4 + 3] = 0; }
  const stateAttr = new THREE.InstancedBufferAttribute(aState, 4);
  const paramsAttr = new THREE.InstancedBufferAttribute(aParams, 4);
  geometry.setAttribute('aState', stateAttr);
  geometry.setAttribute('aParams', paramsAttr);

  // 3종 절차 DataTexture(선형 색 · RGBA)
  const textures = {};
  for (const kind of DECAL_TYPES) {
    const gen = generateDecalTextureData(kind, o.textureSize, (o.seed + DECAL_TYPE_IDS[kind] * 1013) >>> 0);
    const tex = new THREE.DataTexture(gen.data, gen.size, gen.size, THREE.RGBAFormat);
    tex.name = 'v49_decal_tex_' + kind;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    textures[kind] = tex;
  }

  const uniforms = {
    uTime: { value: 0 },
    uGrowTime: { value: DECAL_GROW_TIME },
    uTexBlood: { value: textures.blood },
    uTexScorch: { value: textures.scorch },
    uTexFrost: { value: textures.frost },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DECAL_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, DECAL_FRAGMENT_SHADER),
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  material.name = 'v49_combat_decal_material';

  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'v49_combat_decals';
  mesh.count = capacity;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 985;
  mesh.matrixAutoUpdate = false;
  if (mesh.instanceMatrix && mesh.instanceMatrix.setUsage && THREE.DynamicDrawUsage !== undefined) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < capacity; i += 1) mesh.setMatrixAt(i, zeroMat);
  mesh.instanceMatrix.needsUpdate = true;
  if (o.parent) o.parent.add(mesh);

  const scratchMat = new THREE.Matrix4();
  const scratchScale = new THREE.Vector3(1, 1, 1);
  const slotBirth = new Float32Array(capacity);
  const slotHold = new Float32Array(capacity);
  const slotFade = new Float32Array(capacity);
  const slotLife = new Float32Array(capacity);
  const slotOpacity = new Float32Array(capacity);
  const slotSeed = new Float32Array(capacity);
  const slotType = new Uint8Array(capacity);

  let time = 0;
  let head = 0;
  let aliveCount = 0;
  let disposed = false;
  let report = null;
  let rngState = (o.seed >>> 0) || 0x9e3779b9;
  const statsObj = { stamps: 0, overwrites: 0, rejected: 0, cleared: 0, byType: new Uint32Array(DECAL_TYPES.length) };

  function rand() {
    let x = rngState >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    rngState = x;
    return x / 4294967296;
  }
  function resolveType(type) {
    if (typeof type === 'string' && hasOwn(DECAL_TYPE_IDS, type)) return DECAL_TYPE_IDS[type];
    return -1;
  }
  function recomputeAlive() {
    let alive = 0;
    for (let i = 0; i < capacity; i += 1) {
      const l = slotLife[i];
      if (l > 0.0001 && time >= slotBirth[i] && time < slotBirth[i] + l) alive += 1;
    }
    aliveCount = alive;
    return alive;
  }

  /** stamp(type, x, y, z, { size?, opacity?, yaw?, hold?, fade? }) → 슬롯 인덱스 또는 -1(거부) */
  function stamp(type, x, y, z, stampOpts) {
    if (disposed) return -1;
    const tid = resolveType(type);
    if (tid < 0 || !isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) { statsObj.rejected += 1; return -1; }
    const kind = DECAL_TYPES[tid];
    const def = DECAL_DEFAULTS[kind];
    let size = def.size;
    let opacity = def.opacity;
    let hold = def.hold;
    let fade = def.fade;
    let yaw = rand() * TAU;
    if (stampOpts !== undefined && stampOpts !== null && typeof stampOpts === 'object') {
      if (isFiniteNum(stampOpts.size)) size = clamp(stampOpts.size, DECAL_RANGES.size[0], DECAL_RANGES.size[1]);
      if (isFiniteNum(stampOpts.opacity)) opacity = clamp(stampOpts.opacity, DECAL_RANGES.opacity[0], DECAL_RANGES.opacity[1]);
      if (isFiniteNum(stampOpts.hold)) hold = clamp(stampOpts.hold, DECAL_RANGES.hold[0], DECAL_RANGES.hold[1]);
      if (isFiniteNum(stampOpts.fade)) fade = clamp(stampOpts.fade, DECAL_RANGES.fade[0], DECAL_RANGES.fade[1]);
      if (isFiniteNum(stampOpts.yaw)) yaw = stampOpts.yaw;
    }
    const slot = head;
    if (slotLife[slot] > 0.0001 && time >= slotBirth[slot] && time < slotBirth[slot] + slotLife[slot]) statsObj.overwrites += 1;

    scratchMat.makeRotationY(yaw);
    scratchScale.set(size, 1, size);
    scratchMat.scale(scratchScale);
    scratchMat.setPosition(x, y + DECAL_LIFT, z);
    mesh.setMatrixAt(slot, scratchMat);
    mesh.instanceMatrix.needsUpdate = true;

    const s4 = slot * 4;
    const seed = rand();
    aState[s4] = time; aState[s4 + 1] = hold; aState[s4 + 2] = fade; aState[s4 + 3] = tid;
    aParams[s4] = opacity; aParams[s4 + 1] = seed; aParams[s4 + 2] = 0; aParams[s4 + 3] = 0;
    slotBirth[slot] = time; slotHold[slot] = hold; slotFade[slot] = fade; slotLife[slot] = hold + fade;
    slotOpacity[slot] = opacity; slotSeed[slot] = seed; slotType[slot] = tid;
    stateAttr.needsUpdate = true;
    paramsAttr.needsUpdate = true;
    head = slot + 1 >= capacity ? 0 : slot + 1;
    statsObj.stamps += 1;
    statsObj.byType[tid] += 1;
    recomputeAlive();
    return slot;
  }

  function update(dt) {
    if (disposed) return aliveCount;
    if (!isFiniteNum(dt) || dt < 0) return aliveCount;
    time += clamp(dt, 0, 0.25);
    uniforms.uTime.value = time;
    return recomputeAlive();
  }
  /** 결정론 시각 이동(컷신·리플레이·프리뷰) — birth 는 이 시각 기준으로 기록된다. */
  function seek(t) {
    if (disposed || !isFiniteNum(t) || t < 0) return aliveCount;
    time = t;
    uniforms.uTime.value = time;
    return recomputeAlive();
  }
  function clear() {
    if (disposed) return;
    for (let i = 0; i < capacity; i += 1) {
      slotLife[i] = 0; slotHold[i] = 0; slotFade[i] = 0; slotBirth[i] = 0; slotOpacity[i] = 0; slotSeed[i] = 0; slotType[i] = 0;
      aState[i * 4] = -1e9; aState[i * 4 + 1] = 0; aState[i * 4 + 2] = 0; aState[i * 4 + 3] = 0;
      aParams[i * 4] = 0; aParams[i * 4 + 1] = 0;
      mesh.setMatrixAt(i, zeroMat);
    }
    stateAttr.needsUpdate = true;
    paramsAttr.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    aliveCount = 0;
    head = 0;
    statsObj.cleared += 1;
  }
  function getSlotInfo(i) {
    if (!isInt(i) || i < 0 || i >= capacity) return null;
    const life = slotLife[i];
    const stamped = life > 0.0001;
    const age = stamped ? time - slotBirth[i] : null;
    const active = stamped && age >= 0 && age < life;
    const typeId = slotType[i];
    const fadeMul = active ? decalAlphaAt(age, slotHold[i], slotFade[i]) : 0;
    return Object.freeze({
      index: i, stamped, active, type: stamped ? DECAL_TYPES[typeId] : null, typeId: stamped ? typeId : -1,
      birth: slotBirth[i], hold: slotHold[i], fade: slotFade[i], life, age,
      opacity: slotOpacity[i], seed: slotSeed[i], alpha: active ? fadeMul * slotOpacity[i] : 0,
      scale: active ? decalScaleAt(age, DECAL_GROW_TIME) : 0,
    });
  }
  function getStats() {
    return Object.freeze({
      capacity, head, time, alive: aliveCount,
      stamps: statsObj.stamps, overwrites: statsObj.overwrites, rejected: statsObj.rejected, cleared: statsObj.cleared,
      drawCalls: 1, textures: 3,
      byType: Object.freeze({ blood: statsObj.byType[0], scorch: statsObj.byType[1], frost: statsObj.byType[2] }),
    });
  }
  function setVisible(v) { mesh.visible = !!v; return mesh.visible; }
  function dispose() {
    if (report) return report;
    disposed = true;
    let errors = 0;
    try { geometry.dispose(); } catch (e) { errors += 1; }
    try { material.dispose(); } catch (e) { errors += 1; }
    for (const kind of DECAL_TYPES) { try { textures[kind].dispose(); } catch (e) { errors += 1; } }
    let removed = 0;
    try {
      if (mesh.parent && typeof mesh.parent.remove === 'function') { mesh.parent.remove(mesh); removed = 1; }
    } catch (e) { errors += 1; }
    mesh.visible = false;
    aliveCount = 0;
    report = Object.freeze({
      module: MODULE_ID, kind: 'combat_ground_decals', disposed: true, capacity,
      geometries: 1, materials: 1, textures: 3, removedFromParent: removed, stamps: statsObj.stamps, errors,
    });
    return report;
  }

  const statsFrozen = Object.freeze({
    geometries: 1, materials: 1, meshes: 1, drawCalls: 1, textures: 3, capacity,
    vertices: geometry.attributes && geometry.attributes.position ? geometry.attributes.position.count : 0,
    triangles: geometry.index ? geometry.index.count / 3 : 2,
  });

  return {
    kind: 'combat_ground_decals', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    mesh, geometry, material, uniforms, textures, capacity,
    stats: statsFrozen,
    config: Object.freeze({ capacity: o.capacity, seed: o.seed, textureSize: o.textureSize }),
    stamp,
    stampBlood: (x, y, z, so) => stamp('blood', x, y, z, so),
    stampScorch: (x, y, z, so) => stamp('scorch', x, y, z, so),
    stampFrost: (x, y, z, so) => stamp('frost', x, y, z, so),
    update, seek, clear, getSlotInfo, getStats, setVisible,
    getTime() { return time; },
    getAliveCount() { return aliveCount; },
    isDisposed() { return report !== null; },
    dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ CrowdRVO2DV49 — 2D ORCA(속도 장애물) + 위치 분리 반발 · Zero-alloc
   ════════════════════════════════════════════════════════════════════════ */
export const CROWD_DEFAULTS = Object.freeze({
  capacity: 64, maxNeighbors: 8, timeHorizon: 1.6, neighborDist: 5.5,
  separationStrength: 0.85, overlapSlop: 0.02, avoidance: 1.0, arrivalRadius: 0.35,
});
export const CROWD_RANGES = Object.freeze({
  capacity: Object.freeze([2, 256]),
  maxNeighbors: Object.freeze([1, 32]),
  timeHorizon: Object.freeze([0.2, 8]),
  neighborDist: Object.freeze([0.5, 30]),
  separationStrength: Object.freeze([0, 2]),
  overlapSlop: Object.freeze([0, 0.5]),
  avoidance: Object.freeze([0, 1]),
  arrivalRadius: Object.freeze([0, 5]),
  radius: Object.freeze([0.05, 5]),
  maxSpeed: Object.freeze([0.05, 30]),
  prefSpeed: Object.freeze([0, 30]),
});
const CROWD_OPTION_KEYS = ['capacity', 'maxNeighbors', 'timeHorizon', 'neighborDist', 'separationStrength', 'overlapSlop', 'avoidance', 'arrivalRadius', 'bounds'];
const RVO_EPS = 1e-5;

function readBounds(v, name, label) {
  if (!isPlainObject(v)) throw new TypeError(label + ': ' + name + ' 는 {minX,maxX,minZ,maxZ} 객체여야 합니다');
  const keys = Object.keys(v);
  for (const k of keys) if (['minX', 'maxX', 'minZ', 'maxZ'].indexOf(k) < 0) throw new TypeError(label + ': bounds 알 수 없는 키 ' + k);
  for (const k of ['minX', 'maxX', 'minZ', 'maxZ']) if (!isFiniteNum(v[k])) throw new TypeError(label + ': bounds.' + k + ' 는 유한한 수여야 합니다');
  if (!(v.minX < v.maxX) || !(v.minZ < v.maxZ)) throw new RangeError(label + ': bounds 는 min < max 여야 합니다');
  return Object.freeze({ minX: v.minX, maxX: v.maxX, minZ: v.minZ, maxZ: v.maxZ });
}

export function normalizeCrowdOptions(opts) {
  const label = 'normalizeCrowdOptions';
  const o = assertOptionKeys(opts, CROWD_OPTION_KEYS, label);
  const capacity = o.capacity === undefined ? CROWD_DEFAULTS.capacity : readIntRange(o.capacity, CROWD_RANGES.capacity, 'capacity', label);
  const maxNeighbors = o.maxNeighbors === undefined ? CROWD_DEFAULTS.maxNeighbors : readIntRange(o.maxNeighbors, CROWD_RANGES.maxNeighbors, 'maxNeighbors', label);
  if (maxNeighbors > capacity) throw new RangeError(label + ': maxNeighbors 는 capacity 이하여야 합니다');
  const timeHorizon = o.timeHorizon === undefined ? CROWD_DEFAULTS.timeHorizon : readNumRange(o.timeHorizon, CROWD_RANGES.timeHorizon, 'timeHorizon', label);
  const neighborDist = o.neighborDist === undefined ? CROWD_DEFAULTS.neighborDist : readNumRange(o.neighborDist, CROWD_RANGES.neighborDist, 'neighborDist', label);
  const separationStrength = o.separationStrength === undefined ? CROWD_DEFAULTS.separationStrength : readNumRange(o.separationStrength, CROWD_RANGES.separationStrength, 'separationStrength', label);
  const overlapSlop = o.overlapSlop === undefined ? CROWD_DEFAULTS.overlapSlop : readNumRange(o.overlapSlop, CROWD_RANGES.overlapSlop, 'overlapSlop', label);
  const avoidance = o.avoidance === undefined ? CROWD_DEFAULTS.avoidance : readNumRange(o.avoidance, CROWD_RANGES.avoidance, 'avoidance', label);
  const arrivalRadius = o.arrivalRadius === undefined ? CROWD_DEFAULTS.arrivalRadius : readNumRange(o.arrivalRadius, CROWD_RANGES.arrivalRadius, 'arrivalRadius', label);
  const bounds = o.bounds === undefined ? null : readBounds(o.bounds, 'bounds', label);
  return Object.freeze({ capacity, maxNeighbors, timeHorizon, neighborDist, separationStrength, overlapSlop, avoidance, arrivalRadius, bounds });
}

export function createCrowdRVO(opts) {
  const label = 'createCrowdRVO';
  const o = normalizeCrowdOptions(opts);
  const cap = o.capacity;
  const maxNeighbors = o.maxNeighbors;

  const px = new Float32Array(cap);
  const pz = new Float32Array(cap);
  const vx = new Float32Array(cap);
  const vz = new Float32Array(cap);
  const prefVx = new Float32Array(cap);
  const prefVz = new Float32Array(cap);
  const newVx = new Float32Array(cap);
  const newVz = new Float32Array(cap);
  const gx = new Float32Array(cap);
  const gz = new Float32Array(cap);
  const radius = new Float32Array(cap);
  const maxSpeed = new Float32Array(cap);
  const prefSpeed = new Float32Array(cap);
  const active = new Uint8Array(cap);

  // 스크래치(Zero-alloc) — 이웃 · ORCA 라인 · LP3 투영 라인
  const nbIdx = new Int32Array(maxNeighbors);
  const nbDist = new Float32Array(maxNeighbors);
  const linePX = new Float32Array(maxNeighbors);
  const linePZ = new Float32Array(maxNeighbors);
  const lineDX = new Float32Array(maxNeighbors);
  const lineDZ = new Float32Array(maxNeighbors);
  const projPX = new Float32Array(maxNeighbors);
  const projPZ = new Float32Array(maxNeighbors);
  const projDX = new Float32Array(maxNeighbors);
  const projDZ = new Float32Array(maxNeighbors);
  let lpX = 0;
  let lpZ = 0;
  let lp2X = 0;
  let lp2Z = 0;
  let lp3X = 0;
  let lp3Z = 0;

  const state = {
    time: 0, count: 0, avoidance: o.avoidance, separationStrength: o.separationStrength,
    arrivalRadius: o.arrivalRadius, timeHorizon: o.timeHorizon, neighborDist: o.neighborDist,
    bounds: o.bounds, lastPairs: 0, lastOverlaps: 0, steps: 0, totalPairs: 0,
  };
  let disposed = false;
  let report = null;

  function readAgentNum(v, range, def, name) {
    if (!isFiniteNum(v)) return def;
    return clamp(v, range[0], range[1]);
  }

  /** addAgent(x, z, { radius?, maxSpeed?, prefSpeed?, goalX?, goalZ? }) → index 또는 -1 */
  function addAgent(x, z, agentOpts) {
    if (disposed || !isFiniteNum(x) || !isFiniteNum(z)) return -1;
    let slot = -1;
    for (let i = 0; i < cap; i += 1) if (!active[i]) { slot = i; break; }
    if (slot < 0) return -1;
    let r = 0.42;
    let ms = 3.2;
    let ps = 2.0;
    let goalX = x;
    let goalZ = z;
    if (agentOpts !== undefined && agentOpts !== null && typeof agentOpts === 'object') {
      if (isFiniteNum(agentOpts.radius)) r = clamp(agentOpts.radius, CROWD_RANGES.radius[0], CROWD_RANGES.radius[1]);
      if (isFiniteNum(agentOpts.maxSpeed)) ms = clamp(agentOpts.maxSpeed, CROWD_RANGES.maxSpeed[0], CROWD_RANGES.maxSpeed[1]);
      if (isFiniteNum(agentOpts.prefSpeed)) ps = clamp(agentOpts.prefSpeed, CROWD_RANGES.prefSpeed[0], CROWD_RANGES.prefSpeed[1]);
      if (isFiniteNum(agentOpts.goalX)) goalX = agentOpts.goalX;
      if (isFiniteNum(agentOpts.goalZ)) goalZ = agentOpts.goalZ;
    }
    if (ps > ms) ps = ms;
    px[slot] = x; pz[slot] = z; vx[slot] = 0; vz[slot] = 0;
    prefVx[slot] = 0; prefVz[slot] = 0; newVx[slot] = 0; newVz[slot] = 0;
    gx[slot] = goalX; gz[slot] = goalZ;
    radius[slot] = r; maxSpeed[slot] = ms; prefSpeed[slot] = ps;
    active[slot] = 1;
    state.count += 1;
    return slot;
  }
  function removeAgent(i) {
    if (disposed || !isInt(i) || i < 0 || i >= cap || !active[i]) return false;
    active[i] = 0;
    vx[i] = 0; vz[i] = 0; prefVx[i] = 0; prefVz[i] = 0; newVx[i] = 0; newVz[i] = 0;
    state.count -= 1;
    return true;
  }
  function setPosition(i, x, z) {
    if (disposed || !isInt(i) || i < 0 || i >= cap || !active[i] || !isFiniteNum(x) || !isFiniteNum(z)) return false;
    px[i] = x; pz[i] = z; vx[i] = 0; vz[i] = 0;
    return true;
  }
  function setGoal(i, x, z) {
    if (disposed || !isInt(i) || i < 0 || i >= cap || !active[i] || !isFiniteNum(x) || !isFiniteNum(z)) return false;
    gx[i] = x; gz[i] = z;
    return true;
  }
  function setGoalAll(x, z) {
    if (disposed || !isFiniteNum(x) || !isFiniteNum(z)) return false;
    for (let i = 0; i < cap; i += 1) if (active[i]) { gx[i] = x; gz[i] = z; }
    return true;
  }
  function setRadius(i, r) {
    if (disposed || !isInt(i) || i < 0 || i >= cap || !active[i] || !isFiniteNum(r)) return false;
    radius[i] = clamp(r, CROWD_RANGES.radius[0], CROWD_RANGES.radius[1]);
    return true;
  }
  function setMaxSpeed(i, v) {
    if (disposed || !isInt(i) || i < 0 || i >= cap || !active[i] || !isFiniteNum(v)) return false;
    maxSpeed[i] = clamp(v, CROWD_RANGES.maxSpeed[0], CROWD_RANGES.maxSpeed[1]);
    if (prefSpeed[i] > maxSpeed[i]) prefSpeed[i] = maxSpeed[i];
    return true;
  }
  function setPrefSpeed(i, v) {
    if (disposed || !isInt(i) || i < 0 || i >= cap || !active[i] || !isFiniteNum(v)) return false;
    prefSpeed[i] = clamp(v, 0, maxSpeed[i]);
    return true;
  }
  function setAvoidance(w) {
    if (disposed || !isFiniteNum(w)) return state.avoidance;
    state.avoidance = clamp(w, 0, 1);
    return state.avoidance;
  }
  function setSeparationStrength(v) {
    if (disposed || !isFiniteNum(v)) return state.separationStrength;
    state.separationStrength = clamp(v, CROWD_RANGES.separationStrength[0], CROWD_RANGES.separationStrength[1]);
    return state.separationStrength;
  }
  function clear() {
    if (disposed) return false;
    active.fill(0);
    vx.fill(0); vz.fill(0); prefVx.fill(0); prefVz.fill(0); newVx.fill(0); newVz.fill(0);
    state.count = 0;
    state.time = 0;
    state.steps = 0;
    state.totalPairs = 0;
    state.lastPairs = 0;
    state.lastOverlaps = 0;
    return true;
  }
  function getAgent(i) {
    if (!isInt(i) || i < 0 || i >= cap) return null;
    return Object.freeze({
      index: i, active: active[i] === 1, x: px[i], z: pz[i], vx: vx[i], vz: vz[i],
      goalX: gx[i], goalZ: gz[i], radius: radius[i], maxSpeed: maxSpeed[i], prefSpeed: prefSpeed[i],
    });
  }

  // ── 2D 선형계획 (ORCA RVO2 알고리즘 · 전부 스칼라/스크래치) ──
  function lp1(PX, PZ, DX, DZ, lineNo, r, optVx, optVz, directionOpt) {
    const pX = PX[lineNo], pZ = PZ[lineNo], dX = DX[lineNo], dZ = DZ[lineNo];
    const dotProduct = pX * dX + pZ * dZ;
    const discriminant = dotProduct * dotProduct + r * r - (pX * pX + pZ * pZ);
    if (discriminant < 0) return false;
    const sqrtDisc = Math.sqrt(discriminant);
    let tLeft = -dotProduct - sqrtDisc;
    let tRight = -dotProduct + sqrtDisc;
    for (let i = 0; i < lineNo; i += 1) {
      const iX = PX[i], iZ = PZ[i], iDX = DX[i], iDZ = DZ[i];
      const denom = dX * iDZ - dZ * iDX;
      const numer = iDX * (pZ - iZ) - iDZ * (pX - iX);
      if (Math.abs(denom) <= RVO_EPS) {
        if (numer < 0) return false;
        continue;
      }
      const t = numer / denom;
      if (denom >= 0) { if (t < tRight) tRight = t; } else if (t > tLeft) tLeft = t;
      if (tLeft > tRight) return false;
    }
    if (directionOpt) {
      if (optVx * dX + optVz * dZ > 0) { lpX = pX + tRight * dX; lpZ = pZ + tRight * dZ; } else { lpX = pX + tLeft * dX; lpZ = pZ + tLeft * dZ; }
    } else {
      const t = dX * (optVx - pX) + dZ * (optVz - pZ);
      if (t < tLeft) { lpX = pX + tLeft * dX; lpZ = pZ + tLeft * dZ; } else if (t > tRight) { lpX = pX + tRight * dX; lpZ = pZ + tRight * dZ; } else { lpX = pX + t * dX; lpZ = pZ + t * dZ; }
    }
    return true;
  }

  function lp2(PX, PZ, DX, DZ, lineCount, r, optVx, optVz, directionOpt) {
    let rX;
    let rZ;
    if (directionOpt) { rX = optVx * r; rZ = optVz * r; } else {
      const lenSq = optVx * optVx + optVz * optVz;
      if (lenSq > r * r) { const inv = r / Math.sqrt(lenSq); rX = optVx * inv; rZ = optVz * inv; } else { rX = optVx; rZ = optVz; }
    }
    for (let i = 0; i < lineCount; i += 1) {
      if (DX[i] * (PZ[i] - rZ) - DZ[i] * (PX[i] - rX) > 0) {
        const tempX = rX;
        const tempZ = rZ;
        if (!lp1(PX, PZ, DX, DZ, i, r, optVx, optVz, directionOpt)) {
          lp2X = tempX; lp2Z = tempZ;
          return i;
        }
        rX = lpX; rZ = lpZ;
      }
    }
    lp2X = rX; lp2Z = rZ;
    return lineCount;
  }

  function lp3(lineCount, beginLine, r, startX, startZ) {
    let resX = startX;
    let resZ = startZ;
    let distance = 0;
    for (let i = beginLine; i < lineCount; i += 1) {
      if (lineDX[i] * (linePZ[i] - resZ) - lineDZ[i] * (linePX[i] - resX) > distance) {
        let projCount = 0;
        for (let j = 0; j < i; j += 1) {
          const det = lineDX[i] * lineDZ[j] - lineDZ[i] * lineDX[j];
          let pPX;
          let pPZ;
          if (Math.abs(det) <= RVO_EPS) {
            if (lineDX[i] * lineDX[j] + lineDZ[i] * lineDZ[j] > 0) continue;
            pPX = 0.5 * (linePX[i] + linePX[j]);
            pPZ = 0.5 * (linePZ[i] + linePZ[j]);
          } else {
            const t = (lineDX[j] * (linePZ[i] - linePZ[j]) - lineDZ[j] * (linePX[i] - linePX[j])) / det;
            pPX = linePX[i] + t * lineDX[i];
            pPZ = linePZ[i] + t * lineDZ[i];
          }
          const ddx = lineDX[j] - lineDX[i];
          const ddz = lineDZ[j] - lineDZ[i];
          const dl = Math.sqrt(ddx * ddx + ddz * ddz);
          if (dl < 1e-9) continue;
          projPX[projCount] = pPX; projPZ[projCount] = pPZ;
          projDX[projCount] = ddx / dl; projDZ[projCount] = ddz / dl;
          projCount += 1;
        }
        const tempX = resX;
        const tempZ = resZ;
        const failAt = lp2(projPX, projPZ, projDX, projDZ, projCount, r, -lineDZ[i], lineDX[i], true);
        if (failAt < projCount) { resX = tempX; resZ = tempZ; } else { resX = lp2X; resZ = lp2Z; }
        distance = lineDX[i] * (linePZ[i] - resZ) - lineDZ[i] * (linePX[i] - resX);
      }
    }
    lp3X = resX; lp3Z = resZ;
  }

  /**
   * step(dt) — 객체/배열 할당 0. 반환: 활성 에이전트 수.
   */
  /* <zero-alloc-step> */
  function step(dt) {
    if (disposed) return 0;
    if (!isFiniteNum(dt) || dt <= 0) return state.count;
    const stepDt = clamp(dt, 0.0005, 0.1);
    const invTimeHorizon = 1 / state.timeHorizon;
    const invTimeStep = 1 / stepDt;
    const avoidW = state.avoidance;
    const useAvoid = avoidW > 0;
    const arrival = state.arrivalRadius;

    // 1) 선호 속도(목표 추적 + 도착 감속)
    for (let i = 0; i < cap; i += 1) {
      if (!active[i]) continue;
      const dx = gx[i] - px[i];
      const dz = gz[i] - pz[i];
      const d = Math.sqrt(dx * dx + dz * dz);
      let sp = prefSpeed[i];
      if (d < 1e-6 || sp <= 0) { prefVx[i] = 0; prefVz[i] = 0; continue; }
      if (arrival > 0 && d < arrival) sp *= d / arrival;
      const inv = sp / d;
      prefVx[i] = dx * inv;
      prefVz[i] = dz * inv;
    }

    const nd2Max = state.neighborDist * state.neighborDist;
    let pairChecks = 0;

    // 2) 새 속도 계산(ORCA)
    for (let i = 0; i < cap; i += 1) {
      if (!active[i]) continue;
      if (!useAvoid) { newVx[i] = prefVx[i]; newVz[i] = prefVz[i]; continue; }
      // 최근접 이웃 maxNeighbors 삽입 정렬
      let nbCount = 0;
      const pxi = px[i];
      const pzi = pz[i];
      for (let j = 0; j < cap; j += 1) {
        if (j === i || !active[j]) continue;
        pairChecks += 1;
        const dx = px[j] - pxi;
        const dz = pz[j] - pzi;
        const d2 = dx * dx + dz * dz;
        if (nbCount < maxNeighbors) {
          if (d2 < nd2Max) {
            let k = nbCount;
            while (k > 0 && nbDist[k - 1] > d2) { nbDist[k] = nbDist[k - 1]; nbIdx[k] = nbIdx[k - 1]; k -= 1; }
            nbDist[k] = d2; nbIdx[k] = j; nbCount += 1;
          }
        } else if (d2 < nbDist[nbCount - 1]) {
          let k = nbCount - 1;
          while (k > 0 && nbDist[k - 1] > d2) { nbDist[k] = nbDist[k - 1]; nbIdx[k] = nbIdx[k - 1]; k -= 1; }
          nbDist[k] = d2; nbIdx[k] = j;
        }
      }
      // ORCA 라인 구성
      const viX = vx[i];
      const viZ = vz[i];
      const ri = radius[i];
      let lines = 0;
      for (let k = 0; k < nbCount; k += 1) {
        const j = nbIdx[k];
        const relX = px[j] - pxi;
        const relZ = pz[j] - pzi;
        const relVx = viX - vx[j];
        const relVz = viZ - vz[j];
        const distSq = relX * relX + relZ * relZ;
        const combR = ri + radius[j];
        const combRSq = combR * combR;
        let dX;
        let dZ;
        let uX;
        let uZ;
        if (distSq > combRSq) {
          const wX = relVx - invTimeHorizon * relX;
          const wZ = relVz - invTimeHorizon * relZ;
          const wLenSq = wX * wX + wZ * wZ;
          const dot1 = wX * relX + wZ * relZ;
          if (dot1 < 0 && dot1 * dot1 > combRSq * wLenSq) {
            // 잘린 원(cut-off circle) 투영
            const wLen = Math.sqrt(wLenSq);
            const invWL = wLen > 1e-12 ? 1 / wLen : 0;
            const ux = wLen > 1e-12 ? wX * invWL : 1;
            const uz = wLen > 1e-12 ? wZ * invWL : 0;
            dX = uz; dZ = -ux;
            const sc = combR * invTimeHorizon - wLen;
            uX = sc * ux; uZ = sc * uz;
          } else {
            // 다리(leg) 투영
            const leg = Math.sqrt(distSq - combRSq > 0 ? distSq - combRSq : 0);
            const invD = 1 / distSq;
            if (relX * wZ - relZ * wX > 0) {
              dX = (relX * leg - relZ * combR) * invD;
              dZ = (relX * combR + relZ * leg) * invD;
            } else {
              dX = -(relX * leg + relZ * combR) * invD;
              dZ = (relX * combR - relZ * leg) * invD;
            }
            const dot2 = relVx * dX + relVz * dZ;
            uX = dot2 * dX - relVx;
            uZ = dot2 * dZ - relVz;
          }
        } else {
          // 이미 겹침(충돌) — 최소 시간스텝 투영
          const wX = relVx - invTimeStep * relX;
          const wZ = relVz - invTimeStep * relZ;
          const wLen = Math.sqrt(wX * wX + wZ * wZ);
          const ux = wLen > 1e-12 ? wX / wLen : 1;
          const uz = wLen > 1e-12 ? wZ / wLen : 0;
          dX = uz; dZ = -ux;
          const sc = combR * invTimeStep - wLen;
          uX = sc * ux; uZ = sc * uz;
        }
        linePX[lines] = viX + 0.5 * uX;
        linePZ[lines] = viZ + 0.5 * uZ;
        lineDX[lines] = dX;
        lineDZ[lines] = dZ;
        lines += 1;
      }
      let resX;
      let resZ;
      if (lines === 0) {
        const pvX = prefVx[i];
        const pvZ = prefVz[i];
        const ps = Math.sqrt(pvX * pvX + pvZ * pvZ);
        const ms = maxSpeed[i];
        if (ps > ms) { const s = ms / ps; resX = pvX * s; resZ = pvZ * s; } else { resX = pvX; resZ = pvZ; }
      } else {
        const failAt = lp2(linePX, linePZ, lineDX, lineDZ, lines, maxSpeed[i], prefVx[i], prefVz[i], false);
        resX = lp2X; resZ = lp2Z;
        if (failAt < lines) {
          lp3(lines, failAt, maxSpeed[i], resX, resZ);
          resX = lp3X; resZ = lp3Z;
        }
      }
      if (avoidW < 1) {
        resX = prefVx[i] + (resX - prefVx[i]) * avoidW;
        resZ = prefVz[i] + (resZ - prefVz[i]) * avoidW;
      }
      newVx[i] = resX;
      newVz[i] = resZ;
    }

    // 3) 적분
    for (let i = 0; i < cap; i += 1) {
      if (!active[i]) continue;
      vx[i] = newVx[i];
      vz[i] = newVz[i];
      px[i] += vx[i] * stepDt;
      pz[i] += vz[i] * stepDt;
    }

    // 4) 위치 분리 반발(겹침의 절반씩 push + 닫힘 상대속도 제거)
    const sep = useAvoid ? state.separationStrength : 0;
    let overlaps = 0;
    if (sep > 0) {
      const slop = o.overlapSlop;
      for (let i = 0; i < cap; i += 1) {
        if (!active[i]) continue;
        for (let j = i + 1; j < cap; j += 1) {
          if (!active[j]) continue;
          const minD = radius[i] + radius[j];
          const dx = px[j] - px[i];
          if (dx >= minD || dx <= -minD) continue;
          const dz = pz[j] - pz[i];
          if (dz >= minD || dz <= -minD) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 >= minD * minD) continue;
          let d = Math.sqrt(d2);
          let nx;
          let nz;
          if (d < 1e-6) {
            const ang = ((i * 131 + j * 977) % 360) * (Math.PI / 180);
            nx = Math.cos(ang); nz = Math.sin(ang); d = 0;
          } else { nx = dx / d; nz = dz / d; }
          const overlap = minD - d - slop;
          if (overlap <= 0) continue;
          overlaps += 1;
          const corr = overlap * 0.5 * sep;
          px[i] -= nx * corr; pz[i] -= nz * corr;
          px[j] += nx * corr; pz[j] += nz * corr;
          const relVn = (vx[j] - vx[i]) * nx + (vz[j] - vz[i]) * nz;
          if (relVn < 0) {
            const imp = -0.5 * relVn * sep;
            vx[i] -= nx * imp; vz[i] -= nz * imp;
            vx[j] += nx * imp; vz[j] += nz * imp;
          }
        }
      }
    }

    // 5) 경계 클램프
    const b = state.bounds;
    if (b) {
      for (let i = 0; i < cap; i += 1) {
        if (!active[i]) continue;
        if (px[i] < b.minX + radius[i]) { px[i] = b.minX + radius[i]; if (vx[i] < 0) vx[i] = 0; }
        else if (px[i] > b.maxX - radius[i]) { px[i] = b.maxX - radius[i]; if (vx[i] > 0) vx[i] = 0; }
        if (pz[i] < b.minZ + radius[i]) { pz[i] = b.minZ + radius[i]; if (vz[i] < 0) vz[i] = 0; }
        else if (pz[i] > b.maxZ - radius[i]) { pz[i] = b.maxZ - radius[i]; if (vz[i] > 0) vz[i] = 0; }
      }
    }

    state.time += stepDt;
    state.steps += 1;
    state.lastPairs = pairChecks;
    state.totalPairs += pairChecks;
    state.lastOverlaps = overlaps;
    return state.count;
  }
  /* </zero-alloc-step> */

  /** O(N²) 진단 스냅샷(핫 루프 밖) — 겹침 쌍 · 최소 거리비 · 목표까지 평균 거리 */
  function measure() {
    let overlaps = 0;
    let contacts = 0;
    let pairs = 0;
    let minRatio = Infinity;
    let maxPen = 0;
    let sumGoal = 0;
    const slop = o.overlapSlop;
    for (let i = 0; i < cap; i += 1) {
      if (!active[i]) continue;
      const dg = Math.sqrt((gx[i] - px[i]) * (gx[i] - px[i]) + (gz[i] - pz[i]) * (gz[i] - pz[i]));
      sumGoal += dg;
      for (let j = i + 1; j < cap; j += 1) {
        if (!active[j]) continue;
        pairs += 1;
        const minD = radius[i] + radius[j];
        const dx = px[j] - px[i];
        const dz = pz[j] - pz[i];
        const d = Math.sqrt(dx * dx + dz * dz);
        const ratio = d / minD;
        if (ratio < minRatio) minRatio = ratio;
        if (d < minD) contacts += 1;
        if (d < minD - slop) {
          overlaps += 1;
          const pen = minD - slop - d;
          if (pen > maxPen) maxPen = pen;
        }
      }
    }
    return Object.freeze({
      count: state.count, pairs, overlaps, contacts,
      minDistRatio: state.count > 1 ? Math.round(minRatio * 1000) / 1000 : 2,
      maxPenetration: Math.round(maxPen * 1000) / 1000,
      meanGoalDist: state.count > 0 ? Math.round((sumGoal / state.count) * 1000) / 1000 : 0,
      steps: state.steps, time: state.time, lastPairs: state.lastPairs,
    });
  }
  function getStats() {
    return Object.freeze({
      capacity: cap, count: state.count, steps: state.steps, time: state.time,
      lastPairs: state.lastPairs, totalPairs: state.totalPairs, lastOverlaps: state.lastOverlaps,
      avoidance: state.avoidance, separationStrength: state.separationStrength,
      maxNeighbors, timeHorizon: state.timeHorizon, neighborDist: state.neighborDist,
    });
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    active.fill(0);
    state.count = 0;
    report = Object.freeze({ module: MODULE_ID, kind: 'crowd_rvo', disposed: true, capacity: cap, steps: state.steps });
    return report;
  }

  return {
    kind: 'crowd_rvo', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    capacity: cap, maxNeighbors,
    // Zero-alloc 읽기용 원시 배열
    positionsX: px, positionsZ: pz, velocitiesX: vx, velocitiesZ: vz,
    goalsX: gx, goalsZ: gz, radii: radius, activeMask: active,
    stats: Object.freeze({ capacity: cap, maxNeighbors, zeroAllocStep: true, algorithm: 'ORCA + separation' }),
    config: Object.freeze(Object.assign({}, o, { bounds: o.bounds })),
    addAgent, removeAgent, setPosition, setGoal, setGoalAll, setRadius, setMaxSpeed, setPrefSpeed,
    setAvoidance, setSeparationStrength, clear, step, measure, getStats,
    getAgent,
    getCount() { return state.count; },
    getTime() { return state.time; },
    getBounds() { return state.bounds; },
    setBounds(v) {
      if (disposed) return false;
      if (v === null) { state.bounds = null; return true; }
      try { state.bounds = readBounds(v, 'bounds', 'setBounds'); } catch (e) { return false; }
      return true;
    },
    setArrivalRadius(v) {
      if (disposed || !isFiniteNum(v)) return state.arrivalRadius;
      state.arrivalRadius = clamp(v, CROWD_RANGES.arrivalRadius[0], CROWD_RANGES.arrivalRadius[1]);
      return state.arrivalRadius;
    },
    isDisposed() { return report !== null; },
    dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 export
   ════════════════════════════════════════════════════════════════════════ */
export const FogOfWarV49 = Object.freeze({
  id: 'FogOfWarV49', create: createFogOfWar, defaults: FOG_DEFAULTS, ranges: FOG_RANGES,
  minimapColors: FOG_MINIMAP_COLORS, shaderSources: FOG_SHADER_SOURCES,
});
export const CombatGroundDecalsV49 = Object.freeze({
  id: 'CombatGroundDecalsV49', create: createCombatGroundDecals, defaults: DECAL_DEFAULTS, types: DECAL_TYPES,
  ranges: DECAL_RANGES, shaderSources: DECAL_SHADER_SOURCES,
});
export const CrowdRVO2DV49 = Object.freeze({
  id: 'CrowdRVO2DV49', create: createCrowdRVO, defaults: CROWD_DEFAULTS, ranges: CROWD_RANGES,
});

export default {
  MODULE_ID, MODULE_VERSION,
  FOG_DEFAULTS, FOG_RANGES, FOG_MINIMAP_COLORS, FOG_SHADER_SOURCES, FOG_VERTEX_SHADER, FOG_FRAGMENT_SHADER,
  fogVisionFalloff, composeFogLight, boxBlur2D, normalizeFogOptions, createFogOfWar, FogOfWarV49,
  DECAL_TYPES, DECAL_TYPE_IDS, DECAL_CAP, DECAL_LIFT, DECAL_DEFAULTS, DECAL_RANGES, DECAL_GROW_TIME,
  DECAL_SHADER_SOURCES, DECAL_VERTEX_SHADER, DECAL_FRAGMENT_SHADER,
  decalAlphaAt, decalScaleAt, generateDecalTextureData, normalizeDecalOptions, createCombatGroundDecals, CombatGroundDecalsV49,
  CROWD_DEFAULTS, CROWD_RANGES, normalizeCrowdOptions, createCrowdRVO, CrowdRVO2DV49,
};
