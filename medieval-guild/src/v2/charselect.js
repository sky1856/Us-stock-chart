// src/v2/charselect.js — 《꺼져가는 등불의 순례》 v2 첫 화면 2단계 (PR #702 확정 노을 절벽 화면 복원).
//  1단계(진입): 🌅 노을 절벽 UE5 4직업 단체 키아트(1344×756) + 실시간 2.5D(지팡이 불꽃·불씨 입자·구름 안개·호흡) + 캐릭터 4명 투명 히트박스.
//  2단계(상세): 선택한 모험자 한 명을 중앙 대형 아치에 크게 보여 주고(호흡·화로 림라이트·불씨), 직업 4종과 ♂/♀ 성별 토글로 8종(4직업 × 남/여)을 고른다.
//              오른쪽 패널에 직업 역할 · 아버지의 유품(시작 무기) 미리보기 · 모험자 이름 · [시작하기] · 동료 3인(4직업 중복 ZERO) 미리보기.
//  기준: PR #702 `src/charselect.js` 의 확정 연출·setHero 안전 계약·iOS bindTap·safe-area layoutGroup 을 v2 셸 훅(onClassChange/onGenderChange/onNameChange/onStart/onBack)으로 연결한다.
//  v2 전용 차이: 저장 분기([이어하기]/[새 캐릭터])·트레일러 모달은 v2에 아직 없어 제외 — 2단계 흐름(타이틀 → 1단계 단체 → 2단계 상세 → 시작하기 → 마을)만 담당.
import { CLASS_IDS, CLASSES, FATHER_HEIRLOOMS, HEIRLOOM_TAG, computeParty } from './config.js';

// 직업별 별칭·한 줄 소개 — 직업명·아이콘·색은 config.js 단일 기준표에서 가져온다.
// 아버지의 유품(이름·설명란·공통 태그)도 config.js FATHER_HEIRLOOMS · HEIRLOOM_TAG 한 곳에서만 읽는다(오두막 프롤로그와 공유).
const HERO_META = {
  warrior: { epithet: '잿빛 기사', desc: '중갑과 대검 — 화염 휠윈드와 지옥불 강타로 전열을 쓸어 버린다.' },
  mage: { epithet: '화염술사', desc: '파이어볼과 메테오 — 불길로 무리를 뭉개는 원거리 폭격수.' },
  rogue: { epithet: '그림자', desc: '회전 독단검과 그림자 질주 — 약점을 찌르는 기습수.' },
  ranger: { epithet: '바람의 사냥꾼', desc: '장궁 멀티샷 — 부채꼴 화살비로 멀리서 관통한다.' },
};

const HEROES = CLASS_IDS.map((id) => {
  const c = CLASSES[id];
  const m = HERO_META[id];
  const h = FATHER_HEIRLOOMS[id];
  return { id, name: c.name, en: c.en, icon: c.icon, epithet: m.epithet, desc: m.desc, heirloom: h.name, heirloomDesc: h.desc };
});
function heroOf(id) { return HEROES.find((h) => h.id === id) || HEROES[0]; }

// 2단계 상세 일러스트(assets/charselect/hero-{cls}-{m|f}-<태그>.webp, 720×1280)
// '노을 절벽 경갑 UE5 8종' — 1단계 키아트와 같은 노을 절벽·색온도로 통일된 최신 8종을 쓴다.
// 경로 규칙은 하나(HERO_ART_TAG)로만 정해 두었으니 이후 아트가 바뀌면 같은 이름 규칙으로 8종을 교체하면 된다.
const HERO_ART_TAG = 'v3-sunset';
const HERO_SRC = (cls, g) => `./assets/charselect/hero-${cls}-${g === 'F' ? 'f' : 'm'}-${HERO_ART_TAG}.webp`;
// 초기 화면에서 신규 일러스트가 실패했을 때 보여 줄 기존 2D sprite 대체 이미지
const HERO_FALLBACK_SRC = (cls, g) => `./assets/sprites/sprite-${cls}${g === 'F' ? '-f' : ''}.png`;
const HERO_TIMEOUT_MS = 400;
// 1단계 단체 키아트 프레임(assets/ui/charselect-group-sunset-v3.webp, 1344×756 = 16:9). 히트박스·불꽃·안개·입자는 모두 이 프레임 기준 % 좌표.
const GROUP_ART_W = 1344, GROUP_ART_H = 756;
// 4직업 투명 클릭/터치 히트박스(%) — 키아트 속 캐릭터를 정확히 덮고 서로 겹치지 않는다 (PR #702 확정 좌표).
const GROUP_HOTS = {
  warrior: { l: 4.0, t: 11.5, w: 26.5, h: 84.5 },
  mage: { l: 30.5, t: 7.5, w: 18.8, h: 88.5 },
  rogue: { l: 49.3, t: 17.0, w: 19.2, h: 79.0 },
  ranger: { l: 69.0, t: 12.0, w: 26.5, h: 84.5 },
};
const HEIRLOOM_NOTE = HEIRLOOM_TAG;

let els = null;
let hooks = null;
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

/* ── iOS Safari 터치 탭 핫픽스 — click + touchend 동시 바인딩(350ms 중복 실행 방지) ── */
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

/**
 * initCharSelect(hooks) — v2 셸(game_shell.js)이 호출.
 * hooks: {
 *   getState(): { pickId, gender, name },
 *   onClassChange(id), onGenderChange(g), onNameChange(name), onStart({ classId, gender, name }), onBack(), play?(sfx)
 * }
 * returns { open, close, refresh, setStage, getStage, isOpen, selectClass, setGender, getHeroes }
 */
export function initCharSelect(h) {
  hooks = h || {};
  els = {
    root: $('charSelect'), canvas: $('csCanvas'), fx: $('csCanvasFx'), stage: $('csStage'), select: $('csSelect'),
    group: $('csGroup'), groupArt: $('csGroupArt'), groupImg: $('csGroupImg'), groupFx: $('csGroupFx'), back: $('csBackGroup'),
    classes: $('csClasses'), name: $('csHeroName'), desc: $('csHeroDesc'), input: $('csNameInput'), start: $('csStart'),
    heirloomName: $('csHeirloomName'), heirloomDesc: $('csHeirloomDesc'), heirloomNote: $('csHeirloomNote'), party: $('csPartyLine'),
    imgA: $('csHeroImgA'), imgB: $('csHeroImgB'), fallback: $('csHeroFallback'), badge: $('csHeroBadge'), gtag: $('csHeroGenderTag'),
    cbtns: [...document.querySelectorAll('#charSelect .cs-class')],
    gbtns: [...document.querySelectorAll('#charSelect .cs-gbtn')],
    hots: [...document.querySelectorAll('#charSelect .cs-g-hot')],
  };
  if (!els.root) return null;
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
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', () => { if (viewStage === 'group') layoutGroup(); });
  }

  // 직업 4종 버튼 — 선택한 직업 1개만 바뀐다(나머지 3직업이 고정 순서 동료 3인, 중복 0).
  bindDelegatedTap(els.classes, '.cs-class', (e, b) => {
    if (!canUseDetail()) return;
    hooks.onClassChange?.(b.dataset.class);
    hooks.play?.('tap');
    updateSelection();
  });
  // 성별 토글 ♂ 남성 / ♀ 여성 — 직업 × 성별 = 8종 고해상도 일러스트.
  els.gbtns.forEach((b) => bindTap(b, () => {
    if (!canUseDetail()) return;
    hooks.onGenderChange?.(b.dataset.gender);
    hooks.play?.('tap');
    updateSelection();
  }));

  els.input.addEventListener('input', () => {
    if (!canUseDetail()) return;
    const v = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12);
    hooks.onNameChange?.(v || '아셀');
  });
  els.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (!canUseDetail()) return;
    e.preventDefault();
    els.input.blur?.();
    els.start.click();
  });
  bindTap(els.start, () => {
    if (!canUseDetail()) return;
    const nm = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12) || '아셀';
    hooks.onNameChange?.(nm);
    hooks.play?.('seal');
    const st = hooks.getState ? hooks.getState() : {};
    hooks.onStart?.({ classId: st.pickId || 'warrior', gender: st.gender || 'M', name: nm });
  });

  if (typeof document !== 'undefined') document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!els || !els.root || els.root.hidden) return;
    if (viewStage === 'detail') { exitDetail(); return; } // 2단계에서 Esc → 1단계 복귀
    if (viewStage === 'group') hooks.onBack?.();            // 1단계에서 Esc → 타이틀
  });

  updateSelection();
  // 나머지 일러스트는 미리 받아 직업/성별 전환이 즉시 이뤄지게 한다.
  setTimeout(preloadHeroes, 700);
  return {
    open,
    close,
    refresh: () => updateSelection(),
    setStage: (next) => { if (next === 'detail') enterDetail(hooks.getState?.().pickId || 'warrior'); else setStage('group'); },
    getStage: () => viewStage,
    isOpen: () => !!(els && els.root && !els.root.hidden),
    selectClass: (id) => { if (!HEROES.some((x) => x.id === id)) return; hooks.onClassChange?.(id); updateSelection(); },
    setGender: (g) => { hooks.onGenderChange?.(g === 'F' ? 'F' : 'M'); updateSelection(); },
    getHeroes: () => HEROES,
    destroy() {
      stopLoop(); stopGroupFx();
      try { gRO?.disconnect?.(); } catch (e) { /* noop */ }
      gRO = null;
    },
  };
}

function preloadHeroes() {
  if (preloaded || typeof Image !== 'function') return;
  preloaded = true;
  for (const c of HEROES) {
    for (const g of ['M', 'F']) {
      const src = HERO_SRC(c.id, g);
      if (src === curHeroSrc) continue;
      const im = new Image();
      im.decoding = 'async';
      im.src = src;
    }
  }
}

/* ── 열기 / 닫기 ── */
function open() {
  if (!els) return;
  const wasHidden = els.root.hidden;
  els.root.hidden = false;
  if (wasHidden) viewStage = 'group'; // 첫 진입은 항상 1단계 단체 화면부터
  applyStageDom();
  updateSelection();
  if (wasHidden || !shown) { shown = true; startLoop(); layoutGroup(); startGroupFx(); }
  else { layoutGroup(); if (viewStage === 'group') startGroupFx(); }
}
function close() {
  if (!els) return;
  els.root.hidden = true;
  applyStageDom();
  shown = false;
  stopLoop(); stopGroupFx();
}

/* 선택한 고해상도 일러스트를 A/B 두 층으로 교차 페이드한다.
 * 요청 상태(token·loading)와 실제 표시 src(curHeroSrc)를 분리한다. (PR #702 · #680 setHero 안전 계약 그대로)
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
function clearHeroFallback() {
  if (heroFallbackReveal && els && els.fallback) els.fallback.removeEventListener('load', heroFallbackReveal);
  heroFallbackReveal = null;
  if (els && els.fallback) { els.fallback.classList.remove('is-on'); els.fallback.alt = ''; }
  heroFallbackOn = false;
  if (els && els.stage) els.stage.removeAttribute('data-hero-fallback');
}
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
  const c = heroOf(cls);
  const altText = `${c.name} ${g === 'F' ? '여성' : '남성'} 일러스트`;
  if (src === curHeroSrc) {
    cleanupHeroRequest();
    heroToken++;
    clearHeroFallback();
    return;
  }
  if (heroReq && heroReq.pending && heroReq.src === src) return;

  cleanupHeroRequest();
  const token = ++heroToken;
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
      if (!curHeroSrc) showHeroFallback(cls, g, altText, token);
      return;
    }
    clearHeroFallback();
    next.alt = altText;
    next.classList.add('is-on');
    if (prev && prev !== next) { prev.classList.remove('is-on'); prev.alt = ''; }
    frontImg = next;
    curHeroSrc = src;
    if (els.stage) els.stage.setAttribute('data-hero', `${cls}:${g}`);
  }
  const onLoad = () => { if (token === heroToken) finish(true); };
  const onError = () => { if (token === heroToken) finish(false); };
  req.cleanup = detach;
  heroReq = req;

  next.removeAttribute('src');
  next.classList.remove('is-on');
  next.alt = '';
  next.addEventListener('load', onLoad, { once: true });
  next.addEventListener('error', onError, { once: true });
  next.src = src;
  timer = setTimeout(() => {
    timer = 0;
    if (token !== heroToken) return;
    req.pending = false;
    if (!curHeroSrc) showHeroFallback(cls, g, altText, token);
  }, HERO_TIMEOUT_MS);
  if (next.complete && next.naturalWidth > 0) finish(true);
}

function updateSelection() {
  if (!els) return;
  const st = (hooks && hooks.getState) ? hooks.getState() : null;
  const cls = (st && st.pickId) || 'warrior';
  const g = (st && st.gender) || 'M';
  const c = heroOf(cls);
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
  if (els.name) els.name.textContent = `${c.icon} ${c.name} · ${g === 'F' ? '여성' : '남성'} — ${c.epithet}`;
  if (els.desc) els.desc.textContent = c.desc;
  if (els.badge) els.badge.textContent = `${c.icon} ${c.name}`;
  if (els.gtag) els.gtag.textContent = g === 'F' ? '♀ 여성' : '♂ 남성';
  if (els.heirloomName) els.heirloomName.textContent = c.heirloom;
  if (els.heirloomDesc) els.heirloomDesc.textContent = c.heirloomDesc;
  if (els.heirloomNote) els.heirloomNote.textContent = HEIRLOOM_NOTE;
  if (els.party) {
    const p = computeParty(cls);
    els.party.innerHTML = '';
    const cap = document.createElement('b'); cap.textContent = '동료 3인'; els.party.appendChild(cap);
    for (const comp of p.companions) {
      const chip = document.createElement('span'); chip.className = 'cs-pl-chip'; chip.dataset.class = comp.id;
      const ic = document.createElement('i'); ic.textContent = comp.icon;
      chip.appendChild(ic); chip.appendChild(document.createTextNode(' ' + comp.name));
      els.party.appendChild(chip);
    }
    const zero = document.createElement('span'); zero.textContent = '· 4직업 중복 0'; els.party.appendChild(zero);
  }
  if (els.input && document.activeElement !== els.input) els.input.value = (st && st.name) || '아셀';
}

/* ── 2단계 배경 — 모닥불 캔버스(고품질 다크 2D) + 앞층 불씨/화로 광휘 ── */
function startLoop() {
  if (raf) return;
  t0 = performance.now();
  if (prefersReducedMotion()) { if (viewStage === 'detail') draw(0); return; }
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

function canUseGroup() { return !!(els && els.root && !els.root.hidden && viewStage === 'group'); }
function canUseDetail() { return !!(els && els.root && !els.root.hidden && viewStage === 'detail'); }

function markGroupImageError() {
  if (!els || !els.group) return;
  els.group.classList.add('is-img-error');
  els.group.setAttribute('data-img-error', '1');
}

function applyStageDom() {
  if (!els || !els.root) return;
  const detail = viewStage === 'detail';
  const hidden = !!els.root.hidden;
  els.root.setAttribute('data-stage', detail ? 'detail' : 'group');
  if (els.back) els.back.hidden = !detail || hidden;
  if (els.group) {
    const off = hidden || detail;
    els.group.setAttribute('aria-hidden', off ? 'true' : 'false');
    els.group.toggleAttribute('inert', off);
  }
  if (els.select) {
    const off = hidden || !detail;
    els.select.setAttribute('aria-hidden', off ? 'true' : 'false');
    els.select.toggleAttribute('inert', off);
  }
}

/* 1단계 → 2단계: 선택한 직업을 hooks.onClassChange 로 보내고 상세 화면을 연다. */
function enterDetail(cls) {
  if (!els || !els.root || !canUseGroup()) return;
  if (!HEROES.some((c) => c.id === cls)) return;
  hooks.onClassChange?.(cls);
  hooks.play?.('tap');
  updateSelection();
  setStage('detail');
  try { if (els.back) els.back.focus({ preventScroll: true }); } catch (e) { /* noop */ }
}

/* 2단계 → 1단계: 헤더 [← 전체 보기] / Esc. 마지막으로 보던 직업 히트박스로 초점을 돌려준다. */
function exitDetail() {
  if (!els || viewStage !== 'detail' || !canUseDetail()) return;
  setStage('group');
  hooks.play?.('tap');
  const st = hooks.getState ? hooks.getState() : null;
  const cls = (st && st.pickId) || 'warrior';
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
    if (prefersReducedMotion()) draw(0);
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
  if (prefersReducedMotion()) { drawGroupFx(0); return; }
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
