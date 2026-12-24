/* darkchoco_astra_gpu_passes_v92.js — ASTRA GPU 화질 패스 4종 《다크 솔트》 본편 실배선 어댑터
 * ════════════════════════════════════════════════════════════════════════════
 * 대상 모듈(main 병합분 · 셰이더/GLSL 계약 모듈):
 *   1) astra_ao_webgl_v1.mjs               — 접촉 음영(AO) 저해상도 생성 + 깊이 인지 업샘플(GLSL)
 *   2) astra_ssr_webgl_v1.mjs              — 웅덩이·석판 반사(SSR) RGBA32F 후보 버퍼
 *   3) astra_volume_webgl_v1.mjs           — 성소·던전 볼류메트릭 산란/투과(GLSL)
 *   4) astra_periodic_material_webgl_v1.mjs — 바닥 타일 반복 티 제거 주기 머티리얼(GLSL 주입)
 *
 * 배선 방식(실제 렌더 루프 연동):
 *   · dungeon3d.js 의 drawFrame() 맨 앞에서 prepare(scene, camera, theme) 를 호출한다.
 *     ① 반투명·스프라이트·셰이더 전용 메시를 잠시 숨기고 MeshNormalMaterial 로 반해상도
 *        G-buffer(색=뷰공간 노멀, 깊이 텍스처=하드웨어 depth)를 한 번 그린다.
 *     ② 그 G-buffer 를 입력으로 AO(저해상도 RGBA8) · Volume(저해상도 RGBA8) · SSR(저해상도 RGBA32F)를
 *        각각 실제 GLSL 모듈 그대로 컴파일/실행한다.
 *     ③ EffectComposer 의 RenderPass 바로 뒤에 insert 된 합성 패스가 tDiffuse(선형 HDR 씬 컬러)를
 *        AO_UPSAMPLE_GLSL · VOLUME_UPSAMPLE_GLSL 로 깊이 인지 업샘플해 적용하고, SSR 후보 UV 로
 *        tDiffuse 를 샘플해 반사를 가산한다. (톤매핑·블룸 앞 단계 — 최종 화면 가산이 아니다)
 *   · 주기 머티리얼은 던전 바닥 MeshStandardMaterial 의 onBeforeCompile 을 체이닝해
 *        diffuseColor(선형 알베도)에만 주입한다(기존 후크·캐시키 보존, dispose 시 원복).
 *
 * 아트 디렉션 / 안전 범위:
 *   · 던전 테마(crypt/corridor/abyss)에서만 활성화한다. 마을(village)·필드(field)는 기존 따뜻한 톤 유지(무개입).
 *   · 기본 OFF(opt-in) — PC(WebGL2 · highp · EXT_color_buffer_float · 비모바일 · 저사양 아님)라도
 *     ?astra_gpu=1 을 명시해야만 활성화한다(실제 브라우저/GPU 미측정 기본 ON 보류 · DOT #8018297242).
 *     ?astra_gpu=1 은 저사양 점검을 강제 시도하고, ?astra_gpu=0 은 명시적 비활성이다(모바일·iOS 는 ?astra_gpu=1 여도 항상 OFF).
 *   · 어떤 단계든 예외/미지원/컨텍스트 손실/메모리 압박이면 즉시 비활성화하고 기존 경로만으로 그린다.
 *   · FBO·텍스처·셰이더·지오메트리·프로시저럴 머티리얼은 dispose()/onContextLost() 에서 전부 해제한다.
 * ════════════════════════════════════════════════════════════════════════════ */

import { AO_VERTEX, AO_FRAGMENT, AO_TIERS, AO_UPSAMPLE_GLSL } from './astra_ao_webgl_v1.mjs';
import { SSR_FRAGMENT, SSR_TIERS } from './astra_ssr_webgl_v1.mjs';
import { VOLUME_FRAGMENT, VOLUME_TIERS, VOLUME_UPSAMPLE_GLSL } from './astra_volume_webgl_v1.mjs';
import { PERIODIC_MATERIAL_GLSL, MATERIAL_TIERS } from './astra_periodic_material_webgl_v1.mjs';

export const ASTRA_GPU_PASSES_ID = 'darkchoco_astra_gpu_passes_v92';
export const ASTRA_GPU_PASSES_VERSION = '92.0.0';

/** GPU 패스를 켜는 테마 — 차갑고 묵직한 다크 판타지 던전 3종만. 마을·필드는 기존 톤 유지(무개입). */
export const ASTRA_GPU_DUNGEON_THEMES = Object.freeze(['crypt', 'corridor', 'abyss']);

/**
 * 던전 프리셋.
 *  - AO: 접촉 음영은 은은하게(지면·벽 틈새를 살짝 조인다). 발광(불꽃·램프)은 합성에서 보호한다.
 *  - VOLUME: 차가운 푸른 안개 산란 + 플레이어 횃불 주변의 호박색 산란. 기존 FogExp2 를 대체하지 않고 약하게만 가산.
 *  - SSR: 젖은 석판·웅덩이의 약한 반사. 후보(UV·신뢰도)만 사용하고 실패/저신뢰는 기존 환경 반사 유지.
 *  - MATERIAL: 바닥 스플랫 월드좌표 uv(0.25배) × 8셀 · 2옥타브 · amount 0.14 (PC 계약 상한 32셀/0.2 이내).
 */
export const ASTRA_GPU_DUNGEON_PRESET = Object.freeze({
  theme: 'dungeon',
  gbScale: 0.5,          // G-buffer 는 드로잉버퍼의 1/2 해상도(비용 억제 · 깊이 인지 업샘플로 복원)
  gbMaxPixels: 1048576,  // G-buffer 상한(1024²) — 4K 에서도 선형 비용 유지
  lowScale: 0.5,         // AO/Volume/SSR 저해상도는 G-buffer 의 1/2
  ao: Object.freeze({ radius: 1.7, bias: 0.06, strength: 0.55, pixelRadius: 8, compositeStrength: 0.55 }),
  volume: Object.freeze({
    maxDistance: 24, extinction: 0.014,
    ambientSource: Object.freeze([0.045, 0.062, 0.100]),
    lightSource: Object.freeze([0.120, 0.078, 0.035]),
    lightRadius: 8.5, strength: 1.0,
  }),
  ssr: Object.freeze({
    step: 0.35, thickness: 0.55, surfaceJump: 0.38, maxDistance: 7, originBias: 0.04,
    strength: 0.17,
  }),
  periodic: Object.freeze({
    uvScale: 0.25, cellsX: 8, cellsY: 8, seed: 23456789, amount: 0.14,
    pcOctaves: MATERIAL_TIERS.pc.octaves, mobileOctaves: MATERIAL_TIERS.mobile.octaves,
  }),
});

const DUNGEON_SET = new Set(ASTRA_GPU_DUNGEON_THEMES);
const SUSPEND_FRAMES = 300;
const MAX_FAILURES = 3;
const MEMORY_HIGH = 0.92;
const MEMORY_LOW = 0.85;
const MEMORY_CHECK_INTERVAL = 60;

/** preview 표시 — SSR 재질/거칠기 마스크·AO 간접광 분리·Volume fog 대체 등 P1 계약은 아직 preview 수준. */
export const ASTRA_GPU_PASSES_PREVIEW = true;

/** 어댑터가 소유한 GPU 객체의 정확히 한 번 해제 보장(rollback·releaseResources 공용). */
const DISPOSED_ONCE = new WeakSet();
function disposeOnce(o) {
  if (!o || typeof o.dispose !== 'function') return;
  if (DISPOSED_ONCE.has(o)) return;
  DISPOSED_ONCE.add(o);
  try { o.dispose(); } catch (e) { /* noop */ }
}

/** 주기 머티리얼 소유 record — WeakMap(재질당 1개)로 분리하고 userData 에는 직렬화 가능한 진단만 남긴다. */
const PERIODIC_RECORDS = new WeakMap();
let PERIODIC_TOKEN_SEQ = 0;

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const V3 = (arr) => (Array.isArray(arr) && arr.length >= 3 ? arr : [0, 0, 0]);

/** ?astra_gpu=0/1 · ?astra_gb=0.25~1 쿼리 파싱 — 기본 OFF(opt-in), ?astra_gpu=1 명시 시에만 활성. (파싱 실패 시에도 기본 OFF) */
export function parseAstraGpuFlags(search) {
  const out = { enabled: false, forced: false, gbScale: null, explicitOff: false };
  try {
    const s = typeof search === 'string' ? search : (typeof location !== 'undefined' && location.search ? location.search : '');
    const q = new URLSearchParams(s);
    const v = q.get('astra_gpu');
    if (v === '0' || v === 'off' || v === 'false') { out.enabled = false; out.explicitOff = true; }
    else if (v === '1' || v === 'on' || v === 'true') { out.enabled = true; out.forced = true; }
    const gb = Number(q.get('astra_gb'));
    if (Number.isFinite(gb) && gb >= 0.25 && gb <= 1.0) out.gbScale = gb;
  } catch (e) { /* URLSearchParams 없는 환경 — 기본값 */ }
  return out;
}

/** 합성 프래그먼트(실제 AO/VOLUME 업샘플 헬퍼 + SSR 후보 합성). GLSL ES 3.00. */
export const ASTRA_GPU_COMPOSITE_FRAGMENT = `
precision highp float;
precision highp int;
uniform sampler2D tDiffuse;
uniform vec2 uScreenSize;
uniform vec2 uGBSize;
uniform sampler2D uLowSSR;
uniform float uAOStrength;
uniform float uVolumeStrength;
uniform float uSSRStrength;
in vec2 vUv;
out vec4 astraComposite;
` + AO_UPSAMPLE_GLSL + '\n' + VOLUME_UPSAMPLE_GLSL + `
void main(){
  vec4 base = texture(tDiffuse, vUv);
  vec3 col = max(base.rgb, vec3(0.0));
  ivec2 gbMax = ivec2(uGBSize) - ivec2(1);
  ivec2 gbp = clamp(ivec2(floor(gl_FragCoord.xy * (uGBSize / max(uScreenSize, vec2(1.0))))), ivec2(0), gbMax);
  if (uAOStrength > 0.0) {
    float ao = clamp(astraAOUpsample(gbp), 0.0, 1.0);
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float protect = 1.0 - smoothstep(0.55, 1.35, luma);
    float k = clamp(uAOStrength * protect, 0.0, 1.0) * (1.0 - ao);
    col *= (1.0 - k);
  }
  // 배경(하늘·클리어) 픽셀은 볼륨 산란을 적용하지 않는다(하늘돔·배경이 푸르게 뜨지 않도록 게이트).
  float depthCenter = texelFetch(uFullDepth, gbp, 0).r;
  if (uVolumeStrength > 0.0 && depthCenter < 0.999999) {
    vec4 vol = astraVolumeUpsample(gbp);
    vec3 scatter = clamp(vol.rgb * uVolumeStrength, vec3(0.0), vec3(1.0));
    float tm = mix(1.0, clamp(vol.a, 0.0, 1.0), clamp(uVolumeStrength, 0.0, 1.0));
    col = col * tm + scatter;
  }
  if (uSSRStrength > 0.0) {
    ivec2 lowSize = textureSize(uLowSSR, 0);
    ivec2 lp = clamp(ivec2(floor(vec2(gbp) * vec2(lowSize) / max(uGBSize, vec2(1.0)))), ivec2(0), lowSize - ivec2(1));
    vec4 s = texelFetch(uLowSSR, lp, 0);
    if (s.a > 0.5 && s.z > 0.0) {
      vec2 huv = clamp(s.xy, vec2(0.001), vec2(0.999));
      vec3 refl = max(texture(tDiffuse, huv).rgb, vec3(0.0));
      float rl = dot(refl, vec3(0.2126, 0.7152, 0.0722));
      col += refl * s.z * uSSRStrength * (1.0 - smoothstep(0.9, 1.8, rl));
    }
  }
  astraComposite = vec4(max(col, vec3(0.0)), base.a);
}
`;

/** 합성 정점(전체 화면 쿼드). AO_VERTEX 와 같은 클립공간 규약 + uv 전달. */
export const ASTRA_GPU_COMPOSITE_VERTEX = `
out vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** 폴백 복사 셰이더(GLSL1) — 합성 패스가 예외로 실패한 한 프레임에 readBuffer 를 writeBuffer 로 복사. */
const COPY_VERTEX = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const COPY_FRAGMENT = `
varying vec2 vUv;
uniform sampler2D tDiffuse;
void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }
`;

/** 저해상도 타깃 치수 계산(픽셀 상한 준수, 최소 1px). */
export function computeLowSize(fullW, fullH, scale, maxPixels) {
  const w0 = Math.max(1, Math.floor(Math.max(1, fullW) * scale));
  const h0 = Math.max(1, Math.floor(Math.max(1, fullH) * scale));
  let w = w0, h = h0;
  const maxPx = Math.max(1, Math.floor(maxPixels || 1));
  if (w * h > maxPx) {
    const f = Math.sqrt(maxPx / (w * h));
    w = Math.max(1, Math.floor(w * f));
    h = Math.max(1, Math.floor(h * f));
  }
  return { w: Math.min(w, Math.max(1, fullW)), h: Math.min(h, Math.max(1, fullH)) };
}

/** G-buffer 에 포함할 불투명 메시인가(반투명·스프라이트·셰이더 전용·깊이 미기록 제외). */
export function shouldIncludeInGBuffer(obj) {
  if (!obj || obj.visible === false) return false;
  if (obj.isSprite || obj.isPoints || obj.isLine || obj.isLineSegments) return false;
  if (!(obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh)) return false;
  if (obj.userData && obj.userData.astraNoGBuffer === true) return false;
  const m = obj.material;
  if (!m) return false;
  if (Array.isArray(m)) return false;
  if (m.transparent === true || m.depthWrite === false) return false;
  if (m.isShaderMaterial === true) return false; // 물·하늘돔·포탈 등 전용 셰이더는 G-buffer 에서 제외(보수적)
  if (m.visible === false) return false;
  return true;
}

/* ════════════════════════════════════════════════════════════════════════════
   주기 머티리얼 패치 — MeshStandardMaterial.onBeforeCompile 체이닝 + 원복
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * 바닥 재질에 ASTRA 주기 노이즈 알베도를 주입한다(기존 onBeforeCompile·customProgramCacheKey 보존).
 * @returns {{ok:boolean, reason?:string, record?:object}}
 */
export function patchAstraPeriodicMaterial(mat, opts) {
  const o = opts || {};
  if (!mat || typeof mat !== 'object' || mat.isMeshStandardMaterial !== true) return { ok: false, reason: 'not-standard-material' };
  // 설치 시점에 소유 확정(WeakMap + userData token) — 컴파일 전 연속 patch 2회도 두 번째를 거부한다.
  if (PERIODIC_RECORDS.has(mat)) return { ok: false, reason: 'already-patched' };
  if (mat.userData && mat.userData.astraPeriodicV92 && mat.userData.astraPeriodicV92.installed === true) return { ok: false, reason: 'already-patched' };
  if (mat.transparent === true) return { ok: false, reason: 'transparent' };
  // UV 계약: vSplatPosW(월드 xz)를 가진 던전 스플랫 바닥만 패치한다. 그 외(UV 미검증) 재질은 기존 그대로.
  // (실제 SplatIBL.createTerrainSplatMaterial 은 userData.dcSplat 에 API 객체를 넣는다 — truthy 로 판정)
  if (!(mat.userData && mat.userData.dcSplat)) return { ok: false, reason: 'no-uv-contract' };
  const P = Object.assign({}, ASTRA_GPU_DUNGEON_PRESET.periodic, o);
  const tier = o.octaves === 1 ? MATERIAL_TIERS.mobile : MATERIAL_TIERS.pc;
  const octaves = tier.octaves;
  const cellsX = clamp(Math.floor(P.cellsX), 1, tier.maxCells);
  const cellsY = clamp(Math.floor(P.cellsY), 1, tier.maxCells);
  const amount = clamp(P.amount, 0.0, tier.maxAmount);
  const seedU = (P.seed >>> 0);
  if (!(amount > 0)) return { ok: false, reason: 'amount-zero' };

  const token = 'astra92p' + (++PERIODIC_TOKEN_SEQ);
  const priorOnBeforeCompile = mat.onBeforeCompile;
  const hadOwnKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey');
  const priorKey = mat.customProgramCacheKey;
  const uvExpr = `(vSplatPosW.xz * ${(+P.uvScale).toFixed(4)})`;
  const injectTag = '#include <roughnessmap_fragment>';
  // userData 에는 직렬화 가능한 진단 값만 둔다(재질·함수·record 참조 금지 → r169 Material.clone() JSON 왕복 안전).
  const marker = { version: 92, token, installed: true, compiles: 0 };
  const record = {
    token, installed: true, patched: false, restored: false, mat,
    priorOnBeforeCompile, priorKey, hadOwnKey, onBefore: null, cacheKeyFn: null,
    compiles: 0, lastError: null, marker,
    cacheKeySuffix: `|astraPeriodic92|o${octaves}|c${cellsX}x${cellsY}|a${Math.round(amount * 1000)}|s${seedU}`,
  };
  const onBefore = function astraPeriodicOnBeforeCompile(shader, rendererArg) {
    try { if (typeof priorOnBeforeCompile === 'function') priorOnBeforeCompile.call(this, shader, rendererArg); } catch (e) { record.lastError = 'prior:' + String(e && e.message || e); }
    try {
      if (!shader || typeof shader.fragmentShader !== 'string') { record.lastError = 'no-fragment'; return; }
      let fs = shader.fragmentShader;
      if (fs.indexOf('ASTRA_PERIODIC_MATERIAL_V92') < 0) {
        if (fs.indexOf('vSplatPosW') < 0) { record.lastError = 'no-uv'; return; }
        if (fs.indexOf(injectTag) < 0) { record.lastError = 'no-inject-point'; return; }
        const decl = `\n#ifndef ASTRA_PERIODIC_MATERIAL_V92\n#define ASTRA_PERIODIC_MATERIAL_V92 1\n#define ASTRA_MATERIAL_OCTAVES ${octaves}\n${PERIODIC_MATERIAL_GLSL}\n#endif\n`;
        const inject = `\n{ // ASTRA periodic material v92 — 선형 알베도에만 주기 디테일 적용(알파·금속·러프니스·조명 불변)\n  vec2 astraMatUv = ${uvExpr};\n  diffuseColor.rgb = astraMaterialApplyAlbedo(diffuseColor.rgb, astraMatUv, uvec2(${cellsX}u, ${cellsY}u), ${seedU}u, ${amount.toFixed(4)});\n}\n`;
        fs = decl + fs.replace(injectTag, injectTag + inject);
        shader.fragmentShader = fs;
        record.compiles += 1; record.patched = true;
        try { marker.compiles = record.compiles; } catch (e) { /* noop */ }
      }
    } catch (e) { record.lastError = String(e && e.message || e); }
  };
  const cacheKeyFn = function astraPeriodicCacheKey() {
    let base = '';
    try { if (typeof priorKey === 'function') base = String(priorKey.call(this) || ''); } catch (e) { base = ''; }
    return base + record.cacheKeySuffix;
  };
  record.onBefore = onBefore;
  record.cacheKeyFn = cacheKeyFn;
  mat.onBeforeCompile = onBefore;
  mat.customProgramCacheKey = cacheKeyFn;
  mat.userData = mat.userData && typeof mat.userData === 'object' ? mat.userData : {};
  mat.userData.astraPeriodicV92 = marker;
  PERIODIC_RECORDS.set(mat, record);
  try { mat.needsUpdate = true; } catch (e) { /* noop */ }
  return { ok: true, record, token };
}

/** patchAstraPeriodicMaterial 이 심은 후크/캐시키/유니폼을 원상복구한다(외부 소유 변경은 존중). */
export function restoreAstraPeriodicMaterial(record) {
  if (!record || record.restored) return false;
  record.restored = true;
  const mat = record.mat;
  if (!mat) return false;
  // 현재 후크/캐시키가 우리 설치본일 때만 원복한다 — 외부에서 교체했으면 건드리지 않는다.
  try { if (mat.onBeforeCompile === record.onBefore) mat.onBeforeCompile = record.priorOnBeforeCompile; } catch (e) { /* noop */ }
  try {
    if (mat.customProgramCacheKey === record.cacheKeyFn) {
      if (record.hadOwnKey) mat.customProgramCacheKey = record.priorKey;
      else if (Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey')) delete mat.customProgramCacheKey;
    }
  } catch (e) { /* noop */ }
  try {
    const marker = mat.userData && mat.userData.astraPeriodicV92;
    if (marker && marker.token === record.token) delete mat.userData.astraPeriodicV92;
  } catch (e) { /* noop */ }
  try { if (PERIODIC_RECORDS.get(mat) === record) PERIODIC_RECORDS.delete(mat); } catch (e) { /* noop */ }
  try { mat.needsUpdate = true; } catch (e) { /* noop */ }
  return true;
}

/* ════════════════════════════════════════════════════════════════════════════
   메인 어댑터
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * @param {object} THREE  three.js 모듈
 * @param {object} renderer WebGLRenderer
 * @param {object} hooks  { getTheme, isMobile, isLowEnd, canUseComposer, getFloorMaterial, getWorldScale, getVolumeLight }
 * @param {object} opts   { search, gbScale, tiers, flags }
 */
export function createAstraGpuPasses(THREE, renderer, hooks, opts) {
  const H = hooks || {};
  const O = opts || {};
  const flags = O.flags || parseAstraGpuFlags(typeof O.search === 'string' ? O.search : undefined);
  const tiers = Object.assign({ ao: 'pc', ssr: 'pc', volume: 'pc', material: 'pc' }, O.tiers || {});
  const preset = ASTRA_GPU_DUNGEON_PRESET;
  const cfg = {
    gbScale: flags.gbScale != null ? flags.gbScale : (isFiniteNum(O.gbScale) ? O.gbScale : preset.gbScale),
    lowScale: isFiniteNum(O.lowScale) ? O.lowScale : preset.lowScale,
    gbMaxPixels: isFiniteNum(O.gbMaxPixels) ? O.gbMaxPixels : preset.gbMaxPixels,
  };

  let disposed = false;
  let contextLost = false;
  let permanentReason = null;   // 영구 비활성 사유(미지원 등)
  let suspendFrames = 0;        // 예외/메모리 압박 후 일시 휴지
  let failures = 0;
  let lastError = null;
  let memorySuspended = false;
  let memoryCheckTick = 0;
  let capsCachedReason;         // undefined=미검사 · null=지원 OK · string=미지원 사유 (매 프레임 gl 동기 조회 캐싱)
  let periodicRecord = null;
  let periodicMat = null;
  let periodicSkippedFor = null;
  let periodicSkipReason = null;
  let lastTheme = null;
  let activeNow = false;
  let passList = [];

  // GPU 자원(지연 생성)
  let res = null;               // { rtGB, rtAO, rtVolume, rtSSR, ... materials, quadScene, quadCam, quadMesh, copyScene, copyMat ... }
  let rtW = 0, rtH = 0;
  let gbW = 0, gbH = 0;
  let lowW = 0, lowH = 0;
  let ssrAvailable = false;
  let lowWNote = '';

  // 통계
  const stats = {
    frames: 0, activeFrames: 0, prepassRenders: 0, aoRenders: 0, volumeRenders: 0, ssrRenders: 0,
    compositeRenders: 0, compositeCopies: 0, fallbacks: 0, resizes: 0, suspendEvents: 0,
    periodicPatches: 0, periodicSkips: 0, contextLost: 0, contextRestored: 0,
  };
  const themeOf = () => { try { return H.getTheme ? H.getTheme() : null; } catch (e) { return null; } };
  // 훅이 없으면 데스크톱 가정. 그러나 훅 조회/호출이 던지면 '알 수 없음' → 모바일/저사양으로 분류해 fail-closed(DOT #8017595608 a).
  const isMobile = () => { try { return H.isMobile ? !!H.isMobile() : false; } catch (e) { return true; } };
  const isLowEnd = () => { try { return H.isLowEnd ? !!H.isLowEnd() : false; } catch (e) { return true; } };
  const canUseComposer = () => { try { return H.canUseComposer ? !!H.canUseComposer() : true; } catch (e) { return false; } };
  // canUseComposer 예외는 fail-closed(false) 이며, 주기 머티리얼도 같은 게이트를 따른다.
  const markError = (where, e) => { lastError = where + ':' + String(e && e.message || e); };

  /* 렌더타깃 상태 캡처/복구 — 어떤 경로든 원래 RT(face/mip 포함)로 되돌린다. */
  function captureRTState(rr) {
    let rt = null, face = 0, mip = 0;
    try { rt = rr && typeof rr.getRenderTarget === 'function' ? rr.getRenderTarget() : null; } catch (e) { rt = null; }
    try { face = rr && typeof rr.getActiveCubeFace === 'function' ? (rr.getActiveCubeFace() || 0) : 0; } catch (e) { face = 0; }
    try { mip = rr && typeof rr.getActiveMipmapLevel === 'function' ? (rr.getActiveMipmapLevel() || 0) : 0; } catch (e) { mip = 0; }
    return { rt: rt || null, face: face || 0, mip: mip || 0 };
  }
  function restoreRTState(rr, st) {
    if (!rr || typeof rr.setRenderTarget !== 'function') return;
    const target = st && st.rt ? st.rt : null;
    try {
      if (st && (st.face || st.mip)) rr.setRenderTarget(target, st.face || 0, st.mip || 0);
      else rr.setRenderTarget(target);
    } catch (e) {
      try { rr.setRenderTarget(null); } catch (e2) { /* noop */ }
    }
  }

  /* Three.js 셰이더 컴파일/링크 오류는 일반 render throw 가 아니라 renderer.debug.onShaderError(또는 콘솔)로
     진단될 수 있으므로, 우리 패스 렌더 구간 동안 onShaderError 를 가로채 명시적으로 감지한다. */
  let diagCaptured = null;
  let diagPrevOnShaderError = null;
  let diagInstalled = false;
  let diagTargetRenderer = null;
  function beginShaderDiagnostics(rr) {
    diagCaptured = null;
    diagInstalled = false;
    diagTargetRenderer = rr || null;
    const dbg = rr && rr.debug;
    if (!dbg || typeof dbg !== 'object') return false;
    let prev;
    try { prev = dbg.onShaderError; } catch (e) { return false; }
    diagPrevOnShaderError = prev;
    try {
      dbg.onShaderError = function astraShaderError(glArg, program, vs, fs) {
        diagCaptured = 'shader-error:' + (program && program.name ? String(program.name) : 'program');
        try {
          if (typeof prev === 'function') return prev.call(dbg, glArg, program, vs, fs);
        } catch (e) { /* noop */ }
        try { if (typeof console !== 'undefined' && console.error) console.error('[astra92] ' + diagCaptured); } catch (e2) { /* noop */ }
      };
      diagInstalled = true;
      return true;
    } catch (e) { diagInstalled = false; return false; }
  }
  function endShaderDiagnostics() {
    if (diagInstalled) {
      try { if (diagTargetRenderer && diagTargetRenderer.debug) diagTargetRenderer.debug.onShaderError = diagPrevOnShaderError; } catch (e) { /* noop */ }
    }
    diagInstalled = false;
    diagTargetRenderer = null;
    const v = diagCaptured; diagCaptured = null;
    return v;
  }

  function releasePeriodic(force) {
    if (periodicRecord) {
      try { restoreAstraPeriodicMaterial(periodicRecord); } catch (e) { /* noop */ }
      periodicRecord = null; periodicMat = null;
    }
    if (force) periodicSkippedFor = null;
  }

  function periodicGateOpen(theme) {
    if (disposed || contextLost) return false;
    if (!DUNGEON_SET.has(theme) || !flags.enabled) return false;
    if (isMobile() || (!flags.forced && isLowEnd())) return false;
    if (permanentReason || suspendFrames > 0 || memorySuspended) return false;
    if (!canUseComposer()) return false;
    return true;
  }

  function syncPeriodicMaterial(theme) {
    // 모든 게이트/자원 확인이 끝난 뒤에만 호출된다. 게이트가 닫혀 있으면 즉시 원복(fail-closed).
    if (!periodicGateOpen(theme)) { releasePeriodic(true); return; }
    const mat = (() => { try { return H.getFloorMaterial ? H.getFloorMaterial() : null; } catch (e) { return null; } })();
    if (!mat) { releasePeriodic(false); return; }   // floor getter null → 이전 재질 패치 즉시 해제
    if (mat === periodicMat && periodicRecord) return;
    if (mat === periodicSkippedFor) return;
    releasePeriodic(false);
    // 셰이더 주입 전에 WebGL2·highp 등 지원 여부를 먼저 확인(미지원 기기에는 GLSL 을 건드리지 않는다).
    const capReason = checkCapabilities();
    if (capReason) { permanentReason = permanentReason || capReason; periodicSkippedFor = mat; periodicSkipReason = capReason; return; }
    const r = patchAstraPeriodicMaterial(mat, {
      octaves: tiers.material === 'mobile' ? 1 : (tiers.material === 'pc' ? preset.periodic.pcOctaves : preset.periodic.pcOctaves),
      uvScale: preset.periodic.uvScale, cellsX: preset.periodic.cellsX, cellsY: preset.periodic.cellsY,
      seed: preset.periodic.seed, amount: preset.periodic.amount,
    });
    if (r.ok) { periodicRecord = r.record; periodicMat = mat; stats.periodicPatches += 1; periodicSkippedFor = null; periodicSkipReason = null; }
    else { stats.periodicSkips += 1; periodicSkippedFor = mat; periodicSkipReason = r.reason || 'skip'; }
  }

  function checkCapabilities(force) {
    // 정적 능력 조회(getParameter/getShaderPrecisionFormat)는 첫 검사 후 캐싱 — 컨텍스트 복구/손실 시 무효화.
    if (!force && capsCachedReason !== undefined) return capsCachedReason;
    let reason = null;
    try {
      if (!THREE || !renderer) reason = 'no-three-or-renderer';
      else {
        const need = ['WebGLRenderTarget', 'DepthTexture', 'ShaderMaterial', 'MeshNormalMaterial', 'Mesh', 'PlaneGeometry', 'OrthographicCamera', 'Scene', 'Vector2', 'Vector3', 'Color'];
        for (const k of need) if (!THREE[k]) { reason = 'missing-three:' + k; break; }
        if (!reason) {
          const caps = renderer.capabilities || {};
          if (caps.isWebGL2 !== true) reason = 'webgl2-required';
        }
        if (!reason) {
          const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
          if (!gl) reason = 'no-gl';
          else {
            if (typeof gl.isContextLost === 'function' && gl.isContextLost()) reason = 'context-lost';
            if (!reason) {
              const maxTex = typeof gl.getParameter === 'function' ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0) : 0;
              if (!(maxTex >= 64)) reason = 'max-texture-too-small';
            }
            if (!reason && typeof gl.getShaderPrecisionFormat === 'function') {
              const pf = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
              if (!pf || !(pf.precision > 0)) reason = 'no-highp';
            }
          }
        }
        if (!reason && typeof renderer.getDrawingBufferSize !== 'function') reason = 'no-drawingbuffer-size';
      }
    } catch (e) { markError('caps', e); reason = 'caps-throw'; }
    if (reason !== 'context-lost') capsCachedReason = reason;
    return reason;
  }

  function initResources() {
    // 부분 생성 소유 목록 — 생성 직후 등록하고, res 로 이관(transferred) 전 예외가 나면 정확히 한 번씩 rollback dispose.
    const owned = [];
    let hostState = null;
    let transferred = false;
    const own = (o) => { if (o) owned.push(o); return o; };
    const disown = (o) => { const i = owned.indexOf(o); if (i >= 0) owned.splice(i, 1); disposeOnce(o); };
    const rollback = () => { for (const o of owned.slice()) disposeOnce(o); owned.length = 0; };
    try {
      const tmp = new THREE.Vector2(1, 1);
      renderer.getDrawingBufferSize(tmp);
      let w = Math.max(1, Math.floor(tmp.x || 1)), h = Math.max(1, Math.floor(tmp.y || 1));
      // G-buffer 크기: gbScale + gbMaxPixels 상한
      let gscale = clamp(cfg.gbScale, 0.1, 1.0);
      let gw = Math.max(1, Math.floor(w * gscale)), gh = Math.max(1, Math.floor(h * gscale));
      if (gw * gh > cfg.gbMaxPixels) { const f = Math.sqrt(cfg.gbMaxPixels / (gw * gh)); gw = Math.max(1, Math.floor(gw * f)); gh = Math.max(1, Math.floor(gh * f)); }
      const lowAOTier = AO_TIERS[tiers.ao] || AO_TIERS.pc;
      const lowVolTier = VOLUME_TIERS[tiers.volume] || VOLUME_TIERS.pc;
      const lowSSRTier = SSR_TIERS[tiers.ssr] || SSR_TIERS.pc;
      const lowAO = computeLowSize(gw, gh, lowAOTier.scale || preset.lowScale, lowAOTier.maxPixels || 262144);
      const lowVol = computeLowSize(gw, gh, lowVolTier.scale || preset.lowScale, lowVolTier.maxPixels || 262144);
      lowW = Math.min(lowAO.w, lowVol.w); lowH = Math.min(lowAO.h, lowVol.h);
      gbW = gw; gbH = gh; rtW = w; rtH = h;

      const gl = renderer.getContext();
      hostState = captureRTState(renderer);
      const depthTex = own(new THREE.DepthTexture(gbW, gbH));
      depthTex.format = THREE.DepthFormat !== undefined ? THREE.DepthFormat : depthTex.format;
      if (THREE.UnsignedIntType !== undefined) depthTex.type = THREE.UnsignedIntType;
      depthTex.minFilter = THREE.NearestFilter; depthTex.magFilter = THREE.NearestFilter;
      depthTex.generateMipmaps = false;
      depthTex.name = 'astra92_gb_depth';

      const rtGB = own(new THREE.WebGLRenderTarget(gbW, gbH, {
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
        depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
      }));
      rtGB.texture.name = 'astra92_gb_normal';
      if (THREE.NoColorSpace !== undefined) rtGB.texture.colorSpace = THREE.NoColorSpace;
      rtGB.depthTexture = depthTex;

      const mkLowRT = (name, w2, h2, type) => {
        const rt = own(new THREE.WebGLRenderTarget(Math.max(1, w2), Math.max(1, h2), {
          minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
          format: THREE.RGBAFormat, type: type || THREE.UnsignedByteType,
          depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
        }));
        rt.texture.name = name;
        if (THREE.NoColorSpace !== undefined) rt.texture.colorSpace = THREE.NoColorSpace;
        return rt;
      };
      const rtAO = mkLowRT('astra92_low_ao', lowAO.w, lowAO.h, THREE.UnsignedByteType);
      const rtVolume = mkLowRT('astra92_low_volume', lowVol.w, lowVol.h, THREE.UnsignedByteType);

      // FBO 완결성 검사(주 타깃) — 하나라도 불완전하면 전체 비활성(폴백). 모든 경로에서 원래 RT 상태 복구.
      let fboOK = true, fboStatus = 0;
      try {
        for (const rt of [rtGB, rtAO, rtVolume]) {
          renderer.setRenderTarget(rt);
          fboStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
          if (fboStatus !== gl.FRAMEBUFFER_COMPLETE) { fboOK = false; break; }
        }
      } finally { restoreRTState(renderer, hostState); }
      if (!fboOK) {
        rollback();
        return { ok: false, reason: 'fbo-incomplete:' + fboStatus };
      }

      // SSR 은 RGBA32F + EXT_color_buffer_float 필수(계약). 불가/실패하면 SSR 만 끄고 나머지 유지.
      // checkFramebufferStatus 가 throw 해도 finally 로 host RT 를 반드시 복구하고 후보 RT 는 1회만 해제한다.
      let rtSSR = null; ssrAvailable = false;
      try {
        const hasFloat = typeof gl.getExtension === 'function' && !!gl.getExtension('EXT_color_buffer_float');
        if (hasFloat) {
          const lowSSR = computeLowSize(gbW, gbH, lowSSRTier.scale || 0.5, lowSSRTier.maxPixels || 262144);
          let candidate = null;
          try {
            candidate = own(mkLowRT('astra92_low_ssr', lowSSR.w, lowSSR.h, THREE.FloatType));
            let complete = false;
            try {
              renderer.setRenderTarget(candidate);
              complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
            } finally {
              restoreRTState(renderer, hostState);
            }
            if (complete) { rtSSR = candidate; ssrAvailable = true; }
            else { disown(candidate); candidate = null; }
          } catch (eSSR) {
            if (candidate) { disown(candidate); candidate = null; }
            rtSSR = null; ssrAvailable = false;
            markError('ssr-init', eSSR);
          }
        }
      } catch (e) {
        rtSSR = null; ssrAvailable = false;
        markError('ssr-init', e);
        restoreRTState(renderer, hostState);
      }

      const quadGeo = own(new THREE.PlaneGeometry(2, 2));
      quadGeo.name = 'astra92_fullscreen_quad';
      const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quadScene = new THREE.Scene();
      const quadMesh = new THREE.Mesh(quadGeo, null);
      quadMesh.frustumCulled = false;
      quadScene.add(quadMesh);

      const noBlend = { depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, fog: false };
      const aoTier = AO_TIERS[tiers.ao] || AO_TIERS.pc;
      const volTier = VOLUME_TIERS[tiers.volume] || VOLUME_TIERS.pc;
      const ssrTier = SSR_TIERS[tiers.ssr] || SSR_TIERS.pc;

      const aoMat = own(new THREE.ShaderMaterial(Object.assign({
        name: 'astra92_ao_material', glslVersion: THREE.GLSL3, defines: { ASTRA_AO_TAPS: aoTier.taps },
        vertexShader: AO_VERTEX, fragmentShader: AO_FRAGMENT,
        uniforms: {
          uDepth: { value: null }, uNormal: { value: null }, uInputSize: { value: new THREE.Vector2(1, 1) },
          uOutputSize: { value: new THREE.Vector2(1, 1) }, uInverseProjection: { value: null },
          uRadius: { value: preset.ao.radius }, uPixelRadius: { value: Math.min(preset.ao.pixelRadius, aoTier.maxPixelRadius) },
          uBias: { value: preset.ao.bias }, uStrength: { value: preset.ao.strength },
        },
      }, noBlend)));

      const volumeMat = own(new THREE.ShaderMaterial(Object.assign({
        name: 'astra92_volume_material', glslVersion: THREE.GLSL3, defines: { ASTRA_VOLUME_STEPS: volTier.steps },
        vertexShader: AO_VERTEX, fragmentShader: VOLUME_FRAGMENT,
        uniforms: {
          uDepth: { value: null }, uInputSize: { value: new THREE.Vector2(1, 1) }, uOutputSize: { value: new THREE.Vector2(1, 1) },
          uInverseProjection: { value: null }, uMaxDistance: { value: preset.volume.maxDistance },
          uExtinction: { value: preset.volume.extinction }, uAmbientSource: { value: new THREE.Vector3(...V3(preset.volume.ambientSource)) },
          uLightPosition: { value: new THREE.Vector3(0, 0, 0) }, uLightSource: { value: new THREE.Vector3(...V3(preset.volume.lightSource)) },
          uLightRadius: { value: preset.volume.lightRadius },
        },
      }, noBlend)));

      const ssrMat = own(new THREE.ShaderMaterial(Object.assign({
        name: 'astra92_ssr_material', glslVersion: THREE.GLSL3, defines: { ASTRA_SSR_STEPS: ssrTier.steps || 16 },
        vertexShader: AO_VERTEX, fragmentShader: SSR_FRAGMENT,
        uniforms: {
          uDepth: { value: null }, uNormal: { value: null }, uInputSize: { value: new THREE.Vector2(1, 1) },
          uOutputSize: { value: new THREE.Vector2(1, 1) }, uProjection: { value: null }, uInverseProjection: { value: null },
          uStep: { value: preset.ssr.step }, uThickness: { value: preset.ssr.thickness }, uSurfaceJump: { value: preset.ssr.surfaceJump },
          uMaxDistance: { value: preset.ssr.maxDistance }, uOriginBias: { value: preset.ssr.originBias },
        },
      }, noBlend)));

      const compositeMat = own(new THREE.ShaderMaterial(Object.assign({
        name: 'astra92_composite_material', glslVersion: THREE.GLSL3,
        vertexShader: ASTRA_GPU_COMPOSITE_VERTEX, fragmentShader: ASTRA_GPU_COMPOSITE_FRAGMENT,
        uniforms: {
          tDiffuse: { value: null }, uScreenSize: { value: new THREE.Vector2(1, 1) }, uGBSize: { value: new THREE.Vector2(gbW, gbH) },
          uLowSSR: { value: rtSSR ? rtSSR.texture : null }, uAOStrength: { value: preset.ao.compositeStrength },
          uVolumeStrength: { value: preset.volume.strength }, uSSRStrength: { value: ssrAvailable ? preset.ssr.strength : 0.0 },
          // 업샘플 헬퍼 유니폼
          uAOFullDepth: { value: null }, uAOFullNormal: { value: null }, uLowAO: { value: null }, uAOInverseProjection: { value: null },
          uFullDepth: { value: null }, uLowVolume: { value: null }, uUpsampleInverseProjection: { value: null },
        },
      }, noBlend)));

      const normalMat = own(new THREE.MeshNormalMaterial({ side: THREE.DoubleSide !== undefined ? THREE.DoubleSide : 0 }));
      normalMat.name = 'astra92_gbuffer_normal_override';
      normalMat.depthTest = true; normalMat.depthWrite = true;
      if ('toneMapped' in normalMat) normalMat.toneMapped = false;

      const copyMat = own(new THREE.ShaderMaterial({
        name: 'astra92_copy_material', vertexShader: COPY_VERTEX, fragmentShader: COPY_FRAGMENT,
        uniforms: { tDiffuse: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, fog: false,
      }));
      const copyScene = new THREE.Scene();
      const copyMesh = new THREE.Mesh(quadGeo, copyMat);
      copyMesh.frustumCulled = false;
      copyScene.add(copyMesh);

      res = {
        rtGB, rtAO, rtVolume, rtSSR, depthTex, lowAO, lowVol,
        quadGeo, quadCam, quadScene, quadMesh, aoMat, volumeMat, ssrMat, compositeMat, normalMat, copyMat, copyScene,
        lowW, lowH,
      };
      transferred = true;
      owned.length = 0;   // 소유권이 res 로 이관됨 — rollback 대상에서 제외(이후 releaseResources 가 1회 해제)
      stats.resizes += 1;
      return { ok: true };
    } catch (e) {
      markError('initResources', e);
      if (hostState) restoreRTState(renderer, hostState);
      if (!transferred) rollback(); else releaseResources();
      return { ok: false, reason: 'init-throw' };
    }
  }

  function releaseResources() {
    const r = res; res = null; ssrAvailable = false;
    if (!r) return;
    // 머티리얼 → 렌더타깃 → 깊이 텍스처 → 지오메트리 순, 각 객체 정확히 1회만 해제(disposeOnce).
    for (const m of [r.aoMat, r.volumeMat, r.ssrMat, r.compositeMat, r.normalMat, r.copyMat]) disposeOnce(m);
    for (const rt of [r.rtGB, r.rtAO, r.rtVolume, r.rtSSR]) disposeOnce(rt);
    disposeOnce(r.depthTex);
    disposeOnce(r.quadGeo);
    try { if (r.quadScene && r.quadScene.clear) r.quadScene.clear(); } catch (e) { /* noop */ }
    try { if (r.copyScene && r.copyScene.clear) r.copyScene.clear(); } catch (e) { /* noop */ }
    passList = passList.filter((p) => p && !p.__astraDead);
  }

  function suspend(where, e, frames) {
    if (e !== undefined) markError(where, e);
    stats.fallbacks += 1;
    failures += 1;
    suspendFrames = Math.max(suspendFrames, frames == null ? SUSPEND_FRAMES : frames);
    stats.suspendEvents += 1;
    activeNow = false;
    releasePeriodic(true);   // 실패한 같은 프레임에 주기 패치 즉시 원복(fail-closed)
    for (const p of passList) { try { p.enabled = false; } catch (e2) { /* noop */ } }
    if (failures >= MAX_FAILURES) { permanentReason = 'failures:' + (lastError || where); try { releaseResources(); } catch (e3) { /* noop */ } }
  }

  function memoryPressureHigh() {
    try {
      const pm = typeof performance !== 'undefined' ? performance : null;
      const m = pm && pm.memory ? pm.memory : null;
      if (!m || !(m.jsHeapSizeLimit > 0) || !(m.usedJSHeapSize >= 0)) return false;
      return (m.usedJSHeapSize / m.jsHeapSizeLimit) >= MEMORY_HIGH;
    } catch (e) { return false; }
  }
  function memoryPressureLow() {
    try {
      const pm = typeof performance !== 'undefined' ? performance : null;
      const m = pm && pm.memory ? pm.memory : null;
      if (!m || !(m.jsHeapSizeLimit > 0)) return true;
      return (m.usedJSHeapSize / m.jsHeapSizeLimit) < MEMORY_LOW;
    } catch (e) { return true; }
  }

  function resizeIfNeeded() {
    const v = new THREE.Vector2(1, 1);
    renderer.getDrawingBufferSize(v);
    const w = Math.max(1, Math.floor(v.x || 1)), h = Math.max(1, Math.floor(v.y || 1));
    if (res && w === rtW && h === rtH) return true;
    if (res) releaseResources();
    const r = initResources();
    if (!r.ok) { permanentReason = r.reason || 'init-failed'; return false; }
    return true;
  }

  /** G-buffer 사전 렌더 — 불투명 메시만 MeshNormalMaterial 로 그려 노멀(색)+하드웨어 depth 를 만든다. */
  function renderGBuffer(scene, camera, r) {
    const hidden = [];
    const prevOverride = scene.overrideMaterial;
    const prevAutoClear = renderer.autoClear;
    const prevRTState = captureRTState(renderer);
    let prevClearColor = null, prevClearAlpha = 1;
    let shadowAuto = null;
    try {
      try { prevClearColor = renderer.getClearColor(new THREE.Color()).clone ? renderer.getClearColor(new THREE.Color()).clone() : renderer.getClearColor(new THREE.Color()); prevClearAlpha = renderer.getClearAlpha(); } catch (e) { prevClearColor = null; }
      if (renderer.shadowMap && typeof renderer.shadowMap.autoUpdate === 'boolean') { shadowAuto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; }
      scene.traverse((obj) => {
        if (!obj || obj.visible === false) return;
        if (!(obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh || obj.isSprite || obj.isPoints || obj.isLine || obj.isLineSegments)) return;
        if (shouldIncludeInGBuffer(obj)) return;
        if (obj === r.quadMesh || obj === r.copyMesh || (r.quadMesh && obj === r.quadMesh.parent)) return;
        obj.visible = false; hidden.push(obj);
      });
      scene.overrideMaterial = r.normalMat;
      renderer.autoClear = true;
      renderer.setRenderTarget(r.rtGB);
      try { renderer.setClearColor(0x8080ff, 1); } catch (e) { /* noop */ }
      renderer.render(scene, camera);
      stats.prepassRenders += 1;
    } finally {
      try { scene.overrideMaterial = prevOverride; } catch (e) { /* noop */ }
      for (let i = hidden.length - 1; i >= 0; i -= 1) { try { hidden[i].visible = true; } catch (e) { /* noop */ } }
      try { renderer.autoClear = prevAutoClear; } catch (e) { /* noop */ }
      try { if (shadowAuto !== null) renderer.shadowMap.autoUpdate = shadowAuto; } catch (e) { /* noop */ }
      try { if (prevClearColor && typeof renderer.setClearColor === 'function') renderer.setClearColor(prevClearColor, prevClearAlpha); } catch (e) { /* noop */ }
      restoreRTState(renderer, prevRTState);
    }
  }

  function drawQuad(material, target, w, h) {
    if (!res) return false;
    res.quadMesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(res.quadScene, res.quadCam);
    return true;
  }

  function updateUniforms(scene, camera, r) {
    try { if (camera && typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld(); } catch (e) { /* noop */ }
    const proj = camera && camera.projectionMatrix ? camera.projectionMatrix : null;
    const inv = camera && camera.projectionMatrixInverse ? camera.projectionMatrixInverse : null;
    if (!proj || !inv) return false;
    r.aoMat.uniforms.uDepth.value = r.rtGB.depthTexture;
    r.aoMat.uniforms.uNormal.value = r.rtGB.texture;
    r.aoMat.uniforms.uInputSize.value.set(gbW, gbH);
    r.aoMat.uniforms.uOutputSize.value.set(lowW, lowH);
    r.aoMat.uniforms.uInverseProjection.value = inv;

    const volTier = VOLUME_TIERS[tiers.volume] || VOLUME_TIERS.pc;
    r.volumeMat.uniforms.uDepth.value = r.rtGB.depthTexture;
    r.volumeMat.uniforms.uInputSize.value.set(gbW, gbH);
    r.volumeMat.uniforms.uOutputSize.value.set(lowW, lowH);
    r.volumeMat.uniforms.uInverseProjection.value = inv;
    let lp = null;
    try { lp = H.getVolumeLight ? H.getVolumeLight() : null; } catch (e) { lp = null; }
    const lpv = r.volumeMat.uniforms.uLightPosition.value;
    if (lp && isFiniteNum(lp.x) && isFiniteNum(lp.y) && isFiniteNum(lp.z) && Math.abs(lp.x) <= 1000 && Math.abs(lp.y) <= 1000 && Math.abs(lp.z) <= 1000) {
      lpv.set(lp.x, lp.y, lp.z);
      // Volume 셰이더의 재구성 좌표 p 는 뷰 공간 — 월드 좌표 광원을 카메라 뷰 공간으로 변환한다.
      if (camera && camera.matrixWorldInverse && typeof lpv.applyMatrix4 === 'function') {
        try { lpv.applyMatrix4(camera.matrixWorldInverse); } catch (e) { /* noop */ }
      }
      if (!(isFiniteNum(lpv.x) && isFiniteNum(lpv.y) && isFiniteNum(lpv.z) && Math.abs(lpv.x) <= 1000 && Math.abs(lpv.y) <= 1000 && Math.abs(lpv.z) <= 1000)) lpv.set(0, 0, 0);
    } else { lpv.set(0, 0, 0); }

    r.ssrMat.uniforms.uDepth.value = r.rtGB.depthTexture;
    r.ssrMat.uniforms.uNormal.value = r.rtGB.texture;
    r.ssrMat.uniforms.uInputSize.value.set(gbW, gbH);
    r.ssrMat.uniforms.uOutputSize.value.set(lowW, lowH);
    r.ssrMat.uniforms.uProjection.value = proj;
    r.ssrMat.uniforms.uInverseProjection.value = inv;

    const cu = r.compositeMat.uniforms;
    cu.uScreenSize.value.set(rtW, rtH);
    cu.uGBSize.value.set(gbW, gbH);
    cu.uAOFullDepth.value = r.rtGB.depthTexture;
    cu.uAOFullNormal.value = r.rtGB.texture;
    cu.uLowAO.value = r.rtAO.texture;
    cu.uAOInverseProjection.value = inv;
    cu.uFullDepth.value = r.rtGB.depthTexture;
    cu.uLowVolume.value = r.rtVolume.texture;
    cu.uUpsampleInverseProjection.value = inv;
    cu.uLowSSR.value = r.rtSSR ? r.rtSSR.texture : null;
    cu.uSSRStrength.value = ssrAvailable ? preset.ssr.strength : 0.0;
    return true;
  }

  /**
   * drawFrame() 시작 시 호출. 던전 테마·PC WebGL2·composer 활성일 때만 G-buffer + 4패스를 실제 실행한다.
   * 어떤 예외도 던지지 않고 false 로 폴백한다.
   */
  function prepare(scene, camera, themeArg) {
    if (disposed) return false;
    stats.frames += 1;
    // 이전 프레임에 무장된 메인 RenderPass 구간 진단이 합성 패스 없이 남아 있으면 먼저 닫는다(오류가 있으면 fail-closed).
    if (diagInstalled) {
      const staleErr = endShaderDiagnostics();
      if (staleErr) {
        releasePeriodic(true); setPassesEnabled(false);
        suspend('renderpass', new Error(staleErr));
        return false;
      }
    }
    const theme = themeArg !== undefined ? themeArg : themeOf();
    lastTheme = theme;
    activeNow = false;
    const hostRTState = captureRTState(renderer);

    try {
      // 모든 게이트에서 닫힘은 fail-closed — 주기 머티리얼도 같은 프레임에 즉시 원복한다.
      if (contextLost) { releasePeriodic(true); setPassesEnabled(false); return false; }
      if (!flags.enabled) { releasePeriodic(true); setPassesEnabled(false); return false; }
      if (isMobile()) { releasePeriodic(true); setPassesEnabled(false); return false; }
      if (!flags.forced && isLowEnd()) { releasePeriodic(true); setPassesEnabled(false); return false; }
      if (permanentReason) { releasePeriodic(true); setPassesEnabled(false); return false; }
      if (!DUNGEON_SET.has(theme)) {
        releasePeriodic(true); setPassesEnabled(false);
        if (res) releaseResources();   // 마을·필드 비활성 시 소유 RT 해제 정책
        return false;
      }
      if (!canUseComposer()) { releasePeriodic(true); setPassesEnabled(false); return false; }
      if (suspendFrames > 0) { suspendFrames -= 1; releasePeriodic(true); setPassesEnabled(false); return false; }
      if (memorySuspended) {
        if (memoryPressureLow()) memorySuspended = false;
        else { releasePeriodic(true); setPassesEnabled(false); return false; }
      }
      memoryCheckTick += 1;
      if (memoryCheckTick >= MEMORY_CHECK_INTERVAL) {
        memoryCheckTick = 0;
        if (memoryPressureHigh()) {
          memorySuspended = true; stats.suspendEvents += 1;
          releasePeriodic(true);
          if (res) releaseResources();   // 메모리 압박 시 소유 RT 해제 정책
          setPassesEnabled(false); return false;
        }
      }
      const capReason = checkCapabilities();
      if (capReason) { permanentReason = capReason; releasePeriodic(true); setPassesEnabled(false); return false; }
      if (!resizeIfNeeded() || !res) { releasePeriodic(true); setPassesEnabled(false); return false; }
      if (!updateUniforms(scene, camera, res)) { releasePeriodic(true); setPassesEnabled(false); return false; }

      // 모든 게이트·자원 확인 뒤에만 주기 머티리얼 패치(같은 프레임 실패 시 catch 에서 즉시 원복).
      syncPeriodicMaterial(theme);

      const r = res;
      const prevAutoClear = renderer.autoClear;
      let shaderErr = null;
      try {
        renderer.autoClear = true;
        beginShaderDiagnostics(renderer);
        try {
          // ① 노멀+depth G-buffer
          renderGBuffer(scene, camera, r);
          // ② AO (저해상도)
          drawQuad(r.aoMat, r.rtAO, lowW, lowH); stats.aoRenders += 1;
          // ③ Volume (저해상도)
          drawQuad(r.volumeMat, r.rtVolume, lowW, lowH); stats.volumeRenders += 1;
          // ④ SSR 후보 (RGBA32F · 지원 시에만)
          if (ssrAvailable && r.rtSSR) { drawQuad(r.ssrMat, r.rtSSR, lowW, lowH); stats.ssrRenders += 1; }
        } finally { shaderErr = endShaderDiagnostics(); }
        if (shaderErr) throw new Error(shaderErr);
      } finally {
        try { renderer.autoClear = prevAutoClear; } catch (e) { /* noop */ }
        restoreRTState(renderer, hostRTState);
      }
      activeNow = true;
      // 연속 실패 카운터 초기화는 prepare 성공이 아니라 "합성까지 실제 성공한 프레임"에서만 한다(DOT #8017595608 b).
      // 합성 패스가 없는 구성이면 prepare 성공이 그 프레임의 전체 성공이다.
      if (passList.length === 0) failures = 0;
      stats.activeFrames += 1;
      setPassesEnabled(true);
      // 메인 RenderPass(주기 머티리얼 셰이더 컴파일 구간)의 셰이더 오류도 감지하도록 합성 패스 직전까지 진단을 열어 둔다(DOT #8017595608 c).
      if (passList.length > 0) beginShaderDiagnostics(renderer);
      return true;
    } catch (e) {
      activeNow = false;
      releasePeriodic(true);
      setPassesEnabled(false);
      suspend('prepare', e);
      restoreRTState(renderer, hostRTState);
      return false;
    }
  }

  function setPassesEnabled(on) {
    for (const p of passList) { try { if (!p.__astraDead) p.enabled = !!on && activeNow; } catch (e) { /* noop */ } }
  }

  /** EffectComposer 의 RenderPass 바로 뒤에 넣는 합성 패스. enabled 는 prepare() 가 매 프레임 설정한다. */
  function createComposerPass() {
    if (disposed) return null;
    // 컴포저가 재생성(컨텍스트 복구·MSAA 폴백)되면 이전 패스는 폐기한다.
    for (const old of passList) { try { old.__astraDead = true; old.enabled = false; } catch (e) { /* noop */ } }
    passList = [];
    const pass = {
      enabled: false, needsSwap: false, clear: false, renderToScreen: false, __astraDead: false,
      setSize() { return true; },
      dispose() { pass.__astraDead = true; pass.enabled = false; passList = passList.filter((p) => p !== pass); },
      render(rendererArg, writeBuffer, readBuffer /*, dt, mask */) {
        // EffectComposer inspects needsSwap after render, even if enabled changed.
        // Every invocation starts with no write acknowledgement.
        pass.needsSwap = false;
        if (disposed || pass.__astraDead) { pass.enabled = false; return; }
        const rr = rendererArg || renderer;
        // prepare() 이후 메인 RenderPass 구간(주기 머티리얼 셰이더 컴파일 포함)의 셰이더 오류를 여기서 닫고 판정한다(DOT #8017595608 c).
        const frameErr = endShaderDiagnostics();
        if (frameErr) {
          pass.enabled = false;
          pass.needsSwap = false;   // 이번 프레임 writeBuffer 미작성 → 스왑 금지(현재 씬 보존)
          activeNow = false;
          releasePeriodic(true);
          suspend('renderpass', new Error(frameErr));
          return;
        }
        if (disposed || !activeNow || !res || !res.compositeMat) { pass.enabled = false; return; }
        const readTex = readBuffer && readBuffer.texture ? readBuffer.texture : null;
        if (!readTex || !writeBuffer || !writeBuffer.texture || readBuffer === writeBuffer || readTex === writeBuffer.texture) {
          pass.enabled = false;
          activeNow = false;
          releasePeriodic(true);
          suspend('compose-buffer', new Error('missing or aliased composer target'));
          return;
        }
        try {
          res.compositeMat.uniforms.tDiffuse.value = readTex;
          res.quadMesh.material = res.compositeMat;
          rr.setRenderTarget(writeBuffer);
          beginShaderDiagnostics(rr);
          let shaderErr = null;
          try { rr.render(res.quadScene, res.quadCam); } finally { shaderErr = endShaderDiagnostics(); }
          if (shaderErr) throw new Error(shaderErr);
          stats.compositeRenders += 1;
          pass.needsSwap = true;
          failures = 0;   // 합성까지 실제 성공한 프레임에서만 연속 실패 카운터 초기화(DOT #8017595608 b)
        } catch (e) {
          // 한 프레임이라도 깨지지 않게 readBuffer → writeBuffer 복사 폴백 후 패스 비활성화.
          // 복사에도 셰이더 진단(onShaderError)을 적용한다 — 진단 오류면 폴백 성공으로 치지 않는다(DOT #8017595608 c).
          // 복사마저 실패하면 writeBuffer 는 이전 프레임의 낡은 내용 → needsSwap=false 로 스왑을 막아 readBuffer(현재 씬)를 보존한다.
          let copied = false;
          try {
            res.copyMat.uniforms.tDiffuse.value = readTex;
            res.quadMesh.material = res.copyMat;
            rr.setRenderTarget(writeBuffer);
            beginShaderDiagnostics(rr);
            let copyErr = null;
            try { rr.render(res.quadScene, res.quadCam); } finally { copyErr = endShaderDiagnostics(); }
            if (copyErr) throw new Error(copyErr);
            stats.compositeCopies += 1;
            copied = true;
          } catch (e2) {
            copied = false;
          }
          pass.needsSwap = copied;
          pass.enabled = false;
          activeNow = false;
          releasePeriodic(true);
          suspend('compose', e);
        }
      },
    };
    passList.push(pass);
    return pass;
  }

  function onContextLost() {
    if (disposed) return;
    if (diagInstalled) { try { endShaderDiagnostics(); } catch (e) { /* noop */ } }
    contextLost = true; activeNow = false; stats.contextLost += 1;
    setPassesEnabled(false);
    releasePeriodic(true);
    capsCachedReason = undefined;
    try { releaseResources(); } catch (e) { /* noop */ }
    rtW = 0; rtH = 0;
  }

  function onContextRestored() {
    if (disposed) return;
    contextLost = false; stats.contextRestored += 1;
    failures = 0; permanentReason = null; suspendFrames = 0; memorySuspended = false;
    capsCachedReason = undefined;
    // 자원은 다음 prepare() 에서 지연 재생성
  }

  function debug() {
    const r = res;
    return Object.freeze({
      id: ASTRA_GPU_PASSES_ID, version: ASTRA_GPU_PASSES_VERSION, preview: ASTRA_GPU_PASSES_PREVIEW, disposed, contextLost,
      flags: Object.freeze({ enabled: flags.enabled, forced: flags.forced, explicitOff: flags.explicitOff, gbScale: cfg.gbScale }),
      active: activeNow, theme: lastTheme, permanentReason: permanentReason || null, lastError: lastError || null, periodicSkipReason: periodicSkipReason || null,
      suspended: suspendFrames > 0, suspendFrames, memorySuspended, failures,
      tiers: Object.freeze({ ao: tiers.ao, ssr: tiers.ssr, volume: tiers.volume, material: tiers.material }),
      sizes: r ? Object.freeze({ drawing: [rtW, rtH], gbuffer: [gbW, gbH], low: [lowW, lowH] }) : null,
      ssrAvailable,
      periodic: periodicRecord ? Object.freeze({ patched: true, matName: periodicMat && periodicMat.name ? periodicMat.name : null, compiles: periodicRecord.compiles, suffix: periodicRecord.cacheKeySuffix }) : Object.freeze({ patched: false, skipped: !!periodicSkippedFor }),
      stats: Object.freeze({ ...stats }),
      passes: passList.length,
    });
  }

  function dispose() {
    if (disposed) return Object.freeze({ disposed: true, already: true });
    disposed = true; activeNow = false;
    if (diagInstalled) { try { endShaderDiagnostics(); } catch (e) { /* noop */ } }
    for (const p of passList.slice()) { try { if (p && typeof p.dispose === 'function') p.dispose(); } catch (e) { /* noop */ } }
    passList = [];
    releasePeriodic(true);
    releaseResources();
    return Object.freeze({ disposed: true, stats: Object.freeze({ ...stats }) });
  }

  return Object.freeze({
    id: ASTRA_GPU_PASSES_ID, version: ASTRA_GPU_PASSES_VERSION,
    prepare, createComposerPass, onContextLost, onContextRestored, debug, dispose,
    get active() { return activeNow && !disposed; },
    get disposed() { return disposed; },
  });
}

export default { ASTRA_GPU_PASSES_ID, ASTRA_GPU_PASSES_VERSION, ASTRA_GPU_PASSES_PREVIEW, ASTRA_GPU_DUNGEON_THEMES, createAstraGpuPasses, parseAstraGpuFlags, computeLowSize, patchAstraPeriodicMaterial, restoreAstraPeriodicMaterial };
