// darkchoco_caustics_embers_barrier_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.15 (차기 17탄)
//   「수면 바닥 물빛 커스틱스 굴절 무늬 · 아르덴 낙엽/황무지 재·불씨 GPU 드리프트 · 보스 아레나 룬 결계 벽」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~16탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · RenderTarget 0 · Math.random 없음 · DOM 없음 · 결정론.
//  · ① 은 MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치(드로우콜 추가 0 · 지오메트리 0 · 텍스처 0MB).
//  · ② 는 THREE.Points 1개 + 절차 ShaderMaterial(매니저당 1드로우콜 · 지오메트리 1 · 텍스처 0).
//  · ③ 은 ShaderMaterial 1드로우콜 원통 결계 벽(CylinderGeometry 1개 · 텍스처 0 · 라이트 0).
//
//  ■ ① WaterCausticsGroundV49 — createWaterCaustics(THREE, opts) — 분수대·물웅덩이·수면 바닥 물빛 커스틱스(Caustics)
//    · 분수대·물웅덩이·수면 아래 바닥 재질에 비치는 «물빛 굴절 무늬» 를 onBeforeCompile 인플레이스 패치 1드로우콜로 입힌다
//      (재질 복제 0 · 드로우콜 추가 0 · 지오메트리 0 · 텍스처 메모리 0MB · 라이트 0 · RenderTarget 0).
//    · 버텍스: `#include <common>` 뒤 varying vec3 v49CaustWorld, `#include <begin_vertex>` 뒤
//      v49CaustWorld = (modelMatrix * vec4(transformed, 1.0)).xyz.
//    · 프래그먼트: `#include <common>` 뒤 uniform 4(uCaustTime · uCaustA · uCaustB · uCaustColor) + varying,
//      `#include <emissivemap_fragment>` 뒤 월드 XZ 평면을 시간에 따라 흔드는 «꼬인 사인 간섭망» 커스틱스 무늬를 totalEmissiveRadiance 에 가산.
//        p = world.xz · causticScale + seed · t = time · causticSpeed
//        w = vec2(sin(p.y·1.31 + t·0.71), cos(p.x·1.17 − t·0.63)) · warpStrength · q = p + w
//        s1 = sin(q.x·1.43 + t·1.07) + sin(q.y·1.27 − t·0.93)
//        s2 = sin((q.x+q.y)·0.91 − t·0.77) + sin((q.x−q.y)·1.13 + t·0.59)
//        field = (|s1| + |s2|)·0.5 · line = pow(clamp(1 − field·0.5, 0, 1), sharpness)
//        pulse = 0.78 + 0.22·sin(t·0.9 + p.x·0.37 + p.y·0.41)
//        amt = line · pulse · causticIntensity · enabled → totalEmissiveRadiance += uCaustColor.rgb · amt.
//      렌더 화면: 물결 굴절로 밝은 그물망(선)이 움직이고, 깊은 곳은 어둡게 가라앉는다 (exp 없음 · 절제된 톤).
//    · 프리셋 3종: fountain(분수대 · scale 1.15 · speed 0.85 · intensity 0.55 · sharpness 2.6 · warp 0.42 · #a6e8ff) ·
//      puddle(물웅덩이 · 2.2 · 0.55 · 0.36 · 2.1 · 0.30 · #8fd8ff) · basin(수면 바닥/연못 · 1.5 · 1.1 · 0.62 · 3.0 · 0.50 · #b2f0ff).
//    · 옵션(fail-closed · 9종): preset · causticScale · causticSpeed · causticIntensity · causticColor · warpStrength · sharpness · seed · name.
//      불변식: causticScale 0.2~8 · causticSpeed 0~4 · causticIntensity 0~2 · warpStrength 0~1.2 · sharpness 0.8~6 · seed -100~100.
//    · uniform 4: uCaustTime · uCaustA(scale, speed, intensity, sharpness) · uCaustB(warpStrength, enabled, seed, 0) · uCaustColor(linear rgb, 1).
//      캐시 키 v49_water_caustics_v1 · programKey v49-water-caustics-1.
//    · 런타임: attach(material|mesh|group|scene) · detach · setPreset · setCausticScale · setCausticSpeed · setCausticIntensity ·
//      setCausticColor · setWarpStrength · setSharpness · setEnabled · update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수: normalizeWaterCausticsOptions · injectCausticsVertex · injectCausticsFragment · causticSampleCPU.
//
//  ■ ② AmbientLeafAshDriftV49 — createAmbientDrift(THREE, opts) — 아르덴 성 낙엽/꽃잎 · 황무지·던전 재/불씨 GPU 드리프트
//    · 아르덴 성은 은은한 나뭇잎/꽃잎, 황무지·던전은 잿빛 재·불씨 부유 입자가 바람 방향(windX·windZ)대로 선회(swirl)하며
//      떨어지는 THREE.Points GPU 드리프트(매니저당 Points 1개 = 1드로우콜 · ShaderMaterial · 텍스처 0MB · 라이트 0).
//    · 정점 속성: position(영역 박스 안 시드 분포 XZ) + aSeed(vec4: x 위상 · y 속도 · z 선회 위상 · w 종류/강조).
//    · 버텍스 셰이더: phase = fract(aSeed.x + time·fallSpeed·rate/height) · y = baseY + height·(1−phase)
//        wrapX/wrapZ = mod(position + wind·time·rate + area·8, area) − area·0.5 (영역 안 무한 순환)
//        sw = time·swirlSpeed·mix(0.7, 1.3, aSeed.w) + aSeed.z·2π · swirlLift = 0.35 + 0.65·sin(phase·π)
//        p = (wrapX + sin(sw)·swirlRadius·swirlLift, y + sin(sw·1.3+1.7)·swirlRadius·0.18, wrapZ + cos(sw·0.9)·swirlRadius·swirlLift)
//        accent = step(1 − accentMix, aSeed.w) · fade = smoothstep(0,0.12,phase)·(1−smoothstep(0.82,1,phase))
//        twinkle = 0.75 + 0.25·sin(time·mix(1.5,4.5,rate) + aSeed.z·9) · gl_PointSize = clamp(size·(10/−mv.z)·sizeMul, 1, 64).
//    · 프래그먼트 셰이더: gl_PointCoord 절차 모양(leaf 회전 타원 꽃잎/잎 · ash 유기 요철 잿빛 조각 · ember 핫 코어 + 소프트 헤일로),
//      색은 colorA↔colorB 를 accent 로 혼합 + ember/꽃잎 accentGlow 가산 · fade 페이드 · NormalBlending/depthWrite false/toneMapped false.
//    · 프리셋 3종:
//        town(아르덴 성 낙엽/꽃잎 · leaf · count 96 · area 16×12 · height 6 · fall 0.35 · wind (0.35, 0.12) · swirl 0.6/0.5 · size 14 · opacity 0.75 ·
//             colorA #a3bd72 · colorB #f2c6d8 · accentMix 0.35 · accentGlow 0.15)
//        wasteland(황무지 잿빛 재·불씨 · ash · count 128 · area 20×14 · height 7 · fall 0.30 · wind (0.7, −0.2) · swirl 0.9/0.35 · size 11 · opacity 0.62 ·
//             colorA #a49c92 · colorB #ff9a48 · accentMix 0.16 · accentGlow 1.0)
//        abyss(던전/심연 불씨·재 · ember · count 112 · area 14×14 · height 5.5 · fall 0.22 · wind (0.25, 0.4) · swirl 1.1/0.45 · size 13 · opacity 0.72 ·
//             colorA #8a8078 · colorB #ffb066 · accentMix 0.42 · accentGlow 1.25)
//    · 옵션(fail-closed · 20종): preset · count · areaX · areaZ · height · baseY · fallSpeed · windX · windZ · swirlRadius · swirlSpeed ·
//      size · opacity · shape · colorA · colorB · accentMix · accentGlow · seed · name. 불변식: count 16~512 정수 · areaX/Z 2~60 · height 1~30 ·
//      baseY −10~30 · fallSpeed 0.05~4 · wind −5~5 · swirlRadius 0~4 · swirlSpeed 0~5 · size 1~64 · opacity 0.05~1 · accentMix 0~1 · accentGlow 0~2.
//    · uniform 7: uDriftTime · uDriftA(areaX, areaZ, height, baseY) · uDriftB(fallSpeed, windX, windZ, swirlRadius) ·
//      uDriftC(swirlSpeed, size, opacity, enabled) · uDriftD(seed, shapeCode, accentMix, accentGlow) · uDriftColorA · uDriftColorB.
//    · 런타임: attach(parent) · detach() · setPreset · setCount · setAreaSize · setHeight · setBaseY · setFallSpeed · setWind ·
//      setSwirlRadius · setSwirlSpeed · setSize · setOpacity · setColorA · setColorB · setAccentMix · setAccentGlow · setEnabled ·
//      update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등).
//    · 순수 함수: normalizeAmbientDriftOptions · driftHashCPU · driftSeedCPU · driftSampleCPU.
//
//  ■ ③ BossArenaBarrierV49 — createArenaBarrier(THREE, opts) — 보스전 진입 시 아레나 외곽 룬 결계 벽 (1드로우콜)
//    · ShaderMaterial 1드로우콜 원통 결계 벽(CylinderGeometry(1,1,1,segments,1,true) 열린 원통 · scale=(radius, height, radius) ·
//      바닥 y=0 기준 · 가산 · depthWrite false · depthTest true · DoubleSide · toneMapped false).
//    · 절제된 반투명 결계 벽면: 아래·위 가장자리 페이드(edgeFade) · 아주 옅은 벽면(base 0.16) + 희미한 육각 테두리(hexEdge·0.20) +
//      위로 흐르는 스캔 띠(scan·0.10) · 미세한 명멸(shimmer) — 보스전 진입 시 바닥→위로 차오르는 전개(reveal, raise/lower).
//    · 캐릭터 근접 시 «접촉 위치만» 부드럽게 육각 패턴이 떠오르는 거리 반응형:
//        prox = 1 − smoothstep(0, proximityRadius, |worldPos − uBarrierContact.xyz|) · prox = smoothstep(prox)·clamp(contactStrength, 0, 2)
//        contactAmt = prox · (hexEdge + hexCore·0.65 + hexFill·0.22) · pulse
//        alpha = clamp((baseAmt + contactAmt) · opacity · rise · enabled, 0, 1) · 접촉부 색은 contactColor 로 혼합.
//      육각 격자(원통 전개 좌표 vec2(arc, yMeters) · arc = atan(local.x, local.z)·radius):
//        hp = vec2(arc, yMeters)·hexScale · 벌집 최근접 중심 gv = min(mod(hp,h)−h/2, mod(hp−h/2,h)−h/2), h=(1, √3)
//        metric = max(|gv.x|, 0.5|gv.x| + 0.8660254|gv.y|) · edgeDist = 0.5 − metric
//        hexEdge = 1 − smoothstep(0, lineWidth, edgeDist) · hexCore = 1 − smoothstep(0.02, 0.16, |gv|) · hexFill = 1 − smoothstep(0, 0.42, edgeDist).
//    · 프리셋 3종: boss(기본 · 푸른 룬 #8fd6ff · 접촉 #eaf8ff · radius 6 · height 3.2 · opacity 0.62 · hexScale 1.25 · proximity 2.6) ·
//      sanctum(황금 성소 #ffd98a · 접촉 #fff4d0 · radius 5 · height 2.8 · opacity 0.52 · hexScale 1.5 · proximity 2.2) ·
//      abyss(심연 보라 #b58cff · 접촉 #f2e4ff · radius 7 · height 3.8 · opacity 0.7 · hexScale 1.0 · proximity 3.0).
//    · 옵션(fail-closed · 18종): preset · radius · height · segments · baseColor · contactColor · opacity · hexScale · lineWidth ·
//      proximityRadius · pulseDepth · pulseSpeed · edgeFade · riseDuration · contactStrength · seed · name.
//      불변식: radius 1.5~20 · height 1~10 · segments 16~192 정수 · opacity 0.05~1 · hexScale 0.3~4 · lineWidth 0.02~0.3 ·
//      proximityRadius 0.5~8 · pulseDepth 0~0.5 · pulseSpeed 0~8 · edgeFade 0.05~0.6 · riseDuration 0.1~5 · contactStrength 0~2.
//    · uniform 7: uBarrierTime · uBarrierA(radius, height, reveal, enabled) · uBarrierB(hexScale, opacity, proximityRadius, lineWidth) ·
//      uBarrierC(pulseDepth, pulseSpeed, edgeFade, seed) · uBarrierContact(x, y, z, contactStrength) · uBarrierColor · uBarrierContactColor.
//    · 런타임: attach(parent) · detach() · raise(durationSec?) · lower(durationSec?) · setContact(pos|Object3D, strength?) · clearContact() ·
//      setContactStrength · setPreset · setRadius · setHeight · setOpacity · setHexScale · setLineWidth · setProximityRadius ·
//      setPulseDepth · setPulseSpeed · setEdgeFade · setRiseDuration · setBaseColor · setContactColor · setEnabled ·
//      update(dt≤0.25) · seek(t) · getState · getStats · stats · dispose(멱등).
//    · 순수 함수: normalizeArenaBarrierOptions · barrierHexCPU · barrierSampleCPU.
//
//  ■ 통합 편의 메타
//    · BLOCK_META = { id, version, kind: 'lifecycle', deps: [] }
//    · BUDGET_META = { textureMemoryMB: 0, renderTargets: 0, extraLights: 0, drawCallsAddedPerCaustics: 0,
//                      drawCallsAddedPerDrift: 1, drawCallsAddedPerBarrier: 1 }.
//
//  · 검증: qa/test_darkchoco_v49_part17.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part17_preview.html + qa/smoke_darkchoco_v49_part17.py (Playwright WebGL2 실렌더)
//  · 렌더 화면: ① 커스틱스 바닥 3스테이션(분수대·물웅덩이·수면 바닥) + 시간 흐름 커스틱스 곡선
//              ② 드리프트 3프리셋(town 낙엽/꽃잎 · wasteland 재/불씨 · abyss 불씨/재)
//              ③ 보스 아레나 룬 결계 벽 — 캐릭터 접촉부 육각 룬 발광 · 원거리 비접촉
//              ④ 통합 — 커스틱스 물바닥 + 불씨 드리프트 + 룬 결계 벽이 둘러선 보스 아레나
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_caustics_embers_barrier_v49';
export const MODULE_VERSION = '49.15.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const modPos = (x, m) => ((x % m) + m) % m;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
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
   공용 onBeforeCompile 패치 키트 — 머티리얼 인플레이스 패치 (16탄 규격과 동일 계약)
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
    mat.onBeforeCompile = function v49CausticsPatchKitOnBeforeCompile(shader) {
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
    mat.customProgramCacheKey = function v49CausticsPatchKitCacheKey() {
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
   ■ ① WaterCausticsGroundV49 — 분수대·물웅덩이·수면 바닥 물빛 커스틱스
   ════════════════════════════════════════════════════════════════════════ */
const RAW_CAUSTICS_PRESETS = {
  fountain: { causticScale: 1.15, causticSpeed: 0.85, causticIntensity: 0.55, causticColor: '#a6e8ff', warpStrength: 0.42, sharpness: 2.6 },
  puddle: { causticScale: 2.2, causticSpeed: 0.55, causticIntensity: 0.36, causticColor: '#8fd8ff', warpStrength: 0.3, sharpness: 2.1 },
  basin: { causticScale: 1.5, causticSpeed: 1.1, causticIntensity: 0.62, causticColor: '#b2f0ff', warpStrength: 0.5, sharpness: 3.0 },
};
/** 프리셋 3종 — fountain(분수대 · 기본) · puddle(물웅덩이) · basin(수면 바닥/연못). */
export const CAUSTICS_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_CAUSTICS_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const CAUSTICS_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'fountain', seed: 0, name: 'v49_water_caustics' }, CAUSTICS_PRESETS.fountain,
));
export const CAUSTICS_RANGES = Object.freeze({
  causticScale: Object.freeze([0.2, 8]), causticSpeed: Object.freeze([0, 4]), causticIntensity: Object.freeze([0, 2]),
  warpStrength: Object.freeze([0, 1.2]), sharpness: Object.freeze([0.8, 6]), seed: Object.freeze([-100, 100]),
});
export const CAUSTICS_OPTION_KEYS = Object.freeze([
  'preset', 'causticScale', 'causticSpeed', 'causticIntensity', 'causticColor', 'warpStrength', 'sharpness', 'seed', 'name',
]);
export const CAUSTICS_UNIFORM_NAMES = Object.freeze(['uCaustTime', 'uCaustA', 'uCaustB', 'uCaustColor']);
export const CAUSTICS_PATCH_KEY = 'v49_water_caustics_v1';
export const CAUSTICS_PROGRAM_KEY = 'v49-water-caustics-1';

const CAUSTICS_VERTEX_PARS = 'varying vec3 v49CaustWorld;';
const CAUSTICS_VERTEX_BODY = 'v49CaustWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;';
const CAUSTICS_FRAGMENT_PARS = [
  'uniform float uCaustTime;',
  'uniform vec4 uCaustA;', // (causticScale, causticSpeed, causticIntensity, sharpness)
  'uniform vec4 uCaustB;', // (warpStrength, enabled, seed, 0)
  'uniform vec4 uCaustColor;', // (linear rgb, 1)
  'varying vec3 v49CaustWorld;',
].join('\n');
const CAUSTICS_FRAGMENT_BODY = [
  '{',
  '  vec2 v49CaustP = v49CaustWorld.xz * max( uCaustA.x, 0.001 ) + uCaustB.z;',
  '  float v49CaustT = uCaustTime * uCaustA.y;',
  '  vec2 v49CaustW = vec2( sin( v49CaustP.y * 1.31 + v49CaustT * 0.71 ), cos( v49CaustP.x * 1.17 - v49CaustT * 0.63 ) ) * uCaustB.x;',
  '  vec2 v49CaustQ = v49CaustP + v49CaustW;',
  '  float v49CaustS1 = sin( v49CaustQ.x * 1.43 + v49CaustT * 1.07 ) + sin( v49CaustQ.y * 1.27 - v49CaustT * 0.93 );',
  '  float v49CaustS2 = sin( ( v49CaustQ.x + v49CaustQ.y ) * 0.91 - v49CaustT * 0.77 ) + sin( ( v49CaustQ.x - v49CaustQ.y ) * 1.13 + v49CaustT * 0.59 );',
  '  float v49CaustF = ( abs( v49CaustS1 ) + abs( v49CaustS2 ) ) * 0.5;',
  '  float v49CaustLine = pow( clamp( 1.0 - v49CaustF * 0.5, 0.0, 1.0 ), max( uCaustA.w, 0.5 ) );',
  '  float v49CaustPulse = 0.78 + 0.22 * sin( v49CaustT * 0.9 + v49CaustP.x * 0.37 + v49CaustP.y * 0.41 );',
  '  float v49CaustAmt = v49CaustLine * v49CaustPulse * uCaustA.z * uCaustB.y;',
  '  totalEmissiveRadiance += uCaustColor.rgb * v49CaustAmt;',
  '}',
].join('\n');
export const CAUSTICS_SHADER_SOURCES = Object.freeze({
  vertexPars: CAUSTICS_VERTEX_PARS, vertexBody: CAUSTICS_VERTEX_BODY, fragmentPars: CAUSTICS_FRAGMENT_PARS, fragmentBody: CAUSTICS_FRAGMENT_BODY,
  vertexAnchorPars: '#include <common>', vertexAnchorBody: '#include <begin_vertex>',
  fragmentAnchorPars: '#include <common>', fragmentAnchorBody: '#include <emissivemap_fragment>',
  patchKey: CAUSTICS_PATCH_KEY, programKey: CAUSTICS_PROGRAM_KEY,
});

/** ① 옵션 정규화 — fail-closed. */
export function normalizeWaterCausticsOptions(opts) {
  const label = 'waterCaustics';
  const input = assertOptionKeys(opts, CAUSTICS_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? CAUSTICS_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(CAUSTICS_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = CAUSTICS_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of ['causticScale', 'causticSpeed', 'causticIntensity', 'warpStrength', 'sharpness', 'seed']) {
    const base = preset[k] === undefined ? CAUSTICS_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, CAUSTICS_RANGES[k], k, label);
  }
  o.causticColor = input.causticColor === undefined ? preset.causticColor : readHexColor(input.causticColor, 'causticColor', label);
  o.name = readName(input.name, CAUSTICS_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** 버텍스 주입 — `#include <common>` 뒤 varying · `#include <begin_vertex>` 뒤 월드 좌표 (멱등 · 앵커 각 1개). */
export function injectCausticsVertex(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectCausticsVertex: vertex shader 문자열이 필요합니다');
  if (src.indexOf('v49CaustWorld') >= 0) return src;
  const anchorPars = '#include <common>';
  const anchorBody = '#include <begin_vertex>';
  if (src.split(anchorPars).length - 1 !== 1) throw new Error('injectCausticsVertex: ' + anchorPars + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorPars).length - 1) + ')');
  if (src.split(anchorBody).length - 1 !== 1) throw new Error('injectCausticsVertex: ' + anchorBody + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorBody).length - 1) + ')');
  let out = src.replace(anchorPars, anchorPars + '\n' + CAUSTICS_VERTEX_PARS);
  out = out.replace(anchorBody, anchorBody + '\n' + CAUSTICS_VERTEX_BODY);
  return out;
}
/** 프래그먼트 주입 — `#include <common>` 뒤 uniform 4 + varying · `#include <emissivemap_fragment>` 뒤 커스틱스 가산 (멱등). */
export function injectCausticsFragment(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectCausticsFragment: fragment shader 문자열이 필요합니다');
  if (src.indexOf('uCaustA') >= 0) return src;
  const anchorPars = '#include <common>';
  const anchorBody = '#include <emissivemap_fragment>';
  if (src.split(anchorPars).length - 1 !== 1) throw new Error('injectCausticsFragment: ' + anchorPars + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorPars).length - 1) + ')');
  if (src.split(anchorBody).length - 1 !== 1) throw new Error('injectCausticsFragment: ' + anchorBody + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorBody).length - 1) + ')');
  let out = src.replace(anchorPars, anchorPars + '\n' + CAUSTICS_FRAGMENT_PARS);
  out = out.replace(anchorBody, anchorBody + '\n' + CAUSTICS_FRAGMENT_BODY);
  return out;
}

/** ① CPU 미러 — 셰이더 커스틱스 식과 1:1. field · line · pulse · pattern · intensity. */
export function causticSampleCPU(x, z, time, opt, seedOverride) {
  const o = opt || CAUSTICS_DEFAULTS;
  const pxIn = isFiniteNum(x) ? x : 0;
  const pzIn = isFiniteNum(z) ? z : 0;
  const tIn = isFiniteNum(time) ? time : 0;
  const scale = clamp(isFiniteNum(o.causticScale) ? o.causticScale : CAUSTICS_DEFAULTS.causticScale, 0.001, 100);
  const speed = isFiniteNum(o.causticSpeed) ? o.causticSpeed : 0;
  const intensity = isFiniteNum(o.causticIntensity) ? o.causticIntensity : 0;
  const warp = isFiniteNum(o.warpStrength) ? clamp(o.warpStrength, 0, 1.2) : 0;
  const sharpness = Math.max(isFiniteNum(o.sharpness) ? o.sharpness : CAUSTICS_DEFAULTS.sharpness, 0.5);
  const seed = isFiniteNum(seedOverride) ? seedOverride : (isFiniteNum(o.seed) ? o.seed : 0);
  const px = pxIn * scale + seed;
  const pz = pzIn * scale + seed;
  const t = tIn * speed;
  const wx = Math.sin(pz * 1.31 + t * 0.71) * warp;
  const wz = Math.cos(px * 1.17 - t * 0.63) * warp;
  const qx = px + wx;
  const qz = pz + wz;
  const s1 = Math.sin(qx * 1.43 + t * 1.07) + Math.sin(qz * 1.27 - t * 0.93);
  const s2 = Math.sin((qx + qz) * 0.91 - t * 0.77) + Math.sin((qx - qz) * 1.13 + t * 0.59);
  const field = (Math.abs(s1) + Math.abs(s2)) * 0.5;
  const line = Math.pow(clamp(1 - field * 0.5, 0, 1), sharpness);
  const pulse = 0.78 + 0.22 * Math.sin(t * 0.9 + px * 0.37 + pz * 0.41);
  const pattern = clamp(line * pulse, 0, 1);
  const out = line * pulse * intensity;
  return Object.freeze({
    warpedX: round4(wx), warpedZ: round4(wz), field: round4(field), line: round4(line), pulse: round4(pulse),
    pattern: round4(pattern), intensity: round4(out),
  });
}

/* ── ① 생성기 ── */
export function createWaterCaustics(THREE, opts) {
  const label = 'darkchoco_caustics_embers_barrier_v49.createWaterCaustics';
  assertThree(THREE, ['Vector4'], label);
  const o = normalizeWaterCausticsOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const U = {
    uCaustTime: { value: 0 },
    uCaustA: { value: new THREE.Vector4(cur.causticScale, cur.causticSpeed, cur.causticIntensity, cur.sharpness) },
    uCaustB: { value: new THREE.Vector4(cur.warpStrength, 1, cur.seed, 0) },
    uCaustColor: { value: new THREE.Vector4(...hexToLinear(cur.causticColor), 1) },
  };
  const kit = createPatchKit({
    shaderFlag: '__v49CaustPatch', patchKey: CAUSTICS_PATCH_KEY, uniformNames: CAUSTICS_UNIFORM_NAMES, uniforms: U,
    injectVertex: injectCausticsVertex, injectFragment: injectCausticsFragment,
  });
  let updates = 0;
  let report = null;

  function syncUniforms() {
    U.uCaustTime.value = state.time;
    U.uCaustA.value.set(cur.causticScale, cur.causticSpeed, cur.causticIntensity, cur.sharpness);
    U.uCaustB.value.set(cur.warpStrength, state.enabled ? 1 : 0, cur.seed, 0);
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
      sample0: causticSampleCPU(0, 0, state.time, cur),
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    syncUniforms();
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(CAUSTICS_PRESETS, name)) return false;
    const next = normalizeWaterCausticsOptions(Object.assign({}, CAUSTICS_PRESETS[name], { seed: cur.seed, name: cur.name }));
    Object.assign(cur, next);
    U.uCaustColor.value.set(...hexToLinear(next.causticColor), 1);
    state.preset = name;
    syncUniforms();
    return true;
  }
  const setters = {
    setCausticScale(v) { if (!isFiniteNum(v)) return false; cur.causticScale = clamp(v, CAUSTICS_RANGES.causticScale[0], CAUSTICS_RANGES.causticScale[1]); syncUniforms(); return true; },
    setCausticSpeed(v) { if (!isFiniteNum(v)) return false; cur.causticSpeed = clamp(v, CAUSTICS_RANGES.causticSpeed[0], CAUSTICS_RANGES.causticSpeed[1]); syncUniforms(); return true; },
    setCausticIntensity(v) { if (!isFiniteNum(v)) return false; cur.causticIntensity = clamp(v, CAUSTICS_RANGES.causticIntensity[0], CAUSTICS_RANGES.causticIntensity[1]); syncUniforms(); return true; },
    setCausticColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.causticColor = hex; U.uCaustColor.value.set(...hexToLinear(hex), 1); return true; },
    setWarpStrength(v) { if (!isFiniteNum(v)) return false; cur.warpStrength = clamp(v, CAUSTICS_RANGES.warpStrength[0], CAUSTICS_RANGES.warpStrength[1]); syncUniforms(); return true; },
    setSharpness(v) { if (!isFiniteNum(v)) return false; cur.sharpness = clamp(v, CAUSTICS_RANGES.sharpness[0], CAUSTICS_RANGES.sharpness[1]); syncUniforms(); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time),
      causticScale: cur.causticScale, causticSpeed: cur.causticSpeed, causticIntensity: cur.causticIntensity,
      causticColor: cur.causticColor, warpStrength: cur.warpStrength, sharpness: cur.sharpness, seed: cur.seed,
      targets: kit.attachedCount, attachedMaterials: kit.attachedCount,
      sample0: causticSampleCPU(0, 0, state.time, cur),
    });
  }
  function getStats() {
    return Object.freeze({
      mappedUniforms: CAUSTICS_UNIFORM_NAMES.length, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount,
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
    U.uCaustA.value.z = 0; U.uCaustB.value.y = 0;
    report = Object.freeze({ disposed: true, kind: 'water_caustics', materials: mats, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }
  return {
    kind: 'water_caustics', name: o.name, options: o, uniforms: U,
    attach(target) { if (state.disposed) return 0; return kit.attach(target); },
    detach(target) { if (state.disposed) return 0; return kit.detach(target); },
    setPreset: applyPreset, ...setters, update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② AmbientLeafAshDriftV49 — 아르덴 낙엽/황무지·던전 재·불씨 GPU 드리프트
   ════════════════════════════════════════════════════════════════════════ */
const RAW_DRIFT_PRESETS = {
  town: {
    count: 96, areaX: 16, areaZ: 12, height: 6, baseY: 0.05, fallSpeed: 0.35, windX: 0.35, windZ: 0.12, swirlRadius: 0.6, swirlSpeed: 0.5,
    size: 14, opacity: 0.75, shape: 'leaf', colorA: '#a3bd72', colorB: '#f2c6d8', accentMix: 0.35, accentGlow: 0.15,
  },
  wasteland: {
    count: 128, areaX: 20, areaZ: 14, height: 7, baseY: 0.05, fallSpeed: 0.3, windX: 0.7, windZ: -0.2, swirlRadius: 0.9, swirlSpeed: 0.35,
    size: 11, opacity: 0.62, shape: 'ash', colorA: '#a49c92', colorB: '#ff9a48', accentMix: 0.16, accentGlow: 1.0,
  },
  abyss: {
    count: 112, areaX: 14, areaZ: 14, height: 5.5, baseY: 0.05, fallSpeed: 0.22, windX: 0.25, windZ: 0.4, swirlRadius: 1.1, swirlSpeed: 0.45,
    size: 13, opacity: 0.72, shape: 'ember', colorA: '#8a8078', colorB: '#ffb066', accentMix: 0.42, accentGlow: 1.25,
  },
};
/** 프리셋 3종 — town(아르덴 낙엽/꽃잎) · wasteland(황무지 재/불씨) · abyss(던전/심연 불씨/재). */
export const DRIFT_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_DRIFT_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const DRIFT_SHAPES = Object.freeze(['leaf', 'ash', 'ember']);
export const DRIFT_SHAPE_CODES = Object.freeze({ leaf: 0, ash: 1, ember: 2 });
export const DRIFT_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'town', seed: 0, name: 'v49_ambient_drift' }, DRIFT_PRESETS.town,
));
export const DRIFT_RANGES = Object.freeze({
  count: Object.freeze([16, 512]), areaX: Object.freeze([2, 60]), areaZ: Object.freeze([2, 60]), height: Object.freeze([1, 30]),
  baseY: Object.freeze([-10, 30]), fallSpeed: Object.freeze([0.05, 4]), windX: Object.freeze([-5, 5]), windZ: Object.freeze([-5, 5]),
  swirlRadius: Object.freeze([0, 4]), swirlSpeed: Object.freeze([0, 5]), size: Object.freeze([1, 64]), opacity: Object.freeze([0.05, 1]),
  accentMix: Object.freeze([0, 1]), accentGlow: Object.freeze([0, 2]), seed: Object.freeze([-100, 100]),
});
export const DRIFT_OPTION_KEYS = Object.freeze([
  'preset', 'count', 'areaX', 'areaZ', 'height', 'baseY', 'fallSpeed', 'windX', 'windZ', 'swirlRadius', 'swirlSpeed',
  'size', 'opacity', 'shape', 'colorA', 'colorB', 'accentMix', 'accentGlow', 'seed', 'name',
]);
export const DRIFT_UNIFORM_NAMES = Object.freeze([
  'uDriftTime', 'uDriftA', 'uDriftB', 'uDriftC', 'uDriftD', 'uDriftColorA', 'uDriftColorB',
]);
export const DRIFT_PROGRAM_KEY = 'v49-ambient-drift-1';

export const DRIFT_VERTEX_SHADER = [
  'attribute vec4 aSeed;',
  'uniform float uDriftTime;',
  'uniform vec4 uDriftA;', // (areaX, areaZ, height, baseY)
  'uniform vec4 uDriftB;', // (fallSpeed, windX, windZ, swirlRadius)
  'uniform vec4 uDriftC;', // (swirlSpeed, size, opacity, enabled)
  'uniform vec4 uDriftD;', // (seed, shapeCode, accentMix, accentGlow)
  'varying float vDriftAccent;',
  'varying float vDriftFade;',
  'varying float vDriftKind;',
  'varying float vDriftTw;',
  'void main() {',
  '  float rate = mix( 0.65, 1.35, aSeed.y );',
  '  float phase = fract( aSeed.x + uDriftTime * uDriftB.x * rate / max( uDriftA.z, 0.001 ) );',
  '  float y = uDriftA.w + uDriftA.z * ( 1.0 - phase );',
  '  float wrapX = mod( position.x + uDriftB.y * uDriftTime * rate + uDriftA.x * 8.0, uDriftA.x ) - uDriftA.x * 0.5;',
  '  float wrapZ = mod( position.z + uDriftB.z * uDriftTime * rate + uDriftA.y * 8.0, uDriftA.y ) - uDriftA.y * 0.5;',
  '  float sw = uDriftTime * uDriftC.x * mix( 0.7, 1.3, aSeed.w ) + aSeed.z * 6.2831853;',
  '  float swirlLift = 0.35 + 0.65 * sin( phase * 3.1415926 );',
  '  vec3 p = vec3( wrapX + sin( sw ) * uDriftB.w * swirlLift, y + sin( sw * 1.3 + 1.7 ) * uDriftB.w * 0.18, wrapZ + cos( sw * 0.9 ) * uDriftB.w * swirlLift );',
  '  vec4 mv = modelViewMatrix * vec4( p, 1.0 );',
  '  gl_Position = projectionMatrix * mv;',
  '  vDriftAccent = step( 1.0 - uDriftD.z, aSeed.w );',
  '  vDriftKind = aSeed.w;',
  '  vDriftFade = smoothstep( 0.0, 0.12, phase ) * ( 1.0 - smoothstep( 0.82, 1.0, phase ) );',
  '  vDriftTw = 0.75 + 0.25 * sin( uDriftTime * mix( 1.5, 4.5, aSeed.y ) + aSeed.z * 9.0 );',
  '  float szMul = mix( 0.65, 1.35, fract( aSeed.y * 7.31 + aSeed.x * 3.17 ) ) * ( 0.75 + 0.5 * vDriftTw );',
  '  gl_PointSize = clamp( uDriftC.y * ( 10.0 / max( -mv.z, 0.5 ) ) * szMul, 1.0, 64.0 );',
  '}',
].join('\n');
export const DRIFT_FRAGMENT_SHADER = [
  'uniform float uDriftTime;',
  'uniform vec4 uDriftC;', // (swirlSpeed, size, opacity, enabled)
  'uniform vec4 uDriftD;', // (seed, shapeCode, accentMix, accentGlow)
  'uniform vec4 uDriftColorA;', // (linear rgb, 1)
  'uniform vec4 uDriftColorB;', // (linear rgb, 1)
  'varying float vDriftAccent;',
  'varying float vDriftFade;',
  'varying float vDriftKind;',
  'varying float vDriftTw;',
  'void main() {',
  '  vec2 pc = gl_PointCoord - 0.5;',
  '  float alpha = 0.0;',
  '  float glow = 0.0;',
  '  if ( uDriftD.y < 0.5 ) {',
  '    float ang = 0.9 + vDriftKind * 4.0;',
  '    float ca = cos( ang );',
  '    float sa = sin( ang );',
  '    vec2 q = vec2( ca * pc.x + sa * pc.y, -sa * pc.x + ca * pc.y );',
  '    float d = length( vec2( q.x * 2.1, q.y * 1.15 ) );',
  '    alpha = 1.0 - smoothstep( 0.28, 0.5, d );',
  '  } else if ( uDriftD.y < 1.5 ) {',
  '    float r = length( pc );',
  '    float ang = atan( pc.y, pc.x );',
  '    float wobble = 0.42 + 0.1 * sin( ang * 3.0 + vDriftKind * 17.0 + vDriftTw * 6.2831853 );',
  '    alpha = ( 1.0 - smoothstep( wobble * 0.35, wobble, r ) ) * 0.9;',
  '  } else {',
  '    float r = length( pc );',
  '    alpha = 1.0 - smoothstep( 0.16, 0.5, r );',
  '    glow = 1.2 * ( 1.0 - smoothstep( 0.0, 0.24, r ) );',
  '  }',
  '  float accent = vDriftAccent;',
  '  vec3 col = mix( uDriftColorA.rgb, uDriftColorB.rgb, accent );',
  '  col += uDriftColorB.rgb * glow * accent * uDriftD.w;',
  '  float a = alpha * uDriftC.z * vDriftFade * ( uDriftC.w > 0.5 ? 1.0 : 0.0 );',
  '  if ( a < 0.01 ) discard;',
  '  gl_FragColor = vec4( col, a );',
  '}',
].join('\n');
export const DRIFT_SHADER_SOURCES = Object.freeze({
  vertex: DRIFT_VERTEX_SHADER, fragment: DRIFT_FRAGMENT_SHADER, programKey: DRIFT_PROGRAM_KEY,
});

/** ② 옵션 정규화 — fail-closed. */
export function normalizeAmbientDriftOptions(opts) {
  const label = 'ambientDrift';
  const input = assertOptionKeys(opts, DRIFT_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? DRIFT_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(DRIFT_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = DRIFT_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(DRIFT_RANGES)) {
    const base = preset[k] === undefined ? DRIFT_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = (k === 'count') ? readIntRange(v, DRIFT_RANGES[k], k, label) : readNumRange(v, DRIFT_RANGES[k], k, label);
  }
  const shape = input.shape === undefined ? preset.shape : input.shape;
  if (typeof shape !== 'string' || DRIFT_SHAPES.indexOf(shape) < 0) throw new TypeError(label + ': 알 수 없는 shape ' + String(shape));
  o.shape = shape;
  o.colorA = input.colorA === undefined ? preset.colorA : readHexColor(input.colorA, 'colorA', label);
  o.colorB = input.colorB === undefined ? preset.colorB : readHexColor(input.colorB, 'colorB', label);
  o.name = readName(input.name, DRIFT_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** ② 결정론 해시 0..1 — 시드·인덱스만의 순수 함수(Math.random 없음). */
export function driftHashCPU(index, salt) {
  const i = isFiniteNum(index) ? index : 0;
  const s = isFiniteNum(salt) ? salt : 0;
  return fract(Math.sin((i + 1) * 12.9898 + s * 78.233 + 4.1414) * 43758.5453);
}
/** ② 입자 1개 시드 — baseX/baseZ ∈ [-0.5, 0.5](영역 배율 전) · phase/rate/swirl/kind ∈ [0, 1]. */
export function driftSeedCPU(index, seed) {
  const s = isFiniteNum(seed) ? seed : 0;
  const i = isFiniteNum(index) ? index : 0;
  return Object.freeze({
    baseX: round4(driftHashCPU(i, s + 1.3) - 0.5),
    baseZ: round4(driftHashCPU(i, s + 7.9) - 0.5),
    phase: round4(driftHashCPU(i, s + 13.7)),
    rate: round4(driftHashCPU(i, s + 21.1)),
    swirl: round4(driftHashCPU(i, s + 31.3)),
    kind: round4(driftHashCPU(i, s + 43.9)),
  });
}
/** ② CPU 미러 — 버텍스 셰이더 드리프트 식과 1:1. aSeed: [x, y, z, w] | {x,y,z,w}. */
export function driftSampleCPU(baseX, baseZ, aSeed, time, opt, seedOverride) {
  const o = opt || DRIFT_DEFAULTS;
  const g = (idx, key) => (Array.isArray(aSeed) ? aSeed[idx] : (aSeed && aSeed[key]) !== undefined ? aSeed[key] : 0);
  const sx = clamp(isFiniteNum(g(0, 'x')) ? g(0, 'x') : 0, 0, 1);
  const sy = clamp(isFiniteNum(g(1, 'y')) ? g(1, 'y') : 0, 0, 1);
  const sz = clamp(isFiniteNum(g(2, 'z')) ? g(2, 'z') : 0, 0, 1);
  const sw4 = clamp(isFiniteNum(g(3, 'w')) ? g(3, 'w') : 0, 0, 1);
  const t = isFiniteNum(time) ? time : 0;
  const bx = isFiniteNum(baseX) ? baseX : 0;
  const bz = isFiniteNum(baseZ) ? baseZ : 0;
  const areaX = Math.max(isFiniteNum(o.areaX) ? o.areaX : DRIFT_DEFAULTS.areaX, 0.001);
  const areaZ = Math.max(isFiniteNum(o.areaZ) ? o.areaZ : DRIFT_DEFAULTS.areaZ, 0.001);
  const height = Math.max(isFiniteNum(o.height) ? o.height : DRIFT_DEFAULTS.height, 0.001);
  const baseY = isFiniteNum(o.baseY) ? o.baseY : 0;
  const fallSpeed = isFiniteNum(o.fallSpeed) ? o.fallSpeed : 0;
  const windX = isFiniteNum(o.windX) ? o.windX : 0;
  const windZ = isFiniteNum(o.windZ) ? o.windZ : 0;
  const swirlRadius = isFiniteNum(o.swirlRadius) ? o.swirlRadius : 0;
  const swirlSpeed = isFiniteNum(o.swirlSpeed) ? o.swirlSpeed : 0;
  const accentMix = clamp(isFiniteNum(o.accentMix) ? o.accentMix : 0, 0, 1);
  const rate = lerp(0.65, 1.35, sy);
  const phase = fract(sx + t * fallSpeed * rate / height);
  const y0 = baseY + height * (1 - phase);
  const wrapX = modPos(bx + windX * t * rate + areaX * 8, areaX) - areaX * 0.5;
  const wrapZ = modPos(bz + windZ * t * rate + areaZ * 8, areaZ) - areaZ * 0.5;
  const sw = t * swirlSpeed * lerp(0.7, 1.3, sw4) + sz * TAU;
  const swirlLift = 0.35 + 0.65 * Math.sin(phase * Math.PI);
  const x = wrapX + Math.sin(sw) * swirlRadius * swirlLift;
  const y = y0 + Math.sin(sw * 1.3 + 1.7) * swirlRadius * 0.18;
  const z = wrapZ + Math.cos(sw * 0.9) * swirlRadius * swirlLift;
  const accent = sw4 >= 1 - accentMix ? 1 : 0;
  const fade = sstep(0, 0.12, phase) * (1 - sstep(0.82, 1, phase));
  const twinkle = 0.75 + 0.25 * Math.sin(t * lerp(1.5, 4.5, rate) + sz * 9);
  const sizeMul = lerp(0.65, 1.35, fract(sy * 7.31 + sx * 3.17)) * (0.75 + 0.5 * twinkle);
  return Object.freeze({
    phase: round4(phase), x: round4(x), y: round4(y), z: round4(z), wrapX: round4(wrapX), wrapZ: round4(wrapZ),
    swirlAngle: round4(sw), accent, fade: round4(fade), twinkle: round4(twinkle), sizeMul: round4(sizeMul),
  });
}

/* ── ② 생성기 ── */
export function createAmbientDrift(THREE, opts) {
  const label = 'darkchoco_caustics_embers_barrier_v49.createAmbientDrift';
  assertThree(THREE, ['Float32BufferAttribute', 'BufferGeometry', 'Points', 'ShaderMaterial'], label);
  const o = normalizeAmbientDriftOptions(opts);
  const cur = Object.assign({}, o);
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false };
  const U = {
    uDriftTime: { value: 0 },
    uDriftA: { value: new THREE.Vector4(cur.areaX, cur.areaZ, cur.height, cur.baseY) },
    uDriftB: { value: new THREE.Vector4(cur.fallSpeed, cur.windX, cur.windZ, cur.swirlRadius) },
    uDriftC: { value: new THREE.Vector4(cur.swirlSpeed, cur.size, cur.opacity, 1) },
    uDriftD: { value: new THREE.Vector4(cur.seed, DRIFT_SHAPE_CODES[cur.shape], cur.accentMix, cur.accentGlow) },
    uDriftColorA: { value: new THREE.Vector4(...hexToLinear(cur.colorA), 1) },
    uDriftColorB: { value: new THREE.Vector4(...hexToLinear(cur.colorB), 1) },
  };
  const material = new THREE.ShaderMaterial({
    name: 'v49_ambient_drift_mat',
    uniforms: U,
    vertexShader: DRIFT_VERTEX_SHADER,
    fragmentShader: DRIFT_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
  let geometry = null;
  let points = null;
  let attachedParent = null;
  let updates = 0;
  let rebuilds = 0;
  let report = null;

  function buildGeometry() {
    if (geometry && typeof geometry.dispose === 'function') geometry.dispose();
    const count = cur.count;
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const sd = driftSeedCPU(i, cur.seed);
      pos[i * 3] = sd.baseX * cur.areaX;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = sd.baseZ * cur.areaZ;
      seeds[i * 4] = sd.phase;
      seeds[i * 4 + 1] = sd.rate;
      seeds[i * 4 + 2] = sd.swirl;
      seeds[i * 4 + 3] = sd.kind;
    }
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 4));
    rebuilds += 1;
    if (points) { points.geometry = geometry; return; }
    points = new THREE.Points(geometry, material);
    points.name = 'v49_ambient_drift';
    points.frustumCulled = false;
    points.renderOrder = 3;
    if (attachedParent) attachedParent.add(points);
  }
  function syncUniforms() {
    U.uDriftTime.value = state.time;
    U.uDriftA.value.set(cur.areaX, cur.areaZ, cur.height, cur.baseY);
    U.uDriftB.value.set(cur.fallSpeed, cur.windX, cur.windZ, cur.swirlRadius);
    U.uDriftC.value.set(cur.swirlSpeed, cur.size, cur.opacity, state.enabled ? 1 : 0);
    U.uDriftD.value.set(cur.seed, DRIFT_SHAPE_CODES[cur.shape], cur.accentMix, cur.accentGlow);
  }
  function refreshColors() {
    U.uDriftColorA.value.set(...hexToLinear(cur.colorA), 1);
    U.uDriftColorB.value.set(...hexToLinear(cur.colorB), 1);
  }
  buildGeometry();
  syncUniforms();
  refreshColors();

  function attach(parent) {
    if (state.disposed) return null;
    if (!parent || parent.isObject3D !== true || typeof parent.add !== 'function') throw new TypeError(label + '.attach: parent Object3D 가 필요합니다');
    if (attachedParent === parent) return points;
    if (attachedParent && points.parent === attachedParent) attachedParent.remove(points);
    attachedParent = parent;
    parent.add(points);
    return points;
  }
  function detach() {
    if (!attachedParent || !points) return false;
    if (points.parent === attachedParent && typeof attachedParent.remove === 'function') attachedParent.remove(points);
    attachedParent = null;
    return true;
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) state.time += step;
    U.uDriftTime.value = state.time;
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, count: cur.count,
      points: 1, drawCallsAdded: 1, attached: attachedParent !== null,
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    U.uDriftTime.value = t;
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(DRIFT_PRESETS, name)) return false;
    const next = normalizeAmbientDriftOptions(Object.assign({}, DRIFT_PRESETS[name], { seed: cur.seed, name: cur.name }));
    const countChanged = next.count !== cur.count;
    Object.assign(cur, next);
    state.preset = name;
    if (countChanged) buildGeometry();
    syncUniforms();
    refreshColors();
    return true;
  }
  const setters = {
    setCount(v) {
      if (!isFiniteNum(v)) return false;
      const n = clamp(Math.round(v), DRIFT_RANGES.count[0], DRIFT_RANGES.count[1]);
      if (n === cur.count) return true;
      cur.count = n; buildGeometry(); return true;
    },
    setAreaSize(x, z) { if (!isFiniteNum(x) || !isFiniteNum(z)) return false; cur.areaX = clamp(x, DRIFT_RANGES.areaX[0], DRIFT_RANGES.areaX[1]); cur.areaZ = clamp(z, DRIFT_RANGES.areaZ[0], DRIFT_RANGES.areaZ[1]); buildGeometry(); syncUniforms(); return true; },
    setHeight(v) { if (!isFiniteNum(v)) return false; cur.height = clamp(v, DRIFT_RANGES.height[0], DRIFT_RANGES.height[1]); syncUniforms(); return true; },
    setBaseY(v) { if (!isFiniteNum(v)) return false; cur.baseY = clamp(v, DRIFT_RANGES.baseY[0], DRIFT_RANGES.baseY[1]); syncUniforms(); return true; },
    setFallSpeed(v) { if (!isFiniteNum(v)) return false; cur.fallSpeed = clamp(v, DRIFT_RANGES.fallSpeed[0], DRIFT_RANGES.fallSpeed[1]); syncUniforms(); return true; },
    setWind(x, z) { if (!isFiniteNum(x) || !isFiniteNum(z)) return false; cur.windX = clamp(x, DRIFT_RANGES.windX[0], DRIFT_RANGES.windX[1]); cur.windZ = clamp(z, DRIFT_RANGES.windZ[0], DRIFT_RANGES.windZ[1]); syncUniforms(); return true; },
    setSwirlRadius(v) { if (!isFiniteNum(v)) return false; cur.swirlRadius = clamp(v, DRIFT_RANGES.swirlRadius[0], DRIFT_RANGES.swirlRadius[1]); syncUniforms(); return true; },
    setSwirlSpeed(v) { if (!isFiniteNum(v)) return false; cur.swirlSpeed = clamp(v, DRIFT_RANGES.swirlSpeed[0], DRIFT_RANGES.swirlSpeed[1]); syncUniforms(); return true; },
    setSize(v) { if (!isFiniteNum(v)) return false; cur.size = clamp(v, DRIFT_RANGES.size[0], DRIFT_RANGES.size[1]); syncUniforms(); return true; },
    setOpacity(v) { if (!isFiniteNum(v)) return false; cur.opacity = clamp(v, DRIFT_RANGES.opacity[0], DRIFT_RANGES.opacity[1]); syncUniforms(); return true; },
    setColorA(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.colorA = hex; refreshColors(); return true; },
    setColorB(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.colorB = hex; refreshColors(); return true; },
    setAccentMix(v) { if (!isFiniteNum(v)) return false; cur.accentMix = clamp(v, DRIFT_RANGES.accentMix[0], DRIFT_RANGES.accentMix[1]); syncUniforms(); return true; },
    setAccentGlow(v) { if (!isFiniteNum(v)) return false; cur.accentGlow = clamp(v, DRIFT_RANGES.accentGlow[0], DRIFT_RANGES.accentGlow[1]); syncUniforms(); return true; },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time), count: cur.count,
      areaX: cur.areaX, areaZ: cur.areaZ, height: cur.height, baseY: cur.baseY, fallSpeed: cur.fallSpeed,
      windX: cur.windX, windZ: cur.windZ, swirlRadius: cur.swirlRadius, swirlSpeed: cur.swirlSpeed,
      size: cur.size, opacity: cur.opacity, shape: cur.shape, colorA: cur.colorA, colorB: cur.colorB,
      accentMix: cur.accentMix, accentGlow: cur.accentGlow, seed: cur.seed, attached: attachedParent !== null, disposed: state.disposed,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 1, points: 1, particles: cur.count, geometries: 1, materials: 1, mappedUniforms: DRIFT_UNIFORM_NAMES.length,
      textures: 0, textureMemoryMB: 0, lightsAdded: 0, updates, rebuilds, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true; state.enabled = false;
    let errors = 0;
    try { detach(); } catch (e) { errors += 1; }
    try { if (geometry && typeof geometry.dispose === 'function') geometry.dispose(); } catch (e) { errors += 1; }
    try { if (material && typeof material.dispose === 'function') material.dispose(); } catch (e) { errors += 1; }
    geometry = null; points = null;
    report = Object.freeze({ disposed: true, kind: 'ambient_drift', points: 1, geometries: 1, materials: 1, textures: 0, drawCallsAdded: 1, lightsAdded: 0, errors });
    return report;
  }
  return {
    kind: 'ambient_drift', name: o.name, options: o, uniforms: U, material,
    get points() { return points; },
    get geometry() { return geometry; },
    attach, detach, setPreset: applyPreset, ...setters, update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ BossArenaBarrierV49 — 보스 아레나 외곽 절제된 반투명 룬 결계 벽 (1드로우콜)
   ════════════════════════════════════════════════════════════════════════ */
const RAW_BARRIER_PRESETS = {
  boss: {
    baseColor: '#8fd6ff', contactColor: '#eaf8ff', radius: 6.0, height: 3.2, opacity: 0.62, hexScale: 1.25,
    lineWidth: 0.09, proximityRadius: 2.6, pulseDepth: 0.12, pulseSpeed: 1.6, edgeFade: 0.22,
  },
  sanctum: {
    baseColor: '#ffd98a', contactColor: '#fff4d0', radius: 5.0, height: 2.8, opacity: 0.52, hexScale: 1.5,
    lineWidth: 0.08, proximityRadius: 2.2, pulseDepth: 0.1, pulseSpeed: 1.1, edgeFade: 0.25,
  },
  abyss: {
    baseColor: '#b58cff', contactColor: '#f2e4ff', radius: 7.0, height: 3.8, opacity: 0.7, hexScale: 1.0,
    lineWidth: 0.1, proximityRadius: 3.0, pulseDepth: 0.16, pulseSpeed: 2.2, edgeFade: 0.2,
  },
};
/** 프리셋 3종 — boss(푸른 룬 · 기본) · sanctum(황금 성소) · abyss(심연 보라). */
export const BARRIER_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(RAW_BARRIER_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))]),
));
export const BARRIER_DEFAULTS = Object.freeze(Object.assign(
  { preset: 'boss', segments: 96, riseDuration: 0.9, contactStrength: 0, seed: 0, name: 'v49_arena_barrier' }, BARRIER_PRESETS.boss,
));
export const BARRIER_RANGES = Object.freeze({
  radius: Object.freeze([1.5, 20]), height: Object.freeze([1, 10]), segments: Object.freeze([16, 192]),
  opacity: Object.freeze([0.05, 1]), hexScale: Object.freeze([0.3, 4]), lineWidth: Object.freeze([0.02, 0.3]),
  proximityRadius: Object.freeze([0.5, 8]), pulseDepth: Object.freeze([0, 0.5]), pulseSpeed: Object.freeze([0, 8]),
  edgeFade: Object.freeze([0.05, 0.6]), riseDuration: Object.freeze([0.1, 5]), contactStrength: Object.freeze([0, 2]), seed: Object.freeze([-100, 100]),
});
export const BARRIER_OPTION_KEYS = Object.freeze([
  'preset', 'radius', 'height', 'segments', 'baseColor', 'contactColor', 'opacity', 'hexScale', 'lineWidth',
  'proximityRadius', 'pulseDepth', 'pulseSpeed', 'edgeFade', 'riseDuration', 'contactStrength', 'seed', 'name',
]);
export const BARRIER_UNIFORM_NAMES = Object.freeze([
  'uBarrierTime', 'uBarrierA', 'uBarrierB', 'uBarrierC', 'uBarrierContact', 'uBarrierColor', 'uBarrierContactColor',
]);
export const BARRIER_PROGRAM_KEY = 'v49-arena-barrier-1';
export const BARRIER_PHASES = Object.freeze(['hidden', 'rising', 'active', 'lowering']);

export const BARRIER_VERTEX_SHADER = [
  'varying vec3 vBarrierLocal;',
  'varying vec3 vBarrierWorld;',
  'void main() {',
  '  vBarrierLocal = position;',
  '  vec4 v49Bwp = modelMatrix * vec4( position, 1.0 );',
  '  vBarrierWorld = v49Bwp.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * v49Bwp;',
  '}',
].join('\n');
export const BARRIER_FRAGMENT_SHADER = [
  'uniform float uBarrierTime;',
  'uniform vec4 uBarrierA;', // (radius, height, reveal, enabled)
  'uniform vec4 uBarrierB;', // (hexScale, opacity, proximityRadius, lineWidth)
  'uniform vec4 uBarrierC;', // (pulseDepth, pulseSpeed, edgeFade, seed)
  'uniform vec4 uBarrierContact;', // (x, y, z, contactStrength)
  'uniform vec4 uBarrierColor;', // (linear rgb, 1)
  'uniform vec4 uBarrierContactColor;', // (linear rgb, 1)
  'varying vec3 vBarrierLocal;',
  'varying vec3 vBarrierWorld;',
  'void main() {',
  '  float v49BArc = atan( vBarrierLocal.x, vBarrierLocal.z ) * uBarrierA.x;',
  '  float v49BY01 = clamp( vBarrierLocal.y + 0.5, 0.0, 1.0 );',
  '  float v49BYm = v49BY01 * uBarrierA.y;',
  '  float v49BRise = smoothstep( 0.0, 0.12, uBarrierA.z - v49BY01 );',
  '  float v49BEf = max( uBarrierC.z, 0.001 );',
  '  float v49BEdge = smoothstep( 0.0, v49BEf, v49BY01 ) * ( 1.0 - smoothstep( 1.0 - v49BEf, 1.0, v49BY01 ) );',
  '  vec2 v49BHp = vec2( v49BArc, v49BYm ) * max( uBarrierB.x, 0.01 );',
  '  vec2 v49BH = vec2( 1.0, 1.7320508 );',
  '  vec2 v49BA = mod( v49BHp, v49BH ) - v49BH * 0.5;',
  '  vec2 v49BB = mod( v49BHp - v49BH * 0.5, v49BH ) - v49BH * 0.5;',
  '  vec2 v49BGv = dot( v49BA, v49BA ) < dot( v49BB, v49BB ) ? v49BA : v49BB;',
  '  float v49BMetric = max( abs( v49BGv.x ), 0.5 * abs( v49BGv.x ) + 0.8660254 * abs( v49BGv.y ) );',
  '  float v49BEdgeDist = 0.5 - v49BMetric;',
  '  float v49HexEdge = 1.0 - smoothstep( 0.0, max( uBarrierB.w, 0.01 ), v49BEdgeDist );',
  '  float v49HexCore = 1.0 - smoothstep( 0.02, 0.16, length( v49BGv ) );',
  '  float v49HexFill = 1.0 - smoothstep( 0.0, 0.42, v49BEdgeDist );',
  '  float v49BScan = smoothstep( 0.82, 1.0, 0.5 + 0.5 * sin( v49BY01 * 28.0 - uBarrierTime * 1.4 + uBarrierC.w * 0.37 ) );',
  '  float v49BShimmer = 0.75 + 0.25 * sin( v49BYm * 2.6 - uBarrierTime * uBarrierC.y + v49BArc * 0.7 + uBarrierC.w );',
  '  float v49BBase = v49BEdge * ( 0.13 + 0.10 * v49HexEdge + 0.07 * v49BScan ) * v49BShimmer;',
  '  float v49BContactDist = distance( vBarrierWorld, uBarrierContact.xyz );',
  '  float v49BProx = 1.0 - smoothstep( 0.0, max( uBarrierB.z, 0.01 ), v49BContactDist );',
  '  v49BProx = v49BProx * v49BProx * ( 3.0 - 2.0 * v49BProx ) * clamp( uBarrierContact.w, 0.0, 2.0 );',
  '  float v49BPulse = 1.0 - uBarrierC.x * ( 0.5 + 0.5 * sin( uBarrierTime * uBarrierC.y * 2.2 ) );',
  '  float v49BContactAmt = v49BProx * ( v49HexEdge + v49HexCore * 0.65 + v49HexFill * 0.22 ) * v49BPulse;',
  '  float v49BWeight = v49BBase + v49BContactAmt * 1.0;',
  '  float v49BAlpha = clamp( v49BWeight * uBarrierB.y * v49BRise * uBarrierA.w, 0.0, 1.0 );',
  '  if ( v49BAlpha < 0.004 ) discard;',
  '  vec3 v49BCol = ( uBarrierColor.rgb * v49BBase + uBarrierContactColor.rgb * v49BContactAmt * 1.0 ) / max( v49BWeight, 0.0001 );',
  '  gl_FragColor = vec4( v49BCol, v49BAlpha );',
  '}',
].join('\n');
export const BARRIER_SHADER_SOURCES = Object.freeze({
  vertex: BARRIER_VERTEX_SHADER, fragment: BARRIER_FRAGMENT_SHADER, programKey: BARRIER_PROGRAM_KEY,
});

/** ③ 옵션 정규화 — fail-closed. */
export function normalizeArenaBarrierOptions(opts) {
  const label = 'arenaBarrier';
  const input = assertOptionKeys(opts, BARRIER_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? BARRIER_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(BARRIER_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = BARRIER_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(BARRIER_RANGES)) {
    const base = preset[k] === undefined ? BARRIER_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = (k === 'segments') ? readIntRange(v, BARRIER_RANGES[k], k, label) : readNumRange(v, BARRIER_RANGES[k], k, label);
  }
  o.baseColor = input.baseColor === undefined ? preset.baseColor : readHexColor(input.baseColor, 'baseColor', label);
  o.contactColor = input.contactColor === undefined ? preset.contactColor : readHexColor(input.contactColor, 'contactColor', label);
  o.name = readName(input.name, BARRIER_DEFAULTS.name, label);
  return Object.freeze(o);
}

/** ③ 육각 격자 로컬 좌표 — 셰이더 벌집 최근접 중심 · edgeDist(경계 0 · 중심 0.5). */
export function barrierHexCPU(arc, yMeters, hexScale) {
  const hs = Math.max(isFiniteNum(hexScale) ? hexScale : 1, 0.01);
  const hpX = (isFiniteNum(arc) ? arc : 0) * hs;
  const hpY = (isFiniteNum(yMeters) ? yMeters : 0) * hs;
  const HX = 1.0;
  const HY = 1.7320508;
  const aX = modPos(hpX, HX) - HX * 0.5;
  const aY = modPos(hpY, HY) - HY * 0.5;
  const bX = modPos(hpX - HX * 0.5, HX) - HX * 0.5;
  const bY = modPos(hpY - HY * 0.5, HY) - HY * 0.5;
  const useA = aX * aX + aY * aY < bX * bX + bY * bY;
  const gvX = useA ? aX : bX;
  const gvY = useA ? aY : bY;
  const metric = Math.max(Math.abs(gvX), 0.5 * Math.abs(gvX) + 0.8660254 * Math.abs(gvY));
  return Object.freeze({ gvX: round4(gvX), gvY: round4(gvY), edgeDist: round4(0.5 - metric), metric: round4(metric) });
}
/** ③ CPU 미러 — 결계 벽 프래그먼트 식과 1:1. worldPos: 아레나 중심 기준 월드 좌표(바닥 y=0). */
export function barrierSampleCPU(worldPos, time, opt, contact, contactStrength, reveal) {
  const o = opt || BARRIER_DEFAULTS;
  const wp = worldPos || { x: 0, y: 0, z: 0 };
  const wx = isFiniteNum(wp.x) ? wp.x : 0;
  const wy = isFiniteNum(wp.y) ? wp.y : 0;
  const wz = isFiniteNum(wp.z) ? wp.z : 0;
  const t = isFiniteNum(time) ? time : 0;
  const radius = isFiniteNum(o.radius) ? o.radius : BARRIER_DEFAULTS.radius;
  const height = Math.max(isFiniteNum(o.height) ? o.height : BARRIER_DEFAULTS.height, 0.001);
  const opacity = isFiniteNum(o.opacity) ? o.opacity : 0;
  const hexScale = Math.max(isFiniteNum(o.hexScale) ? o.hexScale : 1, 0.01);
  const lineWidth = Math.max(isFiniteNum(o.lineWidth) ? o.lineWidth : 0.09, 0.01);
  const proximityRadius = Math.max(isFiniteNum(o.proximityRadius) ? o.proximityRadius : 2.6, 0.01);
  const pulseDepth = isFiniteNum(o.pulseDepth) ? clamp(o.pulseDepth, 0, 0.5) : 0;
  const pulseSpeed = isFiniteNum(o.pulseSpeed) ? o.pulseSpeed : 0;
  const edgeFade = Math.max(isFiniteNum(o.edgeFade) ? o.edgeFade : 0.22, 0.001);
  const seed = isFiniteNum(o.seed) ? o.seed : 0;
  const rv = isFiniteNum(reveal) ? clamp(reveal, 0, 1) : 1;
  const arc = Math.atan2(wx, wz) * radius;
  const y01 = clamp(wy / height, 0, 1);
  const yMeters = y01 * height;
  const rise = sstep(0, 0.12, rv - y01);
  const edgeMask = sstep(0, edgeFade, y01) * (1 - sstep(1 - edgeFade, 1, y01));
  const hex = barrierHexCPU(arc, yMeters, hexScale);
  const hexEdge = 1 - sstep(0, lineWidth, hex.edgeDist);
  const hexCore = 1 - sstep(0.02, 0.16, Math.hypot(hex.gvX, hex.gvY));
  const hexFill = 1 - sstep(0, 0.42, hex.edgeDist);
  const scan = sstep(0.82, 1, 0.5 + 0.5 * Math.sin(y01 * 28 - t * 1.4 + seed * 0.37));
  const shimmer = 0.75 + 0.25 * Math.sin(yMeters * 2.6 - t * pulseSpeed + arc * 0.7 + seed);
  const baseAmt = edgeMask * (0.13 + 0.1 * hexEdge + 0.07 * scan) * shimmer;
  const strength = contact ? clamp(isFiniteNum(contactStrength) ? contactStrength : 0, 0, 2) : 0;
  let prox = 0;
  if (contact && strength > 0) {
    const cx = isFiniteNum(contact.x) ? contact.x : 0;
    const cy = isFiniteNum(contact.y) ? contact.y : 0;
    const cz = isFiniteNum(contact.z) ? contact.z : 0;
    const cd = Math.hypot(wx - cx, wy - cy, wz - cz);
    const p0 = 1 - sstep(0, proximityRadius, cd);
    prox = p0 * p0 * (3 - 2 * p0) * strength;
  }
  const pulse = 1 - pulseDepth * (0.5 + 0.5 * Math.sin(t * pulseSpeed * 2.2));
  const contactAmt = prox * (hexEdge + hexCore * 0.65 + hexFill * 0.22) * pulse;
  const weight = baseAmt + contactAmt * 1.0;
  const alpha = clamp(weight * opacity * rise, 0, 1);
  const colorMix = weight > 0.0001 ? (contactAmt * 1.0) / weight : 0;
  return Object.freeze({
    arc: round4(arc), y01: round4(y01), rise: round4(rise), edgeMask: round4(edgeMask), hexEdge: round4(hexEdge),
    hexCore: round4(hexCore), hexFill: round4(hexFill), scan: round4(scan), shimmer: round4(shimmer),
    baseAmt: round4(baseAmt), proximity: round4(prox), pulse: round4(pulse), contactAmt: round4(contactAmt),
    alpha: round4(alpha), colorMix: round4(colorMix),
  });
}

/* ── ③ 생성기 ── */
export function createArenaBarrier(THREE, opts) {
  const label = 'darkchoco_caustics_embers_barrier_v49.createArenaBarrier';
  assertThree(THREE, ['Vector3', 'Vector4', 'CylinderGeometry', 'ShaderMaterial', 'Mesh', 'AdditiveBlending', 'DoubleSide'], label);
  const o = normalizeArenaBarrierOptions(opts);
  const cur = Object.assign({}, o);
  const state = {
    preset: cur.preset, enabled: true, time: 0, name: cur.name, disposed: false,
    reveal: 0, revealTarget: 0, revealDuration: cur.riseDuration,
    contact: { x: 0, y: 0, z: 0 }, contactStrength: cur.contactStrength, centerX: 0, centerY: 0, centerZ: 0,
  };
  const U = {
    uBarrierTime: { value: 0 },
    uBarrierA: { value: new THREE.Vector4(cur.radius, cur.height, 0, 1) },
    uBarrierB: { value: new THREE.Vector4(cur.hexScale, cur.opacity, cur.proximityRadius, cur.lineWidth) },
    uBarrierC: { value: new THREE.Vector4(cur.pulseDepth, cur.pulseSpeed, cur.edgeFade, cur.seed) },
    uBarrierContact: { value: new THREE.Vector4(0, 0, 0, cur.contactStrength) },
    uBarrierColor: { value: new THREE.Vector4(...hexToLinear(cur.baseColor), 1) },
    uBarrierContactColor: { value: new THREE.Vector4(...hexToLinear(cur.contactColor), 1) },
  };
  const geometry = new THREE.CylinderGeometry(1, 1, 1, cur.segments, 1, true);
  const material = new THREE.ShaderMaterial({
    name: 'v49_arena_barrier_mat',
    uniforms: U,
    vertexShader: BARRIER_VERTEX_SHADER,
    fragmentShader: BARRIER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'v49_arena_barrier';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  let attachedParent = null;
  let updates = 0;
  let raises = 0;
  let lowers = 0;
  let report = null;
  const tmpVec = new THREE.Vector3();

  function applyTransform() {
    mesh.scale.set(cur.radius, cur.height, cur.radius);
    mesh.position.set(state.centerX, state.centerY + cur.height * 0.5, state.centerZ);
  }
  function syncUniforms() {
    U.uBarrierTime.value = state.time;
    U.uBarrierA.value.set(cur.radius, cur.height, state.reveal, state.enabled ? 1 : 0);
    U.uBarrierB.value.set(cur.hexScale, cur.opacity, cur.proximityRadius, cur.lineWidth);
    U.uBarrierC.value.set(cur.pulseDepth, cur.pulseSpeed, cur.edgeFade, cur.seed);
    U.uBarrierContact.value.set(state.contact.x, state.contact.y, state.contact.z, state.contactStrength);
  }
  applyTransform();
  syncUniforms();

  function phaseOf() {
    if (state.revealTarget > state.reveal) return 'rising';
    if (state.revealTarget < state.reveal) return 'lowering';
    return state.reveal >= 1 ? 'active' : 'hidden';
  }
  function attach(parent) {
    if (state.disposed) return null;
    if (!parent || parent.isObject3D !== true || typeof parent.add !== 'function') throw new TypeError(label + '.attach: parent Object3D 가 필요합니다');
    if (attachedParent === parent) return mesh;
    if (attachedParent && mesh.parent === attachedParent) attachedParent.remove(mesh);
    attachedParent = parent;
    parent.add(mesh);
    return mesh;
  }
  function detach() {
    if (!attachedParent) return false;
    if (mesh.parent === attachedParent && typeof attachedParent.remove === 'function') attachedParent.remove(mesh);
    attachedParent = null;
    return true;
  }
  function raise(durationSec) {
    if (state.disposed) return false;
    let dur = durationSec;
    if (dur === undefined) dur = cur.riseDuration;
    if (!isFiniteNum(dur) || dur < 0) return false;
    raises += 1;
    if (dur === 0) {
      state.reveal = 1; state.revealTarget = 1; state.revealDuration = 0;
    } else {
      state.revealTarget = 1;
      state.revealDuration = clamp(dur, 0.01, 30);
    }
    syncUniforms();
    return true;
  }
  function lower(durationSec) {
    if (state.disposed) return false;
    let dur = durationSec;
    if (dur === undefined) dur = cur.riseDuration;
    if (!isFiniteNum(dur) || dur < 0) return false;
    lowers += 1;
    if (dur === 0) {
      state.reveal = 0; state.revealTarget = 0; state.revealDuration = 0;
    } else {
      state.revealTarget = 0;
      state.revealDuration = clamp(dur, 0.01, 30);
    }
    syncUniforms();
    return true;
  }
  function setContact(target, strength) {
    if (state.disposed) return false;
    let x; let y; let z;
    if (target && typeof target.getWorldPosition === 'function') {
      target.getWorldPosition(tmpVec);
      x = tmpVec.x; y = tmpVec.y; z = tmpVec.z;
    } else if (Array.isArray(target) && target.length >= 3) {
      x = target[0]; y = target[1]; z = target[2];
    } else if (target && typeof target === 'object') {
      x = target.x; y = target.y; z = target.z;
    } else return false;
    if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) return false;
    const st = strength === undefined ? 1 : strength;
    if (!isFiniteNum(st)) return false;
    state.contact.x = x; state.contact.y = y; state.contact.z = z;
    state.contactStrength = clamp(st, BARRIER_RANGES.contactStrength[0], BARRIER_RANGES.contactStrength[1]);
    syncUniforms();
    return true;
  }
  function clearContact() {
    if (state.disposed) return false;
    state.contactStrength = 0;
    syncUniforms();
    return true;
  }
  function update(dt) {
    if (state.disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    if (state.enabled) state.time += step;
    if (state.reveal !== state.revealTarget && state.revealDuration > 0) {
      const delta = step / state.revealDuration;
      if (state.revealTarget > state.reveal) state.reveal = Math.min(state.revealTarget, state.reveal + delta);
      else state.reveal = Math.max(state.revealTarget, state.reveal - delta);
      if (Math.abs(state.reveal - state.revealTarget) < 1e-9) state.reveal = state.revealTarget;
    }
    syncUniforms();
    return Object.freeze({
      time: round4(state.time), enabled: state.enabled, preset: state.preset, phase: phaseOf(),
      reveal: round4(state.reveal), revealTarget: state.revealTarget, contactStrength: round4(state.contactStrength),
    });
  }
  function seek(t) {
    if (!isFiniteNum(t) || t < 0) return false;
    state.time = t;
    syncUniforms();
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(BARRIER_PRESETS, name)) return false;
    const next = normalizeArenaBarrierOptions(Object.assign({}, BARRIER_PRESETS[name], {
      segments: cur.segments, riseDuration: cur.riseDuration, contactStrength: state.contactStrength, seed: cur.seed, name: cur.name,
    }));
    Object.assign(cur, next);
    U.uBarrierColor.value.set(...hexToLinear(next.baseColor), 1);
    U.uBarrierContactColor.value.set(...hexToLinear(next.contactColor), 1);
    state.preset = name;
    applyTransform();
    syncUniforms();
    return true;
  }
  const setters = {
    setRadius(v) { if (!isFiniteNum(v)) return false; cur.radius = clamp(v, BARRIER_RANGES.radius[0], BARRIER_RANGES.radius[1]); applyTransform(); syncUniforms(); return true; },
    setHeight(v) { if (!isFiniteNum(v)) return false; cur.height = clamp(v, BARRIER_RANGES.height[0], BARRIER_RANGES.height[1]); applyTransform(); syncUniforms(); return true; },
    setOpacity(v) { if (!isFiniteNum(v)) return false; cur.opacity = clamp(v, BARRIER_RANGES.opacity[0], BARRIER_RANGES.opacity[1]); syncUniforms(); return true; },
    setHexScale(v) { if (!isFiniteNum(v)) return false; cur.hexScale = clamp(v, BARRIER_RANGES.hexScale[0], BARRIER_RANGES.hexScale[1]); syncUniforms(); return true; },
    setLineWidth(v) { if (!isFiniteNum(v)) return false; cur.lineWidth = clamp(v, BARRIER_RANGES.lineWidth[0], BARRIER_RANGES.lineWidth[1]); syncUniforms(); return true; },
    setProximityRadius(v) { if (!isFiniteNum(v)) return false; cur.proximityRadius = clamp(v, BARRIER_RANGES.proximityRadius[0], BARRIER_RANGES.proximityRadius[1]); syncUniforms(); return true; },
    setPulseDepth(v) { if (!isFiniteNum(v)) return false; cur.pulseDepth = clamp(v, BARRIER_RANGES.pulseDepth[0], BARRIER_RANGES.pulseDepth[1]); syncUniforms(); return true; },
    setPulseSpeed(v) { if (!isFiniteNum(v)) return false; cur.pulseSpeed = clamp(v, BARRIER_RANGES.pulseSpeed[0], BARRIER_RANGES.pulseSpeed[1]); syncUniforms(); return true; },
    setEdgeFade(v) { if (!isFiniteNum(v)) return false; cur.edgeFade = clamp(v, BARRIER_RANGES.edgeFade[0], BARRIER_RANGES.edgeFade[1]); syncUniforms(); return true; },
    setRiseDuration(v) { if (!isFiniteNum(v)) return false; cur.riseDuration = clamp(v, BARRIER_RANGES.riseDuration[0], BARRIER_RANGES.riseDuration[1]); return true; },
    setContactStrength(v) { if (!isFiniteNum(v)) return false; state.contactStrength = clamp(v, BARRIER_RANGES.contactStrength[0], BARRIER_RANGES.contactStrength[1]); syncUniforms(); return true; },
    setBaseColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.baseColor = hex; U.uBarrierColor.value.set(...hexToLinear(hex), 1); return true; },
    setContactColor(hex) { if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false; cur.contactColor = hex; U.uBarrierContactColor.value.set(...hexToLinear(hex), 1); return true; },
    setPosition(x, y, z) {
      if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) return false;
      state.centerX = x; state.centerY = y; state.centerZ = z; applyTransform(); return true;
    },
    setEnabled(flag) { if (typeof flag !== 'boolean') return false; state.enabled = flag; syncUniforms(); return true; },
  };
  function getState() {
    return Object.freeze({
      name: state.name, preset: state.preset, enabled: state.enabled, time: round4(state.time), disposed: state.disposed,
      phase: phaseOf(), reveal: round4(state.reveal), revealTarget: state.revealTarget, revealDuration: state.revealDuration,
      radius: cur.radius, height: cur.height, segments: cur.segments, opacity: cur.opacity, hexScale: cur.hexScale,
      lineWidth: cur.lineWidth, proximityRadius: cur.proximityRadius, pulseDepth: cur.pulseDepth, pulseSpeed: cur.pulseSpeed,
      edgeFade: cur.edgeFade, riseDuration: cur.riseDuration, contactStrength: round4(state.contactStrength),
      contact: Object.freeze({ x: round4(state.contact.x), y: round4(state.contact.y), z: round4(state.contact.z) }),
      baseColor: cur.baseColor, contactColor: cur.contactColor, seed: cur.seed, attached: attachedParent !== null,
      meshName: mesh.name, meshScale: Object.freeze({ x: round4(mesh.scale.x), y: round4(mesh.scale.y), z: round4(mesh.scale.z) }),
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 1, meshes: 1, geometries: 1, materials: 1, mappedUniforms: BARRIER_UNIFORM_NAMES.length,
      textures: 0, textureMemoryMB: 0, lightsAdded: 0, updates, raises, lowers, disposed: state.disposed,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true; state.enabled = false;
    let errors = 0;
    try { detach(); } catch (e) { errors += 1; }
    try { if (geometry && typeof geometry.dispose === 'function') geometry.dispose(); } catch (e) { errors += 1; }
    try { if (material && typeof material.dispose === 'function') material.dispose(); } catch (e) { errors += 1; }
    state.reveal = 0; state.revealTarget = 0;
    report = Object.freeze({ disposed: true, kind: 'arena_barrier', meshes: 1, materials: 1, textures: 0, drawCallsAdded: 1, lightsAdded: 0, errors });
    return report;
  }
  return {
    kind: 'arena_barrier', name: o.name, options: o, uniforms: U, mesh,
    attach, detach, raise, lower, setContact, clearContact,
    setPreset: applyPreset, ...setters, update, seek, getState, getStats, dispose,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const WaterCausticsGroundV49 = Object.freeze({
  id: 'WaterCausticsGroundV49', create: createWaterCaustics,
  presets: CAUSTICS_PRESETS, defaults: CAUSTICS_DEFAULTS, ranges: CAUSTICS_RANGES, optionKeys: CAUSTICS_OPTION_KEYS,
  uniformNames: CAUSTICS_UNIFORM_NAMES, shaderSources: CAUSTICS_SHADER_SOURCES, patchKey: CAUSTICS_PATCH_KEY, programKey: CAUSTICS_PROGRAM_KEY,
});
export const AmbientLeafAshDriftV49 = Object.freeze({
  id: 'AmbientLeafAshDriftV49', create: createAmbientDrift,
  presets: DRIFT_PRESETS, defaults: DRIFT_DEFAULTS, ranges: DRIFT_RANGES, optionKeys: DRIFT_OPTION_KEYS,
  shapes: DRIFT_SHAPES, shapeCodes: DRIFT_SHAPE_CODES, uniformNames: DRIFT_UNIFORM_NAMES,
  vertexShader: DRIFT_VERTEX_SHADER, fragmentShader: DRIFT_FRAGMENT_SHADER, shaderSources: DRIFT_SHADER_SOURCES, programKey: DRIFT_PROGRAM_KEY,
});
export const BossArenaBarrierV49 = Object.freeze({
  id: 'BossArenaBarrierV49', create: createArenaBarrier,
  presets: BARRIER_PRESETS, defaults: BARRIER_DEFAULTS, ranges: BARRIER_RANGES, optionKeys: BARRIER_OPTION_KEYS,
  uniformNames: BARRIER_UNIFORM_NAMES, phases: BARRIER_PHASES, vertexShader: BARRIER_VERTEX_SHADER,
  fragmentShader: BARRIER_FRAGMENT_SHADER, shaderSources: BARRIER_SHADER_SOURCES, programKey: BARRIER_PROGRAM_KEY,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (다크뮤즈엔진 자동 검토 반영 — export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lifecycle', deps: Object.freeze([]) });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0, renderTargets: 0, extraLights: 0, drawCallsAddedPerCaustics: 0, drawCallsAddedPerDrift: 1, drawCallsAddedPerBarrier: 1,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, BLOCK_META, BUDGET_META,
  CAUSTICS_PRESETS, CAUSTICS_DEFAULTS, CAUSTICS_RANGES, CAUSTICS_OPTION_KEYS, CAUSTICS_UNIFORM_NAMES, CAUSTICS_SHADER_SOURCES,
  CAUSTICS_PATCH_KEY, CAUSTICS_PROGRAM_KEY,
  DRIFT_PRESETS, DRIFT_SHAPES, DRIFT_SHAPE_CODES, DRIFT_DEFAULTS, DRIFT_RANGES, DRIFT_OPTION_KEYS, DRIFT_UNIFORM_NAMES,
  DRIFT_PROGRAM_KEY, DRIFT_VERTEX_SHADER, DRIFT_FRAGMENT_SHADER, DRIFT_SHADER_SOURCES,
  BARRIER_PRESETS, BARRIER_DEFAULTS, BARRIER_RANGES, BARRIER_OPTION_KEYS, BARRIER_UNIFORM_NAMES, BARRIER_PROGRAM_KEY,
  BARRIER_PHASES, BARRIER_VERTEX_SHADER, BARRIER_FRAGMENT_SHADER, BARRIER_SHADER_SOURCES,
  WaterCausticsGroundV49, AmbientLeafAshDriftV49, BossArenaBarrierV49,
  createWaterCaustics, createAmbientDrift, createArenaBarrier,
  normalizeWaterCausticsOptions, normalizeAmbientDriftOptions, normalizeArenaBarrierOptions,
  injectCausticsVertex, injectCausticsFragment, causticSampleCPU,
  driftHashCPU, driftSeedCPU, driftSampleCPU,
  barrierHexCPU, barrierSampleCPU,
});
export default DEFAULT_EXPORT;
