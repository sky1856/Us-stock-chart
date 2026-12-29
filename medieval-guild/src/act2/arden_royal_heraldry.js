/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴 왕실 고급 문장(헤럴드리) 공유 헬퍼
   src/act2/arden_royal_heraldry.js  (2026-12-30 · 실내 알현실·대성당 공용 · act2_arden.html / arden_outer_city_v1.js 0줄 수정)

   출처: PR #990 (머지 d73446c6 · act2-arden-royal-banner-v1) 의 arden_outer_city_v1.js 왕실 문장 페인터를
   외곽 도시 모듈을 건드리지 않고 그대로 복제한 공유 모듈.
     · paintRoyalBanner(cv): 512×768 RGBA 알파 컷아웃 절차 캔버스 — 딥 로열 블루 벨벳 다마스크 ·
       이중 앤티크 골드 브로케이드 보더 · 제비꼬리(swallowtail) + 금술 프린지·태슬 3기 ·
       4분할 고딕 방패(아주르 백합 3 / 궬 람판트 사자) · 음영 골드 고딕 왕관+보석 4 · 등불 불꽃 피니얼 ·
       황금 월계수 화환 · 아칸서스 만틀링 서포터 · 모토 리본 'LUX IN TENEBRIS'
     · makeRoyalBannerTexture({...}): CanvasTexture 1장 생성 (SRGB · anisotropy · ClampToEdge · mipmap)
     · applyRoyalBannerCloth(material, waveU, { amplitude, speed }): PR #990 과 동일한 버텍스 셰이더 천 물결.
       실내는 amplitude 를 작게(0.14~0.20 · 공기 미세 흔들림) 주고 speed 를 낮춰 정적인 주름 음영 위주로 쓴다.
   반환 API: ROYAL_HERALDRY_MODULE_ID · ROYAL_HERALDRY_VERSION · ROYAL_BANNER_TEX_W/H · ROYAL_BANNER_ASPECT ·
             paintRoyalBanner · makeRoyalBannerTexture · applyRoyalBannerCloth
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';

export const ROYAL_HERALDRY_MODULE_ID = 'arden_royal_heraldry';
export const ROYAL_HERALDRY_VERSION = '1.0.0';
export const ROYAL_BANNER_TEX_W = 512;
export const ROYAL_BANNER_TEX_H = 768;
export const ROYAL_BANNER_ASPECT = ROYAL_BANNER_TEX_W / ROYAL_BANNER_TEX_H;   // 0.6667 (폭/높이)
export const ROYAL_BANNER_SOURCE = 'PR #990 d73446c6 (arden_outer_city_v1 paintRoyalBanner)';

function paintRoyalBanner(cv) {
  const W = 512, H = 768;
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  let _sd = 9127;
  const rnd = () => { _sd = (_sd * 1664525 + 1013904223) >>> 0; return _sd / 4294967296; };

  /* ── 팔레트 ── */
  const C = {
    navD: '#081536', nav: '#10265c', navM: '#183478', navL: '#25499c', navH: '#3f68c6',
    gueD: '#4a0a14', gue: '#7a1522', gueL: '#a3242f', gueH: '#c23a40',
    gSh: '#4a3110', gDp: '#7a5118', gM: '#b7842b', gB: '#e0b04a', gL: '#f6d987', gW: '#fff3c8',
    ink: '#22150a'
  };
  const gold = (x0, y0, x1, y1, k = 1) => {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, k >= 1 ? C.gL : C.gB);
    g.addColorStop(0.28, k >= 1 ? C.gB : C.gM);
    g.addColorStop(0.52, k >= 1 ? C.gW : C.gL);
    g.addColorStop(0.76, k >= 1 ? C.gB : C.gM);
    g.addColorStop(1, k >= 1 ? C.gDp : C.gSh);
    return g;
  };
  const goldV = (y0, y1, k = 1) => {
    const g = x.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, k >= 1 ? C.gW : C.gL);
    g.addColorStop(0.22, k >= 1 ? C.gL : C.gB);
    g.addColorStop(0.55, k >= 1 ? C.gB : C.gM);
    g.addColorStop(0.86, k >= 1 ? C.gM : C.gDp);
    g.addColorStop(1, k >= 1 ? C.gDp : C.gSh);
    return g;
  };

  /* ── 폴리곤 유틸 (화면 좌표 y-아래 · 시계방향) ── */
  const CLOTH = [[0, 0], [512, 0], [512, 688], [446, 768], [256, 632], [66, 768], [0, 688]];
  const poly = (pts) => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); return p; };
  function insetPoly(pts, d) {
    const n = pts.length, edges = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      const nx = -dy / L, ny = dx / L;   // 안쪽 법선 (시계방향 폴리곤)
      edges.push({ px: a[0] + nx * d, py: a[1] + ny * d, dx, dy });
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const e1 = edges[(i - 1 + n) % n], e2 = edges[i];
      const det = e1.dx * e2.dy - e1.dy * e2.dx;
      const rx = e2.px - e1.px, ry = e2.py - e1.py;
      const t = (rx * e2.dy - ry * e2.dx) / det;
      out.push([e1.px + e1.dx * t, e1.py + e1.dy * t]);
    }
    return out;
  }
  const outerPath = poly(CLOTH);
  const bandPath = (d0, d1) => { const p = new Path2D(); p.addPath(poly(insetPoly(CLOTH, d0))); p.addPath(poly(insetPoly(CLOTH, d1))); return p; };

  /* ═══ 1. 천 기본 — 딥 로열 블루 벨벳·다마스크·세로 주름 ═══ */
  x.save(); x.clip(outerPath);
  let g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1d3d86'); g.addColorStop(0.35, C.navM); g.addColorStop(0.72, C.nav); g.addColorStop(1, C.navD);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 세로 주름(벨벳 명암) — 은은한 사인 밴드
  for (let xi = 0; xi < W; xi += 4) {
    const u = xi / W;
    const fold = Math.sin(u * Math.PI * 7.0 + 0.7) * 0.55 + Math.sin(u * Math.PI * 13.0 + 2.1) * 0.25;
    const a = Math.max(0, fold) * 0.16, s = Math.max(0, -fold) * 0.30;
    if (a > 0.004) { x.fillStyle = `rgba(120,165,255,${a.toFixed(3)})`; x.fillRect(xi, 0, 4, H); }
    if (s > 0.004) { x.fillStyle = `rgba(2,6,26,${s.toFixed(3)})`; x.fillRect(xi, 0, 4, H); }
  }
  // 다마스크(오gee 격자 + 왕실 백합) 타일 패턴
  {
    const t = document.createElement('canvas'); t.width = 64; t.height = 80;
    const tx = t.getContext('2d');
    tx.strokeStyle = 'rgba(90,130,220,0.55)'; tx.lineWidth = 2.2;
    tx.beginPath(); tx.moveTo(32, 0); tx.quadraticCurveTo(58, 20, 32, 40); tx.quadraticCurveTo(6, 60, 32, 80); tx.stroke();
    tx.beginPath(); tx.moveTo(0, 40); tx.quadraticCurveTo(16, 20, 32, 0); tx.moveTo(64, 40); tx.quadraticCurveTo(48, 20, 32, 0); tx.stroke();
    tx.beginPath(); tx.moveTo(0, 40); tx.quadraticCurveTo(16, 60, 32, 80); tx.moveTo(64, 40); tx.quadraticCurveTo(48, 60, 32, 80); tx.stroke();
    // 작은 백합 모티프
    tx.fillStyle = 'rgba(110,150,235,0.55)';
    for (const [fx, fy, sc] of [[32, 40, 2.1], [0, 0, 1.5], [64, 0, 1.5], [0, 80, 1.5], [64, 80, 1.5]]) {
      tx.save(); tx.translate(fx, fy); tx.scale(sc, sc);
      tx.beginPath(); tx.moveTo(0, -10); tx.quadraticCurveTo(5, -2, 0, 3); tx.quadraticCurveTo(-5, -2, 0, -10); tx.fill();
      tx.beginPath(); tx.moveTo(0, 0); tx.quadraticCurveTo(10, -6, 11, 1); tx.quadraticCurveTo(5, 2, 2, 2); tx.fill();
      tx.beginPath(); tx.moveTo(0, 0); tx.quadraticCurveTo(-10, -6, -11, 1); tx.quadraticCurveTo(-5, 2, -2, 2); tx.fill();
      tx.fillRect(-4, 2, 8, 2.2);
      tx.beginPath(); tx.moveTo(0, 4); tx.lineTo(2.6, 4); tx.lineTo(0, 12); tx.lineTo(-2.6, 4); tx.fill();
      tx.restore();
    }
    const pat = x.createPattern(t, 'repeat');
    x.save(); x.globalAlpha = 0.62; x.fillStyle = pat; x.fillRect(0, 0, W, H); x.restore();
  }
  // 직조 결 (미세 세로실 + 가로실 + 노이즈)
  for (let xi = 0; xi < W; xi += 2) { x.fillStyle = xi % 4 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,10,0.05)'; x.fillRect(xi, 0, 1, H); }
  for (let yi = 0; yi < H; yi += 3) { x.fillStyle = 'rgba(0,0,12,0.035)'; x.fillRect(0, yi, W, 1); }
  for (let i = 0; i < 5200; i++) {
    const px = rnd() * W, py = rnd() * H, a = rnd();
    x.fillStyle = a > 0.5 ? `rgba(255,255,255,${(0.03 + a * 0.04).toFixed(3)})` : `rgba(0,0,14,${(0.04 + a * 0.08).toFixed(3)})`;
    x.fillRect(px, py, 1.4, 1.4);
  }
  // 가장자리 비네트
  g = x.createRadialGradient(W / 2, H * 0.46, 110, W / 2, H * 0.46, 470);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.62, 'rgba(0,4,20,0.10)'); g.addColorStop(1, 'rgba(0,2,14,0.42)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.restore();

  /* ═══ 2. 앤티크 골드 브로케이드 이중 보더 ═══ */
  let bp = bandPath(0, 4.5); x.fillStyle = '#211306'; x.fill(bp, 'evenodd');
  x.save(); x.clip(bandPath(4.5, 26), 'evenodd');
  let bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#b9862c'); bg.addColorStop(0.12, '#f6d987'); bg.addColorStop(0.25, '#c69432');
  bg.addColorStop(0.4, '#f2cf78'); bg.addColorStop(0.55, '#a3711f'); bg.addColorStop(0.7, '#e6bd5c');
  bg.addColorStop(0.85, '#8a5d1a'); bg.addColorStop(1, '#d7a843');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  // 브로케이드 격자 무늬 (다이아·구슬)
  x.fillStyle = 'rgba(74,49,14,0.42)'; x.strokeStyle = 'rgba(255,240,190,0.50)'; x.lineWidth = 1.2;
  for (let yy = -30; yy < H + 30; yy += 16) {
    for (let xx = -30 + ((Math.round(yy / 16) % 2) ? 9 : 0); xx < W + 30; xx += 18) {
      x.beginPath(); x.moveTo(xx, yy - 4.5); x.lineTo(xx + 4.5, yy); x.lineTo(xx, yy + 4.5); x.lineTo(xx - 4.5, yy); x.closePath(); x.fill();
    }
  }
  x.restore();
  // 브로케이드 양각 베벨
  x.save(); x.strokeStyle = 'rgba(255,244,205,0.55)'; x.lineWidth = 1.6; x.stroke(poly(insetPoly(CLOTH, 5.8)));
  x.strokeStyle = 'rgba(40,26,8,0.75)'; x.lineWidth = 2.2; x.stroke(poly(insetPoly(CLOTH, 25.5))); x.restore();
  // 내측 어두운 홈 + 밝은 필릿
  x.fillStyle = '#1e1206'; x.fill(bandPath(26, 29), 'evenodd');
  g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#fff0b8'); g.addColorStop(0.2, '#e3b654'); g.addColorStop(0.5, '#fff1bd'); g.addColorStop(0.8, '#d3a03c'); g.addColorStop(1, '#8e6119');
  x.fillStyle = g; x.fill(bandPath(29, 33), 'evenodd');

  /* ═══ 3. 필드 내부 장식 클립 ═══ */
  const FIELD = poly(insetPoly(CLOTH, 33));
  x.save(); x.clip(FIELD);
  // 필드 안쪽 그림자(보더가 누르는 명암)
  x.save(); x.strokeStyle = 'rgba(0,2,14,0.55)'; x.lineWidth = 16; x.stroke(poly(insetPoly(CLOTH, 40))); x.restore();

  /* ── 유틸: 금속 채움 (그라디언트 + 어두운 외곽선 + 하이라이트) ── */
  const fillGold = (path, bbox, k = 1, lw = 2.2) => {
    const [x0, y0, x1, y1] = bbox;
    x.save();
    x.fillStyle = gold(x0, y0, x1, y1, k); x.fill(path);
    x.strokeStyle = C.ink; x.lineWidth = lw; x.lineJoin = 'round'; x.stroke(path);
    x.restore();
  };

  /* ── 왕실 백합(Fleur-de-lis) 경로 (단위 높이 1, 중심 0,0) ── */
  function fleurPath() {
    const p = new Path2D();
    // 중앙 꽃잎
    p.moveTo(0, -0.50); p.bezierCurveTo(0.10, -0.36, 0.115, -0.18, 0.05, -0.02);
    p.lineTo(-0.05, -0.02); p.bezierCurveTo(-0.115, -0.18, -0.10, -0.36, 0, -0.50); p.closePath();
    // 좌우 꽃잎 (바깥으로 말리는 곡선)
    for (const s of [1, -1]) {
      p.moveTo(s * 0.03, -0.05);
      p.bezierCurveTo(s * 0.10, -0.14, s * 0.17, -0.32, s * 0.27, -0.37);
      p.bezierCurveTo(s * 0.33, -0.26, s * 0.30, -0.08, s * 0.19, 0.00);
      p.bezierCurveTo(s * 0.12, 0.04, s * 0.06, 0.02, s * 0.03, -0.05); p.closePath();
    }
    // 띠(토르)
    p.moveTo(-0.17, -0.03); p.lineTo(0.17, -0.03); p.lineTo(0.17, 0.05); p.lineTo(-0.17, 0.05); p.closePath();
    // 아래 꼬리 — 중앙 검형 + 좌우 말림
    p.moveTo(-0.035, 0.05); p.lineTo(0, 0.30); p.lineTo(0.035, 0.05); p.closePath();
    for (const s of [1, -1]) {
      p.moveTo(s * 0.09, 0.05); p.bezierCurveTo(s * 0.17, 0.10, s * 0.24, 0.18, s * 0.27, 0.29);
      p.bezierCurveTo(s * 0.19, 0.26, s * 0.11, 0.17, s * 0.05, 0.08); p.closePath();
    }
    return p;
  }
  const FLEUR = fleurPath();
  function drawFleur(cx, cy, size, rot = 0, k = 1) {
    x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(size, size);
    x.fillStyle = gold(-0.3, -0.5, 0.3, 0.5, k); x.fill(FLEUR);
    x.strokeStyle = C.ink; x.lineWidth = 0.028; x.lineJoin = 'round'; x.stroke(FLEUR);
    // 하이라이트 결
    x.strokeStyle = 'rgba(255,248,214,0.85)'; x.lineWidth = 0.014;
    x.beginPath(); x.moveTo(0, -0.44); x.lineTo(0, -0.08); x.stroke();
    x.beginPath(); x.moveTo(0.06, -0.12); x.quadraticCurveTo(0.17, -0.25, 0.25, -0.33); x.stroke();
    x.beginPath(); x.moveTo(-0.06, -0.12); x.quadraticCurveTo(-0.17, -0.25, -0.25, -0.33); x.stroke();
    x.restore();
  }

  /* ── 코너 백합 장식 ── */
  drawFleur(84, 92, 62, -0.06, 0.92);
  drawFleur(428, 92, 62, 0.06, 0.92);
  drawFleur(80, 590, 46, -0.16, 0.86);
  drawFleur(432, 590, 46, 0.16, 0.86);

  /* ── 고딕 방패 경로 ── */
  function shieldPath(cx, top, hw, h) {
    const p = new Path2D();
    p.moveTo(cx - hw, top);
    p.quadraticCurveTo(cx - hw * 0.45, top - h * 0.045, cx, top - h * 0.030);
    p.quadraticCurveTo(cx + hw * 0.45, top - h * 0.045, cx + hw, top);
    p.bezierCurveTo(cx + hw * 1.04, top + h * 0.34, cx + hw * 0.90, top + h * 0.64, cx, top + h);
    p.bezierCurveTo(cx - hw * 0.90, top + h * 0.64, cx - hw * 1.04, top + h * 0.34, cx - hw, top);
    p.closePath();
    return p;
  }
  const SC = { cx: 256, top: 228, hw: 102, h: 256 };
  const SH_OUT = shieldPath(SC.cx, SC.top, SC.hw, SC.h);
  const SH_IN = shieldPath(SC.cx, SC.top + 15, SC.hw - 15, SC.h - 30);

  /* ── 아칸서스 만틀링 (방패 좌우 황금 잎 서포터) — 곡선 척추 + 로브 + 끝 소용돌이 ── */
  function acanthusFrond(bx, by, cx, cy, tx, ty, width, lobes, k = 0.9, curlDir = 1) {
    const N = 96;
    const P = (t) => { const u = 1 - t; return [u * u * bx + 2 * u * t * cx + t * t * tx, u * u * by + 2 * u * t * cy + t * t * ty]; };
    const Tg = (t) => { const u = 1 - t; const dx = 2 * u * (cx - bx) + 2 * t * (tx - cx), dy = 2 * u * (cy - by) + 2 * t * (ty - cy); const L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
    const env = (t) => Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, t)), 0.70)), 0.66);
    const wAt = (t) => width * env(t) * (0.66 + 0.44 * Math.pow(Math.abs(Math.sin(t * Math.PI * lobes)), 0.7));
    // 끝 소용돌이 경로 (척추 연장)
    const [tdx, tdy] = Tg(1);
    const R0 = width * 0.58;
    const ccx = tx - tdy * curlDir * R0, ccy = ty + tdx * curlDir * R0;
    const a0 = Math.atan2(ty - ccy, tx - ccx);
    // 1) 소용돌이 (뒤에 먼저)
    x.save();
    const spiral = (sc) => {
      x.beginPath();
      for (let i = 0; i <= 30; i++) {
        const t = i / 30, a = a0 + curlDir * t * Math.PI * 1.45, rr = R0 * (1 - 0.74 * t) * sc;
        const px = ccx + Math.cos(a) * rr, py = ccy + Math.sin(a) * rr;
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
    };
    x.lineCap = 'round'; x.lineJoin = 'round';
    spiral(1); x.strokeStyle = C.ink; x.lineWidth = width * 0.36 + 4.5; x.stroke();
    spiral(1); x.strokeStyle = gold(ccx - R0, ccy - R0, ccx + R0, ccy + R0, k); x.lineWidth = width * 0.36; x.stroke();
    spiral(0.92); x.strokeStyle = 'rgba(255,246,206,0.7)'; x.lineWidth = 1.8; x.stroke();
    x.restore();
    // 2) 본체 잎
    const p = new Path2D();
    for (let i = 0; i <= N; i++) {
      const t = i / N, [px, py] = P(t), [dx, dy] = Tg(t), w = wAt(t);
      const qx = px - dy * w, qy = py + dx * w;
      i ? p.lineTo(qx, qy) : p.moveTo(qx, qy);
    }
    for (let i = N; i >= 0; i--) {
      const t = i / N, [px, py] = P(t), [dx, dy] = Tg(t), w = wAt(t);
      p.lineTo(px + dy * w, py - dx * w);
    }
    p.closePath();
    x.save();
    x.fillStyle = gold(bx, by, tx, ty, k); x.fill(p);
    // 안쪽 음영(척추 아래쪽 어둡게) → 입체감
    x.save(); x.clip(p);
    const [ndx, ndy] = Tg(0.5);
    const sg = x.createLinearGradient(bx - ndy * width, by + ndx * width, bx + ndy * width, by - ndx * width);
    sg.addColorStop(0, 'rgba(40,24,6,0.34)'); sg.addColorStop(0.45, 'rgba(40,24,6,0)'); sg.addColorStop(1, 'rgba(255,248,214,0.28)');
    x.fillStyle = sg; x.fill(p);
    x.restore();
    x.strokeStyle = C.ink; x.lineWidth = 2.4; x.lineJoin = 'round'; x.stroke(p);
    // 척추 잎맥 (잎 안쪽만)
    x.save(); x.clip(p);
    x.strokeStyle = 'rgba(255,246,206,0.8)'; x.lineWidth = 2.1; x.beginPath();
    for (let i = 4; i <= N - 8; i++) { const [px, py] = P(i / N); i === 4 ? x.moveTo(px, py) : x.lineTo(px, py); }
    x.stroke();
    x.strokeStyle = 'rgba(84,52,12,0.5)'; x.lineWidth = 1.3;
    for (let l = 0; l < lobes; l++) {
      const t0 = (l + 0.5) / lobes; const [px, py] = P(t0), [dx, dy] = Tg(t0);
      x.beginPath(); x.moveTo(px, py); x.lineTo(px - dy * width * 0.95, py + dx * width * 0.95); x.stroke();
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + dy * width * 0.95, py - dx * width * 0.95); x.stroke();
    }
    x.restore();
    x.restore();
  }
  // 좌우 대칭 만틀링 — 방패 뒤에서 바깥으로 흐르며 끝이 소용돌이치는 아칸서스 잎 3쌍
  acanthusFrond(202, 244, 126, 156, 72, 222, 23, 3, 0.94, 1);
  acanthusFrond(190, 330, 104, 296, 52, 372, 24, 3, 0.86, 1);
  acanthusFrond(196, 462, 124, 492, 68, 540, 19, 3, 0.82, -1);
  acanthusFrond(310, 244, 386, 156, 440, 222, 23, 3, 0.94, -1);
  acanthusFrond(322, 330, 408, 296, 460, 372, 24, 3, 0.86, -1);
  acanthusFrond(316, 462, 388, 492, 444, 540, 19, 3, 0.82, 1);

  /* ── 황금 월계수 화환 (위쪽 트임 · 방패 둘레) ── */
  const WR = { cx: 256, cy: 362, r: 146 };
  function laurelBranch(aStart, aEnd, flip) {
    // 줄기
    const pts = [];
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = aStart + (aEnd - aStart) * t;
      pts.push([WR.cx + Math.cos(a) * WR.r, WR.cy + Math.sin(a) * WR.r]);
    }
    // 줄기 (뒤 → 밝은 앞)
    x.save(); x.lineCap = 'round';
    for (const [col, lw] of [[C.ink, 7.5], [C.gM, 4.6], [C.gL, 1.7]]) {
      x.strokeStyle = col; x.lineWidth = lw; x.beginPath();
      pts.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.stroke();
    }
    x.restore();
    // 잎 (줄기에서 양갈래)
    for (let i = 2; i <= n; i++) {
      const t = i / n, a = aStart + (aEnd - aStart) * t;
      const px = WR.cx + Math.cos(a) * WR.r, py = WR.cy + Math.sin(a) * WR.r;
      const tang = a + (aEnd > aStart ? Math.PI / 2 : -Math.PI / 2);
      const sz = 1 - 0.46 * t;
      for (const side of [1, -1]) {
        const la = tang + side * 0.62 * (flip ? -1 : 1);
        const ll = (side > 0 ? 23 : 20) * sz, lw = 8.4 * sz;
        x.save(); x.translate(px, py); x.rotate(la);
        const p = new Path2D();
        p.moveTo(0, 0); p.quadraticCurveTo(ll * 0.45, -lw, ll, 0); p.quadraticCurveTo(ll * 0.45, lw, 0, 0); p.closePath();
        x.fillStyle = gold(0, -lw, ll, lw, 0.8 + 0.2 * (side > 0 ? 1 : 0)); x.fill(p);
        x.strokeStyle = 'rgba(34,20,8,0.85)'; x.lineWidth = 1.5; x.stroke(p);
        x.strokeStyle = 'rgba(255,246,206,0.7)'; x.lineWidth = 1.0; x.beginPath(); x.moveTo(1, 0); x.lineTo(ll * 0.86, 0); x.stroke();
        x.restore();
      }
      // 베리(구슬) — 4개마다
      if (i % 4 === 2) {
        const bx = WR.cx + Math.cos(a) * (WR.r - 4), by = WR.cy + Math.sin(a) * (WR.r - 4);
        const rg = x.createRadialGradient(bx - 2, by - 2.5, 0.5, bx, by, 6);
        rg.addColorStop(0, '#fff8d8'); rg.addColorStop(0.5, C.gB); rg.addColorStop(1, C.gDp);
        x.fillStyle = rg; x.beginPath(); x.arc(bx, by, 5.2, 0, Math.PI * 2); x.fill();
        x.strokeStyle = C.ink; x.lineWidth = 1.2; x.stroke();
      }
    }
  }
  // 왼쪽 가지: 아래(90°) → 왼쪽 위(213°) · 오른쪽 가지: 아래(90°) → 오른쪽 위(-33°)
  laurelBranch(Math.PI * 0.52, Math.PI * 1.19, 1);
  laurelBranch(Math.PI * 0.48, -Math.PI * 0.19, -1);
  // 화환 아래 매듭 구슬
  {
    const kx2 = 256, ky2 = 512;
    const rg3 = x.createRadialGradient(kx2 - 3, ky2 - 3, 1, kx2, ky2, 11);
    rg3.addColorStop(0, C.gW); rg3.addColorStop(0.5, C.gB); rg3.addColorStop(1, C.gDp);
    x.fillStyle = rg3; x.beginPath(); x.arc(kx2, ky2, 10.5, 0, Math.PI * 2); x.fill();
    x.strokeStyle = C.ink; x.lineWidth = 2.4; x.stroke();
    x.strokeStyle = 'rgba(72,46,12,0.6)'; x.lineWidth = 1.6;
    x.beginPath(); x.arc(kx2, ky2, 4.6, 0, Math.PI * 2); x.stroke();
  }

  /* ── 고딕 방패 (4분할 · 사자·백합 · 보석) ── */
  // 금장 테두리(뒤): 바깥 방패 금속
  {
    const rim = gold(SC.cx - SC.hw, SC.top, SC.cx + SC.hw, SC.top + SC.h);
    x.save(); x.fillStyle = rim; x.fill(SH_OUT); x.strokeStyle = C.ink; x.lineWidth = 4; x.lineJoin = 'round'; x.stroke(SH_OUT); x.restore();
    // 테두리 비드(구슬 못) — 방패 외곽선을 따라
    x.save(); x.strokeStyle = 'rgba(58,36,8,0.85)'; x.lineWidth = 3; x.stroke(SH_IN); x.restore();
    // 상단 중앙 사파이어 + 좌우 루비 (테두리 보석)
    const gem = (gx, gy, r, c0, c1, c2) => {
      x.save();
      x.fillStyle = gold(gx - r, gy - r, gx + r, gy + r, 1); x.beginPath(); x.arc(gx, gy, r * 1.42, 0, Math.PI * 2); x.fill();
      x.strokeStyle = C.ink; x.lineWidth = 1.8; x.stroke();
      const rg = x.createRadialGradient(gx - r * 0.32, gy - r * 0.36, r * 0.08, gx, gy, r);
      rg.addColorStop(0, c0); rg.addColorStop(0.42, c1); rg.addColorStop(1, c2);
      x.fillStyle = rg; x.beginPath(); x.arc(gx, gy, r, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(20,10,4,0.8)'; x.lineWidth = 1.4; x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.92)'; x.beginPath(); x.ellipse(gx - r * 0.34, gy - r * 0.38, r * 0.26, r * 0.16, -0.6, 0, Math.PI * 2); x.fill();
      x.restore();
    };
    gem(SC.cx, SC.top + 8, 11, '#cfe6ff', '#2a63d8', '#0b1e5a');
    gem(SC.cx - SC.hw * 0.66, SC.top - 2, 6.4, '#ffd6d0', '#c1202c', '#5a0c14');
    gem(SC.cx + SC.hw * 0.66, SC.top - 2, 6.4, '#ffd6d0', '#c1202c', '#5a0c14');
  }
  // 내부 필드
  x.save(); x.clip(SH_IN);
  {
    const bx = SC.cx - SC.hw, by = SC.top + 15, bw = (SC.hw - 15) * 2, bh = SC.h - 30;
    const mx = SC.cx, my = by + bh * 0.46;
    // 4분할 — 좌상·우하 아주르(백합) / 우상·좌하 궬(사자)
    const azure = (x0, y0, x1, y1) => {
      const gg = x.createLinearGradient(x0, y0, x1, y1);
      gg.addColorStop(0, '#2a4fa4'); gg.addColorStop(0.5, '#16347c'); gg.addColorStop(1, '#0c1f54');
      x.fillStyle = gg; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    const gules = (x0, y0, x1, y1) => {
      const gg = x.createLinearGradient(x0, y0, x1, y1);
      gg.addColorStop(0, '#a82733'); gg.addColorStop(0.5, '#7c1622'); gg.addColorStop(1, '#4c0a13');
      x.fillStyle = gg; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    azure(bx, by, mx, my); gules(mx, by, bx + bw, my);
    gules(bx, my, mx, by + bh); azure(mx, my, bx + bw, by + bh);
    // 미세 다마스크 (필드 위)
    for (let i = 0; i < 180; i++) {
      const px = bx + rnd() * bw, py = by + rnd() * bh;
      x.fillStyle = 'rgba(255,220,160,0.05)'; x.fillRect(px, py, 2, 2);
    }
    // 분할 금장 십자 (수직·수평)
    const bar = (x0, y0, x1, y1) => {
      x.fillStyle = gold(x0 === x1 ? x0 - 7 : x0, y0 === y1 ? y0 - 7 : y0, x0 === x1 ? x0 + 7 : x1, y0 === y1 ? y0 + 7 : y1, 1);
      x.fillRect(x0, y0, x1 - x0, y1 - y0);
      x.strokeStyle = C.ink; x.lineWidth = 1.6; x.strokeRect(x0, y0, x1 - x0, y1 - y0);
    };
    bar(mx - 6.5, by, mx + 6.5, by + bh);
    bar(bx, my - 6.5, bx + bw, my + 6.5);

    // 아주르 분할 — 금빛 백합 (2+1)
    const qf = (qx, qy) => {
      drawFleur(qx, qy - 22, 34, 0, 0.9);
      drawFleur(qx - 22, qy + 10, 30, 0, 0.85);
      drawFleur(qx + 22, qy + 10, 30, 0, 0.85);
    };
    qf(bx + 48, by + 56); qf(mx + 48, my + 54);

    // 람판트 사자 (우상·좌하 궬 분할)
    function drawLion(cx, cy, s, flipX) {
      x.save(); x.translate(cx, cy); x.scale(flipX ? -s : s, s); x.translate(-60, -70);
      const ops = [];
      const limb = (pts, w) => {
        const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]));
        ops.push({ t: 's', p, w });
      };
      const blob = (p) => ops.push({ t: 'f', p });
      const circle = (ccx, ccy, r) => { const p = new Path2D(); p.arc(ccx, ccy, r, 0, Math.PI * 2); return p; };
      // 꼬리 (등 뒤로 말려 올라감)
      limb([[88, 84], [106, 70], [112, 52], [102, 34], [110, 18], [100, 10]], 6.2);
      limb([[104, 16], [96, 22]], 5.0);
      // 몸통 (가슴 → 허벅지)
      blob(new Path2D('M 36 34 C 52 30, 70 46, 84 66 C 94 82, 88 100, 74 98 C 60 96, 44 76, 34 58 C 28 46, 28 36, 36 34 Z'));
      // 허벅지 볼륨
      blob(circle(78, 82, 16));
      // 앞다리 1 (높이 치켜든 앞발)
      limb([[42, 42], [30, 30], [16, 12]], 10.5);
      limb([[16, 12], [9, 8]], 7.6);
      // 앞다리 2 (앞으로 뻗은 앞발)
      limb([[44, 58], [28, 54], [14, 46]], 10.0);
      limb([[14, 46], [8, 43]], 7.2);
      // 뒷다리 1 (디딘 다리)
      limb([[76, 94], [80, 112], [70, 128]], 11.5);
      limb([[70, 128], [58, 132]], 8.4);
      // 뒷다리 2 (내민 다리)
      limb([[66, 92], [52, 108], [42, 124]], 10.5);
      limb([[42, 124], [31, 128]], 7.8);
      // 갈기 (불꽃 모양 빗살)
      const mane = new Path2D();
      const M = [[44, 26], [50, 14], [40, 10], [46, 2], [36, 4], [34, 14], [26, 8], [28, 20], [18, 16], [24, 28], [16, 32], [28, 36], [30, 46], [40, 40], [48, 46], [52, 34]];
      M.forEach((q, i) => i ? mane.lineTo(q[0], q[1]) : mane.moveTo(q[0], q[1])); mane.closePath();
      blob(mane);
      // 머리
      blob(new Path2D('M 30 20 C 38 16, 44 22, 42 30 C 40 38, 30 38, 24 34 L 10 28 L 12 22 L 8 18 L 18 16 L 26 14 Z'));
      // 발톱 (삼각)
      for (const [fx, fy, a] of [[6, 8, 2.5], [10, 6, 2.1], [5, 12, 2.7], [5, 42, 2.8], [6, 46, 2.5], [28, 127, 2.4], [55, 131, 2.4]]) {
        const p = new Path2D(); p.moveTo(fx, fy); p.lineTo(fx - 7, fy - 1.6); p.lineTo(fx - 1, fy + 3.4); p.closePath(); blob(p);
      }
      // 그리기: 외곽선 패스 → 금속 패스
      x.lineJoin = 'round'; x.lineCap = 'round';
      for (const pass of [0, 1]) {
        for (const o of ops) {
          if (o.t === 's') {
            x.strokeStyle = pass ? gold(-40, -40, 120, 140, 1) : C.ink; x.lineWidth = pass ? o.w : o.w + 5.0;
            x.stroke(o.p);
          } else {
            x.fillStyle = pass ? gold(-40, -40, 120, 140, 1) : C.ink; x.fill(o.p);
            x.strokeStyle = pass ? gold(-40, -40, 120, 140, 1) : C.ink; x.lineWidth = pass ? 1.4 : 4.6; x.stroke(o.p);
          }
        }
      }
      // 눈·콧구멍 (어두운 점)
      x.fillStyle = '#2a1808'; x.beginPath(); x.arc(29, 23, 1.8, 0, Math.PI * 2); x.fill();
      // 근육 하이라이트
      x.strokeStyle = 'rgba(255,246,200,0.7)'; x.lineWidth = 1.8;
      x.beginPath(); x.moveTo(42, 40); x.quadraticCurveTo(64, 52, 76, 70); x.stroke();
      x.restore();
    }
    drawLion(302, 296, 0.60, false);
    drawLion(228, 384, 0.47, false);

    // 방패 안쪽 비네트·베벨
    x.save(); x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 14; x.stroke(SH_IN); x.restore();
    const vg = x.createLinearGradient(0, by, 0, by + bh);
    vg.addColorStop(0, 'rgba(255,255,255,0.10)'); vg.addColorStop(0.25, 'rgba(255,255,255,0)'); vg.addColorStop(1, 'rgba(0,0,10,0.30)');
    x.fillStyle = vg; x.fillRect(bx, by, bw, bh);
  }
  x.restore();   // SH_IN 클립 끝

  /* ── 3D 음영 골드 고딕 왕관 + 보석 ── */
  function drawCrown(cx, baseY, w, h) {
    const hw = w / 2;
    // 홍단(벨벳 캡)
    x.save();
    const cap = new Path2D();
    cap.moveTo(cx - hw * 0.78, baseY - 24); cap.quadraticCurveTo(cx - hw * 0.6, baseY - h * 0.82, cx, baseY - h * 0.80);
    cap.quadraticCurveTo(cx + hw * 0.6, baseY - h * 0.82, cx + hw * 0.78, baseY - 24); cap.closePath();
    const cg = x.createLinearGradient(cx - hw, baseY - h, cx + hw, baseY);
    cg.addColorStop(0, '#b02e3a'); cg.addColorStop(0.4, '#7e1622'); cg.addColorStop(0.7, '#5a0d18'); cg.addColorStop(1, '#8e1f2a');
    x.fillStyle = cg; x.fill(cap); x.strokeStyle = C.ink; x.lineWidth = 3; x.stroke(cap);
    // 캡 주름
    x.strokeStyle = 'rgba(40,4,10,0.45)'; x.lineWidth = 2.4;
    for (const t of [-0.45, -0.16, 0.16, 0.45]) { x.beginPath(); x.moveTo(cx + hw * t * 0.6, baseY - h * 0.76); x.quadraticCurveTo(cx + hw * t, baseY - h * 0.45, cx + hw * t * 0.8, baseY - 26); x.stroke(); }
    x.strokeStyle = 'rgba(255,150,150,0.25)'; x.lineWidth = 1.6;
    for (const t of [-0.3, 0.0, 0.3]) { x.beginPath(); x.moveTo(cx + hw * t * 0.6, baseY - h * 0.74); x.quadraticCurveTo(cx + hw * t, baseY - h * 0.45, cx + hw * t * 0.8, baseY - 28); x.stroke(); }
    x.restore();

    // 뒤쪽 아치 (보석 없는 장식 띠)
    x.save();
    for (const s of [-1, 1]) {
      const p = new Path2D();
      p.moveTo(cx + s * hw * 0.92, baseY - 26);
      p.bezierCurveTo(cx + s * hw * 0.86, baseY - h * 0.66, cx + s * hw * 0.36, baseY - h * 0.80, cx, baseY - h * 0.78);
      p.lineWidth = 11;
      x.strokeStyle = C.ink; x.lineWidth = 15; x.lineCap = 'round'; x.stroke(p);
      x.strokeStyle = s < 0 ? gold(cx - hw, baseY - h, cx, baseY, 1) : gold(cx, baseY - h, cx + hw, baseY, 1); x.lineWidth = 10; x.stroke(p);
      x.strokeStyle = 'rgba(255,246,206,0.7)'; x.lineWidth = 2.4; x.stroke(p);
    }
    x.restore();

    // 5개 플뢰롱(백합형 왕관 뾰족장식) — 좌우 대칭
    function fleuron(fx, height, wd, k) {
      const p = new Path2D();
      const ty = baseY - 24;
      p.moveTo(fx - wd, ty);
      p.bezierCurveTo(fx - wd * 0.95, ty - height * 0.42, fx - wd * 0.55, ty - height * 0.60, fx - wd * 0.30, ty - height * 0.34);
      p.bezierCurveTo(fx - wd * 0.30, ty - height * 0.62, fx - wd * 0.16, ty - height * 0.84, fx, ty - height);
      p.bezierCurveTo(fx + wd * 0.16, ty - height * 0.84, fx + wd * 0.30, ty - height * 0.62, fx + wd * 0.30, ty - height * 0.34);
      p.bezierCurveTo(fx + wd * 0.55, ty - height * 0.60, fx + wd * 0.95, ty - height * 0.42, fx + wd, ty);
      p.closePath();
      x.save();
      const gg = x.createLinearGradient(fx - wd, ty - height, fx + wd, ty);
      gg.addColorStop(0, k ? C.gW : C.gL); gg.addColorStop(0.35, k ? C.gL : C.gB); gg.addColorStop(0.68, C.gM); gg.addColorStop(1, C.gDp);
      x.fillStyle = gg; x.fill(p); x.strokeStyle = C.ink; x.lineWidth = 3.0; x.lineJoin = 'round'; x.stroke(p);
      // 중심 능선·하이라이트
      x.strokeStyle = 'rgba(255,250,224,0.85)'; x.lineWidth = 1.8;
      x.beginPath(); x.moveTo(fx, ty - height * 0.90); x.lineTo(fx, ty - height * 0.14); x.stroke();
      x.strokeStyle = 'rgba(80,50,12,0.5)'; x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(fx - wd * 0.18, ty - height * 0.36); x.quadraticCurveTo(fx - wd * 0.52, ty - height * 0.42, fx - wd * 0.66, ty - height * 0.24); x.stroke();
      x.beginPath(); x.moveTo(fx + wd * 0.18, ty - height * 0.36); x.quadraticCurveTo(fx + wd * 0.52, ty - height * 0.42, fx + wd * 0.66, ty - height * 0.24); x.stroke();
      // 끝 구슬
      const pg = x.createRadialGradient(fx - 2.2, ty - height - 4.5, 0.6, fx, ty - height - 2, 6);
      pg.addColorStop(0, '#fffbe8'); pg.addColorStop(0.45, C.gL); pg.addColorStop(1, C.gDp);
      x.fillStyle = pg; x.beginPath(); x.arc(fx, ty - height - 2, 5.2, 0, Math.PI * 2); x.fill();
      x.strokeStyle = C.ink; x.lineWidth = 1.6; x.stroke();
      x.restore();
    }
    fleuron(cx - hw * 0.80, h * 0.42, 13, 0.8);
    fleuron(cx + hw * 0.80, h * 0.42, 13, 0.8);
    fleuron(cx - hw * 0.41, h * 0.66, 16, 0.9);
    fleuron(cx + hw * 0.41, h * 0.66, 16, 0.9);
    fleuron(cx, h * 0.94, 19, 1);

    // 서클릿(머리띠) — 아래쪽 금띠
    x.save();
    const band = new Path2D();
    const bTop = baseY - 27, bBot = baseY;
    band.moveTo(cx - hw, bTop); band.quadraticCurveTo(cx, bTop + 9, cx + hw, bTop);
    band.lineTo(cx + hw * 0.985, bBot - 4); band.quadraticCurveTo(cx, bBot + 7, cx - hw * 0.985, bBot - 4); band.closePath();
    x.fillStyle = goldV(bTop - 6, bBot + 6, 1); x.fill(band); x.strokeStyle = C.ink; x.lineWidth = 3.2; x.stroke(band);
    // 상·하단 구슬 테
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, px = cx - hw + t * 2 * hw, py = bTop + 7.5 - Math.sin(t * Math.PI) * 0 + 4 * Math.sin(t * Math.PI) * 0.5;
      const pyy = bTop + (1 - Math.pow(2 * t - 1, 2)) * 2.2 + 6.5;
      x.fillStyle = C.gL; x.beginPath(); x.arc(px, pyy, 2.7, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(40,24,8,0.7)'; x.lineWidth = 1; x.stroke();
    }
    // 보석 플레이트 (사파이어·루비·에메랄드)
    const gems = [[-0.58, 0.0, '#cfe6ff', '#2a63d8', '#0b1e5a'], [-0.20, 0.0, '#ffd0d0', '#c1202c', '#5a0c14'], [0.20, 0.0, '#ffd0d0', '#c1202c', '#5a0c14'], [0.58, 0.0, '#cfe6ff', '#2a63d8', '#0b1e5a']];
    for (const [t, _, c0, c1, c2] of gems) {
      const gx = cx + t * hw, gy = bTop + 19;
      x.fillStyle = gold(gx - 12, gy - 12, gx + 12, gy + 12); x.beginPath(); x.arc(gx, gy, 12.5, 0, Math.PI * 2); x.fill();
      x.strokeStyle = C.ink; x.lineWidth = 2; x.stroke();
      const rg = x.createRadialGradient(gx - 3.4, gy - 3.6, 0.8, gx, gy, 8.6);
      rg.addColorStop(0, c0); rg.addColorStop(0.45, c1); rg.addColorStop(1, c2);
      x.fillStyle = rg; x.beginPath(); x.arc(gx, gy, 8.4, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(20,10,4,0.8)'; x.lineWidth = 1.4; x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.95)'; x.beginPath(); x.ellipse(gx - 2.8, gy - 3.0, 2.4, 1.5, -0.6, 0, Math.PI * 2); x.fill();
    }
    // 중앙 대형 사파이어(하트)
    x.restore();

    // 꼭대기 피니얼 — 황금 등불(영원한 불꽃) 장식
    const fx0 = 0, fyy = baseY - h * 0.94 - 10;
    x.save();
    const cup = new Path2D(); cup.moveTo(cx - 13, fyy + 2); cup.quadraticCurveTo(cx, fyy + 16, cx + 13, fyy + 2); cup.closePath();
    x.fillStyle = gold(cx - 14, fyy, cx + 14, fyy + 14); x.fill(cup); x.strokeStyle = C.ink; x.lineWidth = 2.4; x.stroke(cup);
    const glow = x.createRadialGradient(cx, fyy - 17, 1, cx, fyy - 17, 34);
    glow.addColorStop(0, 'rgba(255,244,190,0.95)'); glow.addColorStop(0.35, 'rgba(255,200,90,0.55)'); glow.addColorStop(1, 'rgba(255,170,60,0)');
    x.fillStyle = glow; x.beginPath(); x.arc(cx, fyy - 17, 34, 0, Math.PI * 2); x.fill();
    const fl = new Path2D();
    fl.moveTo(cx, fyy - 38); fl.bezierCurveTo(cx + 12, fyy - 24, cx + 11, fyy - 6, cx, fyy - 1);
    fl.bezierCurveTo(cx - 11, fyy - 6, cx - 12, fyy - 24, cx, fyy - 38); fl.closePath();
    const fg = x.createLinearGradient(cx, fyy - 38, cx, fyy);
    fg.addColorStop(0, '#fffbe0'); fg.addColorStop(0.45, '#ffd75e'); fg.addColorStop(1, '#ff8a2a');
    x.fillStyle = fg; x.fill(fl); x.strokeStyle = '#7a3a08'; x.lineWidth = 1.8; x.stroke(fl);
    const fl2 = new Path2D();
    fl2.moveTo(cx, fyy - 26); fl2.bezierCurveTo(cx + 6, fyy - 17, cx + 5, fyy - 6, cx, fyy - 4); fl2.bezierCurveTo(cx - 5, fyy - 6, cx - 6, fyy - 17, cx, fyy - 26); fl2.closePath();
    x.fillStyle = '#fffdf0'; x.fill(fl2);
    x.restore();
  }
  drawCrown(256, 226, 186, 112);

  /* ── 모토 리본 (LUX IN TENEBRIS) ── */
  function ribbon(cx, cy, w, h, text) {
    const hw = w / 2;
    x.save();
    // 뒤쪽 꼬리 (양끝 접힘)
    for (const s of [-1, 1]) {
      const tx = cx + s * (hw - 6);
      const p = new Path2D();
      p.moveTo(tx, cy - h * 0.26); p.lineTo(tx + s * 42, cy - h * 0.34); p.lineTo(tx + s * 32, cy); p.lineTo(tx + s * 44, cy + h * 0.34);
      p.lineTo(tx, cy + h * 0.30); p.closePath();
      x.fillStyle = gold(tx, cy - h * 0.3, tx + s * 44, cy + h * 0.3, 0.72); x.fill(p); x.strokeStyle = C.ink; x.lineWidth = 2.6; x.lineJoin = 'round'; x.stroke(p);
      // 접힘 그늘
      const sg = x.createLinearGradient(tx, cy, tx + s * 26, cy);
      sg.addColorStop(0, 'rgba(50,30,8,0.55)'); sg.addColorStop(1, 'rgba(50,30,8,0)');
      x.fillStyle = sg; x.fill(p);
    }
    // 앞면 띠 (가운데 살짝 휘어짐)
    const f = new Path2D();
    f.moveTo(cx - hw, cy - h * 0.34); f.quadraticCurveTo(cx, cy - h * 0.34 + 12, cx + hw, cy - h * 0.34);
    f.lineTo(cx + hw, cy + h * 0.34); f.quadraticCurveTo(cx, cy + h * 0.34 + 12, cx - hw, cy + h * 0.34); f.closePath();
    const gg = x.createLinearGradient(0, cy - h * 0.4, 0, cy + h * 0.5);
    gg.addColorStop(0, C.gW); gg.addColorStop(0.18, C.gL); gg.addColorStop(0.5, C.gB); gg.addColorStop(0.82, C.gM); gg.addColorStop(1, C.gDp);
    x.fillStyle = gg; x.fill(f); x.strokeStyle = C.ink; x.lineWidth = 3.0; x.lineJoin = 'round'; x.stroke(f);
    // 띠 테두리 필릿
    x.save(); x.clip(f);
    x.strokeStyle = 'rgba(80,50,14,0.75)'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx - hw, cy - h * 0.34 + 6); x.quadraticCurveTo(cx, cy - h * 0.34 + 18, cx + hw, cy - h * 0.34 + 6); x.stroke();
    x.beginPath(); x.moveTo(cx - hw, cy + h * 0.34 - 6); x.quadraticCurveTo(cx, cy + h * 0.34 + 6, cx + hw, cy + h * 0.34 - 6); x.stroke();
    x.restore();
    // 모토 (음각 세리프)
    x.font = '700 21px Georgia, "Times New Roman", "DejaVu Serif", serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(255,246,210,0.55)'; x.fillText(text, cx, cy + 1.4);
    x.fillStyle = '#3a2308'; x.fillText(text, cx, cy - 0.6);
    x.restore();
  }
  ribbon(256, 552, 268, 46, 'LUX IN TENEBRIS');

  x.restore();   // FIELD 클립 끝

  /* ═══ 4. 금술 프린지(술장식) — 꼬리·제비꼬리 가장자리 ═══ */
  const fringeEdge = (A, Bp, outSign, lenBase) => {
    const dx = Bp[0] - A[0], dy = Bp[1] - A[1], L = Math.hypot(dx, dy);
    const ux = dx / L, uy = dy / L;               // 변 방향
    const nx = uy * outSign, ny = -ux * outSign;  // 바깥 법선
    const n = Math.max(4, Math.round(L / 4.6));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, px = A[0] + dx * t, py = A[1] + dy * t;
      const jl = lenBase * (0.72 + 0.5 * rnd());
      const jx = nx * jl * 0.86 + ux * (rnd() - 0.5) * 2.0, jy = ny * jl * 0.86 + 3.2;
      // 그림자 실
      x.strokeStyle = 'rgba(46,28,8,0.95)'; x.lineWidth = 3.4; x.lineCap = 'round';
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + jx, py + jy); x.stroke();
      // 금실
      x.strokeStyle = gold(px, py, px + jx, py + jy, 1); x.lineWidth = 1.9;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + jx, py + jy); x.stroke();
      // 뿌리 구슬
      const rg = x.createRadialGradient(px - 1, py - 1, 0.4, px, py, 3.2);
      rg.addColorStop(0, C.gW); rg.addColorStop(0.6, C.gB); rg.addColorStop(1, C.gDp);
      x.fillStyle = rg; x.beginPath(); x.arc(px, py, 2.7, 0, Math.PI * 2); x.fill();
    }
  };
  // 시계방향: (512,688)→(446,768)→(256,632)→(66,768)→(0,688) — 각 변의 바깥쪽은 outSign +1
  fringeEdge([512, 688], [446, 768], 1, 12);
  fringeEdge([446, 768], [256, 632], 1, 13);
  fringeEdge([256, 632], [66, 768], 1, 13);
  fringeEdge([66, 768], [0, 688], 1, 12);
  // 꼬리 끝 술(태슬) 2기 + 노치 정점 펜던트
  const tassel = (tx, ty, len, big) => {
    x.save();
    x.strokeStyle = 'rgba(46,28,8,0.95)'; x.lineWidth = big ? 9 : 7; x.lineCap = 'round';
    x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx, ty + len * 0.36); x.stroke();
    x.strokeStyle = gold(tx - 8, ty, tx + 8, ty + len * 0.4, 1); x.lineWidth = big ? 6 : 4.6;
    x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx, ty + len * 0.36); x.stroke();
    // 술 머리(구슬)
    const kr = big ? 7.6 : 6;
    const rg = x.createRadialGradient(tx - 2.4, ty + len * 0.40 - 2.6, 0.8, tx, ty + len * 0.40, kr + 1);
    rg.addColorStop(0, C.gW); rg.addColorStop(0.5, C.gB); rg.addColorStop(1, C.gDp);
    x.fillStyle = rg; x.beginPath(); x.arc(tx, ty + len * 0.40, kr, 0, Math.PI * 2); x.fill();
    x.strokeStyle = C.ink; x.lineWidth = 1.8; x.stroke();
    // 술 다발
    for (let i = -4; i <= 4; i++) {
      const sp = i * (big ? 2.1 : 1.7), ln = len * (0.52 + 0.16 * rnd());
      x.strokeStyle = 'rgba(40,24,8,0.9)'; x.lineWidth = 3.6; x.lineCap = 'round';
      x.beginPath(); x.moveTo(tx + sp * 0.5, ty + len * 0.42); x.quadraticCurveTo(tx + sp, ty + len * 0.62, tx + sp * 1.15, ty + len * 0.42 + ln); x.stroke();
      x.strokeStyle = i % 2 ? C.gB : C.gL; x.lineWidth = 2.1;
      x.beginPath(); x.moveTo(tx + sp * 0.5, ty + len * 0.42); x.quadraticCurveTo(tx + sp, ty + len * 0.62, tx + sp * 1.15, ty + len * 0.42 + ln); x.stroke();
    }
    // 매듭 띠
    x.fillStyle = gold(tx - 8, ty + len * 0.30, tx + 8, ty + len * 0.42, 1);
    x.fillRect(tx - (big ? 7 : 5.5), ty + len * 0.32, big ? 14 : 11, 5);
    x.strokeStyle = C.ink; x.lineWidth = 1.4; x.strokeRect(tx - (big ? 7 : 5.5), ty + len * 0.32, big ? 14 : 11, 5);
    x.restore();
  };
  tassel(486, 712, 30, true);
  tassel(26, 712, 30, true);
  // 꼬리 끝 금빛 구슬 마감
  for (const [tx2, ty2] of [[446, 762], [66, 762]]) {
    const rg2 = x.createRadialGradient(tx2 - 2, ty2 - 2, 0.6, tx2, ty2, 6.4);
    rg2.addColorStop(0, C.gW); rg2.addColorStop(0.55, C.gB); rg2.addColorStop(1, C.gDp);
    x.fillStyle = rg2; x.beginPath(); x.arc(tx2, ty2, 6.0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = C.ink; x.lineWidth = 1.8; x.stroke();
  }
  // 노치 정점 — 작은 금빛 매듭 + 술
  tassel(256, 630, 26, false);

  /* ═══ 5. 미세 골드 스파클(글린트) — 왕관 보석 주변 ═══ */
  const spark = (sx, sy, r) => {
    x.save(); x.translate(sx, sy);
    const gr = x.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
    gr.addColorStop(0, 'rgba(255,250,220,0.95)'); gr.addColorStop(0.4, 'rgba(255,230,150,0.45)'); gr.addColorStop(1, 'rgba(255,220,120,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(0, 0, r * 2.2, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fffbe8';
    x.beginPath(); x.moveTo(0, -r); x.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0); x.quadraticCurveTo(r * 0.14, r * 0.14, 0, r); x.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0); x.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r); x.fill();
    x.restore();
  };
  spark(256, 126, 12);
  spark(336, 172, 7);
  spark(180, 190, 6);
  spark(256, 244, 7.5);
}

/* ── PR #990 동일 절차 텍스처 생성 (512×768 RGBA · SRGB · mipmap · ClampToEdge) ── */
export function makeRoyalBannerTexture(opts = {}) {
  const cv = document.createElement('canvas'); cv.width = ROYAL_BANNER_TEX_W; cv.height = ROYAL_BANNER_TEX_H;
  paintRoyalBanner(cv);
  const t = new THREE.CanvasTexture(cv);
  t.name = opts.name || 'arden_royal_banner_map';
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.anisotropy ?? 8;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  t.userData = {
    w: ROYAL_BANNER_TEX_W, h: ROYAL_BANNER_TEX_H, alphaCutout: true, tail: 'swallowtail', fringe: 'gold-bullion tassels', border: 'double antique gold brocade',
    crown: 'gothic gold 3D + gems', crownGems: 4, finial: 'eternal lantern flame', shield: 'quartered gothic escutcheon',
    charges: ['rampant lion', 'fleur-de-lis x3'], wreath: 'gold laurel', mantling: 'acanthus fronds', ribbon: 'LUX IN TENEBRIS', folds: 'velvet damask',
    source: ROYAL_BANNER_SOURCE, indoor: !!opts.indoor, scene: opts.scene || null
  };
  t.needsUpdate = true;
  return t;
}

/* ── PR #990 동일 천 물결 버텍스 셰이더 — 상단(uv.y=1) 크로스바 고정 → 하단으로 갈수록 사인파 파도 + 주름 명암
      실내: amplitude 0.14~0.20 (미세한 공기 흔들림 · 정적 주름 음영 위주) · speed 0.55~0.7 (느린 호흡) ── */
export function applyRoyalBannerCloth(m, waveU, opts = {}) {
  const amplitude = opts.amplitude ?? 1.0;
  const speed = opts.speed ?? 1.0;
  const key = 'arden-banner-cloth-' + (opts.cacheKey || (amplitude < 0.999 ? 'indoor-v1' : 'outdoor-v1'));
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBannerTime = waveU || { value: 0 };
    shader.uniforms.uBannerAmp = { value: amplitude };
    shader.uniforms.uBannerSpd = { value: speed };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBannerTime;\nuniform float uBannerAmp;\nuniform float uBannerSpd;\nvarying float vBannerShade;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float bt = uBannerTime * uBannerSpd;
          float hang = clamp(1.0 - uv.y, 0.0, 1.0);          // 0 = 크로스바에 매단 상단 · 1 = 자유 끝단
          float wgt = pow(hang, 1.32);
          float phase = position.x * 0.42 + position.z * 0.37 + uv.x * 2.4;
          float ph1 = bt * 2.35 + phase * 2.0 + hang * 4.4;
          float w1 = sin(ph1);
          float w2 = sin(bt * 3.9 + uv.x * 7.2 + position.x * 0.9 + position.z * 0.8);
          float w3 = sin(bt * 1.05 + phase * 0.8);
          float belly = sin(uv.x * 3.14159) * (0.050 + 0.030 * w3);   // 가운데가 살짝 부푸는 천
          transformed += normal * ((wgt * (0.085 * w1 + 0.030 * w2) + 0.055 * hang * belly) * uBannerAmp);
          vBannerShade = wgt * (0.55 * cos(ph1) + 0.25 * w2) * clamp(uBannerAmp * 3.0, 0.35, 1.0);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBannerShade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= (1.0 + 0.20 * vBannerShade);');
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  return m;
}

export default Object.freeze({ ROYAL_HERALDRY_MODULE_ID, ROYAL_HERALDRY_VERSION, ROYAL_BANNER_TEX_W, ROYAL_BANNER_TEX_H, ROYAL_BANNER_ASPECT, paintRoyalBanner, makeRoyalBannerTexture, applyRoyalBannerCloth });
