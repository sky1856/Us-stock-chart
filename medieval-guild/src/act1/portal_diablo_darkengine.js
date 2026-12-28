/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — 주인공 개인 귀환 포탈 「디아블로 스타일 차원 균열」
 * portal_diablo_darkengine.js  (ES module · Three.js r169 로컬 벤더 · 0원 절차 자산)
 * ─────────────────────────────────────────────────────────────────────────────
 * · 박지훈 님 확정(2026-12-26): "주인공 개인 포탈 추가" · "디아블로 스타일" · "귀환용"
 *   기준 시안: downloads/concept-diablo-town-portal.png
 *   → 어두운 마을 돌바닥 + 따뜻한 횃불 대비, 푸른 소용돌이 차원 균열 · 회전 룬 링 · 지면 반사광.
 *
 * · 외형 (높이 2.4m × 폭 1.35m 수직 타원형 균열 — 1유닛 = 1m, y=0 지면, 정면 +Z):
 *     ① 도메인 워핑 소용돌이(Swirl Vortex) GLSL — 암청색 보이드 → 코발트 → 시안 → 백청 림
 *        + 별빛 패럴랙스(층마다 다른 각속도로 도는 성운 입자) 깊이감
 *     ② 푸른 화염/번개 리본 아우라 GLSL(맥동 + 위로 승천하는 난류) — 십자 단면까지 DoubleSide
 *     ③ 회전하는 고대 룬 링 — CanvasTexture 절차 룬 문자 16종 · AdditiveBlending · DoubleSide
 *     ④ 지면 연출 — 푸른 PointLight(맥동) + 젖은 돌/광택 반사 데칼(Additive) + 상승 스파크 190
 *     ⑤ 후광(Halo) — 넓은 방사형 글로우 (언리얼 블룸 없이 0원 합성)
 *
 * · API (호스트 연동 준비 완료 — act1_world_router.js returnToTown()/reenterLastZone() 1줄 연동):
 *     import { createDiabloPortal, PORTAL_SPEC } from './portal_diablo_darkengine.js';
 *     const portal = createDiabloPortal(THREE, { position: { x, y, z }, rotationY, label: '고향 마을 귀환 포탈' });
 *     scene.add(portal.group);
 *     portal.open();                  // 0→1 탄력 확장 0.55s (easeOutBack 오버슈트 1.10 → 정착)
 *     portal.close();                 // 1→0 수축 소멸 0.40s
 *     portal.setLabel('고향 마을 귀환 포탈');   // 4.5m 근접 한글 툴팁 (DOM 오버레이 · 선택)
 *     if (portal.isPlayerInside(playerPos)) { ... }   // 반경 1.0m 진입 판정 → returnToTown()
 *     portal.update(dt, camera);      // autoLoop:false 일 때 호스트 루프에서 호출
 *     portal.playOpenSound(); portal.playEnterSound();   // Web Audio 0원 합성 (음소거 안전)
 *     portal.dispose();
 *
 * · autoLoop 기본 true — createDiabloPortal() 직후 group 을 scene 에 넣기만 하면 스스로 rAF 로 돈다.
 *   (호스트가 직접 update(dt) 를 부를 때는 { autoLoop: false } — 캡처/QA 결정론적 스텝용)
 * · Math.random 금지(시드 mulberry32 고정) · 외부 이미지/사운드 파일 0 · Node 헤드리스에서도 안전.
 * ========================================================================== */
import * as THREE_NS from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'portal_diablo_darkengine';
export const MODULE_VERSION = '1.0.0';

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 치수 · 시간 · 반경 (쇼케이스·호스트·QA 가 모두 이 값만 본다)
   ═══════════════════════════════════════════════════════════════════════════ */
export const PORTAL_SPEC = Object.freeze({
  height: 2.4,              // 세로 지름 (m) — 지면 y=0 ~ y=2.4
  width: 1.35,              // 가로 지름 (m)
  centerY: 1.2,             // 타원 중심 높이
  halfWidth: 0.675,         // 가로 반지름
  halfHeight: 1.2,          // 세로 반지름
  openDuration: 0.55,       // 개방 탄력 확장 (s)
  closeDuration: 0.40,      // 수축 소멸 (s)
  entryRadius: 1.0,         // 진입 판정 반경 (m) — isPlayerInside
  labelRadius: 4.5,         // 한글 툴팁 표시 거리 (m)
  labelFadeStart: 3.1,      // 이 거리 안쪽에서 최대 불투명
  lightColor: 0x49a6ff,     // 지면 반사광 푸른 PointLight
  lightBaseIntensity: 15.0, // 개방 시 광도(cd) — 어두운 밤 마을 기준
  sparkCount: 190,          // 상승 스파크/티끌 입자 수
  runeCount: 30,            // 룬 링 글자 수
  runeRadius: 1.0,          // 룬 링 외곽 반지름 (m)
  overshoot: 1.1            // easeOutBack 최대 오버슈트 배율
});

/* 타원 반지름·쿼드 크기 (m) */
const HW = PORTAL_SPEC.halfWidth;
const HH = PORTAL_SPEC.halfHeight;
const CY = PORTAL_SPEC.centerY;
const QUAD_VORTEX = { w: HW * 2 * 1.14, h: HH * 2 * 1.14 };   // 1.539 × 2.736
const QUAD_AURA = { w: HW * 2 * 1.78, h: HH * 2 * 1.44 };     // 2.403 × 3.456 (위로 솟는 잔불 여유)
const QUAD_CROSS = { w: HW * 2 * 1.2, h: HH * 2 * 1.44 };     // 1.62 × 3.456 (십자 단면 아우라)
const QUAD_HALO = { w: 5.2, h: 6.4 };
const QUAD_DECAL = { w: 9.0, h: 9.0 };
const RUNE_PLANE = PORTAL_SPEC.runeRadius / (486 / 512) * 2;  // 캔버스 외곽 원(486px/512) → 0.9m

/* ═══════════════════════════════════════════════════════════════════════════
   GLSL 공통 — 값 노이즈 · fbm (해시 기반, 텍스처 0)
   ═══════════════════════════════════════════════════════════════════════════ */
const NOISE_GLSL = `
float pdHash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float pdNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = pdHash21(i), b = pdHash21(i + vec2(1.0, 0.0)), c = pdHash21(i + vec2(0.0, 1.0)), d = pdHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float pdFbm(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) { s += a * pdNoise(p); p = rot * p * 2.03 + vec2(17.1, -9.3); a *= 0.5; }
  return s;
}
float pdFbm3(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) { s += a * pdNoise(p); p = rot * p * 2.07 + vec2(5.2, 1.3); a *= 0.5; }
  return s;
}
`;

const VERT_UV = `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/* ① 도메인 워핑 소용돌이 — 안쪽이 더 빠르게 도는 로그 나선 흐름 + 별빛 패럴랙스 */
const VORTEX_FRAG = NOISE_GLSL + `
uniform float uTime, uPower, uFlash;
uniform vec3 uTint;
uniform vec2 uHalf, uEll, uSeed;
varying vec2 vUv;

float pdStar(vec2 p, float density, float size){
  vec2 c = floor(p), f = fract(p) - 0.5;
  float h = pdHash21(c);
  float on = step(1.0 - density, h);
  vec2 o = (vec2(pdHash21(c + 3.1), pdHash21(c + 7.7)) - 0.5) * 0.62;
  return on * smoothstep(size, 0.0, length(f - o));
}

void main(){
  vec2 p = (vUv - 0.5) * 2.0;
  vec2 w = p * uHalf;                 // 타원 중심 기준 오프셋 (m)
  vec2 e = w / uEll;                  // 타원 좌표계 (r=1 이 테두리)
  float r = length(e);
  float th = atan(e.y, e.x);

  /* 소용돌이: 반지름마다 각속도가 다르다 — 안쪽이 빠르게 감기는 나선 */
  float spin = uTime * mix(1.55, 0.42, clamp(r, 0.0, 1.0)) + (1.0 - r) * 2.35;
  float a = th + spin;
  vec2 q = vec2(cos(a), sin(a)) * (0.42 + r * 1.22);
  vec2 warp = vec2(pdFbm3(q * 1.9 + uSeed), pdFbm3(q * 1.9 + uSeed + 7.3));
  vec2 q2 = q + (warp - 0.5) * 0.95;   // 도메인 워핑
  float n1 = pdFbm(q2 * 2.55);
  float n2 = pdFbm(q2 * 5.4 + 3.7);
  /* 2차 워핑 — 나선 팔을 흩어 소용돌이 결을 살린다 */
  vec2 q3 = q2 + (n1 - 0.5) * vec2(0.55, -0.45);
  float n1b = pdFbm(q3 * 3.3 + uSeed.yx);
  float arms = 0.5 + 0.5 * sin(a * 2.0 + n1b * 5.4 - uTime * 1.05 + r * 2.2);

  /* 색 램프: 깊은 암청색 보이드 → 코발트 → 시안 → 백청 */
  float radial = smoothstep(0.03, 0.98, r);
  float v = clamp(n1b * 1.25 + n1 * 0.35 + (arms - 0.5) * 0.50 + n2 * 0.30 - 0.34, 0.0, 1.0);
  float bright = v * (0.18 + 1.02 * radial);
  vec3 cVoid   = vec3(0.010, 0.018, 0.080);
  vec3 cDeep   = vec3(0.022, 0.095, 0.430);
  vec3 cCobalt = vec3(0.075, 0.300, 0.960);
  vec3 cCyan   = vec3(0.300, 0.720, 1.000);
  vec3 cWhite  = vec3(0.860, 0.960, 1.000);
  vec3 col = mix(cVoid, cDeep, smoothstep(0.03, 0.30, bright));
  col = mix(col, cCobalt, smoothstep(0.24, 0.55, bright));
  col = mix(col, cCyan,   smoothstep(0.50, 0.82, bright));
  col = mix(col, cWhite,  smoothstep(0.80, 1.02, bright));

  /* 가장자리 백청 화염 림 */
  float rimNoise = pdFbm(vec2(th * 2.4 + uSeed.x, r * 5.0 - uTime * 0.9));
  float rim = smoothstep(0.86, 0.995, r + (n2 - 0.5) * 0.11 + (rimNoise - 0.5) * 0.06) * (0.30 + 0.85 * rimNoise);
  col += cWhite * rim * 0.50;
  col += cCyan * pow(max(0.0, 1.0 - r), 2.5) * 0.16 * arms;

  /* 별빛 패럴랙스 — 층마다 각속도가 다른 성운 입자 (깊이감) */
  vec2 sq1 = vec2(cos(a), sin(a)) * r * 7.5 + uSeed * 0.7;
  float a2 = th + spin * 0.55 - uTime * 0.35;
  vec2 sq2 = vec2(cos(a2), sin(a2)) * r * 12.0 + uSeed + 3.3;
  float sA = pdStar(sq1, 0.10, 0.085);
  float sB = pdStar(sq2, 0.09, 0.075);
  float starMask = smoothstep(0.10, 0.5, r) * (1.0 - smoothstep(0.9, 1.0, r));
  col += cWhite * (sA * 1.25 + sB * 0.85) * starMask;

  /* 가운데는 깊은 보이드로 감광 (암청색 심연) */
  col *= 0.38 + 0.68 * smoothstep(0.0, 0.46, r);
  /* 개방 순간 백청 섬광 */
  col += vec3(0.70, 0.90, 1.0) * uFlash * 0.30;

  float edge = 1.0 - smoothstep(0.955, 1.035, r + (n2 - 0.5) * 0.045);
  float alpha = clamp(edge, 0.0, 1.0) * clamp(uPower, 0.0, 1.0);
  gl_FragColor = vec4(col * (0.86 + 0.24 * uPower) * uTint, alpha);
}
`;

/* ② 푸른 화염/번개 리본 아우라 — 위로 승천하는 난류 + 번개 실오라기 (가산 합성) */
const AURA_FRAG = NOISE_GLSL + `
uniform float uTime, uPower, uFlash, uGain;
uniform vec3 uTint;
uniform vec2 uHalf, uEll, uSeed;
varying vec2 vUv;

void main(){
  vec2 p = (vUv - 0.5) * 2.0;
  vec2 w = p * uHalf;
  vec2 e = w / uEll;
  float r = length(e);
  float th = atan(e.y, e.x);

  /* 위로 승천하는 난류(불꽃 혀) */
  vec2 fuv = vec2(w.x * 2.35 + uSeed.x, w.y * 1.25 - uTime * 0.92);
  float turb = pdFbm(fuv);
  float turb2 = pdFbm(fuv * 2.25 + vec2(11.0, -uTime * 0.55));
  float rr = r + (turb - 0.5) * 0.27 + (turb2 - 0.5) * 0.09;

  /* 메인 화염 리본 (테두리 띠) */
  float band = exp(-pow((rr - 1.0) / 0.086, 2.0));
  float seg = 0.34 + 0.92 * pdFbm(vec2(th * 1.9 + uSeed.y, uTime * 0.42));
  float flame = band * (0.32 + 1.05 * turb) * seg * 1.32;

  /* 바깥으로 피어오르는 잔불 */
  float outer = smoothstep(1.42, 1.05, rr) * smoothstep(0.965, 1.08, rr);
  float wisp = outer * pow(turb2, 1.5) * 1.15;

  /* 번개 실오라기 */
  float n3 = pdFbm(fuv * 3.2 + vec2(5.0, -uTime * 1.35));
  float ridge = pow(max(0.0, 1.0 - abs(2.0 * n3 - 1.0)), 9.0);
  float boltMask = exp(-pow((rr - 1.06) / 0.24, 2.0));
  float bolt = ridge * boltMask * (0.30 + 0.80 * abs(sin(uTime * 3.4 + th * 3.0 + uSeed.x)));

  float I = flame + wisp * 0.70 + bolt * 0.95;
  I *= (0.62 + uFlash * 0.38) * uGain;
  vec3 cOuter = vec3(0.07, 0.36, 1.00);
  vec3 cMid   = vec3(0.30, 0.74, 1.00);
  vec3 cHot   = vec3(0.88, 0.97, 1.00);
  vec3 col = mix(cOuter, cMid, clamp(I * 0.85, 0.0, 1.0));
  col = mix(col, cHot, clamp((I - 0.75) * 1.3, 0.0, 1.0));
  gl_FragColor = vec4(col * clamp(I, 0.0, 1.8) * uPower * uTint, 1.0);
}
`;

/* ③ 넓은 방사형 후광 (블룸 대체) */
const HALO_FRAG = `
uniform float uTime, uPower;
uniform vec3 uTint;
uniform vec2 uHalf;
varying vec2 vUv;
void main(){
  vec2 w = (vUv - 0.5) * 2.0 * uHalf;
  vec2 d = w / vec2(1.55, 1.80);
  float r = length(d);
  float g = exp(-r * r * 2.1);
  float g2 = exp(-r * r * 0.55) * 0.35;
  float pulse = 0.88 + 0.12 * sin(uTime * 1.9);
  vec3 c = mix(vec3(0.03, 0.18, 0.62), vec3(0.22, 0.58, 1.0), g);
  gl_FragColor = vec4(c * (g + g2) * uPower * pulse * 0.46 * uTint, 1.0);
}
`;

/* ④ 지면 젖은 돌/광택 반사 데칼 — 포탈 밑 푸른 풀 + 앞쪽으로 흐르는 빛줄기 */
const DECAL_FRAG = NOISE_GLSL + `
uniform float uTime, uPower, uSeed;
uniform vec3 uTint;
uniform vec2 uHalf;
varying vec2 vUv;
void main(){
  vec2 w = (vUv - 0.5) * 2.0 * uHalf;   // 로컬 m (평면 x=좌우, 로컬 y+ = 월드 -Z)
  float side = w.x;
  float fwd = -w.y;                      // + 이면 카메라(+Z) 쪽
  float d = length(vec2(side / 1.12, (fwd - 0.38) / 1.55));
  float pool = exp(-d * d * 1.65);
  float ripple = 0.76 + 0.24 * pdFbm(vec2(side * 1.3 + uSeed, fwd * 1.3 - uTime * 0.24));
  float ringAng = atan(fwd + 0.15, side);
  float ringR = length(vec2(side, fwd + 0.15));
  ripple *= 0.90 + 0.10 * sin(ringR * 7.5 - uTime * 2.1 + ringAng * 1.5 + pdFbm(vec2(side, fwd) * 0.8) * 3.0);
  float core = exp(-dot(vec2(side / 0.68, (fwd - 0.04) / 0.60), vec2(side / 0.68, (fwd - 0.04) / 0.60)) * 1.25);
  float streak = exp(-pow(side / 0.27, 2.0)) * exp(-pow((fwd - 0.95) / 1.55, 2.0)) * 0.32;
  float back = exp(-pow(length(vec2(side / 1.0, (fwd + 0.45) / 0.85)) * 1.35, 2.0)) * 0.22;
  float I = pool * 0.34 * ripple + core * 0.52 + streak * 0.75 + back * 0.65;
  vec3 col = mix(vec3(0.03, 0.20, 0.72), vec3(0.36, 0.74, 1.0), clamp(I * 1.3, 0.0, 1.0));
  gl_FragColor = vec4(col * I * uPower * uTint, 1.0);
}
`;

/* ⑤ 상승 스파크/티끌 — GPU 시드 입자 (정점 셰이더가 life·궤도를 계산) */
const SPARK_VERT = `
attribute vec3 aSeed;   // x: 타원 각도01 · y: 반지름/색 온도01 · z: 속도01
attribute float aPhase;
attribute float aSize;
uniform float uTime, uPower, uScale;
varying float vLife;
varying float vTint;
void main(){
  float speed = 0.15 + 0.22 * aSeed.z;
  float life = fract(aPhase + uTime * speed);
  float ang = aSeed.x * 6.2831853 + uTime * (0.25 + 0.45 * aSeed.z) + life * 2.6;
  float rad = 0.74 + 0.34 * aSeed.y;
  float shrink = 1.0 - 0.34 * life;
  vec3 pos;
  pos.x = cos(ang) * rad * shrink + sin(life * 7.0 + aSeed.x * 19.0) * 0.10;
  pos.y = 1.2 + sin(ang) * rad * 1.70 * shrink + life * (1.5 + 1.7 * aSeed.z);
  pos.z = sin(ang * 2.0 + aSeed.x * 12.0) * 0.12 + 0.16 + 0.22 * sin(life * 3.0 + aSeed.y * 9.0);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  vLife = life; vTint = aSeed.y;
  float px = aSize * uScale / max(0.5, -mv.z);
  float twinkle = 0.65 + 0.35 * sin(uTime * (5.0 + 6.0 * aSeed.z) + aPhase * 40.0);
  gl_PointSize = max(1.0, px * (0.55 + 0.45 * twinkle) * (0.30 + 0.70 * clamp(uPower, 0.0, 1.0)));
}
`;
const SPARK_FRAG = `
uniform float uPower;
uniform vec3 uTint;
varying float vLife;
varying float vTint;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float m = smoothstep(0.5, 0.05, d);
  float a = smoothstep(0.0, 0.10, vLife) * (1.0 - smoothstep(0.66, 1.0, vLife));
  vec3 col = mix(vec3(0.22, 0.58, 1.0), vec3(0.90, 0.98, 1.0), smoothstep(0.2, 0.9, vTint) * (0.55 + 0.45 * (1.0 - vLife)));
  gl_FragColor = vec4(col * m * a * clamp(uPower, 0.0, 1.0) * 1.15 * uTint, 1.0);
}
`;

/* ═══════════════════════════════════════════════════════════════════════════
   절차 자산 — 룬 링 CanvasTexture (룬 문자 16종 · 이중 원 · 눈금)
   ═══════════════════════════════════════════════════════════════════════════ */
const RUNE_GLYPHS = [
  [[[0, -0.5], [0, 0.5]], [[0, -0.32], [0.34, -0.06]], [[0, 0.02], [0.34, 0.28]]],                         // ᚠ
  [[[0, -0.5], [0, 0.5]], [[0, -0.5], [0.32, -0.22], [0.32, 0.18], [0, 0.5]]],                             // ᚢ
  [[[0, -0.5], [0, 0.5]], [[0, -0.22], [0.30, 0.02], [0, 0.26]]],                                          // ᚦ
  [[[0, -0.5], [0, 0.5]], [[0, -0.42], [0.30, -0.16]], [[0, -0.14], [0.30, 0.12]]],                        // ᚨ
  [[[0, -0.5], [0, 0.5]], [[0, -0.5], [0.30, -0.28], [0, -0.05]], [[0, -0.05], [0.32, 0.46]]],             // ᚱ
  [[[0.24, -0.46], [-0.02, -0.14], [0.26, 0.22]]],                                                         // ᚲ
  [[[-0.32, -0.42], [0.32, 0.42]], [[0.32, -0.42], [-0.32, 0.42]]],                                        // ᚷ
  [[[0, -0.5], [0, 0.5]], [[0, -0.42], [0.30, -0.18], [0, -0.02]]],                                        // ᚹ
  [[[-0.28, -0.5], [-0.28, 0.5]], [[0.28, -0.5], [0.28, 0.5]], [[-0.28, -0.14], [0.28, 0.14]]],             // ᚺ
  [[[0, -0.5], [0, 0.5]], [[-0.28, -0.16], [0.28, 0.16]]],                                                 // ᚾ
  [[[0, -0.5], [0, 0.5]]],                                                                                 // ᛁ
  [[[-0.22, -0.48], [-0.04, -0.20], [0.22, -0.42]], [[0.22, 0.48], [0.04, 0.20], [-0.22, 0.42]]],           // ᛃ
  [[[0, -0.5], [0, 0.5]], [[0, -0.5], [0.28, -0.36]]],                                                     // ᛇ
  [[[-0.26, -0.5], [-0.26, 0.02], [0.26, -0.2], [0.26, -0.5]], [[-0.26, 0.5], [-0.26, 0.02], [0.26, 0.24], [0.26, 0.5]]], // ᛈ
  [[[0, -0.5], [0, 0.5]], [[0, -0.05], [-0.30, -0.5]], [[0, -0.05], [0.30, -0.5]]],                        // ᛉ
  [[[0.22, -0.46], [-0.16, -0.20], [0.20, 0.04], [-0.20, 0.46]]]                                           // ᛊ
];

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRuneCanvas(seed = 0x5eed) {
  const S = 1024, cx = S / 2, cy = S / 2;
  const cvs = document.createElement('canvas');
  cvs.width = S; cvs.height = S;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const rnd = mulberry32(seed);
  const stroke = (alpha, w, blur, fn, colorHex) => {
    ctx.save();
    ctx.strokeStyle = colorHex || `rgba(206,236,255,${alpha})`;
    ctx.lineWidth = w;
    ctx.shadowColor = colorHex || 'rgba(120,205,255,0.95)';
    ctx.shadowBlur = blur;
    ctx.beginPath(); fn(); ctx.stroke();
    ctx.restore();
  };
  /* 이중 원 (바깥 굵게 · 안쪽 가늘게 · 안쪽 점선 원) */
  stroke(0.98, 3.4, 18, () => ctx.arc(cx, cy, 486, 0, Math.PI * 2));
  stroke(0.92, 2.4, 14, () => ctx.arc(cx, cy, 452, 0, Math.PI * 2));
  stroke(0.55, 1.6, 8, () => ctx.arc(cx, cy, 418, 0, Math.PI * 2));
  stroke(0.30, 8.0, 40, () => ctx.arc(cx, cy, 470, 0, Math.PI * 2));

  /* 회전 룬 문자 (30자) — 이웃끼리 같은 글자 금지 */
  const N = PORTAL_SPEC.runeCount;
  let prev = -1;
  for (let i = 0; i < N; i++) {
    let gi = Math.floor(rnd() * RUNE_GLYPHS.length) % RUNE_GLYPHS.length;
    if (gi === prev) gi = (gi + 1 + Math.floor(rnd() * 3)) % RUNE_GLYPHS.length;
    prev = gi;
    const ang = (i / N) * Math.PI * 2 - Math.PI / 2;
    const R = 468;
    ctx.save();
    ctx.translate(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
    ctx.rotate(ang + Math.PI / 2);
    ctx.scale(24, 36);
    ctx.lineWidth = 3.4 / 24;   // 스케일 보정 → 화면 약 3.4px
    ctx.strokeStyle = 'rgba(224,244,255,0.98)';
    ctx.shadowColor = 'rgba(120,205,255,0.95)';
    ctx.shadowBlur = 10;
    for (const glyph of RUNE_GLYPHS[gi]) {
      ctx.beginPath();
      for (let k = 0; k < glyph.length; k++) {
        if (k === 0) ctx.moveTo(glyph[k][0], glyph[k][1]); else ctx.lineTo(glyph[k][0], glyph[k][1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  /* 눈금 (6° 마다) + 안쪽 다이아 표식 */
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r0 = 418, r1 = i % 5 === 0 ? 440 : 430;
    stroke(i % 5 === 0 ? 0.85 : 0.5, i % 5 === 0 ? 2.6 : 1.6, 8, () => {
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const px = cx + Math.cos(a) * 404, py = cy + Math.sin(a) * 404;
    ctx.save();
    ctx.translate(px, py); ctx.rotate(a + Math.PI / 4);
    stroke(0.8, 2.2, 10, () => ctx.rect(-5, -5, 10, 10));
    ctx.restore();
  }
  return cvs;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Web Audio — 0원 합성 효과음 (개방 저음 공명 + 진입 워프 스윕, 음소거 안전)
   ═══════════════════════════════════════════════════════════════════════════ */
function createPortalAudio(mutedDefault) {
  let ctx = null, master = null, noiseBuf = null;
  let muted = !!mutedDefault;
  function ensure() {
    if (muted) return null;
    try {
      const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return null;
      if (!ctx) {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.9;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') { try { ctx.resume().catch(() => {}); } catch (e) {} }
      return ctx;
    } catch (e) { return null; }
  }
  function getNoise(c) {
    if (!noiseBuf) {
      const len = Math.floor(c.sampleRate * 1.5);
      noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let s = 0x1234567;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
    }
    return noiseBuf;
  }
  function tone(c, t, f0, fPeak, f1, peak, attack, decay, type, lp0, lp1) {
    const o = c.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(fPeak, t + attack + 0.12);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + decay);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(lp0, t);
    lp.frequency.linearRampToValueAtTime(lp1, t + attack + decay * 0.6);
    o.connect(lp); lp.connect(g); g.connect(master);
    o.start(t); o.stop(t + attack + decay + 0.05);
  }
  function noise(c, t, f0, f1, peak, attack, decay, q) {
    const src = c.createBufferSource(); src.buffer = getNoise(c); src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q || 1.1;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t); src.stop(t + attack + decay + 0.05);
  }
  /* 개방: 저음 공명 웅~ + 차원 균열 스파클 + 번쩍임 */
  function playOpen() {
    const c = ensure(); if (!c) return false;
    try {
      const t = c.currentTime + 0.01;
      tone(c, t, 58, 96, 46, 0.30, 0.06, 1.25, 'sine', 240, 720);
      tone(c, t, 87, 142, 70, 0.17, 0.05, 1.05, 'triangle', 380, 1200);
      tone(c, t, 29, 47, 24, 0.24, 0.07, 1.40, 'sine', 160, 420);
      noise(c, t, 800, 5200, 0.12, 0.05, 0.70, 1.2);
      noise(c, t + 0.06, 3800, 8200, 0.07, 0.02, 0.45, 2.4);
      return true;
    } catch (e) { return false; }
  }
  /* 진입: 워프 스윕 (노이즈 밴드패스 상승 + 사인 글라이드 + 저역 쿵) */
  function playEnter() {
    const c = ensure(); if (!c) return false;
    try {
      const t = c.currentTime + 0.01;
      noise(c, t, 260, 6800, 0.20, 0.04, 0.55, 1.6);
      noise(c, t + 0.28, 5200, 180, 0.16, 0.03, 0.62, 1.2);
      tone(c, t, 130, 700, 68, 0.22, 0.03, 0.68, 'sine', 500, 4200);
      tone(c, t, 196, 1040, 96, 0.12, 0.02, 0.58, 'triangle', 700, 5200);
      tone(c, t + 0.02, 42, 90, 30, 0.26, 0.02, 0.45, 'sine', 140, 380);
      return true;
    } catch (e) { return false; }
  }
  return {
    playOpen, playEnter,
    setMuted(v) { muted = !!v; },
    isMuted() { return muted; },
    resume() { const c = ensure(); return !!c; },
    dispose() { try { if (ctx && ctx.close) ctx.close(); } catch (e) {} ctx = null; master = null; noiseBuf = null; }
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   이징 — 개방 easeOutBack (탄력 오버슈트) · 폐쇄 가속 수축
   ═══════════════════════════════════════════════════════════════════════════ */
const BACK_C1 = 1.70158, BACK_C3 = BACK_C1 + 1;
export function easeOutBack(p) {
  const q = Math.max(0, Math.min(1, p)) - 1;
  return 1 + BACK_C3 * q * q * q + BACK_C1 * q * q;
}
export function easeClose(p) {
  const q = Math.max(0, Math.min(1, p));
  return Math.pow(1 - q, 1.8);
}

/* ═══════════════════════════════════════════════════════════════════════════
   createDiabloPortal(THREE, opts) — 메인 팩토리
   ═══════════════════════════════════════════════════════════════════════════
   opts:
     position   {x,y,z} | Vector3   포탈 지면 중심 (기본 0,0,0)
     rotationY  number              정면(+Z) 기준 회전 (라디안)
     scale      number              전체 배율 (기본 1)
     seed       number              절차 시드 (기본 0x0d1ab10)
     label      string              초기 한글 툴팁 문구
     audio      boolean             Web Audio 효과음 사용 (기본 true)
     autoLoop   boolean             자체 rAF 루프 (기본 true · 호스트 수동 update 시 false)
     labelDom   boolean             DOM 툴팁 오버레이 생성 (기본 true · document 없으면 생략)
     labelParent HTMLElement        툴팁을 붙일 부모 (기본 document.body)
     intensity  number              광량 배율 (기본 1)
     lightIntensity number          PointLight 기본 광도 (기본 PORTAL_SPEC.lightBaseIntensity)
     pixelRatio number              스파크 점 크기 보정용 (기본 devicePixelRatio)
     autoOpen   boolean             생성 직후 즉시 개방 (기본 false → closed)
   반환: portal 핸들 (아래 참조)
   ═══════════════════════════════════════════════════════════════════════════ */
export function createDiabloPortal(THREEArg, optsArg = {}) {
  /* 인자 정규화: createDiabloPortal(opts) 도 허용 */
  let T = THREEArg, opts = optsArg;
  if (!(THREEArg && THREEArg.Vector3)) { T = THREE_NS; opts = THREEArg || {}; }
  const TAU = Math.PI * 2;
  const seed = (opts.seed == null ? 0x0d1ab10 : opts.seed) >>> 0;
  const rnd = mulberry32(seed);
  const intensity = opts.intensity == null ? 1 : +opts.intensity;
  const scale = opts.scale == null ? 1 : +opts.scale;
  const hasDom = (typeof document !== 'undefined') && opts.labelDom !== false;
  /* #65 — 별도 색 옵션(개인 귀환 포탈 = 보랏빛). tint 미지정이면 기존 푸른빛 그대로. */
  const tintArr = (Array.isArray(opts.tint) && opts.tint.length === 3) ? opts.tint : [1, 1, 1];
  const tintVec = new T.Vector3(+tintArr[0] || 1, +tintArr[1] || 1, +tintArr[2] || 1);
  const tintColor = new T.Color(tintVec.x, tintVec.y, tintVec.z);

  const root = new T.Group();
  root.name = 'DiabloPortal';
  const inner = new T.Group();          // 개방 배율이 적용되는 시각부
  inner.name = 'DiabloPortal_Visual';
  inner.scale.setScalar(0.001);
  inner.visible = false;
  root.add(inner);

  const seedV2 = new T.Vector2((seed % 997) * 0.01, ((seed >> 7) % 991) * 0.01);
  const ell = new T.Vector2(HW, HH);

  function makePlane(w, h) { return new T.PlaneGeometry(w, h, 1, 1); }

  /* ── ① 도메인 워핑 소용돌이 (정면 · 양면) ─────────────────────────── */
  const vortexMat = new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uPower: { value: 0 }, uFlash: { value: 0 }, uTint: { value: tintVec },
      uHalf: { value: new T.Vector2(QUAD_VORTEX.w / 2, QUAD_VORTEX.h / 2) },
      uEll: { value: ell }, uSeed: { value: seedV2 }
    },
    vertexShader: VERT_UV, fragmentShader: VORTEX_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: T.NormalBlending, side: T.DoubleSide
  });
  const vortex = new T.Mesh(makePlane(QUAD_VORTEX.w, QUAD_VORTEX.h), vortexMat);
  vortex.position.y = CY; vortex.renderOrder = 5; vortex.name = 'PortalVortex';
  vortex.frustumCulled = false;
  inner.add(vortex);

  /* ── ② 푸른 화염/번개 리본 아우라 (정면 + 90° 십자 단면 · 양면) ──────── */
  function makeAura(halfW, halfH, gain) {
    const mat = new T.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uPower: { value: 0 }, uFlash: { value: 0 }, uGain: { value: gain }, uTint: { value: tintVec },
        uHalf: { value: new T.Vector2(halfW, halfH) },
        uEll: { value: ell }, uSeed: { value: seedV2 }
      },
      vertexShader: VERT_UV, fragmentShader: AURA_FRAG,
      transparent: true, depthWrite: false, depthTest: true,
      blending: T.AdditiveBlending, side: T.DoubleSide
    });
    const m = new T.Mesh(makePlane(halfW * 2, halfH * 2), mat);
    m.position.y = CY; m.renderOrder = 6; m.frustumCulled = false;
    return m;
  }
  const aura = makeAura(QUAD_AURA.w / 2, QUAD_AURA.h / 2, 1.0);
  aura.name = 'PortalAura'; inner.add(aura);
  const auraCross = makeAura(QUAD_CROSS.w / 2, QUAD_CROSS.h / 2, 1.0);
  auraCross.name = 'PortalAuraCross'; auraCross.rotation.y = Math.PI / 2; inner.add(auraCross);

  /* ── ③ 후광 (넓은 방사형 글로우) ───────────────────────────────────── */
  const haloMat = new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uTint: { value: tintVec }, uHalf: { value: new T.Vector2(QUAD_HALO.w / 2, QUAD_HALO.h / 2) } },
    vertexShader: VERT_UV, fragmentShader: HALO_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: T.AdditiveBlending, side: T.DoubleSide
  });
  const halo = new T.Mesh(makePlane(QUAD_HALO.w, QUAD_HALO.h), haloMat);
  halo.position.y = CY + 0.05; halo.renderOrder = 3; halo.name = 'PortalHalo'; halo.frustumCulled = false;
  inner.add(halo);

  /* ── ④ 회전하는 고대 룬 링 (CanvasTexture · Additive · 양면) ─────────── */
  let runeTex = null, runeMat = null, runeMatBack = null;
  if (hasDom) {
    const cvs = makeRuneCanvas(seed ^ 0x51f15e);
    runeTex = new T.CanvasTexture(cvs);
    runeTex.colorSpace = T.SRGBColorSpace;
    runeTex.anisotropy = 4;
    runeTex.needsUpdate = true;
    const mkRuneMat = (color, op) => new T.MeshBasicMaterial({
      map: runeTex, color, transparent: true, opacity: op,
      blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false
    });
    const _rc1 = new T.Color(0xb9eaff).multiply(tintColor), _rc2 = new T.Color(0x3f8fe0).multiply(tintColor);
    runeMat = mkRuneMat(_rc1.getHex(), 1.0);
    runeMatBack = mkRuneMat(_rc2.getHex(), 0.5);
  }
  let runeRing = null, runeRingBack = null;
  if (runeMat) {
    runeRing = new T.Mesh(makePlane(RUNE_PLANE, RUNE_PLANE), runeMat);
    runeRing.position.set(0, CY, -0.045); runeRing.renderOrder = 4; runeRing.name = 'PortalRuneRing'; runeRing.frustumCulled = false;
    inner.add(runeRing);
    runeRingBack = new T.Mesh(makePlane(RUNE_PLANE * 1.02, RUNE_PLANE * 1.02), runeMatBack);
    runeRingBack.position.set(0, CY, -0.09); runeRingBack.renderOrder = 3; runeRingBack.name = 'PortalRuneRingBack'; runeRingBack.frustumCulled = false;
    inner.add(runeRingBack);
  }

  /* ── ⑤ 지면 반사 데칼 (젖은 돌/광택 푸른 풀) ────────────────────────── */
  const decalMat = new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uPower: { value: 0 }, uSeed: { value: (seed % 733) * 0.013 }, uTint: { value: tintVec },
      uHalf: { value: new T.Vector2(QUAD_DECAL.w / 2, QUAD_DECAL.h / 2) }
    },
    vertexShader: VERT_UV, fragmentShader: DECAL_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: T.AdditiveBlending, side: T.DoubleSide
  });
  const decal = new T.Mesh(makePlane(QUAD_DECAL.w, QUAD_DECAL.h), decalMat);
  decal.rotation.x = -Math.PI / 2; decal.position.y = 0.022; decal.renderOrder = 2;
  decal.name = 'PortalGroundDecal'; decal.frustumCulled = false;
  inner.add(decal);

  /* ── ⑥ 상승 스파크/티끌 입자 ───────────────────────────────────────── */
  const N = PORTAL_SPEC.sparkCount | 0;
  const sparkGeo = new T.BufferGeometry();
  {
    const pos = new Float32Array(N * 3), aSeed = new Float32Array(N * 3), aPhase = new Float32Array(N), aSize = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      aSeed[i * 3] = rnd();                                  // 타원 각도
      aSeed[i * 3 + 1] = Math.pow(rnd(), 0.7);               // 반지름·색 온도
      aSeed[i * 3 + 2] = rnd();                              // 속도
      aPhase[i] = rnd();
      aSize[i] = 0.7 + Math.pow(rnd(), 2.2) * 1.9;
      pos[i * 3] = 0; pos[i * 3 + 1] = 1.2; pos[i * 3 + 2] = 0;
    }
    sparkGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    sparkGeo.setAttribute('aSeed', new T.BufferAttribute(aSeed, 3));
    sparkGeo.setAttribute('aPhase', new T.BufferAttribute(aPhase, 1));
    sparkGeo.setAttribute('aSize', new T.BufferAttribute(aSize, 1));
    sparkGeo.boundingSphere = new T.Sphere(new T.Vector3(0, 1.8, 0), 4.5);
  }
  const sparkMat = new T.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uPower: { value: 0 }, uTint: { value: tintVec },
      uScale: { value: (typeof window !== 'undefined' ? (window.innerHeight || 900) : 900) * (opts.pixelRatio || (typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1)) * 0.036 }
    },
    vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: T.AdditiveBlending
  });
  const sparks = new T.Points(sparkGeo, sparkMat);
  sparks.name = 'PortalSparks'; sparks.renderOrder = 8; sparks.frustumCulled = false;
  inner.add(sparks);

  /* ── ⑦ 지면 푸른 반사광 PointLight (맥동) ──────────────────────────── */
  const lightBase = opts.lightIntensity == null ? PORTAL_SPEC.lightBaseIntensity : +opts.lightIntensity;
  const light = new T.PointLight(opts.lightColor != null ? opts.lightColor : PORTAL_SPEC.lightColor, 0, 16, 2);
  light.position.set(0, 1.05, 0.9);
  light.name = 'PortalLight';
  root.add(light);

  /* ── ⑧ 한글 근접 툴팁 (4.5m) ───────────────────────────────────────── */
  let labelEl = null, labelText = '';
  if (hasDom) {
    labelEl = document.createElement('div');
    labelEl.className = 'portal-darkengine-label';
    labelEl.setAttribute('role', 'status');
    labelEl.style.cssText = [
      'position:fixed', 'left:0', 'top:0', 'transform:translate(-50%,-100%)', 'pointer-events:none',
      'padding:6px 13px', 'border-radius:10px', 'white-space:nowrap',
      'font:600 13.5px "Noto Serif KR","Nanum Myeongjo","Malgun Gothic",serif', 'letter-spacing:-0.1px',
      'color:#e6f5ff', 'background:rgba(6,14,26,0.74)', 'border:1px solid rgba(110,200,255,0.55)',
      'box-shadow:0 0 16px rgba(70,170,255,0.38), inset 0 0 10px rgba(70,170,255,0.16)',
      'text-shadow:0 0 8px rgba(90,190,255,0.8)', 'backdrop-filter:blur(4px)', '-webkit-backdrop-filter:blur(4px)',
      'opacity:0', 'transition:opacity 180ms ease', 'z-index:40', 'display:none'
    ].join(';');
    (opts.labelParent || document.body).appendChild(labelEl);
  }
  const labelAnchor = new T.Vector3();

  /* ── 상태 ──────────────────────────────────────────────────────────── */
  const state = {
    phase: 'closed',          // 'closed' | 'opening' | 'open' | 'closing'
    openness: 0,              // 0..1.1 (오버슈트 있는 시각 배율)
    animT: 0,
    time: 0,
    flash: 0,
    label: '',
    camera: opts.camera || null,
    disposed: false,
    frames: 0
  };
  const audio = createPortalAudio(opts.audio === false);
  let rafId = 0, lastNow = 0;
  const pending = { open: [], close: [] };
  const tmpV = new T.Vector3();

  /* 위치·회전 */
  const pos = opts.position || { x: 0, y: 0, z: 0 };
  root.position.set(pos.x || 0, pos.y || 0, pos.z || 0);
  root.rotation.y = opts.rotationY || 0;
  root.scale.setScalar(scale);

  /* ── 유니폼 반영 ───────────────────────────────────────────────────── */
  function applyVisuals() {
    const o = state.openness;
    const oC = Math.max(0, Math.min(1, o));
    const t = state.time;
    const pulse = 0.90 + 0.10 * Math.sin(t * 2.1) + 0.04 * Math.sin(t * 5.3 + 1.0);
    const flash = state.flash;
    inner.visible = o > 0.0005;
    inner.scale.setScalar(Math.max(0.001, o));

    vortexMat.uniforms.uTime.value = t;
    vortexMat.uniforms.uPower.value = oC * (0.92 + 0.08 * pulse);
    vortexMat.uniforms.uFlash.value = flash;

    /* 십자 단면 아우라는 정면에서 거의 엣지온(선)이 될 때 흐려져 이음매가 보이지 않게 한다 */
    let crossVis = 1;
    const camNow = state.camera;
    if (camNow && camNow.position) {
      root.getWorldPosition(tmpV);
      const vx = camNow.position.x - tmpV.x, vz = camNow.position.z - tmpV.z;
      const len = Math.hypot(vx, vz) || 1;
      const ry = root.rotation.y;
      const lx = (vx * Math.cos(ry) - vz * Math.sin(ry)) / len;   // 포탈 로컬 X축(십자 면 법선) 투영
      crossVis = Math.max(0, Math.min(1, (Math.abs(lx) - 0.17) / 0.34));
      crossVis = crossVis * crossVis * (3 - 2 * crossVis);
    }
    aura.material.uniforms.uTime.value = t;
    aura.material.uniforms.uPower.value = oC * pulse * intensity;
    aura.material.uniforms.uFlash.value = flash;
    auraCross.material.uniforms.uTime.value = t;
    auraCross.material.uniforms.uPower.value = oC * pulse * intensity * 0.50 * crossVis;
    auraCross.material.uniforms.uFlash.value = flash;
    haloMat.uniforms.uTime.value = t;
    haloMat.uniforms.uPower.value = oC * intensity;
    decalMat.uniforms.uTime.value = t;
    decalMat.uniforms.uPower.value = oC * pulse * intensity;
    sparkMat.uniforms.uTime.value = t;
    sparkMat.uniforms.uPower.value = oC;
    sparkMat.uniforms.uScale.value = ((state.camera && state.camera.userData && state.camera.userData.viewportH)
      || (typeof window !== 'undefined' ? window.innerHeight || 900 : 900)) * (opts.pixelRatio || (typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1)) * 0.036;

    if (runeRing) {
      runeRing.rotation.z = -t * 0.16;
      runeRingBack.rotation.z = t * 0.09;
      const op = oC * (0.90 + 0.10 * Math.sin(t * 1.3 + 0.4)) + flash * 0.2;
      runeMat.opacity = Math.max(0, Math.min(1, op));
      runeMatBack.opacity = Math.max(0, Math.min(0.6, op * 0.42));
    }
    light.intensity = lightBase * Math.min(1.15, oC) * (0.86 + 0.10 * Math.sin(t * 3.1) + 0.06 * Math.sin(t * 7.3 + 2.0)) * intensity;
    light.visible = oC > 0.01;
  }

  /* ── 한글 툴팁 위치·가시성 ─────────────────────────────────────────── */
  function updateLabel() {
    if (!labelEl) return;
    const cam = state.camera;
    if (!cam || !labelText || state.openness < 0.35) {
      if (labelEl.style.display !== 'none') { labelEl.style.display = 'none'; labelEl.style.opacity = '0'; }
      return;
    }
    root.getWorldPosition(tmpV);
    labelAnchor.set(tmpV.x, tmpV.y + 2.62 * scale, tmpV.z);
    const dist = cam.position.distanceTo(labelAnchor);
    const R = PORTAL_SPEC.labelRadius, F = PORTAL_SPEC.labelFadeStart;
    if (dist > R || cam.position.distanceTo(tmpV) < 0.2) {
      if (labelEl.style.display !== 'none') { labelEl.style.display = 'none'; labelEl.style.opacity = '0'; }
      return;
    }
    const fade = dist <= F ? 1 : Math.max(0, 1 - (dist - F) / (R - F));
    tmpV.copy(labelAnchor).project(cam);
    if (tmpV.z > 1) { labelEl.style.display = 'none'; return; }
    const w = (cam.userData && cam.userData.viewportW) || (typeof window !== 'undefined' ? window.innerWidth : 1280);
    const h = (cam.userData && cam.userData.viewportH) || (typeof window !== 'undefined' ? window.innerHeight : 720);
    const sx = (tmpV.x * 0.5 + 0.5) * w;
    const sy = (-tmpV.y * 0.5 + 0.5) * h;
    labelEl.style.display = 'block';
    labelEl.style.left = sx.toFixed(1) + 'px';
    labelEl.style.top = (sy - 8).toFixed(1) + 'px';
    labelEl.style.opacity = (fade * Math.min(1, state.openness)).toFixed(3);
  }

  /* ── 프레임 업데이트 ───────────────────────────────────────────────── */
  function update(dt = 0.016, camera) {
    if (state.disposed) return state;
    if (camera) state.camera = camera;
    const d = Math.max(0, Math.min(0.1, +dt || 0));
    state.time += d;
    state.frames++;

    if (state.phase === 'opening') {
      state.animT += d;
      const p = Math.min(1, state.animT / PORTAL_SPEC.openDuration);
      state.openness = easeOutBack(p);
      state.flash = Math.sin(Math.PI * Math.min(1, p)) * 0.62;
      if (p >= 1) {
        state.phase = 'open'; state.openness = 1; state.flash = 0.16;
        const list = pending.open.splice(0); list.forEach((fn) => fn(state));
      }
    } else if (state.phase === 'closing') {
      state.animT += d;
      const p = Math.min(1, state.animT / PORTAL_SPEC.closeDuration);
      state.openness = easeClose(p);   // 1 → 0 가속 수축
      state.flash = 0;
      if (p >= 1) {
        state.phase = 'closed'; state.openness = 0;
        const list = pending.close.splice(0); list.forEach((fn) => fn(state));
      }
    } else if (state.phase === 'open') {
      state.openness = 1;
      state.flash *= Math.exp(-d * 5.0);
    } else {
      state.openness = 0; state.flash = 0;
    }
    applyVisuals();
    updateLabel();
    return state;
  }

  /* ── 공개 API ──────────────────────────────────────────────────────── */
  function open(o = {}) {
    if (state.disposed) return portal;
    if (o && o.instant) {
      state.phase = 'open'; state.openness = 1; state.flash = 0;
      const list = pending.open.splice(0); list.forEach((fn) => fn(state));
      applyVisuals();
      return portal;
    }
    if (state.phase === 'open' || state.phase === 'opening') return portal;
    state.phase = 'opening'; state.animT = 0; state.openness = 0; state.flash = 0;
    if (o && o.silent !== true) audio.playOpen();
    return portal;
  }
  function close(o = {}) {
    if (state.disposed) return portal;
    if (o && o.instant) {
      state.phase = 'closed'; state.openness = 0; state.flash = 0;
      const list = pending.close.splice(0); list.forEach((fn) => fn(state));
      applyVisuals();
      return portal;
    }
    if (state.phase === 'closed' || state.phase === 'closing') return portal;
    state.phase = 'closing'; state.animT = 0;
    return portal;
  }
  /** QA·호스트 직접 제어 — 개방도를 즉시 고정 (1=완전 개방, 0=닫힘). 애니메이션 없음 */
  function setOpenness(v) {
    const o = Math.max(0, Math.min(1.1, +v || 0));
    state.openness = o;
    state.phase = o >= 0.999 ? 'open' : (o <= 0.0001 ? 'closed' : 'opening');
    applyVisuals();
    return state;
  }
  /** QA 결정론 캡처용 — 개방 애니메이션의 진행률 p(0..1) 를 그대로 세팅 */
  function seekOpening(p) {
    const q = Math.max(0, Math.min(1, +p || 0));
    state.phase = q >= 1 ? 'open' : 'opening';
    state.animT = q * PORTAL_SPEC.openDuration;
    state.openness = q >= 1 ? 1 : easeOutBack(q);
    state.flash = Math.sin(Math.PI * q) * 0.9;
    applyVisuals();
    return state;
  }
  function setLabel(text) {
    labelText = (text == null) ? '' : String(text);
    state.label = labelText;
    if (labelEl) labelEl.textContent = labelText || '';
    return portal;
  }
  function setCamera(cam) { state.camera = cam || null; return portal; }
  function setMuted(v) { audio.setMuted(v); return portal; }
  function isMuted() { return audio.isMuted(); }
  /** 플레이어가 포탈 안에 있는가 — 반경 1.0m(스케일 반영) · 개방도 0.6 이상일 때만 진입 인정 */
  function isPlayerInside(p) {
    if (!p || state.openness < 0.6) return false;
    root.getWorldPosition(tmpV);
    const dx = (p.x || 0) - tmpV.x, dz = (p.z || 0) - tmpV.z;
    const R = PORTAL_SPEC.entryRadius * scale;
    return (dx * dx + dz * dz) <= R * R;
  }
  function getWorldPosition(out) {
    root.getWorldPosition(tmpV);
    if (out && out.set) { out.copy(tmpV); return out; }
    return { x: tmpV.x, y: tmpV.y, z: tmpV.z };
  }
  function getInfo() {
    let tris = 0;
    inner.traverse((o) => {
      if (o.isMesh && o.geometry) {
        const g = o.geometry;
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      }
    });
    return {
      id: MODULE_ID, version: MODULE_VERSION,
      phase: state.phase, openness: +state.openness.toFixed(4), time: +state.time.toFixed(2), flash: +state.flash.toFixed(3),
      label: state.label, sparks: N, triangles: Math.round(tris),
      lightIntensity: +light.intensity.toFixed(2), runeOpacity: runeMat ? +runeMat.opacity.toFixed(3) : null,
      height: PORTAL_SPEC.height, width: PORTAL_SPEC.width,
      position: { x: root.position.x, y: root.position.y, z: root.position.z }
    };
  }
  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    if (rafId) { try { cancelAnimationFrame(rafId); } catch (e) {} rafId = 0; }
    audio.dispose();
    if (labelEl && labelEl.parentNode) labelEl.parentNode.removeChild(labelEl);
    inner.traverse((o) => {
      if (o.geometry) { try { o.geometry.dispose(); } catch (e) {} }
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m.map && m.map.dispose) { try { m.map.dispose(); } catch (e) {} } try { m.dispose(); } catch (e) {} }
      }
    });
    if (root.parent) root.parent.remove(root);
  }

  const portal = {
    MODULE_ID, MODULE_VERSION, spec: PORTAL_SPEC,
    group: root, inner,
    parts: { vortex, aura, auraCross, halo, runeRing, runeRingBack, decal, sparks, light },
    get state() { return state.phase; },
    get openness() { return state.openness; },
    get time() { return state.time; },
    open, close, setOpenness, seekOpening,
    setLabel, getLabel: () => labelText,
    setCamera, update,
    setMuted, isMuted, resumeAudio: () => audio.resume(),
    playOpenSound: () => audio.playOpen(),
    playEnterSound: () => audio.playEnter(),
    isPlayerInside, getWorldPosition, getInfo, dispose,
    onOpened: (fn) => { pending.open.push(fn); return portal; },
    onClosed: (fn) => { pending.close.push(fn); return portal; }
  };

  /* 초기 상태 */
  if (opts.label) setLabel(opts.label);
  applyVisuals();
  if (opts.autoOpen) open({ silent: true });

  /* 자체 rAF 루프 (기본) */
  if (opts.autoLoop !== false && typeof requestAnimationFrame === 'function') {
    lastNow = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const loop = (now) => {
      if (state.disposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000) || 0.016);
      lastNow = now;
      update(dt);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }
  return portal;
}

export default createDiabloPortal;
