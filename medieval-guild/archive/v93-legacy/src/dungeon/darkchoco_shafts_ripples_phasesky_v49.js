// darkchoco_shafts_ripples_phasesky_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.17 (차기 19탄)
//   「성소 창살 빛줄기 + 부유 먼지 · 발밑 물결 링 풀 · 보스 페이즈 안개/하늘/키라이트 분위기」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~18탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · RenderTarget 0 · Math.random 없음 · DOM 없음 · 결정론.
//  · ① 은 교차 쿼드 빛줄기 1메시(1드로우콜) + 부유 먼지 Points 1개(1드로우콜) — 매니저당 최대 2드로우콜 · 라이트 추가 0.
//  · ② 는 슬롯 풀 8링을 한 지오메트리(쿼드 8×6정점)에 담은 1메시(1드로우콜) — 핫패스 할당 0(GC 0) · 라이트 0.
//  · ③ 은 씬의 fog.color · background(Color) · keyLight.color/intensity 를 부드럽게 보간/원복 — 드로우콜 0 · 라이트 추가 0.
//
//  ■ ① CatacombLightShaftsV49 — createLightShafts(THREE, opts) — 던전·성소 창살에서 비스듬히 떨어지는 절제된 볼류메트릭 빛줄기
//    · 창살(bar)을 통과한 빛줄기 «shafts» 개를 교차 쿼드(2장 × shafts) 한 지오메트리로 합쳐 ShaderMaterial 1드로우콜로 그린다.
//      AdditiveBlending · depthWrite false · depthTest true · DoubleSide · toneMapped false · renderOrder 6 · 텍스처 0MB · 라이트 0.
//    · 버텍스: aBeam vec4(u 0→1 상단→하단, v −1..1 폭방향, seed, shaftIndex) + world 위치/법선/시선 전달.
//    · 프래그먼트(절제된 볼류메트릭):
//        edge = pow(1 − |v|, edgePower)                       — 빛줄기 단면 가장자리 소프트 페이드
//        fres = pow(clamp(|dot(N, V)|, 0, 1), fresnelPower)   — 프레넬 엣지 페이드(정면 1 → 스치면 0)
//        topFade = smoothstep(0, fadeTop, u) · botFade = 1 − smoothstep(1 − fadeBottom, 1, u) — 상하 페이드
//        barLine = |fract((v·0.5+0.5)·barCount) − 0.5|·2 · barFade = 1 − smoothstep(0.22, 0.8, u)
//        bars = 1 − barStrength · barFade · smoothstep(0.55, 0.95, barLine) — 창살 그림자(상단에만 옅게)
//        streak = 0.84 + 0.16·sin(u·11 + time·0.6 + seed·12)·sin(v·4 − time·0.4 + seed·4) — 미세한 빛결
//        flick = 0.9 + 0.1·sin(time·0.9 + seed·5 + optSeed·0.37)
//        alpha = clamp(edge·fres·topFade·botFade·bars·streak·opacity·flick·enabled, 0, 1) · alpha < 0.003 discard
//        col = uShaftColor.rgb·(0.86 + 0.14·streak) — 웜(#ffd9a0)/쿨(#cfe3ff) 절제된 톤(기본 opacity 0.10 안팎)
//      렌더 화면: 검은 던전 천장 창살에서 비스듬히 내려앉는 옅은 빛기둥이 바닥에 닿으며, 수직으로 선 창살 무늬가 옅게 보인다.
//    · 부유 먼지: 부채꼴 빛줄기 «내부»에 시드 분포한 THREE.Points 1개(1드로우콜) — 정점이 시간에 따라 미세 선회/상승,
//      gl_PointSize 원근 축소 · 프래그먼트 절차 코어+헤일로 소프트 입자 · AdditiveBlending · depthWrite false · 텍스처 0MB.
//    · 프리셋 3종:
//        catacomb(기본 · 웜 촛불 호박 #ffd9a0 · opacity 0.10 · edge 1.6 · fresnel 1.5 · shafts 3 · width 0.72 · spread 1.7 · slant 0.36 · yaw 0.32 · originY 6.0 · length 6.5 · fadeTop 0.22 · fadeBottom 0.32 · barCount 3 · barStrength 0.38 · dustCount 64 · dustSize 9 · dustSpeed 0.35 · dustDrift 0.35 · dustOpacity 0.70 · dustColor #ffe9c4)
//        sanctum(성소 쿨 달빛 #cfe3ff · opacity 0.10 · edge 1.4 · fresnel 1.4 · shafts 3 · width 0.80 · spread 1.6 · slant 0.30 · yaw −0.28 · originY 6.4 · length 6.8 · fadeTop 0.20 · fadeBottom 0.36 · barCount 4 · barStrength 0.32 · dustCount 72 · dustSize 8 · dustSpeed 0.28 · dustDrift 0.32 · dustOpacity 0.66 · dustColor #eaf4ff)
//        crypt(지하 납골 쿨 바이올렛 #d7c4ff · opacity 0.09 · edge 1.8 · fresnel 1.6 · shafts 3 · width 0.66 · spread 1.85 · slant 0.42 · yaw 0.50 · originY 5.4 · length 6.0 · fadeTop 0.24 · fadeBottom 0.30 · barCount 3 · barStrength 0.42 · dustCount 56 · dustSize 9 · dustSpeed 0.40 · dustDrift 0.38 · dustOpacity 0.72 · dustColor #efe6ff)
//    · 옵션(fail-closed · 24종): preset · shafts · length · width · spread · slant · yaw · originY · opacity · edgePower · fresnelPower ·
//      fadeTop · fadeBottom · barCount · barStrength · dustCount · dustSize · dustSpeed · dustDrift · dustOpacity · color · dustColor · seed · name.
//      불변식: shafts 1~8 정수 · length 2~22 · width 0.3~8 · spread 1~3.2 · slant 0~1.4 · yaw −π~π · originY 1.5~16 · opacity 0.02~0.6 ·
//      edgePower 0.4~4 · fresnelPower 0.4~4 · fadeTop 0.02~0.7 · fadeBottom 0.02~0.8 · barCount 1~8 정수 · barStrength 0~1 ·
//      dustCount 0~256 정수 · dustSize 1~40 · dustSpeed 0~3 · dustDrift 0~1.5 · dustOpacity 0~1 · seed −100~100.
//    · uniform 9: uShaftTime · uShaftA(length, width, spread, slant) · uShaftB(opacity, edgePower, fresnelPower, enabled) ·
//      uShaftC(fadeTop, fadeBottom, barCount, barStrength) · uShaftD(seed, 0, 0, 0) · uShaftColor · uDustA(dustSize, dustSpeed, dustDrift, dustOpacity) ·
//      uDustB(seed, dustEnabled, 0, 0) · uDustColor. programKey v49-catacomb-light-shafts-1 · v49-catacomb-dust-motes-1.
//    · 런타임: attach(parent) · detach · setPreset · setShafts · setLength · setWidth · setSpread · setSlant · setYaw · setOriginY ·
//      setOpacity · setEdgePower · setFresnelPower · setFadeTop · setFadeBottom · setBarCount · setBarStrength · setDustCount ·
//      setDustSize · setDustSpeed · setDustDrift · setDustOpacity · setColor · setDustColor · setEnabled · update(dt≤0.25) · seek(t) ·
//      getState · getStats · stats · dispose(멱등).
//    · 순수 함수: normalizeLightShaftsOptions · shaftHashCPU · shaftLayoutCPU · shaftSampleCPU · shaftDustSeedCPU.
//
//  ■ ② WaterStepRippleV49 — createStepRipples(THREE, opts) — 물웅덩이·해안·비 오는 돌판 위 발밑 동심원 물결 링 풀
//    · 최대 8링(maxRings) 슬롯을 미리 잡아둔 단일 BufferGeometry(슬롯당 쿼드 6정점) + ShaderMaterial 1드로우콜.
//      AdditiveBlending · depthWrite false · depthTest true · DoubleSide · toneMapped false · renderOrder 4 · 텍스처 0MB · 라이트 0.
//    · 슬롯 속성: aRipple vec4(centerX, centerZ, ageNorm 0..1, active) · aRippleMeta vec2(strength, centerY) — 핫패스에서 미리 할당한
//      Float32Array 만 갱신(GC 0 · 풀 재사용 · rebuilds 0). full 이면 가장 오래된 슬롯을 재사용(recycles).
//    · 버텍스: ease = 1 − (1 − age)^expandPower · radius = mix(startRadius, endRadius, ease) ·
//      extent = radius + ringWidth · local = corner·extent · world = (center.x + local.x, centerY, center.z + local.y).
//    · 프래그먼트: dist = length(local) · halfW = ringWidth · inner = halfW·edgeSoftness
//        band = 1 − smoothstep(inner, halfW, |dist − radius|)
//        fade = (1 − age)^fadePower
//        alpha = clamp(band·fade·opacity·strength·active·enabled, 0, 1) · alpha < 0.004 discard
//        col = uRippleColor.rgb·(0.86 + 0.14·band)
//      렌더 화면: 발이 닿은 자리에서 동심원 링 2~3겹이 퍼져 나가며 옅게 사라진다(수면/젖은 돌판 위 잔물결).
//    · spawn(source, strength?, y?) 은 한 번에 ringsPerStep 겹(기본 2겹)을 만들고, 뒤 겹은 life·0.14s 간격으로 지연 출발한다
//      (지연 겹 강도 ×0.82 · ×0.66). source: Object3D | [x,y,z]/[x,z] | {x,y?,z}.
//    · 프리셋 3종:
//        puddle(기본 물웅덩이 · #bfe8ff · opacity 0.62 · life 0.85 · startRadius 0.22 · endRadius 1.35 · ringWidth 0.13 · expandPower 2.2 · fadePower 1.5 · edgeSoftness 0.55 · ringsPerStep 2 · yOffset 0.02)
//        coast(해안 잔물결 · #dff4ff · 0.52 · 1.05 · 0.28 · 1.75 · 0.16 · 2.0 · 1.4 · 0.65 · 3 · 0.02)
//        rainStone(비 오는 돌판 · #cfe0f2 · 0.44 · 0.62 · 0.14 · 0.92 · 0.085 · 2.5 · 1.7 · 0.45 · 2 · 0.015)
//    · 옵션(fail-closed · 16종): preset · maxRings · ringsPerStep · life · startRadius · endRadius · ringWidth · opacity · strength ·
//      expandPower · fadePower · edgeSoftness · yOffset · color · seed · name.
//      불변식: maxRings 1~8 정수 · ringsPerStep 1~3 정수 · life 0.15~3 · startRadius 0.03~0.8 · endRadius 0.4~4(end > start) · ringWidth 0.02~0.6 ·
//      opacity 0.05~1 · strength 0~2 · expandPower 1~4.5 · fadePower 0.4~4 · edgeSoftness 0.02~1 · yOffset 0~1 · seed −100~100.
//    · uniform 4: uRippleA(startRadius, endRadius, ringWidth, life) · uRippleB(opacity, expandPower, fadePower, edgeSoftness) ·
//      uRippleC(enabled, ringsPerStep, maxRings, seed) · uRippleColor. programKey v49-water-step-ripple-1.
//    · 런타임: attach(parent) · detach · spawn(source, strength?, delay?) · clear() · setPreset · setMaxRings · setRingsPerStep · setLife ·
//      setStartRadius · setEndRadius · setRingWidth · setOpacity · setStrength · setExpandPower · setFadePower · setEdgeSoftness · setYOffset ·
//      setColor · setEnabled · update(dt≤0.25) · getState · getStats · stats · dispose(멱등).
//    · 순수 함수: normalizeStepRippleOptions · rippleSampleCPU.
//
//  ■ ③ BossPhaseAtmosphereV49 — createPhaseAtmosphere(THREE, opts) — 보스 1페이즈→2페이즈→광폭화 분위기 전환기
//    · 씬(Scene)의 Fog/FogExp2 color(+ density) · background Color(하늘 틴트) · 키 라이트 color(색온도)/intensity 를
//      페이즈 팔레트로 부드럽게 보간한다(드로우콜 0 · 라이트 추가 0 · 텍스처 0 · RenderTarget 0 · 전부 CPU · 원복 가능).
//    · attach(target): Scene(Object3D) 이면 scene.fog / scene.background(Color) 를 자동 해석, { scene?, fog?, sky?, keyLight? } 도 허용.
//      sky 는 THREE.Color, keyLight 는 THREE.Light, fog 는 .color 가 있는 Fog/FogExp2.
//    · 원본(originals)을 attach 시점에 clone 해두고, 페이즈 목표색 = mix(원본, 팔레트, Strength) ·
//      keyIntensity = 원본 × phase.keyIntensity × keyIntensityScale · fog.density = 원본 × phase.fogDensity × fogDensityScale.
//    · setPhase('phase1'|'phase2'|'enrage'|0|1|2, duration?) → elapsed/duration 진행을 smoothstep(0,1,p) 로 보간하며 update(dt≤0.25) 가 적용.
//      색 보간은 작업 색공간(THREE.ColorManagement.legacyMode=false 이면 선형 RGB · 아니면 sRGB 단위)에서 lerp 하고
//      Color.setRGB 로 직접 기입한다(레거시 모드에서도 톤이 유지되도록 자동 분기).
//    · dispose() · detach() · setEnabled(false) 는 원본을 정확히 복원(같은 Color 컴포넌트 · 같은 intensity · 같은 density).
//    · 프리셋 3종:
//        standard(기본 · phase1 fog #16202e sky #0d1420 key #dfe8ff int 1.00 dens 1.00 → phase2 #2a1d1c / #1a1010 / #ffd9b0 · 0.94 · 1.25 → enrage #3a1212 / #240a0a / #ff8a6a · 1.15 · 1.58)
//        sanctum(성소 · phase1 #1a2430 / #101722 / #e6f0ff · 1.00 · 1.00 → phase2 #2c2418 / #1b150d / #ffe0a0 · 0.95 · 1.22 → enrage #2c1634 / #1b0c22 / #e0a8ff · 1.12 · 1.50)
//        abyss(심연 · phase1 #102226 / #081214 / #bfe6e0 · 1.00 · 1.00 → phase2 #1e1630 / #120c1e / #c8b0ff · 0.92 · 1.30 → enrage #33120f / #1e0806 / #ff7a5c · 1.18 · 1.65)
//    · 옵션(fail-closed · 8종): preset · duration · fogStrength · skyStrength · keyStrength · keyIntensityScale · fogDensityScale · name.
//      불변식: duration 0.2~8 · fogStrength/skyStrength/keyStrength 0~1 · keyIntensityScale 0~2 · fogDensityScale 0~3.
//    · 런타임: attach(target) · detach() · setPhase(phase, durationOrObj?) · snap(phase) · setProgress(p01) · setPreset · setDuration ·
//      setFogStrength · setSkyStrength · setKeyStrength · setKeyIntensityScale · setFogDensityScale · setEnabled · restore() · update(dt≤0.25) ·
//      getState · getStats · stats · dispose(멱등).
//    · 순수 함수: normalizePhaseAtmosphereOptions · linearRGBToKelvinCPU · phaseAtmosphereSampleCPU.
//
//  ■ 통합 편의 메타
//    · BLOCK_META = { id, version, kind: 'lifecycle', deps: [] }
//    · BUDGET_META = { textureMemoryMB: 0, renderTargets: 0, extraLights: 0, drawCallsAddedPerLightShafts: 2,
//                      drawCallsAddedPerStepRipple: 1, drawCallsAddedPerPhaseAtmosphere: 0, maxStepRipples: 8 }.
//
//  · 검증: qa/test_darkchoco_v49_part19.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part19_preview.html + qa/smoke_darkchoco_v49_part19.py (Playwright WebGL2 실렌더)
//  · 렌더 화면: ① 창살 빛줄기 3스테이션(catacomb 웜 · sanctum 쿨 · crypt 바이올렛) — 빛기둥 단면 가장자리·프레넬·상하 페이드 + 부유 먼지
//              ② 젖은 돌판 위 발밑 동심원 물결 — 8링 풀 · 확장/페이드 커브 차트
//              ③ 보스 아레나 3스트립 — phase1(쿨) → phase2(웜 엠버) → enrage(진홍) 안개·하늘·키라이트 색온도 전환
//              ④ 통합 — 빛줄기 던전 + 발밑 물결 + 보스 페이즈 분위기가 함께 구동되는 통합 데모
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_shafts_ripples_phasesky_v49';
export const MODULE_VERSION = '49.17.0';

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
function hexToSRGBUnit(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function linearToHex(rgb) {
  const to2 = (v) => Math.round(clamp(linearToSrgb(v), 0, 1) * 255).toString(16).padStart(2, '0');
  return '#' + to2(rgb[0]) + to2(rgb[1]) + to2(rgb[2]);
}
function srgbUnitToHex(rgb) {
  const to2 = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
  return '#' + to2(rgb[0]) + to2(rgb[1]) + to2(rgb[2]);
}
function mixRGB(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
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
   ■ ① CatacombLightShaftsV49 — 성소 창살 빛줄기 + 부유 먼지 (1+1 드로우콜)
   ════════════════════════════════════════════════════════════════════════ */
const RAW_SHAFT_PRESETS = {
  catacomb: {
    color: '#ffd9a0', dustColor: '#ffe9c4', opacity: 0.10, edgePower: 1.6, fresnelPower: 1.5,
    length: 6.5, width: 0.72, spread: 1.7, slant: 0.36, yaw: 0.32, originY: 6.0,
    fadeTop: 0.22, fadeBottom: 0.32, barCount: 3, barStrength: 0.38,
    dustCount: 64, dustSize: 9, dustSpeed: 0.35, dustDrift: 0.35, dustOpacity: 0.7, shafts: 3,
  },
  sanctum: {
    color: '#cfe3ff', dustColor: '#eaf4ff', opacity: 0.10, edgePower: 1.4, fresnelPower: 1.4,
    length: 6.8, width: 0.8, spread: 1.6, slant: 0.3, yaw: -0.28, originY: 6.4,
    fadeTop: 0.2, fadeBottom: 0.36, barCount: 4, barStrength: 0.32,
    dustCount: 72, dustSize: 8, dustSpeed: 0.28, dustDrift: 0.32, dustOpacity: 0.66, shafts: 3,
  },
  crypt: {
    color: '#d7c4ff', dustColor: '#efe6ff', opacity: 0.09, edgePower: 1.8, fresnelPower: 1.6,
    length: 6.0, width: 0.66, spread: 1.85, slant: 0.42, yaw: 0.5, originY: 5.4,
    fadeTop: 0.24, fadeBottom: 0.3, barCount: 3, barStrength: 0.42,
    dustCount: 56, dustSize: 9, dustSpeed: 0.4, dustDrift: 0.38, dustOpacity: 0.72, shafts: 3,
  },
};
/** 프리셋 3종 — catacomb(웜 촛불 호박 · 기본) · sanctum(성소 쿨 달빛) · crypt(지하 납골 쿨 바이올렛). */
export const SHAFT_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_SHAFT_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const SHAFT_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'catacomb', seed: 0, name: 'v49_light_shafts' }, SHAFT_PRESETS.catacomb,
));
export const SHAFT_RANGES = Object.freeze({
  shafts: Object.freeze([1, 8]), length: Object.freeze([2, 22]), width: Object.freeze([0.3, 8]),
  spread: Object.freeze([1, 3.2]), slant: Object.freeze([0, 1.4]), yaw: Object.freeze([-Math.PI, Math.PI]),
  originY: Object.freeze([1.5, 16]), opacity: Object.freeze([0.02, 0.6]), edgePower: Object.freeze([0.4, 4]),
  fresnelPower: Object.freeze([0.4, 4]), fadeTop: Object.freeze([0.02, 0.7]), fadeBottom: Object.freeze([0.02, 0.8]),
  barCount: Object.freeze([1, 8]), barStrength: Object.freeze([0, 1]), dustCount: Object.freeze([0, 256]),
  dustSize: Object.freeze([1, 40]), dustSpeed: Object.freeze([0, 3]), dustDrift: Object.freeze([0, 1.5]),
  dustOpacity: Object.freeze([0, 1]), seed: Object.freeze([-100, 100]),
});
export const SHAFT_OPTION_KEYS = Object.freeze([
  'preset', 'shafts', 'length', 'width', 'spread', 'slant', 'yaw', 'originY', 'opacity', 'edgePower', 'fresnelPower',
  'fadeTop', 'fadeBottom', 'barCount', 'barStrength', 'dustCount', 'dustSize', 'dustSpeed', 'dustDrift', 'dustOpacity',
  'color', 'dustColor', 'seed', 'name',
]);
export const SHAFT_UNIFORM_NAMES = Object.freeze([
  'uShaftTime', 'uShaftA', 'uShaftB', 'uShaftC', 'uShaftD', 'uShaftColor', 'uDustA', 'uDustB', 'uDustColor',
]);
export const SHAFT_PROGRAM_KEY = 'v49-catacomb-light-shafts-1';
export const DUST_PROGRAM_KEY = 'v49-catacomb-dust-motes-1';

export const SHAFT_VERTEX_SHADER = [
  'attribute vec4 aBeam;', // (u 0→1 상단→하단, v −1..1 폭방향, seed, shaftIndex)
  'varying float vBeamU;',
  'varying float vBeamV;',
  'varying float vBeamSeed;',
  'varying vec3 vBeamWorld;',
  'varying vec3 vBeamNormal;',
  'varying vec3 vBeamView;',
  'void main() {',
  '  vec4 v49Swp = modelMatrix * vec4( position, 1.0 );',
  '  vBeamWorld = v49Swp.xyz;',
  '  vBeamNormal = normalize( ( modelMatrix * vec4( normal, 0.0 ) ).xyz );',
  '  vBeamView = cameraPosition - v49Swp.xyz;',
  '  vBeamU = aBeam.x;',
  '  vBeamV = aBeam.y;',
  '  vBeamSeed = aBeam.z;',
  '  gl_Position = projectionMatrix * viewMatrix * v49Swp;',
  '}',
].join('\n');
export const SHAFT_FRAGMENT_SHADER = [
  'uniform float uShaftTime;',
  'uniform vec4 uShaftA;', // (length, width, spread, slant)
  'uniform vec4 uShaftB;', // (opacity, edgePower, fresnelPower, enabled)
  'uniform vec4 uShaftC;', // (fadeTop, fadeBottom, barCount, barStrength)
  'uniform vec4 uShaftD;', // (seed, 0, 0, 0)
  'uniform vec4 uShaftColor;', // (linear rgb, 1)
  'varying float vBeamU;',
  'varying float vBeamV;',
  'varying float vBeamSeed;',
  'varying vec3 vBeamWorld;',
  'varying vec3 vBeamNormal;',
  'varying vec3 vBeamView;',
  'void main() {',
  '  float v49SEdge = pow( 1.0 - clamp( abs( vBeamV ), 0.0, 1.0 ), max( uShaftB.y, 0.01 ) );',
  '  float v49SNdv = abs( dot( normalize( vBeamNormal ), normalize( vBeamView ) ) );',
  '  float v49SFres = pow( clamp( v49SNdv, 0.0, 1.0 ), max( uShaftB.z, 0.01 ) );',
  '  float v49STop = smoothstep( 0.0, max( uShaftC.x, 0.001 ), vBeamU );',
  '  float v49SBot = 1.0 - smoothstep( 1.0 - max( uShaftC.y, 0.001 ), 1.0, vBeamU );',
  '  float v49SBarPhase = ( vBeamV * 0.5 + 0.5 ) * max( uShaftC.z, 1.0 );',
  '  float v49SBarLine = abs( fract( v49SBarPhase ) - 0.5 ) * 2.0;',
  '  float v49SBarFade = 1.0 - smoothstep( 0.22, 0.8, vBeamU );',
  '  float v49SBars = 1.0 - uShaftC.w * v49SBarFade * smoothstep( 0.55, 0.95, v49SBarLine );',
  '  float v49SStreak = 0.84 + 0.16 * sin( vBeamU * 11.0 + uShaftTime * 0.6 + vBeamSeed * 12.0 ) * sin( vBeamV * 4.0 - uShaftTime * 0.4 + vBeamSeed * 4.0 );',
  '  float v49SFlick = 0.9 + 0.1 * sin( uShaftTime * 0.9 + vBeamSeed * 5.0 + uShaftD.x * 0.37 );',
  '  float v49SAlpha = clamp( v49SEdge * v49SFres * v49STop * v49SBot * v49SBars * v49SStreak * uShaftB.x * v49SFlick * uShaftB.w, 0.0, 1.0 );',
  '  if ( v49SAlpha < 0.003 ) discard;',
  '  vec3 v49SCol = uShaftColor.rgb * ( 0.86 + 0.14 * v49SStreak );',
  '  gl_FragColor = vec4( v49SCol, v49SAlpha );',
  '}',
].join('\n');

export const DUST_VERTEX_SHADER = [
  'attribute vec4 aDust;', // (phase, speed, twinkleSeed, u 0→1 빛줄기 축)
  'uniform float uShaftTime;',
  'uniform vec4 uDustA;', // (dustSize, dustSpeed, dustDrift, dustOpacity)
  'uniform vec4 uDustB;', // (seed, enabled, 0, 0)
  'varying float vDustFade;',
  'void main() {',
  '  float v49DTw = 0.65 + 0.35 * sin( uShaftTime * mix( 1.2, 3.6, aDust.y ) + aDust.x * 6.2831853 );',
  '  float v49DFade = smoothstep( 0.0, 0.16, aDust.w ) * ( 1.0 - smoothstep( 0.76, 1.0, aDust.w ) );',
  '  vec3 v49DDrift = vec3(',
  '    sin( uShaftTime * 0.27 * mix( 0.6, 1.4, aDust.y ) + aDust.x * 6.2831853 ),',
  '    0.55 * sin( uShaftTime * 0.19 * mix( 0.6, 1.4, aDust.y ) + aDust.x * 3.1415926 ),',
  '    cos( uShaftTime * 0.23 * mix( 0.6, 1.4, aDust.y ) + aDust.x * 4.7 )',
  '  ) * uDustA.z;',
  '  vec3 v49DPos = position + v49DDrift + vec3( 0.0, uShaftTime * 0.02 * aDust.y * uDustA.y, 0.0 );',
  '  vec4 v49DMv = modelViewMatrix * vec4( v49DPos, 1.0 );',
  '  gl_Position = projectionMatrix * v49DMv;',
  '  float v49DSizeMul = mix( 0.6, 1.35, fract( aDust.x * 7.31 + aDust.w * 3.17 ) ) * ( 0.75 + 0.5 * v49DTw );',
  '  gl_PointSize = clamp( uDustA.x * ( 10.0 / max( -v49DMv.z, 0.5 ) ) * v49DSizeMul, 1.0, 48.0 );',
  '  vDustFade = v49DTw * v49DFade * uDustB.y;',
  '}',
].join('\n');
export const DUST_FRAGMENT_SHADER = [
  'uniform vec4 uDustA;', // (dustSize, dustSpeed, dustDrift, dustOpacity)
  'uniform vec4 uDustColor;', // (linear rgb, 1)
  'varying float vDustFade;',
  'void main() {',
  '  vec2 v49DPc = gl_PointCoord - 0.5;',
  '  float v49DR = length( v49DPc );',
  '  float v49DCore = 1.0 - smoothstep( 0.0, 0.28, v49DR );',
  '  float v49DHalo = 1.0 - smoothstep( 0.12, 0.5, v49DR );',
  '  float v49DAlpha = ( v49DCore * 0.8 + v49DHalo * 0.32 ) * vDustFade * uDustA.w;',
  '  if ( v49DAlpha < 0.008 ) discard;',
  '  gl_FragColor = vec4( uDustColor.rgb, v49DAlpha );',
  '}',
].join('\n');

export const SHAFT_SHADER_SOURCES = Object.freeze({
  shaftVertex: SHAFT_VERTEX_SHADER, shaftFragment: SHAFT_FRAGMENT_SHADER,
  dustVertex: DUST_VERTEX_SHADER, dustFragment: DUST_FRAGMENT_SHADER,
  shaftProgramKey: SHAFT_PROGRAM_KEY, dustProgramKey: DUST_PROGRAM_KEY,
});

/** ① 옵션 정규화 — fail-closed. */
export function normalizeLightShaftsOptions(opts) {
  const label = 'lightShafts';
  const input = assertOptionKeys(opts, SHAFT_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? SHAFT_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(SHAFT_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = SHAFT_PRESETS[presetName];
  const o = { preset: presetName };
  const intKeys = { shafts: true, barCount: true, dustCount: true };
  for (const k of Object.keys(SHAFT_RANGES)) {
    const base = preset[k] === undefined ? SHAFT_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = intKeys[k] ? readIntRange(v, SHAFT_RANGES[k], k, label) : readNumRange(v, SHAFT_RANGES[k], k, label);
  }
  o.color = input.color === undefined ? preset.color : readHexColor(input.color, 'color', label);
  o.dustColor = input.dustColor === undefined ? preset.dustColor : readHexColor(input.dustColor, 'dustColor', label);
  o.name = readName(input.name, SHAFT_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** ① 결정론 해시 0..1 — 시드·인덱스만의 순수 함수(Math.random 없음). */
export function shaftHashCPU(index, salt) {
  const i = isFiniteNum(index) ? index : 0;
  const s = isFiniteNum(salt) ? salt : 0;
  return fract(Math.sin((i + 1) * 12.9898 + s * 78.233 + 4.1414) * 43758.5453);
}

/** ① 빛줄기 1개 배치 — 상단(창살) 중심·하단 중심·방향·단면 축·폭. (opt 는 정규화 전 옵션도 허용) */
export function shaftLayoutCPU(index, opt) {
  const o = opt || SHAFT_DEFAULTS;
  const i = isInt(index) ? index : 0;
  const shafts = Math.max(1, Math.round(isFiniteNum(o.shafts) ? o.shafts : SHAFT_DEFAULTS.shafts));
  const width = Math.max(isFiniteNum(o.width) ? o.width : SHAFT_DEFAULTS.width, 0.01);
  const spread = Math.max(isFiniteNum(o.spread) ? o.spread : SHAFT_DEFAULTS.spread, 0.01);
  const length = Math.max(isFiniteNum(o.length) ? o.length : SHAFT_DEFAULTS.length, 0.01);
  const slant = isFiniteNum(o.slant) ? o.slant : SHAFT_DEFAULTS.slant;
  const yaw = isFiniteNum(o.yaw) ? o.yaw : SHAFT_DEFAULTS.yaw;
  const originY = isFiniteNum(o.originY) ? o.originY : SHAFT_DEFAULTS.originY;
  const spacing = Math.max(width * 1.28, 0.8);
  const topX = (i - (shafts - 1) / 2) * spacing;
  const topY = originY;
  const topZ = 0;
  const sinS = Math.sin(slant);
  const cosS = Math.cos(slant);
  const dirX = sinS * Math.cos(yaw);
  const dirY = -cosS;
  const dirZ = sinS * Math.sin(yaw);
  let rx = dirZ;
  let rz = -dirX;
  let rl = Math.hypot(rx, rz);
  if (rl < 1e-4) { rx = 1; rz = 0; rl = 1; }
  rx /= rl; rz /= rl;
  // side = normalize(cross(dir, right))
  let sx = dirY * rz;
  let sy = dirZ * rx - dirX * rz;
  let sz = -dirY * rx;
  const sl = Math.hypot(sx, sy, sz) || 1;
  sx /= sl; sy /= sl; sz /= sl;
  return Object.freeze({
    topX: round4(topX), topY: round4(topY), topZ: round4(topZ),
    bottomX: round4(topX + dirX * length), bottomY: round4(topY + dirY * length), bottomZ: round4(topZ + dirZ * length),
    dirX: round4(dirX), dirY: round4(dirY), dirZ: round4(dirZ),
    rightX: round4(rx), rightY: 0, rightZ: round4(rz),
    sideX: round4(sx), sideY: round4(sy), sideZ: round4(sz),
    widthTop: round4(width), widthBottom: round4(width * spread),
  });
}

/** ① CPU 미러 — 빛줄기 프래그먼트 식과 1:1. u 0..1(상단→하단) · v −1..1(폭) · ndv 0..1(|dot(N,V)|) · seedOverride = 빛줄기 seed. */
export function shaftSampleCPU(u, v, ndv, time, opt, seedOverride) {
  const o = opt || SHAFT_DEFAULTS;
  const uu = clamp(isFiniteNum(u) ? u : 0, 0, 1);
  const vv = clamp(isFiniteNum(v) ? v : 0, -1, 1);
  const nv = clamp(isFiniteNum(ndv) ? ndv : 1, 0, 1);
  const t = isFiniteNum(time) ? time : 0;
  const optSeed = isFiniteNum(o.seed) ? o.seed : 0;
  const seed = isFiniteNum(seedOverride) ? seedOverride : shaftHashCPU(0, optSeed + 0.5);
  const opacity = isFiniteNum(o.opacity) ? o.opacity : SHAFT_DEFAULTS.opacity;
  const edgePower = Math.max(isFiniteNum(o.edgePower) ? o.edgePower : SHAFT_DEFAULTS.edgePower, 0.01);
  const fresnelPower = Math.max(isFiniteNum(o.fresnelPower) ? o.fresnelPower : SHAFT_DEFAULTS.fresnelPower, 0.01);
  const fadeTop = Math.max(isFiniteNum(o.fadeTop) ? o.fadeTop : SHAFT_DEFAULTS.fadeTop, 0.001);
  const fadeBottom = Math.max(isFiniteNum(o.fadeBottom) ? o.fadeBottom : SHAFT_DEFAULTS.fadeBottom, 0.001);
  const barCount = Math.max(isFiniteNum(o.barCount) ? o.barCount : SHAFT_DEFAULTS.barCount, 1);
  const barStrength = clamp(isFiniteNum(o.barStrength) ? o.barStrength : SHAFT_DEFAULTS.barStrength, 0, 1);
  const enabledMul = o.enabled === false ? 0 : 1;
  const edge = Math.pow(1 - clamp(Math.abs(vv), 0, 1), edgePower);
  const fresnel = Math.pow(nv, fresnelPower);
  const topFade = sstep(0, fadeTop, uu);
  const botFade = 1 - sstep(1 - fadeBottom, 1, uu);
  const barPhase = (vv * 0.5 + 0.5) * barCount;
  const barLine = Math.abs(fract(barPhase) - 0.5) * 2;
  const barFade = 1 - sstep(0.22, 0.8, uu);
  const bars = 1 - barStrength * barFade * sstep(0.55, 0.95, barLine);
  const streak = 0.84 + 0.16 * Math.sin(uu * 11 + t * 0.6 + seed * 12) * Math.sin(vv * 4 - t * 0.4 + seed * 4);
  const flicker = 0.9 + 0.1 * Math.sin(t * 0.9 + seed * 5 + optSeed * 0.37);
  const alpha = clamp(edge * fresnel * topFade * botFade * bars * streak * opacity * flicker * enabledMul, 0, 1);
  return Object.freeze({
    edge: round4(edge), fresnel: round4(fresnel), topFade: round4(topFade), botFade: round4(botFade),
    barLine: round4(barLine), bars: round4(bars), streak: round4(streak), flicker: round4(flicker), alpha: round4(alpha),
  });
}

/** ① 먼지 1개 시드 — 빛줄기 내부 분포(결정론). */
export function shaftDustSeedCPU(index, opt, seedOverride) {
  const o = opt || SHAFT_DEFAULTS;
  const i = isFiniteNum(index) ? index : 0;
  const seed = isFiniteNum(seedOverride) ? seedOverride : (isFiniteNum(o.seed) ? o.seed : 0);
  const shafts = Math.max(1, Math.round(isFiniteNum(o.shafts) ? o.shafts : SHAFT_DEFAULTS.shafts));
  const shaftIndex = Math.min(shafts - 1, Math.floor(shaftHashCPU(i, seed + 3.7) * shafts));
  const u = 0.05 + 0.9 * shaftHashCPU(i, seed + 5.3);
  const v = shaftHashCPU(i, seed + 9.1) * 2 - 1;
  const w = shaftHashCPU(i, seed + 11.7) * 2 - 1;
  const phase = shaftHashCPU(i, seed + 13.7);
  const speed = shaftHashCPU(i, seed + 21.1);
  const twinkle = shaftHashCPU(i, seed + 43.9);
  const lay = shaftLayoutCPU(shaftIndex, o);
  const width = Math.max(isFiniteNum(o.width) ? o.width : SHAFT_DEFAULTS.width, 0.01);
  const spread = Math.max(isFiniteNum(o.spread) ? o.spread : SHAFT_DEFAULTS.spread, 0.01);
  const length = Math.max(isFiniteNum(o.length) ? o.length : SHAFT_DEFAULTS.length, 0.01);
  const halfW = width * (1 + (spread - 1) * u) * 0.5;
  const x = lay.topX + lay.dirX * u * length + lay.rightX * v * halfW + lay.sideX * w * halfW * 0.6;
  const y = lay.topY + lay.dirY * u * length + lay.rightY * v * halfW + lay.sideY * w * halfW * 0.6;
  const z = lay.topZ + lay.dirZ * u * length + lay.rightZ * v * halfW + lay.sideZ * w * halfW * 0.6;
  return Object.freeze({
    shaftIndex, u: round4(u), v: round4(v), w: round4(w), phase: round4(phase), speed: round4(speed), twinkle: round4(twinkle),
    x: round4(x), y: round4(y), z: round4(z),
  });
}

/* ── ① 생성기 ── */
export function createLightShafts(THREE, opts) {
  const label = 'darkchoco_shafts_ripples_phasesky_v49.createLightShafts';
  assertThree(THREE, ['Vector4', 'Group', 'Mesh', 'Points', 'BufferGeometry', 'Float32BufferAttribute', 'ShaderMaterial', 'AdditiveBlending', 'DoubleSide'], label);
  const o = normalizeLightShaftsOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const group = new THREE.Group();
  group.name = 'v49_light_shafts_group';
  const U = {
    uShaftTime: { value: 0 },
    uShaftA: { value: new THREE.Vector4(cur.length, cur.width, cur.spread, cur.slant) },
    uShaftB: { value: new THREE.Vector4(cur.opacity, cur.edgePower, cur.fresnelPower, 1) },
    uShaftC: { value: new THREE.Vector4(cur.fadeTop, cur.fadeBottom, cur.barCount, cur.barStrength) },
    uShaftD: { value: new THREE.Vector4(cur.seed, 0, 0, 0) },
    uShaftColor: { value: new THREE.Vector4(...hexToLinear(cur.color), 1) },
    uDustA: { value: new THREE.Vector4(cur.dustSize, cur.dustSpeed, cur.dustDrift, cur.dustOpacity) },
    uDustB: { value: new THREE.Vector4(cur.seed, cur.dustCount > 0 ? 1 : 0, 0, 0) },
    uDustColor: { value: new THREE.Vector4(...hexToLinear(cur.dustColor), 1) },
  };
  const shaftMaterial = new THREE.ShaderMaterial({
    name: 'v49_light_shafts_mat',
    uniforms: U,
    vertexShader: SHAFT_VERTEX_SHADER,
    fragmentShader: SHAFT_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const dustMaterial = new THREE.ShaderMaterial({
    name: 'v49_light_shafts_dust_mat',
    uniforms: U,
    vertexShader: DUST_VERTEX_SHADER,
    fragmentShader: DUST_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  let shaftGeometry = null;
  let dustGeometry = null;
  let shaftMesh = null;
  let dustPoints = null;
  let attachedParent = null;
  let updates = 0;
  let rebuilds = 0;
  let report = null;

  function buildShaftGeometry() {
    const verts = [];
    const norms = [];
    const beams = [];
    for (let i = 0; i < cur.shafts; i += 1) {
      const lay = shaftLayoutCPU(i, cur);
      const seed = round4(shaftHashCPU(i, cur.seed + 0.5));
      const top = [lay.topX, lay.topY, lay.topZ];
      const bot = [lay.bottomX, lay.bottomY, lay.bottomZ];
      const axes = [
        { ax: [lay.rightX, lay.rightY, lay.rightZ], nx: lay.sideX, ny: lay.sideY, nz: lay.sideZ },
        { ax: [lay.sideX, lay.sideY, lay.sideZ], nx: lay.rightX, ny: lay.rightY, nz: lay.rightZ },
      ];
      for (const q of axes) {
        const hwT = lay.widthTop * 0.5;
        const hwB = lay.widthBottom * 0.5;
        const TL = [top[0] - q.ax[0] * hwT, top[1] - q.ax[1] * hwT, top[2] - q.ax[2] * hwT];
        const TR = [top[0] + q.ax[0] * hwT, top[1] + q.ax[1] * hwT, top[2] + q.ax[2] * hwT];
        const BL = [bot[0] - q.ax[0] * hwB, bot[1] - q.ax[1] * hwB, bot[2] - q.ax[2] * hwB];
        const BR = [bot[0] + q.ax[0] * hwB, bot[1] + q.ax[1] * hwB, bot[2] + q.ax[2] * hwB];
        const tri = [
          [TL, 0, -1], [BL, 1, -1], [BR, 1, 1],
          [TL, 0, -1], [BR, 1, 1], [TR, 0, 1],
        ];
        for (const [p, bu, bv] of tri) {
          verts.push(p[0], p[1], p[2]);
          norms.push(q.nx, q.ny, q.nz);
          beams.push(bu, bv, seed, i);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(verts), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(norms), 3));
    g.setAttribute('aBeam', new THREE.Float32BufferAttribute(new Float32Array(beams), 4));
    return g;
  }
  function buildDustGeometry() {
    const count = cur.dustCount;
    const pos = new Float32Array(count * 3);
    const dust = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const sd = shaftDustSeedCPU(i, cur);
      pos[i * 3] = sd.x;
      pos[i * 3 + 1] = sd.y;
      pos[i * 3 + 2] = sd.z;
      dust[i * 4] = sd.phase;
      dust[i * 4 + 1] = sd.speed;
      dust[i * 4 + 2] = sd.twinkle;
      dust[i * 4 + 3] = sd.u;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDust', new THREE.Float32BufferAttribute(dust, 4));
    return g;
  }
  function build() {
    if (shaftGeometry && typeof shaftGeometry.dispose === 'function') shaftGeometry.dispose();
    shaftGeometry = buildShaftGeometry();
    if (shaftMesh) {
      shaftMesh.geometry = shaftGeometry;
    } else {
      shaftMesh = new THREE.Mesh(shaftGeometry, shaftMaterial);
      shaftMesh.name = 'v49_light_shafts';
      shaftMesh.frustumCulled = false;
      shaftMesh.renderOrder = 6;
      group.add(shaftMesh);
    }
    if (cur.dustCount > 0) {
      if (dustGeometry && typeof dustGeometry.dispose === 'function') dustGeometry.dispose();
      dustGeometry = buildDustGeometry();
      if (dustPoints) {
        dustPoints.geometry = dustGeometry;
      } else {
        dustPoints = new THREE.Points(dustGeometry, dustMaterial);
        dustPoints.name = 'v49_light_shafts_dust';
        dustPoints.frustumCulled = false;
        dustPoints.renderOrder = 7;
        group.add(dustPoints);
      }
    } else {
      if (dustPoints && dustPoints.parent === group) group.remove(dustPoints);
      if (dustGeometry && typeof dustGeometry.dispose === 'function') dustGeometry.dispose();
      dustGeometry = null;
      dustPoints = null;
    }
    rebuilds += 1;
  }
  function syncUniforms() {
    U.uShaftTime.value = state.time;
    U.uShaftA.value.set(cur.length, cur.width, cur.spread, cur.slant);
    U.uShaftB.value.set(cur.opacity, cur.edgePower, cur.fresnelPower, state.enabled ? 1 : 0);
    U.uShaftC.value.set(cur.fadeTop, cur.fadeBottom, cur.barCount, cur.barStrength);
    U.uShaftD.value.set(cur.seed, 0, 0, 0);
    U.uDustA.value.set(cur.dustSize, cur.dustSpeed, cur.dustDrift, cur.dustOpacity);
    U.uDustB.value.set(cur.seed, state.enabled && cur.dustCount > 0 ? 1 : 0, 0, 0);
  }
  function refreshColors() {
    U.uShaftColor.value.set(...hexToLinear(cur.color), 1);
    U.uDustColor.value.set(...hexToLinear(cur.dustColor), 1);
  }
  build();
  syncUniforms();

  function attach(parent) {
    if (state.disposed) return null;
    if (!parent || parent.isObject3D !== true || typeof parent.add !== 'function') throw new TypeError(label + '.attach: parent Object3D 가 필요합니다');
    if (attachedParent === parent) return group;
    if (attachedParent && group.parent === attachedParent) attachedParent.remove(group);
    attachedParent = parent;
    parent.add(group);
    return group;
  }
  function detach() {
    if (!attachedParent) return false;
    if (group.parent === attachedParent && typeof attachedParent.remove === 'function') attachedParent.remove(group);
    attachedParent = null;
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(SHAFT_PRESETS, name)) return false;
    const next = normalizeLightShaftsOptions(Object.assign({}, SHAFT_PRESETS[name], { seed: cur.seed, name: cur.name }));
    const geometryChanged = next.shafts !== cur.shafts || next.length !== cur.length || next.width !== cur.width
      || next.spread !== cur.spread || next.slant !== cur.slant || next.yaw !== cur.yaw || next.originY !== cur.originY;
    const dustChanged = next.dustCount !== cur.dustCount;
    Object.assign(cur, next);
    state.preset = name;
    if (geometryChanged || dustChanged) build();
    syncUniforms();
    refreshColors();
    return true;
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) state.time += step;
    U.uShaftTime.value = state.time;
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, shafts: cur.shafts,
      dustCount: cur.dustCount, drawCallsAdded: dustPoints ? 2 : 1, attached: attachedParent !== null,
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    U.uShaftTime.value = t;
    return true;
  }
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time), shafts: cur.shafts,
      length: cur.length, width: cur.width, spread: cur.spread, slant: cur.slant, yaw: cur.yaw, originY: cur.originY,
      opacity: cur.opacity, edgePower: cur.edgePower, fresnelPower: cur.fresnelPower, fadeTop: cur.fadeTop,
      fadeBottom: cur.fadeBottom, barCount: cur.barCount, barStrength: cur.barStrength, dustCount: cur.dustCount,
      dustSize: cur.dustSize, dustSpeed: cur.dustSpeed, dustDrift: cur.dustDrift, dustOpacity: cur.dustOpacity,
      color: cur.color, dustColor: cur.dustColor, seed: cur.seed, attached: attachedParent !== null, disposed: state.disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: dustPoints ? 2 : 1, shaftDrawCalls: 1, dustDrawCalls: dustPoints ? 1 : 0, meshes: 1,
      points: dustPoints ? 1 : 0, geometries: dustPoints ? 2 : 1, materials: 2, mappedUniforms: SHAFT_UNIFORM_NAMES.length,
      textures: 0, textureMemoryMB: 0, renderTargets: 0, lightsAdded: 0, vertexCount: shaftGeometry ? shaftGeometry.attributes.position.count : 0,
      dustParticles: cur.dustCount, updates, rebuilds, disposed: state.disposed,
    });
  }
  const setters = {
    setShafts(v) {
      if (!isFiniteNum(v)) return false;
      const n = clamp(Math.round(v), SHAFT_RANGES.shafts[0], SHAFT_RANGES.shafts[1]);
      if (n === cur.shafts) return true;
      cur.shafts = n; build(); return true;
    },
    setLength(v) { if (!isFiniteNum(v)) return false; cur.length = clamp(v, SHAFT_RANGES.length[0], SHAFT_RANGES.length[1]); build(); syncUniforms(); return true; },
    setWidth(v) { if (!isFiniteNum(v)) return false; cur.width = clamp(v, SHAFT_RANGES.width[0], SHAFT_RANGES.width[1]); build(); syncUniforms(); return true; },
    setSpread(v) { if (!isFiniteNum(v)) return false; cur.spread = clamp(v, SHAFT_RANGES.spread[0], SHAFT_RANGES.spread[1]); build(); syncUniforms(); return true; },
    setSlant(v) { if (!isFiniteNum(v)) return false; cur.slant = clamp(v, SHAFT_RANGES.slant[0], SHAFT_RANGES.slant[1]); build(); syncUniforms(); return true; },
    setYaw(v) { if (!isFiniteNum(v)) return false; cur.yaw = clamp(v, SHAFT_RANGES.yaw[0], SHAFT_RANGES.yaw[1]); build(); syncUniforms(); return true; },
    setOriginY(v) { if (!isFiniteNum(v)) return false; cur.originY = clamp(v, SHAFT_RANGES.originY[0], SHAFT_RANGES.originY[1]); build(); syncUniforms(); return true; },
    setOpacity(v) { if (!isFiniteNum(v)) return false; cur.opacity = clamp(v, SHAFT_RANGES.opacity[0], SHAFT_RANGES.opacity[1]); syncUniforms(); return true; },
    setEdgePower(v) { if (!isFiniteNum(v)) return false; cur.edgePower = clamp(v, SHAFT_RANGES.edgePower[0], SHAFT_RANGES.edgePower[1]); syncUniforms(); return true; },
    setFresnelPower(v) { if (!isFiniteNum(v)) return false; cur.fresnelPower = clamp(v, SHAFT_RANGES.fresnelPower[0], SHAFT_RANGES.fresnelPower[1]); syncUniforms(); return true; },
    setFadeTop(v) { if (!isFiniteNum(v)) return false; cur.fadeTop = clamp(v, SHAFT_RANGES.fadeTop[0], SHAFT_RANGES.fadeTop[1]); syncUniforms(); return true; },
    setFadeBottom(v) { if (!isFiniteNum(v)) return false; cur.fadeBottom = clamp(v, SHAFT_RANGES.fadeBottom[0], SHAFT_RANGES.fadeBottom[1]); syncUniforms(); return true; },
    setBarCount(v) {
      if (!isFiniteNum(v)) return false;
      cur.barCount = clamp(Math.round(v), SHAFT_RANGES.barCount[0], SHAFT_RANGES.barCount[1]); syncUniforms(); return true;
    },
    setBarStrength(v) { if (!isFiniteNum(v)) return false; cur.barStrength = clamp(v, SHAFT_RANGES.barStrength[0], SHAFT_RANGES.barStrength[1]); syncUniforms(); return true; },
    setDustCount(v) {
      if (!isFiniteNum(v)) return false;
      const n = clamp(Math.round(v), SHAFT_RANGES.dustCount[0], SHAFT_RANGES.dustCount[1]);
      if (n === cur.dustCount) return true;
      cur.dustCount = n; build(); syncUniforms(); return true;
    },
    setDustSize(v) { if (!isFiniteNum(v)) return false; cur.dustSize = clamp(v, SHAFT_RANGES.dustSize[0], SHAFT_RANGES.dustSize[1]); syncUniforms(); return true; },
    setDustSpeed(v) { if (!isFiniteNum(v)) return false; cur.dustSpeed = clamp(v, SHAFT_RANGES.dustSpeed[0], SHAFT_RANGES.dustSpeed[1]); syncUniforms(); return true; },
    setDustDrift(v) { if (!isFiniteNum(v)) return false; cur.dustDrift = clamp(v, SHAFT_RANGES.dustDrift[0], SHAFT_RANGES.dustDrift[1]); syncUniforms(); return true; },
    setDustOpacity(v) { if (!isFiniteNum(v)) return false; cur.dustOpacity = clamp(v, SHAFT_RANGES.dustOpacity[0], SHAFT_RANGES.dustOpacity[1]); syncUniforms(); return true; },
    setColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.color = hex; refreshColors(); return true; },
    setDustColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.dustColor = hex; refreshColors(); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    state.enabled = false;
    let errors = 0;
    try { detach(); } catch (e) { errors += 1; }
    if (shaftMesh) { try { group.remove(shaftMesh); } catch (e) { errors += 1; } }
    if (dustPoints) { try { group.remove(dustPoints); } catch (e) { errors += 1; } }
    try { if (shaftGeometry && typeof shaftGeometry.dispose === 'function') shaftGeometry.dispose(); } catch (e) { errors += 1; }
    try { if (dustGeometry && typeof dustGeometry.dispose === 'function') dustGeometry.dispose(); } catch (e) { errors += 1; }
    try { if (shaftMaterial && typeof shaftMaterial.dispose === 'function') shaftMaterial.dispose(); } catch (e) { errors += 1; }
    try { if (dustMaterial && typeof dustMaterial.dispose === 'function') dustMaterial.dispose(); } catch (e) { errors += 1; }
    shaftGeometry = null; dustGeometry = null; shaftMesh = null; dustPoints = null;
    report = Object.freeze({
      disposed: true, kind: 'light_shafts', shafts: cur.shafts, meshes: 1, points: cur.dustCount > 0 ? 1 : 0,
      geometries: cur.dustCount > 0 ? 2 : 1, materials: 2, textures: 0, drawCallsAdded: cur.dustCount > 0 ? 2 : 1,
      lightsAdded: 0, errors,
    });
    return report;
  }
  return {
    kind: 'light_shafts', name: o.name, options: o, uniforms: U, group, shaftMaterial, dustMaterial, state: cur,
    get shaftGeometry() { return shaftGeometry; },
    get dustGeometry() { return dustGeometry; },
    get shaftMesh() { return shaftMesh; },
    get dustPoints() { return dustPoints; },
    attach, detach, setPreset: applyPreset, ...setters, update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② WaterStepRippleV49 — 발밑 동심원 물결 링 풀 (1드로우콜 · 최대 8링)
   ════════════════════════════════════════════════════════════════════════ */
const RAW_RIPPLE_PRESETS = {
  puddle: {
    color: '#bfe8ff', opacity: 0.62, life: 0.85, startRadius: 0.22, endRadius: 1.35, ringWidth: 0.13,
    expandPower: 2.2, fadePower: 1.5, edgeSoftness: 0.55, ringsPerStep: 2, yOffset: 0.02,
  },
  coast: {
    color: '#dff4ff', opacity: 0.52, life: 1.05, startRadius: 0.28, endRadius: 1.75, ringWidth: 0.16,
    expandPower: 2.0, fadePower: 1.4, edgeSoftness: 0.65, ringsPerStep: 3, yOffset: 0.02,
  },
  rainStone: {
    color: '#cfe0f2', opacity: 0.44, life: 0.62, startRadius: 0.14, endRadius: 0.92, ringWidth: 0.085,
    expandPower: 2.5, fadePower: 1.7, edgeSoftness: 0.45, ringsPerStep: 2, yOffset: 0.015,
  },
};
/** 프리셋 3종 — puddle(물웅덩이 · 기본) · coast(해안) · rainStone(비 오는 돌판). */
export const RIPPLE_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_RIPPLE_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const RIPPLE_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'puddle', maxRings: 8, strength: 1, seed: 0, name: 'v49_step_ripples' }, RIPPLE_PRESETS.puddle,
));
export const RIPPLE_RANGES = Object.freeze({
  maxRings: Object.freeze([1, 8]), ringsPerStep: Object.freeze([1, 3]), life: Object.freeze([0.15, 3]),
  startRadius: Object.freeze([0.03, 0.8]), endRadius: Object.freeze([0.4, 4]), ringWidth: Object.freeze([0.02, 0.6]),
  opacity: Object.freeze([0.05, 1]), strength: Object.freeze([0, 2]), expandPower: Object.freeze([1, 4.5]),
  fadePower: Object.freeze([0.4, 4]), edgeSoftness: Object.freeze([0.02, 1]), yOffset: Object.freeze([0, 1]),
  seed: Object.freeze([-100, 100]),
});
export const RIPPLE_OPTION_KEYS = Object.freeze([
  'preset', 'maxRings', 'ringsPerStep', 'life', 'startRadius', 'endRadius', 'ringWidth', 'opacity', 'strength',
  'expandPower', 'fadePower', 'edgeSoftness', 'yOffset', 'color', 'seed', 'name',
]);
export const RIPPLE_UNIFORM_NAMES = Object.freeze(['uRippleA', 'uRippleB', 'uRippleC', 'uRippleColor']);
export const RIPPLE_PROGRAM_KEY = 'v49-water-step-ripple-1';

export const RIPPLE_VERTEX_SHADER = [
  'attribute vec4 aRipple;', // (centerX, centerZ, ageNorm 0..1, active)
  'attribute vec2 aRippleMeta;', // (strength, centerY)
  'uniform vec4 uRippleA;', // (startRadius, endRadius, ringWidth, life)
  'uniform vec4 uRippleB;', // (opacity, expandPower, fadePower, edgeSoftness)
  'varying vec2 vRippleLocal;',
  'varying float vRippleRadius;',
  'varying float vRippleAge;',
  'varying float vRippleStrength;',
  'varying float vRippleActive;',
  'void main() {',
  '  float v49RAge = clamp( aRipple.z, 0.0, 1.0 );',
  '  float v49REase = 1.0 - pow( 1.0 - v49RAge, max( uRippleB.y, 1.0 ) );',
  '  float v49RRad = mix( uRippleA.x, uRippleA.y, v49REase );',
  '  float v49RExtent = v49RRad + max( uRippleA.z, 0.001 );',
  '  vec2 v49RLocal = position.xz * v49RExtent;',
  '  vec2 v49RWorld = aRipple.xy + v49RLocal;',
  '  vRippleLocal = v49RLocal;',
  '  vRippleRadius = v49RRad;',
  '  vRippleAge = v49RAge;',
  '  vRippleStrength = aRippleMeta.x;',
  '  vRippleActive = aRipple.w;',
  '  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4( v49RWorld.x, aRippleMeta.y, v49RWorld.y, 1.0 );',
  '}',
].join('\n');
export const RIPPLE_FRAGMENT_SHADER = [
  'uniform vec4 uRippleA;', // (startRadius, endRadius, ringWidth, life)
  'uniform vec4 uRippleB;', // (opacity, expandPower, fadePower, edgeSoftness)
  'uniform vec4 uRippleC;', // (enabled, ringsPerStep, maxRings, seed)
  'uniform vec4 uRippleColor;', // (linear rgb, 1)
  'varying vec2 vRippleLocal;',
  'varying float vRippleRadius;',
  'varying float vRippleAge;',
  'varying float vRippleStrength;',
  'varying float vRippleActive;',
  'void main() {',
  '  float v49RDist = length( vRippleLocal );',
  '  float v49RHalfW = max( uRippleA.z, 0.001 );',
  '  float v49RInner = v49RHalfW * max( uRippleB.w, 0.01 );',
  '  float v49RBand = 1.0 - smoothstep( v49RInner, v49RHalfW, abs( v49RDist - vRippleRadius ) );',
  '  float v49RFade = pow( clamp( 1.0 - vRippleAge, 0.0, 1.0 ), max( uRippleB.z, 0.1 ) );',
  '  float v49RAlpha = clamp( v49RBand * v49RFade * uRippleB.x * vRippleStrength * vRippleActive * uRippleC.x, 0.0, 1.0 );',
  '  if ( v49RAlpha < 0.004 ) discard;',
  '  vec3 v49RCol = uRippleColor.rgb * ( 0.86 + 0.14 * v49RBand );',
  '  gl_FragColor = vec4( v49RCol, v49RAlpha );',
  '}',
].join('\n');
export const RIPPLE_SHADER_SOURCES = Object.freeze({
  vertex: RIPPLE_VERTEX_SHADER, fragment: RIPPLE_FRAGMENT_SHADER, programKey: RIPPLE_PROGRAM_KEY,
});

/** ② 옵션 정규화 — fail-closed. endRadius > startRadius 불변식. */
export function normalizeStepRippleOptions(opts) {
  const label = 'stepRipple';
  const input = assertOptionKeys(opts, RIPPLE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? RIPPLE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(RIPPLE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = RIPPLE_PRESETS[presetName];
  const o = { preset: presetName };
  const intKeys = { maxRings: true, ringsPerStep: true };
  for (const k of Object.keys(RIPPLE_RANGES)) {
    const base = preset[k] === undefined ? RIPPLE_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = intKeys[k] ? readIntRange(v, RIPPLE_RANGES[k], k, label) : readNumRange(v, RIPPLE_RANGES[k], k, label);
  }
  if (o.endRadius <= o.startRadius) throw new RangeError(label + ': endRadius 는 startRadius 보다 커야 합니다');
  o.color = input.color === undefined ? preset.color : readHexColor(input.color, 'color', label);
  o.name = readName(input.name, RIPPLE_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** ② CPU 미러 — 물결 링 프래그먼트 식과 1:1. ageNorm 0..1 · radialDist = 중심에서의 실제 거리(m) · strength 생략 시 1. */
export function rippleSampleCPU(ageNorm, radialDist, opt, strength) {
  const o = opt || RIPPLE_DEFAULTS;
  const age = clamp(isFiniteNum(ageNorm) ? ageNorm : 0, 0, 1);
  const dist = isFiniteNum(radialDist) ? Math.max(radialDist, 0) : 0;
  const startRadius = isFiniteNum(o.startRadius) ? o.startRadius : RIPPLE_DEFAULTS.startRadius;
  const endRadius = Math.max(isFiniteNum(o.endRadius) ? o.endRadius : RIPPLE_DEFAULTS.endRadius, startRadius + 0.001);
  const ringWidth = Math.max(isFiniteNum(o.ringWidth) ? o.ringWidth : RIPPLE_DEFAULTS.ringWidth, 0.001);
  const opacity = isFiniteNum(o.opacity) ? o.opacity : RIPPLE_DEFAULTS.opacity;
  const expandPower = Math.max(isFiniteNum(o.expandPower) ? o.expandPower : RIPPLE_DEFAULTS.expandPower, 1);
  const fadePower = Math.max(isFiniteNum(o.fadePower) ? o.fadePower : RIPPLE_DEFAULTS.fadePower, 0.1);
  const edgeSoftness = Math.max(isFiniteNum(o.edgeSoftness) ? o.edgeSoftness : RIPPLE_DEFAULTS.edgeSoftness, 0.01);
  const strengthMul = clamp(isFiniteNum(strength) ? strength : 1, 0, 2);
  const enabledMul = o.enabled === false ? 0 : 1;
  const ease = 1 - Math.pow(1 - age, expandPower);
  const radius = lerp(startRadius, endRadius, ease);
  const inner = ringWidth * edgeSoftness;
  const band = 1 - sstep(inner, ringWidth, Math.abs(dist - radius));
  const fade = Math.pow(clamp(1 - age, 0, 1), fadePower);
  const alpha = clamp(band * fade * opacity * strengthMul * enabledMul, 0, 1);
  return Object.freeze({ age: round4(age), ease: round4(ease), radius: round4(radius), band: round4(band), fade: round4(fade), alpha: round4(alpha) });
}

/* ── ② 생성기 ── */
export function createStepRipples(THREE, opts) {
  const label = 'darkchoco_shafts_ripples_phasesky_v49.createStepRipples';
  assertThree(THREE, ['Vector4', 'Group', 'Mesh', 'BufferGeometry', 'Float32BufferAttribute', 'ShaderMaterial', 'AdditiveBlending', 'DoubleSide'], label);
  const o = normalizeStepRippleOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const group = new THREE.Group();
  group.name = 'v49_step_ripple_group';
  const U = {
    uRippleA: { value: new THREE.Vector4(cur.startRadius, cur.endRadius, cur.ringWidth, cur.life) },
    uRippleB: { value: new THREE.Vector4(cur.opacity, cur.expandPower, cur.fadePower, cur.edgeSoftness) },
    uRippleC: { value: new THREE.Vector4(1, cur.ringsPerStep, cur.maxRings, cur.seed) },
    uRippleColor: { value: new THREE.Vector4(...hexToLinear(cur.color), 1) },
  };
  const material = new THREE.ShaderMaterial({
    name: 'v49_step_ripple_mat',
    uniforms: U,
    vertexShader: RIPPLE_VERTEX_SHADER,
    fragmentShader: RIPPLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const ECHO_MUL = Object.freeze([1, 0.82, 0.66]);
  const ECHO_STAGGER = 0.14;
  let geometry = null;
  let mesh = null;
  let posArr = null;
  let rippleArr = null;
  let metaArr = null;
  let rippleAttr = null;
  let metaAttr = null;
  let attachedParent = null;
  let updates = 0;
  let spawns = 0;
  let ringsSpawned = 0;
  let recycles = 0;
  let clears = 0;
  let rebuilds = 0;
  let report = null;
  const slots = [];
  const tmpVec = new THREE.Vector3();
  const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]];

  function syncAttributes() {
    if (!rippleArr || !metaArr) return;
    for (let s = 0; s < cur.maxRings; s += 1) {
      const sl = slots[s];
      const active = sl && sl.active && sl.age >= 0 ? 1 : 0;
      const ageNorm = active ? clamp(sl.age / cur.life, 0, 1) : 0;
      const cx = sl ? sl.cx : 0;
      const cz = sl ? sl.cz : 0;
      const str = sl ? sl.strength : 0;
      const cy = sl ? sl.cy : cur.yOffset;
      for (let k = 0; k < 6; k += 1) {
        const o4 = (s * 6 + k) * 4;
        rippleArr[o4] = cx;
        rippleArr[o4 + 1] = cz;
        rippleArr[o4 + 2] = ageNorm;
        rippleArr[o4 + 3] = active;
        const o2 = (s * 6 + k) * 2;
        metaArr[o2] = str;
        metaArr[o2 + 1] = cy;
      }
    }
    if (rippleAttr) rippleAttr.needsUpdate = true;
    if (metaAttr) metaAttr.needsUpdate = true;
  }
  function build() {
    if (geometry && typeof geometry.dispose === 'function') geometry.dispose();
    const max = cur.maxRings;
    posArr = new Float32Array(max * 6 * 3);
    rippleArr = new Float32Array(max * 6 * 4);
    metaArr = new Float32Array(max * 6 * 2);
    for (let s = 0; s < max; s += 1) {
      for (let k = 0; k < 6; k += 1) {
        const o3 = (s * 6 + k) * 3;
        posArr[o3] = CORNERS[k][0];
        posArr[o3 + 1] = 0;
        posArr[o3 + 2] = CORNERS[k][1];
      }
    }
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    rippleAttr = new THREE.Float32BufferAttribute(rippleArr, 4);
    metaAttr = new THREE.Float32BufferAttribute(metaArr, 2);
    // Float32BufferAttribute 는 배열을 복사하므로 핫패스 갱신은 속성의 실제 배열을 직접 쓴다(GC 0).
    rippleArr = rippleAttr.array;
    metaArr = metaAttr.array;
    geometry.setAttribute('aRipple', rippleAttr);
    geometry.setAttribute('aRippleMeta', metaAttr);
    slots.length = 0;
    for (let i = 0; i < max; i += 1) {
      slots.push({ index: i, active: false, age: cur.life, cx: 0, cz: 0, cy: cur.yOffset, strength: 0 });
    }
    rebuilds += 1;
    if (mesh) {
      mesh.geometry = geometry;
    } else {
      mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'v49_step_ripples';
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      group.add(mesh);
    }
    syncAttributes();
  }
  function syncUniforms() {
    U.uRippleA.value.set(cur.startRadius, cur.endRadius, cur.ringWidth, cur.life);
    U.uRippleB.value.set(cur.opacity, cur.expandPower, cur.fadePower, cur.edgeSoftness);
    U.uRippleC.value.set(state.enabled ? 1 : 0, cur.ringsPerStep, cur.maxRings, cur.seed);
  }
  function refreshColors() {
    U.uRippleColor.value.set(...hexToLinear(cur.color), 1);
  }
  build();
  syncUniforms();

  function attach(parent) {
    if (state.disposed) return null;
    if (!parent || parent.isObject3D !== true || typeof parent.add !== 'function') throw new TypeError(label + '.attach: parent Object3D 가 필요합니다');
    if (attachedParent === parent) return group;
    if (attachedParent && group.parent === attachedParent) attachedParent.remove(group);
    attachedParent = parent;
    parent.add(group);
    return group;
  }
  function detach() {
    if (!attachedParent) return false;
    if (group.parent === attachedParent && typeof attachedParent.remove === 'function') attachedParent.remove(group);
    attachedParent = null;
    return true;
  }
  function spawn(source, strength, delay) {
    if (state.disposed || !state.enabled || !slots.length) return -1;
    let px; let py; let pz; let hasY = false;
    if (source && source.isObject3D === true) {
      if (typeof source.updateMatrixWorld === 'function') source.updateMatrixWorld(true);
      tmpVec.setFromMatrixPosition(source.matrixWorld);
      px = tmpVec.x; py = tmpVec.y; pz = tmpVec.z; hasY = true;
    } else if (Array.isArray(source) && source.length >= 2) {
      if (source.length >= 3) { px = source[0]; py = source[1]; pz = source[2]; hasY = true; }
      else { px = source[0]; pz = source[1]; }
    } else if (source && typeof source === 'object') {
      px = source.x; pz = source.z;
      if (isFiniteNum(source.y)) { py = source.y; hasY = true; }
    } else return -1;
    if (!isFiniteNum(px) || !isFiniteNum(pz)) return -1;
    const str = isFiniteNum(strength) ? clamp(strength, 0, 2) : cur.strength;
    const baseDelay = isFiniteNum(delay) ? Math.max(delay, 0) : 0;
    const cy = (hasY && isFiniteNum(py) ? py : 0) + cur.yOffset;
    const stagger = cur.life * ECHO_STAGGER;
    let firstIdx = -1;
    for (let r = 0; r < cur.ringsPerStep; r += 1) {
      let slot = null;
      for (const s of slots) if (!s.active) { slot = s; break; }
      if (!slot) {
        let oldest = slots[0];
        for (const s of slots) if (s.age > oldest.age) oldest = s;
        slot = oldest;
        recycles += 1;
      }
      slot.active = true;
      slot.age = -(baseDelay + r * stagger);
      slot.cx = px; slot.cz = pz; slot.cy = cy;
      slot.strength = str * ECHO_MUL[Math.min(r, ECHO_MUL.length - 1)];
      if (firstIdx < 0) firstIdx = slot.index;
      ringsSpawned += 1;
    }
    spawns += 1;
    syncAttributes();
    return firstIdx;
  }
  function clear() {
    let n = 0;
    for (const s of slots) {
      if (s.active && s.age >= 0) n += 1;
      s.active = false;
      s.age = cur.life;
      s.strength = 0;
    }
    clears += 1;
    syncAttributes();
    return n;
  }
  function activeCount() {
    let n = 0;
    for (const s of slots) if (s.active && s.age >= 0) n += 1;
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
        s.age += step;
        if (s.age >= cur.life) { s.active = false; s.age = cur.life; }
      }
      syncAttributes();
    }
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, activeRings: activeCount(), maxRings: cur.maxRings,
      ringsPerStep: cur.ringsPerStep, ages: Object.freeze(slots.map((s) => round4(s.age))), active: Object.freeze(slots.map((s) => s.active && s.age >= 0)),
    });
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(RIPPLE_PRESETS, name)) return false;
    const next = normalizeStepRippleOptions(Object.assign({}, RIPPLE_PRESETS[name], {
      maxRings: cur.maxRings, strength: cur.strength, seed: cur.seed, name: cur.name,
    }));
    Object.assign(cur, next);
    state.preset = name;
    syncUniforms();
    refreshColors();
    return true;
  }
  const setters = {
    setMaxRings(v) {
      if (!isFiniteNum(v)) return false;
      const n = clamp(Math.round(v), RIPPLE_RANGES.maxRings[0], RIPPLE_RANGES.maxRings[1]);
      if (n === cur.maxRings) return true;
      cur.maxRings = n; build(); syncUniforms(); return true;
    },
    setRingsPerStep(v) {
      if (!isFiniteNum(v)) return false;
      cur.ringsPerStep = clamp(Math.round(v), RIPPLE_RANGES.ringsPerStep[0], RIPPLE_RANGES.ringsPerStep[1]); syncUniforms(); return true;
    },
    setLife(v) { if (!isFiniteNum(v)) return false; cur.life = clamp(v, RIPPLE_RANGES.life[0], RIPPLE_RANGES.life[1]); syncUniforms(); return true; },
    setStartRadius(v) {
      if (!isFiniteNum(v)) return false;
      const r = clamp(v, RIPPLE_RANGES.startRadius[0], RIPPLE_RANGES.startRadius[1]);
      if (r >= cur.endRadius) return false;
      cur.startRadius = r; syncUniforms(); return true;
    },
    setEndRadius(v) {
      if (!isFiniteNum(v)) return false;
      const r = clamp(v, RIPPLE_RANGES.endRadius[0], RIPPLE_RANGES.endRadius[1]);
      if (r <= cur.startRadius) return false;
      cur.endRadius = r; syncUniforms(); return true;
    },
    setRingWidth(v) { if (!isFiniteNum(v)) return false; cur.ringWidth = clamp(v, RIPPLE_RANGES.ringWidth[0], RIPPLE_RANGES.ringWidth[1]); syncUniforms(); return true; },
    setOpacity(v) { if (!isFiniteNum(v)) return false; cur.opacity = clamp(v, RIPPLE_RANGES.opacity[0], RIPPLE_RANGES.opacity[1]); syncUniforms(); return true; },
    setStrength(v) { if (!isFiniteNum(v)) return false; cur.strength = clamp(v, RIPPLE_RANGES.strength[0], RIPPLE_RANGES.strength[1]); return true; },
    setExpandPower(v) { if (!isFiniteNum(v)) return false; cur.expandPower = clamp(v, RIPPLE_RANGES.expandPower[0], RIPPLE_RANGES.expandPower[1]); syncUniforms(); return true; },
    setFadePower(v) { if (!isFiniteNum(v)) return false; cur.fadePower = clamp(v, RIPPLE_RANGES.fadePower[0], RIPPLE_RANGES.fadePower[1]); syncUniforms(); return true; },
    setEdgeSoftness(v) { if (!isFiniteNum(v)) return false; cur.edgeSoftness = clamp(v, RIPPLE_RANGES.edgeSoftness[0], RIPPLE_RANGES.edgeSoftness[1]); syncUniforms(); return true; },
    setYOffset(v) { if (!isFiniteNum(v)) return false; cur.yOffset = clamp(v, RIPPLE_RANGES.yOffset[0], RIPPLE_RANGES.yOffset[1]); return true; },
    setColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.color = hex; refreshColors(); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time), maxRings: cur.maxRings,
      ringsPerStep: cur.ringsPerStep, life: cur.life, startRadius: cur.startRadius, endRadius: cur.endRadius,
      ringWidth: cur.ringWidth, opacity: cur.opacity, strength: cur.strength, expandPower: cur.expandPower,
      fadePower: cur.fadePower, edgeSoftness: cur.edgeSoftness, yOffset: cur.yOffset, color: cur.color, seed: cur.seed,
      attached: attachedParent !== null, activeRings: activeCount(), ages: Object.freeze(slots.map((s) => round4(s.age))),
      active: Object.freeze(slots.map((s) => s.active && s.age >= 0)), disposed: state.disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 1, meshes: 1, geometries: 1, materials: 1, maxRings: cur.maxRings, activeRings: activeCount(),
      mappedUniforms: RIPPLE_UNIFORM_NAMES.length, textures: 0, textureMemoryMB: 0, renderTargets: 0, lightsAdded: 0,
      vertexCount: geometry ? geometry.attributes.position.count : 0, updates, spawns, ringsSpawned, recycles, clears,
      rebuilds, poolRebuilds: 0, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    state.enabled = false;
    let errors = 0;
    try { detach(); } catch (e) { errors += 1; }
    if (mesh) { try { group.remove(mesh); } catch (e) { errors += 1; } }
    try { if (geometry && typeof geometry.dispose === 'function') geometry.dispose(); } catch (e) { errors += 1; }
    try { if (material && typeof material.dispose === 'function') material.dispose(); } catch (e) { errors += 1; }
    for (const s of slots) { s.active = false; s.age = cur.life; }
    geometry = null; mesh = null;
    report = Object.freeze({
      disposed: true, kind: 'step_ripple', maxRings: cur.maxRings, meshes: 1, geometries: 1, materials: 1,
      textures: 0, drawCallsAdded: 1, lightsAdded: 0, errors,
    });
    return report;
  }
  return {
    kind: 'step_ripple', name: o.name, options: o, uniforms: U, group, material, state: cur,
    get mesh() { return mesh; },
    get geometry() { return geometry; },
    get slots() { return slots; },
    attach, detach, spawn, clear, setPreset: applyPreset, ...setters, update, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ BossPhaseAtmosphereV49 — 보스 페이즈 안개·하늘·키라이트 분위기 전환기
   ════════════════════════════════════════════════════════════════════════ */
const RAW_PHASE_PRESETS = {
  standard: {
    phase1: { fogColor: '#16202e', skyColor: '#0d1420', keyColor: '#dfe8ff', keyIntensity: 1.0, fogDensity: 1.0 },
    phase2: { fogColor: '#2a1d1c', skyColor: '#1a1010', keyColor: '#ffd9b0', keyIntensity: 0.94, fogDensity: 1.25 },
    enrage: { fogColor: '#3a1212', skyColor: '#240a0a', keyColor: '#ff8a6a', keyIntensity: 1.15, fogDensity: 1.58 },
  },
  sanctum: {
    phase1: { fogColor: '#1a2430', skyColor: '#101722', keyColor: '#e6f0ff', keyIntensity: 1.0, fogDensity: 1.0 },
    phase2: { fogColor: '#2c2418', skyColor: '#1b150d', keyColor: '#ffe0a0', keyIntensity: 0.95, fogDensity: 1.22 },
    enrage: { fogColor: '#2c1634', skyColor: '#1b0c22', keyColor: '#e0a8ff', keyIntensity: 1.12, fogDensity: 1.5 },
  },
  abyss: {
    phase1: { fogColor: '#102226', skyColor: '#081214', keyColor: '#bfe6e0', keyIntensity: 1.0, fogDensity: 1.0 },
    phase2: { fogColor: '#1e1630', skyColor: '#120c1e', keyColor: '#c8b0ff', keyIntensity: 0.92, fogDensity: 1.3 },
    enrage: { fogColor: '#33120f', skyColor: '#1e0806', keyColor: '#ff7a5c', keyIntensity: 1.18, fogDensity: 1.65 },
  },
};
/** 프리셋 3종 — standard(기본) · sanctum(성소) · abyss(심연). 각각 phase1 → phase2 → enrage 팔레트. */
export const PHASE_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_PHASE_PRESETS).map(([k, v]) => [
    k, Object.freeze(Object.fromEntries(Object.entries(v).map(([p, cfg]) => [p, Object.freeze(Object.assign({}, cfg))]))),
  ]),
));
export const PHASE_NAMES = Object.freeze(['phase1', 'phase2', 'enrage']);
export const PHASE_CHANNELS = Object.freeze(['fogColor', 'skyColor', 'keyColor', 'keyIntensity', 'fogDensity']);
export const PHASE_DEFAULTS = Object.freeze({
  preset: 'standard', duration: 1.8, fogStrength: 1, skyStrength: 1, keyStrength: 1,
  keyIntensityScale: 1, fogDensityScale: 1, name: 'v49_phase_atmosphere',
});
export const PHASE_RANGES = Object.freeze({
  duration: Object.freeze([0.2, 8]), fogStrength: Object.freeze([0, 1]), skyStrength: Object.freeze([0, 1]),
  keyStrength: Object.freeze([0, 1]), keyIntensityScale: Object.freeze([0, 2]), fogDensityScale: Object.freeze([0, 3]),
});
export const PHASE_OPTION_KEYS = Object.freeze([
  'preset', 'duration', 'fogStrength', 'skyStrength', 'keyStrength', 'keyIntensityScale', 'fogDensityScale', 'name',
]);

/** ③ 옵션 정규화 — fail-closed. */
export function normalizePhaseAtmosphereOptions(opts) {
  const label = 'phaseAtmosphere';
  const input = assertOptionKeys(opts, PHASE_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? PHASE_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(PHASE_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const o = { preset: presetName };
  for (const k of Object.keys(PHASE_RANGES)) {
    const v = input[k] === undefined ? PHASE_DEFAULTS[k] : input[k];
    o[k] = readNumRange(v, PHASE_RANGES[k], k, label);
  }
  o.name = readName(input.name, PHASE_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** ③ 선형 RGB → 상관 색온도(K) 근사 — McCamy 근사식(표시용 · 결정론). */
export function linearRGBToKelvinCPU(rgb) {
  const arr = Array.isArray(rgb) ? rgb : [0.5, 0.5, 0.5];
  const r = linearToSrgb(isFiniteNum(arr[0]) ? arr[0] : 0.5);
  const g = linearToSrgb(isFiniteNum(arr[1]) ? arr[1] : 0.5);
  const b = linearToSrgb(isFiniteNum(arr[2]) ? arr[2] : 0.5);
  const X = 0.4124 * r + 0.3576 * g + 0.1805 * b;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
  const sum = X + Y + Z;
  if (sum <= 1e-6) return 6500;
  const x = X / sum;
  const y = Math.max(Y / sum, 0.0001);
  const n = (x - 0.332) / (0.1858 - y);
  const cct = 437 * n * n * n + 3601 * n * n + 6861 * n + 5517;
  return Math.round(clamp(cct, 1500, 12000));
}

/** ③ CPU 미러 — progress(0..1) 를 fromPhase→toPhase 로 smoothstep 보간. origin 이 있으면 Strength 로 원본과 혼합. */
export function phaseAtmosphereSampleCPU(progress, presetName, opt, fromPhase, toPhase, origin) {
  const label = 'phaseAtmosphereSampleCPU';
  const pn = presetName === undefined ? PHASE_DEFAULTS.preset : presetName;
  if (typeof pn !== 'string' || !hasOwn(PHASE_PRESETS, pn)) throw new TypeError(label + ': 알 수 없는 preset ' + String(pn));
  const o = opt || PHASE_DEFAULTS;
  const fromName = fromPhase === undefined ? 'phase1' : fromPhase;
  const toName = toPhase === undefined ? 'phase2' : toPhase;
  if (PHASE_NAMES.indexOf(fromName) < 0) throw new TypeError(label + ': 알 수 없는 fromPhase ' + String(fromName));
  if (PHASE_NAMES.indexOf(toName) < 0) throw new TypeError(label + ': 알 수 없는 toPhase ' + String(toName));
  const p = clamp(isFiniteNum(progress) ? progress : 0, 0, 1);
  const e = sstep(0, 1, p);
  const from = PHASE_PRESETS[pn][fromName];
  const to = PHASE_PRESETS[pn][toName];
  let fogL = mixRGB(hexToLinear(from.fogColor), hexToLinear(to.fogColor), e);
  let skyL = mixRGB(hexToLinear(from.skyColor), hexToLinear(to.skyColor), e);
  let keyL = mixRGB(hexToLinear(from.keyColor), hexToLinear(to.keyColor), e);
  const fogStrength = clamp(isFiniteNum(o.fogStrength) ? o.fogStrength : 1, 0, 1);
  const skyStrength = clamp(isFiniteNum(o.skyStrength) ? o.skyStrength : 1, 0, 1);
  const keyStrength = clamp(isFiniteNum(o.keyStrength) ? o.keyStrength : 1, 0, 1);
  if (origin) {
    if (Array.isArray(origin.fog)) fogL = mixRGB(origin.fog, fogL, fogStrength);
    if (Array.isArray(origin.sky)) skyL = mixRGB(origin.sky, skyL, skyStrength);
    if (Array.isArray(origin.key)) keyL = mixRGB(origin.key, keyL, keyStrength);
  }
  const keyIntensityScale = isFiniteNum(o.keyIntensityScale) ? o.keyIntensityScale : 1;
  const fogDensityScale = isFiniteNum(o.fogDensityScale) ? o.fogDensityScale : 1;
  return Object.freeze({
    progress: round4(p), eased: round4(e),
    fog: Object.freeze(fogL.map(round4)), sky: Object.freeze(skyL.map(round4)), key: Object.freeze(keyL.map(round4)),
    fogHex: linearToHex(fogL), skyHex: linearToHex(skyL), keyHex: linearToHex(keyL),
    keyKelvin: linearRGBToKelvinCPU(keyL),
    keyIntensityMul: round4(lerp(from.keyIntensity, to.keyIntensity, e) * keyIntensityScale),
    fogDensityMul: round4(lerp(from.fogDensity, to.fogDensity, e) * fogDensityScale),
  });
}

/* ── ③ 생성기 ── */
export function createPhaseAtmosphere(THREE, opts) {
  const label = 'darkchoco_shafts_ripples_phasesky_v49.createPhaseAtmosphere';
  assertThree(THREE, ['Color'], label);
  const legacyMode = !(THREE.ColorManagement && THREE.ColorManagement.legacyMode === false);
  const o = normalizePhaseAtmosphereOptions(opts);
  const cur = Object.assign({}, o);
  const state = {
    preset: cur.preset, phase: 'phase1', fromPhase: 'phase1', enabled: true, time: 0,
    transitioning: false, elapsed: cur.duration, duration: cur.duration, name: cur.name, disposed: false,
  };
  let scene = null;
  let fog = null;
  let sky = null;
  let keyLight = null;
  let origFog = null;
  let origSky = null;
  let origKeyColor = null;
  let origKeyIntensity = null;
  let origFogDensity = null;
  let curFogW = null;
  let curSkyW = null;
  let curKeyW = null;
  let curKeyIntensity = 0;
  let curFogDensity = 0;
  let transFrom = null;
  let transitions = 0;
  let updates = 0;
  let appliedFrames = 0;
  let restores = 0;
  let report = null;

  const hexToWork = (hex) => (legacyMode ? hexToSRGBUnit(hex) : hexToLinear(hex));
  const workToHex = (arr) => (legacyMode ? srgbUnitToHex(arr) : linearToHex(arr));
  const workToLinear = (arr) => (legacyMode ? [srgbToLinear(arr[0]), srgbToLinear(arr[1]), srgbToLinear(arr[2])] : arr);

  function isFogTarget(f) { return !!f && typeof f === 'object' && f.color && f.color.isColor === true; }
  function isSkyTarget(s) { return !!s && typeof s === 'object' && s.isColor === true; }
  function isKeyTarget(k) { return !!k && typeof k === 'object' && k.isLight === true && k.color && k.color.isColor === true; }
  function resolvePhase(phase) {
    if (typeof phase === 'number' && Number.isInteger(phase) && phase >= 0 && phase < PHASE_NAMES.length) return PHASE_NAMES[phase];
    if (typeof phase === 'string') {
      if (PHASE_NAMES.indexOf(phase) >= 0) return phase;
      if (phase === '1') return 'phase1';
      if (phase === '2') return 'phase2';
      if (phase === '3' || phase === 'phase3') return 'enrage';
    }
    return null;
  }
  function restoreOriginals() {
    if (fog && fog.color && origFog) {
      fog.color.copy(origFog);
      curFogW = [origFog.r, origFog.g, origFog.b];
    }
    if (fog && origFogDensity !== null) {
      fog.density = origFogDensity;
      curFogDensity = origFogDensity;
    }
    if (sky && origSky) {
      sky.copy(origSky);
      curSkyW = [origSky.r, origSky.g, origSky.b];
    }
    if (keyLight && keyLight.color && origKeyColor) {
      keyLight.color.copy(origKeyColor);
      curKeyW = [origKeyColor.r, origKeyColor.g, origKeyColor.b];
    }
    if (keyLight && origKeyIntensity !== null) {
      keyLight.intensity = origKeyIntensity;
      curKeyIntensity = origKeyIntensity;
    }
    restores += 1;
    return true;
  }
  function targetFor(phaseName) {
    const pal = PHASE_PRESETS[cur.preset][phaseName];
    let fogW = null;
    let skyW = null;
    let keyW = null;
    if (origFog) fogW = mixRGB([origFog.r, origFog.g, origFog.b], hexToWork(pal.fogColor), cur.fogStrength);
    if (origSky) skyW = mixRGB([origSky.r, origSky.g, origSky.b], hexToWork(pal.skyColor), cur.skyStrength);
    if (origKeyColor) keyW = mixRGB([origKeyColor.r, origKeyColor.g, origKeyColor.b], hexToWork(pal.keyColor), cur.keyStrength);
    const keyI = (origKeyIntensity !== null ? origKeyIntensity : 0) * pal.keyIntensity * cur.keyIntensityScale;
    const fogD = (origFogDensity !== null ? origFogDensity : 0) * pal.fogDensity * cur.fogDensityScale;
    return { fogW, skyW, keyW, keyI, fogD };
  }
  function applyValues(fogW, skyW, keyW, keyI, fogD) {
    let applied = 0;
    if (fog && fog.color && fogW) {
      fog.color.setRGB(fogW[0], fogW[1], fogW[2]);
      applied += 1;
      if (origFogDensity !== null) fog.density = fogD;
    }
    if (sky && skyW) {
      sky.setRGB(skyW[0], skyW[1], skyW[2]);
      applied += 1;
    }
    if (keyLight && keyLight.color && keyW) {
      keyLight.color.setRGB(keyW[0], keyW[1], keyW[2]);
      applied += 1;
      if (origKeyIntensity !== null) keyLight.intensity = keyI;
    }
    return applied;
  }
  function snapshotApplied() {
    return {
      fogW: curFogW ? [curFogW[0], curFogW[1], curFogW[2]] : null,
      skyW: curSkyW ? [curSkyW[0], curSkyW[1], curSkyW[2]] : null,
      keyW: curKeyW ? [curKeyW[0], curKeyW[1], curKeyW[2]] : null,
      keyI: curKeyIntensity,
      fogD: curFogDensity,
    };
  }
  function applySnapshot(snap) {
    curFogW = snap.fogW ? [snap.fogW[0], snap.fogW[1], snap.fogW[2]] : null;
    curSkyW = snap.skyW ? [snap.skyW[0], snap.skyW[1], snap.skyW[2]] : null;
    curKeyW = snap.keyW ? [snap.keyW[0], snap.keyW[1], snap.keyW[2]] : null;
    curKeyIntensity = snap.keyI;
    curFogDensity = snap.fogD;
    applyValues(curFogW, curSkyW, curKeyW, curKeyIntensity, curFogDensity);
  }
  function applyProgress(e) {
    if (!transFrom) return 0;
    const tgt = targetFor(state.phase);
    const next = {
      fogW: transFrom.fogW && tgt.fogW ? mixRGB(transFrom.fogW, tgt.fogW, e) : tgt.fogW,
      skyW: transFrom.skyW && tgt.skyW ? mixRGB(transFrom.skyW, tgt.skyW, e) : tgt.skyW,
      keyW: transFrom.keyW && tgt.keyW ? mixRGB(transFrom.keyW, tgt.keyW, e) : tgt.keyW,
      keyI: lerp(transFrom.keyI, tgt.keyI, e),
      fogD: lerp(transFrom.fogD, tgt.fogD, e),
    };
    applySnapshot(next);
    return 1;
  }
  function attachedAny() { return !!(fog || sky || keyLight); }

  function attach(target) {
    if (state.disposed) return null;
    if (!target || typeof target !== 'object') throw new TypeError(label + '.attach: Scene/Object3D 또는 { scene, fog, sky, keyLight } 가 필요합니다');
    let nextScene = null;
    let nextFog = null;
    let nextSky = null;
    let nextKey = null;
    if (target.isObject3D === true) {
      nextScene = target;
      nextFog = target.fog || null;
      nextSky = (target.background && target.background.isColor === true) ? target.background : null;
    } else {
      nextScene = target.scene || null;
      nextFog = target.fog !== undefined ? target.fog : (nextScene ? nextScene.fog : null);
      nextSky = target.sky !== undefined ? target.sky : (nextScene && nextScene.background && nextScene.background.isColor === true ? nextScene.background : null);
      nextKey = target.keyLight || target.light || null;
    }
    if (nextFog !== null && nextFog !== undefined && !isFogTarget(nextFog)) throw new TypeError(label + '.attach: fog 는 .color 를 가진 Fog/FogExp2 여야 합니다');
    if (nextSky !== null && nextSky !== undefined && !isSkyTarget(nextSky)) throw new TypeError(label + '.attach: sky 는 THREE.Color 여야 합니다');
    if (nextKey !== null && nextKey !== undefined && !isKeyTarget(nextKey)) throw new TypeError(label + '.attach: keyLight 는 THREE.Light 여야 합니다');
    if (attachedAny()) restoreOriginals();
    scene = nextScene || null;
    fog = nextFog || null;
    sky = nextSky || null;
    keyLight = nextKey || null;
    origFog = fog && fog.color ? fog.color.clone() : null;
    origSky = sky ? sky.clone() : null;
    origKeyColor = keyLight && keyLight.color ? keyLight.color.clone() : null;
    origKeyIntensity = keyLight && isFiniteNum(keyLight.intensity) ? keyLight.intensity : null;
    origFogDensity = fog && isFiniteNum(fog.density) ? fog.density : null;
    curFogW = origFog ? [origFog.r, origFog.g, origFog.b] : null;
    curSkyW = origSky ? [origSky.r, origSky.g, origSky.b] : null;
    curKeyW = origKeyColor ? [origKeyColor.r, origKeyColor.g, origKeyColor.b] : null;
    curKeyIntensity = origKeyIntensity !== null ? origKeyIntensity : 0;
    curFogDensity = origFogDensity !== null ? origFogDensity : 0;
    state.fromPhase = state.phase;
    state.transitioning = false;
    state.elapsed = state.duration;
    transFrom = null;
    if (state.enabled) {
      const tgt = targetFor(state.phase);
      applySnapshot({ fogW: tgt.fogW, skyW: tgt.skyW, keyW: tgt.keyW, keyI: tgt.keyI, fogD: tgt.fogD });
      state.fromPhase = state.phase;
    }
    return { scene: !!scene, fog: !!fog, sky: !!sky, keyLight: !!keyLight };
  }
  function detach() {
    if (!attachedAny() && !scene) return false;
    if (state.enabled) restoreOriginals();
    scene = null; fog = null; sky = null; keyLight = null;
    origFog = null; origSky = null; origKeyColor = null; origKeyIntensity = null; origFogDensity = null;
    curFogW = null; curSkyW = null; curKeyW = null; curKeyIntensity = 0; curFogDensity = 0;
    transFrom = null; state.transitioning = false;
    return true;
  }
  function snap(phase) {
    const name = resolvePhase(phase);
    if (!name) return false;
    state.phase = name;
    state.fromPhase = name;
    state.transitioning = false;
    state.elapsed = state.duration;
    transFrom = null;
    if (attachedAny() && state.enabled) {
      const tgt = targetFor(name);
      applySnapshot({ fogW: tgt.fogW, skyW: tgt.skyW, keyW: tgt.keyW, keyI: tgt.keyI, fogD: tgt.fogD });
      appliedFrames += 1;
    }
    return true;
  }
  function setPhase(phase, arg) {
    const name = resolvePhase(phase);
    if (!name) return false;
    let dur = cur.duration;
    if (isFiniteNum(arg)) dur = clamp(arg, PHASE_RANGES.duration[0], PHASE_RANGES.duration[1]);
    else if (arg && typeof arg === 'object' && isFiniteNum(arg.duration)) dur = clamp(arg.duration, PHASE_RANGES.duration[0], PHASE_RANGES.duration[1]);
    if (name === state.phase && !state.transitioning) return true;
    state.fromPhase = state.phase;
    state.phase = name;
    state.duration = dur;
    state.elapsed = 0;
    transitions += 1;
    if (attachedAny() && state.enabled) {
      transFrom = snapshotApplied();
      state.transitioning = true;
    } else {
      state.transitioning = false;
      state.elapsed = dur;
    }
    return true;
  }
  function setProgress(p01) {
    if (!isFiniteNum(p01)) return false;
    if (!state.transitioning || !transFrom) return false;
    const p = clamp(p01, 0, 1);
    state.elapsed = state.duration * p;
    applyProgress(sstep(0, 1, p));
    appliedFrames += 1;
    if (p >= 1) {
      state.transitioning = false;
      state.fromPhase = state.phase;
      transFrom = null;
    }
    return true;
  }
  function refreshTargets() {
    if (attachedAny() && state.enabled) {
      if (state.transitioning && transFrom) {
        applyProgress(sstep(0, 1, state.duration > 0 ? clamp(state.elapsed / state.duration, 0, 1) : 1));
      } else {
        const tgt = targetFor(state.phase);
        applySnapshot({ fogW: tgt.fogW, skyW: tgt.skyW, keyW: tgt.keyW, keyI: tgt.keyI, fogD: tgt.fogD });
      }
      appliedFrames += 1;
    }
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    state.time += step;
    if (state.enabled && state.transitioning && transFrom) {
      state.elapsed = Math.min(state.duration, state.elapsed + step);
      const p = state.duration > 0 ? clamp(state.elapsed / state.duration, 0, 1) : 1;
      applyProgress(sstep(0, 1, p));
      appliedFrames += 1;
      if (p >= 1) {
        state.transitioning = false;
        state.fromPhase = state.phase;
        transFrom = null;
      }
    }
    const progress = state.transitioning && state.duration > 0 ? clamp(state.elapsed / state.duration, 0, 1) : 1;
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, phase: state.phase, fromPhase: state.fromPhase,
      transitioning: state.transitioning, progress: round4(progress), duration: state.duration,
    });
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(PHASE_PRESETS, name)) return false;
    cur.preset = name;
    state.preset = name;
    refreshTargets();
    return true;
  }
  function getState() {
    const progress = state.transitioning && state.duration > 0 ? clamp(state.elapsed / state.duration, 0, 1) : 1;
    const fogRGB = curFogW ? Object.freeze(curFogW.map(round4)) : null;
    const skyRGB = curSkyW ? Object.freeze(curSkyW.map(round4)) : null;
    const keyRGB = curKeyW ? Object.freeze(curKeyW.map(round4)) : null;
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, phase: state.phase, fromPhase: state.fromPhase,
      progress: round4(progress), eased: round4(state.transitioning ? sstep(0, 1, progress) : 1), transitioning: state.transitioning,
      duration: state.duration, time: round4(state.time), fogStrength: cur.fogStrength, skyStrength: cur.skyStrength,
      keyStrength: cur.keyStrength, keyIntensityScale: cur.keyIntensityScale, fogDensityScale: cur.fogDensityScale,
      fogRGB, skyRGB, keyRGB,
      fogColor: fogRGB ? workToHex(fogRGB) : null, skyColor: skyRGB ? workToHex(skyRGB) : null, keyColor: keyRGB ? workToHex(keyRGB) : null,
      keyKelvin: keyRGB ? linearRGBToKelvinCPU(workToLinear(keyRGB)) : null,
      keyIntensity: round4(curKeyIntensity), fogDensity: round4(curFogDensity),
      attached: Object.freeze({ scene: !!scene, fog: !!fog, sky: !!sky, keyLight: !!keyLight }), disposed: state.disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, passes: 0, meshes: 0, geometries: 0, materials: 0, mappedUniforms: 0, textures: 0,
      textureMemoryMB: 0, renderTargets: 0, lightsAdded: 0, updates, transitions, appliedFrames, restores, disposed: state.disposed,
    });
  }
  function setEnabled(flag) {
    if (typeof flag !== 'boolean') return false;
    state.enabled = flag;
    if (!attachedAny()) return true;
    if (!flag) {
      restoreOriginals();
    } else {
      snap(state.phase);
    }
    return true;
  }
  const setters = {
    setDuration(v) {
      if (!isFiniteNum(v)) return false;
      cur.duration = clamp(v, PHASE_RANGES.duration[0], PHASE_RANGES.duration[1]);
      if (!state.transitioning) state.duration = cur.duration;
      return true;
    },
    setFogStrength(v) { if (!isFiniteNum(v)) return false; cur.fogStrength = clamp(v, 0, 1); refreshTargets(); return true; },
    setSkyStrength(v) { if (!isFiniteNum(v)) return false; cur.skyStrength = clamp(v, 0, 1); refreshTargets(); return true; },
    setKeyStrength(v) { if (!isFiniteNum(v)) return false; cur.keyStrength = clamp(v, 0, 1); refreshTargets(); return true; },
    setKeyIntensityScale(v) { if (!isFiniteNum(v)) return false; cur.keyIntensityScale = clamp(v, 0, 2); refreshTargets(); return true; },
    setFogDensityScale(v) { if (!isFiniteNum(v)) return false; cur.fogDensityScale = clamp(v, 0, 3); refreshTargets(); return true; },
    setEnabled,
  };
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    state.enabled = false;
    let errors = 0;
    let restored = true;
    try {
      if (attachedAny()) restoreOriginals();
    } catch (e) { restored = false; errors += 1; }
    scene = null; fog = null; sky = null; keyLight = null;
    origFog = null; origSky = null; origKeyColor = null; origKeyIntensity = null; origFogDensity = null;
    transFrom = null; state.transitioning = false;
    report = Object.freeze({
      disposed: true, kind: 'phase_atmosphere', restored, channels: PHASE_CHANNELS.length, drawCallsAdded: 0, lightsAdded: 0,
      textures: 0, renderTargets: 0, errors,
    });
    return report;
  }
  return {
    kind: 'phase_atmosphere', name: o.name, options: o, state: cur, uniforms: null,
    attach, detach, setPhase, snap, setProgress, setPreset: applyPreset, ...setters, restore: restoreOriginals,
    update, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const CatacombLightShaftsV49 = Object.freeze({
  id: 'CatacombLightShaftsV49', create: createLightShafts,
  presets: SHAFT_PRESETS, defaults: SHAFT_DEFAULTS, ranges: SHAFT_RANGES, optionKeys: SHAFT_OPTION_KEYS,
  uniformNames: SHAFT_UNIFORM_NAMES, vertexShader: SHAFT_VERTEX_SHADER, fragmentShader: SHAFT_FRAGMENT_SHADER,
  dustVertexShader: DUST_VERTEX_SHADER, dustFragmentShader: DUST_FRAGMENT_SHADER, shaderSources: SHAFT_SHADER_SOURCES,
  programKey: SHAFT_PROGRAM_KEY, dustProgramKey: DUST_PROGRAM_KEY,
});
export const WaterStepRippleV49 = Object.freeze({
  id: 'WaterStepRippleV49', create: createStepRipples,
  presets: RIPPLE_PRESETS, defaults: RIPPLE_DEFAULTS, ranges: RIPPLE_RANGES, optionKeys: RIPPLE_OPTION_KEYS,
  uniformNames: RIPPLE_UNIFORM_NAMES, vertexShader: RIPPLE_VERTEX_SHADER, fragmentShader: RIPPLE_FRAGMENT_SHADER,
  shaderSources: RIPPLE_SHADER_SOURCES, programKey: RIPPLE_PROGRAM_KEY,
});
export const BossPhaseAtmosphereV49 = Object.freeze({
  id: 'BossPhaseAtmosphereV49', create: createPhaseAtmosphere,
  presets: PHASE_PRESETS, defaults: PHASE_DEFAULTS, ranges: PHASE_RANGES, optionKeys: PHASE_OPTION_KEYS,
  phases: PHASE_NAMES, channels: PHASE_CHANNELS,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (다크뮤즈엔진 자동 검토 항목 반영 — export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lifecycle', deps: Object.freeze([]) });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0, renderTargets: 0, extraLights: 0,
  drawCallsAddedPerLightShafts: 2, drawCallsAddedPerStepRipple: 1, drawCallsAddedPerPhaseAtmosphere: 0, maxStepRipples: 8,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  SHAFT_PRESETS, SHAFT_DEFAULTS, SHAFT_RANGES, SHAFT_OPTION_KEYS, SHAFT_UNIFORM_NAMES, SHAFT_PROGRAM_KEY, DUST_PROGRAM_KEY,
  SHAFT_VERTEX_SHADER, SHAFT_FRAGMENT_SHADER, DUST_VERTEX_SHADER, DUST_FRAGMENT_SHADER, SHAFT_SHADER_SOURCES,
  normalizeLightShaftsOptions, shaftHashCPU, shaftLayoutCPU, shaftSampleCPU, shaftDustSeedCPU, createLightShafts,
  RIPPLE_PRESETS, RIPPLE_DEFAULTS, RIPPLE_RANGES, RIPPLE_OPTION_KEYS, RIPPLE_UNIFORM_NAMES, RIPPLE_PROGRAM_KEY,
  RIPPLE_VERTEX_SHADER, RIPPLE_FRAGMENT_SHADER, RIPPLE_SHADER_SOURCES,
  normalizeStepRippleOptions, rippleSampleCPU, createStepRipples,
  PHASE_PRESETS, PHASE_DEFAULTS, PHASE_RANGES, PHASE_OPTION_KEYS, PHASE_NAMES, PHASE_CHANNELS,
  normalizePhaseAtmosphereOptions, linearRGBToKelvinCPU, phaseAtmosphereSampleCPU, createPhaseAtmosphere,
  CatacombLightShaftsV49, WaterStepRippleV49, BossPhaseAtmosphereV49,
});
export default DEFAULT_EXPORT;
