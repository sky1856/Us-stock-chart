// darkchoco_enchant_ao_cinematic_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 5탄
//   「무기 속성 인챈트 발광 셰이더 · 동적 소프트 컨택트 AO · 보스전 시네마틱 디렉터」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1·2·3·4탄 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(전부 절차) · Math.random 없음 · DOM 없음 · 결정론.
//
//  ■ ① WeaponEnchantVFXV49 — createWeaponEnchant(THREE, opts) — 무기 속성 인챈트 발광 셰이더 (1드로우콜)
//    · 검 · 활 · 지팡이 등 MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 로 셰이더 패치를 얹는다.
//      추가 메시·추가 드로우콜 0(기존 머티리얼 인플레이스 패치) · 블룸 없이도 선명한 림+디테일 발광.
//    · 4종 속성(type):
//        fire      — 불꽃 림(위로 흔들리는 FBM 플레임 릭) + 상승 스파크(불티)
//        frost     — 서리 결정(하이셀 트윙클) + 얼음 엣지(하드 림)
//        lightning — 전류 아크(고주파 리지 밴드 + 플리커)
//        holy      — 암흑/성광(보랏빛 암흑 오라 림 + 금빛 성광 코어 · 별 반짝임 · 숨쉬는 펄스)
//    · 등급(grade)별 강도 배수: none 0 · common 0.55 · rare 0.8 · epic 1.05 · legendary 1.35 · mythic 1.75
//      (× intensity 배율 0~3) — setGrade/setIntensity 로 런타임 즉시 조절(재컴파일 없음).
//    · 공유 uniform 객체(uEnchTime·uEnchType·uEnchIntensity·uEnchRimPower·uEnchSeed·uEnchColorA/B)를
//      패치된 모든 셰이더가 참조 → 타입·등급 전환이 셰이더 재컴파일 없이 uniform 대입만으로 반영.
//    · 옵션(fail-closed): type · grade · intensity · speed · rimPower · seed.
//    · 런타임: attach(mesh|material|group) → 신규 패치 수 · detach(target) · setType · setGrade · setIntensity ·
//              setSpeed · setRimPower · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등 · 원복).
//    · 순수 함수: enchantEffectiveIntensity · injectEnchantVertex · injectEnchantFragment · normalizeEnchantOptions.
//
//  ■ ② ContactGroundAOV49 — createContactGroundAO(THREE, opts) — 동적 소프트 컨택트 AO & 지형 경사 차폐
//    · 캐릭터·기둥·상자 발밑에 단순 원판 대신 방향성(태양 반대쪽으로 오프셋·연신) + 높이 페이드 +
//      경사면 법선 정렬(기저 행렬) 타원 소프트 AO. InstancedMesh 1개 = 1드로우콜 · 기본 128슬롯 링버퍼.
//    · 절차 쉐이더 AO(외부 텍스처 0): 로컬 uv 타원 거리 d 에 대해
//      alpha = strength × pow(1 − smoothstep(1 − softness, 1, d′), 1.35) — 태양 반대쪽(먼 쪽)은 꼬리가 길게(directionalBias).
//    · 방향성: dir = normalize(−[sin(az), cos(az)]) (태양의 수평 반대 방향) · 측면 연신 계수 lateral = cos(el)/sin(el)
//      offset = radius × offset × lateral × (0.4 + height × heightFalloff)
//      major  = radius × (1 + stretch × lateral × (0.35 + 0.65 × min(height/(2r), 1)))
//      minor  = radius × (1 − 0.16 × clamp(lateral × 0.5, 0, 1))
//      alpha  = opacity × strength / (1 + height × heightFalloff × 1.5) · softness += height × 0.05
//    · 경사 적응: 기저 X = 태양 반대 방향을 경사면에 투영 · Y = 지면 법선 · Z = X × Y. 오프셋도 경사면에 투영 + lift 는 법선 방향.
//    · 옵션(fail-closed): capacity · sunAzimuth · sunElevation · opacity · softness · stretch · offset · heightFalloff ·
//                         directionalBias · lift · color · groundNormal · parent.
//    · 런타임: place(x,y,z,{radius,height,strength,softness,groundNormal}) → 슬롯(−1 거부) · setSlot · move · remove · clear ·
//              setSun(azDeg, elDeg) · setGroundNormal · setOpacity · setSoftness · setStretch · setHeightFalloff · setDirectionalBias ·
//              setLift · setVisible · getSlotInfo · getSun · getState · getStats · stats · dispose(멱등).
//    · 순수 함수: contactAOShape · buildAOBasis · aoFalloff · normalizeAOOptions.
//
//  ■ ③ CinematicDirectorV49 — createCinematicDirector(THREE, opts) — 보스전 시네마틱 레터박스/캠 쉐이크/슬로우모션
//    · 보스 등장(boss_intro) · 처치(boss_defeat) 큐 프리셋(키프레임·임펄스·램프)을 1개 컨트롤러로 통합.
//    · 풀스크린 오버레이 쿼드 1드로우콜(ShaderMaterial · CustomBlending: dst×(1−alpha) + rgb):
//        상하 레터박스 바(검정 · 완전 불투명) + 가장자리 비네팅 + 좌우 가장자리 색수차 프린지 임펄스(붉은/푸른).
//        쿼드 정점은 클립 공간(position.xy)이라 어느 뷰포트/서브뷰포트에서도 화면을 정확히 덮는다.
//    · 타임스케일 램프: 큐 키프레임을 smoothstep 보간 + [0.25, 1.0] 클램프. applyTimeScale(dt) → dt × timeScale.
//    · 카메라 쉐이크: 임펄스마다 (a) 저주파(기본 1.7Hz) 완만한 흔들림 + (b) 고주파(기본 11.5Hz) 충격 떨림의
//      지수 감쇠 엔벨로프를 시드 위상 사인 합으로 결정론 합성 → 위치(로컬 right/up/fwd) + 피치/요/롤 미세 회전.
//      captureCamera(camera) 로 기준 자세를 저장하고 update(dt) 가 자동 적용·복원한다(restoreCamera · stop · dispose).
//    · 옵션(fail-closed): seed · intensity · letterboxScale · shakeScale · vignetteScale · chromaticScale ·
//                         shakeFreqLow · shakeFreqHigh · vignetteColor · fringeColorA · fringeColorB.
//    · 런타임: play(cueId) · stop() · update(dt≤0.25) · seek(t) · applyTimeScale(dt) · captureCamera(camera) · applyCamera ·
//              restoreCamera · renderOverlay(renderer) · setIntensity · setLetterboxScale · setShakeScale · setVignetteScale ·
//              setChromaticScale · setVisible · getFrame · getState · getCueId · getTime · isActive · getTimeScale ·
//              getStats · stats · dispose(멱등 · 카메라 복원).
//    · 순수 함수: sampleCinematicCue · sampleKeyRamp · decayEnvelope · normalizeCinematicOptions.
//
//  · 생성 옵션은 전부 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프(예외 없음).
//  · 검증: qa/test_darkchoco_v49_part5.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part5_preview.html + qa/smoke_darkchoco_v49_part5.py (Playwright WebGL2 1920×1080 실렌더 시트)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_enchant_ao_cinematic_v49';
export const MODULE_VERSION = '49.0.0';

const TAU = Math.PI * 2;
const DEG2RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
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
/** 결정론 해시 [0,1) — 정수 시드. */
function hash1i(x) {
  let h = Math.imul(x | 0, 374761393) + 1274126177;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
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
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return hexToLinear(v);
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
function compatFragmentShader(THREE, src) {
  try {
    if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment && !THREE.ShaderChunk.encodings_fragment) {
      return String(src).replace(/#include <encodings_fragment>/g, '#include <colorspace_fragment>');
    }
  } catch (e) { /* noop */ }
  return src;
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① WeaponEnchantVFXV49 — 무기 속성 인챈트 발광 셰이더 (onBeforeCompile 1드로우콜 패치)
   ════════════════════════════════════════════════════════════════════════ */
export const ENCHANT_TYPES = Object.freeze(['fire', 'frost', 'lightning', 'holy']);
export const ENCHANT_TYPE_IDS = Object.freeze({ fire: 0, frost: 1, lightning: 2, holy: 3 });
export const ENCHANT_TYPE_LABELS = Object.freeze({
  fire: '화염', frost: '냉기', lightning: '번개', holy: '암흑/성광',
});
export const ENCHANT_GRADES = Object.freeze(['none', 'common', 'rare', 'epic', 'legendary', 'mythic']);
export const ENCHANT_GRADE_INTENSITY = Object.freeze({
  none: 0, common: 0.55, rare: 0.8, epic: 1.05, legendary: 1.35, mythic: 1.75,
});
/** 타입별 2색 팔레트(A = 주 발광 · B = 보조/하이라이트, sRGB). */
export const ENCHANT_PALETTE = Object.freeze({
  fire: Object.freeze({ A: '#ff5a1f', B: '#ffd166' }),
  frost: Object.freeze({ A: '#7fd4ff', B: '#e8fbff' }),
  lightning: Object.freeze({ A: '#7b6cff', B: '#f2f6ff' }),
  holy: Object.freeze({ A: '#8a3dff', B: '#ffe29a' }),
});
export const ENCHANT_DEFAULTS = Object.freeze({
  type: 'fire', grade: 'epic', intensity: 1, speed: 1, rimPower: 2.4, seed: 491,
});
export const ENCHANT_RANGES = Object.freeze({
  intensity: Object.freeze([0, 3]),
  speed: Object.freeze([0.05, 4]),
  rimPower: Object.freeze([0.5, 8]),
  seed: Object.freeze([0, 9999]),
});

/** 등급 강도 배수 × intensity 배율 → 유효 강도(0 이상). 순수. */
export function enchantEffectiveIntensity(grade, intensityMul) {
  const base = hasOwn(ENCHANT_GRADE_INTENSITY, grade) ? ENCHANT_GRADE_INTENSITY[grade] : 0;
  const mul = isFiniteNum(intensityMul) ? clamp(intensityMul, ENCHANT_RANGES.intensity[0], ENCHANT_RANGES.intensity[1]) : 1;
  return base * mul;
}

export const ENCHANT_VERTEX_PARS = `
varying vec3 vEnchPos;
`;
export const ENCHANT_VERTEX_BODY = `
  vEnchPos = position;
`;
export const ENCHANT_FRAGMENT_PARS = `
uniform float uEnchTime;
uniform float uEnchType;
uniform float uEnchIntensity;
uniform float uEnchRimPower;
uniform float uEnchSeed;
uniform vec3 uEnchColorA;
uniform vec3 uEnchColorB;
varying vec3 vEnchPos;

float enchHash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float enchNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = enchHash31(i);
  float n100 = enchHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = enchHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = enchHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = enchHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = enchHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = enchHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = enchHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float enchFbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int k = 0; k < 3; k++) {
    s += a * enchNoise3(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s / 0.875;
}
vec3 v49EnchantGlow(vec3 p, vec3 n, vec3 viewPos) {
  float I = uEnchIntensity;
  if (I <= 0.0001) return vec3(0.0);
  float t = uEnchTime;
  vec3 nn = normalize(n);
  vec3 vv = normalize(viewPos);
  float ndv = clamp(dot(nn, vv), 0.0, 1.0);
  float rim = pow(1.0 - ndv, max(uEnchRimPower, 0.5));
  vec3 off = vec3(uEnchSeed * 0.137, uEnchSeed * 0.291, uEnchSeed * 0.113);
  vec3 q = p * 7.0 + off;
  vec3 glow = vec3(0.0);
  if (uEnchType < 0.5) {
    float lick = enchFbm(vec3(q.x * 0.8, q.y * 0.55 - t * 1.9, q.z * 0.8));
    float flame = smoothstep(0.30, 0.85, lick + rim * 0.55);
    float travel = fract(p.y * 2.6 + t * 0.9 + enchNoise3(q * 1.3) * 0.6);
    float spark = smoothstep(0.80, 1.0, enchNoise3(vec3(floor(q.x * 2.2), floor(p.y * 22.0 - t * 9.0), floor(q.z * 2.2))));
    spark *= smoothstep(0.0, 0.25, travel) * (1.0 - smoothstep(0.55, 1.0, travel));
    glow = uEnchColorA * (rim * 1.75 + flame * 0.55) + uEnchColorB * (rim * rim * 1.15 + spark * 1.45);
  } else if (uEnchType < 1.5) {
    float edge = pow(1.0 - ndv, max(uEnchRimPower * 1.25, 0.5));
    float cell = enchHash31(floor(q * 2.4));
    float tw = 0.5 + 0.5 * sin(t * 3.2 + cell * 6.2831);
    float crystal = smoothstep(0.72, 0.98, cell * (0.65 + 0.35 * tw)) * (0.35 + 0.65 * rim);
    float frostN = enchFbm(q * 0.9 + vec3(0.0, t * 0.15, 0.0));
    glow = uEnchColorB * (edge * 1.55 + crystal * 1.05) + uEnchColorA * (rim * 0.75 + smoothstep(0.45, 0.8, frostN) * 0.3);
  } else if (uEnchType < 2.5) {
    float flick = 0.55 + 0.45 * sin(t * 23.0 + sin(t * 7.0) * 2.0);
    float band = abs(enchNoise3(vec3(q.x * 1.6 + t * 2.4, p.y * 3.0, q.z * 1.6 - t * 1.3)) - 0.5);
    float arc = smoothstep(0.055, 0.0, band) * (0.35 + 0.65 * rim);
    float band2 = abs(enchNoise3(vec3(q.x * 3.1 - t * 3.7, p.y * 5.2 + t * 0.8, q.z * 3.1)) - 0.5);
    float arc2 = smoothstep(0.04, 0.0, band2) * (0.25 + 0.75 * rim);
    glow = uEnchColorB * (arc * 2.1 * flick + arc2 * 1.4) + uEnchColorA * (rim * 0.9 + rim * rim * 0.6);
  } else {
    float pulse = 0.82 + 0.18 * sin(t * 2.6);
    float darkRim = pow(1.0 - ndv, max(uEnchRimPower * 0.85, 0.5));
    float halo = smoothstep(0.62, 0.98, 1.0 - ndv);
    float star = enchHash31(floor(q * 1.9));
    float glint = smoothstep(0.88, 0.995, star) * (0.55 + 0.45 * sin(t * 4.1 + star * 40.0));
    float sweep = smoothstep(0.55, 0.9, enchFbm(q * 0.7 + vec3(0.0, -t * 0.5, 0.0)));
    glow = uEnchColorA * (darkRim * 1.5 + halo * 0.5) * pulse + uEnchColorB * (glint * 2.2 + rim * rim * 0.8 + sweep * rim * 0.7);
  }
  return glow * I;
}
`;
/** 표준/피지컬 프래그먼트에서 output_fragment 직후에 발광을 더한다(tonemapping 전 → ACES 톤맵 압축으로 선명·과폭발 방지). */
export const ENCHANT_FRAGMENT_BODY = `
  gl_FragColor.rgb += v49EnchantGlow(vEnchPos, normal, vViewPosition);
`;
export const ENCHANT_SHADER_SOURCES = Object.freeze({
  vertexPars: ENCHANT_VERTEX_PARS, vertexBody: ENCHANT_VERTEX_BODY,
  fragmentPars: ENCHANT_FRAGMENT_PARS, fragmentBody: ENCHANT_FRAGMENT_BODY,
});

/** 버텍스 셰이더 주입(순수·멱등 — 이미 주입된 문자열은 그대로 반환). */
export function injectEnchantVertex(src) {
  let out = String(src);
  if (out.indexOf('varying vec3 vEnchPos;') < 0) {
    if (out.indexOf('#include <common>') >= 0) out = out.replace('#include <common>', '#include <common>\n' + ENCHANT_VERTEX_PARS);
    else out = ENCHANT_VERTEX_PARS + '\n' + out;
  }
  if (out.indexOf('vEnchPos = position;') < 0) {
    if (out.indexOf('#include <begin_vertex>') >= 0) out = out.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + ENCHANT_VERTEX_BODY);
    else out = out.replace('void main() {', 'void main() {\n' + ENCHANT_VERTEX_BODY);
  }
  return out;
}
/** 프래그먼트 셰이더 주입(순수·멱등 — 이미 주입된 문자열은 그대로 반환). */
export function injectEnchantFragment(src) {
  let out = String(src);
  if (out.indexOf('vec3 v49EnchantGlow(') < 0) {
    if (out.indexOf('#include <common>') >= 0) out = out.replace('#include <common>', '#include <common>\n' + ENCHANT_FRAGMENT_PARS);
    else out = ENCHANT_FRAGMENT_PARS + '\n' + out;
  }
  if (out.indexOf('gl_FragColor.rgb += v49EnchantGlow(') < 0) {
    if (out.indexOf('#include <output_fragment>') >= 0) out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + ENCHANT_FRAGMENT_BODY);
    else if (out.indexOf('#include <opaque_fragment>') >= 0) out = out.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + ENCHANT_FRAGMENT_BODY);
    else throw new Error('injectEnchantFragment: output_fragment 앵커를 찾을 수 없습니다');
  }
  return out;
}

const ENCHANT_OPTION_KEYS = ['type', 'grade', 'intensity', 'speed', 'rimPower', 'seed'];
export function normalizeEnchantOptions(opts) {
  const label = 'normalizeEnchantOptions';
  const o = assertOptionKeys(opts, ENCHANT_OPTION_KEYS, label);
  const type = o.type === undefined ? ENCHANT_DEFAULTS.type : o.type;
  if (ENCHANT_TYPES.indexOf(type) < 0) throw new RangeError(label + ': type 은 ' + ENCHANT_TYPES.join(' · ') + ' 중 하나여야 합니다');
  const grade = o.grade === undefined ? ENCHANT_DEFAULTS.grade : o.grade;
  if (ENCHANT_GRADES.indexOf(grade) < 0) throw new RangeError(label + ': grade 는 ' + ENCHANT_GRADES.join(' · ') + ' 중 하나여야 합니다');
  const intensity = o.intensity === undefined ? ENCHANT_DEFAULTS.intensity : readNumRange(o.intensity, ENCHANT_RANGES.intensity, 'intensity', label);
  const speed = o.speed === undefined ? ENCHANT_DEFAULTS.speed : readNumRange(o.speed, ENCHANT_RANGES.speed, 'speed', label);
  const rimPower = o.rimPower === undefined ? ENCHANT_DEFAULTS.rimPower : readNumRange(o.rimPower, ENCHANT_RANGES.rimPower, 'rimPower', label);
  const seed = o.seed === undefined ? ENCHANT_DEFAULTS.seed : readIntRange(o.seed, ENCHANT_RANGES.seed, 'seed', label);
  return Object.freeze({ type, grade, intensity, speed, rimPower, seed });
}

const ENCHANT_PATCH_KEY = 'v49_enchant_v1';

export function createWeaponEnchant(THREE, opts) {
  const label = 'darkchoco_enchant_ao_cinematic_v49.createWeaponEnchant';
  assertThree(THREE, ['Color'], [], label);
  const o = normalizeEnchantOptions(opts);

  // ── 공유 uniform (패치된 모든 셰이더가 같은 객체를 참조 → 재컴파일 없는 전환) ──
  const pal0 = ENCHANT_PALETTE[o.type];
  const U = {
    uEnchTime: { value: 0 },
    uEnchType: { value: ENCHANT_TYPE_IDS[o.type] },
    uEnchIntensity: { value: enchantEffectiveIntensity(o.grade, o.intensity) },
    uEnchRimPower: { value: o.rimPower },
    uEnchSeed: { value: o.seed },
    uEnchColorA: { value: new THREE.Color().fromArray(hexToLinear(pal0.A)) },
    uEnchColorB: { value: new THREE.Color().fromArray(hexToLinear(pal0.B)) },
  };
  const UNIFORM_NAMES = ['uEnchTime', 'uEnchType', 'uEnchIntensity', 'uEnchRimPower', 'uEnchSeed', 'uEnchColorA', 'uEnchColorB'];

  const state = {
    type: o.type, grade: o.grade, intensityMul: o.intensity, speed: o.speed, rimPower: o.rimPower, seed: o.seed,
    time: 0, visible: true,
  };
  const records = new Map(); // material → { onBeforeCompile, customProgramCacheKey }
  const compiledShaders = new WeakSet();
  let patchSeq = 0;
  let compileCount = 0;
  let disposed = false;
  let report = null;

  function setPalette(type) {
    const p = ENCHANT_PALETTE[type];
    const a = hexToLinear(p.A);
    const b = hexToLinear(p.B);
    U.uEnchColorA.value.setRGB(a[0], a[1], a[2]);
    U.uEnchColorB.value.setRGB(b[0], b[1], b[2]);
    U.uEnchType.value = ENCHANT_TYPE_IDS[type];
  }
  function refreshIntensity() {
    U.uEnchIntensity.value = state.visible ? enchantEffectiveIntensity(state.grade, state.intensityMul) : 0;
  }

  function isSupportedMaterial(mat) {
    return !!mat && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true) && typeof mat.onBeforeCompile === 'function';
  }
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupportedMaterial(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    records.set(mat, { onBeforeCompile: prevOB, customProgramCacheKey: prevKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49EnchantOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader.__v49EnchantPatchId === patchId) return; // 같은 셰이더 객체 이중 주입 방지
      shader.__v49EnchantPatchId = patchId;
      shader.vertexShader = injectEnchantVertex(shader.vertexShader);
      shader.fragmentShader = injectEnchantFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const name of UNIFORM_NAMES) shader.uniforms[name] = U[name];
      compileCount += 1;
      compiledShaders.add(shader);
    };
    mat.customProgramCacheKey = function v49EnchantCacheKey() {
      const base = typeof prevKey === 'function' ? String(prevKey.call(this) || '') : '';
      return base + '|' + ENCHANT_PATCH_KEY;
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

  /** 메쉬 · 머티리얼 · 그룹(Object3D) 에 인챈트 패치를 입힌다. 반환: 새로 패치된 머티리얼 수. */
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

  // ── 런타임 세터(무효 입력은 무시, 수치는 클램프) ──
  function setType(type) {
    if (disposed || ENCHANT_TYPES.indexOf(type) < 0) return state.type;
    state.type = type;
    setPalette(type);
    return state.type;
  }
  function setGrade(grade) {
    if (disposed || ENCHANT_GRADES.indexOf(grade) < 0) return state.grade;
    state.grade = grade;
    refreshIntensity();
    return state.grade;
  }
  function setIntensity(mul) {
    if (disposed || !isFiniteNum(mul)) return U.uEnchIntensity.value;
    state.intensityMul = clamp(mul, ENCHANT_RANGES.intensity[0], ENCHANT_RANGES.intensity[1]);
    refreshIntensity();
    return U.uEnchIntensity.value;
  }
  function setSpeed(v) {
    if (disposed || !isFiniteNum(v)) return state.speed;
    state.speed = clamp(v, ENCHANT_RANGES.speed[0], ENCHANT_RANGES.speed[1]);
    return state.speed;
  }
  function setRimPower(v) {
    if (disposed || !isFiniteNum(v)) return state.rimPower;
    state.rimPower = clamp(v, ENCHANT_RANGES.rimPower[0], ENCHANT_RANGES.rimPower[1]);
    U.uEnchRimPower.value = state.rimPower;
    return state.rimPower;
  }
  function setVisible(v) {
    state.visible = v !== false;
    refreshIntensity();
    return state.visible;
  }
  function update(dt) {
    if (disposed) return state.time;
    const d = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    state.time += d * state.speed;
    U.uEnchTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed) return state.time;
    state.time = isFiniteNum(t) ? Math.max(0, t) : 0;
    U.uEnchTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      type: state.type, typeId: U.uEnchType.value, grade: state.grade,
      intensityMul: state.intensityMul, effectiveIntensity: U.uEnchIntensity.value,
      speed: state.speed, rimPower: state.rimPower, seed: state.seed, time: state.time,
      attached: records.size, compiles: compileCount, visible: state.visible, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      kind: 'weapon_enchant', attachedMaterials: records.size, compiles: compileCount,
      drawCallsAdded: 0, types: ENCHANT_TYPES.length, grades: ENCHANT_GRADES.length,
    });
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    let restored = 0;
    for (const mat of Array.from(records.keys())) if (unpatchMaterial(mat)) restored += 1;
    report = Object.freeze({
      module: MODULE_ID, kind: 'weapon_enchant', disposed: true,
      materials: restored, restored, compiles: compileCount, drawCallsAdded: 0,
    });
    return report;
  }

  return {
    kind: 'weapon_enchant', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    types: ENCHANT_TYPES, grades: ENCHANT_GRADES,
    uniforms: U,
    stats: Object.freeze({ kind: 'weapon_enchant', drawCallsAdded: 0, algorithm: 'onBeforeCompile 1-drawcall patch' }),
    config: Object.freeze({ type: state.type, grade: state.grade, intensity: state.intensityMul, speed: state.speed, rimPower: state.rimPower, seed: state.seed }),
    attach, detach, setType, setGrade, setIntensity, setSpeed, setRimPower, setVisible, update, seek,
    getState, getStats, isDisposed() { return report !== null; }, dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② ContactGroundAOV49 — 동적 소프트 컨택트 AO & 지형 경사 차폐 (1드로우콜 128슬롯)
   ════════════════════════════════════════════════════════════════════════ */
export const AO_DEFAULTS = Object.freeze({
  capacity: 128, sunAzimuth: 35, sunElevation: 42,
  opacity: 0.82, softness: 0.78, stretch: 0.85, offset: 0.42, heightFalloff: 0.35,
  directionalBias: 0.55, lift: 0.018, color: '#05070c',
  groundNormal: Object.freeze([0, 1, 0]),
});
export const AO_RANGES = Object.freeze({
  capacity: Object.freeze([16, 256]),
  sunAzimuth: Object.freeze([-360, 360]),
  sunElevation: Object.freeze([5, 89]),
  opacity: Object.freeze([0, 1]),
  softness: Object.freeze([0.15, 0.98]),
  stretch: Object.freeze([0, 2]),
  offset: Object.freeze([0, 1.5]),
  heightFalloff: Object.freeze([0, 2]),
  directionalBias: Object.freeze([0, 1]),
  lift: Object.freeze([-0.05, 0.5]),
});

/**
 * 컨택트 AO 타원 형상(순수·THREE 비의존).
 * @param {number} radius  물체 반경(m)
 * @param {number} height  지면에서의 높이(뜬 정도·캐릭터 허리 기준 등, m)
 * @param {number} sunAzimuthRad  태양 방위각(rad) — dir = [sin, cos] 이 태양 쪽, AO 는 그 반대쪽으로 이동
 * @param {number} sunElevationRad 태양 고도(rad)
 * @param {object} [cfg]  { stretch, offset, heightFalloff, opacity, softness, directionalBias }
 */
export function contactAOShape(radius, height, sunAzimuthRad, sunElevationRad, cfg) {
  const r = Math.max(1e-4, isFiniteNum(radius) ? radius : 0.7);
  const h = Math.max(0, isFiniteNum(height) ? height : 0);
  const az = isFiniteNum(sunAzimuthRad) ? sunAzimuthRad : 35 * DEG2RAD;
  const el = clamp(isFiniteNum(sunElevationRad) ? sunElevationRad : 42 * DEG2RAD, 5 * DEG2RAD, 89 * DEG2RAD);
  const c = cfg || {};
  const stretch = isFiniteNum(c.stretch) ? clamp(c.stretch, AO_RANGES.stretch[0], AO_RANGES.stretch[1]) : AO_DEFAULTS.stretch;
  const offsetK = isFiniteNum(c.offset) ? clamp(c.offset, AO_RANGES.offset[0], AO_RANGES.offset[1]) : AO_DEFAULTS.offset;
  const hFall = isFiniteNum(c.heightFalloff) ? clamp(c.heightFalloff, AO_RANGES.heightFalloff[0], AO_RANGES.heightFalloff[1]) : AO_DEFAULTS.heightFalloff;
  const opacity = isFiniteNum(c.opacity) ? clamp(c.opacity, 0, 1) : AO_DEFAULTS.opacity;
  const softBase = isFiniteNum(c.softness) ? clamp(c.softness, AO_RANGES.softness[0], AO_RANGES.softness[1]) : AO_DEFAULTS.softness;
  const biasCfg = isFiniteNum(c.directionalBias) ? clamp(c.directionalBias, AO_RANGES.directionalBias[0], AO_RANGES.directionalBias[1]) : AO_DEFAULTS.directionalBias;

  const sunX = Math.sin(az);
  const sunZ = Math.cos(az);
  // 태양의 수평 반대 방향
  const dirX = -sunX;
  const dirZ = -sunZ;
  const sinEl = Math.max(Math.sin(el), 0.12);
  const lateral = clamp(Math.cos(el) / sinEl, 0, 3.2);
  const hNorm = clamp(h / (r * 2), 0, 1);
  const offsetDist = r * offsetK * lateral * (0.4 + h * hFall);
  const offsetX = dirX * offsetDist;
  const offsetZ = dirZ * offsetDist;
  const major = r * (1 + stretch * lateral * (0.35 + 0.65 * hNorm));
  const minor = r * (1 - 0.16 * clamp(lateral * 0.5, 0, 1));
  const alpha = clamp(opacity / (1 + h * hFall * 1.5), 0, 1);
  const softness = clamp(softBase + h * 0.05, AO_RANGES.softness[0], AO_RANGES.softness[1]);
  const bias = clamp(biasCfg * (0.6 + 0.4 * clamp(lateral, 0, 1)), 0, 1);
  return Object.freeze({
    dirX, dirZ, offsetX, offsetZ, offsetDist, major, minor, alpha, softness, bias,
    lateral, heightNorm: hNorm, angle: Math.atan2(dirZ, dirX),
  });
}

/** 경사면 적응 기저(X = 태양 반대 방향을 평면에 투영 · Y = 지면 법선 · Z = X × Y · 정규직교 우수계). 순수. */
export function buildAOBasis(dirX, dirZ, normal) {
  const nr = isFiniteNum(normal && normal[0]) && isFiniteNum(normal && normal[1]) && isFiniteNum(normal && normal[2])
    ? [normal[0], normal[1], normal[2]] : [0, 1, 0];
  let nl = Math.hypot(nr[0], nr[1], nr[2]);
  if (!(nl > 1e-8)) { nr[0] = 0; nr[1] = 1; nr[2] = 0; nl = 1; }
  const nx = nr[0] / nl;
  const ny = nr[1] / nl;
  const nz = nr[2] / nl;
  let hx = isFiniteNum(dirX) ? dirX : 0;
  let hz = isFiniteNum(dirZ) ? dirZ : -1;
  const hl = Math.hypot(hx, hz);
  if (hl > 1e-8) { hx /= hl; hz /= hl; } else { hx = 0; hz = -1; }
  const d = hx * nx + hz * nz;
  let fx = hx - nx * d;
  let fy = -ny * d;
  let fz = hz - nz * d;
  let fl = Math.hypot(fx, fy, fz);
  if (fl < 1e-5) {
    // 퇴화(법선이 수평 반대 방향과 평행) → +X 축을 평면에 투영해 대체
    fx = 1 - nx * nx; fy = -nx * ny; fz = -nx * nz;
    fl = Math.hypot(fx, fy, fz);
    if (fl < 1e-5) { fx = 0; fy = 0; fz = -1; fl = 1; }
  }
  fx /= fl; fy /= fl; fz /= fl;
  // Z = X × Y (우수계)
  const zx = fy * nz - fz * ny;
  const zy = fz * nx - fx * nz;
  const zz = fx * ny - fy * nx;
  return Object.freeze({
    x: Object.freeze([fx, fy, fz]),
    y: Object.freeze([nx, ny, nz]),
    z: Object.freeze([zx, zy, zz]),
  });
}

/** 타원 거리 dist 에서의 AO 알파 감쇠 [0,1] — 셰이더와 같은 식: pow(1 − smoothstep(1−softness, 1, d), 1.35). */
export function aoFalloff(dist, softness) {
  if (!isFiniteNum(dist) || dist < 0) return 0;
  if (dist >= 1) return 0;
  const s = clamp(isFiniteNum(softness) ? softness : AO_DEFAULTS.softness, 0.05, 0.99);
  const inner = 1 - s;
  if (dist <= inner) return 1;
  return Math.pow(1 - sstep(inner, 1, dist), 1.35);
}

export const AO_VERTEX_SHADER = `
attribute vec4 aAO;   // alpha, softness, directionalBias, active
varying vec2 vAOuv;
varying vec4 vAO;

void main() {
  vAO = aAO;
  vAOuv = uv;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

export const AO_FRAGMENT_SHADER = `
uniform vec3 uColor;
varying vec2 vAOuv;
varying vec4 vAO;

void main() {
  if (vAO.w < 0.5) discard;
  vec2 q = vAOuv * 2.0 - 1.0;
  // 로컬 +X = 태양 반대 방향(꼬리) — 먼 쪽은 directionalBias 만큼 더 길게 감쇠
  float rx = q.x / (q.x >= 0.0 ? (1.0 + 0.42 * vAO.z) : 1.0);
  float d = length(vec2(rx, q.y));
  float inner = clamp(1.0 - vAO.y, 0.02, 0.95);
  float a = pow(1.0 - smoothstep(inner, 1.0, d), 1.35) * vAO.x;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}
`;
export const AO_SHADER_SOURCES = Object.freeze({ vertex: AO_VERTEX_SHADER, fragment: AO_FRAGMENT_SHADER });

const AO_OPTION_KEYS = ['capacity', 'sunAzimuth', 'sunElevation', 'opacity', 'softness', 'stretch', 'offset',
  'heightFalloff', 'directionalBias', 'lift', 'color', 'groundNormal', 'parent'];

export function normalizeAOOptions(opts) {
  const label = 'normalizeAOOptions';
  const o = assertOptionKeys(opts, AO_OPTION_KEYS, label);
  const capacity = o.capacity === undefined ? AO_DEFAULTS.capacity : readIntRange(o.capacity, AO_RANGES.capacity, 'capacity', label);
  const sunAzimuth = o.sunAzimuth === undefined ? AO_DEFAULTS.sunAzimuth : readNumRange(o.sunAzimuth, AO_RANGES.sunAzimuth, 'sunAzimuth', label);
  const sunElevation = o.sunElevation === undefined ? AO_DEFAULTS.sunElevation : readNumRange(o.sunElevation, AO_RANGES.sunElevation, 'sunElevation', label);
  const opacity = o.opacity === undefined ? AO_DEFAULTS.opacity : readNumRange(o.opacity, AO_RANGES.opacity, 'opacity', label);
  const softness = o.softness === undefined ? AO_DEFAULTS.softness : readNumRange(o.softness, AO_RANGES.softness, 'softness', label);
  const stretch = o.stretch === undefined ? AO_DEFAULTS.stretch : readNumRange(o.stretch, AO_RANGES.stretch, 'stretch', label);
  const offset = o.offset === undefined ? AO_DEFAULTS.offset : readNumRange(o.offset, AO_RANGES.offset, 'offset', label);
  const heightFalloff = o.heightFalloff === undefined ? AO_DEFAULTS.heightFalloff : readNumRange(o.heightFalloff, AO_RANGES.heightFalloff, 'heightFalloff', label);
  const directionalBias = o.directionalBias === undefined ? AO_DEFAULTS.directionalBias : readNumRange(o.directionalBias, AO_RANGES.directionalBias, 'directionalBias', label);
  const lift = o.lift === undefined ? AO_DEFAULTS.lift : readNumRange(o.lift, AO_RANGES.lift, 'lift', label);
  const color = o.color === undefined ? AO_DEFAULTS.color : (() => { readHexColor(o.color, 'color', label); return o.color; })();
  const groundNormal = o.groundNormal === undefined ? AO_DEFAULTS.groundNormal.slice() : readVec3(o.groundNormal, 'groundNormal', label, false);
  let parent = null;
  if (o.parent !== undefined && o.parent !== null) {
    if (typeof o.parent !== 'object' || typeof o.parent.add !== 'function') throw new TypeError(label + ': parent 는 THREE.Object3D 여야 합니다');
    parent = o.parent;
  }
  return Object.freeze({
    capacity, sunAzimuth, sunElevation, opacity, softness, stretch, offset, heightFalloff, directionalBias, lift,
    color, groundNormal: Object.freeze(groundNormal), parent,
  });
}

function normalizeRuntimeVec3(v) {
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) {
    const l = Math.hypot(v[0], v[1], v[2]);
    if (l > 1e-8) return [v[0] / l, v[1] / l, v[2] / l];
  } else if (v && typeof v === 'object' && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) {
    const l = Math.hypot(v.x, v.y, v.z);
    if (l > 1e-8) return [v.x / l, v.y / l, v.z / l];
  }
  return null;
}

export function createContactGroundAO(THREE, opts) {
  const label = 'darkchoco_enchant_ao_cinematic_v49.createContactGroundAO';
  assertThree(THREE,
    ['InstancedMesh', 'InstancedBufferAttribute', 'PlaneGeometry', 'ShaderMaterial', 'Color', 'Matrix4', 'Vector3', 'Quaternion'],
    ['NormalBlending', 'DoubleSide'], label);
  const o = normalizeAOOptions(opts);
  const cap = o.capacity;

  const geometry = new THREE.PlaneGeometry(1, 1);
  if (typeof geometry.rotateX === 'function') geometry.rotateX(-Math.PI / 2);
  const aoData = new Float32Array(cap * 4);
  const aoAttr = new THREE.InstancedBufferAttribute(aoData, 4);
  aoAttr.setUsage(THREE.DynamicDrawUsage !== undefined ? THREE.DynamicDrawUsage : 35048);
  geometry.setAttribute('aAO', aoAttr);

  const cLin = hexToLinear(o.color);
  const uniforms = { uColor: { value: new THREE.Color().fromArray(cLin) } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: AO_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, AO_FRAGMENT_SHADER),
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.name = 'v49_contact_ao_material';

  const mesh = new THREE.InstancedMesh(geometry, material, cap);
  mesh.name = 'v49_contact_ao';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  if (mesh.instanceMatrix && typeof mesh.instanceMatrix.setUsage === 'function') {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage !== undefined ? THREE.DynamicDrawUsage : 35048);
  }
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < cap; i += 1) mesh.setMatrixAt(i, zeroM);
  mesh.instanceMatrix.needsUpdate = true;
  if (o.parent) o.parent.add(mesh);

  const state = {
    sunAzimuth: o.sunAzimuth, sunElevation: o.sunElevation,
    opacity: o.opacity, softness: o.softness, stretch: o.stretch, offset: o.offset,
    heightFalloff: o.heightFalloff, directionalBias: o.directionalBias, lift: o.lift,
    groundNormal: o.groundNormal.slice(),
    visible: true, revision: 0,
  };
  const slots = new Array(cap);
  for (let i = 0; i < cap; i += 1) slots[i] = { active: false, x: 0, y: 0, z: 0, radius: 0.7, height: 0, strength: 1, softness: null, normal: null, shape: null, basis: null };
  let nextSlot = 0;
  let activeCount = 0;
  let placedTotal = 0;
  let disposed = false;
  let report = null;

  // 스크래치(핫패스 할당 최소화)
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const rotM = new THREE.Matrix4();
  const xAx = new THREE.Vector3();
  const yAx = new THREE.Vector3();
  const zAx = new THREE.Vector3();

  function currentShape(s) {
    const azRad = state.sunAzimuth * DEG2RAD;
    const elRad = state.sunElevation * DEG2RAD;
    const shape = contactAOShape(s.radius, s.height, azRad, elRad, {
      stretch: state.stretch, offset: state.offset, heightFalloff: state.heightFalloff,
      opacity: state.opacity * s.strength,
      softness: s.softness === null ? state.softness : s.softness,
      directionalBias: state.directionalBias,
    });
    const n = s.normal || state.groundNormal;
    const basis = buildAOBasis(shape.dirX, shape.dirZ, n);
    return { shape, basis };
  }

  function writeSlot(i) {
    const s = slots[i];
    const k = i * 4;
    if (!s.active) {
      mesh.setMatrixAt(i, zeroM);
      aoData[k] = 0; aoData[k + 1] = 0; aoData[k + 2] = 0; aoData[k + 3] = 0;
      return;
    }
    const { shape, basis } = currentShape(s);
    s.shape = shape;
    s.basis = basis;
    // 경사면 접선 방향으로 오프셋 투영 + lift 는 법선 방향
    const nx = basis.y[0]; const ny = basis.y[1]; const nz = basis.y[2];
    const offDot = shape.offsetX * nx + shape.offsetZ * nz;
    const ox = shape.offsetX - nx * offDot + nx * state.lift;
    const oy = -ny * offDot + ny * state.lift;
    const oz = shape.offsetZ - nz * offDot + nz * state.lift;
    pos.set(s.x + ox, s.y + oy, s.z + oz);
    xAx.set(basis.x[0], basis.x[1], basis.x[2]);
    yAx.set(nx, ny, nz);
    zAx.set(basis.z[0], basis.z[1], basis.z[2]);
    rotM.makeBasis(xAx, yAx, zAx);
    quat.setFromRotationMatrix(rotM);
    // PlaneGeometry(1,1) 은 −0.5..0.5 → 스케일 2×major/2×minor 로 "반지름 = major/minor" 타원
    scl.set(shape.major * 2, 1, shape.minor * 2);
    m4.compose(pos, quat, scl);
    mesh.setMatrixAt(i, m4);
    aoData[k] = shape.alpha; aoData[k + 1] = shape.softness; aoData[k + 2] = shape.bias; aoData[k + 3] = 1;
  }
  function flush() {
    mesh.instanceMatrix.needsUpdate = true;
    aoAttr.needsUpdate = true;
    mesh.visible = state.visible;
    state.revision += 1;
  }
  function rebuildAll() {
    for (let i = 0; i < cap; i += 1) if (slots[i].active) writeSlot(i);
    flush();
  }

  /** 슬롯 배치(링버퍼). 잘못된 좌표 → -1. */
  function place(x, y, z, slotOpts) {
    if (disposed) return -1;
    if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) return -1;
    const so = isPlainObject(slotOpts) ? slotOpts : {};
    const i = nextSlot;
    nextSlot = (nextSlot + 1) % cap;
    const s = slots[i];
    if (!s.active) activeCount += 1;
    s.active = true;
    s.x = x; s.y = y; s.z = z;
    s.radius = isFiniteNum(so.radius) ? clamp(so.radius, 0.1, 8) : 0.7;
    s.height = isFiniteNum(so.height) ? clamp(so.height, 0, 8) : 0;
    s.strength = isFiniteNum(so.strength) ? clamp(so.strength, 0, 2) : 1;
    s.softness = isFiniteNum(so.softness) ? clamp(so.softness, AO_RANGES.softness[0], AO_RANGES.softness[1]) : null;
    s.normal = so.groundNormal === undefined || so.groundNormal === null ? null : normalizeRuntimeVec3(so.groundNormal);
    s.shape = null; s.basis = null;
    placedTotal += 1;
    writeSlot(i);
    flush();
    return i;
  }
  function setSlot(i, patch) {
    if (disposed || !isInt(i) || i < 0 || i >= cap) return false;
    const s = slots[i];
    if (!s.active || !isPlainObject(patch)) return false;
    if (isFiniteNum(patch.x)) s.x = patch.x;
    if (isFiniteNum(patch.y)) s.y = patch.y;
    if (isFiniteNum(patch.z)) s.z = patch.z;
    if (isFiniteNum(patch.radius)) s.radius = clamp(patch.radius, 0.1, 8);
    if (isFiniteNum(patch.height)) s.height = clamp(patch.height, 0, 8);
    if (isFiniteNum(patch.strength)) s.strength = clamp(patch.strength, 0, 2);
    if (patch.softness === null) s.softness = null;
    else if (isFiniteNum(patch.softness)) s.softness = clamp(patch.softness, AO_RANGES.softness[0], AO_RANGES.softness[1]);
    if (patch.groundNormal === null) s.normal = null;
    else if (patch.groundNormal !== undefined) { const n = normalizeRuntimeVec3(patch.groundNormal); if (n) s.normal = n; }
    writeSlot(i);
    flush();
    return true;
  }
  function move(i, x, y, z) {
    if (disposed || !isInt(i) || i < 0 || i >= cap) return false;
    const s = slots[i];
    if (!s.active || !isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) return false;
    s.x = x; s.y = y; s.z = z;
    writeSlot(i);
    flush();
    return true;
  }
  function remove(i) {
    if (disposed || !isInt(i) || i < 0 || i >= cap) return false;
    const s = slots[i];
    if (!s.active) return false;
    s.active = false; s.shape = null; s.basis = null;
    activeCount -= 1;
    writeSlot(i);
    flush();
    return true;
  }
  function clear() {
    if (disposed) return 0;
    const n = activeCount;
    for (let i = 0; i < cap; i += 1) {
      if (slots[i].active) { slots[i].active = false; slots[i].shape = null; slots[i].basis = null; writeSlot(i); }
    }
    activeCount = 0;
    nextSlot = 0;
    placedTotal = 0;
    flush();
    return n;
  }
  function setSun(azDeg, elDeg) {
    if (disposed) return getSun();
    if (isFiniteNum(azDeg)) state.sunAzimuth = ((azDeg % 360) + 360) % 360 > 180 ? ((azDeg % 360) + 360) % 360 - 360 : ((azDeg % 360) + 360) % 360;
    if (isFiniteNum(elDeg)) state.sunElevation = clamp(elDeg, AO_RANGES.sunElevation[0], AO_RANGES.sunElevation[1]);
    rebuildAll();
    return getSun();
  }
  function setGroundNormal(v) {
    if (disposed) return state.groundNormal.slice();
    const n = normalizeRuntimeVec3(v);
    if (n) { state.groundNormal = n; rebuildAll(); }
    return state.groundNormal.slice();
  }
  function setVisible(v) { state.visible = v !== false; mesh.visible = state.visible; return state.visible; }
  function setOpacity(v) { if (!disposed && isFiniteNum(v)) { state.opacity = clamp(v, 0, 1); rebuildAll(); } return state.opacity; }
  function setSoftness(v) { if (!disposed && isFiniteNum(v)) { state.softness = clamp(v, AO_RANGES.softness[0], AO_RANGES.softness[1]); rebuildAll(); } return state.softness; }
  function setStretch(v) { if (!disposed && isFiniteNum(v)) { state.stretch = clamp(v, AO_RANGES.stretch[0], AO_RANGES.stretch[1]); rebuildAll(); } return state.stretch; }
  function setHeightFalloff(v) { if (!disposed && isFiniteNum(v)) { state.heightFalloff = clamp(v, AO_RANGES.heightFalloff[0], AO_RANGES.heightFalloff[1]); rebuildAll(); } return state.heightFalloff; }
  function setDirectionalBias(v) { if (!disposed && isFiniteNum(v)) { state.directionalBias = clamp(v, 0, 1); rebuildAll(); } return state.directionalBias; }
  function setLift(v) { if (!disposed && isFiniteNum(v)) { state.lift = clamp(v, AO_RANGES.lift[0], AO_RANGES.lift[1]); rebuildAll(); } return state.lift; }

  function getSun() {
    const azRad = state.sunAzimuth * DEG2RAD;
    const elRad = state.sunElevation * DEG2RAD;
    return Object.freeze({
      azimuth: state.sunAzimuth, elevation: state.sunElevation,
      dir: Object.freeze([Math.sin(azRad) * Math.cos(elRad), Math.sin(elRad), Math.cos(azRad) * Math.cos(elRad)]),
    });
  }
  function getSlotInfo(i) {
    if (!isInt(i) || i < 0 || i >= cap) return null;
    const s = slots[i];
    if (!s.active) {
      return Object.freeze({ index: i, active: false });
    }
    const { shape, basis } = s.shape ? { shape: s.shape, basis: s.basis } : currentShape(s);
    return Object.freeze({
      index: i, active: true, x: s.x, y: s.y, z: s.z, radius: s.radius, height: s.height, strength: s.strength,
      softness: shape.softness, offsetX: shape.offsetX, offsetY: -basis.y[1] * (shape.offsetX * basis.y[0] + shape.offsetZ * basis.y[2]),
      offsetZ: shape.offsetZ, major: shape.major, minor: shape.minor, alpha: shape.alpha, bias: shape.bias,
      lateral: shape.lateral, dirX: shape.dirX, dirZ: shape.dirZ, angle: shape.angle,
      normal: Object.freeze((s.normal || state.groundNormal).slice()),
      basisX: basis.x, basisY: basis.y, basisZ: basis.z,
    });
  }
  function getState() {
    return Object.freeze({
      capacity: cap, activeCount, placedTotal, nextSlot, revision: state.revision, visible: state.visible,
      sun: getSun(), opacity: state.opacity, softness: state.softness, stretch: state.stretch, offset: state.offset,
      heightFalloff: state.heightFalloff, directionalBias: state.directionalBias, lift: state.lift,
      groundNormal: Object.freeze(state.groundNormal.slice()), disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      kind: 'contact_ground_ao', capacity: cap, activeCount, placedTotal, revision: state.revision,
      geometries: 1, materials: 1, textures: 0, drawCalls: 1,
    });
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    let removedFromParent = 0;
    let errors = 0;
    try {
      if (mesh.parent && typeof mesh.parent.remove === 'function') { mesh.parent.remove(mesh); removedFromParent = 1; }
      geometry.dispose();
      material.dispose();
    } catch (e) { errors += 1; }
    for (let i = 0; i < cap; i += 1) { slots[i].active = false; slots[i].shape = null; slots[i].basis = null; }
    activeCount = 0;
    mesh.visible = false;
    report = Object.freeze({
      module: MODULE_ID, kind: 'contact_ground_ao', disposed: true, geometries: 1, materials: 1, textures: 0,
      removedFromParent, capacity: cap, errors,
    });
    return report;
  }

  return {
    kind: 'contact_ground_ao', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    mesh, geometry, material, uniforms, capacity: cap,
    stats: Object.freeze({ kind: 'contact_ground_ao', capacity: cap, drawCalls: 1, textures: 0, algorithm: 'directional slope-adaptive elliptical AO' }),
    config: Object.freeze({ capacity: cap, sunAzimuth: o.sunAzimuth, sunElevation: o.sunElevation, opacity: o.opacity, softness: o.softness, stretch: o.stretch, offset: o.offset, heightFalloff: o.heightFalloff, directionalBias: o.directionalBias, lift: o.lift, color: o.color }),
    place, setSlot, move, remove, clear, setSun, setGroundNormal, setVisible, setOpacity, setSoftness, setStretch,
    setHeightFalloff, setDirectionalBias, setLift, getSun, getSlotInfo, getState, getStats,
    isDisposed() { return report !== null; }, dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ CinematicDirectorV49 — 보스전 시네마틱 레터박스 · 타임스케일 · 카메라 쉐이크 · 비네팅/색수차
   ════════════════════════════════════════════════════════════════════════ */
export const CINEMATIC_CUES = Object.freeze({
  boss_intro: Object.freeze({
    id: 'boss_intro', label: '보스 등장', duration: 4.4,
    letterbox: 0.115, letterboxIn: 0.55, letterboxOut: 0.45,
    timeScale: Object.freeze([
      Object.freeze([0.0, 1.0]), Object.freeze([0.35, 1.0]), Object.freeze([0.95, 0.35]),
      Object.freeze([2.6, 0.35]), Object.freeze([3.4, 1.0]), Object.freeze([4.4, 1.0]),
    ]),
    shake: Object.freeze([
      Object.freeze({ at: 0.9, amp: 0.33, decay: 1.15, low: 0.62, high: 0.38 }),
      Object.freeze({ at: 3.25, amp: 0.2, decay: 0.7, low: 0.55, high: 0.45 }),
    ]),
    vignette: 0.72,
    chromatic: Object.freeze([
      Object.freeze({ at: 0.9, amp: 1.0, decay: 0.5 }),
      Object.freeze({ at: 3.25, amp: 0.55, decay: 0.36 }),
    ]),
  }),
  boss_defeat: Object.freeze({
    id: 'boss_defeat', label: '보스 처치', duration: 3.8,
    letterbox: 0.11, letterboxIn: 0.4, letterboxOut: 0.55,
    timeScale: Object.freeze([
      Object.freeze([0.0, 1.0]), Object.freeze([0.25, 1.0]), Object.freeze([0.6, 0.25]),
      Object.freeze([1.8, 0.25]), Object.freeze([2.6, 0.7]), Object.freeze([3.3, 1.0]), Object.freeze([3.8, 1.0]),
    ]),
    shake: Object.freeze([
      Object.freeze({ at: 0.3, amp: 0.42, decay: 1.0, low: 0.45, high: 0.55 }),
    ]),
    vignette: 0.6,
    chromatic: Object.freeze([
      Object.freeze({ at: 0.3, amp: 1.15, decay: 0.42 }),
    ]),
  }),
});
export const CINEMATIC_CUE_IDS = Object.freeze(['boss_intro', 'boss_defeat']);
export const CINEMATIC_TIME_SCALE_RANGE = Object.freeze([0.25, 1.0]);
export const CINEMATIC_DEFAULTS = Object.freeze({
  seed: 731, intensity: 1, letterboxScale: 1, shakeScale: 1, vignetteScale: 1, chromaticScale: 1,
  shakeFreqLow: 1.7, shakeFreqHigh: 11.5,
  vignetteColor: '#000000', fringeColorA: '#ff2a3c', fringeColorB: '#27d8ff',
});
export const CINEMATIC_RANGES = Object.freeze({
  seed: Object.freeze([0, 99999]),
  intensity: Object.freeze([0, 2]),
  letterboxScale: Object.freeze([0, 1.5]),
  shakeScale: Object.freeze([0, 2]),
  vignetteScale: Object.freeze([0, 2]),
  chromaticScale: Object.freeze([0, 2]),
  shakeFreqLow: Object.freeze([0.3, 5]),
  shakeFreqHigh: Object.freeze([4, 24]),
});

/** 키프레임 램프 [time, value] — 구간마다 smoothstep 보간, 양끝 클램프. 순수. */
export function sampleKeyRamp(keys, t) {
  if (!Array.isArray(keys) || keys.length === 0) return 1;
  const tt = isFiniteNum(t) ? t : 0;
  if (tt <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (tt >= last[0]) return last[1];
  for (let i = 0; i < keys.length - 1; i += 1) {
    const a = keys[i];
    const b = keys[i + 1];
    if (tt >= a[0] && tt <= b[0]) {
      if (b[0] === a[0]) return b[1];
      const f = clamp((tt - a[0]) / (b[0] - a[0]), 0, 1);
      const e = f * f * (3 - 2 * f);
      return lerp(a[1], b[1], e);
    }
  }
  return last[1];
}

/** 임펄스 감쇠 엔벨로프 — age<0 이면 0, 50ms 어택 후 exp(−age/decay). 순수. */
export function decayEnvelope(age, decay) {
  if (!isFiniteNum(age) || age < 0) return 0;
  const d = isFiniteNum(decay) && decay > 0 ? decay : 1;
  const attack = clamp(age / 0.05, 0, 1);
  const a = attack * attack * (3 - 2 * attack);
  return a * Math.exp(-age / d);
}

/**
 * 큐 시점 t(초)의 시네마틱 프레임(엔벨로프) — 순수·결정론.
 * 반환: { cue, t, duration, active, u, letterbox, timeScale, shakeLow, shakeHigh, shake, vignette, chromatic }
 */
export function sampleCinematicCue(cueId, t, scales) {
  if (!hasOwn(CINEMATIC_CUES, cueId)) throw new RangeError('sampleCinematicCue: 알 수 없는 큐 ' + cueId);
  const cue = CINEMATIC_CUES[cueId];
  const sc = isPlainObject(scales) ? scales : {};
  const letterboxScale = isFiniteNum(sc.letterboxScale) ? clamp(sc.letterboxScale, 0, 1.5) : 1;
  const shakeScale = isFiniteNum(sc.shakeScale) ? clamp(sc.shakeScale, 0, 2) : 1;
  const vignetteScale = isFiniteNum(sc.vignetteScale) ? clamp(sc.vignetteScale, 0, 2) : 1;
  const chromaticScale = isFiniteNum(sc.chromaticScale) ? clamp(sc.chromaticScale, 0, 2) : 1;

  const tt = clamp(isFiniteNum(t) ? t : 0, 0, cue.duration);
  const active = tt < cue.duration;
  const inE = sstep(0, cue.letterboxIn, tt);
  const outE = sstep(0, cue.letterboxOut, cue.duration - tt);
  const letterbox = clamp(cue.letterbox * Math.min(inE, outE) * letterboxScale, 0, 0.45);
  const timeScale = clamp(sampleKeyRamp(cue.timeScale, tt), CINEMATIC_TIME_SCALE_RANGE[0], CINEMATIC_TIME_SCALE_RANGE[1]);

  let shakeLow = 0;
  let shakeHigh = 0;
  for (const imp of cue.shake) {
    const env = imp.amp * decayEnvelope(tt - imp.at, imp.decay);
    if (env > 0) { shakeLow += env * imp.low; shakeHigh += env * imp.high; }
  }
  // 큐 종료 0.35초 구간에서 쉐이크·색수차를 부드럽게 0 으로 페이드(끝에서 뚝 끊기지 않게)
  const endFade = sstep(0, 0.35, cue.duration - tt);
  shakeLow *= shakeScale * endFade;
  shakeHigh *= shakeScale * endFade;

  let chromatic = 0;
  for (const imp of cue.chromatic) chromatic += imp.amp * decayEnvelope(tt - imp.at, imp.decay);
  chromatic = clamp(chromatic * chromaticScale * endFade, 0, 3);

  const vigEnv = Math.min(sstep(0, 0.4, tt), sstep(0, 0.35, cue.duration - tt));
  const vignette = clamp(cue.vignette * vigEnv * vignetteScale * (0.82 + 0.18 * Math.min(chromatic, 1)), 0, 1.5);

  return Object.freeze({
    cue: cueId, t: tt, duration: cue.duration, active, u: tt / cue.duration,
    letterbox, timeScale, shakeLow, shakeHigh, shake: shakeLow + shakeHigh, vignette, chromatic,
  });
}

export const CINEMATIC_VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const CINEMATIC_FRAGMENT_SHADER = `
uniform float uLetterbox;   // 화면 높이 대비 위/아래 바 두께 비율 (0~0.45)
uniform float uVignette;
uniform float uChromatic;
uniform float uTime;
uniform vec3 uVignetteColor;
uniform vec3 uFringeA;
uniform vec3 uFringeB;
varying vec2 vUv;

void main() {
  float edgeX = min(vUv.x, 1.0 - vUv.x);
  float edgeY = min(vUv.y, 1.0 - vUv.y);
  vec2 c = vUv - 0.5;
  float r = length(c * vec2(1.0, 0.86));
  float vig = clamp(smoothstep(0.30, 0.86, r) * uVignette, 0.0, 0.92);
  // 색수차 프린지 — 가장자리 5% 띠: 바깥쪽은 붉은 프린지, 바로 안쪽은 푸른 프린지(색분리), 임펄스 세기에 비례한 절제 강도
  float band = smoothstep(0.05, 0.0, edgeX) * (0.35 + 0.65 * smoothstep(0.28, 0.5, r));
  float outer = band * band;
  float inner = band * (1.0 - band) * 4.0;
  float topMask = smoothstep(0.045, 0.0, edgeY) * 0.4;
  float pulse = 0.88 + 0.12 * sin(uTime * 31.0);
  vec3 fringe = uFringeA * (outer * (0.75 + 0.25 * sin(r * 42.0 - uTime * 17.0)) * 0.60 + topMask * 0.22)
              + uFringeB * (inner * (0.55 + 0.20 * cos(r * 36.0 + uTime * 23.0)) * 0.42 + topMask * 0.34);
  fringe *= uChromatic * pulse * 0.34;
  float bar = max(step(vUv.y, uLetterbox), step(1.0 - uLetterbox, vUv.y));
  float alpha = clamp(max(vig, bar), 0.0, 1.0);
  vec3 rgb = mix(fringe * (1.0 - bar), uVignetteColor, bar);
  gl_FragColor = vec4(rgb, alpha);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}
`;
export const CINEMATIC_SHADER_SOURCES = Object.freeze({ vertex: CINEMATIC_VERTEX_SHADER, fragment: CINEMATIC_FRAGMENT_SHADER });

const CINEMATIC_OPTION_KEYS = ['seed', 'intensity', 'letterboxScale', 'shakeScale', 'vignetteScale', 'chromaticScale',
  'shakeFreqLow', 'shakeFreqHigh', 'vignetteColor', 'fringeColorA', 'fringeColorB'];

export function normalizeCinematicOptions(opts) {
  const label = 'normalizeCinematicOptions';
  const o = assertOptionKeys(opts, CINEMATIC_OPTION_KEYS, label);
  const seed = o.seed === undefined ? CINEMATIC_DEFAULTS.seed : readIntRange(o.seed, CINEMATIC_RANGES.seed, 'seed', label);
  const intensity = o.intensity === undefined ? CINEMATIC_DEFAULTS.intensity : readNumRange(o.intensity, CINEMATIC_RANGES.intensity, 'intensity', label);
  const letterboxScale = o.letterboxScale === undefined ? CINEMATIC_DEFAULTS.letterboxScale : readNumRange(o.letterboxScale, CINEMATIC_RANGES.letterboxScale, 'letterboxScale', label);
  const shakeScale = o.shakeScale === undefined ? CINEMATIC_DEFAULTS.shakeScale : readNumRange(o.shakeScale, CINEMATIC_RANGES.shakeScale, 'shakeScale', label);
  const vignetteScale = o.vignetteScale === undefined ? CINEMATIC_DEFAULTS.vignetteScale : readNumRange(o.vignetteScale, CINEMATIC_RANGES.vignetteScale, 'vignetteScale', label);
  const chromaticScale = o.chromaticScale === undefined ? CINEMATIC_DEFAULTS.chromaticScale : readNumRange(o.chromaticScale, CINEMATIC_RANGES.chromaticScale, 'chromaticScale', label);
  const shakeFreqLow = o.shakeFreqLow === undefined ? CINEMATIC_DEFAULTS.shakeFreqLow : readNumRange(o.shakeFreqLow, CINEMATIC_RANGES.shakeFreqLow, 'shakeFreqLow', label);
  const shakeFreqHigh = o.shakeFreqHigh === undefined ? CINEMATIC_DEFAULTS.shakeFreqHigh : readNumRange(o.shakeFreqHigh, CINEMATIC_RANGES.shakeFreqHigh, 'shakeFreqHigh', label);
  const vignetteColor = o.vignetteColor === undefined ? CINEMATIC_DEFAULTS.vignetteColor : (() => { readHexColor(o.vignetteColor, 'vignetteColor', label); return o.vignetteColor; })();
  const fringeColorA = o.fringeColorA === undefined ? CINEMATIC_DEFAULTS.fringeColorA : (() => { readHexColor(o.fringeColorA, 'fringeColorA', label); return o.fringeColorA; })();
  const fringeColorB = o.fringeColorB === undefined ? CINEMATIC_DEFAULTS.fringeColorB : (() => { readHexColor(o.fringeColorB, 'fringeColorB', label); return o.fringeColorB; })();
  return Object.freeze({
    seed, intensity, letterboxScale, shakeScale, vignetteScale, chromaticScale,
    shakeFreqLow, shakeFreqHigh, vignetteColor, fringeColorA, fringeColorB,
  });
}

const IDLE_FRAME = Object.freeze({
  cue: null, t: 0, duration: 0, active: false, u: 0,
  letterbox: 0, timeScale: 1, shakeLow: 0, shakeHigh: 0, shake: 0, vignette: 0, chromatic: 0,
});

export function createCinematicDirector(THREE, opts) {
  const label = 'darkchoco_enchant_ao_cinematic_v49.createCinematicDirector';
  assertThree(THREE,
    ['Scene', 'OrthographicCamera', 'PlaneGeometry', 'ShaderMaterial', 'Mesh', 'Color', 'Vector3', 'Quaternion', 'Euler'],
    ['CustomBlending', 'AddEquation', 'OneFactor', 'OneMinusSrcAlphaFactor', 'DoubleSide'], label);
  const o = normalizeCinematicOptions(opts);

  // 시드 기반 결정론 위상(13개)
  const ph = new Float64Array(13);
  for (let i = 0; i < ph.length; i += 1) ph[i] = hash1i(o.seed * 131 + i * 977 + 17) * TAU;

  const uniforms = {
    uLetterbox: { value: 0 },
    uVignette: { value: 0 },
    uChromatic: { value: 0 },
    uTime: { value: 0 },
    uVignetteColor: { value: new THREE.Color().fromArray(hexToLinear(o.vignetteColor)) },
    uFringeA: { value: new THREE.Color().fromArray(hexToLinear(o.fringeColorA)) },
    uFringeB: { value: new THREE.Color().fromArray(hexToLinear(o.fringeColorB)) },
  };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CINEMATIC_VERTEX_SHADER,
    fragmentShader: compatFragmentShader(THREE, CINEMATIC_FRAGMENT_SHADER),
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide, toneMapped: true,
  });
  material.name = 'v49_cinematic_overlay_material';
  const overlayScene = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(geometry, material);
  quad.name = 'v49_cinematic_overlay';
  quad.frustumCulled = false;
  quad.renderOrder = 9999;
  overlayScene.add(quad);

  const state = {
    cue: null, time: 0, playing: false, visible: true,
    intensity: o.intensity, letterboxScale: o.letterboxScale, shakeScale: o.shakeScale,
    vignetteScale: o.vignetteScale, chromaticScale: o.chromaticScale,
  };
  let frame = IDLE_FRAME;
  let boundCamera = null;
  let basePos = null;
  let baseQuat = null;
  let disposed = false;
  let report = null;
  let overlayRenders = 0;

  // 스크래치
  const rightV = new THREE.Vector3();
  const upV = new THREE.Vector3();
  const fwdV = new THREE.Vector3();
  const offV = new THREE.Vector3();
  const qOff = new THREE.Quaternion();
  const eOff = new THREE.Euler(0, 0, 0, 'XYZ');

  function currentScales() {
    return {
      letterboxScale: state.letterboxScale,
      shakeScale: state.shakeScale * state.intensity,
      vignetteScale: state.vignetteScale * state.intensity,
      chromaticScale: state.chromaticScale * state.intensity,
    };
  }

  function computeShake(tt, lowAmp, highAmp) {
    const fL = o.shakeFreqLow;
    const fH = o.shakeFreqHigh;
    const lowX = lowAmp * (Math.sin(tt * TAU * fL + ph[0]) * 0.62 + Math.sin(tt * TAU * fL * 1.73 + ph[1]) * 0.38);
    const lowY = lowAmp * (Math.sin(tt * TAU * fL * 1.17 + ph[2]) * 0.55 + Math.sin(tt * TAU * fL * 2.11 + ph[3]) * 0.45);
    const lowZ = lowAmp * 0.55 * Math.sin(tt * TAU * fL * 0.83 + ph[4]);
    const highX = highAmp * (Math.sin(tt * TAU * fH + ph[5]) * 0.6 + Math.sin(tt * TAU * fH * 1.37 + ph[6]) * 0.4);
    const highY = highAmp * (Math.sin(tt * TAU * fH * 1.19 + ph[7]) * 0.6 + Math.sin(tt * TAU * fH * 1.61 + ph[8]) * 0.4);
    const highZ = highAmp * 0.4 * Math.sin(tt * TAU * fH * 1.43 + ph[9]);
    const roll = (lowAmp * 0.55 + highAmp * 0.35) * Math.sin(tt * TAU * fL * 0.71 + ph[10]) * 0.09;
    const pitch = highAmp * 0.5 * Math.sin(tt * TAU * fH * 0.93 + ph[11]) * 0.08;
    const yaw = lowAmp * 0.45 * Math.sin(tt * TAU * fL * 0.63 + ph[12]) * 0.08;
    return Object.freeze({
      x: (lowX + highX) * 0.22, y: (lowY + highY) * 0.22, z: (lowZ + highZ) * 0.12,
      pitch, yaw, roll,
    });
  }

  function applyPoseToCamera(camera) {
    if (!camera || !basePos || !baseQuat) return false;
    const sh = frame.shakeVec;
    if (!sh) {
      camera.position.copy(basePos);
      camera.quaternion.copy(baseQuat);
      return true;
    }
    rightV.set(1, 0, 0).applyQuaternion(baseQuat);
    upV.set(0, 1, 0).applyQuaternion(baseQuat);
    fwdV.set(0, 0, -1).applyQuaternion(baseQuat);
    offV.set(0, 0, 0)
      .addScaledVector(rightV, sh.x)
      .addScaledVector(upV, sh.y)
      .addScaledVector(fwdV, sh.z);
    camera.position.copy(basePos).add(offV);
    eOff.set(sh.pitch, sh.yaw, sh.roll, 'XYZ');
    qOff.setFromEuler(eOff);
    camera.quaternion.copy(baseQuat).multiply(qOff);
    return true;
  }

  function refresh() {
    if (state.cue && state.playing === false && state.time >= CINEMATIC_CUES[state.cue].duration) {
      frame = Object.freeze(Object.assign({}, IDLE_FRAME, { cue: state.cue, t: CINEMATIC_CUES[state.cue].duration, duration: CINEMATIC_CUES[state.cue].duration }));
    } else if (state.cue) {
      const s = sampleCinematicCue(state.cue, state.time, currentScales());
      const shakeVec = s.shake > 0.0001 ? computeShake(s.t, s.shakeLow, s.shakeHigh) : null;
      frame = Object.freeze(Object.assign({}, s, { shakeVec }));
    } else {
      frame = IDLE_FRAME;
    }
    let shakeMag = 0;
    if (frame.shakeVec) shakeMag = Math.hypot(frame.shakeVec.x, frame.shakeVec.y, frame.shakeVec.z) + Math.abs(frame.shakeVec.roll) * 0.5;
    frame = Object.freeze(Object.assign({}, frame, { shakeMag }));

    uniforms.uLetterbox.value = frame.letterbox;
    uniforms.uVignette.value = frame.vignette;
    uniforms.uChromatic.value = frame.chromatic;
    uniforms.uTime.value = state.time;
    const overlayVisible = state.visible && (frame.letterbox > 0.0001 || frame.vignette > 0.0001 || frame.chromatic > 0.0001);
    quad.visible = overlayVisible;
    if (boundCamera) applyPoseToCamera(boundCamera);
    return frame;
  }

  function play(cueId) {
    if (disposed || !hasOwn(CINEMATIC_CUES, cueId)) return false;
    state.cue = cueId;
    state.time = 0;
    state.playing = true;
    refresh();
    return true;
  }
  function stop() {
    if (disposed) return false;
    state.cue = null;
    state.time = 0;
    state.playing = false;
    refresh();
    if (boundCamera) applyPoseToCamera(boundCamera);
    return true;
  }
  function update(dt) {
    if (disposed) return frame;
    const d = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (state.cue && state.playing) {
      state.time += d;
      const dur = CINEMATIC_CUES[state.cue].duration;
      if (state.time >= dur) { state.time = dur; state.playing = false; }
    }
    return refresh();
  }
  function seek(t) {
    if (disposed || !state.cue) return frame;
    const dur = CINEMATIC_CUES[state.cue].duration;
    state.time = clamp(isFiniteNum(t) ? t : 0, 0, dur);
    return refresh();
  }
  function applyTimeScale(baseDt) {
    if (!isFiniteNum(baseDt)) return 0;
    return baseDt * frame.timeScale;
  }
  function captureCamera(camera) {
    if (!camera || !camera.position || !camera.quaternion) return false;
    boundCamera = camera;
    basePos = camera.position.clone();
    baseQuat = camera.quaternion.clone();
    return true;
  }
  function applyCamera(camera) {
    const cam = camera || boundCamera;
    if (!cam) return false;
    if (cam !== boundCamera || !basePos) {
      boundCamera = cam;
      basePos = cam.position.clone();
      baseQuat = cam.quaternion.clone();
    }
    return applyPoseToCamera(cam);
  }
  function restoreCamera(camera) {
    const cam = camera || boundCamera;
    if (!cam) return false;
    if (cam === boundCamera && basePos && baseQuat) {
      cam.position.copy(basePos);
      cam.quaternion.copy(baseQuat);
      return true;
    }
    if (basePos && baseQuat) {
      cam.position.copy(basePos);
      cam.quaternion.copy(baseQuat);
      return true;
    }
    return false;
  }
  /** 오버레이 씬을 현재 렌더 타깃 위에 그린다. 호스트는 본 렌더 후 autoClear=false 상태에서 호출하면 된다. */
  function renderOverlay(renderer) {
    if (disposed || !renderer || typeof renderer.render !== 'function') return false;
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(overlayScene, overlayCamera);
    renderer.autoClear = prevAuto;
    overlayRenders += 1;
    return true;
  }
  function setVisible(v) { state.visible = v !== false; refresh(); return state.visible; }
  function setIntensity(v) { if (!disposed && isFiniteNum(v)) { state.intensity = clamp(v, 0, 2); refresh(); } return state.intensity; }
  function setLetterboxScale(v) { if (!disposed && isFiniteNum(v)) { state.letterboxScale = clamp(v, 0, 1.5); refresh(); } return state.letterboxScale; }
  function setShakeScale(v) { if (!disposed && isFiniteNum(v)) { state.shakeScale = clamp(v, 0, 2); refresh(); } return state.shakeScale; }
  function setVignetteScale(v) { if (!disposed && isFiniteNum(v)) { state.vignetteScale = clamp(v, 0, 2); refresh(); } return state.vignetteScale; }
  function setChromaticScale(v) { if (!disposed && isFiniteNum(v)) { state.chromaticScale = clamp(v, 0, 2); refresh(); } return state.chromaticScale; }

  function getFrame() { return frame; }
  function isActive() { return frame.active; }
  function getTimeScale() { return frame.timeScale; }
  function getCueId() { return state.cue; }
  function getTime() { return state.time; }
  function getState() {
    return Object.freeze({
      cue: state.cue, time: state.time, playing: state.playing, active: frame.active, timeScale: frame.timeScale,
      letterbox: frame.letterbox, vignette: frame.vignette, chromatic: frame.chromatic, shake: frame.shake,
      visible: state.visible, cameraCaptured: !!boundCamera, overlayRenders, disposed,
      scales: Object.freeze({ intensity: state.intensity, letterboxScale: state.letterboxScale, shakeScale: state.shakeScale, vignetteScale: state.vignetteScale, chromaticScale: state.chromaticScale }),
    });
  }
  function getStats() {
    return Object.freeze({
      kind: 'cinematic_director', drawCalls: 1, overlayRenders, cues: CINEMATIC_CUE_IDS.length,
      geometries: 1, materials: 1, textures: 0, cameraCaptured: !!boundCamera,
    });
  }
  function dispose() {
    if (report) return report;
    disposed = true;
    const cameraRestored = boundCamera && basePos && baseQuat ? restoreCamera(boundCamera) : false;
    let removedFromParent = 0;
    let errors = 0;
    try {
      if (quad.parent && typeof quad.parent.remove === 'function') { quad.parent.remove(quad); removedFromParent = 1; }
      geometry.dispose();
      material.dispose();
    } catch (e) { errors += 1; }
    frame = IDLE_FRAME;
    boundCamera = null;
    basePos = null;
    baseQuat = null;
    report = Object.freeze({
      module: MODULE_ID, kind: 'cinematic_director', disposed: true, geometries: 1, materials: 1, textures: 0,
      removedFromParent, cameraRestored: cameraRestored === true, errors,
    });
    return report;
  }

  refresh();

  return {
    kind: 'cinematic_director', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    overlayScene, overlayCamera, quad, geometry, material, uniforms, cues: CINEMATIC_CUES,
    stats: Object.freeze({ kind: 'cinematic_director', drawCalls: 1, cues: CINEMATIC_CUE_IDS }),
    config: Object.freeze(Object.assign({}, o)),
    play, stop, update, seek, applyTimeScale, captureCamera, applyCamera, restoreCamera, renderOverlay,
    setVisible, setIntensity, setLetterboxScale, setShakeScale, setVignetteScale, setChromaticScale,
    getFrame, getState, getStats, getCueId, getTime, isActive, getTimeScale,
    isDisposed() { return report !== null; }, dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 export
   ════════════════════════════════════════════════════════════════════════ */
export const WeaponEnchantVFXV49 = Object.freeze({
  id: 'WeaponEnchantVFXV49', create: createWeaponEnchant, defaults: ENCHANT_DEFAULTS, ranges: ENCHANT_RANGES,
  types: ENCHANT_TYPES, grades: ENCHANT_GRADES, palette: ENCHANT_PALETTE, shaderSources: ENCHANT_SHADER_SOURCES,
});
export const ContactGroundAOV49 = Object.freeze({
  id: 'ContactGroundAOV49', create: createContactGroundAO, defaults: AO_DEFAULTS, ranges: AO_RANGES,
  shaderSources: AO_SHADER_SOURCES,
});
export const CinematicDirectorV49 = Object.freeze({
  id: 'CinematicDirectorV49', create: createCinematicDirector, defaults: CINEMATIC_DEFAULTS, ranges: CINEMATIC_RANGES,
  cues: CINEMATIC_CUES, shaderSources: CINEMATIC_SHADER_SOURCES,
});

export default {
  MODULE_ID, MODULE_VERSION,
  ENCHANT_TYPES, ENCHANT_TYPE_IDS, ENCHANT_TYPE_LABELS, ENCHANT_GRADES, ENCHANT_GRADE_INTENSITY, ENCHANT_PALETTE,
  ENCHANT_DEFAULTS, ENCHANT_RANGES, ENCHANT_SHADER_SOURCES, ENCHANT_VERTEX_PARS, ENCHANT_VERTEX_BODY,
  ENCHANT_FRAGMENT_PARS, ENCHANT_FRAGMENT_BODY,
  enchantEffectiveIntensity, injectEnchantVertex, injectEnchantFragment, normalizeEnchantOptions,
  createWeaponEnchant, WeaponEnchantVFXV49,
  AO_DEFAULTS, AO_RANGES, AO_VERTEX_SHADER, AO_FRAGMENT_SHADER, AO_SHADER_SOURCES,
  contactAOShape, buildAOBasis, aoFalloff, normalizeAOOptions, createContactGroundAO, ContactGroundAOV49,
  CINEMATIC_CUES, CINEMATIC_CUE_IDS, CINEMATIC_TIME_SCALE_RANGE, CINEMATIC_DEFAULTS, CINEMATIC_RANGES,
  CINEMATIC_VERTEX_SHADER, CINEMATIC_FRAGMENT_SHADER, CINEMATIC_SHADER_SOURCES,
  sampleKeyRamp, decayEnvelope, sampleCinematicCue, normalizeCinematicOptions, createCinematicDirector, CinematicDirectorV49,
};
