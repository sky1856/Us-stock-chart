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
import { initCharSelect } from './charselect.js';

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

async function main() {
  let balance, content;
  try {
    [balance, content] = await Promise.all([loadJson('./data/balance.json'), loadJson('./data/content.json')]);
  } catch (e) {
    bootError(e);
    return;
  }
  const ctx = { B: balance._, C: content };

  const saved = Save.load();
  const initial = createInitialState(newSeed(), ctx);
  initial.flags.savedExists = !!saved;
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
      // 핫픽스 — 이어할 진행 저장이 없거나 시작 전(TITLE) 저장뿐이면 resume.js가 그대로 돌려줘 화면이 넘어가지 않는다.
      // 자동으로 RESTART(새 캐릭터 선택)로 폴백해 캐릭터 선택 화면이라도 반드시 열리게 한다.
      if (!loaded || loaded.phase === 'TITLE') {
        Save.clear();
        store.set(createInitialState(newSeed(), ctx));
        if (!loaded) toast('이어 읽을 장부가 없습니다.');
        return true;
      }
      // Batch 5 — Dot #139 보완: CONTINUE 전환은 resume.js 순수 함수가 맡는다.
      // ENDING 저장은 엔딩 화면을 그대로 열고, 진행 중 저장은 거점 마을로 이어한다(자산·화물·계약 필드 보존).
      const s2 = applyContinue(loaded, () => createInitialState(loaded.seed || 1, ctx).rpg);
      if (!s2 || s2.phase === 'TITLE') {
        Save.clear();
        store.set(createInitialState(newSeed(), ctx));
        return true;
      }
      store.set(s2);
      setEnabled(s2.settings ? s2.settings.sfx : true);
      // 의도된 전환 결과를 즉시 다시 저장해 재접속에도 같은 화면·필드가 유지된다.
      if (s2.phase === 'DUNGEON') persist(s2);
      return true;
    }
    if (intent.type === 'RESTART') {
      Save.clear();
      store.set(createInitialState(newSeed(), ctx));
      return true;
    }
    const res = store.run(() => reduce(st, intent, ctx));
    if (!res.ok) {
      toast(res.reason || '지금은 할 수 없습니다.');
      play('tap');
      return false;
    }
    store.set(res.state);
    handleEffects(res.effects);
    persist(res.state);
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
  // Batch 5 — 첫 진입 36초 자막 트레일러(Skip) + 디아2 모닥불 캐릭터 선택 화면
  try { initCharSelect({ dispatch, getState: () => store.state, subscribe: (fn) => store.subscribe(fn), play, toast, loadSave: Save.load }); } catch (e) { /* 선택 화면 실패 시 기존 타이틀 유지 */ }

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
    get dungeon() { return getDungeonEngine(); },
  };
}


main();
