'use strict';
/**
 * ending_epilogue_state_v1 — 5막 클라이맥스~에필로그~자유 플레이 상태 기계(순수).
 * 외성 공성 -> 안뜰 시가전 -> 본성 대홀 아버지 보스 정화 -> 왕 구출 ->
 * 성주 임명 -> 아르덴 공주님 결혼식 에필로그 -> 자유 플레이 전환.
 * 멱등(완료 단계 재전송=무변화·해금 재지급 없음)·역행 금지·건너뛰기 거부.
 * 각 단계 완료에는 명시적 완료 영수증 ID가 필요하고 상태·스냅샷에 결합된다.
 * 완료 영수증이 없거나 단계 순서와 어긋난 복원/해금/자유 플레이 진입은 차단한다.
 * (영수증 ID의 권위 검증은 호스트 원장 몫이며, 본 모듈은 결합·순서·유일성을 강제한다.)
 * fail-closed·입력 무변형(mutable 입력도 동결하지 않음)·신규 반환값만 동결.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EndingEpilogueStateV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'ending_epilogue_state_v1';
  const VERSION = '1.1.0';
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
  });
  const MODES = Object.freeze(['story', 'epilogue_complete', 'free_play']);

  function stage(id, titleKo, zone, unlocks) {
    return Object.freeze({ id, titleKo, zone, unlocks: Object.freeze(unlocks.slice()) });
  }
  const STAGES = Object.freeze([
    stage('outer_siege', '외성 공성', 'outer_castle', ['courtyard_access']),
    stage('courtyard_street_battle', '안뜰 시가전', 'courtyard', ['great_hall_access']),
    stage('great_hall_father_purify', '본성 대홀 아버지 보스 정화', 'great_hall', ['father_purified']),
    stage('rescue_king', '왕 구출', 'royal_chamber', ['king_rescued']),
    stage('appoint_lord', '성주 임명', 'great_hall', ['lord_title', 'castle_governance']),
    stage('arden_princess_wedding', '아르덴 공주님 결혼식 에필로그', 'chapel', ['married_arden', 'free_play_unlock']),
  ]);
  const STAGE_BY_ID = new Map(STAGES.map((s, i) => [s.id, { stage: s, index: i }]));
  // 자유 플레이에서 열리는 활동(전환 시 1회만 해금 명세로 반환).
  const FREE_PLAY_ACTIVITIES = Object.freeze([
    'castle_governance', 'visit_arden', 'revisit_regions', 'endgame_hunts', 'epilogue_gallery',
  ]);

  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function isPlain(v) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return false;
      for (const k of Object.keys(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !('value' in d)) return false;
      }
      return true;
    } catch { return false; }
  }
  const exactKeys = (v, keys) => isPlain(v)
    && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  // state는 호출자 소유일 수 있으므로 절대 동결하지 않는다(mutable 입력 보호).
  function fail(state, reason, info) {
    return Object.freeze({ ok: false, reason, state, ...(info ? { info: deepFreeze(info) } : {}) });
  }
  function succeed(state, info) {
    return Object.freeze({ ok: true, reason: null, state, ...(info ? { info: deepFreeze(info) } : {}) });
  }
  function validReceiptId(v) {
    return typeof v === 'string' && v.length >= 1 && v.length <= 128
      && v.trim() === v && !/[\u0000-\u001f\u007f]/.test(v);
  }
  // 완료 영수증 목록이 stageIndex까지의 단계 순서와 정확히 결합됐는지 검사.
  function receiptsMatch(receipts, stageIndex) {
    if (!Array.isArray(receipts) || Object.getPrototypeOf(receipts) !== Array.prototype) return false;
    if (Object.keys(receipts).length !== receipts.length || receipts.length !== stageIndex) return false;
    const seen = new Set();
    for (let i = 0; i < receipts.length; i += 1) {
      const r = receipts[i];
      if (!exactKeys(r, ['stageId', 'receiptId'])) return false;
      if (r.stageId !== STAGES[i].id || !validReceiptId(r.receiptId) || seen.has(r.receiptId)) return false;
      seen.add(r.receiptId);
    }
    return true;
  }

  const STATE_KEYS = ['schema', 'version', 'stageIndex', 'mode', 'freePlayEntryCount', 'completionReceipts'];
  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (!isInt(s.stageIndex) || s.stageIndex < 0 || s.stageIndex > STAGES.length) return false;
      if (!MODES.includes(s.mode)) return false;
      if (!isInt(s.freePlayEntryCount) || s.freePlayEntryCount < 0 || s.freePlayEntryCount > 1) return false;
      // 모드 정합: 결혼식 전=story, 완료 직후=epilogue_complete, 전환 후=free_play.
      if (s.stageIndex < STAGES.length && s.mode !== 'story') return false;
      if (s.stageIndex === STAGES.length && s.mode === 'story') return false;
      if ((s.mode === 'free_play') !== (s.freePlayEntryCount === 1)) return false;
      // 완료 영수증 없이 stageIndex/mode만 바꾼 위조 복원·해금을 차단한다.
      if (!receiptsMatch(s.completionReceipts, s.stageIndex)) return false;
      return true;
    } catch { return false; }
  }
  const guard = (s) => (isValidState(s) ? s : null);
  function buildState(stageIndex, mode, freePlayEntryCount, completionReceipts) {
    return deepFreeze({
      schema: MODULE_ID, version: VERSION, stageIndex, mode, freePlayEntryCount,
      completionReceipts: completionReceipts.map((r) => ({ stageId: r.stageId, receiptId: r.receiptId })),
    });
  }

  function createState(input = {}) {
    if (!exactKeys(input, [])) return fail(null, 'invalid-input');
    return succeed(buildState(0, 'story', 0, []), { changed: true });
  }
  function listStages() {
    return deepFreeze(STAGES.map((s) => ({ id: s.id, titleKo: s.titleKo, zone: s.zone, unlocks: s.unlocks.slice() })));
  }

  function applyAdvance(state, event) {
    const found = STAGE_BY_ID.get(event.stageId);
    if (!found) return fail(state, 'unknown-stage');
    if (!validReceiptId(event.completionReceiptId)) return fail(state, 'completion-receipt-required');
    if (found.index < state.stageIndex) {
      // 멱등: 같은 완료 영수증 재전송만 무변화. 다른 영수증으로 완료 단계를
      // 다시 주장하면 차단한다(영수증 교체·이중 해금 방지).
      const recorded = state.completionReceipts[found.index];
      if (!recorded || recorded.receiptId !== event.completionReceiptId) {
        return fail(state, 'completion-receipt-mismatch', { stageId: event.stageId });
      }
      return succeed(state, { changed: false, idempotent: true, stageId: event.stageId, unlocks: [] });
    }
    if (state.completionReceipts.some((r) => r.receiptId === event.completionReceiptId)) {
      return fail(state, 'completion-receipt-reused', { stageId: event.stageId });
    }
    if (found.index > state.stageIndex) {
      return fail(state, 'out-of-order', {
        expectedStageId: state.stageIndex < STAGES.length ? STAGES[state.stageIndex].id : null,
        stageId: event.stageId,
      });
    }
    const nextIndex = state.stageIndex + 1;
    const mode = nextIndex === STAGES.length ? 'epilogue_complete' : 'story';
    const next = buildState(nextIndex, mode, state.freePlayEntryCount,
      [...state.completionReceipts, { stageId: event.stageId, receiptId: event.completionReceiptId }]);
    return succeed(next, {
      changed: true, idempotent: false, stageId: event.stageId,
      unlocks: found.stage.unlocks.slice(),
      epilogueComplete: mode === 'epilogue_complete',
      freePlayUnlocked: nextIndex === STAGES.length,
    });
  }
  function applyEnterFreePlay(state) {
    if (state.mode === 'free_play') {
      return succeed(state, { changed: false, idempotent: true, unlocks: [], activities: [] });
    }
    if (state.mode !== 'epilogue_complete') {
      return fail(state, 'free-play-locked', {
        stageIndex: state.stageIndex,
        remainingStageIds: STAGES.slice(state.stageIndex).map((s) => s.id),
      });
    }
    // guard가 결혼식 완료 영수증 결합을 이미 강제하지만, 진입점에서도 명시 차단한다.
    const wedding = state.completionReceipts[STAGES.length - 1];
    if (!wedding || wedding.stageId !== 'arden_princess_wedding') {
      return fail(state, 'completion-receipt-required');
    }
    const next = buildState(state.stageIndex, 'free_play', 1, state.completionReceipts);
    return succeed(next, {
      changed: true, idempotent: false,
      unlocks: ['free_play'], activities: FREE_PLAY_ACTIVITIES.slice(),
    });
  }

  // event: {kind:'advance', stageId, completionReceiptId} | {kind:'enter_free_play'}
  // 역행/초기화/스토리 복귀 같은 종류는 존재하지 않으며 전부 거부된다.
  function applyEvent(state, event) {
    if (!guard(state)) return fail(null, 'invalid-state');
    try {
      if (!isPlain(event) || typeof event.kind !== 'string') return fail(state, 'invalid-event');
      if (event.kind === 'advance') {
        if (!exactKeys(event, ['kind', 'stageId', 'completionReceiptId'])
          || typeof event.stageId !== 'string') return fail(state, 'invalid-event');
        return applyAdvance(state, event);
      }
      if (event.kind === 'enter_free_play') {
        if (!exactKeys(event, ['kind'])) return fail(state, 'invalid-event');
        return applyEnterFreePlay(state);
      }
      return fail(state, 'unknown-event-kind');
    } catch { return fail(state, 'invalid-event'); }
  }
  const advanceStage = (state, stageId, completionReceiptId) => applyEvent(
    state, { kind: 'advance', stageId, completionReceiptId });
  const enterFreePlay = (state) => applyEvent(state, { kind: 'enter_free_play' });

  function getSummary(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state' });
    const n = state.stageIndex;
    const unlocks = [];
    for (let i = 0; i < n; i += 1) unlocks.push(...STAGES[i].unlocks);
    if (state.mode === 'free_play') unlocks.push('free_play');
    return deepFreeze({
      ok: true, mode: state.mode,
      stageIndex: n, stageTotal: STAGES.length,
      completedStageIds: STAGES.slice(0, n).map((s) => s.id),
      completionReceipts: state.completionReceipts.map((r) => ({ ...r })),
      nextStageId: n < STAGES.length ? STAGES[n].id : null,
      fatherPurified: n >= 3, kingRescued: n >= 4,
      lordAppointed: n >= 5, marriedArden: n >= 6,
      epilogueComplete: n === STAGES.length,
      freePlayUnlocked: n === STAGES.length,
      inFreePlay: state.mode === 'free_play',
      freePlayEntryCount: state.freePlayEntryCount,
      freePlayActivities: state.mode === 'free_play' ? FREE_PLAY_ACTIVITIES.slice() : [],
      unlocks,
      progressBasisPoints: Math.floor((n * 10000) / STAGES.length),
    });
  }
  function snapshotState(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
    return deepFreeze({
      ok: true, reason: null,
      snapshot: {
        kind: 'snapshot', schema: MODULE_ID, version: VERSION,
        stageIndex: state.stageIndex, mode: state.mode,
        freePlayEntryCount: state.freePlayEntryCount,
        completionReceipts: state.completionReceipts.map((r) => ({ ...r })),
      },
    });
  }
  function restoreState(snapshot) {
    try {
      if (!exactKeys(snapshot, ['kind', ...STATE_KEYS]) || snapshot.kind !== 'snapshot') return fail(null, 'invalid-snapshot');
      const candidate = {
        schema: snapshot.schema, version: snapshot.version,
        stageIndex: snapshot.stageIndex, mode: snapshot.mode,
        freePlayEntryCount: snapshot.freePlayEntryCount,
        completionReceipts: snapshot.completionReceipts,
      };
      if (!isValidState(candidate)) return fail(null, 'invalid-snapshot');
      return succeed(buildState(candidate.stageIndex, candidate.mode,
        candidate.freePlayEntryCount, candidate.completionReceipts), { changed: true });
    } catch { return fail(null, 'invalid-snapshot'); }
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, STAGES, MODES, FREE_PLAY_ACTIVITIES,
    createState, listStages, applyEvent, advanceStage, enterFreePlay,
    getSummary, snapshotState, restoreState,
  });
});
