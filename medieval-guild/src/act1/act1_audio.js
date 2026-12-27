/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_audio.js (v1.2.0 · 2탄)
 * ① 8곡 필드별 BGM — 장소 자동 크로스페이드(1.4초) + 음소거 토글(#a1MuteBtn)
 *    downloads/bgm-*.mp3 → assets/audio/ 로 복사한 8곡:
 *      bgm-act1-village.mp3 · bgm-act1-village-night.mp3 · bgm-act1-inn.mp3 · bgm-act1-field.mp3
 *      bgm-dungeon1-wolf-den.mp3 · bgm-dungeon2-ore-vein.mp3 · bgm-dungeon3-crypt.mp3 · bgm-boss-scout-captain.mp3
 * ② 0원 Web Audio 무지연 합성 SFX — 베기(swing) · 타격(hit) · 강타(heavy) · 스킬(skill) · 방패 가드(guard) ·
 *    회피(dodge) · 드랍(drop) · 줍기(pickup) · 물약(potion) · 상자 열기(chest) · 레벨업(levelup) · 포탈(portal) ·
 *    피격(hurt) · 문(door) · 화덕(forge) · 유품 획득(heirloom — 2026-12-27: 저음 드론 + 5도·옥타브 하프 아르페지오 + 종 + 고역 잔향)
 * ③ iOS 터치 언락 — 첫 touchstart/pointerdown/keydown 에서 AudioContext resume + 대기 중 BGM 재생
 * ④ QA·디버그 — window.Act1Audio.debugState() (트랙·재생 상태·음소거·SFX 호출 수·언락 여부)
 *
 * 전역: window.Act1Audio (클래식 스크립트 — act1_audio.js?v=1)
 * ========================================================================== */
(function () {
  'use strict';

  var A = {
    version: '1.2.0-act1', MODULE_ID: 'act1_audio',
    BASE: './assets/audio/',
    CROSSFADE_SEC: 1.4,
    /* 8곡 — zone id → 파일·라벨·기본 볼륨 (2탄: 여관 「잿빛 멧돼지」 추가) */
    TRACKS: {
      'village': { file: 'bgm-act1-village.mp3', label: '작은 고향 마을 · 낮', gain: 0.42 },
      'village-night': { file: 'bgm-act1-village-night.mp3', label: '작은 고향 마을 · 밤', gain: 0.42 },
      'inn': { file: 'bgm-act1-inn.mp3', label: '고향 여관 「잿빛 멧돼지」', gain: 0.42 },
      'field': { file: 'bgm-act1-field.mp3', label: '초보 사냥터', gain: 0.40 },
      'dungeon1': { file: 'bgm-dungeon1-wolf-den.mp3', label: '버려진 늑대 굴', gain: 0.42 },
      'dungeon2': { file: 'bgm-dungeon2-ore-vein.mp3', label: '숨겨진 광맥 굴', gain: 0.42 },
      'dungeon3': { file: 'bgm-dungeon3-crypt.mp3', label: '잊혀진 지하 묘지', gain: 0.42 },
      'boss': { file: 'bgm-boss-scout-captain.mp3', label: '정찰대장 — 보스전', gain: 0.50 }
    },
    MUSIC_TRACK_IDS: ['village', 'village-night', 'inn', 'field', 'dungeon1', 'dungeon2', 'dungeon3', 'boss'],

    zone: null,          // 현재 논리 구역 (cabin | chief | village | field | dungeon1..3 | boss)
    current: null,       // 현재 목표 트랙 id
    manual: false,       // 수동 던전/보스 override 중이면 자동 전환 무시
    timeOfDayOverride: null,  // null = 실제 시각(19시~05시 밤), 'day' | 'night' 강제
    unlocked: false, unlockPending: false, gestureBound: false,
    muted: false, mutedStored: false,
    bgmVolume: 1, sfxVolume: 1, volStored: false,
    els: {}, vol: {}, errors: {}, started: {},
    fadeActive: false, fadeLast: 0,
    sfxCount: 0, sfxLast: null, sfxLastAt: 0, sfxCounts: {}, sfxLog: [], sfxEnabled: true,
    ac: null, noiseBuf: null, lastGestureAt: 0, lastToggleAt: 0
  };
  var MUTE_KEY = 'act1_audio_muted';
  var VOL_KEY = 'act1_audio_vol';      /* #73 — 메뉴 BGM · 효과음 볼륨 슬라이더 (0..1 · localStorage) */

  function nowMs() { return Math.round((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function isHeadless() { try { return !!navigator.webdriver; } catch (e) { return false; } }

  /* ------------------------------------------------------------ 시각 → 낮/밤 */
  function clockTimeOfDay() {
    var h = new Date().getHours();
    return (h >= 19 || h < 5) ? 'night' : 'day';
  }
  A.timeOfDay = function () { return A.timeOfDayOverride || clockTimeOfDay(); };
  A.setTimeOfDay = function (tod) {
    A.timeOfDayOverride = (tod === 'day' || tod === 'night') ? tod : null;
    if (!A.manual && A.zone) A.setZone(A.zone, { keepManual: true });
    return A.timeOfDay();
  };

  /* ------------------------------------------------------------ 음소거 (localStorage) */
  function loadMuted() {
    try {
      var q = new URLSearchParams(location.search).get('a1mute');
      if (q === '1') { A.muted = true; A.mutedStored = true; return; }
      if (q === '0') { A.muted = false; A.mutedStored = true; return; }
      if (localStorage.getItem(MUTE_KEY) === '1') { A.muted = true; A.mutedStored = true; }
    } catch (e) { /* noop */ }
  }
  function storeMuted() {
    try { localStorage.setItem(MUTE_KEY, A.muted ? '1' : '0'); A.mutedStored = true; } catch (e) { /* noop */ }
  }
  function refreshMuteButton() {
    var btn = document.getElementById('a1MuteBtn');
    if (!btn) return;
    var ko = A.muted ? '소리 켜기' : '소리 끄기';
    btn.setAttribute('aria-label', ko);
    btn.setAttribute('title', ko);
    btn.setAttribute('aria-pressed', A.muted ? 'true' : 'false');
    btn.classList.toggle('is-muted', A.muted);
    document.body.classList.toggle('a1-muted', A.muted);
    var lbl = document.getElementById('a1MuteLbl');
    if (lbl) lbl.textContent = A.muted ? '음소거' : '소리';
  }
  A.setMuted = function (on) {
    A.muted = !!on; A.lastToggleAt = nowMs();
    storeMuted(); refreshMuteButton();
    if (A.muted) {
      /* 페이드아웃 후 정지 */
      for (var id in A.els) { if (A.els[id]) { try { A.els[id].pause(); } catch (e) {} } A.vol[id] = 0; }
      if (A.ac && A.ac.state === 'running') { try { A.ac.suspend(); } catch (e) {} }
    } else {
      /* 현재 트랙 다시 시작 */
      if (A.current) { A.vol[A.current] = 0; startCurrent(); }
      if (A.ac && A.ac.state === 'suspended') { try { A.ac.resume(); } catch (e) {} }
    }
    return A.muted;
  };
  A.toggleMute = function () { return A.setMuted(!A.muted); };
  A.isMuted = function () { return !!A.muted; };

  /* ------------------------------------------------------------ #73 볼륨 (BGM · 효과음) — localStorage
   *  · 메뉴 팝오버 슬라이더에서 호출: A.setBgmVolume(0..1) · A.setSfxVolume(0..1)
   *  · BGM 은 fadeTick 의 el.volume 공식에, SFX 는 합성 피크(o.gain)에 곱한다. */
  function loadVolumes() {
    try {
      var raw = localStorage.getItem(VOL_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && isFinite(o.bgm)) A.bgmVolume = clamp(Number(o.bgm), 0, 1);
        if (o && isFinite(o.sfx)) A.sfxVolume = clamp(Number(o.sfx), 0, 1);
        A.volStored = true;
      }
    } catch (e) { /* noop */ }
  }
  function storeVolumes() {
    try { localStorage.setItem(VOL_KEY, JSON.stringify({ bgm: A.bgmVolume, sfx: A.sfxVolume })); A.volStored = true; } catch (e) { /* noop */ }
  }
  function applyBgmVolume() {
    for (var id in A.els) {
      var el = A.els[id];
      if (!el) continue;
      el.volume = clamp(Math.sqrt(Math.max(0, A.vol[id] || 0)) * trackGain(id) * A.bgmVolume, 0, 1);
    }
  }
  A.setBgmVolume = function (v) {
    A.bgmVolume = clamp(Number(v) || 0, 0, 1); storeVolumes(); applyBgmVolume();
    return A.bgmVolume;
  };
  A.setSfxVolume = function (v) {
    A.sfxVolume = clamp(Number(v) || 0, 0, 1); storeVolumes();
    return A.sfxVolume;
  };
  A.getVolumes = function () { return { bgm: A.bgmVolume, sfx: A.sfxVolume, muted: !!A.muted }; };

  /* ------------------------------------------------------------ BGM 엘리먼트·크로스페이드 */
  function ensureEl(id) {
    if (A.els[id]) return A.els[id];
    var tr = A.TRACKS[id];
    if (!tr) return null;
    var el;
    try { el = new Audio(A.BASE + tr.file); } catch (e) { A.errors[id] = String(e && e.message || e); return null; }
    el.loop = true;
    el.preload = 'auto';
    el.volume = 0;
    el.setAttribute('data-track', id);
    el.addEventListener('error', function () { A.errors[id] = 'media-error:' + (el.error ? el.error.code : '?'); });
    A.els[id] = el; A.vol[id] = 0; A.started[id] = false;
    return el;
  }
  function trackGain(id) { var tr = A.TRACKS[id]; return tr ? tr.gain : 0.4; }
  function tryPlay(id) {
    var el = A.els[id];
    if (!el) return;
    if (A.muted) return;
    if (el.paused) {
      try {
        var p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(function () { A.unlocked = true; A.unlockPending = false; A.started[id] = true; })
           .catch(function () { A.unlockPending = true; bindGesture(); });
        } else { A.unlocked = true; A.started[id] = true; }
      } catch (e) { A.unlockPending = true; bindGesture(); }
    }
  }
  function startCurrent() {
    if (!A.current || A.muted) return;
    ensureEl(A.current);
    tryPlay(A.current);
    A.fadeActive = true; A.fadeLast = nowMs();
    ensureFadeLoop();
  }
  var fadeTimer = 0;
  function fadeTick() {
    var t = nowMs(), dt = Math.min(0.25, Math.max(0, (t - A.fadeLast) / 1000));
    A.fadeLast = t;
    var active = false;
    var step = dt / A.CROSSFADE_SEC;
    for (var id in A.els) {
      var el = A.els[id];
      if (!el) continue;
      var target = (!A.muted && id === A.current) ? 1 : 0;
      var v = A.vol[id] || 0;
      if (v < target) v = Math.min(target, v + step);
      else if (v > target) v = Math.max(target, v - step);
      A.vol[id] = v;
      var g = trackGain(id) * v;
      /* 등곱(equal-power) 감각 — 작은 소리 구간을 살짝 올림 */
      el.volume = clamp(Math.sqrt(Math.max(0, v)) * trackGain(id) * A.bgmVolume, 0, 1);
      if (target > 0) {
        if (v > 0.001) tryPlay(id);
        if (v < 1) active = true;
      } else {
        if (v > 0.001) active = true;
        else if (!el.paused) { try { el.pause(); } catch (e) {} }
      }
      void g;
    }
    A.fadeActive = active;
    if (!active && fadeTimer) { clearInterval(fadeTimer); fadeTimer = 0; }
  }
  function ensureFadeLoop() {
    if (fadeTimer) return;
    fadeTimer = setInterval(fadeTick, 50);
  }

  /* ------------------------------------------------------------ 구역 → 트랙 (자동 크로스페이드) */
  A.resolveTrack = function (zone) {
    if (zone === 'cabin' || zone === 'chief' || zone === 'village') return A.timeOfDay() === 'night' ? 'village-night' : 'village';
    if (zone === 'inn') return 'inn';   /* 고향 여관 「잿빛 멧돼지」 실내 — 밤낮과 무관하게 여관 곡 */
    if (zone === 'field' || zone === 'east' || zone === 'north' || zone === 'homestead') return 'field';
    if (A.TRACKS[zone]) return zone;   // dungeon1..3 · boss (미래 배선 호환)
    return null;
  };
  /** setZone(zone, { manual }) — zone 은 'cabin'|'chief'|'village'|'field' 또는 트랙 id(dungeon1..3·boss).
   *  manual:true 면 던전/보스처럼 자동 구역 전환을 잠근다(Act1Audio.clearManual() 로 해제). */
  A.setZone = function (zone, opts) {
    opts = opts || {};
    if (opts.manual) A.manual = true;
    else if (A.manual && !opts.keepManual) return A.current;   // 수동 override 중이면 자동 무시
    if (!opts.manual && !opts.keepManual) A.zone = zone;
    var track = A.resolveTrack(zone);
    if (track && track !== A.current) {
      A.current = track;
      ensureEl(track);
      A.fadeActive = true; A.fadeLast = nowMs();
      ensureFadeLoop();
      startCurrent();
    }
    return A.current;
  };
  A.clearManual = function () { A.manual = false; if (A.zone) A.setZone(A.zone, { keepManual: true }); return A.current; };
  /** 직접 트랙 지정(던전·보스 포함) — 음악 override */
  A.setMusic = function (trackId) {
    if (!trackId) return A.clearManual();
    if (!A.TRACKS[trackId]) return A.current;
    A.manual = true;
    if (trackId !== A.current) { A.current = trackId; ensureEl(trackId); A.fadeLast = nowMs(); ensureFadeLoop(); startCurrent(); }
    return A.current;
  };

  /* ------------------------------------------------------------ iOS 터치 언락 */
  function onGesture() {
    A.lastGestureAt = nowMs();
    A.unlock();
  }
  function bindGesture() {
    if (A.gestureBound) return;
    A.gestureBound = true;
    var opts = { capture: true, passive: true };
    ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'keydown', 'click'].forEach(function (ev) {
      window.addEventListener(ev, onGesture, opts);
    });
  }
  A.unlock = function () {
    ensureContext();
    if (A.ac && A.ac.state === 'suspended') { try { var p = A.ac.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    if (!A.unlocked || A.unlockPending) {
      A.unlocked = true; A.unlockPending = false;
      if (A.current && !A.muted) { ensureEl(A.current); tryPlay(A.current); }
    }
    return A.unlocked;
  };

  /* ------------------------------------------------------------ 0원 Web Audio SFX 합성 */
  function ensureContext() {
    if (A.ac) return A.ac;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      A.ac = new Ctx();
      var len = Math.floor(A.ac.sampleRate * 0.6);
      A.noiseBuf = A.ac.createBuffer(1, len, A.ac.sampleRate);
      var data = A.noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) { A.ac = null; }
    return A.ac;
  }
  function synthTone(t0, o) {
    var ac = A.ac; if (!ac) return;
    var osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + (o.dur || 0.1));
    var peak = Math.max(0.0001, (o.gain || 0.05) * A.sfxVolume), atk = o.attack || 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.1));
    osc.connect(g); g.connect(o.dest || ac.destination);
    osc.start(t0); osc.stop(t0 + (o.dur || 0.1) + 0.02);
  }
  function synthNoise(t0, o) {
    var ac = A.ac; if (!ac || !A.noiseBuf) return;
    var src = ac.createBufferSource(); src.buffer = A.noiseBuf;
    var flt = ac.createBiquadFilter(); flt.type = o.type || 'bandpass';
    flt.Q.value = o.q || 1.2;
    flt.frequency.setValueAtTime(o.f0 || 900, t0);
    if (o.f1 && o.f1 !== o.f0) flt.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + (o.dur || 0.15));
    var g = ac.createGain();
    var peak = Math.max(0.0001, (o.gain || 0.05) * A.sfxVolume), atk = o.attack || 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.15));
    src.connect(flt); flt.connect(g); g.connect(o.dest || ac.destination);
    src.start(t0); src.stop(t0 + (o.dur || 0.15) + 0.02);
  }
  /* 합성 레시피 — 대부분 0.06~0.65초 짧은 무지연 합성 (heirloom 만 약 1.75초 획득 연출) */
  var RECIPES = {
    swing: function (t) {   /* 베기 — 바람을 가르는 날카로운 휘두름 */
      synthNoise(t, { f0: 2400, f1: 520, dur: 0.16, gain: 0.07, q: 1.0 });
      synthTone(t, { type: 'sawtooth', f0: 560, f1: 150, dur: 0.09, gain: 0.02 });
    },
    hit: function (t) {     /* 타격 — 묵직한 타격음 + 짧은 충격 */
      synthTone(t, { type: 'sine', f0: 190, f1: 58, dur: 0.13, gain: 0.09 });
      synthNoise(t, { type: 'highpass', f0: 1800, dur: 0.045, gain: 0.05 });
      synthTone(t, { type: 'square', f0: 240, f1: 80, dur: 0.06, gain: 0.03 });
    },
    heavy: function (t) {   /* 강타 — 무거운 회전 베기 + 낮은 충돌 */
      synthNoise(t, { f0: 900, f1: 160, dur: 0.30, gain: 0.09, q: 0.8 });
      synthTone(t, { type: 'sine', f0: 95, f1: 38, dur: 0.34, gain: 0.11 });
      synthTone(t, { type: 'sawtooth', f0: 320, f1: 90, dur: 0.16, gain: 0.035 });
      synthNoise(t + 0.02, { type: 'highpass', f0: 2200, dur: 0.05, gain: 0.045 });
    },
    skill: function (t) {   /* 스킬 — 마력이 모여 터지는 상승 아르페지오 */
      [392, 523, 659, 784].forEach(function (f, i) { synthTone(t + i * 0.045, { type: 'triangle', f0: f, f1: f * 1.01, dur: 0.22, gain: 0.045 }); });
      synthNoise(t, { f0: 1400, f1: 3600, dur: 0.24, gain: 0.035, q: 2.5 });
    },
    guard: function (t) {   /* 방패 가드 — 철제 방패에 막히는 금속성 '쨍' */
      synthTone(t, { type: 'triangle', f0: 1320, f1: 1180, dur: 0.20, gain: 0.055 });
      synthTone(t, { type: 'square', f0: 1900, f1: 1600, dur: 0.11, gain: 0.025 });
      synthTone(t, { type: 'sine', f0: 2640, f1: 2300, dur: 0.09, gain: 0.03 });
      synthNoise(t, { type: 'highpass', f0: 2400, dur: 0.05, gain: 0.05 });
    },
    dodge: function (t) {   /* 회피 — 짧은 몸놀림 바람 */
      synthNoise(t, { f0: 520, f1: 1900, dur: 0.13, gain: 0.065, q: 1.4 });
      synthNoise(t + 0.10, { f0: 1600, f1: 420, dur: 0.13, gain: 0.05, q: 1.4 });
    },
    drop: function (t) {    /* 드랍(골드·재료) — 맑은 금속 핑 */
      synthTone(t, { type: 'sine', f0: 880, f1: 1320, dur: 0.14, gain: 0.045 });
      synthTone(t + 0.05, { type: 'triangle', f0: 1760, dur: 0.10, gain: 0.02 });
    },
    pickup: function (t) {  /* 줍기 */
      synthTone(t, { type: 'sine', f0: 660, f1: 990, dur: 0.18, gain: 0.045 });
    },
    potion: function (t) {  /* 물약 복용 — 코르크 '뽁' + 목 넘김 + 맑은 회복음 */
      synthTone(t, { type: 'triangle', f0: 420, f1: 760, dur: 0.10, gain: 0.05 });
      synthNoise(t, { type: 'highpass', f0: 2600, dur: 0.035, gain: 0.04 });
      synthTone(t + 0.09, { type: 'sine', f0: 520, f1: 880, dur: 0.20, gain: 0.05 });
      synthTone(t + 0.18, { type: 'sine', f0: 1040, dur: 0.26, gain: 0.03 });
    },
    chest: function (t) {  /* 상자 열기 — 나무 뚜껑 삐걱 + 금빛 반짝임 */
      synthTone(t, { type: 'sawtooth', f0: 120, f1: 74, dur: 0.30, gain: 0.045 });
      synthNoise(t, { type: 'bandpass', f0: 760, f1: 320, dur: 0.24, gain: 0.05, q: 1.1 });
      synthTone(t + 0.20, { type: 'sine', f0: 1175, dur: 0.30, gain: 0.035 });
      synthTone(t + 0.30, { type: 'sine', f0: 1568, dur: 0.36, gain: 0.03 });
      synthTone(t + 0.40, { type: 'triangle', f0: 2093, dur: 0.40, gain: 0.02 });
    },
    levelup: function (t) { /* 레벨업 팡파르 */
      [523, 659, 784, 1046, 1318].forEach(function (f, i) { synthTone(t + i * 0.085, { type: 'sine', f0: f, dur: 0.34, gain: 0.055 }); });
      synthTone(t + 0.34, { type: 'triangle', f0: 1568, dur: 0.5, gain: 0.035 });
      synthNoise(t + 0.34, { f0: 5200, dur: 0.4, gain: 0.02, q: 3.0 });
    },
    portal: function (t) {  /* 포탈 — 문을 넘어설 때 낮은 울림 + 반짝임 */
      synthTone(t, { type: 'sine', f0: 70, f1: 170, dur: 0.45, gain: 0.085 });
      synthNoise(t, { f0: 240, f1: 2600, dur: 0.5, gain: 0.055, q: 1.6 });
      synthTone(t + 0.12, { type: 'sine', f0: 1568, dur: 0.3, gain: 0.03 });
      synthTone(t + 0.22, { type: 'sine', f0: 2093, dur: 0.34, gain: 0.025 });
    },
    hurt: function (t) {    /* 피격 */
      synthTone(t, { type: 'triangle', f0: 150, f1: 60, dur: 0.17, gain: 0.075 });
      synthNoise(t, { type: 'lowpass', f0: 700, dur: 0.07, gain: 0.04 });
    },
    door: function (t) {    /* 나무 문 삐걱 */
      synthTone(t, { type: 'sawtooth', f0: 95, f1: 58, dur: 0.32, gain: 0.035 });
      synthNoise(t, { type: 'lowpass', f0: 400, dur: 0.2, gain: 0.03 });
    },
    forge: function (t) {   /* 대장간 망치질 */
      synthTone(t, { type: 'square', f0: 220, dur: 0.10, gain: 0.05 });
      synthTone(t + 0.11, { type: 'square', f0: 180, dur: 0.10, gain: 0.05 });
      synthTone(t + 0.22, { type: 'square', f0: 260, dur: 0.18, gain: 0.055 });
      synthTone(t + 0.22, { type: 'triangle', f0: 1760, f1: 1500, dur: 0.2, gain: 0.03 });
    },
    heirloom: function (t) { /* 유품 획득(2026-12-27 모던 리뉴얼) — 낮은 공명 드론 + 5도·옥타브 하프 아르페지오 + 맑은 종 + 부드러운 고역 반짝임 잔향 (약 1.75초 페이드아웃 · 클리핑 0 마스터 버스) */
      var ac = A.ac; if (!ac) return;
      /* 마스터 버스 — 게인 + 컴프레서(합산 피크 억제) + 1.15→1.75초 페이드아웃 */
      var bus = ac.createGain();
      bus.gain.setValueAtTime(1.4, t);
      bus.gain.setValueAtTime(1.4, t + 1.15);
      bus.gain.linearRampToValueAtTime(0.0001, t + 1.75);
      var comp = null;
      try { comp = ac.createDynamicsCompressor ? ac.createDynamicsCompressor() : null; } catch (e) { comp = null; }
      if (comp) {
        comp.threshold.value = -22; comp.knee.value = 24; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.24;
        bus.connect(comp); comp.connect(ac.destination);
      } else bus.connect(ac.destination);
      /* ① 낮은 공명 드론 — D1(73.42Hz)·D2·A2(5도) 사인/트라이앵글, 0.28초 스웰 */
      synthTone(t, { type: 'sine', f0: 73.42, dur: 1.74, gain: 0.105, attack: 0.28, dest: bus });
      synthTone(t, { type: 'triangle', f0: 146.83, dur: 1.72, gain: 0.05, attack: 0.24, dest: bus });
      synthTone(t, { type: 'sine', f0: 220.0, dur: 1.68, gain: 0.032, attack: 0.30, dest: bus });
      synthTone(t, { type: 'sine', f0: 73.42 * 1.006, dur: 1.6, gain: 0.03, attack: 0.34, dest: bus });   /* 미세한 맥놀이(공명) */
      /* ② 하프 아르페지오 — D3 → A3(5도) → D4(옥타브) → F#4(3도) → A4(5도) → D5(옥타브) 상승 */
      var harp = [146.83, 220.0, 293.66, 369.99, 440.0, 587.33];
      harp.forEach(function (f, i) {
        var t1 = t + 0.05 + i * 0.085;
        synthTone(t1, { type: 'triangle', f0: f, dur: 1.26 - i * 0.05, gain: 0.06 - i * 0.004, attack: 0.008, dest: bus });
        synthTone(t1, { type: 'sine', f0: f * 2, dur: 0.8, gain: 0.016, attack: 0.008, dest: bus });   /* 옥타브 배음 */
      });
      /* ③ 맑은 종 — 5도(A5)·옥타브(D6·D5) 화음 종, 비배음 부분음(2.76x)으로 종의 금속 배음 */
      var chime = function (f, t1, gain, dur) {
        synthTone(t1, { type: 'sine', f0: f, dur: dur, gain: gain, attack: 0.005, dest: bus });
        synthTone(t1, { type: 'sine', f0: f * 2.0, dur: dur * 0.62, gain: gain * 0.34, attack: 0.005, dest: bus });
        synthTone(t1, { type: 'sine', f0: f * 2.76, dur: dur * 0.42, gain: gain * 0.2, attack: 0.004, dest: bus });
      };
      chime(880.0, t + 0.46, 0.05, 1.28);     /* A5 — 5도 */
      chime(1174.66, t + 0.58, 0.042, 1.16);  /* D6 — 옥타브 */
      chime(587.33, t + 0.40, 0.034, 1.34);   /* D5 — 옥타브 아래 몸통 */
      /* ④ 부드러운 고역 반짝임 잔향 — 하이 밴드 노이즈 스웰 + 작은 고음 핑 4개 */
      synthNoise(t + 0.42, { type: 'bandpass', f0: 5200, f1: 7600, dur: 1.3, gain: 0.02, q: 1.8, attack: 0.26, dest: bus });
      [1760.0, 2349.32, 2637.02, 3135.96].forEach(function (f, i) {
        synthTone(t + 0.72 + i * 0.13, { type: 'sine', f0: f, dur: 0.46, gain: 0.013 - i * 0.0015, attack: 0.012, dest: bus });
      });
    },
    ui: function (t) { synthTone(t, { type: 'sine', f0: 740, f1: 900, dur: 0.06, gain: 0.03 }); }
  };
  /** sfx(name) — 호출 기록은 헤드리스 QA 에서도 남기고, 합성은 실제 오디오 환경에서만 */
  A.sfx = function (name) {
    name = String(name || 'ui');
    A.sfxCount++; A.sfxLast = name; A.sfxLastAt = nowMs();
    A.sfxCounts[name] = (A.sfxCounts[name] || 0) + 1;
    if (A.sfxLog.length < 60) A.sfxLog.push(name);
    if (A.muted || !A.sfxEnabled || isHeadless()) return false;
    var ac = ensureContext();
    if (!ac) return false;
    if (ac.state === 'suspended') { try { var p = ac.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    var fn = RECIPES[name] || RECIPES.ui;
    try { fn(ac.currentTime + 0.001); } catch (e) { return false; }
    return true;
  };

  /* ------------------------------------------------------------ 상태 (QA 계약) */
  A.debugState = function () {
    var playing = null, t = A.current ? A.els[A.current] : null;
    if (t) playing = { id: A.current, src: String(t.src || '').split('/').pop(), paused: !!t.paused, volume: Math.round((t.volume || 0) * 1000) / 1000, t: Math.round((t.currentTime || 0) * 100) / 100, dur: Math.round((t.duration || 0) * 100) / 100, ended: !!t.ended, readyState: t.readyState };
    var players = {};
    for (var id in A.els) {
      var e = A.els[id];
      players[id] = { file: A.TRACKS[id].file, created: true, paused: !!e.paused, vol: Math.round((A.vol[id] || 0) * 1000) / 1000, volume: Math.round((e.volume || 0) * 1000) / 1000, t: Math.round((e.currentTime || 0) * 100) / 100, error: A.errors[id] || null };
    }
    return {
      moduleId: A.MODULE_ID, version: A.version,
      trackIds: A.MUSIC_TRACK_IDS.slice(),
      tracks: Object.keys(A.TRACKS).map(function (k) { return { id: k, file: A.TRACKS[k].file, label: A.TRACKS[k].label, exists: !!A.TRACKS[k] }; }),
      zone: A.zone, current: A.current, manual: A.manual, timeOfDay: A.timeOfDay(), timeOfDayOverride: A.timeOfDayOverride,
      unlocked: A.unlocked, unlockPending: A.unlockPending, gestureBound: A.gestureBound,
      muted: A.muted, mutedStored: A.mutedStored,
      bgmVolume: Math.round(A.bgmVolume * 100) / 100, sfxVolume: Math.round(A.sfxVolume * 100) / 100, volStored: A.volStored,
      fade: { active: A.fadeActive, crossfadeSec: A.CROSSFADE_SEC },
      playing: playing, players: players,
      audioContext: A.ac ? { state: A.ac.state, sampleRate: A.ac.sampleRate } : null,
      sfx: { enabled: A.sfxEnabled, count: A.sfxCount, last: A.sfxLast, lastAt: A.sfxLastAt, counts: Object.assign({}, A.sfxCounts), log: A.sfxLog.slice(-20), names: Object.keys(RECIPES) },
      headlessSynthSkipped: isHeadless()
    };
  };

  /* ------------------------------------------------------------ 버튼·초기화 */
  function bindMuteButton() {
    var btn = document.getElementById('a1MuteBtn');
    if (!btn) return;
    btn.addEventListener('click', function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } A.toggleMute(); });
    refreshMuteButton();
  }
  function init() {
    if (A._inited) return A;
    A._inited = true;
    loadVolumes();
    loadMuted();
    bindGesture();
    ensureContext();
    if (A.ac && A.ac.state === 'suspended') { try { var p = A.ac.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    bindMuteButton();
    refreshMuteButton();
    /* URL ?a1bgm=<track> 이면 수동 override 로 즉시 재생 (QA·미리듣기) */
    try {
      var q = new URLSearchParams(location.search);
      var qm = q.get('a1bgm');
      if (qm && A.TRACKS[qm]) A.setMusic(qm);
      var qt = q.get('a1time');
      if (qt === 'day' || qt === 'night') A.timeOfDayOverride = qt;
    } catch (e) { /* noop */ }
    return A;
  }
  A.init = init;
  A.refreshMuteButton = refreshMuteButton;

  window.Act1Audio = A;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
