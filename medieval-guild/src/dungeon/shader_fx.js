// shader_fx.js — 《다크 솔트》 Batch 4 차세대 2.5D GLSL 셰이더 이식본
// downloads/shader-rnd-demo.html 에서 검증된 뒤 dungeon3d.js 로 옮긴 순수 GLSL 문자열과 유틸.
// · 하이트맵 5-tap 유사노멀(Sobel 경량) + 이동 횃불 점광원 + 심연 블루 림라이트 + 금속 스페큘러 + 피격 백열
// · 검기 리본(부채꼴 아크) · GPU 불씨 파티클 · 히트 버스트 · 다층 볼류메트릭 안개
// · 다방향 전환 리그(sectorFromAngle / createDirectionalRig)
// DOM 없음, Math.random 없음 — 시드 RNG는 호출자가 넘긴다.

export const ACTOR_VS = /* glsl */`
varying vec2 vUv;
varying vec3 vViewPos;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const ACTOR_FS = /* glsl */`
precision highp float;
uniform sampler2D uMapA;
uniform sampler2D uMapB;
uniform float uMix;
uniform vec2  uTexel;
uniform float uHeightScale;
uniform float uNormalClamp;
uniform vec3  uAmbient;
uniform vec3  uTorchWorld;
uniform vec3  uTorchColor;
uniform float uTorchIntensity;
uniform vec3  uRimColor;
uniform vec3  uRimDir;
uniform float uRimPower;
uniform float uRimIntensity;
uniform vec3  uMoonDir;
uniform float uSpecPower;
uniform float uSpecStrength;
uniform float uHitFlash;
uniform vec3  uTint;
uniform float uOpacity;
uniform float uAlphaTest;
uniform float uExposure;
uniform float uTime;
varying vec2 vUv;
varying vec3 vViewPos;
varying vec3 vWorldPos;

vec4 tapMap(vec2 uv) {
  return mix(texture2D(uMapA, uv), texture2D(uMapB, uv), uMix);
}
float lumOf(vec4 c) {
  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  return l * smoothstep(0.02, 0.30, c.a);
}
void main() {
  vec4 tex = tapMap(vUv);
  float alpha = smoothstep(uAlphaTest, uAlphaTest + 0.12, tex.a);
  if (alpha < 0.012) discard;

  // 1) 하이트맵 5-tap 유사노멀 (중앙차분)
  vec2 e = uTexel * 1.35;
  float hL = lumOf(tapMap(vUv - vec2(e.x, 0.0)));
  float hR = lumOf(tapMap(vUv + vec2(e.x, 0.0)));
  float hD = lumOf(tapMap(vUv - vec2(0.0, e.y)));
  float hU = lumOf(tapMap(vUv + vec2(0.0, e.y)));
  vec2 grad = vec2(hR - hL, hU - hD) * uHeightScale;
  grad = grad / (1.0 + length(grad) * uNormalClamp);
  vec3 N = normalize(vec3(-grad.x, -grad.y, 1.0));
  vec3 V = normalize(-vViewPos);

  // 2) 이동형 횃불 점광원
  vec3 Lp = (viewMatrix * vec4(uTorchWorld, 1.0)).xyz;
  vec3 toL = Lp - vViewPos;
  float dist = length(toL);
  vec3 L = toL / max(dist, 0.0001);
  float atten = uTorchIntensity / (1.0 + 0.17 * dist * dist);
  float ndl = dot(N, L);
  float wrap = clamp((ndl + 0.28) / 1.28, 0.0, 1.0);
  float diff = wrap * wrap * (3.0 - 2.0 * wrap);
  float core = max(ndl, 0.0);

  // 3) 금속 마스크
  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  float mx = max(tex.r, max(tex.g, tex.b));
  float mn = min(tex.r, min(tex.g, tex.b));
  float metal = smoothstep(0.16, 0.50, lum) * (1.0 - smoothstep(0.10, 0.34, mx - mn));
  float edgeGlint = smoothstep(0.05, 0.38, length(grad)) * metal;

  // 4) 횃불 스페큘러 (Blinn-Phong 이중 로브)
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float specTight = pow(ndh, uSpecPower) * (0.25 + 0.75 * metal);
  float specWide  = pow(ndh, uSpecPower * 0.22) * (0.10 + 0.22 * metal);
  vec3 specCol = uTorchColor * atten * (specTight * uSpecStrength + specWide * 0.55);

  // 5) 차가운 심연 림라이트
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimPower);
  float bias = clamp(dot(N.xy, normalize(uRimDir.xy)) * 0.5 + 0.5, 0.0, 1.0);
  float rim = fres * mix(0.40, 1.0, bias) * uRimIntensity;
  // Batch 5 — 실화면 림라이트 과노출 보완: 실사 갑옷 질감이 살도록 림·달빛 기여를 낮춘다.
  vec3 rimCol = uRimColor * rim * (0.34 + 0.52 * lum + 0.26 * metal);

  // 6) 달빛 보조 림
  float moon = max(dot(N, normalize(uMoonDir)), 0.0);
  vec3 moonCol = vec3(0.34, 0.52, 0.92) * moon * 0.07 * (0.4 + 0.6 * lum);

  vec3 albedo = tex.rgb;
  vec3 col = albedo * (uAmbient + uTorchColor * atten * (0.30 + 0.95 * diff));
  col += specCol;
  col += rimCol;
  col += moonCol;
  col += uTorchColor * edgeGlint * atten * 0.35;
  col += uTorchColor * core * 0.05 * metal * atten;

  // 피격 백열 플래시
  float hotMask = 0.28 + 1.65 * smoothstep(0.06, 0.38, lum);
  col += albedo * uHitFlash * hotMask;
  col += vec3(1.0, 0.76, 0.46) * uHitFlash * 0.022 * smoothstep(0.25, 0.75, lum);

  col *= uTint;
  col *= uExposure;
  // Batch 5 — 실사 갑옷 질감 보완: OutputPass 가 ACES 톤매핑·sRGB 인코딩을 한 번만 적용하므로
  // 여기서는 선형 색을 그대로 출력한다(기존 이중 톤매핑·이중 감마가 캐릭터를 하얗게 떠 보이게 했다).
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), alpha * uOpacity);
}
`;

export const ARC_VS = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const ARC_FS = /* glsl */`
precision highp float;
uniform float uProgress;
uniform float uOpacity;
uniform float uTime;
uniform vec3  uColorA;
uniform vec3  uColorB;
varying vec2 vUv;
void main() {
  float th = vUv.x;
  float r  = vUv.y;
  float d = uProgress - th;
  float headMask = smoothstep(0.0, 0.015, d);
  float trail = (1.0 - smoothstep(0.10, 0.54, d)) * headMask;
  float head  = smoothstep(0.05, 0.0, d) * headMask;
  float rBody = smoothstep(0.18, 0.70, r) * (1.0 - smoothstep(0.86, 1.0, r));
  float rCore = smoothstep(0.78, 0.91, r) * (1.0 - smoothstep(0.955, 1.0, r));
  float streak = 0.74 + 0.26 * sin(th * 70.0 - uTime * 3.0 + r * 9.0);
  float a = trail * (0.40 * rBody + 0.92 * rCore) * streak + head * (0.85 * rCore + 0.26 * rBody);
  a *= uOpacity;
  vec3 cEdge = uColorA;
  vec3 cHot  = uColorB;
  vec3 cCore = vec3(1.00, 0.93, 0.72);
  vec3 col = mix(cEdge, cHot, smoothstep(0.25, 0.78, r));
  col = mix(col, cCore, clamp(rCore * 1.05 + head * 0.8, 0.0, 1.0));
  gl_FragColor = vec4(col * (0.90 + 0.66 * head), clamp(a, 0.0, 1.0));
}
`;

export const EMBER_VS = /* glsl */`
uniform float uTime;
uniform float uPixelRatio;
attribute vec3 aSeed;
attribute vec3 aParam;
varying float vLife;
varying float vHeat;
void main() {
  float life = fract(uTime * aParam.x + aParam.z);
  float rise = 3.6 + aSeed.y * 3.2;
  float x = (aSeed.x - 0.5) * 16.5 + sin(uTime * 0.8 + aParam.z * 37.0 + life * 5.0) * 0.55 * (0.4 + life);
  float z = (aSeed.z - 0.5) * 7.4 - 1.6 + cos(uTime * 0.65 + aSeed.x * 23.0) * 0.45;
  float y = 0.08 + life * rise;
  vec4 mv = viewMatrix * vec4(x, y, z, 1.0);
  gl_Position = projectionMatrix * mv;
  float sizeEnv = mix(1.0, 0.45, life);
  gl_PointSize = clamp(aParam.y * sizeEnv * uPixelRatio * (108.0 / max(2.0, -mv.z)), 1.5, 28.0);
  vLife = life;
  vHeat = aSeed.y;
}
`;
export const EMBER_FS = /* glsl */`
precision highp float;
varying float vLife;
varying float vHeat;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float glow = smoothstep(0.5, 0.0, d);
  float core = pow(glow, 2.4);
  float env = smoothstep(0.0, 0.10, vLife) * (1.0 - smoothstep(0.62, 1.0, vLife));
  vec3 cEdge = vec3(1.00, 0.16, 0.02);
  vec3 cHot  = vec3(1.00, 0.56, 0.14);
  vec3 cCore = vec3(1.00, 0.94, 0.72);
  vec3 col = mix(cEdge, cHot, smoothstep(0.05, 0.5, glow));
  col = mix(col, cCore, smoothstep(0.62, 1.0, glow) * (0.35 + 0.65 * vHeat));
  gl_FragColor = vec4(col * (0.9 + 1.1 * core), glow * env * 0.98);
}
`;

export const BURST_VS = /* glsl */`
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
uniform float uPixelRatio;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPixelRatio * (60.0 / max(2.0, -mv.z)), 1.0, 26.0);
  gl_Position = projectionMatrix * mv;
  vAlpha = aAlpha;
  vColor = aColor;
}
`;
export const BURST_FS = /* glsl */`
precision highp float;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float core = smoothstep(0.5, 0.0, d);
  float a = pow(core, 1.7) * vAlpha;
  vec3 c = mix(vColor, vec3(1.0, 0.96, 0.84), smoothstep(0.55, 1.0, core) * 0.85);
  gl_FragColor = vec4(c * 1.55, a);
}
`;

export const FOG_VS = /* glsl */`
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
export const FOG_FS = /* glsl */`
precision highp float;
uniform float uTime;
uniform float uLayer;
uniform float uOpacity;
uniform vec3  uTorchWorld;
uniform vec3  uTorchColor;
uniform float uTorchIntensity;
uniform vec3  uColdColor;
varying vec3 vWorldPos;

float hash21(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.7); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(11.3, 7.1); a *= 0.5; }
  return v;
}
void main() {
  vec2 p = vWorldPos.xz;
  float low = step(uLayer, 0.5);
  vec2 drift = mix(vec2(-0.032, 0.018), vec2(0.055, 0.012), low);
  float scale = mix(0.19, 0.26, low);
  vec2 q = p * scale + drift * uTime + vec2(uLayer * 13.7, uLayer * 5.1);
  float warp = fbm(q * 0.7 + vec2(0.0, uTime * 0.02));
  float n = fbm(q + warp * 0.85);
  float wisp = smoothstep(0.32, 0.82, n);
  vec2 c = (p - vec2(0.0, -2.0)) / vec2(15.0, 8.5);
  float ef = 1.0 - smoothstep(0.45, 1.0, length(c));
  float nearFade = smoothstep(6.5, 2.8, vWorldPos.z);
  float a = wisp * ef * nearFade * uOpacity * (0.55 + 0.45 * warp);
  float dt2 = distance(p, uTorchWorld.xz);
  float warm = exp(-dt2 * dt2 * 0.10) * uTorchIntensity;
  vec3 col = mix(uColdColor, uTorchColor * 0.85, clamp(warm * 0.85, 0.0, 0.85));
  col *= 0.65 + 0.55 * n;
  col *= 1.35;
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), clamp(a, 0.0, 1.0));
}
`;

/**
 * 화면 평면 기준 이동 각도(라디안) → 방향 섹터.
 * angle = Math.atan2(vx, vz) — 0 정면(+Z), ±180 후면(-Z), +90 오른쪽, -90 왼쪽.
 * 4섹터: |a|≤45 front · 45<a<135 side(flip +1) · |a|≥135 back · -135<a<-45 side(flip -1)
 */
export function sectorFromAngle(angleRad, breakpoint = 45) {
  let a = angleRad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  const deg = (a * 180) / Math.PI;
  const abs = Math.abs(deg);
  if (abs <= breakpoint) return { dir: 'front', flip: 1, deg };
  if (abs >= 180 - breakpoint) return { dir: 'back', flip: 1, deg };
  if (deg > 0) return { dir: 'side', flip: 1, deg };
  return { dir: 'side', flip: -1, deg };
}

/**
 * createDirectionalRig — 2.5D 빌보드 액터의 다방향 전환 리그 (shader-rnd-demo.html 이식).
 * actor: { uniforms(uMapA/uMapB/uMix), body, mesh, height, aspect, phase, time }
 * textures: { front, side, back } — 같은 텍스처를 넣으면 flip·tilt·바운스·블렌드만 동작한다.
 */
export function createDirectionalRig(opts = {}) {
  const actor = opts.actor;
  const textures = opts.textures || {};
  if (!actor || !actor.uniforms) return null;
  const blendTime = opts.blendTime ?? 0.12;
  const turnTime = opts.turnTime ?? 0.16;
  const leanPerSpeed = opts.leanPerSpeed ?? 0.16;
  const maxLean = opts.maxLean ?? 0.15;
  const breakpoint = opts.breakpoint ?? 45;
  const state = { dir: 'front', prevDir: 'front', flip: 1, flipNow: 1, blend: 1, tilt: 0, angleDeg: 0, moving: false, speed: 0 };
  let turnP = 1, fromFlip = 1, walkPhase = actor.phase || 0;
  const breathPhase = actor.phase || 0;
  const uniforms = actor.uniforms;
  const texOf = (d) => textures[d] || textures.side || textures.front || textures.back;
  function setMap(a, b, mix) {
    if (!uniforms || !uniforms.uMapA) return;
    if (a) uniforms.uMapA.value = a;
    if (b) uniforms.uMapB.value = b;
    if (uniforms.uMix) uniforms.uMix.value = mix;
  }
  setMap(texOf('front'), texOf('front'), 0);
  const rig = {
    actor,
    state,
    reset() {
      state.dir = 'front'; state.prevDir = 'front'; state.flip = 1; state.flipNow = 1; state.blend = 1; state.tilt = 0; state.angleDeg = 0; state.moving = false; state.speed = 0;
      turnP = 1; fromFlip = 1; walkPhase = 0;
      setMap(texOf('front'), texOf('front'), 0);
    },
    /** 월드 XZ 속도(단위/초)로 매 프레임 호출 */
    feed(vx, vz, dt, now = 0) {
      const speed = Math.hypot(vx, vz);
      state.speed = speed;
      state.moving = speed > 0.03;
      const angle = state.moving ? Math.atan2(vx, vz) : (state.angleDeg * Math.PI) / 180;
      if (state.moving) {
        const s = sectorFromAngle(angle, breakpoint);
        state.angleDeg = s.deg;
        if (s.dir !== state.dir) {
          state.prevDir = state.dir; state.dir = s.dir;
          setMap(texOf(state.prevDir), texOf(state.dir), 0);
          state.blend = 0;
        }
        if (s.flip !== state.flip) { fromFlip = state.flip; state.flip = s.flip; turnP = 0; }
      }
      if (state.blend < 1) {
        state.blend = Math.min(1, state.blend + dt / Math.max(1e-4, blendTime));
        const m = state.blend * state.blend * (3 - 2 * state.blend);
        if (uniforms && uniforms.uMix) uniforms.uMix.value = m;
        if (state.blend >= 1) setMap(texOf(state.dir), texOf(state.dir), 0);
      }
      if (turnP < 1) {
        turnP = Math.min(1, turnP + dt / Math.max(1e-4, turnTime));
        const e = turnP * turnP * (3 - 2 * turnP);
        let sx = fromFlip * Math.cos(e * Math.PI);
        if (Math.abs(sx) < 0.08) sx = sx < 0 ? -0.08 : 0.08;
        state.flipNow = sx;
      } else state.flipNow = state.flip;
      const targetTilt = state.moving
        ? Math.max(-maxLean, Math.min(maxLean, -(vx / Math.max(speed, 1e-4)) * Math.min(1, speed) * leanPerSpeed * 2.2))
        : 0;
      const k = Math.min(1, dt * 9);
      state.tilt += (targetTilt - state.tilt) * k;
      if (state.moving) walkPhase += dt * (4.5 + speed * 3.5);
      const bob = state.moving ? Math.abs(Math.sin(walkPhase)) * 0.055 : 0;
      const breath = Math.sin((now || actor.time || 0) * 2.0 + breathPhase) * 0.5 + 0.5;
      const bx = 1 - 0.004 * breath;
      const by = 1 + 0.010 * breath;
      if (actor.body) {
        actor.body.scale.x = state.flipNow * bx;
        actor.body.scale.y = by;
        actor.body.position.y = bob;
        actor.body.rotation.z = state.tilt;
      }
    },
    feedAngle(angleRad, dt, speed = 1, now = 0) {
      rig.feed(Math.sin(angleRad) * speed, Math.cos(angleRad) * speed, dt || 0.016, now);
    },
  };
  return rig;
}

/** 2.5D 스프라이트 액터용 ShaderMaterial 생성(하이트맵 노멀 + 횃불 + 심연 림). */
export function makeActorMaterial(THREE, shared, tex, opts = {}) {
  const w = (tex && tex.image && tex.image.width) || 512;
  const h = (tex && tex.image && tex.image.height) || 512;
  const tint = opts.tint == null ? 0xffffff : opts.tint;
  const c = new THREE.Color(tint);
  const uniforms = {
    uMapA: { value: tex || null }, uMapB: { value: tex || null }, uMix: { value: 0 },
    uTexel: { value: new THREE.Vector2(1 / w, 1 / h) },
    uHeightScale: { value: opts.heightScale ?? 15.0 },
    uNormalClamp: { value: opts.normalClamp ?? 0.5 },
    uAmbient: shared.uAmbient, uTorchWorld: shared.uTorchWorld, uTorchColor: shared.uTorchColor,
    uTorchIntensity: shared.uTorchIntensity, uRimColor: shared.uRimColor, uRimDir: shared.uRimDir,
    uRimPower: { value: opts.rimPower ?? 3.1 },
    uRimIntensity: { value: opts.rimIntensity ?? 0.42 },
    uMoonDir: shared.uMoonDir,
    uSpecPower: { value: opts.specPower ?? 34.0 },
    uSpecStrength: { value: opts.specStrength ?? 1.2 },
    uHitFlash: { value: 0 },
    uTint: { value: new THREE.Vector3(c.r, c.g, c.b) },
    uOpacity: { value: 1 },
    uAlphaTest: { value: opts.alphaTest ?? 0.26 },
    uExposure: shared.uExposure,
    uTime: shared.uTime,
  };
  return new THREE.ShaderMaterial({
    uniforms, vertexShader: ACTOR_VS, fragmentShader: ACTOR_FS,
    transparent: true, depthWrite: true, depthTest: true, side: THREE.DoubleSide,
  });
}

/** 부채꼴 검기 리본 지오메트리. uv.x = 각도(0..1), uv.y = 반지름(0 안쪽..1 바깥). */
export function makeArcGeometry(THREE, { inner = 0.52, outer = 2.74, start = -1.28, end = 0.84, segA = 60, segR = 8 } = {}) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= segR; j++) {
    const rr = inner + (outer - inner) * (j / segR);
    for (let i = 0; i <= segA; i++) {
      const th = start + (end - start) * (i / segA);
      pos.push(Math.cos(th) * rr, Math.sin(th) * rr, 0);
      uv.push(i / segA, j / segR);
    }
  }
  const row = segA + 1;
  for (let j = 0; j < segR; j++) {
    for (let i = 0; i < segA; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** 결정론 시드(mulberry32) — Math.random 금지 환경용. */
export function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
