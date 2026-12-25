'use strict';
/**
 * siege_korean_tactics_v1 — 한글 공성 전술 상태기 순수 로직.
 * siege_weapons_v1(병기 유닛)·성벽 방어시설과 별개: 이 모듈은 공성전의
 * 전술 단계(정찰→포위→투석→돌파→시가지전→점령)와 시간 배율만 소유한다.
 * 성벽 내구·사기·보급 등 수치는 외부 투영(metrics, bp)으로 입력만 받고
 * 원장을 소유·차감하지 않는다(자원 키 입력 시 거부). 난수 없음.
 * 시간 배율: 정지 0 / 슬로우 0.2x(2000bp) / 정상 1x(10000bp).
 * 틱은 정수 ms + 나머지 이월(carry)로 결정론 누적 — 0.2x에서 1ms 틱을
 * 반복해도 손실 없이 5틱=1ms로 쌓인다. 단계 전진에는 최소 체류시간
 * (scaled ms)이 필요해 슬로우에서는 실제 시간이 5배 걸린다.
 * fail-closed·입력 무변형·반환 동결. 손상 state면 state:null.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SiegeKoreanTacticsV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'siege_korean_tactics_v1';
  const VERSION = '1.0.0';
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    distinctFrom: 'siege_weapons_v1 (weapon units) / wall defense facilities',
    ownsResourceLedger: false, slowTimeScaleBp: 2000,
  });

  // 단계: minDwellMs = 전진 전이 전 최소 체류(scaled ms). terminal=종료 단계.
  const PHASES = Object.freeze([
    ph('scout', '정찰', 2000, false),
    ph('encircle', '포위', 3000, false),
    ph('bombard', '투석', 5000, false),
    ph('breach', '돌파', 2000, false),
    ph('melee', '시가지전', 4000, false),
    ph('occupy', '점령', 0, true),
    ph('retreat', '후퇴', 1000, false),
    ph('rout', '궤주', 0, true),
  ]);
  function ph(id, labelKo, minDwellMs, terminal) {
    return Object.freeze({ id, labelKo, minDwellMs, terminal });
  }
  const PHASE_BY_ID = new Map(PHASES.map((p) => [p.id, p]));

  // 시간 배율(bp): 0=정지, 2000=0.2x 슬로우, 10000=1x 정상.
  const TIME_SCALES = Object.freeze([
    Object.freeze({ id: 'paused', labelKo: '정지', bp: 0 }),
    Object.freeze({ id: 'slow', labelKo: '슬로우 0.2배속', bp: 2000 }),
    Object.freeze({ id: 'normal', labelKo: '정상 1배속', bp: 10000 }),
  ]);
  const SCALE_BY_BP = new Map(TIME_SCALES.map((t) => [t.bp, t]));

  // 외부 투영 지표(bp 0..10000). 전부 필수 — 부분 지표로는 전이 판정 금지.
  const METRIC_KEYS = Object.freeze([
    'intelBp', 'wallIntegrityBp', 'breachBp', 'moraleBp', 'supplyBp', 'controlBp',
  ]);
  const METRIC_LABEL_KO = Object.freeze({
    intelBp: '정찰 정보', wallIntegrityBp: '성벽 내구', breachBp: '균열 진행',
    moraleBp: '사기', supplyBp: '보급', controlBp: '시가지 장악',
  });

  // 전이표. guard: [지표, 연산자, 임계bp]. emergency=true면 최소 체류 면제.
  // from '*' = 종료 단계 제외 전 단계.
  const TRANSITIONS = Object.freeze([
    tr('scout_complete', '정찰 완료', 'scout', 'encircle', [['intelBp', '>=', 6000]], false),
    tr('encirclement_complete', '포위 완성', 'encircle', 'bombard',
      [['supplyBp', '>=', 3000], ['moraleBp', '>=', 4000]], false),
    tr('breach_opened', '균열 발생', 'bombard', 'breach',
      [['wallIntegrityBp', '<=', 3000], ['breachBp', '>=', 5000]], false),
    tr('bombard_halt', '포격 중단', 'bombard', 'encircle', [], false),
    tr('enter_city', '시가지 진입', 'breach', 'melee',
      [['breachBp', '>=', 7000], ['moraleBp', '>=', 3000]], false),
    tr('assault_repelled', '돌격 격퇴', 'breach', 'bombard', [], false),
    tr('capture_complete', '점령 완료', 'melee', 'occupy', [['controlBp', '>=', 9000]], false),
    tr('pushed_back', '시가지에서 밀려남', 'melee', 'breach', [], false),
    tr('regroup', '재집결', 'retreat', 'scout',
      [['moraleBp', '>=', 5000], ['supplyBp', '>=', 3000]], false),
    tr('retreat_order', '후퇴 명령', '*', 'retreat', [], true),
    tr('supply_exhausted', '보급 고갈', '*', 'retreat', [['supplyBp', '<=', 500]], true),
    tr('morale_collapse', '사기 붕괴', '*', 'rout', [['moraleBp', '<', 1500]], true),
  ]);
  function tr(event, labelKo, from, to, guards, emergency) {
    return Object.freeze({
      event, labelKo, from, to, emergency,
      guards: Object.freeze(guards.map((g) => Object.freeze({
        metric: g[0], metricLabelKo: METRIC_LABEL_KO[g[0]], op: g[1], thresholdBp: g[2],
      }))),
    });
  }
  const TRANSITION_BY_EVENT = new Map(TRANSITIONS.map((t) => [t.event, t]));
  const MAX_HISTORY = 64;
  const MAX_DT_MS = 60000;
  const LEDGER_KEYS = Object.freeze(['resources', 'gold', 'wood', 'stone', 'iron', 'cost', 'supply', 'morale']);

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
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
  const exactKeys = (v, keys) => isPlain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const hasLedgerKey = (v) => isPlain(v) && Object.keys(v).some((k) => LEDGER_KEYS.includes(k));
  function fail(state, reason, info) { return deepFreeze({ ok: false, reason, state, ...(info ? { info } : {}) }); }
  function succeed(state, info) { return deepFreeze({ ok: true, reason: null, state, ...(info ? { info } : {}) }); }

  const STATE_KEYS = ['schema', 'version', 'phase', 'timeScaleBp', 'phaseElapsedMs',
    'totalScaledMs', 'totalRealMs', 'scaledRemainder', 'history'];
  const HISTORY_KEYS = ['seq', 'from', 'to', 'event', 'atScaledMs'];

  function transitionApplies(t, phase) {
    if (PHASE_BY_ID.get(phase).terminal) return false;
    if (t.from === '*') return phase !== t.to; // 후퇴 중 후퇴 명령 재발령 금지
    return t.from === phase;
  }
  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (!PHASE_BY_ID.has(s.phase) || !SCALE_BY_BP.has(s.timeScaleBp)) return false;
      if (!isInt(s.phaseElapsedMs) || s.phaseElapsedMs < 0) return false;
      if (!isInt(s.totalScaledMs) || s.totalScaledMs < s.phaseElapsedMs) return false;
      if (!isInt(s.totalRealMs) || s.totalRealMs < 0) return false;
      if (!isInt(s.scaledRemainder) || s.scaledRemainder < 0 || s.scaledRemainder >= 10000) return false;
      if (!Array.isArray(s.history) || s.history.length > MAX_HISTORY) return false;
      let prevAt = 0; let prevTo = 'scout';
      for (let i = 0; i < s.history.length; i++) {
        const h = s.history[i];
        if (!exactKeys(h, HISTORY_KEYS) || h.seq !== i + 1) return false;
        const t = TRANSITION_BY_EVENT.get(h.event);
        if (!t || h.from !== prevTo || h.to !== t.to || !transitionApplies(t, h.from)) return false;
        if (!isInt(h.atScaledMs) || h.atScaledMs < prevAt || h.atScaledMs > s.totalScaledMs) return false;
        prevAt = h.atScaledMs; prevTo = h.to;
      }
      if (prevTo !== s.phase) return false;
      // 현재 단계 체류 = 총 scaled - 마지막 전이 시점 (전이 없으면 총합과 동일)
      if (s.phaseElapsedMs !== s.totalScaledMs - prevAt) return false;
      return true;
    } catch { return false; }
  }
  const cloneState = (s) => ({
    schema: MODULE_ID, version: VERSION, phase: s.phase, timeScaleBp: s.timeScaleBp,
    phaseElapsedMs: s.phaseElapsedMs, totalScaledMs: s.totalScaledMs,
    totalRealMs: s.totalRealMs, scaledRemainder: s.scaledRemainder,
    history: s.history.map((h) => ({ ...h })),
  });
  function guardState(state) {
    return isValidState(state) ? null : fail(null, 'invalid-state');
  }
  function validMetrics(m) {
    if (!exactKeys(m, METRIC_KEYS)) return false;
    return METRIC_KEYS.every((k) => isInt(m[k]) && m[k] >= 0 && m[k] <= 10000);
  }
  function checkGuards(t, metrics) {
    const failed = [];
    for (const g of t.guards) {
      const v = metrics[g.metric];
      const pass = g.op === '>=' ? v >= g.thresholdBp
        : g.op === '<=' ? v <= g.thresholdBp : v < g.thresholdBp;
      if (!pass) failed.push(Object.freeze({
        metric: g.metric, metricLabelKo: g.metricLabelKo, op: g.op,
        thresholdBp: g.thresholdBp, actualBp: v,
      }));
    }
    return failed;
  }

  function createState(input) {
    if (input === undefined) input = {};
    if (!isPlain(input)) return fail(null, 'invalid-input');
    if (hasLedgerKey(input)) return fail(null, 'resource-ledger-forbidden');
    if (!Object.keys(input).every((k) => k === 'timeScaleBp')) return fail(null, 'invalid-input');
    const bp = input.timeScaleBp === undefined ? 10000 : input.timeScaleBp;
    if (!SCALE_BY_BP.has(bp)) return fail(null, 'invalid-time-scale');
    return succeed(deepFreeze({
      schema: MODULE_ID, version: VERSION, phase: 'scout', timeScaleBp: bp,
      phaseElapsedMs: 0, totalScaledMs: 0, totalRealMs: 0, scaledRemainder: 0, history: [],
    }));
  }

  function setTimeScale(state, input) {
    const bad = guardState(state); if (bad) return bad;
    if (!isPlain(input)) return fail(state, 'invalid-input');
    if (hasLedgerKey(input)) return fail(state, 'resource-ledger-forbidden');
    if (!exactKeys(input, ['timeScaleBp']) || !SCALE_BY_BP.has(input.timeScaleBp)) {
      return fail(state, 'invalid-time-scale');
    }
    if (PHASE_BY_ID.get(state.phase).terminal) return fail(state, 'terminal-phase');
    const next = cloneState(state);
    next.timeScaleBp = input.timeScaleBp;
    next.scaledRemainder = 0; // 배율 변경 시 이월 폐기(결정론 경계 명확화)
    return succeed(deepFreeze(next), {
      timeScaleBp: next.timeScaleBp, labelKo: SCALE_BY_BP.get(next.timeScaleBp).labelKo,
    });
  }

  // 실제 dtMs를 배율 적용해 누적. 0.2x: scaled=floor((carry+dt*2000)/10000).
  function tick(state, input) {
    const bad = guardState(state); if (bad) return bad;
    if (!isPlain(input)) return fail(state, 'invalid-input');
    if (hasLedgerKey(input)) return fail(state, 'resource-ledger-forbidden');
    if (!exactKeys(input, ['dtMs']) || !isInt(input.dtMs) || input.dtMs < 1 || input.dtMs > MAX_DT_MS) {
      return fail(state, 'invalid-dt');
    }
    if (PHASE_BY_ID.get(state.phase).terminal) return fail(state, 'terminal-phase');
    const numerator = state.scaledRemainder + input.dtMs * state.timeScaleBp;
    const scaledMs = Math.floor(numerator / 10000);
    const next = cloneState(state);
    next.scaledRemainder = numerator - scaledMs * 10000;
    next.phaseElapsedMs += scaledMs;
    next.totalScaledMs += scaledMs;
    next.totalRealMs += input.dtMs;
    return succeed(deepFreeze(next), {
      dtMs: input.dtMs, scaledMs, timeScaleBp: state.timeScaleBp,
      phase: next.phase, phaseLabelKo: PHASE_BY_ID.get(next.phase).labelKo,
      phaseElapsedMs: next.phaseElapsedMs,
      dwellRemainingMs: Math.max(0, PHASE_BY_ID.get(next.phase).minDwellMs - next.phaseElapsedMs),
    });
  }

  function dispatch(state, input) {
    const bad = guardState(state); if (bad) return bad;
    if (!isPlain(input)) return fail(state, 'invalid-input');
    if (hasLedgerKey(input)) return fail(state, 'resource-ledger-forbidden');
    if (!exactKeys(input, ['event', 'metrics'])) return fail(state, 'invalid-input');
    const t = TRANSITION_BY_EVENT.get(input.event);
    if (!t) return fail(state, 'unknown-event');
    if (PHASE_BY_ID.get(state.phase).terminal) return fail(state, 'terminal-phase');
    if (!transitionApplies(t, state.phase)) {
      return fail(state, 'transition-not-applicable', {
        event: t.event, eventLabelKo: t.labelKo,
        phase: state.phase, phaseLabelKo: PHASE_BY_ID.get(state.phase).labelKo,
      });
    }
    if (!validMetrics(input.metrics)) return fail(state, 'invalid-metrics');
    const dwellRemainingMs = PHASE_BY_ID.get(state.phase).minDwellMs - state.phaseElapsedMs;
    if (!t.emergency && dwellRemainingMs > 0) {
      return fail(state, 'dwell-not-met', {
        event: t.event, eventLabelKo: t.labelKo, dwellRemainingMs,
        hintKo: state.timeScaleBp === 2000
          ? '슬로우 0.2배속에서는 실제 시간이 5배 필요합니다'
          : '단계 최소 체류시간이 부족합니다',
      });
    }
    const failedGuards = checkGuards(t, input.metrics);
    if (failedGuards.length > 0) {
      return fail(state, 'guard-not-met', { event: t.event, eventLabelKo: t.labelKo, failedGuards });
    }
    if (state.history.length >= MAX_HISTORY) return fail(state, 'history-full');
    const next = cloneState(state);
    next.history.push({
      seq: state.history.length + 1, from: state.phase, to: t.to,
      event: t.event, atScaledMs: state.totalScaledMs,
    });
    next.phase = t.to;
    next.phaseElapsedMs = 0;
    return succeed(deepFreeze(next), {
      event: t.event, eventLabelKo: t.labelKo,
      from: state.phase, fromLabelKo: PHASE_BY_ID.get(state.phase).labelKo,
      to: t.to, toLabelKo: PHASE_BY_ID.get(t.to).labelKo,
      terminal: PHASE_BY_ID.get(t.to).terminal,
    });
  }

  // 현재 단계에서 가능한 전이와 각 가드 충족 여부(한글 라벨 포함).
  function availableTransitions(state, metrics) {
    const bad = guardState(state); if (bad) return bad;
    if (!validMetrics(metrics)) return fail(state, 'invalid-metrics');
    const list = TRANSITIONS.filter((t) => transitionApplies(t, state.phase)).map((t) => {
      const failedGuards = checkGuards(t, metrics);
      const dwellRemainingMs = t.emergency ? 0
        : Math.max(0, PHASE_BY_ID.get(state.phase).minDwellMs - state.phaseElapsedMs);
      return Object.freeze({
        event: t.event, eventLabelKo: t.labelKo, to: t.to,
        toLabelKo: PHASE_BY_ID.get(t.to).labelKo, emergency: t.emergency,
        ready: failedGuards.length === 0 && dwellRemainingMs === 0,
        dwellRemainingMs, failedGuards: Object.freeze(failedGuards),
      });
    });
    return succeed(state, { transitions: Object.freeze(list) });
  }

  function summarize(state) {
    const bad = guardState(state); if (bad) return bad;
    const p = PHASE_BY_ID.get(state.phase);
    return succeed(state, {
      phase: state.phase, phaseLabelKo: p.labelKo, terminal: p.terminal,
      outcomeKo: state.phase === 'occupy' ? '공성 성공' : state.phase === 'rout' ? '공성 실패' : '진행 중',
      timeScaleBp: state.timeScaleBp, timeScaleLabelKo: SCALE_BY_BP.get(state.timeScaleBp).labelKo,
      phaseElapsedMs: state.phaseElapsedMs, totalScaledMs: state.totalScaledMs,
      totalRealMs: state.totalRealMs, transitionCount: state.history.length,
      dwellRemainingMs: Math.max(0, p.minDwellMs - state.phaseElapsedMs),
    });
  }

  function snapshot(state) {
    const bad = guardState(state); if (bad) return bad;
    return succeed(state, { snapshot: deepFreeze(cloneState(state)) });
  }
  function restore(snap) {
    if (!isValidState(snap)) return fail(null, 'invalid-snapshot');
    return succeed(deepFreeze(cloneState(snap)));
  }

  return deepFreeze({
    BLOCK_META, MODULE_ID, VERSION,
    listPhases: () => PHASES,
    listTimeScales: () => TIME_SCALES,
    listTransitions: () => TRANSITIONS,
    getPhase: (id) => PHASE_BY_ID.get(id) || null,
    createState, setTimeScale, tick, dispatch, availableTransitions,
    summarize, snapshot, restore,
  });
});
