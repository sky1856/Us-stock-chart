// town_art_polish_v48.js — 《다크 솔트》 v4.8.3 (본편 ?v=79) 아트 폴리시 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// 박지훈 님 피드백 반영: "바닥도 이끼나 풀 있어야지" · "각들은 부드럽게" · "안티얼리" ·
//   "사람눈에 안정감있는 색으로" · "감성적화법" · "빛도 고급스러운 톤" · "뭉침없이" ·
//   "과함없는 절제가 필요해" · "핸드폰 발열잡고" · 캐릭터 네모칸(계단) 제거.
//
//  1) 이끼(추가 오브젝트 0 · 기존 지면 드로우콜 그대로):
//     광장 석판(v48_plazaSlab)·숲바닥(v48_ground) MeshStandardMaterial 의 onBeforeCompile 프래그먼트에
//     월드좌표 절차 이끼 마스크(DataTexture, 240×192 · 0.25m/px)를 주입해 분수 주변·건물 벽 밑·성벽 밑·나무 뿌리·
//     돌 틈새에만 은은한 올리브/습윤 이끼색을 블렌딩한다. 형광/고채도 초록 금지 — 채도 한 톤 누른 색.
//  2) GPU 풀(InstancedMesh 1드로우콜 + 거리 컬링 + GPU 바람):
//     담장 모서리·건물 구석·나무 뿌리·길가 가장자리에만 절제해 배치(~80포기). 정점 셰이더 바람 sway,
//     카메라 거리 smoothstep 페이드(컬링), 프러스텀 컬링. 그림자 캐스터 0.
//  3) 모서리 부드럽게(곡률 림 하이라이트):
//     PBR 돌·목재·지붕 재질 onBeforeCompile 에 쿨 블루-바이올렛 프레넬 림을 아주 약하게 가산 →
//     90° 칼각 모서리에 은은한 곡률 하이라이트(라이트 추가 0).
//  4) 초경량 FXAA + 감성 그레이드 셰이더(FXAA_GRADE_SHADER):
//     컴포저 맨 끝(OutputPass 뒤) 1패스. 7탭 FXAA(계단 제거) + 절제된 스플릿 톤(그림자 쿨 블루-바이올렛 ×
//     하이라이트 샴페인 웜 · 채도 -6%) 한 패스로 처리.
//  5) iOS/모바일용 초경량 LDR FXAA 파이프라인(createLdrFxaaPipeline):
//     HalfFloat·UnrealBloom 없이 RGBA8 RT 1장 + ACES/노출/sRGB + 그레이드 + FXAA 풀스크린 1패스를
//     직접 그린다(iOS 발열·깜박임 안전). FBO 미완결·예외 시 즉시 직접 렌더로 폴백.
//
// · Math.random 금지(시드 결정론 rng32) · DOM 비의존(DataTexture 만 사용) · THREE r169.
// · 모든 GPU 자원은 group 내 메시/재질(userData.ownMaterial)에 붙어 town_v45.dispose() 가 1회 정리한다.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, rng32, fbmField } from './town_core_v4.js';

export const TOWN_ART_POLISH_SPEC = Object.freeze({
  id: 'town_art_polish_v48_3',
  version: '48.3.0',
  moss: Object.freeze({ grid: '240x192', metersPerPx: 0.25, tint: 'olive_muted', extraDrawCalls: 0 }),
  grass: Object.freeze({ drawCalls: 1, bladesPerTuft: 5, cullNear: 27, cullFar: 46, shadows: false }),
  rim: Object.freeze({ color: '#9aa6dd', intensity: 0.13, power: 2.6 }),
  fxaaGrade: Object.freeze({ taps: 7, saturation: 0.94, shadowTint: '#f4faff', highlightTint: '#fff9f2' }),
});

/* ═══════════════════════════════════════════════════════════════
   0. 공용 — 배치 기하 유틸
   ═══════════════════════════════════════════════════════════════ */
function segDist2(px, pz, ax, az, bx, bz) {
  const pax = px - ax, paz = pz - az, bax = bx - ax, baz = bz - az;
  const h = clamp((pax * bax + paz * baz) / Math.max(1e-6, bax * bax + baz * baz), 0, 1);
  return Math.hypot(pax - bax * h, paz - baz * h);
}
function roadEdgeDist(LAY, x, z) {
  let best = Infinity;
  for (let r = 0; r < LAY.roads.length; r++) {
    const rd = LAY.roads[r], pts = rd.pts;
    for (let q = 0; q < pts.length - 1; q++) {
      const d = segDist2(x, z, pts[q][0], pts[q][1], pts[q + 1][0], pts[q + 1][1]) - rd.width * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}
/* 마을 로컬 → 월드(three rotation.y = ry) */
function localToWorld(b, lx, lz) {
  const c = Math.cos(b.ry), s = Math.sin(b.ry);
  return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c };
}
function worldToLocal(b, x, z) {
  const c = Math.cos(b.ry), s = Math.sin(b.ry), dx = x - b.x, dz = z - b.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
function inPlazaOval(x, z, k) {
  const rx = 20.5 * (k || 1), rz = 14.7 * (k || 1);
  return ((x - 0.4) / rx) * ((x - 0.4) / rx) + ((z - 0.4) / rz) * ((z - 0.4) / rz) < 1.0;
}

/* ═══════════════════════════════════════════════════════════════
   1. 이끼 마스크(DataTexture 240×192 · 0.25m/px) — 절제된 분포
   ═══════════════════════════════════════════════════════════════ */
export const MOSS_MASK_BOUNDS = Object.freeze({ minX: -30, maxX: 30, minZ: -24, maxZ: 24, w: 240, h: 192 });

export function buildMossMask(LAY) {
  const B = MOSS_MASK_BOUNDS, W = B.w, H = B.h, S = 256;
  const fPatch = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 0x4d11 });
  const fMed = fbmField(S, { cells: 13, oct: 4, gain: 0.52, seed: 0x4d12 });
  const fFine = fbmField(S, { cells: 52, oct: 3, gain: 0.55, seed: 0x4d13 });
  const sample = (f, x, z) => {
    const u = clamp((x - B.minX) / (B.maxX - B.minX), 0, 0.9999), v = clamp((z - B.minZ) / (B.maxZ - B.minZ), 0, 0.9999);
    const ix = (u * S) | 0, iy = (v * S) | 0;
    return f[iy * S + ix];
  };
  const dx = (B.maxX - B.minX) / W, dz = (B.maxZ - B.minZ) / H;
  const data = new Uint8Array(W * H * 4);
  const well = LAY.well, blds = LAY.buildings, trees = LAY.trees, puddles = LAY.puddles;
  let cover = 0;
  let i = 0;
  for (let py = 0; py < H; py++) {
    const z = B.minZ + (py + 0.5) * dz;
    for (let px = 0; px < W; px++) {
      const x = B.minX + (px + 0.5) * dx;
      const p = sample(fPatch, x, z), m = sample(fMed, x, z), f = sample(fFine, x, z);
      let site = 0;
      // ── 분수(우물) 주변 고리 — 원뱀 지대(반지름 1.40) 바깥 둘레에 띄게: 고리 1.85m … 번짐 2.7m ──
      const fd = Math.hypot(x - well.x, z - well.z);
      if (fd > 1.5) {
        site = Math.max(site, Math.exp(-Math.pow((fd - 1.90) / 0.52, 2)) * 1.0);
        site = Math.max(site, Math.exp(-Math.pow((fd - 2.65) / 0.82, 2)) * 0.58);
      } else if (fd > 1.05) {
        site = Math.max(site, 0.85); // 분수 받침 바로 밖 돌 틈
      }
      // ── 여신 성소 단상 바깥 고리 ──
      const shd = Math.hypot(x, z);
      if (shd > 3.05) site = Math.max(site, Math.exp(-Math.pow((shd - 3.62) / 0.58, 2)) * 0.55);
      let insideBld = false;
      // ── 건물 벽 밑 띠(signed distance band) ──
      for (let bi = 0; bi < blds.length; bi++) {
        const b = blds[bi], l = worldToLocal(b, x, z);
        const qx = Math.abs(l.x) - b.w * 0.5, qz = Math.abs(l.z) - b.d * 0.5;
        const sd = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
        if (sd < -0.15) { insideBld = true; break; }
        if (sd < 1.4) site = Math.max(site, Math.exp(-Math.pow((sd - 0.26) / 0.50, 2)) * 0.95);
      }
      // ── 북쪽 아르덴 성벽 밑 ──
      if (x > -19.5 && x < 19.5) {
        const wd = Math.abs(z + 22.15);
        if (wd < 1.5) site = Math.max(site, Math.exp(-Math.pow((wd - 0.34) / 0.62, 2)) * 0.9);
      }
      // ── 나무 뿌리 주변 ──
      for (let ti = 0; ti < trees.length; ti++) {
        const t = trees[ti], td = Math.hypot(x - t[0], z - t[1]);
        if (td < 2.4 * t[2]) site = Math.max(site, Math.exp(-Math.pow(td / (1.25 * t[2]), 2)) * 0.92);
      }
      // ── 도로(중앙은 억제, 가장자리는 허용) ──
      const rEdge = roadEdgeDist(LAY, x, z);
      const roadFac = 0.16 + 0.84 * smooth(-0.08, 0.55, rEdge);
      // ── 물웅덩이 아래 억제 ──
      let pudFac = 1;
      for (let pi = 0; pi < puddles.length; pi++) {
        const pz = puddles[pi], pd = Math.hypot((x - pz[0]) / (pz[2] * 1.1), (z - pz[1]) / (pz[3] * 1.1));
        if (pd < 1.0) pudFac = Math.min(pudFac, 0.22 + 0.78 * smooth(0.5, 1.0, pd));
      }
      // ── 패치 분포: 절제 — 큰 소음 패치가 높은 곳에만 + 거점 주변엔 조금 더 ──
      const patch = smooth(0.44, 0.70, p * 0.70 + m * 0.30);
      const breakup = smooth(0.22, 0.56, f * 0.72 + m * 0.28);
      let v = (site * (0.46 + 0.54 * patch) * 1.0 + patch * 0.17) * breakup * roadFac * pudFac;
      if (insideBld) v *= 0.0;
      if (inPlazaOval(x, z, 1.22) === false) v *= 0.64; // 광장 밖은 조금 더 절제
      v = clamp(v, 0, 1);
      if (v > 0.12) cover += 1;
      const val = Math.round(v * 255);
      data[i] = val; data[i + 1] = val; data[i + 2] = val; data[i + 3] = 255; i += 4;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.name = 'v483_mossMask';
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.userData.ownTexture = true;
  tex.needsUpdate = true;
  return { texture: tex, bounds: B, coverage: +(cover / (W * H)).toFixed(4) };
}

/* ── 이끼 블렌딩 주입(추가 오브젝트 0 · 드로우콜 그대로) ── */
const MOSS_KEY = 'tap483-moss-v1';
export function patchMossBlend(material, opts) {
  const o = opts || {};
  if (!material || material.userData.tapMoss) return material;
  material.userData.tapMoss = true;
  const B = o.bounds || MOSS_MASK_BOUNDS;
  const uniforms = {
    uTapMossMask: { value: o.texture },
    uTapMossOff: { value: new THREE.Vector2(B.minX, B.minZ) },
    uTapMossScale: { value: new THREE.Vector2(1 / (B.maxX - B.minX), 1 / (B.maxZ - B.minZ)) },
    // 월드 좌표 → 타운 로컬 좌표 역수(worldRoot 배율 1/1.5) — 마을 그룹이 worldRoot(scale 1.5) 아래에 있어
    //   modelMatrix 월드 xz 를 마스크 로컬 좌표계로 되돌려야 이끼 무늬가 분수·건물 위치에 정확히 맞는다.
    uTapMossRootInv: { value: o.rootInv === undefined ? 1.0 : o.rootInv },
    uTapMossStrength: { value: o.strength === undefined ? 1.0 : o.strength },
    uTapMossTint: { value: new THREE.Vector3(o.tint ? o.tint[0] : 0.92, o.tint ? o.tint[1] : 1.06, o.tint ? o.tint[2] : 0.56) },
    // 이끼 고유 알베도(선형) — 회색 석판 위에서도 은은한 올리브·습윤 이끼로 읽히게(형광 초록 아님)
    uTapMossColor: { value: new THREE.Vector3(o.mossColor ? o.mossColor[0] : 0.085, o.mossColor ? o.mossColor[1] : 0.125, o.mossColor ? o.mossColor[2] : 0.032) },
  };
  const prior = material.onBeforeCompile, priorKey = material.customProgramCacheKey;
  material.onBeforeCompile = function tapMossOnBeforeCompile(shader, renderer) {
    if (typeof prior === 'function') prior.call(this, shader, renderer);
    let vs = shader.vertexShader;
    if (vs.indexOf('varying vec2 vTapMossUv;') < 0) {
      vs = 'varying vec2 vTapMossUv;\nuniform vec2 uTapMossOff;\nuniform vec2 uTapMossScale;\nuniform float uTapMossRootInv;\n' + vs.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vTapMossUv = (((modelMatrix * vec4(position, 1.0)).xz * uTapMossRootInv) - uTapMossOff) * uTapMossScale;'
      );
    }
    shader.vertexShader = vs;
    shader.uniforms.uTapMossOff = uniforms.uTapMossOff;
    shader.uniforms.uTapMossScale = uniforms.uTapMossScale;
    shader.uniforms.uTapMossRootInv = uniforms.uTapMossRootInv;
    let fs = shader.fragmentShader;
    if (fs.indexOf('uTapMossMask') < 0 && fs.indexOf('#include <map_fragment>') >= 0) {
      fs = fs.replace('#include <common>',
        '#include <common>\nvarying vec2 vTapMossUv;\nuniform sampler2D uTapMossMask;\nuniform float uTapMossStrength;\nuniform vec3 uTapMossTint;\nuniform vec3 uTapMossColor;');
      fs = fs.replace('#include <map_fragment>',
        '#include <map_fragment>\n{\n  float tapM = clamp(texture2D(uTapMossMask, vTapMossUv).g * uTapMossStrength, 0.0, 1.0);\n  vec3 tapMossCol = mix(diffuseColor.rgb * uTapMossTint, uTapMossColor, 0.55);\n  diffuseColor.rgb = mix(diffuseColor.rgb, tapMossCol, tapM);\n}');
    }
    shader.fragmentShader = fs;
    shader.uniforms.uTapMossMask = uniforms.uTapMossMask;
    shader.uniforms.uTapMossStrength = uniforms.uTapMossStrength;
    shader.uniforms.uTapMossTint = uniforms.uTapMossTint;
    shader.uniforms.uTapMossColor = uniforms.uTapMossColor;
  };
  material.customProgramCacheKey = function tapMossCacheKey() {
    const base = typeof priorKey === 'function' ? String(priorKey.call(this)) : '';
    return base + '|' + MOSS_KEY;
  };
  material.needsUpdate = true;
  return material;
}

/* ── v4.8.3: 마을 바닥은 v4.7 SplatIBL 스플랫 재질(applySplatToFloor)이 실제로 보이므로
      그 재질에도 같은 이끼 마스크를 주입한다. (vSplatPosW 는 월드 좌표 · rootInv 로 타운 로컬 환산) ── */
let _activeTownMoss = null;
export function setActiveTownMoss(mask, opts) {
  if (!mask || !mask.texture) { _activeTownMoss = null; return null; }
  const o = opts || {};
  _activeTownMoss = {
    texture: mask.texture, bounds: mask.bounds,
    rootInv: o.rootInv === undefined ? 1.0 : o.rootInv,
    strength: o.strength === undefined ? 1.0 : o.strength,
    tint: o.tint || [0.92, 1.06, 0.56], mossColor: o.mossColor || [0.070, 0.098, 0.030],
  };
  return _activeTownMoss;
}
export function getActiveTownMoss() { return _activeTownMoss; }

export function patchSplatMoss(material, opts) {
  if (!material || !material.isMaterial || material.userData.tapSplatMoss) return material;
  const o = opts || _activeTownMoss;
  if (!o || !o.texture) return material;
  material.userData.tapSplatMoss = true;
  const B = o.bounds || MOSS_MASK_BOUNDS;
  const uniforms = {
    uTapMossMask: { value: o.texture },
    uTapMossOff: { value: new THREE.Vector2(B.minX, B.minZ) },
    uTapMossScale: { value: new THREE.Vector2(1 / (B.maxX - B.minX), 1 / (B.maxZ - B.minZ)) },
    uTapMossRootInv: { value: o.rootInv === undefined ? 1.0 : o.rootInv },
    uTapMossStrength: { value: o.strength === undefined ? 1.0 : o.strength },
    uTapMossTint: { value: new THREE.Vector3(o.tint ? o.tint[0] : 0.92, o.tint ? o.tint[1] : 1.06, o.tint ? o.tint[2] : 0.56) },
    uTapMossColor: { value: new THREE.Vector3(o.mossColor ? o.mossColor[0] : 0.085, o.mossColor ? o.mossColor[1] : 0.125, o.mossColor ? o.mossColor[2] : 0.032) },
  };
  const prior = material.onBeforeCompile, priorKey = material.customProgramCacheKey;
  material.onBeforeCompile = function tapSplatMossOnBeforeCompile(shader, renderer) {
    if (typeof prior === 'function') prior.call(this, shader, renderer);
    let fs = shader.fragmentShader;
    if (typeof fs !== 'string' || fs.indexOf('uTapMossMask') >= 0) return;
    const tag = 'diffuseColor.rgb = spAlb;';
    if (fs.indexOf(tag) < 0 || fs.indexOf('vSplatPosW') < 0) return;
    fs = 'uniform sampler2D uTapMossMask; uniform vec2 uTapMossOff; uniform vec2 uTapMossScale; uniform float uTapMossRootInv; uniform float uTapMossStrength; uniform vec3 uTapMossTint; uniform vec3 uTapMossColor;\n' + fs;
    fs = fs.replace(tag, tag + '\n{\n  vec2 tapUv = (((vSplatPosW.xz * uTapMossRootInv) - uTapMossOff) * uTapMossScale);\n  float tapM = clamp(texture2D(uTapMossMask, tapUv).g * uTapMossStrength, 0.0, 1.0);\n  vec3 tapMossCol = mix(diffuseColor.rgb * uTapMossTint, uTapMossColor, 0.55);\n  diffuseColor.rgb = mix(diffuseColor.rgb, tapMossCol, tapM);\n}');
    shader.fragmentShader = fs;
    shader.uniforms.uTapMossMask = uniforms.uTapMossMask;
    shader.uniforms.uTapMossOff = uniforms.uTapMossOff;
    shader.uniforms.uTapMossScale = uniforms.uTapMossScale;
    shader.uniforms.uTapMossRootInv = uniforms.uTapMossRootInv;
    shader.uniforms.uTapMossStrength = uniforms.uTapMossStrength;
    shader.uniforms.uTapMossTint = uniforms.uTapMossTint;
    shader.uniforms.uTapMossColor = uniforms.uTapMossColor;
  };
  material.customProgramCacheKey = function tapSplatMossCacheKey() {
    const base = typeof priorKey === 'function' ? String(priorKey.call(this)) : '';
    return base + '|' + MOSS_KEY;
  };
  material.needsUpdate = true;
  return material;
}

/* ═══════════════════════════════════════════════════════════════
   2. 모서리 부드럽게 — 곡률(프레넬) 림 하이라이트 주입
   ═══════════════════════════════════════════════════════════════ */
const RIM_KEY = 'tap483-rim-v1';
export function createCornerRimUniforms(opts) {
  const o = opts || {};
  const col = new THREE.Color(o.colorHex === undefined ? 0x9aa6dd : o.colorHex);
  return {
    uTapRimColor: { value: col },
    uTapRimIntensity: { value: o.intensity === undefined ? 0.13 : o.intensity },
    uTapRimPower: { value: o.power === undefined ? 2.6 : o.power },
  };
}
export function patchCornerSoft(material, rimUniforms) {
  if (!material || !material.isMaterial || material.userData.tapRim) return material;
  if (!rimUniforms || !rimUniforms.uTapRimColor) return material;
  material.userData.tapRim = true;
  const prior = material.onBeforeCompile, priorKey = material.customProgramCacheKey;
  material.onBeforeCompile = function tapRimOnBeforeCompile(shader, renderer) {
    if (typeof prior === 'function') prior.call(this, shader, renderer);
    let fs = shader.fragmentShader;
    if (typeof fs !== 'string' || fs.indexOf('#include <lights_fragment_end>') < 0) return;
    if (fs.indexOf('uTapRimIntensity') < 0) {
      fs = fs.replace('#include <common>',
        '#include <common>\nuniform vec3 uTapRimColor;\nuniform float uTapRimIntensity;\nuniform float uTapRimPower;');
      fs = fs.replace('#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n{\n  vec3 tapRn = normalize(normal);\n  vec3 tapRv = normalize(geometryViewDir);\n  float tapF = pow(clamp(1.0 - clamp(dot(tapRn, tapRv), 0.0, 1.0), 0.0, 1.0), max(0.5, uTapRimPower));\n  reflectedLight.directDiffuse += uTapRimColor * (uTapRimIntensity * tapF);\n}');
    }
    shader.fragmentShader = fs;
    shader.uniforms.uTapRimColor = rimUniforms.uTapRimColor;
    shader.uniforms.uTapRimIntensity = rimUniforms.uTapRimIntensity;
    shader.uniforms.uTapRimPower = rimUniforms.uTapRimPower;
  };
  material.customProgramCacheKey = function tapRimCacheKey() {
    const base = typeof priorKey === 'function' ? String(priorKey.call(this)) : '';
    return base + '|' + RIM_KEY;
  };
  material.needsUpdate = true;
  return material;
}

/* ═══════════════════════════════════════════════════════════════
   3. GPU 풀 — InstancedMesh 1드로우콜 · 바람 · 거리 컬링 · 절제 배치
   ═══════════════════════════════════════════════════════════════ */
/* 절제된 배치 계획 — 담장 모서리·건물 구석·나무 뿌리·길가 가장자리·분수/성문 둘레만 */
export function planGrassTufts(LAY) {
  const rng = rng32(0x6a5533);
  const out = [];
  const push = (x, z, hMin, hMax) => {
    // 도로 중앙·물웅덩이·건물 내부 회피
    if (roadEdgeDist(LAY, x, z) < 0.18) return;
    for (let i = 0; i < LAY.puddles.length; i++) {
      const p = LAY.puddles[i];
      if (Math.hypot((x - p[0]) / (p[2] * 1.05), (z - p[1]) / (p[3] * 1.05)) < 1.0) return;
    }
    for (let i = 0; i < LAY.buildings.length; i++) {
      const b = LAY.buildings[i], l = worldToLocal(b, x, z);
      if (Math.abs(l.x) < b.w * 0.5 + 0.06 && Math.abs(l.z) < b.d * 0.5 + 0.06) return;
    }
    out.push({
      x: +x.toFixed(3), z: +z.toFixed(3),
      h: +(hMin * 1.28 + rng() * (hMax - hMin) * 1.3).toFixed(3),
      rot: +(rng() * TAU).toFixed(3),
      w: +(0.92 + rng() * 0.46).toFixed(3),
      tint: +(0.9 + rng() * 0.22).toFixed(3),
    });
  };
  // ① 나무 뿌리 주변(나무당 2포기, 서로 다른 각도)
  for (let i = 0; i < LAY.trees.length; i++) {
    const t = LAY.trees[i];
    const a0 = rng() * TAU;
    for (let k = 0; k < 2; k++) {
      const a = a0 + k * (2.3 + rng() * 0.9), r = (0.52 + rng() * 0.32) * t[2];
      push(t[0] + Math.cos(a) * r, t[1] + Math.sin(a) * r, 0.17, 0.30);
    }
  }
  // ② 건물 모서리 바깥(건물당 2~3포기 — 앞·옆 모서리 위주)
  for (let bi = 0; bi < LAY.buildings.length; bi++) {
    const b = LAY.buildings[bi];
    const corners = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
    const order = [0, 2, 1, 3];
    const n = bi % 2 === 0 ? 2 : 3;
    for (let k = 0; k < n; k++) {
      const c = corners[order[k]];
      const lx = c[0] * (b.w * 0.5 + 0.16 + rng() * 0.22), lz = c[1] * (b.d * 0.5 + 0.16 + rng() * 0.22);
      const wp = localToWorld(b, lx, lz);
      push(wp.x, wp.z, 0.16, 0.27);
    }
  }
  // ③ 북쪽 성벽 밑 — 성문 북쪽 길(x≈0) 비켜 군데군데
  for (let k = 0; k < 14; k++) {
    const x = -17.5 + k * 2.7 + (rng() - 0.5) * 1.1;
    if (Math.abs(x) < 1.7) continue;
    if (rng() < 0.24) continue; // 군데군데만
    push(x, -21.72 + rng() * 0.32, 0.15, 0.26);
  }
  // ④ 분수 둘레(분수 받침 지대 바깥 1.68m 4곳)
  for (let k = 0; k < 4; k++) {
    const a = 0.55 + k * (TAU / 4) + (rng() - 0.5) * 0.35;
    push(LAY.well.x + Math.cos(a) * 1.68, LAY.well.z + Math.sin(a) * 1.68, 0.14, 0.22);
  }
  // ⑤ 길가 가장자리 — 광장 석판 밖 구간에만
  for (let r = 0; r < LAY.roads.length; r++) {
    const rd = LAY.roads[r];
    for (let q = 0; q < rd.pts.length - 1; q++) {
      const a = rd.pts[q], b = rd.pts[q + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.floor(segLen / 5.2));
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 0.5);
        const mx = lerp(a[0], b[0], t), mz = lerp(a[1], b[1], t);
        if (inPlazaOval(mx, mz, 1.06)) continue;
        const nx = -(b[1] - a[1]) / Math.max(1e-4, segLen), nz = (b[0] - a[0]) / Math.max(1e-4, segLen);
        const side = (s + q + r) % 2 === 0 ? 1 : -1;
        const off = rd.width * 0.5 + 0.12 + rng() * 0.24;
        if (rng() < 0.35) continue;
        push(mx + nx * off * side, mz + nz * off * side, 0.15, 0.26);
      }
    }
  }
  // ⑥ 서쪽 성문·동쪽 규열 포탈 둘레
  const gate = LAY.gate, portal = LAY.portal;
  push(gate.x + 1.5, gate.z + 1.65, 0.15, 0.24); push(gate.x + 1.9, gate.z - 1.7, 0.14, 0.22);
  push(portal.x - 0.5, portal.z + 1.55, 0.15, 0.24); push(portal.x + 1.4, portal.z - 1.35, 0.14, 0.22);
  return out;
}

function buildTuftGeometry() {
  const P = [], N = [], C = [], Hh = [], I = [];
  const rnd = rng32(0x7a11);
  const BLADES = 5;
  for (let b = 0; b < BLADES; b++) {
    const ang = (b / BLADES) * TAU + rnd() * 0.7;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const px = -dz, pz = dx;
    const baseR = 0.02 + rnd() * 0.035;
    const bx = dx * baseR, bz = dz * baseR;
    const lean = 0.10 + rnd() * 0.16;
    const w0 = 0.048 + rnd() * 0.02;
    const hBlade = 0.72 + rnd() * 0.28; // 상대 높이(인스턴스 scaleY 가 실제 높이)
    const rows = [0, 0.52, 1.0];
    const base = P.length / 3;
    for (let r = 0; r < rows.length; r++) {
      const t = rows[r], y = t * hBlade;
      const bend = lean * t * t;
      const cx = bx + dx * bend, cz = bz + dz * bend;
      const hw = w0 * (1 - t * 0.86) * (r === 0 ? 1.0 : 1.0);
      const shade = 0.30 + 0.7 * t; // 뿌리 어둡게 → 끝 밝게
      for (let s = -1; s <= 1; s += 2) {
        P.push(cx + px * hw * s, y, cz + pz * hw * s);
        N.push(dx * 0.35, 0.9, dz * 0.35);
        C.push(0.115 * shade, 0.106 * shade, 0.046 * shade); // v91 — 마을 따뜻한 올리브·골든 풀(기존 쿨 그린 0.085/0.112/0.050)
        Hh.push(t);
      }
      if (r < rows.length - 1) {
        const a = base + r * 2;
        I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aTapH', new THREE.Float32BufferAttribute(Hh, 1));
  g.setIndex(I);
  g.normalizeNormals();
  g.computeBoundingSphere();
  g.name = 'v483_grassTuftGeo';
  return g;
}

export function createTownGrass(LAY, opts) {
  const o = opts || {};
  const plan = planGrassTufts(LAY);
  const geo = buildTuftGeometry();
  const mat = new THREE.MeshStandardMaterial({
    name: 'v483_grassMat', color: 0xffffff, roughness: 0.96, metalness: 0.0,
    side: THREE.DoubleSide, vertexColors: true, transparent: false, depthWrite: true,
  });
  mat.userData.ownMaterial = true;
  const uni = {
    uTapTime: { value: 0 },
    uTapWindAmp: { value: 0.085 },
    uTapWindHz: { value: 0.33 },
    uTapCullNear: { value: 27.0 },
    uTapCullFar: { value: 46.0 },
  };
  mat.onBeforeCompile = function tapGrassOnBeforeCompile(shader) {
    shader.uniforms.uTapTime = uni.uTapTime;
    shader.uniforms.uTapWindAmp = uni.uTapWindAmp;
    shader.uniforms.uTapWindHz = uni.uTapWindHz;
    shader.uniforms.uTapCullNear = uni.uTapCullNear;
    shader.uniforms.uTapCullFar = uni.uTapCullFar;
    shader.vertexShader = 'uniform float uTapTime;\nuniform float uTapWindAmp;\nuniform float uTapWindHz;\nuniform float uTapCullNear;\nuniform float uTapCullFar;\nattribute float aTapH;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '{',
        '  vec3 tapBase = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  float tapDist = distance(cameraPosition, tapBase);',
        '  float tapFade = 1.0 - smoothstep(uTapCullNear, uTapCullFar, tapDist);',
        '  float tapH2 = clamp(aTapH, 0.0, 1.0);',
        '  float tapPh = tapBase.x * 0.37 + tapBase.z * 0.29;',
        '  float tapW = uTapTime * uTapWindHz * 6.2831853;',
        '  float tapWave = sin(tapW + tapPh) + 0.38 * sin(tapW * 2.07 + tapPh * 1.7 + 1.3);',
        '  float tapSw = tapWave * uTapWindAmp * tapH2 * tapH2 * tapFade;',
        '  vec3 tapDelta = vec3(tapSw, 0.0, tapSw * 0.35);',
        '  mat3 tapA = mat3(instanceMatrix);',
        '  vec3 tapL = vec3(dot(tapA[0], tapDelta), dot(tapA[1], tapDelta), dot(tapA[2], tapDelta)) / max(1e-6, dot(tapA[0], tapA[0]));',
        '  transformed += tapL;',
        '  transformed *= tapFade;',
        '}',
        '#endif',
      ].join('\n'));
  };
  mat.customProgramCacheKey = function tapGrassCacheKey() { return 'tap483-grass-v1'; };

  const n = plan.length;
  const inst = new THREE.InstancedMesh(geo, mat, n);
  inst.name = 'v483_TownGrass';
  inst.castShadow = false; inst.receiveShadow = false;
  inst.frustumCulled = true;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const t = plan[i];
    _p.set(t.x, 0.012, t.z);
    _e.set(0, t.rot, 0); _q.setFromEuler(_e);
    _s.set(t.w, t.h, t.w);
    _m.compose(_p, _q, _s);
    inst.setMatrixAt(i, _m);
    _c.setRGB(t.tint, t.tint * 0.985, t.tint * 0.80); // v91 — 마을 따뜻한 올리브·골든 색조
    inst.setColorAt(i, _c);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  if (inst.computeBoundingSphere) inst.computeBoundingSphere();
  else { geo.computeBoundingSphere(); }
  return {
    mesh: inst, material: mat, count: n,
    tris: Math.floor(I_COUNT(geo) * n), drawCalls: 1,
    update(t) { uni.uTapTime.value = t; },
    setCull(near, far) { uni.uTapCullNear.value = near; uni.uTapCullFar.value = far; },
    dispose() { /* group disposeObject 가 처리 */ },
  };
}
function I_COUNT(g) { return g.index ? g.index.count / 3 : (g.attributes.position.count / 3); }

/* ═══════════════════════════════════════════════════════════════
   4. 초경량 FXAA + 감성 그레이드 셰이더 (컴포저 끝 1패스)
   ═══════════════════════════════════════════════════════════════ */
export const FXAA_GRADE_SHADER = {
  name: 'TapFxaaGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uGrade: { value: 1.0 },
    uFxaa: { value: 1.0 },
    uExposure: { value: 1.0 },
  },
  vertexShader: [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}',
  ].join('\n'),
  fragmentShader: [
    'uniform sampler2D tDiffuse;',
    'uniform vec2 uResolution;',
    'uniform float uGrade;',
    'uniform float uFxaa;',
    'uniform float uExposure;',
    'varying vec2 vUv;',
    'vec3 tapFxaa(vec2 uv) {',
    '  vec2 rcp = uResolution;',
    '  vec3 rgbNW = texture2D(tDiffuse, uv + vec2(-1.0, -1.0) * rcp).rgb;',
    '  vec3 rgbNE = texture2D(tDiffuse, uv + vec2( 1.0, -1.0) * rcp).rgb;',
    '  vec3 rgbSW = texture2D(tDiffuse, uv + vec2(-1.0,  1.0) * rcp).rgb;',
    '  vec3 rgbSE = texture2D(tDiffuse, uv + vec2( 1.0,  1.0) * rcp).rgb;',
    '  vec3 rgbM  = texture2D(tDiffuse, uv).rgb;',
    '  vec3 luma = vec3(0.299, 0.587, 0.114);',
    '  float lumaNW = dot(rgbNW, luma), lumaNE = dot(rgbNE, luma);',
    '  float lumaSW = dot(rgbSW, luma), lumaSE = dot(rgbSE, luma);',
    '  float lumaM  = dot(rgbM,  luma);',
    '  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));',
    '  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));',
    '  vec2 dir = vec2(-((lumaNW + lumaNE) - (lumaSW + lumaSE)), ((lumaNW + lumaSW) - (lumaNE + lumaSE)));',
    '  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * (1.0 / 8.0)), 1.0 / 128.0);',
    '  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);',
    '  dir = min(vec2(8.0, 8.0), max(vec2(-8.0, -8.0), dir * rcpDirMin)) * rcp;',
    '  vec3 rgbA = 0.5 * (texture2D(tDiffuse, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, uv + dir * (2.0 / 3.0 - 0.5)).rgb);',
    '  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tDiffuse, uv + dir * -0.5).rgb + texture2D(tDiffuse, uv + dir * 0.5).rgb);',
    '  float lumaB = dot(rgbB, luma);',
    '  return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;',
    '}',
    'vec3 tapGrade(vec3 c, float amt) {',
    '  c = clamp(c, 0.0, 1.0);',
    '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
    '  vec3 g = mix(vec3(l), c, 0.94);',                 // 채도 -6% (한 톤 절제)
    '  vec3 shadowTint = vec3(0.964, 0.982, 1.048);',    // 쿨 블루-바이올렛 그림자
    '  vec3 highTint = vec3(1.040, 1.016, 0.968);',      // 샴페인 웜 하이라이트
    '  vec3 tint = mix(shadowTint, highTint, smoothstep(0.06, 0.86, l));',
    '  g = g * mix(vec3(1.0), tint, amt) * mix(1.0, 1.018, amt);',
    '  g += vec3(0.0, 0.003, 0.010) * (1.0 - smoothstep(0.0, 0.32, l)) * amt;',
    '  return clamp(g, 0.0, 1.0);',
    '}',
    'vec3 tapACES(vec3 color) {',
    '  color = max(vec3(0.0), color);',
    '  const mat3 m1 = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);',
    '  const mat3 m2 = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);',
    '  vec3 v = m1 * color;',
    '  vec3 a = v * (v + 0.0245786) - 0.000090537;',
    '  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;',
    '  return clamp(m2 * (a / b), 0.0, 1.0);',
    '}',
    'vec3 tapSrgb(vec3 c) {',
    '  c = clamp(c, 0.0, 1.0);',
    '  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));',
    '}',
    'void main() {',
    '  vec3 col = (uFxaa > 0.5) ? tapFxaa(vUv) : texture2D(tDiffuse, vUv).rgb;',
    '  #ifdef TAP_LDR_TONEMAP',
    '    col = tapACES(col * uExposure / 0.6);',
    '    col = tapSrgb(col);',
    '  #endif',
    '  col = tapGrade(col, uGrade);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n'),
};

/* LDR(iOS) 경로 전용 셰이더 — scene→RGBA8 RT(선형·클램프) → ACES+노출+sRGB+FXAA+그레이드 */
export function createLdrFxaaPassMaterial(tonemap) {
  const shader = FXAA_GRADE_SHADER;
  const mat = new THREE.ShaderMaterial({
    name: 'tap483_ldrFxaaGrade',
    uniforms: {
      tDiffuse: { value: null },
      uResolution: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      uGrade: { value: 1.0 },
      uFxaa: { value: 1.0 },
      uExposure: { value: 1.55 },
    },
    defines: tonemap ? { TAP_LDR_TONEMAP: '' } : {},
    vertexShader: shader.vertexShader,
    fragmentShader: shader.fragmentShader,
    depthTest: false, depthWrite: false,
  });
  return mat;
}

/* ═══════════════════════════════════════════════════════════════
   5. iOS/모바일 안전 초경량 LDR FXAA 파이프라인 (HalfFloat·Bloom 미사용)
   ═══════════════════════════════════════════════════════════════ */
export function createLdrFxaaPipeline(renderer, opts) {
  const o = opts || {};
  const scene = o.scene, camera = o.camera;
  let rt = null, quadScene = null, quadCam = null, quadMesh = null, mat = null, geo = null;
  let active = false, disposed = false, failed = null, w = 1, h = 1;
  let renders = 0, fallbacks = 0;
  try {
    rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: true, stencilBuffer: false,
    });
    rt.texture.name = 'tap483_ldrFxaaRT';
    mat = createLdrFxaaPassMaterial(true);
    geo = new THREE.PlaneGeometry(2, 2);
    quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quadScene = new THREE.Scene();
    quadMesh = new THREE.Mesh(geo, mat);
    quadMesh.frustumCulled = false;
    quadScene.add(quadMesh);
    // FBO 완결성 사전 확인 — 미완결이면 직접 렌더 폴백
    const gl = renderer.getContext();
    const prev = renderer.getRenderTarget ? renderer.getRenderTarget() : null;
    renderer.setRenderTarget(rt);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    renderer.setRenderTarget(prev || null);
    active = st === gl.FRAMEBUFFER_COMPLETE;
    if (!active) failed = 'fbo-incomplete:' + st;
  } catch (e) { active = false; failed = 'init:' + String(e && e.message || e); }

  const handle = {
    get active() { return active && !disposed; },
    get failed() { return failed; },
    setSize(nw, nh) {
      w = Math.max(1, Math.floor(nw)); h = Math.max(1, Math.floor(nh));
      if (rt) rt.setSize(w, h);
      if (mat) mat.uniforms.uResolution.value.set(1 / w, 1 / h);
    },
    getPostFxState() {
      if (!handle.active || !mat || !mat.uniforms.uFxaa || !mat.uniforms.uGrade) return null;
      const fxaa = mat.uniforms.uFxaa.value, grade = mat.uniforms.uGrade.value;
      return (fxaa === 0 || fxaa === 1) && Number.isFinite(grade) ? { fxaa: fxaa === 1, grade } : null;
    },
    setGrade(g) {
      if (!handle.active || !mat || !mat.uniforms.uGrade) return false;
      const value = clamp(+g || 0, 0, 1);
      mat.uniforms.uGrade.value = value;
      return mat.uniforms.uGrade.value === value;
    },
    setFxaa(v) {
      if (!handle.active || !mat || !mat.uniforms.uFxaa) return false;
      const value = v ? 1 : 0;
      mat.uniforms.uFxaa.value = value;
      return mat.uniforms.uFxaa.value === value;
    },
    /** 장면→LDR RT→(ACES+sRGB+FXAA+그레이드) 화면. 예외 시 active=false 후 false 반환(호출부 직접 렌더 폴백) */
    render(exposure) {
      if (!handle.active) return false;
      try {
        const prevAuto = renderer.autoClear;
        renderer.setRenderTarget(rt);
        renderer.setClearColor(o.clearColor !== undefined ? o.clearColor : 0x06070b, 1);
        renderer.clear();
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        mat.uniforms.tDiffuse.value = rt.texture;
        mat.uniforms.uExposure.value = exposure || renderer.toneMappingExposure || 1.55;
        renderer.render(quadScene, quadCam);
        renderer.autoClear = prevAuto;
        renders += 1;
        return true;
      } catch (e) {
        failed = 'render:' + String(e && e.message || e);
        active = false; fallbacks += 1;
        try { renderer.setRenderTarget(null); } catch (e2) { /* noop */ }
        return false;
      }
    },
    getStats() { return { active: handle.active, failed, size: [w, h], renders, fallbacks, type: 'RGBA8' }; },
    dispose() {
      if (disposed) return; disposed = true; active = false;
      try { if (rt) rt.dispose(); } catch (e) { /* noop */ }
      try { if (geo) geo.dispose(); } catch (e) { /* noop */ }
      try { if (mat) mat.dispose(); } catch (e) { /* noop */ }
      try { if (quadScene) quadScene.clear(); } catch (e) { /* noop */ }
    },
  };
  return handle;
}

export default {
  TOWN_ART_POLISH_SPEC, MOSS_MASK_BOUNDS, buildMossMask, patchMossBlend,
  createCornerRimUniforms, patchCornerSoft, planGrassTufts, createTownGrass,
  FXAA_GRADE_SHADER, createLdrFxaaPassMaterial, createLdrFxaaPipeline,
};
