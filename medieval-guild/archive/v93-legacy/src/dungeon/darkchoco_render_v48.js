// darkchoco_render_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「렌더·그림자·대기·GPU 최적화 파이프라인」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js · town_v48_arden_kit.js) 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈 · Three.js r147 호환 · Math.random 없음 · DOM 없음.
//
//  ■ ① PCFSoft 실시간 태양 그림자 · 접지 그림자(Contact Shadow)
//    · createSunShadowSystem(THREE, opts) — DirectionalLight + PCFSoftShadowMap.
//      follow(target): 카메라 타겟을 따라다니는 근거리 고해상도 섀도우 프러스텀.
//      광원 기저(right/up) 축으로 라이트 공간 XY 를 texel 단위로 반올림해 월드 좌표를 스냅
//      → 카메라/타겟이 미세하게 움직여도 같은 texel 안에서는 shadow.matrix 가 불변(그림자 떨림 0).
//      setTier('HIGH'|'MEDIUM'|'LOW'|'CONTACT_ONLY') 로 해상도 자동 조절(2048 → 1024 → 512 → 접지 폴백).
//    · createContactShadowSystem(THREE, opts) — InstancedMesh 1드로우콜 접지 그림자(절차 radial 알파, 텍스처 0).
//      실제 태양 그림자가 꺼진 CONTACT_ONLY 티어에서는 setFallbackMode(true) 로 진해지고 태양 반대 방향으로 늘어난다.
//
//  ■ ② GPU 바람 · 프러스텀 컬링 일원화 (InstancedMesh 0 CPU 루프)
//    · createInstancedFoliageField(THREE, { species, wind }) — 잎 인스턴스 행렬은 build 때 1회 정적으로 업로드하고 끝.
//      종별 지오메트리에 InstancedBufferAttribute vec2 aLeafWind[phase, weight] 를 1회 업로드 +
//      MeshStandardMaterial.onBeforeCompile 로 버텍스 셰이더에서 월드 좌표 기반 위상 바람을 GPU 로 계산.
//      update(t) 는 균일값 uWindTime 만 갱신 → 행렬 업로드 0 B/frame.
//      geometry.boundingSphere 를 모든 인스턴스 구면 + 최대 바람 이동량으로 타이트하게 계산하고 frustumCulled = true.
//    · adoptLeafInstancedMesh(THREE, instMesh, opts) — 기존 마을 v4.8(PR #308)의 잎 InstancedMesh(547 클러스터·매 프레임
//      CPU 행렬 갱신·frustumCulled=false)를 그대로 흡수해 GPU 바람·타이트 컬링으로 전환하는 어댑터.
//    · benchmarkLeafWind(THREE, opts) — 547 인스턴스 기준 기존 CPU 루프(35,008 B/frame) vs GPU 경로(0 B/frame) 실측 비교.
//
//  ■ ③ 대기 산란(Aerial Perspective) · PBR 림라이트 · ACES 색보정 프리셋
//    · ATMOSPHERE_PRESETS — 아르덴 성 맑은 낮(arden_noon) · 황혼(arden_dusk) · 비/안개(arden_rain) ·
//      카타콤(catacomb) · 아즈고라스 금빛 아레나(azgorath_arena) 5종.
//    · createSkyDome(THREE, opts) — 그라데이션 스카이돔 + 태양 원반·글로우(ShaderMaterial, r147 톤맵·인코딩 청크).
//    · createAtmosphereController(THREE, opts) → handle.applyAtmospherePreset(zone, t) / module applyAtmospherePreset(handle, zone, t).
//      스카이돔·안개(대기 산란 동기 색)·태양광·반구광·림라이트·노출을 한 번에 보간(t 0..1, 현재 라이브 상태에서 목표로 lerp).
//      transitionTo(zone, 초) + update(dt) 로 시간 기반 이징 전환(3t²-2t³)도 지원.
//    · createRimUniforms(THREE, opts) · patchRimLightMaterial(THREE, material, rimUniforms) — MeshStandard/Physical 전용
//      프레넬 림라이트를 onBeforeCompile 로 주입(공유 유니폼 1세트 = 대기 프리셋과 동기).
//
//  ■ ④ 모바일·iOS WebGL2 60fps 방어 가드
//    · detectDeviceProfile(env) — iOS(UA 또는 Mac+터치) / Safari / 모바일 / 저사양 판정 · pixelRatio 상한 · 초기 섀도 티어.
//    · createRenderSafetyGuard(THREE, renderer, opts) — iOS·WebGL1·HalfFloat 미지원 시 HalfFloat FBO 패스 자동 우회,
//      pixelRatio 상한 클램프, PCFSoftShadowMap 렌더러 설정.
//    · createPostGradePass(THREE, renderer, scene, camera, opts) — HalfFloat FBO ACES 색보정 패스(우회 시 renderer 직접 ACES 경로).
//    · createFrameGuard(THREE, opts) — 프레임 타임 p95 기준 그림자/파티클 티어 동적 다운스케일(히스테리시스 복구).
//
//  검증: qa/qa_darkchoco_render_v48.mjs (Node · 실제 r147 three.min.js)
//        qa/render_v48_preview.html + qa/smoke_darkchoco_render_v48.py (Playwright WebGL2 실렌더 1컷)
//        → /workspace/downloads/darkchoco-v48-render-pipeline.png
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_render_v48';
export const MODULE_VERSION = '48.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function requireTHREE(THREE, ctors, consts, label) {
  if (!THREE || (typeof THREE !== 'object' && typeof THREE !== 'function')) {
    throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  }
  for (const k of ctors || []) {
    if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  }
  for (const k of consts || []) {
    if (typeof THREE[k] !== 'number') throw new TypeError(label + ': THREE.' + k + ' 상수가 필요합니다');
  }
}
function checkKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (!hasOwn(allowed, k)) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}
function numOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (!isFiniteNum(v)) throw new TypeError(label + '.' + key + ': 유한한 숫자여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}
function intOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (!isInt(v)) throw new TypeError(label + '.' + key + ': 정수여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}
function hexOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (!isInt(v) || v < 0x000000 || v > 0xffffff) throw new TypeError(label + '.' + key + ': 0x000000..0xffffff 정수(hex) 여야 합니다');
  return v;
}
const SRGB_TO_LINEAR = (() => {
  const t = new Float64Array(256);
  for (let i = 0; i < 256; i += 1) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return t;
})();
function hexToLinearRgb(hex) {
  return [SRGB_TO_LINEAR[(hex >> 16) & 255], SRGB_TO_LINEAR[(hex >> 8) & 255], SRGB_TO_LINEAR[hex & 255]];
}
function hexToSrgb(hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; }
function mulberry32(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function freezeDeep(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const k of Object.keys(obj)) freezeDeep(obj[k]);
  }
  return obj;
}

/* ════════════════════════════════════════════════════════════════════════
   1. 대기 프리셋(Aerial Perspective · PBR Rim · ACES) — 순수 데이터 · 보간
   ════════════════════════════════════════════════════════════════════════ */
export const ATMOSPHERE_ZONE_IDS = Object.freeze(['arden_noon', 'arden_dusk', 'arden_rain', 'catacomb', 'azgorath_arena']);

export const ATMOSPHERE_PRESETS = Object.freeze({
  arden_noon: Object.freeze({
    label: '아르덴 성 · 맑은 낮',
    skyZenith: 0x2c66b8, skyHorizon: 0xc2e2f7, skyGround: 0x76838a, skySunColor: 0xfff4dc,
    sunGlow: 0.90, sunSize: 0.99942, skyVisibility: 1.0,
    sunAzimuth: 0.66, sunElevation: 0.92, sunColor: 0xfff1d6, sunIntensity: 2.60,
    hemiSky: 0xbcd7ff, hemiGround: 0x6d5b46, hemiIntensity: 0.90,
    fogColor: 0xa9cbe6, fogDensity: 0.0062, fogSunScatter: 0.35,
    rimColor: 0xcfe4ff, rimIntensity: 0.50, rimPower: 3.00,
    exposure: 1.02, shadowStrength: 1.00, contactStrength: 0.85,
    particleDensity: 0.40, particleColor: 0xfff0c8,
  }),
  arden_dusk: Object.freeze({
    label: '아르덴 성 · 황혼',
    skyZenith: 0x2a2f6a, skyHorizon: 0xff9a5c, skyGround: 0x3b2a33, skySunColor: 0xffb066,
    sunGlow: 1.15, sunSize: 0.99882, skyVisibility: 1.0,
    sunAzimuth: 2.55, sunElevation: 0.16, sunColor: 0xff8a4d, sunIntensity: 2.20,
    hemiSky: 0x6a5c9a, hemiGround: 0x3c2b24, hemiIntensity: 0.70,
    fogColor: 0xd98a63, fogDensity: 0.0095, fogSunScatter: 0.70,
    rimColor: 0xff9f6a, rimIntensity: 0.85, rimPower: 2.60,
    exposure: 1.08, shadowStrength: 0.90, contactStrength: 0.90,
    particleDensity: 0.50, particleColor: 0xffc27a,
  }),
  arden_rain: Object.freeze({
    label: '아르덴 성 · 비·안개',
    skyZenith: 0x3c4a5c, skyHorizon: 0x8c9aa6, skyGround: 0x3a4248, skySunColor: 0xb9c6d2,
    sunGlow: 0.25, sunSize: 0.99962, skyVisibility: 1.0,
    sunAzimuth: 1.20, sunElevation: 0.75, sunColor: 0xaebcc8, sunIntensity: 0.95,
    hemiSky: 0x9fb2c4, hemiGround: 0x4a4e4a, hemiIntensity: 0.95,
    fogColor: 0x8f9da8, fogDensity: 0.0180, fogSunScatter: 0.20,
    rimColor: 0xbfd2e0, rimIntensity: 0.35, rimPower: 3.60,
    exposure: 0.98, shadowStrength: 0.55, contactStrength: 0.80,
    particleDensity: 1.00, particleColor: 0xb8c8d8,
  }),
  catacomb: Object.freeze({
    label: '카타콤 · 지하 성소',
    skyZenith: 0x0b0a12, skyHorizon: 0x1e1524, skyGround: 0x08070c, skySunColor: 0x1a0d08,
    sunGlow: 0.05, sunSize: 0.9999, skyVisibility: 0.02,
    sunAzimuth: 0.90, sunElevation: 0.80, sunColor: 0xff7a4a, sunIntensity: 0.12,
    hemiSky: 0x6a5878, hemiGround: 0x2a1f18, hemiIntensity: 0.62,
    fogColor: 0x1c1520, fogDensity: 0.0300, fogSunScatter: 0.15,
    rimColor: 0xff7a4a, rimIntensity: 1.00, rimPower: 2.20,
    exposure: 1.12, shadowStrength: 0.30, contactStrength: 0.75,
    particleDensity: 0.70, particleColor: 0xff9a5a,
  }),
  azgorath_arena: Object.freeze({
    label: '아즈고라스 · 금빛 아레나',
    skyZenith: 0x2a1608, skyHorizon: 0xffb347, skyGround: 0x2c1c10, skySunColor: 0xffd27a,
    sunGlow: 1.30, sunSize: 0.99902, skyVisibility: 1.0,
    sunAzimuth: 1.90, sunElevation: 0.38, sunColor: 0xffb85c, sunIntensity: 2.90,
    hemiSky: 0xffc978, hemiGround: 0x3a2214, hemiIntensity: 0.85,
    fogColor: 0xd99b52, fogDensity: 0.0120, fogSunScatter: 0.60,
    rimColor: 0xffd27a, rimIntensity: 1.05, rimPower: 2.40,
    exposure: 1.15, shadowStrength: 1.00, contactStrength: 0.95,
    particleDensity: 0.85, particleColor: 0xffc266,
  }),
});

const ATMOSPHERE_COLOR_KEYS = Object.freeze([
  'skyZenith', 'skyHorizon', 'skyGround', 'skySunColor', 'sunColor', 'hemiSky', 'hemiGround', 'fogColor', 'rimColor', 'particleColor',
]);
const ATMOSPHERE_SCALAR_KEYS = Object.freeze([
  'sunGlow', 'sunSize', 'skyVisibility', 'sunAzimuth', 'sunElevation', 'sunIntensity', 'hemiIntensity',
  'fogDensity', 'fogSunScatter', 'rimIntensity', 'rimPower', 'exposure', 'shadowStrength', 'contactStrength', 'particleDensity',
]);
export const ATMOSPHERE_CHANNEL_KEYS = Object.freeze(ATMOSPHERE_COLOR_KEYS.concat(ATMOSPHERE_SCALAR_KEYS));

export function isAtmosphereZone(zone) {
  return typeof zone === 'string' && ATMOSPHERE_ZONE_IDS.indexOf(zone) >= 0;
}
export function getAtmospherePreset(zone) {
  if (!isAtmosphereZone(zone)) throw new RangeError('알 수 없는 대기 존 — ' + String(zone));
  return ATMOSPHERE_PRESETS[zone];
}
/** 프리셋 원본(hex) → 선형 RGB 채널(숫자 배열) */
export function presetToChannels(preset) {
  const out = {};
  for (const k of ATMOSPHERE_COLOR_KEYS) out[k] = hexToLinearRgb(preset[k]);
  for (const k of ATMOSPHERE_SCALAR_KEYS) out[k] = preset[k];
  return out;
}
export function getAtmosphereChannels(zone) {
  return presetToChannels(getAtmospherePreset(zone));
}
export function cloneChannels(ch) {
  const out = {};
  for (const k of ATMOSPHERE_COLOR_KEYS) out[k] = [ch[k][0], ch[k][1], ch[k][2]];
  for (const k of ATMOSPHERE_SCALAR_KEYS) out[k] = ch[k];
  return out;
}
export function blendChannels(a, b, t) {
  const k = clamp(t, 0, 1);
  const out = {};
  for (const key of ATMOSPHERE_COLOR_KEYS) {
    out[key] = [lerp(a[key][0], b[key][0], k), lerp(a[key][1], b[key][1], k), lerp(a[key][2], b[key][2], k)];
  }
  for (const key of ATMOSPHERE_SCALAR_KEYS) out[key] = lerp(a[key], b[key], k);
  return out;
}
export function sunDirectionFromAngles(azimuth, elevation) {
  const ce = Math.cos(elevation);
  return [ce * Math.sin(azimuth), Math.sin(elevation), ce * Math.cos(azimuth)];
}
export function channelsSunDirection(ch) {
  return sunDirectionFromAngles(ch.sunAzimuth, ch.sunElevation);
}

/* ── 스카이돔 ───────────────────────────────────────────────────────────── */
export const SKY_DOME_DEFAULTS = Object.freeze({ radius: 190, thetaSegments: 32, phiSegments: 18, color: 0x000000 });
export const SKY_DOME_RANGES = Object.freeze({
  radius: Object.freeze({ min: 20, max: 1000 }),
  thetaSegments: Object.freeze({ min: 8, max: 96 }),
  phiSegments: Object.freeze({ min: 6, max: 64 }),
});
const SKY_ALLOWED = { radius: 1, thetaSegments: 1, phiSegments: 1 };

export const SKY_SHADER = Object.freeze({
  vertex: `varying vec3 vDir;
void main() {
  vDir = normalize( position );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
  fragment: `varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSunGlow;
uniform float uSunSize;
uniform float uVisibility;
void main() {
  vec3 d = normalize( vDir );
  float h = clamp( d.y * 0.5 + 0.5, 0.0, 1.0 );
  float up = smoothstep( 0.5, 0.94, h );
  float down = smoothstep( 0.5, 0.14, h );
  vec3 upper = mix( uHorizon, uZenith, pow( up, 0.72 ) );
  vec3 col = mix( upper, uGround, down );
  float haze = exp( - abs( d.y ) * 9.0 );
  col = mix( col, mix( uHorizon, uSunColor, 0.18 * uSunGlow ), haze * 0.45 );
  vec3 sd3 = normalize( uSunDir );
  float sd = max( dot( d, sd3 ), 0.0 );
  float disc = smoothstep( uSunSize, uSunSize + 0.0006, sd );
  float glow = pow( sd, 110.0 ) * 0.55 + pow( sd, 12.0 ) * 0.22;
  float sunMask = smoothstep( -0.10, 0.08, sd3.y );
  col += uSunColor * ( disc * 2.2 + glow * uSunGlow ) * sunMask;
  col *= uVisibility;
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`,
});

export function normalizeSkyDomeOptions(opts) {
  const label = 'createSkyDome';
  const o = checkKeys(opts, SKY_ALLOWED, label);
  const radius = numOpt(o, 'radius', { def: SKY_DOME_DEFAULTS.radius, min: SKY_DOME_RANGES.radius.min, max: SKY_DOME_RANGES.radius.max }, label);
  const thetaSegments = intOpt(o, 'thetaSegments', { def: SKY_DOME_DEFAULTS.thetaSegments, min: SKY_DOME_RANGES.thetaSegments.min, max: SKY_DOME_RANGES.thetaSegments.max }, label);
  const phiSegments = intOpt(o, 'phiSegments', { def: SKY_DOME_DEFAULTS.phiSegments, min: SKY_DOME_RANGES.phiSegments.min, max: SKY_DOME_RANGES.phiSegments.max }, label);
  return Object.freeze({ radius, thetaSegments, phiSegments });
}

export function createSkyDome(THREE, opts) {
  requireTHREE(THREE, ['SphereGeometry', 'ShaderMaterial', 'Mesh', 'Color', 'Vector3'], ['BackSide'], 'createSkyDome');
  const cfg = normalizeSkyDomeOptions(opts);
  const geometry = new THREE.SphereGeometry(cfg.radius, cfg.thetaSegments, cfg.phiSegments);
  geometry.name = 'dc48_skyDomeGeo';
  const initial = getAtmosphereChannels('arden_noon');
  const uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunGlow: { value: initial.sunGlow },
    uSunSize: { value: initial.sunSize },
    uVisibility: { value: initial.skyVisibility },
  };
  const material = new THREE.ShaderMaterial({
    name: 'dc48_skyDomeMat', uniforms: uniforms, vertexShader: SKY_SHADER.vertex, fragmentShader: SKY_SHADER.fragment,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'dc48_skyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.matrixAutoUpdate = true;
  let disposed = false;
  let disposeReport = null;
  let lastSet = null;
  const ch0 = initial;
  uniforms.uZenith.value.setRGB(ch0.skyZenith[0], ch0.skyZenith[1], ch0.skyZenith[2]);
  uniforms.uHorizon.value.setRGB(ch0.skyHorizon[0], ch0.skyHorizon[1], ch0.skyHorizon[2]);
  uniforms.uGround.value.setRGB(ch0.skyGround[0], ch0.skyGround[1], ch0.skyGround[2]);
  uniforms.uSunColor.value.setRGB(ch0.skySunColor[0], ch0.skySunColor[1], ch0.skySunColor[2]);
  const d0 = channelsSunDirection(ch0);
  uniforms.uSunDir.value.set(d0[0], d0[1], d0[2]).normalize();
  const handle = {
    kind: 'sky_dome', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    geometry: geometry, material: material, mesh: mesh, uniforms: uniforms, config: cfg,
    /** 대기 컨트롤러가 호출 — 선형 RGB + 방향 + 태양 글로우를 반영 */
    setAtmosphere(a) {
      if (disposed) return null;
      const zenith = a.zenith, horizon = a.horizon, ground = a.ground, sunColor = a.sunColor;
      uniforms.uZenith.value.setRGB(zenith[0], zenith[1], zenith[2]);
      uniforms.uHorizon.value.setRGB(horizon[0], horizon[1], horizon[2]);
      uniforms.uGround.value.setRGB(ground[0], ground[1], ground[2]);
      uniforms.uSunColor.value.setRGB(sunColor[0], sunColor[1], sunColor[2]);
      if (a.sunDir) uniforms.uSunDir.value.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).normalize();
      uniforms.uSunGlow.value = a.sunGlow;
      uniforms.uSunSize.value = a.sunSize;
      uniforms.uVisibility.value = a.skyVisibility;
      lastSet = { sunGlow: a.sunGlow, sunSize: a.sunSize, visibility: a.skyVisibility, sunDir: [uniforms.uSunDir.value.x, uniforms.uSunDir.value.y, uniforms.uSunDir.value.z] };
      return lastSet;
    },
    followCamera(camera) {
      if (disposed || !camera || !camera.position) return;
      mesh.position.copy(camera.position);
    },
    setVisible(v) { mesh.visible = !!v; return mesh.visible; },
    getStats() {
      return Object.freeze({ disposed: disposed, radius: cfg.radius, segments: [cfg.thetaSegments, cfg.phiSegments], renderOrder: mesh.renderOrder, depthTest: material.depthTest, depthWrite: material.depthWrite, lastSet: lastSet });
    },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      if (mesh.parent) mesh.parent.remove(mesh);
      geometry.dispose();
      material.dispose();
      disposeReport = Object.freeze({ disposed: true, disposedGeometries: 1, disposedMaterials: 1 });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  return handle;
}

/* ── 대기 컨트롤러 (applyAtmospherePreset) ─────────────────────────────── */
const ATMOSPHERE_CTRL_ALLOWED = { scene: 1, renderer: 1, sky: 1, sunLight: 1, hemiLight: 1, rimUniforms: 1, sunShadow: 1, contactShadow: 1, initialZone: 1, onApply: 1 };

export function createAtmosphereController(THREE, opts) {
  requireTHREE(THREE, ['Color', 'Vector3', 'FogExp2'], [], 'createAtmosphereController');
  const label = 'createAtmosphereController';
  const o = checkKeys(opts, ATMOSPHERE_CTRL_ALLOWED, label);
  const scene = o.scene || null;
  if (scene && typeof scene !== 'object') throw new TypeError(label + ': scene 은 THREE.Scene 객체여야 합니다');
  const renderer = o.renderer || null;
  const sky = o.sky || null;
  const sunLight = o.sunLight || null;
  const hemiLight = o.hemiLight || null;
  const rimUniforms = o.rimUniforms || null;
  const sunShadow = o.sunShadow || null;
  const contactShadow = o.contactShadow || null;
  const onApply = typeof o.onApply === 'function' ? o.onApply : null;
  const initialZone = o.initialZone === undefined ? 'arden_noon' : o.initialZone;
  if (!isAtmosphereZone(initialZone)) throw new RangeError(label + ': 알 수 없는 initialZone — ' + String(initialZone));

  let channels = getAtmosphereChannels(initialZone);
  let targetZone = initialZone;
  let blendT = 1;
  let blendFrom = cloneChannels(channels);
  let timeline = null;
  let disposed = false;
  let disposeReport = null;
  let applyCount = 0;
  let createdFog = false;
  const _dir = new THREE.Vector3();

  function ensureFog() {
    if (!scene) return null;
    if (!scene.fog) {
      scene.fog = new THREE.FogExp2(0x000000, 0.006);
      createdFog = true;
    }
    return scene.fog;
  }

  function applyToScene() {
    const ch = channels;
    const fog = ensureFog();
    if (fog) {
      if (fog.color && typeof fog.color.setRGB === 'function') fog.color.setRGB(ch.fogColor[0], ch.fogColor[1], ch.fogColor[2]);
      fog.density = ch.fogDensity;
    }
    const dirArr = channelsSunDirection(ch);
    _dir.set(dirArr[0], dirArr[1], dirArr[2]).normalize();
    if (renderer && typeof renderer === 'object') renderer.toneMappingExposure = ch.exposure;
    if (sunLight) {
      if (sunLight.color && typeof sunLight.color.setRGB === 'function') sunLight.color.setRGB(ch.sunColor[0], ch.sunColor[1], ch.sunColor[2]);
      sunLight.intensity = ch.sunIntensity;
      if (sunLight.position && typeof sunLight.position.set === 'function') sunLight.position.set(dirArr[0] * 50, dirArr[1] * 50, dirArr[2] * 50);
    }
    if (hemiLight) {
      if (hemiLight.color && typeof hemiLight.color.setRGB === 'function') hemiLight.color.setRGB(ch.hemiSky[0], ch.hemiSky[1], ch.hemiSky[2]);
      if (hemiLight.groundColor && typeof hemiLight.groundColor.setRGB === 'function') hemiLight.groundColor.setRGB(ch.hemiGround[0], ch.hemiGround[1], ch.hemiGround[2]);
      hemiLight.intensity = ch.hemiIntensity;
    }
    if (sky && typeof sky.setAtmosphere === 'function') {
      sky.setAtmosphere({
        zenith: ch.skyZenith, horizon: ch.skyHorizon, ground: ch.skyGround, sunColor: ch.skySunColor,
        sunDir: dirArr, sunGlow: ch.sunGlow, sunSize: ch.sunSize, skyVisibility: ch.skyVisibility,
      });
    }
    if (rimUniforms) {
      if (rimUniforms.uRimColor && rimUniforms.uRimColor.value && typeof rimUniforms.uRimColor.value.setRGB === 'function') {
        rimUniforms.uRimColor.value.setRGB(ch.rimColor[0], ch.rimColor[1], ch.rimColor[2]);
      }
      if (rimUniforms.uRimIntensity) rimUniforms.uRimIntensity.value = ch.rimIntensity;
      if (rimUniforms.uRimPower) rimUniforms.uRimPower.value = ch.rimPower;
    }
    if (sunShadow && typeof sunShadow.setSunDirection === 'function') sunShadow.setSunDirection({ x: dirArr[0], y: dirArr[1], z: dirArr[2] });
    if (contactShadow && typeof contactShadow.setSunDirection === 'function') contactShadow.setSunDirection({ x: dirArr[0], y: dirArr[1], z: dirArr[2] });
    applyCount += 1;
    if (onApply) {
      try { onApply(handle.getState(), handle); } catch (e) { /* 콜백 예외 격리 */ }
    }
  }

  function makeState() {
    const dirArr = channelsSunDirection(channels);
    return Object.freeze({
      zone: targetZone, blendT: blendT, channels: freezeDeep(cloneChannels(channels)),
      sunDir: Object.freeze(dirArr), fog: Object.freeze({ density: channels.fogDensity, colorLinear: Object.freeze(channels.fogColor.slice()) }),
      exposure: channels.exposure, applied: applyCount,
    });
  }

  const handle = {
    kind: 'atmosphere_controller', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    zoneIds: ATMOSPHERE_ZONE_IDS,
    /**
     * applyAtmospherePreset(zone, t=1): 현재 라이브 상태에서 목표 존 프리셋으로 가중치 t(0..1) 만큼 보간 적용.
     * t=1 즉시 전환 · t=0.5 중간 · 반복 호출 시 직전 스냅샷에서 다시 보간.
     */
    applyAtmospherePreset(zone, t) {
      if (disposed) return null;
      if (!isAtmosphereZone(zone)) throw new RangeError(label + ': 알 수 없는 대기 존 — ' + String(zone));
      let w = 1;
      if (t !== undefined) {
        if (!isFiniteNum(t)) throw new TypeError(label + ': t 는 유한한 숫자여야 합니다');
        w = clamp(t, 0, 1);
      }
      const base = cloneChannels(channels);
      const target = getAtmosphereChannels(zone);
      channels = w <= 0 ? base : (w >= 1 ? target : blendChannels(base, target, w));
      blendFrom = base;
      blendT = w;
      targetZone = zone;
      timeline = null;
      applyToScene();
      return makeState();
    },
    /** 시간 기반 보간 전환 — update(dt) 로 진행 */
    transitionTo(zone, durationSec) {
      if (disposed) return null;
      if (!isAtmosphereZone(zone)) throw new RangeError(label + ': 알 수 없는 대기 존 — ' + String(zone));
      if (!isFiniteNum(durationSec) || durationSec < 0) throw new RangeError(label + ': durationSec 는 0 이상의 유한한 숫자여야 합니다');
      const from = cloneChannels(channels);
      targetZone = zone;
      if (durationSec === 0) {
        channels = getAtmosphereChannels(zone);
        blendFrom = from; blendT = 1; timeline = null;
        applyToScene();
        return makeState();
      }
      timeline = { from: from, target: getAtmosphereChannels(zone), duration: durationSec, elapsed: 0 };
      blendFrom = from; blendT = 0;
      return makeState();
    },
    update(dt) {
      if (disposed) return null;
      if (!timeline) return makeState();
      if (!isFiniteNum(dt) || dt < 0) return makeState();
      timeline.elapsed += dt;
      const k = clamp(timeline.elapsed / timeline.duration, 0, 1);
      const eased = k * k * (3 - 2 * k);
      channels = eased >= 1 ? timeline.target : blendChannels(timeline.from, timeline.target, eased);
      blendT = eased;
      applyToScene();
      if (k >= 1) timeline = null;
      return makeState();
    },
    getState() { return disposed ? null : makeState(); },
    getChannel(name) {
      if (disposed) return undefined;
      if (!hasOwn(channels, name)) return undefined;
      return Array.isArray(channels[name]) ? channels[name].slice() : channels[name];
    },
    getZone() { return disposed ? null : targetZone; },
    isTransitioning() { return !!timeline && !disposed; },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      timeline = null;
      let removedFog = false;
      if (scene && createdFog && scene.fog) { scene.fog = null; removedFog = true; }
      disposeReport = Object.freeze({ disposed: true, removedFog: removedFog, applied: applyCount });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  applyToScene();
  return handle;
}

/** 모듈 수준 API — handle.applyAtmospherePreset(zone, t) 위임 */
export function applyAtmospherePreset(handle, zone, t) {
  if (!handle || typeof handle.applyAtmospherePreset !== 'function') {
    throw new TypeError('applyAtmospherePreset: createAtmosphereController() 핸들이 필요합니다');
  }
  return handle.applyAtmospherePreset(zone, t);
}

/* ════════════════════════════════════════════════════════════════════════
   2. PBR 림라이트 (MeshStandard / MeshPhysical 프레넬 림)
   ════════════════════════════════════════════════════════════════════════ */
export const RIM_DEFAULTS = Object.freeze({ color: 0xcfe4ff, intensity: 0.5, power: 3.0 });
export const RIM_RANGES = Object.freeze({
  intensity: Object.freeze({ min: 0, max: 4 }),
  power: Object.freeze({ min: 0.5, max: 12 }),
});
export const RIM_FRAGMENT_PARS = `uniform vec3 uRimColor;
uniform float uRimIntensity;
uniform float uRimPower;
`;
export const RIM_FRAGMENT_PATCH = `
{
  vec3 dcRimN = normalize( normal );
  vec3 dcRimV = normalize( geometry.viewDir );
  float dcRimFresnel = pow( clamp( 1.0 - saturate( dot( dcRimN, dcRimV ) ), 0.0, 1.0 ), max( 0.5, uRimPower ) );
  reflectedLight.directDiffuse += uRimColor * ( uRimIntensity * dcRimFresnel );
}
`;

export function normalizeRimOptions(opts) {
  const label = 'createRimUniforms';
  const o = checkKeys(opts, { color: 1, intensity: 1, power: 1 }, label);
  const color = hexOpt(o, 'color', { def: RIM_DEFAULTS.color }, label);
  const intensity = numOpt(o, 'intensity', { def: RIM_DEFAULTS.intensity, min: RIM_RANGES.intensity.min, max: RIM_RANGES.intensity.max }, label);
  const power = numOpt(o, 'power', { def: RIM_DEFAULTS.power, min: RIM_RANGES.power.min, max: RIM_RANGES.power.max }, label);
  return Object.freeze({ color, intensity, power });
}

export function createRimUniforms(THREE, opts) {
  requireTHREE(THREE, ['Color'], [], 'createRimUniforms');
  const cfg = normalizeRimOptions(opts);
  const lin = hexToLinearRgb(cfg.color);
  const c = new THREE.Color();
  c.setRGB(lin[0], lin[1], lin[2]);
  return {
    uRimColor: { value: c },
    uRimIntensity: { value: cfg.intensity },
    uRimPower: { value: cfg.power },
  };
}

export function patchRimLightMaterial(THREE, material, rimUniforms) {
  if (!material || typeof material !== 'object' || !material.isMaterial) throw new TypeError('patchRimLightMaterial: THREE.Material 이 필요합니다');
  if (!material.isMeshStandardMaterial && !material.isMeshPhysicalMaterial) {
    throw new TypeError('patchRimLightMaterial: MeshStandardMaterial/MeshPhysicalMaterial 전용입니다');
  }
  if (!rimUniforms || !hasOwn(rimUniforms, 'uRimColor')) throw new TypeError('patchRimLightMaterial: createRimUniforms() 결과가 필요합니다');
  if (material.userData && material.userData.darkchocoRim) return material;
  material.userData = material.userData || {};
  material.userData.darkchocoRim = true;
  const priorCompile = material.onBeforeCompile;
  const priorKey = material.customProgramCacheKey;
  material.onBeforeCompile = function patchedRimOnBeforeCompile(shader, renderer) {
    if (typeof priorCompile === 'function') priorCompile.call(this, shader, renderer);
    if (typeof shader.fragmentShader !== 'string' || shader.fragmentShader.indexOf('#include <lights_fragment_end>') < 0) return;
    let fs = shader.fragmentShader;
    if (fs.indexOf('uniform float uRimIntensity;') < 0) fs = fs.replace('#include <common>', '#include <common>\n' + RIM_FRAGMENT_PARS);
    fs = fs.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + RIM_FRAGMENT_PATCH);
    shader.fragmentShader = fs;
    shader.uniforms.uRimColor = rimUniforms.uRimColor;
    shader.uniforms.uRimIntensity = rimUniforms.uRimIntensity;
    shader.uniforms.uRimPower = rimUniforms.uRimPower;
  };
  material.customProgramCacheKey = function rimCacheKey() {
    const base = typeof priorKey === 'function' ? String(priorKey.call(this)) : '';
    return base + '|dc48-rim';
  };
  material.needsUpdate = true;
  return material;
}

/* ════════════════════════════════════════════════════════════════════════
   3. GPU 바람 · 프러스텀 컬링 일원화 (InstancedMesh 0 CPU 루프)
   ════════════════════════════════════════════════════════════════════════ */
export const WIND_DEFAULTS = Object.freeze({ strength: 0.17, hz: 0.34, dir: Object.freeze([0.94, 0.34]) });
export const WIND_RANGES = Object.freeze({
  strength: Object.freeze({ min: 0, max: 2 }),
  hz: Object.freeze({ min: 0, max: 4 }),
  dirX: Object.freeze({ min: -1, max: 1 }),
  dirZ: Object.freeze({ min: -1, max: 1 }),
});
const WIND_ALLOWED = { strength: 1, hz: 1, dir: 1 };

export function normalizeWindOptions(opts) {
  const label = 'wind';
  const o = checkKeys(opts, WIND_ALLOWED, label);
  const strength = numOpt(o, 'strength', { def: WIND_DEFAULTS.strength, min: WIND_RANGES.strength.min, max: WIND_RANGES.strength.max }, label);
  const hz = numOpt(o, 'hz', { def: WIND_DEFAULTS.hz, min: WIND_RANGES.hz.min, max: WIND_RANGES.hz.max }, label);
  let dir = [WIND_DEFAULTS.dir[0], WIND_DEFAULTS.dir[1]];
  if (o.dir !== undefined) {
    if (!Array.isArray(o.dir) || o.dir.length !== 2 || !isFiniteNum(o.dir[0]) || !isFiniteNum(o.dir[1])) {
      throw new TypeError(label + '.dir: [x, z] 유한한 숫자 2개 배열이어야 합니다');
    }
    const len = Math.hypot(o.dir[0], o.dir[1]);
    if (!(len > 1e-6)) throw new RangeError(label + '.dir: 영벡터는 안 됩니다');
    dir = [o.dir[0] / len, o.dir[1] / len];
  }
  return Object.freeze({ strength, hz, dir: Object.freeze(dir) });
}

export const GPU_WIND_VERTEX_PARS = `attribute vec2 aLeafWind;
uniform float uWindTime;
uniform float uWindStrength;
uniform float uWindHz;
uniform vec2 uWindDir;
`;
export const GPU_WIND_VERTEX_PATCH = `
#ifdef USE_INSTANCING
{
  vec3 dcWindOrigin = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  float dcWindPhase = aLeafWind.x + dot( dcWindOrigin.xz, vec2( 0.13, 0.11 ) );
  float dcWindW = uWindTime * uWindHz * 6.2831853;
  float dcWindWave = sin( dcWindW + dcWindPhase ) + 0.42 * sin( dcWindW * 2.17 + dcWindPhase * 1.71 + 1.3 );
  vec3 dcWindDelta = vec3( uWindDir.x * dcWindWave, 0.2 * sin( dcWindW * 1.31 + dcWindPhase * 0.7 ), uWindDir.y * dcWindWave );
  dcWindDelta *= uWindStrength * aLeafWind.y;
  mat3 dcWindA = mat3( instanceMatrix );
  float dcWindS2 = max( 1e-6, dot( dcWindA[ 0 ], dcWindA[ 0 ] ) );
  transformed += vec3( dot( dcWindA[ 0 ], dcWindDelta ), dot( dcWindA[ 1 ], dcWindDelta ), dot( dcWindA[ 2 ], dcWindDelta ) ) / dcWindS2;
}
#endif
`;

export function createLeafWindUniforms(THREE, opts) {
  requireTHREE(THREE, ['Vector2'], [], 'createLeafWindUniforms');
  const w = normalizeWindOptions(opts);
  return {
    uWindTime: { value: 0 },
    uWindStrength: { value: w.strength },
    uWindHz: { value: w.hz },
    uWindDir: { value: new THREE.Vector2(w.dir[0], w.dir[1]) },
  };
}

export function patchLeafWindMaterial(THREE, material, windUniforms) {
  if (!material || typeof material !== 'object' || !material.isMaterial) throw new TypeError('patchLeafWindMaterial: THREE.Material 이 필요합니다');
  if (!windUniforms || !hasOwn(windUniforms, 'uWindTime')) throw new TypeError('patchLeafWindMaterial: createLeafWindUniforms() 결과가 필요합니다');
  if (material.userData && material.userData.darkchocoLeafWind) return material;
  material.userData = material.userData || {};
  material.userData.darkchocoLeafWind = true;
  const priorCompile = material.onBeforeCompile;
  const priorKey = material.customProgramCacheKey;
  material.onBeforeCompile = function patchedLeafWindOnBeforeCompile(shader, renderer) {
    if (typeof priorCompile === 'function') priorCompile.call(this, shader, renderer);
    if (typeof shader.vertexShader !== 'string' || shader.vertexShader.indexOf('#include <begin_vertex>') < 0) return;
    let vs = shader.vertexShader;
    if (vs.indexOf('attribute vec2 aLeafWind;') < 0) vs = vs.replace('#include <common>', '#include <common>\n' + GPU_WIND_VERTEX_PARS);
    vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + GPU_WIND_VERTEX_PATCH);
    shader.vertexShader = vs;
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindHz = windUniforms.uWindHz;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
  };
  material.customProgramCacheKey = function leafWindCacheKey() {
    const base = typeof priorKey === 'function' ? String(priorKey.call(this)) : '';
    return base + '|dc48-leafwind';
  };
  material.needsUpdate = true;
  return material;
}

/** 모든 인스턴스를 감싸는 타이트한 바운딩 스피어/박스 계산 (바람 최대 이동량 포함) */
export function computeTightBounds(THREE, geometry, matrices, extraMargin) {
  const base = geometry.boundingSphere || (geometry.computeBoundingSphere(), geometry.boundingSphere);
  const c0 = base ? base.center : { x: 0, y: 0, z: 0 };
  const r0 = base ? base.radius : 0;
  const margin = isFiniteNum(extraMargin) && extraMargin > 0 ? extraMargin : 0;
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let count = 0, maxRadius = 0;
  for (let i = 0; i < matrices.length; i += 1) {
    if (matrices[i] && typeof matrices[i].isMatrix4 === 'boolean') _m.copy(matrices[i]);
    else _m.fromArray(matrices[i]);
    _m.decompose(_v, _q, _s);
    const sx = Math.abs(_s.x), sy = Math.abs(_s.y), sz = Math.abs(_s.z);
    const sMax = Math.max(sx, sy, sz);
    const wx = _v.x + c0.x * sx, wy = _v.y + c0.y * sy, wz = _v.z + c0.z * sz;
    const wr = r0 * sMax + margin;
    if (wx - wr < minX) minX = wx - wr; if (wx + wr > maxX) maxX = wx + wr;
    if (wy - wr < minY) minY = wy - wr; if (wy + wr > maxY) maxY = wy + wr;
    if (wz - wr < minZ) minZ = wz - wr; if (wz + wr > maxZ) maxZ = wz + wr;
    if (wr > maxRadius) maxRadius = wr;
    count += 1;
  }
  if (count === 0) {
    minX = -1; minY = -1; minZ = -1; maxX = 1; maxY = 1; maxZ = 1;
  }
  const center = new THREE.Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
  const hx = (maxX - minX) * 0.5, hy = (maxY - minY) * 0.5, hz = (maxZ - minZ) * 0.5;
  const radius = Math.sqrt(hx * hx + hy * hy + hz * hz);
  const sphere = new THREE.Sphere(center, radius);
  const box = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
  return { sphere: sphere, box: box, instances: count, maxInstanceRadius: maxRadius };
}

function windMarginFor(wind, maxWeight) {
  // wave 최대 ≈ 1 + 0.42 = 1.42, y 성분 0.2 → 1.62 여유
  return wind.strength * Math.max(0.01, maxWeight) * 1.65;
}

function applyLeafWindToGeometry(THREE, geometry, phases, weights) {
  const n = phases.length;
  const arr = new Float32Array(n * 2);
  for (let i = 0; i < n; i += 1) { arr[i * 2] = phases[i]; arr[i * 2 + 1] = weights[i]; }
  const attr = new THREE.InstancedBufferAttribute(arr, 2);
  attr.name = 'aLeafWind';
  geometry.setAttribute('aLeafWind', attr);
  return attr;
}

function instanceQuaternion(it) {
  return [isFiniteNum(it.qx) ? it.qx : 0, isFiniteNum(it.qy) ? it.qy : 0, isFiniteNum(it.qz) ? it.qz : 0, isFiniteNum(it.qw) ? it.qw : 1];
}

/**
 * createInstancedFoliageField(THREE, { species:[{ name, geometry, material, instances:[...] }], wind, disposeResources })
 * → { group, meshes, update(t), setWind(partial), getStats(), dispose() }
 */
export function createInstancedFoliageField(THREE, opts) {
  requireTHREE(THREE, ['Group', 'InstancedMesh', 'InstancedBufferAttribute', 'Matrix4', 'Vector3', 'Quaternion', 'Color', 'Sphere'], [], 'createInstancedFoliageField');
  const label = 'createInstancedFoliageField';
  if (!isPlainObject(opts)) throw new TypeError(label + ': 옵션 객체가 필요합니다');
  for (const k of Object.keys(opts)) if (['species', 'wind', 'disposeResources'].indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  if (!Array.isArray(opts.species) || opts.species.length === 0) throw new TypeError(label + ': species 배열이 비어 있습니다');
  const windCfg = normalizeWindOptions(opts.wind || {});
  const windUniforms = createLeafWindUniforms(THREE, opts.wind || {});
  const disposeResources = !!opts.disposeResources;
  const group = new THREE.Group();
  group.name = 'dc48_foliageField';
  const meshes = [];
  const speciesStats = [];
  const boundsList = [];
  let totalInstances = 0;
  let maxWeight = 0.01;
  let disposed = false;
  let disposeReport = null;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();

  for (let si = 0; si < opts.species.length; si += 1) {
    const sp = opts.species[si];
    if (!isPlainObject(sp)) throw new TypeError(label + ': species[' + si + '] 는 객체여야 합니다');
    if (!sp.geometry || sp.geometry.isBufferGeometry !== true) throw new TypeError(label + ': species[' + si + '].geometry BufferGeometry 가 필요합니다');
    if (!sp.material || sp.material.isMaterial !== true) throw new TypeError(label + ': species[' + si + '].material Material 이 필요합니다');
    if (!Array.isArray(sp.instances) || sp.instances.length === 0) throw new TypeError(label + ': species[' + si + '].instances 배열이 비어 있습니다');
    const list = sp.instances;
    const phases = new Float32Array(list.length), weights = new Float32Array(list.length);
    const inst = new THREE.InstancedMesh(sp.geometry, sp.material, list.length);
    inst.name = 'dc48_foliage_' + (sp.name || si);
    inst.frustumCulled = true;
    inst.castShadow = !!sp.castShadow;
    inst.receiveShadow = !!sp.receiveShadow;
    const hasTint = list.some((it) => Array.isArray(it.tint));
    const mats = [];
    for (let i = 0; i < list.length; i += 1) {
      const it = list[i];
      if (!isPlainObject(it)) throw new TypeError(label + ': species[' + si + '].instances[' + i + '] 는 객체여야 합니다');
      const sc = isFiniteNum(it.scale) && it.scale > 0 ? it.scale : 1;
      _p.set(isFiniteNum(it.x) ? it.x : 0, isFiniteNum(it.y) ? it.y : 0, isFiniteNum(it.z) ? it.z : 0);
      const q = instanceQuaternion(it);
      _q.set(q[0], q[1], q[2], q[3]); _q.normalize();
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      inst.setMatrixAt(i, _m);
      mats.push(_m.clone());
      phases[i] = isFiniteNum(it.phase) ? it.phase : 0;
      const w = isFiniteNum(it.weight) ? clamp(it.weight, 0, 4) : 0.5;
      weights[i] = w;
      if (w > maxWeight) maxWeight = w;
      if (hasTint) {
        const tint = Array.isArray(it.tint) ? it.tint : [1, 1, 1];
        _c.setRGB(isFiniteNum(tint[0]) ? tint[0] : 1, isFiniteNum(tint[1]) ? tint[1] : 1, isFiniteNum(tint[2]) ? tint[2] : 1);
        inst.setColorAt(i, _c);
      }
    }
    // 정적 업로드 — 이후 update() 는 행렬을 절대 건드리지 않는다.
    inst.instanceMatrix.setUsage(THREE.StaticDrawUsage !== undefined ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage);
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    applyLeafWindToGeometry(THREE, sp.geometry, phases, weights);
    patchLeafWindMaterial(THREE, sp.material, windUniforms);
    boundsList.push(mats);
    inst.userData.dc48Foliage = { index: si, name: sp.name || String(si), matrices: mats, instances: list.length };
    group.add(inst);
    meshes.push(inst);
    speciesStats.push({ name: sp.name || String(si), instances: list.length, frustumCulled: inst.frustumCulled });
    totalInstances += list.length;
  }

  let bounds = null;
  const windCfgMutated = { strength: windCfg.strength, hz: windCfg.hz, dir: [windCfg.dir[0], windCfg.dir[1]] };
  function rebuildBounds() {
    const margin = windMarginFor(windCfgMutated, maxWeight);
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const _v = new THREE.Vector3(), _s2 = new THREE.Vector3();
    for (let si = 0; si < meshes.length; si += 1) {
      const mesh = meshes[si];
      const geo = mesh.geometry;
      const mats = boundsList[si];
      const b = computeTightBounds(THREE, geo, mats, margin);
      // 종별 메시는 제자리 지오메트리를 공유 — 스피어는 개별 지오메트리에 기록하되, 합산 스피어는 전체 필드용
      geo.boundingSphere = b.sphere.clone();
      geo.boundingBox = b.box.clone();
      minX = Math.min(minX, b.box.min.x); minY = Math.min(minY, b.box.min.y); minZ = Math.min(minZ, b.box.min.z);
      maxX = Math.max(maxX, b.box.max.x); maxY = Math.max(maxY, b.box.max.y); maxZ = Math.max(maxZ, b.box.max.z);
    }
    const center = new THREE.Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
    const radius = Math.sqrt(Math.pow((maxX - minX) * 0.5, 2) + Math.pow((maxY - minY) * 0.5, 2) + Math.pow((maxZ - minZ) * 0.5, 2));
    bounds = { sphere: new THREE.Sphere(center, radius), box: new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ)), perSpecies: speciesStats.map((s, i) => ({ name: s.name, radius: meshes[i].geometry.boundingSphere.radius, instances: s.instances })) };
    return bounds;
  }
  rebuildBounds();

  let lastT = null;
  let updateCalls = 0;
  let uniformWrites = 0;
  const stats = { instances: totalInstances, meshes: meshes.length, species: speciesStats, matrixWrites: 0, matrixUploadBytesPerFrame: 0, matrixUploadBytesTotal: 0, uniformWrites: 0, updateCalls: 0 };

  const handle = {
    kind: 'instanced_foliage_field', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    group: group, meshes: meshes, uniforms: windUniforms, stats: stats,
    update(t) {
      if (disposed) return 0;
      if (!isFiniteNum(t)) return 0;
      if (t === lastT) return 0;
      lastT = t;
      windUniforms.uWindTime.value = t;
      uniformWrites += 1;
      updateCalls += 1;
      stats.uniformWrites = uniformWrites; stats.updateCalls = updateCalls;
      return 1;
    },
    setWind(partial) {
      if (disposed) return null;
      if (!isPlainObject(partial)) return null;
      const next = {};
      if (partial.strength !== undefined) next.strength = partial.strength;
      if (partial.hz !== undefined) next.hz = partial.hz;
      if (partial.dir !== undefined) next.dir = partial.dir;
      let merged;
      try { merged = normalizeWindOptions({ strength: partial.strength !== undefined ? partial.strength : windCfg.strength, hz: partial.hz !== undefined ? partial.hz : windCfg.hz, dir: partial.dir !== undefined ? partial.dir : [windCfg.dir[0], windCfg.dir[1]] }); }
      catch (e) { return null; }
      windUniforms.uWindStrength.value = merged.strength;
      windUniforms.uWindHz.value = merged.hz;
      windUniforms.uWindDir.value.set(merged.dir[0], merged.dir[1]);
      if (merged.strength !== windCfg.strength) { windCfgMutated.strength = merged.strength; rebuildBounds(); }
      windCfgMutated.hz = merged.hz; windCfgMutated.dir = [merged.dir[0], merged.dir[1]];
      return Object.freeze({ strength: windCfgMutated.strength, hz: windCfgMutated.hz, dir: Object.freeze(windCfgMutated.dir.slice()) });
    },
    getBoundingSphere() { return disposed ? null : bounds.sphere.clone(); },
    getBounds() { return disposed ? null : { sphere: bounds.sphere.clone(), box: bounds.box.clone(), perSpecies: bounds.perSpecies.slice() }; },
    getStats() {
      if (disposed) return null;
      return Object.freeze({
        instances: stats.instances, meshes: stats.meshes, species: stats.species.map((s) => Object.freeze({ name: s.name, instances: s.instances, frustumCulled: s.frustumCulled })),
        matrixWrites: stats.matrixWrites, matrixUploadBytesPerFrame: stats.matrixUploadBytesPerFrame, matrixUploadBytesTotal: stats.matrixUploadBytesTotal,
        uniformWrites: stats.uniformWrites, updateCalls: stats.updateCalls,
        boundingSphere: Object.freeze({ center: Object.freeze([bounds.sphere.center.x, bounds.sphere.center.y, bounds.sphere.center.z]), radius: bounds.sphere.radius }),
        allFrustumCulled: meshes.every((m) => m.frustumCulled === true),
        wind: Object.freeze({ strength: windUniforms.uWindStrength.value, hz: windUniforms.uWindHz.value, dir: Object.freeze([windUniforms.uWindDir.value.x, windUniforms.uWindDir.value.y]) }),
      });
    },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      let geos = 0, mats = 0;
      for (let i = 0; i < meshes.length; i += 1) {
        const mesh = meshes[i];
        if (mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.aLeafWind) mesh.geometry.deleteAttribute('aLeafWind');
        if (mesh.parent) mesh.parent.remove(mesh);
        if (disposeResources) {
          if (mesh.geometry && typeof mesh.geometry.dispose === 'function') { mesh.geometry.dispose(); geos += 1; }
          if (mesh.material && typeof mesh.material.dispose === 'function') { mesh.material.dispose(); mats += 1; }
        }
      }
      disposeReport = Object.freeze({ disposed: true, meshes: meshes.length, disposedGeometries: geos, disposedMaterials: mats });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  return handle;
}

/**
 * adoptLeafInstancedMesh(THREE, instMesh, opts) — 기존 InstancedMesh(예: town_v48_arden_kit 의 잎 메쉬) 흡수.
 * 매 프레임 CPU 로 setMatrixAt 을 반복하던 코드를 멈추고 GPU 바람·타이트 프러스텀 컬링으로 전환한다.
 * opts: { wind?, phases?, weights?, uniforms?, disposeResources? }
 */
export function adoptLeafInstancedMesh(THREE, instMesh, opts) {
  requireTHREE(THREE, ['Matrix4', 'Vector3', 'InstancedBufferAttribute', 'Vector2'], [], 'adoptLeafInstancedMesh');
  const label = 'adoptLeafInstancedMesh';
  if (!instMesh || instMesh.isInstancedMesh !== true) throw new TypeError(label + ': THREE.InstancedMesh 가 필요합니다');
  const o = checkKeys(opts, { wind: 1, phases: 1, weights: 1, uniforms: 1, disposeResources: 1 }, label);
  const count = instMesh.count;
  if (!isInt(count) || count <= 0) throw new RangeError(label + ': 인스턴스 수가 없습니다');
  const windCfg = normalizeWindOptions(o.wind || {});
  const uniforms = o.uniforms || createLeafWindUniforms(THREE, o.wind || {});
  const list = instMesh.userData && Array.isArray(instMesh.userData.ardenInstances) ? instMesh.userData.ardenInstances : null;
  let phases, weights;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  const mats = [];
  const originX = new Float64Array(count), originY = new Float64Array(count), originZ = new Float64Array(count);
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < count; i += 1) {
    instMesh.getMatrixAt(i, _m);
    mats.push(_m.clone());
    _m.decompose(_p, _q, _s);
    originX[i] = _p.x; originY[i] = _p.y; originZ[i] = _p.z;
    if (_p.y < minY) minY = _p.y; if (_p.y > maxY) maxY = _p.y;
  }
  const span = Math.max(1e-4, maxY - minY);
  if (o.phases !== undefined || o.weights !== undefined) {
    if (!Array.isArray(o.phases) && !(o.phases instanceof Float32Array)) throw new TypeError(label + ': phases 는 배열이어야 합니다');
    if (!Array.isArray(o.weights) && !(o.weights instanceof Float32Array)) throw new TypeError(label + ': weights 는 배열이어야 합니다');
    if (o.phases.length !== count || o.weights.length !== count) throw new RangeError(label + ': phases/weights 길이는 인스턴스 수(' + count + ')와 같아야 합니다');
    phases = Float32Array.from(o.phases); weights = Float32Array.from(o.weights);
  } else if (list && list.length === count) {
    phases = new Float32Array(count); weights = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      phases[i] = isFiniteNum(list[i].phase) ? list[i].phase : 0;
      weights[i] = isFiniteNum(list[i].weight) ? clamp(list[i].weight, 0, 4) : 0.5;
    }
  } else {
    phases = new Float32Array(count); weights = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const yNorm = clamp((originY[i] - minY) / span, 0, 1);
      phases[i] = (originX[i] * 0.13 + originZ[i] * 0.11 + i * 0.37) % TAU;
      weights[i] = 0.35 + 0.65 * yNorm * yNorm;
    }
  }
  let maxWeight = 0.01;
  for (let i = 0; i < count; i += 1) if (weights[i] > maxWeight) maxWeight = weights[i];
  applyLeafWindToGeometry(THREE, instMesh.geometry, phases, weights);
  patchLeafWindMaterial(THREE, instMesh.material, uniforms);
  instMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage !== undefined ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage);
  instMesh.frustumCulled = true;
  const bounds = computeTightBounds(THREE, instMesh.geometry, mats, windMarginFor(windCfg, maxWeight));
  instMesh.geometry.boundingSphere = bounds.sphere.clone();
  instMesh.geometry.boundingBox = bounds.box.clone();
  let lastT = null;
  let disposed = false;
  let disposeReport = null;
  const stats = { instances: count, matrixWrites: 0, matrixUploadBytesPerFrame: 0, uniformWrites: 0, updateCalls: 0 };
  const handle = {
    kind: 'adopted_leaf_instanced_mesh', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    mesh: instMesh, uniforms: uniforms, stats: stats,
    update(t) {
      if (disposed) return 0;
      if (!isFiniteNum(t) || t === lastT) return 0;
      lastT = t;
      uniforms.uWindTime.value = t;
      stats.uniformWrites += 1; stats.updateCalls += 1;
      return 1;
    },
    getBoundingSphere() {
      const s = instMesh.geometry.boundingSphere;
      return s ? s.clone() : null;
    },
    getStats() {
      if (disposed) return null;
      const s = instMesh.geometry.boundingSphere;
      return Object.freeze({
        instances: stats.instances, matrixWrites: stats.matrixWrites, matrixUploadBytesPerFrame: 0,
        uniformWrites: stats.uniformWrites, updateCalls: stats.updateCalls, frustumCulled: instMesh.frustumCulled === true,
        boundingSphere: s ? Object.freeze({ center: Object.freeze([s.center.x, s.center.y, s.center.z]), radius: s.radius }) : null,
        instanceMatrixUsageStatic: instMesh.instanceMatrix.usage === (THREE.StaticDrawUsage !== undefined ? THREE.StaticDrawUsage : instMesh.instanceMatrix.usage),
      });
    },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      let geos = 0, mats = 0;
      if (instMesh.geometry && instMesh.geometry.attributes && instMesh.geometry.attributes.aLeafWind) instMesh.geometry.deleteAttribute('aLeafWind');
      if (o.disposeResources) {
        if (instMesh.geometry && typeof instMesh.geometry.dispose === 'function') { instMesh.geometry.dispose(); geos += 1; }
        if (instMesh.material && typeof instMesh.material.dispose === 'function') { instMesh.material.dispose(); mats += 1; }
      }
      disposeReport = Object.freeze({ disposed: true, disposedGeometries: geos, disposedMaterials: mats });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  return handle;
}

/* 합성 잎 인스턴스(벤치마크·프리뷰용) — 결정론 */
export function generateLeafInstances(count, opts) {
  const o = opts || {};
  const label = 'generateLeafInstances';
  if (!isInt(count) || count < 1 || count > 20000) throw new RangeError(label + ': count 는 1..20000 정수');
  const seed = isFiniteNum(o.seed) ? (o.seed >>> 0) : 0x51e0;
  const spread = isFiniteNum(o.spread) ? o.spread : 1;
  const center = Array.isArray(o.center) ? o.center : [0, 0, 0];
  const rng = mulberry32(seed);
  const out = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const yaw = rng() * TAU;
    const pitch = (rng() - 0.5) * 0.62;
    const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
    const cp = Math.cos(pitch * 0.5), sp = Math.sin(pitch * 0.5);
    const rad = Math.sqrt(rng()) * 2.4 * spread;
    const ang = rng() * TAU;
    const y = 0.9 + rng() * 3.4 * spread;
    const shade = rng();
    out[i] = {
      x: center[0] + Math.cos(ang) * rad,
      y: center[1] + y * spread,
      z: center[2] + Math.sin(ang) * rad,
      qx: sp * cy, qy: cp * sy, qz: sp * sy, qw: cp * cy,
      scale: (1.3 + rng() * 0.9) * spread,
      phase: rng() * TAU,
      weight: 0.35 + 0.65 * (rng() * rng()),
      tint: [0.52 + shade * 0.1, 0.66 + shade * 0.08, 0.46 + shade * 0.06],
    };
  }
  return out;
}

function defaultNow() {
  if (typeof process !== 'undefined' && process.hrtime && typeof process.hrtime.bigint === 'function') {
    return Number(process.hrtime.bigint()) / 1e6;
  }
  return 0;
}

/**
 * benchmarkLeafWind(THREE, { instances=547, frames=240, seed, now }) — 기존 CPU 루프 vs GPU 경로 실측 비교.
 * CPU 루프: 매 프레임 인스턴스마다 Matrix4.compose + setMatrixAt + instanceMatrix.needsUpdate(64 B × N 업로드).
 * GPU 경로: update(t) 가 유니폼 uWindTime 만 갱신 — 행렬 쓰기 0 · 업로드 0 B/frame.
 */
export function benchmarkLeafWind(THREE, opts) {
  requireTHREE(THREE, ['InstancedMesh', 'Matrix4', 'Vector3', 'Quaternion', 'MeshStandardMaterial'], [], 'benchmarkLeafWind');
  const label = 'benchmarkLeafWind';
  const o = checkKeys(opts || {}, { instances: 1, frames: 1, seed: 1, now: 1 }, label);
  const n = intOpt(o, 'instances', { def: 547, min: 1, max: 20000 }, label);
  const frames = intOpt(o, 'frames', { def: 240, min: 1, max: 5000 }, label);
  const seed = o.seed === undefined ? 0x51e0 : o.seed;
  if (!isInt(seed)) throw new TypeError(label + ': seed 는 정수');
  const now = typeof o.now === 'function' ? o.now : defaultNow;
  const warmup = Math.min(20, frames);
  const half = Math.floor(n / 2);
  const speciesInstances = { oak: generateLeafInstances(half, { seed: seed, spread: 1 }), pine: generateLeafInstances(n - half, { seed: seed + 977, spread: 0.8 }) };
  const makeMat = () => new THREE.MeshStandardMaterial({ color: 0x7a9c6a, roughness: 0.86, metalness: 0 });
  const cpuGeo = new THREE.PlaneGeometry(1, 1);
  const cpuMat = makeMat();
  const cpuMesh = new THREE.InstancedMesh(cpuGeo, cpuMat, n);
  const CPU_W = 0.34 * TAU, CPU_STR = 0.17, CPU_DX = 0.94, CPU_DZ = 0.34;
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
  const combined = [];
  for (const sp of ['oak', 'pine']) for (let i = 0; i < speciesInstances[sp].length; i += 1) combined.push(speciesInstances[sp][i]);
  for (let i = 0; i < combined.length; i += 1) {
    const it = combined[i];
    p.set(it.x, it.y, it.z); q.set(it.qx, it.qy, it.qz, it.qw); s.set(it.scale, it.scale, it.scale);
    m.compose(p, q, s); cpuMesh.setMatrixAt(i, m);
  }
  cpuMesh.instanceMatrix.needsUpdate = true;
  function cpuStep(t) {
    const w = CPU_W * t;
    for (let i = 0; i < combined.length; i += 1) {
      const it = combined[i];
      const sway = it.weight * CPU_STR;
      const wave = Math.sin(w + it.phase) + 0.42 * Math.sin(w * 2.17 + it.phase * 1.71 + 1.3);
      p.set(it.x + sway * wave * CPU_DX, it.y + sway * 0.2 * Math.sin(w * 1.31 + it.phase * 0.7), it.z + sway * wave * CPU_DZ);
      q.set(it.qx, it.qy, it.qz, it.qw); s.set(it.scale, it.scale, it.scale);
      m.compose(p, q, s);
      cpuMesh.setMatrixAt(i, m);
    }
    cpuMesh.instanceMatrix.needsUpdate = true;
  }
  const oakGeo = new THREE.PlaneGeometry(1, 1), pineGeo = new THREE.PlaneGeometry(1, 1);
  const oakMat = makeMat(), pineMat = makeMat();
  const field = createInstancedFoliageField(THREE, {
    species: [
      { name: 'oak', geometry: oakGeo, material: oakMat, instances: speciesInstances.oak },
      { name: 'pine', geometry: pineGeo, material: pineMat, instances: speciesInstances.pine },
    ],
  });
  const versionBefore = field.meshes.map((mm) => mm.instanceMatrix.version);
  const cpuStrideBytes = combined.length * 16 * 4; // 547 × 64 B = 35,008 B
  // warmup
  for (let i = 0; i < warmup; i += 1) { cpuStep(i / 60); field.update(i / 60); }
  let t0 = now();
  for (let f = 0; f < frames; f += 1) cpuStep((warmup + f) / 60);
  let cpuTotalMs = now() - t0;
  const uwBefore = field.stats.uniformWrites;
  t0 = now();
  for (let f = 0; f < frames; f += 1) field.update((warmup + f) / 60);
  let gpuTotalMs = now() - t0;
  const uwDuring = field.stats.uniformWrites - uwBefore;
  if (!(cpuTotalMs > 0) || !(gpuTotalMs > 0)) { cpuTotalMs = Math.max(0, cpuTotalMs); gpuTotalMs = Math.max(0, gpuTotalMs); }
  const versionAfter = field.meshes.map((mm) => mm.instanceMatrix.version);
  const fieldStats = field.getStats();
  const versionDelta = versionAfter.reduce((a, v, i) => a + Math.abs(v - versionBefore[i]), 0);
  const report = Object.freeze({
    moduleId: MODULE_ID, instances: combined.length, species: 2, frames: frames, warmupFrames: warmup,
    cpu: Object.freeze({
      avgMsPerFrame: +(cpuTotalMs / frames).toFixed(4), totalMs: +cpuTotalMs.toFixed(3),
      matrixWritesPerFrame: combined.length, matrixUploadBytesPerFrame: cpuStrideBytes, totalUploadBytes: cpuStrideBytes * frames,
      matrixComposeBytesPerFrame: combined.length * 16 * 4,
    }),
    gpu: Object.freeze({
      avgMsPerFrame: +(gpuTotalMs / frames).toFixed(4), totalMs: +gpuTotalMs.toFixed(3),
      matrixWritesPerFrame: fieldStats.matrixWrites, matrixUploadBytesPerFrame: fieldStats.matrixUploadBytesPerFrame, totalUploadBytes: 0,
      uniformWritesPerFrame: uwDuring / frames, instanceMatrixVersionDelta: versionDelta,
      frustumCulled: fieldStats.allFrustumCulled,
    }),
    bytesPerFrameSaved: cpuStrideBytes,
    speedup: gpuTotalMs > 0 ? +(cpuTotalMs / gpuTotalMs).toFixed(2) : null,
  });
  field.dispose();
  cpuGeo.dispose(); cpuMat.dispose(); oakGeo.dispose(); pineGeo.dispose(); oakMat.dispose(); pineMat.dispose();
  return report;
}

/* ════════════════════════════════════════════════════════════════════════
   4. PCFSoft 태양 그림자(텍셀 스냅) · 접지 그림자
   ════════════════════════════════════════════════════════════════════════ */
export const SHADOW_TIERS = Object.freeze({
  HIGH: Object.freeze({ tier: 'HIGH', shadowMapSize: 2048, extentScale: 1.0, contactFallback: false }),
  MEDIUM: Object.freeze({ tier: 'MEDIUM', shadowMapSize: 1024, extentScale: 1.0, contactFallback: false }),
  LOW: Object.freeze({ tier: 'LOW', shadowMapSize: 512, extentScale: 1.15, contactFallback: false }),
  CONTACT_ONLY: Object.freeze({ tier: 'CONTACT_ONLY', shadowMapSize: 0, extentScale: 1.15, contactFallback: true }),
});
export const SHADOW_TIER_IDS = Object.freeze(['HIGH', 'MEDIUM', 'LOW', 'CONTACT_ONLY']);
export const SHADOW_DEFAULTS = Object.freeze({
  color: 0xfff1d6, intensity: 2.6, extent: 18, distance: 46, mapSize: 1024, near: 0.5, far: 0,
  bias: -0.0006, normalBias: 0.035, sunAzimuth: 0.66, sunElevation: 0.92, tier: 'MEDIUM', snap: true,
});
export const SHADOW_RANGES = Object.freeze({
  extent: Object.freeze({ min: 2, max: 200 }),
  distance: Object.freeze({ min: 5, max: 400 }),
  mapSize: Object.freeze({ min: 256, max: 4096 }),
  near: Object.freeze({ min: 0.05, max: 100 }),
  far: Object.freeze({ min: 0.1, max: 2000 }),
  bias: Object.freeze({ min: -0.05, max: 0.05 }),
  normalBias: Object.freeze({ min: 0, max: 1 }),
  sunAzimuth: Object.freeze({ min: -100, max: 100 }),
  sunElevation: Object.freeze({ min: -1.5, max: 1.5 }),
});
const SHADOW_ALLOWED = { scene: 1, renderer: 1, color: 1, intensity: 1, extent: 1, distance: 1, mapSize: 1, near: 1, far: 1, bias: 1, normalBias: 1, sunAzimuth: 1, sunElevation: 1, tier: 1, snap: 1, onTierChange: 1 };

export function selectInitialShadowTier(profile) {
  if (!profile) return 'HIGH';
  if (profile.lowEnd) return 'LOW';
  if (profile.isMobile || profile.isIOS) return 'MEDIUM';
  return 'HIGH';
}

export function createSunShadowSystem(THREE, opts) {
  requireTHREE(THREE, ['DirectionalLight', 'Object3D', 'OrthographicCamera', 'Vector3'], ['PCFSoftShadowMap'], 'createSunShadowSystem');
  const label = 'createSunShadowSystem';
  const o = checkKeys(opts, SHADOW_ALLOWED, label);
  const color = hexOpt(o, 'color', { def: SHADOW_DEFAULTS.color }, label);
  const intensity = numOpt(o, 'intensity', { def: SHADOW_DEFAULTS.intensity, min: 0, max: 20 }, label);
  const extent = numOpt(o, 'extent', { def: SHADOW_DEFAULTS.extent, min: SHADOW_RANGES.extent.min, max: SHADOW_RANGES.extent.max }, label);
  const distance = numOpt(o, 'distance', { def: SHADOW_DEFAULTS.distance, min: SHADOW_RANGES.distance.min, max: SHADOW_RANGES.distance.max }, label);
  let mapSize = intOpt(o, 'mapSize', { def: SHADOW_DEFAULTS.mapSize, min: SHADOW_RANGES.mapSize.min, max: SHADOW_RANGES.mapSize.max }, label);
  if ((mapSize & (mapSize - 1)) !== 0) throw new RangeError(label + ': mapSize 는 2의 거듭제곱이어야 합니다');
  const nearCfg = numOpt(o, 'near', { def: SHADOW_DEFAULTS.near, min: SHADOW_RANGES.near.min, max: SHADOW_RANGES.near.max }, label);
  const farOpt = numOpt(o, 'far', { def: SHADOW_DEFAULTS.far, min: SHADOW_RANGES.far.min, max: SHADOW_RANGES.far.max }, label);
  const far = farOpt > 0 ? farOpt : distance + extent * 2.4;
  if (far <= nearCfg + 1) throw new RangeError(label + ': far 는 near 보다 충분히 커야 합니다');
  const bias = numOpt(o, 'bias', { def: SHADOW_DEFAULTS.bias, min: SHADOW_RANGES.bias.min, max: SHADOW_RANGES.bias.max }, label);
  const normalBias = numOpt(o, 'normalBias', { def: SHADOW_DEFAULTS.normalBias, min: SHADOW_RANGES.normalBias.min, max: SHADOW_RANGES.normalBias.max }, label);
  const sunAzimuth = numOpt(o, 'sunAzimuth', { def: SHADOW_DEFAULTS.sunAzimuth, min: SHADOW_RANGES.sunAzimuth.min, max: SHADOW_RANGES.sunAzimuth.max }, label);
  const sunElevation = numOpt(o, 'sunElevation', { def: SHADOW_DEFAULTS.sunElevation, min: SHADOW_RANGES.sunElevation.min, max: SHADOW_RANGES.sunElevation.max }, label);
  const snap = o.snap === undefined ? true : !!o.snap;
  let tier = o.tier === undefined ? 'MEDIUM' : o.tier;
  if (SHADOW_TIER_IDS.indexOf(tier) < 0) throw new RangeError(label + ': 알 수 없는 tier — ' + String(tier));
  const onTierChange = typeof o.onTierChange === 'function' ? o.onTierChange : null;
  const scene = o.scene || null;
  const renderer = o.renderer || null;

  const lin = hexToLinearRgb(color);
  const light = new THREE.DirectionalLight(color, intensity);
  light.color.setRGB(lin[0], lin[1], lin[2]);
  light.name = 'dc48_sunLight';
  const target = new THREE.Object3D();
  target.name = 'dc48_sunTarget';
  light.target = target;
  const cam = new THREE.OrthographicCamera(-extent, extent, extent, -extent, nearCfg, far);
  cam.name = 'dc48_sunShadowCam';
  light.shadow.camera = cam;
  light.shadow.bias = bias;
  light.shadow.normalBias = normalBias;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.radius = 2.2;
  if (scene) { scene.add(light); scene.add(target); }
  if (renderer && renderer.shadowMap) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  const _dir = new THREE.Vector3(), _t = new THREE.Vector3(), _f = new THREE.Vector3(), _up = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _snap = new THREE.Vector3(), _delta = new THREE.Vector3();
  function setSunDirection(dir) {
    if (!dir || !isFiniteNum(dir.x) || !isFiniteNum(dir.y) || !isFiniteNum(dir.z)) return false;
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (!(len > 1e-6)) return false;
    _dir.set(dir.x / len, dir.y / len, dir.z / len);
    if (_dir.y < 0.05) _dir.y = 0.05; // 지평선 아래로 내려가지 않게
    _dir.normalize();
    if (lastTarget) follow(lastTarget);
    return true;
  }
  function setSunAngles(az, el) {
    if (!isFiniteNum(az) || !isFiniteNum(el)) return false;
    const ce = Math.cos(el);
    return setSunDirection({ x: ce * Math.sin(az), y: Math.sin(el), z: ce * Math.cos(az) });
  }
  let texelWorld = (2 * extent) / mapSize;
  let lastTarget = null;
  let updates = 0;
  let snapCount = 0;
  let lastSnap = { texelX: 0, texelY: 0, snapped: [0, 0, 0], delta: [0, 0, 0], snapDistance: 0 };
  let disposed = false;
  let disposeReport = null;

  function recomputeProjection() {
    const ext = extent * SHADOW_TIERS[tier].extentScale;
    cam.left = -ext; cam.right = ext; cam.top = ext; cam.bottom = -ext;
    cam.near = nearCfg; cam.far = far;
    cam.updateProjectionMatrix();
    texelWorld = mapSize > 0 ? (2 * ext) / mapSize : 0;
  }

  function follow(targetPos) {
    if (!targetPos || !isFiniteNum(targetPos.x) || !isFiniteNum(targetPos.y) || !isFiniteNum(targetPos.z)) return null;
    lastTarget = { x: targetPos.x, y: targetPos.y, z: targetPos.z };
    _t.set(lastTarget.x, lastTarget.y, lastTarget.z);
    if (_dir.lengthSq() === 0) _dir.set(0.45, 0.72, 0.52).normalize();
    _f.copy(_dir).multiplyScalar(-1);
    _up.set(0, 1, 0);
    if (Math.abs(_dir.y) > 0.995) _up.set(0, 0, 1);
    _r.crossVectors(_f, _up).normalize();
    _u.crossVectors(_r, _f).normalize();
    const x = _t.dot(_r), y = _t.dot(_u), zAlong = _t.dot(_dir);
    let sx = x, sy = y, sz = zAlong;
    if (snap && texelWorld > 0) {
      sx = Math.round(x / texelWorld) * texelWorld;
      sy = Math.round(y / texelWorld) * texelWorld;
      // 깊이(태양 축)도 texel 단위로 양자화 — 프러스텀 전체가 고정 격자에 붙어 z 떨림·아크네 없음
      sz = Math.round(zAlong / texelWorld) * texelWorld;
    }
    _snap.set(0, 0, 0).addScaledVector(_r, sx).addScaledVector(_u, sy).addScaledVector(_dir, sz);
    _delta.copy(_snap).sub(_t);
    const tx = texelWorld > 0 ? sx / texelWorld : 0, ty = texelWorld > 0 ? sy / texelWorld : 0;
    snapCount += 1;
    if (Math.abs(tx - Math.round(tx)) > 1e-4 || Math.abs(ty - Math.round(ty)) > 1e-4) { /* 부동소수 잔차 */ }
    lastSnap = {
      texelX: Math.round(tx), texelY: Math.round(ty),
      snapped: [_snap.x, _snap.y, _snap.z], delta: [_delta.x, _delta.y, _delta.z],
      snapDistance: _delta.length(),
    };
    target.position.copy(_snap);
    light.position.copy(_snap).addScaledVector(_dir, distance);
    if (light.parent) light.updateMatrixWorld(true); else light.updateMatrixWorld(true);
    target.updateMatrixWorld(true);
    if (light.shadow && typeof light.shadow.updateMatrices === 'function') light.shadow.updateMatrices(light);
    updates += 1;
    return Object.freeze({ texelX: lastSnap.texelX, texelY: lastSnap.texelY, snapped: lastSnap.snapped.slice(), delta: lastSnap.delta.slice(), snapDistance: lastSnap.snapDistance, texelWorld: texelWorld });
  }

  function setTier(nextTier, reason) {
    if (disposed) return null;
    if (SHADOW_TIER_IDS.indexOf(nextTier) < 0) throw new RangeError('setTier: 알 수 없는 tier — ' + String(nextTier));
    const prev = tier;
    tier = nextTier;
    const cfg = SHADOW_TIERS[tier];
    if (cfg.shadowMapSize > 0) {
      mapSize = cfg.shadowMapSize;
      light.castShadow = true;
      if (light.shadow.mapSize.x !== mapSize || light.shadow.mapSize.y !== mapSize) {
        if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }
        light.shadow.mapSize.set(mapSize, mapSize);
      }
    } else {
      mapSize = 0;
      light.castShadow = false;
      if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }
    }
    recomputeProjection();
    if (lastTarget) follow(lastTarget);
    if (onTierChange && prev !== tier) {
      try { onTierChange(Object.freeze({ tier: tier, shadowMapSize: cfg.shadowMapSize, contactFallback: cfg.contactFallback, prevTier: prev, reason: reason || 'setTier' })); } catch (e) { /* 격리 */ }
    }
    return getInfo();
  }
  function setResolution(size) {
    if (!isInt(size) || (size !== 0 && (size < SHADOW_RANGES.mapSize.min || size > SHADOW_RANGES.mapSize.max || (size & (size - 1)) !== 0))) {
      throw new RangeError('setResolution: 0 또는 256..4096 의 2의 거듭제곱');
    }
    for (const id of SHADOW_TIER_IDS) if (SHADOW_TIERS[id].shadowMapSize === size) return setTier(id, 'setResolution');
    const prev = tier;
    if (size === 0) { tier = 'CONTACT_ONLY'; light.castShadow = false; if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; } mapSize = 0; }
    else { tier = 'CUSTOM'; light.castShadow = true; if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; } mapSize = size; light.shadow.mapSize.set(size, size); }
    recomputeProjection();
    if (lastTarget) follow(lastTarget);
    if (onTierChange) { try { onTierChange(Object.freeze({ tier: tier, shadowMapSize: mapSize, contactFallback: mapSize === 0, prevTier: prev, reason: 'setResolution' })); } catch (e) { /* 격리 */ } }
    return getInfo();
  }
  function getInfo() {
    const cfg = tier === 'CUSTOM' ? { tier: 'CUSTOM', shadowMapSize: mapSize, extentScale: 1, contactFallback: false } : SHADOW_TIERS[tier];
    return Object.freeze({
      tier: tier, shadowMapSize: cfg.shadowMapSize, mapSize: mapSize, castShadow: light.castShadow === true, contactFallback: cfg.contactFallback,
      texelWorld: texelWorld, extent: extent * cfg.extentScale, distance: distance, near: nearCfg, far: far,
      snap: snap, bias: light.shadow.bias, normalBias: light.shadow.normalBias, shadowType: THREE.PCFSoftShadowMap,
    });
  }
  function getStats() {
    if (disposed) return null;
    return Object.freeze({
      tier: tier, mapSize: mapSize, texelWorld: texelWorld, updates: updates, snapCount: snapCount,
      lastSnap: Object.freeze({ texelX: lastSnap.texelX, texelY: lastSnap.texelY, snapped: Object.freeze(lastSnap.snapped.slice()), delta: Object.freeze(lastSnap.delta.slice()), snapDistance: lastSnap.snapDistance }),
      lightIntensity: light.intensity, castShadow: light.castShadow === true,
      shadowMapAllocated: !!(light.shadow && light.shadow.map), shadowMapTextureSize: light.shadow && light.shadow.map ? [light.shadow.map.width, light.shadow.map.height] : null,
    });
  }
  const handle = {
    kind: 'sun_shadow_system', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    light: light, target: target, lightTarget: target, camera: cam,
    follow: follow, setSunDirection: setSunDirection, setSunAngles: setSunAngles,
    setTier: setTier, setResolution: setResolution, getInfo: getInfo, getStats: getStats,
    getLight() { return light; },
    getDirection() { return Object.freeze([_dir.x, _dir.y, _dir.z]); },
    getTexelWorldSize() { return texelWorld; },
    getShadowCamera() { return cam; },
    isContactFallback() { return SHADOW_TIERS[tier] ? SHADOW_TIERS[tier].contactFallback : false; },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      if (light.parent) light.parent.remove(light);
      if (target.parent) target.parent.remove(target);
      if (light.shadow && light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }
      if (typeof light.dispose === 'function') light.dispose();
      disposeReport = Object.freeze({ disposed: true, removedLight: true, updates: updates });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  setSunAngles(sunAzimuth, sunElevation);
  setTier(tier, 'init');
  follow({ x: 0, y: 1.5, z: 0 });
  return handle;
}

/* ── 접지 그림자(Contact Shadow) — InstancedMesh 1드로우콜 · 절차 radial ── */
export const CONTACT_SHADOW_DEFAULTS = Object.freeze({ capacity: 64, strength: 0.62, color: 0x05070c, yOffset: 0.022, sunStretch: 0.22 });
export const CONTACT_SHADOW_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 1, max: 512 }),
  strength: Object.freeze({ min: 0, max: 1.5 }),
  yOffset: Object.freeze({ min: 0, max: 0.5 }),
  sunStretch: Object.freeze({ min: 0, max: 1 }),
});
export const CONTACT_SHADOW_SHADER = Object.freeze({
  vertex: `attribute float aOpacity;
varying vec2 vUv;
varying float vOpacity;
void main() {
  vUv = uv;
  vOpacity = aOpacity;
  vec4 mv = vec4( position, 1.0 );
  #ifdef USE_INSTANCING
    mv = instanceMatrix * mv;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * mv;
}`,
  fragment: `varying vec2 vUv;
varying float vOpacity;
uniform vec3 uColor;
uniform float uStrength;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length( p );
  float a = pow( smoothstep( 1.0, 0.0, r ), 1.6 ) * vOpacity * uStrength;
  gl_FragColor = vec4( uColor, clamp( a, 0.0, 1.0 ) );
}`,
});

export function createContactShadowSystem(THREE, opts) {
  requireTHREE(THREE, ['InstancedMesh', 'PlaneGeometry', 'ShaderMaterial', 'InstancedBufferAttribute', 'Matrix4', 'Vector3', 'Quaternion', 'Color'], [], 'createContactShadowSystem');
  const label = 'createContactShadowSystem';
  const o = checkKeys(opts, { scene: 1, capacity: 1, strength: 1, color: 1, yOffset: 1, sunStretch: 1 }, label);
  const capacity = intOpt(o, 'capacity', { def: CONTACT_SHADOW_DEFAULTS.capacity, min: CONTACT_SHADOW_RANGES.capacity.min, max: CONTACT_SHADOW_RANGES.capacity.max }, label);
  const strength = numOpt(o, 'strength', { def: CONTACT_SHADOW_DEFAULTS.strength, min: CONTACT_SHADOW_RANGES.strength.min, max: CONTACT_SHADOW_RANGES.strength.max }, label);
  const colorHex = hexOpt(o, 'color', { def: CONTACT_SHADOW_DEFAULTS.color }, label);
  const yOffset = numOpt(o, 'yOffset', { def: CONTACT_SHADOW_DEFAULTS.yOffset, min: CONTACT_SHADOW_RANGES.yOffset.min, max: CONTACT_SHADOW_RANGES.yOffset.max }, label);
  const sunStretch = numOpt(o, 'sunStretch', { def: CONTACT_SHADOW_DEFAULTS.sunStretch, min: CONTACT_SHADOW_RANGES.sunStretch.min, max: CONTACT_SHADOW_RANGES.sunStretch.max }, label);
  const scene = o.scene || null;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.name = 'dc48_contactShadowQuad';
  const s = hexToSrgb(colorHex);
  const opacityArr = new Float32Array(capacity);
  const opacityAttr = new THREE.InstancedBufferAttribute(opacityArr, 1);
  opacityArr.fill(0);
  geo.setAttribute('aOpacity', opacityAttr);
  const uniforms = { uColor: { value: new THREE.Color().setRGB(s[0], s[1], s[2]) }, uStrength: { value: strength } };
  const material = new THREE.ShaderMaterial({
    name: 'dc48_contactShadowMat', uniforms: uniforms, vertexShader: CONTACT_SHADOW_SHADER.vertex, fragmentShader: CONTACT_SHADOW_SHADER.fragment,
    transparent: true, depthWrite: false, depthTest: true, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.name = 'dc48_contactShadows';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.count = 0;
  mesh.castShadow = false; mesh.receiveShadow = false;
  if (scene) scene.add(mesh);
  let fallbackMode = false;
  let currentStrength = strength;
  let sunDir = { x: 0.45, y: 0.72, z: 0.52 };
  let disposed = false;
  let disposeReport = null;
  let lastCount = 0;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  let updates = 0;

  function update(list) {
    if (disposed) return 0;
    if (!Array.isArray(list)) return 0;
    const n = Math.min(list.length, capacity);
    const sx = Math.hypot(sunDir.x, sunDir.z) || 1;
    const dirX = -sunDir.x / sx, dirZ = -sunDir.z / sx;
    const yaw = fallbackMode ? Math.atan2(dirX, dirZ) : 0;
    const stretch = fallbackMode ? 1 + sunStretch * 1.25 : 1;
    for (let i = 0; i < n; i += 1) {
      const it = list[i];
      if (!it || !isFiniteNum(it.x) || !isFiniteNum(it.z)) { opacityArr[i] = 0; _m.makeScale(0, 0, 0); mesh.setMatrixAt(i, _m); continue; }
      const radius = isFiniteNum(it.radius) && it.radius > 0 ? it.radius : 0.5;
      const height = isFiniteNum(it.height) ? Math.max(0, it.height) : 0;
      const baseOpacity = isFiniteNum(it.opacity) ? clamp(it.opacity, 0, 1) : 1;
      const offset = fallbackMode ? 0 : height * 0.22;
      const px = it.x + dirX * offset, pz = it.z + dirZ * offset;
      const py = (isFiniteNum(it.y) ? it.y : 0) + yOffset;
      _p.set(px, py, pz);
      if (fallbackMode) _q.setFromAxisAngle(_up, yaw); else _q.set(0, 0, 0, 1);
      const width = radius * 2 * stretch;
      _s.set(width, 1, radius * 2);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      opacityArr[i] = baseOpacity * (fallbackMode ? 1.25 : 1);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    opacityAttr.needsUpdate = true;
    lastCount = n; updates += 1;
    return n;
  }
  function setStrength(v) { if (!isFiniteNum(v)) return false; currentStrength = clamp(v, CONTACT_SHADOW_RANGES.strength.min, CONTACT_SHADOW_RANGES.strength.max); uniforms.uStrength.value = currentStrength; return true; }
  function setFallbackMode(v) { fallbackMode = !!v; return fallbackMode; }
  function setSunDirection(dir) { if (!dir || !isFiniteNum(dir.x) || !isFiniteNum(dir.z)) return false; sunDir = { x: dir.x, y: isFiniteNum(dir.y) ? dir.y : sunDir.y, z: dir.z }; return true; }

  const handle = {
    kind: 'contact_shadow_system', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    mesh: mesh, material: material, geometry: geo, uniforms: uniforms, capacity: capacity,
    update: update, setShadows: update, setStrength: setStrength, setFallbackMode: setFallbackMode, setSunDirection: setSunDirection,
    getFallbackMode() { return fallbackMode; },
    getStats() {
      if (disposed) return null;
      return Object.freeze({ capacity: capacity, count: lastCount, strength: currentStrength, fallbackMode: fallbackMode, effectiveOpacityScale: fallbackMode ? 1.25 : 1, drawCalls: 1, updates: updates });
    },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      if (mesh.parent) mesh.parent.remove(mesh);
      geo.dispose(); material.dispose();
      disposeReport = Object.freeze({ disposed: true, disposedGeometries: 1, disposedMaterials: 1, updates: updates });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  return handle;
}

/* ════════════════════════════════════════════════════════════════════════
   5. 모바일·iOS WebGL2 방어 가드 · HalfFloat 패스 · 프레임 p95 가드
   ════════════════════════════════════════════════════════════════════════ */
export function detectDeviceProfile(env) {
  const e = env && typeof env === 'object' ? env : {};
  const ua = typeof e.userAgent === 'string' ? e.userAgent : '';
  const platform = typeof e.platform === 'string' ? e.platform : '';
  const touch = isFiniteNum(e.maxTouchPoints) ? e.maxTouchPoints : 0;
  const cores = isFiniteNum(e.hardwareConcurrency) ? e.hardwareConcurrency : 0;
  const mem = isFiniteNum(e.deviceMemory) ? e.deviceMemory : 0;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && touch > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|Chromium|Edg|OPR|SamsungBrowser/i.test(ua);
  const webgl2 = e.webgl2 === undefined ? true : !!e.webgl2;
  const lowEnd = isMobile && ((cores > 0 && cores <= 4) || (mem > 0 && mem <= 3));
  const pixelRatioCap = isIOS ? 1.5 : (isMobile ? 1.75 : 2.0);
  const initialShadowTier = lowEnd ? 'LOW' : (isMobile ? 'MEDIUM' : 'HIGH');
  const halfFloatFBO = !isIOS && webgl2 && !lowEnd;
  const recommendedTier = lowEnd ? 'LOW' : (isMobile ? 'MEDIUM' : 'HIGH');
  const reasons = [];
  if (isIOS) reasons.push('ios-safari-webkit');
  if (!webgl2) reasons.push('webgl1');
  if (lowEnd) reasons.push('low-end-mobile');
  return Object.freeze({
    isIOS: isIOS, isAndroid: isAndroid, isSafari: isSafari, isMobile: isMobile, lowEnd: lowEnd, webgl2: webgl2,
    maxTouchPoints: touch, hardwareConcurrency: cores, deviceMemory: mem,
    devicePixelRatio: isFiniteNum(e.devicePixelRatio) ? e.devicePixelRatio : 1,
    pixelRatioCap: pixelRatioCap, initialShadowTier: initialShadowTier, initialShadowMapSize: SHADOW_TIERS[initialShadowTier].shadowMapSize,
    halfFloatFBO: halfFloatFBO, postPath: halfFloatFBO ? 'halffloat-fbo' : 'direct-acES', recommendedTier: recommendedTier,
    reasons: Object.freeze(reasons),
  });
}

export function createRenderSafetyGuard(THREE, renderer, opts) {
  requireTHREE(THREE, [], ['RGBAFormat', 'LinearFilter', 'HalfFloatType', 'PCFSoftShadowMap'], 'createRenderSafetyGuard');
  const o = opts || {};
  const env = isPlainObject(o.env) ? o.env : {};
  let webgl2 = env.webgl2 === undefined ? true : !!env.webgl2;
  if (renderer && renderer.capabilities && renderer.capabilities.isWebGL2 !== undefined) webgl2 = !!renderer.capabilities.isWebGL2;
  let extHalf = true;
  if (renderer && renderer.extensions && typeof renderer.extensions.has === 'function') {
    try { extHalf = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'); } catch (e) { extHalf = false; }
  } else if (env.halfFloatExt !== undefined) extHalf = !!env.halfFloatExt;
  const profile = detectDeviceProfile(Object.assign({}, env, { webgl2: webgl2 }));
  const bypassReasons = [];
  if (profile.isIOS) bypassReasons.push('ios-safari');
  if (!webgl2) bypassReasons.push('webgl1');
  if (!extHalf) bypassReasons.push('no-half-float-ext');
  if (o.forceBypass) bypassReasons.push('forced');
  const allowHalfFloatFBO = bypassReasons.length === 0 && o.allowHalfFloatFBO !== false;
  const maxPixelRatio = isFiniteNum(o.maxPixelRatio) && o.maxPixelRatio > 0 ? Math.min(profile.pixelRatioCap, o.maxPixelRatio) : profile.pixelRatioCap;
  let baseDpr = 1, currentPixelRatio = 1, lastSize = { w: 0, h: 0 }, dprCalls = 0;
  let disposed = false;

  function applyPixelRatio(dpr, w, h, factor) {
    if (disposed) return null;
    baseDpr = isFiniteNum(dpr) && dpr > 0 ? dpr : 1;
    const f = isFiniteNum(factor) && factor > 0 ? factor : 1;
    currentPixelRatio = clamp(Math.min(baseDpr, maxPixelRatio) * f, 0.5, maxPixelRatio);
    if (renderer && typeof renderer.setPixelRatio === 'function') renderer.setPixelRatio(currentPixelRatio);
    if (isFiniteNum(w) && isFiniteNum(h) && w > 0 && h > 0) {
      lastSize = { w: w, h: h };
      if (renderer && typeof renderer.setSize === 'function') renderer.setSize(w, h, false);
    }
    dprCalls += 1;
    return currentPixelRatio;
  }
  function configureShadowRenderer() {
    if (!renderer || !renderer.shadowMap) return null;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    return renderer.shadowMap.type;
  }
  function createHalfFloatTarget(w, h) {
    if (!allowHalfFloatFBO || disposed) return null;
    const ww = isFiniteNum(w) && w > 0 ? Math.floor(w) : 1, hh = isFiniteNum(h) && h > 0 ? Math.floor(h) : 1;
    return new THREE.WebGLRenderTarget(ww, hh, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat,
      type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false,
    });
  }
  function getInfo() {
    return Object.freeze({
      isIOS: profile.isIOS, isSafari: profile.isSafari, isMobile: profile.isMobile, lowEnd: profile.lowEnd, webgl2: webgl2,
      extHalfFloat: extHalf, allowHalfFloatFBO: allowHalfFloatFBO, halfFloatBypassed: !allowHalfFloatFBO,
      bypassReasons: Object.freeze(bypassReasons.slice()), postPath: allowHalfFloatFBO ? 'halffloat-fbo' : 'direct-acES',
      maxPixelRatio: maxPixelRatio, baseDpr: baseDpr, pixelRatio: currentPixelRatio, initialShadowTier: profile.initialShadowTier,
      initialShadowMapSize: profile.initialShadowMapSize, recommendedTier: profile.recommendedTier, lastSize: Object.freeze({ w: lastSize.w, h: lastSize.h }),
      dprCalls: dprCalls, profile: profile,
    });
  }
  return {
    kind: 'render_safety_guard', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    profile: profile, allowHalfFloatFBO: allowHalfFloatFBO,
    applyPixelRatio: applyPixelRatio, resize: applyPixelRatio, configureShadowRenderer: configureShadowRenderer,
    createHalfFloatTarget: createHalfFloatTarget, getInfo: getInfo,
    dispose() { disposed = true; return Object.freeze({ disposed: true }); },
    isDisposed() { return disposed; },
  };
}

/* ── ACES 색보정 패스 (HalfFloat FBO · iOS 자동 우회) ── */
export const POST_GRADE_SHADER = Object.freeze({
  vertex: `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`,
  fragment: `varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uExposure;
uniform float uVignette;
vec3 dcACES( vec3 x ) {
  const float a = 2.51; const float b = 0.03; const float c = 2.43; const float d = 0.59; const float e = 0.14;
  return clamp( ( x * ( a * x + b ) ) / ( x * ( c * x + d ) + e ), 0.0, 1.0 );
}
vec3 dcLinearToSRGB( vec3 c ) {
  return mix( pow( c, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) );
}
void main() {
  vec3 hdr = texture2D( tDiffuse, vUv ).rgb;
  vec3 mapped = dcACES( hdr * uExposure );
  float vig = 1.0 - smoothstep( 0.35, 0.85, length( vUv - 0.5 ) ) * uVignette * 0.55;
  mapped *= vig;
  gl_FragColor = vec4( dcLinearToSRGB( mapped ), 1.0 );
}`,
});

export function createPostGradePass(THREE, renderer, scene, camera, opts) {
  requireTHREE(THREE, ['WebGLRenderTarget', 'ShaderMaterial', 'PlaneGeometry', 'OrthographicCamera', 'Scene', 'Mesh'], ['HalfFloatType', 'LinearFilter', 'RGBAFormat', 'ACESFilmicToneMapping', 'NoToneMapping'], 'createPostGradePass');
  if (!renderer || typeof renderer.render !== 'function') throw new TypeError('createPostGradePass: WebGLRenderer 가 필요합니다');
  const label = 'createPostGradePass';
  const o = opts || {};
  const guard = o.guard || null;
  const width = isFiniteNum(o.width) && o.width > 0 ? Math.floor(o.width) : 1;
  const height = isFiniteNum(o.height) && o.height > 0 ? Math.floor(o.height) : 1;
  const exposure = isFiniteNum(o.exposure) ? clamp(o.exposure, 0.05, 8) : 1.0;
  const vignette = isFiniteNum(o.vignette) ? clamp(o.vignette, 0, 1) : 0.28;
  const allowed = guard ? guard.allowHalfFloatFBO === true : (o.enabled === true);
  const enabled = allowed && o.forceBypass !== true && o.enabled !== false;
  const bypassReasons = enabled ? [] : (guard && guard.getInfo ? guard.getInfo().bypassReasons.slice() : (o.forceBypass === true ? ['forced'] : ['disabled']));
  let rt = null, quadScene = null, quadCam = null, quadMesh = null, material = null, quadGeo = null;
  let renders = 0, composited = 0, disposed = false, disposeReport = null;
  let lastPath = '';
  if (enabled) {
    rt = guard && typeof guard.createHalfFloatTarget === 'function' ? guard.createHalfFloatTarget(width, height) : new THREE.WebGLRenderTarget(width, height, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false });
    if (!rt) throw new Error(label + ': HalfFloat 렌더 타깃 생성 실패');
    rt.texture.name = 'dc48_postGradeRT';
    material = new THREE.ShaderMaterial({
      name: 'dc48_postGradeMat', uniforms: { tDiffuse: { value: rt.texture }, uExposure: { value: exposure }, uVignette: { value: vignette } },
      vertexShader: POST_GRADE_SHADER.vertex, fragmentShader: POST_GRADE_SHADER.fragment,
      depthTest: false, depthWrite: false, toneMapped: false, fog: false,
    });
    quadGeo = new THREE.PlaneGeometry(2, 2);
    quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quadScene = new THREE.Scene();
    quadMesh = new THREE.Mesh(quadGeo, material);
    quadMesh.frustumCulled = false;
    quadScene.add(quadMesh);
    renderer.toneMapping = THREE.NoToneMapping;
    if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.LinearEncoding;
    lastPath = 'halffloat-fbo';
  } else {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMappingExposure = exposure;
    lastPath = 'direct-acES';
  }
  const handle = {
    kind: 'post_grade_pass', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    enabled: enabled, renderTarget: rt, path: lastPath, bypassReasons: Object.freeze(bypassReasons),
    render() {
      if (disposed) return false;
      renders += 1;
      if (!enabled) { renderer.render(scene, camera); return true; }
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      composited += 1;
      renderer.render(quadScene, quadCam);
      return true;
    },
    composite() {
      if (disposed) return false;
      if (!enabled) return false;
      renderer.setRenderTarget(null);
      composited += 1;
      renderer.render(quadScene, quadCam);
      return true;
    },
    setSize(w, h) {
      if (disposed || !isFiniteNum(w) || !isFiniteNum(h) || w <= 0 || h <= 0) return false;
      if (rt) rt.setSize(Math.floor(w), Math.floor(h));
      return true;
    },
    setExposure(e) {
      if (!isFiniteNum(e)) return false;
      const v = clamp(e, 0.05, 8);
      if (enabled && material) material.uniforms.uExposure.value = v;
      else renderer.toneMappingExposure = v;
      return true;
    },
    setVignette(v) {
      if (!isFiniteNum(v)) return false;
      if (enabled && material) material.uniforms.uVignette.value = clamp(v, 0, 1);
      return true;
    },
    getStats() {
      if (disposed) return null;
      return Object.freeze({
        enabled: enabled, path: lastPath, bypassReasons: Object.freeze(bypassReasons.slice()), renders: renders, composited: composited,
        rtSize: rt ? Object.freeze({ w: rt.width, h: rt.height }) : null, rtType: rt ? rt.texture.type : null,
        exposure: enabled && material ? material.uniforms.uExposure.value : renderer.toneMappingExposure, vignette: enabled && material ? material.uniforms.uVignette.value : 0,
        rendererToneMapping: renderer.toneMapping, rendererOutputEncoding: 'outputEncoding' in renderer ? renderer.outputEncoding : null,
      });
    },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      if (rt) rt.dispose();
      if (quadGeo) quadGeo.dispose();
      if (material) material.dispose();
      if (quadScene) quadScene.clear();
      disposeReport = Object.freeze({ disposed: true, disposedRenderTargets: rt ? 1 : 0, renders: renders });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  return handle;
}

/* ── 프레임 타임 p95 기반 동적 품질 가드 ── */
export const RENDER_TIER_IDS = Object.freeze(['HIGH', 'MEDIUM', 'LOW', 'MINIMAL']);
export const RENDER_TIER_BUDGETS = Object.freeze({
  HIGH: Object.freeze({ tier: 'HIGH', shadowTier: 'HIGH', shadowMapSize: 2048, particleDensity: 1.0, pixelRatioCap: 2.0 }),
  MEDIUM: Object.freeze({ tier: 'MEDIUM', shadowTier: 'MEDIUM', shadowMapSize: 1024, particleDensity: 0.70, pixelRatioCap: 1.5 }),
  LOW: Object.freeze({ tier: 'LOW', shadowTier: 'LOW', shadowMapSize: 512, particleDensity: 0.45, pixelRatioCap: 1.25 }),
  MINIMAL: Object.freeze({ tier: 'MINIMAL', shadowTier: 'CONTACT_ONLY', shadowMapSize: 0, particleDensity: 0.25, pixelRatioCap: 1.0 }),
});
export const FRAME_GUARD_DEFAULTS = Object.freeze({
  initialTier: 'HIGH', windowSize: 90, warmupFrames: 24, p95BudgetMs: 19.5, recoverP95Ms: 13.8,
  downgradeSustainMs: 900, upgradeSustainMs: 4000, cooldownMs: 6000, maxFrameMs: 250,
  dpr: 1, width: 0, height: 0, applyPixelRatio: true,
});
export const FRAME_GUARD_LIMITS = Object.freeze({
  windowSize: Object.freeze([8, 480]), warmupFrames: Object.freeze([0, 480]),
  p95BudgetMs: Object.freeze([4, 100]), recoverP95Ms: Object.freeze([2, 100]),
  downgradeSustainMs: Object.freeze([0, 120000]), upgradeSustainMs: Object.freeze([0, 120000]), cooldownMs: Object.freeze([0, 120000]),
  maxFrameMs: Object.freeze([10, 5000]),
});
const FRAME_GUARD_ALLOWED = { initialTier: 1, windowSize: 1, warmupFrames: 1, p95BudgetMs: 1, recoverP95Ms: 1, downgradeSustainMs: 1, upgradeSustainMs: 1, cooldownMs: 1, maxFrameMs: 1, dpr: 1, width: 1, height: 1, applyPixelRatio: 1, shadowSystem: 1, contactShadow: 1, guard: 1, profile: 1, onTierChange: 1, particleSystem: 1 };

/** 정렬된 오름차순 배열/일반 배열에서 백분위(0..1) 반환 */
export function percentile(samples, p) {
  const n = samples.length;
  if (n === 0) return 0;
  const sorted = Array.prototype.slice.call(samples).sort((a, b) => a - b);
  const k = clamp(p, 0, 1);
  const idx = k <= 0 ? 0 : Math.min(n - 1, Math.ceil(k * n) - 1);
  return sorted[idx];
}
export function percentile95(samples) { return percentile(samples, 0.95); }

export function createFrameGuard(THREE, opts) {
  const label = 'createFrameGuard';
  const o = checkKeys(opts, FRAME_GUARD_ALLOWED, label);
  const D = FRAME_GUARD_DEFAULTS, L = FRAME_GUARD_LIMITS;
  let initialTier = D.initialTier;
  const profile = o.profile || null;
  if (o.initialTier !== undefined) {
    if (RENDER_TIER_IDS.indexOf(o.initialTier) < 0) throw new RangeError(label + ': 알 수 없는 initialTier — ' + String(o.initialTier));
    initialTier = o.initialTier;
  } else if (profile && profile.recommendedTier && RENDER_TIER_IDS.indexOf(profile.recommendedTier) >= 0) {
    initialTier = profile.recommendedTier;
  }
  const windowSize = intOpt(o, 'windowSize', { def: D.windowSize, min: L.windowSize[0], max: L.windowSize[1] }, label);
  const warmupFrames = intOpt(o, 'warmupFrames', { def: Math.min(D.warmupFrames, windowSize), min: L.warmupFrames[0], max: L.warmupFrames[1] }, label);
  if (warmupFrames > windowSize) throw new RangeError(label + ': warmupFrames 는 windowSize 이하여야 합니다');
  const p95BudgetMs = numOpt(o, 'p95BudgetMs', { def: D.p95BudgetMs, min: L.p95BudgetMs[0], max: L.p95BudgetMs[1] }, label);
  const recoverP95Ms = numOpt(o, 'recoverP95Ms', { def: D.recoverP95Ms, min: L.recoverP95Ms[0], max: L.recoverP95Ms[1] }, label);
  if (!(recoverP95Ms < p95BudgetMs)) throw new RangeError(label + ': recoverP95Ms 는 p95BudgetMs 보다 작아야 합니다 (히스테리시스)');
  const downgradeSustainMs = numOpt(o, 'downgradeSustainMs', { def: D.downgradeSustainMs, min: L.downgradeSustainMs[0], max: L.downgradeSustainMs[1] }, label);
  const upgradeSustainMs = numOpt(o, 'upgradeSustainMs', { def: D.upgradeSustainMs, min: L.upgradeSustainMs[0], max: L.upgradeSustainMs[1] }, label);
  const cooldownMs = numOpt(o, 'cooldownMs', { def: D.cooldownMs, min: L.cooldownMs[0], max: L.cooldownMs[1] }, label);
  const maxFrameMs = numOpt(o, 'maxFrameMs', { def: D.maxFrameMs, min: L.maxFrameMs[0], max: L.maxFrameMs[1] }, label);
  const dpr = isFiniteNum(o.dpr) && o.dpr > 0 ? o.dpr : D.dpr;
  const width = isFiniteNum(o.width) && o.width > 0 ? o.width : 0;
  const height = isFiniteNum(o.height) && o.height > 0 ? o.height : 0;
  const applyPixel = o.applyPixelRatio !== false;
  const shadowSystem = o.shadowSystem || null;
  const contactShadow = o.contactShadow || null;
  const guard = o.guard || null;
  const particleSystem = o.particleSystem || null;
  const onTierChange = typeof o.onTierChange === 'function' ? o.onTierChange : null;

  const buf = new Float64Array(windowSize);
  let bufCount = 0, bufHead = 0, bufSum = 0;
  const scratch = new Float64Array(windowSize);
  let tierIndex = RENDER_TIER_IDS.indexOf(initialTier);
  let frames = 0, changes = 0, belowMs = 0, aboveMs = 0, sinceChangeMs = 0;
  let callbackErrors = 0, shadowErrors = 0;
  let lastP95 = 0, lastP50 = 0;
  let disposed = false, disposeReport = null;
  const transitions = [];

  function snapshotPercentiles() {
    const n = bufCount;
    if (n === 0) { lastP50 = 0; lastP95 = 0; return; }
    const arr = scratch.subarray(0, n);
    for (let i = 0; i < n; i += 1) arr[i] = buf[i];
    arr.sort();
    lastP50 = arr[Math.min(n - 1, Math.max(0, Math.ceil(0.5 * n) - 1))];
    lastP95 = arr[Math.min(n - 1, Math.max(0, Math.ceil(0.95 * n) - 1))];
  }
  function applyTier(nextIndex, reason) {
    const prev = RENDER_TIER_IDS[tierIndex];
    tierIndex = nextIndex;
    const tier = RENDER_TIER_IDS[tierIndex];
    const budget = RENDER_TIER_BUDGETS[tier];
    changes += 1; sinceChangeMs = 0; belowMs = 0; aboveMs = 0;
    if (shadowSystem && typeof shadowSystem.setTier === 'function') {
      try { shadowSystem.setTier(budget.shadowTier, 'frame-guard:' + reason); } catch (e) { shadowErrors += 1; }
    }
    if (contactShadow && typeof contactShadow.setFallbackMode === 'function') {
      try { contactShadow.setFallbackMode(budget.shadowTier === 'CONTACT_ONLY'); } catch (e) { shadowErrors += 1; }
    }
    if (particleSystem && typeof particleSystem.setDensity === 'function') {
      try { particleSystem.setDensity(budget.particleDensity); } catch (e) { callbackErrors += 1; }
    }
    if (guard && applyPixel && typeof guard.applyPixelRatio === 'function') {
      const factor = budget.pixelRatioCap / Math.max(0.01, guard.getInfo ? guard.getInfo().maxPixelRatio : 2.0);
      try { guard.applyPixelRatio(dpr, width, height, factor); } catch (e) { callbackErrors += 1; }
    }
    transitions.push(Object.freeze({ from: prev, to: tier, reason: reason, frame: frames, p95Ms: +lastP95.toFixed(3) }));
    if (transitions.length > 24) transitions.shift();
    if (onTierChange) {
      try { onTierChange(budget, prev, reason); } catch (e) { callbackErrors += 1; }
    }
    return budget;
  }
  const handle = {
    kind: 'frame_guard', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    update(frameMs) {
      if (disposed) return null;
      if (!isFiniteNum(frameMs) || frameMs <= 0) return RENDER_TIER_IDS[tierIndex];
      const ms = Math.min(frameMs, maxFrameMs);
      if (bufCount < windowSize) { buf[bufCount] = ms; bufCount += 1; bufSum += ms; }
      else { bufSum -= buf[bufHead]; buf[bufHead] = ms; bufSum += ms; bufHead = (bufHead + 1) % windowSize; }
      frames += 1; sinceChangeMs += ms;
      if (bufCount >= Math.max(1, warmupFrames)) {
        snapshotPercentiles();
        if (lastP95 > p95BudgetMs) { belowMs += ms; aboveMs = 0; }
        else if (lastP95 < recoverP95Ms) { aboveMs += ms; belowMs = 0; }
        else { belowMs = 0; aboveMs = 0; }
        if (belowMs >= downgradeSustainMs && tierIndex < RENDER_TIER_IDS.length - 1) {
          applyTier(tierIndex + 1, 'downgrade-p95');
        } else if (tierIndex > 0 && aboveMs >= upgradeSustainMs && sinceChangeMs >= cooldownMs) {
          applyTier(tierIndex - 1, 'upgrade-p95');
        }
      }
      return RENDER_TIER_IDS[tierIndex];
    },
    setTier(tier, reason) {
      if (disposed) return null;
      const idx = RENDER_TIER_IDS.indexOf(tier);
      if (idx < 0) throw new RangeError('setTier: 알 수 없는 tier — ' + String(tier));
      if (idx === tierIndex) return RENDER_TIER_BUDGETS[tier];
      return applyTier(idx, reason || 'manual');
    },
    getTier() { return disposed ? null : RENDER_TIER_IDS[tierIndex]; },
    getBudget() { return disposed ? null : RENDER_TIER_BUDGETS[RENDER_TIER_IDS[tierIndex]]; },
    getP95() { return lastP95; },
    getStats() {
      if (disposed) return null;
      const tier = RENDER_TIER_IDS[tierIndex];
      const budget = RENDER_TIER_BUDGETS[tier];
      return Object.freeze({
        tier: tier, tierIndex: tierIndex, p95Ms: +lastP95.toFixed(3), p50Ms: +lastP50.toFixed(3), avgMs: bufCount > 0 ? +(bufSum / bufCount).toFixed(3) : 0,
        frames: frames, samples: bufCount, changes: changes, sinceChangeMs: +sinceChangeMs.toFixed(1), belowMs: +belowMs.toFixed(1), aboveMs: +aboveMs.toFixed(1),
        shadowTier: budget.shadowTier, shadowMapSize: budget.shadowMapSize, particleDensity: budget.particleDensity, pixelRatioCap: budget.pixelRatioCap,
        callbackErrors: callbackErrors, shadowErrors: shadowErrors, transitions: transitions.slice(),
      });
    },
    reset() {
      if (disposed) return null;
      bufCount = 0; bufHead = 0; bufSum = 0; frames = 0; changes = 0; belowMs = 0; aboveMs = 0; sinceChangeMs = 0; lastP95 = 0; lastP50 = 0;
      transitions.length = 0;
      tierIndex = RENDER_TIER_IDS.indexOf(initialTier);
      return RENDER_TIER_IDS[tierIndex];
    },
    dispose() {
      if (disposed) return disposeReport;
      disposed = true;
      disposeReport = Object.freeze({ disposed: true, tier: RENDER_TIER_IDS[tierIndex], frames: frames, changes: changes });
      return disposeReport;
    },
    isDisposed() { return disposed; },
  };
  // 초기 티어 예산을 연결된 시스템에 반영
  const initialBudget = RENDER_TIER_BUDGETS[RENDER_TIER_IDS[tierIndex]];
  if (shadowSystem && typeof shadowSystem.setTier === 'function') { try { shadowSystem.setTier(initialBudget.shadowTier, 'frame-guard:init'); } catch (e) { shadowErrors += 1; } }
  if (contactShadow && typeof contactShadow.setFallbackMode === 'function') { try { contactShadow.setFallbackMode(initialBudget.shadowTier === 'CONTACT_ONLY'); } catch (e) { shadowErrors += 1; } }
  if (guard && applyPixel && typeof guard.applyPixelRatio === 'function') {
    const initFactor = initialBudget.pixelRatioCap / Math.max(0.01, guard.getInfo ? guard.getInfo().maxPixelRatio : 2.0);
    try { guard.applyPixelRatio(dpr, width, height, initFactor); } catch (e) { callbackErrors += 1; }
  }
  return handle;
}

export default {
  MODULE_ID, MODULE_VERSION,
  ATMOSPHERE_ZONE_IDS, ATMOSPHERE_PRESETS, ATMOSPHERE_CHANNEL_KEYS,
  isAtmosphereZone, getAtmospherePreset, presetToChannels, getAtmosphereChannels, cloneChannels, blendChannels,
  sunDirectionFromAngles, channelsSunDirection, SKY_DOME_DEFAULTS, SKY_DOME_RANGES, SKY_SHADER, normalizeSkyDomeOptions, createSkyDome,
  createAtmosphereController, applyAtmospherePreset,
  RIM_DEFAULTS, RIM_RANGES, RIM_FRAGMENT_PARS, RIM_FRAGMENT_PATCH, normalizeRimOptions, createRimUniforms, patchRimLightMaterial,
  WIND_DEFAULTS, WIND_RANGES, GPU_WIND_VERTEX_PARS, GPU_WIND_VERTEX_PATCH, normalizeWindOptions, createLeafWindUniforms,
  patchLeafWindMaterial, computeTightBounds, createInstancedFoliageField, adoptLeafInstancedMesh, generateLeafInstances, benchmarkLeafWind,
  SHADOW_TIERS, SHADOW_TIER_IDS, SHADOW_DEFAULTS, SHADOW_RANGES, selectInitialShadowTier, createSunShadowSystem,
  CONTACT_SHADOW_DEFAULTS, CONTACT_SHADOW_RANGES, CONTACT_SHADOW_SHADER, createContactShadowSystem,
  detectDeviceProfile, createRenderSafetyGuard, POST_GRADE_SHADER, createPostGradePass,
  RENDER_TIER_IDS, RENDER_TIER_BUDGETS, FRAME_GUARD_DEFAULTS, FRAME_GUARD_LIMITS, percentile, percentile95, createFrameGuard,
};
