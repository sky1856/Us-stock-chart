// vfx_impact_v44.js — 다크초코 3D 엔진 v4.4 「묵직한 타격감」 본편 이식 모듈
// work/ds-v44/44_impact_vfx.js 의 충격파 링 셰이더(백열 코어 링 + 넓은 먼지 압력 링 + burst 2차 파문),
// 섬광 코어, 방사형 스파크·먼지 퍼프 포인트 셰이더를 그대로 옮겨와 풀(pool)로 재사용한다.
//   - 등급(impactTierFor): 기본 공격~운석까지 power 1..3 · 히트스탑 35~55ms · 미세 카메라 쉐이크 · 속성 팔레트
//   - 전부 결정론적(시드 파라미터 + age) — Math.random 없음 · DOM 없음(THREE·parent 주입).
'use strict';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const fract = (x) => x - Math.floor(x);

function rng32(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ─────────── 속성 팔레트 (v4.4 IMPACT.ELEMENTS 이식 + 궁수 verdant 추가) ─────────── */
export const IMPACT_ELEMENTS = Object.freeze({
  flame:  Object.freeze({ ko: '화염', core: [1.00, 0.97, 0.88], attr: [1.00, 0.36, 0.10], deep: [0.45, 0.040, 0.008], dust: [0.54, 0.37, 0.24] }),
  frost:  Object.freeze({ ko: '냉기', core: [0.92, 0.99, 1.00], attr: [0.28, 0.72, 1.00], deep: [0.05, 0.15, 0.55], dust: [0.42, 0.52, 0.62] }),
  arcane: Object.freeze({ ko: '아케인', core: [0.94, 0.92, 1.00], attr: [0.44, 0.46, 1.00], deep: [0.24, 0.08, 0.62], dust: [0.42, 0.40, 0.62] }),
  shadow: Object.freeze({ ko: '암흑', core: [0.96, 0.88, 1.00], attr: [0.62, 0.24, 1.00], deep: [0.21, 0.03, 0.44], dust: [0.36, 0.28, 0.46] }),
  verdant: Object.freeze({ ko: '자연', core: [0.94, 1.00, 0.86], attr: [0.46, 0.86, 0.30], deep: [0.08, 0.34, 0.10], dust: [0.40, 0.46, 0.28] }),
});

export const CLASS_ELEMENT = Object.freeze({ warrior: 'flame', mage: 'arcane', rogue: 'shadow', ranger: 'verdant' });

/* 스킬별 속성 오버라이드(직업 기본색과 다른 연출을 쓰는 스킬) */
export const SOURCE_ELEMENT = Object.freeze({
  charge: 'frost', manashield: 'frost', chain: 'arcane', meteor: 'flame', flamewave: 'flame', evade: 'frost',
});

/* 타격감 등급 — source(스킬 id·'attack') → power(0..3) · hitstopMs(35..55) · shake · radius */
const SOURCE_POWER = Object.freeze({
  attack: 1.0, charge: 1.4, dash: 1.4, shadowdash: 1.4, evade: 1.4,
  whirlwind: 1.7, chain: 1.7, shadowflurry: 1.7,
  smash: 2.0, bladefan: 2.0, multishot: 2.0, flamewave: 2.0,
  pierce_shot: 2.2, meteor: 2.8,
  roar: 0, manashield: 0, mark: 0, hawk_eye: 0, potion_hp: 0, potion_mp: 0, dodge: 0,
});

/**
 * 타격 등급 계산(순수 함수).
 * @param {string} source 스킬 id 또는 'attack'
 * @param {{crit?:boolean, cls?:string}} [o]
 */
export function impactTierFor(source, o = {}) {
  const key = String(source || 'attack');
  let power = Object.prototype.hasOwnProperty.call(SOURCE_POWER, key) ? SOURCE_POWER[key] : 1.2;
  if (o.crit && power > 0) power = Math.min(3, power + 0.5);
  const hitstopMs = power <= 0 ? 0 : Math.round(clamp(35 + 7.5 * Math.max(0, power - 1), 35, 55));
  const radius = clamp(0.95 + 0.42 * power, 0.95, 3.5);
  const shake = power <= 0 ? 0 : Math.round((0.10 + 0.08 * power) * 100) / 100;
  const cls = o.cls || 'warrior';
  let element = SOURCE_ELEMENT[key] || CLASS_ELEMENT[cls] || 'flame';
  if (key === 'attack' && cls === 'mage') element = 'flame'; // 마법사 기본 화염볼
  return { source: key, power, hitstopMs, radius, shake, element, palette: IMPACT_ELEMENTS[element] || IMPACT_ELEMENTS.flame };
}

/* ─────────── GLSL (v4.4 44_impact_vfx / 43_slash_vfx 그대로 이식) ─────────── */
const VFX_NOISE_GLSL = [
  'float vfxHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vfxNoise(vec2 p){',
  '  vec2 i = floor(p), f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  float a = vfxHash(i), b = vfxHash(i + vec2(1.0, 0.0)), c = vfxHash(i + vec2(0.0, 1.0)), d = vfxHash(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
  '}',
  'float vfxFbm(vec2 p){',
  '  float v = 0.0, a = 0.55;',
  '  for (int i = 0; i < 4; i++) { v += a * vfxNoise(p); p = p * 2.07 + vec2(13.1, 7.7); a *= 0.5; }',
  '  return v;',
  '}',
].join('\n');

const IMP_RING_VS = 'varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const IMP_RING_FS = [
  'uniform float uAge, uRadius, uWidth, uAlpha, uIntensity, uSeed, uBreak;',
  'uniform vec3 uCore, uAttr;',
  'varying vec2 vUv;',
  VFX_NOISE_GLSL,
  'void main(){',
  '  vec2 p = (vUv - 0.5) * 2.0;',
  '  float r = length(p);',
  '  float ang = atan(p.y, p.x);',
  '  float n = vfxFbm(vec2(ang * 2.4 + uSeed * 3.1, r * 4.6 - uAge * 2.2));',
  '  float n2 = vfxNoise(vec2(ang * 9.0 - uSeed, r * 11.0 + uAge * 3.0));',
  '  float edge = uRadius;',
  '  float lead = exp(-pow((r - edge) / max(0.006, uWidth), 2.0) * 2.0);',
  '  float inner = (r < edge) ? smoothstep(edge - uWidth * 4.2, edge, r) * 0.42 : 0.0;',
  '  float broke = mix(1.0, 0.42 + 1.05 * n + 0.30 * n2, uBreak);',
  '  float ring = (lead * 1.45 + inner * broke) * mix(1.0, broke, 0.72);',
  '  float mask = smoothstep(1.0, 0.93, r);',
  '  float fade = pow(max(0.0, 1.0 - uAge), 1.55) * smoothstep(0.0, 0.055, uAge);',
  '  float a = ring * mask * fade * uAlpha;',
  '  if (a < 0.003) discard;',
  '  vec3 col = mix(uAttr, uCore, clamp(lead * (1.25 - uAge * 0.85), 0.0, 1.0));',
  '  gl_FragColor = vec4(col * uIntensity, clamp(a, 0.0, 1.0));',
  '}',
].join('\n');

const IMP_DUST_VS = [
  'attribute float aSize, aAlpha;',
  'uniform float uScale;',
  'varying float vAlpha;',
  'void main(){',
  '  vAlpha = aAlpha;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  gl_PointSize = aSize * uScale / max(0.12, -mv.z);',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');
const IMP_DUST_FS = [
  'uniform float uIntensity; uniform vec3 uColor;',
  'varying float vAlpha;',
  VFX_NOISE_GLSL,
  'void main(){',
  '  vec2 q = (gl_PointCoord - 0.5) * 2.0;',
  '  float d = length(q);',
  '  float soft = smoothstep(1.0, 0.12, d);',
  '  float grain = 0.55 + 0.75 * vfxNoise(gl_PointCoord * 3.4 + vAlpha * 7.0);',
  '  float a = soft * soft * grain * vAlpha;',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(uColor * uIntensity, clamp(a, 0.0, 0.85));',
  '}',
].join('\n');

const SPARK_VS = [
  'attribute float aSize, aAlpha, aAngle, aStretch;',
  'attribute vec3 aColor;',
  'uniform float uScale;',
  'varying float vAlpha; varying vec3 vColor; varying float vAngle; varying float vStretch;',
  'void main(){',
  '  vAlpha = aAlpha; vColor = aColor; vAngle = aAngle; vStretch = aStretch;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  gl_PointSize = aSize * uScale / max(0.12, -mv.z);',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');
const SPARK_FS = [
  'uniform float uIntensity;',
  'varying float vAlpha; varying vec3 vColor; varying float vAngle; varying float vStretch;',
  'void main(){',
  '  vec2 p = (gl_PointCoord - 0.5) * 2.0;',
  '  float ca = cos(vAngle), sa = sin(vAngle);',
  '  vec2 q = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);',
  '  q.y /= vStretch;',
  '  float d = length(q);',
  '  float core = smoothstep(1.0, 0.0, d);',
  '  float hot = pow(core, 9.0) * 1.5 + pow(core, 20.0) * 1.8 + pow(core, 2.6) * 0.22;',
  '  float a = clamp(hot * vAlpha, 0.0, 1.0);',
  '  if (a < 0.004) discard;',
  '  vec3 col = mix(vColor, vec3(1.0, 0.98, 0.94), pow(core, 6.0) * 0.9);',
  '  gl_FragColor = vec4(col * uIntensity, a);',
  '}',
].join('\n');

function makeRingMat(THREE) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAge: { value: 0 }, uRadius: { value: 0.2 }, uWidth: { value: 0.04 }, uAlpha: { value: 1 }, uIntensity: { value: 2.0 },
      uSeed: { value: 1.7 }, uBreak: { value: 1 },
      uCore: { value: new THREE.Color(1, 0.95, 0.85) }, uAttr: { value: new THREE.Color(1, 0.42, 0.12) },
    },
    vertexShader: IMP_RING_VS, fragmentShader: IMP_RING_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}
function makeDustMat(THREE) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 900 }, uIntensity: { value: 0.55 }, uColor: { value: new THREE.Color(0.48, 0.40, 0.33) } },
    vertexShader: IMP_DUST_VS, fragmentShader: IMP_DUST_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending, toneMapped: false,
  });
}

/**
 * 풀링 임팩트 VFX 생성.
 * @param {object} THREE three 모듈
 * @param {object} parent fxRoot 등 THREE.Group
 * @param {{pool?:number, mobile?:boolean, pointScale?:number}} [opts]
 */
export function createImpactVfx(THREE, parent, opts = {}) {
  const POOL = Math.max(2, opts.pool || 6);
  const MOBILE = !!opts.mobile;
  const SPN = MOBILE ? 72 : 128;
  const DN = MOBILE ? 36 : 64;
  const view = { pointScale: opts.pointScale || 900 };
  const slots = [];

  const ringGeo = new THREE.PlaneGeometry(2, 2); ringGeo.rotateX(-Math.PI / 2);
  const flashGeo = new THREE.SphereGeometry(0.5, 14, 9);
  // 슬롯마다 별도 지오메트리를 써서 attribute 갱신이 서로 겹치지 않게 한다(슬롯 6개 고정이라 부담 없음).
  let seedSeq = 0;

  function makeSlot() {
    const group = new THREE.Group();
    group.name = 'VFX_ImpactV44';
    group.visible = false;
    group.renderOrder = 0;

    const ringCore = new THREE.Mesh(ringGeo, makeRingMat(THREE)); ringCore.name = 'Impact_RingCore'; ringCore.renderOrder = 993; ringCore.frustumCulled = false;
    const ringDust = new THREE.Mesh(ringGeo, makeRingMat(THREE)); ringDust.name = 'Impact_RingDust'; ringDust.renderOrder = 992; ringDust.frustumCulled = false;
    const ringFar = new THREE.Mesh(ringGeo, makeRingMat(THREE)); ringFar.name = 'Impact_RingSecond'; ringFar.renderOrder = 991; ringFar.frustumCulled = false;
    group.add(ringDust); group.add(ringFar); group.add(ringCore);

    const flashMat = new THREE.MeshBasicMaterial({ color: 0xfff2dc, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const flash = new THREE.Mesh(flashGeo, flashMat); flash.name = 'Impact_FlashCore'; flash.renderOrder = 996; flash.frustumCulled = false;
    group.add(flash);

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPN * 3), 3).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(SPN * 3), 3).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(SPN), 1).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(SPN), 1).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aAngle', new THREE.BufferAttribute(new Float32Array(SPN), 1).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aStretch', new THREE.BufferAttribute(new Float32Array(SPN), 1).setUsage(THREE.DynamicDrawUsage));
    const sparkMat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: view.pointScale }, uIntensity: { value: 2.4 } },
      vertexShader: SPARK_VS, fragmentShader: SPARK_FS,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const sparks = new THREE.Points(sGeo, sparkMat); sparks.name = 'Impact_Sparks'; sparks.renderOrder = 995; sparks.frustumCulled = false;
    group.add(sparks);

    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 3), 3).setUsage(THREE.DynamicDrawUsage));
    dGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(DN), 1).setUsage(THREE.DynamicDrawUsage));
    dGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(DN), 1).setUsage(THREE.DynamicDrawUsage));
    const dustMat = makeDustMat(THREE);
    const dust = new THREE.Points(dGeo, dustMat); dust.name = 'Impact_Dust'; dust.renderOrder = 990; dust.frustumCulled = false;
    group.add(dust);

    const rnd = rng32(9311 + (seedSeq += 7) * 101);
    const sp = [];
    for (let i = 0; i < SPN; i++) {
      sp.push({
        ang: rnd() * TAU, v0: 2.2 + rnd() * rnd() * 7.6, vy: 0.9 + rnd() * 4.4, life: 0.20 + rnd() * 0.34,
        size: 0.020 + rnd() * 0.052, stretch: 1.8 + rnd() * 2.6, hot: 0.30 + rnd() * 0.70, delay: rnd() * 0.045, r0: 0.08 + rnd() * 0.30,
      });
    }
    const dp = [];
    for (let i = 0; i < DN; i++) {
      dp.push({
        ang: rnd() * TAU, v0: 0.7 + rnd() * 2.3, vy: 0.25 + rnd() * 0.95, life: 0.48 + rnd() * 0.50,
        size: 0.16 + rnd() * 0.34, delay: rnd() * 0.04, r0: 0.10 + rnd() * 0.32, rise: 0.5 + rnd() * 0.8,
      });
    }
    parent.add(group);
    return {
      group, ringCore, ringDust, ringFar, flash, flashMat, sparks, sparkMat, sparkParams: sp, sparkN: SPN,
      dust, dustMat, dustParams: dp, dustN: DN, ageMax: 0.8,
      active: false, st: null,
    };
  }
  for (let i = 0; i < POOL; i++) slots.push(makeSlot());

  function acquire() {
    for (let i = 0; i < POOL; i++) if (!slots[i].active) return slots[i];
    // 모두 사용 중이면 가장 오래된 슬롯을 재사용
    let oldest = slots[0], best = -1;
    for (const s of slots) {
      const k = s.st ? s.st.age / Math.max(0.05, s.ageMax) : 0;
      if (k > best) { best = k; oldest = s; }
    }
    return oldest;
  }

  function hide(s) { s.active = false; s.group.visible = false; }

  /* 한 슬롯을 현재 age 로 갱신 (v4.4 IMPACT.updateImpact 이식) */
  function applySlot(s, o) {
    const age = o.age;
    const power = o.power;
    const pal = o.palette || IMPACT_ELEMENTS.flame;
    const radius = o.radius;
    const strength = o.strength;
    const seed = o.seed;
    const lifeCore = 0.40 + 0.075 * power;
    const lifeDust = lifeCore * 1.38;
    const ageMax = Math.max(lifeDust, 0.62 + 0.16 * power);
    s.ageMax = ageMax;
    if (age < 0 || age > ageMax) { hide(s); return false; }
    s.group.visible = true; s.active = true;

    /* ① 메인 백열 충격파 링 */
    {
      const u = s.ringCore.material.uniforms;
      const a = clamp(age / lifeCore, 0, 1);
      u.uAge.value = a;
      u.uRadius.value = 0.14 + 0.82 * easeOutCubic(a);
      u.uWidth.value = 0.030 + 0.020 / power + 0.012 * (1 - a);
      u.uAlpha.value = 0.95 * strength;
      u.uIntensity.value = 1.75 * (0.75 + 0.35 * power * 0.33);
      u.uBreak.value = 0.30;
      u.uSeed.value = seed;
      u.uCore.value.setRGB(pal.core[0], pal.core[1], pal.core[2]);
      u.uAttr.value.setRGB(pal.attr[0], pal.attr[1], pal.attr[2]);
      s.ringCore.scale.setScalar(radius * 1.08);
      s.ringCore.visible = a < 1;
    }
    /* ② 넓은 먼지 압력 링 (느리게, 갈색 톤, 부서지는 노이즈) */
    {
      const u = s.ringDust.material.uniforms;
      const a = clamp(age / lifeDust, 0, 1);
      u.uAge.value = a;
      u.uRadius.value = 0.10 + 0.88 * easeOutCubic(a);
      u.uWidth.value = 0.085 + 0.030 / power;
      u.uAlpha.value = 0.36 * strength * (0.65 + 0.35 * power * 0.33);
      u.uIntensity.value = 0.78;
      u.uBreak.value = 1.0;
      u.uSeed.value = seed + 1.37;
      u.uCore.value.setRGB(pal.dust[0] * 1.5, pal.dust[1] * 1.5, pal.dust[2] * 1.5);
      u.uAttr.value.setRGB(pal.dust[0], pal.dust[1], pal.dust[2]);
      s.ringDust.scale.setScalar(radius * 1.28);
      s.ringDust.visible = a < 1;
    }
    /* ③ 2차 파문 (burst 등급만) */
    {
      const u = s.ringFar.material.uniforms;
      const show = power >= 2.5;
      const delay = 0.055;
      const life2 = lifeCore * 1.15;
      const aa = (age - delay) / life2;
      s.ringFar.visible = show && aa > 0 && aa < 1;
      if (s.ringFar.visible) {
        u.uAge.value = aa;
        u.uRadius.value = 0.16 + 0.80 * easeOutCubic(aa);
        u.uWidth.value = 0.028;
        u.uAlpha.value = 0.62 * strength;
        u.uIntensity.value = 1.45;
        u.uBreak.value = 0.45;
        u.uSeed.value = seed + 4.1;
        u.uCore.value.setRGB(pal.core[0], pal.core[1], pal.core[2]);
        u.uAttr.value.setRGB(pal.attr[0], pal.attr[1], pal.attr[2]);
        s.ringFar.scale.setScalar(radius * 0.96);
      }
    }
    /* ④ 섬광 코어 */
    {
      const k = clamp(age / 0.11, 0, 1);
      const sc = (0.16 + 0.085 * power) * (0.3 + 0.9 * easeOutCubic(k));
      s.flash.visible = k < 1;
      s.flash.scale.set(sc, sc * 0.72, sc);
      s.flash.position.y = 0.50 + 0.08 * power;
      s.flashMat.opacity = Math.pow(1 - k, 1.8) * 0.75 * strength;
      s.flashMat.color.setRGB(pal.core[0], pal.core[1], pal.core[2]);
    }
    /* ⑤ 방사형 스파크 */
    {
      const g = s.sparks.geometry;
      const aP = g.attributes.position.array, aC = g.attributes.aColor.array, aS = g.attributes.aSize.array, aA = g.attributes.aAlpha.array, aAng = g.attributes.aAngle.array, aStr = g.attributes.aStretch.array;
      let alive = 0;
      const cnt = Math.min(s.sparkN, Math.round(s.sparkN * (0.42 + 0.22 * power) * (o.sparkScale === undefined ? 1 : o.sparkScale)));
      const dragK = 4.6;
      for (let i = 0; i < s.sparkN; i++) {
        if (i >= cnt) { aA[i] = 0; aS[i] = 0; aP[i * 3 + 1] = -50; continue; }
        const p = s.sparkParams[i];
        const t = age - p.delay;
        if (t < 0 || t >= p.life) { aA[i] = 0; aS[i] = 0; aP[i * 3 + 1] = -50; continue; }
        alive++;
        const k = t / p.life;
        const spd = p.v0 * (0.55 + 0.22 * power);
        const r = p.r0 * (0.5 + 0.35 * power) + spd * (1 - Math.exp(-dragK * t)) / dragK;
        const ca = Math.cos(p.ang), sa = Math.sin(p.ang);
        const y = 0.04 + Math.max(0, (p.vy * (0.6 + 0.25 * power)) * t - 4.9 * t * t);
        aP[i * 3] = ca * r; aP[i * 3 + 1] = y; aP[i * 3 + 2] = sa * r;
        aAng[i] = Math.atan2(p.vy, spd);
        aStr[i] = p.stretch * (0.85 + 0.4 * (1 - k));
        aA[i] = clamp(Math.pow(1 - k, 1.5) * (0.80 + 0.50 * p.hot), 0, 1.5) * strength;
        aS[i] = p.size * (0.75 + 0.35 * power * 0.5) * (0.72 + 0.55 * (1 - k));
        const hot = clamp(0.25 + p.hot * 0.70 * (1 - k * 0.6), 0, 1);
        aC[i * 3] = lerp(pal.attr[0], pal.core[0], hot); aC[i * 3 + 1] = lerp(pal.attr[1], pal.core[1], hot); aC[i * 3 + 2] = lerp(pal.attr[2], pal.core[2], hot);
      }
      g.attributes.position.needsUpdate = true; g.attributes.aColor.needsUpdate = true; g.attributes.aSize.needsUpdate = true;
      g.attributes.aAlpha.needsUpdate = true; g.attributes.aAngle.needsUpdate = true; g.attributes.aStretch.needsUpdate = true;
      s.sparks.visible = alive > 0;
      s.sparkMat.uniforms.uScale.value = view.pointScale;
      s.sparkMat.uniforms.uIntensity.value = 2.1;
    }
    /* ⑥ 먼지 퍼프 */
    {
      const g = s.dust.geometry;
      const aP = g.attributes.position.array, aS = g.attributes.aSize.array, aA = g.attributes.aAlpha.array;
      let alive = 0;
      const cnt = Math.min(s.dustN, Math.round(s.dustN * (0.55 + 0.16 * power) * (o.sparkScale === undefined ? 1 : o.sparkScale)));
      for (let i = 0; i < s.dustN; i++) {
        if (i >= cnt) { aA[i] = 0; aS[i] = 0; aP[i * 3 + 1] = -50; continue; }
        const p = s.dustParams[i];
        const t = age - p.delay;
        if (t < 0 || t >= p.life) { aA[i] = 0; aS[i] = 0; aP[i * 3 + 1] = -50; continue; }
        alive++;
        const k = t / p.life;
        const spd = p.v0 * (0.55 + 0.18 * power);
        const r = p.r0 + spd * (1 - Math.exp(-3.4 * t)) / 3.4;
        const ca = Math.cos(p.ang), sa = Math.sin(p.ang);
        aP[i * 3] = ca * r; aP[i * 3 + 1] = 0.05 + p.vy * 0.6 * t + p.rise * 0.12 * t; aP[i * 3 + 2] = sa * r;
        aS[i] = p.size * (0.55 + 0.5 * k) * (0.8 + 0.28 * power * 0.5);
        aA[i] = clamp(Math.pow(1 - k, 1.25) * (0.34 + 0.10 * power * 0.33) * (0.6 + 0.4 * Math.sin(Math.min(1, t / 0.06) * Math.PI * 0.5)), 0, 1) * strength;
      }
      g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true;
      s.dust.visible = alive > 0;
      s.dustMat.uniforms.uScale.value = view.pointScale;
      s.dustMat.uniforms.uColor.value.setRGB(pal.dust[0], pal.dust[1], pal.dust[2]);
      s.dustMat.uniforms.uIntensity.value = 0.62;
    }
    return true;
  }

  const api = {
    /** 타격 임팩트 발사. o = { x, z, power, radius?, element?, strength?, crit?, source? } */
    spawn(o) {
      const power = clamp(o && o.power != null ? o.power : 1.5, 0.6, 3);
      const pal = (o && o.palette) || IMPACT_ELEMENTS[o && o.element] || IMPACT_ELEMENTS.flame;
      const radius = (o && o.radius) || clamp(0.95 + 0.42 * power, 0.95, 3.5);
      const st = {
        age: 0, power, radius, palette: pal,
        strength: o && o.strength != null ? o.strength : 1,
        seed: 1.7 + ((++seedSeq) % 17) * 0.37,
        sparkScale: MOBILE ? 0.55 : 1,
      };
      const s = acquire();
      s.st = st;
      s.group.position.set(o.x || 0, 0.03, o.z || 0);
      applySlot(s, st);
      return true;
    },
    update(dt) {
      for (let i = 0; i < POOL; i++) {
        const s = slots[i];
        if (!s.active || !s.st) continue;
        s.st.age += dt;
        applySlot(s, s.st);
      }
    },
    /** 포인트 스프라이트 픽셀 스케일 — 실제 드로잉 버퍼 높이와 카메라 fov(도)로 계산. */
    setViewScale(drawingBufferHeight, fovDeg) {
      const h = Math.max(1, drawingBufferHeight || 900);
      const f = Math.max(10, fovDeg || 40);
      view.pointScale = h / (2 * Math.tan(f * DEG / 2));
    },
    activeCount() { let n = 0; for (const s of slots) if (s.active) n++; return n; },
    poolSize() { return POOL; },
    /** 풀(슬롯·지오메트리·재질)은 그대로 두고 활성 슬롯만 끈다 — 층·필드 전환/재입장 시 이전 맵 충격파 잔상 제거. */
    reset() {
      let cleared = 0;
      for (const s of slots) {
        if (s.active) cleared++;
        s.st = null;
        hide(s);
        s.ringCore.visible = false; s.ringDust.visible = false; s.ringFar.visible = false;
        s.flash.visible = false; s.sparks.visible = false; s.dust.visible = false;
      }
      return cleared;
    },
    /** @deprecated reset() 별칭 */
    clearActive() { return api.reset(); },
    dispose() {
      for (const s of slots) {
        if (s.group.parent) s.group.parent.remove(s.group);
        s.ringCore.material.dispose(); s.ringDust.material.dispose(); s.ringFar.material.dispose();
        s.sparkMat.dispose(); s.dustMat.dispose(); s.flashMat.dispose();
        s.sparks.geometry.dispose(); s.dust.geometry.dispose();
        s.active = false; s.group.visible = false;
      }
      ringGeo.dispose(); flashGeo.dispose();
    },
  };
  return api;
}

export default createImpactVfx;
