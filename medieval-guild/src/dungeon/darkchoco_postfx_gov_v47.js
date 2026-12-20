// darkchoco_postfx_gov_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「빛내림(God Rays) · 위기 비네팅(Vignette) · 적응형 FPS 품질 방어기(Adaptive Quality Governor)」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "공부한거 다꺼내" · "다반영"
//
// 외부 텍스처 파일 0 · 외부 라이브러리 0 — THREE 를 인자로 주입받는(import 없음) 경량 포스트FX·품질 방어 모듈.
// Three.js r147 (tools/darkchoco-v4/vendor/three.min.js) WebGL2 에서 컴파일 에러 0 으로 동작.
// 본편(dungeon3d.js · index.html) 무수정 · 신규 파일 전용.
//
//  1) createGodRayShafts(THREE, opts) → handle
//     신전 아치·횃불·숲 나뭇가지 사이로 떨어지는 부드러운 반투명 볼류메트릭 빛기둥.
//     · 1드로우콜: 모든 빛기둥을 하나의 병합 BufferGeometry(원뿔대 껍질) + ShaderMaterial 로 그린다.
//     · Fresnel 가장자리 감쇠 — 시선 벡터와 법선의 |N·V| 를 pow 로 올려 실루엣(가장자리)을 부드럽게 0 으로 감쇠.
//     · 3D 높이 페이드 — 정점 높이(vUv.y: 바닥 0 ~ 꼭대기 1)로 바닥·천장 끝단을 smoothstep 페이드.
//     · 미세 먼지 반짝임 — 셰이더 내부 3D 해시 격자 반짝임 + (선택) 2번째 드로우콜 Points 먼지(기본 240개, 0 이면 1드로우콜).
//     · 프리셋 temple(신전 아치) · torch(횃불) · forest(숲 나뭇가지) + 커스텀 shafts 지정.
//     · update(t) · setIntensity · setSparkle · setColor · setVisible · dispose(멱등)
//       dispose 는 재질·지오메트리·자식 정리·부모 분리를 단위별 try/catch 로 격리하고 하나가 던져도 나머지를
//       계속 정리한 뒤 항상 동일한 동결 보고서({disposed, geometries, materials, errors})를 보존·반환한다.
//
//  2) createVignetteOverlay(THREE, opts) → handle
//     피격·저체력·보스전 시 화면 '가장자리만' 은은하게 감기는 붉은/어두운 비네팅 + 심장박동(쿨럭-두근) 펄스.
//     · 전체 화면을 덮지 않는다 — 슈퍼엘립스 r 로 중심은 알파 0, 테두리에서만 smoothstep.
//     · iOS HalfFloat 불필요 — RGBA8 기본 프레임버퍼 호환 경량 알파 셰이더(블룸/렌더타깃 0).
//     · 모드 off · calm · damage · lowHp · boss · setHealth(hpRatio) 저체력 자동 가중 · flash(피격) · update(dt) · render(renderer).
//     · 하트비트: heartbeatPulse(phase) — 0..1 클램프된 이중 박동(lub-dub) 곡선(JS·GLSL 동일식).
//
//  3) createAdaptiveQualityGovernor(opts) → handle
//     이동 평균 프레임타임(ms) 측정 → 45fps 미만 지속 시 HIGH → MEDIUM → LOW 자동 강등,
//     58fps 이상 안정 시 히스테리시스(쿨다운 + 안정 지속) 후 한 단계씩 복구.
//     · getBudget() 은 동결된 예산 { pixelRatio, shadow, shadowQuality, shadowMapSize, shadowDistance,
//       particleDensity, maxParticles, bloom } 반환.
//     · update(frameMs) → 현재 tier 문자열 · getTier() · getBudget() · getStats() · reset() · dispose() 멱등.
//     · 무효 입력(NaN/Infinity/0 이하/비숫자) 무시 · 프레임 이상치 maxFrameMs 상한 클램프 · 콜백 예외 격리.
//
// 검증: qa/test_darkchoco_postfx_gov_v47.js (Node 단위) · qa/postfx_gov_v47_preview.html + qa/smoke_darkchoco_postfx_gov_v47.py (Playwright r147 WebGL2 실렌더 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_postfx_gov_v47';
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
   색 변환 — hex 문자열 검증
   ════════════════════════════════════════════════════════════════════════ */
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
function parseHex(hex, name, label) {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) {
    throw new TypeError(label + ': ' + name + ' 은 #rrggbb 형식 문자열이어야 합니다');
  }
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
// 선형 RGB(0..1) — r147 선형 조명·톤매핑 셰이더용
function hexToLinear(hex) {
  const [r, g, b] = parseHex(hex, 'color', 'preset');
  return Object.freeze([srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)]);
}
// 디스플레이 sRGB(0..1) — 톤매핑/인코딩을 거치지 않는 오버레이 셰이더용
function hexToDisplay(hex, name, label) {
  const [r, g, b] = parseHex(hex, name, label);
  return Object.freeze([r / 255, g / 255, b / 255]);
}
function hexToLinearChecked(hex, name, label) {
  const [r, g, b] = parseHex(hex, name, label);
  return Object.freeze([srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)]);
}

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 · 자원 레지스트리 · 멱등 디스포저
   ════════════════════════════════════════════════════════════════════════ */
function assertThree(THREE, label) {
  if (!THREE || (typeof THREE !== 'object' && typeof THREE !== 'function')) {
    throw new TypeError(label + ': THREE 객체가 필요합니다');
  }
}
function assertCtor(THREE, name, label) {
  if (typeof THREE[name] !== 'function') {
    throw new TypeError(label + ': THREE.' + name + ' 생성자가 필요합니다');
  }
}
function assertOptionsObject(opts, allowed, label) {
  if (opts === undefined) return {};
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) {
    throw new TypeError(label + ': opts 는 객체여야 합니다');
  }
  for (const k of Object.keys(opts)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return opts;
}
function readRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new RangeError(label + ': ' + name + ' 은 유한한 숫자여야 합니다');
  if (v < range[0] || v > range[1]) {
    throw new RangeError(label + ': ' + name + ' 은 ' + range[0] + '~' + range[1] + ' 범위여야 합니다 (' + v + ')');
  }
  return v;
}
function readOptRange(v, range, name, label, fallback) {
  if (v === undefined) return fallback;
  return readRange(v, range, name, label);
}
function readIntRange(v, range, name, label, fallback) {
  if (v === undefined) return fallback;
  if (!isFiniteNum(v) || Math.floor(v) !== v) {
    throw new RangeError(label + ': ' + name + ' 은 정수여야 합니다');
  }
  return readRange(v, range, name, label);
}
function readVec3(v, name, label) {
  if (!Array.isArray(v) || v.length !== 3) {
    throw new TypeError(label + ': ' + name + ' 은 숫자 3개 배열이어야 합니다');
  }
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(v[i])) throw new RangeError(label + ': ' + name + '[' + i + '] 은 유한한 숫자여야 합니다');
  }
  return [v[0], v[1], v[2]];
}
function readVec4(v, name, label) {
  if (!Array.isArray(v) || v.length !== 4) {
    throw new TypeError(label + ': ' + name + ' 은 숫자 4개 배열이어야 합니다');
  }
  for (let i = 0; i < 4; i += 1) {
    if (!isFiniteNum(v[i])) throw new RangeError(label + ': ' + name + '[' + i + '] 은 유한한 숫자여야 합니다');
  }
  return [v[0], v[1], v[2], v[3]];
}

// 결정론 PRNG (xorshift32) — Math.random 대체
function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function makeRegistry() {
  const geos = new Set();
  const mats = new Set();
  return {
    geos, mats,
    geo(g) { if (g) geos.add(g); return g; },
    mat(m) { if (m) mats.add(m); return m; },
  };
}
function makeDisposer(group, reg) {
  let disposed = false;
  let report = null;
  return {
    isDisposed() { return disposed; },
    dispose() {
      if (disposed) return report;
      disposed = true;
      let geometries = 0;
      let materials = 0;
      let errors = 0;
      // 단위별 예외 격리 — 재질 dispose 리스너가 던져도 지오메트리·자식 정리는 계속한다.
      for (const m of reg.mats) {
        if (!m || typeof m.dispose !== 'function') continue;
        try { m.dispose(); materials += 1; } catch (e) { errors += 1; }
      }
      for (const g of reg.geos) {
        if (!g || typeof g.dispose !== 'function') continue;
        try { g.dispose(); geometries += 1; } catch (e) { errors += 1; }
      }
      try {
        if (group && typeof group.clear === 'function') group.clear();
        else if (group && Array.isArray(group.children)) {
          while (group.children.length > 0) group.remove(group.children[group.children.length - 1]);
        }
      } catch (e) { errors += 1; }
      // 빈 그룹/씬이 부모에 남지 않도록 핸들이 분리까지 책임진다.
      try {
        if (group && group.parent && typeof group.parent.remove === 'function') group.parent.remove(group);
      } catch (e) { errors += 1; }
      report = Object.freeze({ disposed: true, geometries, materials, errors });
      return report;
    },
  };
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 1e-9)) return [0, 1, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

/* ════════════════════════════════════════════════════════════════════════
   1) 빛내림(God Rays) — 프리셋 3종 · 규격
   ════════════════════════════════════════════════════════════════════════ */
export const GODRAY_PRESET_KEYS = Object.freeze(['temple', 'torch', 'forest']);
export const DEFAULT_GODRAY_PRESET = 'temple';
export const MAX_SHAFTS = 24;
export const SHAFT_RADIUS_RANGE = Object.freeze([0.02, 6]);
export const SHAFT_INTENSITY_RANGE = Object.freeze([0, 3]);
export const GODRAY_INTENSITY_RANGE = Object.freeze([0, 3]);
export const EDGE_POWER_RANGE = Object.freeze([0.4, 8]);
export const SPARKLE_RANGE = Object.freeze([0, 3]);
export const DUST_COUNT_RANGE = Object.freeze([0, 2000]);
export const DUST_SIZE_RANGE = Object.freeze([0.5, 12]);
export const DUST_SCALE_RANGE = Object.freeze([0.2, 6]);
export const STREAK_RANGE = Object.freeze([0, 1]);
export const FLOW_RANGE = Object.freeze([0, 4]);
export const SEED_RANGE = Object.freeze([0, 4294967295]);
export const SEGMENTS_RADIAL_RANGE = Object.freeze([6, 20]);
export const SEGMENTS_HEIGHT_RANGE = Object.freeze([2, 10]);
export const PIXEL_RATIO_RANGE = Object.freeze([0.25, 4]);
export const DEFAULT_HEIGHT_FADE = Object.freeze([0.0, 0.30, 0.93, 1.0]); // 바닥 페이드 시작·끝, 꼭대기 페이드 시작·끝 (vUv.y)
export const DEFAULT_DUST_COUNT = 240;

// 빛기둥 1개: top(꼭대기 중심) → bottom(바닥 중심), 위가 좁고 아래로 퍼진다.
export const GODRAY_PRESETS = Object.freeze({
  // ── 신전 아치 — 위쪽 아치 틈에서 대각선으로 쏟아지는 황금빛 기둥 5개 ──
  temple: Object.freeze({
    ko: '신전 아치', hex: '#ffd489', color: hexToLinear('#ffd489'),
    intensity: 1.0, edgePower: 1.9, sparkle: 1.0, dustScale: 1.35, streak: 0.5, flow: 0.55,
    dustHex: '#ffe9b8', dustColor: hexToLinear('#ffe9b8'), dustSize: 2.6, dustCount: 240,
    shafts: Object.freeze([
      Object.freeze({ top: Object.freeze([-3.35, 9.4, -10.6]), bottom: Object.freeze([-0.55, 0.1, -8.4]), topRadius: 0.34, bottomRadius: 1.28, intensity: 1.0, phase: 0.11 }),
      Object.freeze({ top: Object.freeze([-1.15, 9.4, -7.4]), bottom: Object.freeze([1.65, 0.1, -5.3]), topRadius: 0.28, bottomRadius: 1.12, intensity: 0.86, phase: 0.42 }),
      Object.freeze({ top: Object.freeze([-3.05, 9.4, -4.2]), bottom: Object.freeze([-0.25, 0.1, -2.2]), topRadius: 0.30, bottomRadius: 1.18, intensity: 0.92, phase: 0.73 }),
      Object.freeze({ top: Object.freeze([0.55, 9.4, -12.6]), bottom: Object.freeze([3.15, 0.1, -10.5]), topRadius: 0.24, bottomRadius: 0.95, intensity: 0.70, phase: 0.28 }),
      Object.freeze({ top: Object.freeze([-2.20, 9.4, -15.6]), bottom: Object.freeze([0.40, 0.1, -13.6]), topRadius: 0.26, bottomRadius: 1.02, intensity: 0.62, phase: 0.57 }),
    ]),
  }),
  // ── 횃불 — 화로 위 짧고 따뜻한 주황빛 기둥 3개 ──
  torch: Object.freeze({
    ko: '횃불', hex: '#ff9c52', color: hexToLinear('#ff9c52'),
    intensity: 0.9, edgePower: 2.4, sparkle: 1.3, dustScale: 2.6, streak: 0.35, flow: 1.1,
    dustHex: '#ffbe7a', dustColor: hexToLinear('#ffbe7a'), dustSize: 2.2, dustCount: 120,
    shafts: Object.freeze([
      Object.freeze({ top: Object.freeze([-1.9, 2.35, 0.0]), bottom: Object.freeze([-1.85, 0.35, 0.08]), topRadius: 0.12, bottomRadius: 0.46, intensity: 1.0, phase: 0.05 }),
      Object.freeze({ top: Object.freeze([1.9, 2.35, 0.0]), bottom: Object.freeze([1.85, 0.35, 0.08]), topRadius: 0.12, bottomRadius: 0.46, intensity: 0.9, phase: 0.41 }),
      Object.freeze({ top: Object.freeze([0.0, 2.6, -1.2]), bottom: Object.freeze([0.05, 0.35, -1.15]), topRadius: 0.10, bottomRadius: 0.40, intensity: 0.75, phase: 0.77 }),
    ]),
  }),
  // ── 숲 나뭇가지 — 수관 틈으로 비스듬히 내리쬐는 옅은 연두빛 기둥 6개 ──
  forest: Object.freeze({
    ko: '숲 나뭇가지', hex: '#dfe6a6', color: hexToLinear('#dfe6a6'),
    intensity: 0.82, edgePower: 1.7, sparkle: 0.9, dustScale: 1.1, streak: 0.65, flow: 0.4,
    dustHex: '#f2f6cf', dustColor: hexToLinear('#f2f6cf'), dustSize: 2.4, dustCount: 200,
    shafts: Object.freeze([
      Object.freeze({ top: Object.freeze([-3.4, 10.2, -1.2]), bottom: Object.freeze([-1.2, 0.1, 1.0]), topRadius: 0.20, bottomRadius: 0.98, intensity: 0.95, phase: 0.13 }),
      Object.freeze({ top: Object.freeze([-0.6, 10.6, -3.4]), bottom: Object.freeze([1.4, 0.1, -1.6]), topRadius: 0.18, bottomRadius: 0.92, intensity: 0.82, phase: 0.36 }),
      Object.freeze({ top: Object.freeze([2.6, 10.0, -5.0]), bottom: Object.freeze([4.2, 0.1, -3.3]), topRadius: 0.16, bottomRadius: 0.78, intensity: 0.68, phase: 0.59 }),
      Object.freeze({ top: Object.freeze([-2.8, 10.4, 4.2]), bottom: Object.freeze([-0.9, 0.1, 6.0]), topRadius: 0.18, bottomRadius: 0.88, intensity: 0.76, phase: 0.82 }),
      Object.freeze({ top: Object.freeze([1.0, 10.9, 2.2]), bottom: Object.freeze([2.9, 0.1, 4.0]), topRadius: 0.15, bottomRadius: 0.80, intensity: 0.64, phase: 0.24 }),
      Object.freeze({ top: Object.freeze([3.6, 10.3, -9.0]), bottom: Object.freeze([5.1, 0.1, -7.4]), topRadius: 0.15, bottomRadius: 0.72, intensity: 0.55, phase: 0.68 }),
    ]),
  }),
});

const SHAFT_KEYS = ['top', 'bottom', 'topRadius', 'bottomRadius', 'intensity', 'phase'];
const GODRAY_OPTION_KEYS = ['preset', 'shafts', 'color', 'intensity', 'edgePower', 'sparkle', 'dustCount', 'dustSize',
  'dustScale', 'dustColor', 'streak', 'flow', 'seed', 'segmentsRadial', 'segmentsHeight', 'pixelRatio', 'heightFade'];

function normalizeShaft(s, i, label) {
  const tag = label + ': shafts[' + i + ']';
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new TypeError(tag + ' 객체가 필요합니다');
  for (const k of Object.keys(s)) {
    if (SHAFT_KEYS.indexOf(k) < 0) throw new TypeError(tag + ' 알 수 없는 키 ' + k);
  }
  const top = readVec3(s.top, 'shafts[' + i + '].top', label);
  const bottom = readVec3(s.bottom, 'shafts[' + i + '].bottom', label);
  const len = Math.hypot(bottom[0] - top[0], bottom[1] - top[1], bottom[2] - top[2]);
  if (!(len > 0.05)) throw new RangeError(tag + ' top 과 bottom 이 너무 가깝습니다 (길이 ≤ 0.05)');
  if (!(top[1] > bottom[1])) throw new RangeError(tag + ' top[1] 이 bottom[1] 보다 높아야 합니다');
  const topRadius = readOptRange(s.topRadius, SHAFT_RADIUS_RANGE, 'shafts[' + i + '].topRadius', label, 0.34);
  const bottomRadius = readOptRange(s.bottomRadius, SHAFT_RADIUS_RANGE, 'shafts[' + i + '].bottomRadius', label, 1.0);
  if (bottomRadius < topRadius) throw new RangeError(tag + ' bottomRadius 는 topRadius 이상이어야 합니다');
  const intensity = readOptRange(s.intensity, SHAFT_INTENSITY_RANGE, 'shafts[' + i + '].intensity', label, 1.0);
  let phase = 0.37 * i;
  if (s.phase !== undefined) {
    if (!isFiniteNum(s.phase)) throw new RangeError(tag + ' phase 는 유한한 숫자여야 합니다');
    phase = s.phase;
  }
  return Object.freeze({
    top: Object.freeze(top), bottom: Object.freeze(bottom),
    topRadius, bottomRadius, intensity, phase, length: len,
  });
}

export function normalizeGodRayOptions(opts) {
  const label = 'createGodRayShafts';
  const o = assertOptionsObject(opts, GODRAY_OPTION_KEYS, label);
  let preset = DEFAULT_GODRAY_PRESET;
  if (o.preset !== undefined) {
    if (typeof o.preset !== 'string' || GODRAY_PRESET_KEYS.indexOf(o.preset) < 0) {
      throw new RangeError(label + ': 알 수 없는 preset ' + String(o.preset) + ' (temple | torch | forest)');
    }
    preset = o.preset;
  }
  const P = GODRAY_PRESETS[preset];

  let shafts;
  if (o.shafts === undefined) {
    shafts = Object.freeze(P.shafts.map((s, i) => normalizeShaft(s, i, label)));
  } else {
    if (!Array.isArray(o.shafts)) throw new TypeError(label + ': shafts 는 배열이어야 합니다');
    if (o.shafts.length < 1 || o.shafts.length > MAX_SHAFTS) {
      throw new RangeError(label + ': shafts 개수는 1~' + MAX_SHAFTS + ' 이어야 합니다 (' + o.shafts.length + ')');
    }
    shafts = Object.freeze(o.shafts.map((s, i) => normalizeShaft(s, i, label)));
  }

  const color = o.color === undefined ? P.color : hexToLinearChecked(o.color, 'color', label);
  const dustColor = o.dustColor === undefined ? P.dustColor : hexToLinearChecked(o.dustColor, 'dustColor', label);
  const intensity = readOptRange(o.intensity, GODRAY_INTENSITY_RANGE, 'intensity', label, P.intensity);
  const edgePower = readOptRange(o.edgePower, EDGE_POWER_RANGE, 'edgePower', label, P.edgePower);
  const sparkle = readOptRange(o.sparkle, SPARKLE_RANGE, 'sparkle', label, P.sparkle);
  const dustCount = readIntRange(o.dustCount, DUST_COUNT_RANGE, 'dustCount', label, P.dustCount);
  const dustSize = readOptRange(o.dustSize, DUST_SIZE_RANGE, 'dustSize', label, P.dustSize);
  const dustScale = readOptRange(o.dustScale, DUST_SCALE_RANGE, 'dustScale', label, P.dustScale);
  const streak = readOptRange(o.streak, STREAK_RANGE, 'streak', label, P.streak);
  const flow = readOptRange(o.flow, FLOW_RANGE, 'flow', label, P.flow);
  const seed = readIntRange(o.seed, SEED_RANGE, 'seed', label, 4707);
  const segmentsRadial = readIntRange(o.segmentsRadial, SEGMENTS_RADIAL_RANGE, 'segmentsRadial', label, 10);
  const segmentsHeight = readIntRange(o.segmentsHeight, SEGMENTS_HEIGHT_RANGE, 'segmentsHeight', label, 5);
  const pixelRatio = readOptRange(o.pixelRatio, PIXEL_RATIO_RANGE, 'pixelRatio', label, 1.0);

  let heightFade = DEFAULT_HEIGHT_FADE.slice();
  if (o.heightFade !== undefined) {
    heightFade = readVec4(o.heightFade, 'heightFade', label);
    const [b0, b1, t0, t1] = heightFade;
    if (!(b0 >= 0 && b0 < b1 && b1 <= t0 && t0 < t1 && t1 <= 1)) {
      throw new RangeError(label + ': heightFade 는 0 ≤ b0 < b1 ≤ t0 < t1 ≤ 1 순서여야 합니다');
    }
  }

  return Object.freeze({
    preset, presetKo: P.ko, shafts, color, dustColor,
    intensity, edgePower, sparkle, dustCount, dustSize, dustScale, streak, flow,
    seed, segmentsRadial, segmentsHeight, pixelRatio, heightFade: Object.freeze(heightFade.slice()),
  });
}

/* ── 빛기둥 꼭짓점/프래그먼트 셰이더 (r147 · WebGL2) ── */
const SHAFT_VERTEX_SHADER = [
  'attribute vec2 aUv;',
  'attribute vec3 aParams;',
  'varying vec2 vUv;',
  'varying vec3 vWorldPos;',
  'varying vec3 vViewPos;',
  'varying vec3 vViewNormal;',
  'varying vec3 vParams;',
  'void main() {',
  '  vUv = aUv;',
  '  vParams = aParams;',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vWorldPos = wp.xyz;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  vViewPos = mv.xyz;',
  '  vViewNormal = normalize(normalMatrix * normal);',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');

const SHAFT_FRAGMENT_SHADER = [
  'uniform vec3 uColor;',
  'uniform float uTime;',
  'uniform float uIntensity;',
  'uniform float uEdgePower;',
  'uniform vec4 uHeightFade;',
  'uniform float uSparkle;',
  'uniform float uDustScale;',
  'uniform float uStreak;',
  'uniform float uFlow;',
  'varying vec2 vUv;',
  'varying vec3 vWorldPos;',
  'varying vec3 vViewPos;',
  'varying vec3 vViewNormal;',
  'varying vec3 vParams;',
  'vec3 hash33(vec3 p) {',
  '  p = fract(p * vec3(0.1031, 0.1030, 0.0973));',
  '  p += dot(p, p.yxz + 33.33);',
  '  return fract((p.xxy + p.yxx) * p.zyx);',
  '}',
  'void main() {',
  '  vec3 V = normalize(-vViewPos);',
  '  float ndv = clamp(abs(dot(normalize(vViewNormal), V)), 0.0, 1.0);',
  '  float edge = pow(ndv, uEdgePower);',
  '  float hfBottom = smoothstep(uHeightFade.x, uHeightFade.y, vUv.y);',
  '  float hfTop = 1.0 - smoothstep(uHeightFade.z, uHeightFade.w, vUv.y);',
  '  float hf = hfBottom * hfTop;',
  '  float ph = vParams.y * 6.2831853;',
  '  float wisp = 0.82 + 0.18 * sin(vWorldPos.y * 1.7 - uTime * uFlow + ph) * sin(vUv.x * 12.56637 + ph * 0.5 + uTime * 0.23);',
  '  float streak = 1.0 - uStreak * 0.5 * (0.5 + 0.5 * sin(vUv.x * 31.41593 + ph + sin(vWorldPos.y * 2.3 + uTime * 0.7) * 1.3));',
  '  vec3 dp = vWorldPos * uDustScale + vec3(0.0, -uTime * 0.35, 0.0);',
  '  vec3 cell = floor(dp);',
  '  vec3 f = fract(dp) - 0.5;',
  '  vec3 rnd = hash33(cell);',
  '  vec3 off = (rnd - 0.5) * 0.62;',
  '  float speck = 1.0 - smoothstep(0.0, 0.16, length(f - off));',
  '  float tw = pow(max(0.0, sin(uTime * (1.2 + rnd.x * 2.6) + rnd.y * 43.0)), 12.0);',
  '  float dust = speck * step(0.72, rnd.z) * tw * uSparkle;',
  '  float body = edge * hf * wisp * streak * uIntensity * vParams.x;',
  '  vec3 col = uColor * body + vec3(1.0, 0.94, 0.80) * (dust * edge * hf * 0.85 * vParams.x);',
  '  gl_FragColor = vec4(col, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

const DUST_VERTEX_SHADER = [
  'attribute vec2 aSeed;',
  'uniform float uTime;',
  'uniform float uDustSize;',
  'uniform float uPixelRatio;',
  'uniform float uSparkle;',
  'varying float vTw;',
  'void main() {',
  '  vec3 p = position;',
  '  float ph = aSeed.x * 6.2831853;',
  '  p.x += sin(uTime * 0.35 + ph) * 0.20;',
  '  p.y += sin(uTime * 0.27 + ph * 1.7) * 0.24;',
  '  p.z += cos(uTime * 0.31 + ph * 0.7) * 0.20;',
  '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
  '  gl_Position = projectionMatrix * mv;',
  '  float tw = 0.35 + 0.65 * pow(max(0.0, sin(uTime * (0.8 + aSeed.x * 2.4) + aSeed.x * 37.0)), 6.0);',
  '  vTw = tw * aSeed.y * uSparkle;',
  '  gl_PointSize = clamp(uDustSize * aSeed.y * uPixelRatio * (10.0 / max(0.5, -mv.z)), 1.0, 28.0);',
  '}',
].join('\n');

const DUST_FRAGMENT_SHADER = [
  'uniform vec3 uDustColor;',
  'varying float vTw;',
  'void main() {',
  '  float d = length(gl_PointCoord - vec2(0.5));',
  '  float a = smoothstep(0.5, 0.06, d);',
  '  gl_FragColor = vec4(uDustColor * (a * vTw), 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '}',
].join('\n');

/* ── 지오메트리 빌더 ── */
function shaftFrame(sh) {
  const ax = [sh.bottom[0] - sh.top[0], sh.bottom[1] - sh.top[1], sh.bottom[2] - sh.top[2]];
  const L = Math.hypot(ax[0], ax[1], ax[2]);
  const a = [ax[0] / L, ax[1] / L, ax[2] / L];
  const helper = Math.abs(a[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  const u = normalize3(cross3(helper, a));
  const v = cross3(a, u);
  return { a, u, v, len: L };
}
function radAt(sh, t) {
  // 위(topRadius)에서 아래(bottomRadius)로 퍼지는 원뿔대(살짝 오목하게 퍼짐)
  return sh.topRadius + (sh.bottomRadius - sh.topRadius) * Math.pow(t, 1.12);
}

function buildShaftGeometry(THREE, o) {
  const S = o.shafts;
  const R = o.segmentsRadial;
  const H = o.segmentsHeight;
  const vertsPer = (R + 1) * (H + 1);
  const totalV = S.length * vertsPer;
  const totalIdx = S.length * R * H * 6;
  const pos = new Float32Array(totalV * 3);
  const nor = new Float32Array(totalV * 3);
  const uv = new Float32Array(totalV * 2);
  const par = new Float32Array(totalV * 3);
  const idx = new Uint16Array(totalIdx);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let s = 0; s < S.length; s += 1) {
    const sh = S[s];
    const F = shaftFrame(sh);
    const base = s * vertsPer;
    for (let j = 0; j <= H; j += 1) {
      const t = j / H;           // 0 = 꼭대기, 1 = 바닥
      const h = 1 - t;            // vUv.y: 꼭대기 1 → 바닥 0
      const cx = sh.top[0] + (sh.bottom[0] - sh.top[0]) * t;
      const cy = sh.top[1] + (sh.bottom[1] - sh.top[1]) * t;
      const cz = sh.top[2] + (sh.bottom[2] - sh.top[2]) * t;
      const rad = radAt(sh, t);
      for (let i = 0; i <= R; i += 1) {
        const th = (i / R) * TAU;
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        const dx = F.u[0] * cs + F.v[0] * sn;
        const dy = F.u[1] * cs + F.v[1] * sn;
        const dz = F.u[2] * cs + F.v[2] * sn;
        const vi = base + j * (R + 1) + i;
        pos[vi * 3] = cx + dx * rad; pos[vi * 3 + 1] = cy + dy * rad; pos[vi * 3 + 2] = cz + dz * rad;
        nor[vi * 3] = dx; nor[vi * 3 + 1] = dy; nor[vi * 3 + 2] = dz;
        if (cy + dy * rad < minY) minY = cy + dy * rad;
        if (cy + dy * rad > maxY) maxY = cy + dy * rad;
        uv[vi * 2] = i / R; uv[vi * 2 + 1] = h;
        par[vi * 3] = sh.intensity; par[vi * 3 + 1] = sh.phase; par[vi * 3 + 2] = s;
      }
    }
    let ii = s * R * H * 6;
    for (let j = 0; j < H; j += 1) {
      for (let i = 0; i < R; i += 1) {
        const a0 = base + j * (R + 1) + i;
        const a1 = a0 + 1;
        const b0 = a0 + (R + 1);
        const b1 = b0 + 1;
        idx[ii] = a0; idx[ii + 1] = b0; idx[ii + 2] = a1;
        idx[ii + 3] = a1; idx[ii + 4] = b0; idx[ii + 5] = b1;
        ii += 6;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('aParams', new THREE.BufferAttribute(par, 3));
  geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geometry, vertices: totalV, triangles: totalIdx / 3, minY, maxY };
}

function buildDustGeometry(THREE, o) {
  const n = o.dustCount;
  const S = o.shafts;
  const frames = S.map(shaftFrame);
  const pos = new Float32Array(n * 3);
  const seedAttr = new Float32Array(n * 2);
  const rng = makeRng((o.seed ^ 0x9e3779b9) >>> 0);
  for (let k = 0; k < n; k += 1) {
    const si = Math.min(S.length - 1, Math.floor(rng() * S.length));
    const sh = S[si];
    const F = frames[si];
    const t = 0.08 + rng() * 0.86; // 끝단은 피해서
    const cx = sh.top[0] + (sh.bottom[0] - sh.top[0]) * t;
    const cy = sh.top[1] + (sh.bottom[1] - sh.top[1]) * t;
    const cz = sh.top[2] + (sh.bottom[2] - sh.top[2]) * t;
    const rad = radAt(sh, t) * 0.86 * Math.sqrt(rng());
    const th = rng() * TAU;
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    pos[k * 3] = cx + (F.u[0] * cs + F.v[0] * sn) * rad;
    pos[k * 3 + 1] = cy + (F.u[1] * cs + F.v[1] * sn) * rad;
    pos[k * 3 + 2] = cz + (F.u[2] * cs + F.v[2] * sn) * rad;
    seedAttr[k * 2] = rng();
    seedAttr[k * 2 + 1] = 0.55 + rng() * 0.9;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seedAttr, 2));
  return { geometry, dustCount: n };
}

export const SHADER_SOURCES = Object.freeze({
  shaftVertex: SHAFT_VERTEX_SHADER, shaftFragment: SHAFT_FRAGMENT_SHADER,
  dustVertex: DUST_VERTEX_SHADER, dustFragment: DUST_FRAGMENT_SHADER,
  vignetteVertex: [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}',
  ].join('\n'),
  vignetteFragment: [
    'uniform vec3 uColorDark;',
    'uniform vec3 uColorRed;',
    'uniform vec4 uShape;',          // x inner, y outer, z pulseMin, w pulseDepth
    'uniform float uTime;',
    'uniform float uHeartRate;',
    'uniform float uHeartPhase;',
    'uniform float uIntensity;',
    'uniform float uFlash;',
    'uniform float uLowHp;',
    'uniform float uAlphaMax;',
    'varying vec2 vUv;',
    'float hb(float ph) {',
    '  float t = fract(ph);',
    '  float a = (t - 0.12) / 0.060;',
    '  float b = (t - 0.34) / 0.052;',
    '  float lub = exp(-a * a);',
    '  float dub = 0.58 * exp(-b * b);',
    '  return clamp(lub + dub, 0.0, 1.0);',
    '}',
    'void main() {',
    '  vec2 p = vUv * 2.0 - 1.0;',
    '  vec2 e = pow(abs(p), vec2(2.6));',
    '  float r = pow(e.x + e.y, 1.0 / 2.6);',
    '  float inner = clamp(uShape.x - uLowHp * 0.10 - uFlash * 0.08, 0.05, 0.95);',
    '  float outer = max(uShape.y, inner + 0.05);',
    '  float edge = smoothstep(inner, outer, r);',
    '  float rim = smoothstep(inner + 0.14, outer, r);',
    '  vec3 col = mix(uColorRed, uColorDark, rim);',
    '  float glow = smoothstep(inner, inner + 0.20, r) * (1.0 - smoothstep(inner + 0.20, min(outer, inner + 0.55), r));',
    '  col = mix(col, uColorRed, clamp(glow * (0.30 + 0.45 * uFlash + 0.30 * uLowHp), 0.0, 1.0));',
    '  float pulse = mix(uShape.z, 1.0, hb(uTime * uHeartRate - uHeartPhase));',
    '  float boost = 1.0 + uLowHp * 0.7 + uFlash * 1.4;',
    '  float a = edge * clamp(uIntensity * pulse * boost, 0.0, 1.0) * uAlphaMax;',
    '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(a, 0.0, uAlphaMax));',
    '}',
  ].join('\n'),
});

/* ════════════════════════════════════════════════════════════════════════
   createGodRayShafts(THREE, opts) — 1~2 드로우콜 볼류메트릭 빛기둥
   ════════════════════════════════════════════════════════════════════════ */
export function createGodRayShafts(THREE, opts) {
  const label = 'createGodRayShafts';
  assertThree(THREE, label);
  for (const c of ['Group', 'Mesh', 'BufferGeometry', 'BufferAttribute', 'ShaderMaterial']) assertCtor(THREE, c, label);
  const o = normalizeGodRayOptions(opts);
  if (o.dustCount > 0) assertCtor(THREE, 'Points', label);

  const reg = makeRegistry();
  const group = new THREE.Group();
  group.name = 'v47_godray_' + o.preset;

  const built = buildShaftGeometry(THREE, o);
  reg.geo(built.geometry);
  const uniforms = {
    uColor: { value: o.color.slice() },
    uTime: { value: 0 },
    uIntensity: { value: o.intensity },
    uEdgePower: { value: o.edgePower },
    uHeightFade: { value: o.heightFade.slice() },
    uSparkle: { value: o.sparkle },
    uDustScale: { value: o.dustScale },
    uStreak: { value: o.streak },
    uFlow: { value: o.flow },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SHAFT_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, SHAFT_FRAGMENT_SHADER),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
  material.name = 'v47_godray_material_' + o.preset;
  reg.mat(material);
  const mesh = new THREE.Mesh(built.geometry, material);
  mesh.name = 'v47_godray_shafts_' + o.preset;
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  group.add(mesh);

  let dust = null;
  if (o.dustCount > 0) {
    const db = buildDustGeometry(THREE, o);
    reg.geo(db.geometry);
    const dUniforms = {
      uTime: uniforms.uTime, // 빛기둥과 같은 { value } 공유 — update(t) 한 번으로 동기
      uDustColor: { value: o.dustColor.slice() },
      uDustSize: { value: o.dustSize },
      uPixelRatio: { value: o.pixelRatio },
      uSparkle: { value: o.sparkle },
    };
    const dMat = new THREE.ShaderMaterial({
      uniforms: dUniforms,
      vertexShader: DUST_VERTEX_SHADER,
      fragmentShader: compatFragmentShader(THREE, DUST_FRAGMENT_SHADER),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    dMat.name = 'v47_godray_dust_' + o.preset;
    reg.mat(dMat);
    const pts = new THREE.Points(db.geometry, dMat);
    pts.name = 'v47_godray_dust_points_' + o.preset;
    pts.renderOrder = 7;
    pts.frustumCulled = false;
    group.add(pts);
    dust = { points: pts, geometry: db.geometry, material: dMat, uniforms: dUniforms, count: db.dustCount };
  }

  const disposer = makeDisposer(group, reg);
  const P = GODRAY_PRESETS[o.preset];
  const stats = Object.freeze({
    geometries: reg.geos.size, materials: reg.mats.size, meshes: 1, points: dust ? 1 : 0,
    drawCalls: dust ? 2 : 1, vertices: built.vertices, triangles: built.triangles,
    shafts: o.shafts.length, dustCount: o.dustCount,
    minY: +built.minY.toFixed(3), maxY: +built.maxY.toFixed(3),
  });
  const state = { time: 0, intensity: o.intensity, sparkle: o.sparkle, visible: true };

  const handle = {
    kind: 'godrays', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    preset: o.preset, ko: P.ko, seed: o.seed, color: o.color.slice(), shaftCount: o.shafts.length,
    group, mesh, geometry: built.geometry, material, uniforms, dust, stats,
    options: o,
    getTime() { return state.time; },
    getIntensity() { return state.intensity; },
    getSparkle() { return state.sparkle; },
    update(t) {
      if (disposer.isDisposed() || !isFiniteNum(t) || t < 0) return state.time;
      state.time = t;
      uniforms.uTime.value = t;
      return state.time;
    },
    setIntensity(v) {
      if (disposer.isDisposed()) return state.intensity;
      const n = readRange(v, GODRAY_INTENSITY_RANGE, 'intensity', label + '.setIntensity');
      state.intensity = n;
      uniforms.uIntensity.value = n;
      return n;
    },
    setSparkle(v) {
      if (disposer.isDisposed()) return state.sparkle;
      const n = readRange(v, SPARKLE_RANGE, 'sparkle', label + '.setSparkle');
      state.sparkle = n;
      uniforms.uSparkle.value = n;
      if (dust) dust.uniforms.uSparkle.value = n;
      return n;
    },
    setColor(hex) {
      if (disposer.isDisposed()) return null;
      const c = hexToLinearChecked(hex, 'color', label + '.setColor');
      uniforms.uColor.value[0] = c[0];
      uniforms.uColor.value[1] = c[1];
      uniforms.uColor.value[2] = c[2];
      return [c[0], c[1], c[2]];
    },
    setVisible(v) {
      state.visible = !!v;
      group.visible = state.visible;
      return state.visible;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   2) 위기 비네팅(Vignette Overlay) — 가장자리 전용 · 심장박동 펄스 · RGBA8 호환
   ════════════════════════════════════════════════════════════════════════ */
export const VIGNETTE_MODES = Object.freeze(['off', 'calm', 'damage', 'lowHp', 'boss']);
export const VIGNETTE_HEART_RATE_RANGE = Object.freeze([0.4, 4.0]);  // Hz (24~240 bpm)
export const VIGNETTE_INNER_RANGE = Object.freeze([0.05, 0.95]);
export const VIGNETTE_OUTER_RANGE = Object.freeze([0.3, 1.8]);
export const VIGNETTE_INTENSITY_RANGE = Object.freeze([0, 1]);
export const VIGNETTE_PULSE_DEPTH_RANGE = Object.freeze([0, 1]);
export const VIGNETTE_PULSE_MIN_RANGE = Object.freeze([0, 1]);
export const VIGNETTE_FLASH_DECAY_RANGE = Object.freeze([0.05, 5.0]); // 초
export const VIGNETTE_ALPHA_MAX_RANGE = Object.freeze([0.05, 1.0]);
export const VIGNETTE_LOWHP_THRESHOLD_RANGE = Object.freeze([0.01, 1.0]);
export const HEARTBEAT_LUB_POS = 0.12;
export const HEARTBEAT_DUB_POS = 0.34;

export const VIGNETTE_PRESETS = Object.freeze({
  off: Object.freeze({
    ko: '꺼짐', hexDark: '#000000', hexRed: '#000000', colorDark: hexToDisplay('#000000', 'colorDark', 'preset'), colorRed: hexToDisplay('#000000', 'colorRed', 'preset'),
    inner: 0.9, outer: 1.2, intensity: 0, pulseDepth: 0, pulseMin: 0.5, heartRate: 1.0, alphaMax: 0.9,
  }),
  calm: Object.freeze({
    ko: '평온', hexDark: '#04050a', hexRed: '#1a0b10', colorDark: hexToDisplay('#04050a', 'colorDark', 'preset'), colorRed: hexToDisplay('#1a0b10', 'colorRed', 'preset'),
    inner: 0.74, outer: 1.16, intensity: 0.55, pulseDepth: 0, pulseMin: 0.5, heartRate: 1.05, alphaMax: 0.70,
  }),
  damage: Object.freeze({
    ko: '피격', hexDark: '#1c0406', hexRed: '#b81f1c', colorDark: hexToDisplay('#1c0406', 'colorDark', 'preset'), colorRed: hexToDisplay('#b81f1c', 'colorRed', 'preset'),
    inner: 0.60, outer: 1.08, intensity: 0.88, pulseDepth: 0.45, pulseMin: 0.42, heartRate: 1.45, alphaMax: 0.88,
  }),
  lowHp: Object.freeze({
    ko: '저체력', hexDark: '#140204', hexRed: '#d4241f', colorDark: hexToDisplay('#140204', 'colorDark', 'preset'), colorRed: hexToDisplay('#d4241f', 'colorRed', 'preset'),
    inner: 0.50, outer: 1.06, intensity: 0.98, pulseDepth: 0.72, pulseMin: 0.34, heartRate: 1.55, alphaMax: 0.92,
  }),
  boss: Object.freeze({
    ko: '보스전', hexDark: '#0c0204', hexRed: '#a0181a', colorDark: hexToDisplay('#0c0204', 'colorDark', 'preset'), colorRed: hexToDisplay('#a0181a', 'colorRed', 'preset'),
    inner: 0.58, outer: 1.10, intensity: 0.85, pulseDepth: 0.60, pulseMin: 0.38, heartRate: 1.25, alphaMax: 0.90,
  }),
});
export const DEFAULT_VIGNETTE_MODE = 'calm';

// 이중 박동(lub-dub) 곡선 — phase 는 임의 실수(주기 1), 반환은 항상 0..1 로 클램프.
export function heartbeatPulse(phase) {
  if (!isFiniteNum(phase)) return 0;
  const t = phase - Math.floor(phase);
  const a = (t - HEARTBEAT_LUB_POS) / 0.060;
  const b = (t - HEARTBEAT_DUB_POS) / 0.052;
  const lub = Math.exp(-a * a);
  const dub = 0.58 * Math.exp(-b * b);
  return clamp(lub + dub, 0, 1);
}

const VIGNETTE_OPTION_KEYS = ['mode', 'intensity', 'pulseDepth', 'pulseMin', 'heartRate', 'heartPhase', 'inner', 'outer',
  'colorDark', 'colorRed', 'flashDecay', 'alphaMax', 'lowHpThreshold'];

export function normalizeVignetteOptions(opts) {
  const label = 'createVignetteOverlay';
  const o = assertOptionsObject(opts, VIGNETTE_OPTION_KEYS, label);
  let mode = DEFAULT_VIGNETTE_MODE;
  if (o.mode !== undefined) {
    if (typeof o.mode !== 'string' || VIGNETTE_MODES.indexOf(o.mode) < 0) {
      throw new RangeError(label + ': 알 수 없는 mode ' + String(o.mode));
    }
    mode = o.mode;
  }
  const P = VIGNETTE_PRESETS[mode];
  const inner = readOptRange(o.inner, VIGNETTE_INNER_RANGE, 'inner', label, P.inner);
  const outer = readOptRange(o.outer, VIGNETTE_OUTER_RANGE, 'outer', label, P.outer);
  if (!(outer > inner + 0.05)) {
    throw new RangeError(label + ': outer 는 inner + 0.05 보다 커야 합니다');
  }
  const colorDark = o.colorDark === undefined ? P.colorDark : hexToDisplay(o.colorDark, 'colorDark', label);
  const colorRed = o.colorRed === undefined ? P.colorRed : hexToDisplay(o.colorRed, 'colorRed', label);
  const intensity = readOptRange(o.intensity, VIGNETTE_INTENSITY_RANGE, 'intensity', label, P.intensity);
  const pulseDepth = readOptRange(o.pulseDepth, VIGNETTE_PULSE_DEPTH_RANGE, 'pulseDepth', label, P.pulseDepth);
  const pulseMin = readOptRange(o.pulseMin, VIGNETTE_PULSE_MIN_RANGE, 'pulseMin', label, P.pulseMin);
  const heartRate = readOptRange(o.heartRate, VIGNETTE_HEART_RATE_RANGE, 'heartRate', label, P.heartRate);
  const heartPhase = readOptRange(o.heartPhase, [0, 1], 'heartPhase', label, 0);
  const flashDecay = readOptRange(o.flashDecay, VIGNETTE_FLASH_DECAY_RANGE, 'flashDecay', label, 0.55);
  const alphaMax = readOptRange(o.alphaMax, VIGNETTE_ALPHA_MAX_RANGE, 'alphaMax', label, P.alphaMax);
  const lowHpThreshold = readOptRange(o.lowHpThreshold, VIGNETTE_LOWHP_THRESHOLD_RANGE, 'lowHpThreshold', label, 0.35);
  return Object.freeze({
    mode, colorDark, colorRed, inner, outer, intensity, pulseDepth, pulseMin,
    heartRate, heartPhase, flashDecay, alphaMax, lowHpThreshold,
  });
}

// 전체 화면 쿼드(클립 공간) — 카메라 무관, 4정점 2삼각형
function buildOverlayGeometry(THREE) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
  return geo;
}

export function createVignetteOverlay(THREE, opts) {
  const label = 'createVignetteOverlay';
  assertThree(THREE, label);
  for (const c of ['Scene', 'Camera', 'Mesh', 'BufferGeometry', 'BufferAttribute', 'ShaderMaterial']) assertCtor(THREE, c, label);
  const o = normalizeVignetteOptions(opts);
  const P = VIGNETTE_PRESETS[o.mode];

  const reg = makeRegistry();
  const scene = new THREE.Scene();
  scene.name = 'v47_vignette_scene';
  const camera = new THREE.Camera();
  camera.name = 'v47_vignette_camera';

  const geometry = buildOverlayGeometry(THREE);
  reg.geo(geometry);
  const uniforms = {
    uColorDark: { value: o.colorDark.slice() },
    uColorRed: { value: o.colorRed.slice() },
    uShape: { value: [o.inner, o.outer, o.pulseMin, o.pulseDepth] },
    uTime: { value: 0 },
    uHeartRate: { value: o.heartRate },
    uHeartPhase: { value: o.heartPhase },
    uIntensity: { value: o.intensity },
    uFlash: { value: 0 },
    uLowHp: { value: 0 },
    uAlphaMax: { value: o.alphaMax },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SHADER_SOURCES.vignetteVertex,
    fragmentShader: SHADER_SOURCES.vignetteFragment,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
  material.name = 'v47_vignette_material';
  material.toneMapped = false;
  reg.mat(material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'v47_vignette_quad';
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  scene.add(mesh);

  const disposer = makeDisposer(scene, reg);
  const stats = Object.freeze({ geometries: reg.geos.size, materials: reg.mats.size, meshes: 1, drawCalls: 1, vertices: 4, triangles: 2 });
  const state = { time: 0, mode: o.mode, flash: 0, lowHp: 0, hpRatio: 1 };
  mesh.visible = o.mode !== 'off';

  const computePulse = () => {
    const shape = uniforms.uShape.value;
    const wave = heartbeatPulse(state.time * uniforms.uHeartRate.value - uniforms.uHeartPhase.value);
    return clamp(shape[2] + (1 - shape[2]) * wave, 0, 1);
  };

  const handle = {
    kind: 'vignette', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    scene, camera, mesh, geometry: geometry, material, uniforms, stats, options: o,
    getMode() { return state.mode; },
    getTime() { return state.time; },
    getPulse() { return computePulse(); },
    getFlash() { return state.flash; },
    getLowHp() { return state.lowHp; },
    update(dt) {
      if (disposer.isDisposed() || !isFiniteNum(dt) || dt < 0) return state.time;
      const step = Math.min(dt, 0.25);
      state.time += step;
      uniforms.uTime.value = state.time;
      if (state.flash > 0) {
        state.flash = Math.max(0, state.flash - step / o.flashDecay);
        uniforms.uFlash.value = state.flash;
      }
      return state.time;
    },
    setMode(mode) {
      if (disposer.isDisposed()) return null;
      if (typeof mode !== 'string' || VIGNETTE_MODES.indexOf(mode) < 0) {
        throw new RangeError(label + '.setMode: 알 수 없는 mode ' + String(mode));
      }
      const Q = VIGNETTE_PRESETS[mode];
      state.mode = mode;
      mesh.visible = mode !== 'off';
      uniforms.uColorDark.value[0] = Q.colorDark[0]; uniforms.uColorDark.value[1] = Q.colorDark[1]; uniforms.uColorDark.value[2] = Q.colorDark[2];
      uniforms.uColorRed.value[0] = Q.colorRed[0]; uniforms.uColorRed.value[1] = Q.colorRed[1]; uniforms.uColorRed.value[2] = Q.colorRed[2];
      uniforms.uShape.value[0] = Q.inner;
      uniforms.uShape.value[1] = Q.outer;
      uniforms.uShape.value[2] = Q.pulseMin;
      uniforms.uShape.value[3] = Q.pulseDepth;
      uniforms.uHeartRate.value = Q.heartRate;
      uniforms.uIntensity.value = Q.intensity;
      uniforms.uAlphaMax.value = Q.alphaMax;
      return mode;
    },
    setHealth(ratio) {
      if (disposer.isDisposed()) return state.lowHp;
      if (!isFiniteNum(ratio)) throw new RangeError(label + '.setHealth: hpRatio 는 숫자여야 합니다');
      if (ratio < 0 || ratio > 1) throw new RangeError(label + '.setHealth: hpRatio 는 0~1 이어야 합니다');
      state.hpRatio = ratio;
      state.lowHp = clamp((o.lowHpThreshold - ratio) / o.lowHpThreshold, 0, 1);
      uniforms.uLowHp.value = state.lowHp;
      return state.lowHp;
    },
    getHealth() { return state.hpRatio; },
    flash(strength) {
      if (disposer.isDisposed()) return state.flash;
      if (!isFiniteNum(strength)) throw new RangeError(label + '.flash: strength 는 숫자여야 합니다');
      const s = clamp(strength, 0, 1);
      state.flash = Math.max(state.flash, s);
      uniforms.uFlash.value = state.flash;
      return state.flash;
    },
    setIntensity(v) {
      if (disposer.isDisposed()) return uniforms.uIntensity.value;
      const n = readRange(v, VIGNETTE_INTENSITY_RANGE, 'intensity', label + '.setIntensity');
      uniforms.uIntensity.value = n;
      return n;
    },
    getState() {
      return {
        mode: state.mode, time: state.time, pulse: computePulse(),
        intensity: uniforms.uIntensity.value, flash: state.flash,
        lowHp: state.lowHp, hpRatio: state.hpRatio,
        heartRate: uniforms.uHeartRate.value,
      };
    },
    render(renderer) {
      if (disposer.isDisposed()) return false;
      if (!renderer || typeof renderer.render !== 'function') return false;
      const prev = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = prev;
      return true;
    },
    dispose: disposer.dispose,
    isDisposed: disposer.isDisposed,
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   3) 적응형 FPS 품질 방어기 — 3단 예산 · 강등(45fps 미만) · 히스테리시스 복구(58fps 이상)
   ════════════════════════════════════════════════════════════════════════ */
export const QUALITY_TIERS = Object.freeze(['HIGH', 'MEDIUM', 'LOW']);
export const QUALITY_BUDGETS = Object.freeze({
  HIGH: Object.freeze({
    tier: 'HIGH', tierIndex: 0,
    pixelRatio: 1.0,
    shadow: true, shadowQuality: 'high', shadowMapSize: 2048, shadowDistance: 28,
    particleDensity: 1.0, maxParticles: 600,
    bloom: true,
  }),
  MEDIUM: Object.freeze({
    tier: 'MEDIUM', tierIndex: 1,
    pixelRatio: 0.82,
    shadow: true, shadowQuality: 'medium', shadowMapSize: 1024, shadowDistance: 20,
    particleDensity: 0.62, maxParticles: 360,
    bloom: true,
  }),
  LOW: Object.freeze({
    tier: 'LOW', tierIndex: 2,
    pixelRatio: 0.66,
    shadow: false, shadowQuality: 'off', shadowMapSize: 0, shadowDistance: 0,
    particleDensity: 0.32, maxParticles: 180,
    bloom: false,
  }),
});

export const GOVERNOR_DEFAULTS = Object.freeze({
  initialTier: 'HIGH',
  windowSize: 45,            // 이동 평균 창(프레임)
  warmupFrames: 12,          // 판단 시작 전 최소 표본
  downgradeFps: 45,          // 이 미만 지속 → 강등
  upgradeFps: 58,            // 이 이상 안정 → 복구 후보
  downgradeSustainMs: 1800,  // 강등 판정 지속 시간(ms)
  upgradeSustainMs: 4500,    // 복구 판정 지속 시간(ms)
  cooldownMs: 6000,          // 등급 변경 후 복구 금지 쿨다운(ms) — 히스테리시스
  maxFrameMs: 250,           // 프레임 이상치 상한(ms)
  onChange: null,            // (budget, prevTier, reason) => void
});
export const GOVERNOR_LIMITS = Object.freeze({
  windowSize: Object.freeze([4, 240]),
  warmupFrames: Object.freeze([0, 240]),
  downgradeFps: Object.freeze([15, 240]),
  upgradeFps: Object.freeze([15, 240]),
  downgradeSustainMs: Object.freeze([0, 120000]),
  upgradeSustainMs: Object.freeze([0, 120000]),
  cooldownMs: Object.freeze([0, 120000]),
  maxFrameMs: Object.freeze([10, 5000]),
});
const GOVERNOR_OPTION_KEYS = ['initialTier', 'windowSize', 'warmupFrames', 'downgradeFps', 'upgradeFps',
  'downgradeSustainMs', 'upgradeSustainMs', 'cooldownMs', 'maxFrameMs', 'onChange'];
const MAX_TRANSITION_LOG = 16;

export function normalizeGovernorOptions(opts) {
  const label = 'createAdaptiveQualityGovernor';
  const o = assertOptionsObject(opts, GOVERNOR_OPTION_KEYS, label);
  const D = GOVERNOR_DEFAULTS;
  const L = GOVERNOR_LIMITS;
  let initialTier = D.initialTier;
  if (o.initialTier !== undefined) {
    if (typeof o.initialTier !== 'string' || QUALITY_TIERS.indexOf(o.initialTier) < 0) {
      throw new RangeError(label + ': 알 수 없는 initialTier ' + String(o.initialTier));
    }
    initialTier = o.initialTier;
  }
  const windowSize = readIntRange(o.windowSize, L.windowSize, 'windowSize', label, D.windowSize);
  const warmupFrames = readIntRange(o.warmupFrames, L.warmupFrames, 'warmupFrames', label, Math.min(D.warmupFrames, windowSize));
  if (warmupFrames > windowSize) throw new RangeError(label + ': warmupFrames 는 windowSize 이하여야 합니다');
  const downgradeFps = readOptRange(o.downgradeFps, L.downgradeFps, 'downgradeFps', label, D.downgradeFps);
  const upgradeFps = readOptRange(o.upgradeFps, L.upgradeFps, 'upgradeFps', label, D.upgradeFps);
  if (!(upgradeFps >= downgradeFps + 1)) {
    throw new RangeError(label + ': upgradeFps 는 downgradeFps 보다 1fps 이상 커야 합니다 (히스테리시스 대역)');
  }
  const downgradeSustainMs = readOptRange(o.downgradeSustainMs, L.downgradeSustainMs, 'downgradeSustainMs', label, D.downgradeSustainMs);
  const upgradeSustainMs = readOptRange(o.upgradeSustainMs, L.upgradeSustainMs, 'upgradeSustainMs', label, D.upgradeSustainMs);
  const cooldownMs = readOptRange(o.cooldownMs, L.cooldownMs, 'cooldownMs', label, D.cooldownMs);
  const maxFrameMs = readOptRange(o.maxFrameMs, L.maxFrameMs, 'maxFrameMs', label, D.maxFrameMs);
  let onChange = null;
  if (o.onChange !== undefined && o.onChange !== null) {
    if (typeof o.onChange !== 'function') throw new TypeError(label + ': onChange 는 함수여야 합니다');
    onChange = o.onChange;
  }
  return Object.freeze({
    initialTier, windowSize, warmupFrames, downgradeFps, upgradeFps,
    downgradeSustainMs, upgradeSustainMs, cooldownMs, maxFrameMs, onChange,
  });
}

export function createAdaptiveQualityGovernor(opts) {
  const cfg = normalizeGovernorOptions(opts);
  const buf = new Float64Array(cfg.windowSize);
  const initialIndex = QUALITY_TIERS.indexOf(cfg.initialTier);
  const state = { tierIndex: initialIndex, tier: cfg.initialTier, frames: 0, totalMs: 0, changes: 0, callbackErrors: 0 };
  const transitions = [];
  let bufCount = 0;
  let bufHead = 0;
  let bufSum = 0;
  let belowMs = 0;
  let aboveMs = 0;
  let sinceChangeMs = 0;
  let callback = cfg.onChange;
  let disposed = false;
  let disposeReport = null;

  function clearBuffer() { bufCount = 0; bufHead = 0; bufSum = 0; }

  function changeTier(newIndex, reason) {
    const from = state.tier;
    state.tierIndex = newIndex;
    state.tier = QUALITY_TIERS[newIndex];
    state.changes += 1;
    sinceChangeMs = 0;
    belowMs = 0;
    aboveMs = 0;
    clearBuffer();
    transitions.push(Object.freeze({ from, to: state.tier, reason, frame: state.frames, timeMs: +state.totalMs.toFixed(1) }));
    if (transitions.length > MAX_TRANSITION_LOG) transitions.shift();
    if (callback) {
      try { callback(QUALITY_BUDGETS[state.tier], from, reason); } catch (e) { state.callbackErrors += 1; }
    }
  }

  const handle = {
    kind: 'quality-governor', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    config: cfg,
    update(frameMs) {
      if (disposed) return null;
      if (!isFiniteNum(frameMs) || frameMs <= 0) return state.tier;
      const ms = Math.min(frameMs, cfg.maxFrameMs);
      if (bufCount < cfg.windowSize) { buf[bufCount] = ms; bufCount += 1; bufSum += ms; }
      else { bufSum -= buf[bufHead]; buf[bufHead] = ms; bufSum += ms; bufHead = (bufHead + 1) % cfg.windowSize; }
      state.frames += 1;
      state.totalMs += ms;
      sinceChangeMs += ms;

      const ready = bufCount >= Math.max(1, cfg.warmupFrames);
      if (ready) {
        const avgMs = bufSum / bufCount;
        const fps = 1000 / avgMs;
        if (fps < cfg.downgradeFps) { belowMs += ms; aboveMs = 0; }
        else if (fps >= cfg.upgradeFps) { aboveMs += ms; belowMs = 0; }
        else { belowMs = 0; aboveMs = 0; }

        if (belowMs >= cfg.downgradeSustainMs && state.tierIndex < QUALITY_TIERS.length - 1) {
          changeTier(state.tierIndex + 1, 'downgrade');
        } else if (state.tierIndex > 0 && aboveMs >= cfg.upgradeSustainMs && sinceChangeMs >= cfg.cooldownMs) {
          changeTier(state.tierIndex - 1, 'upgrade');
        }
      }
      return state.tier;
    },
    getTier() { return disposed ? null : state.tier; },
    getBudget() { return disposed ? null : QUALITY_BUDGETS[state.tier]; },
    getStats() {
      if (disposed) return null;
      const avg = bufCount > 0 ? bufSum / bufCount : 0;
      return Object.freeze({
        tier: state.tier, tierIndex: state.tierIndex,
        avgFrameMs: +avg.toFixed(3), fps: avg > 0 ? +(1000 / avg).toFixed(2) : 0,
        frames: state.frames, samples: bufCount, changes: state.changes,
        sinceChangeMs: +sinceChangeMs.toFixed(1), belowMs: +belowMs.toFixed(1), aboveMs: +aboveMs.toFixed(1),
        callbackErrors: state.callbackErrors, transitions: transitions.slice(),
      });
    },
    reset() {
      if (disposed) return null;
      state.tierIndex = initialIndex;
      state.tier = cfg.initialTier;
      state.frames = 0;
      state.totalMs = 0;
      state.changes = 0;
      state.callbackErrors = 0;
      transitions.length = 0;
      belowMs = 0; aboveMs = 0; sinceChangeMs = 0;
      clearBuffer();
      return state.tier;
    },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      callback = null;
      disposeReport = Object.freeze({
        disposed: true, tier: state.tier, frames: state.frames, changes: state.changes,
        transitions: transitions.slice(),
      });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  return handle;
}

export default {
  MODULE_ID, MODULE_VERSION,
  GODRAY_PRESET_KEYS, GODRAY_PRESETS, DEFAULT_GODRAY_PRESET, MAX_SHAFTS,
  SHAFT_RADIUS_RANGE, SHAFT_INTENSITY_RANGE, GODRAY_INTENSITY_RANGE, EDGE_POWER_RANGE, SPARKLE_RANGE,
  DUST_COUNT_RANGE, DUST_SIZE_RANGE, DUST_SCALE_RANGE, STREAK_RANGE, FLOW_RANGE, SEED_RANGE,
  SEGMENTS_RADIAL_RANGE, SEGMENTS_HEIGHT_RANGE, PIXEL_RATIO_RANGE, DEFAULT_HEIGHT_FADE, DEFAULT_DUST_COUNT,
  SHADER_SOURCES, normalizeGodRayOptions, createGodRayShafts,
  VIGNETTE_MODES, VIGNETTE_PRESETS, DEFAULT_VIGNETTE_MODE, VIGNETTE_HEART_RATE_RANGE,
  VIGNETTE_INNER_RANGE, VIGNETTE_OUTER_RANGE, VIGNETTE_INTENSITY_RANGE, VIGNETTE_PULSE_DEPTH_RANGE,
  VIGNETTE_PULSE_MIN_RANGE, VIGNETTE_FLASH_DECAY_RANGE, VIGNETTE_ALPHA_MAX_RANGE, VIGNETTE_LOWHP_THRESHOLD_RANGE,
  heartbeatPulse, normalizeVignetteOptions, createVignetteOverlay,
  QUALITY_TIERS, QUALITY_BUDGETS, GOVERNOR_DEFAULTS, GOVERNOR_LIMITS,
  normalizeGovernorOptions, createAdaptiveQualityGovernor,
};
