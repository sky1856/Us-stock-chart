// charselect.js — 《다크 솔트》 첫 화면 2단계.
//  1단계(진입): 🌅 노을 절벽 UE5 4직업 단체 키아트 + 실시간 2.5D(지팡이 불꽃·불씨 입자·구름 안개·호흡) + 캐릭터 4명 투명 히트박스.
//  2단계(상세): 선택한 모험자 한 명을 중앙 대형 아치에 크게 보여 주고(호흡·화로 림라이트·불씨), 직업 4종과 ♂/♀ 성별은 토글로 고른다.
// 기존 36초 자막 트레일러(Skip/다시보기) · 이름 입력 · [모험 시작] · [이어하기]/[새 캐릭터] · iOS Safari bindTap 터치 디바운스 · setHero 안전 계약 유지.
const CLASSES = [
  { id: 'warrior', name: '전사', role: '잿빛 기사', desc: '중갑과 대검 — 화염 휠윈드와 지옥불 강타로 전열을 쓸어 버린다.', icon: '⚔' },
  { id: 'mage', name: '마법사', role: '화염술사', desc: '파이어볼과 메테오 — 불길로 무리를 뭉개는 원거리 폭격수.', icon: '🔥' },
  { id: 'rogue', name: '암살자', role: '그림자', desc: '회전 독단검과 그림자 질주 — 약점을 찌르는 기습수.', icon: '🗡' },
  { id: 'ranger', name: '궁수', role: '바람의 사냥꾼', desc: '장궁 멀티샷 — 부채꼴 화살비로 멀리서 관통한다.', icon: '🏹' },
];
// 2단계 상세 일러스트(assets/charselect/hero-{cls}-{m|f}-<태그>.webp, 720×1280)
// '노을 절벽 경갑 UE5 8종' — 1단계 키아트와 같은 노을 절벽·색온도로 통일된 최신 8종을 쓴다.
// 경로 규칙은 하나(HERO_ART_TAG)로만 정해 두었으니 이후 아트가 바뀌면 같은 이름 규칙으로 8종을 교체하면 된다.
const HERO_ART_TAG = 'v3-sunset';
const HERO_SRC = (cls, g) => `./assets/charselect/hero-${cls}-${g === 'F' ? 'f' : 'm'}-${HERO_ART_TAG}.webp`;
// 초기 화면에서 신규 일러스트가 실패했을 때 보여 줄 기존 2D sprite 대체 이미지
const HERO_FALLBACK_SRC = (cls, g) => `./assets/sprites/sprite-${cls}${g === 'F' ? '-f' : ''}.png`;
const HERO_TIMEOUT_MS = 400;
const TRAILER_KEY = 'ds:trailerSeen:v1';
// 1단계 단체 키아트 프레임(assets/ui/charselect-group-sunset-v3.webp, 1344×756 = 16:9). 히트박스·불꽃·안개·입자는 모두 이 프레임 기준 % 좌표.
const GROUP_ART_W = 1344, GROUP_ART_H = 756;
// 4직업 투명 클릭/터치 히트박스(%) — 키아트 속 캐릭터를 정확히 덮고 서로 겹치지 않는다.
//  warrior: 망토 끝 4.0% ~ 오른팔 30.5%, 머리 11.5% ~ 발끝 96.0%
//  mage   : 왼소매 30.5% ~ 오른손 49.3%, 지팡이 불꽃 7.5% ~ 발끝 96.0%
//  rogue  : 왼 단검 49.3% ~ 오른 단검 68.5%, 머리 17.0% ~ 발끝 96.0%
//  ranger : 왼팔 69.0% ~ 활 끝 95.5%, 후드 12.0% ~ 발끝 96.5% (ranger 오른쪽 95.5~100% 는 빈 바위)
const GROUP_HOTS = {
  warrior: { l: 4.0, t: 11.5, w: 26.5, h: 84.5 },
  mage: { l: 30.5, t: 7.5, w: 18.8, h: 88.5 },
  rogue: { l: 49.3, t: 17.0, w: 19.2, h: 79.0 },
  ranger: { l: 69.0, t: 12.0, w: 26.5, h: 84.5 },
};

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
let viewStage = 'group';     // 1단계 'group'(4직업 단체 첫 화면) · 2단계 'detail'(상세 설정)
let gRaf = 0;                // 1단계 입자 루프
let gT0 = 0;
let gParts = null;
let gSprites = null;
let gW = 0, gH = 0, gDpr = 1;
let gRO = null;

function $(id) { return document.getElementById(id); }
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
    if (e.cancelable) e.preventDefault(); // iOS 고스트 click 억제
    tapDebounced(el, fn, e);
  }, { passive: false });
  el.addEventListener('click', (e) => { tapDebounced(el, fn, e); });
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
    if (e.cancelable) e.preventDefault(); // iOS 고스트 click 억제
    tapDebounced(b, (ev) => fn(ev, b), e);
  }, { passive: false });
  container.addEventListener('click', (e) => {
    const b = pick(e);
    if (!b || !container.contains(b)) return;
    tapDebounced(b, (ev) => fn(ev, b), e);
  });
}

export function initCharSelect(d) {
  deps = d;
  els = {
    root: $('charSelect'), canvas: $('csCanvas'), fx: $('csCanvasFx'), stage: $('csStage'), branch: $('csBranch'), select: $('csSelect'),
    group: $('csGroup'), groupArt: $('csGroupArt'), groupImg: $('csGroupImg'), groupFx: $('csGroupFx'), back: $('csBackGroup'),
    classes: $('csClasses'), name: $('csHeroName'), desc: $('csHeroDesc'), input: $('csNameInput'), start: $('csStart'),
    cont: $('csContinue'), newc: $('csNew'), trailer: $('trailerModal'), video: $('trailerVideo'),
    skip: $('trailerSkip'), sound: $('trailerSound'), timer: $('trailerTimer'), rewatch: $('csTrailerBtn'),
    imgA: $('csHeroImgA'), imgB: $('csHeroImgB'), fallback: $('csHeroFallback'), badge: $('csHeroBadge'), gtag: $('csHeroGenderTag'),
    cbtns: [...document.querySelectorAll('#charSelect .cs-class')],
    gbtns: [...document.querySelectorAll('#charSelect .cs-gbtn')],
    hots: [...document.querySelectorAll('#charSelect .cs-g-hot')],
  };
  if (!els.root) return;
  frontImg = els.imgA;
  // 1단계 단체 화면 — 히트박스 좌표 적용 · 현재 단계(1/2)를 DOM 상태(data-stage)와 맞춘다.
  applyHotBoxes();
  viewStage = els.root.getAttribute('data-stage') === 'detail' ? 'detail' : 'group';
  applyStageDom();
  // 1단계 키아트가 실패해도 4직업 버튼 이름(배지)을 항상 보이게 — 투명 히트박스만 남지 않도록 표시
  if (els.groupImg) {
    els.groupImg.addEventListener('error', markGroupImageError);
    try { if (els.groupImg.getAttribute('src') && els.groupImg.complete && els.groupImg.naturalWidth === 0) markGroupImageError(); } catch (e) { /* noop */ }
  }
  // 1단계: 캐릭터 4명 히트박스 탭 → 그 직업으로 2단계 상세 진입. 헤더 [← 전체 보기] → 1단계 복귀.
  els.hots.forEach((b) => bindTap(b, () => { if (canUseGroup()) enterDetail(b.dataset.class); }));
  bindTap(els.back, () => { if (canUseDetail()) exitDetail(); });
  if (typeof ResizeObserver === 'function') {
    try { gRO = new ResizeObserver(() => { if (viewStage === 'group') layoutGroup(); }); gRO.observe(els.root); } catch (e) { gRO = null; }
  }
  // 회전 등으로 safe-area 인셋이 바뀌면(env 값 변경) resize 가 함께 온다 — 16:9 프레임을 다시 맞춘다.
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', () => { if (viewStage === 'group') layoutGroup(); });
  }

  // 직업 4종 버튼 — 선택한 직업만 SET_HERO_CLASS 로 보낸다(성별은 별도 토글).
  // 핸들러 초입 가드: TITLE 이 아니거나 저장 분기·트레일러 모달·다른 단계면 main.js 로 디스패치하지 않는다.
  bindDelegatedTap(els.classes, '.cs-class', (e, b) => {
    if (!canUseDetail()) return;
    deps.dispatch({ type: 'SET_HERO_CLASS', value: b.dataset.class });
    deps.play?.('tap');
  });
  // 성별 토글 ♂ 남성 / ♀ 여성 — SET_HERO_GENDER dispatch 유지.
  els.gbtns.forEach((b) => bindTap(b, () => {
    if (!canUseDetail()) return;
    deps.dispatch({ type: 'SET_HERO_GENDER', value: b.dataset.gender });
    deps.play?.('tap');
  }));

  els.input.addEventListener('input', () => {
    if (!canUseDetail()) return;
    const v = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12);
    deps.dispatch({ type: 'SET_HERO_NAME', value: v || '아셀' });
  });
  els.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (!canUseDetail()) return;
    e.preventDefault();
    els.start.click();
  });
  bindTap(els.start, () => {
    if (!canUseDetail()) return;
    const nm = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12) || '아셀';
    deps.dispatch({ type: 'SET_HERO_NAME', value: nm });
    deps.play?.('seal');
    deps.dispatch({ type: 'START_GAME' });
    deps.dispatch({ type: 'ENTER_DUNGEON', village: true });
  });
  bindTap(els.cont, () => { if (canUseBranch()) continueGame(); });
  bindTap(els.newc, () => {
    if (!canUseBranch()) return;
    deps.dispatch({ type: 'RESTART' });
    setStage('group');
    deps.play?.('tap');
  });

  // 트레일러
  bindTap(els.skip, () => hideTrailer());
  els.video.addEventListener('ended', () => hideTrailer());
  els.video.addEventListener('error', () => hideTrailer());
  els.video.addEventListener('timeupdate', () => {
    const cur = Math.floor(els.video.currentTime || 0);
    const dur = Math.floor(els.video.duration || 36);
    if (els.timer) els.timer.textContent = `${Math.floor(cur / 60)}:${String(cur % 60).padStart(2, '0')} / ${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}`;
  });
  els.video.addEventListener('loadeddata', () => { els.video.play?.().catch(() => {}); });
  bindTap(els.sound, () => {
    els.video.muted = !els.video.muted;
    els.video.volume = 0.9;
    els.sound.textContent = els.video.muted ? '🔇 소리 켜기' : '🔊 소리 끄기';
  });
  bindTap(els.rewatch, () => {
    if (!els.root || els.root.hidden) return;
    const st = deps.getState ? deps.getState() : null;
    if (!st || st.phase !== 'TITLE') return;
    if (els.trailer && !els.trailer.hidden) return; // 이미 열려 있음
    showTrailer();
  });
  if (els.trailer) bindTap(els.trailer, (e) => { if (e.target === els.trailer) hideTrailer(); });

  if (deps.getState) document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!els || !els.root || els.root.hidden) return;
    if (els.trailer && !els.trailer.hidden) { hideTrailer(); return; }
    if (!canUseDetail()) return; // 저장 분기·다른 단계에서는 Esc 무시
    exitDetail(); // 2단계에서 Esc → 1단계 복귀
  });

  // 상태 구독 — TITLE이 아니면 오버레이 숨김, 선택 변경 시 일러스트·강조 갱신
  if (typeof deps.subscribe === 'function') deps.subscribe(() => sync());
  sync();
  // 나머지 7종 일러스트는 트레일러가 뜨는 동안 미리 받아 직업/성별 전환이 즉시 이뤄지게 한다.
  setTimeout(preloadHeroes, 700);
  // 첫 진입이면 트레일러 자동 재생
  let seen = false;
  try { seen = localStorage.getItem(TRAILER_KEY) === '1'; } catch (e) { seen = false; }
  if (!seen) setTimeout(() => showTrailer(), 420);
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
  const ok = deps.dispatch({ type: 'CONTINUE' });
  deps.play?.(ok ? 'portal' : 'tap');
}

function sync() {
  if (!els || !deps) return;
  const st = deps.getState();
  const isTitle = st && st.phase === 'TITLE';
  if (!isTitle) {
    els.root.hidden = true;
    applyStageDom();
    if (shown) { shown = false; stopLoop(); stopGroupFx(); }
    return;
  }
  // TITLE 안의 상태 변경도 분기/선택 화면에 즉시 반영한다.
  const wasHidden = els.root.hidden;
  els.root.hidden = false;
  const hasSave = !!(st.flags && st.flags.savedExists);
  els.branch.hidden = !hasSave;
  els.select.hidden = hasSave;
  // 첫 진입(오버레이가 막 열릴 때)은 항상 1단계 단체 화면부터 — 저장 분기([이어하기]/[새 캐릭터])는 그 위에 뜬다.
  if (wasHidden) viewStage = 'group';
  applyStageDom(); // 저장 분기·트레일러 모달·단계 상태까지 inert/aria-hidden 에 한 번에 반영
  updateSelection(st);
  if (wasHidden || !shown) { shown = true; startLoop(); layoutGroup(); startGroupFx(); }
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
  for (const b of els.hots || []) {
    const on = b.dataset.class === cls;
    b.classList.toggle('is-on', on);
    if (on) b.setAttribute('data-selected', 'true'); else b.removeAttribute('data-selected');
  }
  const c = CLASSES.find((x) => x.id === cls) || CLASSES[0];
  if (els.name) els.name.textContent = `${c.icon} ${c.name} · ${g === 'F' ? '여성' : '남성'} — ${c.role}`;
  if (els.desc) els.desc.textContent = c.desc;
  if (els.badge) els.badge.textContent = `${c.icon} ${c.name}`;
  if (els.gtag) els.gtag.textContent = g === 'F' ? '♀ 여성' : '♂ 남성';
  if (els.input && document.activeElement !== els.input) els.input.value = (st.rpg && st.rpg.heroName) || '아셀';
}

function showTrailer() {
  if (!els || !els.trailer) return;
  if (!els.root || els.root.hidden) return;
  const st = deps && deps.getState ? deps.getState() : null;
  if (!st || st.phase !== 'TITLE') return;
  if (!els.trailer.hidden) return; // 이미 열려 있음
  els.trailer.hidden = false;
  applyStageDom(); // 모달 표시 중 — 그룹·상세 컨테이너 inert/aria-hidden
  try { els.video.currentTime = 0; } catch (e) { /* noop */ }
  els.video.muted = true;
  if (els.sound) els.sound.textContent = '🔇 소리 켜기';
  els.video.play?.().catch(() => {});
}
function hideTrailer() {
  if (!els || !els.trailer) return;
  els.trailer.hidden = true;
  applyStageDom(); // 모달 닫힘 — 현재 단계(viewStage)에 맞는 컨테이너만 활성화
  try { els.video.pause?.(); } catch (e) { /* noop */ }
  try { localStorage.setItem(TRAILER_KEY, '1'); } catch (e) { /* noop */ }
}

/* ── 모닥불 캔버스 배경(고품질 다크 2D) + 앞층 불씨/화로 광휘 ── */
function startLoop() {
  if (raf) return;
  t0 = performance.now();
  if (prefersReducedMotion()) { if (viewStage === 'detail') draw(0); return; } // 모션 최소화 — 정적 한 프레임만
  const tick = (now) => { raf = requestAnimationFrame(tick); if (viewStage === 'detail') draw(now - t0); };
  raf = requestAnimationFrame(tick);
}
function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

/* ── 1·2단계 전환 — 1단계(4직업 단체) ↔ 2단계(상세 설정). 전환 자체는 CSS 페이드/슬라이드가 그린다 ── */
function applyHotBoxes() {
  for (const b of els.hots || []) {
    const box = GROUP_HOTS[b.dataset.class];
    if (!box) continue;
    b.style.setProperty('--l', box.l + '%');
    b.style.setProperty('--t', box.t + '%');
    b.style.setProperty('--w', box.w + '%');
    b.style.setProperty('--h', box.h + '%');
  }
}

function trailerOpen() { return !!(els && els.trailer && !els.trailer.hidden); }
function savedBranchShown() {
  const st = deps && deps.getState ? deps.getState() : null;
  return !!(st && st.phase === 'TITLE' && st.flags && st.flags.savedExists);
}
/* TITLE 오버레이가 실제로 조작 가능한 상태인지 — phase·저장 분기·트레일러 모달·숨김 여부를 모두 확인한다. */
function titleInteractive(stage) {
  if (!els || !els.root || els.root.hidden) return false;
  const st = deps && deps.getState ? deps.getState() : null;
  if (!st || st.phase !== 'TITLE') return false;
  if (st.flags && st.flags.savedExists) return false;
  if (trailerOpen()) return false;
  if (stage && viewStage !== stage) return false;
  return true;
}
function canUseGroup() { return titleInteractive('group'); }
function canUseDetail() { return titleInteractive('detail'); }
function canUseBranch() {
  if (!els || !els.root || els.root.hidden) return false;
  const st = deps && deps.getState ? deps.getState() : null;
  if (!st || st.phase !== 'TITLE') return false;
  if (!(st.flags && st.flags.savedExists)) return false;
  if (trailerOpen()) return false;
  return true;
}
/* 1단계 키아트 로드 실패 — 투명 히트박스만 남으므로 직업 이름 배지를 상시 표시해 선택 가능하게 한다. */
function markGroupImageError() {
  if (!els || !els.group) return;
  els.group.classList.add('is-img-error');
  els.group.setAttribute('data-img-error', '1');
}

/* data-stage · [← 전체 보기] · 보조기술(inert/aria-hidden)을 현재 단계·저장 분기·트레일러 모달 상태와 한 번에 맞춘다.
 *  - 저장 분기([이어하기]/[새 캐릭터])가 떠 있거나 트레일러 모달이 열려 있으면 그룹(1단계)·상세(2단계) 모두
 *    inert + aria-hidden=true 로 막는다(포인터·키보드·보조기술 경로에서 숨은 버튼이 동작하지 않게).
 *  - 분기/모달이 닫히면 현재 단계(viewStage)에 맞는 컨테이너만 활성화한다. */
function applyStageDom() {
  if (!els || !els.root) return;
  const detail = viewStage === 'detail';
  const blocked = savedBranchShown() || trailerOpen();
  const hidden = !!els.root.hidden;
  els.root.setAttribute('data-stage', detail ? 'detail' : 'group');
  if (els.back) els.back.hidden = !detail || blocked || hidden;
  if (els.group) {
    const off = hidden || blocked || detail;
    els.group.setAttribute('aria-hidden', off ? 'true' : 'false');
    els.group.toggleAttribute('inert', off);
  }
  if (els.select) {
    const off = hidden || blocked || !detail;
    els.select.setAttribute('aria-hidden', off ? 'true' : 'false');
    els.select.toggleAttribute('inert', off);
  }
  if (els.branch) {
    const off = hidden || trailerOpen() || !savedBranchShown();
    els.branch.setAttribute('aria-hidden', off ? 'true' : 'false');
    els.branch.toggleAttribute('inert', off);
  }
}

/* 1단계 → 2단계: 선택한 직업을 SET_HERO_CLASS 로 보내고(기존 계약 그대로) 상세 화면을 연다. */
function enterDetail(cls) {
  if (!els || !els.root || !canUseGroup()) return;
  if (!CLASSES.some((c) => c.id === cls)) return;
  deps.dispatch({ type: 'SET_HERO_CLASS', value: cls });
  deps.play?.('tap');
  setStage('detail');
  try { if (els.back) els.back.focus({ preventScroll: true }); } catch (e) { /* noop */ }
}

/* 2단계 → 1단계: 헤더 [← 전체 보기] / Esc. 마지막으로 보던 직업 히트박스로 초점을 돌려준다. */
function exitDetail() {
  if (!els || viewStage !== 'detail' || !canUseDetail()) return;
  setStage('group');
  deps.play?.('tap');
  const st = deps.getState ? deps.getState() : null;
  const cls = (st && st.rpg && st.rpg.heroClass) || 'warrior';
  const hot = (els.hots || []).find((b) => b.dataset.class === cls) || (els.hots || [])[0];
  if (hot) { try { hot.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
}

function setStage(next) {
  if (!els || (next !== 'group' && next !== 'detail')) return;
  const changed = viewStage !== next;
  viewStage = next;
  applyStageDom();
  if (!changed) return;
  if (next === 'detail') {
    stopGroupFx();
    layoutGroup();
    if (prefersReducedMotion()) draw(0); // 모션 최소화: 2단계 모닥불 배경 정적 한 프레임
  } else {
    layoutGroup();
    startGroupFx();
  }
}

/* 지금 걸린 safe-area 인셋(px)을 CSS env() 프로브로 읽는다 — 노치·다이나믹 아일랜드·홈 인디케이터. */
function readSafeInsets() {
  const out = { top: 0, right: 0, bottom: 0, left: 0 };
  if (!els || !els.root || typeof document === 'undefined' || typeof getComputedStyle !== 'function') return out;
  try {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
    els.root.appendChild(probe);
    const cs = getComputedStyle(probe);
    out.top = parseFloat(cs.paddingTop) || 0;
    out.right = parseFloat(cs.paddingRight) || 0;
    out.bottom = parseFloat(cs.paddingBottom) || 0;
    out.left = parseFloat(cs.paddingLeft) || 0;
    probe.remove();
  } catch (e) { /* noop */ }
  return out;
}

/* 16:9 키아트를 safe-area 안쪽에 fit(contain) 시켜 가운데 정렬 — 프레임 픽셀 크기에 맞춰 % 좌표(히트박스·불꽃·안개·입자)가
 * 이미지와 정확히 겹치고, 히트박스가 노치·홈 인디케이터(safe-area) 밖으로 나가지 않는다. */
function layoutGroup() {
  if (!els || !els.groupArt || !els.root) return;
  const vw = els.root.clientWidth || 0, vh = els.root.clientHeight || 0;
  if (!vw || !vh) return;
  const ins = readSafeInsets();
  const safeW = Math.max(0, vw - ins.left - ins.right);
  const safeH = Math.max(0, vh - ins.top - ins.bottom);
  const ar = GROUP_ART_W / GROUP_ART_H;
  let w = safeW, h = safeW / ar;
  if (h > safeH) { h = safeH; w = safeH * ar; }
  w = Math.round(w); h = Math.round(h);
  const art = els.groupArt;
  art.style.width = w + 'px';
  art.style.height = h + 'px';
  art.style.left = Math.round(ins.left + (safeW - w) / 2) + 'px';
  art.style.top = Math.round(ins.top + (safeH - h) / 2) + 'px';
  sizeGroupFx(w, h);
}

/* ── 1단계 2.5D 입자(앞층 불씨·황금 먼지) — 해시 시드(난수 모듈 없음) · GPU 가속 Canvas · 60fps 루프 ── */
function groupPartCount(w, h) { return (w * h > 560000) ? 46 : 24; }
function hash01(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function seedGroupParts() {
  const n = groupPartCount(gW, gH);
  gParts = [];
  for (let i = 0; i < n; i += 1) {
    const kind = i % 7 === 0 ? 2 : (i % 3 === 0 ? 1 : 0); // 0 금빛 불티 · 1 주황 불씨 · 2 큰 보케 먼지
    gParts.push({
      x: hash01(i * 3 + 1), y: hash01(i * 3 + 2), z: 0.45 + hash01(i * 3 + 3) * 0.75,
      vx: 0.010 + hash01(i + 17) * 0.020, vy: 0.014 + hash01(i + 31) * 0.030,
      sw: 0.010 + hash01(i + 43) * 0.016, ph: hash01(i + 59) * Math.PI * 2, sp: 0.5 + hash01(i + 71) * 1.2,
      tw: hash01(i + 83) * 6.28, kind,
    });
  }
}
function buildGroupSprites() {
  const mk = (r, gr, b) => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const x = c.getContext && c.getContext('2d');
    if (!x) return null;
    const rg = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, `rgba(${r},${gr},${b},1)`); rg.addColorStop(0.35, `rgba(${r},${gr},${b},.55)`); rg.addColorStop(1, `rgba(${r},${gr},${b},0)`);
    x.fillStyle = rg; x.fillRect(0, 0, 64, 64);
    return c;
  };
  gSprites = [mk(255, 216, 134), mk(255, 162, 74), mk(255, 116, 44)];
}
function sizeGroupFx(w, h) {
  const cv = els && els.groupFx;
  if (!cv || !w || !h || !cv.getContext) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  gW = w; gH = h; gDpr = dpr;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  if (!gParts || gParts.length !== groupPartCount(w, h)) seedGroupParts();
}
function startGroupFx() {
  if (!els || !els.groupFx || viewStage !== 'group') return;
  sizeGroupFx(els.groupArt && els.groupArt.clientWidth, els.groupArt && els.groupArt.clientHeight);
  if (!gParts) seedGroupParts();
  if (gRaf) return;
  if (prefersReducedMotion()) { drawGroupFx(0); return; } // 모션 최소화 — 정적 한 프레임
  gT0 = performance.now();
  const tick = (now) => { gRaf = requestAnimationFrame(tick); drawGroupFx(now - gT0); };
  gRaf = requestAnimationFrame(tick);
}
function stopGroupFx() { if (gRaf) cancelAnimationFrame(gRaf); gRaf = 0; }
function drawGroupFx(ms) {
  if (!els || !els.groupFx) return;
  const cv = els.groupFx;
  const c = cv.getContext && cv.getContext('2d');
  if (!c || !gW || !gH) return;
  c.setTransform(gDpr, 0, 0, gDpr, 0, 0);
  c.clearRect(0, 0, gW, gH);
  if (!gParts) seedGroupParts();
  if (!gSprites) buildGroupSprites();
  const t = (ms || 0) / 1000;
  const k = Math.max(0.55, gH / GROUP_ART_H);
  c.globalCompositeOperation = 'lighter';
  for (const p of gParts) {
    const x = (((p.x + t * p.vx * p.z + Math.sin(t * p.sp + p.ph) * p.sw * p.z) % 1) + 1) % 1;
    const y = (((p.y - t * p.vy * p.z) % 1) + 1) % 1;
    const tw = 0.55 + 0.45 * Math.sin(t * (1.3 + p.sp) + p.tw);
    const edge = Math.min(1, Math.min(y, 1 - y) / 0.08); // 위·아래 끝단에서 서서히 사라져 감김 이음새를 숨긴다
    const base = p.kind === 2 ? 30 : (p.kind === 1 ? 12 : 7);
    const sz = base * p.z * k;
    const a = (p.kind === 2 ? 0.15 : (p.kind === 1 ? 0.62 : 0.5)) * tw * edge;
    if (!(sz > 0) || !(a > 0) || !gSprites[p.kind]) continue;
    c.globalAlpha = Math.min(1, a);
    c.drawImage(gSprites[p.kind], x * gW - sz / 2, y * gH - sz / 2, sz, sz);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
}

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
