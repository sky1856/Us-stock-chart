/* 《아르카 성단》 물리엔진 1단계 — 실크 베일 Verlet 천 · 콕핏 서스펜션 스프링
 * ──────────────────────────────────────────────────────────────────────────
 * 경량 2D Canvas 표현 레이어 (WebGL 컨텍스트를 건드리지 않는다 → ctxLost 0).
 *   · Verlet 천: 15×10 입자 격자, 구조(수평·수직) + 전단(대각) 제약, 고정 핀 행,
 *     바람 + 포인터 돌풍 + 착지 충격 반응. 고정 스텝 1/60s, 프레임당 최대 2 서브스텝.
 *   · 서스펜션: 임계 감쇠 스프링 ζ = 1.00 (m·x'' + c·x' + k·x = 0, c = 2√(km)),
 *     착지 임펄스 후 단조 복귀(오버슈트 0), 최대 침하 시점 계측.
 *   · 각성(기동 의식) 시퀀스: 해치 개방 → 1.78m 별의 기사 탑승 → 1.65m 별의 신부 탑승
 *     → 공명 광배 점등 → 기립 · 착지 서스펜션(0.08초 침하) → 안정.
 * app.js 메인 rAF 가 ARKA_CLOTH.tick(dtReal) 를 호출한다. DOM 에서 떨어진 캔버스는 자동 해제.
 * 강체 충돌 · 임펄스 솔버는 없다 (MUSE rigid_body v1.1.0 · laws/physics-contract.md).
 */
(function (global) {
  'use strict';

  var TUNING = Object.freeze({
    VEIL_COLS: 15,
    VEIL_ROWS: 10,
    FIXED_STEP: 1 / 60,
    MAX_SUBSTEPS: 3,
    MAX_REAL_DT: 0.10,           // 각성 시퀀스 타이밍 상한 (실시간 시계)
    CLOTH_DT_CLAMP: 0.05,        // 베일 적분 누적기 상한
    SPRING_SUBSTEP: 1 / 600,     // 스프링 적분 서브스텝 (정확도)
    CONSTRAINT_ITERS: 3,
    DAMPING: 0.986,
    SPRING_OMEGA: 12.5,          // rad/s — 임계 감쇠 최대 침하 시점 t = 1/ω = 0.080 s
    SPRING_ZETA: 1.0,            // 임계 감쇠
    LANDING_IMPULSE: 4.8,        // m/s — 19m 기체 착지 임펄스 (최대 침하 ≈ 0.141 m)
    HUMAN_PILOT_M: 1.78,
    HUMAN_BRIDE_M: 1.65,
    MECH_HEIGHT_M: 19.0,
    SEQ: Object.freeze([
      { key: 'hatch', label: '콕핏 해치 개방', start: 0.0, end: 0.9 },
      { key: 'pilot', label: '1.78m 별의 기사 탑승', start: 0.9, end: 1.9 },
      { key: 'bride', label: '1.65m 별의 신부 탑승', start: 1.9, end: 2.9 },
      { key: 'halo', label: '공명 광배 점등', start: 2.9, end: 3.9 },
      { key: 'rise', label: '기체 기립 · 착지 서스펜션', start: 3.9, end: 6.5 },
      { key: 'hold', label: '기동 완료 · 베일 안정', start: 6.5, end: 999 }
    ])
  });

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }

  function parseHex(hex) {
    var h = String(hex || '#e8c47a').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(rgb, a) { return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')'; }
  function mixRgb(a, b, t) {
    return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
  }

  /* ══════════════════════════════════════════════════════════════════
   * 1. 임계 감쇠 스프링 (m·x'' + c·x' + k·x = 0)
   * ══════════════════════════════════════════════════════════════════ */
  function createSpring(opt) {
    opt = opt || {};
    var m = opt.mass || 1;
    var omega = opt.omega || TUNING.SPRING_OMEGA;
    var zeta = opt.zeta == null ? TUNING.SPRING_ZETA : opt.zeta;
    var k = m * omega * omega;
    var c = 2 * zeta * omega * m;
    var x = opt.x || 0, v = opt.v || 0;
    var tracking = false, maxSink = 0, tPeak = 0, peakClock = 0, settled = false;

    function step(dt) {
      if (!(dt > 0)) return;
      var n = Math.max(1, Math.ceil(dt / TUNING.SPRING_SUBSTEP));
      var h = dt / n;
      for (var i = 0; i < n; i++) {
        var a = (-k * x - c * v) / m;
        v += a * h;
        x += v * h;
        if (tracking) {
          peakClock += h;
          if (x > maxSink) { maxSink = x; tPeak = peakClock; }
          if (v < 0 && x <= maxSink) settled = true;
        }
        if (!isFinite(x) || !isFinite(v)) { x = 0; v = 0; }   // fail-safe (NaN 차단)
      }
    }
    return {
      step: step,
      impulse: function (dv) {
        v += dv;
        if (dv > 0) { tracking = true; maxSink = x; tPeak = 0; peakClock = 0; settled = false; }
      },
      reset: function () { x = 0; v = 0; tracking = false; maxSink = 0; tPeak = 0; peakClock = 0; settled = false; },
      x: function () { return x; },
      v: function () { return v; },
      metrics: function () {
        return {
          zeta: +(c / (2 * Math.sqrt(k * m))).toFixed(3),
          omega: +omega.toFixed(2), k: +k.toFixed(1), c: +c.toFixed(1), mass: m,
          x: +x.toFixed(4), v: +v.toFixed(3),
          maxSink: +maxSink.toFixed(4), tPeak: +tPeak.toFixed(3),
          settled: settled, overshoot: maxSink > 0 && x < -1e-4
        };
      }
    };
  }

  /* ══════════════════════════════════════════════════════════════════
   * 2. Verlet 천 (실크 베일) — 순수 솔버
   * ══════════════════════════════════════════════════════════════════ */
  function createVeil(opt) {
    opt = opt || {};
    var cols = opt.cols || TUNING.VEIL_COLS;
    var rows = opt.rows || TUNING.VEIL_ROWS;
    var w = opt.w || 100, h = opt.h || 100;
    var pts = new Array(cols * rows);
    var constraints = [];
    var restW = w / (cols - 1), restH = h / (rows - 1);
    /* 실크 여유분(slack) — 제약 길이를 격자 간격보다 짧게 두어 자중으로 자연스러운 주름이 생긴다 */
    var slackX = 0.90, slackY = 0.975;
    var c, r, i;

    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        var x = c * restW, y = r * restH;
        pts[r * cols + c] = { x: x, y: y, px: x, py: y, ix: c, iy: r, pin: r === 0 };
      }
    }
    function idx(cc, rr) { return rr * cols + cc; }
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        if (c < cols - 1) constraints.push({ a: idx(c, r), b: idx(c + 1, r), len: restW * slackX, k: 1.0 });
        if (r < rows - 1) constraints.push({ a: idx(c, r), b: idx(c, r + 1), len: restH * slackY, k: 0.94 });
        if (c < cols - 1 && r < rows - 1) {
          constraints.push({ a: idx(c, r), b: idx(c + 1, r + 1), len: Math.hypot(restW * slackX, restH * slackY), k: 0.32 });
          constraints.push({ a: idx(c + 1, r), b: idx(c, r + 1), len: Math.hypot(restW * slackX, restH * slackY), k: 0.32 });
        }
      }
    }

    function step(dt, env) {
      env = env || {};
      var damp = env.damping == null ? TUNING.DAMPING : env.damping;
      var g = env.gravity == null ? h * 2.15 : env.gravity;
      var windX = env.windX || 0, windY = env.windY || 0;
      var time = env.time || 0;
      var dt2 = dt * dt;
      for (i = 0; i < pts.length; i++) {
        var p = pts[i];
        if (p.pin) { p.x = p.ix * restW; p.y = 0; p.px = p.x; p.py = p.y; continue; }
        var vx = (p.x - p.px) * damp;
        var vy = (p.y - p.py) * damp;
        p.px = p.x; p.py = p.y;
        /* 공간 위상이 조금씩 다른 미풍 */
        var wave = 0.72 + 0.28 * Math.sin(p.y * 0.026 + time * 1.35 + p.ix * 0.32);
        p.x += vx + windX * wave * dt2;
        p.y += vy + (g + windY * (0.6 + 0.4 * Math.sin(time * 2.1 + p.ix * 0.5))) * dt2;
        /* 발산 방지 경계 */
        if (!isFinite(p.x) || !isFinite(p.y)) { p.x = p.ix * restW; p.y = p.iy * restH; p.px = p.x; p.py = p.y; }
        p.x = clamp(p.x, -w * 0.9, w * 2.2);
        p.y = clamp(p.y, -h * 0.25, h * 2.6);
      }
      for (var it = 0; it < TUNING.CONSTRAINT_ITERS; it++) {
        for (var ci = 0; ci < constraints.length; ci++) {
          var con = constraints[ci];
          var pa = pts[con.a], pb = pts[con.b];
          var dx = pb.x - pa.x, dy = pb.y - pa.y;
          var d = Math.hypot(dx, dy) || 1e-6;
          var diff = (d - con.len) / d * con.k;
          if (pa.pin && pb.pin) continue;
          if (pa.pin) {
            pb.x -= dx * diff; pb.y -= dy * diff;
          } else if (pb.pin) {
            pa.x += dx * diff; pa.y += dy * diff;
          } else {
            var hx = dx * diff * 0.5, hy = dy * diff * 0.5;
            pa.x += hx; pa.y += hy;
            pb.x -= hx; pb.y -= hy;
          }
        }
      }
    }

    function addVelocity(vx, vy, dt) {
      var dvx = vx * dt, dvy = vy * dt;
      for (var k = 0; k < pts.length; k++) {
        var p = pts[k];
        if (p.pin) continue;
        p.px -= dvx; p.py -= dvy;
      }
    }

    return {
      cols: cols, rows: rows, w: w, h: h, pts: pts, constraints: constraints,
      step: step, addVelocity: addVelocity,
      resize: function (nw, nh) {
        var sx = nw / w, sy = nh / h;
        w = nw; h = nh; restW = w / (cols - 1); restH = h / (rows - 1);
        for (var k = 0; k < pts.length; k++) {
          var p = pts[k];
          p.x *= sx; p.y *= sy; p.px = p.x; p.py = p.y;
        }
        for (var j = 0; j < constraints.length; j++) {
          var con = constraints[j];
          var ddx = (pts[con.b].ix - pts[con.a].ix) * restW, ddy = (pts[con.b].iy - pts[con.a].iy) * restH;
          con.len = Math.hypot(ddx * slackX, ddy * slackY);
        }
      },
      point: function (cc, rr) { return pts[idx(cc, rr)]; }
    };
  }

  /* ══════════════════════════════════════════════════════════════════
   * 3. 캔버스 인스턴스 — 미리보기(기체 상세) · 각성(기동 의식)
   * ══════════════════════════════════════════════════════════════════ */
  var instances = [];
  var frames = 0, lastDt = 0, lastSubsteps = 0;

  function normPalette(p) {
    p = p || {};
    var armor = parseHex(p.armor || '#f4e6c2');
    var line = parseHex(p.line || '#e8c47a');
    var glow = parseHex(p.glow || '#ffd48a');
    var halo = parseHex(p.halo || '#ffb25c');
    return { armor: armor, line: line, glow: glow, halo: halo, silk: p.silk ? parseHex(p.silk) : mixRgb(armor, glow, 0.35) };
  }

  function fit(inst) {
    var cv = inst.canvas;
    var cw = cv.clientWidth | 0, ch = cv.clientHeight | 0;
    if (cw < 8 || ch < 8) return false;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    inst.w = cw; inst.h = ch; inst.dpr = dpr;
    inst.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!inst.veil) {
      var figH = Math.min(ch * 0.80, cw * 0.68);
      var dims = inst.mode === 'awaken'
        ? { w: Math.max(56, cw * 0.25), h: Math.max(70, figH * 0.58) }
        : { w: Math.max(50, cw * 0.42), h: Math.max(60, ch * 0.60) };
      inst.veil = createVeil({ cols: TUNING.VEIL_COLS, rows: TUNING.VEIL_ROWS, w: dims.w, h: dims.h });
      inst.veilBase = { w: dims.w, h: dims.h };
      /* 프리웜 — 마운트 즉시 바람에 드리운 실크 주름 상태로 시작 (1.6초 상당) */
      for (var pw = 0; pw < 96; pw++) {
        var pwt = pw * TUNING.FIXED_STEP;
        inst.veil.step(TUNING.FIXED_STEP, {
          windX: dims.h * 1.5 * (Math.sin(pwt * 1.15 + 0.4) * 0.62 + Math.sin(pwt * 2.1 + 0.8) * 0.32) + dims.h * 0.25,
          windY: dims.h * 0.20 * Math.sin(pwt * 2.0),
          time: pwt, gravity: dims.h * 2.15
        });
      }
    }
    return true;
  }

  function mount(canvas, opts) {
    opts = opts || {};
    var inst = {
      canvas: canvas,
      ctx: canvas.getContext('2d'),
      mode: opts.mode === 'awaken' ? 'awaken' : 'preview',
      palette: normPalette(opts.palette),
      label: opts.label || '',
      t: 0, acc: 0, stepCount: 0,
      w: 0, h: 0, dpr: 1, veil: null, veilBase: null,
      spring: createSpring({ omega: TUNING.SPRING_OMEGA, zeta: TUNING.SPRING_ZETA }),
      wind: 0, gust: 0, pointer: { down: false, x: 0, y: 0, vx: 0 },
      /* 각성 시퀀스 상태 */
      seqT: 0, seqPlaying: true, landed: false, landingT: -1,
      hatch: 0, boardPilot: 0, boardPartner: 0, halo: 0, rise: 0,
      onDispose: opts.onDispose || null
    };

    if (inst.mode === 'awaken') {
      /* 마운트 직후 자동 시작 */
      inst.hatch = 0; inst.boardPilot = 0; inst.boardPartner = 0; inst.halo = 0; inst.rise = 0;
    } else {
      /* 미리보기: 시작 시 작은 착지 충격 1회로 임계 감쇠 복귀를 바로 보여준다 */
      inst.spring.impulse(TUNING.LANDING_IMPULSE * 0.55);
    }

    function pointerMove(e) {
      var rect = canvas.getBoundingClientRect();
      var x = e.clientX - rect.left, y = e.clientY - rect.top;
      if (inst.pointer.down) {
        var dx = x - inst.pointer.x;
        inst.pointer.vx = dx;
        inst.gust = clamp(inst.gust + dx * 9, -900, 900);
      }
      inst.pointer.x = x; inst.pointer.y = y;
    }
    function pointerDown(e) {
      inst.pointer.down = true;
      var rect = canvas.getBoundingClientRect();
      inst.pointer.x = e.clientX - rect.left; inst.pointer.y = e.clientY - rect.top;
      if (inst.mode === 'preview') {
        inst.spring.impulse(TUNING.LANDING_IMPULSE);
        inst.gust += 260;
      } else if (inst.seqT >= 6.5 || !inst.seqPlaying) {
        inst.spring.impulse(TUNING.LANDING_IMPULSE * 0.6);
        inst.gust += 220;
      }
      e.preventDefault();
    }
    function pointerUp() { inst.pointer.down = false; }
    inst._onMove = pointerMove; inst._onDown = pointerDown; inst._onUp = pointerUp;
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerdown', pointerDown);
    window.addEventListener('pointerup', pointerUp);

    instances.push(inst);
    fit(inst);
    return inst;
  }

  function dispose(inst) {
    var i = instances.indexOf(inst);
    if (i >= 0) instances.splice(i, 1);
    inst.canvas.removeEventListener('pointermove', inst._onMove);
    inst.canvas.removeEventListener('pointerdown', inst._onDown);
    window.removeEventListener('pointerup', inst._onUp);
    if (inst.onDispose) inst.onDispose();
  }

  function replayAwaken(inst) {
    inst.seqT = 0; inst.seqPlaying = true; inst.landed = false; inst.landingT = -1;
    inst.hatch = 0; inst.boardPilot = 0; inst.boardPartner = 0; inst.halo = 0; inst.rise = 0;
    inst.spring.reset();
    inst.gust += 140;
  }

  /* ── 각성 시퀀스 시간 → 상태 ── */
  function sequenceUpdate(inst, dt) {
    if (inst.seqPlaying) inst.seqT += dt;
    var t = inst.seqT;
    inst.hatch = easeInOut(clamp(t / 0.9, 0, 1)) * (1 - easeInOut(clamp((t - 3.25) / 0.55, 0, 1)));
    inst.boardPilot = easeInOut(clamp((t - 0.9) / 1.0, 0, 1));
    inst.boardPartner = easeInOut(clamp((t - 1.9) / 1.0, 0, 1));
    inst.halo = easeInOut(clamp((t - 2.9) / 1.0, 0, 1));
    inst.rise = easeInOut(clamp((t - 3.9) / 2.6, 0, 1));
    if (!inst.landed && t >= 6.5) {
      inst.landed = true; inst.landingT = t;
      inst.spring.impulse(TUNING.LANDING_IMPULSE);
      /* 착지 충격: 베일에 하강+확산 돌풍 */
      if (inst.veil) inst.veil.addVelocity(-90, 260, TUNING.FIXED_STEP);
      inst.gust += 320;
    }
  }

  function sequenceState(inst) {
    var t = inst.seqT;
    var phase = TUNING.SEQ[TUNING.SEQ.length - 1];
    for (var i = 0; i < TUNING.SEQ.length; i++) {
      if (t >= TUNING.SEQ[i].start && t < TUNING.SEQ[i].end) { phase = TUNING.SEQ[i]; break; }
    }
    return {
      t: +t.toFixed(2), playing: inst.seqPlaying, phase: phase.key, phaseLabel: phase.label,
      hatch: +inst.hatch.toFixed(3), boardPilot: +inst.boardPilot.toFixed(3), boardPartner: +inst.boardPartner.toFixed(3),
      halo: +inst.halo.toFixed(3), rise: +inst.rise.toFixed(3), landed: inst.landed
    };
  }

  /* ══════════════════════════════════════════════════════════════════
   * 4. 그리기 — 실크 베일 (공통)
   * ══════════════════════════════════════════════════════════════════ */
  function drawVeil(inst, ax, ay, alphaMul) {
    var ctx = inst.ctx, v = inst.veil, pal = inst.palette, t = inst.t;
    var cols = v.cols, rows = v.rows;
    var restArea = (v.w / (cols - 1)) * (v.h / (rows - 1));
    var c, r, p00, p10, p01, p11;

    ctx.save();
    ctx.translate(ax, ay);
    /* 1) 사각 메쉬 — 반투명 실크 결 */
    for (r = 0; r < rows - 1; r++) {
      for (c = 0; c < cols - 1; c++) {
        p00 = v.point(c, r); p10 = v.point(c + 1, r); p11 = v.point(c + 1, r + 1); p01 = v.point(c, r + 1);
        var ex = p10.x - p00.x, ey = p10.y - p00.y;
        var fx = p01.x - p00.x, fy = p01.y - p00.y;
        var area = Math.abs(ex * fy - ey * fx);
        var stretch = clamp(area / restArea, 0.25, 1.65);
        var fold = clamp((ex / (v.w / (cols - 1))) * 0.5 + 0.5, 0, 1);
        /* 흐르는 광택 띠 (사틴 실크) */
        var sheen = Math.pow(clamp(1 - Math.abs((((c / (cols - 1)) - (t * 0.085) % 1) + 1) % 1 - 0.5) * 2, 0, 1), 5);
        var a = (0.055 + 0.115 * stretch + 0.085 * fold + 0.16 * sheen) * (alphaMul == null ? 1 : alphaMul);
        var col = mixRgb(mixRgb(pal.silk, pal.armor, sheen * 0.55), pal.glow, sheen * 0.35);
        ctx.fillStyle = rgba(col, clamp(a, 0.02, 0.42));
        ctx.beginPath();
        ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y); ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
        ctx.closePath(); ctx.fill();
      }
    }
    /* 2) 세로 실 가닥 */
    ctx.lineWidth = 0.65;
    for (c = 0; c < cols; c += 2) {
      ctx.beginPath();
      ctx.strokeStyle = rgba(pal.armor, 0.20);
      for (r = 0; r < rows; r++) {
        var q = v.point(c, r);
        if (r === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
    }
    /* 3) 가로 결 (2행마다) */
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = rgba(pal.armor, 0.10);
    for (r = 2; r < rows; r += 2) {
      ctx.beginPath();
      for (c = 0; c < cols; c++) {
        var q2 = v.point(c, r);
        if (c === 0) ctx.moveTo(q2.x, q2.y); else ctx.lineTo(q2.x, q2.y);
      }
      ctx.stroke();
    }
    /* 4) 아래 단(hem) 금실 */
    ctx.beginPath();
    ctx.strokeStyle = rgba(pal.glow, 0.62);
    ctx.lineWidth = 1.05;
    for (c = 0; c < cols; c++) {
      var b = v.point(c, rows - 1);
      if (c === 0) ctx.moveTo(b.x, b.y); else ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    /* 5) 고정 핀 (어깨 걸쇠) */
    ctx.fillStyle = rgba(pal.line, 0.85);
    for (c = 0; c < cols; c += 2) {
      var tp = v.point(c, 0);
      ctx.beginPath(); ctx.arc(tp.x, tp.y, 1.15, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawGauge(inst, x0, y0, w, h, compact) {
    /* 콕핏 서스펜션 임계 감쇠 게이지 */
    var ctx = inst.ctx, pal = inst.palette;
    var sp = inst.spring;
    var gy = y0 + h * 0.94;
    var topY = y0 + h * 0.10;
    var pxPerM = compact ? h * 1.05 : h * 0.62;
    var restY = gy - h * 0.42;
    var podY = restY + sp.x() * pxPerM;
    var cx = x0 + w * 0.5;

    ctx.save();
    /* 지면 */
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0 + 8, gy); ctx.lineTo(x0 + w - 8, gy); ctx.stroke();
    /* 기준선 (무부하 높이) */
    ctx.setLineDash([3, 3]); ctx.strokeStyle = rgba(pal.line, 0.35);
    ctx.beginPath(); ctx.moveTo(x0 + 12, restY); ctx.lineTo(x0 + w - 12, restY); ctx.stroke();
    ctx.setLineDash([]);
    /* 코일 스프링 (지그재그 3단) */
    var coils = 12, top = topY + h * 0.04, bot = podY - (compact ? 13 : 15);
    ctx.strokeStyle = rgba(pal.line, 0.72); ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx, top);
    for (var i = 1; i <= coils; i++) {
      var fy = top + (bot - top) * (i / coils);
      var fx = cx + ((i % 2 === 0 ? 1 : -1) * Math.min(11, w * 0.11));
      ctx.lineTo(fx, fy);
    }
    ctx.lineTo(cx, bot);
    ctx.stroke();
    /* 상단 고정 블록 */
    ctx.fillStyle = rgba(pal.line, 0.28);
    ctx.fillRect(cx - 16, top - 6, 32, 5);
    /* 콕핏 포드 */
    var pw = compact ? 46 : 58, ph = compact ? 16 : 19;
    ctx.fillStyle = rgba(pal.armor, 0.16);
    ctx.strokeStyle = rgba(pal.armor, 0.72);
    ctx.lineWidth = 1.1;
    roundRect(ctx, cx - pw / 2, podY - ph / 2, pw, ph, 5);
    ctx.fill(); ctx.stroke();
    /* 포드 내부 앰버 광 */
    ctx.fillStyle = rgba(pal.halo, 0.55);
    ctx.beginPath(); ctx.arc(cx, podY, 2.4, 0, Math.PI * 2); ctx.fill();
    /* 침하 게이지 (오른쪽 눈금) */
    var gx = x0 + w - 12;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(gx, restY - 10); ctx.lineTo(gx, restY + 0.25 * pxPerM + 10); ctx.stroke();
    ctx.fillStyle = rgba(pal.halo, 0.9);
    ctx.fillRect(gx - 3, restY + sp.x() * pxPerM * 1.0 - 1, 6, 2);
    /* 수치 */
    var cm = (sp.x() * 100);
    ctx.fillStyle = rgba(pal.armor, 0.82);
    ctx.font = '600 ' + (compact ? 9 : 10) + 'px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('ζ ' + sp.metrics().zeta.toFixed(2) + ' · x ' + (cm >= 0 ? '+' : '') + cm.toFixed(1) + 'cm', x0 + 8, gy + (compact ? 11 : 14));
    if (!compact) {
      ctx.fillStyle = 'rgba(168,181,199,0.75)';
      ctx.font = '500 9px ui-monospace, Menlo, monospace';
      ctx.fillText('임계 감쇠 서스펜션 · 최대 침하 ' + (sp.metrics().maxSink * 100).toFixed(1) + 'cm @' + sp.metrics().tPeak.toFixed(2) + 's', x0 + 8, gy + 27);
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ══════════════════════════════════════════════════════════════════
   * 5. 미리보기 모드 (기체 도감 상세)
   * ══════════════════════════════════════════════════════════════════ */
  function drawPreview(inst) {
    var ctx = inst.ctx, W = inst.w, H = inst.h, pal = inst.palette, sp = inst.spring;
    ctx.clearRect(0, 0, W, H);

    /* 배경 그라디언트 */
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, rgba(pal.line, 0.055));
    bg.addColorStop(0.55, 'rgba(8,12,22,0.30)');
    bg.addColorStop(1, 'rgba(5,8,16,0.62)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    /* 어깨 걸쇠 바 (베일 고정부) */
    var barX = W * 0.075, barY = H * 0.135, barW = W * 0.47, barH = Math.max(7, H * 0.036);
    var barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    barGrad.addColorStop(0, rgba(pal.armor, 0.12));
    barGrad.addColorStop(0.5, rgba(pal.armor, 0.42));
    barGrad.addColorStop(1, rgba(pal.armor, 0.14));
    ctx.fillStyle = barGrad;
    roundRect(ctx, barX, barY - barH, barW, barH, barH / 2); ctx.fill();
    ctx.strokeStyle = rgba(pal.line, 0.55); ctx.lineWidth = 0.9;
    roundRect(ctx, barX, barY - barH, barW, barH, barH / 2); ctx.stroke();

    /* 실크 베일 */
    drawVeil(inst, W * 0.095, barY + 1, 1);

    /* 서스펜션 게이지 (우측) */
    drawGauge(inst, W * 0.56, H * 0.07, W * 0.40, H * 0.78, true);

    /* 푸터 캡션 */
    ctx.fillStyle = 'rgba(168,181,199,0.78)';
    ctx.font = '600 9px ' + "'Pretendard','Apple SD Gothic Neo',sans-serif";
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('SILK VEIL · VERLET ' + inst.veil.cols + '×' + inst.veil.rows + ' · 1/60s FIXED STEP', 12, H - 10);
    ctx.textAlign = 'right';
    ctx.fillStyle = rgba(pal.line, 0.82);
    ctx.fillText('탭 = 착지 충격', W - 12, H - 10);
  }

  /* ══════════════════════════════════════════════════════════════════
   * 6. 각성 모드 (기동 의식 오버레이)
   * ══════════════════════════════════════════════════════════════════ */
  function drawAwaken(inst) {
    var ctx = inst.ctx, W = inst.w, H = inst.h, pal = inst.palette;
    ctx.clearRect(0, 0, W, H);

    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(10,15,28,0.62)');
    bg.addColorStop(0.6, 'rgba(5,8,16,0.42)');
    bg.addColorStop(1, 'rgba(3,5,11,0.86)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    /* 별먼지 점 (정적 · 아주 옅게) */
    ctx.fillStyle = 'rgba(230,236,246,0.16)';
    var seed = 7;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (var s = 0; s < 46; s++) {
      var sx = rnd() * W, sy = rnd() * H * 0.8, sr = rnd() * 1.1 + 0.3;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    }

    var gy = H * 0.885;
    var figH = Math.min(H * 0.80, W * 0.68);
    var cx = W * 0.35;
    var pxPerM = figH / TUNING.MECH_HEIGHT_M;
    var rise = inst.rise;
    var sink = inst.spring.x() * pxPerM;           // 양수 = 아래로 침하
    var crouch = 0.265 * figH * (1 - rise);
    var sw = figH * 0.086;                          // 어깨 반폭
    var hw = figH * 0.056;                          // 골반 반폭
    var baseShoulderY = gy - figH * 0.845;
    var baseHipY = gy - figH * 0.50;
    var headR = figH * 0.052;
    var haloR = figH * 0.21;
    var shoulderY = baseShoulderY + crouch + sink;
    var hipY = baseHipY + crouch + sink;
    var headY = shoulderY - figH * 0.085;

    /* 지면 + 그림자 */
    var gg = ctx.createLinearGradient(0, gy - 14, 0, gy + 14);
    gg.addColorStop(0, 'rgba(255,255,255,0)');
    gg.addColorStop(0.5, 'rgba(232,196,122,0.16)');
    gg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gg; ctx.fillRect(W * 0.04, gy - 14, W * 0.92, 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(W * 0.05, gy); ctx.lineTo(W * 0.95, gy); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse(cx, gy + 1.5, figH * 0.20, figH * 0.018, 0, 0, Math.PI * 2); ctx.fill();

    /* 공명 광배 (몸 뒤) */
    if (inst.halo > 0.001) {
      var hy = shoulderY - figH * 0.035;
      var pulse = 0.82 + 0.18 * Math.sin(inst.t * 2.2);
      var rg = ctx.createRadialGradient(cx, hy, haloR * 0.15, cx, hy, haloR * 1.45);
      rg.addColorStop(0, rgba(pal.halo, 0.44 * inst.halo * pulse));
      rg.addColorStop(0.55, rgba(pal.halo, 0.18 * inst.halo * pulse));
      rg.addColorStop(1, rgba(pal.halo, 0));
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.ellipse(cx, hy, haloR * 1.45, haloR * 0.78, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba(pal.glow, 0.78 * inst.halo);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(cx, hy, haloR, haloR * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = rgba(pal.glow, 0.34 * inst.halo);
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(cx, hy, haloR * 0.72, haloR * 0.30, 0, 0, Math.PI * 2); ctx.stroke();
    }

    /* 실크 베일 (몸 뒤 → 오른쪽으로 흐름) */
    var veilAx = cx + sw * 0.84, veilAy = shoulderY - figH * 0.018;
    drawVeil(inst, veilAx, veilAy, 0.95);

    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    /* ── 다리 (무릎 굽힘 = crouch · 양 무릎 앞쪽으로 접힘) ── */
    var kneeOut = figH * 0.040 * (1 - rise);
    var ankleY = gy - figH * 0.030;   // 발은 지면 고정
    var hipL = [cx - hw * 0.75, hipY], hipR = [cx + hw * 0.75, hipY];
    var kneeL = [cx - hw * 0.55 - kneeOut, (hipY + ankleY) * 0.5 + figH * 0.022 * (1 - rise)];
    var kneeR = [cx + hw * 0.62 + kneeOut, (hipY + ankleY) * 0.5 + figH * 0.022 * (1 - rise)];
    var ankL = [cx - hw * 0.60, ankleY], ankR = [cx + hw * 0.62, ankleY];
    function limb(a, b, w1) {
      ctx.strokeStyle = rgba(pal.line, 0.78); ctx.lineWidth = w1 || 2.2;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.strokeStyle = rgba(pal.armor, 0.20); ctx.lineWidth = (w1 || 2.2) * 2.4;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.strokeStyle = rgba(pal.line, 0.78); ctx.lineWidth = w1 || 2.2;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    limb(hipL, kneeL, 2.6); limb(kneeL, ankL, 2.2);
    limb(hipR, kneeR, 2.6); limb(kneeR, ankR, 2.2);
    /* 하이힐 사바톤 */
    function sabaton(ank) {
      ctx.fillStyle = rgba(pal.armor, 0.22);
      ctx.strokeStyle = rgba(pal.line, 0.82); ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ank[0] - figH * 0.020, ank[1] - 3);
      ctx.lineTo(ank[0] + figH * 0.030, ank[1] - 3);
      ctx.lineTo(ank[0] + figH * 0.038, gy);
      ctx.lineTo(ank[0] + figH * 0.006, ank[1] + 1);
      ctx.lineTo(ank[0] - figH * 0.020, gy);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    sabaton(ankL); sabaton(ankR);

    /* ── 몸통 ── */
    var torso = [[cx - hw, hipY], [cx + hw, hipY], [cx + sw, shoulderY], [cx - sw, shoulderY]];
    ctx.beginPath();
    ctx.moveTo(torso[0][0], torso[0][1]);
    for (var ti = 1; ti < torso.length; ti++) ctx.lineTo(torso[ti][0], torso[ti][1]);
    ctx.closePath();
    ctx.fillStyle = rgba(pal.armor, 0.12); ctx.fill();
    ctx.strokeStyle = rgba(pal.line, 0.85); ctx.lineWidth = 1.5; ctx.stroke();

    /* 흉부 콕핏 해치 (좌우 슬라이드 패널) */
    var hatchW = sw * 1.18, hatchH = figH * 0.092;
    var hatchX = cx - hatchW / 2, hatchY = shoulderY + figH * 0.015;
    /* 내부 (해치 열림 정도에 따라 앰버 발광) */
    if (inst.hatch > 0.01) {
      var ig = ctx.createLinearGradient(hatchX, hatchY, hatchX + hatchW, hatchY + hatchH);
      ig.addColorStop(0, rgba(pal.halo, 0.16 * inst.hatch));
      ig.addColorStop(0.5, 'rgba(255,238,205,' + (0.52 * inst.hatch + 0.10 * inst.halo) + ')');
      ig.addColorStop(1, rgba(pal.halo, 0.16 * inst.hatch));
      ctx.fillStyle = ig;
      ctx.fillRect(hatchX, hatchY, hatchW, hatchH);
    }
    ctx.strokeStyle = rgba(pal.armor, 0.55); ctx.lineWidth = 1;
    ctx.strokeRect(hatchX, hatchY, hatchW, hatchH);
    var panelW = hatchW / 2, slide = inst.hatch * panelW * 0.86;
    function panel(px) {
      ctx.fillStyle = rgba(pal.armor, 0.30);
      ctx.strokeStyle = rgba(pal.line, 0.9); ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px, hatchY); ctx.lineTo(px + panelW, hatchY); ctx.lineTo(px + panelW, hatchY + hatchH); ctx.lineTo(px, hatchY + hatchH); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    panel(hatchX - slide);
    panel(hatchX + panelW + slide);
    /* 탑승 완료 후 내부 기사·신부 점 */
    if (inst.boardPilot > 0.95) {
      ctx.fillStyle = rgba(pal.glow, 0.95);
      ctx.beginPath(); ctx.arc(cx - hatchW * 0.13, hatchY + hatchH * 0.52, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    if (inst.boardPartner > 0.95) {
      ctx.fillStyle = 'rgba(230,240,255,0.95)';
      ctx.beginPath(); ctx.arc(cx + figH * 0.008, shoulderY - figH * 0.012, 1.5, 0, Math.PI * 2); ctx.fill();
    }

    /* ── 목 · 머리 · 투구 크레스트 ── */
    ctx.strokeStyle = rgba(pal.line, 0.85); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, shoulderY); ctx.lineTo(cx, headY + headR * 0.85); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, headY - headR * 1.42);              // 크레스트 끝
    ctx.lineTo(cx + headR * 0.78, headY - headR * 0.2);
    ctx.lineTo(cx + headR * 0.55, headY + headR * 0.9);
    ctx.lineTo(cx - headR * 0.55, headY + headR * 0.9);
    ctx.lineTo(cx - headR * 0.78, headY - headR * 0.2);
    ctx.closePath();
    ctx.fillStyle = rgba(pal.armor, 0.16); ctx.fill();
    ctx.strokeStyle = rgba(pal.line, 0.88); ctx.lineWidth = 1.3; ctx.stroke();
    /* 안면 슬릿 */
    ctx.strokeStyle = rgba(pal.glow, 0.72 + 0.25 * inst.halo); ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(cx - headR * 0.34, headY - headR * 0.05); ctx.lineTo(cx + headR * 0.34, headY - headR * 0.05); ctx.stroke();

    /* ── 어깨 아크 ── */
    ctx.strokeStyle = rgba(pal.line, 0.8); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx - sw * 0.92, shoulderY + figH * 0.028, sw * 0.52, Math.PI * 0.95, Math.PI * 1.95); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + sw * 0.92, shoulderY + figH * 0.028, sw * 0.52, Math.PI * 1.05, Math.PI * 2.05); ctx.stroke();

    /* ── 1.78m · 1.65m 진실 스케일 인물 (좌측 기준선 + 탑승 경로) ── */
    var pilotH = TUNING.HUMAN_PILOT_M * pxPerM;
    var brideH = TUNING.HUMAN_BRIDE_M * pxPerM;
    function human(px, footY, hh, col) {
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(px, footY - hh + hh * 0.09, hh * 0.085, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px, footY - hh * 0.80); ctx.lineTo(px, footY - hh * 0.36);      // 몸통
      ctx.moveTo(px, footY - hh * 0.36); ctx.lineTo(px - hh * 0.14, footY);       // 다리
      ctx.moveTo(px, footY - hh * 0.36); ctx.lineTo(px + hh * 0.14, footY);
      ctx.moveTo(px - hh * 0.17, footY - hh * 0.58); ctx.lineTo(px + hh * 0.17, footY - hh * 0.58); // 팔
      ctx.stroke();
    }
    /* 기준 인물 (지면 왼쪽) */
    var refX = W * 0.085;
    human(refX, gy, pilotH, rgba(pal.armor, 0.72));
    human(refX + pilotH * 0.62, gy, brideH, rgba(pal.armor, 0.55));
    ctx.strokeStyle = rgba(pal.line, 0.6); ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(refX - 10, gy - pilotH); ctx.lineTo(refX + 10, gy - pilotH); ctx.stroke();
    ctx.fillStyle = 'rgba(168,181,199,0.85)';
    ctx.font = '600 9px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('1.78m · 1.65m (1:19)', refX - 10, gy + 14);

    /* 탑승 이동 (베지어) */
    function bezier(p0, p1, p2, t) {
      var u = 1 - t;
      return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
    }
    if (inst.boardPilot > 0 && inst.boardPilot < 1) {
      var pp = bezier([cx - figH * 0.20, gy], [cx - figH * 0.24, shoulderY + figH * 0.02], [cx - hatchW * 0.13, hatchY + hatchH * 0.55], inst.boardPilot);
      human(pp[0], pp[1], pilotH, rgba(pal.glow, 0.95));
    } else if (inst.boardPilot <= 0) {
      human(cx - figH * 0.20, gy, pilotH, rgba(pal.armor, 0.72));
    }
    if (inst.boardPartner > 0 && inst.boardPartner < 1) {
      var bp = bezier([cx + figH * 0.20, gy], [cx + figH * 0.26, shoulderY - figH * 0.06], [cx + figH * 0.008, shoulderY - figH * 0.012], inst.boardPartner);
      human(bp[0], bp[1], brideH, 'rgba(226,240,255,0.95)');
    } else if (inst.boardPartner <= 0) {
      human(cx + figH * 0.20, gy, brideH, rgba(pal.armor, 0.72));
    }

    /* 라벨 */
    ctx.font = '600 9.5px ' + "'Pretendard','Apple SD Gothic Neo',sans-serif";
    ctx.textAlign = 'right';
    ctx.fillStyle = rgba(pal.line, 0.86);
    if (inst.hatch > 0.05) {
      ctx.strokeStyle = rgba(pal.line, 0.5); ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(hatchX, hatchY + hatchH * 0.5); ctx.lineTo(hatchX - 16, hatchY + hatchH * 0.5); ctx.stroke();
      ctx.fillText('콕핏 해치', hatchX - 20, hatchY + hatchH * 0.5 + 3);
    }
    ctx.textAlign = 'right';
    if (inst.halo > 0.05) {
      ctx.fillStyle = rgba(pal.glow, 0.85 * inst.halo);
      ctx.fillText('공명 광배', cx - haloR - 8, shoulderY - figH * 0.02);
    }
    ctx.textAlign = 'left';

    /* 서스펜션 침하 게이지 (발 옆) */
    var sgx = cx + figH * 0.33;
    ctx.strokeStyle = rgba(pal.line, 0.5); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sgx, gy - figH * 0.16); ctx.lineTo(sgx, gy + 2); ctx.stroke();
    ctx.fillStyle = rgba(pal.halo, 0.92);
    ctx.fillRect(sgx - 4, gy - Math.max(0, inst.spring.x() * pxPerM * 4) - 1, 8, 2);
    ctx.fillStyle = 'rgba(168,181,199,0.85)';
    ctx.font = '600 9px ui-monospace, Menlo, monospace';
    ctx.fillText('서스펜션 ' + (inst.spring.x() * 100).toFixed(1) + 'cm', sgx - 8, gy + 14);

    ctx.restore();
  }

  /* ══════════════════════════════════════════════════════════════════
   * 7. 전역 tick — app.js rAF 에서 호출
   * ══════════════════════════════════════════════════════════════════ */
  function canvasVisible(cv) {
    var r = cv.getBoundingClientRect();
    return r.width >= 8 && r.height >= 8 && r.right > 0 && r.bottom > 0 &&
      r.left < (window.innerWidth || 1e9) && r.top < (window.innerHeight || 1e9);
  }

  function tick(dtReal) {
    frames++;
    /* 실시간(시퀀스 타이밍용)과 적분용(클램프)을 분리 — 느린 기기에서도 기동 의식은 제 때 진행 */
    var dtSeq = clamp(dtReal || 0, 0, TUNING.MAX_REAL_DT);
    var dtCloth = clamp(dtReal || 0, 0, TUNING.CLOTH_DT_CLAMP);
    lastDt = dtSeq;
    for (var i = instances.length - 1; i >= 0; i--) {
      var inst = instances[i];
      if (!inst.canvas.isConnected) { dispose(inst); continue; }
      if (!canvasVisible(inst.canvas)) { lastSubsteps = 0; continue; }   // 닫힌 드로어(화면 밖)는 휴식
      if (!fit(inst)) continue;                 // 숨겨진 패널(폭 0)은 건너뜀
      inst.t += dtSeq;
      if (inst.mode === 'awaken') sequenceUpdate(inst, dtSeq);

      /* 고정 스텝 누적기 — 최대 3 서브스텝 (프레임이 느려도 시간이 폭주하지 않음) */
      inst.acc += dtCloth;
      var steps = 0;
      while (inst.acc >= TUNING.FIXED_STEP && steps < TUNING.MAX_SUBSTEPS) {
        stepInstance(inst, TUNING.FIXED_STEP);
        inst.acc -= TUNING.FIXED_STEP;
        steps++;
      }
      if (inst.acc > TUNING.FIXED_STEP) inst.acc = 0;
      lastSubsteps = steps;

      if (inst.mode === 'awaken') drawAwaken(inst); else drawPreview(inst);
    }
  }

  function stepInstance(inst, dt) {
    inst.stepCount++;
    /* 포인터 돌풍 감쇠 */
    inst.gust *= Math.exp(-dt * 2.4);
    var v = inst.veil;
    var windBase = v.h * 1.35 * (Math.sin(inst.t * 1.05) * 0.58 + Math.sin(inst.t * 1.87 + 1.3) * 0.32 + 0.12);
    var windX = windBase + inst.gust;
    var windY = v.h * 0.22 * Math.sin(inst.t * 2.3 + 0.7);
    v.step(dt, { windX: windX, windY: windY, time: inst.t, gravity: v.h * 2.15 });

    /* 스프링: 임계 감쇠 자유 응답 */
    inst.spring.step(dt);
  }

  function stats() {
    var active = 0, particles = 0, aw = null;
    for (var i = 0; i < instances.length; i++) {
      if (!instances[i].canvas.isConnected || !canvasVisible(instances[i].canvas)) continue;
      active++;
      particles += instances[i].veil ? instances[i].veil.pts.length : 0;
      if (instances[i].mode === 'awaken') aw = instances[i];
    }
    return {
      frames: frames, instances: active, mounted: instances.length, particles: particles,
      lastDt: +lastDt.toFixed(4), fixedStep: +TUNING.FIXED_STEP.toFixed(4),
      maxSubsteps: TUNING.MAX_SUBSTEPS, substepsLast: lastSubsteps,
      spring: instances.length ? instances[0].spring.metrics() : null,
      awaken: aw ? sequenceState(aw) : null,
      awakenSpring: aw ? aw.spring.metrics() : null,
      ctxLost: 0
    };
  }

  function getAwaken() {
    var aw = null;
    for (var i = 0; i < instances.length; i++) if (instances[i].mode === 'awaken' && instances[i].canvas.isConnected) aw = instances[i];
    if (!aw) return null;
    return {
      state: sequenceState(aw),
      spring: aw.spring.metrics(),
      veil: { cols: aw.veil.cols, rows: aw.veil.rows, points: aw.veil.pts.length, constraints: aw.veil.constraints.length }
    };
  }

  function replayAwakenAll() {
    for (var i = 0; i < instances.length; i++) if (instances[i].mode === 'awaken') replayAwaken(instances[i]);
  }

  var API = {
    TUNING: TUNING,
    createSpring: createSpring,
    createVeil: createVeil,
    mount: mount,
    dispose: dispose,
    replayAwaken: replayAwakenAll,
    tick: tick,
    stats: stats,
    getAwaken: getAwaken
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.ARKA_CLOTH = API;
})(typeof window !== 'undefined' ? window : globalThis);
