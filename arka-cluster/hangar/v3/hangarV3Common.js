/* 《아르카 성단》 격납고 v3 — 공용 절차 텍스처 · 셰이더 · 지오메트리 유틸 (THREE r147 전용 · 의존성 0)
 *
 *  이 파일은 tools/arka-hangar-v3/ 격리 모듈 전용이다. arka-cluster/ · work/wt-arka-* 를 수정하지 않는다.
 *  모든 텍스처는 CanvasTexture 절차 생성(외부 이미지 0) · transmission 0 · 실광원 ≤ 3.
 *  전역: window.ArkaHangarV3
 */
(function () {
  'use strict';
  var A = window.ArkaHangarV3 = window.ArkaHangarV3 || {};
  A.VERSION = '1.0.0';
  A.DEG = Math.PI / 180;

  /* ── 난수 · 수학 ────────────────────────────────────────────────────────── */
  A.mulberry32 = function (a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  };
  A.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  A.lerp = function (a, b, t) { return a + (b - a) * t; };
  A.lin = function (THREE, hex) { return new THREE.Color(hex).convertSRGBToLinear(); };
  A.V3 = function (THREE, x, y, z) { return new THREE.Vector3(x, y, z); };

  /* ── CanvasTexture ──────────────────────────────────────────────────────── */
  A.canvasTex = function (THREE, w, h, draw, opts) {
    opts = opts || {};
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.anisotropy = opts.aniso || 4;
    if (opts.srgb) t.encoding = THREE.sRGBEncoding;
    if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
    if (opts.name) t.name = opts.name;
    return t;
  };
  A.cloneTex = function (THREE, tex, rx, ry) {
    var t = tex.clone(); t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
    return t;
  };

  /* ── 절차 텍스처 ①: 아이보리 대리석 (황금 세맥) ──────────────────────────── */
  A.texMarbleIvory = function (THREE, seed) {
    return A.canvasTex(THREE, 1024, 1024, function (g, W, H) {
      var rnd = A.mulberry32(seed || 3101);
      var bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f6eddc'); bg.addColorStop(0.42, '#eee1c8'); bg.addColorStop(0.78, '#f2e7d2'); bg.addColorStop(1, '#e3d2b3');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 큰 결(대리석 구름) */
      for (var i = 0; i < 70; i++) {
        var cx = rnd() * W, cy = rnd() * H, r = 50 + rnd() * 190;
        var rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        rg.addColorStop(0, rnd() < 0.5 ? 'rgba(255,250,238,0.20)' : 'rgba(188,158,112,0.10)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      /* 황금빛·회갈색 세맥 */
      for (var v = 0; v < 54; v++) {
        g.beginPath();
        var x = rnd() * W, y = rnd() * H;
        g.moveTo(x, y);
        var ang = rnd() * Math.PI * 2;
        var segs = 10 + (rnd() * 12 | 0);
        for (var s = 0; s < segs; s++) {
          ang += (rnd() - 0.5) * 0.85;
          x += Math.cos(ang) * (22 + rnd() * 52); y += Math.sin(ang) * (16 + rnd() * 36);
          g.lineTo(x, y);
        }
        var gold = rnd() < 0.42;
        g.strokeStyle = gold ? 'rgba(176,132,62,0.16)' : 'rgba(255,252,244,0.34)';
        g.lineWidth = 0.7 + rnd() * (gold ? 2.0 : 3.2); g.stroke();
      }
      /* 미세 결정 노이즈 */
      for (var k = 0; k < 4600; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,252,242' : '120,96,64') + ',' + (rnd() * 0.05).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
      }
    }, { srgb: true, repeat: [1, 1], aniso: 8, name: 'ivoryMarble' });
  };

  /* ── 절차 텍스처 ②: 브러시드 골드 ───────────────────────────────────────── */
  A.texBrushedGold = function (THREE, seed) {
    return A.canvasTex(THREE, 512, 512, function (g, W, H) {
      var rnd = A.mulberry32(seed || 7301);
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#d8b166'); bg.addColorStop(0.5, '#e2bd74'); bg.addColorStop(1, '#cfaa5e');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      for (var i = 0; i < 1400; i++) {
        var y = rnd() * H, x0 = rnd() * W, len = 30 + rnd() * 260;
        g.fillStyle = rnd() < 0.5 ? 'rgba(255,236,176,' + (0.04 + rnd() * 0.11).toFixed(3) + ')' : 'rgba(112,82,30,' + (0.03 + rnd() * 0.09).toFixed(3) + ')';
        g.fillRect(x0, y, len, 0.7 + rnd() * 1.2);
      }
      /* 미세 스크래치(가로) */
      for (var s = 0; s < 90; s++) {
        g.fillStyle = 'rgba(255,244,208,0.10)';
        g.fillRect(rnd() * W, rnd() * H, 40 + rnd() * 140, 0.6);
      }
    }, { srgb: true, repeat: [1, 1], aniso: 8, name: 'brushedGold' });
  };

  /* ── 절차 텍스처 ③: 프로스트 대리석(셀레네 바닥·대좌) ───────────────────── */
  A.texFrostStone = function (THREE, seed) {
    return A.canvasTex(THREE, 1024, 1024, function (g, W, H) {
      var rnd = A.mulberry32(seed || 5202);
      var bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#cfdcea'); bg.addColorStop(0.45, '#b3c6da'); bg.addColorStop(1, '#93abc4');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 서리 결정면(각진 밝은 판) */
      for (var f = 0; f < 90; f++) {
        var fx = rnd() * W, fy = rnd() * H, fr = 26 + rnd() * 96, sides = 4 + (rnd() * 3 | 0), a0 = rnd() * 6.28;
        g.beginPath();
        for (var q = 0; q <= sides; q++) {
          var a = a0 + q / sides * Math.PI * 2, rr = fr * (0.6 + rnd() * 0.5);
          var px = fx + Math.cos(a) * rr, py = fy + Math.sin(a) * rr;
          if (q === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath();
        g.fillStyle = rnd() < 0.55 ? 'rgba(244,250,255,0.13)' : 'rgba(66,98,134,0.10)';
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 0.8; g.stroke();
      }
      /* 빙맥 균열 */
      for (var v = 0; v < 44; v++) {
        g.beginPath();
        var x = rnd() * W, y = rnd() * H, ang = rnd() * 6.28;
        g.moveTo(x, y);
        for (var s = 0; s < 9; s++) {
          ang += (rnd() - 0.5) * 1.1;
          x += Math.cos(ang) * (20 + rnd() * 44); y += Math.sin(ang) * (16 + rnd() * 34);
          g.lineTo(x, y);
        }
        g.strokeStyle = rnd() < 0.55 ? 'rgba(250,253,255,0.30)' : 'rgba(44,74,108,0.22)';
        g.lineWidth = 0.6 + rnd() * 1.9; g.stroke();
      }
      /* 판재 이음매 */
      for (var px = 0; px <= W; px += 256) { g.fillStyle = 'rgba(40,64,94,0.30)'; g.fillRect(px - 1.5, 0, 3, H); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(px + 1.5, 0, 1.5, H); }
      for (var py = 0; py <= H; py += 512) { g.fillStyle = 'rgba(40,64,94,0.24)'; g.fillRect(0, py - 1.5, W, 3); }
      for (var k = 0; k < 4200; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.55 ? '255,255,255' : '34,58,90') + ',' + (rnd() * 0.055).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
      }
    }, { srgb: true, repeat: [1, 1], aniso: 8, name: 'frostStone' });
  };

  /* ── 절차 텍스처 ④: 자정빛 수정 벽면(셀레네) — 2차 다듬기: 각진 수정주 기둥 결 + 깊이 그라디언트 ── */
  A.texNavyCrystal = function (THREE, seed) {
    return A.canvasTex(THREE, 512, 512, function (g, W, H) {
      var rnd = A.mulberry32(seed || 8811);
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#071228'); bg.addColorStop(0.45, '#0c1e40'); bg.addColorStop(0.80, '#0a1832'); bg.addColorStop(1, '#050d1e');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 세로 수정주(柱) 16열 — 밝은 면과 어두운 면이 번갈아 각진 부조 */
      var cols = 16, cw = W / cols;
      for (var c = 0; c < cols; c++) {
        var x0 = c * cw, lit = (c % 3 === 0), dim = (c % 3 === 1);
        var lg = g.createLinearGradient(x0, 0, x0 + cw, 0);
        if (lit) { lg.addColorStop(0, 'rgba(2,6,16,0.30)'); lg.addColorStop(0.30, 'rgba(74,134,206,0.26)'); lg.addColorStop(0.52, 'rgba(140,196,255,0.22)'); lg.addColorStop(0.80, 'rgba(30,72,140,0.18)'); lg.addColorStop(1, 'rgba(2,6,16,0.34)'); }
        else if (dim) { lg.addColorStop(0, 'rgba(2,6,16,0.36)'); lg.addColorStop(0.45, 'rgba(24,58,112,0.20)'); lg.addColorStop(0.75, 'rgba(70,124,190,0.14)'); lg.addColorStop(1, 'rgba(2,6,16,0.38)'); }
        else { lg.addColorStop(0, 'rgba(2,6,16,0.28)'); lg.addColorStop(0.5, 'rgba(46,96,160,0.16)'); lg.addColorStop(1, 'rgba(2,6,16,0.30)'); }
        g.fillStyle = lg; g.fillRect(x0, 0, cw + 0.5, H);
        g.fillStyle = 'rgba(150,205,255,0.20)'; g.fillRect(x0 + cw * (lit ? 0.48 : 0.62), 0, 1.4, H);
        g.fillStyle = 'rgba(0,3,10,0.42)'; g.fillRect(x0, 0, 1.6, H);
      }
      /* 수정 면(각진 삼각 셰이드) — 큰 면 54 + 작은 면 70 */
      for (var i = 0; i < 124; i++) {
        var x = rnd() * W, y = rnd() * H, r = 18 + rnd() * (i < 54 ? 105 : 52), a0 = rnd() * 6.28;
        g.beginPath(); g.moveTo(x, y);
        g.lineTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
        g.lineTo(x + Math.cos(a0 + 1.1 + rnd()) * r * 0.82, y + Math.sin(a0 + 1.1 + rnd()) * r * 0.82);
        g.closePath();
        g.fillStyle = rnd() < 0.46 ? 'rgba(84,148,222,' + (0.05 + rnd() * 0.10).toFixed(3) + ')' : 'rgba(1,5,14,' + (0.10 + rnd() * 0.16).toFixed(3) + ')';
        g.fill();
        g.strokeStyle = rnd() < 0.5 ? 'rgba(160,212,255,0.20)' : 'rgba(88,150,222,0.14)'; g.lineWidth = 0.7; g.stroke();
      }
      /* 빙결 세로 결(수정 성장 줄기) */
      for (var s = 0; s < 150; s++) {
        var sx = rnd() * W, sy = rnd() * H, sl = 40 + rnd() * 170;
        var lgv = g.createLinearGradient(0, sy, 0, sy + sl);
        lgv.addColorStop(0, 'rgba(160,214,255,0.16)'); lgv.addColorStop(1, 'rgba(160,214,255,0)');
        g.fillStyle = lgv; g.fillRect(sx, sy, 1 + rnd() * 1.6, sl);
      }
      /* 수평 석재 줄눈(아래쪽 3줄 — 벽 하부 구조) */
      [0.62, 0.78, 0.92].forEach(function (v) {
        g.fillStyle = 'rgba(0,4,12,0.32)'; g.fillRect(0, H * v, W, 2.5);
        g.fillStyle = 'rgba(140,196,250,0.14)'; g.fillRect(0, H * v + 2.5, W, 1.2);
      });
      for (var k = 0; k < 1800; k++) {
        g.fillStyle = 'rgba(190,225,255,' + (rnd() * 0.08).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1, 1 + rnd());
      }
    }, { srgb: true, repeat: [1, 1], aniso: 4, name: 'navyCrystal' });
  };

  /* ── 절차 텍스처 ④-b: 아이스 크리스털(각진 기둥·결정 샤드) — 깊은 네이비→아이스 그라디언트 + 은빛 결 ── */
  A.texIceCrystal = function (THREE, seed) {
    return A.canvasTex(THREE, 512, 512, function (g, W, H) {
      var rnd = A.mulberry32(seed || 4137);
      var bg = g.createLinearGradient(0, 0, W, 0);
      bg.addColorStop(0.0, '#081c44'); bg.addColorStop(0.16, '#1c529c'); bg.addColorStop(0.34, '#63aef0');
      bg.addColorStop(0.50, '#c7e6ff'); bg.addColorStop(0.66, '#5aa2e4'); bg.addColorStop(0.84, '#1a4c96'); bg.addColorStop(1.0, '#071a40');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 길게 자란 결정 면(대각선 셰이드) */
      for (var i = 0; i < 70; i++) {
        var x = rnd() * W, y = rnd() * H, w2 = 20 + rnd() * 90, h2 = 90 + rnd() * 300, skew = (rnd() - 0.5) * 90;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + w2, y); g.lineTo(x + w2 + skew, y + h2); g.lineTo(x + skew, y + h2); g.closePath();
        g.fillStyle = rnd() < 0.5 ? 'rgba(226,244,255,' + (0.04 + rnd() * 0.10).toFixed(3) + ')' : 'rgba(4,16,44,' + (0.06 + rnd() * 0.14).toFixed(3) + ')';
        g.fill();
        g.strokeStyle = rnd() < 0.55 ? 'rgba(224,244,255,0.22)' : 'rgba(10,32,74,0.28)'; g.lineWidth = 0.8; g.stroke();
      }
      /* 은빛 이음선(결정 경계) */
      for (var s = 0; s < 34; s++) {
        var sx = rnd() * W, sy = rnd() * H, len = 60 + rnd() * 240, ang = (rnd() < 0.5 ? 0.12 : -0.12) + (rnd() - 0.5) * 0.10;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(ang) * len * 0.35, sy + len); g.strokeStyle = 'rgba(236,248,255,' + (0.16 + rnd() * 0.26).toFixed(3) + ')'; g.lineWidth = 0.8 + rnd() * 1.4; g.stroke();
      }
      /* 수평 미세 균열 */
      for (var c = 0; c < 26; c++) {
        var cy = rnd() * H, cx = rnd() * W, cl = 30 + rnd() * 120;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + cl, cy + (rnd() - 0.5) * 8);
        g.strokeStyle = 'rgba(232,248,255,' + (0.10 + rnd() * 0.16).toFixed(3) + ')'; g.lineWidth = 0.7; g.stroke();
      }
      for (var k = 0; k < 2400; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.6 ? '236,248,255' : '6,20,50') + ',' + (rnd() * 0.07).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd(), 1 + rnd() * 2);
      }
    }, { srgb: true, repeat: [1, 1], aniso: 4, name: 'iceCrystal' });
  };

  /* ── 절차 텍스처 ④-c: 셀레네 크리스털 볼트 천정(스프링 네이비 → 능선 아이스 발광) ── */
  A.texIceVault = function (THREE, seed) {
    return A.canvasTex(THREE, 1024, 512, function (g, W, H) {
      var rnd = A.mulberry32(seed || 6157);
      /* 캔버스 x = 볼트 단면 u (0 = 벽 스프링 어두운 네이비 → 1 = 중심 능선 밝은 아이스) */
      var bg = g.createLinearGradient(0, 0, W, 0);
      bg.addColorStop(0.00, '#081a38'); bg.addColorStop(0.22, '#113468'); bg.addColorStop(0.52, '#2c6aa8');
      bg.addColorStop(0.78, '#62a4dc'); bg.addColorStop(0.94, '#9ed2f8'); bg.addColorStop(1.00, '#c4e8ff');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 결정 판넬 셰이드(길쭉한 사선 다각형) — 캔버스 y = 볼트 길이 방향 */
      for (var i = 0; i < 130; i++) {
        var x = rnd() * W, y = rnd() * H, w2 = 26 + rnd() * 130, h2 = 60 + rnd() * 200, sk = (rnd() - 0.5) * 120;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + w2, y); g.lineTo(x + w2 + sk, y + h2); g.lineTo(x + sk, y + h2); g.closePath();
        g.fillStyle = rnd() < 0.5 ? 'rgba(210,236,255,' + (0.03 + rnd() * 0.09).toFixed(3) + ')' : 'rgba(4,20,52,' + (0.04 + rnd() * 0.11).toFixed(3) + ')';
        g.fill();
        g.strokeStyle = rnd() < 0.5 ? 'rgba(220,242,255,0.20)' : 'rgba(12,40,86,0.26)'; g.lineWidth = 0.8; g.stroke();
      }
      /* 볼트 단면 줄눈(벽→능선 방향으로 뻗는 리브 홈) — y 방향 반복 경계에 은빛 선 */
      [0, 0.25, 0.5, 0.75].forEach(function (v) {
        var y = v * H;
        g.fillStyle = 'rgba(6,20,48,0.40)'; g.fillRect(0, y, W, 4);
        g.fillStyle = 'rgba(214,240,255,0.20)'; g.fillRect(0, y + 4, W, 1.6);
      });
      /* 스프링 쪽 수평 은빛 몰딩 밴드 (x≈0.05, 0.12) */
      [0.045, 0.11].forEach(function (u) {
        var x = u * W; g.fillStyle = 'rgba(200,232,255,0.34)'; g.fillRect(x, 0, 5, H); g.fillStyle = 'rgba(4,14,36,0.4)'; g.fillRect(x + 5, 0, 3, H);
      });
      /* 별가루(서리 결정) */
      for (var s = 0; s < 90; s++) {
        var sx = rnd() * W, sy = rnd() * H, l = 14 + rnd() * 70;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (rnd() - 0.5) * 12, sy + l);
        g.strokeStyle = 'rgba(230,248,255,' + (0.08 + rnd() * 0.16).toFixed(3) + ')'; g.lineWidth = 0.8; g.stroke();
      }
      for (var k = 0; k < 1600; k++) {
        g.fillStyle = 'rgba(226,244,255,' + (rnd() * 0.09).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd(), 1 + rnd());
      }
    }, { srgb: true, repeat: [1, 1], aniso: 4, name: 'iceVault' });
  };

  /* ── 절차 텍스처 ④-d: 셀레네 빙하 창(발광 납유리 격자) ──────────────────── */
  A.texIceWindow = function (THREE) {
    return A.canvasTex(THREE, 256, 512, function (g, W, H) {
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0.0, '#a6d8ff'); bg.addColorStop(0.30, '#5fa9e8'); bg.addColorStop(0.62, '#3d84cc'); bg.addColorStop(0.86, '#2b68ac'); bg.addColorStop(1.0, '#1b4a86');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      var rg = g.createRadialGradient(W * 0.5, H * 0.42, 6, W * 0.5, H * 0.45, H * 0.55);
      rg.addColorStop(0, 'rgba(236,248,255,0.95)'); rg.addColorStop(0.35, 'rgba(180,224,255,0.55)'); rg.addColorStop(1, 'rgba(90,160,230,0)');
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
      /* 다이아몬드 납유리 격자 */
      g.strokeStyle = 'rgba(8,26,58,0.72)'; g.lineWidth = 4;
      var step = 34;
      for (var x = -H; x < W + H; x += step) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H, H); g.stroke();
        g.beginPath(); g.moveTo(x + H, 0); g.lineTo(x, H); g.stroke();
      }
      g.strokeStyle = 'rgba(220,242,255,0.30)'; g.lineWidth = 1.2;
      for (var x2 = -H; x2 < W + H; x2 += step) {
        g.beginPath(); g.moveTo(x2 + 2, 0); g.lineTo(x2 + H + 2, H); g.stroke();
      }
      /* 중앙 첨두 창살 */
      g.strokeStyle = 'rgba(214,238,255,0.75)'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(W * 0.5, 10); g.lineTo(W * 0.5, H - 10); g.stroke();
      g.beginPath(); g.moveTo(10, H * 0.55); g.lineTo(W - 10, H * 0.55); g.stroke();
      /* 프로스트 디테일 */
      var rnd = A.mulberry32(7711);
      for (var s = 0; s < 120; s++) {
        g.fillStyle = 'rgba(236,248,255,' + (rnd() * 0.28).toFixed(2) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 3);
      }
      /* 외곽 비네트 */
      var vg = g.createLinearGradient(0, 0, W, 0);
      vg.addColorStop(0, 'rgba(4,14,36,0.42)'); vg.addColorStop(0.14, 'rgba(4,14,36,0)'); vg.addColorStop(0.86, 'rgba(4,14,36,0)'); vg.addColorStop(1, 'rgba(4,14,36,0.42)');
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
    }, { srgb: true, name: 'iceWindow' });
  };

  /* ── 절차 텍스처 ⑤: 돔 내벽 대리석(아래→위: 아이보리 → 천창 황금광) ───────── */
  A.texDomeMarble = function (THREE, seed) {
    return A.canvasTex(THREE, 1024, 512, function (g, W, H) {
      var rnd = A.mulberry32(seed || 6105);
      var bg = g.createLinearGradient(0, 0, 0, H); /* canvas y=0 = uv v=1(꼭대기) */
      bg.addColorStop(0.0, '#ffe9b4'); bg.addColorStop(0.14, '#ffd88f'); bg.addColorStop(0.40, '#d7b784');
      bg.addColorStop(0.72, '#a1855f'); bg.addColorStop(1.0, '#7d6849');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 경선 패널 이음매 24 */
      for (var i = 0; i <= 24; i++) {
        var x = i / 24 * W;
        g.fillStyle = 'rgba(112,84,44,0.34)'; g.fillRect(x - 1.4, 0, 2.8, H);
        g.fillStyle = 'rgba(255,250,232,0.34)'; g.fillRect(x + 1.6, 0, 1.6, H);
      }
      /* 위도 띠 3 */
      [0.20, 0.46, 0.72].forEach(function (v) {
        var y = (1 - v) * H;
        g.fillStyle = 'rgba(112,84,44,0.30)'; g.fillRect(0, y - 1.5, W, 3);
      });
      /* 결 */
      for (var v2 = 0; v2 < 40; v2++) {
        var x0 = rnd() * W, y0 = rnd() * H, ang = (rnd() - 0.5) * 1.4, len = 30 + rnd() * 90;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(ang) * len * 2, y0 + Math.sin(ang) * len);
        g.strokeStyle = rnd() < 0.5 ? 'rgba(255,248,228,0.22)' : 'rgba(150,112,60,0.14)';
        g.lineWidth = 0.7 + rnd() * 2; g.stroke();
      }
      for (var k = 0; k < 2200; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,248,226' : '110,80,44') + ',' + (rnd() * 0.05).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
      }
    }, { srgb: true, repeat: [1, 1], aniso: 8, name: 'domeMarble' });
  };

  /* ── 절차 텍스처 ⑥: 고딕 창 glowing tracery (따뜻한 아우렐리온) ──────────── */
  A.texWarmWindow = function (THREE) {
    return A.canvasTex(THREE, 256, 448, function (g, W, H) {
      var r = g.createRadialGradient(W * 0.5, H * 0.42, 8, W * 0.5, H * 0.5, H * 0.62);
      r.addColorStop(0, '#fffbee'); r.addColorStop(0.34, '#ffe9b8'); r.addColorStop(0.72, '#ffc978'); r.addColorStop(1, '#d98f4a');
      g.fillStyle = r; g.fillRect(0, 0, W, H);
      /* 창살(tracery) 어두운 실루엣 */
      g.strokeStyle = 'rgba(74,40,14,0.72)'; g.fillStyle = 'rgba(74,40,14,0.72)';
      g.lineWidth = 7; g.strokeRect(5, 5, W - 10, H - 10);
      g.fillRect(W / 2 - 3.5, 8, 7, H - 16);
      [0.34, 0.58, 0.80].forEach(function (v) { g.fillRect(6, H * v - 3, W - 12, 6); });
      /* 아치 창살 2 */
      g.lineWidth = 6;
      [0.27, 0.73].forEach(function (u) {
        g.beginPath(); g.arc(W * u, H * 0.235, W * 0.175, Math.PI, 0); g.stroke();
        g.beginPath(); g.moveTo(W * (u - 0.175), H * 0.235); g.lineTo(W * (u - 0.175), H * 0.34); g.stroke();
        g.beginPath(); g.moveTo(W * (u + 0.175), H * 0.235); g.lineTo(W * (u + 0.175), H * 0.34); g.stroke();
      });
      g.beginPath(); g.arc(W * 0.5, H * 0.115, W * 0.13, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(W * 0.5, H * 0.115, W * 0.055, 0, Math.PI * 2); g.stroke();
    }, { srgb: true, name: 'warmWindow' });
  };

  /* ── 절차 텍스처 ⑦: 1호기 진홍 왕실 문장 기치 (512×2048) ────────────────── */
  A.texBannerAurelion = function (THREE) {
    return A.canvasTex(THREE, 512, 2048, function (g, W, H) {
      var rnd = A.mulberry32(9001);
      /* 진홍 벨벳 바탕 */
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#5e0813'); bg.addColorStop(0.16, '#8d0f1e'); bg.addColorStop(0.55, '#9c1324');
      bg.addColorStop(0.86, '#7d0d1b'); bg.addColorStop(1, '#560711');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 직조 위브 */
      for (var y = 0; y < H; y += 4) { g.fillStyle = 'rgba(0,0,0,' + (y % 8 ? 0.05 : 0.02) + ')'; g.fillRect(0, y, W, 1.5); }
      for (var x = 0; x < W; x += 4) { g.fillStyle = 'rgba(255,190,170,0.028)'; g.fillRect(x, 0, 1.2, H); }
      /* 벨벳 주름 음영 */
      [0.12, 0.30, 0.5, 0.70, 0.88].forEach(function (u, i) {
        var gx = u * W, gw = W * 0.085;
        var lg = g.createLinearGradient(gx - gw, 0, gx + gw, 0);
        var dark = (i % 2 === 0);
        lg.addColorStop(0, 'rgba(0,0,0,0)');
        lg.addColorStop(0.5, dark ? 'rgba(20,0,4,0.30)' : 'rgba(255,120,110,0.10)');
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = lg; g.fillRect(gx - gw, 0, gw * 2, H);
      });
      /* 매다는 윗부분 그늘 */
      var tg = g.createLinearGradient(0, 0, 0, 150);
      tg.addColorStop(0, 'rgba(0,0,0,0.55)'); tg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = tg; g.fillRect(0, 0, W, 150);

      function goldStroke(style, lw) { g.strokeStyle = style; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round'; }
      var GOLD = '#e3bb62', GOLD_HI = '#ffe9ae', GOLD_DK = '#9d7428';
      /* 금 테두리 */
      goldStroke(GOLD, 12); g.strokeRect(16, 16, W - 32, H - 32);
      goldStroke(GOLD_HI, 3); g.strokeRect(28, 28, W - 56, H - 56);
      goldStroke(GOLD_DK, 5); g.strokeRect(40, 40, W - 80, H - 80);
      /* 세로 핀스트라이프 */
      goldStroke('rgba(227,187,98,0.75)', 4);
      [64, W - 64].forEach(function (px) { g.beginPath(); g.moveTo(px, 150); g.lineTo(px, H - 150); g.stroke(); });

      /* 상단 금 술(프린지) */
      for (var fx = 24; fx < W - 24; fx += 10) {
        var fg = g.createLinearGradient(0, 44, 0, 124);
        fg.addColorStop(0, '#f8dc94'); fg.addColorStop(1, '#a9802e');
        g.fillStyle = fg; g.fillRect(fx, 44, 5.5, 78);
      }
      g.fillStyle = '#c99c46'; g.fillRect(22, 40, W - 44, 14);

      /* 상단 소형 왕관 */
      function crown(cx, cy, s, col) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(cx - s, cy + s * 0.55);
        g.lineTo(cx - s * 1.12, cy - s * 0.34);
        g.lineTo(cx - s * 0.5, cy + s * 0.08);
        g.lineTo(cx, cy - s * 0.62);
        g.lineTo(cx + s * 0.5, cy + s * 0.08);
        g.lineTo(cx + s * 1.12, cy - s * 0.34);
        g.lineTo(cx + s, cy + s * 0.55);
        g.closePath(); g.fill();
        g.fillRect(cx - s, cy + s * 0.55, s * 2, s * 0.28);
      }
      crown(W / 2, 190, 44, GOLD);

      /* 중앙 태양 문장 (emblem) */
      function sun(cx, cy, R, rays) {
        /* 광선 16: 긴 직선 8 + 짧은 물결 8 */
        for (var i = 0; i < 16; i++) {
          var a = i / 16 * Math.PI * 2;
          var longRay = (i % 2 === 0);
          var r1 = R * 1.16, r2 = R * (longRay ? 1.95 : 1.58);
          var wHalf = (longRay ? 0.085 : 0.070);
          g.beginPath();
          g.moveTo(cx + Math.cos(a - wHalf * 0.55) * r1, cy + Math.sin(a - wHalf * 0.55) * r1);
          g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          g.lineTo(cx + Math.cos(a + wHalf * 0.55) * r1, cy + Math.sin(a + wHalf * 0.55) * r1);
          g.closePath();
          var rg = g.createLinearGradient(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          rg.addColorStop(0, longRay ? '#f6d888' : '#e8bf62'); rg.addColorStop(1, '#b48531');
          g.fillStyle = rg; g.fill();
        }
        /* 원판 */
        var dg = g.createRadialGradient(cx - R * 0.16, cy - R * 0.18, R * 0.06, cx, cy, R * 1.06);
        dg.addColorStop(0, '#fff4cc'); dg.addColorStop(0.5, '#eec56c'); dg.addColorStop(1, '#a87a2c');
        g.beginPath(); g.arc(cx, cy, R * 1.06, 0, Math.PI * 2); g.fillStyle = dg; g.fill();
        goldStroke('#fff0be', R * 0.075); g.beginPath(); g.arc(cx, cy, R * 0.98, 0, Math.PI * 2); g.stroke();
        goldStroke('#8a6420', R * 0.05); g.beginPath(); g.arc(cx, cy, R * 0.80, 0, Math.PI * 2); g.stroke();
        /* 내부 왕관 문양 */
        crown(cx, cy + R * 0.10, R * 0.42, '#8e6520');
        /* 둘레 작은 점 24 */
        for (var d = 0; d < 24; d++) {
          var da = d / 24 * Math.PI * 2;
          g.beginPath(); g.arc(cx + Math.cos(da) * R * 1.44, cy + Math.sin(da) * R * 1.44, R * 0.045, 0, Math.PI * 2);
          g.fillStyle = GOLD; g.fill();
        }
      }
      /* 큰 문장 */
      sun(W / 2, 760, 92, 16);
      goldStroke('rgba(255,232,170,0.6)', 4);
      g.beginPath(); g.arc(W / 2, 760, 232, 0, Math.PI * 2); g.stroke();
      goldStroke('rgba(227,187,98,0.45)', 2);
      g.beginPath(); g.arc(W / 2, 760, 246, 0, Math.PI * 2); g.stroke();

      /* 아래 보조 문양 — 별과 초승달 없는 태양 계열 3연 별 */
      function star(cx, cy, r, col) {
        g.fillStyle = col; g.beginPath();
        for (var i = 0; i < 8; i++) {
          var a = i / 8 * Math.PI * 2 - Math.PI / 2, rr = (i % 2 === 0) ? r : r * 0.36;
          if (i === 0) g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        g.closePath(); g.fill();
      }
      star(W / 2, 1110, 30, GOLD_HI);
      star(W / 2 - 92, 1178, 17, GOLD); star(W / 2 + 92, 1178, 17, GOLD);
      star(W / 2, 1258, 22, GOLD);
      goldStroke('rgba(227,187,98,0.55)', 3);
      g.beginPath(); g.moveTo(W / 2, 1300); g.lineTo(W / 2, 1780); g.stroke();

      /* 하단 금 술 + 끝단 */
      for (var fx2 = 24; fx2 < W - 24; fx2 += 10) {
        var fg2 = g.createLinearGradient(0, H - 118, 0, H - 42);
        fg2.addColorStop(0, '#a9802e'); fg2.addColorStop(1, '#f8dc94');
        g.fillStyle = fg2; g.fillRect(fx2, H - 118, 5.5, 76);
      }
      g.fillStyle = '#c99c46'; g.fillRect(22, H - 54, W - 44, 14);
      /* 미세 아이라이크 노이즈(벨벳) */
      for (var k = 0; k < 5200; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,180,160' : '30,0,6') + ',' + (rnd() * 0.05).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1.4, 1.4);
      }
    }, { srgb: true, name: 'bannerAurelion' });
  };

  /* ── 절차 텍스처 ⑧: 2호기 자정빛 초승달 기치 (512×2048) ─────────────────── */
  A.texBannerSelene = function (THREE) {
    return A.canvasTex(THREE, 512, 2048, function (g, W, H) {
      var rnd = A.mulberry32(9002);
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#050f24'); bg.addColorStop(0.2, '#0b1d44'); bg.addColorStop(0.55, '#12306b');
      bg.addColorStop(0.86, '#0b1f48'); bg.addColorStop(1, '#050f22');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      for (var y = 0; y < H; y += 4) { g.fillStyle = 'rgba(0,0,0,' + (y % 8 ? 0.055 : 0.02) + ')'; g.fillRect(0, y, W, 1.5); }
      for (var x = 0; x < W; x += 4) { g.fillStyle = 'rgba(170,215,255,0.03)'; g.fillRect(x, 0, 1.2, H); }
      [0.12, 0.30, 0.5, 0.70, 0.88].forEach(function (u, i) {
        var gx = u * W, gw = W * 0.085;
        var lg = g.createLinearGradient(gx - gw, 0, gx + gw, 0);
        lg.addColorStop(0, 'rgba(0,0,0,0)');
        lg.addColorStop(0.5, i % 2 === 0 ? 'rgba(0,4,18,0.34)' : 'rgba(120,180,255,0.10)');
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = lg; g.fillRect(gx - gw, 0, gw * 2, H);
      });
      var tg = g.createLinearGradient(0, 0, 0, 150);
      tg.addColorStop(0, 'rgba(0,0,0,0.58)'); tg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = tg; g.fillRect(0, 0, W, 150);

      var SIL = '#cfdff2', SIL_HI = '#f2f8ff', SIL_DK = '#7f97b8', ICE = '#8fc6f4';
      /* 은 테두리 */
      g.strokeStyle = SIL; g.lineWidth = 11; g.strokeRect(16, 16, W - 32, H - 32);
      g.strokeStyle = SIL_HI; g.lineWidth = 3; g.strokeRect(28, 28, W - 56, H - 56);
      g.strokeStyle = SIL_DK; g.lineWidth = 5; g.strokeRect(40, 40, W - 80, H - 80);
      g.strokeStyle = 'rgba(207,223,242,0.7)'; g.lineWidth = 4;
      [64, W - 64].forEach(function (px) { g.beginPath(); g.moveTo(px, 150); g.lineTo(px, H - 150); g.stroke(); });

      /* 상단 은 술 */
      for (var fx = 24; fx < W - 24; fx += 10) {
        var fg = g.createLinearGradient(0, 44, 0, 124);
        fg.addColorStop(0, '#f4f9ff'); fg.addColorStop(1, '#8098ba');
        g.fillStyle = fg; g.fillRect(fx, 44, 5.5, 78);
      }
      g.fillStyle = '#b9cbe0'; g.fillRect(22, 40, W - 44, 14);

      /* 초승달 문장 */
      function crescent(cx, cy, R, col) {
        g.save();
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = col; g.fill();
        g.globalCompositeOperation = 'destination-out';
        g.beginPath(); g.arc(cx + R * 0.42, cy - R * 0.18, R * 0.84, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      function crescentOnDark(cx, cy, R, col, cutCol) {
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = col; g.fill();
        g.beginPath(); g.arc(cx + R * 0.40, cy - R * 0.17, R * 0.84, 0, Math.PI * 2); g.fillStyle = cutCol; g.fill();
      }
      function star(cx, cy, r, col, pts) {
        g.fillStyle = col; g.beginPath();
        pts = pts || 4;
        var n = pts * 1;
        for (var i = 0; i < n; i++) {
          var a = i / n * Math.PI * 2 - Math.PI / 2, rr = (i % 2 === 0) ? r : r * 0.34;
          if (i === 0) g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        g.closePath(); g.fill();
      }
      /* 상단 작은 초승달 */
      var cg = g.createLinearGradient(W / 2 - 60, 150, W / 2 + 60, 300);
      cg.addColorStop(0, SIL_HI); cg.addColorStop(1, '#8fb4dc');
      crescentOnDark(W / 2 - 8, 220, 52, '#d7e6f8', '#0a1a3c');
      star(W / 2 + 30, 208, 15, SIL_HI, 4);

      /* 큰 초승달 문장 (중앙) */
      g.save();
      g.shadowColor = 'rgba(150,205,255,0.55)'; g.shadowBlur = 26;
      crescentOnDark(W / 2 - 22, 700, 132, '#e2eefc', '#12306b');
      g.restore();
      /* 초승달 안쪽 어두운 원은 바탕색과 살짝 다르게 — 문장 원판 링 */
      g.strokeStyle = 'rgba(190,222,250,0.62)'; g.lineWidth = 4;
      g.beginPath(); g.arc(W / 2, 700, 210, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(143,198,244,0.40)'; g.lineWidth = 2;
      g.beginPath(); g.arc(W / 2, 700, 228, 0, Math.PI * 2); g.stroke();
      /* 별들 */
      star(W / 2 + 72, 648, 36, SIL_HI, 4);
      star(W / 2 + 118, 730, 17, ICE, 4);
      star(W / 2 - 40, 560, 15, SIL, 4);
      star(W / 2 + 10, 800, 13, SIL, 4);
      for (var st = 0; st < 22; st++) {
        var sa = rnd() * 6.28, sr = 40 + rnd() * 180;
        if (Math.abs(sr - 190) < 26) continue;
        g.beginPath(); g.arc(W / 2 + Math.cos(sa) * sr, 700 + Math.sin(sa) * sr, 1.6 + rnd() * 2.4, 0, 6.28);
        g.fillStyle = 'rgba(214,235,255,' + (0.35 + rnd() * 0.5).toFixed(2) + ')'; g.fill();
      }
      /* 중단 별자리 라인 */
      g.strokeStyle = 'rgba(190,222,250,0.5)'; g.lineWidth = 3;
      g.beginPath();
      g.moveTo(W / 2, 980); g.lineTo(W / 2 - 84, 1080); g.lineTo(W / 2 + 8, 1180); g.lineTo(W / 2 + 96, 1110); g.lineTo(W / 2, 980);
      g.stroke();
      [[W / 2, 980, 18], [W / 2 - 84, 1080, 14], [W / 2 + 8, 1180, 20], [W / 2 + 96, 1110, 14]].forEach(function (p) { star(p[0], p[1], p[2], SIL_HI, 4); });
      /* 하단 빙결 세로 결 */
      for (var i2 = 0; i2 < 9; i2++) {
        var xx = 110 + i2 * 36;
        var lg2 = g.createLinearGradient(0, 1330, 0, 1840);
        lg2.addColorStop(0, 'rgba(160,210,255,0)'); lg2.addColorStop(0.4, 'rgba(160,210,255,0.34)'); lg2.addColorStop(1, 'rgba(160,210,255,0)');
        g.fillStyle = lg2; g.beginPath(); g.moveTo(xx, 1330); g.lineTo(xx + 20, 1480); g.lineTo(xx - 6, 1680); g.lineTo(xx + 10, 1840); g.lineTo(xx - 4, 1840); g.lineTo(xx - 22, 1680); g.lineTo(xx + 2, 1480); g.closePath(); g.fill();
      }
      /* 하단 은 술 */
      for (var fx2 = 24; fx2 < W - 24; fx2 += 10) {
        var fg2 = g.createLinearGradient(0, H - 118, 0, H - 42);
        fg2.addColorStop(0, '#8098ba'); fg2.addColorStop(1, '#f4f9ff');
        g.fillStyle = fg2; g.fillRect(fx2, H - 118, 5.5, 76);
      }
      g.fillStyle = '#b9cbe0'; g.fillRect(22, H - 54, W - 44, 14);
      for (var k = 0; k < 5200; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '190,225,255' : '0,6,24') + ',' + (rnd() * 0.05).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1.4, 1.4);
      }
    }, { srgb: true, name: 'bannerSelene' });
  };

  /* ── 절차 텍스처 ⑪: 아우렐리온 드럼 벽면 — 아케이드 음영·석재 줄눈·촛불 반사 (2차 다듬기) ── */
  A.texTempleWallArcade = function (THREE, seed) {
    return A.canvasTex(THREE, 1024, 512, function (g, W, H) {
      var rnd = A.mulberry32(seed || 8241);
      /* 바탕: 아래는 따뜻한 촛불 반사, 위로 갈수록 차가운 석재 그늘 */
      var bg = g.createLinearGradient(0, H, 0, 0);
      bg.addColorStop(0.00, '#6b5133'); bg.addColorStop(0.16, '#87683f'); bg.addColorStop(0.46, '#9c7c4e');
      bg.addColorStop(0.78, '#8a6d45'); bg.addColorStop(1.00, '#6a5234');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 석재 줄눈(가로 코스 12줄 + 어긋난 세로 줄눈) */
      var rows = 12, rh = H / rows;
      for (var r = 0; r < rows; r++) {
        var y = r * rh, odd = r % 2 === 0;
        g.fillStyle = 'rgba(42,28,12,0.34)'; g.fillRect(0, y - 1.5, W, 3);
        g.fillStyle = 'rgba(255,236,196,0.16)'; g.fillRect(0, y + 1.5, W, 1.4);
        for (var x = odd ? 32 : 0; x < W; x += 64) {
          g.fillStyle = 'rgba(42,28,12,0.26)'; g.fillRect(x - 1, y, 2, rh);
          g.fillStyle = 'rgba(255,236,196,0.10)'; g.fillRect(x + 1, y, 1, rh);
        }
      }
      /* 베이 4개의 첨두 아케이드 리세스 (어둠 → 안쪽 촛불 반사) */
      var bays = 4, bw = W / bays;
      for (var b = 0; b < bays; b++) {
        var cx = (b + 0.5) * bw, hw = bw * 0.30, top = H * 0.20, spring = H * 0.52;
        g.save();
        g.beginPath();
        g.moveTo(cx - hw, H); g.lineTo(cx - hw, spring);
        g.quadraticCurveTo(cx - hw, top + 26, cx, top);
        g.quadraticCurveTo(cx + hw, top + 26, cx + hw, spring);
        g.lineTo(cx + hw, H); g.closePath();
        /* 리세스 바탕 — 석재보다 어둡고 아래에서 촛불빛이 움직다 */
        var rg = g.createLinearGradient(0, H, 0, top);
        rg.addColorStop(0.0, 'rgba(28,16,6,0.82)'); rg.addColorStop(0.35, 'rgba(52,34,14,0.72)');
        rg.addColorStop(0.72, 'rgba(38,24,10,0.80)'); rg.addColorStop(1.0, 'rgba(20,12,5,0.88)');
        g.fillStyle = rg; g.fill();
        var cg = g.createRadialGradient(cx, H * 0.86, 4, cx, H * 0.86, hw * 1.9);
        cg.addColorStop(0, 'rgba(255,196,110,0.52)'); cg.addColorStop(0.45, 'rgba(230,150,66,0.20)'); cg.addColorStop(1, 'rgba(200,120,40,0)');
        g.fillStyle = cg; g.fill();
        /* 리세스 테두리 디딤(안쪽 그늘 → 금빛 가선) */
        g.strokeStyle = 'rgba(255,230,186,0.34)'; g.lineWidth = 4; g.stroke();
        g.strokeStyle = 'rgba(30,18,6,0.55)'; g.lineWidth = 7; g.stroke();
        /* 안쪽 기둥 상단 아치 띠 */
        g.strokeStyle = 'rgba(226,186,110,0.30)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(cx - hw * 0.62, H); g.lineTo(cx - hw * 0.62, spring + 20); g.quadraticCurveTo(cx - hw * 0.62, top + 44, cx, top + 30); g.quadraticCurveTo(cx + hw * 0.62, top + 44, cx + hw * 0.62, spring + 20); g.lineTo(cx + hw * 0.62, H); g.stroke();
        g.restore();
      }
      /* 베이 사이 수직 필라스터 음영(밝은 면 + 어두운 홈) */
      for (var p = 0; p < bays; p++) {
        var px = p * bw;
        var pg = g.createLinearGradient(px - 26, 0, px + 26, 0);
        pg.addColorStop(0, 'rgba(40,26,10,0.42)'); pg.addColorStop(0.30, 'rgba(255,232,190,0.20)'); pg.addColorStop(0.55, 'rgba(200,166,112,0.10)'); pg.addColorStop(1, 'rgba(30,20,8,0.48)');
        g.fillStyle = pg; g.fillRect(px - 26, 0, 52, H);
      }
      /* 촛불 그을음·반사 세로 결 */
      for (var s = 0; s < 70; s++) {
        var sx = rnd() * W, sy = rnd() * H, sl = 30 + rnd() * 130;
        var lg = g.createLinearGradient(0, sy, 0, sy + sl);
        lg.addColorStop(0, rnd() < 0.55 ? 'rgba(255,214,150,0.10)' : 'rgba(20,12,4,0.12)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = lg; g.fillRect(sx, sy, 1 + rnd() * 2, sl);
      }
      /* 대리석 결 + 미세 노이즈 */
      for (var v = 0; v < 26; v++) {
        var x0 = rnd() * W, y0 = rnd() * H, ang = (rnd() - 0.5) * 1.2, len = 30 + rnd() * 100;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(ang) * len * 2, y0 + Math.sin(ang) * len);
        g.strokeStyle = rnd() < 0.5 ? 'rgba(255,244,214,0.14)' : 'rgba(120,90,50,0.12)'; g.lineWidth = 0.7 + rnd() * 1.8; g.stroke();
      }
      for (var k = 0; k < 2600; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,240,206' : '60,42,20') + ',' + (rnd() * 0.05).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
      }
    }, { srgb: true, repeat: [1, 1], aniso: 8, name: 'templeWallArcade' });
  };

  /* ── 절차 텍스처 ⑨: 셀레네 빙하 포탈 그라디언트 ─────────────────────────── */
  A.texIcePortal = function (THREE) {
    return A.canvasTex(THREE, 512, 1024, function (g, W, H) {
      var bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#3d7ab8'); bg.addColorStop(0.35, '#1c4a86'); bg.addColorStop(0.72, '#0c2246'); bg.addColorStop(1, '#061226');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      var r = g.createRadialGradient(W * 0.5, H * 0.52, 10, W * 0.5, H * 0.52, W * 0.8);
      r.addColorStop(0, 'rgba(140,205,255,0.42)'); r.addColorStop(0.4, 'rgba(90,160,230,0.18)'); r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r; g.fillRect(0, 0, W, H);
      var rnd = A.mulberry32(3355);
      for (var i = 0; i < 46; i++) {
        var x = rnd() * W, y = rnd() * H * 0.7, l = 60 + rnd() * 260;
        var lg = g.createLinearGradient(0, y, 0, y + l);
        lg.addColorStop(0, 'rgba(190,228,255,0.20)'); lg.addColorStop(1, 'rgba(190,228,255,0)');
        g.fillStyle = lg; g.fillRect(x, y, 1.5 + rnd() * 3, l);
      }
      for (var s = 0; s < 160; s++) {
        g.fillStyle = 'rgba(220,240,255,' + (rnd() * 0.5).toFixed(2) + ')';
        g.fillRect(rnd() * W, rnd() * H * 0.8, 1.5, 1.5);
      }
    }, { srgb: true, name: 'icePortal' });
  };

  /* ── 방사형 먼지(64×64) — 네모 픽셀 절대 금지 ─────────────────────────── */
  A.radialDustTexture = function (THREE, warm) {
    var t = A.canvasTex(THREE, 64, 64, function (g) {
      var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      rg.addColorStop(0.0, 'rgba(255,255,255,1)');
      rg.addColorStop(0.22, warm ? 'rgba(255,246,226,.82)' : 'rgba(226,240,255,.82)');
      rg.addColorStop(0.50, warm ? 'rgba(255,236,200,.26)' : 'rgba(206,228,255,.26)');
      rg.addColorStop(0.80, warm ? 'rgba(255,230,190,.05)' : 'rgba(200,224,255,.05)');
      rg.addColorStop(1.0, warm ? 'rgba(255,230,190,0)' : 'rgba(200,224,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    }, { name: 'radialDust' });
    t.userData.radial = true;
    return t;
  };

  /* ── 소프트 글로우 · 미스트 텍스처 ───────────────────────────────────────── */
  A.glowTexture = function (THREE) {
    var t = A.canvasTex(THREE, 256, 256, function (g) {
      var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      rg.addColorStop(0.0, 'rgba(255,255,255,1)'); rg.addColorStop(0.12, 'rgba(255,255,255,.82)');
      rg.addColorStop(0.30, 'rgba(255,255,255,.32)'); rg.addColorStop(0.56, 'rgba(255,255,255,.10)');
      rg.addColorStop(0.82, 'rgba(255,255,255,.02)'); rg.addColorStop(1.0, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    }, { name: 'glow' });
    return t;
  };
  A.makeGlowSprite = function (THREE, map, hex, scale, opacity) {
    var m = new THREE.SpriteMaterial({ map: map, color: new THREE.Color(hex), transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var s = new THREE.Sprite(m); s.scale.set(scale, scale, 1); return s;
  };
  A.softMistTexture = function (THREE) {
    return A.canvasTex(THREE, 256, 256, function (g) {
      var rnd = A.mulberry32(5150);
      g.clearRect(0, 0, 256, 256);
      for (var i = 0; i < 40; i++) {
        var x = 40 + rnd() * 176, y = 40 + rnd() * 176, r = 24 + rnd() * 60;
        var rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, 'rgba(255,255,255,0.11)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      var mask = g.createRadialGradient(128, 128, 30, 128, 128, 128);
      mask.addColorStop(0, 'rgba(0,0,0,0)'); mask.addColorStop(1, 'rgba(0,0,0,0.95)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = mask; g.fillRect(0, 0, 256, 256);
      g.globalCompositeOperation = 'source-over';
    }, { name: 'softMist' });
  };

  /* ── 볼류메트릭 광선 셰이더 (아우렐리온 GODSHAFT · 셀레네 SLIT 공용) ─────── */
  A.godrayMaterial = function (THREE, rgb, opacity, mode) {
    var slit = mode === 'slit';
    var vs = [
      'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
      'void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }'
    ].join('\n');
    var fs = slit ? [
      'uniform vec3 uColor; uniform float uOpacity, uTime;',
      'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
      'void main(){',
      '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
      '  float rim = pow(abs(dot(N, V)), 1.25);',
      '  float along = smoothstep(0.0, 0.12, vUv.y) * (0.30 + 0.70 * smoothstep(0.05, 1.0, vUv.y));',
      '  float streak = 0.70 + 0.30 * sin(vUv.x * 58.0 + uTime * 0.22) * sin(vUv.x * 21.0 - uTime * 0.14);',
      '  float a = uOpacity * rim * along * streak;',
      '  gl_FragColor = vec4(uColor * a, 1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'
    ].join('\n') : [
      'uniform vec3 uColor; uniform float uOpacity, uTime;',
      'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
      'void main(){',
      '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
      '  float rim = pow(abs(dot(N, V)), 1.30);',
      '  float along = smoothstep(0.0, 0.16, vUv.y) * (0.42 + 0.58 * smoothstep(0.10, 1.0, vUv.y));',
      '  float s1 = 0.74 + 0.26 * sin(vUv.x * 46.0 + uTime * 0.30);',
      '  float s2 = 0.82 + 0.18 * sin(vUv.x * 17.0 - uTime * 0.18 + 1.7);',
      '  float a = uOpacity * rim * along * s1 * s2;',
      '  gl_FragColor = vec4(uColor * a, 1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'
    ].join('\n');
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(rgb[0], rgb[1], rgb[2]) }, uOpacity: { value: opacity }, uTime: { value: 0 } },
      vertexShader: vs, fragmentShader: fs,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide
    });
  };
  A.godShaft = function (THREE, parent, mat, top, dir, len, rTop, rBot, radial) {
    var geo = new THREE.CylinderGeometry(rTop, rBot, len, radial || 32, 8, true);
    geo.translate(0, -len / 2, 0);
    var m = new THREE.Mesh(geo, mat);
    m.position.copy(top);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
    m.renderOrder = 6; m.frustumCulled = false;
    parent.add(m); return m;
  };

  /* ── PMREM 스튜디오 환경맵 (실광원 아님 · 성단과 같은 예산: 실광원 2~3 + 환경맵 1) ── */
  A.buildStudioEnv = function (THREE, renderer, kind) {
    var s = new THREE.Scene();
    var geo = new THREE.BoxGeometry(1, 1, 1);
    function add(hex, pos, scale, inten) {
      var col = new THREE.Color(hex).multiplyScalar(inten);
      var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scale[0], scale[1], scale[2]); s.add(m); return m;
    }
    if (kind === 'aurelion') {
      s.add(new THREE.Mesh(new THREE.BoxGeometry(60, 60, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.085, 0.070, 0.050), side: THREE.BackSide })));
      add(0xfff3da, [0, 18, 0], [36, 0.4, 36], 1.00);     // 천창 돔 소프트박스
      add(0xffe0ae, [-18, 8, 4], [0.4, 22, 22], 0.62);    // 좌측 대리석 반사
      add(0xffe9c4, [18, 8, 4], [0.4, 22, 22], 0.78);     // 우측 대리석 반사
      add(0xfff6e6, [0, 9, 20], [34, 24, 0.4], 0.32);     // 전면 키
      add(0xffcf8a, [0, 12, -20], [34, 24, 0.4], 0.92);   // 후면 골든 림
      add(0x5a4020, [0, -10, 0], [36, 0.4, 36], 0.34);    // 바닥
      add(0xffc060, [0, -6, 0], [14, 0.4, 14], 0.82);     // 대좌 골드 바운스
    } else {
      s.add(new THREE.Mesh(new THREE.BoxGeometry(60, 60, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.030, 0.048, 0.080), side: THREE.BackSide })));
      add(0xe6f2ff, [0, 18, 0], [34, 0.4, 34], 0.74);     // 차가운 상단
      add(0xbfd8ff, [-18, 8, 4], [0.4, 22, 22], 0.50);    // 빙판 좌
      add(0xd8e8ff, [18, 8, 4], [0.4, 22, 22], 0.54);     // 빙판 우
      add(0xffffff, [0, 9, 20], [32, 24, 0.4], 0.18);
      add(0x9cc8f5, [0, 12, -20], [34, 24, 0.4], 0.66);   // 후면 빙청 림
      add(0x152a48, [0, -10, 0], [36, 0.4, 36], 0.34);
      add(0x8fc2f2, [0, -7, 0], [20, 0.4, 20], 0.65);     // 바닥 빙광 바운스
    }
    var pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var rt = pm.fromScene(s, 0.035);
    pm.dispose();
    return rt.texture;
  };

  /* ── 인스턴싱 · 매트릭스 유틸 ────────────────────────────────────────────── */
  var _dummy = null, _q = null, _v = null;
  A.matAt = function (THREE, x, y, z, ry, sx, sy, sz) {
    var m = new THREE.Matrix4();
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    return m;
  };
  A.matLook = function (THREE, x, y, z, tx, ty, tz, sx, sy, sz) {
    if (!_dummy) { _dummy = new THREE.Object3D(); }
    _dummy.position.set(x, y, z); _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    _dummy.up.set(0, 1, 0);
    _dummy.lookAt(tx, ty, tz); _dummy.updateMatrix();
    return _dummy.matrix.clone();
  };
  /* X축 = dir, Z축은 +Z 힌트에 최대한 가깝게 (평면 블레이드가 카메라를 향하도록) */
  A.matBlade = function (THREE, mid, dir, sx, sy, sz) {
    var xA = dir.clone().normalize();
    var zHint = new THREE.Vector3(0, 0, 1);
    if (Math.abs(xA.dot(zHint)) > 0.94) zHint.set(0, 1, 0);
    var yA = new THREE.Vector3().crossVectors(zHint, xA).normalize();
    var zA = new THREE.Vector3().crossVectors(xA, yA).normalize();
    var m = new THREE.Matrix4().makeBasis(xA, yA, zA);
    m.scale(new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    m.setPosition(mid);
    return m;
  };
  A.makeInstanced = function (THREE, parent, geo, mat, mats, name) {
    var im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (var i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
    im.instanceMatrix.needsUpdate = true;
    if (name) im.name = name;
    parent.add(im); return im;
  };

  /* ── 고딕 첨두 아치 Shape (스프링 라인 y=0, 스팬 −s..+s, 외곽 정점 높이 h) ── */
  A.pointedArchShape = function (THREE, halfSpan, apexH, thickness) {
    var s = halfSpan, h = apexH, t = thickness;
    var c = (h * h - s * s) / (2 * s);       // 아치 중심 오프셋
    var R = s + c;                            // 외곽 반지름
    var R2 = R - t;                           // 내곽 반지름
    var th = Math.acos(c / R);                // 오른쪽 호 중심 기준 정점 각
    var c2 = Math.acos(Math.min(0.999, c / R2));
    var sh = new THREE.Shape();
    sh.moveTo(-s, 0);
    sh.absarc(c, 0, R, Math.PI, Math.PI - th, true);    // 외곽 왼호 (위로)
    sh.absarc(-c, 0, R, th, 0, true);                   // 외곽 오른호 (아래로)
    sh.lineTo(-c + R2, 0);                              // 내곽 시작
    sh.absarc(-c, 0, R2, 0, c2, false);                 // 내곽 오른호 (위로)
    sh.absarc(c, 0, R2, Math.PI - c2, Math.PI, false);  // 내곽 왼호 (아래로)
    sh.closePath();
    return sh;
  };
  /* 채워진 아치 Shape (창 패널 등) */
  A.filledArchShape = function (THREE, halfSpan, apexH) {
    var s = halfSpan, h = apexH;
    var c = (h * h - s * s) / (2 * s);
    var R = s + c;
    var th = Math.acos(c / R);
    var sh = new THREE.Shape();
    sh.moveTo(-s, 0);
    sh.absarc(c, 0, R, Math.PI, Math.PI - th, true);
    sh.absarc(-c, 0, R, th, 0, true);
    sh.lineTo(-s, 0);
    sh.closePath();
    return sh;
  };
  /* ShapeGeometry 의 UV 를 0..1 로 정규화 */
  A.normalizeShapeUV = function (geo) {
    geo.computeBoundingBox();
    var bb = geo.boundingBox, uv = geo.attributes.uv, pos = geo.attributes.position;
    var dx = Math.max(1e-5, bb.max.x - bb.min.x), dy = Math.max(1e-5, bb.max.y - bb.min.y);
    for (var i = 0; i < uv.count; i++) {
      uv.setXY(i, (pos.getX(i) - bb.min.x) / dx, (pos.getY(i) - bb.min.y) / dy);
    }
    uv.needsUpdate = true;
    return geo;
  };

  /* ── 초승달 Shape (외원 R0 · 결원 R1 · 결원 중심 (ox, oy) 오프셋) ─────────── */
  A.crescentShape = function (THREE, R0, R1, ox, oy, seg) {
    seg = seg || 96;
    var d = Math.hypot(ox, oy), dir = Math.atan2(oy, ox);
    var cosA = (R0 * R0 + d * d - R1 * R1) / (2 * R0 * d);
    var Aa = Math.acos(A.clamp(cosA, -1, 1));
    var aPa = dir + Aa, aPb = dir - Aa;               // 외원 위 교점 각
    var Px = Math.cos(aPa) * R0, Py = Math.sin(aPa) * R0;
    var angPa = Math.atan2(Py - oy, Px - ox);
    var Qx = Math.cos(aPb) * R0, Qy = Math.sin(aPb) * R0;
    var angPb = Math.atan2(Qy - oy, Qx - ox);
    var sh = new THREE.Shape();
    /* 외곽 호: P_a → P_b (결원 반대편 먼 쪽, CCW) */
    var outSpan = (aPb + Math.PI * 2) - aPa;
    sh.moveTo(Math.cos(aPa) * R0, Math.sin(aPa) * R0);
    for (var i = 1; i <= seg; i++) {
      var a = aPa + outSpan * i / seg;
      sh.lineTo(Math.cos(a) * R0, Math.sin(a) * R0);
    }
    /* 내곽 호: 결원 위 P_b → P_a. 두 후보 호 중 중점이 외원 안쪽인 쪽을 선택 */
    var delta = angPa - angPb;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta <= -Math.PI) delta += Math.PI * 2;
    var mid = angPb + delta * 0.5;
    var mx = ox + Math.cos(mid) * R1, my = oy + Math.sin(mid) * R1;
    var insideFirst = (mx * mx + my * my) < R0 * R0;
    var span = insideFirst ? delta : (delta - Math.sign(delta) * Math.PI * 2);
    for (var j = 1; j <= seg; j++) {
      var b = angPb + span * j / seg;
      sh.lineTo(ox + Math.cos(b) * R1, oy + Math.sin(b) * R1);
    }
    sh.closePath();
    /* 내곽 호 파라미터(발광 이음선용) 반환 */
    sh.userData = { innerArc: { ox: ox, oy: oy, r: R1, from: angPb, span: span }, aPa: aPa, aPb: aPb };
    return sh;
  };

  /* ── 통계 · 예산 검사 ────────────────────────────────────────────────────── */
  A.collectStats = function (THREE, root) {
    var st = { meshes: 0, instancedMeshes: 0, instances: 0, sprites: 0, points: 0, pointsCount: 0, tris: 0, materials: {}, callsEstimate: 0, textures: {} };
    root.updateMatrixWorld(true);
    root.traverse(function (o) {
      if (o.isMesh || o.isInstancedMesh) {
        var g = o.geometry; var tri = g ? (g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0)) : 0;
        var cnt = o.isInstancedMesh ? o.count : 1;
        st.meshes++; st.tris += tri * cnt; st.callsEstimate++;
        if (o.isInstancedMesh) { st.instancedMeshes++; st.instances += o.count; }
        var ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(function (m) { if (m) { st.materials[m.name || m.uuid] = { type: m.type, transmission: m.transmission || 0, side: m.side, map: !!m.map }; if (m.map) st.textures[m.map.name || m.map.uuid] = 1; } });
      } else if (o.isSprite) { st.sprites++; st.callsEstimate++; }
      else if (o.isPoints) { st.points++; st.pointsCount += o.geometry.attributes.position.count; st.callsEstimate++; }
    });
    st.materialCount = Object.keys(st.materials).length;
    st.textureCount = Object.keys(st.textures).length;
    return st;
  };
  /* 예산 검증: 실광원 ≤ 3 · transmission 0 · Points 라디얼 텍스처(네모 금지) · MeshPhysical transmission 미사용 */
  A.verifyBudget = function (THREE, built) {
    var issues = [];
    var lights = built.lights || [];
    var activeLights = lights.filter(function (l) { return l && l.visible !== false && l.intensity > 0; });
    if (activeLights.length > 3) issues.push('lights>' + 3 + ' (' + activeLights.length + ')');
    if (activeLights.length < 1) issues.push('lights=0');
    var trans = [], pointBad = [];
    built.group.traverse(function (o) {
      if (!o.isMesh && !o.isPoints) return;
      var ms = o.isPoints ? [o.material] : (Array.isArray(o.material) ? o.material : [o.material]);
      ms.forEach(function (m) {
        if (!m) return;
        if (m.transmission !== undefined && m.transmission > 0) trans.push(m.name || m.uuid);
        if (m.isMeshPhysicalMaterial && m.transmission > 0) trans.push(m.name || m.uuid);
      });
      if (o.isPoints) {
        var map = o.material && o.material.map;
        if (!map || !map.userData || !map.userData.radial) pointBad.push(o.name || 'points');
      }
    });
    if (trans.length) issues.push('transmission>0: ' + trans.join(','));
    if (pointBad.length) issues.push('non-radial points: ' + pointBad.join(','));
    return {
      ok: issues.length === 0, issues: issues,
      activeLights: activeLights.length,
      lightTypes: activeLights.map(function (l) { return l.type + '@' + l.intensity.toFixed(2); }),
      transmission: 0
    };
  };

  A.disposeGroup = function (THREE, root) {
    root.traverse(function (o) {
      if (o.geometry && o.geometry.dispose) o.geometry.dispose();
      var ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach(function (m) {
        if (!m) return;
        ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'alphaMap'].forEach(function (k) { if (m[k] && m[k].dispose) m[k].dispose(); });
        if (m.dispose) m.dispose();
      });
    });
  };
})();
