// darkchoco_lava_aniso_shockwave_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.8 (차기 10탄 · v4.9 시리즈 피날레)
//   「이방성 갑옷/무기 메탈릭 하이라이트 · 던전 용암/심연 바닥 반사광 · 3D 쇼크웨이브 & 착지/돌진 먼지 파동」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~9탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0 · Math.random 없음 · DOM 없음 · 결정론 · HalfFloat/렌더타깃 0.
//
//  ■ ① AnisoArmorMetalV49 — createAnisoArmorMetal(THREE, opts) — 이방성(Anisotropic) 브러시드 메탈릭 갑옷·검신 하이라이트
//    · 영웅·보스 갑옷과 검신의 MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 인플레이스 패치(추가 드로우콜 0 · 텍스처 0).
//    · 버텍스가 오브젝트 공간 버텍스(v49AnisoPos)와 브러시 축을 뷰 공간 탄젠트(v49AnisoTView)·분석적 키 라이트 방향(v49AnisoLView)으로 넘긴다.
//    · 프래그먼트 `#include <output_fragment>` 뒤에서
//        - 이방성 GGX 미세면 스페큘러: αt = roughness·(1−0.92·aniso)(결 방향으로 좁게) · αb = roughness·(1+2.4·aniso)(결을 따라 넓게) 로
//          N·H·T·B 분모를 계산해 브러시 축(결)을 따라 길게 늘어난 «브러시드 메탈릭 띠» 하이라이트를 만든다(plus 결 방향으로 늘어난 부드러운 브러시드 셰인 밴드).
//        - 브러시 스트리크: 오브젝트 공간에서 축 주위 각도(atan2) 기반의 날카로운 경계 해시 스트라이프 + 축 방향 느린 변조 — 결을 따라 길게 뻗은 브러시드 메탈릭 띠를 결처럼 변조.
//        - 스윕 글린트: 브러시 축을 따라 천천히 지나가는 exp 띠(검날·흉갑을 쓸고 지나가는 빛줄기).
//        - 프레넬 가장자리 글린트: pow(1 − |N·V|, fresnelPower) 로 실루엣에 금속 림 광.
//      을 gl_FragColor.rgb 에 가산한다(톤매핑 전 선형 공간).
//    · 프리셋 steel(영웅 강철)·gold(보스 황금)·blade(검신 은빛) · lightDir 은 월드 공간 분석적 키 라이트 방향(실제 라이트 추가 0).
//    · 앵커: 버텍스 `#include <common>` · `#include <project_vertex>`, 프래그먼트 `#include <common>` · `#include <output_fragment>`.
//    · 옵션(fail-closed): preset · axis · anisotropy · highlightStrength · brushFreq · brushContrast · fresnelPower · fresnelStrength ·
//      sweepSpeed · sweepWidth · sweepPeriod · glintStrength · metalFloor · lightDir · color · fresnelColor · name.
//    · 런타임: attach(mesh|material|group) · detach(target) · createMaterial(params) · setPreset · setAxis · setLightDir · setAnisotropy ·
//      setHighlightStrength · setBrushFreq · setBrushContrast · setFresnelPower · setFresnelStrength · setSweepSpeed · setSweepWidth ·
//      setSweepPeriod · setGlintStrength · setMetalFloor · setColor · setFresnelColor · setEnabled · update(dt≤0.25) · seek(t) ·
//      getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeAnisoOptions · anisoStreakCPU · anisoGlintCPU · anisoSampleCPU · anisoApplyCPU · injectAnisoVertex · injectAnisoFragment.
//
//  ■ ② DungeonUnderGlowV49 — createDungeonUnderGlow(THREE, opts) — 지하묘지·피의 회랑·보스 아레나 바닥 아래 용암/심연 바운스 라이트
//    · 벽·기둥의 MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 인플레이스 패치(추가 라이트 0 · 추가 드로우콜 0 · 텍스처 0 · 모바일 안전).
//    · 버텍스가 월드 위치(v49GlowWP)를 넘기고, 프래그먼트 `#include <output_fragment>` 뒤에서
//        - 높이 감쇠: h = clamp(1 − wp.y / height) ^ power (바닥에서 위로 갈수록 사라짐)
//        - 일렁임: 2D 값 노이즈 2옥타브 + 수직으로 타고 오르는 웨이브 노이즈(시간 진행)로 하단 경계가 일렁인다
//        - 색: colorA(깊은 바닥색) ↔ colorB(불꽃/심연 발광색) 를 노이즈로 보간 (crypt 보라 · blood 붉은 핏빛 · boss 용암 주황)
//        - 면 가중: 벽(수평 노멀)에 가깝게, 바닥/천장은 약하게 · 선택적 방사 반경(radius>0 이면 origin 중심 감쇠)
//        - 깜빡임: flicker 0~1 로 노이즈 기반 밝기 흔들림
//      을 gl_FragColor.rgb 에 가산한다(실제 PointLight 추가 0 — 라이트 유닛/모바일 비용 0).
//    · 프리셋 crypt(지하묘지)·blood(피의 회랑)·boss(보스 아레나) · 원점(origin) 기준 방사 반경 지원.
//    · 앵커: 버텍스 `#include <common>` · `#include <project_vertex>`, 프래그먼트 `#include <common>` · `#include <output_fragment>`.
//    · 옵션(fail-closed): zone · colorA · colorB · intensity · height · power · flicker · noiseScale · waveFreq · waveSpeed · radius · seed · name.
//    · 런타임: attach/detach/createMaterial · setZone · setColors · setColorA · setColorB · setIntensity · setHeight · setPower · setFlicker ·
//      setNoiseScale · setWaveFreq · setWaveSpeed · setRadius · setOrigin · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats ·
//      stats · dispose(멱등·원복).
//    · 순수 함수: normalizeGlowOptions · glowNoise2CPU · underGlowSampleCPU · underGlowApplyCPU · injectGlowVertex · injectGlowFragment.
//
//  ■ ③ ShockwaveDustV49 — createShockwaveDust(THREE, opts) — 3D 쇼크웨이브 링 + 방사형 먼지 구름 퍼프 (인스턴스드 1드로우콜)
//    · 보스 내려찍기(slam) · 영웅 점프 착지(land) · 대시/돌진(dash) 시 지면으로 퍼지는 «3D 입체 링» 과 «방사형 먼지 퍼프» 를
//      단일 InstancedMesh 1드로우콜(지오 1 · 재질 1 · 텍스처 0)로 그린다.
//      지오메트리는 TorusGeometry(1, 0.055, 5, 40) 를 XZ 평면으로 눕힌 «링 파트(aPart=0)» 와
//      IcosahedronGeometry(1, 1) «퍼프 파트(aPart=1)» 를 합친 단일 BufferGeometry —
//      인스턴스별 aKind 로 불필요한 파트 정점을 클립 밖으로 퇴화시켜 한 파트만 그린다(합 1440 버텍스).
//    · 링은 쇼크 프런트처럼 easeOutCubic 으로 급히 퍼지고 높이가 줄며(세로로 늘린 토러스 = 3D 능선) 알파 소멸,
//      퍼프는 easeOutQuad 로 방사 확산하며 부풀고(스케일 0.35→1.25) 상승(불다운)한 뒤 알파 소멸한다.
//    · 인스턴스 상태는 전부 결정론 CPU(해시) 로 파생 — 링 3단(스태거) + 퍼프 18개(slam), 링 2 + 퍼프 10(land), 링 1 + 퍼프 8(dash).
//    · 셰이더: 링 = 휘도 코어(프레넬 림 강조), 퍼프 = 부드러운 실루엣 알파 페이드 + 위쪽 하이라이트 + 씨드 변형(울퉁불퉁 구름).
//      NormalBlending · transparent · depthWrite false · DoubleSide · InstancedBufferAttribute(aKind·aSeed·aAlpha·aTint) 동적 갱신.
//    · emit(kind, {x, z, radius?, scale?, angle?, strength?, seed?}) → 파동 1개(링+퍼프) 예약 · 시간은 전역 state.time 기준이라
//      seek(t) 로 결정론 프레임 재현 가능 · 활성 인스턴스만 0..k-1 로 압축(mesh.count=k, 활성 0이면 visible=false → 드로우콜 0).
//    · 옵션(fail-closed): capacity · seed · opacity · parent · name · (emit) x · z · radius · scale · angle · strength · seed.
//    · 런타임: emit · trigger(=emit) · clear · setOpacity · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·부모 분리).
//    · 순수 함수: normalizeShockwaveOptions · validateShockwaveEmit · shockwaveRingPoseCPU · shockwavePuffPoseCPU · validateEmit.
//
//  · 생성 옵션·구조 입력은 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프.
//  · 검증: qa/test_darkchoco_v49_part10.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part10_preview.html + qa/smoke_darkchoco_v49_part10.py (Playwright WebGL2 1920×1080 실렌더 시트)
//          → /workspace/downloads/darkchoco-v49-part10.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_lava_aniso_shockwave_v49';
export const MODULE_VERSION = '49.8.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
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
/** 결정론 정수 해시 [0,1) — 정수 좌표 + 정수 시드. */
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 결정론 2D 값 노이즈 [0,1) — 정수 해시 보간(CPU 미러). */
function valueNoise2CPU(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy, seed);
  const b = hash2i(ix + 1, iy, seed);
  const c = hash2i(ix, iy + 1, seed);
  const d = hash2i(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
/** vector helpers (CPU 미러용, 배열 [x,y,z]) */
function vnorm(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
}
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vlen(a) { return Math.hypot(a[0], a[1], a[2]); }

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
  if (typeof v !== 'string' || !HEX_RE.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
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
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
const MATERIAL_PARAM_KEYS = Object.freeze([
  'color', 'roughness', 'metalness', 'map', 'normalMap', 'normalScale', 'emissive', 'emissiveIntensity',
  'opacity', 'transparent', 'side', 'flatShading', 'vertexColors', 'envMapIntensity', 'aoMap', 'aoMapIntensity',
  'alphaTest', 'wireframe', 'name', 'userData', 'depthWrite', 'depthTest', 'toneMapped', 'fog', 'roughnessMap', 'metalnessMap',
]);
function assertMaterialParams(params, label) {
  if (params === undefined || params === null) return {};
  if (!isPlainObject(params)) throw new TypeError(label + ': createMaterial params 는 객체여야 합니다');
  for (const k of Object.keys(params)) {
    if (MATERIAL_PARAM_KEYS.indexOf(k) < 0) throw new TypeError(label + ': createMaterial 알 수 없는 파라미터 ' + k);
  }
  return params;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 onBeforeCompile 패치 키트 — Standard/PhysicalMaterial 인플레이스 패치
   ════════════════════════════════════════════════════════════════════════ */
function collectTargetMaterials(target, out) {
  if (!target) return;
  if (Array.isArray(target)) { for (const t of target) collectTargetMaterials(t, out); return; }
  if (target.isMaterial) { out.push(target); return; }
  if (target.isObject3D && typeof target.traverse === 'function') {
    target.traverse((node) => {
      if (!node || !node.material) return;
      if (Array.isArray(node.material)) { for (const m of node.material) out.push(m); } else out.push(node.material);
    });
  }
}
function isSupportedStandardMaterial(mat) {
  return !!mat && !Array.isArray(mat) && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true) && typeof mat.onBeforeCompile === 'function';
}
function createPatchKit(cfg) {
  const records = new Map(); // material → { onBeforeCompile, customProgramCacheKey }
  let patchSeq = 0;
  let compileCount = 0;
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupportedStandardMaterial(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    records.set(mat, { onBeforeCompile: prevOB, customProgramCacheKey: prevKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49KitOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader[cfg.shaderFlag] === patchId) return;
      shader[cfg.shaderFlag] = patchId;
      shader.vertexShader = cfg.injectVertex(shader.vertexShader);
      shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49KitCacheKey() {
      const base = typeof prevKey === 'function' ? String(prevKey.call(this) || '') : '';
      return base + '|' + cfg.patchKey;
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
  function attach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let added = 0;
    for (const m of mats) if (patchMaterial(m)) added += 1;
    return added;
  }
  function detach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let removed = 0;
    for (const m of mats) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  function removeAll() {
    let removed = 0;
    for (const m of Array.from(records.keys())) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  return {
    attach, detach, patchMaterial, unpatchMaterial, removeAll, records,
    get attachedCount() { return records.size; },
    get compiledCount() { return compileCount; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① AnisoArmorMetalV49 — 이방성 갑옷/무기 메탈릭 스페큘러 하이라이트
   ════════════════════════════════════════════════════════════════════════ */
/** 프리셋 — steel(영웅 강철 검청) · gold(보스 황금) · blade(검신 은백). */
export const ANISO_PRESETS = Object.freeze({
  steel: Object.freeze({
    anisotropy: 0.74, highlightStrength: 1.3, brushFreq: 22, brushContrast: 0.78,
    fresnelPower: 3.1, fresnelStrength: 0.9, sweepSpeed: 0.32, sweepWidth: 0.16, sweepPeriod: 3.2,
    glintStrength: 0.55, metalFloor: 0.25, axis: Object.freeze([0, 1, 0]), lightDir: Object.freeze([0.356291, 0.814379, 0.458088]),
    color: '#cfe2ff', fresnelColor: '#bcd8ff',
  }),
  gold: Object.freeze({
    anisotropy: 0.68, highlightStrength: 1.35, brushFreq: 20, brushContrast: 0.72,
    fresnelPower: 2.8, fresnelStrength: 1.0, sweepSpeed: 0.26, sweepWidth: 0.2, sweepPeriod: 3.4,
    glintStrength: 0.5, metalFloor: 0.3, axis: Object.freeze([0, 1, 0]), lightDir: Object.freeze([0.405616, 0.76053, 0.50702]),
    color: '#ffd58a', fresnelColor: '#ffe6b0',
  }),
  blade: Object.freeze({
    anisotropy: 0.84, highlightStrength: 1.7, brushFreq: 30, brushContrast: 0.62,
    fresnelPower: 3.6, fresnelStrength: 1.25, sweepSpeed: 0.55, sweepWidth: 0.1, sweepPeriod: 2.6,
    glintStrength: 0.85, metalFloor: 0.35, axis: Object.freeze([0, 1, 0]), lightDir: Object.freeze([0.451129, 0.701757, 0.55138]),
    color: '#eef6ff', fresnelColor: '#ffffff',
  }),
});
export const ANISO_DEFAULTS = Object.freeze(Object.assign({ preset: 'steel' }, ANISO_PRESETS.steel, { name: 'v49_aniso_armor' }));
export const ANISO_RANGES = Object.freeze({
  anisotropy: Object.freeze([0, 1]), highlightStrength: Object.freeze([0, 4]), brushFreq: Object.freeze([1, 160]),
  brushContrast: Object.freeze([0, 1]), fresnelPower: Object.freeze([0.5, 8]), fresnelStrength: Object.freeze([0, 4]),
  sweepSpeed: Object.freeze([0, 3]), sweepWidth: Object.freeze([0.02, 0.5]), sweepPeriod: Object.freeze([0.5, 8]),
  glintStrength: Object.freeze([0, 4]), metalFloor: Object.freeze([0, 1]),
});
const ANISO_OPTION_KEYS = Object.freeze([
  'preset', 'axis', 'anisotropy', 'highlightStrength', 'brushFreq', 'brushContrast', 'fresnelPower', 'fresnelStrength',
  'sweepSpeed', 'sweepWidth', 'sweepPeriod', 'glintStrength', 'metalFloor', 'lightDir', 'color', 'fresnelColor', 'name',
]);
export const ANISO_UNIFORM_NAMES = Object.freeze([
  'uAnisoAxis', 'uAnisoLightDir', 'uAnisoParams', 'uAnisoParams2', 'uAnisoParams3',
  'uAnisoColor', 'uAnisoFresnelColor', 'uAnisoTime',
]);

export const ANISO_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'uniform vec3 uAnisoAxis;',
    'uniform vec3 uAnisoLightDir;',
    'varying vec3 v49AnisoPos;',
    'varying vec3 v49AnisoTView;',
    'varying vec3 v49AnisoLView;',
  ].join('\n'),
  vertexMain: [
    '{',
    '  vec3 v49AnisoAxisW = normalize( uAnisoAxis );',
    '  #ifdef USE_INSTANCING',
    '    v49AnisoAxisW = mat3( instanceMatrix ) * v49AnisoAxisW;',
    '  #endif',
    '  v49AnisoTView = normalize( ( modelViewMatrix * vec4( v49AnisoAxisW, 0.0 ) ).xyz );',
    '  v49AnisoLView = normalize( ( viewMatrix * vec4( uAnisoLightDir, 0.0 ) ).xyz );',
    '  v49AnisoPos = transformed;',
    '}',
  ].join('\n'),
  fragmentPars: [
    'uniform vec3 uAnisoAxis;',
    'uniform vec4 uAnisoParams;',   // (anisotropy, brushFreq, brushContrast, highlightStrength)
    'uniform vec4 uAnisoParams2;',  // (fresnelPower, fresnelStrength, sweepWidth, glintStrength)
    'uniform vec4 uAnisoParams3;',  // (sweepSpeed, sweepPeriod, metalFloor, enabled)
    'uniform vec3 uAnisoColor;',
    'uniform vec3 uAnisoFresnelColor;',
    'uniform float uAnisoTime;',
    'varying vec3 v49AnisoPos;',
    'varying vec3 v49AnisoTView;',
    'varying vec3 v49AnisoLView;',
    'float v49AnisoHash( float n ) { return fract( sin( n * 127.1 + 311.7 ) * 43758.5453123 ); }',
    'float v49AnisoNoise1( float x ) { float i = floor( x ); float f = fract( x ); float u = f * f * ( 3.0 - 2.0 * f ); return mix( v49AnisoHash( i ), v49AnisoHash( i + 1.0 ), u ); }',
    'float v49AnisoStripe( float c ) {',
    '  float i = floor( c );',
    '  float f = fract( c );',
    '  float u = smoothstep( 0.28, 0.72, f );',
    '  return mix( v49AnisoHash( i * 1.73 + 0.5 ), v49AnisoHash( ( i + 1.0 ) * 1.73 + 0.5 ), u );',
    '}',
    'float v49AnisoStreak( vec2 acr, float along, float freq ) {',
    '  float ang = atan( acr.y, acr.x );',
    '  float s1 = v49AnisoStripe( ang * freq * 0.42 + 12.7 );',
    '  float slow = v49AnisoNoise1( along * freq * 0.16 + ang * 2.3 );',
    '  return clamp( s1 * ( 0.55 + 0.45 * slow ), 0.0, 1.0 );',
    '}',
  ].join('\n'),
  fragmentInject: [
    '{',
    '  if ( uAnisoParams3.w > 0.5 ) {',
    '    vec3 v49AN = normalize( normal );',
    '    vec3 v49AV = normalize( vViewPosition );',
    '    vec3 v49AT = v49AnisoTView - v49AN * dot( v49AnisoTView, v49AN );',
    '    float v49ATl = length( v49AT );',
    '    if ( v49ATl < 1e-4 ) {',
    '      v49AT = normalize( cross( v49AN, vec3( 0.13, 1.0, 0.07 ) ) );',
    '    } else {',
    '      v49AT /= v49ATl;',
    '    }',
    '    vec3 v49AB = normalize( cross( v49AN, v49AT ) );',
    '    vec3 v49AL = normalize( v49AnisoLView );',
    '    vec3 v49AH = normalize( v49AL + v49AV );',
    '    float v49ANh = max( dot( v49AN, v49AH ), 0.0 );',
    '    float v49ATh = dot( v49AT, v49AH );',
    '    float v49ABh = dot( v49AB, v49AH );',
    '    float v49Aniso = clamp( uAnisoParams.x, 0.0, 1.0 );',
    '    float v49Rough = clamp( roughnessFactor, 0.05, 1.0 );',
    '    float v49At = max( v49Rough * ( 1.0 - 0.92 * v49Aniso ), 0.02 );',
    '    float v49Ab = v49Rough * ( 1.0 + 2.4 * v49Aniso );',
    '    float v49Den = ( v49ATh * v49ATh ) / ( v49Ab * v49Ab ) + ( v49ABh * v49ABh ) / ( v49At * v49At ) + v49ANh * v49ANh;',
    '    float v49Spec = 0.42 * ( v49At * v49Ab ) / ( max( v49Rough, 0.05 ) * ( v49Den * v49Den + 1e-4 ) );',
    '    v49Spec = min( v49Spec, 1.5 );',
    '    float v49Sheen = pow( v49ANh, 6.0 ) * exp( -( v49ABh * v49ABh ) / ( 0.05 + 0.4 * v49Aniso ) ) * ( 0.15 + 0.85 * v49Aniso );',
    '    float v49Nl = clamp( dot( v49AN, v49AL ), 0.0, 1.0 );',
    '    v49Spec *= ( 0.35 + 0.65 * v49ANh ) * ( 0.4 + 0.6 * v49Nl );',
    '    vec3 v49Ax = normalize( uAnisoAxis );',
    '    vec3 v49Au = abs( v49Ax.y ) < 0.98 ? normalize( cross( v49Ax, vec3( 0.0, 1.0, 0.0 ) ) ) : normalize( cross( v49Ax, vec3( 1.0, 0.0, 0.0 ) ) );',
    '    vec3 v49Aw = cross( v49Ax, v49Au );',
    '    float v49Along = dot( v49AnisoPos, v49Ax );',
    '    vec2 v49Acr = vec2( dot( v49AnisoPos, v49Au ), dot( v49AnisoPos, v49Aw ) );',
    '    float v49Freq = max( uAnisoParams.y, 0.5 );',
    '    float v49Streak = v49AnisoStreak( v49Acr, v49Along, v49Freq );',
    '    float v49Brush = mix( 1.0, 0.15 + 1.9 * v49Streak, clamp( uAnisoParams.z, 0.0, 1.0 ) );',
    '    float v49Metal = mix( clamp( uAnisoParams3.z, 0.0, 1.0 ), 1.0, clamp( metalnessFactor, 0.0, 1.0 ) );',
    '    float v49Per = max( uAnisoParams3.y, 0.25 );',
    '    float v49Sw = fract( v49Along / v49Per - uAnisoTime * uAnisoParams3.x ) - 0.5;',
    '    float v49Gw = max( uAnisoParams2.z, 0.01 );',
    '    float v49Glint = exp( -( v49Sw * v49Sw ) / ( v49Gw * v49Gw ) );',
    '    float v49NdV = clamp( dot( v49AN, v49AV ), 0.0, 1.0 );',
    '    float v49Fres = pow( 1.0 - v49NdV, max( uAnisoParams2.x, 0.1 ) );',
    '    vec3 v49Add = uAnisoColor * ( ( v49Spec + v49Sheen * 0.22 ) * v49Brush * v49Metal * uAnisoParams.w * 2.6 )',
    '      + uAnisoColor * ( v49Glint * v49Brush * uAnisoParams2.w * 1.25 * ( 0.35 + 0.65 * v49Metal ) )',
    '      + uAnisoFresnelColor * ( v49Fres * uAnisoParams2.y * 0.6 );',
    '    gl_FragColor.rgb += v49Add;',
    '  }',
    '}',
  ].join('\n'),
  programKey: 'v49-aniso-armor-metal-1',
});
const ANISO_PATCH_KEY = 'v49_aniso_armor_metal_v1';

export function injectAnisoVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectAnisoVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49AnisoPos') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectAnisoVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectAnisoVertex: #include <project_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + ANISO_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <project_vertex>', '#include <project_vertex>\n' + ANISO_SHADER_SOURCES.vertexMain);
  return out;
}
export function injectAnisoFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectAnisoFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uAnisoFresnelColor') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectAnisoFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <output_fragment>') < 0) throw new Error('injectAnisoFragment: #include <output_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + ANISO_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + ANISO_SHADER_SOURCES.fragmentInject);
  return out;
}

export function normalizeAnisoOptions(opts) {
  const label = 'normalizeAnisoOptions';
  const o = assertOptionKeys(opts, ANISO_OPTION_KEYS, label);
  let preset = ANISO_DEFAULTS.preset;
  if (o.preset !== undefined) {
    if (typeof o.preset !== 'string' || !hasOwn(ANISO_PRESETS, o.preset)) throw new TypeError(label + ': preset 은 steel|gold|blade 중 하나여야 합니다');
    preset = o.preset;
  }
  const base = ANISO_PRESETS[preset];
  const R = ANISO_RANGES;
  const pick = (k) => (o[k] === undefined ? base[k] : readNumRange(o[k], R[k], k, label));
  const anisotropy = pick('anisotropy');
  const highlightStrength = pick('highlightStrength');
  const brushFreq = pick('brushFreq');
  const brushContrast = pick('brushContrast');
  const fresnelPower = pick('fresnelPower');
  const fresnelStrength = pick('fresnelStrength');
  const sweepSpeed = pick('sweepSpeed');
  const sweepWidth = pick('sweepWidth');
  const sweepPeriod = pick('sweepPeriod');
  const glintStrength = pick('glintStrength');
  const metalFloor = pick('metalFloor');
  const axis = o.axis === undefined ? base.axis.slice() : readVec3(o.axis, 'axis', label, false);
  const lightDir = o.lightDir === undefined ? base.lightDir.slice() : readVec3(o.lightDir, 'lightDir', label, false);
  const color = o.color === undefined ? base.color : readHexColor(o.color, 'color', label);
  const fresnelColor = o.fresnelColor === undefined ? base.fresnelColor : readHexColor(o.fresnelColor, 'fresnelColor', label);
  const name = readName(o.name, ANISO_DEFAULTS.name, label);
  return Object.freeze({
    preset, anisotropy, highlightStrength, brushFreq, brushContrast, fresnelPower, fresnelStrength,
    sweepSpeed, sweepWidth, sweepPeriod, glintStrength, metalFloor,
    axis: Object.freeze(axis), lightDir: Object.freeze(lightDir), color, fresnelColor, name,
  });
}

/** CPU 미러용 옵션 해석 — 누락 키는 프리셋/기본값으로 채운다(예외 없음). */
function anisoOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const preset = typeof s.preset === 'string' && hasOwn(ANISO_PRESETS, s.preset) ? s.preset : ANISO_DEFAULTS.preset;
  const base = ANISO_PRESETS[preset];
  const pick = (k) => (isFiniteNum(s[k]) ? clamp(s[k], ANISO_RANGES[k][0], ANISO_RANGES[k][1]) : base[k]);
  const hexOk = (v, fb) => (typeof v === 'string' && HEX_RE.test(v) ? v : fb);
  const ax = Array.isArray(s.axis) && s.axis.length === 3 && s.axis.every(isFiniteNum) ? vnorm(s.axis) : base.axis.slice();
  const ld = Array.isArray(s.lightDir) && s.lightDir.length === 3 && s.lightDir.every(isFiniteNum) ? vnorm(s.lightDir) : base.lightDir.slice();
  const color = hexOk(s.color, base.color);
  const fresnelColor = hexOk(s.fresnelColor, base.fresnelColor);
  return {
    preset,
    anisotropy: pick('anisotropy'), highlightStrength: pick('highlightStrength'), brushFreq: pick('brushFreq'), brushContrast: pick('brushContrast'),
    fresnelPower: pick('fresnelPower'), fresnelStrength: pick('fresnelStrength'), sweepSpeed: pick('sweepSpeed'), sweepWidth: pick('sweepWidth'),
    sweepPeriod: pick('sweepPeriod'), glintStrength: pick('glintStrength'), metalFloor: pick('metalFloor'),
    axis: ax, lightDir: ld, color, fresnelColor, colorLinear: hexToLinear(color), fresnelColorLinear: hexToLinear(fresnelColor),
    enabled: s.enabled === undefined ? true : !!s.enabled,
  };
}

function anisoHashCPU(n) {
  return fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);
}
function anisoNoise1CPU(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(anisoHashCPU(i), anisoHashCPU(i + 1), u);
}
/** 브러시드 스트리크(0~1) — GPU v49AnisoStreak 미러. acr=(u,w) 오브젝트 공간 수직 좌표 · along=축 좌표. */
export function anisoStreakCPU(acrX, acrY, freq, along) {
  const al = isFiniteNum(along) ? along : 0;
  const f = Math.max(isFiniteNum(freq) ? freq : 1, 0.5);
  const stripe = (c) => {
    const i = Math.floor(c);
    const fr = c - i;
    const u = sstep(0.28, 0.72, fr);
    return lerp(anisoHashCPU(i * 1.73 + 0.5), anisoHashCPU((i + 1) * 1.73 + 0.5), u);
  };
  const ang = Math.atan2(acrY, acrX);
  const s1 = stripe(ang * f * 0.42 + 12.7);
  const slow = anisoNoise1CPU(al * f * 0.16 + ang * 2.3);
  return clamp(s1 * (0.55 + 0.45 * slow), 0, 1);
}
/** 스윕 글린트(0~1) — along 오브젝트 축 좌표 · time · opts(sweepPeriod/sweepSpeed/sweepWidth). */
export function anisoGlintCPU(along, time, opts) {
  const o = anisoOptsCPU(opts);
  const per = Math.max(o.sweepPeriod, 0.25);
  const sw = fract(along / per - (isFiniteNum(time) ? time : 0) * o.sweepSpeed) - 0.5;
  const gw = Math.max(o.sweepWidth, 0.01);
  return Math.exp(-(sw * sw) / (gw * gw));
}
/** 이방성 스펙큘러 + 브러시 + 글린트 + 프레넬 미러. pose={normal,viewDir,tangent,lightDir,position,roughness,metalness,time}. */
export function anisoSampleCPU(pose, opts) {
  const o = anisoOptsCPU(opts);
  const p = pose && typeof pose === 'object' ? pose : {};
  const N = vnorm(Array.isArray(p.normal) ? p.normal : [0, 0, 1]);
  const V = vnorm(Array.isArray(p.viewDir) ? p.viewDir : [0, 0, 1]);
  const L = vnorm(Array.isArray(p.lightDir) ? p.lightDir : o.lightDir);
  const Tin = vnorm(Array.isArray(p.tangent) ? p.tangent : o.axis);
  let T = vsub(Tin, vscale(N, vdot(Tin, N)));
  const tl = vlen(T);
  if (tl < 1e-4) T = vnorm(vcross(N, [0.13, 1.0, 0.07]));
  else T = vscale(T, 1 / tl);
  const B = vnorm(vcross(N, T));
  const H = vnorm(vadd(L, V));
  const Nh = Math.max(vdot(N, H), 0);
  const Th = vdot(T, H);
  const Bh = vdot(B, H);
  const rough = clamp(isFiniteNum(p.roughness) ? p.roughness : 0.35, 0.05, 1);
  const metal = clamp(isFiniteNum(p.metalness) ? p.metalness : 1, 0, 1);
  const at = Math.max(rough * (1 - 0.92 * o.anisotropy), 0.02);
  const ab = rough * (1 + 2.4 * o.anisotropy);
  const den = (Th * Th) / (ab * ab) + (Bh * Bh) / (at * at) + Nh * Nh;
  let spec = (0.42 * at * ab) / (Math.max(rough, 0.05) * (den * den + 1e-4));
  spec = Math.min(spec, 1.5);
  const sheen = Math.pow(Nh, 6) * Math.exp(-(Bh * Bh) / (0.05 + 0.4 * o.anisotropy)) * (0.15 + 0.85 * o.anisotropy);
  const Nl = clamp(vdot(N, L), 0, 1);
  spec *= (0.35 + 0.65 * Nh) * (0.4 + 0.6 * Nl);
  // object-space brush basis
  const axis = o.axis;
  const u = Math.abs(axis[1]) < 0.98 ? vnorm(vcross(axis, [0, 1, 0])) : vnorm(vcross(axis, [1, 0, 0]));
  const w = vcross(axis, u);
  const pos = Array.isArray(p.position) && p.position.length === 3 && p.position.every(isFiniteNum) ? p.position : [0, 0, 0];
  const along = vdot(pos, axis);
  const acrX = vdot(pos, u);
  const acrY = vdot(pos, w);
  const freq = Math.max(o.brushFreq, 0.5);
  const streak = anisoStreakCPU(acrX, acrY, freq, along);
  const brush = lerp(1, 0.15 + 1.9 * streak, clamp(o.brushContrast, 0, 1));
  const metalMix = lerp(clamp(o.metalFloor, 0, 1), 1, metal);
  const glint = anisoGlintCPU(along, p.time, o);
  const NdV = clamp(vdot(N, V), 0, 1);
  const fres = Math.pow(1 - NdV, Math.max(o.fresnelPower, 0.1));
  if (!o.enabled) {
    return Object.freeze({ spec: 0, sheen: 0, brush, glint: 0, fresnel: 0, metal: metalMix, add: Object.freeze([0, 0, 0]) });
  }
  const kSpec = (spec + sheen * 0.22) * brush * metalMix * o.highlightStrength * 2.6;
  const kGlint = glint * brush * o.glintStrength * 1.25 * (0.35 + 0.65 * metalMix);
  const kFres = fres * o.fresnelStrength * 0.6;
  const add = [
    o.colorLinear[0] * (kSpec + kGlint) + o.fresnelColorLinear[0] * kFres,
    o.colorLinear[1] * (kSpec + kGlint) + o.fresnelColorLinear[1] * kFres,
    o.colorLinear[2] * (kSpec + kGlint) + o.fresnelColorLinear[2] * kFres,
  ];
  return Object.freeze({
    spec: kSpec, sheen, brush, glint: kGlint, fresnel: kFres, metal: metalMix,
    streak, fres, add: Object.freeze(add),
  });
}
/** rgb 에 이방성 하이라이트를 가산한 결과 — anisoSampleCPU().add 미러. */
export function anisoApplyCPU(rgb, pose, opts) {
  const base = Array.isArray(rgb) && rgb.length === 3 ? rgb : [0, 0, 0];
  const s = anisoSampleCPU(pose, opts);
  return [base[0] + s.add[0], base[1] + s.add[1], base[2] + s.add[2]];
}

export function createAnisoArmorMetal(THREE, opts) {
  const label = 'darkchoco_lava_aniso_shockwave_v49.createAnisoArmorMetal';
  assertThree(THREE, ['Color', 'Vector3', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeAnisoOptions(opts);
  const U = {
    uAnisoAxis: { value: new THREE.Vector3().fromArray(o.axis) },
    uAnisoLightDir: { value: new THREE.Vector3().fromArray(o.lightDir) },
    uAnisoParams: { value: new THREE.Vector4(o.anisotropy, o.brushFreq, o.brushContrast, o.highlightStrength) },
    uAnisoParams2: { value: new THREE.Vector4(o.fresnelPower, o.fresnelStrength, o.sweepWidth, o.glintStrength) },
    uAnisoParams3: { value: new THREE.Vector4(o.sweepSpeed, o.sweepPeriod, o.metalFloor, 1) }, // w = enabled
    uAnisoColor: { value: new THREE.Color().fromArray(hexToLinear(o.color)) },
    uAnisoFresnelColor: { value: new THREE.Color().fromArray(hexToLinear(o.fresnelColor)) },
    uAnisoTime: { value: 0 },
  };
  const state = {
    preset: o.preset, color: o.color, fresnelColor: o.fresnelColor,
    enabled: true, time: 0, name: o.name,
  };
  let disposed = false;
  let report = null;

  const kit = createPatchKit({
    uniforms: U, uniformNames: ANISO_UNIFORM_NAMES, patchKey: ANISO_PATCH_KEY, shaderFlag: '__v49AnisoPatchId',
    injectVertex: injectAnisoVertex, injectFragment: injectAnisoFragment,
  });

  function applyPreset(name) {
    const p = ANISO_PRESETS[name];
    U.uAnisoParams.value.set(p.anisotropy, p.brushFreq, p.brushContrast, p.highlightStrength);
    U.uAnisoParams2.value.set(p.fresnelPower, p.fresnelStrength, p.sweepWidth, p.glintStrength);
    U.uAnisoParams3.value.set(p.sweepSpeed, p.sweepPeriod, p.metalFloor, state.enabled ? 1 : 0);
    U.uAnisoAxis.value.fromArray(p.axis);
    U.uAnisoLightDir.value.fromArray(p.lightDir);
    U.uAnisoColor.value.fromArray(hexToLinear(p.color));
    U.uAnisoFresnelColor.value.fromArray(hexToLinear(p.fresnelColor));
    state.preset = name;
    state.color = p.color;
    state.fresnelColor = p.fresnelColor;
  }
  function attach(target) {
    if (disposed || !target) return 0;
    return kit.attach(target);
  }
  function detach(target) {
    if (disposed || !target) return 0;
    return kit.detach(target);
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }
  function setPreset(name) {
    if (disposed || typeof name !== 'string' || !hasOwn(ANISO_PRESETS, name)) return state.preset;
    applyPreset(name);
    return state.preset;
  }
  function setAxis(v) {
    if (disposed) return [U.uAnisoAxis.value.x, U.uAnisoAxis.value.y, U.uAnisoAxis.value.z];
    if (!Array.isArray(v) || v.length !== 3 || !v.every(isFiniteNum)) return [U.uAnisoAxis.value.x, U.uAnisoAxis.value.y, U.uAnisoAxis.value.z];
    const l = Math.hypot(v[0], v[1], v[2]);
    if (!(l > 1e-8)) return [U.uAnisoAxis.value.x, U.uAnisoAxis.value.y, U.uAnisoAxis.value.z];
    U.uAnisoAxis.value.set(v[0] / l, v[1] / l, v[2] / l);
    return [U.uAnisoAxis.value.x, U.uAnisoAxis.value.y, U.uAnisoAxis.value.z];
  }
  function setLightDir(v) {
    if (disposed) return [U.uAnisoLightDir.value.x, U.uAnisoLightDir.value.y, U.uAnisoLightDir.value.z];
    if (!Array.isArray(v) || v.length !== 3 || !v.every(isFiniteNum)) return [U.uAnisoLightDir.value.x, U.uAnisoLightDir.value.y, U.uAnisoLightDir.value.z];
    const l = Math.hypot(v[0], v[1], v[2]);
    if (!(l > 1e-8)) return [U.uAnisoLightDir.value.x, U.uAnisoLightDir.value.y, U.uAnisoLightDir.value.z];
    U.uAnisoLightDir.value.set(v[0] / l, v[1] / l, v[2] / l);
    return [U.uAnisoLightDir.value.x, U.uAnisoLightDir.value.y, U.uAnisoLightDir.value.z];
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  const setAnisotropy = (v) => setVec4Comp(U.uAnisoParams, 0, v, ANISO_RANGES.anisotropy);
  const setBrushFreq = (v) => setVec4Comp(U.uAnisoParams, 1, v, ANISO_RANGES.brushFreq);
  const setBrushContrast = (v) => setVec4Comp(U.uAnisoParams, 2, v, ANISO_RANGES.brushContrast);
  const setHighlightStrength = (v) => setVec4Comp(U.uAnisoParams, 3, v, ANISO_RANGES.highlightStrength);
  const setFresnelPower = (v) => setVec4Comp(U.uAnisoParams2, 0, v, ANISO_RANGES.fresnelPower);
  const setFresnelStrength = (v) => setVec4Comp(U.uAnisoParams2, 1, v, ANISO_RANGES.fresnelStrength);
  const setSweepWidth = (v) => setVec4Comp(U.uAnisoParams2, 2, v, ANISO_RANGES.sweepWidth);
  const setGlintStrength = (v) => setVec4Comp(U.uAnisoParams2, 3, v, ANISO_RANGES.glintStrength);
  const setSweepSpeed = (v) => setVec4Comp(U.uAnisoParams3, 0, v, ANISO_RANGES.sweepSpeed);
  const setSweepPeriod = (v) => setVec4Comp(U.uAnisoParams3, 1, v, ANISO_RANGES.sweepPeriod);
  const setMetalFloor = (v) => setVec4Comp(U.uAnisoParams3, 2, v, ANISO_RANGES.metalFloor);
  function setColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uAnisoColor.value.fromArray(hexToLinear(hex));
    state.color = hex;
    return true;
  }
  function setFresnelColor(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uAnisoFresnelColor.value.fromArray(hexToLinear(hex));
    state.fresnelColor = hex;
    return true;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uAnisoParams3.value.w = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    state.time += clamp(dt, 0, 0.25);
    U.uAnisoTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    U.uAnisoTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset, anisotropy: U.uAnisoParams.value.x, brushFreq: U.uAnisoParams.value.y,
      brushContrast: U.uAnisoParams.value.z, highlightStrength: U.uAnisoParams.value.w,
      fresnelPower: U.uAnisoParams2.value.x, fresnelStrength: U.uAnisoParams2.value.y,
      sweepWidth: U.uAnisoParams2.value.z, glintStrength: U.uAnisoParams2.value.w,
      sweepSpeed: U.uAnisoParams3.value.x, sweepPeriod: U.uAnisoParams3.value.y, metalFloor: U.uAnisoParams3.value.z,
      axis: Object.freeze([U.uAnisoAxis.value.x, U.uAnisoAxis.value.y, U.uAnisoAxis.value.z]),
      lightDir: Object.freeze([U.uAnisoLightDir.value.x, U.uAnisoLightDir.value.y, U.uAnisoLightDir.value.z]),
      color: state.color, fresnelColor: state.fresnelColor,
      enabled: state.enabled, time: state.time, attached: kit.attachedCount, compiled: kit.compiledCount, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 0, mappedUniforms: ANISO_UNIFORM_NAMES.length,
      attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, halfFloatUsed: false,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    try { materials = kit.removeAll(); } catch (e) { errors += 1; }
    state.enabled = false;
    U.uAnisoParams3.value.w = 0;
    report = Object.freeze({ disposed: true, materials, textures: 0, drawCallsAdded: 0, halfFloatUsed: false, errors });
    return report;
  }

  return {
    kind: 'aniso_armor_metal', name: o.name, uniforms: U,
    attach, detach, createMaterial,
    setPreset, setAxis, setLightDir, setAnisotropy, setHighlightStrength, setBrushFreq, setBrushContrast,
    setFresnelPower, setFresnelStrength, setSweepSpeed, setSweepWidth, setSweepPeriod, setGlintStrength, setMetalFloor,
    setColor, setFresnelColor, setEnabled, update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② DungeonUnderGlowV49 — 던전 용암/마력 심연 바닥 반사광
   ════════════════════════════════════════════════════════════════════════ */
export const UNDERGLOW_ZONES = Object.freeze(['crypt', 'blood', 'boss']);
/** 구역 프리셋 — crypt(지하묘지 보랏빛 심연) · blood(피의 회랑 붉은 핏빛) · boss(보스 아레나 용암 주황·적색). */
export const UNDERGLOW_PRESETS = Object.freeze({
  crypt: Object.freeze({
    colorA: '#3a1e9e', colorB: '#a06cff', intensity: 1.0, height: 2.6, power: 1.8, flicker: 0.45,
    noiseScale: 0.55, waveFreq: 1.6, waveSpeed: 0.9, radius: 0,
  }),
  blood: Object.freeze({
    colorA: '#6e0a12', colorB: '#ff3b2f', intensity: 1.05, height: 2.3, power: 2.0, flicker: 0.5,
    noiseScale: 0.6, waveFreq: 1.8, waveSpeed: 1.2, radius: 0,
  }),
  boss: Object.freeze({
    colorA: '#9c2206', colorB: '#ff9636', intensity: 1.25, height: 3.0, power: 1.6, flicker: 0.6,
    noiseScale: 0.5, waveFreq: 1.4, waveSpeed: 1.5, radius: 0,
  }),
});
export const UNDERGLOW_DEFAULTS = Object.freeze(Object.assign({ zone: 'crypt', seed: 498, name: 'v49_under_glow' }, UNDERGLOW_PRESETS.crypt));
export const UNDERGLOW_RANGES = Object.freeze({
  intensity: Object.freeze([0, 4]), height: Object.freeze([0.2, 12]), power: Object.freeze([0.5, 4]), flicker: Object.freeze([0, 1]),
  noiseScale: Object.freeze([0.05, 4]), waveFreq: Object.freeze([0.2, 8]), waveSpeed: Object.freeze([0, 4]),
  radius: Object.freeze([0, 60]), seed: Object.freeze([0, 99999]),
});
const UNDERGLOW_OPTION_KEYS = Object.freeze([
  'zone', 'colorA', 'colorB', 'intensity', 'height', 'power', 'flicker', 'noiseScale', 'waveFreq', 'waveSpeed', 'radius', 'seed', 'name',
]);
export const UNDERGLOW_UNIFORM_NAMES = Object.freeze([
  'uGlowColorA', 'uGlowColorB', 'uGlowParams', 'uGlowParams2', 'uGlowMeta', 'uGlowTime',
]);

export const UNDERGLOW_SHADER_SOURCES = Object.freeze({
  vertexPars: [
    'varying vec3 v49GlowWP;',
  ].join('\n'),
  vertexMain: [
    '{',
    '  vec4 v49GlowW4 = vec4( transformed, 1.0 );',
    '  #ifdef USE_INSTANCING',
    '    v49GlowW4 = instanceMatrix * v49GlowW4;',
    '  #endif',
    '  v49GlowWP = ( modelMatrix * v49GlowW4 ).xyz;',
    '}',
  ].join('\n'),
  fragmentPars: [
    'uniform vec3 uGlowColorA;',
    'uniform vec3 uGlowColorB;',
    'uniform vec4 uGlowParams;',    // (intensity, height, power, flicker)
    'uniform vec4 uGlowParams2;',   // (noiseScale, waveFreq, waveSpeed, radius)
    'uniform vec4 uGlowMeta;',      // (seed, enabled, originX, originZ)
    'uniform float uGlowTime;',
    'varying vec3 v49GlowWP;',
    'float v49GlowHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }',
    'float v49GlowNoise( vec2 p ) {',
    '  vec2 i = floor( p );',
    '  vec2 f = fract( p );',
    '  vec2 u = f * f * ( 3.0 - 2.0 * f );',
    '  return mix( mix( v49GlowHash( i ), v49GlowHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( v49GlowHash( i + vec2( 0.0, 1.0 ) ), v49GlowHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );',
    '}',
  ].join('\n'),
  fragmentInject: [
    '{',
    '  if ( uGlowMeta.y > 0.5 ) {',
    '    float v49GH = max( uGlowParams.y, 0.01 );',
    '    float v49GY = v49GlowWP.y;',
    '    float v49GHt = clamp( 1.0 - v49GY / v49GH, 0.0, 1.0 );',
    '    float v49GR = max( uGlowParams2.w, 0.0 );',
    '    if ( v49GR > 0.001 ) {',
    '      vec2 v49GD = v49GlowWP.xz - uGlowMeta.zw;',
    '      v49GHt *= 1.0 - smoothstep( v49GR * 0.62, v49GR, length( v49GD ) );',
    '    }',
    '    if ( v49GHt > 0.0005 ) {',
    '      vec2 v49XZ = v49GlowWP.xz;',
    '      float v49GT = uGlowTime * uGlowParams2.z;',
    '      float v49GS = uGlowParams2.x;',
    '      float v49GN1 = v49GlowNoise( v49XZ * v49GS + vec2( v49GT * 0.42, v49GT * 0.31 ) + vec2( uGlowMeta.x * 0.37 ) );',
    '      float v49GN2 = v49GlowNoise( v49XZ * v49GS * 2.31 - vec2( v49GT * 0.61, v49GT * 0.47 ) + vec2( 11.7, 5.3 ) );',
    '      float v49GWave = v49GlowNoise( vec2( ( v49XZ.x - v49XZ.y ) * v49GS * 0.8 + v49GT * 0.5, v49GY * uGlowParams2.y - v49GT * 1.15 ) );',
    '      float v49GMix = clamp( v49GN1 * 0.68 + v49GWave * 0.32, 0.0, 1.0 );',
    '      vec3 v49GCol = mix( uGlowColorA, uGlowColorB, smoothstep( 0.25, 0.85, v49GMix ) );',
    '      float v49GPf = pow( clamp( v49GHt + ( v49GWave - 0.5 ) * 0.42 * v49GHt, 0.0, 1.0 ), max( uGlowParams.z, 0.1 ) );',
    '      float v49GFlick = mix( 1.0, 0.5 + 0.95 * ( v49GN1 * 0.6 + v49GN2 * 0.4 ), clamp( uGlowParams.w, 0.0, 1.0 ) );',
    '      vec3 v49GWN = inverseTransformDirection( normal, viewMatrix );',
    '      float v49GFace = 0.58 + 0.42 * ( 1.0 - abs( v49GWN.y ) );',
    '      vec3 v49GAdd = v49GCol * ( v49GPf * v49GFlick * v49GFace * uGlowParams.x * 0.95 );',
    '      gl_FragColor.rgb += v49GAdd;',
    '    }',
    '  }',
    '}',
  ].join('\n'),
  programKey: 'v49-dungeon-under-glow-1',
});
const UNDERGLOW_PATCH_KEY = 'v49_dungeon_under_glow_v1';

export function injectGlowVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectGlowVertex: 소스 문자열이 필요합니다');
  if (src.indexOf('v49GlowWP') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectGlowVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <project_vertex>') < 0) throw new Error('injectGlowVertex: #include <project_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + UNDERGLOW_SHADER_SOURCES.vertexPars);
  out = out.replace('#include <project_vertex>', '#include <project_vertex>\n' + UNDERGLOW_SHADER_SOURCES.vertexMain);
  return out;
}
export function injectGlowFragment(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectGlowFragment: 소스 문자열이 필요합니다');
  if (src.indexOf('uGlowColorA') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectGlowFragment: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <output_fragment>') < 0) throw new Error('injectGlowFragment: #include <output_fragment> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\n' + UNDERGLOW_SHADER_SOURCES.fragmentPars);
  out = out.replace('#include <output_fragment>', '#include <output_fragment>\n' + UNDERGLOW_SHADER_SOURCES.fragmentInject);
  return out;
}

export function normalizeGlowOptions(opts) {
  const label = 'normalizeGlowOptions';
  const o = assertOptionKeys(opts, UNDERGLOW_OPTION_KEYS, label);
  let zone = UNDERGLOW_DEFAULTS.zone;
  if (o.zone !== undefined) {
    if (typeof o.zone !== 'string' || UNDERGLOW_ZONES.indexOf(o.zone) < 0) throw new TypeError(label + ': zone 은 crypt|blood|boss 중 하나여야 합니다');
    zone = o.zone;
  }
  const base = UNDERGLOW_PRESETS[zone];
  const R = UNDERGLOW_RANGES;
  const pick = (k) => (o[k] === undefined ? base[k] : readNumRange(o[k], R[k], k, label));
  const intensity = pick('intensity');
  const height = pick('height');
  const power = pick('power');
  const flicker = pick('flicker');
  const noiseScale = pick('noiseScale');
  const waveFreq = pick('waveFreq');
  const waveSpeed = pick('waveSpeed');
  const radius = pick('radius');
  const seed = o.seed === undefined ? UNDERGLOW_DEFAULTS.seed : readIntRange(o.seed, R.seed, 'seed', label);
  const colorA = o.colorA === undefined ? base.colorA : readHexColor(o.colorA, 'colorA', label);
  const colorB = o.colorB === undefined ? base.colorB : readHexColor(o.colorB, 'colorB', label);
  const name = readName(o.name, UNDERGLOW_DEFAULTS.name, label);
  return Object.freeze({
    zone, colorA, colorB, intensity, height, power, flicker, noiseScale, waveFreq, waveSpeed, radius, seed, name,
  });
}

/** CPU 미러용 옵션 해석 — 누락 키는 프리셋/기본값(예외 없음). */
function glowOptsCPU(opts) {
  const s = opts && typeof opts === 'object' ? opts : {};
  const zone = typeof s.zone === 'string' && UNDERGLOW_ZONES.indexOf(s.zone) >= 0 ? s.zone : UNDERGLOW_DEFAULTS.zone;
  const base = UNDERGLOW_PRESETS[zone];
  const pick = (k) => (isFiniteNum(s[k]) ? clamp(s[k], UNDERGLOW_RANGES[k][0], UNDERGLOW_RANGES[k][1]) : base[k]);
  const hexOk = (v, fb) => (typeof v === 'string' && HEX_RE.test(v) ? v : fb);
  const colorA = hexOk(s.colorA, base.colorA);
  const colorB = hexOk(s.colorB, base.colorB);
  const origin = Array.isArray(s.origin) && s.origin.length === 2 && s.origin.every(isFiniteNum) ? [s.origin[0], s.origin[1]] : [0, 0];
  return {
    zone, colorA, colorB, colorALinear: hexToLinear(colorA), colorBLinear: hexToLinear(colorB),
    intensity: pick('intensity'), height: pick('height'), power: pick('power'), flicker: pick('flicker'),
    noiseScale: pick('noiseScale'), waveFreq: pick('waveFreq'), waveSpeed: pick('waveSpeed'), radius: pick('radius'),
    seed: isFiniteNum(s.seed) ? clamp(Math.floor(s.seed), 0, 99999) : UNDERGLOW_DEFAULTS.seed,
    origin, time: isFiniteNum(s.time) ? Math.max(0, s.time) : 0,
    enabled: s.enabled === undefined ? true : !!s.enabled,
  };
}
/** 결정론 2D 값 노이즈 [0,1] — GPU v49GlowNoise 미러(구조 동일 · 정수 해시). */
export function glowNoise2CPU(x, y, seed) {
  return valueNoise2CPU(x, y, isFiniteNum(seed) ? seed : UNDERGLOW_DEFAULTS.seed);
}
/** 바닥 반사광 합성 미러 — wp=[x,y,z] · wn=월드 노멀([x,y,z] 또는 y 성분 수) · opts(zone/overrides/time). */
export function underGlowSampleCPU(wp, wn, opts) {
  const o = glowOptsCPU(opts);
  const p = Array.isArray(wp) && wp.length === 3 ? wp : [0, 0, 0];
  const wny = Array.isArray(wn) && wn.length === 3 ? wn[1] : (isFiniteNum(wn) ? wn : 0);
  const out = { add: [0, 0, 0], heightFrac: 0, radial: 1, mixV: 0, power: 0, flick: 1, face: 1 };
  if (!o.enabled) return Object.freeze({ add: Object.freeze(out.add), heightFrac: 0, radial: 1, mixV: 0, power: 0, flick: 1, face: 1 });
  let ht = clamp(1 - p[1] / Math.max(o.height, 0.01), 0, 1);
  let radial = 1;
  if (o.radius > 0.001) {
    const d = Math.hypot(p[0] - o.origin[0], p[2] - o.origin[1]);
    radial = 1 - sstep(o.radius * 0.62, o.radius, d);
    ht *= radial;
  }
  out.heightFrac = ht;
  out.radial = radial;
  if (ht <= 0.0005) return Object.freeze({ add: Object.freeze(out.add), heightFrac: ht, radial, mixV: 0, power: 0, flick: 1, face: 1 });
  const t = o.time * o.waveSpeed;
  const sc = o.noiseScale;
  const seedA = o.seed;
  const n1 = valueNoise2CPU(p[0] * sc + t * 0.42 + o.seed * 0.37, p[2] * sc + t * 0.31, seedA);
  const n2 = valueNoise2CPU(p[0] * sc * 2.31 - t * 0.61 + 11.7, p[2] * sc * 2.31 - t * 0.47 + 5.3, seedA);
  const wave = valueNoise2CPU((p[0] - p[2]) * sc * 0.8 + t * 0.5, p[1] * o.waveFreq - t * 1.15, seedA);
  const mixV = clamp(n1 * 0.68 + wave * 0.32, 0, 1);
  const k = sstep(0.25, 0.85, mixV);
  const col = [lerp(o.colorALinear[0], o.colorBLinear[0], k), lerp(o.colorALinear[1], o.colorBLinear[1], k), lerp(o.colorALinear[2], o.colorBLinear[2], k)];
  const pf = Math.pow(clamp(ht + (wave - 0.5) * 0.42 * ht, 0, 1), Math.max(o.power, 0.1));
  const flick = lerp(1, 0.5 + 0.95 * (n1 * 0.6 + n2 * 0.4), clamp(o.flicker, 0, 1));
  const face = 0.58 + 0.42 * (1 - Math.abs(wny));
  const scale = pf * flick * face * o.intensity * 0.95;
  out.add = [col[0] * scale, col[1] * scale, col[2] * scale];
  out.mixV = mixV; out.power = pf; out.flick = flick; out.face = face;
  return Object.freeze({ add: Object.freeze(out.add), heightFrac: out.heightFrac, radial, mixV, power: pf, flick, face });
}
/** rgb + 바닥 반사광 — underGlowSampleCPU().add 가산. */
export function underGlowApplyCPU(rgb, wp, wn, opts) {
  const base = Array.isArray(rgb) && rgb.length === 3 ? rgb : [0, 0, 0];
  const s = underGlowSampleCPU(wp, wn, opts);
  return [base[0] + s.add[0], base[1] + s.add[1], base[2] + s.add[2]];
}

export function createDungeonUnderGlow(THREE, opts) {
  const label = 'darkchoco_lava_aniso_shockwave_v49.createDungeonUnderGlow';
  assertThree(THREE, ['Color', 'Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeGlowOptions(opts);
  const U = {
    uGlowColorA: { value: new THREE.Color().fromArray(hexToLinear(o.colorA)) },
    uGlowColorB: { value: new THREE.Color().fromArray(hexToLinear(o.colorB)) },
    uGlowParams: { value: new THREE.Vector4(o.intensity, o.height, o.power, o.flicker) },
    uGlowParams2: { value: new THREE.Vector4(o.noiseScale, o.waveFreq, o.waveSpeed, o.radius) },
    uGlowMeta: { value: new THREE.Vector4(o.seed, 1, 0, 0) }, // (seed, enabled, originX, originZ)
    uGlowTime: { value: 0 },
  };
  const state = {
    zone: o.zone, colorA: o.colorA, colorB: o.colorB, seed: o.seed, enabled: true, time: 0, name: o.name,
  };
  let disposed = false;
  let report = null;

  const kit = createPatchKit({
    uniforms: U, uniformNames: UNDERGLOW_UNIFORM_NAMES, patchKey: UNDERGLOW_PATCH_KEY, shaderFlag: '__v49GlowPatchId',
    injectVertex: injectGlowVertex, injectFragment: injectGlowFragment,
  });

  function applyZone(zone) {
    const p = UNDERGLOW_PRESETS[zone];
    U.uGlowColorA.value.fromArray(hexToLinear(p.colorA));
    U.uGlowColorB.value.fromArray(hexToLinear(p.colorB));
    U.uGlowParams.value.set(p.intensity, p.height, p.power, p.flicker);
    U.uGlowParams2.value.set(p.noiseScale, p.waveFreq, p.waveSpeed, p.radius);
    state.zone = zone;
    state.colorA = p.colorA;
    state.colorB = p.colorB;
  }
  function attach(target) {
    if (disposed || !target) return 0;
    return kit.attach(target);
  }
  function detach(target) {
    if (disposed || !target) return 0;
    return kit.detach(target);
  }
  function createMaterial(params) {
    if (disposed) return null;
    const p = assertMaterialParams(params, label);
    const mat = new THREE.MeshStandardMaterial(Object.assign({}, p));
    if (!kit.patchMaterial(mat)) return null;
    return mat;
  }
  function setZone(zone) {
    if (disposed || typeof zone !== 'string' || UNDERGLOW_ZONES.indexOf(zone) < 0) return state.zone;
    applyZone(zone);
    return state.zone;
  }
  function setColors(cols) {
    if (disposed || !cols || typeof cols !== 'object') return false;
    if (typeof cols.colorA === 'string' && HEX_RE.test(cols.colorA)) { U.uGlowColorA.value.fromArray(hexToLinear(cols.colorA)); state.colorA = cols.colorA; }
    if (typeof cols.colorB === 'string' && HEX_RE.test(cols.colorB)) { U.uGlowColorB.value.fromArray(hexToLinear(cols.colorB)); state.colorB = cols.colorB; }
    return true;
  }
  function setColorA(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uGlowColorA.value.fromArray(hexToLinear(hex)); state.colorA = hex; return true;
  }
  function setColorB(hex) {
    if (disposed || typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
    U.uGlowColorB.value.fromArray(hexToLinear(hex)); state.colorB = hex; return true;
  }
  function setVec4Comp(uniform, idx, v, range) {
    if (disposed || !isFiniteNum(v)) return uniform.value.getComponent(idx);
    const val = clamp(v, range[0], range[1]);
    uniform.value.setComponent(idx, val);
    return val;
  }
  const setIntensity = (v) => setVec4Comp(U.uGlowParams, 0, v, UNDERGLOW_RANGES.intensity);
  const setHeight = (v) => setVec4Comp(U.uGlowParams, 1, v, UNDERGLOW_RANGES.height);
  const setPower = (v) => setVec4Comp(U.uGlowParams, 2, v, UNDERGLOW_RANGES.power);
  const setFlicker = (v) => setVec4Comp(U.uGlowParams, 3, v, UNDERGLOW_RANGES.flicker);
  const setNoiseScale = (v) => setVec4Comp(U.uGlowParams2, 0, v, UNDERGLOW_RANGES.noiseScale);
  const setWaveFreq = (v) => setVec4Comp(U.uGlowParams2, 1, v, UNDERGLOW_RANGES.waveFreq);
  const setWaveSpeed = (v) => setVec4Comp(U.uGlowParams2, 2, v, UNDERGLOW_RANGES.waveSpeed);
  const setRadius = (v) => setVec4Comp(U.uGlowParams2, 3, v, UNDERGLOW_RANGES.radius);
  function setOrigin(x, z) {
    if (disposed) return [U.uGlowMeta.value.z, U.uGlowMeta.value.w];
    if (isFiniteNum(x)) U.uGlowMeta.value.z = clamp(x, -1000, 1000);
    if (isFiniteNum(z)) U.uGlowMeta.value.w = clamp(z, -1000, 1000);
    return [U.uGlowMeta.value.z, U.uGlowMeta.value.w];
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    U.uGlowMeta.value.y = state.enabled ? 1 : 0;
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    state.time += clamp(dt, 0, 0.25);
    U.uGlowTime.value = state.time;
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    U.uGlowTime.value = state.time;
    return state.time;
  }
  function getState() {
    return Object.freeze({
      zone: state.zone, colorA: state.colorA, colorB: state.colorB,
      intensity: U.uGlowParams.value.x, height: U.uGlowParams.value.y, power: U.uGlowParams.value.z, flicker: U.uGlowParams.value.w,
      noiseScale: U.uGlowParams2.value.x, waveFreq: U.uGlowParams2.value.y, waveSpeed: U.uGlowParams2.value.z, radius: U.uGlowParams2.value.w,
      origin: Object.freeze([U.uGlowMeta.value.z, U.uGlowMeta.value.w]), seed: U.uGlowMeta.value.x,
      enabled: state.enabled, time: state.time, attached: kit.attachedCount, compiled: kit.compiledCount, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, textures: 0, lightsAdded: 0, mappedUniforms: UNDERGLOW_UNIFORM_NAMES.length,
      attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, halfFloatUsed: false,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let materials = 0; let errors = 0;
    try { materials = kit.removeAll(); } catch (e) { errors += 1; }
    state.enabled = false;
    U.uGlowMeta.value.y = 0;
    report = Object.freeze({ disposed: true, materials, textures: 0, lightsRemoved: 0, drawCallsAdded: 0, halfFloatUsed: false, errors });
    return report;
  }

  return {
    kind: 'dungeon_under_glow', name: o.name, uniforms: U,
    attach, detach, createMaterial,
    setZone, setColors, setColorA, setColorB, setIntensity, setHeight, setPower, setFlicker, setNoiseScale, setWaveFreq,
    setWaveSpeed, setRadius, setOrigin, setEnabled, update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ ShockwaveDustV49 — 3D 쇼크웨이브 링 & 착지/돌진 먼지 파동 (1드로우콜)
   ════════════════════════════════════════════════════════════════════════ */
export const SHOCKWAVE_KINDS = Object.freeze(['slam', 'land', 'dash']);
export const SHOCKWAVE_RING_TUBE = 0.055;
export const SHOCKWAVE_RING_SEGMENTS = Object.freeze({ tubular: 40, radial: 5 });
/** 파동 프리셋 — slam(보스 내려찍기) · land(영웅 점프 착지) · dash(대시/돌진). */
export const SHOCKWAVE_PRESETS = Object.freeze({
  slam: Object.freeze({
    radius: 3.4, duration: 0.72, rings: 3, ringStagger: 0.075, ringHeight: 2.35, ringAlpha: 1.0,
    ringColor: '#ff8a36', ringColor2: '#ffd08a',
    puffs: 18, puffLife: 0.86, puffSizeMin: 0.34, puffSizeMax: 0.62, puffReachMin: 0.5, puffReachMax: 0.98,
    puffRiseMin: 0.12, puffRiseMax: 0.52, puffAlpha: 0.62, puffColor: '#a68a70',
  }),
  land: Object.freeze({
    radius: 2.0, duration: 0.5, rings: 2, ringStagger: 0.055, ringHeight: 1.9, ringAlpha: 0.9,
    ringColor: '#e9dcc0', ringColor2: '#fff3d8',
    puffs: 10, puffLife: 0.62, puffSizeMin: 0.2, puffSizeMax: 0.36, puffReachMin: 0.48, puffReachMax: 0.95,
    puffRiseMin: 0.08, puffRiseMax: 0.3, puffAlpha: 0.5, puffColor: '#cfc4b0',
  }),
  dash: Object.freeze({
    radius: 1.35, duration: 0.36, rings: 1, ringStagger: 0.05, ringHeight: 1.5, ringAlpha: 0.8,
    ringColor: '#cfe0f2', ringColor2: '#f2f8ff',
    puffs: 8, puffLife: 0.46, puffSizeMin: 0.14, puffSizeMax: 0.26, puffReachMin: 0.42, puffReachMax: 0.92,
    puffRiseMin: 0.05, puffRiseMax: 0.2, puffAlpha: 0.42, puffColor: '#b4bcc6',
  }),
});
export const SHOCKWAVE_DEFAULTS = Object.freeze({ capacity: 96, seed: 498, opacity: 1, name: 'v49_shockwave_dust' });
export const SHOCKWAVE_RANGES = Object.freeze({
  capacity: Object.freeze([16, 256]), seed: Object.freeze([0, 99999]), opacity: Object.freeze([0, 2]),
});
const SHOCKWAVE_OPTION_KEYS = Object.freeze(['capacity', 'seed', 'opacity', 'parent', 'name']);
const SHOCKWAVE_EMIT_KEYS = Object.freeze(['x', 'z', 'radius', 'scale', 'angle', 'strength', 'seed']);
export const SHOCKWAVE_UNIFORM_NAMES = Object.freeze(['uSwOpacity']);

export const SHOCKWAVE_VERTEX_SHADER = [
  'attribute float aKind;',
  'attribute float aPart;',
  'attribute vec3 aSeed;',
  'attribute float aAlpha;',
  'attribute vec3 aTint;',
  'varying float v49SwKind;',
  'varying float v49SwAlpha;',
  'varying float v49SwSeed;',
  'varying vec3 v49SwTint;',
  'varying vec3 v49SwNormal;',
  'varying vec3 v49SwView;',
  'void main() {',
  '  float v49Mismatch = ( aKind < 0.5 && aPart > 0.5 ) || ( aKind > 0.5 && aPart < 0.5 ) ? 1.0 : 0.0;',
  '  vec3 v49Pos = position;',
  '  if ( aKind > 0.5 && aPart > 0.5 ) {',
  '    float v49S = aSeed.x;',
  '    float v49Wob = 1.0 + 0.17 * sin( v49Pos.x * 4.3 + v49S * 6.2831853 ) * sin( v49Pos.y * 3.9 + v49S * 3.7 ) + 0.11 * sin( v49Pos.z * 5.1 + v49S * 9.17 );',
  '    v49Pos *= v49Wob;',
  '  }',
  '  vec4 v49Mv = vec4( v49Pos, 1.0 );',
  '  vec3 v49Nrm = normal;',
  '  #ifdef USE_INSTANCING',
  '    v49Mv = instanceMatrix * v49Mv;',
  '    v49Nrm = mat3( instanceMatrix ) * v49Nrm;',
  '  #endif',
  '  v49Mv = modelViewMatrix * v49Mv;',
  '  v49SwNormal = normalize( normalMatrix * v49Nrm );',
  '  v49SwView = -v49Mv.xyz;',
  '  v49SwKind = aKind;',
  '  v49SwAlpha = aAlpha;',
  '  v49SwSeed = aSeed.y;',
  '  v49SwTint = aTint;',
  '  if ( v49Mismatch > 0.5 || aAlpha < 0.002 ) {',
  '    gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );',
  '    return;',
  '  }',
  '  gl_Position = projectionMatrix * v49Mv;',
  '}',
].join('\n');

export const SHOCKWAVE_FRAGMENT_SHADER = [
  'uniform float uSwOpacity;',
  'varying float v49SwKind;',
  'varying float v49SwAlpha;',
  'varying float v49SwSeed;',
  'varying vec3 v49SwTint;',
  'varying vec3 v49SwNormal;',
  'varying vec3 v49SwView;',
  'void main() {',
  '  float v49Alpha = clamp( v49SwAlpha * uSwOpacity, 0.0, 1.0 );',
  '  if ( v49Alpha < 0.004 ) discard;',
  '  vec3 v49N = normalize( v49SwNormal );',
  '  vec3 v49V = normalize( v49SwView );',
  '  float v49Ndv = abs( dot( v49N, v49V ) );',
  '  vec3 v49Col = v49SwTint;',
  '  if ( v49SwKind < 0.5 ) {',
  '    float v49Rim = pow( 1.0 - v49Ndv, 1.5 );',
  '    v49Col = v49Col * ( 0.72 + 0.6 * v49Rim ) + vec3( 0.16, 0.08, 0.03 ) * v49Rim;',
  '    v49Alpha = clamp( v49Alpha * ( 0.82 + 0.3 * v49Rim ), 0.0, 1.0 );',
  '  } else {',
  '    float v49Soft = smoothstep( 0.04, 0.86, v49Ndv );',
  '    v49Alpha *= mix( 0.28, 0.88, v49Soft );',
  '    float v49Up = clamp( dot( v49N, normalize( vec3( 0.25, 0.9, 0.35 ) ) ), -1.0, 1.0 );',
  '    v49Col *= 0.62 + 0.32 * v49Up + 0.14 * v49SwSeed;',
  '  }',
  '  gl_FragColor = vec4( v49Col, v49Alpha );',
  '}',
].join('\n');

export const SHOCKWAVE_SHADER_SOURCES = Object.freeze({
  vertex: SHOCKWAVE_VERTEX_SHADER,
  fragment: SHOCKWAVE_FRAGMENT_SHADER,
  kinds: SHOCKWAVE_KINDS,
  uniformNames: SHOCKWAVE_UNIFORM_NAMES,
  blending: 'normal-transparent',
});

export function normalizeShockwaveOptions(opts) {
  const label = 'normalizeShockwaveOptions';
  const o = assertOptionKeys(opts, SHOCKWAVE_OPTION_KEYS, label);
  const R = SHOCKWAVE_RANGES;
  const capacity = o.capacity === undefined ? SHOCKWAVE_DEFAULTS.capacity : readIntRange(o.capacity, R.capacity, 'capacity', label);
  const seed = o.seed === undefined ? SHOCKWAVE_DEFAULTS.seed : readIntRange(o.seed, R.seed, 'seed', label);
  const opacity = o.opacity === undefined ? SHOCKWAVE_DEFAULTS.opacity : readNumRange(o.opacity, R.opacity, 'opacity', label);
  const parent = o.parent === undefined ? null : o.parent;
  if (parent !== null && (typeof parent !== 'object' || typeof parent.add !== 'function')) throw new TypeError(label + ': parent 는 Object3D여야 합니다');
  const name = readName(o.name, SHOCKWAVE_DEFAULTS.name, label);
  return Object.freeze({ capacity, seed, opacity, parent, name });
}

/** emit 입력 검증(런타임 — 무효는 null, 유효 숫자는 클램프). 반환: 동결된 정규화 입력 또는 null. */
export function validateShockwaveEmit(kind, opts) {
  if (typeof kind !== 'string' || SHOCKWAVE_KINDS.indexOf(kind) < 0) return null;
  if (opts === undefined || opts === null || !isPlainObject(opts)) return null;
  for (const k of Object.keys(opts)) if (SHOCKWAVE_EMIT_KEYS.indexOf(k) < 0) { /* 알 수 없는 키는 무시 */ }
  const x = opts.x;
  const z = opts.z;
  if (!isFiniteNum(x) || !isFiniteNum(z)) return null;
  if (!isFiniteNum(x) || Math.abs(x) > 1000 || !isFiniteNum(z) || Math.abs(z) > 1000) return null;
  const radius = isFiniteNum(opts.radius) ? clamp(opts.radius, 0.3, 12) : null;
  const scale = isFiniteNum(opts.scale) ? clamp(opts.scale, 0.25, 4) : 1;
  const angle = isFiniteNum(opts.angle) ? opts.angle : 0;
  const strength = isFiniteNum(opts.strength) ? clamp(opts.strength, 0, 2) : 1;
  const seed = isFiniteNum(opts.seed) ? clamp(Math.floor(opts.seed), 0, 99999) : null;
  return Object.freeze({ kind, x, z, radius, scale, angle, strength, seed });
}

/** 링 자세 미러 — t∈[0,1]. easeOutCubic 확산 · 높이 감쇠 · 알파 소멸. */
export function shockwaveRingPoseCPU(t, wave) {
  const tt = clamp(isFiniteNum(t) ? t : 0, 0, 1);
  const e = 1 - Math.pow(1 - tt, 3);
  const ringHeight = wave && isFiniteNum(wave.ringHeight) ? wave.ringHeight : 2.0;
  const radiusFrac = 0.14 + 0.86 * e;
  const heightScale = ringHeight * (1 - 0.55 * tt);
  const alpha = sstep(0, 0.08, tt) * Math.pow(1 - tt, 1.2);
  const lift = 0.06 * (1 - e);
  return Object.freeze({ t: tt, radiusFrac, heightScale, alpha, lift });
}
/** 퍼프 자세 미러 — t∈[0,1]. easeOutQuad 방사 확산 · 부풀기 · 상승 · 알파 소멸. */
export function shockwavePuffPoseCPU(t, puff) {
  const tt = clamp(isFiniteNum(t) ? t : 0, 0, 1);
  const e = 1 - Math.pow(1 - tt, 2.2);
  const grow = 0.35 + 0.65 * Math.min(1, tt * 2.2);
  const swell = 1 + 0.25 * tt;
  const scaleFrac = grow * swell;
  const alpha = Math.min(1, tt / 0.12) * Math.pow(1 - tt, 1.6);
  const riseFrac = Math.pow(tt, 0.8);
  const spinRate = puff && isFiniteNum(puff.spinRate) ? puff.spinRate : 1;
  return Object.freeze({ t: tt, radialFrac: e, scaleFrac, alpha, riseFrac, spin: spinRate * tt });
}

export function createShockwaveDust(THREE, opts) {
  const label = 'darkchoco_lava_aniso_shockwave_v49.createShockwaveDust';
  assertThree(THREE, ['InstancedMesh', 'TorusGeometry', 'IcosahedronGeometry', 'BufferGeometry', 'BufferAttribute', 'InstancedBufferAttribute',
    'ShaderMaterial', 'Object3D', 'Vector3', 'Color', 'NormalBlending', 'DynamicDrawUsage'], label);
  const o = normalizeShockwaveOptions(opts);
  const capacity = o.capacity;

  // ── 단일 지오메트리: 링 토러스(aPart=0) + 퍼프 구면(aPart=1) ──
  const torus = new THREE.TorusGeometry(1, SHOCKWAVE_RING_TUBE, SHOCKWAVE_RING_SEGMENTS.radial, SHOCKWAVE_RING_SEGMENTS.tubular);
  torus.rotateX(-Math.PI / 2);
  const ringGeo = torus.index ? torus.toNonIndexed() : torus;
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const ringPos = ringGeo.getAttribute('position');
  const ringNor = ringGeo.getAttribute('normal');
  const puffPos = ico.getAttribute('position');
  const puffNor = ico.getAttribute('normal');
  const ringVerts = ringPos.count;
  const puffVerts = puffPos.count;
  const totalVerts = ringVerts + puffVerts;
  const gPos = new Float32Array(totalVerts * 3);
  const gNor = new Float32Array(totalVerts * 3);
  const gPart = new Float32Array(totalVerts);
  for (let i = 0; i < ringVerts * 3; i += 1) { gPos[i] = ringPos.array[i]; gNor[i] = ringNor.array[i]; }
  for (let i = 0; i < puffVerts * 3; i += 1) { gPos[ringVerts * 3 + i] = puffPos.array[i]; gNor[ringVerts * 3 + i] = puffNor.array[i]; }
  for (let i = 0; i < totalVerts; i += 1) gPart[i] = i < ringVerts ? 0 : 1;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(gNor, 3));
  geometry.setAttribute('aPart', new THREE.BufferAttribute(gPart, 1));
  geometry.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  geometry.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  geometry.computeBoundingSphere();
  geometry.name = o.name + '_geo';
  try { torus.dispose(); } catch (e) { /* noop */ }
  if (ringGeo !== torus) { try { ringGeo.dispose(); } catch (e) { /* noop */ } }
  try { ico.dispose(); } catch (e) { /* noop */ }

  const aKind = geometry.getAttribute('aKind');
  const aSeed = geometry.getAttribute('aSeed');
  const aAlpha = geometry.getAttribute('aAlpha');
  const aTint = geometry.getAttribute('aTint');
  for (const a of [aKind, aSeed, aAlpha, aTint]) {
    if (typeof a.setUsage === 'function') a.setUsage(THREE.DynamicDrawUsage);
  }

  const U = { uSwOpacity: { value: o.opacity } };
  const material = new THREE.ShaderMaterial({
    name: o.name + '_mat',
    uniforms: U,
    vertexShader: SHOCKWAVE_VERTEX_SHADER,
    fragmentShader: SHOCKWAVE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = o.name + '_mesh';
  if (mesh.instanceMatrix && typeof mesh.instanceMatrix.setUsage === 'function') mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.count = 0;
  mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  if (o.parent && typeof o.parent.add === 'function') o.parent.add(mesh);

  const dummy = new THREE.Object3D();
  const slots = [];
  for (let i = 0; i < capacity; i += 1) {
    slots.push({
      active: false, kind: 0, waveId: 0, start: 0, delay: 0, life: 1, x: 0, z: 0,
      radius: 1, ringHeight: 2, alpha0: 1, seed: 0,
      angle: 0, reach: 1, size: 0.3, rise: 0.2, spin: 0, spinRate: 0, tint: [1, 1, 1],
    });
  }
  const state = {
    time: 0, enabled: true, waveSeq: 0, emitted: 0, activeWaves: 0,
    activeRings: 0, activePuffs: 0, activeInstances: 0, name: o.name,
  };
  let disposed = false;
  let report = null;
  const waveList = [];

  function deactivate(s) {
    s.active = false;
  }
  function applyPose() {
    let k = 0;
    let rings = 0;
    let puffs = 0;
    if (state.enabled) {
      for (let i = 0; i < capacity; i += 1) {
        const s = slots[i];
        if (!s.active) continue;
        const age = state.time - s.start - s.delay;
        if (age >= s.life) { deactivate(s); continue; }
        if (age < 0) continue;
        const t = clamp(age / s.life, 0, 1);
        let px; let py; let pz; let sx; let sy; let sz; let rotY = 0; let rotX = 0; let rotZ = 0; let alpha;
        if (s.kind === 0) {
          const pose = shockwaveRingPoseCPU(t, s);
          const rad = s.radius * pose.radiusFrac;
          const hgt = pose.heightScale;
          const tubeY = SHOCKWAVE_RING_TUBE * rad * hgt;
          px = s.x; pz = s.z; py = tubeY * 0.78 + pose.lift;
          sx = rad; sy = rad * hgt; sz = rad;
          alpha = s.alpha0 * pose.alpha;
        } else {
          const pose = shockwavePuffPoseCPU(t, s);
          const radial = s.reach * pose.radialFrac;
          px = s.x + Math.cos(s.angle) * radial;
          pz = s.z + Math.sin(s.angle) * radial;
          const sc = s.size * pose.scaleFrac;
          sx = sc; sy = sc * 0.86; sz = sc;
          py = 0.06 + s.rise * pose.riseFrac + sc * 0.55;
          rotY = s.spin + pose.spin;
          rotX = s.seed * 0.8;
          rotZ = s.seed * 1.7;
          alpha = s.alpha0 * pose.alpha;
        }
        if (alpha < 0.002) continue;
        dummy.position.set(px, py, pz);
        dummy.rotation.set(rotX, rotY, rotZ);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(k, dummy.matrix);
        aKind.array[k] = s.kind;
        aSeed.array[k * 3] = s.seed;
        aSeed.array[k * 3 + 1] = s.seed;
        aSeed.array[k * 3 + 2] = t;
        aAlpha.array[k] = alpha;
        aTint.array[k * 3] = s.tint[0];
        aTint.array[k * 3 + 1] = s.tint[1];
        aTint.array[k * 3 + 2] = s.tint[2];
        k += 1;
        if (s.kind === 0) rings += 1; else puffs += 1;
      }
    }
    state.activeInstances = k;
    state.activeRings = rings;
    state.activePuffs = puffs;
    mesh.count = k;
    mesh.visible = k > 0;
    if (k > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      aKind.needsUpdate = true;
      aSeed.needsUpdate = true;
      aAlpha.needsUpdate = true;
      aTint.needsUpdate = true;
    }
    while (waveList.length && state.time - waveList[0].start > waveList[0].end + 0.0001) waveList.shift();
    state.activeWaves = waveList.length;
  }

  function emit(kind, emitOpts) {
    if (disposed || !state.enabled) return null;
    const v = validateShockwaveEmit(kind, emitOpts);
    if (!v) return null;
    const P = SHOCKWAVE_PRESETS[v.kind];
    const radius = v.radius !== null ? v.radius : P.radius * v.scale;
    const sizeScale = radius / P.radius;
    const nRings = P.rings;
    const nPuffs = P.puffs;
    if (nRings + nPuffs > capacity) return null;
    const free = [];
    for (let i = 0; i < capacity && free.length < nRings + nPuffs; i += 1) if (!slots[i].active) free.push(i);
    if (free.length < nRings + nPuffs) return null;
    const waveId = ++state.waveSeq;
    const seedBase = (v.seed !== null ? v.seed : (o.seed + waveId * 131)) | 0;
    const start = state.time;
    const dur = P.duration * clamp(0.62 + 0.38 * sizeScale, 0.55, 1.9);
    let fi = 0;
    for (let r = 0; r < nRings; r += 1) {
      const s = slots[free[fi++]];
      const hex = r % 2 === 0 ? P.ringColor : P.ringColor2;
      const k = r === 0 ? 1 : 0.72 - 0.12 * r;
      s.active = true; s.kind = 0; s.waveId = waveId; s.start = start;
      s.delay = r * P.ringStagger; s.life = dur * (1 - 0.08 * r);
      s.x = v.x; s.z = v.z;
      s.radius = radius * (1 - 0.14 * r);
      s.ringHeight = P.ringHeight * (1 - 0.15 * r);
      s.alpha0 = clamp(P.ringAlpha * k * v.strength, 0, 1);
      s.seed = hash2i(seedBase, r * 17 + 3, 5);
      s.tint = hexToLinear(hex);
    }
    const puffTint = hexToLinear(P.puffColor);
    for (let i = 0; i < nPuffs; i += 1) {
      const s = slots[free[fi++]];
      const h1 = hash2i(seedBase, i * 7 + 1, 31);
      const h2 = hash2i(seedBase, i * 7 + 2, 47);
      const h3 = hash2i(seedBase, i * 7 + 3, 59);
      const h4 = hash2i(seedBase, i * 7 + 4, 71);
      const h5 = hash2i(seedBase, i * 7 + 5, 83);
      s.active = true; s.kind = 1; s.waveId = waveId; s.start = start;
      s.delay = h5 * 0.045;
      s.life = P.puffLife * (dur / P.duration) * (0.78 + 0.44 * h5);
      s.x = v.x; s.z = v.z;
      s.angle = v.angle + (i / nPuffs) * TAU + (h1 - 0.5) * (TAU / nPuffs) * 0.85;
      s.reach = radius * lerp(P.puffReachMin, P.puffReachMax, h2);
      s.size = sizeScale * lerp(P.puffSizeMin, P.puffSizeMax, h3);
      s.rise = lerp(P.puffRiseMin, P.puffRiseMax, h4) * sizeScale;
      s.alpha0 = clamp(P.puffAlpha * v.strength * (0.75 + 0.35 * h1), 0, 1);
      s.seed = h2;
      s.spin = h3 * TAU;
      s.spinRate = (h4 - 0.5) * 1.6;
      s.tint = puffTint;
      s.radius = 0;
    }
    state.emitted += 1;
    waveList.push({ id: waveId, kind: v.kind, start, end: dur + 0.05 });
    applyPose();
    return Object.freeze({
      id: waveId, kind: v.kind, x: v.x, z: v.z, radius, duration: dur,
      rings: nRings, puffs: nPuffs, start, seed: seedBase,
    });
  }
  function clear() {
    if (disposed) return 0;
    let cleared = 0;
    for (const s of slots) if (s.active) { s.active = false; cleared += 1; }
    waveList.length = 0;
    applyPose();
    return cleared;
  }
  function setOpacity(v) {
    if (disposed || !isFiniteNum(v)) return U.uSwOpacity.value;
    U.uSwOpacity.value = clamp(v, SHOCKWAVE_RANGES.opacity[0], SHOCKWAVE_RANGES.opacity[1]);
    return U.uSwOpacity.value;
  }
  function setEnabled(flag) {
    if (disposed) return state.enabled;
    state.enabled = !!flag;
    applyPose();
    return state.enabled;
  }
  function update(dt) {
    if (disposed || !isFiniteNum(dt)) return state.time;
    state.time += clamp(dt, 0, 0.25);
    applyPose();
    return state.time;
  }
  function seek(t) {
    if (disposed || !isFiniteNum(t)) return state.time;
    state.time = Math.max(0, t);
    applyPose();
    return state.time;
  }
  function getState() {
    return Object.freeze({
      time: state.time, enabled: state.enabled, capacity, opacity: U.uSwOpacity.value,
      activeInstances: state.activeInstances, activeRings: state.activeRings, activePuffs: state.activePuffs,
      activeWaves: state.activeWaves, waveSeq: state.waveSeq, emitted: state.emitted,
      geometryVerts: totalVerts, ringVerts, puffVerts, disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: state.enabled && state.activeInstances > 0 ? 1 : 0, textures: 0, geometries: 1, materials: 1,
      instances: capacity, activeInstances: state.activeInstances, activeRings: state.activeRings, activePuffs: state.activePuffs,
      waves: state.activeWaves, geometryVerts: totalVerts,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let geometries = 0; let materials = 0; let removedFromParent = 0; let errors = 0;
    try { if (geometry && typeof geometry.dispose === 'function') { geometry.dispose(); geometries += 1; } } catch (e) { errors += 1; }
    try { if (material && typeof material.dispose === 'function') { material.dispose(); materials += 1; } } catch (e) { errors += 1; }
    try { if (typeof mesh.dispose === 'function') mesh.dispose(); } catch (e) { errors += 1; }
    try {
      if (mesh.parent && typeof mesh.parent.remove === 'function') { mesh.parent.remove(mesh); removedFromParent = 1; }
    } catch (e) { errors += 1; }
    for (const s of slots) s.active = false;
    waveList.length = 0;
    state.enabled = false;
    state.activeInstances = 0; state.activeRings = 0; state.activePuffs = 0; state.activeWaves = 0;
    mesh.count = 0; mesh.visible = false;
    report = Object.freeze({ disposed: true, geometries, materials, textures: 0, removedFromParent, errors });
    return report;
  }

  return {
    kind: 'shockwave_dust', name: o.name, mesh, material, geometry, uniforms: U,
    attributes: { aKind, aSeed, aAlpha, aTint },
    emit, trigger: emit, clear, setOpacity, setEnabled, update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 export
   ════════════════════════════════════════════════════════════════════════ */
export const AnisoArmorMetalV49 = Object.freeze({
  id: 'AnisoArmorMetalV49', create: createAnisoArmorMetal, defaults: ANISO_DEFAULTS, ranges: ANISO_RANGES,
  presets: ANISO_PRESETS, shaderSources: ANISO_SHADER_SOURCES, uniformNames: ANISO_UNIFORM_NAMES,
  programKey: ANISO_SHADER_SOURCES.programKey,
});
export const DungeonUnderGlowV49 = Object.freeze({
  id: 'DungeonUnderGlowV49', create: createDungeonUnderGlow, defaults: UNDERGLOW_DEFAULTS, ranges: UNDERGLOW_RANGES,
  zones: UNDERGLOW_ZONES, presets: UNDERGLOW_PRESETS, shaderSources: UNDERGLOW_SHADER_SOURCES,
  uniformNames: UNDERGLOW_UNIFORM_NAMES, programKey: UNDERGLOW_SHADER_SOURCES.programKey,
});
export const ShockwaveDustV49 = Object.freeze({
  id: 'ShockwaveDustV49', create: createShockwaveDust, defaults: SHOCKWAVE_DEFAULTS, ranges: SHOCKWAVE_RANGES,
  kinds: SHOCKWAVE_KINDS, presets: SHOCKWAVE_PRESETS, shaderSources: SHOCKWAVE_SHADER_SOURCES,
  uniformNames: SHOCKWAVE_UNIFORM_NAMES, ringTube: SHOCKWAVE_RING_TUBE,
});

export default {
  MODULE_ID, MODULE_VERSION,
  ANISO_PRESETS, ANISO_DEFAULTS, ANISO_RANGES, ANISO_UNIFORM_NAMES, ANISO_SHADER_SOURCES,
  injectAnisoVertex, injectAnisoFragment, normalizeAnisoOptions, anisoStreakCPU, anisoGlintCPU, anisoSampleCPU, anisoApplyCPU,
  createAnisoArmorMetal, AnisoArmorMetalV49,
  UNDERGLOW_ZONES, UNDERGLOW_PRESETS, UNDERGLOW_DEFAULTS, UNDERGLOW_RANGES, UNDERGLOW_UNIFORM_NAMES, UNDERGLOW_SHADER_SOURCES,
  injectGlowVertex, injectGlowFragment, normalizeGlowOptions, glowNoise2CPU, underGlowSampleCPU, underGlowApplyCPU,
  createDungeonUnderGlow, DungeonUnderGlowV49,
  SHOCKWAVE_KINDS, SHOCKWAVE_PRESETS, SHOCKWAVE_DEFAULTS, SHOCKWAVE_RANGES, SHOCKWAVE_UNIFORM_NAMES,
  SHOCKWAVE_VERTEX_SHADER, SHOCKWAVE_FRAGMENT_SHADER, SHOCKWAVE_SHADER_SOURCES, SHOCKWAVE_RING_TUBE,
  normalizeShockwaveOptions, validateShockwaveEmit, shockwaveRingPoseCPU, shockwavePuffPoseCPU,
  createShockwaveDust, ShockwaveDustV49,
};
