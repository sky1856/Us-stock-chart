// ual_legend_gear_v49.js — 《다크 솔트》 UAL 7등신 영웅 업그레이드 v4.9: 전설 등급 금빛/룬 장식 갑주 (3직업)
// 'use strict';
// · 일반(common) 장비 위에 덧입히는 전설 전용 외형 블록 4슬롯:
//     legendShoulderL/R — 웅장한 금빛/룬 문양 어깨 갑주 (직업별 문장·날개·고리)
//     legendHelm        — 투구 금빛 관/크레스트/뿔·안틀러·후광 장식 (showHelm true 일 때만 표시)
//     legendChest       — 가슴 금빛 문장 메달리온 + 룬 인레이 + 깃 고리
// · THREE·지오메트리 키트를 ctx 로 주입받는다(import 없음) · Math.random 없음 · DOM 없음 · 결정론.

const DEG = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;

/* 토르소 단면 프로파일 (v48 gear 와 동일 실측 근사) */
const TX = [[1.16, 0.132], [1.20, 0.140], [1.26, 0.150], [1.32, 0.158], [1.38, 0.170], [1.44, 0.176], [1.48, 0.172], [1.51, 0.158], [1.54, 0.118]];
const TZ = [[1.16, 0.098], [1.20, 0.104], [1.26, 0.110], [1.32, 0.118], [1.38, 0.124], [1.44, 0.121], [1.48, 0.111], [1.51, 0.100], [1.54, 0.078]];
const TCZ = [[1.16, 0.006], [1.26, 0.004], [1.38, 0.000], [1.48, -0.008], [1.54, -0.012]];
function torsoPt(G, y, thetaDeg, out) {
  const rx = G.curve1(TX, y) + (out || 0), rz = G.curve1(TZ, y) + (out || 0), cz = G.curve1(TCZ, y);
  const th = thetaDeg * DEG;
  return [rx * Math.sin(th), y, cz + rz * Math.cos(th)];
}

export const LEGEND_PARTS = Object.freeze(['shoulderL', 'shoulderR', 'helm', 'chest']);

/** 전설 등급 전용 재질 세트 (직업별 보석 색) */
export function createLegendMaterialsV49(THREE, kit, cls) {
  const gemHex = { warrior: 0xff7a2a, archer: 0x52f0a4, mage: 0x7aa8ff }[cls] || 0xff7a2a;
  const gold = new THREE.MeshStandardMaterial({
    color: 0xc9972e, metalness: 1.0, roughness: 0.30, emissive: 0x4a2c08, emissiveIntensity: 0.70,
    envMapIntensity: 1.45, normalMap: kit.mats.brass && kit.mats.brass.normalMap ? kit.mats.brass.normalMap : null,
    normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide,
  });
  gold.name = 'ual_v49_legend_gold_' + cls;
  const goldBright = new THREE.MeshStandardMaterial({
    color: 0xf2c75a, metalness: 1.0, roughness: 0.22, emissive: 0x6a4210, emissiveIntensity: 0.95,
    envMapIntensity: 1.7, side: THREE.DoubleSide,
  });
  goldBright.name = 'ual_v49_legend_goldbright_' + cls;
  const rune = new THREE.MeshStandardMaterial({
    color: 0xffe2a0, emissive: 0xffa81f, emissiveIntensity: 2.6, roughness: 0.32, metalness: 0.4,
  });
  rune.name = 'ual_v49_legend_rune_' + cls;
  const gem = new THREE.MeshStandardMaterial({
    color: gemHex, emissive: gemHex, emissiveIntensity: 1.7, roughness: 0.12, metalness: 0.2,
  });
  gem.name = 'ual_v49_legend_gem_' + cls;
  return {
    cls, gold, goldBright, rune, gem,
    dispose() { for (const m of [gold, goldBright, rune, gem]) { try { m.dispose(); } catch (e) { /* noop */ } } },
  };
}

export function buildLegendBlockV49(ctx, part) {
  const { THREE, G, anchors, cls } = ctx;
  const L = ctx.legendMats;
  if (!L) throw new Error('buildLegendBlockV49: ctx.legendMats 가 필요합니다');
  const H = anchors.head;
  const hc0 = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];
  const items = [];
  const add = (geo, mat) => items.push({ geo, mat });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tubePts = (pts, rFn, seg, rad, mat) => add(G.tube(pts, typeof rFn === 'function' ? rFn : () => rFn, seg || 24, rad || 7, { tileV: 2.4, tileU: 1 }), mat);

  const armMatrix = (side, origin) => {
    const m = new THREE.Matrix4();
    m.makeRotationZ(side === 'L' ? -Math.PI / 2 : Math.PI / 2);
    m.setPosition(origin[0], origin[1], origin[2]);
    return m;
  };

  /* ─────────── 전설 견갑 ─────────── */
  if (part === 'shoulderL' || part === 'shoulderR') {
    const side = part === 'shoulderL' ? 'L' : 'R';
    const S = side === 'L' ? anchors.armL.s : anchors.armR.s;
    const topSign = side === 'L' ? 1 : -1;
    const M = armMatrix(side, S);
    const apply = (geo) => { geo.applyMatrix4(M); return geo; };

    const lameFn = (Lm) => (a, b) => {
      const psi = (a - 0.5) * 2 * Lm.psiDeg * DEG;
      const y = lerp(Lm.y0, Lm.y1, b) + 0.012 * (1 - Math.cos(psi));
      const r = Lm.r * (0.88 + 0.16 * b) + (Lm.ridge || 0) * Math.cos(psi) * 0.8;
      return [-topSign * r * Math.cos(psi), y, r * Math.sin(psi) * 1.05];
    };
    const addLame = (Lm) => {
      const fn = lameFn(Lm);
      add(apply(G.shellGeo(18, 7, fn, Lm.thick || 0.009, { center: [0, (Lm.y0 + Lm.y1) * 0.5, 0], uvFn: (a, b) => [a * 2.4, b * 1.5] })), Lm.mat);
      // 하단 금테 / 룬 문양선
      const edge = [];
      for (let i = 0; i <= 18; i++) { const p = fn(i / 18, 1); edge.push(V(p[0] * 1.02, p[1] + 0.003, p[2] * 1.02)); }
      add(apply(G.tube(edge, Lm.edgeR || 0.007, 30, 7)), Lm.edgeMat || L.goldBright);
      const runeEdge = [];
      for (let i = 0; i <= 18; i++) { const p = fn(i / 18, 0.42); runeEdge.push(V(p[0] * 1.035, p[1], p[2] * 1.035)); }
      add(apply(G.tube(runeEdge, 0.0034, 30, 5)), L.rune);
      // 룬 문양 노치(짧은 세로 룬선 3개)
      for (const a of [0.24, 0.5, 0.76]) {
        const p0 = fn(a, 0.5), p1 = fn(a, 0.88);
        add(apply(G.tube([V(p0[0] * 1.032, p0[1], p0[2] * 1.032), V(p1[0] * 1.032, p1[1], p1[2] * 1.032)], 0.0028, 6, 5)), L.rune);
      }
    };

    if (cls === 'warrior') {
      // 3겹 대형 흑강+금빛 견갑 + 등줄기 크레스트 + 뿔 2개 + 보석
      addLame({ y0: -0.040, y1: 0.060, r: 0.112, psiDeg: 128, mat: kitSteel(ctx), edgeMat: L.gold, edgeR: 0.0075, ridge: 0.008 });
      addLame({ y0: 0.046, y1: 0.136, r: 0.122, psiDeg: 120, mat: L.gold, edgeMat: L.goldBright, edgeR: 0.008, ridge: 0.010 });
      addLame({ y0: 0.118, y1: 0.196, r: 0.126, psiDeg: 110, mat: L.goldBright, edgeMat: L.rune, edgeR: 0.007, ridge: 0.012 });
      // 등줄기 크레스트(어깨 위로 솟는 금빛 날)
      {
        const fn = (a, b) => {
          const y = 0.12 + b * 0.17;
          const lift = 0.03 * Math.sin(b * Math.PI * 0.85);
          const x = -topSign * (0.128 + 0.02 * Math.sin(b * Math.PI) + lift * 0.35);
          return [x, y, (a - 0.5) * 2 * 0.026 * (1 - 0.72 * b)];
        };
        add(apply(G.shellGeo(4, 10, fn, 0.010, { center: [-topSign * 0.10, 0.2, 0], uvFn: (a, b) => [a, b * 2] })), L.goldBright);
        const crestLine = [];
        for (let i = 0; i <= 8; i++) { const p = fn(0.5, i / 8); crestLine.push(V(p[0] - topSign * 0.007, p[1], p[2])); }
        add(apply(G.tube(crestLine, 0.004, 16, 6)), L.rune);
      }
      // 뒤로 휘는 금빛 뿔 2개
      for (const k of [0, 1]) {
        const b = V(-topSign * 0.112, 0.165, k === 0 ? -0.035 : 0.04);
        const pts = [b, V(-topSign * 0.150, 0.225, b.z - 0.02), V(-topSign * 0.170, 0.285, b.z - 0.062), V(-topSign * 0.150, 0.335, b.z - 0.105)];
        add(apply(G.tube(pts, (t) => 0.017 * (1 - 0.78 * t), 18, 8)), L.gold);
        const tip = G.sphere(0.0055, 8, 6); G.trs(tip, [pts[3].x, pts[3].y, pts[3].z]); add(apply(tip), L.rune);
      }
      // 견갑 보석 + 룬 고리
      {
        const p = V(-topSign * 0.132, 0.168, 0);
        const ring = G.torus(0.030, 0.006, 6, 20); G.trs(ring, [p.x, p.y, p.z], [0, 0, topSign * Math.PI / 2]);
        add(apply(ring), L.rune);
        const gem = G.sphere(0.020, 14, 10); G.trs(gem, [p.x - topSign * 0.004, p.y, p.z], null, [0.45, 1, 1]);
        add(apply(gem), L.gem);
      }
    } else if (cls === 'archer') {
      // 2겹 금빛 견갑 + 금빛 깃털 날개 4장 + 에메랄드 룬
      addLame({ y0: -0.030, y1: 0.070, r: 0.100, psiDeg: 120, mat: L.gold, edgeMat: L.goldBright, edgeR: 0.006, ridge: 0.006 });
      addLame({ y0: 0.060, y1: 0.140, r: 0.108, psiDeg: 110, mat: L.goldBright, edgeMat: L.rune, edgeR: 0.006, ridge: 0.008 });
      for (let k = 0; k < 4; k++) {
        const b = V(-topSign * 0.098, 0.085 + k * 0.010, -0.050 + k * 0.034);
        const tip = V(-topSign * (0.175 + k * 0.020), 0.225 + k * 0.028, -0.095 + k * 0.028);
        const mid = b.clone().lerp(tip, 0.5).add(V(-topSign * 0.035, 0.022, -0.012));
        const curve = new THREE.CatmullRomCurve3([b, mid, tip]);
        const fn = (u, v) => {
          const P = curve.getPoint(v), Tn = curve.getTangent(v);
          const sideV = new THREE.Vector3().crossVectors(Tn, new THREE.Vector3(0, 0, 1)).normalize();
          const w = 0.034 * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.14));
          return P.clone().addScaledVector(sideV, (u - 0.5) * 2 * w);
        };
        add(apply(G.shellGeo(4, 10, fn, 0.009, { center: [mid.x, mid.y, mid.z], uvFn: (a, b2) => [a, b2 * 2.2] })), k % 2 ? L.gold : L.goldBright);
        const spinePts = [];
        for (let i = 0; i <= 6; i++) { const p = curve.getPoint(i / 6); spinePts.push(V(p.x - topSign * 0.006, p.y, p.z)); }
        add(apply(G.tube(spinePts, (t) => 0.0042 * (1 - 0.7 * t), 12, 5)), L.rune);
      }
      {
        const p = V(-topSign * 0.110, 0.115, 0.0);
        const ring = G.torus(0.026, 0.0055, 6, 18); G.trs(ring, [p.x, p.y, p.z], [0, 0, topSign * Math.PI / 2]);
        add(apply(ring), L.rune);
        const gem = G.sphere(0.018, 14, 10); G.trs(gem, [p.x - topSign * 0.004, p.y, p.z], null, [0.45, 1, 1]);
        add(apply(gem), L.gem);
      }
    } else {
      // 마법사 — 금실 룬 맨틀 2겹 + 부유 룬 금고리 + 금빛 결정 파편 + 보주
      addLame({ y0: -0.032, y1: 0.098, r: 0.104, psiDeg: 132, mat: L.gold, edgeMat: L.goldBright, edgeR: 0.006, ridge: 0.004 });
      addLame({ y0: 0.084, y1: 0.190, r: 0.100, psiDeg: 122, mat: L.goldBright, edgeMat: L.rune, edgeR: 0.006, ridge: 0.006 });
      // 부유 고리 2개
      for (let k = 0; k < 2; k++) {
        const ring = G.torus(0.070 - k * 0.016, 0.0065, 6, 26);
        G.trs(ring, [-topSign * (0.145 + k * 0.028), 0.155 + k * 0.045, 0], [0.45 + k * 0.3, 0.3, topSign * 0.65]);
        add(apply(ring), k ? L.rune : L.gold);
      }
      // 부유 결정 파편 3개 (팔면체)
      for (let k = 0; k < 3; k++) {
        const oct = G.sphere(1, 6, 4);
        G.trs(oct, [-topSign * (0.165 + k * 0.022), 0.060 + k * 0.052, -0.045 + k * 0.045], [0.4 * k, 0.8 * k, 0.5], [0.012, 0.026, 0.012]);
        add(apply(oct), k % 2 ? L.rune : L.gem);
      }
      {
        const p = V(-topSign * 0.108, 0.090, 0.0);
        const gem = G.sphere(0.020, 14, 10); G.trs(gem, [p.x, p.y, p.z], null, [0.55, 1, 1]);
        add(apply(gem), L.gem);
      }
    }
    return [{ bone: side === 'L' ? 'DEF-upper_armL' : 'DEF-upper_armR', group: pack(ctx, items) }];
  }

  /* ─────────── 전설 투구 장식 ─────────── */
  if (part === 'helm') {
    // 기본 투구의 타원체 파라미터(gear_v48 buildHelm 과 동일) — 그 표면 위에 금빛 장식을 얹는다
    const cfg = cls === 'warrior'
      ? { dy: 0.014, dz: -0.006, rx: H.hx + 0.019, ry: H.hy + 0.023, rz: H.hz + 0.021 }
      : cls === 'archer' ? { dy: 0.012, dz: -0.014, rx: H.hx + 0.030, ry: H.hy + 0.033, rz: H.hz + 0.032 }
        : { dy: 0.014, dz: -0.016, rx: H.hx + 0.034, ry: H.hy + 0.038, rz: H.hz + 0.037 };
    const HC = [0, hc0[1] + cfg.dy, hc0[2] + cfg.dz];
    const ell = (lonDeg, latDeg, off) => {
      const la = lonDeg * DEG, ph = latDeg * DEG, cp = Math.cos(ph), o = off || 0;
      return [(cfg.rx + o) * cp * Math.sin(la), HC[1] + (cfg.ry + o) * Math.sin(ph), HC[2] + (cfg.rz + o) * cp * Math.cos(la)];
    };

    if (cls === 'warrior') {
      // 이마~정수리~뒤통수 금빛 볏(크레스트) + 좌우 뿔 + 이마 보석
      const pts = [];
      for (let i = 0; i <= 14; i++) { const lat = lerp(20, 78, i / 14); const p = ell(i < 8 ? 0 : 0, lat, 0.030 + 0.016 * Math.sin((i / 14) * Math.PI)); pts.push(V(p[0], p[1] + 0.008, p[2])); }
      add(G.tube(pts, (t) => 0.016 * (1 - 0.72 * Math.abs(t - 0.44)), 26, 8), L.goldBright);
      const runePts = pts.map((p) => V(p.x, p.y + 0.014, p.z));
      add(G.tube(runePts, 0.004, 26, 5), L.rune);
      for (const s of [-1, 1]) {
        const b = ell(s * 74, 30, 0.020);
        const p1 = V(b[0] + s * 0.050, b[1] + 0.050, b[2] - 0.022);
        const p2 = V(b[0] + s * 0.070, b[1] + 0.115, b[2] - 0.070);
        const p3 = V(b[0] + s * 0.058, b[1] + 0.165, b[2] - 0.125);
        add(G.tube([V(b[0], b[1], b[2]), p1, p2, p3], (t) => 0.017 * (1 - 0.82 * t), 18, 8), L.gold);
        add(G.sphere(0.006, 8, 6), L.rune); // (배치 보정은 아래 trs)
        const tip = items[items.length - 1].geo; G.trs(tip, [p3.x, p3.y, p3.z]);
      }
      // 이마 브로치 고리 + 보석
      {
        const p = ell(0, 26, 0.022);
        const ring = G.torus(0.022, 0.0055, 6, 18); G.trs(ring, [p[0], p[1], p[2] + 0.006], [1.25, 0, 0]);
        add(ring, L.rune);
        const gem = G.sphere(0.014, 12, 9); G.trs(gem, [p[0], p[1], p[2] + 0.010], null, [1, 1.15, 0.55]);
        add(gem, L.gem);
        // 볼테두리 금선
        const band = [];
        for (let i = 0; i <= 20; i++) { const lon = -105 + (i / 20) * 210; const q = ell(lon, 30 + 10 * Math.cos(lon * DEG), 0.024); band.push(V(q[0], q[1], q[2])); }
        add(G.tube(band, 0.0052, 30, 6), L.goldBright);
      }
    } else if (cls === 'archer') {
      // 금빛 안틀러(사슴뿔) 한 쌍 + 이마 서클릿 + 에메랄드 보석
      for (const s of [-1, 1]) {
        const b = ell(s * 62, 32, 0.018);
        const base = V(b[0], b[1], b[2]);
        const main = [base, V(base.x + s * 0.035, base.y + 0.055, base.z - 0.025), V(base.x + s * 0.062, base.y + 0.120, base.z - 0.070), V(base.x + s * 0.070, base.y + 0.185, base.z - 0.125)];
        add(G.tube(main, (t) => 0.012 * (1 - 0.72 * t), 18, 7), L.gold);
        const branch = [main[1], V(base.x + s * 0.085, base.y + 0.085, base.z - 0.020), V(base.x + s * 0.110, base.y + 0.130, base.z - 0.040)];
        add(G.tube(branch, (t) => 0.008 * (1 - 0.7 * t), 12, 6), L.goldBright);
        const branch2 = [main[2], V(base.x + s * 0.095, base.y + 0.150, base.z - 0.105), V(base.x + s * 0.110, base.y + 0.190, base.z - 0.150)];
        add(G.tube(branch2, (t) => 0.0065 * (1 - 0.72 * t), 12, 6), L.goldBright);
      }
      const band = [];
      for (let i = 0; i <= 22; i++) { const lon = -110 + (i / 22) * 220; const q = ell(lon, 30 + 9 * Math.cos(lon * DEG), 0.022); band.push(V(q[0], q[1], q[2])); }
      add(G.tube(band, 0.0056, 32, 6), L.goldBright);
      {
        const p = ell(0, 30, 0.028);
        const ring = G.torus(0.020, 0.005, 6, 18); G.trs(ring, [p[0], p[1], p[2] + 0.004], [1.2, 0, 0]);
        add(ring, L.rune);
        const gem = G.sphere(0.013, 12, 9); G.trs(gem, [p[0], p[1], p[2] + 0.009], null, [1, 1.2, 0.55]);
        add(gem, L.gem);
      }
      for (const lon of [-44, 44]) {
        const p = ell(lon, 38, 0.022);
        add(G.sphere(0.006, 8, 6), L.rune); G.trs(items[items.length - 1].geo, [p[0], p[1], p[2]]);
      }
    } else {
      // 마법사 — 머리 뒤 후광(태양 고리 + 7광선) + 이마 티아라 + 보석
      const hc = [0, HC[1] + 0.020, HC[2] - 0.030];
      const halo = [];
      for (let i = 0; i <= 28; i++) { const a = lerp(-100, 100, i / 28) * DEG; halo.push(V(Math.sin(a) * 0.165, hc[1] + 0.085 + Math.cos(a) * 0.150, hc[2] - 0.045)); }
      add(G.tube(halo, 0.008, 40, 7), L.goldBright);
      add(G.tube(halo.map((p) => V(p.x, p.y, p.z - 0.004)), 0.0042, 40, 5), L.rune);
      for (let k = 0; k < 7; k++) {
        const a = lerp(-78, 78, k / 6) * DEG;
        const p0 = V(Math.sin(a) * 0.170, hc[1] + 0.085 + Math.cos(a) * 0.155, hc[2] - 0.048);
        const p1 = V(Math.sin(a) * 0.215, hc[1] + 0.085 + Math.cos(a) * 0.200, hc[2] - 0.052);
        add(G.tube([p0, p1], (t) => 0.008 * (1 - 0.78 * t), 8, 6), k % 2 ? L.rune : L.goldBright);
        const oct = G.sphere(1, 6, 4); G.trs(oct, [p1.x, p1.y, p1.z], [0.3 * k, 0.5 * k, 0.4], [0.008, 0.016, 0.008]);
        add(oct, L.gem);
      }
      const band = [];
      for (let i = 0; i <= 20; i++) { const lon = -100 + (i / 20) * 200; const q = ell(lon, 29 + 10 * Math.cos(lon * DEG), 0.024); band.push(V(q[0], q[1], q[2])); }
      add(G.tube(band, 0.0056, 30, 6), L.goldBright);
      // 티아라 쐐기 5개
      for (const lon of [-36, -18, 0, 18, 36]) {
        const b = ell(lon, 34, 0.026);
        const h = lon === 0 ? 0.060 : (Math.abs(lon) === 18 ? 0.044 : 0.030);
        add(G.tube([V(b[0], b[1], b[2]), V(b[0], b[1] + h, b[2] + 0.012)], (t) => 0.0085 * (1 - 0.78 * t), 10, 6), lon === 0 ? L.rune : L.goldBright);
        if (lon === 0) { const gem = G.sphere(0.015, 12, 9); G.trs(gem, [b[0], b[1] + 0.012, b[2] + 0.010], null, [1, 1.2, 0.6]); add(gem, L.gem); }
      }
    }
    return [{ bone: 'DEF-head', group: pack(ctx, items) }];
  }

  /* ─────────── 전설 가슴 문장 + 깃 고리 ─────────── */
  if (part === 'chest') {
    const yC = 1.385;
    // 가슴 중앙 메달리온 (금빛 판 + 룬 고리 + 보석)
    {
      const p = torsoPt(G, yC + 0.02, 0, 0.020);
      const r1 = G.torus(0.052, 0.010, 8, 28); G.trs(r1, [p[0], p[1], p[2] + 0.006], [Math.PI / 2 - 0.08, 0, 0]);
      add(r1, L.goldBright);
      const r2 = G.torus(0.032, 0.006, 6, 22); G.trs(r2, [p[0], p[1], p[2] + 0.012], [Math.PI / 2 - 0.08, 0, 0]);
      add(r2, L.rune);
      const gem = G.sphere(0.024, 16, 12); G.trs(gem, [p[0], p[1], p[2] + 0.014], null, [1, 1.1, 0.45]);
      add(gem, L.gem);
      // 4방향 룬 쐐기
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        const q0 = V(p[0] + Math.cos(a) * 0.050, p[1] + Math.sin(a) * 0.050, p[2] + 0.006);
        const q1 = V(p[0] + Math.cos(a) * 0.082, p[1] + Math.sin(a) * 0.082, p[2] - 0.002);
        add(G.tube([q0, q1], (t) => 0.0075 * (1 - 0.7 * t), 10, 6), L.goldBright);
        add(G.sphere(0.0065, 7, 5), L.rune); G.trs(items[items.length - 1].geo, [q1.x, q1.y, q1.z + 0.004]);
      }
    }
    // 양어깨 깃 고리 + 금빛 사슬 (앞가슴 → 어깨)
    for (const s of [-1, 1]) {
      const p0 = torsoPt(G, 1.478, s * 38, 0.020);
      const disc = G.cyl(0.026, 0.030, 0.012, 16); G.trs(disc, [p0[0], p0[1], p0[2] + 0.004], [Math.PI / 2, 0, s * -0.35]);
      add(disc, L.goldBright);
      const gem = G.sphere(0.012, 10, 8); G.trs(gem, [p0[0], p0[1], p0[2] + 0.010], null, [1, 1, 0.55]);
      add(gem, L.gem);
      const chain = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const q = torsoPt(G, lerp(1.462, 1.408, Math.sin(Math.PI * t) * 0.75), s * lerp(34, 8, t), 0.024);
        chain.push(V(q[0], q[1], q[2]));
      }
      add(G.tube(chain, (t) => 0.0055 * (0.9 + 0.2 * Math.sin(t * Math.PI * 12)), 30, 6), L.rune);
    }
    // 허리 위 금빛 띠 (흉갑 하단 장식)
    {
      const band = [];
      for (let i = 0; i <= 30; i++) { const th = lerp(-68, 68, i / 30); const q = torsoPt(G, 1.30, th, 0.016); band.push(V(q[0], q[1], q[2])); }
      add(G.tube(band, 0.0085, 40, 7), L.gold);
      const runeBand = band.map((p) => V(p.x * 1.01, p.y + 0.014, p.z * 1.01));
      add(G.tube(runeBand, 0.0035, 40, 5), L.rune);
    }
    return [{ bone: 'DEF-spine003', group: pack(ctx, items) }];
  }
  throw new Error('buildLegendBlockV49: unknown part ' + part);
}

function kitSteel(ctx) {
  // 전설 견갑 밑판은 기본 강철 재질 재사용
  return ctx.mats.steel || ctx.mats.steelPlain;
}

/** 단일 머티리얼(또는 다중) 아이템 → 본 부착용 그룹 (병합: 머티리얼별 1메시) */
function pack(ctx, items) {
  const { THREE, G } = ctx;
  const byMat = new Map();
  for (const it of items) {
    if (!it || !it.geo) continue;
    if (!byMat.has(it.mat)) byMat.set(it.mat, []);
    byMat.get(it.mat).push(it.geo);
  }
  const group = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const merged = geos.length === 1 ? geos[0] : G.merge(geos);
    if (geos.length === 1 && merged.index) { const ni = merged.toNonIndexed(); merged.dispose(); byMat.get(mat)[0] = ni; }
    for (const g of geos) if (g !== merged && g.dispose) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export default Object.freeze({ LEGEND_PARTS, createLegendMaterialsV49, buildLegendBlockV49 });
