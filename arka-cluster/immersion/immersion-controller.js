/* 《아르카 성단》 4대 몰입 키트 — 라이브 브리지 (immersion-controller.js · classic script)
 * ─────────────────────────────────────────────────────────────────────────
 *  tools/arka-immersion-kit 의 ES 모듈 4종을 라이브 /arka-cluster/ 에 연결한다:
 *   ① spatial_audio.js      — 순수 WebAudio 공간 사운드 4 프리셋(기본 음소거 · 버튼 클릭으로만 해금)
 *   ② diurnal_weather.js    — 행성 시간대·날씨(천창 빛 색온도·안개·수면 파문·강설) — 3광원 예산 유지 · transmission 0
 *   ③ aging_shader_patch.js — 시간의 흔적(마모·그을음) — 1호기/2호기 몸체 PBR 머티리얼에 onBeforeCompile 1겹
 *   ④ chronicle_book.js     — 만화책 연대기(정본 연표 + 봉인된 장면 WebP 스냅샷·3줄 서사)
 *  + 경량 localStorage 흔적(방문·조립·날씨·봉인) — 다시 찾아와도 이어지는 세계.
 *
 *  #1036 후속 검수 반영(관찰 기록 분리):
 *   · 수동 '현재 장면 봉인' = kind 'observation' · canonStatus 'user_snapshot'(비정본)
 *     — 사건 버스(DOT #1038) 사건이 아니며 정본 연표를 바꾸지 않는다.
 *   · 실제 확인된/가상 사건은 고유 sourceId 로 기록 — store.add 가 같은 sourceId 재생·재실행을
 *     중복으로 잡아 새 장을 만들지 않는다.
 *
 *  app.js 가 window.ARKA_IMMERSION.bind(ctx) 로 런타임 참조를 넘기고,
 *  animate() · beginHangarScene() · finishExitHangar() 에서 tick/hook 을 호출한다.
 *  격리: arka-cluster/ 안의 파일만 읽는다. 외부 요청 없음(외부 음원 0 · 외부 폰트 0).
 * ─────────────────────────────────────────────────────────────────────────
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.1';
  /* 이 스크립트의 URL — 동적 import() 의 기준(스크립트 로드 시점에만 currentScript 가 유효) */
  var SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
  var TRACE_KEY = 'arka.cluster.immersion.traces.v1';
  var BOOK_KEY = 'arka.cluster.chronicle-book.v1';
  /* 시간의 호흡 배속(⏸ · 1× · 5× · 30×) 과 천창 시간대 진행 속도(h/s) — 1× 하루 48초 */
  var AUTO_RATE = [0, 0.5, 1.5, 4];
  /* '승인된 기준 룩'의 기준 시각 — 이 시각 + 맑음이면 4bf0eb37 의 격납고/성단 룩과 정확히 같다 */
  var SIGNATURE = { aurelion_silo: 5.5, selene_dock: 0.0 };
  var W_HANGAR = 0.85, W_CLUSTER = 0.55, W_COLOR = 0.55;

  var HANGAR_BASE = {
    aurelion: {
      planet: 'aurelion_silo', keyHex: '#ffe8c6', keyI: 1.04, ambHex: '#4a4238', ambI: 0.38,
      fogHex: '#0c0a08', fogNear: 50, fogFar: 195, bgHex: '#05070c', exp: 1.08,
      beamLin: [1.0, 0.85, 0.60], beamOpacity: 0.062
    },
    selene: {
      planet: 'selene_dock', keyHex: '#cfe3ff', keyI: 1.08, ambHex: '#354966', ambI: 0.36,
      fogHex: '#081320', fogNear: 44, fogFar: 185, bgHex: '#050a12', exp: 1.08,
      beamLin: [0.58, 0.76, 1.0], beamOpacity: 0.017
    }
  };
  var CLUSTER_BASE = { keyHex: '#fff0d8', keyI: 1.55, ambHex: '#7f93b8', ambI: 0.42, exp: 1.08 };

  var ICONS = {
    sndOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.6h3.1L12 5.9v12.2L7.1 14.4H4z"/><path d="M15.4 9.6l5 4.8M20.4 9.6l-5 4.8"/></svg>',
    sndOn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.6h3.1L12 5.9v12.2L7.1 14.4H4z"/><path d="M15.3 9.3a4.1 4.1 0 0 1 0 5.4M18 6.9a7.6 7.6 0 0 1 0 10.2"/></svg>',
    sky: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.7"/><path d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.6c2.6-1 5.2-1 8 .6 2.8-1.6 5.4-1.6 8-.6V18c-2.6-1-5.2-1-8 .6-2.8-1.6-5.4-1.6-8-.6z"/><path d="M12 6.2v12.4"/></svg>'
  };

  var ctx = null;            // app.js 브리지
  var M = null;              // { SA, DW, AG, CB }
  var loadError = '';
  var loadPromise = null;
  var audio = null;
  var soundOn = false;
  var desiredPreset = 'cluster';
  var dw = null;             // (검증용) diurnal 인스턴스 아님 — sampleDiurnal 직접 구동
  var sigCache = {};
  var trace = null;
  var store = null, book = null;
  var skyOpen = false, bookOpen = false;
  var uiBuilt = false;
  var rippleTime = 0;
  var lastPlanet = '';
  var lastReadout = 0;
  var lastTraceSave = 0;
  var seqState = { playing: false, bay: null, triggers: {} };
  var sealSeq = 0;
  var sealGuard = { added: 0, duplicates: 0 };
  var sealNote = '';
  var agingState = { aurelion: { mats: [], patched: 0, wear: -1, soot: -1 }, selene: { mats: [], patched: 0, wear: -1, soot: -1 } };
  var clusterDustBase = null;
  var BASES = null;
  var colorIssues = [];
  var reducedMotion = false;

  /* ── 유틸 ─────────────────────────────────────────────────────────────── */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function clamp01(v) { return clamp(v, 0, 1); }
  function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function hexLin(hex) {
    var h = String(hex).replace('#', '');
    var n = parseInt(h, 16);
    return [srgbToLin(((n >> 16) & 255) / 255), srgbToLin(((n >> 8) & 255) / 255), srgbToLin((n & 255) / 255)];
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtClock(h) {
    h = ((h % 24) + 24) % 24;
    var hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    return pad2(hh) + ':' + pad2(mm);
  }
  function fmtDate(iso) {
    var d = new Date(iso); if (isNaN(d.getTime())) return String(iso || '');
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtShort(iso) {
    var d = new Date(iso); if (isNaN(d.getTime())) return '';
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function $(id) { return document.getElementById(id); }

  function defaultWeather() {
    return {
      aurelion_silo: { hour: SIGNATURE.aurelion_silo, auto: true, snow: 0, stardust: 0 },
      selene_dock: { hour: SIGNATURE.selene_dock, auto: true, snow: 0, stardust: 0 }
    };
  }
  function loadTrace() {
    var def = {
      v: 1, firstSeen: new Date().toISOString(),
      visits: { aurelion: 0, selene: 0 }, assemblies: { aurelion: 0, selene: 0 }, seals: 0,
      lastBay: null, lastVisitAt: null, weather: defaultWeather(), log: []
    };
    try {
      var raw = global.localStorage && global.localStorage.getItem(TRACE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          if (typeof o.firstSeen === 'string' && o.firstSeen) def.firstSeen = o.firstSeen;
          ['aurelion', 'selene'].forEach(function (b) {
            def.visits[b] = Math.max(0, Math.floor(+((o.visits || {})[b]) || 0));
            def.assemblies[b] = Math.max(0, Math.floor(+((o.assemblies || {})[b]) || 0));
          });
          def.seals = Math.max(0, Math.floor(+o.seals || 0));
          if (o.lastBay === 'aurelion' || o.lastBay === 'selene') def.lastBay = o.lastBay;
          if (typeof o.lastVisitAt === 'string') def.lastVisitAt = o.lastVisitAt;
          var w = o.weather || {};
          ['aurelion_silo', 'selene_dock'].forEach(function (p) {
            var src = w[p] || {}, dst = def.weather[p];
            if (typeof src.hour === 'number' && isFinite(src.hour)) dst.hour = ((src.hour % 24) + 24) % 24;
            if (typeof src.auto === 'boolean') dst.auto = src.auto;
            dst.snow = clamp01(+src.snow || 0); dst.stardust = clamp01(+src.stardust || 0);
          });
          if (Array.isArray(o.log)) def.log = o.log.filter(function (e) { return e && typeof e === 'object'; }).slice(-40);
        }
      }
    } catch (e) { /* 사생활 보호 모드 · 쿼터 — 메모리 상태로 계속 */ }
    return def;
  }
  function saveTrace() {
    if (!trace) return;
    try { global.localStorage && global.localStorage.setItem(TRACE_KEY, JSON.stringify(trace)); } catch (e) { /* 무시 */ }
  }
  function pushTrace(kind, bay, label) {
    if (!trace) return;
    trace.log.push({ t: new Date().toISOString(), kind: kind, bay: bay || null, label: String(label || '') });
    if (trace.log.length > 40) trace.log = trace.log.slice(-40);
    saveTrace();
    renderTraces();
  }

  /* ── 색·세기 블렌드 (기준 시각 = 기준 룩 → 정확히 보존) ─────────────────── */
  function setColorDelta(target, baseLin, sArr, sigArr, w) {
    target.setRGB(
      clamp(baseLin[0] + (sArr[0] - sigArr[0]) * w, 0, 1.2),
      clamp(baseLin[1] + (sArr[1] - sigArr[1]) * w, 0, 1.2),
      clamp(baseLin[2] + (sArr[2] - sigArr[2]) * w, 0, 1.2)
    );
  }
  function ratio(base, s, sig, w) { return base * (1 + ((s / Math.max(1e-4, sig)) - 1) * w); }
  function mulColorDelta(target, baseArr, sArr, sigArr, w) {
    target.setRGB(
      clamp(baseArr[0] * (1 + ((sArr[0] / Math.max(1e-4, sigArr[0])) - 1) * w), 0, 1.6),
      clamp(baseArr[1] * (1 + ((sArr[1] / Math.max(1e-4, sigArr[1])) - 1) * w), 0, 1.6),
      clamp(baseArr[2] * (1 + ((sArr[2] / Math.max(1e-4, sigArr[2])) - 1) * w), 0, 1.6)
    );
  }
  function sigSample(planet) {
    if (!sigCache[planet]) sigCache[planet] = M.DW.sampleDiurnal(planet, SIGNATURE[planet], { weather: { snow: 0, stardust: 0 } });
    return sigCache[planet];
  }

  /* ── 현재 문맥 ─────────────────────────────────────────────────────────── */
  function inHangar() { return !!(ctx && ctx.isHangarActive()); }
  function currentBay() { return ctx && ctx.hangarBay() === 'selene' ? 'selene' : 'aurelion'; }
  function currentPlanet() {
    if (inHangar()) return currentBay() === 'selene' ? 'selene_dock' : 'aurelion_silo';
    return (ctx && ctx.mode() === 'selene') ? 'selene_dock' : 'aurelion_silo';
  }
  function planetState(planet) { return trace.weather[planet]; }
  function sampleNow(planet) {
    var ps = planetState(planet);
    return M.DW.sampleDiurnal(planet, ps.hour, { weather: { snow: ps.snow, stardust: ps.stardust } });
  }

  /* ── 사운드 ───────────────────────────────────────────────────────────── */
  function bayPreset(bay) { return bay === 'selene' ? 'selene_dock' : 'aurelion_silo'; }
  function applyAudioPreset(force, fade) {
    if (!audio || !soundOn) return;
    var st = audio.getState();
    if (!st.unlocked) return;
    if (!force && st.preset === desiredPreset) return;
    try { audio.setPreset(desiredPreset, { fade: fade != null ? fade : 1.2 }); } catch (e) { /* 무시 */ }
  }
  function toggleSound() {
    if (!audio) return { soundOn: false, ready: false };
    if (!soundOn) {
      soundOn = true;
      audio.setMuted(false);
      var p = audio.unlock();
      if (p && p.then) {
        p.then(function () {
          applyAudioPreset(true, 0.5);
          if (desiredPreset === 'cluster') { try { audio.trigger('resonance'); } catch (e) {} }
          pushTrace('sound', null, '공간 사운드 켜짐 — ' + (M && M.SA && M.SA.PRESETS[desiredPreset] ? M.SA.PRESETS[desiredPreset].nameKo : desiredPreset));
          syncUI();
        });
      }
    } else {
      soundOn = false;
      try { audio.setMuted(true); } catch (e) {}
      pushTrace('sound', null, '공간 사운드 꺼짐');
    }
    syncUI();
    return { soundOn: soundOn };
  }

  /* ── 날씨·시간 조작 ───────────────────────────────────────────────────── */
  function setHour(h, opts) {
    opts = opts || {};
    var planet = opts.planet || currentPlanet();
    var ps = planetState(planet);
    ps.hour = ((Number(h) || 0) % 24 + 24) % 24;
    if (opts.autoOff !== false) ps.auto = false;
    if (opts.trace !== false) {
      pushTrace('weather', inHangar() ? currentBay() : null, planetNameKo(planet) + ' · ' + M.DW.phaseLabelFor(planet, ps.hour) + ' ' + fmtClock(ps.hour) + ' (수동)');
    } else saveTrace();
    syncUI(true);
    return ps.hour;
  }
  function setAuto(on) {
    var planet = currentPlanet(); var ps = planetState(planet);
    ps.auto = !!on;
    pushTrace('weather', inHangar() ? currentBay() : null, planetNameKo(planet) + ' · 시간의 호흡 자동 동기 ' + (ps.auto ? '켬' : '끔'));
    syncUI(true);
    return ps.auto;
  }
  function setWeather(mode, opts) {
    opts = opts || {};
    var planet = opts.planet || currentPlanet(); var ps = planetState(planet);
    if (mode === 'clear') { ps.snow = 0; ps.stardust = 0; }
    else if (mode === 'snow') { ps.snow = 1; ps.stardust = 0; }
    else if (mode === 'stardust') { ps.snow = 0; ps.stardust = 1; }
    else if (mode && typeof mode === 'object') { ps.snow = clamp01(+mode.snow || 0); ps.stardust = clamp01(+mode.stardust || 0); }
    var lbl = ps.snow > 0.5 ? '강설' : (ps.stardust > 0.5 ? '성진 강하' : '맑음');
    pushTrace('weather', inHangar() ? currentBay() : null, planetNameKo(planet) + ' · 날씨 ' + lbl);
    syncUI(true);
    return { snow: ps.snow, stardust: ps.stardust };
  }
  function planetNameKo(planet) { return planet === 'selene_dock' ? '셀레네 수면 도크' : '아우렐리온 원형 사일로'; }
  function planetTitleNow() {
    var p = currentPlanet();
    if (inHangar()) return currentBay() === 'selene' ? '② 셀레네 · 빙하 대리석 수면 도크' : '① 아우렐리온 · 지하 원형 왕실 사일로';
    if (p === 'selene_dock') return '성단 분위기 · 셀레네 시간대 곡선';
    return '성단 분위기 · 아우렐리온 시간대 곡선';
  }

  /* ── 시간대·날씨 적용: 격납고 ─────────────────────────────────────────── */
  function applyHangarMood(bay, dt) {
    var H = ctx.getHangar(); if (!H) return;
    var d = H.dbg(); if (!d || !d.scene || !d.B) return;
    var b = d.B[bay]; if (!b || !b.built) return;
    var planet = bay === 'selene' ? 'selene_dock' : 'aurelion_silo';
    var ps = planetState(planet);
    var s = sampleNow(planet), sig = sigSample(planet);
    var B0 = BASES[bay];
    var w = W_HANGAR;
    if (d.keyLight) {
      setColorDelta(d.keyLight.color, B0.keyLin, s.beam.rgb, sig.beam.rgb, w);
      d.keyLight.intensity = ratio(B0.keyI, s.beam.intensity, sig.beam.intensity, w);
    }
    if (d.ambLight) {
      setColorDelta(d.ambLight.color, B0.ambLin, s.ambient.rgb, sig.ambient.rgb, w);
      d.ambLight.intensity = ratio(B0.ambI, s.ambient.intensity, sig.ambient.intensity, w);
    }
    if (d.renderer) d.renderer.toneMappingExposure = ratio(B0.exp, s.exposure, sig.exposure, w);
    if (d.scene.fog) {
      var k = s.fog.density / sig.fog.density;
      var fr = Math.pow(k, -0.8);
      d.scene.fog.near = B0.fogNear * fr; d.scene.fog.far = B0.fogFar * fr;
      setColorDelta(d.scene.fog.color, B0.fogLin, s.fog.rgb, sig.fog.rgb, W_COLOR);
    }
    if (d.scene.background && d.scene.background.isColor) setColorDelta(d.scene.background, B0.bgLin, s.sky.rgb, sig.sky.rgb, W_COLOR);
    var bm = b.beamMats && b.beamMats[0];
    if (bm && bm.uniforms && bm.uniforms.uColor) {
      mulColorDelta(bm.uniforms.uColor.value, B0.beamLin, s.beam.rgb, sig.beam.rgb, w);
      if (bm.uniforms.uOpacity) bm.uniforms.uOpacity.value = ratio(B0.beamOpacity, s.beam.intensity, sig.beam.intensity, w);
    }
    for (var mi = 0; mi < b.mist.length; mi++) {
      var mm = b.mist[mi]; if (mm.mesh && mm.mesh.material && mm.baseOp != null) mm.mesh.material.opacity = mm.baseOp * clamp(Math.pow(k, 0.6), 0.55, 1.75);
    }
    if (b.waterMat && s.water) {
      var wu = b.waterMat.uniforms;
      if (wu.uRippleIntensity) wu.uRippleIntensity.value = Math.max(0, s.water.uRippleIntensity - 0.10);
      if (wu.uRippleTime) wu.uRippleTime.value = rippleTime;
      if (wu.uRippleColor) wu.uRippleColor.value.setRGB(s.water.rippleColorRgb[0], s.water.rippleColorRgb[1], s.water.rippleColorRgb[2]);
    }
    if (b.snow) {
      b.snowState.snow = ps.snow; b.snowState.stardust = ps.stardust;
      b.snowState.drift = (s.water ? s.water.snowDrift : (0.18 + 0.24 * ps.snow));
      b.snowState.fall = (s.water ? s.water.snowFallSpeed : (0.55 + 0.55 * ps.snow)) + 0.30 * ps.stardust;
      if (ps.stardust > ps.snow) b.snow.material.color.setRGB(1.0, 0.88, 0.62);
      else b.snow.material.color.setRGB(0.88, 0.94, 1.0);
      if (ps.snow + ps.stardust <= 0.01 && b.snow.visible) b.snow.visible = false;
    }
  }

  /* ── 시간대·날씨 적용: 성단 ───────────────────────────────────────────── */
  function applyClusterMood() {
    var cr = ctx.clusterRefs(); if (!cr || !cr.keyLight) return;
    var planet = currentPlanet(); var ps = planetState(planet);
    var s = sampleNow(planet), sig = sigSample(planet);
    var w = W_CLUSTER;
    setColorDelta(cr.keyLight.color, BASES.cluster.keyLin, s.beam.rgb, sig.beam.rgb, w);
    cr.keyLight.intensity = ratio(BASES.cluster.keyI, s.beam.intensity, sig.beam.intensity, w);
    setColorDelta(cr.fillLight.color, BASES.cluster.ambLin, s.ambient.rgb, sig.ambient.rgb, w);
    cr.fillLight.intensity = ratio(BASES.cluster.ambI, s.ambient.intensity, sig.ambient.intensity, w);
    if (cr.renderer) cr.renderer.toneMappingExposure = ratio(BASES.cluster.exp, s.exposure, sig.exposure, w);
    if (cr.gateDustMat && clusterDustBase) {
      var r = s.beam.intensity / sig.beam.intensity;
      var g = clamp(1 + ((1 / Math.max(0.2, r)) - 1) * 0.22, 0.78, 1.35);
      cr.gateDustMat.uniforms.uColor.value.setRGB(clusterDustBase.r * g, clusterDustBase.g * g, clusterDustBase.b * g);
    }
  }

  /* ── 시간의 흔적: 마모·그을음 (aging_shader_patch) ────────────────────── */
  function agingFor(bay) {
    var rigId = bay === 'selene' ? 'silver-dawn' : 'golden-shadow';
    var rig = null;
    try { rig = ctx.livingRig(rigId); } catch (e) { rig = null; }
    var livingWear = rig && typeof rig.wear === 'number' ? rig.wear : 0;
    var v = (trace.visits && trace.visits[bay]) || 0;
    var a = (trace.assemblies && trace.assemblies[bay]) || 0;
    var wearRaw = Math.min(8600, Math.max(0, livingWear) + Math.max(0, v - 1) * 40 + a * 100);
    return { wearRaw: wearRaw, livingWear: livingWear, wear: M.AG.fromLivingWear(wearRaw) };
  }
  function applyAging(bay) {
    var H = ctx.getHangar(); if (!H) return;
    var d = H.dbg(); if (!d || !d.B) return;
    var b = d.B[bay]; if (!b || !b.ready || !b.partMats || !b.partMats.shell) return;
    var st = agingState[bay];
    if (!st.mats.length) {
      var list = b.partMats.shell;
      for (var i = 0; i < list.length; i++) {
        var m = list[i] && list[i].m;
        if (!m || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) continue;
        try {
          if (!(m.userData && m.userData.arkaAging)) M.AG.applyAging(m, { wear: 0, soot: 0, noiseScale: 2.25 });
          st.mats.push(m);
        } catch (e) { /* 지원 외 머티리얼 — 건너뜀 */ }
      }
      st.patched = st.mats.length;
    }
    if (!st.mats.length) return;
    var ag = agingFor(bay).wear;
    if (Math.abs(ag.wear - st.wear) < 0.0005 && Math.abs(ag.soot - st.soot) < 0.0005) return;
    st.wear = ag.wear; st.soot = ag.soot;
    for (var j = 0; j < st.mats.length; j++) {
      try { M.AG.setAging(st.mats[j], ag); } catch (e) {}
    }
  }
  function agingSnapshot() {
    var out = {};
    ['aurelion', 'selene'].forEach(function (bay) {
      var st = agingState[bay];
      var ag = trace ? agingFor(bay) : null;
      var first = st.mats.length ? M.AG.getAging(st.mats[0]) : null;
      out[bay] = {
        patched: st.patched, wear: ag ? +ag.wear.wear.toFixed(4) : 0, soot: ag ? +ag.wear.soot.toFixed(4) : 0,
        wearRaw: ag ? ag.wearRaw : 0, livingWear: ag ? ag.livingWear : 0,
        compileCount: first ? first.compileCount : 0, misses: first ? first.lastCompileMisses : [],
        transmission0: st.mats.every(function (m) { return !(Number(m.transmission) > 0); }),
        addedTextures: 0
      };
    });
    return out;
  }

  /* ── 만화책 연대기 ───────────────────────────────────────────────────── */
  var CANON_CHAPTERS = [
    { ti: 0, kind: 'sortie', title: '서막 · 초제국 붕괴 — 침묵의 밤', actors: [], machine: null, place: { id: 'old-empire', nameKo: '초제국 성역' }, resonance: null, note: '신규 심장 노심 기술 소실' },
    { ti: 1, kind: 'oath', title: '제1장 · 황혼 왕국 아르카디아 건국', actors: [{ id: 'kairos', nameKo: '카이로스', role: '별의 기사' }], machine: { id: 'golden-shadow', nameKo: '〈황금의 그림자〉' }, place: { id: 'arcadia-capital', nameKo: '운해 위 흑요석 성채' }, resonance: null, note: '흑요석 운해 수도 완성' },
    { ti: 2, kind: 'council_vote', title: '제2장 · 새벽 공화국 독립', actors: [{ id: 'lumia', nameKo: '루미아', role: '별의 신부' }], machine: { id: 'silver-dawn', nameKo: '〈백은의 새벽〉' }, place: { id: 'dawn-republic', nameKo: '설산 궤도 엘리베이터' }, resonance: null, note: '설산 궤도 엘리베이터 완공' },
    { ti: 3, kind: 'sortie', title: '제3장 · 마지막 각성자 전사 — 40년 침묵', actors: [{ id: 'kairos', nameKo: '카이로스', role: '별의 기사' }], machine: { id: 'golden-shadow', nameKo: '〈황금의 그림자〉' }, place: { id: 'aurelion-silo', nameKo: '아우렐리온 지하 원형 왕실 사일로' }, resonance: null, note: '40년 침묵 시작' },
    { ti: 4, kind: 'resonance_threshold', title: '제1화 · 침묵의 성소, 두 번째 맥박', actors: [{ id: 'kairos', nameKo: '카이로스', role: '별의 기사' }, { id: 'serena', nameKo: '세레나', role: '별의 신부' }], machine: { id: 'golden-shadow', nameKo: '〈황금의 그림자〉' }, place: { id: 'aurelion-silo', nameKo: '아우렐리온 지하 원형 왕실 사일로' }, resonance: 92, note: '첫 앰버 맥박' }
  ];
  function ensureStore() {
    if (store || !M) return;
    store = M.CB.createBookStore({ key: BOOK_KEY, maxEntries: 24 });
    seedCanon();
  }
  function seedCanon() {
    if (!store || store.count() > 0) return 0;
    var T = (ctx && ctx.timeline && ctx.timeline()) || [];
    var now = new Date().toISOString();
    var added = 0;
    CANON_CHAPTERS.forEach(function (ch, i) {
      var tl = T[ch.ti] || {};
      var era = tl.inWorldEra || tl.era || ('신력 452년');
      try {
        var ev = M.CB.createEvent({
          id: 'canon-' + (i + 1) + '-' + ch.kind,
          sourceId: 'canon:timeline:' + (i + 1),
          kind: ch.kind, title: ch.title,
          inWorldEra: era, realWorldDate: now, canonStatus: 'canon', source: '정본 연표 · world-data.js',
          actors: ch.actors, machine: ch.machine, place: ch.place,
          resonance: ch.resonance, tags: ['정본 연표', tl.title || ''].filter(Boolean),
          snapshot: null
        });
        store.add(ev); added++;
      } catch (e) { /* 잘못된 장은 건너뜀 */ }
    });
    return added;
  }
  function ensureBook() {
    ensureStore();
    if (book || !store) return;
    try {
      book = M.CB.mountChronicleBook({ container: '#chronicleBookRoot', store: store, accent: '#e8c47a' });
    } catch (e) { loadError = 'book-mount:' + (e && e.message ? e.message : e); }
  }
  function sealCurrent(opts) {
    opts = opts || {};
    ensureStore();
    if (!store || !M) return null;
    var inH = inHangar(); var bay = inH ? currentBay() : null;
    var planet = currentPlanet(); var ps = planetState(planet);
    var c = ctx.clock();
    var manual = !opts.auto;
    /* 수동 스냅샷은 관찰 기록(observation / user_snapshot) — 사건 버스·정본 연표와 분리 */
    var kind = opts.kind || (manual ? 'observation' : 'maintenance_complete');
    var canonStatus = opts.canonStatus || (manual ? 'user_snapshot' : 'simulation');
    var snap = null;
    try {
      snap = M.CB.captureSnapshot(ctx.canvas(), { maxWidth: 960, quality: 0.8, maxBytes: 160000, render: ctx.renderOnce });
    } catch (e) { snap = null; }
    var machine = null, place = null, actors = [], title = opts.title || '';
    if (inH) {
      if (bay === 'selene') {
        machine = { id: 'silver-dawn', nameKo: '〈백은의 새벽〉' };
        place = { id: 'selene-dock', nameKo: '셀레네 빙하 대리석 수면 도크' };
        actors = [{ id: 'lucian', nameKo: '루시안', role: '새벽의 기사' }, { id: 'lumia', nameKo: '루미아', role: '별의 신부' }];
      } else {
        machine = { id: 'golden-shadow', nameKo: '〈황금의 그림자〉' };
        place = { id: 'aurelion-silo', nameKo: '아우렐리온 지하 원형 왕실 사일로' };
        actors = [{ id: 'kairos', nameKo: '카이로스', role: '별의 기사' }, { id: 'serena', nameKo: '세레나', role: '별의 신부' }];
      }
    } else {
      place = { id: 'arka-cluster', nameKo: '아르카 성단' };
      actors = [{ id: 'serena', nameKo: '세레나', role: '별의 신부' }];
    }
    if (!title) {
      if (kind === 'maintenance_complete') title = (bay === 'selene' ? '2호기 〈백은의 새벽〉' : '1호기 〈황금의 그림자〉') + ' — 순차 조립 도킹 완료';
      else if (kind === 'sortie') title = (bay === 'selene' ? '2호기 〈백은의 새벽〉' : '1호기 〈황금의 그림자〉') + ' — 출격의 순간';
      else if (kind === 'resonance_threshold') title = '공명 임계점 돌파 — ' + (inH ? (bay === 'selene' ? '셀레네 수면 도크' : '아우렐리온 사일로') : '아르카 성단');
      else if (kind === 'observation') title = '관찰 기록 — ' + (inH ? (bay === 'selene' ? '셀레네 수면 도크' : '아우렐리온 사일로') : '아르카 성단') + ' · ' + M.DW.phaseLabelFor(planet, ps.hour) + ' ' + fmtClock(ps.hour);
      else title = '성단 서약의 장면 — ' + planetNameKo(planet);
    }
    var ag = agingFor(bay || 'aurelion');
    var weatherTxt = ps.snow > 0.5 ? '강설' : (ps.stardust > 0.5 ? '성진 강하' : null);
    /* 고유 sourceId — 실제 확인된/가상 사건은 호출자·버스가 준 값을, 수동 관찰은 매번 새 값을 쓴다 */
    var sourceId = (opts.sourceId != null && String(opts.sourceId).trim()) ? String(opts.sourceId).trim() : null;
    if (!sourceId) {
      sealSeq++;
      sourceId = kind + ':' + (bay || 'cluster') + ':' + Date.now().toString(36) + '-' + sealSeq.toString(36) + '-' + Math.floor(Math.random() * 46656).toString(36);
    }
    var ev = null;
    try {
      ev = M.CB.createEvent({
        kind: kind, title: title, sourceId: sourceId,
        inWorldEra: c.label, realWorldDate: new Date().toISOString(),
        canonStatus: canonStatus,
        source: opts.source || (manual ? 'ARKA LIVE · 사용자 관찰 기록(비정본)' : 'ARKA LIVE · 순차 조립'),
        actors: actors, machine: machine, place: place,
        resonance: kind === 'resonance_threshold' ? Math.max(85, 92) : null,
        aging: ag.wear,
        snapshot: snap,
        tags: [M.DW.phaseLabelFor(planet, ps.hour) + ' ' + fmtClock(ps.hour), weatherTxt].filter(Boolean)
      });
      var res = store.add(ev);
      if (res && res.duplicate) {
        /* 같은 sourceId 재생·재실행 — 기존 장을 그대로 돌려주고 새로 기록하지 않는다 */
        sealGuard.duplicates++;
        if (book) book.refresh();
        updateBookMeta();
        return res.event;
      }
      sealGuard.added++;
    } catch (e) { return null; }
    trace.seals = (trace.seals || 0) + 1;
    pushTrace('seal', bay, (manual ? '관찰 기록 — ' : '자동 기록 — ') + title);
    if (book) { book.refresh(); book.goTo(store.count() - 1); }
    updateBookMeta();
    return ev;
  }
  function autoSealAssembly(bay) {
    var n = (trace && trace.assemblies && trace.assemblies[bay]) || 0;
    return sealCurrent({
      kind: 'maintenance_complete', auto: true, canonStatus: 'simulation',
      sourceId: 'live:maintenance_complete:' + bay + ':assembly-' + n,
      source: 'ARKA LIVE · 순차 조립',
      title: (bay === 'selene' ? '2호기 〈백은의 새벽〉' : '1호기 〈황금의 그림자〉') + ' — 순차 조립(9.8s) 도킹 완료'
    });
  }

  /* ── 순차 조립 감시 → mech_boot 9.8s 사운드 동기 + 자동 봉인 ───────────── */
  function pollSequence(bay) {
    var H = ctx.getHangar(); if (!H) return;
    var h;
    try { h = H.stats(); } catch (e) { return; }
    var seq = h && h.seq;
    if (!seq) return;
    if (seq.playing && !seqState.playing) {
      seqState.playing = true; seqState.bay = bay; seqState.triggers = {};
      trace.assemblies[bay] = (trace.assemblies[bay] || 0) + 1;
      saveTrace();
      pushTrace('assembly', bay, (bay === 'selene' ? '2호기 〈백은의 새벽〉' : '1호기 〈황금의 그림자〉') + ' 순차 조립 재생 (9.8s)');
      desiredPreset = 'mech_boot';
      applyAudioPreset(true, 0.35);
      syncUI(true);
    } else if (seq.playing) {
      if (audio && soundOn && audio.getState().unlocked) {
        var t = +seq.t || 0;
        if (t >= 2.6 && !seqState.triggers.hyd1) { seqState.triggers.hyd1 = 1; try { audio.trigger('hydraulic'); } catch (e) {} }
        if (t >= 4.4 && !seqState.triggers.mid) { seqState.triggers.mid = 1; try { audio.trigger(bay === 'selene' ? 'droplet' : 'resonance'); } catch (e) {} }
        if (t >= 6.0 && !seqState.triggers.hyd2) { seqState.triggers.hyd2 = 1; try { audio.trigger(bay === 'selene' ? 'droplet' : 'hydraulic'); } catch (e) {} }
        if (t >= 7.6 && !seqState.triggers.res) { seqState.triggers.res = 1; try { audio.trigger('resonance'); } catch (e) {} }
      }
    } else if (seqState.playing) {
      seqState.playing = false;
      desiredPreset = bayPreset(bay);
      applyAudioPreset(true, 1.4);
      if (!seq.paused && (+seq.t || 0) >= (+seq.dur || 9.8) - 0.01) autoSealAssembly(bay);
      syncUI(true);
    }
  }

  /* ── 격납고 진입/복귀 훅 ──────────────────────────────────────────────── */
  function onHangarEnter(bay) {
    if (!trace) trace = loadTrace();
    bay = bay === 'selene' ? 'selene' : 'aurelion';
    trace.visits[bay] = (trace.visits[bay] || 0) + 1;
    trace.lastBay = bay; trace.lastVisitAt = new Date().toISOString();
    pushTrace('visit', bay, '격납고 ' + (bay === 'selene' ? '2호기 〈백은의 새벽〉 · 셀레네 수면 도크' : '1호기 〈황금의 그림자〉 · 아우렐리온 사일로') + ' 방문');
    seqState.playing = false; seqState.bay = bay; seqState.triggers = {};
    desiredPreset = bayPreset(bay);
    applyAudioPreset(false, 1.2);
    if (skyOpen) closeSky();
    try { applyHangarMood(bay, 0.016); } catch (e) {}
    syncUI(true);
  }
  function onHangarExit() {
    if (seqState.playing) { seqState.playing = false; }
    desiredPreset = 'cluster';
    applyAudioPreset(true, 1.4);
    try { applyClusterMood(); } catch (e) {}
    syncUI(true);
  }

  /* ── 프레임 틱 ────────────────────────────────────────────────────────── */
  function autoScaleIdx() { return ctx ? clamp(ctx.timeScaleIdx() | 0, 0, 3) : 1; }
  function tickCluster(dtReal) {
    if (!M || !trace) return;
    var planet = currentPlanet(); var ps = planetState(planet);
    if (ps.auto) ps.hour = (ps.hour + dtReal * AUTO_RATE[autoScaleIdx()]) % 24;
    rippleTime += dtReal * (0.55 + 0.45 * Math.min(4, Math.max(1, ctx.timeScale() || 1)));
    try { applyClusterMood(); } catch (e) { colorIssues.push(String(e && e.message || e)); }
    if (planet !== lastPlanet) { lastPlanet = planet; syncUI(true); }
    periodic();
  }
  function tickHangar(dtReal, now) {
    if (!M || !trace) return;
    var bay = currentBay();
    var planet = bay === 'selene' ? 'selene_dock' : 'aurelion_silo';
    var ps = planetState(planet);
    var dt = clamp(Number(dtReal) || 0, 0, 0.1);
    if (ps.auto) ps.hour = (ps.hour + dt * AUTO_RATE[autoScaleIdx()]) % 24;
    rippleTime += dt * (0.55 + 0.45 * Math.min(4, Math.max(1, ctx.timeScale() || 1)));
    try { applyHangarMood(bay, dt); } catch (e) { colorIssues.push(String(e && e.message || e)); }
    pollSequence(bay);
    try { applyAging(bay); } catch (e) {}
    if (planet !== lastPlanet) { lastPlanet = planet; syncUI(true); }
    periodic();
  }
  function periodic() {
    var now = Date.now();
    if (now - lastReadout > 180) { lastReadout = now; updateSkyReadout(); }
    if (now - lastTraceSave > 4000) { lastTraceSave = now; saveTrace(); }
  }

  /* ── UI ──────────────────────────────────────────────────────────────── */
  function buildDom() {
    if (uiBuilt || document.getElementById('immRail')) return;
    uiBuilt = true;
    var rail = document.createElement('div');
    rail.className = 'imm-rail'; rail.id = 'immRail'; rail.setAttribute('role', 'toolbar');
    rail.setAttribute('aria-label', '몰입 키트 — 공간 사운드 · 행성 시간과 날씨 · 만화책 연대기');
    rail.innerHTML =
      '<button type="button" class="imm-btn" id="immSound" aria-pressed="false" aria-label="공간 사운드 켜기 — 기본 음소거">' +
        '<span class="imm-ic" id="immSoundIc">' + ICONS.sndOff + '</span><span class="imm-lb">소리</span><i class="imm-dot" aria-hidden="true"></i></button>' +
      '<button type="button" class="imm-btn" id="immSky" aria-pressed="false" aria-controls="immSkyPanel" aria-label="행성 시간과 날씨">' +
        '<span class="imm-ic">' + ICONS.sky + '</span><span class="imm-lb">시간</span></button>' +
      '<button type="button" class="imm-btn" id="immBook" aria-pressed="false" aria-controls="immBookPanel" aria-label="만화책 연대기">' +
        '<span class="imm-ic">' + ICONS.book + '</span><span class="imm-lb">연대기</span></button>';
    document.body.appendChild(rail);

    var sky = document.createElement('section');
    sky.className = 'imm-panel imm-sky'; sky.id = 'immSkyPanel'; sky.setAttribute('role', 'dialog');
    sky.setAttribute('aria-label', '행성 시간과 날씨'); sky.setAttribute('aria-hidden', 'true');
    sky.innerHTML =
      '<header class="imm-p-head"><div><div class="imm-kicker">DIURNAL &amp; WEATHER · 시간과 날씨</div><h3 class="imm-title" id="immSkyTitle">아우렐리온 원형 사일로</h3></div>' +
        '<button type="button" class="imm-close" id="immSkyClose" aria-label="시간·날씨 패널 닫기">✕</button></header>' +
      '<div class="imm-sky-now"><span class="imm-swatch" id="immSkySwatch" aria-hidden="true"></span>' +
        '<div class="imm-sky-nowtx"><b id="immSkyPhase">새벽</b><span id="immSkyClock">05:30 · 3300K</span></div>' +
        '<button type="button" class="imm-chip" id="immSkyAuto" aria-pressed="true" title="시간의 호흡(⏸·1×·5×·30×) 배속과 함께 천창 시간대를 자동 진행">🕒 자동 동기</button></div>' +
      '<label class="imm-range-row" for="immHour"><span>천창 시각</span><input id="immHour" type="range" min="0" max="23.75" step="0.25" value="5.5" aria-label="천창 시각 0시에서 24시"><output id="immHourOut" for="immHour">05:30</output></label>' +
      '<div class="imm-weather" id="immWeather" role="group" aria-label="셀레네 수면 도크 날씨">' +
        '<span class="imm-wl">날씨</span>' +
        '<button type="button" class="imm-chip" data-weather="clear" aria-pressed="true">☾ 맑음</button>' +
        '<button type="button" class="imm-chip" data-weather="snow" aria-pressed="false">❄ 강설</button>' +
        '<button type="button" class="imm-chip" data-weather="stardust" aria-pressed="false">✦ 성진</button></div>' +
      '<p class="imm-note" id="immSkyNote"></p>' +
      '<div class="imm-divider"></div>' +
      '<div class="imm-traces" id="immTraces"></div>';
    document.body.appendChild(sky);

    var bk = document.createElement('section');
    bk.className = 'imm-panel imm-book'; bk.id = 'immBookPanel'; bk.setAttribute('role', 'dialog');
    bk.setAttribute('aria-label', '만화책 연대기'); bk.setAttribute('aria-hidden', 'true');
    bk.innerHTML =
      '<header class="imm-p-head"><div><div class="imm-kicker">ILLUSTRATED CHRONICLE · 만화책 연대기</div><h3 class="imm-title">아르카 성단 — 화집</h3></div>' +
        '<div class="imm-p-actions">' +
          '<button type="button" class="imm-chip imm-seal" id="immSealNow" title="현재 3D 장면을 관찰 기록(비정본)으로 저장합니다 — 정본 연표·사건 버스는 바뀌지 않습니다">📷 현재 장면 봉인</button>' +
          '<button type="button" class="imm-chip" id="immOpenRecords" title="기존 ⑤ 기록 — 연대기 봉인(복원 가능한 JSON 스냅샷)">⑤ 기록</button>' +
          '<button type="button" class="imm-close" id="immBookClose" aria-label="만화책 연대기 닫기">✕</button>' +
        '</div></header>' +
      '<div class="imm-book-body" id="chronicleBookRoot"></div>' +
      '<div class="imm-book-meta" id="immBookMeta"></div>';
    document.body.appendChild(bk);

    $('immSound').addEventListener('click', function () { toggleSound(); });
    $('immSky').addEventListener('click', function () { if (skyOpen) closeSky(); else openSky(); });
    $('immBook').addEventListener('click', function () { if (bookOpen) closeBook(); else openBook(); });
    $('immSkyClose').addEventListener('click', closeSky);
    $('immBookClose').addEventListener('click', closeBook);
    $('immSkyAuto').addEventListener('click', function () { setAuto(!planetState(currentPlanet()).auto); });
    var hourEl = $('immHour');
    hourEl.addEventListener('input', function () { setHour(parseFloat(hourEl.value), { trace: false }); });
    hourEl.addEventListener('change', function () { setHour(parseFloat(hourEl.value), { trace: true }); });
    $('immWeather').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-weather]') : null;
      if (b) setWeather(b.getAttribute('data-weather'));
    });
    $('immSealNow').addEventListener('click', function () {
      var ev = sealCurrent({ manual: true });
      sealNote = ev ? ('저장 — ' + (ev.snapshot ? Math.max(1, Math.round(ev.snapshot.bytes / 1024)) + 'KB ' + String(ev.snapshot.mime).replace('image/', '').toUpperCase() : '스냅샷 없음')) : '기록 실패 — 캔버스를 읽지 못했습니다';
      updateBookMeta();
    });
    $('immOpenRecords').addEventListener('click', function () { closeBook(); if (ctx && ctx.openRecords) ctx.openRecords(); });
  }

  function updateSkyReadout() {
    if (!uiBuilt || !trace || !M) return;
    var planet = currentPlanet(); var ps = planetState(planet);
    var s = sampleNow(planet);
    var phaseEl = $('immSkyPhase'), clockEl = $('immSkyClock'), sw = $('immSkySwatch'), hr = $('immHour'), ho = $('immHourOut');
    if (!phaseEl) return;
    phaseEl.textContent = s.phaseLabel + ' · 기울기 ' + Math.round(s.beam.slantDeg) + '°';
    clockEl.textContent = s.hourLabel + ' · ' + s.beam.tempK + 'K · 빔 ' + Math.round(s.beam.intensity * 100) + '%';
    if (sw) sw.style.background = s.beam.colorHex;
    if (hr && document.activeElement !== hr) hr.value = String(ps.hour.toFixed(2));
    if (ho) ho.textContent = fmtClock(ps.hour);
    var autoBtn = $('immSkyAuto');
    if (autoBtn) {
      autoBtn.setAttribute('aria-pressed', ps.auto ? 'true' : 'false');
      autoBtn.classList.toggle('on', ps.auto);
      autoBtn.textContent = ps.auto ? ('🕒 자동 · ' + (M.DW.TIME_LABELS[autoScaleIdx()] || '1×')) : '🕒 자동 동기';
    }
    var wRow = $('immWeather');
    if (wRow) {
      wRow.hidden = planet !== 'selene_dock';
      var mode = ps.snow > 0.5 ? 'snow' : (ps.stardust > 0.5 ? 'stardust' : 'clear');
      Array.prototype.forEach.call(wRow.querySelectorAll('[data-weather]'), function (b) {
        var on = b.getAttribute('data-weather') === mode;
        b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('on', on);
      });
    }
  }
  function renderTraces() {
    var root = $('immTraces'); if (!root || !trace) return;
    var a = trace.visits.aurelion || 0, s = trace.visits.selene || 0;
    var aa = trace.assemblies.aurelion || 0, sa = trace.assemblies.selene || 0;
    var agA = agingFor('aurelion'), agS = agingFor('selene');
    var last = trace.log.length ? trace.log[trace.log.length - 1] : null;
    var rows = trace.log.slice(-4).reverse().map(function (e) {
      return '<li><time datetime="' + escapeAttr(e.t) + '">' + escapeHtml(fmtShort(e.t)) + '</time><span>' + escapeHtml(e.label || '') + '</span></li>';
    }).join('');
    root.innerHTML =
      '<div class="imm-tr-head"><b>🕰️ 시간의 흔적</b><span>첫 방문 ' + escapeHtml(fmtDate(trace.firstSeen)) + '</span></div>' +
      '<div class="imm-tr-stats">' +
        '<div class="imm-tr-stat"><span>1호기 방문</span><b>' + a + '회</b></div>' +
        '<div class="imm-tr-stat"><span>2호기 방문</span><b>' + s + '회</b></div>' +
        '<div class="imm-tr-stat"><span>1호기 조립</span><b>' + aa + '회</b></div>' +
        '<div class="imm-tr-stat"><span>2호기 조립</span><b>' + sa + '회</b></div>' +
        '<div class="imm-tr-stat"><span>마모 1호기</span><b>' + (agA.wear.wear * 100).toFixed(1) + '%</b></div>' +
        '<div class="imm-tr-stat"><span>마모 2호기</span><b>' + (agS.wear.wear * 100).toFixed(1) + '%</b></div>' +
      '</div>' +
      (rows ? '<ul class="imm-tr-list">' + rows + '</ul>' : '<p class="imm-tr-empty">아직 흔적이 없습니다 — 격납고에 들어가거나 시간대를 바꿔 보세요.</p>') +
      (last ? '' : '');
  }
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function escapeAttr(s) { return escapeHtml(s); }

  function updateSkyNote() {
    var note = $('immSkyNote'); if (!note) return;
    var p = currentPlanet();
    if (inHangar()) {
      note.textContent = p === 'selene_dock'
        ? '달빛 슬릿 빔·수면 동심원 파문·강설이 시간대와 날씨에 연동됩니다. ⏸ 정지 · 1×/5×/30× 배속과 함께 가속(1× 하루 48초).'
        : '천창 황금빛 사선 빔의 색온도·안개·노출이 새벽 → 정오 → 황혼 → 심야로 순환합니다(1× 하루 48초 · ⏸ 정지).';
    } else {
      note.textContent = '성단의 주광·보조광 색온도와 성진 밝기가 행성 시간대 곡선을 따라 부드럽게 변합니다 — 기준 시각(새벽 05:30 / 심야 00:00)에서는 승인된 룩 그대로.';
    }
  }
  function updateBookMeta() {
    var el = $('immBookMeta'); if (!el) return;
    var n = store ? store.count() : 0;
    var st = store && store.stats ? store.stats() : null;
    var canonN = st ? st.canon : 0;
    var obsN = st ? st.observation : 0;
    var evN = st ? st.event : Math.max(0, n - canonN - obsN);
    var pg = book ? book.getPage() : null;
    /* 정본 연표(canon) 통계와 관찰 기록(user_snapshot) 통계를 분리해 표시 */
    var left = '정본 연표 ' + canonN + '장 · 관찰 기록 ' + obsN + '장 · 사건 기록 ' + evN + '장 · 총 ' + n + '장' + (pg && pg.count ? ' · ' + (pg.index + 1) + '/' + pg.count + '쪽' : '');
    if (sealNote) left += ' · ' + sealNote;
    el.innerHTML = '<span>' + escapeHtml(left) + '</span>' +
      '<span>' + escapeHtml(ctx && ctx.clock ? ctx.clock().label : '') + ' · localStorage</span>';
  }
  function syncUI(full) {
    if (!uiBuilt) return;
    var snd = $('immSound'), sky = $('immSky'), bk = $('immBook');
    if (snd) {
      snd.classList.toggle('snd-on', soundOn);
      snd.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
      snd.setAttribute('aria-label', soundOn ? '공간 사운드 끄기 (음소거)' : '공간 사운드 켜기 — 기본 음소거');
      snd.title = soundOn ? '공간 사운드 켜짐 — 클릭해 끄기' : '공간 사운드 꺼짐 — 클릭해 켜기 (순수 WebAudio 4 프리셋)';
      var ic = $('immSoundIc'); if (ic) ic.innerHTML = soundOn ? ICONS.sndOn : ICONS.sndOff;
      var lb = snd.querySelector('.imm-lb'); if (lb) lb.textContent = soundOn ? '소리' : '소리';
    }
    if (sky) { sky.classList.toggle('on', skyOpen); sky.setAttribute('aria-pressed', skyOpen ? 'true' : 'false'); }
    if (bk) { bk.classList.toggle('on', bookOpen); bk.setAttribute('aria-pressed', bookOpen ? 'true' : 'false'); }
    var sp = $('immSkyPanel'), bp = $('immBookPanel');
    if (sp) { sp.classList.toggle('open', skyOpen); sp.setAttribute('aria-hidden', skyOpen ? 'false' : 'true'); }
    if (bp) { bp.classList.toggle('open', bookOpen); bp.setAttribute('aria-hidden', bookOpen ? 'false' : 'true'); }
    if (full !== false) {
      if (trace && M) {
        var planet = currentPlanet();
        var ttl = $('immSkyTitle'); if (ttl) ttl.textContent = planetTitleNow();
        updateSkyNote(); updateSkyReadout(); renderTraces(); updateBookMeta();
      }
    }
  }
  function openSky() {
    if (!M) return false;
    if (bookOpen) closeBook();
    if (inHangar()) { try { ctx.getHangar().selectPart(null); } catch (e) {} }
    skyOpen = true; syncUI(true); return true;
  }
  function closeSky() { skyOpen = false; syncUI(true); }
  function openBook() {
    if (!M) return false;
    ensureBook();
    if (skyOpen) closeSky();
    if (inHangar()) { try { ctx.getHangar().selectPart(null); } catch (e) {} }
    if (ctx && ctx.closeDrawer) { try { ctx.closeDrawer(); } catch (e) {} }
    bookOpen = true;
    if (book) {
      book.refresh();
      var n = store ? store.count() : 0;
      if (n > 0) book.goTo(n - 1);
    }
    syncUI(true);
    return true;
  }
  function closeBook() { bookOpen = false; syncUI(true); }
  function closePanels() { if (skyOpen) closeSky(); if (bookOpen) closeBook(); }

  /* ── 전역 Esc (app.js 리스너보다 먼저 등록 — 패널이 열려 있을 때만 소비) ── */
  global.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (skyOpen || bookOpen)) {
      closePanels();
      e.preventDefault(); e.stopImmediatePropagation();
    }
  }, true);

  /* ── 모듈 로드 · bind ─────────────────────────────────────────────────── */
  function loadModules() {
    if (loadPromise) return loadPromise;
    var base = SCRIPT_SRC || (document.baseURI || location.href);
    function imp(file) { return import(new URL(file, base).href); }
    loadPromise = Promise.all([imp('./spatial_audio.js'), imp('./diurnal_weather.js'), imp('./aging_shader_patch.js'), imp('./chronicle_book.js')])
      .then(function (mods) {
        M = { SA: mods[0], DW: mods[1], AG: mods[2], CB: mods[3] };
        return M;
      }).catch(function (e) {
        loadError = String(e && e.message ? e.message : e);
        return null;
      });
    return loadPromise;
  }

  function mkBase(src) {
    var o = { keyLin: hexLin(src.keyHex), ambLin: hexLin(src.ambHex), keyI: src.keyI, ambI: src.ambI, exp: src.exp };
    if (src.fogHex) {
      o.fogLin = hexLin(src.fogHex); o.bgLin = hexLin(src.bgHex);
      o.fogNear = src.fogNear; o.fogFar = src.fogFar;
      o.beamLin = src.beamLin.slice(); o.beamOpacity = src.beamOpacity;
    }
    return o;
  }
  function init() {
    BASES = {
      aurelion: mkBase(HANGAR_BASE.aurelion),
      selene: mkBase(HANGAR_BASE.selene),
      cluster: mkBase(CLUSTER_BASE)
    };
    if (!trace) trace = loadTrace();
    buildDom();
    ensureStore(); ensureBook();
    /* 공간 사운드 — 컨텍스트는 버튼 클릭 전까지 만들지 않는다(자동재생 정책 · 콘솔 경고 0) */
    try {
      audio = M.SA.createSpatialAudio({ preset: 'cluster', volume: 0.7, muted: true, crossfadeSec: 1.2 });
    } catch (e) { audio = null; loadError = 'audio:' + (e && e.message ? e.message : e); }
    reducedMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var cr = ctx.clusterRefs();
    if (cr && cr.gateDustMat && cr.gateDustMat.uniforms && cr.gateDustMat.uniforms.uColor) clusterDustBase = cr.gateDustMat.uniforms.uColor.value.clone();
    desiredPreset = 'cluster';
    lastPlanet = currentPlanet();
    syncUI(true);
    global.addEventListener('pagehide', saveTrace);
    global.addEventListener('beforeunload', saveTrace);
  }

  function bind(c) {
    ctx = c;
    if (!loadPromise) loadModules();
    return loadPromise.then(function (mods) {
      if (!mods) { if (ctx && ctx.logImmersionError) ctx.logImmersionError('immersion load failed: ' + loadError); return null; }
      init();
      return api;
    });
  }

  function uiRectInfo() {
    function rect(id) {
      var el = $(id); if (!el) return null;
      var b = el.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) };
    }
    return { rail: rect('immRail'), sky: rect('immSkyPanel'), book: rect('immBookPanel') };
  }

  function lightingState() {
    function lin3(c) { return [+c.r.toFixed(4), +c.g.toFixed(4), +c.b.toFixed(4)]; }
    try {
      if (inHangar()) {
        var d = ctx.getHangar().dbg(); var bay = currentBay(); var b = d.B[bay];
        return {
          ctx: 'hangar:' + bay, key: lin3(d.keyLight.color), ki: +d.keyLight.intensity.toFixed(4),
          amb: lin3(d.ambLight.color), ai: +d.ambLight.intensity.toFixed(4), exp: +d.renderer.toneMappingExposure.toFixed(4),
          fog: lin3(d.scene.fog.color), near: +d.scene.fog.near.toFixed(2), far: +d.scene.fog.far.toFixed(2), bg: lin3(d.scene.background),
          beamOpacity: b.beamMats && b.beamMats[0] ? +b.beamMats[0].uniforms.uOpacity.value.toFixed(4) : null,
          beamCol: b.beamMats && b.beamMats[0] ? lin3(b.beamMats[0].uniforms.uColor.value) : null,
          ripple: b.waterMat ? +b.waterMat.uniforms.uRippleIntensity.value.toFixed(4) : null,
          rippleTime: b.waterMat ? +b.waterMat.uniforms.uRippleTime.value.toFixed(2) : null,
          mistOps: b.mist.map(function (m) { return +m.mesh.material.opacity.toFixed(4); }),
          lights: [d.keyLight, d.ambLight].filter(Boolean).length
        };
      }
      var cr = ctx.clusterRefs(); if (!cr || !cr.keyLight) return null;
      return { ctx: 'cluster', key: lin3(cr.keyLight.color), ki: +cr.keyLight.intensity.toFixed(4), amb: lin3(cr.fillLight.color), ai: +cr.fillLight.intensity.toFixed(4), exp: +cr.renderer.toneMappingExposure.toFixed(4), lights: [cr.keyLight, cr.fillLight].filter(Boolean).length };
    } catch (e) { return null; }
  }

  function getState() {
    var loaded = !!M && !!trace;
    var planet = loaded ? currentPlanet() : null;
    var ps = planet ? planetState(planet) : null;
    var s = (loaded && M.DW) ? sampleNow(planet) : null;
    var presetNow = audio ? audio.getState() : null;
    return {
      version: VERSION, loaded: loaded, loadError: loadError,
      context: ctx ? (inHangar() ? ('hangar:' + currentBay()) : ('cluster:' + ctx.mode())) : null,
      planet: planet, hour: ps ? +ps.hour.toFixed(3) : null, hourLabel: s ? s.hourLabel : null, auto: ps ? ps.auto : null,
      snow: ps ? ps.snow : null, stardust: ps ? ps.stardust : null,
      phase: s ? s.phaseLabel : null, beamHex: s ? s.beam.colorHex : null, tempK: s ? s.beam.tempK : null,
      beamIntensity: s ? s.beam.intensity : null, exposure: s ? s.exposure : null,
      soundOn: soundOn, desiredPreset: desiredPreset, audio: presetNow,
      panels: { sky: skyOpen, book: bookOpen },
      book: store ? { count: store.count(), page: book ? book.getPage() : null, persistent: store.isPersistent(), usageBytes: store.usageBytes(), stats: store.stats ? store.stats() : null, sealGuard: { added: sealGuard.added, duplicates: sealGuard.duplicates } } : null,
      traces: trace ? JSON.parse(JSON.stringify(trace)) : null,
      aging: loaded ? agingSnapshot() : null,
      sequencer: { playing: seqState.playing, bay: seqState.bay },
      ui: uiBuilt ? uiRectInfo() : null
    };
  }

  var api = {
    version: VERSION,
    bind: bind,
    ready: function () { return loadPromise || Promise.resolve(null); },
    tickCluster: tickCluster, tickHangar: tickHangar,
    onHangarEnter: onHangarEnter, onHangarExit: onHangarExit,
    /* UI */
    openSky: openSky, closeSky: closeSky, openBook: openBook, closeBook: closeBook, closePanels: closePanels,
    toggleSound: toggleSound,
    /* 시간·날씨 */
    setHour: setHour, setAuto: setAuto, setWeather: setWeather,
    /* 연대기 */
    sealCurrent: sealCurrent, seedCount: function () { return CANON_CHAPTERS.length; },
    lastBookEvent: function () { if (!store) return null; var l = store.list(); return l.length ? l[l.length - 1] : null; },
    /* 검증·QA */
    getState: getState,
    verifyDiurnal: function () { return M ? M.DW.verifyDiurnalCurves() : null; },
    lighting: lightingState,
    verifyAudioPresets: function () { return M ? M.SA.PRESET_IDS.map(function (id) { return M.SA.verifyPresetOffline(id); }) : null; },
    audio: function () { return audio; },
    modules: function () { return M; }
  };
  global.ARKA_IMMERSION = api;
})(window);
