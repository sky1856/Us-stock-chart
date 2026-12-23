// device_qa_autoplay_v1.js — 《다크 솔트》 실기기 자동플레이(Autoplay) 하네스 v1.0
// #635 옵트인 측정기(device_qa_hook_v1.js) 위에서, 사람이 손대지 않고 실제 게임을 자동 수행한다.
//
//  · 진입: `?devqa=1&autoplay=1`(자동 시작) 또는 DEVQA 배지의 [자동 테스트 시작] 버튼(수동 시작).
//          ?autoplay=1 없이 배지 버튼을 누르지 않으면 이 모듈은 로드조차 되지 않는다(오버헤드 0 · 일반 유저 화면 무영향).
//  · 원칙(가짜 금지):
//      - 모든 행동은 정식 게임 경로만 쓴다 — 정식 FSM intent(dispatch), 엔진 입력 API(setMove / cast / dodge / setAutoHunt).
//        텔레포트·가짜 피해·가짜 처치·보상 직접 호출 없음. 엔진의 실제 cast()/dodge() 반환과 상태 변화만 receipt로 인정한다.
//      - 각 step은 실제 성공 조건(state·action receipt)을 확인한 뒤에만 다음으로 간다. 확인되지 않으면 pass가 아니다.
//      - pass라도 receiptId가 없으면 unknown으로 강등한다(주장 금지).
//      - 사용자가 언제든 cancel() 할 수 있고, 취소/실패/타임아웃은 status:'cancelled'|'failed'로 정직하게 기록한다.
//  · 격리(사용자 원본 보호):
//      - 새 임시 seed의 fresh state로 시작하고, 실행 중 SAVE_KEY 저장 쓰기는 임시 키로 우회(localStorage 리다이렉트)한다.
//      - 종료/취소/실패 시 원본 저장 슬롯(SAVE_KEY·.bak) 복구 + 이전 store.state 스냅샷 복원(멱등).
//  · 시나리오 수명주기: ASTRA #630 createDeviceQaScenarioRunner(plan)를 있는 그대로 사용한다.
//      timeout은 이 소스의 동결 AUTOPLAY_PLAN에서만 온다(URL·증거가 timeout을 공급하지 못한다).
//  · 결과 JSON 스키마: `darksalt.autoplay.report.v1` (MUSE #638 device_qa_autoplay_v1.mjs normalizeAutoplay 호환)
//      { schema, runId, attemptId, buildId, deviceId, scenarioId,
//        status:'idle'|'running'|'completed'|'failed'|'cancelled', cancelled:boolean,
//        endReason:string|null, durationMs:number, startedAtMs, endedAtMs,
//        steps:[ { id, index, outcome:'pass'|'fail'|'unknown'|'timeout'|'cancelled',
//                  receiptId:string|null, required:true, startedAtMs, endedAtMs, reason:string|null } ],
//        summary:{ steps, pass, fail, unknown, timeout, cancelled },
//        rawCaptureRef: { available, kind:'darksalt.devqa.report.v1', runId, buildId, buildExact:false, ... summary } | null,
//        attested:false, finalPass:false, mergeAllowed:false, authorized:false, ... }
//      #635 훅 보고서(report.autoplayReport)에도 이 보고서가 첨부되며, exportCombinedReportJson()은
//      `darksalt.devqa.combined.v1` { autoplayReport, devqaReport, provenance }를 내보낸다.
//      provenance = { render:{ runId }, build:{ value, exact } } — MUSE captureIdentityFromProvenance 입력과 같은 모양.

import { createDeviceQaScenarioRunner } from './astra_device_qa_scenario_runner_v1.mjs';
import { SAVE_KEY, createInitialState } from '../state.js';

export const AUTOPLAY_MODULE_ID = 'darksalt_device_qa_autoplay_v1';
export const AUTOPLAY_VERSION = '1.0.0';
export const AUTOPLAY_SCHEMA = 'darksalt.autoplay.report.v1';
export const AUTOPLAY_COMBINED_SCHEMA = 'darksalt.devqa.combined.v1';
export const AUTOPLAY_SCENARIO_ID = 'darksalt-autoplay-standard-v1';
export const AUTOPLAY_STEP_OUTCOMES = Object.freeze(['pass', 'fail', 'unknown', 'timeout', 'cancelled']);
export const AUTOPLAY_STATUSES = Object.freeze(['idle', 'running', 'completed', 'failed', 'cancelled']);
export const AUTOPLAY_MAX_STEPS = 128;

// 동결 시나리오 plan — id·timeoutMs는 이 소스에서만 온다(URL/증거 주입 불가).
// 표준 1차 시나리오: 시작 → 마을 → 1층 진입 → 이동/공격/스킬/물약/회피 → 기존 자동 사냥(자동 전투) 확인.
export const AUTOPLAY_PLAN = Object.freeze([
  Object.freeze({ id: 'world-ready', timeoutMs: 10000 }),
  Object.freeze({ id: 'start', timeoutMs: 6000 }),
  Object.freeze({ id: 'enter-village', timeoutMs: 12000 }),
  Object.freeze({ id: 'village-move', timeoutMs: 8000 }),
  Object.freeze({ id: 'enter-floor-1', timeoutMs: 15000 }),
  Object.freeze({ id: 'move', timeoutMs: 15000 }),
  Object.freeze({ id: 'attack', timeoutMs: 15000 }),
  Object.freeze({ id: 'skill', timeoutMs: 15000 }),
  Object.freeze({ id: 'potion', timeoutMs: 20000 }),
  Object.freeze({ id: 'dodge', timeoutMs: 10000 }),
  Object.freeze({ id: 'auto-combat', timeoutMs: 25000 }),
]);

const DEBUG_CACHE_MS = 200; // 무거운 engine.debug()는 초당 ~5회 이하로만 읽는다(FPS 계측 왜곡 방지)

export function isAutoplayRequested(search) {
  try {
    return new URLSearchParams(String(search == null ? '' : search)).get('autoplay') === '1';
  } catch {
    return false;
  }
}

const errText = (e) => String((e && e.message) || e || 'error').slice(0, 160);
const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
function cloneJson(v) {
  try { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); } catch { return undefined; }
}
function isoNow(env) {
  try { return new Date().toISOString(); } catch { return null; }
}
function shortStr(v, max = 120) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}
function token(v, max = 40) {
  const s = typeof v === 'string' ? v.replace(/[^A-Za-z0-9_.:-]+/g, '_') : '';
  return (s || 'na').slice(0, max);
}

/* ─────────────────────────────────────────────────────────────
 * 저장 격리 — 실행 중 원본 세이브 슬롯 쓰기를 임시 키로 우회하고,
 * 종료 시 원본 슬롯 값과 이전 store.state를 복구한다(실패해도 게임 무영향).
 * ───────────────────────────────────────────────────────────── */
export function createSaveIsolation(env = globalThis, options = {}) {
  const E = env || {};
  const saveKey = typeof options.saveKey === 'string' && options.saveKey ? options.saveKey : SAVE_KEY;
  const bakKey = saveKey + '.bak';
  const tempKey = saveKey + '.autoplay-temp';
  const info = {
    kind: 'local-storage-save-redirect', saveKey, tempKey, active: false,
    redirectedWrites: false, backupSaved: false, backupRestored: false,
    priorStateRestored: false, priorStatePresent: false, freshState: false, seed: null,
  };
  let active = false;
  let lsRef = null;
  let backup = null;
  let prevState = null;
  let patchRef = null;

  function getStorage() {
    try {
      const ls = E.localStorage;
      if (!ls || typeof ls.getItem !== 'function' || typeof ls.setItem !== 'function') return null;
      const probe = '__devqa_autoplay_probe__';
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    } catch { return null; }
  }
  function restoreKey(ls, k, v) {
    try {
      if (v === null || v === undefined) ls.removeItem(k);
      else ls.setItem(k, v);
    } catch { /* noop */ }
  }
  function patchStorage(ls) {
    // 1순위: Storage.prototype 메서드 패치(this === 우리 localStorage일 때만 우회) — 브라우저 WebIDL 객체 안전.
    const SP = E.Storage && E.Storage.prototype;
    if (SP && typeof SP.setItem === 'function' && typeof SP.removeItem === 'function'
      && SP.setItem !== ls.setItem && typeof ls.setItem === 'function') {
      // localStorage가 Storage.prototype을 상속하면 프로토타입 패치
      let inherits = false;
      try { inherits = ls instanceof E.Storage; } catch { inherits = false; }
      if (inherits) {
        try {
          const oSet = SP.setItem;
          const oRem = SP.removeItem;
          SP.setItem = function (k, v) {
            if (active && this === ls) {
              if (k === saveKey) return oSet.call(this, tempKey, v);
              if (k === bakKey) return undefined; // 백업 슬롯 쓰기는 무시(원본 .bak 보존)
            }
            return oSet.call(this, k, v);
          };
          SP.removeItem = function (k) {
            if (active && this === ls) {
              if (k === saveKey) return oRem.call(this, tempKey);
              if (k === bakKey) return undefined;
            }
            return oRem.call(this, k);
          };
          return { kind: 'prototype', target: SP, oSet, oRem };
        } catch { /* 아래 own 패치 시도 */ }
      }
    }
    // 2순위: 인스턴스 own 속성 패치(테스트의 평범한 객체 저장소).
    //  · 브라우저의 실제 Storage(WebIDL named property)에는 own 패치를 시도하지 않는다 — 실패 시 백업/복구만으로 격리한다.
    try {
      if (SP && typeof E.Storage === 'function' && ls instanceof E.Storage) return null;
      const rawSet = ls.setItem;
      const rawRem = ls.removeItem;
      const hadSetOwn = Object.prototype.hasOwnProperty.call(ls, 'setItem');
      const hadRemOwn = Object.prototype.hasOwnProperty.call(ls, 'removeItem');
      const oSet = (k, v) => rawSet.call(ls, k, v);
      const oRem = (k) => rawRem.call(ls, k);
      ls.setItem = function (k, v) {
        if (active) {
          if (k === saveKey) return oSet(tempKey, v);
          if (k === bakKey) return undefined;
        }
        return oSet(k, v);
      };
      ls.removeItem = function (k) {
        if (active) {
          if (k === saveKey) return oRem(tempKey);
          if (k === bakKey) return undefined;
        }
        return oRem(k);
      };
      return { kind: 'own', target: ls, oSet: rawSet, oRem: rawRem, hadSetOwn, hadRemOwn };
    } catch { return null; }
  }
  function unpatchStorage() {
    const p = patchRef; patchRef = null;
    if (!p) return;
    try {
      if (p.kind === 'prototype') { p.target.setItem = p.oSet; p.target.removeItem = p.oRem; }
      else {
        if (p.hadSetOwn) p.target.setItem = p.oSet; else delete p.target.setItem;
        if (p.hadRemOwn) p.target.removeItem = p.oRem; else delete p.target.removeItem;
      }
    } catch { /* noop */ }
  }

  function begin(store, seed) {
    if (active) return { ...info };
    info.seed = seed === undefined ? null : seed;
    try { prevState = store && store.state !== undefined ? cloneJson(store.state) : null; } catch { prevState = null; }
    info.priorStatePresent = prevState !== null && prevState !== undefined;
    const ls = getStorage();
    lsRef = ls;
    if (ls) {
      try { backup = { main: ls.getItem(saveKey), bak: ls.getItem(bakKey) }; info.backupSaved = true; } catch { backup = null; }
      try { ls.removeItem(tempKey); } catch { /* noop */ }
      patchRef = patchStorage(ls);
      info.redirectedWrites = !!patchRef;
    }
    active = true; info.active = true;
    return { ...info };
  }

  function end(store) {
    if (!active) return { ...info };
    active = false;
    unpatchStorage();
    const ls = lsRef; lsRef = null;
    if (ls) {
      try {
        if (backup) { restoreKey(ls, saveKey, backup.main); restoreKey(ls, bakKey, backup.bak); info.backupRestored = true; }
        else { restoreKey(ls, saveKey, null); restoreKey(ls, bakKey, null); }
        try { ls.removeItem(tempKey); } catch { /* noop */ }
      } catch { /* noop */ }
    }
    if (prevState !== null && prevState !== undefined && store && typeof store.set === 'function') {
      try { store.set(cloneJson(prevState)); info.priorStateRestored = true; } catch { /* noop */ }
    }
    info.active = false;
    backup = null; prevState = null;
    return { ...info };
  }

  function markFreshState(ok) { info.freshState = !!ok; return info; }
  function snapshot() { return { ...info }; }
  return Object.freeze({ begin, end, markFreshState, snapshot });
}

/* ─────────────────────────────────────────────────────────────
 * 기본 게임 어댑터 — main.js가 노출한 window.__SW만 사용한다(게임 파일 무수정).
 * ───────────────────────────────────────────────────────────── */
function defaultGameAdapter(env) {
  const E = env || {};
  const sw = E.__SW;
  if (!sw) return null;
  return {
    getState: () => sw.state,
    dispatch: (intent) => sw.dispatch(intent),
    getEngine: () => sw.dungeon || null,
    getCtx: () => sw.ctx || null,
    getStore: () => sw.store || null,
  };
}

function defaultNow(env) {
  const E = env || {};
  return () => {
    try {
      const p = E.performance;
      if (p && typeof p.now === 'function') return p.now();
    } catch { /* noop */ }
    try { return Date.now(); } catch { return 0; }
  };
}

/* ─────────────────────────────────────────────────────────────
 * 자동플레이 드라이버(호스트 주도 tick — 타이머 없음: 테스트/브라우저 공용)
 * ───────────────────────────────────────────────────────────── */
export function createDeviceQaAutoplay(env = globalThis, options = {}) {
  const E = env || {};
  const nowFn = typeof options.now === 'function' ? options.now : defaultNow(E);
  const game = options.game !== undefined ? options.game : defaultGameAdapter(E);
  const hook = options.hook !== undefined ? options.hook : (E.__DARKSALT_DEVQA__ || null);
  const createFresh = typeof options.createFreshState === 'function' ? options.createFreshState : null;
  const isolation = options.isolation !== undefined ? options.isolation : null;
  const seedOf = typeof options.seed === 'function' ? options.seed : null;
  const fixedSeed = options.seed !== undefined && typeof options.seed !== 'function' ? options.seed : null;

  let attemptSeq = 0;
  let run = null;
  let lastT = -1;
  let finishedReport = null;

  function clock() {
    let t = 0;
    try { t = Math.floor(Number(nowFn()) || 0); } catch { t = 0; }
    if (!Number.isFinite(t) || t < 0) t = 0;
    if (t < lastT) t = lastT;
    lastT = t;
    return t;
  }
  function getState() { try { return game && typeof game.getState === 'function' ? game.getState() : null; } catch { return null; } }
  function activeRunOf(st) { const dg = st && st.rpg && st.rpg.dungeon; return dg && dg.activeRun ? dg.activeRun : null; }
  function getEngine() { try { return game && typeof game.getEngine === 'function' ? game.getEngine() : null; } catch { return null; } }
  function dispatchIntent(intent) {
    try { return !!(game && typeof game.dispatch === 'function' && game.dispatch(intent)); } catch { return false; }
  }
  function readDebug(ctx, force) {
    const t = clock();
    if (!force && ctx && ctx.dbgCache && (t - ctx.dbgAt) < DEBUG_CACHE_MS) return ctx.dbgCache;
    let d = null;
    try { const e = getEngine(); d = e && typeof e.debug === 'function' ? e.debug() : null; } catch { d = null; }
    if (ctx) { ctx.dbgCache = d; ctx.dbgAt = t; }
    return d;
  }

  /* ── 브라우저 전용: 막는 오버레이(컷신·스토리 비트·1막 모달·튜토리얼)를 실제 UI 버튼 클릭으로 넘긴다 ── */
  function q(doc, sel) { try { return doc && typeof doc.querySelector === 'function' ? doc.querySelector(sel) : null; } catch { return null; } }
  function clickIf(el) {
    if (!el || typeof el.click !== 'function') return false;
    try { if (el.disabled === true) return false; el.click(); return true; } catch { return false; }
  }
  function dismissOverlays(ctx) {
    const doc = E.document;
    if (!doc || typeof doc.querySelector !== 'function') return 0;
    let n = 0;
    if (clickIf(q(doc, '#dgCutscene:not([hidden]) #dgCutSkip'))) n++;
    if (clickIf(q(doc, '#a1v48Cut:not([hidden]) #a1v48Skip'))) n++;
    if (clickIf(q(doc, '#dgTutSkip'))) n++;
    const dr = q(doc, '#dgDrawer:not([hidden]) .dg-dr-close');
    if (dr) { if (clickIf(dr)) n++; }
    const dm = q(doc, '#dgModal:not([hidden])');
    if (dm) {
      const el = dm.querySelector('[data-dg-act="beat-next"]:not([disabled])')
        || dm.querySelector('[data-dg-act="beat-choice"]:not([disabled])')
        || dm.querySelector('[data-dg-act="modal-close"]:not([disabled])')
        || dm.querySelector('button:not([disabled])');
      if (el) { if (clickIf(el)) n++; }
    }
    const am = q(doc, '#a1v48Modal:not([hidden])');
    if (am) {
      const el = am.querySelector('[data-a1="modal-close"]:not([disabled])')
        || am.querySelector('[data-a1="ending-close"]:not([disabled])')
        || am.querySelector('[data-a1="ending-next"]:not([disabled])')
        || am.querySelector('button:not([disabled])');
      if (el) { if (clickIf(el)) n++; }
    }
    const sh = q(doc, '#sheet:not([hidden])');
    if (sh) {
      const el = sh.querySelector('[data-sheet-close], .sheet-close, button');
      if (el) { if (clickIf(el)) n++; }
    }
    if (n && ctx) ctx.overlaysDismissed = (ctx.overlaysDismissed || 0) + n;
    return n;
  }

  function stopEngineInput() {
    try { const e = getEngine(); if (e && typeof e.setMove === 'function') e.setMove(0, 0); } catch { /* noop */ }
    try { const e = getEngine(); if (e && typeof e.setAutoHunt === 'function') e.setAutoHunt(false); } catch { /* noop */ }
  }

  function nearestEnemy(d) {
    if (!d || !d.player || !Array.isArray(d.enemies)) return null;
    let best = null;
    let bd = Infinity;
    for (const e of d.enemies) {
      if (!e || e.alive === false) continue;
      const dx = Number(e.x) - Number(d.player.x);
      const dz = Number(e.z) - Number(d.player.z);
      if (!Number.isFinite(dx) || !Number.isFinite(dz)) continue;
      const dist = Math.hypot(dx, dz);
      if (dist < bd) { bd = dist; best = { e, dx, dz, dist }; }
    }
    return best;
  }
  function moveToward(e, tgt) {
    if (!e || typeof e.setMove !== 'function' || !tgt) return false;
    const n = tgt.dist || 1;
    try { e.setMove(tgt.dx / n, tgt.dz / n); return true; } catch { return false; }
  }
  const pass = (receiptId) => ({ done: true, outcome: 'pass', receiptId: String(receiptId).slice(0, 120) });
  const fail = (reason) => ({ done: true, outcome: 'fail', reason: String(reason || 'failed').slice(0, 120) });
  const unknown = (reason) => ({ done: true, outcome: 'unknown', reason: String(reason || 'unknown').slice(0, 120) });
  const wait = () => ({ done: false });

  /* ── step handlers — 각 step은 실제 게임 경로 + 실제 receipt만 인정한다 ── */
  const HANDLERS = {
    'world-ready': {
      enter() { /* noop */ },
      check(ctx) {
        const st = getState();
        if (!st) return fail('state-unavailable');
        if (!game || typeof game.dispatch !== 'function') return fail('dispatch-unavailable');
        const e = getEngine();
        if (!e) return wait();
        const d = readDebug(ctx, true);
        if (!d) return wait();
        return pass('rcpt:world-ready:phase=' + token(st.phase) + ':hero=' + token(d.heroClass));
      },
    },
    'start': {
      enter(ctx) {
        const st = getState();
        ctx.startDispatched = false;
        if (st && st.phase === 'TITLE') ctx.startDispatched = dispatchIntent({ type: 'START_GAME' });
      },
      check(ctx) {
        dismissOverlays(ctx);
        const st = getState();
        if (!st) return wait();
        if (st.phase !== 'TITLE') return pass('rcpt:start:fsm:START_GAME=ok:phase=' + token(st.phase));
        if (!ctx.startDispatched) ctx.startDispatched = dispatchIntent({ type: 'START_GAME' });
        return wait();
      },
    },
    'enter-village': {
      enter() { /* noop */ },
      check(ctx) {
        dismissOverlays(ctx);
        const st = getState();
        if (!st) return wait();
        if (st.phase === 'HUB' || st.phase === 'MARKET' || st.phase === 'ROUTE') { dispatchIntent({ type: 'ENTER_DUNGEON', village: true }); return wait(); }
        if (st.phase !== 'DUNGEON') return wait();
        const run0 = activeRunOf(st);
        if (!run0) return wait();
        if (run0.floor !== 0) return fail('unexpected-floor:' + String(run0.floor));
        const d = readDebug(ctx);
        if (!d || !d.active || d.floor !== 0) return wait();
        if (d.frozen) return wait();
        if (d.died) return fail('player-defeated');
        return pass('rcpt:enter-village:fsm:ENTER_DUNGEON:village:run=' + token(run0.id) + ':floor=0');
      },
    },
    'village-move': {
      enter(ctx) {
        const e = getEngine();
        let p = null;
        try { p = e && typeof e.playerPos === 'function' ? e.playerPos() : null; } catch { p = null; }
        ctx.moveStart = p || (readDebug(ctx, true) || {}).player || null;
        try { if (e && typeof e.setMove === 'function') e.setMove(0.9, 0.25); } catch { /* noop */ }
      },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) return wait();
        if (d.died) return fail('player-defeated');
        if (d.frozen) return wait();
        const p = d.player;
        if (!p || !ctx.moveStart) return wait();
        const delta = Math.hypot(Number(p.x) - Number(ctx.moveStart.x), Number(p.z) - Number(ctx.moveStart.z));
        if (delta >= 0.35) {
          try { getEngine().setMove(0, 0); } catch { /* noop */ }
          return pass('rcpt:village-move:input:setMove:delta=' + delta.toFixed(2) + 'm');
        }
        return wait();
      },
    },
    'enter-floor-1': {
      enter(ctx) { ctx.warpOk = dispatchIntent({ type: 'DUNGEON_WARP', floor: 1 }); },
      check(ctx) {
        dismissOverlays(ctx);
        const st = getState();
        if (!st) return wait();
        const run1 = activeRunOf(st);
        if (st.phase !== 'DUNGEON' || !run1 || run1.floor !== 1) {
          if (!ctx.warpOk) ctx.warpOk = dispatchIntent({ type: 'DUNGEON_WARP', floor: 1 });
          return wait();
        }
        const d = readDebug(ctx);
        if (!d || !d.active) return wait();
        if (d.died) return fail('player-defeated');
        if (d.floor !== 1) return wait();
        if (d.frozen) return wait();
        const alive = Array.isArray(d.enemies) ? d.enemies.filter((e) => e && e.alive !== false).length : 0;
        if (alive < 1) return wait();
        return pass('rcpt:enter-floor-1:fsm:DUNGEON_WARP:floor=1:run=' + token(run1.id) + ':enemies=' + alive);
      },
    },
    'move': {
      enter(ctx) {
        const d = readDebug(ctx, true);
        ctx.moveStart = d && d.player ? { x: d.player.x, z: d.player.z } : null;
      },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) return wait();
        if (d.died) return fail('player-defeated');
        if (d.frozen) return wait();
        const tgt = nearestEnemy(d);
        if (!tgt) return wait();
        const e = getEngine();
        const moved = (ctx.moveStart && d.player) ? Math.hypot(d.player.x - ctx.moveStart.x, d.player.z - ctx.moveStart.z) : 0;
        if (moved >= 0.5) {
          try { e.setMove(0, 0); } catch { /* noop */ }
          return pass('rcpt:move:input:setMove:delta=' + moved.toFixed(2) + 'm:dist=' + tgt.dist.toFixed(2));
        }
        if (tgt.dist <= 1.9) {
          try { e.setMove(0, 0); } catch { /* noop */ }
          return pass('rcpt:move:input:setMove:engage:dist=' + tgt.dist.toFixed(2));
        }
        moveToward(e, tgt);
        return wait();
      },
    },
    'attack': {
      enter() { /* noop */ },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) return wait();
        if (d.died) return fail('player-defeated');
        if (d.frozen) return wait();
        const tgt = nearestEnemy(d);
        if (!tgt) return wait();
        const e = getEngine();
        const ranged = d.heroClass === 'ranger' || d.heroClass === 'mage';
        const reach = ranged ? 7.0 : 2.3;
        if (tgt.dist > reach) { moveToward(e, tgt); return wait(); }
        try { e.setMove(0, 0); } catch { /* noop */ }
        const before = d;
        let res = null;
        try { res = e.cast('attack'); } catch { res = null; }
        if (!res || res.ok !== true) return wait();
        const after = readDebug(ctx, true);
        if (!after || !after.rt || !after.rt.cds) return wait();
        const cd = after.rt.cds.attack;
        const cdBefore = before.rt && before.rt.cds ? before.rt.cds.attack : undefined;
        if (typeof cd === 'number' && cd > numOr(after.time, 0) + 1e-6 && (typeof cdBefore !== 'number' || cd > cdBefore)) {
          return pass('rcpt:attack:engine.cast=ok:cds=' + cd.toFixed(2) + ':t=' + numOr(after.time, 0).toFixed(2));
        }
        return wait();
      },
    },
    'skill': {
      enter() { /* noop */ },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) return wait();
        if (d.died) return fail('player-defeated');
        if (d.frozen) return wait();
        const ids = Array.isArray(d.classSkills) ? d.classSkills.filter((x) => typeof x === 'string' && x && x !== 'attack') : [];
        if (!ids.length) return fail('no-class-skill');
        const e = getEngine();
        const tgt = nearestEnemy(d);
        const ranged = d.heroClass === 'ranger' || d.heroClass === 'mage';
        if (tgt) {
          const reach = ranged ? 7.5 : 2.6;
          if (tgt.dist > reach) { moveToward(e, tgt); return wait(); }
          try { e.setMove(0, 0); } catch { /* noop */ }
        }
        const before = d;
        for (const id of ids) {
          let res = null;
          try { res = e.cast(id); } catch { res = null; }
          if (res && res.ok === true) {
            const after = readDebug(ctx, true);
            if (!after || !after.rt || !after.rt.cds) return wait();
            const cd = after.rt.cds[id];
            const cdBefore = before.rt && before.rt.cds ? before.rt.cds[id] : undefined;
            if (typeof cd === 'number' && cd > numOr(after.time, 0) + 1e-6 && (typeof cdBefore !== 'number' || cd > cdBefore)) {
              return pass('rcpt:skill:engine.cast=' + token(id) + ':cds=' + cd.toFixed(2) + ':t=' + numOr(after.time, 0).toFixed(2));
            }
            return wait();
          }
        }
        return wait();
      },
    },
    'potion': {
      enter(ctx) {
        const d = readDebug(ctx, true);
        const run = activeRunOf(getState());
        ctx.potionBase = {
          hpPot: (d && d.rt && d.rt.potions && typeof d.rt.potions.hp === 'number') ? d.rt.potions.hp : null,
          used: run ? (Number(run.potionsUsed) || 0) : 0,
        };
      },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) return wait();
        if (d.died) return fail('player-defeated');
        if (d.frozen) return wait();
        const e = getEngine();
        const base = ctx.potionBase || { hpPot: null, used: 0 };
        const hpPotNow = (d.rt && d.rt.potions) ? d.rt.potions.hp : null;
        const runNow = activeRunOf(getState());
        const usedNow = runNow ? (Number(runNow.potionsUsed) || 0) : 0;
        if (hpPotNow !== null && base.hpPot !== null && hpPotNow < base.hpPot && usedNow > base.used) {
          return pass('rcpt:potion:engine.cast=potion_hp:potions.hp=' + base.hpPot + '->' + hpPotNow + ':run.potionsUsed=' + usedNow);
        }
        const hp = d.player ? d.player.hp : null;
        const maxHp = d.player ? d.player.maxHp : null;
        if (typeof hp === 'number' && typeof maxHp === 'number' && hp < maxHp) {
          let res = null;
          try { res = e.cast('potion_hp'); } catch { res = null; }
          if (res && res.ok === true) {
            const after = readDebug(ctx, true);
            const afterRun = activeRunOf(getState());
            const aPot = (after && after.rt && after.rt.potions) ? after.rt.potions.hp : null;
            const aUsed = afterRun ? (Number(afterRun.potionsUsed) || 0) : 0;
            if (aPot !== null && base.hpPot !== null && aPot < base.hpPot && aUsed > base.used) {
              return pass('rcpt:potion:engine.cast=potion_hp:potions.hp=' + base.hpPot + '->' + aPot + ':run.potionsUsed=' + aUsed);
            }
          }
          return wait();
        }
        // 만혈 상태 — 가짜 피해 없이 실제 적에게 맞으러 접근한다(피격은 엔진·FSM이 처리).
        const tgt = nearestEnemy(d);
        if (tgt) {
          if (tgt.dist > 1.6) moveToward(e, tgt);
          else { try { e.setMove(0, 0); } catch { /* noop */ } }
        }
        return wait();
      },
    },
    'dodge': {
      enter(ctx) { ctx.dodgeAttempted = false; },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) return wait();
        if (d.died) return fail('player-defeated');
        if (d.frozen) return wait();
        const e = getEngine();
        if (!ctx.dodgeAttempted) {
          let ok = false;
          try { ok = e.dodge() === true; } catch { ok = false; }
          if (!ok) return wait();
          ctx.dodgeAttempted = true;
          const after = readDebug(ctx, true);
          if (!after) return wait();
          const ev = (after.rolling === true) || (numOr(after.dodgeReady, 0) > 0) || (numOr(after.invuln, 0) > 0);
          if (ev) {
            return pass('rcpt:dodge:engine.dodge=ok:rolling=' + (after.rolling === true) + ':cd=' + numOr(after.dodgeReady, 0).toFixed(2) + ':invuln=' + numOr(after.invuln, 0).toFixed(2));
          }
          return wait();
        }
        const after = readDebug(ctx, true);
        if (after && ((after.rolling === true) || numOr(after.dodgeReady, 0) > 0)) {
          return pass('rcpt:dodge:engine.dodge=ok:cd=' + numOr(after.dodgeReady, 0).toFixed(2));
        }
        return wait();
      },
    },
    'auto-combat': {
      enter(ctx) {
        const run = activeRunOf(getState());
        ctx.killBase = run ? (Number(run.killed) || 0) : 0;
        let ok = false;
        try { const e = getEngine(); ok = (e && typeof e.setAutoHunt === 'function' && e.setAutoHunt(true) === true); } catch { ok = false; }
        ctx.autoHuntOn = ok;
      },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) return wait();
        if (d.died) { try { getEngine().setAutoHunt(false); } catch { /* noop */ } return fail('player-defeated'); }
        if (d.frozen) return wait();
        if (!ctx.autoHuntOn) {
          try { const e = getEngine(); ctx.autoHuntOn = (e && typeof e.setAutoHunt === 'function' && e.setAutoHunt(true) === true); } catch { ctx.autoHuntOn = false; }
          return wait();
        }
        const run = activeRunOf(getState());
        const killed = run ? (Number(run.killed) || 0) : 0;
        if (killed > ctx.killBase) {
          try { getEngine().setAutoHunt(false); } catch { /* noop */ }
          return pass('rcpt:auto-combat:engine.setAutoHunt=true:fsm:DUNGEON_KILL:killed=' + ctx.killBase + '->' + killed);
        }
        return wait();
      },
    },
  };

  /* ── 보고서 ── */
  function buildRawCaptureRef(hr) {
    if (!hr || typeof hr !== 'object') return null;
    const render = hr.render || {};
    const bt = hr.buildMeta || {};
    const ft = hr.frameTiming || {};
    const cls = hr.classification || {};
    const sess = hr.session || {};
    const sum = ft.session || {};
    return {
      available: true,
      kind: 'darksalt.devqa.report.v1',
      schema: shortStr(hr.schema, 64),
      hookId: shortStr(hr.hook && hr.hook.id, 64),
      hookVersion: shortStr(hr.hook && hr.hook.version, 24),
      capturedAt: shortStr(hr.generatedAt, 48),
      runId: shortStr(render.runId, 128),
      buildId: shortStr(bt.value, 128),
      buildExact: bt.exact === true,
      sessionId: shortStr(sess.sessionId, 128),
      deviceId: shortStr(hr.policy && hr.policy.device, 64),
      deviceClass: shortStr(hr.device && hr.device.deviceClass, 32),
      classificationStatus: shortStr(cls.status, 32),
      attested: false,
      summary: {
        samples: numOr(ft.samples, numOr(sum.samples, 0)),
        durationMs: numOr(ft.observedMs, numOr(sum.durationMs, 0)),
        meanFps: numOr(ft.meanFps, null),
        coverage: numOr(sess.coverage, null),
        activeRenderFrames: numOr(render.activeRenderFrames, 0),
        renderer: shortStr(render.renderer, 120),
        scenariosObserved: Array.isArray(render.scenariosObserved) ? render.scenariosObserved.filter((s) => typeof s === 'string').slice(0, 4) : [],
        drawFailures: numOr(render.drawFailed, 0),
        contextLost: hr.gaps ? numOr(hr.gaps.contextLost, 0) : 0,
        recoveryStatus: hr.recovery ? (hr.recovery.status || null) : null,
        memorySupported: !!(hr.memory && hr.memory.supported),
        gpuSupported: !!(hr.gpuTiming && hr.gpuTiming.supported),
      },
    };
  }
  function captureFromHookReport(hr) {
    if (!hr || typeof hr !== 'object') return null;
    return {
      runId: shortStr(hr.render && hr.render.runId, 128),
      buildId: shortStr(hr.buildMeta && hr.buildMeta.value, 128),
      buildExact: !!(hr.buildMeta && hr.buildMeta.exact === true),
      deviceId: shortStr(hr.policy && hr.policy.device, 64),
    };
  }
  function summaryOf(steps) {
    const s = { steps: steps.length, pass: 0, fail: 0, unknown: 0, timeout: 0, cancelled: 0 };
    for (const x of steps) s[x.outcome] = (s[x.outcome] || 0) + 1;
    return s;
  }
  function buildReportBody(ctx, rawRef) {
    const running = ctx.phase === 'running';
    const steps = ctx.steps.map((s) => ({
      id: s.id, index: s.index, outcome: s.outcome, receiptId: s.receiptId, required: true,
      startedAtMs: s.startedAtMs, endedAtMs: s.endedAtMs, reason: s.reason,
    }));
    const capRunId = (rawRef && rawRef.runId) || ctx.captureRunId || null;
    const buildId = (rawRef && rawRef.buildId) || ctx.hookBuildId || null;
    const deviceId = (rawRef && rawRef.deviceId) || ctx.hookDeviceId || null;
    const sum = summaryOf(steps);
    return {
      schema: AUTOPLAY_SCHEMA,
      module: AUTOPLAY_MODULE_ID,
      version: AUTOPLAY_VERSION,
      generatedAt: isoNow(E),
      attested: false, finalPass: false, mergeAllowed: false, authorized: false,
      runId: capRunId || ctx.attemptId,
      attemptId: ctx.attemptId,
      buildId,
      deviceId,
      scenarioId: AUTOPLAY_SCENARIO_ID,
      status: running ? 'running' : ctx.status,
      cancelled: !!ctx.cancelled,
      endReason: running ? null : (ctx.endReason || null),
      durationMs: running ? Math.max(0, clock() - ctx.tStart) : Math.max(0, ctx.durationMs),
      startedAtMs: ctx.tStart,
      endedAtMs: running ? null : ctx.tEnd,
      seed: ctx.seed,
      isolation: ctx.isolationInfo ? { ...ctx.isolationInfo, freshState: !!(ctx.isolationInfo.freshState || ctx.freshStateApplied), seed: ctx.seed } : (ctx.freshStateApplied ? { kind: 'state-only', freshState: true, seed: ctx.seed } : null),
      activeStepId: (running && ctx.active) ? ctx.active.id : null,
      steps,
      summary: sum,
      overlaysDismissed: ctx.overlaysDismissed || 0,
      rawCaptureRef: rawRef || null,
      plan: AUTOPLAY_PLAN.map((p) => ({ id: p.id, timeoutMs: p.timeoutMs })),
      notes: [
        'attested:false — 이 보고서는 실기기 하드웨어 증명이 아니다. status:completed는 "모든 step이 실제 receipt와 함께 완료됨"을 뜻하며 통과·승인(finalPass)이 아니다.',
        'pass step은 정식 FSM intent·엔진 입력 API(cast/dodge/setMove/setAutoHunt)의 실제 반환과 상태 변화를 receiptId로 확인한 것만 기록한다. receipt 없는 완료 주장은 unknown으로 강등한다.',
        '실패·타임아웃·취소는 status:failed|cancelled와 steps[].outcome(fail|timeout|cancelled|unknown)으로 정직하게 분리한다.',
        '자동플레이는 fresh 임시 seed 상태에서 시작하며 실행 중 SAVE_KEY 쓰기를 임시 키로 우회하고 종료 시 원본 저장 슬롯과 이전 state를 복구한다(사용자 원본 진행도·자산 무변경).',
        'rawCaptureRef는 #635 device_qa_hook_v1.js 보고서(render.runId·buildMeta·classification·frameTiming 요약)를 가리킨다. build는 host-reported 참고값이며 exact:false다.',
      ],
    };
  }
  function peekHookReport() {
    try { if (hook && typeof hook.getReport === 'function') return hook.getReport(); } catch { /* noop */ }
    return null;
  }
  function idleReport() {
    const hr = peekHookReport();
    const rawRef = hr ? buildRawCaptureRef(hr) : null;
    const cap = captureFromHookReport(hr);
    return {
      schema: AUTOPLAY_SCHEMA, module: AUTOPLAY_MODULE_ID, version: AUTOPLAY_VERSION, generatedAt: isoNow(E),
      attested: false, finalPass: false, mergeAllowed: false, authorized: false,
      runId: (cap && cap.runId) || 'autoplay-idle', attemptId: null,
      buildId: (cap && cap.buildId) || null, deviceId: (cap && cap.deviceId) || null,
      scenarioId: AUTOPLAY_SCENARIO_ID,
      status: 'idle', cancelled: false, endReason: null, durationMs: 0,
      startedAtMs: null, endedAtMs: null, seed: null, isolation: null, activeStepId: null,
      steps: [], summary: summaryOf([]), overlaysDismissed: 0, rawCaptureRef: rawRef,
      plan: AUTOPLAY_PLAN.map((p) => ({ id: p.id, timeoutMs: p.timeoutMs })),
      notes: ['아직 자동플레이가 시작되지 않았습니다(status:idle). attested:false · finalPass:false.'],
    };
  }

  function beginStep(ctx, t) {
    const snap = ctx.runner.snapshot();
    if (snap.state !== 'ready') return false;
    const idx = snap.records.length;
    const def = AUTOPLAY_PLAN[idx];
    if (!def) return false;
    const tk = ctx.runner.begin(t);
    if (!tk || tk.id !== def.id) return false;
    ctx.token = tk; ctx.stepIndex = idx; ctx.stepStartedAt = t;
    ctx.active = { id: def.id, index: idx, startedAt: t };
    const h = HANDLERS[def.id];
    if (h && typeof h.enter === 'function') {
      try { h.enter(ctx, t); } catch (e) { ctx.enterError = errText(e); }
    }
    return true;
  }
  function absorbRecord(ctx, t) {
    const snap = ctx.runner.snapshot();
    if (snap.records.length <= ctx.steps.length) return false;
    const rec = snap.records[snap.records.length - 1];
    const outcome = AUTOPLAY_STEP_OUTCOMES.includes(rec.outcome) ? rec.outcome : 'unknown';
    const startedAt = ctx.stepStartedAt === null ? t : ctx.stepStartedAt;
    const endedAt = startedAt + Math.max(0, Math.floor(numOr(rec.elapsedMs, t - startedAt)));
    let receiptId = null;
    let reason = null;
    if (outcome === 'pass') {
      receiptId = (typeof rec.reference === 'string' && rec.reference) ? rec.reference : null;
      if (!receiptId) reason = 'missing-receipt';
    } else if (outcome === 'cancelled') {
      reason = ctx.cancelReason || 'cancelled-by-user';
    } else if (outcome === 'timeout') {
      reason = 'timeout';
    } else {
      reason = (typeof rec.reference === 'string' && rec.reference) ? rec.reference : outcome;
    }
    ctx.steps.push({
      id: rec.id, index: ctx.steps.length,
      outcome: receiptId || outcome !== 'pass' ? outcome : 'unknown',
      receiptId, startedAtMs: startedAt, endedAtMs: endedAt, reason,
    });
    ctx.token = null; ctx.active = null; ctx.stepStartedAt = null; ctx.enterError = null;
    return true;
  }
  function finalize(kind, endReason) {
    if (!run || run.phase !== 'running') return;
    const ctx = run;
    const t = clock();
    ctx.phase = 'finished';
    ctx.status = kind;
    ctx.endReason = endReason || kind;
    ctx.cancelled = kind === 'cancelled';
    ctx.tEnd = t;
    ctx.durationMs = Math.max(0, t - ctx.tStart);
    // 엔진 입력 정리(멱등)
    try { stopEngineInput(); } catch { /* noop */ }
    // 저장 격리 해제 + 이전 상태 복원(원본 슬롯 복구 · 멱등)
    try {
      if (isolation && typeof isolation.end === 'function') {
        const store = game && typeof game.getStore === 'function' ? game.getStore() : null;
        ctx.isolationEnd = isolation.end(store);
        if (ctx.isolationInfo && ctx.isolationEnd) ctx.isolationInfo = { ...ctx.isolationInfo, ...ctx.isolationEnd };
      }
    } catch (e) { ctx.isolationEndError = errText(e); }
    // 훅 보고서에 첨부될 스냅샷을 먼저 캐시(재귀 방지)
    ctx.attachable = buildReportBody(ctx, null);
    let rawRef = null;
    try {
      const hr = peekHookReport();
      if (hr) rawRef = buildRawCaptureRef(hr);
    } catch { rawRef = null; }
    ctx.finalReport = buildReportBody(ctx, rawRef);
    ctx.attachable = ctx.finalReport;
    finishedReport = ctx.finalReport;
    try { if (typeof options.onFinish === 'function') options.onFinish(cloneJson(ctx.finalReport)); } catch { /* noop */ }
  }

  function createRunCtx(t) {
    attemptSeq += 1;
    let seed = null;
    if (seedOf) { try { seed = (Number(seedOf(attemptSeq)) >>> 0) || 1; } catch { seed = null; } }
    if (seed === null && fixedSeed !== null) seed = (Number(fixedSeed) >>> 0) || 1;
    if (seed === null) seed = ((Date.now() ^ Math.imul(attemptSeq, 2654435761)) >>> 0) || 1;
    const runner = createDeviceQaScenarioRunner(AUTOPLAY_PLAN);
    const ctx = {
      attemptId: 'autoplay-' + attemptSeq + '-' + seed,
      seed, runner, tStart: t, tEnd: null, durationMs: 0,
      phase: 'running', status: 'running', cancelled: false, endReason: null, cancelReason: null,
      token: null, stepIndex: -1, stepStartedAt: null, active: null, steps: [],
      overlaysDismissed: 0, dbgCache: null, dbgAt: -100000,
      captureRunId: null, hookBuildId: null, hookDeviceId: null,
      isolationInfo: null, isolationEnd: null, attachable: null, finalReport: null,
    };
    // 훅 보고서 신원(있으면) — report identity.runId는 #635 render.runId와 같은 값을 쓴다(MUSE 병합 대조용).
    try {
      const hr = peekHookReport();
      const cap = captureFromHookReport(hr);
      if (cap) { ctx.captureRunId = cap.runId; ctx.hookBuildId = cap.buildId; ctx.hookDeviceId = cap.deviceId; }
    } catch { /* noop */ }
    return ctx;
  }

  /* ── 공개 API ── */
  function start() {
    const t = clock();
    if (run && run.phase === 'running') {
      return { started: false, alreadyRunning: true, attemptId: run.attemptId, status: 'running' };
    }
    if (!game || typeof game.getState !== 'function' || typeof game.dispatch !== 'function') {
      return { started: false, reason: 'game-api-unavailable', status: 'idle' };
    }
    const ctx = createRunCtx(t);
    run = ctx;
    finishedReport = null;
    // 1) 저장 격리 begin (원본 스냅샷 확보)
    if (isolation && typeof isolation.begin === 'function') {
      try {
        const store = game && typeof game.getStore === 'function' ? game.getStore() : null;
        ctx.isolationInfo = isolation.begin(store, ctx.seed);
      } catch (e) { ctx.isolationError = errText(e); ctx.isolationInfo = null; }
    }
    // 2) fresh 임시 상태로 교체(사용자 진행도와 분리)
    try {
      if (createFresh) {
        const store = game && typeof game.getStore === 'function' ? game.getStore() : null;
        const fresh = createFresh(ctx.seed, game && typeof game.getCtx === 'function' ? game.getCtx() : null);
        if (fresh && store && typeof store.set === 'function') {
          store.set(fresh);
          ctx.freshStateApplied = true;
          if (isolation && typeof isolation.markFreshState === 'function') isolation.markFreshState(true);
          ctx.isolationInfo = { ...(ctx.isolationInfo || { kind: 'state-only' }), freshState: true, seed: ctx.seed };
        }
      }
    } catch (e) { ctx.freshStateError = errText(e); }
    return { started: true, alreadyRunning: false, attemptId: ctx.attemptId, runId: ctx.captureRunId || ctx.attemptId, status: 'running' };
  }

  function tick() {
    if (!run || run.phase !== 'running') return snapshot();
    const ctx = run;
    const t = clock();
    try {
      if (!ctx.token) {
        const snap = ctx.runner.snapshot();
        if (snap.state === 'ready') beginStep(ctx, t);
        else if (snap.state === 'completed') { finalize('completed', 'all-steps-passed'); return snapshot(); }
        else if (snap.state === 'blocked') { finalize('failed', blockedEndReason(ctx)); return snapshot(); }
        else if (snap.state === 'cancelled') { finalize('cancelled', ctx.cancelReason || 'cancelled-by-user'); return snapshot(); }
        else return snapshot();
      }
      if (ctx.token) {
        const timedOut = ctx.runner.tick(t);
        if (timedOut) {
          absorbRecord(ctx, t);
          finalize('failed', 'step-timeout');
          return snapshot();
        }
        const h = HANDLERS[ctx.active ? ctx.active.id : ''];
        let result = null;
        if (h && typeof h.check === 'function') {
          try { result = h.check(ctx, t); } catch (e) { result = unknown('handler-error:' + errText(e)); }
        }
        if (result && result.done) {
          let outcome = result.outcome || (result.ok ? 'pass' : 'fail');
          if (!AUTOPLAY_STEP_OUTCOMES.includes(outcome) || outcome === 'timeout' || outcome === 'cancelled') outcome = 'unknown';
          let reference = null;
          if (outcome === 'pass') {
            reference = (typeof result.receiptId === 'string' && result.receiptId) ? result.receiptId : null;
            if (!reference) { outcome = 'unknown'; reference = 'missing-receipt'; }
          } else if (outcome === 'unknown') {
            reference = (typeof result.reason === 'string' && result.reason) ? ('unknown:' + result.reason).slice(0, 120) : 'unknown';
          } else {
            reference = (typeof result.reason === 'string' && result.reason) ? result.reason : 'step-failed';
          }
          const rOutcome = outcome === 'pass' ? 'pass' : (outcome === 'unknown' ? 'unknown' : 'fail');
          let settled = false;
          try { settled = ctx.runner.finish(ctx.token, t, rOutcome, reference); } catch { settled = false; }
          if (settled) {
            const added = absorbRecord(ctx, t);
            if (added) {
              const last = ctx.steps[ctx.steps.length - 1];
              const snap2 = ctx.runner.snapshot();
              if (snap2.state === 'completed') finalize('completed', 'all-steps-passed');
              else if (snap2.state === 'blocked') finalize('failed', 'step-' + last.outcome);
              else if (snap2.state === 'cancelled') finalize('cancelled', ctx.cancelReason || 'cancelled-by-user');
            }
          }
        }
      }
    } catch (e) {
      try { ctx.lastTickError = errText(e); } catch { /* noop */ }
    }
    return snapshot();
  }
  function blockedEndReason(ctx) {
    const last = ctx.steps[ctx.steps.length - 1];
    if (!last) return 'blocked';
    return 'step-' + last.outcome;
  }

  function cancel(reasonText) {
    if (!run || run.phase !== 'running') return false;
    const ctx = run;
    const t = clock();
    const before = ctx.runner.snapshot();
    let ok = false;
    try { ok = ctx.runner.cancel(t); } catch { ok = false; }
    if (!ok) return false;
    ctx.cancelReason = (typeof reasonText === 'string' && reasonText) ? reasonText.slice(0, 120) : 'cancelled-by-user';
    if (before.state === 'running' && ctx.steps.length < ctx.runner.snapshot().records.length) {
      absorbRecord(ctx, t);
    }
    finalize('cancelled', ctx.cancelReason);
    return true;
  }

  function getReport() {
    if (run) {
      if (run.phase === 'running') {
        const rawRef = (() => { try { const hr = peekHookReport(); return hr ? buildRawCaptureRef(hr) : null; } catch { return null; } })();
        return cloneJson(buildReportBody(run, rawRef));
      }
      if (run.finalReport) return cloneJson(run.finalReport);
    }
    return cloneJson(idleReport());
  }
  // #635 훅 보고서에 첨부할 스냅샷 — 훅을 다시 호출하지 않는다(재귀 방지).
  function getAttachableReport() {
    try {
      if (run && run.attachable) return cloneJson(run.attachable);
      if (run && run.phase === 'running') return cloneJson(buildReportBody(run, null));
    } catch { /* noop */ }
    return null;
  }
  function exportCombinedReportJson() {
    const autoplayReport = getReport();
    let devqaReport = null;
    try { devqaReport = hook && typeof hook.getReport === 'function' ? hook.getReport() : null; } catch { devqaReport = null; }
    let provenance = null;
    if (devqaReport) {
      provenance = {
        render: { runId: (devqaReport.render && devqaReport.render.runId) || null },
        build: { value: (devqaReport.buildMeta && devqaReport.buildMeta.value) || null, exact: !!(devqaReport.buildMeta && devqaReport.buildMeta.exact === true) },
      };
    }
    return JSON.stringify({
      schema: AUTOPLAY_COMBINED_SCHEMA,
      module: AUTOPLAY_MODULE_ID, version: AUTOPLAY_VERSION,
      generatedAt: isoNow(E),
      attested: false, finalPass: false, mergeAllowed: false, authorized: false,
      autoplayReport,
      devqaReport,
      provenance,
    }, null, 2);
  }
  function snapshot() {
    if (!run) return { status: 'idle', running: false, attemptId: null, activeStepId: null, summary: summaryOf([]) };
    if (run.phase === 'running') {
      const steps = run.steps.map((s) => ({ id: s.id, outcome: s.outcome, receiptId: s.receiptId, reason: s.reason }));
      return { status: 'running', running: true, attemptId: run.attemptId, activeStepId: run.active ? run.active.id : null, steps, summary: summaryOf(run.steps) };
    }
    const rep = run.finalReport;
    return {
      status: run.status, running: false, attemptId: run.attemptId, activeStepId: null,
      cancelled: !!run.cancelled, endReason: run.endReason, durationMs: run.durationMs,
      steps: rep ? rep.steps.map((s) => ({ id: s.id, outcome: s.outcome, receiptId: s.receiptId, reason: s.reason })) : [],
      summary: rep ? rep.summary : summaryOf(run.steps),
    };
  }

  const api = {
    id: AUTOPLAY_MODULE_ID, version: AUTOPLAY_VERSION, schema: AUTOPLAY_SCHEMA,
    get running() { return !!(run && run.phase === 'running'); },
    get status() { return run ? (run.phase === 'running' ? 'running' : run.status) : 'idle'; },
    start, cancel, tick, getReport, getAttachableReport, exportCombinedReportJson,
    getSnapshot: snapshot,
  };
  return api;
}

/* ─────────────────────────────────────────────────────────────
 * 브라우저 설치 진입점 — `?autoplay=1`(또는 force)일 때만 설치한다(그 외 null · 오버헤드 0).
 * ───────────────────────────────────────────────────────────── */
export function installDeviceQaAutoplay(env = globalThis, options = {}) {
  try {
    const E = env || {};
    if (E.__DARKSALT_DEVQA_AUTOPLAY__) return E.__DARKSALT_DEVQA_AUTOPLAY__;
    const search = options.search !== undefined ? options.search : ((E.location && E.location.search) || '');
    if (!options.force && !isAutoplayRequested(search)) return null;
    const hook = options.hook !== undefined ? options.hook : (E.__DARKSALT_DEVQA__ || null);
    const isolation = options.isolation !== undefined ? options.isolation : createSaveIsolation(E, { saveKey: options.saveKey || SAVE_KEY });
    const createFresh = typeof options.createFreshState === 'function'
      ? options.createFreshState
      : ((seed, ctx) => createInitialState(seed, ctx));
    const setInt = typeof E.setInterval === 'function' ? E.setInterval.bind(E) : (typeof setInterval === 'function' ? setInterval : null);
    const clearInt = typeof E.clearInterval === 'function' ? E.clearInterval.bind(E) : (typeof clearInterval === 'function' ? clearInterval : null);
    let timer = null;
    function stopTimer() { if (timer !== null && clearInt) { try { clearInt(timer); } catch { /* noop */ } } timer = null; }
    function startTimer() { if (timer === null && setInt) { try { timer = setInt(() => { try { core.tick(); } catch { /* noop */ } }, 50); } catch { timer = null; } } }
    const core = createDeviceQaAutoplay(E, {
      game: options.game !== undefined ? options.game : defaultGameAdapter(E),
      hook, isolation, createFreshState: createFresh,
      now: options.now,
      seed: options.seed,
      onFinish: () => { stopTimer(); try { if (typeof options.onFinish === 'function') options.onFinish(); } catch { /* noop */ } },
    });
    const api = {
      id: AUTOPLAY_MODULE_ID, version: AUTOPLAY_VERSION, schema: AUTOPLAY_SCHEMA,
      get running() { return core.running; },
      get status() { return core.status; },
      start() {
        const r = core.start();
        if (r && r.started) startTimer();
        return r;
      },
      cancel(reason) {
        const ok = core.cancel(reason);
        if (ok) stopTimer();
        return ok;
      },
      tick() { return core.tick(); },
      getReport() { return core.getReport(); },
      getAttachableReport() { return core.getAttachableReport(); },
      exportCombinedReportJson() { return core.exportCombinedReportJson(); },
      getSnapshot() { return core.getSnapshot(); },
      destroy() { stopTimer(); try { core.cancel('destroy'); } catch { /* noop */ } try { if (E.__DARKSALT_DEVQA_AUTOPLAY__ === api) delete E.__DARKSALT_DEVQA_AUTOPLAY__; } catch { /* noop */ } },
    };
    E.__DARKSALT_DEVQA_AUTOPLAY__ = api;
    if (options.start === true) api.start();
    return api;
  } catch { return null; }
}
