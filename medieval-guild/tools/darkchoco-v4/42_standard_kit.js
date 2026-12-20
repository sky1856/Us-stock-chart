/* 다크초코 3D 엔진 v4.3 — STANDARD KIT (48m? no: 4m 성벽 블록 · 고딕 아치 성문 · 횃불 화로 · 이끼 낀 바위 · 소나무 · 풀덤불/잡초)
   100% procedural geometry + STD material codes (WET_COBBLE · ANCIENT_STONE · PINE_WOOD · RUNE_GLOW · MOSS · DARK_IRON · GOLD_TRIM)
   · world-Y moss / wetness gradient is applied in the shared patchORM shader (uMossY0/Y1/Amt/Wet/Color)
   · grass / weed clusters are instanced cross-cards with vertex wind sway (KIT.wind uniforms) */
'use strict';

const KIT = window.__KIT = {
  built: false,
  wind: { t: { value: 0 }, amp: { value: 1.0 } },
  ITEMS: [
    { id: 'wall', kr: '4m 성벽 블록', en: 'CASTLE WALL 4M', desc: '아셜러 4m × 3.2m · 흉벽 5 · 화살구멍 · 하단 이끼·습기 그라데이션' },
    { id: 'gate', kr: '고딕 아치 성문', en: 'GOTHIC ARCH GATE', desc: '첨두 아치 · 룬 키스톤 · 흑철 내림쇠 · 핀나클 · 하단 이끼' },
    { id: 'brazier', kr: '횃불 화로', en: 'TORCH BRAZIER', desc: '삼각 철제 스탠드 · 황금 테 · 숯불 · 화염 발광' },
    { id: 'rock', kr: '이끼 낀 바위', en: 'MOSSY ROCK', desc: '3D 노이즈 변위 · 상단 이끼 셸 · 하단 이끼/습기(0~0.9m)' },
    { id: 'pine', kr: '소나무', en: 'PINE TREE', desc: '뒤틀린 수간 · 겹친 소나무 잎층 · 뿌리 · 하단 이끼' },
    { id: 'grass', kr: '풀덤불 · 잡초', en: 'GRASS CLUSTERS', desc: '인스턴싱 132 × 크로스 카드 · 알파 블레이드 · 바람 흔들림' }
  ]
};

/* ─────────── tiny 3D value noise (deterministic, used by rock / pine pads) ─────────── */
function _k3hash(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function _k3noise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  function h(a, b, c) { return _k3hash(ix + a, iy + b, iz + c); }
  const x00 = lerp(h(0, 0, 0), h(1, 0, 0), ux), x10 = lerp(h(0, 1, 0), h(1, 1, 0), ux);
  const x01 = lerp(h(0, 0, 1), h(1, 0, 1), ux), x11 = lerp(h(0, 1, 1), h(1, 1, 1), ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz);
}
function _k3fbm(x, y, z, oct) {
  let a = 0, amp = 0.5, f = 1, norm = 0;
  oct = oct || 4;
  for (let o = 0; o < oct; o++) { a += amp * _k3noise(x * f, y * f, z * f); norm += amp; f *= 2.03; amp *= 0.5; }
  return a / norm;
}

/* ─────────── grass blade alpha texture (cross-card) ─────────── */
function KIT_makeGrassTexture() {
  const S = 256;
  const c = mkCanvas(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  const rnd = rng32(90210);
  x.lineCap = 'round';
  /* a few dry twigs first (behind blades) */
  for (let i = 0; i < 6; i++) {
    const bx = S * (0.2 + 0.6 * rnd()), h = S * (0.5 + 0.42 * rnd()), bend = (rnd() - 0.5) * S * 0.45;
    x.strokeStyle = 'rgba(88,74,46,0.9)'; x.lineWidth = 2.2;
    x.beginPath(); x.moveTo(bx, S); x.quadraticCurveTo(bx + bend * 0.2, S - h * 0.5, bx + bend, S - h); x.stroke();
  }
  for (let i = 0; i < 38; i++) {
    const baseX = S * (0.14 + 0.72 * rnd());
    const h = S * (0.38 + 0.56 * rnd());
    const bend = (rnd() - 0.5) * S * 0.42;
    const w = 2.2 + rnd() * 3.4;
    const col = mix3([22, 44, 18], [66, 104, 44], rnd());
    const tip = mix3(col, [116, 146, 68], 0.38 + 0.30 * rnd());
    const g = x.createLinearGradient(baseX, S, baseX + bend, S - h);
    g.addColorStop(0, 'rgb(' + (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0) + ')');
    g.addColorStop(0.68, 'rgb(' + (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0) + ')');
    g.addColorStop(1, 'rgb(' + (tip[0] | 0) + ',' + (tip[1] | 0) + ',' + (tip[2] | 0) + ')');
    x.strokeStyle = g;
    x.beginPath(); x.moveTo(baseX, S);
    x.quadraticCurveTo(baseX + bend * 0.22, S - h * 0.55, baseX + bend, S - h);
    x.lineWidth = w; x.stroke();
    if (rnd() < 0.24) {
      x.fillStyle = 'rgb(' + (tip[0] | 0) + ',' + (tip[1] | 0) + ',' + (tip[2] | 0) + ')';
      x.beginPath(); x.ellipse(baseX + bend, S - h, w * 0.72, w * 1.9, Math.atan2(bend, h), 0, TAU); x.fill();
    }
  }
  const tx = new THREE.CanvasTexture(c);
  tx.encoding = THREE.sRGBEncoding;
  tx.anisotropy = 4;
  tx.needsUpdate = true;
  return tx;
}

/* ─────────── grass cluster geometry: 3 crossed cards (star tuft) ─────────── */
function KIT_makeGrassClusterGeo() {
  const cards = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(1.05, 0.74, 1, 3);
    g.translate(0, 0.37, 0);
    g.rotateY(k * Math.PI / 3 + 0.22);
    cards.push(g);
  }
  return mergeGeos(cards);
}

KIT.build = function (ctx) {
  const pbr = ctx.pbr;
  const M = {};
  function mk(key, tex, opt, code, mult, moss) {
    const mat = pbr(tex, Object.assign({ name: key }, opt || {}));
    mat.userData.key = key;
    if (code && STD) {
      STD.bind('KIT.' + key, mat, code, mult);
      if (moss) {
        /* own shader profile keyed by code + gradient params (materials with identical params share ONE program) */
        const pkey = 'kit:' + code + ':' + moss.slice(0, 4).join(',');
        const U = STD.profileU[pkey] || STD.cloneProfile('std:' + code, pkey);
        mat.userData.U = U; mat.userData._profileKey = pkey; mat.needsUpdate = true;
        U.uMossY0.value = moss[0]; U.uMossY1.value = moss[1]; U.uMossAmt.value = moss[2]; U.uMossWet.value = moss[3];
        if (moss[4]) U.uMossColor.value.setRGB(moss[4][0], moss[4][1], moss[4][2]);
      }
    }
    M[key] = mat;
    return mat;
  }
  /* standard kit materials — all bound to the global STD material codes */
  mk('cobble', 'wetCobble', { env: 0.72, ns: 1.35 }, 'WET_COBBLE', undefined, [-0.05, 0.68, 0.80, 1.00]);
  mk('stone', 'ancientStone', { env: 0.46, ns: 1.28 }, 'ANCIENT_STONE', undefined, [-0.05, 1.18, 1.45, 0.85]);
  mk('stoneDark', 'ancientStone', { env: 0.42, ns: 1.30 }, 'ANCIENT_STONE', 0x8a8f9a, [-0.05, 1.18, 1.45, 0.85]);
  mk('stoneDeep', 'ancientStone', { env: 0.36, ns: 1.30 }, 'ANCIENT_STONE', 0x5c6068, [-0.05, 1.18, 1.45, 0.85]);
  mk('pine', 'pineWood', { env: 0.18, ns: 1.18 }, 'PINE_WOOD', undefined, [-0.05, 0.85, 0.80, 0.45]);
  mk('pineDark', 'pineWood', { env: 0.15, ns: 1.20 }, 'PINE_WOOD', 0x9c8a78, [-0.05, 0.85, 0.80, 0.45]);
  mk('moss', 'moss', { env: 0.06, ns: 1.35 }, 'MOSS');
  mk('needle', 'moss', { env: 0.05, ns: 1.35 }, 'MOSS', 0x5f7a48);
  mk('iron', 'steelDark', { env: 0.95, ns: 1.32 }, 'DARK_IRON');
  mk('gold', 'brass', { env: 1.50, ns: 1.00 }, 'GOLD_TRIM');
  mk('rune', 'runeGlow', { env: 0.85, ns: 0.80 }, 'RUNE_GLOW');
  M.rune.emissiveMap = M.rune.map;
  M.rune.emissive = new THREE.Color(STD.codes.RUNE_GLOW.emissive);
  M.rune.emissiveIntensity = STD.codes.RUNE_GLOW.emissiveIntensity;
  M.rune.needsUpdate = true;
  /* plain helper materials */
  M.void = new THREE.MeshStandardMaterial({ name: 'kitVoid', color: 0x08090c, roughness: 0.92, metalness: 0.1, side: THREE.DoubleSide });
  M.coal = new THREE.MeshStandardMaterial({ name: 'kitCoal', color: 0x220f08, emissive: 0xff4a12, emissiveIntensity: 0.85, roughness: 0.92, metalness: 0.0 });
  M.flameOuter = new THREE.MeshBasicMaterial({ name: 'kitFlameOuter', color: 0xf2681c, transparent: true, opacity: 0.82, toneMapped: false, depthWrite: false });
  M.flameCore = new THREE.MeshBasicMaterial({ name: 'kitFlameCore', color: 0xffc45e, toneMapped: false });
  M.flameHalo = new THREE.MeshBasicMaterial({ name: 'kitFlameHalo', color: 0xff8a3d, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, toneMapped: false });
  /* grass cross-card material (alpha-tested, wind sway in vertex shader) */
  const grassTex = KIT_makeGrassTexture();
  M.grass = new THREE.MeshStandardMaterial({ name: 'kitGrassCard', map: grassTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.0, color: 0xc8d2b6 });
  M.grass.onBeforeCompile = function (sh) {
    sh.uniforms.uWindT = KIT.wind.t; sh.uniforms.uWindAmp = KIT.wind.amp;
    sh.vertexShader = 'uniform float uWindT; uniform float uWindAmp;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      'vec3 kitInst = vec3( 0.0 );',
      '#ifdef USE_INSTANCING',
      '  kitInst = instanceMatrix[3].xyz;',
      '#endif',
      'float kW = uv.y * uv.y;',
      'float kPh = uWindT * 2.1 + kitInst.x * 0.85 + kitInst.z * 1.13;',
      'transformed.x += ( sin( kPh ) * 0.55 + sin( kPh * 2.3 + 1.1 ) * 0.18 ) * 0.22 * kW * uWindAmp;',
      'transformed.z += cos( kPh * 0.83 + 0.6 ) * 0.14 * kW * uWindAmp;'
    ].join('\n'));
  };
  M.grass.customProgramCacheKey = function () { return 'kit-grass-wind-v43'; };

  /* geometry bag → one merged mesh per material inside an item group */
  function Parts() {
    const bag = {};
    return {
      add: function (mkKey, geo) { if (!geo) return; (bag[mkKey] = bag[mkKey] || []).push(geo); },
      finish: function (group) {
        for (const key in bag) {
          const list = bag[key];
          if (!list.length) continue;
          const geo = list.length === 1 ? list[0] : mergeGeos(list);
          if (!geo.attributes.normal) geo.computeVertexNormals();
          const mesh = new THREE.Mesh(geo, M[key]);
          mesh.name = 'KITM_' + group.name + '_' + key;
          mesh.castShadow = true; mesh.receiveShadow = true;
          group.add(mesh);
        }
      }
    };
  }

  /* ─────────── 1) 4m CASTLE WALL BLOCK ─────────── */
  function buildWall() {
    const g = new THREE.Group(); g.name = 'KIT_Wall4m';
    const P = Parts();
    const rnd = rng32(4301);
    const W = 4.0, H = 2.35, D = 0.78, BASE = 0.36;
    /* core wall body */
    P.add('stoneDeep', new THREE.BoxGeometry(W - 0.14, H, D - 0.12).translate(0, BASE + H / 2, 0));
    /* plinth course (wider, sits on ground) */
    P.add('stoneDark', place(G_roundBox(W + 0.30, 0.34, D + 0.26, 0.055, { bevel: 0.032, tile: 1.4 }), 0, 0.17, 0));
    /* ashlar block courses — front (+z) and back (-z) faces, running bond */
    for (let side = -1; side <= 1; side += 2) {
      for (let r = 0; r < 4; r++) {
        const bh = (H - 0.06) / 4;
        const y = BASE + bh * (r + 0.5);
        const n = (r % 2) ? 6 : 5;
        const bw = W / n;
        for (let c = 0; c < n; c++) {
          const cx = -W / 2 + bw * (c + 0.5);
          const w2 = bw - 0.045, h2 = bh - 0.045;
          const b = G_roundBox(w2, h2, 0.15, 0.040, { bevel: 0.024, tile: 1.3 });
          b.rotateZ((rnd() - 0.5) * 0.012);
          b.rotateY((rnd() - 0.5) * 0.018);
          b.translate(cx + (rnd() - 0.5) * 0.012, y + (rnd() - 0.5) * 0.010, side * (D / 2 - 0.020 + rnd() * 0.020));
          P.add((rnd() < 0.28 || ((c + r + side) % 5 === 0)) ? 'stoneDark' : 'stone', b);
        }
      }
    }
    /* top coping band */
    P.add('stoneDark', place(G_roundBox(W + 0.14, 0.16, D + 0.16, 0.032, { bevel: 0.022, tile: 1.3 }), 0, BASE + H + 0.08, 0));
    /* merlons ×5 + cap stones */
    const my = BASE + H + 0.16;
    for (let k = 0; k < 5; k++) {
      const x = -1.62 + k * 0.81;
      P.add('stone', place(G_roundBox(0.47, 0.50, D + 0.06, 0.045, { bevel: 0.026, tile: 1.3 }), x, my + 0.25, 0));
      P.add('stoneDark', place(G_roundBox(0.53, 0.075, D + 0.14, 0.024, { bevel: 0.018, tile: 1.3 }), x, my + 0.535, 0));
    }
    /* arrow slit (recessed dark slot + carved stone surround) */
    P.add('void', new THREE.BoxGeometry(0.085, 0.74, 0.04).translate(0.0, 1.62, D / 2 + 0.004));
    P.add('stoneDark', place(G_roundBox(0.28, 0.09, 0.10, 0.025, { bevel: 0.018 }), 0.0, 1.20, D / 2 + 0.035));
    P.add('stoneDark', place(G_roundBox(0.28, 0.09, 0.10, 0.025, { bevel: 0.018 }), 0.0, 2.04, D / 2 + 0.035));
    /* half-round buttress ribs at both ends */
    [-1, 1].forEach(function (s) {
      P.add('stoneDark', place(G_roundBox(0.22, H + 0.05, D + 0.10, 0.05, { bevel: 0.03, tile: 1.3 }), s * (W / 2 + 0.02), BASE + H / 2, 0));
    });
    /* low moss clumps & creeping patches hugging the lower 0.9m (front & back) */
    for (let i = 0; i < 16; i++) {
      const s = i % 2 ? 1 : -1;
      const x = -1.85 + i * 0.25 + (rnd() - 0.5) * 0.2;
      const r = 0.15 + rnd() * 0.19;
      const blob = G_sphere(1, 10, 7);
      blob.scale(r * 1.7, r * 0.52, r * 0.75);
      blob.translate(x, 0.07 + rnd() * 0.22, s * (D / 2 + 0.085 + rnd() * 0.04));
      P.add('moss', blob);
      if (i % 2 === 0) { // creeping moss film climbing the block faces (y 0.35 ~ 1.0)
        const b2 = G_sphere(1, 10, 7); b2.scale(r * (0.9 + rnd() * 0.5), r * (0.9 + rnd() * 1.1), 0.045);
        b2.translate(x + (rnd() - 0.5) * 0.35, 0.36 + rnd() * 0.55, s * (D / 2 + 0.092));
        P.add('moss', b2);
      }
    }
    P.finish(g);
    return g;
  }

  /* ─────────── 2) GOTHIC ARCH GATE ─────────── */
  function buildGate() {
    const g = new THREE.Group(); g.name = 'KIT_GothicGate';
    const P = Parts();
    const rnd = rng32(5303);
    const W = 3.1, H = 3.85, GABLE = 5.0, D = 0.72;
    /* wall panel with pointed-arch hole (extruded shape) */
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2, 0); shape.lineTo(W / 2, 0); shape.lineTo(W / 2, H);
    shape.lineTo(0, GABLE); shape.lineTo(-W / 2, H); shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-0.78, 0);
    hole.lineTo(-0.78, 1.92);
    hole.quadraticCurveTo(-0.78, 2.78, 0, 3.22);
    hole.quadraticCurveTo(0.78, 2.78, 0.78, 1.92);
    hole.lineTo(0.78, 0);
    hole.closePath();
    shape.holes.push(hole);
    const panel = new THREE.ExtrudeGeometry(shape, {
      depth: D, steps: 1, curveSegments: 12, bevelEnabled: true,
      bevelThickness: 0.055, bevelSize: 0.055, bevelSegments: 2
    });
    panel.translate(0, 0, -D / 2);
    scaleUV(panel, 0.42, 0.42, 0.13, 0.27);
    P.add('stone', panel);
    /* arch curve sample points (front & back voussoir rim) */
    function archPts(scaleIn, z) {
      const pts = [];
      const w = 0.78 - scaleIn;
      const spring = 1.92;
      const apex = 3.22 - scaleIn * 1.5;
      const N = 8;
      for (let i = 0; i <= N; i++) { // left: spring → apex (quadratic bezier P0=(-w,spring) P1=(-w, apex-0.42) P2=(0,apex))
        const t = i / N;
        const bx = (1 - t) * (1 - t) * (-w) + 2 * (1 - t) * t * (-w) + t * t * 0;
        const by = (1 - t) * (1 - t) * spring + 2 * (1 - t) * t * (apex - 0.42) + t * t * apex;
        pts.push([bx, by, z]);
      }
      for (let i = N - 1; i >= 0; i--) { // right side mirrored
        const t = i / N;
        const bx = (1 - t) * (1 - t) * w + 2 * (1 - t) * t * w + t * t * 0;
        const by = (1 - t) * (1 - t) * spring + 2 * (1 - t) * t * (apex - 0.42) + t * t * apex;
        pts.push([bx, by, z]);
      }
      return pts;
    }
    /* front / back stone arch rims */
    P.add('stoneDark', G_tube(archPts(0.0, D / 2 + 0.055), 0.085, { seg: 40, rad: 7, uTile: 7, vTile: 1, capStart: true, capEnd: true }));
    P.add('stoneDark', G_tube(archPts(0.0, -D / 2 - 0.055), 0.085, { seg: 40, rad: 7, uTile: 7, vTile: 1, capStart: true, capEnd: true }));
    /* rune glow line just inside the arch rim (front) */
    P.add('rune', G_tube(archPts(0.11, D / 2 + 0.085), 0.020, { seg: 44, rad: 6, uTile: 1, vTile: 1, capStart: true, capEnd: true }));
    /* keystone block + carved rune sigil disc */
    P.add('stone', place(G_roundBox(0.46, 0.54, 0.20, 0.055, { bevel: 0.03, tile: 1.2 }), 0, 3.34, D / 2 + 0.05));
    const sigil = new THREE.CircleGeometry(0.145, 28).translate(0, 3.34, D / 2 + 0.185);
    P.add('rune', sigil);
    /* corner pinnacles on the gable shoulders */
    [-1, 1].forEach(function (s) {
      const pin = G_lathe([[0.075, 0], [0.23, 0.16], [0.27, 0.40], [0.20, 0.64], [0.10, 0.96], [0.012, 1.22]], 12, { uTile: 1.2, vTile: 1.2, capTop: true, capBot: true });
      pin.translate(s * 1.42, H - 0.10, 0);
      P.add('stoneDark', pin);
      P.add('stone', place(G_roundBox(0.36, 0.44, 0.56, 0.04, { bevel: 0.026 }), s * 1.42, H + 0.16, 0));
    });
    /* buttress pillars + base/cap blocks */
    [-1, 1].forEach(function (s) {
      const px = s * (W / 2 + 0.02);
      P.add('stone', place(G_roundBox(0.52, 3.55, D + 0.36, 0.055, { bevel: 0.032, tile: 1.3 }), px, 1.78, 0));
      P.add('stoneDark', place(G_roundBox(0.72, 0.36, D + 0.58, 0.055, { bevel: 0.032, tile: 1.3 }), px, 0.18, 0));
      P.add('stoneDark', place(G_roundBox(0.62, 0.22, D + 0.48, 0.045, { bevel: 0.026, tile: 1.3 }), px, 3.62, 0));
      /* pillar rune sconces (iron frame + rune disc) */
      P.add('iron', place(G_roundBox(0.18, 0.30, 0.08, 0.03, { bevel: 0.02 }), px, 1.74, D / 2 + 0.20));
      P.add('rune', new THREE.CircleGeometry(0.072, 20).translate(px, 1.74, D / 2 + 0.245));
      /* lower stone cracks — thin rim pieces (sharp edges kept) */
      P.add('stoneDeep', place(G_roundBox(0.56, 0.09, D + 0.40, 0.02, { bevel: 0.012 }), px, 1.05, 0));
    });
    /* steps in front */
    P.add('stone', place(G_roundBox(2.6, 0.15, 0.62, 0.04, { bevel: 0.026, tile: 1.3 }), 0, 0.075, D / 2 + 0.42));
    P.add('stoneDark', place(G_roundBox(3.0, 0.14, 0.50, 0.04, { bevel: 0.026, tile: 1.3 }), 0, 0.07 - 0.0, D / 2 + 0.98));
    /* portcullis: 5 vertical iron bars + 3 cross bars + spikes, set inside the arch */
    const pz = -0.06;
    for (let k = -2; k <= 2; k++) {
      const x = k * 0.26;
      P.add('iron', new THREE.BoxGeometry(0.062, 2.55 - Math.abs(k) * 0.16, 0.062).translate(x, 0.20 + (2.55 - Math.abs(k) * 0.16) / 2, pz));
      const tip = G_lathe([[0.052, 0], [0.030, 0.10], [0.004, 0.20]], 6, { uTile: 1, vTile: 1, capBot: true });
      tip.rotateX(Math.PI); tip.translate(x, 0.20, pz);
      P.add('iron', tip);
    }
    [0.56, 1.36, 2.16].forEach(function (y, i) {
      const w2 = (1.62 - i * 0.06);
      P.add('iron', new THREE.BoxGeometry(w2, 0.068, 0.068).translate(0, y, pz + 0.02));
    });
    /* gate leaves behind the portcullis (deep shadow + heavy timber) */
    P.add('void', new THREE.PlaneGeometry(1.86, 3.5).translate(0, 1.72, -D / 2 - 0.03));
    [-1, 1].forEach(function (s) {
      const leaf = new THREE.BoxGeometry(0.80, 2.9, 0.09).translate(s * 0.43, 1.55, -0.24);
      P.add('pineDark', leaf);
      for (let q = 0; q < 3; q++) P.add('iron', new THREE.BoxGeometry(0.82, 0.075, 0.035).translate(s * 0.43, 0.50 + q * 0.95, -0.185));
    });
    /* moss clumps: pillar bases, steps, arch springing crevices */
    const mossSpots = [
      [-1.72, 0.12, 0.50, 0.34], [1.70, 0.10, 0.48, 0.30], [-1.30, 0.30, 0.58, 0.26], [1.25, 0.26, 0.56, 0.28],
      [-0.82, 0.36, 0.42, 0.24], [0.80, 0.34, 0.42, 0.22], [0.0, 0.20, 0.80, 0.30], [-0.5, 0.16, 0.92, 0.26],
      [1.58, 0.86, 0.50, 0.20], [-1.56, 0.72, 0.52, 0.18]
    ];
    mossSpots.forEach(function (m) {
      const b = G_sphere(1, 10, 7);
      b.scale(m[3] * 1.55, m[3] * 0.55, m[3] * 0.72);
      b.translate(m[0], m[1], m[2]);
      P.add('moss', b);
    });
    /* climbing moss film patches on the lower wall face (0 ~ 1.05m) */
    for (let i = 0; i < 18; i++) {
      const x = (rnd() - 0.5) * 2.9;
      if (Math.abs(x) < 0.82) continue; // keep the doorway clear
      const b = G_sphere(1, 10, 7); b.scale(0.20 + rnd() * 0.20, 0.24 + rnd() * 0.42, 0.045);
      b.translate(x, 0.28 + rnd() * 0.72, D / 2 + 0.060);
      P.add('moss', b);
      if (i % 3 === 0) {
        const b2 = G_sphere(1, 10, 7); b2.scale(0.16 + rnd() * 0.12, 0.10 + rnd() * 0.12, 0.035);
        b2.translate((x > 0 ? 1 : -1) * (1.42 + (rnd() - 0.5) * 0.20), 0.30 + rnd() * 0.58, (D + 0.36) / 2 + 0.012);
        P.add('moss', b2);
      }
    }
    P.finish(g);
    return g;
  }

  /* ─────────── 3) TORCH BRAZIER ─────────── */
  function buildBrazier() {
    const g = new THREE.Group(); g.name = 'KIT_Brazier';
    const P = Parts();
    const flames = [];
    /* tripod legs + feet */
    for (let k = 0; k < 3; k++) {
      const a = k * TAU / 3 + 0.52;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts = [[ca * 0.40, 0.03, sa * 0.40], [ca * 0.46, 0.36, sa * 0.46], [ca * 0.34, 0.72, sa * 0.34], [ca * 0.22, 1.05, sa * 0.22]];
      P.add('iron', G_taper(pts, function (t) { return 0.036 * (1 - 0.28 * t); }, { seg: 18, rad: 6, uTile: 2, vTile: 1.2, capStart: true, capEnd: true }));
      const foot = G_sphere(0.062, 10, 7); foot.scale(1, 0.55, 1); foot.translate(ca * 0.40, 0.035, sa * 0.40);
      P.add('iron', foot);
    }
    /* cross brace rings */
    const brace = G_torus(0.42, 0.022, 6, 26); brace.rotateX(Math.PI / 2); brace.translate(0, 0.36, 0);
    P.add('iron', brace);
    const brace2 = G_torus(0.31, 0.017, 6, 24); brace2.rotateX(Math.PI / 2); brace2.translate(0, 0.72, 0);
    P.add('iron', brace2);
    /* fire bowl (lathe) + inner coals */
    P.add('iron', G_lathe([[0.06, 0.88], [0.20, 0.93], [0.31, 1.02], [0.38, 1.14], [0.41, 1.25], [0.415, 1.31], [0.385, 1.335]], 26, { uTile: 2.4, vTile: 1.2, capBot: true }));
    const rim = G_torus(0.405, 0.024, 7, 34); rim.rotateX(Math.PI / 2); rim.translate(0, 1.325, 0);
    P.add('gold', rim);
    const rim2 = G_torus(0.335, 0.012, 6, 30); rim2.rotateX(Math.PI / 2); rim2.translate(0, 1.10, 0);
    P.add('gold', rim2);
    /* coal bed */
    const rnd = rng32(6601);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * TAU, r = rnd() * 0.30;
      const c = G_sphere(0.045 + rnd() * 0.045, 8, 6);
      c.scale(1.2, 0.8, 1.1);
      c.rotateY(rnd() * TAU);
      c.translate(Math.cos(a) * r, 1.27 + rnd() * 0.05, Math.sin(a) * r);
      P.add('coal', c);
    }
    /* burning logs */
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.3;
      const log = G_taper([[Math.cos(a) * 0.26, 1.24, Math.sin(a) * 0.26], [0, 1.40, 0], [-Math.cos(a) * 0.24, 1.30, -Math.sin(a) * 0.24]], function (t) { return 0.036 * (0.8 + 0.25 * Math.sin(t * Math.PI)); }, { seg: 10, rad: 6, uTile: 1.5, vTile: 1, capStart: true, capEnd: true });
      P.add('pineDark', log);
    }
    P.finish(g);
    /* flame tongues (separate meshes so tick can flicker them); geometry stays at local origin → mesh.position anchors it */
    const flameProfile = [[0.0, 0.0], [0.070, 0.03], [0.110, 0.09], [0.145, 0.18], [0.152, 0.26], [0.132, 0.36], [0.104, 0.46], [0.070, 0.58], [0.040, 0.70], [0.018, 0.82], [0.004, 0.92], [0.0, 0.96]];
    const tongues = [[0, 1.30, 0, 1.04, 0], [0.10, 1.30, 0.05, 0.68, 0.4], [-0.09, 1.30, -0.04, 0.62, 2.2], [0.02, 1.30, -0.11, 0.56, 4.0], [-0.03, 1.30, 0.11, 0.54, 5.2]];
    tongues.forEach(function (t, i) {
      const fg = G_lathe(flameProfile, 18, { uTile: 1, vTile: 1, capBot: true });
      const fm = new THREE.Mesh(fg, M.flameOuter);
      fm.name = 'KIT_Flame_' + i; fm.castShadow = false; fm.receiveShadow = false;
      fm.position.set(t[0], t[1], t[2]);
      fm.userData.phase = t[4]; fm.userData.baseScale = t[3]; fm.userData.flame = true;
      fm.scale.set(t[3], t[3], t[3]);
      g.add(fm); flames.push(fm);
      if (i === 0) {
        const cg = G_lathe(flameProfile, 16, { uTile: 1, vTile: 1, capBot: true });
        cg.scale(0.52, 0.72, 0.52);
        const cm = new THREE.Mesh(cg, M.flameCore); cm.name = 'KIT_FlameCore'; cm.castShadow = false; cm.receiveShadow = false;
        cm.position.set(0, 1.33, 0); cm.userData.flameCore = true; g.add(cm); flames.push(cm);
      }
    });
    /* no additive halo sphere (sRGB additive turned it into a flat disc) — the flickering kit point light does the glow */
    g.userData.flames = flames;
    g.userData.halo = null;
    return g;
  }

  /* ─────────── 4) MOSSY ROCK ─────────── */
  function buildRock() {
    const g = new THREE.Group(); g.name = 'KIT_MossyRock';
    const P = Parts();
    function displaceSphere(geo, scale, amp, seed, flat) {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const l = Math.hypot(x, y, z) || 1;
        const nx = x / l, ny = y / l, nz = z / l;
        const big = _k3fbm(nx * 1.55 + seed, ny * 1.55 + 2.3, nz * 1.55 + 4.7, 4) - 0.5;
        const fine = _k3fbm(nx * 4.4 + seed * 0.7, ny * 4.4, nz * 4.4 + 1.9, 3) - 0.5;
        const r = (1 + big * amp * 2.0 + fine * amp * 0.55) * scale;
        let X = nx * r * 1.30, Y = ny * r * 0.86 + 0.50, Z = nz * r * 1.02;
        if (flat) { // flatten underside so it sits on the ground
          const y0 = 0.0;
          if (Y < y0) Y = y0 + (Y - y0) * 0.08;
        }
        pos.setXYZ(i, X, Y, Z);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return geo;
    }
    /* main boulder */
    const rock = new THREE.SphereGeometry(0.9, 30, 22);
    displaceSphere(rock, 1.0, 0.30, 3.1, true);
    G_smooth(rock, { tag: 'kitRock', angleThresholdDeg: 58, passes: 2 });
    P.add('stone', rock);
    /* upper moss shell — smooth-edged parametric cap hugging the boulder (no jagged triangle cut) */
    {
      function rockPt(nx, ny, nz, scale, amp, seed) {
        const big = _k3fbm(nx * 1.55 + seed, ny * 1.55 + 2.3, nz * 1.55 + 4.7, 4) - 0.5;
        const fine = _k3fbm(nx * 4.4 + seed * 0.7, ny * 4.4, nz * 4.4 + 1.9, 3) - 0.5;
        const r = (1 + big * amp * 2.0 + fine * amp * 0.55) * scale;
        return [nx * r * 1.30, ny * r * 0.86 + 0.50, nz * r * 1.02];
      }
      const shellFn = function (u, v) {
        const phi = u * TAU;
        const edgeNoise = _k3noise(Math.cos(phi) * 2.1 + 7.3, Math.sin(phi) * 2.1 + 2.1, 4.4) - 0.5;
        const thetaMax = clamp(1.16 + edgeNoise * 0.52 + Math.sin(phi * 6.0 + 0.8) * 0.09, 0.92, 1.50);
        const theta = v * thetaMax;
        const nx = Math.sin(theta) * Math.cos(phi), ny = Math.cos(theta), nz = Math.sin(theta) * Math.sin(phi);
        const sc = 1.075 - 0.038 * smooth(0.70, 1.0, v);   /* cushion inside → thin skirt at the rim, always above the rock (no poke-through) */
        const p = rockPt(nx, ny, nz, sc, 0.30, 3.1);
        return [p[0], p[1], p[2]];
      };
      const shell = G_sheet(shellFn, 52, 12, { uTile: 4.2, vTile: 2.4 });
      shell.computeVertexNormals();
      G_smooth(shell, { tag: 'kitMoss', angleThresholdDeg: 64, passes: 1, preserveSharp: false, maxStep: 0.03 });
      P.add('moss', shell);
    }
    /* moss cushions & small satellite rocks */
    const rnd = rng32(7711);
    for (let i = 0; i < 8; i++) {
      const a = rnd() * TAU, r = 0.25 + rnd() * 0.62;
      const b = G_sphere(1, 10, 7);
      const s = 0.12 + rnd() * 0.16;
      b.scale(s * 1.5, s * 0.55, s * 1.1);
      b.translate(Math.cos(a) * r * 1.2, 0.62 + rnd() * 0.34 - r * 0.15, Math.sin(a) * r * 0.95);
      P.add('moss', b);
    }
    [[1.05, 0.20, 0.42, 0.30], [-0.92, 0.13, 0.55, 0.22], [0.55, 0.10, 0.92, 0.19], [-0.7, 0.12, -0.72, 0.24]].forEach(function (d, k) {
      const sr = new THREE.SphereGeometry(d[3], 14, 10);
      const p = sr.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const l = Math.hypot(x, y, z) || 1;
        const m = 1 + (_k3noise(x / l * 2.2 + k * 3.7, y / l * 2.2, z / l * 2.2 + 1.1) - 0.5) * 0.42;
        p.setXYZ(i, x / l * l * m * 1.15, Math.max(-0.02, y * m * 0.86 + d[3] * 0.55), z / l * l * m);
      }
      sr.computeVertexNormals();
      G_smooth(sr, { tag: 'kitRock', angleThresholdDeg: 56, passes: 2 });
      sr.translate(d[0], d[1], d[2]);
      P.add('stoneDark', sr);
    });
    P.finish(g);
    return g;
  }

  /* ─────────── 5) PINE TREE ─────────── */
  function buildPine() {
    const g = new THREE.Group(); g.name = 'KIT_PineTree';
    const P = Parts();
    const rnd = rng32(8821);
    /* twisted trunk (loft rings following an S-curve) with root flare */
    const rings = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const y = t * 3.55;
      const cx = Math.sin(t * 2.3 + 0.2) * 0.15 + Math.sin(t * 4.6) * 0.035;
      const cz = Math.cos(t * 1.9 + 0.4) * 0.11 - 0.06;
      const r = (0.285 * (1 - t * 0.74) + 0.028) * (i === 0 ? 1.50 : (i === 1 ? 1.22 : 1));
      rings.push({ y: y, x: cx, z: cz, rx: r, rz: r * 0.92, n: 2.15 });
    }
    P.add('pine', G_smooth(G_loft(rings, 18, { uTile: 2.4, vTile: 4.8, capTop: true, capBot: true }), { tag: 'kitPine', angleThresholdDeg: 44 }));
    /* root flares */
    for (let k = 0; k < 5; k++) {
      const a = k * TAU / 5 + 0.4;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts = [[ca * 0.17, 0.50, sa * 0.17 - 0.04], [ca * 0.36, 0.22, sa * 0.36 - 0.04], [ca * 0.62, 0.045, sa * 0.62 - 0.04], [ca * 0.80, 0.02, sa * 0.80 - 0.04]];
      P.add('pine', G_taper(pts, function (t) { return 0.10 * (1 - 0.78 * t) + 0.012; }, { seg: 12, rad: 7, uTile: 2, vTile: 1.2, capStart: true, capEnd: true }));
    }
    /* branches reaching out to umbrella needle pads */
    const pads = [
      /* x, y, z, rx, ry, rz, branchFromY, seed */
      [0.10, 3.62, -0.10, 1.30, 0.34, 1.12, 3.20, 1.0],
      [-0.92, 3.02, 0.36, 0.96, 0.30, 0.86, 2.64, 2.0],
      [0.88, 3.10, -0.42, 0.94, 0.30, 0.88, 2.74, 3.0],
      [-0.72, 2.42, 0.72, 0.80, 0.26, 0.76, 2.16, 4.0],
      [0.95, 2.48, 0.22, 0.76, 0.25, 0.74, 2.22, 5.0],
      [-0.42, 2.02, -0.62, 0.62, 0.22, 0.60, 1.86, 6.0],
      [0.10, 4.12, -0.10, 0.62, 0.24, 0.58, 3.42, 7.0]
    ];
    function trunkAt(y) {
      for (let i = 1; i < rings.length; i++) {
        if (y <= rings[i].y) {
          const a = rings[i - 1], b = rings[i];
          const t = (y - a.y) / Math.max(1e-5, b.y - a.y);
          return [lerp(a.x, b.x, t), y, lerp(a.z, b.z, t)];
        }
      }
      const l = rings[rings.length - 1]; return [l.x, l.y, l.z];
    }
    pads.forEach(function (p, idx) {
      const from = trunkAt(p[6]);
      const mid = [lerp(from[0], p[0], 0.5), lerp(from[1], p[1], 0.5) - 0.06, lerp(from[2], p[2], 0.5)];
      P.add('pineDark', G_taper([from, mid, [p[0] * 0.86 + from[0] * 0.14, p[1] - 0.02, p[2] * 0.86 + from[2] * 0.14]], function (t) { return 0.075 * (1 - 0.72 * t) + 0.012; }, { seg: 14, rad: 7, uTile: 2, vTile: 1.4, capStart: true, capEnd: true }));
      /* irregular needle pad: displaced ellipsoid, smoothed */
      const sg = new THREE.SphereGeometry(1, 20, 11);
      const pos = sg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const l = Math.hypot(x, y, z) || 1;
        const nx = x / l, ny = y / l, nz = z / l;
        const lobes = 1 + (_k3fbm(nx * 2.2 + p[7] * 2.1, ny * 2.2 + p[7], nz * 2.2 + 1.3, 3) - 0.5) * 0.85;
        // flatten underside, dome top
        let Y = ny < 0 ? ny * 0.42 : ny;
        const edge = 1 - 0.22 * Math.abs(ny);
        pos.setXYZ(i, nx * lobes * edge, Y * lobes, nz * lobes * edge);
      }
      sg.computeVertexNormals();
      G_smooth(sg, { tag: 'kitPine', angleThresholdDeg: 50, passes: 1 });
      sg.scale(p[3], p[4], p[5]);
      sg.rotateZ((idx % 2 ? 1 : -1) * 0.07);
      sg.rotateX(0.05 * ((idx % 3) - 1));
      sg.translate(p[0], p[1], p[2]);
      P.add('needle', sg);
      /* a few darker under-needle clumps for depth */
      const us = G_sphere(1, 12, 8);
      us.scale(p[3] * 0.62, p[4] * 0.55, p[5] * 0.62);
      us.translate(p[0] + (rnd() - 0.5) * 0.2, p[1] - p[4] * 0.62, p[2] + (rnd() - 0.5) * 0.2);
      P.add('needle', us);
    });
    /* low moss & grass at the roots handled by shader gradient + instanced grass */
    P.finish(g);
    return g;
  }

  /* ─────────── 6) GRASS / WEED CLUSTERS (InstancedMesh cross-cards, wind) ─────────── */
  function buildGrass() {
    const g = new THREE.Group(); g.name = 'KIT_GrassClusters';
    const geo = KIT_makeGrassClusterGeo();
    const COUNT = 132;
    const mesh = new THREE.InstancedMesh(geo, M.grass, COUNT);
    mesh.name = 'KIT_GrassInstanced';
    mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const rnd = rng32(5150);
    /* scatter zones around the wall base, gate pillars, rock, pine roots and foreground */
    const zones = [
      { x0: -6.1, x1: -1.9, z0: 0.15, z1: 1.05, n: 34, s0: 0.75, s1: 1.25 },   // wall front base
      { x0: -6.0, x1: -2.0, z0: -2.5, z1: -2.05, n: 12, s0: 0.7, s1: 1.1 },    // wall rear base
      { x0: -1.85, x1: -1.30, z0: -1.4, z1: 0.95, n: 12, s0: 0.75, s1: 1.2 },  // gate left pillar
      { x0: 1.75, x1: 2.30, z0: -1.2, z1: 0.95, n: 12, s0: 0.75, s1: 1.2 },    // gate right pillar
      { x0: 3.55, x1: 5.55, z0: 0.15, z1: 1.35, n: 26, s0: 0.85, s1: 1.45 },   // mossy rock base
      { x0: 5.05, x1: 6.75, z0: -1.0, z1: 0.45, n: 20, s0: 0.8, s1: 1.35 },    // pine roots
      { x0: -0.9, x1: 4.2, z0: 1.55, z1: 2.75, n: 16, s0: 0.65, s1: 1.15 }     // foreground path edges
    ];
    let k = 0;
    for (let zi = 0; zi < zones.length; zi++) {
      const Z = zones[zi];
      for (let i = 0; i < Z.n && k < COUNT; i++, k++) {
        const x = lerp(Z.x0, Z.x1, rnd());
        const z = lerp(Z.z0, Z.z1, rnd());
        const s = lerp(Z.s0, Z.s1, rnd());
        dummy.position.set(x, 0.0, z);
        dummy.rotation.set(0, rnd() * TAU, 0);
        dummy.scale.set(s * (0.85 + rnd() * 0.35), s * (0.85 + rnd() * 0.45), s * (0.85 + rnd() * 0.35));
        dummy.updateMatrix();
        mesh.setMatrixAt(k, dummy.matrix);
      }
    }
    /* fill any remaining slots across the foreground */
    while (k < COUNT) {
      dummy.position.set(lerp(-4.5, 4.5, rnd()), 0.0, lerp(1.3, 2.8, rnd()));
      const s = 0.6 + rnd() * 0.55;
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.set(s, s * (0.9 + rnd() * 0.4), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(k, dummy.matrix);
      k++;
    }
    mesh.instanceMatrix.needsUpdate = true;
    g.add(mesh);
    g.userData.instanceCount = COUNT;
    return g;
  }

  /* ─────────── assemble the diorama ─────────── */
  const root = new THREE.Group();
  root.name = 'KIT_StandardKit_Root';
  const defs = [
    { id: 'wall', obj: buildWall(), pos: [-3.95, 0, -1.65], rotY: 0.12, focus: { x: -3.95, y: 1.78, z: -1.45, az: 10, el: 10, dist: 8.8 } },
    { id: 'gate', obj: buildGate(), pos: [0.55, 0, -1.95], rotY: 0.0, focus: { x: 0.55, y: 2.25, z: -1.75, az: -4, el: 7, dist: 10.8 } },
    { id: 'brazier', obj: buildBrazier(), pos: [2.78, 0, 0.78], rotY: 0.0, focus: { x: 2.78, y: 1.02, z: 0.78, az: 20, el: 11, dist: 3.8 } },
    { id: 'rock', obj: buildRock(), pos: [4.55, 0, -0.15], rotY: 0.35, focus: { x: 4.55, y: 0.62, z: -0.15, az: 24, el: 13, dist: 4.1 } },
    { id: 'pine', obj: buildPine(), pos: [5.78, 0, -1.88], rotY: 0.0, focus: { x: 5.78, y: 2.55, z: -1.88, az: 24, el: 7, dist: 10.0 } },
    { id: 'grass', obj: buildGrass(), pos: [0, 0, 0], rotY: 0.0, focus: { x: 3.9, y: 0.32, z: 1.15, az: 12, el: 20, dist: 3.5 } }
  ];
  const items = [];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    d.obj.position.set(d.pos[0], d.pos[1], d.pos[2]);
    d.obj.rotation.y = d.rotY;
    root.add(d.obj);
    let tris = 0, verts = 0, meshes = 0, mats = {};
    d.obj.traverse(function (o) {
      if (o.isMesh && !o.isInstancedMesh && o.geometry) {
        const st = geoStats(o.geometry); tris += st.tris; verts += st.verts; meshes++;
        mats[o.material.name] = (mats[o.material.name] || 0) + 1;
      }
      if (o.isInstancedMesh && o.geometry) {
        const st = geoStats(o.geometry); tris += st.tris * o.count; verts += st.verts * o.count; meshes++;
        mats[o.material.name] = (mats[o.material.name] || 0) + 1;
      }
    });
    const meta = KIT.ITEMS.filter(function (x) { return x.id === d.id; })[0] || { id: d.id, kr: d.id, en: d.id, desc: '' };
    items.push({ id: d.id, kr: meta.kr, en: meta.en, desc: meta.desc, obj: d.obj, tris: Math.round(tris), verts: verts, meshes: meshes, mats: Object.keys(mats), focus: d.focus });
  }
  /* wet cobble apron under the diorama (shows WET_COBBLE + wet edge) */
  {
    const apronGeo = G_roundBox(11.8, 4.4, 0.10, 0.35, { bevel: 0.045, tile: 1.1 });
    apronGeo.rotateX(-Math.PI / 2);
    apronGeo.translate(0.25, 0.02, -0.15);
    scaleUV(apronGeo, 0.42, 0.42, 0, 0);
    const apron = new THREE.Mesh(apronGeo, M.cobble);
    apron.name = 'KIT_CobbleApron'; apron.receiveShadow = true; apron.castShadow = false;
    root.add(apron);
  }
  KIT.built = true;
  const totalTris = items.reduce(function (a, x) { return a + x.tris; }, 0);
  return {
    root: root, items: items, mats: M,
    stats: { items: items.length, tris: totalTris, grassInstances: defs[5].obj.userData.instanceCount, built: true }
  };
};
