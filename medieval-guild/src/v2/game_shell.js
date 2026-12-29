// src/v2/game_shell.js — 《꺼져가는 등불의 순례》 v2 진입 셸
// · 첫 접속 4단계: 0) 50초 오프닝 트레일러(첫 접속 1회 · Skip 상시) → 1) 노을 절벽 4직업 단체(PR #702 확정 화면)
//         → 2) 모험자 상세 8종(4직업 × ♂/♀ · 아버지의 유품 이름·설명란) → 3) 오두막 영화 프롤로그 씬(서사 2줄 · 자동 7초 / 건너뛰기 ›)
//         → ./act1.html?class=…&gender=m|f&name=… (선택한 직업·성별·이름 그대로 1막 오두막 실내 진입)
//         → 침대 기상 클로즈업 → 상자 클로즈업 → 20초 회상 → 상자 열기 → 아버지의 유품 수령 → 문 → 고향 마을.
// · 재방문(트레일러 flag 설정됨): 타이틀 → [여정 시작하기] → 1) 노을 절벽 → 2) 상세 → 3) 오두막 → act1.html.
// · 저장 분기(체크리스트 #67 — 단일 기준 = act1 save_envelope_v1 `darksalt_act1.auto.save_envelope_v1`):
//     저장 있음 → 타이틀 [🕯️ 이어하기](직업 · Lv.X · 현재 지역 한 줄 요약 → 트레일러 Skip → act1.html?mode=continue 로 저장 위치·레벨·장비·퀘스트 복귀)
//              + [새로 시작하기](확인 모달 → 초기화 → 오프닝 트레일러 → 노을 절벽 → 오두막 침대 기상, act1.html?mode=new)
//     저장 없음 → 기존 [🕯️ 여정 시작하기].
// · act1.html 로는 항상 `mode=new`(새 여정) 또는 `mode=continue`(이어하기)를 넘긴다. 저장/검증은 save_and_respawn.js(createSaveSystem) 정본을 그대로 쓴다.
// · 개발 링크: ⚔️ 기사 뷰어(viewer-apose.html) 제거(파일 유지) · 🔥 불꽃·오라 랩(viewer-vfx.html)은 유지.
// · v2 마을(village_scene)은 QA/레거시 훅(window.__v2.enterVillage)으로만 남아 있다 — 본편 흐름은 act1.html 이다.
// · 1단계 우상단 [🎬 오프닝 다시 보기] · [📢 공지] / 모바일 세로 「가로로 돌려 주세요」 게이트 — opening.js.
// · 문 훅(여관·대장간·잡화점): interior3d_v95.js(#727) 병합 전에는 준비 토스트만(404 없음),
//   config.js INTERIOR_MODULE.ready = true 한 줄이면 그대로 3D 실내가 열린다.
// · 콘솔/페이지 에러 0 · dispose() 로 렌더러·리스너·텍스처 전부 해제.
// ─────────────────────────────────────────────────────────────────────────────
import {
  V2_VERSION, TITLE, CLASS_IDS, CLASSES, computeParty, DOOR_HOOKS, INTERIOR_MODULE,
  ZONES, ZONE_ORDER, ROYAL_ROSTER, FATHER_HEIRLOOMS, HEIRLOOM_TAG,
} from './config.js';
import { createVillageScene } from './village_scene.js';
import { initCharSelect } from './charselect.js';
import { initOpening } from './opening.js';
import { createSaveSystem } from '../act1/save_and_respawn.js';
import { act1Storage, resetAct1Journey } from '../act1/act1_economy_storage.js';

const $ = (id) => document.getElementById(id);

/* ── #67 저장 분기 — act1 저장 정본(createSaveSystem, slot 'auto' → darksalt_act1.auto.save_envelope_v1) ── */
act1Storage.recover();
const saveSys = createSaveSystem({ slot: 'auto', storage: act1Storage });
const ACT1_ZONE_LABEL = {
  cabin: '외진 오두막', village: '작은 고향 마을', chief_house: '촌장집', east_field: '동쪽 초보 사냥터',
  inn: '여관 「잿빛 멧돼지」', well_secret: '우물 지하 비밀 수로',
  dungeon_wolf: '버려진 늑대 굴', dungeon_ore: '숨겨진 광맥 굴', dungeon_crypt: '잊혀진 지하 묘지',
};
const CHECKPOINT_ZONE_LABEL = { cabin: '외진 오두막', village_bonfire: '작은 고향 마을', safe_camp_bonfire: '모닥불 야영지 · 동쪽 초보 사냥터' };
const CLASS_NAME = { warrior: '전사', mage: '마법사', rogue: '도적', ranger: '궁수' };
const CLASS_ICON = { warrior: '⚔️', mage: '🔮', rogue: '🗡️', ranger: '🏹' };

const state = {
  phase: 'title',          // 'title' | 'trailer' | 'charselect' | 'cabin' | 'village'
  pickId: 'warrior',
  gender: 'M',
  heroName: '아셀',
  save: null,              // 타이틀 저장 요약(없으면 null)
  confirmNewOpen: false,   // [새로 시작하기] 확인 모달
  opening: null,
  charselect: null,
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

/* ── 좌하단 4직업 파티 엠블럼 (나 + 고유 동료 3인 · 중복 0) ── */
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

/* ── #67 저장 읽기 / 요약 / 초기화 ─────────────────────────────────────── */
function readTitleSave() {
  try {
    const r = saveSys.load();
    if (!r || !r.ok || !r.payload) return null;
    const p = r.payload;
    const classId = CLASS_NAME[p.classId] ? p.classId : 'warrior';
    const level = Number.isFinite(Number(p.level)) ? Math.max(1, Math.floor(Number(p.level))) : 1;
    const loc = (p.location && typeof p.location === 'object') ? p.location : null;
    const zoneId = (loc && typeof loc.zoneId === 'string' && ACT1_ZONE_LABEL[loc.zoneId]) ? loc.zoneId : null;
    const cpId = (p.respawn && typeof p.respawn.checkpointId === 'string') ? p.respawn.checkpointId : null;
    const rawLabel = (loc && typeof loc.label === 'string' && loc.label.trim()) ? loc.label.trim().slice(0, 24) : '';
    const region = (zoneId && ACT1_ZONE_LABEL[zoneId]) || CHECKPOINT_ZONE_LABEL[cpId] || rawLabel || '작은 고향 마을';
    return {
      classId, className: CLASS_NAME[classId], classIcon: CLASS_ICON[classId],
      gender: p.gender === 'f' ? 'f' : 'm',
      heroName: String(p.heroName || '아셀').replace(/[<>]/g, '').trim().slice(0, 12) || '아셀',
      level, zoneId, region,
      savedAt: Number(r.savedAt) || 0, recovered: r.recovered === true,
    };
  } catch (e) { return null; }
}

function clearAct1Save() {
  const cleared = resetAct1Journey();
  if (!cleared.ok) return false;
  try { localStorage.removeItem('act1_world_router_state_v1'); } catch (e) { /* noop */ }
  return true;
}

function refreshTitleSaveUI() {
  const sv = readTitleSave();
  state.save = sv;
  const box = $('ov-save'), line = $('save-summary');
  const bStart = $('btn-start'), bCont = $('btn-continue'), bNew = $('btn-new');
  if (sv) {
    if (line) {
      line.textContent = '';
      const b = document.createElement('b'); b.textContent = CLASS_NAME[sv.classId];
      line.appendChild(b);
      line.appendChild(document.createTextNode(' · Lv.' + sv.level + ' · ' + sv.region));
    }
    box?.classList.remove('hidden');
    bStart?.classList.add('hidden');
    bCont?.classList.remove('hidden');
    bNew?.classList.remove('hidden');
  } else {
    box?.classList.add('hidden');
    bStart?.classList.remove('hidden');
    bCont?.classList.add('hidden');
    bNew?.classList.add('hidden');
  }
  return sv;
}

/** [이어하기] — 트레일러 건너뛰고 마지막 저장 위치·레벨·장비·퀘스트 그대로 act1 복귀 */
function continueJourney() {
  const sv = readTitleSave();
  if (!sv) { refreshTitleSaveUI(); return null; }
  const url = './act1.html?mode=continue&class=' + encodeURIComponent(sv.classId) +
    '&gender=' + (sv.gender === 'f' ? 'f' : 'm') + '&name=' + encodeURIComponent(sv.heroName);
  state.continueUrl = url;
  window.location.assign(url);
  return url;
}

/* ── [새로 시작하기] 확인 모달 ── */
function openConfirmNew() {
  const m = $('confirmNew'); if (!m || state.confirmNewOpen) return false;
  state.confirmNewOpen = true;
  m.hidden = false;
  requestAnimationFrame(() => { if (state.confirmNewOpen) m.classList.add('is-on'); });
  try { $('confirmNewCancel')?.focus({ preventScroll: true }); } catch (e) { /* noop */ }
  return true;
}
function closeConfirmNew() {
  const m = $('confirmNew'); if (!m || !state.confirmNewOpen) return;
  state.confirmNewOpen = false;
  m.classList.remove('is-on');
  setTimeout(() => { if (!state.confirmNewOpen) m.hidden = true; }, 240);
  try { $('btn-new')?.focus({ preventScroll: true }); } catch (e) { /* noop */ }
}
/** 확인 시: 저장 초기화 → 오프닝 트레일러(건너뛰기 포함) → 노을 절벽 직업 선택 → 오두막 침대 기상 */
function startNewJourney() {
  if (!clearAct1Save()) {
    closeConfirmNew();
    showToast('저장 기록을 정리하지 못했습니다. 기존 여정을 보존합니다.');
    return { saveCleared: false, trailerOpen: false };
  }
  state.save = null;
  closeConfirmNew();
  refreshTitleSaveUI();
  setPhase('trailer');
  const shown = state.opening ? state.opening.showTrailer('first') : false;
  if (!shown) openCharSelect();
  return { saveCleared: !readTitleSave(), trailerOpen: !!(state.opening && state.opening.trailerOpen) };
}

/* ── 단계 전환 (타이틀 ↔ 노을 절벽 모험자 선택 ↔ 마을) ── */
function setPhase(phase) {
  state.phase = phase;
  if (phase === 'title') refreshTitleSaveUI();
  $('ov-title').classList.toggle('hidden', phase !== 'title');
  if (phase === 'charselect') {
    if (!state.charselect) initCharSelectModule();
    state.charselect?.open();
  } else {
    state.charselect?.close();
  }
  const hud = $('hud');
  if (hud) {
    hud.classList.toggle('hidden', phase !== 'village');
    hud.setAttribute('aria-hidden', phase === 'village' ? 'false' : 'true');
  }
}

function initCharSelectModule() {
  state.charselect = initCharSelect({
    getState: () => ({ pickId: state.pickId, gender: state.gender, name: state.heroName }),
    onClassChange: (id) => { if (CLASS_IDS.includes(id)) state.pickId = id; },
    onGenderChange: (g) => { state.gender = g === 'F' ? 'F' : 'M'; },
    onNameChange: (nm) => { state.heroName = String(nm || '아셀').replace(/[<>]/g, '').trim().slice(0, 12) || '아셀'; },
    onBack: () => backToTitle(),
    onStart: ({ classId, gender, name }) => {
      if (CLASS_IDS.includes(classId)) state.pickId = classId;
      state.gender = gender === 'F' ? 'F' : 'M';
      state.heroName = String(name || '아셀').replace(/[<>]/g, '').trim().slice(0, 12) || '아셀';
      openCabinPrologue();            // [시작하기] → 3) 오두막 프롤로그(아버지의 유품) → 자동 페이드아웃 → 오두막(act1.html)
    },
  });
  return state.charselect;
}

/* ── 3) 오두막 영화 프롤로그 씬 — 서사 2줄만 보여주고 자동(7초)·건너뛰기 › → 페이드아웃 → act1.html 오두막 실내 ── */
function openCabinPrologue() {
  if (state.phase !== 'charselect') return false;
  setPhase('cabin');
  return state.opening.openCabin({ classId: state.pickId, heroName: state.heroName }) !== false;
}

function openCharSelect() {
  setPhase('charselect');
  return state.phase;
}

function selectClass(id) {
  if (!CLASS_IDS.includes(id)) return null;
  state.pickId = id;
  state.charselect?.refresh();
  return computeParty(id);
}

function setGender(g) {
  state.gender = g === 'F' ? 'F' : 'M';
  state.charselect?.refresh();
  return state.gender;
}

function setHeroName(name) {
  state.heroName = String(name || '아셀').replace(/[<>]/g, '').trim().slice(0, 12) || '아셀';
  return state.heroName;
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

/* ── 3→1막 연결 — 선택한 직업·성별·이름을 그대로 act1.html 로 넘긴다 (새 여정: mode=new → 침대 기상) ── */
function act1Url() {
  const gender = state.gender === 'F' ? 'f' : 'm';
  return './act1.html?mode=new&class=' + encodeURIComponent(state.pickId) +
    '&gender=' + gender + '&name=' + encodeURIComponent(state.heroName);
}
function goToAct1() {
  const url = act1Url();
  state.act1Url = url;
  window.location.assign(url);
  return url;
}

/* ── 4) v2 마을 입장 (레거시/QA 전용 — 본편 흐름은 오두막 프롤로그 → act1.html) ── */
function enterVillage() {
  if (state.phase === 'village') return Promise.resolve(state.village);
  state.opening?.closeCabin();
  setPhase('village');
  renderHudParty();
  const p = computeParty(state.pickId);
  showToast('🌙 아르덴 성채 광장에 들어섰습니다 — ' + p.pick.name + ' · ' + p.companions.map((c) => c.name).join(' · '));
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
  if (state.opening?.trailerOpen) return;      // 오프닝 다시 보기(재생 오버레이) 중 Esc → 타이틀로 빠지지 않는다
  if (state.phase === 'charselect') setPhase('title');
}

function dispose() {
  if (state.disposed) return;
  state.disposed = true;
  clearTimeout(state.toastTimer);
  state.opening?.destroy?.();
  if (state.charselect && state.charselect.destroy) state.charselect.destroy();
  if (state.interior && state.interior.dispose) state.interior.dispose();
  if (state.village && state.village.dispose) state.village.dispose();
  state.interior = null; state.village = null; state.charselect = null;
}

/* ── 초기화 ── */
function init() {
  renderHudZones();
  state.opening = initOpening({
    onFirstTrailerDone: () => { openCharSelect(); },     // 트레일러 종료/Skip → 페이드로 노을 절벽 1단계
    onReplayDone: () => { /* 1단계 위에 다시 재생 → 1단계 복귀(이미 열려 있음) */ },
    onCabinGo: () => goToAct1(),                         // (호환) 프롤로그 완료 → act1.html 오두막 실내
    onCabinSkip: ({ reason } = {}) => { state.cabinExitReason = reason || 'skip'; return goToAct1(); }, // 자동 7초 / 건너뛰기 › → 페이드아웃 → act1.html
  });
  initCharSelectModule();
  const titleSave = refreshTitleSaveUI();
  // 첫 접속(localStorage 플래그 미설정)에만 0단계 트레일러 1회 → 노을 절벽 1단계. 재방문·저장 있음은 타이틀부터.
  if (titleSave || state.opening.trailerSeen) setPhase('title');
  else { setPhase('trailer'); state.opening.showTrailer('first'); }

  $('btn-start').addEventListener('click', () => { openCharSelect(); });
  $('btn-continue').addEventListener('click', () => { continueJourney(); });
  $('btn-new').addEventListener('click', () => { openConfirmNew(); });
  $('confirmNewClose').addEventListener('click', () => { closeConfirmNew(); });
  $('confirmNewCancel').addEventListener('click', () => { closeConfirmNew(); });
  $('confirmNewOk').addEventListener('click', () => { startNewJourney(); });
  $('confirmNew').addEventListener('click', (e) => { if (e.target === $('confirmNew')) closeConfirmNew(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.confirmNewOpen) { closeConfirmNew(); e.stopPropagation(); }
  }, true);
  $('btn-reset-view').addEventListener('click', () => focusZone('center'));
  document.querySelectorAll('.door-btn').forEach((b) => b.addEventListener('click', () => openDoor(b.dataset.door)));

  // QA / 자동 캡처 API
  window.__v2 = {
    version: V2_VERSION,
    title: TITLE,
    roster: ROYAL_ROSTER,
    get phase() { return state.phase; },
    get pickId() { return state.pickId; },
    get gender() { return state.gender; },
    get heroName() { return state.heroName; },
    get charStage() { return state.charselect ? state.charselect.getStage() : null; },
    get charselect() { return state.charselect; },
    get party() { return computeParty(state.pickId); },
    computeParty,
    selectClass,
    setGender,
    setHeroName,
    goToClass: () => { openCharSelect(); return state.phase; },
    goToDetail: (id) => { if (CLASS_IDS.includes(id)) state.pickId = id; openCharSelect(); state.charselect?.setStage('detail'); state.charselect?.refresh(); return state.charselect ? state.charselect.getStage() : null; },
    backToTitle,
    enterVillage,
    act1Url,
    goToAct1,
    openCabinPrologue,
    // #67 타이틀 저장 분기 QA 훅
    getTitleSave: () => readTitleSave(),
    refreshTitleSaveUI,
    continueJourney,
    openConfirmNew,
    closeConfirmNew,
    startNewJourney,
    // 오프닝 흐름 QA 훅
    replayTrailer: () => state.opening.showTrailer('replay'),
    skipTrailer: () => state.opening.finishTrailer(true),
    finishCabin: (reason) => state.opening.finishCabin(reason || 'api'),
    showNotice: () => state.opening.showNotice(),
    hideNotice: () => state.opening.hideNotice(),
    dismissNotice: () => state.opening.dismissNotice(),
    resetOpeningFlags: () => { state.opening.clearFlags(); state.opening.applyNoticeVisibility(); },
    isStandalone: () => state.opening.isStandalone(),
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
        phase: state.phase, pickId: state.pickId, gender: state.gender, heroName: state.heroName,
        charStage: state.charselect ? state.charselect.getStage() : null,
        trailerSeen: state.opening ? state.opening.trailerSeen : false,
        trailerOpen: state.opening ? state.opening.trailerOpen : false,
        trailerMode: state.opening ? state.opening.trailerMode : null,
        cabinOpen: state.opening ? state.opening.cabinOpen : false,
        cabinFinishing: state.opening ? state.opening.cabinFinishing : false,
        cabinAutoMs: state.opening ? state.opening.cabinAutoMs : 0,
        cabinExitReason: state.cabinExitReason || null,
        noticeOpen: state.opening ? state.opening.noticeOpen : false,
        noticeDismissed: state.opening ? state.opening.noticeDismissed : false,
        rotated: state.opening ? state.opening.gateOn : false,
        standalone: state.opening ? state.opening.isStandalone() : false,
        heirloom: FATHER_HEIRLOOMS[state.pickId] || null,
        heirloomTag: HEIRLOOM_TAG,
        act1Url: state.act1Url || null,
        save: state.save ? Object.assign({}, state.save) : null,
        confirmNewOpen: state.confirmNewOpen === true,
        continueUrl: state.continueUrl || null,
        partyIds: computeParty(state.pickId).partyIds,
        uniqueCount: computeParty(state.pickId).uniqueCount, scene: sc,
        assets: state.village ? state.village.assetsReport : null,
      };
    },
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
