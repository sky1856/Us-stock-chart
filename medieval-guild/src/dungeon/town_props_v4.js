// town_props_v4.js — 《다크 솔트》 마을 v4.1 건물·소품 PBR 리모델링 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// ① createForgeProps  — 대장간: 모루·불꽃 화덕·망치·무기 거치대·담금통·석탄 더미
// ② createTavernProps — 선술집: 오크통·나무 식탁/맥주잔·흔들리는 간판·랜턴
// ③ createGateProps   — 성문/광장: 펄럭이는 길드 깃발·고딕 석조 기둥(아치)·실시간 횃불 불꽃 파티클
// 전부 v4 스타일 절차 PBR(Albedo/Normal/ORM, town_core_v4.js) 사용.
// 편입: `import { createForgeProps } from './town_props_v4.js';`
//   const forge = createForgeProps(); group.add(forge.group);
//   매 프레임 forge.update(t, dt);  정리 forge.dispose();
// 규칙: Math.random 금지 · 전역 상태 없음 · 라이트는 핸들 내부(handle.lights)에만 존재.
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import {
  TAU, clamp, lerp, smooth, pulse, rng32, hash2, PartAssembler,
  G_loft, G_lathe, G_patch, G_sheet, G_band, G_extrude, G_roundBox, G_frame, G_tube, G_taper,
  G_sphere, G_torus, G_ico, G_plane, G_disc, G_box, G_cyl, place, mirrorGeoX, mergeGeos, geoStats, triStats,
  getTownMaterial, radialGlowCanvas, softSparkCanvas, smokePuffCanvas, flameCardCanvas, canvasTexture, ownedCanvasTexture, disposeObject
} from './town_core_v4.js';

/* ─────────── shared prop material set (cached variants from core) ─────────── */
let _propMats = null;
function propMats() {
  if (_propMats) return _propMats;
  const m = {
    ashlar: getTownMaterial('ashlar', { name: 'prop', env: 0.30, ns: 1.15 }),
    ashlarDark: getTownMaterial('ashlar', { name: 'propDark', env: 0.22, ns: 1.1, color: 0x7e8390 }),
    iron: getTownMaterial('iron', { name: 'prop', env: 0.85, ns: 1.1 }),
    ironDark: getTownMaterial('iron', { name: 'propDark', env: 0.55, ns: 1.0, color: 0x70747e }),
    steel: getTownMaterial('iron', { name: 'propSteel', env: 1.15, ns: 0.75, color: 0xc8d0dc }),
    brass: getTownMaterial('brass', { name: 'prop', env: 1.15, ns: 1.0 }),
    oak: getTownMaterial('oak', { name: 'prop', env: 0.26, ns: 1.0 }),
    oakDark: getTownMaterial('oak', { name: 'propDark', env: 0.2, ns: 1.0, color: 0x8c7c6e }),
    leather: getTownMaterial('leather', { name: 'prop', env: 0.28, ns: 1.0 }),
    rune: getTownMaterial('rune', { name: 'prop', env: 0.5, emissiveBoost: 1.9 }),
    linen: getTownMaterial('linen', { name: 'prop', env: 0.16, ns: 1.0 }),
    signboard: getTownMaterial('signboard', { name: 'prop', env: 0.3, ns: 1.0 })
  };
  _propMats = m;
  return m;
}

/* ─────────── fx textures / materials ─────────── */
const _fx = {};
function fxTex(kind) {
  if (_fx[kind]) return _fx[kind];
  let c;
  if (kind === 'glow') c = radialGlowCanvas(128);
  else if (kind === 'spark') c = softSparkCanvas(64);
  else if (kind === 'smoke') c = smokePuffCanvas(128, 91);
  else c = flameCardCanvas();
  _fx[kind] = canvasTexture(c);
  return _fx[kind];
}
function glowSpriteMat(color, opacity, kind) {
  return new THREE.SpriteMaterial({ map: fxTex(kind || 'glow'), color: color === undefined ? 0xffffff : color, transparent: true, opacity: opacity === undefined ? 0.8 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}
function flameCardMat(color, opacity) {
  const m = new THREE.MeshBasicMaterial({ map: fxTex('flame'), color: color === undefined ? 0xffc070 : color, transparent: true, opacity: opacity === undefined ? 0.95 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  m.userData.ownMaterial = true;
  return m;
}

/* gothic pointed arch (equilateral-ish): arc radius = 0.86 w → rise = 0.781 w */
function archOutline(w, spring, n) {
  n = n || 8;
  const half = w / 2, rad = w * 0.86, cx = half - rad;
  const aTop = Math.acos((0 - cx) / rad);
  const pts = [[half, 0], [half, spring]];
  for (let i = 1; i <= n; i++) { const a = lerp(0, aTop, i / n); pts.push([cx + Math.cos(a) * rad, spring + Math.sin(a) * rad]); }
  for (let i = n - 1; i >= 0; i--) { const a = lerp(0, aTop, i / n); pts.push([-(cx + Math.cos(a) * rad), spring + Math.sin(a) * rad]); }
  pts.push([-half, spring], [-half, 0]);
  return pts;
}
function archRise(w) { return w * 0.781; }
function archRingGeo(wO, wI, spring, depth, opt) {
  opt = opt || {};
  const g = G_extrude(archOutline(wO, spring, 8), Object.assign({ depth: depth, tile: opt.tile || 1.6, bevelS: 0.014, bevelT: 0.014, holes: [archOutline(wI, spring, 7)] }, opt));
  return g;
}

/* box with 0..1 UV on ±Z faces (signs) */
function uvBoxFace(geo, w, h) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(n.getZ(i)) > 0.6) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    else uv.setXY(i, 0.02, 0.02);
  }
  return geo;
}
function swapUV(g) {
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v, u); }
  return g;
}

/* ─────────── GPU point-sprite particles (embers / sparks) ─────────── */
function makeParticles(opts) {
  const N = opts.count;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N);
  const P = [];
  for (let i = 0; i < N; i++) P.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, sz: 0.1, r: 1, g: 0.6, b: 0.2, seed: i * 1.37 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: fxTex('spark') } },
    vertexShader: [
      'attribute float aSize; attribute float aAlpha; attribute vec3 aColor;',
      'varying float vAlpha; varying vec3 vColor;',
      'void main(){ vColor = aColor; vAlpha = aAlpha;',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  gl_PointSize = aSize * (' + (opts.sizeScale || 260).toFixed(1) + ' / max(0.1, -mv.z));',
      '  gl_Position = projectionMatrix * mv; }'
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uMap; varying float vAlpha; varying vec3 vColor;',
      'void main(){ vec4 t = texture2D(uMap, gl_PointCoord);',
      '  if (t.a < 0.01) discard;',
      '  gl_FragColor = vec4(vColor * t.rgb * t.a * vAlpha, t.a * vAlpha); }'
    ].join('\n'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  mat.userData.ownMaterial = true;
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.name = opts.name || 'Particles';
  const live = { t: 0 };
  function update(t, dt) {
    live.t = t;
    dt = Math.min(dt || 0.016, 0.05);
    for (let i = 0; i < N; i++) {
      const p = P[i];
      p.life -= dt;
      if (p.life <= 0) { opts.spawn(p, i, (t || 0)); }
      if (opts.step) opts.step(p, dt, t);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      const f = clamp(p.life / p.max, 0, 1);
      alpha[i] = opts.fade ? opts.fade(f, p, t) : Math.sin(Math.min(1, f) * Math.PI) * 0.75 + 0.25 * f;
      col[i * 3] = p.r; col[i * 3 + 1] = p.g; col[i * 3 + 2] = p.b;
      size[i] = p.sz * (opts.sizeFn ? opts.sizeFn(f, p, t) : 1);
    }
    geo.needsUpdate = false;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }
  // pre-warm: distribute particles across their lifetimes (deterministic spread by index)
  for (let i = 0; i < N; i++) {
    const p = P[i];
    opts.spawn(p, i, 0);
    const steps = Math.floor(((i + 0.37) / N) * p.max * 30);
    for (let s = 0; s < steps && p.life > 0; s++) { if (opts.step) opts.step(p, 1 / 30, 0); p.life -= 1 / 30; }
    if (p.life <= 0) opts.spawn(p, i, 0);
  }
  update(0, 1 / 60);
  return { points, update, particles: P, geometry: geo, material: mat };
}

/* ─────────── 절차형 3D 굴뚝 연기 플룸 (stateless · 결정론적) ───────────
   옅은 회청색 연기 퍼프가 바람을 타고 천천히 상승·확산하며 사라진다.
   opts: { origin:[x,y,z], count, period, wind:[x,y,z], rise, size0, size1, alpha, color:[r,g,b], seed, sizeScale, name } */
function makeSmokePlume(opts) {
  const N = opts.count || 34;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N);
  const rnd = rng32(opts.seed || 4321);
  const md = [];
  for (let i = 0; i < N; i++) md.push({ ph: (i + rnd() * 0.9) / N, ox: (rnd() - 0.5), oz: (rnd() - 0.5), sz: 0.72 + rnd() * 0.58, sw: rnd() * TAU, sr: 0.18 + rnd() * 0.42, sd: 0.55 + rnd() * 0.65, drift: rnd() });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: fxTex('smoke') } },
    vertexShader: [
      'attribute float aSize; attribute float aAlpha; attribute vec3 aColor;',
      'varying float vAlpha; varying vec3 vColor;',
      'void main(){ vColor = aColor; vAlpha = aAlpha;',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  gl_PointSize = aSize * (' + (opts.sizeScale || 300).toFixed(1) + ' / max(0.1, -mv.z));',
      '  gl_Position = projectionMatrix * mv; }'
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uMap; varying float vAlpha; varying vec3 vColor;',
      'void main(){ vec4 t = texture2D(uMap, gl_PointCoord); if (t.a < 0.008) discard;',
      '  gl_FragColor = vec4(vColor, t.a * vAlpha); }'
    ].join('\n'),
    transparent: true, depthWrite: false, blending: THREE.NormalBlending
  });
  mat.userData.ownMaterial = true;
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.name = opts.name || 'SmokePlume'; points.renderOrder = 14;
  const o = opts.origin || [0, 0, 0];
  const wind = opts.wind || [0.8, 0, 0.3];
  const period = opts.period || 6.5, rise = opts.rise === undefined ? 3.4 : opts.rise;
  const size0 = opts.size0 === undefined ? 0.34 : opts.size0, size1 = opts.size1 === undefined ? 2.3 : opts.size1;
  const baseAlpha = opts.alpha === undefined ? 0.42 : opts.alpha;
  const c0 = opts.color || [0.62, 0.66, 0.74];
  const state = { night: 1 };
  function update(t) {
    const nf = state.night;
    const bright = 0.52 + 0.48 * nf;
    for (let i = 0; i < N; i++) {
      const d = md[i];
      const cyc = ((t / period + d.ph) % 1 + 1) % 1;
      const w = Math.pow(cyc, 1.18);
      const wob = Math.sin(cyc * 6.5 + d.sw + t * 0.35) * d.sr * (0.35 + cyc);
      pos[i * 3] = o[0] + d.ox * (0.16 + 0.55 * cyc) + wind[0] * w + wob;
      pos[i * 3 + 1] = o[1] + rise * (1 - (1 - cyc) * (1 - cyc)) + 0.12 * Math.sin(cyc * 5 + d.sw * 2);
      pos[i * 3 + 2] = o[2] + d.oz * (0.16 + 0.55 * cyc) + wind[2] * w + wob * 0.6;
      const grow = size0 + (size1 - size0) * Math.pow(cyc, 0.82);
      size[i] = grow * d.sz * (1 + 0.06 * Math.sin(t * 0.8 + d.sw));
      const fadeIn = smooth(0.0, 0.10, cyc), fadeOut = 1 - smooth(0.38, 1.0, cyc);
      alpha[i] = baseAlpha * d.sd * fadeIn * fadeOut * (0.82 + 0.18 * Math.sin(t * 1.1 + d.sw * 3));
      // warmer near the fire, cooler as it rises
      const warm = (1 - smooth(0.0, 0.28, cyc)) * 0.28;
      col[i * 3] = (c0[0] * bright + warm * 0.5); col[i * 3 + 1] = (c0[1] * bright + warm * 0.22); col[i * 3 + 2] = (c0[2] * bright + warm * 0.02);
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true; geo.attributes.aAlpha.needsUpdate = true;
  }
  update(0);
  return { points, update, state, material: mat, geometry: geo };
}

/* ═══════════════════════════════════════════════════════════════
   ① 대장간 — FORGE PROPS
   ═══════════════════════════════════════════════════════════════ */
export const FORGE_PROPS_SPEC = Object.freeze({
  id: 'forge_props_v4', title: '대장간 소품 v4.1',
  parts: ['불꽃 화덕(고딕 아치·화염 카드·연기·화덕 점광원)', '모루(철 몸통·뿔·연마 작업면·그루터기)', '대형 망치', '무기 거치대(검2·도끼·창·원형 방패)', '담금 물통', '석탄 더미'],
  textures: ['ashlar', 'iron', 'oak', 'brass', 'leather', 'rune'], maxLights: 1
});

export function createForgeProps(opts = {}) {
  const M = propMats();
  const group = new THREE.Group(); group.name = 'place_forge_props_v4'; group.userData.assetId = 'forge_props_v4';
  const partsBuilt = [];
  const statSum = { tris: 0, verts: 0, meshes: 0 };
  function buildInto(pa, grp, prefix) {
    const st = pa.build(grp, { prefix: prefix });
    statSum.tris += st.tris; statSum.verts += st.verts; statSum.meshes += st.meshes;
    return st;
  }

  /* ── A. 불꽃 화덕 (hearth) — group origin at cluster (HX,0,HZ) ── */
  const hearth = new THREE.Group(); hearth.name = 'Forge_Hearth'; hearth.position.set(-0.95, 0, -0.95); group.add(hearth);
  const HA = new PartAssembler(M);
  {
    // stepped stone plinth
    HA.add('ashlar', place(G_box(2.62, 0.20, 1.56, { tile: 1.6 }), 0, 0.10, 0.06), '화덕 기단');
    HA.add('ashlarDark', place(G_box(2.30, 0.14, 1.30, { tile: 1.6 }), 0, 0.27, 0.02), '화덕 2단 기단');
    // back wall + side walls
    HA.add('ashlar', place(G_box(2.30, 2.30, 0.40, { tile: 1.7 }), 0, 1.45, -0.60), '화덕 후벽');
    HA.add('ashlar', place(G_box(0.44, 2.10, 1.10, { tile: 1.6 }), -1.02, 1.30, -0.12), '화덕 좌벽');
    HA.add('ashlar', place(G_box(0.44, 2.10, 1.10, { tile: 1.6 }), 1.02, 1.30, -0.12), '화덕 우벽');
    // buttresses
    for (const sx of [-1.32, 1.32]) {
      HA.add('ashlar', place(G_box(0.30, 1.72, 0.66, { tile: 1.6 }), sx, 0.98, -0.28), '부벽');
      HA.add('ashlar', place(G_box(0.42, 0.24, 0.82, { tile: 1.6 }), sx, 0.28, -0.24), '부벽 밑돌');
      HA.add('ashlar', place(G_box(0.38, 0.18, 0.78, { tile: 1.6 }), sx, 1.90, -0.24), '부벽 상단');
    }
    // pointed gothic arch ring (front): outer w 2.16 / inner w 1.08, spring 0.24 → inner apex 1.08
    const arch = archRingGeo(2.16, 1.08, 0.24, 0.44, { tile: 1.6 });
    HA.add('ashlar', place(arch, 0, 0.82, -0.10), '고딕 아치 화구');
    // keystone + brass boss
    const aApex = 0.82 + 0.24 + archRise(2.16); // ≈ 2.75
    HA.add('ashlarDark', place(G_box(0.22, 0.34, 0.50, { tile: 1.2 }), 0, aApex - 0.15, -0.10), '아치 종석');
    HA.add('brass', place(G_roundBox(0.15, 0.15, 0.06, 0.04), 0, aApex - 0.15, 0.135), '종석 황동 장식');
    // firebox floor + back panel
    HA.add('ironDark', place(G_box(1.16, 0.06, 0.90, { tile: 0.8 }), 0, 0.41, -0.28), '화구 철판');
    HA.add('ironDark', place(G_box(1.16, 1.30, 0.06, { tile: 0.8 }), 0, 1.06, -0.63), '화구 후판');
    // iron grate bars at firebox mouth
    for (let i = 0; i < 5; i++) HA.add('iron', place(G_cyl(0.018, 0.018, 1.04, 6, { tile: 0.4 }), -0.36 + i * 0.18, 0.96, 0.10), '화구 쇠살대');
    HA.add('iron', place(G_box(1.02, 0.035, 0.035, { tile: 0.4 }), 0, 1.42, 0.10), '화구 상단 살대');
    HA.add('iron', place(G_box(1.02, 0.035, 0.035, { tile: 0.4 }), 0, 0.54, 0.10), '화구 하단 살대');
    // mantel shelf + corbels
    HA.add('ashlar', place(G_box(2.64, 0.16, 0.90, { tile: 1.6 }), 0, 2.78, -0.04), '석조 처마 선반');
    for (const sx of [-0.86, 0.86]) HA.add('ashlarDark', place(G_box(0.16, 0.30, 0.42, { tile: 1.2 }), sx, 2.56, 0.28), '처마 꺾쇠 받침');
    // tongs leaning at right of the opening
    HA.add('iron', G_taper([[0.66, 1.12, 0.24], [0.68, 1.44, 0.29], [0.74, 1.78, 0.25]], function (t) { return 0.022 - 0.008 * t; }, { seg: 8, rad: 5 }), '집게 1');
    HA.add('iron', G_taper([[0.74, 1.08, 0.24], [0.74, 1.42, 0.29], [0.74, 1.78, 0.25]], function (t) { return 0.022 - 0.008 * t; }, { seg: 8, rad: 5 }), '집게 2');
    // tapered stone chimney hood
    const hood = G_loft([
      { y: 2.86, rx: 0.94, rz: 0.46, n: 4.2 },
      { y: 3.16, rx: 0.62, rz: 0.38, n: 4.2 },
      { y: 3.62, rx: 0.44, rz: 0.32, n: 4.2 },
      { y: 3.74, rx: 0.52, rz: 0.38, n: 4.2 }
    ], 14, { uTile: 2.2, vTile: 1.8, capTop: true });
    HA.add('ashlar', place(hood, 0, 0, -0.42), '석조 굴뚝 후드');
    // cold coals + coal bed
    const rng = rng32(0xf0a6e);
    const coldGeos = [];
    for (let i = 0; i < 14; i++) {
      const cx = (rng() - 0.5) * 0.86, cz = -0.30 + (rng() - 0.5) * 0.46, cy = 0.455 + rng() * 0.05, r = 0.045 + rng() * 0.045;
      const g = G_ico(r, 0); g.scale(1.0 + rng() * 0.4, 0.72, 1.0 + rng() * 0.3); place(g, cx, cy, cz, rng() * 3, rng() * 3, rng() * 3);
      coldGeos.push(g);
    }
    HA.add('ironDark', mergeGeos(coldGeos), '숯 덩이 (어두움)');
  }
  buildInto(HA, hearth, 'ForgeHearth');

  // hot coals (emissive material, separate mesh)
  const coalMat = new THREE.MeshStandardMaterial({ name: 'forge_coal', color: 0x2a1206, emissive: 0xff5a12, emissiveIntensity: 2.4, roughness: 0.9, metalness: 0.05 });
  coalMat.userData.ownMaterial = true;
  {
    const rng = rng32(0xc0a1);
    const geos = [];
    for (let i = 0; i < 16; i++) {
      const cx = (rng() - 0.5) * 0.80, cz = -0.30 + (rng() - 0.5) * 0.44, cy = 0.47 + rng() * 0.06, r = 0.04 + rng() * 0.038;
      const g = G_ico(r, 1); g.scale(1.2, 0.7, 1.1); place(g, cx, cy, cz, rng() * 3, rng() * 3, rng() * 3);
      geos.push(g);
    }
    const coalMesh = new THREE.Mesh(mergeGeos(geos), coalMat);
    coalMesh.name = 'Forge_HotCoals'; hearth.add(coalMesh);
  }
  // flames (crossed additive cards) + glow sprites
  const flames = [];
  {
    const flameMatA = flameCardMat(0xffb15a, 0.92);
    const flameMatB = flameCardMat(0xff8a2e, 0.8);
    const fdefs = [
      { x: 0, y: 0.50, z: -0.28, w: 0.60, h: 1.00, mat: flameMatA, sp: 7.1 },
      { x: -0.24, y: 0.48, z: -0.30, w: 0.38, h: 0.64, mat: flameMatB, sp: 9.3 },
      { x: 0.22, y: 0.48, z: -0.32, w: 0.36, h: 0.60, mat: flameMatB, sp: 8.2 },
      { x: 0.06, y: 0.46, z: -0.14, w: 0.46, h: 0.76, mat: flameMatA, sp: 10.4 },
      { x: -0.10, y: 0.46, z: -0.42, w: 0.46, h: 0.78, mat: flameMatA, sp: 8.8 }
    ];
    for (let k = 0; k < fdefs.length; k++) {
      const fd = fdefs[k];
      const fg = new THREE.Group(); fg.position.set(fd.x, fd.y, fd.z);
      for (let a = 0; a < 3; a++) {
        const geo = new THREE.PlaneGeometry(fd.w, fd.h, 1, 2); geo.translate(0, fd.h / 2, 0);
        const m = new THREE.Mesh(geo, fd.mat); m.rotation.y = a * Math.PI / 3; fg.add(m);
      }
      fg.name = 'Forge_Flame_' + k;
      hearth.add(fg);
      flames.push({ grp: fg, def: fd, phase: k * 1.7 });
    }
  }
  const glow1 = new THREE.Sprite(glowSpriteMat(0xff9a3c, 0.62));
  glow1.position.set(0, 1.02, -0.12); glow1.scale.set(2.5, 2.5, 1); glow1.name = 'Forge_FireGlow'; hearth.add(glow1);
  const glow2 = new THREE.Sprite(glowSpriteMat(0xff6a1e, 0.4));
  glow2.position.set(0, 0.62, 0.06); glow2.scale.set(1.5, 1.0, 1); glow2.name = 'Forge_FireGlow2'; hearth.add(glow2);
  // 연기: 굴뚝 3D 연기 플룸(바람 타고 상승·확산) + 담금통 수증기 스프라이트
  const smokes = [];
  const hearthSmoke = makeSmokePlume({
    origin: [0, 3.86, -0.42], count: 46, period: 7.4, wind: [0.95, 0, -0.20], rise: 4.0,
    size0: 0.46, size1: 3.0, alpha: 0.58, color: [0.64, 0.68, 0.76], seed: 4401, name: 'Forge_ChimneySmoke'
  });
  hearth.add(hearthSmoke.points);
  const fireLight = new THREE.PointLight(0xff8a3a, 26, 11, 1.8);
  fireLight.position.set(0, 1.05, 0.30); fireLight.name = 'Forge_FireLight'; hearth.add(fireLight);
  partsBuilt.push(hearth);

  /* ── B. 모루 + 그루터기 — group at (0.95, 0, 0.05), rot -0.42 ── */
  const anvilGroup = new THREE.Group(); anvilGroup.name = 'Forge_Anvil'; anvilGroup.position.set(0.95, 0, 0.05); anvilGroup.rotation.y = -0.42; group.add(anvilGroup);
  const AA = new PartAssembler(M);
  {
    const stump = G_lathe([[0.37, 0.00], [0.385, 0.06], [0.365, 0.30], [0.36, 0.52], [0.345, 0.585], [0.33, 0.60]], 16, { uTile: 2.6, vTile: 1.1, capTop: true, keepRes: true });
    AA.add('oakDark', stump, '모루 그루터기');
    AA.add('iron', place(G_torus(0.378, 0.022, 6, 22), 0, 0.12, 0, Math.PI / 2), '그루터기 철테 1');
    AA.add('iron', place(G_torus(0.362, 0.022, 6, 22), 0, 0.46, 0, Math.PI / 2), '그루터기 철테 2');
    const S = 1.0, Y0 = 0.60;
    const prof = [
      [-0.24, 0.00], [0.24, 0.00], [0.24, 0.045], [0.15, 0.075], [0.11, 0.12], [0.105, 0.165], [0.15, 0.20],
      [0.32, 0.215], [0.34, 0.25], [0.34, 0.30], [0.18, 0.315], [0.06, 0.325], [0.0, 0.33],
      [-0.20, 0.325], [-0.30, 0.31], [-0.38, 0.29], [-0.40, 0.255], [-0.36, 0.225], [-0.22, 0.215],
      [-0.11, 0.20], [-0.105, 0.165], [-0.11, 0.12], [-0.15, 0.075], [-0.24, 0.045]
    ].map(function (p) { return [p[0] * S, p[1] * S]; });
    const anvil = G_extrude(prof, { depth: 0.19, tile: 0.5, bevelS: 0.012, bevelT: 0.012, bevelSeg: 2, curveSeg: 4 });
    place(anvil, 0, Y0, 0);
    AA.add('iron', anvil, '모루 본체 (몸통·받침)');
    const horn = G_taper([[0.30 * S, Y0 + 0.275 * S, 0], [0.46 * S, Y0 + 0.268 * S, 0], [0.64 * S, Y0 + 0.245 * S, 0], [0.80 * S, Y0 + 0.215 * S, 0]], function (t) { return lerp(0.080, 0.010, t); }, { seg: 10, rad: 9, keepRes: true });
    AA.add('iron', horn, '모루 뿔');
    const face = G_box(0.42 * S, 0.016, 0.196, { tile: 0.5 });
    place(face, -0.04 * S, Y0 + 0.336 * S, 0);
    AA.add('steel', face, '모루 작업면 (연마)');
    AA.add('ironDark', place(G_box(0.036, 0.014, 0.036, { tile: 0.2 }), -0.24 * S, Y0 + 0.326 * S + 0.004, 0), '하디 구멍');
  }
  buildInto(AA, anvilGroup, 'ForgeAnvil');

  /* ── 대형 망치 — group at anvil face level: (0.95, 0.95, 0.05) rot -0.42 ── */
  const hammerGroup = new THREE.Group(); hammerGroup.name = 'Forge_Hammer'; hammerGroup.position.set(0.95, 0.95, 0.05); hammerGroup.rotation.y = -0.42; group.add(hammerGroup);
  const HM = new PartAssembler(M);
  {
    // head along X resting on face (face top is at y≈0.015 in this group)
    const head = G_roundBox(0.27, 0.115, 0.115, 0.02, { tile: 0.4 }); head.translate(0.02, 0.062, 0);
    HM.add('iron', head, '대형 망치 머리');
    const face1 = G_cyl(0.06, 0.064, 0.032, 8, { tile: 0.4 }); face1.rotateZ(Math.PI / 2); place(face1, -0.118, 0.062, 0); HM.add('steel', face1, '망치 타격면');
    const peen = G_roundBox(0.11, 0.085, 0.085, 0.014, { tile: 0.4 }); peen.translate(0.185, 0.062, 0); HM.add('iron', peen, '망치 꼬리');
    HM.add('brass', place(G_box(0.024, 0.022, 0.07, { tile: 0.2 }), 0.02, 0.122, 0), '망치 쐐기');
    // handle: leaning forward-down (+Z) from head, angle ~50° from vertical
    const ang = 0.98, hlen = 0.80;
    const dx = 0, dy = -Math.cos(ang), dz = Math.sin(ang);
    const h0 = [0.02, 0.065, 0.0];
    // build along Y then rotate X by -(π/2 - ang)? cylinder along +Y; rotate X by (π/2 - ang) tilts +Y toward +Z
    const tilt = Math.PI / 2 - ang; // ~0.59 rad
    const handle = G_cyl(0.022, 0.031, hlen, 10, { tile: 0.5, keepRes: true });
    handle.rotateX(tilt); // +Y → tilts toward +Z? rotateX(+t): y' = y cos t - z sin t, z' = y sin t + z cos t → +Y goes toward +Z. good
    place(handle, h0[0] + dx, h0[1] + dy * hlen / 2, h0[2] + dz * hlen / 2);
    HM.add('oak', handle, '대형 망치 자루');
    const grip = G_cyl(0.025, 0.033, 0.22, 10, { tile: 0.4, keepRes: true });
    grip.rotateX(tilt); place(grip, h0[0], h0[1] + dy * (hlen - 0.13), h0[2] + dz * (hlen - 0.13));
    HM.add('leather', grip, '망치 손잡이 가죽 감개');
    HM.add('brass', place(G_sphere(0.036, 8, 6), h0[0], h0[1] + dy * (hlen + 0.01), h0[2] + dz * (hlen + 0.01)), '망치 자루 끝 장식');
  }
  buildInto(HM, hammerGroup, 'ForgeHammer');

  /* ── C. 무기 거치대 — group at (2.30, 0, -0.70), rot -0.55 ── */
  const rackGroup = new THREE.Group(); rackGroup.name = 'Forge_WeaponRack'; rackGroup.position.set(2.30, 0, -0.70); rackGroup.rotation.y = -0.55; group.add(rackGroup);
  const RA = new PartAssembler(M);
  {
    for (const sx of [-0.88, 0.88]) {
      for (const sz of [-1, 1]) {
        const leg = G_box(0.085, 1.62, 0.085, { tile: 0.6 });
        leg.rotateX(sz * 0.19); place(leg, sx, 0.76, sz * 0.15);
        RA.add('oakDark', leg, '거치대 A자 다리');
      }
      RA.add('iron', place(G_box(0.11, 0.07, 0.42, { tile: 0.4 }), sx, 0.34, 0), '거치대 하단 철띠');
      RA.add('brass', place(G_cyl(0.045, 0.045, 0.05, 8), sx, 1.46, 0, Math.PI / 2), '거치대 상단 황동 캡');
    }
    RA.add('oak', place(G_box(1.98, 0.11, 0.10, { tile: 0.7 }), 0, 1.44, 0.02), '거치대 상단 가로대');
    RA.add('oak', place(G_box(1.86, 0.09, 0.09, { tile: 0.7 }), 0, 0.52, 0.20), '거치대 하단 가로대');
    RA.add('oakDark', place(G_box(1.70, 0.07, 0.07, { tile: 0.7 }), 0, 0.98, -0.20, 0, 0, 0.66), '거치대 대각 보강재');
    for (const sx of [-0.28, 0.0, 0.28]) RA.add('iron', place(G_cyl(0.022, 0.022, 0.14, 6, { tile: 0.3 }), sx, 1.50, 0.06, Math.PI / 2), '무기 걸이 쇠못');

    function addWeapon(kind, bx, leanZ, leanX, yOff, s, name) {
      const items = [];
      const push = function (k, g) { items.push([k, g]); };
      const S = s || 1;
      if (kind === 'sword') {
        const bw = 0.033, bl = 0.94 * S;
        const bladePts = [[-bw, 0], [bw, 0], [bw * 0.92, bl * 0.86], [0, bl], [-bw * 0.92, bl * 0.86]];
        push('steel', G_extrude(bladePts, { depth: 0.013, tile: 0.4, bevelS: 0.006, bevelT: 0.006, bevelSeg: 1, curveSeg: 1 }));
        push('steel', place(G_box(0.011, 0.66 * S, 0.022, { tile: 0.4 }), 0, 0.47 * S, 0));
        push('brass', place(G_box(bw * 7.2, 0.042, 0.054, { tile: 0.3 }), 0, -0.015, 0));
        push('brass', place(G_sphere(0.024, 8, 6), -bw * 3.7, -0.015, 0));
        push('brass', place(G_sphere(0.024, 8, 6), bw * 3.7, -0.015, 0));
        push('leather', place(G_cyl(0.020, 0.023, 0.20, 8, { tile: 0.3 }), 0, -0.13, 0));
        push('brass', place(G_sphere(0.032, 8, 6), 0, -0.245, 0));
      } else if (kind === 'axe') {
        push('oakDark', place(G_cyl(0.025, 0.03, 1.50 * S, 8, { tile: 0.5, keepRes: true }), 0, 0.30, 0));
        const axPts = [[0.02, 0.02], [0.20, -0.02], [0.30, 0.10], [0.33, 0.24], [0.26, 0.36], [0.16, 0.30], [0.09, 0.22], [0.02, 0.24]];
        push('steel', place(G_extrude(axPts, { depth: 0.035, tile: 0.4, bevelS: 0.008, bevelT: 0.008, bevelSeg: 1, curveSeg: 3 }), 0.02, 0.78, 0));
        push('brass', place(G_box(0.085, 0.17, 0.062, { tile: 0.3 }), 0.01, 0.86, 0));
        push('leather', place(G_cyl(0.031, 0.033, 0.24, 8, { tile: 0.3 }), 0, 0.18, 0));
      } else if (kind === 'spear') {
        push('oak', place(G_cyl(0.022, 0.028, 1.90 * S, 8, { tile: 0.5, keepRes: true }), 0, 0.42, 0));
        const sp = [[-0.045, 0], [0.045, 0], [0.055, 0.14], [0.0, 0.30], [-0.055, 0.14]];
        push('steel', place(G_extrude(sp, { depth: 0.016, tile: 0.4, bevelS: 0.007, bevelT: 0.007, bevelSeg: 1, curveSeg: 1 }), 0, 1.32, 0));
        push('brass', place(G_cyl(0.036, 0.03, 0.10, 8, { tile: 0.3 }), 0, 1.31, 0));
        push('brass', place(G_cyl(0.036, 0.032, 0.05, 8, { tile: 0.3 }), 0, 0.50, 0));
      }
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(leanX || 0, 0, leanZ || 0, 'XYZ'));
      const m = new THREE.Matrix4().makeRotationFromQuaternion(q); m.setPosition(bx, yOff || 0, 0.08);
      for (let i = 0; i < items.length; i++) { items[i][1].applyMatrix4(m); RA.add(items[i][0], items[i][1], name); }
    }
    addWeapon('sword', -0.50, 0.14, -0.17, 0.42, 1.0, '장검 A');
    addWeapon('sword', -0.18, -0.07, -0.15, 0.44, 0.92, '장검 B');
    addWeapon('axe', 0.16, 0.10, -0.16, 0.40, 1.0, '전투 도끼');
    addWeapon('spear', 0.49, -0.08, -0.14, 0.36, 1.0, '사냥 창');
    // round shield leaning at rack right leg
    {
      const items = [];
      const push = function (k, g) { items.push([k, g]); };
      push('oak', G_cyl(0.38, 0.38, 0.055, 22, { tile: 0.55, keepRes: true }));
      push('iron', place(G_torus(0.38, 0.032, 7, 26), 0, 0, 0, Math.PI / 2));
      push('iron', place(G_sphere(0.10, 12, 8, { thetaLen: Math.PI / 2 }), 0, 0.025, 0));
      push('brass', place(G_torus(0.11, 0.016, 6, 20), 0, 0.03, 0, Math.PI / 2));
      for (let r = 0; r < 6; r++) push('iron', place(G_sphere(0.02, 6, 4), Math.cos(r / 6 * TAU) * 0.29, 0.03, Math.sin(r / 6 * TAU) * 0.29));
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.28, 0.5, 0.1, 'XYZ'));
      const m = new THREE.Matrix4().makeRotationFromQuaternion(q); m.setPosition(0.86, 0.40, 0.38);
      for (let i = 0; i < items.length; i++) { items[i][1].applyMatrix4(m); RA.add(items[i][0], items[i][1], '원형 방패'); }
    }
  }
  buildInto(RA, rackGroup, 'ForgeRack');

  /* ── D. 담금 물통 — group at (-2.28, 0, -0.25) ── */
  const barrelGroup = new THREE.Group(); barrelGroup.name = 'Forge_QuenchBarrel'; barrelGroup.position.set(-2.30, 0, -0.22); group.add(barrelGroup);
  const BA = new PartAssembler(M);
  {
    const barrel = G_lathe([[0.27, 0.00], [0.34, 0.10], [0.38, 0.34], [0.37, 0.56], [0.33, 0.70], [0.31, 0.74]], 16, { uTile: 2.2, vTile: 1.2, capTop: false, keepRes: true });
    BA.add('oakDark', barrel, '담금 물통 통판');
    BA.add('iron', place(G_torus(0.352, 0.022, 6, 22), 0, 0.16, 0, Math.PI / 2), '담금통 철테 1');
    BA.add('iron', place(G_torus(0.378, 0.022, 6, 22), 0, 0.40, 0, Math.PI / 2), '담금통 철테 2');
    BA.add('iron', place(G_torus(0.348, 0.022, 6, 22), 0, 0.64, 0, Math.PI / 2), '담금통 철테 3');
    BA.add('oakDark', place(G_cyl(0.30, 0.30, 0.04, 16, { tile: 0.7 }), 0, 0.05, 0), '담금통 바닥');
  }
  buildInto(BA, barrelGroup, 'ForgeQuench');
  const waterMat = new THREE.MeshStandardMaterial({ name: 'forge_quench_water', color: 0x203c4c, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.86, envMapIntensity: 1.1 });
  waterMat.userData.ownMaterial = true;
  {
    const wmesh = new THREE.Mesh(G_disc(0.318, 20), waterMat); wmesh.rotation.x = -Math.PI / 2; wmesh.position.y = 0.66; wmesh.name = 'Forge_QuenchWater';
    barrelGroup.add(wmesh);
    for (let i = 0; i < 3; i++) {
      const m = glowSpriteMat(0xaab4c8, 0.0, 'smoke'); m.blending = THREE.NormalBlending;
      const sp = new THREE.Sprite(m); sp.position.set(0, 0.72, 0); sp.name = 'Forge_Steam_' + i;
      barrelGroup.add(sp); smokes.push({ spr: sp, phase: i / 3 + 0.2, drift: (i - 1) * 0.04, seed: i * 2.1 + 4, steam: true });
    }
  }
  // coal pile at (-1.95, 0, -1.15) — static into a small group
  const coalPileGroup = new THREE.Group(); coalPileGroup.name = 'Forge_CoalPile'; coalPileGroup.position.set(-1.95, 0, -1.18); group.add(coalPileGroup);
  const CA = new PartAssembler(M);
  {
    const rng = rng32(0xc0a15);
    const geos = [];
    for (let i = 0; i < 18; i++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.38;
      const g = G_ico(0.055 + rng() * 0.05, 0); g.scale(1.1, 0.8, 1.0);
      place(g, Math.cos(a) * rr, 0.045 + (1 - rr / 0.38) * 0.20 + rng() * 0.03, Math.sin(a) * rr, rng() * 3, rng() * 3, rng() * 3);
      geos.push(g);
    }
    CA.add('ironDark', mergeGeos(geos), '석탄 더미');
  }
  buildInto(CA, coalPileGroup, 'ForgeCoal');

  /* ── E. 노변 불꽃 화덕 (forge-side coal bonfire) — group local (-0.72, 0, 0.86) ── */
  const bonfireG = new THREE.Group(); bonfireG.name = 'Forge_SideBonfire'; bonfireG.position.set(-0.72, 0, 0.86); group.add(bonfireG);
  const BFA = new PartAssembler(M);
  {
    // ring of rough stones + charred logs + glowing coal mound
    const rng = rng32(0xb0f1e);
    const stoneGeos = [];
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU + rng() * 0.2;
      const g = G_ico(0.10 + rng() * 0.05, 0); g.scale(1.35, 0.8, 1.0);
      place(g, Math.cos(a) * 0.50, 0.07, Math.sin(a) * 0.50, rng(), a, rng());
      stoneGeos.push(g);
    }
    BFA.add('ashlarDark', mergeGeos(stoneGeos), '노변 화로 돌 고리');
    // ash bed
    BFA.add('ironDark', place(G_cyl(0.46, 0.50, 0.045, 14, { tile: 0.8 }), 0, 0.024, 0), '노변 재받이');
    // charred logs (2 crossed)
    for (let k = 0; k < 3; k++) {
      const lg = G_cyl(0.055, 0.065, 0.72, 9, { tile: 0.5, keepRes: true });
      lg.rotateZ(Math.PI / 2 - 0.15); lg.rotateY(k * Math.PI / 3 + 0.4); place(lg, 0, 0.11 + (k === 2 ? 0.07 : 0), 0);
      BFA.add('oakDark', lg, '노변 숯 통나무');
    }
    // iron tripod + hanging cauldron
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + 0.5;
      BFA.add('iron', G_taper([[Math.cos(a) * 0.46, 0.05, Math.sin(a) * 0.46], [Math.cos(a) * 0.20, 0.72, Math.sin(a) * 0.20], [0, 0.95, 0]], function (t) { return 0.022 - 0.006 * t; }, { seg: 8, rad: 5 }), '노변 삼각 가마솥 걸이');
    }
    BFA.add('iron', place(G_torus(0.075, 0.012, 5, 14), 0, 0.93, 0), '가마솥 고리');
    BFA.add('iron', place(G_cyl(0.012, 0.012, 0.20, 6, { tile: 0.2 }), 0, 0.82, 0), '가마솥 사슬');
    const pot = G_lathe([[0.10, 0.0], [0.19, 0.05], [0.22, 0.16], [0.21, 0.24], [0.225, 0.26], [0.20, 0.27]], 14, { uTile: 2.2, vTile: 1.0, capBot: true, keepRes: true });
    BFA.add('iron', place(pot, 0, 0.42, 0), '노변 가마솥');
    BFA.add('brass', place(G_torus(0.222, 0.010, 5, 16), 0, 0.68, 0, Math.PI / 2), '가마솥 황동 테두리');
    // firewood beside it
    for (let k = 0; k < 3; k++) {
      const lg = G_cyl(0.05, 0.055, 0.56, 8, { tile: 0.5, keepRes: true }); lg.rotateX(Math.PI / 2);
      place(lg, 0.72 + (k % 2) * 0.11, 0.06 + (k === 2 ? 0.095 : 0), -0.15 + (k - 1) * 0.02, 0, 0.25 * (k - 1), 0);
      BFA.add('oak', lg, '노변 장작');
    }
  }
  buildInto(BFA, bonfireG, 'ForgeBonfire');
  // hot coals mound in bonfire
  {
    const rng = rng32(0xb0c01);
    const geos = [];
    for (let i = 0; i < 16; i++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.34;
      const g = G_ico(0.045 + rng() * 0.04, 1); g.scale(1.2, 0.75, 1.1);
      place(g, Math.cos(a) * rr, 0.075 + (1 - rr / 0.34) * 0.10, Math.sin(a) * rr, rng() * 3, rng() * 3, rng() * 3);
      geos.push(g);
    }
    const bcm = new THREE.Mesh(mergeGeos(geos), coalMat); bcm.name = 'Forge_BonfireCoals'; bonfireG.add(bcm);
  }
  // bonfire flames (crossed additive cards) + glow + light + sparks + smoke
  const bonFlames = [];
  {
    const fMatA = flameCardMat(0xffb45c, 0.95), fMatB = flameCardMat(0xff7e24, 0.86);
    const defs = [
      { x: 0, y: 0.12, z: 0, w: 0.84, h: 1.38, mat: fMatA, sp: 6.4 },
      { x: -0.24, y: 0.10, z: 0.06, w: 0.52, h: 0.86, mat: fMatB, sp: 8.3 },
      { x: 0.24, y: 0.10, z: -0.05, w: 0.50, h: 0.82, mat: fMatB, sp: 7.7 },
      { x: 0.04, y: 0.10, z: 0.16, w: 0.56, h: 0.94, mat: fMatA, sp: 9.1 }
    ];
    for (let k = 0; k < defs.length; k++) {
      const fd = defs[k], fg = new THREE.Group(); fg.position.set(fd.x, fd.y, fd.z);
      for (let a = 0; a < 3; a++) { const geo = new THREE.PlaneGeometry(fd.w, fd.h, 1, 2); geo.translate(0, fd.h / 2, 0); const m = new THREE.Mesh(geo, fd.mat); m.rotation.y = a * Math.PI / 3; fg.add(m); }
      fg.name = 'Forge_BonfireFlame_' + k; bonfireG.add(fg); bonFlames.push({ grp: fg, def: fd, phase: k * 1.9 + 0.6 });
    }
  }
  const bonGlow = new THREE.Sprite(glowSpriteMat(0xff9a3c, 0.62)); bonGlow.position.set(0, 0.62, 0); bonGlow.scale.set(2.7, 2.7, 1); bonGlow.name = 'Forge_BonfireGlow'; bonfireG.add(bonGlow);
  const bonLight = new THREE.PointLight(0xff7e2a, 30, 12, 1.8); bonLight.position.set(0, 0.95, 0.20); bonLight.name = 'Forge_BonfireLight'; bonfireG.add(bonLight);
  const bonSparks = makeParticles({
    count: 22, sizeScale: 250, name: 'Forge_BonfireSparks',
    spawn: function (p, i, t) {
      const k0 = Math.floor(t * 6) * 31 + i * 17;
      const a = hash2(k0, 1, 61) * TAU, rr = Math.sqrt(hash2(k0, 2, 63)) * 0.26;
      p.x = Math.cos(a) * rr; p.y = 0.14 + hash2(k0, 3, 67) * 0.12; p.z = Math.sin(a) * rr;
      p.vx = (hash2(k0, 4, 71) - 0.5) * 0.55; p.vy = 0.85 + hash2(k0, 5, 73) * 1.15; p.vz = (hash2(k0, 6, 79) - 0.5) * 0.55;
      p.max = 0.55 + hash2(k0, 7, 83) * 0.9; p.life = p.max; p.sz = 0.05 + hash2(k0, 8, 89) * 0.08;
      const hot = hash2(k0, 9, 97); p.r = 1.0; p.g = 0.55 + 0.3 * hot; p.b = 0.12 + 0.18 * hot;
    },
    step: function (p, dt, t) { p.x += p.vx * dt + Math.sin(t * 4 + p.seed) * 0.16 * dt; p.y += p.vy * dt; p.z += p.vz * dt + Math.cos(t * 3.6 + p.seed) * 0.16 * dt; p.vy *= (1 - 0.8 * dt); },
    fade: function (f) { return Math.min(1, f * 2.4) * (0.3 + 0.7 * f); }
  });
  bonfireG.add(bonSparks.points);
  const bonSmoke = makeSmokePlume({ origin: [0, 1.10, 0], count: 28, period: 6.0, wind: [0.85, 0, -0.18], rise: 3.0, size0: 0.36, size1: 2.3, alpha: 0.42, color: [0.60, 0.62, 0.68], seed: 4502, name: 'Forge_BonfireSmoke' });
  bonfireG.add(bonSmoke.points);

  /* ── animation ── */
  const lights = [
    { light: fireLight, base: fireLight.intensity, kind: 'fire' },
    { light: bonLight, base: bonLight.intensity, kind: 'bonfire' }
  ];
  const state = { night: 1 };
  function update(t, dt) {
    const n = state.night;
    const fl = 0.78 + 0.14 * Math.sin(t * 9.1) + 0.08 * Math.sin(t * 15.7 + 1.3) + 0.06 * Math.sin(t *4.3 + 0.4);
    fireLight.intensity = 26 * fl * (0.45 + 0.55 * n);
    coalMat.emissiveIntensity = (1.5 + 0.9 * fl) * (0.55 + 0.45 * n);
    // side bonfire
    const flb = 0.78 + 0.14 * Math.sin(t * 8.6 + 1.7) + 0.08 * Math.sin(t * 14.9 + 0.4) + 0.06 * Math.sin(t * 4.1);
    bonLight.intensity = 30 * flb * (0.42 + 0.58 * n);
    bonGlow.scale.set(2.5 + 0.4 * flb, 2.5 + 0.4 * flb, 1); bonGlow.material.opacity = (0.42 + 0.26 * flb) * (0.55 + 0.45 * n);
    for (let i = 0; i < bonFlames.length; i++) {
      const f = bonFlames[i], d = f.def;
      const w = 1 + 0.10 * Math.sin(t * d.sp + f.phase) + 0.05 * Math.sin(t * d.sp * 2.2 + 0.4);
      const h = 1 + 0.17 * Math.sin(t * d.sp * 0.82 + f.phase * 1.3) + 0.08 * Math.sin(t * d.sp * 1.9);
      f.grp.scale.set(w, h, w); f.grp.rotation.y = 0.3 * Math.sin(t * 1.2 + f.phase); f.grp.position.x = d.x + 0.03 * Math.sin(t * d.sp * 0.5 + f.phase);
    }
    bonSparks.update(t, dt);
    bonSmoke.state.night = n; bonSmoke.update(t);
    hearthSmoke.state.night = n; hearthSmoke.update(t);
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i], d = f.def;
      const w = 1 + 0.10 * Math.sin(t * d.sp + f.phase) + 0.05 * Math.sin(t * d.sp * 2.3 + 1);
      const h = 1 + 0.16 * Math.sin(t * d.sp * 0.83 + f.phase * 1.3) + 0.07 * Math.sin(t * d.sp * 1.9);
      f.grp.scale.set(w, h, w);
      f.grp.rotation.y = 0.25 * Math.sin(t * 1.3 + f.phase);
      f.grp.position.x = d.x + 0.03 * Math.sin(t * d.sp * 0.5 + f.phase);
    }
    const s1 = 2.35 + 0.35 * fl; glow1.scale.set(s1, s1, 1); glow1.material.opacity = (0.42 + 0.26 * fl) * (0.6 + 0.4 * n);
    const s2 = 1.3 + 0.22 * fl; glow2.scale.set(s2, s2 * 0.75, 1); glow2.material.opacity = (0.26 + 0.2 * fl) * (0.5 + 0.5 * n);
    for (let i = 0; i < smokes.length; i++) {
      const s = smokes[i];
      const cyc = ((t * 0.34 + s.phase) % 1 + 1) % 1;
      s.spr.position.set(s.drift * cyc * 4 + 0.06 * Math.sin(t * 1.2 + s.seed), 0.72 + cyc * 0.95, 0.05 * Math.sin(t + s.seed));
      const sc = 0.3 + cyc * 0.9; s.spr.scale.set(sc, sc, 1);
      s.spr.material.opacity = Math.sin(Math.min(1, cyc * 1.15) * Math.PI) * 0.24 * (0.6 + 0.4 * n);
    }
  }
  update(0, 1 / 60);
  const handle = {
    group, name: 'forge_props_v4', stats: triStats(group), lights, spec: FORGE_PROPS_SPEC,
    parts: { hearth, anvil: anvilGroup, hammer: hammerGroup, rack: rackGroup, barrel: barrelGroup, coalPile: coalPileGroup, bonfire: bonfireG, chimneySmoke: hearthSmoke.points, bonfireSmoke: bonSmoke.points },
    update: function (t, dt) { update(t, dt); },
    setNight: function (v) { state.night = clamp(v, 0, 1); },
    setLightsVisible: function (v) { fireLight.visible = !!v; bonLight.visible = !!v; },
    dispose: function () { disposeObject(group); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

/* ═══════════════════════════════════════════════════════════════
   ② 선술집 — TAVERN PROPS
   ═══════════════════════════════════════════════════════════════ */
export const TAVERN_PROPS_SPEC = Object.freeze({
  id: 'tavern_props_v4', title: '선술집 소품 v4.1',
  parts: ['오크통 3종(대·중·꼭지 달린 작은 통+거치대)', '나무 식탁·벤치 2·맥주잔 4·고블릿 2·빵 접시·촛대', '흔들리는 간판(단조 철제 브래킷·사슬·널빤지)', '매달린 철제 랜턴(스윙+촛불)', '장작 더미'],
  textures: ['oak', 'iron', 'brass', 'leather', 'signboard', 'linen'], maxLights: 2
});

/* barrel geometry into assembler `add` (local origin at base center) */
function addBarrel(add, r, h, name) {
  const prof = [
    [r * 0.80, 0.00], [r * 0.90, 0.05 * h], [r * 0.985, 0.22 * h], [r, 0.5 * h], [r * 0.985, 0.78 * h], [r * 0.90, 0.95 * h], [r * 0.80, h]
  ];
  add('oakDark', G_lathe(prof, 18, { uTile: 2.2, vTile: h / 0.62, capTop: true, capBot: true, keepRes: true }), name + ' 통판');
  // top lid planks (slightly inset cap) + bung
  add('oak', place(G_cyl(0.035, 0.042, 0.06, 8), r * 0.30, h - 0.005, -r * 0.18), name + ' 마개');
  const hs = [[0.06, 0.895], [0.24, 1.0], [0.76, 1.0], [0.94, 0.895]];
  for (let i = 0; i < hs.length; i++) {
    const hoop = G_torus(r * hs[i][1] + 0.012, Math.max(0.018, r * 0.048), 6, 26);
    place(hoop, 0, hs[i][0] * h, 0, Math.PI / 2);
    add('iron', hoop, name + ' 철테');
  }
}

export function createTavernProps(opts = {}) {
  const M = Object.assign({}, propMats());
  const beerMat = new THREE.MeshStandardMaterial({ name: 'tavern_beer', color: 0xc47a16, emissive: 0x5a2a00, emissiveIntensity: 0.35, roughness: 0.16, metalness: 0.0 });
  beerMat.userData.ownMaterial = true;
  const foamMat = new THREE.MeshStandardMaterial({ name: 'tavern_foam', color: 0xf2e9d2, roughness: 0.92, metalness: 0.0 });
  foamMat.userData.ownMaterial = true;
  const candleMat = new THREE.MeshStandardMaterial({ name: 'tavern_candle', color: 0xe8dcc0, roughness: 0.6, metalness: 0.0, emissive: 0x4a3418, emissiveIntensity: 0.5 });
  candleMat.userData.ownMaterial = true;
  M.__beer = beerMat; M.__foam = foamMat; M.__candle = candleMat;

  const group = new THREE.Group(); group.name = 'place_tavern_props_v4'; group.userData.assetId = 'tavern_props_v4';
  const statSum = { tris: 0, verts: 0, meshes: 0 };
  function buildInto(pa, grp, prefix) { const st = pa.build(grp, { prefix: prefix }); statSum.tris += st.tris; statSum.verts += st.verts; statSum.meshes += st.meshes; return st; }

  /* ── A. 오크통 3종 ── */
  const b1G = new THREE.Group(); b1G.name = 'Tavern_Barrel_Large'; b1G.position.set(-1.42, 0, -0.42); group.add(b1G);
  { const pa = new PartAssembler(M); addBarrel(function (k, g, n) { pa.add(k, g, n); }, 0.47, 1.08, '큰 오크통'); buildInto(pa, b1G, 'TavernBarrel1'); }
  const b2G = new THREE.Group(); b2G.name = 'Tavern_Barrel_Medium'; b2G.position.set(-0.42, 0, -0.94); b2G.rotation.y = 0.5; group.add(b2G);
  { const pa = new PartAssembler(M); addBarrel(function (k, g, n) { pa.add(k, g, n); }, 0.39, 0.90, '중간 오크통'); buildInto(pa, b2G, 'TavernBarrel2'); }
  // small tapped barrel on wooden stand
  const b3G = new THREE.Group(); b3G.name = 'Tavern_Barrel_Tapped'; b3G.position.set(-1.20, 0.36, 0.54); b3G.rotation.y = 0.12; group.add(b3G);
  { const pa = new PartAssembler(M); addBarrel(function (k, g, n) { pa.add(k, g, n); }, 0.34, 0.76, '작은 오크통'); buildInto(pa, b3G, 'TavernBarrel3'); }
  const standG = new THREE.Group(); standG.name = 'Tavern_BarrelStand'; standG.position.set(-1.20, 0, 0.54); standG.rotation.y = 0.12; group.add(standG);
  {
    const pa = new PartAssembler(M);
    for (const sx of [-0.46, 0.46]) {
      pa.add('oakDark', place(G_box(0.11, 0.36, 0.62, { tile: 0.6 }), sx, 0.18, 0, 0, 0, sx > 0 ? -0.10 : 0.10), '작은 통 거치대 다리');
    }
    pa.add('oak', place(G_box(1.04, 0.07, 0.66, { tile: 0.7 }), 0, 0.325, 0), '작은 통 받침판');
    // brass tap at barrel front (+Z): barrel base at y=0.36 → tap y ≈ 0.36+0.27
    const tapBody = G_cyl(0.032, 0.040, 0.15, 10, { tile: 0.25 }); tapBody.rotateX(Math.PI / 2); place(tapBody, 0.02, 0.36 + 0.27, 0.34 + 0.06);
    pa.add('brass', tapBody, '통 꼭지 몸통');
    pa.add('brass', place(G_cyl(0.018, 0.024, 0.10, 8, { tile: 0.25 }), 0.02, 0.36 + 0.16, 0.34 + 0.125), '통 꼭지 출구');
    pa.add('oakDark', place(G_roundBox(0.03, 0.17, 0.03, 0.008), 0.02, 0.36 + 0.41, 0.34 + 0.04), '통 꼭지 손잡이');
    // small pail under the tap
    const bowl = G_lathe([[0.085, 0.0], [0.12, 0.05], [0.145, 0.15], [0.152, 0.20]], 14, { uTile: 1.6, vTile: 0.8, capBot: true });
    pa.add('oak', place(bowl, 0.02, 0.0, 0.56), '꼭지 받침 대야');
    const bBeer = G_disc(0.13, 14); bBeer.rotateX(-Math.PI / 2); bBeer.translate(0.02, 0.155, 0.56);
    pa.add('__beer', bBeer, '대야 맥주');
    buildInto(pa, standG, 'TavernStand');
  }

  /* ── B. 식탁 + 벤치 + 맥주잔 — group at (0.98, 0, 0.34), rot -0.16 ── */
  const tableG = new THREE.Group(); tableG.name = 'Tavern_TableSet'; tableG.position.set(0.98, 0, 0.34); tableG.rotation.y = -0.16; group.add(tableG);
  const TA = new PartAssembler(M);
  {
    const TW = 2.25, TD = 0.94, TY = 0.80;
    for (let i = 0; i < 3; i++) {
      const g = G_box(TW, 0.075, TD / 3 - 0.014, { tile: 0.8 });
      swapUV(g);
      place(g, 0, TY - 0.0375, -TD / 3 + i * TD / 3);
      TA.add('oak', g, '식탁 상판 널빤지');
    }
    for (const sz of [-1, 1]) TA.add('oakDark', place(G_box(TW - 0.30, 0.12, 0.05, { tile: 0.7 }), 0, TY - 0.15, sz * (TD / 2 - 0.11)), '식탁 턱판');
    for (const sx of [-1, 1]) TA.add('oakDark', place(G_box(0.05, 0.12, TD - 0.26, { tile: 0.7 }), sx * (TW / 2 - 0.16), TY - 0.15, 0), '식탁 옆 턱판');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      TA.add('oakDark', place(G_box(0.11, TY - 0.075, 0.11, { tile: 0.6 }), sx * (TW / 2 - 0.17), (TY - 0.075) / 2, sz * (TD / 2 - 0.12)), '식탁 다리');
      TA.add('iron', place(G_box(0.125, 0.05, 0.125, { tile: 0.3 }), sx * (TW / 2 - 0.17), 0.06, sz * (TD / 2 - 0.12)), '식탁 다리 철테');
    }
    TA.add('oakDark', place(G_box(TW - 0.5, 0.07, 0.08, { tile: 0.6 }), 0, 0.22, 0), '식탁 가로대');
    // benches
    for (const sz of [-1, 1]) {
      const bz = sz * (TD / 2 + 0.35);
      TA.add('oak', place(G_box(2.1, 0.055, 0.32, { tile: 0.8 }), 0, 0.47, bz), '벤치 상판');
      for (const sx of [-1, 1]) TA.add('oakDark', place(G_box(0.09, 0.445, 0.28, { tile: 0.6 }), sx * 0.82, 0.2225, bz, 0, 0, sx * 0.05), '벤치 다리');
      TA.add('oakDark', place(G_box(1.6, 0.06, 0.07, { tile: 0.6 }), 0, 0.18, bz), '벤치 가로대');
    }
    // beer tankards (wooden stave mugs with iron hoops, amber beer, foam)
    const mugPos = [[-0.62, 0.16, 0.5], [-0.24, -0.12, -0.3], [0.32, 0.10, 0.2], [0.72, -0.14, 2.1]];
    for (let i = 0; i < mugPos.length; i++) {
      const mx = mugPos[i][0], mz = mugPos[i][1], ry = mugPos[i][2];
      const body = G_lathe([[0.072, 0], [0.079, 0.02], [0.080, 0.15], [0.076, 0.185]], 14, { uTile: 1.5, vTile: 0.5, keepRes: true });
      place(body, mx, TY, mz); TA.add('oakDark', body, '맥주잔 통몸');
      TA.add('iron', place(G_torus(0.079, 0.007, 5, 14), mx, TY + 0.045, mz, Math.PI / 2), '맥주잔 철테');
      TA.add('iron', place(G_torus(0.080, 0.007, 5, 14), mx, TY + 0.135, mz, Math.PI / 2), '맥주잔 철테');
      const hd = G_torus(0.046, 0.011, 5, 10, Math.PI * 1.15);
      place(hd, mx + Math.cos(ry) * 0.105, TY + 0.095, mz - Math.sin(ry) * 0.105, 0, ry, 1.57);
      TA.add('oakDark', hd, '맥주잔 손잡이');
      const beer = G_disc(0.071, 12); beer.rotateX(-Math.PI / 2); beer.translate(mx, TY + 0.168, mz); TA.add('__beer', beer, '맥주');
      const foam = G_sphere(0.072, 10, 6, { keepRes: true }); foam.scale(1, 0.42, 1); place(foam, mx, TY + 0.185, mz, 0, ry, 0);
      if (i === 1) foam.scale(1.15, 0.52, 1.15);
      TA.add('__foam', foam, '맥주 거품');
      if (i === 0) { const dr = G_sphere(0.02, 6, 4); dr.scale(0.7, 1.6, 0.7); place(dr, mx + 0.062, TY + 0.16, mz + 0.055); TA.add('__foam', dr, '흘러내린 거품'); }
    }
    // brass goblets
    for (const gx of [0.06, -0.06]) {
      const gz = gx > 0 ? 0.28 : -0.30;
      const gob = G_lathe([[0.050, 0], [0.022, 0.012], [0.020, 0.045], [0.048, 0.07], [0.062, 0.14], [0.058, 0.19]], 14, { uTile: 1.4, vTile: 0.9, keepRes: true });
      place(gob, gx, TY, gz); TA.add('brass', gob, '황동 고블릿');
      const gb = G_disc(0.054, 12); gb.rotateX(-Math.PI / 2); gb.translate(gx, TY + 0.176, gz); TA.add('__beer', gb, '고블릿 술');
    }
    // wooden platter with bread & cheese
    TA.add('oak', place(G_cyl(0.19, 0.17, 0.022, 18, { tile: 0.7, keepRes: true }), -0.02, TY + 0.011, 0.02), '나무 접시');
    const bread = G_sphere(0.095, 12, 8, { keepRes: true }); bread.scale(1.5, 0.7, 0.95); place(bread, 0.03, TY + 0.098, 0.01, 0, 0.4, 0); TA.add('linen', bread, '빵 덩이');
    const bread2 = G_sphere(0.06, 10, 6); bread2.scale(1.3, 0.6, 0.85); place(bread2, -0.09, TY + 0.086, 0.05, 0, -0.5, 0); TA.add('linen', bread2, '작은 빵');
  }
  buildInto(TA, tableG, 'TavernTable');

  // candle stand (own group inside tableG → swings nothing, but has light/flame child)
  const candleG = new THREE.Group(); candleG.name = 'Tavern_Candle'; candleG.position.set(-0.40, 0.80, -0.02); tableG.add(candleG);
  const CSA = new PartAssembler(M);
  {
    CSA.add('brass', G_lathe([[0.085, 0.0], [0.075, 0.02], [0.028, 0.05], [0.022, 0.13], [0.06, 0.15], [0.068, 0.17]], 12, { tile: 0.3 }), '촛대');
    const cg = G_cyl(0.028, 0.030, 0.19, 10, { tile: 0.3 }); cg.translate(0, 0.265, 0); CSA.add('__candle', cg, '양초');
    buildInto(CSA, candleG, 'TavernCandle');
  }
  const candleFlameMat = new THREE.MeshBasicMaterial({ color: 0xffd690, toneMapped: false }); candleFlameMat.userData.ownMaterial = true;
  const candleFlame = new THREE.Mesh(G_sphere(0.026, 8, 6, { thetaLen: Math.PI }), candleFlameMat);
  candleFlame.scale.set(0.8, 1.9, 0.8); candleFlame.position.set(0, 0.385, 0); candleFlame.name = 'Tavern_CandleFlame'; candleG.add(candleFlame);
  const candleGlow = new THREE.Sprite(glowSpriteMat(0xffb14a, 0.7)); candleGlow.position.set(0, 0.38, 0); candleGlow.scale.set(0.62, 0.62, 1); candleGlow.name = 'Tavern_CandleGlow'; candleG.add(candleGlow);
  const candleLight = new THREE.PointLight(0xffa850, 3.4, 4.5, 2.0); candleLight.position.set(0, 0.42, 0); candleLight.name = 'Tavern_CandleLight'; candleG.add(candleLight);

  /* ── C. 흔들리는 간판 + 랜턴 — group at (2.42, 0, 0.70), rot -0.35 ── */
  const signG = new THREE.Group(); signG.name = 'Tavern_SignPost'; signG.position.set(2.42, 0, 0.70); signG.rotation.y = -0.35; group.add(signG);
  const SA = new PartAssembler(M);
  const ARM_Y = 3.28, ARM_L = 1.16;
  {
    SA.add('ashlar', place(G_box(0.42, 0.26, 0.42, { tile: 1.0 }), 0, 0.13, 0), '간판 기둥 밑돌');
    SA.add('ashlarDark', place(G_box(0.30, 0.14, 0.30, { tile: 1.0 }), 0, 0.33, 0), '간판 기둥 2단');
    SA.add('oakDark', place(G_box(0.15, 3.08, 0.15, { tile: 0.8 }), 0, 1.94, 0), '간판 기둥');
    SA.add('iron', place(G_box(0.19, 0.09, 0.19, { tile: 0.4 }), 0, 0.45, 0), '간판 기둥 철테');
    SA.add('iron', place(G_box(0.19, 0.07, 0.19, { tile: 0.4 }), 0, 3.44, 0), '간판 기둥 철테 상단');
    SA.add('iron', place(G_box(ARM_L, 0.055, 0.055, { tile: 0.4 }), -ARM_L / 2, ARM_Y, 0), '간판 브래킷 팔');
    // scroll supports
    SA.add('iron', G_taper([[0.02, ARM_Y - 0.64, 0], [-0.10, ARM_Y - 0.46, 0], [-0.34, ARM_Y - 0.31, 0], [-0.52, ARM_Y - 0.22, 0], [-0.62, ARM_Y - 0.03, 0]], function (t) { return 0.024 - 0.008 * t; }, { seg: 18, rad: 6, keepRes: true }), '간판 브래킷 곡선 지지대');
    SA.add('iron', place(G_torus(0.085, 0.02, 6, 16, Math.PI * 1.5), -ARM_L + 0.04, ARM_Y - 0.10, 0, 0, 0, 0.4), '간판 브래킷 소용돌이');
    SA.add('iron', place(G_torus(0.065, 0.019, 6, 14, Math.PI * 1.4), -0.66, ARM_Y - 0.15, 0, 0, 0, 2.2), '간판 브래킷 소용돌이 2');
    SA.add('iron', G_taper([[0.02, ARM_Y + 0.02, 0], [-0.18, ARM_Y + 0.14, 0], [-0.42, ARM_Y + 0.16, 0], [-0.60, ARM_Y + 0.06, 0], [-0.63, ARM_Y, 0]], function (t) { return 0.022 - 0.006 * t; }, { seg: 14, rad: 6 }), '간판 브래킷 상단 곡선');
    SA.add('brass', place(G_sphere(0.048, 10, 8), -ARM_L - 0.01, ARM_Y, 0), '브래킷 황동 구슬');
    // hook eye at arm underside
    SA.add('iron', place(G_torus(0.035, 0.012, 5, 10), -0.60, ARM_Y - 0.05, 0), '간판 걸이 고리');
  }
  buildInto(SA, signG, 'TavernSignPost');

  // swinging sign pivot
  const signPivot = new THREE.Group(); signPivot.name = 'Tavern_SignPivot'; signPivot.position.set(-0.60, ARM_Y - 0.06, 0); signG.add(signPivot);
  const SP = new PartAssembler(M);
  {
    for (const sx of [-0.35, 0.35]) {
      for (let k = 0; k < 3; k++) {
        const link = G_torus(0.032, 0.009, 5, 10);
        place(link, sx, -0.05 - k * 0.06, 0, Math.PI / 2, k % 2 ? Math.PI / 2 : 0, 0);
        SP.add('iron', link, '간판 사슬 고리');
      }
      SP.add('iron', place(G_cyl(0.008, 0.008, 0.045, 5, { tile: 0.2 }), sx, -0.215, 0), '간판 사슬 연결봉');
      SP.add('iron', place(G_torus(0.024, 0.009, 5, 10), sx, -0.245, 0), '간판 고리');
    }
    const BW = 0.94, BH = 0.70, BD = 0.055, BTOP = -0.255;
    const board = G_box(BW, BH, BD, { rawUV: true }); uvBoxFace(board, BW, BH); board.translate(0, BTOP - BH / 2, 0);
    SP.add('signboard', board, '간판 널빤지 (TANKARD)');
    const fr = 0.05;
    for (const sx of [-1, 1]) SP.add('oakDark', place(G_box(fr, BH + 0.10, BD + 0.03, { tile: 0.5 }), sx * (BW / 2 - fr / 2 + 0.035), BTOP - BH / 2, 0), '간판 테두리 (세로)');
    for (const sy of [0, 1]) SP.add('oakDark', place(G_box(BW + 0.07, fr, BD + 0.03, { tile: 0.5 }), 0, sy ? (BTOP - BH + fr / 2 - 0.035) : (BTOP - fr / 2 + 0.035), 0), '간판 테두리 (가로)');
    for (const sx of [-1, 1]) for (const sy of [0, 1]) SP.add('iron', place(G_box(0.11, 0.11, BD + 0.036, { tile: 0.3 }), sx * (BW / 2 - 0.035), sy ? (BTOP - BH + 0.035) : (BTOP - 0.035), 0), '간판 모서리 철판');
    SP.add('brass', place(G_sphere(0.036, 8, 6), 0, BTOP - BH - 0.085, 0), '간판 하단 황동 장식');
    SP.add('iron', place(G_cyl(0.012, 0.012, 0.06, 6, { tile: 0.2 }), 0, BTOP - BH - 0.04, 0), '간판 하단 연결봉');
  }
  buildInto(SP, signPivot, 'TavernSign');

  // hanging lantern pivot under arm near post
  const LAN_X = -0.20;
  const lanternPivot = new THREE.Group(); lanternPivot.name = 'Tavern_LanternPivot'; lanternPivot.position.set(LAN_X, ARM_Y - 0.035, 0); signG.add(lanternPivot);
  const LP = new PartAssembler(M);
  {
    for (let k = 0; k < 2; k++) { const link = G_torus(0.028, 0.008, 5, 10); place(link, 0, -0.04 - k * 0.052, 0, Math.PI / 2, k % 2 ? Math.PI / 2 : 0, 0); LP.add('iron', link, '랜턴 사슬'); }
    LP.add('iron', place(G_cyl(0.007, 0.007, 0.05, 5, { tile: 0.2 }), 0, -0.14, 0), '랜턴 사슬 연결봉');
    // lantern cap
    LP.add('iron', G_lathe([[0.035, -0.26], [0.11, -0.225], [0.13, -0.19], [0.05, -0.175], [0.02, -0.16]], 12, { tile: 0.3 }), '랜턴 상단 캡');
    LP.add('iron', place(G_torus(0.025, 0.008, 5, 10), 0, -0.165, 0), '랜턴 고리');
    // glass body (emissive warm)
    const glassMat = new THREE.MeshStandardMaterial({ name: 'tavern_lantern_glass', color: 0xffc878, emissive: 0xff9a3c, emissiveIntensity: 1.9, roughness: 0.25, metalness: 0.0, transparent: true, opacity: 0.82 });
    glassMat.userData.ownMaterial = true;
    M.__lanternglass = glassMat;
    const glass = G_cyl(0.095, 0.105, 0.24, 6, { tile: 0.5 }); glass.translate(0, -0.39, 0); LP.add('__lanternglass', glass, '랜턴 유리');
    // 4 corner iron posts
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + Math.PI / 4;
      LP.add('iron', place(G_box(0.018, 0.27, 0.018, { tile: 0.2 }), Math.cos(a) * 0.095, -0.39, Math.sin(a) * 0.095), '랜턴 기둥');
    }
    LP.add('iron', place(G_box(0.25, 0.035, 0.25, { tile: 0.3 }), 0, -0.525, 0), '랜턴 하단 판');
    LP.add('iron', place(G_sphere(0.028, 6, 6), 0, -0.555, 0), '랜턴 하단 꼭지');
    // candle inside
    LP.add('__candle', place(G_cyl(0.02, 0.022, 0.10, 8, { tile: 0.2 }), 0, -0.47, 0), '랜턴 양초');
  }
  buildInto(LP, lanternPivot, 'TavernLantern');
  const lanternLight = new THREE.PointLight(0xffa24a, 9.5, 7.5, 1.9); lanternLight.position.set(0, -0.39, 0); lanternLight.name = 'Tavern_LanternLight'; lanternPivot.add(lanternLight);
  const lanternGlow = new THREE.Sprite(glowSpriteMat(0xffa244, 0.6)); lanternGlow.position.set(0, -0.39, 0); lanternGlow.scale.set(1.25, 1.25, 1); lanternGlow.name = 'Tavern_LanternGlow'; lanternPivot.add(lanternGlow);
  const lanternFlame = new THREE.Mesh(G_sphere(0.024, 8, 6, { thetaLen: Math.PI }), candleFlameMat); lanternFlame.scale.set(0.8, 1.8, 0.8); lanternFlame.position.set(0, -0.405, 0); lanternFlame.name = 'Tavern_LanternFlame'; lanternPivot.add(lanternFlame);

  /* ── D. 장작 더미 — at (-2.05, 0, -0.05) — */

  const firewoodG = new THREE.Group(); firewoodG.name = 'Tavern_Firewood'; firewoodG.position.set(-2.12, 0, 0.02); group.add(firewoodG);
  const FA = new PartAssembler(M);
  {
    const rng = rng32(0xf1e0);
    const rows = [[4, 0.062], [3, 0.168], [2, 0.272]];
    for (let r = 0; r < rows.length; r++) {
      const n = rows[r][0], y = rows[r][1];
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.125 + (rng() - 0.5) * 0.012;
        const len = 0.56 + rng() * 0.08;
        const log = G_cyl(0.056 + rng() * 0.008, 0.058 + rng() * 0.008, len, 9, { tile: 0.5, keepRes: true });
        log.rotateX(Math.PI / 2); place(log, x, y, (rng() - 0.5) * 0.05, 0, 0, rng() * 0.3);
        FA.add('oak', log, '장작 통나무');
        const cap = G_disc(0.052, 9); cap.rotateX(0); cap.translate(x, y, len / 2 - 0.05); FA.add('oakDark', cap, '장작 단면');
      }
    }
  }
  buildInto(FA, firewoodG, 'TavernFirewood');

  /* ── E. 지붕 굴뚝 + 3D 연기 플룸 (Tavern roof chimney) — group local (-1.65, 0, -1.05) ── */
  const chimneyG = new THREE.Group(); chimneyG.name = 'Tavern_RoofChimney'; chimneyG.position.set(-1.65, 0, -1.05); group.add(chimneyG);
  const CHA = new PartAssembler(M);
  {
    CHA.add('ashlarDark', place(G_box(1.06, 0.52, 1.06, { tile: 1.4 }), 0, 0.26, 0), '굴뚝 하부 기초');
    CHA.add('ashlar', place(G_box(0.86, 3.05, 0.86, { tile: 1.5 }), 0, 2.04, 0), '굴뚝 몸통 (석조)');
    CHA.add('ashlarDark', place(G_box(0.94, 0.20, 0.94, { tile: 1.2 }), 0, 1.10, 0), '굴뚝 중간 띠');
    CHA.add('ashlarDark', place(G_box(0.94, 0.20, 0.94, { tile: 1.2 }), 0, 2.30, 0), '굴뚝 상부 띠');
    // slate shoulder roof cap
    const cap = G_loft([
      { y: 3.50, rx: 0.62, rz: 0.62, n: 4.2 }, { y: 3.70, rx: 0.46, rz: 0.46, n: 4.2 }, { y: 3.78, rx: 0.40, rz: 0.40, n: 4.2 }
    ], 12, { uTile: 2.0, vTile: 0.6 });
    CHA.add('ironDark', place(cap, 0, 0, 0), '굴뚝 슬레이트 어깨지붕');
    CHA.add('ashlar', place(G_box(1.02, 0.16, 1.02, { tile: 1.2 }), 0, 3.82, 0), '굴뚝 상단 판석');
    // two chimney pots
    for (const sx of [-0.24, 0.24]) {
      CHA.add('ashlarDark', place(G_lathe([[0.13, 0], [0.155, 0.06], [0.145, 0.30], [0.17, 0.38], [0.12, 0.42]], 10, { uTile: 1.6, vTile: 0.8, capTop: false }), sx, 3.90, 0), '굴뚝 연돌 (냄비굴뚝)');
      CHA.add('brass', place(G_torus(0.175, 0.013, 5, 14), sx, 4.285, 0, Math.PI / 2), '연돌 황동 테두리');
    }
    // iron wall hooks + hanging herb bundle
    CHA.add('iron', place(G_box(0.06, 0.18, 0.06, { tile: 0.3 }), 0.48, 2.62, 0.30), '굴뚝 철걸이');
    const herb = G_sphere(0.10, 8, 6); herb.scale(0.8, 1.5, 0.8); place(herb, 0.52, 2.36, 0.32);
    CHA.add('linen', herb, '굴뚝 걸이 약초 다발');
  }
  // small slate rooflet so the chimney reads as a roof chimney
  {
    for (const sz of [-1, 1]) {
      const slab = G_box(2.5, 0.09, 1.5, { tile: 1.2 });
      slab.rotateX(sz * 0.62); slab.translate(0, 3.34 - 0.06, sz * 1.02);
      CHA.add('ironDark', slab, '굴뚝 지붕 슬레이트');
    }
    CHA.add('ironDark', place(G_cyl(0.09, 0.09, 2.56, 6, { tile: 0.5 }), 0, 3.70, 0, 0, 0, Math.PI / 2), '지붕 용마루');
    for (const sx of [-1.22, 1.22]) CHA.add('oakDark', place(G_box(0.12, 1.45, 0.12, { tile: 0.5 }), sx, 3.05, 0), '지붕 박공 기둥');
  }
  buildInto(CHA, chimneyG, 'TavernChimney');
  const chimneySmoke = makeSmokePlume({
    origin: [0, 4.32, 0], count: 44, period: 7.8, wind: [0.50, 0, 0.80], rise: 4.2,
    size0: 0.44, size1: 2.9, alpha: 0.56, color: [0.64, 0.68, 0.76], seed: 4603, name: 'Tavern_ChimneySmoke'
  });
  chimneyG.add(chimneySmoke.points);

  /* ── animation ── */
  const lights = [
    { light: candleLight, base: candleLight.intensity, kind: 'candle' },
    { light: lanternLight, base: lanternLight.intensity, kind: 'lantern' }
  ];
  const state = { night: 1 };
  function update(t, dt) {
    const n = state.night;
    // sign swing (pendulum, slight damping flutter)
    signPivot.rotation.x = 0.105 * Math.sin(t * 1.28) + 0.038 * Math.sin(t * 2.37 + 1.1) + 0.012 * Math.sin(t * 3.9 + 0.3);
    signPivot.rotation.z = 0.012 * Math.sin(t * 0.9 + 0.4);
    // lantern sway
    lanternPivot.rotation.z = 0.055 * Math.sin(t * 1.12 + 0.5) + 0.018 * Math.sin(t * 2.1);
    lanternPivot.rotation.x = 0.03 * Math.sin(t * 0.95 + 1.2);
    // candle/torch flicker
    const fc = 0.86 + 0.10 * Math.sin(t * 11.3) + 0.05 * Math.sin(t * 17.1 + 0.7);
    candleLight.intensity = 3.4 * fc * (0.4 + 0.6 * n);
    candleFlame.scale.set(0.8 + 0.08 * Math.sin(t * 13.1), 1.9 + 0.25 * fc, 0.8);
    candleGlow.material.opacity = (0.45 + 0.25 * fc) * (0.5 + 0.5 * n);
    const fl = 0.84 + 0.11 * Math.sin(t * 8.7 + 1.0) + 0.06 * Math.sin(t * 14.3) + 0.03 * Math.sin(t * 5.1);
    lanternLight.intensity = 9.5 * fl * (0.42 + 0.58 * n);
    lanternGlow.scale.set(1.15 + 0.15 * fl, 1.15 + 0.15 * fl, 1);
    lanternGlow.material.opacity = (0.4 + 0.25 * fl) * (0.5 + 0.5 * n);
    lanternFlame.scale.set(0.8, 1.8 + 0.25 * fl, 0.8);
    glassMatOpacity(0.62 + 0.24 * fl * (0.6 + 0.4 * n));
    chimneySmoke.state.night = n; chimneySmoke.update(t);
  }
  let _glassMat = null;
  function glassMatOpacity(o) { if (!_glassMat) _glassMat = M.__lanternglass; if (_glassMat) { _glassMat.emissiveIntensity = 1.0 + o * 1.6; _glassMat.opacity = 0.62 + o * 0.25; } }
  update(0, 1 / 60);

  const handle = {
    group, name: 'tavern_props_v4', stats: triStats(group), lights, spec: TAVERN_PROPS_SPEC,
    parts: { barrelLarge: b1G, barrelMedium: b2G, barrelTapped: b3G, barrelStand: standG, tableSet: tableG, candle: candleG, signPost: signG, signPivot, lanternPivot, firewood: firewoodG, chimney: chimneyG, chimneySmoke: chimneySmoke.points },
    update: function (t, dt) { update(t, dt); },
    setNight: function (v) { state.night = clamp(v, 0, 1); },
    setLightsVisible: function (v) { candleLight.visible = !!v; lanternLight.visible = !!v; },
    dispose: function () { disposeObject(group); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

/* ─────────── 보랏빛 균열 포탈 텍스처 (canvas → additive) ─────────── */
const _riftTex = {};
function riftTex(kind) {
  if (_riftTex[kind]) return _riftTex[kind];
  const w = 512, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, w, h); ctx.save(); ctx.translate(w / 2, h / 2);
  const rnd = rng32(kind === 'core' ? 0x71f7 : 0x71f8);
  if (kind === 'core') {
    // jagged rift crack: luminous violet body + white-hot core
    function halfSide(dir, amp, len, n) { const pts = []; for (let i = 0; i <= n; i++) { const f = i / n; const y = -len + 2 * len * f; const env = Math.pow(Math.sin(f * Math.PI), 0.55); pts.push([dir * env * (amp * (0.55 + 0.45 * rnd())) + (rnd() - 0.5) * 22 * env, y]); } return pts; }
    function poly(amp, len, n) {
      const R = halfSide(1, amp, len, n), L = halfSide(-1, amp, len, n).reverse();
      ctx.beginPath(); ctx.moveTo(R[0][0], R[0][1]); for (let i = 1; i < R.length; i++) ctx.lineTo(R[i][0], R[i][1]); for (let i = 0; i < L.length; i++) ctx.lineTo(L[i][0], L[i][1]); ctx.closePath();
    }
    ctx.shadowColor = '#b070ff'; ctx.shadowBlur = 42;
    let g = ctx.createLinearGradient(0, -230, 0, 230);
    g.addColorStop(0, 'rgba(150,90,255,0)'); g.addColorStop(0.14, 'rgba(186,120,255,0.95)'); g.addColorStop(0.5, 'rgba(214,170,255,1)'); g.addColorStop(0.86, 'rgba(170,100,255,0.95)'); g.addColorStop(1, 'rgba(120,60,230,0)');
    poly(78, 232, 14); ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = '#f0e0ff'; ctx.shadowBlur = 26;
    g = ctx.createLinearGradient(0, -210, 0, 210);
    g.addColorStop(0, 'rgba(240,225,255,0)'); g.addColorStop(0.2, 'rgba(246,236,255,1)'); g.addColorStop(0.5, 'rgba(255,252,255,1)'); g.addColorStop(0.8, 'rgba(240,225,255,1)'); g.addColorStop(1, 'rgba(220,190,255,0)');
    poly(34, 214, 14); ctx.fillStyle = g; ctx.fill();
    // lightning branches
    ctx.shadowColor = '#c79bff'; ctx.shadowBlur = 18; ctx.strokeStyle = 'rgba(228,200,255,0.92)'; ctx.lineCap = 'round'; ctx.lineJoin = 'miter';
    for (let b = 0; b < 9; b++) {
      let x = 0, y = (rnd() - 0.5) * 300, ang = (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.9;
      ctx.lineWidth = 2.5 + rnd() * 4; ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 7; s++) { ang += (rnd() - 0.5) * 1.1; const len = 18 + rnd() * 36; x += Math.cos(ang) * len; y += Math.sin(ang) * len; if (Math.abs(x) > 220 || Math.abs(y) > 240) break; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  } else {
    // swirling ellipse arcs
    ctx.shadowColor = '#8a5cff'; ctx.shadowBlur = 14; ctx.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      ctx.save(); ctx.rotate(k * 0.55 + 0.2);
      ctx.strokeStyle = k % 2 ? 'rgba(150,205,255,0.85)' : 'rgba(190,130,255,0.9)';
      ctx.lineWidth = 4 + (k % 3) * 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 168 + k * 11, 62 + k * 7, 0, 0.3 + k * 0.4, 0.3 + k * 0.4 + Math.PI * (1.1 + 0.2 * (k % 2))); ctx.stroke();
      ctx.restore();
    }
    for (let k = 0; k < 26; k++) { const a = rnd() * TAU, r = 70 + rnd() * 150; ctx.fillStyle = k % 2 ? 'rgba(220,190,255,0.9)' : 'rgba(160,210,255,0.8)'; ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r * 0.55, 2 + rnd() * 4, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
  _riftTex[kind] = canvasTexture(c);
  return _riftTex[kind];
}
function riftHaloMat(opacity) {
  const m = new THREE.SpriteMaterial({ map: ownedCanvasTexture(radialGlowCanvas(128, [[0, 'rgba(232,214,255,0.95)'], [0.28, 'rgba(165,105,255,0.62)'], [0.62, 'rgba(105,55,230,0.24)'], [1, 'rgba(60,20,140,0)']])), color: 0xffffff, transparent: true, opacity: opacity === undefined ? 0.6 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  return m;
}

/* ═══════════════════════════════════════════════════════════════
   ③ 성문/광장 — GATE PROPS (gothic pillars + arch + banners + torches)
   ═══════════════════════════════════════════════════════════════ */
export const GATE_PROPS_SPEC = Object.freeze({
  id: 'gate_props_v4', title: '성문/광장 소품 v4.1',
  parts: ['고딕 석조 기둥 2(세장 클러스터 기둥·주두·첨탑)', '고딕 포인트 아치+종석', '펄럭이는 길드 깃발 2(정점 변위 천 시뮬)', '실시간 횃불 불꽃 파티클 2(카드 화염+불티 36+점광원)'],
  textures: ['ashlar', 'iron', 'brass', 'oak', 'banner', 'rune'], maxLights: 2
});

export function createGateProps(opts = {}) {
  const M = propMats();
  const group = new THREE.Group(); group.name = 'place_gate_props_v4'; group.userData.assetId = 'gate_props_v4';
  const statSum = { tris: 0, verts: 0, meshes: 0 };
  function buildInto(pa, grp, prefix) { const st = pa.build(grp, { prefix: prefix }); statSum.tris += st.tris; statSum.verts += st.verts; statSum.meshes += st.meshes; return st; }

  const PX = 1.62, CAP_Y = 4.12;

  /* ── A. 고딕 석조 기둥 ×2 ── */
  const pillars = [];
  for (const side of [-1, 1]) {
    const pg = new THREE.Group(); pg.name = 'Gate_Pillar_' + (side < 0 ? 'L' : 'R'); pg.position.set(side * PX, 0, 0); group.add(pg);
    const pa = new PartAssembler(M);
    // octagonal stepped plinth
    pa.add('ashlar', place(G_cyl(0.66, 0.80, 0.28, 8, { tile: 1.6 }), 0, 0.14, 0, 0, Math.PI / 8, 0), '기둥 팔각 기단 1');
    pa.add('ashlarDark', place(G_cyl(0.54, 0.66, 0.20, 8, { tile: 1.6 }), 0, 0.38, 0, 0, Math.PI / 8, 0), '기둥 팔각 기단 2');
    pa.add('ashlar', place(G_cyl(0.48, 0.54, 0.14, 12, { tile: 1.4 }), 0, 0.55, 0), '기둥 받침대');
    pa.add('ashlar', place(G_torus(0.50, 0.055, 7, 22), 0, 0.64, 0, Math.PI / 2), '기둥 밑둥 둥근 띠');
    // clustered shaft: central + 4 engaged + 4 diagonal
    const SH0 = 0.70, SH1 = 3.52, SHH = SH1 - SH0, SHC = (SH0 + SH1) / 2;
    pa.add('ashlar', place(G_cyl(0.27, 0.31, SHH, 14, { tile: 1.2 }), 0, SHC, 0), '기둥 중심 샤프트');
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      pa.add('ashlar', place(G_cyl(0.105, 0.118, SHH, 10, { tile: 1.1 }), Math.cos(a) * 0.285, SHC, Math.sin(a) * 0.285), '기둥 부착 세장주');
      const a2 = a + Math.PI / 4;
      pa.add('ashlarDark', place(G_cyl(0.078, 0.088, SHH, 8, { tile: 1.0 }), Math.cos(a2) * 0.255, SHC, Math.sin(a2) * 0.255), '기둥 대각 세장주');
    }
    // annulet rings
    pa.add('brass', place(G_torus(0.335, 0.038, 7, 26), 0, 2.20, 0, Math.PI / 2), '기둥 황동 안누레트');
    pa.add('ashlarDark', place(G_cyl(0.40, 0.42, 0.12, 12, { tile: 1.2 }), 0, 1.05, 0), '기둥 하부 띠');
    pa.add('ashlarDark', place(G_cyl(0.39, 0.41, 0.12, 12, { tile: 1.2 }), 0, 3.30, 0), '기둥 상부 띠');
    // capital: flared bell + abacus + crockets
    const cap = G_lathe([[0.36, 3.52], [0.40, 3.58], [0.47, 3.70], [0.54, 3.86], [0.60, 3.98], [0.66, 4.04]], 12, { uTile: 2.2, vTile: 1.2, n: 6 });
    pa.add('ashlar', cap, '기둥 주두 (플레어)');
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU + Math.PI / 8;
      const leaf = G_sphere(0.085, 8, 6); leaf.scale(0.9, 0.7, 1.4);
      place(leaf, Math.cos(a) * 0.52, 3.95 + (k % 2) * 0.05, Math.sin(a) * 0.52, 0.5, -a + Math.PI / 2, 0);
      pa.add('ashlarDark', leaf, '주두 잎 장식 (크로켓)');
    }
    pa.add('ashlarDark', place(G_box(1.24, 0.15, 1.24, { tile: 1.4 }), 0, CAP_Y + 0.075, 0), '기둥 아바쿠스');
    // pinnacle spire
    const spire = G_loft([
      { y: CAP_Y + 0.15, rx: 0.50, rz: 0.50, n: 4 },
      { y: CAP_Y + 0.30, rx: 0.36, rz: 0.36, n: 4 },
      { y: CAP_Y + 0.72, rx: 0.20, rz: 0.20, n: 4 },
      { y: CAP_Y + 1.20, rx: 0.075, rz: 0.075, n: 4 },
      { y: CAP_Y + 1.46, rx: 0.022, rz: 0.022, n: 4 }
    ], 12, { uTile: 2.0, vTile: 2.4, capTop: true });
    spire.rotateY(Math.PI / 4);
    pa.add('ashlar', spire, '기둥 첨탑 (피나클)');
    pa.add('brass', place(G_sphere(0.055, 10, 8), 0, CAP_Y + 1.50, 0), '첨탑 황동 구슬');
    pa.add('brass', place(G_cyl(0.008, 0.028, 0.30, 6, { tile: 0.2 }), 0, CAP_Y + 1.66, 0), '첨탑 황동 뾰족장식');
    buildInto(pa, pg, 'GatePillar' + (side < 0 ? 'L' : 'R'));
    pillars.push(pg);
  }

  /* ── B. 고딕 포인트 아치 + 종석 ── */
  const archG = new THREE.Group(); archG.name = 'Gate_Arch'; group.add(archG);
  const W_OUT = 3.36, W_IN = 2.46;
  {
    const pa = new PartAssembler(M);
    const ring = archRingGeo(W_OUT, W_IN, 0.55, 0.56, { tile: 1.7 });
    place(ring, 0, CAP_Y + 0.15, 0);
    pa.add('ashlar', ring, '고딕 포인트 아치 (보우소아)');
    // inner archivolt trim (thin brass-ish stone band)
    const ring2 = archRingGeo(W_IN + 0.22, W_IN - 0.04, 0.55, 0.14, { tile: 1.2 });
    place(ring2, 0, CAP_Y + 0.15, 0.30);
    pa.add('ashlarDark', ring2, '아치 내부 장식 테두리');
    const apexOut = CAP_Y + 0.15 + 0.55 + archRise(W_OUT); // ≈ 6.9
    pa.add('ashlarDark', place(G_box(0.34, 0.46, 0.70, { tile: 1.3 }), 0, apexOut - 0.22, 0), '아치 종석');
    pa.add('brass', place(G_roundBox(0.26, 0.34, 0.07, 0.05), 0, apexOut - 0.22, 0.37), '종석 황동 방패');
    pa.add('rune', place(G_roundBox(0.15, 0.20, 0.05, 0.03), 0, apexOut - 0.22, 0.41), '종석 룬 각인');
    // banner rods (iron) in front of the arch
    for (const bx of [-1.02, 1.02]) {
      pa.add('iron', place(G_cyl(0.028, 0.028, 1.18, 8, { tile: 0.4 }), bx, 5.22, 0.36, 0, 0, Math.PI / 2), '깃발 걸이 철봉');
      for (const ex of [-0.52, 0.52]) pa.add('iron', place(G_cyl(0.018, 0.018, 0.34, 6, { tile: 0.3 }), bx + ex, 5.22, 0.26, Math.PI / 2), '깃발 철봉 지지대');
    }
    buildInto(pa, archG, 'GateArch');
  }

  /* ── C. 펄럭이는 길드 깃발 2 (CPU 정점 변위) ── */
  const clothMat = getTownMaterial('banner', { name: 'gateCloth', env: 0.16, ns: 1.15, side: THREE.DoubleSide });
  const banners = [];
  for (const side of [-1, 1]) {
    const bx = side * 1.02, TOP_Y = 5.20, Z0 = 0.385;
    const BW = 0.86, BL = 2.50, NOTCH = 0.42;
    const NU = 8, NV = 16;
    const geo = G_sheet(function (u, v) {
      const notch = NOTCH * (1 - Math.abs(2 * u - 1));
      const L = BL - notch * v;               // swallowtail: center bottom shorter
      return [(u - 0.5) * BW, -v * L, 0];
    }, NU, NV, { keepRes: true, uTile: 1.0, vTile: BL / 0.86 });
    const mesh = new THREE.Mesh(geo, clothMat);
    mesh.position.set(bx, TOP_Y, Z0);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = 'Gate_Banner_' + (side < 0 ? 'L' : 'R');
    archG.add(mesh);
    // top hem iron rod through sleeve
    const pa2 = new PartAssembler(M);
    pa2.add('iron', place(G_cyl(0.018, 0.018, BW + 0.10, 6, { tile: 0.3 }), bx, TOP_Y + 0.01, Z0 + 0.005, 0, 0, Math.PI / 2), '깃발 상단 봉');
    buildInto(pa2, archG, 'GateBannerRod' + (side < 0 ? 'L' : 'R'));
    const base = new Float32Array(geo.attributes.position.array);
    banners.push({ mesh, geo, base, side, phase: side < 0 ? 0 : 1.9, w: BW, l: BL });
  }

  /* ── D. 실시간 횃불 불꽃 파티클 (기둥 앞면 ×2) ── */
  const torches = [];
  const anchors = [];
  for (const side of [-1, 1]) {
    const tg = new THREE.Group(); tg.name = 'Gate_Torch_' + (side < 0 ? 'L' : 'R');
    tg.position.set(side * (PX - 0.34), 2.62, 0.34); tg.rotation.y = -side * 0.42; group.add(tg);
    const pa = new PartAssembler(M);
    pa.add('iron', place(G_box(0.17, 0.28, 0.05, { tile: 0.4 }), 0, 0, 0.0), '횃불 벽 브래킷 판');
    pa.add('iron', G_taper([[0, 0.06, 0.02], [0, 0.02, 0.16], [0, 0.07, 0.30], [0, 0.14, 0.36]], function (t) { return 0.030 - 0.008 * t; }, { seg: 12, rad: 6 }), '횃불 브래킷 팔');
    pa.add('iron', G_lathe([[0.055, 0], [0.09, 0.035], [0.105, 0.11], [0.10, 0.135]], 12, { tile: 0.4 }), '횃불 철제 화로');
    // tilted torch shaft with oil-soaked head
    const shaft = G_cyl(0.034, 0.044, 0.46, 9, { tile: 0.5, keepRes: true }); shaft.rotateX(0.22); place(shaft, 0, 0.32, 0.35);
    pa.add('oakDark', shaft, '횃불 자루');
    pa.add('leather', place(G_torus(0.042, 0.014, 5, 12), 0, 0.20, 0.42, Math.PI / 2 + 0.22), '횃불 가죽 감개');
    buildInto(pa, tg, 'GateTorch' + (side < 0 ? 'L' : 'R'));
    // flame anchor local (0, 0.52, 0.43) → world (gate-group) coords
    const ax = tg.position.x + Math.sin(-side * 0.42) * 0.43, ay = tg.position.y + 0.52, az = tg.position.z + Math.cos(-side * 0.42) * 0.43;
    anchors.push([ax, ay, az]);
    // flame cards
    const fl = new THREE.Group(); fl.position.set(0, 0.52, 0.43); tg.add(fl);
    const fmA = flameCardMat(0xffb052, 0.95), fmB = flameCardMat(0xff7e24, 0.85);
    const cards = [];
    for (let a = 0; a < 3; a++) {
      const g = new THREE.PlaneGeometry(0.34, 0.58, 1, 2); g.translate(0, 0.29, 0);
      const m = new THREE.Mesh(g, a === 0 ? fmA : fmB); m.rotation.y = a * Math.PI / 3; fl.add(m); cards.push(m);
    }
    const glow = new THREE.Sprite(glowSpriteMat(0xff9a3c, 0.7)); glow.position.set(0, 0.30, 0); glow.scale.set(1.5, 1.5, 1); fl.add(glow);
    const light = new THREE.PointLight(0xff9440, 17, 10, 1.85); light.position.set(0, 0.42, 0.10); tg.add(light);
    torches.push({ tg, fl, cards, glow, light, side, anchor: anchors[anchors.length - 1] });
  }

  /* torch spark particles — gate-group space */
  const torchSparks = makeParticles({
    count: 36, sizeScale: 240, name: 'Gate_TorchSparks',
    spawn: function (p, i, t) {
      const a = anchors[i % 2];
      p.x = a[0] + (hash2(i, Math.floor(t * 7), 3) - 0.5) * 0.10;
      p.y = a[1] + (hash2(i, Math.floor(t * 7), 5) - 0.5) * 0.08;
      p.z = a[2] + (hash2(i, Math.floor(t * 7), 7) - 0.5) * 0.10;
      p.vx = (hash2(i, Math.floor(t * 7), 11) - 0.5) * 0.45;
      p.vy = 0.55 + hash2(i, Math.floor(t * 7), 13) * 0.95;
      p.vz = (hash2(i, Math.floor(t * 7), 17) - 0.5) * 0.45;
      p.max = 0.55 + hash2(i, Math.floor(t * 7), 19) * 0.75;
      p.life = p.max;
      p.sz = 0.05 + hash2(i, Math.floor(t * 7), 23) * 0.085;
      const hot = hash2(i, Math.floor(t * 7), 29);
      p.r = 1.0; p.g = 0.62 + 0.25 * hot; p.b = 0.16 + 0.20 * hot;
    },
    step: function (p, dt, t) {
      p.x += p.vx * dt + Math.sin(t * 5 + p.seed) * 0.12 * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt + Math.cos(t * 4.3 + p.seed) * 0.12 * dt;
      p.vy *= (1 - 0.9 * dt);
    },
    fade: function (f) { return Math.min(1, f * 2.2) * (0.35 + 0.65 * f); }
  });
  group.add(torchSparks.points);

  /* ── E. 성벽 날개 + 성벽 위 횃불 화로 (wall wings + wall-top fire braziers) ── */
  const braziers = [];
  {
    const wa = new PartAssembler(M);
    for (const side of [-1, 1]) {
      const cx = side * 2.84;
      wa.add('ashlar', place(G_box(1.66, 2.30, 0.62, { tile: 1.7 }), cx, 1.15, 0), '성벽 날개');
      wa.add('ashlarDark', place(G_box(1.9, 0.34, 0.82, { tile: 1.6 }), cx, 0.17, 0), '성벽 기단');
      for (const mx of [-0.54, 0, 0.54]) wa.add('ashlar', place(G_box(0.34, 0.38, 0.66, { tile: 1.4 }), cx + mx, 2.49, 0), '성가퀴 (크레넬)');
      // outer end buttress pier
      wa.add('ashlar', place(G_box(0.48, 3.00, 0.76, { tile: 1.6 }), side * 3.78, 1.50, 0), '성벽 끝 부벽');
      wa.add('ashlarDark', place(G_box(0.60, 0.24, 0.88, { tile: 1.5 }), side * 3.78, 3.12, 0), '부벽 상단 판석');
      // narrow arrow slit
      wa.add('ironDark', place(G_box(0.10, 0.62, 0.06, { tile: 0.3 }), side * 3.78, 1.95, 0.39), '성벽 화살 구멍');
    }
    buildInto(wa, group, 'GateWall');
  }
  for (const side of [-1, 1]) {
    const bx = side * 2.70;
    const tg = new THREE.Group(); tg.name = 'Gate_Brazier_' + (side < 0 ? 'L' : 'R'); tg.position.set(bx, 0, 0); group.add(tg);
    const pa = new PartAssembler(M);
    pa.add('ashlarDark', place(G_box(0.74, 0.16, 0.74, { tile: 1.2 }), 0, 2.40, 0), '화로 받침 판석');
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + 0.5;
      pa.add('iron', G_taper([[Math.cos(a) * 0.24, 2.47, Math.sin(a) * 0.24], [Math.cos(a) * 0.20, 2.66, Math.sin(a) * 0.20], [Math.cos(a) * 0.10, 2.84, Math.sin(a) * 0.10]], function (t) { return 0.032 - 0.010 * t; }, { seg: 6, rad: 5 }), '화로 삼각 지지대');
    }
    pa.add('iron', G_lathe([[0.16, 2.80], [0.30, 2.88], [0.40, 3.04], [0.44, 3.16], [0.47, 3.20], [0.40, 3.22]], 14, { uTile: 2.4, vTile: 1.0 }), '성벽 화로 철제 바구니');
    pa.add('brass', place(G_torus(0.465, 0.022, 5, 18), 0, 3.19, 0, Math.PI / 2), '화로 황동 테두리');
    buildInto(pa, tg, 'GateBrazier' + (side < 0 ? 'L' : 'R'));
    // glowing coals + flames + glow + light
    const rng = rng32(0xb2a2 + (side > 0 ? 7 : 0));
    const coalGeos = [];
    for (let i = 0; i < 10; i++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.28;
      const g = G_ico(0.045 + rng() * 0.035, 1); g.scale(1.2, 0.75, 1.1); place(g, Math.cos(a) * rr, 3.14 + (1 - rr / 0.28) * 0.07, Math.sin(a) * rr, rng() * 3, rng() * 3, rng() * 3);
      coalGeos.push(g);
    }
    const cmat = new THREE.MeshStandardMaterial({ name: 'gate_coal_' + side, color: 0x2a1206, emissive: 0xff5a12, emissiveIntensity: 2.3, roughness: 0.9, metalness: 0.05 });
    cmat.userData.ownMaterial = true;
    const cmesh = new THREE.Mesh(mergeGeos(coalGeos), cmat); cmesh.name = 'Gate_BrazierCoals_' + (side < 0 ? 'L' : 'R'); cmesh.castShadow = false; tg.add(cmesh);
    const fl = new THREE.Group(); fl.position.set(0, 3.20, 0); tg.add(fl);
    const fmA = flameCardMat(0xffb052, 0.95), fmB = flameCardMat(0xff7e24, 0.85);
    const cards = [];
    for (let a = 0; a < 3; a++) { const g = new THREE.PlaneGeometry(0.72, 1.16, 1, 2); g.translate(0, 0.58, 0); const m = new THREE.Mesh(g, a === 0 ? fmA : fmB); m.rotation.y = a * Math.PI / 3; fl.add(m); cards.push(m); }
    const glow = new THREE.Sprite(glowSpriteMat(0xff9a3c, 0.72)); glow.position.set(0, 0.52, 0); glow.scale.set(2.4, 2.4, 1); fl.add(glow);
    const light = new THREE.PointLight(0xff8a38, 22, 13, 1.82); light.position.set(0, 3.75, 0.15); tg.add(light);
    braziers.push({ tg, fl, cards, glow, light, cmat, side, anchor: [bx, 3.36, 0] });
  }
  const brazierAnchors = braziers.map(function (b) { return b.anchor; });
  const brazierSparks = makeParticles({
    count: 30, sizeScale: 240, name: 'Gate_BrazierSparks',
    spawn: function (p, i, t) {
      const a = brazierAnchors[i % 2], k0 = Math.floor(t * 7) * 29 + i * 19;
      p.x = a[0] + (hash2(k0, 1, 3) - 0.5) * 0.30; p.y = a[1] + (hash2(k0, 2, 5) - 0.5) * 0.10; p.z = a[2] + (hash2(k0, 3, 7) - 0.5) * 0.30;
      p.vx = (hash2(k0, 4, 11) - 0.5) * 0.55; p.vy = 0.7 + hash2(k0, 5, 13) * 1.15; p.vz = (hash2(k0, 6, 17) - 0.5) * 0.55;
      p.max = 0.6 + hash2(k0, 7, 19) * 0.9; p.life = p.max; p.sz = 0.05 + hash2(k0, 8, 23) * 0.085;
      const hot = hash2(k0, 9, 29); p.r = 1.0; p.g = 0.6 + 0.28 * hot; p.b = 0.14 + 0.2 * hot;
    },
    step: function (p, dt, t) { p.x += p.vx * dt + Math.sin(t * 4.6 + p.seed) * 0.14 * dt; p.y += p.vy * dt; p.z += p.vz * dt + Math.cos(t * 4.0 + p.seed) * 0.14 * dt; p.vy *= (1 - 0.88 * dt); },
    fade: function (f) { return Math.min(1, f * 2.2) * (0.35 + 0.65 * f); }
  });
  group.add(brazierSparks.points);

  /* ── F. 성채 + 상단 보랏빛 균열 포탈 (citadel keep + purple rift portal) — group local z = -2.95 ── */
  const keepG = new THREE.Group(); keepG.name = 'Gate_CitadelKeep'; keepG.position.set(0, 0, -2.95); group.add(keepG);
  {
    const ka = new PartAssembler(M);
    // main keep wall block
    ka.add('ashlarDark', place(G_box(4.9, 7.0, 2.0, { tile: 2.2 }), 0, 3.5, 0), '성채 본관 (키프)');
    for (let i = 0; i < 5; i++) ka.add('ashlarDark', place(G_box(0.56, 0.52, 2.04, { tile: 1.8 }), -2.06 + i * 1.03, 7.26, 0), '성채 성가퀴');
    ka.add('ashlar', place(G_box(5.1, 0.26, 2.2, { tile: 2.0 }), 0, 7.02, 0), '성채 상단 띠');
    ka.add('ashlarDark', place(G_box(5.3, 0.5, 2.4, { tile: 2.0 }), 0, 0.25, 0), '성채 기단');
    // two corner towers with conical roofs
    for (const sx of [-1, 1]) {
      ka.add('ashlar', place(G_cyl(0.92, 1.06, 8.8, 10, { tile: 1.8 }), sx * 2.72, 4.4, 0.1), '성채 모서리 탑');
      ka.add('ashlarDark', place(G_cyl(1.12, 1.12, 0.3, 10, { tile: 1.6 }), sx * 2.72, 8.9, 0.1), '탑 상단 띠');
      const roof = G_lathe([[1.22, 0], [0.90, 0.7], [0.46, 1.7], [0.05, 2.55]], 10, { uTile: 2.0, vTile: 1.8, capTop: true });
      ka.add('ironDark', place(roof, sx * 2.72, 9.05, 0.1), '탑 원추 지붕 (슬레이트)');
      ka.add('brass', place(G_sphere(0.07, 8, 6), sx * 2.72, 11.68, 0.1), '탑 첨탑 황동 구슬');
      // glowing rune windows on towers + keep face
      ka.add('rune', place(G_box(0.16, 0.62, 0.06, { tile: 0.5 }), sx * 2.72, 6.3, 1.0), '탑 룬 창');
      ka.add('rune', place(G_box(0.16, 0.55, 0.06, { tile: 0.5 }), sx * 1.55, 5.55, 1.02), '성채 룬 창');
    }
    ka.add('rune', place(G_box(0.20, 0.9, 0.06, { tile: 0.5 }), 0, 3.55, 1.02), '성채 중앙 룬 창');
    buildInto(ka, keepG, 'GateKeep');
  }
  // purple rift portal above the keep
  const riftG = new THREE.Group(); riftG.name = 'Gate_RiftPortal'; riftG.position.set(0, 10.15, 1.35); keepG.add(riftG);
  const riftCoreMat = new THREE.MeshBasicMaterial({ map: riftTex('core'), color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  riftCoreMat.userData.ownMaterial = true;
  const riftSwirlMat = new THREE.MeshBasicMaterial({ map: riftTex('swirl'), color: 0xcdb4ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  riftSwirlMat.userData.ownMaterial = true;
  {
    const core = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 5.4), riftCoreMat); core.name = 'Gate_RiftCore'; riftG.add(core);
    const swirl = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), riftSwirlMat); swirl.position.z = 0.06; swirl.name = 'Gate_RiftSwirl'; riftG.add(swirl);
    const haloMat = riftHaloMat(0.62); haloMat.userData.ownMaterial = true;
    const halo = new THREE.Sprite(haloMat); halo.scale.set(7.6, 8.8, 1); halo.position.z = -0.12; halo.name = 'Gate_RiftHalo'; riftG.add(halo);
    const halo2Mat = riftHaloMat(0.55); halo2Mat.userData.ownMaterial = true;
    const halo2 = new THREE.Sprite(halo2Mat); halo2.scale.set(2.6, 4.2, 1); halo2.position.z = 0.1; halo2.name = 'Gate_RiftHaloInner'; riftG.add(halo2);
    riftG.userData.swirl = swirl; riftG.userData.halo = halo; riftG.userData.halo2 = halo2;
  }
  const riftLight = new THREE.PointLight(0x9a5cff, 48, 26, 1.7); riftLight.position.set(0, 10.3, 2.9); riftLight.name = 'Gate_RiftLight'; keepG.add(riftLight);
  const riftParticles = makeParticles({
    count: 30, sizeScale: 250, name: 'Gate_RiftParticles',
    spawn: function (p, i, t) {
      const k0 = Math.floor(t * 3) * 13 + i * 23;
      const a = hash2(k0, 1, 41) * TAU, rr = 0.7 + hash2(k0, 2, 43) * 1.5;
      p.x = Math.cos(a) * rr * 0.72; p.y = (hash2(k0, 3, 47) - 0.5) * 3.2; p.z = 0.2 + (hash2(k0, 4, 53) - 0.5) * 0.6;
      p.vx = -Math.cos(a) * 0.22; p.vy = 0.12 + hash2(k0, 5, 59) * 0.35; p.vz = (hash2(k0, 6, 61) - 0.5) * 0.12;
      p.max = 1.4 + hash2(k0, 7, 67) * 1.6; p.life = p.max; p.sz = 0.07 + hash2(k0, 8, 71) * 0.11;
      const cool = hash2(k0, 9, 73); p.r = 0.66 + 0.25 * cool; p.g = 0.36 + 0.28 * cool; p.b = 1.0;
    },
    step: function (p, dt, t) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; },
    fade: function (f) { return Math.sin(Math.min(1, f) * Math.PI) * 0.9; }
  });
  riftG.add(riftParticles.points);
  // rift smoke-like violet glow pool light spill? (all via riftLight)

  /* ── animation ── */
  const lights = torches.map(function (tr) { return { light: tr.light, base: tr.light.intensity, kind: 'torch' }; })
    .concat(braziers.map(function (b) { return { light: b.light, base: b.light.intensity, kind: 'brazier' }; }))
    .concat([{ light: riftLight, base: riftLight.intensity, kind: 'rift' }]);
  const state = { night: 1 };
  function update(t, dt) {
    const n = state.night;
    // banner cloth wave
    for (let b = 0; b < banners.length; b++) {
      const B = banners[b], pos = B.geo.attributes.position.array, base = B.base;
      for (let i = 0; i < pos.length; i += 3) {
        const x = base[i], y = base[i + 1];
        const v = clamp(-y / B.l, 0, 1);          // 0 top → 1 bottom
        const u = x / B.w + 0.5;
        const amp = 0.035 + 0.19 * Math.pow(v, 1.35);
        const w1 = Math.sin(v * 5.2 - t * 2.35 + B.phase + u * 1.4);
        const w2 = Math.sin(v * 9.1 - t * 4.1 + B.phase * 1.7 + u * 2.1);
        const w3 = Math.sin(t * 1.15 + B.phase + u * 1.2);
        pos[i] = x + (0.035 * v * v) * w3;
        pos[i + 1] = y + 0.012 * v * Math.sin(t * 1.7 + B.phase + u * 2.0);
        pos[i + 2] = (amp * (0.72 * w1 + 0.28 * w2)) + 0.05 * v * w3;
      }
      B.geo.attributes.position.needsUpdate = true;
      B.geo.computeVertexNormals();
    }
    // torches
    for (let i = 0; i < torches.length; i++) {
      const tr = torches[i];
      const fl = 0.82 + 0.12 * Math.sin(t * 8.3 + i * 2.1) + 0.07 * Math.sin(t * 13.7 + i) + 0.05 * Math.sin(t * 4.7 + i * 0.7);
      tr.light.intensity = 17 * fl * (0.42 + 0.58 * n);
      const w = 0.9 + 0.16 * Math.sin(t * 7.4 + i) + 0.06 * Math.sin(t * 12.9);
      const h = 0.9 + 0.22 * Math.sin(t * 6.3 + i * 1.4) + 0.1 * Math.sin(t * 11.7 + i);
      tr.fl.scale.set(w, h, w);
      tr.fl.rotation.y = 0.35 * Math.sin(t * 1.4 + i * 1.3);
      tr.fl.position.x = 0.02 * Math.sin(t * 5.5 + i);
      tr.glow.scale.set(1.35 + 0.25 * fl, 1.35 + 0.25 * fl, 1);
      tr.glow.material.opacity = (0.5 + 0.25 * fl) * (0.55 + 0.45 * n);
    }
    torchSparks.update(t, dt);
    // wall-top braziers
    for (let i = 0; i < braziers.length; i++) {
      const bz = braziers[i];
      const flb = 0.8 + 0.13 * Math.sin(t * 8.9 + i * 1.9 + 0.6) + 0.07 * Math.sin(t * 14.3 + i * 0.8) + 0.05 * Math.sin(t * 4.4);
      bz.light.intensity = 22 * flb * (0.42 + 0.58 * n);
      bz.cmat.emissiveIntensity = (1.4 + 0.9 * flb) * (0.55 + 0.45 * n);
      const w = 0.9 + 0.15 * Math.sin(t * 7.1 + i * 1.7) + 0.06 * Math.sin(t * 12.3);
      const h = 0.9 + 0.22 * Math.sin(t * 6.7 + i * 1.2) + 0.1 * Math.sin(t * 11.1 + i);
      bz.fl.scale.set(w, h, w); bz.fl.rotation.y = 0.3 * Math.sin(t * 1.3 + i * 1.1); bz.fl.position.x = 0.03 * Math.sin(t * 5.2 + i);
      bz.glow.scale.set(2.2 + 0.35 * flb, 2.2 + 0.35 * flb, 1); bz.glow.material.opacity = (0.48 + 0.26 * flb) * (0.5 + 0.5 * n);
    }
    brazierSparks.update(t, dt);
    // purple rift portal
    const rp = 0.86 + 0.14 * Math.sin(t * 1.6) + 0.05 * Math.sin(t * 4.1 + 0.6);
    riftSwirlMat.opacity = (0.35 + 0.42 * n) * rp;
    riftCoreMat.opacity = (0.62 + 0.35 * n) * (0.82 + 0.18 * Math.sin(t * 2.3 + 0.5));
    riftG.userData.swirl.rotation.z = t * 0.35;
    const rs = 1 + 0.045 * Math.sin(t * 1.1);
    riftG.scale.set(rs, rs, 1);
    const rh = riftG.userData.halo, rh2 = riftG.userData.halo2;
    rh.material.opacity = (0.26 + 0.42 * n) * rp; rh.material.rotation = t * 0.05;
    rh2.material.opacity = (0.34 + 0.36 * n) * (0.8 + 0.2 * Math.sin(t * 2.6));
    riftLight.intensity = 48 * (0.35 + 0.65 * n) * (0.85 + 0.15 * Math.sin(t * 2.1 + 0.4));
    riftParticles.update(t, dt);
  }
  update(0, 1 / 60);
  const handle = {
    group, name: 'gate_props_v4', stats: triStats(group), lights, spec: GATE_PROPS_SPEC,
    parts: { pillars, arch: archG, banners: banners.map(function (b) { return b.mesh; }), torches: torches.map(function (t) { return t.tg; }), torchSparks: torchSparks.points, braziers: braziers.map(function (b) { return b.tg; }), brazierSparks: brazierSparks.points, keep: keepG, riftPortal: riftG },
    update: function (t, dt) { update(t, dt); },
    setNight: function (v) { state.night = clamp(v, 0, 1); },
    setLightsVisible: function (v) { torches.forEach(function (tr) { tr.light.visible = !!v; }); braziers.forEach(function (b) { b.light.visible = !!v; }); riftLight.visible = !!v; },
    dispose: function () { disposeObject(group); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

export default { FORGE_PROPS_SPEC, createForgeProps, TAVERN_PROPS_SPEC, createTavernProps, GATE_PROPS_SPEC, createGateProps };
