// 《잿빛 길드: 심연의 상인》 — 하드코어(1목숨)·명예의 전당 순수 모듈 (MUSE, 블록30)
// 규칙: DOM 접근 없음, 내장 난수 없음, 상태 저장 없음(입력 -> 반환, 입력 무변경).
// 난수는 인자 rng만 사용하며 함수형 rng()와 엔진 형식 { next() } 양쪽을 받는다.
// 거부되는 호출은 입력 객체를 그대로 돌려주고 난수도 소비하지 않는다.
//
// 하드코어 런 상태(state) 형태:
//   { runId, name, classId, mode:'hardcore', status:'alive'|'dead'|'cleared',
//     lives, depth, bestDepth, bestSingleHit, turns, clearTurns, deathCause,
//     finishedAtTurn }
// 명예의 전당 기록(records) 형태: 유형 id -> { type, value, runId, name, atTurn } | 없음
// 랭킹 항목(entry) 형태: { runId, name, type, value, atTurn, hardcore }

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

function isValidRunId(runId) {
  return typeof runId === 'string' && runId.trim().length > 0;
}

function cleanName(name) {
  return typeof name === 'string' && name.trim().length > 0 ? name.trim() : '이름 없는 길드원';
}

// 기록 값 유효성: 알려진 유형 + 유한한 양수만 명예의 전당에 들어간다.
// (0·음수·NaN·Infinity·숫자 아닌 값은 기록이 아니다.)
export function isValidRecordValue(type, value) {
  if (!getRecordType(type)) return false;
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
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
    },
  };
}

// 상태 일관성 검사: 위조된 상태(목숨 2개, 죽었는데 목숨 1개, NaN 수치 등)는
// 진행 불가로 판정한다. 하드코어는 목숨이 정확히 1개(생존) 또는 0개(사망)다.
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
    && !isFiniteNonNegative(state.finishedAtTurn)) return 'invalid_state';
  if (state.status === 'alive') {
    if (state.lives !== 1 || state.deathCause !== null || state.clearTurns !== null
      || (state.finishedAtTurn !== null && state.finishedAtTurn !== undefined)) {
      return 'invalid_state';
    }
  } else if (state.status === 'dead') {
    if (state.lives !== 0 || state.clearTurns !== null) return 'invalid_state';
  } else if (state.status === 'cleared') {
    if (state.lives !== 1 || state.deathCause !== null) return 'invalid_state';
    if (!(typeof state.clearTurns === 'number' && Number.isFinite(state.clearTurns)
      && state.clearTurns > 0)) return 'invalid_state';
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

const EVENT_TYPES = new Set(['advance', 'hit', 'clear', 'death', 'revive']);

// 런 이벤트 적용(순수): 성공하면 새 상태, 거부하면 입력 상태를 그대로 반환한다.
// 사망(dead)·클리어(cleared) 뒤에는 어떤 진행 이벤트도 받지 않는다(1목숨).
// event: { type:'advance', depth, turnsUsed? } | { type:'hit', damage, turnsUsed? }
//      | { type:'clear', clearTurns?, turnsUsed? } | { type:'death', cause?, turnsUsed? }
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
  if (event.type === 'clear') {
    const clearTurns = event.clearTurns === undefined ? turns : event.clearTurns;
    if (!(typeof clearTurns === 'number' && Number.isFinite(clearTurns) && clearTurns > 0)) {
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

// 종료된 런(사망/클리어)을 명예의 전당 항목으로 확정한다. 칭호는 rng로 1회 추첨.
// 아직 살아 있는 런은 확정할 수 없고 난수도 소비하지 않는다.
export function finalizeRun(state, rng) {
  const judge = judgeHardcore(state);
  if (!judge.ok) return { ok: false, reason: judge.reason, entry: null, records: [] };
  if (judge.alive) return { ok: false, reason: 'run_not_finished', entry: null, records: [] };
  const epithets = judge.cleared ? CLEAR_EPITHETS : DEATH_EPITHETS;
  const epithet = epithets[Math.floor(drawRng(rng) * epithets.length)];
  const atTurn = isFiniteNonNegative(state.finishedAtTurn) ? state.finishedAtTurn : state.turns;
  const candidates = [
    { type: 'abyss_depth', value: state.bestDepth },
    { type: 'single_hit', value: state.bestSingleHit },
    { type: 'fastest_clear', value: state.clearTurns },
  ];
  const records = candidates
    .filter((c) => isValidRecordValue(c.type, c.value))
    .map((c) => ({
      type: c.type, value: c.value, runId: state.runId, name: state.name, atTurn,
    }));
  return {
    ok: true,
    reason: judge.cleared ? 'cleared' : 'died',
    entry: {
      runId: state.runId,
      name: state.name,
      classId: state.classId ?? null,
      mode: 'hardcore',
      status: state.status,
      epithet,
      bestDepth: state.bestDepth,
      bestSingleHit: state.bestSingleHit,
      clearTurns: state.clearTurns,
      turns: state.turns,
      deathCause: state.deathCause,
      atTurn,
    },
    records,
  };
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
// candidate: { type, value, runId, name?, atTurn? }
export function updateBestRecord(records, candidate) {
  const base = records && typeof records === 'object' && !Array.isArray(records) ? records : null;
  if (records !== null && records !== undefined && base === null) {
    return {
      ok: false, reason: 'invalid_records', updated: false, records, record: null, previous: null,
    };
  }
  const current = base || {};
  if (!candidate || typeof candidate !== 'object' || !getRecordType(candidate.type)) {
    return {
      ok: false, reason: 'unknown_record_type', updated: false, records: current, record: null, previous: null,
    };
  }
  if (!isValidRunId(candidate.runId)) {
    return {
      ok: false, reason: 'invalid_run_id', updated: false, records: current, record: null, previous: null,
    };
  }
  if (!isValidRecordValue(candidate.type, candidate.value)) {
    return {
      ok: false, reason: 'invalid_record_value', updated: false, records: current, record: null, previous: null,
    };
  }
  const type = getRecordType(candidate.type);
  const entry = {
    type: candidate.type,
    value: candidate.value,
    runId: candidate.runId.trim(),
    name: cleanName(candidate.name),
    atTurn: normalizeAtTurn(candidate.atTurn),
  };
  const existingRaw = current[candidate.type];
  // 기존 기록이 위조/손상됐으면 없는 것으로 보고 새 기록으로 교체한다.
  const existing = existingRaw && isValidRecordValue(candidate.type, existingRaw.value)
    && isValidRunId(existingRaw.runId)
    ? {
      type: candidate.type,
      value: existingRaw.value,
      runId: existingRaw.runId.trim(),
      name: cleanName(existingRaw.name),
      atTurn: normalizeAtTurn(existingRaw.atTurn),
    }
    : null;
  if (!existing) {
    return {
      ok: true, reason: 'new_record', updated: true,
      records: { ...current, [candidate.type]: entry }, record: entry, previous: null,
    };
  }
  const better = type.direction === 'higher'
    ? entry.value > existing.value
    : entry.value < existing.value;
  const tieEarlier = entry.value === existing.value && tieBeats(entry.atTurn, existing.atTurn);
  if (better || tieEarlier) {
    return {
      ok: true,
      reason: better ? 'new_record' : 'tie_earlier',
      updated: true,
      records: { ...current, [candidate.type]: entry },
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

// 랭킹 정렬 공통 비교: 값(방향) -> atTurn 오름차순(없으면 뒤) -> runId 사전순.
// 입력 배열은 바꾸지 않는다.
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

// 유형별 명예의 전당 랭킹. 같은 runId의 중복 제출은 최고 기록 하나만 남긴다.
// 같은 값은 같은 순위(1,2,2,4 방식)이며, 동률 안에서는 먼저 달성한 순으로 나열한다.
// 유효하지 않은 항목(미지 유형/음수·NaN/runId 없음)은 제외하고 개수를 보고한다.
export function sortRecords(entries, typeId, options = {}) {
  const type = getRecordType(typeId);
  if (!type) {
    return {
      ok: false, reason: 'unknown_record_type', type: typeId ?? null, ranking: [], excluded: 0,
    };
  }
  const list = Array.isArray(entries) ? entries : [];
  let excluded = Array.isArray(entries) ? 0 : 1;
  const bestByRun = new Map();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || raw.type !== typeId
      || !isValidRunId(raw.runId) || !isValidRecordValue(typeId, raw.value)) {
      excluded += 1;
      continue;
    }
    const entry = {
      type: typeId,
      value: raw.value,
      runId: raw.runId.trim(),
      name: cleanName(raw.name),
      atTurn: normalizeAtTurn(raw.atTurn),
      hardcore: raw.hardcore === true,
    };
    const prev = bestByRun.get(entry.runId);
    if (!prev || compareEntries(type, entry, prev) < 0) bestByRun.set(entry.runId, entry);
  }
  const sorted = [...bestByRun.values()].sort((a, b) => compareEntries(type, a, b));
  const limit = normalizeLimit(options && options.limit);
  const ranking = [];
  let rank = 0;
  let prevValue = null;
  sorted.forEach((entry, index) => {
    if (index === 0 || entry.value !== prevValue) rank = index + 1;
    prevValue = entry.value;
    if (ranking.length < limit) ranking.push({ rank, ...entry });
  });
  return { ok: true, reason: 'ranked', type: typeId, ranking, excluded };
}

// 하드코어 래더 종합 랭킹(종료된 런 기본, includeAlive면 진행 중 런 포함).
// 정렬 기준: 최고 심연 단계 내림차순 -> 최고 단타 피해 내림차순
//          -> 최단 클리어 오름차순(미클리어는 뒤) -> 먼저 종료한 순 -> runId.
// 세 수치가 모두 같으면 같은 순위를 준다. 비하드코어/무효 런은 제외한다.
export function rankLadder(runs, options = {}) {
  const includeAlive = Boolean(options && options.includeAlive);
  const list = Array.isArray(runs) ? runs : [];
  let excluded = Array.isArray(runs) ? 0 : 1;
  const valid = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || raw.mode !== 'hardcore' || !isValidRunId(raw.runId)) {
      excluded += 1;
      continue;
    }
    const bestDepth = raw.bestDepth === undefined ? raw.depth : raw.bestDepth;
    const bestSingleHit = raw.bestSingleHit === undefined ? 0 : raw.bestSingleHit;
    const clearTurns = raw.clearTurns === undefined ? null : raw.clearTurns;
    const status = raw.status === undefined ? 'dead' : raw.status;
    if (!isFiniteNonNegative(bestDepth) || !isFiniteNonNegative(bestSingleHit)
      || !(clearTurns === null || isValidRecordValue('fastest_clear', clearTurns))
      || !['alive', 'dead', 'cleared'].includes(status)
      || (status === 'cleared' && clearTurns === null)
      || (status !== 'cleared' && clearTurns !== null)) {
      excluded += 1;
      continue;
    }
    if (status === 'alive' && !includeAlive) {
      excluded += 1;
      continue;
    }
    valid.push({
      runId: raw.runId.trim(),
      name: cleanName(raw.name),
      status,
      bestDepth,
      bestSingleHit,
      clearTurns,
      atTurn: normalizeAtTurn(raw.atTurn === undefined ? raw.finishedAtTurn : raw.atTurn),
    });
  }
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
  // 같은 runId 중복 제출은 가장 좋은 항목 하나만 남긴다.
  const bestByRun = new Map();
  for (const entry of valid) {
    const prev = bestByRun.get(entry.runId);
    if (!prev || compareLadder(entry, prev) < 0) bestByRun.set(entry.runId, entry);
  }
  const sorted = [...bestByRun.values()].sort(compareLadder);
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
  return { ok: true, reason: 'ranked', ranking, excluded };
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
  for (const required of ['abyss_depth', 'single_hit', 'fastest_clear']) {
    if (!ids.has(required)) errors.push(`missing record type: ${required}`);
  }
  if (DEATH_EPITHETS.length === 0) errors.push('death epithets empty');
  if (CLEAR_EPITHETS.length === 0) errors.push('clear epithets empty');
  return errors;
}
