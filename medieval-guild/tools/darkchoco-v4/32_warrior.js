/* 다크초코 3D 엔진 v4 — WARRIOR (전사): 판금 갑옷 · 대검 · 카이트 실드 (23관절 + 5소켓) */
'use strict';

CHAR.build_warrior = function (rig, add, addW) {
  const JW = rig.JW;
  /* ─────────────────────── CUIRASS (Chest) ─────────────────────── */
  const cuirassRings = [
    { y: 1.055, rx: 0.166, rz: 0.125, z: 0.000, n: 2.4, keel: 0.008 },
    { y: 1.100, rx: 0.172, rz: 0.130, z: 0.000, n: 2.4, keel: 0.012 },
    { y: 1.180, rx: 0.182, rz: 0.140, z: 0.004, n: 2.5, keel: 0.016 },
    { y: 1.280, rx: 0.198, rz: 0.154, z: 0.008, n: 2.55, keel: 0.020 },
    { y: 1.380, rx: 0.212, rz: 0.165, z: 0.010, n: 2.55, keel: 0.022 },
    { y: 1.470, rx: 0.212, rz: 0.160, z: 0.008, n: 2.5, keel: 0.020 },
    { y: 1.540, rx: 0.190, rz: 0.146, z: 0.004, n: 2.35, keel: 0.013 },
    { y: 1.585, rx: 0.142, rz: 0.114, z: 0.000, n: 2.15, keel: 0.006 },
    { y: 1.612, rx: 0.110, rz: 0.096, z: 0.000, n: 2.0, keel: 0.000 }
  ];
  addW('Chest', 'steel', G_loft(cuirassRings, 30, { uTile: 3, vTile: 5 }), '흉갑 · Cuirass');

  // rolled collar rim + armhole rims
  addW('Chest', 'steel', G_tube(ellipsePts(0, 1.610, 0, 0.112, 0.098, 26), 0.009, { closed: true, seg: 44, rad: 7, uTile: 6, vTile: 1 }), '칼라 테두리');
  [-1, 1].forEach(function (sgn) {
    const pts = [];
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * TAU;
      pts.push([sgn * 0.200, 1.506 + Math.cos(a) * 0.094, 0.010 + Math.sin(a) * 0.106]);
    }
    addW('Chest', 'steel', G_tube(pts, 0.0095, { closed: true, seg: 40, rad: 7, uTile: 6, vTile: 1 }), '암홀 테두리');
  });

  // chest horizontal seam tube & waist seam
  [[1.452, 0.36, 0.0055, 0.004], [1.128, 0.30, 0.0050, 0.004]].forEach(function (sd) {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const a = lerp(sd[1], Math.PI - sd[1], i / 20);
      pts.push(loftPoint(cuirassRings, sd[0], a, sd[3]));
    }
    addW('Chest', 'steel', G_tube(pts, sd[2], { seg: 30, rad: 6, uTile: 6, vTile: 1 }), '흉갑 이음선');
  });
  // keel ridge strip down the breastplate center (a = PI/2)
  {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const y = lerp(1.10, 1.585, i / 10);
      pts.push(loftPoint(cuirassRings, y, Math.PI / 2, 0.002));
    }
    addW('Chest', 'steel', G_tube(pts, 0.0075, { seg: 26, rad: 6, uTile: 6, vTile: 1 }), '흉갑 중앙 능선');
  }
  // brass rivets along the upper chest seam + side seams + collar
  {
    const rv = [];
    [0.42, 0.72, 1.02, 1.32, 1.62, 1.92, 2.22, 2.52].forEach(function (a) {
      // front arc centered on PI/2
      const ang = a + 0.0; // a from 0.42..2.52 already centered around PI/2=1.57
      const p = loftPoint(cuirassRings, 1.470, ang, 0.004);
      const R = interpRing(cuirassRings, 1.470);
      const nx = Math.cos(ang) / R.rx, nz = Math.sin(ang) / R.rz;
      const nl = Math.hypot(nx, nz) || 1;
      const g = G_rivet(0.0085);
      orientRivet(g, p[0], p[1], p[2], nx / nl, 0.12, nz / nl);
      rv.push(g);
    });
    // rivets near collar bone line
    [0.62, 1.0, 1.57, 2.14, 2.52].forEach(function (ang) {
      const p = loftPoint(cuirassRings, 1.560, ang, 0.004);
      const R = interpRing(cuirassRings, 1.560);
      const nx = Math.cos(ang) / R.rx, nz = Math.sin(ang) / R.rz;
      const nl = Math.hypot(nx, nz) || 1;
      const g = G_rivet(0.0080);
      orientRivet(g, p[0], p[1], p[2], nx / nl, 0.3, nz / nl);
      rv.push(g);
    });
    // back seam rivets
    [0.3, 0.75, 1.2, -0.3, -0.75, -1.2].forEach(function (ang) {
      const p = loftPoint(cuirassRings, 1.452, ang, 0.004);
      const R = interpRing(cuirassRings, 1.452);
      const nx = Math.cos(ang) / R.rx, nz = Math.sin(ang) / R.rz;
      const nl = Math.hypot(nx, nz) || 1;
      const g = G_rivet(0.0080);
      orientRivet(g, p[0], p[1], p[2], nx / nl, 0.12, nz / nl);
      rv.push(g);
    });
    addW('Chest', 'brass', mergeGeos(rv), '흉갑 황동 리벳');
  }

  /* ─────────────────────── FAULD + BELT + TASSETS + SKIRT ─────────────────────── */
  // upper fauld lame (Spine)
  {
    const fr = [
      { y: 1.030, rx: 0.196, rz: 0.150, z: 0, n: 2.5 },
      { y: 1.062, rx: 0.189, rz: 0.143, z: 0, n: 2.5 },
      { y: 1.094, rx: 0.181, rz: 0.137, z: 0, n: 2.45 }
    ];
    addW('Spine', 'steel', G_loft(fr, 28, { uTile: 3, vTile: 0.9 }), '상부 파울드 라메');
    addW('Spine', 'steel', G_tube(ellipsePts(0, 1.031, 0, 0.197, 0.151, 30), 0.006, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 }), '파울드 테두리');
  }
  // belt (Pelvis)
  addW('Pelvis', 'leather', G_band({ a0: 0, a1: TAU, yTop: 1.098, yBot: 1.046, rxTop: 0.192, rzTop: 0.145, rxBot: 0.198, rzBot: 0.151, thick: 0.013, nu: 34, nv: 3, uTile: 7, vTile: 0.35 }), '가죽 벨트');
  // buckle + keeper + prong
  {
    const bk = G_frame(0.072, 0.056, 0.013, 0.016, 0.014);
    place(bk, -0.030, 1.072, 0.160, 0, -0.12, 0);
    addW('Pelvis', 'brass', bk, '벨트 버클');
    const pr = G_tube([[-0.044, 1.072, 0.168], [-0.028, 1.074, 0.174], [-0.012, 1.072, 0.168]], 0.0045, { seg: 8, rad: 5, uTile: 2, vTile: 1 });
    addW('Pelvis', 'brass', pr, '버클 꼬챙이');
    addW('Pelvis', 'leather', G_roundBox(0.030, 0.075, 0.012, 0.008, { bevel: 0.004, tile: 8 }).translate(0.048, 1.073, 0.152), '버클 고정 끈');
    // hanging belt tail
    addW('Pelvis', 'leather', G_sheet(function (u, v) {
      const x = -0.010 + (u - 0.5) * 0.040 - 0.045 * v;
      const y = 1.050 - v * 0.165;
      const z = 0.156 - 0.018 * v + 0.006 * Math.sin(u * 6);
      return [x, y + 0.01 * Math.sin(u * 5) * v, z];
    }, 4, 6, { uTile: 0.4, vTile: 1.2 }), '벨트 꼬리');
  }
  // diagonal hip strap (leather)
  addW('Pelvis', 'leather', G_tube([
    [0.142, 1.100, 0.100], [0.100, 1.072, 0.130], [0.042, 1.036, 0.147], [-0.020, 1.000, 0.152],
    [-0.080, 0.974, 0.140], [-0.132, 0.958, 0.114]
  ], 0.0105, { seg: 26, rad: 6, uTile: 5, vTile: 1 }), '사선 가죽 벨트');
  // pouches on his right hip (world x negative → viewer's left)
  function pouch(cx, cy, cz, yaw, w, h, d, label) {
    const body = G_roundBox(w, h, d, 0.014, { bevel: 0.008, tile: 7 });
    place(body, cx, cy, cz, 0, yaw, 0);
    addW('Pelvis', 'leather', body, label);
    // flap
    const flap = G_roundBox(w + 0.008, h * 0.46, 0.012, 0.010, { bevel: 0.005, tile: 8 });
    place(flap, 0, 0, 0);
    flap.translate(0, h * 0.30, d / 2 + 0.008);
    flap.rotateX(0.14);
    flap.rotateY(yaw);
    flap.translate(cx, cy, cz);
    addW('Pelvis', 'leather', flap, label + ' 덮개');
    // stud
    const st = G_rivet(0.009);
    st.translate(0, h * 0.10, d / 2 + 0.020);
    st.rotateY(yaw);
    st.translate(cx, cy, cz);
    addW('Pelvis', 'brass', st, label + ' 황동 단추');
  }
  pouch(-0.112, 0.995, 0.138, -0.55, 0.084, 0.098, 0.044, '가죽 주머니 (대)');
  pouch(-0.166, 0.984, 0.084, -0.95, 0.060, 0.078, 0.036, '가죽 주머니 (소)');

  // chainmail skirt
  addW('Pelvis', 'mail', G_loft([
    { y: 0.855, rx: 0.196, rz: 0.154, z: 0, n: 2.3 },
    { y: 0.920, rx: 0.192, rz: 0.150, z: 0, n: 2.3 },
    { y: 1.000, rx: 0.184, rz: 0.143, z: 0, n: 2.3 },
    { y: 1.060, rx: 0.176, rz: 0.137, z: 0, n: 2.3 }
  ], 28, { uTile: 3.4, vTile: 1.3 }), '체인메일 스커트');

  // tabard cloth panels (red center-left, navy to his left) — tattered
  function tabard(phiC, phiHalf, yTop, yBase, rxT, rzT, rxB, rzB, foldAmp, foldN, jag, label, mat, seed) {
    const g = G_sheet(function (u, v) {
      const phi = phiC + (u - 0.5) * 2 * phiHalf;
      const rx = lerp(rxT, rxB, v), rz = lerp(rzT, rzB, v);
      const jg = jag(u);
      const y = lerp(yTop, yBase + jg, v);
      const fold = foldAmp * (0.25 + 0.75 * v) * Math.sin(u * Math.PI * foldN + seed) * (0.65 + 0.35 * Math.sin(u * 19 + seed * 2));
      return [Math.sin(phi) * (rx + fold), y, Math.cos(phi) * (rz + fold)];
    }, 18, 9, {
      uTile: 1.5, vTile: 1.7,
      skip: function (u, v) { // ragged holes near the hem
        if (v < 0.72) return false;
        const h = Math.sin(u * 37 + seed * 3) * Math.sin(v * 21 + seed);
        return h > 0.78;
      }
    });
    addW('Pelvis', mat, g, label);
  }
  tabard(-0.14, 0.56, 1.052, 0.565, 0.186, 0.140, 0.202, 0.158, 0.015, 4.2, function (u) {
    return 0.018 + 0.045 * Math.pow(Math.abs(Math.sin(u * Math.PI * 4.6 + 0.5)), 3.0) + 0.010 * Math.sin(u * 29);
  }, '붉은 천 타바드 (찢어짐)', 'clothRed', 0.7);
  tabard(0.46, 0.38, 1.050, 0.655, 0.187, 0.141, 0.200, 0.157, 0.012, 3.4, function (u) {
    return 0.018 + 0.042 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.8 + 1.7)), 3.0) + 0.010 * Math.sin(u * 25 + 1);
  }, '남색 천 랩 (아래)', 'clothNavy', 1.9);
  // right side dark cloth strip
  tabard(-0.86, 0.30, 1.045, 0.70, 0.189, 0.143, 0.200, 0.157, 0.011, 3.0, function (u) {
    return 0.02 + 0.045 * Math.pow(Math.abs(Math.sin(u * Math.PI * 2.6 + 0.3)), 3.0);
  }, '암색 천 랩 (우측)', 'clothNavy', 3.1);

  // tassets: front pair + side pair (two lames each) with rims & rivets
  function tasset(a0, a1, label) {
    const mid = (a0 + a1) / 2, half = Math.abs(a1 - a0) / 2;
    // upper lame
    addW('Pelvis', 'steel', G_band({
      a0: a0, a1: a1, yTop: 1.050, yBot: 0.928, rxTop: 0.191, rzTop: 0.145, rxBot: 0.203, rzBot: 0.157,
      thick: 0.012, nu: 12, nv: 4, uTile: 1.3, vTile: 1.1
    }), label + ' 상단 라메');
    addW('Pelvis', 'steel', G_tube(bandRimPts(a0, a1, 0.928, 0.203, 0.157, 10, 0, 0), 0.0058, { seg: 20, rad: 6, uTile: 6, vTile: 1 }), label + ' 상단 테두리');
    // lower lame with pointed bottom
    const yBotFn = function (a) {
      const f = (a - mid) / half;
      return 0.806 + 0.026 * f * f;
    };
    addW('Pelvis', 'steel', G_band({
      a0: a0 + 0.05, a1: a1 - 0.05, yTop: 0.948, yBotFn: yBotFn, rxTop: 0.205, rzTop: 0.159, rxBot: 0.212, rzBot: 0.167,
      thick: 0.012, nu: 12, nv: 4, uTile: 1.3, vTile: 1.1
    }), label + ' 하단 라메');
    addW('Pelvis', 'steel', G_tube(bandRimPts(a0 + 0.05, a1 - 0.05, yBotFn, 0.212, 0.167, 10, 0, 0), 0.0058, { seg: 20, rad: 6, uTile: 6, vTile: 1 }), label + ' 하단 테두리');
    // rivets
    const rv = [];
    [0.2, 0.5, 0.8].forEach(function (f) {
      const a = lerp(a0, a1, f);
      const g = G_rivet(0.0075);
      orientRivet(g, Math.sin(a) * 0.203, 0.940, Math.cos(a) * 0.157, Math.sin(a), 0.08, Math.cos(a));
      rv.push(g);
      const g2 = G_rivet(0.0075);
      orientRivet(g2, Math.sin(a) * 0.212, 0.820 + 0.02 * Math.pow((a - mid) / half, 2), Math.cos(a) * 0.167, Math.sin(a), 0.08, Math.cos(a));
      rv.push(g2);
    });
    addW('Pelvis', 'brass', mergeGeos(rv), label + ' 리벳');
  }
  tasset(-0.66, -0.10, '우측 전방 태셋');
  tasset(0.10, 0.66, '좌측 전방 태셋');
  tasset(-1.42, -0.76, '우측 측면 태셋');
  tasset(0.76, 1.42, '좌측 측면 태셋');

  /* ─────────────────────── GORGET + SCARF (Chest) ─────────────────────── */
  addW('Chest', 'steel', G_loft([
    { y: 1.585, rx: 0.112, rz: 0.102, z: 0.002, n: 2.2 },
    { y: 1.625, rx: 0.104, rz: 0.098, z: 0.002, n: 2.1 },
    { y: 1.660, rx: 0.090, rz: 0.086, z: 0.002, n: 2.0 }
  ], 22, { uTile: 2.2, vTile: 0.7 }), '고르제 (목 갑옷)');
  addW('Chest', 'steel', G_tube(ellipsePts(0, 1.660, 0.002, 0.090, 0.086, 22), 0.0065, { closed: true, seg: 34, rad: 6, uTile: 6, vTile: 1 }), '고르제 테두리');

  // red scarf wrap around the neck
  addW('Chest', 'clothRed', G_loft([
    { y: 1.586, rx: 0.110, rz: 0.102, z: 0.004, n: 2.0, fn: function (a) { return 1 + 0.025 * Math.sin(a * 5 + 0.4); } },
    { y: 1.614, rx: 0.120, rz: 0.112, z: 0.003, n: 2.0, fn: function (a) { return 1 + 0.045 * Math.sin(a * 5 + 0.9); } },
    { y: 1.642, rx: 0.114, rz: 0.103, z: 0.002, n: 2.0, fn: function (a) { return 1 + 0.035 * Math.sin(a * 5 + 2.2); } },
    { y: 1.664, rx: 0.100, rz: 0.088, z: 0.002, n: 2.0 }
  ], 26, { uTile: 3, vTile: 0.9 }), '붉은 스카프 감김');
  // red scarf drape on breastplate
  addW('Chest', 'clothRed', G_sheet(function (u, v) {
    const w = lerp(0.155, 0.018, Math.pow(v, 1.5));
    const cx = lerp(-0.040, -0.062, v);
    const x = cx + (u - 0.5) * w;
    const y = lerp(1.612, 1.448, v);
    const R = interpRing(cuirassRings, y);
    const k = clamp(1 - Math.pow(x / R.rx, 2), 0, 1);
    let z = R.z + R.rz * Math.sqrt(k) + 0.014;
    z += 0.012 * Math.sin(u * Math.PI * 3 + v * 2.2) * (0.4 + 0.6 * v);
    return [x, y, z];
  }, 12, 7, { uTile: 0.9, vTile: 0.8 }), '붉은 스카프 드레이프');
  // navy scarf drape peeking to his left
  addW('Chest', 'clothNavy', G_sheet(function (u, v) {
    const w = lerp(0.095, 0.022, Math.pow(v, 1.4));
    const cx = lerp(0.050, 0.070, v);
    const x = cx + (u - 0.5) * w;
    const y = lerp(1.602, 1.498, v);
    const R = interpRing(cuirassRings, y);
    const k = clamp(1 - Math.pow(x / R.rx, 2), 0, 1);
    let z = R.z + R.rz * Math.sqrt(k) + 0.009;
    z += 0.010 * Math.sin(u * Math.PI * 2.6 + 1 + v * 2) * (0.4 + 0.6 * v);
    return [x, y, z];
  }, 10, 6, { uTile: 0.8, vTile: 0.7 }), '남색 스카프 드레이프');

  /* ─────────────────────── NECK + HEAD + FACE (v4.1 refined sculpt) ─────────────────────── */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.064, rz: 0.062, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.057, rz: 0.058, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.060, rz: 0.064, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'full', hairMat: 'hair', browMat: 'hair', irisMat: 'iris' });

  /* ─────────────────────── HELMET (on HelmetSocket) — refined visor slit ratio ─────────────────────── */
  addW('HelmetSocket', 'steel', G_smooth(G_loft([
    { y: 1.790, rx: 0.095, rz: 0.110, z: 0.004, n: 2.2 },
    { y: 1.822, rx: 0.100, rz: 0.115, z: 0.004, n: 2.25 },
    { y: 1.855, rx: 0.094, rz: 0.108, z: 0.003, n: 2.2 },
    { y: 1.885, rx: 0.076, rz: 0.090, z: 0.002, n: 2.1 },
    { y: 1.908, rx: 0.050, rz: 0.060, z: 0.001, n: 2.0 },
    { y: 1.922, rx: 0.016, rz: 0.020, z: 0.000, n: 2.0 }
  ], 26, { uTile: 2.2, vTile: 1.6, capTop: true }), { tag: 'helmetDome' }), '투구 돔');
  // crest / comb ridge
  addW('HelmetSocket', 'steel', G_tube([[0, 1.798, 0.112], [0, 1.848, 0.114], [0, 1.888, 0.090], [0, 1.925, 0.030], [0, 1.920, -0.038], [0, 1.878, -0.092], [0, 1.798, -0.098]], 0.0095, { seg: 26, rad: 7, uTile: 4, vTile: 1 }), '투구 능선 크레스트');
  // brim roll
  addW('HelmetSocket', 'steel', G_tube(ellipsePts(0, 1.792, 0.004, 0.096, 0.110, 26), 0.0045, { closed: true, seg: 40, rad: 6, uTile: 6, vTile: 1 }), '투구 챙 롤');
  // raised slotted visor band across the brow (peaked brim) — v4.1: taller 0.056 band, refined taper
  addW('HelmetSocket', 'steel', G_band({
    a0: -1.24, a1: 1.24, yTop: 1.860, yBot: 1.804, rxTop: 0.092, rzTop: 0.106, rxBot: 0.109, rzBot: 0.124,
    cz: 0.004, thick: 0.012, nu: 20, nv: 4, uTile: 1.6, vTile: 0.7
  }), '투구 바이저 밴드');
  // visor edges
  addW('HelmetSocket', 'steel', G_tube(bandRimPts(-1.24, 1.24, 1.804, 0.109, 0.124, 16, 0, 0.004), 0.0052, { seg: 26, rad: 6, uTile: 6, vTile: 1 }), '바이저 하단 테두리');
  addW('HelmetSocket', 'steel', G_tube(bandRimPts(-1.24, 1.24, 1.860, 0.092, 0.106, 16, 0, 0.004), 0.0044, { seg: 26, rad: 6, uTile: 6, vTile: 1 }), '바이저 상단 테두리');
  // brass eyebrow lip just above the slit row (elegant visor proportion)
  addW('HelmetSocket', 'brass', G_tube(bandRimPts(-0.66, 0.66, 1.8515, 0.0995, 0.1140, 14, 0, 0.004), 0.0034, { seg: 22, rad: 6, uTile: 6, vTile: 1 }), '바이저 황동 눈썹선');
  // central nasal ridge on the visor (splits the slit row into left/right breathing slots)
  addW('HelmetSocket', 'steel', G_taper([[0, 1.866, 0.106], [0, 1.856, 0.112], [0, 1.826, 0.1245], [0, 1.802, 0.1305]], function (t) {
    return 0.0068 * (0.72 + 0.36 * Math.sin(t * Math.PI));
  }, { seg: 10, rad: 6, uTile: 2, vTile: 0.6, capStart: true, capEnd: true }), '바이저 콧등 능선');
  // vertical slits: 5 slim tapered capsules, graduated heights (centre tallest), recessed dark
  {
    const slits = [];
    const aList = [-0.44, -0.22, 0.0, 0.22, 0.44];
    const hList = [0.026, 0.031, 0.035, 0.031, 0.026];
    aList.forEach(function (ang, k) {
      const h = hList[k];
      const g = G_taper([[0, -h / 2, 0], [0, -h * 0.12, 0], [0, h * 0.12, 0], [0, h / 2, 0]], function (t) {
        return 0.0029 * (0.42 + 0.66 * Math.sin(t * Math.PI));
      }, { seg: 6, rad: 5, capStart: true, capEnd: true });
      g.rotateY(ang);
      g.translate(Math.sin(ang) * 0.1078, 1.830, 0.004 + Math.cos(ang) * 0.1228);
      slits.push(g);
    });
    addW('HelmetSocket', 'dark', mergeGeos(slits), '바이저 슬릿 5 (슬림 캡슐)');
  }
  // cheek + neck guard wrap (open face)
  {
    const yBotFn = function (a) {
      const aa = Math.min(a, TAU - a); // distance from front
      const back = smooth(0.95, 2.2, aa);
      return 1.688 - 0.058 * back;
    };
    addW('HelmetSocket', 'steel', G_band({
      a0: 0.82, a1: TAU - 0.82, yTop: 1.796, yBotFn: yBotFn, rxTop: 0.096, rzTop: 0.111, rxBot: 0.090, rzBot: 0.106,
      cz: 0.003, thick: 0.012, nu: 26, nv: 5, uTile: 3.0, vTile: 0.9
    }), '볼가드 · 목가리개');
    addW('HelmetSocket', 'steel', G_tube(bandRimPts(0.82, TAU - 0.82, yBotFn, 0.090, 0.106, 22, 0, 0.003), 0.0052, { seg: 34, rad: 6, uTile: 8, vTile: 1 }), '볼가드 하단 테두리');
  }
  // temple pivot rivets + cheek rivets
  {
    const rv = [];
    [-1, 1].forEach(function (sgn) {
      const a = sgn * 1.12;
      const g = G_rivet(0.012);
      orientRivet(g, Math.sin(a) * 0.104, 1.836, 0.004 + Math.cos(a) * 0.119, Math.sin(a), 0.15, Math.cos(a));
      rv.push(g);
      [0.86, 1.18].forEach(function (aa) {
        const g2 = G_rivet(0.0075);
        orientRivet(g2, Math.sin(sgn * aa) * 0.096, 1.724, 0.003 + Math.cos(aa) * 0.111, Math.sin(sgn * aa), 0.05, Math.cos(aa));
        rv.push(g2);
      });
    });
    addW('HelmetSocket', 'brass', mergeGeos(rv), '투구 황동 리벳');
  }

  /* ─────────────────────── CAPE (3 joints, torn red) ─────────────────────── */
  function capePoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.250 + 0.085 * t + 0.02 * Math.sin(t * 5.0);
    let x = s * w;
    // pleats pinch the width a little
    x *= 1 - 0.045 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.6 + 0.7 + t * 1.5));
    let y = -t * 1.12;
    let z = -0.006 - 0.022 * t - 0.058 * t * t;
    z += 0.042 * Math.sin(t * Math.PI * 1.25 + 0.25) * (0.25 + 0.75 * t);
    const amp = 0.019 + 0.024 * t;
    z += amp * (Math.sin(s * 4.6 + 0.7 + t * 1.5) + 0.45 * Math.sin(s * 8.9 + 2.1 - t * 1.2));
    z -= 0.016 * Math.pow(Math.abs(s), 3) * t;
    // top gathers/wraps over the shoulders
    const topK = Math.max(0, 1 - t * 6);
    y += 0.055 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.040 * Math.pow(Math.abs(s), 2.6) * topK;
    // bottom edge wave
    y += 0.012 * Math.sin(u * Math.PI * 3.1) * Math.min(1, t);
    return [x, y, z];
  }
  // section 0 (Cape_0 local, offset 0)
  add('Cape_0', 'clothRed', G_sheet(function (u, v) {
    const t = lerp(0.0, 0.365, v);
    const p = capePoint(t, u);
    // ragged side edges near hem
    p[0] *= 1 - 0.05 * v * v * Math.abs(Math.sin(u * Math.PI * 2.5 + 0.3)) * Math.abs(2 * u - 1);
    return p;
  }, 26, 12, { uTile: 2.2, vTile: 1.5 }), '망토 상단 (Cape_0)');
  // section 1 (Cape_1 local y offset +0.34)
  add('Cape_1', 'clothRed', G_sheet(function (u, v) {
    const t = lerp(0.325, 0.70, v);
    const p = capePoint(t, u);
    p[1] += 0.34;
    p[0] *= 1 - 0.06 * v * Math.abs(Math.sin(u * Math.PI * 3.3 + 1.1)) * Math.abs(2 * u - 1);
    return p;
  }, 26, 12, { uTile: 2.2, vTile: 1.5, skip: function (u, v) {
    if (v < 0.55) return false;
    return Math.sin(u * 43 + 1.3) * Math.sin(v * 25) > 0.86 && v > 0.72;
  } }), '망토 중단 (Cape_1)');
  // section 2 (Cape_2 local y offset +0.68) — torn hem
  add('Cape_2', 'clothRed', G_sheet(function (u, v) {
    const tear = 0.05 + 0.14 * Math.pow(Math.abs(Math.sin(u * Math.PI * 4.4 + 0.8)), 0.8) + 0.055 * Math.abs(Math.sin(u * Math.PI * 9.5 + 2.0));
    const tend = 1.0 - tear;
    const t = lerp(0.66, tend, v);
    const p = capePoint(t, u);
    p[1] += 0.68;
    p[0] *= 1 - 0.09 * v * Math.abs(Math.sin(u * Math.PI * 4.1 + 0.2)) * Math.abs(2 * u - 1);
    return p;
  }, 30, 14, { uTile: 2.2, vTile: 1.7, skip: function (u, v) {
    if (v < 0.50) return false;
    return (Math.sin(u * 46 + 0.7) * Math.sin(v * 31 + 0.4) > 0.78 && v > 0.64) || (Math.sin(u * 21 + 2.4) * Math.sin(v * 17) > 0.85 && v > 0.8);
  } }), '망토 하단 · 찢어진 끝단 (Cape_2)');
  // collar roll across the shoulders (Cape_0)
  add('Cape_0', 'clothRed', G_tube([[-0.235, 0.044, 0.040], [-0.145, 0.058, 0.006], [-0.05, 0.050, -0.010], [0.05, 0.050, -0.010], [0.145, 0.058, 0.006], [0.235, 0.044, 0.040]], 0.020, { seg: 30, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ─────────────────────── SWORD (on R_SwordSocket) ─────────────────────── */
  {
    // grip (wrapped leather)
    const gripR = [];
    for (let i = 0; i <= 14; i++) {
      const y = lerp(0.102, -0.098, i / 14);
      const r = (i % 2 === 0) ? 0.0195 : 0.0175;
      gripR.push({ y: y, rx: r, rz: r * 1.24, n: 2.0 });
    }
    add('R_SwordSocket', 'leather', G_loft(gripR, 12, { uTile: 1.2, vTile: 1.6 }), '검 손잡이 (가죽 감김)');
    // pommel
    const pp = [[0.004, -0.038], [0.022, -0.034], [0.034, -0.020], [0.039, 0.0], [0.035, 0.020], [0.021, 0.032], [0.006, 0.038]];
    add('R_SwordSocket', 'steel', G_lathe(pp.map(function (p) { return [p[0], p[1] + 0.134]; }), 16, { uTile: 0.8, vTile: 0.5, az: 0.84, capTop: true, capBot: true }), '폼멜 (원반)');
    add('R_SwordSocket', 'brass', G_tube(ellipsePts(0, 0.102, 0, 0.021, 0.026, 12), 0.0055, { closed: true, seg: 20, rad: 5, uTile: 4, vTile: 1 }), '폼멜 황동 링');
    // crossguard (curved quillons)
    const gp = [
      [-0.152, -0.140], [-0.142, -0.116], [-0.078, -0.096], [-0.024, -0.090], [0.0, -0.084], [0.024, -0.090], [0.078, -0.096],
      [0.142, -0.116], [0.152, -0.140], [0.166, -0.126], [0.154, -0.094], [0.084, -0.074], [0.0, -0.068], [-0.084, -0.074],
      [-0.154, -0.094], [-0.166, -0.126]
    ];
    add('R_SwordSocket', 'steel', G_extrude(gp, { depth: 0.028, bevelT: 0.006, bevelS: 0.005, bevelSeg: 2, tile: 5 }), '크로스가드 (곡선 퀼런)');
    [-1, 1].forEach(function (sgn) {
      const s = G_sphere(0.017, 10, 8);
      s.translate(sgn * 0.156, -0.132, 0);
      add('R_SwordSocket', 'brass', s, '가드 볼 피니얼');
    });
    const collar = G_roundBox(0.056, 0.040, 0.036, 0.012, { bevel: 0.005, tile: 9 });
    collar.translate(0, -0.086, 0);
    add('R_SwordSocket', 'brass', collar, '가드 칼라');
    // blade with fuller
    const bdefs = [
      [-0.118, 0.047, 0.0130, 0.0],
      [-0.160, 0.044, 0.0125, 0.30],
      [-0.300, 0.039, 0.0115, 0.42],
      [-0.520, 0.034, 0.0100, 0.42],
      [-0.740, 0.028, 0.0088, 0.42],
      [-0.880, 0.021, 0.0074, 0.30],
      [-0.980, 0.014, 0.0055, 0.0],
      [-1.058, 0.0030, 0.0014, 0.0]
    ];
    const bladeR = bdefs.map(function (d) {
      const R = { y: d[0], rx: d[1], rz: d[2], n: 1.22 };
      if (d[3] > 0) {
        const fu = d[3];
        R.fn = function (a) {
          const s = Math.abs(Math.sin(a));
          const g = Math.max(0, (s - 0.78) / 0.22);
          return 1 - fu * g * g;
        };
      }
      return R;
    });
    add('R_SwordSocket', 'steel', G_loft(bladeR, 18, { uTile: 1, vTile: 4 }), '대검 검신 (풀러 홈)');
  }

  /* ─────────────────────── KITE SHIELD (on L_ShieldSocket) ─────────────────────── */
  {
    const shFn = function (u, v) {
      const s = (u - 0.5) * 2;
      const yc = lerp(0.370, -0.370, v);
      let wv;
      if (v < 0.36) wv = 0.230 * (0.93 + 0.07 * smooth(0, 0.36, v));
      else { const k = (v - 0.36) / 0.64; wv = 0.230 * Math.pow(Math.max(0, 1 - k * k), 0.88); }
      const x = s * wv;
      let y = yc - 0.036 * s * s * Math.pow(Math.max(0, 1 - v * 2.5), 2);
      let z = 0.028 - 0.046 * Math.pow(x / 0.23, 2) - 0.016 * Math.pow(v, 1.6);
      return [x, y, z];
    };
    // wooden face (thick patch)
    add('L_ShieldSocket', 'wood', G_patch(function (u, v) { return shFn(u, v); }, 20, 26, { thick: 0.024, uTile: 1.0, vTile: 1.5 }), '카이트 쉴드 목판');
    // steel rim following the outline (closed loop)
    const rim = [];
    for (let i = 0; i <= 10; i++) rim.push(shFn(0.015, i / 10 * 0.995));       // left edge top→tip
    for (let i = 10; i >= 0; i--) rim.push(shFn(0.985, i / 10 * 0.995));       // right edge tip→top
    for (let i = 1; i <= 8; i++) rim.push(shFn(1 - i / 9, 0.012));              // top edge right→left
    const rimPts = rim.map(function (p) { return [p[0], p[1], p[2] + 0.002]; });
    add('L_ShieldSocket', 'steel', G_tube(rimPts, 0.0145, { closed: true, seg: 70, rad: 8, uTile: 12, vTile: 1 }), '쉴드 철제 테두리');
    // rim rivets
    {
      const rv = [];
      const sample = [[0.08, 0.08], [0.08, 0.24], [0.08, 0.40], [0.10, 0.56], [0.15, 0.72], [0.28, 0.84], [0.45, 0.93],
        [0.92, 0.08], [0.92, 0.24], [0.92, 0.40], [0.90, 0.56], [0.85, 0.72], [0.72, 0.84], [0.55, 0.93],
        [0.30, 0.035], [0.52, 0.02], [0.74, 0.035]];
      sample.forEach(function (uv) {
        const p = shFn(uv[0], uv[1]);
        // push slightly inward from the edge & out of face
        const p2 = shFn(lerp(0.5, uv[0], 0.90), lerp(0.45, uv[1], 0.93));
        const g = G_rivet(0.0095);
        orientRivet(g, p2[0], p2[1], p2[2] + 0.013, p2[0] * 0.4, 0, 1);
        rv.push(g);
      });
      add('L_ShieldSocket', 'brass', mergeGeos(rv), '쉴드 테두리 리벳');
    }
    // central steel boss (dome) + ring
    {
      const bp = [[0.070, 0], [0.070, 0.009], [0.061, 0.026], [0.044, 0.041], [0.021, 0.048], [0.002, 0.050]];
      const boss = G_lathe(bp, 20, { uTile: 1.2, vTile: 0.8, capTop: true });
      boss.rotateX(Math.PI / 2); // +Y → +Z
      boss.translate(0, 0.035, 0.056);
      add('L_ShieldSocket', 'steel', boss, '쉴드 중앙 보스');
      const ring = G_torus(0.083, 0.011, 7, 26);
      ring.translate(0, 0.035, 0.054);
      add('L_ShieldSocket', 'steel', ring, '보스 링');
      const rv = [];
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + 0.3;
        const g = G_rivet(0.008);
        orientRivet(g, Math.sin(a) * 0.102, 0.035 + Math.cos(a) * 0.102, 0.054, 0, 0, 1);
        rv.push(g);
      }
      add('L_ShieldSocket', 'brass', mergeGeos(rv), '보스 황동 리벳');
    }
    // back straps (leather) + face bolts
    {
      add('L_ShieldSocket', 'leather', G_tube([[-0.175, 0.075, 0.004], [-0.09, 0.085, -0.006], [0, 0.060, 0.004], [0.09, 0.085, -0.006], [0.175, 0.075, 0.004]], 0.013, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '쉴드 팔 스트랩 (뒤)');
      add('L_ShieldSocket', 'leather', G_tube([[0.010, -0.030, 0.000], [0.055, -0.010, -0.032], [0.060, 0.050, -0.030], [0.030, 0.085, -0.008], [0.000, 0.040, 0.004]], 0.011, { seg: 18, rad: 6, uTile: 4, vTile: 1 }), '쉴드 손잡이 스트랩');
      const bolts = [];
      [[-0.165, 0.80], [-0.118, 0.80], [0.118, 0.80], [0.165, 0.80]].forEach(function (uv) {
        const p = shFn((uv[0] / 0.5) + 0.5, uv[1]);
        const g = G_rivet(0.0088);
        orientRivet(g, p[0], p[1], p[2] + 0.012, p[0] * 0.6, 0, 1);
        bolts.push(g);
      });
      add('L_ShieldSocket', 'brass', mergeGeos(bolts), '스트랩 고정 볼트');
    }
  }

  /* limbs (arms, pauldrons, legs, feet) — built left, mirrored right */
  CHAR._limbs(add, addW);
};
