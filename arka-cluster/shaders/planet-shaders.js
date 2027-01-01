/* 《아르카 성단》 ARKA CLUSTER — DarkEngine Core · 행성 · 항성 · 고리 · 게이트 셰이더
 * Three.js r147 ShaderMaterial (GLSL1 · WebGL1/2 공통) · transmission 0 · 추가 FBO 0
 * 3광원 예산(Key Directional + Fill Ambient + PMREM) 유지 — 모든 발광은 셰이더/가산 스프라이트.
 * 2027-01-02 DarkEngine Core 시각 고급화 패스.
 */
(function (global) {
  'use strict';

  var COMMON = [
    'float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }',
    'float vnoise(vec3 p){',
    '  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float n000 = hash31(i); float n100 = hash31(i + vec3(1.0, 0.0, 0.0));',
    '  float n010 = hash31(i + vec3(0.0, 1.0, 0.0)); float n110 = hash31(i + vec3(1.0, 1.0, 0.0));',
    '  float n001 = hash31(i + vec3(0.0, 0.0, 1.0)); float n101 = hash31(i + vec3(1.0, 0.0, 1.0));',
    '  float n011 = hash31(i + vec3(0.0, 1.0, 1.0)); float n111 = hash31(i + vec3(1.0, 1.0, 1.0));',
    '  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),',
    '             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);',
    '}',
    'float fbm2(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 2; i++){ s += a * vnoise(p); p = p * 2.07 + vec3(3.1, 7.3, 2.9); a *= 0.5; } return s; }',
    'float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + vec3(13.7, 9.2, 4.7); a *= 0.5; } return s; }',
    'float fbm4(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.02 + vec3(11.3, 7.7, 5.1); a *= 0.5; } return s; }',
    'float ridged3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ float n = vnoise(p); n = 1.0 - abs(2.0 * n - 1.0); s += a * n * n; p = p * 2.11 + vec3(3.7, 5.9, 8.1); a *= 0.5; } return s; }',
    /* 동심원 밀도 프로파일 — 안쪽 C링 → B링 → 카시니 간극 → A링 → 엥케 간극 → 외곽 페이드 */
    'float ringProfile(float t){',
    '  float inner = smoothstep(0.0, 0.075, t);',
    '  float outer = 1.0 - smoothstep(0.925, 1.0, t);',
    '  float base = 0.25 + 0.75 * smoothstep(0.085, 0.20, t);',
    '  float cassini = 1.0 - 0.94 * (smoothstep(0.545, 0.578, t) * (1.0 - smoothstep(0.612, 0.648, t)));',
    '  float encke = 1.0 - 0.72 * (smoothstep(0.842, 0.850, t) * (1.0 - smoothstep(0.858, 0.868, t)));',
    '  float bands = 0.76 + 0.24 * sin(t * 58.0 + sin(t * 19.0) * 1.6);',
    '  float fine = 0.88 + 0.12 * vnoise(vec3(t * 93.0, 1.7, 4.3));',
    '  return clamp(inner * outer * base * cassini * encke * bands * fine, 0.0, 1.0);',
    '}'
  ].join('\n');

  /* ══════════════════════════════════════════════════════════════════
   * 1. 행성 — 절차 PBR 지형 · 낮/밤 문명 불빛 · 고리 그림자 · 대기
   * ══════════════════════════════════════════════════════════════════ */
  var PLANET_VS = [
    'varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec3 vP; varying vec3 vW;',
    'varying vec3 vOt; varying vec3 vOb; varying vec3 vOp;',
    'void main(){',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz;',
    '  vec3 n = normalize(normal);',
    '  vN = normalize(mat3(modelMatrix) * n);',
    '  vP = normalize(position);',
    '  vOp = normalize(position);',
    '  vec3 up = abs(n.y) > 0.985 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);',
    '  vec3 to = normalize(cross(n, up));',
    '  vec3 bo = cross(n, to);',
    '  vOt = to; vOb = bo;',
    '  vT = normalize(mat3(modelMatrix) * to);',
    '  vB = normalize(mat3(modelMatrix) * bo);',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var PLANET_FS = [
    'varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec3 vP; varying vec3 vW;',
    'varying vec3 vOt; varying vec3 vOb; varying vec3 vOp;',
    'uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uAtmo; uniform vec3 uOcean; uniform vec3 uOceanDeep;',
    'uniform vec3 uTermA; uniform vec3 uTermB; uniform vec3 uCityA; uniform vec3 uCityB; uniform vec3 uCloudCol;',
    'uniform vec3 uLightCol; uniform vec3 uStar; uniform vec3 uCenter; uniform vec3 uRingN;',
    'uniform vec4 uRing;', /* inner, outer, shadow strength, hasRing */
    'uniform float uTime; uniform float uSeed; uniform float uSea; uniform float uIce; uniform float uBump; uniform float uSpec;',
    COMMON,
    'float terrainH(vec3 p){',
    '  vec3 q = p * 2.05 + vec3(uSeed * 0.37, uSeed * 0.53, uSeed * 0.71);',
    '  float base = fbm4(q);',
    '  float ridge = ridged3(q * 2.35 + vec3(4.7, 2.3, 8.9));',
    '  float detail = vnoise(q * 6.7 + vec3(1.3, 4.1, 7.7));',
    '  float grain = vnoise(q * 17.0 + vec3(7.1, 2.3, 5.9));',
    '  return base + ridge * 0.085 + detail * 0.045 + grain * 0.020;',
    '}',
    /* 3D 격자 도시 불빛 — 셀 하나에 작은 항구/수도 점광 1개 */
    'float cityDots(vec3 p, float scale, float thresh, float seed){',
    '  vec3 q = p * scale + vec3(seed * 2.1, seed * 0.7, seed * 1.3);',
    '  vec3 cell = floor(q); vec3 f = fract(q);',
    '  float h = hash31(cell + 0.37);',
    '  float h2 = hash31(cell + 4.91);',
    '  float exists = step(thresh, h);',
    '  vec3 jitter = vec3(hash31(cell + 8.1), hash31(cell + 11.7), hash31(cell + 15.3)) * 0.62 + 0.19;',
    '  float d = length(f - jitter);',
    '  float core = smoothstep(0.11, 0.0, d);',
    '  float glow = exp(-d * d * 18.0) * 0.30;',
    '  return exists * (core * 1.7 + glow) * (0.72 + 0.38 * h2);',
    '}',
    'void main(){',
    '  vec3 N0 = normalize(vN);',
    '  vec3 p0 = normalize(vP);',
    '  vec3 pT = normalize(p0 + normalize(vOt) * 0.017);',
    '  vec3 pB = normalize(p0 + normalize(vOb) * 0.017);',
    '  float h0 = terrainH(p0);',
    '  float hT = terrainH(pT);',
    '  float hB = terrainH(pB);',
    '  vec3 Np = normalize(N0 - normalize(vT) * ((hT - h0) * uBump) - normalize(vB) * ((hB - h0) * uBump));',
    /* 바다 · 대륙 · 해안 · 빙관 */
    '  float land = smoothstep(uSea - 0.010, uSea + 0.022, h0);',
    '  float shallow = smoothstep(uSea - 0.16, uSea - 0.005, h0);',
    '  float elev = smoothstep(uSea + 0.01, uSea + 0.22, h0);',
    '  float coast = smoothstep(uSea - 0.085, uSea - 0.005, h0) * (1.0 - smoothstep(uSea - 0.005, uSea + 0.085, h0));',
    '  vec3 oceanCol = mix(uOceanDeep, uOcean * 1.12, shallow);',
    '  oceanCol += uAtmo * 0.085 * shallow;',
    '  float biome = fbm3(p0 * 4.2 + vec3(uSeed * 1.7, 2.3, 5.9));',
    '  vec3 landCol = mix(uColA * 0.72, uColB, smoothstep(0.08, 0.90, elev));',
    '  landCol = mix(landCol, uColB * 1.08, biome * 0.34);',
    '  float mott = vnoise(p0 * 23.0 + vec3(uSeed * 2.3, 4.7, 1.9));',
    '  landCol *= (0.82 + 0.34 * elev) * (0.86 + 0.24 * mott);',
    '  float iceMask = smoothstep(0.74 - uIce * 0.22, 0.90 - uIce * 0.12, abs(p0.y) + (fbm3(p0 * 5.0 + vec3(uSeed)) - 0.5) * 0.15);',
    '  vec3 iceCol = vec3(0.72, 0.82, 0.92);',
    '  vec3 surfCol = mix(oceanCol, landCol, land);',
    '  surfCol = mix(surfCol, iceCol, iceMask * 0.88);',
    /* 바다는 매끈하게, 대륙은 거친 지형 노멀 */
    '  Np = normalize(mix(N0, Np, 0.30 + 0.70 * land));',
    '  vec3 L = normalize(uStar - vW);',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float ndl0 = dot(N0, L);',
    '  float ndl = dot(Np, L);',
    '  float day = smoothstep(-0.14, 0.36, ndl0);',
    '  float diff = clamp(ndl, 0.0, 1.0);',
    '  float night = 1.0 - smoothstep(-0.24, 0.05, ndl0);',
    /* 고리 그림자 — 행성 표면에 드리운 고리 평면 교차 */
    '  float ringSh = 0.0;',
    '  if (uRing.w > 0.5) {',
    '    float denom = dot(L, uRingN);',
    '    float tHit = -dot(vW - uCenter, uRingN) / (denom >= 0.0 ? max(denom, 0.0008) : min(denom, -0.0008));',
    '    if (tHit > 0.0) {',
    '      vec3 q = vW + L * tHit;',
    '      vec3 rel = q - uCenter;',
    '      float rr = length(rel - uRingN * dot(rel, uRingN));',
    '      float rt = (rr - uRing.x) / max(0.001, uRing.y - uRing.x);',
    '      if (rt > 0.0 && rt < 1.0) ringSh = ringProfile(rt) * uRing.z;',
    '    }',
    '  }',
    '  float lit = 1.0 - clamp(ringSh, 0.0, 0.94) * 0.78;',
    /* 바다 사파이어 태양 스페큘러 — 좁은 반짝임 + 넓은 윤슬 */
    '  vec3 H = normalize(L + V);',
    '  float ndh = max(dot(Np, H), 0.0);',
    '  float water = (1.0 - land) * (1.0 - iceMask) * uSpec;',
    '  float spark = 0.72 + 0.56 * vnoise(p0 * 86.0 + vec3(uSeed * 3.1, 1.1, 7.3));',
    '  float specSharp = pow(ndh, 210.0) * 3.1 * spark;',
    '  float specWide = pow(ndh, 24.0) * 0.16 + pow(ndh, 7.0) * 0.045;',
    '  float specMask = smoothstep(-0.02, 0.11, ndl0);',
    '  vec3 spec = uLightCol * (specSharp + specWide) * water * specMask * lit;',
    /* 낮면 · 그림자 · 대기 산란 */
    '  vec3 sunCol = uLightCol * (diff * 1.42 * lit);',
    '  vec3 ambient = vec3(0.034, 0.046, 0.076) * (0.78 + 0.22 * Np.y);',
    '  vec3 col = surfCol * (sunCol + ambient);',
    '  col += spec;',
    '  float fres = pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 2.4);',
    '  col += uAtmo * fres * (0.012 + 0.24 * day) * (0.75 + 0.25 * ndl0);',
    /* 낮/밤 경계선 앰버 · 청록 에어글로우 */
    '  float term = exp(-pow(ndl0 / 0.19, 2.0));',
    '  float termMix = 0.5 + 0.5 * sin(p0.y * 7.0 + p0.x * 3.0 + uSeed * 1.3);',
    '  vec3 termCol = mix(uTermB, uTermA, termMix);',
    '  col += termCol * term * (0.024 + 0.060 * fres) * smoothstep(-0.55, 0.10, ndl0);',
    /* 밤쪽 문명 불빛 — 수도 · 항구 클러스터만 우아하게 */
    '  float pop = smoothstep(0.36, 0.66, fbm2(p0 * 4.8 + vec3(uSeed * 1.9, 0.7, 4.1)));',
    '  float cityLand = land * (1.0 - iceMask) * (0.25 + 0.75 * pop);',
    '  float wide = cityDots(p0, 43.0, 0.83, uSeed + 1.7);',
    '  float fineDots = cityDots(p0, 94.0, 0.87, uSeed + 5.3);',
    '  float hHue = hash31(floor(p0 * 43.0 + vec3(uSeed * 2.1, uSeed * 0.7, uSeed * 1.3)) + 4.91);',
    '  vec3 cityTint = mix(uCityA, uCityB, step(0.87, hHue) * (0.35 + 0.65 * coast));',
    '  vec3 cityGlow = cityTint * (wide * 1.28 + fineDots * 0.85) * cityLand;',
    '  col += cityGlow * night * 1.15;',
    '  col += uCityA * cityLand * pop * 0.028 * night;',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  var CLOUD_VS = [
    'varying vec3 vN; varying vec3 vP; varying vec3 vW;',
    'void main(){',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz; vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal);',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var CLOUD_FS = [
    'varying vec3 vN; varying vec3 vP; varying vec3 vW;',
    'uniform vec3 uStar; uniform vec3 uCloudCol; uniform vec3 uAtmo;',
    'uniform float uTime; uniform float uSeed; uniform float uAmt; uniform float uOpacity;',
    COMMON,
    'float cloudField(vec3 p){',
    '  vec3 q = p * 2.85 + vec3(uSeed * 0.9, uSeed * 1.3, uSeed * 0.7);',
    '  float n = fbm4(q + vec3(uTime * 0.0045, uTime * 0.003, 0.0));',
    '  float r = ridged3(q * 2.15 + vec3(1.7, 4.3, 8.1));',
    '  return n + r * 0.16;',
    '}',
    'void main(){',
    '  vec3 p0 = normalize(vP);',
    '  float n = cloudField(p0);',
    '  float thr = mix(0.65, 0.51, uAmt);',
    '  float cover = smoothstep(thr, thr + 0.145, n);',
    '  cover *= 0.80 + 0.20 * fbm2(p0 * 9.0 + vec3(uSeed));',
    '  vec3 N = normalize(vN); vec3 L = normalize(uStar - vW); vec3 V = normalize(cameraPosition - vW);',
    '  float ndl = dot(N, L);',
    '  float lit = smoothstep(-0.30, 0.30, ndl);',
    '  float day = smoothstep(-0.12, 0.42, ndl);',
    '  float selfSh = 0.76 + 0.24 * fbm2(p0 * 4.2 + L * 0.55 + vec3(uSeed));',
    '  vec3 col = mix(vec3(0.012, 0.018, 0.034), uCloudCol * (0.68 + 0.38 * lit) * selfSh, 0.12 + 0.88 * day);',
    '  float limb = pow(1.0 - max(dot(N, V), 0.0), 2.6);',
    '  col = mix(col, uCloudCol * 1.06, limb * 0.20 * day);',
    '  float alpha = cover * uOpacity * (0.55 + 0.45 * day);',
    '  if (alpha < 0.006) discard;',
    '  gl_FragColor = vec4(col, alpha);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  var ATMO_VS = [
    'varying vec3 vN; varying vec3 vW; varying vec3 vP;',
    'void main(){',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz; vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal);',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var ATMO_FS = [
    'varying vec3 vN; varying vec3 vW; varying vec3 vP;',
    'uniform vec3 uAtmo; uniform vec3 uTermA; uniform vec3 uTermB; uniform vec3 uStar;',
    'uniform float uStrength; uniform float uTime;',
    'void main(){',
    '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); vec3 L = normalize(uStar - vW);',
    '  float ndl = dot(N, L);',
    '  float limb = 1.0 - abs(dot(N, V));',
    '  float halo = exp(-pow((limb - 0.755) / 0.12, 2.0));',
    '  float day = smoothstep(-0.10, 0.50, ndl);',
    '  float term = exp(-pow(ndl / 0.20, 2.0));',
    '  float mixv = 0.5 + 0.5 * sin(vP.y * 5.2 + vP.x * 3.1 + uTime * 0.16);',
    '  vec3 termCol = mix(uTermB, uTermA, mixv);',
    '  vec3 atmoCol = mix(uAtmo, vec3(1.0, 0.95, 0.88), 0.30);',
    '  vec3 glow = atmoCol * halo * (0.015 + 0.50 * day) * 0.42;',
    '  glow += termCol * halo * term * 0.30;',
    '  gl_FragColor = vec4(glow * uStrength, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* ══════════════════════════════════════════════════════════════════
   * 2. 고리 — 동심원 · 카시니 간극 · 행성 그늘
   * ══════════════════════════════════════════════════════════════════ */
  var RING_VS = [
    'varying vec3 vP; varying vec3 vW; varying vec3 vN;',
    'void main(){',
    '  vP = position;',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz;',
    '  vN = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var RING_FS = [
    'varying vec3 vP; varying vec3 vW; varying vec3 vN;',
    'uniform float uInner; uniform float uOuter; uniform float uOpacity; uniform float uPlanetRadius;',
    'uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uStar; uniform vec3 uCenter; uniform vec3 uLightCol;',
    COMMON,
    'void main(){',
    '  float r = length(vP.xy);',
    '  float t = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);',
    '  float dens = ringProfile(t);',
    '  if (dens < 0.012) discard;',
    '  float bands = 0.5 + 0.5 * sin(t * 57.0 + sin(t * 17.0) * 1.35);',
    '  vec3 col = mix(uColA, uColB, clamp(bands * 0.46 + t * 0.34, 0.0, 1.0));',
    '  vec3 L = normalize(uStar - vW); vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
    '  float sunFacing = 0.55 + 0.45 * abs(dot(N, L));',
    '  vec3 oc = uCenter - vW;',
    '  float tc = dot(oc, L);',
    '  float sh = 0.0;',
    '  if (tc > 0.0) {',
    '    float dist = sqrt(max(0.0, dot(oc, oc) - tc * tc));',
    '    sh = 1.0 - smoothstep(uPlanetRadius * 0.80, uPlanetRadius * 1.06, dist);',
    '  }',
    '  col *= uLightCol * (0.78 + 0.46 * sunFacing) * (1.0 - sh * 0.80);',
    '  col += uColB * pow(max(0.0, 1.0 - abs(dot(V, L))), 2.4) * 0.14;',
    '  float a = clamp(dens * 0.84 * uOpacity, 0.0, 0.95);',
    '  gl_FragColor = vec4(col, a);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* ══════════════════════════════════════════════════════════════════
   * 3. 항성 — 플라즈마 대류 과립 · 온도별 프레넬 림 · 코로나
   * ══════════════════════════════════════════════════════════════════ */
  var STAR_VS = [
    'varying vec3 vN; varying vec3 vW; varying vec3 vP;',
    'void main(){',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz; vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal);',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var STAR_FS = [
    'varying vec3 vN; varying vec3 vW; varying vec3 vP;',
    'uniform vec3 uDeep; uniform vec3 uMid; uniform vec3 uHot; uniform vec3 uRim; uniform vec3 uCorona;',
    'uniform float uTime; uniform float uSeed;',
    COMMON,
    'void main(){',
    '  vec3 p = normalize(vP);',
    '  vec3 q = p * 3.4 + vec3(uSeed * 0.7, uSeed * 1.1, 0.0);',
    '  float w = fbm3(q + vec3(0.0, uTime * 0.050, uTime * 0.025));',
    '  float f = fbm4(q * 1.65 + vec3(w * 1.7, uTime * 0.070, 0.0));',
    '  float f2 = fbm3(p * 9.0 + vec3(w * 2.0, uTime * 0.12, 0.0));',
    '  float cells = ridged3(p * 8.5 + vec3(w * 2.2, uTime * 0.10, uTime * 0.05));',
    '  float gran = smoothstep(0.34, 0.78, f2);',
    '  vec3 col = mix(uDeep * 0.55, uDeep, smoothstep(0.10, 0.45, w));',
    '  col = mix(col, uMid, smoothstep(0.22, 0.72, f + 0.12 * gran));',
    '  col = mix(col, uMid * 1.35, pow(gran, 2.2) * 0.55);',
    '  col += uHot * pow(clamp(cells, 0.0, 1.0), 3.0) * 0.30 * gran;',
    '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
    '  float mu = clamp(dot(N, V), 0.0, 1.0);',
    '  col *= 0.55 + 0.65 * mu;',
    '  float limb = pow(1.0 - mu, 2.6);',
    '  col += uRim * limb * 0.55;',
    '  col += uHot * pow(mu, 12.0) * 0.08;',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  var CORONA_FS = [
    'varying vec3 vN; varying vec3 vW; varying vec3 vP;',
    'uniform vec3 uCorona; uniform float uTime; uniform float uStrength;',
    COMMON,
    'void main(){',
    '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
    '  float mu = abs(dot(N, V));',
    /* 구면 뒤쪽 셸의 가장자리(별 표면 바로 밖)에서 가장 밝고 바깥으로 부드럽게 0 */
    '  float glow = pow(smoothstep(0.0, 0.72, mu), 1.7);',
    '  float flick = 0.84 + 0.16 * sin(uTime * 1.1 + vP.y * 5.0 + vP.x * 3.0);',
    '  float streak = 0.86 + 0.14 * vnoise(vP * 9.0 + vec3(uTime * 0.12));',
    '  gl_FragColor = vec4(uCorona * glow * flick * streak * uStrength, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* ══════════════════════════════════════════════════════════════════
   * 4. 아르카 게이트 — 금빛 시머 링 + 떠다니는 극세 성진 입자
   * ══════════════════════════════════════════════════════════════════ */
  var SHIMMER_VS = [
    'varying vec3 vP;',
    'void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');

  var SHIMMER_FS = [
    'varying vec3 vP;',
    'uniform vec3 uColor; uniform float uTime; uniform float uStrength;',
    'float gauss(float r, float c, float w){ float x = (r - c) / w; return exp(-x * x); }',
    'void main(){',
    '  float r = length(vP.xy);',
    '  float a = gauss(r, 4.64, 0.034) * 0.15 + gauss(r, 4.64, 0.170) * 0.070;',
    '  a += gauss(r, 3.28, 0.030) * 0.080 + gauss(r, 2.70, 0.032) * 0.085 + gauss(r, 3.88, 0.026) * 0.065;',
    '  float ang = atan(vP.y, vP.x);',
    '  float sh = 0.60 + 0.40 * sin(ang * 16.0 + uTime * 0.65) * sin(ang * 7.0 - uTime * 0.35);',
    '  sh = 0.55 + 0.45 * sh;',
    '  float ticks = pow(max(0.0, sin(ang * 72.0)), 30.0) * gauss(r, 4.64, 0.065) * 0.20;',
    '  float centre = smoothstep(0.35, 1.55, r);', /* 중심은 완전 투과 — 검은 도넛 금지 */
    '  vec3 col = uColor * (0.92 + 0.22 * sh);',
    '  gl_FragColor = vec4(col * (a * sh + ticks) * centre * uStrength, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  var DUST_VS = [
    'attribute float aSize; attribute float aPhase;',
    'uniform float uPixelRatio; uniform float uTime;',
    'varying float vTw; varying float vPhase;',
    'void main(){',
    '  float ang = uTime * (0.010 + aPhase * 0.010) + position.x * 0.64 + aPhase * 3.0;',
    '  float c = cos(ang), s = sin(ang);',
    '  vec3 p = vec3(position.x * c - position.z * s, position.y + sin(uTime * 0.22 + aPhase * 6.28) * 0.09, position.x * s + position.z * c);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  vPhase = aPhase;',
    '  vTw = 0.52 + 0.48 * sin(uTime * (0.7 + aPhase * 0.9) + aPhase * 21.0);',
    '  gl_PointSize = aSize * uPixelRatio * clamp(34.0 / max(6.0, -mv.z), 0.62, 2.5);',
    '}'
  ].join('\n');

  var DUST_FS = [
    'varying float vTw; varying float vPhase;',
    'uniform vec3 uColor;',
    'void main(){',
    '  vec2 p = gl_PointCoord - 0.5;',
    '  float d = length(p);',
    '  float core = smoothstep(0.5, 0.0, d);',
    '  float a = pow(core, 2.2) * (0.50 + 0.50 * vTw);',
    '  if (a < 0.008) discard;',
    '  vec3 c = uColor * (0.86 + 0.34 * vTw);',
    '  gl_FragColor = vec4(c, a);',
    '}'
  ].join('\n');

  /* ── 시스템별 광물 · 대기 · 항성 온도 팔레트 (DarkEngine 톤) ── */
  var LOOKS = {
    aurelion: {
      ocean: '#0c3b55', oceanDeep: '#031320', landA: '#6b4a24', landB: '#e8c47a',
      cloud: '#f6e8cc', cloudAmt: 0.54, cloudOp: 0.70, ice: 0.14, cloudSpeed: 0.052,
      termA: '#ffb45c', termB: '#54c7be', atmo: '#ffc57e', atmoStrength: 0.60,
      bump: 3.7, spec: 1.42, sea: 0.500, light: '#fff0d2',
      star: { deep: '#74300a', mid: '#ff9f45', hot: '#fff6df', rim: '#ffd489', corona: '#ffad4f', strength: 1.55 },
      ringA: '#b08c5a', ringB: '#fff0cf'
    },
    selene: {
      ocean: '#0e395c', oceanDeep: '#041629', landA: '#718a9e', landB: '#f4fbff',
      cloud: '#ffffff', cloudAmt: 0.52, cloudOp: 0.70, ice: 0.55, cloudSpeed: 0.044,
      termA: '#ffd7a0', termB: '#72d8ff', atmo: '#bfe8fb', atmoStrength: 0.62,
      bump: 3.2, spec: 1.36, sea: 0.498, light: '#eef8ff',
      star: { deep: '#184a78', mid: '#a4d8f4', hot: '#ffffff', rim: '#e9fbff', corona: '#8fd5ff', strength: 1.48 }
    },
    carcados: {
      ocean: '#0b3239', oceanDeep: '#031318', landA: '#553d2c', landB: '#9dc9c2',
      cloud: '#e7f1ec', cloudAmt: 0.48, cloudOp: 0.66, ice: 0.26, cloudSpeed: 0.048,
      termA: '#ff9f68', termB: '#62d6d2', atmo: '#7fc2cc', atmoStrength: 0.58,
      bump: 3.5, spec: 1.34, sea: 0.505, light: '#e9fbff',
      star: { deep: '#73351a', mid: '#58b8c2', hot: '#f0ffff', rim: '#ffb27c', corona: '#62bcc6', strength: 1.50 }
    },
    idra: {
      ocean: '#17122f', oceanDeep: '#060412', landA: '#3f3264', landB: '#c4a6ef',
      cloud: '#ded3f5', cloudAmt: 0.46, cloudOp: 0.62, ice: 0.08, cloudSpeed: 0.040,
      termA: '#ffb86e', termB: '#67d9d4', atmo: '#b497dc', atmoStrength: 0.62,
      bump: 3.2, spec: 1.30, sea: 0.502, light: '#f3eaff',
      star: { deep: '#32125f', mid: '#8a63c6', hot: '#f7edff', rim: '#d4b4ff', corona: '#8e66d8', strength: 1.55 }
    }
  };

  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function hdr(hex, mult) { return C(hex).multiplyScalar(mult); }

  /* ── 재질 팩토리 ── */
  var API = {
    LOOKS: LOOKS,
    ringProfileGLSL: COMMON,
    makePlanetMaterial: function (sysId, i, p, starPos, atmoHex, ringTilt) {
      var look = LOOKS[sysId] || LOOKS.aurelion;
      var seed = (Object.keys(LOOKS).indexOf(sysId) + 1) * 7.13 + i * 3.71;
      var sea = look.sea + 0.014 * Math.sin(seed * 1.7);
      var hasRing = !!p.ring;
      var m = new THREE.ShaderMaterial({
        uniforms: {
          uColA: { value: C(p.colA) }, uColB: { value: C(p.colB) }, uAtmo: { value: C(atmoHex || look.atmo) },
          uOcean: { value: C(look.ocean) }, uOceanDeep: { value: C(look.oceanDeep) },
          uTermA: { value: C(look.termA) }, uTermB: { value: C(look.termB) },
          uCityA: { value: C('#ffd27a') }, uCityB: { value: C('#8fe6ff') }, uCloudCol: { value: C(look.cloud) },
          uLightCol: { value: C(look.light) }, uStar: { value: starPos.clone() },
          uCenter: { value: new THREE.Vector3() }, uRingN: { value: new THREE.Vector3(0, 1, 0) },
          uRing: { value: new THREE.Vector4(p.ring ? p.ring.inner : 0, p.ring ? p.ring.outer : 1, hasRing ? 1.0 : 0.0, hasRing ? 1.0 : 0.0) },
          uTime: { value: 0 }, uSeed: { value: seed }, uSea: { value: sea }, uIce: { value: look.ice },
          uBump: { value: look.bump }, uSpec: { value: look.spec }
        },
        vertexShader: PLANET_VS, fragmentShader: PLANET_FS
      });
      m.userData = { look: look, seed: seed, ringTilt: ringTilt || 0.26 };
      return m;
    },
    makeCloudMaterial: function (sysId, i, starPos, atmoHex) {
      var look = LOOKS[sysId] || LOOKS.aurelion;
      var seed = (Object.keys(LOOKS).indexOf(sysId) + 1) * 5.37 + i * 2.93;
      return new THREE.ShaderMaterial({
        uniforms: {
          uStar: { value: starPos.clone() }, uCloudCol: { value: C(look.cloud) }, uAtmo: { value: C(atmoHex || look.atmo) },
          uTime: { value: 0 }, uSeed: { value: seed }, uAmt: { value: look.cloudAmt }, uOpacity: { value: look.cloudOp }
        },
        vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS,
        transparent: true, depthWrite: false, side: THREE.FrontSide
      });
    },
    makeAtmoMaterial: function (sysId, starPos, atmoHex) {
      var look = LOOKS[sysId] || LOOKS.aurelion;
      return new THREE.ShaderMaterial({
        uniforms: {
          uAtmo: { value: C(atmoHex || look.atmo) }, uTermA: { value: C(look.termA) }, uTermB: { value: C(look.termB) },
          uStar: { value: starPos.clone() }, uStrength: { value: look.atmoStrength }, uTime: { value: 0 }
        },
        vertexShader: ATMO_VS, fragmentShader: ATMO_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
      });
    },
    makeRingMaterial: function (sysId, p, starPos, atmoHex) {
      var look = LOOKS[sysId] || LOOKS.aurelion;
      return new THREE.ShaderMaterial({
        uniforms: {
          uInner: { value: p.ring.inner }, uOuter: { value: p.ring.outer },
          uColA: { value: C(look.ringA || '#b08c5a') }, uColB: { value: C(look.ringB || '#fff0cf') },
          uStar: { value: starPos.clone() }, uCenter: { value: new THREE.Vector3() }, uLightCol: { value: C(look.light) },
          uOpacity: { value: 1.0 }, uPlanetRadius: { value: p.size }
        },
        vertexShader: RING_VS, fragmentShader: RING_FS,
        side: THREE.DoubleSide, transparent: true, depthWrite: false
      });
    },
    makeStarMaterial: function (sysId) {
      var look = LOOKS[sysId] || LOOKS.aurelion, st = look.star;
      var seed = (Object.keys(LOOKS).indexOf(sysId) + 1) * 4.37;
      return new THREE.ShaderMaterial({
        uniforms: {
          uDeep: { value: hdr(st.deep, 0.66) }, uMid: { value: hdr(st.mid, 0.86) }, uHot: { value: hdr(st.hot, 1.52) },
          uRim: { value: hdr(st.rim, 1.02) }, uCorona: { value: hdr(st.corona, 1.05) },
          uTime: { value: 0 }, uSeed: { value: seed }
        },
        vertexShader: STAR_VS, fragmentShader: STAR_FS
      });
    },
    makeCoronaMaterial: function (sysId) {
      var look = LOOKS[sysId] || LOOKS.aurelion, st = look.star;
      return new THREE.ShaderMaterial({
        uniforms: { uCorona: { value: hdr(st.corona, 1.35) }, uTime: { value: 0 }, uStrength: { value: st.strength } },
        vertexShader: STAR_VS, fragmentShader: CORONA_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide
      });
    },
    makeShimmerMaterial: function (hex) {
      return new THREE.ShaderMaterial({
        uniforms: { uColor: { value: C(hex) }, uTime: { value: 0 }, uStrength: { value: 0.92 } },
        vertexShader: SHIMMER_VS, fragmentShader: SHIMMER_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
      });
    },
    makeDustMaterial: function (hex, pixelRatio) {
      return new THREE.ShaderMaterial({
        uniforms: { uColor: { value: C(hex) }, uTime: { value: 0 }, uPixelRatio: { value: pixelRatio } },
        vertexShader: DUST_VS, fragmentShader: DUST_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
      });
    }
  };

  global.ARKA_PLANET_SHADERS = API;
})(window);
