/* ============================================================================
 * field_biomes.js — 《다크 솔트》 야외 사냥 필드 3종 독립 3D 바이옴 에셋 (Three.js ES module)
 * ----------------------------------------------------------------------------
 *  Act I      (actIndex 0) : 피의 황야 (Blood Moor)          — 비 젖은 진흙 돌길 · 붉은 성소 제단 · 폐허 석주 · 고목 · 성문
 *  Act II~III (actIndex 1) : 저주받은 숲 · 묘비 (Cursed Forest & Graveyard) — 돌 아치 다리 · 늪 · 묘비/묘실 · 푸른 영혼불
 *  Act IV     (actIndex 2) : 지옥 성채 황무지 (Infernal Wasteland) — 현무암 용암 균열 · 철창 교수대 · 지옥 기둥 · 붉은 재
 *
 *  사용법:
 *    import { buildFieldBiome, FIELD_BIOMES } from './field_biomes.js';
 *    const biome = buildFieldBiome(THREE, actIndex);      // 0 | 1 | 2
 *    biome.applyTo(scene, renderer);                      // fog·sky·group·tone mapping 적용
 *    camera.position.fromArray(biome.camera.position); camera.lookAt(...biome.camera.target);
 *    // 매 프레임:  biome.animate(elapsedSeconds);          // 불씨/영혼불/용암 맥동 훅
 *    // 정리:      biome.dispose();
 *
 *  규약: 발바닥 Y=0 (지면 상판 y=0, 소품은 모두 y>=0 위). THREE는 인자로만 받아 의존성 0.
 *  난수는 전부 시드 PRNG(결정적) — Math.random 금지.
 * ========================================================================== */

export const FIELD_BIOMES = [
  {
    actIndex: 0, key: 'blood_moor', act: 'ACT I', title: '피의 황야', en: 'Blood Moor',
    desc: '비 젖은 진흙 돌길 · 붉은 성소 제단 · 폐허 석주 · 고목',
    fogColor: 0x5f6f70, fogDensity: 0.019,
  },
  {
    actIndex: 1, key: 'cursed_forest', act: 'ACT II–III', title: '저주받은 숲 · 묘비', en: 'Cursed Forest & Graveyard',
    desc: '돌 아치 다리 · 늪 · 묘비 · 묘실 · 푸른 영혼불',
    fogColor: 0x152a33, fogDensity: 0.026,
  },
  {
    actIndex: 2, key: 'infernal_wastes', act: 'ACT IV', title: '지옥 성채 황무지', en: 'Infernal Citadel Wasteland',
    desc: '현무암 용암 균열 · 철창 교수대 · 지옥 기둥 · 붉은 재',
    fogColor: 0x3a140c, fogDensity: 0.021,
  },
];

export const FIELD_BIOME_COUNT = FIELD_BIOMES.length;
export const FIELD_SIZE = 48; // 지면 한 변 (m)

/* ────────────────────────────── 기본 유틸 ────────────────────────────── */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2;

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rr = (rng, a, b) => a + (b - a) * rng();
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
const wobble = (t, seed) =>
  Math.sin(t * 13.1 + seed) * 0.5 + Math.sin(t * 7.7 + seed * 1.7) * 0.3 + Math.sin(t * 23.3 + seed * 2.9) * 0.2;

/* ────────────────────────────── 캔버스 텍스처 ────────────────────────────── */
function makeTex(THREE, kit, w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (opts.wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso || 4;
  t.needsUpdate = true;
  kit.texs.push(t);
  return t;
}

function makeGlowTex(THREE, kit, inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.42)', size = 128) {
  return makeTex(THREE, kit, size, size, (ctx, W, H) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.3, mid);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });
}

function makeFlameTex(THREE, kit, core = '255,246,214', mid = '255,168,58', edge = '255,74,16') {
  return makeTex(THREE, kit, 128, 128, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H * 0.66, 2, W / 2, H * 0.62, W * 0.52);
    g.addColorStop(0, `rgba(${core},1)`);
    g.addColorStop(0.32, `rgba(${mid},0.94)`);
    g.addColorStop(0.7, `rgba(${edge},0.6)`);
    g.addColorStop(1, `rgba(${edge},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(W / 2, 6);
    ctx.bezierCurveTo(W * 0.82, H * 0.42, W * 0.84, H * 0.82, W / 2, H * 0.95);
    ctx.bezierCurveTo(W * 0.16, H * 0.82, W * 0.18, H * 0.42, W / 2, 6);
    ctx.fill();
  });
}

function makeRuneTex(THREE, kit, rng, color = '255,74,52', cols = 3, rows = 6) {
  return makeTex(THREE, kit, 128, 256, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = `rgba(${color},1)`;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = `rgba(${color},0.95)`; ctx.shadowBlur = 8;
    const cw = W / cols, rh = H / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (rng() < 0.08) continue;
      const cx = cw * (c + 0.5) + (rng() - 0.5) * 5, cy = rh * (r + 0.5) + (rng() - 0.5) * 5;
      const s = Math.min(cw, rh) * 0.26;
      ctx.lineWidth = 2.4 + rng() * 1.6;
      ctx.beginPath();
      const kind = Math.floor(rng() * 5);
      if (kind === 0) {
        ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s);
        ctx.moveTo(cx - s * 0.7, cy - s * 0.4); ctx.lineTo(cx + s * 0.7, cy); ctx.lineTo(cx - s * 0.7, cy + s * 0.5);
      } else if (kind === 1) {
        ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s);
        ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s);
        ctx.moveTo(cx, cy - s * 1.25); ctx.lineTo(cx, cy + s * 1.25);
      } else if (kind === 2) {
        ctx.moveTo(cx - s, cy + s); ctx.lineTo(cx, cy - s); ctx.lineTo(cx + s, cy + s);
        ctx.moveTo(cx - s * 0.5, cy + s * 0.3); ctx.lineTo(cx + s * 0.5, cy + s * 0.3);
      } else if (kind === 3) {
        ctx.arc(cx, cy, s * 0.8, 0, Math.PI * 1.5); ctx.moveTo(cx, cy + s * 0.8); ctx.lineTo(cx, cy + s * 1.25);
      } else {
        ctx.moveTo(cx - s * 0.8, cy - s * 0.8); ctx.lineTo(cx + s * 0.8, cy - s * 0.8);
        ctx.lineTo(cx - s * 0.6, cy); ctx.lineTo(cx + s * 0.8, cy + s * 0.8);
      }
      ctx.stroke();
    }
  });
}

function makeMistTex(THREE, kit) {
  return makeTex(THREE, kit, 256, 256, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < 10; i++) {
      const x = W * 0.5 + Math.sin(i * 2.3) * W * 0.22, y = H * 0.5 + Math.cos(i * 1.7) * H * 0.16;
      const r = W * (0.2 + 0.12 * (((i * 37) % 5) / 5));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.3)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });
}

function makeDotTex(THREE, kit) {
  return makeTex(THREE, kit, 32, 32, (ctx, W, H) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.65)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });
}

function makeRainTex(THREE, kit) {
  return makeTex(THREE, kit, 16, 64, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(215,235,245,0)');
    g.addColorStop(0.5, 'rgba(220,238,246,0.95)');
    g.addColorStop(1, 'rgba(215,235,245,0)');
    ctx.fillStyle = g; ctx.fillRect(W / 2 - 1.5, 0, 3, H);
  });
}

/* 석조 블록 텍스처 (성소·성문·다리·묘비·묘실 공용) */
function makeMasonryTex(THREE, kit, rng, opt = {}) {
  const {
    tones = ['#5a6055', '#474d44', '#636960', '#3f453d'],
    mortar = '#161a15', moss = '#39482a', mossAmt = 0.7, rows = 5, cols = 3, size = 512,
  } = opt;
  return makeTex(THREE, kit, size, size, (ctx, W, H) => {
    ctx.fillStyle = mortar; ctx.fillRect(0, 0, W, H);
    const rh = H / rows, cw = W / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * cw * 0.5;
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + off + (rng() * 6 - 3), y = r * rh + (rng() * 4 - 2);
        const w = cw - 6 - rng() * 8, h = rh - 6 - rng() * 5;
        ctx.fillStyle = pick(rng, tones);
        ctx.beginPath(); ctx.roundRect(x + 4, y + 3, w, h, 3); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(x + 5, y + 4, w - 2, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 5, y + h - 2, w - 2, 5);
      }
    }
    // 노이즈 얼룩
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rng() < 0.55 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.07)';
      const s = 1 + rng() * 3;
      ctx.fillRect(rng() * W, rng() * H, s, s);
    }
    // 이끼 흘림
    const drips = Math.floor(34 * mossAmt);
    for (let i = 0; i < drips; i++) {
      const x = rng() * W, y = rng() * H * 0.9, len = 30 + rng() * 130, w = 6 + rng() * 18;
      const g = ctx.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, hexA(moss, 0.42)); g.addColorStop(1, hexA(moss, 0));
      ctx.fillStyle = g; ctx.fillRect(x, y, w, len);
    }
    // 균열
    ctx.strokeStyle = 'rgba(8,10,8,0.7)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) {
      let x = rng() * W, y = rng() * H;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rng() - 0.5) * 50; y += (rng() - 0.5) * 50; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }, { wrap: true, repeat: [1, 1], aniso: 4 });
}

/* '#rrggbb' → 'rgba(r,g,b,a)' */
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* ────────────────────────────── 지오메트리 유틸 ────────────────────────────── */
function mat4(THREE, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy, sz) {
  if (sy === undefined) sy = sx;
  if (sz === undefined) sz = sx;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(sx, sy, sz),
  );
}

function limbM(THREE, a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.0001, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
}

function mergeParts(THREE, parts) {
  let total = 0;
  const tmp = [];
  for (const p of parts) {
    let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (p.matrix) g.applyMatrix4(p.matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    tmp.push(g); total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of tmp) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/* 박스 UV를 월드 크기 기준 타일링으로 스케일 */
function boxUV(THREE, w, h, d, tile = 2.2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile);
  }
  uv.needsUpdate = true;
  return g;
}

function extrudeShape(THREE, shape, depth, bevel = 0, uvScale = 0.45) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 10,
  });
  g.translate(0, 0, -depth / 2);
  if (uvScale !== 1) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i) * uvScale);
    uv.needsUpdate = true;
  }
  return g;
}

/* 아치형 벽 (바닥~천장, 가운데 뾰족 아치 개구부) */
function archWallGeo(THREE, W, H, openW, openH, springY, depth) {
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, H); s.lineTo(-W / 2, H); s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-openW / 2, 0); hole.lineTo(-openW / 2, springY);
  hole.quadraticCurveTo(-openW / 2, openH * 0.86, 0, openH);
  hole.quadraticCurveTo(openW / 2, openH * 0.86, openW / 2, springY);
  hole.lineTo(openW / 2, 0); hole.closePath();
  s.holes.push(hole);
  return extrudeShape(THREE, s, depth, 0, 0.45);
}

function createKit(THREE) {
  const kit = { geos: [], mats: [], texs: [] };
  kit.mat = (p) => { const m = new THREE.MeshStandardMaterial(p); kit.mats.push(m); return m; };
  kit.basic = (p) => { const m = new THREE.MeshBasicMaterial(p); kit.mats.push(m); return m; };
  kit.sprMat = (p) => { const m = new THREE.SpriteMaterial(p); kit.mats.push(m); return m; };
  kit.pointMat = (p) => { const m = new THREE.PointsMaterial(p); kit.mats.push(m); return m; };
  kit.merged = (parent, parts, material, x = 0, y = 0, z = 0, opts = {}) => {
    const g = mergeParts(THREE, parts);
    for (const p of parts) { if (!p.keep) { try { p.geo.dispose(); } catch (e) { /* noop */ } } }
    const m = new THREE.Mesh(g, material);
    m.position.set(x, y, z);
    if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    if (opts.name) m.name = opts.name;
    parent.add(m);
    kit.geos.push(g);
    return m;
  };
  kit.mesh = (parent, geo, material, x = 0, y = 0, z = 0, opts = {}) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    parent.add(m);
    kit.geos.push(geo);
    return m;
  };
  kit.sprite = (parent, tex, color, sx, sy, x, y, z, opts = {}) => {
    const mat = new THREE.SpriteMaterial({
      map: tex, color, transparent: true, opacity: opts.opacity !== undefined ? opts.opacity : 1,
      blending: opts.blending !== undefined ? opts.blending : THREE.AdditiveBlending,
      depthWrite: false, fog: opts.fog !== undefined ? opts.fog : false,
    });
    kit.mats.push(mat);
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z); s.scale.set(sx, sy, 1);
    if (opts.order) s.renderOrder = opts.order;
    parent.add(s);
    return s;
  };
  return kit;
}

/* 하늘 돔 (구체 내부, 캔버스 그라디언트) */
function makeSkyDome(THREE, kit, root, drawSky, radius = 130) {
  const tex = makeTex(THREE, kit, 1024, 512, drawSky, { srgb: true });
  const geo = new THREE.SphereGeometry(radius, 32, 20);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
  kit.mats.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -6;
  mesh.renderOrder = -10;
  mesh.name = 'skyDome';
  root.add(mesh);
  kit.geos.push(geo);
  return mesh;
}

/* ────────────────────────────── 공용 소품 빌더 ────────────────────────────── */
/* 고사목(고목): 재귀 가지 + 이끼/뿌리 */
function addTree(THREE, barkParts, mossParts, rng, opt = {}) {
  const {
    x = 0, z = 0, y = 0, rotY = 0, height = 8, trunkR = 0.5, depthMax = 4,
    spread = 1.0, lean = 0.06, moss = false, roots = 0, rootR = 2.6,
  } = opt;
  const baseM = mat4(THREE, x, y, z, 0, rotY, 0);
  const M = (m) => baseM.clone().multiply(m);

  function branch(a, dir, len, rad, depth) {
    const b = a.clone().addScaledVector(dir, len);
    const segs = depth < 2 ? 8 : 5;
    const geo = new THREE.CylinderGeometry(Math.max(0.014, rad * 0.7), rad, len, segs, 1, depth >= 2);
    barkParts.push({ geo, matrix: M(limbM(THREE, a, b)) });
    if (moss && mossParts && depth >= 2 && rng() < 0.55) {
      const cnt = 1 + Math.floor(rng() * 2);
      for (let k = 0; k < cnt; k++) {
        const p = a.clone().lerp(b, 0.3 + rng() * 0.65);
        const ml = 0.5 + rng() * 1.4;
        const mg = new THREE.BoxGeometry(0.05, ml, 0.05);
        mg.translate(0, -ml / 2, 0);
        mossParts.push({ geo: mg, matrix: M(mat4(THREE, p.x, p.y, p.z, 0, rng() * 6, 0)) });
      }
    }
    if (depth >= depthMax) return;
    const n = depth === 0 ? 3 : 2 + (rng() < 0.35 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const f = depth === 0 ? 0.55 + 0.45 * ((i + 0.5) / n) + (rng() - 0.5) * 0.06 : 0.8 + rng() * 0.2;
      const p = a.clone().lerp(b, clamp(f, 0.3, 1.0));
      const nd = dir.clone();
      const k = spread * (1.0 - depth * 0.13);
      nd.x += (rng() - 0.5) * 1.9 * k;
      nd.z += (rng() - 0.5) * 1.9 * k;
      nd.y = nd.y * 0.78 + 0.2 + rng() * 0.16;
      nd.normalize();
      branch(p, nd, len * (0.64 + rng() * 0.2), rad * 0.66, depth + 1);
    }
  }
  const start = new THREE.Vector3(lean * (rng() - 0.5), 0, lean * (rng() - 0.5)).normalize();
  branch(new THREE.Vector3(0, 0, 0), start, height * 0.38, trunkR, 0);

  // 뿌리 (거목)
  for (let i = 0; i < roots; i++) {
    const ang = (i / roots) * TAU + rng() * 0.6;
    const R = rootR * (0.8 + rng() * 0.5);
    const p0 = new THREE.Vector3(Math.cos(ang) * trunkR * 0.4, 0.9, Math.sin(ang) * trunkR * 0.4);
    const p1 = new THREE.Vector3(Math.cos(ang) * R * 0.45, 0.55, Math.sin(ang) * R * 0.45);
    const p2 = new THREE.Vector3(Math.cos(ang) * R, 0.08 + rng() * 0.15, Math.sin(ang) * R);
    const r0 = trunkR * 0.55, r1 = trunkR * 0.36, r2 = trunkR * 0.16;
    const l1 = p0.distanceTo(p1), l2 = p1.distanceTo(p2);
    barkParts.push({ geo: new THREE.CylinderGeometry(r1, r0, l1, 6, 1, true), matrix: M(limbM(THREE, p0, p1)) });
    barkParts.push({ geo: new THREE.CylinderGeometry(r2, r1, l2, 6, 1, true), matrix: M(limbM(THREE, p1, p2)) });
    // 뿌리 갈라짐
    if (rng() < 0.7) {
      const fork = new THREE.Vector3(p2.x + (rng() - 0.5) * 1.6, 0.04, p2.z + (rng() - 0.5) * 1.6);
      barkParts.push({ geo: new THREE.CylinderGeometry(r2 * 0.5, r2, p1.distanceTo(fork), 5, 1, true), matrix: M(limbM(THREE, p1, fork)) });
    }
  }
}

/* 묘비 변형 (kind 0 둥근 비석 · 1 십자가 · 2 오벨리스크 · 3 부러진 비석) */
function makeTombVariant(THREE, kind) {
  const parts = [];
  if (kind === 0) {
    const w = 0.86, h = 1.0, r = w / 2;
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h);
    s.absarc(0, h, r, 0, Math.PI, false); s.closePath();
    parts.push({ geo: extrudeShape(THREE, s, 0.2, 0.02), matrix: mat4(THREE, 0, 0.14, 0) });
    parts.push({ geo: boxUV(THREE, 1.12, 0.22, 0.52, 1.2), matrix: mat4(THREE, 0, 0.07, 0) });
  } else if (kind === 1) {
    parts.push({ geo: boxUV(THREE, 0.72, 0.22, 0.56, 1.2), matrix: mat4(THREE, 0, 0.11, 0) });
    parts.push({ geo: boxUV(THREE, 0.22, 1.5, 0.2, 1.2), matrix: mat4(THREE, 0, 0.95, 0) });
    parts.push({ geo: boxUV(THREE, 0.82, 0.2, 0.2, 1.2), matrix: mat4(THREE, 0, 1.2, 0) });
  } else if (kind === 2) {
    parts.push({ geo: boxUV(THREE, 0.8, 0.26, 0.8, 1.2), matrix: mat4(THREE, 0, 0.13, 0) });
    parts.push({ geo: new THREE.CylinderGeometry(0.2, 0.34, 1.75, 4), matrix: mat4(THREE, 0, 0.26 + 0.87, 0, 0, Math.PI / 4, 0) });
    parts.push({ geo: new THREE.ConeGeometry(0.21, 0.36, 4), matrix: mat4(THREE, 0, 0.26 + 1.75 + 0.16, 0, 0, Math.PI / 4, 0) });
  } else {
    const w = 0.82, h = 0.95;
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - 0.3);
    s.lineTo(0.2, h); s.lineTo(-0.08, h - 0.18); s.lineTo(-w / 2, h - 0.06); s.closePath();
    parts.push({ geo: extrudeShape(THREE, s, 0.2, 0.02), matrix: mat4(THREE, 0, 0.12, 0) });
    parts.push({ geo: boxUV(THREE, 1.05, 0.2, 0.5, 1.2), matrix: mat4(THREE, 0, 0.06, 0) });
  }
  const g = mergeParts(THREE, parts);
  for (const p of parts) p.geo.dispose();
  return g;
}

/* 철제 울타리 (장대+창끝+가로대+석주). 로컬 +X 축으로 len 만큼 이어짐 → base matrix 적용 */
function addIronFence(THREE, iron, stone, rng, x1, z1, x2, z2, opt = {}) {
  const h = opt.h || 1.55, step = opt.step || 0.25, postEvery = opt.postEvery || 2.6, skip = opt.skip || 0.03;
  const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
  if (len < 0.4) return;
  const a = Math.atan2(dz, dx);
  const baseM = mat4(THREE, x1, 0, z1, 0, -a, 0);
  const M = (m) => baseM.clone().multiply(m);
  for (let d = 0.1; d < len; d += step) {
    if (rng() < skip) continue;
    const bh = h + (rng() - 0.5) * 0.1;
    iron.push({ geo: new THREE.CylinderGeometry(0.024, 0.026, bh, 5), matrix: M(mat4(THREE, d, bh / 2, 0)) });
    iron.push({ geo: new THREE.ConeGeometry(0.06, 0.2, 5), matrix: M(mat4(THREE, d, bh + 0.1, 0)) });
  }
  for (const ry of [0.32, h * 0.74]) {
    iron.push({ geo: new THREE.BoxGeometry(len, 0.05, 0.05), matrix: M(mat4(THREE, len / 2, ry, 0)) });
  }
  const nPost = Math.max(2, Math.round(len / postEvery) + 1);
  for (let i = 0; i < nPost; i++) {
    const d = (i / (nPost - 1)) * len;
    const ph = h * 1.14;
    stone.push({ geo: boxUV(THREE, 0.34, ph, 0.34, 1.4), matrix: M(mat4(THREE, d, ph / 2, 0)) });
    stone.push({ geo: boxUV(THREE, 0.46, 0.13, 0.46, 1.4), matrix: M(mat4(THREE, d, ph + 0.065, 0)) });
  }
}

/* 사슬 (from → to) */
function addChain(THREE, parts, from, to, linkR = 0.075) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const n = Math.max(2, Math.floor(len / (linkR * 1.55)));
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
  for (let i = 0; i < n; i++) {
    const p = from.clone().addScaledVector(dir, (i + 0.5) / n);
    const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (i % 2) * Math.PI / 2, 0));
    const m = new THREE.Matrix4().compose(p, q.clone().multiply(spin), new THREE.Vector3(1, 1, 1));
    parts.push({ geo: new THREE.TorusGeometry(linkR, linkR * 0.3, 5, 10), matrix: m });
  }
}

/* ────────────────────────────── 바이옴 0 : 피의 황야 ────────────────────────────── */
/* ────────────────────────────── v4.4 야외 필드 재질 상태 레이어 ──────────────────────────────
   work/ds-v44/45_field.js 의 젖은 흙길 · 웅덩이 반사 · 이끼/그을음/습기 상태 블렌드를 본편 3개 바이옴 지면에 이식한다.
   마스크(R=흙길·다짐, G=웅덩이, B=이끼, A=그을음)를 바이옴 도로·물가 좌표로 구워 지면 MeshStandardMaterial 셰이더에 주입. */
const FIELD_MASK_SIZE = 192;

function fsMaskHash(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 144665);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function makeMaskNoise(seed) {
  const n = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const a = fsMaskHash(ix, iz, seed), b = fsMaskHash(ix + 1, iz, seed), c = fsMaskHash(ix, iz + 1, seed), d = fsMaskHash(ix + 1, iz + 1, seed);
    return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
  };
  n.fbm = (x, z) => {
    let v = 0, a = 0.55, px = x, pz = z;
    for (let i = 0; i < 4; i++) { v += a * n(px, pz); px = px * 2.07 + 13.1; pz = pz * 2.07 + 7.7; a *= 0.5; }
    return v;
  };
  return n;
}
const fsClamp01 = (v) => Math.min(1, Math.max(0, v));
const fsSmooth = (a, b, x) => { const t = fsClamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 점→폴리라인 최소 거리(단위: 월드 좌표 — 점 배열은 [x,z]). */
function distToPolyline2(x, z, pts) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = fsClamp01(((x - ax) * dx + (z - az) * dz) / l2);
    const px = ax + dx * t - x, pz = az + dz * t - z;
    const d2 = px * px + pz * pz;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** 마스크 텍스처 생성 — evalFn(x,z) → {road, puddle, moss, soot}(0..1). UV = (x/48+0.5, z/48+0.5). */
function makeFieldMaskTex(THREE, kit, evalFn) {
  const S = FIELD_MASK_SIZE;
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) {
    const z = ((j + 0.5) / S - 0.5) * FIELD_SIZE;
    for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S - 0.5) * FIELD_SIZE;
      const m = evalFn(x, z) || {};
      const k = (j * S + i) * 4;
      data[k] = Math.round(fsClamp01(m.road || 0) * 255);
      data[k + 1] = Math.round(fsClamp01(m.puddle || 0) * 255);
      data[k + 2] = Math.round(fsClamp01(m.moss || 0) * 255);
      data[k + 3] = Math.round(fsClamp01(m.soot || 0) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  kit.texs.push(tex);
  return tex;
}

const FS_DETAIL_GLSL = [
  'float fsHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float fsNoise(vec2 p){',
  '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = fsHash(i), b = fsHash(i + vec2(1.0, 0.0)), c = fsHash(i + vec2(0.0, 1.0)), d = fsHash(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
  '}',
  'float fsFbm(vec2 p){',
  '  float v = 0.0, a = 0.55;',
  '  for (int i = 0; i < 3; i++) { v += a * fsNoise(p); p = p * 2.07 + vec2(13.1, 7.7); a *= 0.5; }',
  '  return v;',
  '}',
].join('\n');
const FS_COLOR_GLSL = [
  'vec4 fsM = texture2D(uFieldMask, vFieldUv);',
  'float fsRoad = clamp(fsM.r, 0.0, 1.0);',
  'float fsPuddle = clamp(fsM.g * uPuddleScale * uWetMask, 0.0, 1.0);',
  'float fsMoss = clamp(fsM.b * uMossScale, 0.0, 1.0);',
  'float fsSoot = clamp(fsM.a * uSootScale, 0.0, 1.0);',
  'float fsWn = fsFbm(vec2(vFieldUv.x * 38.0 + 3.0, vFieldUv.y * 38.0 + 11.0));',
  'float fsWet = clamp(uWetMask * (0.30 + 0.70 * fsRoad) * (0.40 + 0.80 * fsWn), 0.0, 1.0);',
  'float fsRut = fsRoad * smoothstep(0.45, 0.75, fsNoise(vec2(vFieldUv.x * 90.0, vFieldUv.y * 22.0)));',
  'vec3 fsBase = diffuseColor.rgb;',
  'diffuseColor.rgb *= mix(1.0, 0.76, fsRoad * 0.85);',
  /* 흙길은 젖은 중세 진흙길 톤(약한 갈색 틴트)으로 — 회색 석재 위에 살짝 얹는다 */
  'diffuseColor.rgb *= mix(vec3(1.0), vec3(1.08, 0.94, 0.79), fsRoad * 0.48);',
  'vec3 fsMossCol = vec3(0.058, 0.098, 0.040) * (0.55 + 0.95 * dot(fsBase, vec3(0.3333)));',
  'diffuseColor.rgb = mix(diffuseColor.rgb, fsMossCol, clamp(fsMoss * 0.80, 0.0, 1.0));',
  'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.020, 0.018, 0.016), fsSoot * 0.62);',
  'diffuseColor.rgb *= mix(vec3(1.0), vec3(0.47, 0.44, 0.41), fsWet * (1.0 - fsPuddle) * 0.78);',
  'diffuseColor.rgb *= mix(1.0, 0.78, fsRut * 0.55);',
  'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.148, 0.188), clamp(fsPuddle * 0.86, 0.0, 1.0));',
].join('\n');
const FS_ROUGH_GLSL = [
  'roughnessFactor = mix(roughnessFactor, 0.34, fsWet * (1.0 - fsPuddle) * 0.82);',
  'roughnessFactor = mix(roughnessFactor, 0.95, fsMoss * 0.78);',
  'roughnessFactor = mix(roughnessFactor, 0.99, fsSoot * 0.62);',
  'roughnessFactor = mix(roughnessFactor, 0.055, fsPuddle * 0.95);',
].join('\n');
const FS_METAL_GLSL = 'metalnessFactor = mix(metalnessFactor, 0.62, fsPuddle * 0.86);';
const FS_LIGHTS_GLSL = [
  '{',
  '  float fsNdotV = saturate(dot(normalize(geometryNormal), normalize(geometryViewDir)));',
  '  float fsFres = pow(1.0 - fsNdotV, max(0.6, uRimPower));',
  '  vec3 fsSky = vec3(0.34, 0.48, 0.64);',
  '  reflectedLight.indirectSpecular += fsSky * fsFres * (fsWet * (1.0 - fsPuddle) * 0.08 + fsPuddle * 0.26) * (0.55 + 0.45 * uWetMask);',
  '  reflectedLight.indirectSpecular *= 1.0 + fsPuddle * 0.30;',
  '  float fsAO = 1.0 - uAoStrength * (0.22 * fsRut + 0.15 * fsMoss + 0.20 * fsSoot);',
  '  reflectedLight.indirectDiffuse *= fsAO;',
  '  reflectedLight.indirectSpecular *= fsAO;',
  '  float fsGlint = pow(max(0.0, sin(fsWet * 91.0 + fsPuddle * 37.0 + vFieldUv.x * 113.0 + vFieldUv.y * 157.0) * 0.5 + 0.5), 14.0) * fsPuddle;',
  '  reflectedLight.indirectSpecular += vec3(0.62, 0.70, 0.82) * fsGlint * 0.22 * uWetMask;',
  '}',
].join('\n');

/** 지면 MeshStandardMaterial 에 재질 상태 레이어 셰이더를 주입한다(roughness/metalness/스펙 sheen). */
function applyFieldStateLayer(THREE, mat, maskTex, opts = {}) {
  const U = {
    uFieldMask: { value: maskTex },
    uWetMask: { value: opts.wet != null ? opts.wet : 1.0 },
    uAoStrength: { value: opts.ao != null ? opts.ao : 0.85 },
    uRimPower: { value: opts.rim != null ? opts.rim : 3.0 },
    uMossScale: { value: opts.moss != null ? opts.moss : 1.0 },
    uPuddleScale: { value: opts.puddle != null ? opts.puddle : 1.0 },
    uSootScale: { value: opts.soot != null ? opts.soot : 0.8 },
  };
  mat.userData.fieldState = U;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFieldUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvFieldUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFieldUv;\nuniform sampler2D uFieldMask;\nuniform float uWetMask, uAoStrength, uRimPower, uMossScale, uPuddleScale, uSootScale;\n' + FS_DETAIL_GLSL)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FS_COLOR_GLSL)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FS_ROUGH_GLSL)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FS_METAL_GLSL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FS_LIGHTS_GLSL);
  };
  mat.customProgramCacheKey = () => 'fieldstate-v44';
  mat.needsUpdate = true;
}

function buildMoor(THREE, kit, root, rng, seedBase) {
  const SIZE = FIELD_SIZE, S = 1024;
  const P = (x, z) => [(x / SIZE + 0.5) * S, (0.5 - z / SIZE) * S];
  const world = (px, py) => [(px / S - 0.5) * SIZE, (0.5 - py / S) * SIZE];

  // 도로 베지어 (world x,z)
  const road = [[2.6, 24], [1.4, 12], [-1.4, 2.5], [-8.8, -8.8]];
  const branch = [[-0.2, 6.2], [2.4, 3.0], [4.4, 0.2], [5.0, -1.6]];
  const bez = (pts, t) => {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * pts[0][0] + b * pts[1][0] + c * pts[2][0] + d * pts[3][0],
      a * pts[0][1] + b * pts[1][1] + c * pts[2][1] + d * pts[3][1]];
  };
  const roadPts = []; for (let i = 0; i <= 120; i++) roadPts.push(bez(road, i / 120));
  const brPts = []; for (let i = 0; i <= 50; i++) brPts.push(bez(branch, i / 50));
  const roadPx = roadPts.map(([x, z]) => P(x, z));
  const brPx = brPts.map(([x, z]) => P(x, z));
  const nearPath = (x, z, pad = 0) => {
    for (const [px, pz] of roadPts) if ((px - x) ** 2 + (pz - z) ** 2 < (2.0 + pad) ** 2) return true;
    for (const [px, pz] of brPts) if ((px - x) ** 2 + (pz - z) ** 2 < (1.5 + pad) ** 2) return true;
    if ((x - 5.0) ** 2 + (z + 1.6) ** 2 < (5.9 + pad) ** 2) return true;
    return false;
  };

  const PLZ = P(5.0, -1.6);

  /* ── 바닥 텍스처 ── */
  const floorTexture = makeTex(THREE, kit, S, S, (ctx, W, H) => {
    ctx.fillStyle = '#2c2e24'; ctx.fillRect(0, 0, W, H);
    // 큰 흙/이끼 얼룩
    const patchCols = ['#1c1d16', '#313425', '#383b2b', '#22241c', '#2a2a20', '#3a3426', '#262a1e'];
    for (let i = 0; i < 110; i++) {
      const x = rng() * W, y = rng() * H, r = 40 + rng() * 190;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const col = pick(rng, patchCols);
      g.addColorStop(0, hexA(col, 0.42)); g.addColorStop(1, hexA(col, 0));
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 마른 풀·이끼 덤불 (도로 제외)
    const grassCols = ['#4a552f', '#5c6739', '#3a4521', '#6d7744', '#303b1e', '#555f33'];
    for (let i = 0; i < 650; i++) {
      const wx = rr(rng, -24, 24), wz = rr(rng, -24, 24);
      if (nearPath(wx, wz, 0.3)) continue;
      const [cx, cy] = P(wx, wz);
      const blades = 4 + Math.floor(rng() * 7);
      for (let b = 0; b < blades; b++) {
        const bx = cx + (rng() - 0.5) * 26, by = cy + (rng() - 0.5) * 20;
        const len = 6 + rng() * 13, ang = -Math.PI / 2 + (rng() - 0.5) * 1.5;
        ctx.strokeStyle = hexA(pick(rng, grassCols), 0.75);
        ctx.lineWidth = 1 + rng() * 0.9;
        ctx.beginPath(); ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + Math.cos(ang) * len * 0.5 + (rng() - 0.5) * 5, by + Math.sin(ang) * len * 0.6, bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
        ctx.stroke();
      }
    }
    // 진흙 자국
    for (let i = 0; i < 46; i++) {
      const x = rng() * W, y = rng() * H, rx = 20 + rng() * 70, ry = 10 + rng() * 34;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rng() * 3);
      ctx.fillStyle = 'rgba(18,17,12,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // 돌길 포석 (베지어 따라)
    const stoneCols = ['#4f554f', '#5d645d', '#444a44', '#687066', '#535951', '#3e433e', '#5a6157'];
    const placeStone = (cx, cy, ang, w, h) => {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
      ctx.fillStyle = pick(rng, stoneCols);
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 2.2); ctx.fill();
      ctx.strokeStyle = 'rgba(12,15,12,0.9)'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = 'rgba(200,214,208,0.11)'; ctx.fillRect(-w / 2 + 1.6, -h / 2 + 1.2, w - 3.2, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.fillRect(-w / 2 + 1.6, h / 2 - 3, w - 3.2, 2.2);
      ctx.restore();
    };
    const pavePath = (pxArr, halfW, stp) => {
      for (let i = 0; i < pxArr.length; i++) {
        const a = pxArr[Math.max(0, i - 1)], b = pxArr[Math.min(pxArr.length - 1, i + 1)];
        const tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
        const th = Math.atan2(ty, tx), nx = -ty / tl, ny = tx / tl;
        const [cx, cy] = pxArr[i];
        // 도로 가장자리를 흔들림 + 좁아짐
        const taper = 0.75 + 0.25 * Math.sin((i / pxArr.length) * Math.PI);
        for (let lat = -halfW * taper; lat <= halfW * taper; lat += stp) {
          if (rng() < 0.08) continue;
          const jt = (rng() - 0.5) * 6;
          const sx = cx + nx * lat + (tx / tl) * jt, sy = cy + ny * lat + (ty / tl) * jt;
          const w = 13 + rng() * 8, h = 10 + rng() * 6;
          placeStone(sx, sy, th + Math.PI / 2 + (rng() - 0.5) * 0.4, w, h);
        }
      }
    };
    pavePath(roadPx, 42, 15);
    pavePath(brPx, 30, 14);
    // 제단 광장: 제단 방향(-0.5 rad)에 맞춘 사각 석판 테라스
    {
      const TH = -0.5, cT = Math.cos(TH), sT = Math.sin(TH);
      for (let lx = -5.3; lx <= 5.3; lx += 0.6) {
        for (let lz = -4.0; lz <= 4.0; lz += 0.58) {
          const edge = Math.abs(lx) > 4.4 || Math.abs(lz) > 3.2;
          if (edge && rng() < 0.42) continue;
          const wx = 5.0 + lx * cT + lz * sT, wz = -1.6 - lx * sT + lz * cT;
          const [sx, sy] = P(wx + (rng() - 0.5) * 0.14, wz + (rng() - 0.5) * 0.14);
          placeStone(sx, sy, TH + (rng() - 0.5) * 0.16, 12.5 + rng() * 4.5, 11.5 + rng() * 4.5);
        }
      }
    }
    // 차바퀴 자국 (도로 가장자리)
    for (const off of [-22, 22]) {
      ctx.strokeStyle = 'rgba(12,12,9,0.42)'; ctx.lineWidth = 4; ctx.setLineDash([26, 10]);
      ctx.beginPath();
      roadPx.forEach(([x, y], i) => {
        const a = roadPx[Math.max(0, i - 1)], b = roadPx[Math.min(roadPx.length - 1, i + 1)];
        const tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
        const px = x + (-ty / tl) * off, py = y + (tx / tl) * off;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke(); ctx.setLineDash([]);
    }
    // 웅덩이 (하늘 반사)
    for (let i = 0; i < 30; i++) {
      const sp = pick(rng, roadPx), off = (rng() - 0.5) * 64;
      const x = sp[0] + off, y = sp[1] + (rng() - 0.5) * 16;
      const rx = 9 + rng() * 26, ry = 5 + rng() * 12;
      ctx.save(); ctx.translate(x, y); ctx.rotate((rng() - 0.5) * 0.6);
      const g = ctx.createLinearGradient(0, -ry, 0, ry);
      g.addColorStop(0, 'rgba(112,136,142,0.65)'); g.addColorStop(0.45, 'rgba(30,46,52,0.72)'); g.addColorStop(1, 'rgba(14,22,26,0.75)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(170,190,192,0.3)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.restore();
    }
    // 자갈
    for (let i = 0; i < 320; i++) {
      const x = rng() * W, y = rng() * H, r = 1.2 + rng() * 3;
      ctx.fillStyle = 'rgba(10,10,8,0.5)'; ctx.beginPath(); ctx.ellipse(x + 1, y + 1.2, r, r * 0.75, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = pick(rng, ['#5c6056', '#6d7166', '#4a4e46', '#7a7e72']);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.75, 0, 0, TAU); ctx.fill();
    }
    // 제단 주변 핏빛 얼룩
    const bg = ctx.createRadialGradient(PLZ[0], PLZ[1], 4, PLZ[0], PLZ[1], 150);
    bg.addColorStop(0, 'rgba(120,30,24,0.3)'); bg.addColorStop(0.5, 'rgba(90,22,18,0.15)'); bg.addColorStop(1, 'rgba(90,22,18,0)');
    ctx.fillStyle = bg; ctx.fillRect(PLZ[0] - 160, PLZ[1] - 160, 320, 320);
    // 뼈 조각 몇 점
    for (let i = 0; i < 16; i++) {
      const wx = rr(rng, -16, 12), wz = rr(rng, -10, 14);
      if (nearPath(wx, wz, -0.2)) continue;
      const [x, y] = P(wx, wz);
      ctx.save(); ctx.translate(x, y); ctx.rotate(rng() * 3);
      ctx.fillStyle = 'rgba(205,200,180,0.72)';
      ctx.fillRect(-5, -1.3, 10 + rng() * 4, 2.6);
      ctx.beginPath(); ctx.arc(6 + rng() * 3, 0, 2.6, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }, { wrap: false, aniso: 8 });

  /* ── 하늘 ── */
  const horizon = 0x8e9c9e;
  makeSkyDome(THREE, kit, root, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#38464c'); g.addColorStop(0.26, '#56666c'); g.addColorStop(0.44, '#829296');
    g.addColorStop(0.495, '#9daaab'); g.addColorStop(0.53, '#69787a'); g.addColorStop(0.62, '#2c3636'); g.addColorStop(1, '#161d1c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 비구름
    for (let i = 0; i < 120; i++) {
      const x = rng() * W, y = rng() * H * 0.47, rx = 60 + rng() * 190, ry = 10 + rng() * 40;
      const dark = rng() < 0.62;
      const col = dark ? '44,56,62' : '176,190,192';
      const cg = ctx.createRadialGradient(x, y, 0, x, y, rx);
      cg.addColorStop(0, `rgba(${col},${dark ? 0.3 : 0.16})`); cg.addColorStop(1, `rgba(${col},0)`);
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
      ctx.fillStyle = cg; ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2); ctx.restore();
    }
    // 지평선 안개 띠
    const hg = ctx.createLinearGradient(0, H * 0.38, 0, H * 0.52);
    hg.addColorStop(0, 'rgba(175,190,190,0)'); hg.addColorStop(0.8, 'rgba(175,190,190,0.55)'); hg.addColorStop(1, 'rgba(120,135,135,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, H * 0.38, W, H * 0.15);
  });

  /* ── 지면 ── */
  const skirtMat = kit.mat({ color: 0x23251d, roughness: 1, metalness: 0 });
  const skirtGeo = new THREE.PlaneGeometry(280, 280, 1, 1); skirtGeo.rotateX(-Math.PI / 2);
  kit.mesh(root, skirtGeo, skirtMat, 0, -0.07, 0, { cast: false, receive: false }).name = 'distantSkirt';
  const groundMat = kit.mat({ map: floorTexture, roughness: 0.93, metalness: 0.04, color: 0xffffff });
  const groundGeo = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = kit.mesh(root, groundGeo, groundMat, 0, 0, 0, { cast: false, receive: true });
  ground.name = 'ground';
  /* v4.4 — 젖은 흙길(다짐·바퀴자국) · 웅덩이 반사 · 이끼/그을음/습기 상태 레이어 (roadPts/brPts·제단 광장 좌표 기준) */
  {
    const nz = makeMaskNoise(11);
    const maskTex = makeFieldMaskTex(THREE, kit, (x, z) => {
      const dRoad = Math.min(distToPolyline2(x, z, roadPts), distToPolyline2(x, z, brPts) + 0.5);
      const road = 1 - fsSmooth(1.35, 2.6, dRoad + (nz(x * 0.7, z * 0.7) - 0.5) * 0.8);
      const plaza = 1 - fsSmooth(4.8, 6.1, Math.hypot(x - 5.0, z + 1.6));
      const roadM = Math.max(road, plaza * 0.85);
      const pn = nz.fbm(x * 0.42 + 7.7, z * 0.58 + 2.9);
      const puddle = fsSmooth(0.565, 0.655, pn + 0.09 * roadM) * (0.18 + 0.82 * roadM);
      const mn = nz.fbm(x * 0.5 + 19.0, z * 0.5 + 8.0);
      const moss = fsSmooth(0.44, 0.68, mn + (1 - roadM) * 0.26) * (1 - roadM * 0.85);
      const sn = nz.fbm(x * 0.86 + 41.0, z * 0.86 + 17.0);
      const soot = fsSmooth(0.60, 0.74, sn) * (1 - puddle) * 0.85;
      return { road: roadM, puddle, moss, soot };
    });
    applyFieldStateLayer(THREE, groundMat, maskTex, { moss: 1.0, puddle: 0.72, soot: 0.85, wet: 0.92, ao: 0.85, rim: 3.0 });
  }

  /* ── 공용 재질 ── */
  const stoneTex = makeMasonryTex(THREE, kit, rng, {
    tones: ['#545a50', '#434940', '#5c6257', '#3b413a', '#4d5349'], mortar: '#131712', moss: '#3a4a29', mossAmt: 1.0,
  });
  const stoneDarkTex = makeMasonryTex(THREE, kit, rng, {
    tones: ['#3c4440', '#333b38', '#454d48', '#2c3330'], mortar: '#0d110f', moss: '#2f3d25', mossAmt: 0.55, rows: 6, cols: 4,
  });
  const stoneMat = kit.mat({ map: stoneTex, roughness: 0.92, metalness: 0.04 });
  const stoneDarkMat = kit.mat({ map: stoneDarkTex, roughness: 0.9, metalness: 0.05 });
  const stonePlainMat = kit.mat({ color: 0x565c52, roughness: 0.95, metalness: 0.02 });
  const barkMat = kit.mat({ color: 0x2a241e, roughness: 0.98, metalness: 0.0 });
  const woodMat = kit.mat({ color: 0x3a2d20, roughness: 0.9, metalness: 0.0 });
  const ironMat = kit.mat({ color: 0x1a1c1d, roughness: 0.6, metalness: 0.75 });
  const rockMat = kit.mat({ color: 0x4a4e47, roughness: 0.95, metalness: 0.02, flatShading: true });

  const glowTex = makeGlowTex(THREE, kit);
  const flameTex = makeFlameTex(THREE, kit);
  const mistTex = makeMistTex(THREE, kit);
  const dotTex = makeDotTex(THREE, kit);
  const rainTex = makeRainTex(THREE, kit);
  const runeTex = makeRuneTex(THREE, kit, rng, '255,72,48', 3, 7);
  const runeMat = kit.basic({ map: runeTex, color: 0xff5236, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const bloodPoolTex = makeGlowTex(THREE, kit, 'rgba(255,120,90,0.95)', 'rgba(255,50,30,0.5)');
  const bloodPoolMat = kit.basic({ map: bloodPoolTex, color: 0xff4a30, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });

  const animes = [];
  const lights = { points: [] };
  let propCount = 0;

  /* ── 붉은 성소 제단 (hero) ── */
  const altar = new THREE.Group();
  altar.position.set(5.0, 0, -1.6); altar.rotation.y = -0.5;
  root.add(altar);
  {
    const parts = [];
    // 3단 계단 석대
    const steps = [[8.2, 0.3, 6.0, 0.15], [7.3, 0.3, 5.1, 0.45], [6.4, 0.3, 4.2, 0.75]];
    for (const [w, h, d, cy] of steps) parts.push({ geo: boxUV(THREE, w, h, d, 2.0), matrix: mat4(THREE, 0, cy, 0) });
    // 제단 탁자
    parts.push({ geo: boxUV(THREE, 2.0, 0.95, 1.05, 1.6), matrix: mat4(THREE, 0, 0.9 + 0.475, -0.25) });
    parts.push({ geo: boxUV(THREE, 2.55, 0.17, 1.4, 1.6), matrix: mat4(THREE, 0, 0.9 + 0.95 + 0.085, -0.25) });
    // 앞 모서리 석괴
    for (const sx of [-2.75, 2.75]) parts.push({ geo: boxUV(THREE, 0.95, 1.05, 0.85, 1.6), matrix: mat4(THREE, sx, 0.9 + 0.525, 1.7, 0, sx * 0.1, 0) });
    // 뒤쪽 뾰족 석판 (성상)
    {
      const sw = 1.9;
      const s = new THREE.Shape();
      s.moveTo(-sw / 2, 0); s.lineTo(sw / 2, 0); s.lineTo(sw / 2, 2.15);
      s.quadraticCurveTo(sw * 0.42, 2.85, 0, 3.25);
      s.quadraticCurveTo(-sw * 0.42, 2.85, -sw / 2, 2.15); s.closePath();
      parts.push({ geo: extrudeShape(THREE, s, 0.38, 0.03, 0.5), matrix: mat4(THREE, 0, 0.9, -1.05) });
      // 좌우 받침 석판
      for (const sx of [-1.35, 1.35]) parts.push({ geo: boxUV(THREE, 0.45, 1.35, 0.3, 1.4), matrix: mat4(THREE, sx, 0.9 + 0.675, -0.95, 0, 0, sx * 0.03) });
    }
    // 좌우 오벨리스크 (붉은 룬 석주)
    for (const sx of [-2.4, 2.4]) {
      const rotY = Math.PI / 4 + sx * 0.06;
      parts.push({ geo: new THREE.CylinderGeometry(0.34, 0.56, 3.9, 4, 1), matrix: mat4(THREE, sx, 0.9 + 1.95, -0.85, 0, rotY, sx * 0.02) });
      parts.push({ geo: new THREE.ConeGeometry(0.35, 0.55, 4), matrix: mat4(THREE, sx, 0.9 + 3.9 + 0.27, -0.85, 0, rotY, sx * 0.02) });
      parts.push({ geo: boxUV(THREE, 1.3, 0.3, 1.3, 1.4), matrix: mat4(THREE, sx, 0.9 + 0.15, -0.85, 0, rotY, 0) });
    }
    // 제단 위 룬(전면) + 오벨리스크 룬
    const runeMeshes = [];
    const rp = new THREE.PlaneGeometry(1.15, 2.0);
    kit.geos.push(rp);
    const rm = kit.mesh(altar, rp, runeMat, 0, 0.9 + 1.75, -0.84, { cast: false, receive: false });
    runeMeshes.push(rm);
    for (const sx of [-2.4, 2.4]) {
      const g2 = new THREE.PlaneGeometry(0.5, 2.5);
      kit.geos.push(g2);
      const m2 = kit.mesh(altar, g2, runeMat, sx, 0.9 + 1.9, -0.55, { cast: false, receive: false });
      m2.rotation.y = sx * -0.02;
      runeMeshes.push(m2);
    }
    // 제단 탁자 위 핏빛 웅덩이 광
    const bp = new THREE.PlaneGeometry(2.3, 1.15); bp.rotateX(-Math.PI / 2);
    kit.geos.push(bp);
    const bm = kit.mesh(altar, bp, bloodPoolMat, 0, 0.9 + 0.95 + 0.175, -0.25, { cast: false, receive: false });
    // 촛불/화로 2기
    const brazierFire = [];
    for (const sx of [-1.9, 1.9]) {
      parts.push({ geo: boxUV(THREE, 0.5, 0.85, 0.5, 1.2), matrix: mat4(THREE, sx, 0.9 + 0.425, 1.1) });
      parts.push({ geo: new THREE.CylinderGeometry(0.44, 0.28, 0.3, 10), matrix: mat4(THREE, sx, 0.9 + 0.85 + 0.15, 1.1) });
      const fire = kit.sprite(altar, flameTex, 0xffb060, 0.8, 1.1, sx, 1.9 + 0.42, 1.1);
      brazierFire.push({ spr: fire, x: sx, y: 2.32, z: 1.1, ph: sx });
      kit.sprite(altar, glowTex, 0xff7a30, 2.6, 2.6, sx, 2.2, 1.1, { opacity: 0.55 }).material.depthWrite = false;
    }
    kit.merged(altar, parts, stoneMat, 0, 0, 0, { name: 'bloodAltar' });
    propCount += 1;

    // 붉은 조명
    const altarLight = new THREE.PointLight(0xff4a2c, 24, 17, 2);
    altarLight.position.set(0, 3.0, 0.2);
    altarLight.castShadow = false;
    altar.add(altarLight);
    lights.points.push(altarLight);
    const brazierL = new THREE.PointLight(0xff8a3a, 7, 8, 2);
    brazierL.position.set(0, 2.5, 1.4);
    altar.add(brazierL);
    lights.points.push(brazierL);

    animes.push((t) => {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2) * 0.7 + 0.3 * wobble(t, 1.3);
      altarLight.intensity = 18 + pulse * 10;
      runeMat.opacity = 0.72 + 0.26 * Math.sin(t * 2.4 + 0.6);
      bloodPoolMat.opacity = 0.62 + 0.2 * Math.sin(t * 3.1);
      brazierL.intensity = 5 + 2.2 * wobble(t, 4.2);
      for (const f of brazierFire) {
        const k = 1 + 0.18 * wobble(t * 1.4, f.ph);
        f.spr.scale.set(0.8 * k, 1.1 * k, 1);
        f.spr.position.y = f.y + 0.06 * wobble(t * 1.1, f.ph + 2);
      }
    });
  }

  /* ── 폐허 성문 초소 ── */
  const gate = new THREE.Group();
  gate.position.set(-10.6, 0, -10.6); gate.rotation.y = 0.78;
  root.add(gate);
  {
    const parts = [];
    // 좌우 탑
    for (const sx of [-2.9, 2.9]) {
      parts.push({ geo: boxUV(THREE, 2.8, 8.2, 2.8, 2.2), matrix: mat4(THREE, sx, 4.1, 0) });
      // 총안(crenel)
      for (let i = -1; i <= 1; i++) {
        parts.push({ geo: boxUV(THREE, 0.55, 0.6, 0.4, 1.2), matrix: mat4(THREE, sx + i * 0.95, 8.2 + 0.3, 1.22) });
        parts.push({ geo: boxUV(THREE, 0.55, 0.6, 0.4, 1.2), matrix: mat4(THREE, sx + i * 0.95, 8.2 + 0.3, -1.22) });
      }
      for (const sz of [-0.9, 0, 0.9]) {
        parts.push({ geo: boxUV(THREE, 0.4, 0.6, 0.55, 1.2), matrix: mat4(THREE, sx + Math.sign(sx) * 1.22, 8.2 + 0.3, sz) });
      }
      // 탑 하단 받침
      parts.push({ geo: boxUV(THREE, 3.3, 0.7, 3.3, 2.2), matrix: mat4(THREE, sx, 0.35, 0) });
    }
    // 뾰족 아치 성문 벽
    parts.push({ geo: archWallGeo(THREE, 3.4, 7.4, 2.3, 5.0, 2.7, 1.2), matrix: mat4(THREE, 0, 0, 0) });
    // 성벽 상단 총안
    for (let i = -1; i <= 1; i++) parts.push({ geo: boxUV(THREE, 0.6, 0.55, 1.1, 1.4), matrix: mat4(THREE, i * 1.05, 7.4 + 0.27, 0) });
    kit.merged(gate, parts, stoneDarkMat, 0, 0, 0, { name: 'ruinedGate' });

    // 철제 포르트쿨리스 (반쯤 올라간 상태)
    const iron = [];
    for (let i = -3; i <= 3; i++) iron.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, 4.9, 5), matrix: mat4(THREE, i * 0.31, 1.35 + 2.45, 0) });
    for (const ry of [1.4, 2.4, 3.4, 4.4, 5.4]) iron.push({ geo: new THREE.BoxGeometry(2.2, 0.1, 0.1), matrix: mat4(THREE, 0, ry, 0) });
    // 창끝
    for (let i = -3; i <= 3; i++) iron.push({ geo: new THREE.ConeGeometry(0.09, 0.3, 5), matrix: mat4(THREE, i * 0.31, 1.2, 0, Math.PI, 0, 0) });
    kit.merged(gate, iron, ironMat, 0, 0, 0, { name: 'portcullis' });
    propCount += 2;

    // 횃불 2기
    const torches = [];
    for (const sx of [-1.72, 1.72]) {
      const br = [{ geo: new THREE.BoxGeometry(0.12, 0.12, 0.5), matrix: mat4(THREE, 0, 0, 0.25) },
        { geo: new THREE.CylinderGeometry(0.11, 0.05, 0.5, 6), matrix: mat4(THREE, 0, 0.22, 0.5) }];
      kit.merged(gate, br, ironMat, sx, 2.8, 0.62);
      const fl = kit.sprite(gate, flameTex, 0xffa050, 0.55, 0.8, sx, 3.25, 1.15);
      kit.sprite(gate, glowTex, 0xff8838, 1.9, 1.9, sx, 3.25, 1.2, { opacity: 0.6 });
      torches.push({ spr: fl, x: sx, y: 3.25, z: 1.15, ph: sx * 3 });
    }
    [-1.72, 1.72].forEach((sx, ti) => {
      const L = new THREE.PointLight(0xff9645, 22, 15, 2);
      L.position.set(sx, 3.4, 1.5);
      gate.add(L); lights.points.push(L); torches[ti].light = L;
    });
    animes.push((t) => {
      for (const tc of torches) {
        const k = 1 + 0.2 * wobble(t * 1.5, tc.ph);
        tc.spr.scale.set(0.55 * k, 0.8 * k, 1);
        tc.spr.position.y = tc.y + 0.05 * wobble(t, tc.ph + 1);
        if (tc.light) tc.light.intensity = 18 + 7 * wobble(t, tc.ph + 4);
      }
    });

    // 성문 안쪽 어둠 포장
    const gp = new THREE.PlaneGeometry(2.4, 4.2); gp.rotateX(-Math.PI / 2);
    kit.mesh(gate, gp, stoneDarkMat, 0, 0.03, -2.2, { cast: false, receive: true });
  }

  /* ── 폐허 석주·기둥·성벽 ── */
  {
    const parts = [];
    const column = (x, z, h, tiltX = 0, tiltZ = 0, cap = true) => {
      const bm = mat4(THREE, x, 0, z, tiltX, 0, tiltZ);
      const M = (m) => bm.clone().multiply(m);
      parts.push({ geo: boxUV(THREE, 1.5, 0.4, 1.5, 1.6), matrix: M(mat4(THREE, 0, 0.2, 0)) });
      parts.push({ geo: new THREE.CylinderGeometry(0.5, 0.58, h, 10, 1), matrix: M(mat4(THREE, 0, 0.4 + h / 2, 0)) });
      if (cap) parts.push({ geo: boxUV(THREE, 1.3, 0.36, 1.3, 1.6), matrix: M(mat4(THREE, 0, 0.4 + h + 0.18, 0)) });
    };
    column(2.6, -8.6, 2.9, 0.02, 0.05);
    column(-4.8, -6.2, 1.35, 0.04, -0.09, false);
    column(10.6, 4.6, 1.9, -0.05, 0.08, false);
    column(-7.6, 7.4, 3.5, 0.03, 0.04);
    column(-1.0, -5.4, 0.8, 0.06, 0.12, false);
    // 쓰러진 기둥 몸통
    for (const [x, z, ry] of [[-6.4, 3.4, 0.7], [8.2, -6.4, 1.9], [2.2, 7.4, 0.3], [-11.8, -1.8, 1.2]]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.5, 0.5, 1.5, 10, 1), matrix: mat4(THREE, x, 0.47, z, 0, ry, Math.PI / 2) });
    }
    // 낮은 폐허 성벽 (블록 나열)
    const wallRun = (x1, z1, x2, z2, hMax) => {
      const len = Math.hypot(x2 - x1, z2 - z1), n = Math.floor(len / 0.95);
      const a = Math.atan2(z2 - z1, x2 - x1);
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        const x = x1 + (x2 - x1) * f, z = z1 + (z2 - z1) * f;
        const h = hMax * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7 + x1)));
        if (rng() < 0.12) continue;
        parts.push({ geo: boxUV(THREE, 0.92, h, 0.62, 1.5), matrix: mat4(THREE, x, h / 2, z, 0, -a + (rng() - 0.5) * 0.1, 0) });
      }
    };
    wallRun(-14.2, 6.3, -10.0, 4.9, 1.15);
    wallRun(9.4, 7.4, 13.8, 5.6, 1.0);
    wallRun(4.6, -12.2, 9.0, -11.2, 0.95);
    wallRun(-5.6, -12.4, -9.4, -11.6, 0.85);
    kit.merged(root, parts, stoneMat, 0, 0, 0, { name: 'ruins' });
    propCount += 1;

    // 덩굴/이끼 덤불 소품 (석주 위)
    const mossG = [];
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU, r = 0.3 + rng() * 0.5;
      mossG.push({ geo: new THREE.SphereGeometry(0.12 + rng() * 0.2, 5, 4), matrix: mat4(THREE, 2.6 + Math.cos(a) * r, 0.7 + rng() * 2.3, -8.6 + Math.sin(a) * r, 0, 0, 0, 1, 0.7, 1) });
    }
    kit.merged(root, mossG, kit.mat({ color: 0x3d4a2c, roughness: 1 }), 0, 0, 0, { name: 'moss' });
  }

  /* ── 고사목 ── */
  {
    const barkParts = [], mossParts = [];
    const trees = [
      [-12.6, 5.2, 8.6, 0.46, 0.4], [-14.2, -3.6, 9.4, 0.5, 1.8], [13.0, -6.2, 8.2, 0.45, 2.6],
      [13.6, 6.4, 7.2, 0.4, 0.9], [-2.8, -14.6, 8.4, 0.44, 3.4], [6.8, 13.6, 6.4, 0.36, 4.6],
      [-14.6, 11.0, 7.4, 0.4, 5.2], [11.4, -13.0, 7.8, 0.42, 1.1],
    ];
    for (const [x, z, h, tr, ry] of trees) addTree(THREE, barkParts, mossParts, rng, { x, z, height: h, trunkR: tr, rotY: ry, depthMax: 4, spread: 1.05 });
    kit.merged(root, barkParts, barkMat, 0, 0, 0, { name: 'deadTrees' });
    propCount += trees.length;
  }

  /* ── 나무 울타리·수레바퀴 ── */
  {
    const wood = [];
    const fenceRun = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1), a = Math.atan2(z2 - z1, x2 - x1);
      const bm = mat4(THREE, x1, 0, z1, 0, -a, 0);
      const M = (m) => bm.clone().multiply(m);
      const n = Math.floor(len / 0.7);
      for (let i = 0; i <= n; i++) {
        const d = i * 0.7;
        if (rng() < 0.12) continue;
        const h = 0.95 + (rng() - 0.5) * 0.2;
        const lean = (rng() - 0.5) * 0.16;
        wood.push({ geo: boxUV(THREE, 0.13, h, 0.13, 1.0), matrix: M(mat4(THREE, d, h / 2, 0, 0, 0, lean)) });
      }
      for (const ry of [0.4, 0.78]) {
        wood.push({ geo: new THREE.BoxGeometry(len, 0.08, 0.06), matrix: M(mat4(THREE, len / 2, ry, 0, 0, 0, 0.02)) });
      }
    };
    fenceRun(4.4, 9.2, 8.6, 8.0);
    fenceRun(-4.2, 9.6, -7.4, 8.6);
    fenceRun(-3.4, -10.4, -6.8, -9.4);
    // 수레바퀴 2개
    for (const [x, z, lying] of [[7.6, 8.6, 1], [-5.6, 6.4, 1]]) {
      const bm = mat4(THREE, x, 0.08, z, lying ? -Math.PI / 2 : 0, 0.6, 0.25);
      const M = (m) => bm.clone().multiply(m);
      wood.push({ geo: new THREE.TorusGeometry(0.62, 0.065, 6, 16), matrix: M(mat4(THREE, 0, 0.62, 0)) });
      wood.push({ geo: new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8), matrix: M(mat4(THREE, 0, 0.62, 0, Math.PI / 2, 0, 0)) });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        wood.push({ geo: new THREE.CylinderGeometry(0.032, 0.032, 1.18, 5), matrix: M(mat4(THREE, 0, 0.62 + Math.cos(a) * 0.59, Math.sin(a) * 0.59, a, 0, 0)) });
      }
    }
    kit.merged(root, wood, woodMat, 0, 0, 0, { name: 'woodProps' });
  }

  /* ── 바위(인스턴스) ── */
  {
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, rockMat, 90);
    mesh.castShadow = true; mesh.receiveShadow = true;
    kit.geos.push(geo);
    const m = new THREE.Matrix4();
    let placed = 0, guard = 0;
    while (placed < 90 && guard++ < 600) {
      const x = rr(rng, -22, 22), z = rr(rng, -22, 22);
      if (nearPath(x, z, 0.5)) continue;
      const s = 0.25 + rng() * rng() * 1.5;
      m.compose(new THREE.Vector3(x, s * 0.22, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3)),
        new THREE.Vector3(s * rr(rng, 0.8, 1.4), s * rr(rng, 0.55, 0.95), s * rr(rng, 0.8, 1.4)));
      mesh.setMatrixAt(placed++, m);
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
  }

  /* ── 안개 평면 ── */
  const mists = [];
  {
    const mk = (x, y, z, w, d, ph) => {
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
      const mm = kit.mesh(root, g, kit.basic({ map: mistTex, color: 0xc6d3d3, transparent: true, opacity: 0.1 + rng() * 0.08, depthWrite: false, fog: false }), x, y, z, { cast: false, receive: false });
      mists.push({ m: mm, x, z, ph, sp: 0.25 + rng() * 0.35 });
    };
    mk(-6, 0.9, -4, 20, 14, 0.3); mk(7, 0.7, 4, 18, 12, 1.4); mk(0, 1.1, -11, 22, 12, 2.2);
    mk(11, 0.8, -9, 16, 12, 3.1); mk(-11, 0.8, 8, 16, 11, 4.0); mk(2, 0.55, 10, 16, 10, 5.2);
    animes.push((t) => {
      for (const f of mists) {
        f.m.position.x = f.x + Math.sin(t * 0.18 + f.ph) * 2.2 * f.sp * 3;
        f.m.position.z = f.z + Math.cos(t * 0.14 + f.ph * 1.3) * 1.4;
      }
    });
  }

  /* ── 빗줄기 ── */
  {
    const N = 1100;
    const pos = new Float32Array(N * 3), base = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      base[i * 3] = rr(rng, -22, 22); base[i * 3 + 1] = rng() * 17; base[i * 3 + 2] = rr(rng, -22, 22);
      pos[i * 3] = base[i * 3]; pos[i * 3 + 1] = base[i * 3 + 1]; pos[i * 3 + 2] = base[i * 3 + 2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    kit.geos.push(g);
    const pm = kit.pointMat({ map: rainTex, color: 0xcfe2ea, size: 0.85, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const pts = new THREE.Points(g, pm);
    pts.frustumCulled = false;
    root.add(pts);
    animes.push((t) => {
      const arr = g.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const y = (base[i * 3 + 1] - t * 11.5) % 17;
        arr[i * 3] = base[i * 3] + 0.06 * (base[i * 3 + 1]); // 바람 기울기
        arr[i * 3 + 1] = y < 0 ? y + 17 : y;
        arr[i * 3 + 2] = base[i * 3 + 2];
      }
      g.attributes.position.needsUpdate = true;
    });
  }

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xa3b8c0, 0x35321f, 1.35);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xc8d6dc, 2.15);
  sun.position.set(14, 26, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -26; sun.shadow.camera.right = 26; sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.05;
  root.add(sun);
  lights.hemisphere = hemi; lights.sun = sun;

  return {
    floorTexture, floorEmissiveTexture: null, ground,
    fog: { type: 'exp2', color: 0x5f6f70, density: 0.010 },
    sky: { top: '#38464c', horizon: '#9daaab', background: horizon, exposure: 1.35 },
    camera: { position: [2.0, 24.0, 31.5], target: [0, 0.3, -2.5], fov: 39 },
    spawn: { player: [1.8, 0, 10.5], facing: Math.PI },
    lights,
    animate: (t) => { for (const fn of animes) fn(t); },
    stats: { props: propCount + 2 },
  };
}

/* ────────────────────────────── 바이옴 1 : 저주받은 숲 · 묘비 ────────────────────────────── */
function buildForest(THREE, kit, root, rng) {
  const SIZE = FIELD_SIZE, S = 1024;
  const P = (x, z) => [(x / SIZE + 0.5) * S, (0.5 - z / SIZE) * S];
  const streamZ = 2.0, streamHalf = 4.4; // 늪/개울 띠 (z = 2 ± 4.4)
  const BR = { x: -0.6, z: 2.0, ry: -0.52 }; // 돌 아치 다리 배치(사선)

  // 길: 근경 → 다리 입구 → 다리 건너 → 원경
  const nearPathPts = [[2.6, 21.5], [0.4, 15.0], [-3.0, 11.6], [-5.0, 10.2]];
  const farPath = [[3.9, -5.6], [2.0, -9.4], [-1.0, -13.0], [-4.5, -18.5]];
  const bez = (pts, t) => {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * pts[0][0] + b * pts[1][0] + c * pts[2][0] + d * pts[3][0],
      a * pts[0][1] + b * pts[1][1] + c * pts[2][1] + d * pts[3][1]];
  };
  const npPts = [], fpPts = [];
  for (let i = 0; i <= 70; i++) npPts.push(bez(nearPathPts, i / 70));
  for (let i = 0; i <= 70; i++) fpPts.push(bez(farPath, i / 70));
  const npPx = npPts.map(([x, z]) => P(x, z)), fpPx = fpPts.map(([x, z]) => P(x, z));
  const inWater = (x, z, pad = 0) => Math.abs(z - streamZ) < streamHalf + pad;
  const toBridgeLocal = (x, z) => {
    const dx = x - BR.x, dz = z - BR.z;
    const c = Math.cos(-BR.ry), s = Math.sin(-BR.ry);
    return [dx * c + dz * s, -dx * s + dz * c];
  };
  const onBridgeCorridor = (x, z, pad = 0) => {
    const [lx, lz] = toBridgeLocal(x, z);
    return Math.abs(lx) < 2.5 + pad && Math.abs(lz) < 9.6 + pad;
  };
  const nearPath = (x, z, pad = 0) => {
    for (const [px, pz] of npPts) if ((px - x) ** 2 + (pz - z) ** 2 < (1.9 + pad) ** 2) return true;
    for (const [px, pz] of fpPts) if ((px - x) ** 2 + (pz - z) ** 2 < (1.9 + pad) ** 2) return true;
    return false;
  };

  /* ── 바닥 텍스처 ── */
  const floorTexture = makeTex(THREE, kit, S, S, (ctx, W, H) => {
    ctx.fillStyle = '#212c22'; ctx.fillRect(0, 0, W, H);
    const patchCols = ['#17211a', '#2a3a28', '#263325', '#2c2a20', '#1b2620', '#303c28', '#2f2a1c'];
    for (let i = 0; i < 120; i++) {
      const x = rng() * W, y = rng() * H, r = 40 + rng() * 190;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const col = pick(rng, patchCols);
      g.addColorStop(0, hexA(col, 0.42)); g.addColorStop(1, hexA(col, 0));
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 늪 가장자리 진흙/물기 (z=2±4.4)
    const bandTop = P(0, streamZ + streamHalf)[1], bandBot = P(0, streamZ - streamHalf)[1];
    const wg = ctx.createLinearGradient(0, bandTop - 44, 0, bandBot + 44);
    wg.addColorStop(0, 'rgba(12,18,17,0)'); wg.addColorStop(0.16, 'rgba(12,17,15,0.68)');
    wg.addColorStop(0.5, 'rgba(8,16,17,0.92)'); wg.addColorStop(0.84, 'rgba(12,17,15,0.68)'); wg.addColorStop(1, 'rgba(12,18,17,0)');
    ctx.fillStyle = wg; ctx.fillRect(0, bandTop - 44, W, bandBot - bandTop + 88);
    // 이끼·잔디
    const grassCols = ['#3c4f33', '#4c6040', '#2f4029', '#586c46', '#283724', '#44563a'];
    for (let i = 0; i < 520; i++) {
      const wx = rr(rng, -24, 24), wz = rr(rng, -24, 24);
      if (nearPath(wx, wz, 0.2) || inWater(wx, wz, 0.4)) continue;
      const [cx, cy] = P(wx, wz);
      const blades = 4 + Math.floor(rng() * 8);
      for (let b = 0; b < blades; b++) {
        const bx = cx + (rng() - 0.5) * 26, by = cy + (rng() - 0.5) * 20;
        const len = 6 + rng() * 12, ang = -Math.PI / 2 + (rng() - 0.5) * 1.6;
        ctx.strokeStyle = hexA(pick(rng, grassCols), 0.8);
        ctx.lineWidth = 1 + rng() * 0.9;
        ctx.beginPath(); ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + Math.cos(ang) * len * 0.5, by + Math.sin(ang) * len * 0.6, bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
        ctx.stroke();
      }
    }
    // 포석 길
    const stoneCols = ['#4c5a52', '#5b6a60', '#414d47', '#68766b', '#536056', '#3a453f'];
    const placeStone = (cx, cy, ang, w, h) => {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
      ctx.fillStyle = pick(rng, stoneCols);
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 2.4); ctx.fill();
      ctx.strokeStyle = 'rgba(9,13,11,0.9)'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = 'rgba(195,215,208,0.1)'; ctx.fillRect(-w / 2 + 1.5, -h / 2 + 1.2, w - 3, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(-w / 2 + 1.5, h / 2 - 3, w - 3, 2.2);
      ctx.fillStyle = 'rgba(58,86,48,0.35)'; ctx.fillRect(-w / 2 + 2 + rng() * (w - 8), h / 2 - 2, 4 + rng() * 5, 3);
      ctx.restore();
    };
    const pavePath = (pxArr, halfW, stp) => {
      for (let i = 0; i < pxArr.length; i++) {
        const a = pxArr[Math.max(0, i - 1)], b = pxArr[Math.min(pxArr.length - 1, i + 1)];
        const tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
        const th = Math.atan2(ty, tx), nx = -ty / tl, ny = tx / tl;
        const [cx, cy] = pxArr[i];
        for (let lat = -halfW; lat <= halfW; lat += stp) {
          if (rng() < 0.08) continue;
          const jt = (rng() - 0.5) * 5;
          placeStone(cx + nx * lat + (tx / tl) * jt, cy + ny * lat + (ty / tl) * jt, th + Math.PI / 2 + (rng() - 0.5) * 0.35, 12 + rng() * 7, 9 + rng() * 5);
        }
      }
    };
    pavePath(npPx, 32, 14);
    pavePath(fpPx, 32, 14);
    // 묘역 흙길/뿌리
    ctx.strokeStyle = 'rgba(28,22,16,0.7)';
    for (let i = 0; i < 26; i++) {
      let x = rng() * W, y = rng() * H, ang = rng() * TAU;
      ctx.lineWidth = 2 + rng() * 4;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { ang += (rng() - 0.5) * 1.2; x += Math.cos(ang) * (18 + rng() * 26); y += Math.sin(ang) * (14 + rng() * 20); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // 자갈
    for (let i = 0; i < 240; i++) {
      const x = rng() * W, y = rng() * H, r = 1.2 + rng() * 3;
      ctx.fillStyle = 'rgba(8,11,9,0.5)'; ctx.beginPath(); ctx.ellipse(x + 1, y + 1.2, r, r * 0.75, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = pick(rng, ['#58655c', '#69766c', '#47554d', '#76857a']);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.75, 0, 0, TAU); ctx.fill();
    }
    // 물가 갈대
    for (let i = 0; i < 160; i++) {
      const wx = rr(rng, -23, 23), wz = streamZ + (rng() < 0.5 ? 1 : -1) * (streamHalf - rr(rng, 0.1, 0.9));
      const [x, y] = P(wx, wz);
      ctx.strokeStyle = hexA(pick(rng, ['#3e4d2a', '#556136', '#2e3a20']), 0.9); ctx.lineWidth = 1.6;
      const len = 12 + rng() * 16, bend = (rng() - 0.5) * 8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + bend * 0.4, y - len * 0.6, x + bend, y - len); ctx.stroke();
    }
  }, { wrap: false, aniso: 8 });

  /* ── 하늘 ── */
  const horizon = 0x3f6474;
  makeSkyDome(THREE, kit, root, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1a28'); g.addColorStop(0.3, '#173446'); g.addColorStop(0.435, '#2f5c72');
    g.addColorStop(0.48, '#55879c'); g.addColorStop(0.5, '#7fa9b8'); g.addColorStop(0.53, '#22454b'); g.addColorStop(0.62, '#0e1f1f'); g.addColorStop(1, '#050c0c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 달빛 광원 (지평선 위 우상단 — 프리뷰 시야에 들어오도록 낮게)
    const mx = W * 0.67, my = H * 0.445;
    const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 210);
    mg.addColorStop(0, 'rgba(235,250,255,1)'); mg.addColorStop(0.14, 'rgba(180,225,245,0.65)'); mg.addColorStop(1, 'rgba(80,140,170,0)');
    ctx.fillStyle = mg; ctx.fillRect(mx - 210, my - 210, 420, 420);
    // 구름
    for (let i = 0; i < 90; i++) {
      const x = rng() * W, y = rng() * H * 0.44, rx = 60 + rng() * 200, ry = 12 + rng() * 36;
      const col = rng() < 0.6 ? '6,16,24' : '110,160,185';
      const cg = ctx.createRadialGradient(x, y, 0, x, y, rx);
      cg.addColorStop(0, `rgba(${col},${col.startsWith('6') ? 0.34 : 0.12})`); cg.addColorStop(1, `rgba(${col},0)`);
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
      ctx.fillStyle = cg; ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2); ctx.restore();
    }
    // 지평선 침엽수·고목 실루엣
    ctx.fillStyle = '#071214';
    ctx.beginPath(); ctx.moveTo(0, H * 0.5);
    let x = 0;
    while (x < W) {
      const w = 8 + rng() * 22, h = 12 + rng() * 44;
      ctx.lineTo(x + w * 0.15, H * 0.5); ctx.lineTo(x + w * 0.5, H * 0.5 - h); ctx.lineTo(x + w * 0.85, H * 0.5); x += w * 0.9;
      if (rng() < 0.1) { x += 30 + rng() * 60; ctx.lineTo(x, H * 0.5); }
    }
    ctx.lineTo(W, H * 0.5); ctx.lineTo(W, H * 0.56); ctx.lineTo(0, H * 0.56); ctx.closePath(); ctx.fill();
  });

  /* ── 지면 ── */
  const skirtMat = kit.mat({ color: 0x0f1916, roughness: 1, metalness: 0 });
  const skirtGeo = new THREE.PlaneGeometry(280, 280, 1, 1); skirtGeo.rotateX(-Math.PI / 2);
  kit.mesh(root, skirtGeo, skirtMat, 0, -0.07, 0, { cast: false, receive: false }).name = 'distantSkirt';
  const groundMat = kit.mat({ map: floorTexture, roughness: 0.94, metalness: 0.03, color: 0xffffff });
  const groundGeo = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = kit.mesh(root, groundGeo, groundMat, 0, 0, 0, { cast: false, receive: true });
  ground.name = 'ground';
  /* v4.4 — 저주받은 숲: 젖은 오솔길 · 늪 가장자리 웅덩이 · 높은 이끼 · 그을음 상태 레이어 */
  {
    const nz = makeMaskNoise(23);
    const maskTex = makeFieldMaskTex(THREE, kit, (x, z) => {
      const dRoad = Math.min(distToPolyline2(x, z, npPts), distToPolyline2(x, z, fpPts));
      const onBridge = onBridgeCorridor(x, z, 0.25) ? 1 : 0;
      const road = Math.max(1 - fsSmooth(1.3, 2.5, dRoad + (nz(x * 0.7, z * 0.7) - 0.5) * 0.7), onBridge * 0.45);
      const wBand = 1 - fsSmooth(streamHalf - 1.6, streamHalf + 0.5, Math.abs(z - streamZ));
      const water = wBand * (1 - onBridge);
      const pn = nz.fbm(x * 0.40 + 3.1, z * 0.52 + 9.4);
      const puddle = fsClamp01(fsSmooth(0.535, 0.645, pn + 0.20 * water) * (0.35 + 0.65 * Math.max(road, water)) * (1 - onBridge));
      const mn = nz.fbm(x * 0.48 + 19.0, z * 0.48 + 8.0);
      const moss = fsClamp01(fsSmooth(0.34, 0.60, mn + 0.15 * (1 - road)) * (1 - road * 0.7) * (1 - water * 0.6));
      const sn = nz.fbm(x * 0.82 + 41.0, z * 0.82 + 17.0);
      const soot = fsSmooth(0.62, 0.78, sn) * 0.72 * (1 - water);
      return { road, puddle, moss, soot };
    });
    applyFieldStateLayer(THREE, groundMat, maskTex, { moss: 1.15, puddle: 0.66, soot: 0.75, wet: 0.95, ao: 0.9, rim: 3.2 });
  }

  /* ── 공용 재질 ── */
  const stoneTex = makeMasonryTex(THREE, kit, rng, {
    tones: ['#50615a', '#43524b', '#5c6e65', '#39473f', '#4a5a52'], mortar: '#0f1714', moss: '#2e4527', mossAmt: 1.25,
  });
  const stoneMat = kit.mat({ map: stoneTex, roughness: 0.9, metalness: 0.05 });
  const tombMat = kit.mat({ map: stoneTex, color: 0xdfe7e2, roughness: 0.92, metalness: 0.03 });
  const barkMat = kit.mat({ color: 0x231f1a, roughness: 0.98, metalness: 0 });
  const mossMat = kit.mat({ color: 0x39492d, roughness: 1, metalness: 0 });
  const ironMat = kit.mat({ color: 0x15191b, roughness: 0.55, metalness: 0.8 });
  const rockMat = kit.mat({ color: 0x3e4a45, roughness: 0.95, metalness: 0.03, flatShading: true });

  const glowTex = makeGlowTex(THREE, kit);
  const blueGlowTex = makeGlowTex(THREE, kit, 'rgba(220,248,255,1)', 'rgba(80,200,255,0.55)');
  const flameTex = makeFlameTex(THREE, kit, '218,248,255', '74,186,255', '26,110,230');
  const mistTex = makeMistTex(THREE, kit);
  const dotTex = makeDotTex(THREE, kit);

  const animes = [];
  const lights = { points: [] };
  let propCount = 0;

  /* ── 늪/개울 수면 ── */
  {
    const waterTex = makeTex(THREE, kit, 512, 256, (ctx, W, H) => {
      ctx.fillStyle = '#16363d'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 110; i++) {
        const x = rng() * W, y = rng() * H, rx = 14 + rng() * 54, ry = 1.5 + rng() * 4;
        ctx.strokeStyle = rng() < 0.55 ? 'rgba(150,205,215,0.42)' : 'rgba(6,16,18,0.5)';
        ctx.lineWidth = 1 + rng() * 1.6;
        ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.stroke();
      }
      for (let i = 0; i < 40; i++) {
        const x = rng() * W, y = rng() * H, r = 30 + rng() * 70;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(40,84,92,0.22)'); g.addColorStop(1, 'rgba(40,84,92,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // 수련잎
      for (let i = 0; i < 22; i++) {
        const x = rng() * W, y = rng() * H, r = 6 + rng() * 12;
        ctx.fillStyle = 'rgba(36,62,42,0.85)'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, rng() * 3, 0.3, TAU - 0.3); ctx.lineTo(x, y); ctx.fill();
      }
    }, { wrap: true, repeat: [3, 1], aniso: 4 });
    const waterMat = kit.mat({ map: waterTex, color: 0xcfe9ee, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.94, emissive: 0x12343f, emissiveIntensity: 1.1 });
    // 기슭이 유기적으로 굽은 수면 리본
    const segsX = 56;
    const wg = new THREE.PlaneGeometry(SIZE + 3.0, 1, segsX, 1);
    wg.rotateX(-Math.PI / 2);
    {
      const pos = wg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const side = pos.getZ(i) >= 0 ? 1 : -1;
        const wav = Math.sin(px * 0.42 + 0.7) * 0.85 + Math.sin(px * 0.19 + 2.1) * 0.65;
        pos.setZ(i, side * (streamHalf + wav));
        pos.setY(i, 0);
      }
      pos.needsUpdate = true;
      wg.computeVertexNormals();
    }
    const water = kit.mesh(root, wg, waterMat, 0, 0.02, streamZ, { cast: false, receive: true });
    water.name = 'water';
    animes.push((t) => {
      waterTex.offset.x = (t * 0.012) % 1;
      waterTex.offset.y = Math.sin(t * 0.25) * 0.01;
    });
  }

  /* ── 돌 아치 다리 (hero) ── */
  {
    const g = new THREE.Group();
    g.position.set(BR.x, 0, BR.z); g.rotation.y = BR.ry; root.add(g);
    const parts = [];
    const z0 = -6.2, z1 = 6.2, span = z1 - z0;
    const deckH = (z) => 0.22 + 2.15 * Math.pow(Math.max(0, 1 - (z / 5.6) ** 2), 0.8);
    const segN = 16, segLen = span / segN;
    for (let i = 0; i < segN; i++) {
      const za = z0 + i * segLen, zb = za + segLen, zm = (za + zb) / 2;
      const ha = deckH(za), hb = deckH(zb), hm = (ha + hb) / 2;
      const slope = Math.atan2(hb - ha, segLen);
      // 바닥 슬래브
      parts.push({ geo: boxUV(THREE, 3.4, 0.32, segLen * 1.05, 1.8), matrix: mat4(THREE, 0, hm - 0.16, zm, -slope, 0, 0) });
      // 난간 낮은 벽 + 기둥
      for (const sx of [-1.62, 1.62]) {
        if (i % 4 !== 3) parts.push({ geo: boxUV(THREE, 0.36, 0.62, segLen * 0.98, 1.4), matrix: mat4(THREE, sx, hm + 0.31, zm, -slope, 0, 0) });
        else parts.push({ geo: boxUV(THREE, 0.36, 0.95, 0.46, 1.4), matrix: mat4(THREE, sx, hm + 0.48, zm - segLen * 0.28, -slope, 0, 0) });
        parts.push({ geo: boxUV(THREE, 0.5, 1.02, 0.5, 1.4), matrix: mat4(THREE, sx, hm + 0.5, zm + segLen * 0.48, -slope, 0, 0) });
      }
    }
    // 교각 2개 + 반원 아치 (다리 측면으로 뚤린 아치)
    for (const pz of [-1.75, 1.75]) {
      parts.push({ geo: boxUV(THREE, 3.0, 2.5, 1.3, 1.6), matrix: mat4(THREE, 0, 1.15, pz) });
      for (const s of [-1, 1]) {
        const az = pz + s * 1.15;
        parts.push({ geo: new THREE.TorusGeometry(1.55, 0.44, 7, 16, Math.PI), matrix: mat4(THREE, 0, 0.1, az, 0, Math.PI / 2, 0) });
      }
    }
    // 양 끝 교대 + 접근 계단
    for (const s of [-1, 1]) {
      const ez = s > 0 ? z1 + 0.55 : z0 - 0.55;
      parts.push({ geo: boxUV(THREE, 4.0, 1.0, 1.9, 1.8), matrix: mat4(THREE, 0, 0.42, ez) });
      for (let k = 0; k < 3; k++) {
        const sz = s > 0 ? ez + 1.25 + k * 0.55 : ez - 1.25 - k * 0.55;
        const h = 0.62 - k * 0.18;
        parts.push({ geo: boxUV(THREE, 3.2, h, 0.62, 1.6), matrix: mat4(THREE, 0, h / 2, sz) });
      }
    }
    kit.merged(g, parts, stoneMat, 0, 0, 0, { name: 'stoneArchBridge' });
    propCount += 1;
  }

  /* ── 묘비 (변형 4종을 병합) ── */
  {
    const variants = [makeTombVariant(THREE, 0), makeTombVariant(THREE, 1), makeTombVariant(THREE, 2), makeTombVariant(THREE, 3)];
    const spots = [
      // 원경 묘역
      [-8.0, -4.8], [-10.2, -6.3], [-12.4, -4.6], [-13.4, -8.2], [-9.0, -8.8], [-6.2, -10.6],
      [-11.4, -11.2], [-14.0, -12.4], [-7.0, -13.6], [5.6, -5.2], [7.6, -4.6], [10.4, -6.2],
      [12.2, -4.8], [13.2, -8.4], [8.6, -8.8], [5.8, -10.4], [11.2, -11.4], [3.6, -12.6],
      [14.0, -11.8], [4.4, -8.4],
      // 근경 묘역
      [-7.4, 8.6], [-9.6, 10.2], [-12.2, 8.6], [-13.0, 11.6], [-6.0, 11.8], [-10.8, 13.2],
      [5.4, 8.6], [7.6, 9.6], [10.2, 8.4], [12.6, 10.2], [6.8, 12.2], [11.6, 12.8],
      [-8.6, 13.4], [13.6, 13.0], [4.8, 11.4], [-14.2, 9.6],
    ];
    const parts = [];
    let placed = 0;
    for (const [x, z] of spots) {
      if (inWater(x, z, 0.6) || onBridgeCorridor(x, z, 1.4) || nearPath(x, z, 0.4)) continue;
      const v = variants[Math.floor(rng() * variants.length)];
      const s = 0.78 + rng() * 0.5;
      const tilt = (rng() - 0.5) * 0.36, tilt2 = (rng() - 0.5) * 0.3;
      parts.push({ geo: v, keep: true, matrix: mat4(THREE, x, 0, z, tilt, rng() * TAU, tilt2, s) });
      placed++;
    }
    kit.merged(root, parts, tombMat, 0, 0, 0, { name: 'tombstones' });
    propCount += placed;

    // 십자가 묘비 몇 기 추가 (작은 언덕 느낌)
    const crossParts = [];
    for (const [x, z, rot] of [[-2.8, 11.2, 0.3], [3.0, -6.6, 1.1], [-11.0, 6.2, 0.8], [9.2, 11.8, 2.2]]) {
      if (inWater(x, z, 0.5) || onBridgeCorridor(x, z, 1.2)) continue;
      crossParts.push({ geo: variants[1], keep: true, matrix: mat4(THREE, x, 0, z, 0.08, rot, -0.1, 1.15) });
    }
    if (crossParts.length) kit.merged(root, crossParts, tombMat, 0, 0, 0, { name: 'tombCrosses' });
    for (const v of variants) { v.dispose(); }
  }

  /* ── 철제 울타리 ── */
  {
    const iron = [], st = [];
    addIronFence(THREE, iron, st, rng, -14.4, -4.2, -14.4, -11.5, { skip: 0.06 });
    addIronFence(THREE, iron, st, rng, -13.6, 7.6, -5.4, 7.6, { skip: 0.05 });
    addIronFence(THREE, iron, st, rng, 4.4, 13.2, 13.8, 13.2, { skip: 0.08 });
    addIronFence(THREE, iron, st, rng, 4.2, -3.8, 4.2, -12.2, { skip: 0.08 });
    addIronFence(THREE, iron, st, rng, 14.2, -4.2, 14.2, -11.8, { skip: 0.1 });
    addIronFence(THREE, iron, st, rng, -3.6, 13.6, 3.6, 13.6, { skip: 0.14 });
    kit.merged(root, iron, ironMat, 0, 0, 0, { name: 'ironFences' });
    kit.merged(root, st, stoneMat, 0, 0, 0, { name: 'fencePosts' });
    propCount += 6;
  }

  /* ── 묘실(납골당) 2기 ── */
  {
    const cryptParts = [];
    const buildCrypt = (cx, cz, ry) => {
      const bm = mat4(THREE, cx, 0, cz, 0, ry, 0);
      const M = (m) => bm.clone().multiply(m);
      // 기단 + 2단 계단
      cryptParts.push({ geo: boxUV(THREE, 3.8, 0.35, 4.8, 1.8), matrix: M(mat4(THREE, 0, 0.175, 0)) });
      cryptParts.push({ geo: boxUV(THREE, 3.4, 0.22, 1.0, 1.6), matrix: M(mat4(THREE, 0, 0.11, 2.75) ) });
      // 본체
      cryptParts.push({ geo: boxUV(THREE, 3.2, 2.9, 4.2, 2.0), matrix: M(mat4(THREE, 0, 0.35 + 1.45, 0)) });
      // 지붕 (삼각 프리즘)
      {
        const s = new THREE.Shape();
        s.moveTo(-1.95, 0); s.lineTo(1.95, 0); s.lineTo(0, 1.25); s.closePath();
        const g = extrudeShape(THREE, s, 4.7, 0, 0.45);
        cryptParts.push({ geo: g, matrix: M(mat4(THREE, 0, 0.35 + 2.9, 0, 0, Math.PI / 2, 0)) });
      }
      // 전면 박공 + 필라스터
      for (const sx of [-1.35, 1.35]) cryptParts.push({ geo: boxUV(THREE, 0.42, 2.9, 0.28, 1.2), matrix: M(mat4(THREE, sx, 0.35 + 1.45, 2.12)) });
      cryptParts.push({ geo: boxUV(THREE, 3.2, 0.36, 0.34, 1.2), matrix: M(mat4(THREE, 0, 0.35 + 2.72, 2.12)) });
      // 전면 뾰족 아치 개구부 (검은 입구)
      const arch = archWallGeo(THREE, 3.1, 2.75, 1.35, 2.25, 1.15, 0.24);
      cryptParts.push({ geo: arch, matrix: M(mat4(THREE, 0, 0.35, 2.16)) });
      // 입구 안쪽 어둠 (본체 전면 바로 앞, 아치 개구부 뒤)
      const dk = new THREE.PlaneGeometry(1.4, 2.3);
      const dm = bm.clone().multiply(mat4(THREE, 0, 0.35 + 1.15, 2.115));
      const dp = new THREE.Vector3(), dq = new THREE.Quaternion(), ds = new THREE.Vector3();
      dm.decompose(dp, dq, ds);
      const dark = kit.mesh(root, dk, kit.basic({ color: 0x030707 }), dp.x, dp.y, dp.z, { cast: false, receive: false });
      dark.quaternion.copy(dq);
    };
    buildCrypt(-13.4, 10.6, 1.05);
    buildCrypt(12.6, -8.8, -0.95);
    kit.merged(root, cryptParts, stoneMat, 0, 0, 0, { name: 'crypts' });
    propCount += 2;
  }

  /* ── (다리 접근 계단은 돌 아치 다리 블록에 통합) ── */

  /* ── 저주받은 숲 거목 ── */
  const mossSway = [];
  {
    const barkParts = [], mossParts = [];
    const trees = [
      [-9.4, 0.6, 11.0, 0.95, 0.4, 7, 2.9], [9.0, -1.6, 10.6, 0.9, 1.9, 7, 2.8], [-13.6, -3.2, 9.4, 0.72, 3.2, 5, 2.2],
      [12.6, 9.4, 9.2, 0.72, 4.4, 5, 2.2], [-11.6, 12.2, 8.8, 0.68, 5.1, 5, 2.1], [2.6, -13.6, 10.0, 0.78, 0.8, 6, 2.4],
      [-4.2, -14.8, 9.2, 0.72, 2.4, 5, 2.2], [13.8, -13.2, 9.0, 0.7, 1.2, 5, 2.1], [-15.2, 6.0, 8.4, 0.64, 3.8, 4, 1.9],
      [15.0, 2.4, 8.2, 0.62, 5.4, 4, 1.9], [7.2, 14.2, 7.6, 0.6, 2.8, 4, 1.8], [-6.8, 14.6, 7.4, 0.58, 0.2, 4, 1.8],
    ];
    for (const [x, z, h, tr, ry, roots, rootR] of trees) {
      addTree(THREE, barkParts, mossParts, rng, { x, z, height: h, trunkR: tr, rotY: ry, depthMax: 4, spread: 1.1, moss: true, roots, rootR });
    }
    kit.merged(root, barkParts, barkMat, 0, 0, 0, { name: 'cursedTrees' });
    kit.merged(root, mossParts, mossMat, 0, 0, 0, { name: 'hangingMoss', cast: false });
    propCount += trees.length;
  }

  /* ── 바위(인스턴스) ── */
  {
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, rockMat, 70);
    mesh.castShadow = true; mesh.receiveShadow = true;
    kit.geos.push(geo);
    const m = new THREE.Matrix4();
    let placed = 0, guard = 0;
    while (placed < 70 && guard++ < 600) {
      const x = rr(rng, -22, 22), z = rr(rng, -22, 22);
      if (nearPath(x, z, 0.4) || onBridgeCorridor(x, z, 1.0)) continue;
      if (inWater(x, z, -1.6)) continue;
      const s = 0.3 + rng() * rng() * 1.6;
      m.compose(new THREE.Vector3(x, s * 0.2, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3)),
        new THREE.Vector3(s * rr(rng, 0.8, 1.5), s * rr(rng, 0.5, 0.9), s * rr(rng, 0.8, 1.5)));
      mesh.setMatrixAt(placed++, m);
    }
    mesh.count = placed; mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
    // 물가 바위
    const wParts = [];
    for (let i = 0; i < 16; i++) {
      const x = rr(rng, -20, 20), side = rng() < 0.5 ? 1 : -1;
      const z = streamZ + side * (streamHalf + rr(rng, -0.5, 0.6));
      if (onBridgeCorridor(x, z, 1.0)) continue;
      const s = 0.5 + rng() * 1.1;
      wParts.push({ geo: new THREE.DodecahedronGeometry(s, 0), matrix: mat4(THREE, x, s * 0.22, z, rng() * 3, rng() * 3, rng() * 3, 1, 0.65, 1) });
    }
    kit.merged(root, wParts, rockMat, 0, 0, 0, { name: 'waterRocks' });
  }

  /* ── 푸른 영혼불 ── */
  {
    const wisps = [
      [-9.8, 1.4, -5.0], [-12.6, 1.6, -9.2], [6.8, 1.3, -7.6], [11.2, 1.5, -6.0],
      [9.2, 1.4, 8.8], [-10.2, 1.3, 9.4], [4.0, 1.2, -6.4], [-4.0, 1.5, -1.0],
      [3.0, 1.1, 2.4], [-6.4, 1.2, 3.4], [2.5, 3.0, -3.5], [-3.7, 3.0, 7.5],
      [7.8, 1.2, -1.4], [-8.4, 1.3, 1.6], [-2.8, 1.1, 11.0], [4.4, 1.2, 11.8],
    ];
    const wispData = [];
    wisps.forEach(([x, y, z], i) => {
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      root.add(grp);
      const size = 0.9 + rng() * 0.5;
      const glow = kit.sprite(grp, blueGlowTex, 0x46b8ff, size * 2.6, size * 2.6, 0, 0, 0, { opacity: 0.75 });
      const core = kit.sprite(grp, glowTex, 0xd8f4ff, size * 0.9, size * 0.9, 0, 0, 0, { opacity: 1 });
      const flame = kit.sprite(grp, flameTex, 0x8fd8ff, size * 0.78, size * 1.25, 0, 0.18, 0, { opacity: 0.95 });
      // 바닥 반사광
      const refl = kit.sprite(grp, blueGlowTex, 0x2a86c8, size * 3.0, size * 1.4, 0, -y + 0.06, 0, { opacity: 0.3 });
      refl.material.blending = THREE.AdditiveBlending;
      let light = null;
      if (i % 2 === 0) {
        light = new THREE.PointLight(0x4cc0ff, 14, 11, 2);
        light.position.set(0, 0.2, 0);
        grp.add(light); lights.points.push(light);
      }
      wispData.push({ grp, glow, core, flame, refl, light, y, ph: rng() * TAU, size, speed: 0.8 + rng() * 0.7 });
    });
    animes.push((t) => {
      for (const w of wispData) {
        const bob = Math.sin(t * w.speed + w.ph) * 0.22 + Math.sin(t * w.speed * 2.3 + w.ph * 1.7) * 0.08;
        w.grp.position.y = w.y + bob;
        const fl = 1 + 0.14 * wobble(t * 1.5, w.ph) ;
        w.glow.scale.set(w.size * 2.6 * fl, w.size * 2.6 * fl, 1);
        w.flame.scale.set(w.size * 0.78 * (2 - fl), w.size * 1.25 * fl, 1);
        w.refl.scale.set(w.size * 3.0 * (2 - fl * 0.9), w.size * 1.4, 1);
        w.refl.position.y = -w.y - bob + 0.06;
        if (w.light) w.light.intensity = 11 + 4.5 * wobble(t * 1.6, w.ph + 2);
      }
    });
    propCount += wisps.length;
  }

  /* ── 달빛 광선 (신성한 빛줄기) ── */
  {
    const rayTex = makeTex(THREE, kit, 64, 256, (ctx, W, H) => {
      ctx.clearRect(0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(190,230,255,0.6)'); g.addColorStop(0.55, 'rgba(160,215,245,0.28)'); g.addColorStop(1, 'rgba(140,200,235,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const g2 = ctx.createLinearGradient(0, 0, W, 0);
      g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.28, 'rgba(0,0,0,0)'); g2.addColorStop(0.72, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
    });
    const rayMat = kit.basic({ map: rayTex, color: 0x9fd4f0, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const rays = [];
    for (const [x, z, w, h, rz] of [[8, -5, 5.5, 26, -0.42], [5.5, -8, 4, 22, -0.36], [10.5, 0.5, 4.5, 24, -0.46]]) {
      const g = new THREE.PlaneGeometry(w, h);
      const m = kit.mesh(root, g, rayMat, x, 10.5, z, { cast: false, receive: false });
      m.rotation.set(0.18, 0.25, rz);
      m.renderOrder = 5;
      rays.push(m);
    }
    animes.push((t) => { rayMat.opacity = 0.14 + 0.04 * Math.sin(t * 0.7); });
  }

  /* ── 안개 ── */
  const mists = [];
  {
    const mk = (x, y, z, w, d, ph, col, op) => {
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
      const mm = kit.mesh(root, g, kit.basic({ map: mistTex, color: col, transparent: true, opacity: op, depthWrite: false, fog: false }), x, y, z, { cast: false, receive: false });
      mists.push({ m: mm, x, z, ph, sp: 0.2 + rng() * 0.3 });
    };
    mk(0, 0.75, 2.0, 26, 11, 0.4, 0xa8c8d0, 0.2);
    mk(-9, 0.8, 1.0, 18, 12, 1.7, 0x9fc2cc, 0.16);
    mk(9, 0.8, 3.0, 18, 12, 2.8, 0x9fc2cc, 0.16);
    mk(0, 1.0, -11, 24, 12, 3.6, 0x8fb4c0, 0.15);
    mk(0, 0.9, 12, 22, 11, 4.8, 0x8fb4c0, 0.13);
    animes.push((t) => {
      for (const f of mists) {
        f.m.position.x = f.x + Math.sin(t * 0.16 + f.ph) * 2.0;
        f.m.position.z = f.z + Math.cos(t * 0.12 + f.ph * 1.4) * 1.2;
        f.m.material.opacity = (0.12 + 0.05 * Math.sin(t * 0.4 + f.ph));
      }
    });
  }

  /* ── 반딧불/영혼 입자 ── */
  {
    const N = 150;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rr(rng, -20, 20); pos[i * 3 + 1] = 0.5 + rng() * 5; pos[i * 3 + 2] = rr(rng, -20, 20);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    kit.geos.push(g);
    const pm = kit.pointMat({ map: dotTex, color: 0x7fdcff, size: 0.2, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(g, pm); pts.frustumCulled = false; root.add(pts);
    animes.push((t) => {
      const arr = g.attributes.position.array;
      for (let i = 0; i < N; i++) {
        arr[i * 3 + 1] += Math.sin(t * 0.8 + i) * 0.0015;
        arr[i * 3] += Math.cos(t * 0.5 + i * 1.3) * 0.0015;
      }
      g.attributes.position.needsUpdate = true;
    });
  }

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0x9fc8d8, 0x1c2c25, 1.55);
  root.add(hemi);
  const moon = new THREE.DirectionalLight(0xa9d4e6, 3.5);
  moon.position.set(16, 26, 8);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -26; moon.shadow.camera.right = 26; moon.shadow.camera.top = 26; moon.shadow.camera.bottom = -26;
  moon.shadow.camera.near = 1; moon.shadow.camera.far = 80;
  moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.05;
  root.add(moon);
  const fill = new THREE.PointLight(0x4a9aba, 50, 42, 2);
  fill.position.set(0, 8, 2);
  root.add(fill); lights.points.push(fill);
  lights.hemisphere = hemi; lights.sun = moon;

  return {
    floorTexture, floorEmissiveTexture: null, ground,
    fog: { type: 'exp2', color: 0x264652, density: 0.011 },
    sky: { top: '#0b1a28', horizon: '#7fa9b8', background: 0x4d7d8e, exposure: 1.55 },
    camera: { position: [1.0, 24.0, 31.5], target: [-0.6, 0.3, -1.8], fov: 39 },
    spawn: { player: [1.4, 0, 11.0], facing: Math.PI },
    lights,
    animate: (t) => { for (const fn of animes) fn(t); },
    stats: { props: propCount },
  };
}

/* ────────────────────────────── 바이옴 2 : 지옥 성채 황무지 ────────────────────────────── */
function buildAbyss(THREE, kit, root, rng) {
  const SIZE = FIELD_SIZE, S = 1024;
  const P = (x, z) => [(x / SIZE + 0.5) * S, (0.5 - z / SIZE) * S];

  /* ── 바닥: 현무암 판 + 용암 균열 (알베도 + 발광 맵 쌍) ── */
  // 뒤틀린 판 격자
  const GX = 9, GY = 9;
  const grid = [];
  for (let gy = 0; gy <= GY; gy++) {
    grid.push([]);
    for (let gx = 0; gx <= GX; gx++) {
      const edge = gx === 0 || gy === 0 || gx === GX || gy === GY;
      const jx = edge ? 0 : (rng() - 0.5) * 0.72, jy = edge ? 0 : (rng() - 0.5) * 0.72;
      grid[gy].push([(gx + jx) / GX * S, (gy + jy) / GY * S]);
    }
  }
  const cells = [];
  for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
    const p00 = grid[gy][gx], p10 = grid[gy][gx + 1], p11 = grid[gy + 1][gx + 1], p01 = grid[gy + 1][gx];
    // 각 변 중점을 바깥으로 살짝 밀어 유기적 곡선 다각형
    const poly = [];
    const edges = [[p00, p10], [p10, p11], [p11, p01], [p01, p00]];
    for (const [a, b] of edges) {
      poly.push([a[0], a[1]]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const cx = (p00[0] + p11[0]) / 2, cy = (p00[1] + p11[1]) / 2;
      const dx = mx - cx, dy = my - cy, dl = Math.hypot(dx, dy) || 1;
      const push = (rng() - 0.42) * 16;
      poly.push([mx + (dx / dl) * push, my + (dy / dl) * push]);
    }
    const cx = (p00[0] + p10[0] + p11[0] + p01[0]) / 4, cy = (p00[1] + p10[1] + p11[1] + p01[1]) / 4;
    cells.push({ poly, cx, cy, shrink: 0.983 + rng() * 0.01, tone: rng(), hot: rng() });
  }
  // 판 사이 공유 균열 엣지 (정점 → 정점, 약간 휘어지게) — 발광은 엣지 단위로 켜고 끔
  const crackEdges = [];
  for (let gy = 0; gy <= GY; gy++) for (let gx = 0; gx < GX; gx++) {
    crackEdges.push({ a: grid[gy][gx], b: grid[gy][gx + 1], jx: (rng() - 0.5) * 12, jy: (rng() - 0.5) * 12, hot: rng() });
  }
  for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx <= GX; gx++) {
    crackEdges.push({ a: grid[gy][gx], b: grid[gy + 1][gx], jx: (rng() - 0.5) * 12, jy: (rng() - 0.5) * 12, hot: rng() });
  }
  const pathPoly = (ctx, poly, cx, cy, k) => {
    ctx.beginPath();
    poly.forEach(([x, y], i) => { const xx = cx + (x - cx) * k, yy = cy + (y - cy) * k; if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy); });
    ctx.closePath();
  };

  const floorTexture = makeTex(THREE, kit, S, S, (ctx, W, H) => {
    // 판 사이 가는 틈 — 어두운 재색 바탕, 발광은 emissiveMap이 담당
    ctx.fillStyle = '#0d0807'; ctx.fillRect(0, 0, W, H);
    // 현무암 판
    for (const c of cells) {
      ctx.save();
      pathPoly(ctx, c.poly, c.cx, c.cy, c.shrink);
      const dark = 0.85 + c.tone * 0.35;
      const base = Math.floor(40 * dark);
      const g = ctx.createRadialGradient(c.cx - 20, c.cy - 24, 4, c.cx, c.cy, 130);
      g.addColorStop(0, `rgb(${base + 30},${base + 19},${base + 15})`); g.addColorStop(0.7, `rgb(${base + 14},${base + 10},${base + 8})`); g.addColorStop(1, `rgb(${base},${base - 4},${base - 4})`);
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(6,4,4,0.95)'; ctx.lineWidth = 2.2; ctx.stroke();
      // 판 내부 균열
      ctx.clip();
      for (let k = 0; k < 3; k++) {
        let x = c.cx + (rng() - 0.5) * 70, y = c.cy + (rng() - 0.5) * 70;
        ctx.strokeStyle = 'rgba(5,3,3,0.8)'; ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let s = 0; s < 4; s++) { x += (rng() - 0.5) * 46; y += (rng() - 0.5) * 46; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      // 표면 기공/재
      for (let k = 0; k < 40; k++) {
        ctx.fillStyle = rng() < 0.6 ? 'rgba(0,0,0,0.35)' : 'rgba(150,120,100,0.09)';
        const sx = c.cx + (rng() - 0.5) * 110, sy = c.cy + (rng() - 0.5) * 110, r = 0.8 + rng() * 2.6;
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // 붉은 재/모래 먼지
    for (let i = 0; i < 60; i++) {
      const x = rng() * W, y = rng() * H, r = 40 + rng() * 120;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(96,52,34,0.16)'); g.addColorStop(1, 'rgba(96,52,34,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, { wrap: false, aniso: 8 });

  const floorEmissiveTexture = makeTex(THREE, kit, S, S, (ctx, W, H) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const drawEdge = (e) => {
      ctx.beginPath(); ctx.moveTo(e.a[0], e.a[1]);
      ctx.quadraticCurveTo((e.a[0] + e.b[0]) / 2 + e.jx, (e.a[1] + e.b[1]) / 2 + e.jy, e.b[0], e.b[1]);
    };
    // 1) 모든 판 틈에 아주 옅은 잔불
    ctx.shadowBlur = 10; ctx.shadowColor = 'rgba(255,50,8,0.55)';
    ctx.strokeStyle = 'rgba(255,54,10,0.11)'; ctx.lineWidth = 4.5;
    for (const e of crackEdges) { drawEdge(e); ctx.stroke(); }
    // 2) 뜨거운 균열 (약 1/3) — 주황 열기 + 밝은 용암 코어
    for (const e of crackEdges) {
      if (e.hot < 0.67) continue;
      const k = (e.hot - 0.67) / 0.33;
      ctx.shadowBlur = 15; ctx.shadowColor = 'rgba(255,80,16,0.95)';
      ctx.strokeStyle = `rgba(255,110,26,${0.55 + k * 0.45})`; ctx.lineWidth = 3.0 + k * 2.8;
      drawEdge(e); ctx.stroke();
      ctx.shadowBlur = 3;
      ctx.strokeStyle = `rgba(255,214,124,${0.55 + k * 0.45})`; ctx.lineWidth = 1.0 + k * 1.0;
      drawEdge(e); ctx.stroke();
    }
    // 3) 은은한 중간 균열
    ctx.shadowBlur = 8; ctx.shadowColor = 'rgba(255,70,14,0.75)';
    ctx.strokeStyle = 'rgba(255,88,22,0.3)'; ctx.lineWidth = 2.2;
    for (const e of crackEdges) {
      if (e.hot < 0.46 || e.hot >= 0.67) continue;
      drawEdge(e); ctx.stroke();
    }
    // 4) (제거) 판 내부 잔균열은 그리지 않음 — 판 표면은 어둡게 유지
    ctx.shadowBlur = 8; ctx.shadowColor = 'rgba(255,90,20,0.75)';
    for (const c of cells) {
      if (c.hot < 0.97) continue;
      ctx.strokeStyle = 'rgba(255,120,36,0.45)'; ctx.lineWidth = 1.4;
      let x = c.cx + (rng() - 0.5) * 60, y = c.cy + (rng() - 0.5) * 60;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 3; s++) { x += (rng() - 0.5) * 34; y += (rng() - 0.5) * 34; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // 용움 웅덩이 (작고 은은하게)
    const pools = [[3.0, 4.6, 1.5], [-6.2, -2.0, 1.3], [7.2, -6.2, 1.6], [-9.0, 5.6, 1.4], [1.4, -8.4, 1.2], [-3.0, 10.6, 1.2], [11.6, 4.6, 1.1]];
    for (const [wx, wz, wr] of pools) {
      const [x, y] = P(wx, wz); const r = wr / SIZE * S * 1.2;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,225,160,0.95)'); g.addColorStop(0.25, 'rgba(255,140,42,0.75)'); g.addColorStop(0.6, 'rgba(230,70,14,0.38)'); g.addColorStop(1, 'rgba(120,20,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 1.15, r * 0.85, rng() * 3, 0, TAU); ctx.fill();
    }
    ctx.shadowBlur = 0;
  }, { wrap: false, srgb: true, aniso: 8 });

  /* ── 하늘 ── */
  const horizon = 0xcf4a1a;
  makeSkyDome(THREE, kit, root, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d0605'); g.addColorStop(0.24, '#2c0c08'); g.addColorStop(0.42, '#7a1f0c');
    g.addColorStop(0.49, '#d04a17'); g.addColorStop(0.52, '#8a2a0e'); g.addColorStop(0.6, '#2c0f08'); g.addColorStop(1, '#0a0504');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 지옥의 불빛 (지평선)
    for (const [mx, my, r] of [[W * 0.62, H * 0.46, 230], [W * 0.18, H * 0.48, 150]]) {
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, r);
      mg.addColorStop(0, 'rgba(255,190,100,0.9)'); mg.addColorStop(0.25, 'rgba(255,120,40,0.55)'); mg.addColorStop(1, 'rgba(200,50,10,0)');
      ctx.fillStyle = mg; ctx.fillRect(mx - r, my - r, r * 2, r * 2);
    }
    // 검은 연기 구름
    for (let i = 0; i < 110; i++) {
      const x = rng() * W, y = rng() * H * 0.45, rx = 70 + rng() * 200, ry = 14 + rng() * 40;
      const col = rng() < 0.6 ? '10,4,4' : '120,40,20';
      const cg = ctx.createRadialGradient(x, y, 0, x, y, rx);
      cg.addColorStop(0, `rgba(${col},${col.startsWith('10') ? 0.42 : 0.2})`); cg.addColorStop(1, `rgba(${col},0)`);
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
      ctx.fillStyle = cg; ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2); ctx.restore();
    }
    // 지평선 산등성이 실루엣
    ctx.fillStyle = '#0d0605';
    ctx.beginPath(); ctx.moveTo(0, H * 0.5); let x = 0;
    while (x < W) { const w = 60 + rng() * 120, h = 14 + rng() * 46; ctx.lineTo(x + w * 0.3, H * 0.5 - h * 0.4); ctx.lineTo(x + w * 0.5, H * 0.5 - h); ctx.lineTo(x + w * 0.75, H * 0.5 - h * 0.35); ctx.lineTo(x + w, H * 0.5); x += w * 0.8; }
    ctx.lineTo(W, H * 0.56); ctx.lineTo(0, H * 0.56); ctx.closePath(); ctx.fill();
  });

  /* ── 지면 ── */
  const skirtMat = kit.mat({ color: 0x0c0706, roughness: 1, metalness: 0 });
  const skirtGeo = new THREE.PlaneGeometry(280, 280, 1, 1); skirtGeo.rotateX(-Math.PI / 2);
  kit.mesh(root, skirtGeo, skirtMat, 0, -0.07, 0, { cast: false, receive: false }).name = 'distantSkirt';
  const groundMat = kit.mat({
    map: floorTexture, emissiveMap: floorEmissiveTexture, emissive: 0xff9a5a, emissiveIntensity: 1.15,
    roughness: 0.92, metalness: 0.06, color: 0xffffff,
  });
  const groundGeo = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = kit.mesh(root, groundGeo, groundMat, 0, 0, 0, { cast: false, receive: true });
  ground.name = 'ground';
  /* v4.4 — 지옥 성채 황무지: 식은 재길 · 기름/잿물 웅덩이 반사 · 짙은 그을음 상태 레이어(이끼 0) */
  {
    const nz = makeMaskNoise(37);
    const maskTex = makeFieldMaskTex(THREE, kit, (x, z) => {
      const n1 = nz.fbm(x * 0.55 + 5.0, z * 0.55 + 3.0);
      const road = fsSmooth(0.52, 0.72, n1) * 0.5;
      const pn = nz.fbm(x * 0.44 + 11.0, z * 0.60 + 7.0);
      const puddle = fsSmooth(0.60, 0.70, pn) * 0.55;
      const sn = nz.fbm(x * 0.9 + 41.0, z * 0.9 + 17.0);
      const soot = fsSmooth(0.48, 0.72, sn) * 0.9;
      return { road, puddle, moss: 0, soot };
    });
    applyFieldStateLayer(THREE, groundMat, maskTex, { moss: 0, puddle: 0.55, soot: 0.85, wet: 0.72, ao: 0.8, rim: 3.4 });
  }

  /* ── 공용 재질 ── */
  const basaltTex = makeMasonryTex(THREE, kit, rng, {
    tones: ['#2a1e1a', '#241a17', '#33241f', '#1d1513', '#2e211c'], mortar: '#090605', moss: '#5a2412', mossAmt: 0.35, rows: 4, cols: 3,
  });
  const stoneMat = kit.mat({ map: basaltTex, roughness: 0.88, metalness: 0.08 });
  const basaltMat = kit.mat({ color: 0x2b1e1a, roughness: 0.92, metalness: 0.06, flatShading: true });
  const ironMat = kit.mat({ color: 0x120e0d, roughness: 0.52, metalness: 0.82 });
  const rockMat = kit.mat({ color: 0x2e211c, roughness: 0.95, metalness: 0.05, flatShading: true });

  const glowTex = makeGlowTex(THREE, kit);
  const orangeGlowTex = makeGlowTex(THREE, kit, 'rgba(255,240,200,1)', 'rgba(255,130,40,0.6)');
  const flameTex = makeFlameTex(THREE, kit);
  const mistTex = makeMistTex(THREE, kit);
  const dotTex = makeDotTex(THREE, kit);
  const lavaTex = makeGlowTex(THREE, kit, 'rgba(255,238,180,0.95)', 'rgba(255,96,20,0.55)');
  const lavaMat = kit.basic({ map: lavaTex, color: 0xff7a24, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });

  const animes = [];
  const lights = { points: [] };
  let propCount = 0;

  /* ── 용암 웅덩이 (발광판) ── */
  {
    const pools = [[3.0, 4.6, 1.7], [-6.2, -2.0, 1.5], [7.2, -6.2, 1.8], [-9.0, 5.6, 1.6], [1.4, -8.4, 1.3], [-3.0, 10.6, 1.4], [11.6, 4.6, 1.2]];
    const poolMeshes = [];
    for (const [x, z, r] of pools) {
      const g = new THREE.PlaneGeometry(r * 2, r * 2); g.rotateX(-Math.PI / 2);
      const m = kit.mesh(root, g, lavaMat, x, 0.035, z, { cast: false, receive: false });
      m.rotation.y = rng() * TAU;
      poolMeshes.push({ m, ph: rng() * TAU, r, x, z });
    }
    animes.push((t) => {
      lavaMat.opacity = 0.42 + 0.1 * Math.sin(t * 1.7) + 0.04 * wobble(t * 2.1, 3);
      for (const p of poolMeshes) {
        const k = 1 + 0.05 * Math.sin(t * 1.3 + p.ph);
        p.m.scale.set(k, 1, k);
      }
    });
    // 웅덩이 조명 2기
    for (const [x, z] of [[3.0, 4.6], [-6.2, -2.0]]) {
      const L = new THREE.PointLight(0xff5a1a, 20, 15, 2);
      L.position.set(x, 1.2, z); root.add(L); lights.points.push(L);
      animes.push((t) => { L.intensity = 17 + 6 * wobble(t * 1.2, x); });
    }
  }

  /* ── 중앙 폐허 제단/아치 (hero) ── */
  {
    const g = new THREE.Group();
    g.position.set(-0.6, 0, -3.2); g.rotation.y = 0.14; root.add(g);
    const parts = [];
    // 계단식 석대
    parts.push({ geo: boxUV(THREE, 7.0, 0.55, 5.8, 2.0), matrix: mat4(THREE, 0, 0.275, 0) });
    parts.push({ geo: boxUV(THREE, 5.6, 0.35, 4.5, 2.0), matrix: mat4(THREE, 0, 0.55 + 0.175, -0.4) });
    // 전면 계단 4단
    for (let i = 0; i < 4; i++) {
      parts.push({ geo: boxUV(THREE, 3.2, 0.16, 0.6, 1.6), matrix: mat4(THREE, 0, 0.55 - i * 0.135 - 0.08, 2.9 + i * 0.52) });
    }
    // 뾰족 고딕 아치
    parts.push({ geo: archWallGeo(THREE, 4.8, 5.8, 2.4, 4.4, 2.5, 1.05), matrix: mat4(THREE, 0, 0.9, -1.5) });
    // 아치 옆 부러진 기둥
    parts.push({ geo: new THREE.CylinderGeometry(0.42, 0.52, 3.4, 8), matrix: mat4(THREE, 2.85, 0.9 + 1.7, -0.8, 0, 0, -0.06) });
    parts.push({ geo: boxUV(THREE, 1.1, 0.3, 1.1, 1.4), matrix: mat4(THREE, 2.85, 0.9 + 3.45, -0.8) });
    parts.push({ geo: new THREE.CylinderGeometry(0.42, 0.52, 2.4, 8), matrix: mat4(THREE, -2.9, 0.9 + 1.2, -0.4, 0, 0, 0.05) });
    // 뾰족 첨탑 2기 (아치 좌우)
    for (const sx of [-2.2, 2.2]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.28, 0.44, 2.6, 6), matrix: mat4(THREE, sx, 0.9 + 1.3, -2.2) });
      parts.push({ geo: new THREE.ConeGeometry(0.34, 1.1, 6), matrix: mat4(THREE, sx, 0.9 + 2.6 + 0.55, -2.2) });
    }
    kit.merged(g, parts, stoneMat, 0, 0, 0, { name: 'infernalArch' });
    propCount += 1;

    // 아치 안쪽 지옥불 광
    const glowMat = kit.basic({ map: orangeGlowTex, color: 0xff6a22, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const gg = new THREE.PlaneGeometry(3.4, 4.6);
    kit.mesh(g, gg, glowMat, 0, 0.9 + 1.9, -1.9, { cast: false, receive: false });
    const archLight = new THREE.PointLight(0xff5c1c, 34, 20, 2);
    archLight.position.set(0, 3.4, 0.2);
    g.add(archLight); lights.points.push(archLight);
    // 화로 2기 (석대 좌우)
    const fires = [];
    for (const sx of [-2.5, 2.5]) {
      const bp = [
        { geo: new THREE.CylinderGeometry(0.44, 0.28, 0.34, 8), matrix: mat4(THREE, 0, 0.55, 0) },
        { geo: boxUV(THREE, 0.5, 0.5, 0.5, 1.2), matrix: mat4(THREE, 0, 0.25, 0) },
      ];
      kit.merged(g, bp, stoneMat, sx, 0.9, 1.4);
      const fl = kit.sprite(g, flameTex, 0xffa040, 0.8, 1.25, sx, 0.9 + 0.75, 1.4);
      kit.sprite(g, orangeGlowTex, 0xff7a28, 3.0, 3.0, sx, 0.9 + 0.8, 1.4, { opacity: 0.6 });
      fires.push({ spr: fl, y: 0.9 + 0.75, ph: sx });
    }
    animes.push((t) => {
      archLight.intensity = 28 + 11 * Math.sin(t * 2.0) + 5 * wobble(t * 1.7, 5);
      glowMat.opacity = 0.62 + 0.18 * Math.sin(t * 2.2);
      for (const f of fires) { const k = 1 + 0.2 * wobble(t * 1.6, f.ph); f.spr.scale.set(0.8 * k, 1.25 * k, 1); f.spr.position.y = f.y + 0.05 * wobble(t, f.ph + 1); }
    });
  }

  /* ── 철창 교수대 (gibbet) ── */
  {
    const gibs = [];
    const makeGibbet = (x, z, ry, s = 1) => {
      const grp = new THREE.Group();
      grp.position.set(x, 0, z); grp.rotation.y = ry; grp.scale.setScalar(s);
      root.add(grp);
      const parts = [];
      // 기둥 + 받침
      parts.push({ geo: boxUV(THREE, 0.55, 0.4, 0.55, 1.2), matrix: mat4(THREE, 0, 0.2, 0) });
      parts.push({ geo: new THREE.CylinderGeometry(0.11, 0.15, 5.6, 6), matrix: mat4(THREE, 0, 2.8, 0) });
      // 위쪽 곡선 팔 (두 세그먼트)
      parts.push({ geo: new THREE.CylinderGeometry(0.07, 0.09, 1.3, 6), matrix: mat4(THREE, 0.05, 5.55, 0, 0, 0, Math.PI / 2 - 0.35) });
      parts.push({ geo: new THREE.CylinderGeometry(0.055, 0.07, 1.1, 6), matrix: mat4(THREE, 0.62, 5.86, 0, 0, 0, Math.PI / 2 + 0.35) });
      // 창끝 장식 + 깃발 모양
      parts.push({ geo: new THREE.ConeGeometry(0.12, 0.5, 5), matrix: mat4(THREE, 0, 5.85, 0) });
      // 사슬
      addChain(THREE, parts, new THREE.Vector3(1.05, 5.72, 0), new THREE.Vector3(1.05, 4.35, 0), 0.085);
      // 철창 (원통 격자 + 돔 + 바닥)
      const cx = 1.05, cy0 = 3.32, ch = 1.0, cr = 0.34;
      parts.push({ geo: new THREE.TorusGeometry(cr, 0.03, 5, 12), matrix: mat4(THREE, cx, cy0 + ch, 0, Math.PI / 2, 0, 0) });
      parts.push({ geo: new THREE.TorusGeometry(cr, 0.035, 5, 12), matrix: mat4(THREE, cx, cy0, 0, Math.PI / 2, 0, 0) });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        parts.push({ geo: new THREE.CylinderGeometry(0.024, 0.024, ch, 5), matrix: mat4(THREE, cx + Math.cos(a) * cr, cy0 + ch / 2, Math.sin(a) * cr) });
      }
      parts.push({ geo: new THREE.ConeGeometry(cr + 0.03, 0.32, 8), matrix: mat4(THREE, cx, cy0 + ch + 0.16, 0) });
      parts.push({ geo: new THREE.CylinderGeometry(cr, cr, 0.05, 8), matrix: mat4(THREE, cx, cy0, 0) });
      kit.merged(grp, parts, ironMat, 0, 0, 0, { name: 'gibbet' });
      gibs.push({ grp, ph: rng() * TAU, ry });
      propCount += 1;
    };
    makeGibbet(5.4, 3.0, -0.5, 1.05);
    makeGibbet(-7.6, 1.6, 0.7, 1.0);
    makeGibbet(8.8, -6.0, 0.25, 1.1);
    makeGibbet(-4.0, 8.2, -0.35, 0.95);
    animes.push((t) => { for (const gb of gibs) gb.grp.rotation.z = Math.sin(t * 0.8 + gb.ph) * 0.018; });
  }

  /* ── 가시 철제 울타리 ── */
  {
    const parts = [];
    const spikeRun = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1), a = Math.atan2(z2 - z1, x2 - x1);
      const bm = mat4(THREE, x1, 0, z1, 0, -a, 0);
      const M = (m) => bm.clone().multiply(m);
      const n = Math.floor(len / 0.55);
      for (let i = 0; i <= n; i++) {
        if (rng() < 0.07) continue;
        const d = i * 0.55;
        const h = 1.15 + rng() * 0.35;
        const lean = 0.22 + rng() * 0.28;
        parts.push({ geo: new THREE.ConeGeometry(0.075, h, 5), matrix: M(mat4(THREE, d, h * 0.42, 0, 0, rng() * 3, (i % 2 ? 1 : -1) * lean)) });
        parts.push({ geo: new THREE.CylinderGeometry(0.032, 0.035, 1.0, 5), matrix: M(mat4(THREE, d, 0.5, 0, 0, 0, (i % 2 ? 1 : -1) * lean * 0.8)) });
      }
      for (const ry of [0.42, 0.85]) parts.push({ geo: new THREE.BoxGeometry(len, 0.07, 0.06), matrix: M(mat4(THREE, len / 2, ry, 0)) });
    };
    spikeRun(4.6, 10.4, 11.6, 8.6);
    spikeRun(-13.6, -5.6, -8.6, -9.8);
    spikeRun(8.2, -10.2, 13.4, -7.4);
    spikeRun(-12.8, 3.6, -9.6, 8.2);
    spikeRun(-3.2, 11.8, 2.8, 11.8);
    kit.merged(root, parts, ironMat, 0, 0, 0, { name: 'spikeFences' });
    propCount += 5;
  }

  /* ── 현무암 첨탑·절벽 ── */
  {
    const parts = [];
    const spire = (x, z, h, r, tilt = 0) => {
      const sides = 5 + Math.floor(rng() * 3);
      parts.push({ geo: new THREE.CylinderGeometry(r * 0.32, r, h * 0.72, sides), matrix: mat4(THREE, x, h * 0.36, z, 0, rng() * TAU, tilt) });
      parts.push({ geo: new THREE.ConeGeometry(r * 0.36, h * 0.42, sides), matrix: mat4(THREE, x + Math.sin(tilt) * h * 0.36, h * 0.72 + h * 0.2, z, 0, rng() * TAU, tilt) });
    };
    // 뒷산 절벽 군 (낮은 기단 위 짧은 바늘 + 외곽으로 밀어 시야 개방)
    for (const [x, z, h, r] of [[-19.5, -10.5, 6.8, 2.3], [-16.8, -13.0, 4.6, 1.7], [-21.0, -6.0, 4.8, 1.9], [19.0, -9.8, 7.0, 2.4], [16.4, -13.0, 4.8, 1.8], [21.2, -4.0, 5.0, 2.0], [-10.0, -19.5, 4.4, 2.0], [11.0, -19.6, 4.8, 2.1]]) spire(x, z, h, r, (rng() - 0.5) * 0.12);
    // 옆/앞 절벽
    for (const [x, z, h, r] of [[-19.6, 8.4, 4.4, 1.8], [-21.4, 2.2, 3.6, 1.6], [19.8, 7.4, 4.6, 1.9], [21.6, 0.6, 3.8, 1.5], [15.6, 15.4, 3.8, 1.7], [-14.8, 15.6, 3.6, 1.6]]) spire(x, z, h, r, (rng() - 0.5) * 0.14);
    kit.merged(root, parts, basaltMat, 0, 0, 0, { name: 'basaltSpires' });
    propCount += 15;

    // 바위 조각 인스턴스
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, rockMat, 80);
    mesh.castShadow = true; mesh.receiveShadow = true;
    kit.geos.push(geo);
    const m = new THREE.Matrix4();
    let placed = 0, guard = 0;
    while (placed < 80 && guard++ < 500) {
      const x = rr(rng, -19, 19), z = rr(rng, -19, 19);
      if (Math.hypot(x + 0.6, z + 3.2) < 5.2) continue;
      const s = 0.3 + rng() * rng() * 1.5;
      m.compose(new THREE.Vector3(x, s * 0.22, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3)),
        new THREE.Vector3(s * rr(rng, 0.8, 1.4), s * rr(rng, 0.6, 1.1), s * rr(rng, 0.8, 1.4)));
      mesh.setMatrixAt(placed++, m);
    }
    mesh.count = placed; mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);

    // 잔해 석판 몇 장
    const deb = [];
    for (let i = 0; i < 14; i++) {
      const x = rr(rng, -15, 15), z = rr(rng, -13, 12);
      if (Math.hypot(x + 0.6, z + 3.2) < 4.8) continue;
      deb.push({ geo: boxUV(THREE, rr(rng, 0.7, 1.8), rr(rng, 0.25, 0.5), rr(rng, 0.5, 1.3), 1.4), matrix: mat4(THREE, x, 0.15, z, (rng() - 0.5) * 0.3, rng() * 3, (rng() - 0.5) * 0.3) });
    }
    kit.merged(root, deb, basaltMat, 0, 0, 0, { name: 'rubble' });
  }

  /* ── 원경 지옥 성채 실루엣 ── */
  {
    // 성채 뒤편 지옥 불빛 배경 (실루엣을 밝은 지평선 앞에 세움)
    const backTex = makeTex(THREE, kit, 512, 128, (ctx, W, H) => {
      ctx.clearRect(0, 0, W, H);
      const g = ctx.createLinearGradient(0, H, 0, 0);
      g.addColorStop(0, 'rgba(255,156,74,0)'); g.addColorStop(0.13, 'rgba(255,152,68,0.9)');
      g.addColorStop(0.33, 'rgba(240,94,32,0.7)'); g.addColorStop(0.55, 'rgba(96,28,12,0.34)'); g.addColorStop(0.82, 'rgba(20,6,4,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 28; i++) {
        const x = rng() * W, y = H * (0.12 + rng() * 0.62), rx = 30 + rng() * 92, ry = 4 + rng() * 13;
        const cg = ctx.createRadialGradient(x, y, 0, x, y, rx);
        cg.addColorStop(0, 'rgba(12,4,3,0.42)'); cg.addColorStop(1, 'rgba(12,4,3,0)');
        ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
        ctx.fillStyle = cg; ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2); ctx.restore();
      }
    });
    const backGeo = new THREE.PlaneGeometry(78, 16);
    const backMat = kit.basic({ map: backTex, transparent: true, opacity: 0.95, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const back = kit.mesh(root, backGeo, backMat, 2.0, 6.6, -27.5, { cast: false, receive: false });
    back.name = 'hellGlowBackdrop'; back.renderOrder = 1;

    const g = new THREE.Group(); g.position.set(2.0, 0, -21.5); g.scale.set(1, 0.46, 1); root.add(g);
    const citadelMat = kit.mat({ color: 0x3a2822, roughness: 0.95, metalness: 0.04, flatShading: true, emissive: 0x1a0a06, emissiveIntensity: 0.7 });
    const parts = [];
    // 성벽 + 탑
    parts.push({ geo: boxUV(THREE, 46, 10, 2.6, 3.2), matrix: mat4(THREE, 0, 5, 0) });
    for (const [tx, th, tw] of [[-18, 17, 3.4], [-10, 21, 3.0], [-2, 15, 3.6], [8, 22, 3.2], [16, 16, 3.4]]) {
      parts.push({ geo: boxUV(THREE, tw, th, tw, 3.0), matrix: mat4(THREE, tx, th / 2, 1.2) });
      parts.push({ geo: new THREE.ConeGeometry(tw * 0.78, 4.2, 4), matrix: mat4(THREE, tx, th + 2.1, 1.2, 0, Math.PI / 4, 0) });
      // 첨탑
      parts.push({ geo: new THREE.ConeGeometry(tw * 0.25, 3.4, 5), matrix: mat4(THREE, tx, th + 4.2 + 1.7, 1.2) });
    }
    // 성문 아치
    parts.push({ geo: archWallGeo(THREE, 8.8, 10.6, 3.4, 7.2, 4.0, 2.0), matrix: mat4(THREE, 2.0, 0, 2.2) });
    // 성채 창 발광
    kit.merged(g, parts, citadelMat, 0, 0, 0, { name: 'distantCitadel', cast: false, receive: false });

    const winParts = [];
    for (let i = 0; i < 20; i++) {
      const wx = rr(rng, -21, 21), wy = rr(rng, 4.0, 15), ww = rr(rng, 0.45, 0.9), wh = ww * rr(rng, 2.0, 3.0);
      winParts.push({ geo: new THREE.PlaneGeometry(ww, wh), matrix: mat4(THREE, wx, wy, 1.32) });
    }
    // 성문 안쪽 불빛 (아치 개구부 안에 들어가도록)
    winParts.push({ geo: new THREE.PlaneGeometry(2.0, 4.0), matrix: mat4(THREE, 2.0, 2.05, 3.24) });
    const winMat = kit.basic({ color: 0xff7a2a, transparent: true, opacity: 0.55, fog: false });
    kit.merged(g, winParts, winMat, 0, 0, 0, { name: 'citadelWindows', cast: false, receive: false });

    // 성채에서 흘러내리는 용암 폭포 (가는 발광 띠)
    const fallMat = kit.basic({ map: lavaTex, color: 0xff7a24, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const fg = new THREE.PlaneGeometry(1.15, 7.2);
    kit.mesh(g, fg, fallMat, 2.0, 4.8, 3.35, { cast: false, receive: false });
    const rg = new THREE.PlaneGeometry(1.8, 12.0); rg.rotateX(-Math.PI / 2);
    const river = kit.mesh(g, rg, lavaMat, 2.0 - 3.0, 0.05, 8.0, { cast: false, receive: false });
    river.rotation.y = 0.42;
  }

  /* ── 화로 (지면) 3기 ── */
  {
    const fires = [];
    const spots = [[4.2, 8.4, 0], [-5.8, 4.6, 1], [9.8, -0.6, 2]];
    for (const [x, z, idx] of spots) {
      const grp = new THREE.Group(); grp.position.set(x, 0, z); root.add(grp);
      const parts = [];
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + 0.4;
        parts.push({ geo: new THREE.CylinderGeometry(0.045, 0.055, 1.25, 6), matrix: mat4(THREE, Math.cos(a) * 0.36, 0.52, Math.sin(a) * 0.36, Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42) });
      }
      parts.push({ geo: new THREE.CylinderGeometry(0.54, 0.32, 0.36, 9), matrix: mat4(THREE, 0, 1.02, 0) });
      parts.push({ geo: new THREE.TorusGeometry(0.55, 0.045, 5, 12), matrix: mat4(THREE, 0, 1.2, 0, Math.PI / 2, 0, 0) });
      kit.merged(grp, parts, ironMat, 0, 0, 0);
      const fl = kit.sprite(grp, flameTex, 0xffa040, 1.0, 1.5, 0, 1.62, 0);
      const fl2 = kit.sprite(grp, flameTex, 0xffc860, 0.6, 0.95, 0.1, 1.55, 0.05);
      kit.sprite(grp, orangeGlowTex, 0xff7a28, 4.0, 4.0, 0, 1.55, 0, { opacity: 0.55 });
      const L = new THREE.PointLight(0xff8a3a, 17, 14, 2);
      L.position.set(0, 2.0, 0); grp.add(L); lights.points.push(L);
      fires.push({ fl, fl2, L, ph: idx * 2.3, base: 14 });
    }
    // 두 번째 화로군은 3기만 조명(위) → 추가 조명은 생략
    animes.push((t) => {
      for (const f of fires) {
        const k = 1 + 0.2 * wobble(t * 1.6, f.ph);
        f.fl.scale.set(1.0 * k, 1.5 * k, 1); f.fl.position.y = 1.62 + 0.05 * wobble(t, f.ph + 1);
        f.fl2.scale.set(0.6 * (2 - k), 0.95 * (2 - k), 1);
        f.L.intensity = f.base + 6 * wobble(t * 1.3, f.ph + 3);
      }
    });
    propCount += 3;
  }

  /* ── 사슬 기둥 (아치 근처) ── */
  {
    const parts = [], chains = [];
    for (const [x, z, h] of [[-5.2, 6.8, 2.4], [-2.6, 7.4, 2.2], [7.6, 7.2, 2.5], [10.0, 2.2, 2.3]]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.12, 0.2, h, 6), matrix: mat4(THREE, x, h / 2, z) });
      parts.push({ geo: new THREE.ConeGeometry(0.16, 0.5, 5), matrix: mat4(THREE, x, h + 0.25, z) });
      parts.push({ geo: boxUV(THREE, 0.7, 0.3, 0.7, 1.2), matrix: mat4(THREE, x, 0.15, z) });
    }
    kit.merged(root, parts, ironMat, 0, 0, 0, { name: 'chainPosts' });
    // 기둥 사이 늘어진 사슬
    const addSagChain = (a, b) => {
      const N = 9;
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const f = i / N;
        const p = new THREE.Vector3(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - Math.sin(f * Math.PI) * 0.7, a[2] + (b[2] - a[2]) * f);
        if (prev) addChain(THREE, chains, prev, p, 0.085);
        prev = p;
      }
    };
    addSagChain([-5.2, 2.2, 6.8], [-2.6, 2.0, 7.4]);
    addSagChain([7.6, 2.3, 7.2], [10.0, 2.1, 2.2]);
    kit.merged(root, chains, ironMat, 0, 0, 0, { name: 'hangingChains', cast: false });
  }

  /* ── 붉은 재·연기 안개 ── */
  const mists = [];
  {
    const mk = (x, y, z, w, d, ph, col, op) => {
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
      const mm = kit.mesh(root, g, kit.basic({ map: mistTex, color: col, transparent: true, opacity: op, depthWrite: false, fog: false }), x, y, z, { cast: false, receive: false });
      mists.push({ m: mm, x, z, ph, sp: 0.25 + rng() * 0.3 });
    };
    mk(-6, 1.0, -7, 22, 12, 0.2, 0xc06a4a, 0.14);
    mk(8, 0.9, 1, 20, 12, 1.1, 0xb85c3c, 0.12);
    mk(-8, 0.8, 6, 18, 11, 2.3, 0xc06a4a, 0.11);
    mk(2, 1.6, -14, 26, 10, 3.4, 0xd07a4a, 0.16);
    mk(10, 1.0, 9, 16, 10, 4.5, 0xb85c3c, 0.1);
    animes.push((t) => {
      for (const f of mists) {
        f.m.position.x = f.x + Math.sin(t * 0.2 + f.ph) * 2.4;
        f.m.position.z = f.z + Math.cos(t * 0.15 + f.ph * 1.3) * 1.4;
        f.m.material.opacity = 0.09 + 0.05 * Math.sin(t * 0.5 + f.ph);
      }
    });
  }

  /* ── 붉은 재(불씨) 입자 ── */
  {
    const N = 460;
    const pos = new Float32Array(N * 3), base = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      base[i * 4] = rr(rng, -21, 21); base[i * 4 + 1] = rng() * 15; base[i * 4 + 2] = rr(rng, -21, 21);
      base[i * 4 + 3] = 0.4 + rng() * 1.2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    kit.geos.push(g);
    const pm = kit.pointMat({ map: dotTex, color: 0xffa04a, size: 0.2, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const pts = new THREE.Points(g, pm); pts.frustumCulled = false; root.add(pts);
    animes.push((t) => {
      const arr = g.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const sp = base[i * 4 + 3];
        let y = (base[i * 4 + 1] + t * sp * 1.3) % 15;
        arr[i * 3] = base[i * 4] + Math.sin(t * 0.6 * sp + i) * 0.9;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = base[i * 4 + 2] + Math.cos(t * 0.5 * sp + i * 1.7) * 0.9;
      }
      g.attributes.position.needsUpdate = true;
    });
  }

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xb05a3c, 0x1a0c08, 0.85);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xffa070, 1.55);
  sun.position.set(-12, 22, -14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -26; sun.shadow.camera.right = 26; sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.05;
  root.add(sun);
  const fill = new THREE.DirectionalLight(0xff5a2a, 0.36);
  fill.position.set(10, 10, 16);
  root.add(fill);
  lights.hemisphere = hemi; lights.sun = sun;

  return {
    floorTexture, floorEmissiveTexture, ground,
    fog: { type: 'exp2', color: 0x2c0f0a, density: 0.009 },
    sky: { top: '#0d0605', horizon: '#d04a17', background: horizon, exposure: 1.30 },
    camera: { position: [2.0, 24.0, 32.0], target: [0, 0.6, -2.6], fov: 39 },
    spawn: { player: [2.2, 0, 11.5], facing: Math.PI },
    lights,
    animate: (t) => {
      // 용암 맥동 (지면 발광)
      groundMat.emissiveIntensity = 1.0 + 0.16 * Math.sin(t * 1.4) + 0.07 * wobble(t * 2.2, 8);
      for (const fn of animes) fn(t);
    },
    stats: { props: propCount },
  };
}

/* ────────────────────────────── 공개 진입점 ────────────────────────────── */
export function buildFieldBiome(THREE, actIndex = 0) {
  if (!THREE || !THREE.Group) throw new Error('buildFieldBiome(THREE, actIndex): Three.js 인스턴스가 필요합니다.');
  const idx = clamp(Math.floor(Number(actIndex) || 0), 0, FIELD_BIOMES.length - 1);
  const meta = FIELD_BIOMES[idx];
  const rng = makeRng((0x9e3779b1 ^ Math.imul(idx + 1, 0x85ebca6b)) >>> 0);
  const kit = createKit(THREE);
  const root = new THREE.Group();
  root.name = 'FieldBiome:' + meta.key;

  let built;
  if (idx === 0) built = buildMoor(THREE, kit, root, rng);
  else if (idx === 1) built = buildForest(THREE, kit, root, rng);
  else built = buildAbyss(THREE, kit, root, rng);

  let disposed = false;
  let fogObj = null;

  const api = {
    actIndex: idx,
    key: meta.key,
    title: meta.title,
    meta,
    floorTexture: built.floorTexture,
    floorEmissiveTexture: built.floorEmissiveTexture || null,
    ground: built.ground,
    group: root,
    fog: built.fog,
    sky: built.sky,
    camera: built.camera,
    spawn: built.spawn,
    lights: built.lights,
    stats: built.stats,
    /** 씬에 바이옴(그룹·안개·하늘·톤매핑)을 적용 */
    applyTo(scene, renderer) {
      if (scene) {
        scene.add(root);
        fogObj = new THREE.FogExp2(built.fog.color, built.fog.density);
        scene.fog = fogObj;
        scene.background = new THREE.Color(built.sky.background);
      }
      if (renderer) {
        if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = built.sky.exposure;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
      return api;
    },
    /** t(초) — 불씨/영혼불/용암 맥동·입자·안개 훅 */
    animate(t) {
      if (disposed) return;
      built.animate(t || 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (root.parent) root.parent.remove(root);
      // 그림자 캐스팅 조명(바이옴 DirectionalLight 등)의 shadow map 렌더 타깃은 첫 렌더 시 렌더러가 생성하므로
      // 바이옴을 떠날 때 여기서 해제하지 않으면 왕복마다 텍스처 1장(1024×1024)이 누적된다.
      try {
        root.traverse((o) => {
          if (!o || !o.isLight || !o.shadow) return;
          if (typeof o.shadow.dispose === 'function') { o.shadow.dispose(); o.shadow.map = null; o.shadow.mapPass = null; }
          else { if (o.shadow.map) o.shadow.map.dispose(); if (o.shadow.mapPass) o.shadow.mapPass.dispose(); o.shadow.map = null; o.shadow.mapPass = null; }
        });
      } catch (e) { /* noop */ }
      // kit.geos/mats/texs 배열에는 여러 메시·헬퍼가 공유한 항목이 중복 등재될 수 있다 — Set으로 객체당 정확히 1회만 해제
      for (const g of new Set(kit.geos)) { try { g.dispose(); } catch (e) { /* noop */ } }
      for (const m of new Set(kit.mats)) { try { m.dispose(); } catch (e) { /* noop */ } }
      for (const t of new Set(kit.texs)) { try { t.dispose(); } catch (e) { /* noop */ } }
      kit.geos.length = 0; kit.mats.length = 0; kit.texs.length = 0;
    },
  };
  return api;
}

export default buildFieldBiome;
