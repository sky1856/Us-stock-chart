// src/v2/game_shell.js — 《꺼져가는 등불의 순례》 v2 진입 셸 (타이틀 → 4직업 선택 → 아르덴 성채 입장)
// ─────────────────────────────────────────────────────────────────────────────
// · 2단계 흐름: 타이틀 오버레이 → 4직업 선택(고유 파티 3동료 실시간 미리보기) → 마을 입장
// · 문 훅(여관·대장간·잡화점): interior3d_v95.js(#727) 병합 전에는 준비 토스트만(404 없음),
//   config.js INTERIOR_MODULE.ready = true 한 줄이면 그대로 3D 실내가 열린다.
// · 콘솔/페이지 에러 0 · dispose() 로 렌더러·리스너·텍스처 전부 해제.
// ─────────────────────────────────────────────────────────────────────────────
import {
  V2_VERSION, TITLE, CLASS_IDS, CLASSES, computeParty, DOOR_HOOKS, INTERIOR_MODULE,
  ZONES, ZONE_ORDER, ROYAL_ROSTER,
} from './config.js';
import { createVillageScene } from './village_scene.js';

const $ = (id) => document.getElementById(id);

const state = {
  phase: 'title',          // 'title' | 'class' | 'village'
  pickId: 'warrior',
  village: null,
  villageLoading: null,
  interior: null,
  toastTimer: 0,
  disposed: false,
};

/* ── 토스트 ── */
function showToast(msg, ms = 2600) {
  const el = $('toast'); if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ── 2단계: 4직업 카드 + 실시간 동료 미리보기 ── */
function renderClassGrid() {
  const grid = $('class-grid'); if (!grid) return;
  grid.innerHTML = '';
  for (const id of CLASS_IDS) {
    const c = CLASSES[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'class-card';
    btn.dataset.class = id;
    btn.setAttribute('aria-pressed', 'false');
    btn.style.setProperty('--cc', c.color);
    btn.innerHTML =
      '<div class="cc-top"><span class="cc-icon">' + c.icon + '</span><span class="cc-badge" data-badge>동료 합류</span></div>' +
      '<p class="cc-name">' + c.name + '<small>' + c.en + '</small></p>' +
      '<p class="cc-role">' + c.role + '</p>' +
      '<p class="cc-blurb">' + c.blurb + '</p>';
    btn.addEventListener('click', () => selectClass(id));
    grid.appendChild(btn);
  }
}

function chip(c, opts = {}) {
  const span = document.createElement('span');
  span.className = 'pp-chip' + (opts.me ? ' me' : '');
  span.dataset.class = c.id;
  span.innerHTML = (opts.idx ? '<span class="idx">' + opts.idx + '</span>' : '') + '<span>' + c.icon + '</span><span>' + c.name + '</span>';
  return span;
}

function updatePartyPreview() {
  const p = computeParty(state.pickId);
  // 카드 상태
  document.querySelectorAll('#class-grid .class-card').forEach((card) => {
    const on = card.dataset.class === state.pickId;
    card.setAttribute('aria-pressed', on ? 'true' : 'false');
    const badge = card.querySelector('[data-badge]');
    if (badge) badge.textContent = on ? '나 · 선택됨' : '동료 합류';
  });
  // 동료 3인 (중복 0 · 고정 순서)
  const cl = $('companion-list');
  if (cl) {
    cl.innerHTML = '';
    p.companions.forEach((c, i) => cl.appendChild(chip(c, { idx: (i + 1) + '번 동료' })));
  }
  // LIVE 파티 한 줄: [나] + 동료 3인
  const lp = $('live-party');
  if (lp) {
    lp.innerHTML = '';
    lp.appendChild(chip(p.pick, { me: true, idx: '나' }));
    p.companions.forEach((c, i) => lp.appendChild(chip(c, { idx: String(i + 1) })));
  }
  return p;
}

function renderHudParty() {
  const p = computeParty(state.pickId);
  const el = $('hud-party'); if (!el) return;
  el.innerHTML = '';
  const emblem = (c, me, idx) => {
    const d = document.createElement('span');
    d.className = 'pt-emblem' + (me ? ' me' : '');
    d.dataset.class = c.id;
    d.title = (me ? '나 · ' : '') + c.name + ' · ' + c.role;
    d.innerHTML = '<span class="pt-icon">' + c.icon + '</span><span class="pt-idx">' + idx + '</span>';
    el.appendChild(d);
  };
  emblem(p.pick, true, '나');
  p.companions.forEach((c, i) => emblem(c, false, String(i + 1)));
  el.dataset.unique = String(p.uniqueCount);
}

function updateBreadcrumb(zoneId) {
  const z = ZONES[zoneId];
  const el = $('hud-zone-name');
  if (el && z) el.textContent = z.name;
}

function renderHudZones() {
  const el = $('hud-zones'); if (!el) return;
  el.innerHTML = '';
  for (const zid of ZONE_ORDER) {
    const z = ZONES[zid];
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'z-chip'; b.dataset.zone = zid;
    b.style.setProperty('--zc', z.accent);
    b.title = z.name;
    b.innerHTML = '<span class="z-dot"></span><span>' + z.short + '</span>';
    b.addEventListener('click', () => focusZone(zid));
    el.appendChild(b);
  }
}

/* ── 단계 전환 ── */
function setPhase(phase) {
  state.phase = phase;
  $('ov-title').classList.toggle('hidden', phase !== 'title');
  $('ov-class').classList.toggle('hidden', phase !== 'class');
  $('hud').classList.toggle('hidden', phase !== 'village');
  $('hud').setAttribute('aria-hidden', phase === 'village' ? 'false' : 'true');
}

function selectClass(id) {
  if (!CLASS_IDS.includes(id)) return null;
  state.pickId = id;
  return updatePartyPreview();
}

function focusZone(zoneId) {
  if (!state.village) return;
  if (zoneId === 'center') { state.village.resetView(); showToast(ZONES.center.icon + ' ' + ZONES.center.name); return; }
  state.village.focusZone(zoneId);
  const z = ZONES[zoneId];
  if (z) showToast(z.icon + ' ' + z.name);
}

/* ── 3D 실내 문 훅 (#727 interior3d_v95.js) ── */
async function openDoor(roomId) {
  const hook = DOOR_HOOKS[roomId];
  if (!hook) return { opened: false, reason: 'unknown-room' };
  if (state.village) state.village.focusZone(hook.zone);
  if (!INTERIOR_MODULE.ready) {
    showToast('🚪 ' + hook.pendingToast);
    return { opened: false, pending: true, hook: hook.id };
  }
  try {
    const mod = await import(new URL(INTERIOR_MODULE.path, import.meta.url).href);
    const factory = mod[INTERIOR_MODULE.exportName];
    if (typeof factory !== 'function') throw new Error('interior module has no ' + INTERIOR_MODULE.exportName);
    const root = $('interior-root');
    root.classList.remove('hidden');
    state.interior = factory({ container: root, onExit: () => closeInterior() });
    state.interior.enterRoom(hook.roomId);
    showToast('🚪 ' + hook.name + ' — 3D 실내 입장');
    return { opened: true, hook: hook.id };
  } catch (err) {
    showToast('🚪 ' + hook.pendingToast);
    return { opened: false, pending: true, error: String(err && err.message || err) };
  }
}

function closeInterior() {
  if (state.interior && state.interior.dispose) state.interior.dispose();
  state.interior = null;
  $('interior-root').classList.add('hidden');
}

/* ── 마을 입장 (지연 생성) ── */
function enterVillage() {
  if (state.phase === 'village') return Promise.resolve(state.village);
  setPhase('village');
  renderHudParty();
  showToast('🌙 아르덴 성채 광장에 들어섰습니다');
  const canvas = $('v2-canvas');
  state.villageLoading = new Promise((resolve) => {
    // 오버레이가 사라진 뒤 캔버스 크기로 생성
    requestAnimationFrame(() => {
      try {
        state.village = createVillageScene({
          canvas, container: $('app'), pickId: state.pickId,
          onZoneChange: (zid) => updateBreadcrumb(zid),
          onToast: showToast,
        });
        window.__v2Scene = state.village;
        state.village.ready.then(() => {
          resolve(state.village);
        });
      } catch (err) {
        console.error('[v2] village scene failed', err);
        resolve(null);
      }
    });
  });
  return state.villageLoading;
}

function backToTitle() {
  if (state.phase === 'class') setPhase('title');
}

function dispose() {
  if (state.disposed) return;
  state.disposed = true;
  clearTimeout(state.toastTimer);
  if (state.interior && state.interior.dispose) state.interior.dispose();
  if (state.village && state.village.dispose) state.village.dispose();
  state.interior = null; state.village = null;
}

/* ── 초기화 ── */
function init() {
  renderClassGrid();
  renderHudZones();
  updatePartyPreview();
  setPhase('title');

  $('btn-start').addEventListener('click', () => { setPhase('class'); updatePartyPreview(); });
  $('btn-back-title').addEventListener('click', backToTitle);
  $('btn-enter').addEventListener('click', () => { enterVillage(); });
  $('btn-reset-view').addEventListener('click', () => focusZone('center'));
  document.querySelectorAll('.door-btn').forEach((b) => b.addEventListener('click', () => openDoor(b.dataset.door)));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.phase === 'class') backToTitle(); });

  // QA / 자동 캡처 API
  window.__v2 = {
    version: V2_VERSION,
    title: TITLE,
    roster: ROYAL_ROSTER,
    get phase() { return state.phase; },
    get pickId() { return state.pickId; },
    get party() { return computeParty(state.pickId); },
    computeParty,
    selectClass,
    goToClass: () => { setPhase('class'); updatePartyPreview(); return state.phase; },
    backToTitle,
    enterVillage,
    openDoor,
    focusZone,
    showToast,
    dispose,
    getScene: () => state.village,
    async ready() {
      if (state.phase !== 'village') return null;
      return state.villageLoading;
    },
    state() {
      const sc = state.village ? state.village.state() : null;
      return {
        phase: state.phase, pickId: state.pickId, partyIds: computeParty(state.pickId).partyIds,
        uniqueCount: computeParty(state.pickId).uniqueCount, scene: sc,
        assets: state.village ? state.village.assetsReport : null,
      };
    },
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
