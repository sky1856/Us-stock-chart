
/* 다크초코 3D 엔진 v4 — shared character system: class registry, 23-joint rig + 5 sockets (per class), sculpt helpers, dispatcher, assembler */
'use strict';

const CHAR = {};

CHAR.CLASSES = {
  warrior: { key: 'warrior', kr: '전사', en: 'WARRIOR', root: 'DarkChoco_v4_Warrior', tag: '대검 · 카이트 실드 · 판금', tagEn: 'GREATSWORD · KITE SHIELD · PLATE' },
  archer: { key: 'archer', kr: '궁수', en: 'ARCHER', root: 'DarkChoco_v4_Archer', tag: '가죽 · 망토 · 활 · 화살통', tagEn: 'LEATHER · CLOAK · BOW · QUIVER' },
  mage: { key: 'mage', kr: '마법사', en: 'MAGE', root: 'DarkChoco_v4_Mage', tag: '로브 · 후드 · 스태프 · 오브', tagEn: 'ROBE · HOOD · STAFF · ORB' },
  assassin: { key: 'assassin', kr: '암살자', en: 'ASSASSIN', root: 'DarkChoco_v4_Assassin', tag: '경갑 · 두건 · 쌍단검', tagEn: 'LIGHT ARMOR · HOOD · TWIN DAGGERS' }
};
CHAR.CLASS_ORDER = ['warrior', 'archer', 'mage', 'assassin'];

/* ─────────── shared 23-joint skeleton (identical for all 4 classes → animation retargeting) ─────────── */
CHAR.JOINTS = [
  ['Root', null, [0, 0, 0], null],
  ['Pelvis', 'Root', [0, 0.955, 0], null],
  ['Spine', 'Pelvis', [0, 0.135, 0], null],
  ['Chest', 'Spine', [0, 0.17, 0.005], null],
  ['Neck', 'Chest', [0, 0.325, 0], null],
  ['Head', 'Neck', [0, 0.07, 0.007], null],
  ['L_Shoulder', 'Chest', [0.115, 0.295, -0.005], null],
  ['L_UpperArm', 'L_Shoulder', [0.10, -0.055, 0.005], [-0.05, 0, 0.12]],
  ['L_Forearm', 'L_UpperArm', [0, -0.30, 0], [-0.24, 0, 0.05]],
  ['L_Hand', 'L_Forearm', [0, -0.275, 0], null],
  ['R_Shoulder', 'Chest', [-0.115, 0.295, -0.005], null],
  ['R_UpperArm', 'R_Shoulder', [-0.10, -0.055, 0.005], [-0.05, 0, -0.12]],
  ['R_Forearm', 'R_UpperArm', [0, -0.30, 0], [-0.24, 0, -0.05]],
  ['R_Hand', 'R_Forearm', [0, -0.275, 0], null],
  ['L_Thigh', 'Pelvis', [0.105, -0.015, 0], null],
  ['L_Shin', 'L_Thigh', [0, -0.44, 0], null],
  ['L_Foot', 'L_Shin', [0, -0.385, 0], null],
  ['R_Thigh', 'Pelvis', [-0.105, -0.015, 0], null],
  ['R_Shin', 'R_Thigh', [0, -0.44, 0], null],
  ['R_Foot', 'R_Shin', [0, -0.385, 0], null],
  ['Cape_0', 'Chest', [0, 0.27, -0.165], [0.035, 0, 0]],
  ['Cape_1', 'Cape_0', [0, -0.34, 0], [0.02, 0, 0]],
  ['Cape_2', 'Cape_1', [0, -0.34, 0], [0, 0, 0]]
];

/* ─────────── 5 sockets per class (same socket NAMES → shared rig contract) ─────────── */
CHAR.SOCKETS_BY_CLASS = {
  warrior: [
    { name: 'HelmetSocket', kr: '투구 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 폴드론 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 폴드론 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '대검 소켓', joint: 'R_Hand', pos: [0.024, -0.072, 0.012], worldQuat: 'sword' },
    { name: 'L_ShieldSocket', kr: '카이트 쉴드 소켓', joint: 'L_Hand', pos: [0.072, 0.022, 0.03], worldQuat: 'shield' }
  ],
  archer: [
    { name: 'HelmetSocket', kr: '후드 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 견갑 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 견갑 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '화살 소켓', joint: 'R_Hand', pos: [0.010, -0.066, 0.022], worldQuat: 'arrow' },
    { name: 'L_ShieldSocket', kr: '활 소켓', joint: 'L_Hand', pos: [0.058, -0.010, 0.022], worldQuat: 'bow' }
  ],
  mage: [
    { name: 'HelmetSocket', kr: '후드 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 망토 견장 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 망토 견장 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '스태프 소켓', joint: 'R_Hand', pos: [0.020, -0.072, 0.016], worldQuat: 'staff' },
    { name: 'L_ShieldSocket', kr: '오브 소켓', joint: 'L_Hand', pos: [0.022, -0.118, 0.036], worldQuat: 'orb' }
  ],
  assassin: [
    { name: 'HelmetSocket', kr: '두건 소켓', joint: 'Head', pos: [0, 0.135, 0.004] },
    { name: 'L_PauldronSocket', kr: '좌 어깨보호대 소켓', joint: 'L_Shoulder', pos: [0.09, 0, -0.003] },
    { name: 'R_PauldronSocket', kr: '우 어깨보호대 소켓', joint: 'R_Shoulder', pos: [-0.09, 0, -0.003] },
    { name: 'R_SwordSocket', kr: '우 단검 소켓', joint: 'R_Hand', pos: [0.024, -0.072, 0.012], worldQuat: 'daggerR' },
    { name: 'L_ShieldSocket', kr: '좌 단검 소켓', joint: 'L_Hand', pos: [0.072, 0.022, 0.03], worldQuat: 'daggerL' }
  ]
};
CHAR.SOCKETS = CHAR.SOCKETS_BY_CLASS.warrior;

/* socket world orientation at rest, by kind */
CHAR.worldQuatFor = function (kind) {
  const E = function (x, y, z) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')); };
  const aim = function (d, roll) { // local +Y points along -d (blade points along d when d = blade dir)
    const v = new THREE.Vector3(d[0], d[1], d[2]).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().negate());
    if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), roll));
    return q;
  };
  if (kind === 'sword') return aim([0.46, -0.80, 0.38], 0.62);
  if (kind === 'shield') return E(0.02, 0.34, -0.05);
  if (kind === 'bow') return E(0.10, 0.30, 0.16);        // limbs ±Y (vertical), belly +Z
  if (kind === 'arrow') return E(0.06, -0.10, 0.02);      // fletching → head along +Z
  if (kind === 'staff') return E(0.04, 0.0, 0.055);       // staff +Y up, slight outward lean
  if (kind === 'orb') return E(0, 0, 0);
  if (kind === 'daggerR') return aim([0.26, -0.88, 0.40], 0.55);
  if (kind === 'daggerL') return aim([-0.26, -0.88, 0.40], -0.55);
  return new THREE.Quaternion();
};

CHAR.buildRig = function (cls) {
  cls = cls || 'warrior';
  const C = CHAR.CLASSES[cls] || CHAR.CLASSES.warrior;
  const sockDefs = CHAR.SOCKETS_BY_CLASS[cls] || CHAR.SOCKETS_BY_CLASS.warrior;
  const nodes = {};
  const restEuler = {};
  const root = new THREE.Group();
  root.name = C.root;
  for (let i = 0; i < CHAR.JOINTS.length; i++) {
    const d = CHAR.JOINTS[i];
    const b = new THREE.Bone();
    b.name = d[0];
    b.position.set(d[2][0], d[2][1], d[2][2]);
    if (d[3]) b.rotation.set(d[3][0], d[3][1], d[3][2]);
    nodes[d[0]] = b;
    restEuler[d[0]] = d[3] ? d[3].slice() : [0, 0, 0];
    if (d[1]) nodes[d[1]].add(b); else root.add(b);
  }
  root.updateMatrixWorld(true);
  const JW = {};
  for (let i = 0; i < CHAR.JOINTS.length; i++) {
    const v = new THREE.Vector3();
    nodes[CHAR.JOINTS[i][0]].getWorldPosition(v);
    JW[CHAR.JOINTS[i][0]] = v;
  }
  for (let i = 0; i < sockDefs.length; i++) {
    const s = sockDefs[i];
    const o = new THREE.Object3D();
    o.name = 'SOCKET_' + s.name;
    o.userData.isSocket = true;
    o.userData.kr = s.kr;
    o.position.set(s.pos[0], s.pos[1], s.pos[2]);
    if (s.worldQuat) {
      const pw = new THREE.Quaternion();
      nodes[s.joint].getWorldQuaternion(pw);
      const target = CHAR.worldQuatFor(s.worldQuat, cls);
      o.quaternion.copy(pw.invert()).multiply(target);
    } else if (s.rot) {
      o.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    }
    nodes[s.joint].add(o);
    nodes['SOCKET_' + s.name] = o;
    nodes[s.name] = o;
  }
  root.updateMatrixWorld(true);
  for (let i = 0; i < sockDefs.length; i++) {
    const n = 'SOCKET_' + sockDefs[i].name;
    const v = new THREE.Vector3();
    nodes[n].getWorldPosition(v);
    JW[n] = v;
    JW[sockDefs[i].name] = v;
  }
  return { root: root, nodes: nodes, JW: JW, restEuler: restEuler, cls: cls, sockets: sockDefs };
};


/* single-surface cloth sheet with optional quad skip (tears / holes) */
function G_sheet(fn, nu, nv, opt) {
  opt = opt || {};
  nu = Math.max(2, Math.round(nu * GEO_Q.patch)); nv = Math.max(2, Math.round(nv * GEO_Q.patch));
  const pos = [], uv = [], idx = [];
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      pos.push(p[0], p[1], p[2]);
      uv.push((i / nu) * uT, (j / nv) * vT);
    }
  }
  const st = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      if (opt.skip && opt.skip((i + 0.5) / nu, (j + 0.5) / nv)) continue;
      const A = j * st + i, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, B, D, A, D, C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* thick curved band wrapped around Y axis. angle a: 0 = front(+Z), +a → +X */
function G_band(o) {
  const a0 = o.a0 === undefined ? 0 : o.a0, a1 = o.a1 === undefined ? TAU : o.a1;
  const cx = o.cx || 0, cz = o.cz || 0;
  const fn = function (u, v) {
    const a = lerp(a0, a1, u);
    const yT = o.yTopFn ? o.yTopFn(a) : o.yTop;
    const yB = o.yBotFn ? o.yBotFn(a) : o.yBot;
    const y = lerp(yT, yB, v);
    let rx = lerp(o.rxTop, o.rxBot, v), rz = lerp(o.rzTop, o.rzBot, v);
    if (o.rFn) { const m = o.rFn(a, v); rx *= m; rz *= m; }
    return [cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz];
  };
  return G_patch(fn, o.nu || 24, o.nv || 6, {
    thick: o.thick === undefined ? 0.012 : o.thick,
    uTile: o.uTile || 1, vTile: o.vTile || 1,
    uOff: o.uOff || 0, vOff: o.vOff || 0,
    flip: o.flip === undefined ? true : o.flip
  });
}

/* sweep along Z with superellipse XY sections: {z, y(center), rx, ry, x?, n?} */
function G_loftZ(secs, seg, opt) {
  opt = opt || {};
  seg = Math.max(5, Math.round((seg || 16) * GEO_Q.seg));
  const nS = secs.length;
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nS; j++) {
    const S = secs[j];
    const n = S.n || 2.4, e = 2 / n;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
      const ey = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      pos.push((S.x || 0) + ex * S.rx, S.y + ey * S.ry, S.z);
      uv.push((i / seg) * uT, (j / (nS - 1)) * vT);
    }
  }
  const st = seg + 1;
  for (let j = 0; j < nS - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const A = j * st + i, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, B, D, A, D, C);
    }
  }
  // caps as separate vertices (flat normals ±Z)
  const capRanges = [];
  function addCap(j, nz) {
    const S = secs[j];
    const base = pos.length / 3;
    const n = S.n || 2.4, e = 2 / n;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
      const ey = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      pos.push((S.x || 0) + ex * (S.rx + 0.001), S.y + ey * (S.ry + 0.001), S.z + nz * 0.0015);
      uv.push((i / seg) * uT, 0.5);
    }
    const c = pos.length / 3;
    pos.push(S.x || 0, S.y, S.z + nz * 0.003);
    uv.push(0.5 * uT, 0.5);
    for (let i = 0; i < seg; i++) {
      if (nz > 0) idx.push(base + i, base + i + 1, c); else idx.push(base + i, c, base + i + 1);
    }
    capRanges.push([base, pos.length / 3, nz]);
  }
  if (opt.capStart) addCap(0, -1);
  if (opt.capEnd) addCap(nS - 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let j = 0; j < nS; j++) { const a = j * st, b = j * st + seg; nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a)); }
  for (let k = 0; k < capRanges.length; k++) {
    const r = capRanges[k];
    for (let v = r[0]; v < r[1]; v++) nrm.setXYZ(v, 0, 0, r[2]);
  }
  nrm.needsUpdate = true;
  return g;
}

function roundRectPath(p, x, y, w, h, r, move) {
  const fn = move ? 'moveTo' : 'lineTo';
  p[fn](x + r, y);
  p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

/* rounded box via extrude, centered in z, origin at center */
function G_roundBox(w, h, depth, r, opt) {
  opt = opt || {};
  const shape = new THREE.Shape();
  roundRectPath(shape, -w / 2, -h / 2, w, h, Math.min(r, w / 2 - 0.001, h / 2 - 0.001), true);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round(6 * GEO_Q.seg)),
    bevelEnabled: true, bevelThickness: opt.bevel === undefined ? 0.006 : opt.bevel,
    bevelSize: opt.bevel === undefined ? 0.006 : opt.bevel, bevelSegments: GEO_Q.lod ? 1 : 2
  });
  g.translate(0, 0, -depth / 2);
  const tile = opt.tile || 5;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * tile + 0.2, p.getY(i) * tile + 0.1);
  return g;
}

/* brass buckle frame (rounded rect ring) */
function G_frame(w, h, bar, depth, r, opt) {
  opt = opt || {};
  const rr = r === undefined ? 0.012 : r;
  const shape = new THREE.Shape();
  roundRectPath(shape, -w / 2, -h / 2, w, h, rr, true);
  const hole = new THREE.Path();
  roundRectPath(hole, -w / 2 + bar, -h / 2 + bar, w - 2 * bar, h - 2 * bar, Math.max(0.003, rr - bar * 0.7), true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round(6 * GEO_Q.seg)), bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: GEO_Q.lod ? 1 : 2
  });
  g.translate(0, 0, -depth / 2);
  const tile = opt.tile || 9;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * tile, p.getY(i) * tile);
  return g;
}

/* points along an ellipse arc (x = sin a * rx, z = cos a * rz) for rim tubes */
function bandRimPts(a0, a1, yFn, rxFn, rzFn, n, cx, cz) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    const y = typeof yFn === 'function' ? yFn(a) : yFn;
    const rx = typeof rxFn === 'function' ? rxFn(a) : rxFn;
    const rz = typeof rzFn === 'function' ? rzFn(a) : rzFn;
    pts.push([(cx || 0) + Math.sin(a) * rx, y, (cz || 0) + Math.cos(a) * rz]);
  }
  return pts;
}
function ellipsePts(cx, cy, cz, rx, rz, n, a0, a1) {
  const pts = [];
  a0 = a0 || 0; a1 = a1 === undefined ? TAU : a1;
  for (let i = 0; i < n; i++) {
    const a = lerp(a0, a1, i / n);
    pts.push([cx + Math.sin(a) * rx, cy, cz + Math.cos(a) * rz]);
  }
  return pts;
}

/* loft rings → surface point helper */
function interpRing(rings, y) {
  if (y <= rings[0].y) return rings[0];
  for (let j = 1; j < rings.length; j++) {
    if (y <= rings[j].y) {
      const a = rings[j - 1], b = rings[j];
      const t = (y - a.y) / (b.y - a.y);
      return {
        y: y, x: lerp(a.x || 0, b.x || 0, t), z: lerp(a.z || 0, b.z || 0, t),
        rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t),
        n: lerp(a.n || 2, b.n || 2, t), keel: lerp(a.keel || 0, b.keel || 0, t)
      };
    }
  }
  return rings[rings.length - 1];
}
function loftPoint(rings, y, a, out) {
  const R = interpRing(rings, y);
  const e = 2 / (R.n || 2);
  const ca = Math.cos(a), sa = Math.sin(a);
  const ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
  const ez = Math.sign(sa) * Math.pow(Math.abs(sa), e);
  let x = (R.x || 0) + ex * R.rx;
  let z = (R.z || 0) + ez * R.rz + ((R.keel && sa > 0) ? R.keel * Math.pow(sa, 10) : 0);
  if (out) {
    const nx = ex / Math.max(R.rx, 1e-4), nz = ez / Math.max(R.rz, 1e-4);
    const l = Math.hypot(nx, nz) || 1;
    x += nx / l * out; z += nz / l * out;
  }
  return [x, y, z];
}

/* ═══════════════════════════════════════════════════════════════
   BUILD ALL PARTS — dispatcher to per-class builder
   ═══════════════════════════════════════════════════════════════ */
CHAR.buildParts = function (rig, cls) {
  cls = cls || (rig && rig.cls) || 'warrior';
  const parts = [];
  const JW = rig.JW;
  function add(nodeName, mat, geo, partName) {
    parts.push({ node: nodeName, mat: mat, geo: geo, name: partName || mat });
    return geo;
  }
  function addW(nodeName, mat, geo, partName) {
    const w = JW[nodeName];
    if (w) geo.translate(-w.x, -w.y, -w.z);
    return add(nodeName, mat, geo, partName);
  }
  const fn = CHAR['build_' + cls];
  if (!fn) throw new Error('unknown class ' + cls);
  fn(rig, add, addW, parts);
  CHAR.parts = parts;
  return parts;
};

/* ═══════════════════════════════════════════════════════════════
   FINALIZE: merge geometries → body parts baked into ONE SkinnedMesh per material
   (v5.0 — rigid 1-bone skinning; the Cape chain is smooth-blended across its 3 bones).
   Socket gear (helmet / pauldrons / weapons / shield) stays rigid on its socket node so it remains swappable at runtime. */
CHAR.SKIN_BAKE = !/[?&]rigid=1/.test(location.search);
function _sstep(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
function _skinAttrs(g, boneIdx, nodeName, rig) {
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const cm = /^Cape_(\d)$/.exec(nodeName);
  if (cm) {
    const k = +cm[1];
    const A = rig.JW['Cape_' + k], Bn = rig.JW['Cape_' + (k + 1)], Pv = rig.JW['Cape_' + (k - 1)];
    const hasNext = !!Bn, hasPrev = !!Pv;
    const B = Bn || (Pv ? new THREE.Vector3().subVectors(A, Pv).add(A) : new THREE.Vector3(A.x, A.y - 0.34, A.z));
    const ax = B.x - A.x, ay = B.y - A.y, az = B.z - A.z, L2 = ax * ax + ay * ay + az * az || 1;
    const nextI = hasNext ? rig._boneIndex['Cape_' + (k + 1)] : 0, prevI = hasPrev ? rig._boneIndex['Cape_' + (k - 1)] : 0;
    const pos = g.attributes.position;
    for (let i = 0; i < n; i++) {
      const t = ((pos.getX(i) - A.x) * ax + (pos.getY(i) - A.y) * ay + (pos.getZ(i) - A.z) * az) / L2;
      const wn = hasNext ? _sstep(0.5, 1.0, t) * 0.5 : 0;
      const wp = hasPrev ? (1 - _sstep(0.0, 0.5, t)) * 0.5 : 0;
      si[i * 4] = boneIdx; si[i * 4 + 1] = nextI; si[i * 4 + 2] = prevI;
      sw[i * 4] = 1 - wn - wp; sw[i * 4 + 1] = wn; sw[i * 4 + 2] = wp;
    }
  } else {
    for (let i = 0; i < n; i++) { si[i * 4] = boneIdx; sw[i * 4] = 1; }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
}

CHAR.assemble = function (rig, parts, materials) {
  const groups = {}, skinGeos = {}, skinNames = {}, skinAgg = {};
  const bones = CHAR.JOINTS.map(function (d) { return rig.nodes[d[0]]; });
  rig._boneIndex = {};
  for (let i = 0; i < bones.length; i++) rig._boneIndex[bones[i].name] = i;
  rig.bones = bones;
  rig.root.updateMatrixWorld(true);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const node = rig.nodes[p.node];
    if (!node) throw new Error('missing node ' + p.node);
    if (CHAR.SKIN_BAKE && node.isBone && p.geo && p.geo.attributes.position && p.geo.attributes.position.count) {
      const g = p.geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(node.matrixWorld);
      _skinAttrs(g, rig._boneIndex[p.node], p.node, rig);
      (skinGeos[p.mat] = skinGeos[p.mat] || []).push(g);
      (skinNames[p.mat] = skinNames[p.mat] || []).push(p.name);
      const k2 = p.node + '|' + p.mat;
      const e = skinAgg[k2] || (skinAgg[k2] = { node: p.node, mat: p.mat, names: [], tris: 0 });
      e.names.push(p.name);
      e.tris += geoStats(g).tris;
      continue;
    }
    const k = p.node + '|' + p.mat;
    if (!groups[k]) groups[k] = { node: p.node, mat: p.mat, geos: [], names: [] };
    groups[k].geos.push(p.geo);
    groups[k].names.push(p.name);
  }
  const stats = { tris: 0, verts: 0, meshes: 0, partGeoms: parts.length, skinned: 0, byMat: {}, byNode: {} };
  CHAR.meshList = [];
  /* ---- skinned bodies: 1 draw call per material ---- */
  const skMats = Object.keys(skinGeos);
  if (skMats.length) {
    const skeleton = new THREE.Skeleton(bones);
    for (let i = 0; i < skMats.length; i++) {
      const mk = skMats[i];
      const mat = materials[mk];
      if (!mat) throw new Error('missing material ' + mk);
      const geo = mergeGeos(skinGeos[mk]);
      const st = geoStats(geo);
      if (st.tris === 0) continue;
      geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(geo.attributes.uv.array), 2));
      geo.computeBoundingSphere();
      geo.boundingSphere.radius += 0.55;      /* animated pose can leave the bind-pose sphere */
      const sm = new THREE.SkinnedMesh(geo, mat);
      sm.name = 'S_' + mk;
      sm.userData.parts = skinNames[mk];
      sm.castShadow = true; sm.receiveShadow = true;
      rig.root.add(sm);
      sm.bind(skeleton);
      stats.tris += st.tris; stats.verts += st.verts; stats.meshes++; stats.skinned++;
      stats.byMat[mk] = (stats.byMat[mk] || 0) + st.tris;
    }
    const ak = Object.keys(skinAgg);
    for (let i = 0; i < ak.length; i++) {
      const e = skinAgg[ak[i]];
      stats.byNode[e.node] = (stats.byNode[e.node] || 0) + e.tris;
      CHAR.meshList.push({ name: 'M_' + e.node + '_' + e.mat, node: e.node, mat: e.mat, tris: e.tris, parts: e.names.slice() });
    }
    rig.skeleton = skeleton;
  }
  /* ---- rigid groups (sockets — always rigid so gear can be swapped) ---- */
  const keys = Object.keys(groups);
  for (let i = 0; i < keys.length; i++) {
    const G = groups[keys[i]];
    const node = rig.nodes[G.node];
    if (!node) throw new Error('missing node ' + G.node);
    let geo;
    if (G.geos.length === 1) {
      geo = G.geos[0];
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.index) {
        const n = geo.attributes.position.count;
        const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
        for (let q = 0; q < n; q++) idx[q] = q;
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      if (geo.attributes.normal) geo.normalizeNormals();
    } else {
      geo = mergeGeos(G.geos);
    }
    const st = geoStats(geo);
    if (st.tris === 0) continue;
    // uv2 for aoMap
    geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(geo.attributes.uv.array), 2));
    const mat = materials[G.mat];
    if (!mat) throw new Error('missing material ' + G.mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'M_' + G.node + '_' + G.mat;
    mesh.userData.parts = G.names;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    node.add(mesh);
    stats.tris += st.tris; stats.verts += st.verts; stats.meshes++;
    stats.byMat[G.mat] = (stats.byMat[G.mat] || 0) + st.tris;
    stats.byNode[G.node] = (stats.byNode[G.node] || 0) + st.tris;
    CHAR.meshList.push({ name: mesh.name, node: G.node, mat: G.mat, tris: st.tris, parts: G.names.slice() });
  }
  CHAR.stats = stats;
  return stats;
};
