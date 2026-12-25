// darkchoco_weather_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「날씨(높이 안개 · 비/빗물 파문 · 눈) · 환경음」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "안개 비 눈" · "소리" · "공부한거 다꺼내" · "다반영"
//
// 외부 텍스처/음원 파일 0 · 외부 라이브러리 0 — THREE 를 인자로 주입받는(import 없음) 경량 날씨·환경음 모듈.
// Three.js r147 (tools/darkchoco-v4/vendor/three.min.js) WebGL2 에서 컴파일 에러 0 으로 동작.
//
//   ■ createWeatherSystem(THREE, scene, opts)
//     → handle: { group, meshes, uniforms, stats, getWeather(), getState(), setWeather(), setFog(),
//                 setWetCallback(), getWetGround(), setCenter(), update(dt, cameraTargetXZ),
//                 dispose(), isDisposed() }
//     · 높이 안개(Height Fog) — y < 3.2m 지면에만 깔리는 6장(설정 2~10)의 반투명 안개 레이어.
//       각 레이어는 프로시저럴 fbm 도메인 워프 노이즈(바람에 흐르는 안개 결), 레이어 높이별 지수 감쇠
//       exp(-y / fogHeight) 로 지면 근처에만 짙게 깔리고 2.65~3.15m 에서 0 으로 사라진다(하드 상한 3.2m
//       → 쿼터뷰 카메라 시야를 가리지 않음). fogColor · fogHeight · fogDensity 는 프리셋과 setFog() 로 조절.
//     · 비 + 바닥 빗물 파문(Rain & Ripples) — 1드로우콜 InstancedBufferGeometry 대각선 빗줄기(낙하·바람 기울기·
//       카메라 빌보드 스트릭, 정점 셰이더 낙하 애니메이션) + 1드로우콜 THREE.InstancedMesh 원형 파문 링
//       (팽창·페이드·3겹 링·유기적 워블, 사이클마다 결정론 해시로 재배치). 지면 젖은 광택/물웅덩이 연동 콜백
//       (onWetGround(payload) · setWetCallback(cb) · getWetGround()): wetness · puddle · gloss · rain · snow.
//     · 눈(Snow) — 1드로우콜 InstancedBufferGeometry 부드러운 회전/선회 눈송이(sin/cos 횡풍 · 뷰공간 스핀 ·
//       6각 결정 패턴) + 찬 공기 틴트(tintColor · tintStrength — 안개·프리셋 색에 반영, getState().tint 로 호스트 조명 연동).
//     · 프리셋 5종: 'clear' | 'mist' | 'rain' | 'storm' | 'snow'. setWeather(key, fadeSec) 는 smoothstep 크로스페이드
//       (기본 2.5초 · 0이면 즉시 · 최대 30초). 알 수 없는 프리셋/음수·비유한 fade 는 false(fail-closed, 상태 불변).
//     · update(dt, cameraTargetXZ) — dt 비유한/음수는 무시, dt 는 0.25s 로 클램프. cameraTargetXZ([x,z] 또는 {x,z})로
//       안개 레이어·비·눈·파문 볼륨이 카메라 타깃을 따라 이동(따라오지 않으면 기존 중심 유지).
//     · 자원 해제: geometry · material · InstancedMesh 를 레지스트리로 각 1회만 해제(멱등 dispose).
//       group 을 scene 에서 제거 · 비움 · 재호출 동일 보고서 반환.
//     · 결정론: Math.random 없음 — xorshift 시드 난수 + 정수 해시 + 시간의 순수 함수.
//     · r147 셰이더 출력: `#include <tonemapping_fragment>` + `#include <encodings_fragment>` 로
//       렌더러의 ACESFilmicToneMapping·sRGBEncoding 에 맞춰 출력(주변 MeshStandardMaterial 과 같은 톤).
//
//   ■ createAmbientSoundscape(opts)
//     → handle: { unlock(), setWeather(key, fadeSec), setMasterVolume(v), update(dt), getState(),
//                 isSupported(), isUnlocked(), dispose(), isDisposed() }
//     · Web Audio API 절차적 환경음 루프(외부 음원 0): 빗소리(화이트 노이즈 highpass/lowpass + 미세 빗방울 틱),
//       바람소리(핑크 노이즈 밴드패스 + LFO 주파수/게인 스웰), 모닥불(브라운 노이즈 저음 럼블 + 미세 장작 크래클),
//       물 흐르는 소리(핑크 노이즈 밴드패스 + 출렁임), 천둥(저역 브라운 노이즈 럼블 버스트).
//     · iOS Safari 첫 사용자 제스처 unlock() — AudioContext 생성/ resume() 안전 호출(promise reject 삼킴).
//       bindAmbientGestureUnlock(handle, target) 로 첫 제스처 1회 자동 unlock 바인딩(기본 document).
//       running 확인 후에만 리스너 해제(첫 resume 실패 시 다음 제스처로 재시도), interrupted 상태도 resume() 호출,
//       지연 promise 결과는 epoch 로 무효화. 그래프 생성 중 실패는 이미 만든 소스/노드를 stop/disconnect 하고
//       소유 컨텍스트를 close 로 롤백.
//     · 날씨 프리셋 자동 크로스페이드 — setWeather() 와 update(dt) 가 레이어 게인을 smoothstep 으로 전이.
//     · Node/headless/미지원 환경 안전 폴백: AudioContext 가 없으면 supported=false, unlock()=false, 모든 메서드 무해.
//       opts.contextFactory 로 테스트용 컨텍스트 주입 가능.
//     · 난수 없음(xorshift 시드) · 시간은 인자(update(dt))로만 흐른다 · DOM 전역은 globalThis 로만 조회.
//
// 검증: qa/test_darkchoco_weather_v47.js (Node 단위) · qa/weather_v47_preview.html + qa/smoke_darkchoco_weather_v47.py (Playwright WebGL2 실렌더)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_weather_v47';
export const MODULE_VERSION = '47.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/* r169(본편 벤더) 호환 — r154+ 에서 encodings_fragment 청크가 colorspace_fragment 로 바뀌었다.
   r147(구 테스트 벤더)에서는 원문 그대로 반환해 SHADER_SOURCES 동일성 검사를 유지한다. */
function compatFragmentShader(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

/* ════════════════════════════════════════════════════════════════════════
   색 변환 (sRGB #hex → 선형 RGB — r147 선형 조명·톤매핑 전제)
   ════════════════════════════════════════════════════════════════════════ */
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
function norm2(x, z) {
  const l = Math.hypot(x, z);
  if (!(l > 1e-9)) return [0.86, 0.5];
  return [x / l, z / l];
}
export function smoothstep(t) {
  const x = clamp(isFiniteNum(t) ? t : 0, 0, 1);
  return x * x * (3 - 2 * x);
}

/* ════════════════════════════════════════════════════════════════════════
   공개 규격 — 날씨 프리셋 5종
   ════════════════════════════════════════════════════════════════════════ */
export const WEATHER_KEYS = Object.freeze(['clear', 'mist', 'rain', 'storm', 'snow']);
export const DEFAULT_WEATHER = 'clear';

export const FOG_HEIGHT_MAX = 3.2;                 // 높이 안개 하드 상한 (m) — y < 3.2m 지면 주변에만
export const FOG_LAYER_MAX_Y = 3.05;               // 최상단 안개 레이어 높이 (m)
export const FOG_HEIGHT_RANGE = Object.freeze([0.2, FOG_HEIGHT_MAX]);
export const FOG_DENSITY_RANGE = Object.freeze([0, 2]);
export const FOG_SIZE_RANGE = Object.freeze([8, 160]);
export const FOG_LAYERS_RANGE = Object.freeze([2, 10]);
export const AREA_RANGE = Object.freeze([6, 80]);
export const CEILING_RANGE = Object.freeze([4, 40]);
export const RAIN_COUNT_RANGE = Object.freeze([0, 6000]);
export const RIPPLE_COUNT_RANGE = Object.freeze([0, 1200]);
export const SNOW_COUNT_RANGE = Object.freeze([0, 4000]);
export const SEED_RANGE = Object.freeze([0, 4294967295]);
export const GROUND_Y_RANGE = Object.freeze([-50, 50]);
export const FADE_RANGE = Object.freeze([0, 30]);
export const FADE_DEFAULT = 2.5;
export const MAX_DT = 0.25;
export const RIPPLE_RATE_SCALE = 0.85;             // 파문 수명 주기 배수 (JS ↔ GLSL 동일식)
export const SNOW_SWAY_FREQ = 1.15;                // 눈송이 횡풍 주파수
export const FOG_LAYER_GAIN = 0.42;                // 레이어 6장 기준 1장당 안개 알파 게인
export const WET_EPS = 0.003;                      // 젖은 지면 콜백 발화 임계값

export const WEATHER_DEFAULTS = Object.freeze({
  seed: 4707,
  area: 17,
  ceiling: 16,
  fogSize: 46,
  fogLayers: 6,
  rainCount: 1400,
  rippleCount: 260,
  snowCount: 900,
  groundY: 0,
  fadeSec: FADE_DEFAULT,
});

export const WEATHER_PRESETS = Object.freeze({
  // ── 맑음 — 옅은 아침 안개 결만 남기고 비·눈 없음
  clear: Object.freeze({
    id: 'clear', ko: '맑음', key: '#9fc3e8',
    fogColor: '#9aadbf', fogHeight: 1.10, fogDensity: 0.10,
    rainOpacity: 0.0, rainSpeed: 17, rainSlant: 0.10, rainLength: 0.62, rainWidth: 0.028, rainColor: '#cfe0f2',
    rippleOpacity: 0.0, rippleRate: 0.0, rippleSize: 0.55, rippleColor: '#d9e8f4',
    snowOpacity: 0.0, snowSpeed: 1.35, snowSway: 0.85, snowSize: 0.085, snowSpin: 0.9, snowColor: '#f2f8ff',
    windX: 0.70, windZ: 0.30, windStrength: 0.25,
    wetness: 0.04, puddle: 0.0, gloss: 0.12,
    tintColor: '#cdd9e6', tintStrength: 0.0,
    audio: Object.freeze({ rain: 0.0, wind: 0.14, thunder: 0.0 }),
  }),
  // ── 짙은 안개 — 지면 2.7m 까지 안개가 차오름, 이슬에 젖은 지면
  mist: Object.freeze({
    id: 'mist', ko: '짙은 안개', key: '#b8c6d2',
    fogColor: '#bfd0dd', fogHeight: 2.70, fogDensity: 0.95,
    rainOpacity: 0.0, rainSpeed: 16, rainSlant: 0.08, rainLength: 0.60, rainWidth: 0.028, rainColor: '#cfe0f2',
    rippleOpacity: 0.0, rippleRate: 0.0, rippleSize: 0.55, rippleColor: '#d9e8f4',
    snowOpacity: 0.0, snowSpeed: 1.30, snowSway: 0.80, snowSize: 0.085, snowSpin: 0.9, snowColor: '#f2f8ff',
    windX: 0.35, windZ: 0.10, windStrength: 0.16,
    wetness: 0.34, puddle: 0.08, gloss: 0.30,
    tintColor: '#b9c7d2', tintStrength: 0.25,
    audio: Object.freeze({ rain: 0.0, wind: 0.22, thunder: 0.0 }),
  }),
  // ── 비 — 대각선 빗줄기 + 바닥 빗물 파문 + 젖은 지면/물웅덩이
  rain: Object.freeze({
    id: 'rain', ko: '비', key: '#6f8fb4',
    fogColor: '#7c90a4', fogHeight: 2.05, fogDensity: 0.55,
    rainOpacity: 0.85, rainSpeed: 19, rainSlant: 0.27, rainLength: 0.74, rainWidth: 0.031, rainColor: '#cfe0f1',
    rippleOpacity: 0.88, rippleRate: 1.0, rippleSize: 0.62, rippleColor: '#d5e4f0',
    snowOpacity: 0.0, snowSpeed: 1.35, snowSway: 0.85, snowSize: 0.085, snowSpin: 0.9, snowColor: '#f2f8ff',
    windX: 0.86, windZ: 0.44, windStrength: 0.55,
    wetness: 0.86, puddle: 0.56, gloss: 0.72,
    tintColor: '#9fb4c7', tintStrength: 0.35,
    audio: Object.freeze({ rain: 0.82, wind: 0.32, thunder: 0.0 }),
  }),
  // ── 폭풍우 — 굵고 기울어진 빗줄기, 쏟아지는 파문, 어두운 찬 틴트 + 천둥
  storm: Object.freeze({
    id: 'storm', ko: '폭풍우', key: '#4e6780',
    fogColor: '#5b7086', fogHeight: 2.95, fogDensity: 0.88,
    rainOpacity: 1.0, rainSpeed: 24, rainSlant: 0.54, rainLength: 0.98, rainWidth: 0.037, rainColor: '#c8dbed',
    rippleOpacity: 1.0, rippleRate: 1.3, rippleSize: 0.72, rippleColor: '#d2e2ef',
    snowOpacity: 0.0, snowSpeed: 1.35, snowSway: 0.85, snowSize: 0.085, snowSpin: 0.9, snowColor: '#f2f8ff',
    windX: 0.92, windZ: 0.55, windStrength: 1.0,
    wetness: 1.0, puddle: 0.88, gloss: 0.92,
    tintColor: '#7e92a8', tintStrength: 0.60,
    audio: Object.freeze({ rain: 1.0, wind: 0.66, thunder: 0.85 }),
  }),
  // ── 눈보라 — 회전·선회 눈송이 + 찬 공기 틴트
  snow: Object.freeze({
    id: 'snow', ko: '눈보라', key: '#cfe0ee',
    fogColor: '#bdd0e2', fogHeight: 2.45, fogDensity: 0.62,
    rainOpacity: 0.0, rainSpeed: 17, rainSlant: 0.10, rainLength: 0.62, rainWidth: 0.028, rainColor: '#cfe0f2',
    rippleOpacity: 0.0, rippleRate: 0.0, rippleSize: 0.55, rippleColor: '#d9e8f4',
    snowOpacity: 0.96, snowSpeed: 1.45, snowSway: 1.15, snowSize: 0.115, snowSpin: 1.1, snowColor: '#f4faff',
    windX: 0.60, windZ: 0.28, windStrength: 0.45,
    wetness: 0.42, puddle: 0.18, gloss: 0.38,
    tintColor: '#bcd5ee', tintStrength: 0.72,
    audio: Object.freeze({ rain: 0.0, wind: 0.38, thunder: 0.0 }),
  }),
});

const MIX_NUMERIC_KEYS = Object.freeze([
  'fogDensity', 'fogHeight',
  'rainOpacity', 'rainSpeed', 'rainSlant', 'rainLength', 'rainWidth',
  'rippleOpacity', 'rippleRate', 'rippleSize',
  'snowOpacity', 'snowSpeed', 'snowSway', 'snowSize', 'snowSpin',
  'windDirX', 'windDirZ', 'windStrength',
  'wetness', 'puddle', 'gloss', 'tintStrength',
  'audioRain', 'audioWind', 'audioThunder',
]);
const MIX_COLOR_KEYS = Object.freeze(['fogColor', 'rainColor', 'rippleColor', 'snowColor', 'tintColor']);

/** 프리셋 하나를 보간 가능한 평탄 mix 객체로 해석(색은 선형 RGB 배열). 알 수 없으면 null. */
export function resolveWeatherMix(presetId) {
  if (typeof presetId !== 'string' || !Object.prototype.hasOwnProperty.call(WEATHER_PRESETS, presetId)) return null;
  const p = WEATHER_PRESETS[presetId];
  const wd = norm2(p.windX, p.windZ);
  return Object.freeze({
    fogDensity: p.fogDensity,
    fogHeight: clamp(p.fogHeight, FOG_HEIGHT_RANGE[0], FOG_HEIGHT_RANGE[1]),
    fogColor: Object.freeze(hexToLinear(p.fogColor)),
    rainOpacity: p.rainOpacity, rainSpeed: p.rainSpeed, rainSlant: p.rainSlant, rainLength: p.rainLength, rainWidth: p.rainWidth,
    rainColor: Object.freeze(hexToLinear(p.rainColor)),
    rippleOpacity: p.rippleOpacity, rippleRate: p.rippleRate, rippleSize: p.rippleSize,
    rippleColor: Object.freeze(hexToLinear(p.rippleColor)),
    snowOpacity: p.snowOpacity, snowSpeed: p.snowSpeed, snowSway: p.snowSway, snowSize: p.snowSize, snowSpin: p.snowSpin,
    snowColor: Object.freeze(hexToLinear(p.snowColor)),
    windDirX: wd[0], windDirZ: wd[1], windStrength: p.windStrength,
    wetness: p.wetness, puddle: p.puddle, gloss: p.gloss,
    tintColor: Object.freeze(hexToLinear(p.tintColor)), tintStrength: p.tintStrength,
    audioRain: p.audio.rain, audioWind: p.audio.wind, audioThunder: p.audio.thunder,
  });
}

const RESOLVED_PRESETS = Object.freeze({
  clear: resolveWeatherMix('clear'),
  mist: resolveWeatherMix('mist'),
  rain: resolveWeatherMix('rain'),
  storm: resolveWeatherMix('storm'),
  snow: resolveWeatherMix('snow'),
});

function isMixLike(m) {
  if (!m || typeof m !== 'object') return false;
  for (const k of MIX_NUMERIC_KEYS) if (!isFiniteNum(m[k])) return false;
  for (const k of MIX_COLOR_KEYS) {
    const c = m[k];
    if (!c || typeof c !== 'object' || !isFiniteNum(c[0]) || !isFiniteNum(c[1]) || !isFiniteNum(c[2])) return false;
  }
  return true;
}

export function cloneWeatherMix(m) {
  const out = {};
  for (const k of MIX_NUMERIC_KEYS) out[k] = m[k];
  for (const k of MIX_COLOR_KEYS) out[k] = [m[k][0], m[k][1], m[k][2]];
  return out;
}

/** 두 mix 를 t(0..1) 로 선형 보간한 새 객체. 입력 오염/범위 밖 t → null (fail-closed). */
export function blendWeatherMix(a, b, t) {
  if (!isMixLike(a) || !isMixLike(b)) return null;
  if (!isFiniteNum(t) || t < 0 || t > 1) return null;
  const out = {};
  for (const k of MIX_NUMERIC_KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  for (const k of MIX_COLOR_KEYS) {
    out[k] = [
      a[k][0] + (b[k][0] - a[k][0]) * t,
      a[k][1] + (b[k][1] - a[k][1]) * t,
      a[k][2] + (b[k][2] - a[k][2]) * t,
    ];
  }
  return out;
}

/* ════════════════════════════════════════════════════════════════════════
   옵션 검증(fail-closed) — 정규화
   ════════════════════════════════════════════════════════════════════════ */
function assertThree(T) {
  if (!T || typeof T !== 'object') throw new TypeError('darkchoco_weather_v47: THREE 를 주입해야 합니다');
  for (const k of ['Group', 'Mesh', 'ShaderMaterial', 'BufferGeometry', 'InstancedBufferGeometry',
    'InstancedBufferAttribute', 'BufferAttribute', 'InstancedMesh', 'Matrix4']) {
    if (typeof T[k] !== 'function') throw new TypeError('darkchoco_weather_v47: THREE.' + k + ' 누락');
  }
  for (const k of ['NormalBlending', 'DoubleSide']) {
    if (typeof T[k] !== 'number') throw new TypeError('darkchoco_weather_v47: THREE.' + k + ' 누락');
  }
}

function assertScene(scene) {
  if (!scene || typeof scene !== 'object' || typeof scene.add !== 'function' || typeof scene.remove !== 'function') {
    throw new TypeError('darkchoco_weather_v47: scene.add/remove 가 있는 THREE.Scene 이 필요합니다');
  }
}

function assertOptionsObject(opts, allowed, label) {
  if (opts === undefined) return {};
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(opts)) {
    if (!allowed.includes(k)) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return opts;
}
function readRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new RangeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntRange(v, range, name, label) {
  if (!isFiniteNum(v) || !Number.isInteger(v)) throw new RangeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readHexLinear(v, name, label) {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return hexToLinear(v);
}
function readCenter(v, name, label) {
  if (Array.isArray(v) && v.length === 2 && isFiniteNum(v[0]) && isFiniteNum(v[1])) return [v[0], v[1]];
  if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.z)) return [v.x, v.z];
  throw new TypeError(label + ': ' + name + ' 는 [x, z] 또는 {x, z} 여야 합니다');
}

export function normalizeWeatherOptions(opts) {
  const label = 'createWeatherSystem';
  const o = assertOptionsObject(opts, [
    'preset', 'seed', 'center', 'groundY', 'area', 'ceiling', 'fogSize', 'fogLayers',
    'rainCount', 'rippleCount', 'snowCount', 'fogColor', 'fogHeight', 'fogDensity',
    'onWetGround', 'autoAdd',
  ], label);
  const preset = o.preset === undefined ? DEFAULT_WEATHER : o.preset;
  if (typeof preset !== 'string' || !Object.prototype.hasOwnProperty.call(WEATHER_PRESETS, preset)) {
    throw new RangeError(label + ': 알 수 없는 preset ' + String(preset));
  }
  const D = WEATHER_DEFAULTS;
  const seed = o.seed === undefined ? D.seed : readIntRange(o.seed, SEED_RANGE, 'seed', label) >>> 0;
  const center = o.center === undefined ? [0, 0] : readCenter(o.center, 'center', label);
  const groundY = o.groundY === undefined ? D.groundY : readRange(o.groundY, GROUND_Y_RANGE, 'groundY', label);
  const area = o.area === undefined ? D.area : readRange(o.area, AREA_RANGE, 'area', label);
  const ceiling = o.ceiling === undefined ? D.ceiling : readRange(o.ceiling, CEILING_RANGE, 'ceiling', label);
  const fogSize = o.fogSize === undefined ? D.fogSize : readRange(o.fogSize, FOG_SIZE_RANGE, 'fogSize', label);
  const fogLayers = o.fogLayers === undefined ? D.fogLayers : readIntRange(o.fogLayers, FOG_LAYERS_RANGE, 'fogLayers', label);
  const rainCount = o.rainCount === undefined ? D.rainCount : readIntRange(o.rainCount, RAIN_COUNT_RANGE, 'rainCount', label);
  const rippleCount = o.rippleCount === undefined ? D.rippleCount : readIntRange(o.rippleCount, RIPPLE_COUNT_RANGE, 'rippleCount', label);
  const snowCount = o.snowCount === undefined ? D.snowCount : readIntRange(o.snowCount, SNOW_COUNT_RANGE, 'snowCount', label);
  const fogColor = o.fogColor === undefined ? null : readHexLinear(o.fogColor, 'fogColor', label);
  const fogHeight = o.fogHeight === undefined ? null : readRange(o.fogHeight, FOG_HEIGHT_RANGE, 'fogHeight', label);
  const fogDensity = o.fogDensity === undefined ? null : readRange(o.fogDensity, FOG_DENSITY_RANGE, 'fogDensity', label);
  let onWetGround = null;
  if (o.onWetGround !== undefined && o.onWetGround !== null) {
    if (typeof o.onWetGround !== 'function') throw new TypeError(label + ': onWetGround 는 함수여야 합니다');
    onWetGround = o.onWetGround;
  }
  let autoAdd = true;
  if (o.autoAdd !== undefined) {
    if (typeof o.autoAdd !== 'boolean') throw new TypeError(label + ': autoAdd 는 불리언이어야 합니다');
    autoAdd = o.autoAdd;
  }
  return {
    preset, seed, center, groundY, area, ceiling, fogSize, fogLayers,
    rainCount, rippleCount, snowCount,
    fogColor, fogHeight, fogDensity, onWetGround, autoAdd,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   결정론 난수 · 정수 해시
   ════════════════════════════════════════════════════════════════════════ */
function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function hash2(a, b, seed) {
  let h = (Math.imul((a | 0) + 1, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul((seed | 0) + 1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* ════════════════════════════════════════════════════════════════════════
   높이 안개 레이어 높이 — 지면 근처가 촘촘하고 최상단 < 3.2m
   ════════════════════════════════════════════════════════════════════════ */
export function fogLayerHeights(n) {
  const count = Math.max(1, Math.floor(isFiniteNum(n) ? n : WEATHER_DEFAULTS.fogLayers));
  const out = [];
  const base = 0.14;
  for (let i = 0; i < count; i += 1) {
    const k = (i + 0.5) / count;
    out.push(base + (FOG_LAYER_MAX_Y - base) * Math.pow(k, 1.25));
  }
  return out;
}

/* ════════════════════════════════════════════════════════════════════════
   GLSL — 안개 레이어 · 빗줄기 · 빗물 파문 · 눈송이
   ════════════════════════════════════════════════════════════════════════ */
const FOG_VERTEX_SHADER = [
  'varying vec2 vWorldXZ;',
  'varying vec2 vUv;',
  'varying float vLayerY;',
  'uniform float uGroundY;',
  'void main() {',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vWorldXZ = wp.xz;',
  '  vUv = uv;',
  '  vLayerY = max(wp.y - uGroundY, 0.0);', // 레이어 높이 = 월드 y - 지면 높이
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

const FOG_FRAGMENT_SHADER = [
  'varying vec2 vWorldXZ;',
  'varying vec2 vUv;',
  'varying float vLayerY;',
  'uniform float uTime;',
  'uniform vec2 uWind;',
  'uniform vec3 uFogColor;',
  'uniform vec3 uTintColor;',
  'uniform float uTintStrength;',
  'uniform float uFogDensity;',
  'uniform float uFogHeight;',
  'uniform float uSeed;',
  'uniform float uLayerGain;',
  '',
  'float hash12(vec2 p) {',
  '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
  '  p3 += dot(p3, p3.yzx + 33.33);',
  '  return fract((p3.x + p3.y) * p3.z);',
  '}',
  'float vnoise(vec2 p) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  float a = hash12(i);',
  '  float b = hash12(i + vec2(1.0, 0.0));',
  '  float c = hash12(i + vec2(0.0, 1.0));',
  '  float d = hash12(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
  '}',
  'float fbm3(vec2 p) {',
  '  float v = 0.0;',
  '  float amp = 0.56;',
  '  for (int i = 0; i < 3; i++) {',
  '    v += amp * vnoise(p);',
  '    p = p * 2.07 + vec2(13.1, 7.7);',
  '    amp *= 0.5;',
  '  }',
  '  return v;',
  '}',
  'void main() {',
  '  vec2 flow = uWind * uTime;',
  '  vec2 p = vWorldXZ * 0.082 + vec2(uSeed * 3.7 + vLayerY * 1.37, uSeed * 1.9 - vLayerY * 0.83);',
  '  // 도메인 워프 — 흐르는 안개 결',
  '  float wx = vnoise(p * 0.55 + flow * 0.045 + vec2(1.7, 9.2));',
  '  float wz = vnoise(p * 0.55 - flow * 0.038 + vec2(8.3, 2.6));',
  '  vec2 q = p + vec2(wx, wz) * 0.9 + flow * 0.085;',
  '  float n = fbm3(q * 1.15 + vec2(13.1, 4.7));',
  '  float wisp = smoothstep(0.28, 0.68, n);',
  '  wisp *= 0.55 + 0.45 * wisp;',
  '  // 높이 감쇠 — 지면 근처에만 짙게, 2.65~3.15m 에서 0 (하드 상한 3.2m)',
  '  float h = max(vLayerY, 0.0);',
  '  float hf = exp(-h / max(uFogHeight, 0.25));',
  '  hf *= 1.0 - smoothstep(2.65, 3.15, vLayerY);',
  '  // 사각 평면 가장자리 페더 → 부드러운 원형 볼륨',
  '  vec2 e = abs(vUv - 0.5) * 2.0;',
  '  float edge = (1.0 - smoothstep(0.68, 1.0, e.x)) * (1.0 - smoothstep(0.68, 1.0, e.y));',
  '  float a = (0.05 + 0.95 * wisp) * hf * edge * uFogDensity * uLayerGain;',
  '  if (a < 0.002) discard;',
  '  vec3 col = mix(uFogColor, uTintColor, clamp(uTintStrength, 0.0, 1.0) * 0.55);',
  '  col *= 0.82 + 0.36 * wisp;',
  '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.85));',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

const RAIN_VERTEX_SHADER = [
  'attribute vec3 aBase;',
  'attribute vec4 aParams;',
  'uniform float uTime;',
  'uniform float uFallSpeed;',
  'uniform float uSlant;',
  'uniform float uLength;',
  'uniform float uWidth;',
  'uniform float uArea;',
  'uniform float uGroundY;',
  'uniform float uTopY;',
  'uniform vec3 uCenter;',
  'uniform vec2 uWind;',
  'varying vec2 vUv;',
  'varying float vAlpha;',
  'void main() {',
  '  float span = max(uTopY - uGroundY, 0.1);',
  '  float speed = uFallSpeed * (0.78 + 0.44 * aParams.x);',
  '  float fallen = mod(aBase.z * span + uTime * speed, span);',
  '  float y = uTopY - fallen;',
  '  vec2 wxz = aBase.xy + uWind * (fallen * uSlant);',
  '  wxz = uCenter.xz + mod(wxz - uCenter.xz + uArea, 2.0 * uArea) - uArea;',
  '  vec3 dir = normalize(vec3(uWind.x * uSlant, -1.0, uWind.y * uSlant));',
  '  vec3 head = vec3(wxz.x, y, wxz.y);',
  '  vec3 toCam = cameraPosition - head;',
  '  float dist = length(toCam);',
  '  vec3 viewDir = toCam / max(dist, 0.001);',
  '  vec3 side = cross(dir, viewDir);',
  '  float sl = length(side);',
  '  side = sl > 0.0001 ? side / sl : vec3(1.0, 0.0, 0.0);',
  '  float len = uLength * (0.7 + 0.6 * aParams.z);',
  '  float wid = uWidth * (0.75 + 0.5 * aParams.w);',
  '  vec3 wp = head - dir * (position.y * len) + side * (position.x * wid);',
  '  float nearFade = smoothstep(0.6, 2.4, dist);',
  '  float xzEdge = 1.0 - smoothstep(0.82, 1.0, max(abs(wxz.x - uCenter.x), abs(wxz.y - uCenter.z)) / uArea);',
  '  float yFade = smoothstep(0.0, 0.35, y - uGroundY) * (1.0 - smoothstep(uTopY - 2.0, uTopY, y));',
  '  vAlpha = nearFade * xzEdge * yFade;',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
  '}',
].join('\n');

const RAIN_FRAGMENT_SHADER = [
  'varying vec2 vUv;',
  'varying float vAlpha;',
  'uniform vec3 uColor;',
  'uniform float uOpacity;',
  'void main() {',
  '  float across = 1.0 - abs(vUv.x - 0.5) * 2.0;',
  '  float a = smoothstep(0.0, 0.75, across);',
  '  a *= a;',
  '  float along = clamp(vUv.y, 0.0, 1.0);',
  '  float taper = smoothstep(0.0, 0.10, along) * (1.0 - 0.72 * along);',
  '  float alpha = a * taper * vAlpha * uOpacity;',
  '  if (alpha < 0.006) discard;',
  '  gl_FragColor = vec4(uColor, alpha);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

const RIPPLE_VERTEX_SHADER = [
  'attribute vec4 aRand;',
  'uniform float uTime;',
  'uniform float uRate;',
  'uniform float uMaxRadius;',
  'varying vec2 vUv;',
  'varying float vLife;',
  'varying vec2 vWorldXZ;',
  'void main() {',
  '  float life = fract(aRand.x + uTime * uRate * (0.62 + 0.76 * aRand.y));',
  '  float radius = mix(0.14, 1.0, sqrt(life)) * uMaxRadius * (0.62 + 0.72 * aRand.z);',
  '  vec3 transformed = vec3(position.x * radius * 2.0, 0.0, position.z * radius * 2.0);',
  '  vec4 wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);',
  '  vUv = uv;',
  '  vLife = life;',
  '  vWorldXZ = wp.xz;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

const RIPPLE_FRAGMENT_SHADER = [
  'varying vec2 vUv;',
  'varying float vLife;',
  'varying vec2 vWorldXZ;',
  'uniform vec3 uColor;',
  'uniform float uOpacity;',
  '',
  'float hash12(vec2 p) {',
  '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
  '  p3 += dot(p3, p3.yzx + 33.33);',
  '  return fract((p3.x + p3.y) * p3.z);',
  '}',
  'float vnoise(vec2 p) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  float a = hash12(i);',
  '  float b = hash12(i + vec2(1.0, 0.0));',
  '  float c = hash12(i + vec2(0.0, 1.0));',
  '  float d = hash12(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
  '}',
  'void main() {',
  '  vec2 c = vUv * 2.0 - 1.0;',
  '  float r = length(c);',
  '  if (r > 1.02) discard;',
  '  // 유기적 워블 — 완전한 원이 아닌 물결 링',
  '  float ang = atan(c.y, c.x);',
  '  float wob = (vnoise(vec2(ang * 2.2 + vWorldXZ.x * 0.9, ang * 1.7 + vWorldXZ.y * 0.9)) - 0.5) * 0.085;',
  '  float rr = r + wob * (0.4 + 0.6 * vLife);',
  '  float ring1 = smoothstep(0.72, 0.88, rr) * (1.0 - smoothstep(0.90, 1.0, rr));',
  '  float ring2 = smoothstep(0.34, 0.44, rr) * (1.0 - smoothstep(0.46, 0.58, rr)) * 0.5;',
  '  float ring3 = smoothstep(0.08, 0.16, rr) * (1.0 - smoothstep(0.17, 0.26, rr)) * 0.25;',
  '  float lifeFade = smoothstep(0.0, 0.08, vLife) * pow(1.0 - vLife, 1.35);',
  '  float a = (ring1 + ring2 + ring3) * lifeFade * uOpacity;',
  '  if (a < 0.004) discard;',
  '  vec3 col = uColor * (0.9 + 0.35 * ring1);',
  '  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

const SNOW_VERTEX_SHADER = [
  'attribute vec3 aBase;',
  'attribute vec4 aParams;',
  'uniform float uTime;',
  'uniform float uFallSpeed;',
  'uniform float uSway;',
  'uniform float uSwayFreq;',
  'uniform float uSize;',
  'uniform float uArea;',
  'uniform float uGroundY;',
  'uniform float uTopY;',
  'uniform vec3 uCenter;',
  'uniform vec2 uWind;',
  'varying vec2 vUv;',
  'varying float vAlpha;',
  'varying float vSeed;',
  'void main() {',
  '  float span = max(uTopY - uGroundY, 0.1);',
  '  float speed = uFallSpeed * (0.68 + 0.64 * aParams.x);',
  '  float fallen = mod(aBase.z * span + uTime * speed, span);',
  '  float y = uTopY - fallen;',
  '  float ph = aParams.y * 6.2831853;',
  '  float sw = uSwayFreq * (0.75 + 0.5 * aParams.x);',
  '  vec2 drift = vec2(',
  '    sin(uTime * sw + ph) * uSway + sin(uTime * sw * 0.43 + ph * 2.3) * uSway * 0.45,',
  '    cos(uTime * sw * 0.87 + ph * 1.7) * uSway * 0.85 + cos(uTime * sw * 0.37 + ph * 3.1) * uSway * 0.35',
  '  ) + uWind * (fallen * 0.19);',
  '  vec2 wxz = aBase.xy + drift;',
  '  wxz = uCenter.xz + mod(wxz - uCenter.xz + uArea, 2.0 * uArea) - uArea;',
  '  vec4 mv = viewMatrix * vec4(wxz.x, y, wxz.y, 1.0);',
  '  float depth = max(-mv.z, 0.1);',
  '  float size = uSize * (0.6 + 0.8 * aParams.z);',
  '  float spinDir = aParams.x > 0.5 ? 1.0 : -1.0;',
  '  float rot = uTime * (0.35 + aParams.w * 0.85) * spinDir + ph;',
  '  float cs = cos(rot);',
  '  float sn = sin(rot);',
  '  vec2 q = vec2(position.x * cs - position.y * sn, position.x * sn + position.y * cs);',
  '  mv.xy += q * size;',
  '  vec2 dd = abs(wxz - uCenter.xz) / uArea;',
  '  float edge = 1.0 - smoothstep(0.80, 1.0, max(dd.x, dd.y));',
  '  float yFade = smoothstep(-0.2, 0.8, y - uGroundY) * (1.0 - smoothstep(uTopY - 2.5, uTopY, y));',
  '  float nearFade = smoothstep(0.4, 1.4, depth);',
  '  vAlpha = edge * yFade * nearFade;',
  '  vUv = uv;',
  '  vSeed = ph;',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');

const SNOW_FRAGMENT_SHADER = [
  'varying vec2 vUv;',
  'varying float vAlpha;',
  'varying float vSeed;',
  'uniform vec3 uColor;',
  'uniform float uOpacity;',
  'void main() {',
  '  vec2 c = vUv * 2.0 - 1.0;',
  '  float r = length(c);',
  '  if (r > 1.0) discard;',
  '  float ang = atan(c.y, c.x);',
  '  float arms = pow(0.5 + 0.5 * cos(ang * 6.0 + vSeed), 3.0);',
  '  float soft = 1.0 - smoothstep(0.18, 0.95, r);',
  '  float core = exp(-r * r * 4.2);',
  '  float a = (core * 0.85 + soft * (0.34 + 0.42 * arms)) * vAlpha * uOpacity;',
  '  if (a < 0.004) discard;',
  '  vec3 col = uColor * (0.86 + 0.42 * core);',
  '  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

export const SHADER_SOURCES = Object.freeze({
  fogVertex: FOG_VERTEX_SHADER,
  fogFragment: FOG_FRAGMENT_SHADER,
  rainVertex: RAIN_VERTEX_SHADER,
  rainFragment: RAIN_FRAGMENT_SHADER,
  rippleVertex: RIPPLE_VERTEX_SHADER,
  rippleFragment: RIPPLE_FRAGMENT_SHADER,
  snowVertex: SNOW_VERTEX_SHADER,
  snowFragment: SNOW_FRAGMENT_SHADER,
});

/* ════════════════════════════════════════════════════════════════════════
   지오메트리 빌더 — 전부 1드로우콜 인스턴스 지오메트리(외부 텍스처 0)
   ════════════════════════════════════════════════════════════════════════ */
function buildFogGeometry(T, size) {
  const h = size / 2;
  const pos = new Float32Array([-h, 0, -h, h, 0, -h, h, 0, h, -h, 0, h]);
  const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const idx = new Uint16Array([0, 2, 1, 0, 3, 2]); // +Y 법선(위를 향하는 CCW)
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setIndex(new T.BufferAttribute(idx, 1));
  return geo;
}

function buildRainGeometry(T, count, o, rand) {
  const geo = new T.InstancedBufferGeometry();
  // 빗줄기 쿼드: x -0.5..0.5(폭), y 0..1(길이·머리→꼬리)
  const pos = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]);
  const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setIndex(new T.BufferAttribute(idx, 1));
  const aBase = new Float32Array(count * 3);
  const aParams = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    aBase[i * 3] = (rand() - 0.5) * 2 * o.area;
    aBase[i * 3 + 1] = (rand() - 0.5) * 2 * o.area;
    aBase[i * 3 + 2] = rand();
    aParams[i * 4] = rand();
    aParams[i * 4 + 1] = rand();
    aParams[i * 4 + 2] = rand();
    aParams[i * 4 + 3] = rand();
  }
  geo.setAttribute('aBase', new T.InstancedBufferAttribute(aBase, 3));
  geo.setAttribute('aParams', new T.InstancedBufferAttribute(aParams, 4));
  geo.instanceCount = count;
  return geo;
}

function buildRippleGeometry(T, count, rand) {
  const geo = new T.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2); // XZ 지면 평면 (+Y 법선)
  const aRand = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    aRand[i * 4] = rand();       // phase 0..1
    aRand[i * 4 + 1] = rand();   // rateMul
    aRand[i * 4 + 2] = rand();   // sizeMul
    aRand[i * 4 + 3] = rand();   // seed
  }
  geo.setAttribute('aRand', new T.InstancedBufferAttribute(aRand, 4));
  return { geometry: geo, aRand };
}

function buildSnowGeometry(T, count, o, rand) {
  const geo = new T.InstancedBufferGeometry();
  const pos = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
  const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setIndex(new T.BufferAttribute(idx, 1));
  const aBase = new Float32Array(count * 3);
  const aParams = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    aBase[i * 3] = (rand() - 0.5) * 2 * o.area;
    aBase[i * 3 + 1] = (rand() - 0.5) * 2 * o.area;
    aBase[i * 3 + 2] = rand();
    aParams[i * 4] = rand();
    aParams[i * 4 + 1] = rand();
    aParams[i * 4 + 2] = rand();
    aParams[i * 4 + 3] = rand();
  }
  geo.setAttribute('aBase', new T.InstancedBufferAttribute(aBase, 3));
  geo.setAttribute('aParams', new T.InstancedBufferAttribute(aParams, 4));
  geo.instanceCount = count;
  return geo;
}

/* ════════════════════════════════════════════════════════════════════════
   자원 레지스트리 · disposer (각 1회 · 멱등)
   ════════════════════════════════════════════════════════════════════════ */
function makeRegistry() {
  const geos = new Set();
  const mats = new Set();
  const instanced = new Set();
  return {
    geos, mats, instanced,
    geo(g) { if (g) geos.add(g); return g; },
    mat(m) { if (m) mats.add(m); return m; },
    inst(m) { if (m) instanced.add(m); return m; },
  };
}

function makeDisposer(group, reg, scene) {
  let disposed = false;
  let report = null;
  return {
    isDisposed() { return disposed; },
    dispose() {
      if (disposed) return report;
      disposed = true;
      let geometries = 0;
      let materials = 0;
      let instancedMeshes = 0;
      for (const m of reg.instanced) {
        if (m && typeof m.dispose === 'function') { m.dispose(); instancedMeshes += 1; }
      }
      for (const m of reg.mats) {
        if (m && typeof m.dispose === 'function') { m.dispose(); materials += 1; }
      }
      for (const g of reg.geos) {
        if (g && typeof g.dispose === 'function') { g.dispose(); geometries += 1; }
      }
      if (scene && typeof scene.remove === 'function') {
        try { scene.remove(group); } catch (e) { /* 호스트 scene 오류 무시 */ }
      }
      if (group && typeof group.clear === 'function') group.clear();
      else if (group && Array.isArray(group.children)) {
        while (group.children.length > 0) group.remove(group.children[group.children.length - 1]);
      }
      report = Object.freeze({ disposed: true, geometries, materials, instancedMeshes, removedFromScene: true });
      return report;
    },
  };
}

function copy3Raw(dst, src) {
  dst[0] = src[0]; dst[1] = src[1]; dst[2] = src[2];
}

/* ════════════════════════════════════════════════════════════════════════
   공개 빌더 — createWeatherSystem(THREE, scene, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createWeatherSystem(THREE, scene, opts) {
  assertThree(THREE);
  assertScene(scene);
  const o = normalizeWeatherOptions(opts);
  const reg = makeRegistry();
  const rand = makeRng(o.seed);

  const group = new THREE.Group();
  group.name = 'v47_weather_' + o.preset;
  group.position.set(0, o.groundY, 0);

  // ── 프리셋 mix 초기화 ──
  const state = {
    preset: o.preset,
    time: 0,
    center: [o.center[0], o.center[1]],
    groundY: o.groundY,
    mix: cloneWeatherMix(RESOLVED_PRESETS[o.preset]),
    transition: null,
  };

  const fogOverride = {
    color: o.fogColor ? o.fogColor.slice() : null,
    height: o.fogHeight,
    density: o.fogDensity,
  };

  /* ── 1) 높이 안개 레이어 ── */
  const fogGroup = new THREE.Group();
  fogGroup.name = 'v47_weather_fog_layers';
  group.add(fogGroup);
  const fogGeo = reg.geo(buildFogGeometry(THREE, o.fogSize));
  const fogUniforms = {
    uTime: { value: 0 },
    uWind: { value: [0, 0] },
    uFogColor: { value: [0, 0, 0] },
    uTintColor: { value: [0, 0, 0] },
    uTintStrength: { value: 0 },
    uFogDensity: { value: 0 },
    uFogHeight: { value: 1 },
    uGroundY: { value: o.groundY },
    uSeed: { value: (o.seed % 257) * 0.37 + 0.41 },
    uLayerGain: { value: FOG_LAYER_GAIN * (6 / o.fogLayers) },
  };
  const fogMaterial = reg.mat(new THREE.ShaderMaterial({
    uniforms: fogUniforms,
    vertexShader: FOG_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, FOG_FRAGMENT_SHADER),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  }));
  fogMaterial.name = 'v47_weather_fog_material';
  const fogHeights = fogLayerHeights(o.fogLayers);
  const fogMeshes = [];
  for (let i = 0; i < fogHeights.length; i += 1) {
    const layer = new THREE.Mesh(fogGeo, fogMaterial);
    layer.name = 'v47_weather_fog_layer_' + i;
    layer.position.y = fogHeights[i];
    layer.renderOrder = 6;
    layer.frustumCulled = false;
    fogGroup.add(layer);
    fogMeshes.push(layer);
  }

  /* ── 2) 비 — 1드로우콜 대각선 빗줄기 ── */
  const rainUniforms = {
    uTime: { value: 0 },
    uFallSpeed: { value: 19 },
    uSlant: { value: 0.25 },
    uLength: { value: 0.72 },
    uWidth: { value: 0.03 },
    uArea: { value: o.area },
    uGroundY: { value: o.groundY },
    uTopY: { value: o.groundY + o.ceiling },
    uCenter: { value: [state.center[0], o.groundY, state.center[1]] },
    uWind: { value: [0.86, 0.5] },
    uColor: { value: [1, 1, 1] },
    uOpacity: { value: 0 },
  };
  let rainMesh = null;
  if (o.rainCount > 0) {
    const rainGeo = reg.geo(buildRainGeometry(THREE, o.rainCount, o, rand));
    const rainMat = reg.mat(new THREE.ShaderMaterial({
      uniforms: rainUniforms,
      vertexShader: RAIN_VERTEX_SHADER,
      fragmentShader: compatFragmentShader(THREE, RAIN_FRAGMENT_SHADER),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }));
    rainMat.name = 'v47_weather_rain_material';
    rainMesh = new THREE.Mesh(rainGeo, rainMat);
    rainMesh.name = 'v47_weather_rain';
    rainMesh.renderOrder = 7;
    rainMesh.frustumCulled = false;
    group.add(rainMesh);
  }

  /* ── 3) 바닥 빗물 파문 — 1드로우콜 InstancedMesh 원형 파문 링 ── */
  const rippleUniforms = {
    uTime: { value: 0 },
    uRate: { value: 0 },
    uMaxRadius: { value: 0.62 },
    uColor: { value: [1, 1, 1] },
    uOpacity: { value: 0 },
  };
  let rippleMesh = null;
  let rippleRand = null;
  let rippleCycle = null;
  if (o.rippleCount > 0) {
    const built = buildRippleGeometry(THREE, o.rippleCount, rand);
    rippleRand = built.aRand;
    const rippleGeo = reg.geo(built.geometry);
    const rippleMat = reg.mat(new THREE.ShaderMaterial({
      uniforms: rippleUniforms,
      vertexShader: RIPPLE_VERTEX_SHADER,
      fragmentShader: compatFragmentShader(THREE, RIPPLE_FRAGMENT_SHADER),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }));
    rippleMat.name = 'v47_weather_ripple_material';
    rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, o.rippleCount);
    rippleMesh.name = 'v47_weather_ripples';
    rippleMesh.position.y = 0.03; // 지면 바로 위(그룹 y=groundY)
    rippleMesh.renderOrder = 3;
    rippleMesh.frustumCulled = false;
    group.add(rippleMesh);
    reg.inst(rippleMesh);
    rippleCycle = new Array(o.rippleCount).fill(NaN);
  }
  const ripMat4 = new THREE.Matrix4();

  /* ── 4) 눈 — 1드로우콜 회전/선회 눈송이 ── */
  const snowUniforms = {
    uTime: { value: 0 },
    uFallSpeed: { value: 1.45 },
    uSway: { value: 1.0 },
    uSwayFreq: { value: SNOW_SWAY_FREQ },
    uSize: { value: 0.095 },
    uArea: { value: o.area },
    uGroundY: { value: o.groundY },
    uTopY: { value: o.groundY + o.ceiling },
    uCenter: { value: [state.center[0], o.groundY, state.center[1]] },
    uWind: { value: [0.3, 0.15] },
    uColor: { value: [1, 1, 1] },
    uOpacity: { value: 0 },
  };
  let snowMesh = null;
  if (o.snowCount > 0) {
    const snowGeo = reg.geo(buildSnowGeometry(THREE, o.snowCount, o, rand));
    const snowMat = reg.mat(new THREE.ShaderMaterial({
      uniforms: snowUniforms,
      vertexShader: SNOW_VERTEX_SHADER,
      fragmentShader: compatFragmentShader(THREE, SNOW_FRAGMENT_SHADER),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }));
    snowMat.name = 'v47_weather_snow_material';
    snowMesh = new THREE.Mesh(snowGeo, snowMat);
    snowMesh.name = 'v47_weather_snow';
    snowMesh.renderOrder = 7;
    snowMesh.frustumCulled = false;
    group.add(snowMesh);
  }

  if (o.autoAdd) scene.add(group);
  const disposer = makeDisposer(group, reg, scene);

  /* ── 젖은 지면 콜백 상태 ── */
  let wetCb = o.onWetGround;
  let lastWet = null;

  function effectiveFog(m) {
    return {
      color: fogOverride.color || m.fogColor,
      height: fogOverride.height !== null ? fogOverride.height : m.fogHeight,
      density: fogOverride.density !== null ? fogOverride.density : m.fogDensity,
    };
  }

  function applyMix() {
    const m = state.mix;
    const t = state.time;
    const ef = effectiveFog(m);

    // 안개
    copy3Raw(fogUniforms.uFogColor.value, ef.color);
    copy3Raw(fogUniforms.uTintColor.value, m.tintColor);
    fogUniforms.uTintStrength.value = m.tintStrength;
    fogUniforms.uFogHeight.value = ef.height;
    fogUniforms.uFogDensity.value = ef.density;
    fogUniforms.uGroundY.value = state.groundY;
    fogUniforms.uTime.value = t;
    const fw = 0.2 + 0.9 * m.windStrength;
    fogUniforms.uWind.value[0] = m.windDirX * fw;
    fogUniforms.uWind.value[1] = m.windDirZ * fw;
    const fogVisible = ef.density > 0.001;
    for (const layer of fogMeshes) layer.visible = fogVisible;
    fogGroup.position.set(state.center[0], 0, state.center[1]);

    // 비
    const cx = state.center[0];
    const cz = state.center[1];
    const slant = m.rainSlant * (0.3 + 0.7 * m.windStrength);
    rainUniforms.uTime.value = t;
    rainUniforms.uCenter.value[0] = cx;
    rainUniforms.uCenter.value[1] = state.groundY;
    rainUniforms.uCenter.value[2] = cz;
    rainUniforms.uWind.value[0] = m.windDirX;
    rainUniforms.uWind.value[1] = m.windDirZ;
    rainUniforms.uSlant.value = slant;
    rainUniforms.uFallSpeed.value = m.rainSpeed;
    rainUniforms.uLength.value = m.rainLength;
    rainUniforms.uWidth.value = m.rainWidth;
    copy3Raw(rainUniforms.uColor.value, m.rainColor);
    rainUniforms.uOpacity.value = m.rainOpacity;
    if (rainMesh) rainMesh.visible = m.rainOpacity > 0.002;

    // 파문
    const rate = m.rippleRate * RIPPLE_RATE_SCALE;
    rippleUniforms.uTime.value = t;
    rippleUniforms.uRate.value = rate;
    rippleUniforms.uMaxRadius.value = m.rippleSize;
    copy3Raw(rippleUniforms.uColor.value, m.rippleColor);
    rippleUniforms.uOpacity.value = m.rippleOpacity;
    if (rippleMesh) rippleMesh.visible = m.rippleOpacity > 0.002 && rate > 0.0001;

    // 눈
    snowUniforms.uTime.value = t;
    snowUniforms.uCenter.value[0] = cx;
    snowUniforms.uCenter.value[1] = state.groundY;
    snowUniforms.uCenter.value[2] = cz;
    const sw = 0.15 + 0.6 * m.windStrength;
    snowUniforms.uWind.value[0] = m.windDirX * sw;
    snowUniforms.uWind.value[1] = m.windDirZ * sw;
    snowUniforms.uFallSpeed.value = m.snowSpeed;
    snowUniforms.uSway.value = m.snowSway * (0.5 + 0.7 * m.windStrength);
    snowUniforms.uSize.value = m.snowSize;
    copy3Raw(snowUniforms.uColor.value, m.snowColor);
    snowUniforms.uOpacity.value = m.snowOpacity;
    if (snowMesh) snowMesh.visible = m.snowOpacity > 0.002;
  }

  function updateRipples() {
    if (!rippleMesh || !rippleMesh.visible) return;
    const rate = rippleUniforms.uRate.value;
    const cx = state.center[0];
    const cz = state.center[1];
    const area = o.area;
    let dirty = false;
    for (let i = 0; i < o.rippleCount; i += 1) {
      const k = rippleRand[i * 4] + state.time * rate * (0.62 + 0.76 * rippleRand[i * 4 + 1]);
      const cyc = Math.floor(k);
      if (cyc !== rippleCycle[i]) {
        rippleCycle[i] = cyc;
        const hx = hash2(i + 1, cyc, o.seed);
        const hz = hash2(i + 1, cyc + 911, (o.seed ^ 0x5bd1e995) | 0);
        ripMat4.makeTranslation(cx + (hx - 0.5) * 2 * area, 0, cz + (hz - 0.5) * 2 * area);
        rippleMesh.setMatrixAt(i, ripMat4);
        dirty = true;
      }
    }
    if (dirty) rippleMesh.instanceMatrix.needsUpdate = true;
  }

  function wetPayload(transitioning) {
    const m = state.mix;
    return Object.freeze({
      preset: state.preset,
      transitioning,
      wetness: m.wetness,
      puddle: m.puddle,
      gloss: m.gloss,
      rain: m.rainOpacity,
      snow: m.snowOpacity,
      tint: [m.tintColor[0], m.tintColor[1], m.tintColor[2]],
      tintStrength: m.tintStrength,
    });
  }

  function emitWet(force) {
    if (typeof wetCb !== 'function') return;
    const m = state.mix;
    const transitioning = state.transition !== null;
    if (!force && lastWet) {
      const diff = Math.max(
        Math.abs(m.wetness - lastWet.wetness),
        Math.abs(m.puddle - lastWet.puddle),
        Math.abs(m.gloss - lastWet.gloss),
        Math.abs(m.rainOpacity - lastWet.rain),
        Math.abs(m.snowOpacity - lastWet.snow),
      );
      if (diff < WET_EPS && transitioning === lastWet.transitioning && state.preset === lastWet.preset) return;
    }
    lastWet = {
      wetness: m.wetness, puddle: m.puddle, gloss: m.gloss,
      rain: m.rainOpacity, snow: m.snowOpacity, transitioning,
      preset: state.preset,
    };
    try {
      wetCb(wetPayload(transitioning));
    } catch (e) { /* 호스트 콜백 오류가 날씨 갱신을 깨지 않게 삼킴 */ }
  }

  // 초기 유니폼 반영
  applyMix();
  emitWet(true);

  const stats = Object.freeze({
    geometries: reg.geos.size,
    materials: reg.mats.size,
    fogLayers: fogMeshes.length,
    rainInstances: o.rainCount,
    rippleInstances: o.rippleCount,
    snowInstances: o.snowCount,
    drawCalls: fogMeshes.length + (rainMesh ? 1 : 0) + (rippleMesh ? 1 : 0) + (snowMesh ? 1 : 0),
    fogMaxLayerY: fogHeights.length ? Math.max.apply(null, fogHeights) : 0,
  });

  function applyCenter(cx, cz) {
    state.center[0] = cx;
    state.center[1] = cz;
  }

  const handle = {
    kind: 'weather',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    preset: o.preset,
    seed: o.seed,
    groundY: o.groundY,
    group,
    meshes: Object.freeze({ fog: fogMeshes.slice(), rain: rainMesh, ripple: rippleMesh, snow: snowMesh }),
    fogGroup,
    uniforms: Object.freeze({ fog: fogUniforms, rain: rainUniforms, ripple: rippleUniforms, snow: snowUniforms }),
    stats,
    getWeather() { return state.preset; },
    getTime() { return state.time; },
    getState() {
      const m = state.mix;
      const ef = effectiveFog(m);
      return {
        id: 'weather',
        preset: state.preset,
        transitioning: state.transition !== null,
        transitionT: state.transition ? state.transition.t : 0,
        fadeSec: state.transition ? state.transition.dur : 0,
        time: state.time,
        center: [state.center[0], state.center[1]],
        groundY: state.groundY,
        mix: cloneWeatherMix(m),
        fog: {
          color: [ef.color[0], ef.color[1], ef.color[2]],
          height: ef.height,
          density: ef.density,
          override: {
            color: fogOverride.color ? [fogOverride.color[0], fogOverride.color[1], fogOverride.color[2]] : null,
            height: fogOverride.height,
            density: fogOverride.density,
          },
        },
        wet: { wetness: m.wetness, puddle: m.puddle, gloss: m.gloss },
        tint: { color: [m.tintColor[0], m.tintColor[1], m.tintColor[2]], strength: m.tintStrength },
      };
    },
    setWeather(weather, fadeSec) {
      if (disposer.isDisposed()) return false;
      if (typeof weather !== 'string' || !Object.prototype.hasOwnProperty.call(WEATHER_PRESETS, weather)) return false;
      let fade = fadeSec === undefined ? FADE_DEFAULT : fadeSec;
      if (!isFiniteNum(fade) || fade < 0) return false;
      fade = clamp(fade, FADE_RANGE[0], FADE_RANGE[1]);
      const target = RESOLVED_PRESETS[weather];
      if (weather === state.preset && state.transition === null) {
        state.mix = cloneWeatherMix(target);
        applyMix();
        emitWet(false);
        return true;
      }
      state.preset = weather;
      if (fade <= 0) {
        state.mix = cloneWeatherMix(target);
        state.transition = null;
      } else {
        state.transition = { from: cloneWeatherMix(state.mix), to: target, t: 0, dur: fade };
      }
      applyMix();
      emitWet(false);
      return true;
    },
    setFog(params) {
      if (disposer.isDisposed()) return false;
      if (!params || typeof params !== 'object' || Array.isArray(params)) return false;
      const next = { ...fogOverride };
      for (const k of Object.keys(params)) {
        if (k === 'fogColor' || k === 'color') {
          const v = params[k];
          if (v === null) next.color = null;
          else if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) next.color = hexToLinear(v);
          else return false;
        } else if (k === 'fogHeight' || k === 'height') {
          const v = params[k];
          if (v === null) next.height = null;
          else if (isFiniteNum(v) && v >= FOG_HEIGHT_RANGE[0] && v <= FOG_HEIGHT_RANGE[1]) next.height = v;
          else return false;
        } else if (k === 'fogDensity' || k === 'density') {
          const v = params[k];
          if (v === null) next.density = null;
          else if (isFiniteNum(v) && v >= FOG_DENSITY_RANGE[0] && v <= FOG_DENSITY_RANGE[1]) next.density = v;
          else return false;
        } else {
          return false;
        }
      }
      fogOverride.color = next.color;
      fogOverride.height = next.height;
      fogOverride.density = next.density;
      applyMix();
      return true;
    },
    setWetCallback(cb) {
      if (disposer.isDisposed()) return false;
      if (cb !== null && typeof cb !== 'function') return false;
      wetCb = cb;
      if (typeof cb === 'function') emitWet(true);
      return true;
    },
    getWetGround() {
      const m = state.mix;
      return {
        preset: state.preset,
        transitioning: state.transition !== null,
        wetness: m.wetness,
        puddle: m.puddle,
        gloss: m.gloss,
        rain: m.rainOpacity,
        snow: m.snowOpacity,
      };
    },
    setCenter(x, z) {
      if (disposer.isDisposed()) return false;
      let cx = x;
      let cz = z;
      if (Array.isArray(x) && z === undefined) { cx = x[0]; cz = x[1]; }
      else if (x && typeof x === 'object' && z === undefined) { cx = x.x; cz = x.z; }
      if (!isFiniteNum(cx) || !isFiniteNum(cz)) return false;
      applyCenter(cx, cz);
      applyMix();
      return true;
    },
    update(dt, cameraTargetXZ) {
      if (disposer.isDisposed()) return state.time;
      if (!isFiniteNum(dt) || dt < 0) return state.time;
      const step = Math.min(dt, MAX_DT);
      // 카메라 타깃 중심 이동(선택)
      if (cameraTargetXZ !== undefined && cameraTargetXZ !== null) {
        let cx = NaN;
        let cz = NaN;
        if (Array.isArray(cameraTargetXZ) && cameraTargetXZ.length >= 2) { cx = cameraTargetXZ[0]; cz = cameraTargetXZ[1]; }
        else if (typeof cameraTargetXZ === 'object') { cx = cameraTargetXZ.x; cz = cameraTargetXZ.z; }
        if (isFiniteNum(cx) && isFiniteNum(cz)) applyCenter(cx, cz);
      }
      state.time += step;
      let ended = false;
      if (state.transition) {
        const tr = state.transition;
        tr.t = Math.min(tr.dur, tr.t + step);
        const k = smoothstep(tr.t / tr.dur);
        state.mix = blendWeatherMix(tr.from, tr.to, k) || cloneWeatherMix(tr.to);
        if (tr.t >= tr.dur) {
          state.mix = cloneWeatherMix(tr.to);
          state.transition = null;
          ended = true;
        }
      }
      applyMix();
      updateRipples();
      emitWet(ended);
      return state.time;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   환경음 — Web Audio API 절차적 루프 (Node/headless 안전 폴백)
   ════════════════════════════════════════════════════════════════════════ */
export const AUDIO_LAYER_KEYS = Object.freeze(['rain', 'wind', 'fire', 'water', 'thunder']);
export const AUDIO_DEFAULTS = Object.freeze({
  masterVolume: 0.7,
  fireLevel: 0.35,
  waterLevel: 0.3,
  fadeSec: FADE_DEFAULT,
  seed: 4708,
  autoUnlock: true,
});
export const MAX_AUDIO_DT = 0.5;
export const VOLUME_RANGE = Object.freeze([0, 1]);

/** 프리셋의 환경음 레벨(비·바람·천둥). 알 수 없으면 null. */
export function resolveAudioMix(weatherKey) {
  if (typeof weatherKey !== 'string' || !Object.prototype.hasOwnProperty.call(WEATHER_PRESETS, weatherKey)) return null;
  const a = WEATHER_PRESETS[weatherKey].audio;
  return Object.freeze({ rain: a.rain, wind: a.wind, thunder: a.thunder });
}

export function blendAudioMix(a, b, t) {
  if (!a || typeof a !== 'object' || !b || typeof b !== 'object') return null;
  if (![a.rain, a.wind, a.thunder, b.rain, b.wind, b.thunder].every(isFiniteNum)) return null;
  if (!isFiniteNum(t) || t < 0 || t > 1) return null;
  return {
    rain: a.rain + (b.rain - a.rain) * t,
    wind: a.wind + (b.wind - a.wind) * t,
    thunder: a.thunder + (b.thunder - a.thunder) * t,
  };
}

export function normalizeAudioOptions(opts) {
  const label = 'createAmbientSoundscape';
  const o = assertOptionsObject(opts, [
    'preset', 'masterVolume', 'fireLevel', 'waterLevel', 'fadeSec', 'seed',
    'autoUnlock', 'gestureTarget', 'contextFactory',
  ], label);
  const preset = o.preset === undefined ? DEFAULT_WEATHER : o.preset;
  if (typeof preset !== 'string' || !Object.prototype.hasOwnProperty.call(WEATHER_PRESETS, preset)) {
    throw new RangeError(label + ': 알 수 없는 preset ' + String(preset));
  }
  const masterVolume = o.masterVolume === undefined ? AUDIO_DEFAULTS.masterVolume : readRange(o.masterVolume, VOLUME_RANGE, 'masterVolume', label);
  const fireLevel = o.fireLevel === undefined ? AUDIO_DEFAULTS.fireLevel : readRange(o.fireLevel, VOLUME_RANGE, 'fireLevel', label);
  const waterLevel = o.waterLevel === undefined ? AUDIO_DEFAULTS.waterLevel : readRange(o.waterLevel, VOLUME_RANGE, 'waterLevel', label);
  const fadeSec = o.fadeSec === undefined ? AUDIO_DEFAULTS.fadeSec : readRange(o.fadeSec, FADE_RANGE, 'fadeSec', label);
  const seed = o.seed === undefined ? AUDIO_DEFAULTS.seed : readIntRange(o.seed, SEED_RANGE, 'seed', label) >>> 0;
  let autoUnlock = AUDIO_DEFAULTS.autoUnlock;
  if (o.autoUnlock !== undefined) {
    if (typeof o.autoUnlock !== 'boolean') throw new TypeError(label + ': autoUnlock 는 불리언이어야 합니다');
    autoUnlock = o.autoUnlock;
  }
  let gestureTarget = null;
  if (o.gestureTarget !== undefined && o.gestureTarget !== null) {
    if (typeof o.gestureTarget !== 'object' || typeof o.gestureTarget.addEventListener !== 'function') {
      throw new TypeError(label + ': gestureTarget 은 addEventListener 가 있는 객체여야 합니다');
    }
    gestureTarget = o.gestureTarget;
  }
  let contextFactory = null;
  if (o.contextFactory !== undefined && o.contextFactory !== null) {
    if (typeof o.contextFactory !== 'function') throw new TypeError(label + ': contextFactory 는 함수여야 합니다');
    contextFactory = o.contextFactory;
  }
  return { preset, masterVolume, fireLevel, waterLevel, fadeSec, seed, autoUnlock, gestureTarget, contextFactory };
}

/** 결정론 노이즈 버퍼 채우기 — 'white' | 'pink' | 'brown' (Paul Kellet 핑크 필터). */
const noiseRandState = { s: 1 };
function nextNoise() {
  let s = noiseRandState.s;
  s ^= s << 13; s >>>= 0;
  s ^= s >>> 17;
  s ^= s << 5; s >>>= 0;
  noiseRandState.s = s;
  return s / 2147483648 - 1; // -1..1
}
function fillNoise(data, kind, seed) {
  noiseRandState.s = (seed >>> 0) || 0x9e3779b9;
  let b0 = 0; let b1 = 0; let b2 = 0; let b3 = 0; let b4 = 0; let b5 = 0; let b6 = 0;
  for (let i = 0; i < data.length; i += 1) {
    const w = nextNoise();
    let v;
    if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      v = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else if (kind === 'brown') {
      b0 = (b0 + 0.02 * w) / 1.02;
      v = b0 * 3.2;
    } else {
      v = w * 0.5;
    }
    data[i] = clamp(v, -1, 1);
  }
  return data;
}

/**
 * 첫 사용자 제스처 1회로 soundscape.unlock() 을 호출하는 바인딩(iOS Safari 대응).
 * target: addEventListener/removeEventListener 를 가진 객체(document, element 등). 실패 시 null.
 */
export function bindAmbientGestureUnlock(soundscape, target, opts) {
  if (!soundscape || typeof soundscape.unlock !== 'function') return null;
  if (!target || typeof target.addEventListener !== 'function') return null;
  const events = opts && Array.isArray(opts.events) && opts.events.length
    ? opts.events.slice()
    : ['pointerdown', 'touchstart', 'keydown', 'click'];
  let bound = 0;
  let detached = false;
  let observed = null;
  function unbind() {
    if (detached) return;
    detached = true;
    if (typeof target.removeEventListener === 'function') {
      for (const ev of events) { try { target.removeEventListener(ev, handler); } catch (e) { /* 무시 */ } }
    }
  }
  function handler() {
    let unlocked = false;
    try { soundscape.unlock(); } catch (e) { /* 무시 */ }
    try { unlocked = typeof soundscape.isUnlocked === 'function' && soundscape.isUnlocked() === true; } catch (e) { unlocked = false; }
    if (unlocked) { unbind(); return; }
    // running 확인 전에는 해제하지 않는다 — 첫 resume 실패/거부 후 다음 제스처에서 재시도 허용.
    const pending = typeof soundscape.pendingUnlock === 'function' ? soundscape.pendingUnlock() : null;
    if (pending && typeof pending.then === 'function') {
      if (pending !== observed) {
        observed = pending;
        pending.then((running) => {
          if (pending !== observed) return;
          observed = null;
          if (running) unbind();
        });
      }
    }
  }
  for (const ev of events) {
    try { target.addEventListener(ev, handler, { passive: true }); bound += 1; } catch (e) { /* 무시 */ }
  }
  return {
    events: Object.freeze(events.slice()),
    bound,
    unbind,
    isBound() { return !detached; },
  };
}

export function createAmbientSoundscape(opts) {
  const o = normalizeAudioOptions(opts);
  const rng = makeRng(o.seed);
  let disposed = false;
  let ctx = null;
  let graph = null;
  let gesture = null;
  let report = null;
  let resumePending = null;
  let resumeEpoch = 0;
  let crackleTimer = 0.2;
  let thunderTimer = 1.4;

  const state = {
    preset: o.preset,
    time: 0,
    mix: cloneAudioMix(resolveAudioMix(o.preset)),
    transition: null,
    supported: false,
    built: false,
    unlocked: false,
    resumeAttempts: 0,
    resumeErrors: 0,
    masterVolume: o.masterVolume,
    bursts: { crackle: 0, thunder: 0 },
    buildError: null,
  };

  function cloneAudioMix(m) { return { rain: m.rain, wind: m.wind, thunder: m.thunder }; }

  function applyGains() {
    if (!graph) return;
    const m = state.mix;
    const t = state.time;
    const setParam = (param, v) => {
      if (param && typeof param === 'object' && isFiniteNum(v)) param.value = clamp(v, 0, 4);
    };
    setParam(graph.master.gain, state.masterVolume);
    const rainG = m.rain * 0.9;
    const windG = m.wind * 0.75;
    const fireG = o.fireLevel;
    const waterG = o.waterLevel * 0.55;
    setParam(graph.layers.rain.gain.gain, rainG * (0.9 + 0.1 * Math.sin(t * 0.9)));
    setParam(graph.layers.wind.gain.gain, windG * (0.78 + 0.22 * Math.sin(t * 0.21 + 0.4) * Math.sin(t * 0.083)));
    setParam(graph.layers.wind.filters[0].frequency, 420 + 150 * Math.sin(t * 0.13) + 60 * Math.sin(t * 0.31 + 1.7));
    setParam(graph.layers.fire.gain.gain, fireG * (0.85 + 0.15 * Math.sin(t * 2.3) * Math.sin(t * 0.7)));
    setParam(graph.layers.water.gain.gain, waterG * (0.82 + 0.18 * Math.sin(t * 1.9)));
    setParam(graph.layers.water.filters[0].frequency, 1050 + 170 * Math.sin(t * 0.73 + 2.1));
  }

  function buildGraph(context) {
    const sr = isFiniteNum(context.sampleRate) && context.sampleRate > 0 ? context.sampleRate : 44100;
    const createdSources = [];
    const createdNodes = [];
    const trackSrc = (src) => { createdSources.push(src); createdNodes.push(src); return src; };
    const trackNode = (node) => { createdNodes.push(node); return node; };
    const rollback = () => {
      for (const s of createdSources) {
        try { if (s && typeof s.stop === 'function') s.stop(); } catch (e) { /* 무시 */ }
        try { if (s && typeof s.disconnect === 'function') s.disconnect(); } catch (e) { /* 무시 */ }
      }
      for (const n of createdNodes) {
        if (createdSources.indexOf(n) !== -1) continue;
        try { if (n && typeof n.disconnect === 'function') n.disconnect(); } catch (e) { /* 무시 */ }
      }
    };
    try {
      const master = trackNode(context.createGain());
      if (!master || typeof master !== 'object') throw new Error('createGain 실패');
      master.gain.value = state.masterVolume;
      master.connect(context.destination);
      let nodeCount = 1;

      function noiseBuffer(kind, seed) {
        const len = Math.max(2048, Math.floor(sr * 2));
        const buf = context.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        fillNoise(data, kind, seed);
        return buf;
      }
      function layer(kind, seed, filterDefs) {
        const src = trackSrc(context.createBufferSource());
        if (!src || typeof src !== 'object') throw new Error('createBufferSource 실패');
        src.buffer = noiseBuffer(kind, seed);
        src.loop = true;
        const filters = [];
        let prev = src;
        for (const fd of filterDefs) {
          const f = trackNode(context.createBiquadFilter());
          if (!f || typeof f !== 'object') throw new Error('createBiquadFilter 실패');
          f.type = fd.type;
          f.frequency.value = fd.freq;
          f.Q.value = fd.q === undefined ? 0.7 : fd.q;
          if (typeof prev.connect === 'function') prev.connect(f);
          filters.push(f);
          prev = f;
          nodeCount += 1;
        }
        const gain = trackNode(context.createGain());
        if (!gain || typeof gain !== 'object') throw new Error('createGain 실패');
        gain.gain.value = 0;
        if (typeof prev.connect === 'function') prev.connect(gain);
        if (typeof gain.connect === 'function') gain.connect(master);
        nodeCount += 2;
        if (typeof src.start === 'function') src.start();
        return { src, filters, gain };
      }

      const layers = {
        rain: layer('white', o.seed + 101, [{ type: 'highpass', freq: 850, q: 0.45 }, { type: 'lowpass', freq: 6800, q: 0.5 }]),
        wind: layer('pink', o.seed + 211, [{ type: 'bandpass', freq: 420, q: 0.85 }]),
        fire: layer('brown', o.seed + 307, [{ type: 'lowpass', freq: 170, q: 0.6 }]),
        water: layer('pink', o.seed + 409, [{ type: 'bandpass', freq: 1050, q: 0.7 }, { type: 'highpass', freq: 260, q: 0.5 }]),
      };

      const crackleLen = Math.max(256, Math.floor(sr * 0.06));
      const crackleBuf = context.createBuffer(1, crackleLen, sr);
      fillNoise(crackleBuf.getChannelData(0), 'white', o.seed + 503);
      const thunderLen = Math.max(1024, Math.floor(sr * 2.5));
      const thunderBuf = context.createBuffer(1, thunderLen, sr);
      fillNoise(thunderBuf.getChannelData(0), 'brown', o.seed + 601);
      nodeCount += 2;

      return { master, layers, crackleBuf, thunderBuf, nodeCount };
    } catch (e) {
      rollback();
      throw e;
    }
  }

  function spawnCrackle() {
    if (!ctx || !graph) return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = graph.crackleBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1400 + rng() * 2100;
      f.Q.value = 2.2;
      const gain = ctx.createGain();
      const t0 = isFiniteNum(ctx.currentTime) ? ctx.currentTime : 0;
      const peak = 0.04 + 0.22 * o.fireLevel;
      const g = gain.gain;
      if (typeof g.setValueAtTime === 'function') g.setValueAtTime(0.0001, t0);
      if (typeof g.exponentialRampToValueAtTime === 'function') {
        g.exponentialRampToValueAtTime(peak, t0 + 0.004);
        g.exponentialRampToValueAtTime(0.0001, t0 + 0.045 + rng() * 0.05);
      } else { g.value = peak; }
      src.connect(f);
      f.connect(gain);
      gain.connect(graph.master);
      if (typeof src.start === 'function') src.start(t0);
      return true;
    } catch (e) { return false; }
  }

  function spawnThunder() {
    if (!ctx || !graph) return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = graph.thunderBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 80 + rng() * 80;
      f.Q.value = 0.4;
      const gain = ctx.createGain();
      const t0 = isFiniteNum(ctx.currentTime) ? ctx.currentTime : 0;
      const peak = 0.12 + 0.34 * state.mix.thunder;
      const g = gain.gain;
      if (typeof g.setValueAtTime === 'function') g.setValueAtTime(0.0001, t0);
      if (typeof g.linearRampToValueAtTime === 'function') g.linearRampToValueAtTime(peak, t0 + 0.12);
      if (typeof g.exponentialRampToValueAtTime === 'function') g.exponentialRampToValueAtTime(0.0001, t0 + 2.2 + rng() * 1.4);
      src.connect(f);
      f.connect(gain);
      gain.connect(graph.master);
      if (typeof src.start === 'function') src.start(t0);
      return true;
    } catch (e) { return false; }
  }

  /** suspended · interrupted 등 running 이 아닌 상태에서 resume() 시도. 지연 결과는 epoch 로 무효화. */
  function safeResume(ac) {
    if (!ac) return false;
    if (ac.state === 'running') return true;
    if (ac.state === 'closed') return false;
    if (typeof ac.resume !== 'function') return false;
    if (resumePending) return true;
    try {
      const epoch = ++resumeEpoch;
      const p = ac.resume();
      if (p && typeof p.then === 'function') {
        resumePending = Promise.resolve(p).then(() => {
          if (resumeEpoch !== epoch) return false;
          resumePending = null;
          if (disposed || ctx !== ac) return false;
          state.unlocked = ac.state === 'running';
          return state.unlocked;
        }, () => {
          if (resumeEpoch !== epoch) return false;
          resumePending = null;
          if (disposed || ctx !== ac) return false;
          state.resumeErrors += 1;
          state.unlocked = false;
          return false;
        });
      }
      return true;
    } catch (e) {
      state.resumeErrors += 1;
      return false;
    }
  }

  function unlock() {
    if (disposed) return false;
    if (!ctx) {
      let created = null;
      try {
        if (o.contextFactory) {
          created = o.contextFactory();
        } else {
          const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
          created = typeof Ctor === 'function' ? new Ctor() : null;
        }
      } catch (e) { created = null; }
      if (!created) { state.supported = false; return false; }
      state.supported = true;
      try {
        graph = buildGraph(created);
        ctx = created;
        state.built = true;
        state.buildError = null;
      } catch (e) {
        state.buildError = String(e && e.message ? e.message : e);
        // 그래프 생성 실패 — 이미 만든 소스/노드는 buildGraph 가 정리, 소유 컨텍스트도 닫는다.
        try {
          if (typeof created.close === 'function') {
            const cp = created.close();
            if (cp && typeof cp.catch === 'function') cp.catch(() => {});
          }
        } catch (e2) { /* 무시 */ }
        ctx = null;
        graph = null;
        state.built = false;
        return false;
      }
      applyGains();
    }
    if (ctx.state === 'closed') { state.unlocked = false; return false; }
    state.resumeAttempts += 1;
    if (ctx.state !== 'running') {
      // suspended · interrupted 모두 resume() 시도(interrupted 는 iOS 백그라운드 복귀 후 상태)
      safeResume(ctx);
    }
    state.unlocked = ctx.state === 'running';
    return state.unlocked;
  }

  const handle = {
    kind: 'ambient_soundscape',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    unlock,
    setWeather(weather, fadeSec) {
      if (disposed) return false;
      if (typeof weather !== 'string' || !Object.prototype.hasOwnProperty.call(WEATHER_PRESETS, weather)) return false;
      let fade = fadeSec === undefined ? o.fadeSec : fadeSec;
      if (!isFiniteNum(fade) || fade < 0) return false;
      fade = clamp(fade, FADE_RANGE[0], FADE_RANGE[1]);
      const target = resolveAudioMix(weather);
      state.preset = weather;
      if (fade <= 0) {
        state.mix = cloneAudioMix(target);
        state.transition = null;
      } else {
        state.transition = { from: cloneAudioMix(state.mix), to: target, t: 0, dur: fade };
      }
      applyGains();
      return true;
    },
    setMasterVolume(v) {
      if (disposed) return false;
      if (!isFiniteNum(v) || v < VOLUME_RANGE[0] || v > VOLUME_RANGE[1]) return false;
      state.masterVolume = v;
      applyGains();
      return true;
    },
    update(dt) {
      if (disposed) return state.time;
      if (!isFiniteNum(dt) || dt < 0) return state.time;
      const step = Math.min(dt, MAX_AUDIO_DT);
      state.time += step;
      if (state.transition) {
        const tr = state.transition;
        tr.t = Math.min(tr.dur, tr.t + step);
        const k = smoothstep(tr.t / tr.dur);
        state.mix = blendAudioMix(tr.from, tr.to, k) || cloneAudioMix(tr.to);
        if (tr.t >= tr.dur) { state.mix = cloneAudioMix(tr.to); state.transition = null; }
      }
      applyGains();
      const running = !!ctx && state.built && ctx.state !== 'suspended' && ctx.state !== 'closed';
      if (running) {
        if (o.fireLevel > 0.01) {
          crackleTimer -= step;
          if (crackleTimer <= 0) {
            if (spawnCrackle()) state.bursts.crackle += 1;
            crackleTimer = (0.05 + rng() * 0.26) / Math.max(0.25, o.fireLevel);
          }
        }
        if (state.mix.thunder > 0.02) {
          thunderTimer -= step;
          if (thunderTimer <= 0) {
            if (spawnThunder()) state.bursts.thunder += 1;
            thunderTimer = (2.0 + rng() * 6.5) / Math.max(0.2, state.mix.thunder);
          }
        }
      }
      return state.time;
    },
    getState() {
      return {
        preset: state.preset,
        transitioning: state.transition !== null,
        transitionT: state.transition ? state.transition.t : 0,
        time: state.time,
        mix: cloneAudioMix(state.mix),
        supported: state.supported,
        built: state.built,
        unlocked: state.unlocked,
        resumePending: !!resumePending,
        resumeAttempts: state.resumeAttempts,
        resumeErrors: state.resumeErrors,
        buildError: state.buildError,
        masterVolume: state.masterVolume,
        fireLevel: o.fireLevel,
        waterLevel: o.waterLevel,
        bursts: { crackle: state.bursts.crackle, thunder: state.bursts.thunder },
      };
    },
    isSupported() { return state.supported; },
    isUnlocked() { return state.unlocked; },
    pendingUnlock() { return resumePending; },
    dispose() {
      if (disposed) return report;
      disposed = true;
      resumeEpoch += 1;
      resumePending = null;
      if (gesture) { try { gesture.unbind(); } catch (e) { /* 무시 */ } gesture = null; }
      let nodes = 0;
      try {
        if (graph) {
          for (const key of ['rain', 'wind', 'fire', 'water']) {
            const L = graph.layers[key];
            if (!L) continue;
            try { if (L.src && typeof L.src.stop === 'function') L.src.stop(); } catch (e) { /* 무시 */ }
            try { if (L.src && typeof L.src.disconnect === 'function') L.src.disconnect(); } catch (e) { /* 무시 */ }
            for (const f of L.filters) {
              try { if (typeof f.disconnect === 'function') f.disconnect(); } catch (e) { /* 무시 */ }
              nodes += 1;
            }
            try { if (L.gain && typeof L.gain.disconnect === 'function') L.gain.disconnect(); } catch (e) { /* 무시 */ }
            nodes += 1;
          }
          try { if (graph.master && typeof graph.master.disconnect === 'function') graph.master.disconnect(); } catch (e) { /* 무시 */ }
          nodes += 1;
        }
      } catch (e) { /* 무시 */ }
      let closed = false;
      try {
        if (ctx && typeof ctx.close === 'function') {
          const p = ctx.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
          closed = true;
        }
      } catch (e) { /* 무시 */ }
      state.unlocked = false;
      report = Object.freeze({ disposed: true, nodes, closed });
      return report;
    },
    isDisposed() { return disposed; },
  };

  if (o.autoUnlock) {
    const target = o.gestureTarget || (typeof globalThis !== 'undefined' && globalThis.document ? globalThis.document : null);
    if (target && typeof target.addEventListener === 'function') gesture = bindAmbientGestureUnlock(handle, target);
  }
  return handle;
}

export default {
  MODULE_ID, MODULE_VERSION,
  WEATHER_KEYS, WEATHER_PRESETS, DEFAULT_WEATHER, WEATHER_DEFAULTS,
  FOG_HEIGHT_MAX, FOG_LAYER_MAX_Y, FADE_DEFAULT, FADE_RANGE, MAX_DT, RIPPLE_RATE_SCALE,
  AUDIO_LAYER_KEYS, AUDIO_DEFAULTS, MAX_AUDIO_DT,
  SHADER_SOURCES, fogLayerHeights, resolveWeatherMix, blendWeatherMix, cloneWeatherMix,
  normalizeWeatherOptions, createWeatherSystem,
  resolveAudioMix, blendAudioMix, normalizeAudioOptions,
  createAmbientSoundscape, bindAmbientGestureUnlock,
};
