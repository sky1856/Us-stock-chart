// darkchoco_mobile_lite_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 「모바일 경량 상용화급 엔진」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~5탄 파일 무수정 · THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(전부 절차 생성) · Math.random 없음 · DOM 전역 없음 · 결정론.
// 목적: iPhone Safari(390×844) · Android 에서도 튕김·발열·프레임 드랍 없이 7등신 PBR 영웅과 이펙트를 돌리는 모바일 전용 경량 파이프라인.
//
//  ■ ① MobileTextureBudgetV49 — createMobileTextureBudget(THREE, opts) — VRAM 하드캡 & 텍스처 다운샘플러
//    · 총 VRAM 예산(기본 96MB · 128MB 선택 = TEXTURE_BUDGET_PRESETS)을 1바이트 단위로 추적한다.
//    · register(texture, { key?, role?, pinned? }) → id.  role: albedo | normal | roughness | emissive | mask | ui | other.
//        · role 별 상한: albedo/emissive/mask/ui/other = maxTextureSize(기본 512) · normal = maxTextureSize / normalDivisor(기본 2 → 256) ·
//          roughness = maxTextureSize / roughnessDivisor(기본 2 → 256).  상한을 넘으면 등록 즉시 자동 다운스케일.
//    · 다운스케일 대상: (a) DataTexture(Uint8) → 박스(면적 가중) 필터로 리샘플한 새 픽셀 데이터로 image 교체 ·
//      (b) 캔버스/이미지 텍스처 → OffscreenCanvas 또는 image.ownerDocument 캔버스에 drawImage 축소 후 image 교체.  GPU 재업로드는 texture.needsUpdate.
//    · enforceBudget(frame?) / gc(frame?) — 예산 이내면 모듈 상수 ZERO_ENFORCE 를 그대로 반환(할당 0 · 순회 0 오버헤드).
//      예산 초과 시: ① idempotent(미사용) 텍스처를 LRU 순으로 해제(lruIdleFrames 프레임 이상 손대지 않은 것)
//                   ② 가장 큰 비고정 텍스처를 절반 해상도로 한 단계 다운스케일(반복)
//                   ③ 그래도 초과면 가장 오래된 비고정 텍스처부터 LRU 해제(하드캡) — 전부 pinned 면 overBudget=true 로 보고.
//    · 런타임: register · touch(texture|id, frame?) · beginFrame(frame?) · downscale(id, targetMax) · applyCaps() · enforceBudget(frame?) · gc ·
//              evict(id) · disposeEntry(id) · setBudgetMB(mb) · stats() · getEntries() · disposeAll()(멱등).
//    · 순수 함수: estimateTextureBytes(w,h,channels,bytesPerChannel,mipmapped) · downscaledSize(w,h,targetMax) · floorPow2(n) ·
//                isPowerOfTwo(n) · roleCapFor(role, options) · downsamplePixelData(src,sw,sh,channels,dw,dh)
//
//  ■ ② AdaptiveResolutionScalerV49 — createAdaptiveResolutionScaler(opts) — 동적 DPR 스케일러 & 프레임 방어기
//    · 최근 windowSize(기본 30)프레임의 프레임타임 p95(선형보간 백분위)를 매 record 마다 감시한다.
//    · pixelRatio 단계: 1.5 → 1.25 → 1.0 → 0.85 (PIXEL_RATIO_STEPS · options.steps 로 대체 가능, 내림차순 검증).
//    · 창이 새로 채워지는 경계(30프레임마다)에서 판정:
//        · p95 > downThresholdMs(16.6) 가 downStreakWindows(기본 2)창 연속 → 한 단계 하향
//        · p95 < upThresholdMs(13.2) 가 upStreakWindows(기본 3)창 연속 → 한 단계 복구(히스테리시스 대역 13.2~16.6ms 는 유지 → 깜빡임 방지)
//        · 최저 단계(0.85)에서도 p95 > downThresholdMs 가 지속되면 안정 30fps 페이싱 모드(targetFps 30 · frameIntervalMs 33.33)로 전환
//        · 어떤 단계든 p95 > severeMs(30) 가 쿨다운 밖에서 관측되면 한 단계 즉시 하향(급격한 스파이크 방어)
//    · 변경 후 minHoldFrames(기본 30) 동안은 재판정하지 않는다(쿨다운).
//    · 런타임: record(frameMs, frameIndex?) → 스냅샷 · reset() · getPixelRatio() · getLevel() · getTargetFps() · getFrameIntervalMs() ·
//              apply(renderer) · getState() · stats() · dispose().
//    · 순수 함수: computeFrameP95(values, n) · percentileOfSorted(sorted, n, q).
//
//  ■ ③ MobileLODControllerV49 — createMobileLODController(opts) — 거리 기반 3단계 LOD & 드로우콜 버짓
//    · 기본 임계: high <14m · mid <26m · low >=26m (LOD_DEFAULTS · highDist/midDist/hysteresis 경계 히스테리시스 기본 1.2m).
//    · LOD 프로필(LOD_PROFILES): high = 그림자 ON · 세부 장식 ON · 파티클 1.0 · 애니메이션 60Hz /
//                               mid  = 그림자 OFF · 세부 장식 OFF · 파티클 0.6 · 애니메이션 30Hz /
//                               low  = 그림자 OFF · 세부 장식 OFF · 파티클 0.3 · 애니메이션 15Hz /
//                               hidden = 예산 초과 컬링(그리지 않음 · 애니메이션 정지).
//    · addTarget({ position, radius?, priority?, drawCalls?, triangles?, object?, detailNodes?, mixer?, onLod?, onAnimation?, managesShadow? })
//        → id.  object(THREE.Object3D)의 메시 castShadow · detailNodes 표시 · object.visible 를 LOD/컬링에 맞춰 적용한다.
//    · update(cameraOrPos, dtMs, frameIndex?) → { counts{high,mid,low,hidden}, drawCalls, triangles, culled, overBudget, animSteps }.
//        · 프레임당 최대 드로우콜 maxDrawCalls(기본 35) · 최대 트라이앵글 maxTriangles(기본 65k) 예산 가드:
//          초과하면 low → mid → high 순으로 (같은 레벨 안에선 priority 낮은 것 → 먼 것 순) 숨겨 예산 안에 맞춘다.
//        · 애니메이션 스로틀: 각 타깃의 누적 dt 가 1000/animHz 를 넘을 때만 mixer.update / onAnimation 이 실행된다.
//    · 런타임: addTarget · removeTarget · clear · update · getTargetState(id) · setBudget · getBudget · stats · dispose.
//    · 순수 함수: lodLevelForDistance(dist, highDist, midDist, prevLevel, hysteresis) · lodProfileFor(levelName|number).
//
//  ■ ④ MobileSafeRenderPassV49 — createMobileSafeRenderPass(THREE, opts) — iOS Safari WebGL2 안전 셰이더 & 배칭 헬퍼
//    · HalfFloat/MRT/다중 렌더타깃 미사용 · 단일 패스 블룸프리 글로우(가산) · 저비용 접촉 그림자 · InstancedMesh 배칭.
//    · configureRenderer(renderer) — sRGB 출력 · PCF(저비용) 그림자 · capabilities 요약 반환(HalfFloat false · MRT false).
//    · createGlowBatch(THREE, { capacity, parent, renderOrder }) → 1드로우콜 가산 글로우(InstancedBufferGeometry + 셰이더 빌보드).
//        add({ position, color?, size?, intensity? }) · setGlow(i, spec) · removeGlow(i) · clear · stats · dispose.
//    · createContactShadowBatch(THREE, { capacity, parent, renderOrder }) → 1드로우콜 접촉 그림자(바닥 XZ 쿼드 · 절차 방사 감쇠).
//        add({ x,y,z | position, radius, opacity, yaw? }) · setShadow(i, spec) · removeShadow(i) · clear · stats · dispose.
//    · createInstanceBatch(THREE, geometry, material, { capacity, parent, castShadow, receiveShadow, ownsResources }) → InstancedMesh 배칭 유틸.
//        add({ position|x,y,z, rotationY?, scale?, quaternion?, matrix? }) · setAt · setMatrixAt · removeAt · setCount · finalize · clear · stats · dispose.
//    · isMobileSafeShaderSource(src) — gl_FragData / EXT_draw_buffers / EXT_color_buffer_half_float 사용 시 false.
//    · 셰이더 소스: GLOW_VERTEX_SHADER · GLOW_FRAGMENT_SHADER · CONTACT_VERTEX_SHADER · CONTACT_FRAGMENT_SHADER · MOBILE_SAFE_SHADERS.
//
//  · 생성 옵션은 전부 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시하거나 범위로 클램프(예외 없음).
//  · 검증: qa/test_darkchoco_v49_mobile_lite.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_mobile_lite_preview.html + qa/smoke_darkchoco_v49_mobile_lite.py (Playwright iPhone UA WebGL2 + 1920×1080 실렌더 시트)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_mobile_lite_v49';
export const MODULE_VERSION = '49.0.0';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => isFiniteNum(v) && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isFn = (v) => typeof v === 'function';
const round3 = (v) => Math.round(v * 1000) / 1000;
function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function parseColor(v, name, label) {
  if (isFiniteNum(v) && v >= 0 && v <= 0xffffff) {
    const n = Math.floor(v);
    return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
  }
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) {
    const n = parseInt(v.slice(1), 16);
    return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
  }
  throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열 또는 0xRRGGBB 숫자여야 합니다');
}
/** 색 인자(런타임 관대) — 실패 시 기본색 반환. */
function parseColorLoose(v, fallback) {
  try { return parseColor(v, 'color', 'runtime'); } catch (e) { return fallback; }
}

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function readNumOpt(o, key, range, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + key + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + key + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntOpt(o, key, range, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (!isFiniteNum(v) || !isInt(v)) throw new TypeError(label + ': ' + key + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + key + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readBoolOpt(o, key, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  if (typeof o[key] !== 'boolean') throw new TypeError(label + ': ' + key + ' 는 boolean 이어야 합니다');
  return o[key];
}
function readFnOpt(o, key, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  if (!isFn(o[key])) throw new TypeError(label + ': ' + key + ' 는 함수여야 합니다');
  return o[key];
}
function readVec3(v, name, label) {
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) return { x: v[0], y: v[1], z: v[2] };
  if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) return { x: v.x, y: v.y, z: v.z };
  throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개 배열([x,y,z]) 또는 {x,y,z} 여야 합니다');
}
function readVec3Loose(v) {
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) return { x: v[0], y: v[1], z: v[2] };
  if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) return { x: v.x, y: v.y, z: v.z };
  return null;
}
function compatFragmentShader(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}
function assertThree(THREE, ctors, consts, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  for (const k of consts) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 상수가 필요합니다');
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① MobileTextureBudgetV49 — VRAM 하드캡 & 텍스처 다운샘플러
   ════════════════════════════════════════════════════════════════════════ */
export const TEXTURE_BUDGET_PRESETS = Object.freeze({ lite: 96, standard: 128 });
export const TEXTURE_ROLES = Object.freeze(['albedo', 'normal', 'roughness', 'emissive', 'mask', 'ui', 'other']);
export const TEXTURE_ROLE_DIVISOR = Object.freeze({
  albedo: null, normal: 'normalDivisor', roughness: 'roughnessDivisor', emissive: null, mask: null, ui: null, other: null,
});
export const TEXTURE_BUDGET_DEFAULTS = Object.freeze({
  budgetMB: 96, maxTextureSize: 512, normalDivisor: 2, roughnessDivisor: 2, minTextureSize: 32, lruIdleFrames: 180,
});
export const TEXTURE_BUDGET_RANGES = Object.freeze({
  budgetMB: Object.freeze([48, 192]),
  maxTextureSize: Object.freeze([64, 2048]),
  normalDivisor: Object.freeze([1, 4]),
  roughnessDivisor: Object.freeze([1, 4]),
  minTextureSize: Object.freeze([8, 256]),
  lruIdleFrames: Object.freeze([1, 1000000]),
});
const TEXTURE_BUDGET_OPT_KEYS = ['budgetMB', 'maxTextureSize', 'normalDivisor', 'roughnessDivisor', 'minTextureSize', 'lruIdleFrames', 'onEvict', 'onDownscale'];
const TEXTURE_REGISTER_OPT_KEYS = ['key', 'role', 'pinned'];

export function isPowerOfTwo(n) {
  return isInt(n) && n > 0 && (n & (n - 1)) === 0;
}
/** n 이하 가장 큰 2의 거듭제곱(1 미만은 1). */
export function floorPow2(n) {
  if (!isFiniteNum(n) || n < 1) return 1;
  let p = 1;
  while (p * 2 <= n) p *= 2;
  return p;
}
/** 텍스처 바이트 수 추정(밉맵 4/3 · 2의 거듭제곱 텍스처만). */
export function estimateTextureBytes(width, height, channels = 4, bytesPerChannel = 1, mipmapped = false) {
  if (!isFiniteNum(width) || !isFiniteNum(height) || width < 1 || height < 1) return 0;
  const w = Math.round(width);
  const h = Math.round(height);
  const base = w * h * channels * bytesPerChannel;
  if (!mipmapped) return base;
  return isPowerOfTwo(w) && isPowerOfTwo(h) ? Math.round((base * 4) / 3) : base;
}
/** 긴 변이 targetMax 이하가 되도록 축소할 크기. 2의 거듭제곱 텍스처는 2의 거듭제곱으로 떨어진다. */
export function downscaledSize(w, h, targetMax) {
  if (!isFiniteNum(w) || !isFiniteNum(h) || w < 1 || h < 1 || !isFiniteNum(targetMax)) {
    return Object.freeze({ width: 1, height: 1, ratio: 1 });
  }
  const maxDim = Math.max(w, h);
  if (targetMax <= 0 || maxDim <= targetMax) {
    return Object.freeze({ width: Math.round(w), height: Math.round(h), ratio: 1 });
  }
  const potInput = isPowerOfTwo(w) && isPowerOfTwo(h);
  // 2의 거듭제곱 텍스처는 2의 거듭제곱 상한으로 떨어뜨리고, 비-POT 텍스처는 targetMax 를 그대로 비율 축소한다.
  let target = potInput ? (isPowerOfTwo(targetMax) ? targetMax : floorPow2(targetMax)) : targetMax;
  if (target < 1) target = 1;
  const scale = target / maxDim;
  let tw = Math.max(1, Math.round(w * scale));
  let th = Math.max(1, Math.round(h * scale));
  if (potInput) {
    tw = Math.min(target, Math.max(1, floorPow2(tw)));
    th = Math.min(target, Math.max(1, floorPow2(th)));
  }
  return Object.freeze({ width: tw, height: th, ratio: (tw * th) / (w * h) });
}
/** role 별 최대 해상도 상한(2의 거듭제곱). normal/roughness 는 divisor 로 절반 해상도. */
export function roleCapFor(role, options) {
  const r = TEXTURE_ROLES.indexOf(role) >= 0 ? role : 'other';
  const o = options || {};
  const maxSize = isFiniteNum(o.maxTextureSize) ? o.maxTextureSize : TEXTURE_BUDGET_DEFAULTS.maxTextureSize;
  const minSize = isFiniteNum(o.minTextureSize) ? o.minTextureSize : TEXTURE_BUDGET_DEFAULTS.minTextureSize;
  const divKey = TEXTURE_ROLE_DIVISOR[r];
  let div = 1;
  if (divKey) div = isFiniteNum(o[divKey]) ? o[divKey] : TEXTURE_BUDGET_DEFAULTS[divKey];
  let cap = floorPow2(maxSize / div);
  if (cap < minSize) cap = floorPow2(minSize);
  if (cap < 1) cap = 1;
  if (cap > maxSize) cap = floorPow2(maxSize);
  return cap;
}

/**
 * 픽셀 데이터 박스(면적 가중) 다운샘플 — 순수 함수.  Uint8Array / Uint8ClampedArray 입력 → Uint8Array 출력.
 * channels: 1~4.  같은 크기면 복사본을 반환한다.
 */
export function downsamplePixelData(src, sw, sh, channels, dw, dh) {
  if (!src || typeof src.length !== 'number' || !isInt(sw) || !isInt(sh) || !isInt(dw) || !isInt(dh)
    || sw < 1 || sh < 1 || dw < 1 || dh < 1 || !isInt(channels) || channels < 1 || channels > 4) {
    throw new TypeError('downsamplePixelData: 잘못된 인자');
  }
  if (src.length !== sw * sh * channels) throw new RangeError('downsamplePixelData: src 길이 불일치');
  const out = new Uint8Array(dw * dh * channels);
  if (dw === sw && dh === sh) {
    for (let i = 0; i < out.length; i += 1) out[i] = src[i];
    return out;
  }
  const sx = sw / dw;
  const sy = sh / dh;
  for (let dy = 0; dy < dh; dy += 1) {
    const fy0 = dy * sy;
    const fy1 = (dy + 1) * sy;
    const iy0 = Math.floor(fy0);
    let iy1 = Math.ceil(fy1);
    if (iy1 > sh) iy1 = sh;
    for (let dx = 0; dx < dw; dx += 1) {
      const fx0 = dx * sx;
      const fx1 = (dx + 1) * sx;
      const ix0 = Math.floor(fx0);
      let ix1 = Math.ceil(fx1);
      if (ix1 > sw) ix1 = sw;
      const area = (fy1 - fy0) * (fx1 - fx0);
      const o = (dy * dw + dx) * channels;
      const sums = [0, 0, 0, 0];
      for (let y = iy0; y < iy1; y += 1) {
        const wy = Math.min(fy1, y + 1) - Math.max(fy0, y);
        if (wy <= 0) continue;
        for (let x = ix0; x < ix1; x += 1) {
          const wx = Math.min(fx1, x + 1) - Math.max(fx0, x);
          if (wx <= 0) continue;
          const w = wx * wy;
          const s = (y * sw + x) * channels;
          for (let c = 0; c < channels; c += 1) sums[c] += src[s + c] * w;
        }
      }
      const inv = area > 0 ? 1 / area : 0;
      for (let c = 0; c < channels; c += 1) {
        const v = Math.round(sums[c] * inv);
        out[o + c] = v < 0 ? 0 : (v > 255 ? 255 : v);
      }
    }
  }
  return out;
}

function channelsForFormat(THREE, format) {
  if (format === undefined || format === null) return 4;
  if (format === THREE.RGBAFormat) return 4;
  if (format === THREE.RGBFormat) return 3;
  if (format === THREE.RGFormat) return 2;
  if (format === THREE.LuminanceAlphaFormat) return 2;
  if (format === THREE.RedFormat || format === THREE.LuminanceFormat || format === THREE.AlphaFormat) return 1;
  if (format === THREE.DepthFormat || format === THREE.DepthStencilFormat) return 4;
  return 4;
}
function bytesPerChannelForType(THREE, type) {
  if (type === THREE.FloatType) return 4;
  if (type === THREE.HalfFloatType) return 2;
  if (type === THREE.UnsignedShortType || type === THREE.ShortType) return 2;
  if (type === THREE.UnsignedIntType || type === THREE.IntType) return 4;
  return 1;
}
function textureBytesInternal(THREE, texture, w, h) {
  if (!isFiniteNum(w) || !isFiniteNum(h) || w < 1 || h < 1) return 0;
  const ch = channelsForFormat(THREE, texture.format);
  const bpc = bytesPerChannelForType(THREE, texture.type);
  const mip = texture.generateMipmaps !== false;
  return estimateTextureBytes(w, h, ch, bpc, mip);
}
function readTextureSize(texture) {
  const img = texture && texture.image;
  if (!img) return null;
  let w = img.width;
  let h = img.height;
  if ((!isFiniteNum(w) || !isFiniteNum(h)) && isFiniteNum(img.videoWidth)) { w = img.videoWidth; h = img.videoHeight; }
  if (!isFiniteNum(w) || !isFiniteNum(h) || w < 1 || h < 1) return null;
  return { width: Math.round(w), height: Math.round(h) };
}
/** 캔버스/이미지 텍스처를 dw×dh 캔버스로 축소(drawImage). 캔버스를 만들 수 없으면 null. */
function resampleCanvasImage(image, dw, dh) {
  let canvas = null;
  try {
    if (typeof OffscreenCanvas === 'function') canvas = new OffscreenCanvas(dw, dh);
  } catch (e) { canvas = null; }
  if (!canvas && image && image.ownerDocument && isFn(image.ownerDocument.createElement)) {
    canvas = image.ownerDocument.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
  }
  if (!canvas || !isFn(canvas.getContext)) return null;
  let ctx = null;
  try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
  if (!ctx || !isFn(ctx.drawImage)) return null;
  ctx.imageSmoothingEnabled = true;
  try { ctx.drawImage(image, 0, 0, dw, dh); } catch (e) { return null; }
  return canvas;
}

const ZERO_ENFORCE = Object.freeze({
  frame: 0, usedBytes: 0, budgetBytes: 0, downscales: 0, evictions: 0, overBudget: false, skipped: true,
});

export function normalizeTextureBudgetOptions(opts) {
  const L = 'MobileTextureBudgetV49';
  const o = assertOptionKeys(opts, TEXTURE_BUDGET_OPT_KEYS, L);
  const def = TEXTURE_BUDGET_DEFAULTS;
  const rg = TEXTURE_BUDGET_RANGES;
  const out = {
    budgetMB: readNumOpt(o, 'budgetMB', rg.budgetMB, def.budgetMB, L),
    maxTextureSize: readIntOpt(o, 'maxTextureSize', rg.maxTextureSize, def.maxTextureSize, L),
    normalDivisor: readIntOpt(o, 'normalDivisor', rg.normalDivisor, def.normalDivisor, L),
    roughnessDivisor: readIntOpt(o, 'roughnessDivisor', rg.roughnessDivisor, def.roughnessDivisor, L),
    minTextureSize: readIntOpt(o, 'minTextureSize', rg.minTextureSize, def.minTextureSize, L),
    lruIdleFrames: readIntOpt(o, 'lruIdleFrames', rg.lruIdleFrames, def.lruIdleFrames, L),
    onEvict: readFnOpt(o, 'onEvict', null, L),
    onDownscale: readFnOpt(o, 'onDownscale', null, L),
  };
  if (out.minTextureSize > out.maxTextureSize) throw new RangeError(L + ': minTextureSize 는 maxTextureSize 이하여야 합니다');
  return out;
}

export function createMobileTextureBudget(THREE, opts) {
  const L = 'MobileTextureBudgetV49';
  assertThree(THREE, ['DataTexture'], ['RGBAFormat', 'UnsignedByteType', 'FloatType'], L);
  const o = normalizeTextureBudgetOptions(opts);
  const entries = new Map();
  const idByTexture = new WeakMap();
  let seq = 0;
  let frame = 0;
  let usedBytes = 0;
  let budgetBytesMax = Math.round(o.budgetMB * 1024 * 1024);
  let downscaleCount = 0;
  let evictionCount = 0;
  let bytesSaved = 0;
  let registerCount = 0;
  let disposed = false;
  let disposeReport = null;

  function snapshotEntry(e) {
    return Object.freeze({
      id: e.id, key: e.key, role: e.role, pinned: e.pinned, width: e.width, height: e.height,
      bytes: e.bytes, lastUseFrame: e.lastUseFrame, downscales: e.downscales, origWidth: e.origW, origHeight: e.origH,
    });
  }
  function findEntry(idOrTexture) {
    if (typeof idOrTexture === 'string') return entries.get(idOrTexture) || null;
    if (idOrTexture && typeof idOrTexture === 'object') {
      const id = idByTexture.get(idOrTexture);
      return id ? (entries.get(id) || null) : null;
    }
    return null;
  }
  function register(texture, regOpts) {
    if (disposed) throw new Error(L + ': budget is disposed');
    if (!texture || typeof texture !== 'object' || (!texture.isTexture && !texture.image)) {
      throw new TypeError(L + ': register 에는 THREE.Texture 가 필요합니다');
    }
    const ro = assertOptionKeys(regOpts, TEXTURE_REGISTER_OPT_KEYS, L + '.register');
    const size = readTextureSize(texture);
    if (!size) throw new TypeError(L + ': 텍스처 크기를 읽을 수 없습니다');
    const role = ro.role === undefined ? 'other' : ro.role;
    if (TEXTURE_ROLES.indexOf(role) < 0) throw new TypeError(L + ': 알 수 없는 role ' + String(role));
    const pinned = ro.pinned === undefined ? false : ro.pinned;
    if (typeof pinned !== 'boolean') throw new TypeError(L + ': pinned 는 boolean 이어야 합니다');
    let id;
    if (ro.key !== undefined) {
      if (typeof ro.key !== 'string' || ro.key.length === 0) throw new TypeError(L + ': key 는 비어 있지 않은 문자열이어야 합니다');
      id = ro.key;
    } else {
      seq += 1;
      id = 'tex#' + seq;
    }
    if (entries.has(id)) throw new Error(L + ': 중복 id ' + id);
    if (idByTexture.has(texture)) throw new Error(L + ': 이미 등록된 텍스처입니다 (' + idByTexture.get(texture) + ')');
    const bytes = textureBytesInternal(THREE, texture, size.width, size.height);
    const e = {
      id, key: ro.key === undefined ? null : ro.key, texture, role, pinned,
      width: size.width, height: size.height, origW: size.width, origH: size.height,
      bytes, lastUseFrame: frame, downscales: 0,
    };
    entries.set(id, e);
    idByTexture.set(texture, id);
    usedBytes += bytes;
    registerCount += 1;
    // role 상한을 넘으면 등록 즉시 자동 다운스케일
    const cap = roleCapFor(role, o);
    if (Math.max(e.width, e.height) > cap) downscale(id, cap);
    return id;
  }

  function downscale(id, targetMax) {
    if (disposed) return false;
    const e = typeof id === 'string' ? entries.get(id) : findEntry(id);
    if (!e || !isFiniteNum(targetMax)) return false;
    const tMax = clamp(Math.floor(targetMax), o.minTextureSize, o.maxTextureSize);
    if (Math.max(e.width, e.height) <= tMax) return false;
    const tex = e.texture;
    const t = downscaledSize(e.width, e.height, tMax);
    if (t.width === e.width && t.height === e.height) return false;
    const prevBytes = e.bytes;
    let ok = false;
    if (tex.isDataTexture && tex.image && tex.image.data && typeof tex.image.data.length === 'number') {
      const data = tex.image.data;
      if (data.BYTES_PER_ELEMENT === 1) {
        let ch = Math.round(data.length / (e.width * e.height));
        if (!(ch >= 1 && ch <= 4)) ch = channelsForFormat(THREE, tex.format);
        if (data.length === e.width * e.height * ch) {
          const next = downsamplePixelData(data, e.width, e.height, ch, t.width, t.height);
          tex.image.data = next;
          tex.image.width = t.width;
          tex.image.height = t.height;
          tex.needsUpdate = true;
          ok = true;
        }
      }
    } else if (tex.image && isFiniteNum(tex.image.width) && isFiniteNum(tex.image.height)) {
      const canvas = resampleCanvasImage(tex.image, t.width, t.height);
      if (canvas) {
        tex.image = canvas;
        tex.needsUpdate = true;
        ok = true;
      }
    }
    if (!ok) return false;
    e.width = t.width;
    e.height = t.height;
    e.bytes = textureBytesInternal(THREE, tex, t.width, t.height);
    e.downscales += 1;
    usedBytes += e.bytes - prevBytes;
    if (prevBytes > e.bytes) bytesSaved += prevBytes - e.bytes;
    downscaleCount += 1;
    if (o.onDownscale) {
      try { o.onDownscale(e.id, t.width, t.height, snapshotEntry(e)); } catch (err) { /* 콜백 실패가 다운스케일을 막지 않는다 */ }
    }
    return true;
  }

  function evictInternal(e, reason) {
    if (!e) return false;
    const bytes = e.bytes;
    entries.delete(e.id);
    idByTexture.delete(e.texture);
    usedBytes -= bytes;
    if (usedBytes < 0) usedBytes = 0;
    try { if (isFn(e.texture.dispose)) e.texture.dispose(); } catch (err) { /* noop */ }
    if (o.onEvict) {
      try { o.onEvict(e.id, bytes, reason); } catch (err) { /* noop */ }
    }
    return true;
  }
  function evict(idOrTexture) {
    if (disposed) return false;
    const e = findEntry(idOrTexture);
    if (!e) return false;
    evictionCount += 1;
    return evictInternal(e, 'evict');
  }
  function disposeEntry(idOrTexture) {
    return evict(idOrTexture);
  }
  function pickIdleLru() {
    let best = null;
    for (const e of entries.values()) {
      if (e.pinned) continue;
      if (frame - e.lastUseFrame < o.lruIdleFrames) continue;
      if (!best || e.lastUseFrame < best.lastUseFrame || (e.lastUseFrame === best.lastUseFrame && e.bytes > best.bytes)) best = e;
    }
    return best;
  }
  function pickLruAny() {
    let best = null;
    for (const e of entries.values()) {
      if (e.pinned) continue;
      if (!best || e.lastUseFrame < best.lastUseFrame || (e.lastUseFrame === best.lastUseFrame && e.bytes > best.bytes)) best = e;
    }
    return best;
  }
  function pickLargestDownscalable() {
    let best = null;
    for (const e of entries.values()) {
      if (e.pinned) continue;
      if (Math.max(e.width, e.height) <= o.minTextureSize) continue;
      if (!best || e.bytes > best.bytes) best = e;
    }
    return best;
  }

  function enforceBudget(frameArg) {
    if (isFiniteNum(frameArg)) frame = Math.floor(frameArg);
    if (usedBytes <= budgetBytesMax) return ZERO_ENFORCE;
    let dCount = 0;
    let eCount = 0;
    let guard = 0;
    while (usedBytes > budgetBytesMax && guard < 100000) {
      guard += 1;
      const idle = pickIdleLru();
      if (idle) {
        evictInternal(idle, 'lru_idle');
        evictionCount += 1;
        eCount += 1;
        continue;
      }
      const big = pickLargestDownscalable();
      if (big) {
        const half = Math.max(o.minTextureSize, floorPow2(Math.floor(Math.max(big.width, big.height) / 2)));
        if (half < Math.max(big.width, big.height) && downscale(big.id, half)) { dCount += 1; continue; }
      }
      const lru = pickLruAny();
      if (lru) {
        evictInternal(lru, 'lru_hard_cap');
        evictionCount += 1;
        eCount += 1;
        continue;
      }
      break; // 전부 pinned — 더 줄일 수 없다
    }
    return Object.freeze({
      frame, usedBytes, budgetBytes: budgetBytesMax, downscales: dCount, evictions: eCount,
      overBudget: usedBytes > budgetBytesMax, skipped: false,
    });
  }

  function touch(idOrTexture, frameArg) {
    if (disposed) return false;
    const e = findEntry(idOrTexture);
    if (!e) return false;
    e.lastUseFrame = isFiniteNum(frameArg) ? Math.floor(frameArg) : frame;
    return true;
  }
  function beginFrame(frameArg) {
    if (isFiniteNum(frameArg) && frameArg >= 0) frame = Math.floor(frameArg);
    else frame += 1;
    return frame;
  }
  function applyCaps() {
    if (disposed) return 0;
    let n = 0;
    for (const e of Array.from(entries.values())) {
      const cap = roleCapFor(e.role, o);
      if (Math.max(e.width, e.height) > cap && downscale(e.id, cap)) n += 1;
    }
    return n;
  }
  function setBudgetMB(mb) {
    if (disposed || !isFiniteNum(mb)) return o.budgetMB;
    const v = clamp(mb, TEXTURE_BUDGET_RANGES.budgetMB[0], TEXTURE_BUDGET_RANGES.budgetMB[1]);
    o.budgetMB = v;
    budgetBytesMax = Math.round(v * 1024 * 1024);
    return v;
  }
  function stats() {
    let pinned = 0;
    for (const e of entries.values()) if (e.pinned) pinned += 1;
    return Object.freeze({
      moduleId: MODULE_ID, budgetMB: o.budgetMB, budgetBytes: budgetBytesMax, usedBytes,
      utilization: budgetBytesMax > 0 ? round3(usedBytes / budgetBytesMax) : 0,
      entries: entries.size, liveEntries: entries.size, pinned, overBudget: usedBytes > budgetBytesMax,
      registerCount, evictions: evictionCount, downscales: downscaleCount, bytesSaved, frame,
      maxTextureSize: o.maxTextureSize, normalCap: roleCapFor('normal', o), roughnessCap: roleCapFor('roughness', o),
      minTextureSize: o.minTextureSize, lruIdleFrames: o.lruIdleFrames,
    });
  }
  function getEntries() {
    const out = [];
    for (const e of entries.values()) out.push(snapshotEntry(e));
    return out;
  }
  function disposeAll() {
    if (disposeReport) return disposeReport;
    for (const e of Array.from(entries.values())) evictInternal(e, 'dispose_all');
    usedBytes = 0;
    disposed = true;
    disposeReport = Object.freeze({
      module: MODULE_ID, kind: 'texture_budget', disposed: true, registerCount,
      evictions: evictionCount, downscales: downscaleCount, bytesSaved,
    });
    return disposeReport;
  }

  return {
    kind: 'texture_budget', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    config: Object.freeze(Object.assign({}, o)),
    register, touch, beginFrame, downscale, applyCaps, enforceBudget, gc: enforceBudget, evict, disposeEntry,
    setBudgetMB, stats, getEntries, disposeAll,
    getBudgetBytes() { return budgetBytesMax; },
    getUsedBytes() { return usedBytes; },
    getFrame() { return frame; },
    getTextureId(texture) { return idByTexture.get(texture) || null; },
    isDisposed() { return disposed; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② AdaptiveResolutionScalerV49 — 동적 DPR 스케일러 & 프레임 방어기
   ════════════════════════════════════════════════════════════════════════ */
export const PIXEL_RATIO_STEPS = Object.freeze([1.5, 1.25, 1.0, 0.85]);
export const SCALER_DEFAULTS = Object.freeze({
  windowSize: 30, downThresholdMs: 16.6, upThresholdMs: 13.2, severeMs: 30,
  downStreakWindows: 2, upStreakWindows: 3, minHoldFrames: 30, startLevel: 0,
});
export const SCALER_RANGES = Object.freeze({
  windowSize: Object.freeze([8, 120]),
  downThresholdMs: Object.freeze([8, 60]),
  upThresholdMs: Object.freeze([4, 60]),
  severeMs: Object.freeze([16, 200]),
  downStreakWindows: Object.freeze([1, 10]),
  upStreakWindows: Object.freeze([1, 20]),
  minHoldFrames: Object.freeze([0, 600]),
  startLevel: Object.freeze([0, 3]),
});
const SCALER_OPT_KEYS = ['windowSize', 'downThresholdMs', 'upThresholdMs', 'severeMs', 'downStreakWindows',
  'upStreakWindows', 'minHoldFrames', 'startLevel', 'steps', 'onChange', 'onFpsChange'];

/** 정렬된 오름차순 배열의 선형 보간 백분위(coordinator v4.8 percentileOf 와 같은 정의). */
export function percentileOfSorted(sorted, n, q) {
  if (!sorted || n <= 0) return 0;
  const pos = (n - 1) * clamp(q, 0, 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo];
  const b = sorted[hi];
  return a + (b - a) * (pos - lo);
}
/** values 앞 n개(복사 후 정렬)의 p95. */
export function computeFrameP95(values, n) {
  if (!values || !(n > 0)) return 0;
  const arr = new Float64Array(n);
  for (let i = 0; i < n; i += 1) arr[i] = values[i];
  arr.sort();
  return percentileOfSorted(arr, n, 0.95);
}

export function normalizeScalerOptions(opts) {
  const L = 'AdaptiveResolutionScalerV49';
  const o = assertOptionKeys(opts, SCALER_OPT_KEYS, L);
  const def = SCALER_DEFAULTS;
  const rg = SCALER_RANGES;
  const out = {
    windowSize: readIntOpt(o, 'windowSize', rg.windowSize, def.windowSize, L),
    downThresholdMs: readNumOpt(o, 'downThresholdMs', rg.downThresholdMs, def.downThresholdMs, L),
    upThresholdMs: readNumOpt(o, 'upThresholdMs', rg.upThresholdMs, def.upThresholdMs, L),
    severeMs: readNumOpt(o, 'severeMs', rg.severeMs, def.severeMs, L),
    downStreakWindows: readIntOpt(o, 'downStreakWindows', rg.downStreakWindows, def.downStreakWindows, L),
    upStreakWindows: readIntOpt(o, 'upStreakWindows', rg.upStreakWindows, def.upStreakWindows, L),
    minHoldFrames: readIntOpt(o, 'minHoldFrames', rg.minHoldFrames, def.minHoldFrames, L),
    startLevel: readIntOpt(o, 'startLevel', rg.startLevel, def.startLevel, L),
    onFpsChange: readFnOpt(o, 'onFpsChange', null, L),
  };
  if (out.upThresholdMs >= out.downThresholdMs) throw new RangeError(L + ': upThresholdMs 는 downThresholdMs 보다 작아야 합니다(히스테리시스)');
  if (out.severeMs < out.downThresholdMs) throw new RangeError(L + ': severeMs 는 downThresholdMs 이상이어야 합니다');
  if (hasOwn(o, 'steps') && o.steps !== undefined) {
    if (!Array.isArray(o.steps) || o.steps.length < 2 || o.steps.length > 8) throw new TypeError(L + ': steps 는 2~8개 숫자 배열이어야 합니다');
    for (let i = 0; i < o.steps.length; i += 1) {
      if (!isFiniteNum(o.steps[i]) || o.steps[i] <= 0) throw new TypeError(L + ': steps 원소는 양의 유한수가 되어야 합니다');
      if (i > 0 && !(o.steps[i] < o.steps[i - 1])) throw new RangeError(L + ': steps 는 내림차순이어야 합니다');
    }
    out.steps = o.steps.slice();
    out.startLevel = Math.min(out.startLevel, out.steps.length - 1);
  } else {
    out.steps = PIXEL_RATIO_STEPS.slice();
    out.startLevel = Math.min(out.startLevel, out.steps.length - 1);
  }
  out.onChange = readFnOpt(o, 'onChange', null, L);
  return out;
}

export function createAdaptiveResolutionScaler(opts) {
  const L = 'AdaptiveResolutionScalerV49';
  const o = normalizeScalerOptions(opts);
  const steps = deepFreeze(o.steps.slice());
  const maxLevel = steps.length - 1;
  const win = o.windowSize;
  const ring = new Float64Array(win);
  const scratch = new Float64Array(win);
  let ringCount = 0;
  let ringHead = 0;
  let framesRecorded = 0;
  let level = o.startLevel;
  let p95 = 0;
  let avg = 0;
  let maxMs = 0;
  let changes = 0;
  let fpsChanges = 0;
  let lastDirection = 'none';
  let lastChangeFrame = -1000000;
  let downStreak = 0;
  let upStreak = 0;
  let targetFps = 60;
  let disposed = false;
  let disposeReport = null;
  let callbacks = [];
  let fpsCallbacks = [];

  function snapshot() {
    let sum = 0;
    let mx = 0;
    for (let i = 0; i < ringCount; i += 1) { const v = ring[i]; sum += v; if (v > mx) mx = v; }
    avg = ringCount > 0 ? sum / ringCount : 0;
    maxMs = mx;
    return Object.freeze({
      frame: framesRecorded, samples: ringCount, windowSize: win,
      p95Ms: round3(p95), avgMs: round3(avg), maxMs: round3(maxMs),
      level, pixelRatio: steps[level], targetFps, frameIntervalMs: round3(1000 / targetFps),
      changes, fpsChanges, lastDirection, lastChangeFrame, downStreak, upStreak,
      steps: steps.slice(),
      thresholds: Object.freeze({ downMs: o.downThresholdMs, upMs: o.upThresholdMs, severeMs: o.severeMs }),
      disposed,
    });
  }
  function emitRatio(prevRatio) {
    const ratio = steps[level];
    callbacks.push(ratio);
    if (o.onChange) {
      try { o.onChange(ratio, prevRatio, snapshot()); } catch (e) { /* noop */ }
    }
  }
  function emitFps(prevFps) {
    fpsCallbacks.push(targetFps);
    if (o.onFpsChange) {
      try { o.onFpsChange(targetFps, prevFps, snapshot()); } catch (e) { /* noop */ }
    }
  }
  function pushSample(ms) {
    if (ringCount < win) {
      ring[(ringHead + ringCount) % win] = ms;
      ringCount += 1;
    } else {
      ring[ringHead] = ms;
      ringHead = (ringHead + 1) % win;
    }
    for (let i = 0; i < ringCount; i += 1) scratch[i] = ring[i];
    const sorted = ringCount === win ? scratch : scratch.subarray(0, ringCount);
    sorted.sort();
    p95 = percentileOfSorted(sorted, ringCount, 0.95);
  }

  function record(frameMs, explicitFrame) {
    if (disposed) throw new Error(L + ': scaler is disposed');
    if (!isFiniteNum(frameMs) || frameMs < 0) return snapshot();
    const ms = clamp(frameMs, 0, 1000);
    if (isFiniteNum(explicitFrame) && explicitFrame >= 0) framesRecorded = Math.floor(explicitFrame);
    else framesRecorded += 1;
    pushSample(ms);
    if (ringCount < win) return snapshot();
    const sinceChange = framesRecorded - lastChangeFrame;
    const cooled = sinceChange >= o.minHoldFrames;
    if (cooled) {
      // ① 급격한 스파이크 — 쿨다운 밖이면 경계를 기다리지 않고 한 단계 즉시 하향
      if (p95 > o.severeMs && level < maxLevel) {
        const prevRatio = steps[level];
        level += 1;
        changes += 1;
        lastDirection = 'down';
        lastChangeFrame = framesRecorded;
        downStreak = 0;
        upStreak = 0;
        emitRatio(prevRatio);
        return snapshot();
      }
      // ② 창 경계(창이 새로 채워질 때마다)에서 히스테리시스 판정
      if (framesRecorded % win === 0) {
        if (p95 > o.downThresholdMs) downStreak += 1; else downStreak = 0;
        if (p95 < o.upThresholdMs) upStreak += 1; else upStreak = 0;
        if (downStreak >= o.downStreakWindows) {
          if (level < maxLevel) {
            const prevRatio = steps[level];
            level += 1;
            changes += 1;
            lastDirection = 'down';
            lastChangeFrame = framesRecorded;
            downStreak = 0;
            upStreak = 0;
            emitRatio(prevRatio);
          } else if (targetFps > 30) {
            const prevFps = targetFps;
            targetFps = 30;
            fpsChanges += 1;
            lastDirection = 'fps-down';
            lastChangeFrame = framesRecorded;
            downStreak = 0;
            upStreak = 0;
            emitFps(prevFps);
          }
        } else if (upStreak >= o.upStreakWindows) {
          if (level > 0) {
            const prevRatio = steps[level];
            level -= 1;
            changes += 1;
            lastDirection = 'up';
            lastChangeFrame = framesRecorded;
            if (targetFps < 60) {
              const prevFps = targetFps;
              targetFps = 60;
              fpsChanges += 1;
              emitFps(prevFps);
            }
            downStreak = 0;
            upStreak = 0;
            emitRatio(prevRatio);
          } else if (targetFps < 60) {
            const prevFps = targetFps;
            targetFps = 60;
            fpsChanges += 1;
            lastDirection = 'fps-up';
            lastChangeFrame = framesRecorded;
            downStreak = 0;
            upStreak = 0;
            emitFps(prevFps);
          }
        }
      }
    }
    return snapshot();
  }

  function reset() {
    ring.fill(0);
    ringCount = 0;
    ringHead = 0;
    framesRecorded = 0;
    level = o.startLevel;
    p95 = 0;
    avg = 0;
    maxMs = 0;
    changes = 0;
    fpsChanges = 0;
    lastDirection = 'none';
    lastChangeFrame = -1000000;
    downStreak = 0;
    upStreak = 0;
    targetFps = 60;
    callbacks = [];
    fpsCallbacks = [];
    return snapshot();
  }
  function apply(renderer) {
    const ratio = steps[level];
    if (renderer && isFn(renderer.setPixelRatio)) renderer.setPixelRatio(ratio);
    return ratio;
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    disposed = true;
    disposeReport = Object.freeze({ module: MODULE_ID, kind: 'adaptive_resolution_scaler', disposed: true, changes, fpsChanges, pixelRatio: steps[level], targetFps });
    return disposeReport;
  }

  return {
    kind: 'adaptive_resolution_scaler', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    config: Object.freeze({ windowSize: win, downThresholdMs: o.downThresholdMs, upThresholdMs: o.upThresholdMs, severeMs: o.severeMs,
      downStreakWindows: o.downStreakWindows, upStreakWindows: o.upStreakWindows, minHoldFrames: o.minHoldFrames, steps: steps.slice() }),
    record, reset, apply, dispose,
    getState: snapshot, stats: snapshot,
    getPixelRatio() { return steps[level]; },
    getLevel() { return level; },
    getTargetFps() { return targetFps; },
    getFrameIntervalMs() { return 1000 / targetFps; },
    getRatioHistory() { return callbacks.slice(); },
    getFpsHistory() { return fpsCallbacks.slice(); },
    isDisposed() { return disposed; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ MobileLODControllerV49 — 거리 기반 3단계 LOD & 드로우콜 버짓
   ════════════════════════════════════════════════════════════════════════ */
export const LOD_LEVEL_NAMES = Object.freeze(['high', 'mid', 'low']);
export const LOD_STATE_NAMES = Object.freeze(['high', 'mid', 'low', 'hidden']);
export const LOD_PROFILES = Object.freeze({
  high: Object.freeze({ name: 'high', level: 0, animHz: 60, shadow: true, detail: true, particleScale: 1.0 }),
  mid: Object.freeze({ name: 'mid', level: 1, animHz: 30, shadow: false, detail: false, particleScale: 0.6 }),
  low: Object.freeze({ name: 'low', level: 2, animHz: 15, shadow: false, detail: false, particleScale: 0.3 }),
  hidden: Object.freeze({ name: 'hidden', level: 3, animHz: 0, shadow: false, detail: false, particleScale: 0 }),
});
export const LOD_DEFAULTS = Object.freeze({
  highDist: 14, midDist: 26, hysteresis: 1.2,
  maxDrawCalls: 35, maxTriangles: 65000,
  defaultDrawCalls: 1, defaultTriangles: 1000,
});
export const LOD_RANGES = Object.freeze({
  highDist: Object.freeze([2, 40]),
  midDist: Object.freeze([3, 120]),
  hysteresis: Object.freeze([0, 6]),
  maxDrawCalls: Object.freeze([1, 300]),
  maxTriangles: Object.freeze([1000, 800000]),
  defaultDrawCalls: Object.freeze([0, 100]),
  defaultTriangles: Object.freeze([0, 500000]),
});
const LOD_OPT_KEYS = ['highDist', 'midDist', 'hysteresis', 'maxDrawCalls', 'maxTriangles', 'defaultDrawCalls', 'defaultTriangles'];
const LOD_TARGET_KEYS = ['id', 'position', 'radius', 'priority', 'drawCalls', 'triangles', 'object', 'detailNodes',
  'mixer', 'onLod', 'onAnimation', 'managesShadow', 'managesVisibility', 'name'];

/**
 * 거리 기반 LOD 레벨(0 high · 1 mid · 2 low) — 순수 함수.
 * 경계: high < highDist · mid < midDist · low >= midDist (hysteresis=0 기준).
 * prevLevel(0/1/2) 이 들어오면 경계에 ±hysteresis 여유를 둬 왕복 깜빡임을 막는다. prevLevel < 0 이면 신규 판정.
 */
export function lodLevelForDistance(dist, highDist, midDist, prevLevel, hysteresis) {
  const hd = isFiniteNum(highDist) ? highDist : LOD_DEFAULTS.highDist;
  const md = isFiniteNum(midDist) && midDist > hd ? midDist : LOD_DEFAULTS.midDist;
  let h = isFiniteNum(hysteresis) && hysteresis > 0 ? hysteresis : 0;
  if (h > (md - hd) * 0.5) h = (md - hd) * 0.5;
  const d = isFiniteNum(dist) ? Math.max(0, dist) : md;
  if (prevLevel === 0) {
    if (d < hd + h) return 0;
    if (d < md + h) return 1;
    return 2;
  }
  if (prevLevel === 1) {
    if (d < hd - h) return 0;
    if (d < md + h) return 1;
    return 2;
  }
  if (prevLevel === 2) {
    if (d < hd - h) return 0;
    if (d < md - h) return 1;
    return 2;
  }
  if (d < hd) return 0;
  if (d < md) return 1;
  return 2;
}
/** 레벨 이름('high'|'mid'|'low'|'hidden') 또는 숫자(0~3) → 동결 프로필. */
export function lodProfileFor(level) {
  if (typeof level === 'number') return LOD_PROFILES[LOD_STATE_NAMES[clamp(Math.floor(level), 0, 3)]] || LOD_PROFILES.hidden;
  if (typeof level === 'string' && hasOwn(LOD_PROFILES, level)) return LOD_PROFILES[level];
  return LOD_PROFILES.hidden;
}

export function normalizeLodOptions(opts) {
  const L = 'MobileLODControllerV49';
  const o = assertOptionKeys(opts, LOD_OPT_KEYS, L);
  const def = LOD_DEFAULTS;
  const rg = LOD_RANGES;
  const out = {
    highDist: readNumOpt(o, 'highDist', rg.highDist, def.highDist, L),
    midDist: readNumOpt(o, 'midDist', rg.midDist, def.midDist, L),
    hysteresis: readNumOpt(o, 'hysteresis', rg.hysteresis, def.hysteresis, L),
    maxDrawCalls: readIntOpt(o, 'maxDrawCalls', rg.maxDrawCalls, def.maxDrawCalls, L),
    maxTriangles: readIntOpt(o, 'maxTriangles', rg.maxTriangles, def.maxTriangles, L),
    defaultDrawCalls: readIntOpt(o, 'defaultDrawCalls', rg.defaultDrawCalls, def.defaultDrawCalls, L),
    defaultTriangles: readIntOpt(o, 'defaultTriangles', rg.defaultTriangles, def.defaultTriangles, L),
  };
  if (out.midDist <= out.highDist) throw new RangeError(L + ': midDist 는 highDist 보다 커야 합니다');
  out.hysteresis = Math.min(out.hysteresis, (out.midDist - out.highDist) * 0.5);
  return out;
}

export function createMobileLODController(opts) {
  const L = 'MobileLODControllerV49';
  const o = normalizeLodOptions(opts);
  const targets = [];
  const byId = new Map();
  let idSeq = 0;
  let frameIndex = 0;
  let updates = 0;
  let levelChanges = 0;
  let cullEvents = 0;
  let animSteps = 0;
  let lastSummary = null;
  let disposed = false;
  let disposeReport = null;

  function captureObject(target) {
    if (!target.object) return;
    const shadowBase = [];
    target.object.traverse((node) => {
      if (node && node.isMesh) shadowBase.push({ mesh: node, base: node.castShadow !== false });
    });
    target.shadowBase = shadowBase;
  }
  function stateNameOf(t) {
    return t.hidden ? 'hidden' : LOD_LEVEL_NAMES[t.level];
  }
  function applyState(t, notify) {
    const name = stateNameOf(t);
    const profile = LOD_PROFILES[name];
    const obj = t.object;
    if (obj) {
      if (t.managesVisibility !== false) obj.visible = !t.hidden;
      if (t.managesShadow !== false && t.shadowBase) {
        for (let i = 0; i < t.shadowBase.length; i += 1) {
          const sb = t.shadowBase[i];
          sb.mesh.castShadow = (!t.hidden && profile.shadow) ? sb.base : false;
        }
      }
      for (let i = 0; i < t.detailNodes.length; i += 1) {
        const d = t.detailNodes[i];
        d.node.visible = (!t.hidden && profile.detail) ? d.baseVisible : false;
      }
    }
    if (notify && t.stateName !== name) {
      t.stateName = name;
      if (t.onLod) {
        try { t.onLod(name, profile, t.publicRecord()); } catch (e) { /* noop */ }
      }
    }
  }
  function addTarget(spec) {
    if (disposed) throw new Error(L + ': controller is disposed');
    if (!isPlainObject(spec)) throw new TypeError(L + ': addTarget 에는 객체가 필요합니다');
    for (const k of Object.keys(spec)) if (LOD_TARGET_KEYS.indexOf(k) < 0) throw new TypeError(L + ': 알 수 없는 타깃 옵션 ' + k);
    const pos = readVec3(spec.position, 'position', L);
    const radius = hasOwn(spec, 'radius') && spec.radius !== undefined ? spec.radius : 0;
    if (!isFiniteNum(radius) || radius < 0) throw new RangeError(L + ': radius 는 0 이상의 수여야 합니다');
    const priority = hasOwn(spec, 'priority') && spec.priority !== undefined ? spec.priority : 0;
    if (!isFiniteNum(priority)) throw new TypeError(L + ': priority 는 수여야 합니다');
    let drawCalls = o.defaultDrawCalls;
    if (hasOwn(spec, 'drawCalls') && spec.drawCalls !== undefined) {
      if (!isFiniteNum(spec.drawCalls) || !isInt(spec.drawCalls) || spec.drawCalls < 0 || spec.drawCalls > 100) throw new RangeError(L + ': drawCalls 범위 0~100 정수');
      drawCalls = spec.drawCalls;
    }
    let triangles = o.defaultTriangles;
    if (hasOwn(spec, 'triangles') && spec.triangles !== undefined) {
      if (!isFiniteNum(spec.triangles) || !isInt(spec.triangles) || spec.triangles < 0 || spec.triangles > 500000) throw new RangeError(L + ': triangles 범위 0~500000 정수');
      triangles = spec.triangles;
    }
    let object = null;
    if (hasOwn(spec, 'object') && spec.object !== undefined && spec.object !== null) {
      if (typeof spec.object !== 'object' || spec.object.isObject3D !== true) throw new TypeError(L + ': object 는 THREE.Object3D 여야 합니다');
      object = spec.object;
    }
    const detailNodes = [];
    if (hasOwn(spec, 'detailNodes') && spec.detailNodes !== undefined) {
      if (!Array.isArray(spec.detailNodes)) throw new TypeError(L + ': detailNodes 는 배열이어야 합니다');
      for (const d of spec.detailNodes) {
        if (!d || typeof d !== 'object' || d.isObject3D !== true) throw new TypeError(L + ': detailNodes 원소는 THREE.Object3D 여야 합니다');
        detailNodes.push({ node: d, baseVisible: d.visible !== false });
      }
    }
    let mixer = null;
    if (hasOwn(spec, 'mixer') && spec.mixer !== undefined && spec.mixer !== null) {
      if (typeof spec.mixer !== 'object' || !isFn(spec.mixer.update)) throw new TypeError(L + ': mixer 는 update(time) 를 가진 객체여야 합니다');
      mixer = spec.mixer;
    }
    const onLod = readFnOpt(spec, 'onLod', null, L);
    const onAnimation = readFnOpt(spec, 'onAnimation', null, L);
    const managesShadow = readBoolOpt(spec, 'managesShadow', true, L);
    const managesVisibility = readBoolOpt(spec, 'managesVisibility', true, L);
    let id;
    if (spec.id !== undefined) {
      if (typeof spec.id !== 'string' || spec.id.length === 0) throw new TypeError(L + ': id 는 비어 있지 않은 문자열이어야 합니다');
      id = spec.id;
    } else { idSeq += 1; id = 'lod#' + idSeq; }
    if (byId.has(id)) throw new Error(L + ': 중복 id ' + id);
    const t = {
      id, name: typeof spec.name === 'string' ? spec.name : id,
      x: pos.x, y: pos.y, z: pos.z, radius, priority, drawCalls, triangles,
      object, detailNodes, mixer, onLod, onAnimation, managesShadow, managesVisibility,
      shadowBase: null,
      level: -1, hidden: false, stateName: null, distance: 0, animAccum: 0, animSteps: 0, levelChangeCount: 0,
      publicRecord() {
        return Object.freeze({ id: t.id, name: t.name, level: t.level, state: t.stateName, hidden: t.hidden, distance: round3(t.distance) });
      },
    };
    captureObject(t);
    targets.push(t);
    byId.set(id, t);
    return id;
  }
  function removeTarget(id) {
    if (disposed) return false;
    const t = typeof id === 'string' ? byId.get(id) : null;
    if (!t) return false;
    if (t.object) {
      if (t.managesVisibility !== false) t.object.visible = true;
      if (t.shadowBase) {
        for (let i = 0; i < t.shadowBase.length; i += 1) t.shadowBase[i].mesh.castShadow = t.shadowBase[i].base;
      }
      for (let i = 0; i < t.detailNodes.length; i += 1) t.detailNodes[i].node.visible = t.detailNodes[i].baseVisible;
    }
    byId.delete(id);
    const idx = targets.indexOf(t);
    if (idx >= 0) targets.splice(idx, 1);
    return true;
  }
  function clear() {
    for (const t of targets.slice()) removeTarget(t.id);
    return targets.length;
  }

  // 예산 초과 시 숨길 후보 · 복원 후보 정렬용 스크래치(할당 최소화)
  const cullScratch = [];
  const restoreScratch = [];
  function update(cameraOrPos, dtMs, frameArg) {
    if (disposed) return null;
    const cam = readVec3Loose(cameraOrPos);
    if (!cam) throw new TypeError(L + ': update 에는 카메라 위치({x,y,z} 또는 Vector3)가 필요합니다');
    const dt = isFiniteNum(dtMs) && dtMs > 0 ? Math.min(dtMs, 100) : 0;
    if (isFiniteNum(frameArg) && frameArg >= 0) frameIndex = Math.floor(frameArg);
    else frameIndex += 1;
    const n = targets.length;
    let totalCalls = 0;
    let totalTris = 0;
    for (let i = 0; i < n; i += 1) {
      const t = targets[i];
      const dx = t.x - cam.x; const dy = t.y - cam.y; const dz = t.z - cam.z;
      let dist = Math.sqrt(dx * dx + dy * dy + dz * dz) - t.radius;
      if (dist < 0) dist = 0;
      t.distance = dist;
      const prev = t.level < 0 ? -1 : t.level;
      const nextLevel = lodLevelForDistance(dist, o.highDist, o.midDist, prev, o.hysteresis);
      if (nextLevel !== t.level) {
        t.level = nextLevel;
        t.levelChangeCount += 1;
        levelChanges += 1;
        // 레벨 변화 알림은 hidden 이 아닐 때 바로 적용(visible 상태 유지)
        if (t.stateName !== stateNameOf(t)) applyState(t, true);
      }
      if (!t.hidden) { totalCalls += t.drawCalls; totalTris += t.triangles; }
    }
    // ── 드로우콜/트라이앵글 예산 가드: 초과 시 low → mid → high 순, 같은 레벨은 priority 낮은 것 → 먼 것 순으로 숨김
    let over = totalCalls > o.maxDrawCalls || totalTris > o.maxTriangles;
    if (over) {
      cullScratch.length = 0;
      for (let i = 0; i < n; i += 1) {
        const t = targets[i];
        if (!t.hidden) cullScratch.push(t);
      }
      cullScratch.sort((a, b) => {
        if (b.level !== a.level) return b.level - a.level;
        if (a.priority !== b.priority) return a.priority - b.priority;
        if (b.distance !== a.distance) return b.distance - a.distance;
        return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
      });
      for (let i = 0; i < cullScratch.length && over; i += 1) {
        const t = cullScratch[i];
        t.hidden = true;
        totalCalls -= t.drawCalls;
        totalTris -= t.triangles;
        cullEvents += 1;
        applyState(t, true);
        over = totalCalls > o.maxDrawCalls || totalTris > o.maxTriangles;
      }
    }
    // 이전에 예산 때문에 숨겼던 타깃 중 이제 여유가 생긴 것은 복원(priority 높은 것 → 거리 가까운 것 순)
    restoreScratch.length = 0;
    for (let i = 0; i < n; i += 1) { if (targets[i].hidden) restoreScratch.push(targets[i]); }
    if (restoreScratch.length > 0) {
      restoreScratch.sort((a, b) => {
        if (b.priority !== a.priority) return b.priority - a.priority;
        if (a.distance !== b.distance) return a.distance - b.distance;
        return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
      });
      for (let i = 0; i < restoreScratch.length; i += 1) {
        const t = restoreScratch[i];
        if (totalCalls + t.drawCalls <= o.maxDrawCalls && totalTris + t.triangles <= o.maxTriangles) {
          t.hidden = false;
          totalCalls += t.drawCalls;
          totalTris += t.triangles;
          applyState(t, true);
        }
      }
    }
    // ── 애니메이션 스로틀(60/30/15Hz) · 파티클 밀도 프로필은 onLod 로 전달
    let frameAnimSteps = 0;
    let countsHigh = 0; let countsMid = 0; let countsLow = 0; let countsHidden = 0;
    for (let i = 0; i < n; i += 1) {
      const t = targets[i];
      if (t.hidden) {
        countsHidden += 1;
        t.animAccum = 0;
        continue;
      }
      const lv = t.level < 0 ? 0 : t.level;
      if (lv === 0) countsHigh += 1; else if (lv === 1) countsMid += 1; else countsLow += 1;
      if (dt > 0) {
        const profile = LOD_PROFILES[LOD_LEVEL_NAMES[lv]];
        const interval = 1000 / profile.animHz;
        t.animAccum += dt;
        if (t.animAccum + 1e-9 >= interval) {
          const stepMs = t.animAccum;
          t.animAccum = 0;
          t.animSteps += 1;
          frameAnimSteps += 1;
          animSteps += 1;
          if (t.mixer) {
            try { t.mixer.update(stepMs / 1000); } catch (e) { /* noop */ }
          }
          if (t.onAnimation) {
            try { t.onAnimation(stepMs, profile, t.publicRecord()); } catch (e) { /* noop */ }
          }
        }
      }
    }
    updates += 1;
    lastSummary = Object.freeze({
      frame: frameIndex, targetCount: n,
      counts: Object.freeze({ high: countsHigh, mid: countsMid, low: countsLow, hidden: countsHidden }),
      drawCalls: totalCalls, triangles: totalTris,
      maxDrawCalls: o.maxDrawCalls, maxTriangles: o.maxTriangles,
      culled: countsHidden, animSteps: frameAnimSteps, levelChanges,
      overBudget: totalCalls > o.maxDrawCalls || totalTris > o.maxTriangles,
    });
    return lastSummary;
  }

  function getTargetState(id) {
    const t = typeof id === 'string' ? byId.get(id) : null;
    if (!t) return null;
    const name = stateNameOf(t);
    const profile = LOD_PROFILES[name] || LOD_PROFILES.hidden;
    return Object.freeze({
      id: t.id, name: t.name, level: t.level, state: name, hidden: t.hidden, distance: round3(t.distance),
      animHz: profile.animHz, shadow: profile.shadow, detail: profile.detail, particleScale: profile.particleScale,
      animStepped: t.animSteps, drawCalls: t.drawCalls, triangles: t.triangles, priority: t.priority,
    });
  }
  function getStats() {
    return Object.freeze({
      moduleId: MODULE_ID, targetCount: targets.length, updates, levelChanges, cullEvents, animSteps,
      budget: Object.freeze({ maxDrawCalls: o.maxDrawCalls, maxTriangles: o.maxTriangles }),
      profile: Object.freeze({ highDist: o.highDist, midDist: o.midDist, hysteresis: o.hysteresis }),
      last: lastSummary,
    });
  }
  function setBudget(maxDrawCalls, maxTriangles) {
    if (disposed) return getBudget();
    if (isFiniteNum(maxDrawCalls)) o.maxDrawCalls = clamp(Math.floor(maxDrawCalls), LOD_RANGES.maxDrawCalls[0], LOD_RANGES.maxDrawCalls[1]);
    if (isFiniteNum(maxTriangles)) o.maxTriangles = clamp(Math.floor(maxTriangles), LOD_RANGES.maxTriangles[0], LOD_RANGES.maxTriangles[1]);
    return getBudget();
  }
  function getBudget() {
    return Object.freeze({ maxDrawCalls: o.maxDrawCalls, maxTriangles: o.maxTriangles });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    clear();
    disposed = true;
    disposeReport = Object.freeze({ module: MODULE_ID, kind: 'mobile_lod_controller', disposed: true, updates, levelChanges, cullEvents, animSteps });
    return disposeReport;
  }

  return {
    kind: 'mobile_lod_controller', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    config: Object.freeze({ highDist: o.highDist, midDist: o.midDist, hysteresis: o.hysteresis, maxDrawCalls: o.maxDrawCalls, maxTriangles: o.maxTriangles }),
    addTarget, removeTarget, clear, update, getTargetState, getStats, setBudget, getBudget, dispose,
    getTargetIds() { return targets.map((t) => t.id); },
    getCount() { return targets.length; },
    isDisposed() { return disposed; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ④ MobileSafeRenderPassV49 — iOS Safari WebGL2 안전 셰이더 & 배칭 헬퍼
   ════════════════════════════════════════════════════════════════════════ */
export const GLOW_VERTEX_SHADER = `
precision highp float;
attribute vec3 aCenter;
attribute vec4 aParams;
attribute vec3 aColor;
varying vec2 vUv;
varying vec3 vColor;
varying float vIntensity;
void main() {
  vUv = uv;
  vColor = aColor;
  vIntensity = aParams.y;
  vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
  mv.xy += position.xy * aParams.x;
  gl_Position = projectionMatrix * mv;
}
`;
export const GLOW_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vIntensity;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  float core = pow(max(0.0, 1.0 - d), 2.2);
  float halo = pow(max(0.0, 1.0 - d), 0.9) * 0.35;
  float a = clamp(core + halo, 0.0, 1.0) * vIntensity;
  if (a <= 0.001) discard;
  gl_FragColor = vec4(vColor * vIntensity, a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}
`;
export const CONTACT_VERTEX_SHADER = `
precision highp float;
attribute vec3 aCenter;
attribute vec4 aParams;
varying vec2 vUv;
varying float vOpacity;
void main() {
  vUv = uv;
  vOpacity = aParams.y;
  float c = cos(aParams.z);
  float s = sin(aParams.z);
  vec2 q = position.xz * aParams.x;
  vec2 r = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  vec3 wp = aCenter + vec3(r.x, 0.0, r.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
}
`;
export const CONTACT_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUv;
varying float vOpacity;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  float a = pow(max(0.0, 1.0 - d), 2.0) * vOpacity;
  if (a <= 0.001) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}
`;
export const MOBILE_SAFE_SHADERS = Object.freeze({
  glowVertex: GLOW_VERTEX_SHADER, glowFragment: GLOW_FRAGMENT_SHADER,
  contactVertex: CONTACT_VERTEX_SHADER, contactFragment: CONTACT_FRAGMENT_SHADER,
});
const UNSAFE_SHADER_PATTERNS = Object.freeze([
  /gl_FragData\s*\[/,
  /#extension\s+GL_EXT_draw_buffers/,
  /EXT_color_buffer_half_float/,
  /GL_EXT_color_buffer_float/,
]);
/** 모바일(WebGL2 · iOS Safari) 안전 셰이더 소스인지 검사 — MRT(gl_FragData)·HalfFloat 확장 사용 시 false. */
export function isMobileSafeShaderSource(src) {
  if (typeof src !== 'string') return false;
  for (let i = 0; i < UNSAFE_SHADER_PATTERNS.length; i += 1) {
    if (UNSAFE_SHADER_PATTERNS[i].test(src)) return false;
  }
  return true;
}
function assertSafeShader(src, name, label) {
  if (!isMobileSafeShaderSource(src)) throw new Error(label + ': 안전하지 않은 셰이더(' + name + ') — MRT/HalfFloat 확장 금지');
  return src;
}

export const MOBILE_SAFE_DEFAULTS = Object.freeze({
  glowCapacity: 64, contactCapacity: 64, maxBatchInstances: 128, renderOrder: 10,
});
export const MOBILE_SAFE_RANGES = Object.freeze({
  glowCapacity: Object.freeze([4, 256]),
  contactCapacity: Object.freeze([4, 256]),
  maxBatchInstances: Object.freeze([1, 2048]),
});
const SAFE_PASS_OPT_KEYS = ['glowCapacity', 'contactCapacity', 'maxBatchInstances', 'parent', 'name', 'renderOrder'];
const GLOW_OPT_KEYS = ['capacity', 'parent', 'renderOrder', 'name'];
const CONTACT_OPT_KEYS = ['capacity', 'parent', 'renderOrder', 'name'];
const BATCH_OPT_KEYS = ['capacity', 'parent', 'castShadow', 'receiveShadow', 'ownsResources', 'name'];
const GLOW_DEFAULT_COLOR = Object.freeze(parseColor('#ffcf7a', 'color', 'MobileSafeRenderPassV49'));
const CONTACT_LIFT = 0.02;

function makeQuadGeometry(THREE, plane) {
  const geo = new THREE.InstancedBufferGeometry();
  let pos;
  let uv;
  let idx;
  if (plane === 'xz') {
    pos = new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]);
  } else {
    pos = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
  }
  uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}
function markDynamic(THREE, attr) {
  try { if (THREE.DynamicDrawUsage !== undefined && isFn(attr.setUsage)) attr.setUsage(THREE.DynamicDrawUsage); } catch (e) { /* noop */ }
  return attr;
}
function checkParent(parent, label) {
  if (parent === undefined || parent === null) return null;
  if (typeof parent !== 'object' || !isFn(parent.add)) throw new TypeError(label + ': parent 는 THREE.Object3D 여야 합니다');
  return parent;
}

export function createGlowBatch(THREE, opts) {
  const L = 'MobileSafeRenderPassV49.createGlowBatch';
  assertThree(THREE, ['InstancedBufferGeometry', 'BufferGeometry', 'BufferAttribute', 'InstancedBufferAttribute', 'ShaderMaterial', 'Mesh'], ['AdditiveBlending']);
  const o = assertOptionKeys(opts, GLOW_OPT_KEYS, L);
  const capacity = readIntOpt(o, 'capacity', MOBILE_SAFE_RANGES.glowCapacity, MOBILE_SAFE_DEFAULTS.glowCapacity, L);
  const renderOrder = readIntOpt(o, 'renderOrder', [0, 1000], MOBILE_SAFE_DEFAULTS.renderOrder, L);
  const parent = checkParent(o.parent, L);
  const geo = makeQuadGeometry(THREE, 'xy');
  const centers = markDynamic(THREE, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  const params = markDynamic(THREE, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  const colors = markDynamic(THREE, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  geo.setAttribute('aCenter', centers);
  geo.setAttribute('aParams', params);
  geo.setAttribute('aColor', colors);
  geo.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader: assertSafeShader(GLOW_VERTEX_SHADER, 'glowVertex', L),
    fragmentShader: compatFragmentShader(THREE, assertSafeShader(GLOW_FRAGMENT_SHADER, 'glowFragment', L)),
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide !== undefined ? THREE.DoubleSide : 2, toneMapped: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = typeof o.name === 'string' ? o.name : 'mobile_glow_batch_v49';
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  if (parent) parent.add(mesh);
  let count = 0;
  let disposed = false;
  let disposeReport = null;
  let adds = 0;

  function writeSlot(i, spec) {
    if (!isPlainObject(spec)) return false;
    const pos = readVec3Loose(spec.position);
    if (!pos) return false;
    const col = hasOwn(spec, 'color') && spec.color !== undefined ? parseColorLoose(spec.color, GLOW_DEFAULT_COLOR) : GLOW_DEFAULT_COLOR;
    const size = isFiniteNum(spec.size) && spec.size > 0 ? clamp(spec.size, 0.01, 50) : 1.4;
    const intensity = isFiniteNum(spec.intensity) ? clamp(spec.intensity, 0, 8) : 1;
    const i3 = i * 3;
    const i4 = i * 4;
    centers.array[i3] = pos.x; centers.array[i3 + 1] = pos.y; centers.array[i3 + 2] = pos.z;
    params.array[i4] = size; params.array[i4 + 1] = intensity; params.array[i4 + 2] = 0; params.array[i4 + 3] = 0;
    colors.array[i3] = col[0]; colors.array[i3 + 1] = col[1]; colors.array[i3 + 2] = col[2];
    centers.needsUpdate = true; params.needsUpdate = true; colors.needsUpdate = true;
    return true;
  }
  function add(spec) {
    if (disposed || count >= capacity) return -1;
    const i = count;
    if (!writeSlot(i, spec)) return -1;
    count += 1;
    geo.instanceCount = count;
    adds += 1;
    return i;
  }
  function setGlow(i, spec) {
    if (disposed || !isInt(i) || i < 0 || i >= count) return false;
    return writeSlot(i, spec);
  }
  function removeGlow(i) {
    if (disposed || !isInt(i) || i < 0 || i >= count) return false;
    const last = count - 1;
    if (i !== last) {
      for (let k = 0; k < 3; k += 1) {
        centers.array[i * 3 + k] = centers.array[last * 3 + k];
        colors.array[i * 3 + k] = colors.array[last * 3 + k];
      }
      for (let k = 0; k < 4; k += 1) params.array[i * 4 + k] = params.array[last * 4 + k];
      centers.needsUpdate = true; params.needsUpdate = true; colors.needsUpdate = true;
    }
    count -= 1;
    geo.instanceCount = count;
    return true;
  }
  function clear() {
    if (disposed) return 0;
    const prev = count;
    count = 0;
    geo.instanceCount = 0;
    return prev;
  }
  function stats() {
    return Object.freeze({
      kind: 'glow_batch', capacity, count, drawCalls: count > 0 ? 1 : 0, triangles: count > 0 ? 2 : 0,
      additive: true, halfFloat: false, mrt: false, renderTargets: 0, singlePass: true,
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    disposed = true;
    if (parent && isFn(parent.remove)) parent.remove(mesh);
    try { geo.dispose(); } catch (e) { /* noop */ }
    try { material.dispose(); } catch (e) { /* noop */ }
    const prev = count;
    count = 0;
    geo.instanceCount = 0;
    disposeReport = Object.freeze({ module: MODULE_ID, kind: 'glow_batch', disposed: true, capacity, cleared: prev, adds });
    return disposeReport;
  }
  return {
    kind: 'glow_batch', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    capacity, mesh, material, geometry: geo,
    add, setGlow, removeGlow, clear, stats, dispose,
    getCount() { return count; },
    isDisposed() { return disposed; },
  };
}

export function createContactShadowBatch(THREE, opts) {
  const L = 'MobileSafeRenderPassV49.createContactShadowBatch';
  assertThree(THREE, ['InstancedBufferGeometry', 'BufferGeometry', 'BufferAttribute', 'InstancedBufferAttribute', 'ShaderMaterial', 'Mesh'], ['NormalBlending']);
  const o = assertOptionKeys(opts, CONTACT_OPT_KEYS, L);
  const capacity = readIntOpt(o, 'capacity', MOBILE_SAFE_RANGES.contactCapacity, MOBILE_SAFE_DEFAULTS.contactCapacity, L);
  const renderOrder = readIntOpt(o, 'renderOrder', [0, 1000], MOBILE_SAFE_DEFAULTS.renderOrder, L);
  const parent = checkParent(o.parent, L);
  const geo = makeQuadGeometry(THREE, 'xz');
  const centers = markDynamic(THREE, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  const params = markDynamic(THREE, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  geo.setAttribute('aCenter', centers);
  geo.setAttribute('aParams', params);
  geo.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader: assertSafeShader(CONTACT_VERTEX_SHADER, 'contactVertex', L),
    fragmentShader: compatFragmentShader(THREE, assertSafeShader(CONTACT_FRAGMENT_SHADER, 'contactFragment', L)),
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending,
    side: THREE.DoubleSide !== undefined ? THREE.DoubleSide : 2, toneMapped: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = typeof o.name === 'string' ? o.name : 'mobile_contact_shadow_batch_v49';
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  if (parent) parent.add(mesh);
  let count = 0;
  let disposed = false;
  let disposeReport = null;
  let adds = 0;

  function writeSlot(i, spec) {
    if (!isPlainObject(spec)) return false;
    const pos = readVec3Loose(spec.position) || readVec3Loose({ x: spec.x, y: spec.y, z: spec.z });
    if (!pos) return false;
    const radius = isFiniteNum(spec.radius) && spec.radius > 0 ? clamp(spec.radius, 0.05, 20) : 1.2;
    const opacity = isFiniteNum(spec.opacity) ? clamp(spec.opacity, 0, 1) : 0.5;
    const yaw = isFiniteNum(spec.yaw) ? spec.yaw : 0;
    const i3 = i * 3;
    const i4 = i * 4;
    centers.array[i3] = pos.x; centers.array[i3 + 1] = pos.y + CONTACT_LIFT; centers.array[i3 + 2] = pos.z;
    params.array[i4] = radius; params.array[i4 + 1] = opacity; params.array[i4 + 2] = yaw; params.array[i4 + 3] = 0;
    centers.needsUpdate = true; params.needsUpdate = true;
    return true;
  }
  function addShadow(spec) {
    if (disposed || count >= capacity) return -1;
    const i = count;
    if (!writeSlot(i, spec)) return -1;
    count += 1;
    geo.instanceCount = count;
    adds += 1;
    return i;
  }
  function setShadow(i, spec) {
    if (disposed || !isInt(i) || i < 0 || i >= count) return false;
    return writeSlot(i, spec);
  }
  function removeShadow(i) {
    if (disposed || !isInt(i) || i < 0 || i >= count) return false;
    const last = count - 1;
    if (i !== last) {
      for (let k = 0; k < 3; k += 1) centers.array[i * 3 + k] = centers.array[last * 3 + k];
      for (let k = 0; k < 4; k += 1) params.array[i * 4 + k] = params.array[last * 4 + k];
      centers.needsUpdate = true; params.needsUpdate = true;
    }
    count -= 1;
    geo.instanceCount = count;
    return true;
  }
  function clear() {
    if (disposed) return 0;
    const prev = count;
    count = 0;
    geo.instanceCount = 0;
    return prev;
  }
  function stats() {
    return Object.freeze({
      kind: 'contact_shadow_batch', capacity, count, drawCalls: count > 0 ? 1 : 0, triangles: count > 0 ? 2 : 0,
      halfFloat: false, mrt: false, renderTargets: 0, singlePass: true,
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    disposed = true;
    if (parent && isFn(parent.remove)) parent.remove(mesh);
    try { geo.dispose(); } catch (e) { /* noop */ }
    try { material.dispose(); } catch (e) { /* noop */ }
    const prev = count;
    count = 0;
    geo.instanceCount = 0;
    disposeReport = Object.freeze({ module: MODULE_ID, kind: 'contact_shadow_batch', disposed: true, capacity, cleared: prev, adds });
    return disposeReport;
  }
  return {
    kind: 'contact_shadow_batch', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    capacity, mesh, material, geometry: geo,
    add: addShadow, addShadow, setShadow, removeShadow, clear, stats, dispose,
    getCount() { return count; },
    isDisposed() { return disposed; },
  };
}

export function createInstanceBatch(THREE, geometry, material, opts) {
  const L = 'MobileSafeRenderPassV49.createInstanceBatch';
  assertThree(THREE, ['InstancedMesh', 'Matrix4', 'Vector3', 'Quaternion', 'Euler'], ['DoubleSide']);
  if (!geometry || typeof geometry !== 'object' || geometry.isBufferGeometry !== true) throw new TypeError(L + ': geometry 는 THREE.BufferGeometry 여야 합니다');
  if (!material || typeof material !== 'object') throw new TypeError(L + ': material 이 필요합니다');
  const o = assertOptionKeys(opts, BATCH_OPT_KEYS, L);
  const capacity = readIntOpt(o, 'capacity', MOBILE_SAFE_RANGES.maxBatchInstances, MOBILE_SAFE_DEFAULTS.maxBatchInstances, L);
  const parent = checkParent(o.parent, L);
  const castShadow = readBoolOpt(o, 'castShadow', false, L);
  const receiveShadow = readBoolOpt(o, 'receiveShadow', true, L);
  const ownsResources = readBoolOpt(o, 'ownsResources', false, L);
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = typeof o.name === 'string' ? o.name : 'mobile_instance_batch_v49';
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.count = 0;
  mesh.frustumCulled = false;
  if (parent) parent.add(mesh);
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const tmpEuler = new THREE.Euler();
  const tmpMat = new THREE.Matrix4();
  let count = 0;
  let disposed = false;
  let disposeReport = null;
  let adds = 0;
  const posAttr = geometry.attributes ? geometry.attributes.position : null;
  const trisPerInstance = geometry.index && geometry.index.count ? Math.floor(geometry.index.count / 3) : (posAttr ? Math.floor(posAttr.count / 3) : 0);

  function composeAt(i, spec) {
    if (isPlainObject(spec) && spec.matrix && spec.matrix.isMatrix4 === true) {
      mesh.setMatrixAt(i, spec.matrix);
      return true;
    }
    if (!isPlainObject(spec)) return false;
    let p = null;
    if (spec.position !== undefined) p = readVec3Loose(spec.position);
    else if (isFiniteNum(spec.x) || isFiniteNum(spec.y) || isFiniteNum(spec.z)) {
      p = { x: isFiniteNum(spec.x) ? spec.x : 0, y: isFiniteNum(spec.y) ? spec.y : 0, z: isFiniteNum(spec.z) ? spec.z : 0 };
    }
    if (!p) return false;
    tmpPos.set(p.x, p.y, p.z);
    if (spec.quaternion !== undefined) {
      const q = spec.quaternion;
      const qa = Array.isArray(q) && q.length === 4 ? q : (q && typeof q === 'object' ? [q.x, q.y, q.z, q.w] : null);
      if (!qa || !qa.every(isFiniteNum)) return false;
      tmpQuat.set(qa[0], qa[1], qa[2], qa[3]);
    } else {
      tmpEuler.set(isFiniteNum(spec.rotationX) ? spec.rotationX : 0, isFiniteNum(spec.rotationY) ? spec.rotationY : 0, isFiniteNum(spec.rotationZ) ? spec.rotationZ : 0, 'YXZ');
      tmpQuat.setFromEuler(tmpEuler);
    }
    if (Array.isArray(spec.scale) && spec.scale.length === 3 && spec.scale.every(isFiniteNum)) tmpScale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
    else if (isFiniteNum(spec.scale)) tmpScale.set(spec.scale, spec.scale, spec.scale);
    else tmpScale.set(1, 1, 1);
    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    mesh.setMatrixAt(i, tmpMat);
    return true;
  }
  function add(spec) {
    if (disposed || count >= capacity) return -1;
    const i = count;
    if (!composeAt(i, spec)) return -1;
    count += 1;
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    adds += 1;
    return i;
  }
  function setAt(i, spec) {
    if (disposed || !isInt(i) || i < 0 || i >= count) return false;
    if (!composeAt(i, spec)) return false;
    mesh.instanceMatrix.needsUpdate = true;
    return true;
  }
  function setMatrixAt(i, matrix) {
    if (disposed || !isInt(i) || i < 0 || i >= capacity || !matrix || matrix.isMatrix4 !== true) return false;
    mesh.setMatrixAt(i, matrix);
    mesh.instanceMatrix.needsUpdate = true;
    return true;
  }
  function removeAt(i) {
    if (disposed || !isInt(i) || i < 0 || i >= count) return false;
    const last = count - 1;
    if (i !== last) {
      mesh.getMatrixAt(last, tmpMat);
      mesh.setMatrixAt(i, tmpMat);
      mesh.instanceMatrix.needsUpdate = true;
    }
    count -= 1;
    mesh.count = count;
    return true;
  }
  function setCount(n) {
    if (disposed || !isFiniteNum(n)) return count;
    count = clamp(Math.floor(n), 0, capacity);
    mesh.count = count;
    return count;
  }
  function clear() {
    if (disposed) return 0;
    const prev = count;
    count = 0;
    mesh.count = 0;
    return prev;
  }
  function finalize() {
    if (disposed) return 0;
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    return count;
  }
  function stats() {
    return Object.freeze({
      kind: 'instance_batch', capacity, count, drawCalls: count > 0 ? 1 : 0,
      trianglesPerInstance: trisPerInstance, totalTriangles: trisPerInstance * count,
      halfFloat: false, mrt: false, renderTargets: 0, singlePass: true,
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    disposed = true;
    if (parent && isFn(parent.remove)) parent.remove(mesh);
    try { if (isFn(mesh.dispose)) mesh.dispose(); } catch (e) { /* noop */ }
    if (ownsResources) {
      try { if (isFn(geometry.dispose)) geometry.dispose(); } catch (e) { /* noop */ }
      try { if (isFn(material.dispose)) material.dispose(); } catch (e) { /* noop */ }
    }
    const prev = count;
    count = 0;
    mesh.count = 0;
    disposeReport = Object.freeze({ module: MODULE_ID, kind: 'instance_batch', disposed: true, capacity, cleared: prev, adds, ownsResources });
    return disposeReport;
  }
  return {
    kind: 'instance_batch', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    capacity, mesh,
    add, setAt, setMatrixAt, removeAt, setCount, clear, finalize, stats, dispose,
    getCount() { return count; },
    isDisposed() { return disposed; },
  };
}

export function createMobileSafeRenderPass(THREE, opts) {
  const L = 'MobileSafeRenderPassV49';
  assertThree(THREE, ['WebGLRenderer', 'InstancedBufferGeometry', 'ShaderMaterial', 'Mesh', 'InstancedMesh'], ['AdditiveBlending', 'NormalBlending']);
  const o = assertOptionKeys(opts, SAFE_PASS_OPT_KEYS, L);
  const glowCapacity = readIntOpt(o, 'glowCapacity', MOBILE_SAFE_RANGES.glowCapacity, MOBILE_SAFE_DEFAULTS.glowCapacity, L);
  const contactCapacity = readIntOpt(o, 'contactCapacity', MOBILE_SAFE_RANGES.contactCapacity, MOBILE_SAFE_DEFAULTS.contactCapacity, L);
  const maxBatchInstances = readIntOpt(o, 'maxBatchInstances', MOBILE_SAFE_RANGES.maxBatchInstances, MOBILE_SAFE_DEFAULTS.maxBatchInstances, L);
  const renderOrder = readIntOpt(o, 'renderOrder', [0, 1000], MOBILE_SAFE_DEFAULTS.renderOrder, L);
  const parent = checkParent(o.parent, L);
  const baseName = typeof o.name === 'string' ? o.name : 'v49_mobile_lite';
  const glowBatches = [];
  const contactBatches = [];
  const instanceBatches = [];
  let configured = null;
  let disposed = false;
  let disposeReport = null;

  function capabilityReport(renderer) {
    const caps = (renderer && renderer.capabilities) ? renderer.capabilities : {};
    let gl = null;
    try { gl = renderer && isFn(renderer.getContext) ? renderer.getContext() : null; } catch (e) { gl = null; }
    let webgl2 = caps.isWebGL2 === true;
    if (!webgl2 && gl) webgl2 = (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) || isFn(gl.texImage3D);
    const maxTextureSize = isFiniteNum(caps.maxTextureSize) ? caps.maxTextureSize : (gl && isFiniteNum(gl.getParameter) ? 0 : 0);
    return Object.freeze({
      webgl2: !!webgl2,
      maxTextureSize: maxTextureSize || null,
      halfFloat: false, mrt: false, renderTargets: 0, singlePass: true,
      note: 'HalfFloat/MRT 미사용 · 단일 패스 블룸프리 글로우 · 저비용 접촉 그림자',
    });
  }
  /** iOS Safari WebGL2 안전 설정 — sRGB 출력 · 저비용 PCF 그림자.  HalfFloat RT/MRT 는 만들지 않는다. */
  function configureRenderer(renderer) {
    if (!renderer || typeof renderer !== 'object') throw new TypeError(L + ': configureRenderer 에는 WebGLRenderer 가 필요합니다');
    if (THREE.sRGBEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
    if (renderer.shadowMap && THREE.PCFShadowMap !== undefined) renderer.shadowMap.type = THREE.PCFShadowMap;
    const cap = capabilityReport(renderer);
    configured = Object.freeze({
      webgl2: cap.webgl2, outputEncoding: renderer.outputEncoding,
      shadowMapType: renderer.shadowMap ? renderer.shadowMap.type : null,
      halfFloat: false, mrt: false, renderTargets: 0,
    });
    return configured;
  }
  function makeGlowBatch(subOpts) {
    if (disposed) throw new Error(L + ': pass is disposed');
    const so = subOpts === undefined ? {} : assertOptionKeys(subOpts, GLOW_OPT_KEYS, L + '.createGlowBatch');
    const b = createGlowBatch(THREE, Object.assign({
      capacity: glowCapacity, parent, renderOrder, name: baseName + '_glow',
    }, so));
    glowBatches.push(b);
    return b;
  }
  function makeContactShadowBatch(subOpts) {
    if (disposed) throw new Error(L + ': pass is disposed');
    const so = subOpts === undefined ? {} : assertOptionKeys(subOpts, CONTACT_OPT_KEYS, L + '.createContactShadowBatch');
    const b = createContactShadowBatch(THREE, Object.assign({
      capacity: contactCapacity, parent, renderOrder: renderOrder + 1, name: baseName + '_contact',
    }, so));
    contactBatches.push(b);
    return b;
  }
  function makeInstanceBatch(geometry, material, subOpts) {
    if (disposed) throw new Error(L + ': pass is disposed');
    const so = subOpts === undefined ? {} : assertOptionKeys(subOpts, BATCH_OPT_KEYS, L + '.createInstanceBatch');
    const cap = so.capacity !== undefined ? Math.min(so.capacity, maxBatchInstances) : maxBatchInstances;
    const b = createInstanceBatch(THREE, geometry, material, Object.assign({ parent, name: baseName + '_instances' }, so, { capacity: cap }));
    instanceBatches.push(b);
    return b;
  }
  function stats() {
    let glowCount = 0; let contactCount = 0; let instanceCount = 0; let drawCalls = 0;
    for (const b of glowBatches) { const s = b.stats(); glowCount += s.count; drawCalls += s.drawCalls; }
    for (const b of contactBatches) { const s = b.stats(); contactCount += s.count; drawCalls += s.drawCalls; }
    for (const b of instanceBatches) { const s = b.stats(); instanceCount += s.count; drawCalls += s.drawCalls; }
    return Object.freeze({
      moduleId: MODULE_ID, glowBatches: glowBatches.length, contactBatches: contactBatches.length, instanceBatches: instanceBatches.length,
      glowCount, contactCount, instanceCount, drawCalls,
      safe: Object.freeze({ halfFloat: false, mrt: false, renderTargets: 0, singlePass: true }),
      configured,
    });
  }
  function dispose() {
    if (disposeReport) return disposeReport;
    disposed = true;
    for (const b of glowBatches) { try { b.dispose(); } catch (e) { /* noop */ } }
    for (const b of contactBatches) { try { b.dispose(); } catch (e) { /* noop */ } }
    for (const b of instanceBatches) { try { b.dispose(); } catch (e) { /* noop */ } }
    disposeReport = Object.freeze({
      module: MODULE_ID, kind: 'mobile_safe_render_pass', disposed: true,
      glows: glowBatches.length, contacts: contactBatches.length, instances: instanceBatches.length,
    });
    return disposeReport;
  }

  return {
    kind: 'mobile_safe_render_pass', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    config: Object.freeze({ glowCapacity, contactCapacity, maxBatchInstances, renderOrder }),
    configureRenderer, getCapabilityReport: capabilityReport,
    createGlowBatch: makeGlowBatch, createContactShadowBatch: makeContactShadowBatch, createInstanceBatch: makeInstanceBatch,
    stats, dispose,
    getConfigured() { return configured; },
    isDisposed() { return disposed; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 export
   ════════════════════════════════════════════════════════════════════════ */
export const MobileTextureBudgetV49 = Object.freeze({
  id: 'MobileTextureBudgetV49', create: createMobileTextureBudget, defaults: TEXTURE_BUDGET_DEFAULTS,
  ranges: TEXTURE_BUDGET_RANGES, presets: TEXTURE_BUDGET_PRESETS, roles: TEXTURE_ROLES,
  estimateTextureBytes, downscaledSize, roleCapFor, downsamplePixelData, floorPow2, isPowerOfTwo,
});
export const AdaptiveResolutionScalerV49 = Object.freeze({
  id: 'AdaptiveResolutionScalerV49', create: createAdaptiveResolutionScaler, defaults: SCALER_DEFAULTS,
  ranges: SCALER_RANGES, steps: PIXEL_RATIO_STEPS, computeFrameP95, percentileOfSorted,
});
export const MobileLODControllerV49 = Object.freeze({
  id: 'MobileLODControllerV49', create: createMobileLODController, defaults: LOD_DEFAULTS,
  ranges: LOD_RANGES, profiles: LOD_PROFILES, levels: LOD_LEVEL_NAMES,
  lodLevelForDistance, lodProfileFor,
});
export const MobileSafeRenderPassV49 = Object.freeze({
  id: 'MobileSafeRenderPassV49', create: createMobileSafeRenderPass, defaults: MOBILE_SAFE_DEFAULTS,
  ranges: MOBILE_SAFE_RANGES, shaders: MOBILE_SAFE_SHADERS, isMobileSafeShaderSource,
  createGlowBatch, createContactShadowBatch, createInstanceBatch,
});

export default {
  MODULE_ID, MODULE_VERSION,
  TEXTURE_BUDGET_PRESETS, TEXTURE_ROLES, TEXTURE_ROLE_DIVISOR, TEXTURE_BUDGET_DEFAULTS, TEXTURE_BUDGET_RANGES,
  isPowerOfTwo, floorPow2, estimateTextureBytes, downscaledSize, roleCapFor, downsamplePixelData,
  normalizeTextureBudgetOptions, createMobileTextureBudget, MobileTextureBudgetV49,
  PIXEL_RATIO_STEPS, SCALER_DEFAULTS, SCALER_RANGES, percentileOfSorted, computeFrameP95,
  normalizeScalerOptions, createAdaptiveResolutionScaler, AdaptiveResolutionScalerV49,
  LOD_LEVEL_NAMES, LOD_STATE_NAMES, LOD_PROFILES, LOD_DEFAULTS, LOD_RANGES,
  lodLevelForDistance, lodProfileFor, normalizeLodOptions, createMobileLODController, MobileLODControllerV49,
  GLOW_VERTEX_SHADER, GLOW_FRAGMENT_SHADER, CONTACT_VERTEX_SHADER, CONTACT_FRAGMENT_SHADER, MOBILE_SAFE_SHADERS,
  isMobileSafeShaderSource, MOBILE_SAFE_DEFAULTS, MOBILE_SAFE_RANGES,
  createGlowBatch, createContactShadowBatch, createInstanceBatch, createMobileSafeRenderPass, MobileSafeRenderPassV49,
};
