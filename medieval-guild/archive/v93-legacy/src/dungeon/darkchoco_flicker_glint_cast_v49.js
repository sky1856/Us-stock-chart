// darkchoco_flicker_glint_cast_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.14 (차기 16탄)
//   「던전 불빛 유기적 3옥타브 플리커 · 전설 장비/보석 1드로우콜 스펙큘러 글린트 · 보스/영웅 시전 진행 게이지 링」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~15탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · RenderTarget 0 · Math.random 없음 · DOM 없음 · 결정론.
//  · ① 은 장면에 새 라이트·메시를 만들지 않는 순수 디렉터 — 넘겨받은 라이트/발광 머티리얼을 제자리 갱신(드로우콜 0 · 라이트 0).
//  · ② 는 MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치(드로우콜 추가 0 · 지오메트리 0 · 텍스처 0MB).
//  · ③ 은 ShaderMaterial 1드로우콜 시전 진행 게이지 링(PlaneGeometry 1×1 XZ · 매니저당 공유 지오메트리 1개).
//
//  ■ ① TorchCandleFlickerV49 — createTorchFlicker(THREE, opts) — 던전 횃불·성소 촛대·모닥불 3옥타브 사인 플리커 디렉터
//    · 3옥타브 사인 합성: 서로 비공약 주파수 1 · 2.37 · 4.13 배율에 진폭 0.55/0.30/0.15(위상은 seed·옥타브별 고정 상수)인
//      결정론적 파형 flickerOctaveCPU(t, freq, seed) ∈ [-1, 1]. Math.random 없음 · 시간 clock 은 외부 update(dt≤0.25) 로만 흐른다.
//    · 대상(attach):
//        - 라이트(PointLight/SpotLight 등 isLight · intensity 수치) : intensity = 최초값 × intensityMul × weight,
//          color 는 선형 공간에서 warmColor 쪽으로 colorMix 만큼 보간(색온도), position 은 미세 3축 떨림(jx·jy·jz).
//        - 발광 머티리얼(isMaterial · emissiveIntensity · emissive) : emissiveIntensity = 최초값 × intensityMul × weight,
//          emissive 색도 같은 colorMix 로 따뜻하게 이동. Object3D/Group/배열을 주면 내부 라이트·발광 머티리얼을 전부 수집.
//      attach(target, { weight?, seedOffset? }) — 대상별 가중치·위상 오프셋. detach(target) 는 최초값으로 원복.
//    · 샘플(CPU 미러 flickerSampleCPU(t, opt, seed)):
//        wave = flickerOctaveCPU(t, speed, seed) · intensityMul = clamp(1 + depth·wave·strength, 0, 4)
//        colorWave = flickerOctaveCPU(t + 0.37, speed×1.13, seed + 3.1) · colorMix = (0.5+0.5·colorWave)·colorTempDepth
//        jx/jy/jz = jitter · flickerOctaveCPU(t + offset, speed×{1.31,1.73,1.07}, seed + {11.3,17.9,23.7}).
//    · 프리셋 3종: torch(횃불 · speed 1.6 · depth 0.20 · colorTempDepth 0.16 · jitter 0.012) ·
//      candle(촛대 · 0.85 · 0.11 · 0.10 · 0.004) · campfire(모닥불 · 1.15 · 0.28 · 0.22 · 0.020).
//    · 옵션(fail-closed · 9종): preset · speed · depth · colorTempDepth · jitter · strength · seed · warmColor · name.
//      불변식: speed 0.1~5 · depth 0~0.7 · colorTempDepth 0~0.5 · jitter 0~0.08 · strength 0~2.
//    · 런타임: attach · detach · update(dt≤0.25) · seek(t) · setPreset · setSpeed · setDepth · setColorTempDepth ·
//      setJitter · setStrength · setWarmColor · setEnabled · getState · getStats · stats · dispose(멱등·최초값 원복).
//    · 순수 함수: normalizeTorchFlickerOptions · flickerOctaveCPU · flickerSampleCPU · FLICKER_OCTAVES.
//
//  ■ ② HeroArmorGemGlintV49 — createGemArmorGlint(THREE, opts) — 전설 무기·갑주 금장·반지 보석·캐릭터 눈빛 1드로우콜 글린트
//    · MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치(재질 복제 0 · 드로우콜 0 · 지오메트리 0 · 텍스처 0MB).
//    · 버텍스: `#include <common>` 뒤 varying vec3 v49GlintPos, `#include <begin_vertex>` 뒤 v49GlintPos = position.
//    · 프래그먼트: `#include <common>` 뒤 uniform 5(uGlintTime · uGlintA · uGlintB · uGlintC · uGlintColor) + 해시,
//      `#include <emissivemap_fragment>` 뒤 시선 각도(ndv = dot(normal, view))에 따라 스쳐가는 밴드(Sheen) +
//      객체 공간 미세 격자 해시 반짝임(Sparkle)을 totalEmissiveRadiance 에 가산(뭉툭한 글로우·exp( 없음 · 절제된 톤).
//        sweepCenter = clamp(0.72 + sweepDepth·sin(time·sweepSpeed + seed·1.91), 0.05, 0.98)  (armor 0.44~0.98 — 정면 ndv≈1 직전까지)
//        band = pow(1 − smoothstep(0, sweepWidth, |ndv − sweepCenter|), glintPower)
//        sheen = band·(0.35 + 0.65·ndv) · sparkle = step(1−sparkleDensity, hash(cell)) · twinkle · band · dot (셀 중앙 점 감쇠 1−smoothstep(0.18,0.46,|fract(pos·scale)−0.5|))
//        amt = (sheen + sparkle·0.8) · glintIntensity · enabled → totalEmissiveRadiance += uGlintColor.rgb · amt.
//      카메라가 움직이면 ndv 가 표면마다 달라져 밴드가 표면을 스쳐 지나가고, 시간이 흐르면 밴드 중심이 미세하게 오간다.
//    · 훅 체이닝 · 이전 onBeforeCompile/customProgramCacheKey 보존 · detach/dispose 원복 · Basic 등 스킵.
//    · 프리셋 3종: armor(갑주 금장 · #ffe2a0 · intensity 0.50 · power 2.6) · gem(반지 보석 · #9fe8ff · 0.85 · 3.4) ·
//      eye(캐릭터 눈빛 · #fff0c8 · 0.95 · 4.2).
//    · 옵션(fail-closed · 12종): preset · glintPower · glintIntensity · glintColor · sweepWidth · sweepSpeed · sweepDepth ·
//      sparkleScale · sparkleDensity · sparkleSpeed · seed · name.
//      불변식: glintPower 0.5~8 · glintIntensity 0~2 · sweepWidth 0.02~0.6 · sweepSpeed 0~4 · sweepDepth 0~0.45 ·
//      sparkleScale 1~80 · sparkleDensity 0~0.9 · sparkleSpeed 0~20.
//    · uniform 5: uGlintTime · uGlintA(glintPower, glintIntensity, enabled, sweepSpeed) ·
//      uGlintB(sweepWidth, sweepDepth, sparkleScale, sparkleDensity) · uGlintC(sparkleSpeed, seed, 0, 0) · uGlintColor(linear rgb, 1).
//      캐시 키 v49_gem_armor_glint_v1 · programKey v49-gem-armor-glint-1.
//    · 런타임: attach · detach · setPreset · setGlintPower · setGlintIntensity · setGlintColor · setSweepWidth · setSweepSpeed ·
//      setSweepDepth · setSparkleScale · setSparkleDensity · setSparkleSpeed · setEnabled · update(dt≤0.25) · seek(t) ·
//      getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeGemGlintOptions · injectGlintVertex · injectGlintFragment · glintSweepCenterCPU · glintSheenCPU ·
//      glintSparkleCPU · glintSampleCPU.
//
//  ■ ③ BossCastTelegraphRingV49 — createCastProgressRing(THREE, opts) — 보스·영웅 스킬 시전 진행 게이지 링 (1드로우콜)
//    · 1드로우콜 ShaderMaterial(PlaneGeometry 1×1 을 XZ 로 눕히고 scale = radius × 2.0 — 플레인 반경 2배 여유로
//      눈금 링(outer+1.4·thick)과 확산 플래시(outer×(1+flashSpread))가 잘리지 않는다 · 가산 · depthWrite false · toneMapped false).
//      발끝(y=footY)에 붙고, 위(-z)에서 시계방향으로 prog 만큼 차오르는 방사형 게이지(atan(p.x,p.y)).
//      트랙 밴드 + tickCount 눈금 링 + 선두(leading) 글로우 + 맥동 · 취소/완료 플래시(확산 링 · 취소는 점선) · 거리 페이드.
//    · 취소/완료 플래시: complete → progress 1 · stateCode 1 · flashMode 1(completeColor) ·
//      cancel → stateCode 2 · flashMode 2(cancelColor · 점선) · flashAge = clamp(1 − elapsed/flashDuration, 0, 1) 로 확산 감쇠.
//      플래시가 끝나면 stateCode 3(idle, 숨김).
//    · 거리 페이드: 버텍스에서 월드 좌표를 varying 으로 넘겨 프래그먼트에서 length(worldPos − cameraPosition) 에 대해
//      1 − smoothstep(fadeNear, fadeFar, dist) 로 감쇠.
//    · 시전 흐름: beginCast(ringOrTarget?, durationSec?) — durationSec 0 이면 수동. update(dt≤0.25) 가 durationSec 동안
//      progress 를 채우고 1 에 닿으면 자동 complete 플래시. setCastProgress(ring?, p) · completeCast(ring?) · cancelCast(ring?).
//      ring 인자는 링 메시 · 부모 Object3D · 생략(기본 링) 모두 가능하며, 첫 인자가 숫자면 기본 링의 값으로 해석한다.
//    · 프리셋 3종: boss(적대 · 진홍 #ff7a45 · 24눈금) · hero(아군 · 청록 #66d9ff · 16눈금) · arcane(마법 · 보라 #c79bff · 12눈금).
//    · 옵션(fail-closed · 21종): preset · fillColor · trackColor · completeColor · cancelColor · innerRadius · outerRadius ·
//      thickness · tickCount · fillOpacity · trackOpacity · flashSpread · flashDuration · pulseDepth · pulseSpeed · radius ·
//      fadeNear · fadeFar · castDuration · seed · name. 불변식: innerRadius < outerRadius ≤ 1 · fadeNear < fadeFar.
//    · uniform 9: uCastTime · uCastProgress(progress, enabled, stateCode, 0) · uCastRingA(inner, outer, thickness, tickCount) ·
//      uCastRingB(fillOpacity, trackOpacity, flashAge, flashMode) · uCastEnv(flashSpread, fadeNear, fadeFar, pulseDepth) ·
//      uCastPulse(pulseSpeed, seed, 0, 0) · uCastFillColor · uCastTrackColor · uCastFlashColor (linear rgb, 1).
//    · 런타임: createRing · attachRing · detachRing · beginCast · setCastProgress · completeCast · cancelCast · update(dt≤0.25) ·
//      seek(t) · setPreset · setFillColor · setTrackColor · setCompleteColor · setCancelColor · setFillOpacity · setTrackOpacity ·
//      setFlashSpread · setFlashDuration · setPulseDepth · setPulseSpeed · setInnerRadius · setOuterRadius · setThickness ·
//      setTickCount · setFadeNear · setFadeFar · setCastDuration · setRingRadius · setEnabled · getState · getRingState · getStats · dispose(멱등).
//    · 순수 함수: normalizeCastRingOptions · castRingFlashAgeCPU · castRingProgressCPU · castRingSampleCPU.
//
//  ■ 통합 편의 메타
//    · BLOCK_META = { id, version, kind: 'lifecycle', deps: [] } · BUDGET_META = { textureMemoryMB: 0, renderTargets: 0,
//      extraLights: 0, drawCallsAddedPerFlicker: 0, drawCallsAddedPerRing: 1 }.
//
//  · 검증: qa/test_darkchoco_v49_part16.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part16_preview.html + qa/smoke_darkchoco_v49_part16.py (Playwright WebGL2 실렌더)
//  · 렌더 화면: ① 횃불·촛대·모닥불 3옥타브 플리커(3스테이션 + 파형 차트) ② 대조군 vs 갑주 금장 vs 반지 보석 글린트
//              ③ 시전 게이지 링 4상태(진행 62% · 진행 35% · 완료 플래시 · 취소 플래시) + 원거리 페이드 ④ 통합 — 시전 중인 보스와 전설의 기사
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_flicker_glint_cast_v49';
export const MODULE_VERSION = '49.14.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const FORBIDDEN_KEYS = Object.freeze(['constructor', 'prototype', '__proto__']);
const round4 = (v) => Math.round(v * 10000) / 10000;
const round3 = (v) => Math.round(v * 1000) / 1000;

/** a→b 구간 smoothstep(x). a === b 이면 계단. */
function sstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function linearToSrgb(c) {
  const x = clamp(c, 0, 1);
  return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}
function linearToHex(rgb) {
  const to2 = (v) => Math.round(clamp(linearToSrgb(v), 0, 1) * 255).toString(16).padStart(2, '0');
  return '#' + to2(rgb[0]) + to2(rgb[1]) + to2(rgb[2]);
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
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readBool(v, name, label) {
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 onBeforeCompile 패치 키트 — 머티리얼 인플레이스 패치 (15탄 규격과 동일 계약)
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
/* ── 공유 재질 패치 스택 — glint · hitFeel 등 여러 패치 키트가 같은 재질에 겹쳐 붙어도
   붙인 순서와 무관하게 안전하게 해제(역순 detach 포함)하고, material.dispose() 이벤트에서 자동 해제한다.
   모듈 간 공유는 Symbol.for 키를 재질 객체에 두고, 원본 onBeforeCompile/customProgramCacheKey 는 첫 패치 시 보관한다. */
const PATCH_STACK_KEY = typeof Symbol === 'function' && typeof Symbol.for === 'function'
  ? Symbol.for('v49.material.patchStack')
  : '__v49MaterialPatchStack';
const patchStackFallback = new WeakMap();
function readPatchStack(mat) {
  const own = mat[PATCH_STACK_KEY];
  if (own) return own;
  return patchStackFallback.get(mat) || null;
}
function clearPatchStackKey(mat) {
  try { delete mat[PATCH_STACK_KEY]; } catch (e) { try { mat[PATCH_STACK_KEY] = undefined; } catch (e2) { /* noop */ } }
  patchStackFallback.delete(mat);
}
function restoreMaterialHook(mat, key, value, hadOwn) {
  try {
    if (hadOwn) mat[key] = value;
    else delete mat[key];
  } catch (e) { try { mat[key] = value; } catch (e2) { /* noop */ } }
  if (!hadOwn && mat[key] !== value) { try { mat[key] = value; } catch (e) { /* noop */ } }
}
function createPatchKit(cfg) {
  const records = new Map(); // material → { patchId, entry }
  const isSupported = typeof cfg.isSupported === 'function' ? cfg.isSupported : isSupportedStandardMaterial;
  let patchSeq = 0;
  let compileCount = 0;
  let autoDetached = 0;

  function releaseStack(mat, st) {
    if (st.disposeHandler && typeof mat.removeEventListener === 'function') {
      try { mat.removeEventListener('dispose', st.disposeHandler); } catch (e) { /* noop */ }
    }
    st.disposeHandler = null;
    restoreMaterialHook(mat, 'onBeforeCompile', st.baseOB, st.hadOwnOB);
    restoreMaterialHook(mat, 'customProgramCacheKey', st.baseKey, st.hadOwnKey);
    clearPatchStackKey(mat);
  }
  function installStack(mat) {
    const st = {
      baseOB: mat.onBeforeCompile, baseKey: mat.customProgramCacheKey,
      hadOwnOB: Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile'),
      hadOwnKey: Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey'),
      entries: [], disposeHandler: null, wrapperOB: null, wrapperKey: null,
    };
    st.wrapperOB = function v49PatchStackOnBeforeCompile(shader) {
      if (typeof st.baseOB === 'function') st.baseOB.call(this, shader);
      if (!shader) return;
      for (let i = 0; i < st.entries.length; i += 1) {
        const entry = st.entries[i];
        if (!entry || shader[entry.shaderFlag] === entry.patchId) continue;
        shader[entry.shaderFlag] = entry.patchId;
        entry.inject(shader);
      }
    };
    st.wrapperKey = function v49PatchStackCacheKey() {
      const base = typeof st.baseKey === 'function' ? String(st.baseKey.call(this) || '') : '';
      let out = base;
      for (let i = 0; i < st.entries.length; i += 1) out += '|' + st.entries[i].patchKey;
      return out;
    };
    st.disposeHandler = function v49PatchStackMaterialDisposed() {
      const list = st.entries.slice();
      st.entries.length = 0;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const entry = list[i];
        if (entry && typeof entry.onDetach === 'function') { try { entry.onDetach(true); } catch (e) { /* noop */ } }
      }
      releaseStack(mat, st);
    };
    if (typeof mat.addEventListener === 'function') {
      try { mat.addEventListener('dispose', st.disposeHandler); } catch (e) { st.disposeHandler = null; }
    }
    try {
      Object.defineProperty(mat, PATCH_STACK_KEY, { value: st, configurable: true, writable: true, enumerable: false });
    } catch (e) {
      try { mat[PATCH_STACK_KEY] = st; } catch (e2) { patchStackFallback.set(mat, st); }
    }
    mat.onBeforeCompile = st.wrapperOB;
    mat.customProgramCacheKey = st.wrapperKey;
    return st;
  }
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupported(mat)) return false;
    let st = readPatchStack(mat);
    if (!st) st = installStack(mat);
    const patchId = ++patchSeq;
    const rec = { patchId, entry: null };
    const entry = {
      patchId, patchKey: cfg.patchKey, shaderFlag: cfg.shaderFlag,
      inject(shader) {
        if (typeof cfg.injectVertex === 'function' && typeof shader.vertexShader === 'string') shader.vertexShader = cfg.injectVertex(shader.vertexShader);
        if (typeof cfg.injectFragment === 'function' && typeof shader.fragmentShader === 'string') shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
        if (!shader.uniforms) shader.uniforms = {};
        for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
        compileCount += 1;
      },
      onDetach(auto) {
        if (records.get(mat) === rec) {
          records.delete(mat);
          if (auto) autoDetached += 1;
        }
      },
    };
    rec.entry = entry;
    records.set(mat, rec);
    st.entries.push(entry);
    mat.needsUpdate = true;
    return true;
  }
  function unpatchMaterial(mat) {
    const rec = records.get(mat);
    if (!rec) return false;
    const st = readPatchStack(mat);
    if (st) {
      const idx = st.entries.indexOf(rec.entry);
      if (idx >= 0) st.entries.splice(idx, 1);
      records.delete(mat);
      if (st.entries.length === 0) releaseStack(mat, st);
    } else {
      records.delete(mat);
    }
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
    hasMaterial(mat) { return records.has(mat); },
    get attachedCount() { return records.size; },
    get compiledCount() { return compileCount; },
    get autoDetachedCount() { return autoDetached; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① TorchCandleFlickerV49 — 던전 횃불·성소 촛대·모닥불 3옥타브 사인 플리커
   ════════════════════════════════════════════════════════════════════════ */
export const FLICKER_OCTAVES = Object.freeze([
  Object.freeze({ mult: 1.0, amp: 0.55, phase: 1.37, offset: 0 }),
  Object.freeze({ mult: 2.37, amp: 0.3, phase: 2.11, offset: 1.7 }),
  Object.freeze({ mult: 4.13, amp: 0.15, phase: 3.07, offset: 4.2 }),
]);
const RAW_FLICKER_PRESETS = {
  torch: { speed: 1.6, depth: 0.2, colorTempDepth: 0.16, jitter: 0.012 },
  candle: { speed: 0.85, depth: 0.11, colorTempDepth: 0.1, jitter: 0.004 },
  campfire: { speed: 1.15, depth: 0.28, colorTempDepth: 0.22, jitter: 0.02 },
};
/** 프리셋 3종 — torch(횃불 · 기본) · candle(성소 촛대) · campfire(모닥불). */
export const FLICKER_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_FLICKER_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const FLICKER_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'torch', strength: 1.0, seed: 0, warmColor: '#ffb066', name: 'v49_torch_candle_flicker' }, FLICKER_PRESETS.torch,
));
export const FLICKER_RANGES = Object.freeze({
  speed: Object.freeze([0.1, 5]), depth: Object.freeze([0, 0.7]), colorTempDepth: Object.freeze([0, 0.5]),
  jitter: Object.freeze([0, 0.08]), strength: Object.freeze([0, 2]), seed: Object.freeze([-100, 100]),
});
export const FLICKER_OPTION_KEYS = Object.freeze(['preset', 'speed', 'depth', 'colorTempDepth', 'jitter', 'strength', 'seed', 'warmColor', 'name']);
export const FLICKER_ATTACH_OPTION_KEYS = Object.freeze(['weight', 'seedOffset']);
export const FLICKER_ATTACH_RANGES = Object.freeze({ weight: Object.freeze([0.1, 4]), seedOffset: Object.freeze([-100, 100]) });

/** ① 옵션 정규화 — fail-closed. */
export function normalizeTorchFlickerOptions(opts) {
  const label = 'torchFlicker';
  const input = assertOptionKeys(opts, FLICKER_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? FLICKER_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(FLICKER_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = FLICKER_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of ['speed', 'depth', 'colorTempDepth', 'jitter', 'strength', 'seed']) {
    const base = preset[k] === undefined ? FLICKER_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, FLICKER_RANGES[k], k, label);
  }
  o.warmColor = input.warmColor === undefined ? FLICKER_DEFAULTS.warmColor : readHexColor(input.warmColor, 'warmColor', label);
  o.name = readName(input.name, FLICKER_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** 3옥타브 사인 플리커 파형 [-1, 1] — 비공약(1 · 2.37 · 4.13) 주파수 사인 3합 · 옥타브별 진폭 0.55/0.30/0.15. */
export function flickerOctaveCPU(time, freq, seed) {
  const t = isFiniteNum(time) ? time : 0;
  const f = isFiniteNum(freq) ? freq : 1;
  const s = isFiniteNum(seed) ? seed : 0;
  let sum = 0;
  for (const oct of FLICKER_OCTAVES) {
    sum += oct.amp * Math.sin(TAU * oct.mult * f * t + s * oct.phase + oct.offset);
  }
  return clamp(sum, -1, 1);
}
/** ① CPU 미러 — 강도 배수 · 색온도 혼합(0..colorTempDepth) · 미세 위치 떨림 3축. */
export function flickerSampleCPU(time, opt, seedOverride) {
  const o = opt || FLICKER_DEFAULTS;
  const t = isFiniteNum(time) ? time : 0;
  const speed = isFiniteNum(o.speed) ? o.speed : FLICKER_DEFAULTS.speed;
  const depth = isFiniteNum(o.depth) ? clamp(o.depth, 0, 0.7) : 0;
  const colorTempDepth = isFiniteNum(o.colorTempDepth) ? clamp(o.colorTempDepth, 0, 0.5) : 0;
  const jitter = isFiniteNum(o.jitter) ? clamp(o.jitter, 0, 0.08) : 0;
  const strength = isFiniteNum(o.strength) ? clamp(o.strength, 0, 2) : 0;
  const seed = isFiniteNum(seedOverride) ? seedOverride : (isFiniteNum(o.seed) ? o.seed : 0);
  const wave = flickerOctaveCPU(t, speed, seed);
  const colorWave = flickerOctaveCPU(t + 0.37, speed * 1.13, seed + 3.1);
  const jx = jitter * flickerOctaveCPU(t, speed * 1.31, seed + 11.3);
  const jy = jitter * flickerOctaveCPU(t + 0.21, speed * 1.73, seed + 17.9);
  const jz = jitter * flickerOctaveCPU(t + 0.43, speed * 1.07, seed + 23.7);
  const intensityMul = clamp(1 + depth * wave * strength, 0, 4);
  const colorMix = clamp(0.5 + 0.5 * colorWave, 0, 1) * colorTempDepth;
  return Object.freeze({
    wave: round4(wave), colorWave: round4(colorWave), intensityMul: round4(intensityMul), colorMix: round4(colorMix),
    jx: round4(jx), jy: round4(jy), jz: round4(jz),
  });
}

function collectFlickerTargets(target, lights, mats) {
  if (!target) return;
  if (Array.isArray(target)) { for (const t of target) collectFlickerTargets(t, lights, mats); return; }
  if (target.isLight === true && typeof target.intensity === 'number') { lights.push(target); return; }
  if (target.isMaterial === true) {
    if (typeof target.emissiveIntensity === 'number' && target.emissive && typeof target.emissive.setRGB === 'function') mats.push(target);
    return;
  }
  if (target.isObject3D === true && typeof target.traverse === 'function') {
    target.traverse((node) => {
      if (!node) return;
      if (node.isLight === true && typeof node.intensity === 'number') lights.push(node);
      if (node.material) {
        const ms = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of ms) {
          if (m && m.isMaterial === true && typeof m.emissiveIntensity === 'number' && m.emissive && typeof m.emissive.setRGB === 'function') mats.push(m);
        }
      }
    });
  }
}

/* ── ① 생성기 ── */
export function createTorchFlicker(THREE, opts) {
  const label = 'darkchoco_flicker_glint_cast_v49.createTorchFlicker';
  assertThree(THREE, [], label);
  const o = normalizeTorchFlickerOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const records = new Map(); // target → { kind, weight, seedOffset, base }
  let attachSeq = 0;
  let updates = 0;
  let applies = 0;
  let reapplies = 0;
  let report = null;

  function countKind(kind) {
    let n = 0;
    for (const rec of records.values()) if (rec.kind === kind) n += 1;
    return n;
  }
  function restoreRecord(t, rec) {
    if (rec.kind === 'light') {
      t.intensity = rec.base.intensity;
      if (rec.base.hasColor && t.color && typeof t.color.setRGB === 'function') t.color.setRGB(rec.base.color[0], rec.base.color[1], rec.base.color[2]);
      if (rec.base.hasPosition && t.position && typeof t.position.set === 'function') t.position.set(rec.base.position[0], rec.base.position[1], rec.base.position[2]);
    } else {
      t.emissiveIntensity = rec.base.emissiveIntensity;
      if (rec.base.hasEmissive && t.emissive && typeof t.emissive.setRGB === 'function') t.emissive.setRGB(rec.base.emissive[0], rec.base.emissive[1], rec.base.emissive[2]);
    }
  }
  function applyAll() {
    const warm = hexToLinear(cur.warmColor);
    for (const [t, rec] of records) {
      const s = flickerSampleCPU(state.time, cur, cur.seed + rec.seedOffset);
      const mul = s.intensityMul * rec.weight;
      if (rec.kind === 'light') {
        t.intensity = rec.base.intensity * mul;
        if (rec.base.hasColor && t.color && typeof t.color.setRGB === 'function') {
          t.color.setRGB(
            lerp(rec.base.color[0], warm[0], s.colorMix), lerp(rec.base.color[1], warm[1], s.colorMix), lerp(rec.base.color[2], warm[2], s.colorMix),
          );
        }
        if (rec.base.hasPosition && t.position && typeof t.position.set === 'function') {
          t.position.set(rec.base.position[0] + s.jx, rec.base.position[1] + s.jy, rec.base.position[2] + s.jz);
        }
      } else {
        t.emissiveIntensity = rec.base.emissiveIntensity * mul;
        if (rec.base.hasEmissive && t.emissive && typeof t.emissive.setRGB === 'function') {
          t.emissive.setRGB(
            lerp(rec.base.emissive[0], warm[0], s.colorMix), lerp(rec.base.emissive[1], warm[1], s.colorMix), lerp(rec.base.emissive[2], warm[2], s.colorMix),
          );
        }
      }
    }
    applies += 1;
  }
  function attach(target, attachOpts) {
    if (state.disposed) return 0;
    const ao = attachOpts === undefined || attachOpts === null ? {} : assertOptionKeys(attachOpts, FLICKER_ATTACH_OPTION_KEYS, label + '.attach');
    const weight = ao.weight === undefined ? 1 : readNumRange(ao.weight, FLICKER_ATTACH_RANGES.weight, 'weight', label + '.attach');
    const seedOffsetBase = ao.seedOffset === undefined ? null : readNumRange(ao.seedOffset, FLICKER_ATTACH_RANGES.seedOffset, 'seedOffset', label + '.attach');
    const lights = []; const mats = [];
    collectFlickerTargets(target, lights, mats);
    let added = 0;
    const addOne = (t, kind) => {
      if (records.has(t)) return;
      attachSeq += 1;
      const seedOffset = seedOffsetBase !== null ? seedOffsetBase : round4(attachSeq * 1.618);
      if (kind === 'light') {
        const hasColor = !!(t.color && typeof t.color.setRGB === 'function');
        const hasPosition = !!(t.position && typeof t.position.set === 'function');
        const base = {
          intensity: t.intensity,
          hasColor,
          color: hasColor ? [t.color.r, t.color.g, t.color.b] : null,
          hasPosition,
          position: hasPosition ? [t.position.x, t.position.y, t.position.z] : null,
        };
        records.set(t, { kind: 'light', weight, seedOffset, base });
      } else {
        const hasEmissive = !!(t.emissive && typeof t.emissive.setRGB === 'function');
        const base = {
          emissiveIntensity: t.emissiveIntensity,
          hasEmissive,
          emissive: hasEmissive ? [t.emissive.r, t.emissive.g, t.emissive.b] : null,
        };
        records.set(t, { kind: 'material', weight, seedOffset, base });
      }
      added += 1;
    };
    for (const l of lights) addOne(l, 'light');
    for (const m of mats) addOne(m, 'material');
    if (added > 0 && state.enabled) applyAll();
    return added;
  }
  function detach(target) {
    if (!target) return 0;
    let removed = 0;
    if (records.has(target)) {
      restoreRecord(target, records.get(target));
      records.delete(target);
      return 1;
    }
    const lights = []; const mats = [];
    collectFlickerTargets(target, lights, mats);
    for (const l of lights) {
      if (records.has(l)) { restoreRecord(l, records.get(l)); records.delete(l); removed += 1; }
    }
    for (const m of mats) {
      if (records.has(m)) { restoreRecord(m, records.get(m)); records.delete(m); removed += 1; }
    }
    return removed;
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) {
      state.time += step;
      applyAll();
    }
    const g = flickerSampleCPU(state.time, cur, cur.seed);
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset,
      attached: records.size, lights: countKind('light'), materials: countKind('material'),
      wave: g.wave, intensityMul: g.intensityMul, colorMix: g.colorMix, jx: g.jx, jy: g.jy, jz: g.jz,
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    if (state.enabled) applyAll();
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(FLICKER_PRESETS, name)) return false;
    const next = normalizeTorchFlickerOptions(Object.assign({}, FLICKER_PRESETS[name], {
      warmColor: cur.warmColor, strength: cur.strength, seed: cur.seed, name: cur.name,
    }));
    Object.assign(cur, next);
    state.preset = name;
    reapplies += 1;
    if (state.enabled) applyAll();
    return true;
  }
  function setEnabled(flag) {
    if (typeof flag !== 'boolean') return false;
    if (flag === state.enabled) return true;
    state.enabled = flag;
    if (flag) applyAll();
    else for (const [t, rec] of records) restoreRecord(t, rec);
    return true;
  }
  const setters = {
    setSpeed(v) { if (!isFiniteNum(v)) return false; cur.speed = clamp(v, FLICKER_RANGES.speed[0], FLICKER_RANGES.speed[1]); if (state.enabled) applyAll(); return true; },
    setDepth(v) { if (!isFiniteNum(v)) return false; cur.depth = clamp(v, FLICKER_RANGES.depth[0], FLICKER_RANGES.depth[1]); if (state.enabled) applyAll(); return true; },
    setColorTempDepth(v) { if (!isFiniteNum(v)) return false; cur.colorTempDepth = clamp(v, FLICKER_RANGES.colorTempDepth[0], FLICKER_RANGES.colorTempDepth[1]); if (state.enabled) applyAll(); return true; },
    setJitter(v) { if (!isFiniteNum(v)) return false; cur.jitter = clamp(v, FLICKER_RANGES.jitter[0], FLICKER_RANGES.jitter[1]); if (state.enabled) applyAll(); return true; },
    setStrength(v) { if (!isFiniteNum(v)) return false; cur.strength = clamp(v, FLICKER_RANGES.strength[0], FLICKER_RANGES.strength[1]); if (state.enabled) applyAll(); return true; },
    setWarmColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.warmColor = hex; if (state.enabled) applyAll(); return true; },
    setEnabled,
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time),
      speed: cur.speed, depth: cur.depth, colorTempDepth: cur.colorTempDepth, jitter: cur.jitter, strength: cur.strength,
      seed: cur.seed, warmColor: cur.warmColor, attached: records.size, lights: countKind('light'), materials: countKind('material'),
      sample: flickerSampleCPU(state.time, cur, cur.seed),
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, meshesAdded: 0, geometries: 0, textures: 0, textureMemoryMB: 0,
      attached: records.size, lights: countKind('light'), materials: countKind('material'), octaves: FLICKER_OCTAVES.length,
      updates, applies, reapplies, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    const lights = countKind('light'); const mats = countKind('material'); const total = records.size;
    let errors = 0;
    for (const [t, rec] of records) { try { restoreRecord(t, rec); } catch (e) { errors += 1; } }
    records.clear();
    state.enabled = false;
    report = Object.freeze({ disposed: true, kind: 'torch_flicker', targets: total, lights, materials: mats, errors, drawCallsAdded: 0, lightsAdded: 0, textures: 0 });
    return report;
  }
  return {
    kind: 'torch_flicker', name: o.name, options: o,
    attach, detach, update, seek, setPreset: applyPreset,
    ...setters, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② HeroArmorGemGlintV49 — 전설 무기·갑주 금장·반지 보석·캐릭터 눈빛 1드로우콜 글린트
   ════════════════════════════════════════════════════════════════════════ */
const RAW_GLINT_PRESETS = {
  armor: {
    glintPower: 2.6, glintIntensity: 0.5, glintColor: '#ffe2a0', sweepWidth: 0.16, sweepSpeed: 0.8, sweepDepth: 0.28,
    sparkleScale: 22, sparkleDensity: 0.35, sparkleSpeed: 5.0, seed: 0,
  },
  gem: {
    glintPower: 3.4, glintIntensity: 0.85, glintColor: '#9fe8ff', sweepWidth: 0.1, sweepSpeed: 1.1, sweepDepth: 0.22,
    sparkleScale: 30, sparkleDensity: 0.55, sparkleSpeed: 7.0, seed: 1,
  },
  eye: {
    glintPower: 4.2, glintIntensity: 0.95, glintColor: '#fff0c8', sweepWidth: 0.07, sweepSpeed: 1.6, sweepDepth: 0.18,
    sparkleScale: 14, sparkleDensity: 0.2, sparkleSpeed: 9.0, seed: 2,
  },
};
/** 프리셋 3종 — armor(갑주 금장 · 기본) · gem(반지 보석) · eye(캐릭터 눈빛). */
export const GLINT_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_GLINT_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const GLINT_DEFAULTS = Object.freeze(Object.assign({ preset: 'armor', name: 'v49_gem_armor_glint' }, GLINT_PRESETS.armor));
export const GLINT_RANGES = Object.freeze({
  glintPower: Object.freeze([0.5, 8]), glintIntensity: Object.freeze([0, 2]), sweepWidth: Object.freeze([0.02, 0.6]),
  sweepSpeed: Object.freeze([0, 4]), sweepDepth: Object.freeze([0, 0.45]), sparkleScale: Object.freeze([1, 80]),
  sparkleDensity: Object.freeze([0, 0.9]), sparkleSpeed: Object.freeze([0, 20]), seed: Object.freeze([-100, 100]),
});
export const GLINT_OPTION_KEYS = Object.freeze([
  'preset', 'glintPower', 'glintIntensity', 'glintColor', 'sweepWidth', 'sweepSpeed', 'sweepDepth',
  'sparkleScale', 'sparkleDensity', 'sparkleSpeed', 'seed', 'name',
]);
export const GLINT_UNIFORM_NAMES = Object.freeze(['uGlintTime', 'uGlintA', 'uGlintB', 'uGlintC', 'uGlintColor']);
export const GLINT_PATCH_KEY = 'v49_gem_armor_glint_v1';
export const GLINT_PROGRAM_KEY = 'v49-gem-armor-glint-1';

const GLINT_VERTEX_PARS = 'varying vec3 v49GlintPos;';
const GLINT_VERTEX_BODY = 'v49GlintPos = position;';
const GLINT_FRAGMENT_PARS = [
  'uniform float uGlintTime;',
  'uniform vec4 uGlintA;', // (glintPower, glintIntensity, enabled, sweepSpeed)
  'uniform vec4 uGlintB;', // (sweepWidth, sweepDepth, sparkleScale, sparkleDensity)
  'uniform vec4 uGlintC;', // (sparkleSpeed, seed, 0, 0)
  'uniform vec4 uGlintColor;', // (linear rgb, 1)
  'varying vec3 v49GlintPos;',
  'float v49GlintHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453123 ); }',
].join('\n');
const GLINT_FRAGMENT_BODY = [
  '{',
  '  vec3 v49GlintN = normalize( normal );',
  '  vec3 v49GlintV = normalize( vViewPosition );',
  '  float v49GlintNdv = clamp( dot( v49GlintN, v49GlintV ), 0.0, 1.0 );',
  '  float v49GlintSweep = clamp( 0.72 + uGlintB.y * sin( uGlintTime * uGlintA.w + uGlintC.y * 1.91 ), 0.05, 0.98 );',
  '  float v49GlintBand = 1.0 - smoothstep( 0.0, max( uGlintB.x, 0.01 ), abs( v49GlintNdv - v49GlintSweep ) );',
  '  v49GlintBand = pow( v49GlintBand, max( uGlintA.x, 0.5 ) );',
  '  float v49GlintSheen = v49GlintBand * ( 0.35 + 0.65 * v49GlintNdv );',
  '  vec3 v49GlintCell = floor( v49GlintPos * max( uGlintB.z, 1.0 ) );',
  '  float v49GlintH = v49GlintHash( v49GlintCell );',
  '  vec3 v49GlintCellF = fract( v49GlintPos * max( uGlintB.z, 1.0 ) ) - 0.5;',
  '  float v49GlintDot = 1.0 - smoothstep( 0.18, 0.46, length( v49GlintCellF ) );',
  '  float v49GlintTw = 0.5 + 0.5 * sin( uGlintTime * uGlintC.x + v49GlintH * 37.0 );',
  '  float v49GlintSpark = step( 1.0 - uGlintB.w, v49GlintH ) * v49GlintTw * v49GlintBand * v49GlintDot;',
  '  float v49GlintAmt = ( v49GlintSheen + v49GlintSpark * 0.8 ) * uGlintA.y * uGlintA.z;',
  '  totalEmissiveRadiance += uGlintColor.rgb * v49GlintAmt;',
  '}',
].join('\n');
export const GLINT_SHADER_SOURCES = Object.freeze({
  vertexPars: GLINT_VERTEX_PARS, vertexBody: GLINT_VERTEX_BODY, fragmentPars: GLINT_FRAGMENT_PARS, fragmentBody: GLINT_FRAGMENT_BODY,
  vertexAnchorPars: '#include <common>', vertexAnchorBody: '#include <begin_vertex>',
  fragmentAnchorPars: '#include <common>', fragmentAnchorBody: '#include <emissivemap_fragment>',
  patchKey: GLINT_PATCH_KEY, programKey: GLINT_PROGRAM_KEY,
});

/** ② 옵션 정규화 — fail-closed. */
export function normalizeGemGlintOptions(opts) {
  const label = 'gemGlint';
  const input = assertOptionKeys(opts, GLINT_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? GLINT_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(GLINT_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = GLINT_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of ['glintPower', 'glintIntensity', 'sweepWidth', 'sweepSpeed', 'sweepDepth', 'sparkleScale', 'sparkleDensity', 'sparkleSpeed', 'seed']) {
    const base = preset[k] === undefined ? GLINT_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, GLINT_RANGES[k], k, label);
  }
  o.glintColor = input.glintColor === undefined ? preset.glintColor : readHexColor(input.glintColor, 'glintColor', label);
  o.name = readName(input.name, GLINT_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** 버텍스 주입 — `#include <common>` 뒤 varying · `#include <begin_vertex>` 뒤 v49GlintPos = position (멱등 · 앵커 각 1개). */
export function injectGlintVertex(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectGlintVertex: vertex shader 문자열이 필요합니다');
  if (src.indexOf('v49GlintPos') >= 0) return src;
  const anchorPars = '#include <common>';
  const anchorBody = '#include <begin_vertex>';
  if (src.split(anchorPars).length - 1 !== 1) throw new Error('injectGlintVertex: ' + anchorPars + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorPars).length - 1) + ')');
  if (src.split(anchorBody).length - 1 !== 1) throw new Error('injectGlintVertex: ' + anchorBody + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorBody).length - 1) + ')');
  let out = src.replace(anchorPars, anchorPars + '\n' + GLINT_VERTEX_PARS);
  out = out.replace(anchorBody, anchorBody + '\n' + GLINT_VERTEX_BODY);
  return out;
}
/** 프래그먼트 주입 — `#include <common>` 뒤 uniform 5 + 해시 · `#include <emissivemap_fragment>` 뒤 글린트 가산 (멱등). */
export function injectGlintFragment(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectGlintFragment: fragment shader 문자열이 필요합니다');
  if (src.indexOf('uGlintA') >= 0) return src;
  const anchorPars = '#include <common>';
  const anchorBody = '#include <emissivemap_fragment>';
  if (src.split(anchorPars).length - 1 !== 1) throw new Error('injectGlintFragment: ' + anchorPars + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorPars).length - 1) + ')');
  if (src.split(anchorBody).length - 1 !== 1) throw new Error('injectGlintFragment: ' + anchorBody + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorBody).length - 1) + ')');
  let out = src.replace(anchorPars, anchorPars + '\n' + GLINT_FRAGMENT_PARS);
  out = out.replace(anchorBody, anchorBody + '\n' + GLINT_FRAGMENT_BODY);
  return out;
}

/* ── ② CPU 미러 ── */
/** 스쳐가는 밴드 중심(ndv 0..1) — 셰이더 sweep 식과 같은 식. */
export function glintSweepCenterCPU(time, opt) {
  const o = opt || GLINT_DEFAULTS;
  const t = isFiniteNum(time) ? time : 0;
  const speed = isFiniteNum(o.sweepSpeed) ? o.sweepSpeed : GLINT_DEFAULTS.sweepSpeed;
  const depth = isFiniteNum(o.sweepDepth) ? clamp(o.sweepDepth, 0, 0.45) : 0;
  const seed = isFiniteNum(o.seed) ? o.seed : 0;
  return clamp(0.72 + depth * Math.sin(t * speed + seed * 1.91), 0.05, 0.98);
}
/** 시선 각도 ndv 에서의 셰넌 세기 — band^power · (0.35+0.65·ndv) · glintIntensity. */
export function glintSheenCPU(ndv, time, opt) {
  const o = opt || GLINT_DEFAULTS;
  const n = clamp(isFiniteNum(ndv) ? ndv : 0, 0, 1);
  const center = glintSweepCenterCPU(time, o);
  const width = Math.max(isFiniteNum(o.sweepWidth) ? o.sweepWidth : GLINT_DEFAULTS.sweepWidth, 0.01);
  const power = Math.max(isFiniteNum(o.glintPower) ? o.glintPower : GLINT_DEFAULTS.glintPower, 0.5);
  const intensity = isFiniteNum(o.glintIntensity) ? o.glintIntensity : 0;
  const band = Math.pow(1 - sstep(0, width, Math.abs(n - center)), power);
  return band * (0.35 + 0.65 * n) * intensity;
}
/** 셀 내부 반짝임 점 감쇠 — 셀 중앙(0,0,0) 1 · 가장자리(0.5) 0. 셰이더 smoothstep(0.18, 0.46, length(fract(pos·scale)−0.5)) 와 같은 식. */
export function glintSparkleDotCPU(cx, cy, cz) {
  const x = isFiniteNum(cx) ? cx : 0; const y = isFiniteNum(cy) ? cy : 0; const z = isFiniteNum(cz) ? cz : 0;
  return 1 - sstep(0.18, 0.46, Math.sqrt(x * x + y * y + z * z));
}
/** 미세 격자 해시 반짝임 세기 — hash 0..1 셀 · dot(선택 0..1) · 셰이더 sparkle 식과 같은 식. */
export function glintSparkleCPU(hash, time, opt, ndv, dot) {
  const o = opt || GLINT_DEFAULTS;
  const h = fract(isFiniteNum(hash) ? hash : 0);
  const t = isFiniteNum(time) ? time : 0;
  const n = clamp(isFiniteNum(ndv) ? ndv : 0, 0, 1);
  const center = glintSweepCenterCPU(time, o);
  const width = Math.max(isFiniteNum(o.sweepWidth) ? o.sweepWidth : GLINT_DEFAULTS.sweepWidth, 0.01);
  const power = Math.max(isFiniteNum(o.glintPower) ? o.glintPower : GLINT_DEFAULTS.glintPower, 0.5);
  const band = Math.pow(1 - sstep(0, width, Math.abs(n - center)), power);
  const density = isFiniteNum(o.sparkleDensity) ? clamp(o.sparkleDensity, 0, 0.9) : 0;
  const speed = isFiniteNum(o.sparkleSpeed) ? o.sparkleSpeed : 0;
  const tw = 0.5 + 0.5 * Math.sin(t * speed + h * 37);
  const dotMul = isFiniteNum(dot) ? clamp(dot, 0, 1) : 1;
  const spark = (1 - density <= h ? 1 : 0) * tw * band * dotMul;
  return spark * (isFiniteNum(o.glintIntensity) ? o.glintIntensity : 0) * 0.8;
}
/** 글린트 종합 샘플 — { center, band, sheen, sparkle, total }. dot: 셀 내부 점 감쇠(선택). */
export function glintSampleCPU(ndv, time, opt, hash, dot) {
  const o = opt || GLINT_DEFAULTS;
  const n = clamp(isFiniteNum(ndv) ? ndv : 0, 0, 1);
  const center = glintSweepCenterCPU(time, o);
  const width = Math.max(isFiniteNum(o.sweepWidth) ? o.sweepWidth : GLINT_DEFAULTS.sweepWidth, 0.01);
  const power = Math.max(isFiniteNum(o.glintPower) ? o.glintPower : GLINT_DEFAULTS.glintPower, 0.5);
  const intensity = isFiniteNum(o.glintIntensity) ? o.glintIntensity : 0;
  const band = Math.pow(1 - sstep(0, width, Math.abs(n - center)), power);
  const sheen = band * (0.35 + 0.65 * n) * intensity;
  const spark = isFiniteNum(hash) ? glintSparkleCPU(hash, time, o, n, dot) : 0;
  return Object.freeze({ center: round4(center), band: round4(band), sheen: round4(sheen), sparkle: round4(spark), total: round4(sheen + spark) });
}

/* ── ② 생성기 ── */
export function createGemArmorGlint(THREE, opts) {
  const label = 'darkchoco_flicker_glint_cast_v49.createGemArmorGlint';
  assertThree(THREE, ['Vector4'], label);
  const o = normalizeGemGlintOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const U = {
    uGlintTime: { value: 0 },
    uGlintA: { value: new THREE.Vector4(cur.glintPower, cur.glintIntensity, 1, cur.sweepSpeed) },
    uGlintB: { value: new THREE.Vector4(cur.sweepWidth, cur.sweepDepth, cur.sparkleScale, cur.sparkleDensity) },
    uGlintC: { value: new THREE.Vector4(cur.sparkleSpeed, cur.seed, 0, 0) },
    uGlintColor: { value: new THREE.Vector4(...hexToLinear(cur.glintColor), 1) },
  };
  const kit = createPatchKit({
    shaderFlag: '__v49GlintPatch', patchKey: GLINT_PATCH_KEY, uniformNames: GLINT_UNIFORM_NAMES, uniforms: U,
    injectVertex: injectGlintVertex, injectFragment: injectGlintFragment,
  });
  let updates = 0;
  let report = null;

  function syncUniforms() {
    U.uGlintTime.value = state.time;
    U.uGlintA.value.set(cur.glintPower, cur.glintIntensity, state.enabled ? 1 : 0, cur.sweepSpeed);
    U.uGlintB.value.set(cur.sweepWidth, cur.sweepDepth, cur.sparkleScale, cur.sparkleDensity);
    U.uGlintC.value.set(cur.sparkleSpeed, cur.seed, 0, 0);
  }
  syncUniforms();

  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) state.time += step;
    syncUniforms();
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, targets: kit.attachedCount,
      sweepCenter: round4(glintSweepCenterCPU(state.time, cur)),
      sheenAtMid: round4(glintSheenCPU(0.5, state.time, cur)),
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    syncUniforms();
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(GLINT_PRESETS, name)) return false;
    const next = normalizeGemGlintOptions(Object.assign({}, GLINT_PRESETS[name], { name: state.name }));
    Object.assign(cur, next);
    U.uGlintColor.value.set(...hexToLinear(next.glintColor), 1);
    state.preset = name;
    syncUniforms();
    return true;
  }
  const setters = {
    setGlintPower(v) { if (!isFiniteNum(v)) return false; cur.glintPower = clamp(v, GLINT_RANGES.glintPower[0], GLINT_RANGES.glintPower[1]); syncUniforms(); return true; },
    setGlintIntensity(v) { if (!isFiniteNum(v)) return false; cur.glintIntensity = clamp(v, GLINT_RANGES.glintIntensity[0], GLINT_RANGES.glintIntensity[1]); syncUniforms(); return true; },
    setGlintColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.glintColor = hex; U.uGlintColor.value.set(...hexToLinear(hex), 1); return true; },
    setSweepWidth(v) { if (!isFiniteNum(v)) return false; cur.sweepWidth = clamp(v, GLINT_RANGES.sweepWidth[0], GLINT_RANGES.sweepWidth[1]); syncUniforms(); return true; },
    setSweepSpeed(v) { if (!isFiniteNum(v)) return false; cur.sweepSpeed = clamp(v, GLINT_RANGES.sweepSpeed[0], GLINT_RANGES.sweepSpeed[1]); syncUniforms(); return true; },
    setSweepDepth(v) { if (!isFiniteNum(v)) return false; cur.sweepDepth = clamp(v, GLINT_RANGES.sweepDepth[0], GLINT_RANGES.sweepDepth[1]); syncUniforms(); return true; },
    setSparkleScale(v) { if (!isFiniteNum(v)) return false; cur.sparkleScale = clamp(v, GLINT_RANGES.sparkleScale[0], GLINT_RANGES.sparkleScale[1]); syncUniforms(); return true; },
    setSparkleDensity(v) { if (!isFiniteNum(v)) return false; cur.sparkleDensity = clamp(v, GLINT_RANGES.sparkleDensity[0], GLINT_RANGES.sparkleDensity[1]); syncUniforms(); return true; },
    setSparkleSpeed(v) { if (!isFiniteNum(v)) return false; cur.sparkleSpeed = clamp(v, GLINT_RANGES.sparkleSpeed[0], GLINT_RANGES.sparkleSpeed[1]); syncUniforms(); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time),
      glintPower: cur.glintPower, glintIntensity: cur.glintIntensity, glintColor: cur.glintColor, sweepWidth: cur.sweepWidth,
      sweepSpeed: cur.sweepSpeed, sweepDepth: cur.sweepDepth, sparkleScale: cur.sparkleScale, sparkleDensity: cur.sparkleDensity,
      sparkleSpeed: cur.sparkleSpeed, seed: cur.seed,
      targets: kit.attachedCount, attachedMaterials: kit.attachedCount,
      sweepCenter: round4(glintSweepCenterCPU(state.time, cur)),
    });
  }
  function getStats() {
    return Object.freeze({
      mappedUniforms: GLINT_UNIFORM_NAMES.length, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, autoDetached: kit.autoDetachedCount,
      drawCallsAdded: 0, lightsAdded: 0, meshesAdded: 0, geometries: 0, textures: 0, textureMemoryMB: 0, updates, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    let errors = 0;
    const mats = kit.attachedCount;
    try { kit.removeAll(); } catch (e) { errors += 1; }
    state.enabled = false;
    U.uGlintA.value.y = 0; U.uGlintA.value.z = 0;
    report = Object.freeze({ disposed: true, kind: 'gem_armor_glint', materials: mats, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }
  return {
    kind: 'gem_armor_glint', name: o.name, options: o, uniforms: U,
    attach(target) { if (state.disposed) return 0; return kit.attach(target); },
    detach(target) { if (state.disposed) return 0; return kit.detach(target); },
    hasMaterial(mat) { return kit.hasMaterial(mat); },
    setPreset: applyPreset, ...setters, update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ BossCastTelegraphRingV49 — 보스·영웅 시전 진행 게이지 링 (ShaderMaterial 1드로우콜)
   ════════════════════════════════════════════════════════════════════════ */
const RAW_CAST_PRESETS = {
  boss: {
    fillColor: '#ff7a45', trackColor: '#4a2a24', completeColor: '#ffe08a', cancelColor: '#ff4a3a',
    innerRadius: 0.72, outerRadius: 0.96, thickness: 0.045, tickCount: 24, fillOpacity: 0.85, trackOpacity: 0.35,
    flashSpread: 0.45, flashDuration: 0.55, pulseDepth: 0.18, pulseSpeed: 5.5,
  },
  hero: {
    fillColor: '#66d9ff', trackColor: '#1f3a4a', completeColor: '#c8f6ff', cancelColor: '#ff5a4a',
    innerRadius: 0.7, outerRadius: 0.94, thickness: 0.04, tickCount: 16, fillOpacity: 0.8, trackOpacity: 0.32,
    flashSpread: 0.42, flashDuration: 0.5, pulseDepth: 0.14, pulseSpeed: 4.2,
  },
  arcane: {
    fillColor: '#c79bff', trackColor: '#2e2442', completeColor: '#f0e0ff', cancelColor: '#ff5a4a',
    innerRadius: 0.68, outerRadius: 0.95, thickness: 0.042, tickCount: 12, fillOpacity: 0.82, trackOpacity: 0.34,
    flashSpread: 0.5, flashDuration: 0.65, pulseDepth: 0.24, pulseSpeed: 3.4,
  },
};
/** 프리셋 3종 — boss(적대 · 진홍) · hero(아군 · 청록) · arcane(마법 · 보라). */
export const CAST_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_CAST_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const CAST_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'boss', radius: 1.0, fadeNear: 14, fadeFar: 26, castDuration: 1.5, seed: 0, name: 'v49_cast_progress_ring' }, CAST_PRESETS.boss,
));
export const CAST_RANGES = Object.freeze({
  innerRadius: Object.freeze([0.3, 0.9]), outerRadius: Object.freeze([0.5, 1.0]), thickness: Object.freeze([0.005, 0.1]),
  tickCount: Object.freeze([4, 48]), fillOpacity: Object.freeze([0, 1]), trackOpacity: Object.freeze([0, 1]),
  flashSpread: Object.freeze([0.1, 1.0]), flashDuration: Object.freeze([0.1, 3]), pulseDepth: Object.freeze([0, 0.6]),
  pulseSpeed: Object.freeze([0, 10]), radius: Object.freeze([0.3, 3]), fadeNear: Object.freeze([1, 60]),
  fadeFar: Object.freeze([2, 120]), castDuration: Object.freeze([0.1, 20]), seed: Object.freeze([-100, 100]),
});
export const CAST_OPTION_KEYS = Object.freeze([
  'preset', 'fillColor', 'trackColor', 'completeColor', 'cancelColor', 'innerRadius', 'outerRadius', 'thickness', 'tickCount',
  'fillOpacity', 'trackOpacity', 'flashSpread', 'flashDuration', 'pulseDepth', 'pulseSpeed', 'radius', 'fadeNear', 'fadeFar',
  'castDuration', 'seed', 'name',
]);
export const CAST_RING_OPTION_KEYS = Object.freeze(['radius', 'footY', 'renderOrder']);
export const CAST_UNIFORM_NAMES = Object.freeze([
  'uCastTime', 'uCastProgress', 'uCastRingA', 'uCastRingB', 'uCastEnv', 'uCastPulse', 'uCastFillColor', 'uCastTrackColor', 'uCastFlashColor',
]);
export const CAST_STATE_CODES = Object.freeze({ active: 0, complete: 1, canceled: 2, idle: 3 });
export const CAST_RING_PROGRAM_KEY = 'v49-cast-progress-ring-1';
/** 플레인 반경 배율 — 셰이더 r 좌표 0..2.0 이 플레인 가장자리. 게이지 outer 0.96 ≈ 반지름 radius × 0.96. */
export const CAST_RING_PLANE_SCALE = 2.0;

export const CAST_RING_VERTEX_SHADER = [
  'varying vec2 vCastUv;',
  'varying vec3 vCastWorldPos;',
  'void main() {',
  '  vCastUv = uv;',
  '  vec4 v49CastWp = modelMatrix * vec4( position, 1.0 );',
  '  vCastWorldPos = v49CastWp.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * v49CastWp;',
  '}',
].join('\n');
export const CAST_RING_FRAGMENT_SHADER = [
  'uniform float uCastTime;',
  'uniform vec4 uCastProgress;', // (progress, enabled, stateCode, 0)
  'uniform vec4 uCastRingA;', // (innerRadius, outerRadius, thickness, tickCount)
  'uniform vec4 uCastRingB;', // (fillOpacity, trackOpacity, flashAge, flashMode)
  'uniform vec4 uCastEnv;', // (flashSpread, fadeNear, fadeFar, pulseDepth)
  'uniform vec4 uCastPulse;', // (pulseSpeed, seed, 0, 0)
  'uniform vec4 uCastFillColor;', // (linear rgb, 1)
  'uniform vec4 uCastTrackColor;', // (linear rgb, 1)
  'uniform vec4 uCastFlashColor;', // (linear rgb, 1)
  'varying vec2 vCastUv;',
  'varying vec3 vCastWorldPos;',
  'float v49CastFract( float x ) { return x - floor( x ); }',
  'float v49CastBand( float r, float c, float hw ) { return 1.0 - smoothstep( hw, hw * 2.0, abs( r - c ) ); }',
  'void main() {',
  '  vec2 p = ( vCastUv * 2.0 - 1.0 ) * 2.0;',
  '  float r = length( p );',
  '  if ( r > 2.0 ) discard;',
  '  float inner = uCastRingA.x;',
  '  float outer = uCastRingA.y;',
  '  float thick = max( uCastRingA.z, 0.004 );',
  '  float ang01 = v49CastFract( atan( p.x, p.y ) / 6.2831853 );',
  '  float prog = clamp( uCastProgress.x, 0.0, 1.0 );',
  '  float fillBand = v49CastBand( r, ( inner + outer ) * 0.5, ( outer - inner ) * 0.5 );',
  '  float inFill = step( ang01, prog );',
  '  float leadDist = abs( ang01 - prog );',
  '  leadDist = min( leadDist, 1.0 - leadDist );',
  '  float leadOn = step( 0.001, prog ) * step( prog, 0.999 );',
  '  float lead = ( 1.0 - smoothstep( 0.0, 0.025, leadDist ) ) * leadOn;',
  '  float tickBand = 1.0 - smoothstep( thick * 1.8, thick * 2.4, abs( r - ( outer + thick * 1.4 ) ) );',
  '  float tick = tickBand * ( 1.0 - smoothstep( 0.05, 0.12, abs( v49CastFract( ang01 * uCastRingA.w ) - 0.5 ) ) );',
  '  float pulse = 1.0 - uCastEnv.w + uCastEnv.w * ( 0.5 + 0.5 * sin( uCastTime * uCastPulse.x + uCastPulse.y * 2.1 ) );',
  '  float stateCode = uCastProgress.z;',
  '  float visible = ( stateCode < 2.5 ) ? 1.0 : 0.0;',
  '  float fillShow = ( stateCode > 1.5 ) ? 0.0 : 1.0;',
  '  float trackAlpha = ( fillBand * 0.55 + tick * 0.6 ) * uCastRingB.y;',
  '  float fillAlpha = fillBand * inFill * uCastRingB.x * ( 0.75 + 0.25 * pulse ) * fillShow;',
  '  float leadAlpha = fillBand * lead * uCastRingB.x * fillShow;',
  '  float flashAge = clamp( uCastRingB.z, 0.0, 1.0 );',
  '  float flashMode = uCastRingB.w;',
  '  float flash = 0.0;',
  '  if ( flashMode > 0.5 && flashAge > 0.0 ) {',
  '    float ft = 1.0 - flashAge;',
  '    float fc = mix( ( inner + outer ) * 0.5, outer * ( 1.0 + uCastEnv.x ), ft );',
  '    float fhw = thick * ( 2.2 - 1.4 * ft );',
  '    float fb = v49CastBand( r, fc, fhw );',
  '    if ( flashMode > 1.5 ) fb *= step( 0.5, v49CastFract( ang01 * 24.0 ) );',
  '    flash = fb * flashAge;',
  '  }',
  '  float dist = length( vCastWorldPos - cameraPosition );',
  '  float fade = 1.0 - smoothstep( uCastEnv.y, uCastEnv.z, dist );',
  '  float act = ( uCastProgress.y > 0.5 ? 1.0 : 0.0 ) * visible * fade;',
  '  float rawSum = trackAlpha + fillAlpha + leadAlpha + flash;',
  '  float alpha = clamp( rawSum, 0.0, 1.0 ) * act;',
  '  if ( alpha < 0.004 ) discard;',
  '  vec3 col = uCastTrackColor.rgb * trackAlpha + uCastFillColor.rgb * ( fillAlpha + leadAlpha ) + uCastFlashColor.rgb * flash;',
  '  col /= max( rawSum, 0.0001 );',
  '  gl_FragColor = vec4( col, alpha );',
  '}',
].join('\n');
export const CAST_RING_SHADER_SOURCES = Object.freeze({
  vertex: CAST_RING_VERTEX_SHADER, fragment: CAST_RING_FRAGMENT_SHADER, programKey: CAST_RING_PROGRAM_KEY,
});

/** ③ 옵션 정규화 — fail-closed. */
export function normalizeCastRingOptions(opts) {
  const label = 'castRing';
  const input = assertOptionKeys(opts, CAST_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? CAST_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(CAST_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = CAST_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(CAST_RANGES)) {
    const base = preset[k] === undefined ? CAST_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = (k === 'tickCount') ? readIntRange(v, CAST_RANGES[k], k, label) : readNumRange(v, CAST_RANGES[k], k, label);
  }
  for (const k of ['fillColor', 'trackColor', 'completeColor', 'cancelColor']) {
    o[k] = input[k] === undefined ? preset[k] : readHexColor(input[k], k, label);
  }
  o.name = readName(input.name, CAST_DEFAULTS.name, label);
  if (!(o.innerRadius < o.outerRadius)) throw new RangeError(label + ': innerRadius 는 outerRadius 보다 작아야 합니다');
  if (!(o.outerRadius <= 1)) throw new RangeError(label + ': outerRadius 는 1 이하여야 합니다');
  if (!(o.fadeNear < o.fadeFar)) throw new RangeError(label + ': fadeNear 는 fadeFar 보다 작아야 합니다');
  return Object.freeze(o);
}

/* ── ③ CPU 미러 ── */
const castBand = (r, c, hw) => 1 - sstep(hw, hw * 2, Math.abs(r - c));
/** 플래시 잔여량 1→0 — elapsed / flashDuration. */
export function castRingFlashAgeCPU(elapsed, flashDuration) {
  const d = isFiniteNum(flashDuration) && flashDuration > 0 ? flashDuration : 0.5;
  const e = isFiniteNum(elapsed) ? Math.max(0, elapsed) : 0;
  return clamp(1 - e / d, 0, 1);
}
/** 자동 진행률(elapsed / duration) — duration 0 이면 수동(0). */
export function castRingProgressCPU(elapsed, duration) {
  const d = isFiniteNum(duration) ? duration : 0;
  const e = isFiniteNum(elapsed) ? Math.max(0, elapsed) : 0;
  if (!(d > 0)) return 0;
  return clamp(e / d, 0, 1);
}
/** 시전 게이지 링 알파 CPU 미러 — 반지름 r(0..2) · 각 angleRad(atan2(x,y)) · time · opt · cast · dist. 셰이더와 같은 식. */
export function castRingSampleCPU(r, angleRad, time, opt, cast, dist) {
  const o = opt || CAST_DEFAULTS;
  const rr = clamp(isFiniteNum(r) ? r : 0, 0, 2);
  const ang = isFiniteNum(angleRad) ? angleRad : 0;
  const t = isFiniteNum(time) ? time : 0;
  const inner = o.innerRadius; const outer = o.outerRadius; const thick = Math.max(o.thickness, 0.004);
  const c = cast || {};
  const prog = clamp(isFiniteNum(c.progress) ? c.progress : 0, 0, 1);
  const stateCode = isFiniteNum(c.stateCode) ? c.stateCode : CAST_STATE_CODES.active;
  const enabled = c.enabled !== false;
  const flashAge = clamp(isFiniteNum(c.flashAge) ? c.flashAge : 0, 0, 1);
  const flashMode = isFiniteNum(c.flashMode) ? c.flashMode : 0;
  const ang01 = fract(ang / TAU);
  const fillBand = castBand(rr, (inner + outer) * 0.5, (outer - inner) * 0.5);
  const inFill = ang01 <= prog ? 1 : 0;
  let leadDist = Math.abs(ang01 - prog);
  leadDist = Math.min(leadDist, 1 - leadDist);
  const leadOn = (prog > 0.001 && prog < 0.999) ? 1 : 0;
  const lead = (1 - sstep(0, 0.025, leadDist)) * leadOn;
  const tickBand = 1 - sstep(thick * 1.8, thick * 2.4, Math.abs(rr - (outer + thick * 1.4)));
  const tick = tickBand * (1 - sstep(0.05, 0.12, Math.abs(fract(ang01 * o.tickCount) - 0.5)));
  const pulse = 1 - o.pulseDepth + o.pulseDepth * (0.5 + 0.5 * Math.sin(t * o.pulseSpeed + o.seed * 2.1));
  const visible = stateCode < 2.5 ? 1 : 0;
  const fillShow = stateCode > 1.5 ? 0 : 1;
  const trackAlpha = (fillBand * 0.55 + tick * 0.6) * o.trackOpacity;
  const fillAlpha = fillBand * inFill * o.fillOpacity * (0.75 + 0.25 * pulse) * fillShow;
  const leadAlpha = fillBand * lead * o.fillOpacity * fillShow;
  let flash = 0;
  if (flashMode > 0.5 && flashAge > 0) {
    const ft = 1 - flashAge;
    const fc = lerp((inner + outer) * 0.5, outer * (1 + o.flashSpread), ft);
    const fhw = thick * (2.2 - 1.4 * ft);
    let fb = castBand(rr, fc, fhw);
    if (flashMode > 1.5) fb *= fract(ang01 * 24) >= 0.5 ? 1 : 0;
    flash = fb * flashAge;
  }
  const fade = (dist === undefined || dist === null || !isFiniteNum(dist)) ? 1 : (1 - sstep(o.fadeNear, o.fadeFar, dist));
  const act = (enabled ? 1 : 0) * visible * fade;
  const rawSum = trackAlpha + fillAlpha + leadAlpha + flash;
  const alpha = clamp(rawSum, 0, 1) * act;
  return Object.freeze({
    fillBand: round4(fillBand), inFill, lead: round4(lead), tick: round4(tick), pulse: round4(pulse),
    trackAlpha: round4(trackAlpha * act), fillAlpha: round4(fillAlpha * act), leadAlpha: round4(leadAlpha * act),
    flash: round4(flash * act), alpha: round4(alpha), fade: round4(fade), visible,
  });
}

/* ── ③ 생성기 ── */
export function createCastProgressRing(THREE, opts) {
  const label = 'darkchoco_flicker_glint_cast_v49.createCastProgressRing';
  assertThree(THREE, ['Vector4', 'ShaderMaterial', 'PlaneGeometry', 'Mesh'], label);
  const o = normalizeCastRingOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  let ringGeometry = null;
  const rings = new Map(); // mesh → rec
  let ringSeq = 0;
  let defaultMesh = null;
  let updates = 0;
  let castsStarted = 0;
  let castsCompleted = 0;
  let castsCanceled = 0;
  let autoCompleted = 0;
  let report = null;

  function countByState(code) {
    let n = 0;
    for (const rec of rings.values()) if (rec.stateCode === code) n += 1;
    return n;
  }
  function createRingUniforms() {
    return {
      uCastTime: { value: 0 },
      uCastProgress: { value: new THREE.Vector4(0, 1, CAST_STATE_CODES.idle, 0) },
      uCastRingA: { value: new THREE.Vector4(cur.innerRadius, cur.outerRadius, cur.thickness, cur.tickCount) },
      uCastRingB: { value: new THREE.Vector4(cur.fillOpacity, cur.trackOpacity, 0, 0) },
      uCastEnv: { value: new THREE.Vector4(cur.flashSpread, cur.fadeNear, cur.fadeFar, cur.pulseDepth) },
      uCastPulse: { value: new THREE.Vector4(cur.pulseSpeed, cur.seed, 0, 0) },
      uCastFillColor: { value: new THREE.Vector4(...hexToLinear(cur.fillColor), 1) },
      uCastTrackColor: { value: new THREE.Vector4(...hexToLinear(cur.trackColor), 1) },
      uCastFlashColor: { value: new THREE.Vector4(...hexToLinear(cur.completeColor), 1) },
    };
  }
  function ensureRingGeometry() {
    if (!ringGeometry) ringGeometry = new THREE.PlaneGeometry(1, 1);
    return ringGeometry;
  }
  function updateRingUniforms(rec) {
    const U = rec.uniforms;
    U.uCastTime.value = state.time;
    U.uCastProgress.value.set(rec.progress, rec.enabled && state.enabled ? 1 : 0, rec.stateCode, 0);
    U.uCastRingA.value.set(cur.innerRadius, cur.outerRadius, cur.thickness, cur.tickCount);
    U.uCastRingB.value.set(cur.fillOpacity, cur.trackOpacity, rec.flashAge, rec.flashMode);
    U.uCastEnv.value.set(cur.flashSpread, cur.fadeNear, cur.fadeFar, cur.pulseDepth);
    U.uCastPulse.value.set(cur.pulseSpeed, cur.seed, 0, 0);
  }
  function createRing(ringOpts) {
    if (state.disposed) return null;
    const ro = ringOpts === undefined || ringOpts === null ? {} : assertOptionKeys(ringOpts, CAST_RING_OPTION_KEYS, label + '.createRing');
    const radius = ro.radius === undefined ? cur.radius : readNumRange(ro.radius, CAST_RANGES.radius, 'radius', label + '.createRing');
    const footY = ro.footY === undefined ? 0.02 : readNumRange(ro.footY, [-2, 5], 'footY', label + '.createRing');
    const renderOrder = ro.renderOrder === undefined ? 4 : readIntRange(ro.renderOrder, [-100, 1000], 'renderOrder', label + '.createRing');
    const uniforms = createRingUniforms();
    const material = new THREE.ShaderMaterial({
      name: 'v49_cast_progress_ring_mat', uniforms,
      vertexShader: CAST_RING_VERTEX_SHADER, fragmentShader: CAST_RING_FRAGMENT_SHADER,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    const mesh = new THREE.Mesh(ensureRingGeometry(), material);
    mesh.name = 'v49_cast_progress_ring';
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(radius * CAST_RING_PLANE_SCALE);
    mesh.position.y = footY;
    mesh.renderOrder = renderOrder;
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    const rec = {
      mesh, material, uniforms, progress: 0, stateCode: CAST_STATE_CODES.idle, flashAge: 0, flashElapsed: 0, flashMode: 0,
      duration: 0, elapsed: 0, radius, footY, enabled: true, seq: ++ringSeq,
    };
    rings.set(mesh, rec);
    defaultMesh = mesh;
    updateRingUniforms(rec);
    return mesh;
  }
  function attachRing(target, ringOpts) {
    if (state.disposed) return null;
    if (!target || target.isObject3D !== true || typeof target.add !== 'function') throw new TypeError(label + '.attachRing: Object3D(target) 가 필요합니다');
    const mesh = createRing(ringOpts);
    if (!mesh) return null;
    target.add(mesh);
    defaultMesh = mesh;
    return mesh;
  }
  function resolveRing(ref) {
    if (rings.size === 0) return null;
    if (ref === undefined || ref === null) return rings.get(defaultMesh) || rings.values().next().value || null;
    if (rings.has(ref)) return rings.get(ref);
    if (ref.isObject3D === true) {
      for (const rec of rings.values()) if (rec.mesh.parent === ref) return rec;
    }
    return null;
  }
  function dropRing(mesh) {
    const rec = rings.get(mesh);
    if (!rec) return 0;
    try { if (mesh.parent && typeof mesh.parent.remove === 'function') mesh.parent.remove(mesh); } catch (e) { /* noop */ }
    try { if (rec.material && typeof rec.material.dispose === 'function') rec.material.dispose(); } catch (e) { /* noop */ }
    rings.delete(mesh);
    if (defaultMesh === mesh) defaultMesh = rings.size ? rings.keys().next().value : null;
    return 1;
  }
  function detachRing(targetOrRing) {
    if (!targetOrRing) return 0;
    if (rings.has(targetOrRing)) return dropRing(targetOrRing);
    let removed = 0;
    if (targetOrRing.isObject3D === true) {
      for (const rec of Array.from(rings.values())) {
        if (rec.mesh.parent === targetOrRing) removed += dropRing(rec.mesh);
      }
    }
    return removed;
  }
  function triggerComplete(rec, auto) {
    rec.progress = 1;
    rec.stateCode = CAST_STATE_CODES.complete;
    rec.flashMode = 1;
    rec.flashAge = 1;
    rec.flashElapsed = 0;
    rec.duration = 0; rec.elapsed = 0;
    rec.uniforms.uCastFlashColor.value.set(...hexToLinear(cur.completeColor), 1);
    castsCompleted += 1;
    if (auto) autoCompleted += 1;
    updateRingUniforms(rec);
  }
  function triggerCancel(rec) {
    rec.stateCode = CAST_STATE_CODES.canceled;
    rec.flashMode = 2;
    rec.flashAge = 1;
    rec.flashElapsed = 0;
    rec.duration = 0; rec.elapsed = 0;
    rec.uniforms.uCastFlashColor.value.set(...hexToLinear(cur.cancelColor), 1);
    castsCanceled += 1;
    updateRingUniforms(rec);
  }
  function beginCast(ref, durationSec) {
    if (state.disposed) return null;
    let ringRef = ref; let dur = durationSec;
    if (typeof ref === 'number') { dur = ref; ringRef = undefined; }
    const rec = resolveRing(ringRef);
    if (!rec) return null;
    let duration;
    if (dur === undefined) duration = cur.castDuration;
    else if (!isFiniteNum(dur)) return null;
    else duration = clamp(dur, 0, 60);
    rec.progress = 0;
    rec.duration = duration;
    rec.elapsed = 0;
    rec.stateCode = CAST_STATE_CODES.active;
    rec.flashAge = 0; rec.flashElapsed = 0; rec.flashMode = 0;
    castsStarted += 1;
    updateRingUniforms(rec);
    return rec.mesh;
  }
  function setCastProgress(ref, progress) {
    if (state.disposed) return false;
    let ringRef = ref; let p = progress;
    if (typeof ref === 'number') { p = ref; ringRef = undefined; }
    const rec = resolveRing(ringRef);
    if (!rec || !isFiniteNum(p)) return false;
    rec.progress = clamp(p, 0, 1);
    rec.duration = 0; rec.elapsed = 0;
    rec.stateCode = CAST_STATE_CODES.active;
    rec.flashAge = 0; rec.flashElapsed = 0; rec.flashMode = 0;
    updateRingUniforms(rec);
    return true;
  }
  function completeCast(ref) {
    if (state.disposed) return null;
    const rec = resolveRing(ref);
    if (!rec) return null;
    triggerComplete(rec, false);
    return rec.mesh;
  }
  function cancelCast(ref) {
    if (state.disposed) return null;
    const rec = resolveRing(ref);
    if (!rec) return null;
    triggerCancel(rec);
    return rec.mesh;
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) {
      state.time += step;
      for (const rec of rings.values()) {
        if (rec.stateCode === CAST_STATE_CODES.active && rec.duration > 0) {
          rec.elapsed += step;
          rec.progress = castRingProgressCPU(rec.elapsed, rec.duration);
          if (rec.progress >= 1 - 1e-9) triggerComplete(rec, true);
        } else if (rec.stateCode === CAST_STATE_CODES.complete || rec.stateCode === CAST_STATE_CODES.canceled) {
          rec.flashElapsed += step;
          rec.flashAge = castRingFlashAgeCPU(rec.flashElapsed, cur.flashDuration);
          if (rec.flashAge <= 1e-9) {
            rec.flashAge = 0; rec.flashMode = 0; rec.stateCode = CAST_STATE_CODES.idle;
          }
        }
        updateRingUniforms(rec);
      }
    } else {
      for (const rec of rings.values()) updateRingUniforms(rec);
    }
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, rings: rings.size,
      active: countByState(CAST_STATE_CODES.active), complete: countByState(CAST_STATE_CODES.complete),
      canceled: countByState(CAST_STATE_CODES.canceled), idle: countByState(CAST_STATE_CODES.idle),
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    for (const rec of rings.values()) rec.uniforms.uCastTime.value = t;
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(CAST_PRESETS, name)) return false;
    const next = normalizeCastRingOptions(Object.assign({}, CAST_PRESETS[name], {
      radius: cur.radius, fadeNear: cur.fadeNear, fadeFar: cur.fadeFar, castDuration: cur.castDuration, seed: cur.seed, name: cur.name,
    }));
    Object.assign(cur, next);
    for (const rec of rings.values()) {
      rec.uniforms.uCastFillColor.value.set(...hexToLinear(next.fillColor), 1);
      rec.uniforms.uCastTrackColor.value.set(...hexToLinear(next.trackColor), 1);
      updateRingUniforms(rec);
    }
    state.preset = name;
    return true;
  }
  function resyncAll() {
    for (const rec of rings.values()) updateRingUniforms(rec);
  }
  function setRingRadius(ref, radius) {
    if (state.disposed) return false;
    let ringRef = ref; let r = radius;
    if (typeof ref === 'number') { r = ref; ringRef = undefined; }
    const rec = resolveRing(ringRef);
    if (!rec || !isFiniteNum(r)) return false;
    rec.radius = clamp(r, CAST_RANGES.radius[0], CAST_RANGES.radius[1]);
    rec.mesh.scale.setScalar(rec.radius * CAST_RING_PLANE_SCALE);
    return true;
  }
  const setters = {
    setFillColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.fillColor = hex; for (const rec of rings.values()) rec.uniforms.uCastFillColor.value.set(...hexToLinear(hex), 1); return true; },
    setTrackColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.trackColor = hex; for (const rec of rings.values()) rec.uniforms.uCastTrackColor.value.set(...hexToLinear(hex), 1); return true; },
    setCompleteColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.completeColor = hex; return true; },
    setCancelColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.cancelColor = hex; return true; },
    setFillOpacity(v) { if (!isFiniteNum(v)) return false; cur.fillOpacity = clamp(v, CAST_RANGES.fillOpacity[0], CAST_RANGES.fillOpacity[1]); resyncAll(); return true; },
    setTrackOpacity(v) { if (!isFiniteNum(v)) return false; cur.trackOpacity = clamp(v, CAST_RANGES.trackOpacity[0], CAST_RANGES.trackOpacity[1]); resyncAll(); return true; },
    setFlashSpread(v) { if (!isFiniteNum(v)) return false; cur.flashSpread = clamp(v, CAST_RANGES.flashSpread[0], CAST_RANGES.flashSpread[1]); resyncAll(); return true; },
    setFlashDuration(v) { if (!isFiniteNum(v)) return false; cur.flashDuration = clamp(v, CAST_RANGES.flashDuration[0], CAST_RANGES.flashDuration[1]); return true; },
    setPulseDepth(v) { if (!isFiniteNum(v)) return false; cur.pulseDepth = clamp(v, CAST_RANGES.pulseDepth[0], CAST_RANGES.pulseDepth[1]); resyncAll(); return true; },
    setPulseSpeed(v) { if (!isFiniteNum(v)) return false; cur.pulseSpeed = clamp(v, CAST_RANGES.pulseSpeed[0], CAST_RANGES.pulseSpeed[1]); resyncAll(); return true; },
    setInnerRadius(v) { if (!isFiniteNum(v)) return false; const x = clamp(v, CAST_RANGES.innerRadius[0], CAST_RANGES.innerRadius[1]); if (!(x < cur.outerRadius)) return false; cur.innerRadius = x; resyncAll(); return true; },
    setOuterRadius(v) { if (!isFiniteNum(v)) return false; const x = clamp(v, CAST_RANGES.outerRadius[0], CAST_RANGES.outerRadius[1]); if (!(x > cur.innerRadius)) return false; cur.outerRadius = x; resyncAll(); return true; },
    setThickness(v) { if (!isFiniteNum(v)) return false; cur.thickness = clamp(v, CAST_RANGES.thickness[0], CAST_RANGES.thickness[1]); resyncAll(); return true; },
    setTickCount(v) { if (!isFiniteNum(v)) return false; cur.tickCount = clamp(Math.round(v), CAST_RANGES.tickCount[0], CAST_RANGES.tickCount[1]); resyncAll(); return true; },
    setFadeNear(v) { if (!isFiniteNum(v)) return false; const x = clamp(v, CAST_RANGES.fadeNear[0], CAST_RANGES.fadeNear[1]); if (!(x < cur.fadeFar)) return false; cur.fadeNear = x; resyncAll(); return true; },
    setFadeFar(v) { if (!isFiniteNum(v)) return false; const x = clamp(v, CAST_RANGES.fadeFar[0], CAST_RANGES.fadeFar[1]); if (!(x > cur.fadeNear)) return false; cur.fadeFar = x; resyncAll(); return true; },
    setCastDuration(v) { if (!isFiniteNum(v)) return false; cur.castDuration = clamp(v, CAST_RANGES.castDuration[0], CAST_RANGES.castDuration[1]); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; resyncAll(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time),
      rings: rings.size, active: countByState(CAST_STATE_CODES.active), complete: countByState(CAST_STATE_CODES.complete),
      canceled: countByState(CAST_STATE_CODES.canceled), idle: countByState(CAST_STATE_CODES.idle),
      innerRadius: cur.innerRadius, outerRadius: cur.outerRadius, thickness: cur.thickness, tickCount: cur.tickCount,
      fillOpacity: cur.fillOpacity, trackOpacity: cur.trackOpacity, fillColor: cur.fillColor, trackColor: cur.trackColor,
      completeColor: cur.completeColor, cancelColor: cur.cancelColor, flashSpread: cur.flashSpread, flashDuration: cur.flashDuration,
      pulseDepth: cur.pulseDepth, pulseSpeed: cur.pulseSpeed, radius: cur.radius, fadeNear: cur.fadeNear, fadeFar: cur.fadeFar,
      castDuration: cur.castDuration, seed: cur.seed, disposed: state.disposed,
    });
  }
  function getRingState(ref) {
    const rec = resolveRing(ref);
    if (!rec) return null;
    const stateName = rec.stateCode === CAST_STATE_CODES.active ? 'active' : rec.stateCode === CAST_STATE_CODES.complete ? 'complete'
      : rec.stateCode === CAST_STATE_CODES.canceled ? 'canceled' : 'idle';
    return Object.freeze({
      state: stateName, stateCode: rec.stateCode, progress: round4(rec.progress), duration: round4(rec.duration), elapsed: round4(rec.elapsed),
      flashAge: round4(rec.flashAge), flashMode: rec.flashMode, radius: rec.radius, footY: rec.footY,
      uniforms: Object.freeze({
        time: round4(rec.uniforms.uCastTime.value), progress: rec.uniforms.uCastProgress.value.toArray(),
        ringA: rec.uniforms.uCastRingA.value.toArray(), ringB: rec.uniforms.uCastRingB.value.toArray(),
        env: rec.uniforms.uCastEnv.value.toArray(), pulse: rec.uniforms.uCastPulse.value.toArray(),
      }),
    });
  }
  function getStats() {
    return Object.freeze({
      rings: rings.size, ringDrawCalls: rings.size, drawCallsAdded: 0, lightsAdded: 0, textures: 0, textureMemoryMB: 0,
      geometries: ringGeometry ? 1 : 0, materials: rings.size, mappedUniforms: CAST_UNIFORM_NAMES.length,
      updates, castsStarted, castsCompleted, castsCanceled, autoCompleted, ringCreates: ringSeq, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true; state.enabled = false;
    let errors = 0;
    const count = rings.size;
    for (const rec of Array.from(rings.values())) {
      try { if (rec.mesh.parent && typeof rec.mesh.parent.remove === 'function') rec.mesh.parent.remove(rec.mesh); } catch (e) { errors += 1; }
      try { if (rec.material && typeof rec.material.dispose === 'function') rec.material.dispose(); } catch (e) { errors += 1; }
    }
    rings.clear();
    try { if (ringGeometry && typeof ringGeometry.dispose === 'function') ringGeometry.dispose(); } catch (e) { errors += 1; }
    ringGeometry = null; defaultMesh = null;
    report = Object.freeze({ disposed: true, kind: 'cast_progress_ring', rings: count, materials: count, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }
  return {
    kind: 'cast_progress_ring', name: o.name, options: o,
    createRing, attachRing, detachRing, beginCast, setCastProgress, completeCast, cancelCast,
    update, seek, getState, getRingState, getStats, dispose, setRingRadius,
    ...setters, setPreset: applyPreset,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const TorchCandleFlickerV49 = Object.freeze({
  id: 'TorchCandleFlickerV49', create: createTorchFlicker,
  presets: FLICKER_PRESETS, defaults: FLICKER_DEFAULTS, ranges: FLICKER_RANGES, optionKeys: FLICKER_OPTION_KEYS,
  octaves: FLICKER_OCTAVES, attachOptionKeys: FLICKER_ATTACH_OPTION_KEYS,
});
export const HeroArmorGemGlintV49 = Object.freeze({
  id: 'HeroArmorGemGlintV49', create: createGemArmorGlint,
  presets: GLINT_PRESETS, defaults: GLINT_DEFAULTS, ranges: GLINT_RANGES, optionKeys: GLINT_OPTION_KEYS,
  uniformNames: GLINT_UNIFORM_NAMES, shaderSources: GLINT_SHADER_SOURCES, patchKey: GLINT_PATCH_KEY, programKey: GLINT_PROGRAM_KEY,
});
export const BossCastTelegraphRingV49 = Object.freeze({
  id: 'BossCastTelegraphRingV49', create: createCastProgressRing,
  presets: CAST_PRESETS, defaults: CAST_DEFAULTS, ranges: CAST_RANGES, optionKeys: CAST_OPTION_KEYS,
  ringOptionKeys: CAST_RING_OPTION_KEYS, uniformNames: CAST_UNIFORM_NAMES, stateCodes: CAST_STATE_CODES,
  vertexShader: CAST_RING_VERTEX_SHADER, fragmentShader: CAST_RING_FRAGMENT_SHADER, shaderSources: CAST_RING_SHADER_SOURCES,
  programKey: CAST_RING_PROGRAM_KEY, planeScale: CAST_RING_PLANE_SCALE,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (다크뮤즈엔진 자동 검토 반영 — export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lifecycle', deps: Object.freeze([]) });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0, renderTargets: 0, extraLights: 0, drawCallsAddedPerFlicker: 0, drawCallsAddedPerRing: 1,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  FLICKER_OCTAVES, FLICKER_PRESETS, FLICKER_DEFAULTS, FLICKER_RANGES, FLICKER_OPTION_KEYS, FLICKER_ATTACH_OPTION_KEYS, FLICKER_ATTACH_RANGES,
  GLINT_PRESETS, GLINT_DEFAULTS, GLINT_RANGES, GLINT_OPTION_KEYS, GLINT_UNIFORM_NAMES, GLINT_SHADER_SOURCES, GLINT_PATCH_KEY, GLINT_PROGRAM_KEY,
  CAST_PRESETS, CAST_DEFAULTS, CAST_RANGES, CAST_OPTION_KEYS, CAST_RING_OPTION_KEYS, CAST_UNIFORM_NAMES, CAST_STATE_CODES, CAST_RING_PROGRAM_KEY,
  CAST_RING_VERTEX_SHADER, CAST_RING_FRAGMENT_SHADER, CAST_RING_SHADER_SOURCES, CAST_RING_PLANE_SCALE,
  TorchCandleFlickerV49, HeroArmorGemGlintV49, BossCastTelegraphRingV49,
  createTorchFlicker, createGemArmorGlint, createCastProgressRing,
  normalizeTorchFlickerOptions, normalizeGemGlintOptions, normalizeCastRingOptions,
  flickerOctaveCPU, flickerSampleCPU,
  injectGlintVertex, injectGlintFragment, glintSweepCenterCPU, glintSheenCPU, glintSparkleCPU, glintSparkleDotCPU, glintSampleCPU,
  castRingFlashAgeCPU, castRingProgressCPU, castRingSampleCPU,
});
export default DEFAULT_EXPORT;
