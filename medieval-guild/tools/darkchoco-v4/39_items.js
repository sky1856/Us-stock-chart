/* 다크초코 3D 엔진 v4.2 — 3D drop-item presets (13종) for the 5 equipment sockets + v4 PBR materials & auras.
   Each item is authored in its socket's canonical frame and built on demand as a separate group parented to the socket node:
     - R_SwordSocket weapons : sword canonical frame (grip at origin, blade toward -Y)  | bow frame (limbs ±Y, belly +Z) | staff frame (+Y up)
     - L_ShieldSocket shields : shield frame (XY plane facing +Z, top +Y)
     - HelmetSocket helmets   : world-rest coordinates around the head → translated into socket space
     - L/R_PauldronSocket     : world-rest coordinates around the left shoulder (mirrored for R) → socket space */
'use strict';

const ITEMS = window.__ITEMS = { list: [], byId: {}, order: [], SOCKETS: ['HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket'] };

ITEMS.define = function (def) {
  ITEMS.byId[def.id] = def;
  ITEMS.list.push(def);
  ITEMS.order.push(def.id);
};

ITEMS.slotsFor = function (socketName) {
  const out = [];
  for (let i = 0; i < ITEMS.list.length; i++) {
    if (ITEMS.list[i].slots.indexOf(socketName) >= 0) out.push(ITEMS.list[i]);
  }
  return out;
};

ITEMS.rarityColor = function (r) { return r === '전설' ? '#ffb347' : '#6fb6ff'; };

/* ── helpers ── */
function octaGeo(r, sx, sy, sz, x, y, z, rz) {
  const g = new THREE.OctahedronGeometry(r, 0);
  g.scale(sx || 1, sy || 1, sz || 1);
  if (rz) g.rotateZ(rz);
  g.translate(x || 0, y || 0, z || 0);
  return g;
}

/* ════════════════════════════════════════════════════════════════════════════
   WEAPONS — R_SwordSocket
   ════════════════════════════════════════════════════════════════════════════ */

/* 1. 화염 대검 — FLAME GREATSWORD (전설) */
ITEMS.define({
  id: 'flame_sword', kr: '화염 대검', en: 'FLAME GREATSWORD', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'sword', aura: '#ff7a2a',
  build: function (add, ctx) {
    // grip
    const gripR = [];
    for (let i = 0; i <= 12; i++) { const y = lerp(0.105, -0.100, i / 12); const r = (i % 2 === 0) ? 0.0205 : 0.0182; gripR.push({ y: y, rx: r, rz: r * 1.24, n: 2.0 }); }
    add('R_SwordSocket', 'leatherDark', G_loft(gripR, 12, { uTile: 1.2, vTile: 1.6 }), '화염검 손잡이');
    // pommel — golden flame finial with molten core
    add('R_SwordSocket', 'gold', G_loft([
      { y: 0.104, rx: 0.020, rz: 0.024, n: 2.0 }, { y: 0.132, rx: 0.036, rz: 0.034, n: 2.1 },
      { y: 0.156, rx: 0.024, rz: 0.024, n: 2.0 }, { y: 0.186, rx: 0.008, rz: 0.008, n: 2.0 }
    ], 14, { uTile: 1, vTile: 0.6, capTop: true }), '화염검 폼멜 (금)');
    add('R_SwordSocket', 'flameCore', G_sphere(0.016, 10, 8).scale(1, 1.35, 1).translate(0, 0.140, 0), '폼멜 화염 핵');
    // crossguard — swept flame-wing quillons
    const gp = [[-0.192, -0.152], [-0.168, -0.108], [-0.086, -0.088], [-0.026, -0.080], [0, -0.072], [0.026, -0.080], [0.086, -0.088],
      [0.168, -0.108], [0.192, -0.152], [0.208, -0.120], [0.176, -0.078], [0.090, -0.060], [0, -0.050], [-0.090, -0.060], [-0.176, -0.078], [-0.208, -0.120]];
    add('R_SwordSocket', 'gold', G_extrude(gp, { depth: 0.036, bevelT: 0.006, bevelS: 0.005, tile: 5 }), '화염검 크로스가드');
    [-1, 1].forEach(function (sgn) {
      const s = G_sphere(0.019, 10, 8); s.translate(sgn * 0.200, -0.128, 0);
      add('R_SwordSocket', 'flameCore', s, '가드 화염 보석');
    });
    // broad blade with fuller
    const bd = [[-0.112, 0.058, 0.016, 0], [-0.16, 0.068, 0.015, 0.30], [-0.34, 0.062, 0.014, 0.45], [-0.62, 0.054, 0.0125, 0.45],
      [-0.86, 0.043, 0.0105, 0.45], [-1.02, 0.029, 0.008, 0.30], [-1.12, 0.014, 0.005, 0], [-1.18, 0.003, 0.0015, 0]];
    const mkBlade = function (k, zmul, nPow) {
      return bd.map(function (d) {
        const R = { y: d[0], rx: d[1] * k, rz: d[2] * (zmul || 1), n: nPow || 1.2 };
        if (d[3] > 0) {
          const fu = d[3];
          R.fn = function (a) { const s = Math.abs(Math.sin(a)); const g = Math.max(0, (s - 0.78) / 0.22); return 1 - fu * g * g; };
        }
        return R;
      });
    };
    add('R_SwordSocket', 'steelDark', G_loft(mkBlade(1, 1), 20, { uTile: 1, vTile: 4 }), '화염검 검신');
    // molten fuller — thin lens poking out of both faces
    add('R_SwordSocket', 'flameCore', G_loft(mkBlade(0.13, 1.14, 1.05), 12, { uTile: 1, vTile: 3 }), '화염검 풀러 (용융 핵)');
    // flame tongues licking along the edges
    [-1, 1].forEach(function (sgn) {
      for (let k = 0; k < 4; k++) {
        const y0 = -0.20 - k * 0.205;
        const w = 0.056 - k * 0.009;
        const h = 0.150 - k * 0.018;
        const pts = [[sgn * (w - 0.006), y0 - 0.055, 0], [sgn * (w + 0.030), y0 - 0.005, 0.004], [sgn * (w + 0.036), y0 + h * 0.55, 0.002], [sgn * (w + 0.014), y0 + h, 0]];
        add('R_SwordSocket', 'flameCore', G_taper(pts, function (t) { return 0.0135 * (0.55 + 0.65 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.72, 0.9); }, { seg: 12, rad: 5, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '화염 설화 (혀) ' + (k + 1));
      }
    });
    // ember wisps floating off the blade
    [[0.045, -0.30, 0.030], [-0.052, -0.56, 0.028], [0.036, -0.82, 0.026], [-0.03, -1.04, 0.024]].forEach(function (p, i) {
      add('R_SwordSocket', 'flameCore', octaGeo(0.010, 1, 1.5, 1, p[0], p[1], p[2], 0.4 * i), '불티 ' + (i + 1));
    });
    // aura shell around the blade (additive, BackSide)
    add('R_SwordSocket', 'flameHalo', G_loft(mkBlade(1.34, 3.4, 1.15), 14, { uTile: 1, vTile: 2 }), '화염 오라 (블레이드)');
  }
});

/* 2. 서리 장궁 — FROST LONGBOW (전설) */
ITEMS.define({
  id: 'frost_bow', kr: '서리 장궁', en: 'FROST LONGBOW', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'bow', aura: '#6fd4ff',
  build: function (add, ctx) {
    // wrapped grip around origin
    add('R_SwordSocket', 'leatherDark', G_loft([
      { y: -0.115, rx: 0.022, rz: 0.028, n: 2.1 }, { y: -0.060, rx: 0.027, rz: 0.033, n: 2.2 },
      { y: 0.030, rx: 0.028, rz: 0.034, n: 2.2 }, { y: 0.095, rx: 0.024, rz: 0.030, n: 2.1 }, { y: 0.125, rx: 0.020, rz: 0.025, n: 2.0 }
    ], 16, { uTile: 1.4, vTile: 1.4 }), '서리궁 손잡이');
    [-1, 1].forEach(function (sgn) {
      // limb: recurve sweep — limbs along ±Y, belly +Z
      const pts = [[0, sgn * 0.10, 0.028], [0, sgn * 0.25, 0.066], [0, sgn * 0.42, 0.078], [0, sgn * 0.58, 0.050], [0, sgn * 0.72, 0.004], [0, sgn * 0.80, -0.036]];
      add('R_SwordSocket', 'frostSteel', G_taper(pts, function (t) { return 0.026 * (1 - 0.62 * Math.pow(t, 0.9)) + 0.002; }, { seg: 26, rad: 8, uTile: 1.4, vTile: 2.4, capStart: true, capEnd: true }), sgn > 0 ? '서리궁 윗활대' : '서리궁 아랫활대');
      // ice crystal fin along the outer limb
      add('R_SwordSocket', 'frostCore', G_taper([[0, sgn * 0.30, 0.086], [0, sgn * 0.40, 0.104], [0, sgn * 0.52, 0.088], [0, sgn * 0.60, 0.056]], function (t) { return 0.010 * (0.4 + 0.75 * Math.sin(t * Math.PI)); }, { seg: 10, rad: 5, uTile: 1, vTile: 0.6, capStart: true, capEnd: true }), '빙결 결정 가시');
      // frost shards jutting outwards
      for (let k = 0; k < 3; k++) {
        const yy = sgn * (0.24 + k * 0.17);
        add('R_SwordSocket', 'frostCore', G_taper([[0, yy, 0.062 + k * 0.004], [0, yy + sgn * 0.045, 0.112 + k * 0.006], [0, yy + sgn * 0.02, 0.15 + k * 0.006]], function (t) { return 0.009 * (1 - 0.85 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '서리 파편');
      }
      // horn tip
      add('R_SwordSocket', 'frostSteel', G_taper([[0, sgn * 0.78, -0.028], [0, sgn * 0.835, -0.056], [0, sgn * 0.865, -0.074]], function (t) { return 0.012 * (1 - 0.7 * t); }, { seg: 8, rad: 6, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '활 끝 뿔');
      // golden wraps
      [0.16, 0.46].forEach(function (yy) {
        const r = G_torus(0.024, 0.0045, 5, 14); r.rotateX(Math.PI / 2); r.translate(0, sgn * yy, yy < 0.3 ? 0.048 : 0.074);
        add('R_SwordSocket', 'brass', r, '활대 금테');
      });
      // aura along the limb
      add('R_SwordSocket', 'frostHalo', G_taper(pts.map(function (p) { return [0, p[1], p[2] + 0.004]; }), function (t) { return 0.050 * (1 - 0.5 * t); }, { seg: 16, rad: 8, uTile: 1, vTile: 1 }), '서리 오라');
    });
    // bowstring
    add('R_SwordSocket', 'string', G_tube([[0, 0.80, -0.050], [0, 0.40, -0.030], [0, 0.0, -0.022], [0, -0.40, -0.030], [0, -0.80, -0.050]], 0.0024, { seg: 22, rad: 5, uTile: 1, vTile: 3 }), '서리궁 시위');
    // grip crystal
    add('R_SwordSocket', 'frostCore', octaGeo(0.022, 0.8, 1.6, 0.7, 0, 0.010, 0.044), '손잡이 서리 결정');
    add('R_SwordSocket', 'brass', G_torus(0.030, 0.005, 5, 16).rotateX(Math.PI / 2).translate(0, 0.128, 0.0), '손잡이 금테');
  }
});

/* 3. 룬 오브 스태프 — RUNE ORB STAFF (전설) */
ITEMS.define({
  id: 'rune_staff', kr: '룬 오브 스태프', en: 'RUNE ORB STAFF', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'staff', aura: '#7fc8ff', spin: { runeRing: 1.5 },
  build: function (add, ctx) {
    // twisted shaft (+Y up)
    add('R_SwordSocket', 'leatherDark', G_taper([[0, -0.80, 0], [0, -0.52, 0.008], [0, -0.24, -0.008], [0, 0.10, 0.006], [0, 0.46, -0.008], [0, 0.70, 0.006]], function (t) { return 0.021 * (1 - 0.16 * t) + 0.002 * Math.sin(t * 22); }, { seg: 22, rad: 8, uTile: 1.2, vTile: 3, capStart: true, capEnd: true }), '스태프 자루');
    // grip wrap
    add('R_SwordSocket', 'leather', G_loft([{ y: -0.11, rx: 0.0245, rz: 0.0245, n: 2.0 }, { y: 0.11, rx: 0.0235, rz: 0.0235, n: 2.0 }], 14, { uTile: 1.6, vTile: 1.2 }), '스태프 손잡이 감개');
    // brass bands
    [-0.42, -0.16, 0.20, 0.50].forEach(function (yy) {
      const b = G_torus(0.0255, 0.0052, 6, 16); b.rotateX(Math.PI / 2); b.translate(0, yy, 0);
      add('R_SwordSocket', 'brass', b, '스태프 황동 테');
    });
    // butt spike
    add('R_SwordSocket', 'brass', G_taper([[0, -0.79, 0], [0, -0.85, 0], [0, -0.90, 0]], function (t) { return 0.018 * (1 - 0.8 * t); }, { seg: 8, rad: 8, uTile: 1, vTile: 0.6, capStart: true, capEnd: true }), '스태프 끝 촉');
    // claw cradle
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + 0.4;
      const sa = Math.sin(a), ca = Math.cos(a);
      add('R_SwordSocket', 'brass', G_taper([[sa * 0.022, 0.70, ca * 0.022], [sa * 0.098, 0.765, ca * 0.098], [sa * 0.108, 0.865, ca * 0.108], [sa * 0.060, 0.965, ca * 0.060]], function (t) { return 0.0135 * (0.75 + 0.4 * Math.sin(t * Math.PI)) * (1 - 0.35 * t); }, { seg: 12, rad: 6, uTile: 1.4, vTile: 0.8, capStart: true, capEnd: true }), '오브 발톱 ' + (k + 1));
    }
    // rune orb — large emissive sphere + hot core + halo
    add('R_SwordSocket', 'runeOrb', G_sphere(0.084, 22, 16).translate(0, 0.872, 0), '룬 오브');
    add('R_SwordSocket', 'arcaneCore', G_sphere(0.046, 16, 12).translate(0, 0.872, 0), '룬 오브 코어');
    add('R_SwordSocket', 'arcaneHalo', G_sphere(0.150, 16, 12).translate(0, 0.872, 0), '룬 오브 후광');
    // orbiting rune ring (spins in the app loop)
    {
      const ring = G_torus(0.132, 0.0075, 6, 34);
      ring.rotateX(1.15); ring.translate(0, 0.872, 0);
      add('R_SwordSocket', 'runeRing', ring, '룬 궤도 링');
    }
    // floating crystal shards
    [[0.105, 1.02, 0.04, 0.018], [-0.10, 0.73, 0.06, 0.015], [0.02, 0.71, -0.11, 0.014], [-0.09, 1.00, -0.05, 0.012]].forEach(function (p, i) {
      add('R_SwordSocket', 'runeCrystal', octaGeo(p[3], 0.8, 1.6, 0.8, p[0], p[1], p[2], 0.5 * i), '부유 룬 결정 ' + (i + 1));
    });
  }
});

/* 4. 암흑 쌍단검 — SHADOW TWIN DAGGERS (전설) — main hand + off-hand twin */
ITEMS.define({
  id: 'shadow_daggers', kr: '암흑 쌍단검', en: 'SHADOW TWIN DAGGERS', rarity: '전설', slotKind: 'weapon',
  slots: ['R_SwordSocket', 'L_ShieldSocket'],
  frames: { R_SwordSocket: 'daggerR', L_ShieldSocket: 'daggerL' }, aura: '#b06bff',
  build: function (add, ctx) {
    const sock = ctx.socketName;
    const mir = sock === 'L_ShieldSocket';
    const raw = [];
    const A = function (mat, geo, name) { raw.push({ mat: mat, geo: geo, name: name }); };
    // grip
    const gripR = [];
    for (let i = 0; i <= 8; i++) { const y = lerp(0.082, -0.050, i / 8); const r = (i % 2 === 0) ? 0.0165 : 0.0145; gripR.push({ y: y, rx: r, rz: r * 1.16, n: 2.0 }); }
    A('leatherDark', G_loft(gripR, 10, { uTile: 1, vTile: 1.4 }), '쌍단검 손잡이');
    // pommel ring
    const pr = G_torus(0.021, 0.0052, 6, 16); pr.translate(0, 0.102, 0);
    A('steelDark', pr, '폼멜 링');
    A('shadowCore', G_sphere(0.0085, 8, 6).translate(0, 0.102, 0), '폼멜 암흑 핵');
    // guard
    const gd = G_roundBox(0.082, 0.018, 0.026, 0.007, { bevel: 0.004, tile: 8 }); gd.translate(0, -0.056, 0);
    A('steelDark', gd, '단검 가드');
    // curved kukri blade (curve toward +X, tip -Y)
    const bd = [
      { y: -0.052, x: 0.000, rx: 0.024, rz: 0.0090, n: 1.3 },
      { y: -0.130, x: 0.006, rx: 0.031, rz: 0.0085, n: 1.3 },
      { y: -0.230, x: 0.016, rx: 0.034, rz: 0.0078, n: 1.3 },
      { y: -0.330, x: 0.030, rx: 0.030, rz: 0.0066, n: 1.3 },
      { y: -0.430, x: 0.044, rx: 0.020, rz: 0.0050, n: 1.25 },
      { y: -0.510, x: 0.058, rx: 0.008, rz: 0.0030, n: 1.2 },
      { y: -0.548, x: 0.068, rx: 0.002, rz: 0.0010, n: 1.2 }
    ];
    A('obsidian', G_loft(bd, 16, { uTile: 1, vTile: 3 }), '암흑 단검 검신');
    // shadow edge glow along the belly curve
    const edge = [[0.028, -0.075, 0], [0.046, -0.160, 0], [0.052, -0.260, 0], [0.062, -0.360, 0], [0.072, -0.450, 0], [0.082, -0.540, 0]];
    A('shadowCore', G_taper(edge, function (t) { return 0.0062 * (1 - 0.62 * t); }, { seg: 14, rad: 5, uTile: 1, vTile: 1, capStart: true, capEnd: true }), '암흑 칼날 발광선');
    // venomed guard gem
    A('shadowCore', G_sphere(0.012, 10, 8).scale(1.5, 0.7, 0.7).translate(0, -0.056, 0.016), '가드 암흑 보석');
    // aura shell around the blade
    A('shadowHalo', G_loft(bd.map(function (R) { return { y: R.y, x: R.x, rx: R.rx * 1.42, rz: R.rz * 3.4, n: 1.3 }; }), 12, { uTile: 1, vTile: 2 }), '암흑 오라');
    raw.forEach(function (q) {
      add(sock, q.mat, mir ? mirrorGeoX(q.geo) : q.geo, q.name);
    });
  }
});

/* 5. 뇌전 워스피어 — STORM SPEAR (희귀) */
ITEMS.define({
  id: 'storm_spear', kr: '뇌전 스피어', en: 'STORM SPEAR', rarity: '희귀', slotKind: 'weapon',
  slots: ['R_SwordSocket'], frame: 'sword', aura: '#5aa8ff',
  build: function (add, ctx) {
    // grip + shaft (blade toward -Y)
    add('R_SwordSocket', 'leatherDark', G_loft([
      { y: 0.14, rx: 0.018, rz: 0.018, n: 2.0 }, { y: 0.06, rx: 0.020, rz: 0.020, n: 2.0 },
      { y: -0.06, rx: 0.020, rz: 0.020, n: 2.0 }, { y: -0.14, rx: 0.018, rz: 0.018, n: 2.0 }
    ], 12, { uTile: 1.2, vTile: 1.6 }), '스피어 손잡이');
    add('R_SwordSocket', 'stormSteel', G_loft([
      { y: -0.10, rx: 0.019, rz: 0.019, n: 2.4 }, { y: -0.36, rx: 0.018, rz: 0.018, n: 2.4 }, { y: -0.62, rx: 0.020, rz: 0.020, n: 2.4 }
    ], 14, { uTile: 1.2, vTile: 2.4 }), '스피어 자루');
    // counterweight spike (top)
    add('R_SwordSocket', 'stormSteel', G_taper([[0, 0.14, 0], [0, 0.20, 0], [0, 0.26, 0]], function (t) { return 0.018 * (1 - 0.82 * t); }, { seg: 8, rad: 8, uTile: 1, vTile: 0.6, capStart: true, capEnd: true }), '스피어 카운터 촉');
    // brass fittings
    [-0.12, -0.60].forEach(function (yy) {
      const b = G_torus(0.0235, 0.0055, 6, 16); b.rotateX(Math.PI / 2); b.translate(0, yy, 0);
      add('R_SwordSocket', 'brass', b, '스피어 황동 테');
    });
    // leaf-shaped head
    const hd = [
      { y: -0.600, rx: 0.020, rz: 0.014, n: 1.6 }, { y: -0.680, rx: 0.052, rz: 0.014, n: 1.45 },
      { y: -0.790, rx: 0.064, rz: 0.012, n: 1.4 }, { y: -0.940, rx: 0.048, rz: 0.009, n: 1.35 },
      { y: -1.080, rx: 0.026, rz: 0.006, n: 1.3 }, { y: -1.200, rx: 0.008, rz: 0.003, n: 1.2 }, { y: -1.260, rx: 0.002, rz: 0.001, n: 1.2 }
    ];
    add('R_SwordSocket', 'stormSteel', G_loft(hd, 18, { uTile: 1, vTile: 3 }), '뇌전 창날');
    // lightning zigzag core
    const zz = [[0.0, -0.63, 0.011], [0.020, -0.72, 0.011], [-0.018, -0.84, 0.010], [0.016, -0.97, 0.008], [-0.010, -1.08, 0.007], [0.0, -1.20, 0.005]];
    add('R_SwordSocket', 'stormCore', G_tube(zz, 0.0075, { seg: 26, rad: 5, uTile: 1, vTile: 2 }), '뇌전 문양 (번개)');
    // wing prongs at the base of the head
    [-1, 1].forEach(function (sgn) {
      add('R_SwordSocket', 'stormSteel', G_taper([[sgn * 0.018, -0.615, 0], [sgn * 0.070, -0.660, 0], [sgn * 0.110, -0.720, 0], [sgn * 0.120, -0.800, 0]], function (t) { return 0.015 * (1 - 0.8 * t); }, { seg: 10, rad: 6, uTile: 1, vTile: 0.8, capStart: true, capEnd: true }), '창날 측면 갈퀴');
      add('R_SwordSocket', 'stormCore', G_sphere(0.011, 8, 6).translate(sgn * 0.020, -0.612, 0.010), '창날 뇌전 보석');
    });
    // sparks
    [[0.06, -0.84, 0.035], [-0.07, -0.98, -0.03], [0.03, -1.10, 0.04]].forEach(function (p, i) {
      add('R_SwordSocket', 'stormCore', octaGeo(0.009, 1, 1.5, 1, p[0], p[1], p[2], 0.6 * i), '번개 불꽃 ' + (i + 1));
    });
    // aura around the head
    add('R_SwordSocket', 'stormHalo', G_loft(hd.map(function (R) { return { y: R.y, rx: R.rx * 1.34, rz: R.rz * 4.0, n: 1.4 }; }), 14, { uTile: 1, vTile: 2 }), '뇌전 오라');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   SHIELDS — L_ShieldSocket
   ════════════════════════════════════════════════════════════════════════════ */

/* 6. 황금 카이트 실드 — GOLDEN KITE SHIELD (전설) */
ITEMS.define({
  id: 'gold_kite_shield', kr: '황금 카이트 실드', en: 'GOLDEN KITE SHIELD', rarity: '전설', slotKind: 'shield',
  slots: ['L_ShieldSocket'], frame: 'shield', aura: '#ffc75a',
  build: function (add, ctx) {
    const shFn = function (u, v) {
      const s = (u - 0.5) * 2;
      const yc = lerp(0.392, -0.400, v);
      let wv;
      if (v < 0.34) wv = 0.246 * (0.94 + 0.06 * smooth(0, 0.34, v));
      else { const k = (v - 0.34) / 0.66; wv = 0.246 * Math.pow(Math.max(0, 1 - k * k), 0.88); }
      const x = s * wv;
      const y = yc - 0.036 * s * s * Math.pow(Math.max(0, 1 - v * 2.5), 2);
      const z = 0.030 - 0.050 * Math.pow(x / 0.246, 2) - 0.014 * Math.pow(v, 1.6);
      return [x, y, z];
    };
    add('L_ShieldSocket', 'gold', G_patch(function (u, v) { return shFn(u, v); }, 22, 26, { thick: 0.026, uTile: 1.0, vTile: 1.5 }), '황금 카이트 실드 판');
    // rim
    const rim = [];
    for (let i = 0; i <= 10; i++) rim.push(shFn(0.015, i / 10 * 0.995));
    for (let i = 10; i >= 0; i--) rim.push(shFn(0.985, i / 10 * 0.995));
    for (let i = 1; i <= 8; i++) rim.push(shFn(1 - i / 9, 0.012));
    add('L_ShieldSocket', 'gold', G_tube(rim.map(function (p) { return [p[0], p[1], p[2] + 0.002]; }), 0.0155, { closed: true, seg: 70, rad: 8, uTile: 12, vTile: 1 }), '황금 실드 테두리');
    // inner engraved border
    const inner = [];
    for (let i = 0; i <= 16; i++) inner.push(shFn(lerp(0.14, 0.86, i / 16), 0.07));
    for (let i = 1; i <= 16; i++) inner.push(shFn(0.86, lerp(0.07, 0.72, i / 16)));
    for (let i = 1; i <= 16; i++) inner.push(shFn(lerp(0.86, 0.14, i / 16), 0.72));
    for (let i = 1; i <= 16; i++) inner.push(shFn(0.14, lerp(0.72, 0.07, i / 16)));
    add('L_ShieldSocket', 'brass', G_tube(inner.map(function (p) { return [p[0], p[1], p[2] + 0.014]; }), 0.0058, { closed: true, seg: 70, rad: 6, uTile: 14, vTile: 1 }), '황금 실드 내부 음각선');
    // central sun emblem: dome + rays + ruby
    {
      const bp = [[0.078, 0], [0.078, 0.010], [0.068, 0.028], [0.050, 0.043], [0.024, 0.050], [0.002, 0.052]];
      const boss = G_lathe(bp, 22, { uTile: 1.2, vTile: 0.8, capTop: true });
      boss.rotateX(Math.PI / 2); boss.translate(0, 0.045, 0.062);
      add('L_ShieldSocket', 'gold', boss, '태양 보스');
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * TAU + 0.26;
        const r0 = 0.088, r1 = k % 2 === 0 ? 0.176 : 0.140;
        const c0 = Math.cos(a), s0 = Math.sin(a);
        const p0 = [c0 * r0, 0.045 + s0 * r0, 0.030], p1 = [c0 * (r0 + r1) / 2, 0.045 + s0 * (r0 + r1) / 2, 0.026], p2 = [c0 * r1, 0.045 + s0 * r1, 0.020];
        add('L_ShieldSocket', 'gold', G_taper([p0, p1, p2], function (t) { return 0.0125 * (1 - 0.86 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.4, capStart: true, capEnd: true }), '태양 광선 ' + (k + 1));
      }
      add('L_ShieldSocket', 'gemRed', G_sphere(0.032, 14, 10).scale(1, 1, 0.6).translate(0, 0.045, 0.082), '태양 루비');
      add('L_ShieldSocket', 'goldHalo', G_sphere(0.056, 12, 10).scale(1, 1, 0.35).translate(0, 0.045, 0.078), '태양 후광');
    }
    // top crest crown
    [-1, 1].forEach(function (sgn) {
      add('L_ShieldSocket', 'gold', G_taper([[sgn * 0.035, 0.335, 0.032], [sgn * 0.070, 0.395, 0.030], [sgn * 0.098, 0.430, 0.022]], function (t) { return 0.013 * (1 - 0.82 * t); }, { seg: 8, rad: 6, uTile: 0.8, vTile: 0.4, capStart: true, capEnd: true }), '실드 크레스트 뿔');
    });
    add('L_ShieldSocket', 'gemGreen', G_sphere(0.016, 10, 8).scale(1, 1.3, 0.6).translate(0, 0.352, 0.044), '크레스트 에메랄드');
    // rivets
    {
      const rv = [];
      [[0.10, 0.10], [0.10, 0.30], [0.12, 0.50], [0.18, 0.68], [0.32, 0.83], [0.5, 0.93], [0.90, 0.10], [0.90, 0.30], [0.88, 0.50], [0.82, 0.68], [0.68, 0.83],
        [0.30, 0.20], [0.70, 0.20], [0.25, 0.42], [0.75, 0.42], [0.5, 0.84]].forEach(function (uv) {
        const p = shFn(uv[0], uv[1]);
        const g = G_rivet(0.010);
        orientRivet(g, p[0], p[1], p[2] + 0.017, p[0] * 0.4, 0, 1);
        rv.push(g);
      });
      add('L_ShieldSocket', 'brass', mergeGeos(rv), '황금 실드 리벳');
    }
    // back straps
    add('L_ShieldSocket', 'leather', G_tube([[-0.175, 0.075, 0.000], [-0.09, 0.085, -0.010], [0, 0.060, 0.000], [0.09, 0.085, -0.010], [0.175, 0.075, 0.000]], 0.013, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '실드 팔 스트랩');
    add('L_ShieldSocket', 'leather', G_tube([[0.010, -0.030, -0.004], [0.055, -0.010, -0.036], [0.060, 0.050, -0.034], [0.030, 0.085, -0.012], [0.000, 0.040, 0.000]], 0.011, { seg: 18, rad: 6, uTile: 4, vTile: 1 }), '실드 손잡이 스트랩');
    // golden aura veil in front of the face
    add('L_ShieldSocket', 'goldHalo', G_patch(function (u, v) { const p = shFn(u, v); return [p[0] * 1.08, p[1] * 1.05, p[2] + 0.050]; }, 16, 18, { thick: 0.004, uTile: 1, vTile: 1 }), '황금 오라 장막');
  }
});

/* 7. 가시 원형 방패 — THORN ROUND SHIELD (희귀) */
ITEMS.define({
  id: 'thorn_round_shield', kr: '가시 원형 방패', en: 'THORN ROUND SHIELD', rarity: '희귀', slotKind: 'shield',
  slots: ['L_ShieldSocket'], frame: 'shield', aura: '#7dff8a',
  build: function (add, ctx) {
    const PROF = [[0.000, 0.064], [0.10, 0.060], [0.20, 0.050], [0.27, 0.036], [0.315, 0.020]];
    const zFace = function (r) {
      if (r <= 0) return PROF[0][1];
      for (let j = 1; j < PROF.length; j++) {
        if (r <= PROF[j][0]) { const a = PROF[j - 1], b = PROF[j]; const t = (r - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t); }
      }
      return PROF[PROF.length - 1][1];
    };
    // wooden disc (lathe around Y → rotate to face +Z)
    const disc = G_lathe(PROF.map(function (p) { return [p[0], p[1]]; }), 30, { uTile: 2.2, vTile: 2.2, capTop: true });
    disc.rotateX(Math.PI / 2);
    add('L_ShieldSocket', 'thornWood', disc, '원형 방패 목판');
    // plank seams (3 raised battens across the face)
    [-0.16, 0.0, 0.16].forEach(function (xx) {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const yy = lerp(-0.27, 0.27, i / 10); const r = Math.hypot(xx, yy); if (r > 0.305) continue; pts.push([xx, yy, zFace(r) + 0.006]); }
      if (pts.length > 2) add('L_ShieldSocket', 'leatherDark', G_tube(pts, 0.011, { seg: 20, rad: 6, uTile: 3, vTile: 1 }), '판자 이음 띠');
    });
    // iron rim
    const rim = G_torus(0.316, 0.017, 8, 48); rim.translate(0, 0, 0.020);
    add('L_ShieldSocket', 'steelDark', rim, '철제 테두리');
    // central iron boss + spike
    {
      const bp = [[0.090, 0.0], [0.088, 0.020], [0.074, 0.046], [0.046, 0.066], [0.016, 0.075], [0.002, 0.078]];
      const boss = G_lathe(bp, 22, { uTile: 1.2, vTile: 0.8, capTop: true });
      boss.rotateX(Math.PI / 2); boss.translate(0, 0, 0.040);
      add('L_ShieldSocket', 'steelDark', boss, '중앙 철 보스');
      add('L_ShieldSocket', 'steelDark', G_taper([[0, 0, 0.110], [0, 0, 0.155], [0, 0, 0.205]], function (t) { return 0.020 * (1 - 0.88 * t); }, { seg: 8, rad: 8, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '중앙 가시');
      add('L_ShieldSocket', 'thornCore', G_sphere(0.013, 8, 6).translate(0, 0, 0.118), '보스 독액 핵');
    }
    // ring of thorns around the rim
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const p0 = [ca * 0.304, sa * 0.304, 0.020], p1 = [ca * 0.360, sa * 0.360, 0.026], p2 = [ca * 0.418, sa * 0.418, 0.030];
      add('L_ShieldSocket', 'steelDark', G_taper([p0, p1, p2], function (t) { return 0.017 * (1 - 0.92 * Math.pow(t, 0.85)); + 0.001; }, { seg: 8, rad: 6, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '가시 ' + (k + 1));
      add('L_ShieldSocket', 'thornCore', G_sphere(0.0085, 8, 6).translate(ca * 0.372, sa * 0.372, 0.028), '가시 독 끝');
    }
    // glowing thorn marks on the face
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + 0.52;
      const ca = Math.cos(a), sa = Math.sin(a);
      const p0 = [ca * 0.125, sa * 0.125, zFace(0.125) + 0.010], p1 = [ca * 0.235, sa * 0.235, zFace(0.235) + 0.008];
      add('L_ShieldSocket', 'thornCore', G_taper([p0, [(p0[0] + p1[0]) / 2 + sa * 0.018, (p0[1] + p1[1]) / 2 - ca * 0.018, p1[2] + 0.004], p1], function (t) { return 0.007 * (0.5 + 0.7 * Math.sin(t * Math.PI)); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '가시 문양 ' + (k + 1));
    }
    // aura ring + back straps
    const halo = G_torus(0.352, 0.012, 6, 44); halo.translate(0, 0, 0.012);
    add('L_ShieldSocket', 'thornHalo', halo, '가시 오라 링');
    add('L_ShieldSocket', 'leather', G_tube([[-0.175, 0.075, -0.006], [-0.09, 0.085, -0.016], [0, 0.060, -0.006], [0.09, 0.085, -0.016], [0.175, 0.075, -0.006]], 0.013, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '실드 팔 스트랩');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   HELMETS — HelmetSocket (authored in world-rest coords around the head → ctx.W)
   ════════════════════════════════════════════════════════════════════════════ */

/* 8. 왕관 투구 — CROWN HELM (전설) */
ITEMS.define({
  id: 'crown_helm', kr: '왕관 투구', en: 'CROWN HELM', rarity: '전설', slotKind: 'helmet',
  slots: ['HelmetSocket'], frame: null, aura: '#ffd166', spin: { goldHalo: 0.9 },
  build: function (add, ctx) {
    const W = ctx.W;
    // rounded dome
    add('HelmetSocket', 'steel', W(G_loft([
      { y: 1.788, rx: 0.099, rz: 0.112, z: 0.016, n: 2.0 }, { y: 1.812, rx: 0.103, rz: 0.116, z: 0.015, n: 2.0 },
      { y: 1.840, rx: 0.102, rz: 0.115, z: 0.014, n: 2.0 }, { y: 1.868, rx: 0.094, rz: 0.107, z: 0.011, n: 2.0 },
      { y: 1.894, rx: 0.078, rz: 0.090, z: 0.006, n: 2.0 }, { y: 1.916, rx: 0.054, rz: 0.064, z: 0.000, n: 2.0 },
      { y: 1.932, rx: 0.024, rz: 0.030, z: -0.006, n: 2.0 }, { y: 1.940, rx: 0.006, rz: 0.008, z: -0.010, n: 2.0 }
    ], 28, { uTile: 2.2, vTile: 1.6, capTop: true })), '왕관 투구 돔');
    // crown band (gold) around the brow
    add('HelmetSocket', 'gold', W(G_band({ a0: 0, a1: TAU, yTop: 1.858, yBot: 1.812, rxTop: 0.105, rzTop: 0.118, rxBot: 0.107, rzBot: 0.120, cz: 0.014, thick: 0.013, nu: 34, nv: 3, uTile: 8, vTile: 0.5 })), '왕관 띠 (금)');
    add('HelmetSocket', 'gold', W(G_tube(ellipsePts(0, 1.858, 0.014, 0.105, 0.118, 30), 0.0055, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 })), '왕관 상단 테두리');
    // crown points — 8 gold spikes (front pair taller, with orb finials)
    const nPts = 8;
    for (let k = 0; k < nPts; k++) {
      const a = k / nPts * TAU + Math.PI / 8;
      const sa = Math.sin(a), ca = Math.cos(a);
      const tall = Math.abs(sa) < 0.45 ? 0.088 : (Math.abs(sa) < 0.9 ? 0.066 : 0.052);
      const r0 = 0.106, r1 = 0.116;
      const x0 = sa * r0, z0 = 0.014 + ca * r0 * 1.12;
      const x1 = sa * r1, z1 = 0.014 + ca * r1 * 1.12;
      add('HelmetSocket', 'gold', W(G_taper([[x0, 1.852, z0], [x1, 1.852 + tall * 0.55, z1], [x1 * 0.98, 1.852 + tall, z1 * 0.995]], function (t) { return 0.0175 * (1 - 0.74 * t) + 0.002; }, { seg: 8, rad: 6, uTile: 1, vTile: 0.6, capStart: true, capEnd: true })), '왕관 봉 ' + (k + 1));
      add('HelmetSocket', 'gold', W(G_sphere(0.0085, 8, 6).translate(x1 * 0.98, 1.855 + tall, z1 * 0.995)), '왕관 진주 ' + (k + 1));
    }
    // front center crest: ruby + gold mounting
    add('HelmetSocket', 'gemRed', W(G_sphere(0.020, 12, 9).scale(1, 1.25, 0.6).translate(0, 1.836, 0.138)), '이마 루비');
    add('HelmetSocket', 'gold', W(G_frame(0.058, 0.070, 0.010, 0.014, 0.024).translate(0, 1.836, 0.130)), '이마 금 장식 테');
    // nasal guard
    add('HelmetSocket', 'steel', W(G_taper([[0, 1.880, 0.124], [0, 1.850, 0.132], [0, 1.812, 0.134], [0, 1.790, 0.132]], function (t) { return 0.011 * (0.7 + 0.5 * Math.sin(t * Math.PI)); }, { seg: 10, rad: 6, uTile: 2, vTile: 0.6, capStart: true, capEnd: true })), '코등 가드');
    // cheek / neck guard
    const cheekFn = function (a) { const aa = Math.min(a, TAU - a); return 1.700 - 0.060 * smooth(0.95, 2.2, aa); };
    add('HelmetSocket', 'steel', W(G_band({ a0: 0.86, a1: TAU - 0.86, yTop: 1.804, yBotFn: cheekFn, rxTop: 0.101, rzTop: 0.114, rxBot: 0.094, rzBot: 0.108, cz: 0.014, thick: 0.012, nu: 26, nv: 5, uTile: 3.0, vTile: 0.9 })), '볼가드 · 목가리개');
    add('HelmetSocket', 'gold', W(G_tube(bandRimPts(0.86, TAU - 0.86, cheekFn, 0.094, 0.108, 22, 0, 0.014), 0.0052, { seg: 34, rad: 6, uTile: 8, vTile: 1 })), '볼가드 금 테두리');
    // hovering golden halo ring (spins)
    const halo = G_torus(0.092, 0.0055, 6, 30); halo.rotateX(Math.PI / 2); halo.translate(0, 1.962, -0.004);
    add('HelmetSocket', 'goldHalo', W(halo), '왕관 오라 링');
  }
});

/* 9. 후드 마스크 — HOOD MASK (희귀) */
ITEMS.define({
  id: 'hood_mask', kr: '후드 마스크', en: 'HOOD MASK', rarity: '희귀', slotKind: 'helmet',
  slots: ['HelmetSocket'], frame: null, aura: '#a56bff', spin: { shadowHalo: 0.7 },
  build: function (add, ctx) {
    const W = ctx.W;
    // rounded cowl hood
    const aOpen = 1.05;
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.60, v);
      const aS = aOpen - 0.42 * k;
      const a = lerp(aS, TAU - aS, u);
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.828;
      const yBot = 1.512 + 0.100 * edge;
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.042 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);
      const rx = lerp(0.090, lerp(0.118, 0.115, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.104, lerp(0.130, 0.126, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.026 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    add('HelmetSocket', 'clothBlack', W(G_patch(hoodFn, 32, 10, { thick: 0.015, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); }, uTile: 2.8, vTile: 2.0, flip: true })), '후드 (옆·뒤)');
    add('HelmetSocket', 'darkSoft', W(G_sphere(0.094, 12, 10).scale(1.02, 1.06, 0.50).translate(0, 1.77, -0.018)), '후드 안쪽 그늘');
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    add('HelmetSocket', 'clothBlack', W(G_taper(rimPts, function (t) { return 0.0115 * (0.8 + 0.32 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 7, vTile: 1.4, capStart: true, capEnd: true })), '후드 얼굴 테두리 롤');
    // rounded crown (smooth cosine dome)
    const crownRings = [];
    for (let i = 0; i <= 9; i++) {
      const t = i / 9, ang = t * Math.PI * 0.5;
      crownRings.push({ y: 1.808 + 0.128 * Math.sin(ang), rx: 0.018 + 0.082 * Math.cos(ang), rz: 0.024 + 0.090 * Math.cos(ang), z: 0.012 - 0.070 * t * t, n: 2.0 });
    }
    add('HelmetSocket', 'clothBlack', W(G_loft(crownRings, 28, { uTile: 2.6, vTile: 1.5, capTop: true })), '후드 정수리 (라운딩)');
    // short soft tail
    add('HelmetSocket', 'clothBlack', W(G_taper([[0, 1.918, -0.058], [0, 1.922, -0.124], [0, 1.898, -0.186], [0, 1.850, -0.222]], function (t) { return 0.034 * (1 - 0.85 * Math.pow(t, 1.15)) + 0.005; }, { seg: 12, rad: 8, uTile: 2.2, vTile: 1.2, capStart: true, capEnd: true })), '후드 꼬리');
    // leather half-mask over the lower face (nose bridge → chin)
    add('Head', 'leatherDark', G_patch(function (u, v) {
      const phi = (u - 0.5) * 2.9;
      const ap = Math.abs(phi);
      const yTop = 1.7625 + 0.014 * Math.pow(ap / 1.45, 2) - 0.004 * Math.cos(ap * 7.5);
      const yBot = 1.620 - 0.006 * ap;
      const y = lerp(yTop, yBot, v);
      const nose = 0.024 * Math.exp(-phi * phi * 15) * smooth(0.0, 0.20, v) * (1 - smooth(0.42, 0.72, v));
      const bulge = Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.6);
      const rx = 0.0805 + 0.0075 * bulge * 0.5 + 0.009 * smooth(0.30, 0.85, v) - 0.014 * smooth(0.80, 1.0, v);
      const rz = 0.0960 + 0.010 * bulge * 0.5 + 0.010 * smooth(0.25, 0.8, v) - 0.012 * smooth(0.82, 1.0, v);
      return [Math.sin(phi) * rx, y, 0.016 + Math.cos(phi) * (rz + nose)];
    }, 24, 10, { thick: 0.008, thickFn: function (u, v) { return (0.45 + 0.55 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.38)) * (0.7 + 0.3 * v); }, uTile: 1.5, vTile: 1.1, flip: false }), '가죽 반가면');
    add('Head', 'brass', G_taper([[-0.070, 1.784, 0.062], [-0.045, 1.767, 0.092], [-0.018, 1.760, 0.106], [0, 1.759, 0.110], [0.018, 1.760, 0.106], [0.045, 1.767, 0.092], [0.070, 1.784, 0.062]], function (t) { return 0.0040 * (0.8 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 6, uTile: 2, vTile: 0.4, capStart: true, capEnd: true }), '가면 윗 테 (황동)');
    // stitched seams + buckle
    [-0.030, 0.0, 0.030].forEach(function (xx) {
      add('Head', 'darkSoft', G_tube([[xx * 1.2, 1.752, 0.1105 - Math.abs(xx) * 0.16], [xx, 1.705, 0.1185 - Math.abs(xx) * 0.12], [xx * 1.1, 1.650, 0.104 - Math.abs(xx) * 0.10]], 0.0028, { seg: 10, rad: 5, uTile: 1, vTile: 0.5 }), '가면 박음질');
    });
    // eye slit shadow + glowing eyes
    add('Head', 'darkSoft', G_sphere(0.016, 10, 8).scale(1.75, 0.50, 0.50).translate(0, 1.8005, 0.0995), '눈두덩 그늘 띠');
    [-1, 1].forEach(function (sgn) {
      const e = G_sphere(0.0068, 8, 6); e.scale(1.25, 0.8, 0.5); e.translate(sgn * 0.031, 1.781, 0.1085);
      add('Head', 'shadowCore', e, '발광 눈동자');
    });
    // shadow aura ring around the shoulders
    const halo = G_torus(0.155, 0.008, 6, 34); halo.rotateX(Math.PI / 2); halo.translate(0, 1.560, 0.004);
    add('HelmetSocket', 'shadowHalo', W(halo), '그림자 오라 링');
  }
});

/* 10. 서리 서클릿 — FROST CIRCLET (희귀) */
ITEMS.define({
  id: 'frost_circlet', kr: '서리 서클릿', en: 'FROST CIRCLET', rarity: '희귀', slotKind: 'helmet',
  slots: ['HelmetSocket'], frame: null, aura: '#7fd8ff', spin: { frostHalo: 1.0 },
  build: function (add, ctx) {
    const W = ctx.W;
    // twin silver bands
    [-1, 0].forEach(function (k) {
      const t = G_torus(0.078, 0.0062, 8, 40); t.rotateX(Math.PI / 2); t.scale(1, 1, 1.12);
      t.translate(0, 1.846 + k * -0.014, 0.014);
      add('HelmetSocket', 'frostSteel', W(t), k === 0 ? '서클릿 상단 은띠' : '서클릿 하단 은띠');
    });
    // center ice crystal (tall octahedron)
    add('HelmetSocket', 'frostCore', W(octaGeo(0.026, 0.72, 1.65, 0.45, 0, 1.866, 0.104, 0)), '이마 빙결 결정');
    add('HelmetSocket', 'frostSteel', W(G_torus(0.020, 0.0038, 6, 16).translate(0, 1.858, 0.100)), '결정 좌대');
    // side crystals
    [-1.25, -0.72, -0.36, 0.36, 0.72, 1.25].forEach(function (a, i) {
      const r = 0.086, y = 1.852 + (i === 1 || i === 4 ? 0.008 : 0);
      add('HelmetSocket', 'frostCore', W(octaGeo(0.011 + (Math.abs(a) < 0.8 ? 0.005 : 0), 0.8, 1.7, 0.6, Math.sin(a) * r, y, 0.014 + Math.cos(a) * r * 1.12, 0)), '얼음 파편 ' + (i + 1));
      add('HelmetSocket', 'frostSteel', W(G_sphere(0.0085, 8, 6).translate(Math.sin(a) * r, 1.846, 0.014 + Math.cos(a) * r * 1.12)), '은 장식구');
    });
    // back clasp
    const cl = G_roundBox(0.030, 0.022, 0.012, 0.006, { bevel: 0.003, tile: 8 }); cl.translate(0, 1.848, 0.014 - 0.088);
    add('HelmetSocket', 'frostSteel', W(cl), '서클릿 뒷 잠금쇠');
    // frost halo ring
    const halo = G_torus(0.086, 0.0065, 6, 32); halo.rotateX(Math.PI / 2); halo.scale(1, 1, 1.12); halo.translate(0, 1.902, 0.008);
    add('HelmetSocket', 'frostHalo', W(halo), '서리 오라 링');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   PAULDRONS — L/R_PauldronSocket (world-rest left shoulder → ctx.W mirrors for R)
   ════════════════════════════════════════════════════════════════════════════ */

/* 11. 용비늘 폴드론 — DRAGONSCALE PAULDRON (전설) */
ITEMS.define({
  id: 'dragon_pauldron', kr: '용비늘 폴드론', en: 'DRAGONSCALE PAULDRON', rarity: '전설', slotKind: 'pauldron',
  slots: ['L_PauldronSocket', 'R_PauldronSocket'], frame: null, aura: '#4dffa0',
  build: function (add, ctx) {
    const W = ctx.W;
    const sock = ctx.socketName;
    const A = function (mat, geo, name) { add(sock, mat, W(geo), name); };
    // main scale cap
    const cx = 0.196, cy = 1.545, cz = 0.004, rx = 0.119, ry = 0.083, rz = 0.129;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.94 + 1.02 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.056 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    A('dragonScale', G_patch(capFn, 26, 9, { thick: 0.015, uTile: 2.4, vTile: 1.5, flip: true }), '용비늘 캡');
    // gold rim
    const rim = []; for (let i = 0; i < 26; i++) rim.push(capFn(i / 26, 1));
    A('gold', G_tube(rim, 0.0068, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 }), '용비늘 테두리 (금)');
    // two hanging scale lames (below the cap, matching the leather-pauldron silhouette)
    [0, 1].forEach(function (k) {
      const lameFn = function (u, v) {
        const psi = lerp(-1.32, 1.32, u);
        const r = lerp(0.098 + 0.010 * k, 0.114 + 0.010 * k, v);
        const rz2 = lerp(0.108 + 0.010 * k, 0.126 + 0.010 * k, v);
        const y = lerp(1.462 - k * 0.062, 1.396 - k * 0.058 + 0.018 * Math.pow(psi / 1.32, 2), v);
        return [0.214 + 0.007 * k + r * Math.cos(psi), y, 0.004 + rz2 * Math.sin(psi)];
      };
      A('dragonScale', G_patch(lameFn, 20, 4, { thick: 0.013, uTile: 2.0, vTile: 0.9, flip: true }), '용비늘 겹판 ' + (k + 1));
      const rr = []; for (let i = 0; i <= 18; i++) rr.push(lameFn(i / 18, 1));
      A('gold', G_tube(rr, 0.0058, { seg: 28, rad: 6, uTile: 8, vTile: 1 }), '비늘 겹판 금테 ' + (k + 1));
      const rv = [];
      [0.16, 0.5, 0.84].forEach(function (f) { const q = lameFn(f, 0.72); const g = G_rivet(0.0082); orientRivet(g, q[0], q[1], q[2], q[0] - 0.22, 0.1, q[2] - 0.004); rv.push(g); });
      A('gold', mergeGeos(rv), '비늘 겹판 금 리벳 ' + (k + 1));
    });
    // big horn crest sweeping back-up over the cap
    A('steelDark', G_taper([[0.092, 1.612, 0.004], [0.146, 1.652, 0.004], [0.208, 1.672, 0.002], [0.276, 1.658, -0.006], [0.326, 1.612, -0.022]], function (t) { return 0.024 * (1 - 0.76 * Math.pow(t, 1.1)) + 0.002; }, { seg: 18, rad: 7, uTile: 3, vTile: 1.4, capStart: true, capEnd: true }), '용 뿔 크레스트');
    // dorsal spikes along the ridge (rising above the crest)
    [[0.128, 1.632, 0.046], [0.196, 1.662, 0.058], [0.262, 1.652, 0.050], [0.310, 1.606, 0.038]].forEach(function (p, k) {
      A('steelDark', G_taper([[p[0], p[1], 0.004], [p[0] + 0.008, p[1] + p[2] * 0.6, 0.004], [p[0] + 0.022, p[1] + p[2], 0.004]], function (t) { return 0.014 * (1 - 0.86 * t); }, { seg: 8, rad: 6, uTile: 1, vTile: 0.5, capStart: true, capEnd: true }), '등가시 ' + (k + 1));
    });
    // glowing rune line riding on the crest
    const rune = [[0.100, 1.640, 0.004], [0.150, 1.676, 0.004], [0.208, 1.696, 0.004], [0.268, 1.680, -0.002], [0.316, 1.630, -0.010]];
    A('dragonCore', G_tube(rune, 0.0058, { seg: 22, rad: 5, uTile: 8, vTile: 1 }), '용비늘 발광 문양');
    // gold rivets around the cap rim + dragon-eye gem on the front of the cap
    const rv = [];
    for (let i = 0; i < 10; i++) { const q = capFn(i / 10 + 0.03, 0.90); const g = G_rivet(0.0088); orientRivet(g, q[0], q[1], q[2], q[0] - cx, q[1] - cy, q[2] - cz); rv.push(g); }
    A('gold', mergeGeos(rv), '용비늘 금 리벳');
    A('gemGreen', G_sphere(0.016, 10, 8).scale(1.1, 1.15, 0.7).translate(0.258, 1.566, 0.086), '용의 눈 보석');
    A('gold', G_torus(0.022, 0.0048, 6, 16).rotateY(0.9).translate(0.256, 1.566, 0.082), '용의 눈 금 좌대');
    // green aura shell
    A('dragonHalo', G_patch(function (u, v) { const p = capFn(u, v); return [cx + (p[0] - cx) * 1.15, cy + (p[1] - cy) * 1.2, cz + (p[2] - cz) * 1.15]; }, 18, 6, { thick: 0.004, uTile: 2, vTile: 1, flip: true }), '용비늘 오라');
  }
});

/* 12. 황금 견갑 — GOLDEN PAULDRON (전설) */
ITEMS.define({
  id: 'gold_pauldron', kr: '황금 견갑', en: 'GOLDEN PAULDRON', rarity: '전설', slotKind: 'pauldron',
  slots: ['L_PauldronSocket', 'R_PauldronSocket'], frame: null, aura: '#ffc95a',
  build: function (add, ctx) {
    const W = ctx.W;
    const sock = ctx.socketName;
    const A = function (mat, geo, name) { add(sock, mat, W(geo), name); };
    const cx = 0.196, cy = 1.548, cz = 0.004, rx = 0.128, ry = 0.094, rz = 0.138;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.94 + 1.08 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.058 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    A('gold', G_patch(capFn, 28, 10, { thick: 0.015, uTile: 2.6, vTile: 1.5, flip: true }), '황금 폴드론 캡');
    const rim = []; for (let i = 0; i < 28; i++) rim.push(capFn(i / 28, 1));
    A('brass', G_tube(rim, 0.0072, { closed: true, seg: 46, rad: 6, uTile: 8, vTile: 1 }), '황금 캡 테두리');
    // layered lames
    [0, 1].forEach(function (k) {
      const lameFn = function (u, v) {
        const psi = lerp(-1.34, 1.34, u);
        const r = lerp(0.100 + k * 0.012, 0.118 + k * 0.012, v);
        const rz2 = lerp(0.110 + k * 0.012, 0.126 + k * 0.012, v);
        const y = lerp(1.482 - k * 0.064, 1.408 - k * 0.060 + 0.018 * Math.pow(psi / 1.34, 2), v);
        return [0.216 + k * 0.008 + r * Math.cos(psi), y, 0.004 + rz2 * Math.sin(psi)];
      };
      A('gold', G_patch(lameFn, 20, 4, { thick: 0.013, uTile: 2.0, vTile: 0.9, flip: true }), '황금 라메 ' + (k + 1));
      const rr = []; for (let i = 0; i <= 18; i++) rr.push(lameFn(i / 18, 1));
      A('brass', G_tube(rr, 0.0058, { seg: 28, rad: 6, uTile: 8, vTile: 1 }), '황금 라메 테두리 ' + (k + 1));
      const rv = [];
      [0.16, 0.5, 0.84].forEach(function (f) { const q = lameFn(f, 0.78); const g = G_rivet(0.0082); orientRivet(g, q[0], q[1], q[2], q[0] - 0.22, 0.1, q[2] - 0.004); rv.push(g); });
      A('gemRed', mergeGeos(rv.map(function (g) { g.scale(0.85, 0.85, 0.85); return g; })), '황금 라메 보석 박 ' + (k + 1));
    });
    // grand crest ridge
    A('gold', G_tube([[0.090, 1.582, 0.004], [0.132, 1.612, 0.004], [0.190, 1.634, 0.004], [0.250, 1.616, 0.004], [0.300, 1.570, 0.004], [0.328, 1.510, 0.004]], 0.0115, { seg: 26, rad: 8, uTile: 4, vTile: 1 }), '황금 크레스트');
    // filigree swirls
    [-1, 1].forEach(function (sgn) {
      A('brass', G_tube([[0.170, 1.600, sgn * 0.040], [0.205, 1.612, sgn * 0.074], [0.245, 1.596, sgn * 0.086], [0.268, 1.560, sgn * 0.072]], 0.0048, { seg: 16, rad: 5, uTile: 4, vTile: 1 }), '황금 세공 문양');
    });
    // ruby centerpiece
    A('gemRed', G_sphere(0.024, 12, 9).scale(1.0, 1.2, 0.62).translate(0.212, 1.602, 0.118), '홍옥 보석');
    A('brass', G_torus(0.030, 0.0052, 6, 18).translate(0.212, 1.602, 0.112), '홍옥 좌대');
    // gold halo shell
    A('goldHalo', G_patch(function (u, v) { const p = capFn(u, v); return [cx + (p[0] - cx) * 1.15, cy + (p[1] - cy) * 1.2, cz + (p[2] - cz) * 1.15]; }, 18, 6, { thick: 0.004, uTile: 2, vTile: 1, flip: true }), '황금 오라');
  }
});

/* 13. 흑요석 견갑 — OBSIDIAN PAULDRON (희귀) */
ITEMS.define({
  id: 'obsidian_pauldron', kr: '흑요석 견갑', en: 'OBSIDIAN PAULDRON', rarity: '희귀', slotKind: 'pauldron',
  slots: ['L_PauldronSocket', 'R_PauldronSocket'], frame: null, aura: '#a25bff',
  build: function (add, ctx) {
    const W = ctx.W;
    const sock = ctx.socketName;
    const A = function (mat, geo, name) { add(sock, mat, W(geo), name); };
    const cx = 0.196, cy = 1.548, cz = 0.004, rx = 0.115, ry = 0.084, rz = 0.124;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.92 + 1.0 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.050 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    A('obsidian', G_patch(capFn, 24, 8, { thick: 0.014, uTile: 2.2, vTile: 1.4, flip: true }), '흑요석 캡');
    const rim = []; for (let i = 0; i < 24; i++) rim.push(capFn(i / 24, 1));
    A('steelDark', G_tube(rim, 0.0062, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '흑요석 테두리');
    // jagged crystal spires
    [[0.130, 1.606, 0.086, 2.2], [0.196, 1.630, 0.112, 2.6], [0.262, 1.608, 0.094, 2.3], [0.302, 1.556, 0.060, 1.9], [0.168, 1.590, -0.052, 1.7]].forEach(function (p, k) {
      const g = new THREE.OctahedronGeometry(0.030, 0);
      g.scale(0.78, p[3], 0.70);
      g.rotateZ(-0.30 + k * 0.05);
      g.translate(p[0], p[1] + p[2] * 0.40, p[3] > 0 ? 0.004 : p[2]);
      A('obsidian', g, '흑요석 결정 ' + (k + 1));
      A('shadowCore', G_taper([[p[0], p[1] + p[2] * 0.10, 0.004], [p[0], p[1] + p[2] * 0.55, 0.004], [p[0], p[1] + p[2] * 1.0, 0.004]], function (t) { return 0.0042 * (1 - 0.6 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '결정 균열 발광');
    });
    // dark rim spikes
    for (let k = 0; k < 5; k++) {
      const a = lerp(-0.9, 0.9, k / 4);
      const p0 = capFn(0.5 + a / TAU, 0.96);
      A('steelDark', G_taper([p0, [p0[0] + Math.sin(a) * 0.03 + 0.02, p0[1] - 0.030, p0[2] + Math.sin(a) * 0.02 - 0.02], [p0[0] + Math.sin(a) * 0.05 + 0.038, p0[1] - 0.052, p0[2] + Math.sin(a) * 0.03 - 0.03]], function (t) { return 0.0095 * (1 - 0.85 * t); }, { seg: 8, rad: 5, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '가시 못 ' + (k + 1));
    }
    // purple aura
    A('shadowHalo', G_patch(function (u, v) { const p = capFn(u, v); return [cx + (p[0] - cx) * 1.16, cy + (p[1] - cy) * 1.22, cz + (p[2] - cz) * 1.16]; }, 16, 6, { thick: 0.004, uTile: 2, vTile: 1, flip: true }), '흑요석 오라');
    A('gemPurple', G_sphere(0.013, 10, 8).translate(0.196, 1.596, 0.110), '심연 보석');
  }
});

/* ════════════════════════════════════════════════════════════════════════════
   build a drop-item Group in its socket space (merged per material)
   ════════════════════════════════════════════════════════════════════════════ */
ITEMS.buildGroup = function (def, socketName, cls, M, JW) {
  const jw = JW[socketName] || JW['SOCKET_' + socketName] || { x: 0, y: 0, z: 0 };
  const jwv = new THREE.Vector3(jw.x || 0, jw.y || 0, jw.z || 0);
  const mirror = (def.slotKind === 'pauldron') && socketName.charAt(0) === 'R';
  const ctx = {
    socketName: socketName, cls: cls, mirror: mirror, def: def,
    W: function (g) { if (mirror) g = mirrorGeoX(g); g.translate(-jwv.x, -jwv.y, -jwv.z); return g; }
  };
  const parts = [];
  const add = function (_node, mat, geo, name) { if (geo && geo.attributes && geo.attributes.position && geo.attributes.position.count > 0) parts.push({ mat: mat, geo: geo, name: name || mat }); return geo; };
  def.build(add, ctx);

  const group = new THREE.Group();
  group.name = 'ITEM_' + def.id + '_' + socketName;
  group.userData.itemId = def.id; group.userData.itemGroup = true; group.userData.socket = socketName;

  const byMat = {};
  for (let i = 0; i < parts.length; i++) { const p = parts[i]; (byMat[p.mat] = byMat[p.mat] || []).push(p); }
  let tris = 0, verts = 0, meshes = 0;
  const spinners = [];
  Object.keys(byMat).forEach(function (matName) {
    const list = byMat[matName];
    let geo = list.length === 1 ? list[0].geo : mergeGeos(list.map(function (p) { return p.geo; }));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!geo.index) {
      const n = geo.attributes.position.count;
      const idx = new Uint32Array(n);
      for (let q = 0; q < n; q++) idx[q] = q;
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(geo.attributes.uv.array), 2));
    const mat = M[matName];
    if (!mat) throw new Error('item material missing: ' + matName);
    const st = geoStats(geo);
    tris += st.tris; verts += st.verts; meshes++;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'I_' + def.id + '_' + matName;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = list.map(function (p) { return p.name; });
    mesh.userData.itemId = def.id;
    if (mat.blending === THREE.AdditiveBlending) mesh.userData.aura = true;
    group.add(mesh);
    if (def.spin && def.spin[matName]) spinners.push({ mesh: mesh, speed: def.spin[matName] });
  });
  group.userData.spinners = spinners;
  group.userData.stats = { tris: tris, verts: verts, meshes: meshes, parts: parts.length };
  return { group: group, tris: tris, verts: verts, meshes: meshes, parts: parts.length };
};

ITEMS.get = function (id) { return ITEMS.byId[id] || null; };
ITEMS.manifest = function () {
  return ITEMS.list.map(function (d) { return { id: d.id, kr: d.kr, en: d.en, rarity: d.rarity, slots: d.slots, slotKind: d.slotKind, aura: d.aura }; });
};
