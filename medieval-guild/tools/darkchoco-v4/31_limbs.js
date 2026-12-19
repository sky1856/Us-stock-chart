/* 다크초코 3D 엔진 v4 — limbs: pauldrons, arms, gauntlets, legs, sabatons (left built, right mirrored) */
'use strict';

CHAR._limbs = function (add, addW) {

  /* ═══════════════ PAULDRONS (world-rest coords, left => right mirrored) ═══════════════ */
  function buildPauldron() {
    const out = [];
    const push = function (mat, geo, name) { out.push({ mat: mat, geo: geo, name: name }); };

    // main cap dome (asymmetric: long outer skirt, short inner)
    {
      const cx = 0.196, cy = 1.540, cz = 0.004, rx = 0.122, ry = 0.090, rz = 0.136;
      const capFn = function (u, v) {
        const a = u * TAU; // a=0 outward (+X)
        const lamMax = 0.96 + 1.12 * smooth(-0.35, 0.80, Math.cos(a));
        const lam = v * lamMax;
        const tilt = 0.060 * Math.pow(Math.sin(lam), 1.15) * Math.max(0, Math.cos(a));
        return [cx + rx * Math.sin(lam) * Math.cos(a), cy + ry * Math.cos(lam) - tilt, cz + rz * Math.sin(lam) * Math.sin(a)];
      };
      push('steel', G_patch(capFn, 26, 9, { thick: 0.014, uTile: 2.4, vTile: 1.5, flip: true }), '폴드론 캡');
      // rim around cap edge
      const rim = [];
      for (let i = 0; i < 26; i++) rim.push(capFn(i / 26, 1));
      push('steel', G_tube(rim, 0.0062, { closed: true, seg: 44, rad: 6, uTile: 8, vTile: 1 }), '폴드론 캡 테두리');
      // crest ridge over the top
      push('steel', G_tube([[0.088, 1.580, 0.004], [0.128, 1.606, 0.004], [0.182, 1.620, 0.004], [0.236, 1.606, 0.004], [0.282, 1.564, 0.004], [0.312, 1.500, 0.004]], 0.0095, { seg: 22, rad: 7, uTile: 4, vTile: 1 }), '폴드론 크레스트');
      // rivets around cap rim
      const rv = [];
      for (let i = 0; i < 9; i++) {
        const u = i / 9 + 0.06;
        const p = capFn(u, 0.88);
        const c = [cx, cy, cz];
        const g = G_rivet(0.0082);
        orientRivet(g, p[0], p[1], p[2], p[0] - c[0], p[1] - c[1], p[2] - c[2]);
        rv.push(g);
      }
      push('brass', mergeGeos(rv), '폴드론 캡 리벳');
    }

    // lame 1 (hangs below cap around the outer arm)
    {
      const lameFn = function (u, v) {
        const psi = lerp(-1.30, 1.30, u);
        const r = lerp(0.094, 0.107, v);
        const rz = lerp(0.104, 0.118, v);
        const y = lerp(1.478, 1.414 + 0.018 * Math.pow(psi / 1.30, 2), v);
        return [0.214 + r * Math.cos(psi), y, 0.004 + rz * Math.sin(psi)];
      };
      push('steel', G_patch(lameFn, 18, 4, { thick: 0.012, uTile: 1.8, vTile: 0.9, flip: true }), '폴드론 라메 1');
      const rim = []; for (let i = 0; i <= 16; i++) rim.push(lameFn(i / 16, 1));
      push('steel', G_tube(rim, 0.0055, { seg: 24, rad: 6, uTile: 8, vTile: 1 }), '폴드론 라메 1 테두리');
      const rv = [];
      [0.14, 0.5, 0.86].forEach(function (f) {
        const p = lameFn(f, 0.82);
        const g = G_rivet(0.0078);
        orientRivet(g, p[0], p[1], p[2], p[0] - 0.214, 0.1, p[2] - 0.004);
        rv.push(g);
      });
      push('brass', mergeGeos(rv), '폴드론 라메 1 리벳');
    }
    return out;
  }

  /* ═══════════════ ARM (local frames) ═══════════════ */
  function buildArmLocal() {
    const UA = [], FA = [], HD = [];
    function u(mat, geo, name) { UA.push({ mat: mat, geo: geo, name: name }); }
    function f(mat, geo, name) { FA.push({ mat: mat, geo: geo, name: name }); }
    function h(mat, geo, name) { HD.push({ mat: mat, geo: geo, name: name }); }

    /*── UpperArm local: origin shoulder pivot, arm along -Y ──*/
    // mail sleeve (armpit fill)
    u('mail', G_loft([
      { y: 0.030, rx: 0.062, rz: 0.066, n: 2.2 },
      { y: -0.040, rx: 0.068, rz: 0.072, n: 2.2 },
      { y: -0.120, rx: 0.060, rz: 0.064, n: 2.2 }
    ], 18, { uTile: 1.7, vTile: 0.8 }), '체인 소매');
    // rerebrace
    u('steel', G_loft([
      { y: -0.012, rx: 0.076, rz: 0.079, n: 2.2 },
      { y: -0.070, rx: 0.071, rz: 0.075, n: 2.3 },
      { y: -0.160, rx: 0.064, rz: 0.068, n: 2.4 },
      { y: -0.240, rx: 0.058, rz: 0.061, n: 2.3 },
      { y: -0.292, rx: 0.055, rz: 0.058, n: 2.2 }
    ], 20, { uTile: 2, vTile: 3 }), '상완 갑옷 (Rerebrace)');
    // rims
    u('steel', G_tube(ellipsePts(0, -0.014, 0, 0.076, 0.079, 18), 0.0052, { closed: true, seg: 30, rad: 6, uTile: 6, vTile: 1 }), '상완 상단 테두리');
    u('steel', G_tube(ellipsePts(0, -0.290, 0, 0.055, 0.058, 18), 0.0050, { closed: true, seg: 28, rad: 6, uTile: 6, vTile: 1 }), '상완 하단 테두리');
    // leather strap + buckle
    u('leather', G_loft([
      { y: -0.140, rx: 0.070, rz: 0.074, n: 2.3 },
      { y: -0.176, rx: 0.068, rz: 0.072, n: 2.3 }
    ], 18, { uTile: 2.4, vTile: 0.2 }), '상완 가죽 스트랩');
    {
      const bk = G_frame(0.032, 0.026, 0.008, 0.010, 0.006);
      place(bk, 0.062, -0.158, 0.032, 0, 1.05, 0);
      u('brass', bk, '상완 버클');
    }
    // pauldron lames 2 & 3 riding on the arm
    [0, 1].forEach(function (k) {
      const y0 = k === 0 ? -0.018 : -0.076, y1 = k === 0 ? -0.090 : -0.150;
      const r0 = k === 0 ? 0.088 : 0.096, r1 = k === 0 ? 0.099 : 0.104;
      const z0 = k === 0 ? 0.095 : 0.103, z1 = k === 0 ? 0.106 : 0.111;
      const lameFn = function (u2, v) {
        const psi = lerp(-1.36, 1.36, u2);
        const r = lerp(r0, r1, v), rz = lerp(z0, z1, v);
        const y = lerp(y0, y1 + 0.012 * Math.pow(psi / 1.36, 2), v);
        return [r * Math.cos(psi), y, rz * Math.sin(psi)];
      };
      u('steel', G_patch(lameFn, 18, 3, { thick: 0.012, uTile: 1.8, vTile: 0.8, flip: true }), '폴드론 라메 ' + (k + 2));
      const rim = []; for (let i = 0; i <= 14; i++) rim.push(lameFn(i / 14, 1));
      u('steel', G_tube(rim, 0.0053, { seg: 22, rad: 6, uTile: 8, vTile: 1 }), '라메 ' + (k + 2) + ' 테두리');
      const rv = [];
      [0.18, 0.5, 0.82].forEach(function (fr) {
        const p = lameFn(fr, 0.78);
        const g = G_rivet(0.0075);
        orientRivet(g, p[0], p[1], p[2], p[0], 0.1, p[2]);
        rv.push(g);
      });
      u('brass', mergeGeos(rv), '라메 ' + (k + 2) + ' 리벳');
    });

    /*── Forearm local: elbow at origin, wrist at -0.275 ──*/
    // elbow joint mail
    f('mail', G_loft([
      { y: 0.025, rx: 0.054, rz: 0.057, n: 2.2 },
      { y: -0.050, rx: 0.056, rz: 0.060, n: 2.2 }
    ], 16, { uTile: 2, vTile: 0.4 }), '팔꿈치 체인');
    // elbow cop (poleyn) with outer fan
    {
      const rx = 0.064, ry = 0.076, rz = 0.062;
      const copFn = function (u, v) {
        const a = u * TAU; // a=0 → +X (outer)
        const lamMax = 1.12 + 0.62 * smooth(-0.15, 0.85, Math.cos(a));
        const lam = v * lamMax * TAU / 4 * 0.62; // keep in rad: v * lamMax * (π/2)*0.4? simplified below
        const L = v * lamMax * 1.25;
        return [Math.sin(L) * Math.cos(a) * rx, Math.sin(L) * Math.sin(a) * ry, 0.004 - Math.cos(L) * rz];
      };
      f('steel', G_patch(copFn, 22, 7, { thick: 0.012, uTile: 1.2, vTile: 1.0, flip: true }), '엘보 코프 (팔꿈치 갑옷)');
      const rim = []; for (let i = 0; i < 22; i++) rim.push(copFn(i / 22, 1));
      f('steel', G_tube(rim, 0.0055, { closed: true, seg: 34, rad: 6, uTile: 6, vTile: 1 }), '엘보 코프 테두리');
      const rv = [];
      [0.0, 0.5].forEach(function (fr) {
        const p = copFn(fr, 0.82);
        const g = G_rivet(0.0078);
        orientRivet(g, p[0], p[1], p[2], p[0] * 0.4, p[1] * 0.4, -1);
        rv.push(g);
      });
      f('brass', mergeGeos(rv), '엘보 코프 리벳');
    }
    // vambrace
    f('steel', G_loft([
      { y: -0.035, rx: 0.062, rz: 0.066, n: 2.3 },
      { y: -0.075, rx: 0.059, rz: 0.063, n: 2.4 },
      { y: -0.150, rx: 0.054, rz: 0.058, n: 2.4 },
      { y: -0.220, rx: 0.048, rz: 0.052, n: 2.4 },
      { y: -0.262, rx: 0.047, rz: 0.051, n: 2.3 }
    ], 20, { uTile: 2, vTile: 3 }), '전완 갑옷 (Vambrace)');
    f('steel', G_tube(ellipsePts(0, -0.037, 0, 0.062, 0.066, 18), 0.0052, { closed: true, seg: 30, rad: 6, uTile: 6, vTile: 1 }), '전완 상단 테두리');
    f('steel', G_tube(ellipsePts(0, -0.260, 0, 0.047, 0.051, 18), 0.0052, { closed: true, seg: 28, rad: 6, uTile: 6, vTile: 1 }), '전완 손목 테두리');
    [[-0.118, 0.058, 0.062], [-0.200, 0.051, 0.055]].forEach(function (sd) {
      f('leather', G_loft([
        { y: sd[0] + 0.016, rx: sd[1] + 0.003, rz: sd[2] + 0.003, n: 2.3 },
        { y: sd[0] - 0.016, rx: sd[1] + 0.003, rz: sd[2] + 0.003, n: 2.3 }
      ], 16, { uTile: 2.2, vTile: 0.2 }), '전완 가죽 스트랩');
      const bk = G_frame(0.026, 0.022, 0.007, 0.008, 0.005);
      place(bk, (sd[1] + 0.006) * 0.92, sd[0], (sd[2] + 0.006) * 0.38, 0, 1.15, 0);
      f('brass', bk, '전완 버클');
    });

    /*── Hand local: wrist at origin, palm faces -X (left hand) ──*/
    // cuff
    h('steel', G_loft([
      { y: 0.038, rx: 0.052, rz: 0.056, z: 0.004, n: 2.3 },
      { y: 0.000, rx: 0.048, rz: 0.052, z: 0.004, n: 2.4 },
      { y: -0.036, rx: 0.044, rz: 0.048, z: 0.005, n: 2.5 }
    ], 18, { uTile: 1.4, vTile: 0.8 }), '건틀릿 커프');
    h('steel', G_tube(ellipsePts(0, 0.037, 0.004, 0.052, 0.056, 16), 0.005, { closed: true, seg: 26, rad: 6, uTile: 5, vTile: 1 }), '커프 테두리');
    // palm / back-of-hand block
    h('steel', G_loft([
      { y: -0.026, rx: 0.025, rz: 0.044, z: 0.006, n: 2.8 },
      { y: -0.058, rx: 0.028, rz: 0.048, z: 0.008, n: 3.0 },
      { y: -0.090, rx: 0.025, rz: 0.045, z: 0.008, n: 3.0 }
    ], 16, { uTile: 1.4, vTile: 0.8, capBot: true }), '건틀릿 손등 판');
    // leather inner palm strip
    {
      const lp = G_roundBox(0.012, 0.060, 0.070, 0.005, { bevel: 0.003, tile: 8 });
      lp.translate(-0.022, -0.058, 0.008);
      h('leather', lp, '건틀릿 가죽 손바닥');
    }
    // knuckle guard ridge + studs
    h('steel', G_tube([[-0.008, -0.090, -0.038], [-0.012, -0.095, -0.014], [-0.012, -0.097, 0.012], [-0.009, -0.092, 0.042]], 0.0115, { seg: 14, rad: 7, uTile: 2, vTile: 1 }), '너클 가드');
    {
      const rv = [];
      [-0.026, -0.008, 0.010, 0.028].forEach(function (z) {
        const g = G_rivet(0.0068);
        orientRivet(g, -0.022, -0.097, z + 0.008, -1, 0.12, 0);
        rv.push(g);
      });
      h('brass', mergeGeos(rv), '너클 황동 스터드');
    }
    // fingers curled (4)
    for (let i = 0; i < 4; i++) {
      const z = -0.028 + i * 0.0185;
      const len = i === 3 ? 0.92 : 1.0;
      const pts = [
        [-0.008, -0.088, z],
        [-0.028, -0.110 * len - 0.004, z],
        [-0.047, -0.101 * len, z],
        [-0.050, -0.075, z + 0.001],
        [-0.034, -0.059, z + 0.001]
      ];
      h('steel', G_tube(pts, 0.0096, { seg: 14, rad: 6, uTile: 1.5, vTile: 0.5 }), '건틀릿 손가락 ' + (i + 1));
    }
    // thumb
    h('steel', G_tube([[0.004, -0.042, 0.040], [-0.018, -0.058, 0.052], [-0.036, -0.072, 0.044], [-0.041, -0.084, 0.028]], 0.0105, { seg: 14, rad: 6, uTile: 1.5, vTile: 0.5 }), '건틀릿 엄지');
    // back-of-hand ridge
    h('steel', G_tube([[0.024, -0.032, 0.010], [0.030, -0.060, 0.008], [0.027, -0.087, 0.008]], 0.008, { seg: 10, rad: 6, uTile: 2, vTile: 0.5 }), '손등 능선');

    return { UpperArm: UA, Forearm: FA, Hand: HD };
  }

  /* ═══════════════ LEG (local frames, left built) ═══════════════ */
  function buildLegLocal() {
    const TH = [], SH = [], FT = [];
    function th(mat, geo, name) { TH.push({ mat: mat, geo: geo, name: name }); }
    function sh(mat, geo, name) { SH.push({ mat: mat, geo: geo, name: name }); }
    function ft(mat, geo, name) { FT.push({ mat: mat, geo: geo, name: name }); }

    /*── Thigh local: hip at origin, knee at -0.44 ──*/
    th('mail', G_loft([
      { y: 0.010, rx: 0.090, rz: 0.100, n: 2.2 },
      { y: -0.140, rx: 0.085, rz: 0.095, n: 2.2 },
      { y: -0.300, rx: 0.070, rz: 0.078, n: 2.2 },
      { y: -0.435, rx: 0.060, rz: 0.064, n: 2.2 }
    ], 22, { uTile: 2.4, vTile: 1.3 }), '허벅지 체인');
    // cuisse plate (front + sides)
    {
      const yBotFn = function (a) { return -0.335 - 0.030 * Math.pow(Math.max(0, Math.cos(a * 0.55)), 2); };
      th('steel', G_band({
        a0: -1.95, a1: 1.95, yTop: -0.012, yBotFn: yBotFn, rxTop: 0.098, rzTop: 0.110, rxBot: 0.079, rzBot: 0.087,
        thick: 0.012, nu: 22, nv: 6, uTile: 2.2, vTile: 1.6
      }), '허벅지 갑옷 (Cuisse)');
      th('steel', G_tube(bandRimPts(-1.95, 1.95, yBotFn, 0.079, 0.087, 18, 0, 0), 0.0058, { seg: 26, rad: 6, uTile: 8, vTile: 1 }), '허벅지 갑옷 하단 테두리');
      const rv = [];
      [-1.2, -0.6, 0, 0.6, 1.2].forEach(function (a) {
        const g = G_rivet(0.0080);
        orientRivet(g, Math.sin(a) * 0.096, -0.036, Math.cos(a) * 0.107, Math.sin(a), 0.1, Math.cos(a));
        rv.push(g);
      });
      [-0.7, -0.25, 0.25, 0.7].forEach(function (a) {
        const g = G_rivet(0.0078);
        const yb = yBotFn(a) + 0.03;
        orientRivet(g, Math.sin(a) * 0.081, yb, Math.cos(a) * 0.089, Math.sin(a), 0.1, Math.cos(a));
        rv.push(g);
      });
      th('brass', mergeGeos(rv), '허벅지 갑옷 리벳');
    }
    // back thigh leather strap
    th('leather', G_loft([
      { y: -0.175, rx: 0.080, rz: 0.090, n: 2.2 },
      { y: -0.205, rx: 0.078, rz: 0.088, n: 2.2 }
    ], 18, { uTile: 2.6, vTile: 0.2 }), '허벅지 가죽 스트랩');
    // knee bridging lame (on thigh bottom)
    th('steel', G_band({
      a0: -1.05, a1: 1.05, yTop: -0.350, yBot: -0.438, rxTop: 0.073, rzTop: 0.080, rxBot: 0.066, rzBot: 0.072,
      thick: 0.011, nu: 14, nv: 3, uTile: 1.4, vTile: 0.8
    }), '무릎 브리징 라메');
    th('steel', G_tube(bandRimPts(-1.05, 1.05, -0.438, 0.066, 0.072, 12, 0, 0), 0.0052, { seg: 20, rad: 6, uTile: 6, vTile: 1 }), '브리징 라메 테두리');

    /*── Shin local: knee at origin, ankle at -0.385 ──*/
    sh('mail', G_loft([
      { y: 0.030, rx: 0.056, rz: 0.060, n: 2.2 },
      { y: -0.070, rx: 0.058, rz: 0.063, n: 2.2 }
    ], 16, { uTile: 2.2, vTile: 0.4 }), '무릎 체인');
    // knee cop with outer fan wing
    {
      const rx = 0.066, ry = 0.076, rz = 0.070;
      const copFn = function (u, v) {
        const a = u * TAU; // a=0 top(+Y), PI/2 → +X outer
        const lamMax = 1.02 + 0.55 * smooth(-0.4, 1.0, Math.cos(a - Math.PI * 0.5));
        const L = v * lamMax;
        return [Math.sin(L) * Math.sin(a) * rx, Math.sin(L) * Math.cos(a) * ry, 0.004 + Math.cos(L) * rz];
      };
      sh('steel', G_patch(copFn, 24, 7, { thick: 0.013, uTile: 1.3, vTile: 1.0, flip: true }), '니 코프 (무릎 보호대)');
      const rim = []; for (let i = 0; i < 24; i++) rim.push(copFn(i / 24, 1));
      sh('steel', G_tube(rim, 0.0058, { closed: true, seg: 36, rad: 6, uTile: 6, vTile: 1 }), '니 코프 테두리');
      const rv = [];
      [-0.35, 0.0, 0.35].forEach(function (fr) {
        const p = copFn((fr + 1) * 0.25, 0.80);
        const g = G_rivet(0.0080);
        orientRivet(g, p[0], p[1], p[2], p[0] * 0.3, p[1] * 0.3, 1);
        rv.push(g);
      });
      sh('brass', mergeGeos(rv), '니 코프 리벳');
    }
    // greave
    sh('steel', G_loft([
      { y: -0.045, rx: 0.062, rz: 0.068, z: 0.002, n: 2.3, keel: 0.004 },
      { y: -0.120, rx: 0.065, rz: 0.078, z: -0.008, n: 2.4, keel: 0.006 },
      { y: -0.210, rx: 0.060, rz: 0.071, z: -0.007, n: 2.4, keel: 0.006 },
      { y: -0.300, rx: 0.050, rz: 0.056, z: -0.002, n: 2.3, keel: 0.005 },
      { y: -0.378, rx: 0.045, rz: 0.050, z: 0.000, n: 2.3, keel: 0.003 }
    ], 22, { uTile: 2.2, vTile: 3.2 }), '정강이 갑옷 (Greave)');
    sh('steel', G_tube(ellipsePts(0, -0.047, 0.002, 0.062, 0.068, 18), 0.0052, { closed: true, seg: 30, rad: 6, uTile: 6, vTile: 1 }), '정강이 상단 테두리');
    sh('steel', G_tube(ellipsePts(0, -0.376, 0, 0.045, 0.050, 18), 0.0052, { closed: true, seg: 28, rad: 6, uTile: 6, vTile: 1 }), '정강이 하단 테두리');
    // leather straps + buckles on the greave (outer-front)
    [[-0.150, 0.066, 0.074, -0.005], [-0.285, 0.053, 0.060, -0.001]].forEach(function (sd) {
      sh('leather', G_loft([
        { y: sd[0] + 0.017, rx: sd[1] + 0.004, rz: sd[2] + 0.004, z: sd[3], n: 2.35 },
        { y: sd[0] - 0.017, rx: sd[1] + 0.004, rz: sd[2] + 0.004, z: sd[3], n: 2.35 }
      ], 18, { uTile: 2.4, vTile: 0.2 }), '정강이 가죽 스트랩');
      const ang = 1.05;
      const bk = G_frame(0.034, 0.026, 0.008, 0.010, 0.006);
      place(bk, Math.sin(ang) * (sd[1] + 0.010), sd[0], sd[3] + Math.cos(ang) * (sd[2] + 0.010), 0, ang, 0);
      sh('brass', bk, '정강이 버클');
    });

    /*── Foot local: ankle at origin, sole at y=-0.115, toe +Z ──*/
    const FOOT = [
      { z: -0.090, y: -0.088, rx: 0.034, ry: 0.030, n: 2.2 },
      { z: -0.060, y: -0.076, rx: 0.046, ry: 0.041, n: 2.4 },
      { z: -0.015, y: -0.066, rx: 0.052, ry: 0.051, n: 2.5 },
      { z: 0.030, y: -0.080, rx: 0.052, ry: 0.038, n: 2.6 },
      { z: 0.075, y: -0.088, rx: 0.050, ry: 0.030, n: 2.6 },
      { z: 0.120, y: -0.091, rx: 0.044, ry: 0.026, n: 2.5 },
      { z: 0.160, y: -0.095, rx: 0.034, ry: 0.021, n: 2.3 },
      { z: 0.190, y: -0.102, rx: 0.016, ry: 0.012, n: 2.0 }
    ];
    function footAt(z) {
      if (z <= FOOT[0].z) return FOOT[0];
      for (let i = 1; i < FOOT.length; i++) {
        if (z <= FOOT[i].z) {
          const a = FOOT[i - 1], b = FOOT[i], t = (z - a.z) / (b.z - a.z);
          return { z: z, y: lerp(a.y, b.y, t), rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), n: lerp(a.n, b.n, t) };
        }
      }
      return FOOT[FOOT.length - 1];
    }
    ft('steel', G_loftZ(FOOT, 18, { uTile: 1.6, vTile: 2.4, capStart: true, capEnd: true }), '사바톤 (강철 발)');
    // ankle cuff
    ft('steel', G_loft([
      { y: 0.032, rx: 0.048, rz: 0.050, z: -0.004, n: 2.3 },
      { y: -0.010, rx: 0.052, rz: 0.058, z: -0.004, n: 2.4 },
      { y: -0.055, rx: 0.055, rz: 0.068, z: 0.000, n: 2.5 }
    ], 18, { uTile: 1.5, vTile: 0.8 }), '발목 커프');
    ft('steel', G_tube(ellipsePts(0, 0.031, -0.004, 0.048, 0.050, 16), 0.0048, { closed: true, seg: 26, rad: 6, uTile: 5, vTile: 1 }), '발목 커프 테두리');
    // instep lames (3 overlapping plates over the top of the foot)
    [[0.012, 0.066], [0.058, 0.112], [0.104, 0.156]].forEach(function (zz, k) {
      const lameFn = function (u, v) {
        const s = (u - 0.5) * 2;
        const z = lerp(zz[0], zz[1], v);
        const S = footAt(z);
        const ang = s * 1.28;
        return [Math.sin(ang) * (S.rx + 0.004), S.y + Math.cos(ang) * (S.ry + 0.004), z];
      };
      ft('steel', G_patch(lameFn, 12, 3, { thick: 0.009, uTile: 1.0, vTile: 0.4, flip: true }), '인스텝 라메 ' + (k + 1));
      const rv = [];
      [-0.72, 0.72].forEach(function (s) {
        const p = lameFn(0.5 + s * 0.5, 0.8);
        const g = G_rivet(0.0068);
        orientRivet(g, p[0], p[1], p[2], p[0], p[1] + 0.1, 0.15);
        rv.push(g);
      });
      ft('brass', mergeGeos(rv), '인스텝 라메 리벳');
    });
    // toe-out rest stance (left +, right mirrored → -)
    for (let i = 0; i < FT.length; i++) FT[i].geo.rotateY(0.115);

    return { Thigh: TH, Shin: SH, Foot: FT };
  }

  /* ═══════════════ assemble both sides ═══════════════ */
  const SIDES = [{ s: 'L', mir: false }, { s: 'R', mir: true }];
  const armL = buildArmLocal();
  const legL = buildLegLocal();
  const paulL = buildPauldron();

  SIDES.forEach(function (sd) {
    // pauldron parts (world-rest coords for L; mirrored & addW for R)
    const pn = sd.s + '_PauldronSocket';
    paulL.forEach(function (p) {
      // keep the source geometry pristine: L also works on a clone so R can mirror it cleanly
      const g = sd.mir ? mirrorGeoX(p.geo) : p.geo.clone();
      addW(pn, p.mat, g, p.name);
    });
    // arm
    ['UpperArm', 'Forearm', 'Hand'].forEach(function (seg) {
      armL[seg].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + seg, p.mat, g, p.name);
      });
    });
    // leg
    ['Thigh', 'Shin', 'Foot'].forEach(function (seg) {
      legL[seg].forEach(function (p) {
        const g = sd.mir ? mirrorGeoX(p.geo) : p.geo;
        add(sd.s + '_' + seg, p.mat, g, p.name);
      });
    });
  });
};
