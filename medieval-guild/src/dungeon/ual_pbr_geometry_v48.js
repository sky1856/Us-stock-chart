// ual_pbr_geometry_v48.js — 《다크 솔트》 UAL 7등신 PBR 영웅 시안용 절차 지오메트리 키트
// 'use strict';
// 그리드/셸(두께 있는 곡면 판)/로프트/튜브/리본/병합 유틸. THREE 를 인자로 주입받는 순수 모듈.

export function createGeomKit(THREE) {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), tmpD = new THREE.Vector3();

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function toNonIndexed(geo) {
    if (geo.index) return geo.toNonIndexed();
    return geo;
  }

  /** BufferGeometry 여러 개를 position/normal/uv 하나의 비인덱스 지오메트리로 병합 */
  function merge(list) {
    const arrs = { position: [], normal: [], uv: [] };
    let total = 0;
    for (const g of list) {
      if (!g) continue;
      const ng = toNonIndexed(g);
      if (!ng.attributes.normal) ng.computeVertexNormals();
      const pos = ng.attributes.position, nor = ng.attributes.normal;
      const uv = ng.attributes.uv;
      const n = pos.count;
      if (!ng.__kitKeep) {
        // toNonIndexed 결과는 임시이므로 나중에 dispose 가능하도록 기록하지 않음(원본은 호출자가 처리)
      }
      for (let i = 0; i < n; i++) {
        arrs.position.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        arrs.normal.push(nor.getX(i), nor.getY(i), nor.getZ(i));
        if (uv) arrs.uv.push(uv.getX(i), uv.getY(i)); else arrs.uv.push(0, 0);
      }
      total += n;
      if (ng !== g) ng.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(arrs.position, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(arrs.normal, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(arrs.uv, 2));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return out;
  }

  /** (u,v) ∈ [0,1]² → Vector3 그리드 곡면 */
  function gridGeo(nu, nv, fn, uvFn, opts) {
    const o = opts || {};
    const pos = [], uv = [], idx = [];
    const p = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const r = fn(u, v);
        if (r && r.isVector3) p.copy(r); else p.set(r[0], r[1], r[2]);
        if (o.shift) p.add(o.shift);
        pos.push(p.x, p.y, p.z);
        if (uvFn) { const t = uvFn(u, v); uv.push(t[0], t[1]); } else uv.push(u, v);
      }
    }
    const row = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        if (!o.flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (o.wrapU) {
      // u=0 과 u=1 이 같은 위치(둘레 360°)일 때 이음매 법선을 평균내 크리스 이음매 제거
      const nm = g.attributes.normal;
      for (let j = 0; j <= nv; j++) {
        const i0 = j * row, i1 = j * row + nu;
        const nx = nm.getX(i0) + nm.getX(i1), ny = nm.getY(i0) + nm.getY(i1), nz = nm.getZ(i0) + nm.getZ(i1);
        const l = Math.hypot(nx, ny, nz) || 1;
        nm.setXYZ(i0, nx / l, ny / l, nz / l); nm.setXYZ(i1, nx / l, ny / l, nz / l);
      }
    }
    return g;
  }

  /** (u,v)→P 곡면에 두께(±t/2, 법선 방향)를 줘 앞·뒤·테두리를 하나로 만든 셸.
   *  opts.center=[x,y,z] 또는 opts.centerFn(u,v) 를 주면 법선을 바깥(중심 반대)으로 자동 정렬. */
  function shellGeo(nu, nv, fn, thickness, opts) {
    const o = opts || {};
    const row = nu + 1, cnt = row * (nv + 1);
    const P = [], N = [], U = [], FL = [];
    const du = 1e-4 / Math.max(1, nu), dv = 1e-4 / Math.max(1, nv);
    const getP = (u, v) => { const r = fn(u, v); return (r && r.isVector3) ? r.clone() : new THREE.Vector3(r[0], r[1], r[2]); };
    let flipVotes = 0;
    let globalFlip = null;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const p = getP(u, v);
        const a = getP(Math.min(1, u + du), v).sub(getP(Math.max(0, u - du), v));
        const b = getP(u, Math.min(1, v + dv)).sub(getP(u, Math.max(0, v - dv)));
        const n = new THREE.Vector3().crossVectors(a, b);
        if (n.lengthSq() < 1e-18) n.set(0, 1, 0); else n.normalize();
        let flipped = !!o.flipNormal;
        if (typeof o.normalFn === 'function') {
          // 해석적 바깥 법선 주입 — 격자 유한차분이 무너지는 급경사 경계에서도 법선·감기가 일관
          const nr = o.normalFn(u, v);
          const nf = nr && nr.isVector3 ? nr.clone() : new THREE.Vector3(nr[0], nr[1], nr[2]);
          nf.normalize();
          if (globalFlip === null) globalFlip = (n.dot(nf) < 0);
          if (Math.abs(n.dot(nf)) > 0.2 && ((n.dot(nf) < 0) !== globalFlip)) { /* keep global winding */ }
          n.copy(nf);
          flipped = globalFlip;
        } else {
          const c = o.centerFn ? o.centerFn(u, v) : o.center;
          if (c) {
            const cx = Array.isArray(c) ? c[0] : c.x, cy = Array.isArray(c) ? c[1] : c.y, cz = Array.isArray(c) ? c[2] : c.z;
            const dot = n.x * (p.x - cx) + n.y * (p.y - cy) + n.z * (p.z - cz);
            if (dot < 0) flipped = !flipped;
          }
        }
        if (flipped) { n.negate(); flipVotes++; }
        P.push(p); N.push(n); FL.push(flipped);
        U.push(o.uvFn ? o.uvFn(u, v) : [u, v]);
      }
    }
    const th = typeof thickness === 'function' ? thickness : () => thickness;
    const pos = [], nor = [], uv = [], idx = [];
    for (const sign of [1, -1]) {
      for (let k = 0; k < cnt; k++) {
        const t = th((k % row) / nu, Math.floor(k / row) / nv) * 0.5 * sign;
        pos.push(P[k].x + N[k].x * t, P[k].y + N[k].y * t, P[k].z + N[k].z * t);
        nor.push(N[k].x * sign, N[k].y * sign, N[k].z * sign);
        uv.push(U[k][0], U[k][1]);
      }
    }
    const off = cnt;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      const fl = FL[a];
      if (!fl) { idx.push(a, b, c, b, d, c); idx.push(off + a, off + c, off + b, off + b, off + c, off + d); }
      else { idx.push(a, c, b, b, c, d); idx.push(off + a, off + b, off + c, off + b, off + d, off + c); }
    }
    // 테두리 4면 — 양쪽 감기(rim 은 가늘어서 안전하게 양면)
    const rimQuad = (o0, o1) => {
      const k0 = o0, k1 = o1;
      const p = (k, s) => [P[k].x + N[k].x * th((k % row) / nu, Math.floor(k / row) / nv) * 0.5 * s, P[k].y + N[k].y * th((k % row) / nu, Math.floor(k / row) / nv) * 0.5 * s, P[k].z + N[k].z * th((k % row) / nu, Math.floor(k / row) / nv) * 0.5 * s];
      const c0 = p(k0, 1), c1 = p(k1, 1), c2 = p(k0, -1), c3 = p(k1, -1);
      const base = pos.length / 3;
      for (const q of [c0, c1, c2, c3]) { pos.push(q[0], q[1], q[2]); nor.push(N[k0].x, N[k0].y, N[k0].z); uv.push(U[k0][0], U[k0][1]); }
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    };
    for (let i = 0; i < nu; i++) { rimQuad(i, i + 1); rimQuad(nv * row + i, nv * row + i + 1); }
    for (let j = 0; j < nv; j++) { rimQuad(j * row, (j + 1) * row); rimQuad(j * row + nu, (j + 1) * row + nu); }
    if (o.wrapU) {
      // 외측·내측 첫/끝 열(같은 위치) 법선 평균 → 둘레 이음매 크리스 제거
      const av = (arr, k0, k1) => {
        const x = arr[k0 * 3] + arr[k1 * 3], y = arr[k0 * 3 + 1] + arr[k1 * 3 + 1], z = arr[k0 * 3 + 2] + arr[k1 * 3 + 2];
        const l = Math.hypot(x, y, z) || 1;
        arr[k0 * 3] = arr[k1 * 3] = x / l; arr[k0 * 3 + 1] = arr[k1 * 3 + 1] = y / l; arr[k0 * 3 + 2] = arr[k1 * 3 + 2] = z / l;
      };
      for (let j = 0; j <= nv; j++) { av(nor, j * row, j * row + nu); av(nor, off + j * row, off + j * row + nu); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  /** Y축 로프트: rings = [{y, rx, rz, cx?, cz?, p?, rot?}] (p=superellipse 지수 2=타원) */
  function loftY(rings, seg, opts) {
    const o = opts || {};
    const nu = seg, nv = rings.length - 1;
    const pos = [], uv = [], idx = [];
    const superPt = (c, s, p) => {
      const e = 2 / (p || 2);
      return [Math.sign(c) * Math.pow(Math.abs(c), e), Math.sign(s) * Math.pow(Math.abs(s), e)];
    };
    for (let j = 0; j <= nv; j++) {
      const r = rings[j];
      for (let i = 0; i <= nu; i++) {
        const a = (i / nu) * Math.PI * 2 + (o.rot || 0);
        const [sx, sz] = superPt(Math.sin(a), Math.cos(a), r.p);
        let x = (r.cx || 0) + r.rx * sx, z = (r.cz || 0) + r.rz * sz;
        if (r.sx !== undefined) x *= 1; // reserved
        pos.push(x, r.y, z);
        uv.push((i / nu) * (o.tileU || 1), (j / nv) * (o.tileV || 1));
      }
    }
    const row = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      if (!o.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    // caps
    if (o.capTop) {
      const r = rings[nv]; const ci = pos.length / 3;
      pos.push(r.cx || 0, r.y + (o.capH || 0), r.cz || 0); uv.push(0.5, 1);
      for (let i = 0; i < nu; i++) { const a = nv * row + i, b = a + 1; idx.push(a, ci, b); }
    }
    if (o.capBottom) {
      const r = rings[0]; const ci = pos.length / 3;
      pos.push(r.cx || 0, r.y - (o.capH || 0), r.cz || 0); uv.push(0.5, 0);
      for (let i = 0; i < nu; i++) { const a = i, b = i + 1; idx.push(b, ci, a); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** 가변 반지름 튜브: points(Vector3[]) → CatmullRomCurve3 */
  function tube(points, radiusFn, tubularSeg, radialSeg, opts) {
    const o = opts || {};
    for (let i = 0; i < points.length; i++) { const q = points[i]; if (!q || !isFinite(q.x) || !isFinite(q.y) || !isFinite(q.z)) throw new Error('tube: bad point #' + i + ' of ' + points.length + ' (' + (q ? [q.x, q.y, q.z].join(',') : String(q)) + ')'); }
    const curve = new THREE.CatmullRomCurve3(points, !!o.closed, 'catmullrom', o.tension === undefined ? 0.5 : o.tension);
    const frames = curve.computeFrenetFrames(tubularSeg, !!o.closed);
    const pos = [], uv = [], idx = [];
    const P = new THREE.Vector3();
    for (let i = 0; i <= tubularSeg; i++) {
      const t = i / tubularSeg;
      curve.getPointAt(t, P);
      const r = typeof radiusFn === 'function' ? radiusFn(t) : radiusFn;
      const Nn = frames.normals[i], Bn = frames.binormals[i];
      for (let j = 0; j <= radialSeg; j++) {
        const a = (j / radialSeg) * Math.PI * 2;
        const cx = Math.cos(a), sx = Math.sin(a);
        pos.push(P.x + r * (Nn.x * cx + Bn.x * sx), P.y + r * (Nn.y * cx + Bn.y * sx), P.z + r * (Nn.z * cx + Bn.z * sx));
        uv.push((j / radialSeg) * (o.tileU || 1), t * (o.tileV || 1));
      }
    }
    const row = radialSeg + 1;
    for (let i = 0; i < tubularSeg; i++) for (let j = 0; j < radialSeg; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      if (!o.flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** 2D 폴리곤 압출(중심 Z=0, 두께 depth) */
  function extrude(points2D, depth, opts) {
    const o = opts || {};
    const shape = new THREE.Shape();
    shape.moveTo(points2D[0][0], points2D[0][1]);
    for (let i = 1; i < points2D.length; i++) shape.lineTo(points2D[i][0], points2D[i][1]);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth, bevelEnabled: o.bevel !== false, bevelSize: o.bevelSize === undefined ? 0.003 : o.bevelSize,
      bevelThickness: o.bevelThickness === undefined ? 0.003 : o.bevelThickness, bevelSegments: o.bevelSegments || 1,
      curveSegments: o.curveSegments || 8, steps: 1,
    });
    g.translate(0, 0, -depth / 2);
    return g;
  }

  function lathe(profile, seg, opts) {
    const o = opts || {};
    const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
    const g = new THREE.LatheGeometry(pts, seg || 24);
    return g;
  }

  function trs(geo, pos, rot, scale) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    if (rot) {
      if (rot.isQuaternion) q.copy(rot);
      else q.setFromEuler(new THREE.Euler(rot[0] || 0, rot[1] || 0, rot[2] || 0));
    }
    const s = scale ? (Array.isArray(scale) ? new THREE.Vector3(scale[0], scale[1], scale[2]) : scale) : new THREE.Vector3(1, 1, 1);
    m.compose(new THREE.Vector3(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0), q, s);
    geo.applyMatrix4(m);
    return geo;
  }

  function sphere(r, ws, hs) { return new THREE.SphereGeometry(r, ws || 16, hs || 12); }
  function box(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
  function cyl(rt, rb, h, seg, open) { return new THREE.CylinderGeometry(rt, rb, h, seg || 16, 1, !!open); }
  function torus(R, tube, rs, ts, arc) { return new THREE.TorusGeometry(R, tube, rs || 8, ts || 24, arc || Math.PI * 2); }

  function smoothstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function curve1(pts, x) {
    // Catmull-Rom 1D (pts: [[x,y],...] x ascending)
    const n = pts.length;
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (i < n - 2 && x > pts[i + 1][0]) i++;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    const t = (x - p1[0]) / (p2[0] - p1[0]);
    const m1 = (p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0]) * (p2[0] - p1[0]);
    const m2 = (p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0]) * (p2[0] - p1[0]);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
  }

  return { V3, rng, merge, gridGeo, shellGeo, loftY, tube, extrude, lathe, trs, sphere, box, cyl, torus, smoothstep, lerp, clamp, curve1 };
}
