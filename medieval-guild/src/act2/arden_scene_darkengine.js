/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴 외성 대도시 · 내성 성채 1차 씬
   arden_scene_darkengine.js  (2026-12-28 · 신규 격리 모듈 · 기존 act1.html 0줄 충돌)

   구성
     ① 내성 성채   : castle_kit_darkengine createCastleComposition (ironclad · 아덴 왕실 색 보정)
                     · 깊은 석재 해자(환상) · 쇠사슬 목조 도개교(평시 하강 t=0.35) · 문짝 닫힘
                     · 쇠창살(portcullis)은 키트 것 숨김 → b25-arden-portcullis GLB 로 내려진 상태
                     · 오른쪽 성벽 밑 지하수로 출구 = b25-arden-waterway-grate (녹슨 쇠창살)
     ② 외성 대도시 : 운하(해자와 연결되는 도시 수로) + b25 아치 인도교 2기 · 나룻배
                     + 반목조 가옥 24채(다크엔진 절차 PBR 배치) + 노점·가로등·게시판·여관 간판·대장간·수레
                     + 시장 광장 · 외성 성벽 · 남문 · 경비병(경비대장·석궁병)·학자
     ③ 반환 API   : group · ready(Promise) · update(dt) · colliders · pois · anchors · stats · dispose
   좌표 정본: notes/darksalt-world-coords.md — arden_outer(+6,0,0) 남쪽(+Z) = 외성 대도시, 북쪽(−Z) = 내성 해자·성문.
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCastleComposition, CASTLE_STANDARD, castleTerrainHeight } from './castle_kit_darkengine.js';

export const MODULE_ID = 'arden_scene_darkengine';
export const MODULE_VERSION = '1.1.0'; // 2차 폴리시: GLSL 물 셰이더 · 판석 코블스톤 · 지하수로 터널 · 경량화

/* ── 단일 배치 기준표 (초안 좌표 → QA·미니맵·충돌이 같은 표를 읽는다) ── */
export const ARDEN_LAYOUT = Object.freeze({
  groundY: 0.30,
  city: Object.freeze({ x0: -56, x1: 56, z0: 35.55, z1: 102 }),
  canal: Object.freeze({ x: 19, half: 3.1, waterY: -1.25, bedY: -2.2, wallY: -2.75 }),
  bridges: Object.freeze([48, 64]),
  bridgeLength: 6.8, bridgeWidth: 2.49,
  plaza: Object.freeze({ x: -13, z: 58, w: 20, d: 18 }),
  gate: Object.freeze({ x: 0, z: 20.2, front: 23.4, stopZ: 24.55, bridgeTip: 35.9 }),
  waterway: Object.freeze({ x: 19, z: 27.55, headwallZ0: 25.6, headwallZ1: 26.8 }),
  spawn: Object.freeze({ x: 0, z: 74, yaw: Math.PI }),
  island: Object.freeze({ halfW: 30.5, halfD: 25.5, r: 7.0, moatW: 10 })
});

const G = ARDEN_LAYOUT.groundY;
const B25 = './assets/models/batch25/';
const B24 = './assets/models/batch24/';

/* ═════════════════════════════════════════════════════════════════════════════
   0. 절차 노이즈 · 신규 텍스처 페인터 (Math.random 0 · 외부 이미지/CDN 0 · 결정론)
   ═════════════════════════════════════════════════════════════════════════════ */
function mod(a, n) { return ((a % n) + n) % n; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function hash2i(x, y, seed) {
  let h = Math.imul((x | 0) + 1013, 374761393) ^ Math.imul((y | 0) + 7919, 668265263) ^ Math.imul((seed | 0) + 17, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return ((h >>> 0) % 100003) / 100003;
}
/** 타일링 가능한 값 노이즈 (period 격자 주기) */
function tileNoise(u, v, period, seed) {
  const x = u * period, y = v * period;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const xa = mod(x0, period), xb = mod(x0 + 1, period), ya = mod(y0, period), yb = mod(y0 + 1, period);
  const a = hash2i(xa, ya, seed), b = hash2i(xb, ya, seed), c = hash2i(xa, yb, seed), d = hash2i(xb, yb, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function tileFbm(u, v, period, seed, oct = 3) {
  let s = 0, amp = 1, norm = 0, p = period;
  for (let o = 0; o < oct; o++) { s += amp * tileNoise(u, v, p, seed + o * 131); norm += amp; amp *= 0.5; p *= 2; }
  return s / norm;
}

/* ── ① 아덴 외성 돌길 — 부정형 판석/코블스톤 절차 PBR (동글동글 점박이 교체) ──
   타일러블 Worley(부정형 석재) + 흙 줄눈 + 미세 이끼·모래 먼지 + 미세 알갱이. */
function paintArdenFlagstone(u, v, seed = 7411) {
  const G = 6;                       // 4m 타일당 6×6 부정형 판석 (석재 ~0.67m)
  const gx = u * G, gy = v * G;
  const cx = Math.floor(gx), cy = Math.floor(gy);
  let f1 = 9, f2 = 9, cid = 0, ox1 = 0, oy1 = 0;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const nx = cx + ox, ny = cy + oy;
    const wxn = mod(nx, G), wyn = mod(ny, G);
    const jx = 0.16 + 0.68 * hash2i(wxn, wyn, seed + 3);
    const jy = 0.16 + 0.68 * hash2i(wxn, wyn, seed + 17);
    const dx = gx - (nx + jx), dy = gy - (ny + jy);
    const d = Math.hypot(dx, dy);
    if (d < f1) { f2 = f1; f1 = d; cid = wxn + wyn * G + 1; ox1 = dx; oy1 = dy; }
    else if (d < f2) f2 = d;
  }
  const edge = f2 - f1;              // 0 = 두 석재 경계
  const nMacro = tileFbm(u, v, 4, seed + 21, 2);
  const nMid = tileFbm(u, v, 12, seed + 33, 2);
  const nFine = tileFbm(u, v, 44, seed + 45, 2);
  const jointW = 0.030 + 0.032 * nMid + 0.018 * nMacro;
  const jointT = 1 - smoothT(jointW, jointW + 0.048, edge);
  // 석재 색 — 따뜻한 화강암/사암 팔레트 (석재별 색조 편차)
  const pal = [
    [0.60, 0.565, 0.505], [0.535, 0.515, 0.475], [0.635, 0.585, 0.495],
    [0.49, 0.475, 0.445], [0.58, 0.54, 0.46], [0.56, 0.53, 0.50]
  ];
  const r1 = hash2i(cid, 11, seed + 5), r2 = hash2i(cid, 23, seed + 9), r3 = hash2i(cid, 37, seed + 13);
  const pa = pal[Math.floor(r1 * pal.length) % pal.length], pb = pal[Math.floor(r2 * pal.length) % pal.length];
  const mixv = 0.35 * r3;
  const baseR = pa[0] + (pb[0] - pa[0]) * mixv, baseG = pa[1] + (pb[1] - pa[1]) * mixv, baseB = pa[2] + (pb[2] - pa[2]) * mixv;
  const bevel = smoothT(0.0, 0.17, edge);                 // 경계→중앙으로 들린 면취
  const tilt = 1 + (ox1 * 0.06 + oy1 * 0.09) * 0.6;       // 석재별 미세 기울기
  let shade = (0.83 + 0.17 * bevel) * (0.90 + 0.2 * nMacro) * (0.93 + 0.14 * nMid) * (0.96 + 0.08 * nFine) * (0.87 + 0.26 * r2) * tilt;
  let sr = baseR * shade + (nFine - 0.5) * 0.055, sg = baseG * shade + (nFine - 0.5) * 0.05, sb = baseB * shade + (nFine - 0.5) * 0.04;
  // 줄눈 가까이 모래·흙 먼지가 옅게 스민다
  const dustT = (1 - bevel) * clamp01((tileFbm(u, v, 7, seed + 55, 2) - 0.42) * 1.8) * 0.55;
  sr += (0.40 - sr) * dustT; sg += (0.35 - sg) * dustT; sb += (0.27 - sb) * dustT;
  // 줄눈 — 어두운 흙 + 물기 있는 곳에 미세 이끼
  const jn = 0.86 + 0.32 * nMid;
  let jr = 0.30 * jn, jg = 0.26 * jn, jb = 0.205 * jn;
  const mossT = clamp01((tileFbm(u, v, 5, seed + 77, 2) - 0.56) * 2.6) * (0.55 + 0.45 * nFine);
  jr += (0.195 - jr) * mossT * 0.75; jg += (0.25 - jg) * mossT * 0.75; jb += (0.12 - jb) * mossT * 0.75;
  const r = sr + (jr - sr) * jointT, g = sg + (jg - sg) * jointT, b = sb + (jb - sb) * jointT;
  // 높이 — 석재 상판 들림 · 줄눈 골 · 알갱이
  const hs = 0.34 + 0.5 * bevel + 0.09 * (nMid - 0.5) + 0.05 * (nFine - 0.5);
  const hj = 0.10 + 0.08 * nMid + 0.05 * nFine;
  const h = hs + (hj - hs) * jointT;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}
function smoothT(a, b, x) { const t = clamp01((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); }
function makeArdenCobbleTextures(size = 512) {
  const rgba = new Uint8Array(size * size * 4), hbuf = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const c = paintArdenFlagstone((x + 0.5) / size, v);
      const i = (y * size + x) * 4;
      rgba[i] = Math.round(c[0] * 255); rgba[i + 1] = Math.round(c[1] * 255); rgba[i + 2] = Math.round(c[2] * 255); rgba[i + 3] = 255;
      const h = Math.round(c[3] * 255); hbuf[i] = hbuf[i + 1] = hbuf[i + 2] = h; hbuf[i + 3] = 255;
    }
  }
  const cvOf = (buf) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); img.data.set(buf); ctx.putImageData(img, 0, 0);
    return cv;
  };
  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 4, 1 / 4);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
    return t;
  };
  return { map: mk(cvOf(rgba), true), bumpMap: mk(cvOf(hbuf), false), size };
}

/* ── ② 물 셰이더 — 실시간 GLSL (외부 텍스처 0 · 절차 노이즈 캔버스 1장) ──
   이중 방향 흐름 잔물결 · 깊이/호안 그라데이션 · 프레넬 하늘·햇빛 반사 · 은은한 스페큘러 · 호안/창살/교각 포말. */
function makeWaterNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    H[y * size + x] = tileFbm((x + 0.5) / size, (y + 0.5) / size, 6, 4711, 4);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xm = (x - 1 + size) % size, xp = (x + 1) % size, ym = (y - 1 + size) % size, yp = (y + 1) % size;
    const dx = (H[y * size + xp] - H[y * size + xm]) * 7.0;
    const dy = (H[yp * size + x] - H[ym * size + x]) * 7.0;
    const i = (y * size + x) * 4;
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    data[i] = Math.round(clamp01(0.5 + dx) * 255);
    data[i + 1] = Math.round(clamp01(0.5 + dy) * 255);
    data[i + 2] = Math.round(clamp01(H[y * size + x]) * 255);
    data[i + 3] = Math.round(clamp01(tileFbm(u, v, 24, 9137, 2)) * 255);
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); img.data.set(data); ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 2; tex.needsUpdate = true;
  return tex;
}

const WATER_VERT = /* glsl */`
#include <fog_pars_vertex>
varying vec3 vWatWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWatWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const WATER_FRAG = /* glsl */`
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uFoam;
uniform float uWave;
varying vec3 vWatWorld;
#include <fog_pars_fragment>

float watRectSD(vec2 p, vec2 hs, float r) {
  vec2 q = abs(p) - (hs - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// 해석적 수심 0..1 — 해자(섬 둘레 사인 단면) + 외성 운하(수로 양끝 0 → 중앙 1)
float watDepth01(vec2 p) {
  float sd = watRectSD(p, vec2(30.5, 25.5), 7.0);
  float t = clamp(sd / 10.0, 0.0, 1.0);
  float moat = (sd > 0.0 && sd < 10.0) ? pow(max(sin(3.14159265 * t), 0.0), 0.85) : 0.0;
  float e = 2.55 - abs(p.x - 19.0);
  float canal = smoothstep(34.0, 35.8, p.y) * smoothstep(0.0, 1.25, e);
  return clamp(max(moat, canal), 0.0, 1.0);
}
void main() {
  vec2 p = vWatWorld.xz;
  float depth = watDepth01(p);

  // 이중 방향 흐름 잔물결 — 주류는 남쪽(+Z)으로 길게 늘어진 줄무늬 흐름, 교차 잔파는 다른 방향으로
  vec2 fl = vec2(0.0, 1.0);
  vec3 nA = texture2D(uNoise, vec2(p.x * 0.200, p.y * 0.095) + fl * uTime * 0.055).rgb;
  vec3 nB = texture2D(uNoise, p * 0.42 + vec2(0.50, 0.30) * uTime * 0.042).rgb;
  vec3 nC = texture2D(uNoise, p * 0.85 + fl * uTime * 0.130).rgb;
  vec2 g = (nA.rg * 2.0 - 1.0) * 0.54 + (nB.rg * 2.0 - 1.0) * 0.42 + (nC.rg * 2.0 - 1.0) * 0.22;
  float rough = mix(0.45, 1.0, depth);
  vec3 N = normalize(vec3(g.x * uWave * rough, 1.0, g.y * uWave * rough));

  vec3 V = normalize(cameraPosition - vWatWorld);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 5.0);

  // 깊이 그라데이션 — 호안·석벽 근처 얕은 청록 → 중앙 깊은 다크 틸/남청
  vec3 body = mix(uShallow, uMid, smoothstep(0.01, 0.30, depth));
  body = mix(body, uDeep, smoothstep(0.32, 0.95, depth));
  body *= 0.86 + 0.22 * nA.b + 0.07 * (nC.b - 0.5);
  body += uMid * 0.22 * smoothstep(0.55, 0.82, nA.b) * depth; // 남향 흐름 줄무늬

  // 프레넬 하늘 반사 + 황혼 태양 반사 (과한 거울처럼 튀지 않게 최대 반사율 제한)
  vec3 R = reflect(-V, N);
  float up = clamp(R.y, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(up, 0.45)) * 0.9;
  float sunGlow = pow(max(dot(R, uSunDir), 0.0), 5.0);
  sky += uSunColor * sunGlow * 0.16;
  float fk = clamp(0.03 + 0.97 * fres, 0.0, 0.40);
  vec3 col = mix(body, sky, fk);

  // 은은한 스페큘러 + 잔반짝임 (중세 황혼 톤 — 은은하게)
  vec3 Hh = normalize(uSunDir + V);
  float ndh = max(dot(N, Hh), 0.0);
  float spec = pow(ndh, 220.0) * 0.85 + pow(ndh, 42.0) * 0.05;
  float sparkle = smoothstep(0.80, 0.97, texture2D(uNoise, p * 1.1 + vec2(uTime * 0.042, uTime * 0.018)).a);
  col += uSunColor * (spec + ndh * ndh * sparkle * 0.20 * rough);

  // 호안벽·도개교 기둥·인도교·창살 아래 얇은 흰 물거품(edge foam) — 레이스처럼 얇고 끊어지게
  float band = 1.0 - smoothstep(0.012, 0.16, depth);
  float fnA = texture2D(uNoise, vec2(p.x * 0.62, p.y * 0.36) + fl * uTime * vec2(0.045, 0.200) + vec2(0.31, 0.17)).b;
  float fnB = texture2D(uNoise, p * 1.55 - fl * uTime * 0.105).a;
  float foam = smoothstep(0.44, 0.95, band * (0.40 + 1.08 * fnA)) * (0.42 + 0.58 * fnB) * 0.85;
  // 지하수로 쇠창살 앞 소용돌이 포말
  float gz = exp(-pow((p.y - 27.86) / 0.42, 2.0)) * (1.0 - smoothstep(1.55, 2.45, abs(p.x - 19.0)));
  foam = max(foam, gz * (0.35 + 0.65 * fnB) * 0.62);
  // 인도교 교각 옆 잔포말
  float pier = (exp(-pow((p.y - 48.0) / 0.50, 2.0)) + exp(-pow((p.y - 64.0) / 0.50, 2.0))) * smoothstep(1.45, 2.50, abs(p.x - 19.0));
  foam = max(foam, pier * (0.28 + 0.42 * fnB) * 0.42);

  // 지하수로 터널 안쪽 물은 깊은 암흑으로
  float tun = (1.0 - smoothstep(26.9, 27.55, p.y)) * (1.0 - smoothstep(1.55, 2.2, abs(p.x - 19.0))) * step(25.0, p.y);
  foam *= (1.0 - tun);
  col = mix(col, col * vec3(0.08, 0.11, 0.15), tun);

  col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.62);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;
function createArdenWaterMaterial(noiseTex) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-86, 82, 102).normalize() },
    uSunColor: { value: new THREE.Color(0xffd2a0).multiplyScalar(1.5) },
    uShallow: { value: new THREE.Color(0x2f6e6b) },
    uMid: { value: new THREE.Color(0x1b4c5c) },
    uDeep: { value: new THREE.Color(0x0d2836) },
    uSkyHorizon: { value: new THREE.Color(0x7f7d7a) },
    uSkyZenith: { value: new THREE.Color(0x3f5b7c) },
    uFoam: { value: new THREE.Color(0xc3d2cf) },
    uWave: { value: 0.28 }
  }]);
  uniforms.uNoise = { value: noiseTex };
  const mat = new THREE.ShaderMaterial({
    name: 'ArdenWaterGLSL', uniforms,
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    fog: true, transparent: false, depthWrite: true, side: THREE.FrontSide
  });
  mat.name = 'ArdenWaterGLSL';
  mat.extensions = { derivatives: true };
  return mat;
}

/* ── ③ GLB 2K 텍스처 → 1K/512 다운스케일 (GPU 텍스처 메모리 75%↑ 절감 · 퀄리티 유지) ── */
const GLB_TEX_SLOTS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'];
function downscaleGLBTexture(tex, cap) {
  const img = tex.image; const w = img.width || 0, h = img.height || 0;
  const s = Math.min(1, cap / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cw, ch);
  const nt = new THREE.CanvasTexture(cv);
  nt.name = (tex.name || 'glb_tex') + '_' + cw;
  nt.flipY = tex.flipY; nt.wrapS = tex.wrapS; nt.wrapT = tex.wrapT;
  nt.magFilter = tex.magFilter; nt.minFilter = tex.minFilter; nt.colorSpace = tex.colorSpace;
  nt.anisotropy = Math.min(4, tex.anisotropy || 1); nt.generateMipmaps = true; nt.needsUpdate = true;
  return nt;
}

/* ── ④ 지형 저해상도 리빌드 (150×132 → 100×88, 높이·정점색 동일 · 삼각형 39.6k → 17.6k) ── */
function rebuildArdenTerrain(env) {
  const old = env.terrain.geometry;
  const opos = old.attributes.position, ocol = old.attributes.color;
  const OLD_SX = 150, OLD_SZ = 132, TW = 200, TD = 180, TZ = 14;
  const grid = new Float32Array((OLD_SX + 1) * (OLD_SZ + 1) * 3);
  for (let i = 0; i < opos.count; i++) {
    const ix = Math.round((opos.getX(i) + TW / 2) / TW * OLD_SX);
    const iz = Math.round((opos.getZ(i) - TZ + TD / 2) / TD * OLD_SZ);
    if (ix < 0 || ix > OLD_SX || iz < 0 || iz > OLD_SZ) continue;
    const o = (iz * (OLD_SX + 1) + ix) * 3;
    grid[o] = ocol.getX(i); grid[o + 1] = ocol.getY(i); grid[o + 2] = ocol.getZ(i);
  }
  const SX = 100, SZ = 88;
  const g = new THREE.PlaneGeometry(TW, TD, SX, SZ);
  g.rotateX(-Math.PI / 2); g.translate(0, 0, TZ);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, castleTerrainHeight(x, z));
    const u = (x + TW / 2) / TW * OLD_SX, v = (z - TZ + TD / 2) / TD * OLD_SZ;
    const x0 = Math.min(OLD_SX - 1, Math.max(0, Math.floor(u))), z0 = Math.min(OLD_SZ - 1, Math.max(0, Math.floor(v)));
    const fx = Math.min(1, Math.max(0, u - x0)), fz = Math.min(1, Math.max(0, v - z0));
    const i00 = (z0 * (OLD_SX + 1) + x0) * 3, i10 = i00 + 3, i01 = i00 + (OLD_SX + 1) * 3, i11 = i01 + 3;
    for (let k = 0; k < 3; k++) {
      const a = grid[i00 + k] + (grid[i10 + k] - grid[i00 + k]) * fx;
      const b = grid[i01 + k] + (grid[i11 + k] - grid[i01 + k]) * fx;
      col[i * 3 + k] = a + (b - a) * fz;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals(); g.computeBoundingSphere();
  env.terrain.geometry = g;
  old.dispose();
  env.stats.terrainTris = Math.round(g.index.count / 3);
  env.stats.terrainVerts = pos.count;
  env.stats.terrainSegments = [SX, SZ];
  return g;
}

/* ── ⑤ 미사용 성채 양식(royal/frontier) 정리 — 숨은 조립체·중복 머티리얼/텍스처 해제 ── */
function pruneUnusedCastleStyles(comp, keepId, keepMats) {
  const keep = new Set(keepMats.filter(Boolean));
  const removed = { styles: [], tris: 0, materials: 0, textures: 0 };
  for (const id of comp.styles) {
    if (id === keepId) continue;
    const asm = comp.assemblies[id], pack = comp.stylePacks[id];
    if (asm && asm.group) {
      let tris = 0;
      asm.group.traverse((o) => { if (o.isMesh && o.geometry) { tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; o.geometry.dispose(); } });
      comp.group.remove(asm.group);
      removed.tris += tris;
    }
    if (pack) {
      const texKeep = new Set();
      for (const m of keep) for (const k of GLB_TEX_SLOTS) if (m[k]) texKeep.add(m[k]);
      for (const m of Object.values(pack.materials)) {
        if (keep.has(m)) continue;
        m.dispose(); removed.materials += 1;
      }
      for (const t of Object.values(pack.textures)) {
        for (const tx of [t.map, t.bumpMap]) if (tx && !texKeep.has(tx)) { tx.dispose(); removed.textures += 1; }
      }
      if (pack.noiseTex && !texKeep.has(pack.noiseTex)) { pack.noiseTex.dispose(); removed.textures += 1; }
    }
    removed.styles.push(id);
  }
  removed.tris = Math.round(removed.tris);
  return removed;
}


/* ═════════════════════════════════════════════════════════════════════════════
   1. 지오메트리 헬퍼 (미터 UV · 비인덱스 병합 배처)
   ═════════════════════════════════════════════════════════════════════════════ */
function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4);
    uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
  }
  return g;
}
function boxG(w, h, d) { return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d); }
function scaleCylUV(g, r, h) {
  const uv = g.attributes.uv; const circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function cylG(rt, rb, h, seg = 12) { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1); return scaleCylUV(g, Math.max(rt, rb), h); }
function coneG(r, h, seg = 12) { const g = new THREE.ConeGeometry(r, h, seg); return scaleCylUV(g, r, Math.hypot(r, h)); }

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1);
function trsM(x, y, z, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v.set(x, y, z);
  return new THREE.Matrix4().compose(_v, _q, _s1);
}

class Batch {
  constructor(mats, name) { this.mats = mats; this.name = name; this.geos = {}; this.count = 0; }
  push(key, geo, M) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (M) g.applyMatrix4(M);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    (this.geos[key] || (this.geos[key] = [])).push(g);
    this.count += 1;
  }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.push(key, geo, trsM(x, y, z, rx, ry, rz)); }
  finalize() {
    const group = new THREE.Group(); group.name = this.name;
    let tris = 0;
    for (const key of Object.keys(this.geos)) {
      const list = this.geos[key];
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mat = this.mats[key] || this.mats.stone;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = this.name + ':' + key;
      mesh.castShadow = true; mesh.receiveShadow = true;
      tris += merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
      group.add(mesh);
    }
    this.geos = {};
    group.userData.tris = Math.round(tris);
    return group;
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. 반목조 가옥 절차 생성기 (아덴 외성 · 다크엔진 PBR 재질 재사용)
   ── 석조 1층 + 내민 2층 반목조 + 박공 슬레이트 지붕 + 굴뚝 + 따뜻한 창문
   ═════════════════════════════════════════════════════════════════════════════ */
function rnd(seed) { const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }

function addHouse(batch, def) {
  const { x, z, ry } = def;
  const w = def.w ?? 7.4, d = def.d ?? 6.4, h1 = def.h1 ?? 3.0, h2 = def.h2 ?? 2.45, roofH = def.roofH ?? 3.0;
  const sd = def.seed ?? 1;
  const Mh = trsM(x, G, z, 0, ry, 0);
  const add = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => {
    batch.push(key, geo, new THREE.Matrix4().multiplyMatrices(Mh, trsM(lx, ly, lz, rx, ry2, rz)));
  };
  /* ① 석조 1층 + 기단 */
  add('stone', boxG(w, h1, d), 0, h1 / 2, 0);
  add('trim', boxG(w + 0.26, 0.55, d + 0.26), 0, 0.275, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('trim', boxG(0.52, h1, 0.52), sx * (w / 2), h1 / 2, sz * (d / 2));
  /* ② 층간 내민 들보 */
  const w2 = w + 0.46, d2 = d + 0.46, y2 = h1 + 0.16;
  add('trim', boxG(w2 + 0.14, 0.3, d2 + 0.14), 0, h1 + 0.07, 0);
  /* ③ 반목조 2층 */
  add('plaster', boxG(w2, h2, d2), 0, y2 + h2 / 2, 0);
  // 목재 골조 — 앞뒤(z ±d2/2) · 옆(x ±w2/2)
  for (const sz of [1, -1]) {
    for (const sx of [-1, 1]) add('wood', boxG(0.24, h2, 0.18), sx * (w2 / 2 - 0.07), y2 + h2 / 2, sz * (d2 / 2 + 0.03));
    add('wood', boxG(w2, 0.22, 0.16), 0, y2 + 0.12, sz * (d2 / 2 + 0.03));
    add('wood', boxG(w2, 0.22, 0.16), 0, y2 + h2 - 0.14, sz * (d2 / 2 + 0.03));
    add('wood', boxG(0.2, h2, 0.16), 0, y2 + h2 / 2, sz * (d2 / 2 + 0.03));
    for (const sx of [-1, 1]) {
      const bx = sx * (w2 / 2 - 0.62);
      add('wood', boxG(0.14, h2 * 1.08, 0.13), bx, y2 + h2 / 2, sz * (d2 / 2 + 0.07), 0, 0, sx * 0.52);
    }
  }
  for (const sx of [1, -1]) {
    add('wood', boxG(0.16, 0.22, d2), sx * (w2 / 2 + 0.03), y2 + 0.12, 0);
    add('wood', boxG(0.16, 0.22, d2), sx * (w2 / 2 + 0.03), y2 + h2 - 0.14, 0);
    add('wood', boxG(0.16, h2, 0.2), sx * (w2 / 2 + 0.03), y2 + h2 / 2, 0);
    for (const sz of [-1, 1]) add('wood', boxG(0.15, h2, 0.2), sx * (w2 / 2 + 0.03), y2 + h2 / 2, sz * (d2 / 2 - 0.06));
  }
  /* ④ 박공 벽 (삼각 plaster) + 박공 목재 */
  {
    const tri = new THREE.Shape();
    tri.moveTo(-d2 / 2, 0); tri.lineTo(d2 / 2, 0); tri.lineTo(0, roofH); tri.closePath();
    const gb = new THREE.ExtrudeGeometry(tri, { depth: w2 - 0.04, bevelEnabled: false, curveSegments: 1 });
    gb.rotateY(Math.PI / 2); gb.translate(-(w2 - 0.04) / 2, y2 + h2, 0);
    add('plaster', gb, 0, 0, 0);
    // 박공 벽(±X 면) 목재 — 중앙 수직 기둥 + 처마 경사 서까래(지붕 경사면과 같은 방향)
    {
      const sl = Math.atan2(roofH, d2 / 2), len = Math.hypot(roofH, d2 / 2) - 0.15;
      for (const sx of [-1, 1]) {
        add('wood', boxG(0.16, roofH - 0.22, 0.15), sx * (w2 / 2 + 0.05), y2 + h2 + (roofH - 0.22) / 2, 0);
        for (const sz of [-1, 1]) {
          add('wood', boxG(0.16, len, 0.15), sx * (w2 / 2 + 0.05), y2 + h2 + roofH / 2 - 0.05, sz * d2 / 4, sz > 0 ? (Math.PI - sl) : -(Math.PI - sl), 0, 0);
        }
      }
    }
  }
  /* ⑤ 슬레이트 박공 지붕 2면 + 용마루 */
  const slope = Math.atan2(roofH, d2 / 2), rl = Math.hypot(roofH, d2 / 2) + 0.6;
  for (const sz of [1, -1]) add('roof', boxG(w2 + 1.05, 0.26, rl), 0, y2 + h2 + roofH / 2 - 0.08, sz * (d2 / 4 + 0.02), sz * slope, 0, 0);
  add('roof', boxG(w2 + 1.16, 0.24, 0.36), 0, y2 + h2 + roofH + 0.02, 0);
  /* ⑥ 굴뚝 */
  {
    const cx = (rnd(sd + 1) - 0.5) * w * 0.48, cz = (rnd(sd + 2) - 0.5) * d * 0.34;
    add('stone', boxG(0.72, roofH + 1.1, 0.72), cx, y2 + h2 + 0.42, cz);
    add('trim', boxG(0.9, 0.2, 0.9), cx, y2 + h2 + roofH + 1.0, cz);
  }
  /* ⑦ 창문 (1층 2 · 2층 3) + 문 */
  const fz = d / 2 + 0.02, fz2 = d2 / 2 + 0.05;
  function windowAt(ly, lx, lz, faceZ, ww = 0.86, wh = 1.0, lit = true) {
    const key = lit ? 'glass' : 'dark';
    if (faceZ) {
      add('dark', boxG(ww + 0.16, wh + 0.16, 0.1), lx, ly, lz);
      add(key, boxG(ww, wh, 0.08), lx, ly, lz + (faceZ > 0 ? 0.04 : -0.04));
      add('wood', boxG(ww + 0.34, 0.14, 0.18), lx, ly + wh / 2 + 0.12, lz);
      add('wood', boxG(ww + 0.3, 0.12, 0.22), lx, ly - wh / 2 - 0.1, lz);
      add('wood', boxG(0.08, wh, 0.12), lx, ly, lz + faceZ * 0.07);
      add('wood', boxG(ww, 0.08, 0.12), lx, ly, lz + faceZ * 0.07);
    } else {
      add('dark', boxG(0.1, wh + 0.16, ww + 0.16), lx, ly, lz);
      add(key, boxG(0.08, wh, ww), lx + faceZ * 0.04, ly, lz);
      add('wood', boxG(0.18, 0.14, ww + 0.34), lx, ly + wh / 2 + 0.12, lz);
      add('wood', boxG(0.22, 0.12, ww + 0.3), lx, ly - wh / 2 - 0.1, lz);
    }
  }
  const doorX = (rnd(sd + 3) - 0.5) * Math.max(0.5, w - 3.6);
  for (const sx of [-1, 1]) windowAt(1.6, doorX + sx * (w * 0.3), fz + 0.02, 1, 0.85, 0.95, true);
  for (const lx of [-w2 * 0.32, 0, w2 * 0.32]) windowAt(y2 + h2 * 0.52, lx, fz2, 1, 0.78, 0.9, true);
  // 문
  add('wood', boxG(1.16, 2.1, 0.16), doorX, 1.1, fz + 0.03);
  add('trim', boxG(1.5, 0.22, 0.3), doorX, 2.24, fz + 0.06);
  for (const sx of [-1, 1]) add('trim', boxG(0.2, 2.2, 0.28), doorX + sx * 0.67, 1.1, fz + 0.06);
  add('gold', boxG(0.1, 0.1, 0.08), doorX + 0.36, 1.08, fz + 0.13);
  add('trim', boxG(1.7, 0.18, 0.62), doorX, 0.09, fz + 0.3);
  // 뒤·옆 창
  for (const lx of [-w * 0.28, w * 0.28]) windowAt(1.6, lx, -fz - 0.02, -1, 0.8, 0.9, rnd(sd + lx) > 0.4);
  for (const sx of [-1, 1]) for (const lz of [-d * 0.24, d * 0.24]) windowAt(1.6, sx * (w / 2 + 0.02), lz, -sx, 0.8, 0.9, rnd(sd + sx + lz) > 0.45);

  /* 충돌 AABB (앞쪽 계단 포함) */
  const along = Math.abs(Math.sin(ry)) > 0.5;
  const hx = (along ? d : w) / 2 + 0.45, hz = (along ? w : d) / 2 + 0.45;
  return { x1: x - hx, x2: x + hx, z1: z - hz, z2: z + hz };
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 하늘 · 원경 · 대기 (다크엔진 황혼 금빛 지평선)
   ═════════════════════════════════════════════════════════════════════════════ */
function buildAtmosphere(scene) {
  const R = 720;
  const geo = new THREE.SphereGeometry(R, 36, 20);
  const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(0x24365c), cMid = new THREE.Color(0x6f83a4), cHor = new THREE.Color(0xf4b578), cLow = new THREE.Color(0x4d3f33);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / R;
    if (y < 0) c.copy(cHor).lerp(cLow, Math.min(1, -y * 4.0));
    else if (y < 0.22) c.copy(cHor).lerp(cMid, y / 0.22);
    else c.copy(cMid).lerp(cTop, Math.min(1, (y - 0.22) / 0.5));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.name = 'ArdenSkyDome'; sky.renderOrder = -10; scene.add(sky);

  const seg = 96, RR = 420; const rpos = [], rcol = [], ridx = [];
  const cLo = new THREE.Color(0x5a5560), cHi = new THREE.Color(0x8b8aa0);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const cx = Math.cos(a) * RR, cz = Math.sin(a) * RR - 10;
    const h = 34 + 26 * Math.abs(Math.sin(i * 0.37)) + 16 * Math.sin(a * 3.1 + 0.8) + 9 * Math.sin(a * 7.3 + 0.2);
    rpos.push(cx, -24, cz, cx, h, cz);
    rcol.push(cLo.r, cLo.g, cLo.b, cHi.r, cHi.g, cHi.b);
    if (i < seg) { const p = i * 2; ridx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
  rg.setIndex(ridx); rg.computeVertexNormals();
  const ridge = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide }));
  ridge.name = 'ArdenDistantRidge'; scene.add(ridge);

  const far = new THREE.Mesh(new THREE.CircleGeometry(900, 48), new THREE.MeshBasicMaterial({ color: 0x4d5a44, fog: true }));
  far.rotation.x = -Math.PI / 2; far.position.set(0, -3.2, 20); far.name = 'ArdenFarGround'; scene.add(far);
}

/* ── 아덴 왕실 청금 문장 배너 텍스처 (ironclad 기본 흑색 문장 덮어쓰기) ── */
function makeArdenBannerTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const x = cv.getContext('2d');
  const grd = x.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#22386a'); grd.addColorStop(0.55, '#1b2e59'); grd.addColorStop(1, '#152449');
  x.fillStyle = grd; x.fillRect(0, 0, 128, 236);
  // 아래 끝 프린지(찢어진 삼각)
  x.beginPath(); x.moveTo(0, 236); x.lineTo(128, 236); x.lineTo(128, 256);
  for (let i = 0; i < 5; i++) { x.lineTo(128 - (i + 0.5) * 25.6, 244); x.lineTo(128 - (i + 1) * 25.6, 256); }
  x.closePath(); x.fillStyle = '#152449'; x.fill();
  // 금장 테두리
  x.strokeStyle = '#e2b453'; x.lineWidth = 7; x.strokeRect(5, 5, 118, 226);
  x.strokeStyle = 'rgba(226,180,83,0.55)'; x.lineWidth = 2; x.strokeRect(14, 14, 100, 208);
  // 왕실 문장 — 왕관 + 수직 검 + 날개
  x.fillStyle = '#e9bd5c'; x.strokeStyle = '#e9bd5c';
  x.beginPath(); x.moveTo(40, 78); x.lineTo(46, 52); x.lineTo(56, 68); x.lineTo(64, 44); x.lineTo(72, 68); x.lineTo(82, 52); x.lineTo(88, 78); x.closePath(); x.fill();
  x.fillRect(42, 80, 44, 8);
  x.lineWidth = 5; x.beginPath(); x.moveTo(64, 96); x.lineTo(64, 186); x.stroke();
  x.lineWidth = 4; x.beginPath(); x.moveTo(46, 108); x.lineTo(64, 122); x.lineTo(82, 108); x.stroke();
  x.lineWidth = 3; x.beginPath(); x.arc(64, 95, 5, 0, Math.PI * 2); x.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

/* ═════════════════════════════════════════════════════════════════════════════
   4. createArdenWorld
   ═════════════════════════════════════════════════════════════════════════════ */
export function createArdenWorld(opts = {}) {
  const group = new THREE.Group(); group.name = 'ArdenWorld';
  buildAtmosphere(opts.scene || group);

  /* ── ① 내성 성채 (castle kit · ironclad → 아덴 왕실 색 보정) ── */
  const comp = createCastleComposition({ style: 'ironclad', seed: 0x0a2de2, barracks: 2, stakes: false });
  comp.group.position.set(0, 0, 0);
  group.add(comp.group);
  const iron = comp.stylePacks.ironclad.materials;
  const royal = comp.stylePacks.royal.materials;
  // 도시 지면·지붕용 — 이끼 월드 셰이더 훅 없는 평면 재질(짙은 초록 얼룩 제거) + 슬레이트 지붕을 따뜻한 흙빛 슬레이트로
  const plainMat = (src, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ map: src.map || null, bumpMap: src.bumpMap || null, bumpScale: src.bumpScale ?? 1, roughness: src.roughness ?? 0.9, metalness: src.metalness ?? 0, ...extra });
    m.name = (src.name || 'mat') + '_city';
    return m;
  };
  // 아덴 외성 돌길 — 동글동글 점박이 코블 대신 부정형 판석/화강암 절차 PBR (512² canvas · 4m 타일 · Math.random 0)
  const ardenCobble = makeArdenCobbleTextures(512);
  const cityMats = Object.assign({}, royal, {
    cobble: plainMat(royal.cobble, { map: ardenCobble.map, bumpMap: ardenCobble.bumpMap, bumpScale: 1.7, roughness: 0.95, color: 0xe8dfd0 }),
    trim: plainMat(royal.trim, { roughness: 0.9, color: 0xc7b497 }),
    base: plainMat(royal.base, { roughness: 0.95, color: 0xd2c2a6 }),
    roof: plainMat(royal.roof, { color: 0xc7b399, roughness: 0.8 }),
    plaster: plainMat(royal.plaster, { color: 0xf0e2c8 })
  });
  // 해자·운하 물 — 실시간 GLSL 커스텀 물 셰이더 (깊이 그라데이션 · 이중 흐름 잔물결 · 프레넬 하늘/햇빛 · 호안 포말)
  const waterNoiseTex = makeWaterNoiseTexture(256);
  const waterMat = createArdenWaterMaterial(waterNoiseTex);
  const waterUniforms = waterMat.uniforms;
  comp.env.water.material = waterMat;
  comp.env.water.renderOrder = 2;
  comp.env.water.receiveShadow = false; // 커스텀 셰이더 물은 그림자 샘플러를 쓰지 않는다
  comp.env.water.name = 'ArdenWaterGLSL';
  // 화강암 → 아덴의 따뜻한 회색 석재: 절차 텍스처를 자체 발광 0.44 로 끌어올림
  for (const k of ['stone', 'trim', 'base', 'roof', 'plank', 'wood', 'cobble', 'plaster']) {
    const m = iron[k]; if (!m) continue;
    m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map || null; m.emissiveIntensity = 0.44;
    m.needsUpdate = true;
  }
  const ardenBannerTex = makeArdenBannerTexture();
  iron.banner.map = ardenBannerTex; iron.banner.needsUpdate = true;
  iron.gold.color.setHex(0xe2b453);
  // 성문: 도개교 하강(t=0.35) · 문짝 닫힘 · 키트 쇠살문은 숨김 → b25-arden-portcullis GLB 사용
  comp.setGate(0.35, { immediate: true });
  const gate = comp.assemblies.ironclad.gate;
  gate.portcullis.visible = false;
  // 경량화 ① — 쓰지 않는 성채 양식(royal · frontier) 조립체 제거 + 중복 머티리얼/텍스처 해제 (도시가 쓰는 royal 재질은 유지)
  const prunedStyles = pruneUnusedCastleStyles(comp, 'ironclad', [
    ...Object.values(iron),
    cityMats.cobble, cityMats.trim, cityMats.base, cityMats.roof, cityMats.plaster,
    royal.stone, royal.wood, royal.glass, royal.dark, royal.gold, royal.iron, royal.banner
  ]);

  /* ── ② 해자 환경 정리 — 도시 영역 평탄화 + 운하 도랑 파기 ── */
  const env = comp.env;
  {
    // 경량화 ② — 지형 메시 저해상도 리빌드(150×132 → 100×88, 높이·정점색 동일) 후 도시 평탄화·운하 도랑
    const tg = rebuildArdenTerrain(env); const pa = tg.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i);
      const ax = Math.abs(x - 19);
      if (z > 33.0 && ax < 4.3) {
        // 운하 입구가 해자 바깥 둑을 뚫고 이어지도록 (z 33.0~34.4 부드럽게 걸친 뚝 제거)
        const tc = THREE.MathUtils.smoothstep(z, 33.0, 34.4);
        pa.setY(i, THREE.MathUtils.lerp(pa.getY(i), -2.78, tc));
        continue;
      }
      if (z <= 34.8) continue;   // 해자(z<35.5)는 원래 지형·수면 유지
      const t = THREE.MathUtils.smoothstep(z, 34.8, 35.4);
      let flat = 0.10;
      if (z > 35.0) {
        if (ax < 4.3) flat = -2.78;   // 운하 도랑
        else if (ax < 5.1) flat = 0.10 + (-2.78 - 0.10) * (1 - (ax - 4.3) / 0.8) * 0.55;
      }
      pa.setY(i, THREE.MathUtils.lerp(pa.getY(i), flat, t));
    }
    pa.needsUpdate = true; tg.computeVertexNormals(); tg.computeBoundingSphere();
    // 도시 반경 수목·바위 정리(도개교 앞 조망 확보) + 지하수로 개구부 안쪽 바위 제거 — 숨김 대신 제거(메시·삼각형 계상에서도 제외)
    const wwx = ARDEN_LAYOUT.waterway.x;
    for (const ch of env.group.children.slice()) {
      if (!ch.name) continue;
      if (!(ch.name.startsWith('CastleTree') || ch.name.startsWith('CastleRock'))) continue;
      const inWaterwayMouth = ch.name.startsWith('CastleRock') && Math.abs(ch.position.x - wwx) < 4.3 && ch.position.z > 23.0 && ch.position.z < 32.5;
      if (ch.position.z > 33.5 || inWaterwayMouth) env.group.remove(ch);
    }
  }

  /* ── ③ 외성 도시 지형 · 운하 호안 · 가도 · 광장 · 가옥 · 외성벽 (병합 배처) ── */
  const B = new Batch(cityMats, 'ArdenCity');
  const L = ARDEN_LAYOUT;
  const C = L.canal;
  const colliders = [];

  // 도시 조약돌 바닥 (운하 좌우 슬래브)
  B.add('cobble', boxG(15.8 - (-56), 0.6, L.city.z1 - 35.55), -20.1, G - 0.3, (L.city.z1 + 35.55) / 2);
  B.add('cobble', boxG(56 - 22.2, 0.6, L.city.z1 - 35.55), 39.1, G - 0.3, (L.city.z1 + 35.55) / 2);
  // 운하 호안 석벽 + 갓돌 + 바닥
  B.add('base', boxG(0.65, 2.95, L.city.z1 - 35.55), 16.125, -1.17, (L.city.z1 + 35.55) / 2);
  B.add('base', boxG(0.65, 2.95, L.city.z1 - 35.55), 21.875, -1.17, (L.city.z1 + 35.55) / 2);
  B.add('trim', boxG(1.0, 0.16, L.city.z1 - 35.5), 16.2, 0.39, (L.city.z1 + 35.5) / 2);
  B.add('trim', boxG(1.0, 0.16, L.city.z1 - 35.5), 21.8, 0.39, (L.city.z1 + 35.5) / 2);
  B.add('base', boxG(5.2, 1.0, L.city.z1 - 35.55), 19, -2.7, (L.city.z1 + 35.55) / 2);
  // 주 도로 (남문→도개교) · 십자 거리 2 · 광장
  B.add('trim', boxG(6.6, 0.04, L.city.z1 - 36.0), 0, G + 0.015, (L.city.z1 + 36.0) / 2);
  for (const bz of L.bridges) {
    B.add('trim', boxG(16.1 - (-56), 0.04, 4.4), (-56 + 16.1) / 2, G + 0.015, bz);
    B.add('trim', boxG(56 - 21.9, 0.04, 4.4), (56 + 21.9) / 2, G + 0.015, bz);
  }
  B.add('trim', boxG(L.plaza.w, 0.05, L.plaza.d), L.plaza.x, G + 0.02, L.plaza.z);
  // 광장 테두리 석단
  for (const [px, pz, pw, pd] of [
    [L.plaza.x, L.plaza.z - L.plaza.d / 2, L.plaza.w + 0.5, 0.42], [L.plaza.x, L.plaza.z + L.plaza.d / 2, L.plaza.w + 0.5, 0.42],
    [L.plaza.x - L.plaza.w / 2, L.plaza.z, 0.42, L.plaza.d + 0.5], [L.plaza.x + L.plaza.w / 2, L.plaza.z, 0.42, L.plaza.d + 0.5]
  ]) B.add('base', boxG(pw, 0.14, pd), px, G + 0.06, pz);
  // 운하 동·서 호안 계단 (물가 계단)
  for (const [sx, sz, sry] of [[16.5, 56, 0], [21.5, 72, Math.PI]]) {
    for (let i = 0; i < 4; i++) B.add('trim', boxG(0.5, 0.24, 1.7), sx + (sry ? -1 : 1) * i * 0.0, G - 0.16 - i * 0.3, sz + (sry ? -1 : 1) * i * 0.55);
  }

  /* 가옥 24채 */
  const houses = [];
  const addH = (x, z, ry, w, d, extra = {}) => {
    const idx = houses.length + 1;
    const c = addHouse(B, { x, z, ry, w, d, seed: idx * 7.13, ...extra });
    houses.push({ x, z, ry, w, d, ...c }); colliders.push(c);
  };
  // 서측 바깥 줄 (동향)
  for (const z of [40.5, 48.5, 56.5, 64.5, 72.5, 80.5, 89.5]) addH(-31.2, z, Math.PI / 2, 7.3, 6.6);
  // 서측 도로변 줄 (동향) — 광장 구간 비움
  for (const z of [40.0, 73.0, 80.8, 88.6]) addH(-9.8, z, Math.PI / 2, 7.1, 6.4);
  // 도로~운하 사이 줄 (서향) — 성문 조망을 위해 북쪽(운하 입구)은 시장 거리로 비움
  for (const z of [72.8, 80.4, 88.0, 95.2]) addH(9.8, z, -Math.PI / 2, 7.1, 6.2);
  // 운하 동쪽 호안 줄 (서향) — 55.2 는 여관(대형)
  addH(29.2, 39.6, -Math.PI / 2, 6.6, 6.4);
  addH(29.4, 55.2, -Math.PI / 2, 8.6, 7.6, { h1: 3.2, h2: 2.7, roofH: 3.3 });
  for (const z of [71.4, 78.6, 85.8, 93.0]) addH(29.2, z, -Math.PI / 2, 7.0, 6.4);
  // 동측 바깥 줄 (서향)
  for (const z of [58.0, 86.0]) addH(47.4, z, -Math.PI / 2, 7.4, 6.6);

  /* 외성 성벽 (서·동·남) + 모서리 망루 + 남문 */
  function crenelRun(cx, cz, len, ry, h = 4.2, thick = 1.1) {
    const alongX = Math.abs(Math.sin(ry)) < 0.5;
    const w = alongX ? len : thick, d = alongX ? thick : len;
    B.add('stone', boxG(w, h, d), cx, G + h / 2, cz, 0, ry, 0);
    B.add('trim', boxG(w + (alongX ? 0 : 0.24), 0.24, d + (alongX ? 0.24 : 0)), cx, G + h + 0.12, cz, 0, ry, 0);
    const n = Math.floor(len / 1.7);
    for (let i = 0; i < n; i++) {
      const off = -len / 2 + (i + 0.5) * (len / n);
      B.add('stone', boxG(alongX ? 0.85 : thick, 0.8, alongX ? thick : 0.85), cx + (alongX ? off : 0), G + h + 0.64, cz + (alongX ? 0 : off));
    }
  }
  crenelRun(-56.5, 69.2, 66.5, Math.PI / 2); colliders.push({ x1: -57.4, x2: -55.6, z1: 35.6, z2: 102.5 });
  crenelRun(56.5, 69.2, 66.5, Math.PI / 2); colliders.push({ x1: 55.6, x2: 57.4, z1: 35.6, z2: 102.5 });
  crenelRun(-30.3, 102.5, 51.6, 0); colliders.push({ x1: -56.5, x2: -4.2, z1: 101.8, z2: 103.2 });
  crenelRun(30.3, 102.5, 51.6, 0); colliders.push({ x1: 4.2, x2: 56.5, z1: 101.8, z2: 103.2 });
  colliders.push({ x1: -4.4, x2: 4.4, z1: 101.8, z2: 103.4 }); // 남문(닫힘)
  // 모서리·남문 망루
  for (const [tx, tz] of [[-56.5, 37.2], [56.5, 37.2], [-56.5, 102.5], [56.5, 102.5]]) {
    B.add('stone', boxG(6.4, 8.4, 6.4), tx, G + 4.2, tz);
    B.add('trim', boxG(6.9, 0.3, 6.9), tx, G + 8.5, tz);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      B.add('stone', boxG(1.3, 1.0, 1.3), tx + s * 2.5, G + 9.2, tz + (i - 1.5) * 1.5);
      B.add('stone', boxG(1.3, 1.0, 1.3), tx + (i - 1.5) * 1.5, G + 9.2, tz + s * 2.5);
    }
    B.add('roof', coneG(4.9, 3.4, 4), tx, G + 11.5, tz, 0, Math.PI / 4, 0);
  }
  for (const sx of [-1, 1]) {
    B.add('stone', boxG(5.6, 9.0, 5.6), sx * 7.2, G + 4.5, 102.5);
    B.add('trim', boxG(6.1, 0.32, 6.1), sx * 7.2, G + 9.1, 102.5);
    for (let i = 0; i < 4; i++) B.add('stone', boxG(1.1, 0.95, 1.1), sx * 7.2 + (i - 1.5) * 1.4, G + 9.75, 102.5 + 2.2);
    B.add('roof', coneG(4.3, 3.0, 4), sx * 7.2, G + 11.9, 102.5, 0, Math.PI / 4, 0);
  }
  // 남문 문루 + 닫힌 나무 문짝
  B.add('stone', boxG(9.4, 1.6, 2.6), 0, G + 5.9, 102.5);
  B.add('wood', boxG(7.2, 4.8, 0.4), 0, G + 2.5, 102.3);
  for (const sx of [-2.2, 0, 2.2]) B.add('iron', boxG(0.22, 4.8, 0.5), sx, G + 2.5, 102.1);
  for (const sy of [1.0, 2.5, 4.0]) B.add('iron', boxG(7.2, 0.2, 0.5), 0, G + sy, 102.1);

  /* 성벽 위 깃발(아덴 청금) */
  for (const [fx, fz] of [[-7.2, 102.0], [7.2, 102.0], [-56.2, 36.9], [56.2, 36.9]]) {
    B.add('wood', cylG(0.08, 0.1, 3.8, 6), fx, G + 11.4 + 1.9, fz);
    B.add('banner', (() => { const p = new THREE.PlaneGeometry(1.5, 2.6, 1, 1); return p; })(), fx + 0.8, G + 11.4 + 2.2, fz + 0.12);
  }

  const cityGroup = B.finalize(); group.add(cityGroup);

  /* ── ④ 지하수로 출구 (해자 안쪽 기슭 · 녹슨 쇠창살) — 절차 석조 + 실제 안쪽 터널 암흑 ── */
  {
    const HB = new Batch(iron, 'WaterwayPortal');
    const ww = L.waterway;
    // 머리벽 — 쇠창살 뒤 실제 개구부(x 17.2..20.8 · y −1.75..3.35)를 남기고 좌·우벽 + 상인방으로 분할
    HB.add('base', boxG(2.0, 6.4, 1.3), ww.x - 2.8, -1.7 + 3.2, 26.2);   // 좌벽 x 15.2..17.2
    HB.add('base', boxG(2.0, 6.4, 1.3), ww.x + 2.8, -1.7 + 3.2, 26.2);   // 우벽 x 20.8..22.8
    HB.add('base', boxG(3.6, 1.35, 1.3), ww.x, 4.025, 26.2);            // 상인방 y 3.35..4.7
    HB.add('trim', boxG(8.1, 0.3, 1.6), ww.x, 4.62, 26.2);
    for (const sx of [-1, 1]) {
      HB.add('trim', boxG(1.0, 5.6, 2.6), ww.x + sx * 3.55, 0.1, 27.0);
      HB.add('base', boxG(0.4, 5.6, 0.4), ww.x + sx * 4.15, 0.0, 28.1);
    }
    const hg = HB.finalize(); group.add(hg);
    // 수로 터널 안쪽 — 머리벽 두께(1.3m)를 따라 들어가는 어두운 석조 수로(내부 면만 렌더 · 입구→안쪽 암흑 그라데이션)
    const TW2 = 3.6, TH2 = 5.6, TD2 = 1.24, TCZ = 26.22, TCY = 0.6;
    const tg = new THREE.BoxGeometry(TW2, TH2, TD2);
    const tpos = tg.attributes.position, tcol = new Float32Array(tpos.count * 3);
    const zBack = TCZ - TD2 / 2;
    for (let i = 0; i < tpos.count; i++) {
      const kz = THREE.MathUtils.clamp(((tpos.getZ(i) + TCZ) - zBack) / TD2, 0, 1); // 0=안쪽(암흑) → 1=입구
      const ky = THREE.MathUtils.clamp(((tpos.getY(i) + TCY) + TH2 / 2) / TH2, 0, 1); // 0=바닥 → 1=천장
      const sh = (0.22 + 2.05 * kz * kz) * (1.12 - 0.42 * ky);
      tcol[i * 3] = 0.036 * sh; tcol[i * 3 + 1] = 0.052 * sh; tcol[i * 3 + 2] = 0.075 * sh;
    }
    tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    const tunnel = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    tunnel.name = 'WaterwayTunnelInterior'; tunnel.position.set(ww.x, TCY, TCZ); tunnel.renderOrder = 1; group.add(tunnel);
  }

  /* ── ④b 도시 가로수 — 성채 조경 라이브러리(nature_darkengine) 재사용 ── */
  {
    const lib = env.library;
    const treeSpots = [
      ['oak', 13.9, 41.0, 0.78], ['birch', 24.3, 43.8, 0.80], ['willow', 24.0, 50.8, 0.72],
      ['oak', 14.0, 70.8, 0.72], ['birch', 24.1, 80.6, 0.78], ['oak', -25.7, 52.3, 0.84],
      ['birch', -25.5, 68.3, 0.78], ['oak', 3.6, 44.0, 0.66], ['birch', -3.8, 90.6, 0.74],
      ['willow', 13.9, 96.0, 0.80], ['oak', 34.3, 63.2, 0.84], ['birch', 40.8, 72.6, 0.78]
    ];
    for (const [sp, x, z, sc] of treeSpots) {
      const base = lib && lib.species && lib.species[sp]; if (!base) continue;
      const tree = lib.build(sp, { position: [x, G - 0.05, z], height: base.height * sc, yaw: (x * 1.3 + z * 0.7) % 6.28, tiltX: 0.02, tiltZ: 0.015 });
      tree.name = 'CityTree:' + sp + ':' + x + ':' + z; group.add(tree);
    }
  }

  /* ── ⑤ b25/b24 GLB 2막 소품·NPC 배치표 ── */
  /* texCap: 임베드 2K 텍스처를 로드 시 1K(512)로 다운스케일 — GPU 텍스처 메모리 절감, 화면상 화질 유지
     shadow: false — 가는 기둥·깃발대·내부 창살 등 그림자 기여가 거의 없는 소품은 그림자 패스에서 제외 */
  const glbDefs = {
    'bridge': { url: B25 + 'b25-arden-canal-wooden-bridge-sf3d.glb', tris: 18200, texCap: 1024 },
    'grate': { url: B25 + 'b25-arden-waterway-grate-sf3d.glb', tris: 38368, texCap: 1024, shadow: false },
    'portcullis': { url: B25 + 'b25-arden-portcullis-sf3d.glb', tris: 27560, texCap: 1024 },
    'stallRed': { url: B25 + 'b25-arden-market-stall-red-sf3d.glb', tris: 57168, texCap: 1024 },
    'stallBlue': { url: B25 + 'b25-arden-market-stall-blue-sf3d.glb', tris: 51772, texCap: 1024 },
    'lantern': { url: B25 + 'b25-arden-street-lantern-post-sf3d.glb', tris: 6400, texCap: 512, shadow: false },
    'board': { url: B25 + 'b25-arden-mercenary-notice-board-sf3d.glb', tris: 21752, texCap: 1024 },
    'innSign': { url: B25 + 'b25-arden-guild-inn-sign-sf3d.glb', tris: 17672, texCap: 1024, shadow: false },
    'forge': { url: B25 + 'b25-arden-forge-anvil-hearth-sf3d.glb', tris: 27788, texCap: 1024 },
    'boat': { url: B25 + 'b25-arden-canal-mooring-boat-sf3d.glb', tris: 22992, texCap: 1024 },
    'chainPost': { url: B25 + 'b25-arden-drawbridge-chain-post-sf3d.glb', tris: 26232, texCap: 1024 },
    'cart': { url: B25 + 'b25-arden-wooden-cargo-cart-sf3d.glb', tris: 25276, texCap: 1024 },
    'captain': { url: B24 + 'b24-arden-captain-sf3d.glb', tris: 20728, texCap: 1024 },
    'guard': { url: B24 + 'b24-arden-crossbow-guard-sf3d.glb', tris: 15100, texCap: 1024 },
    'scholar': { url: B24 + 'b24-arden-scholar-sf3d.glb', tris: 15744, texCap: 1024 },
    'banner': { url: B24 + 'b24-arden-banner-stand-sf3d.glb', tris: 8744, texCap: 512, shadow: false }
  };

  /* instances: {key, x, z, y?, h?(높이 m) | w?(너비 m), face?(앞면 방향 rad, 0=+Z), rotY?, sink?, collide?} */
  const instances = [
    // 운하 인도교 2기 (길이 6.8m)
    { key: 'bridge', x: 19, z: 48, w: 6.8, y: 0.33, rotY: 0 },
    { key: 'bridge', x: 19, z: 64, w: 6.8, y: 0.33, rotY: 0 },
    // 성문 쇠창살(내려진 상태)
    { key: 'portcullis', x: 0, z: 22.85, w: 4.3, y: 0.24, face: 0 },
    // 지하수로 녹슨 쇠창살 (해자 기슭)
    { key: 'grate', x: 19, z: 27.65, w: 4.5, y: -1.78, face: 0 },
    // 도개교 권양기 2기 (외성 쪽 교두)
    { key: 'chainPost', x: -5.3, z: 36.5, h: 1.9, y: G, face: 0 },
    { key: 'chainPost', x: 5.3, z: 36.5, h: 1.9, y: G, face: 0 },
    // 도개교 교두 아덴 왕실 깃발 거치대 2기
    { key: 'banner', x: -7.4, z: 38.2, h: 3.0, y: G, face: 0.35, collide: [0.5, 0.5] },
    { key: 'banner', x: 7.4, z: 38.2, h: 3.0, y: G, face: -0.35, collide: [0.5, 0.5] },
    // 시장 노점 (광장)
    { key: 'stallRed', x: -16.6, z: 52.4, w: 2.7, face: Math.PI / 2, collide: [1.4, 1.3] },
    { key: 'stallBlue', x: -17.0, z: 58.4, w: 2.6, face: Math.PI / 2, collide: [1.4, 1.3] },
    { key: 'stallRed', x: -10.4, z: 62.8, w: 2.7, face: Math.PI / 2, collide: [1.4, 1.3] },
    // 가로등 6기
    { key: 'lantern', x: -4.9, z: 43.5, h: 3.5, face: 0 },
    { key: 'lantern', x: -4.9, z: 60.5, h: 3.5, face: 0 },
    { key: 'lantern', x: -4.9, z: 77.0, h: 3.5, face: 0 },
    { key: 'lantern', x: 4.9, z: 68.6, h: 3.5, face: Math.PI },
    { key: 'lantern', x: 23.4, z: 56.5, h: 3.5, face: Math.PI / 2 },
    { key: 'lantern', x: 23.4, z: 72.5, h: 3.5, face: Math.PI / 2 },
    // 게시판 · 여관 간판 · 대장간 · 수레
    { key: 'board', x: -5.6, z: 57.2, h: 2.4, face: Math.PI / 2, collide: [1.3, 0.9] },
    { key: 'innSign', x: 25.0, z: 53.8, h: 2.8, face: -Math.PI / 2, collide: [0.7, 0.7] },
    { key: 'forge', x: -17.4, z: 68.6, w: 2.7, face: 0, collide: [1.3, 1.1] },
    { key: 'cart', x: 5.4, z: 57.6, w: 2.8, face: -1.9, collide: [1.5, 1.2] },
    // 나룻배 — 정박 1 + 유람 1(동적)
    { key: 'boat', x: 17.7, z: 42.0, h: 1.5, y: -1.72, rotY: Math.PI / 2 + 0.06, name: 'MooredBoat' },
    { key: 'boat', x: 20.2, z: 78.0, h: 1.5, y: -1.72, rotY: Math.PI / 2, name: 'FerryBoat', dynamic: true }
  ];
  // NPC — 성문 경비대장·석궁병 2·학자
  instances.push(
    { key: 'captain', x: 3.1, z: 36.3, h: 1.9, face: 0.15, name: 'GateCaptain', collide: [0.45, 0.45] },
    { key: 'guard', x: -3.2, z: 36.1, h: 1.88, face: 0, name: 'GateGuardL', collide: [0.4, 0.4] },
    { key: 'guard', x: 4.3, z: 37.6, h: 1.88, face: 0.4, name: 'GateGuardR', collide: [0.4, 0.4] },
    { key: 'scholar', x: -7.4, z: 58.8, h: 1.84, face: Math.PI / 2, name: 'ArdenScholar', collide: [0.4, 0.4] }
  );

  const dynamic = { ferry: null, ferryT: 0, glows: [] };
  const loaded = {}; // key → {scene, size}
  let glbTris = 0;
  const glbTexStat = { source: 0, downscaled: 0, srcBytes: 0, capBytes: 0 };

  function loadGLB(key) {
    return new Promise((resolve) => {
      const def = glbDefs[key];
      const loader = new GLTFLoader(opts.manager);
      loader.load(def.url, (gltf) => {
        const src = gltf.scene;
        src.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(src);
        const size = box.getSize(new THREE.Vector3());
        const cap = def.texCap || 1024;
        const seenTex = new Set();
        src.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = def.shadow !== false; o.receiveShadow = true;
            if (o.material) {
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) {
                m.side = THREE.FrontSide;
                m.metalness = Math.min(1, (m.metalness ?? 0));
                for (const slot of GLB_TEX_SLOTS) {
                  const t = m[slot];
                  if (!t || seenTex.has(t.uuid)) continue;
                  seenTex.add(t.uuid);
                  const img = t.image; const w = (img && img.width) || 0, h = (img && img.height) || 0;
                  if (w && h) {
                    glbTexStat.source += 1;
                    glbTexStat.srcBytes += w * h * 4 * 1.334;
                    if (Math.max(w, h) > cap) {
                      // 경량화 ③ — 2K 임베드 텍스처(베이스컬러·노멀)를 1K/512 캔버스로 다운스케일
                      m[slot] = downscaleGLBTexture(t, cap);
                      t.dispose(); glbTexStat.downscaled += 1;
                      glbTexStat.capBytes += cap * cap * 4 * 1.334;
                    } else {
                      t.anisotropy = 4; glbTexStat.capBytes += w * h * 4 * 1.334;
                    }
                  } else if (t.map) t.anisotropy = 4;
                }
                m.needsUpdate = true;
              }
            }
          }
        });
        loaded[key] = { scene: src, size, min: box.min.clone(), max: box.max.clone() };
        resolve(key);
      }, undefined, (err) => { console.warn('[arden] GLB load failed', key, err); loaded[key] = null; resolve(key); });
    });
  }

  function instantiate(def, idx) {
    const src = loaded[def.key];
    if (!src) return null;
    const wrap = new THREE.Group();
    wrap.name = def.name || ('GLB_' + def.key + '_' + idx);
    const inst = src.scene.clone(true);
    const s = def.h ? def.h / src.size.y : (def.w ? def.w / src.size.x : 1);
    inst.scale.setScalar(s);
    const cx = (src.min.x + src.max.x) / 2, cz = (src.min.z + src.max.z) / 2;
    inst.position.set(-cx * s, -src.min.y * s, -cz * s);
    wrap.add(inst);
    wrap.position.set(def.x, def.y ?? G, def.z);
    wrap.rotation.y = def.rotY !== undefined ? def.rotY : ((def.face ?? 0) + Math.PI); // 모델 정면 = −Z → +Z 보정
    group.add(wrap);
    glbTris += glbDefs[def.key].tris;
    if (def.collide) {
      const hx = def.collide[0], hz = def.collide[1];
      colliders.push({ x1: def.x - hx, x2: def.x + hx, z1: def.z - hz, z2: def.z + hz });
    }
    return wrap;
  }

  /* ── ⑥ 도시 조명 — 대장간 화로 · 광장 랜턴 (점광 2기) + 가로등 글로우 스프라이트 ── */
  const lights = {};
  {
    const forgeLight = new THREE.PointLight(0xff8a3c, 22, 16, 2);
    forgeLight.position.set(-17.4, 1.7, 67.4); forgeLight.name = 'ForgeLight'; group.add(forgeLight); lights.forge = forgeLight;
    const plazaLight = new THREE.PointLight(0xffb066, 14, 22, 2);
    plazaLight.position.set(-4.9, 3.4, 60.5); plazaLight.name = 'PlazaLanternLight'; group.add(plazaLight); lights.plaza = plazaLight;

    // 글로우 스프라이트 (가로등 유리 + 대장간 화구 + 도개교 횃불은 키트 스프라이트가 담당)
    const gcv = document.createElement('canvas'); gcv.width = gcv.height = 64;
    const gx = gcv.getContext('2d'); const grd = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,236,190,1)'); grd.addColorStop(0.35, 'rgba(255,196,110,0.55)'); grd.addColorStop(1, 'rgba(255,160,70,0)');
    gx.fillStyle = grd; gx.fillRect(0, 0, 64, 64);
    const gtex = new THREE.CanvasTexture(gcv); gtex.colorSpace = THREE.SRGBColorSpace;
    const glowMat = new THREE.SpriteMaterial({ map: gtex, color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.9 });
    const glowSpots = [
      [-4.9, 3.42, 43.5, 2.4], [-4.9, 3.42, 60.5, 2.6], [-4.9, 3.42, 77.0, 2.4],
      [4.9, 3.42, 68.6, 2.4], [23.4, 3.42, 56.5, 2.4], [23.4, 3.42, 72.5, 2.4],
      [-17.4, 1.15, 67.7, 2.8]
    ];
    for (const [x, y, z, sc] of glowSpots) {
      const sp = new THREE.Sprite(glowMat); sp.position.set(x, y, z); sp.scale.set(sc, sc, 1);
      sp.userData.baseScale = sc; sp.userData.phase = (x * 1.7 + z * 0.9) % 6.28; group.add(sp); dynamic.glows.push(sp);
    }
  }

  /* ── ⑦ 충돌체 — 해자·도개교·운하 ── */
  // 해자: 도개교 통로(|x|≤2.55) 밖은 전부 막힘
  colliders.push({ x1: -80, x2: -2.55, z1: 10, z2: 35.75 });
  colliders.push({ x1: 2.55, x2: 80, z1: 10, z2: 35.75 });
  // 성문 쇠창살 앞 정지선
  colliders.push({ x1: -3.0, x2: 3.0, z1: 22.2, z2: 24.35 });
  // 운하(다리 폭 구간만 통행)
  const bHalf = 0.92;
  let zPrev = 35.5;
  for (const bz of L.bridges) {
    colliders.push({ x1: 15.55, x2: 22.45, z1: zPrev, z2: bz - bHalf });
    zPrev = bz + bHalf;
  }
  colliders.push({ x1: 15.55, x2: 22.45, z1: zPrev, z2: 103 });

  /* ── ⑧ 상호작용 지점 (POI) ── */
  const pois = [
    { id: 'gate', name: '아덴 성문 경비병', x: 3.0, z: 36.2, r: 3.4,
      text: '「성문은 통제 중이다. 공주의 명령서 없이는 누구도 들일 수 없소.」\n— 쇠창살이 내려진 성문. 2막 본편에서 《공주의 명령서》를 손에 넣어야 열린다.' },
    { id: 'waterway', name: '성벽 밑 지하수로 출구', x: 15.2, z: 39.2, r: 4.6,
      text: '「녹슨 쇠창살로 막혀 있다. 바깥 운하 쪽에서는 열 수 없다.」\n— 고향 마을 우물·지하 묘지 수로로 이어지는 잠입로. 안쪽에서만 열린다.' },
    { id: 'inn', name: '아덴 여관 «황금 사자»', x: 24.4, z: 54.4, r: 3.2,
      text: '여행자와 용병으로 북적이는 여관.\n— 2막 본편에서 두 번째 동료가 머무는 곳. (여관 용병 고용소는 후속 개방)' },
    { id: 'forge', name: '대장간', x: -16.2, z: 67.2, r: 3.2,
      text: '화덕의 불길이 이글거린다. 모루 위에 식지 않은 검 한 자루가 놓여 있다.\n— 2막 본편에서 아덴 왕실 장비를 벼릴 수 있다.' },
    { id: 'board', name: '용병 의뢰 게시판', x: -5.2, z: 57.2, r: 2.8,
      text: '«성벽 보수 인부 모집» «늪지대 실종자 수색» «폐광산 정찰» — 의뢰서가 빼곡하다.\n— 동료·용병 고용소는 《공주의 명령서》 수령 후 열린다.' },
    { id: 'stall', name: '시장 노점', x: -15.4, z: 52.6, r: 2.8,
      text: '붉은 천막 아래 과일과 빵이 가지런하다.\n「아덴 시장에 온 걸 환영하오, 순례자.」' },
    { id: 'bridge', name: '운하 인도교', x: 19, z: 48, r: 2.4,
      text: '아치형 목조 인도교. 아래로 운하 물길이 성채 해자로 흘러든다.' },
    { id: 'scholar', name: '아덴 학자', x: -7.0, z: 59.6, r: 2.4,
      text: '「왕이 사라진 뒤로 성문은 굳게 닫혔소. 공주님조차 명령서 없이는 성에 들지 못하지…」' }
  ];

  /* ── ⑨ 비동기 GLB 로드 후 배치 ── */
  let readyResolve; const ready = new Promise((res) => { readyResolve = res; });
  (async () => {
    const keys = Object.keys(glbDefs);
    let done = 0; const total = keys.length;
    await Promise.all(keys.map((k) => loadGLB(k).then(() => { done += 1; if (opts.onProgress) opts.onProgress(done / total); })));
    const instancedKeys = new Set();
    instances.forEach((def, i) => {
      const w = instantiate(def, i);
      if (def.dynamic && w) dynamic.ferry = w;
    });
    readyResolve(world);
  })();

  /* ── ⑩ 업데이트 (게이트·불꽃·나룻배·글로우) ── */
  const state = { time: 0 };
  function update(dt = 0.016) {
    const d = Math.min(0.1, Math.max(0, dt));
    state.time += d; const t = state.time;
    comp.update(d);
    // 유람 나룻배 — 운하 남단(96) ↔ 광장 앞(56) 왕복
    if (dynamic.ferry) {
      const span = 40, cyc = (Math.sin(t * 0.085) * 0.5 + 0.5) * span;
      const z = 56 + cyc;
      const dir = Math.cos(t * 0.085) >= 0 ? 1 : -1;
      dynamic.ferry.position.set(19.9, -1.72 + Math.sin(t * 1.6) * 0.035, z);
      dynamic.ferry.rotation.y = Math.PI / 2 + (dir > 0 ? 0 : Math.PI) + Math.sin(t * 0.9) * 0.02;
    }
    // 물 셰이더 시간 (남향 흐름 잔물결·포말·반짝임)
    waterUniforms.uTime.value = t;
    // 가로등·화덕 글로우 일렁임
    for (const sp of dynamic.glows) {
      const k = 1 + 0.09 * Math.sin(t * 9.2 + sp.userData.phase) + 0.05 * Math.sin(t * 21.3 + sp.userData.phase * 1.7);
      sp.scale.set(sp.userData.baseScale * k, sp.userData.baseScale * k, 1);
    }
    if (lights.forge) lights.forge.intensity = 22 * (0.86 + 0.14 * Math.sin(t * 11.1) * Math.sin(t * 3.3 + 0.7));
    if (lights.plaza) lights.plaza.intensity = 14 * (0.93 + 0.07 * Math.sin(t * 8.3));
  }

  function countTris(obj) {
    let t = 0; obj.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    return Math.round(t);
  }
  function textureVramMB() {
    const seen = new Set(); let bytes = 0, count = 0;
    group.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        for (const slot of GLB_TEX_SLOTS) {
          const t = m[slot]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
          const img = t.image; const w = img ? (img.width || 0) : 0, h = img ? (img.height || 0) : 0;
          if (w && h) { bytes += w * h * 4 * 1.334; count += 1; }
        }
      }
    });
    return { textures: count, mb: +(bytes / 1048576).toFixed(1) };
  }
  function getStats() {
    const vram = textureVramMB();
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION,
      tris: countTris(group), glbTris, houses: houses.length, glbs: instances.length, glbKeys: Object.keys(glbDefs).length,
      gate: comp.getGateState(), castle: { style: comp.style, tris: comp.assemblies.ironclad.stats.tris },
      cityTris: cityGroup.userData.tris, cityBatchParts: cityGroup.children.length,
      water: { shader: 'ArdenWaterGLSL', uniforms: Object.keys(waterUniforms).length },
      perf: {
        terrainTris: env.stats.terrainTris, terrainSegments: env.stats.terrainSegments,
        prunedStyles: prunedStyles.styles, prunedTris: prunedStyles.tris, prunedMaterials: prunedStyles.materials, prunedTextures: prunedStyles.textures,
        glbTexSource: glbTexStat.source, glbTexDownscaled: glbTexStat.downscaled,
        glbTexSrcMB: +(glbTexStat.srcBytes / 1048576).toFixed(1), glbTexCapMB: +(glbTexStat.capBytes / 1048576).toFixed(1),
        textureVram: vram
      }
    };
  }
  function dispose() {
    group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    comp.dispose(); ardenBannerTex.dispose();
    waterMat.dispose(); waterNoiseTex.dispose(); ardenCobble.map.dispose(); ardenCobble.bumpMap.dispose();
  }

  const world = {
    moduleId: MODULE_ID, version: MODULE_VERSION, group, comp, royalMats: royal, ironMats: iron,
    waterMat, waterUniforms, cobbleTextures: ardenCobble, prunedStyles, glbTexStat,
    layout: ARDEN_LAYOUT, colliders, pois, houses, ready, update, getStats, dispose,
    dynamic, state, lights, anchors: {
      spawn: L.spawn, gate: { x: L.gate.x, z: L.gate.stopZ }, bridges: L.bridges, canalX: L.canal.x,
      waterway: { x: L.waterway.x, z: L.waterway.z }
    }
  };
  update(0);
  return world;
}

export default Object.freeze({ MODULE_ID, MODULE_VERSION, ARDEN_LAYOUT, createArdenWorld });
