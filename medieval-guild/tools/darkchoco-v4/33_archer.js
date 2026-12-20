/* 다크초코 3D 엔진 v4.1 — ARCHER (궁수): 가죽 저킨 · 초록 망토와 후드 · 재귀활 · 화살통 (23관절 + 5소켓 공통 리그) */
'use strict';

CHAR.build_archer = function (rig, add, addW) {
  const JW = rig.JW;

  /* ═══════════════════════ TORSO — linen shirt + leather jerkin ═══════════════════════ */
  addW('Chest', 'linen', G_loft([
    { y: 1.050, rx: 0.162, rz: 0.125, n: 2.4 },
    { y: 1.180, rx: 0.174, rz: 0.135, n: 2.45 },
    { y: 1.380, rx: 0.194, rz: 0.151, n: 2.5 },
    { y: 1.500, rx: 0.186, rz: 0.142, n: 2.4 },
    { y: 1.580, rx: 0.128, rz: 0.104, n: 2.15 },
    { y: 1.612, rx: 0.096, rz: 0.086, n: 2.0 }
  ], 26, { uTile: 2.4, vTile: 2.4 }), '리넨 속셔츠 (상체)');

  const jerkinRings = [
    { y: 1.060, rx: 0.168, rz: 0.130, z: 0.000, n: 2.4 },
    { y: 1.100, rx: 0.172, rz: 0.133, z: 0.000, n: 2.4 },
    { y: 1.180, rx: 0.180, rz: 0.140, z: 0.003, n: 2.45 },
    { y: 1.280, rx: 0.192, rz: 0.150, z: 0.006, n: 2.5 },
    { y: 1.380, rx: 0.202, rz: 0.158, z: 0.008, n: 2.5 },
    { y: 1.470, rx: 0.202, rz: 0.153, z: 0.006, n: 2.45 },
    { y: 1.540, rx: 0.184, rz: 0.140, z: 0.003, n: 2.35 },
    { y: 1.588, rx: 0.136, rz: 0.108, z: 0.000, n: 2.15 },
    { y: 1.606, rx: 0.104, rz: 0.088, z: 0.000, n: 2.0 }
  ];
  addW('Chest', 'leather', G_loft(jerkinRings, 28, { uTile: 3, vTile: 4.2 }), '가죽 저킨 (흉갑)');
  // jerkin hem + front placket rims
  addW('Chest', 'leather', G_tube(ellipsePts(0, 1.061, 0, 0.169, 0.131, 24), 0.0060, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '저킨 밑단 테두리');
  // front lacing: brass eyelets bow-tie + leather cord crosses
  {
    const rv = [];
    const cords = [];
    const ys = [1.13, 1.19, 1.25, 1.31];
    ys.forEach(function (y, i) {
      [-1, 1].forEach(function (sgn) {
        const p = loftPoint(jerkinRings, y, Math.PI / 2 + sgn * 0.105, 0.008);
        const g = G_rivet(0.0072);
        orientRivet(g, p[0], p[1], p[2], sgn * 0.35, 0.1, 1);
        rv.push(g);
      });
      if (i < ys.length - 1) {
        const a0 = loftPoint(jerkinRings, y, Math.PI / 2 - 0.105, 0.012);
        const a1 = loftPoint(jerkinRings, y + 0.06, Math.PI / 2 + 0.105, 0.012);
        const b0 = loftPoint(jerkinRings, y, Math.PI / 2 + 0.105, 0.012);
        const b1 = loftPoint(jerkinRings, y + 0.06, Math.PI / 2 - 0.105, 0.012);
        const mid1 = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, (a0[2] + a1[2]) / 2 + 0.006];
        const mid2 = [(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2, (b0[2] + b1[2]) / 2 - 0.004];
        cords.push(G_tube([a0, mid1, a1], 0.0034, { seg: 10, rad: 5, uTile: 2, vTile: 0.4 }));
        cords.push(G_tube([b0, mid2, b1], 0.0034, { seg: 10, rad: 5, uTile: 2, vTile: 0.4 }));
      }
    });
    addW('Chest', 'brass', mergeGeos(rv), '저킨 앞 여밈 아일렛');
    addW('Chest', 'leatherDark', mergeGeos(cords), '저킨 앞 가죽 끈 교차');
  }
  // leather shoulder yoke straps over the shoulders (front → back)
  [-1, 1].forEach(function (sgn) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const v = i / 10;
      const a = lerp(Math.PI / 2 - sgn * 0.42, Math.PI / 2 + sgn * 0.42, v);
      const y = 1.556 + 0.060 * Math.sin(v * Math.PI);
      const R = interpRing(jerkinRings, Math.min(1.588, y));
      pts.push([Math.sin(a) * (R.rx + 0.008), Math.min(1.615, y + 0.005), R.z + Math.cos(a) * (R.rz + 0.008)]);
    }
    addW('Chest', 'leatherDark', G_taper(pts, function (t) { return 0.014 * (0.85 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 7, uTile: 3, vTile: 0.8, capStart: true, capEnd: true }), '어깨 가죽 멜빵');
  });

  /* ═══════════════════════ GREEN COWL · CLASP · BALDRIC STRAP (Chest) ═══════════════════════ */
  addW('Chest', 'clothGreen', G_loft([
    { y: 1.520, rx: 0.198, rz: 0.152, z: 0.004, n: 2.4, fn: function (a) { return 1 + 0.030 * Math.sin(a * 7 + 0.4); } },
    { y: 1.560, rx: 0.172, rz: 0.132, z: 0.004, n: 2.3, fn: function (a) { return 1 + 0.042 * Math.sin(a * 6 + 1.1); } },
    { y: 1.602, rx: 0.132, rz: 0.110, z: 0.006, n: 2.2, fn: function (a) { return 1 + 0.052 * Math.sin(a * 5 + 0.5); } },
    { y: 1.642, rx: 0.112, rz: 0.102, z: 0.010, n: 2.1, fn: function (a) { return 1 + 0.060 * Math.sin(a * 4 + 1.3); } },
    { y: 1.674, rx: 0.102, rz: 0.096, z: 0.012, n: 2.0 }
  ], 26, { uTile: 2.6, vTile: 1.1 }), '초록 카울 (망토 칼라)');
  addW('Chest', 'clothGreen', G_tube(ellipsePts(0, 1.672, 0.012, 0.102, 0.096, 24), 0.0085, { closed: true, seg: 40, rad: 7, uTile: 7, vTile: 1 }), '카울 목 테두리');
  // brass clasp at the collar
  {
    const cl = G_roundBox(0.052, 0.040, 0.018, 0.012, { bevel: 0.005, tile: 9 });
    cl.translate(0, 1.600, 0.118);
    addW('Chest', 'brass', cl, '카울 황동 잠금쇠');
    const gem = G_sphere(0.0105, 10, 8); gem.scale(1, 1, 0.55); gem.translate(0, 1.600, 0.130);
    addW('Chest', 'steelDark', gem, '잠금쇠 보석');
  }
  // quiver baldric: diagonal leather strap across the chest (right shoulder → left hip)
  addW('Chest', 'leatherDark', G_patch(function (u, v) {
    const a = lerp(-0.62, 1.18, v) + (u - 0.5) * 0.115;
    const y = lerp(1.560, 1.060, v);
    const p = loftPoint(jerkinRings, Math.min(1.59, y), a, 0.016);
    return [p[0], y, p[2]];
  }, 8, 18, { thick: 0.013, uTile: 1.2, vTile: 3.2, flip: false }), '화살통 사선 가죽 멜빵');
  {
    const yb = 1.34, ab = 0.35;
    const pb = loftPoint(jerkinRings, yb, ab, 0.026);
    const bk = G_frame(0.040, 0.034, 0.008, 0.012, 0.007);
    place(bk, pb[0], pb[1], pb[2], 0.12, -ab * 0.95, 0);
    addW('Chest', 'brass', bk, '멜빵 버클');
  }

  /* ═══════════════════════ WAIST — sash · belt · pouches · flask (Pelvis/Spine) ═══════════════════════ */
  addW('Spine', 'leather', G_loft([
    { y: 1.022, rx: 0.180, rz: 0.140, n: 2.4 },
    { y: 1.060, rx: 0.176, rz: 0.136, n: 2.4 },
    { y: 1.098, rx: 0.172, rz: 0.133, n: 2.4 }
  ], 26, { uTile: 3, vTile: 0.8 }), '저킨 허리 (Spine)');
  addW('Pelvis', 'clothGreen', G_band({
    a0: 0, a1: TAU, yTop: 1.094, yBot: 1.030, rxTop: 0.180, rzTop: 0.140, rxBot: 0.190, rzBot: 0.148,
    thick: 0.014, nu: 30, nv: 3, uTile: 6, vTile: 0.4
  }), '허리 초록 천 띠 (사시)');
  addW('Pelvis', 'leatherDark', G_band({
    a0: 0, a1: TAU, yTop: 1.082, yBot: 1.044, rxTop: 0.188, rzTop: 0.147, rxBot: 0.193, rzBot: 0.151,
    thick: 0.012, nu: 32, nv: 3, uTile: 7, vTile: 0.3
  }), '허리 가죽 벨트');
  CHAR._buckle(addW, 'Pelvis', 0.020, 1.062, 0.160, -0.06, 0.070, 0.054, 'brass', 'brass', '벨트 버클');
  // belt tail
  addW('Pelvis', 'leatherDark', G_sheet(function (u, v) {
    const x = 0.064 + (u - 0.5) * 0.036 + 0.03 * v;
    const y = 1.046 - v * 0.150;
    const z = 0.158 - 0.014 * v + 0.005 * Math.sin(u * 6);
    return [x, y, z];
  }, 4, 6, { uTile: 0.4, vTile: 1.1 }), '벨트 꼬리');
  // pouches: left-front big, right-front small
  CHAR._pouch(addW, 'Pelvis', 0.128, 0.996, 0.126, 0.62, 0.080, 0.094, 0.044, 'leather', 'brass', '가죽 주머니 (대)');
  CHAR._pouch(addW, 'Pelvis', -0.104, 0.988, 0.136, -0.42, 0.058, 0.074, 0.036, 'leather', 'brass', '가죽 주머니 (소)');
  // water flask on right hip
  {
    const fl = G_lathe([[0.020, 0.0], [0.042, 0.018], [0.050, 0.050], [0.044, 0.082], [0.022, 0.104], [0.016, 0.120], [0.018, 0.128]], 16, { uTile: 1.6, vTile: 1.2, capTop: true, capBot: true });
    fl.rotateZ(-0.28);
    fl.translate(-0.178, 0.930, 0.040);
    addW('Pelvis', 'leather', fl, '물통 (가죽 부대)');
    const cork = G_loft([{ y: 0.128, rx: 0.013, rz: 0.013, n: 2.0 }, { y: 0.150, rx: 0.015, rz: 0.015, n: 2.0 }], 10, { uTile: 1, vTile: 0.4, capTop: true });
    cork.rotateZ(-0.28); cork.translate(-0.178, 0.930, 0.040);
    addW('Pelvis', 'yew', cork, '물통 마개');
    const band = G_torus(0.050, 0.0065, 6, 18); band.rotateX(Math.PI / 2); band.rotateZ(-0.28); band.translate(-0.178 - 0.066, 0.930 + 0.018, 0.040);
    addW('Pelvis', 'leatherDark', band, '물통 가죽 끈');
  }

  /* ═══════════════════════ TUNIC SKIRT (green, ragged) + linen under-hem ═══════════════════════ */
  addW('Pelvis', 'linen', G_band({
    a0: 0, a1: TAU, yTop: 1.040, yBotFn: function (a) { return 0.795 + 0.014 * Math.sin(a * 9 + 0.8); },
    rxTop: 0.180, rzTop: 0.140, rxBot: 0.196, rzBot: 0.156, thick: 0.008, nu: 32, nv: 5, uTile: 5, vTile: 1.2
  }), '리넨 속옷단 (밑단)');
  addW('Pelvis', 'clothGreen', G_band({
    a0: 0, a1: TAU, yTop: 1.040, yBotFn: function (a) { return 0.842 + 0.030 * Math.pow(Math.abs(Math.sin(a * 3.5 + 0.6)), 2.0) + 0.012 * Math.sin(a * 11); },
    rxTop: 0.186, rzTop: 0.146, rxBot: 0.204, rzBot: 0.164, thick: 0.013, nu: 34, nv: 5, uTile: 6, vTile: 1.1
  }), '초록 튜닉 스커트 (찢긴 밑단)');

  /* ═══════════════════════ QUIVER + ARROWS on the back (Chest) ═══════════════════════ */
  {
    const Ptop = [-0.088, 1.575, -0.172];
    const d = [0.195, -0.545, 0.012];
    const dl = Math.hypot(d[0], d[1], d[2]);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(d[0] / dl, d[1] / dl, d[2] / dl));
    function qa(g) { g.applyQuaternion(q); g.translate(Ptop[0], Ptop[1], Ptop[2]); return g; }
    // quiver body (local: top at y=0, bottom at y=-0.56)
    const body = G_loft([
      { y: -0.560, rx: 0.040, rz: 0.044, n: 2.2 },
      { y: -0.520, rx: 0.048, rz: 0.052, n: 2.3 },
      { y: -0.300, rx: 0.052, rz: 0.056, n: 2.3 },
      { y: -0.080, rx: 0.054, rz: 0.058, n: 2.3 },
      { y: 0.000, rx: 0.056, rz: 0.060, n: 2.3 }
    ], 20, { uTile: 1.6, vTile: 2.4, capBot: true });
    addW('Chest', 'leather', qa(body), '화살통 몸체');
    addW('Chest', 'leatherDark', qa(G_torus(0.056, 0.0075, 6, 22).rotateX(Math.PI / 2).translate(0, -0.004, 0)), '화살통 입구 테');
    addW('Chest', 'brass', qa(G_torus(0.050, 0.0075, 6, 22).rotateX(Math.PI / 2).translate(0, -0.522, 0)), '화살통 바닥 황동 테');
    addW('Chest', 'leatherDark', qa(G_torus(0.055, 0.0060, 6, 22).rotateX(Math.PI / 2).translate(0, -0.20, 0)), '화살통 중간 끈');
    addW('Chest', 'leatherDark', qa(G_torus(0.056, 0.0060, 6, 22).rotateX(Math.PI / 2).translate(0, -0.40, 0)), '화살통 하단 끈');
    {
      const rv = [];
      [-0.10, -0.30, -0.47].forEach(function (yy, k) {
        [0.0, Math.PI].forEach(function (aa) {
          const rr = k === 2 ? 0.050 : 0.055;
          const g = G_rivet(0.0068);
          orientRivet(g, Math.sin(aa) * rr, yy, Math.cos(aa) * rr * 1.06, 0, 0.1, 1);
          rv.push(g);
        });
      });
      addW('Chest', 'brass', qa(mergeGeos(rv)), '화살통 황동 스터드');
    }
    // arrows protruding from the quiver mouth
    const offs = [[-0.020, 0.014], [0.016, 0.020], [-0.004, -0.022], [0.022, -0.010], [-0.024, -0.012]];
    const heights = [0.165, 0.145, 0.175, 0.135, 0.155];
    const shafts = [], fins = [], nocks = [];
    offs.forEach(function (of, i) {
      const ox = of[0], oz = of[1], h = heights[i];
      const tiltX = (of[1] / 0.024) * 0.06, tiltZ = -(of[0] / 0.024) * 0.06;
      function arrowG(g) {
        g.rotateX(tiltX); g.rotateZ(tiltZ); g.translate(ox, 0, oz);
        return g;
      }
      shafts.push(arrowG(G_tube([[0, -0.16, 0], [0, h * 0.5, 0], [0, h, 0]], 0.0042, { seg: 6, rad: 5, uTile: 0.6, vTile: 1.2 })));
      nocks.push(arrowG(G_loft([{ y: h - 0.004, rx: 0.006, rz: 0.006, n: 2 }, { y: h + 0.012, rx: 0.0045, rz: 0.0045, n: 2 }], 8, { uTile: 0.6, vTile: 0.3, capTop: true })));
      for (let k = 0; k < 3; k++) {
        const ang = k * TAU / 3 + i * 0.5;
        const fin = G_roundBox(0.0018, 0.070, 0.022, 0.004, { bevel: 0.0008, tile: 6 });
        fin.translate(0, 0, 0.016);
        fin.rotateY(ang);
        fin.translate(ox, h - 0.055, oz);
        fins.push(fin);
      }
    });
    addW('Chest', 'yew', qa(mergeGeos(shafts)), '화살대 5');
    addW('Chest', 'feather', qa(mergeGeos(fins)), '화살 깃털 15');
    addW('Chest', 'leatherDark', qa(mergeGeos(nocks)), '화살 오늬 5');
  }

  /* ═══════════════════════ NECK + HEAD + HOOD ═══════════════════════ */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.062, rz: 0.060, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.056, rz: 0.057, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.059, rz: 0.062, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'stubble', hairMat: 'hair', browMat: 'hair', irisMat: 'irisGreen', beardMat: 'hair' });
  // short brown fringe peeking out under the hood brow
  [[-0.030, 0.008], [-0.010, 0.003], [0.012, 0.002], [0.031, 0.009]].forEach(function (f, i) {
    const x = f[0], sw = f[1];
    addW('Head', 'hair', G_taper([[x, 1.848, 0.108], [x + sw, 1.838, 0.112], [x + sw * 1.5 - 0.003, 1.822, 0.111], [x + sw * 1.3 - 0.006, 1.808 + 0.005 * (i % 2), 0.108]], function (t) {
      return 0.0072 * (0.82 + 0.22 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.85, 0.8);
    }, { seg: 8, rad: 6, uTile: 0.30, vTile: 0.3, capStart: true, capEnd: true }), '갈색 앞머리 가닥');
  });

  /* ── green hood (HelmetSocket): arched face opening, soft crown, drooping peak ── */
  {
    const aOpen = 1.02; // front opening half angle at the jaw (rad)
    // side & back band wrapping the head; the opening narrows toward the top → arched hood rim
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.62, v);          // 1 at top → 0 at jaw
      const aS = aOpen - 0.44 * k;                 // opening narrows at top → arched brow rim
      const a = lerp(aS, TAU - aS, u);             // right rim → back → left rim
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.834;
      const yBot = 1.515 + 0.100 * edge;           // shoulders at back, tucked under the jaw at the rim
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.045 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);   /* v4.2 — hood rim rounding (3/4 view) */
      const rx = lerp(0.092, lerp(0.122, 0.119, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.106, lerp(0.134, 0.130, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.028 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    addW('HelmetSocket', 'clothGreen', G_patch(hoodFn, 32, 10, {
      thick: 0.016, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); },
      uTile: 2.8, vTile: 2.0, flip: true
    }), '초록 후드 (옆·뒤)');
    // rolled rim around the face opening (right rim ↓ chin → left rim ↑)
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    addW('HelmetSocket', 'clothGreen', G_taper(rimPts, function (t) { return 0.0130 * (0.8 + 0.35 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 7, vTile: 1.4, capStart: true, capEnd: true }), '후드 얼굴 테두리 롤');
    // soft crown cap overlapping the band — v4.2 rounded cosine dome (pure-ellipse sections, 10 rings)
    addW('HelmetSocket', 'clothGreen', G_smooth(G_loft(CHAR.hoodCrownRings(1.820, 1.946, 0.101, 0.116, 0.016, -0.052, 10), 30, { uTile: 2.4, vTile: 1.5, capTop: true }), { tag: 'hood' }), '후드 정수리 캡 (라운딩)');
    // soft drooping peak at the back
    addW('HelmetSocket', 'clothGreen', G_taper([[0, 1.912, -0.052], [0, 1.920, -0.125], [0, 1.898, -0.196], [0, 1.852, -0.242]], function (t) {
      return 0.040 * (1 - 0.86 * Math.pow(t, 1.15)) + 0.005;
    }, { seg: 12, rad: 8, uTile: 2.2, vTile: 1.2, capStart: true, capEnd: true }), '후드 꼬리 (드롭 피크)');
    // brass hood pin
    const pin = G_sphere(0.010, 8, 6); pin.scale(1, 1, 0.55); pin.translate(0, 1.842, 0.130);
    addW('HelmetSocket', 'brass', pin, '후드 황동 핀');
  }

  /* ═══════════════════════ GREEN CLOAK (Cape_0 → Cape_1 → Cape_2) ═══════════════════════ */
  function cloakPoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.232 + 0.076 * t + 0.018 * Math.sin(t * 5.0);
    let x = s * w;
    x *= 1 - 0.050 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.2 + 0.4 + t * 1.4));
    let y = -t * 0.96;
    let z = -0.012 - 0.020 * t - 0.075 * t * t;
    z += 0.034 * Math.sin(t * Math.PI * 1.2 + 0.2) * (0.3 + 0.7 * t);
    const amp = 0.016 + 0.024 * t;
    z += amp * (Math.sin(s * 4.4 + 0.4 + t * 1.4) + 0.42 * Math.sin(s * 8.6 + 1.9 - t * 1.1));
    z -= 0.012 * Math.pow(Math.abs(s), 3) * t;
    const topK = Math.max(0, 1 - t * 7);
    y += 0.050 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.038 * Math.pow(Math.abs(s), 2.6) * topK;
    return [x, y, z];
  }
  add('Cape_0', 'clothGreen', G_sheet(function (u, v) {
    const t = lerp(0.0, 0.37, v);
    const p = cloakPoint(t, u);
    p[0] *= 1 - 0.045 * v * v * Math.abs(Math.sin(u * Math.PI * 2.4 + 0.3)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 11, { uTile: 2.2, vTile: 1.4 }), '초록 망토 상단 (Cape_0)');
  add('Cape_1', 'clothGreen', G_sheet(function (u, v) {
    const t = lerp(0.335, 0.705, v);
    const p = cloakPoint(t, u);
    p[1] += 0.34;
    p[0] *= 1 - 0.06 * v * Math.abs(Math.sin(u * Math.PI * 3.1 + 1.0)) * Math.abs(2 * u - 1);
    return p;
  }, 24, 11, { uTile: 2.2, vTile: 1.4, skip: function (u, v) {
    if (v < 0.6) return false;
    return Math.sin(u * 41 + 1.2) * Math.sin(v * 24) > 0.87 && v > 0.74;
  } }), '초록 망토 중단 (Cape_1)');
  add('Cape_2', 'clothGreen', G_sheet(function (u, v) {
    const tear = 0.06 + 0.14 * Math.pow(Math.abs(Math.sin(u * Math.PI * 4.1 + 0.6)), 0.85) + 0.045 * Math.abs(Math.sin(u * Math.PI * 9.2 + 1.7));
    const tend = 1.0 - tear;
    const t = lerp(0.665, tend, v);
    const p = cloakPoint(t, u);
    p[1] += 0.68;
    p[0] *= 1 - 0.085 * v * Math.abs(Math.sin(u * Math.PI * 3.9 + 0.2)) * Math.abs(2 * u - 1);
    return p;
  }, 28, 13, { uTile: 2.2, vTile: 1.6, skip: function (u, v) {
    if (v < 0.52) return false;
    return (Math.sin(u * 44 + 0.8) * Math.sin(v * 30 + 0.5) > 0.80 && v > 0.66) || (Math.sin(u * 19 + 2.2) * Math.sin(v * 16) > 0.86 && v > 0.82);
  } }), '초록 망토 하단 (찢긴 끝단, Cape_2)');
  // cloak shoulder roll + leather cloak clasps
  add('Cape_0', 'clothGreen', G_tube([[-0.228, 0.046, 0.030], [-0.140, 0.058, 0.000], [-0.05, 0.052, -0.014], [0.05, 0.052, -0.014], [0.140, 0.058, 0.000], [0.228, 0.046, 0.030]], 0.019, { seg: 28, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ═══════════════════════ SHOULDERS · ARMS · LEGS ═══════════════════════ */
  CHAR.buildLeatherPauldron(add, addW, { mat: 'leather', trim: 'brass', label: '가죽 견갑' });
  CHAR.buildSoftArm(add, addW, {
    sleeveMat: 'linen', skinMat: 'skin', foreMat: 'leather', bracerMat: 'leather', strapMat: 'leatherDark',
    handMat: 'leatherDark', shortSleeve: true, sleeveEnd: -0.150, bracer: true, handCurl: 1.0, handLabel: '가죽 장갑 손등'
  });
  CHAR.buildSoftLeg(add, addW, {
    pantsMat: 'leatherDark', bootMat: 'leather', strapMat: 'leatherDark', soleMat: 'leatherDark',
    tallBoot: true, bootCuff: true, kneePad: true, kneeMat: 'leather', toeCap: 'leatherDark'
  });

  /* ═══════════════════════ RECURVE LONGBOW (on L_ShieldSocket) ═══════════════════════ */
  {
    const yewL = [];
    // riser (grip) — wrapped leather
    add('L_ShieldSocket', 'leatherDark', G_loft([
      { y: -0.080, rx: 0.0150, rz: 0.0190, n: 2.4 },
      { y: -0.030, rx: 0.0165, rz: 0.0215, n: 2.5 },
      { y: 0.030, rx: 0.0165, rz: 0.0215, n: 2.5 },
      { y: 0.082, rx: 0.0150, rz: 0.0190, n: 2.4 }
    ], 14, { uTile: 1.4, vTile: 1.2 }), '활 그립 (가죽 감김)');
    // riser core showing above/below the grip + arrow shelf
    add('L_ShieldSocket', 'yew', G_loft([
      { y: 0.075, rx: 0.0130, rz: 0.0170, n: 2.3 },
      { y: 0.115, rx: 0.0155, rz: 0.0220, n: 2.3 },
      { y: 0.150, rx: 0.0140, rz: 0.0200, n: 2.3 }
    ], 12, { uTile: 1.0, vTile: 0.8 }), '활 리저 (상)');
    add('L_ShieldSocket', 'yew', G_loft([
      { y: -0.150, rx: 0.0140, rz: 0.0200, n: 2.3 },
      { y: -0.115, rx: 0.0155, rz: 0.0220, n: 2.3 },
      { y: -0.075, rx: 0.0130, rz: 0.0170, n: 2.3 }
    ], 12, { uTile: 1.0, vTile: 0.8 }), '활 리저 (하)');
    // upper & lower limbs (recurve: belly +Z)
    const limbPts = function (sg) {
      return [[0, sg * 0.140, 0.002], [0, sg * 0.235, 0.046], [0, sg * 0.345, 0.056], [0, sg * 0.465, 0.016], [0, sg * 0.560, -0.052], [0, sg * 0.612, -0.105]];
    };
    [1, -1].forEach(function (sg) {
      add('L_ShieldSocket', 'yew', G_taper(limbPts(sg), function (t) { return 0.0158 * (1 - 0.62 * Math.pow(t, 0.9)) + 0.002; }, { seg: 22, rad: 8, uTile: 1.4, vTile: 2.2, capStart: true, capEnd: true }), sg > 0 ? '활 윗활대 (재귀)' : '활 아랫활대 (재귀)');
      // horn nock
      add('L_ShieldSocket', 'darkSoft', G_taper([[0, sg * 0.600, -0.094], [0, sg * 0.628, -0.118], [0, sg * 0.640, -0.130]], function (t) { return 0.0088 * (1 - 0.45 * t); }, { seg: 8, rad: 6, uTile: 0.8, vTile: 0.5, capStart: true, capEnd: true }), '활 끝 뿔 (오늬)');
      // brass limb ring
      const ring = G_torus(0.0165, 0.0042, 6, 16); ring.rotateX(Math.PI / 2); ring.translate(0, sg * 0.152, 0.004);
      add('L_ShieldSocket', 'brass', ring, '활대 황동 장식 테');
      // leather limb wrap near the tip
      const wrap = G_loft([
        { y: sg * 0.020, rx: 0.0090, rz: 0.0090, n: 2.0 },
        { y: 0, rx: 0.0108, rz: 0.0108, n: 2.0 },
        { y: -sg * 0.020, rx: 0.0112, rz: 0.0112, n: 2.0 }
      ], 10, { uTile: 1.2, vTile: 0.4 });
      wrap.rotateX(sg * -0.34);
      wrap.translate(0, sg * 0.492, 0.022);
      add('L_ShieldSocket', 'leatherDark', wrap, '활대 끝 가죽 감개');
    });
    // brass arrow shelf + riser accents
    const shelf = G_roundBox(0.026, 0.010, 0.036, 0.004, { bevel: 0.002, tile: 8 });
    shelf.translate(0.004, 0.088, 0.018);
    add('L_ShieldSocket', 'brass', shelf, '화살 걸이 (황동)');
    // bowstring (taut, slightly behind the riser)
    add('L_ShieldSocket', 'string', G_tube([[0, 0.618, -0.118], [0, 0.30, -0.108], [0, 0.0, -0.104], [0, -0.30, -0.108], [0, -0.618, -0.118]], 0.0021, { seg: 26, rad: 5, uTile: 1, vTile: 3 }), '활시위');
  }

  /* ═══════════════════════ ARROW nocked in right hand (on R_SwordSocket) ═══════════════════════ */
  {
    // shaft along +Z (fletching tail at −Z, head at +Z)
    add('R_SwordSocket', 'yew', G_tube([[0, 0, -0.110], [0, 0, 0.0], [0, 0, 0.120]], 0.0052, { seg: 12, rad: 6, uTile: 1, vTile: 2 }), '화살대 (손)');
    // broadhead: leaf-shaped steel point
    const head = G_taper([[0, 0, 0.112], [0, 0, 0.136], [0, 0, 0.170], [0, 0, 0.196]], function (t) { return 0.0170 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92) + 0.0012; }, { seg: 10, rad: 6, uTile: 0.8, vTile: 0.8, capStart: true, capEnd: true });
    head.scale(1, 0.40, 1);
    add('R_SwordSocket', 'steelDark', head, '화살 촉 (브로드헤드)');
    // fletching (3 feather vanes)
    for (let k = 0; k < 3; k++) {
      const fin = G_roundBox(0.0020, 0.078, 0.026, 0.005, { bevel: 0.0008, tile: 7 });
      fin.translate(0, 0, 0.018);
      fin.rotateZ(k * TAU / 3);
      fin.translate(0, 0, -0.062);
      add('R_SwordSocket', 'feather', fin, '화살 깃 ' + (k + 1));
    }
    // nock
    const nock = G_loft([{ y: -0.005, rx: 0.007, rz: 0.007, n: 2.0 }, { y: 0.005, rx: 0.005, rz: 0.005, n: 2.0 }], 8, { uTile: 0.5, vTile: 0.3, capStart: true, capEnd: true });
    nock.rotateX(Math.PI / 2); nock.translate(0, 0, -0.110);
    add('R_SwordSocket', 'darkSoft', nock, '화살 오늬');
  }

  /* ═══════════════════════ leather bracer thumb-ring/arm guard trims done in limbs ═══════════════════════ */
};
