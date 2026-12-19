// charselect.js — 《다크 솔트》 Batch 5: 첫 진입 36초 자막 트레일러(Skip/다시보기) + 디아블로2 스타일 모닥불 캐릭터 선택 화면.
// 8종 실사 스프라이트(남·여 4직업)가 모닥불 앞에 나란히 서고, 선택한 캐릭터가 앞으로 크게 강조된다.
// 이름 입력 후 모험 시작. 기존 세이브가 있으면 [이어하기] / [새 캐릭터] 분기를 먼저 보여 준다.
const CLASSES = [
  { id: 'warrior', name: '전사', role: '잿빛 기사', desc: '중갑과 대검 — 화염 휠윈드와 지옥불 강타로 전열을 쓸어 버린다.', icon: '⚔' },
  { id: 'mage', name: '마법사', role: '화염술사', desc: '파이어볼과 메테오 — 불길로 무리를 뭉개는 원거리 폭격수.', icon: '🔥' },
  { id: 'rogue', name: '암살자', role: '그림자', desc: '회전 독단검과 그림자 질주 — 약점을 찌르는 기습수.', icon: '🗡' },
  { id: 'ranger', name: '궁수', role: '바람의 사냥꾼', desc: '장궁 멀티샷 — 부채꼴 화살비로 멀리서 관통한다.', icon: '🏹' },
];
const SPRITE_SRC = (cls, g) => `./assets/sprites/sprite-${cls}${g === 'F' ? '-f' : ''}.png`;
const TRAILER_KEY = 'ds:trailerSeen:v1';

let els = null;
let deps = null;
let raf = 0;
let t0 = 0;
let shown = false;

function $(id) { return document.getElementById(id); }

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
/** 컨테이너 위임용 — 선택자에 맞는 자식(예: .cs-sprite)마다 따로 디바운스한다. */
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
    root: $('charSelect'), canvas: $('csCanvas'), stage: $('csStage'), branch: $('csBranch'), select: $('csSelect'),
    name: $('csHeroName'), desc: $('csHeroDesc'), input: $('csNameInput'), start: $('csStart'),
    cont: $('csContinue'), newc: $('csNew'), trailer: $('trailerModal'), video: $('trailerVideo'),
    skip: $('trailerSkip'), sound: $('trailerSound'), timer: $('trailerTimer'), rewatch: $('csTrailerBtn'),
  };
  if (!els.root) return;

  // 8종 실사 스프라이트 버튼(남/여 × 4직업)
  const btns = [];
  for (const g of ['M', 'F']) {
    for (const c of CLASSES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cs-sprite';
      b.dataset.act = 'hero-class';
      b.dataset.class = c.id;
      b.dataset.gender = g;
      b.setAttribute('aria-label', `${c.name} ${g === 'F' ? '여성' : '남성'}`);
      b.innerHTML = `<img src="${SPRITE_SRC(c.id, g)}" alt="" draggable="false"><span class="cs-sprite-tag">${c.icon} ${c.name}${g === 'F' ? ' ♀' : ' ♂'}</span>`;
      els.stage.appendChild(b);
      btns.push(b);
    }
  }

  bindDelegatedTap(els.stage, '.cs-sprite', (e, b) => {
    deps.dispatch({ type: 'SET_HERO_CLASS', value: b.dataset.class });
    deps.dispatch({ type: 'SET_HERO_GENDER', value: b.dataset.gender });
    deps.play?.('tap');
  });
  els.input.addEventListener('input', () => {
    const v = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12);
    deps.dispatch({ type: 'SET_HERO_NAME', value: v || '아셀' });
  });
  els.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); els.start.click(); } });
  bindTap(els.start, () => {
    const nm = els.input.value.replace(/[<>]/g, '').trim().slice(0, 12) || '아셀';
    deps.dispatch({ type: 'SET_HERO_NAME', value: nm });
    deps.play?.('seal');
    deps.dispatch({ type: 'START_GAME' });
    deps.dispatch({ type: 'ENTER_DUNGEON', village: true });
  });
  bindTap(els.cont, () => continueGame());
  bindTap(els.newc, () => { deps.dispatch({ type: 'RESTART' }); deps.play?.('tap'); });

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
  bindTap(els.rewatch, () => showTrailer());
  if (els.trailer) bindTap(els.trailer, (e) => { if (e.target === els.trailer) hideTrailer(); });

  deps.getState && document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && els.trailer && !els.trailer.hidden) hideTrailer();
  });

  // 상태 구독 — TITLE이 아니면 오버레이 숨김, 선택 변경 시 강조 갱신
  if (typeof deps.subscribe === 'function') deps.subscribe(() => sync());
  sync();
  // 첫 진입이면 트레일러 자동 재생
  let seen = false;
  try { seen = localStorage.getItem(TRAILER_KEY) === '1'; } catch (e) { seen = false; }
  if (!seen) setTimeout(() => showTrailer(), 420);
  return { sync, showTrailer, hideTrailer };
}

function dispatch() { return deps.getState(); }

/* '이어하기' 핫픽스 — 이어할 진행 저장이 없거나 시작 전(TITLE) 저장뿐이면
 * resume.js 가 TITLE 저장을 그대로 돌려줘 화면이 넘어가지 않는다.
 * 그런 경우 자동으로 RESTART 로 폴백해 새 캐릭터 선택 화면이라도 반드시 열리게 한다. */
function continueGame() {
  if (typeof deps.loadSave === 'function') {
    let loaded = null;
    try { loaded = deps.loadSave(); } catch (e) { loaded = null; }
    if (!loaded || loaded.phase === 'TITLE') {
      deps.play?.('tap');
      deps.dispatch({ type: 'RESTART' });
      return;
    }
  }
  deps.play?.('portal');
  deps.dispatch({ type: 'CONTINUE' });
}

function sync() {
  if (!els || !deps) return;
  const st = deps.getState();
  const isTitle = st && st.phase === 'TITLE';
  if (!isTitle) {
    els.root.hidden = true;
    if (shown) { shown = false; stopLoop(); }
    return;
  }
  // 핫픽스 — TITLE 안에서 상태가 바뀌면(RESTART 폴백·저장 유무 변경) 분기/선택 화면 표시도 즉시 갱신한다.
  const wasHidden = els.root.hidden;
  els.root.hidden = false;
  const hasSave = !!(st.flags && st.flags.savedExists);
  els.branch.hidden = !hasSave;
  els.select.hidden = hasSave;
  updateSelection(st);
  if (wasHidden || !shown) { shown = true; startLoop(); }
}
function updateSelection(st) {
  const cls = (st.rpg && st.rpg.heroClass) || 'warrior';
  const g = (st.rpg && st.rpg.heroGender) || 'M';
  for (const b of els.stage.querySelectorAll('.cs-sprite')) {
    const on = b.dataset.class === cls && b.dataset.gender === g;
    b.classList.toggle('is-selected', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  const c = CLASSES.find((x) => x.id === cls) || CLASSES[0];
  if (els.name) els.name.textContent = `${c.icon} ${c.name} · ${g === 'F' ? '여성' : '남성'} — ${c.role}`;
  if (els.desc) els.desc.textContent = c.desc;
  if (els.input && document.activeElement !== els.input) els.input.value = (st.rpg && st.rpg.heroName) || '아셀';
}

function showTrailer() {
  if (!els.trailer) return;
  els.trailer.hidden = false;
  try { els.video.currentTime = 0; } catch (e) { /* noop */ }
  els.video.muted = true;
  if (els.sound) els.sound.textContent = '🔇 소리 켜기';
  els.video.play?.().catch(() => {});
}
function hideTrailer() {
  if (!els.trailer) return;
  els.trailer.hidden = true;
  try { els.video.pause?.(); } catch (e) { /* noop */ }
  try { localStorage.setItem(TRAILER_KEY, '1'); } catch (e) { /* noop */ }
}

/* ── 모닥불 캔버스 배경(고품질 다크 2D) ── */
function startLoop() { if (raf) return; t0 = performance.now(); const tick = (now) => { raf = requestAnimationFrame(tick); draw(now - t0); }; raf = requestAnimationFrame(tick); }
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
  // 불씨
  for (let i = 0; i < 26; i += 1) {
    const life = ((t * 0.4 + i * 0.137) % 1);
    const x = fx + Math.sin(i * 12.3 + t) * (18 + life * 60), y = fy - life * h * 0.42;
    c.fillStyle = `rgba(255,${140 + (i % 3) * 30},60,${(1 - life) * 0.85})`;
    c.beginPath(); c.arc(x, y, 1.4 + (i % 3) * 0.6, 0, Math.PI * 2); c.fill();
  }
}
