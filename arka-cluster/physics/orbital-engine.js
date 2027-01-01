/* 《아르카 성단》 물리엔진 1단계 — 궤도 · 시간 · 관성 (비강체 표현 레이어)
 * ──────────────────────────────────────────────────────────────────────────
 * 담당 범위 (MUSE 강체 물리 PR #1030 rigid_body_physics_v1 v1.1.0 과 중복 금지):
 *   1) 케플러 타원 궤도 — 이심률 e · 장반경 a · 각운동량 보존 dθ/dt = L / r²
 *      (r(θ) = a(1−e²)/(1+e cos θ), h = ±√(μ a(1−e²)), μ = n² a³)
 *   2) 아르카 게이트 중심 위상 맥박 동기화 — 모든 공전 주기는 게이트 맥박 주기(8초)의
 *      정수배로 양자화되고, 항성 호흡 · 게이트 회전이 같은 위상(gatePhase)을 공유한다.
 *   3) 시간의 호흡 — ⏸ · 1× · 5× · 30× 배속과 성단 시계(신력 452년 · 일차).
 *   4) 성진 관성 패럴랙스 — 카메라 회전/줌 속도의 임계 감쇠 스프링 지연(미세 NDC 오프셋).
 *   5) 항로 광자 펄스 중력 우물 가속/감속 — shader 와 같은 해석식 D(x) 를 제공.
 * 강체 충돌 · 임펄스 솔버 · 관절 토크는 이 파일에 없다 (laws/physics-contract.md 참조).
 * 격리: arka-cluster/ 밖의 어떤 파일도 참조하지 않는다.
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  var TUNING = Object.freeze({
    GATE_PULSE_PERIOD: 8.0,      // sim seconds — 아르카 게이트 위상 맥박 1주기
    TIME_SCALES: Object.freeze([0, 1, 5, 30]),
    TIME_LABELS: Object.freeze(['⏸', '1×', '5×', '30×']),
    DAYS_PER_SIM_SEC: 0.5,       // 1× : 0.5 성단일/초 (1일 = 2초, 1년 ≈ 12분)
    EPOCH_YEAR: 452,             // 신력 452년
    EPOCH_DOY: 1,                // 1일차
    DAYS_PER_YEAR: 365,
    MAX_REAL_DT: 0.05,           // 초 (프레임 dt 클램프)
    KEPLER_SUBSTEP: 0.03,        // sim seconds 상한
    KEPLER_MAX_ANGLE: 0.08,      // rad / substep 상한
    LANE_WELL_K: 3.0,            // 항로 우물 감쇠 계수
    LANE_WELL_GATE: 0.55,        // 게이트 항로 우물 깊이 (x=0 에서 속도 ≈ 2.22×)
    LANE_WELL_RING: 0.18,        // 외곽 순환 항로 우물 깊이
    INERTIA_GAIN: 0.0016,        // rad/s → NDC
    INERTIA_MAX: 0.0055,
    INERTIA_OMEGA: 9.0           // 임계 감쇠 스프링 고유진동수 (rad/s)
  });

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function wrapPi(a) {
    a = (a + Math.PI) % TAU;
    if (a < 0) a += TAU;
    return a - Math.PI;
  }

  /* ── 게이트 맥박에 공전 주기를 양자화 (궤도 공명 · 위상 동기) ── */
  function quantizePeriod(period, pulse) {
    pulse = pulse || TUNING.GATE_PULSE_PERIOD;
    var k = Math.max(1, Math.round(period / pulse));
    return { period: k * pulse, resonance: k };
  }

  /* ── 케플러 궤도 (실시간 적분 dθ/dt = h / r(θ)² · RK2 미드포인트) ──
   * opt: { a, e, period, dir(+1|-1), periapsis, phase }
   *   phase = 초기 pivot 각 α = θ + ω (기존 원궤도 phase 인자를 그대로 이어받는다)
   */
  function createKepler(opt) {
    var a = opt.a;
    var e = clamp(opt.e || 0, 0, 0.6);
    var period = opt.period;
    var dir = opt.dir < 0 ? -1 : 1;
    var n = TAU / period;              // 평균 운동
    var mu = n * n * a * a * a;        // 중심 인력 파라미터
    var p = a * (1 - e * e);           // 반직경 (semi-latus rectum)
    var h = dir * Math.sqrt(mu * p);   // 비각운동량 (부호 = 공전 방향)
    var omega = opt.periapsis || 0;    // 근점 인수
    var theta = wrapPi((opt.phase || 0) - omega); // 진근점 이각 ν (근점 기준)
    var r = p / (1 + e * Math.cos(theta));
    var substeps = 0;
    /* 초기 θ 에 대응하는 평균근점이각 (해석해 검증용 — 생성 시 1회 고정) */
    var M0 = (function () {
      var E0 = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(theta / 2), Math.sqrt(1 + e) * Math.cos(theta / 2));
      return E0 - e * Math.sin(E0);
    })();

    function rAt(th) { return p / (1 + e * Math.cos(th)); }
    function thetaDotAt(th) { var rr = rAt(th); return h / (rr * rr); }

    function step(dtSim) {
      if (!(dtSim > 0)) return;
      var remain = dtSim;
      var count = 0;
      while (remain > 1e-9 && count < 256) {
        var rr = rAt(theta);
        var w = Math.abs(h) / (rr * rr);
        var dt = Math.min(remain, TUNING.KEPLER_SUBSTEP, TUNING.KEPLER_MAX_ANGLE / Math.max(w, 1e-5));
        /* RK2 미드포인트: k1 = dθ/dt(θ), k2 = dθ/dt(θ + ½·dt·k1) */
        var k1 = h / (rr * rr);
        var rMid = rAt(theta + 0.5 * dt * k1);
        var k2 = h / (rMid * rMid);
        theta = wrapPi(theta + dt * k2);
        remain -= dt;
        count++;
      }
      r = rAt(theta);
      substeps = count;
    }

    return {
      a: a, e: e, period: period, n: n, mu: mu, p: p, h: h, dir: dir, omega: omega,
      step: step,
      rAt: rAt,
      thetaDotAt: thetaDotAt,
      theta: function () { return theta; },
      r: function () { return r; },
      alpha: function () { return theta + omega; },   // pivot.rotation.y
      substepsLast: function () { return substeps; },
      /* 케플러 방정식 해석해 (검증 기준 · 평균운동은 dir 부호로 전진) */
      analyticAt: function (t) {
        var M = wrapPi(dir * n * t + M0);
        var E = solveEccentricAnomaly(M, e);
        return { E: E, r: a * (1 - e * Math.cos(E)), nu: trueAnomaly(E, e), M: M };
      },
      state: function () {
        return { theta: theta, r: r, alpha: theta + omega, h: h, e: e, a: a, period: period, substeps: substeps };
      }
    };
  }

  /* ── 케플러 방정식 E − e·sinE = M (뉴턴 6회) ── */
  function solveEccentricAnomaly(M, e) {
    var E = M;
    for (var i = 0; i < 6; i++) {
      var f = E - e * Math.sin(E) - M;
      var fp = 1 - e * Math.cos(E);
      E -= f / fp;
    }
    return E;
  }
  function trueAnomaly(E, e) {
    return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  }

  /* ── 성단 시간 — 시간의 호흡(배속) + 성단 시계 ── */
  function createTimeFlow(opt) {
    opt = opt || {};
    var scaleIdx = opt.scaleIdx != null ? opt.scaleIdx : 1;
    var day = opt.day || 0;        // 신력 452년 1일차로부터 지난 성단일
    var simTime = 0;               // 배속이 곱해진 가상 시간 (초)
    var realTime = 0;
    return {
      tick: function (dtReal) {
        var clamped = clamp(dtReal, 0, TUNING.MAX_REAL_DT);
        realTime += clamped;
        var dtSim = clamped * TUNING.TIME_SCALES[scaleIdx];
        simTime += dtSim;
        day += dtSim * TUNING.DAYS_PER_SIM_SEC;
        return dtSim;
      },
      scale: function () { return TUNING.TIME_SCALES[scaleIdx]; },
      scaleIdx: function () { return scaleIdx; },
      label: function () { return TUNING.TIME_LABELS[scaleIdx]; },
      setScaleIdx: function (i) { scaleIdx = clamp(i | 0, 0, TUNING.TIME_SCALES.length - 1); return scaleIdx; },
      /* 기록(연대기) 복원용 — 성단일만 되돌리거나 앞당긴다 (음수 불가) */
      setDay: function (d) { var v = Number(d); if (isFinite(v) && v >= 0) day = v; return day; },
      cycleScale: function () { scaleIdx = (scaleIdx + 1) % TUNING.TIME_SCALES.length; return scaleIdx; },
      day: function () { return day; },
      simTime: function () { return simTime; },
      realTime: function () { return realTime; },
      gatePhase: function () { return (simTime % TUNING.GATE_PULSE_PERIOD) / TUNING.GATE_PULSE_PERIOD; },
      gateAngle: function () { return (simTime / TUNING.GATE_PULSE_PERIOD) * TAU; },
      clock: function () {
        var totalDay = TUNING.EPOCH_DOY + Math.floor(day);
        var year = TUNING.EPOCH_YEAR + Math.floor((totalDay - 1) / TUNING.DAYS_PER_YEAR);
        var doy = ((totalDay - 1) % TUNING.DAYS_PER_YEAR) + 1;
        return {
          year: year, doy: doy, day: day,
          label: '신력 ' + year + '년 · ' + doy + '일차',
          short: year + '.' + doy
        };
      },
      snapshot: function () {
        var c = this.clock();
        return {
          scaleIdx: scaleIdx, scale: TUNING.TIME_SCALES[scaleIdx], label: TUNING.TIME_LABELS[scaleIdx],
          day: +day.toFixed(3), simTime: +simTime.toFixed(2), realTime: +realTime.toFixed(2),
          gatePhase: +this.gatePhase().toFixed(3), clock: c.label, year: c.year, doy: c.doy
        };
      }
    };
  }

  /* ── 성진 관성 패럴랙스 — 카메라 각속도/줌 속도에 임계 감쇠 스프링 지연 ── */
  function createInertia(opt) {
    opt = opt || {};
    var omega = opt.omega || TUNING.INERTIA_OMEGA;
    var k = omega * omega, c = 2 * omega;
    var x = 0, vx = 0, y = 0, vy = 0, z = 0, vz = 0;
    var targetX = 0, targetY = 0, targetZ = 0;

    function springStep(pos, vel, target, dt) {
      var n = Math.max(1, Math.ceil(dt / (1 / 240)));
      var h = dt / n;
      for (var i = 0; i < n; i++) {
        var acc = -k * (pos - target) - c * vel;
        vel += acc * h;
        pos += vel * h;
      }
      return [pos, vel];
    }

    return {
      update: function (dtReal, dTheta, dPitch, dDist) {
        var dt = clamp(dtReal || 0, 0, TUNING.MAX_REAL_DT);
        var vTheta = dt > 0 ? dTheta / dt : 0;
        var vPitch = dt > 0 ? dPitch / dt : 0;
        var vDist = dt > 0 ? dDist / dt : 0;
        /* 카메라가 움직인 반대 방향으로 성진이 살짝 늦게 따라온다 */
        targetX = clamp(-vTheta * TUNING.INERTIA_GAIN, -TUNING.INERTIA_MAX, TUNING.INERTIA_MAX);
        targetY = clamp(vPitch * TUNING.INERTIA_GAIN, -TUNING.INERTIA_MAX, TUNING.INERTIA_MAX);
        targetZ = clamp(-vDist * 0.00035, -0.06, 0.06);
        if (dt > 0) {
          var a = springStep(x, vx, targetX, dt); x = a[0]; vx = a[1];
          var b = springStep(y, vy, targetY, dt); y = b[0]; vy = b[1];
          var d = springStep(z, vz, targetZ, dt); z = d[0]; vz = d[1];
        }
        return { x: x, y: y, z: z };
      },
      state: function () {
        return { x: +x.toFixed(5), y: +y.toFixed(5), z: +z.toFixed(4), targetX: +targetX.toFixed(5), targetY: +targetY.toFixed(5) };
      }
    };
  }

  /* ── 항로 광자 펄스 중력 우물 좌표 (GLSL LANE_FS 와 동일식) ──
   * D(x) = x − (well/k)(1 − e^{−k x});  D'(x) = 1 − well·e^{−k x} = 1 / speedFactor(x)
   * x=0 이 아르카 게이트 쪽(우물 중심), x=1 이 항성계 끝.
   */
  function laneWellCoordinate(x, well, k) {
    k = k || TUNING.LANE_WELL_K;
    return x - (well / k) * (1 - Math.exp(-k * x));
  }
  function laneSpeedFactor(x, well, k) {
    k = k || TUNING.LANE_WELL_K;
    return 1 / (1 - well * Math.exp(-k * x));
  }

  /* ── 자체 검증 — 각운동량 보존 · 주기 · 게이트 공명 · 우물 가속 ── */
  function verifyKepler(spec) {
    /* spec: {a, e, period, dir, periapsis, phase} — 궤도 하나를 2주기 적분해 계측 */
    var o = createKepler(spec);
    var steps = 4000;
    var dt = o.period / (steps / 2);   // 2주기
    var minFlux = Infinity, maxFlux = -Infinity;
    var maxThetaDotErr = 0;
    var totalAngle = 0;
    var prevTheta = o.theta();
    for (var i = 0; i < steps; i++) {
      var before = o.r();
      o.step(dt);
      var dTheta = o.theta() - prevTheta;
      while (dTheta > Math.PI) dTheta -= TAU;
      while (dTheta < -Math.PI) dTheta += TAU;
      prevTheta = o.theta();
      totalAngle += dTheta;
      /* 면적 속도 = ½ r² dθ/dt → 각운동량은 r²·dθ/dt */
      var flux = (before * before) * (o.thetaDotAt(o.theta() - dTheta * 0.5));
      var absFlux = Math.abs(flux);
      if (absFlux < minFlux) minFlux = absFlux;
      if (absFlux > maxFlux) maxFlux = absFlux;
      /* 해석해 진근점 이각과 현재 θ 비교 (Δt = (i+1)·dt) */
      var an = o.analyticAt((i + 1) * dt);
      var err = Math.abs(wrapPi(o.theta() - an.nu));
      if (err > maxThetaDotErr) maxThetaDotErr = err;
    }
    var expectedAngle = o.dir * TAU * 2;
    var periodRelErr = Math.abs(totalAngle - expectedAngle) / Math.abs(expectedAngle);
    var fluxVar = (maxFlux - minFlux) / Math.max(1e-9, (maxFlux + minFlux) * 0.5);
    var analyticErr = maxThetaDotErr;
    return {
      a: o.a, e: o.e, period: o.period, dir: o.dir,
      periodRelErr: +periodRelErr.toExponential(2),
      arealFluxVar: +fluxVar.toExponential(2),
      analyticMaxThetaErr: +analyticErr.toExponential(2),
      h: o.h, mu: o.mu,
      pass: periodRelErr < 5e-3 && fluxVar < 5e-3 && analyticErr < 0.05
    };
  }

  var API = {
    TUNING: TUNING,
    TAU: TAU,
    clamp: clamp,
    wrapPi: wrapPi,
    quantizePeriod: quantizePeriod,
    createKepler: createKepler,
    solveEccentricAnomaly: solveEccentricAnomaly,
    trueAnomaly: trueAnomaly,
    createTimeFlow: createTimeFlow,
    createInertia: createInertia,
    laneWellCoordinate: laneWellCoordinate,
    laneSpeedFactor: laneSpeedFactor,
    verifyKepler: verifyKepler
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.ARKA_ORBITAL = API;
})(typeof window !== 'undefined' ? window : globalThis);
