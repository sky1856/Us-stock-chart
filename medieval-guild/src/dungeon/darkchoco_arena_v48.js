// darkchoco_arena_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「보스 아레나 금빛 마법진 & 타겟 하이라이트 바닥 연출」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 《템빨》 레퍼런스 IMG_3574 · IMG_3573 — 어두운 석판 위 금빛 방사형 마법진 + 회전 룬 링 + 붉은 보스 웨이브 링
//
// 본편(dungeon3d.js · index.html) 무수정 · THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// 외부 텍스처 의존 0(전부 GLSL 절차) · Three.js r147 호환 · 결정론(Math.random 없음) · DOM 없음.
//
//  ■ ① createBossArena(THREE, opts) — 보스 아레나 바닥 마법진 (드로우콜 3 이내)
//    · sigil  : 어두운 석판 위로 퍼지는 금빛 방사형 마법진 — 3중 방사광(장·단·굵은 선),
//               동심원 링 8겹 + 회전 대시 링 2겹 + 12방향 스포크 + 중심 금빛 코어.
//               CircleGeometry(radius, 128) + 절차 GLSL(AdditiveBlending · depthWrite:false).
//    · runes  : 반대 방향으로 회전하는 룬 링 — runeCount 개 셀에 시드 해시 기반 고유 룬 글리프
//               (6획 조합 · 1~3획) + 셀 구분 눈금 + 내외곽 프레임. RingGeometry.
//    · wave   : 붉은 보스 웨이브 링 — 바깥으로 퍼지는 붉은 충격파 밴드 2중 + 외곽 경계 링.
//               페이즈가 오를수록 회전·발광·웨이브 강도가 단조 증가.
//    · update(t) 는 시간의 순수 함수(NaN·음수·Infinity 무시) — uSigilAngle · uRuneAngle · uWavePhase 계산.
//    · setPhase(1..3) · setIntensity(v) · setVisible(bool) · dispose()(멱등 · 정확히 1회 해제 · group 분리).
//    · 프리셋 3종: blood_lord · fallen_archbishop · abyss_avatar (반경·룬 수·웨이브 색).
//
//  ■ ② createTargetHighlightRing(THREE, opts) — 타겟 하이라이트 바닥 링 (드로우콜 1, 대상당 1개)
//    · IMG_3574·IMG_3573 바닥의 작은 금빛 타원 링 레퍼런스 — 대상 발밑에 놓는 회전 대시 링 +
//      내측 글로우 + 펄스. RingGeometry(0.62..1.02) + 절차 GLSL. update(t) · setPosition · dispose()(멱등).
//
//  · 생성 옵션은 fail-closed(알 수 없는 키 · 범위 밖 · 잘못된 타입 → 예외), 런타임 입력은 무시/거부(예외 없음).
//  · 검증: qa/qa_v48_cutscene_arena.mjs (Node · 실제 r147 three.min.js)
//          qa/v48_cutscene_arena_preview.html + qa/smoke_darkchoco_v48_cutscene_arena.py (Playwright WebGL2 1920×1080 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_arena_v48';
export const MODULE_VERSION = '48.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* ════════════════════════════════════════════════════════════════════════
   0. 공개 규격 — 기본값 · 범위 · 프리셋
   ════════════════════════════════════════════════════════════════════════ */
export const ARENA_DEFAULTS = Object.freeze({
  radius: 9.0,          // m — 마법진 외곽 반경
  x: 0.0, y: 0.03, z: 0.0, // 월드 배치(y 는 z-fighting 방지용 지면 오프셋)
  intensity: 1.0,       // 발광 배율
  phase: 1,             // 보스 페이즈 1..3
  runeCount: 24,        // 룬 링 셀 수
  goldColor: 0xf2c14e,  // 금빛 주색
  hotColor: 0xffe3a1,   // 백금빛 하이라이트
  waveColor: 0xd8281c,  // 붉은 보스 웨이브
  waveHotColor: 0xff7a2e, // 웨이브 주홍 하이라이트
  seed: 20261221,       // 룬 글리프 시드
});

export const ARENA_RANGES = Object.freeze({
  radius: Object.freeze({ min: 2, max: 30 }),
  x: Object.freeze({ min: -500, max: 500 }),
  y: Object.freeze({ min: 0, max: 2 }),
  z: Object.freeze({ min: -500, max: 500 }),
  intensity: Object.freeze({ min: 0.2, max: 3 }),
  runeCount: Object.freeze({ min: 8, max: 48 }),
  seed: Object.freeze({ min: 0, max: 4294967295 }),
});

export const ARENA_PRESETS = Object.freeze({
  blood_lord: Object.freeze({ ko: '피의 군주', radius: 8.5, runeCount: 24, waveColor: 0xd8281c, waveHotColor: 0xff7a2e }),
  fallen_archbishop: Object.freeze({ ko: '타락한 대주교', radius: 10.5, runeCount: 32, waveColor: 0xcc2f3a, waveHotColor: 0xff8a4a }),
  abyss_avatar: Object.freeze({ ko: '심연의 화신', radius: 12.5, runeCount: 40, waveColor: 0xe02a18, waveHotColor: 0xffa23a }),
});
export const ARENA_PRESET_IDS = Object.freeze(Object.keys(ARENA_PRESETS));

export const HIGHLIGHT_DEFAULTS = Object.freeze({
  radius: 0.85,         // m — 대상 발밑 링 반경
  x: 0.0, y: 0.035, z: 0.0,
  thickness: 0.055,     // 링 두께(정규 반경 대비)
  pulseHz: 1.8,         // 초당 펄스
  intensity: 1.15,
  color: 0xf5cc63,
  hotColor: 0xfff0c0,
});

export const HIGHLIGHT_RANGES = Object.freeze({
  radius: Object.freeze({ min: 0.2, max: 4 }),
  x: Object.freeze({ min: -500, max: 500 }),
  y: Object.freeze({ min: 0, max: 2 }),
  z: Object.freeze({ min: -500, max: 500 }),
  thickness: Object.freeze({ min: 0.02, max: 0.14 }),
  pulseHz: Object.freeze({ min: 0, max: 6 }),
  intensity: Object.freeze({ min: 0.2, max: 3 }),
});

/* ════════════════════════════════════════════════════════════════════════
   1. 셰이더 소스 (GLSL ES 1.00 · Three.js r147 ShaderMaterial)
   ════════════════════════════════════════════════════════════════════════ */
export const ARENA_VERTEX_SHADER = `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const SIGIL_FRAGMENT_SHADER = `
precision highp float;
#define PI 3.141592653589793
#define TAU 6.283185307179586

uniform float uTime;
uniform float uIntensity;
uniform float uSigilAngle;
uniform float uPhase;
uniform float uRadius;
uniform vec3 uGold;
uniform vec3 uHot;
uniform vec3 uDeep;
varying vec2 vP;

float hash11(float n) {
  return fract(sin(n * 127.1 + 311.7) * 43758.5453123);
}
float ringLine(float r, float at, float w) {
  float d = (r - at) / w;
  return exp(-d * d);
}
float rayLayer(float r, float ang, float count, float seed, float lenMin, float lenVar, float width, float speed) {
  float a = ang + uSigilAngle * speed;
  float af = (a / TAU + 0.5) * count;
  float id = floor(af);
  float f = fract(af) - 0.5;
  float h = hash11(id + seed);
  float len = lenMin + lenVar * h;
  float core = exp(-(f * f) / (width * width));
  float reach = 1.0 - smoothstep(len * 0.55, len, r);
  float inner = smoothstep(0.08, 0.26, r);
  float wob = 0.8 + 0.2 * sin(uTime * (0.9 + h * 1.3) + id * 2.3);
  return core * reach * inner * wob * (0.5 + 0.5 * h);
}

void main() {
  vec2 q = vP / uRadius;
  float r = length(q);
  float a = atan(q.y, q.x);
  if (r > 1.02) discard;

  /* 금빛 방사형 마법진 — 3중 방사광(가느다란 선 다발, 선 사이는 어두운 석판이 보인다) */
  float rays = 0.0;
  rays += rayLayer(r, a, 64.0, 3.1, 0.58, 0.40, 0.16, 1.0) * 1.00;
  rays += rayLayer(r, a, 128.0, 17.7, 0.28, 0.30, 0.14, -0.65) * 0.50;
  rays += rayLayer(r, a, 20.0, 41.3, 0.90, 0.04, 0.20, 0.35) * 0.55;

  /* 동심원 링 8겹 + 회전 대시 링 2겹 */
  float rings = 0.0;
  rings += ringLine(r, 0.075, 0.0055) * 1.00;
  rings += ringLine(r, 0.185, 0.0042) * 0.85;
  rings += ringLine(r, 0.305, 0.0032) * 0.50;
  rings += ringLine(r, 0.465, 0.0038) * 0.55;
  rings += ringLine(r, 0.625, 0.0042) * 0.50;
  rings += ringLine(r, 0.805, 0.0038) * 0.55;
  rings += ringLine(r, 0.955, 0.0065) * 1.10;
  rings += ringLine(r, 0.988, 0.0030) * 0.55;
  float dashA = 0.50 + 0.50 * smoothstep(-0.22, 0.22, sin(a * 48.0 - uSigilAngle * 2.0));
  rings += ringLine(r, 0.625, 0.0042) * dashA * 0.50;
  float dashB = 0.50 + 0.50 * smoothstep(-0.16, 0.16, sin(a * 24.0 + uSigilAngle * 1.5));
  rings += ringLine(r, 0.805, 0.0038) * dashB * 0.42;

  /* 12방향 스포크(안쪽 고리 → 중간 고리) */
  float sp = abs(fract(a / TAU * 12.0 + uSigilAngle * 0.12) - 0.5);
  float spokes = exp(-(sp * sp) / 0.0010)
    * smoothstep(0.17, 0.21, r) * (1.0 - smoothstep(0.28, 0.32, r)) * 0.60;

  /* 중심 금빛 코어 */
  float core = exp(-r * r / 0.0016) * 0.80 + (1.0 - smoothstep(0.0, 0.20, r)) * 0.16;

  float v = rays + rings + spokes + core;
  v *= 1.0 - smoothstep(0.985, 1.0, r);
  float pulse = 0.86 + 0.14 * sin(uTime * 1.6);
  float gain = uIntensity * (1.0 + 0.30 * uPhase) * pulse;
  float i = v * gain * 0.62;

  vec3 col = mix(uDeep, uGold, clamp(i * 0.6, 0.0, 1.0));
  col = mix(col, uHot, clamp(i * i * 0.55 + core * 0.35, 0.0, 1.0));
  float alpha = clamp(i, 0.0, 1.0);
  gl_FragColor = vec4(col * 1.5, alpha);
}
`;

export const RUNE_FRAGMENT_SHADER = `
precision highp float;
#define PI 3.141592653589793
#define TAU 6.283185307179586

uniform float uTime;
uniform float uIntensity;
uniform float uRuneAngle;
uniform float uPhase;
uniform float uRadius;
uniform float uInner;
uniform float uOuter;
uniform float uRuneCount;
uniform float uSeed;
uniform vec3 uGold;
uniform vec3 uHot;
varying vec2 vP;

float hash11(float n) {
  return fract(sin(n * 127.1 + 311.7) * 43758.5453123);
}
float ringLine(float r, float at, float w) {
  float d = (r - at) / w;
  return exp(-d * d);
}
float segD(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 q = vP / uRadius;
  float r = length(q);
  float a = atan(q.y, q.x);
  if (r < uInner - 0.03 || r > uOuter + 0.03) discard;

  float rMid = 0.5 * (uInner + uOuter);
  float rHalf = 0.5 * (uOuter - uInner);

  /* 룬 링 프레임 */
  float frame = 0.0;
  frame += ringLine(r, uInner, 0.0028) * 1.00;
  frame += ringLine(r, uOuter, 0.0032) * 1.15;
  frame += ringLine(r, rMid, 0.0014) * 0.32;

  /* 룬 셀 — 회전하며 셀마다 고유 글리프 */
  float af = (a + uRuneAngle) / TAU * uRuneCount;
  float id = floor(af);
  float f = fract(af);
  vec2 gp = vec2((f - 0.5) * 2.0, (r - rMid) / rHalf);
  vec2 p = vec2(gp.x * 1.02, gp.y * 0.80);

  /* 셀 구분 눈금 */
  float bx = abs(f - 0.5) * 2.0;
  float sep = (1.0 - smoothstep(0.0, 0.09, abs(bx - 0.95)))
    * smoothstep(uInner + 0.006, uInner + 0.014, r)
    * (1.0 - smoothstep(uOuter - 0.014, uOuter - 0.006, r)) * 0.62;

  /* 시드 해시 6비트 → 6획(상단·세로·/·\\·하단·가로) 조합 룬 글리프 */
  float h = hash11(id * 1.37 + uSeed);
  float k = floor(h * 63.0);
  float b0 = mod(k, 2.0); k = floor(k / 2.0);
  float b1 = mod(k, 2.0); k = floor(k / 2.0);
  float b2 = mod(k, 2.0); k = floor(k / 2.0);
  float b3 = mod(k, 2.0); k = floor(k / 2.0);
  float b4 = mod(k, 2.0);
  float b5 = mod(floor(k / 2.0), 2.0);
  b0 = max(b0, 1.0 - step(0.5, floor(h * 63.0))); /* 전 비트 0 → 최소 1획 보장 */

  float w = 0.062;
  float d = 9.0;
  d = min(d, mix(9.0, segD(p, vec2(-0.44, 0.50), vec2(0.44, 0.50)), b0));
  d = min(d, mix(9.0, segD(p, vec2(0.0, -0.52), vec2(0.0, 0.52)), b1));
  d = min(d, mix(9.0, segD(p, vec2(-0.40, -0.46), vec2(0.40, 0.46)), b2));
  d = min(d, mix(9.0, segD(p, vec2(0.40, -0.46), vec2(-0.40, 0.46)), b3));
  d = min(d, mix(9.0, segD(p, vec2(-0.44, -0.50), vec2(0.44, -0.50)), b4));
  d = min(d, mix(9.0, segD(p, vec2(-0.30, 0.0), vec2(0.30, 0.0)), b5));

  float glyph = 1.0 - smoothstep(w * 0.5, w * 1.25, d);
  float glyphGlow = exp(-(d * d) / (w * w * 2.6)) * 0.36;
  float inside = (1.0 - smoothstep(0.86, 0.95, abs(gp.y))) * (1.0 - smoothstep(0.72, 0.84, abs(gp.x)));
  float runes = (glyph + glyphGlow) * inside + sep + frame;

  float pulse = 0.82 + 0.18 * sin(uTime * 1.2 + 0.6);
  float i = runes * uIntensity * (1.0 + 0.25 * uPhase) * pulse * 0.80;
  vec3 col = mix(uGold, uHot, clamp(glyph * 0.9 + frame * 0.35, 0.0, 1.0));
  float alpha = clamp(i, 0.0, 1.0);
  gl_FragColor = vec4(col * 1.5, alpha);
}
`;

export const WAVE_FRAGMENT_SHADER = `
precision highp float;
#define PI 3.141592653589793
#define TAU 6.283185307179586

uniform float uTime;
uniform float uIntensity;
uniform float uWaveStrength;
uniform float uPhase;
uniform float uRadius;
uniform vec3 uWave;
uniform vec3 uWaveHot;
varying vec2 vP;

float ringLine(float r, float at, float w) {
  float d = (r - at) / w;
  return exp(-d * d);
}

void main() {
  vec2 q = vP / uRadius;
  float r = length(q);
  float a = atan(q.y, q.x);
  if (r > 1.1) discard;

  /* 바깥으로 퍼지는 붉은 보스 충격파 밴드 2중 (가느다란 파문) */
  float bands = 0.0;
  bands += pow(0.5 + 0.5 * sin((r * 4.0 - uTime * 0.62) * TAU), 22.0);
  bands += pow(0.5 + 0.5 * sin((r * 6.5 - uTime * 0.95 + 0.35) * TAU), 30.0) * 0.6;
  float edge = ringLine(r, 0.985, 0.006) * 1.25 + ringLine(r, 0.80, 0.004) * 0.40;
  float inner = smoothstep(0.42, 0.55, r);
  float outer = 1.0 - smoothstep(1.01, 1.05, r);
  float ang = 0.76 + 0.24 * sin(a * 6.0 + uTime * 1.4) * sin(a * 3.0 - uTime * 0.7 + 1.2);
  float pulse = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(uTime * 1.8), 2.0);

  float shape = inner * outer * ang;
  float v = (bands * 0.9 + edge) * shape * pulse;
  float i = v * uWaveStrength * uIntensity * (1.0 + 0.35 * uPhase) * 1.05;

  float hot = clamp((edge + bands * 0.55) * shape, 0.0, 1.0);
  vec3 col = mix(uWave, uWaveHot, hot);
  float alpha = clamp(i, 0.0, 1.0);
  gl_FragColor = vec4(col * 1.5, alpha);
}
`;

export const HIGHLIGHT_FRAGMENT_SHADER = `
precision highp float;
#define PI 3.141592653589793
#define TAU 6.283185307179586

uniform float uTime;
uniform float uIntensity;
uniform float uPulseHz;
uniform float uThickness;
uniform vec3 uColor;
uniform vec3 uHot;
varying vec2 vP;

float ringLine(float r, float at, float w) {
  float d = (r - at) / w;
  return exp(-d * d);
}

void main() {
  float r = length(vP);
  if (r < 0.6 || r > 1.02) discard;
  float a = atan(vP.y, vP.x);
  float ring = ringLine(r, 0.92, uThickness * 0.38) * 1.30 + ringLine(r, 0.92, uThickness * 1.3) * 0.28;
  float dash = 0.62 + 0.38 * smoothstep(-0.22, 0.22, sin(a * 3.0 + uTime * 1.5));
  float glow = exp(-pow((r - 0.86) / 0.16, 2.0)) * 0.18;
  float pulse = 0.78 + 0.22 * sin(uTime * uPulseHz * TAU);
  float v = (ring * dash + glow * dash) * pulse * uIntensity;
  vec3 col = mix(uColor, uHot, clamp(ring * 0.8, 0.0, 1.0));
  float alpha = clamp(v, 0.0, 1.0);
  gl_FragColor = vec4(col * 1.5, alpha);
}
`;

export const SHADER_SOURCES = Object.freeze({
  vertex: ARENA_VERTEX_SHADER,
  sigil: SIGIL_FRAGMENT_SHADER,
  runes: RUNE_FRAGMENT_SHADER,
  wave: WAVE_FRAGMENT_SHADER,
  highlight: HIGHLIGHT_FRAGMENT_SHADER,
});

/* ════════════════════════════════════════════════════════════════════════
   2. 옵션 검증 (fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
const ARENA_OPTION_KEYS = Object.freeze([
  'preset', 'radius', 'x', 'y', 'z', 'intensity', 'phase', 'runeCount',
  'goldColor', 'hotColor', 'waveColor', 'waveHotColor', 'seed',
]);
const HIGHLIGHT_OPTION_KEYS = Object.freeze([
  'radius', 'x', 'y', 'z', 'thickness', 'pulseHz', 'intensity', 'color', 'hotColor',
]);

function checkOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}
function numOpt(o, key, spec, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (!isFiniteNum(v)) throw new TypeError(label + '.' + key + ': 유한한 숫자여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}
function intOpt(o, key, spec, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (!isInt(v)) throw new TypeError(label + '.' + key + ': 정수여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}
function colorOpt(o, key, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (!isInt(v)) throw new TypeError(label + '.' + key + ': 0x000000..0xffffff 정수(hex) 여야 합니다');
  if (v < 0x000000 || v > 0xffffff) throw new RangeError(label + '.' + key + ': 0x000000..0xffffff 범위 밖 — ' + v);
  return v;
}

export function normalizeArenaOptions(opts) {
  const label = 'createBossArena';
  const o = checkOptionKeys(opts, ARENA_OPTION_KEYS, label);
  let base = ARENA_DEFAULTS;
  let preset = null;
  if (hasOwn(o, 'preset') && o.preset !== undefined && o.preset !== null) {
    if (typeof o.preset !== 'string' || !hasOwn(ARENA_PRESETS, o.preset)) throw new RangeError(label + '.preset: 알 수 없는 프리셋 — ' + String(o.preset));
    preset = o.preset;
    base = Object.assign({}, ARENA_DEFAULTS, ARENA_PRESETS[preset], { preset });
  }
  const phase = intOpt(o, 'phase', Object.freeze({ min: 1, max: 3 }), base.phase, label);
  return {
    preset,
    radius: numOpt(o, 'radius', ARENA_RANGES.radius, base.radius, label),
    x: numOpt(o, 'x', ARENA_RANGES.x, base.x, label),
    y: numOpt(o, 'y', ARENA_RANGES.y, base.y, label),
    z: numOpt(o, 'z', ARENA_RANGES.z, base.z, label),
    intensity: numOpt(o, 'intensity', ARENA_RANGES.intensity, base.intensity, label),
    phase,
    runeCount: intOpt(o, 'runeCount', ARENA_RANGES.runeCount, base.runeCount, label),
    goldColor: colorOpt(o, 'goldColor', base.goldColor, label),
    hotColor: colorOpt(o, 'hotColor', base.hotColor, label),
    waveColor: colorOpt(o, 'waveColor', base.waveColor, label),
    waveHotColor: colorOpt(o, 'waveHotColor', base.waveHotColor, label),
    seed: intOpt(o, 'seed', ARENA_RANGES.seed, base.seed, label),
  };
}

export function normalizeHighlightOptions(opts) {
  const label = 'createTargetHighlightRing';
  const o = checkOptionKeys(opts, HIGHLIGHT_OPTION_KEYS, label);
  return {
    radius: numOpt(o, 'radius', HIGHLIGHT_RANGES.radius, HIGHLIGHT_DEFAULTS.radius, label),
    x: numOpt(o, 'x', HIGHLIGHT_RANGES.x, HIGHLIGHT_DEFAULTS.x, label),
    y: numOpt(o, 'y', HIGHLIGHT_RANGES.y, HIGHLIGHT_DEFAULTS.y, label),
    z: numOpt(o, 'z', HIGHLIGHT_RANGES.z, HIGHLIGHT_DEFAULTS.z, label),
    thickness: numOpt(o, 'thickness', HIGHLIGHT_RANGES.thickness, HIGHLIGHT_DEFAULTS.thickness, label),
    pulseHz: numOpt(o, 'pulseHz', HIGHLIGHT_RANGES.pulseHz, HIGHLIGHT_DEFAULTS.pulseHz, label),
    intensity: numOpt(o, 'intensity', HIGHLIGHT_RANGES.intensity, HIGHLIGHT_DEFAULTS.intensity, label),
    color: colorOpt(o, 'color', HIGHLIGHT_DEFAULTS.color, label),
    hotColor: colorOpt(o, 'hotColor', HIGHLIGHT_DEFAULTS.hotColor, label),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   3. 공용 자원 레지스트리 · THREE 검증
   ════════════════════════════════════════════════════════════════════════ */
function assertThree(THREE, ctors, consts, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  for (const k of consts) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 상수가 필요합니다');
}

function makeDisposer() {
  const geometries = new Set();
  const materials = new Set();
  let disposed = false;
  let report = null;
  return {
    geo(g) { geometries.add(g); return g; },
    mat(m) { materials.add(m); return m; },
    dispose() {
      if (report) return report;
      let errors = 0;
      for (const g of geometries) {
        try { if (g && typeof g.dispose === 'function') g.dispose(); } catch (_) { errors += 1; }
      }
      for (const m of materials) {
        try { if (m && typeof m.dispose === 'function') m.dispose(); } catch (_) { errors += 1; }
      }
      report = Object.freeze({ disposed: true, geometries: geometries.size, materials: materials.size, errors });
      disposed = true;
      return report;
    },
    isDisposed() { return disposed; },
    getReport() { return report; },
  };
}

const ARENA_THREE_CTORS = Object.freeze(['Group', 'Mesh', 'ShaderMaterial', 'CircleGeometry', 'RingGeometry', 'Color']);
const ARENA_THREE_CONSTS = Object.freeze(['AdditiveBlending', 'FrontSide']);

/* ════════════════════════════════════════════════════════════════════════
   4. createBossArena — 금빛 방사형 마법진 + 회전 룬 링 + 붉은 보스 웨이브 링
   ════════════════════════════════════════════════════════════════════════ */
const PHASE_PROFILE = Object.freeze({
  1: Object.freeze({ spin: 1.0, waveStrength: 0.55, gain: 1.0 }),
  2: Object.freeze({ spin: 1.55, waveStrength: 0.82, gain: 1.28 }),
  3: Object.freeze({ spin: 2.3, waveStrength: 1.05, gain: 1.55 }),
});

export function createBossArena(THREE, opts) {
  const label = 'darkchoco_arena_v48.createBossArena';
  assertThree(THREE, ARENA_THREE_CTORS, ARENA_THREE_CONSTS, label);
  const o = normalizeArenaOptions(opts);
  const reg = makeDisposer();
  const R = o.radius;

  const group = new THREE.Group();
  group.name = 'v48BossArena';
  group.position.set(o.x, o.y, o.z);

  const gold = new THREE.Color(o.goldColor);
  const hot = new THREE.Color(o.hotColor);
  const deep = new THREE.Color(o.goldColor).multiplyScalar(0.36);
  const wave = new THREE.Color(o.waveColor);
  const waveHot = new THREE.Color(o.waveHotColor);

  /* ① sigil — 금빛 방사형 마법진 (드로우콜 1) */
  const sigilUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: o.intensity },
    uSigilAngle: { value: 0 },
    uPhase: { value: (o.phase - 1) * 0.5 },
    uRadius: { value: R },
    uGold: { value: gold },
    uHot: { value: hot },
    uDeep: { value: deep },
  };
  const sigilGeo = reg.geo(new THREE.CircleGeometry(R, 128));
  const sigilMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: sigilUniforms,
    vertexShader: ARENA_VERTEX_SHADER,
    fragmentShader: SIGIL_FRAGMENT_SHADER,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    toneMapped: false, fog: false,
  }));
  const sigil = new THREE.Mesh(sigilGeo, sigilMat);
  sigil.name = 'arenaSigil';
  sigil.rotation.x = -Math.PI / 2;
  sigil.renderOrder = 1;
  sigil.frustumCulled = false;
  group.add(sigil);

  /* ② runes — 반대 회전 룬 링 (드로우콜 1) */
  const innerR = 0.655;
  const outerR = 0.795;
  const runeUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: o.intensity },
    uRuneAngle: { value: 0 },
    uPhase: { value: (o.phase - 1) * 0.5 },
    uRadius: { value: R },
    uInner: { value: innerR },
    uOuter: { value: outerR },
    uRuneCount: { value: o.runeCount },
    uSeed: { value: o.seed % 997 },
    uGold: { value: gold },
    uHot: { value: hot },
  };
  const runeGeo = reg.geo(new THREE.RingGeometry(R * innerR, R * outerR, 160, 1));
  const runeMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: runeUniforms,
    vertexShader: ARENA_VERTEX_SHADER,
    fragmentShader: RUNE_FRAGMENT_SHADER,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    toneMapped: false, fog: false,
  }));
  const runes = new THREE.Mesh(runeGeo, runeMat);
  runes.name = 'arenaRunes';
  runes.rotation.x = -Math.PI / 2;
  runes.renderOrder = 2;
  runes.frustumCulled = false;
  group.add(runes);

  /* ③ wave — 붉은 보스 웨이브 링 (드로우콜 1) */
  const waveUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: o.intensity },
    uWaveStrength: { value: PHASE_PROFILE[o.phase].waveStrength },
    uPhase: { value: (o.phase - 1) * 0.5 },
    uRadius: { value: R },
    uWave: { value: wave },
    uWaveHot: { value: waveHot },
  };
  const waveGeo = reg.geo(new THREE.RingGeometry(R * 0.30, R * 1.06, 128, 1));
  const waveMat = reg.mat(new THREE.ShaderMaterial({
    uniforms: waveUniforms,
    vertexShader: ARENA_VERTEX_SHADER,
    fragmentShader: WAVE_FRAGMENT_SHADER,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    toneMapped: false, fog: false,
  }));
  const waveMesh = new THREE.Mesh(waveGeo, waveMat);
  waveMesh.name = 'arenaWave';
  waveMesh.rotation.x = -Math.PI / 2;
  waveMesh.renderOrder = 3;
  waveMesh.frustumCulled = false;
  group.add(waveMesh);

  let disposed = false;
  const state = { time: 0, phase: o.phase, intensity: o.intensity, sigilAngle: 0, runeAngle: 0, visible: true };

  function refreshAngles() {
    const prof = PHASE_PROFILE[state.phase];
    state.sigilAngle = state.time * 0.11 * prof.spin;
    state.runeAngle = -state.time * 0.19 * prof.spin;
    sigilUniforms.uSigilAngle.value = state.sigilAngle;
    runeUniforms.uRuneAngle.value = state.runeAngle;
  }
  function snapshot() {
    return Object.freeze({
      time: state.time, phase: state.phase, intensity: state.intensity,
      sigilAngle: state.sigilAngle, runeAngle: state.runeAngle, visible: state.visible,
      drawCalls: 3,
    });
  }

  /** update(t) — 시간의 순수 함수. NaN · 음수 · Infinity 무시. */
  function update(t) {
    if (disposed || !isFiniteNum(t) || t < 0) return snapshot();
    state.time = t;
    sigilUniforms.uTime.value = t;
    runeUniforms.uTime.value = t;
    waveUniforms.uTime.value = t;
    refreshAngles();
    waveUniforms.uPhase.value = (state.phase - 1) * 0.5;
    return snapshot();
  }

  function setPhase(p) {
    if (disposed || !isInt(p) || p < 1 || p > 3) return state.phase;
    state.phase = p;
    const prof = PHASE_PROFILE[p];
    const phaseNorm = (p - 1) * 0.5;
    sigilUniforms.uPhase.value = phaseNorm;
    runeUniforms.uPhase.value = phaseNorm;
    waveUniforms.uPhase.value = phaseNorm;
    waveUniforms.uWaveStrength.value = prof.waveStrength;
    refreshAngles();
    return state.phase;
  }

  function setIntensity(v) {
    if (disposed || !isFiniteNum(v)) return state.intensity;
    state.intensity = clamp(v, 0, 3);
    sigilUniforms.uIntensity.value = state.intensity;
    runeUniforms.uIntensity.value = state.intensity;
    waveUniforms.uIntensity.value = state.intensity;
    return state.intensity;
  }

  function setVisible(v) {
    if (disposed) return state.visible;
    state.visible = !!v;
    group.visible = state.visible;
    return state.visible;
  }

  function dispose() {
    if (disposed) return reg.getReport() || Object.freeze({ disposed: true, geometries: 3, materials: 3, errors: 0 });
    disposed = true;
    group.visible = false;
    if (group.parent) group.parent.remove(group);
    while (group.children.length > 0) group.remove(group.children[0]);
    return reg.dispose();
  }

  const stats = Object.freeze({
    geometries: 3, materials: 3, meshes: 3, drawCalls: 3,
    radius: R, runeCount: o.runeCount, phase: o.phase, seed: o.seed, preset: o.preset,
  });

  return {
    kind: 'boss_arena', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    group, meshes: Object.freeze({ sigil, runes, wave: waveMesh }),
    materials: Object.freeze({ sigil: sigilMat, runes: runeMat, wave: waveMat }),
    geometries: Object.freeze({ sigil: sigilGeo, runes: runeGeo, wave: waveGeo }),
    uniforms: Object.freeze({ sigil: sigilUniforms, runes: runeUniforms, wave: waveUniforms }),
    config: Object.freeze(Object.assign({}, o)),
    stats,
    update, setPhase, setIntensity, setVisible,
    getState: snapshot,
    getStats() { return stats; },
    dispose,
    isDisposed() { return disposed; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   5. createTargetHighlightRing — 타겟 하이라이트 바닥 링 (드로우콜 1)
   ════════════════════════════════════════════════════════════════════════ */
const HIGHLIGHT_THREE_CTORS = Object.freeze(['Group', 'Mesh', 'ShaderMaterial', 'RingGeometry', 'Color']);
const HIGHLIGHT_THREE_CONSTS = Object.freeze(['AdditiveBlending', 'FrontSide']);

export function createTargetHighlightRing(THREE, opts) {
  const label = 'darkchoco_arena_v48.createTargetHighlightRing';
  assertThree(THREE, HIGHLIGHT_THREE_CTORS, HIGHLIGHT_THREE_CONSTS, label);
  const o = normalizeHighlightOptions(opts);
  const reg = makeDisposer();

  const group = new THREE.Group();
  group.name = 'v48TargetHighlightRing';
  group.position.set(o.x, o.y, o.z);

  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: o.intensity },
    uPulseHz: { value: o.pulseHz },
    uThickness: { value: o.thickness },
    uColor: { value: new THREE.Color(o.color) },
    uHot: { value: new THREE.Color(o.hotColor) },
  };
  const geo = reg.geo(new THREE.RingGeometry(0.62, 1.02, 64, 1));
  const mat = reg.mat(new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ARENA_VERTEX_SHADER,
    fragmentShader: HIGHLIGHT_FRAGMENT_SHADER,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    toneMapped: false, fog: false,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'targetHighlightRing';
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(o.radius, o.radius, o.radius);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  group.add(mesh);

  let disposed = false;
  const state = { time: 0, intensity: o.intensity };

  function snapshot() {
    return Object.freeze({ time: state.time, intensity: state.intensity, x: group.position.x, y: group.position.y, z: group.position.z, drawCalls: 1 });
  }

  function update(t) {
    if (disposed || !isFiniteNum(t) || t < 0) return snapshot();
    state.time = t;
    uniforms.uTime.value = t;
    return snapshot();
  }

  function setPosition(x, z, y) {
    if (disposed) return false;
    if (!isFiniteNum(x) || !isFiniteNum(z)) return false;
    if (x < ARENA_RANGES.x.min || x > ARENA_RANGES.x.max || z < ARENA_RANGES.z.min || z > ARENA_RANGES.z.max) return false;
    const yy = isFiniteNum(y) && y >= 0 && y <= 2 ? y : group.position.y;
    group.position.set(x, yy, z);
    return true;
  }

  function setIntensity(v) {
    if (disposed || !isFiniteNum(v)) return state.intensity;
    state.intensity = clamp(v, 0, 3);
    uniforms.uIntensity.value = state.intensity;
    return state.intensity;
  }

  function dispose() {
    if (disposed) return reg.getReport() || Object.freeze({ disposed: true, geometries: 1, materials: 1, errors: 0 });
    disposed = true;
    if (group.parent) group.parent.remove(group);
    while (group.children.length > 0) group.remove(group.children[0]);
    return reg.dispose();
  }

  const stats = Object.freeze({ geometries: 1, materials: 1, meshes: 1, drawCalls: 1, radius: o.radius });

  return {
    kind: 'target_highlight_ring', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    group, mesh, material: mat, geometry: geo, uniforms, config: Object.freeze(Object.assign({}, o)), stats,
    update, setPosition, setIntensity,
    getState: snapshot,
    getStats() { return stats; },
    dispose,
    isDisposed() { return disposed; },
  };
}

export default {
  MODULE_ID, MODULE_VERSION,
  ARENA_DEFAULTS, ARENA_RANGES, ARENA_PRESETS, ARENA_PRESET_IDS,
  HIGHLIGHT_DEFAULTS, HIGHLIGHT_RANGES,
  SHADER_SOURCES, ARENA_VERTEX_SHADER, SIGIL_FRAGMENT_SHADER, RUNE_FRAGMENT_SHADER, WAVE_FRAGMENT_SHADER, HIGHLIGHT_FRAGMENT_SHADER,
  normalizeArenaOptions, normalizeHighlightOptions,
  createBossArena, createTargetHighlightRing,
};
