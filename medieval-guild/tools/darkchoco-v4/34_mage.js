/* 다크초코 3D 엔진 v4.1 — MAGE (마법사): 보랏빛 로브 · 뾰족 후드 · 흰 수염 · 룬 스태프 · 오브 (23관절 + 5소켓 공통 리그) */
'use strict';

CHAR.build_mage = function (rig, add, addW) {
  const JW = rig.JW;

  /* ═══════════════════════ ROBE UPPER (Chest) ═══════════════════════ */
  const robeUpper = [
    { y: 1.050, rx: 0.176, rz: 0.136, z: 0.000, n: 2.4 },
    { y: 1.120, rx: 0.180, rz: 0.139, z: 0.000, n: 2.4 },
    { y: 1.200, rx: 0.188, rz: 0.146, z: 0.003, n: 2.45 },
    { y: 1.300, rx: 0.200, rz: 0.156, z: 0.006, n: 2.5 },
    { y: 1.390, rx: 0.208, rz: 0.162, z: 0.008, n: 2.5 },
    { y: 1.470, rx: 0.206, rz: 0.157, z: 0.006, n: 2.45 },
    { y: 1.540, rx: 0.188, rz: 0.144, z: 0.003, n: 2.35 },
    { y: 1.590, rx: 0.140, rz: 0.112, z: 0.000, n: 2.15 },
    { y: 1.614, rx: 0.106, rz: 0.092, z: 0.000, n: 2.0 }
  ];
  addW('Chest', 'clothArcane', G_smooth(G_loft(robeUpper, 28, { uTile: 3.0, vTile: 4.2 }), { tag: 'robe' }), '로브 상의 (흉부)');
  // dark under-robe collar visible at the neckline
  addW('Chest', 'clothBlack', G_loft([
    { y: 1.585, rx: 0.118, rz: 0.100, z: 0.002, n: 2.15 },
    { y: 1.625, rx: 0.104, rz: 0.092, z: 0.004, n: 2.05 },
    { y: 1.662, rx: 0.092, rz: 0.086, z: 0.006, n: 2.0 }
  ], 22, { uTile: 2.2, vTile: 0.8 }), '속 로브 깃 (검정)');
  // front stole: two gold-bordered arcane bands running from collar to hem (Chest part)
  [-1, 1].forEach(function (sgn) {
    const off = sgn * 0.105;
    addW('Chest', 'clothArcane', G_patch(function (u, v) {
      const a = Math.PI / 2 + off + (u - 0.5) * 0.085;
      const y = lerp(1.600, 1.062, v);
      const p = loftPoint(robeUpper, Math.min(1.60, Math.max(1.06, y)), a, 0.012);
      return [p[0], y, p[2]];
    }, 4, 14, { thick: 0.012, uTile: 0.5, vTile: 2.6, flip: false }), '로브 앞 스톨 (상)');
    addW('Chest', 'brass', G_tube(function () {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const y = lerp(1.596, 1.066, i / 12);
        const a = Math.PI / 2 + off + sgn * 0.052;
        pts.push(loftPoint(robeUpper, y, a, 0.020));
      }
      return pts;
    }(), 0.0042, { seg: 22, rad: 5, uTile: 4, vTile: 1 }), '스톨 금테 (상)');
  });
  // brass rune clasps across the chest (3 small diamond studs on the stole edges)
  {
    const rv = [];
    [1.52, 1.40, 1.28, 1.16].forEach(function (y) {
      const p = loftPoint(robeUpper, y, Math.PI / 2, 0.012);
      const g = G_rivet(0.0085);
      orientRivet(g, p[0], p[1], p[2], 0, 0.1, 1);
      rv.push(g);
    });
    addW('Chest', 'brass', mergeGeos(rv), '로브 앞 황동 단추');
  }

  /* ═══════════════════════ SHOULDER MANTLE / CAPELET (Chest) ═══════════════════════ */
  addW('Chest', 'clothArcane', G_band({
    a0: 0, a1: TAU, yTop: 1.606, yBotFn: function (a) { return 1.432 + 0.026 * Math.sin(a * 5 + 0.4) + 0.010 * Math.sin(a * 11); },
    rxTop: 0.126, rzTop: 0.106, rxBot: 0.240, rzBot: 0.188, thick: 0.016, nu: 40, nv: 7, uTile: 4.2, vTile: 1.2
  }), '어깨 망토 (케이프릿)');
  addW('Chest', 'brass', G_tube(bandRimPts(0, TAU, function (a) { return 1.436 + 0.026 * Math.sin(a * 5 + 0.4) + 0.010 * Math.sin(a * 11); }, 0.241, 0.189, 44, 0, 0), 0.0062, { closed: true, seg: 60, rad: 6, uTile: 12, vTile: 1 }), '케이프릿 금테');
  // collar crescent + arcane gem clasp
  addW('Chest', 'brass', G_torus(0.095, 0.0085, 7, 30, Math.PI * 1.2).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.1).translate(0, 1.648, 0.010), '깃 금테 크레센트');
  {
    const cls = G_frame(0.070, 0.058, 0.010, 0.014, 0.016);
    place(cls, 0, 1.612, 0.106, -0.25, 0, 0);
    addW('Chest', 'brass', cls, '망토 잠금쇠 (황동)');
    const gem = G_sphere(0.0165, 12, 10); gem.scale(1.0, 1.25, 0.55); gem.translate(0, 1.606, 0.118);
    addW('Chest', 'arcane', gem, '잠금쇠 룬 보석');
    const gemCore = G_sphere(0.0075, 8, 6); gemCore.scale(1, 1.2, 0.6); gemCore.translate(0, 1.606, 0.124);
    addW('Chest', 'arcaneCore', gemCore, '보석 코어');
  }

  /* ═══════════════════════ WAIST — sash · gold cord · tome · scroll case (Pelvis/Spine) ═══════════════════════ */
  addW('Spine', 'clothArcane', G_loft([
    { y: 1.020, rx: 0.184, rz: 0.143, n: 2.4 },
    { y: 1.060, rx: 0.180, rz: 0.139, n: 2.4 },
    { y: 1.100, rx: 0.176, rz: 0.136, n: 2.4 }
  ], 26, { uTile: 3.0, vTile: 0.8 }), '로브 허리 (Spine)');
  addW('Pelvis', 'clothBlack', G_band({
    a0: 0, a1: TAU, yTop: 1.098, yBot: 1.036, rxTop: 0.180, rzTop: 0.140, rxBot: 0.188, rzBot: 0.147,
    thick: 0.014, nu: 32, nv: 3, uTile: 6, vTile: 0.4
  }), '허리 끈 띠 (검정 천)');
  // twisted gold cord (two brass tubes wrapping the waist)
  [1.078, 1.058].forEach(function (y, i) {
    addW('Pelvis', 'brass', G_tube(ellipsePts(0, y, 0, 0.190 + i * 0.002, 0.148 + i * 0.002, 30), 0.0082, { closed: true, seg: 48, rad: 6, uTile: 10, vTile: 1 }), '금실 벨트 코드');
  });
  {
    const knot = G_sphere(0.022, 10, 8); knot.scale(1.1, 0.9, 0.7); knot.translate(0.052, 1.066, 0.156);
    addW('Pelvis', 'brass', knot, '금실 매듭');
    [-1, 1].forEach(function (sg) {
      addW('Pelvis', 'brass', G_taper([[0.052 + sg * 0.012, 1.055, 0.158], [0.060 + sg * 0.022, 0.990, 0.160], [0.064 + sg * 0.026, 0.920, 0.152], [0.062 + sg * 0.028, 0.868, 0.142]], function (t) { return 0.0075 * (1 - 0.25 * t) * (0.8 + 0.3 * Math.sin(t * 9)); }, { seg: 14, rad: 6, uTile: 2, vTile: 1.4, capStart: true, capEnd: true }), '금실 술 장식');
    });
  }
  // spell tome hanging at the left hip
  {
    const yaw = 0.72;
    const cover = G_roundBox(0.118, 0.156, 0.040, 0.010, { bevel: 0.006, tile: 6 });
    place(cover, 0.162, 0.930, 0.062, 0.08, yaw, 0.10);
    addW('Pelvis', 'leatherDark', cover, '마법서 표지 (가죽)');
    const pages = G_roundBox(0.106, 0.144, 0.032, 0.006, { bevel: 0.003, tile: 6 });
    place(pages, 0.162, 0.928, 0.062, 0.08, yaw, 0.10);
    pages.translate(Math.sin(yaw) * 0.008, 0, Math.cos(yaw) * 0.008);
    addW('Pelvis', 'linen', pages, '마법서 책장');
    // brass book corners
    [[-0.048, 0.064], [0.048, 0.064], [-0.048, -0.064], [0.048, -0.064]].forEach(function (c) {
      const cn = G_rivet(0.012);
      cn.translate(c[0], c[1], 0.022);
      cn.rotateY(yaw);
      cn.translate(0.162, 0.930, 0.062);
      addW('Pelvis', 'brass', cn, '마법서 금장 못');
    });
    const clasp = G_roundBox(0.030, 0.052, 0.014, 0.006, { bevel: 0.003, tile: 9 });
    clasp.rotateY(yaw);
    clasp.translate(0.162 + Math.sin(yaw + Math.PI / 2) * 0.0 - 0.0, 0.938, 0.062 + 0.040);
    clasp.rotateX(0); clasp.translate(Math.sin(yaw) * 0.026, 0, Math.cos(yaw) * 0.026);
    addW('Pelvis', 'brass', clasp, '마법서 잠금쇠');
    // strap to belt
    addW('Pelvis', 'leatherDark', G_tube([[0.150, 1.050, 0.110], [0.156, 1.000, 0.090], [0.162, 0.985, 0.070]], 0.0090, { seg: 10, rad: 6, uTile: 3, vTile: 0.6 }), '마법서 걸이끈');
  }
  // scroll case on right back hip
  {
    const sc = G_lathe([[0.026, 0.0], [0.032, 0.014], [0.032, 0.190], [0.026, 0.204]], 14, { uTile: 1.4, vTile: 1.4, capTop: true, capBot: true });
    sc.rotateZ(0.42); sc.rotateY(0.35); sc.translate(-0.176, 0.955, -0.090);
    addW('Pelvis', 'leather', sc, '주문서 통 (가죽 원통)');
    const cap1 = G_torus(0.032, 0.0055, 6, 16); cap1.rotateX(Math.PI / 2); cap1.rotateZ(0.42); cap1.rotateY(0.35); cap1.translate(-0.176 + 0.021, 0.955 + 0.196, -0.090 - 0.014);
    addW('Pelvis', 'brass', cap1, '주문서 통 뚜껑 테');
    const cap2 = G_torus(0.032, 0.0055, 6, 16); cap2.rotateX(Math.PI / 2); cap2.rotateZ(0.42); cap2.rotateY(0.35); cap2.translate(-0.176 + 0.021, 0.955 + 0.196, -0.090 - 0.014);
    addW('Pelvis', 'brass', cap2, '주문서 통 뚜껑 테 2');
  }

  /* ═══════════════════════ ROBE SKIRT — split front, flared, gold hem (Pelvis) ═══════════════════════ */
  const skirtYBot = function (a) { return 0.412 + 0.022 * Math.sin(a * 6 + 0.5) + 0.008 * Math.sin(a * 13); };
  addW('Pelvis', 'clothArcane', G_smooth(G_band({
    a0: 0.17, a1: TAU - 0.17, yTopFn: function (a) { return 1.052; }, yBotFn: skirtYBot,
    rxTop: 0.186, rzTop: 0.146, rxBot: 0.282, rzBot: 0.238, thick: 0.015, nu: 44, nv: 10,
    rFn: function (a, v) { return 1 + 0.020 * Math.sin(a * 7 + v * 2.5) * (0.3 + 0.7 * v); },
    uTile: 5.2, vTile: 2.6
  }), { tag: 'robe' }), '로브 스커트 (앞 트임 · 긴 자락)');
  addW('Pelvis', 'brass', G_tube(bandRimPts(0.17, TAU - 0.17, skirtYBot, 0.284, 0.240, 46, 0, 0), 0.0075, { seg: 70, rad: 6, uTile: 14, vTile: 1 }), '스커트 밑단 금테');
  // front stole continues down the skirt edges (left/right of the split)
  [0.17, TAU - 0.17].forEach(function (a0) {
    addW('Pelvis', 'clothArcane', G_patch(function (u, v) {
      const a = a0 + (a0 < 1 ? 1 : -1) * (0.02 + (u - 0.5) * 0.10);
      const y = lerp(1.046, skirtYBot(a) + 0.012, v);
      const rr = lerp(0.190, 0.286, Math.pow(v, 1.05));
      const rzr = lerp(0.150, 0.242, Math.pow(v, 1.05));
      const m = 1 + 0.020 * Math.sin(a * 7 + v * 2.5) * (0.3 + 0.7 * v);
      return [Math.sin(a) * rr * m, y, Math.cos(a) * rzr * m];
    }, 4, 10, { thick: 0.013, uTile: 0.5, vTile: 2.2, flip: true }), '스톨 자락 (스커트 앞)');
  });
  // under-skirt dark lining glimpsed in the front split
  addW('Pelvis', 'clothBlack', G_band({
    a0: -0.55, a1: 0.55, yTop: 1.030, yBot: 0.560,
    rxTop: 0.168, rzTop: 0.132, rxBot: 0.214, rzBot: 0.170, thick: 0.010, nu: 14, nv: 5, uTile: 2.4, vTile: 1.6
  }), '속 로브 앞자락 (검정)');

  /* ═══════════════════════ NECK + HEAD + LONG WHITE BEARD + TALL HOOD ═══════════════════════ */
  addW('Neck', 'skin', G_loft([
    { y: 1.560, rx: 0.062, rz: 0.060, z: 0.006, n: 2.2 },
    { y: 1.620, rx: 0.056, rz: 0.057, z: 0.008, n: 2.2 },
    { y: 1.680, rx: 0.058, rz: 0.062, z: 0.010, n: 2.2 }
  ], 18, { uTile: 1.4, vTile: 1.0 }), '목');
  CHAR.buildFace(addW, { beard: 'long', hairMat: 'hairWhite', browMat: 'hairWhite', irisMat: 'irisArcane', beardMat: 'hairWhite', eyeShadow: true });
  // white temple locks peeking from the hood
  [-1, 1].forEach(function (sgn) {
    addW('Head', 'hairWhite', G_taper([[sgn * 0.070, 1.842, 0.062], [sgn * 0.082, 1.800, 0.062], [sgn * 0.086, 1.760, 0.052], [sgn * 0.080, 1.722, 0.046]], function (t) {
      return 0.013 * (0.75 + 0.3 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.55, 0.8);
    }, { seg: 10, rad: 6, uTile: 0.3, vTile: 0.5, capStart: true, capEnd: true }), '흰 관자머리 가닥');
  });

  /* ── tall pointed arcane hood (HelmetSocket) ── */
  {
    const aOpen = 1.15;
    const hoodFn = function (u, v) {
      const k = 1 - smooth(0.0, 0.48, v);
      const aS = aOpen - 0.28 * k;
      const a = lerp(aS, TAU - aS, u);
      const edge = Math.pow(Math.abs(2 * u - 1), 1.5);
      const yTop = 1.838;
      const yBot = 1.500 + 0.112 * edge;
      const y = lerp(yTop, yBot, v);
      const flare = 1 + 0.050 * edge * (0.3 + 0.7 * v);
      const vv = Math.pow(v, 0.8);
      const topRound = 0.90 + 0.10 * smooth(0.0, 0.16, v);   /* v4.2 — hood rim rounding (3/4 view) */
      const rx = lerp(0.094, lerp(0.128, 0.124, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const rz = lerp(0.108, lerp(0.140, 0.136, smooth(0.60, 1.0, v)), vv) * flare * topRound;
      const fwd = 0.026 * edge * Math.pow(v, 1.2);
      return [Math.sin(a) * rx, y, 0.016 + Math.cos(a) * (rz + fwd)];
    };
    addW('HelmetSocket', 'clothArcane', G_patch(hoodFn, 32, 10, {
      thick: 0.017, thickFn: function (u, v) { return 0.55 + 0.45 * smooth(0, 0.10, Math.min(u, 1 - u)) * (0.5 + 0.5 * v); },
      uTile: 3.0, vTile: 2.0, flip: true
    }), '마법사 후드 (옆·뒤)');
    // inner hood shadow veil behind the head
    addW('HelmetSocket', 'darkSoft', G_sphere(0.098, 12, 10).scale(1.02, 1.08, 0.55).translate(0, 1.77, -0.020), '후드 안쪽 그늘');
    // gold-trimmed rim around the face opening
    const rimPts = [];
    for (let i = 0; i <= 18; i++) { const p = hoodFn(0, i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    for (let i = 1; i <= 18; i++) { const p = hoodFn(1, 1 - i / 18); rimPts.push([p[0], p[1], p[2] + 0.005]); }
    addW('HelmetSocket', 'brass', G_taper(rimPts, function (t) { return 0.0105 * (0.8 + 0.3 * Math.sin(t * Math.PI)); }, { seg: 40, rad: 7, uTile: 8, vTile: 1.4, capStart: true, capEnd: true }), '후드 얼굴 금테');
    // tall crown — v4.2 rounded cosine dome (pure-ellipse sections, 10 rings)
    addW('HelmetSocket', 'clothArcane', G_smooth(G_loft(CHAR.hoodCrownRings(1.824, 1.978, 0.103, 0.118, 0.016, -0.078, 10, 0.032, 0.042), 30, { uTile: 2.6, vTile: 1.6, capTop: true }), { tag: 'hood' }), '후드 높은 정수리 (라운딩)');
    // long drooping wizard peak
    addW('HelmetSocket', 'clothArcane', G_taper([[0, 1.956, -0.066], [0, 1.978, -0.150], [0, 1.958, -0.248], [0, 1.902, -0.330], [0, 1.830, -0.372]], function (t) {
      return 0.034 * (1 - 0.88 * Math.pow(t, 1.05)) + 0.005;
    }, { seg: 16, rad: 8, uTile: 2.4, vTile: 1.6, capStart: true, capEnd: true }), '후드 뾰족 꼬리 (위저드 피크)');
    // brass peak band + rune gem on the brow of the hood
    const band = G_torus(0.036, 0.0055, 6, 18); band.rotateX(Math.PI / 2); band.translate(0, 1.945, -0.120);
    addW('HelmetSocket', 'brass', band, '후드 꼬리 금테');
    const pin = G_sphere(0.0115, 10, 8); pin.scale(1.0, 1.3, 0.55); pin.translate(0, 1.842, 0.118);
    addW('HelmetSocket', 'brass', pin, '후드 이마 금장식');
    const pinGem = G_sphere(0.0062, 8, 6); pinGem.scale(1, 1.2, 0.6); pinGem.translate(0, 1.842, 0.125);
    addW('HelmetSocket', 'arcaneCore', pinGem, '후드 이마 룬');
  }

  /* ═══════════════════════ LONG ARCANE CAPE (Cape_0 → Cape_1 → Cape_2) with gold hem ═══════════════════════ */
  function mageCapePoint(t, u) {
    const s = (u - 0.5) * 2;
    const w = 0.240 + 0.090 * t + 0.018 * Math.sin(t * 5.0);
    let x = s * w;
    x *= 1 - 0.050 * (0.3 + 0.7 * t) * (0.5 + 0.5 * Math.sin(s * 4.4 + 0.5 + t * 1.5));
    let y = -t * 1.14;
    let z = -0.008 - 0.020 * t - 0.070 * t * t;
    z += 0.038 * Math.sin(t * Math.PI * 1.25 + 0.25) * (0.25 + 0.75 * t);
    const amp = 0.018 + 0.026 * t;
    z += amp * (Math.sin(s * 4.5 + 0.5 + t * 1.5) + 0.44 * Math.sin(s * 8.8 + 2.0 - t * 1.2));
    z -= 0.014 * Math.pow(Math.abs(s), 3) * t;
    const topK = Math.max(0, 1 - t * 6);
    y += 0.052 * Math.pow(Math.abs(s), 1.4) * topK;
    z += 0.040 * Math.pow(Math.abs(s), 2.6) * topK;
    return [x, y, z];
  }
  add('Cape_0', 'clothArcane', G_sheet(function (u, v) { return mageCapePoint(lerp(0.0, 0.365, v), u); }, 26, 12, { uTile: 2.4, vTile: 1.6 }), '마법 망토 상단 (Cape_0)');
  add('Cape_1', 'clothArcane', G_sheet(function (u, v) { const p = mageCapePoint(lerp(0.325, 0.70, v), u); p[1] += 0.34; return p; }, 26, 12, { uTile: 2.4, vTile: 1.6 }), '마법 망토 중단 (Cape_1)');
  add('Cape_2', 'clothArcane', G_sheet(function (u, v) { const t = lerp(0.66, 1.0 + 0.03 * Math.sin(u * Math.PI * 3), v); const p = mageCapePoint(t, u); p[1] += 0.68; return p; }, 30, 12, { uTile: 2.4, vTile: 1.8 }), '마법 망토 하단 (Cape_2)');
  // gold hem trim along the bottom edge (Cape_2 local)
  {
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const u = i / 26;
      const p = mageCapePoint(1.0 + 0.03 * Math.sin(u * Math.PI * 3), u);
      pts.push([p[0], p[1] + 0.68 - 0.004, p[2] + 0.006]);
    }
    add('Cape_2', 'brass', G_taper(pts, function (t) { return 0.0085 * (0.8 + 0.25 * Math.sin(t * Math.PI)); }, { seg: 34, rad: 6, uTile: 12, vTile: 1, capStart: true, capEnd: true }), '마법 망토 금테');
    // rune medallion rows just above the hem
    const rv = [];
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9;
      const p = mageCapePoint(0.93 + 0.02 * Math.sin(u * Math.PI * 3), u);
      const g = G_rivet(0.0078);
      orientRivet(g, p[0], p[1] + 0.68, p[2] - 0.006, 0, 0.15, -1);
      rv.push(g);
    }
    add('Cape_2', 'brass', mergeGeos(rv), '마법 망토 룬 장식');
  }
  add('Cape_0', 'clothArcane', G_tube([[-0.235, 0.050, 0.030], [-0.145, 0.062, 0.000], [-0.05, 0.056, -0.014], [0.05, 0.056, -0.014], [0.145, 0.062, 0.000], [0.235, 0.050, 0.030]], 0.020, { seg: 28, rad: 8, uTile: 3, vTile: 0.5 }), '망토 어깨 롤');

  /* ═══════════════════════ SHOULDERS · ARMS · LEGS ═══════════════════════ */
  CHAR.buildLeatherPauldron(add, addW, { mat: 'clothArcane', trim: 'brass', label: '로브 어깨 가드' });
  CHAR.buildSoftArm(add, addW, {
    sleeveMat: 'clothArcane', foreMat: 'clothArcane', bell: true, trimMat: 'brass',
    handMat: 'skin', handCurl: 0.42, handLabel: '손 (손등)'
  });
  CHAR.buildSoftLeg(add, addW, {
    pantsMat: 'clothBlack', bootMat: 'leatherDark', strapMat: 'leatherDark', soleMat: 'leatherDark',
    tallBoot: true, bootCuff: true, kneePad: false, toeCap: 'brass'
  });
  // brass rune anklets over the boot cuffs
  [-1, 1].forEach(function (sgn) {
    const g = G_torus(0.084, 0.0065, 6, 22); g.rotateX(Math.PI / 2); g.translate(sgn * 0.105, 0.0, 0);
    // attach to shin node in its local frame (knee origin): place at y=+0.02
    g.translate(0, 0.004, 0);
  });

  /* ═══════════════════════ RUNE STAFF (on R_SwordSocket) ═══════════════════════ */
  {
    // gnarled yew shaft from −0.78 (ferrule) to +0.92 (crown)
    add('R_SwordSocket', 'yew', G_taper([[0, -0.78, 0], [0, -0.52, 0.010], [0, -0.22, -0.012], [0, 0.12, 0.010], [0, 0.46, -0.010], [0, 0.72, 0.012], [0, 0.92, 0.000]], function (t) {
      return 0.0185 - 0.0035 * t + 0.0032 * Math.sin(t * 17.0) + 0.0020 * Math.sin(t * 41.0);
    }, { seg: 40, rad: 8, uTile: 1.4, vTile: 5.0, capStart: true, capEnd: true }), '룬 스태프 자루 (고목)');
    // leather grip wrap
    add('R_SwordSocket', 'leatherDark', G_loft([
      { y: -0.105, rx: 0.0215, rz: 0.0215, n: 2.0 },
      { y: -0.020, rx: 0.0225, rz: 0.0225, n: 2.0 },
      { y: 0.090, rx: 0.0220, rz: 0.0220, n: 2.0 },
      { y: 0.128, rx: 0.0210, rz: 0.0210, n: 2.0 }
    ], 14, { uTile: 1.4, vTile: 1.6 }), '스태프 가죽 그립');
    // brass bands
    [-0.560, -0.210, 0.300, 0.760].forEach(function (y, i) {
      const rr = 0.0215 - 0.0012 * (y + 0.78) * 0.6;
      const b = G_torus(0.0235 + 0.002 * (i % 2), 0.0052, 6, 18); b.rotateX(Math.PI / 2); b.translate(0, y, 0.0);
      add('R_SwordSocket', 'brass', b, '스태프 황동 테');
    });
    // ferrule spike
    add('R_SwordSocket', 'brass', G_taper([[0, -0.775, 0], [0, -0.820, 0], [0, -0.875, 0]], function (t) { return 0.0185 * (1 - 0.75 * t); }, { seg: 8, rad: 8, uTile: 1.2, vTile: 0.6, capStart: true, capEnd: true }), '스태프 끝 황동 촉');
    // crown collar
    add('R_SwordSocket', 'brass', G_loft([
      { y: 0.900, rx: 0.026, rz: 0.026, n: 2.2 },
      { y: 0.928, rx: 0.036, rz: 0.036, n: 2.3 },
      { y: 0.952, rx: 0.032, rz: 0.032, n: 2.2 }
    ], 16, { uTile: 1.4, vTile: 0.8 }), '스태프 오브 받침 (황동)');
    // 4 brass talons cradling the orb
    for (let k = 0; k < 4; k++) {
      const ang = k * TAU / 4 + 0.4;
      const pts = [[0.026, 0.945, 0], [0.056, 0.990, 0], [0.058, 1.040, 0], [0.034, 1.078, 0], [0.014, 1.090, 0]];
      const g = G_taper(pts, function (t) { return 0.0085 * (1 - 0.62 * t) + 0.0015; }, { seg: 14, rad: 6, uTile: 1.4, vTile: 0.8, capStart: true, capEnd: true });
      g.rotateY(ang);
      add('R_SwordSocket', 'brass', g, '오브 발톱 장식 ' + (k + 1));
    }
    // the orb: emissive textured crystal + bright core + additive halo
    const orb = G_sphere(0.058, 20, 16);
    orb.translate(0, 1.010, 0);
    add('R_SwordSocket', 'arcane', orb, '스태프 오브 (룬 수정)');
    const core = G_sphere(0.030, 12, 10);
    core.translate(0, 1.010, 0);
    add('R_SwordSocket', 'arcaneCore', core, '오브 코어');
    const halo = G_sphere(0.088, 16, 12);
    halo.translate(0, 1.010, 0);
    add('R_SwordSocket', 'arcaneHalo', halo, '오브 후광');
    // orbiting brass rune ring
    const ring = G_torus(0.074, 0.0048, 6, 26);
    ring.rotateX(0.9); ring.rotateZ(0.3); ring.translate(0, 1.010, 0);
    add('R_SwordSocket', 'brass', ring, '오브 궤도 룬링');
  }

  /* ═══════════════════════ FLOATING ORB above left palm (on L_ShieldSocket) ═══════════════════════ */
  {
    const orb = G_sphere(0.040, 16, 12);
    add('L_ShieldSocket', 'arcane', orb, '왼손 오브 (룬 수정)');
    const core = G_sphere(0.020, 10, 8);
    add('L_ShieldSocket', 'arcaneCore', core, '왼손 오브 코어');
    const halo = G_sphere(0.062, 14, 10);
    add('L_ShieldSocket', 'arcaneHalo', halo, '왼손 오브 후광');
    const ring = G_torus(0.052, 0.0038, 6, 22);
    ring.rotateX(1.05); ring.rotateY(0.4);
    add('L_ShieldSocket', 'brass', ring, '왼손 오브 룬링');
    // small brass cage brackets under the orb
    for (let k = 0; k < 3; k++) {
      const ang = k * TAU / 3 + 0.5;
      const g = G_taper([[0.020, -0.040, 0], [0.038, -0.026, 0], [0.044, -0.004, 0]], function (t) { return 0.0058 * (1 - 0.4 * t); }, { seg: 8, rad: 6, uTile: 1, vTile: 0.5, capStart: true, capEnd: true });
      g.rotateY(ang);
      add('L_ShieldSocket', 'brass', g, '오브 받침 발톱 ' + (k + 1));
    }
  }
};
