// device_qa_autoplay_v1.js — 《다크 솔트》 실기기 자동플레이(Autoplay) 하네스 v1.3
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
//  · 격리(사용자 원본 보호 — 원본 localStorage 절대 건드리지 않음):
//      - save.js의 명시적 테스트 전용 저장 backend(메모리 Map) 훅(setSaveBackend)만 사용한다.
//      - 실행 중 모든 읽기/쓰기/삭제는 그 메모리 backend로만 향한다 — localStorage의 원본 키(SAVE_KEY·.bak)는
//        아예 읽지도, 쓰지도, 지우지도 않는다(Storage.prototype 몽키패치·원본 복사/복원 없음).
//      - begin은 prior state clone 성공·기존 state 확인 전에는 거부(ok:false)하고 backend를 설치하지 않는다.
//      - 종료/취소/실패/pagehide/visibilitychange 시 이전 store.state 복원을 먼저 확인한 뒤에만 backend를 원복한다.
//        복원 실패 시 메모리 backend를 유지해 원본 write를 차단하고 status:'failed'·endReason:'isolation-restore-failed'.
//      - backend 소유권 token 잠금: 실행 중 모든 tick/action 전에 verify()로 확인하고, mismatch면 즉시 안전 종료
//        (status:'failed', endReason:'backend-stolen'). end()도 현재 backend가 우리 것이 아니면 성공 처리하지 않는다.
//      - 격리 begin·fresh state·검증 중 하나라도 실패하면 started:true를 반환하지 않고 입력/엔진 동작 0 —
//        status:'failed', endReason:'isolation-failed'.
//  · 시작 조건(실게임 syncDungeon 안전성): 기존 state가 TITLE일 때만 시작을 허용한다(기본 titleOnly:true).
//      다른 phase(진행 중 전투·마을)에서는 시작을 거부한다 — state JSON만 복원하면 엔진 runtime(위치·HP)은 되돌릴 수 없기 때문.
//      독립 QA 세션(새 페이지/단위 테스트)은 options.titleOnly:false로 명시해야 한다.
//  · 범위(정직 표기): 현재 11 step은 1단계(1층 진입·이동·기본 전투·처치 1회)만 다룬다. loot/equip·귀환·재진입은 미포함.
//  · 시나리오 수명주기: ASTRA #630 createDeviceQaScenarioRunner(plan)를 있는 그대로 사용한다.
//      timeout은 이 소스의 동결 AUTOPLAY_PLAN에서만 온다(URL·증거가 timeout을 공급하지 못한다).
//  · 결과 JSON 스키마: `darksalt.autoplay.report.v1` (MUSE #638 device_qa_autoplay_v1.mjs normalizeAutoplay 호환)
//      { schema, runId, attemptId, buildId, deviceId, scenarioId,
//        status:'idle'|'running'|'completed'|'failed'|'cancelled', cancelled:boolean,
//        endReason:string|null, durationMs:number, startedAtMs, endedAtMs,
//        steps:[ { id, index, outcome:'pass'|'fail'|'unknown'|'timeout'|'cancelled',
//                  receiptId:string|null, required:true, startedAtMs, endedAtMs, reason:string|null,
//                  diagnostics:{ checks, wallDeltaMs, simDeltaMs, frozen, inputAttempts, inputAck,
//                    position:{ start, end, maxDelta }, targetDist, blockerCounts, lastBlocker } } ],
//      diagnostics는 timeout/fail의 차단 원인 기록일 뿐이다 — outcome·reason(timeout)을 바꾸거나 pass로 승격하지 않는다.
//        summary:{ steps, pass, fail, unknown, timeout, cancelled },
//        rawCaptureRef: { available, kind:'darksalt.devqa.report.v1', runId, buildId, buildExact:false, ... summary } | null,
//        attested:false, finalPass:false, mergeAllowed:false, authorized:false, ... }
//      #635 훅 보고서(report.autoplayReport)에도 이 보고서가 첨부되며, exportCombinedReportJson()은
//      `darksalt.devqa.combined.v1` { autoplayReport, devqaReport, provenance }를 내보낸다.
//      provenance = { render:{ runId }, build:{ value, exact } } — MUSE captureIdentityFromProvenance 입력과 같은 모양.

import { createDeviceQaScenarioRunner } from './astra_device_qa_scenario_runner_v1.mjs';
import { SAVE_KEY, createInitialState } from '../state.js';
import { getSaveBackend, setSaveBackend, releaseSaveBackend, createMemorySaveBackend, claimSaveBackendOwnership, getSaveBackendOwner } from '../save.js';

export const AUTOPLAY_MODULE_ID = 'darksalt_device_qa_autoplay_v1';
export const AUTOPLAY_VERSION = '1.3.0';
export const AUTOPLAY_SCHEMA = 'darksalt.autoplay.report.v1';
export const AUTOPLAY_COMBINED_SCHEMA = 'darksalt.devqa.combined.v1';
export const AUTOPLAY_SCENARIO_ID = 'darksalt-autoplay-standard-v1';
export const AUTOPLAY_STEP_OUTCOMES = Object.freeze(['pass', 'fail', 'unknown', 'timeout', 'cancelled']);
export const AUTOPLAY_STATUSES = Object.freeze(['idle', 'running', 'completed', 'failed', 'cancelled']);
export const AUTOPLAY_MAX_STEPS = 128;
// step 차단 원인 분류 — diagnostics.blockerCounts/lastBlocker에만 기록한다(판정 변경 없음).
export const AUTOPLAY_BLOCKERS = Object.freeze([
  'frozen', 'input-rejected', 'collision', 'no-target', 'out-of-range',
  'mana', 'cooldown', 'cast-throws', 'receipt-unchanged',
]);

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

// 정직 표기 — 현재 시나리오는 1단계(1층 진입·이동·기본 전투·처치 1회)만 다룬다.
// loot/equip(전리품·장비)·귀환(return-to-town)·재진입(re-entry)은 아직 포함하지 않는다(뒤 단계에서 이어서 개발).
export const AUTOPLAY_STAGE = Object.freeze({
  stage: 1,
  id: 'stage-1',
  label: '1단계 — 1층 진입·이동·기본 전투·처치 1회',
  included: Object.freeze(AUTOPLAY_PLAN.map((p) => p.id)),
  notIncluded: Object.freeze(['loot/equip', 'return-to-town', 're-entry', 'multi-floor']),
});

// 오버레이 자동 클릭 허용 목록 — 명시적 QA 셀렉터/action만 클릭한다(generic `button` 금지).
export const AUTOPLAY_ALLOWED_OVERLAY_CLICKS = Object.freeze([
  Object.freeze({ id: 'dg-cutscene-skip', selector: '#dgCutscene:not([hidden]) #dgCutSkip' }),
  Object.freeze({ id: 'a1-cutscene-skip', selector: '#a1v48Cut:not([hidden]) #a1v48Skip' }),
  Object.freeze({ id: 'tutorial-skip', selector: '#dgTutSkip' }),
  Object.freeze({ id: 'drawer-close', selector: '#dgDrawer:not([hidden]) .dg-dr-close[data-dg-act="drawer-close"]' }),
  Object.freeze({ id: 'dg-beat-next', selector: '#dgModal:not([hidden]) [data-dg-act="beat-next"]:not([disabled])' }),
  Object.freeze({ id: 'dg-modal-close', selector: '#dgModal:not([hidden]) [data-dg-act="modal-close"]:not([disabled])' }),
  Object.freeze({ id: 'a1-modal-close', selector: '#a1v48Modal:not([hidden]) [data-a1="modal-close"]:not([disabled])' }),
  Object.freeze({ id: 'a1-ending-next', selector: '#a1v48Modal:not([hidden]) [data-a1="ending-next"]:not([disabled])' }),
  Object.freeze({ id: 'a1-ending-close', selector: '#a1v48Modal:not([hidden]) [data-a1="ending-close"]:not([disabled])' }),
  Object.freeze({ id: 'sheet-close', selector: '#sheet:not([hidden]) [data-act="sheet-close"]:not([disabled])' }),
]);

// 스토리 분기(beat-choice)는 명시 시나리오 분기만 허용한다 — 제목이 일치하는 비트에서 지정한 선택지만 클릭한다.
// (임의의 선택지·기존 상태만으로 스토리 진행을 pass로 처리하지 않는다.)
export const AUTOPLAY_BEAT_CHOICE_BRANCHES = Object.freeze([
  Object.freeze({ beatId: 'kaela_join', title: '불꽃의 추방 마법사 · 카엘라', choiceIndex: 0, label: '함께 가자, 카엘라.' }),
  Object.freeze({ beatId: 'sera_join', title: '잿빛 성소의 치유사 · 세라', choiceIndex: 0, label: '부탁한다, 세라. 우리를 지켜줘.' }),
  Object.freeze({ beatId: 'floor3_enter', title: '불타는 심연 제단', choiceIndex: 0, label: '발렌, 나와 함께 가자.' }),
]);
export function autoplayBeatChoiceSelector(choiceIndex) {
  return '#dgModal:not([hidden]) [data-dg-act="beat-choice"][data-idx="' + Number(choiceIndex) + '"]:not([disabled])';
}

const DEBUG_CACHE_MS = 200; // 무거운 engine.debug()는 초당 ~5회 이하로만 읽는다(FPS 계측 왜곡 방지)
// village-move 4방향 — 첫 방향은 기존 (0.9, 0.25) 그대로, 이후 90°씩 회전한다.
const VILLAGE_MOVE_DIRS = Object.freeze([
  Object.freeze([0.9, 0.25]), Object.freeze([-0.25, 0.9]),
  Object.freeze([-0.9, -0.25]), Object.freeze([0.25, -0.9]),
]);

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
 * 저장 격리 — save.js의 명시적 테스트 전용 저장 backend(메모리 Map) 훅만 사용한다.
 *  · localStorage 원본 키(SAVE_KEY·.bak)는 읽지도, 쓰지도, 지우지도 않는다(백업/복구 덮어쓰기 없음).
 *  · 원본 localStorage/Storage.prototype은 절대 건드리지 않는다 — 다른 탭 저장에도 영향 0.
 *  · begin 실패/예외 시 원상 복구 후 예외를 던진다(start()가 started:false로 거부).
 *  · end()의 backend 원복 실패는 숨기지 않는다 — info.restoreOk=false 기록 후 예외를 던진다.
 * ───────────────────────────────────────────────────────────── */
const RESTORE_PENDING_MESSAGE = '저장 복원이 완료되지 않았습니다. 새 자동 테스트 실행이 거부됩니다 — 페이지를 새로고침하거나 복원을 재시도(retryEnd)해 안전하게 종료한 뒤 실행하세요.';
let isoSeq = 0;
export function createSaveIsolation(env = globalThis, options = {}) {
  const saveApi = (options.saveApi && typeof options.saveApi === 'object') ? options.saveApi
    : { getSaveBackend, setSaveBackend, releaseSaveBackend, createMemorySaveBackend, claimSaveBackendOwnership, getSaveBackendOwner };
  const saveKey = typeof options.saveKey === 'string' && options.saveKey ? options.saveKey : SAVE_KEY;
  const bakKey = saveKey + '.bak';
  const ownershipToken = 'iso-own-' + (++isoSeq) + '-' + Math.random().toString(36).slice(2, 10);
  const info = {
    kind: 'explicit-memory-save-backend',
    saveKey, bakKey,
    active: false,
    explicitBackend: false,
    originalSlotsTouched: false, // 원본 localStorage 슬롯 읽기/쓰기/삭제 0회(이 격리의 불변식)
    freshState: false,
    seed: null,
    priorStatePresent: false,
    priorStateRestored: false,
    priorStateRestoreError: null,
    priorStateCloneOk: false,
    ownershipLocked: false,
    ownershipLost: false,
    restorePending: false,
    restoreMessage: null, // restorePending일 때 사용자에게 보여줄 안전 종료/재시도 안내
    restoreOk: null, // null=아직 end 전 · true=backend 원복 완료 · false=원복 실패
    restoreError: null,
    beginError: null,
    ends: 0,
  };
  let active = false;
  let ourBackend = null;
  let prevBackend = null;
  let hadPrevBackend = false;
  let prevState;
  let hadPrevState = false;
  let storeRef = null;

  function cloneState(v) {
    try {
      const t = JSON.stringify(v);
      if (typeof t !== 'string') return undefined;
      return JSON.parse(t);
    } catch { return undefined; }
  }

  function begin(store, seed) {
    // restorePending — 이전 복원이 확인되지 않은 상태에서는 새 실행을 즉시 거부한다(기존 backend 유지 = 원본 write 차단).
    if (info.restorePending) {
      info.beginError = 'restore-pending-retry-required';
      info.restoreMessage = info.restoreMessage || RESTORE_PENDING_MESSAGE;
      return { ...info, ok: false, active: info.active, explicitBackend: info.explicitBackend, restorePending: true, restoreMessage: info.restoreMessage };
    }
    if (active) return { ...info, ok: true };
    info.seed = seed === undefined ? null : seed;
    info.beginError = null; info.restoreOk = null; info.restoreError = null; info.restoreMessage = null;
    info.priorStateRestored = false; info.priorStateRestoreError = null; info.freshState = false;
    info.ownershipLost = false; info.ownershipLocked = false; info.restorePending = false; info.priorStateCloneOk = false;
    hadPrevState = false; prevState = undefined; hadPrevBackend = false; prevBackend = null; ourBackend = null; storeRef = null;
    try {
      // 1) 기존 state 확인 + clone 성공 전에는 절대 begin 성공 금지(DOT P0-1).
      if (!store || typeof store !== 'object' || !('state' in store) || typeof store.set !== 'function') {
        info.beginError = 'prior-state-store-unavailable';
        info.active = false; info.explicitBackend = false;
        return { ...info, ok: false, active: false };
      }
      const raw = store.state;
      if (raw !== undefined) {
        const cloned = cloneState(raw);
        if (cloned === undefined) {
          info.beginError = 'prior-state-clone-failed';
          info.active = false; info.explicitBackend = false;
          return { ...info, ok: false, active: false };
        }
        prevState = cloned;
        hadPrevState = true;
        info.priorStateCloneOk = true;
      } else {
        hadPrevState = false; prevState = undefined; info.priorStateCloneOk = true;
      }
    } catch (e) {
      info.beginError = 'prior-state-clone-failed:' + errText(e);
      info.active = false; info.explicitBackend = false;
      return { ...info, ok: false, active: false };
    }
    info.priorStatePresent = hadPrevState && prevState !== null && prevState !== undefined;
    storeRef = store;
    let claimed = false;
    try {
      if (!saveApi || typeof saveApi.createMemorySaveBackend !== 'function'
        || typeof saveApi.setSaveBackend !== 'function' || typeof saveApi.getSaveBackend !== 'function') {
        throw new Error('save-backend-api-unavailable');
      }
      ourBackend = saveApi.createMemorySaveBackend();
      if (!ourBackend || typeof ourBackend.getItem !== 'function'
        || typeof ourBackend.setItem !== 'function' || typeof ourBackend.removeItem !== 'function') {
        throw new Error('save-backend-invalid');
      }
      prevBackend = saveApi.setSaveBackend(ourBackend);
      hadPrevBackend = true;
      if (saveApi.getSaveBackend() !== ourBackend) throw new Error('save-backend-not-active');
      // 2) 소유권 token 잠금 — 이 backend는 이 격리 세션만 해제할 수 있다.
      //    setSaveBackend 자체가 잠금을 검사하므로, 외부 setSaveBackend(null)은 즉시 거부된다.
      if (typeof saveApi.claimSaveBackendOwnership === 'function') {
        if (saveApi.claimSaveBackendOwnership(ourBackend, ownershipToken, hadPrevBackend ? prevBackend : null) !== true) throw new Error('save-backend-owner-claim-failed');
        claimed = true;
      }
      if (typeof saveApi.getSaveBackendOwner === 'function' && saveApi.getSaveBackendOwner() !== ownershipToken) {
        throw new Error('save-backend-owner-mismatch');
      }
    } catch (e) {
      if (hadPrevBackend) {
        try {
          if (claimed && typeof saveApi.releaseSaveBackend === 'function') saveApi.releaseSaveBackend(ownershipToken);
          else saveApi.setSaveBackend(prevBackend);
        } catch { /* 원래 예외를 아래에서 던진다 */ }
      }
      claimed = false;
      ourBackend = null; prevBackend = null; hadPrevBackend = false; storeRef = null; active = false;
      info.active = false; info.explicitBackend = false; info.ownershipLocked = false; info.beginError = errText(e);
      const err = new Error('save-isolation-begin-failed:' + errText(e));
      err.code = 'isolation-begin-failed';
      throw err;
    }
    active = true; info.active = true; info.explicitBackend = true; info.ownershipLocked = true;
    info.restorePending = false; info.restoreMessage = null;
    return { ...info, ok: true };
  }

  // 격리가 실제로 살아 있는지(우리 backend + 소유권 token) 확인.
  function verify() {
    try {
      if (!active || !ourBackend) return false;
      if (saveApi.getSaveBackend() !== ourBackend) return false;
      if (typeof saveApi.getSaveBackendOwner === 'function') {
        if (saveApi.getSaveBackendOwner() !== ownershipToken) return false;
      }
      return true;
    } catch { return false; }
  }

  function end(store) {
    if (!active) {
      const okLast = info.restoreOk !== false;
      return { ...info, ok: okLast };
    }
    const st = store || storeRef;
    // 0) 소유권 확인 — 현재 backend가 우리 것이 아니면 절대 성공 처리하지 않는다(다른 backend도 건드리지 않음).
    let cur = null;
    try { cur = saveApi.getSaveBackend(); } catch { cur = null; }
    let ownerOk = true;
    if (cur === ourBackend && typeof saveApi.getSaveBackendOwner === 'function') {
      try { ownerOk = saveApi.getSaveBackendOwner() === ownershipToken; } catch { ownerOk = false; }
    }
    if (!ourBackend || cur !== ourBackend || !ownerOk) {
      info.ownershipLost = true; info.restoreOk = false; info.restoreError = 'backend-stolen';
      info.explicitBackend = false; info.restorePending = false; info.ownershipLocked = false;
      info.active = false; info.priorStateRestored = false;
      info.ends += 1;
      active = false;
      const err = new Error('save-isolation-restore-failed:backend-stolen');
      err.code = 'backend-stolen';
      throw err;
    }
    // 1) 원래 state 복원을 backend 유지 중에 먼저 수행하고, 복원 성공을 확인한다.
    //    실패하면 backend를 절대 해제하지 않는다 — 메모리 backend 유지로 원본 write 차단.
    let stateErr = null;
    if (hadPrevState) {
      if (!st || typeof st.set !== 'function') {
        stateErr = 'prior-state-store-unavailable';
      } else {
        try {
          const expected = cloneState(prevState);
          if (expected === undefined) throw new Error('prior-state-snapshot-invalid');
          st.set(expected);
          let now; try { now = st.state; } catch { now = undefined; }
          let nowJson; try { nowJson = JSON.stringify(now); } catch { nowJson = null; }
          let expJson; try { expJson = JSON.stringify(prevState); } catch { expJson = null; }
          if (nowJson === null || expJson === null || nowJson !== expJson) throw new Error('prior-state-verify-mismatch');
          info.priorStateRestored = true;
          info.priorStatePresent = prevState !== null && prevState !== undefined;
        } catch (e) { stateErr = errText(e); }
      }
    } else {
      info.priorStateRestored = true;
    }
    if (stateErr) {
      info.priorStateRestoreError = stateErr;
      info.priorStateRestored = false;
      info.restoreOk = false;
      info.restoreError = 'prior-state-restore-failed:' + stateErr;
      info.explicitBackend = true;
      info.ownershipLocked = true;
      info.restorePending = true;
      info.restoreMessage = RESTORE_PENDING_MESSAGE;
      info.active = true; // backend 유지 — 원본 write 차단(복구 성공 확인까지)
      info.ends += 1;
      const err = new Error('save-isolation-restore-failed:' + stateErr);
      err.code = 'restore-state-failed';
      throw err;
    }
    // 2) state 복원 확인 후에만 backend 원복 — 소유 token 일치 시 전용 releaseSaveBackend로 잠금 해제.
    let restoreError = null;
    try {
      const priorTarget = hadPrevBackend ? prevBackend : null;
      if (typeof saveApi.releaseSaveBackend === 'function') {
        const released = saveApi.releaseSaveBackend(ownershipToken);
        if (released !== priorTarget) throw new Error('save-backend-release-mismatch');
      } else {
        saveApi.setSaveBackend(priorTarget);
      }
      if (saveApi.getSaveBackend() === ourBackend) throw new Error('save-backend-still-active');
    } catch (e) { restoreError = errText(e); }
    info.ends += 1;
    if (restoreError) {
      info.restoreOk = false;
      info.restoreError = restoreError;
      try { info.explicitBackend = saveApi.getSaveBackend() === ourBackend; } catch { info.explicitBackend = false; }
      info.restorePending = true;
      info.restoreMessage = RESTORE_PENDING_MESSAGE;
      info.active = true;
      active = true;
      const err = new Error('save-isolation-restore-failed:' + restoreError);
      err.code = 'restore-backend-failed';
      throw err;
    }
    active = false;
    info.active = false;
    info.restoreOk = true;
    info.restoreError = null;
    info.explicitBackend = false;
    info.ownershipLocked = false;
    info.restorePending = false;
    info.restoreMessage = null;
    ourBackend = null; prevBackend = null; hadPrevBackend = false; prevState = undefined; hadPrevState = false; storeRef = null;
    return { ...info, ok: true };
  }

  function markFreshState(ok) { info.freshState = !!ok; return info; }
  function snapshot() { return { ...info }; }
  return Object.freeze({ begin, end, retryEnd: end, verify, markFreshState, snapshot, get ownershipToken() { return ownershipToken; } });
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
    getHostDispatchReceipts: () => (typeof sw.getHostDispatchReceipts === 'function' ? sw.getHostDispatchReceipts() : null),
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
  // 기본값도 저장 격리를 켠다(options.isolation === null은 단위 테스트 전용 명시적 해제).
  const isolation = options.isolation !== undefined ? options.isolation : createSaveIsolation(E);
  const seedOf = typeof options.seed === 'function' ? options.seed : null;
  const fixedSeed = options.seed !== undefined && typeof options.seed !== 'function' ? options.seed : null;
  // 실게임 syncDungeon 안전성: 기존 state가 TITLE일 때만 시작 허용(독립 QA 세트는 options.titleOnly:false 명시).
  const titleOnly = options.titleOnly !== false;

  let attemptSeq = 0;
  let run = null;
  let lastT = -1;
  let finishedReport = null;
  // 계측 오버헤드 분리용 카운터 — tick 경로에서 full report를 부르지 않는다는 것을 보고서로 증명한다(DOT #8000145218 P1).
  const callCounts = { ticks: 0, identitySnapshotCalls: 0, hookReportCalls: 0 };

  /* ── step diagnostics — checks/wall·sim delta/frozen/input ack/좌표/targetDist/blocker 기록 ──
   * 판정에는 쓰지 않는다. timeout이면 reason:'timeout' 그대로 두고 원인만 남긴다(연장·강제 통과 없음). */
  function newDiag() {
    const blockerCounts = {};
    for (const k of AUTOPLAY_BLOCKERS) blockerCounts[k] = 0;
    return {
      checks: 0, frozen: false, frozenChecks: 0,
      inputAttempts: 0, inputAck: 0,
      startPos: null, endPos: null, maxDelta: 0,
      targetDist: null, minTargetDist: null,
      simStartMs: null, simEndMs: null,
      blockerCounts, lastBlocker: null, directionRotations: 0,
    };
  }
  function recordBlocker(ctx, key) {
    const d = ctx && ctx.diag;
    if (!d || !AUTOPLAY_BLOCKERS.includes(key)) return;
    d.blockerCounts[key] += 1;
    d.lastBlocker = key;
    if (key === 'frozen') d.frozenChecks += 1;
  }
  // cast 실패 반환의 reason을 blocker로 분류한다. throw는 engCast가 cast-throws로 이미 기록한다.
  function recordCastBlocker(ctx, res) {
    if (!res || res.ok === true || res.threw || res.recorded) return;
    const reason = String(res.reason || '').toLowerCase();
    if (/mana|(^|[^a-z])mp([^a-z]|$)/.test(reason)) recordBlocker(ctx, 'mana');
    else if (/cool|cd/.test(reason)) recordBlocker(ctx, 'cooldown');
    else if (/frozen|paused/.test(reason)) recordBlocker(ctx, 'frozen');
    else if (/range|far|distance/.test(reason)) recordBlocker(ctx, 'out-of-range');
    else if (/target/.test(reason)) recordBlocker(ctx, 'no-target');
    else recordBlocker(ctx, 'input-rejected');
  }
  function observePos(ctx, p) {
    const d = ctx && ctx.diag;
    if (!d || !p) return;
    const x = Number(p.x), z = Number(p.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const pos = { x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000 };
    if (!d.startPos) d.startPos = pos;
    d.endPos = pos;
    const delta = Math.hypot(pos.x - d.startPos.x, pos.z - d.startPos.z);
    if (delta > d.maxDelta) d.maxDelta = Math.round(delta * 1000) / 1000;
  }
  function observeDebug(ctx, dbg) {
    const d = ctx && ctx.diag;
    if (!d || !dbg || typeof dbg !== 'object') return;
    try {
      d.frozen = dbg.frozen === true;
      if (typeof dbg.time === 'number' && Number.isFinite(dbg.time)) {
        const simMs = Math.round(dbg.time * 1000);
        if (d.simStartMs === null) d.simStartMs = simMs;
        d.simEndMs = d.simEndMs === null ? simMs : Math.max(d.simEndMs, simMs);
      }
      observePos(ctx, dbg.player);
      const tgt = nearestEnemy(dbg);
      if (tgt && Number.isFinite(tgt.dist)) {
        d.targetDist = Math.round(tgt.dist * 1000) / 1000;
        d.minTargetDist = d.minTargetDist === null ? d.targetDist : Math.min(d.minTargetDist, d.targetDist);
      }
    } catch { /* 진단 관측 실패가 핸들러 판정을 바꾸지 않는다 */ }
  }
  function finalizeDiag(ctx, startedAtMs, endedAtMs) {
    const d = (ctx && ctx.diag) || newDiag();
    if (ctx) ctx.diag = null;
    const simDeltaMs = (d.simStartMs === null || d.simEndMs === null)
      ? null : Math.max(0, d.simEndMs - d.simStartMs);
    const position = { start: d.startPos, end: d.endPos, maxDelta: d.maxDelta };
    return {
      checks: d.checks,
      wallDeltaMs: Math.max(0, Math.floor(endedAtMs - startedAtMs)),
      simDeltaMs,
      simDeltaSec: simDeltaMs === null ? null : Math.round(simDeltaMs) / 1000,
      frozen: d.frozen,
      frozenChecks: d.frozenChecks,
      inputAttempts: d.inputAttempts,
      inputAck: d.inputAck,
      position,
      start: position.start,
      end: position.end,
      maxDelta: position.maxDelta,
      targetDist: d.targetDist,
      minTargetDist: d.minTargetDist,
      blockerCounts: { ...d.blockerCounts },
      lastBlocker: d.lastBlocker,
      directionRotations: d.directionRotations,
    };
  }
  function consumeInputThrew(ctx) {
    if (!ctx || !ctx.lastInputThrew) return false;
    ctx.lastInputThrew = false;
    return true;
  }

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
  function stateIdOf(st) {
    const r = activeRunOf(st);
    return {
      phase: st && typeof st.phase === 'string' ? st.phase : null,
      runId: r && r.id != null ? String(r.id) : null,
      floor: r && Number.isFinite(Number(r.floor)) ? Number(r.floor) : null,
      killed: r ? (Number(r.killed) || 0) : 0,
    };
  }
  // receiptId는 짧게 유지하고 before/after runId·phase는 구조화 필드로 따로 보존한다(DOT #8000145218 P1-③).
  function structPair(before, after) {
    const b = before || null;
    const a = after || null;
    return {
      beforeRunId: b && b.runId != null ? String(b.runId).slice(0, 128) : null,
      afterRunId: a && a.runId != null ? String(a.runId).slice(0, 128) : null,
      beforePhase: b && typeof b.phase === 'string' ? b.phase : null,
      afterPhase: a && typeof a.phase === 'string' ? a.phase : null,
    };
  }
  function stepBefore(ctx) { const s = stateIdOf(getState()); if (ctx) ctx.stepBefore = s; return s; }

  // 호스트 FSM 영수증(ui.js queueMicrotask ENTER_DUNGEON 등) 읽기/소비.
  function readHostReceipts() {
    try {
      if (hook && typeof hook.getHostDispatchReceipts === 'function') {
        const a = hook.getHostDispatchReceipts();
        if (Array.isArray(a)) return a;
      }
    } catch { /* noop */ }
    try {
      if (game && typeof game.getHostDispatchReceipts === 'function') {
        const a = game.getHostDispatchReceipts();
        if (Array.isArray(a)) return a;
      }
    } catch { /* noop */ }
    return [];
  }
  function latestHostReceiptSeq() {
    let m = 0;
    try {
      for (const r of readHostReceipts()) {
        const n = Number(r && r.seq);
        if (Number.isFinite(n) && n > m) m = n;
      }
    } catch { /* noop */ }
    return m;
  }
  function syncHostBaseline(ctx) {
    if (!ctx) return;
    try {
      const cur = latestHostReceiptSeq();
      if (cur > (Number(ctx.hostReceiptBaseline) || 0)) ctx.hostReceiptBaseline = cur;
    } catch { /* noop */ }
  }
  function findHostAutoEntryReceipt(ctx) {
    if (!ctx || ctx.villageHostReceipt) return null;
    let best = null;
    try {
      const baseline = Number(ctx.hostReceiptBaseline) || 0;
      for (const r of readHostReceipts()) {
        if (!r || typeof r !== 'object') continue;
        const seq = Number(r.seq);
        if (!Number.isFinite(seq) || seq <= baseline) continue; // 이미 소비한 영수증/시작 전 영수증 금지
        if (r.type !== 'ENTER_DUNGEON' || r.village !== true || r.ok !== true) continue;
        if (r.source !== undefined && r.source !== 'main.dispatch') continue;
        const b = r.before, a = r.after;
        if (!b || !a) continue;
        if (!(b.phase === 'HUB' || b.phase === 'MARKET' || b.phase === 'ROUTE')) continue;
        if (a.phase !== 'DUNGEON') continue;
        const afterRun = a.runId == null ? null : String(a.runId).slice(0, 128);
        if (!afterRun) continue;
        if (b.runId != null && String(b.runId).slice(0, 128) === afterRun) continue;
        if (ctx.hookIdentity) {
          const he = Number(r.hookEpoch), hs = Number(r.hookSessionSeq);
          if (Number.isFinite(he) && ctx.hookIdentity.epoch != null && he !== ctx.hookIdentity.epoch) continue;
          if (Number.isFinite(hs) && ctx.hookIdentity.sessionSeq != null && hs !== ctx.hookIdentity.sessionSeq) continue;
        }
        if (!best || seq > Number(best.seq)) best = r;
      }
    } catch { /* noop */ }
    return best;
  }
  function acceptHostAutoEntry(ctx, hr) {
    if (!ctx || !hr) return false;
    ctx.villageHostReceipt = hr;
    ctx.villageDispatched = true;
    ctx.villageReceipt = {
      type: 'ENTER_DUNGEON', ok: true, via: 'host-auto', hostSeq: Number(hr.seq),
      before: { phase: hr.before.phase, runId: hr.before.runId == null ? null : String(hr.before.runId), floor: hr.before.floor == null ? null : Number(hr.before.floor) },
      after: { phase: hr.after.phase, runId: String(hr.after.runId), floor: hr.after.floor == null ? null : Number(hr.after.floor) },
    };
    syncHostBaseline(ctx); // 같은 영수증 중복 소비 금지
    return true;
  }

  // backend 소유권 확인 — 실행 중 모든 실제 tick/action 전에 verify()로 검사한다(DOT P0-2).
  function ownershipOk(ctx) {
    if (!isolation) return true;
    const c = ctx || run;
    if (c && c.ownershipLost) return false;
    try { return typeof isolation.verify === 'function' ? isolation.verify() === true : true; } catch { return false; }
  }
  function markOwnershipLost(ctx) { if (ctx) ctx.ownershipLost = true; }
  function guardAct(ctx) {
    if (!ownershipOk(ctx)) { markOwnershipLost(ctx); return false; }
    if (ctx) ctx.actionCount = (ctx.actionCount || 0) + 1;
    return true;
  }
  function dispatchIntent(intent) {
    const ctx = run;
    if (ctx && ctx.diag) ctx.diag.inputAttempts += 1;
    if (!ownershipOk(ctx)) { markOwnershipLost(ctx); recordBlocker(ctx, 'input-rejected'); return false; }
    let r = false;
    try { r = !!(game && typeof game.dispatch === 'function' && game.dispatch(intent)); } catch { r = false; }
    if (r && ctx && ctx.diag) ctx.diag.inputAck += 1;
    if (!r) recordBlocker(ctx, 'input-rejected');
    if (!ownershipOk(ctx)) { markOwnershipLost(ctx); }
    return r;
  }
  function dispatchReceipt(intent) {
    const before = stateIdOf(getState());
    const ok = dispatchIntent(intent);
    const after = stateIdOf(getState());
    syncHostBaseline(run); // 자동플레이 자신의 dispatch 영수증은 host-auto 증거로 다시 소비하지 않는다
    return { type: intent && intent.type, ok, before, after };
  }
  function engSetMove(ctx, e, x, z) {
    if (ctx && ctx.diag) ctx.diag.inputAttempts += 1;
    if (!guardAct(ctx)) { recordBlocker(ctx, 'input-rejected'); return false; }
    try {
      if (e && typeof e.setMove === 'function') {
        // 명시적 false 반환은 입력 거부다(undefined 반환 엔진은 기존처럼 ack로 본다).
        if (e.setMove(x, z) === false) { recordBlocker(ctx, 'input-rejected'); return false; }
        if (ctx && ctx.diag) ctx.diag.inputAck += 1;
        return true;
      }
    } catch { if (ctx) ctx.lastInputThrew = true; recordBlocker(ctx, 'input-rejected'); return false; }
    recordBlocker(ctx, 'input-rejected');
    return false;
  }
  function engCast(ctx, e, id) {
    if (ctx && ctx.diag) ctx.diag.inputAttempts += 1;
    if (!guardAct(ctx)) { recordBlocker(ctx, 'input-rejected'); return { ok: false, reason: 'input-rejected', recorded: true }; }
    try {
      if (!e || typeof e.cast !== 'function') { recordBlocker(ctx, 'input-rejected'); return { ok: false, reason: 'input-rejected', recorded: true }; }
      const res = e.cast(id);
      if (res && res.ok === true && ctx && ctx.diag) ctx.diag.inputAck += 1;
      return res;
    } catch (err) {
      recordBlocker(ctx, 'cast-throws');
      return { ok: false, reason: 'cast-throws', threw: true, error: errText(err) };
    }
  }
  function engDodge(ctx, e) {
    if (ctx && ctx.diag) ctx.diag.inputAttempts += 1;
    if (!guardAct(ctx)) { recordBlocker(ctx, 'input-rejected'); return false; }
    try {
      if (!e || typeof e.dodge !== 'function') { recordBlocker(ctx, 'input-rejected'); return false; }
      const ok = e.dodge() === true;
      if (ok && ctx && ctx.diag) ctx.diag.inputAck += 1;
      return ok;
    } catch { if (ctx) ctx.lastInputThrew = true; recordBlocker(ctx, 'input-rejected'); return false; }
  }
  function engSetAutoHunt(ctx, e, v) {
    if (ctx && ctx.diag) ctx.diag.inputAttempts += 1;
    if (!guardAct(ctx)) { recordBlocker(ctx, 'input-rejected'); return false; }
    try {
      if (!e || typeof e.setAutoHunt !== 'function') { recordBlocker(ctx, 'input-rejected'); return false; }
      const res = e.setAutoHunt(v);
      const ok = res === true;
      // 끄기(v=false)는 false 반환이 정상 ack일 수 있어 시도/ack를 분리해 센다.
      if ((ok || (v === false && res === false)) && ctx && ctx.diag) ctx.diag.inputAck += 1;
      return ok;
    } catch { if (ctx) ctx.lastInputThrew = true; recordBlocker(ctx, 'input-rejected'); return false; }
  }
  function readDebug(ctx, force) {
    const t = clock();
    if (!force && ctx && ctx.dbgCache && (t - ctx.dbgAt) < DEBUG_CACHE_MS) { observeDebug(ctx, ctx.dbgCache); return ctx.dbgCache; }
    let d = null;
    try { const e = getEngine(); d = e && typeof e.debug === 'function' ? e.debug() : null; } catch { d = null; }
    if (ctx) { ctx.dbgCache = d; ctx.dbgAt = t; }
    observeDebug(ctx, d);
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
    // 명시적 QA 허용 목록(AUTOPLAY_ALLOWED_OVERLAY_CLICKS)만 클릭한다 — generic `button` 선택 없음.
    for (const rule of AUTOPLAY_ALLOWED_OVERLAY_CLICKS) {
      if (rule && typeof rule.selector === 'string' && clickIf(q(doc, rule.selector))) n++;
    }
    // 스토리 분기(beat-choice)는 명시 시나리오 분기만 허용 — 모달 제목이 일치하는 비트의 지정된 선택지만 클릭한다.
    const modal = q(doc, '#dgModal:not([hidden])');
    if (modal) {
      let title = null;
      try { const h2 = q(modal, 'h2'); title = h2 && typeof h2.textContent === 'string' ? h2.textContent.trim() : null; } catch { title = null; }
      if (title) {
        for (const br of AUTOPLAY_BEAT_CHOICE_BRANCHES) {
          if (br.title !== title) continue;
          if (clickIf(q(modal, autoplayBeatChoiceSelector(br.choiceIndex)))) n++;
          break;
        }
      }
    }
    if (n && ctx) ctx.overlaysDismissed = (ctx.overlaysDismissed || 0) + n;
    return n;
  }

  function stopEngineInput(ctx) {
    // 소유권을 잃었으면 엔진 action을 일절 보내지 않는다(원본 write 유발 방지).
    if (!ownershipOk(ctx)) return;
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
  function moveToward(ctx, e, tgt) {
    if (!e || typeof e.setMove !== 'function' || !tgt) return false;
    const n = tgt.dist || 1;
    return engSetMove(ctx, e, tgt.dx / n, tgt.dz / n);
  }
  const pass = (receiptId, structured) => ({ done: true, outcome: 'pass', receiptId: String(receiptId).slice(0, 120), structured: structured || null });
  const fail = (reason) => ({ done: true, outcome: 'fail', reason: String(reason || 'failed').slice(0, 120) });
  const unknown = (reason) => ({ done: true, outcome: 'unknown', reason: String(reason || 'unknown').slice(0, 120) });
  const wait = () => ({ done: false });

  /* ── step handlers — 각 step은 실제 게임 경로 + 실제 receipt만 인정한다 ── */
  const HANDLERS = {
    'world-ready': {
      enter(ctx) { stepBefore(ctx); },
      check(ctx) {
        const st = getState();
        if (!st) return fail('state-unavailable');
        if (!game || typeof game.dispatch !== 'function') return fail('dispatch-unavailable');
        const e = getEngine();
        if (!e) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        const d = readDebug(ctx, true);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        const after = stateIdOf(getState());
        return pass('rcpt:world-ready:hero=' + token(d.heroClass), structPair(ctx.stepBefore, after));
      },
    },
    'start': {
      enter(ctx) {
        ctx.startReceipt = null; ctx.startDispatched = false; ctx.startFailReason = null;
        stepBefore(ctx);
        const st = getState();
        if (!st) { ctx.startFailReason = 'state-unavailable'; return; }
        if (st.phase !== 'TITLE') { ctx.startFailReason = 'start-without-title:' + token(st.phase); recordBlocker(ctx, 'input-rejected'); return; }
        const r = dispatchReceipt({ type: 'START_GAME' });
        ctx.startReceipt = r; ctx.startDispatched = r.ok === true;
        if (!r.ok) ctx.startFailReason = 'dispatch-rejected';
      },
      check(ctx) {
        dismissOverlays(ctx);
        const st = getState();
        if (!st) return wait();
        if (!ctx.startDispatched) return fail(ctx.startFailReason || 'start-not-dispatched');
        const r = ctx.startReceipt;
        if (!r || r.ok !== true || r.before.phase !== 'TITLE' || !r.after.phase || r.after.phase === 'TITLE') return fail('start-receipt-invalid');
        if (st.phase === 'TITLE') { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        const cur = stateIdOf(st);
        return pass('rcpt:start:fsm:START_GAME=ok', structPair(r.before, cur));
      },
    },
    'enter-village': {
      enter(ctx) {
        ctx.villageReceipt = null; ctx.villageDispatched = false; ctx.villageFail = null; ctx.villageHostReceipt = null;
        stepBefore(ctx);
        const st = getState();
        if (!st) { ctx.villageFail = 'state-unavailable'; return; }
        if (st.phase === 'HUB' || st.phase === 'MARKET' || st.phase === 'ROUTE') {
          const r = dispatchReceipt({ type: 'ENTER_DUNGEON', village: true });
          if (r.ok) { ctx.villageReceipt = r; ctx.villageDispatched = true; }
          else {
            // 같은 tick에 호스트 자동 진입(ui.js queueMicrotask)이 먼저 들어온 경우 그 영수증만 정식 증거로 인정한다(중복 dispatch 금지).
            const hostR = findHostAutoEntryReceipt(ctx);
            if (hostR && getState() && getState().phase === 'DUNGEON') { acceptHostAutoEntry(ctx, hostR); }
            else ctx.villageFail = 'dispatch-rejected:' + token(st.phase);
          }
        } else if (st.phase === 'DUNGEON') {
          // 실제 ui.js render()의 queueMicrotask(() => ENTER_DUNGEON{ village:true })가 만든 정상 자동 진입:
          // 호스트(main.dispatch)가 넘긴 FSM 영수증이 이번 run의 시작 이후·세션 일치일 때만 정식 증거로 인정한다.
          const hostR = findHostAutoEntryReceipt(ctx);
          if (hostR) acceptHostAutoEntry(ctx, hostR);
          else ctx.villageFail = 'already-in-dungeon-without-entry';
        } else {
          ctx.villageFail = 'unexpected-phase:' + token(st.phase);
        }
      },
      check(ctx) {
        dismissOverlays(ctx);
        const st = getState();
        if (!st) return wait();
        if (!ctx.villageDispatched) {
          if (st.phase === 'HUB' || st.phase === 'MARKET' || st.phase === 'ROUTE') {
            const hostR = findHostAutoEntryReceipt(ctx);
            if (hostR && getState() && getState().phase === 'DUNGEON') { acceptHostAutoEntry(ctx, hostR); }
            else {
              const r = dispatchReceipt({ type: 'ENTER_DUNGEON', village: true });
              if (r.ok) { ctx.villageReceipt = r; ctx.villageDispatched = true; }
              else {
                const hr2 = findHostAutoEntryReceipt(ctx);
                if (hr2 && getState() && getState().phase === 'DUNGEON') acceptHostAutoEntry(ctx, hr2);
                else return wait();
              }
            }
          } else if (st.phase === 'DUNGEON') {
            const hostR = findHostAutoEntryReceipt(ctx);
            if (hostR) acceptHostAutoEntry(ctx, hostR);
            else if (ctx.villageFail && ctx.villageFail.startsWith('already-in-dungeon')) return fail(ctx.villageFail);
            else return wait();
          } else {
            return wait();
          }
        }
        if (st.phase !== 'DUNGEON') { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        const run0 = activeRunOf(st);
        if (!run0) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (run0.floor !== 0) return fail('unexpected-floor:' + String(run0.floor));
        const r = ctx.villageReceipt;
        if (!r || r.ok !== true || r.before.phase === 'DUNGEON' || r.after.phase !== 'DUNGEON'
          || !r.after.runId || r.after.runId === r.before.runId) return fail('enter-village-receipt-invalid');
        const cur = stateIdOf(st);
        if (cur.runId !== r.after.runId) return fail('run-changed');
        const d = readDebug(ctx);
        if (!d || !d.active || d.floor !== 0) { recordBlocker(ctx, d && d.frozen ? 'frozen' : 'receipt-unchanged'); return wait(); }
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        if (d.died) return fail('player-defeated');
        const via = r.via === 'host-auto' ? 'host' : 'fsm';
        return pass('rcpt:enter-village:' + via + ':ENTER_DUNGEON:village:floor=0', structPair(r.before, cur));
      },
    },
    'village-move': {
      // check마다 setMove를 재assert한다(엔진이 프레임마다 입력을 리셋해도 이동이 이어진다).
      // delta<0.05가 지속되면 벽/충돌로 보고 4방향을 회전한다. timeout·pass 기준(0.35m)은 그대로다.
      enter(ctx) {
        stepBefore(ctx);
        ctx.villageDirIndex = 0;
        ctx.villageStuckChecks = 0;
        ctx.villageStuckSince = null;
        const e = getEngine();
        let p = null;
        try { p = e && typeof e.playerPos === 'function' ? e.playerPos() : null; } catch { p = null; }
        ctx.moveStart = p || (readDebug(ctx, true) || {}).player || null;
        if (ctx.moveStart) observePos(ctx, ctx.moveStart);
        const dir = VILLAGE_MOVE_DIRS[0];
        ctx.moveInput = engSetMove(ctx, e, dir[0], dir[1]);
      },
      check(ctx) {
        dismissOverlays(ctx);
        const dirOf = () => VILLAGE_MOVE_DIRS[(ctx.villageDirIndex || 0) % VILLAGE_MOVE_DIRS.length];
        const reassert = () => {
          const dir = dirOf();
          const ack = engSetMove(ctx, getEngine(), dir[0], dir[1]);
          ctx.moveInput = ctx.moveInput || ack;
          return ack;
        };
        const d = readDebug(ctx);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); reassert(); return wait(); }
        if (d.died) return fail('player-defeated');
        const cur = stateIdOf(getState());
        if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
        if (d.frozen) { recordBlocker(ctx, 'frozen'); reassert(); return wait(); }
        const p = d.player;
        if (!p) { recordBlocker(ctx, 'receipt-unchanged'); reassert(); return wait(); }
        if (!ctx.moveStart) ctx.moveStart = { x: p.x, z: p.z };
        const delta = Math.hypot(Number(p.x) - Number(ctx.moveStart.x), Number(p.z) - Number(ctx.moveStart.z));
        if (delta >= 0.35) {
          if (!ctx.moveInput) { reassert(); return wait(); }
          engSetMove(ctx, getEngine(), 0, 0);
          return pass('rcpt:village-move:input:setMove:delta=' + delta.toFixed(2) + 'm', structPair(ctx.stepBefore, cur));
        }
        if (delta < 0.05) {
          ctx.villageStuckChecks = (ctx.villageStuckChecks || 0) + 1;
          if (ctx.villageStuckSince === null || ctx.villageStuckSince === undefined) ctx.villageStuckSince = clock();
          if (ctx.villageStuckChecks >= 2) recordBlocker(ctx, 'collision');
          // debug 캐시(200ms)보다 길게 막힌 경우에만 회전한다(정상 이동을 충돌로 오인 방지).
          if (ctx.villageStuckChecks >= 4 && clock() - ctx.villageStuckSince >= 400) {
            ctx.villageDirIndex = ((ctx.villageDirIndex || 0) + 1) % VILLAGE_MOVE_DIRS.length;
            ctx.villageStuckChecks = 0;
            ctx.villageStuckSince = null;
            if (ctx.diag) ctx.diag.directionRotations += 1;
          }
        } else {
          ctx.villageStuckChecks = 0;
          ctx.villageStuckSince = null;
        }
        reassert();
        return wait();
      },
    },
    'enter-floor-1': {
      enter(ctx) {
        ctx.warpReceipt = null; ctx.warpOk = false; ctx.warpFail = null;
        stepBefore(ctx);
        const st = getState();
        if (!st || st.phase !== 'DUNGEON' || !activeRunOf(st)) { ctx.warpFail = 'not-in-dungeon'; return; }
        const run0 = activeRunOf(st);
        if (run0.floor === 1) { ctx.warpFail = 'already-floor-1-without-warp'; return; }
        const r = dispatchReceipt({ type: 'DUNGEON_WARP', floor: 1 });
        ctx.warpReceipt = r; ctx.warpOk = r.ok === true;
        if (!r.ok) ctx.warpFail = 'warp-dispatch-rejected';
      },
      check(ctx) {
        dismissOverlays(ctx);
        const st = getState();
        if (!st) return wait();
        if (!ctx.warpOk) {
          if (ctx.warpFail && ctx.warpFail.startsWith('already-floor-1')) return fail(ctx.warpFail);
          const run0 = activeRunOf(st);
          if (st.phase === 'DUNGEON' && run0 && run0.floor !== 1) {
            const r = dispatchReceipt({ type: 'DUNGEON_WARP', floor: 1 });
            ctx.warpReceipt = r; ctx.warpOk = r.ok === true;
            if (!r.ok) ctx.warpFail = 'warp-dispatch-rejected';
          }
          if (!ctx.warpOk) return wait();
        }
        const run1 = activeRunOf(st);
        if (st.phase !== 'DUNGEON' || !run1 || run1.floor !== 1) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        const r = ctx.warpReceipt;
        if (!r || r.ok !== true || r.after.floor !== 1 || r.before.floor === 1
          || r.before.phase !== 'DUNGEON' || r.after.phase !== 'DUNGEON'
          || !r.before.runId || !r.after.runId || r.before.runId !== r.after.runId) return fail('warp-receipt-invalid');
        const cur = stateIdOf(st);
        if (cur.runId !== r.after.runId) return fail('run-changed');
        const d = readDebug(ctx);
        if (!d || !d.active) { recordBlocker(ctx, d && d.frozen ? 'frozen' : 'receipt-unchanged'); return wait(); }
        if (d.died) return fail('player-defeated');
        if (d.floor !== 1) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        const alive = Array.isArray(d.enemies) ? d.enemies.filter((e) => e && e.alive !== false).length : 0;
        if (alive < 1) { recordBlocker(ctx, 'no-target'); return wait(); }
        return pass('rcpt:enter-floor-1:fsm:DUNGEON_WARP:floor=' + r.before.floor + '->1:enemies=' + alive, structPair(r.before, cur));
      },
    },
    'move': {
      enter(ctx) {
        stepBefore(ctx);
        const d = readDebug(ctx, true);
        ctx.moveStart = d && d.player ? { x: d.player.x, z: d.player.z } : null;
        ctx.stepInput = false;
      },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (d.died) return fail('player-defeated');
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        const cur = stateIdOf(getState());
        if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
        const tgt = nearestEnemy(d);
        if (!tgt) { recordBlocker(ctx, 'no-target'); return wait(); }
        const e = getEngine();
        const moved = (ctx.moveStart && d.player) ? Math.hypot(d.player.x - ctx.moveStart.x, d.player.z - ctx.moveStart.z) : 0;
        if (ctx.stepInput && moved < 0.05) recordBlocker(ctx, 'collision');
        if (moved >= 0.5) {
          engSetMove(ctx, e, 0, 0);
          return pass('rcpt:move:input:setMove:delta=' + moved.toFixed(2) + 'm:dist=' + tgt.dist.toFixed(2), structPair(ctx.stepBefore, cur));
        }
        if (tgt.dist <= 1.9 && ctx.stepInput) {
          engSetMove(ctx, e, 0, 0);
          return pass('rcpt:move:input:setMove:engage:dist=' + tgt.dist.toFixed(2), structPair(ctx.stepBefore, cur));
        }
        if (moveToward(ctx, e, tgt)) ctx.stepInput = true;
        return wait();
      },
    },
    'attack': {
      enter(ctx) { stepBefore(ctx); },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (d.died) return fail('player-defeated');
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        const cur0 = stateIdOf(getState());
        if (ctx.stepBefore && (cur0.runId !== ctx.stepBefore.runId || cur0.phase !== ctx.stepBefore.phase)) return fail('run-changed');
        const tgt = nearestEnemy(d);
        if (!tgt) { recordBlocker(ctx, 'no-target'); return wait(); }
        const e = getEngine();
        const ranged = d.heroClass === 'ranger' || d.heroClass === 'mage';
        const reach = ranged ? 7.0 : 2.3;
        if (tgt.dist > reach) { recordBlocker(ctx, 'out-of-range'); moveToward(ctx, e, tgt); return wait(); }
        engSetMove(ctx, e, 0, 0);
        const before = readDebug(ctx, true) || d;
        const res = engCast(ctx, e, 'attack');
        if (!res || res.ok !== true) { recordCastBlocker(ctx, res); return wait(); }
        const after = readDebug(ctx, true);
        if (!after || !after.rt || !after.rt.cds) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        const cd = after.rt.cds.attack;
        const cdBefore = before.rt && before.rt.cds ? before.rt.cds.attack : undefined;
        if (typeof cd === 'number' && cd > numOr(after.time, 0) + 1e-6 && (typeof cdBefore !== 'number' || cd > cdBefore)) {
          const cur = stateIdOf(getState());
          if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
          return pass('rcpt:attack:engine.cast=ok:cds=' + cd.toFixed(2) + ':t=' + numOr(after.time, 0).toFixed(2), structPair(ctx.stepBefore, cur));
        }
        recordBlocker(ctx, 'receipt-unchanged');
        return wait();
      },
    },
    'skill': {
      enter(ctx) { stepBefore(ctx); },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (d.died) return fail('player-defeated');
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        const cur0 = stateIdOf(getState());
        if (ctx.stepBefore && (cur0.runId !== ctx.stepBefore.runId || cur0.phase !== ctx.stepBefore.phase)) return fail('run-changed');
        const ids = Array.isArray(d.classSkills) ? d.classSkills.filter((x) => typeof x === 'string' && x && x !== 'attack') : [];
        if (!ids.length) return fail('no-class-skill');
        const e = getEngine();
        const tgt = nearestEnemy(d);
        const ranged = d.heroClass === 'ranger' || d.heroClass === 'mage';
        if (tgt) {
          const reach = ranged ? 7.5 : 2.6;
          if (tgt.dist > reach) { recordBlocker(ctx, 'out-of-range'); moveToward(ctx, e, tgt); return wait(); }
          engSetMove(ctx, e, 0, 0);
        }
        const before = d;
        for (const id of ids) {
          const res = engCast(ctx, e, id);
          if (res && res.ok === true) {
            const after = readDebug(ctx, true);
            if (!after || !after.rt || !after.rt.cds) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
            const cd = after.rt.cds[id];
            const cdBefore = before.rt && before.rt.cds ? before.rt.cds[id] : undefined;
            if (typeof cd === 'number' && cd > numOr(after.time, 0) + 1e-6 && (typeof cdBefore !== 'number' || cd > cdBefore)) {
              const cur = stateIdOf(getState());
              if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
              return pass('rcpt:skill:engine.cast=' + token(id) + ':cds=' + cd.toFixed(2) + ':t=' + numOr(after.time, 0).toFixed(2), structPair(ctx.stepBefore, cur));
            }
            recordBlocker(ctx, 'receipt-unchanged');
            return wait();
          }
          recordCastBlocker(ctx, res);
        }
        if (!tgt) recordBlocker(ctx, 'no-target');
        return wait();
      },
    },
    'potion': {
      enter(ctx) {
        stepBefore(ctx);
        const d = readDebug(ctx, true);
        const run0 = activeRunOf(getState());
        ctx.potionBase = {
          hpPot: (d && d.rt && d.rt.potions && typeof d.rt.potions.hp === 'number') ? d.rt.potions.hp : null,
          used: run0 ? (Number(run0.potionsUsed) || 0) : 0,
        };
      },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (d.died) return fail('player-defeated');
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        const cur0 = stateIdOf(getState());
        if (ctx.stepBefore && (cur0.runId !== ctx.stepBefore.runId || cur0.phase !== ctx.stepBefore.phase)) return fail('run-changed');
        const e = getEngine();
        const base = ctx.potionBase || { hpPot: null, used: 0 };
        const hpPotNow = (d.rt && d.rt.potions) ? d.rt.potions.hp : null;
        const runNow = activeRunOf(getState());
        const usedNow = runNow ? (Number(runNow.potionsUsed) || 0) : 0;
        if (hpPotNow !== null && base.hpPot !== null && hpPotNow < base.hpPot && usedNow > base.used) {
          const cur = stateIdOf(getState());
          if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
          return pass('rcpt:potion:engine.cast=potion_hp:potions.hp=' + base.hpPot + '->' + hpPotNow + ':run.potionsUsed=' + usedNow, structPair(ctx.stepBefore, cur));
        }
        const hp = d.player ? d.player.hp : null;
        const maxHp = d.player ? d.player.maxHp : null;
        if (typeof hp === 'number' && typeof maxHp === 'number' && hp < maxHp) {
          const res = engCast(ctx, e, 'potion_hp');
          if (res && res.ok === true) {
            const after = readDebug(ctx, true);
            const afterRun = activeRunOf(getState());
            const aPot = (after && after.rt && after.rt.potions) ? after.rt.potions.hp : null;
            const aUsed = afterRun ? (Number(afterRun.potionsUsed) || 0) : 0;
            if (aPot !== null && base.hpPot !== null && aPot < base.hpPot && aUsed > base.used) {
              const cur = stateIdOf(getState());
              if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
              return pass('rcpt:potion:engine.cast=potion_hp:potions.hp=' + base.hpPot + '->' + aPot + ':run.potionsUsed=' + aUsed, structPair(ctx.stepBefore, cur));
            }
            recordBlocker(ctx, 'receipt-unchanged');
          } else {
            recordCastBlocker(ctx, res);
          }
          return wait();
        }
        // 만혈 상태 — 가짜 피해 없이 실제 적에게 맞으러 접근한다(피격은 엔진·FSM이 처리).
        const tgt = nearestEnemy(d);
        if (tgt) {
          if (tgt.dist > 1.6) { recordBlocker(ctx, 'out-of-range'); moveToward(ctx, e, tgt); }
          else engSetMove(ctx, e, 0, 0);
        } else {
          recordBlocker(ctx, 'no-target');
        }
        return wait();
      },
    },
    'dodge': {
      enter(ctx) { stepBefore(ctx); ctx.dodgeAttempted = false; },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (d.died) return fail('player-defeated');
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        const e = getEngine();
        const cur0 = stateIdOf(getState());
        if (ctx.stepBefore && (cur0.runId !== ctx.stepBefore.runId || cur0.phase !== ctx.stepBefore.phase)) return fail('run-changed');
        if (!ctx.dodgeAttempted) {
          const ok = engDodge(ctx, e);
          if (!ok) {
            if (!consumeInputThrew(ctx)) recordBlocker(ctx, numOr(d.dodgeReady, 0) > 0 ? 'cooldown' : 'input-rejected');
            return wait();
          }
          ctx.dodgeAttempted = true;
          const after = readDebug(ctx, true);
          if (!after) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
          const ev = (after.rolling === true) || (numOr(after.dodgeReady, 0) > 0) || (numOr(after.invuln, 0) > 0);
          if (ev) {
            const cur = stateIdOf(getState());
            if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
            return pass('rcpt:dodge:engine.dodge=ok:rolling=' + (after.rolling === true) + ':cd=' + numOr(after.dodgeReady, 0).toFixed(2) + ':invuln=' + numOr(after.invuln, 0).toFixed(2), structPair(ctx.stepBefore, cur));
          }
          recordBlocker(ctx, 'receipt-unchanged');
          return wait();
        }
        const after = readDebug(ctx, true);
        if (after && ((after.rolling === true) || numOr(after.dodgeReady, 0) > 0)) {
          const cur = stateIdOf(getState());
          if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
          return pass('rcpt:dodge:engine.dodge=ok:cd=' + numOr(after.dodgeReady, 0).toFixed(2), structPair(ctx.stepBefore, cur));
        }
        recordBlocker(ctx, 'receipt-unchanged');
        return wait();
      },
    },
    'auto-combat': {
      enter(ctx) {
        stepBefore(ctx);
        const run0 = activeRunOf(getState());
        ctx.killBase = run0 ? (Number(run0.killed) || 0) : 0;
        const e = getEngine();
        ctx.autoHuntOn = engSetAutoHunt(ctx, e, true);
      },
      check(ctx) {
        dismissOverlays(ctx);
        const d = readDebug(ctx);
        if (!d) { recordBlocker(ctx, 'receipt-unchanged'); return wait(); }
        if (d.died) { engSetAutoHunt(ctx, getEngine(), false); return fail('player-defeated'); }
        if (d.frozen) { recordBlocker(ctx, 'frozen'); return wait(); }
        const cur0 = stateIdOf(getState());
        if (ctx.stepBefore && (cur0.runId !== ctx.stepBefore.runId || cur0.phase !== ctx.stepBefore.phase)) return fail('run-changed');
        if (!ctx.autoHuntOn) {
          ctx.autoHuntOn = engSetAutoHunt(ctx, getEngine(), true);
          if (!ctx.autoHuntOn && !consumeInputThrew(ctx)) recordBlocker(ctx, 'input-rejected');
          return wait();
        }
        if (!nearestEnemy(d)) recordBlocker(ctx, 'no-target');
        const run1 = activeRunOf(getState());
        const killed = run1 ? (Number(run1.killed) || 0) : 0;
        if (killed > ctx.killBase) {
          engSetAutoHunt(ctx, getEngine(), false);
          const cur = stateIdOf(getState());
          if (ctx.stepBefore && (cur.runId !== ctx.stepBefore.runId || cur.phase !== ctx.stepBefore.phase)) return fail('run-changed');
          return pass('rcpt:auto-combat:engine.setAutoHunt=true:fsm:DUNGEON_KILL:killed=' + ctx.killBase + '->' + killed, structPair(ctx.stepBefore, cur));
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
  function hookIdentityOf(hr) {
    if (!hr || typeof hr !== 'object') return null;
    return {
      runId: shortStr(hr.render && hr.render.runId, 128),
      buildId: shortStr(hr.buildMeta && hr.buildMeta.value, 128),
      deviceId: shortStr(hr.policy && hr.policy.device, 64),
      epoch: numOr(hr.session && hr.session.epoch, null),
      sessionSeq: numOr(hr.session && hr.session.sessionSeq, null),
    };
  }
  function captureFromHookReport(hr) {
    const x = hookIdentityOf(hr);
    if (!x) return null;
    return { runId: x.runId, buildId: x.buildId, buildExact: false, deviceId: x.deviceId, epoch: x.epoch, sessionSeq: x.sessionSeq };
  }
  // 경량 identity snapshot 정규화 — { epoch, sessionSeq, runId, buildId, exact, deviceId? }
  function normalizeHookIdentitySnapshot(s) {
    if (!s || typeof s !== 'object') return null;
    return {
      runId: shortStr(s.runId, 128),
      buildId: shortStr(s.buildId, 128),
      deviceId: shortStr(s.deviceId, 64),
      epoch: numOr(s.epoch, null),
      sessionSeq: numOr(s.sessionSeq, null),
      exact: s.exact === true,
    };
  }
  function identityFromAny(x) {
    if (!x || typeof x !== 'object') return null;
    if (x.render || x.session || x.buildMeta) return hookIdentityOf(x);
    return normalizeHookIdentitySnapshot(x);
  }
  function hookIdentityMissingFields(id) {
    if (!id) return ['runId', 'epoch', 'sessionSeq', 'buildId'];
    const missing = [];
    if (!id.runId) missing.push('runId');
    if (id.epoch === null || id.epoch === undefined) missing.push('epoch');
    if (id.sessionSeq === null || id.sessionSeq === undefined) missing.push('sessionSeq');
    if (!id.buildId) missing.push('buildId');
    return missing;
  }
  // 50ms tick용 경량 신원 읽기 — 훅의 getIdentitySnapshot만 호출한다(full getReport 없음 · DOT #8000145218 P1).
  function peekHookIdentity() {
    if (!hook) return { available: false, source: 'no-hook', identity: null };
    if (typeof hook.getIdentitySnapshot === 'function') {
      callCounts.identitySnapshotCalls += 1;
      try {
        const id = normalizeHookIdentitySnapshot(hook.getIdentitySnapshot());
        return { available: true, source: 'identity-snapshot', identity: id };
      } catch {
        return { available: true, source: 'identity-snapshot', identity: null, failed: true };
      }
    }
    if (typeof hook.getReport === 'function') {
      const hr = peekHookReport();
      const id = hr ? hookIdentityOf(hr) : null;
      return { available: true, source: 'report-fallback', identity: id };
    }
    return { available: true, source: 'unavailable', identity: null };
  }
  function identityMatches(ctx, hri) {
    if (!ctx || !hri) return false;
    const f = ctx.hookIdentity;
    if (!f) return false;
    if (f.runId === null || hri.runId === null) return false;
    if (f.runId !== hri.runId) return false;
    if (f.epoch !== null && hri.epoch !== null && f.epoch !== hri.epoch) return false;
    if (f.sessionSeq !== null && hri.sessionSeq !== null && f.sessionSeq !== hri.sessionSeq) return false;
    if (f.buildId !== null && hri.buildId !== null && f.buildId !== hri.buildId) return false;
    return true;
  }
  function identityDriftOf(ctx, cur) {
    if (!ctx) return null;
    const frozen = ctx.hookIdentity;
    if (!frozen) {
      // 최초에 훅 신원이 없었는데(독립 실행) 도중 훅 신원이 등장 — 최초 ID 고정 원칙 위반으로 분리.
      if (cur && cur.runId) {
        return { reason: 'capture-identity-changed', fields: ['hookAppeared'], expected: null,
          observed: { runId: cur.runId, epoch: cur.epoch, sessionSeq: cur.sessionSeq } };
      }
      return null;
    }
    if (!cur) {
      // 고정된 훅 신원이 도중 사라짐/누락 — 확인 불가로 보수 중단(기존 completion에 연결 금지).
      return { reason: 'capture-identity-changed', fields: ['hookIdentityMissing'],
        expected: { runId: frozen.runId, epoch: frozen.epoch, sessionSeq: frozen.sessionSeq, buildId: frozen.buildId }, observed: null };
    }
    const diffs = [];
    if (frozen.runId !== null && cur.runId !== frozen.runId) diffs.push('runId');
    if (frozen.epoch !== null && cur.epoch !== null && cur.epoch !== frozen.epoch) diffs.push('epoch');
    if (frozen.epoch !== null && cur.epoch === null) diffs.push('epoch');
    if (frozen.sessionSeq !== null && cur.sessionSeq !== null && cur.sessionSeq !== frozen.sessionSeq) diffs.push('sessionSeq');
    if (frozen.sessionSeq !== null && cur.sessionSeq === null) diffs.push('sessionSeq');
    if (frozen.buildId !== null && cur.buildId !== null && cur.buildId !== frozen.buildId) diffs.push('buildId');
    if (frozen.buildId !== null && cur.buildId === null) diffs.push('buildId');
    if (!diffs.length) return null;
    return { reason: 'capture-identity-changed', fields: diffs,
      expected: { runId: frozen.runId, epoch: frozen.epoch, sessionSeq: frozen.sessionSeq, buildId: frozen.buildId },
      observed: { runId: cur.runId, epoch: cur.epoch, sessionSeq: cur.sessionSeq, buildId: cur.buildId } };
  }
  function checkIdentity(ctx, override) {
    if (!ctx) return null;
    if (ctx.captureIdentityMismatch) return ctx.captureIdentityMismatch;
    let cur = null;
    if (override !== undefined && override !== null) cur = identityFromAny(override);
    else {
      const hi = peekHookIdentity();
      cur = hi.identity;
    }
    const d = identityDriftOf(ctx, cur);
    if (d) ctx.captureIdentityMismatch = d;
    return d;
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
      beforeRunId: s.beforeRunId === undefined ? null : s.beforeRunId,
      afterRunId: s.afterRunId === undefined ? null : s.afterRunId,
      beforePhase: s.beforePhase === undefined ? null : s.beforePhase,
      afterPhase: s.afterPhase === undefined ? null : s.afterPhase,
      startedAtMs: s.startedAtMs, endedAtMs: s.endedAtMs, reason: s.reason,
      diagnostics: s.diagnostics ? cloneJson(s.diagnostics) : null,
    }));
    // 최초 고정(capture identity) — rawRef/현재 훅 신원이 아니라 시작 시점에 frozen한 값만 쓴다(DOT P1-5).
    const capRunId = ctx.captureRunId || null;
    const buildId = ctx.hookBuildId || null;
    const deviceId = ctx.hookDeviceId || null;
    const safeRawRef = (rawRef && ctx.captureRunId && rawRef.runId === ctx.captureRunId && !ctx.captureIdentityMismatch) ? rawRef : null;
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
      titleOnly: titleOnly,
      captureIdentityFrozen: !!(ctx.hookIdentity && ctx.hookIdentity.runId),
      captureIdentitySource: (ctx.hookIdentity && ctx.hookIdentity.runId) ? 'hook-render-runId' : 'attemptId-fallback-not-identity',
      captureIdentityUid: ctx.hookIdentity && ctx.hookIdentity.runId ? token(ctx.hookIdentity.runId) : null,
      captureIdentityMismatch: ctx.captureIdentityMismatch || null,
      hookIdentityStatus: ctx.hookIdentityStatus || (ctx.hookIdentity && ctx.hookIdentity.runId ? 'frozen' : (hook ? 'invalid-missing' : 'independent-qa-no-hook')),
      hookIdentityError: ctx.hookIdentityError || null,
      ownershipLost: !!ctx.ownershipLost,
      stage: AUTOPLAY_STAGE.stage,
      stageId: AUTOPLAY_STAGE.id,
      stageLabel: AUTOPLAY_STAGE.label,
      scope: {
        stage: AUTOPLAY_STAGE.stage, id: AUTOPLAY_STAGE.id, label: AUTOPLAY_STAGE.label,
        includedSteps: [...AUTOPLAY_STAGE.included], notIncluded: [...AUTOPLAY_STAGE.notIncluded],
      },
      startFailure: ctx.startFailure || null,
      isolationError: ctx.isolationError || null,
      isolationEndError: ctx.isolationEndError || null,
      isolationRestoreOk: ctx.isolationRestoreOk === undefined ? null : ctx.isolationRestoreOk,
      restorePending: !!(ctx.isolationInfo && ctx.isolationInfo.restorePending),
      restoreMessage: (ctx.isolationInfo && ctx.isolationInfo.restoreMessage) || ctx.restoreMessage || null,
      instrumentation: {
        ticks: callCounts.ticks,
        identitySnapshotCalls: callCounts.identitySnapshotCalls,
        hookFullReportCalls: callCounts.hookReportCalls,
        note: 'tick 경로는 경량 identitySnapshot만 사용한다 — hook full report(getReport)는 종료/내보내기에서만 호출된다.',
      },
      isolation: ctx.isolationInfo
        ? { ...ctx.isolationInfo, freshState: !!(ctx.isolationInfo.freshState || ctx.freshStateApplied), seed: ctx.seed }
        : (ctx.isolationError ? { kind: 'explicit-memory-save-backend', active: false, ok: false, restoreOk: false, error: ctx.isolationError } : (ctx.freshStateApplied ? { kind: 'state-only', freshState: true, seed: ctx.seed } : null)),
      activeStepId: (running && ctx.active) ? ctx.active.id : null,
      steps,
      summary: sum,
      overlaysDismissed: ctx.overlaysDismissed || 0,
      rawCaptureRef: safeRawRef,
      plan: AUTOPLAY_PLAN.map((p) => ({ id: p.id, timeoutMs: p.timeoutMs })),
      notes: [
        'attested:false — 이 보고서는 실기기 하드웨어 증명이 아니다. status:completed는 "모든 step이 실제 receipt와 함께 완료됨"을 뜻하며 통과·승인(finalPass)이 아니다.',
        '범위: 현재 시나리오는 1단계(1층 진입·이동·기본 전투·처치 1회)만 다룬다. loot/equip(전리품·장비)·귀환(return-to-town)·재진입(re-entry)·다층 진행은 아직 포함하지 않았다.',
        'pass step은 정식 FSM intent·엔진 입력 API(cast/dodge/setMove/setAutoHunt)의 실제 반환과 before/after runId·phase 변화를 확인한 것만 기록한다. receiptId는 짧은 증거 문자열이고 before/after runId·phase는 steps[].beforeRunId·afterRunId·beforePhase·afterPhase 구조화 필드로 따로 보존한다(긴 runId에서도 잘리지 않음). receipt 없는 완료 주장은 unknown으로 강등한다. 기존 상태만으로 START/이동/층 진입을 pass 처리하지 않는다.',
        'ui.js render()의 queueMicrotask(() => ENTER_DUNGEON{ village:true }) 같은 호스트 자동 진입은 main.dispatch가 QA 훅에 넘긴 FSM 영수증(before/after phase·runId, 같은 세션)이 이번 실행의 정식 증거로 일치할 때만 pass로 인정한다(영수증 없는 자동 진입은 already-in-dungeon-without-entry로 실패, 중복 진입 dispatch 금지).',
        '훅 신원이 없거나 일부(runId/epoch/sessionSeq/buildId) 누락이면 시작을 보수 중단(hook-identity-invalid)하고 기존 completion에 연결하지 않는다. 훅 자체가 없는 단위테스트만 명시적 독립 QA(hookIdentityStatus:independent-qa-no-hook, captureIdentitySource:attemptId-fallback-not-identity)로 분리한다.',
        'restorePending(이전 store.state/backend 복원 미확인)이면 메모리 backend를 유지해 원본 write를 차단하고, 새 실행을 즉시 거부하며(status:failed, restorePending:true) 페이지 새로고침 또는 복원 재시도(retryEnd) 후 안전 종료하도록 안내한다.',
        '실패·타임아웃·취소는 status:failed|cancelled와 steps[].outcome(fail|timeout|cancelled|unknown)으로 정직하게 분리한다. backend 소유권 상실은 status:failed·endReason:backend-stolen, 캡처 신원 변경은 capture-identity-changed로 분리한다.',
        'steps[].diagnostics(checks·wall/sim delta·frozen·input attempts/ack·좌표 start/end/maxDelta·targetDist·blockerCounts·lastBlocker)는 차단 원인 기록일 뿐이다. village-move는 check마다 setMove를 재assert하고 delta<0.05 지속 시 4방향을 회전하지만, timeout 연장·강제 통과는 없으며 timeout step의 reason은 timeout 그대로다.',
        '저장 격리: save.js의 명시적 테스트 전용 메모리 backend(소유권 token 잠금)로만 읽기·쓰기·삭제하며 localStorage 원본 키(sw:save:v1·.bak)는 읽지도·쓰지도·삭제하지도 않는다(원본 복사/복원·프로토타입 패치 없음). begin은 기존 state clone 확인 전 거부하고, 종료 시 이전 store.state 복원 성공을 확인한 뒤에만 backend를 원복한다. 복원 실패 시 메모리 backend를 유지해 원본 write를 차단하고 status:failed·endReason:isolation-restore-failed로 보고한다. 모든 tick/action 전에 verify()로 소유권을 확인한다.',
        '시작 조건: 기존 state가 TITLE일 때만 시작한다(실게임 syncDungeon 안전성). 다른 phase에서는 started:false·endReason:not-title-phase로 거부한다.',
        'overlay 자동 클릭은 AUTOPLAY_ALLOWED_OVERLAY_CLICKS에 명시된 QA 허용 셀렉터만 사용한다(generic button 없음). 스토리 분기는 AUTOPLAY_BEAT_CHOICE_BRANCHES에 명시된 시나리오 분기(제목 일치 + 지정 선택지)만 클릭한다.',
        'rawCaptureRef는 #635 device_qa_hook_v1.js 보고서(render.runId·buildMeta·classification·frameTiming 요약)를 가리킨다. 시작 시점 capture identity(runId·epoch)를 고정하며 변경 감지 시 rawCaptureRef를 비우고 capture-identity-changed로 실패 처리한다. build는 host-reported 참고값이며 exact:false다.',
      ],
    };
  }
  function peekHookReport() {
    try {
      if (hook && typeof hook.getReport === 'function') {
        callCounts.hookReportCalls += 1;
        return hook.getReport();
      }
    } catch { /* noop */ }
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
      titleOnly: titleOnly, captureIdentityFrozen: false, captureIdentitySource: 'idle', captureIdentityMismatch: null, ownershipLost: false,
      stage: AUTOPLAY_STAGE.stage, stageId: AUTOPLAY_STAGE.id, stageLabel: AUTOPLAY_STAGE.label,
      scope: { stage: AUTOPLAY_STAGE.stage, id: AUTOPLAY_STAGE.id, label: AUTOPLAY_STAGE.label, includedSteps: [...AUTOPLAY_STAGE.included], notIncluded: [...AUTOPLAY_STAGE.notIncluded] },
      startFailure: null, isolationError: null, isolationEndError: null, isolationRestoreOk: null,
      status: 'idle', cancelled: false, endReason: null, durationMs: 0,
      startedAtMs: null, endedAtMs: null, seed: null, isolation: null, activeStepId: null,
      steps: [], summary: summaryOf([]), overlaysDismissed: 0, rawCaptureRef: rawRef,
      plan: AUTOPLAY_PLAN.map((p) => ({ id: p.id, timeoutMs: p.timeoutMs })),
      notes: ['아직 자동플레이가 시작되지 않았습니다(status:idle). attested:false · finalPass:false. 범위: 1단계(1층 진입·처치 1회)만 — loot/equip·귀환·재진입 미포함.'],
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
    ctx.stepBefore = null;
    ctx.diag = newDiag();
    ctx.lastInputThrew = false;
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
    const curId = stateIdOf(getState());
    const sb = ctx.stepBefore || null;
    const ps = ctx.pendingStructured || null;
    const struct = ps || structPair(sb, curId);
    ctx.steps.push({
      id: rec.id, index: ctx.steps.length,
      outcome: receiptId || outcome !== 'pass' ? outcome : 'unknown',
      receiptId,
      beforeRunId: struct.beforeRunId, afterRunId: struct.afterRunId,
      beforePhase: struct.beforePhase, afterPhase: struct.afterPhase,
      startedAtMs: startedAt, endedAtMs: endedAt, reason,
      diagnostics: finalizeDiag(ctx, startedAt, endedAt),
    });
    ctx.token = null; ctx.active = null; ctx.stepStartedAt = null; ctx.enterError = null; ctx.pendingStructured = null;
    return true;
  }
  function finalize(kind, endReason, opts = {}) {
    if (!run || run.phase !== 'running') return;
    const ctx = run;
    const t = clock();
    ctx.phase = 'finished';
    ctx.status = kind;
    ctx.endReason = endReason || kind;
    ctx.cancelled = kind === 'cancelled';
    ctx.tEnd = t;
    ctx.durationMs = Math.max(0, t - ctx.tStart);
    const alive = ownershipOk(ctx);
    const stolen = opts.stolen === true || endReason === 'backend-stolen' || !alive;
    if (stolen) {
      // backend 소유권 상실 — 엔진 action·state 복원·원본 write 어느 것도 하지 않고 즉시 안전 종료.
      ctx.ownershipLost = true;
      ctx.status = 'failed';
      ctx.endReason = 'backend-stolen';
      ctx.cancelled = false;
      ctx.isolationRestoreOk = false;
      ctx.isolationEndError = 'backend-stolen';
      const baseIso = ctx.isolationInfo || { kind: 'explicit-memory-save-backend', ok: false };
      ctx.isolationInfo = { ...baseIso, active: false, restoreOk: false, restoreError: 'backend-stolen', ownershipLost: true, explicitBackend: false, restorePending: false };
    } else {
      // 종료 직전에도 capture identity 확인 — 완료와 동시에 훅 epoch가 바뀐 경우 완료 주장 금지(DOT P1-5).
      try {
        const hiNow = peekHookIdentity();
        const driftNow = identityDriftOf(ctx, hiNow.identity);
        if (driftNow && !ctx.captureIdentityMismatch) {
          ctx.captureIdentityMismatch = driftNow;
          if (ctx.status === 'completed' || ctx.status === 'cancelled') { ctx.status = 'failed'; ctx.endReason = driftNow.reason || 'capture-identity-changed'; ctx.cancelled = false; }
        }
      } catch { /* noop */ }
      // 엔진 입력 정지(멱등 — setMove(0,0)·setAutoHunt(false))
      try { stopEngineInput(ctx); } catch { /* noop */ }
      // 저장 격리 해제(이전 state 복원 확인 후 backend 원복) — 예외를 숨기지 않는다.
      if (ctx.isolationBegan && isolation && typeof isolation.end === 'function') {
        const store = game && typeof game.getStore === 'function' ? game.getStore() : null;
        try {
          ctx.isolationEnd = isolation.end(store);
          if (ctx.isolationInfo && ctx.isolationEnd) ctx.isolationInfo = { ...ctx.isolationInfo, ...ctx.isolationEnd };
          ctx.isolationRestoreOk = !(ctx.isolationEnd && ctx.isolationEnd.restoreOk === false);
          if (ctx.isolationEnd && ctx.isolationEnd.ownershipLost) {
            ctx.ownershipLost = true; ctx.status = 'failed'; ctx.endReason = 'backend-stolen'; ctx.cancelled = false;
          }
        } catch (e) {
          ctx.isolationEndError = errText(e);
          ctx.isolationRestoreOk = false;
          let snapIso = null;
          try { snapIso = typeof isolation.snapshot === 'function' ? isolation.snapshot() : null; } catch { snapIso = null; }
          const mergedIso = ctx.isolationInfo
            ? { ...ctx.isolationInfo, ...(snapIso || {}), restoreOk: false, restoreError: ctx.isolationEndError }
            : { kind: 'explicit-memory-save-backend', ...(snapIso || {}), ok: false, restoreOk: false, restoreError: ctx.isolationEndError };
          mergedIso.active = snapIso ? !!snapIso.active : false;
          ctx.isolationInfo = mergedIso;
          // 격리 원복 실패/소유권 상실은 P0 — 완료(completed)로 보고하지 않는다.
          const isStolen = /backend-stolen/.test(ctx.isolationEndError) || !!(snapIso && snapIso.ownershipLost);
          if (isStolen) {
            ctx.ownershipLost = true;
            ctx.status = 'failed'; ctx.endReason = 'backend-stolen'; ctx.cancelled = false;
            ctx.isolationInfo = { ...ctx.isolationInfo, ownershipLost: true, explicitBackend: false, active: false, restorePending: false };
          } else {
            if (ctx.status === 'completed' || ctx.status === 'cancelled') { ctx.status = 'failed'; ctx.endReason = 'isolation-restore-failed'; ctx.cancelled = false; }
            else if (ctx.endReason !== 'isolation-restore-failed') ctx.endReason = 'isolation-restore-failed';
            // backend 유지(원본 write 차단) 정직 표기 + restorePending 안내
            ctx.isolationInfo = { ...ctx.isolationInfo, active: !!(snapIso && snapIso.active), explicitBackend: !!(snapIso && snapIso.explicitBackend), restorePending: true, restoreMessage: (snapIso && snapIso.restoreMessage) || ctx.isolationInfo.restoreMessage || '저장 복원이 완료되지 않았습니다. 새 실행이 거부됩니다 — 새로고침하거나 복원을 재시도해 안전하게 종료하세요.' };
          }
        }
      }
    }
    // 훅 보고서에 첨부될 스냅샷을 먼저 캐시(재귀 방지)
    ctx.attachable = buildReportBody(ctx, null);
    let rawRef = null;
    try {
      const hr = peekHookReport();
      if (hr && !ctx.captureIdentityMismatch) {
        const hri = hookIdentityOf(hr);
        if (identityMatches(ctx, hri)) rawRef = buildRawCaptureRef(hr);
      }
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
      captureRunId: null, hookBuildId: null, hookDeviceId: null, hookIdentity: null,
      hookIdentityStatus: hook ? 'invalid-missing' : 'independent-qa-no-hook', hookIdentityError: null,
      captureIdentityMismatch: null, ownershipLost: false, actionCount: 0, stepBefore: null,
      hostReceiptBaseline: 0, villageHostReceipt: null, pendingStructured: null,
      isolationInfo: null, isolationEnd: null, isolationBegan: false, isolationRestoreOk: null,
      isolationError: null, isolationEndError: null, startFailure: null, restorePending: false, restoreMessage: null,
      attachable: null, finalReport: null,
    };
    // 훅 신원 — 경량 identitySnapshot에서 읽어 시작 시점에 고정한다(최초 runId/epoch 고정 · DOT P1-5).
    //  · 훅이 있는데 신원이 없거나 일부(runId/epoch/sessionSeq/buildId) 누락이면 확인 불가 — 시작 시 보수 중단.
    try {
      if (hook) {
        const hi = peekHookIdentity();
        const id = hi.identity;
        const missing = hookIdentityMissingFields(id);
        if (!id || missing.length === 4) {
          ctx.hookIdentityStatus = 'invalid-missing';
          ctx.hookIdentityError = { reason: 'hook-identity-missing', source: hi.source, missing };
        } else if (missing.length) {
          ctx.hookIdentityStatus = 'invalid-partial';
          ctx.hookIdentityError = { reason: 'hook-identity-partial', source: hi.source, missing };
        } else {
          ctx.hookIdentity = { runId: id.runId, buildId: id.buildId, deviceId: id.deviceId, epoch: id.epoch, sessionSeq: id.sessionSeq };
          ctx.captureRunId = id.runId; ctx.hookBuildId = id.buildId; ctx.hookDeviceId = id.deviceId;
          ctx.hookIdentityStatus = 'frozen';
        }
      }
    } catch { ctx.hookIdentityStatus = 'invalid-missing'; ctx.hookIdentityError = { reason: 'hook-identity-missing', source: 'exception', missing: ['runId', 'epoch', 'sessionSeq', 'buildId'] }; }
    ctx.hostReceiptBaseline = latestHostReceiptSeq(); // 시작 전 영수증은 이번 run 증거가 아니다
    return ctx;
  }

  function abortOwnedFailure(ctx, t, endReason, opts = {}) {
    if (!ctx || ctx.phase !== 'running') return;
    ctx.pendingStructured = null;
    try {
      const snap = ctx.runner.snapshot();
      if (snap.state === 'running' && ctx.token) {
        let settled = false;
        try { settled = ctx.runner.finish(ctx.token, t, 'fail', endReason); } catch { settled = false; }
        if (!settled) { try { ctx.runner.cancel(t); } catch { /* noop */ } }
        absorbRecord(ctx, t);
      } else if (snap.state === 'running') {
        try { ctx.runner.cancel(t); } catch { /* noop */ }
        absorbRecord(ctx, t);
      } else if (snap.state === 'ready') {
        try { ctx.runner.cancel(t); } catch { /* noop */ }
        if (ctx.runner.snapshot().records.length > ctx.steps.length) absorbRecord(ctx, t);
      }
    } catch { /* noop */ }
    finalize('failed', endReason, opts);
  }

  /* ── 공개 API ── */
  // 시작 전에 격리/fresh 검증이 실패하면 실제 입력·엔진 동작 없이 즉시 종료한다(fail-closed).
  //  · started:true 금지 · status:'failed' · endReason:'isolation-failed' · steps:[]
  function failBeforeStart(ctx, endReason, detail) {
    const t = clock();
    ctx.phase = 'finished';
    ctx.status = 'failed';
    ctx.endReason = endReason || 'isolation-failed';
    ctx.cancelled = false;
    ctx.tEnd = t;
    ctx.durationMs = Math.max(0, t - ctx.tStart);
    ctx.startFailure = String(detail || ctx.endReason).slice(0, 160);
    ctx.isolationRestoreOk = null;
    // 시작 전 격리/fresh 실패 — 아직 어떤 엔진 입력도 내보내지 않았으므로 엔진/입력 API를 호출하지 않는다.
    if (ctx.isolationBegan && isolation && typeof isolation.end === 'function') {
      const store = game && typeof game.getStore === 'function' ? game.getStore() : null;
      try {
        ctx.isolationEnd = isolation.end(store);
        if (ctx.isolationInfo && ctx.isolationEnd) ctx.isolationInfo = { ...ctx.isolationInfo, ...ctx.isolationEnd };
        ctx.isolationRestoreOk = !(ctx.isolationEnd && ctx.isolationEnd.restoreOk === false);
      } catch (e) {
        ctx.isolationEndError = errText(e);
        ctx.isolationRestoreOk = false;
        let snapIso = null; try { snapIso = typeof isolation.snapshot === 'function' ? isolation.snapshot() : null; } catch { snapIso = null; }
        const mergedIso2 = ctx.isolationInfo
          ? { ...ctx.isolationInfo, ...(snapIso || {}), restoreOk: false, restoreError: ctx.isolationEndError }
          : { kind: 'explicit-memory-save-backend', ...(snapIso || {}), ok: false, restoreOk: false, restoreError: ctx.isolationEndError };
        mergedIso2.active = snapIso ? !!snapIso.active : false;
        ctx.isolationInfo = mergedIso2;
      }
    }
    let rawRef = null;
    try {
      if (ctx.hookIdentity) { // 신원이 고정된 경우에만 종료 시 full report 1회(없으면 연결할 capture 자체가 없다)
        const hr = peekHookReport();
        if (hr && identityMatches(ctx, hookIdentityOf(hr))) rawRef = buildRawCaptureRef(hr);
      }
    } catch { rawRef = null; }
    ctx.finalReport = buildReportBody(ctx, rawRef);
    ctx.attachable = ctx.finalReport;
    finishedReport = ctx.finalReport;
    try { if (typeof options.onFinish === 'function') options.onFinish(cloneJson(ctx.finalReport)); } catch { /* noop */ }
  }

  function start() {
    const t = clock();
    if (run && run.phase === 'running') {
      return { started: false, alreadyRunning: true, attemptId: run.attemptId, status: 'running' };
    }
    if (!game || typeof game.getState !== 'function' || typeof game.dispatch !== 'function') {
      return { started: false, reason: 'game-api-unavailable', status: 'idle' };
    }
    // 0-a) restorePending — 이전 복원 미확인 상태면 어떤 조건보다 먼저 새 실행을 즉시 거부(안전 종료/재시도 안내).
    if (isolation && typeof isolation.snapshot === 'function') {
      let snapIso = null;
      try { snapIso = isolation.snapshot(); } catch { snapIso = null; }
      if (snapIso && snapIso.restorePending) {
        const ctxRp = createRunCtx(t);
        run = ctxRp; finishedReport = null;
        ctxRp.isolationInfo = { ...snapIso, ok: false };
        ctxRp.restorePending = true;
        ctxRp.restoreMessage = snapIso.restoreMessage || RESTORE_PENDING_MESSAGE;
        ctxRp.isolationError = 'restore-pending-retry-required';
        failBeforeStart(ctxRp, 'isolation-failed', ctxRp.isolationError);
        return { started: false, alreadyRunning: false, attemptId: ctxRp.attemptId, status: 'failed', endReason: 'isolation-failed', reason: 'isolation-failed', isolationError: ctxRp.isolationError, restorePending: true, restoreMessage: ctxRp.restoreMessage };
      }
    }
    // 0) TITLE 전용 시작 가드 — 실게임 syncDungeon은 다른 run.id에서 runtime을 초기화하므로
    //    진행 중 state(HUB/DUNGEON 등)에서 시작하면 state JSON 복원만으로 원래 전투를 되돌릴 수 없다.
    if (titleOnly) {
      const st0 = getState();
      const ph = st0 && typeof st0.phase === 'string' ? st0.phase : null;
      if (ph !== 'TITLE') {
        const ctxBad = createRunCtx(t);
        run = ctxBad; finishedReport = null;
        failBeforeStart(ctxBad, 'not-title-phase', 'requires-title-phase:' + (ph || 'unknown'));
        return { started: false, alreadyRunning: false, attemptId: ctxBad.attemptId, status: 'failed', endReason: 'not-title-phase', reason: 'requires-title-phase' };
      }
    }
    const ctx = createRunCtx(t);
    run = ctx;
    finishedReport = null;
    const store = game && typeof game.getStore === 'function' ? game.getStore() : null;

    // 0-b) 훅 신원 부재/부분 누락 — 확인 불가로 보수 중단(기존 completion에 연결 금지 · 시작 전 입력 0)
    if (ctx.hookIdentityError) {
      const hie = ctx.hookIdentityError;
      const detail = (hie.reason || 'hook-identity-missing') + (Array.isArray(hie.missing) && hie.missing.length ? ':' + hie.missing.join(',') : '');
      failBeforeStart(ctx, 'hook-identity-invalid', detail);
      return { started: false, alreadyRunning: false, attemptId: ctx.attemptId, status: 'failed', endReason: 'hook-identity-invalid', reason: 'hook-identity-invalid', hookIdentityError: hie };
    }

    // 1) 저장 격리 begin — 실패/예외면 절대 started:true 금지 · fresh state·입력·엔진 동작 0
    if (isolation) {
      if (typeof isolation.begin !== 'function') {
        ctx.isolationError = 'isolation-api-missing';
        failBeforeStart(ctx, 'isolation-failed', ctx.isolationError);
        return { started: false, alreadyRunning: false, attemptId: ctx.attemptId, status: 'failed', endReason: 'isolation-failed', reason: 'isolation-failed', isolationError: ctx.isolationError };
      }
      try {
        const info = isolation.begin(store, ctx.seed);
        if (!info || info.ok === false || info.active === false) {
          ctx.isolationError = (info && (info.beginError || info.error)) || 'isolation-begin-returned-inactive';
          if (info) {
            ctx.isolationInfo = { ...info, ok: false }; // restorePending/restoreMessage 표기를 보고서에 보존
            if (info.restorePending) { ctx.restorePending = true; ctx.restoreMessage = info.restoreMessage || '저장 복원이 완료되지 않았습니다. 새 실행이 거부됩니다 — 새로고침하거나 복원을 재시도해 안전하게 종료하세요.'; }
          }
          failBeforeStart(ctx, 'isolation-failed', ctx.isolationError);
          return { started: false, alreadyRunning: false, attemptId: ctx.attemptId, status: 'failed', endReason: 'isolation-failed', reason: 'isolation-failed', isolationError: ctx.isolationError, restorePending: !!ctx.restorePending, restoreMessage: ctx.restoreMessage || null };
        }
        ctx.isolationBegan = true;
        ctx.isolationInfo = info;
      } catch (e) {
        ctx.isolationError = errText(e);
        failBeforeStart(ctx, 'isolation-failed', ctx.isolationError);
        return { started: false, alreadyRunning: false, attemptId: ctx.attemptId, status: 'failed', endReason: 'isolation-failed', reason: 'isolation-failed', isolationError: ctx.isolationError };
      }
    }
    // 2) fresh 임시 상태로 교체 — 적용을 확인하기 전에는 입력 금지
    if (createFresh) {
      try {
        const fresh = createFresh(ctx.seed, game && typeof game.getCtx === 'function' ? game.getCtx() : null);
        if (!fresh || !store || typeof store.set !== 'function') throw new Error('fresh-state-unavailable');
        store.set(fresh);
        const applied = getState();
        if (!applied || typeof applied !== 'object' || applied.phase !== fresh.phase) throw new Error('fresh-state-not-applied');
        ctx.freshStateApplied = true;
        if (isolation && typeof isolation.markFreshState === 'function') isolation.markFreshState(true);
        if (ctx.isolationInfo) ctx.isolationInfo = { ...ctx.isolationInfo, freshState: true, seed: ctx.seed };
      } catch (e) {
        ctx.freshStateError = errText(e);
        ctx.isolationError = 'fresh-state-failed:' + ctx.freshStateError;
        failBeforeStart(ctx, 'isolation-failed', ctx.isolationError);
        return { started: false, alreadyRunning: false, attemptId: ctx.attemptId, status: 'failed', endReason: 'isolation-failed', reason: 'fresh-state-failed', isolationError: ctx.isolationError };
      }
    }
    // 3) 격리 활성 재확인 — 확인 없이는 입력 금지
    if (isolation) {
      let verified = true;
      if (typeof isolation.verify === 'function') { try { verified = isolation.verify() === true; } catch { verified = false; } }
      if (!verified) {
        ctx.isolationError = 'isolation-verify-failed';
        failBeforeStart(ctx, 'isolation-failed', ctx.isolationError);
        return { started: false, alreadyRunning: false, attemptId: ctx.attemptId, status: 'failed', endReason: 'isolation-failed', reason: 'isolation-failed', isolationError: ctx.isolationError };
      }
    }
    return { started: true, alreadyRunning: false, attemptId: ctx.attemptId, runId: ctx.captureRunId || ctx.attemptId, status: 'running', isolationVerified: !!isolation };
  }

  function tick() {
    if (!run || run.phase !== 'running') return snapshot();
    const ctx = run;
    const t = clock();
    callCounts.ticks += 1;
    // 모든 실제 tick 전에 backend 소유권 + capture identity 확인(DOT P0-2 · P1-5) — 경량 identitySnapshot만 사용.
    if (!ownershipOk(ctx)) { abortOwnedFailure(ctx, t, 'backend-stolen', { stolen: true }); return snapshot(); }
    let drift = checkIdentity(ctx);
    if (drift) { abortOwnedFailure(ctx, t, drift.reason || 'capture-identity-changed'); return snapshot(); }
    try {
      if (!ctx.token) {
        const snap = ctx.runner.snapshot();
        if (snap.state === 'ready') {
          beginStep(ctx, t);
          if (!ownershipOk(ctx)) { abortOwnedFailure(ctx, t, 'backend-stolen', { stolen: true }); return snapshot(); }
          drift = checkIdentity(ctx);
          if (drift) { abortOwnedFailure(ctx, t, drift.reason || 'capture-identity-changed'); return snapshot(); }
        }
        else if (snap.state === 'completed') { finalize('completed', 'all-steps-passed'); return snapshot(); }
        else if (snap.state === 'blocked') { finalize('failed', blockedEndReason(ctx)); return snapshot(); }
        else if (snap.state === 'cancelled') { finalize('cancelled', ctx.cancelReason || 'cancelled-by-user'); return snapshot(); }
        else return snapshot();
      }
      if (ctx.token) {
        if (!ownershipOk(ctx)) { abortOwnedFailure(ctx, t, 'backend-stolen', { stolen: true }); return snapshot(); }
        const timedOut = ctx.runner.tick(t);
        if (timedOut) {
          ctx.pendingStructured = null;
          absorbRecord(ctx, t);
          finalize('failed', 'step-timeout');
          return snapshot();
        }
        const h = HANDLERS[ctx.active ? ctx.active.id : ''];
        let result = null;
        if (h && typeof h.check === 'function') {
          if (ctx.diag) ctx.diag.checks += 1;
          try { result = h.check(ctx, t); } catch (e) { result = unknown('handler-error:' + errText(e)); }
        }
        // action 수행 중 backend가 바뀌었으면 그 결과를 절대 반영하지 않고 즉시 안전 종료.
        if (ctx.ownershipLost || !ownershipOk(ctx)) { abortOwnedFailure(ctx, t, 'backend-stolen', { stolen: true }); return snapshot(); }
        drift = checkIdentity(ctx);
        if (drift) { abortOwnedFailure(ctx, t, drift.reason || 'capture-identity-changed'); return snapshot(); }
        if (result && result.done) {
          ctx.pendingStructured = result.structured || structPair(ctx.stepBefore, stateIdOf(getState()));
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
    if (!ownershipOk(ctx)) { abortOwnedFailure(ctx, t, 'backend-stolen', { stolen: true }); return true; }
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
  // 설치 래퍼 전용 — 타이머/리스너 설치 실패 등 fail-close 종료.
  function abort(reasonText) {
    if (!run || run.phase !== 'running') return false;
    const ctx = run;
    const t = clock();
    const reason = (typeof reasonText === 'string' && reasonText) ? reasonText.slice(0, 120) : 'aborted';
    ctx.cancelReason = reason;
    abortOwnedFailure(ctx, t, reason);
    return true;
  }

  function reportSnapshotNow() {
    if (!run) return cloneJson(idleReport());
    if (run.phase === 'running') {
      const rawRef = (() => {
        try { const hr = peekHookReport(); return (hr && identityMatches(run, hookIdentityOf(hr))) ? buildRawCaptureRef(hr) : null; }
        catch { return null; }
      })();
      return buildReportBody(run, rawRef);
    }
    if (run.finalReport) return run.finalReport;
    return idleReport();
  }
  function getReport() {
    if (run && run.phase === 'running') {
      if (!ownershipOk(run)) { abortOwnedFailure(run, clock(), 'backend-stolen', { stolen: true }); }
      else {
        const drift = checkIdentity(run);
        if (drift) abortOwnedFailure(run, clock(), drift.reason || 'capture-identity-changed');
      }
    }
    return cloneJson(reportSnapshotNow());
  }
  // #635 훅 보고서에 첨부할 스냅샷 — 훅을 다시 호출하지 않는다(재귀 방지). 최초 고정 identity 유지.
  function getAttachableReport() {
    try {
      if (run && run.attachable) return cloneJson(run.attachable);
      if (run && run.phase === 'running') return cloneJson(buildReportBody(run, null));
    } catch { /* noop */ }
    return null;
  }
  // 단일 snapshot — outer autoplayReport와 devqaReport.autoplayReport가 같은 객체를 참조한다(DOT P1-6).
  function exportCombinedReportJson() {
    let devqaReport = null;
    try { devqaReport = hook && typeof hook.getReport === 'function' ? hook.getReport() : null; } catch { devqaReport = null; }
    if (run && run.phase === 'running') {
      if (!ownershipOk(run)) { abortOwnedFailure(run, clock(), 'backend-stolen', { stolen: true }); }
      else {
        const drift = checkIdentity(run, devqaReport);
        if (drift) abortOwnedFailure(run, clock(), drift.reason || 'capture-identity-changed');
      }
    }
    let autoplayReport;
    if (run && run.phase === 'running') {
      const rawRef = (devqaReport && identityMatches(run, hookIdentityOf(devqaReport))) ? buildRawCaptureRef(devqaReport) : null;
      autoplayReport = buildReportBody(run, rawRef);
    } else if (run && run.finalReport) {
      autoplayReport = cloneJson(run.finalReport);
    } else {
      autoplayReport = cloneJson(idleReport());
    }
    // embedded도 정확히 같은 report 객체(값) — rawCaptureRef/durationMs 불일치 0.
    if (devqaReport && typeof devqaReport === 'object') devqaReport.autoplayReport = autoplayReport;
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
    start, cancel, abort, tick, getReport, getAttachableReport, exportCombinedReportJson,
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
    let lifecycleAttached = false;
    let destroyed = false;
    let api = null;
    function stopTimer() { if (timer !== null && clearInt) { try { clearInt(timer); } catch { /* noop */ } } timer = null; }
    function startTimer() {
      if (destroyed) return false;
      if (timer !== null) return true;
      if (!setInt) return false;
      try { timer = setInt(() => { try { core.tick(); } catch { /* noop */ } }, 50); } catch { timer = null; }
      return timer !== null;
    }
    function onEnvPageHide() { cancelFromLifecycle('pagehide'); }
    function onEnvBeforeUnload() { cancelFromLifecycle('beforeunload'); }
    function onDocVisibilityChange() {
      try { const d = E.document; if (d && d.visibilityState === 'hidden') cancelFromLifecycle('visibility-hidden'); } catch { /* noop */ }
    }
    function cancelFromLifecycle(reason) {
      if (!core || !core.running) { stopTimer(); detachLifecycle(); return false; }
      let ok = false;
      try { ok = core.cancel(reason); } catch { ok = false; }
      // core.cancel → finalize → onFinish가 stopTimer·detachLifecycle를 수행한다. 실패해도 타이머는 반드시 정지.
      stopTimer(); detachLifecycle();
      return ok;
    }
    function attachLifecycle() {
      if (lifecycleAttached) return true;
      const added = [];
      const d = E.document;
      try {
        if (typeof E.addEventListener === 'function') {
          E.addEventListener('pagehide', onEnvPageHide); added.push(['env', 'pagehide', onEnvPageHide]);
          E.addEventListener('beforeunload', onEnvBeforeUnload); added.push(['env', 'beforeunload', onEnvBeforeUnload]);
        }
        if (d && typeof d.addEventListener === 'function') {
          d.addEventListener('visibilitychange', onDocVisibilityChange); added.push(['doc', 'visibilitychange', onDocVisibilityChange]);
        }
        lifecycleAttached = true;
        return true;
      } catch {
        // 설치 실패 — 이미 붙은 리스너를 즉시 롤백한다(fail-close).
        for (const [kind, type, fn] of added) {
          try {
            if (kind === 'env' && typeof E.removeEventListener === 'function') E.removeEventListener(type, fn);
            else if (kind === 'doc' && d && typeof d.removeEventListener === 'function') d.removeEventListener(type, fn);
          } catch { /* noop */ }
        }
        lifecycleAttached = false;
        return false;
      }
    }
    function detachLifecycle() {
      if (!lifecycleAttached) return;
      lifecycleAttached = false;
      try {
        if (typeof E.removeEventListener === 'function') {
          E.removeEventListener('pagehide', onEnvPageHide);
          E.removeEventListener('beforeunload', onEnvBeforeUnload);
        }
      } catch { /* noop */ }
      try {
        const d = E.document;
        if (d && typeof d.removeEventListener === 'function') d.removeEventListener('visibilitychange', onDocVisibilityChange);
      } catch { /* noop */ }
    }
    const core = createDeviceQaAutoplay(E, {
      game: options.game !== undefined ? options.game : defaultGameAdapter(E),
      hook, isolation, createFreshState: createFresh,
      now: options.now,
      seed: options.seed,
      titleOnly: options.titleOnly,
      onFinish: () => { stopTimer(); detachLifecycle(); try { if (typeof options.onFinish === 'function') options.onFinish(); } catch { /* noop */ } },
    });
    function failClose(reason, attemptId) {
      stopTimer(); detachLifecycle();
      try { core.abort(reason); } catch { /* noop */ }
      stopTimer(); detachLifecycle();
      const rep = core.getReport();
      return { started: false, alreadyRunning: false, attemptId: attemptId || null, status: rep.status, endReason: rep.endReason || reason, reason };
    }
    api = {
      id: AUTOPLAY_MODULE_ID, version: AUTOPLAY_VERSION, schema: AUTOPLAY_SCHEMA,
      get running() { return core.running; },
      get status() { return core.status; },
      get destroyed() { return destroyed; },
      start() {
        if (destroyed) return { started: false, alreadyRunning: false, attemptId: null, status: 'failed', endReason: 'destroyed', reason: 'destroyed' };
        const r = core.start();
        if (r && r.started) {
          const timerOk = startTimer();
          const lifeOk = timerOk ? attachLifecycle() : false;
          if (!timerOk || !lifeOk) return failClose(timerOk ? 'listener-install-failed' : 'timer-install-failed', r.attemptId);
          return r;
        }
        if (r && r.alreadyRunning) {
          // 중복 start — 기존 타이머/리스너를 절대 중단하지 않는다. 누락분만 보충하고, 설치 실패면 fail-close.
          let reason = null;
          if (timer === null && !startTimer()) reason = 'timer-install-failed';
          if (!reason && !lifecycleAttached && !attachLifecycle()) reason = 'listener-install-failed';
          if (reason) return failClose(reason, r.attemptId);
          return r;
        }
        // 시작 거부(격리 실패·TITLE 아님 등) — 타이머/리스너 정리
        stopTimer(); detachLifecycle();
        return r;
      },
      cancel(reason) {
        if (destroyed) return false;
        let ok = false;
        try { ok = core.cancel(reason); } catch { ok = false; }
        // 취소가 실패해도 안전 정리 보장 — 아직 실행 중이면 fail-close, 타이머/리스너는 항상 해제.
        if (!ok && core.running) { try { core.abort('cancel-failed'); } catch { /* noop */ } }
        stopTimer(); detachLifecycle();
        return ok;
      },
      tick() {
        if (destroyed) return core.getSnapshot();
        return core.tick();
      },
      getReport() { return core.getReport(); },
      getAttachableReport() { return core.getAttachableReport(); },
      exportCombinedReportJson() { return core.exportCombinedReportJson(); },
      getSnapshot() { return core.getSnapshot(); },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        stopTimer();
        try { if (core.running) core.cancel('destroy'); } catch { /* noop */ }
        detachLifecycle();
        try { if (E.__DARKSALT_DEVQA_AUTOPLAY__ === api) delete E.__DARKSALT_DEVQA_AUTOPLAY__; } catch { /* noop */ }
      },
    };
    E.__DARKSALT_DEVQA_AUTOPLAY__ = api;
    if (options.start === true) api.start();
    return api;
  } catch { return null; }
}
