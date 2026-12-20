/* 다크초코 3D 엔진 v4 — shared sculpted face (v4.1 refine): almond eyes with layered lids,
   shorter sculpted nose with nostril wings, stern brows, volumetric beard (feathered thick-patch + strand tufts) */
'use strict';

/* spherical cap pointing +Z (for iris / pupil that hug the eyeball surface without z-fight) */
function G_capZ(r, ws, hs, thetaLen) {
  const g = new THREE.SphereGeometry(r, ws, hs, 0, TAU, 0, thetaLen);
  g.rotateX(Math.PI / 2); // +Y pole → +Z
  return g;
}

CHAR.buildFace = function (addW, opt) {
  opt = opt || {};
  const skinMat = opt.skin || 'skin';
  const hairMat = opt.hairMat || 'hair';
  const browMat = opt.browMat || hairMat;
  const irisMat = opt.irisMat || 'iris';
  const beard = opt.beard || 'none';       // none | stubble | full | long
  const eyeShadow = opt.eyeShadow || false; // darkened eye sockets (assassin / hood)

  /* ── skull / face volume ── */
  addW('Head', skinMat, G_smooth(G_loft([
    { y: 1.648, rx: 0.036, rz: 0.044, z: 0.034, n: 2.2 },
    { y: 1.672, rx: 0.055, rz: 0.066, z: 0.027, n: 2.3 },
    { y: 1.700, rx: 0.068, rz: 0.082, z: 0.022, n: 2.4 },
    { y: 1.730, rx: 0.076, rz: 0.091, z: 0.019, n: 2.5 },
    { y: 1.762, rx: 0.0795, rz: 0.0955, z: 0.016, n: 2.55 },
    { y: 1.795, rx: 0.079, rz: 0.094, z: 0.014, n: 2.6 },
    { y: 1.826, rx: 0.073, rz: 0.089, z: 0.012, n: 2.4 },
    { y: 1.852, rx: 0.054, rz: 0.070, z: 0.010, n: 2.2 }
  ], 26, { uTile: 2, vTile: 2, capTop: true }), { tag: 'face' }), '머리 · 얼굴');

  /* ── cheekbones (subtle widening under the eyes) ── */
  [-1, 1].forEach(function (sgn) {
    const ck = G_sphere(0.020, 10, 8);
    ck.scale(0.92, 0.70, 0.55);
    ck.translate(sgn * 0.047, 1.752, 0.083);
    addW('Head', skinMat, ck, '광대뼈');
  });

  /* ── nose: shorter bridge, defined tip, nostril wings ── */
  addW('Head', skinMat, G_loft([
    { y: 1.7385, rx: 0.0100, rz: 0.0080, z: 0.1055, n: 1.8 },
    { y: 1.7445, rx: 0.0158, rz: 0.0130, z: 0.1075, n: 1.9 },
    { y: 1.7520, rx: 0.0172, rz: 0.0162, z: 0.1080, n: 2.0 },
    { y: 1.7655, rx: 0.0132, rz: 0.0136, z: 0.1060, n: 1.9 },
    { y: 1.7815, rx: 0.0110, rz: 0.0110, z: 0.1032, n: 1.9 },
    { y: 1.7995, rx: 0.0094, rz: 0.0090, z: 0.1016, n: 1.85 }
  ], 14, { uTile: 0.6, vTile: 0.5, capTop: true, capBot: true }), '코 (콧등·콧망울)');
  [-1, 1].forEach(function (sgn) {
    const w = G_sphere(0.0076, 10, 8);
    w.scale(0.95, 0.82, 0.95);
    w.translate(sgn * 0.0122, 1.7468, 0.1052);
    addW('Head', skinMat, w, '콧방울');
  });

  /* ── glabella + soft supraorbital fullness (skin), hair brows sit in front ── */
  {
    const gl = G_sphere(0.0125, 8, 6); gl.scale(0.90, 0.72, 0.50); gl.translate(0, 1.7980, 0.1052);
    addW('Head', skinMat, gl, '미간');
  }
  [-1, 1].forEach(function (sgn) {
    const so = G_sphere(0.0225, 10, 7); so.scale(1.0, 0.52, 0.42); so.translate(sgn * 0.031, 1.7935, 0.0995);
    addW('Head', skinMat, so, '눈두덩 위 (안와 상연)');
  });

  /* ── eyes: hooded almond — eyeball + concentric iris cap + heavy upper lid (stern glare) ── */
  [-1, 1].forEach(function (sgn) {
    const ex = sgn * 0.0335, ey = 1.7800, ez = 0.0986;
    const eye = G_sphere(0.0102, 16, 12);
    eye.scale(1.0, 0.90, 0.82);
    eye.translate(ex, ey, ez);
    addW('Head', 'eyeWhite', eye, '안구');
    // iris (cap hugging eyeball, gaze slightly toward camera & down = stern focus)
    const iris = G_capZ(0.01042, 16, 7, 0.88);
    iris.scale(1.0, 0.90, 0.82);
    iris.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', irisMat, iris, '홍채');
    // pupil
    const pup = G_capZ(0.01064, 14, 6, 0.36);
    pup.scale(1.0, 0.90, 0.82);
    pup.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', 'dark', pup, '동공');
    // catchlight
    const cl = G_sphere(0.00095, 6, 5);
    cl.translate(ex - sgn * 0.0026, ey + 0.0022, 0.1063);
    addW('Head', 'glint', cl, '눈 반사광');
    if (eyeShadow) {
      const sh = G_sphere(0.0158, 10, 8); sh.scale(1.12, 0.78, 0.34); sh.translate(ex, ey, 0.1000);
      addW('Head', 'darkSoft', sh, '눈 그늘');
    }
    // upper eyelid: heavy hooded lid covering the top third of the iris
    addW('Head', skinMat, G_taper([[sgn * 0.0200, 1.7772, 0.1044], [sgn * 0.0262, 1.7858, 0.1086], [sgn * 0.0340, 1.7880, 0.1096], [sgn * 0.0418, 1.7858, 0.1084], [sgn * 0.0476, 1.7780, 0.1036]], function (t) {
      return 0.0036 * (0.68 + 0.46 * Math.sin(t * Math.PI));
    }, { seg: 14, rad: 7, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '윗눈꺼풀');
    // lower eyelid (thin, tucked)
    addW('Head', skinMat, G_taper([[sgn * 0.0212, 1.7730, 0.1044], [sgn * 0.0276, 1.7708, 0.1074], [sgn * 0.0344, 1.7702, 0.1082], [sgn * 0.0412, 1.7714, 0.1074], [sgn * 0.0472, 1.7748, 0.1038]], function (t) {
      return 0.0022 * (0.68 + 0.40 * Math.sin(t * Math.PI));
    }, { seg: 12, rad: 6, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '아랫눈꺼풀');
  });

  /* ── eyebrows: thick, low inner end → arched, tapering outer tail (stern) ── */
  [-1, 1].forEach(function (sgn) {
    const pts = [[0.0105, 1.7918, 0.1118], [0.0235, 1.7978, 0.1118], [0.0380, 1.7992, 0.1088], [0.0525, 1.7945, 0.1000], [0.0620, 1.7880, 0.0888]];
    addW('Head', browMat, G_taper(pts.map(function (p) { return [sgn * p[0], p[1], p[2]]; }), function (t) {
      return 0.0085 * Math.pow(1 - t * 0.60, 0.9) * (0.74 + 0.34 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.8));
    }, { seg: 14, rad: 6, uTile: 0.9, vTile: 0.3, capStart: true, capEnd: true }), '눈썹');
  });

  /* ── mouth: thin stern line + lower lip ── */
  addW('Head', 'dark', G_taper([[-0.0170, 1.7168, 0.1036], [-0.0080, 1.7152, 0.1080], [0, 1.7146, 0.1090], [0.0080, 1.7152, 0.1080], [0.0170, 1.7168, 0.1036]], function (t) {
    return 0.0020 * (0.55 + 0.50 * Math.sin(t * Math.PI));
  }, { seg: 10, rad: 5, uTile: 0.5, vTile: 0.2, capStart: true, capEnd: true }), '입술 틈');
  {
    const lip = G_sphere(0.0085, 10, 7); lip.scale(1.9, 0.42, 0.52); lip.translate(0, 1.7102, 0.1058);
    addW('Head', skinMat, lip, '아랫입술');
  }

  /* ── beard variants ── */
  if (beard === 'full' || beard === 'long') {
    const long = beard === 'long';
    const bMat = long ? (opt.beardMat || 'hairWhite') : (opt.beardMat || 'hairGrey');
    const bLen = long ? 0.128 : 0;
    addW('Head', bMat, G_patch(function (u, v) {
      const phi = (u - 0.5) * 2.5;          // -1.25 .. 1.25
      const ap = Math.abs(phi);
      // top edge: lower lip centre, rising over the cheeks to the sideburn
      const yTop = 1.7055 + 0.070 * smooth(0.12, 1.02, ap) - 0.0035 * Math.cos(ap * 6.0);
      // bottom edge: pointed at the chin, sweeping up to the jaw corners
      const yBot = (1.600 - bLen) + (0.118 + bLen * 0.92) * Math.pow(smooth(0.0, 1.18, ap), 1.35) - (long ? 0.020 : 0.014) * Math.exp(-phi * phi * (long ? 13 : 18));
      const y = lerp(yTop, yBot, v);
      // jaw-hugging volume: bulge at mid-length, curl inward toward the tip
      const bulge = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.62);
      let rz = lerp(0.100, 0.129, bulge) - (long ? 0.042 : 0.034) * smooth(0.52, 1.0, v);
      let rx = lerp(0.079, 0.089, bulge) - (long ? 0.044 : 0.036) * smooth(0.48, 1.0, v);
      if (long) rz += 0.018 * Math.sin(v * Math.PI) * (1 - ap * 0.35);
      const wave = 0.0038 * Math.sin(phi * 10 + v * 4.2) * (0.25 + 0.75 * v);
      return [Math.sin(phi) * (rx + wave * 0.6), y + 0.004 * Math.cos(phi * 9 + 1) * v, 0.014 + Math.cos(phi) * (rz + wave)];
    }, 26, 13, {
      thick: long ? 0.019 : 0.018,
      thickFn: function (u, v) {
        const edge = Math.pow(Math.max(0.0001, Math.sin(Math.min(1, Math.max(0, u)) * Math.PI)), 0.42);
        return (0.32 + 0.68 * edge) * (0.62 + 0.38 * smooth(0, 0.28, v));
      },
      uTile: 1.05, vTile: long ? 1.55 : 1.05, flip: false
    }), long ? '긴 흰 수염' : '수염 (턱·볼)');

    // moustache: full, drooping into the beard
    [-1, 1].forEach(function (sgn) {
      addW('Head', bMat, G_taper([[sgn * 0.0032, 1.7348, 0.1178], [sgn * 0.0138, 1.7305, 0.1170], [sgn * 0.0258, 1.7202, 0.1122], [sgn * 0.0368, 1.7072, 0.1034], [sgn * 0.0425, 1.6958, 0.0946]], function (t) {
        return 0.0080 * (0.60 + 0.55 * Math.sin(Math.min(1, t * 1.08) * Math.PI * 0.92)) * (1 - 0.35 * t * t);
      }, { seg: 14, rad: 7, uTile: 0.34, vTile: 0.42, capStart: true, capEnd: true }), '콧수염');
    });
    // under-lip tuft bridging moustache → beard
    {
      const sp = G_sphere(0.0110, 10, 7); sp.scale(1.05, 0.72, 0.55); sp.translate(0, 1.7078, 0.1122);
      addW('Head', bMat, sp, '입술 아래 턱수염');
    }
    // sideburn link (cheek beard → temple hair)
    [-1, 1].forEach(function (sgn) {
      addW('Head', bMat, G_taper([[sgn * 0.0772, 1.784, 0.030], [sgn * 0.0790, 1.754, 0.041], [sgn * 0.0762, 1.732, 0.051], [sgn * 0.0695, 1.713, 0.058]], function (t) {
        return 0.0102 * (0.72 + 0.28 * Math.sin(t * Math.PI));
      }, { seg: 8, rad: 6, uTile: 0.3, vTile: 0.4, capStart: true, capEnd: true }), '구레나룻');
    });
    if (long) {
      // layered lock tufts for the long beard silhouette
      [[-0.027, 0.030], [0.027, 0.030], [0.0, 0.060]].forEach(function (d) {
        const bx = d[0], ext = d[1];
        addW('Head', bMat, G_taper([[bx, 1.640, 0.102], [bx * 1.14, 1.590, 0.120], [bx * 0.86, 1.535, 0.119], [bx * 0.52, 1.485 - ext, 0.106]], function (t) {
          return (0.020 - 3.4 * Math.abs(bx)) * (0.85 + 0.20 * Math.sin(t * Math.PI)) * Math.pow(1 - t, 0.72);
        }, { seg: 12, rad: 7, uTile: 0.6, vTile: 0.9, capStart: true, capEnd: true }), '수염 결 (긴 층)');
      });
    }
  } else if (beard === 'stubble') {
    // short trimmed beard hugging the jaw
    const stMat = opt.beardMat || 'hairGrey';
    addW('Head', stMat, G_patch(function (u, v) {
      const phi = (u - 0.5) * 2.6, ap = Math.abs(phi);
      const yTop = 1.708 + 0.075 * smooth(0.05, 1.1, ap);
      const yBot = 1.650 + 0.108 * Math.pow(smooth(0.0, 1.2, ap), 1.3);
      const y = lerp(yTop, yBot, v);
      const bulge = Math.sin(v * Math.PI);
      const rx = 0.0790 + 0.0045 * bulge - 0.012 * smooth(0.55, 1, v);
      const rz = 0.0940 + 0.0065 * bulge - 0.014 * smooth(0.55, 1, v);
      return [Math.sin(phi) * rx, y, 0.016 + Math.cos(phi) * rz];
    }, 20, 8, {
      thick: 0.0075,
      thickFn: function (u, v) { return (0.4 + 0.6 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.5)) * (0.62 + 0.38 * v); },
      uTile: 1.0, vTile: 0.8, flip: false
    }), '짧은 수염 (다듬음)');
    // light moustache
    [-1, 1].forEach(function (sgn) {
      addW('Head', stMat, G_taper([[sgn * 0.003, 1.7318, 0.1140], [sgn * 0.0155, 1.7276, 0.1128], [sgn * 0.0285, 1.7178, 0.1070]], function (t) {
        return 0.0048 * (0.62 + 0.48 * Math.sin(t * Math.PI));
      }, { seg: 8, rad: 6, uTile: 0.3, vTile: 0.3, capStart: true, capEnd: true }), '콧수염 (옅음)');
    });
  }
};
