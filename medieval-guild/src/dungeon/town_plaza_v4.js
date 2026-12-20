// town_plaza_v4.js — 《다크 솔트》 마을 v4.1 광장·바닥 리모델링 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// createPlaza(): 고딕 부조 돌바닥 타일 PBR(8×8=2m 타일) + 중앙 3D 룬 분수/오벨리스크
//   (팔각 3단 계단·성반·루벽 띠·흐르는 물줄기 4·오벨리스크·부유 룬 고리·수정)
//   + 다층 지면 안개(3레이어+안개구름 6) + 떠오르는 불씨 파티클 120개
// 편입: `import { createPlaza } from './town_plaza_v4.js';`
//   const plaza = createPlaza(); scene.add(plaza.group);
//   매 프레임 plaza.update(t, dt);  주야 plaza.setNight(0..1);  정리 plaza.dispose();
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import {
  TAU, clamp, lerp, smooth, rng32, hash2, PartAssembler,
  G_loft, G_lathe, G_patch, G_sheet, G_extrude, G_roundBox, G_tube, G_taper,
  G_sphere, G_torus, G_ico, G_plane, G_disc, G_box, G_cyl, place, mergeGeos, geoStats, triStats,
  getTownMaterial, fogTileCanvas, radialGlowCanvas, smokePuffCanvas, softSparkCanvas, flameCardCanvas, puddleBlobCanvas, puddleArtCanvas, puddleGlintCanvas, mistBandCanvas, groundOverlayCanvas, canvasTexture, ownedCanvasTexture, disposeObject
} from './town_core_v4.js';

export const PLAZA_SPEC = Object.freeze({
  id: 'plaza_v4', title: '광장·바닥 v4.3 원화풍',
  parts: ['젖은 중세 코블 돌바닥 타일(2m, 6×5 러닝본드 · 슬레이트/사암/현무암 3계열 + 이끼·젖은 광택) — 타일별 4종 재질·회전·반전 분산',
    '광장 전체 그라운드 페인트 오버레이(젖은 얼룩·이끼·마른 먼지, 비반복)',
    '비 온 뒤 고인 물웅덩이 16 (v4.3 수채/원화풍 그림 텍스처 — 하늘·성곽·횃불 반사·젖은 테두리, 알파 블렌딩 + 미세 하이라이트 글린트)',
    '중앙 룬 분수/오벨리스크(팔각 3단 계단·성반·룬 띠·물줄기 4·부유 룬 고리 2·수정)',
    '바닥 룬 웨이포인트(청록 룬 원판·문양 고리·빛기둥·모서리 석주 4)',
    '천막 노점(줄무늬 차양·판매대·상품) + 모닥불 쉼터(장작불·통나무 의자)',
    '원경 성벽 층진 안개 3겹 + 성벽 기슭 지면 안개 1겹 + 모서리 안개구름 2', '떠오르는 불씨 파티클 120개'],
  textures: ['cobble', 'ashlar', 'rune', 'brass', 'water', 'iron', 'oak', 'linen', 'clothCrimson'], embers: 120, fogLayers: 4, puddles: 16, puddleGlints: 16, fountainRadius: 1.86
});

/* ─────────── FX textures ─────────── */
const _pTex = {};
function plazaFxTex(kind) {
  if (_pTex[kind]) return _pTex[kind];
  let c;
  if (kind === 'glow') c = radialGlowCanvas(128);
  else if (kind === 'spark') c = softSparkCanvas(64);
  else if (kind === 'smoke') c = smokePuffCanvas(128, 133);
  else if (kind === 'flame') c = flameCardCanvas();
  else if (kind === 'beam') {
    // vertical soft light column gradient (alpha fades up)
    c = document.createElement('canvas'); c.width = 32; c.height = 128;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.clearRect(0, 0, 32, 128);
    const g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, 'rgba(140,220,255,0.55)'); g.addColorStop(0.4, 'rgba(110,190,255,0.26)'); g.addColorStop(1, 'rgba(80,150,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 128);
  }
  else if (kind === 'fog') c = fogTileCanvas(512);
  else if (kind === 'runeRing') {
    // circular rune ring (gold glyphs on transparent black)
    c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.clearRect(0, 0, 512, 512);
    ctx.strokeStyle = '#ffe0a0'; ctx.fillStyle = '#ffe0a0'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(255,190,90,0.9)'; ctx.shadowBlur = 14;
    const cx = 256, cy = 256;
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, 238, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 222, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 164, 0, TAU); ctx.stroke();
    ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, 150, 0, TAU); ctx.stroke();
    const rnd = rng32(0x9a1e);
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * TAU, r = 192, rot = a + Math.PI / 2;
      ctx.save(); ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.rotate(rot);
      ctx.lineWidth = 4; ctx.beginPath();
      let px = (rnd() - 0.5) * 14, py = -16 + rnd() * 4; ctx.moveTo(px, py);
      for (let s = 0; s < 3; s++) { px = (rnd() - 0.5) * 22; py = -16 + rnd() * 32; ctx.lineTo(px, py); }
      ctx.stroke(); ctx.restore();
    }
    // inner star polygon
    ctx.lineWidth = 3.5; ctx.beginPath();
    for (let i = 0; i <= 8; i++) { const a = i / 8 * TAU + Math.PI / 8; const r = i % 2 ? 78 : 146; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 118, cy + Math.sin(a) * 118, 12, 0, TAU); ctx.stroke(); }
    ctx.shadowBlur = 0;
  }
  _pTex[kind] = canvasTexture(c);
  return _pTex[kind];
}

/* per-tile UV: top face maps whole texture 0..1 (2 m of wet cobble, 6×5 stones). mirror flips U to break the 2 m repeat */
function floorTileGeo(w, h, d, mirror) {
  const g = G_box(w, h, d, { rawUV: true });
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const mu = mirror ? -1 : 1;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, (p.getX(i) / w) * mu + 0.5, p.getZ(i) / d + 0.5);
    else if (nx >= nz) uv.setXY(i, p.getY(i) / h + 0.30, (p.getZ(i) / d) * mu + 0.30);
    else uv.setXY(i, (p.getX(i) / w) * mu + 0.30, p.getY(i) / h + 0.30);
  }
  return g;
}

function polarBandUV(geo, rIn, rOut, uRep, v0, vSpan) {
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    uv.setXY(i, (a / TAU + 0.5) * uRep, v0 + clamp((r - rIn) / (rOut - rIn), 0, 1) * vSpan);
  }
  return geo;
}

/* ─────────── GPU point-sprite embers (rising sparks) ─────────── */
function makePlazaEmbers(count, sizeScale, radius) {
  const N = count;
  const RMAX = radius || 5.0;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N);
  const P = [];
  for (let i = 0; i < N; i++) P.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, sz: 0.1, r: 1, g: 0.7, b: 0.3, ph: i * 2.13, swirl: 0.2 + (i % 7) * 0.05 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: plazaFxTex('spark') } },
    vertexShader: [
      'attribute float aSize; attribute float aAlpha; attribute vec3 aColor;',
      'varying float vAlpha; varying vec3 vColor;',
      'void main(){ vColor = aColor; vAlpha = aAlpha;',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  gl_PointSize = aSize * (' + sizeScale.toFixed(1) + ' / max(0.1, -mv.z));',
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
  points.frustumCulled = false; points.name = 'Plaza_Embers_' + N;
  let spawnCount = 0;
  function spawn(p, salt) {
    const k0 = Math.floor(salt * 31) + spawnCount * 17;
    spawnCount++;
    const a = hash2(k0, 1, 11) * TAU, rr = 0.45 + Math.pow(hash2(k0, 2, 13), 0.7) * RMAX;
    p.x = Math.cos(a) * rr; p.z = Math.sin(a) * rr;
    p.y = 0.06 + hash2(k0, 3, 17) * 0.55 + (rr < 1.5 ? 0.3 * hash2(k0, 4, 19) : 0);
    p.vx = (hash2(k0, 5, 23) - 0.5) * 0.12; p.vz = (hash2(k0, 6, 29) - 0.5) * 0.12;
    p.vy = 0.22 + hash2(k0, 7, 31) * 0.42;
    p.max = 3.2 + hash2(k0, 8, 37) * 3.8; p.life = p.max;
    p.sz = 0.055 + hash2(k0, 9, 41) * 0.115;
    p.swirl = 0.15 + hash2(k0, 10, 43) * 0.35;
    const hot = hash2(k0, 11, 47);
    p.r = 1.0; p.g = 0.56 + 0.32 * hot; p.b = 0.14 + 0.26 * hot;
    p.ph = hash2(k0, 12, 53) * TAU;
  }
  for (let i = 0; i < N; i++) {
    const p = P[i]; spawn(p, 0);
    const steps = Math.floor(((i + 0.37) / N) * p.max * 24);
    for (let s = 0; s < steps; s++) { p.life -= 1 / 24; p.y += p.vy / 24; p.x += Math.sin(p.ph + s * 0.2) * p.swirl / 24; p.z += Math.cos(p.ph + s * 0.17) * p.swirl / 24; }
    if (p.life <= 0) spawn(p, 1);
  }
  const state = { night: 1 };
  function update(t, dt) {
    dt = Math.min(dt || 0.016, 0.05);
    for (let i = 0; i < N; i++) {
      const p = P[i];
      p.life -= dt;
      if (p.life <= 0) spawn(p, t);
      // buoyant rise + swirl
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(t * 0.9 + p.ph) * p.swirl) * dt;
      p.z += (p.vz + Math.cos(t * 0.8 + p.ph * 1.3) * p.swirl) * dt;
      p.vy = Math.min(0.85, p.vy + 0.05 * dt);
      const f = clamp(p.life / p.max, 0, 1);
      const fadeIn = smooth(0.0, 0.16, 1 - f), fadeOut = smooth(0.0, 0.45, f);
      alpha[i] = fadeIn * fadeOut * 0.85 * (0.45 + 0.55 * state.night) * (0.72 + 0.28 * Math.sin(t * 7 + p.ph));
      // ember cools: gold → red
      const cool = clamp(f * 1.3, 0, 1);
      col[i * 3] = p.r; col[i * 3 + 1] = p.g * (0.35 + 0.65 * cool); col[i * 3 + 2] = p.b * (0.25 + 0.75 * cool);
      size[i] = p.sz * (0.65 + 0.5 * f) * (0.8 + 0.2 * Math.sin(t * 9 + p.ph));
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }
  update(0, 1 / 60);
  return { points, update, particles: P, state };
}

/* ═══════════════════════════════════════════════════════════════
   createPlaza
   ═══════════════════════════════════════════════════════════════ */
export function createPlaza(opts = {}) {
  // v4.2 — 직사각 광장 지원: sizeX×sizeZ (기본은 size 정사각)
  const SIZEX = opts.sizeX || opts.size || 16;
  const SIZEZ = opts.sizeZ || opts.size || 16;
  const NX = Math.round(SIZEX / 2), NZ = Math.round(SIZEZ / 2);
  const HALFX = SIZEX / 2, HALFZ = SIZEZ / 2;
  const SIZE = Math.max(SIZEX, SIZEZ);   // 안개 평면·불씨 반경 기준
  const mats = {
    cobble: getTownMaterial('cobble', { name: 'plazaFloor', env: 1.05, ns: 1.6, rough: 0.62, color: 0xd8d6d0 }),      // 젖은 중세 코블: 낮은 거칠기 + 환경 반사
    cobbleCool: getTownMaterial('cobble', { name: 'plazaFloorCool', env: 1.05, ns: 1.6, rough: 0.58, color: 0xbcc3d2 }),
    cobbleWarm: getTownMaterial('cobble', { name: 'plazaFloorWarm', env: 1.0, ns: 1.55, rough: 0.60, color: 0xdccdb2 }),
    cobbleMoss: getTownMaterial('cobble', { name: 'plazaFloorMoss', env: 0.85, ns: 1.5, rough: 0.70, color: 0xa8b096 }),
    cobbleDark: getTownMaterial('cobble', { name: 'plazaCurb', env: 0.22, ns: 1.2, color: 0x8e94a6 }),
    ashlar: getTownMaterial('ashlar', { name: 'plazaStone', env: 0.32, ns: 1.15, color: 0xd8dce8 }),
    ashlarDark: getTownMaterial('ashlar', { name: 'plazaStoneDark', env: 0.24, ns: 1.1, color: 0x8e94a2 }),
    rune: getTownMaterial('rune', { name: 'plazaRune', env: 0.5, emissiveBoost: 1.9 }),
    brass: getTownMaterial('brass', { name: 'plazaBrass', env: 1.15, ns: 1.0 }),
    iron: getTownMaterial('iron', { name: 'plazaIron', env: 0.8, ns: 1.1 }),
    ironDark: getTownMaterial('iron', { name: 'plazaIronDark', env: 0.55, ns: 1.0, color: 0x70747e }),
    oak: getTownMaterial('oak', { name: 'plazaOak', env: 0.26, ns: 1.0 }),
    oakDark: getTownMaterial('oak', { name: 'plazaOakDark', env: 0.2, ns: 1.0, color: 0x8c7c6e }),
    linen: getTownMaterial('linen', { name: 'plazaLinen', env: 0.16, ns: 1.0 }),
    clothCrimson: getTownMaterial('clothCrimson', { name: 'plazaClothDS', env: 0.18, ns: 1.0, side: THREE.DoubleSide })
  };
  // v4.3 — 회색 거울 반사면(금속 MeshStandard) 대신 수채/원화풍 그림 텍스처(알파 블렌딩)로 웅덩이를 그린다.
  //   텍스처 2장(A/B)을 16개 웅덩이에 번걲아 쓰고 재질당 1메시로 병합한다 — 기존 32개 투명 메시 → 2개.
  const puddleArtMats = [];
  for (let v = 0; v < 2; v++) {
    const pTex = ownedCanvasTexture(puddleArtCanvas(512, 4242 + v * 977, v), true);
    pTex.wrapS = pTex.wrapT = THREE.ClampToEdgeWrapping;
    pTex.anisotropy = 4;
    const pm = new THREE.MeshBasicMaterial({ name: 'plaza_puddle_art_' + v, map: pTex, transparent: true, opacity: 0.94, depthWrite: false, toneMapped: false, color: 0xffffff });
    pm.userData.ownMaterial = true;
    mats['puddleArt' + v] = pm;
    puddleArtMats.push(pm);
  }
  // 미세 하이라이트 글린트 — 웅덩이 위에 additive 로 얹는 작은 반짝임(16개 → 1메시 병합)
  const glintTex = ownedCanvasTexture(puddleGlintCanvas(128), true);
  glintTex.wrapS = glintTex.wrapT = THREE.ClampToEdgeWrapping;
  const glintMat = new THREE.MeshBasicMaterial({ name: 'plaza_puddle_glint', map: glintTex, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: 0xdfeeff });
  glintMat.userData.ownMaterial = true;
  mats.puddleGlint = glintMat;
  const waterMat = getTownMaterial('water', { name: 'plazaWater', env: 1.15, ns: 1.25, transparent: true, opacity: 0.88, color: 0xc8ecff, emissive: 0x1c5a72, emissiveBoost: 0.55 });
  mats.water = waterMat;

  const group = new THREE.Group(); group.name = 'place_plaza_v4'; group.userData.assetId = 'plaza_v4';
  const statSum = { tris: 0, verts: 0, meshes: 0 };
  function buildInto(pa, grp, prefix) { const st = pa.build(grp, { prefix: prefix }); statSum.tris += st.tris; statSum.verts += st.verts; statSum.meshes += st.meshes; return st; }

  /* ── A. 바닥 — 젖은 중세 코블 돌바닥 타일 + 테두리 연석 + 룬 메달리온 + 빗물 웅덩이 ── */
  const floorG = new THREE.Group(); floorG.name = 'Plaza_Floor'; group.add(floorG);
  const FA = new PartAssembler(mats);
  {
    // dark base slab under tile gaps
    FA.add('ashlarDark', place(G_box(SIZEX + 0.5, 0.30, SIZEZ + 0.5, { tile: 2.0 }), 0, -0.235, 0), '바닥 기초 암반');
    const TW = 2.0, GAP = 0.001, TS = TW - GAP, TH = 0.10;
    let tiles = 0;
    for (let iz = 0; iz < NZ; iz++) {
      for (let ix = 0; ix < NX; ix++) {
        const cx = -HALFX + TW * (ix + 0.5), cz = -HALFZ + TW * (iz + 0.5);
        const rr = Math.hypot(cx, cz);
        if (rr < 1.72) continue; // covered by the fountain steps
        // v4.2b — 텍스처가 타일링되므로 회전·반전 없이 그대로 이어 붙는다: 2m 격자 이음매가 사라지고 코블 줄눈이 연속된다
        const g = floorTileGeo(TS, TH, TS, false);
        g.translate(cx, -TH / 2 + (hash2(ix, iz, 313) - 0.5) * 0.004, cz);
        // 타일별 재질 분산 — 가장자리로 갈수록 이끼·짙은 톤이 늘어나 중심/외곽에 밀도 차를 준다
        const edgeF = Math.max(Math.abs(cx) / HALFX, Math.abs(cz) / HALFZ);
        const hs = hash2(ix, iz, 317);
        let tkey = 'cobble';
        if (hs > 0.88) tkey = 'cobbleWarm';
        else if (hs > 0.75) tkey = 'cobbleCool';
        if (hs < 0.06 + edgeF * 0.26) tkey = 'cobbleMoss';
        FA.add(tkey, g, '젖은 중세 코블 바닥 타일');
        tiles++;
      }
    }
    FA.userDataTiles = tiles;
    // perimeter curb (ashlar blocks)
    for (const s of [-1, 1]) {
      FA.add('ashlar', place(G_box(SIZEX + 0.72, 0.26, 0.36, { tile: 1.4 }), 0, -0.02, s * (HALFZ + 0.18)), '광장 연석');
      FA.add('ashlar', place(G_box(0.36, 0.26, SIZEZ + 0.72, { tile: 1.4 }), s * (HALFX + 0.18), -0.02, 0), '광장 연석');
    }
    // corner bollards (short rune posts)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const bx = sx * (HALFX + 0.10), bz = sz * (HALFZ + 0.10);
      FA.add('ashlar', place(G_cyl(0.19, 0.24, 0.62, 8, { tile: 1.2 }), bx, 0.31, bz, 0, Math.PI / 8), '모서리 룬 기둥');
      FA.add('rune', place(G_cyl(0.175, 0.19, 0.20, 8, { tile: 0.8 }), bx, 0.46, bz, 0, Math.PI / 8), '모서리 룬 띠');
      FA.add('brass', place(G_sphere(0.09, 10, 8), bx, 0.70, bz), '모서리 황동 구슬');
    }
    // central medallion rune ring (ring 1.72 → 2.06) — polar-mapped rune texture
    {
      const ring = new THREE.RingGeometry(1.78, 2.30, 64, 1);
      polarBandUV(ring, 1.78, 2.30, 8, 0.28, 0.44);
      ring.rotateX(-Math.PI / 2); ring.translate(0, 0.012, 0);
      FA.add('rune', ring, '분수 주위 룬 메달리온 링');
      // second outer thin rune ring
      const ring2 = new THREE.RingGeometry(2.52, 2.68, 64, 1);
      polarBandUV(ring2, 2.52, 2.68, 8, 0.56, 0.14);
      ring2.rotateX(-Math.PI / 2); ring2.translate(0, 0.010, 0);
      FA.add('rune', ring2, '외곽 룬 링');
      // brass inlay rings
      FA.add('brass', place(G_torus(2.33, 0.024, 6, 72), 0, 0.012, 0, Math.PI / 2), '메달리온 황동 인레이 1');
      FA.add('brass', place(G_torus(2.71, 0.020, 6, 72), 0, 0.012, 0, Math.PI / 2), '메달리온 황동 인레이 2');
    }
    // 빗물 웅덩이 — 수채/원화풍 그림 텍스처(알파) + 미세 하이라이트 글린트. [x, z, w, h, rot]
    const puddles = [
      [-3.85, 2.95, 2.30, 1.55, 0.40], [3.45, -3.40, 2.50, 1.75, 1.10], [-1.15, -4.05, 1.95, 1.40, 2.00], [1.40, 4.30, 2.10, 1.45, 0.70],
      [-4.45, -1.55, 1.85, 1.30, 0.20], [1.30, -5.35, 1.75, 1.25, 1.60], [4.70, -0.75, 1.65, 1.20, 2.40],
      [-8.80, 5.70, 2.70, 1.75, 0.50], [9.30, -6.30, 2.80, 1.80, 1.30], [-10.6, -9.10, 2.45, 1.60, 0.90], [11.2, 8.40, 2.60, 1.70, 0.10],
      [6.50, 11.4, 2.40, 1.55, 2.20], [-7.30, 12.2, 2.50, 1.60, 1.90], [-14.8, 2.90, 2.70, 1.75, 0.80], [15.3, 2.30, 2.70, 1.75, 2.60], [3.20, -10.6, 2.30, 1.50, 0.30]
    ];
    for (let i = 0; i < puddles.length; i++) {
      const pz = puddles[i];
      // 그림 텍스처 A/B 번걲 + 세 번째마다 180° 회전해 가장자리 반사 구도를 다르게 — 젖은 테두리는 텍스처에 내장
      const pg = new THREE.PlaneGeometry(pz[2], pz[3], 1, 1);
      pg.rotateX(-Math.PI / 2); pg.rotateY(pz[4] + (i % 3 === 0 ? Math.PI : 0)); pg.translate(pz[0], 0.011 + (i % 4) * 0.0004, pz[1]);
      FA.add('puddleArt' + (i % 2), pg, '빗물 웅덩이 원화풍 그림');
      // 미세 하이라이트 글린트 — 웅덩이 안쪽 상단에 작은 반짝임 1개
      const gs = 0.26;
      const gl = new THREE.PlaneGeometry(pz[2] * gs, pz[3] * gs, 1, 1);
      gl.rotateX(-Math.PI / 2);
      gl.translate(pz[0] + (i % 2 ? 0.11 : -0.10) * pz[2], 0.017, pz[1] - 0.10 * pz[3]);
      FA.add('puddleGlint', gl, '빗물 웅덩이 미세 하이라이트');
    }
  }
  buildInto(FA, floorG, 'PlazaFloor');
  // 투명 레이어 그리기 순서: 그라운드 오버레이(1) → 웅덩이 그림(3) → 글린트(4) → 안개(5+)
  floorG.children.forEach(function (ch) { const k = ch.userData && ch.userData.matKey; if (k === 'puddleArt0' || k === 'puddleArt1') ch.renderOrder = 3; else if (k === 'puddleGlint') ch.renderOrder = 4; });
  const tileCount = FA.userDataTiles;
  // 광장 전체 그라운드 페인트 오버레이(비반복) — 젖은 얼룩·이끼·마른 먼지로 2m 타일 격자감을 지운다
  {
    const ovTex = ownedCanvasTexture(groundOverlayCanvas(512, 42), true);
    ovTex.wrapS = ovTex.wrapT = THREE.ClampToEdgeWrapping;
    const ovMat = new THREE.MeshStandardMaterial({ name: 'plaza_overlay', map: ovTex, transparent: true, roughness: 0.85, metalness: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    ovMat.userData.ownMaterial = true;
    const ov = new THREE.Mesh(new THREE.PlaneGeometry(SIZEX - 0.06, SIZEZ - 0.06, 1, 1), ovMat);
    ov.rotation.x = -Math.PI / 2; ov.position.y = 0.006; ov.renderOrder = 1; ov.name = 'Plaza_GroundOverlay';
    floorG.add(ov);
  }

  /* ── B. 중앙 룬 분수 / 오벨리스크 ── */
  const fountainG = new THREE.Group(); fountainG.name = 'Plaza_RuneFountain'; group.add(fountainG);
  const WA = new PartAssembler(mats);
  const OCT = Math.PI / 8;
  {
    // 3 octagonal steps
    WA.add('ashlar', place(G_cyl(1.76, 1.90, 0.16, 8, { tile: 1.6 }), 0, 0.08, 0, 0, OCT), '분수 팔각 계단 1');
    WA.add('ashlarDark', place(G_cyl(1.50, 1.64, 0.16, 8, { tile: 1.6 }), 0, 0.24, 0, 0, OCT), '분수 팔각 계단 2');
    WA.add('ashlar', place(G_cyl(1.24, 1.38, 0.16, 8, { tile: 1.6 }), 0, 0.40, 0, 0, OCT), '분수 팔각 계단 3');
    // basin (outer wall + rim + inner wall)
    const basin = G_loft([
      { y: 0.47, rx: 1.06, rz: 1.06, n: 8 }, { y: 0.52, rx: 1.10, rz: 1.10, n: 8 },
      { y: 0.90, rx: 1.14, rz: 1.14, n: 8 }, { y: 1.00, rx: 1.17, rz: 1.17, n: 8 },
      { y: 1.06, rx: 1.14, rz: 1.14, n: 8 }, { y: 1.07, rx: 1.03, rz: 1.03, n: 8 },
      { y: 1.03, rx: 0.97, rz: 0.97, n: 8 }, { y: 0.62, rx: 0.94, rz: 0.94, n: 8 },
      { y: 0.50, rx: 0.92, rz: 0.92, n: 8 }
    ], 24, { uTile: 7.4, vTile: 1.6, keepRes: true });
    basin.rotateY(OCT);
    WA.add('ashlar', basin, '분수 성반 (팔각)');
    // rune band around basin wall
    const band = G_loft([
      { y: 0.60, rx: 1.115, rz: 1.115, n: 8 }, { y: 0.66, rx: 1.125, rz: 1.125, n: 8 },
      { y: 0.84, rx: 1.145, rz: 1.145, n: 8 }, { y: 0.90, rx: 1.15, rz: 1.15, n: 8 }
    ], 24, { uTile: 8, vTile: 0.5, keepRes: true });
    band.rotateY(OCT);
    WA.add('rune', band, '성반 룬 띠 (발광)');
    // brass rim torus
    WA.add('brass', place(G_torus(1.155, 0.032, 7, 40), 0, 1.045, 0, Math.PI / 2), '성반 황동 테두리');
    // pedestal
    WA.add('ashlar', place(G_cyl(0.50, 0.62, 0.56, 8, { tile: 1.4 }), 0, 0.78, 0, 0, OCT), '분수 중심 받침 (팔각)');
    WA.add('brass', place(G_torus(0.55, 0.030, 6, 30), 0, 1.07, 0, Math.PI / 2), '분수 중심 황동 목링');
    // obelisk pedestal block
    WA.add('ashlar', place(G_box(0.82, 0.40, 0.82, { tile: 1.3 }), 0, 1.27, 0), '오벨리스크 대좌');
    WA.add('ashlarDark', place(G_box(0.68, 0.10, 0.68, { tile: 1.2 }), 0, 1.52, 0), '오벨리스크 대좌 상판');
    WA.add('rune', place(G_box(0.86, 0.16, 0.86, { tile: 1.0 }), 0, 1.27, 0), '대좌 룬 띠'); // wraps slightly (box inside block? scaled out by 0.02)
    // obelisk shaft (square frustum, flat faces toward axes)
    const shaft = G_loft([
      { y: 1.57, rx: 0.335, rz: 0.335, n: 4 }, { y: 2.05, rx: 0.305, rz: 0.305, n: 4 },
      { y: 3.30, rx: 0.245, rz: 0.245, n: 4 }, { y: 4.02, rx: 0.205, rz: 0.205, n: 4 },
      { y: 4.04, rx: 0.245, rz: 0.245, n: 4 }, { y: 4.18, rx: 0.205, rz: 0.205, n: 4 },
      { y: 4.56, rx: 0.028, rz: 0.028, n: 4 }
    ], 16, { uTile: 3.2, vTile: 4.2, capTop: true, capBot: true, keepRes: true });
    shaft.rotateY(Math.PI / 4);
    WA.add('ashlar', shaft, '룬 오벨리스크 (방첨탑)');
    // rune bands on shaft (slightly proud of the faces)
    const bandDefs = [[1.72, 2.00], [2.52, 2.80], [3.32, 3.60]];
    for (let i = 0; i < bandDefs.length; i++) {
      const y0 = bandDefs[i][0], y1 = bandDefs[i][1];
      const r0 = lerp(0.335, 0.205, (y0 - 1.57) / (4.02 - 1.57)) + 0.014, r1 = lerp(0.335, 0.205, (y1 - 1.57) / (4.02 - 1.57)) + 0.014;
      const bg = G_loft([{ y: y0, rx: r0, rz: r0, n: 4 }, { y: y1, rx: r1, rz: r1, n: 4 }], 16, { uTile: 4, vTile: 0.42, keepRes: true });
      bg.rotateY(Math.PI / 4);
      WA.add('rune', bg, '오벨리스크 룬 띠 ' + (i + 1));
    }
    // pyramidion brass cap edge
    WA.add('brass', place(G_box(0.52, 0.035, 0.52, { tile: 0.6 }), 0, 4.055, 0), '방첨탑 황동 띠');
    // 4 spouts (diagonal) + water streams
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const g = new THREE.Group(); g.rotation.y = -a; fountainG.add(g);
      // spout neck from pedestal toward +X
      const wa = new PartAssembler(mats);
      wa.add('ashlarDark', place(G_box(0.30, 0.13, 0.18, { tile: 1.0 }), 0.52, 1.10, 0), '분수 물길 주둥이');
      wa.add('brass', place(G_cyl(0.05, 0.065, 0.08, 8, { tile: 0.3 }), 0.68, 1.105, 0, 0, 0, Math.PI / 2), '물길 황동 입');
      buildInto(wa, g, 'PlazaSpout' + k);
    }
  }
  buildInto(WA, fountainG, 'PlazaFountain');

  // water pool (own mesh with animated normal map)
  const waterTexRefs = { map: waterMat.map, normalMap: waterMat.normalMap };
  const poolMesh = new THREE.Mesh(G_disc(0.975, 36), waterMat);
  poolMesh.rotation.x = -Math.PI / 2; poolMesh.position.y = 0.935; poolMesh.name = 'Plaza_FountainWater'; poolMesh.receiveShadow = true;
  fountainG.add(poolMesh);
  // water streams (4) + splashes + ripples
  const streamMat = new THREE.MeshStandardMaterial({ name: 'plaza_stream', color: 0xd8f2ff, emissive: 0x4a9fbc, emissiveIntensity: 0.55, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.72, depthWrite: false });
  streamMat.userData.ownMaterial = true;
  const splashes = [];
  for (let k = 0; k < 4; k++) {
    const sg = new THREE.Group(); sg.rotation.y = -(k * Math.PI / 2 + Math.PI / 4); fountainG.add(sg);
    // arc: pedestal (0.68,1.10) → out to 0.80, down into basin water (0.82, 0.94)
    const pts = [[0.70, 1.10, 0], [0.80, 1.085, 0], [0.88, 1.02, 0], [0.90, 0.955, 0], [0.885, 0.935, 0]];
    const curveGeo = G_taper(pts, function (t) { return 0.024 + 0.020 * t; }, { seg: 12, rad: 6, keepRes: true });
    const stream = new THREE.Mesh(curveGeo, streamMat); stream.name = 'Plaza_Stream_' + k; sg.add(stream);
    // splash glow sprite + ripple ring at impact
    const sx = 0.885, sy = 0.945;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: plazaFxTex('glow'), color: 0x9fdcf4, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    spr.position.set(sx, sy + 0.02, 0); spr.scale.set(0.42, 0.30, 1); spr.name = 'Plaza_Splash_' + k; sg.add(spr);
    const ripple = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.075, 20), new THREE.MeshBasicMaterial({ color: 0xcaf0ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    ripple.material.userData.ownMaterial = true;
    ripple.rotation.x = -Math.PI / 2; ripple.position.set(sx, 0.942, 0); ripple.name = 'Plaza_Ripple_' + k; sg.add(ripple);
    splashes.push({ spr, ripple, off: k * 0.25 });
  }

  // crystal + rune rings + lights (fountainG children)
  const crystalMat = new THREE.MeshStandardMaterial({ name: 'plaza_crystal', color: 0xfff0cc, emissive: 0xffb44a, emissiveIntensity: 2.4, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.94 });
  crystalMat.userData.ownMaterial = true;
  const crystalG = new THREE.Group(); crystalG.name = 'Plaza_Crystal'; crystalG.position.set(0, 4.98, 0); fountainG.add(crystalG);
  {
    const oct = new THREE.OctahedronGeometry(0.19, 0); oct.scale(0.82, 1.75, 0.82);
    const mesh = new THREE.Mesh(oct, crystalMat); mesh.name = 'Plaza_CrystalMesh'; mesh.castShadow = false; crystalG.add(mesh);
    // brass cage ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.014, 6, 24), mats.brass); ring.rotation.x = Math.PI / 2; ring.name = 'Plaza_CrystalRing'; crystalG.add(ring);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: plazaFxTex('glow'), color: 0xffc76a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.scale.set(1.9, 1.9, 1); glow.name = 'Plaza_CrystalGlow'; crystalG.add(glow);
  }
  const runeRingMat = new THREE.MeshBasicMaterial({ map: plazaFxTex('runeRing'), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, color: 0xffd692 });
  runeRingMat.userData.ownMaterial = true;
  const runeRings = [];
  for (let i = 0; i < 2; i++) {
    const rr = new THREE.Mesh(new THREE.PlaneGeometry(i === 0 ? 2.5 : 1.75, i === 0 ? 2.5 : 1.75), runeRingMat);
    rr.rotation.x = -Math.PI / 2; rr.rotation.z = i * 0.7; rr.position.y = i === 0 ? 2.42 : 3.16; rr.name = 'Plaza_RuneRing_' + i;
    fountainG.add(rr); runeRings.push({ mesh: rr, y: rr.position.y, dir: i === 0 ? 1 : -1.6, amp: i === 0 ? 0.06 : 0.04 });
  }
  // floating rune stones orbiting the obelisk
  const orbitStones = [];
  {
    const stoneMat = getTownMaterial('rune', { name: 'orbitStone', env: 0.5, emissiveBoost: 2.2 });
    for (let k = 0; k < 4; k++) {
      const g = G_ico(0.10, 0); g.scale(0.8, 1.35, 0.8);
      const m = new THREE.Mesh(g, stoneMat); m.name = 'Plaza_OrbitStone_' + k; m.castShadow = false;
      fountainG.add(m); orbitStones.push({ mesh: m, a: k * Math.PI / 2, r: 0.86, y: 2.85 + (k % 2) * 0.35, sp: 0.55 + (k % 2) * 0.18 });
    }
  }
  const runeLight = new THREE.PointLight(0xffc070, 24, 15, 1.7); runeLight.position.set(0, 3.3, 0); runeLight.name = 'Plaza_RuneLight'; fountainG.add(runeLight);
  const waterLight = new THREE.PointLight(0x6fc8e8, 6, 6, 2.0); waterLight.position.set(0, 1.35, 0); waterLight.name = 'Plaza_WaterLight'; fountainG.add(waterLight);

  /* ── C. v4.3 — 원경 성벽 쪽 층진 안개 — 화면 전체를 덮던 두꺼운 지면 안개를 걷어내고,
        북쪽 성벽·성채 앞(z≈-14~-15.6)에만 낮게 까는 물안개 3겹 + 성벽 기슬 지면 안개 1겹 + 모서리 안개구름 2.
        광장 중앙·바닥·캐릭터 주변은 맑게 두어 시야가 시원하다. ── */
  const fogG = new THREE.Group(); fogG.name = 'Plaza_WallMist'; group.add(fogG);
  const fogLayers = [];
  {
    const bankDefs = [
      // [x, y, z, w, h, op, driftSpeed, color, seed]
      [0, 3.15, -15.70, 40, 4.4, 0.36, 0.0042, 0x8ea6ce, 91],
      [0, 1.95, -15.05, 36, 3.0, 0.27, -0.0034, 0x93a9cf, 93],
      [0, 0.95, -14.25, 30, 2.0, 0.18, 0.0026, 0x9bb0d4, 95]
    ];
    for (let i = 0; i < bankDefs.length; i++) {
      const b = bankDefs[i];
      const tex = ownedCanvasTexture(mistBandCanvas(512, 160, b[8]), true);
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      const m = new THREE.MeshBasicMaterial({ map: tex, color: b[7], transparent: true, opacity: b[5], depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      m.userData.ownMaterial = true;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b[3], b[4], 1, 1), m);
      mesh.position.set(b[0], b[1], b[2]); mesh.renderOrder = 6 + i; mesh.name = 'Plaza_WallMist_' + i; fogG.add(mesh);
      fogLayers.push({ mesh, mat: m, tex, baseOp: b[5], speed: b[6], baseX: b[0], baseZ: b[2], y: b[1], ph: i * 1.7, kind: 'bank' });
    }
    // 성벽 기슬 지면 안개 — 벽 앞 z[-16.5..-9] 에만 낮게 까는 한 겹
    {
      const gm = new THREE.MeshBasicMaterial({ name: 'plaza_wall_ground_mist', map: ownedCanvasTexture(mistBandCanvas(512, 128, 97), true), color: 0x8fa6cc, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      gm.map.wrapS = gm.map.wrapT = THREE.ClampToEdgeWrapping;
      gm.userData.ownMaterial = true;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 8.2, 1, 1), gm);
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, 0.045, -12.55); mesh.renderOrder = 5; mesh.name = 'Plaza_WallGroundMist'; fogG.add(mesh);
      fogLayers.push({ mesh, mat: gm, tex: gm.map, baseOp: 0.20, speed: 0, baseX: 0, baseZ: -12.55, y: 0.045, ph: 2.3, kind: 'ground' });
    }
  }
  const fogPuffs = [];
  {
    // 원경 모서리 안개구름 2개(성벽 안쪽 구석) — 중앙 시야는 비워 둔다
    const puffDefs = [
      [-15.0, 1.55, -14.8, 6.6, 0.16], [15.0, 1.45, -14.6, 6.2, 0.15]
    ];
    for (let i = 0; i < puffDefs.length; i++) {
      const pd = puffDefs[i];
      const m = new THREE.SpriteMaterial({ map: plazaFxTex('smoke'), color: 0x8a97b4, transparent: true, opacity: pd[4], depthWrite: false });
      const sp = new THREE.Sprite(m); sp.position.set(pd[0], pd[1], pd[2]); sp.scale.set(pd[3], pd[3] * 0.42, 1); sp.name = 'Plaza_FogPuff_' + i; sp.renderOrder = 8;
      fogG.add(sp); fogPuffs.push({ spr: sp, x: pd[0], z: pd[2], baseOp: pd[4], ph: i * 1.3 });
    }
  }

  /* ── D. 떠오르는 불씨 파티클 120개 ── */
  const EMBER_COUNT = 120;
  const embers = makePlazaEmbers(EMBER_COUNT, 300, SIZE * 0.21);
  embers.points.renderOrder = 12;
  group.add(embers.points);

  /* ── E. 바닥 룬 웨이포인트 (Diablo-style floor rune waypoint) — (-4.95, 0, -4.15) ── */
  const waypointG = new THREE.Group(); waypointG.name = 'Plaza_RuneWaypoint'; waypointG.position.set(-4.95, 0, -4.15); group.add(waypointG);
  const wpAnim = {};
  {
    const wa = new PartAssembler(mats);
    wa.add('ashlarDark', place(G_cyl(1.06, 1.16, 0.10, 20, { tile: 1.4 }), 0, 0.050, 0), '웨이포인트 기단 1');
    wa.add('ashlar', place(G_cyl(0.88, 0.98, 0.09, 20, { tile: 1.2 }), 0, 0.145, 0), '웨이포인트 기단 2');
    // rune disc (polar-mapped rune bands)
    const disc = new THREE.CircleGeometry(0.82, 36);
    polarBandUV(disc, 0.0, 0.82, 4, 0.28, 0.44);
    disc.rotateX(-Math.PI / 2); disc.translate(0, 0.194, 0);
    wa.add('rune', disc, '웨이포인트 룬 원판');
    wa.add('brass', place(G_torus(0.86, 0.030, 6, 40), 0, 0.200, 0, Math.PI / 2), '웨이포인트 황동 테두리');
    // 4 corner marker stones
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, mx = Math.cos(a) * 1.42, mz = Math.sin(a) * 1.42;
      wa.add('ashlar', place(G_box(0.22, 0.86, 0.22, { tile: 0.8 }), mx, 0.43, mz, 0, -a, 0), '웨이포인트 모서리 돌기둥');
      wa.add('rune', place(G_box(0.235, 0.22, 0.235, { tile: 0.6 }), mx, 0.52, mz, 0, -a, 0), '모서리 룬 띠');
      wa.add('brass', place(G_sphere(0.075, 8, 6), mx, 0.92, mz), '모서리 황동 구슬');
    }
    buildInto(wa, waypointG, 'PlazaWaypoint');
    // cyan glyph ring (additive plane, flat) + light beam + light
    const ringMat = new THREE.MeshBasicMaterial({ map: plazaFxTex('runeRing'), color: 0x7fdcff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    ringMat.userData.ownMaterial = true;
    const glyph = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 1.86), ringMat); glyph.rotation.x = -Math.PI / 2; glyph.position.y = 0.205; glyph.name = 'PlazaWaypointGlyphs'; waypointG.add(glyph);
    const thinMat = new THREE.MeshBasicMaterial({ color: 0x8fe2ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    thinMat.userData.ownMaterial = true;
    const thin = new THREE.Mesh(new THREE.RingGeometry(1.00, 1.035, 44), thinMat); thin.rotation.x = -Math.PI / 2; thin.position.y = 0.20; thin.name = 'PlazaWaypointRing'; waypointG.add(thin);
    const beamMat = new THREE.MeshBasicMaterial({ map: plazaFxTex('beam'), color: 0x9fe4ff, transparent: true, opacity: 0.20, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    beamMat.userData.ownMaterial = true;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.70, 0.86, 2.6, 24, 1, true), beamMat); beam.position.y = 1.50; beam.name = 'PlazaWaypointBeam'; waypointG.add(beam);
    const wpLight = new THREE.PointLight(0x6fc8ff, 15, 9.5, 1.9); wpLight.position.set(0, 0.95, 0); wpLight.name = 'PlazaWaypointLight'; waypointG.add(wpLight);
    wpAnim.glyph = glyph; wpAnim.ringMat = ringMat; wpAnim.thin = thin; wpAnim.thinMat = thinMat; wpAnim.beam = beam; wpAnim.beamMat = beamMat; wpAnim.light = wpLight;
  }

  /* ── F. 천막 노점 + 모닥불 쉼터 (Wartales-style tent stall & campfire rest area) — (4.85, 0, -4.25) rot -0.86 ── */
  const campG = new THREE.Group(); campG.name = 'Plaza_TentCamp'; campG.position.set(4.85, 0, -4.25); campG.rotation.y = -0.86; group.add(campG);
  const campAnim = { flames: [], sparks: null, light: null, glow: null };
  const TENT_X = -0.62;
  {
    // ── tent stall (local x -0.45) ──
    const ta = new PartAssembler(mats);
    for (const px of [-1.02, 1.02]) for (const pz of [-0.78, 0.86]) {
      ta.add('oakDark', place(G_cyl(0.045, 0.058, 2.52 - (pz > 0 ? 0.26 : 0), 8, { tile: 0.6, keepRes: true }), TENT_X + px, (2.52 - (pz > 0 ? 0.26 : 0)) / 2, pz), '노점 천막 기둥');
      ta.add('iron', place(G_torus(0.055, 0.012, 5, 12), TENT_X + px, 0.06, pz, Math.PI / 2), '천막 기둥 밑 철테');
    }
    ta.add('oak', place(G_box(2.14, 0.06, 0.06, { tile: 0.6 }), TENT_X, 2.50, -0.78), '천막 뒤 가로대');
    ta.add('oak', place(G_box(2.14, 0.06, 0.06, { tile: 0.6 }), TENT_X, 2.24, 0.86), '천막 앞 가로대');
    // counter table + cloth skirt + goods
    ta.add('oak', place(G_box(1.86, 0.08, 0.56, { tile: 0.7 }), TENT_X, 0.90, 0.44), '노점 판매대 상판');
    for (const lx of [-0.82, 0.82]) for (const lz of [0.20, 0.68]) ta.add('oakDark', place(G_box(0.08, 0.86, 0.08, { tile: 0.5 }), TENT_X + lx, 0.43, lz), '판매대 다리');
    ta.add('clothCrimson', place(G_box(1.84, 0.62, 0.03, { tile: 0.8 }), TENT_X, 0.56, 0.735), '판매대 앞 천 장식');
    // crates + sacks + bottles + bread on the counter
    ta.add('oak', place(G_box(0.34, 0.26, 0.30, { tile: 0.5 }), TENT_X - 0.66, 1.07, 0.42), '상자 1');
    ta.add('oakDark', place(G_box(0.30, 0.22, 0.28, { tile: 0.5 }), TENT_X - 0.64, 1.31, 0.40, 0, 0.3, 0), '상자 2');
    const sack = G_sphere(0.13, 10, 8); sack.scale(1.0, 1.25, 0.95); place(sack, TENT_X + 0.68, 1.06, 0.40);
    ta.add('linen', sack, '곡물 자루');
    const bread = G_sphere(0.085, 10, 6); bread.scale(1.5, 0.65, 0.95); place(bread, TENT_X + 0.22, 0.99, 0.42, 0, 0.4, 0); ta.add('linen', bread, '빵');
    for (let b = 0; b < 3; b++) {
      ta.add('ashlarDark', place(G_lathe([[0.035, 0], [0.055, 0.06], [0.052, 0.17], [0.024, 0.24], [0.03, 0.29]], 8, { tile: 0.3 }), TENT_X - 0.12 + b * 0.13, 0.94, 0.36 + (b % 2) * 0.1), '약병/술병');
    }
    ta.add('brass', place(G_cyl(0.10, 0.12, 0.05, 10, { tile: 0.25 }), TENT_X + 0.48, 0.965, 0.56), '저울 접시');
    ta.add('brass', place(G_cyl(0.012, 0.012, 0.34, 6, { tile: 0.2 }), TENT_X + 0.48, 1.12, 0.56), '저울 기둥');
    ta.add('brass', place(G_box(0.34, 0.02, 0.02, { tile: 0.2 }), TENT_X + 0.48, 1.28, 0.56), '저울 가로대');
    buildInto(ta, campG, 'PlazaTent');
    // striped awning canvas (6 alternating strips, sagging + scalloped front valance)
    const stripMats = ['linen', 'clothCrimson'];
    const NU = 3, NV = 8;
    function awningY(u, v) { return lerp(2.60, 2.26, v) - 0.10 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.05)) + 0.05 * Math.sin(u * TAU * 2.5 + v * 5) * v; }
    for (let s = 0; s < 6; s++) {
      const x0 = TENT_X - 1.08 + s * 0.36, x1 = x0 + 0.36;
      const fn = function (u, v) {
        const x = lerp(x0, x1, u) - 0.03 * Math.sin(v * Math.PI) * Math.sin(s * 1.7);
        return [x, awningY((s + u) / 6, v) + 0.035 * Math.sin(u * Math.PI), lerp(-0.84, 0.94, v)];
      };
      const amat = s % 2 ? getTownMaterial('clothCrimson', { name: 'awningDS', env: 0.16, side: THREE.DoubleSide }) : getTownMaterial('linen', { name: 'awningDS', env: 0.14, side: THREE.DoubleSide });
      campG.add(new THREE.Mesh(G_sheet(fn, NU, NV, { uTile: 0.8, vTile: 2.4, keepRes: true }), amat));
      void stripMats;
    }
    // scalloped valance strips at the front edge (alternating crimson / linen)
    for (let s = 0; s < 6; s++) {
      const x0 = TENT_X - 1.08 + s * 0.36, x1 = x0 + 0.36;
      const fn = function (u, v) {
        const x = lerp(x0, x1, u);
        const droop = 0.16 * (1 - Math.pow(Math.abs(2 * ((u + s) % 1) - 1), 2));
        return [x, 2.225 - v * (0.14 + droop), 0.945 + 0.045 * v + 0.02 * Math.sin(u * Math.PI)];
      };
      const mat = getTownMaterial(s % 2 ? 'clothCrimson' : 'linen', { name: 'valanceDS', env: 0.16, side: THREE.DoubleSide });
      campG.add(new THREE.Mesh(G_sheet(fn, 4, 2, { uTile: 0.5, vTile: 0.6, keepRes: true }), mat));
    }
    // hanging lantern under the awning front
    const lp = G_lathe([[0.02, -0.32], [0.09, -0.26], [0.11, -0.14], [0.10, -0.02], [0.03, 0.02]], 10, { tile: 0.3 }); place(lp, TENT_X + 0.40, 1.98, 0.80);
    const la = new PartAssembler(mats);
    la.add('iron', lp, '노점 랜턴 캡');
    la.add('iron', place(G_cyl(0.008, 0.008, 0.22, 5, { tile: 0.2 }), TENT_X + 0.40, 2.14, 0.80), '노점 랜턴 사슬');
    la.add('brass', place(G_sphere(0.03, 6, 5), TENT_X + 0.40, 1.65, 0.80), '노점 랜턴 하단');
    buildInto(la, campG, 'PlazaTentLantern');
    const lgl = new THREE.MeshStandardMaterial({ name: 'camp_lantern_glass', color: 0xffc878, emissive: 0xff9a3c, emissiveIntensity: 1.8, roughness: 0.25, transparent: true, opacity: 0.82 });
    lgl.userData.ownMaterial = true;
    const lgm = new THREE.Mesh(G_cyl(0.075, 0.085, 0.20, 6), lgl); lgm.position.set(TENT_X + 0.40, 1.80, 0.80); lgm.name = 'PlazaTentLanternGlass'; campG.add(lgm);
    const lglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: plazaFxTex('glow'), color: 0xffa244, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); lglow.position.set(TENT_X + 0.40, 1.80, 0.80); lglow.scale.set(0.9, 0.9, 1); campG.add(lglow);
    campAnim.lanternGlass = lgl; campAnim.lanternGlow = lglow;
  }
  {
    // ── campfire rest area (local x +1.15, z +0.25) ──
    const FX0 = 1.18, FZ0 = 0.28;
    const ca = new PartAssembler(mats);
    const rng = rng32(0xca3f1);
    const stones = [];
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + rng() * 0.2; const g = G_ico(0.105 + rng() * 0.045, 0); g.scale(1.35, 0.8, 1.0); place(g, FX0 + Math.cos(a) * 0.46, 0.075, FZ0 + Math.sin(a) * 0.46, rng(), a, rng()); stones.push(g); }
    ca.add('ashlarDark', mergeGeos(stones), '모닥불 돌 고리');
    ca.add('ironDark', place(G_cyl(0.42, 0.46, 0.04, 12, { tile: 0.8 }), FX0, 0.022, FZ0), '모닥불 재받이');
    for (let k = 0; k < 3; k++) {
      const lg = G_cyl(0.055, 0.065, 0.68, 9, { tile: 0.5, keepRes: true }); lg.rotateZ(Math.PI / 2 - 0.18); lg.rotateY(k * Math.PI / 3 + 0.3); place(lg, FX0, 0.12 + (k === 2 ? 0.07 : 0), FZ0);
      ca.add('oakDark', lg, '모닥불 장작');
    }
    // log benches ×2
    const bench1 = G_cyl(0.19, 0.21, 1.30, 10, { tile: 0.7, keepRes: true }); bench1.rotateZ(Math.PI / 2); bench1.rotateY(0.25); place(bench1, FX0 + 0.25, 0.19, FZ0 + 1.10);
    ca.add('oak', bench1, '통나무 의자 1');
    const bench2 = G_cyl(0.18, 0.20, 1.20, 10, { tile: 0.7, keepRes: true }); bench2.rotateZ(Math.PI / 2); bench2.rotateY(-0.55); place(bench2, FX0 + 1.02, 0.18, FZ0 - 0.42);
    ca.add('oak', bench2, '통나무 의자 2');
    // rolled bedroll near tent
    const roll = G_cyl(0.14, 0.14, 0.86, 10, { tile: 0.6, keepRes: true }); roll.rotateX(Math.PI / 2); roll.rotateY(0.5); place(roll, TENT_X + 1.05, 0.14, -0.42);
    ca.add('linen', roll, '돌돌말이 침구');
    buildInto(ca, campG, 'PlazaCampfire');
    // hot coals
    {
      const r2 = rng32(0xca3f2); const geos = [];
      for (let i = 0; i < 14; i++) { const a = r2() * TAU, rr = Math.sqrt(r2()) * 0.30; const g = G_ico(0.045 + r2() * 0.035, 1); g.scale(1.2, 0.72, 1.1); place(g, FX0 + Math.cos(a) * rr, 0.085 + (1 - rr / 0.30) * 0.10, FZ0 + Math.sin(a) * rr, r2() * 3, r2() * 3, r2() * 3); geos.push(g); }
      const cm = new THREE.MeshStandardMaterial({ name: 'camp_coal', color: 0x2a1206, emissive: 0xff5a12, emissiveIntensity: 2.3, roughness: 0.9, metalness: 0.05 }); cm.userData.ownMaterial = true;
      const cmesh = new THREE.Mesh(mergeGeos(geos), cm); cmesh.position.set(0, 0, 0); cmesh.name = 'PlazaCampCoals'; campG.add(cmesh); campAnim.coalMat = cm;
    }
    // flames cards
    const fmA = new THREE.MeshBasicMaterial({ map: plazaFxTex('flame'), color: 0xffb45a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); fmA.userData.ownMaterial = true;
    const fmB = new THREE.MeshBasicMaterial({ map: plazaFxTex('flame'), color: 0xff8228, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); fmB.userData.ownMaterial = true;
    const fdefs = [{ x: FX0, y: 0.14, z: FZ0, w: 0.72, h: 1.16, mat: fmA, sp: 6.8 }, { x: FX0 - 0.20, y: 0.12, z: FZ0 + 0.05, w: 0.46, h: 0.76, mat: fmB, sp: 8.6 }, { x: FX0 + 0.20, y: 0.12, z: FZ0 - 0.04, w: 0.44, h: 0.72, mat: fmB, sp: 7.9 }];
    for (let k = 0; k < fdefs.length; k++) {
      const fd = fdefs[k], fg = new THREE.Group(); fg.position.set(fd.x, fd.y, fd.z);
      for (let a = 0; a < 3; a++) { const geo = new THREE.PlaneGeometry(fd.w, fd.h, 1, 2); geo.translate(0, fd.h / 2, 0); const m = new THREE.Mesh(geo, fd.mat); m.rotation.y = a * Math.PI / 3; fg.add(m); }
      fg.name = 'PlazaCampFlame_' + k; campG.add(fg); campAnim.flames.push({ grp: fg, def: fd, phase: k * 1.8 + 0.4 });
    }
    const cglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: plazaFxTex('glow'), color: 0xff9a3c, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); cglow.position.set(FX0, 0.62, FZ0); cglow.scale.set(2.3, 2.3, 1); cglow.name = 'PlazaCampGlow'; campG.add(cglow); campAnim.glow = cglow;
    const cl = new THREE.PointLight(0xff8a38, 20, 11, 1.82); cl.position.set(FX0, 0.95, FZ0 + 0.15); cl.name = 'PlazaCampLight'; campG.add(cl); campAnim.light = cl;
  }

  /* ── animation & night state ── */
  const state = { night: 1 };
  const glowMats = [crystalMat, streamMat];
  function update(t, dt) {
    const n = state.night;
    // water ripples scroll
    waterTexRefs.map.offset.set(t * 0.021, t * 0.013);
    waterTexRefs.normalMap.offset.set(-t * 0.030, t * 0.018);
    waterMat.envMapIntensity = 0.7 + 0.6 * n;
    waterMat.emissiveIntensity = 0.25 + 0.55 * n;
    // rune pulse (slow breathing + faster shimmer)
    const rp = 0.82 + 0.18 * Math.sin(t * 1.35) + 0.06 * Math.sin(t * 3.7 + 0.6);
    mats.rune.emissiveIntensity = (0.75 + 1.55 * n) * rp + 0.35;
    // crystal spin & bob & glow
    crystalG.rotation.y = t * 0.55;
    crystalG.position.y = 4.98 + 0.09 * Math.sin(t * 1.25);
    crystalMat.emissiveIntensity = (1.3 + 1.5 * n) * (0.82 + 0.18 * Math.sin(t * 2.7));
    runeLight.intensity = 24 * (0.45 + 0.55 * n) * (0.86 + 0.14 * Math.sin(t * 1.7));
    waterLight.intensity = 6 * (0.4 + 0.6 * n) * (0.85 + 0.15 * Math.sin(t * 3.1));
    // floating rune rings
    for (let i = 0; i < runeRings.length; i++) {
      const r = runeRings[i];
      r.mesh.rotation.z += r.dir * (dt || 0.016) * 0.35;
      r.mesh.position.y = r.y + Math.sin(t * 0.9 + i * 1.7) * r.amp;
      r.mesh.scale.setScalar(1 + 0.035 * Math.sin(t * 1.6 + i * 2.1));
    }
    runeRingMat.opacity = (0.35 + 0.5 * n) * (0.75 + 0.25 * Math.sin(t * 2.1));
    // orbiting rune stones
    for (let i = 0; i < orbitStones.length; i++) {
      const s = orbitStones[i];
      const a = s.a + t * s.sp;
      s.mesh.position.set(Math.cos(a) * s.r, s.y + Math.sin(t * 1.4 + i * 1.1) * 0.08, Math.sin(a) * s.r);
      s.mesh.rotation.y = a * 1.5 + t * 0.8; s.mesh.rotation.x = t * 0.5 + i;
    }
    // splashes + ripples
    for (let i = 0; i < splashes.length; i++) {
      const s = splashes[i];
      const ph = (t * 1.25 + s.off) % 1;
      const sc = 0.86 + 0.20 * Math.sin(t * 9 + i * 1.7);
      s.spr.scale.set(0.42 * sc, 0.30 * sc, 1);
      s.spr.material.opacity = (0.28 + 0.22 * n) * (0.7 + 0.3 * Math.sin(t * 11 + i));
      s.ripple.scale.setScalar(0.8 + ph * 3.0);
      s.ripple.material.opacity = (1 - ph) * (0.2 + 0.45 * n);
    }
    // v4.3 — 웅덩이 그림 텍스처는 밤 톤에 맞춰 약간 가라앉고(낮 0.82 → 밤 1.0), 글린트는 느리게 반짝인다
    for (let i = 0; i < puddleArtMats.length; i++) puddleArtMats[i].color.setScalar(0.82 + 0.18 * n);
    glintMat.opacity = 0.26 + 0.26 * n + 0.08 * Math.sin(t * 1.35);
    // 성벽 안개 — 물안개 3겹은 좌우로 느리게 흘러가고(가장자리 페이드 유지를 위해 메시 이동), 지면 안개도 미세하게 떠다닌다
    for (let i = 0; i < fogLayers.length; i++) {
      const f = fogLayers[i];
      f.mat.opacity = f.baseOp * (0.52 + 0.62 * n) * (0.9 + 0.1 * Math.sin(t * 0.6 + f.ph));
      if (f.kind === 'bank') {
        f.mesh.position.x = f.baseX + Math.sin(t * 0.055 + f.ph) * 0.9 * Math.sign(f.speed || 1);
        f.mesh.position.y = f.y + Math.sin(t * 0.09 + f.ph * 1.3) * 0.08;
      } else {
        f.mesh.position.x = f.baseX + Math.sin(t * 0.045 + f.ph) * 0.8;
      }
    }
    for (let i = 0; i < fogPuffs.length; i++) {
      const p = fogPuffs[i];
      p.spr.position.x = p.x + Math.sin(t * 0.11 + p.ph) * 1.1;
      p.spr.position.z = p.z + Math.cos(t * 0.09 + p.ph * 1.4) * 1.1;
      p.spr.material.opacity = p.baseOp * (0.35 + 0.85 * n) * (0.75 + 0.25 * Math.sin(t * 0.5 + p.ph));
    }
    // embers
    embers.state.night = 0.35 + 0.65 * n;
    embers.update(t, dt);
    // rune waypoint (cyan) animation
    if (wpAnim.glyph) {
      const wp = 0.84 + 0.16 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 4.3);
      wpAnim.glyph.rotation.z += (dt || 0.016) * 0.28;
      wpAnim.ringMat.opacity = (0.30 + 0.58 * n) * wp;
      wpAnim.thin.scale.setScalar(1 + 0.035 * Math.sin(t * 1.25));
      wpAnim.thinMat.opacity = (0.25 + 0.45 * n) * (0.7 + 0.3 * Math.sin(t * 2.2));
      wpAnim.beam.scale.set(1 + 0.05 * Math.sin(t * 1.1), 1 + 0.04 * Math.sin(t * 0.9 + 1), 1 + 0.05 * Math.sin(t * 1.1));
      wpAnim.beam.rotation.y = t * 0.3;
      wpAnim.beamMat.opacity = (0.07 + 0.17 * n) * (0.8 + 0.2 * Math.sin(t * 1.9));
      wpAnim.light.intensity = 15 * (0.35 + 0.65 * n) * (0.85 + 0.15 * Math.sin(t * 2.0));
    }
    // tent campfire + lantern animation
    if (campAnim.light) {
      const flc = 0.8 + 0.13 * Math.sin(t * 8.5 + 1.1) + 0.07 * Math.sin(t * 14.1) + 0.05 * Math.sin(t * 4.6 + 0.3);
      campAnim.light.intensity = 20 * flc * (0.42 + 0.58 * n);
      if (campAnim.coalMat) campAnim.coalMat.emissiveIntensity = (1.4 + 0.9 * flc) * (0.55 + 0.45 * n);
      for (let i = 0; i < campAnim.flames.length; i++) {
        const f = campAnim.flames[i], d = f.def;
        const w = 1 + 0.10 * Math.sin(t * d.sp + f.phase) + 0.05 * Math.sin(t * d.sp * 2.2);
        const h = 1 + 0.17 * Math.sin(t * d.sp * 0.82 + f.phase * 1.3) + 0.07 * Math.sin(t * d.sp * 1.9);
        f.grp.scale.set(w, h, w); f.grp.rotation.y = 0.3 * Math.sin(t * 1.25 + f.phase); f.grp.position.x = d.x + 0.03 * Math.sin(t * d.sp * 0.5 + f.phase);
      }
      campAnim.glow.scale.set(2.15 + 0.35 * flc, 2.15 + 0.35 * flc, 1);
      campAnim.glow.material.opacity = (0.44 + 0.26 * flc) * (0.5 + 0.5 * n);
      const fl2 = 0.86 + 0.1 * Math.sin(t * 9.7 + 0.5) + 0.05 * Math.sin(t * 15.3);
      if (campAnim.lanternGlass) campAnim.lanternGlass.emissiveIntensity = (0.5 + 1.5 * n) * (0.8 + 0.2 * fl2);
      if (campAnim.lanternGlow) { campAnim.lanternGlow.scale.set(0.8 + 0.15 * fl2, 0.8 + 0.15 * fl2, 1); campAnim.lanternGlow.material.opacity = (0.35 + 0.28 * fl2) * (0.5 + 0.5 * n); }
    }
  }
  update(0, 1 / 60);

  const handle = {
    group, name: 'plaza_v4', spec: PLAZA_SPEC,
    stats: triStats(group),
    counts: { tiles: tileCount, embers: EMBER_COUNT, fogLayers: fogLayers.length, fogPuffs: fogPuffs.length, streams: 4, runeRings: runeRings.length, waypoint: 1, campfire: 1, puddles: 16, puddleGlints: 16 },
    lights: [
      { light: runeLight, base: runeLight.intensity, kind: 'rune' },
      { light: waterLight, base: waterLight.intensity, kind: 'water' },
      { light: wpAnim.light, base: wpAnim.light.intensity, kind: 'waypoint' },
      { light: campAnim.light, base: campAnim.light.intensity, kind: 'campfire' }
    ],
    parts: { floor: floorG, fountain: fountainG, pool: poolMesh, crystal: crystalG, fog: fogG, fogLayers: fogLayers.map(function (f) { return f.mesh; }), embers: embers.points, runeRings: runeRings.map(function (r) { return r.mesh; }), orbitStones: orbitStones.map(function (s) { return s.mesh; }), waypoint: waypointG, camp: campG },
    update: function (t, dt) { update(t, dt); },
    setNight: function (v) { state.night = clamp(v, 0, 1); },
    setLightsVisible: function (v) { runeLight.visible = !!v; waterLight.visible = !!v; wpAnim.light.visible = !!v; campAnim.light.visible = !!v; },
    dispose: function () { disposeObject(group); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

/* ═══════════════════════════════════════════════════════════════
   v4.3 — 초코 여신 성소(신전): 2단 대리석 원형 단상 + 뒤쪽 반원 석조 기둥 4 + 아치 상인방 + 양옆 황금 화로 2
   · 단순 Box/Cyl/Lathe 조합 + 공유 재질(getTownMaterial) — 포인트라이트 없이 emissive·스프라이트로만 발광(프레임 부담 최소)
   · 배치 원칙: 카메라가 남동(방위 ≈43°) 고정 쿼터뷰 → 기둥은 카메라 반대쪽(뒤 223°) 반원 아치에만 세워 앞 시야를 가리지 않는다.
   ═══════════════════════════════════════════════════════════════ */
export const SHRINE_SPEC = Object.freeze({
  id: 'goddess_shrine_v43', title: '초코 여신 성소 v4.3',
  parts: ['2단 대리석 팔각 단상(반지름 3.55 / 2.80 · 높이 0.40)', '뒤쪽 반원 석조 기둥 4(반지름 2.36 · 높이 2.74)', '기둥 위 석조 아치 상인방 + 정수리 룬 원판',
    '양옆 황금 화로 2(불꽃 카드 · 글로우 스프라이트, 포인트라이트 0)', '단상 룬 인레이 링 2겹'],
  daisRadius: 3.55, daisTop: 0.40, columns: 4, braziers: 2, lights: 0
});

export function createGoddessShrine(opts = {}) {
  const group = new THREE.Group(); group.name = 'place_goddess_shrine_v43'; group.userData.assetId = 'goddess_shrine_v43';
  // 공유 PBR 캐시(getTownMaterial) — 성소 전용 대리석/석재 톤만 이름을 달리해 재사용
  const mA = getTownMaterial('ashlar', { name: 'shrineMarble', env: 0.48, ns: 1.05, color: 0xf3efe6 });
  const mA2 = getTownMaterial('ashlar', { name: 'shrineMarbleCool', env: 0.42, ns: 1.0, color: 0xd2d6df });
  const mDark = getTownMaterial('ashlar', { name: 'shrineDark', env: 0.26, ns: 1.1, color: 0x8b8f9e });
  const mBrass = getTownMaterial('brass', { name: 'shrineBrass', env: 1.2, ns: 1.0 });
  const mIron = getTownMaterial('iron', { name: 'shrineIron', env: 0.8, ns: 1.1 });
  const mRune = getTownMaterial('rune', { name: 'shrineRune', env: 0.5, emissiveBoost: 1.75 });
  const mCoal = new THREE.MeshStandardMaterial({ name: 'shrineCoal', color: 0x2a1206, emissive: 0xff5a12, emissiveIntensity: 2.1, roughness: 0.9, metalness: 0.05 });
  mCoal.userData.ownMaterial = true;
  const mats = { mA, mA2, mDark, mBrass, mIron, mRune, mCoal };
  const DAIS = 0.40;
  const pa = new PartAssembler(mats);

  /* ① 2단 대리석 팔각 단상 (반지름 3.55 / 2.80 · 높이 0.40) */
  pa.add('mDark', place(G_cyl(3.78, 3.82, 0.07, 24, { tile: 1.6 }), 0, 0.035, 0), '성소 단상 기초 띠');
  pa.add('mA2', place(G_cyl(3.48, 3.66, 0.20, 24, { tile: 1.6 }), 0, 0.135, 0), '성소 단상 1단(대리석)');
  pa.add('mA', place(G_cyl(2.74, 2.92, 0.20, 24, { tile: 1.5 }), 0, 0.30, 0), '성소 단상 2단(대리석)');
  pa.add('mA2', place(G_cyl(2.46, 2.46, 0.02, 24, { tile: 1.5 }), 0, 0.405, 0), '성소 상판');
  pa.add('mBrass', place(G_torus(3.54, 0.030, 6, 64), 0, 0.238, 0, Math.PI / 2), '1단 황동 테두리');
  pa.add('mBrass', place(G_torus(2.78, 0.026, 6, 56), 0, 0.404, 0, Math.PI / 2), '2단 황동 테두리');
  // 룬 인레이 링 2겹(상판, polar 매핑)
  {
    const ring = new THREE.RingGeometry(1.42, 2.02, 64, 1);
    polarBandUV(ring, 1.42, 2.02, 8, 0.28, 0.44);
    ring.rotateX(-Math.PI / 2); ring.translate(0, 0.417, 0);
    pa.add('mRune', ring, '성소 룬 인레이 링');
    const ring2 = new THREE.RingGeometry(2.16, 2.30, 64, 1);
    polarBandUV(ring2, 2.16, 2.30, 8, 0.56, 0.14);
    ring2.rotateX(-Math.PI / 2); ring2.translate(0, 0.417, 0);
    pa.add('mRune', ring2, '성소 외곽 룬 링');
  }

  /* ② 뒤쪽 반원 석조 기둥 4 + 아치 상인방 (카메라 반대 방향 BACK_AZ=223° 중심 ±24°·±70°) */
  const BACK_AZ = 223 * Math.PI / 180;
  const COL_R = 2.36, COL_H = 2.74, COL_TOP = DAIS + COL_H;
  const colAngles = [-70, -24, 24, 70].map(function (d) { return BACK_AZ + d * Math.PI / 180; });
  for (let i = 0; i < colAngles.length; i++) {
    const a = colAngles[i], cx = Math.sin(a) * COL_R, cz = Math.cos(a) * COL_R;
    pa.add('mDark', place(G_box(0.48, 0.16, 0.48, { tile: 0.8 }), cx, DAIS + 0.08, cz, 0, a, 0), '기둥 주춧돌');
    pa.add('mA', place(G_cyl(0.175, 0.215, COL_H, 10, { tile: 1.2, keepRes: true }), cx, DAIS + COL_H / 2 + 0.08, cz, 0, a, 0), '성소 기둥 몸통');
    pa.add('mBrass', place(G_torus(0.20, 0.022, 6, 18), cx, DAIS + 0.26, cz, Math.PI / 2), '기둥 밑 황동 띠');
    pa.add('mA2', place(G_box(0.44, 0.16, 0.44, { tile: 0.8 }), cx, DAIS + COL_H + 0.10, cz, 0, a, 0), '기둥 머리 대좌');
    pa.add('mDark', place(G_box(0.54, 0.09, 0.54, { tile: 0.8 }), cx, DAIS + COL_H + 0.21, cz, 0, a, 0), '기둥 머리 상판');
  }
  {
    // 아치 상인방 — 기둥 4개를 잇는 반원 곡선 빔(튜브 1개) + 아래 띠 + 정수리 룬 원판·보석
    const pts = [];
    const a0 = BACK_AZ - 84 * Math.PI / 180, a1 = BACK_AZ + 84 * Math.PI / 180;
    for (let i = 0; i <= 16; i++) { const a = lerp(a0, a1, i / 16); pts.push([Math.sin(a) * COL_R, COL_TOP + 0.42, Math.cos(a) * COL_R]); }
    pa.add('mA', G_tube(pts, 0.105, { closed: false, seg: 26, rad: 6, uTile: 10, vTile: 1 }), '성소 아치 상인방');
    const pts2 = pts.map(function (p) { return [p[0] * 1.03, p[1] - 0.25, p[2] * 1.03]; });
    pa.add('mDark', G_tube(pts2, 0.055, { closed: false, seg: 22, rad: 5, uTile: 8, vTile: 0.6 }), '성소 아치 아래 띠');
    const ex = Math.sin(BACK_AZ) * COL_R, ez = Math.cos(BACK_AZ) * COL_R;
    pa.add('mBrass', place(G_ico(0.17, 0), ex, COL_TOP + 0.68, ez, 0, 0, 0, 0.85, 1.35, 0.5), '성소 아치 정수리 보석');
    pa.add('mRune', place(G_cyl(0.21, 0.21, 0.05, 16), ex, COL_TOP + 0.60, ez, 0, BACK_AZ, 0), '성소 아치 정수리 룬 원판');
  }
  pa.build(group, { prefix: 'Shrine', castShadow: false, receiveShadow: false });

  /* ③ 양옆 황금 화로 2 — 공유 재질 + 불꽃 카드/글로우 스프라이트(포인트라이트 0) */
  const BR = 1.84, toCamX = 0.683, toCamZ = 0.731, rightX = 0.731, rightZ = -0.683;
  const brazierPos = [
    { x: rightX * BR + toCamX * 0.70, z: rightZ * BR + toCamZ * 0.70 },
    { x: -rightX * BR + toCamX * 0.70, z: -rightZ * BR + toCamZ * 0.70 }
  ];
  const ba = new PartAssembler(mats);
  const rng = rng32(0x5a1e);
  const coalGeos = [];
  for (let bi = 0; bi < brazierPos.length; bi++) {
    const bp = brazierPos[bi];
    ba.add('mDark', place(G_cyl(0.21, 0.29, 0.10, 8, { tile: 0.5 }), bp.x, DAIS + 0.05, bp.z), '화로 받침');
    ba.add('mBrass', place(G_cyl(0.075, 0.115, 0.78, 8, { tile: 0.5 }), bp.x, DAIS + 0.49, bp.z), '화로 기둥');
    ba.add('mBrass', place(G_lathe([[0.10, 0.0], [0.29, 0.06], [0.36, 0.20], [0.335, 0.26]], 10, { tile: 0.4 }), bp.x, DAIS + 0.86, bp.z), '화로 황금 바리');
    ba.add('mBrass', place(G_torus(0.345, 0.022, 5, 16), bp.x, DAIS + 1.115, bp.z, Math.PI / 2), '화로 테두리');
    ba.add('mIron', place(G_cyl(0.25, 0.25, 0.04, 10, { tile: 0.4 }), bp.x, DAIS + 1.10, bp.z), '화로 숯 받침');
    for (let i = 0; i < 9; i++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.17;
      const g = G_ico(0.045 + rng() * 0.03, 1); g.scale(1.2, 0.72, 1.1);
      place(g, bp.x + Math.cos(a) * rr, DAIS + 1.13 + (1 - rr / 0.2) * 0.06, bp.z + Math.sin(a) * rr, rng() * 3, rng() * 3, rng() * 3);
      coalGeos.push(g);
    }
  }
  ba.add('mCoal', mergeGeos(coalGeos), '화로 숯');
  ba.build(group, { prefix: 'ShrineBrazier', castShadow: false, receiveShadow: false });

  // 불꽃 카드(브레이저당 2장 × 3교차) + 글로우 스프라이트 — 화로 불빛은 포인트라이트 없이 emissive·additive 로
  const flameTex = ownedCanvasTexture(flameCardCanvas(), true);
  const glowTex = ownedCanvasTexture(radialGlowCanvas(128), true);
  const flameMatA = new THREE.MeshBasicMaterial({ name: 'shrine_flame_a', map: flameTex, color: 0xffc070, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const flameMatB = new THREE.MeshBasicMaterial({ name: 'shrine_flame_b', map: flameTex, color: 0xff8a34, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  flameMatA.userData.ownMaterial = true; flameMatB.userData.ownMaterial = true;
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffa850, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const flames = [], glows = [];
  for (let bi = 0; bi < brazierPos.length; bi++) {
    const bp = brazierPos[bi];
    const fg = new THREE.Group(); fg.position.set(bp.x, DAIS + 1.14, bp.z); fg.name = 'ShrineFlame_' + bi; group.add(fg);
    for (let k = 0; k < 2; k++) {
      const def = k === 0 ? { w: 0.62, h: 0.98, mat: flameMatA } : { w: 0.40, h: 0.66, mat: flameMatB, ox: 0.10 * (bi ? -1 : 1) };
      for (let a = 0; a < 3; a++) {
        const geo = new THREE.PlaneGeometry(def.w, def.h, 1, 2); geo.translate(0, def.h / 2, 0);
        const m = new THREE.Mesh(geo, def.mat); m.rotation.y = a * Math.PI / 3; m.position.x = def.ox || 0; fg.add(m);
      }
    }
    flames.push({ grp: fg, ph: bi * 2.1 + 0.4 });
    const sp = new THREE.Sprite(glowMat); sp.position.set(bp.x, DAIS + 1.55, bp.z); sp.scale.set(2.2, 2.2, 1); sp.renderOrder = 9; sp.name = 'ShrineGlow_' + bi; group.add(sp);
    glows.push({ spr: sp, ph: bi * 1.3 });
  }

  /* ── animation & night ── */
  const state = { night: 1 };
  function update(t, dt) {
    const n = state.night;
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const w = 1 + 0.09 * Math.sin(t * 7.3 + f.ph) + 0.05 * Math.sin(t * 12.1 + f.ph * 2);
      const h = 1 + 0.16 * Math.sin(t * 6.1 + f.ph * 1.3) + 0.07 * Math.sin(t * 13.7 + f.ph);
      f.grp.scale.set(w, h, w);
      f.grp.rotation.y += (dt || 0.016) * 0.35;
    }
    for (let i = 0; i < glows.length; i++) {
      const g = glows[i];
      const fl = 0.86 + 0.12 * Math.sin(t * 8.2 + g.ph) + 0.06 * Math.sin(t * 14.3 + g.ph);
      g.spr.scale.set(2.0 + 0.3 * fl, 2.0 + 0.3 * fl, 1);
      g.spr.material.opacity = (0.28 + 0.22 * fl) * (0.55 + 0.45 * n);
    }
    mCoal.emissiveIntensity = (1.4 + 0.9 * (0.8 + 0.15 * Math.sin(t * 8.8))) * (0.55 + 0.45 * n);
    mRune.emissiveIntensity = (0.75 + 1.5 * n) * (0.82 + 0.18 * Math.sin(t * 1.35)) + 0.35;
    flameMatA.opacity = 0.80 + 0.14 * Math.sin(t * 9.1 + 0.3);
  }
  update(0, 1 / 60);

  const handle = {
    group, name: 'goddess_shrine_v43', spec: SHRINE_SPEC, stats: triStats(group), daisTop: DAIS,
    counts: { columns: 4, braziers: 2, lights: 0 },
    update: function (t, dt) { update(t, dt); },
    setNight: function (v) { state.night = clamp(v, 0, 1); },
    dispose: function () { disposeObject(group); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

/* ═══════════════════════════════════════════════════════════════
   주변 경관 — 외곽 소나무 숲 + 산맥 실루엣 (Wartales-style outer pine/mountain tone)
   createOuterScenery(): group 반환 (정적 지오, update 불필요)
   ═══════════════════════════════════════════════════════════════ */
export const OUTER_SCENERY_SPEC = Object.freeze({
  id: 'outer_scenery_v4', title: '외곽 소나무·산악 톤',
  parts: ['외곽 소나무 숲 (26그루 · 원추 잎층 3단)', '원경 산맥 2겹 실루엣 + 좌우 산등성이']
});

export function createOuterScenery(opts = {}) {
  const group = new THREE.Group(); group.name = 'place_outer_scenery_v4'; group.userData.assetId = 'outer_scenery_v4';
  const mats = {
    trunk: new THREE.MeshStandardMaterial({ name: 'pine_trunk', color: 0x2b2119, roughness: 0.92, metalness: 0.0 }),
    pineA: new THREE.MeshStandardMaterial({ name: 'pine_dark', color: 0x172f2b, roughness: 0.92, metalness: 0.0 }),
    pineB: new THREE.MeshStandardMaterial({ name: 'pine_mid', color: 0x21453c, roughness: 0.9, metalness: 0.0 }),
    rock: new THREE.MeshStandardMaterial({ name: 'scenery_rock', color: 0x1a2230, roughness: 0.95, metalness: 0.0 })
  };
  for (const k in mats) mats[k].userData.ownMaterial = true;
  const pa = new PartAssembler(mats);
  // ── pine trees: trunk + 3–4 stacked cones ──
  const rng = rng32(0x912e5);
  function addPine(x, z, s, h) {
    const y0 = -0.30;
    pa.add('trunk', place(G_cyl(0.10 * s, 0.17 * s, 0.9 * h * 0.28, 7, { tile: 0.6 }), x, y0 + 0.9 * h * 0.14, z), '소나무 줄기');
    const layers = 4;
    for (let l = 0; l < layers; l++) {
      const f = l / (layers - 1);
      const rad = lerp(0.95, 0.30, f) * s;
      const ch = lerp(1.25, 0.85, f) * h * 0.36;
      const cy = y0 + h * (0.20 + 0.58 * f) + ch * 0.5;
      const cone = new THREE.ConeGeometry(rad, ch, 7, 1, false);
      cone.rotateY(l * 0.45 + rng() * 0.5); cone.translate(x, cy, z);
      pa.add(l % 2 ? 'pineB' : 'pineA', cone, '소나무 잎층');
    }
  }
  // arc from right side → back → left side (front-right camera sector kept clear)
  const innerR = opts.innerRadius === undefined ? 10.4 : opts.innerRadius;
  const spreadR = opts.spread === undefined ? 5.2 : opts.spread;
  const farR = opts.farInner === undefined ? 17 : opts.farInner;
  const farSpreadR = opts.farSpread === undefined ? 5 : opts.farSpread;
  const nearCount = opts.count === undefined ? 26 : opts.count;
  const farCount = opts.farCount === undefined ? 10 : opts.farCount;
  for (let k = 0; k < nearCount; k++) {
    const a = 1.45 + (k / Math.max(1, nearCount - 1)) * 4.15 + (rng() - 0.5) * 0.06;
    const rr = innerR + rng() * spreadR + (k % 3 === 0 ? 2.2 : 0);
    const x = Math.sin(a) * rr, z = Math.cos(a) * rr;
    addPine(x, z, 0.78 + rng() * 0.5, 4.3 + rng() * 2.6);
  }
  // a few far smaller pines filling the back horizon
  for (let k = 0; k < farCount; k++) {
    const a = 1.9 + (k / Math.max(1, farCount - 1)) * 3.3 + (rng() - 0.5) * 0.08;
    const rr = farR + rng() * farSpreadR;
    addPine(Math.sin(a) * rr, Math.cos(a) * rr, 0.9 + rng() * 0.5, 5.2 + rng() * 2.4);
  }
  pa.build(group, { prefix: 'Scenery' });

  // ── mountain ridge silhouettes (jagged triangle strips) ──
  function ridge(width, segs, peakMin, peakMax, seed, color, yBase) {
    const r = rng32(seed);
    const pos = [], idx = [];
    const ys = [];
    for (let i = 0; i <= segs; i++) {
      const f = i / segs, env = 0.45 + 0.55 * Math.sin(f * Math.PI);
      const peak = peakMin + (peakMax - peakMin) * (0.5 + 0.5 * Math.sin(i * 1.7 + seed)) * (0.55 + 0.45 * r());
      ys.push(Math.max(0.5, peak * env + (r() - 0.5) * peakMax * 0.22));
    }
    for (let i = 0; i <= segs; i++) {
      const x = -width / 2 + width * (i / segs);
      pos.push(x, yBase, 0); pos.push(x, yBase + ys[i], 0);
      if (i < segs) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshBasicMaterial({ color: color, side: THREE.DoubleSide, fog: true, toneMapped: false });
    m.userData.ownMaterial = true;
    const mesh = new THREE.Mesh(g, m); mesh.name = 'Scenery_MountainRidge'; mesh.frustumCulled = false;
    return mesh;
  }
  const mountains = [];
  { const r1 = ridge(240, 54, 5, 15, 111, 0x3b5270, -1.0); r1.position.set(-6, 0, -78); group.add(r1); mountains.push(r1); }
  { const r2 = ridge(190, 46, 4, 10, 222, 0x2c4258, -1.0); r2.position.set(10, 0, -56); group.add(r2); mountains.push(r2); }
  { const r3 = ridge(170, 36, 4, 11, 333, 0x31475f, -1.0); r3.rotation.y = Math.PI / 2.15; r3.position.set(58, 0, -20); group.add(r3); mountains.push(r3); }
  { const r4 = ridge(170, 36, 4, 12, 444, 0x31475f, -1.0); r4.rotation.y = -Math.PI / 2.15; r4.position.set(-58, 0, -20); group.add(r4); mountains.push(r4); }
  { const r5 = ridge(240, 40, 4, 11, 555, 0x2c4258, -1.0); r5.rotation.y = Math.PI; r5.position.set(0, 0, 60); group.add(r5); mountains.push(r5); }

  const stats = triStats(group);
  const handle = {
    group, name: 'outer_scenery_v4', spec: OUTER_SCENERY_SPEC, stats,
    trees: 36, ridges: mountains, update: function () {}, setNight: function () {}, dispose: function () { disposeObject(group); }
  };
  handle.ready = Promise.resolve(handle);
  return handle;
}

export default { createPlaza, PLAZA_SPEC, createGoddessShrine, SHRINE_SPEC, createOuterScenery, OUTER_SCENERY_SPEC };
