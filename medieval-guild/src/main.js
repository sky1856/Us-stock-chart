// main.js — 부트스트랩: 데이터 → 3D 대륙 → 스토어 → HUD
import { createStore, createInitialState } from './state.js';
import { reduce } from './fsm.js';
import { createWorld } from './world3d.js';
import { newSeed } from './rng.js';
import { initAudio, setEnabled, play, suspend, resume } from './audio.js';
import * as Save from './save.js';
import { mount, handleEffects, toast } from './ui.js';
import { getDungeonEngine } from './dungeon_ui.js';
import * as DgRules from './dungeon/rules.js';
import { applyContinue } from './resume.js';
import { initCharSelect } from './charselect.js?v=93';
import { initTrailerV93 } from './trailer_v93.js?v=93';

const dom = {
  top: document.getElementById('hudTop'),
  stage: document.getElementById('stage'),
  labels: document.getElementById('labels'),
  partner: document.getElementById('partner'),
  strip: document.getElementById('strip'),
  dock: document.getElementById('dock'),
  drawer: document.getElementById('drawer'),
  sheet: document.getElementById('sheet'),
  toast: document.getElementById('toast'),
};

async function loadJson(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(path + ' ' + res.status);
  return res.json();
}

function bootError(err, kind = 'load') {
  const b = document.getElementById('boot');
  if (!b) return;
  b.hidden = false;
  // file:// 로 직접 연 경우에만 로컬 서버 안내를 띄운다. 공개 HTTPS 배포에서는 지원 브라우저/하드웨어 가속 안내.
  const isFile = typeof location !== 'undefined' && location.protocol === 'file:';
  const localGuide = '로컬 서버로 열어야 합니다. 저장소 폴더에서 <code>python3 -m http.server 8080</code> 실행 후\n    <code>http://localhost:8080/medieval-guild/</code> 로 접속하세요.';
  let title = '대륙을 펼 수 없습니다';
  let guide = isFile ? localGuide : '데이터 파일을 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 새로고침하세요.';
  if (kind === 'webgl') {
    title = '이 브라우저에서 WebGL을 시작할 수 없습니다';
    guide = isFile
      ? localGuide
      : '최신 Chrome·Edge·Firefox·Safari에서 열고, 브라우저 설정의 <b>하드웨어 가속(GPU)</b>이 켜져 있는지 확인하세요. 원격 접속·가상 환경·저전력 모드에서는 WebGL이 막힐 수 있습니다.';
  }
  b.innerHTML = `<div class="sw-boot-card"><b>${title}</b>
    <p>${guide}</p>
    <small>${String((err && err.message) || err)}</small></div>`;
}

/* v90 — 첫 진입 부트 카드 정리: 구버전 '심연의 상인' 표기와 개발 스택 로그 문구(Three.js · WebGL)를
 *  index.html 정적 마크업에서도 같은 현재 게임 문구로 교체했고, 캐시된 옛 HTML 로 부팅하는 경우까지 막도록
 *  부팅 시 1회 refreshBootCard() 로 확인한다(중복 호출 없음). */
function refreshBootCard() {
  if (typeof document === 'undefined') return;
  const card = document.querySelector ? document.querySelector('#boot .sw-boot-card') : null;
  if (card) card.innerHTML = '<b>다크 솔트를 펼치는 중</b><span>DARK SALT — 잿빛 소금과 피의 채무</span>';
  const worldEl = document.getElementById ? document.getElementById('world') : null;
  if (worldEl) worldEl.setAttribute('aria-label', '다크 솔트 3D 월드');
}

async function main() {
  let balance, content;
  try {
    [balance, content] = await Promise.all([loadJson('./data/balance.json'), loadJson('./data/content.json')]);
  } catch (e) {
    bootError(e);
    return;
  }
  const ctx = { B: balance._, C: content };

  const initial = createInitialState(newSeed(), ctx);
  initial.flags.savedExists = Save.hasSave();
  const store = createStore(ctx, initial);

  const world = createWorld(document.getElementById('world'), {
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  if (!world) {
    bootError('이 브라우저에서 WebGL을 시작할 수 없습니다.', 'webgl');
    return;
  }

  function persist(state) {
    if (state.phase === 'TITLE') return;
    Save.save(state);
  }

  // Device QA(?devqa=1) 전용 호스트 FSM 영수증 — dispatch 성공/실패 직후 before/after를 기록하고,
  // 설치된 QA 훅이 있으면 그쪽으로도 넘긴다. QA 미사용 시 게임 동작에 영향 없음.
  const qaHostReceipts = [];
  let qaHostReceiptSeq = 0;
  function qaStateId(s) {
    try {
      const r = s && s.rpg && s.rpg.dungeon ? s.rpg.dungeon.activeRun : null;
      return {
        phase: s && typeof s.phase === 'string' ? s.phase : null,
        runId: r && r.id != null ? String(r.id).slice(0, 128) : null,
        floor: r && Number.isFinite(Number(r.floor)) ? Number(r.floor) : null,
      };
    } catch { return { phase: null, runId: null, floor: null }; }
  }
  function noteHostDispatch(intent, ok, before, after) {
    try {
      const rec = {
        seq: ++qaHostReceiptSeq,
        source: 'main.dispatch',
        type: intent && typeof intent.type === 'string' ? intent.type : null,
        village: !!(intent && intent.village === true),
        floor: intent && intent.floor !== undefined && intent.floor !== null && Number.isFinite(Number(intent.floor)) ? Number(intent.floor) : null,
        ok: !!ok,
        before: before || qaStateId(store.state),
        after: after || qaStateId(store.state),
        at: Date.now(),
      };
      qaHostReceipts.push(rec);
      while (qaHostReceipts.length > 128) qaHostReceipts.shift();
      const qa = window.__DARKSALT_DEVQA__;
      if (qa && typeof qa.noteHostDispatch === 'function') qa.noteHostDispatch(rec);
    } catch { /* QA 통지 실패는 게임에 영향 없음 */ }
  }
  function getHostDispatchReceipts() {
    return qaHostReceipts.map((r) => ({ ...r, before: { ...r.before }, after: { ...r.after } }));
  }

  function dispatch(intent) {
    const st = store.state;
    if (intent.type === 'SET_HERO_CLASS') {
      const cls = ['warrior', 'mage', 'rogue', 'ranger'].includes(intent.value) ? intent.value : 'warrior';
      const st2 = store.state;
      if (!st2.rpg) st2.rpg = createInitialState(st2.seed || 1, ctx).rpg;
      const next = { ...st2, rpg: { ...st2.rpg, heroClass: cls } };
      store.set(next);
      persist(next);
      play('tap');
      return true;
    }
    if (intent.type === 'SET_HERO_NAME') {
      // Batch 5 — 모닥불 캐릭터 선택 화면의 모험자 이름(1~12자, 비면 '아셀')
      const raw = String(intent.value == null ? '' : intent.value).replace(/[<>]/g, '').trim().slice(0, 12);
      const nm = raw || '아셀';
      const st2 = store.state;
      if (!st2.rpg) st2.rpg = createInitialState(st2.seed || 1, ctx).rpg;
      const next = { ...st2, rpg: { ...st2.rpg, heroName: nm } };
      store.set(next);
      persist(next);
      return true;
    }
    if (intent.type === 'SET_HERO_GENDER') {
      // Batch 3 — 주인공 성별('M'|'F') 선택/전환. 2.5D 실사 스프라이트(남/여 4직업)가 즉시 바뀐다.
      const g = intent.value === 'F' ? 'F' : 'M';
      const st2 = store.state;
      if (!st2.rpg) st2.rpg = createInitialState(st2.seed || 1, ctx).rpg;
      const next = { ...st2, rpg: { ...st2.rpg, heroGender: g } };
      store.set(next);
      persist(next);
      play('tap');
      return true;
    }
    if (intent.type === 'SET_SFX') {
      const next = { ...st, settings: { ...st.settings, sfx: !!intent.value } };
      setEnabled(!!intent.value);
      store.set(next);
      persist(next);
      if (intent.value) play('tap');
      return true;
    }
    if (intent.type === 'CONTINUE') {
      const loaded = Save.load();
      let next = null;
      try {
        if (loaded) next = applyContinue(loaded, () => createInitialState(loaded.seed || 1, ctx).rpg, ctx);
      } catch {
        // 이어하기 실패는 명시적인 새 게임 요청이 아니다.
      }
      if (!next || next.phase === 'TITLE') {
        toast('저장된 진행을 읽지 못했습니다. 기존 저장은 그대로 남아 있습니다.');
        return false;
      }
      store.set(next);
      setEnabled(next.settings ? next.settings.sfx : true);
      // 이어하기 자체로 저장본을 덮지 않는다. 이후 정상 플레이부터 자동 저장한다.
      return true;
    }
    if (intent.type === 'RESTART') {
      Save.clear();
      store.set(createInitialState(newSeed(), ctx));
      return true;
    }
    const beforeId = qaStateId(st);
    const res = store.run(() => reduce(st, intent, ctx));
    if (!res.ok) {
      // v88 — 자동 시도(합동 콤보 등)의 실패는 silent 로 표시해 오류 토스트를 띄우지 않는다.
      if (!res.silent) { toast(res.reason || '지금은 할 수 없습니다.'); play('tap'); }
      noteHostDispatch(intent, false, beforeId, qaStateId(store.state));
      return false;
    }
    store.set(res.state);
    handleEffects(res.effects);
    persist(res.state);
    noteHostDispatch(intent, true, beforeId, qaStateId(store.state));
    return true;
  }

  setEnabled(initial.settings.sfx);
  mount({ ctx, store, dispatch, dom, world });
  document.getElementById('boot').hidden = true;
  // Batch 5 — iOS Safari 핀치 줌·더블탭 확대 차단 + visualViewport(100dvh) 캔버스 비율 동기화
  try {
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
    const syncViewport = () => {
      const vv = window.visualViewport;
      const h = vv ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--vvh', Math.round(h) + 'px');
      if (window.__SW && window.__SW.dungeon && window.__SW.dungeon.resize) { try { window.__SW.dungeon.resize(); } catch (e) { /* */ } }
    };
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', syncViewport); window.visualViewport.addEventListener('scroll', syncViewport); }
    window.addEventListener('resize', syncViewport);
    syncViewport();
  } catch (e) { /* 구형 브라우저 안전 */ }
  // Batch 5 — 첫 화면(이름 입력·직업 선택·모험 시작·이어하기/새 캐릭터) + v93 오프닝 트레일러 모달 계약
  try { initCharSelect({ dispatch, getState: () => store.state, subscribe: (fn) => store.subscribe(fn), play, toast }); } catch (e) { /* 선택 화면 실패 시 기존 타이틀 유지 */ }
  // v93 — 《꺼져가는 등불의 순례》 21:9 시네마틱 오프닝 트레일러(기존 36초 mp4 교체 · 독립 모듈이 모달 inert/포커스 계약까지 소유)
  try { initTrailerV93(); } catch (e) { /* 트레일러 초기화 실패 시 기존 화면 유지 */ }

  document.addEventListener('pointerdown', () => initAudio(), { once: true });

  const onResize = () => world.resize();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
  const ro = new ResizeObserver(onResize);
  ro.observe(document.getElementById('world'));

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      persist(store.state);
      suspend();
    } else {
      resume();
    }
  });
  window.addEventListener('beforeunload', () => persist(store.state));

  window.__SW = {
    get state() { return store.state; },
    ctx,
    dispatch,
    store,
    world,
    play,
    getHostDispatchReceipts,
    get dungeon() { return getDungeonEngine(); },
  };

  // 실기기 검증(Device QA) 옵트인 훅 — ?devqa=1 일 때만 로드(기본 OFF · 실패해도 게임 무영향).
  if (new URLSearchParams(location.search).get('devqa') === '1') {
    import('./dungeon/device_qa_hook_v1.js').then((m) => {
      try { m.installDeviceQaHook(); } catch (e) { /* QA 훅 실패는 게임에 영향을 주지 않는다 */ }
    }).catch(() => { /* noop */ });
  }
}


refreshBootCard();
main();
