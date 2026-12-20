/* 다크초코 3D 엔진 v4.1 — shared soft-parts builders: cloth/leather arms, hands, legs, boots, pouch, straps */
'use strict';

/* pouch (leather box + flap + stud) mounted in world-rest coords on a node */
CHAR._pouch = function (addW, node, cx, cy, cz, yaw, w, h, d, matL, matStud, label) {
  matL = matL || 'leather'; matStud = matStud || 'brass';
  const body = G_roundBox(w, h, d, 0.014, { bevel: 0.008, tile: 7 });
  place(body, cx, cy, cz, 0, yaw, 0);
  addW(node, matL, body, label);
  const flap = G_roundBox(w + 0.008, h * 0.46, 0.012, 0.010, { bevel: 0.005, tile: 8 });
  flap.translate(0, h * 0.30, d / 2 + 0.008);
  flap.rotateX(0.14);
  flap.rotateY(yaw);
  flap.translate(cx, cy, cz);
  addW(node, matL, flap, label + ' 덮개');
  const st = G_rivet(0.009);
  st.translate(0, h * 0.10, d / 2 + 0.020);
  st.rotateY(yaw);
  st.translate(cx, cy, cz);
  addW(node, matStud, st, label + ' 단추');
};

/* belt buckle + prong + keeper in world-rest coords (front, yaw around Y) */
CHAR._buckle = function (addW, node, cx, cy, cz, yaw, w, h, mat, matProng, label) {
  mat = mat || 'brass';
  const bk = G_frame(w, h, Math.min(w, h) * 0.2, 0.016, Math.min(w, h) * 0.22);
  place(bk, cx, cy, cz, 0, yaw || 0, 0);
  addW(node, mat, bk, label);
  const pr = G_tube([[cx - w * 0.2, cy, cz + 0.012], [cx, cy + 0.002, cz + 0.020], [cx + w * 0.22, cy, cz + 0.012]], 0.0045, { seg: 8, rad: 5, uTile: 2, vTile: 1 });
  addW(node, matProng || mat, pr, label + ' 꼬챙이');
};

/* ═══════════════ soft arm: cloth sleeve, leather/cloth forearm, glove or bare hand ═══════════════
   opt: { sleeveMat, foreMat, bracerMat, strapMat, handMat, sleeveEnd (upper-arm local y),
          shortSleeve(bool), bracer(bool), bell(bool: robe flared sleeve), trimMat, handCurl (0..1) } */
CHAR.buildSoftArm = function (add, addW, o) {
  o = o || {};
  const sleeveMat = o.sleeveMat || 'linen';
  const foreMat = o.foreMat || 'leather';
  const bracerMat = o.bracerMat || 'leather';
  const strapMat = o.strapMat || 'leatherDark';
  const handMat = o.handMat || 'leatherDark';
  const sleeveEnd = o.sleeveEnd === undefined ? -0.26 : o.sleeveEnd;
  const UA = [], FA = [], HD = [];
  function u(mat, geo, name) { UA.push({ mat: mat, geo: geo, name: name }); }
  function f(mat, geo, name) { FA.push({ mat: mat, geo: geo, name: name }); }
  function h(mat, geo, name) { HD.push({ mat: mat, geo: geo, name: name }); }

  /* UpperArm local: origin shoulder pivot, arm along -Y */
  u(sleeveMat, G_loft([
    { y: 0.038, rx: 0.070, rz: 0.074, n: 2.2 },
    { y: -0.015, rx: 0.073, rz: 0.077, n: 2.2 },
    { y: -0.095, rx: 0.066, rz: 0.070, n: 2.25 },
    { y: -0.190, rx: 0.060, rz: 0.064, n: 2.25 },
    { y: sleeveEnd, rx: 0.056, rz: 0.060, n: 2.25 }
  ], 18, { uTile: 1.8, vTile: 1.5 }), o.shortSleeve ? '반소매 (상완)' : '소매 (상완)');
  if (o.shortSleeve) {
    const cuff = G_loft([
      { y: sleeveEnd + 0.022, rx: 0.062, rz: 0.066, n: 2.3 },
      { y: sleeveEnd + 0.004, rx: 0.068, rz: 0.072, n: 2.3 },
      { y: sleeveEnd - 0.014, rx: 0.062, rz: 0.066, n: 2.3 }
    ], 18, { uTile: 1.8, vTile: 0.5 });
    u(sleeveMat, cuff, '소매 접은 단');
  }
  if (o.shortSleeve) {
    u(o.skinMat || 'skin', G_loft([
      { y: -0.100, rx: 0.054, rz: 0.058, n: 2.2 },
      { y: -0.200, rx: 0.050, rz: 0.054, n: 2.2 },
      { y: -0.305, rx: 0.046, rz: 0.050, n: 2.2 }
    ], 16, { uTile: 1.6, vTile: 1.2 }), '맨팔 (상완)');
  }
  if (o.armBand) {
    u(strapMat, G_loft([
      { y: -0.150, rx: 0.064, rz: 0.068, n: 2.3 },
      { y: -0.182, rx: 0.062, rz: 0.066, n: 2.3 }
    ], 16, { uTile: 2.2, vTile: 0.2 }), '상완 가죽 밴드');
  }

  /* Forearm local: elbow at origin, wrist at -0.275 */
  if (o.bell) {
    // flared robe sleeve
    f(sleeveMat, G_loft([
      { y: 0.028, rx: 0.060, rz: 0.064, n: 2.2 },
      { y: -0.06, rx: 0.064, rz: 0.068, n: 2.2 },
      { y: -0.16, rx: 0.076, rz: 0.080, n: 2.25 },
      { y: -0.255, rx: 0.098, rz: 0.102, n: 2.3 },
      { y: -0.295, rx: 0.104, rz: 0.108, n: 2.3 }
    ], 20, { uTile: 2.0, vTile: 1.8 }), '로브 넓은 소매 (전완)');
    f(o.trimMat || 'brass', G_torus(0.103, 0.0065, 6, 26).rotateX(Math.PI / 2).translate(0, -0.291, 0), '로브 소매 금테');
    f(sleeveMat, G_sheet(function (uu, vv) { // hanging sleeve drape under the arm
      const a = (uu - 0.5) * 2.4;
      const rr = 0.086 + 0.022 * vv;
      return [Math.sin(a) * rr * 0.92, -0.10 - vv * 0.25, -Math.abs(Math.cos(a)) * 0.03 + Math.cos(a) * 0.055 * 0.3 - 0.01 - 0.02 * vv];
    }, 10, 6, { uTile: 1.4, vTile: 1.0 }), '소매 늘어짐');
  } else {
    f(foreMat, G_loft([
      { y: 0.028, rx: 0.056, rz: 0.060, n: 2.2 },
      { y: -0.045, rx: 0.054, rz: 0.058, n: 2.25 },
      { y: -0.160, rx: 0.047, rz: 0.051, n: 2.3 },
      { y: -0.275, rx: 0.040, rz: 0.043, n: 2.3 }
    ], 18, { uTile: 1.8, vTile: 1.8 }), '전완 소매');
    if (o.bracer !== false) {
      f(bracerMat, G_loft([
        { y: -0.048, rx: 0.062, rz: 0.066, n: 2.4 },
        { y: -0.092, rx: 0.058, rz: 0.062, n: 2.45 },
        { y: -0.190, rx: 0.050, rz: 0.054, n: 2.45 },
        { y: -0.248, rx: 0.046, rz: 0.050, n: 2.4 }
      ], 18, { uTile: 1.6, vTile: 1.4 }), '팔보호대 (브레이서)');
      f(bracerMat, G_tube(ellipsePts(0, -0.049, 0, 0.0625, 0.0665, 16), 0.0052, { closed: true, seg: 24, rad: 6, uTile: 5, vTile: 1 }), '브레이서 상단 테두리');
      f(bracerMat, G_tube(ellipsePts(0, -0.247, 0, 0.0465, 0.0505, 16), 0.0052, { closed: true, seg: 24, rad: 6, uTile: 5, vTile: 1 }), '브레이서 손목 테두리');
      [[-0.104, 0.058, 0.062], [-0.196, 0.050, 0.054]].forEach(function (sd) {
        f(strapMat, G_loft([
          { y: sd[0] + 0.012, rx: sd[1] + 0.005, rz: sd[2] + 0.005, n: 2.4 },
          { y: sd[0] - 0.012, rx: sd[1] + 0.005, rz: sd[2] + 0.005, n: 2.4 }
        ], 14, { uTile: 2.0, vTile: 0.2 }), '브레이서 가죽 끈');
        const bk = G_frame(0.026, 0.020, 0.006, 0.008, 0.005);
        place(bk, (sd[1] + 0.008) * 0.90, sd[0], (sd[2] + 0.008) * 0.36, 0, 1.15, 0);
        f('brass', bk, '브레이서 버클');
      });
      if (o.bracerRivets !== false) {
        const rv = [];
        [-0.070, -0.132, -0.168, -0.226].forEach(function (yy) {
          const rr = yy > -0.15 ? 0.059 : 0.051;
          const g = G_rivet(0.0062);
          orientRivet(g, 0, yy, rr + 0.004, 0, 0.1, 1);
          rv.push(g);
        });
        f('brass', mergeGeos(rv), '브레이서 리벳');
      }
    } else if (o.wristWrap) {
      f(o.wristWrap, G_loft([
        { y: -0.200, rx: 0.050, rz: 0.054, n: 2.35 },
        { y: -0.240, rx: 0.046, rz: 0.050, n: 2.35 },
        { y: -0.272, rx: 0.044, rz: 0.047, n: 2.35 }
      ], 16, { uTile: 2.0, vTile: 0.8 }), '손목 감개');
    }
  }

  /* Hand local: wrist at origin, palm faces -X (left) */
  const curl = o.handCurl === undefined ? 1.0 : o.handCurl;
  if (o.cuff) {
    h(o.cuff, G_loft([
      { y: 0.030, rx: 0.044, rz: 0.048, z: 0.004, n: 2.4 },
      { y: -0.006, rx: 0.040, rz: 0.044, z: 0.004, n: 2.5 },
      { y: -0.030, rx: 0.036, rz: 0.040, z: 0.005, n: 2.5 }
    ], 16, { uTile: 1.4, vTile: 0.6 }), '손목 커프');
  }
  h(handMat, G_loft([
    { y: 0.020, rx: 0.034, rz: 0.038, z: 0.004, n: 2.4 },
    { y: -0.010, rx: 0.033, rz: 0.043, z: 0.005, n: 2.6 },
    { y: -0.046, rx: 0.028, rz: 0.045, z: 0.006, n: 2.8 },
    { y: -0.078, rx: 0.024, rz: 0.043, z: 0.006, n: 3.0 }
  ], 16, { uTile: 1.4, vTile: 0.9, capBot: true }), o.handLabel || '손 (손등)');
  for (let i = 0; i < 4; i++) {
    const z = -0.028 + i * 0.018;
    const len = i === 3 ? 0.86 : 1.0;
    const c = curl;
    const pts = [
      [-0.004, -0.076, z],
      [-0.010 - 0.020 * c, -0.076 - 0.030 * len * (0.4 + 0.6 * c), z],
      [-0.010 - 0.040 * c, -0.076 - 0.018 * len * c, z + 0.001],
      [-0.010 - 0.034 * c, -0.076 + 0.004 * c, z + 0.001]
    ];
    if (c < 0.4) {
      // open / relaxed fingers extended
      h(handMat, G_taper([[-0.004, -0.076, z], [-0.008, -0.108 * len - 0.004, z], [-0.010, -0.134 * len, z], [-0.011, -0.152 * len, z]], function (t) { return 0.0092 * (1 - 0.34 * t); }, { seg: 8, rad: 5, uTile: 1.0, vTile: 0.4, capEnd: true }), '손가락 ' + (i + 1));
    } else {
      h(handMat, G_tube(pts, 0.0090, { seg: 10, rad: 5, uTile: 1.2, vTile: 0.4 }), '손가락 ' + (i + 1));
    }
  }
  if (curl < 0.4) {
    h(handMat, G_taper([[0.008, -0.036, 0.038], [0.004, -0.060, 0.056], [-0.002, -0.080, 0.062], [-0.006, -0.096, 0.060]], function (t) { return 0.0100 * (1 - 0.28 * t); }, { seg: 8, rad: 5, uTile: 1.0, vTile: 0.4, capEnd: true }), '엄지');
  } else {
    h(handMat, G_tube([[0.006, -0.036, 0.036], [-0.012, -0.050, 0.049], [-0.028, -0.064, 0.042], [-0.033, -0.074, 0.026]], 0.0098, { seg: 10, rad: 5, uTile: 1.2, vTile: 0.4 }), '엄지');
  }

  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  SIDES.forEach(function (sd) {
    [['UpperArm', UA], ['Forearm', FA], ['Hand', HD]].forEach(function (pair) {
      pair[1].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + pair[0], p.mat, g, p.name);
      });
    });
  });
};

/* ═══════════════ soft leg: trousers + tall/short boots (leather) ═══════════════
   opt: { pantsMat, bootMat, strapMat, soleMat, tallBoot(bool), kneePad(bool), kneeMat, bootCuff(bool),
          shinWrap(bool), foldTop(bool)(pirate-style fold), ankleBoot(bool) } */
CHAR.buildSoftLeg = function (add, addW, o) {
  o = o || {};
  const pantsMat = o.pantsMat || 'leatherDark';
  const bootMat = o.bootMat || 'leather';
  const strapMat = o.strapMat || 'leatherDark';
  const soleMat = o.soleMat || 'leatherDark';
  const TH = [], SH = [], FT = [];
  function th(mat, geo, name) { TH.push({ mat: mat, geo: geo, name: name }); }
  function sh(mat, geo, name) { SH.push({ mat: mat, geo: geo, name: name }); }
  function ft(mat, geo, name) { FT.push({ mat: mat, geo: geo, name: name }); }

  /* Thigh local: hip at origin, knee at -0.44 */
  th(pantsMat, G_loft([
    { y: 0.020, rx: 0.094, rz: 0.104, n: 2.25 },
    { y: -0.120, rx: 0.088, rz: 0.097, n: 2.25 },
    { y: -0.280, rx: 0.074, rz: 0.081, n: 2.25 },
    { y: -0.440, rx: 0.061, rz: 0.066, n: 2.2 }
  ], 20, { uTile: 2.0, vTile: 2.0 }), '바지 (허벅지)');
  if (o.thighStrap) {
    th(strapMat, G_loft([
      { y: -0.195, rx: 0.086, rz: 0.094, n: 2.25 },
      { y: -0.228, rx: 0.083, rz: 0.091, n: 2.25 }
    ], 18, { uTile: 2.2, vTile: 0.2 }), '허벅지 가죽 끈');
    const bk = G_frame(0.028, 0.022, 0.007, 0.009, 0.005);
    place(bk, 0, -0.211, 0.094, 0, 0, 0);
    th('brass', bk, '허벅지 버클');
  }
  if (o.sideKnife) {
    // dagger sheath on outer thigh
    const sc = G_roundBox(0.030, 0.150, 0.022, 0.008, { bevel: 0.004, tile: 8 });
    place(sc, 0.098, -0.170, 0.020, 0, 0, 0.06);
    th(strapMat, sc, '허벅지 칼집');
    const hd = G_roundBox(0.020, 0.040, 0.016, 0.006, { bevel: 0.003, tile: 8 });
    place(hd, 0.104, -0.085, 0.020, 0, 0, 0.08);
    th(o.sideKnifeMat || 'yew', hd, '칼집 손잡이');
  }

  /* Shin local: knee at origin, ankle at -0.385 */
  if (o.tallBoot !== false) {
    // boot shaft (knee → ankle)
    sh(bootMat, G_loft([
      { y: 0.020, rx: 0.070, rz: 0.074, n: 2.3 },
      { y: -0.060, rx: 0.068, rz: 0.075, n: 2.3 },
      { y: -0.160, rx: 0.064, rz: 0.075, n: 2.3 },
      { y: -0.280, rx: 0.054, rz: 0.060, n: 2.3 },
      { y: -0.388, rx: 0.047, rz: 0.052, n: 2.3 }
    ], 20, { uTile: 1.8, vTile: 2.4 }), '부츠 통 (정강이)');
    if (o.bootCuff !== false) {
      sh(bootMat, G_loft([
        { y: 0.058, rx: 0.078, rz: 0.082, n: 2.35 },
        { y: 0.020, rx: 0.082, rz: 0.086, n: 2.35 },
        { y: -0.022, rx: 0.074, rz: 0.078, n: 2.35 }
      ], 20, { uTile: 1.8, vTile: 0.6 }), '부츠 접힌 커프');
      sh(bootMat, G_tube(ellipsePts(0, 0.056, 0, 0.078, 0.082, 18), 0.0058, { closed: true, seg: 26, rad: 6, uTile: 6, vTile: 1 }), '커프 테두리');
    }
    [[-0.135, 0.066, 0.074], [-0.285, 0.055, 0.061]].forEach(function (sd) {
      sh(strapMat, G_loft([
        { y: sd[0] + 0.016, rx: sd[1] + 0.004, rz: sd[2] + 0.004, n: 2.3 },
        { y: sd[0] - 0.016, rx: sd[1] + 0.004, rz: sd[2] + 0.004, n: 2.3 }
      ], 18, { uTile: 2.2, vTile: 0.2 }), '부츠 가죽 끈');
      const bk = G_frame(0.030, 0.024, 0.007, 0.009, 0.005);
      place(bk, Math.sin(1.02) * (sd[1] + 0.010), sd[0], Math.cos(1.02) * (sd[2] + 0.010), 0, 1.02, 0);
      sh('brass', bk, '부츠 버클');
    });
  } else {
    // ankle boots: cloth trousers continue down the shin
    sh(pantsMat, G_loft([
      { y: 0.020, rx: 0.066, rz: 0.070, n: 2.25 },
      { y: -0.080, rx: 0.064, rz: 0.072, n: 2.25 },
      { y: -0.190, rx: 0.056, rz: 0.063, n: 2.25 },
      { y: -0.280, rx: 0.049, rz: 0.054, n: 2.25 }
    ], 18, { uTile: 2.0, vTile: 1.8 }), '바지 (정강이)');
    sh(bootMat, G_loft([
      { y: -0.215, rx: 0.056, rz: 0.061, n: 2.35 },
      { y: -0.235, rx: 0.058, rz: 0.064, n: 2.35 },
      { y: -0.290, rx: 0.052, rz: 0.058, n: 2.35 },
      { y: -0.388, rx: 0.047, rz: 0.052, n: 2.3 }
    ], 18, { uTile: 1.8, vTile: 1.2 }), '발목 부츠 통');
    sh(strapMat, G_loft([
      { y: -0.246, rx: 0.061, rz: 0.067, n: 2.35 },
      { y: -0.272, rx: 0.057, rz: 0.063, n: 2.35 }
    ], 16, { uTile: 2.0, vTile: 0.2 }), '발목 부츠 끈');
    const bk = G_frame(0.026, 0.020, 0.006, 0.008, 0.005);
    place(bk, Math.sin(1.0) * 0.066, -0.259, Math.cos(1.0) * 0.070, 0, 1.0, 0);
    sh('brass', bk, '발목 버클');
  }
  if (o.kneePad) {
    const kp = G_sphere(0.058, 12, 9);
    kp.scale(1.0, 1.05, 0.62);
    kp.translate(0, 0.004, 0.040);
    sh(o.kneeMat || 'leather', kp, '무릎 보호대');
    const rim = G_torus(0.050, 0.007, 6, 20);
    rim.translate(0, 0.004, 0.058);
    sh(o.kneeMat || 'leather', rim, '무릎 보호대 테두리');
  }

  /* Foot local: ankle at origin, sole at -0.115, toe +Z */
  const FOOT = [
    { z: -0.094, y: -0.086, rx: 0.036, ry: 0.032, n: 2.2 },
    { z: -0.062, y: -0.074, rx: 0.048, ry: 0.043, n: 2.4 },
    { z: -0.015, y: -0.064, rx: 0.054, ry: 0.053, n: 2.5 },
    { z: 0.032, y: -0.078, rx: 0.054, ry: 0.040, n: 2.6 },
    { z: 0.078, y: -0.086, rx: 0.052, ry: 0.032, n: 2.6 },
    { z: 0.124, y: -0.089, rx: 0.046, ry: 0.028, n: 2.5 },
    { z: 0.166, y: -0.093, rx: 0.036, ry: 0.023, n: 2.3 },
    { z: 0.196, y: -0.100, rx: 0.017, ry: 0.013, n: 2.0 }
  ];
  ft(bootMat, G_loftZ(FOOT, 18, { uTile: 1.6, vTile: 2.2, capStart: true, capEnd: true }), '부츠 발');
  ft(bootMat, G_loft([
    { y: 0.032, rx: 0.050, rz: 0.053, z: -0.004, n: 2.3 },
    { y: -0.010, rx: 0.054, rz: 0.060, z: -0.004, n: 2.4 },
    { y: -0.052, rx: 0.056, rz: 0.069, z: 0.000, n: 2.5 }
  ], 18, { uTile: 1.5, vTile: 0.8 }), '부츠 발목 커프');
  ft(bootMat, G_tube(ellipsePts(0, 0.031, -0.004, 0.050, 0.053, 16), 0.0050, { closed: true, seg: 24, rad: 6, uTile: 5, vTile: 1 }), '발목 커프 테두리');
  // sole slab
  const sole = G_roundBox(0.104, 0.026, 0.290, 0.030, { bevel: 0.006, tile: 6 });
  sole.translate(0, -0.106, 0.050);
  ft(soleMat, sole, '부츠 밑창');
  // heel block
  const heel = G_roundBox(0.090, 0.030, 0.070, 0.018, { bevel: 0.005, tile: 6 });
  heel.translate(0, -0.108, -0.058);
  ft(soleMat, heel, '굽');
  if (o.toeCap) {
    const tc = G_sphere(0.040, 10, 8); tc.scale(1.02, 0.62, 1.05); tc.translate(0, -0.090, 0.150);
    ft(o.toeCap, tc, '코 캡');
  }
  for (let i = 0; i < FT.length; i++) FT[i].geo.rotateY(0.115);

  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  SIDES.forEach(function (sd) {
    [['Thigh', TH], ['Shin', SH], ['Foot', FT]].forEach(function (pair) {
      pair[1].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + pair[0], p.mat, g, p.name);
      });
    });
  });
};

/* ═══════════════ simple leather shoulder cap (archer / assassin) ═══════════════ */
CHAR.buildLeatherPauldron = function (add, addW, o) {
  o = o || {};
  const mat = o.mat || 'leather';
  const trim = o.trim || 'brass';
  const L = [];
  function p(m, g, n) { L.push({ mat: m, geo: g, name: n }); }
  // dome cap centered at left shoulder
  {
    const cx = 0.196, cy = 1.545, cz = 0.004, rx = 0.118, ry = 0.082, rz = 0.128;
    const capFn = function (u, v) {
      const a = u * TAU;
      const lamMax = 0.94 + 1.02 * smooth(-0.35, 0.80, Math.cos(a));
      const lam = v * lamMax;
      const tilt = 0.055 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
      return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
    };
    p(mat, G_smooth(G_patch(capFn, 24, 8, { thick: 0.016, uTile: 2.2, vTile: 1.4, flip: true }), { tag: 'pauldron' }), o.label || '가죽 견갑');
    const rim = []; for (let i = 0; i < 24; i++) rim.push(capFn(i / 24, 1));
    p(mat, G_tube(rim, 0.0068, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '견갑 테두리');
    // stitched ridge across the top
    p(mat, G_taper([[0.096, 1.578, 0.004], [0.140, 1.606, 0.004], [0.196, 1.622, 0.004], [0.250, 1.604, 0.004], [0.300, 1.556, 0.004]], function (t) { return 0.0095 * (0.7 + 0.5 * Math.sin(t * Math.PI)); }, { seg: 18, rad: 6, uTile: 3, vTile: 0.8, capStart: true, capEnd: true }), '견갑 능선 스트랩');
    const rv = [];
    for (let i = 0; i < 8; i++) {
      const u = i / 8 + 0.06;
      const q = capFn(u, 0.86);
      const g = G_rivet(0.0085);
      orientRivet(g, q[0], q[1], q[2], q[0] - cx, q[1] - cy, q[2] - cz);
      rv.push(g);
    }
    p(trim, mergeGeos(rv), '견갑 황동 리벳');
  }
  // one lower lame
  {
    const lameFn = function (u, v) {
      const psi = lerp(-1.30, 1.30, u);
      const r = lerp(0.096, 0.109, v), rz = lerp(0.106, 0.120, v);
      const y = lerp(1.480, 1.418 + 0.018 * Math.pow(psi / 1.30, 2), v);
      return [0.214 + r * Math.cos(psi), y, 0.004 + rz * Math.sin(psi)];
    };
    p(mat, G_smooth(G_patch(lameFn, 16, 3, { thick: 0.014, uTile: 1.8, vTile: 0.8, flip: true }), { tag: 'pauldron' }), '견갑 라메');
    const rim = []; for (let i = 0; i <= 14; i++) rim.push(lameFn(i / 14, 1));
    p(mat, G_tube(rim, 0.0060, { seg: 22, rad: 6, uTile: 8, vTile: 1 }), '견갑 라메 테두리');
    const rv = [];
    [0.2, 0.5, 0.8].forEach(function (f) {
      const q = lameFn(f, 0.78); const g = G_rivet(0.0078);
      orientRivet(g, q[0], q[1], q[2], q[0] - 0.214, 0.1, q[2] - 0.004); rv.push(g);
    });
    p(trim, mergeGeos(rv), '견갑 라메 리벳');
  }
  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  SIDES.forEach(function (sd) {
    L.forEach(function (q) {
      const g = sd.mir ? mirrorGeoX(q.geo) : q.geo.clone();
      addW(sd.s + '_PauldronSocket', q.mat, g, q.name);
    });
  });
};

/* place geometry with a quaternion: scale → rotate(quat) → translate */
function G_quat(g, q, x, y, z, sx, sy, sz) {
  if (sx !== undefined) g.scale(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  if (q) g.applyQuaternion(q);
  if (x || y || z) g.translate(x || 0, y || 0, z || 0);
  return g;
}
