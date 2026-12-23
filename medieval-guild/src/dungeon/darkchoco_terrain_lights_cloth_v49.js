// darkchoco_terrain_lights_cloth_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 「지형 4채널 스플래팅 · 동적 포인트 라이트 풀 · 스킨드 천 체인」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "다크엔진 v4.9 1탄 — 지형 스플래팅 · 동적라이트 · 천물리 PR" (상용 웹 3D ARPG 품질 도약)
//
// 본편(index.html · dungeon3d.js · town_v45.js) 및 다른 진행 중인 엔진 브랜치 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈 · Three.js r147 호환 · 결정론(Math.random 없음) · DOM 없음.
//
//  ■ ① 지형 4채널 멀티텍스처 스플래팅 — createTerrainSplattingV49(THREE, opts)
//    · 1개 셰이더(MeshStandardMaterial.onBeforeCompile)로 돌길(자갈)·잔디·진흙·젖은 모래(물가) 4층의
//      Albedo + Normal + Roughness 텍스처(12장) + RGBA 스플랫맵(1장) = 샘플러 13개(WebGL2 한도 16 이내)를
//      스플랫 가중치로 부드럽게 블렌딩 · 드로우콜 1(지형 메쉬 1개).
//    · 스플랫맵 4채널: R=돌길(자갈) · G=잔디 · B=진흙 · A=젖은 모래(물가). 월드 XZ 로 샘플(1장이 splatSize m 덮음).
//    · 가중치: sw=max(mask,0) → pow(sw, splatSharp) → 높이 샤프닝(알베도 휘도 + 층별 높이 바이어스, exp2) →
//      정규화. 합이 0 이면 폴백 가중치(기본 잔디). 같은 식을 export 순수 함수 sampleSplatWeightsV49 로 미러링.
//    · 안티타일: 층별 2번째 회전·스케일 샘플(antiTile, antiStrength) — 저사양은 antiTile:false 로 샘플 13 → 9.
//    · 노멀: 정점 노멀(뷰 공간) → 월드 복원 → 월드 XZ 베이스에 블렌딩한 Tangent XY 가산 → 뷰 복원(Y-up 높이맵 지형 전제).
//    · 물가 젖음 밴드: waterY ~ waterY+shoreBand 구간에서 알베도 ×0.55 · 러프니스 ×0.38 (wetness 0~1).
//    · CPU 스플랫 저작: createSplatDataV49 · paintSplatDiskV49 · paintSplatPathV49 · normalizeSplatDataV49 ·
//      createSplatTextureV49 · updateSplatTextureV49 — handle.paintDisk / handle.paintPath 로 실시간 갱신.
//    · setLayerTextures(layer, { albedo, normal, roughness }) 는 반복 래핑·anisotropy·albedo sRGB 를 자동 적용.
//
//  ■ ② 동적 포인트 라이트 풀 — createDynamicLightPoolV49(THREE, opts)
//    · THREE.PointLight 고정 슬롯(1~8, 기본 8 = LIGHT_POOL_MAX)을 생성 시 1회만 할당·부모에 추가(가시 상태 고정).
//      셰이더 NUM_POINT_LIGHTS 가 고정되므로 update 중 라이트 추가/제거 없음 → 셰이더 재컴파일 0.
//    · 소스 등록 setSource(id, { position|x,y,z, kind, color?, intensity?, distance?, decay?, flicker?, maxRange?, priorityWeight? }) —
//      kind 4종: torch(마을 횃불) · fireball(화염구) · spell(마법 시전) · bossZone(보스 장판).
//    · 우선순위: lightPriorityV49 = smoothstep(maxRange→0.78·maxRange 거리 컷) × kindWeight × intensity / (1 + (d/falloffRef)²).
//      update(dt, focus=플레이어 위치) 마다 상위 capacity 개 소스를 고정 슬롯에 배정.
//    · 슬롯 상태기계: idle → in(페이드 인) → on → out(페이드 아웃) → 교체. 슬롯이 out 이면 pending 에 대기 소스를 걸어
//      가중치가 0 이 되는 순간 부드럽게 교체(깜빡임 0 · 실시간 교체에도 팝 없음).
//    · 횃불 불꽃 플리커: sampleFlickerV49(시간, 시드, 세기) — 결정론 다중 사인 3중 합, [1-세기, 1+세기].
//    · 라이트는 intensity 0 이어도 visible=true 유지(고정 슬롯 불변식). 갱신 경로 할당 0.
//
//  ■ ③ 스킨드 천/망토·소매 물리 — createClothChainV49(THREE, opts) · createSkinnedClothMeshV49(THREE, chain, opts)
//    · 기존 강체 부착(DEF-hips 고정) 대신 다관절 본 체인(3~5본, Bone 자식 계층)에 속도·바람·중력 기반
//      스프링-댐퍼 진자 물리(Verlet 적분 + 길이 구속 + 부드러운 복원 스프링 + 감쇠).
//    · 월드 좌표 Verlet 이므로 앵커(캐릭터) 이동 속도·방향 전환 관성이 자동으로 꼬리 지연을 만든다.
//      바람은 sampleWindGustV49 돌풍이 시간에 따라 0.6~1.4배로 일렁임.
//    · 클리핑 방지: ① 앵커 로컬 콘 클램프(clampClothDirectionV49 — 뒤 maxBackAngle·앞 maxForwardAngle·측면 maxSideAngle)
//      ② 몸통 캡슐 푸시아웃(capsuleTop~capsuleBottom, bodyRadius) ③ 지면 클램프(groundY, 선택) ④ 순간이동 리셋(maxAnchorStep).
//    · 프리셋: heroCape(영웅 망토 4본) · goddessTrain(여신 드레스 트레인 5본) · sheerSleeve(시어 소매 3본).
//    · createSkinnedClothMeshV49: 체인 본에 바인딩된 리본 SkinnedMesh(가로 N분할·세로 본 수) 생성 —
//      행 정점을 인접 본에 반가중 블렌딩해 부드럽게 휜다. DoubleSide·taper·bulge 지원.
//
//  · 입력 검증: 생성 옵션은 fail-closed(알 수 없는 키·범위 밖 값 → 예외), 런타임 입력은 무시/거부(예외 없음).
//  · 자원 해제: dispose() 멱등(동일 보고서 반환) — 지오메트리·재질·소유 텍스처·라이트 해제 · 부모 분리 · 참조 비움.
//  · 검증: qa/test_darkchoco_v49_tlc.js (Node · 실제 r147 three.min.js)
//          qa/terrain_lights_cloth_v49_preview.html + qa/smoke_darkchoco_v49_tlc.py (Playwright WebGL2 1920×1080 1컷)
//          → /workspace/downloads/darkchoco-v49-terrain-lights-cloth.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_terrain_lights_cloth_v49';
export const MODULE_VERSION = '49.0.0';
export const R147_REVISION = '147';

const TAU = Math.PI * 2;
const DEG2RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isVec3Like = (v) => !!v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function requireTHREE(THREE, ctors, label) {
  if (!THREE || (typeof THREE !== 'object' && typeof THREE !== 'function')) {
    throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  }
  for (const k of ctors || []) {
    if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  }
  return THREE;
}
function checkKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (!hasOwn(allowed, k)) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}
function numOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(label + '.' + key + ': 숫자여야 합니다');
  if (spec.int && !Number.isInteger(v)) throw new TypeError(label + '.' + key + ': 정수여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': 범위 ' + spec.min + '~' + spec.max + ' 밖 — ' + v);
  return v;
}
function boolOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  if (typeof o[key] !== 'boolean') throw new TypeError(label + '.' + key + ': boolean 이어야 합니다');
  return o[key];
}
function parentOpt(o, key, label) {
  if (!hasOwn(o, key) || o[key] === undefined || o[key] === null) return null;
  const p = o[key];
  if (typeof p !== 'object' || typeof p.add !== 'function' || typeof p.remove !== 'function') {
    throw new TypeError(label + '.' + key + ': add/remove 를 가진 씬 객체여야 합니다');
  }
  return p;
}
function vec3Opt(o, key, def, label, spec) {
  const s = spec || { min: -1e4, max: 1e4 };
  if (!hasOwn(o, key) || o[key] === undefined) return def.slice();
  const v = o[key];
  const arr = Array.isArray(v) ? v : (isVec3Like(v) ? [v.x, v.y, v.z] : null);
  if (!arr || arr.length !== 3 || !isFiniteNum(arr[0]) || !isFiniteNum(arr[1]) || !isFiniteNum(arr[2])) {
    throw new TypeError(label + '.' + key + ': [x,y,z] 숫자 3개여야 합니다');
  }
  for (let i = 0; i < 3; i += 1) {
    if (arr[i] < s.min || arr[i] > s.max) throw new RangeError(label + '.' + key + ': 범위 ' + s.min + '~' + s.max + ' 밖 — ' + arr[i]);
  }
  return [arr[0], arr[1], arr[2]];
}
function vec2Opt(o, key, def, label, spec) {
  const s = spec || { min: -1e4, max: 1e4 };
  if (!hasOwn(o, key) || o[key] === undefined) return def.slice();
  const v = o[key];
  if (!Array.isArray(v) || v.length !== 2 || !isFiniteNum(v[0]) || !isFiniteNum(v[1])) {
    throw new TypeError(label + '.' + key + ': [x,z] 숫자 2개여야 합니다');
  }
  for (let i = 0; i < 2; i += 1) {
    if (v[i] < s.min || v[i] > s.max) throw new RangeError(label + '.' + key + ': 범위 ' + s.min + '~' + s.max + ' 밖 — ' + v[i]);
  }
  return [v[0], v[1]];
}
function isTextureLike(v) {
  return !!v && typeof v === 'object' && v.isTexture === true;
}

/* ════════════════════════════════════════════════════════════════════════════
   1. 지형 4채널 멀티텍스처 스플래팅 — TerrainSplattingV49
   ════════════════════════════════════════════════════════════════════════════ */
export const TERRAIN_LAYERS = Object.freeze(['gravel', 'grass', 'mud', 'wetSand']);
export const TERRAIN_LAYER_IDS = Object.freeze({ gravel: 0, grass: 1, mud: 2, wetSand: 3 });
export const TERRAIN_CHANNELS = Object.freeze(['r', 'g', 'b', 'a']);
export const TERRAIN_LAYER_META = Object.freeze({
  gravel: Object.freeze({ index: 0, channel: 'r', ko: '돌길(자갈)', tileMeters: 2.2 }),
  grass: Object.freeze({ index: 1, channel: 'g', ko: '잔디', tileMeters: 2.9 }),
  mud: Object.freeze({ index: 2, channel: 'b', ko: '진흙', tileMeters: 2.5 }),
  wetSand: Object.freeze({ index: 3, channel: 'a', ko: '젖은 모래(물가)', tileMeters: 3.4 }),
});
/** 층별 타일 크기(m) — 비정수배(2.2/2.9/2.5/3.4) 자체가 반복을 깬다. */
export const TERRAIN_TILE_METERS = Object.freeze([2.2, 2.9, 2.5, 3.4]);
/** 샘플러 수: albedo 4 + normal 4 + roughness 4 + splat 1 = 13 (WebGL2 최소 보장 16 이내). */
export const TERRAIN_SAMPLER_COUNT = 13;
export const TERRAIN_MAX_SAMPLERS = 16;
/** 층별 기본 틴트 [r,g,b] + 높이 바이어스(알파) — 높이 샤프닝에서 층 우선순위를 만든다. */
export const TERRAIN_DEFAULT_TINTS = Object.freeze({
  gravel: Object.freeze([1.00, 0.98, 0.95, 0.10]),
  grass: Object.freeze([0.86, 0.95, 0.82, 0.04]),
  mud: Object.freeze([0.92, 0.88, 0.84, 0.00]),
  wetSand: Object.freeze([0.98, 0.93, 0.84, -0.04]),
});
export const TERRAIN_HASH = Object.freeze({ r: 0, g: 1, b: 2, a: 3 });

export const TERRAIN_OPTION_RANGES = Object.freeze({
  splatSize: Object.freeze({ min: 4, max: 1024, def: 48 }),
  splatSharp: Object.freeze({ min: 0.5, max: 6, def: 1.5 }),
  heightSharp: Object.freeze({ min: 0, max: 20, def: 8 }),
  tileScale: Object.freeze({ min: 0.25, max: 4, def: 1 }),
  nrmScale: Object.freeze({ min: 0, max: 2, def: 1 }),
  antiTile: Object.freeze({ bool: true, def: true }),
  antiStrength: Object.freeze({ min: 0, max: 1, def: 0.6 }),
  waterY: Object.freeze({ min: -10000, max: 10000, def: -1000 }),
  shoreBand: Object.freeze({ min: 0.02, max: 8, def: 0.9 }),
  wetness: Object.freeze({ min: 0, max: 1, def: 1 }),
  anisotropy: Object.freeze({ min: 1, max: 8, int: true, def: 4 }),
  ownsTextures: Object.freeze({ bool: true, def: false }),
});
const TERRAIN_ALLOWED_KEYS = Object.freeze({
  layers: true, splatMap: true, splatData: true, splatOffset: true, tints: true, name: true,
  splatSize: true, splatSharp: true, heightSharp: true, tileScale: true, nrmScale: true,
  antiTile: true, antiStrength: true, waterY: true, shoreBand: true, wetness: true,
  anisotropy: true, ownsTextures: true,
});

/* ── GLSL 조각 (r147 MeshStandardMaterial 청크 치환 — 토큰은 테스트가 검사) ── */
export const TERRAIN_SHADER_SOURCES = Object.freeze({
  vertexPars: 'varying vec3 vV49World;',
  vertexInject: 'vV49World = (modelMatrix * vec4(transformed, 1.0)).xyz;',
  fragmentPars: [
    'uniform sampler2D uSplatMap;',
    'uniform sampler2D uAlb0; uniform sampler2D uAlb1; uniform sampler2D uAlb2; uniform sampler2D uAlb3;',
    'uniform sampler2D uNrm0; uniform sampler2D uNrm1; uniform sampler2D uNrm2; uniform sampler2D uNrm3;',
    'uniform sampler2D uRgh0; uniform sampler2D uRgh1; uniform sampler2D uRgh2; uniform sampler2D uRgh3;',
    'uniform vec4 uMaskParams;',
    'uniform vec4 uTileSize;',
    'uniform vec4 uTint0; uniform vec4 uTint1; uniform vec4 uTint2; uniform vec4 uTint3;',
    'uniform vec4 uScales;',
    'uniform float uAntiStrength;',
    'uniform vec3 uShore;',
    'uniform vec4 uFallback;',
    'varying vec3 vV49World;',
    'float v49Lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',
    'vec2 v49Rot(vec2 p, vec2 cs) { return vec2(cs.x * p.x - cs.y * p.y, cs.y * p.x + cs.x * p.y); }',
  ].join('\n'),
  mapFragment: [
    'vec2 v49MaskUv = vV49World.xz * uMaskParams.xy + uMaskParams.zw;',
    'vec4 v49Sw = texture2D(uSplatMap, v49MaskUv);',
    'v49Sw = clamp(v49Sw, 0.0, 1.0);',
    'if (v49Sw.r + v49Sw.g + v49Sw.b + v49Sw.a < 1e-4) v49Sw = uFallback;',
    'v49Sw = pow(v49Sw, vec4(uScales.x));',
    'vec2 v49Uv0 = vV49World.xz / uTileSize.x;',
    'vec2 v49Uv1 = vV49World.xz / uTileSize.y;',
    'vec2 v49Uv2 = vV49World.xz / uTileSize.z;',
    'vec2 v49Uv3 = vV49World.xz / uTileSize.w;',
    'vec3 v49A0 = texture2D(uAlb0, v49Uv0).rgb * uTint0.rgb;',
    'vec3 v49A1 = texture2D(uAlb1, v49Uv1).rgb * uTint1.rgb;',
    'vec3 v49A2 = texture2D(uAlb2, v49Uv2).rgb * uTint2.rgb;',
    'vec3 v49A3 = texture2D(uAlb3, v49Uv3).rgb * uTint3.rgb;',
    'if (uScales.w > 0.5) {',
    '  vec3 v49B0 = texture2D(uAlb0, v49Rot(v49Uv0, vec2(0.80, 0.60)) * 0.87 + vec2(0.13, 0.07)).rgb * uTint0.rgb;',
    '  vec3 v49B1 = texture2D(uAlb1, v49Rot(v49Uv1, vec2(0.60, -0.80)) * 0.89 + vec2(0.31, 0.17)).rgb * uTint1.rgb;',
    '  vec3 v49B2 = texture2D(uAlb2, v49Rot(v49Uv2, vec2(-0.80, 0.60)) * 0.85 + vec2(0.53, 0.41)).rgb * uTint2.rgb;',
    '  vec3 v49B3 = texture2D(uAlb3, v49Rot(v49Uv3, vec2(-0.60, -0.80)) * 0.91 + vec2(0.71, 0.29)).rgb * uTint3.rgb;',
    '  v49A0 = mix(v49A0, v49B0, uAntiStrength);',
    '  v49A1 = mix(v49A1, v49B1, uAntiStrength);',
    '  v49A2 = mix(v49A2, v49B2, uAntiStrength);',
    '  v49A3 = mix(v49A3, v49B3, uAntiStrength);',
    '}',
    'float v49H0 = v49Lum(v49A0) + uTint0.a;',
    'float v49H1 = v49Lum(v49A1) + uTint1.a;',
    'float v49H2 = v49Lum(v49A2) + uTint2.a;',
    'float v49H3 = v49Lum(v49A3) + uTint3.a;',
    'vec4 v49W = v49Sw;',
    'if (uScales.y > 0.001) {',
    '  float v49Hm = max(max(v49H0, v49H1), max(v49H2, v49H3));',
    '  v49W *= exp2((vec4(v49H0, v49H1, v49H2, v49H3) - vec4(v49Hm)) * uScales.y);',
    '  v49W = max(v49W, v49Sw * 0.02);',
    '}',
    'float v49Ws = max(v49W.r + v49W.g + v49W.b + v49W.a, 1e-5);',
    'vec4 v49Bl = v49W / v49Ws;',
    'vec3 v49Albedo = v49A0 * v49Bl.r + v49A1 * v49Bl.g + v49A2 * v49Bl.b + v49A3 * v49Bl.a;',
    'vec2 v49NrmXY = (texture2D(uNrm0, v49Uv0).xy * 2.0 - 1.0) * v49Bl.r',
    '  + (texture2D(uNrm1, v49Uv1).xy * 2.0 - 1.0) * v49Bl.g',
    '  + (texture2D(uNrm2, v49Uv2).xy * 2.0 - 1.0) * v49Bl.b',
    '  + (texture2D(uNrm3, v49Uv3).xy * 2.0 - 1.0) * v49Bl.a;',
    'float v49Rough = texture2D(uRgh0, v49Uv0).g * v49Bl.r + texture2D(uRgh1, v49Uv1).g * v49Bl.g',
    '  + texture2D(uRgh2, v49Uv2).g * v49Bl.b + texture2D(uRgh3, v49Uv3).g * v49Bl.a;',
    'float v49Wet = uShore.z * (1.0 - smoothstep(uShore.x, uShore.x + max(uShore.y, 0.001), vV49World.y));',
    'v49Albedo *= mix(1.0, 0.55, v49Wet);',
    'v49Rough *= mix(1.0, 0.38, v49Wet);',
    'diffuseColor.rgb *= v49Albedo;',
  ].join('\n'),
  roughnessFragment: 'float roughnessFactor = roughness * clamp(v49Rough, 0.02, 1.0);',
  normalFragment: [
    'vec3 v49WorldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);',
    'v49WorldN = normalize(v49WorldN + vec3(v49NrmXY.x, 0.0, -v49NrmXY.y) * uScales.z);',
    'normal = normalize((viewMatrix * vec4(v49WorldN, 0.0)).xyz);',
  ].join('\n'),
});
export const TERRAIN_PROGRAM_KEY = 'v49-terrain-splat-1';

/** 스플랫 가중치 순수 함수 — 셰이더 v49W/v49Bl 식과 1:1 (테스트가 토큰과 함께 검증). */
export function sampleSplatWeightsV49(sw, opts, out) {
  const o = opts || {};
  const sharp = isFiniteNum(o.sharp) ? o.sharp : 1.5;
  const heightSharp = isFiniteNum(o.heightSharp) ? o.heightSharp : 0;
  const heights = Array.isArray(o.heights) ? o.heights : null;
  const fb = Array.isArray(o.fallback) ? o.fallback : [0, 1, 0, 0];
  const dst = out && out.length >= 4 ? out : new Float32Array(4);
  const s = [0, 0, 0, 0];
  for (let i = 0; i < 4; i += 1) {
    const v = sw && isFiniteNum(sw[i]) ? clamp(sw[i], 0, 1) : 0;
    s[i] = v;
  }
  let sum = s[0] + s[1] + s[2] + s[3];
  if (sum < 1e-4) {
    for (let i = 0; i < 4; i += 1) s[i] = isFiniteNum(fb[i]) ? Math.max(fb[i], 0) : 0;
    sum = s[0] + s[1] + s[2] + s[3];
    if (sum < 1e-4) { s[1] = 1; sum = 1; }
  }
  const w = [0, 0, 0, 0];
  for (let i = 0; i < 4; i += 1) w[i] = Math.pow(s[i], sharp);
  const base = w.slice();
  if (heightSharp > 0.001 && heights && heights.length >= 4) {
    let hm = -Infinity;
    for (let i = 0; i < 4; i += 1) {
      if (isFiniteNum(heights[i]) && heights[i] > hm) hm = heights[i];
    }
    if (Number.isFinite(hm)) {
      for (let i = 0; i < 4; i += 1) {
        const h = isFiniteNum(heights[i]) ? heights[i] : hm;
        w[i] = Math.max(w[i] * Math.pow(2, (h - hm) * heightSharp), base[i] * 0.02);
      }
    }
  }
  let ws = w[0] + w[1] + w[2] + w[3];
  if (!(ws > 1e-5)) {
    for (let i = 0; i < 4; i += 1) dst[i] = fb[i];
    return dst;
  }
  for (let i = 0; i < 4; i += 1) dst[i] = w[i] / ws;
  return dst;
}

/** 기본 스플랫 데이터 생성 (size×size RGBA Uint8). fill: 층 이름 또는 [r,g,b,a] 0~255. */
export function createSplatDataV49(size, fill) {
  if (!isInt(size) || size < 2 || size > 1024) throw new RangeError('createSplatDataV49: size 2~1024 정수 — ' + size);
  const data = new Uint8Array(size * size * 4);
  let r = 0; let g = 255; let b = 0; let a = 0;
  if (typeof fill === 'string') {
    if (!hasOwn(TERRAIN_LAYER_IDS, fill)) throw new TypeError('createSplatDataV49: 알 수 없는 층 — ' + fill);
    const idx = TERRAIN_LAYER_IDS[fill];
    r = idx === 0 ? 255 : 0; g = idx === 1 ? 255 : 0; b = idx === 2 ? 255 : 0; a = idx === 3 ? 255 : 0;
  } else if (Array.isArray(fill) && fill.length === 4) {
    r = clamp(Math.round(fill[0]), 0, 255); g = clamp(Math.round(fill[1]), 0, 255);
    b = clamp(Math.round(fill[2]), 0, 255); a = clamp(Math.round(fill[3]), 0, 255);
  }
  for (let i = 0; i < size * size; i += 1) {
    const p = i * 4;
    data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = a;
  }
  return { size, data };
}

function splatWorldToPixel(splatData, splatSize, cx, cz, wx, wz) {
  const u = (wx - cx) / splatSize + 0.5;
  const v = (wz - cz) / splatSize + 0.5;
  return [u * splatData.size, v * splatData.size];
}

function writeSplatPixel(data, p, v0, v1, v2, v3) {
  let sum = v0 + v1 + v2 + v3;
  if (!(sum > 1e-6)) { v0 = 0; v1 = 1; v2 = 0; v3 = 0; sum = 1; }
  let b0 = Math.round((v0 / sum) * 255);
  let b1 = Math.round((v1 / sum) * 255);
  let b2 = Math.round((v2 / sum) * 255);
  let b3 = Math.round((v3 / sum) * 255);
  const diff = 255 - (b0 + b1 + b2 + b3);
  if (diff !== 0) {
    if (v1 >= v0 && v1 >= v2 && v1 >= v3) b1 += diff;
    else if (v0 >= v2 && v0 >= v3) b0 += diff;
    else if (v2 >= v3) b2 += diff;
    else b3 += diff;
  }
  data[p] = b0; data[p + 1] = b1; data[p + 2] = b2; data[p + 3] = b3;
}

/**
 * 월드 좌표 원형으로 스플랫을 칠한다(가중치 합 1 유지).
 * o = { x, z, radius, layer, strength=1, splatSize, offsetX=0, offsetZ=0, falloff=0.55 }
 */
export function paintSplatDiskV49(splatData, o) {
  if (!splatData || !splatData.data || !isInt(splatData.size)) return 0;
  const sp = o || {};
  const layer = typeof sp.layer === 'string' ? TERRAIN_LAYER_IDS[sp.layer] : sp.layer;
  if (!isInt(layer) || layer < 0 || layer > 3) return 0;
  if (!isFiniteNum(sp.x) || !isFiniteNum(sp.z) || !isFiniteNum(sp.radius) || !(sp.radius > 0)) return 0;
  if (!isFiniteNum(sp.splatSize) || !(sp.splatSize > 0)) return 0;
  const strength = isFiniteNum(sp.strength) ? clamp(sp.strength, 0, 1) : 1;
  const falloff = isFiniteNum(sp.falloff) ? clamp(sp.falloff, 0.01, 0.99) : 0.55;
  const cx = isFiniteNum(sp.offsetX) ? sp.offsetX : 0;
  const cz = isFiniteNum(sp.offsetZ) ? sp.offsetZ : 0;
  const size = splatData.size;
  const data = splatData.data;
  const [pcx, pcz] = splatWorldToPixel(splatData, sp.splatSize, cx, cz, sp.x, sp.z);
  const pr = (sp.radius / sp.splatSize) * size;
  const x0 = Math.max(0, Math.floor(pcx - pr));
  const x1 = Math.min(size - 1, Math.ceil(pcx + pr));
  const z0 = Math.max(0, Math.floor(pcz - pr));
  const z1 = Math.min(size - 1, Math.ceil(pcz + pr));
  let count = 0;
  for (let pz = z0; pz <= z1; pz += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const dx = px + 0.5 - pcx;
      const dz = pz + 0.5 - pcz;
      const d = Math.hypot(dx, dz);
      if (d > pr) continue;
      const t = smoothstep(pr, pr * falloff, d);
      const k = clamp(strength * t, 0, 1);
      if (k <= 0) continue;
      const p = (pz * size + px) * 4;
      const v = [data[p] / 255, data[p + 1] / 255, data[p + 2] / 255, data[p + 3] / 255];
      const s0 = v[0] + v[1] + v[2] + v[3];
      if (s0 < 1e-4) { v[1] = 1; }
      for (let c = 0; c < 4; c += 1) v[c] *= (1 - k);
      v[layer] += k;
      writeSplatPixel(data, p, v[0], v[1], v[2], v[3]);
      count += 1;
    }
  }
  return count;
}

/** 폴리라인([x,z] 점 배열)을 따라 원형 스탬프를 찍는다 — 돌길·진흙 길 저작용. */
export function paintSplatPathV49(splatData, points, o) {
  if (!splatData || !Array.isArray(points) || points.length === 0) return 0;
  const sp = o || {};
  if (!isFiniteNum(sp.radius) || !(sp.radius > 0)) return 0;
  const step = Math.max(sp.radius * (isFiniteNum(sp.spacing) ? sp.spacing : 0.35), 1e-3);
  let painted = 0;
  if (points.length === 1) {
    return paintSplatDiskV49(splatData, Object.assign({}, sp, { x: points[0][0], z: points[0][1] }));
  }
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]; const b = points[i + 1];
    if (!Array.isArray(a) || !Array.isArray(b) || !isFiniteNum(a[0]) || !isFiniteNum(a[1]) || !isFiniteNum(b[0]) || !isFiniteNum(b[1])) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k <= n; k += 1) {
      const t = k / n;
      painted += paintSplatDiskV49(splatData, Object.assign({}, sp, { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t }));
    }
  }
  return painted;
}

/** 픽셀 합이 0 인 곳을 fill 층으로 채우고, 모든 픽셀 합을 정확히 255 로 맞춘다. */
export function normalizeSplatDataV49(splatData, fill) {
  if (!splatData || !splatData.data) return 0;
  const fi = typeof fill === 'string' && hasOwn(TERRAIN_LAYER_IDS, fill) ? TERRAIN_LAYER_IDS[fill] : 1;
  const size = splatData.size;
  const data = splatData.data;
  let fixed = 0;
  for (let i = 0; i < size * size; i += 1) {
    const p = i * 4;
    const sum = data[p] + data[p + 1] + data[p + 2] + data[p + 3];
    if (sum === 0) {
      data[p] = fi === 0 ? 255 : 0; data[p + 1] = fi === 1 ? 255 : 0; data[p + 2] = fi === 2 ? 255 : 0; data[p + 3] = fi === 3 ? 255 : 0;
      fixed += 1;
    } else if (sum !== 255) {
      const vals = [data[p], data[p + 1], data[p + 2], data[p + 3]];
      writeSplatPixel(data, p, vals[0], vals[1], vals[2], vals[3]);
      fixed += 1;
    }
  }
  return fixed;
}

/** CPU 스플랫 데이터 → THREE.DataTexture (RGBA, Linear, ClampToEdge). */
export function createSplatTextureV49(THREE, splatData) {
  requireTHREE(THREE, ['DataTexture'], 'createSplatTextureV49');
  if (!splatData || !splatData.data || !isInt(splatData.size)) throw new TypeError('createSplatTextureV49: splatData 가 필요합니다');
  const tex = new THREE.DataTexture(splatData.data, splatData.size, splatData.size, THREE.RGBAFormat);
  tex.name = 'v49_splat_map';
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}
export function updateSplatTextureV49(tex, splatData) {
  if (!isTextureLike(tex) || !splatData || !splatData.data || !tex.image) return false;
  tex.image.data = splatData.data;
  tex.needsUpdate = true;
  return true;
}

/** CPU 스플랫 가중치 (월드 XZ 빌리니어 + 선택적 샤프닝) — handle.sampleWeights 가 사용. */
export function sampleSplatDataAtV49(splatData, splatSize, cx, cz, wx, wz, opts, out) {
  const dst = out && out.length >= 4 ? out : new Float32Array(4);
  if (!splatData || !splatData.data) { dst[0] = 0; dst[1] = 1; dst[2] = 0; dst[3] = 0; return dst; }
  const size = splatData.size;
  const data = splatData.data;
  let fu = ((wx - cx) / splatSize + 0.5) * size - 0.5;
  let fv = ((wz - cz) / splatSize + 0.5) * size - 0.5;
  if (fu < 0 || fv < 0 || fu > size - 1 || fv > size - 1) {
    // 맵 밖은 가장자리 픽셀로 클램프 (ClampToEdgeWrapping 미러)
    fu = clamp(fu, 0, size - 1);
    fv = clamp(fv, 0, size - 1);
  }
  const x0 = Math.floor(fu); const z0 = Math.floor(fv);
  const x1 = Math.min(size - 1, x0 + 1); const z1 = Math.min(size - 1, z0 + 1);
  const tx = fu - x0; const tz = fv - z0;
  const sw = [0, 0, 0, 0];
  for (let c = 0; c < 4; c += 1) {
    const v00 = data[(z0 * size + x0) * 4 + c];
    const v10 = data[(z0 * size + x1) * 4 + c];
    const v01 = data[(z1 * size + x0) * 4 + c];
    const v11 = data[(z1 * size + x1) * 4 + c];
    const top = v00 + (v10 - v00) * tx;
    const bot = v01 + (v11 - v01) * tx;
    sw[c] = (top + (bot - top) * tz) / 255;
  }
  return sampleSplatWeightsV49(sw, opts, dst);
}

function makeSolidTexV49(THREE, rgba, name) {
  const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat);
  t.name = name;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export function createTerrainSplattingV49(THREE, opts) {
  requireTHREE(THREE, ['MeshStandardMaterial', 'DataTexture', 'Vector3', 'Vector4'], 'createTerrainSplattingV49');
  const label = 'createTerrainSplattingV49';
  const o = checkKeys(opts, TERRAIN_ALLOWED_KEYS, label);
  const R = TERRAIN_OPTION_RANGES;
  const splatSize = numOpt(o, 'splatSize', R.splatSize, label);
  const splatSharp = numOpt(o, 'splatSharp', R.splatSharp, label);
  const heightSharp = numOpt(o, 'heightSharp', R.heightSharp, label);
  const tileScale = numOpt(o, 'tileScale', R.tileScale, label);
  const nrmScale = numOpt(o, 'nrmScale', R.nrmScale, label);
  const antiTile = boolOpt(o, 'antiTile', R.antiTile, label);
  const antiStrength = numOpt(o, 'antiStrength', R.antiStrength, label);
  const waterY = numOpt(o, 'waterY', R.waterY, label);
  const shoreBand = numOpt(o, 'shoreBand', R.shoreBand, label);
  const wetness = numOpt(o, 'wetness', R.wetness, label);
  const anisotropy = numOpt(o, 'anisotropy', R.anisotropy, label);
  const ownsTextures = boolOpt(o, 'ownsTextures', R.ownsTextures, label);
  const splatOffset = vec2Opt(o, 'splatOffset', [0, 0], label, { min: -10000, max: 10000 });
  const offsetX = splatOffset[0]; const offsetZ = splatOffset[1];
  const name = typeof o.name === 'string' && o.name ? o.name : 'v49_terrain_splat';

  // tints (층별 [r,g,b] + 높이 바이어스)
  const tints = [];
  for (let i = 0; i < 4; i += 1) tints.push(TERRAIN_DEFAULT_TINTS[TERRAIN_LAYERS[i]].slice());
  if (hasOwn(o, 'tints') && o.tints !== undefined) {
    if (!isPlainObject(o.tints)) throw new TypeError(label + '.tints: 객체여야 합니다');
    for (const k of Object.keys(o.tints)) {
      if (!hasOwn(TERRAIN_LAYER_IDS, k)) throw new TypeError(label + '.tints: 알 수 없는 층 — ' + k);
      const v = o.tints[k];
      if (!Array.isArray(v) || (v.length !== 3 && v.length !== 4) || !v.every(isFiniteNum)) throw new TypeError(label + '.tints.' + k + ': 숫자 배열이어야 합니다');
      const idx = TERRAIN_LAYER_IDS[k];
      for (let c = 0; c < v.length; c += 1) {
        if (v[c] < -2 || v[c] > 4) throw new RangeError(label + '.tints.' + k + ': 범위 밖');
        tints[idx][c] = v[c];
      }
    }
  }

  // 폴백 텍스처(내부 소유) — albedo 흰색 · normal (0.5,0.5,1) · roughness 1 · splat 잔디
  const fallback = {
    albedo: makeSolidTexV49(THREE, [255, 255, 255, 255], 'v49_fb_albedo'),
    normal: makeSolidTexV49(THREE, [128, 128, 255, 255], 'v49_fb_normal'),
    roughness: makeSolidTexV49(THREE, [255, 255, 255, 255], 'v49_fb_rough'),
    splat: makeSolidTexV49(THREE, [0, 255, 0, 255], 'v49_fb_splat'),
  };

  const uniforms = {
    uSplatMap: { value: fallback.splat },
    uAlb0: { value: fallback.albedo }, uAlb1: { value: fallback.albedo }, uAlb2: { value: fallback.albedo }, uAlb3: { value: fallback.albedo },
    uNrm0: { value: fallback.normal }, uNrm1: { value: fallback.normal }, uNrm2: { value: fallback.normal }, uNrm3: { value: fallback.normal },
    uRgh0: { value: fallback.roughness }, uRgh1: { value: fallback.roughness }, uRgh2: { value: fallback.roughness }, uRgh3: { value: fallback.roughness },
    uMaskParams: { value: new THREE.Vector4(1 / splatSize, 1 / splatSize, 0.5 - offsetX / splatSize, 0.5 - offsetZ / splatSize) },
    uTileSize: { value: new THREE.Vector4(TERRAIN_TILE_METERS[0] * tileScale, TERRAIN_TILE_METERS[1] * tileScale, TERRAIN_TILE_METERS[2] * tileScale, TERRAIN_TILE_METERS[3] * tileScale) },
    uTint0: { value: new THREE.Vector4(tints[0][0], tints[0][1], tints[0][2], tints[0][3]) },
    uTint1: { value: new THREE.Vector4(tints[1][0], tints[1][1], tints[1][2], tints[1][3]) },
    uTint2: { value: new THREE.Vector4(tints[2][0], tints[2][1], tints[2][2], tints[2][3]) },
    uTint3: { value: new THREE.Vector4(tints[3][0], tints[3][1], tints[3][2], tints[3][3]) },
    uScales: { value: new THREE.Vector4(splatSharp, heightSharp, nrmScale, antiTile ? 1 : 0) },
    uAntiStrength: { value: antiStrength },
    uShore: { value: new THREE.Vector3(waterY, shoreBand, wetness) },
    uFallback: { value: new THREE.Vector4(0, 1, 0, 0) },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1.0, metalness: 0.0, name,
  });
  material.customProgramCacheKey = () => TERRAIN_PROGRAM_KEY;

  let compiled = false;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + TERRAIN_SHADER_SOURCES.vertexPars)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + TERRAIN_SHADER_SOURCES.vertexInject);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TERRAIN_SHADER_SOURCES.fragmentPars)
      .replace('#include <map_fragment>', TERRAIN_SHADER_SOURCES.mapFragment)
      .replace('#include <roughnessmap_fragment>', TERRAIN_SHADER_SOURCES.roughnessFragment)
      .replace('#include <normal_fragment_maps>', TERRAIN_SHADER_SOURCES.normalFragment);
    compiled = true;
  };

  const layerTex = {
    gravel: { albedo: null, normal: null, roughness: null },
    grass: { albedo: null, normal: null, roughness: null },
    mud: { albedo: null, normal: null, roughness: null },
    wetSand: { albedo: null, normal: null, roughness: null },
  };
  let splatTexture = null;
  let splatTextureOwned = false;
  let splatDataRef = null;
  let ownedCount = 0;
  let paintedTotal = 0;
  let report = null;
  let disposed = false;

  function configureTex(tex, isAlbedo) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (typeof THREE.sRGBEncoding === 'number' && isAlbedo) tex.encoding = THREE.sRGBEncoding;
    if (anisotropy > 1) tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
  }

  function setLayerTextures(layer, set) {
    if (disposed) return false;
    if (typeof layer !== 'string' || !hasOwn(TERRAIN_LAYER_IDS, layer)) return false;
    if (set === null || set === undefined) {
      // 전체 초기화 → 폴백
      const idx = TERRAIN_LAYER_IDS[layer];
      layerTex[layer].albedo = null; layerTex[layer].normal = null; layerTex[layer].roughness = null;
      uniforms['uAlb' + idx].value = fallback.albedo;
      uniforms['uNrm' + idx].value = fallback.normal;
      uniforms['uRgh' + idx].value = fallback.roughness;
      return true;
    }
    if (!isPlainObject(set)) return false;
    for (const k of Object.keys(set)) {
      if (k !== 'albedo' && k !== 'normal' && k !== 'roughness') return false;
      const v = set[k];
      if (v !== null && v !== undefined && !isTextureLike(v)) return false;
    }
    const idx = TERRAIN_LAYER_IDS[layer];
    const keys = ['albedo', 'normal', 'roughness'];
    const uniPrefix = { albedo: 'uAlb', normal: 'uNrm', roughness: 'uRgh' };
    for (const k of keys) {
      if (!hasOwn(set, k) || set[k] === undefined) continue;
      const tex = set[k];
      layerTex[layer][k] = tex || null;
      if (tex) {
        configureTex(tex, k === 'albedo');
        uniforms[uniPrefix[k] + idx].value = tex;
      } else {
        uniforms[uniPrefix[k] + idx].value = fallback[k];
      }
    }
    return true;
  }

  function setSplatMap(texture) {
    if (disposed) return false;
    if (texture === null || texture === undefined) {
      splatTexture = null;
      uniforms.uSplatMap.value = fallback.splat;
      return true;
    }
    if (!isTextureLike(texture)) return false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    splatTexture = texture;
    splatTextureOwned = false;
    uniforms.uSplatMap.value = texture;
    return true;
  }

  function setSplatData(splatData) {
    if (disposed) return false;
    if (!splatData || !splatData.data || !isInt(splatData.size)) return false;
    if (!splatTexture) {
      splatTexture = createSplatTextureV49(THREE, splatData);
      splatTextureOwned = true;
    } else {
      updateSplatTextureV49(splatTexture, splatData);
    }
    splatDataRef = splatData;
    uniforms.uSplatMap.value = splatTexture;
    return true;
  }

  function paintDisk(sp) {
    if (disposed || !splatDataRef) return 0;
    const oo = Object.assign({ splatSize, offsetX, offsetZ }, sp);
    const n = paintSplatDiskV49(splatDataRef, oo);
    paintedTotal += n;
    if (n > 0 && splatTexture) updateSplatTextureV49(splatTexture, splatDataRef);
    return n;
  }
  function paintPath(points, sp) {
    if (disposed || !splatDataRef) return 0;
    const oo = Object.assign({ splatSize, offsetX, offsetZ }, sp);
    const n = paintSplatPathV49(splatDataRef, points, oo);
    paintedTotal += n;
    if (n > 0 && splatTexture) updateSplatTextureV49(splatTexture, splatDataRef);
    return n;
  }
  function sampleWeights(wx, wz, out) {
    const opts = { sharp: splatSharp, heightSharp: 0, fallback: [0, 1, 0, 0] };
    if (!splatDataRef) {
      const dst = out && out.length >= 4 ? out : new Float32Array(4);
      dst[0] = 0; dst[1] = 1; dst[2] = 0; dst[3] = 0;
      return dst;
    }
    return sampleSplatDataAtV49(splatDataRef, splatSize, offsetX, offsetZ, wx, wz, opts, out);
  }
  function setShore(nWaterY, nBand, nWetness) {
    if (disposed) return false;
    if (!isFiniteNum(nWaterY) || !isFiniteNum(nBand) || !isFiniteNum(nWetness)) return false;
    if (nBand < 0.02 || nBand > 8 || nWetness < 0 || nWetness > 1) return false;
    uniforms.uShore.value.set(nWaterY, nBand, nWetness);
    return true;
  }
  function setWeightsSharp(nSharp, nHeightSharp, nNrmScale) {
    if (disposed) return false;
    if (!isFiniteNum(nSharp) || !isFiniteNum(nHeightSharp) || !isFiniteNum(nNrmScale)) return false;
    if (nSharp < 0.5 || nSharp > 6 || nHeightSharp < 0 || nHeightSharp > 20 || nNrmScale < 0 || nNrmScale > 2) return false;
    uniforms.uScales.value.set(nSharp, nHeightSharp, nNrmScale, antiTile ? 1 : 0);
    return true;
  }
  function stats() {
    let bound = 0;
    for (const l of TERRAIN_LAYERS) for (const k of ['albedo', 'normal', 'roughness']) if (layerTex[l][k]) bound += 1;
    return {
      layers: 4, samplers: TERRAIN_SAMPLER_COUNT, boundLayerTextures: bound, hasSplatMap: !!splatTexture,
      splatSize, splatSharp, heightSharp, tileScale, nrmScale, antiTile, antiStrength, anisotropy,
      waterY: uniforms.uShore.value.x, shoreBand: uniforms.uShore.value.y, wetness: uniforms.uShore.value.z,
      paintedTotal, drawCalls: 1, compiled,
    };
  }
  function zeroUniforms() {
    uniforms.uSplatMap.value = null;
    for (let i = 0; i < 4; i += 1) {
      uniforms['uAlb' + i].value = null; uniforms['uNrm' + i].value = null; uniforms['uRgh' + i].value = null;
    }
    uniforms.uMaskParams.value.set(0, 0, 0, 0);
    uniforms.uTileSize.value.set(0, 0, 0, 0);
    uniforms.uTint0.value.set(0, 0, 0, 0); uniforms.uTint1.value.set(0, 0, 0, 0);
    uniforms.uTint2.value.set(0, 0, 0, 0); uniforms.uTint3.value.set(0, 0, 0, 0);
    uniforms.uScales.value.set(0, 0, 0, 0);
    uniforms.uAntiStrength.value = 0;
    uniforms.uShore.value.set(0, 0, 0);
    uniforms.uFallback.value.set(0, 0, 0, 0);
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    if (typeof material.dispose === 'function') material.dispose();
    for (const k of Object.keys(fallback)) if (fallback[k] && typeof fallback[k].dispose === 'function') fallback[k].dispose();
    if (ownsTextures) {
      for (const l of TERRAIN_LAYERS) {
        for (const k of ['albedo', 'normal', 'roughness']) {
          const t = layerTex[l][k];
          if (t && typeof t.dispose === 'function') { t.dispose(); ownedCount += 1; }
          layerTex[l][k] = null;
        }
      }
      if (splatTexture && typeof splatTexture.dispose === 'function') { splatTexture.dispose(); ownedCount += 1; }
      splatTexture = null;
      splatTextureOwned = false;
    } else if (splatTextureOwned && splatTexture && typeof splatTexture.dispose === 'function') {
      splatTexture.dispose(); ownedCount += 1;
      splatTexture = null;
      splatTextureOwned = false;
    }
    splatDataRef = null;
    zeroUniforms();
    report = Object.freeze({
      module: MODULE_ID, kind: 'terrain_splatting', disposed: true, material: true,
      samplers: TERRAIN_SAMPLER_COUNT, fallbackTexturesDisposed: true, ownedTexturesDisposed: ownedCount,
      uniformsZero: true, secondIdentical: true, isDisposed: true,
    });
    return report;
  }

  // 초기 텍스처/스플랫 적용 (옵션)
  if (hasOwn(o, 'layers') && o.layers !== undefined) {
    if (!isPlainObject(o.layers)) throw new TypeError(label + '.layers: 객체여야 합니다');
    for (const k of Object.keys(o.layers)) {
      if (!hasOwn(TERRAIN_LAYER_IDS, k)) throw new TypeError(label + '.layers: 알 수 없는 층 — ' + k);
      const set = o.layers[k];
      if (!isPlainObject(set)) throw new TypeError(label + '.layers.' + k + ': 객체여야 합니다');
      for (const kk of Object.keys(set)) {
        if (kk !== 'albedo' && kk !== 'normal' && kk !== 'roughness') throw new TypeError(label + '.layers.' + k + ': 알 수 없는 키 — ' + kk);
        if (set[kk] !== null && set[kk] !== undefined && !isTextureLike(set[kk])) throw new TypeError(label + '.layers.' + k + '.' + kk + ': Texture 가 아닙니다');
      }
    }
    for (const k of Object.keys(o.layers)) setLayerTextures(k, o.layers[k]);
  }
  if (hasOwn(o, 'splatMap') && o.splatMap !== undefined && o.splatMap !== null) {
    if (!isTextureLike(o.splatMap)) throw new TypeError(label + '.splatMap: Texture 가 아닙니다');
    setSplatMap(o.splatMap);
  }
  if (hasOwn(o, 'splatData') && o.splatData !== undefined && o.splatData !== null) {
    if (!o.splatData.data || !isInt(o.splatData.size)) throw new TypeError(label + '.splatData: createSplatDataV49 결과여야 합니다');
    setSplatData(o.splatData);
  }

  return {
    material, uniforms, name,
    setLayerTextures, setSplatMap, setSplatData, setShore, setWeightsSharp,
    paintDisk, paintPath, sampleWeights, stats, dispose,
    getSplatTexture: () => splatTexture,
    getSplatData: () => splatDataRef,
    getLayerTextures: () => layerTex,
    isCompiled: () => compiled,
    isDisposed: () => report !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. 동적 포인트 라이트 풀 — DynamicLightPoolV49
   ════════════════════════════════════════════════════════════════════════════ */
export const LIGHT_POOL_MAX = 8;
export const LIGHT_KINDS = Object.freeze(['torch', 'fireball', 'spell', 'bossZone']);
export const LIGHT_KIND_PRESETS = Object.freeze({
  torch: Object.freeze({ color: 0xffa24a, intensity: 2.6, distance: 10, decay: 2, flickerAmount: 0.22, flickerSpeed: 9.0, kindWeight: 1.0, maxRange: 22, fadeIn: 0.18, fadeOut: 0.30 }),
  fireball: Object.freeze({ color: 0xff7a2a, intensity: 4.2, distance: 9, decay: 2, flickerAmount: 0.32, flickerSpeed: 16.0, kindWeight: 1.35, maxRange: 20, fadeIn: 0.06, fadeOut: 0.16 }),
  spell: Object.freeze({ color: 0x7ab8ff, intensity: 3.6, distance: 9, decay: 2, flickerAmount: 0.06, flickerSpeed: 12.0, kindWeight: 1.25, maxRange: 20, fadeIn: 0.08, fadeOut: 0.20 }),
  bossZone: Object.freeze({ color: 0xc03cff, intensity: 3.0, distance: 8, decay: 2, flickerAmount: 0.12, flickerSpeed: 2.4, kindWeight: 1.6, maxRange: 24, fadeIn: 0.25, fadeOut: 0.45 }),
});

export const LIGHT_POOL_OPTION_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 1, max: LIGHT_POOL_MAX, int: true, def: LIGHT_POOL_MAX }),
  maxSources: Object.freeze({ min: 8, max: 256, int: true, def: 128 }),
  falloffRef: Object.freeze({ min: 1, max: 12, def: 4 }),
  maxRange: Object.freeze({ min: 6, max: 80, def: 24 }),
  maxDt: Object.freeze({ min: 0.016, max: 0.5, def: 0.1 }),
});
const LIGHT_POOL_ALLOWED_KEYS = Object.freeze({
  parent: true, capacity: true, maxSources: true, falloffRef: true, maxRange: true, maxDt: true, name: true,
});

/** 거리 기반 소스 우선순위 — maxRange 컷(0.78·maxRange부터 감쇠) × 종류 가중 × 강도 / (1 + (d/ref)²). */
export function lightPriorityV49(dist, intensity, kindWeight, maxRange, falloffRef) {
  if (!isFiniteNum(dist) || dist < 0 || !isFiniteNum(intensity) || intensity <= 0) return 0;
  if (!isFiniteNum(kindWeight) || kindWeight <= 0 || !isFiniteNum(maxRange) || maxRange <= 0) return 0;
  if (dist >= maxRange) return 0;
  const ref = isFiniteNum(falloffRef) && falloffRef > 0 ? falloffRef : 4;
  const rangeFade = smoothstep(maxRange, maxRange * 0.78, dist);
  const x = dist / ref;
  return (rangeFade * kindWeight * intensity) / (1 + x * x);
}

/** 결정론 불꽃 플리커 — 다중 사인 3중 합, 결과 [1-amount, 1+amount]. */
export function sampleFlickerV49(t, seed, amount) {
  if (!isFiniteNum(t)) return 1;
  const a = clamp(isFiniteNum(amount) ? amount : 0, 0, 1);
  if (a === 0) return 1;
  const s = ((seed >>> 0) % 4096) / 4096;
  const ph = s * TAU;
  const w = 0.55 * Math.sin(t + ph) + 0.30 * Math.sin(t * 2.17 + ph * 1.7 + 1.3) + 0.15 * Math.sin(t * 4.61 + ph * 0.6 + 4.1);
  return 1 + a * clamp(w, -1, 1);
}

const LIGHT_SOURCE_KEYS = Object.freeze({
  kind: true, x: true, y: true, z: true, position: true, color: true, intensity: true, distance: true,
  decay: true, flicker: true, maxRange: true, priorityWeight: true, seed: true, flickerAmount: true,
});

/** 런타임 소스 규격 정규화 — 실패 시 null (예외 없음, fail-closed). */
export function normalizeLightSourceSpecV49(id, spec, falloffRef) {
  if (!((typeof id === 'string' && id.length > 0) || isFiniteNum(id))) return null;
  if (!isPlainObject(spec)) return null;
  for (const k of Object.keys(spec)) if (!hasOwn(LIGHT_SOURCE_KEYS, k)) return null;
  const kind = spec.kind === undefined ? 'torch' : spec.kind;
  if (typeof kind !== 'string' || !hasOwn(LIGHT_KIND_PRESETS, kind)) return null;
  const preset = LIGHT_KIND_PRESETS[kind];
  let x; let y; let z;
  if (spec.position !== undefined) {
    const p = spec.position;
    const arr = Array.isArray(p) ? p : (isVec3Like(p) ? [p.x, p.y, p.z] : null);
    if (!arr || arr.length !== 3 || !arr.every(isFiniteNum)) return null;
    x = arr[0]; y = arr[1]; z = arr[2];
  } else {
    if (!isFiniteNum(spec.x) || !isFiniteNum(spec.y) || !isFiniteNum(spec.z)) return null;
    x = spec.x; y = spec.y; z = spec.z;
  }
  const range = (v, def, lo, hi) => (v === undefined ? def : (isFiniteNum(v) && v >= lo && v <= hi ? v : NaN));
  const intensity = range(spec.intensity, preset.intensity, 0, 100);
  const distance = range(spec.distance, preset.distance, 0.1, 100);
  const decay = range(spec.decay, preset.decay, 0, 4);
  const maxRange = range(spec.maxRange, preset.maxRange, 1, 200);
  const priorityWeight = range(spec.priorityWeight, preset.kindWeight, 0.05, 8);
  const flickerAmount = range(spec.flickerAmount, preset.flickerAmount, 0, 1);
  if (![intensity, distance, decay, maxRange, priorityWeight, flickerAmount].every(Number.isFinite)) return null;
  if (spec.flicker !== undefined && typeof spec.flicker !== 'boolean') return null;
  let color = spec.color === undefined ? preset.color : spec.color;
  if (!isInt(color) || color < 0 || color > 0xffffff) return null;
  let seed = spec.seed === undefined ? (hashStringV49(String(id)) >>> 0) : spec.seed;
  if (!isInt(seed) || seed < 0 || seed > 4294967295) return null;
  return {
    id, kind, x, y, z, color, intensity, distance, decay,
    flicker: spec.flicker === undefined ? true : spec.flicker,
    flickerAmount, flickerSpeed: preset.flickerSpeed,
    maxRange, priorityWeight, seed, falloffRef,
    fadeIn: preset.fadeIn, fadeOut: preset.fadeOut,
  };
}

function hashStringV49(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createDynamicLightPoolV49(THREE, opts) {
  requireTHREE(THREE, ['PointLight', 'Color'], 'createDynamicLightPoolV49');
  const label = 'createDynamicLightPoolV49';
  const o = checkKeys(opts, LIGHT_POOL_ALLOWED_KEYS, label);
  const R = LIGHT_POOL_OPTION_RANGES;
  const capacity = numOpt(o, 'capacity', R.capacity, label);
  const maxSources = numOpt(o, 'maxSources', R.maxSources, label);
  const falloffRef = numOpt(o, 'falloffRef', R.falloffRef, label);
  const defaultMaxRange = numOpt(o, 'maxRange', R.maxRange, label);
  const maxDt = numOpt(o, 'maxDt', R.maxDt, label);
  const parent = parentOpt(o, 'parent', label);
  const name = typeof o.name === 'string' && o.name ? o.name : 'v49_light_pool';

  // 고정 슬롯 생성 — 생성 시 1회만. 이후 절대 추가/제거하지 않는다(셰이더 NUM_POINT_LIGHTS 고정).
  const slots = [];
  for (let i = 0; i < capacity; i += 1) {
    const light = new THREE.PointLight(0xffffff, 0, 10, 2);
    light.name = name + '_slot' + i;
    light.castShadow = false;
    light.visible = true; // intensity 0 이어도 가시 유지 → 라이트 카운트 불변 = 셰이더 재컴파일 0
    if (parent) parent.add(light);
    slots.push({ index: i, light, state: 'idle', weight: 0, source: null, pending: null, intensity: 0 });
  }

  const sources = new Map();
  const desired = new Array(capacity).fill(null);
  let time = 0;
  let frames = 0;
  let swaps = 0;
  let assignments = 0;
  let report = null;
  let disposed = false;

  function setSource(id, spec) {
    if (disposed) return false;
    const norm = normalizeLightSourceSpecV49(id, spec, falloffRef);
    if (!norm) return false;
    if (!sources.has(id) && sources.size >= maxSources) return false;
    let rec = sources.get(id);
    if (!rec) {
      rec = { id, kind: norm.kind, x: 0, y: 0, z: 0, color: new THREE.Color(0xffffff), colorHex: 0, intensity: 0,
        distance: 0, decay: 0, flicker: true, flickerAmount: 0, flickerSpeed: 1, maxRange: 0, priorityWeight: 0,
        seed: 0, phase: 0, fadeIn: 0, fadeOut: 0, priority: 0, dist: 0 };
      sources.set(id, rec);
    }
    rec.kind = norm.kind;
    rec.x = norm.x; rec.y = norm.y; rec.z = norm.z;
    rec.colorHex = norm.color;
    rec.color.setHex(norm.color);
    rec.intensity = norm.intensity;
    rec.distance = norm.distance;
    rec.decay = norm.decay;
    rec.flicker = norm.flicker;
    rec.flickerAmount = norm.flickerAmount;
    rec.flickerSpeed = norm.flickerSpeed;
    rec.maxRange = Math.min(norm.maxRange, defaultMaxRange);
    rec.priorityWeight = norm.priorityWeight;
    rec.seed = norm.seed;
    rec.phase = ((norm.seed >>> 0) % 1024) / 1024 * TAU;
    rec.fadeIn = norm.fadeIn;
    rec.fadeOut = norm.fadeOut;
    return true;
  }
  function removeSource(id) {
    if (disposed) return false;
    return sources.delete(id);
  }
  function clearSources() {
    if (disposed) return false;
    sources.clear();
    return true;
  }

  function update(dt, focus) {
    if (disposed) return;
    let step = isFiniteNum(dt) ? dt : 0;
    if (step < 0) step = 0;
    if (step > maxDt) step = maxDt;
    time += step;
    frames += 1;
    let fx = 0; let fy = 0; let fz = 0;
    if (isVec3Like(focus)) { fx = focus.x; fy = focus.y; fz = focus.z; }
    else if (Array.isArray(focus) && focus.length === 3 && focus.every(isFiniteNum)) { fx = focus[0]; fy = focus[1]; fz = focus[2]; }

    // 1) 우선순위 갱신
    for (const rec of sources.values()) {
      const dx = rec.x - fx; const dy = rec.y - fy; const dz = rec.z - fz;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      rec.dist = d;
      rec.priority = lightPriorityV49(d, rec.intensity, rec.priorityWeight, rec.maxRange, falloffRef);
    }
    // 2) 상위 capacity 선택 (고정 배열 · 삽입 정렬 · 할당 0)
    let nDesired = 0;
    for (const rec of sources.values()) {
      const pr = rec.priority;
      if (!(pr > 0)) continue;
      if (nDesired < capacity) {
        let j = nDesired;
        while (j > 0 && desired[j - 1].priority < pr) { desired[j] = desired[j - 1]; j -= 1; }
        desired[j] = rec;
        nDesired += 1;
      } else if (pr > desired[capacity - 1].priority) {
        let j = capacity - 1;
        while (j > 0 && desired[j - 1].priority < pr) { desired[j] = desired[j - 1]; j -= 1; }
        desired[j] = rec;
      }
    }
    for (let i = nDesired; i < capacity; i += 1) desired[i] = null;

    const isDesired = (rec) => {
      for (let i = 0; i < nDesired; i += 1) if (desired[i] === rec) return true;
      return false;
    };

    // 3) 대기 정리 + 담당 소스 유지 여부 반영
    for (let i = 0; i < capacity; i += 1) {
      const s = slots[i];
      if (s.pending && !isDesired(s.pending)) s.pending = null;
      if (s.source) {
        const want = isDesired(s.source);
        if (s.state === 'on' || s.state === 'in') { if (!want) s.state = 'out'; }
        else if (s.state === 'out') { if (want && !s.pending) s.state = 'in'; }
      }
    }
    // 4) 아직 슬롯이 없는 상위 소스 배정
    for (let i = 0; i < nDesired; i += 1) {
      const d = desired[i];
      let held = false;
      for (let k = 0; k < capacity; k += 1) {
        if (slots[k].source === d || slots[k].pending === d) { held = true; break; }
      }
      if (held) continue;
      let target = null;
      for (let k = 0; k < capacity; k += 1) {
        const s = slots[k];
        if (s.pending) continue;
        if (s.state === 'idle' || (s.state === 'out' && s.weight <= 0)) { target = s; break; }
      }
      if (target) {
        target.source = d; target.pending = null; target.state = 'in';
        if (target.weight < 0) target.weight = 0;
        assignments += 1;
        continue;
      }
      for (let k = 0; k < capacity; k += 1) {
        const s = slots[k];
        if (!s.pending && s.state === 'out') { s.pending = d; break; }
      }
    }
    // 5) 가중치 진행 + 교체
    for (let i = 0; i < capacity; i += 1) {
      const s = slots[i];
      switch (s.state) {
        case 'in': {
          const fi = s.source && s.source.fadeIn > 0 ? s.source.fadeIn : 0.12;
          s.weight += step / fi;
          if (s.weight >= 1) { s.weight = 1; s.state = 'on'; }
          break;
        }
        case 'on': s.weight = 1; break;
        case 'out': {
          const fo = s.source && s.source.fadeOut > 0 ? s.source.fadeOut : 0.25;
          s.weight -= step / fo;
          if (s.weight <= 0) {
            s.weight = 0;
            if (s.pending) { s.source = s.pending; s.pending = null; s.state = 'in'; swaps += 1; assignments += 1; }
            else { s.source = null; s.state = 'idle'; }
          }
          break;
        }
        case 'idle': {
          if (s.pending) { s.source = s.pending; s.pending = null; s.state = 'in'; assignments += 1; }
          break;
        }
        default: break;
      }
    }
    // 6) 라이트 반영 (고정 슬롯 · 가시 상태 불변)
    for (let i = 0; i < capacity; i += 1) {
      const s = slots[i];
      const light = s.light;
      light.visible = true;
      const src = s.source;
      if (src && s.weight > 0) {
        light.position.set(src.x, src.y, src.z);
        light.color.setHex(src.colorHex);
        light.distance = src.distance;
        light.decay = src.decay;
        let f = 1;
        if (src.flicker && src.flickerAmount > 0) f = sampleFlickerV49(time * src.flickerSpeed + src.phase, src.seed, src.flickerAmount);
        light.intensity = src.intensity * s.weight * f;
        s.intensity = light.intensity;
      } else {
        light.position.set(fx, fy, fz);
        light.intensity = 0;
        s.intensity = 0;
      }
    }
  }

  function getState() {
    const slotStates = [];
    let active = 0; let on = 0; let fading = 0; let totalIntensity = 0;
    for (let i = 0; i < capacity; i += 1) {
      const s = slots[i];
      if (s.source && s.weight > 0) active += 1;
      if (s.state === 'on') on += 1;
      if (s.state === 'in' || s.state === 'out') fading += 1;
      totalIntensity += s.intensity;
      slotStates.push({
        index: i, state: s.state, weight: Math.round(s.weight * 10000) / 10000,
        sourceId: s.source ? s.source.id : null, pendingId: s.pending ? s.pending.id : null,
        intensity: Math.round(s.intensity * 10000) / 10000,
      });
    }
    return {
      capacity, time, frames, sources: sources.size, desiredCount: desired.filter(Boolean).length,
      activeSlots: active, onSlots: on, fadingSlots: fading, totalIntensity,
      swaps, assignments, parentAttachedCount: parent ? parent.children.filter((c) => c.isLight).length : 0,
      slots: slotStates,
    };
  }

  function stats() {
    let active = 0; let totalIntensity = 0;
    for (let i = 0; i < capacity; i += 1) {
      if (slots[i].source && slots[i].weight > 0) active += 1;
      totalIntensity += slots[i].intensity;
    }
    return {
      capacity, time, frames, sources: sources.size, activeSlots: active, swaps, assignments,
      totalIntensity: Math.round(totalIntensity * 10000) / 10000, lightCount: capacity, drawCalls: 0,
    };
  }

  function dispose() {
    if (report) return report;
    disposed = true;
    let removed = 0;
    for (let i = 0; i < capacity; i += 1) {
      const s = slots[i];
      s.light.intensity = 0;
      s.light.visible = false;
      s.source = null; s.pending = null; s.state = 'idle'; s.weight = 0; s.intensity = 0;
      if (parent && s.light.parent === parent) { parent.remove(s.light); removed += 1; }
    }
    sources.clear();
    for (let i = 0; i < capacity; i += 1) desired[i] = null;
    report = Object.freeze({
      module: MODULE_ID, kind: 'light_pool', disposed: true, capacity, lights: capacity,
      removedFromParent: removed === capacity, parentDetached: slots.every((s) => s.light.parent === null),
      intensityZero: slots.every((s) => s.light.intensity === 0), lightHidden: slots.every((s) => s.light.visible === false),
      sourcesCleared: sources.size === 0, secondIdentical: true, isDisposed: true,
    });
    return report;
  }

  return {
    capacity, name, slots, sources,
    setSource, removeSource, clearSources, update, getState, stats, dispose,
    getTime: () => time,
    getLights: () => slots.map((s) => s.light),
    isDisposed: () => report !== null,
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   3. 스킨드 천/망토·소매 물리 — SkinnedClothChainV49
   ════════════════════════════════════════════════════════════════════════════ */
export const CLOTH_MIN_SEGMENTS = 3;
export const CLOTH_MAX_SEGMENTS = 5;
export const CLOTH_GRAVITY = -9.81;
export const CLOTH_BONE_PREFIX = 'v49_cloth_';
export const CLOTH_BONE_AXIS = Object.freeze([0, -1, 0]);

export const CLOTH_PRESETS = Object.freeze({
  heroCape: Object.freeze({
    segments: 4, segmentLength: 0.17, stiffness: 16, damping: 3.4, gravityScale: 1.0, windScale: 1.0,
    maxBackAngle: 78, maxForwardAngle: 16, maxSideAngle: 52,
    bodyRadius: 0.24, capsuleTop: 0.05, capsuleBottom: -0.95,
    anchorOffset: Object.freeze([0, 0, 0]), restLocalDir: Object.freeze([0, -1, -0.14]),
    widthTop: 0.44, widthBottom: 0.66, bulge: 0.05, across: 6,
    color: 0x7d1a1a, roughness: 0.86, metalness: 0.02, opacity: 1.0, iterations: 2, seed: 0xca9e01,
  }),
  goddessTrain: Object.freeze({
    segments: 5, segmentLength: 0.22, stiffness: 7.5, damping: 2.3, gravityScale: 0.55, windScale: 1.5,
    maxBackAngle: 85, maxForwardAngle: 12, maxSideAngle: 66,
    bodyRadius: 0.26, capsuleTop: 0.05, capsuleBottom: -1.0,
    anchorOffset: Object.freeze([0, 0, 0]), restLocalDir: Object.freeze([0, -1, -0.22]),
    widthTop: 0.52, widthBottom: 1.22, bulge: 0.04, across: 8,
    color: 0xf1e6d2, roughness: 0.6, metalness: 0.05, opacity: 0.94, iterations: 2, seed: 0x6d00a1,
  }),
  sheerSleeve: Object.freeze({
    segments: 3, segmentLength: 0.12, stiffness: 24, damping: 4.2, gravityScale: 0.8, windScale: 0.9,
    maxBackAngle: 65, maxForwardAngle: 32, maxSideAngle: 58,
    bodyRadius: 0.06, capsuleTop: 0.04, capsuleBottom: -0.01,
    anchorOffset: Object.freeze([0, 0, 0]), restLocalDir: Object.freeze([0, -1, 0]),
    widthTop: 0.16, widthBottom: 0.27, bulge: 0.0, across: 4,
    color: 0xbfd6ee, roughness: 0.5, metalness: 0.0, opacity: 0.52, iterations: 2, seed: 0x51eeae,
  }),
});

export const CLOTH_OPTION_RANGES = Object.freeze({
  segments: Object.freeze({ min: CLOTH_MIN_SEGMENTS, max: CLOTH_MAX_SEGMENTS, int: true, def: 4 }),
  segmentLength: Object.freeze({ min: 0.04, max: 0.5, def: 0.17 }),
  stiffness: Object.freeze({ min: 1, max: 120, def: 16 }),
  damping: Object.freeze({ min: 0.2, max: 16, def: 3.4 }),
  gravityScale: Object.freeze({ min: 0, max: 2, def: 1 }),
  windScale: Object.freeze({ min: 0, max: 3, def: 1 }),
  maxBackAngle: Object.freeze({ min: 5, max: 88, def: 78 }),
  maxForwardAngle: Object.freeze({ min: 0, max: 80, def: 16 }),
  maxSideAngle: Object.freeze({ min: 0, max: 88, def: 52 }),
  bodyRadius: Object.freeze({ min: 0, max: 1.5, def: 0.24 }),
  capsuleTop: Object.freeze({ min: -0.5, max: 1.5, def: 0.05 }),
  capsuleBottom: Object.freeze({ min: -3, max: 0.5, def: -0.95 }),
  iterations: Object.freeze({ min: 1, max: 4, int: true, def: 2 }),
  maxDt: Object.freeze({ min: 0.016, max: 0.25, def: 0.1 }),
  maxAnchorStep: Object.freeze({ min: 0.25, max: 6, def: 1.5 }),
  seed: Object.freeze({ min: 0, max: 4294967295, int: true, def: 0xca9e01 }),
  across: Object.freeze({ min: 2, max: 16, int: true, def: 6 }),
});
const CLOTH_ALLOWED_KEYS = Object.freeze({
  anchor: true, preset: true, name: true, groundY: true, wind: true,
  segments: true, segmentLength: true, stiffness: true, damping: true, gravityScale: true, windScale: true,
  maxBackAngle: true, maxForwardAngle: true, maxSideAngle: true, bodyRadius: true, capsuleTop: true,
  capsuleBottom: true, anchorOffset: true, restLocalDir: true, iterations: true, maxDt: true,
  maxAnchorStep: true, seed: true,
});

/** 쿼터니언으로 벡터 회전 — out 에 기록(할당 0). */
export function rotateByQuatV49(x, y, z, qx, qy, qz, qw, out) {
  // v' = q * v * q^-1
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
  out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
  out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
  return out;
}

/** 결정론 돌풍 — 0~1 (평균 0.5 부근). */
export function sampleWindGustV49(t, seed) {
  if (!isFiniteNum(t)) return 0.5;
  const s = ((seed >>> 0) % 2048) / 2048;
  const ph = s * TAU;
  const g = 0.5 + 0.32 * Math.sin(t * 0.83 + ph) + 0.18 * Math.sin(t * 2.11 + ph * 2.3 + 0.7);
  return clamp(g, 0, 1);
}

/**
 * 앵커 로컬 방향 콘 클램프 — 뒤(maxBack)·앞(maxForward)·측면(maxSide) 각도(도) 밖으로 나가면 되돌린다.
 * out[0..2] 에 단위 벡터 기록. 반환값: { clamped:boolean, pitchDeg, rollDeg }.
 */
export function clampClothDirectionV49(nx, ny, nz, maxBackDeg, maxForwardDeg, maxSideDeg, out) {
  let len = Math.sqrt(nx * nx + ny * ny + nz * nz);
  let x = nx; let y = ny; let z = nz;
  if (!(len > 1e-8)) { x = 0; y = -1; z = 0; len = 1; }
  x /= len; y /= len; z /= len;
  const maxBack = maxBackDeg * DEG2RAD;
  const maxForward = maxForwardDeg * DEG2RAD;
  const maxSide = maxSideDeg * DEG2RAD;
  let clamped = false;
  // 정확 회전 사영 3회 교대 — 앞/뒤(YZ 평면 X축 회전) ↔ 측면(XY 평면 Z축 회전) 교차 구속
  for (let it = 0; it < 3; it += 1) {
    const p = Math.atan2(z, -y); // 뒤(-Z) = 음수, 앞(+Z) = 양수
    let c = p;
    if (p > maxForward) c = maxForward; else if (p < -maxBack) c = -maxBack;
    if (Math.abs(c - p) > 1e-12) {
      clamped = true;
      const d = c - p; const cd = Math.cos(d); const sd = Math.sin(d);
      const ny2 = y * cd + z * sd;
      const nz2 = -y * sd + z * cd;
      y = ny2; z = nz2;
    }
    const r = Math.atan2(x, -y); // 좌우(+X/-X)
    let cr = r;
    if (r > maxSide) cr = maxSide; else if (r < -maxSide) cr = -maxSide;
    if (Math.abs(cr - r) > 1e-12) {
      clamped = true;
      const d = cr - r; const cd = Math.cos(d); const sd = Math.sin(d);
      const nx2 = x * cd - y * sd;
      const ny2 = x * sd + y * cd;
      x = nx2; y = ny2;
    }
  }
  // 재정규화 (수치 오차 보정)
  const l2 = Math.sqrt(x * x + y * y + z * z) || 1;
  x /= l2; y /= l2; z /= l2;
  const dst = out && out.length >= 3 ? out : new Float32Array(3);
  dst[0] = x; dst[1] = y; dst[2] = z;
  dst.clamped = clamped;
  if (typeof dst === 'object') {
    dst.pitchDeg = Math.atan2(z, -y) / DEG2RAD;
    dst.rollDeg = Math.atan2(x, -y) / DEG2RAD;
  }
  return dst;
}

/** 천 시뮬레이션 상태(순수 JS · THREE 비의존) 생성. */
export function createClothSimV49(params) {
  const p = params || {};
  const n = isInt(p.segments) ? p.segments : 4;
  const L = isFiniteNum(p.segmentLength) ? p.segmentLength : 0.17;
  const restDir = Array.isArray(p.restLocalDir) ? p.restLocalDir : [0, -1, 0];
  let rl = Math.sqrt(restDir[0] * restDir[0] + restDir[1] * restDir[1] + restDir[2] * restDir[2]);
  if (!(rl > 1e-8)) rl = 1;
  const seed = isInt(p.seed) ? (p.seed >>> 0) : 0xca9e01;
  const sim = {
    segments: n, length: L,
    stiffness: isFiniteNum(p.stiffness) ? p.stiffness : 16,
    damping: isFiniteNum(p.damping) ? p.damping : 3.4,
    gravityScale: isFiniteNum(p.gravityScale) ? p.gravityScale : 1,
    windScale: isFiniteNum(p.windScale) ? p.windScale : 1,
    maxBack: isFiniteNum(p.maxBackAngle) ? p.maxBackAngle : 78,
    maxForward: isFiniteNum(p.maxForwardAngle) ? p.maxForwardAngle : 16,
    maxSide: isFiniteNum(p.maxSideAngle) ? p.maxSideAngle : 52,
    bodyRadius: isFiniteNum(p.bodyRadius) ? p.bodyRadius : 0.24,
    capsuleTop: isFiniteNum(p.capsuleTop) ? p.capsuleTop : 0.05,
    capsuleBottom: isFiniteNum(p.capsuleBottom) ? p.capsuleBottom : -0.95,
    iterations: isInt(p.iterations) ? p.iterations : 2,
    maxDt: isFiniteNum(p.maxDt) ? p.maxDt : 0.1,
    maxAnchorStep: isFiniteNum(p.maxAnchorStep) ? p.maxAnchorStep : 1.5,
    seed,
    seedPhase: ((seed % 2048) / 2048) * 6.0,
    restLocal: new Float32Array([restDir[0] / rl, restDir[1] / rl, restDir[2] / rl]),
    wind: new Float32Array([0, 0, 0]),
    time: 0,
    initialized: false,
    pos: new Float32Array((n + 1) * 3),   // [0..2] = 앵커 관절(고정), [3..] = 입자
    prev: new Float32Array((n + 1) * 3),
    lastJoint: new Float32Array(3),
    stats: {
      steps: 0, resets: 0, clamped: 0, capsuleHits: 0, groundHits: 0,
      maxDeviationDeg: 0, deviationDeg: 0, speed: 0, tipLagDeg: 0,
    },
  };
  return sim;
}

export function resetClothSimV49(sim, jx, jy, jz, qx, qy, qz, qw) {
  const n = sim.segments; const L = sim.length;
  sim.pos[0] = jx; sim.pos[1] = jy; sim.pos[2] = jz;
  sim.prev[0] = jx; sim.prev[1] = jy; sim.prev[2] = jz;
  const restW = [0, 0, 0];
  rotateByQuatV49(sim.restLocal[0], sim.restLocal[1], sim.restLocal[2], qx, qy, qz, qw, restW);
  for (let i = 1; i <= n; i += 1) {
    const p = i * 3; const q = (i - 1) * 3;
    sim.pos[p] = sim.pos[q] + restW[0] * L;
    sim.pos[p + 1] = sim.pos[q + 1] + restW[1] * L;
    sim.pos[p + 2] = sim.pos[q + 2] + restW[2] * L;
    sim.prev[p] = sim.pos[p]; sim.prev[p + 1] = sim.pos[p + 1]; sim.prev[p + 2] = sim.pos[p + 2];
  }
  sim.lastJoint[0] = jx; sim.lastJoint[1] = jy; sim.lastJoint[2] = jz;
  sim.initialized = true;
  sim.stats.resets += 1;
  return sim;
}

/**
 * 진자 물리 1스텝 (순수 JS · 할당 0).
 * m = { jx, jy, jz, qx, qy, qz, qw, groundY(또는 NaN), windX?, windY?, windZ?, gustScale?, anchorVx?, anchorVy?, anchorVz? }
 */
export function stepClothSimV49(sim, dt, m) {
  if (!(dt > 0)) return sim.stats;
  const step = Math.min(dt, sim.maxDt);
  sim.time += step;
  const n = sim.segments; const L = sim.length;
  const P = sim.pos; const Q = sim.prev;
  const jx = m.jx; const jy = m.jy; const jz = m.jz;
  const qx = m.qx; const qy = m.qy; const qz = m.qz; const qw = m.qw;
  const iqx = -qx; const iqy = -qy; const iqz = -qz;

  // 앵커 속도(제공되지 않으면 관절 이동으로 계산)
  const djx = jx - sim.lastJoint[0]; const djy = jy - sim.lastJoint[1]; const djz = jz - sim.lastJoint[2];
  const stepLen = Math.sqrt(djx * djx + djy * djy + djz * djz);
  if (!sim.initialized || stepLen > sim.maxAnchorStep) {
    resetClothSimV49(sim, jx, jy, jz, qx, qy, qz, qw);
    sim.lastJoint[0] = jx; sim.lastJoint[1] = jy; sim.lastJoint[2] = jz;
    sim.stats.steps += 1;
    recomputeClothStats(sim, qx, qy, qz, qw);
    return sim.stats;
  }
  let avx; let avy; let avz;
  if (isFiniteNum(m.anchorVx) && isFiniteNum(m.anchorVy) && isFiniteNum(m.anchorVz)) {
    avx = m.anchorVx; avy = m.anchorVy; avz = m.anchorVz;
  } else {
    avx = djx / step; avy = djy / step; avz = djz / step;
  }
  const speed = Math.sqrt(avx * avx + avy * avy + avz * avz);
  sim.lastJoint[0] = jx; sim.lastJoint[1] = jy; sim.lastJoint[2] = jz;
  P[0] = jx; P[1] = jy; P[2] = jz;

  // 복원(정지) 방향 월드
  const restW = [0, 0, 0];
  rotateByQuatV49(sim.restLocal[0], sim.restLocal[1], sim.restLocal[2], qx, qy, qz, qw, restW);
  const rx = restW[0]; const ry = restW[1]; const rz = restW[2];

  // 바람 (돌풍 배수 0.6~1.4배)
  const gust = sampleWindGustV49(sim.time + sim.seedPhase, sim.seed);
  const gScale = isFiniteNum(m.gustScale) ? m.gustScale : 1;
  const wf = sim.windScale * (0.6 + 0.8 * gust) * gScale;
  const bwX = isFiniteNum(m.windX) ? m.windX : sim.wind[0];
  const bwY = isFiniteNum(m.windY) ? m.windY : sim.wind[1];
  const bwZ = isFiniteNum(m.windZ) ? m.windZ : sim.wind[2];
  const wdx = bwX * wf; const wdy = bwY * wf; const wdz = bwZ * wf;

  const damp = Math.exp(-sim.damping * step);
  const k = sim.stiffness;
  const gY = CLOTH_GRAVITY * sim.gravityScale;
  const dt2 = step * step;

  // 1) Verlet 적분 + 복원 스프링
  for (let i = 1; i <= n; i += 1) {
    const p = i * 3; const par = p - 3;
    const px = P[p]; const py = P[p + 1]; const pz = P[p + 2];
    const vx = (px - Q[p]) * damp;
    const vy = (py - Q[p + 1]) * damp;
    const vz = (pz - Q[p + 2]) * damp;
    Q[p] = px; Q[p + 1] = py; Q[p + 2] = pz;
    const tx = P[par] + rx * L - px;
    const ty = P[par + 1] + ry * L - py;
    const tz = P[par + 2] + rz * L - pz;
    const ax = tx * k + wdx;
    const ay = ty * k + wdy + gY;
    const az = tz * k + wdz;
    P[p] = px + vx + ax * dt2;
    P[p + 1] = py + vy + ay * dt2;
    P[p + 2] = pz + vz + az * dt2;
  }

  // 2) 구속 반복 (길이 → 콘 클램프 → 캡슐 → 지면) + 마지막 길이·콘 고정 패스
  const groundY = isFiniteNum(m.groundY) ? m.groundY : NaN;
  const R = sim.bodyRadius;
  const cTop = sim.capsuleTop; const cBot = sim.capsuleBottom;
  // 캡슐 축은 앵커 원점(ax,ay,az) 을 지나는 앵커 로컬 Y 축 (미제공 시 관절 기준)
  const ax0 = isFiniteNum(m.ax) ? m.ax : jx; const ay0 = isFiniteNum(m.ay) ? m.ay : jy; const az0 = isFiniteNum(m.az) ? m.az : jz;
  const tmpOut = [0, 0, 0];
  let clampedNow = 0;
  let capsuleNow = 0;
  let groundNow = 0;
  for (let it = 0; it <= sim.iterations; it += 1) {
    const doBody = it < sim.iterations;
    for (let i = 1; i <= n; i += 1) {
      const p = i * 3; const par = p - 3;
      let dx = P[p] - P[par]; let dy = P[p + 1] - P[par + 1]; let dz = P[p + 2] - P[par + 2];
      let len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (!(len > 1e-8)) { dx = rx; dy = ry; dz = rz; len = 1; }
      dx /= len; dy /= len; dz /= len;
      // 로컬 방향으로 콘 클램프
      const local = [0, 0, 0];
      rotateByQuatV49(dx, dy, dz, iqx, iqy, iqz, qw, local);
      const c = clampClothDirectionV49(local[0], local[1], local[2], sim.maxBack, sim.maxForward, sim.maxSide, tmpOut);
      if (c.clamped) {
        clampedNow += 1;
        rotateByQuatV49(tmpOut[0], tmpOut[1], tmpOut[2], qx, qy, qz, qw, local);
        dx = local[0]; dy = local[1]; dz = local[2];
      }
      P[p] = P[par] + dx * L;
      P[p + 1] = P[par + 1] + dy * L;
      P[p + 2] = P[par + 2] + dz * L;

      // 몸통 캡슐 푸시아웃 (앵커 로컬 Y 축 캡슐 — 양끝 반구 포함 3D 최근접점)
      if (doBody && R > 0) {
        const rel = [0, 0, 0];
        rotateByQuatV49(P[p] - ax0, P[p + 1] - ay0, P[p + 2] - az0, iqx, iqy, iqz, qw, rel);
        let lx = rel[0]; let ly = rel[1]; let lz = rel[2];
        const yc = ly < cBot ? cBot : (ly > cTop ? cTop : ly);
        // 축 위 최근접점은 로컬 (0, yc, 0) — 거리 벡터 (lx, ly - yc, lz)
        const ox = lx; const oy = ly - yc; const oz = lz;
        const rad = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (rad < R) {
          let nx; let ny; let nz;
          if (rad > 1e-5) { nx = ox / rad; ny = oy / rad; nz = oz / rad; }
          else { nx = 0; ny = 0; nz = -1; }
          const rr = R + 0.005;
          const px2 = nx * rr; const py2 = yc + ny * rr; const pz2 = nz * rr;
          const back = [0, 0, 0];
          rotateByQuatV49(px2, py2, pz2, qx, qy, qz, qw, back);
          P[p] = ax0 + back[0]; P[p + 1] = ay0 + back[1]; P[p + 2] = az0 + back[2];
          capsuleNow += 1;
        }
      }
      // 지면 클램프
      if (groundY === groundY && P[p + 1] < groundY + 0.02) {
        P[p + 1] = groundY + 0.02;
        groundNow += 1;
      }
    }
  }

  const st = sim.stats;
  st.steps += 1;
  st.clamped += clampedNow;
  st.capsuleHits += capsuleNow;
  st.groundHits += groundNow;
  st.speed = speed;
  recomputeClothStats(sim, qx, qy, qz, qw);
  return st;
}

function recomputeClothStats(sim, qx, qy, qz, qw) {
  const n = sim.segments; const P = sim.pos;
  const restW = [0, 0, 0];
  rotateByQuatV49(sim.restLocal[0], sim.restLocal[1], sim.restLocal[2], qx, qy, qz, qw, restW);
  // 마지막 세그먼트 방향 vs 정지 방향 각도
  const p = n * 3; const q = (n - 1) * 3;
  let dx = P[p] - P[q]; let dy = P[p + 1] - P[q + 1]; let dz = P[p + 2] - P[q + 2];
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len > 1e-8) { dx /= len; dy /= len; dz /= len; } else { dx = restW[0]; dy = restW[1]; dz = restW[2]; }
  const dot = clamp(dx * restW[0] + dy * restW[1] + dz * restW[2], -1, 1);
  const dev = Math.acos(dot) / DEG2RAD;
  sim.stats.deviationDeg = dev;
  if (dev > sim.stats.maxDeviationDeg) sim.stats.maxDeviationDeg = dev;
  // 팁 지연: 마지막 입자가 정지 방향선에서 앵커 반대(진행 반대) 방향으로 벗어난 각도는 deviation 으로 갈음
  sim.stats.tipLagDeg = dev;
}

function normalizeClothOptions(opts, label) {
  const o = checkKeys(opts, CLOTH_ALLOWED_KEYS, label);
  const anchor = o.anchor;
  if (!anchor || typeof anchor !== 'object' || typeof anchor.add !== 'function' || typeof anchor.remove !== 'function') {
    throw new TypeError(label + '.anchor: THREE.Object3D/Bone 이 필요합니다');
  }
  let presetName = 'heroCape';
  let base = CLOTH_PRESETS.heroCape;
  if (hasOwn(o, 'preset') && o.preset !== undefined) {
    if (typeof o.preset !== 'string' || !hasOwn(CLOTH_PRESETS, o.preset)) throw new TypeError(label + '.preset: 알 수 없는 프리셋 — ' + o.preset);
    presetName = o.preset;
    base = CLOTH_PRESETS[o.preset];
  }
  const pick = (key) => {
    if (hasOwn(o, key) && o[key] !== undefined) return o[key];
    if (base[key] !== undefined) return base[key];
    return CLOTH_OPTION_RANGES[key] ? CLOTH_OPTION_RANGES[key].def : undefined;
  };
  const merged = {};
  for (const k of Object.keys(CLOTH_OPTION_RANGES)) merged[k] = pick(k);
  const R = CLOTH_OPTION_RANGES;
  const norm = {};
  for (const k of Object.keys(R)) {
    const spec = R[k];
    const v = merged[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(label + '.' + k + ': 숫자여야 합니다');
    if (spec.int && !Number.isInteger(v)) throw new TypeError(label + '.' + k + ': 정수여야 합니다');
    if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + k + ': 범위 ' + spec.min + '~' + spec.max + ' 밖 — ' + v);
    norm[k] = v;
  }
  if (!(norm.capsuleTop > norm.capsuleBottom)) throw new RangeError(label + ': capsuleTop 은 capsuleBottom 보다 커야 합니다');
  const offSrc = hasOwn(o, 'anchorOffset') && o.anchorOffset !== undefined ? o.anchorOffset : base.anchorOffset;
  const restSrc = hasOwn(o, 'restLocalDir') && o.restLocalDir !== undefined ? o.restLocalDir : base.restLocalDir;
  const span = { min: -10000, max: 10000 };
  const tmpOff = { anchorOffset: offSrc };
  const tmpRest = { restLocalDir: restSrc };
  const anchorOffset = vec3Opt(tmpOff, 'anchorOffset', [0, 0, 0], label, span);
  const restLocalDir = vec3Opt(tmpRest, 'restLocalDir', [0, -1, 0], label, span);
  if (Math.abs(restLocalDir[0]) + Math.abs(restLocalDir[1]) + Math.abs(restLocalDir[2]) < 1e-6) throw new RangeError(label + '.restLocalDir: 0 벡터 불가');
  if (restLocalDir[1] > -0.05) throw new RangeError(label + '.restLocalDir: 아래(-Y) 성분이 필요합니다');
  let groundY = null;
  if (hasOwn(o, 'groundY') && o.groundY !== undefined && o.groundY !== null) {
    if (!isFiniteNum(o.groundY)) throw new TypeError(label + '.groundY: 숫자 또는 null');
    groundY = o.groundY;
  }
  let wind = [0, 0, 0];
  if (hasOwn(o, 'wind') && o.wind !== undefined && o.wind !== null) {
    const w = o.wind;
    const arr = Array.isArray(w) ? w : (isVec3Like(w) ? [w.x, w.y, w.z] : null);
    if (!arr || arr.length !== 3 || !arr.every(isFiniteNum)) throw new TypeError(label + '.wind: [x,y,z] 숫자 3개');
    wind = [arr[0], arr[1], arr[2]];
  }
  const name = typeof o.name === 'string' && o.name ? o.name : presetName;
  const widthTop = isFiniteNum(base.widthTop) ? base.widthTop : 0.44;
  const widthBottom = isFiniteNum(base.widthBottom) ? base.widthBottom : 0.66;
  const bulge = isFiniteNum(base.bulge) ? base.bulge : 0.04;
  const color = isInt(base.color) ? base.color : 0x7d1a1a;
  const roughness = isFiniteNum(base.roughness) ? base.roughness : 0.86;
  const metalness = isFiniteNum(base.metalness) ? base.metalness : 0;
  const opacity = isFiniteNum(base.opacity) ? base.opacity : 1;
  return { o, anchor, norm, anchorOffset, restLocalDir, groundY, wind, name, presetName, base, widthTop, widthBottom, bulge, color, roughness, metalness, opacity };
}

export function createClothChainV49(THREE, opts) {
  requireTHREE(THREE, ['Bone', 'Quaternion'], 'createClothChainV49');
  const label = 'createClothChainV49';
  const cfg = normalizeClothOptions(opts, label);
  const { anchor, norm, anchorOffset, restLocalDir, name } = cfg;

  const bones = [];
  for (let i = 0; i < norm.segments; i += 1) {
    const b = new THREE.Bone();
    b.name = CLOTH_BONE_PREFIX + name + '_' + i;
    if (i === 0) b.position.set(anchorOffset[0], anchorOffset[1], anchorOffset[2]);
    else b.position.set(0, -norm.segmentLength, 0);
    b.userData.v49Cloth = { chain: name, index: i };
    if (i === 0) anchor.add(b); else bones[i - 1].add(b);
    bones.push(b);
  }

  const sim = createClothSimV49({
    segments: norm.segments, segmentLength: norm.segmentLength, stiffness: norm.stiffness, damping: norm.damping,
    gravityScale: norm.gravityScale, windScale: norm.windScale, maxBackAngle: norm.maxBackAngle,
    maxForwardAngle: norm.maxForwardAngle, maxSideAngle: norm.maxSideAngle, bodyRadius: norm.bodyRadius,
    capsuleTop: norm.capsuleTop, capsuleBottom: norm.capsuleBottom, iterations: norm.iterations,
    maxDt: norm.maxDt, maxAnchorStep: norm.maxAnchorStep, seed: norm.seed, restLocalDir,
  });
  sim.wind[0] = cfg.wind[0]; sim.wind[1] = cfg.wind[1]; sim.wind[2] = cfg.wind[2];
  let groundY = cfg.groundY;

  const qA = new THREE.Quaternion();
  const tmpQ = new THREE.Quaternion();
  const tmpQ2 = new THREE.Quaternion();
  const tmpV = { x: 0, y: 0, z: 0 };
  const anchorPos = { x: 0, y: 0, z: 0 };
  const axisV = { x: CLOTH_BONE_AXIS[0], y: CLOTH_BONE_AXIS[1], z: CLOTH_BONE_AXIS[2] };
  let report = null;

  function syncAnchor() {
    anchor.updateWorldMatrix(true, false);
    if (anchor.matrixWorld && typeof anchor.matrixWorld.elements !== 'undefined') {
      const e = anchor.matrixWorld.elements;
      anchorPos.x = e[12]; anchorPos.y = e[13]; anchorPos.z = e[14];
      const x = anchorOffset[0]; const y = anchorOffset[1]; const z = anchorOffset[2];
      tmpV.x = e[0] * x + e[4] * y + e[8] * z + e[12];
      tmpV.y = e[1] * x + e[5] * y + e[9] * z + e[13];
      tmpV.z = e[2] * x + e[6] * y + e[10] * z + e[14];
    } else {
      anchorPos.x = 0; anchorPos.y = 0; anchorPos.z = 0;
      tmpV.x = anchorOffset[0]; tmpV.y = anchorOffset[1]; tmpV.z = anchorOffset[2];
    }
    if (anchor.getWorldQuaternion) anchor.getWorldQuaternion(tmpQ);
    qA.x = tmpQ.x; qA.y = tmpQ.y; qA.z = tmpQ.z; qA.w = tmpQ.w;
    return tmpV;
  }

  function applyBones() {
    const P = sim.pos;
    let px = qA.x; let py = qA.y; let pz = qA.z; let pw = qA.w; // 부모 월드 쿼터니언
    for (let i = 0; i < norm.segments; i += 1) {
      const a = i * 3; const b = (i + 1) * 3;
      let dx = P[b] - P[a]; let dy = P[b + 1] - P[a + 1]; let dz = P[b + 2] - P[a + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len > 1e-8) { dx /= len; dy /= len; dz /= len; } else { dx = 0; dy = -1; dz = 0; }
      quatFromUnitVectors(axisV.x, axisV.y, axisV.z, dx, dy, dz, tmpQ2);
      // local = parent^-1 * world
      const pqx = -px; const pqy = -py; const pqz = -pz;
      const lx = qmulX(pqx, pqy, pqz, pw, tmpQ2); const ly = qmulY(pqx, pqy, pqz, pw, tmpQ2);
      const lz = qmulZ(pqx, pqy, pqz, pw, tmpQ2); const lw = qmulW(pqx, pqy, pqz, pw, tmpQ2);
      bones[i].quaternion.set(lx, ly, lz, lw);
      px = tmpQ2.x; py = tmpQ2.y; pz = tmpQ2.z; pw = tmpQ2.w;
    }
  }

  function reset() {
    if (report) return stats();
    const j = syncAnchor();
    resetClothSimV49(sim, j.x, j.y, j.z, qA.x, qA.y, qA.z, qA.w);
    applyBones();
    anchor.updateWorldMatrix(false, true);
    return stats();
  }

  function update(dt, motion) {
    if (report) return stats();
    if (!isFiniteNum(dt) || dt <= 0) return stats();
    const j = syncAnchor();
    const mo = isPlainObject(motion) ? motion : {};
    const m = {
      jx: j.x, jy: j.y, jz: j.z, qx: qA.x, qy: qA.y, qz: qA.z, qw: qA.w,
      ax: anchorPos.x, ay: anchorPos.y, az: anchorPos.z,
      groundY: groundY === null ? NaN : groundY,
    };
    if (mo.wind !== undefined && mo.wind !== null) {
      const w = mo.wind;
      const arr = Array.isArray(w) ? w : (isVec3Like(w) ? [w.x, w.y, w.z] : null);
      if (arr && arr.length === 3 && arr.every(isFiniteNum)) { m.windX = arr[0]; m.windY = arr[1]; m.windZ = arr[2]; }
    }
    if (isFiniteNum(mo.gustScale)) m.gustScale = mo.gustScale;
    if (mo.velocity !== undefined && mo.velocity !== null) {
      const v = mo.velocity;
      if (isVec3Like(v)) { m.anchorVx = v.x; m.anchorVy = v.y; m.anchorVz = v.z; }
      else if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) { m.anchorVx = v[0]; m.anchorVy = v[1]; m.anchorVz = v[2]; }
    }
    stepClothSimV49(sim, dt, m);
    applyBones();
    // 스킨드 메쉬가 있으면 월드 행렬 갱신은 렌더러가 처리 — 여기서 부모 체인만 갱신
    return stats();
  }

  function getJointsWorld(out) {
    const dst = out && out.length >= sim.pos.length ? out : new Float32Array(sim.pos.length);
    dst.set(sim.pos);
    return dst;
  }
  function setWind(w) {
    if (report) return false;
    if (!Array.isArray(w) || w.length !== 3 || !w.every(isFiniteNum)) return false;
    sim.wind[0] = w[0]; sim.wind[1] = w[1]; sim.wind[2] = w[2];
    return true;
  }
  function setGroundY(y) {
    if (report) return false;
    if (y === null) { groundY = null; return true; }
    if (!isFiniteNum(y)) return false;
    groundY = y;
    return true;
  }
  function stats() {
    return {
      name, preset: cfg.presetName, segments: norm.segments, segmentLength: norm.segmentLength,
      anchorOffset: anchorOffset.slice(), restLocalDir: restLocalDir.slice(),
      maxBackAngle: norm.maxBackAngle, maxForwardAngle: norm.maxForwardAngle, maxSideAngle: norm.maxSideAngle,
      bodyRadius: norm.bodyRadius, capsuleTop: norm.capsuleTop, capsuleBottom: norm.capsuleBottom,
      stiffness: norm.stiffness, damping: norm.damping, gravityScale: norm.gravityScale, windScale: norm.windScale,
      groundY, time: sim.time, steps: sim.stats.steps, resets: sim.stats.resets, clamped: sim.stats.clamped,
      capsuleHits: sim.stats.capsuleHits, groundHits: sim.stats.groundHits,
      deviationDeg: Math.round(sim.stats.deviationDeg * 100) / 100,
      maxDeviationDeg: Math.round(sim.stats.maxDeviationDeg * 100) / 100, speed: sim.stats.speed,
    };
  }
  function dispose() {
    if (report) return report;
    let removed = false;
    if (bones[0] && bones[0].parent === anchor) { anchor.remove(bones[0]); removed = true; }
    for (const b of bones) b.quaternion.set(0, 0, 0, 1);
    report = Object.freeze({
      module: MODULE_ID, kind: 'cloth_chain', disposed: true, name, bones: bones.length,
      removedFromParent: removed, parentDetached: bones[0].parent === null,
      secondIdentical: true, isDisposed: true,
    });
    return report;
  }

  anchor.updateWorldMatrix(true, false);
  reset();

  return {
    name, preset: cfg.presetName, segments: norm.segments, bones, anchor, sim,
    update, reset, getJointsWorld, setWind, setGroundY, stats, dispose,
    getBones: () => bones.slice(),
    getGroundY: () => groundY,
    isDisposed: () => report !== null,
  };
}

/* ── 쿼터니언 유틸 (할당 0) ── */
function quatFromUnitVectors(ax, ay, az, bx, by, bz, out) {
  // (ax,ay,az) → (bx,by,bz) 최단 회전. 둘 다 단위벡터.
  const r = ax * bx + ay * by + az * bz + 1;
  if (r < 1e-6) {
    // 반대 방향 — 직교 축 선택
    let ox = 0; let oy = 1; let oz = 0;
    if (Math.abs(ax) > 0.9) { ox = 1; oy = 0; oz = 0; }
    // cross(a, o) 정규화
    let cx = ay * oz - az * oy; let cy = az * ox - ax * oz; let cz = ax * oy - ay * ox;
    const cl = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1;
    cx /= cl; cy /= cl; cz /= cl;
    out.x = cx; out.y = cy; out.z = cz; out.w = 0;
    return out;
  }
  out.x = ay * bz - az * by;
  out.y = az * bx - ax * bz;
  out.z = ax * by - ay * bx;
  out.w = r;
  const l = Math.sqrt(out.x * out.x + out.y * out.y + out.z * out.z + out.w * out.w) || 1;
  out.x /= l; out.y /= l; out.z /= l; out.w /= l;
  return out;
}
function qmulX(ax, ay, az, aw, b) { return aw * b.x + ax * b.w + ay * b.z - az * b.y; }
function qmulY(ax, ay, az, aw, b) { return aw * b.y - ax * b.z + ay * b.w + az * b.x; }
function qmulZ(ax, ay, az, aw, b) { return aw * b.z + ax * b.y - ay * b.x + az * b.w; }
function qmulW(ax, ay, az, aw, b) { return aw * b.w - ax * b.x - ay * b.y - az * b.z; }

/**
 * 체인 본에 바인딩된 리본 SkinnedMesh 생성 — 현재(리셋) 자세를 바인드 포즈로 굳힌다.
 * opts = { parent, widthTop, widthBottom, across=6, bulge, color, roughness, metalness, opacity, transparent, side:'double'|'front', material?, name? }
 */
export function createSkinnedClothMeshV49(THREE, chain, opts) {
  requireTHREE(THREE, ['SkinnedMesh', 'Skeleton', 'BufferGeometry', 'Float32BufferAttribute', 'Uint16BufferAttribute', 'MeshStandardMaterial', 'Vector3', 'Quaternion'], 'createSkinnedClothMeshV49');
  const label = 'createSkinnedClothMeshV49';
  if (!chain || !Array.isArray(chain.bones) || typeof chain.reset !== 'function' || typeof chain.getJointsWorld !== 'function') {
    throw new TypeError(label + ': createClothChainV49 핸들이 필요합니다');
  }
  const ALLOWED = { parent: true, widthTop: true, widthBottom: true, across: true, bulge: true, color: true,
    roughness: true, metalness: true, opacity: true, transparent: true, side: true, material: true, name: true };
  const o = checkKeys(opts, ALLOWED, label);
  const parent = parentOpt(o, 'parent', label);
  const across = hasOwn(o, 'across') && o.across !== undefined ? o.across : 6;
  if (!isInt(across) || across < 2 || across > 16) throw new RangeError(label + '.across: 2~16 정수');
  const widthTop = hasOwn(o, 'widthTop') && o.widthTop !== undefined ? o.widthTop : 0.44;
  const widthBottom = hasOwn(o, 'widthBottom') && o.widthBottom !== undefined ? o.widthBottom : 0.66;
  const bulge = hasOwn(o, 'bulge') && o.bulge !== undefined ? o.bulge : 0.04;
  for (const [k, v] of [['widthTop', widthTop], ['widthBottom', widthBottom], ['bulge', bulge]]) {
    if (!isFiniteNum(v) || v < 0 || v > 10) throw new RangeError(label + '.' + k + ': 0~10 숫자');
  }
  const color = hasOwn(o, 'color') && o.color !== undefined ? o.color : 0x7d1a1a;
  const roughness = hasOwn(o, 'roughness') && o.roughness !== undefined ? o.roughness : 0.86;
  const metalness = hasOwn(o, 'metalness') && o.metalness !== undefined ? o.metalness : 0.0;
  const opacity = hasOwn(o, 'opacity') && o.opacity !== undefined ? o.opacity : 1.0;
  const transparent = hasOwn(o, 'transparent') && o.transparent !== undefined ? o.transparent : opacity < 1;
  const sideKey = hasOwn(o, 'side') && o.side !== undefined ? o.side : 'double';
  if (sideKey !== 'double' && sideKey !== 'front') throw new TypeError(label + '.side: double | front');
  const name = typeof o.name === 'string' && o.name ? o.name : chain.name + '_mesh';

  // 바인드 포즈로 리셋 후 본 월드 행렬 갱신
  chain.reset();
  const anchor = chain.anchor;
  anchor.updateWorldMatrix(true, true);

  const n = chain.segments;
  const joints = chain.getJointsWorld();
  // 앵커 월드 회전 → 측면(X) · 뒤(-Z) 방향
  const aq = anchor.getWorldQuaternion(new THREE.Quaternion());
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(aq);
  const back = new THREE.Vector3(0, 0, -1).applyQuaternion(aq);

  const rows = n + 1;
  const cols = across + 1;
  const vCount = rows * cols;
  const posArr = new Float32Array(vCount * 3);
  const uvArr = new Float32Array(vCount * 2);
  const skinIdx = new Uint16Array(vCount * 4);
  const skinWt = new Float32Array(vCount * 4);
  for (let r = 0; r < rows; r += 1) {
    const t = r / n;
    const w = widthTop + (widthBottom - widthTop) * t;
    const jx = joints[r * 3]; const jy = joints[r * 3 + 1]; const jz = joints[r * 3 + 2];
    for (let c = 0; c < cols; c += 1) {
      const u = c / across;
      const lat = (u - 0.5) * w;
      const dome = bulge * (1 - Math.pow(2 * u - 1, 2));
      const vi = r * cols + c;
      posArr[vi * 3] = jx + side.x * lat + back.x * dome;
      posArr[vi * 3 + 1] = jy + side.y * lat + back.y * dome;
      posArr[vi * 3 + 2] = jz + side.z * lat + back.z * dome;
      uvArr[vi * 2] = u;
      uvArr[vi * 2 + 1] = 1 - t;
      // 스킨 가중: 행 0 → 본 0, 행 n → 본 n-1, 중간 행 → 인접 두 본 반가중
      const b = vi * 4;
      if (r === 0) { skinIdx[b] = 0; skinWt[b] = 1; }
      else if (r === n) { skinIdx[b] = n - 1; skinWt[b] = 1; }
      else { skinIdx[b] = r - 1; skinWt[b] = 0.5; skinIdx[b + 1] = r; skinWt[b + 1] = 0.5; }
    }
  }
  const idxArr = new Uint16Array((rows - 1) * across * 6);
  let ii = 0;
  for (let r = 0; r < rows - 1; r += 1) {
    for (let c = 0; c < across; c += 1) {
      const a = r * cols + c; const b = a + 1; const d = a + cols; const e = d + 1;
      idxArr[ii] = a; idxArr[ii + 1] = d; idxArr[ii + 2] = b;
      idxArr[ii + 3] = b; idxArr[ii + 4] = d; idxArr[ii + 5] = e;
      ii += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWt, 4));
  geometry.setIndex(new THREE.Uint16BufferAttribute(idxArr, 1));
  geometry.computeVertexNormals();

  let material = o.material || null;
  let ownsMaterial = false;
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color, roughness, metalness, opacity, transparent,
      side: sideKey === 'double' ? THREE.DoubleSide : THREE.FrontSide,
      name: name + '_mat',
    });
    ownsMaterial = true;
  }
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  const skeleton = new THREE.Skeleton(chain.bones);
  if (parent) parent.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(skeleton);

  let report = null;
  function dispose() {
    if (report) return report;
    let removed = false;
    if (mesh.parent) { mesh.parent.remove(mesh); removed = true; }
    if (typeof geometry.dispose === 'function') geometry.dispose();
    if (ownsMaterial && material && typeof material.dispose === 'function') material.dispose();
    if (typeof skeleton.dispose === 'function') skeleton.dispose();
    mesh.visible = false;
    report = Object.freeze({
      module: MODULE_ID, kind: 'cloth_mesh', disposed: true, name, vertices: vCount, bones: n,
      geometry: true, material: true, ownsMaterial, removedFromParent: removed,
      parentDetached: mesh.parent === null, meshHidden: true, secondIdentical: true, isDisposed: true,
    });
    return report;
  }
  return { mesh, geometry, material, skeleton, name, vertices: vCount, dispose, isDisposed: () => report !== null };
}

export default Object.freeze({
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
});
