// charselect.js — 《다크 솔트》 첫 화면 v2: 4직업 선택 + ♂/♀ 성별 토글 + 고해상도 v2 일러스트(WebP 1024~1280px).
// 선택한 모험자 한 명을 화면 중앙에 크게 보여 주고(호흡·화로 림라이트·불씨), 직업 4종과 성별은 토글로 고른다.
// 기존 36초 자막 트레일러(Skip/다시보기) · 이름 입력 · [모험 시작] · [이어하기]/[새 캐릭터] · iOS Safari bindTap 터치 디바운스 계약 유지.
const CLASSES = [
  { id: 'warrior', name: '전사', role: '잿빛 기사', desc: '중갑과 대검 — 화염 휠윈드와 지옥불 강타로 전열을 쓸어 버린다.', icon: '⚔' },
  { id: 'mage', name: '마법사', role: '화염술사', desc: '파이어볼과 메테오 — 불길로 무리를 뭉개는 원거리 폭격수.', icon: '🔥' },
  { id: 'rogue', name: '암살자', role: '그림자', desc: '회전 독단검과 그림자 질주 — 약점을 찌르는 기습수.', icon: '🗡' },
  { id: 'ranger', name: '궁수', role: '바람의 사냥꾼', desc: '장궁 멀티샷 — 부채꼴 화살비로 멀리서 관통한다.', icon: '🏹' },
];
// v2 고해상도 일러스트(assets/charselect/hero-{cls}-{m|f}-v2.webp, 720×1280 / 864×1152)
const HERO_SRC = (cls, g) => `./assets/charselect/hero-${cls}-${g === 'F' ? 'f' : 'm'}-v2.webp`;
// 초기 화면에서 신규 일러스트가 실패했을 때 보여 줄 기존 2D sprite 대체 이미지
const HERO_FALLBACK_SRC = (cls, g) => `./assets/sprites/sprite-${cls}${g === 'F' ? '-f' : ''}.png`;
const HERO_TIMEOUT_MS = 400;
const TRAILER_KEY = 'ds:trailerSeen:v1';

let els = null;
let deps = null;
let raf = 0;
let t0 = 0;
let shown = false;
let frontImg = null;
let curHeroSrc = '';        // 실제로 표시가 확정된(load && naturalWidth>0) 이미지 src — 요청 src 와 분리
let heroToken = 0;
let heroReq = null;         // 가장 최근 요청 { token, src, pending, cleanup } — 지연 후에도 cleanup 유지
let heroFallbackReveal = null;
let heroFallbackOn = false;
let preloaded = false;
let autoTrailerTimer = 0;   // 첫 진입 자동 재생 대기 타이머(420ms) — TITLE 을 벗어나면 즉시 취소
let autoTrailerToken = 0;   // 가장 최신 init 만 자동 재생을 예약한다

function $(id) { return document.getElementById(id); }

/* ── v93 트레일러 모달 계약 — 열려 있는 동안 배경 선택/시작 액션을 차단한다 ──
 * 배경 inert 는 trailer_v93.js 가 모달 소유자로 걸고, 여기는 phase·modal 가드로 이중 방어한다.
 * (#702 2단계 선택 화면과 같은 공통 계약 — backgroundBlocked() 하나만 쓰면 된다.) */
function trailerModalOpen() { return !!(els && els.trailer && !els.trailer.hidden); }
function titlePhase() {
  try { const st = deps && typeof deps.getState === 'function' ? deps.getState() : null; return !!(st && st.phase === 'TITLE'); } catch (e) { return false; }
}
function inTrailer(el) { return !!(els && els.trailer && el && typeof els.trailer.contains === 'function' && els.trailer.contains(el)); }
function backgroundBlocked(el) {
  if (inTrailer(el)) return false;            // 모달 내부 컨트롤(Skip/소리)은 예외
  return trailerModalOpen() || !titlePhase();  // 트레일러 열림 중이거나 TITLE 이 아니면 배경 액션 불가
}
function cancelAutoTrailer() { if (autoTrailerTimer) { clearTimeout(autoTrailerTimer); autoTrailerTimer = 0; } }
function prefersReducedMotion() { try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

/* ── iOS Safari 터치 탭 핫픽스 — click + touchend 동시 바인딩(350ms 중복 실행 방지) ──
 * iOS Safari 는 스크롤/제스처 판정 중 버튼의 합성 click 을 먹어 버리는 경우가 있어,
 * touchend 를 직접 받아 같은 동작을 실행하고 뒤따르는 고스트 click 은 디바운스로 막는다. */
const TAP_DEBOUNCE_MS = 350;
const tapTimes = new WeakMap();
function tapNow() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
function tapDebounced(el, fn, e) {
  const now = tapNow();
  const last = tapTimes.get(el) || 0;
  if (now - last < TAP_DEBOUNCE_MS) return false;
  tapTimes.set(el, now);
  fn(e);
  return true;
}
/** 버튼 하나에 click + touchend(+터치 이동 취소 판정)를 함께 묶는다. */
function bindTap(el, fn) {
  if (!el) return;
  let sx = 0, sy = 0, moved = false;
  el.addEventListener('touchstart', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t) { sx = t.clientX; sy = t.clientY; }
    moved = false;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t && (Math.abs(t.clientX - sx) > 14 || Math.abs(t.clientY - sy) > 14)) moved = true;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (moved || (e.touches && e.touches.length)) return;
    if (backgroundBlocked(el)) return; // 트레일러 열림/비-TITLE 배경 입력 차단(이중 방어)
    if (e.cancelable) e.preventDefault(); // iOS 고스트 click 억제
    tapDebounced(el, fn, e);
  }, { passive: false });
  el.addEventListener('click', (e) => {
    if (backgroundBlocked(el)) return;
    tapDebounced(el, fn, e);
  });
}
/** 컨테이너 위임용 — 선택자에 맞는 자식마다 따로 디바운스한다. */
function bindDelegatedTap(container, selector, fn) {
  if (!container) return;
  let sx = 0, sy = 0, moved = false;
  const pick = (e) => (e.target && e.target.closest ? e.target.closest(selector) : null);
  container.addEventListener('touchstart', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t) { sx = t.clientX; sy = t.clientY; }
    moved = false;
  }, { passive: true });
  container.addEventListener('touchmove', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t && (Math.abs(t.clientX - sx) > 14 || Math.abs(t.clientY - sy) > 14)) moved = true;
  }, { passive: true });
  container.addEventListener('touchend', (e) => {
    if (moved || (e.touches && e.touches.length)) return;
    const b = pick(e);
    if (!b || !container.contains(b)) return;
    if (backgroundBlocked(b)) return; // 트레일러 열림/비-TITLE 배경 입력 차단(이중 방어)
    if (e.cancelable) e.preventDefault(); // iOS 고스트 click 억제
    tapDebounced(b, (ev) => fn(ev, b), e);
  }, { passive: false });
  container.addEventListener('click', (e) => {
    const b = pick(e);
    if (!b || !container.contains(b)) return;
    if (backgroundBlocked(b)) return;
    tapDebounced(b, (ev) => fn(ev, b), e);
  });
}

export function initCharSelect(d) {
  deps = d;
  const autoToken = ++autoTrailerToken;
  els = {
    root: $('charSelect'), canvas: $('csCanvas'), fx: $('csCanvasFx'), stage: $('csStage'), branch: $('csBranch'), select: $('csSelect'),
    classes: $('csClasses'), name: $('csHeroName'), desc: $('csHeroDesc'), input: $('csNameInput'), start: $('csStart'),
    cont: $('csContinue'), newc: $('csNew'), trailer: $('trailerModal'), video: $('trailerVideo'),
    skip: $('trailerSkip'), sound: $('trailerSound'), timer: $('trailerTimer'), rewatch: $('csTrailerBtn'),
    imgA: $('csHeroImgA'), imgB: $('csHeroImgB'), fallback: $('csHeroFallback'), badge: $('csHeroBadge'), gtag: $('csHeroGenderTag'),
    cbtns: [...document.querySelectorAll('#charSelect .cs-class')],
    gbtns: [...document.querySelectorAll('#charSelect .cs-gbtn')],
  };
  if (!els.root) return;
  frontImg = els.imgA;

  // 직업 4종 버튼 — 선택한 직업만 SET_HERO_CLASS 로 보낸다(성별은 별도 토글).
  bindDelegatedTap(els.classes, '.cs-class', (e, b) => {
    deps.dispatch({ type: 'SET_HERO_CLASS', value: b.dataset.class });
    deps.play?.('tap');
  });
  // 성별 토글 ♂ 남성 / ♀ 여성 — SET_HERO_GENDER dispatch 유지.
  els.gbtns.forEach((b) => bindTap(b, () => {
    deps.dispatch({ type: 'SET_HERO_GENDER', value: b.dataset.gender });
    deps.play?.('tap');
  }));

  els.input.addEventListener('input', () => {
    if (backgroundBlocked(els.input)) return;
    const v = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12);
    deps.dispatch({ type: 'SET_HERO_NAME', value: v || '아셀' });
  });
  els.input.addEventListener('keydown', (e) => {
    if (backgroundBlocked(els.input)) return;
    if (e.key === 'Enter') { e.preventDefault(); els.start.click(); }
  });
  bindTap(els.start, () => {
    const nm = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12) || '아셀';
    deps.dispatch({ type: 'SET_HERO_NAME', value: nm });
    deps.play?.('seal');
    deps.dispatch({ type: 'START_GAME' });
    deps.dispatch({ type: 'ENTER_DUNGEON', village: true });
  });
  bindTap(els.cont, () => continueGame());
  bindTap(els.newc, () => { deps.dispatch({ type: 'RESTART' }); deps.play?.('tap'); });

  // 트레일러 — v93 모듈(trailer_v93.js)이 미디어·소리·타이머·모달 계약을 소유한다.
  // 여기서는 #trailerModal.hidden · ds:trailerSeen:v1 · #csTrailerBtn 계약만 유지한다.
  // 구버전 더미 <video> 의 ended/error/loadeddata/timeupdate 레거시 바인딩은 v93 소유권과 충돌하므로 제거했다.
  bindTap(els.skip, () => hideTrailer());
  bindTap(els.sound, () => {
    if (window.__DS_TRAILER_V93 || !els.video) return; // v93 로드 시 소리 토글은 트레일러 모듈이 소유
    els.video.muted = !els.video.muted;
    els.video.volume = 0.9;
    els.sound.textContent = els.video.muted ? '🔇 소리 켜기' : '🔊 소리 끄기';
  });
  bindTap(els.rewatch, () => showTrailer());
  if (els.trailer) bindTap(els.trailer, (e) => { if (e.target === els.trailer) hideTrailer(); });

  deps.getState && document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && els.trailer && !els.trailer.hidden) hideTrailer();
  });

  // 상태 구독 — TITLE이 아니면 오버레이 숨김, 선택 변경 시 일러스트·강조 갱신
  if (typeof deps.subscribe === 'function') deps.subscribe(() => sync());
  sync();
  // 나머지 7종 일러스트는 트레일러가 뜨는 동안 미리 받아 직업/성별 전환이 즉시 이뤄지게 한다.
  setTimeout(preloadHeroes, 700);
  // 첫 진입이면 트레일러 자동 재생 — TITLE 을 벗어나면 취소되고, 콜백 직전 최신 phase/seen/token 을 다시 검증한다.
  let seen = false;
  try { seen = localStorage.getItem(TRAILER_KEY) === '1'; } catch (e) { seen = false; }
  if (!seen) {
    autoTrailerTimer = setTimeout(() => {
      autoTrailerTimer = 0;
      if (autoToken !== autoTrailerToken) return;                 // 이후 재초기화된 구 토큰
      if (!els || !els.trailer || !els.trailer.hidden) return;     // 이미 열렸다
      if (els.root && els.root.hidden) return;                     // 첫 화면이 닫힌 상태
      let seenNow = false;
      try { seenNow = localStorage.getItem(TRAILER_KEY) === '1'; } catch (e) { seenNow = false; }
      if (seenNow) return;                                         // 그 사이 한 번 봤다
      const st = deps && typeof deps.getState === 'function' ? deps.getState() : null;
      if (!st || st.phase !== 'TITLE') return;                     // GAME 등으로 전환됐으면 재오픈 금지
      showTrailer();
    }, 420);
  }
  return { sync, showTrailer, hideTrailer };
}

function preloadHeroes() {
  if (preloaded || typeof Image !== 'function') return;
  preloaded = true;
  for (const c of CLASSES) {
    for (const g of ['M', 'F']) {
      const src = HERO_SRC(c.id, g);
      if (src === curHeroSrc) continue;
      const im = new Image();
      im.decoding = 'async';
      im.src = src;
    }
  }
}

function dispatch() { return deps.getState(); }

function continueGame() {
  if (backgroundBlocked(els && els.cont)) return;
  const ok = deps.dispatch({ type: 'CONTINUE' });
  deps.play?.(ok ? 'portal' : 'tap');
}

function sync() {
  if (!els || !deps) return;
  const st = deps.getState();
  const isTitle = st && st.phase === 'TITLE';
  if (!isTitle) {
    cancelAutoTrailer(); // TITLE 을 벗어나면 대기 중 자동 재생 즉시 취소
    if (els.trailer && !els.trailer.hidden) hideTrailer(); // 열려 있던 트레일러/RAF/모달 계약 정리
    els.root.hidden = true;
    if (shown) { shown = false; stopLoop(); }
    return;
  }
  // TITLE 안의 상태 변경도 분기/선택 화면에 즉시 반영한다.
  const wasHidden = els.root.hidden;
  els.root.hidden = false;
  const hasSave = !!(st.flags && st.flags.savedExists);
  els.branch.hidden = !hasSave;
  els.select.hidden = hasSave;
  updateSelection(st);
  if (wasHidden || !shown) { shown = true; startLoop(); }
}

/* 선택한 고해상도 일러스트를 A/B 두 층으로 교차 페이드한다.
 * 요청 상태(token·loading)와 실제 표시 src(curHeroSrc)를 분리한다.
 *  - load 완료 && naturalWidth > 0 일 때만 화면을 교체하고 data-hero 를 기록한다.
 *  - error / 400ms 지연 시에는 기존 정상 이미지를 끄지 않는다.
 *  - 실패·지연으로 끝난 요청은 같은 선택을 다시 요청하면 재시도한다(curHeroSrc 는 성공 시에만 갱신).
 *  - 새 요청이 시작되면 이전 요청의 load/error 리스너와 타이머를 해제하고, token 으로 늦은 콜백을 무시한다. */
function cleanupHeroRequest() {
  if (heroReq && typeof heroReq.cleanup === 'function') {
    try { heroReq.cleanup(); } catch (e) { /* noop */ }
  }
  heroReq = null;
}

/* 대체 sprite 의 load 리스너와 표시 상태를 모두 해제한다. */
function clearHeroFallback() {
  if (heroFallbackReveal && els && els.fallback) els.fallback.removeEventListener('load', heroFallbackReveal);
  heroFallbackReveal = null;
  if (els && els.fallback) { els.fallback.classList.remove('is-on'); els.fallback.alt = ''; }
  heroFallbackOn = false;
  if (els && els.stage) els.stage.removeAttribute('data-hero-fallback');
}

/* 보여 줄 정상 이미지가 없을 때(초기 화면 실패·지연) 기존 sprite 로 대체 표시한다. */
function showHeroFallback(cls, g, altText, token) {
  const fb = els && els.fallback;
  if (!fb || token !== heroToken) return;
  const key = `${cls}:${g}`;
  if (heroFallbackOn && fb.classList.contains('is-on') && fb.dataset.heroFallback === key) return;
  const fsrc = HERO_FALLBACK_SRC(cls, g);
  if (heroFallbackReveal) { fb.removeEventListener('load', heroFallbackReveal); heroFallbackReveal = null; }
  const reveal = () => {
    if (token !== heroToken || heroFallbackReveal !== reveal) return;
    heroFallbackReveal = null;
    if (!(fb.naturalWidth > 0)) return;
    fb.alt = altText;
    fb.dataset.heroFallback = key;
    fb.classList.add('is-on');
    heroFallbackOn = true;
    if (els.stage) els.stage.setAttribute('data-hero-fallback', key);
  };
  heroFallbackReveal = reveal;
  fb.addEventListener('load', reveal, { once: true });
  fb.removeAttribute('src');
  fb.src = fsrc;
  if (fb.complete && fb.naturalWidth > 0) reveal();
}

function setHero(cls, g) {
  if (!els) return;
  const src = HERO_SRC(cls, g);
  const c = CLASSES.find((x) => x.id === cls) || CLASSES[0];
  const altText = `${c.name} ${g === 'F' ? '여성' : '남성'} 일러스트`;
  // 실제로 표시 중인 이미지와 같으면 유지 — 실패·지연으로 끝난 선택은 curHeroSrc != src 이므로 재시도된다.
  // 단, 다른 선택의 지연 요청이 남아 있으면 늦게 도착해 화면을 뒤집지 못하도록 정리한다:
  // pending 요청의 load/error 리스너·타이머 해제 + token 증가(늦은 콜백 무시) + 대체 sprite 리스너·상태 정리.
  if (src === curHeroSrc) {
    cleanupHeroRequest();
    heroToken++;
    clearHeroFallback();
    return;
  }
  // 같은 소스를 이미 불러오는 중이면 중복 요청하지 않는다(400ms 지연 후 pending=false 가 되면 재시도 허용).
  if (heroReq && heroReq.pending && heroReq.src === src) return;

  cleanupHeroRequest();               // 이전 요청의 load/error 리스너·타이머 해제
  const token = ++heroToken;          // 늦게 도착하는 이전 요청의 콜백은 token 불일치로 무시
  const next = frontImg === els.imgA ? els.imgB : els.imgA;
  const prev = frontImg;
  const req = { token, src, pending: true, cleanup: () => {} };
  let timer = 0;
  let settled = false;

  const detach = () => {
    if (next) { next.removeEventListener('load', onLoad); next.removeEventListener('error', onError); }
    if (timer) { clearTimeout(timer); timer = 0; }
  };
  function finish(ok) {
    if (settled) return;
    settled = true;
    detach();
    if (heroReq === req) heroReq = null;
    if (token !== heroToken || !next) return;
    if (!ok || !(next.naturalWidth > 0)) {
      // 실패·지연: 기존 정상 이미지(prev)는 그대로 둔다. 보여 줄 정상 이미지가 없을 때만 대체 sprite.
      if (!curHeroSrc) showHeroFallback(cls, g, altText, token);
      return;
    }
    clearHeroFallback();
    next.alt = altText;
    next.classList.add('is-on');
    if (prev && prev !== next) { prev.classList.remove('is-on'); prev.alt = ''; }
    frontImg = next;
    curHeroSrc = src;                 // 화면 표시가 확정된 시점에만 실제 표시 src 갱신
    if (els.stage) els.stage.setAttribute('data-hero', `${cls}:${g}`);
  }
  const onLoad = () => { if (token === heroToken) finish(true); };
  const onError = () => { if (token === heroToken) finish(false); };
  req.cleanup = detach;
  heroReq = req;

  // 같은 src 재시도(캐시된 실패 포함)에도 새로 요청되도록 src 를 비운 뒤 건다.
  next.removeAttribute('src');
  next.classList.remove('is-on');
  next.alt = '';
  next.addEventListener('load', onLoad, { once: true });
  next.addEventListener('error', onError, { once: true });
  next.src = src;
  // 400ms 안전망: 빈 화면으로 교체하지 않는다. 지연 요청은 loading 에서 빼 재시도를 허용하되,
  // 리스너는 남겨 느린 회선에서 도착하면 그때 정상 교체한다.
  timer = setTimeout(() => {
    timer = 0;
    if (token !== heroToken) return;
    req.pending = false;
    if (!curHeroSrc) showHeroFallback(cls, g, altText, token);
  }, HERO_TIMEOUT_MS);
  if (next.complete && next.naturalWidth > 0) finish(true);
}

function updateSelection(st) {
  const cls = (st.rpg && st.rpg.heroClass) || 'warrior';
  const g = (st.rpg && st.rpg.heroGender) || 'M';
  for (const b of els.cbtns) {
    const on = b.dataset.class === cls;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  }
  for (const b of els.gbtns) {
    const on = b.dataset.gender === g;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  }
  setHero(cls, g);
  const c = CLASSES.find((x) => x.id === cls) || CLASSES[0];
  if (els.name) els.name.textContent = `${c.icon} ${c.name} · ${g === 'F' ? '여성' : '남성'} — ${c.role}`;
  if (els.desc) els.desc.textContent = c.desc;
  if (els.badge) els.badge.textContent = `${c.icon} ${c.name}`;
  if (els.gtag) els.gtag.textContent = g === 'F' ? '♀ 여성' : '♂ 남성';
  if (els.input && document.activeElement !== els.input) els.input.value = (st.rpg && st.rpg.heroName) || '아셀';
}

function showTrailer() {
  if (!els || !els.trailer) return;
  if (!titlePhase()) return; // 첫 화면(TITLE)에서만 연다
  cancelAutoTrailer();
  if (!els.trailer.hidden) return;
  els.trailer.hidden = false;
  // v93 모듈이 있으면 즉시(동기) 모달 계약(배경 inert·포커스 이동·타임라인 시작)을 걸고,
  // 없으면 MutationObserver 경로로만 동작한다.
  try { document.dispatchEvent(new CustomEvent('ds:trailer-show')); } catch (e) { /* noop */ }
}
function hideTrailer() {
  if (!els || !els.trailer) return;
  cancelAutoTrailer();
  els.trailer.hidden = true;
  try { localStorage.setItem(TRAILER_KEY, '1'); } catch (e) { /* noop */ }
  // v93 모듈 teardown(RAF·오디오·배경 복원·포커스 복원)을 즉시 실행한다.
  try { document.dispatchEvent(new CustomEvent('ds:trailer-hide')); } catch (e) { /* noop */ }
}

/* ── 모닥불 캔버스 배경(고품질 다크 2D) + 앞층 불씨/화로 광휘 ── */
function startLoop() {
  if (raf) return;
  t0 = performance.now();
  if (prefersReducedMotion()) { draw(0); return; } // 모션 최소화 — 정적 한 프레임만
  const tick = (now) => { raf = requestAnimationFrame(tick); draw(now - t0); };
  raf = requestAnimationFrame(tick);
}
function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

function draw(ms) {
  const cv = els.canvas;
  if (!cv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth || window.innerWidth, h = cv.clientHeight || window.innerHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const c = cv.getContext('2d');
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const t = (ms || 0) / 1000;
  // 밤하늘
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#05070e'); sky.addColorStop(0.45, '#0b1220'); sky.addColorStop(0.72, '#1a1a24'); sky.addColorStop(1, '#0a0706');
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  // 별
  for (let i = 0; i < 70; i += 1) {
    const x = ((i * 7919) % 1000) / 1000 * w, y = ((i * 104729) % 400) / 1000 * h;
    c.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 0.7 + i));
    c.fillStyle = i % 5 ? '#c8d4f0' : '#ffe0b0';
    c.fillRect(x, y, i % 7 ? 1.4 : 2.2, i % 7 ? 1.4 : 2.2);
  }
  c.globalAlpha = 1;
  // 원경 고딕 성채 실루엣
  const hz = h * 0.66;
  c.fillStyle = '#070910';
  c.beginPath(); c.moveTo(0, h); c.lineTo(0, hz);
  for (let i = 0; i <= 14; i += 1) {
    const x = (i / 14) * w;
    const th = i % 3 === 0 ? 90 : i % 3 === 1 ? 48 : 24;
    c.lineTo(x, hz - th * 0.35); c.lineTo(x + w / 30, hz - th); c.lineTo(x + w / 15, hz - th * 0.4);
  }
  c.lineTo(w, h); c.closePath(); c.fill();
  // 창문 불빛
  for (let i = 0; i < 12; i += 1) {
    const x = w * (0.08 + i * 0.072), y = hz - 18 - (i % 3) * 10;
    c.fillStyle = `rgba(255,150,60,${0.45 + 0.3 * Math.sin(t * 2 + i)})`;
    c.fillRect(x, y, 4, 7);
  }
  // 지면
  const gr = c.createLinearGradient(0, hz, 0, h);
  gr.addColorStop(0, '#17110d'); gr.addColorStop(1, '#070504');
  c.fillStyle = gr; c.fillRect(0, hz, w, h - hz);
  // 모닥불(중앙 아래) — 잔불 + 불꽃 + 불씨 + 따뜻한 광원
  const fx = w * 0.5, fy = h * 0.86;
  const glow = c.createRadialGradient(fx, fy - 20, 10, fx, fy - 20, Math.min(w, h) * 0.62);
  glow.addColorStop(0, `rgba(255,150,60,${0.42 + 0.06 * Math.sin(t * 9)})`); glow.addColorStop(0.4, 'rgba(255,90,20,0.14)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = glow; c.fillRect(0, 0, w, h);
  // 장작
  c.strokeStyle = '#2a1a10'; c.lineWidth = Math.max(5, h * 0.012); c.lineCap = 'round';
  for (const [dx, dy] of [[-38, 8], [36, 9], [-12, 16]]) { c.beginPath(); c.moveTo(fx, fy + dy); c.lineTo(fx + dx * 1.6, fy + dy + 6); c.stroke(); }
  // 불꽃 5겹
  for (let k = 0; k < 5; k += 1) {
    const ph = t * (5.2 + k * 0.9) + k * 1.7;
    const hh = (h * 0.16) * (1 - k * 0.15) * (1 + 0.16 * Math.sin(ph));
    const ww = (h * 0.07) * (1 - k * 0.12);
    const x = fx + Math.sin(ph * 0.8) * 6;
    const grad = c.createRadialGradient(x, fy - hh * 0.35, 2, x, fy - hh * 0.3, Math.max(hh, ww * 2));
    grad.addColorStop(0, ['#fff4c8', '#ffd27a', '#ffa040', '#ff6a1a', '#c02a08'][k]);
    grad.addColorStop(0.55, ['rgba(255,200,90,0.85)', 'rgba(255,140,40,0.8)', 'rgba(255,90,20,0.7)', 'rgba(200,50,10,0.5)', 'rgba(140,20,0,0.3)'][k]);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(x, fy - hh);
    c.bezierCurveTo(x + ww, fy - hh * 0.35, x + ww * 0.9, fy + 8, x, fy + 12);
    c.bezierCurveTo(x - ww * 0.9, fy + 8, x - ww, fy - hh * 0.35, x, fy - hh);
    c.fill();
  }
  // 불씨 — 캐릭터 양옆으로도 흩날리게 넓게 퍼뜨린다
  const spread = Math.min(w * 0.42, 520);
  for (let i = 0; i < 26; i += 1) {
    const life = ((t * 0.4 + i * 0.137) % 1);
    const x = fx + Math.sin(i * 12.3 + t) * (18 + life * spread), y = fy - life * h * 0.42;
    c.fillStyle = `rgba(255,${140 + (i % 3) * 30},60,${(1 - life) * 0.85})`;
    c.beginPath(); c.arc(x, y, 1.4 + (i % 3) * 0.6, 0, Math.PI * 2); c.fill();
  }
  drawForeground(ms, w, h, dpr, t);
}

/* 앞층 — 캐릭터 위로 떠오르는 불씨와 화로 광휘의 미세한 깜빡임(2.5D 깊이감) */
function drawForeground(ms, w, h, dpr, t) {
  const fx = els.fx;
  if (!fx) return;
  if (fx.width !== Math.round(w * dpr) || fx.height !== Math.round(h * dpr)) { fx.width = Math.round(w * dpr); fx.height = Math.round(h * dpr); }
  const c = fx.getContext('2d');
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  const flick = 0.5 + 0.5 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1.2);
  const cx = w * 0.5, cy = h * 1.02;
  const glow = c.createRadialGradient(cx, cy, 10, cx, cy, Math.min(w * 0.62, h * 0.98));
  glow.addColorStop(0, `rgba(255,150,64,${0.15 + 0.08 * flick})`);
  glow.addColorStop(0.45, `rgba(255,106,30,${0.05 + 0.03 * flick})`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = glow; c.fillRect(0, 0, w, h);
  const span = Math.min(w * 0.88, 1120);
  for (let i = 0; i < 34; i += 1) {
    const life = ((t * (0.11 + (i % 5) * 0.012) + i * 0.137) % 1);
    const seed = ((i * 2654435761) % 1000) / 1000 - 0.5;
    const sway = Math.sin(i * 12.3 + t * 0.9) * (10 + life * 42);
    const x = cx + seed * span * (0.35 + life * 0.65) + sway;
    const y = cy - life * h * 0.94;
    const a = Math.max(0, (1 - life) * 0.55 * (0.6 + 0.4 * Math.sin(t * 5 + i)));
    c.fillStyle = `rgba(255,${150 + (i % 3) * 28},${70 + (i % 4) * 20},${a})`;
    c.beginPath(); c.arc(x, y, 0.9 + (i % 4) * 0.45, 0, Math.PI * 2); c.fill();
  }
  c.globalCompositeOperation = 'source-over';
}
