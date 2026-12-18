// 상태 스키마·셀렉터·스토어. 게임 상태는 이 객체 하나(SSOT).
import { createRng } from './rng.js';
import { capacity, cargoWeight, seasonName, dayOf, monthOf, trustCapClamp } from './economy.js';
import { createRpgState } from './rpg/progression.js';

export const SAVE_KEY = 'sw:save:v1';

export function zeroCargo(goodOrder) {
  const o = {};
  for (const g of goodOrder) o[g] = 0;
  return o;
}

export function createInitialState(seed, ctx) {
  const { B, C } = ctx;
  return {
    v: 1,
    seed,
    rngState: seed >>> 0,
    phase: 'TITLE',
    turn: 1,
    city: 'arden',
    silver: B.start.silver,
    debt: B.start.debt,
    trust: B.rep.startTrust,
    awe: B.rep.startAwe,
    cargo: zeroCargo(C.goodOrder),
    warehouse: {},
    upgrades: [],
    escort: 0,
    rumors: [],
    rumorShop: [],
    shocks: [],
    depth: {},
    grudge: {},
    contract: null,
    offers: [],
    trip: null,
    dest: null,
    event: null,
    eventsThisTrip: 0,
    lastEventId: null,
    verdictLog: [],
    ledger: [],
    settledIds: [],
    brokeTurns: 0,
    settleChoice: null,
    settleResult: null,
    ending: null,
    // 파트너 진행도 — 다음 단계(레벨·스킬·장비·전투·의뢰)가 여기에 쌓인다. 비어 있어도 기본값으로 동작.
    partners: {},
    // 풀 RPG 상태 — 성장(경험치·스킬·호감도)·장비·의뢰·전투. 구세이브에는 없어도 기본값으로 동작.
    rpg: createRpgState(),
    settings: { sfx: true },
    flags: { tutorialSeen: false },
    startedAt: null,
  };
}

export function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

export function statusView(state, ctx) {
  const { B, C } = ctx;
  const cap = capacity(state, B);
  const load = cargoWeight(state, B);
  return {
    silver: state.silver,
    debt: state.debt,
    trust: state.trust,
    awe: state.awe,
    turn: state.turn,
    chapterTurns: B.chapter.turns,
    season: seasonName(state.turn, B),
    day: dayOf(state.turn, B),
    month: monthOf(state.turn, B),
    city: state.city,
    cityName: C.cities[state.city].name,
    capacity: cap,
    load,
    loadPct: cap ? load / cap : 0,
    phase: state.phase,
    upgrades: state.upgrades,
  };
}

export function pushLedger(state, line, entry = {}) {
  state.ledger.push({
    turn: state.turn,
    line,
    net: Math.round(entry.net || 0),
    city: entry.city || state.city,
    kind: entry.kind || 'trade',
  });
}

export function applyRep(state, dTrust, dAwe, B) {
  const [t, a] = trustCapClamp(state.trust + dTrust, state.awe + dAwe, B);
  state.trust = t;
  state.awe = a;
}

export function createStore(ctx, initial) {
  let state = initial;
  const listeners = new Set();
  let busy = false;
  return {
    get state() { return state; },
    set(newState) { state = newState; listeners.forEach((fn) => fn(state)); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** fsm.reduce 를 감싸 인플라이트 재진입을 막는다(연타 → 이중 정산 차단). */
    run(fn) {
      if (busy) return { ok: false, reason: '처리 중입니다.' };
      busy = true;
      try { return fn(); } finally { busy = false; }
    },
    newRng() { return createRng(state.rngState); },
    syncRng(rng) { state.rngState = rng.state(); },
  };
}
