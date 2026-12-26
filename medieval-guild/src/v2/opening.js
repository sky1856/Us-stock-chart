// src/v2/opening.js — 《꺼져가는 등불의 순례》 v2 첫 접속 흐름 보조 모듈
// ─────────────────────────────────────────────────────────────────────────────
// · 0단계 #trailer    : 50초 오프닝 트레일러 — 첫 접속(localStorage 플래그 미설정) 1회 자동 재생.
//                        Skip 상시 표시 · 무음 자동재생(+음소거 해제 버튼) · 재생이 막히면 [▶ 오프닝 재생] 폴백(검은 화면 멈춤 0).
//                        종료/Skip → 페이드로 노을 절벽 1단계(charselect group) 전환.
// · 1단계 우상단       : [🎬 오프닝 다시 보기] → 트레일러 재생 후 1단계 복귀 · [📢 공지] → 공지사항 모달.
// · 3단계 #ov-cabin   : 오두막 영화 프롤로그 씬 — "등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다." 서사만 보여주고
//                        [모험 시작] 버튼 없이 그대로 재생되면(7초) 자동 페이드아웃으로 ./act1.html?class&gender&name 으로 넘어간다.
//                        우상단 [건너뛰기 ›]를 누르면 즉시 페이드아웃 후 이동(100% 한글).
//                        (유품 수령 카드는 여기서 그리지 않는다 — act1.html 오두막 실내에서 상자를 직접 열어 받는다.)
// · #rotate-gate      : 모바일 세로((orientation: portrait) and (max-width: 760px))에서만 최상단 「가로로 돌려 주세요」 게이트.
//                        #app inert + 재생 중 트레일러 일시정지(소리 없는 차단). 가로·데스크톱에서는 표시 0.
// · #noticeModal      : 공지사항(아이폰 전체화면 실행 팁 + 가로 전용 안내) — ×/바깥 클릭/Esc 닫기 · [다시 보지 않기] localStorage.
// · 유품 이름·설명·공통 태그는 config.js FATHER_HEIRLOOMS · HEIRLOOM_TAG 단일 기준표를 그대로 쓴다.

const LS_TRAILER = 'darksalt.v2.openingTrailerSeen';
const LS_NOTICE = 'darksalt.v2.noticeDismissed';
const FADE_MS = 620;          // 트레일러 페이드 아웃(css .trailer.is-leaving .62s)
const CABIN_FADE_MS = 520;    // 프롤로그 자동 페이드아웃 후 이동
const CABIN_DURATION_MS = 7000; // 프롤로그 재생 시간 — 버튼 없이 스스로 차오른 뒤 자동으로 오두막으로 넘어간다
const AUTOPLAY_GRACE_MS = 2600; // 자동재생이 시작되지 않으면 재생 버튼 폴백 표시

const $ = (id) => document.getElementById(id);

function prefersReducedMotion() {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}
/** 다음 프레임에 등장 클래스를 붙인다 — 프레임이 늦으면 90ms 타임아웃으로 반드시 붙인다(검에 걸쳐 보이지 않는 경우 방지). */
function nextFrame(fn) {
  let done = false;
  const run = () => { if (done) return; done = true; try { fn(); } catch (e) { /* noop */ } };
  requestAnimationFrame(run);
  setTimeout(run, 90);
}
function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, val) { try { localStorage.setItem(key, val); return true; } catch (e) { return false; } }
function lsDel(key) { try { localStorage.removeItem(key); } catch (e) { /* noop */ } }

/** 이미 홈 화면 아이콘(standalone/fullscreen)으로 실행 중인가 — 이때는 전체화면 안내를 띄우지 않는다. */
export function isStandaloneMode() {
  try {
    if (typeof navigator !== 'undefined' && navigator.standalone === true) return true;
    if (typeof matchMedia === 'function') {
      if (matchMedia('(display-mode: standalone)').matches) return true;
      if (matchMedia('(display-mode: fullscreen)').matches) return true;
    }
  } catch (e) { /* noop */ }
  return false;
}

/**
 * initOpening(hooks) — game_shell.js 가 init() 에서 한 번 호출.
 * hooks: { onFirstTrailerDone({skipped}), onReplayDone({skipped}), onCabinGo(), onCabinSkip() }
 */
export function initOpening(hooks = {}) {
  const els = {
    app: $('app'),
    // 트레일러
    trailer: $('trailer'), video: $('trailerVideo'), skip: $('trailerSkip'), sound: $('trailerSound'),
    play: $('trailerPlay'), hint: $('trailerHint'), bar: $('trailerBar'),
    // 오두막 프롤로그 (영화 씬 — 카드·버튼 없음 · 자동 재생 후 페이드아웃)
    cabin: $('ov-cabin'), cabinSkip: $('cabinSkip'), cabinBar: $('cabinBar'),
    // 1단계 우상단
    replay: $('csReplay'), noticeBtn: $('csNoticeBtn'),
    // 공지 모달
    noticeModal: $('noticeModal'), noticeClose: $('noticeClose'), noticeOk: $('noticeOk'), noticeDismiss: $('noticeDismiss'),
    // 가로 전용 게이트
    gate: $('rotate-gate'), rgTip: $('rgTip'), rgTipClose: $('rgTipClose'),
  };

  /* ── 상태 ── */
  let trailerOpen = false, trailerMode = null, finishing = false, trailerErrored = false, autoplayBlocked = false;
  let graceTimer = 0, fadeTimer = 0, cabinTimer = 0, cabinBarTimer = 0, noticeTimer = 0;
  let cabinOpen = false, cabinFinishing = false, cabinStart = 0, cabinReason = null, noticeOpen = false, gateOn = false, wasPlayingBeforeGate = false;

  /* ════════════════════════ 0) 가로 전용 게이트 ════════════════════════ */
  const mqPortrait = (typeof matchMedia === 'function') ? matchMedia('(orientation: portrait) and (max-width: 760px)') : null;

  function syncGate() {
    const on = !!(mqPortrait && mqPortrait.matches);
    if (on === gateOn) return;
    gateOn = on;
    if (els.gate) els.gate.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (els.app) {
      // 게이트 표시 중에는 본편(#app)에 포커스·포인터·키 입력이 닿지 않는다(조작 차단).
      els.app.toggleAttribute('inert', on);
      if (on) els.app.setAttribute('aria-hidden', 'true'); else els.app.removeAttribute('aria-hidden');
    }
    document.documentElement.classList.toggle('portrait-gate', on);
    if (on) pauseForGate(); else resumeAfterGate();
  }
  function pauseForGate() {
    const v = els.video;
    if (!v) return;
    if (trailerOpen && !finishing && !v.paused) { wasPlayingBeforeGate = true; try { v.pause(); } catch (e) { /* noop */ } }
  }
  function resumeAfterGate() {
    const v = els.video;
    if (!v || !wasPlayingBeforeGate) return;
    wasPlayingBeforeGate = false;
    if (trailerOpen && !finishing) {
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => { autoplayBlocked = true; showPlayFallback(); });
    }
  }
  if (mqPortrait) {
    if (typeof mqPortrait.addEventListener === 'function') mqPortrait.addEventListener('change', syncGate);
    else if (typeof mqPortrait.addListener === 'function') mqPortrait.addListener(syncGate);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('orientationchange', () => setTimeout(syncGate, 60));
    window.addEventListener('resize', syncGate);
  }
  syncGate();

  /* ════════════════════════ 1) 공지사항 모달 ════════════════════════ */
  function applyNoticeVisibility() {
    const hidden = isStandaloneMode() || lsGet(LS_NOTICE) === '1';
    if (els.noticeBtn) els.noticeBtn.hidden = hidden;
    if (els.rgTip) els.rgTip.hidden = hidden;
  }
  function showNotice() {
    if (!els.noticeModal) return false;
    clearTimeout(noticeTimer);
    noticeOpen = true;
    els.noticeModal.hidden = false;
    nextFrame(() => { if (noticeOpen) els.noticeModal.classList.add('is-on'); });
    try { els.noticeClose?.focus({ preventScroll: true }); } catch (e) { /* noop */ }
    return true;
  }
  function hideNotice() {
    if (!noticeOpen || !els.noticeModal) return;
    noticeOpen = false;
    els.noticeModal.classList.remove('is-on');
    if (prefersReducedMotion()) { els.noticeModal.hidden = true; return; }
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { if (!noticeOpen) els.noticeModal.hidden = true; }, 260);
  }
  function dismissNotice() {
    lsSet(LS_NOTICE, '1');
    applyNoticeVisibility();
    hideNotice();
  }
  els.noticeBtn?.addEventListener('click', () => showNotice());
  els.noticeClose?.addEventListener('click', () => hideNotice());
  els.noticeOk?.addEventListener('click', () => hideNotice());
  els.noticeDismiss?.addEventListener('click', () => dismissNotice());
  els.noticeModal?.addEventListener('click', (e) => { if (e.target === els.noticeModal) hideNotice(); });
  els.rgTipClose?.addEventListener('click', () => { lsSet(LS_NOTICE, '1'); applyNoticeVisibility(); });
  applyNoticeVisibility();

  /* ════════════════════════ 2) 50초 오프닝 트레일러 ════════════════════════ */
  function setHint(text) { if (els.hint) els.hint.textContent = text || ''; }
  function showPlayFallback() {
    if (!els.play) return;
    els.play.classList.remove('hidden');
    setHint(trailerErrored ? '영상 로드 실패 — Skip으로 진행해 주세요' : '탭해서 오프닝을 재생하세요');
  }
  function hidePlayFallback() { if (els.play) els.play.classList.add('hidden'); }
  function syncSoundUi() {
    const v = els.video;
    if (!v || !els.sound) return;
    const playing = trailerOpen && !v.paused && !finishing;
    const started = playing || v.currentTime > 0.05;
    els.sound.classList.toggle('hidden', !started);
    const muted = !!v.muted;
    els.sound.textContent = muted ? '🔇 소리 켜기' : '🔊 소리 켜짐';
    els.sound.setAttribute('aria-pressed', muted ? 'false' : 'true');
    if (playing && !autoplayBlocked) {
      setHint(muted ? '무음 재생 중 · 소리를 켜려면 오른쪽 아래 버튼' : '');
    }
  }
  function resetTrailerUi() {
    trailerErrored = false; autoplayBlocked = false;
    hidePlayFallback();
    if (els.bar) els.bar.style.width = '0%';
    if (els.sound) { els.sound.classList.add('hidden'); els.sound.textContent = '🔇 소리 켜기'; els.sound.setAttribute('aria-pressed', 'false'); }
    setHint('');
  }
  function tryPlay(withSound) {
    const v = els.video;
    if (!v) return;
    if (gateOn) { wasPlayingBeforeGate = true; return; }   // 세로 게이트 중에는 소리·영상 재생 없음(가로로 돌리면 시작)
    v.muted = !withSound;
    let p;
    try { p = v.play(); } catch (e) { p = null; }
    if (p && typeof p.then === 'function') {
      p.then(() => { autoplayBlocked = false; hidePlayFallback(); syncSoundUi(); })
        .catch(() => {
          if (withSound) { tryPlay(false); return; }   // 소리 있는 자동재생 거부 → 무음 자동재생
          autoplayBlocked = true;
          showPlayFallback();
          syncSoundUi();
        });
    }
    syncSoundUi();
  }
  function showTrailer(mode = 'replay') {
    const v = els.video;
    if (!els.trailer || !v || trailerOpen) return false;
    trailerOpen = true; trailerMode = mode === 'first' ? 'first' : 'replay'; finishing = false;
    clearTimeout(graceTimer); clearTimeout(fadeTimer);
    resetTrailerUi();
    els.trailer.hidden = false;
    nextFrame(() => { if (trailerOpen && !finishing) els.trailer.classList.add('is-on'); });
    try { v.playsInline = true; if (v.preload !== 'auto') v.preload = 'auto'; v.playbackRate = 1; } catch (e) { /* noop */ }
    try { if (v.readyState > 0) v.currentTime = 0; else v.load?.(); } catch (e) { /* noop */ }
    tryPlay(false); // 시작은 무음 자동재생 → [🔇 소리 켜기] 로 해제(정책 안전)
    clearTimeout(graceTimer);
    graceTimer = setTimeout(() => {
      if (!trailerOpen || finishing || !els.video) return;
      if (gateOn) { wasPlayingBeforeGate = true; return; }
      const x = els.video;
      if (x.ended) return;
      if (x.paused && x.currentTime < 0.05) {
        autoplayBlocked = true;
        if (x.error || x.readyState === 0) trailerErrored = true;
        showPlayFallback();
      }
    }, AUTOPLAY_GRACE_MS);
    return true;
  }
  function finishTrailer(skipped = true) {
    if (!trailerOpen || finishing) return;
    finishing = true;
    clearTimeout(graceTimer); clearTimeout(fadeTimer);
    const v = els.video;
    try { v?.pause(); } catch (e) { /* noop */ }
    const mode = trailerMode;
    els.trailer?.classList.remove('is-on');
    els.trailer?.classList.add('is-leaving');
    // 자연스러운 크로스페이드 — 페이드 아웃이 시작되는 순간 다음 화면(노을 절벽 1단계 / 1단계 복귀)을 그 아래에 띄운다.
    if (mode === 'first') {
      markTrailerSeen();
      try { hooks.onFirstTrailerDone?.({ skipped: !!skipped }); } catch (e) { console.error('[v2] onFirstTrailerDone', e); }
    } else {
      try { hooks.onReplayDone?.({ skipped: !!skipped }); } catch (e) { console.error('[v2] onReplayDone', e); }
    }
    const reveal = () => {
      if (!els.trailer) return;
      els.trailer.hidden = true;
      els.trailer.classList.remove('is-leaving');
      trailerOpen = false; finishing = false; trailerMode = null;
      hidePlayFallback(); setHint('');
    };
    if (prefersReducedMotion()) reveal(); else fadeTimer = setTimeout(reveal, FADE_MS);
  }
  function markTrailerSeen() { lsSet(LS_TRAILER, '1'); }

  els.skip?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); finishTrailer(true); });
  els.play?.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    hidePlayFallback();
    tryPlay(true); // 사용자 탭 → 소리 켠 재생(막히면 무음 재생으로 폴백)
  });
  els.sound?.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const v = els.video;
    if (!v) return;
    if (v.muted) { v.muted = false; const p = v.play?.(); if (p && typeof p.catch === 'function') p.catch(() => { v.muted = true; syncSoundUi(); }); }
    else { v.muted = true; }
    syncSoundUi();
  });
  if (els.video) {
    els.video.addEventListener('ended', () => finishTrailer(false));
    els.video.addEventListener('error', () => { trailerErrored = true; if (trailerOpen && !finishing) { showPlayFallback(); syncSoundUi(); } });
    els.video.addEventListener('playing', () => { hidePlayFallback(); autoplayBlocked = false; syncSoundUi(); });
    els.video.addEventListener('timeupdate', () => {
      const v = els.video;
      if (els.bar) {
        const d = (v.duration && isFinite(v.duration)) ? v.duration : 50.4;
        els.bar.style.width = Math.max(0, Math.min(100, (v.currentTime / d) * 100)).toFixed(2) + '%';
      }
    });
    const srcEl = els.video.querySelector('source');
    srcEl?.addEventListener('error', () => { trailerErrored = true; if (trailerOpen && !finishing) { showPlayFallback(); syncSoundUi(); } });
  }
  els.replay?.addEventListener('click', () => { if (!trailerOpen) showTrailer('replay'); });

  /* ════════════════════════ 3) 오두막 영화 프롤로그 씬 ════════════════════════
   * 서사 2줄("등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다.")만 보여준다 — 가운데 [모험 시작] 버튼은 없다(박지훈 님 "모험시작이 필요하나").
   *  · 그대로 두면 CABIN_DURATION_MS(7초) 동안 하단 막대가 차오르고 자동 페이드아웃 → 오두막(act1.html).
   *  · 우상단 [건너뛰기 ›](또는 Esc) → 즉시 페이드아웃 → 오두막(act1.html).
   * Lv 1 유품 수령 카드·유품 설명창은 act1.html 오두막 실내(참나무 상자)에서 직접 받는다. */
  function openCabin({ classId = 'warrior', heroName = '' } = {}) {
    if (!els.cabin) return false;
    const id = ['warrior', 'mage', 'rogue', 'ranger'].includes(classId) ? classId : 'warrior';
    clearTimeout(cabinTimer); clearInterval(cabinBarTimer);
    els.cabin.dataset.class = id;
    els.cabin.dataset.heroName = String(heroName || '');
    cabinOpen = true; cabinFinishing = false; cabinReason = null; cabinStart = Date.now();
    els.cabin.hidden = false;
    els.cabin.classList.remove('is-leaving');
    els.cabin.style.pointerEvents = '';
    if (els.cabinBar) els.cabinBar.style.width = '0%';
    // 숨김 → 표시 시 CSS 등장 애니메이션(서사 2줄)이 처음부터 다시 흐른다.
    nextFrame(() => { if (cabinOpen) els.cabin.classList.add('is-on'); });
    const dur = prefersReducedMotion() ? 1400 : CABIN_DURATION_MS;
    clearInterval(cabinBarTimer);
    cabinBarTimer = setInterval(() => {
      if (!cabinOpen || !els.cabinBar) return;
      const k = Math.max(0, Math.min(1, (Date.now() - cabinStart) / dur));
      els.cabinBar.style.width = (k * 100).toFixed(1) + '%';
    }, 80);
    clearTimeout(cabinTimer);
    cabinTimer = setTimeout(() => { finishCabin('auto'); }, dur);
    return true;
  }
  /** 프롤로그 종료 — 자동 타이머 만료 · [건너뛰기 ›] · Esc · QA 훅. 페이드아웃 뒤 hooks.onCabinSkip({reason}) 로 오두막(act1.html) 이동 */
  function finishCabin(reason = 'skip') {
    if (!cabinOpen || cabinFinishing) return false;
    cabinFinishing = true; cabinReason = reason; cabinOpen = false;
    clearTimeout(cabinTimer); clearInterval(cabinBarTimer);
    if (els.cabinBar) els.cabinBar.style.width = '100%';
    if (els.cabin) {
      els.cabin.classList.remove('is-on');
      els.cabin.classList.add('is-leaving');
      els.cabin.style.pointerEvents = 'none';
    }
    const leave = () => {
      if (!els.cabin) return;
      els.cabin.hidden = true;
      els.cabin.classList.remove('is-leaving');
      cabinFinishing = false;
      try { hooks.onCabinSkip?.({ reason: cabinReason }); } catch (e) { console.error('[v2] onCabinSkip', e); }
    };
    if (prefersReducedMotion()) { leave(); return true; }
    clearTimeout(cabinTimer);
    cabinTimer = setTimeout(leave, CABIN_FADE_MS);
    return true;
  }
  function closeCabin(instant = false) {
    if (!els.cabin || !cabinOpen) return;
    cabinOpen = false; cabinFinishing = false;
    clearTimeout(cabinTimer); clearInterval(cabinBarTimer);
    els.cabin.classList.remove('is-on', 'is-leaving');
    if (instant || prefersReducedMotion()) { els.cabin.hidden = true; return; }
    cabinTimer = setTimeout(() => { if (!cabinOpen) els.cabin.hidden = true; }, CABIN_FADE_MS);
  }
  els.cabinSkip?.addEventListener('click', () => { if (cabinOpen) finishCabin('skip'); });

  /* ════════════════════════ 4) Esc — 트레일러/오두막/공지 닫기 ════════════════════════ */
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (noticeOpen) { hideNotice(); e.stopPropagation(); return; }
      if (trailerOpen) { finishTrailer(true); e.stopPropagation(); return; }
      if (cabinOpen) { finishCabin('escape'); e.stopPropagation(); }
    }, true);
  }

  return {
    // 상태
    get trailerSeen() { return lsGet(LS_TRAILER) === '1'; },
    get noticeDismissed() { return lsGet(LS_NOTICE) === '1'; },
    get trailerOpen() { return trailerOpen; },
    get trailerMode() { return trailerMode; },
    get cabinOpen() { return cabinOpen; },
    get cabinFinishing() { return cabinFinishing; },
    get cabinAutoMs() { return CABIN_DURATION_MS; },
    get noticeOpen() { return noticeOpen; },
    get gateOn() { return gateOn; },
    isStandalone: isStandaloneMode,
    // 액션
    showTrailer, finishTrailer, markTrailerSeen,
    openCabin, finishCabin, closeCabin,
    showNotice, hideNotice, dismissNotice, applyNoticeVisibility,
    syncGate,
    clearFlags() { lsDel(LS_TRAILER); lsDel(LS_NOTICE); applyNoticeVisibility(); },
    destroy() {
      clearTimeout(graceTimer); clearTimeout(fadeTimer); clearTimeout(cabinTimer); clearInterval(cabinBarTimer); clearTimeout(noticeTimer);
      try { els.video?.pause(); } catch (e) { /* noop */ }
      if (els.app) { els.app.removeAttribute('inert'); els.app.removeAttribute('aria-hidden'); }
    },
  };
}
