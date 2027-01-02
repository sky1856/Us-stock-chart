/* 《아르카 성단》 4대 몰입 키트 — ③ 시간의 흔적 PBR 패치 (aging_shader_patch.js)
 * ─────────────────────────────────────────────────────────────────────────
 * 기존 MeshStandardMaterial / MeshPhysicalMaterial 에 onBeforeCompile 한 겹만 얹어
 *   wear(마모도 0~1) · soot(그을음 0~1) 유니폼을 절차적으로 반영한다.
 *   · 추가 텍스처 0 (map · roughnessMap · normalMap … 어느 것도 새로 만들지 않음)
 *   · transmission 0 (유리/굴절 경로를 절대 켜지 않음 — iOS 부담 0)
 *   · 출격 후  → 도자기 모서리 미세 그을음 + 골드 트림 스크래치/러프니스 상승
 *   · 정비 후  → wear/soot 를 낮추면 유약 광택·샴페인 골드 반사가 그대로 복원
 *   · DOT #1038 기체 생애 기록(living-world-core 의 wear 0~10000)과 직결:
 *       fromLivingWear(st.wear) → { wear: 0..1, soot }
 *
 * 사용:
 *   import { applyAging, setAging, fromLivingWear } from './aging_shader_patch.js';
 *   applyAging(material, { wear: 0.5, soot: 0.42, noiseScale: 2.2 });
 *   setAging(material, fromLivingWear(livingRig.wear));   // 유니폼만 갱신(재컴파일 없음)
 * ─────────────────────────────────────────────────────────────────────────
 */

export const AGING_VERSION = 'arka-aging-v1';
export const AGING_UNIFORM_NAMES = Object.freeze([
  'uArkaWear', 'uArkaSoot', 'uArkaNoiseScale', 'uArkaSootColor', 'uArkaScratchColor', 'uArkaScratchStrength'
]);

/* 전후 비교 렌더 3컷 — wear 0.0 / 0.5 / 1.0 (soot 는 마모에 비례해 스며든다). */
export const AGING_TEST_PRESETS = Object.freeze([
  Object.freeze({ id: 'wear_000', label: 'wear 0.0', wear: 0.0, soot: 0.0, caption: '정비 직후 — 유약 광택 · 샴페인 골드 반사' }),
  Object.freeze({ id: 'wear_050', label: 'wear 0.5', wear: 0.5, soot: 0.45, caption: '출격 누적 — 모서리 그을음 · 트림 스크래치' }),
  Object.freeze({ id: 'wear_100', label: 'wear 1.0', wear: 1.0, soot: 0.9, caption: '장기 운용 — 깊은 그을음 · 무광 마모' })
]);

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

const VERT_PARS = /* glsl */`
varying vec3 vArkaAgingP;
`;
const VERT_BODY = /* glsl */`
vArkaAgingP = position;
`;
const FRAG_PARS = /* glsl */`
uniform float uArkaWear;
uniform float uArkaSoot;
uniform float uArkaNoiseScale;
uniform float uArkaScratchStrength;
uniform vec3 uArkaSootColor;
uniform vec3 uArkaScratchColor;
varying vec3 vArkaAgingP;

float arkaHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float arkaNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = arkaHash31(i);
  float n100 = arkaHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = arkaHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = arkaHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = arkaHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = arkaHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = arkaHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = arkaHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float arkaFbm3(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * arkaNoise3(p);
    p = p * 2.03 + vec3(11.7, 5.3, 7.1);
    a *= 0.5;
  }
  return s;
}
`;
/* normal_fragment_begin 직후 — roughnessFactor · metalnessFactor · normal · diffuseColor 가 모두 준비된 지점. */
const FRAG_BODY = /* glsl */`
float arkaEdge = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
arkaEdge = pow(arkaEdge, 1.7);
float arkaN1 = arkaFbm3(vArkaAgingP * uArkaNoiseScale);
float arkaN2 = arkaFbm3(vArkaAgingP * uArkaNoiseScale * 3.6 + 23.1);
float arkaGrain = arkaNoise3(vArkaAgingP * uArkaNoiseScale * 11.0);
/* ① 그을음 — 모서리(프레넬 림)·저주파 얼룩·미세 그레인이 겹쳐 앉는다 + 큰 그을음 얼룩 */
float arkaSootMask = uArkaSoot * smoothstep(0.20, 0.74, arkaEdge * 0.80 + arkaN1 * 1.10 + arkaGrain * 0.16 - 0.14);
arkaSootMask *= (0.55 + 0.45 * arkaN2);
arkaSootMask += uArkaSoot * smoothstep(0.44, 0.80, arkaN2) * 0.36;
arkaSootMask = clamp(arkaSootMask, 0.0, 0.94);
/* ② 마모 스크래치 — 두 방향으로 늘인 고주파 밴드 + 모서리 마모 */
float arkaScr1 = smoothstep(0.68, 0.88, arkaNoise3(vec3(vArkaAgingP.x * 22.0, vArkaAgingP.y * 3.2, vArkaAgingP.z * 22.0)));
float arkaScr2 = smoothstep(0.72, 0.90, arkaNoise3(vec3(vArkaAgingP.x * 3.4, vArkaAgingP.y * 24.0, vArkaAgingP.z * 4.2)));
float arkaScratch = clamp(arkaScr1 + arkaScr2 * 0.8, 0.0, 1.0) * uArkaWear * uArkaScratchStrength;
float arkaEdgeWear = uArkaWear * arkaEdge * (0.45 + 0.55 * arkaN2);
/* ③ PBR 응답 — 추가 텍스처 0 · transmission 0 */
diffuseColor.rgb = mix(diffuseColor.rgb, uArkaSootColor, arkaSootMask * 0.80);
diffuseColor.rgb = mix(diffuseColor.rgb, uArkaScratchColor, arkaScratch * 0.10);
roughnessFactor = clamp(roughnessFactor + arkaSootMask * 0.34 + arkaEdgeWear * 0.28 + arkaScratch * 0.20, 0.04, 1.0);
metalnessFactor = clamp(metalnessFactor * (1.0 - arkaSootMask * 0.55) + arkaScratch * 0.06, 0.0, 1.0);
`;
/* lights_physical_fragment 직후 — 클리어코트(유약)까지 그을음·마모에 반응시킨다. */
const FRAG_PHYS = /* glsl */`
#ifdef USE_CLEARCOAT
  material.clearcoat = clamp(material.clearcoat * (1.0 - arkaSootMask * 0.88 - arkaEdgeWear * 0.35), 0.0, 1.0);
  material.clearcoatRoughness = clamp(material.clearcoatRoughness + arkaSootMask * 0.35 + arkaEdgeWear * 0.25, 0.0, 1.0);
#endif
`;

function isSupported(material) {
  return !!(material && (material.isMeshStandardMaterial || material.isMeshPhysicalMaterial));
}

/**
 * 기존 PBR 머티리얼에 시간의 흔적 유니폼을 부착한다 (in-place, 같은 머티리얼 반환).
 * @param {THREE.MeshStandardMaterial|THREE.MeshPhysicalMaterial} material
 * @param {{wear?:number, soot?:number, noiseScale?:number, sootColor?:number[], scratchColor?:number[], scratchStrength?:number}} options
 */
export function applyAging(material, options = {}) {
  if (!isSupported(material)) throw new TypeError('applyAging: MeshStandardMaterial / MeshPhysicalMaterial 만 지원합니다');
  const existing = material.userData && material.userData.arkaAging;
  if (existing && existing.version === AGING_VERSION) { setAging(material, options); return material; }

  const uniforms = {
    uArkaWear: { value: clamp01(options.wear != null ? options.wear : 0) },
    uArkaSoot: { value: clamp01(options.soot != null ? options.soot : 0) },
    uArkaNoiseScale: { value: options.noiseScale != null ? Number(options.noiseScale) : 2.2 },
    uArkaScratchStrength: { value: options.scratchStrength != null ? Number(options.scratchStrength) : 1.0 },
    uArkaSootColor: { value: (options.sootColor || [0.030, 0.025, 0.021]).slice(0, 3) },
    uArkaScratchColor: { value: (options.scratchColor || [0.60, 0.54, 0.43]).slice(0, 3) }
  };

  const prevOBC = material.onBeforeCompile;
  const prevKeyFn = material.customProgramCacheKey;
  const entry = {
    version: AGING_VERSION, uniforms,
    installedAt: (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(),
    compileCount: 0, lastCompileMisses: [],
    prevOBC, prevKeyFn,
    originalOnBeforeCompile: prevOBC, originalCacheKey: prevKeyFn
  };

  entry.onBeforeCompile = function (shader, renderer) {
    if (typeof prevOBC === 'function') prevOBC.call(this, shader, renderer);
    const misses = [];
    const patch = (src, needle, inject, label) => {
      if (src.indexOf(needle) < 0) { misses.push(label); return src; }
      return src.replace(needle, needle + '\n' + inject);
    };
    shader.vertexShader = patch(shader.vertexShader, '#include <common>', VERT_PARS, 'v:common');
    shader.vertexShader = patch(shader.vertexShader, '#include <begin_vertex>', VERT_BODY, 'v:begin_vertex');
    shader.fragmentShader = patch(shader.fragmentShader, '#include <common>', FRAG_PARS, 'f:common');
    shader.fragmentShader = patch(shader.fragmentShader, '#include <normal_fragment_begin>', FRAG_BODY, 'f:normal_fragment_begin');
    shader.fragmentShader = patch(shader.fragmentShader, '#include <lights_physical_fragment>', FRAG_PHYS, 'f:lights_physical_fragment');
    for (const name of AGING_UNIFORM_NAMES) shader.uniforms[name] = uniforms[name];
    entry.compileCount++; entry.lastCompileMisses = misses;
  };
  entry.cacheKey = function () { return AGING_VERSION; };

  material.onBeforeCompile = entry.onBeforeCompile;
  material.customProgramCacheKey = entry.cacheKey;
  if (!material.userData) material.userData = {};
  material.userData.arkaAging = entry;
  material.needsUpdate = true;
  return material;
}

/** 유니폼만 갱신 — 재컴파일 없음. { wear, soot } 중 넘긴 값만 반영. */
export function setAging(material, values = {}) {
  const entry = material && material.userData && material.userData.arkaAging;
  if (!entry) throw new Error('setAging: applyAging 이 먼저 호출되어야 합니다');
  if (values.wear != null) entry.uniforms.uArkaWear.value = clamp01(values.wear);
  if (values.soot != null) entry.uniforms.uArkaSoot.value = clamp01(values.soot);
  if (values.noiseScale != null) entry.uniforms.uArkaNoiseScale.value = Number(values.noiseScale);
  if (values.scratchStrength != null) entry.uniforms.uArkaScratchStrength.value = Number(values.scratchStrength);
  return getAging(material);
}

export function getAging(material) {
  const entry = material && material.userData && material.userData.arkaAging;
  if (!entry) return { patched: false, wear: 0, soot: 0 };
  return {
    patched: true, version: entry.version,
    wear: entry.uniforms.uArkaWear.value, soot: entry.uniforms.uArkaSoot.value,
    noiseScale: entry.uniforms.uArkaNoiseScale.value, scratchStrength: entry.uniforms.uArkaScratchStrength.value,
    compileCount: entry.compileCount, lastCompileMisses: entry.lastCompileMisses.slice()
  };
}

/** 패치 제거 — 원래 onBeforeCompile / customProgramCacheKey 로 복원. */
export function unpatchAging(material) {
  const entry = material && material.userData && material.userData.arkaAging;
  if (!entry) return material;
  material.onBeforeCompile = entry.prevOBC;
  material.customProgramCacheKey = entry.prevKeyFn;
  delete material.userData.arkaAging;
  material.needsUpdate = true;
  return material;
}

/** DOT #1038 living-world-core 의 wear(0~10000) → aging 유니폼 값. */
export function fromLivingWear(wearRaw) {
  const w = clamp01((Number(wearRaw) || 0) / 10000);
  return { wear: +w.toFixed(4), soot: +(w * 0.85).toFixed(4) };
}
/** 마모 퍼센트(0~100) → { wear, soot } — 기존 living 어댑터의 `st.wear / 100` 표기와 동일 감각. */
export function fromWearPercent(percent) {
  const w = clamp01((Number(percent) || 0) / 100);
  return { wear: +w.toFixed(4), soot: +(w * 0.85).toFixed(4) };
}

/**
 * 검증용 — 패치 전후 텍스처 슬롯이 하나도 늘지 않았고 transmission 이 0 인지 확인.
 * (하네스가 applyAging 전 material 에서 mapSlots 를 캡처해 넘긴다)
 */
export function auditAgingMaterial(material, beforeSlots) {
  const textureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap',
    'clearcoatMap', 'clearcoatRoughnessMap', 'clearcoatNormalMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'specularMap'];
  const slots = {};
  for (const s of textureSlots) slots[s] = !!(material && material[s]);
  const texCount = Object.values(slots).filter(Boolean).length;
  const beforeCount = beforeSlots ? Object.values(beforeSlots).filter(Boolean).length : texCount;
  const transmission = material && material.transmission != null ? Number(material.transmission) : 0;
  const aging = getAging(material);
  return {
    patched: aging.patched, wear: aging.wear, soot: aging.soot,
    textureCount: texCount, textureCountBefore: beforeCount,
    addedTextures: texCount - beforeCount, transmission,
    transmissionIsZero: !(transmission > 0),
    clearcoat: material && material.clearcoat != null ? material.clearcoat : null,
    compileCount: aging.compileCount, lastCompileMisses: aging.lastCompileMisses
  };
}

export default { applyAging, setAging, getAging, unpatchAging, fromLivingWear, fromWearPercent, auditAgingMaterial, AGING_TEST_PRESETS, AGING_VERSION };
