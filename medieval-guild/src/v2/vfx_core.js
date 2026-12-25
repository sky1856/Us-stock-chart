// src/v2/vfx_core.js — 《꺼져가는 등불의 순례》 v2 iOS 안전 VFX 코어 (순수 GLSL · 포스트프로세싱 0%)
// ─────────────────────────────────────────────────────────────────────────────
// · viewer-vfx.html(우리 100% 소유, PR #726) 에서 추출한 셰이더/절차 텍스처:
//     1) 3겹 노이즈 화염 (외곽 진홍 → 중간 호박 → 코어 백황) + 상승 불티 + 연기 퍼프
//     2) 깜빡이는 동적 화톳불/횃불/화덕 광원 + 바닥 반사광 풀
//     3) 발밑 룬 오라 원판 (역회전 2겹 룬 + 중심광 + 상승 베일 + 마나 입자)
// · 포스트프로세싱(컴포저·블룸·HDR 반부동소수 버퍼) 0% — 가산(Additive) 커스텀 셰이더만 사용 (WebGL1/2 · iOS Safari 안전)
// · 모든 리소스는 이 팩토리가 소유하고 dispose() 한 번으로 전부 해제.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';

export const VFX_MODULE_ID = 'vfx_core_v2';
export const VFX_POSTPROCESSING = 'none'; // 포스트프로세싱(컴포저·블룸·HDR 버퍼) 미사용 명시

/* ═══════════════════════════════════════════════════════════════════════════
   유틸 — 시드 RNG · 캔버스 텍스처 · 룬 드로잉 (viewer-vfx.html 에서 그대로)
   ═══════════════════════════════════════════════════════════════════════════ */
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function makeCanvas(S) { const c = document.createElement('canvas'); c.width = c.height = S; return c; }

function canvasTexture(c, opts = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = opts.wrapS || THREE.RepeatWrapping;
  t.wrapT = opts.wrapT || THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.anisotropy = opts.aniso || 4;
  t.needsUpdate = true;
  return t;
}

function drawGlyph(g, ang, rad, size, rnd, lw) {
  const GRID = [[-0.45, -0.66], [0, -0.66], [0.45, -0.66], [-0.45, -0.12], [0, -0.12], [0.45, -0.12], [-0.45, 0.56], [0, 0.56], [0.45, 0.56]];
  g.save();
  g.translate(Math.cos(ang) * rad, Math.sin(ang) * rad);
  g.rotate(ang + Math.PI / 2);
  g.lineWidth = lw;
  const pts = [];
  if (rnd() < 0.82) pts.push([0, -0.66, 0, 0.56]);
  const strokes = 2 + Math.floor(rnd() * 3);
  for (let s = 0; s < strokes; s++) {
    const a = GRID[Math.floor(rnd() * 9)], b = GRID[Math.floor(rnd() * 9)];
    if (a !== b) pts.push([a[0], a[1], b[0], b[1]]);
  }
  for (const p of pts) {
    g.beginPath();
    g.moveTo(p[0] * size * 0.62, p[1] * size);
    g.lineTo(p[2] * size * 0.62, p[3] * size);
    g.stroke();
  }
  g.restore();
}

function drawRuneOuterCanvas(S) {
  const c = makeCanvas(S), g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff';
  g.lineCap = 'round'; g.lineJoin = 'round';
  const R = S / 2;
  const circle = (r, lw) => { g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
  circle(R * 0.958, R * 0.014);
  circle(R * 0.922, R * 0.005);
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * Math.PI * 2, major = i % 6 === 0;
    const r0 = R * (major ? 0.862 : 0.896), r1 = R * 0.918;
    g.lineWidth = major ? R * 0.010 : R * 0.004;
    g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
  }
  circle(R * 0.852, R * 0.006);
  circle(R * 0.700, R * 0.006);
  const rnd = rng(0xC0FFEE);
  for (let i = 0; i < 24; i++) {
    const a = (i + 0.5) / 24 * Math.PI * 2;
    drawGlyph(g, a, R * 0.776, R * 0.066, rnd, R * 0.0088);
  }
  g.lineWidth = R * 0.0055;
  for (let i = 0; i < 8; i++) {
    const a0 = i / 8 * Math.PI * 2, a1 = (i + 3) / 8 * Math.PI * 2;
    g.beginPath();
    g.moveTo(Math.cos(a0) * R * 0.688, Math.sin(a0) * R * 0.688);
    g.lineTo(Math.cos(a1) * R * 0.688, Math.sin(a1) * R * 0.688);
    g.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    g.save(); g.translate(Math.cos(a) * R * 0.688, Math.sin(a) * R * 0.688); g.rotate(a + Math.PI / 4);
    g.lineWidth = R * 0.005; g.strokeRect(-R * 0.022, -R * 0.022, R * 0.044, R * 0.044);
    g.restore();
  }
  circle(R * 0.672, R * 0.004);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2;
    g.save(); g.translate(Math.cos(a) * R * 0.586, Math.sin(a) * R * 0.586); g.rotate(a + Math.PI / 4);
    g.lineWidth = R * 0.005;
    g.beginPath(); g.moveTo(-R * 0.03, 0); g.lineTo(0, -R * 0.03); g.lineTo(R * 0.03, 0); g.lineTo(0, R * 0.03); g.closePath(); g.stroke();
    g.restore();
  }
  return c;
}

function drawRuneInnerCanvas(S) {
  const c = makeCanvas(S), g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff';
  g.lineCap = 'round'; g.lineJoin = 'round';
  const R = S / 2;
  const circle = (r, lw) => { g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
  circle(R * 0.965, R * 0.010);
  circle(R * 0.90, R * 0.0045);
  g.lineWidth = R * 0.006;
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + k * Math.PI / 3 + Math.PI / 2;
      const x = Math.cos(a) * R * 0.86, y = Math.sin(a) * R * 0.86;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); g.stroke();
  }
  const rnd = rng(0x5EED);
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) / 12 * Math.PI * 2;
    drawGlyph(g, a, R * 0.64, R * 0.085, rnd, R * 0.012);
  }
  circle(R * 0.52, R * 0.005);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    g.lineWidth = R * 0.004;
    g.beginPath(); g.moveTo(Math.cos(a) * R * 0.25, Math.sin(a) * R * 0.25); g.lineTo(Math.cos(a) * R * 0.52, Math.sin(a) * R * 0.52); g.stroke();
  }
  circle(R * 0.25, R * 0.008);
  g.lineWidth = R * 0.010;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * R * 0.22, y = Math.sin(a) * R * 0.22;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.closePath(); g.stroke();
  circle(R * 0.085, R * 0.008);
  g.beginPath(); g.arc(0, 0, R * 0.035, 0, Math.PI * 2); g.fill();
  return c;
}

function makeRadialCanvas(S, stops) {
  const c = makeCanvas(S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (const s of stops) gr.addColorStop(s[0], s[1]);
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return c;
}

/* ═══════════════════════════════════════════════════════════════════════════
   GLSL — 2D 심플렉스 노이즈 + FBM · 3겹 화염 · 룬 · 중심광 · 베일 · 입자
   ═══════════════════════════════════════════════════════════════════════════ */
export const NOISE_GLSL = `
vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute3(vec3 x){ return mod289(((x * 34.0) + 1.0) * x); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute3( permute3( i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
float fbm3(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) { s += a * snoise(p); p = R * p * 2.03 + 7.1; a *= 0.5; }
  return s;
}
float fbm4(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { s += a * snoise(p); p = R * p * 2.03 + 7.1; a *= 0.5; }
  return s;
}
`;

const VERT_UV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

// 3겹 노이즈 화염 (외곽 진홍 → 중간 호박 → 코어 백황)
const FLAME_FRAG = NOISE_GLSL + `
uniform float uTime, uSeed, uPulse, uIntensity;
uniform vec3 uCore, uMid, uTip;
varying vec2 vUv;

void main(){
  vec2 uv = vUv;
  float x = uv.x * 2.0 - 1.0;
  float y = uv.y;
  float t = uTime;

  vec2 p = vec2(x * 1.55 + uSeed, y * 2.15 - t * 1.15 + uSeed * 2.3);

  float w1 = fbm3(p + vec2(0.0, -t * 0.55));
  float w2 = snoise(p + vec2(7.1, 4.3) + vec2(-t * 0.35, 0.0));
  vec2 pw = p + vec2(w1 * 1.45 + x * 0.55 * (1.0 - y), w2 * 0.95);

  float n1 = fbm4(pw * 1.55 + 3.7);
  float n2 = snoise(pw * 3.6 + 13.1);

  float taper = mix(1.0, 0.05, pow(y, 0.92));
  float width = taper * (0.60 + 0.42 * (n1 * 0.5 + 0.5) + 0.22 * n2 + 0.16 * w1);
  float d = abs(x) / max(width, 0.02);

  float body = 1.0 - smoothstep(0.55, 1.12, d + y * 0.35 * n1);
  float topFade = 1.0 - smoothstep(0.50, 0.98, y + 0.33 * n1 + 0.16 * w2);
  float baseFade = smoothstep(0.0, 0.075, y);
  float alpha = clamp(body * topFade * baseFade, 0.0, 1.0);

  float coreMask = exp(-d * d * 1.6);
  float heat = coreMask * (1.0 - 0.72 * y) + n1 * 0.16 + n2 * 0.08 - 0.05;
  heat = clamp(heat, 0.0, 1.0);
  vec3 col = mix(uTip, uMid, smoothstep(0.04, 0.42, heat));
  col = mix(col, uCore, smoothstep(0.52, 0.92, heat));

  float flick = uPulse * (0.86 + 0.28 * (n1 * 0.5 + 0.5));
  gl_FragColor = vec4(col * uIntensity * flick, alpha);
}`;

const RUNE_FRAG = NOISE_GLSL + `
uniform sampler2D uMap;
uniform float uTime, uGain, uSeed, uPulse;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  vec4 tx = texture2D(uMap, vUv);
  float glow = texture2D(uMap, vUv, 3.2).a;
  float m = tx.a + glow * 0.55;
  float ang = atan(vUv.y - 0.5, vUv.x - 0.5);
  float sweep = 0.72 + 0.28 * sin(ang * 2.0 - uTime * 1.2 + uSeed);
  float breathe = 0.86 + 0.14 * sin(uTime * 1.9 + uSeed * 2.0);
  float shim = 0.86 + 0.30 * snoise(vec2(vUv.x * 5.0 + uTime * 0.45, vUv.y * 5.0 - uTime * 0.35));
  float g = sweep * breathe * shim * uPulse;
  vec3 col = uColor * (0.8 + 0.5 * shim) * uGain;
  gl_FragColor = vec4(col, clamp(m * g, 0.0, 1.5));
}`;

const VEIL_VERT = `
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const VEIL_FRAG = NOISE_GLSL + `
uniform float uTime, uPulse;
uniform vec3 uColor;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  float a = vUv.x * 6.2831853;
  vec2 dir = vec2(cos(a), sin(a));
  float n = fbm4(vec2(dir.x * 2.1 + dir.y * 0.8, dir.y * 2.1 - dir.x * 0.8 + vUv.y * 2.3 - uTime * 0.95));
  float streak = pow(max(0.0, 0.5 + 0.5 * n), 2.0);
  float base = pow(max(0.0, 1.0 - vUv.y), 1.8);
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.25);
  float soft = pow(max(0.0, 1.0 - rim), 1.35);
  float al = base * (0.20 + 0.80 * streak) * (0.06 + 0.94 * soft) * uPulse;
  gl_FragColor = vec4(uColor * (0.65 + 0.65 * streak), al * 0.80);
}`;

const GLOW_FRAG = NOISE_GLSL + `
uniform float uTime, uPulse, uGain;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float core = pow(max(0.0, 1.0 - r), 2.6);
  float breathe = 0.75 + 0.25 * sin(uTime * 2.1);
  float n = 0.85 + 0.15 * snoise(vec2(vUv.x * 6.0 + uTime * 0.6, vUv.y * 6.0 - uTime * 0.5));
  float a = core * breathe * n * uPulse * uGain;
  gl_FragColor = vec4(uColor * (0.9 + 0.6 * core), a * 0.75);
}`;

const MOTE_VERT = `
uniform float uTime, uSpan, uSize, uPixelScale, uOpacity;
uniform vec3 uColA, uColB;
uniform int uStyle;
attribute vec4 aSeed;
attribute float aSize;
varying float vA; varying vec3 vC;
void main(){
  float t = uTime;
  float ang0 = aSeed.x, r0 = aSeed.y, ph = aSeed.z, sp = aSeed.w;
  float life = fract(t * sp + ph);
  vec3 p; float sz = 1.0; float al = 1.0; float c = life;

  if (uStyle == 0) {
    float ang = ang0 + sin(t * 1.1 + ph * 31.0) * 0.8 + life * 2.2;
    float rad = r0 * (0.45 + 1.5 * life);
    p = vec3(cos(ang) * rad, life * uSpan, sin(ang) * rad);
    sz = 1.0 - life * 0.55;
    al = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.55, 1.0, life));
    c = life;
  } else if (uStyle == 1) {
    float ang = ang0 + t * (0.25 + sp * 0.5);
    float rad = r0 * (0.80 + 0.25 * sin(t * 0.7 + ph * 20.0));
    float yy = fract(ph + t * 0.04 * (0.5 + sp));
    p = vec3(cos(ang) * rad, yy * uSpan, sin(ang) * rad);
    float tw = 0.55 + 0.45 * sin(t * (1.6 + sp * 3.0) + ph * 40.0);
    al = pow(0.5 + 0.5 * tw, 1.5) * smoothstep(0.0, 0.10, yy) * (1.0 - smoothstep(0.80, 1.0, yy));
    sz = 0.85 + 0.40 * tw;
    c = 0.5 + 0.5 * tw;
  } else if (uStyle == 2) {
    float cyc = t * sp * 2.2 + ph;
    float burst = fract(cyc);
    float ang = ang0 + floor(cyc) * 2.4;
    float rad = r0 * (0.35 + 1.1 * burst);
    p = vec3(cos(ang) * rad, burst * uSpan * 0.95, sin(ang) * rad);
    float blink = step(0.34, fract(sin(floor(t * 24.0) + ph * 53.0) * 43758.5));
    al = smoothstep(0.0, 0.05, burst) * (1.0 - smoothstep(0.35, 1.0, burst)) * (0.45 + 0.55 * blink);
    sz = 1.15 - 0.50 * burst;
    c = burst;
  } else if (uStyle == 3) {
    float yy = fract(ph + t * 0.085 * (0.5 + sp));
    float ang = ang0 + yy * 3.4 + t * 0.35;
    float rad = r0 * (0.70 + 0.50 * sin(yy * 3.14159));
    p = vec3(cos(ang) * rad, yy * uSpan, sin(ang) * rad);
    float pu = 0.65 + 0.35 * sin(t * (2.0 + sp * 2.0) + ph * 30.0);
    al = pu * smoothstep(0.0, 0.12, yy) * (1.0 - smoothstep(0.72, 1.0, yy));
    sz = 0.80 + 0.35 * pu;
    c = yy;
  } else if (uStyle == 4) {
    float yy = fract(ph + t * 0.10 * (0.5 + sp));
    float ang = ang0 + yy * 2.8 + t * 0.22;
    float rad = r0 * (1.0 - 0.25 * yy);
    p = vec3(cos(ang) * rad, yy * uSpan, sin(ang) * rad);
    al = smoothstep(0.0, 0.10, yy) * (1.0 - smoothstep(0.50, 1.0, yy));
    sz = 1.0 - 0.35 * yy;
    c = yy;
  } else {
    float ang = ang0 + sin(t * 0.35 + ph * 12.0) * 0.6;
    float rad = r0 * (0.5 + 1.2 * life);
    p = vec3(cos(ang) * rad, life * uSpan, sin(ang) * rad);
    al = smoothstep(0.0, 0.15, life) * (1.0 - life) * (1.0 - life);
    sz = 1.0 + life * 1.6;
    c = life;
  }

  vA = clamp(al * uOpacity, 0.0, 1.0);
  vC = mix(uColA, uColB, c);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float ps = aSize * sz * uSize * uPixelScale / max(0.15, -mv.z);
  gl_PointSize = clamp(ps, 1.0, 220.0);
}`;

const MOTE_FRAG = `
varying float vA; varying vec3 vC;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  if (d > 1.0) discard;
  float core = pow(max(0.0, 1.0 - d), 1.8);
  float a = core * core * vA;
  vec3 col = mix(vC, vec3(1.0), pow(core, 3.0) * 0.65);
  gl_FragColor = vec4(col, a);
}`;

const MOTE_FRAG_SMOKE = `
varying float vA; varying vec3 vC;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  if (d > 1.0) discard;
  float a = pow(max(0.0, 1.0 - d), 1.7) * vA;
  gl_FragColor = vec4(vC, a);
}`;

export const SHADERS = Object.freeze({
  NOISE_GLSL, VERT_UV, FLAME_FRAG, RUNE_FRAG, VEIL_VERT, VEIL_FRAG, GLOW_FRAG, MOTE_VERT, MOTE_FRAG, MOTE_FRAG_SMOKE,
});

/* 3겹 화염 레이어 정의 (viewer-vfx 동일) */
export const FIRE_LAYERS = Object.freeze([
  Object.freeze({ key: 'outer', seed: 1.3, intensity: 0.88, core: 0xff8f30, mid: 0xdd3c0c, tip: 0x640e04 }),
  Object.freeze({ key: 'mid', seed: 4.7, intensity: 0.98, core: 0xffc64e, mid: 0xf56e14, tip: 0xa81f06 }),
  Object.freeze({ key: 'core', seed: 8.1, intensity: 1.12, core: 0xfff0bf, mid: 0xffcf50, tip: 0xff8418 }),
]);
const FLAME_DIMS = [[1.46, 1.70], [1.06, 1.34], [0.64, 0.98]];

/* 룬 오라 팔레트 — 달빛 백금(신전) · 따뜻한 불씨(화톳불) */
export const RUNE_PALETTES = Object.freeze({
  moon: Object.freeze({
    color: 0xb9c8ff, innerColor: 0xe8eeff, glow: 0xa2b6ff, veil: 0x9fb2ff,
    moteA: 0xffffff, moteB: 0x8ea6ff, light: 0xa9bcff, lightIntensity: 26,
  }),
  ember: Object.freeze({
    color: 0xff8a2a, innerColor: 0xffd36b, glow: 0xff7a1e, veil: 0xff6a1c,
    moteA: 0xffd98a, moteB: 0xff4a10, light: 0xff7a24, lightIntensity: 22,
  }),
});

/* 유기적 깜빡임 곡선 (viewer-vfx pulseFn 동일) */
function pulseFn(t, s) {
  const v = 0.50 * Math.sin(t * 6.3 + s) + 0.28 * Math.sin(t * 11.9 + s * 2.7) + 0.34 * Math.sin(t * 2.4 + s * 0.9) + 0.14 * Math.sin(t * 17.7 + s * 4.3);
  return 0.84 + 0.22 * v;
}

/* ═══════════════════════════════════════════════════════════════════════════
   createVfx — 한 씬의 모든 VFX 를 소유하는 팩토리
   ═══════════════════════════════════════════════════════════════════════════ */
export function createVfx({ anisotropy = 4 } = {}) {
  const updaters = [];        // (t) => void
  const matSet = new Set();
  const geoSet = new Set();
  const texSet = new Set();
  const moteMats = [];
  const stats = { flames: 0, torches: 0, campfires: 0, runeCircles: 0, points: 0, lights: 0 };
  let pixelScale = 600;

  const reg = (m) => { matSet.add(m); return m; };
  const regGeo = (g) => { geoSet.add(g); return g; };
  const regTex = (t) => { texSet.add(t); return t; };
  const regLight = (l) => { stats.lights++; return l; };

  /* ── 텍스처 ── */
  const runeOuterTex = regTex(canvasTexture(drawRuneOuterCanvas(1024), { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, aniso: anisotropy }));
  const runeInnerTex = regTex(canvasTexture(drawRuneInnerCanvas(1024), { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, aniso: anisotropy }));
  const poolTex = regTex(canvasTexture(makeRadialCanvas(256, [
    [0, 'rgba(255,255,255,0.95)'], [0.22, 'rgba(255,255,255,0.55)'], [0.55, 'rgba(255,255,255,0.16)'], [1, 'rgba(255,255,255,0)'],
  ]), { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));

  /* ── 재질 팩토리 ── */
  function makeFlameMaterial(cfg) {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSeed: { value: cfg.seed }, uPulse: { value: 1 },
        uIntensity: { value: cfg.intensity },
        uCore: { value: new THREE.Color(cfg.core) },
        uMid: { value: new THREE.Color(cfg.mid) },
        uTip: { value: new THREE.Color(cfg.tip) },
      },
      vertexShader: VERT_UV, fragmentShader: FLAME_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    return reg(m);
  }

  function makeCrossedPlanesGeometry(w, h, planes) {
    const pos = [], uv = [], idx = [];
    const n = planes || 3;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI;
      const ca = Math.cos(a), sa = Math.sin(a);
      const base = pos.length / 3;
      const hw = w * 0.5;
      const pts = [[-hw, 0], [hw, 0], [hw, h], [-hw, h]];
      for (const q of pts) pos.push(q[0] * ca, q[1], -q[0] * sa);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return regGeo(g);
  }

  function makeGlowMaterial(color, gain = 1) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPulse: { value: 1 }, uGain: { value: gain }, uColor: { value: new THREE.Color(color) } },
      vertexShader: VERT_UV, fragmentShader: GLOW_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    return reg(m);
  }

  function makeRuneMaterial(tex, seed, color, gain = 1) {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex }, uTime: { value: 0 }, uColor: { value: new THREE.Color(color) },
        uGain: { value: gain }, uSeed: { value: seed }, uPulse: { value: 1.0 },
      },
      vertexShader: VERT_UV, fragmentShader: RUNE_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    return reg(m);
  }

  /* ── 입자(불티 · 연기 · 마나) ── */
  function makeMoteGeometry(count, rMin, rMax, sMin, sMax, seed) {
    const rnd = rng(seed), seeds = new Float32Array(count * 4), sizes = new Float32Array(count), pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = rnd() * Math.PI * 2;
      seeds[i * 4 + 1] = rMin + rnd() * (rMax - rMin);
      seeds[i * 4 + 2] = rnd();
      seeds[i * 4 + 3] = 0.45 + rnd() * 0.9;
      sizes[i] = sMin + rnd() * (sMax - sMin);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    return regGeo(g);
  }
  function makeMoteMaterial(opts) {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSpan: { value: opts.span }, uSize: { value: opts.size || 1 },
        uPixelScale: { value: pixelScale }, uOpacity: { value: opts.opacity === undefined ? 1 : opts.opacity },
        uColA: { value: new THREE.Color(opts.colA) }, uColB: { value: new THREE.Color(opts.colB) },
        uStyle: { value: opts.style || 0 },
      },
      vertexShader: MOTE_VERT, fragmentShader: opts.smoke ? MOTE_FRAG_SMOKE : MOTE_FRAG,
      transparent: true, depthWrite: false,
      blending: opts.smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    reg(m);
    moteMats.push(m);
    return m;
  }
  function makePoints(geo, mat) {
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    stats.points++;
    return p;
  }

  /* ── 3겹 화염 스택 ── */
  function makeFlameStack(scale = 1) {
    const group = new THREE.Group();
    const mats = [];
    for (let i = 0; i < 3; i++) {
      const mat = makeFlameMaterial(FIRE_LAYERS[i]);
      mats.push(mat);
      const mesh = new THREE.Mesh(makeCrossedPlanesGeometry(FLAME_DIMS[i][0] * scale, FLAME_DIMS[i][1] * scale, 3), mat);
      mesh.renderOrder = 2 + i;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    stats.flames++;
    return { group, mats };
  }

  /* ── 바닥 반사광 풀 (가산 스프라이트) ── */
  function makeGroundPool(color, size, opacity = 0.3) {
    const mat = new THREE.MeshBasicMaterial({
      map: poolTex, color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    reg(mat);
    const pool = new THREE.Mesh(regGeo(new THREE.PlaneGeometry(size, size)), mat);
    pool.rotation.x = -Math.PI / 2;
    pool.renderOrder = 0;
    return { mesh: pool, mat };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     횃불 — 기둥(석주) + 철제 팔·화로 + 3겹 화염 + 불티 + 깜빡이는 광원
     ═══════════════════════════════════════════════════════════════════════ */
  function createTorch({ height = 3.4, flameScale = 0.62, seed = 1.0, lightColor = 0xff9a4a, lightIntensity = 30, lightDistance = 16 } = {}) {
    const group = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8a7f72, roughness: 0.92, metalness: 0.04 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.55, metalness: 0.75 });
    reg(stoneMat); reg(ironMat);

    const base = new THREE.Mesh(regGeo(new THREE.CylinderGeometry(0.42, 0.5, 0.34, 10)), stoneMat);
    base.position.y = 0.17; base.castShadow = true; base.receiveShadow = true; group.add(base);

    const col = new THREE.Mesh(regGeo(new THREE.CylinderGeometry(0.16, 0.23, height - 0.34, 12)), stoneMat);
    col.position.y = 0.34 + (height - 0.34) / 2; col.castShadow = true; col.receiveShadow = true; group.add(col);

    const cap = new THREE.Mesh(regGeo(new THREE.BoxGeometry(0.52, 0.12, 0.52)), stoneMat);
    cap.position.y = height + 0.04; cap.castShadow = true; group.add(cap);

    const cup = new THREE.Mesh(regGeo(new THREE.CylinderGeometry(0.26, 0.12, 0.3, 12)), ironMat);
    cup.position.y = height + 0.28; cup.castShadow = true; group.add(cup);
    const rim = new THREE.Mesh(regGeo(new THREE.TorusGeometry(0.26, 0.03, 6, 18)), ironMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = height + 0.43; group.add(rim);

    const coalMat = makeGlowMaterial(0xff7a1c, 1.15);
    const coal = new THREE.Mesh(regGeo(new THREE.PlaneGeometry(0.72, 0.72)), coalMat);
    coal.rotation.x = -Math.PI / 2; coal.position.y = height + 0.445; coal.renderOrder = 1; group.add(coal);

    const flame = makeFlameStack(flameScale);
    flame.group.position.y = height + 0.40;
    group.add(flame.group);

    const emberMat = makeMoteMaterial({ span: 1.25, size: 1, opacity: 1, colA: 0xffd98a, colB: 0xff3c0a, style: 0 });
    const embers = makePoints(makeMoteGeometry(44, 0.03, 0.16, 0.020, 0.045, 3333 + Math.round(seed * 97)), emberMat);
    embers.position.y = height + 0.46; embers.renderOrder = 6; group.add(embers);

    const light = regLight(new THREE.PointLight(lightColor, lightIntensity, lightDistance, 2.0));
    light.position.set(0, height + 0.75, 0);
    group.add(light);

    const phase = seed * 1.7;
    updaters.push((t) => {
      const pulse = pulseFn(t, 2.4 + phase);
      const tt = t + phase * 9.0;
      for (let i = 0; i < 3; i++) { flame.mats[i].uniforms.uTime.value = tt; flame.mats[i].uniforms.uPulse.value = pulse; }
      coalMat.uniforms.uTime.value = tt; coalMat.uniforms.uPulse.value = pulse;
      emberMat.uniforms.uTime.value = tt;
      light.intensity = lightIntensity * pulse;
      light.position.x = Math.sin(t * 7.3 + phase) * 0.06;
      light.position.z = Math.cos(t * 6.1 + phase) * 0.06;
    });

    stats.torches++;
    return { group, light, flame, height };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     모닥불 / 화덕 — 돌 화덕 + 장작 + 3겹 화염 + 불티 + 연기 + 바닥 풀 + 광원
     ═══════════════════════════════════════════════════════════════════════ */
  function createCampfire({ scale = 1.0, seed = 1.0, lightIntensity = 55, lightDistance = 22, lightColor = 0xff8a3c, poolSize = 5.2, smoke = true, withPit = true } = {}) {
    const group = new THREE.Group();
    const charcoalMat = new THREE.MeshStandardMaterial({ color: 0x070302, roughness: 0.95, metalness: 0.02, emissive: 0xff1a01, emissiveIntensity: 0.75 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x4c463e, roughness: 0.95, metalness: 0.03 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1a1613, roughness: 0.55, metalness: 0.72 });
    reg(charcoalMat); reg(stoneMat); reg(ironMat);

    if (withPit) {
      const pit = new THREE.Mesh(regGeo(new THREE.CircleGeometry(0.74 * scale, 28)), new THREE.MeshStandardMaterial({ color: 0x050302, roughness: 1.0, metalness: 0 }));
      reg(pit.material);
      pit.rotation.x = -Math.PI / 2; pit.position.y = 0.016; pit.receiveShadow = true; group.add(pit);

      const rnd = rng(555 + Math.round(seed * 37));
      const stoneGeo = regGeo(new THREE.DodecahedronGeometry(0.155 * scale, 0));
      const ring = new THREE.InstancedMesh(stoneGeo, stoneMat, 11);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
      for (let i = 0; i < 11; i++) {
        const a = i / 11 * Math.PI * 2 + rnd() * 0.2;
        const r = (0.56 + rnd() * 0.07) * scale;
        e.set(rnd() * 1.2, rnd() * 6.28, rnd() * 1.2); q.setFromEuler(e);
        v.set(Math.cos(a) * r, 0.09 * scale + rnd() * 0.03, Math.sin(a) * r);
        const sc = (0.82 + rnd() * 0.42) * scale; s.set(sc, sc * (0.75 + rnd() * 0.3), sc);
        m4.compose(v, q, s); ring.setMatrixAt(i, m4);
      }
      ring.castShadow = true; ring.receiveShadow = true; ring.instanceMatrix.needsUpdate = true;
      group.add(ring);

      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 + 0.4;
        const log = new THREE.Mesh(regGeo(new THREE.CylinderGeometry(0.056 * scale, 0.068 * scale, 0.7 * scale, 9)), charcoalMat);
        log.position.set(Math.cos(a) * 0.16 * scale, 0.15 * scale + (i % 2) * 0.03, Math.sin(a) * 0.16 * scale);
        log.rotation.z = Math.PI / 2 - 0.42; log.rotation.y = a + Math.PI / 2; log.castShadow = true;
        group.add(log);
      }
    }

    const coalMat = makeGlowMaterial(0xff7a1c, 1.15);
    const coal = new THREE.Mesh(regGeo(new THREE.PlaneGeometry(0.86 * scale, 0.86 * scale)), coalMat);
    coal.rotation.x = -Math.PI / 2; coal.position.y = 0.18 * scale; coal.renderOrder = 1; group.add(coal);

    const flame = makeFlameStack(scale);
    flame.group.position.y = 0.14 * scale;
    group.add(flame.group);

    const emberMat = makeMoteMaterial({ span: 2.1 * scale, size: 1, opacity: 1, colA: 0xffd98a, colB: 0xff3c0a, style: 0 });
    const embers = makePoints(makeMoteGeometry(Math.round(140 * Math.min(1.4, scale)), 0.05, 0.42 * scale, 0.024, 0.056, 1111 + Math.round(seed * 53)), emberMat);
    embers.position.y = 0.22 * scale; embers.renderOrder = 6; group.add(embers);

    let smokeMat = null, smokePts = null;
    if (smoke) {
      smokeMat = makeMoteMaterial({ span: 2.7 * scale, size: 1, opacity: 0.15, colA: 0x7a6a62, colB: 0x3a3431, style: 5, smoke: true });
      smokePts = makePoints(makeMoteGeometry(26, 0.06, 0.30, 0.36, 0.66, 2222 + Math.round(seed * 29)), smokeMat);
      smokePts.position.y = 1.02 * scale; smokePts.renderOrder = 1; group.add(smokePts);
    }

    const pool = makeGroundPool(0xff8a3a, poolSize, 0.30);
    pool.mesh.position.y = 0.024; group.add(pool.mesh);

    const light = regLight(new THREE.PointLight(lightColor, lightIntensity, lightDistance, 2.0));
    light.position.set(0, 0.95 * scale, 0); group.add(light);

    const phase = seed * 1.3;
    updaters.push((t) => {
      const pulse = pulseFn(t, 1.3 + phase);
      const tt = t + phase * 11.0;
      for (let i = 0; i < 3; i++) { flame.mats[i].uniforms.uTime.value = tt; flame.mats[i].uniforms.uPulse.value = pulse; }
      coalMat.uniforms.uTime.value = tt; coalMat.uniforms.uPulse.value = pulse;
      emberMat.uniforms.uTime.value = tt;
      if (smokeMat) smokeMat.uniforms.uTime.value = tt;
      light.intensity = lightIntensity * pulse;
      light.position.x = Math.sin(t * 8.1 + phase) * 0.06;
      light.position.y = 0.95 * scale + Math.sin(t * 9.3 + phase) * 0.06;
      light.position.z = Math.cos(t * 7.7 + phase) * 0.06;
      pool.mat.opacity = 0.30 * pulse;
    });

    stats.campfires++;
    return { group, light, flame };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     발밑 룬 오라 원판 — 역회전 2겹 룬 + 중심광 + 상승 베일 + 마나 입자 + 광원
     ═══════════════════════════════════════════════════════════════════════ */
  function createRuneCircle({ radius = 4.6, palette = 'moon', veil = false, veilHeight, seed = 0.7, light = true, motes = true } = {}) {
    const pal = RUNE_PALETTES[palette] || RUNE_PALETTES.moon;
    const group = new THREE.Group();
    const D = radius * 2;

    const outerMat = makeRuneMaterial(runeOuterTex, seed, pal.color, 1.15);
    const innerMat = makeRuneMaterial(runeInnerTex, seed + 2.2, pal.innerColor, 1.3);

    const outer = new THREE.Mesh(regGeo(new THREE.PlaneGeometry(D, D)), outerMat);
    outer.rotation.x = -Math.PI / 2; outer.position.y = 0.008; outer.renderOrder = 1; group.add(outer);

    const inner = new THREE.Mesh(regGeo(new THREE.PlaneGeometry(D * 0.67, D * 0.67)), innerMat);
    inner.rotation.x = -Math.PI / 2; inner.position.y = 0.012; inner.renderOrder = 1; group.add(inner);

    const glowMat = makeGlowMaterial(pal.glow, 0.95);
    const glow = new THREE.Mesh(regGeo(new THREE.PlaneGeometry(D * 0.78, D * 0.78)), glowMat);
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.016; glow.renderOrder = 1; group.add(glow);

    let veilMat = null, veilMesh = null;
    if (veil) {
      veilMat = reg(new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uPulse: { value: 1 }, uColor: { value: new THREE.Color(pal.veil) } },
        vertexShader: VEIL_VERT, fragmentShader: VEIL_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
      const vr = radius * 0.30, vh = veilHeight || radius * 0.32;
      veilMesh = new THREE.Mesh(regGeo(new THREE.CylinderGeometry(vr, vr, vh, 48, 1, true)), veilMat);
      veilMesh.position.y = vh / 2 + 0.02; veilMesh.renderOrder = 2; group.add(veilMesh);
    }

    let moteMat = null, motePoints = null;
    if (motes) {
      moteMat = makeMoteMaterial({ span: radius * 0.26, size: 1, opacity: 1, colA: pal.moteA, colB: pal.moteB, style: 4 });
      motePoints = makePoints(makeMoteGeometry(110, radius * 0.10, radius * 0.30, radius * 0.0055, radius * 0.013, 9001), moteMat);
      motePoints.position.y = 0.03; motePoints.renderOrder = 6; group.add(motePoints);
    }

    let lightObj = null;
    if (light) {
      lightObj = regLight(new THREE.PointLight(pal.light, pal.lightIntensity, radius * 3.4, 2.0));
      lightObj.position.set(0, 1.1, 0); group.add(lightObj);
    }

    updaters.push((t) => {
      const pulse = 0.88 + 0.12 * Math.sin(t * 1.9 + seed);
      outer.rotation.z = t * 0.11;
      inner.rotation.z = -t * 0.17;
      outerMat.uniforms.uTime.value = t; outerMat.uniforms.uPulse.value = pulse;
      innerMat.uniforms.uTime.value = t; innerMat.uniforms.uPulse.value = pulse;
      glowMat.uniforms.uTime.value = t; glowMat.uniforms.uPulse.value = pulse;
      if (veilMat) { veilMat.uniforms.uTime.value = t; veilMat.uniforms.uPulse.value = pulse; }
      if (moteMat) moteMat.uniforms.uTime.value = t;
      if (lightObj) lightObj.intensity = pal.lightIntensity * (0.85 + 0.15 * Math.sin(t * 1.9 + seed));
    });

    stats.runeCircles++;
    return { group, outer, inner, glow, light: lightObj };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     업데이트 · 픽셀 스케일 · 정리
     ═══════════════════════════════════════════════════════════════════════ */
  function update(t) {
    for (let i = 0; i < updaters.length; i++) updaters[i](t);
  }

  function setPixelScale(px) {
    pixelScale = px;
    for (const m of moteMats) m.uniforms.uPixelScale.value = px;
  }

  function dispose() {
    for (const g of geoSet) g.dispose();
    for (const m of matSet) m.dispose();
    for (const tex of texSet) tex.dispose();
    geoSet.clear(); matSet.clear(); texSet.clear(); updaters.length = 0; moteMats.length = 0;
  }

  return {
    update, setPixelScale, dispose,
    makeFlameStack, makeFlameMaterial, makeCrossedPlanesGeometry, makeGlowMaterial, makeRuneMaterial,
    makeMoteGeometry, makeMoteMaterial, makePoints, makeGroundPool,
    createTorch, createCampfire, createRuneCircle,
    runeOuterTex, runeInnerTex, poolTex,
    stats,
  };
}

export default createVfx;
