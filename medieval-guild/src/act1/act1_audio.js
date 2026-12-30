/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_audio.js (v1.4.0 · iOS 오디오 수정 2026-12-31)
 * ① 8곡 필드별 BGM — 장소 자동 크로스페이드(1.4초) + 음소거 토글(#a1MuteBtn)
 *    downloads/bgm-*.mp3 → assets/audio/ 로 복사한 8곡:
 *      bgm-act1-village.mp3 · bgm-act1-village-night.mp3 · bgm-act1-inn.mp3 · bgm-act1-field.mp3
 *      bgm-dungeon1-wolf-den.mp3 · bgm-dungeon2-ore-vein.mp3 · bgm-dungeon3-crypt.mp3 · bgm-boss-scout-captain.mp3
 * ② 0원 Web Audio 무지연 합성 SFX — 베기(swing) · 타격(hit) · 강타(heavy) · 스킬(skill) · 방패 가드(guard) ·
 *    회피(dodge) · 드랍(drop) · 줍기(pickup) · 물약(potion) · 상자 열기(chest) · 레벨업(levelup) · 포탈(portal) ·
 *    피격(hurt) · 문(door) · 화덕(forge) · 유품 획득(heirloom — 2026-12-27: 저음 드론 + 5도·옥타브 하프 아르페지오 + 종 + 고역 잔향)
 * ③ iOS 터치 언락 — 첫 touchstart/pointerdown/touchend/click/keydown · visibilitychange 에서 audioSession='playback' +
 *    AudioContext resume + 1-sample 무음 버퍼 재생, ac.state==='running' 일 때만 unlocked=true (suspended/interrupted 는 다음 제스처마다 재시도)
 *    iOS 17+ navigator.audioSession.type='playback' — 무음 스위치 켜져 있어도 Web Audio SFX·BGM 재생
 * ④ SFX 마스터 버스 — 모든 합성음 → sfxMaster(SFX_MASTER_GAIN 2.0 × sfxVolume) → 리미터 컴프레서 → destination (볼륨 1회만 곱, 클리핑 0)
 * ⑤ QA·디버그 — window.Act1Audio.debugState() (트랙·재생 상태·음소거·SFX 호출 수·언락·audioSession·sfxMasterGain·lastSfxError·interruptedRecoveries)
 *
 * 전역: window.Act1Audio (클래식 스크립트 — act1_audio.js?v=1)
 * ========================================================================== */
(function () {
  'use strict';

  var A = {
    version: '1.4.0-act1', MODULE_ID: 'act1_audio',
    BASE: './assets/audio/',
    CROSSFADE_SEC: 1.4,
    SFX_MASTER_GAIN: 2.0,     /* BGM MP3(0.42~0.50) 대비 합성 SFX 가 또렷하게 들리도록 마스터 부스트 — 리미터 컴프레서로 클리핑 0 */
    BGM_DUCK_FACTOR: 0.15,    /* 시네마·오프닝 영상 재생 중 BGM 임시 감소 배율 */
    /* 8곡 — zone id → 파일·라벨·기본 볼륨 (2탄: 여관 「잿빛 멧돼지」 추가) */
    TRACKS: {
      'village': { file: 'bgm-act1-village.mp3', label: '작은 고향 마을 · 낮', gain: 0.42 },
      'village-night': { file: 'bgm-act1-village-night.mp3', label: '작은 고향 마을 · 밤', gain: 0.42 },
      'inn': { file: 'bgm-act1-inn.mp3', label: '고향 여관 「잿빛 멧돼지」', gain: 0.42 },
      'field': { file: 'bgm-act1-field.mp3', label: '초보 사냥터', gain: 0.40 },
      'dungeon1': { file: 'bgm-dungeon1-wolf-den.mp3', label: '버려진 늑대 굴', gain: 0.42 },
      'dungeon2': { file: 'bgm-dungeon2-ore-vein.mp3', label: '숨겨진 광맥 굴', gain: 0.42 },
      'dungeon3': { file: 'bgm-dungeon3-crypt.mp3', label: '잊혀진 지하 묘지', gain: 0.42 },
      'boss': { file: 'bgm-boss-scout-captain.mp3', label: '정찰대장 — 보스전', gain: 0.50 },
      /* 2026-12-28 — 1→2막 연결 가도 전용 BGM 2곡: Web Audio 프로시저럴(파일 0바이트 · 로딩 렉 0 · #a1MpBgmVol 연동) */
      'sunset-road': { file: null, procedural: true, bpm: 84, label: '① 노을 가도 — 황혼의 여정', gain: 0.42 },
      'gate-hill': { file: null, procedural: true, bpm: 72, label: '② 성문 언덕길 — 아덴으로 차오르는 웅장함', gain: 0.44 }
    },
    MUSIC_TRACK_IDS: ['village', 'village-night', 'inn', 'field', 'dungeon1', 'dungeon2', 'dungeon3', 'boss', 'sunset-road', 'gate-hill'],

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
    ac: null, noiseBuf: null, lastGestureAt: 0, lastToggleAt: 0,
    qaForceSynth: false,  /* #81 QA — 헤드리스에서도 합성 레시피를 실제 실행해 예외·파라미터 이상을 검증 */
    /* 2026-12-31 — iOS Safari 오디오 잠금·세션·진단 */
    audioSessionType: 'unknown', interruptedRecoveries: 0, unlockTicks: 0, ctxState: null,
    lastSfxError: null, sfxWhileLocked: 0, synthErrorCount: 0, bgmDuck: 1, sfxMaster: null, sfxLimiter: null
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
      if (PROC.active) procApplyGain(0.25);
      else if (A.ac && A.ac.state === 'running') { try { A.ac.suspend(); } catch (e) {} }
    } else {
      /* 현재 트랙 다시 시작 */
      if (A.ac && A.ac.state !== 'running') { try { var pm = A.ac.resume(); if (pm && pm.catch) pm.catch(function () {}); } catch (e) {} }
      if (A.current) {
        if (procTrack(A.current)) { if (PROC.active === A.current) procApplyGain(0.2); else procStart(A.current); }
        else { A.vol[A.current] = 0; startCurrent(); }
      }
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
      el.volume = clamp(Math.sqrt(Math.max(0, A.vol[id] || 0)) * trackGain(id) * A.bgmVolume * A.bgmDuck, 0, 1);
    }
  }
  A.setBgmVolume = function (v) {
    A.bgmVolume = clamp(Number(v) || 0, 0, 1); storeVolumes(); applyBgmVolume(); procApplyGain(0.08);
    return A.bgmVolume;
  };
  A.setSfxVolume = function (v) {
    A.sfxVolume = clamp(Number(v) || 0, 0, 1); storeVolumes(); applySfxMasterGain();
    return A.sfxVolume;
  };
  /* 2026-12-31 — 시네마·오프닝 영상 재생 중 BGM 덕킹(기본 0.15배) — on=false 면 원래 볼륨으로 즉시 복원 */
  A.setBgmDuck = function (on, factor) {
    A.bgmDuck = on ? clamp(factor == null ? A.BGM_DUCK_FACTOR : Number(factor) || 0, 0, 1) : 1;
    applyBgmVolume();
    procApplyGain(0.22);
    return A.bgmDuck;
  };
  A.getVolumes = function () { return { bgm: A.bgmVolume, sfx: A.sfxVolume, muted: !!A.muted }; };

  /* ------------------------------------------------------------ 프로시저럴 BGM 2곡 (노을 가도 · 성문 언덕길)
   *  · mp3 파일 0바이트 — Web Audio 오실레이터·노이즈·필터로 실시간 합성(로딩 렉 0).
   *  · 볼륨 슬라이더(#a1MpBgmVol → setBgmVolume) · 음소거 · iOS 터치 언락 · 크로스페이드(1.4초)를
   *    기존 mp3 트랙과 똑같이 따른다(마스터 GainNode 를 bgmVolume·muted 에 연동).
   *  · 노을 가도 = G 장조 따뜻한 황혼 여정(하프 아르페지오 · 플루트 멜로디 · 낮은 베이스 · 바람).
   *  · 성문 언덕길 = D 단조 대도시 접근(현악 패드 · 호른 동기 · 팀파니 · 합창 · 종 — 4구간 crescendo). */
  var PROC = { active: null, ac: null, master: null, wind: null, timer: 0, nextT: 0, step: 0, notes: 0, startedAt: 0, token: 0 };
  function procTrack(id) { var t = A.TRACKS[id]; return (t && t.procedural) ? t : null; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function procGainTarget(id) { var t = procTrack(id); if (!t) return 0; return A.muted ? 0 : t.gain * A.bgmVolume * A.bgmDuck * 0.62; }
  function procApplyGain(rampSec) {
    if (!PROC.master || !PROC.ac || !PROC.active) return;
    try {
      var t = PROC.ac.currentTime, g = Math.max(0.0001, procGainTarget(PROC.active));
      PROC.master.gain.cancelScheduledValues(t);
      PROC.master.gain.setValueAtTime(Math.max(0.0001, PROC.master.gain.value), t);
      PROC.master.gain.linearRampToValueAtTime(g, t + (rampSec == null ? 0.12 : rampSec));
    } catch (e) { /* noop */ }
  }
  function procOsc(ac, o) {
    var osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'sine';
    var t0 = o.t0, dur = Math.max(0.05, o.dur || 0.3), gain = Math.max(0.0002, o.gain || 0.03);
    var atk = Math.min(dur * 0.5, o.attack || 0.01);
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(8, o.f1), t0 + dur);
    if (o.detune) osc.detune.setValueAtTime(o.detune, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    var node = osc;
    if (o.lp) { var f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t0); f.Q.value = o.q || 0.6; osc.connect(f); node = f; }
    node.connect(g); g.connect(PROC.master);
    osc.start(t0); osc.stop(t0 + dur + 0.04);
    PROC.notes++;
  }
  function procNoiseHit(ac, o) {
    if (!A.noiseBuf) return;
    var src = ac.createBufferSource(); src.buffer = A.noiseBuf;
    var f = ac.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f0 || 800, o.t0);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), o.t0 + o.dur);
    f.Q.value = o.q || 0.8;
    var g = ac.createGain(); g.gain.setValueAtTime(0.0001, o.t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain || 0.05), o.t0 + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, o.t0 + o.dur);
    src.connect(f); f.connect(g); g.connect(PROC.master);
    src.start(o.t0, Math.random() * 0.25); src.stop(o.t0 + o.dur + 0.03);
    PROC.notes++;
  }
  /* ① 노을 가도 — 16마디 · G 장조 · 84 BPM */
  var SUNSET_CHORDS = {
    G: { pad: [55, 62, 67], bass: 43, arp: [55, 62, 67, 71, 74, 71, 67, 62] },
    Em: { pad: [52, 59, 64], bass: 40, arp: [52, 59, 64, 67, 71, 67, 64, 59] },
    C: { pad: [48, 55, 60], bass: 36, arp: [48, 55, 60, 64, 67, 64, 60, 55] },
    D: { pad: [50, 57, 62], bass: 38, arp: [50, 57, 62, 66, 69, 66, 62, 57] },
    Am: { pad: [45, 52, 57], bass: 33, arp: [45, 52, 57, 60, 64, 60, 57, 52] }
  };
  var SUNSET_PROG = ['G', 'Em', 'C', 'D', 'G', 'Em', 'C', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'D'];
  var SUNSET_MELODY = [
    [], [], [], [],
    [[0, 74, 2], [2, 76, 1], [3, 78, 3], [6, 76, 2]],
    [[0, 74, 4], [4, 71, 2], [6, 69, 2]],
    [[0, 71, 2], [2, 72, 1], [3, 74, 4]],
    [[0, 69, 6]],
    [[0, 71, 2], [2, 74, 2], [4, 76, 3], [7, 78, 1]],
    [[0, 79, 4], [4, 76, 2], [6, 74, 2]],
    [[0, 74, 2], [2, 71, 1], [3, 67, 4]],
    [[0, 69, 2], [2, 71, 2], [4, 69, 4]],
    [[0, 66, 2], [2, 69, 2], [4, 71, 4]],
    [[0, 74, 4], [4, 72, 2], [6, 71, 2]],
    [[0, 71, 2], [2, 69, 2], [4, 67, 4]],
    [[0, 62, 6]]
  ];
  /* ② 성문 언덕길 — 16마디 · D 단조 · 72 BPM · 4마디마다 한 단씩 차오른다 */
  var GATE_CHORDS = {
    Dm: { pad: [50, 57, 62, 65], bass: 38 },
    Bb: { pad: [46, 53, 58, 62], bass: 34 },
    F: { pad: [41, 48, 53, 57], bass: 29 },
    C: { pad: [48, 55, 60, 64], bass: 36 },
    A: { pad: [45, 52, 57, 61], bass: 33 }
  };
  var GATE_PROG = ['Dm', 'Dm', 'Bb', 'Bb', 'F', 'F', 'C', 'C', 'Dm', 'Dm', 'Bb', 'Bb', 'F', 'F', 'A', 'A'];
  var GATE_HORN = [
    [[0, 50, 4], [4, 53, 2], [6, 57, 2]], [[0, 55, 4], [4, 53, 4]], [[0, 50, 4], [4, 58, 4]], [[0, 57, 6]],
    [[0, 53, 4], [4, 58, 2], [6, 60, 2]], [[0, 62, 4], [4, 60, 2], [6, 58, 2]], [[0, 55, 4], [4, 60, 4]], [[0, 64, 6]],
    [[0, 50, 4], [4, 57, 4]], [[0, 58, 4], [4, 57, 2], [6, 55, 2]], [[0, 53, 4], [4, 58, 4]], [[0, 57, 6]],
    [[0, 53, 4], [4, 60, 4]], [[0, 65, 4], [4, 62, 2], [6, 60, 2]], [[0, 57, 4], [4, 61, 4]], [[0, 69, 6]]
  ];
  function procScheduleSunset(ac, bar, s, t0, stepDur) {
    var ch = SUNSET_CHORDS[SUNSET_PROG[bar]], barDur = stepDur * 8;
    if (s === 0) {
      for (var i = 0; i < ch.pad.length; i++) {
        var m = ch.pad[i];
        procOsc(ac, { type: 'sawtooth', f0: mtof(m), t0: t0, dur: barDur * 1.04, gain: 0.022, attack: 0.55, lp: 560, q: 0.5 });
        procOsc(ac, { type: 'triangle', f0: mtof(m + 12), t0: t0, dur: barDur * 0.95, gain: 0.01, attack: 0.72 });
      }
      procOsc(ac, { type: 'sine', f0: mtof(ch.bass), t0: t0, dur: 1.9, gain: 0.085, attack: 0.03 });
    }
    if (s === 4) procOsc(ac, { type: 'triangle', f0: mtof(ch.bass + (bar % 2 ? 7 : 0)), t0: t0, dur: 0.95, gain: 0.048, attack: 0.03 });
    var am = ch.arp[s];
    if (am && (bar >= 2 || s % 2 === 0)) {
      procOsc(ac, { type: 'triangle', f0: mtof(am), t0: t0, dur: 0.5, gain: 0.048, attack: 0.006 });
      procOsc(ac, { type: 'sine', f0: mtof(am + 12), t0: t0, dur: 0.3, gain: 0.013, attack: 0.006 });
    }
    var mel = SUNSET_MELODY[bar];
    if (mel && mel.length) for (var k = 0; k < mel.length; k++) {
      var n = mel[k];
      if (n[0] === s) procOsc(ac, { type: 'sine', f0: mtof(n[1]), t0: t0, dur: Math.max(0.42, n[2] * stepDur * 0.94), gain: 0.052, attack: 0.09 });
    }
    if (s === 0 && (bar === 0 || bar === 8)) procOsc(ac, { type: 'sine', f0: mtof(81), t0: t0, dur: 1.6, gain: 0.02, attack: 0.01 });
  }
  function procScheduleGate(ac, bar, s, t0, stepDur) {
    var dyn = [0.56, 0.72, 0.88, 1.0][Math.floor(bar / 4)];
    var ch = GATE_CHORDS[GATE_PROG[bar]], barDur = stepDur * 8;
    if (s === 0) {
      for (var i = 0; i < ch.pad.length; i++) {
        var m = ch.pad[i];
        procOsc(ac, { type: 'sawtooth', f0: mtof(m), t0: t0, dur: barDur * 1.05, gain: 0.021 * dyn, attack: 0.78, lp: 760 + 140 * Math.floor(bar / 4), q: 0.5 });
        procOsc(ac, { type: 'sawtooth', f0: mtof(m), t0: t0, dur: barDur * 1.05, gain: 0.013 * dyn, attack: 0.88, lp: 700, detune: 7 });
      }
      procOsc(ac, { type: 'triangle', f0: mtof(ch.bass), t0: t0, dur: barDur * 0.95, gain: 0.08 * dyn, attack: 0.04 });
      if (bar >= 8) for (var c = 0; c < ch.pad.length; c++) procOsc(ac, { type: 'triangle', f0: mtof(ch.pad[c] + 12), t0: t0, dur: barDur * 0.9, gain: 0.014 * dyn, attack: 0.9 });
    }
    var horn = GATE_HORN[bar];
    if (horn) for (var k = 0; k < horn.length; k++) {
      var n = horn[k];
      if (n[0] === s) procOsc(ac, { type: 'sawtooth', f0: mtof(n[1]), t0: t0, dur: Math.max(0.55, n[2] * stepDur * 0.95), gain: 0.05 * dyn, attack: 0.16, lp: 520, q: 0.4 });
    }
    if (bar >= 4) {
      var hit = (s === 0 || s === 4) || (bar >= 10 && (s === 2 || s === 6));
      if (hit) {
        procOsc(ac, { type: 'sine', f0: 68, f1: 42, t0: t0, dur: 0.5, gain: 0.1 * dyn, attack: 0.006 });
        procNoiseHit(ac, { type: 'lowpass', f0: 260, f1: 90, t0: t0, dur: 0.16, gain: 0.06 * dyn });
      }
    }
    if (s === 0 && (bar === 12 || bar === 14)) procOsc(ac, { type: 'sine', f0: mtof(81), t0: t0, dur: 2.0, gain: 0.024 * dyn, attack: 0.005 });
    if (s === 4 && bar === 15) procOsc(ac, { type: 'sine', f0: mtof(74), t0: t0, dur: 2.4, gain: 0.026 * dyn, attack: 0.005 });
  }
  function procTick() {
    if (!PROC.active || !PROC.ac || !PROC.master) return;
    var ac = PROC.ac, tr = procTrack(PROC.active);
    if (!tr) { procStop(0.3); return; }
    try {
      if (ac.state === 'suspended') { var p = ac.resume(); if (p && p.catch) p.catch(function () {}); }
      var stepDur = 60 / tr.bpm / 2;
      if (PROC.nextT < ac.currentTime - 0.4) PROC.nextT = ac.currentTime + 0.05;
      var guard = 0;
      while (PROC.nextT < ac.currentTime + 0.28 && guard++ < 12) {
        var bar = Math.floor(PROC.step / 8) % 16, s = PROC.step % 8;
        if (PROC.active === 'sunset-road') procScheduleSunset(ac, bar, s, PROC.nextT, stepDur);
        else procScheduleGate(ac, bar, s, PROC.nextT, stepDur);
        PROC.step++; PROC.nextT += stepDur;
      }
    } catch (e) { A.errors[PROC.active] = String(e && e.message || e); }
  }
  function procStop(fade) {
    if (!PROC.active) return;
    var id = PROC.active; PROC.active = null; PROC.token++;
    var f = (fade == null ? A.CROSSFADE_SEC : fade);
    if (PROC.master && PROC.ac) {
      try {
        var t = PROC.ac.currentTime;
        PROC.master.gain.cancelScheduledValues(t);
        PROC.master.gain.setValueAtTime(Math.max(0.0001, PROC.master.gain.value), t);
        PROC.master.gain.linearRampToValueAtTime(0.0001, t + f);
      } catch (e) { /* noop */ }
    }
    if (PROC.timer) { clearInterval(PROC.timer); PROC.timer = 0; }
    var m = PROC.master, wind = PROC.wind, tk = PROC.token;
    PROC.master = null; PROC.wind = null;
    setTimeout(function () { if (PROC.token === tk) { try { if (m) m.disconnect(); } catch (e) {} try { if (wind) { wind.stop(); wind.disconnect(); } } catch (e) {} } }, (f + 0.25) * 1000);
    void id;
  }
  function procStart(id) {
    var tr = procTrack(id); if (!tr) return false;
    var ac = ensureContext(); if (!ac) { A.errors[id] = 'no-audiocontext'; return false; }
    if (PROC.active === id) { if (ac.state === 'suspended') { try { var p0 = ac.resume(); if (p0 && p0.catch) p0.catch(function () {}); } catch (e0) {} } procApplyGain(); return true; }
    procStop();
    try {
      if (ac.state === 'suspended') { var p = ac.resume(); if (p && p.catch) p.catch(function () {}); }
      var master = ac.createGain(); master.gain.value = 0.0001;
      var comp = null; try { comp = ac.createDynamicsCompressor ? ac.createDynamicsCompressor() : null; } catch (e1) { comp = null; }
      if (comp) { comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.006; comp.release.value = 0.25; master.connect(comp); comp.connect(ac.destination); }
      else master.connect(ac.destination);
      PROC.active = id; PROC.ac = ac; PROC.master = master; PROC.step = 0; PROC.notes = 0; PROC.startedAt = nowMs(); PROC.token++;
      try {
        if (A.noiseBuf) {
          var src = ac.createBufferSource(); src.buffer = A.noiseBuf; src.loop = true;
          var flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = id === 'gate-hill' ? 340 : 520; flt.Q.value = 0.5;
          var wg = ac.createGain(); wg.gain.value = id === 'gate-hill' ? 0.014 : 0.02;
          src.connect(flt); flt.connect(wg); wg.connect(master); src.start(); PROC.wind = src;
        }
      } catch (e2) { /* 바람은 장식 — 실패해도 본체 진행 */ }
      PROC.nextT = ac.currentTime + 0.08;
      procApplyGain(A.CROSSFADE_SEC);
      PROC.timer = setInterval(procTick, 60);
      procTick();
    } catch (e) { A.errors[id] = String(e && e.message || e); PROC.active = null; return false; }
    return true;
  }
  A.proceduralState = function () {
    return {
      active: PROC.active, state: PROC.ac ? PROC.ac.state : null, step: PROC.step, notes: PROC.notes,
      bpm: PROC.active && A.TRACKS[PROC.active] ? A.TRACKS[PROC.active].bpm : null,
      masterGain: PROC.master ? Math.round(PROC.master.gain.value * 1000) / 1000 : 0,
      targetGain: PROC.active ? Math.round(procGainTarget(PROC.active) * 1000) / 1000 : 0,
      startedAt: PROC.startedAt, tracks: ['sunset-road', 'gate-hill'], errors: Object.assign({}, A.errors)
    };
  };

  /* ------------------------------------------------------------ BGM 엘리먼트·크로스페이드 */
  function ensureEl(id) {
    if (A.els[id]) return A.els[id];
    var tr = A.TRACKS[id];
    if (!tr) return null;
    if (tr.procedural) return null;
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
          p.then(function () { A.unlockPending = false; A.started[id] = true; })
           .catch(function () { A.unlockPending = true; bindGesture(); });
        } else { A.started[id] = true; }
      } catch (e) { A.unlockPending = true; bindGesture(); }
    }
  }
  function startCurrent() {
    if (!A.current || A.muted) { if (A.muted && PROC.active) procApplyGain(0.2); return; }
    if (procTrack(A.current)) {
      /* 프로시저럴 트랙 — 파일 엘리먼트 대신 실시간 합성(기존 mp3 는 fadeTick 이 알아서 페이드아웃) */
      procStart(A.current);
      procApplyGain();
      return;
    }
    if (PROC.active) procStop();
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
      el.volume = clamp(Math.sqrt(Math.max(0, v)) * trackGain(id) * A.bgmVolume * A.bgmDuck, 0, 1);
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
    /* 2026-12-28 — 1→2막 연결 가도 전용 곡 (프로시저럴) */
    if (zone === 'sunset_road' || zone === 'sunset' || zone === 'sunset-road') return 'sunset-road';
    if (zone === 'gate_hill_road' || zone === 'gatehill' || zone === 'gate-hill') return 'gate-hill';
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
      if (!procTrack(track)) ensureEl(track);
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

  /* ------------------------------------------------------------ iOS 터치 언락 · 오디오 세션 (2026-12-31)
   *  · iOS 17+ navigator.audioSession.type='playback' — 무음 스위치가 켜져 있어도 Web Audio SFX·BGM 이 들린다.
   *  · A.unlock() 은 ac.state==='running' 일 때만 unlocked=true — 'suspended'/'interrupted' 면 false 로 두고
   *    다음 제스처(pointerdown·touchstart·touchend·click·keydown) · visibilitychange · focus 에서 다시 시도한다.
   *  · Safari 언락 특유의 1-sample 무음 BufferSource 재생으로 디코더를 깨운다. */
  var UNLOCK_EVENTS = ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'];
  A.applyAudioSession = function () {
    try {
      var s = (typeof navigator !== 'undefined') ? navigator.audioSession : null;
      if (s) {
        if (s.type !== 'playback') s.type = 'playback';
        A.audioSessionType = s.type || 'playback';
      } else A.audioSessionType = 'unsupported';
    } catch (e) { A.audioSessionType = 'error'; }
    return A.audioSessionType;
  };
  function primeWebAudio(ac) {
    try {
      var buf = ac.createBuffer(1, 1, ac.sampleRate || 44100);
      var src = ac.createBufferSource(); src.buffer = buf;
      src.connect(ac.destination);
      if (src.start) src.start(0); else if (src.noteOn) src.noteOn(0);
      A.unlockTicks++;
    } catch (e) { A.lastSfxError = 'unlock-prime:' + (e && e.message || e); }
  }
  /* ac 가 실제로 'running' 이 된 순간 — 1-sample 언락 · unlocked=true · 대기 중 BGM/프로시저럴 재개 */
  function ctxOnRunning(ac, prevState) {
    if (ac !== A.ac) return;
    if (prevState === 'interrupted') A.interruptedRecoveries++;
    A.ctxState = 'running';
    primeWebAudio(ac);
    A.unlocked = true; A.unlockPending = false;
    if (A.current && !A.muted) {
      if (procTrack(A.current)) { if (PROC.active !== A.current) procStart(A.current); else procApplyGain(); }
      else { ensureEl(A.current); tryPlay(A.current); }
    }
  }
  function onGesture() {
    A.lastGestureAt = nowMs();
    A.unlock();
  }
  function onVisibilityResume() {
    try { if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return; } catch (e) {}
    A.applyAudioSession();
    if (A.ac && A.ac.state !== 'running') A.unlock();
  }
  function bindGesture() {
    if (A.gestureBound) return;
    A.gestureBound = true;
    var opts = { capture: true, passive: true };
    UNLOCK_EVENTS.forEach(function (ev) { window.addEventListener(ev, onGesture, opts); });
    try {
      document.addEventListener('visibilitychange', onVisibilityResume);
      window.addEventListener('pageshow', onVisibilityResume);
      window.addEventListener('focus', onVisibilityResume);
    } catch (e) { /* noop */ }
  }
  A.unlock = function () {
    A.applyAudioSession();
    var ac = ensureContext();
    if (!ac) { A.unlocked = false; A.unlockPending = true; return false; }
    var prev = ac.state;
    if (prev !== 'running') {
      try {
        var p = ac.resume();
        if (p && typeof p.then === 'function') {
          p.then(function () {
            if (A.ac !== ac) return;
            if (ac.state === 'running') { if (A.ctxState !== 'running') ctxOnRunning(ac, prev); }
            else { A.unlocked = false; A.unlockPending = true; }
          }, function () { A.unlocked = false; A.unlockPending = true; });
        }
      } catch (e) { /* 제스처 밖 호출이면 브라우저가 거부 — 다음 제스처에서 재시도 */ }
    }
    if (ac.state === 'running') {
      if (A.ctxState !== 'running') ctxOnRunning(ac, prev);
      else {
        if (!A.unlockTicks) primeWebAudio(ac);
        if (!A.unlocked) { A.unlocked = true; A.unlockPending = false; }
      }
      return A.unlocked;
    }
    A.unlocked = false; A.unlockPending = true;
    return false;
  };

  /* ------------------------------------------------------------ 0원 Web Audio SFX 합성 */
  function sfxMasterTarget() { return Math.round(A.SFX_MASTER_GAIN * A.sfxVolume * 1000) / 1000; }
  function applySfxMasterGain() {
    if (A.sfxMaster) { try { A.sfxMaster.gain.value = sfxMasterTarget(); } catch (e) { /* noop */ } }
  }
  /* 모든 SFX 합성음의 출력처 — sfxMaster(SFX_MASTER_GAIN × sfxVolume) → 리미터 → destination */
  function sfxDestination() {
    if (A.sfxMaster) return A.sfxMaster;
    return A.ac ? A.ac.destination : null;
  }
  A.sfxDestination = sfxDestination;
  function ensureContext() {
    if (A.ac) return A.ac;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      A.ac = new Ctx();
      A.ctxState = A.ac.state;
      var len = Math.floor(A.ac.sampleRate * 0.6);
      A.noiseBuf = A.ac.createBuffer(1, len, A.ac.sampleRate);
      var data = A.noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      /* SFX 마스터 버스: gain(SFX_MASTER_GAIN × sfxVolume) → 리미터 컴프레서(클리핑 방지) → destination */
      try {
        var m = A.ac.createGain();
        m.gain.value = sfxMasterTarget();
        var lim = null;
        try { lim = A.ac.createDynamicsCompressor ? A.ac.createDynamicsCompressor() : null; } catch (e1) { lim = null; }
        if (lim) {
          lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.16;
          m.connect(lim); lim.connect(A.ac.destination);
        } else m.connect(A.ac.destination);
        A.sfxMaster = m; A.sfxLimiter = lim;
      } catch (e2) { A.sfxMaster = null; A.sfxLimiter = null; }
      /* iOS 'interrupted'(전화·알림)·'suspended' 복귀 감지 — running 이 되면 자동 재개 */
      try {
        A.ac.onstatechange = function () {
          var ac = A.ac; if (!ac) return;
          var cur = ac.state;
          if (cur === 'running') { if (A.ctxState !== 'running') ctxOnRunning(ac, A.ctxState); }
          else { A.unlocked = false; A.unlockPending = true; A.ctxState = cur; }
        };
      } catch (e3) { /* noop */ }
    } catch (e) { A.ac = null; }
    return A.ac;
  }
  /* Web Audio 파라미터 안전값 — NaN/0/음수/Infinity 로 exponentialRamp 예외가 나지 않게 */
  function a1Fin(v, fb) { v = Number(v); return (isFinite(v) && v > 0) ? v : fb; }
  /* 부드러운 중세 홀 잔향용 절차 impulse response (1.25초 감쇠 노이즈 · 2채널) — 한 번만 만들어 캐시 */
  function createReverbBuf(ac) {
    if (A.reverbBuf !== undefined) return A.reverbBuf;
    A.reverbBuf = null;
    try {
      var sr = Math.max(8000, ac.sampleRate || 44100), len = Math.floor(sr * 1.25), buf = ac.createBuffer(2, len, sr);
      for (var c = 0; c < 2; c++) {
        var d = buf.getChannelData(c), last = 0;
        for (var i = 0; i < len; i++) {
          var k = i / len;
          var env = Math.pow(1 - k, 2.7) * (k < 0.005 ? k / 0.005 : 1);
          var n = Math.random() * 2 - 1;
          last = last * 0.62 + n * 0.38;          /* 한 번 부드럽게 거른 노이즈 */
          d[i] = last * env * 0.55;
        }
      }
      A.reverbBuf = buf;
    } catch (e) { A.reverbBuf = null; }
    return A.reverbBuf;
  }
  /* 따뜻한 사운드 버스 — gain → (lowpass) → compressor → sfxDestination, (lowpass) → convolver(잔향) → wet → sfxDestination
   *  2026-12-31 — sfxVolume 은 sfxMaster 에서 한 번만 곱한다(예전에는 버스와 노드 양쪽에서 곱해 sfxVolume² 가 됨). */
  function makeWarmBus(t0, opt) {
    opt = opt || {};
    var ac = A.ac; if (!ac) return null;
    try {
      var dest = sfxDestination(); if (!dest) return null;
      var bus = ac.createGain();
      bus.gain.setValueAtTime(Math.max(0.0001, a1Fin(opt.gain, 1.0)), t0);
      var out = bus;
      if (opt.lp) {
        var f = ac.createBiquadFilter(); f.type = 'lowpass';
        f.frequency.setValueAtTime(a1Fin(opt.lp, 2400), t0); f.Q.value = a1Fin(opt.q, 0.55);
        bus.connect(f); out = f;
      }
      var comp = null;
      try { comp = ac.createDynamicsCompressor ? ac.createDynamicsCompressor() : null; } catch (e1) { comp = null; }
      if (comp) {
        comp.threshold.value = -20; comp.knee.value = 22; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.22;
        out.connect(comp); comp.connect(dest);
      } else out.connect(dest);
      var wet = a1Fin(opt.wet, 0.22);
      if (wet > 0) {
        var ir = createReverbBuf(ac);
        if (ir) {
          var conv = ac.createConvolver(); conv.buffer = ir;
          var wg = ac.createGain(); wg.gain.value = wet;
          out.connect(conv); conv.connect(wg); wg.connect(dest);
        }
      }
      return bus;
    } catch (e2) { return null; }
  }
  /* 개별 노드 이득 — 버스(o.dest)나 sfxMaster 가 있으면 sfxVolume 을 여기서 또 곱하지 않는다 */
  function nodeVolScale(o) { return (o.dest || A.sfxMaster) ? 1 : A.sfxVolume; }
  function synthTone(t0, o) {
    var ac = A.ac; if (!ac) return;
    try {
      var osc = ac.createOscillator(), g = ac.createGain();
      osc.type = o.type || 'sine';
      var f0 = a1Fin(o.f0, 440), dur = Math.max(0.03, a1Fin(o.dur, 0.1));
      var atk = Math.min(dur * 0.6, Math.max(0.002, a1Fin(o.attack, 0.004)));
      osc.frequency.setValueAtTime(f0, t0);
      if (o.f1 && o.f1 !== o.f0 && isFinite(Number(o.f1))) osc.frequency.exponentialRampToValueAtTime(Math.max(1, Number(o.f1)), t0 + dur);
      var peak = Math.max(0.0001, a1Fin(o.gain, 0.05) * nodeVolScale(o));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      var node = g;
      if (o.lp) {
        var flt = ac.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.setValueAtTime(a1Fin(o.lp, 2400), t0); flt.Q.value = a1Fin(o.lpQ, 0.6);
        g.connect(flt); node = flt;
      }
      node.connect(o.dest || sfxDestination() || ac.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    } catch (e) { A.lastSfxError = 'synth-tone:' + (e && e.message || e); A.synthErrorCount++; }
  }
  function synthNoise(t0, o) {
    var ac = A.ac; if (!ac || !A.noiseBuf) return;
    try {
      var src = ac.createBufferSource(); src.buffer = A.noiseBuf;
      var flt = ac.createBiquadFilter(); flt.type = o.type || 'bandpass';
      flt.Q.value = a1Fin(o.q, 1.2);
      var dur = Math.max(0.02, a1Fin(o.dur, 0.15));
      var atk = Math.min(dur * 0.6, Math.max(0.002, a1Fin(o.attack, 0.004)));
      flt.frequency.setValueAtTime(a1Fin(o.f0, 900), t0);
      if (o.f1 && o.f1 !== o.f0 && isFinite(Number(o.f1))) flt.frequency.exponentialRampToValueAtTime(Math.max(20, Number(o.f1)), t0 + dur);
      var g = ac.createGain();
      var peak = Math.max(0.0001, a1Fin(o.gain, 0.05) * nodeVolScale(o));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(o.dest || sfxDestination() || ac.destination);
      src.start(t0, Math.random() * 0.2); src.stop(t0 + dur + 0.03);
    } catch (e) { A.lastSfxError = 'synth-noise:' + (e && e.message || e); A.synthErrorCount++; }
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
    /* #88-f (2026-12-29) 발소리 — 흙·돌 위를 내딛는 짧은 부츠 툭 소리(로우패스 노이즈 + 낮은 몸통) */
    step: function (t) {
      synthNoise(t, { type: 'lowpass', f0: 260, f1: 90, dur: 0.075, gain: 0.035, q: 0.7 });
      synthTone(t, { type: 'sine', f0: 92, f1: 54, dur: 0.07, gain: 0.028, attack: 0.004 });
    },
    drop: function (t) {    /* #81 드랍(골드·재료) — 가죽 주머니 톡 + 로우패스로 거른 동전 종 + 잔향 (얇은 사인 핑 교체) */
      var bus = makeWarmBus(t, { gain: 1.05, lp: 3000, wet: 0.2 });
      if (!bus) return;
      synthTone(t, { type: 'sine', f0: 155, f1: 92, dur: 0.11, gain: 0.06, attack: 0.006, dest: bus });
      synthNoise(t, { type: 'bandpass', f0: 1500, f1: 900, dur: 0.05, gain: 0.02, q: 1.4, dest: bus });
      var td = t + 0.03;
      synthTone(td, { type: 'triangle', f0: 880, dur: 0.24, gain: 0.03, attack: 0.006, dest: bus });
      synthTone(td, { type: 'sine', f0: 1320, dur: 0.22, gain: 0.02, attack: 0.006, dest: bus });
      synthTone(td, { type: 'sine', f0: 3643.2, dur: 0.12, gain: 0.006, attack: 0.005, dest: bus });
    },
    pickup: function (t) {  /* #81 줍기 — 부드러운 하프 두 음 + 작은 가방 톡 (얇은 사인 비프 교체) */
      var bus = makeWarmBus(t, { gain: 1.05, lp: 2600, wet: 0.18 });
      if (!bus) return;
      synthTone(t, { type: 'sine', f0: 180, f1: 120, dur: 0.08, gain: 0.04, attack: 0.006, dest: bus });
      synthTone(t + 0.01, { type: 'triangle', f0: 440, dur: 0.26, gain: 0.045, attack: 0.007, dest: bus });
      synthTone(t + 0.075, { type: 'triangle', f0: 659.25, dur: 0.34, gain: 0.04, attack: 0.007, dest: bus });
      synthTone(t + 0.075, { type: 'sine', f0: 1318.5, dur: 0.2, gain: 0.01, attack: 0.007, dest: bus });
    },
    potion: function (t) {  /* 물약 복용 — 코르크 '뽁' + 목 넘김 + 맑은 회복음 */
      synthTone(t, { type: 'triangle', f0: 420, f1: 760, dur: 0.10, gain: 0.05 });
      synthNoise(t, { type: 'highpass', f0: 2600, dur: 0.035, gain: 0.04 });
      synthTone(t + 0.09, { type: 'sine', f0: 520, f1: 880, dur: 0.20, gain: 0.05 });
      synthTone(t + 0.18, { type: 'sine', f0: 1040, dur: 0.26, gain: 0.03 });
    },
    chest: function (t) {  /* #81 상자 열기 — 나무 뚜껑 삐걱 + 낮은 울림 + 로우패스 종 화음 + 잔향 (얇은 고음 사인 교체) */
      var bus = makeWarmBus(t, { gain: 1.15, lp: 3000, wet: 0.26 });
      if (!bus) return;
      synthTone(t, { type: 'sawtooth', f0: 120, f1: 74, dur: 0.32, gain: 0.045, lp: 700, attack: 0.02, dest: bus });
      synthNoise(t, { type: 'bandpass', f0: 760, f1: 320, dur: 0.26, gain: 0.05, q: 1.1, dest: bus });
      synthTone(t + 0.05, { type: 'sine', f0: 98, dur: 0.5, gain: 0.06, attack: 0.03, dest: bus });
      [587.33, 783.99, 1174.66].forEach(function (f, i) {
        var tc = t + 0.22 + i * 0.09;
        synthTone(tc, { type: 'sine', f0: f, dur: 0.72, gain: 0.034, attack: 0.006, dest: bus });
        synthTone(tc, { type: 'sine', f0: f * 2, dur: 0.46, gain: 0.011, attack: 0.006, dest: bus });
        synthTone(tc, { type: 'sine', f0: f * 2.76, dur: 0.30, gain: 0.006, attack: 0.005, dest: bus });
      });
    },
    levelup: function (t) { /* #81 레벨업·완료 팡파르 — 저역 G2 + 하프 아르페지오 + 종 + 로우패스/잔향 (얇은 사인 아르페지오 교체) */
      var bus = makeWarmBus(t, { gain: 1.3, lp: 3400, wet: 0.28 });
      if (!bus) return;
      synthTone(t, { type: 'sine', f0: 98, dur: 1.1, gain: 0.075, attack: 0.12, dest: bus });
      synthTone(t, { type: 'triangle', f0: 196, dur: 1.0, gain: 0.035, attack: 0.1, dest: bus });
      [392, 493.88, 587.33, 783.99, 987.77].forEach(function (f, i) {
        var tn = t + 0.04 + i * 0.085;
        synthTone(tn, { type: 'triangle', f0: f, dur: 0.6, gain: 0.05, attack: 0.007, dest: bus });
        synthTone(tn, { type: 'sine', f0: f * 2, dur: 0.36, gain: 0.012, attack: 0.006, dest: bus });
      });
      var tt = t + 0.48;
      synthTone(tt, { type: 'sine', f0: 783.99, dur: 1.0, gain: 0.04, attack: 0.006, dest: bus });
      synthTone(tt, { type: 'sine', f0: 1567.98, dur: 0.62, gain: 0.013, attack: 0.006, dest: bus });
      synthTone(tt, { type: 'sine', f0: 2163.8, dur: 0.42, gain: 0.008, attack: 0.005, dest: bus });
      synthNoise(tt, { type: 'bandpass', f0: 4200, f1: 6200, dur: 0.9, gain: 0.014, q: 1.6, attack: 0.2, dest: bus });
    },
    portal: function (t) {  /* #81 포탈 — 낮은 울림 + 바람 + 저역으로 거른 종 (고음 사인 핑 교체) */
      var bus = makeWarmBus(t, { gain: 1.2, lp: 2800, wet: 0.3 });
      if (!bus) return;
      synthTone(t, { type: 'sine', f0: 70, f1: 170, dur: 0.5, gain: 0.085, attack: 0.03, dest: bus });
      synthTone(t, { type: 'triangle', f0: 140, f1: 210, dur: 0.45, gain: 0.035, attack: 0.04, dest: bus });
      synthNoise(t, { type: 'bandpass', f0: 240, f1: 1600, dur: 0.55, gain: 0.05, q: 1.3, attack: 0.05, dest: bus });
      synthTone(t + 0.12, { type: 'sine', f0: 587.33, dur: 0.5, gain: 0.022, attack: 0.01, dest: bus });
      synthTone(t + 0.20, { type: 'sine', f0: 880, dur: 0.55, gain: 0.018, attack: 0.01, dest: bus });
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
        bus.connect(comp); comp.connect(sfxDestination() || ac.destination);
      } else bus.connect(sfxDestination() || ac.destination);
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
    ui: function (t) {  /* #81 UI 틱 — 따뜻한 목재/가죽 '톡' + 은은한 작은 종 배음 + 잔향 (486 띠릭 사인 비프 740→900Hz 교체) */
      var bus = makeWarmBus(t, { gain: 1.0, lp: 2600, wet: 0.16 });
      if (!bus) return;
      synthTone(t, { type: 'sine', f0: 196, f1: 118, dur: 0.11, gain: 0.075, attack: 0.006, dest: bus });
      synthTone(t, { type: 'triangle', f0: 392, f1: 294, dur: 0.075, gain: 0.03, attack: 0.005, dest: bus });
      synthNoise(t, { type: 'bandpass', f0: 820, f1: 420, dur: 0.05, gain: 0.022, q: 1.1, dest: bus });
      synthTone(t + 0.012, { type: 'sine', f0: 784, dur: 0.20, gain: 0.018, attack: 0.006, dest: bus });
      synthTone(t + 0.012, { type: 'sine', f0: 1568, dur: 0.14, gain: 0.007, attack: 0.005, dest: bus });
    },
    quest: function (t) {  /* #81 퀘스트 갱신·촌장 대화 완료 — 따뜻한 저역 공명 + 하프 아르페지오 + 맑은 종 + 부드러운 잔향 (약 1.15초) */
      var bus = makeWarmBus(t, { gain: 1.25, lp: 3600, wet: 0.3 });
      if (!bus) return;
      synthTone(t, { type: 'sine', f0: 73.42, dur: 1.05, gain: 0.085, attack: 0.16, dest: bus });
      synthTone(t, { type: 'triangle', f0: 146.83, dur: 1.0, gain: 0.038, attack: 0.14, dest: bus });
      synthTone(t, { type: 'sine', f0: 220, dur: 0.95, gain: 0.022, attack: 0.18, dest: bus });
      [146.83, 220, 293.66, 369.99, 440].forEach(function (f, i) {
        var t1 = t + 0.03 + i * 0.075;
        synthTone(t1, { type: 'triangle', f0: f, dur: 0.72 - i * 0.05, gain: 0.05 - i * 0.003, attack: 0.008, dest: bus });
        synthTone(t1, { type: 'sine', f0: f * 2, dur: 0.42, gain: 0.012, attack: 0.008, dest: bus });
      });
      [880, 1174.66].forEach(function (f, i) {
        var tc = t + 0.30 + i * 0.10;
        synthTone(tc, { type: 'sine', f0: f, dur: 0.85, gain: 0.036, attack: 0.006, dest: bus });
        synthTone(tc, { type: 'sine', f0: f * 2, dur: 0.52, gain: 0.012, attack: 0.006, dest: bus });
        synthTone(tc, { type: 'sine', f0: f * 2.76, dur: 0.36, gain: 0.007, attack: 0.005, dest: bus });
      });
    },
    doorpass: function (t) {  /* #75 문 자동 출입 — 부드러운 나무 문 여닫힘 + 따뜻한 공기 울림 (1겹 삐걱 교체) */
      var bus = makeWarmBus(t, { gain: 1.0, lp: 1800, wet: 0.22 });
      if (!bus) return;
      synthTone(t, { type: 'sawtooth', f0: 96, f1: 60, dur: 0.34, gain: 0.034, lp: 500, attack: 0.03, dest: bus });
      synthNoise(t, { type: 'lowpass', f0: 420, f1: 240, dur: 0.3, gain: 0.03, q: 0.8, attack: 0.03, dest: bus });
      synthTone(t + 0.02, { type: 'sine', f0: 130, f1: 88, dur: 0.3, gain: 0.045, attack: 0.02, dest: bus });
    }
  };
  /* #81 구 이름 별칭 — 모듈(job_change · shared_stash · village_growth)이 'level'·'gold' 를 직접 넘겨도 RECIPES.ui 비프로 떨어지지 않게 */
  RECIPES.level = RECIPES.levelup;
  RECIPES.gold = RECIPES.drop;
  RECIPES.click = RECIPES.ui;
  /** sfx(name) — 호출 기록은 헤드리스 QA 에서도 남기고, 합성은 실제 오디오 환경에서만
   *  2026-12-31 — ac.state !== 'running' 이면 즉시 resume() 재시도 + A.lastSfxError 에 원인 기록(조용히 삼키지 않는다) */
  A.sfx = function (name) {
    name = String(name || 'ui');
    A.sfxCount++; A.sfxLast = name; A.sfxLastAt = nowMs();
    A.sfxCounts[name] = (A.sfxCounts[name] || 0) + 1;
    if (A.sfxLog.length < 60) A.sfxLog.push(name);
    if (A.muted || !A.sfxEnabled || (isHeadless() && !A.qaForceSynth)) return false;
    var ac = ensureContext();
    if (!ac) { A.lastSfxError = 'no-audiocontext:' + name; return false; }
    if (ac.state !== 'running') {
      A.lastSfxError = 'ctx-' + ac.state + ':' + name;
      A.sfxWhileLocked++;
      A.applyAudioSession();
      try {
        var p = ac.resume();
        if (p && p.catch) p.catch(function (e) { A.lastSfxError = 'resume-reject:' + (e && e.message || e); });
      } catch (e) { A.lastSfxError = 'resume-throw:' + (e && e.message || e); }
    }
    var fn = RECIPES[name] || RECIPES.ui;
    try { fn(ac.currentTime + 0.001); }
    catch (e) { A.lastSfxError = 'sfx:' + name + ':' + (e && e.message || e); return false; }
    /* running 상태에서 예외 없이 합성됐으면 오류 플래그를 내린다 */
    if (ac.state === 'running' && !A.synthErrorCount) A.lastSfxError = null;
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
      audioSessionType: A.audioSessionType,
      sfxMasterGain: A.sfxMaster ? Math.round(A.sfxMaster.gain.value * 1000) / 1000 : null,
      sfxMasterBoost: A.SFX_MASTER_GAIN,
      lastSfxError: A.lastSfxError, sfxWhileLocked: A.sfxWhileLocked, synthErrorCount: A.synthErrorCount,
      interruptedRecoveries: A.interruptedRecoveries, unlockTicks: A.unlockTicks, ctxState: A.ctxState,
      bgmDuck: Math.round(A.bgmDuck * 1000) / 1000,
      muted: A.muted, mutedStored: A.mutedStored,
      bgmVolume: Math.round(A.bgmVolume * 100) / 100, sfxVolume: Math.round(A.sfxVolume * 100) / 100, volStored: A.volStored,
      fade: { active: A.fadeActive, crossfadeSec: A.CROSSFADE_SEC },
      playing: playing, players: players,
      audioContext: A.ac ? { state: A.ac.state, sampleRate: A.ac.sampleRate } : null,
      sfx: { enabled: A.sfxEnabled, count: A.sfxCount, last: A.sfxLast, lastAt: A.sfxLastAt, counts: Object.assign({}, A.sfxCounts), log: A.sfxLog.slice(-20), names: Object.keys(RECIPES) },
      procedural: A.proceduralState(),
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
    A.applyAudioSession();
    loadVolumes();
    loadMuted();
    bindGesture();
    ensureContext();
    A.unlock();   /* 이미 running 이면 unlocked=true · suspended 면 다음 제스처에서 재시도 */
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
