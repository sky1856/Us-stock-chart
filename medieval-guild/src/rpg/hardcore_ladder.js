// 《잿빛 길드: 심연의 상인》 — 하드코어(1목숨)·명예의 전당 순수 모듈 (MUSE, 블록30)
// 규칙: DOM 접근 없음, 내장 난수 없음, 상태 저장 없음(입력 -> 반환, 입력 무변경).
// 난수는 인자 rng만 사용하며 함수형 rng()와 엔진 형식 { next() } 양쪽을 받는다.
// 거부되는 호출은 입력 객체를 그대로 돌려주고 난수도 소비하지 않는다.
//
// 하드코어 런 상태(state) 형태:
//   { runId, name, classId, mode:'hardcore', status:'alive'|'dead'|'cleared',
//     lives, depth, bestDepth, bestSingleHit, turns, clearTurns, deathCause,
//     finishedAtTurn, segmentStartTurn, segmentEndTurn, segmentClearTurns,
//     finalizationReceipt? }
// 명예의 전당 기록(records) 형태: 유형 id -> { type, value, runId, name, atTurn } | 없음
//
// 최초 확정 영수증(receipt) 형태:
//   { version:1, runId, status, epithet, entry, records, finalizedAtTurn }
// - finalizeRun 최초 호출만 칭호를 추첨하고 영수증을 만든다. 반환된 state에
//   영수증이 내장되므로 원본 런과 함께 저장하면, 저장·재불러온 뒤 재확정해도
//   같은 칭호·기록을 돌려주고 난수를 뽑지 않는다. 영수증을 런 ID별 맵/배열로
//   따로 저장한 경우 finalizeRun(state, rng, receipts)로 넘겨도 같다.
// - 명예의 전당 갱신(updateBestRecord/updateHallFromReceipt)과 순위
//   (sortRecords 유형별 / rankLadder 종합)는 영수증에서만 읽는다. 원본 런이나
//   임의 기록 항목을 직접 넣으면 제외/거부된다.
// - 최단 클리어(fastest_clear)는 누적 런 경과 턴(turns)으로만 계산한다.
//   clear 이벤트에 실린 clearTurns 값은 신뢰하지 않는다. 던전 구간 기록은
//   segment_start/segment_clear로 저장된 구간 시작·종료 턴의 차이만으로
//   계산하는 별도 유형(fastest_segment)이며 누적 기록과 섞이지 않는다.

export const RECORD_TYPES = Object.freeze([
  Object.freeze({
    id: 'abyss_depth', name: '최고 심연 단계', direction: 'higher', unit: '단계',
  }),
  Object.freeze({
    id: 'single_hit', name: '최고 단타 피해', direction: 'higher', unit: '피해',
  }),
  Object.freeze({
    id: 'fastest_clear', name: '최단 클리어', direction: 'lower', unit: '턴',
  }),
  Object.freeze({
    id: 'fastest_segment', name: '최단 던전 구간', direction: 'lower', unit: '턴',
  }),
]);

const RECORD_TYPE_BY_ID = new Map(RECORD_TYPES.map((t) => [t.id, t]));

export const DEATH_EPITHETS = Object.freeze([
  '심연에 이름을 새긴 자',
  '마지막 장부를 덮지 못한 자',
  '잿빛 길드의 순교자',
  '돌아오지 못한 탐험가',
]);

export const CLEAR_EPITHETS = Object.freeze([
  '심연을 정복한 자',
  '잿빛 길드의 전설',
  '한 목숨으로 살아 돌아온 자',
  '명예의 전당의 주인',
]);

export function getRecordType(id) {
  return RECORD_TYPE_BY_ID.get(id) || null;
}

export function listRecordTypes() {
  return RECORD_TYPES.slice();
}

function isFiniteNonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isPositiveFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isValidRunId(runId) {
  return typeof runId === 'string' && runId.trim().length > 0;
}

function cleanName(name) {
  return typeof name === 'string' && name.trim().length > 0 ? name.trim() : '이름 없는 길드원';
}

function clonePlain(value) {
  return value === null || value === undefined
    ? value : JSON.parse(JSON.stringify(value));
}

// 기록 값 유효성: 알려진 유형 + 유한한 양수만 명예의 전당에 들어간다.
// (0·음수·NaN·Infinity·숫자 아닌 값은 기록이 아니다.)
export function isValidRecordValue(type, value) {
  if (!getRecordType(type)) return false;
  return isPositiveFinite(value);
}

// 새 하드코어 런 시작. runId는 영속 기록의 키라 필수다.
export function createHardcoreRun(input = {}) {
  if (!input || typeof input !== 'object' || !isValidRunId(input.runId)) {
    return { ok: false, reason: 'invalid_run_id', state: null };
  }
  return {
    ok: true,
    reason: 'created',
    state: {
      runId: input.runId.trim(),
      name: cleanName(input.name),
      classId: typeof input.classId === 'string' && input.classId.trim() ? input.classId.trim() : null,
      mode: 'hardcore',
      status: 'alive',
      lives: 1,
      depth: 0,
      bestDepth: 0,
      bestSingleHit: 0,
      turns: 0,
      clearTurns: null,
      deathCause: null,
      finishedAtTurn: null,
      segmentStartTurn: null,
      segmentEndTurn: null,
      segmentClearTurns: null,
      epithet: null,
    },
  };
}

// 구간(던전) 필드 일관성: 시작·종료 턴이 저장돼 있어야 구간 기록이 성립하고,
// 구간 턴은 정확히 종료-시작이어야 한다(임의 값 주입 불가).
function segmentProblem(fields) {
  const start = fields.segmentStartTurn ?? null;
  const end = fields.segmentEndTurn ?? null;
  const segClear = fields.segmentClearTurns ?? null;
  if (start !== null && !isFiniteNonNegative(start)) return 'invalid_state';
  if (end !== null && !isFiniteNonNegative(end)) return 'invalid_state';
  if (segClear !== null && !isPositiveFinite(segClear)) return 'invalid_state';
  if (start === null && (end !== null || segClear !== null)) return 'invalid_state';
  if (end === null && segClear !== null) return 'invalid_state';
  if (end !== null && segClear === null) return 'invalid_state';
  if (start !== null && end !== null) {
    if (!(end > start) || segClear !== end - start) return 'invalid_state';
  }
  return null;
}

// 상태 일관성 검사: 위조된 상태(목숨 2개, 죽었는데 목숨 1개, NaN 수치,
// 누적 턴과 다른 clearTurns 등)는 진행/확정 불가로 판정한다.
// 하드코어는 목숨이 정확히 1개(생존) 또는 0개(사망)다.
function stateProblem(state) {
  if (!state || typeof state !== 'object') return 'invalid_state';
  if (state.mode !== 'hardcore') return 'not_hardcore';
  if (!isValidRunId(state.runId)) return 'invalid_state';
  if (!['alive', 'dead', 'cleared'].includes(state.status)) return 'invalid_state';
  for (const key of ['depth', 'bestDepth', 'bestSingleHit', 'turns']) {
    if (!isFiniteNonNegative(state[key])) return 'invalid_state';
  }
  if (state.bestDepth < state.depth) return 'invalid_state';
  if (state.finishedAtTurn !== null && state.finishedAtTurn !== undefined
    && state.finishedAtTurn !== state.turns) return 'invalid_state';
  if (segmentProblem(state)) return 'invalid_state';
  if ((state.segmentStartTurn ?? null) !== null && state.segmentStartTurn > state.turns) {
    return 'invalid_state';
  }
  if ((state.segmentEndTurn ?? null) !== null && state.segmentEndTurn > state.turns) {
    return 'invalid_state';
  }
  if (state.status === 'alive') {
    if (state.lives !== 1 || state.deathCause !== null || state.clearTurns !== null
      || (state.finishedAtTurn !== null && state.finishedAtTurn !== undefined)) {
      return 'invalid_state';
    }
  } else if (state.status === 'dead') {
    if (state.lives !== 0 || state.clearTurns !== null) return 'invalid_state';
  } else if (state.status === 'cleared') {
    if (state.lives !== 1 || state.deathCause !== null) return 'invalid_state';
    // 최단 클리어는 누적 경과 턴 그 자체다. 다른 값이 저장돼 있으면 위조다.
    if (!isPositiveFinite(state.clearTurns) || state.clearTurns !== state.turns) {
      return 'invalid_state';
    }
  }
  if (state.epithet !== null && state.epithet !== undefined) {
    const epithets = state.status === 'cleared' ? CLEAR_EPITHETS
      : state.status === 'dead' ? DEATH_EPITHETS : [];
    if (!epithets.includes(state.epithet)) return 'invalid_state';
  }
  // 내장 영수증이 있으면 종료 상태와 정확히 맞아야 한다(아래 영수증 검사).
  if (state.finalizationReceipt !== null && state.finalizationReceipt !== undefined) {
    if (state.status === 'alive') return 'invalid_state';
    if (!isValidReceipt(state.finalizationReceipt)
      || !receiptMatchesState(state.finalizationReceipt, state)) return 'invalid_state';
  }
  return null;
}

// 하드코어 1목숨 판정: 지금 진행할 수 있는가.
export function judgeHardcore(state) {
  const problem = stateProblem(state);
  if (problem) {
    return {
      ok: false, hardcore: problem !== 'not_hardcore', status: null,
      alive: false, dead: false, cleared: false, canProgress: false,
      livesLeft: 0, reason: problem,
    };
  }
  const alive = state.status === 'alive';
  return {
    ok: true,
    hardcore: true,
    status: state.status,
    alive,
    dead: state.status === 'dead',
    cleared: state.status === 'cleared',
    canProgress: alive,
    livesLeft: state.lives,
    reason: alive ? 'alive' : (state.status === 'dead' ? 'hardcore_dead' : 'run_cleared'),
  };
}

export function canProgress(state) {
  return judgeHardcore(state).canProgress;
}

const EVENT_TYPES = new Set([
  'advance', 'hit', 'clear', 'death', 'revive', 'segment_start', 'segment_clear',
]);

// 런 이벤트 적용(순수): 성공하면 새 상태, 거부하면 입력 상태를 그대로 반환한다.
// 사망(dead)·클리어(cleared) 뒤에는 어떤 진행 이벤트도 받지 않는다(1목숨).
// event: { type:'advance', depth, turnsUsed? } | { type:'hit', damage, turnsUsed? }
//      | { type:'clear', turnsUsed? }  (clearTurns를 실어도 무시하고 누적 턴으로 계산)
//      | { type:'death', cause?, turnsUsed? }
//      | { type:'segment_start', turnsUsed? } | { type:'segment_clear', turnsUsed? }
//      | { type:'revive' } (하드코어에서는 항상 거부)
export function applyHardcoreEvent(state, event) {
  const judge = judgeHardcore(state);
  if (!judge.ok) return { ok: false, reason: judge.reason, state };
  if (!event || typeof event !== 'object' || !EVENT_TYPES.has(event.type)) {
    return { ok: false, reason: 'unknown_event', state };
  }
  if (event.type === 'revive') {
    // 살아 있으면 부활할 필요가 없고, 죽었으면 하드코어라 부활할 수 없다.
    return { ok: false, reason: judge.dead ? 'hardcore_no_revive' : 'not_dead', state };
  }
  if (!judge.canProgress) {
    return { ok: false, reason: judge.dead ? 'hardcore_dead' : 'run_finished', state };
  }
  const turnsUsed = event.turnsUsed === undefined ? 0 : event.turnsUsed;
  if (!isFiniteNonNegative(turnsUsed)) {
    return { ok: false, reason: 'invalid_event_value', state };
  }
  const turns = state.turns + turnsUsed;

  if (event.type === 'advance') {
    if (!isFiniteNonNegative(event.depth)) {
      return { ok: false, reason: 'invalid_event_value', state };
    }
    const depth = Math.floor(event.depth);
    return {
      ok: true,
      reason: 'advanced',
      state: {
        ...state, depth, bestDepth: Math.max(state.bestDepth, depth), turns,
      },
    };
  }
  if (event.type === 'hit') {
    if (!isFiniteNonNegative(event.damage)) {
      return { ok: false, reason: 'invalid_event_value', state };
    }
    // 단타 피해는 소수를 그대로 보존한다(내림 금지).
    return {
      ok: true,
      reason: 'hit_recorded',
      state: { ...state, bestSingleHit: Math.max(state.bestSingleHit, event.damage), turns },
    };
  }
  if (event.type === 'segment_start') {
    // 구간은 런당 하나만 기록한다. 시작 턴은 현재 누적 턴으로 저장한다.
    if ((state.segmentStartTurn ?? null) !== null) {
      return { ok: false, reason: 'segment_already_started', state };
    }
    return {
      ok: true,
      reason: 'segment_started',
      state: { ...state, turns, segmentStartTurn: turns },
    };
  }
  if (event.type === 'segment_clear') {
    const start = state.segmentStartTurn ?? null;
    if (start === null || (state.segmentEndTurn ?? null) !== null) {
      return { ok: false, reason: 'segment_not_started', state };
    }
    if (!(turns > start)) {
      return { ok: false, reason: 'invalid_event_value', state };
    }
    // 구간 턴은 저장된 시작 턴과 지금 종료 턴의 차이로만 계산한다.
    return {
      ok: true,
      reason: 'segment_cleared',
      state: {
        ...state, turns, segmentEndTurn: turns, segmentClearTurns: turns - start,
      },
    };
  }
  if (event.type === 'clear') {
    // 누적 100턴인 런을 clearTurns:1로 종료해도 기록은 100턴이다.
    // 이벤트가 실어 보낸 clearTurns는 신뢰하지 않고 실제 경과 턴으로 계산한다.
    const clearTurns = turns;
    if (!isPositiveFinite(clearTurns)) {
      return { ok: false, reason: 'invalid_event_value', state };
    }
    return {
      ok: true,
      reason: 'cleared',
      state: {
        ...state, status: 'cleared', turns, clearTurns, finishedAtTurn: turns,
      },
    };
  }
  // death: 유일한 목숨을 잃는다. 이후 진행·부활은 위에서 모두 차단된다.
  const cause = typeof event.cause === 'string' && event.cause.trim()
    ? event.cause.trim() : 'unknown';
  return {
    ok: true,
    reason: 'died',
    state: {
      ...state, status: 'dead', lives: 0, turns, deathCause: cause, finishedAtTurn: turns,
    },
  };
}

// rng 이중 형식 지원: 함수형 rng()와 엔진 형식 { next() } 모두 [0,1) 추첨 1회.
// 그 외 형식/비유한 값은 0, 범위 밖 값은 [0,1)로 클램프한다(결정론 유지).
function drawRng(rng) {
  let value;
  if (typeof rng === 'function') value = rng();
  else if (rng && typeof rng.next === 'function') value = rng.next();
  else return 0;
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1 - Number.EPSILON);
}

// 확정 항목(entry)에서 파생되는 기록 후보. fastest_clear는 누적 턴과 같은
// clearTurns, fastest_segment는 구간 차이와 같은 segmentClearTurns만 쓴다.
function derivedRecords(entry) {
  const candidates = [
    { type: 'abyss_depth', value: entry.bestDepth },
    { type: 'single_hit', value: entry.bestSingleHit },
    { type: 'fastest_clear', value: entry.clearTurns },
    { type: 'fastest_segment', value: entry.segmentClearTurns },
  ];
  return candidates
    .filter((c) => isValidRecordValue(c.type, c.value))
    .map((c) => ({
      type: c.type, value: c.value, runId: entry.runId, name: entry.name, atTurn: entry.atTurn,
    }));
}

function buildEntry(state, epithet) {
  return {
    runId: state.runId.trim(),
    name: cleanName(state.name),
    classId: state.classId ?? null,
    mode: 'hardcore',
    status: state.status,
    epithet,
    bestDepth: state.bestDepth,
    bestSingleHit: state.bestSingleHit,
    clearTurns: state.clearTurns,
    segmentStartTurn: state.segmentStartTurn ?? null,
    segmentEndTurn: state.segmentEndTurn ?? null,
    segmentClearTurns: state.segmentClearTurns ?? null,
    turns: state.turns,
    deathCause: state.deathCause,
    atTurn: state.turns,
  };
}

function buildReceipt(state, epithet) {
  const entry = buildEntry(state, epithet);
  return {
    version: 1,
    runId: entry.runId,
    status: entry.status,
    epithet,
    entry,
    records: derivedRecords(entry),
    finalizedAtTurn: entry.atTurn,
  };
}

// 영수증 자체 일관성: 칭호 목록·누적/구간 턴 계산·기록 파생이 전부 맞아야
// 유효하다. clearTurns:1/turns:100 같은 위조 영수증은 여기서 걸린다.
export function isValidReceipt(receipt) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return false;
  if (receipt.version !== 1 || !isValidRunId(receipt.runId)) return false;
  if (!['dead', 'cleared'].includes(receipt.status)) return false;
  const epithets = receipt.status === 'cleared' ? CLEAR_EPITHETS : DEATH_EPITHETS;
  if (!epithets.includes(receipt.epithet)) return false;
  const entry = receipt.entry;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  if (entry.runId !== receipt.runId.trim() || entry.status !== receipt.status
    || entry.epithet !== receipt.epithet || entry.mode !== 'hardcore') return false;
  if (typeof entry.name !== 'string' || !entry.name.trim()) return false;
  if (!(entry.classId === null || entry.classId === undefined
    || (typeof entry.classId === 'string' && entry.classId.trim()))) return false;
  if (!isFiniteNonNegative(entry.bestDepth) || !isFiniteNonNegative(entry.bestSingleHit)
    || !isFiniteNonNegative(entry.turns) || entry.atTurn !== entry.turns
    || receipt.finalizedAtTurn !== entry.turns) return false;
  if (segmentProblem(entry)) return false;
  if ((entry.segmentStartTurn ?? null) !== null && entry.segmentStartTurn > entry.turns) {
    return false;
  }
  if ((entry.segmentEndTurn ?? null) !== null && entry.segmentEndTurn > entry.turns) {
    return false;
  }
  if (receipt.status === 'cleared') {
    if (!isPositiveFinite(entry.clearTurns) || entry.clearTurns !== entry.turns
      || entry.deathCause !== null) return false;
  } else if (entry.clearTurns !== null
    || typeof entry.deathCause !== 'string' || !entry.deathCause.trim()) return false;
  if (!Array.isArray(receipt.records)) return false;
  const expected = derivedRecords({
    ...entry, runId: entry.runId, name: entry.name.trim(),
  });
  if (receipt.records.length !== expected.length) return false;
  return receipt.records.every((rec, i) => rec && typeof rec === 'object'
    && rec.type === expected[i].type && rec.value === expected[i].value
    && rec.runId === expected[i].runId && rec.name === expected[i].name
    && rec.atTurn === expected[i].atTurn);
}

function receiptMatchesState(receipt, state) {
  const entry = receipt.entry;
  return entry.runId === state.runId.trim()
    && entry.status === state.status
    && entry.name === cleanName(state.name)
    && (entry.classId ?? null) === (state.classId ?? null)
    && entry.bestDepth === state.bestDepth
    && entry.bestSingleHit === state.bestSingleHit
    && entry.clearTurns === state.clearTurns
    && (entry.segmentStartTurn ?? null) === (state.segmentStartTurn ?? null)
    && (entry.segmentEndTurn ?? null) === (state.segmentEndTurn ?? null)
    && (entry.segmentClearTurns ?? null) === (state.segmentClearTurns ?? null)
    && entry.turns === state.turns
    && entry.deathCause === state.deathCause
    && (state.epithet === null || state.epithet === undefined
      || entry.epithet === state.epithet);
}

// 외부 저장 영수증 조회: 런 ID별 맵({runId: receipt}) 또는 영수증 배열.
function lookupReceipt(receipts, runId) {
  if (!receipts) return null;
  if (Array.isArray(receipts)) {
    return receipts.find((r) => r && typeof r === 'object'
      && typeof r.runId === 'string' && r.runId.trim() === runId) || null;
  }
  if (typeof receipts === 'object') return receipts[runId] || null;
  return null;
}

function receiptResult(receipt, state, reason) {
  const copy = clonePlain(receipt);
  return {
    ok: true,
    reason,
    entry: copy.entry,
    records: copy.records,
    receipt: copy,
    state: { ...state, epithet: receipt.epithet, finalizationReceipt: clonePlain(receipt) },
  };
}

// 종료된 런(사망/클리어)을 명예의 전당 항목으로 확정한다.
// 최초 확정만 칭호를 rng로 1회 추첨하고 영수증을 만들어 반환 state에 내장한다.
// 같은 런을 저장·재불러온 뒤 다시 확정하면(내장 영수증 또는 receipts 인자)
// 최초 영수증을 그대로 돌려주며 난수를 뽑지 않는다. 영수증이 상태와 어긋나면
// 재추첨으로 덮지 않고 거부한다. 살아 있는 런은 확정할 수 없고 난수도 안 쓴다.
export function finalizeRun(state, rng, receipts) {
  const judge = judgeHardcore(state);
  if (!judge.ok) {
    return {
      ok: false, reason: judge.reason, entry: null, records: [], receipt: null, state,
    };
  }
  if (judge.alive) {
    return {
      ok: false, reason: 'run_not_finished', entry: null, records: [], receipt: null, state,
    };
  }
  const embedded = state.finalizationReceipt ?? null;
  const external = lookupReceipt(receipts, state.runId.trim());
  const prior = embedded || external;
  if (prior) {
    const conflict = embedded && external
      && JSON.stringify(embedded) !== JSON.stringify(external);
    if (conflict || !isValidReceipt(prior) || !receiptMatchesState(prior, state)) {
      return {
        ok: false, reason: 'invalid_receipt', entry: null, records: [], receipt: null, state,
      };
    }
    return receiptResult(prior, state, 'already_finalized');
  }
  const epithets = judge.cleared ? CLEAR_EPITHETS : DEATH_EPITHETS;
  const epithet = epithets[Math.floor(drawRng(rng) * epithets.length)];
  const receipt = buildReceipt(state, epithet);
  return receiptResult(receipt, state, judge.cleared ? 'cleared' : 'died');
}

function normalizeAtTurn(atTurn) {
  return isFiniteNonNegative(atTurn) ? atTurn : null;
}

// 동률 판정: 같은 값이면 먼저 달성한(atTurn이 작은) 기록이 앞선다.
// atTurn이 없는 기록은 있는 기록보다 뒤로 친다.
function tieBeats(candidateAtTurn, currentAtTurn) {
  if (candidateAtTurn === null) return false;
  if (currentAtTurn === null) return true;
  return candidateAtTurn < currentAtTurn;
}

// 명예의 전당 최고 기록 갱신(순수): 입력 records는 바꾸지 않는다.
// 후보는 최초 확정 영수증에서만 읽는다. updateBestRecord(records, receipt, typeId)
export function updateBestRecord(records, receipt, typeId) {
  const base = records && typeof records === 'object' && !Array.isArray(records) ? records : null;
  if (records !== null && records !== undefined && base === null) {
    return {
      ok: false, reason: 'invalid_records', updated: false, records, record: null, previous: null,
    };
  }
  const current = base || {};
  if (!getRecordType(typeId)) {
    return {
      ok: false, reason: 'unknown_record_type', updated: false, records: current, record: null, previous: null,
    };
  }
  if (!isValidReceipt(receipt)) {
    return {
      ok: false, reason: 'invalid_receipt', updated: false, records: current, record: null, previous: null,
    };
  }
  const candidate = receipt.records.find((r) => r.type === typeId) || null;
  const existingRaw = current[typeId];
  // 기존 기록이 위조/손상됐으면 없는 것으로 보고 새 기록으로 교체한다.
  const existing = existingRaw && isValidRecordValue(typeId, existingRaw.value)
    && isValidRunId(existingRaw.runId)
    ? {
      type: typeId,
      value: existingRaw.value,
      runId: existingRaw.runId.trim(),
      name: cleanName(existingRaw.name),
      atTurn: normalizeAtTurn(existingRaw.atTurn),
    }
    : null;
  if (!candidate) {
    return {
      ok: true, reason: 'no_record_for_type', updated: false,
      records: current, record: existing, previous: existing,
    };
  }
  const entry = {
    type: typeId,
    value: candidate.value,
    runId: candidate.runId,
    name: candidate.name,
    atTurn: normalizeAtTurn(candidate.atTurn),
  };
  if (!existing) {
    return {
      ok: true, reason: 'new_record', updated: true,
      records: { ...current, [typeId]: entry }, record: entry, previous: null,
    };
  }
  const type = getRecordType(typeId);
  const better = type.direction === 'higher'
    ? entry.value > existing.value
    : entry.value < existing.value;
  const tieEarlier = entry.value === existing.value && tieBeats(entry.atTurn, existing.atTurn);
  if (better || tieEarlier) {
    return {
      ok: true,
      reason: better ? 'new_record' : 'tie_earlier',
      updated: true,
      records: { ...current, [typeId]: entry },
      record: entry,
      previous: existing,
    };
  }
  return {
    ok: true,
    reason: entry.value === existing.value ? 'tie_kept_earlier' : 'not_a_record',
    updated: false,
    records: current,
    record: existing,
    previous: existing,
  };
}

// 영수증의 모든 기록을 명예의 전당에 반영한다(최초 확정 영수증 경로 전용).
export function updateHallFromReceipt(records, receipt) {
  if (!isValidReceipt(receipt)) {
    return { ok: false, reason: 'invalid_receipt', records, updates: [] };
  }
  let current = records;
  const updates = [];
  for (const rec of receipt.records) {
    const res = updateBestRecord(current, receipt, rec.type);
    if (!res.ok) return { ok: false, reason: res.reason, records, updates };
    current = res.records;
    updates.push({ type: rec.type, updated: res.updated, reason: res.reason });
  }
  return { ok: true, reason: 'applied', records: current, updates };
}

// 랭킹 정렬 공통 비교: 값(방향) -> atTurn 오름차순(없으면 뒤) -> runId 사전순.
function compareEntries(type, a, b) {
  if (a.value !== b.value) {
    return type.direction === 'higher' ? b.value - a.value : a.value - b.value;
  }
  const atA = a.atTurn === null ? Infinity : a.atTurn;
  const atB = b.atTurn === null ? Infinity : b.atTurn;
  if (atA !== atB) return atA - atB;
  return a.runId < b.runId ? -1 : (a.runId > b.runId ? 1 : 0);
}

function normalizeLimit(limit) {
  if (limit === undefined || limit === null) return Infinity;
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return Infinity;
  return Math.max(0, Math.floor(limit));
}

// 영수증 목록에서 유효한 최초 영수증만 추린다. 같은 runId는 먼저 온 영수증이
// 최초 확정으로 이기고, 뒤의 중복(값이 달라도)은 제외로 센다. 원본 런/임의
// 항목/위조 영수증은 제외하고 개수를 보고한다.
function collectReceipts(input) {
  const list = Array.isArray(input) ? input : [];
  let excluded = Array.isArray(input) ? 0 : 1;
  const byRun = new Map();
  for (const raw of list) {
    if (!isValidReceipt(raw)) {
      excluded += 1;
      continue;
    }
    const runId = raw.runId.trim();
    if (byRun.has(runId)) {
      excluded += 1;
      continue;
    }
    byRun.set(runId, raw);
  }
  return { receipts: [...byRun.values()], excluded };
}

// 유형별 명예의 전당 랭킹. 입력은 최초 확정 영수증 배열뿐이며, 기록은
// 영수증 records에서만 읽는다. 같은 값은 같은 순위(1,2,2,4 방식)이며,
// 동률 안에서는 먼저 달성한 순으로 나열한다.
export function sortRecords(receipts, typeId, options = {}) {
  const type = getRecordType(typeId);
  if (!type) {
    return {
      ok: false, reason: 'unknown_record_type', type: typeId ?? null, ranking: [], excluded: 0,
    };
  }
  const collected = collectReceipts(receipts);
  const entries = [];
  for (const receipt of collected.receipts) {
    const rec = receipt.records.find((r) => r.type === typeId);
    if (rec) {
      entries.push({
        type: typeId,
        value: rec.value,
        runId: rec.runId,
        name: rec.name,
        atTurn: normalizeAtTurn(rec.atTurn),
        hardcore: true,
      });
    }
  }
  const sorted = entries.sort((a, b) => compareEntries(type, a, b));
  const limit = normalizeLimit(options && options.limit);
  const ranking = [];
  let rank = 0;
  let prevValue = null;
  sorted.forEach((entry, index) => {
    if (index === 0 || entry.value !== prevValue) rank = index + 1;
    prevValue = entry.value;
    if (ranking.length < limit) ranking.push({ rank, ...entry });
  });
  return {
    ok: true, reason: 'ranked', type: typeId, ranking, excluded: collected.excluded,
  };
}

// 하드코어 래더 종합 랭킹. 입력은 최초 확정 영수증 배열뿐이며, 수치는
// 영수증 entry에서만 읽는다(진행 중 런·원본 런·위조 영수증은 제외).
// 정렬 기준: 최고 심연 단계 내림차순 -> 최고 단타 피해 내림차순
//          -> 최단 클리어(누적) 오름차순(미클리어는 뒤) -> 먼저 종료한 순 -> runId.
// 세 수치가 모두 같으면 같은 순위를 준다.
export function rankLadder(receipts, options = {}) {
  const collected = collectReceipts(receipts);
  const valid = collected.receipts.map((receipt) => ({
    runId: receipt.entry.runId,
    name: receipt.entry.name,
    status: receipt.entry.status,
    epithet: receipt.entry.epithet,
    bestDepth: receipt.entry.bestDepth,
    bestSingleHit: receipt.entry.bestSingleHit,
    clearTurns: receipt.entry.clearTurns,
    segmentClearTurns: receipt.entry.segmentClearTurns ?? null,
    atTurn: normalizeAtTurn(receipt.entry.atTurn),
  }));
  const compareLadder = (a, b) => {
    if (a.bestDepth !== b.bestDepth) return b.bestDepth - a.bestDepth;
    if (a.bestSingleHit !== b.bestSingleHit) return b.bestSingleHit - a.bestSingleHit;
    const clearA = a.clearTurns === null ? Infinity : a.clearTurns;
    const clearB = b.clearTurns === null ? Infinity : b.clearTurns;
    if (clearA !== clearB) return clearA - clearB;
    const atA = a.atTurn === null ? Infinity : a.atTurn;
    const atB = b.atTurn === null ? Infinity : b.atTurn;
    if (atA !== atB) return atA - atB;
    return a.runId < b.runId ? -1 : (a.runId > b.runId ? 1 : 0);
  };
  const sorted = valid.sort(compareLadder);
  const limit = normalizeLimit(options && options.limit);
  const ranking = [];
  let rank = 0;
  let prevKey = null;
  sorted.forEach((entry, index) => {
    const key = `${entry.bestDepth}|${entry.bestSingleHit}|${entry.clearTurns}`;
    if (index === 0 || key !== prevKey) rank = index + 1;
    prevKey = key;
    if (ranking.length < limit) ranking.push({ rank, ...entry });
  });
  return { ok: true, reason: 'ranked', ranking, excluded: collected.excluded };
}

export function validateHardcoreData() {
  const errors = [];
  const ids = new Set();
  for (const type of RECORD_TYPES) {
    if (ids.has(type.id)) errors.push(`duplicate record type: ${type.id}`);
    ids.add(type.id);
    if (!['higher', 'lower'].includes(type.direction)) {
      errors.push(`${type.id} direction invalid`);
    }
    if (!type.name || !type.unit) errors.push(`${type.id} name/unit missing`);
  }
  for (const required of ['abyss_depth', 'single_hit', 'fastest_clear', 'fastest_segment']) {
    if (!ids.has(required)) errors.push(`missing record type: ${required}`);
  }
  if (DEATH_EPITHETS.length === 0) errors.push('death epithets empty');
  if (CLEAR_EPITHETS.length === 0) errors.push('clear epithets empty');
  return errors;
}
