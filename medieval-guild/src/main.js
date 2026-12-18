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

function bootError(err) {
  const b = document.getElementById('boot');
  if (!b) return;
  b.hidden = false;
  b.innerHTML = `<div class="sw-boot-card"><b>대륙을 펼 수 없습니다</b>
    <p>로컬 서버로 열어야 합니다. 저장소 폴더에서 <code>python3 -m http.server 8080</code> 실행 후
    <code>http://localhost:8080/medieval-guild/</code> 로 접속하세요.</p>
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
    bootError('이 브라우저에서 WebGL을 시작할 수 없습니다.');
    return;
  }

  function persist(state) {
    if (state.phase === 'TITLE') return;
    Save.save(state);
  }

  function dispatch(intent) {
    const st = store.state;
    if (intent.type === 'SET_HERO_CLASS') {
      const cls = ['warrior', 'mage', 'rogue'].includes(intent.value) ? intent.value : 'warrior';
      const st2 = store.state;
      if (!st2.rpg) st2.rpg = createInitialState(st2.seed || 1, ctx).rpg;
      const next = { ...st2, rpg: { ...st2.rpg, heroClass: cls } };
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
      const s2 = Save.load();
      if (!s2) { toast('이어 읽을 장부가 없습니다.'); return false; }
      // 던전 도중 새로고침된 세이브 → 안전하게 거점 마을로 복귀(장비·은화·서사는 보존)
      if (s2.phase === 'DUNGEON') {
        if (!s2.rpg) s2.rpg = createInitialState(s2.seed || 1, ctx).rpg;
        if (!s2.rpg.dungeon) s2.rpg.dungeon = DgRules.createDungeonState();
        s2.rpg.dungeon.activeRun = DgRules.createRun({ id: 'resume-' + s2.seed + '-' + s2.turn, origin: 'village', returnPhase: 'HUB', startedTurn: s2.turn });
        s2.rpg.dungeon.activeRun.floor = 0;
        s2.rpg.dungeon.activeRun.title = '아르덴 성 거점';
      }
      store.set(s2);
      setEnabled(s2.settings ? s2.settings.sfx : true);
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
