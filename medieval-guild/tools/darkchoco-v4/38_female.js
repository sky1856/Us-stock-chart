/* 다크초코 3D 엔진 v4.2 — 여성 4직업 체형 프리셋 (여전사·여궁수·여법사·여암살자)
   - same 23-joint + 5-socket contract as the male presets (identical joint / socket names)
   - slim waist / narrower shoulders / fuller hips / slimmer limbs via a per-vertex female morph of the class parts
   - female face (soft jawline, larger lash-lined eyes, fuller lips), hair styles (ponytail / braid / long / knot)
   - class-exclusive outfit parts (corset & bust trim, laced bodice, sash & stole, chest harness)
   - hood crown curvature rounding helper (used by archer / mage / assassin hoods, both genders) */
'use strict';

/* ─────────── registry: female presets share the base class motion grammar ─────────── */
CHAR.FEMALE_DEFS = {
  fwarrior: { base: 'warrior', kr: '여전사', en: 'F.WARRIOR', root: 'DarkChoco_v4_FWarrior', tag: '피팅 판금 · 대검 · 실드', tagEn: 'FITTED PLATE · GREATSWORD · SHIELD' },
  farcher: { base: 'archer', kr: '여궁수', en: 'F.ARCHER', root: 'DarkChoco_v4_FArcher', tag: '피팅 가죽 · 망토 · 활 · 땋은 머리', tagEn: 'FITTED LEATHER · CLOAK · BOW · BRAID' },
  fmage: { base: 'mage', kr: '여법사', en: 'F.MAGE', root: 'DarkChoco_v4_FMage', tag: '피팅 로브 · 후드 · 스태프 · 오브', tagEn: 'FITTED ROBE · HOOD · STAFF · ORB' },
  fassassin: { base: 'assassin', kr: '여암살자', en: 'F.ASSASSIN', root: 'DarkChoco_v4_FAssassin', tag: '밀착 경갑 · 두건 · 쌍단검', tagEn: 'SLEEK LIGHT ARMOR · HOOD · TWIN DAGGERS' }
};
CHAR.FEMALE_ORDER = ['fwarrior', 'farcher', 'fmage', 'fassassin'];
CHAR.ALL_CLASSES = null;   /* filled after the definitions below */
(function () {
  const F = CHAR.FEMALE_DEFS;
  CHAR.FEMALE_ORDER.forEach(function (k) {
    const d = F[k];
    CHAR.CLASSES[k] = { key: k, kr: d.kr, en: d.en, root: d.root, tag: d.tag, tagEn: d.tagEn, female: true, base: d.base };
    CHAR.SOCKETS_BY_CLASS[k] = CHAR.SOCKETS_BY_CLASS[d.base].map(function (s) { return Object.assign({}, s); });
  });
  CHAR.ALL_CLASSES = CHAR.CLASS_ORDER.concat(CHAR.FEMALE_ORDER);
})();

/* parts produced by the shared male face builder (36_face.js) + class face extras — replaced by the female face / hair */
CHAR.FACE_SKIP = {};
['머리 · 얼굴', '광대뼈', '코 (콧등·콧망울)', '콧방울', '미간', '눈두덩 위 (안와 상연)', '안구', '홍채', '동공', '눈 반사광', '눈 그늘',
  '윗눈꺼풀', '아랫눈꺼풀', '눈썹', '입술 틈', '아랫입술', '긴 흰 수염', '수염 (턱·볼)', '콧수염', '입술 아래 턱수염', '구레나룻',
  '수염 결 (긴 층)', '짧은 수염 (다듬음)', '콧수염 (옅음)', '갈색 앞머리 가닥', '흰 관자머리 가닥'].forEach(function (n) { CHAR.FACE_SKIP[n] = 1; });

/* ─────────── hood curvature rounding helper (v4.2) — smooth cosine dome profile with pure-ellipse sections ─────────── */
CHAR.hoodCrownRings = function (yBase, yTop, rxBase, rzBase, zBase, zTop, nR, endRx, endRz) {
  const out = [];
  nR = nR || 10;
  endRx = endRx === undefined ? 0.014 : endRx;
  endRz = endRz === undefined ? 0.018 : endRz;
  for (let i = 0; i <= nR; i++) {
    const t = i / nR, ang = t * Math.PI * 0.5;
    const k = Math.cos(ang), s = Math.sin(ang);
    const zt = t * t * (3 - 2 * t);
    out.push({
      y: yBase + (yTop - yBase) * s,
      rx: endRx + (rxBase - endRx) * Math.pow(k, 0.94),
      rz: endRz + (rzBase - endRz) * Math.pow(k, 0.94),
      z: zBase + (zTop - zBase) * zt,
      n: 2.0
    });
  }
  return out;
};

/* ─────────── female body morph (per-vertex, rest-pose world coordinates) ─────────── */
function _femBell(x, c, s) { const t = (x - c) / s; return Math.exp(-t * t); }
CHAR._femPoint = function (x, y, z, node, wx, wy, wz) {
  if (/_UpperArm$/.test(node) || /_Forearm$/.test(node) || /_Hand$/.test(node)) {
    const s = /_Hand$/.test(node) ? 0.90 : 0.86;
    return [wx + (x - wx) * s, y, wz + (z - wz) * s];
  }
  if (/_Thigh$/.test(node) || /_Shin$/.test(node) || /_Foot$/.test(node)) {
    const s = /_Foot$/.test(node) ? 0.90 : 0.86;
    return [wx + (x - wx) * s, y, wz + (z - wz) * s];
  }
  if (node === 'Head') return [x * 0.95, y, 0.014 + (z - 0.014) * 0.95];
  if (node === 'Neck') return [x * 0.84, y, 0.012 + (z - 0.012) * 0.84];
  if (node === 'Chest' || node === 'Spine' || node === 'Pelvis') {
    const waist = _femBell(y, 1.135, 0.085);
    const hip = _femBell(y, 0.975, 0.075);
    const chest = _femBell(y, 1.40, 0.10);
    const shoulder = smooth(1.50, 1.62, y);
    const sx = 0.885 - 0.095 * waist + 0.020 * hip - 0.018 * shoulder;
    const sz = 0.905 - 0.065 * waist + 0.020 * hip - 0.015 * chest;
    let nx = x * sx;
    let nz = 0.012 + (z - 0.012) * sz;
    /* bust contour — front-facing torso vertices only */
    if (z > 0.035 && y > 1.22 && y < 1.58) {
      const fy = _femBell(y, 1.405, 0.062);
      const g1 = _femBell(x, 0.056, 0.042), g2 = _femBell(x, -0.056, 0.042);
      const front = smooth(0.03, 0.11, z - 0.012);
      nz += 0.034 * fy * (g1 + g2) * front;
    }
    return [nx, y, nz];
  }
  if (node === 'Cape_0' || node === 'Cape_1' || node === 'Cape_2') return [x * 0.91, y, z];
  if (node === 'L_PauldronSocket' || node === 'R_PauldronSocket') {
    const px = (x >= 0 ? 1 : -1) * 0.118;
    return [px + (x - px) * 0.88, y, 0.004 + (z - 0.004) * 0.90];
  }
  if (node === 'HelmetSocket') {
    const s = 0.93;
    return [x * s, wy + (y - wy) * s, wz + (z - wz) * s];
  }
  return [x, y, z];
};
CHAR._femMorphGeo = function (geo, node, JW) {
  const w = JW[node];
  if (!w) return geo;
  const wx = w.x || 0, wy = w.y || 0, wz = w.z || 0;
  const pos = geo.attributes.position;
  if (!pos) return geo;
  const arr = pos.array;
  for (let i = 0; i < arr.length; i += 3) {
    const q = CHAR._femPoint(arr[i] + wx, arr[i + 1] + wy, arr[i + 2] + wz, node, wx, wy, wz);
    arr[i] = q[0] - wx; arr[i + 1] = q[1] - wy; arr[i + 2] = q[2] - wz;
  }
  pos.needsUpdate = true;
  return geo;
};

/* ─────────── female face (soft jawline · larger lash-lined eyes · fuller rose lips) ─────────── */
CHAR.buildFaceFemale = function (addW, opt) {
  opt = opt || {};
  const skinMat = opt.skin || 'skin';
  const hairMat = opt.hairMat || 'hair';
  const browMat = opt.browMat || hairMat;
  const irisMat = opt.irisMat || 'iris';
  const lipMat = opt.lipMat || 'lip';
  const eyeWhite = opt.eyeWhite || 'eyeWhiteF';
  const lashMat = opt.lashMat || 'dark';

  /* oval skull — narrow chin, softer jaw corner */
  addW('Head', skinMat, G_smooth(G_loft([
    { y: 1.650, rx: 0.026, rz: 0.034, z: 0.036, n: 2.05 },
    { y: 1.668, rx: 0.044, rz: 0.056, z: 0.031, n: 2.15 },
    { y: 1.692, rx: 0.058, rz: 0.074, z: 0.025, n: 2.25 },
    { y: 1.722, rx: 0.067, rz: 0.084, z: 0.021, n: 2.35 },
    { y: 1.756, rx: 0.072, rz: 0.090, z: 0.017, n: 2.4 },
    { y: 1.792, rx: 0.0725, rz: 0.090, z: 0.015, n: 2.45 },
    { y: 1.824, rx: 0.068, rz: 0.085, z: 0.012, n: 2.3 },
    { y: 1.850, rx: 0.050, rz: 0.066, z: 0.010, n: 2.2 }
  ], 28, { uTile: 2, vTile: 2, capTop: true }), { tag: 'faceF' }), '여성 얼굴 (부드러운 턱선)');

  [-1, 1].forEach(function (sgn) {
    const ck = G_sphere(0.020, 10, 8); ck.scale(0.95, 0.78, 0.55); ck.translate(sgn * 0.043, 1.748, 0.083);
    addW('Head', skinMat, ck, '여성 볼');
  });

  /* small nose */
  addW('Head', skinMat, G_loft([
    { y: 1.7420, rx: 0.0080, rz: 0.0070, z: 0.1035, n: 1.8 },
    { y: 1.7470, rx: 0.0125, rz: 0.0112, z: 0.1055, n: 1.9 },
    { y: 1.7535, rx: 0.0138, rz: 0.0135, z: 0.1060, n: 2.0 },
    { y: 1.7660, rx: 0.0104, rz: 0.0110, z: 0.1040, n: 1.9 },
    { y: 1.7820, rx: 0.0088, rz: 0.0090, z: 0.1014, n: 1.85 },
    { y: 1.7990, rx: 0.0078, rz: 0.0078, z: 0.1000, n: 1.8 }
  ], 14, { uTile: 0.6, vTile: 0.5, capTop: true, capBot: true }), '여성 코');
  [-1, 1].forEach(function (sgn) {
    const w = G_sphere(0.0058, 8, 6); w.scale(0.95, 0.8, 0.95); w.translate(sgn * 0.0102, 1.7492, 0.1040);
    addW('Head', skinMat, w, '여성 콧방울');
  });

  [-1, 1].forEach(function (sgn) {
    const so = G_sphere(0.019, 10, 7); so.scale(1.0, 0.45, 0.40); so.translate(sgn * 0.029, 1.7935, 0.0978);
    addW('Head', skinMat, so, '여성 눈두덩 위');
  });

  /* eyes — larger almond, lash line with winged flick + outer lashes */
  [-1, 1].forEach(function (sgn) {
    const ex = sgn * 0.0315, ey = 1.7812, ez = 0.0958;
    const eye = G_sphere(0.0118, 16, 12); eye.scale(1.0, 0.92, 0.82); eye.translate(ex, ey, ez);
    addW('Head', eyeWhite, eye, '여성 안구');
    const iris = G_capZ(0.01205, 16, 7, 0.92); iris.scale(1.0, 0.92, 0.82); iris.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', irisMat, iris, '여성 홍채');
    const pup = G_capZ(0.01232, 14, 6, 0.38); pup.scale(1.0, 0.92, 0.82); pup.translate(ex - sgn * 0.0004, ey - 0.0006, ez);
    addW('Head', 'dark', pup, '여성 동공');
    const cl = G_sphere(0.0013, 6, 5); cl.translate(ex - sgn * 0.0030, ey + 0.0028, 0.1052);
    addW('Head', 'glint', cl, '여성 눈 반사광');
    const cl2 = G_sphere(0.0007, 6, 5); cl2.translate(ex + sgn * 0.0022, ey - 0.0026, 0.1046);
    addW('Head', 'glint', cl2, '여성 눈 반사광 (소)');
    addW('Head', skinMat, G_taper([[sgn * 0.0172, 1.7800, 0.1030], [sgn * 0.0248, 1.7890, 0.1088], [sgn * 0.0330, 1.7920, 0.1102], [sgn * 0.0412, 1.7892, 0.1086], [sgn * 0.0482, 1.7804, 0.1030]], function (t) {
      return 0.0036 * (0.66 + 0.44 * Math.sin(t * Math.PI));
    }, { seg: 14, rad: 7, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '여성 윗눈꺼풀');
    addW('Head', skinMat, G_taper([[sgn * 0.0184, 1.7738, 0.1032], [sgn * 0.0260, 1.7712, 0.1072], [sgn * 0.0338, 1.7706, 0.1082], [sgn * 0.0414, 1.7720, 0.1070], [sgn * 0.0480, 1.7762, 0.1028]], function (t) {
      return 0.0020 * (0.66 + 0.4 * Math.sin(t * Math.PI));
    }, { seg: 12, rad: 6, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '여성 아랫눈꺼풀');
    addW('Head', lashMat, G_taper([[sgn * 0.0180, 1.7778, 0.1046], [sgn * 0.0256, 1.7862, 0.1100], [sgn * 0.0332, 1.7888, 0.1118], [sgn * 0.0416, 1.7862, 0.1104], [sgn * 0.0492, 1.7790, 0.1044], [sgn * 0.0548, 1.7834, 0.1008]], function (t) {
      return 0.0028 * (0.42 + 0.72 * Math.sin(Math.min(1, t * 1.1) * Math.PI)) * (1 - 0.25 * t);
    }, { seg: 16, rad: 6, uTile: 0.8, vTile: 0.3, capStart: true, capEnd: true }), '여성 속눈썹 라인 (윙)');
    [0.58, 0.72, 0.86].forEach(function (tt, k) {
      const bx = lerp(0.020, 0.049, tt) * sgn, by = 1.7862 + 0.0045 * Math.sin(tt * Math.PI) + 0.001, bz = 0.1095 - Math.abs(tt - 0.5) * 0.016;
      addW('Head', lashMat, G_taper([[bx, by, bz], [bx + sgn * 0.0042, by + 0.0040 + k * 0.0006, bz + 0.0012], [bx + sgn * 0.0072, by + 0.0068 + k * 0.001, bz + 0.0006]], function (t) { return 0.0013 * (1 - 0.7 * t) + 0.0003; }, { seg: 6, rad: 5, uTile: 0.5, vTile: 0.3, capStart: true, capEnd: true }), '여성 속눈썹 ' + (k + 1));
    });
  });

  /* arched slim brows */
  [-1, 1].forEach(function (sgn) {
    const pts = [[0.0098, 1.7920, 0.1104], [0.0222, 1.7982, 0.1108], [0.0362, 1.8000, 0.1082], [0.0502, 1.7952, 0.1002], [0.0602, 1.7878, 0.0888]];
    addW('Head', browMat, G_taper(pts.map(function (p) { return [sgn * p[0], p[1], p[2]]; }), function (t) {
      return 0.0052 * Math.pow(1 - t * 0.62, 0.9) * (0.72 + 0.36 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.8));
    }, { seg: 14, rad: 6, uTile: 0.9, vTile: 0.3, capStart: true, capEnd: true }), '여성 눈썹');
  });

  /* fuller rose lips */
  addW('Head', lipMat, G_sphere(0.0100, 12, 8).scale(1.75, 0.34, 0.55).translate(0, 1.7165, 0.1058), '여성 윗입술');
  addW('Head', lipMat, G_sphere(0.0102, 12, 8).scale(1.85, 0.52, 0.60).translate(0, 1.7110, 0.1062), '여성 아랫입술');
  addW('Head', 'dark', G_taper([[-0.0148, 1.7138, 0.1070], [-0.0072, 1.7124, 0.1100], [0, 1.7120, 0.1108], [0.0072, 1.7124, 0.1100], [0.0148, 1.7138, 0.1070]], function (t) {
    return 0.0013 * (0.55 + 0.5 * Math.sin(t * Math.PI));
  }, { seg: 10, rad: 5, uTile: 0.5, vTile: 0.2, capStart: true, capEnd: true }), '여성 입술 틈');
  const chin = G_sphere(0.012, 8, 6); chin.scale(1.0, 0.72, 0.5); chin.translate(0, 1.690, 0.1055);
  addW('Head', skinMat, chin, '여성 턱끝');
};

/* ─────────── female hair styles: 'pony' | 'braid' | 'long' | 'knot' ─────────── */
CHAR.HEAD_RINGS_F = [
  { y: 1.650, rx: 0.026, rz: 0.034, z: 0.036 },
  { y: 1.700, rx: 0.060, rz: 0.078, z: 0.024 },
  { y: 1.730, rx: 0.068, rz: 0.086, z: 0.020 },
  { y: 1.760, rx: 0.072, rz: 0.090, z: 0.017 },
  { y: 1.800, rx: 0.0728, rz: 0.090, z: 0.014 },
  { y: 1.830, rx: 0.067, rz: 0.084, z: 0.012 },
  { y: 1.856, rx: 0.046, rz: 0.060, z: 0.010 }
];
function _headRingF(y) {
  const R = CHAR.HEAD_RINGS_F;
  if (y <= R[0].y) return R[0];
  for (let j = 1; j < R.length; j++) {
    if (y <= R[j].y) {
      const a = R[j - 1], b = R[j], t = (y - a.y) / (b.y - a.y);
      return { y: y, rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t), z: lerp(a.z, b.z, t) };
    }
  }
  return R[R.length - 1];
}
CHAR.buildHairFemale = function (addW, style, opt) {
  opt = opt || {};
  const HM = opt.hairMat || 'hair';
  const trim = opt.trim || 'brass';
  /* cap: apex crown → hairline, wrapping temples → back → nape */
  addW('Head', HM, G_patch(function (u, v) {
    const phi = lerp(1.00, TAU - 1.00, u);
    const backness = (1 - Math.cos(phi)) / 2;
    const yBot = lerp(1.836, 1.700, smooth(0.0, 0.86, backness));
    const yTop = 1.882;
    const y = lerp(yTop, yBot, v);
    const base = _headRingF(Math.min(1.856, y));
    const off = 0.0085 * (0.65 + 0.35 * smooth(0, 0.25, v));
    let kx = 1, kz = 1;
    if (y > 1.856) { const tt = clamp((y - 1.856) / (yTop - 1.856), 0, 1); const kk = Math.sqrt(Math.max(0, 1 - tt * tt)); kx = kz = kk; }
    return [Math.sin(phi) * (base.rx * 1.0 + off) * kx, y, base.z + Math.cos(phi) * (base.rz + off) * kz];
  }, 30, 12, {
    thick: 0.013,
    thickFn: function (u, v) { return 0.50 + 0.50 * smooth(0, 0.16, v) * (0.6 + 0.4 * Math.sin(u * Math.PI)); },
    uTile: 2.2, vTile: 1.6, flip: true
  }), '머리카락 캡');

  /* soft parted bangs — tapered strands across the forehead */
  const bangs = [[-0.036, -0.012, 0.010], [-0.018, 0.006, 0.014], [0.002, 0.010, 0.012], [0.021, -0.004, 0.014], [0.038, 0.010, 0.008]];
  bangs.forEach(function (b, i) {
    const x0 = b[0], sw = b[1], ln = b[2];
    addW('Head', HM, G_taper([[x0, 1.852, 0.070], [x0 + sw * 0.4, 1.840, 0.090], [x0 + sw, 1.822, 0.100], [x0 + sw * 1.25, 1.808 - ln * 0.6, 0.101]], function (t) {
      return 0.0072 * (0.85 + 0.2 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.82, 0.85);
    }, { seg: 8, rad: 6, uTile: 0.3, vTile: 0.3, capStart: true, capEnd: true }), '앞머리 가닥 ' + (i + 1));
  });
  /* face-framing side locks */
  [-1, 1].forEach(function (sgn) {
    addW('Head', HM, G_taper([[sgn * 0.060, 1.842, 0.048], [sgn * 0.072, 1.800, 0.056], [sgn * 0.074, 1.750, 0.056], [sgn * 0.070, 1.700, 0.050], [sgn * 0.066, 1.664, 0.046]], function (t) {
      return 0.0125 * (0.8 + 0.25 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.62, 0.85);
    }, { seg: 10, rad: 6, uTile: 0.3, vTile: 0.5, capStart: true, capEnd: true }), '옆머리 가닥');
  });

  if (style === 'pony') {
    /* high voluminous ponytail with a gold tie */
    const tie = G_torus(0.030, 0.0075, 6, 18); tie.translate(0, 1.862, -0.060);
    addW('Head', trim, tie, '포니테일 금링');
    addW('Head', HM, G_taper([[0, 1.860, -0.058], [0.004, 1.905, -0.100], [0.010, 1.900, -0.152], [0.014, 1.836, -0.192], [0.012, 1.710, -0.204], [0.006, 1.560, -0.192]], function (t) {
      return 0.037 * (0.62 + 0.42 * Math.sin(t * Math.PI)) * (1 - 0.56 * Math.pow(t, 1.5)) + 0.004;
    }, { seg: 18, rad: 8, uTile: 1.4, vTile: 1.8, capStart: true, capEnd: true }), '포니테일 (하이)');
    addW('Head', HM, G_taper([[0.010, 1.870, -0.060], [0.030, 1.898, -0.106], [0.040, 1.860, -0.152], [0.036, 1.760, -0.168]], function (t) {
      return 0.020 * (0.7 + 0.3 * Math.sin(t * Math.PI)) * (1 - 0.55 * t);
    }, { seg: 12, rad: 6, uTile: 0.8, vTile: 0.9, capStart: true, capEnd: true }), '포니테일 곁가닥');
  } else if (style === 'braid') {
    /* side braid draped over the shoulder to the chest */
    const pts = [[0.056, 1.812, 0.022], [0.072, 1.760, 0.048], [0.084, 1.690, 0.076], [0.092, 1.600, 0.100], [0.096, 1.500, 0.116], [0.090, 1.400, 0.126], [0.078, 1.320, 0.130]];
    const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    for (let k = 0; k < 11; k++) {
      const t = k / 10;
      const c = curve.getPointAt(t);
      const r = 0.030 * (1 - 0.42 * t) + 0.004;
      const seg = G_sphere(r, 10, 8); seg.scale(0.92, 1.28, 0.86); seg.rotateZ((k % 2 === 0 ? 1 : -1) * 0.42); seg.rotateX(0.18);
      seg.translate(c.x + (k % 2 === 0 ? -0.004 : 0.004), c.y, c.z);
      addW('Head', HM, seg, '땋은 머리 마디 ' + (k + 1));
    }
    const end = curve.getPointAt(1);
    const tie = G_torus(0.020, 0.006, 6, 16); tie.rotateX(Math.PI / 2); tie.translate(end.x, end.y - 0.012, end.z);
    addW('Head', trim, tie, '땋은 머리 금링');
    addW('Head', HM, G_taper([[end.x, end.y - 0.016, end.z], [end.x - 0.004, end.y - 0.050, end.z + 0.004], [end.x - 0.006, end.y - 0.095, end.z + 0.002]], function (t) { return 0.018 * (1 - 0.72 * t); }, { seg: 8, rad: 6, uTile: 0.5, vTile: 0.5, capStart: true, capEnd: true }), '땋은 머리 끝 묶음');
  } else if (style === 'long') {
    /* long flowing hair — two front locks over the shoulders + back sheet */
    [-1, 1].forEach(function (sgn) {
      addW('Head', HM, G_taper([[sgn * 0.062, 1.836, 0.040], [sgn * 0.076, 1.780, 0.052], [sgn * 0.080, 1.700, 0.062], [sgn * 0.082, 1.600, 0.078], [sgn * 0.080, 1.490, 0.092], [sgn * 0.070, 1.400, 0.098]], function (t) {
        return 0.020 * (0.72 + 0.30 * Math.sin(t * Math.PI)) * Math.pow(1 - t * 0.70, 0.9) + 0.002;
      }, { seg: 16, rad: 7, uTile: 0.6, vTile: 1.2, capStart: true, capEnd: true }), '긴 앞머리 갈래');
    });
    addW('Head', HM, G_sheet(function (u, v) {
      const s = (u - 0.5) * 2;
      const w = 0.078 + 0.030 * v;
      const y = lerp(1.760, 1.400, v);
      const z = -0.062 - 0.030 * v - 0.020 * Math.pow(Math.abs(s), 2.2) + 0.010 * Math.sin(u * Math.PI * 4 + v * 2) * (0.3 + 0.7 * v);
      return [s * w, y + 0.010 * Math.sin(u * Math.PI * 3) * v, z + 0.012 * Math.cos(s * 3.1)];
    }, 16, 10, { thick: 0.014, thickFn: function (u, v) { return 0.55 + 0.45 * Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.5) * (0.5 + 0.5 * v); }, uTile: 1.6, vTile: 1.4, flip: true }), '긴 뒷머리 (시트)');
  } else if (style === 'knot') {
    /* sleek high tail — emerges behind the hood tail */
    const tie = G_torus(0.026, 0.0065, 6, 16); tie.translate(0, 1.860, -0.060);
    addW('Head', trim, tie, '하이 테일 링');
    addW('Head', HM, G_taper([[0, 1.858, -0.058], [0.004, 1.902, -0.104], [0.008, 1.886, -0.156], [0.010, 1.800, -0.186], [0.006, 1.696, -0.186]], function (t) {
      return 0.030 * (0.65 + 0.4 * Math.sin(t * Math.PI)) * (1 - 0.55 * Math.pow(t, 1.4)) + 0.003;
    }, { seg: 14, rad: 8, uTile: 1.2, vTile: 1.4, capStart: true, capEnd: true }), '슬릭 하이 테일');
  }
};

/* ─────────── class-exclusive female outfit parts (world-rest coords) ─────────── */
CHAR.femaleOutfit = function (base, addW) {
  if (base === 'warrior') {
    /* bust plate trim (gold V ridge) */
    addW('Chest', 'brass', G_taper([[0, 1.512, 0.138], [0, 1.470, 0.170], [0, 1.430, 0.184], [0, 1.380, 0.182], [0, 1.330, 0.170]], function (t) { return 0.0072 * (0.65 + 0.5 * Math.sin(t * Math.PI)); }, { seg: 14, rad: 6, uTile: 3, vTile: 0.5, capStart: true, capEnd: true }), '흉갑 금 V 트림');
    [-1, 1].forEach(function (sgn) {
      addW('Chest', 'brass', G_tube([[sgn * 0.118, 1.520, 0.090], [sgn * 0.104, 1.470, 0.132], [sgn * 0.072, 1.425, 0.168], [sgn * 0.022, 1.392, 0.182]], 0.0052, { seg: 16, rad: 6, uTile: 5, vTile: 1 }), '버스트 플레이트 금 테');
    });
    addW('Chest', 'gemRed', G_sphere(0.014, 10, 8).scale(1.0, 1.2, 0.6).translate(0, 1.468, 0.176), '가슴 보석');
    /* leather corset */
    addW('Spine', 'leatherDark', G_band({ a0: 0, a1: TAU, yTop: 1.238, yBot: 1.088, rxTop: 0.146, rzTop: 0.113, rxBot: 0.156, rzBot: 0.121, thick: 0.013, nu: 34, nv: 3, uTile: 7, vTile: 0.35 }), '허리 코르셋 (가죽)');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.236, 0, 0.146, 0.113, 26), 0.0046, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '코르셋 상단 금테');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.090, 0, 0.156, 0.121, 26), 0.0046, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '코르셋 하단 금테');
    [0, 1, 2, 3].forEach(function (k) {
      const y = 1.222 - k * 0.036;
      const sgn = k % 2 === 0 ? 1 : -1;
      addW('Spine', 'brass', G_tube([[-0.020, y, 0.132], [0.0, y - 0.012, 0.136], [0.020, y - 0.024, 0.130]], 0.0034, { seg: 8, rad: 5, uTile: 2, vTile: 0.5 }), '코르셋 레이스 ' + (k + 1));
    });
    /* split battle skirt panels (clothRed) */
    function skirt(phiC, phiHalf, yTop, yBase, rxT, rzT, rxB, rzB, foldAmp, foldN, jag, label, mat, seed) {
      const g = G_sheet(function (u, v) {
        const phi = phiC + (u - 0.5) * 2 * phiHalf;
        const rx = lerp(rxT, rxB, v), rz = lerp(rzT, rzB, v);
        const jg = jag(u);
        const y = lerp(yTop, yBase + jg, v);
        const fold = foldAmp * (0.25 + 0.75 * v) * Math.sin(u * Math.PI * foldN + seed);
        return [Math.sin(phi) * (rx + fold), y, 0.010 + Math.cos(phi) * (rz + fold)];
      }, 16, 8, { uTile: 1.4, vTile: 1.6 });
      addW('Pelvis', mat, g, label);
    }
    skirt(-0.24, 0.30, 1.020, 0.500, 0.150, 0.118, 0.168, 0.132, 0.014, 3.6, function (u) { return 0.014 + 0.050 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.1 + 0.4)), 3.0); }, '전투 스커트 (좌)', 'clothRed', 0.6);
    skirt(0.24, 0.30, 1.020, 0.500, 0.150, 0.118, 0.168, 0.132, 0.014, 3.6, function (u) { return 0.014 + 0.050 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3.4 + 1.3)), 3.0); }, '전투 스커트 (우)', 'clothRed', 2.1);
    /* hip belt with loop */
    addW('Pelvis', 'leather', G_band({ a0: 0, a1: TAU, yTop: 1.045, yBot: 1.000, rxTop: 0.160, rzTop: 0.124, rxBot: 0.164, rzBot: 0.128, thick: 0.012, nu: 30, nv: 2, uTile: 3, vTile: 0.3 }), '히프 벨트');
    addW('Pelvis', 'brass', G_frame(0.052, 0.044, 0.010, 0.014, 0.010).translate(0, 1.022, 0.132), '히프 벨트 버클');
  } else if (base === 'archer') {
    /* laced leather bodice front */
    addW('Chest', 'leather', G_patch(function (u, v) {
      const phi = (u - 0.5) * 1.30;
      const y = lerp(1.320, 1.070, v);
      const rx = lerp(0.152, 0.148, v), rz = lerp(0.118, 0.114, v);
      return [Math.sin(phi) * rx, y, 0.012 + Math.cos(phi) * rz];
    }, 14, 8, { thick: 0.010, uTile: 1.4, vTile: 1.3, flip: false }), '레이스 코르셋 판 (가죽)');
    addW('Chest', 'linen', G_patch(function (u, v) {
      const phi = (u - 0.5) * 1.30;
      const y = lerp(1.320, 1.070, v);
      const rx = lerp(0.152, 0.148, v) + 0.004, rz = lerp(0.118, 0.114, v) + 0.004;
      return [Math.sin(phi) * rx, y, 0.012 + Math.cos(phi) * rz];
    }, 10, 8, { thick: 0.006, uTile: 1.0, vTile: 1.0, flip: false, skip: function (u, v) { return Math.abs(u - 0.5) > 0.24; } }), '레이스 앞판 (린넨)');
    for (let k = 0; k < 5; k++) {
      const y = 1.285 - k * 0.044;
      const sgn = k % 2 === 0 ? 1 : -1;
      addW('Chest', 'leatherDark', G_tube([[-0.026, y, 0.132 - 0.008], [0, y - 0.014, 0.136 - 0.008], [0.026, y - 0.030, 0.130 - 0.008]], 0.0034, { seg: 8, rad: 5, uTile: 2, vTile: 0.5 }), '보디스 크로스 레이스 ' + (k + 1));
    }
    addW('Spine', 'leatherDark', G_band({ a0: 0, a1: TAU, yTop: 1.082, yBot: 1.040, rxTop: 0.154, rzTop: 0.119, rxBot: 0.158, rzBot: 0.123, thick: 0.013, nu: 30, nv: 2, uTile: 4, vTile: 0.3 }), '허리 벨트 (가죽)');
    addW('Spine', 'brass', G_frame(0.050, 0.042, 0.010, 0.014, 0.010).translate(0, 1.061, 0.128), '허리 벨트 버클');
    /* hip drape (ranger green) */
    addW('Pelvis', 'clothGreen', G_sheet(function (u, v) {
      const phi = 0.42 + (u - 0.5) * 0.78;
      const rx = lerp(0.152, 0.176, v), rz = lerp(0.120, 0.140, v);
      const fold = 0.012 * (0.3 + 0.7 * v) * Math.sin(u * Math.PI * 3.2 + 0.8);
      const y = lerp(1.032, 0.700 + 0.030 * Math.pow(Math.abs(Math.sin(u * Math.PI * 3)), 2.4), v);
      return [Math.sin(phi) * (rx + fold), y, 0.010 + Math.cos(phi) * (rz + fold)];
    }, 12, 7, { uTile: 1.2, vTile: 1.3 }), '레인저 힙 드레이프');
    /* quiver-side cross belt */
    addW('Chest', 'leatherDark', G_tube([[0.130, 1.500, 0.060], [0.080, 1.400, 0.120], [0.010, 1.300, 0.140], [-0.070, 1.180, 0.122], [-0.120, 1.080, 0.086]], 0.0095, { seg: 18, rad: 6, uTile: 4, vTile: 1 }), '사선 가슴 벨트');
  } else if (base === 'mage') {
    /* waist sash with gem */
    addW('Spine', 'clothArcane', G_band({ a0: 0, a1: TAU, yTop: 1.130, yBot: 1.030, rxTop: 0.150, rzTop: 0.116, rxBot: 0.158, rzBot: 0.122, thick: 0.015, nu: 32, nv: 3, uTile: 5, vTile: 0.4 }), '마법 허리 사시');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.129, 0, 0.150, 0.116, 24), 0.0050, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '사시 금테 (상)');
    addW('Spine', 'brass', G_tube(ellipsePts(0, 1.031, 0, 0.158, 0.122, 24), 0.0050, { closed: true, seg: 40, rad: 6, uTile: 8, vTile: 1 }), '사시 금테 (하)');
    addW('Spine', 'brass', G_frame(0.056, 0.048, 0.011, 0.014, 0.012).translate(0, 1.080, 0.130), '사시 금 브로치');
    addW('Spine', 'arcaneCore', G_sphere(0.015, 10, 8).scale(1, 1.2, 0.6).translate(0, 1.080, 0.138), '사시 룬 보석');
    /* front tabard panel with gold hem */
    addW('Pelvis', 'clothArcane', G_sheet(function (u, v) {
      const s = (u - 0.5) * 2;
      const w = 0.088 + 0.045 * v;
      const fold = 0.012 * (0.3 + 0.7 * v) * Math.sin(s * 3.4 + 0.5);
      return [s * (w + fold), lerp(1.035, 0.460, v), 0.012 + 0.128 + 0.022 * v - 0.030 * s * s + fold * 0.4];
    }, 12, 9, { uTile: 1.4, vTile: 1.6 }), '앞 로브 판넬 (자수)');
    addW('Pelvis', 'brass', G_tube([[-0.134, 0.470, 0.140], [-0.070, 0.462, 0.160], [0, 0.458, 0.166], [0.070, 0.462, 0.160], [0.134, 0.470, 0.140]], 0.0058, { seg: 18, rad: 6, uTile: 6, vTile: 1 }), '로브 판넬 금테');
    /* off-shoulder arcane collar wrap */
    addW('Chest', 'clothArcane', G_band({ a0: -1.5, a1: 1.5, yTop: 1.585, yBot: 1.470, rxTop: 0.148, rzTop: 0.112, rxBot: 0.168, rzBot: 0.130, thick: 0.015, nu: 26, nv: 4, uTile: 2.4, vTile: 0.7 }), '오프숄더 마법 칼라');
    addW('Chest', 'brass', G_tube(bandRimPts(-1.5, 1.5, 1.470, 0.168, 0.130, 18, 0, 0), 0.0054, { seg: 30, rad: 6, uTile: 8, vTile: 1 }), '칼라 금테');
    /* side slit overskirt panels (dark) */
    [-1, 1].forEach(function (sgn) {
      addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
        const phi = sgn * (1.25 + (u - 0.5) * 0.9);
        const rx = lerp(0.152, 0.190, v), rz = lerp(0.120, 0.152, v);
        const fold = 0.014 * (0.3 + 0.7 * v) * Math.sin(u * Math.PI * 3.0 + 1.0);
        return [Math.sin(phi) * (rx + fold), lerp(1.030, 0.600, v), 0.010 + Math.cos(phi) * (rz + fold)];
      }, 10, 6, { uTile: 1.2, vTile: 1.3 }), '사이드 슬릿 스커트');
    });
  } else if (base === 'assassin') {
    /* crossed chest harness straps */
    [-1, 1].forEach(function (sgn) {
      addW('Chest', 'leatherDark', G_tube([[sgn * 0.108, 1.545, 0.088], [sgn * 0.070, 1.470, 0.132], [0.0, 1.395, 0.150], [-sgn * 0.070, 1.300, 0.136], [-sgn * 0.118, 1.170, 0.104], [-sgn * 0.142, 1.080, 0.070]], 0.0115, { seg: 22, rad: 6, uTile: 5, vTile: 1 }), '가슴 크로스 하네스');
    });
    addW('Chest', 'steelDark', G_frame(0.052, 0.052, 0.011, 0.014, 0.012).rotateZ(Math.PI / 4).translate(0, 1.395, 0.156), '하네스 중앙 버클');
    addW('Chest', 'gemPurple', G_sphere(0.012, 8, 6).scale(1, 1.2, 0.6).translate(0, 1.395, 0.164), '하네스 자수정');
    /* waist sash + clasp */
    addW('Spine', 'clothBlack', G_band({ a0: 0, a1: TAU, yTop: 1.092, yBot: 1.020, rxTop: 0.152, rzTop: 0.118, rxBot: 0.158, rzBot: 0.122, thick: 0.014, nu: 30, nv: 3, uTile: 4, vTile: 0.4 }), '암살자 허리 사시');
    addW('Spine', 'steelDark', G_frame(0.044, 0.036, 0.009, 0.012, 0.008).translate(0.040, 1.058, 0.128), '사시 흑철 버클');
    addW('Spine', 'steelDark', G_tube([[-0.060, 1.058, 0.128], [-0.010, 1.056, 0.134], [0.0, 1.056, 0.134]], 0.0058, { seg: 10, rad: 5, uTile: 3, vTile: 1 }), '사시 스트랩');
    /* slim high collar */
    addW('Chest', 'clothBlack', G_band({ a0: 0.35, a1: TAU - 0.35, yTop: 1.640, yBot: 1.570, rxTop: 0.118, rzTop: 0.104, rxBot: 0.132, rzBot: 0.116, thick: 0.014, nu: 24, nv: 3, uTile: 2.4, vTile: 0.5 }), '하이 칼라 (천)');
    /* short split waist tails (back/side) */
    [-1, 1].forEach(function (sgn) {
      addW('Pelvis', 'clothBlack', G_sheet(function (u, v) {
        const phi = sgn * (1.75 + (u - 0.5) * 0.7);
        const rx = lerp(0.150, 0.176, v), rz = lerp(0.120, 0.144, v);
        const fold = 0.010 * (0.3 + 0.7 * v) * Math.sin(u * Math.PI * 2.6 + 0.4);
        return [Math.sin(phi) * (rx + fold), lerp(1.030, 0.690, v), 0.010 + Math.cos(phi) * (rz + fold)];
      }, 10, 5, { uTile: 1.2, vTile: 1.2 }), '암살자 웨이스트 테일');
    });
  }
};

/* ─────────── per-class female face / hair configuration & builders ─────────── */
CHAR.FEMALE_CFG = {
  warrior: { hair: 'pony', hairMat: 'hair', iris: 'iris', sssLip: true },
  archer: { hair: 'braid', hairMat: 'hair', iris: 'irisGreen' },
  mage: { hair: 'long', hairMat: 'hairWhite', browMat: 'hairWhite', iris: 'irisArcane' },
  assassin: { hair: 'knot', hairMat: 'hair', iris: 'iris' }
};

CHAR._buildFemale = function (rig, add, addW, parts, base) {
  const JW = rig.JW;
  const raw = [];
  function addM(nodeName, mat, geo, partName) {
    if (CHAR.FACE_SKIP[partName]) { return geo; }
    raw.push({ node: nodeName, mat: mat, geo: geo, name: partName || mat });
    return geo;
  }
  function addWM(nodeName, mat, geo, partName) {
    const w = JW[nodeName];
    if (w) geo.translate(-w.x, -w.y, -w.z);
    return addM(nodeName, mat, geo, partName);
  }
  CHAR['build_' + base](rig, addM, addWM, parts);
  /* morph every base part and push it to the real parts list */
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    CHAR._femMorphGeo(p.geo, p.node, JW);
    add(p.node, p.mat, p.geo, p.name);
  }
  /* female face + hair (authored at the female proportions — not morphed) */
  const cfg = CHAR.FEMALE_CFG[base] || CHAR.FEMALE_CFG.warrior;
  CHAR.buildFaceFemale(addW, { hairMat: cfg.hairMat, browMat: cfg.browMat || cfg.hairMat, irisMat: cfg.iris || 'iris' });
  CHAR.buildHairFemale(addW, cfg.hair, { hairMat: cfg.hairMat, trim: base === 'mage' ? 'brass' : 'brass' });
  /* class-exclusive outfit parts */
  CHAR.femaleOutfit(base, addW);
};
CHAR.build_fwarrior = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'warrior'); };
CHAR.build_farcher = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'archer'); };
CHAR.build_fmage = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'mage'); };
CHAR.build_fassassin = function (rig, add, addW, parts) { CHAR._buildFemale(rig, add, addW, parts, 'assassin'); };
