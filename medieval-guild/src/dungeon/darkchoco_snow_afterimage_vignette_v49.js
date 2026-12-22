// darkchoco_snow_afterimage_vignette_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.16 (차기 18탄)
//   「상향 법선 눈/모래/화산재 덮임 오버레이 · 대쉬 림 잔상 풀 · 전투 맥동 비네트」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~17탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · RenderTarget 0 · Math.random 없음 · DOM 없음 · 결정론.
//  · ① 은 MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치(드로우콜 추가 0 · 지오메트리 0 · 텍스처 0MB).
//  · ② 는 풀링된 THREE.Mesh(잔상 최대 4단 · 메시당 1드로우콜 · 공유 CapsuleGeometry 1 · 텍스처 0 · 라이트 0 · 핫패스 할당 0).
//  · ③ 은 화면공간 전체화면 쿼드 1개 + ShaderMaterial(1패스 · 1드로우콜 · RenderTarget 0 · 텍스처 0 · 라이트 0).
//
//  ■ ① SnowSandSlopeOverlayV49 — createSlopeOverlay(THREE, opts) — 2막·3막 확장용 상향 법선 눈/모래/화산재 덮임 셰이더
//    · 바위·지붕 윗면( worldNormal.y ↑ )에만 눈/모래/화산재가 자연스럽게 쌓이는 «상향 법선 마스크» 를
//      onBeforeCompile 인플레이스 패치 1드로우콜로 입힌다(재질 복제 0 · 드로우콜 추가 0 · 지오메트리 0 · 텍스처 0MB · 라이트 0 · RenderTarget 0).
//    · 버텍스: `#include <common>` 뒤 varying vec3 v49SnowWorld, v49SnowNormal ·
//      `#include <beginnormal_vertex>` 뒤 v49SnowNormal = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz) ·
//      `#include <begin_vertex>` 뒤 v49SnowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz.
//    · 프래그먼트: `#include <common>` 뒤 uniform 5(uSnowTime · uSnowA · uSnowB · uSnowC · uSnowColor) + varying + 절차 해시/값노이즈 ·
//      `#include <map_fragment>` 뒤:
//        up = clamp(normalize(v49SnowNormal).y, 0, 1) · p = world.xz·noiseScale + seed + driftSpeed·time·vec2(0.11, 0.07)
//        patch = clamp(mix(noise(p), noise(p·2.37 + (13.1,7.7) − driftSpeed·time·(0.17,0.13)), grain·0.55)·1.12, 0, 1)
//        thr = 1 − coverage·0.55 · edge = smoothstep(thr − softness, min(1, thr + softness), up)
//        patchMask = smoothstep(0.3, 0.78, patch) · cover = clamp(edge · mix(0.42, 1, patchMask) · amount · enabled, 0, 1)
//        diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor.rgb · (0.86 + 0.16·patch), cover)
//      `#include <roughnessmap_fragment>` 뒤 roughnessFactor = mix(roughnessFactor, 0.93, cover) ·
//      `#include <metalnessmap_fragment>` 뒤 metalnessFactor = mix(metalnessFactor, 0.0, cover) ·
//      `#include <emissivemap_fragment>` 뒤 눈/모래 반짝임(sparkle)을 totalEmissiveRadiance 에 가산(exp 없음 · 절제된 톤).
//      렌더 화면: 수직 벽면·아랫면은 원래 재질 그대로이고 윗면에만 결이 고운 덮임층이 패치지며 쌓인다.
//    · 프리셋 3종: snow(눈 · coverage 0.82 · softness 0.16 · amount 0.92 · noiseScale 0.55 · drift 0.35 · sparkle 0.35 · grain 0.6 · #eef4ff) ·
//      sand(모래 · 0.68 · 0.24 · 0.82 · 0.42 · 0.20 · 0.04 · 0.5 · #e2c184) ·
//      ash(화산재 · 0.74 · 0.20 · 0.88 · 0.50 · 0.30 · 0.08 · 0.72 · #7b746c).
//    · 옵션(fail-closed · 11종): preset · coverage · softness · amount · noiseScale · driftSpeed · sparkle · grain · color · seed · name.
//      불변식: coverage 0~1 · softness 0.01~0.8 · amount 0~1.5 · noiseScale 0.05~4 · driftSpeed 0~3 · sparkle 0~2 · grain 0~1 · seed −100~100.
//    · uniform 5: uSnowTime · uSnowA(coverage, softness, amount, noiseScale) · uSnowB(driftSpeed, sparkle, grain, enabled) ·
//      uSnowC(seed, 0, 0, 0) · uSnowColor(linear rgb, 1). 캐시 키 v49_slope_overlay_v1 · programKey v49-snow-slope-overlay-1.
//    · 런타임: attach(material|mesh|group|scene) · detach · setPreset · setCoverage · setSoftness · setAmount · setNoiseScale ·
//      setDriftSpeed · setSparkle · setGrain · setColor · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeSlopeOverlayOptions · injectSlopeVertex · injectSlopeFragment · snowHashCPU · snowNoiseCPU · snowSampleCPU.
//
//  ■ ② HeroDashAfterimageV49 — createDashAfterimage(THREE, opts) — 회피/대쉬/돌진 시 영웅 뒤 최대 4단 반투명 림 잔상 풀
//    · 생성 시 최대 4단(maxGhosts) 메시·재질을 미리 만들어 두고(풀링 · GC 0), trigger(source) 때 가장 오래된 슬롯을 재사용한다.
//      공유 CapsuleGeometry 1개(기본 radius 0.42 · length 1.24 · cap 4 · radial 12) · 잔상당 ShaderMaterial 1 · AdditiveBlending ·
//      depthWrite false · depthTest true · FrontSide · toneMapped false · renderOrder 5.
//    · 버텍스: world 위치(vGhostWorld) · world 법선(vGhostNormal) · 시선 벡터(vGhostView = cameraPosition − world) 전달.
//    · 프래그먼트(프레넬 림 잔상): fres = pow(1 − clamp(dot(n, v), 0, 1), rimPower) ·
//      fade = pow(clamp(1 − uGhostAge, 0, 1), fadePower) · band = 0.82 + 0.18·sin(world.y·9 + uGhostAge·6)
//      alpha = clamp((bodyAlpha + fres·(1 − bodyAlpha·0.5)) · opacity · fade · enabled, 0, 1) · alpha < 0.004 discard
//      col = mix(uGhostColor.rgb, uGhostRimColor.rgb, clamp(fres·1.15, 0, 1)) · band.
//      렌더 화면: 실루엣 가장자리(림)가 밝게 빛나며 뒤로 갈수록 투명하게 사라지는 잔상이 남는다.
//    · 수명 0.35s(기본 life · 0.05~1.5) 페이드 아웃 · update(dt≤0.25) 가 슬롯 age 를 진행시키고 age ≥ life 면 슬롯 회수(visible false).
//    · 프리셋 3종: dash(기본 · #4f9fe8/#c9ecff · opacity 0.55 · bodyAlpha 0.26 · rimPower 3.2 · fadePower 1.6 · life 0.35) ·
//      dodge(#4fd8a0/#d0ffe8 · 0.50 · 0.22 · 3.0 · 1.8 · 0.30) ·
//      charge(#ff9a3c/#ffe6b8 · 0.68 · 0.34 · 2.6 · 1.3 · 0.42).
//    · 옵션(fail-closed · 13종): preset · maxGhosts · life · opacity · bodyAlpha · color · rimColor · rimPower · fadePower · yOffset · scale · seed · name.
//      불변식: maxGhosts 1~4 정수 · life 0.05~1.5 · opacity 0.05~1 · bodyAlpha 0~1 · rimPower 1~8 · fadePower 0.2~4 · yOffset 0~3 · scale 0.2~3 · seed −100~100.
//    · uniform 5(슬롯별): uGhostAge · uGhostA(opacity, bodyAlpha, rimPower, fadePower) · uGhostB(enabled, life, 0, 0) ·
//      uGhostColor · uGhostRimColor. programKey v49-dash-afterimage-1.
//    · 런타임: attach(parent) · detach() · trigger(source[Object3D|Vector3|{x,y,z,yaw?,quaternion?,scale?}]) · clear() ·
//      setPreset · setLife · setOpacity · setBodyAlpha · setColor · setRimColor · setRimPower · setFadePower · setYOffset · setScale ·
//      setEnabled · update(dt≤0.25) · getState · getStats · stats · dispose(멱등).
//    · 순수 함수: normalizeAfterimageOptions · afterimageSampleCPU.
//
//  ■ ③ CombatPulseVignetteV49 — createCombatVignette(THREE, opts) — 피격·저체력·보스전 시네마틱 1패스 경량 비네트
//    · 화면공간 전체화면 쿼드 1개(PlaneGeometry(2,2) · OrthographicCamera(-1,1,1,-1,0,1) · ShaderMaterial 1패스 · 1드로우콜 ·
//      RenderTarget 0 · 텍스처 0 · depthTest false · depthWrite false · NormalBlending · toneMapped false · renderOrder 10).
//      render(renderer) 가 renderer.autoClear 를 잠시 false 로 두고 오버레이만 1패스 그린다(기존 화면 보존).
//    · 프래그먼트: p = uv·2 − 1 · p.x *= aspect · d = length(p) / length(vec2(aspect, 1))(네 모서리 = 1)
//        edge = pow(smoothstep(innerRadius, max(outerRadius, innerRadius + 0.001), d), curvePower) → 중앙 시야( d ≤ innerRadius ) alpha = 0.
//        심장박동(저체력): hbPh = fract(time·heartRate + seed·0.113) · lub = exp(−90·(hbPh−0.12)²) · dub = 0.55·exp(−160·(hbPh−0.31)²) ·
//                          beat = clamp(lub + dub, 0, 1) · lowAmt = lowHealth·(0.55 + 0.45·beat).
//        피격(붉은 맥동): hitAmt = hitPulse·(0.78 + 0.22·sin(time·34)).
//        보스전(가장자리 어둠): bossAmt = bossAmount·(0.86 + 0.14·sin(time·bossBreathRate + seed·0.37)).
//        redAmt = clamp(edge·(hitAmt + lowAmt), 0, 1) · darkAmt = clamp(edge·(bossAmt + lowAmt·0.22 + hitAmt·0.18), 0, 1)
//        alpha = clamp(darkAmt·0.92 + redAmt·0.85, 0, 1)·enabled · col = mix(uVigDark.rgb, uVigColor.rgb, redAmt / max(darkAmt + redAmt, 1e-4)).
//      렌더 화면: 중앙은 전혀 가리지 않고 가장자리만 붉게 맥동(피격/저체력)하거나 어둡게 가라앉는다(보스전).
//    · 저체력(<30% 기본 threshold): lowHealthAmount = smoothstep(threshold, threshold·0.25, health) · lowHealthStrength →
//      heartRate = lerp(heartRateBase, heartRateMax, lowHealthAmount / lowHealthStrength) 로 심박이 빨라진다.
//    · 프리셋 3종: standard(기본 · inner 0.46 · outer 0.98 · curve 1.25 · #ff3030/#04060b · hitDuration 0.45 · threshold 0.30 · lowStrength 0.8 ·
//                    boss 0.5 · heart 1.25→2.10 · breath 0.9) ·
//      cinematic(보스 시네마틱 · 0.40 · 1.0 · 1.1 · #ff2a2a/#02040a · boss 0.72 · heart 1.10→1.90 · breath 0.6) ·
//      hardcore(저체력 강조 · 0.42 · 0.95 · 1.4 · #ff1e1e/#08020a · hitDuration 0.55 · threshold 0.35 · lowStrength 1.0 · heart 1.45→2.40 · breath 1.2).
//    · 옵션(fail-closed · 16종): preset · innerRadius · outerRadius · curvePower · aspect · hitColor · darkColor · hitDuration ·
//      lowHealthThreshold · lowHealthStrength · bossStrength · heartRateBase · heartRateMax · bossBreathRate · seed · name.
//      불변식: innerRadius 0.1~0.9 · outerRadius 0.5~1.2(outer > inner) · curvePower 0.2~4 · aspect 0.25~4 · hitDuration 0.05~2 ·
//      lowHealthThreshold 0.05~0.6 · lowHealthStrength 0~1.5 · bossStrength 0~1.5 · heartRateBase 0.3~3 · heartRateMax 0.3~4 · bossBreathRate 0~3 · seed −100~100.
//    · uniform 6: uVigTime · uVigA(innerRadius, outerRadius, aspect, curvePower) · uVigB(hitPulse, lowHealth, bossAmount, enabled) ·
//      uVigC(heartRate, seed, bossBreathRate, 0) · uVigColor · uVigDark. programKey v49-combat-vignette-1.
//    · 런타임: pulse(strength?, duration?) · setHealth(ratio) · setBossMode(flag, strength?) · setBossStrength · setPreset ·
//      setInnerRadius · setOuterRadius · setCurvePower · setHitColor · setDarkColor · setHitDuration · setLowHealthThreshold ·
//      setLowHealthStrength · setHeartRateBase · setHeartRateMax · setBossBreathRate · setAspect · setEnabled · render(renderer) ·
//      update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등).
//    · 순수 함수: normalizeCombatVignetteOptions · vignetteSampleCPU.
//
//  ■ 통합 편의 메타
//    · BLOCK_META = { id, version, kind: 'lifecycle', deps: [] }
//    · BUDGET_META = { textureMemoryMB: 0, renderTargets: 0, extraLights: 0, drawCallsAddedPerSlopeOverlay: 0,
//                      drawCallsAddedPerAfterimageGhost: 1, drawCallsAddedPerVignette: 1, maxAfterimageGhosts: 4 }.
//
//  · 검증: qa/test_darkchoco_v49_part18.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part18_preview.html + qa/smoke_darkchoco_v49_part18.py (Playwright WebGL2 실렌더)
//  · 렌더 화면: ① 덮임 오버레이 3스테이션(snow 눈 · sand 모래 · ash 화산재) — 윗면만 덮이고 수직 벽면은 원재질
//              ② 대쉬 림 잔상 — 질주하는 기사 뒤 최대 4단 반투명 림 잔상 + 페이드 커브 차트
//              ③ 전투 비네트 3모드 — 피격 붉은 맥동 · 저체력(<30%) 심장박동 · 보스전 시네마틱 가장자리 어둠
//              ④ 통합 — 눈 덮인 성채 바위·지붕 + 대쉬 잔상 + 보스전 비네트가 함께 구동되는 2막·3막 확장 데모
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_snow_afterimage_vignette_v49';
export const MODULE_VERSION = '49.16.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const round4 = (v) => Math.round(v * 10000) / 10000;
const round3 = (v) => Math.round(v * 1000) / 1000;

/** a→b 구간 smoothstep(x). a === b 이면 계단. a > b 이면 내림 구간. */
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
   공용 onBeforeCompile 패치 키트 — 머티리얼 인플레이스 패치 (17탄 규격과 동일 계약)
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
  const isSupported = typeof cfg.isSupported === 'function' ? cfg.isSupported : isSupportedStandardMaterial;
  let patchSeq = 0;
  let compileCount = 0;
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupported(mat)) return false;
    const prevOB = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    records.set(mat, { onBeforeCompile: prevOB, customProgramCacheKey: prevKey });
    const patchId = ++patchSeq;
    mat.onBeforeCompile = function v49SnowPatchKitOnBeforeCompile(shader) {
      if (typeof prevOB === 'function') prevOB.call(this, shader);
      if (!shader) return;
      if (shader[cfg.shaderFlag] === patchId) return;
      shader[cfg.shaderFlag] = patchId;
      if (typeof cfg.injectVertex === 'function' && typeof shader.vertexShader === 'string') shader.vertexShader = cfg.injectVertex(shader.vertexShader);
      if (typeof cfg.injectFragment === 'function' && typeof shader.fragmentShader === 'string') shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
      if (!shader.uniforms) shader.uniforms = {};
      for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
      compileCount += 1;
    };
    mat.customProgramCacheKey = function v49SnowPatchKitCacheKey() {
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
   ■ ① SnowSandSlopeOverlayV49 — 상향 법선 눈/모래/화산재 덮임 오버레이 (1드로우콜·드로우콜 추가 0)
   ════════════════════════════════════════════════════════════════════════ */
const RAW_SLOPE_PRESETS = {
  snow: {
    coverage: 0.82, softness: 0.16, amount: 0.92, noiseScale: 0.55, driftSpeed: 0.35, sparkle: 0.35, grain: 0.6, color: '#eef4ff',
  },
  sand: {
    coverage: 0.68, softness: 0.24, amount: 0.82, noiseScale: 0.42, driftSpeed: 0.2, sparkle: 0.04, grain: 0.5, color: '#e2c184',
  },
  ash: {
    coverage: 0.74, softness: 0.2, amount: 0.88, noiseScale: 0.5, driftSpeed: 0.3, sparkle: 0.08, grain: 0.72, color: '#7b746c',
  },
};
/** 프리셋 3종 — snow(눈 · 기본) · sand(모래) · ash(화산재). */
export const SLOPE_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_SLOPE_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const SLOPE_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'snow', seed: 0, name: 'v49_slope_overlay' }, SLOPE_PRESETS.snow,
));
export const SLOPE_RANGES = Object.freeze({
  coverage: Object.freeze([0, 1]), softness: Object.freeze([0.01, 0.8]), amount: Object.freeze([0, 1.5]),
  noiseScale: Object.freeze([0.05, 4]), driftSpeed: Object.freeze([0, 3]), sparkle: Object.freeze([0, 2]),
  grain: Object.freeze([0, 1]), seed: Object.freeze([-100, 100]),
});
export const SLOPE_OPTION_KEYS = Object.freeze([
  'preset', 'coverage', 'softness', 'amount', 'noiseScale', 'driftSpeed', 'sparkle', 'grain', 'color', 'seed', 'name',
]);
export const SLOPE_UNIFORM_NAMES = Object.freeze(['uSnowTime', 'uSnowA', 'uSnowB', 'uSnowC', 'uSnowColor']);
export const SLOPE_PATCH_KEY = 'v49_slope_overlay_v1';
export const SLOPE_PROGRAM_KEY = 'v49-snow-slope-overlay-1';

const SLOPE_VERTEX_PARS = 'varying vec3 v49SnowWorld;\nvarying vec3 v49SnowNormal;';
const SLOPE_VERTEX_BODY_NORMAL = 'v49SnowNormal = normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz );';
const SLOPE_VERTEX_BODY_WORLD = 'v49SnowWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;';
const SLOPE_FRAGMENT_PARS = [
  'uniform float uSnowTime;',
  'uniform vec4 uSnowA;', // (coverage, softness, amount, noiseScale)
  'uniform vec4 uSnowB;', // (driftSpeed, sparkle, grain, enabled)
  'uniform vec4 uSnowC;', // (seed, 0, 0, 0)
  'uniform vec4 uSnowColor;', // (linear rgb, 1)
  'varying vec3 v49SnowWorld;',
  'varying vec3 v49SnowNormal;',
  'float v49SnowHash( vec2 p ) {',
  '  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );',
  '}',
  'float v49SnowNoise( vec2 p ) {',
  '  vec2 i = floor( p );',
  '  vec2 f = fract( p );',
  '  f = f * f * ( 3.0 - 2.0 * f );',
  '  float a = v49SnowHash( i );',
  '  float b = v49SnowHash( i + vec2( 1.0, 0.0 ) );',
  '  float c = v49SnowHash( i + vec2( 0.0, 1.0 ) );',
  '  float d = v49SnowHash( i + vec2( 1.0, 1.0 ) );',
  '  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );',
  '}',
].join('\n');
const SLOPE_FRAGMENT_BODY = [
  'float v49SnowUp = clamp( normalize( v49SnowNormal ).y, 0.0, 1.0 );',
  'vec2 v49SnowP = v49SnowWorld.xz * max( uSnowA.w, 0.01 ) + uSnowC.x + uSnowB.x * uSnowTime * vec2( 0.11, 0.07 );',
  'float v49SnowN1 = v49SnowNoise( v49SnowP );',
  'float v49SnowN2 = v49SnowNoise( v49SnowP * 2.37 + vec2( 13.1, 7.7 ) - uSnowB.x * uSnowTime * vec2( 0.17, 0.13 ) );',
  'float v49SnowPatch = clamp( mix( v49SnowN1, v49SnowN2, uSnowB.z * 0.55 ) * 1.12, 0.0, 1.0 );',
  'float v49SnowThr = 1.0 - uSnowA.x * 0.55;',
  'float v49SnowEdge = smoothstep( v49SnowThr - uSnowA.y, min( 1.0, v49SnowThr + uSnowA.y ), v49SnowUp );',
  'float v49SnowPatchMask = smoothstep( 0.3, 0.78, v49SnowPatch );',
  'float v49SnowCover = clamp( v49SnowEdge * mix( 0.42, 1.0, v49SnowPatchMask ) * uSnowA.z * uSnowB.w, 0.0, 1.0 );',
  'diffuseColor.rgb = mix( diffuseColor.rgb, uSnowColor.rgb * ( 0.86 + 0.16 * v49SnowPatch ), v49SnowCover );',
].join('\n');
const SLOPE_FRAGMENT_ROUGHNESS = 'roughnessFactor = mix( roughnessFactor, 0.93, v49SnowCover );';
const SLOPE_FRAGMENT_METALNESS = 'metalnessFactor = mix( metalnessFactor, 0.0, v49SnowCover );';
const SLOPE_FRAGMENT_EMISSIVE = [
  '{',
  '  vec2 v49SnowCell = floor( v49SnowWorld.xz * max( uSnowA.w, 0.01 ) * 18.0 );',
  '  float v49SnowSp = pow( v49SnowHash( v49SnowCell + floor( uSnowTime * 1.7 ) ), 16.0 );',
  '  totalEmissiveRadiance += uSnowColor.rgb * v49SnowSp * uSnowB.y * v49SnowCover * 0.9;',
  '}',
].join('\n');
export const SLOPE_SHADER_SOURCES = Object.freeze({
  vertexPars: SLOPE_VERTEX_PARS, vertexBodyNormal: SLOPE_VERTEX_BODY_NORMAL, vertexBodyWorld: SLOPE_VERTEX_BODY_WORLD,
  fragmentPars: SLOPE_FRAGMENT_PARS, fragmentBody: SLOPE_FRAGMENT_BODY, fragmentRoughness: SLOPE_FRAGMENT_ROUGHNESS,
  fragmentMetalness: SLOPE_FRAGMENT_METALNESS, fragmentEmissive: SLOPE_FRAGMENT_EMISSIVE,
  vertexAnchorPars: '#include <common>', vertexAnchorNormal: '#include <beginnormal_vertex>', vertexAnchorWorld: '#include <begin_vertex>',
  fragmentAnchorPars: '#include <common>', fragmentAnchorBody: '#include <map_fragment>',
  fragmentAnchorRoughness: '#include <roughnessmap_fragment>', fragmentAnchorMetalness: '#include <metalnessmap_fragment>',
  fragmentAnchorEmissive: '#include <emissivemap_fragment>',
  patchKey: SLOPE_PATCH_KEY, programKey: SLOPE_PROGRAM_KEY,
});

/** ① 옵션 정규화 — fail-closed. */
export function normalizeSlopeOverlayOptions(opts) {
  const label = 'slopeOverlay';
  const input = assertOptionKeys(opts, SLOPE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? SLOPE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(SLOPE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = SLOPE_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(SLOPE_RANGES)) {
    const base = preset[k] === undefined ? SLOPE_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, SLOPE_RANGES[k], k, label);
  }
  o.color = input.color === undefined ? preset.color : readHexColor(input.color, 'color', label);
  o.name = readName(input.name, SLOPE_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** 버텍스 주입 — common 뒤 varying · beginnormal_vertex 뒤 월드 법선 · begin_vertex 뒤 월드 좌표 (멱등 · 앵커 각 1개). */
export function injectSlopeVertex(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectSlopeVertex: vertex shader 문자열이 필요합니다');
  if (src.indexOf('v49SnowWorld') >= 0) return src;
  const aPars = SLOPE_SHADER_SOURCES.vertexAnchorPars;
  const aNormal = SLOPE_SHADER_SOURCES.vertexAnchorNormal;
  const aWorld = SLOPE_SHADER_SOURCES.vertexAnchorWorld;
  if (src.split(aPars).length - 1 !== 1) throw new Error('injectSlopeVertex: ' + aPars + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(aPars).length - 1) + ')');
  if (src.split(aNormal).length - 1 !== 1) throw new Error('injectSlopeVertex: ' + aNormal + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(aNormal).length - 1) + ')');
  if (src.split(aWorld).length - 1 !== 1) throw new Error('injectSlopeVertex: ' + aWorld + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(aWorld).length - 1) + ')');
  let out = src.replace(aPars, aPars + '\n' + SLOPE_VERTEX_PARS);
  out = out.replace(aNormal, aNormal + '\n' + SLOPE_VERTEX_BODY_NORMAL);
  out = out.replace(aWorld, aWorld + '\n' + SLOPE_VERTEX_BODY_WORLD);
  return out;
}
/** 프래그먼트 주입 — common 뒤 uniform 5+varying+노이즈 · map 뒤 덮임 마스크·알베도 · 러프/메탈 · emissive 뒤 반짝임 (멱등). */
export function injectSlopeFragment(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectSlopeFragment: fragment shader 문자열이 필요합니다');
  if (src.indexOf('uSnowA') >= 0) return src;
  const aPars = SLOPE_SHADER_SOURCES.fragmentAnchorPars;
  const aBody = SLOPE_SHADER_SOURCES.fragmentAnchorBody;
  const aRough = SLOPE_SHADER_SOURCES.fragmentAnchorRoughness;
  const aMetal = SLOPE_SHADER_SOURCES.fragmentAnchorMetalness;
  const aEmis = SLOPE_SHADER_SOURCES.fragmentAnchorEmissive;
  for (const a of [aPars, aBody, aRough, aMetal, aEmis]) {
    const c = src.split(a).length - 1;
    if (c !== 1) throw new Error('injectSlopeFragment: ' + a + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + c + ')');
  }
  let out = src.replace(aPars, aPars + '\n' + SLOPE_FRAGMENT_PARS);
  out = out.replace(aBody, aBody + '\n' + SLOPE_FRAGMENT_BODY);
  out = out.replace(aRough, aRough + '\n' + SLOPE_FRAGMENT_ROUGHNESS);
  out = out.replace(aMetal, aMetal + '\n' + SLOPE_FRAGMENT_METALNESS);
  out = out.replace(aEmis, aEmis + '\n' + SLOPE_FRAGMENT_EMISSIVE);
  return out;
}

/** ① 결정론 해시 0..1 — 셰이더 v49SnowHash 와 1:1(Math.random 없음). */
export function snowHashCPU(x, y) {
  const px = isFiniteNum(x) ? x : 0;
  const py = isFiniteNum(y) ? y : 0;
  return fract(Math.sin(px * 127.1 + py * 311.7) * 43758.5453);
}
/** ① 값 노이즈 0..1 — 셰이더 v49SnowNoise 와 1:1. */
export function snowNoiseCPU(x, y) {
  const px = isFiniteNum(x) ? x : 0;
  const py = isFiniteNum(y) ? y : 0;
  const ix = Math.floor(px); const iy = Math.floor(py);
  const fx0 = px - ix; const fy0 = py - iy;
  const fx = fx0 * fx0 * (3 - 2 * fx0);
  const fy = fy0 * fy0 * (3 - 2 * fy0);
  const a = snowHashCPU(ix, iy);
  const b = snowHashCPU(ix + 1, iy);
  const c = snowHashCPU(ix, iy + 1);
  const d = snowHashCPU(ix + 1, iy + 1);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}
/** ① CPU 미러 — 프래그먼트 셰이더 덮임 식과 1:1. normal: [x,y,z]|{x,y,z} · worldPos: [x,y,z]|{x,z}. */
export function snowSampleCPU(normal, worldPos, time, opt, seedOverride) {
  const o = opt || SLOPE_DEFAULTS;
  const g = (idx, key) => (Array.isArray(normal) ? normal[idx] : (normal && normal[key]) !== undefined ? normal[key] : 0);
  let nx = isFiniteNum(g(0, 'x')) ? g(0, 'x') : 0;
  let ny = isFiniteNum(g(1, 'y')) ? g(1, 'y') : 1;
  let nz = isFiniteNum(g(2, 'z')) ? g(2, 'z') : 0;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen > 0) { nx /= nLen; ny /= nLen; nz /= nLen; }
  const up = clamp(ny, 0, 1);
  const wp = (idx, key) => (Array.isArray(worldPos) ? worldPos[idx] : (worldPos && worldPos[key]) !== undefined ? worldPos[key] : 0);
  const wx = isFiniteNum(wp(0, 'x')) ? wp(0, 'x') : 0;
  const wz = isFiniteNum(wp(2, 'z')) ? wp(2, 'z') : 0;
  const t = isFiniteNum(time) ? time : 0;
  const coverage = isFiniteNum(o.coverage) ? clamp(o.coverage, 0, 1) : SLOPE_DEFAULTS.coverage;
  const softness = Math.max(isFiniteNum(o.softness) ? o.softness : SLOPE_DEFAULTS.softness, 0.01);
  const amount = isFiniteNum(o.amount) ? o.amount : 0;
  const noiseScale = Math.max(isFiniteNum(o.noiseScale) ? o.noiseScale : SLOPE_DEFAULTS.noiseScale, 0.01);
  const driftSpeed = isFiniteNum(o.driftSpeed) ? o.driftSpeed : 0;
  const grain = clamp(isFiniteNum(o.grain) ? o.grain : 0, 0, 1);
  const sparkle = isFiniteNum(o.sparkle) ? o.sparkle : 0;
  const seed = isFiniteNum(seedOverride) ? seedOverride : (isFiniteNum(o.seed) ? o.seed : 0);
  const enabledMul = o.enabled === false ? 0 : 1;
  const px = wx * noiseScale + seed + driftSpeed * t * 0.11;
  const pz = wz * noiseScale + seed + driftSpeed * t * 0.07;
  const n1 = snowNoiseCPU(px, pz);
  const n2 = snowNoiseCPU(px * 2.37 + 13.1 - driftSpeed * t * 0.17, pz * 2.37 + 7.7 - driftSpeed * t * 0.13);
  const patch = clamp(lerp(n1, n2, grain * 0.55) * 1.12, 0, 1);
  const thr = 1 - coverage * 0.55;
  const edge = sstep(thr - softness, Math.min(1, thr + softness), up);
  const patchMask = sstep(0.3, 0.78, patch);
  const cover = clamp(edge * lerp(0.42, 1, patchMask) * amount * enabledMul, 0, 1);
  const sp = Math.pow(snowHashCPU(Math.floor(wx * noiseScale * 18) + Math.floor(t * 1.7), Math.floor(wz * noiseScale * 18)), 16);
  const emissive = sp * sparkle * cover * 0.9;
  return Object.freeze({
    up: round4(up), n1: round4(n1), n2: round4(n2), patch: round4(patch), thr: round4(thr), edge: round4(edge),
    patchMask: round4(patchMask), cover: round4(cover), sparkle: round4(sp), emissive: round4(emissive),
  });
}

/* ── ① 생성기 ── */
export function createSlopeOverlay(THREE, opts) {
  const label = 'darkchoco_snow_afterimage_vignette_v49.createSlopeOverlay';
  assertThree(THREE, ['Vector4'], label);
  const o = normalizeSlopeOverlayOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const U = {
    uSnowTime: { value: 0 },
    uSnowA: { value: new THREE.Vector4(cur.coverage, cur.softness, cur.amount, cur.noiseScale) },
    uSnowB: { value: new THREE.Vector4(cur.driftSpeed, cur.sparkle, cur.grain, 1) },
    uSnowC: { value: new THREE.Vector4(cur.seed, 0, 0, 0) },
    uSnowColor: { value: new THREE.Vector4(...hexToLinear(cur.color), 1) },
  };
  const kit = createPatchKit({
    shaderFlag: '__v49SnowPatch', patchKey: SLOPE_PATCH_KEY, uniformNames: SLOPE_UNIFORM_NAMES, uniforms: U,
    injectVertex: injectSlopeVertex, injectFragment: injectSlopeFragment,
  });
  let updates = 0;
  let report = null;

  function syncUniforms() {
    U.uSnowTime.value = state.time;
    U.uSnowA.value.set(cur.coverage, cur.softness, cur.amount, cur.noiseScale);
    U.uSnowB.value.set(cur.driftSpeed, cur.sparkle, cur.grain, state.enabled ? 1 : 0);
    U.uSnowC.value.set(cur.seed, 0, 0, 0);
  }
  syncUniforms();

  function sample0() {
    return snowSampleCPU([0, 1, 0], [0, 0, 0], state.time, Object.assign({}, cur, { enabled: state.enabled }));
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) state.time += step;
    syncUniforms();
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, targets: kit.attachedCount, sample0: sample0(),
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    syncUniforms();
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(SLOPE_PRESETS, name)) return false;
    const next = normalizeSlopeOverlayOptions(Object.assign({}, SLOPE_PRESETS[name], { seed: cur.seed, name: cur.name }));
    Object.assign(cur, next);
    U.uSnowColor.value.set(...hexToLinear(next.color), 1);
    state.preset = name;
    syncUniforms();
    return true;
  }
  const setters = {
    setCoverage(v) { if (!isFiniteNum(v)) return false; cur.coverage = clamp(v, SLOPE_RANGES.coverage[0], SLOPE_RANGES.coverage[1]); syncUniforms(); return true; },
    setSoftness(v) { if (!isFiniteNum(v)) return false; cur.softness = clamp(v, SLOPE_RANGES.softness[0], SLOPE_RANGES.softness[1]); syncUniforms(); return true; },
    setAmount(v) { if (!isFiniteNum(v)) return false; cur.amount = clamp(v, SLOPE_RANGES.amount[0], SLOPE_RANGES.amount[1]); syncUniforms(); return true; },
    setNoiseScale(v) { if (!isFiniteNum(v)) return false; cur.noiseScale = clamp(v, SLOPE_RANGES.noiseScale[0], SLOPE_RANGES.noiseScale[1]); syncUniforms(); return true; },
    setDriftSpeed(v) { if (!isFiniteNum(v)) return false; cur.driftSpeed = clamp(v, SLOPE_RANGES.driftSpeed[0], SLOPE_RANGES.driftSpeed[1]); syncUniforms(); return true; },
    setSparkle(v) { if (!isFiniteNum(v)) return false; cur.sparkle = clamp(v, SLOPE_RANGES.sparkle[0], SLOPE_RANGES.sparkle[1]); syncUniforms(); return true; },
    setGrain(v) { if (!isFiniteNum(v)) return false; cur.grain = clamp(v, SLOPE_RANGES.grain[0], SLOPE_RANGES.grain[1]); syncUniforms(); return true; },
    setColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.color = hex; U.uSnowColor.value.set(...hexToLinear(hex), 1); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time),
      coverage: cur.coverage, softness: cur.softness, amount: cur.amount, noiseScale: cur.noiseScale,
      driftSpeed: cur.driftSpeed, sparkle: cur.sparkle, grain: cur.grain, color: cur.color, seed: cur.seed,
      targets: kit.attachedCount, attachedMaterials: kit.attachedCount, sample0: sample0(), disposed: state.disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      mappedUniforms: SLOPE_UNIFORM_NAMES.length, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount,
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
    U.uSnowA.value.z = 0; U.uSnowB.value.w = 0;
    report = Object.freeze({ disposed: true, kind: 'slope_overlay', materials: mats, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }
  return {
    kind: 'slope_overlay', name: o.name, options: o, uniforms: U,
    attach(target) { if (state.disposed) return 0; return kit.attach(target); },
    detach(target) { if (state.disposed) return 0; return kit.detach(target); },
    setPreset: applyPreset, ...setters, update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② HeroDashAfterimageV49 — 대쉬/회피/돌진 시 최대 4단 반투명 림 잔상 풀
   ════════════════════════════════════════════════════════════════════════ */
const RAW_AFTERIMAGE_PRESETS = {
  dash: { opacity: 0.55, bodyAlpha: 0.26, rimPower: 3.2, fadePower: 1.6, life: 0.35, color: '#4f9fe8', rimColor: '#c9ecff' },
  dodge: { opacity: 0.5, bodyAlpha: 0.22, rimPower: 3.0, fadePower: 1.8, life: 0.3, color: '#4fd8a0', rimColor: '#d0ffe8' },
  charge: { opacity: 0.68, bodyAlpha: 0.34, rimPower: 2.6, fadePower: 1.3, life: 0.42, color: '#ff9a3c', rimColor: '#ffe6b8' },
};
/** 프리셋 3종 — dash(기본 · 푸른 섬광) · dodge(초록 회피) · charge(주황 돌진). */
export const AFTERIMAGE_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_AFTERIMAGE_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const AFTERIMAGE_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'dash', maxGhosts: 4, yOffset: 1.08, scale: 1, seed: 0, name: 'v49_dash_afterimage' }, AFTERIMAGE_PRESETS.dash,
));
export const AFTERIMAGE_RANGES = Object.freeze({
  maxGhosts: Object.freeze([1, 4]), life: Object.freeze([0.05, 1.5]), opacity: Object.freeze([0.05, 1]),
  bodyAlpha: Object.freeze([0, 1]), rimPower: Object.freeze([1, 8]), fadePower: Object.freeze([0.2, 4]),
  yOffset: Object.freeze([0, 3]), scale: Object.freeze([0.2, 3]), seed: Object.freeze([-100, 100]),
});
export const AFTERIMAGE_OPTION_KEYS = Object.freeze([
  'preset', 'maxGhosts', 'life', 'opacity', 'bodyAlpha', 'color', 'rimColor', 'rimPower', 'fadePower', 'yOffset', 'scale', 'seed', 'name',
]);
export const AFTERIMAGE_UNIFORM_NAMES = Object.freeze([
  'uGhostAge', 'uGhostA', 'uGhostB', 'uGhostColor', 'uGhostRimColor',
]);
export const AFTERIMAGE_PROGRAM_KEY = 'v49-dash-afterimage-1';

export const AFTERIMAGE_VERTEX_SHADER = [
  'varying vec3 vGhostWorld;',
  'varying vec3 vGhostNormal;',
  'varying vec3 vGhostView;',
  'void main() {',
  '  vec4 v49Gwp = modelMatrix * vec4( position, 1.0 );',
  '  vGhostWorld = v49Gwp.xyz;',
  '  vGhostNormal = normalize( ( modelMatrix * vec4( normal, 0.0 ) ).xyz );',
  '  vGhostView = cameraPosition - v49Gwp.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * v49Gwp;',
  '}',
].join('\n');
export const AFTERIMAGE_FRAGMENT_SHADER = [
  'uniform float uGhostAge;',
  'uniform vec4 uGhostA;', // (opacity, bodyAlpha, rimPower, fadePower)
  'uniform vec4 uGhostB;', // (enabled, life, 0, 0)
  'uniform vec4 uGhostColor;', // (linear rgb, 1)
  'uniform vec4 uGhostRimColor;', // (linear rgb, 1)
  'varying vec3 vGhostWorld;',
  'varying vec3 vGhostNormal;',
  'varying vec3 vGhostView;',
  'void main() {',
  '  vec3 v49Gn = normalize( vGhostNormal );',
  '  vec3 v49Gv = normalize( vGhostView );',
  '  float v49Gfres = pow( 1.0 - clamp( dot( v49Gn, v49Gv ), 0.0, 1.0 ), max( uGhostA.z, 1.0 ) );',
  '  float v49Gfade = pow( clamp( 1.0 - uGhostAge, 0.0, 1.0 ), max( uGhostA.w, 0.1 ) );',
  '  float v49Gband = 0.82 + 0.18 * sin( vGhostWorld.y * 9.0 + uGhostAge * 6.0 );',
  '  float v49Galpha = clamp( ( uGhostA.y + v49Gfres * ( 1.0 - uGhostA.y * 0.5 ) ) * uGhostA.x * v49Gfade * uGhostB.x, 0.0, 1.0 );',
  '  if ( v49Galpha < 0.004 ) discard;',
  '  vec3 v49Gcol = mix( uGhostColor.rgb, uGhostRimColor.rgb, clamp( v49Gfres * 1.15, 0.0, 1.0 ) ) * v49Gband;',
  '  gl_FragColor = vec4( v49Gcol, v49Galpha );',
  '}',
].join('\n');
export const AFTERIMAGE_SHADER_SOURCES = Object.freeze({
  vertex: AFTERIMAGE_VERTEX_SHADER, fragment: AFTERIMAGE_FRAGMENT_SHADER, programKey: AFTERIMAGE_PROGRAM_KEY,
});

/** ② 옵션 정규화 — fail-closed. */
export function normalizeAfterimageOptions(opts) {
  const label = 'dashAfterimage';
  const input = assertOptionKeys(opts, AFTERIMAGE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? AFTERIMAGE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(AFTERIMAGE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = AFTERIMAGE_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(AFTERIMAGE_RANGES)) {
    const base = preset[k] === undefined ? AFTERIMAGE_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = (k === 'maxGhosts') ? readIntRange(v, AFTERIMAGE_RANGES[k], k, label) : readNumRange(v, AFTERIMAGE_RANGES[k], k, label);
  }
  o.color = input.color === undefined ? preset.color : readHexColor(input.color, 'color', label);
  o.rimColor = input.rimColor === undefined ? preset.rimColor : readHexColor(input.rimColor, 'rimColor', label);
  o.name = readName(input.name, AFTERIMAGE_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** ② CPU 미러 — 프래그먼트 프레넬 림 잔상 식과 1:1. ageNorm 0..1 · ndotv 0..1. */
export function afterimageSampleCPU(ageNorm, ndotv, opt) {
  const o = opt || AFTERIMAGE_DEFAULTS;
  const age = clamp(isFiniteNum(ageNorm) ? ageNorm : 0, 0, 1);
  const nv = clamp(isFiniteNum(ndotv) ? ndotv : 0, 0, 1);
  const opacity = isFiniteNum(o.opacity) ? o.opacity : AFTERIMAGE_DEFAULTS.opacity;
  const bodyAlpha = clamp(isFiniteNum(o.bodyAlpha) ? o.bodyAlpha : 0, 0, 1);
  const rimPower = Math.max(isFiniteNum(o.rimPower) ? o.rimPower : AFTERIMAGE_DEFAULTS.rimPower, 1);
  const fadePower = Math.max(isFiniteNum(o.fadePower) ? o.fadePower : AFTERIMAGE_DEFAULTS.fadePower, 0.1);
  const enabledMul = o.enabled === false ? 0 : 1;
  const fres = Math.pow(1 - nv, rimPower);
  const fade = Math.pow(clamp(1 - age, 0, 1), fadePower);
  const alpha = clamp((bodyAlpha + fres * (1 - bodyAlpha * 0.5)) * opacity * fade * enabledMul, 0, 1);
  const rimMix = clamp(fres * 1.15, 0, 1);
  return Object.freeze({
    age: round4(age), fresnel: round4(fres), fade: round4(fade), rimMix: round4(rimMix), alpha: round4(alpha),
  });
}

/* ── ② 생성기 ── */
export function createDashAfterimage(THREE, opts) {
  const label = 'darkchoco_snow_afterimage_vignette_v49.createDashAfterimage';
  assertThree(THREE, ['Vector3', 'Vector4', 'Quaternion', 'Group', 'Mesh', 'CapsuleGeometry', 'ShaderMaterial', 'AdditiveBlending'], label);
  const o = normalizeAfterimageOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const group = new THREE.Group();
  group.name = 'v49_dash_afterimage_pool';
  const geometry = new THREE.CapsuleGeometry(0.42, 1.24, 4, 12);
  geometry.name = 'v49_dash_afterimage_capsule';
  const slots = [];
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  let updates = 0;
  let triggers = 0;
  let recycles = 0;
  let clears = 0;
  let report = null;

  function syncSlotUniforms(slot) {
    const U = slot.uniforms;
    U.uGhostA.value.set(cur.opacity, cur.bodyAlpha, cur.rimPower, cur.fadePower);
    U.uGhostB.value.set(state.enabled ? 1 : 0, cur.life, 0, 0);
  }
  function refreshColors() {
    for (const slot of slots) {
      slot.uniforms.uGhostColor.value.set(...hexToLinear(cur.color), 1);
      slot.uniforms.uGhostRimColor.value.set(...hexToLinear(cur.rimColor), 1);
    }
  }
  for (let i = 0; i < cur.maxGhosts; i += 1) {
    const U = {
      uGhostAge: { value: 1 },
      uGhostA: { value: new THREE.Vector4(cur.opacity, cur.bodyAlpha, cur.rimPower, cur.fadePower) },
      uGhostB: { value: new THREE.Vector4(1, cur.life, 0, 0) },
      uGhostColor: { value: new THREE.Vector4(...hexToLinear(cur.color), 1) },
      uGhostRimColor: { value: new THREE.Vector4(...hexToLinear(cur.rimColor), 1) },
    };
    const material = new THREE.ShaderMaterial({
      name: 'v49_dash_afterimage_mat_' + i,
      uniforms: U,
      vertexShader: AFTERIMAGE_VERTEX_SHADER,
      fragmentShader: AFTERIMAGE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'v49_dash_afterimage_' + i;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    slots.push({ index: i, mesh, material, uniforms: U, active: false, age: cur.life });
  }
  const meshList = Object.freeze(slots.map((s) => s.mesh));

  function applyTransform(slot, px, py, pz, qx, qy, qz, qw, sx, sy, sz) {
    const mesh = slot.mesh;
    mesh.position.set(px, py + cur.yOffset * sy, pz);
    mesh.quaternion.set(qx, qy, qz, qw);
    mesh.scale.set(sx * cur.scale, sy * cur.scale, sz * cur.scale);
  }
  function trigger(source) {
    if (state.disposed || !state.enabled) return -1;
    let px; let py; let pz;
    let qx = 0; let qy = 0; let qz = 0; let qw = 1;
    let sx = 1; let sy = 1; let sz = 1;
    if (source && source.isObject3D === true) {
      if (typeof source.updateMatrixWorld === 'function') source.updateMatrixWorld(true);
      source.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
      px = tmpPos.x; py = tmpPos.y; pz = tmpPos.z;
      qx = tmpQuat.x; qy = tmpQuat.y; qz = tmpQuat.z; qw = tmpQuat.w;
      sx = tmpScale.x; sy = tmpScale.y; sz = tmpScale.z;
    } else if (Array.isArray(source) && source.length >= 3) {
      px = source[0]; py = source[1]; pz = source[2];
    } else if (source && typeof source === 'object') {
      px = source.x; py = source.y; pz = source.z;
      if (source.quaternion && isPlainObject(source.quaternion)) {
        qx = source.quaternion.x; qy = source.quaternion.y; qz = source.quaternion.z; qw = source.quaternion.w;
      } else if (isFiniteNum(source.yaw)) {
        tmpQuat.setFromAxisAngle(yAxis, source.yaw);
        qx = tmpQuat.x; qy = tmpQuat.y; qz = tmpQuat.z; qw = tmpQuat.w;
      }
      if (isFiniteNum(source.scale)) { sx = source.scale; sy = source.scale; sz = source.scale; }
      else if (source.scale && typeof source.scale === 'object') { sx = source.scale.x; sy = source.scale.y; sz = source.scale.z; }
    } else return -1;
    if (!isFiniteNum(px) || !isFiniteNum(py) || !isFiniteNum(pz)) return -1;
    if (!isFiniteNum(qx) || !isFiniteNum(qy) || !isFiniteNum(qz) || !isFiniteNum(qw)) return -1;
    if (!isFiniteNum(sx) || !isFiniteNum(sy) || !isFiniteNum(sz)) return -1;
    let slot = null;
    for (const s of slots) if (!s.active) { slot = s; break; }
    if (!slot) {
      let oldest = slots[0];
      for (const s of slots) if (s.age > oldest.age) oldest = s;
      slot = oldest;
      recycles += 1;
    }
    applyTransform(slot, px, py, pz, qx, qy, qz, qw, sx, sy, sz);
    slot.active = true;
    slot.age = 0;
    slot.mesh.visible = true;
    slot.uniforms.uGhostAge.value = 0;
    syncSlotUniforms(slot);
    triggers += 1;
    return slot.index;
  }
  function clear() {
    let n = 0;
    for (const s of slots) {
      if (s.active) n += 1;
      s.active = false;
      s.age = cur.life;
      s.mesh.visible = false;
      s.uniforms.uGhostAge.value = 1;
    }
    clears += 1;
    return n;
  }
  function attach(parent) {
    if (state.disposed) return null;
    if (!parent || parent.isObject3D !== true || typeof parent.add !== 'function') throw new TypeError(label + '.attach: parent Object3D 가 필요합니다');
    if (group.parent === parent) return group;
    if (group.parent && typeof group.parent.remove === 'function') group.parent.remove(group);
    parent.add(group);
    return group;
  }
  function detach() {
    if (!group.parent) return false;
    if (typeof group.parent.remove === 'function') group.parent.remove(group);
    return true;
  }
  function activeCount() {
    let n = 0;
    for (const s of slots) if (s.active) n += 1;
    return n;
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) {
      state.time += step;
      for (const s of slots) {
        if (!s.active) continue;
        s.age = Math.min(cur.life, s.age + step);
        if (s.age >= cur.life) { s.active = false; s.mesh.visible = false; }
        s.uniforms.uGhostAge.value = cur.life > 0 ? clamp(s.age / cur.life, 0, 1) : 1;
      }
    }
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, activeGhosts: activeCount(),
      maxGhosts: cur.maxGhosts, life: cur.life, ages: Object.freeze(slots.map((s) => round4(s.age))),
      active: Object.freeze(slots.map((s) => s.active)),
    });
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(AFTERIMAGE_PRESETS, name)) return false;
    const next = normalizeAfterimageOptions(Object.assign({}, AFTERIMAGE_PRESETS[name], {
      maxGhosts: cur.maxGhosts, yOffset: cur.yOffset, scale: cur.scale, seed: cur.seed, name: cur.name,
    }));
    Object.assign(cur, next);
    state.preset = name;
    for (const s of slots) {
      syncSlotUniforms(s);
      s.uniforms.uGhostAge.value = cur.life > 0 ? clamp(s.age / cur.life, 0, 1) : 1;
    }
    refreshColors();
    return true;
  }
  const setters = {
    setLife(v) {
      if (!isFiniteNum(v)) return false;
      cur.life = clamp(v, AFTERIMAGE_RANGES.life[0], AFTERIMAGE_RANGES.life[1]);
      for (const s of slots) {
        syncSlotUniforms(s);
        s.uniforms.uGhostAge.value = cur.life > 0 ? clamp(s.age / cur.life, 0, 1) : 1;
      }
      return true;
    },
    setOpacity(v) { if (!isFiniteNum(v)) return false; cur.opacity = clamp(v, AFTERIMAGE_RANGES.opacity[0], AFTERIMAGE_RANGES.opacity[1]); for (const s of slots) syncSlotUniforms(s); return true; },
    setBodyAlpha(v) { if (!isFiniteNum(v)) return false; cur.bodyAlpha = clamp(v, AFTERIMAGE_RANGES.bodyAlpha[0], AFTERIMAGE_RANGES.bodyAlpha[1]); for (const s of slots) syncSlotUniforms(s); return true; },
    setColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.color = hex; refreshColors(); return true; },
    setRimColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.rimColor = hex; refreshColors(); return true; },
    setRimPower(v) { if (!isFiniteNum(v)) return false; cur.rimPower = clamp(v, AFTERIMAGE_RANGES.rimPower[0], AFTERIMAGE_RANGES.rimPower[1]); for (const s of slots) syncSlotUniforms(s); return true; },
    setFadePower(v) { if (!isFiniteNum(v)) return false; cur.fadePower = clamp(v, AFTERIMAGE_RANGES.fadePower[0], AFTERIMAGE_RANGES.fadePower[1]); for (const s of slots) syncSlotUniforms(s); return true; },
    setYOffset(v) { if (!isFiniteNum(v)) return false; cur.yOffset = clamp(v, AFTERIMAGE_RANGES.yOffset[0], AFTERIMAGE_RANGES.yOffset[1]); return true; },
    setScale(v) { if (!isFiniteNum(v)) return false; cur.scale = clamp(v, AFTERIMAGE_RANGES.scale[0], AFTERIMAGE_RANGES.scale[1]); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; for (const s of slots) syncSlotUniforms(s); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time), maxGhosts: cur.maxGhosts,
      life: cur.life, opacity: cur.opacity, bodyAlpha: cur.bodyAlpha, color: cur.color, rimColor: cur.rimColor,
      rimPower: cur.rimPower, fadePower: cur.fadePower, yOffset: cur.yOffset, scale: cur.scale, seed: cur.seed,
      attached: group.parent !== null, activeGhosts: activeCount(), ages: Object.freeze(slots.map((s) => round4(s.age))),
      active: Object.freeze(slots.map((s) => s.active)), disposed: state.disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 1, maxDrawCalls: cur.maxGhosts, ghosts: cur.maxGhosts, meshes: cur.maxGhosts, geometries: 1,
      materials: cur.maxGhosts, mappedUniforms: AFTERIMAGE_UNIFORM_NAMES.length, textures: 0, textureMemoryMB: 0,
      lightsAdded: 0, updates, triggers, recycles, clears, poolRebuilds: 0, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    state.enabled = false;
    let errors = 0;
    try { detach(); } catch (e) { errors += 1; }
    for (const s of slots) {
      s.active = false;
      s.mesh.visible = false;
      try { group.remove(s.mesh); } catch (e) { errors += 1; }
      try { if (s.material && typeof s.material.dispose === 'function') s.material.dispose(); } catch (e) { errors += 1; }
    }
    try { if (geometry && typeof geometry.dispose === 'function') geometry.dispose(); } catch (e) { errors += 1; }
    report = Object.freeze({
      disposed: true, kind: 'dash_afterimage', ghosts: cur.maxGhosts, meshes: cur.maxGhosts, geometries: 1,
      materials: cur.maxGhosts, textures: 0, drawCallsAdded: 1, lightsAdded: 0, errors,
    });
    return report;
  }
  return {
    kind: 'dash_afterimage', name: o.name, options: o, group, geometry,
    get meshes() { return meshList; },
    get slots() { return slots; },
    attach, detach, trigger, clear, setPreset: applyPreset, ...setters, update, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ CombatPulseVignetteV49 — 피격·저체력·보스전 시네마틱 1패스 경량 비네트
   ════════════════════════════════════════════════════════════════════════ */
const RAW_VIGNETTE_PRESETS = {
  standard: {
    innerRadius: 0.46, outerRadius: 0.98, curvePower: 1.25, hitColor: '#ff3030', darkColor: '#04060b',
    hitDuration: 0.45, lowHealthThreshold: 0.3, lowHealthStrength: 0.8, bossStrength: 0.5,
    heartRateBase: 1.25, heartRateMax: 2.1, bossBreathRate: 0.9,
  },
  cinematic: {
    innerRadius: 0.4, outerRadius: 1.0, curvePower: 1.1, hitColor: '#ff2a2a', darkColor: '#02040a',
    hitDuration: 0.5, lowHealthThreshold: 0.3, lowHealthStrength: 0.85, bossStrength: 0.72,
    heartRateBase: 1.1, heartRateMax: 1.9, bossBreathRate: 0.6,
  },
  hardcore: {
    innerRadius: 0.42, outerRadius: 0.95, curvePower: 1.4, hitColor: '#ff1e1e', darkColor: '#08020a',
    hitDuration: 0.55, lowHealthThreshold: 0.35, lowHealthStrength: 1.0, bossStrength: 0.55,
    heartRateBase: 1.45, heartRateMax: 2.4, bossBreathRate: 1.2,
  },
};
/** 프리셋 3종 — standard(기본) · cinematic(보스 시네마틱) · hardcore(저체력 강조). */
export const VIGNETTE_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_VIGNETTE_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const VIGNETTE_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'standard', aspect: 1.7778, seed: 0, name: 'v49_combat_vignette' }, VIGNETTE_PRESETS.standard,
));
export const VIGNETTE_RANGES = Object.freeze({
  innerRadius: Object.freeze([0.1, 0.9]), outerRadius: Object.freeze([0.5, 1.2]), curvePower: Object.freeze([0.2, 4]),
  aspect: Object.freeze([0.25, 4]), hitDuration: Object.freeze([0.05, 2]), lowHealthThreshold: Object.freeze([0.05, 0.6]),
  lowHealthStrength: Object.freeze([0, 1.5]), bossStrength: Object.freeze([0, 1.5]), heartRateBase: Object.freeze([0.3, 3]),
  heartRateMax: Object.freeze([0.3, 4]), bossBreathRate: Object.freeze([0, 3]), seed: Object.freeze([-100, 100]),
});
export const VIGNETTE_OPTION_KEYS = Object.freeze([
  'preset', 'innerRadius', 'outerRadius', 'curvePower', 'aspect', 'hitColor', 'darkColor', 'hitDuration',
  'lowHealthThreshold', 'lowHealthStrength', 'bossStrength', 'heartRateBase', 'heartRateMax', 'bossBreathRate', 'seed', 'name',
]);
export const VIGNETTE_UNIFORM_NAMES = Object.freeze(['uVigTime', 'uVigA', 'uVigB', 'uVigC', 'uVigColor', 'uVigDark']);
export const VIGNETTE_PROGRAM_KEY = 'v49-combat-vignette-1';
export const VIGNETTE_MODES = Object.freeze(['hit', 'lowHealth', 'boss']);

export const VIGNETTE_VERTEX_SHADER = [
  'varying vec2 vVigUv;',
  'void main() {',
  '  vVigUv = uv;',
  '  gl_Position = vec4( position.xy, 0.0, 1.0 );',
  '}',
].join('\n');
export const VIGNETTE_FRAGMENT_SHADER = [
  'uniform float uVigTime;',
  'uniform vec4 uVigA;', // (innerRadius, outerRadius, aspect, curvePower)
  'uniform vec4 uVigB;', // (hitPulse, lowHealth, bossAmount, enabled)
  'uniform vec4 uVigC;', // (heartRate, seed, bossBreathRate, 0)
  'uniform vec4 uVigColor;', // (linear rgb, 1)
  'uniform vec4 uVigDark;', // (linear rgb, 1)
  'varying vec2 vVigUv;',
  'void main() {',
  '  vec2 v49Vp = vVigUv * 2.0 - 1.0;',
  '  v49Vp.x *= uVigA.z;',
  '  float v49Vd = length( v49Vp ) / max( length( vec2( uVigA.z, 1.0 ) ), 0.001 );',
  '  float v49Vedge = smoothstep( uVigA.x, max( uVigA.y, uVigA.x + 0.001 ), v49Vd );',
  '  v49Vedge = pow( v49Vedge, max( uVigA.w, 0.05 ) );',
  '  float v49Vph = fract( uVigTime * uVigC.x + uVigC.y * 0.113 );',
  '  float v49Vlub = exp( -90.0 * ( v49Vph - 0.12 ) * ( v49Vph - 0.12 ) );',
  '  float v49Vdub = 0.55 * exp( -160.0 * ( v49Vph - 0.31 ) * ( v49Vph - 0.31 ) );',
  '  float v49Vbeat = clamp( v49Vlub + v49Vdub, 0.0, 1.0 );',
  '  float v49Vlow = uVigB.y * ( 0.55 + 0.45 * v49Vbeat );',
  '  float v49Vhit = uVigB.x * ( 0.78 + 0.22 * sin( uVigTime * 34.0 ) );',
  '  float v49Vboss = uVigB.z * ( 0.86 + 0.14 * sin( uVigTime * uVigC.z + uVigC.y * 0.37 ) );',
  '  float v49Vred = clamp( v49Vedge * ( v49Vhit + v49Vlow ), 0.0, 1.0 );',
  '  float v49Vdark = clamp( v49Vedge * ( v49Vboss + v49Vlow * 0.22 + v49Vhit * 0.18 ), 0.0, 1.0 );',
  '  float v49Valpha = clamp( v49Vdark * 0.92 + v49Vred * 0.85, 0.0, 1.0 ) * uVigB.w;',
  '  if ( v49Valpha < 0.004 ) discard;',
  '  float v49Vmix = clamp( v49Vred / max( v49Vdark + v49Vred, 0.0001 ), 0.0, 1.0 );',
  '  gl_FragColor = vec4( mix( uVigDark.rgb, uVigColor.rgb, v49Vmix ), v49Valpha );',
  '}',
].join('\n');
export const VIGNETTE_SHADER_SOURCES = Object.freeze({
  vertex: VIGNETTE_VERTEX_SHADER, fragment: VIGNETTE_FRAGMENT_SHADER, programKey: VIGNETTE_PROGRAM_KEY,
});

/** ③ 옵션 정규화 — fail-closed. outerRadius > innerRadius 불변식. */
export function normalizeCombatVignetteOptions(opts) {
  const label = 'combatVignette';
  const input = assertOptionKeys(opts, VIGNETTE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? VIGNETTE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(VIGNETTE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = VIGNETTE_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(VIGNETTE_RANGES)) {
    const base = preset[k] === undefined ? VIGNETTE_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, VIGNETTE_RANGES[k], k, label);
  }
  if (o.outerRadius <= o.innerRadius) throw new RangeError(label + ': outerRadius 는 innerRadius 보다 커야 합니다');
  o.hitColor = input.hitColor === undefined ? preset.hitColor : readHexColor(input.hitColor, 'hitColor', label);
  o.darkColor = input.darkColor === undefined ? preset.darkColor : readHexColor(input.darkColor, 'darkColor', label);
  o.name = readName(input.name, VIGNETTE_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** ③ CPU 미러 — 프래그먼트 비네트 식과 1:1. uv 0..1 · frame { hitPulse, lowHealth, boss, enabled, heartRate? }. */
export function vignetteSampleCPU(u, v, time, opt, frame) {
  const o = opt || VIGNETTE_DEFAULTS;
  const f = frame || {};
  const uu = clamp(isFiniteNum(u) ? u : 0.5, 0, 1);
  const vv = clamp(isFiniteNum(v) ? v : 0.5, 0, 1);
  const t = isFiniteNum(time) ? time : 0;
  const inner = isFiniteNum(o.innerRadius) ? o.innerRadius : VIGNETTE_DEFAULTS.innerRadius;
  const outer = isFiniteNum(o.outerRadius) ? o.outerRadius : VIGNETTE_DEFAULTS.outerRadius;
  const aspect = isFiniteNum(o.aspect) ? o.aspect : VIGNETTE_DEFAULTS.aspect;
  const curvePower = isFiniteNum(o.curvePower) ? o.curvePower : VIGNETTE_DEFAULTS.curvePower;
  const seed = isFiniteNum(o.seed) ? o.seed : 0;
  const bossBreathRate = isFiniteNum(o.bossBreathRate) ? o.bossBreathRate : 0;
  const lowStrength = isFiniteNum(o.lowHealthStrength) ? o.lowHealthStrength : VIGNETTE_DEFAULTS.lowHealthStrength;
  const hitPulse = clamp(isFiniteNum(f.hitPulse) ? f.hitPulse : 0, 0, 2);
  const lowHealth = clamp(isFiniteNum(f.lowHealth) ? f.lowHealth : 0, 0, 2);
  const bossAmount = clamp(isFiniteNum(f.boss) ? f.boss : 0, 0, 2);
  const enabledMul = f.enabled === false ? 0 : 1;
  const lowNorm = lowStrength > 0 ? clamp(lowHealth / lowStrength, 0, 1) : 0;
  const heartRate = isFiniteNum(f.heartRate) ? f.heartRate
    : lerp(isFiniteNum(o.heartRateBase) ? o.heartRateBase : VIGNETTE_DEFAULTS.heartRateBase,
      isFiniteNum(o.heartRateMax) ? o.heartRateMax : VIGNETTE_DEFAULTS.heartRateMax, lowNorm);
  const px = (uu * 2 - 1) * aspect;
  const py = vv * 2 - 1;
  const d = Math.hypot(px, py) / Math.max(Math.hypot(aspect, 1), 0.001);
  let edge = sstep(inner, Math.max(outer, inner + 0.001), d);
  edge = Math.pow(edge, Math.max(curvePower, 0.05));
  const hbPh = fract(t * heartRate + seed * 0.113);
  const lub = Math.exp(-90 * (hbPh - 0.12) * (hbPh - 0.12));
  const dub = 0.55 * Math.exp(-160 * (hbPh - 0.31) * (hbPh - 0.31));
  const beat = clamp(lub + dub, 0, 1);
  const lowAmt = lowHealth * (0.55 + 0.45 * beat);
  const hitAmt = hitPulse * (0.78 + 0.22 * Math.sin(t * 34));
  const bossAmt = bossAmount * (0.86 + 0.14 * Math.sin(t * bossBreathRate + seed * 0.37));
  const redAmt = clamp(edge * (hitAmt + lowAmt), 0, 1);
  const darkAmt = clamp(edge * (bossAmt + lowAmt * 0.22 + hitAmt * 0.18), 0, 1);
  const alpha = clamp(darkAmt * 0.92 + redAmt * 0.85, 0, 1) * enabledMul;
  const mixT = clamp(redAmt / Math.max(darkAmt + redAmt, 0.0001), 0, 1);
  return Object.freeze({
    d: round4(d), edge: round4(edge), beat: round4(beat), lowAmt: round4(lowAmt), hitAmt: round4(hitAmt),
    bossAmt: round4(bossAmt), redAmt: round4(redAmt), darkAmt: round4(darkAmt), alpha: round4(alpha), mixT: round4(mixT),
  });
}

/* ── ③ 생성기 ── */
export function createCombatVignette(THREE, opts) {
  const label = 'darkchoco_snow_afterimage_vignette_v49.createCombatVignette';
  assertThree(THREE, ['Vector2', 'Vector4', 'PlaneGeometry', 'ShaderMaterial', 'Mesh', 'Scene', 'OrthographicCamera', 'NormalBlending'], label);
  const o = normalizeCombatVignetteOptions(opts);
  const cur = Object.assign({}, o);
  const state = {
    preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false,
    aspect: cur.aspect, healthRatio: 1, lowHealthAmount: 0, heartRate: cur.heartRateBase,
    hitActive: false, hitAge: 0, hitStrength: 0, hitDuration: cur.hitDuration, bossAmount: 0,
  };
  const U = {
    uVigTime: { value: 0 },
    uVigA: { value: new THREE.Vector4(cur.innerRadius, cur.outerRadius, state.aspect, cur.curvePower) },
    uVigB: { value: new THREE.Vector4(0, 0, 0, 1) },
    uVigC: { value: new THREE.Vector4(state.heartRate, cur.seed, cur.bossBreathRate, 0) },
    uVigColor: { value: new THREE.Vector4(...hexToLinear(cur.hitColor), 1) },
    uVigDark: { value: new THREE.Vector4(...hexToLinear(cur.darkColor), 1) },
  };
  const geometry = new THREE.PlaneGeometry(2, 2);
  geometry.name = 'v49_combat_vignette_quad';
  const material = new THREE.ShaderMaterial({
    name: 'v49_combat_vignette_mat',
    uniforms: U,
    vertexShader: VIGNETTE_VERTEX_SHADER,
    fragmentShader: VIGNETTE_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'v49_combat_vignette';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  const scene = new THREE.Scene();
  scene.name = 'v49_combat_vignette_scene';
  scene.add(mesh);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tmpSize = new THREE.Vector2();
  let updates = 0;
  let pulses = 0;
  let renders = 0;
  let report = null;

  function currentHitPulse() {
    if (!state.hitActive) return 0;
    return state.hitStrength * clamp(1 - state.hitAge / state.hitDuration, 0, 1);
  }
  function computeLowHealth(ratio) {
    return sstep(cur.lowHealthThreshold, cur.lowHealthThreshold * 0.25, ratio) * cur.lowHealthStrength;
  }
  function updateHeartRate() {
    const lowNorm = cur.lowHealthStrength > 0 ? clamp(state.lowHealthAmount / cur.lowHealthStrength, 0, 1) : 0;
    state.heartRate = lerp(cur.heartRateBase, cur.heartRateMax, lowNorm);
  }
  function syncUniforms() {
    U.uVigTime.value = state.time;
    U.uVigA.value.set(cur.innerRadius, cur.outerRadius, state.aspect, cur.curvePower);
    U.uVigB.value.set(currentHitPulse(), state.lowHealthAmount, state.bossAmount, state.enabled ? 1 : 0);
    U.uVigC.value.set(state.heartRate, cur.seed, cur.bossBreathRate, 0);
  }
  syncUniforms();

  function pulse(strength, duration) {
    if (state.disposed) return false;
    const st = strength === undefined ? 1 : strength;
    if (!isFiniteNum(st)) return false;
    let dur = duration === undefined ? cur.hitDuration : duration;
    if (!isFiniteNum(dur) || dur <= 0) return false;
    dur = clamp(dur, 0.05, 2);
    state.hitStrength = clamp(st, 0, 1.5);
    state.hitDuration = dur;
    state.hitAge = 0;
    state.hitActive = state.hitStrength > 0 && state.enabled;
    pulses += 1;
    syncUniforms();
    return true;
  }
  function setHealth(ratio) {
    if (state.disposed || !isFiniteNum(ratio)) return false;
    state.healthRatio = clamp(ratio, 0, 1);
    state.lowHealthAmount = computeLowHealth(state.healthRatio);
    updateHeartRate();
    syncUniforms();
    return true;
  }
  function setBossMode(flag, strength) {
    if (state.disposed || typeof flag !== 'boolean') return false;
    if (strength !== undefined && !isFiniteNum(strength)) return false;
    state.bossAmount = flag ? clamp(strength === undefined ? cur.bossStrength : strength, 0, 1.5) : 0;
    syncUniforms();
    return true;
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) {
      state.time += step;
      if (state.hitActive) {
        state.hitAge = Math.min(state.hitDuration, state.hitAge + step);
        if (state.hitAge >= state.hitDuration) state.hitActive = false;
      }
    }
    syncUniforms();
    const modes = [];
    if (currentHitPulse() > 0) modes.push('hit');
    if (state.lowHealthAmount > 0) modes.push('lowHealth');
    if (state.bossAmount > 0) modes.push('boss');
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, hitPulse: round4(currentHitPulse()),
      hitAge: round4(state.hitAge), hitActive: state.hitActive, lowHealthAmount: round4(state.lowHealthAmount),
      healthRatio: round4(state.healthRatio), heartRate: round4(state.heartRate), bossAmount: round4(state.bossAmount),
      modes: Object.freeze(modes),
    });
  }
  function seek(t) {
    if (state.disposed || !isFiniteNum(t) || t < 0) return false;
    state.time = t;
    syncUniforms();
    return true;
  }
  function setAspect(v) {
    if (!isFiniteNum(v)) return false;
    state.aspect = clamp(v, VIGNETTE_RANGES.aspect[0], VIGNETTE_RANGES.aspect[1]);
    syncUniforms();
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(VIGNETTE_PRESETS, name)) return false;
    const next = normalizeCombatVignetteOptions(Object.assign({}, VIGNETTE_PRESETS[name], {
      aspect: state.aspect, seed: cur.seed, name: cur.name,
    }));
    Object.assign(cur, next);
    state.preset = name;
    state.lowHealthAmount = computeLowHealth(state.healthRatio);
    if (state.bossAmount > 0) state.bossAmount = cur.bossStrength;
    updateHeartRate();
    U.uVigColor.value.set(...hexToLinear(next.hitColor), 1);
    U.uVigDark.value.set(...hexToLinear(next.darkColor), 1);
    syncUniforms();
    return true;
  }
  function render(renderer) {
    if (state.disposed || !state.enabled) return false;
    if (!renderer || typeof renderer.render !== 'function') return false;
    if (typeof renderer.getSize === 'function') {
      renderer.getSize(tmpSize);
      if (tmpSize.x > 0 && tmpSize.y > 0) {
        const a = clamp(tmpSize.x / tmpSize.y, VIGNETTE_RANGES.aspect[0], VIGNETTE_RANGES.aspect[1]);
        if (Math.abs(a - state.aspect) > 1e-4) { state.aspect = round4(a); syncUniforms(); }
      }
    }
    if (currentHitPulse() <= 0 && state.lowHealthAmount <= 0 && state.bossAmount <= 0) return false;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(scene, camera); } finally { renderer.autoClear = prevAutoClear; }
    renders += 1;
    return true;
  }
  const setters = {
    setInnerRadius(v) { if (!isFiniteNum(v)) return false; cur.innerRadius = clamp(v, VIGNETTE_RANGES.innerRadius[0], VIGNETTE_RANGES.innerRadius[1]); syncUniforms(); return true; },
    setOuterRadius(v) { if (!isFiniteNum(v)) return false; cur.outerRadius = clamp(v, VIGNETTE_RANGES.outerRadius[0], VIGNETTE_RANGES.outerRadius[1]); syncUniforms(); return true; },
    setCurvePower(v) { if (!isFiniteNum(v)) return false; cur.curvePower = clamp(v, VIGNETTE_RANGES.curvePower[0], VIGNETTE_RANGES.curvePower[1]); syncUniforms(); return true; },
    setHitColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.hitColor = hex; U.uVigColor.value.set(...hexToLinear(hex), 1); return true; },
    setDarkColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.darkColor = hex; U.uVigDark.value.set(...hexToLinear(hex), 1); return true; },
    setHitDuration(v) { if (!isFiniteNum(v)) return false; cur.hitDuration = clamp(v, VIGNETTE_RANGES.hitDuration[0], VIGNETTE_RANGES.hitDuration[1]); if (!state.hitActive) state.hitDuration = cur.hitDuration; return true; },
    setLowHealthThreshold(v) {
      if (!isFiniteNum(v)) return false;
      cur.lowHealthThreshold = clamp(v, VIGNETTE_RANGES.lowHealthThreshold[0], VIGNETTE_RANGES.lowHealthThreshold[1]);
      state.lowHealthAmount = computeLowHealth(state.healthRatio); updateHeartRate(); syncUniforms(); return true;
    },
    setLowHealthStrength(v) {
      if (!isFiniteNum(v)) return false;
      cur.lowHealthStrength = clamp(v, VIGNETTE_RANGES.lowHealthStrength[0], VIGNETTE_RANGES.lowHealthStrength[1]);
      state.lowHealthAmount = computeLowHealth(state.healthRatio); updateHeartRate(); syncUniforms(); return true;
    },
    setBossStrength(v) {
      if (!isFiniteNum(v)) return false;
      cur.bossStrength = clamp(v, VIGNETTE_RANGES.bossStrength[0], VIGNETTE_RANGES.bossStrength[1]);
      if (state.bossAmount > 0) state.bossAmount = cur.bossStrength;
      syncUniforms(); return true;
    },
    setHeartRateBase(v) { if (!isFiniteNum(v)) return false; cur.heartRateBase = clamp(v, VIGNETTE_RANGES.heartRateBase[0], VIGNETTE_RANGES.heartRateBase[1]); updateHeartRate(); syncUniforms(); return true; },
    setHeartRateMax(v) { if (!isFiniteNum(v)) return false; cur.heartRateMax = clamp(v, VIGNETTE_RANGES.heartRateMax[0], VIGNETTE_RANGES.heartRateMax[1]); updateHeartRate(); syncUniforms(); return true; },
    setBossBreathRate(v) { if (!isFiniteNum(v)) return false; cur.bossBreathRate = clamp(v, VIGNETTE_RANGES.bossBreathRate[0], VIGNETTE_RANGES.bossBreathRate[1]); syncUniforms(); return true; },
    setAspect, setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    const modes = [];
    if (currentHitPulse() > 0) modes.push('hit');
    if (state.lowHealthAmount > 0) modes.push('lowHealth');
    if (state.bossAmount > 0) modes.push('boss');
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time), aspect: state.aspect,
      innerRadius: cur.innerRadius, outerRadius: cur.outerRadius, curvePower: cur.curvePower, hitColor: cur.hitColor,
      darkColor: cur.darkColor, hitDuration: cur.hitDuration, lowHealthThreshold: cur.lowHealthThreshold,
      lowHealthStrength: cur.lowHealthStrength, bossStrength: cur.bossStrength, heartRateBase: cur.heartRateBase,
      heartRateMax: cur.heartRateMax, bossBreathRate: cur.bossBreathRate, seed: cur.seed,
      healthRatio: round4(state.healthRatio), lowHealthAmount: round4(state.lowHealthAmount), heartRate: round4(state.heartRate),
      bossAmount: round4(state.bossAmount), hitStrength: round4(state.hitStrength), hitAge: round4(state.hitAge),
      hitActive: state.hitActive, hitPulse: round4(currentHitPulse()), modes: Object.freeze(modes), disposed: state.disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 1, passes: 1, meshes: 1, geometries: 1, materials: 1, mappedUniforms: VIGNETTE_UNIFORM_NAMES.length,
      textures: 0, textureMemoryMB: 0, renderTargets: 0, lightsAdded: 0, updates, pulses, renders, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    state.enabled = false;
    let errors = 0;
    try { scene.remove(mesh); } catch (e) { errors += 1; }
    try { if (geometry && typeof geometry.dispose === 'function') geometry.dispose(); } catch (e) { errors += 1; }
    try { if (material && typeof material.dispose === 'function') material.dispose(); } catch (e) { errors += 1; }
    state.hitActive = false; state.hitStrength = 0; state.bossAmount = 0; state.lowHealthAmount = 0;
    report = Object.freeze({
      disposed: true, kind: 'combat_vignette', passes: 1, meshes: 1, materials: 1, textures: 0, renderTargets: 0,
      drawCallsAdded: 1, lightsAdded: 0, errors,
    });
    return report;
  }
  return {
    kind: 'combat_vignette', name: o.name, options: o, uniforms: U, mesh, scene, camera, material, geometry,
    pulse, setHealth, setBossMode, setPreset: applyPreset, ...setters, render, update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const SnowSandSlopeOverlayV49 = Object.freeze({
  id: 'SnowSandSlopeOverlayV49', create: createSlopeOverlay,
  presets: SLOPE_PRESETS, defaults: SLOPE_DEFAULTS, ranges: SLOPE_RANGES, optionKeys: SLOPE_OPTION_KEYS,
  uniformNames: SLOPE_UNIFORM_NAMES, shaderSources: SLOPE_SHADER_SOURCES, patchKey: SLOPE_PATCH_KEY, programKey: SLOPE_PROGRAM_KEY,
});
export const HeroDashAfterimageV49 = Object.freeze({
  id: 'HeroDashAfterimageV49', create: createDashAfterimage,
  presets: AFTERIMAGE_PRESETS, defaults: AFTERIMAGE_DEFAULTS, ranges: AFTERIMAGE_RANGES, optionKeys: AFTERIMAGE_OPTION_KEYS,
  uniformNames: AFTERIMAGE_UNIFORM_NAMES, vertexShader: AFTERIMAGE_VERTEX_SHADER, fragmentShader: AFTERIMAGE_FRAGMENT_SHADER,
  shaderSources: AFTERIMAGE_SHADER_SOURCES, programKey: AFTERIMAGE_PROGRAM_KEY,
});
export const CombatPulseVignetteV49 = Object.freeze({
  id: 'CombatPulseVignetteV49', create: createCombatVignette,
  presets: VIGNETTE_PRESETS, defaults: VIGNETTE_DEFAULTS, ranges: VIGNETTE_RANGES, optionKeys: VIGNETTE_OPTION_KEYS,
  uniformNames: VIGNETTE_UNIFORM_NAMES, modes: VIGNETTE_MODES, vertexShader: VIGNETTE_VERTEX_SHADER,
  fragmentShader: VIGNETTE_FRAGMENT_SHADER, shaderSources: VIGNETTE_SHADER_SOURCES, programKey: VIGNETTE_PROGRAM_KEY,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (다크뮤즈엔진 자동 검토 반영 — export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lifecycle', deps: Object.freeze([]) });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0, renderTargets: 0, extraLights: 0,
  drawCallsAddedPerSlopeOverlay: 0, drawCallsAddedPerAfterimageGhost: 1, drawCallsAddedPerVignette: 1, maxAfterimageGhosts: 4,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  SLOPE_PRESETS, SLOPE_DEFAULTS, SLOPE_RANGES, SLOPE_OPTION_KEYS, SLOPE_UNIFORM_NAMES, SLOPE_SHADER_SOURCES,
  SLOPE_PATCH_KEY, SLOPE_PROGRAM_KEY,
  AFTERIMAGE_PRESETS, AFTERIMAGE_DEFAULTS, AFTERIMAGE_RANGES, AFTERIMAGE_OPTION_KEYS, AFTERIMAGE_UNIFORM_NAMES,
  AFTERIMAGE_PROGRAM_KEY, AFTERIMAGE_VERTEX_SHADER, AFTERIMAGE_FRAGMENT_SHADER, AFTERIMAGE_SHADER_SOURCES,
  VIGNETTE_PRESETS, VIGNETTE_DEFAULTS, VIGNETTE_RANGES, VIGNETTE_OPTION_KEYS, VIGNETTE_UNIFORM_NAMES, VIGNETTE_PROGRAM_KEY,
  VIGNETTE_MODES, VIGNETTE_VERTEX_SHADER, VIGNETTE_FRAGMENT_SHADER, VIGNETTE_SHADER_SOURCES,
  SnowSandSlopeOverlayV49, HeroDashAfterimageV49, CombatPulseVignetteV49,
  createSlopeOverlay, createDashAfterimage, createCombatVignette,
  normalizeSlopeOverlayOptions, normalizeAfterimageOptions, normalizeCombatVignetteOptions,
  injectSlopeVertex, injectSlopeFragment, snowHashCPU, snowNoiseCPU, snowSampleCPU,
  afterimageSampleCPU, vignetteSampleCPU, linearToHex,
});
export default DEFAULT_EXPORT;
