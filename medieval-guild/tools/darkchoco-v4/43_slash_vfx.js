/* 다크초코 3D 엔진 v4.3 — 고퀄리티 3D 검기 이펙트
   ① Weapon Trail  : 무기 소켓(R_SwordSocket) 칼날 끝·밑 월드 좌표를 과거 N시점에서 샘플 → CatmullRom 스플라인 재샘플 → 끝이 뾰족하게 사라지는 반투명 리본 (커스텀 GLSL: 노이즈 스트리크·화이트코어)
   ② Slash Wave    : 3D 트위스트 초승달 메쉬(72×10) 3겹(외곽 파동·화이트 코어·잔상 에코) + 커스텀 GLSL 애디티브(중심 백열광 → 속성색 → 어두운 심층, 노이즈 디졸브·엠버 엣지·프레넬)
   ③ Hit Sparks    : 궤적을 따라 튀는 발광 스파크 파티클 110개 (elongated sprite, 중력·감쇠·속성색→백열)
   ④ Lightweight Bloom : 장면 → 임계 추출(1/4 해상도) → 가우시안 H/V 블러 2회 → 합성 (모바일은 1/6 해상도·1회 블러)
   전부 저부하: 메쉬 ~2k tris, 셰이더 3종, 블룸은 VFX 활성(공격 순간)에만 가동 */
'use strict';

const VFX = window.__VFX = { CLASS_CFG: {}, viewportH: null };

/* 속성색 (core = 백열 중심, attr = 속성색, deep = 외곽 심층) */
VFX.CLASS_CFG = {
  warrior:  { core: [1.00, 0.97, 0.88], attr: [1.00, 0.36, 0.10], deep: [0.45, 0.040, 0.008], trailCore: [1.00, 0.95, 0.84], trailAttr: [1.00, 0.46, 0.14], intensity: 2.05, scale: 1.00, span: 2.30 },
  archer:   { core: [0.92, 0.99, 1.00], attr: [0.28, 0.72, 1.00], deep: [0.05, 0.15, 0.55], trailCore: [0.90, 0.98, 1.00], trailAttr: [0.42, 0.80, 1.00], intensity: 2.05, scale: 0.96, span: 2.15 },
  mage:     { core: [0.94, 0.92, 1.00], attr: [0.44, 0.46, 1.00], deep: [0.24, 0.08, 0.62], trailCore: [0.92, 0.90, 1.00], trailAttr: [0.55, 0.55, 1.00], intensity: 2.05, scale: 0.96, span: 2.15 },
  assassin: { core: [0.96, 0.88, 1.00], attr: [0.62, 0.24, 1.00], deep: [0.21, 0.03, 0.44], trailCore: [0.93, 0.86, 1.00], trailAttr: [0.70, 0.38, 1.00], intensity: 2.20, scale: 0.80, span: 2.02 }
};

/* ─────────── shared GLSL noise ─────────── */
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
  '}'
].join('\n');

/* ─────────── crescent wave shader ─────────── */
const WAVE_VS = [
  'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
  'void main(){',
  '  vUv = uv;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  vN = normalize(normalMatrix * normal);',
  '  vV = normalize(-mv.xyz);',
  '  gl_Position = projectionMatrix * mv;',
  '}'
].join('\n');

const WAVE_FS = [
  'uniform float uTime, uProgress, uFade, uIntensity, uSeed, uCoreBoost, uEdge, uAlpha;',
  'uniform vec3 uCore, uAttr, uDeep;',
  'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
  VFX_NOISE_GLSL,
  'void main(){',
  '  float u = vUv.x;            // 0 tail → 1 head along arc',
  '  float v = vUv.y;            // 0 inner edge → 1 outer rim',
  '  float ac = (u - 0.5) * 2.0;',
  '  float tipMask = smoothstep(0.0, 0.085, u) * smoothstep(1.0, 0.915, u);',
  '  float arcPow = pow(max(0.0, 1.0 - ac * ac), 0.52);',
  '  float body = smoothstep(0.02, 0.42, v) * smoothstep(1.0, 0.90, v);',
  '  float rim = smoothstep(0.66 - uCoreBoost * 0.16, 0.985, v) * smoothstep(1.0, 0.93, v);',
  '  float streak = 0.62 + 0.38 * vfxFbm(vec2(u * 24.0 + uSeed * 7.0, v * 6.0 - uTime * 2.4));',
  '  float n = vfxFbm(vec2(u * 6.5 + uSeed * 3.1, v * 3.8 + uSeed * 1.7) + vec2(uTime * 0.55, 0.0));',
  '  float n2 = vfxNoise(vec2(u * 30.0, v * 15.0) + vec2(uSeed * 2.0, uTime * 3.0));',
  '  float field = n * 0.76 + n2 * 0.24 + (1.0 - u) * 0.46 - 0.23;',
  '  float cut = uProgress * 1.42 - 0.14;',
  '  float dissolve = smoothstep(cut, cut + 0.10, field);',
  '  float burn = smoothstep(cut - 0.11, cut + 0.005, field) * (1.0 - smoothstep(cut + 0.005, cut + 0.11, field));',
  '  float hotStart = 0.845 - uCoreBoost * 0.075;',
  '  float hotLine = smoothstep(hotStart, 0.995, v) * (0.52 + 0.48 * arcPow);',
  '  vec3 col = mix(uDeep * 0.85, uAttr, smoothstep(0.04, 0.64, v));',
  '  col = mix(col, uAttr, smoothstep(0.42, 0.84, v) * 0.55);',
  '  col = mix(col, uCore, clamp(hotLine * (1.12 + uCoreBoost * 0.52), 0.0, 1.0));',
  '  col += uAttr * burn * 2.0 + uCore * burn * burn * 0.45;',
  '  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.3);',
  '  col += mix(uAttr, uCore, 0.30) * fres * (0.42 + uCoreBoost * 0.25);',
  '  float a = (body * (0.72 - uCoreBoost * 0.58) + rim * (1.38 + uCoreBoost * 0.55)) * tipMask * arcPow * dissolve * streak;',
  '  a += burn * 0.50 * tipMask * arcPow;',
  '  a *= uFade * uAlpha * smoothstep(0.0, 0.07, uProgress);',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(col * uIntensity, clamp(a, 0.0, 1.0));',
  '}'
].join('\n');

/* ─────────── weapon trail shader ─────────── */
const TRAIL_VS = [
  'varying vec2 vUv;',
  'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
].join('\n');
const TRAIL_FS = [
  'uniform float uTime, uFade, uIntensity, uSeed;',
  'uniform vec3 uCore, uAttr;',
  'varying vec2 vUv;',
  VFX_NOISE_GLSL,
  'void main(){',
  '  float s = vUv.x;      // 0 tail → 1 head (current blade)',
  '  float v = vUv.y;      // 0 inner blade root → 1 tip edge',
  '  float edge = smoothstep(0.10, 0.52, v) * smoothstep(1.0, 0.88, v);',
  '  float streak = vfxFbm(vec2(s * 26.0 - uTime * 7.0, v * 4.0 + uSeed));',
  '  float streak2 = vfxNoise(vec2(s * 70.0 - uTime * 12.0, v * 9.0 + uSeed * 2.0));',
  '  float dissolve = smoothstep(0.20, 0.62, streak * 0.75 + streak2 * 0.25 + s * 0.58 - 0.08);',
  '  float headHot = smoothstep(0.82, 1.0, v);',
  '  vec3 col = mix(uAttr, uCore, headHot * 0.95);',
  '  float a = pow(s, 2.75) * edge * (0.35 + 0.85 * dissolve) * uFade;',
  '  float alpha = clamp(a * (0.58 + 0.60 * smoothstep(0.80, 1.0, s)), 0.0, 1.0);',
  '  if (alpha < 0.004) discard;',
  '  gl_FragColor = vec4(col * uIntensity, alpha);',
  '}'
].join('\n');

/* ─────────── spark points shader ─────────── */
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
  '}'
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
  '}'
].join('\n');

/* ─────────── crescent wave geometry (3D twisted, pointed tips) ─────────── */
function vfxCrescentGeometry() {
  const na = 72, nb = 10;
  const span = 2.30, rMid = 0.86, hMax = 0.235, zBulge = 0.17, twist = 0.85;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= na; i++) {
    const u = i / na;
    const a = (u - 0.5) * span;
    const taper = Math.pow(Math.max(0.0, Math.cos((u - 0.5) * Math.PI)), 0.72);
    const h = hMax * taper + 0.004;
    const rIn = rMid - h, rOut = rMid + h;
    const tw = twist * (u - 0.5) * 2.0;
    for (let j = 0; j <= nb; j++) {
      const v = j / nb;
      const r = lerp(rIn, rOut, v);
      const rad = r - rMid;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      const z = zBulge * Math.sin(v * Math.PI) * (0.35 + 0.65 * taper)
              + Math.sin(tw) * rad * 1.15
              + 0.085 * Math.cos((u - 0.5) * Math.PI) * (0.45 + 0.55 * v);
      pos.push(x, y, z);
      uv.push(u, v);
    }
  }
  const st = nb + 1;
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nb; j++) {
      const A = i * st + j, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, B, D, A, D, C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function vfxWaveMaterial(isCore, seed) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uProgress: { value: 0 }, uFade: { value: 1 }, uIntensity: { value: 2.1 }, uSeed: { value: seed },
      uCoreBoost: { value: isCore ? 1.0 : 0.0 }, uEdge: { value: 1.0 }, uAlpha: { value: isCore ? 1.30 : 1.0 },
      uCore: { value: new THREE.Color(1, 0.97, 0.88) }, uAttr: { value: new THREE.Color(1, 0.44, 0.13) }, uDeep: { value: new THREE.Color(0.56, 0.055, 0.012) }
    },
    vertexShader: WAVE_VS, fragmentShader: WAVE_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
  });
  return mat;
}

/* ─────────── weapon axis in socket-local space (from visible weapon meshes) ─────────── */
function vfxIsVisibleUp(o, stop) {
  let n = o;
  while (n && n !== stop) { if (!n.visible) return false; n = n.parent; }
  return true;
}
function vfxWeaponAxis(rig) {
  const sock = rig.nodes['R_SwordSocket'];
  const fb = { tip: new THREE.Vector3(0, -0.95, 0), base: new THREE.Vector3(0, -0.28, 0) };
  if (!sock) return fb;
  sock.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(sock.matrixWorld).invert();
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9, any = false;
  const meshes = [];
  sock.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) meshes.push(o); });
  for (let q = 0; q < meshes.length; q++) {
    const o = meshes[q];
    if (!vfxIsVisibleUp(o, sock)) continue;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    m.multiplyMatrices(inv, o.matrixWorld);
    const bb = o.geometry.boundingBox;
    for (let c = 0; c < 8; c++) {
      v.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z);
      v.applyMatrix4(m);
      if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
    }
    any = true;
  }
  if (!any) return fb;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  const ex = maxX - minX, ey = maxY - minY, ez = maxZ - minZ;
  const p1 = new THREE.Vector3(cx, cy, cz), p2 = new THREE.Vector3(cx, cy, cz);
  if (ey >= ex && ey >= ez) { p1.y = maxY; p2.y = minY; }
  else if (ex >= ey && ex >= ez) { p1.x = maxX; p2.x = minX; }
  else { p1.z = maxZ; p2.z = minZ; }
  const tip = p1.lengthSq() >= p2.lengthSq() ? p1 : p2;
  const base = tip.clone().multiplyScalar(0.20);
  return { tip: tip, base: base };
}

/* ─────────── build VFX group ─────────── */
VFX.makeSlash = function () {
  const group = new THREE.Group();
  group.name = 'VFX_SlashV43';
  group.visible = false;
  const geo = vfxCrescentGeometry();  const waveG = new THREE.Group();
  waveG.name = 'VFX_Wave';
  group.add(waveG);
  const mats = [vfxWaveMaterial(false, 1.7), vfxWaveMaterial(true, 4.3), vfxWaveMaterial(false, 9.1)];
  const wave = new THREE.Mesh(geo, mats[0]); wave.renderOrder = 990; wave.frustumCulled = false;
  const coreWave = new THREE.Mesh(geo, mats[1]); coreWave.renderOrder = 991; coreWave.frustumCulled = false;
  coreWave.scale.set(0.965, 1.0, 1.0); coreWave.position.z = 0.018;
  const ghostWave = new THREE.Mesh(geo, mats[2]); ghostWave.renderOrder = 989; ghostWave.frustumCulled = false;
  ghostWave.scale.set(1.055, 1.04, 1.0); ghostWave.position.z = -0.035;
  waveG.add(ghostWave); waveG.add(wave); waveG.add(coreWave);

  /* weapon trail ribbon (world space) */
  const M = 44;
  const tPos = new Float32Array((M + 1) * 2 * 3);
  const tUv = new Float32Array((M + 1) * 2 * 2);
  const tIdx = [];
  for (let i = 0; i <= M; i++) {
    const s = i / M;
    tUv[i * 4] = s; tUv[i * 4 + 1] = 0;
    tUv[i * 4 + 2] = s; tUv[i * 4 + 3] = 1;
    if (i < M) { const A = i * 2, B = A + 1, C = A + 2, D = A + 3; tIdx.push(A, B, D, A, D, C); }
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
  tGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
  tGeo.setIndex(tIdx);
  const trailMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uIntensity: { value: 1.9 }, uSeed: { value: 2.3 }, uCore: { value: new THREE.Color(1, 0.95, 0.84) }, uAttr: { value: new THREE.Color(1, 0.52, 0.20) } },
    vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
  });
  const trail = new THREE.Mesh(tGeo, trailMat);
  trail.renderOrder = 992; trail.frustumCulled = false; trail.visible = false;
  group.add(trail);

  /* sparks (Points) */
  const SPN = 128;
  const sPos = new Float32Array(SPN * 3), sCol = new Float32Array(SPN * 3), sSize = new Float32Array(SPN), sAlpha = new Float32Array(SPN), sAng = new Float32Array(SPN), sStr = new Float32Array(SPN);
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aAngle', new THREE.BufferAttribute(sAng, 1).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('aStretch', new THREE.BufferAttribute(sStr, 1).setUsage(THREE.DynamicDrawUsage));
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1400 }, uIntensity: { value: 2.2 } },
    vertexShader: SPARK_VS, fragmentShader: SPARK_FS,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const sparks = new THREE.Points(sGeo, sparkMat);
  sparks.renderOrder = 995; sparks.frustumCulled = false; sparks.visible = false;
  group.add(sparks);

  /* deterministic spark params */
  const rnd = rng32(4242);
  const params = [];
  for (let i = 0; i < SPN; i++) {
    const big = i < 16;
    params.push({
      spawnS: 0.06 + rnd() * 0.80,
      aOff: (rnd() - 0.5) * 0.30,
      rFrac: 0.86 + rnd() * 0.28,
      vTan: 0.55 + rnd() * 1.9,
      vRad: (rnd() - 0.35) * 0.95,
      vZ: 0.25 + rnd() * 1.15,
      up: (rnd() - 0.25) * 1.25,
      life: 0.085 + rnd() * 0.155,
      size: (big ? 0.052 : 0.020) + rnd() * (big ? 0.036 : 0.028),
      stretch: 2.0 + rnd() * 2.2,
      hot: 0.35 + rnd() * 0.65,
      ang0: rnd() * TAU
    });
  }
  group.userData = {
    active: false, waveG: waveG, wave: wave, coreWave: coreWave, ghostWave: ghostWave, waveMats: mats,
    trail: trail, trailMat: trailMat, trailM: M,
    sparks: sparks, sparkMat: sparkMat, sparkParams: params, sparkN: SPN
  };
  return group;
};

VFX.hide = function (vfx) {
  if (!vfx) return;
  vfx.visible = false;
  vfx.userData.active = false;
};

/* ─────────── blade tip trajectory → wave plane basis (cached per class+weapon) ─────────── */
function vfxWeaponSig(rig) {
  const sock = rig.nodes['R_SwordSocket'];
  if (!sock) return 'none';
  let sig = '';
  sock.traverse(function (o) {
    if (o.isMesh && o.geometry && vfxIsVisibleUp(o, sock)) {
      const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
      sig += o.name + ':' + (o.geometry.attributes.position ? o.geometry.attributes.position.count : 0) + ':' + bb.max.x.toFixed(2) + ',' + bb.max.y.toFixed(2) + ',' + bb.max.z.toFixed(2) + ';';
    }
  });
  return sig || 'none';
}

function vfxComputeTraj(rig, o, sf, camera) {
  const win = sf.win, dur = o.dur;
  const sock = rig.nodes['R_SwordSocket'];
  const ax = vfxWeaponAxis(rig);
  const NS = 11;
  const P = [];
  for (let i = 0; i < NS; i++) {
    const tt = lerp(win[0], win[1], i / (NS - 1));
    ANIM.apply(rig, 'attack', tt * dur, o.cls);
    sock.updateWorldMatrix(true, false);
    P.push(sock.localToWorld(ax.tip.clone()));
  }
  ANIM.apply(rig, 'attack', o.attackT * dur, o.cls);
  const C = new THREE.Vector3();
  for (let i = 0; i < NS; i++) C.add(P[i]);
  C.multiplyScalar(1 / NS);
  const midP = P[Math.floor(NS / 2)];
  /* plane normal from the sweep chord & mid point */
  const n = new THREE.Vector3().subVectors(P[NS - 1], P[0]).cross(new THREE.Vector3().subVectors(midP, P[0]));
  if (n.lengthSq() < 1e-7) n.copy(camera ? camera.position : new THREE.Vector3(0, 1.2, 4)).sub(C);
  n.normalize();
  if (camera && n.dot(new THREE.Vector3().subVectors(camera.position, C)) < 0) n.negate();
  let e1 = midP.clone().sub(C);
  e1.addScaledVector(n, -e1.dot(n));
  if (e1.lengthSq() < 1e-7) e1.set(1, 0, 0);
  e1.normalize();
  const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
  const angs = [];
  let rSum = 0;
  for (let i = 0; i < NS; i++) {
    const d = P[i].clone().sub(C);
    rSum += d.length();
    angs.push(Math.atan2(d.dot(e2), d.dot(e1)));
  }
  let a0 = angs[0], a1 = angs[NS - 1];
  /* unwrap if crossing ±π */
  if (a1 - a0 > Math.PI) a1 -= TAU; else if (a1 - a0 < -Math.PI) a1 += TAU;
  const sy = (a1 >= a0) ? 1 : -1;
  const rMid = rSum / NS;
  return {
    C: C, n: n, e1: e1, e2: e2, a0: a0, a1: a1, sy: sy, rMid: rMid,
    q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(e1, e2, n)),
    key: (o.cls || '') + '|' + win[0] + '|' + win[1] + '|' + vfxWeaponSig(rig) + '|' + rMid.toFixed(3) + '|' + n.x.toFixed(2) + ',' + n.y.toFixed(2) + ',' + n.z.toFixed(2) + '|' + (camera ? Math.round(camera.position.x) + ',' + Math.round(camera.position.y) + ',' + Math.round(camera.position.z) : '')
  };
}

/* ─────────── per-frame update (deterministic from attackT — no frame history needed) ─────────── */
const _vfxV1 = new THREE.Vector3(), _vfxV2 = new THREE.Vector3(), _vfxV3 = new THREE.Vector3(), _vfxV4 = new THREE.Vector3();
const _vfxE = new THREE.Euler(), _vfxQ = new THREE.Quaternion(), _vfxM4 = new THREE.Matrix4();
const _vfxPtsTip = [], _vfxPtsBase = [], _vfxPtsTraj = [];
VFX.update = function (vfx, o) {
  if (!vfx || !o.rig) return;
  const U = vfx.userData;
  const sf = ANIM.slashFor(o.cls || 'warrior');
  if (!sf) { VFX.hide(vfx); return; }
  const baseCls = ANIM.baseClass(o.cls || 'warrior');
  const cfg = VFX.CLASS_CFG[baseCls] || VFX.CLASS_CFG.warrior;
  const win = sf.win;
  const t = clamp(o.attackT, 0, 1);
  const dur = o.dur || ANIM.durFor(o.cls).attack || 1.0;
  const tailEnd = win[1] + 0.20;
  if (o.playing === false || t < win[0] - 0.001 || t > tailEnd) { VFX.hide(vfx); return; }
  vfx.visible = true; U.active = true;
  const rig = o.rig;
  const sRaw = (t - win[0]) / (win[1] - win[0]);
  const sm = clamp(sRaw, 0, 1);
  const timeSec = t * dur;

  /* blade tip trajectory / wave plane (cached) */
  let traj = U.traj;
  if (!traj || traj.key.indexOf((o.cls || '') + '|' + win[0] + '|' + win[1] + '|' + vfxWeaponSig(rig) + '|') !== 0 || (o.camera && traj.key.indexOf('|' + Math.round(o.camera.position.x) + ',' + Math.round(o.camera.position.y) + ',' + Math.round(o.camera.position.z)) < 0)) {
    traj = U.traj = vfxComputeTraj(rig, { cls: o.cls, attackT: t, dur: dur }, sf, o.camera);
  }
  const spanHalf = 1.15;

  /* ── ① Slash Wave — crescent lying on the real blade sweep arc ── */
  const waveG = U.waveG;
  const sE = easeInOut(clamp(sm * 1.35, 0, 1));
  const headA = lerp(traj.a0, traj.a1, sE);
  const rotZ = headA - traj.sy * spanHalf;
  waveG.position.copy(traj.C);
  _vfxQ.setFromEuler(_vfxE.set(0, 0, rotZ));
  waveG.quaternion.copy(traj.q).multiply(_vfxQ);
  const sc = (traj.rMid / 0.86) * 0.72 * (0.94 + 0.12 * sm);
  waveG.scale.set(sc, sc * traj.sy, sc);
  const waveOn = t <= win[1] + 0.03;
  waveG.visible = waveOn;
  if (waveOn) {
    const prog = clamp((sm - 0.10) / 0.90, 0, 1);
    const fade = smooth(0.0, 0.10, sm) * (1 - smooth(0.80, 1.02, sm));
    const setCols = function (m, coreBias) {
      const u = m.uniforms;
      u.uTime.value = timeSec;
      u.uCore.value.setRGB(cfg.core[0], cfg.core[1], cfg.core[2]);
      u.uAttr.value.setRGB(lerp(cfg.attr[0], cfg.core[0], coreBias * 0.35), lerp(cfg.attr[1], cfg.core[1], coreBias * 0.35), lerp(cfg.attr[2], cfg.core[2], coreBias * 0.35));
      u.uDeep.value.setRGB(cfg.deep[0], cfg.deep[1], cfg.deep[2]);
    };
    // outer flame wave
    const m0 = U.waveMats[0].uniforms;
    setCols(U.waveMats[0], 0);
    m0.uProgress.value = prog; m0.uFade.value = fade; m0.uIntensity.value = cfg.intensity * 0.74;
    // white-hot core wave (leads, thinner, hotter)
    const m1 = U.waveMats[1].uniforms;
    setCols(U.waveMats[1], 1);
    m1.uProgress.value = clamp(prog * 1.10, 0, 1); m1.uFade.value = fade * (0.82 + 0.18 * Math.sin(sm * Math.PI)); m1.uIntensity.value = cfg.intensity * 0.98; m1.uAlpha.value = 1.22;
    // trailing echo ghost (delayed dissolve, dimmer, expanded)
    const m2 = U.waveMats[2].uniforms;
    setCols(U.waveMats[2], 0);
    m2.uProgress.value = clamp((sm - 0.30) / 0.80, 0, 1); m2.uFade.value = fade * 0.36; m2.uIntensity.value = cfg.intensity * 0.34; m2.uAlpha.value = 0.85;
    U.ghostWave.scale.set(1.07 + 0.04 * sm, 1.05 + 0.04 * sm, 1.0);
    U.wave.scale.set(1.0, 1.0, 1.0);
    U.coreWave.scale.set(0.975 - 0.015 * sm, 1.0, 1.0);
  }

  /* ── ② Weapon Trail (spline resampled from sampled past poses) ── */
  const M = U.trailM;
  const histT = 0.088;
  const K = 16;
  _vfxPtsTip.length = 0; _vfxPtsBase.length = 0;
  rig.root.updateMatrixWorld(true);
  const ax = vfxWeaponAxis(rig);
  const sock = rig.nodes['R_SwordSocket'];
  for (let k = K - 1; k >= 0; k--) {
    const tt = clamp(t - (k / (K - 1)) * histT, win[0], t);   /* trail starts exactly at slash start → follows the blade arc */
    ANIM.apply(rig, 'attack', tt * dur, o.cls);
    sock.updateWorldMatrix(true, false);
    _vfxPtsTip.push(sock.localToWorld(ax.tip.clone()));
    _vfxPtsBase.push(sock.localToWorld(ax.base.clone()));
  }
  // restore current pose
  ANIM.apply(rig, 'attack', t * dur, o.cls);
  sock.updateWorldMatrix(true, false);
  const tipCurve = new THREE.CatmullRomCurve3(_vfxPtsTip, false, 'catmullrom', 0.5);
  const baseCurve = new THREE.CatmullRomCurve3(_vfxPtsBase, false, 'catmullrom', 0.5);
  const pAttr = U.trail.geometry.attributes.position;
  const pa = pAttr.array;
  for (let j = 0; j <= M; j++) {
    const s = j / M;
    tipCurve.getPoint(s, _vfxV1);
    baseCurve.getPoint(s, _vfxV2);
    // tapered: tail (s=0) collapses to a point along the tip line, head (s=1) spans the full blade width
    const w = Math.pow(s, 2.15);
    _vfxV3.copy(_vfxV2).lerp(_vfxV1, 1 - w);
    pa[(j * 2) * 3] = _vfxV3.x; pa[(j * 2) * 3 + 1] = _vfxV3.y; pa[(j * 2) * 3 + 2] = _vfxV3.z;
    pa[(j * 2 + 1) * 3] = _vfxV1.x; pa[(j * 2 + 1) * 3 + 1] = _vfxV1.y; pa[(j * 2 + 1) * 3 + 2] = _vfxV1.z;
  }
  pAttr.needsUpdate = true;
  const trailFade = smooth(0.0, 0.07, sRaw) * (1 - smooth(0.90, 1.14, sRaw));
  U.trail.visible = trailFade > 0.01;
  const tu = U.trailMat.uniforms;
  tu.uTime.value = timeSec; tu.uFade.value = trailFade; tu.uIntensity.value = cfg.intensity * 0.86;
  tu.uCore.value.setRGB(cfg.trailCore[0], cfg.trailCore[1], cfg.trailCore[2]);
  tu.uAttr.value.setRGB(cfg.trailAttr[0], cfg.trailAttr[1], cfg.trailAttr[2]);

  /* ── ③ Hit Sparks (analytic, deterministic, on the real crescent plane) ── */
  const SP = U.sparkParams, spN = U.sparkN;
  const spGeo = U.sparks.geometry;
  const aP = spGeo.attributes.position.array, aC = spGeo.attributes.aColor.array, aS = spGeo.attributes.aSize.array, aA = spGeo.attributes.aAlpha.array, aAng = spGeo.attributes.aAngle.array, aStr = spGeo.attributes.aStretch.array;
  let alive = 0;
  for (let i = 0; i < spN; i++) {
    const p = SP[i];
    const spawnT = win[0] + (win[1] - win[0]) * p.spawnS * 0.96;
    const age = t - spawnT;
    if (age < 0 || age >= p.life) { aA[i] = 0; aS[i] = 0; aP[i * 3 + 1] = -50; continue; }
    alive++;
    const smS = clamp((spawnT - win[0]) / (win[1] - win[0]), 0, 1);
    const sES = easeInOut(clamp(smS * 1.35, 0, 1));
    const headS = lerp(traj.a0, traj.a1, sES);
    const a = headS + p.aOff * 0.5 * traj.sy;
    const r = traj.rMid * (0.80 + 0.25 * p.rFrac);
    const ca = Math.cos(a), sa = Math.sin(a);
    // world spawn position in the crescent plane (slightly toward camera side = +n)
    _vfxV1.set(traj.e1.x * ca + traj.e2.x * sa, traj.e1.y * ca + traj.e2.y * sa, traj.e1.z * ca + traj.e2.z * sa);
    const gx = traj.C.x + _vfxV1.x * r + traj.n.x * 0.14, gy = traj.C.y + _vfxV1.y * r + traj.n.y * 0.14, gz = traj.C.z + _vfxV1.z * r + traj.n.z * 0.14;
    // velocity: sweep tangent (sign = traj.sy) + radial + toward camera (+n)
    _vfxV2.set((-traj.e1.x * sa + traj.e2.x * ca) * traj.sy, (-traj.e1.y * sa + traj.e2.y * ca) * traj.sy, (-traj.e1.z * sa + traj.e2.z * ca) * traj.sy);
    const k = age / p.life;
    const damp = 1 - 0.42 * k;
    const spd = Math.max(0.5, traj.rMid);
    const vx = (_vfxV2.x * p.vTan * 1.35 + _vfxV1.x * p.vRad) * spd + traj.n.x * p.vZ * spd + 0;
    const vy = (_vfxV2.y * p.vTan * 1.35 + _vfxV1.y * p.vRad + p.up) * spd + traj.n.y * p.vZ * spd;
    const vz = (_vfxV2.z * p.vTan * 1.35 + _vfxV1.z * p.vRad) * spd + traj.n.z * p.vZ * spd;
    const x = gx + vx * age * damp;
    const y = gy + vy * age * damp - 1.25 * age * age;
    const z = gz + vz * age * damp;
    aP[i * 3] = x; aP[i * 3 + 1] = y; aP[i * 3 + 2] = z;
    aAng[i] = Math.atan2(vy, vx); aStr[i] = p.stretch * (0.85 + 0.35 * (1 - k));
    const fadeK = Math.pow(1 - k, 1.55);
    aA[i] = clamp(fadeK * (0.75 + 0.45 * p.hot), 0, 1.4);
    aS[i] = p.size * spd * (0.60 + 0.80 * (1 - k * 0.5));
    const hot = clamp(0.18 + p.hot * 0.62 * (1 - k * 0.55), 0, 1);
    aC[i * 3] = lerp(cfg.attr[0], cfg.core[0], hot); aC[i * 3 + 1] = lerp(cfg.attr[1], cfg.core[1], hot); aC[i * 3 + 2] = lerp(cfg.attr[2], cfg.core[2], hot);
  }
  spGeo.attributes.position.needsUpdate = true; spGeo.attributes.aColor.needsUpdate = true;
  spGeo.attributes.aSize.needsUpdate = true; spGeo.attributes.aAlpha.needsUpdate = true;
  spGeo.attributes.aAngle.needsUpdate = true; spGeo.attributes.aStretch.needsUpdate = true;
  U.sparks.visible = alive > 0;
  const vh = VFX.viewportH || (document.getElementById('view') && document.getElementById('view').height) || 900;
  const fov = (o.camera && o.camera.fov) ? o.camera.fov : 30;
  U.sparkMat.uniforms.uScale.value = vh / (2 * Math.tan(fov * DEG / 2));
  U.sparkMat.uniforms.uIntensity.value = 2.15;
};

VFX.isActive = function (vfx) { return !!(vfx && vfx.visible && vfx.userData && vfx.userData.active); };

/* ═══════════════════════════════════════════════════════════════════════════
   Lightweight Bloom post-process (no external passes — three r147 core only)
   sceneRT (MSAA, HalfFloat if HDR) → bright extract @1/4 → gaussian H/V ×2 → additive composite
   ═══════════════════════════════════════════════════════════════════════════ */
VFX.Bloom = (function () {
  let fsScene = null, fsCam = null, quad = null, fsGeo = null;
  const RT = { scene: null, bright: null, blurA: null, blurB: null, out: null };
  const sizes = {};
  let hdr = null;

  const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const BRIGHT_FS = [
    'uniform sampler2D tSrc; uniform float uThreshold; uniform float uKnee; varying vec2 vUv;',
    'void main(){',
    '  vec3 c = texture2D(tSrc, vUv).rgb;',
    '  float l = max(c.r, max(c.g, c.b));',
    '  float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);',
    '  soft = soft * soft / (4.0 * uKnee + 1e-4);',
    '  float contrib = max(soft, l - uThreshold) / max(l, 1e-4);',
    '  gl_FragColor = vec4(c * max(contrib, 0.0), 1.0);',
    '}'
  ].join('\n');
  const BLUR_FS = [
    'uniform sampler2D tSrc; uniform vec2 uTexel; uniform vec2 uDir; varying vec2 vUv;',
    'void main(){',
    '  vec2 off = uDir * uTexel;',
    '  vec3 s = texture2D(tSrc, vUv).rgb * 0.227027;',
    '  s += (texture2D(tSrc, vUv + off * 1.384615).rgb + texture2D(tSrc, vUv - off * 1.384615).rgb) * 0.316216;',
    '  s += (texture2D(tSrc, vUv + off * 3.230769).rgb + texture2D(tSrc, vUv - off * 3.230769).rgb) * 0.070270;',
    '  gl_FragColor = vec4(s, 1.0);',
    '}'
  ].join('\n');
  const COMP_FS = [
    'uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uStrength; uniform float uEncode; varying vec2 vUv;',
    'vec3 lin2srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }',
    'void main(){',
    '  vec3 c = texture2D(tScene, vUv).rgb;',
    '  vec3 b = texture2D(tBloom, vUv).rgb;',
    '  c += b * uStrength;',
    '  if (uEncode > 0.5) c = lin2srgb(clamp(c, 0.0, 1.0));',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  let brightMat, blurMat, compMat;

  function init(renderer) {
    if (fsScene) return;
    fsScene = new THREE.Scene();
    fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    fsGeo = new THREE.PlaneGeometry(2, 2);
    brightMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uThreshold: { value: 0.80 }, uKnee: { value: 0.22 } }, vertexShader: QUAD_VS, fragmentShader: BRIGHT_FS, depthTest: false, depthWrite: false });
    blurMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uDir: { value: new THREE.Vector2(1, 0) } }, vertexShader: QUAD_VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false });
    compMat = new THREE.ShaderMaterial({ uniforms: { tScene: { value: null }, tBloom: { value: null }, uStrength: { value: 1.05 }, uEncode: { value: 0 } }, vertexShader: QUAD_VS, fragmentShader: COMP_FS, depthTest: false, depthWrite: false });
    try {
      hdr = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    } catch (e) { hdr = false; }
    if (!hdr) { brightMat.uniforms.uThreshold.value = 0.62; blurMat.uniforms.uTexel.value.set(1, 1); }
  }

  function mkRT(key, w, h, opts) {
    const cur = RT[key];
    if (cur && sizes[key] && sizes[key][0] === w && sizes[key][1] === h && sizes[key][2] === opts.samples && sizes[key][3] === (opts.type || 0)) return cur;
    if (cur) cur.dispose();
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat,
      type: opts.type || (hdr ? THREE.HalfFloatType : THREE.UnsignedByteType),
      stencilBuffer: false, depthBuffer: !!opts.depth
    });
    if (opts.samples && renderer_isWebGL2) rt.samples = opts.samples;
    RT[key] = rt; sizes[key] = [w, h, opts.samples, opts.type || 0];
    return rt;
  }
  let renderer_isWebGL2 = true;

  function pass(renderer, mat, target) {
    if (!quad) { quad = new THREE.Mesh(fsGeo, mat); quad.frustumCulled = false; fsScene.add(quad); }
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, fsCam);
  }

  function render(renderer, scene, camera, dest, w, h, encode) {
    init(renderer);
    renderer_isWebGL2 = !!renderer.capabilities.isWebGL2;
    const div = MOBILE_TIER ? 6 : 4;
    const bw = Math.max(8, Math.round(w / div)), bh = Math.max(8, Math.round(h / div));
    const sceneRT = mkRT('scene', w, h, { depth: true, samples: (renderer_isWebGL2 && !MOBILE_TIER) ? 4 : 0 });
    const brightRT = mkRT('bright', bw, bh, { depth: false, samples: 0 });
    const blurA = mkRT('blurA', bw, bh, { depth: false, samples: 0 });
    const blurB = mkRT('blurB', bw, bh, { depth: false, samples: 0 });
    const prevAutoClear = renderer.autoClear;
    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);
    // bright extract
    brightMat.uniforms.tSrc.value = sceneRT.texture;
    pass(renderer, brightMat, brightRT);
    // blur H → V (×2 for wider soft glow on desktop)
    blurMat.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    blurMat.uniforms.tSrc.value = brightRT.texture; blurMat.uniforms.uDir.value.set(1, 0);
    pass(renderer, blurMat, blurA);
    blurMat.uniforms.tSrc.value = blurA.texture; blurMat.uniforms.uDir.value.set(0, 1);
    pass(renderer, blurMat, blurB);
    if (!MOBILE_TIER) {
      blurMat.uniforms.tSrc.value = blurB.texture; blurMat.uniforms.uDir.value.set(1.6, 0);
      pass(renderer, blurMat, blurA);
      blurMat.uniforms.tSrc.value = blurA.texture; blurMat.uniforms.uDir.value.set(0, 1.6);
      pass(renderer, blurMat, blurB);
    }
    // composite
    compMat.uniforms.tScene.value = sceneRT.texture;
    compMat.uniforms.tBloom.value = blurB.texture;
    compMat.uniforms.uStrength.value = MOBILE_TIER ? 0.85 : 0.95;
    compMat.uniforms.uEncode.value = encode ? 1 : 0;
    pass(renderer, compMat, dest);
    renderer.setRenderTarget(null);
    renderer.autoClear = prevAutoClear;
    return null;
  }

  function renderToScreen(renderer, scene, camera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(2, Math.floor(size.x)), h = Math.max(2, Math.floor(size.y));
    render(renderer, scene, camera, null, w, h, true);
  }
  function renderToRT(renderer, scene, camera, w, h) {
    init(renderer);
    renderer_isWebGL2 = !!renderer.capabilities.isWebGL2;
    /* capture readback needs an 8-bit linear target (readRenderTargetPixels → Uint8Array), like the regular capture path */
    const out = mkRT('out', w, h, { depth: false, samples: 0, type: THREE.UnsignedByteType });
    // reuse render() but it creates its own sceneRT; composite into out
    render(renderer, scene, camera, out, w, h, false);
    return RT.out;
  }
  return { renderToScreen: renderToScreen, renderToRT: renderToRT, get hdr() { return hdr; } };
})();
