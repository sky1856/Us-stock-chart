/* 다크초코 3D 엔진 v4.1 — ASSASSIN (암살자): 흑철 경갑 · 두건과 얼굴 가리개 · 찢긴 어둠 망토 · 쌍단검 (23관절 + 5소켓 공통 리그) */
'use strict';

CHAR.build_assassin = function (rig, add, addW) {
  const JW = rig.JW;

  /* ═══════════════════════ TORSO — fitted dark leather cuirass + dark-steel chest plate ═══════════════════════ */
  const bodyRings = [
    { y: 1.050, rx: 0.160, rz: 0.124, z: 0.000, n: 2.4 },
    { y: 1.100, rx: 0.164, rz: 0.127, z: 0.000, n: 2.4 },
    { y: 1.180, rx: 0.172, rz: 0.134, z: 0.003, n: 2.45 },
    { y: 1.280, rx: 0.184, rz: 0.144, z: 0.006, n: 2.5 },
    { y: 1.380, rx: 0.194, rz: 0.151, z: 0.008, n: 2.5 },
    { y: 1.470, rx: 0.194, rz: 0.147, z: 0.006, n: 2.45 },
    { y: 1.540, rx: 0.176, rz: 0.134, z: 0.003, n: 2.35 },
    { y: 1.588, rx: 0.130, rz: 0.104, z: 0.000, n: 2.15 },
    { y: 1.612, rx: 0.100, rz: 0.086, z: 0.000, n: 2.0 }
  ];
  addW('Chest', 'leatherDark', G_loft(bodyRings, 28, { uTile: 3.0, vTile: 4.2 }), '흑가죽 몸통 갑옷');
  // dark-steel chest plate (V-neck cut)
  addW('Chest', 'steelDark', G_band({
    a0: -0.94, a1: 0.94, yTopFn: function (a) { return 1.530 - 0.070 * Math.exp(-a * a * 3.2) + 0.014 * Math.pow(Math.abs(a) / 0.94, 2);
    },
    yBotFn: function (a) { return 1.215 + 0.045 * Math.pow(Math.abs(a) / 0.94, 1.8); },
    rxTop: 0.190, rzTop: 0.149, rxBot: 0.178, rzBot: 0.138, thick: 0.013, nu: 24, nv: 6, uTile: 2.4, vTile: 1.6
  }), '흑철 흉판 (브이넥)');
  addW('Chest', 'steelDark', G_tube(function () {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const a = lerp(-0.94, 0.94, i / 18);
      const yT = 1.530 - 0.070 * Math.exp(-a * a * 3.2) + 0.014 * Math.pow(Math.abs(a) / 0.94, 2);
      pts.push([Math.sin(a) * 0.191, yT, 0.004 + Math.cos(a) * 0.150]);
    }
    return pts;
  }(), 0.0058, { seg: 24, rad: 6, uTile: 6, vTile: 1 }), '흉판 상단 테두리');
  addW('Chest', 'steelDark', G_tube(bandRimPts(-0.94, 0.94, function (a) { return 1.215 + 0.045 * Math.pow(Math.abs(a) / 0.94, 1.8); }, 0.179, 0.139, 16, 0, 0.004), 0.0058, { seg: 24, rad: 6, uTile: 6, vTile: 1 }), '흉판 하단 테두리');
  // brass accent rivets on the chest plate corners
  {
    const rv = [];
    [-0.72, 0.72].forEach(function (a) {
      [[1.50, 0.189, 0.148], [1.25, 0.181, 0.141]].forEach(function (d) {
        const g = G_rivet(0.0078);
        orientRivet(g, Math.sin(a) * d[1], d[0], 0.004 + Math.cos(a) * d[2], Math.sin(a), 0.1, Math.cos(a));
        rv.push(g);
      });
    });
    addW('Chest', 'brass', mergeGeos(rv), '흉판 황동 리벳');
  }
  // shoulder harness straps (leather) over the upper chest to the back
  [-1, 1].forEach(function (sgn) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const v = i / 10;
      const a = lerp(-0.52, 0.52, v) + (sgn < 0 ? Math.PI : 0);
      const y = 1.556 + 0.050 * Math.sin(v * Math.PI);
      const R = interpRing(bodyRings, Math.min(1.588, y));
      pts.push([Math.sin(a) * (R.rx + 0.010), Math.min(1.606, y + 0.004), (R.z || 0) + Math.cos(a) * (R.rz + 0.010)]);
    }
    addW('Chest', 'leatherDark', G_taper(pts, function (t) { return 0.014 * (0.85 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 7, uTile: 3, vTile: 0.8, capStart: true, capEnd: true }), '어깨 하네스 가죽 끈');
    // strap buckles on the front
    const pb = [sgn * 0.112, 1.545, 0.126];
    const bk = G_frame(0.032, 0.028, 0.007, 0.010, 0.006);
    place(bk, pb[0], pb[1], pb[2], 0.32, sgn * 0.6, 0);
    addW('Chest', 'brass', bk, '하네스 버클');
  });

  /* ═══════════════════════ NECK SCARF (clothBlack) + collar ═══════════════════════ */
  addW('Chest', 'clothBlack', G_loft([
    { y: 1.565, rx: 0.114, rz: 0.104, z: 0.004, n: 2.05, fn: function (a) { return 1 + 0.030 * Math.sin(a * 5 + 0.4); } },
    { y: 1.600, rx: 0.124, rz: 0.114, z: 0.003, n: 2.05, fn: function (a) { return 1 + 0.050 * Math.sin(a * 5 + 0.9); } },
    { y: 1.636, rx: 0.118, rz: 0.106, z: 0.002, n: 2.0, fn: function (a) { return 1 + 0.040 * Math.sin(a * 4 + 2.2); } },
    { y: 1.662, rx: 0.100, rz: 0.090, z: 0.002, n: 2.0 }
  ], 26, { uTile: 3.0, vTile: 0.9 }), '어둠 스카프 감김');
  // dangling scarf tail over the left shoulder
  addW('Chest', 'clothBlack', G_sheet(function (u, v) {
    const w = lerp(0.070, 0.030, v);
    const cx = 0.115 + 0.020 * v;
    const x = cx + (u - 0.5) * w;
    const y = lerp(1.640, 1.330, v);
    const R = interpRing(bodyRings, Math.max(1.07, Math.min(1.50, y)));
    const k = clamp(1 - Math.pow((x - 0.06) / (R.rx + 0.06), 2), 0.2, 1);
    return [x, y, (R.z || 0) + R.rz * Math.sqrt(k) + 0.022 + 0.010 * Math.sin(u * 5 + v * 6)];
  }, 6, 8, { uTile: 0.8, vTile: 1.2 }), '스카프 자락 (왼 어깨)');

  /* ═══════════════════════ WAIST — leather band · belt · pouches · throwing knives (Spine/Pelvis) ═══════════════════════ */
  addW('Spine', 'leatherDark', G_loft([
    { y: 1.010, rx: 0.172, rz: 0.134, n: 2.4 },
    { y: 1.055, rx: 0.168, rz: 0.130, n: 2.4 },
    { y: 1.098, rx: 0.164, rz: 0.127, n: 2.4 }
  ], 26, { uTile: 3.0, vTile: 0.9 }), '복부 가죽 갑옷 (Spine)');
  // layered leather lame rings on the abdomen
  [1.048, 1.016].forEach(function (y, i) {
    addW('Spine', 'leatherDark', G_tube(ellipsePts(0, y, 0, 0.176 + i * 0.004, 0.137 + i * 0.004, 24), 0.0055, { closed: true, seg: 36, rad: 6, uTile: 8, vTile: 1 }), '복부 가죽 라메 테');
  });
  addW('Pelvis', 'leatherDark', G_band({
    a0: 0, a1: TAU, yTop: 1.086, yBot: 1.040, rxTop: 0.176, rzTop: 0.137, rxBot: 0.181, rzBot: 0.141,
    thick: 0.013, nu: 32, nv: 3, uTile: 7, vTile: 0.3
  }), '허리 가죽 벨트');
  CHAR._buckle(addW, 'Pelvis', 0.0, 1.062, 0.150, 0, 0.062, 0.050, 'steelDark', 'steelDark', '벨트 버클');
  // belt studs
  {
    const rv = [];
    [-0.55, -0.30, 0.30, 0.55, 1.1, -1.1, 2.2, -2.2].forEach(function (a) {
      const g = G_rivet(0.0072);
      orientRivet(g, Math.sin(a) * 0.179, 1.063, Math.cos(a) * 0.139, Math.sin(a), 0.1, Math.cos(a));
      rv.push(g);
    });
    addW('Pelvis', 'brass', mergeGeos(rv), '벨트 황동 스터드');
  }
  CHAR._pouch(addW, 'Pelvis', -0.128, 0.996, 0.108, -0.72, 0.070, 0.084, 0.040, 'leatherDark', 'steelDark', '가죽 주머니 (우)');
  CHAR._pouch(addW, 'Pelvis', 0.132, 0.998, 0.100, 0.78, 0.054, 0.070, 0.034, 'leatherDark', 'steelDark', '가죽 주머니 (좌)');
  // two throwing knives tucked at the back of the belt
  [-0.16, 0.16].forEach(function (x) {
    const hilt = G_taper([[x * 0.6, 1.080, -0.146], [x * 0.8, 1.125, -0.150], [x, 1.165, -0.148]], function (t) { return 0.011 * (0.8 + 0.3 * t); }, { seg: 8, rad: 6, uTile: 1.2, vTile: 0.4, capStart: true, capEnd: true });
    addW('Pelvis', 'leatherDark', hilt, '투척 나이프 손잡이');
    const pom = G_sphere(0.0115, 8, 6); pom.translate(x, 1.170, -0.148);
    addW('Pelvis', 'brass', pom, '투척 나이프 폼멜');
    void hilt; void pom;
  });

  /* ═══════════════════════ TABARD + TASSETS ═══════════════════════ */
  // front & back dark cloth tabard with pointed hem
  addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
    const phi = (u - 0.5) * 1.15;
    const rx = lerp(0.176, 0.198, v), rz = lerp(0.137, 0.156, v);
    const y = lerp(1.046, 0.640 + 0.085 * Math.pow(Math.abs(2 * u - 1), 1.6) + 0.014 * Math.sin(u * 13), v);
    const fold = 0.010 * (0.3 + 0.7 * v) * Math.sin(u * 11 + v * 2);
    return [Math.sin(phi) * (rx + fold), y, Math.cos(phi) * (rz + fold)];
  }, 14, 8, { uTile: 1.4, vTile: 1.5, skip: function (u, v) { if (v < 0.78) return false; return Math.sin(u * 37 + 0.8) * Math.sin(v * 22) > 0.80; } }), '앞 어둠 천 타바드 (찢김)');
  addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
    const phi = Math.PI + (u - 0.5) * 1.15;
    const rx = lerp(0.176, 0.198, v), rz = lerp(0.137, 0.156, v);
    const y = lerp(1.046, 0.660 + 0.075 * Math.pow(Math.abs(2 * u - 1), 1.6) + 0.012 * Math.sin(u * 12), v);
    const fold = 0.010 * (0.3 + 0.7 * v) * Math.sin(u * 10 + v * 2);
    return [Math.sin(phi) * (rx + fold), y, Math.cos(phi) * (rz + fold)];
  }, 14, 8, { uTile: 1.4, vTile: 1.5, skip: function (u, v) { if (v < 0.74) return false; return Math.sin(u * 31 + 1.8) * Math.sin(v * 20) > 0.78; } }), '뒤 어둠 천 타바드 (찢김)');
  // leather tassets at the sides (two lames)
  [1, -1].forEach(function (sgn) {
    const a0 = sgn > 0 ? 0.95 : -1.95, a1 = sgn > 0 ? 1.95 : -0.95;
    addW('Pelvis', 'leatherDark', G_band({
      a0: a0, a1: a1, yTop: 1.044, yBot: 0.912, rxTop: 0.178, rzTop: 0.139, rxBot: 0.192, rzBot: 0.152,
      thick: 0.012, nu: 14, nv: 4, uTile: 1.5, vTile: 1.0
    }), '측면 가죽 태셋 (상)');
    const mid = (a0 + a1) / 2, half = Math.abs(a1 - a0) / 2;
    const yBotFn = function (a) { const f = (a - mid) / half; return 0.790 + 0.030 * f * f; };
    addW('Pelvis', 'leatherDark', G_band({
      a0: a0 + 0.06, a1: a1 - 0.06, yTop: 0.934, yBotFn: yBotFn, rxTop: 0.194, rzTop: 0.154, rxBot: 0.202, rzBot: 0.162,
      thick: 0.012, nu: 14, nv: 4, uTile: 1.5, vTile: 1.0
    }), '측면 가죽 태셋 (하)');
    addW('Pelvis', 'steelDark', G_tube(bandRimPts(a0 + 0.06, a1 - 0.06, yBotFn, 0.203, 0.163, 12, 0, 0), 0.0058, { seg: 22, rad: 6, uTile: 6, vTile: 1 }), '태셋 흑철 테두리');
    const rv = [];
    [0.25, 0.5, 0.75].forEach(function (f) {
      const a = lerp(a0, a1, f);
      const g = G_rivet(0.0072);
      orientRivet(g, Math.sin(a) * 0.194, 0.928, Math.cos(a) * 0.154, Math.sin(a), 0.08, Math.cos(a));
      rv.push(g);
    });
    addW('Pelvis', 'brass', mergeGeos(rv), '태셋 리벳');
  });

  /* ═══════════════════════ NECK + HEAD + MASK + HOOD (HelmetSocket) ═══════════════════════ */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.060, rz: 0.058, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.055, rz: 0.056, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.057, rz: 0.061, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'none', hairMat: 'hair', browMat: 'hair', irisMat: 'iris', eyeShadow: false });
  // cloth face mask (nose bridge → neck), wrapping the lower face
  addW('Head', 'clothBlack', G_patch(function (u, v) {
    const phi = (u - 0.5) * 2.9;
    const ap = Math.abs(phi);
    const yTop = 1.7625 + 0.014 * Math.pow(ap / 1.45, 2) - 0.004 * Math.cos(ap * 7.5);
    const yBot = 1.620 - 0.006 * ap;
    const y = lerp(yTop, yBot, v);
    const nose = 0.024 * Math.exp(-phi * phi * 15) * smooth(0.0, 0.20, v) * (1 - smooth(0.42, 0.72, v));
    const bulge = Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.6);
    const rx = 0.0805 + 0.0075 * bulge * 0.5 + 0.009 * smooth(0.30, 0.85, v) - 0.014 * smooth(0.80, 1.0, v);
    const rz = 0.0960 + 0.010 * bulge * 0.5 + 0.010 * smooth(0.25, 0.8, v) - 0.012 * smooth(0.82, 1.0, v);
    const wave = 0.0028 * Math.sin(v * 16 + phi * 3) * (0.3 + 0.7 * v);
    return [Math.sin(phi) * (rx + wave), y, 0.016 + Math.cos(phi) * (rz + nose + wave)];
  }, 24, 10, {
    thick: 0.008,
    thickFn: function (u, v) { return (0.45 + 0.55 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.38)) * (0.7 + 0.3 * v); },
    uTile: 1.5, vTile: 1.1, flip: false
  }), '얼굴 가리개 (마스크)');
  // top rim of the mask (leather cord at the nose bridge)
  addW('Head', 'leatherDark', G_taper([[-0.070, 1.784, 0.062], [-0.045, 1.767, 0.092], [-0.018, 1.760, 0.106], [0, 1.759, 0.110], [0.018, 1.760, 0.106], [0.045, 1.767, 0.092], [0.070, 1.784, 0.062]], function (t) { return 0.0040 * (0.8 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 6, uTile: 2, vTile: 0.4, capStart: true, capEnd: true }), '마스크 윗 끈');
  // dark brow wrap / eye shadow band across the brow (assassin's glare)
  addW('Head', 'darkSoft', G_sphere(0.016, 10, 8).scale(1.75, 0.50, 0.50).translate(0, 1.8005, 0.0995), '눈두덩 그늘 띠');

  // hood (clothBlack), low over the brow, sleek crown, short drooping peak
  {
    const aOpen = 1.02;
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.60, v);
      const aS = aOpen - 0.42 * k;
      const a = lerp(aS, TAU - aS, u);
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.824;
      const yBot = 1.515 + 0.100 * edge;
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.042 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);   /* v4.2 — hood rim rounding (3/4 view) */
      const rx = lerp(0.090, lerp(0.118, 0.115, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.104, lerp(0.130, 0.126, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.026 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    addW('HelmetSocket', 'clothBlack', G_patch(hoodFn, 32, 10, {
      thick: 0.015, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); },
      uTile: 2.8, vTile: 2.0, flip: true
    }), '두건 (옆·뒤)');
    // inner hood shadow
    addW('HelmetSocket', 'darkSoft', G_sphere(0.094, 12, 10).scale(1.02, 1.06, 0.50).translate(0, 1.77, -0.018), '두건 안쪽 그늘');
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    addW('HelmetSocket', 'clothBlack', G_taper(rimPts, function (t) { return 0.0115 * (0.8 + 0.32 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 7, vTile: 1.4, capStart: true, capEnd: true }), '두건 얼굴 테두리 롤');
    // sleek crown — v4.2 rounded cosine dome (pure-ellipse sections, 10 rings)
    addW('HelmetSocket', 'clothBlack', G_smooth(G_loft(CHAR.hoodCrownRings(1.812, 1.940, 0.098, 0.112, 0.016, -0.062, 10), 30, { uTile: 2.4, vTile: 1.5, capTop: true }), { tag: 'hood' }), '두건 정수리 (라운딩)');
    // short drooping hood tail
    addW('HelmetSocket', 'clothBlack', G_taper([[0, 1.908, -0.058], [0, 1.916, -0.128], [0, 1.892, -0.190], [0, 1.846, -0.226]], function (t) {
      return 0.036 * (1 - 0.85 * Math.pow(t, 1.15)) + 0.005;
    }, { seg: 12, rad: 8, uTile: 2.2, vTile: 1.2, capStart: true, capEnd: true }), '두건 꼬리');
    // dark-steel brow band + brass assassin sigil
    addW('HelmetSocket', 'steelDark', G_torus(0.096, 0.0062, 6, 26).rotateX(Math.PI / 2).scale(1.0, 1.0, 1.12).translate(0, 1.826, 0.010), '두건 흑철 이마 띠');
    const sig = G_sphere(0.0105, 8, 6); sig.scale(1.0, 1.3, 0.5); sig.translate(0, 1.828, 0.121);
    addW('HelmetSocket', 'brass', sig, '암살자 문장 (이마)');
  }

  /* ═══════════════════════ TATTERED SHADOW CLOAK (Cape_0 → Cape_1 → Cape_2) ═══════════════════════ */
  function shCapePoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.205 + 0.072 * t + 0.016 * Math.sin(t * 5.0);
    let x = s * w;
    x *= 1 - 0.055 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.2 + 0.4 + t * 1.4));
    let y = -t * 0.90;
    let z = -0.010 - 0.020 * t - 0.070 * t * t;
    z += 0.032 * Math.sin(t * Math.PI * 1.2 + 0.2) * (0.3 + 0.7 * t);
    const amp = 0.014 + 0.022 * t;
    z += amp * (Math.sin(s * 4.4 + 0.4 + t * 1.4) + 0.42 * Math.sin(s * 8.6 + 1.9 - t * 1.1));
    z -= 0.012 * Math.pow(Math.abs(s), 3) * t;
    const topK = Math.max(0, 1 - t * 7);
    y += 0.048 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.036 * Math.pow(Math.abs(s), 2.6) * topK;
    return [x, y, z];
  }
  add('Cape_0', 'clothBlack', G_sheet(function (u, v) {
    const t = lerp(0.0, 0.37, v);
    const p = shCapePoint(t, u);
    p[0] *= 1 - 0.048 * v * v * Math.abs(Math.sin(u * Math.PI * 2.4 + 0.3)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 10, { uTile: 2.0, vTile: 1.3 }), '어둠 망토 상단 (Cape_0)');
  add('Cape_1', 'clothBlack', G_sheet(function (u, v) {
    const t = lerp(0.335, 0.705, v);
    const p = shCapePoint(t, u);
    p[1] += 0.34;
    p[0] *= 1 - 0.065 * v * Math.abs(Math.sin(u * Math.PI * 3.1 + 1.0)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 10, { uTile: 2.0, vTile: 1.3, skip: function (u, v) {
    if (v < 0.55) return false;
    return Math.sin(u * 41 + 1.2) * Math.sin(v * 24) > 0.84 && v > 0.7;
  } }), '어둠 망토 중단 (Cape_1)');
  add('Cape_2', 'clothBlack', G_sheet(function (u, v) {
    const tear = 0.10 + 0.20 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.6 + 0.4)), 0.8) + 0.06 * Math.abs(Math.sin(u * Math.PI * 8.4 + 1.3));
    const tend = 1.0 - tear;
    const t = lerp(0.665, tend, v);
    const p = shCapePoint(t, u);
    p[1] += 0.68;
    p[0] *= 1 - 0.10 * v * Math.abs(Math.sin(u * Math.PI * 3.8 + 0.2)) * Math.abs(2 * u - 1);
    return p;
  }, 28, 12, { uTile: 2.0, vTile: 1.5, skip: function (u, v) {
    if (v < 0.42) return false;
    return (Math.sin(u * 44 + 0.8) * Math.sin(v * 30 + 0.5) > 0.72 && v > 0.55) || (Math.sin(u * 19 + 2.2) * Math.sin(v * 16) > 0.80 && v > 0.72);
  } }), '어둠 망토 하단 (찢긴 끝단, Cape_2)');
  add('Cape_0', 'clothBlack', G_tube([[-0.215, 0.044, 0.030], [-0.135, 0.056, 0.000], [-0.05, 0.050, -0.014], [0.05, 0.050, -0.014], [0.135, 0.056, 0.000], [0.215, 0.044, 0.030]], 0.018, { seg: 28, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ═══════════════════════ SHOULDERS · ARMS · LEGS ═══════════════════════ */
  CHAR.buildLeatherPauldron(add, addW, { mat: 'leatherDark', trim: 'steelDark', label: '암살자 가죽 견갑' });
  // small dark-steel shoulder blades on top of the leather caps
  [-1, 1].forEach(function (sgn) {
    const cx = sgn * 0.212, cy = 1.566, cz = 0.004;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.55 + 0.62 * smooth(-0.35, 0.85, Math.cos(a));
      const lam = v * lamMax;
      return [cx + 0.085 * Math.sin(lam) * Math.cos(a) * sgn, cy + 0.060 * Math.cos(lam), cz + 0.092 * Math.sin(lam) * Math.sin(a)];
    };
    const g = G_smooth(G_patch(capFn, 18, 6, { thick: 0.010, uTile: 1.3, vTile: 0.9, flip: sgn < 0 }), { tag: 'pauldron' });
    addW(sgn > 0 ? 'L_PauldronSocket' : 'R_PauldronSocket', 'steelDark', g, '흑철 어깨 판');
  });
  CHAR.buildSoftArm(add, addW, {
    sleeveMat: 'leatherDark', foreMat: 'leatherDark', bracerMat: 'steelDark', strapMat: 'clothBlack',
    handMat: 'leatherDark', sleeveEnd: -0.24, bracer: true, handCurl: 1.0, handLabel: '가죽 장갑 손등', armBand: true
  });
  CHAR.buildSoftLeg(add, addW, {
    pantsMat: 'clothBlack', bootMat: 'leatherDark', strapMat: 'leatherDark', soleMat: 'leatherDark',
    tallBoot: true, bootCuff: true, kneePad: true, kneeMat: 'steelDark', toeCap: 'steelDark', thighStrap: true
  });

  /* ═══════════════════════ TWIN CURVED DAGGERS (R_SwordSocket · L_ShieldSocket) ═══════════════════════ */
  function buildDagger(mirror) {
    function put(mat, geo, name) {
      const g = mirror ? mirrorGeoX(geo) : geo;
      add(mirror ? 'L_ShieldSocket' : 'R_SwordSocket', mat, g, name);
    }
    // grip (wrapped leather) — +Y pommel direction, blade along −Y curving toward +Z
    put('leatherDark', G_loft([
      { y: -0.088, rx: 0.0140, rz: 0.0190, n: 2.3 },
      { y: -0.050, rx: 0.0152, rz: 0.0212, n: 2.4 },
      { y: 0.010, rx: 0.0152, rz: 0.0212, n: 2.4 },
      { y: 0.058, rx: 0.0145, rz: 0.0200, n: 2.3 },
      { y: 0.086, rx: 0.0130, rz: 0.0180, n: 2.2 }
    ], 14, { uTile: 1.4, vTile: 1.3 }), '단검 손잡이 (가죽 감김)');
    // grip wrap rings
    [-0.060, -0.022, 0.016, 0.052].forEach(function (y) {
      put('clothBlack', G_torus(0.0160, 0.0032, 5, 14).rotateX(Math.PI / 2).scale(1.0, 1.0, 1.25).translate(0, y, 0), '손잡이 감개 링');
    });
    // pommel (brass teardrop)
    put('brass', G_taper([[0, 0.082, 0], [0, 0.112, 0], [0, 0.138, 0]], function (t) { return 0.0165 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.9) + 0.004; }, { seg: 10, rad: 8, uTile: 1.0, vTile: 0.6, capStart: true, capEnd: true }), '단검 폼멜 (황동)');
    // crossguard (curved, dark steel)
    put('steelDark', G_roundBox(0.096, 0.024, 0.030, 0.008, { bevel: 0.004, tile: 8 }).rotateZ(0).translate(0, -0.096, 0.002), '단검 가드 (흑철)');
    put('brass', G_sphere(0.011, 8, 6).scale(1.0, 1.0, 0.9).translate(0.050, -0.096, 0.002), '가드 끝 장식 (우)');
    put('brass', G_sphere(0.011, 8, 6).scale(1.0, 1.0, 0.9).translate(-0.050, -0.096, 0.002), '가드 끝 장식 (좌)');
    // curved kukri-style blade — lenticular cross-section, sweeping forward (+Z)
    put('steelDark', G_loft([
      { y: -0.104, rx: 0.0078, rz: 0.0180, n: 1.55, z: 0.002 },
      { y: -0.150, rx: 0.0074, rz: 0.0250, n: 1.55, z: 0.006 },
      { y: -0.230, rx: 0.0066, rz: 0.0290, n: 1.55, z: 0.012 },
      { y: -0.310, rx: 0.0055, rz: 0.0240, n: 1.50, z: 0.004 },
      { y: -0.375, rx: 0.0040, rz: 0.0140, n: 1.45, z: -0.014 },
      { y: -0.415, rx: 0.0012, rz: 0.0022, n: 1.35, z: -0.034 }
    ], 16, { uTile: 0.8, vTile: 1.8 }), '곡선 단검 검신 (쿠크리형)');
    // fuller groove line (brass inlay) along the blade spine
    put('brass', G_taper([[0, -0.112, -0.012], [0, -0.170, -0.014], [0, -0.245, -0.008], [0, -0.310, -0.014]], function (t) { return 0.0026 * (0.7 + 0.4 * Math.sin(t * Math.PI)); }, { seg: 10, rad: 5, uTile: 0.5, vTile: 1.2, capStart: true, capEnd: true }), '검신 황동 상감선');
  }
  buildDagger(false);
  buildDagger(true);
};
