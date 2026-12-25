// ual_pbr_gear_v48.js — 《다크 솔트》 UAL 7등신 PBR 영웅 시안: 블록 슬롯 장비(투구·흉갑·견갑·팔목·허리·각반·망토·무기)
// 'use strict';
// 모든 파츠는 바인드 포즈 모델 좌표(캐릭터 정면 +Z, 좌측 +X)로 조립되어 hero 모듈이 본 로컬로 부착한다.
import { buildFaceBlock, buildHairBlock, packItems } from './ual_pbr_face_hair_v48.js';

const DEG = Math.PI / 180;
const V = (T, x, y, z) => new T.Vector3(x, y, z);

/* 토르소 단면 프로파일 (y, rx, rz, cz) — 실측 몸통 근사 */
const TX = [[1.16, 0.132], [1.20, 0.140], [1.26, 0.150], [1.32, 0.158], [1.38, 0.170], [1.44, 0.176], [1.48, 0.172], [1.51, 0.158], [1.54, 0.118]];
const TZ = [[1.16, 0.098], [1.20, 0.104], [1.26, 0.110], [1.32, 0.118], [1.38, 0.124], [1.44, 0.121], [1.48, 0.111], [1.51, 0.100], [1.54, 0.078]];
const TCZ = [[1.16, 0.006], [1.26, 0.004], [1.38, 0.000], [1.48, -0.008], [1.54, -0.012]];

export function registerGear(ctxKit) {
  const { THREE, G, mats, kit } = ctxKit;
  const D = DEG;
  const linPts = (pts, x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) if (x <= pts[i + 1][0]) { const t = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t; }
    return pts[pts.length - 1][1];
  };

  const torsoPt = (y, thetaDeg, out, p) => {
    const rx = G.curve1(TX, y) + (out || 0), rz = G.curve1(TZ, y) + (out || 0), cz = G.curve1(TCZ, y);
    const th = thetaDeg * D, e = p || 0.86;
    const s = Math.sin(th), c = Math.cos(th);
    return [rx * Math.sign(s) * Math.pow(Math.abs(s), e), y, cz + rz * Math.sign(c) * Math.pow(Math.abs(c), e)];
  };
  const torsoFn = (u, v, thetaHalf, fnBot, fnTop, out, p, ridge) => {
    const theta = (u - 0.5) * 2 * thetaHalf;
    const y = G.lerp(fnBot(u), fnTop(u), v);
    let o = out + (ridge ? ridge(u, v) : 0);
    return torsoPt(y, theta, o, p);
  };

  const block = (ctx, items, bone) => {
    const group = packItems(ctx, items);
    if (Array.isArray(bone)) return bone.map((bn) => ({ bone: bn, group }));
    return [{ bone: bone || 'DEF-spine003', group }];
  };

  /* ═══════════════════════════ 공용 장비 파츠 ═══════════════════════════ */

  // 팔 기준 정규 좌표계: canonical +Y = 팔 축(어깨→손), canonical +Z = 정면, 상단 = canonical (-topSign*X)
  function armMatrix(side, origin) {
    // side: 'L' → canonical +Y = +X (rotZ -90°), 'R' → canonical +Y = -X (rotZ +90°)
    const m = new THREE.Matrix4();
    const rz = side === 'L' ? -Math.PI / 2 : Math.PI / 2;
    m.makeRotationZ(rz);
    m.setPosition(origin[0], origin[1], origin[2]);
    return m;
  }
  function applyArm(geo, side, origin) { geo.applyMatrix4(armMatrix(side, origin)); return geo; }

  /* ── 견갑(폴드런) 공용 ── */
  function buildPauldron(ctx, items, side, cfg) {
    const S = side === 'L' ? ctx.anchors.armL.s : ctx.anchors.armR.s;
    const topSign = side === 'L' ? 1 : -1;
    const matBody = cfg.body, matTrim = cfg.trim, matStrap = cfg.strap;
    for (let k = 0; k < cfg.lames.length; k++) {
      const L = cfg.lames[k];
      const fn = (a, b) => {
        const psi = (a - 0.5) * 2 * L.psiDeg * D;
        const y = G.lerp(L.y0, L.y1, b) + 0.010 * (1 - Math.cos(psi));
        const r = L.r * (0.90 + 0.14 * b) + (cfg.ridge || 0) * Math.cos(psi) * 0.7;
        return [-topSign * r * Math.cos(psi) * 1.0, y, r * Math.sin(psi) * 1.04];
      };
      const g = G.shellGeo(14, 6, fn, 0.0058, { center: [0, (L.y0 + L.y1) / 2, 0], uvFn: (a, b) => [a * 2, b * 1.4] });
      applyArm(g, side, S);
      items.push({ geo: g, mat: matBody });
      // 하단 테두리 장식
      const edge = [];
      for (let i = 0; i <= 14; i++) {
        const p = fn(i / 14, 1);
        edge.push(V(THREE, p[0] * 1.015, p[1] + 0.002, p[2] * 1.015));
      }
      const eg = G.tube(edge, cfg.edgeR || 0.0042, 26, 5); applyArm(eg, side, S);
      items.push({ geo: eg, mat: matTrim });
      // 리벳
      for (const psi of [-0.85, -0.35, 0.35, 0.85]) {
        const a = 0.5 + psi / (2 * L.psiDeg * D) * 0.0 + psi * 0.5;
        const u = 0.5 + (psi * L.psiDeg) / (2 * L.psiDeg);
        const p = fn(G.clamp(u, 0.04, 0.96), 0.88);
        const rg = G.sphere(cfg.rivetR || 0.0042, 8, 6);
        G.trs(rg, [p[0] * 1.04, p[1], p[2] * 1.04], null, [1, 1, 0.7]);
        applyArm(rg, side, S);
        items.push({ geo: rg, mat: matTrim });
      }
    }
    // 상단 돔 캡 (어깨 관절 덮개)
    {
      const capR = cfg.capR || 0.086;
      const fn = (a, b) => {
        const az = (a - 0.5) * 2 * 115 * D, po = b * 78 * D;
        const rr = capR * (1.02 - 0.1 * b);
        return [-topSign * rr * Math.cos(po) * Math.cos(az) * 1.0, -0.012 + rr * Math.sin(po) * 0.9 + 0.012 * Math.cos(po), rr * Math.cos(po) * Math.sin(az) * 1.05];
      };
      const g = G.shellGeo(14, 8, fn, 0.006, { center: [0, 0.02, 0], uvFn: (a, b) => [a * 2, b * 1.2] });
      applyArm(g, side, S);
      items.push({ geo: g, mat: matBody });
      const ridge = [];
      for (let i = 0; i <= 10; i++) { const p = fn(0.5, i / 10); ridge.push(V(THREE, p[0] * 1.03, p[1] + 0.003, p[2] * 1.03)); }
      const rg = G.tube(ridge, 0.005, 18, 5); applyArm(rg, side, S);
      items.push({ geo: rg, mat: matTrim });
    }
    // 겨드랑이 가죽 스트랩
    if (matStrap) {
      const pts = [];
      for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI * 2; pts.push(V(THREE, 0.022, 0.045 + 0.062 * Math.cos(a) * 1.02, 0.062 * Math.sin(a))); }
      const sg = G.tube(pts, 0.006, 20, 5, { closed: false }); applyArm(sg, side, S);
      items.push({ geo: sg, mat: matStrap });
    }
  }

  /* ── 흉갑(가슴판·배판) 공용 ── */
  function buildCuirassShells(ctx, items, cfg) {
    const out = cfg.out || 0.011, thick = cfg.thick || 0.0065;
    // 앞판
    {
      const fn = (u, v) => torsoFn(u, v, cfg.frontHalf || 76,
        (uu) => cfg.yBot + 0.022 * Math.pow(Math.abs(uu - 0.5) * 2, 1.6),
        (uu) => cfg.yTop - (cfg.neckDrop || 0.07) * Math.pow(Math.max(0, 1 - Math.abs(uu - 0.5) * 2 * 1.45), 1.8),
        out, 0.84, cfg.ridge ? (uu, vv) => cfg.ridge * Math.exp(-Math.pow((uu - 0.5) / 0.085, 2)) : null);
      const g = G.shellGeo(30, 20, fn, thick, { center: [0, 1.38, 0], uvFn: (a, b) => [a * 2.4, b * 1.8] });
      items.push({ geo: g, mat: cfg.mat });
      // 네크라인·밑단 트림
      if (cfg.trim) {
        for (const vv of [0.0, 1.0]) {
          const pts = [];
          for (let i = 0; i <= 24; i++) { const p = fn(i / 24, vv); pts.push(V(THREE, p[0] * 1.012, p[1], p[2] * 1.012)); }
          items.push({ geo: G.tube(pts, cfg.trimR || 0.0052, 36, 5), mat: cfg.trim });
        }
      }
      if (cfg.rivets) {
        for (let i = 0; i <= 8; i++) {
          const p = fn(0.04 + i / 8 * 0.92, 1.0); if (Math.abs(i / 8 - 0.5) < 0.12) continue;
          const rg = G.sphere(cfg.rivetR || 0.0045, 8, 6); G.trs(rg, [p[0] * 1.03, p[1] + 0.004, p[2] * 1.03], null, [1, 1, 0.7]);
          items.push({ geo: rg, mat: cfg.trim });
        }
      }
    }
    // 뒷판
    {
      const fn = (u, v) => {
        const theta = 180 + (u - 0.5) * 2 * (cfg.backHalf || 76);
        const y = G.lerp(cfg.yBot + 0.022 * Math.pow(Math.abs(u - 0.5) * 2, 1.6), cfg.yTop - 0.005 - 0.02 * Math.cos((u - 0.5) * Math.PI), v);
        return torsoPt(y, theta, out, 0.84);
      };
      const g = G.shellGeo(28, 18, fn, thick, { center: [0, 1.38, 0], uvFn: (a, b) => [a * 2.4, b * 1.8] });
      items.push({ geo: g, mat: cfg.mat });
      if (cfg.trim) {
        const pts = [];
        for (let i = 0; i <= 20; i++) { const p = fn(i / 20, 0); pts.push(V(THREE, p[0] * 1.012, p[1], p[2] * 1.012)); }
        items.push({ geo: G.tube(pts, cfg.trimR || 0.0052, 30, 5), mat: cfg.trim });
      }
    }
  }

  /* ── 복부 라메(겹판) ── */
  function buildLames(ctx, items, cfg) {
    for (let k = 0; k < cfg.count; k++) {
      const y1 = cfg.yTop - k * cfg.step, y0 = y1 - cfg.step * 1.18;
      for (const half of [-1, 1]) {
        const fn = (u, v) => {
          const theta = half * (u - 0.5) * 2 * (cfg.half || 82) + (half < 0 ? 0 : 0);
          const y = G.lerp(y0, y1, v);
          return torsoPt(y, theta, cfg.out + 0.006 * k * 0.2 + 0.005 * (1 - v), 0.84);
        };
        const g = G.shellGeo(20, 4, fn, cfg.thick || 0.0052, { center: [0, (y0 + y1) / 2, 0], uvFn: (a, b) => [a * 2, b * 0.6] });
        items.push({ geo: g, mat: cfg.mat });
        if (cfg.trim && k === cfg.count - 1 || cfg.trimEvery) {
          const pts = [];
          for (let i = 0; i <= 18; i++) { const p = fn(i / 18, 0); pts.push(V(THREE, p[0] * 1.012, p[1], p[2] * 1.012)); }
          items.push({ geo: G.tube(pts, 0.0042, 24, 5), mat: cfg.trim });
        }
      }
    }
  }

  /* ── 고르제(목 가리개) ── */
  function buildGorget(ctx, items, mat, trim, r0, r1) {
    const rings = [
      { y: 1.482, rx: r0, rz: r0 * 0.94, cz: -0.006, p: 2.2 },
      { y: 1.508, rx: r0 * 0.88, rz: r0 * 0.84, cz: -0.008, p: 2.2 },
      { y: 1.530, rx: r0 * 0.80, rz: r1 || r0 * 0.74, cz: -0.010, p: 2.2 },
    ];
    items.push({ geo: G.loftY(rings, 26, { rot: 0 }), mat });
    if (trim) {
      const pts = [];
      for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2; pts.push(V(THREE, r0 * 0.81 * Math.sin(a), 1.532, -0.010 + (r1 || r0 * 0.74) * Math.cos(a))); }
      items.push({ geo: G.tube(pts, 0.0036, 30, 5, { closed: true }), mat: trim });
    }
  }

  /* ── 팔목(팔보호구) 원통 셸 ── */
  function buildArmTube(ctx, items, side, mat, r0, r1, y0, y1, opts) {
    const o = opts || {};
    const E = side === 'L' ? ctx.anchors.armL.e : ctx.anchors.armR.e;
    const rings = [];
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const t = i / n, y = G.lerp(y0, y1, t), r = G.lerp(r0, r1, t) * (1 + (o.bulge || 0) * Math.sin(Math.PI * t));
      rings.push({ y, rx: r, rz: r * (o.zScale || 1.02), cz: 0, cx: 0, p: o.p || 2.05 });
    }
    const g = G.loftY(rings, o.seg || 20);
    applyArm(g, side, E);
    items.push({ geo: g, mat });
    if (o.trim) {
      for (const yy of [y0 + 0.012, y1 - 0.012]) {
        const rr = G.lerp(r0, r1, (yy - y0) / (y1 - y0)) + 0.005;
        const pts = [];
        for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2; pts.push(V(THREE, rr * Math.sin(a), yy, rr * 1.02 * Math.cos(a))); }
        const tg = G.tube(pts, o.trimR || 0.0052, 28, 5, { closed: true }); applyArm(tg, side, E);
        items.push({ geo: tg, mat: o.trim });
      }
    }
    if (o.rivets) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const yy = G.lerp(y0, y1, 0.5), rr = (r0 + r1) * 0.5 + 0.004;
        const rg = G.sphere(o.rivets === true ? 0.004 : 0.004, 8, 6);
        G.trs(rg, [rr * Math.sin(a), yy, rr * 1.02 * Math.cos(a)], null, [1, 1, 0.7]);
        applyArm(rg, side, E);
        items.push({ geo: rg, mat: o.trim || mat });
      }
    }
  }

  /* ── 손등 판금 ── */
  function buildHandPlate(ctx, items, side, mat, trim) {
    const s = side === 'L' ? 1 : -1;
    const A = side === 'L' ? ctx.anchors.armL : ctx.anchors.armR;
    const w = A.w, hand = A.hand;
    const fn = (u, v) => {
      const x = w[0] + s * (0.012 + u * (Math.abs(hand[0] - w[0]) + 0.108));
      const z = A.e[2] - 0.036 + (v - 0.5) * 0.095;
      const y = A.e[1] + 0.036 + 0.006 * Math.sin(Math.PI * u) - 0.012 * Math.pow((v - 0.5) * 2, 2);
      return [x, y, z];
    };
    const g = G.shellGeo(8, 8, fn, 0.0055, { center: [A.e[0] + (w[0] - A.e[0]) * 0.55, A.e[1] - 0.01, A.e[2]], uvFn: (a, b) => [a, b] });
    items.push({ geo: g, mat });
    if (trim) {
      const pts = [];
      for (let i = 0; i <= 8; i++) { const p = fn(i / 8, 0.06); pts.push(V(THREE, p[0], p[1] + 0.002, p[2])); }
      items.push({ geo: G.tube(pts, 0.0036, 12, 4), mat: trim });
    }
  }

  /* ═══════════════════════════ 투구 / 후드 (helm) ═══════════════════════════ */
  function buildHelm(ctx) {
    const { cls, anchors, meta } = ctx;
    const H = anchors.head;
    const items = [];
    const hc0 = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];

    if (cls === 'warrior') {
      // 개방형 바버트 투구 — 이마 위 활 모양 개구부 + 콧대 가리개 + 볼 가리개, 사지갑
      const HC = [0, hc0[1] + 0.014, hc0[2] - 0.006];
      const RX = H.hx + 0.019, RY = H.hy + 0.023, RZ = H.hz + 0.021;
      const latMinPts = [[0, 26], [20, 27], [38, 28], [52, 18], [64, -2], [78, -22], [98, -32], [130, -36], [180, -37]];
      const latMinAt = (lonDeg) => linPts(latMinPts, Math.abs(((lonDeg + 540) % 360) - 180)) * D;
      const ell = (lon, lat, off) => {
        const cp = Math.cos(lat), o = off || 0;
        return [(RX + o) * cp * Math.sin(lon), HC[1] + (RY + o) * Math.sin(lat), HC[2] + (RZ + o) * cp * Math.cos(lon)];
      };
      const fn = (a, b) => {
        const lon = (-180 + a * 360) * D, lmin = latMinAt(-180 + a * 360);
        const lat = lmin + (87 * D - lmin) * b;
        // 사지갑 크레스트(정중선 융기)
        const p0 = ell(lon, lat, 0);
        const xAbs = Math.abs(p0[0]);
        const crest = 0.010 * Math.exp(-Math.pow(xAbs / 0.018, 2)) * G.smoothstep(28 * D, 48 * D, lat) * (lon > -Math.PI * 0.62 && lon < Math.PI * 0.62 ? 1 : 1);
        return ell(lon, lat, crest + 0.002);
      };
      const hnorm = (u, v) => { const lon = (-180 + u * 360) * D, lmin = latMinAt(-180 + u * 360), lat = lmin + (87 * D - lmin) * v; const cp = Math.cos(lat); return [(RX + 0.004) * cp * Math.sin(lon) / (RX * RX), Math.sin(lat) / RY, (RZ + 0.004) * cp * Math.cos(lon) / (RZ * RZ)]; };
      const g = G.shellGeo(72, 20, fn, 0.0085, { normalFn: hnorm, uvFn: (a, b) => [a * 4, b * 2.2], wrapU: true });
      items.push({ geo: g, mat: mats.steel });
      // 개구부 테두리 브래스 트림
      {
        const pts = [];
        for (let i = 0; i <= 110; i++) {
          const lonDeg = -114 + (i / 110) * 228;
          const p = ell(lonDeg * D, latMinAt(lonDeg) + 2.5 * D, 0.015);
          pts.push(V(THREE, p[0], p[1], p[2]));
        }
        items.push({ geo: G.tube(pts, 0.0058, 150, 6), mat: mats.brass });
      }
      // 콧대 가리개 (내살 바)
      {
        const yTop = HC[1] + RY * Math.sin(27 * D) - 0.002;
        const shape = [[-0.011, 0], [0.011, 0], [0.009, -0.040], [0.0065, -0.082], [0, -0.095], [-0.0065, -0.082], [-0.009, -0.040]];
        const ng = G.extrude(shape, 0.010, { bevel: true, bevelSize: 0.0022, bevelThickness: 0.0022 });
        G.trs(ng, [0, yTop, HC[2] + RZ * Math.cos(27 * D) + 0.006], [-10 * D, 0, 0]);
        items.push({ geo: ng, mat: mats.steel });
        const tip = G.sphere(0.0075, 8, 6); G.trs(tip, [0, yTop - 0.095, HC[2] + RZ * Math.cos(27 * D) + 0.016], null, [1.1, 1, 0.8]);
        items.push({ geo: tip, mat: mats.brass });
      }
      // 뒷목 가리개(플레어) + 뇌정
      {
        const fn2 = (a, b) => {
          const lon = (100 + a * 160) * D;       // 100°..260° 뒤쪽
          const lat = (-37 - b * 24) * D;
          const flare = b * 0.030;
          return ell(lon, lat, 0.014 + flare);
        };
        const g2 = G.shellGeo(24, 5, fn2, 0.0065, { center: [0, HC[1] - 0.02, HC[2]], uvFn: (a, b) => [a * 2, b] });
        items.push({ geo: g2, mat: mats.steel });
        const pts = [];
        for (let i = 0; i <= 14; i++) { const p = fn2(i / 14, 1); pts.push(V(THREE, p[0], p[1], p[2])); }
        items.push({ geo: G.tube(pts, 0.0045, 22, 5), mat: mats.brass });
      }
      // 리벳
      for (const lonDeg of [-110, -86, -58, -36, 0, 36, 58, 86, 110]) {
        const p = ell(lonDeg * D, latMinAt(lonDeg) + 11 * D, 0.012);
        const rg = G.sphere(0.0048, 8, 6); G.trs(rg, [p[0], p[1], p[2]], null, [1, 1, 0.7]);
        items.push({ geo: rg, mat: mats.brass });
      }
      // 크레스트 리벳
      for (let i = 0; i < 5; i++) {
        const lat = (52 + i * 8) * D;
        const p = ell(0, lat, 0.013);
        const rg = G.sphere(0.0042, 8, 6); G.trs(rg, [p[0], p[1], p[2]], null, [1, 1, 0.7]);
        items.push({ geo: rg, mat: mats.brass });
      }
      // 턱끈 (가죽)
      const strap = [];
      for (let i = 0; i <= 12; i++) { const a = i / 12; strap.push(V(THREE, -0.078 + 0.156 * a, H.minY + 0.02 + 0.03 * Math.sin(a * Math.PI), hc0[2] - 0.005 + 0.07 * Math.sin(a * Math.PI))); }
      items.push({ geo: G.tube(strap, 0.006, 20, 5), mat: mats.leatherDark });
      buildGorget(ctx, items, mats.steel, mats.brass, 0.080, 0.062);
      return block(ctx, items, 'DEF-head');
    }

    if (cls === 'archer') {
      // 가죽 후드 — 얼굴 개구부 아치 + 뒤통수 뾰족한 꼭지 + 어깨 망토 고깔
      const HC = [0, hc0[1] + 0.012, hc0[2] - 0.014];
      const RX = H.hx + 0.030, RY = H.hy + 0.033, RZ = H.hz + 0.032;
      const latMinPts = [[0, 32], [14, 31], [28, 26], [40, 12], [52, -12], [64, -32], [82, -42], [120, -46], [180, -48]];
      const latMinAt = (lonDeg) => linPts(latMinPts, Math.abs(((lonDeg + 540) % 360) - 180)) * D;
      const ell = (lon, lat, off) => {
        const cp = Math.cos(lat), o = off || 0;
        return [(RX + o) * cp * Math.sin(lon), HC[1] + (RY + o) * Math.sin(lat), HC[2] + (RZ + o) * cp * Math.cos(lon)];
      };
      const peak = (lon, lat) => {
        const a = Math.abs(((lon / D + 540) % 360) - 180);     // 0..180 (180=뒤)
        const f = Math.exp(-Math.pow((180 - a) / 34, 2)) * Math.exp(-Math.pow((lat / D - 58) / 20, 2));
        return 0.030 * f;
      };
      const fn = (a, b) => {
        const lon = (-180 + a * 360) * D, lmin = latMinAt(-180 + a * 360);
        const lat = lmin + (86 * D - lmin) * b;
        return ell(lon, lat, 0.002 + peak(lon, lat) * Math.min(1, b * 1.4));
      };
      const hnorm = (u, v) => { const lon = (-180 + u * 360) * D, lmin = latMinAt(-180 + u * 360), lat = lmin + (86 * D - lmin) * v; const cp = Math.cos(lat); const o = (v * peak(lon, lat)); return [Math.sin(lon) * cp / (RX + o), Math.sin(lat) / (RY + o), Math.cos(lon) * cp / (RZ + o)]; };
      const g = G.shellGeo(72, 20, fn, 0.0075, { normalFn: hnorm, uvFn: (a, b) => [a * 3.4, b * 2.0], wrapU: true });
      items.push({ geo: g, mat: mats.leatherGreen });
      // 개구부 테두리 가죽 파이핑
      {
        const pts = [];
        for (let i = 0; i <= 90; i++) {
          const lonDeg = -62 + (i / 90) * 124;
          const p = ell(lonDeg * D, latMinAt(lonDeg) + 2.0 * D, 0.013);
          pts.push(V(THREE, p[0], p[1], p[2]));
        }
        items.push({ geo: G.tube(pts, 0.0062, 120, 6), mat: mats.leatherDark });
      }
      // 꼭지 끝 (드리운 천 꼬리)
      {
        const p0 = ell(180 * D, 78 * D, 0.032);
        const pts = [V(THREE, p0[0], p0[1] + 0.004, p0[2] + 0.012), V(THREE, 0, p0[1] + 0.012, p0[2] - 0.05), V(THREE, 0.012, p0[1] - 0.02, p0[2] - 0.095), V(THREE, 0.022, p0[1] - 0.06, p0[2] - 0.115)];
        items.push({ geo: G.tube(pts, (t) => 0.040 * (1 - 0.86 * t), 18, 8, { tileU: 1, tileV: 1.2 }), mat: mats.leatherGreen });
      }
      // 뒤통수~목덜미로 떨어지는 고깔(카울) — 후드 본체 바깥으로 띄워 z-파이팅 없음
      {
        const fn2 = (a, b) => {
          const lon = (72 + a * 216) * D;       // 72°..288° (뒤쪽 절반)
          const lat = (-40 - b * 34) * D;
          const o = 0.016 + 0.050 * b * (0.55 + 0.45 * Math.max(0, Math.cos((lon - Math.PI) * 0.6)));
          const q = ell(lon, lat, o);
          q[1] -= 0.026 * b;
          return q;
        };
        const g2 = G.shellGeo(34, 6, fn2, 0.006, { center: [0, HC[1] - 0.05, HC[2]], uvFn: (a, b) => [a * 3, b] });
        items.push({ geo: g2, mat: mats.leatherGreen });
      }
      // 이음새 가죽 스트랩 2줄 + 리벳
      for (const lonDeg of [-30, 30]) {
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const lat = G.lerp(latMinAt(lonDeg) + 16, 86, i / 12) * D;
          const p = ell(lonDeg * D, lat, 0.011 + peak(lonDeg * D, lat));
          pts.push(V(THREE, p[0], p[1], p[2]));
        }
        items.push({ geo: G.tube(pts, 0.0048, 20, 5), mat: mats.leatherDark });
      }
      for (const lonDeg of [-48, 48, 0]) {
        const lat = lonDeg === 0 ? 40 : -8;
        const p = ell(lonDeg * D, lat * D, 0.012);
        const rg = G.sphere(0.0048, 8, 6); G.trs(rg, [p[0], p[1], p[2]], null, [1, 1, 0.7]);
        items.push({ geo: rg, mat: mats.brass });
      }
      return block(ctx, items, 'DEF-head');
    }

    // mage — 심야 후드 (어두운 남보라 천 + 은실 테두리 + 이마 브로치 + 뾰족 꼭지)
    {
      const HC = [0, hc0[1] + 0.014, hc0[2] - 0.016];
      const RX = H.hx + 0.034, RY = H.hy + 0.038, RZ = H.hz + 0.037;
      const latMinPts = [[0, 33], [14, 32], [28, 27], [40, 13], [52, -11], [64, -32], [82, -42], [120, -46], [180, -50]];
      const latMinAt = (lonDeg) => linPts(latMinPts, Math.abs(((lonDeg + 540) % 360) - 180)) * D;
      const ell = (lon, lat, off) => {
        const cp = Math.cos(lat), o = off || 0;
        return [(RX + o) * cp * Math.sin(lon), HC[1] + (RY + o) * Math.sin(lat), HC[2] + (RZ + o) * cp * Math.cos(lon)];
      };
      const peak = (lon, lat) => {
        const a = Math.abs(((lon / D + 540) % 360) - 180);
        return 0.036 * Math.exp(-Math.pow((180 - a) / 36, 2)) * Math.exp(-Math.pow((lat / D - 56) / 22, 2));
      };
      const fn = (a, b) => {
        const lon = (-180 + a * 360) * D, lmin = latMinAt(-180 + a * 360);
        const lat = lmin + (86 * D - lmin) * b;
        return ell(lon, lat, 0.002 + peak(lon, lat) * Math.min(1, b * 1.4));
      };
      const hnorm = (u, v) => { const lon = (-180 + u * 360) * D, lmin = latMinAt(-180 + u * 360), lat = lmin + (86 * D - lmin) * v; const cp = Math.cos(lat); const o = (Math.min(1, v * 1.4) * peak(lon, lat)); return [Math.sin(lon) * cp / (RX + o), Math.sin(lat) / (RY + o), Math.cos(lon) * cp / (RZ + o)]; };
      items.push({ geo: G.shellGeo(72, 20, fn, 0.0065, { normalFn: hnorm, uvFn: (a, b) => [a * 4.5, b * 2.4], wrapU: true }), mat: mats.clothIndigo });
      // 개구부 은실 테두리
      {
        const pts = [];
        for (let i = 0; i <= 92; i++) {
          const lonDeg = -60 + (i / 92) * 120;
          const p = ell(lonDeg * D, latMinAt(lonDeg) + 2.0 * D, 0.012);
          pts.push(V(THREE, p[0], p[1], p[2]));
        }
        items.push({ geo: G.tube(pts, 0.0056, 124, 6), mat: mats.silver });
        // 룬 자수 점 장식
        for (let i = 0; i < 9; i++) {
          const lonDeg = -52 + i * 13;
          const p = ell(lonDeg * D, latMinAt(lonDeg) + 8 * D, 0.010);
          const rg = G.sphere(0.0035, 6, 5); G.trs(rg, [p[0], p[1], p[2]], null, [1, 1, 0.7]);
          items.push({ geo: rg, mat: mats.runeGold });
        }
      }
      // 꼭지 꼬리
      {
        const p0 = ell(180 * D, 78 * D, 0.036);
        const pts = [V(THREE, p0[0], p0[1] + 0.004, p0[2] + 0.012), V(THREE, 0, p0[1] + 0.018, p0[2] - 0.055), V(THREE, -0.014, p0[1] - 0.02, p0[2] - 0.105), V(THREE, -0.026, p0[1] - 0.07, p0[2] - 0.125)];
        items.push({ geo: G.tube(pts, (t) => 0.044 * (1 - 0.88 * t), 18, 8, { tileU: 1, tileV: 1.2 }), mat: mats.clothIndigo });
      }
      // 뒤통수~어깨로 떨어지는 고깔 카울 — 본체 바깥으로 띄워 z-파이팅 없음
      {
        const fn2 = (a, b) => {
          const lon = (70 + a * 220) * D;       // 70°..290°
          const lat = (-40 - b * 36) * D;
          const o = 0.018 + 0.065 * b * (0.6 + 0.4 * Math.max(0, Math.cos((lon - Math.PI) * 0.6)));
          const q = ell(lon, lat, o); q[1] -= 0.033 * b;
          return q;
        };
        items.push({ geo: G.shellGeo(36, 6, fn2, 0.0055, { center: [0, HC[1] - 0.05, HC[2]], uvFn: (a, b) => [a * 4, b] }), mat: mats.clothIndigo });
      }
      // 이마 브로치 (은 원반 + 룬 보석)
      {
        const p = ell(0, 36 * D, 0.014);
        const disc = G.cyl(0.017, 0.019, 0.006, 16); G.trs(disc, [p[0], p[1], p[2] + 0.004], [78 * D, 0, 0]);
        items.push({ geo: disc, mat: mats.silver });
        const gem = G.sphere(0.0085, 10, 8); G.trs(gem, [p[0], p[1], p[2] + 0.009], null, [1, 1, 0.6]);
        items.push({ geo: gem, mat: mats.gem });
      }
      return block(ctx, items, 'DEF-head');
    }
  }

  /* ═══════════════════════════ 흉갑 (chest) ═══════════════════════════ */
  function buildChest(ctx) {
    const cls = ctx.cls;
    const itemsMain = [], itemsLower = [], itemsSkirt = [];
    if (cls === 'warrior') {
      buildCuirassShells(ctx, itemsMain, {
        mat: mats.steel, trim: mats.brass, yBot: 1.292, yTop: 1.505, neckDrop: 0.072, out: 0.012, thick: 0.0068,
        ridge: 0.008, rivets: true, frontHalf: 78, backHalf: 78,
      });
      // 가슴 중앙 리지 트림 + 흉판 장식
      {
        const pts = [];
        for (let i = 0; i <= 14; i++) {
          const p = torsoFn(0.5, 0.06 + (i / 14) * 0.86, 78, () => 1.292, () => 1.433, 0.012 + 0.008, 0.84, null);
          pts.push(V(THREE, p[0], p[1], p[2] + 0.004));
        }
        itemsMain.push({ geo: G.tube(pts, 0.0052, 22, 5), mat: mats.brass });
        // 가슴 원형 문장 (브래스 링 + 강철 보스)
        const p0 = torsoFn(0.5, 0.55, 78, () => 1.292, () => 1.433, 0.012 + 0.008, 0.84, null);
        const ring = G.torus(0.032, 0.0055, 6, 20); G.trs(ring, [p0[0], p0[1] + 0.03, p0[2] + 0.012], [0, 0, 0]);
        itemsMain.push({ geo: ring, mat: mats.brass });
        const boss = G.sphere(0.024, 12, 8); G.trs(boss, [p0[0], p0[1] + 0.03, p0[2] + 0.006], null, [1, 1, 0.45]);
        itemsMain.push({ geo: boss, mat: mats.steelEdge });
      }
      buildLames(ctx, itemsLower, { count: 3, yTop: 1.298, step: 0.036, half: 84, mat: mats.steel, trim: mats.brass, out: 0.010 });
      buildGorget(ctx, itemsMain, mats.steel, mats.brass, 0.082, 0.060);
      // 어깨 가죽 멜리 스트랩 (앞뒤)
      for (const s of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= 10; i++) { const t = i / 10; const y = 1.50 - 0.16 * Math.sin(t * Math.PI); pts.push(V(THREE, s * (0.125 + 0.02 * Math.sin(t * Math.PI)), y + 0.02, 0.10 - 0.2 * t)); }
        itemsMain.push({ geo: G.tube(pts, 0.016, 16, 5), mat: mats.leatherDark });
      }
      return [
        { bone: 'DEF-spine003', group: packItems(ctx, itemsMain) },
        { bone: 'DEF-spine002', group: packItems(ctx, itemsLower) },
      ];
    }
    if (cls === 'archer') {
      // 가죽 흉갑(제킨) + 사선 가슴끈 + 퀼팅 스티치
      buildCuirassShells(ctx, itemsMain, {
        mat: mats.leatherGreen, trim: mats.leatherDark, yBot: 1.275, yTop: 1.500, neckDrop: 0.085, out: 0.009, thick: 0.008,
        rivets: false, frontHalf: 76, backHalf: 76, trimR: 0.0052,
      });
      // 목선 V 끈 (교차 레이싱)
      for (let i = 0; i < 4; i++) {
        const y = 1.425 - i * 0.022, w = 0.03 + i * 0.012;
        for (const s of [-1, 1]) {
          const pA = torsoFn(0.5 + s * w * 0.5, (y - 1.275) / (1.50 - 1.275) * 0.86, 76, () => 1.275, () => 1.500, 0.012, 0.84, null);
          const a = s < 0 ? 0.5 + s * w * 0.5 : 0.5 - s * w * 0.5;
          const p0 = torsoFn(0.5 + s * 0.02, (y - 1.275) / (1.50 - 1.275), 76, () => 1.275, () => 1.500, 0.012, 0.84, null);
          const p1 = torsoFn(0.5 + s * w, (y - 0.012 - 1.275) / (1.50 - 1.275), 76, () => 1.275, () => 1.500, 0.012, 0.84, null);
          itemsMain.push({ geo: G.tube([V(THREE, p0[0], p0[1], p0[2]), V(THREE, p1[0], p1[1], p1[2])], 0.0032, 4, 4), mat: mats.leatherDark });
        }
      }
      // 사선 가슴끈 (오른 어깨 → 왼 허리) + 버클
      {
        const pts = [];
        for (let i = 0; i <= 14; i++) {
          const t = i / 14;
          const theta = G.lerp(38, -66, t);
          const y = G.lerp(1.505, 1.30, t);
          const p = torsoPt(y, theta, 0.019, 0.84);
          pts.push(V(THREE, p[0], p[1], p[2]));
        }
        itemsMain.push({ geo: G.tube(pts, 0.017, 26, 5), mat: mats.leatherDark });
        const bp = pts[5];
        const bk = G.box(0.04, 0.042, 0.014); G.trs(bk, [bp.x, bp.y, bp.z + 0.006], [0, 0, 0.1]);
        itemsMain.push({ geo: bk, mat: mats.brass });
      }
      // 가슴 스터드 리벳
      for (const th of [-55, -30, 30, 55]) {
        const p = torsoPt(1.46, th, 0.018, 0.84);
        const rg = G.sphere(0.0045, 8, 6); G.trs(rg, [p[0], p[1], p[2]], null, [1, 1, 0.7]);
        itemsMain.push({ geo: rg, mat: mats.brass });
      }
      // 어깨/가슴 퀼팅 라인 (얇은 홈 튜브)
      for (const th of [-40, 40]) {
        const pts = [];
        for (let i = 0; i <= 8; i++) { const p = torsoPt(1.30 + i / 8 * 0.12, th + (i / 8) * 6, 0.012, 0.84); pts.push(V(THREE, p[0], p[1], p[2])); }
        itemsMain.push({ geo: G.tube(pts, 0.0026, 10, 4), mat: mats.leatherDark });
      }
      buildLames(ctx, itemsLower, { count: 2, yTop: 1.283, step: 0.036, half: 80, mat: mats.leatherGreen, trim: mats.leatherDark, out: 0.008, thick: 0.007 });
      return [
        { bone: 'DEF-spine003', group: packItems(ctx, itemsMain) },
        { bone: 'DEF-spine002', group: packItems(ctx, itemsLower) },
      ];
    }
    // mage — 심야 로브 상의 + 금실 룬 자수 + 겹 소매 어깨덮개
    buildCuirassShells(ctx, itemsMain, {
      mat: mats.clothIndigo, trim: mats.runeGold, yBot: 1.235, yTop: 1.505, neckDrop: 0.10, out: 0.010, thick: 0.0085,
      frontHalf: 78, backHalf: 78, trimR: 0.005,
    });
    // 앞 중심 룬 띠 (린넨 패널 + 금실 트림)
    {
      const fn = (u, v) => {
        const theta = (u - 0.5) * 22;
        const y = G.lerp(1.24, 1.43, v);
        return torsoPt(y, theta, 0.017 + 0.003 * Math.sin(v * 3), 0.86);
      };
      itemsMain.push({ geo: G.shellGeo(6, 14, fn, 0.004, { center: [0, 1.34, 0], uvFn: (a, b) => [a * 0.6, b * 2] }), mat: mats.clothLinen });
      for (const uu of [0.02, 0.98]) {
        const pts = [];
        for (let i = 0; i <= 14; i++) { const p = fn(uu, i / 14); pts.push(V(THREE, p[0], p[1], p[2])); }
        itemsMain.push({ geo: G.tube(pts, 0.0036, 20, 5), mat: mats.runeGold });
      }
      // 룬 문자 점 장식
      for (let i = 0; i < 4; i++) {
        const p = fn(0.5, 0.18 + i * 0.2);
        const rg = G.torus(0.011, 0.0028, 5, 10); G.trs(rg, [p[0], p[1], p[2] + 0.005], [0, 0, 0]);
        itemsMain.push({ geo: rg, mat: mats.runeGold });
      }
    }
    // 허리 사시 (천 띠) + 매듭
    {
      const fn = (u, v) => torsoPt(1.235 + (v - 0.5) * 0.055, (u - 0.5) * 360, 0.017, 0.86);
      itemsMain.push({ geo: G.shellGeo(36, 3, fn, 0.008, { center: [0, 1.235, 0], uvFn: (a, b) => [a * 4, b] }), mat: mats.clothLinen });
      const knot = G.sphere(0.028, 10, 8); G.trs(knot, [0.16, 1.235, 0.055], null, [1, 1.2, 0.7]);
      itemsMain.push({ geo: knot, mat: mats.clothIndigo });
      const tail = G.loftY([{ y: 1.22, rx: 0.022, rz: 0.010, cx: 0.175, cz: 0.062 }, { y: 1.08, rx: 0.026, rz: 0.008, cx: 0.19, cz: 0.075 }, { y: 1.0, rx: 0.012, rz: 0.006, cx: 0.185, cz: 0.06 }], 8);
      itemsMain.push({ geo: tail, mat: mats.clothIndigo });
    }
    // 로브 스커트 (허리 → 발목, 주름 + 앞 중심 린넨 패널)
    {
      const skirt = (u, v, frontOpen) => {
        const lon = (u - 0.5) * 2 * (frontOpen ? 150 : 180) * D + (frontOpen ? 0 : Math.PI);
        const yTop = 1.24, yBot = 0.215 + 0.030 * Math.sin(lon * 5 + 0.4) + 0.020 * Math.sin(lon * 9 + 1.2);
        const y = G.lerp(yTop, yBot, v);
        const rx = G.lerp(0.158, 0.255, Math.pow(v, 0.85)) + 0.012 * Math.sin(lon * 7 + v * 2.2) * v;
        const rz = G.lerp(0.112, 0.215, Math.pow(v, 0.85)) + 0.012 * Math.sin(lon * 7 + v * 2.2) * v;
        return [rx * Math.sin(lon), y, 0.002 + rz * Math.cos(lon)];
      };
      itemsSkirt.push({ geo: G.shellGeo(44, 14, (u, v) => skirt(u, v, false), 0.006, { center: [0, 0.8, 0], uvFn: (a, b) => [a * 6, b * 2.4] }), mat: mats.clothIndigo });
      // 앞 중심 린넨 패널
      {
        const fnP = (u, v) => {
          const theta = (u - 0.5) * 34 * D;
          const y = G.lerp(1.24, 0.24 + 0.02 * Math.sin(u * 6), v);
          const rx = G.lerp(0.165, 0.262, Math.pow(v, 0.85)), rz = G.lerp(0.122, 0.228, Math.pow(v, 0.85));
          return [rx * Math.sin(theta), y, 0.002 + rz * Math.cos(theta)];
        };
        itemsSkirt.push({ geo: G.shellGeo(10, 14, fnP, 0.005, { center: [0, 0.8, 0], uvFn: (a, b) => [a * 0.9, b * 2.6] }), mat: mats.clothLinen });
        for (const uu of [0.03, 0.97]) {
          const pts = [];
          for (let i = 0; i <= 14; i++) { const p = fnP(uu, i / 14); pts.push(V(THREE, p[0] + (uu < 0.5 ? -0.004 : 0.004), p[1], p[2] + 0.004)); }
          itemsSkirt.push({ geo: G.tube(pts, 0.0042, 22, 5), mat: mats.runeGold });
        }
        for (let i = 0; i < 5; i++) {
          const p = fnP(0.5, 0.14 + i * 0.17);
          const rg = G.torus(0.014, 0.0032, 5, 10); G.trs(rg, [p[0], p[1], p[2] + 0.007], [0, 0, 0]);
          itemsSkirt.push({ geo: rg, mat: mats.runeGold });
        }
      }
      // 밑단 은실 테두리 (앞 패널 + 전체)
      {
        const pts = [];
        for (let i = 0; i <= 30; i++) {
          const u = i / 30; const p = skirt(0.06 + u * 0.88, 1.0, true);
          pts.push(V(THREE, p[0] * 1.005, p[1] + 0.006, p[2] * 1.005));
        }
        itemsSkirt.push({ geo: G.tube(pts, 0.0048, 44, 5), mat: mats.runeGold });
      }
    }
    return [
      { bone: 'DEF-spine003', group: packItems(ctx, itemsMain) },
      { bone: 'DEF-hips', group: packItems(ctx, itemsSkirt) },
    ];
  }

  /* ═══════════════════════════ 견갑 ═══════════════════════════ */
  function buildShoulder(ctx, side) {
    const items = [];
    const cls = ctx.cls;
    if (cls === 'warrior') {
      buildPauldron(ctx, items, side, {
        body: mats.steel, trim: mats.brass, strap: mats.leatherDark, ridge: 0.010, capR: 0.086,
        lames: [
          { y0: -0.020, y1: 0.062, r: 0.094, psiDeg: 122 },
          { y0: 0.048, y1: 0.118, r: 0.098, psiDeg: 116 },
          { y0: 0.104, y1: 0.168, r: 0.090, psiDeg: 108 },
        ],
      });
      // 견갑 위 브래스 문장판
      {
        const S = side === 'L' ? ctx.anchors.armL.s : ctx.anchors.armR.s;
        const topSign = side === 'L' ? 1 : -1;
        const disc = G.cyl(0.030, 0.034, 0.010, 16);
        const m = armMatrix(side, S); const local = new THREE.Matrix4().makeTranslation(0, 0.02, 0);
        // canonical: top = -topSign X → 윗면(-topSign X*0.097)
        const pos = new THREE.Vector3(-topSign * 0.094, 0.012, 0).applyMatrix4(m);
        G.trs(disc, [pos.x, pos.y, pos.z], [0, 0, side === 'L' ? Math.PI / 2 : -Math.PI / 2]);
        items.push({ geo: disc, mat: mats.brass });
        const boss = G.sphere(0.022, 12, 8);
        G.trs(boss, [pos.x + (side === 'L' ? 0.005 : -0.005), pos.y, pos.z], null, [0.45, 1, 1]);
        items.push({ geo: boss, mat: mats.steelEdge });
      }
    } else if (cls === 'archer') {
      buildPauldron(ctx, items, side, {
        body: mats.leatherGreen, trim: mats.leatherDark, strap: mats.leatherDark, ridge: 0.004, capR: 0.078, edgeR: 0.0045,
        lames: [
          { y0: -0.014, y1: 0.060, r: 0.082, psiDeg: 112 },
          { y0: 0.050, y1: 0.124, r: 0.080, psiDeg: 104 },
        ],
      });
      // 견갑 위 깃털 장식 2개
      {
        const S = side === 'L' ? ctx.anchors.armL.s : ctx.anchors.armR.s;
        const topSign = side === 'L' ? 1 : -1;
        for (let k = 0; k < 2; k++) {
          const b = new THREE.Vector3(-topSign * 0.080, 0.035, side === 'L' ? -0.012 - k * 0.018 : 0.012 + k * 0.018);
          const tip = new THREE.Vector3(-topSign * 0.135, -0.03 - k * 0.012, b.z - 0.02);
          const mid = b.clone().lerp(tip, 0.5).add(new THREE.Vector3(-topSign * 0.02, 0.02, 0));
          const curve = new THREE.CatmullRomCurve3([b, mid, tip]);
          const fn = (u, v) => {
            const P = curve.getPoint(v), Tn = curve.getTangent(v);
            const side2 = new THREE.Vector3().crossVectors(Tn, new THREE.Vector3(0, 0, 1)).normalize();
            const w = 0.017 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.12));
            return P.clone().addScaledVector(side2, (u - 0.5) * 2 * w);
          };
          const fg = G.gridGeo(2, 8, fn, null, { flip: false });
          applyArm(fg, side, S);
          items.push({ geo: fg, mat: mats.clothLinen });
        }
      }
    } else {
      buildPauldron(ctx, items, side, {
        body: mats.clothIndigo, trim: mats.runeGold, strap: mats.leatherDark, ridge: 0.003, capR: 0.092, edgeR: 0.0038,
        lames: [
          { y0: -0.016, y1: 0.090, r: 0.098, psiDeg: 128 },
          { y0: 0.075, y1: 0.175, r: 0.094, psiDeg: 120 },
        ],
      });
      // 견갑 룬석판
      {
        const S = side === 'L' ? ctx.anchors.armL.s : ctx.anchors.armR.s;
        const topSign = side === 'L' ? 1 : -1;
        const plate = G.shellGeo(6, 4, (a, b) => [-topSign * (0.098 + 0.006 * Math.sin(b * Math.PI)), 0.02 + (b - 0.5) * 0.075, (a - 0.5) * 0.085], 0.005, { center: [0, 0.02, 0] });
        applyArm(plate, side, S);
        items.push({ geo: plate, mat: mats.silver });
        const pos = new THREE.Vector3(-topSign * 0.104, 0.02, 0).applyMatrix4(armMatrix(side, S));
        const gem = G.sphere(0.012, 10, 8); G.trs(gem, [pos.x, pos.y, pos.z], null, [0.5, 1, 0.75]);
        items.push({ geo: gem, mat: mats.gem });
        const ring = G.torus(0.016, 0.0036, 5, 14); G.trs(ring, [pos.x, pos.y, pos.z], [0, 0, side === 'L' ? Math.PI / 2 : -Math.PI / 2]);
        items.push({ geo: ring, mat: mats.runeGold });
      }
    }
    return block(ctx, items, side === 'L' ? 'DEF-upper_armL' : 'DEF-upper_armR');
  }

  /* ═══════════════════════════ 팔목/건틀릿 ═══════════════════════════ */
  function buildGauntlet(ctx, side) {
    const cls = ctx.cls;
    const itemsArm = [], itemsHand = [];
    if (cls === 'warrior') {
      buildArmTube(ctx, itemsArm, side, mats.steel, 0.066, 0.050, -0.020, 0.275, { trim: mats.brass, rivets: true, bulge: 0.04 });
      // 팔꿈치 코프(돔)
      {
        const E = side === 'L' ? ctx.anchors.armL.e : ctx.anchors.armR.e;
        const elbow = G.sphere(1, 16, 12);
        G.trs(elbow, [E[0], E[1] + 0.004, E[2] - 0.040], null, [0.058, 0.062, 0.052]);
        itemsArm.push({ geo: elbow, mat: mats.steel });
        const rim = G.torus(0.052, 0.0055, 6, 18); G.trs(rim, [E[0], E[1] + 0.004, E[2] - 0.004], [Math.PI / 2, 0, 0], [1.0, 0.86, 1]);
        itemsArm.push({ geo: rim, mat: mats.brass });
        // 팔꿈치 날개
        for (const s of [-1, 1]) {
          const wing = G.sphere(1, 10, 8); G.trs(wing, [E[0], E[1] - 0.012, E[2] + s * 0.036], null, [0.036, 0.040, 0.020]);
          itemsArm.push({ geo: wing, mat: mats.steel });
        }
      }
      // 손목 가죽 커프 + 손등 판금
      buildArmTube(ctx, itemsArm, side, mats.leatherDark, 0.050, 0.046, 0.262, 0.335, { trim: mats.brass });
      buildHandPlate(ctx, itemsHand, side, mats.steel, mats.brass);
      // 손가락 마디 가드 1개 (짧은 판)
      {
        const s = side === 'L' ? 1 : -1;
        const A = side === 'L' ? ctx.anchors.armL : ctx.anchors.armR;
        const knuckle = G.box(0.030, 0.012, 0.085); G.trs(knuckle, [A.w[0] + s * 0.005, A.e[1] + 0.036, A.e[2] - 0.036]);
        itemsHand.push({ geo: knuckle, mat: mats.steel });
      }
    } else if (cls === 'archer') {
      buildArmTube(ctx, itemsArm, side, mats.leatherGreen, 0.056, 0.045, 0.005, 0.268, { trim: mats.leatherDark, rivets: true });
      // 가죽 끈 교차 랩핑
      {
        const E = side === 'L' ? ctx.anchors.armL.e : ctx.anchors.armR.e;
        for (let k = 0; k < 2; k++) {
          const pts = [];
          for (let i = 0; i <= 14; i++) {
            const a = i / 14 * Math.PI * 2 * 1.0;
            const yy = 0.05 + k * 0.10 + i / 14 * 0.09;
            const rr = G.lerp(0.056, 0.045, (yy - 0.005) / 0.263) + 0.004;
            pts.push(V(THREE, rr * Math.sin(a * (k ? -1 : 1)), yy, rr * 1.02 * Math.cos(a * (k ? -1 : 1))));
          }
          const tg = G.tube(pts, 0.0034, 26, 4); applyArm(tg, side, E);
          itemsArm.push({ geo: tg, mat: mats.leatherDark });
        }
      }
      buildHandPlate(ctx, itemsHand, side, mats.leatherGreen, mats.leatherDark);
    } else {
      buildArmTube(ctx, itemsArm, side, mats.clothIndigo, 0.060, 0.050, 0.000, 0.24, { trim: mats.runeGold, bulge: 0.03 });
      {
        const E = side === 'L' ? ctx.anchors.armL.e : ctx.anchors.armR.e;
        const ring = G.torus(0.056, 0.0062, 6, 20); G.trs(ring, [E[0], E[1], E[2]], [0, 0, Math.PI / 2]);
        itemsArm.push({ geo: ring, mat: mats.runeGold });
        buildArmTube(ctx, itemsArm, side, mats.leatherDark, 0.050, 0.047, 0.235, 0.33, { trim: mats.silver });
      }
      buildHandPlate(ctx, itemsHand, side, mats.leatherDark, mats.runeGold);
    }
    return [
      { bone: side === 'L' ? 'DEF-forearmL' : 'DEF-forearmR', group: packItems(ctx, itemsArm) },
      { bone: side === 'L' ? 'DEF-handL' : 'DEF-handR', group: packItems(ctx, itemsHand) },
    ];
  }

  /* ═══════════════════════════ 허리띠 ═══════════════════════════ */
  function buildBelt(ctx) {
    const cls = ctx.cls;
    const items = [];
    const Y = 1.035;
    const beltFn = (u, v) => {
      const a = u * Math.PI * 2;
      const y = Y + (v - 0.5) * 0.062;
      const rx = 0.153, rz = 0.117;
      const s = Math.sin(a), c = Math.cos(a), e = 0.86;
      return [rx * Math.sign(s) * Math.pow(Math.abs(s), e), y, 0.004 + rz * Math.sign(c) * Math.pow(Math.abs(c), e)];
    };
    if (cls === 'warrior') {
      items.push({ geo: G.shellGeo(36, 3, beltFn, 0.014, { center: [0, Y, 0.004], uvFn: (a, b) => [a * 5, b] }), mat: mats.leatherDark });
      // 버클
      const bk = G.box(0.068, 0.068, 0.018); G.trs(bk, [0, Y, 0.132]);
      items.push({ geo: bk, mat: mats.brass });
      const bkIn = G.box(0.042, 0.042, 0.022); G.trs(bkIn, [0, Y, 0.134]);
      items.push({ geo: bkIn, mat: mats.steel });
      // 스터드
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2; if (Math.abs(a - 0) < 0.4 || Math.abs(a - Math.PI * 2) < 0.4) continue;
        const p = beltFn(i / 10, 0.5);
        const rg = G.sphere(0.0052, 8, 6); G.trs(rg, [p[0] * 1.07, p[1], p[2] * 1.07], null, [1, 1, 0.7]);
        items.push({ geo: rg, mat: mats.brass });
      }
      // 텃세트(허벅지 위 판금) 좌우
      for (const s of [-1, 1]) {
        const fn = (u, v) => {
          const theta = s * (26 + u * 44) * D;
          const y = G.lerp(1.01, 0.845 - 0.02 * Math.sin(u * Math.PI), v);
          const rx = G.lerp(0.168, 0.186, v), rz = G.lerp(0.136, 0.156, v);
          return [rx * Math.sin(theta), y, 0.002 + rz * Math.cos(theta)];
        };
        items.push({ geo: G.shellGeo(10, 9, fn, 0.0062, { center: [0, 0.93, 0], uvFn: (a, b) => [a, b * 1.2] }), mat: mats.steel });
        const pts = [];
        for (let i = 0; i <= 10; i++) { const p = fn(i / 10, 1); pts.push(V(THREE, p[0] * 1.02, p[1], p[2] * 1.02)); }
        items.push({ geo: G.tube(pts, 0.0048, 16, 5), mat: mats.brass });
        // 텃세트 리벳
        for (const uu of [0.15, 0.5, 0.85]) {
          const p = fn(uu, 0.84); const rg = G.sphere(0.0045, 8, 6); G.trs(rg, [p[0] * 1.04, p[1], p[2] * 1.04], null, [1, 1, 0.7]);
          items.push({ geo: rg, mat: mats.brass });
        }
      }
      // 가죽 주머니 (오른쪽 옆)
      const pouch = G.box(0.075, 0.085, 0.045); G.trs(pouch, [-0.155, 0.965, 0.01], [0, 0.1, 0.06]);
      items.push({ geo: pouch, mat: mats.leather });
      const flap = G.box(0.08, 0.032, 0.05); G.trs(flap, [-0.158, 0.99, 0.014], [0, 0.1, 0.06]);
      items.push({ geo: flap, mat: mats.leatherDark });
    } else if (cls === 'archer') {
      items.push({ geo: G.shellGeo(36, 3, beltFn, 0.013, { center: [0, Y, 0.004], uvFn: (a, b) => [a * 5, b] }), mat: mats.leather });
      const bk = G.box(0.052, 0.058, 0.016); G.trs(bk, [0, Y, 0.131]);
      items.push({ geo: bk, mat: mats.brass });
      // 주머니 2개 (앞 좌/우)
      for (const s of [-1, 1]) {
        const pouch = G.box(0.07, 0.08, 0.042); G.trs(pouch, [s * 0.095, 0.975, 0.095], [0.12, s * -0.35, 0]);
        items.push({ geo: pouch, mat: mats.leatherDark });
        const flap = G.box(0.074, 0.03, 0.048); G.trs(flap, [s * 0.095, 0.998, 0.099], [0.12, s * -0.35, 0]);
        items.push({ geo: flap, mat: mats.leatherGreen });
        const stud = G.sphere(0.006, 8, 6); G.trs(stud, [s * 0.092, 0.985, 0.122]);
        items.push({ geo: stud, mat: mats.brass });
      }
      // 등 왼쪽 화살통 (가죽 원통 + 화살 5대)
      {
        const q0 = V(THREE, 0.12, 0.84, -0.10), q1 = V(THREE, 0.20, 1.18, -0.185);
        const dir = q1.clone().sub(q0).normalize();
        const pts = [q0, q0.clone().lerp(q1, 0.35), q0.clone().lerp(q1, 0.7), q1];
        items.push({ geo: G.tube(pts, (t) => 0.042 - 0.005 * t, 14, 10, { tileU: 1.5, tileV: 2 }), mat: mats.leatherDark });
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * Math.PI * 2;
          const off = new THREE.Vector3(Math.cos(a) * 0.018, 0, Math.sin(a) * 0.018);
          const top = q1.clone().add(off);
          const arrow = [top.clone().addScaledVector(dir, -0.12), top.clone().addScaledVector(dir, 0.03), top.clone().addScaledVector(dir, 0.115)];
          items.push({ geo: G.tube(arrow, 0.0026, 6, 4), mat: mats.wood });
          // 깃털
          const f0 = top.clone().addScaledVector(dir, 0.07), f1 = top.clone().addScaledVector(dir, 0.125);
          const fp0 = f0.clone().add(new THREE.Vector3(0.011, 0, 0.006)), fp1 = f1.clone().add(new THREE.Vector3(0.011, 0, 0.006));
          items.push({ geo: G.tube([f0, fp0, fp1, f1], 0.0075, 5, 4), mat: i % 2 ? mats.clothCrimson : mats.clothLinen });
        }
        // 화살통 띠
        const strap = G.torus(0.045, 0.005, 6, 18); G.trs(strap, [0.165, 1.03, -0.145], [0.25, 0, -0.35]);
        items.push({ geo: strap, mat: mats.brass });
      }
    } else {
      // 마법사 — 린넨 사시 + 가죽 벨트 + 허공에 매단 마법서·약병
      items.push({ geo: G.shellGeo(36, 3, beltFn, 0.013, { center: [0, Y, 0.004], uvFn: (a, b) => [a * 5, b] }), mat: mats.leatherDark });
      const sashFn = (u, v) => beltFn(u, v + 0.02);
      items.push({ geo: G.shellGeo(36, 3, (u, v) => { const p = beltFn(u, 0.5); return [p[0] * 1.05, Y - 0.02 + (v - 0.5) * 0.10 + 0.025 * Math.sin(u * 6.28), p[2] * 1.05 + 0.004]; }, 0.012, { center: [0, Y - 0.02, 0.004], uvFn: (a, b) => [a * 6, b * 1.2] }), mat: mats.clothLinen });
      // 벨트 버클
      const bk = G.cyl(0.034, 0.034, 0.014, 16); G.trs(bk, [0, Y, 0.134], [Math.PI / 2, 0, 0]);
      items.push({ geo: bk, mat: mats.silver });
      const gem = G.sphere(0.012, 10, 8); G.trs(gem, [0, Y, 0.144], null, [1, 1, 0.5]);
      items.push({ geo: gem, mat: mats.gem });
      // 매달린 마법서 (오른쪽 힙)
      {
        const book = G.box(0.105, 0.145, 0.036); G.trs(book, [-0.155, 0.90, 0.045], [0.08, 0.45, 0.05]);
        items.push({ geo: book, mat: mats.leatherDark });
        const pages = G.box(0.094, 0.132, 0.040); G.trs(pages, [-0.152, 0.897, 0.044], [0.08, 0.45, 0.05]);
        items.push({ geo: pages, mat: mats.clothLinen });
        for (const [dx, dy] of [[-0.04, 0.06], [0.04, 0.06], [-0.04, -0.06], [0.04, -0.06]]) {
          const corner = G.box(0.022, 0.022, 0.042); G.trs(corner, [-0.155 + dx, 0.90 + dy, 0.047], [0.08, 0.45, 0.05]);
          items.push({ geo: corner, mat: mats.runeGold });
        }
        const sym = G.torus(0.024, 0.004, 5, 18); G.trs(sym, [-0.152, 0.905, 0.066], [0.08, 0.45, 0.05]);
        items.push({ geo: sym, mat: mats.runeGold });
        const chain = G.tube([V(THREE, -0.13, 1.01, 0.03), V(THREE, -0.145, 0.97, 0.04), V(THREE, -0.152, 0.95, 0.044)], 0.0034, 6, 4);
        items.push({ geo: chain, mat: mats.silver });
      }
      // 약병 2개 (왼쪽 힙)
      for (let i = 0; i < 2; i++) {
        const bottle = G.lathe([[0.0, 0], [0.017, 0.004], [0.02, 0.03], [0.012, 0.055], [0.008, 0.07], [0.01, 0.078]], 12);
        G.trs(bottle, [0.15 - i * 0.035, 0.94, 0.065], [0, 0, 0]);
        items.push({ geo: bottle, mat: i === 0 ? mats.orb : mats.gem });
        const cork = G.cyl(0.008, 0.009, 0.016, 8); G.trs(cork, [0.15 - i * 0.035, 1.022, 0.065]);
        items.push({ geo: cork, mat: mats.wood });
      }
    }
    return block(ctx, items, 'DEF-hips');
  }

  /* ═══════════════════════════ 각반 (greaveL/R) ═══════════════════════════ */
  function buildGreave(ctx, side) {
    const cls = ctx.cls;
    const s = side === 'L' ? 1 : -1;
    const Lg = side === 'L' ? ctx.anchors.legL : ctx.anchors.legR;
    const itemsThigh = [], itemsShin = [], itemsFoot = [];
    const cx = s * 0.092;
    const otherMat = cls === 'warrior' ? mats.steel : (cls === 'archer' ? mats.leatherGreen : mats.clothIndigo);
    const trimMat = cls === 'warrior' ? mats.brass : (cls === 'warrior' ? mats.brass : (cls === 'archer' ? mats.leatherDark : mats.runeGold));
    const thighH = cls === 'warrior' ? 0.006 : 0.008, shinH = cls === 'warrior' ? 0.006 : 0.008;

    // 허벅지 (DEF-thigh)
    if (cls === 'warrior') {
      // 큐이스(허벅지 판금)
      const fn = (u, v) => {
        const theta = (u - 0.5) * 2 * 106 * D;
        const y = G.lerp(0.937, 0.630, v);
        const rx = G.lerp(0.089, 0.074, v), rz = G.lerp(0.101, 0.083, v);
        const ridge = 0.006 * Math.exp(-Math.pow(theta / 0.16, 2));
        return [cx + (rx + ridge) * Math.sin(theta), y, 0.006 + (rz + ridge) * Math.cos(theta)];
      };
      itemsThigh.push({ geo: G.shellGeo(22, 10, fn, thighH, { center: [cx, 0.78, 0.006], uvFn: (a, b) => [a * 2, b * 1.6] }), mat: mats.steel });
      for (const vv of [0.04, 0.97]) {
        const pts = [];
        for (let i = 0; i <= 20; i++) { const p = fn(i / 20, vv); pts.push(V(THREE, p[0] * 1.0 + (p[0] - cx) * 0.02, p[1], p[2] * 1.02)); }
        itemsThigh.push({ geo: G.tube(pts, 0.005, 26, 5), mat: mats.brass });
      }
      for (let i = 0; i < 4; i++) {
        const p = fn(0.16 + i * 0.22, 0.86); const rg = G.sphere(0.0045, 8, 6); G.trs(rg, [p[0] + (p[0] - cx) * 0.03, p[1], p[2] * 1.03], null, [1, 1, 0.7]);
        itemsThigh.push({ geo: rg, mat: mats.brass });
      }
      // 가죽 스트랩 2겹 (뒤로 감김)
      for (const yy of [0.86, 0.70]) {
        const t = (0.937 - yy) / 0.307;
        const rx = G.lerp(0.089, 0.074, t) + 0.008, rz = G.lerp(0.101, 0.083, t) + 0.008;
        const pts = [];
        for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2; pts.push(V(THREE, cx + rx * Math.sin(a), yy, 0.006 + rz * Math.cos(a))); }
        itemsThigh.push({ geo: G.tube(pts, 0.0075, 24, 5, { closed: true }), mat: mats.leatherDark });
      }
    } else if (cls === 'archer') {
      // 가죽 허벅지 가드 + 스트랩
      const fn = (u, v) => {
        const theta = (u - 0.5) * 2 * 70 * D + s * 12 * D;
        const y = G.lerp(0.925, 0.70, v);
        const rx = G.lerp(0.089, 0.078, v), rz = G.lerp(0.101, 0.088, v);
        return [cx + rx * Math.sin(theta), y, 0.006 + rz * Math.cos(theta)];
      };
      itemsThigh.push({ geo: G.shellGeo(12, 7, fn, 0.007, { center: [cx, 0.80, 0.006], uvFn: (a, b) => [a * 1.5, b * 1.5] }), mat: mats.leatherGreen });
      for (const yy of [0.90, 0.72]) {
        const t = (0.932 - yy) / 0.40;
        const rx = G.lerp(0.085, 0.070, t) + 0.009, rz = G.lerp(0.097, 0.079, t) + 0.009;
        const pts = [];
        for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2; pts.push(V(THREE, cx + rx * Math.sin(a), yy, 0.004 + rz * Math.cos(a))); }
        itemsThigh.push({ geo: G.tube(pts, 0.0075, 24, 5, { closed: true }), mat: mats.leatherDark });
      }
    } else {
      // 천 랩 + 얇은 가죽 스트랩
      const fn = (u, v) => {
        const theta = u * Math.PI * 2;
        const y = G.lerp(0.93, 0.56, v);
        const rx = G.lerp(0.091, 0.074, v) + 0.004, rz = G.lerp(0.103, 0.086, v) + 0.004;
        return [cx + rx * Math.sin(theta), y + 0.008 * Math.sin(theta * 4 + v * 12), 0.006 + rz * Math.cos(theta)];
      };
      itemsThigh.push({ geo: G.shellGeo(24, 8, fn, 0.006, { center: [cx, 0.75, 0.006], uvFn: (a, b) => [a * 3, b * 2] }), mat: mats.clothIndigo });
      for (const yy of [0.88, 0.72]) {
        const t = (0.932 - yy) / 0.40;
        const rx = G.lerp(0.085, 0.070, t) + 0.011, rz = G.lerp(0.097, 0.079, t) + 0.011;
        const pts = [];
        for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2; pts.push(V(THREE, cx + rx * Math.sin(a), yy, 0.004 + rz * Math.cos(a))); }
        itemsThigh.push({ geo: G.tube(pts, 0.0058, 24, 5, { closed: true }), mat: mats.leatherDark });
      }
    }

    // 정강이 (DEF-shin)
    if (cls === 'warrior') {
      // 폴레인(무릎 코프)
      const knee = G.sphere(1, 16, 12); G.trs(knee, [cx, Lg.k[1] - 0.002, 0.045], null, [0.062, 0.068, 0.055]);
      itemsShin.push({ geo: knee, mat: mats.steel });
      const kr = G.torus(0.056, 0.0055, 6, 18); G.trs(kr, [cx, Lg.k[1] - 0.002, 0.012], [Math.PI / 2, 0, 0], [0.98, 0.9, 1]);
      itemsShin.push({ geo: kr, mat: mats.brass });
      for (const sd of [-1, 1]) {
        const wing = G.sphere(1, 10, 8); G.trs(wing, [cx + sd * 0.052, Lg.k[1] - 0.004, 0.005], null, [0.018, 0.042, 0.040]);
        itemsShin.push({ geo: wing, mat: mats.steel });
      }
      // 그리브(정강이 판금)
      const fn = (u, v) => {
        const theta = (u - 0.5) * 2 * 108 * D;
        const y = G.lerp(0.522, 0.118, v);
        const rx = G.lerp(0.070, 0.052, v), rz = G.lerp(0.082, 0.062, v);
        const cz = G.lerp(-0.010, -0.026, v);
        const ridge = 0.006 * Math.exp(-Math.pow(theta / 0.14, 2));
        return [cx + (rx + ridge) * Math.sin(theta), y, cz + (rz + ridge) * Math.cos(theta)];
      };
      itemsShin.push({ geo: G.shellGeo(22, 12, fn, shinH, { center: [cx, 0.32, -0.02], uvFn: (a, b) => [a * 2, b * 2] }), mat: mats.steel });
      for (const vv of [0.03, 0.97]) {
        const pts = [];
        for (let i = 0; i <= 20; i++) { const p = fn(i / 20, vv); pts.push(V(THREE, p[0] + (p[0] - cx) * 0.02, p[1], p[2] * 1.02)); }
        itemsShin.push({ geo: G.tube(pts, 0.005, 26, 5), mat: mats.brass });
      }
      for (const yy of [0.46, 0.30]) {
        const t = (0.522 - yy) / 0.404;
        const rx = G.lerp(0.070, 0.052, t) + 0.008, rz = G.lerp(0.082, 0.062, t) + 0.008;
        const pts = [];
        for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2; pts.push(V(THREE, cx + rx * Math.sin(a), yy, G.lerp(-0.010, -0.026, t) + rz * Math.cos(a))); }
        itemsShin.push({ geo: G.tube(pts, 0.0075, 24, 5, { closed: true }), mat: mats.leatherDark });
      }
      // 사바톤(철갑 부츠) — 발등 3겹 라메 + 토캡 + 가죽 몸통 + 밑창
      const footFn = (u, v, extra) => {
        const xw = 0.056 * (1 - 0.28 * Math.pow(v, 1.6));
        const x = cx + (u - 0.5) * 2 * xw;
        const z = -0.098 + v * 0.295;
        const yTop = 0.108 - 0.060 * Math.pow(v, 0.9) - 0.005 * Math.sin(v * Math.PI);
        const y = yTop - 0.026 * Math.pow((u - 0.5) * 2, 2) * (0.45 + 0.55 * v) + (extra || 0);
        return [x, y, z];
      };
      itemsFoot.push({ geo: G.shellGeo(12, 16, (u, v) => footFn(u, v, 0), 0.008, { centerFn: (u, v) => [cx, 0.0, -0.098 + v * 0.295], uvFn: (a, b) => [a, b * 2] }), mat: mats.leatherDark });
      for (let k = 0; k < 3; k++) {
        const v0 = 0.34 + k * 0.20, v1 = v0 + 0.23;
        const lame = G.shellGeo(12, 3, (u, v) => footFn(u, G.lerp(v0, v1, v), 0.006 + 0.004 * (1 - v)), 0.0055, { centerFn: (u, v) => [cx, 0.0, -0.098 + G.lerp(v0, v1, v) * 0.295], uvFn: (a, b) => [a, b] });
        itemsFoot.push({ geo: lame, mat: mats.steel });
        const pts = [];
        for (let i = 0; i <= 8; i++) { const p = footFn(i / 8, v1, 0.008); pts.push(V(THREE, p[0], p[1], p[2])); }
        itemsFoot.push({ geo: G.tube(pts, 0.0036, 12, 4), mat: mats.brass });
      }
      const sole = G.box(0.112, 0.026, 0.30); G.trs(sole, [cx, 0.014, 0.048]);
      itemsFoot.push({ geo: sole, mat: mats.leatherDark });
      // 발목 커프
      const ankle = G.torus(0.055, 0.009, 6, 18); G.trs(ankle, [cx, 0.108, -0.005], [Math.PI / 2, 0, 0]);
      itemsFoot.push({ geo: ankle, mat: mats.brass });
    } else if (cls === 'archer') {
      // 가죽 부츠 (정강이 통 + 접힌 커프 + 스트랩) + 가죽 무릎패드
      const rings = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const y = G.lerp(0.545, 0.112, t);
        const r = G.lerp(0.074, 0.058, t) + 0.010 * Math.sin(t * Math.PI);
        rings.push({ y, rx: r, rz: r * 1.18, cx, cz: G.lerp(-0.010, -0.026, t), p: 2.15 });
      }
      itemsShin.push({ geo: G.loftY(rings, 20, { tileU: 2, tileV: 2 }), mat: mats.leatherGreen });
      // 접힌 커프
      itemsShin.push({ geo: G.loftY([
        { y: 0.560, rx: 0.086, rz: 0.094, cx, cz: -0.012 }, { y: 0.535, rx: 0.092, rz: 0.100, cx, cz: -0.012 }, { y: 0.505, rx: 0.084, rz: 0.094, cx, cz: -0.012 },
      ], 20, { tileU: 2, tileV: 1 }), mat: mats.leatherDark });
      for (const yy of [0.40, 0.26]) {
        const t = (0.545 - yy) / 0.433;
        const r = G.lerp(0.074, 0.058, t) + 0.014;
        itemsShin.push({ geo: G.torus(r, 0.0062, 5, 20), mat: mats.leatherDark, geo2: null, x: cx, y: yy, z: G.lerp(-0.010, -0.026, t), tiltX: Math.PI / 2, zs: 1.18 });
      }
      const knee = G.sphere(1, 14, 10); G.trs(knee, [cx, Lg.k[1] + 0.002, 0.040], null, [0.056, 0.062, 0.045]);
      itemsShin.push({ geo: knee, mat: mats.leatherGreen });
      const kneeStrap = G.torus(0.058, 0.0065, 5, 18); G.trs(kneeStrap, [cx, Lg.k[1] + 0.002, -0.006], [Math.PI / 2, 0, 0], [0.95, 1.18, 1]);
      itemsShin.push({ geo: kneeStrap, mat: mats.leatherDark });
      // 가죽 부츠 발 부분
      const footFn = (u, v, extra) => {
        const xw = 0.052 * (1 - 0.25 * Math.pow(v, 1.6));
        const x = cx + (u - 0.5) * 2 * xw;
        const z = -0.098 + v * 0.29;
        const yTop = 0.102 - 0.055 * Math.pow(v, 0.9) - 0.004 * Math.sin(v * Math.PI);
        return [x, yTop - 0.024 * Math.pow((u - 0.5) * 2, 2) * (0.45 + 0.55 * v) + (extra || 0), z];
      };
      itemsFoot.push({ geo: G.shellGeo(12, 14, (u, v) => footFn(u, v, 0), 0.009, { centerFn: (u, v) => [cx, 0.0, -0.098 + v * 0.29], uvFn: (a, b) => [a, b * 2] }), mat: mats.leatherGreen });
      const sole = G.box(0.106, 0.026, 0.295); G.trs(sole, [cx, 0.014, 0.046]);
      itemsFoot.push({ geo: sole, mat: mats.leatherDark });
      const cuff = G.torus(0.058, 0.008, 5, 18); G.trs(cuff, [cx, 0.106, -0.004], [Math.PI / 2, 0, 0], [0.95, 1.15, 1]);
      itemsFoot.push({ geo: cuff, mat: mats.leatherDark });
    } else {
      // 마법사 — 천 각반 + 가죽 부츠 + 무릎 은장식
      const fn = (u, v) => {
        const theta = u * Math.PI * 2;
        const y = G.lerp(0.535, 0.16, v);
        const rx = G.lerp(0.074, 0.056, v) + 0.006 + 0.004 * Math.sin(theta * 5 + v * 14), rz = G.lerp(0.084, 0.064, v) * 1.12 + 0.006;
        return [cx + rx * Math.sin(theta), y, G.lerp(-0.010, -0.024, v) + rz * Math.cos(theta)];
      };
      itemsShin.push({ geo: G.shellGeo(24, 10, fn, 0.006, { center: [cx, 0.32, -0.02], uvFn: (a, b) => [a * 3, b * 2.4] }), mat: mats.clothIndigo });
      for (const vv of [0.05, 0.95]) {
        const pts = [];
        for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2; const p = fn(i / 20, vv); pts.push(V(THREE, p[0], p[1], p[2])); }
        itemsShin.push({ geo: G.tube(pts, 0.0042, 24, 5, { closed: true }), mat: mats.runeGold });
      }
      // 부츠 (하단 밴드)
      itemsShin.push({ geo: G.loftY([
        { y: 0.20, rx: 0.070, rz: 0.088, cx, cz: -0.020 }, { y: 0.14, rx: 0.066, rz: 0.084, cx, cz: -0.024 }, { y: 0.10, rx: 0.062, rz: 0.080, cx, cz: -0.028 },
      ], 18, { tileU: 2, tileV: 1 }), mat: mats.leatherDark });
      const knee = G.sphere(1, 14, 10); G.trs(knee, [cx, Lg.k[1], 0.044], null, [0.052, 0.058, 0.040]);
      itemsShin.push({ geo: knee, mat: mats.leatherDark });
      const kd = G.torus(0.030, 0.005, 5, 14); G.trs(kd, [cx, Lg.k[1], 0.082]);
      itemsShin.push({ geo: kd, mat: mats.silver });
      const kdGem = G.sphere(0.010, 8, 6); G.trs(kdGem, [cx, Lg.k[1], 0.084], null, [1, 1, 0.5]);
      itemsShin.push({ geo: kdGem, mat: mats.gem });
      const footFn = (u, v, extra) => {
        const xw = 0.050 * (1 - 0.25 * Math.pow(v, 1.6));
        const x = cx + (u - 0.5) * 2 * xw;
        const z = -0.098 + v * 0.285;
        const yTop = 0.100 - 0.054 * Math.pow(v, 0.9) - 0.004 * Math.sin(v * Math.PI);
        return [x, yTop - 0.022 * Math.pow((u - 0.5) * 2, 2) * (0.45 + 0.55 * v) + (extra || 0), z];
      };
      itemsFoot.push({ geo: G.shellGeo(12, 14, (u, v) => footFn(u, v, 0), 0.009, { centerFn: (u, v) => [cx, 0.0, -0.098 + v * 0.285], uvFn: (a, b) => [a, b * 2] }), mat: mats.leatherDark });
      const toeCap = G.shellGeo(12, 3, (u, v) => footFn(u, 0.72 + v * 0.28, 0.005), 0.005, { centerFn: (u, v) => [cx, 0.0, -0.098 + (0.72 + v * 0.28) * 0.285], uvFn: (a, b) => [a, b] });
      itemsFoot.push({ geo: toeCap, mat: mats.silver });
      const sole = G.box(0.102, 0.026, 0.29); G.trs(sole, [cx, 0.014, 0.044]);
      itemsFoot.push({ geo: sole, mat: mats.leatherDark });
    }
    // 토러스 보정(archer strap) — geo2 가 있는 항목 처리
    const fixTorus = (list) => {
      for (const it of list) {
        if (it && it.geo2 !== undefined) {
          G.trs(it.geo, [it.x, it.y, it.z], [it.tiltX, 0, 0], [1, it.zs || 1, 1]);
          delete it.geo2; delete it.x; delete it.y; delete it.z; delete it.tiltX; delete it.zs;
        }
      }
    };
    fixTorus(itemsShin);
    return [
      { bone: side === 'L' ? 'DEF-thighL' : 'DEF-thighR', group: packItems(ctx, itemsThigh) },
      { bone: side === 'L' ? 'DEF-shinL' : 'DEF-shinR', group: packItems(ctx, itemsShin) },
      { bone: side === 'L' ? 'DEF-footL' : 'DEF-footR', group: packItems(ctx, itemsFoot) },
    ];
  }

  /* ═══════════════════════════ 망토/케이프 ═══════════════════════════ */
  function buildCape(ctx) {
    const cls = ctx.cls;
    const items = [];
    if (cls === 'warrior') {
      // 진홍 반(半) 망토 — 어깨에서 등 뒤로, 찢긴 밑단
      const fn = (u, v) => {
        const lon = Math.PI + (u - 0.5) * 2 * 118 * D;       // 등 뒤 중심
        const tear = 0.045 * Math.sin(u * 23 + 1) + 0.03 * Math.sin(u * 41);
        const yTop = 1.50 - 0.02 * Math.sin((u - 0.5) * Math.PI);
        const yBot = 0.80 + tear + 0.04 * Math.abs(u - 0.5) * 2;
        const y = G.lerp(yTop, yBot, v);
        const flare = Math.pow(v, 1.2);
        const rx = G.lerp(0.186, 0.262, flare) + 0.014 * Math.sin(u * 17 + v * 3) * v;
        const rz = G.lerp(0.134, 0.215, flare) + 0.018 * Math.sin(v * Math.PI) + 0.012 * Math.sin(u * 13 + 0.7) * v;
        return [rx * Math.sin(lon), y, 0.000 + rz * Math.cos(lon)];
      };
      items.push({ geo: G.shellGeo(34, 16, fn, 0.006, { center: [0, 1.15, 0], uvFn: (a, b) => [a * 4, b * 2.6] }), mat: mats.clothCrimson });
      // 어깨 맨틀 (짧은 견부 덮개)
      const mfn = (u, v) => {
        const lon = Math.PI + (u - 0.5) * 2 * 132 * D;
        const y = G.lerp(1.512, 1.40, v);
        const rx = G.lerp(0.182, 0.212, v), rz = G.lerp(0.130, 0.160, v);
        return [rx * Math.sin(lon), y, rz * Math.cos(lon)];
      };
      items.push({ geo: G.shellGeo(26, 5, mfn, 0.008, { center: [0, 1.46, 0], uvFn: (a, b) => [a * 4, b] }), mat: mats.clothCrimson });
      // 브래스 망토 걸이 (앞 가슴 고리)
      for (const s of [-1, 1]) {
        const clasp = G.cyl(0.026, 0.028, 0.012, 14); G.trs(clasp, [s * 0.115, 1.475, 0.108], [Math.PI / 2, 0, s * -0.25]);
        items.push({ geo: clasp, mat: mats.brass });
        const strapPts = [V(THREE, s * 0.115, 1.478, 0.100), V(THREE, s * 0.15, 1.50, 0.04), V(THREE, s * 0.155, 1.50, -0.05), V(THREE, s * 0.14, 1.47, -0.12)];
        items.push({ geo: G.tube(strapPts, 0.011, 12, 5), mat: mats.leatherDark });
      }
    } else if (cls === 'archer') {
      // 짧은 초록 망토(어깨 망토) — 찢긴 밑단 + 접힌 후드 목덜미
      const fn = (u, v) => {
        const lon = Math.PI + (u - 0.5) * 2 * 128 * D;
        const tear = 0.035 * Math.sin(u * 27) + 0.02 * Math.sin(u * 47 + 2);
        const yTop = 1.505 - 0.018 * Math.sin((u - 0.5) * Math.PI);
        const yBot = 1.13 + tear + 0.05 * Math.abs(u - 0.5) * 2;
        const y = G.lerp(yTop, yBot, v);
        const rx = G.lerp(0.186, 0.232, v) + 0.012 * Math.sin(u * 15 + v * 2) * v;
        const rz = G.lerp(0.130, 0.182, v) + 0.014 * Math.sin(v * Math.PI);
        return [rx * Math.sin(lon), y, rz * Math.cos(lon)];
      };
      items.push({ geo: G.shellGeo(30, 12, fn, 0.006, { center: [0, 1.32, 0], uvFn: (a, b) => [a * 4, b * 2] }), mat: mats.clothGreen });
      // 목덜미 접힌 카울
      const rings = [
        { y: 1.505, rx: 0.150, rz: 0.118, cz: -0.012, p: 2.3 }, { y: 1.535, rx: 0.135, rz: 0.108, cz: -0.018, p: 2.3 },
        { y: 1.552, rx: 0.118, rz: 0.096, cz: -0.022, p: 2.3 }, { y: 1.535, rx: 0.100, rz: 0.082, cz: -0.026, p: 2.2 },
      ];
      items.push({ geo: G.loftY(rings, 24, { tileU: 4, tileV: 1.2 }), mat: mats.clothGreen });
      // 브래스 망토 고리
      for (const s of [-1, 1]) {
        const clasp = G.cyl(0.022, 0.024, 0.011, 14); G.trs(clasp, [s * 0.108, 1.478, 0.104], [Math.PI / 2, 0, s * -0.25]);
        items.push({ geo: clasp, mat: mats.brass });
      }
    } else {
      // 심야 롱 클로크 — 어깨~종아리, 앞트임, 은실 테두리 + 등 룬 문장
      const fn = (u, v) => {
        const lon = Math.PI + (u - 0.5) * 2 * 148 * D;
        const tear = 0.025 * Math.sin(u * 31 + 0.5) + 0.015 * Math.sin(u * 53);
        const yTop = 1.512 - 0.018 * Math.sin((u - 0.5) * Math.PI);
        const yBot = 0.30 + tear + 0.10 * Math.pow(Math.abs(u - 0.5) * 2, 1.6);
        const y = G.lerp(yTop, yBot, v);
        const flare = Math.pow(v, 1.05);
        const rx = G.lerp(0.188, 0.305, flare) + 0.024 * Math.sin(u * 15 + v * 3.5) * v;
        const rz = G.lerp(0.132, 0.225, flare) + 0.030 * Math.sin(v * Math.PI) + 0.020 * Math.sin(u * 11 + 0.7) * v;
        return [rx * Math.sin(lon), y, rz * Math.cos(lon)];
      };
      items.push({ geo: G.shellGeo(44, 20, fn, 0.006, { center: [0, 1.0, 0], uvFn: (a, b) => [a * 6, b * 3.2] }), mat: mats.clothIndigo });
      // 앞 여밈 테두리 (은실 트림)
      for (const uu of [0.01, 0.99]) {
        const pts = [];
        for (let i = 0; i <= 18; i++) { const p = fn(uu, i / 18); pts.push(V(THREE, p[0], p[1], p[2])); }
        items.push({ geo: G.tube(pts, 0.0052, 30, 5), mat: mats.silver });
      }
      // 어깨 맨틀 + 큰 깃
      const mfn = (u, v) => {
        const lon = Math.PI + (u - 0.5) * 2 * 140 * D;
        const y = G.lerp(1.52, 1.36, v) + 0.012 * Math.sin(u * 9) * v;
        const rx = G.lerp(0.185, 0.24, v), rz = G.lerp(0.132, 0.176, v);
        return [rx * Math.sin(lon), y, rz * Math.cos(lon)];
      };
      items.push({ geo: G.shellGeo(28, 6, mfn, 0.008, { center: [0, 1.45, 0], uvFn: (a, b) => [a * 5, b] }), mat: mats.clothIndigo });
      // 등 룬 문장 (원 + 삼각 룬)
      {
        const p0 = fn(0.5, 0.42);
        const ring = G.torus(0.062, 0.008, 6, 26); G.trs(ring, [p0[0], p0[1], p0[2] - 0.012], [0, 0, 0]);
        items.push({ geo: ring, mat: mats.runeGold });
        const ring2 = G.torus(0.034, 0.006, 6, 20); G.trs(ring2, [p0[0], p0[1], p0[2] - 0.016], [0, 0, 0]);
        items.push({ geo: ring2, mat: mats.silver });
        const gem = G.sphere(0.016, 10, 8); G.trs(gem, [p0[0], p0[1], p0[2] - 0.018], null, [1, 1, 0.5]);
        items.push({ geo: gem, mat: mats.gem });
      }
      // 브래스 망토 걸이 체인
      for (const s of [-1, 1]) {
        const clasp = G.cyl(0.028, 0.030, 0.012, 14); G.trs(clasp, [s * 0.122, 1.478, 0.108], [Math.PI / 2, 0, s * -0.25]);
        items.push({ geo: clasp, mat: mats.runeGold });
        items.push({ geo: G.tube([V(THREE, s * 0.10, 1.49, 0.112), V(THREE, s * 0.0, 1.44, 0.128), V(THREE, -s * 0.10, 1.49, 0.112)], 0.005, 18, 5), mat: mats.silver });
      }
    }
    return block(ctx, items, 'DEF-spine003');
  }

  /* ═══════════════════════════ 무기 (weaponR / offhandL) ═══════════════════════════ */
  function buildWeapon(ctx, which) {
    const cls = ctx.cls;
    const mats_ = mats;
    const R = ctx.anchors.armR, L = ctx.anchors.armL;
    const items = [];
    if (which === 'weaponR') {
      if (cls === 'warrior') {
        // 장검 — 날 + 크로스가드 + 가죽 그립 + 폼멜 (정면 +Z, 손 중심 기준)
        const rings = [
          { y: 0.095, rx: 0.036, rz: 0.0085, p: 1.35 }, { y: 0.20, rx: 0.034, rz: 0.0075, p: 1.35 }, { y: 0.62, rx: 0.030, rz: 0.0065, p: 1.35 },
          { y: 0.86, rx: 0.022, rz: 0.005, p: 1.35 }, { y: 0.99, rx: 0.009, rz: 0.003, p: 1.35 }, { y: 1.045, rx: 0.001, rz: 0.001, p: 1.35 },
        ];
        items.push({ geo: G.loftY(rings, 4, { rot: Math.PI / 4 }), mat: mats_.blade });
        // 풀러(혈조)
        const fuller = G.loftY([{ y: 0.14, rx: 0.006, rz: 0.0105, p: 1.2 }, { y: 0.58, rx: 0.005, rz: 0.009, p: 1.2 }, { y: 0.72, rx: 0.002, rz: 0.007, p: 1.2 }], 4, { rot: Math.PI / 4 });
        items.push({ geo: fuller, mat: mats_.steelPlain });
        // 크로스가드
        const guard = G.loftY([{ y: 0.092, rx: 0.145, rz: 0.013, p: 2.6 }, { y: 0.104, rx: 0.155, rz: 0.015, p: 2.6 }, { y: 0.116, rx: 0.135, rz: 0.012, p: 2.6 }], 8);
        // 가로로 눕힘: Y→X
        G.trs(guard, [0, 0, 0], [0, 0, Math.PI / 2]);
        guard.translate(0, 0, 0);
        // loftY 결과는 y축 기준이므로 회전 후 y 중심을 0.104로 이동
        const gpos = guard.attributes.position; for (let i = 0; i < gpos.count; i++) { gpos.setY(i, gpos.getY(i) + 0.104); }
        items.push({ geo: guard, mat: mats_.brass });
        for (const s of [-1, 1]) { const tip = G.sphere(0.020, 8, 6); G.trs(tip, [s * 0.152, 0.104, 0], null, [1, 0.8, 0.8]); items.push({ geo: tip, mat: mats_.brass }); }
        // 그립
        items.push({ geo: G.cyl(0.016, 0.017, 0.205, 12), mat: mats_.leatherDark, pre: [0, 0.0 - 0.01, 0] });
        const gripWrap = G.loftY([{ y: -0.105, rx: 0.018, rz: 0.018 }, { y: -0.02, rx: 0.0205, rz: 0.0205 }, { y: 0.06, rx: 0.0185, rz: 0.0185 }, { y: 0.092, rx: 0.020, rz: 0.020 }], 12);
        items.push({ geo: gripWrap, mat: mats_.leatherDark });
        for (const yy of [-0.06, 0.0, 0.05]) { const tr = G.torus(0.0195, 0.003, 5, 14); G.trs(tr, [0, yy, 0], [Math.PI / 2, 0, 0]); items.push({ geo: tr, mat: mats_.brass }); }
        // 폼멜
        items.push({ geo: G.lathe([[0.0, -0.155], [0.014, -0.150], [0.026, -0.132], [0.024, -0.115], [0.016, -0.105], [0.019, -0.096]], 14), mat: mats_.brass });
        // 전체를 오른 손 위치로
        for (const it of items) { if (it.pre) { G.trs(it.geo, it.pre); delete it.pre; } G.trs(it.geo, [R.hand[0], R.hand[1] + 0.006, R.hand[2]]); }
        return block(ctx, items, 'DEF-handR');
      }
      if (cls === 'archer') {
        // 리커브 활 — 세로(Y) +Z 로 휘는 림 + 그립 + 활시위
        const limbPts = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16, y = 0.065 + t * 0.70;
          const z = -0.012 + 0.075 * Math.sin(Math.min(1, t * 1.55) * Math.PI * 0.62) - 0.075 * Math.pow(Math.max(0, t - 0.62) / 0.38, 1.8) * 0.95;
          limbPts.push(V(THREE, 0, y, z));
        }
        const limbUp = G.tube(limbPts, (t) => 0.0125 - 0.008 * t, 26, 7, { tileV: 2, tileU: 1 });
        limbUp.scale(0.75, 1, 1);
        items.push({ geo: limbUp, mat: mats_.woodDark });
        const limbDn = limbUp.clone(); limbDn.scale(1, -1, 1); items.push({ geo: limbDn, mat: mats_.woodDark });
        // 그립 (가죽 감개 + 금장)
        items.push({ geo: G.cyl(0.0145, 0.0145, 0.14, 10), mat: mats_.leatherDark, pre: [0, 0, 0] });
        for (const yy of [-0.068, 0.068]) { const tr = G.torus(0.0155, 0.004, 5, 12); G.trs(tr, [0, yy, 0], [Math.PI / 2, 0, 0]); items.push({ geo: tr, mat: mats_.brass }); }
        // 활시위 (팁 사이 직선)
        const tipUpZ = limbPts[16].z, tipDnZ = limbPts[16].z;
        const tipUpY = limbPts[16].y;
        const strG = G.tube([V(THREE, 0, -tipUpY, tipDnZ), V(THREE, 0, 0, (tipUpZ + tipDnZ) * 0.5 - 0.005), V(THREE, 0, tipUpY, tipUpZ)], 0.0018, 8, 4);
        items.push({ geo: strG, mat: mats_.clothLinen });
        // 팁 장식
        for (const s of [-1, 1]) { const tip = G.sphere(0.011, 8, 6); G.trs(tip, [0, s * tipUpY, tipUpZ], null, [0.7, 1.2, 1]); items.push({ geo: tip, mat: mats_.brass }); }
        for (const it of items) { if (it.pre) { G.trs(it.geo, it.pre); delete it.pre; } G.trs(it.geo, [R.hand[0], R.hand[1] + 0.004, R.hand[2]]); }
        return block(ctx, items, 'DEF-handR');
      }
      // mage — 룬 보주 지팡이
      {
        const pts = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16, y = -0.68 + t * 1.70;
          pts.push(V(THREE, 0.012 * Math.sin(t * 7.3), y, 0.014 * Math.sin(t * 5.1 + 0.6)));
        }
        items.push({ geo: G.tube(pts, (t) => 0.0165 + 0.0045 * Math.sin(t * 22) * (1 - t) + 0.006 * G.smoothstep(0.85, 1, t), 44, 8, { tileV: 6, tileU: 1.2 }), mat: mats_.woodDark });
        // 금장 밴드
        for (const yy of [-0.55, 0.12, 0.62, 0.92]) {
          const t = (yy + 0.68) / 1.70;
          const tr = G.torus(0.019, 0.0052, 6, 14); G.trs(tr, [0.012 * Math.sin(t * 7.3), yy, 0.014 * Math.sin(t * 5.1 + 0.6)], [Math.PI / 2, 0, 0]);
          items.push({ geo: tr, mat: mats_.brass });
        }
        // 가죽 그립
        items.push({ geo: G.cyl(0.0195, 0.0195, 0.19, 10), mat: mats_.leatherDark, pre: [0, 0, 0] });
        // 보주 머리 (발톱 4개 + 보주 + 은 고리)
        const orbC = [0.0, 1.085, 0.02];
        for (let k = 0; k < 4; k++) {
          const a = k / 4 * Math.PI * 2 + 0.4;
          const base = V(THREE, 0.012 * Math.cos(a), 0.995, 0.014 * Math.sin(a) + 0.012);
          const mid = V(THREE, 0.058 * Math.cos(a), 1.075, 0.058 * Math.sin(a) + 0.02);
          const top = V(THREE, 0.020 * Math.cos(a + 0.8), 1.175, 0.020 * Math.sin(a + 0.8) + 0.02);
          items.push({ geo: G.tube([base, mid, top], (t) => 0.013 * (1 - 0.6 * t), 14, 6), mat: mats_.woodDark });
        }
        const orb = G.sphere(0.060, 24, 18); G.trs(orb, orbC, null, [1, 1, 1]);
        items.push({ geo: orb, mat: mats_.orb });
        const ring1 = G.torus(0.072, 0.007, 6, 22); G.trs(ring1, [orbC[0], orbC[1], orbC[2]], [0.5, 0, 0]);
        items.push({ geo: ring1, mat: mats_.silver });
        const ring2 = G.torus(0.068, 0.005, 6, 22); G.trs(ring2, [orbC[0], orbC[1], orbC[2]], [1.57, 0.6, 0]);
        items.push({ geo: ring2, mat: mats_.runeGold });
        for (const it of items) { if (it.pre) { G.trs(it.geo, it.pre); delete it.pre; } G.trs(it.geo, [R.hand[0], R.hand[1] + 0.006, R.hand[2]]); }
        return block(ctx, items, 'DEF-handR');
      }
    }
    // offhandL
    if (cls === 'warrior') {
      // 카이트 방패 — 왼 팔 바깥쪽에 착용
      const outline = [[-0.235, 0.265], [-0.12, 0.292], [0, 0.298], [0.12, 0.292], [0.235, 0.265], [0.252, 0.08], [0.228, -0.10], [0.16, -0.24], [0.065, -0.335], [0, -0.365], [-0.065, -0.335], [-0.16, -0.24], [-0.228, -0.10], [-0.252, 0.08]];
      const rim = G.extrude(outline, 0.030, { bevel: true, bevelSize: 0.006, bevelThickness: 0.006 });
      // 앞판: 조금 작은 붉은 천/칠 판
      const inner = outline.map(([x, y]) => [x * 0.86, y * 0.86]);
      const face = G.extrude(inner, 0.036, { bevel: false });
      items.push({ geo: rim, mat: mats_.steel });
      items.push({ geo: face, mat: mats_.clothCrimson });
      // 테두리 브래스 밴드(외곽 리벳)
      for (let i = 0; i < outline.length; i++) {
        const [x, y] = outline[i]; const rg = G.sphere(0.008, 8, 6); G.trs(rg, [x * 0.965, y * 0.965, 0.019]);
        items.push({ geo: rg, mat: mats_.brass });
      }
      // 중앙 보스 + 십자 강철 띠
      const boss = G.sphere(0.062, 16, 10); G.trs(boss, [0, 0.02, 0.022], null, [1, 1, 0.55]);
      items.push({ geo: boss, mat: mats_.brass });
      items.push({ geo: G.box(0.040, 0.60, 0.010), mat: mats_.steelEdge, pre: [0, -0.02, 0.022] });
      items.push({ geo: G.box(0.44, 0.040, 0.010), mat: mats_.steelEdge, pre: [0, 0.10, 0.022] });
      // 팔 걸이 가죽 (뒤쪽)
      for (const yy of [0.02, -0.14]) { const st = G.box(0.20, 0.035, 0.012); G.trs(st, [0, yy, -0.024]); items.push({ geo: st, mat: mats_.leatherDark }); }
      // 방패 평면 XY(법선 +Z) → 왼팔 T포즈 바깥(+Y) 향하도록. v83 상하 180° 보정:
      // 로컬 +Y(넓은 윗변)→모델 -X, 로컬 -Y(뾰족한 끝)→모델 +X(Idle 포즈에서 아래) — gear_detail_v2 GD2_shield_v2 와 동일 행렬.
      const M = new THREE.Matrix4().makeBasis(V(THREE, 0, 0, -1), V(THREE, -1, 0, 0), V(THREE, 0, 1, 0));
      M.setPosition(0.585, L.e[1] + 0.082, L.e[2] - 0.02);
      for (const it of items) { if (it.pre) { G.trs(it.geo, it.pre); delete it.pre; } it.geo.applyMatrix4(M); }
      return block(ctx, items, 'DEF-handL');
    }
    if (cls === 'archer') {
      // 사냥 단검 (보조)
      items.push({ geo: G.loftY([{ y: 0.06, rx: 0.024, rz: 0.006, p: 1.3 }, { y: 0.24, rx: 0.018, rz: 0.005, p: 1.3 }, { y: 0.34, rx: 0.002, rz: 0.002, p: 1.3 }], 4, { rot: Math.PI / 4 }), mat: mats_.steelEdge });
      items.push({ geo: G.box(0.095, 0.016, 0.020), mat: mats_.brass, pre: [0, 0.055, 0] });
      items.push({ geo: G.cyl(0.014, 0.015, 0.12, 10), mat: mats_.leatherDark, pre: [0, -0.012, 0] });
      items.push({ geo: G.sphere(0.019, 10, 8), mat: mats_.brass, pre: [0, -0.082, 0] });
      for (const it of items) { if (it.pre) { G.trs(it.geo, it.pre); delete it.pre; } G.trs(it.geo, [L.hand[0], L.hand[1] + 0.004, L.hand[2]]); }
      return block(ctx, items, 'DEF-handL');
    }
    // mage — 룬 마법서 (보조)
    items.push({ geo: G.box(0.118, 0.162, 0.040), mat: mats_.leatherDark, pre: [0, 0, 0] });
    items.push({ geo: G.box(0.106, 0.150, 0.044), mat: mats_.clothLinen, pre: [0.004, 0, 0] });
    for (const [dx, dy] of [[-0.052, 0.070], [0.052, 0.070], [-0.052, -0.070], [0.052, -0.070]]) {
      items.push({ geo: G.box(0.026, 0.026, 0.048), mat: mats_.runeGold, pre: [dx, dy, 0] });
    }
    { const sym = G.torus(0.032, 0.0045, 5, 20); G.trs(sym, [0, 0.01, 0.022]); items.push({ geo: sym, mat: mats_.runeGold }); }
    { const g2 = G.sphere(0.013, 10, 8); G.trs(g2, [0, 0.01, 0.022], null, [1, 1, 0.5]); items.push({ geo: g2, mat: mats_.gem }); }
    for (const it of items) { if (it.pre) { G.trs(it.geo, it.pre); delete it.pre; } it.geo.rotateY(-0.5); it.geo.translate(L.hand[0] + 0.03, L.hand[1] + 0.03, L.hand[2] + 0.075); }
    return block(ctx, items, 'DEF-handL');
  }

  /* ═══════════════════════════ 블록 레지스트리 ═══════════════════════════ */
  const registry = {};
  const reg = (cls, slot, blockId, label, fn) => {
    registry[cls] = registry[cls] || {};
    registry[cls][slot] = registry[cls][slot] || {};
    registry[cls][slot][blockId] = { blockId, slot, cls, label, build: fn };
  };
  for (const cls of ['warrior', 'archer', 'mage']) {
    reg(cls, 'face', cls + '_face_mask', cls === 'warrior' ? '전사 20대 실사 가면' : cls === 'archer' ? '궁수 20대 실사 가면' : '마법사 20대 실사 가면', (ctx) => buildFaceBlock(ctx));
    // 마을 NPC·장로용 보존 블록 — 기존 중년/할아버지 실사 얼굴(장로는 장백수염 포함)을 별도 블록 ID 로 유지
    const VET = {
      warrior: ['warrior_veteran', '전사 중년 실사 가면(마을 NPC)'],
      archer: ['archer_veteran', '궁수 중년 실사 가면(마을 NPC)'],
      mage: ['mage_elder', '마법사 장로 실사 가면·장백수염(마을 장로)'],
    }[cls];
    reg(cls, 'face', VET[0], VET[1], (ctx) => buildFaceBlock({ ...ctx, meta: kit.metas[VET[0]], faceKey: VET[0] }));
    reg(cls, 'hair', cls + '_hair_3d', cls === 'warrior' ? '전사 3D 흑발' : cls === 'archer' ? '궁수 3D 땋은머리' : '마법사 3D 은발 장발', (ctx) => buildHairBlock(ctx, cls));
    reg(cls, 'helm', cls + '_helm', cls === 'warrior' ? '개방형 단조강 투구' : cls === 'archer' ? '가죽 후드' : '심야 룬 후드', (ctx) => buildHelm(ctx));
    reg(cls, 'chest', { warrior: 'steel_cuirass', archer: 'leather_jerkin', mage: 'arcane_robe' }[cls],
      { warrior: '단조강 흉갑', archer: '가죽 제킨', mage: '심야 로브' }[cls], (ctx) => buildChest(ctx));
    for (const s of ['L', 'R']) {
      reg(cls, 'shoulder' + s, { warrior: 'steel_pauldron', archer: 'leather_spaulder', mage: 'arcane_mantle' }[cls] + '_' + s,
        { warrior: '단조강 견갑', archer: '가죽 견갑', mage: '룬 견갑' }[cls] + ' ' + s, (ctx) => buildShoulder(ctx, s));
      reg(cls, 'gauntlet' + s, { warrior: 'steel_gauntlet', archer: 'leather_bracer', mage: 'rune_bracer' }[cls] + '_' + s,
        { warrior: '강철 건틀릿', archer: '가죽 팔보호구', mage: '룬 팔보호구' }[cls] + ' ' + s, (ctx) => buildGauntlet(ctx, s));
      reg(cls, 'greave' + s, { warrior: 'plate_greaves', archer: 'ranger_boots', mage: 'wrapped_boots' }[cls] + '_' + s,
        { warrior: '판금 각반·사바톤', archer: '가죽 부츠·각반', mage: '천 각반·부츠' }[cls] + ' ' + s, (ctx) => buildGreave(ctx, s));
    }
    reg(cls, 'belt', { warrior: 'war_belt', archer: 'hunter_belt', mage: 'sash_grimoire' }[cls],
      { warrior: '강철 버클 벨트·텃세트', archer: '사냥꾼 벨트·화살통', mage: '사시 벨트·마법서' }[cls], (ctx) => buildBelt(ctx));
    reg(cls, 'cape', { warrior: 'crimson_halfcape', archer: 'forest_mantle', mage: 'midnight_cloak' }[cls],
      { warrior: '진홍 반망토', archer: '초록 숲 망토', mage: '심야 롱클로크' }[cls], (ctx) => buildCape(ctx));
    reg(cls, 'weaponR', { warrior: 'longsword', archer: 'recurve_bow', mage: 'orb_staff' }[cls],
      { warrior: '장검', archer: '리커브 활', mage: '보주 지팡이' }[cls], (ctx) => buildWeapon(ctx, 'weaponR'));
    reg(cls, 'offhandL', { warrior: 'kite_shield', archer: 'hunting_dagger', mage: 'rune_tome' }[cls],
      { warrior: '카이트 방패', archer: '사냥 단검', mage: '룬 마법서' }[cls], (ctx) => buildWeapon(ctx, 'offhandL'));
  }
  return registry;
}

/* 기본 착용 구성 */
export const DEFAULT_EQUIP = Object.freeze({
  warrior: Object.freeze({ face: 'warrior_face_mask', hair: 'warrior_hair_3d', helm: 'warrior_helm', chest: 'steel_cuirass', shoulderL: 'steel_pauldron_L', shoulderR: 'steel_pauldron_R', gauntletL: 'steel_gauntlet_L', gauntletR: 'steel_gauntlet_R', belt: 'war_belt', greaveL: 'plate_greaves_L', greaveR: 'plate_greaves_R', cape: 'crimson_halfcape', weaponR: 'longsword', offhandL: 'kite_shield' }),
  archer: Object.freeze({ face: 'archer_face_mask', hair: 'archer_hair_3d', helm: 'archer_helm', chest: 'leather_jerkin', shoulderL: 'leather_spaulder_L', shoulderR: 'leather_spaulder_R', gauntletL: 'leather_bracer_L', gauntletR: 'leather_bracer_R', belt: 'hunter_belt', greaveL: 'ranger_boots_L', greaveR: 'ranger_boots_R', cape: 'forest_mantle', weaponR: 'recurve_bow', offhandL: 'hunting_dagger' }),
  mage: Object.freeze({ face: 'mage_face_mask', hair: 'mage_hair_3d', helm: 'mage_helm', chest: 'arcane_robe', shoulderL: 'arcane_mantle_L', shoulderR: 'arcane_mantle_R', gauntletL: 'rune_bracer_L', gauntletR: 'rune_bracer_R', belt: 'sash_grimoire', greaveL: 'wrapped_boots_L', greaveR: 'wrapped_boots_R', cape: 'midnight_cloak', weaponR: 'orb_staff', offhandL: 'rune_tome' }),
  // ?v=93 — 암살자 스타일은 archer 모델/블록을 빌린다(팔레트·헤어·림으로 구분 · 신규 메시 0)
  assassin: Object.freeze({ face: 'archer_face_mask', hair: 'archer_hair_3d', helm: 'archer_helm', chest: 'leather_jerkin', shoulderL: 'leather_spaulder_L', shoulderR: 'leather_spaulder_R', gauntletL: 'leather_bracer_L', gauntletR: 'leather_bracer_R', belt: 'hunter_belt', greaveL: 'ranger_boots_L', greaveR: 'ranger_boots_R', cape: 'forest_mantle', weaponR: 'recurve_bow', offhandL: 'hunting_dagger' }),
});
