/* 다크초코 3D 엔진 v4 — self-built geometry toolkit
   G_loft (multi-profile superellipse loft / lathe), G_patch (thick sculpted plate),
   G_extrude, G_tube, G_taper, G_sphere, G_rivet, mergeGeos, mirrorGeoX ...
   GEO_Q: global detail quality switch (full / LOD lightweight 8-15k tris per character) */
'use strict';

const GEO_Q = window.__GEOQ = { lod: false, single: false, skipRivets: false, seg: 1, patch: 1, rad: 1 };
function geoqReset() { GEO_Q.lod = false; GEO_Q.single = false; GEO_Q.skipRivets = false; GEO_Q.seg = 1; GEO_Q.patch = 1; GEO_Q.rad = 1; }
function geoqLod(opts) {
  opts = opts || {};
  GEO_Q.lod = true; GEO_Q.single = true; GEO_Q.skipRivets = true;
  GEO_Q.seg = opts.seg || 0.52; GEO_Q.patch = opts.patch || 0.50; GEO_Q.rad = opts.rad || 0.55;
}
function emptyGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(0), 2));
  g.setIndex([]);
  return g;
}

/* small array vector helpers */
function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vnorm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }

/* ───────── Loft along Y with superellipse rings ─────────
   rings (bottom→top): {y, x?, z?, rx, rz, n?, keel?, keelBack?, fn?}
   opt: {uTile, vTile, uOff, vOff, capTop, capBot, seg} */
function G_loft(rings, seg, opt) {
  opt = opt || {};
  seg = Math.max(6, Math.round((seg || 22) * GEO_Q.seg));
  const nR = rings.length;
  const uT = opt.uTile || 1, vT = opt.vTile || 1, uO = opt.uOff || 0, vO = opt.vOff || 0;
  const lens = [0];
  for (let j = 1; j < nR; j++) {
    const a = rings[j - 1], b = rings[j];
    lens.push(lens[j - 1] + Math.hypot((b.x || 0) - (a.x || 0), b.y - a.y, (b.z || 0) - (a.z || 0)));
  }
  const total = lens[nR - 1] || 1;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nR; j++) {
    const R = rings[j];
    const n = R.n || 2, e = 2 / n;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      let ex = Math.sign(ca) * Math.pow(Math.abs(ca), e);
      let ez = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      let x = (R.x || 0) + ex * R.rx;
      let z = (R.z || 0) + ez * R.rz;
      if (R.keel && sa > 0) z += R.keel * Math.pow(sa, 10);
      if (R.keelBack && sa < 0) z -= R.keelBack * Math.pow(-sa, 8);
      if (R.fn) { const m = R.fn(a); x = (R.x || 0) + (x - (R.x || 0)) * m; z = (R.z || 0) + (z - (R.z || 0)) * m; }
      pos.push(x, R.y, z);
      uv.push((i / seg) * uT + uO, (lens[j] / total) * vT + vO);
    }
  }
  const st = seg + 1;
  for (let j = 0; j < nR - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const A = j * st + i, B = j * st + i + 1, C = (j + 1) * st + i, D = (j + 1) * st + i + 1;
      idx.push(A, C, B, B, C, D);
    }
  }
  // caps
  function addCap(jRing, up) {
    const R = rings[jRing];
    const c = pos.length / 3;
    pos.push(R.x || 0, R.y, (R.z || 0));
    uv.push(0.5 * uT, 0.5 * vT);
    for (let i = 0; i < seg; i++) {
      const A = jRing * st + i, B = jRing * st + i + 1;
      if (up) idx.push(A, c, B); else idx.push(A, B, c);
    }
  }
  if (opt.capTop) addCap(nR - 1, true);
  if (opt.capBot) addCap(0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // weld the seam normals (i=0 and i=seg are coincident)
  const nrm = g.attributes.normal;
  for (let j = 0; j < nR; j++) {
    const a = j * st, b = j * st + seg;
    nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a));
  }
  if (opt.capTop) { const c = nR * st; nrm.setXYZ(c, 0, 1, 0); }
  if (opt.capBot) { const c = nR * st + (opt.capTop ? 1 : 0); nrm.setXYZ(c, 0, -1, 0); }
  nrm.needsUpdate = true;
  return g;
}

/* convenience: lathe-style profile [[r,y],...] bottom→top → G_loft rings */
function G_lathe(profile, seg, opt) {
  opt = opt || {};
  const ax = opt.ax === undefined ? 1 : opt.ax, az = opt.az === undefined ? 1 : opt.az;
  const rings = profile.map(function (p) {
    const r = p[0];
    return { y: p[1], rx: r * ax, rz: r * az, n: opt.n || 2, x: opt.x || 0, z: opt.z || 0, keel: opt.keel || 0 };
  });
  return G_loft(rings, seg || 20, opt);
}

/* ───────── Thick sculpted surface patch ─────────
   fn(u,v) -> [x,y,z]; builds outer + inner + side walls (watertight shell).
   thickFn(u,v) optionally scales thickness (feathered edges → organic hair/cloth).
   In LOD (GEO_Q.single) the inner shell + walls are omitted (DoubleSide materials). */
function G_patch(fn, nu, nv, opt) {
  opt = opt || {};
  const single = !!(GEO_Q.single && opt.singleOk !== false);
  if (!opt.keepRes) {
    nu = Math.max(2, Math.round(nu * GEO_Q.patch));
    nv = Math.max(2, Math.round(nv * GEO_Q.patch));
  }
  const thick = opt.thick === undefined ? 0.012 : opt.thick;
  const thickFn = opt.thickFn || null;
  const uT = opt.uTile || 1, vT = opt.vTile || 1, uO = opt.uOff || 0, vO = opt.vOff || 0;
  const P = [], N = [], H = [];
  const e = 0.002;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const p = fn(u, v);
      const du = vsub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v));
      const dv = vsub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)));
      let n = vnorm(vcross(du, dv));
      if (opt.flip) n = vscale(n, -1);
      P.push(p); N.push(n);
      H.push((thickFn ? thick * thickFn(u, v) : thick) / 2);
    }
  }
  const st = nu + 1;
  const pos = [], nrm = [], uv = [], idx = [];
  const nShell = single ? 1 : 2;
  for (let s = 0; s < nShell; s++) {
    const sign = s === 0 ? 1 : -1;
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const k = j * st + i;
        const p = P[k], n = N[k];
        pos.push(p[0] + n[0] * H[k] * sign, p[1] + n[1] * H[k] * sign, p[2] + n[2] * H[k] * sign);
        nrm.push(n[0] * sign, n[1] * sign, n[2] * sign);
        uv.push((i / nu) * uT + uO, (j / nv) * vT + vO);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const A = base + j * st + i, B = A + 1, C = A + st, D = C + 1;
        if (s === 0) idx.push(A, B, D, A, D, C);
        else idx.push(A, D, B, A, C, D);
      }
    }
  }
  // side walls
  if (!single) {
    for (let w = 0; w < 4; w++) {
      let list;
      if (w === 0) { list = []; for (let i = 0; i <= nu; i++) list.push(i); } // bottom v=0
      else if (w === 1) { list = []; for (let i = 0; i <= nu; i++) list.push(nv * st + i); } // top v=1
      else if (w === 2) { list = []; for (let j = 0; j <= nv; j++) list.push(j * st); } // left u=0
      else { list = []; for (let j = 0; j <= nv; j++) list.push(j * st + nu); } // right u=1
      const base = pos.length / 3;
      for (let q = 0; q < list.length; q++) {
        const k = list[q], p = P[k], n = N[k], hk = H[k];
        const q0 = list[Math.max(0, q - 1)], q1 = list[Math.min(list.length - 1, q + 1)];
        const tan = vsub(P[q1], P[q0]);
        let en = vnorm(vcross(tan, n));
        const center = P[Math.floor(nv / 2) * st + Math.floor(nu / 2)];
        if ((p[0] - center[0]) * en[0] + (p[1] - center[1]) * en[1] + (p[2] - center[2]) * en[2] < 0) en = vscale(en, -1);
        pos.push(p[0] + n[0] * hk, p[1] + n[1] * hk, p[2] + n[2] * hk);
        nrm.push(en[0], en[1], en[2]);
        uv.push((q / (list.length - 1)) * uT + uO, vO);
        pos.push(p[0] - n[0] * hk, p[1] - n[1] * hk, p[2] - n[2] * hk);
        nrm.push(en[0], en[1], en[2]);
        uv.push((q / (list.length - 1)) * uT + uO, vT * 0.05 + vO);
      }
      for (let q = 0; q < list.length - 1; q++) {
        const A = base + q * 2, B = A + 1, C = A + 2, D = A + 3;
        idx.push(A, C, B, B, C, D);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/* ───────── Extrude 2D outline with bevel ───────── */
function G_extrude(pts, opt) {
  opt = opt || {};
  const depth = opt.depth === undefined ? 0.02 : opt.depth;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth, steps: 1, curveSegments: Math.max(2, Math.round((opt.curveSeg || 8) * GEO_Q.seg)),
    bevelEnabled: opt.bevel !== false,
    bevelThickness: opt.bevelT === undefined ? 0.004 : opt.bevelT,
    bevelSize: opt.bevelS === undefined ? 0.004 : opt.bevelS,
    bevelSegments: GEO_Q.lod ? 1 : (opt.bevelSeg || 2)
  });
  g.translate(0, 0, -depth / 2);
  // world-unit UVs → tile
  const tile = opt.tile || 4;
  const p = g.attributes.position, uv = g.attributes.uv;
  if (uv) for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * tile + 0.37, p.getY(i) * tile + 0.13);
  return g;
}

/* ───────── Tube along points ───────── */
function G_tube(pts, radius, opt) {
  opt = opt || {};
  const v3 = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
  const curve = new THREE.CatmullRomCurve3(v3, !!opt.closed, 'catmullrom', 0.35);
  const g = new THREE.TubeGeometry(curve, Math.max(4, Math.round((opt.seg || 24) * GEO_Q.seg)), radius, Math.max(3, Math.round((opt.rad || 7) * GEO_Q.rad)), !!opt.closed);
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uT, uv.getY(i) * vT);
  return g;
}

/* ───────── Tapered tube along points: rFn(t 0..1) → radius (horns, tails, strands, bow limbs) ───────── */
function G_taper(pts, rFn, opt) {
  opt = opt || {};
  const v3 = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
  const closed = !!opt.closed;
  const curve = new THREE.CatmullRomCurve3(v3, closed, 'catmullrom', opt.tension === undefined ? 0.4 : opt.tension);
  const seg = Math.max(3, Math.round((opt.seg || 16) * GEO_Q.seg));
  const rad = Math.max(3, Math.round((opt.rad || 7) * GEO_Q.rad));
  const frames = curve.computeFrenetFrames(seg, closed);
  const uT = opt.uTile || 1, vT = opt.vTile || 1;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const c = curve.getPointAt(Math.min(1, t));
    const Nn = frames.normals[i], Bb = frames.binormals[i];
    const r = typeof rFn === 'function' ? rFn(t) : (opt.r || 0.01);
    for (let k = 0; k <= rad; k++) {
      const a = k / rad * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(c.x + (Nn.x * ca + Bb.x * sa) * r, c.y + (Nn.y * ca + Bb.y * sa) * r, c.z + (Nn.z * ca + Bb.z * sa) * r);
      uv.push((k / rad) * uT, t * vT);
    }
  }
  const st = rad + 1;
  for (let i = 0; i < seg; i++) {
    for (let k = 0; k < rad; k++) {
      const A = i * st + k, B = A + 1, C = A + st, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
  }
  if (opt.capStart || opt.capEnd) {
    function cap(ring, atStart) {
      const c = pos.length / 3;
      const t = atStart ? 0 : 1;
      const p0 = curve.getPointAt(t);
      pos.push(p0.x, p0.y, p0.z);
      uv.push(0.5 * uT, t * vT);
      for (let k = 0; k < rad; k++) {
        const A = ring * st + k, B = ring * st + k + 1;
        if (atStart) idx.push(A, c, B); else idx.push(A, B, c);
      }
    }
    if (opt.capStart) cap(0, true);
    if (opt.capEnd) cap(seg, false);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  for (let i = 0; i <= seg; i++) { const a = i * st, b = i * st + rad; nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a)); }
  if (opt.capStart) nrm.setXYZ(seg * st + rad + 1 + (opt.capEnd ? 0 : 0), 0, 0, 0);
  nrm.needsUpdate = true;
  return g;
}

function G_sphere(r, ws, hs, opt) {
  opt = opt || {};
  const g = new THREE.SphereGeometry(r, Math.max(5, Math.round((ws || 14) * GEO_Q.seg)), Math.max(4, Math.round((hs || 10) * GEO_Q.seg)), opt.phiStart || 0, opt.phiLen || TAU, opt.thetaStart || 0, opt.thetaLen || Math.PI);
  if (opt.uTile || opt.vTile) scaleUV(g, opt.uTile || 1, opt.vTile || 1, 0, 0);
  return g;
}

/* rivet dome (points +Y, base at y=0) — skipped entirely in LOD */
function G_rivet(r) {
  if (GEO_Q.skipRivets) return emptyGeo();
  const g = new THREE.SphereGeometry(r, 8, 4, 0, TAU, 0, Math.PI / 2);
  g.scale(1, 0.72, 1);
  return g;
}

/* torus (three's TorusGeometry lies in XY plane, hole along Z) */
function G_torus(R, tube, rs, ts, arc) {
  const g = new THREE.TorusGeometry(R, tube, Math.max(3, Math.round((rs || 8) * GEO_Q.rad)), Math.max(8, Math.round((ts || 28) * GEO_Q.seg)), arc === undefined ? TAU : arc);
  return g;
}

/* scale UV coordinates */
function scaleUV(g, su, sv, ou, ov) {
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su + (ou || 0), uv.getY(i) * sv + (ov || 0));
  uv.needsUpdate = true;
  return g;
}

/* transform helper: place(geo, x,y,z, rx,ry,rz, sx,sy,sz) — mutates & returns */
function place(g, x, y, z, rx, ry, rz, sx, sy, sz) {
  if (sx !== undefined) g.scale(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x || 0, y || 0, z || 0);
  return g;
}

/* orient a +Y-pointing geometry along a normal (nx,ny,nz) then move to p */
function orientRivet(g, px, py, pz, nx, ny, nz) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, ny, nz).normalize());
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  g.applyMatrix4(m);
  g.translate(px, py, pz);
  return g;
}

/* mirror across X (fixes winding) */
function mirrorGeoX(geo) {
  const g = geo.clone();
  g.scale(-1, 1, 1);
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    g.index.needsUpdate = true;
  } else {
    for (const name in g.attributes) {
      const at = g.attributes[name], n = at.itemSize, arr = at.array;
      for (let i = 0; i < at.count; i += 3) {
        for (let c = 0; c < n; c++) {
          const i1 = (i + 1) * n + c, i2 = (i + 2) * n + c, t = arr[i1];
          arr[i1] = arr[i2]; arr[i2] = t;
        }
      }
      at.needsUpdate = true;
    }
  }
  return g;
}

/* merge list of BufferGeometries into one indexed geometry (position/normal/uv) */
function mergeGeos(geos) {
  let vCount = 0, iCount = 0;
  const prepped = [];
  for (let k = 0; k < geos.length; k++) {
    const g = geos[k];
    if (!g) continue;
    const pc0 = g.attributes.position ? g.attributes.position.count : 0;
    if (pc0 === 0) continue;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pc0 * 2), 2));
    }
    const pc = g.attributes.position.count;
    const ic = g.index ? g.index.count : pc;
    vCount += pc; iCount += ic;
    prepped.push(g);
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  /* v5.0 — carry SkinnedMesh skin attributes through the merge (one SkinnedMesh per material) */
  const hasSkin = prepped.length > 0 && prepped.every(function (g) { return g.attributes.skinIndex && g.attributes.skinWeight; });
  const skI = hasSkin ? new Uint16Array(vCount * 4) : null, skW = hasSkin ? new Float32Array(vCount * 4) : null;
  let vo = 0, io = 0;
  for (let k = 0; k < prepped.length; k++) {
    const g = prepped[k];
    const pc = g.attributes.position.count;
    if (hasSkin) { skI.set(g.attributes.skinIndex.array.subarray(0, pc * 4), vo * 4); skW.set(g.attributes.skinWeight.array.subarray(0, pc * 4), vo * 4); }
    pos.set(g.attributes.position.array.subarray ? g.attributes.position.array.subarray(0, pc * 3) : g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array.subarray(0, pc * 3), vo * 3);
    uv.set(g.attributes.uv.array.subarray(0, pc * 2), vo * 2);
    if (g.index) {
      const a = g.index.array;
      for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo;
      io += a.length;
    } else {
      for (let i = 0; i < pc; i++) idx[io + i] = vo + i;
      io += pc;
    }
    vo += pc;
    if (g !== geos[k]) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  if (hasSkin) {
    out.setAttribute('skinIndex', new THREE.BufferAttribute(skI, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(skW, 4));
  }
  out.normalizeNormals();
  return out;
}

function geoStats(g) {
  const pc = g.attributes.position.count;
  const tris = g.index ? g.index.count / 3 : pc / 3;
  return { tris: tris, verts: pc };
}

/* a small helper to make a ring of rivets around a vertical-axis circle and collect geometries */
function rivetRing(list, cx, cy, cz, rx, rz, count, angFrom, angTo, r, opt) {
  opt = opt || {};
  if (GEO_Q.skipRivets) return;
  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0.5 : i / (count - 1);
    const a = lerp(angFrom, angTo, f);
    const nx = Math.cos(a) / Math.max(rx, 1e-4), nz = Math.sin(a) / Math.max(rz, 1e-4);
    const nl = Math.hypot(nx, nz) || 1;
    const g = G_rivet(r);
    orientRivet(g, cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rz, nx / nl, opt.ny || 0.15, nz / nl);
    list.push(g);
  }
}
