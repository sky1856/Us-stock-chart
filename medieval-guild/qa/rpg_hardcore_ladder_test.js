// hardcore_ladder.js 단위 테스트 (MUSE, 블록30) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_hardcore_ladder_test.js
import { readFileSync } from 'node:fs';
import {
  RECORD_TYPES, DEATH_EPITHETS, CLEAR_EPITHETS, getRecordType, listRecordTypes,
  isValidRecordValue, createHardcoreRun, judgeHardcore, canProgress,
  applyHardcoreEvent, finalizeRun, isValidReceipt, updateBestRecord,
  updateHallFromReceipt, sortRecords, rankLadder, validateHardcoreData,
} from '../src/rpg/hardcore_ladder.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 테스트용 최초 확정 영수증 제작(finalizeRun 산출 형태와 동일하게 조립).
// clearTurns는 누적 turns와 같게, 구간 턴은 종료-시작과 같게 만든다.
function receiptFor(o = {}) {
  const status = o.status || 'dead';
  const turns = o.turns ?? (status === 'cleared' ? (o.clearTurns ?? 10) : 10);
  const segmentStartTurn = o.segmentStartTurn ?? null;
  const segmentEndTurn = o.segmentEndTurn ?? null;
  const entry = {
    runId: o.runId, name: o.name || '길드원', classId: o.classId ?? null,
    mode: 'hardcore', status,
    epithet: o.epithet || (status === 'cleared' ? CLEAR_EPITHETS[0] : DEATH_EPITHETS[0]),
    bestDepth: o.bestDepth ?? 0, bestSingleHit: o.bestSingleHit ?? 0,
    clearTurns: status === 'cleared' ? turns : null,
    segmentStartTurn, segmentEndTurn,
    segmentClearTurns: segmentStartTurn !== null && segmentEndTurn !== null
      ? segmentEndTurn - segmentStartTurn : null,
    turns, deathCause: status === 'dead' ? (o.deathCause || 'azgoras') : null,
    atTurn: turns,
  };
  const records = [
    { type: 'abyss_depth', value: entry.bestDepth },
    { type: 'single_hit', value: entry.bestSingleHit },
    { type: 'fastest_clear', value: entry.clearTurns },
    { type: 'fastest_segment', value: entry.segmentClearTurns },
  ].filter((c) => typeof c.value === 'number' && c.value > 0)
    .map((c) => ({
      type: c.type, value: c.value, runId: entry.runId, name: entry.name, atTurn: turns,
    }));
  return {
    version: 1, runId: entry.runId, status, epithet: entry.epithet,
    entry, records, finalizedAtTurn: turns,
  };
}

// 데이터 무결성 / 규칙
check('data valid', validateHardcoreData().length === 0);
check('record types 4', RECORD_TYPES.length === 4 && listRecordTypes().length === 4);
check('directions', getRecordType('abyss_depth').direction === 'higher'
  && getRecordType('single_hit').direction === 'higher'
  && getRecordType('fastest_clear').direction === 'lower'
  && getRecordType('fastest_segment').direction === 'lower');
check('unknown type null', getRecordType('gold') === null && getRecordType() === null);
const source = readFileSync(new URL('../src/rpg/hardcore_ladder.js', import.meta.url), 'utf8');
check('no Math.random in module', !source.includes('Math.random'));
check('no DOM in module', !/\b(document|window|localStorage)\b/.test(source));

// 기록 값 유효성 (반례: 음수/NaN/Infinity/0/미지 유형)
check('valid value', isValidRecordValue('abyss_depth', 12) === true);
check('value zero invalid', isValidRecordValue('abyss_depth', 0) === false);
check('value negative invalid', isValidRecordValue('single_hit', -5) === false);
check('value NaN invalid', isValidRecordValue('single_hit', NaN) === false);
check('value Infinity invalid', isValidRecordValue('fastest_clear', Infinity) === false);
check('value string invalid', isValidRecordValue('abyss_depth', '12') === false);
check('value unknown type invalid', isValidRecordValue('gold', 100) === false);

// 런 생성
const created = createHardcoreRun({ runId: 'run-1', name: '카엘라', classId: 'swordsman' });
check('create ok', created.ok === true && created.state.lives === 1
  && created.state.status === 'alive' && created.state.mode === 'hardcore');
check('create name default', createHardcoreRun({ runId: 'r2' }).state.name.length > 0);
check('create missing runId', createHardcoreRun({}).ok === false
  && createHardcoreRun({}).reason === 'invalid_run_id');
check('create blank runId', createHardcoreRun({ runId: '  ' }).ok === false);
check('create numeric runId', createHardcoreRun({ runId: 7 }).ok === false);
check('create null input', createHardcoreRun(null).ok === false);

// 1목숨 판정
let s = created.state;
check('judge alive', judgeHardcore(s).canProgress === true && canProgress(s) === true
  && judgeHardcore(s).livesLeft === 1);
check('judge not hardcore', judgeHardcore({ ...s, mode: 'normal' }).reason === 'not_hardcore'
  && judgeHardcore({ ...s, mode: 'normal' }).canProgress === false);
check('judge null state', judgeHardcore(null).ok === false && canProgress(undefined) === false);
check('judge tampered lives 2', judgeHardcore({ ...s, lives: 2 }).reason === 'invalid_state');
check('judge alive lives 0', judgeHardcore({ ...s, lives: 0 }).reason === 'invalid_state');
check('judge dead lives 1', judgeHardcore({ ...s, status: 'dead', lives: 1 }).reason === 'invalid_state');
check('judge NaN depth', judgeHardcore({ ...s, bestDepth: NaN }).reason === 'invalid_state');
check('judge negative hit', judgeHardcore({ ...s, bestSingleHit: -1 }).reason === 'invalid_state');
check('judge best<depth', judgeHardcore({ ...s, depth: 9, bestDepth: 3 }).reason === 'invalid_state');
check('judge unknown status', judgeHardcore({ ...s, status: 'ghost' }).reason === 'invalid_state');

// 진행 이벤트: 깊이/단타 최고 기록은 단조 증가, 입력 무변경
const beforeAdvance = clone(s);
let r = applyHardcoreEvent(s, { type: 'advance', depth: 12, turnsUsed: 30 });
check('advance ok', r.ok === true && r.state.depth === 12 && r.state.bestDepth === 12
  && r.state.turns === 30);
check('advance input unchanged', JSON.stringify(s) === JSON.stringify(beforeAdvance) && r.state !== s);
s = r.state;
r = applyHardcoreEvent(s, { type: 'advance', depth: 5 });
check('advance up keeps best', r.ok === true && r.state.depth === 5 && r.state.bestDepth === 12);
s = r.state;
r = applyHardcoreEvent(s, { type: 'advance', depth: 7.9 });
check('advance depth floored', r.state.depth === 7);
s = r.state;
r = applyHardcoreEvent(s, { type: 'hit', damage: 287.20896 });
check('hit decimal preserved', r.ok === true && r.state.bestSingleHit === 287.20896);
s = r.state;
r = applyHardcoreEvent(s, { type: 'hit', damage: 100 });
check('hit lower keeps best', r.state.bestSingleHit === 287.20896);
s = r.state;

// 무효 이벤트 반례: 전부 거부 + 원본 그대로
for (const [name, ev] of [
  ['unknown event', { type: 'teleport', depth: 99 }],
  ['missing event', null],
  ['negative depth', { type: 'advance', depth: -1 }],
  ['NaN depth', { type: 'advance', depth: NaN }],
  ['Infinity depth', { type: 'advance', depth: Infinity }],
  ['negative damage', { type: 'hit', damage: -10 }],
  ['NaN damage', { type: 'hit', damage: NaN }],
  ['negative turnsUsed', { type: 'advance', depth: 13, turnsUsed: -1 }],
  ['NaN turnsUsed', { type: 'hit', damage: 10, turnsUsed: NaN }],
]) {
  const res = applyHardcoreEvent(s, ev);
  check(`reject ${name}`, res.ok === false && res.state === s);
}
check('revive while alive rejected', applyHardcoreEvent(s, { type: 'revive' }).reason === 'not_dead');

// 사망 -> 이후 모든 진행/부활 차단 (핵심 반례)
r = applyHardcoreEvent(s, { type: 'death', cause: 'azgoras', turnsUsed: 5 });
check('death ok', r.ok === true && r.state.status === 'dead' && r.state.lives === 0
  && r.state.deathCause === 'azgoras' && r.state.finishedAtTurn === 35);
const dead = r.state;
check('judge dead', judgeHardcore(dead).canProgress === false
  && judgeHardcore(dead).reason === 'hardcore_dead' && judgeHardcore(dead).livesLeft === 0);
for (const [name, ev] of [
  ['advance after death', { type: 'advance', depth: 99 }],
  ['hit after death', { type: 'hit', damage: 9999 }],
  ['clear after death', { type: 'clear', clearTurns: 10 }],
  ['death again', { type: 'death', cause: 'again' }],
  ['segment_start after death', { type: 'segment_start' }],
]) {
  const res = applyHardcoreEvent(dead, ev);
  check(`blocked ${name}`, res.ok === false && res.reason === 'hardcore_dead' && res.state === dead);
}
const revive = applyHardcoreEvent(dead, { type: 'revive' });
check('revive after death blocked', revive.ok === false
  && revive.reason === 'hardcore_no_revive' && revive.state === dead);
check('death cause default', applyHardcoreEvent(s, { type: 'death' }).state.deathCause === 'unknown');

// 클리어 -> 종료 후 진행 차단, 0턴 클리어 거부.
// clearTurns는 이벤트 값이 아니라 누적 경과 턴으로 계산한다(닷 보완 2).
let c = createHardcoreRun({ runId: 'run-clear', name: '세라' }).state;
check('clear at turn 0 rejected', applyHardcoreEvent(c, { type: 'clear' }).ok === false);
check('clear at turn 0 with clearTurns:1 rejected',
  applyHardcoreEvent(c, { type: 'clear', clearTurns: 1 }).ok === false);
c = applyHardcoreEvent(c, { type: 'advance', depth: 20, turnsUsed: 120 }).state;
r = applyHardcoreEvent(c, { type: 'clear' });
check('clear ok default turns', r.ok === true && r.state.status === 'cleared'
  && r.state.clearTurns === 120 && r.state.lives === 1);
const cleared = r.state;
check('judge cleared', judgeHardcore(cleared).canProgress === false
  && judgeHardcore(cleared).reason === 'run_cleared');
check('advance after clear blocked',
  applyHardcoreEvent(cleared, { type: 'advance', depth: 21 }).reason === 'run_finished');
check('death after clear blocked',
  applyHardcoreEvent(cleared, { type: 'death' }).reason === 'run_finished');
const explicit = applyHardcoreEvent(
  applyHardcoreEvent(createHardcoreRun({ runId: 'run-x' }).state,
    { type: 'advance', depth: 3, turnsUsed: 50 }).state,
  { type: 'clear', clearTurns: 42 },
);
check('clear ignores supplied clearTurns, uses cumulative',
  explicit.ok === true && explicit.state.clearTurns === 50 && explicit.state.turns === 50);
check('judge cleared clearTurns tampered vs turns',
  judgeHardcore({ ...cleared, clearTurns: 1 }).reason === 'invalid_state');
check('judge finishedAtTurn tampered vs turns',
  judgeHardcore({ ...dead, finishedAtTurn: 1 }).reason === 'invalid_state');

// 닷 반례 2: 누적 100턴 런을 clearTurns:1로 종료해도 명예의 전당에는 100턴.
// 던전 구간(99->100턴, 1턴)은 별도 유형 fastest_segment로만 등록된다.
let seg = createHardcoreRun({ runId: 'run-seg', name: '구간러' }).state;
seg = applyHardcoreEvent(seg, { type: 'advance', depth: 15, turnsUsed: 99 }).state;
check('segment_clear without start rejected',
  applyHardcoreEvent(seg, { type: 'segment_clear' }).reason === 'segment_not_started');
seg = applyHardcoreEvent(seg, { type: 'segment_start' }).state;
check('segment start saved at cumulative turn', seg.segmentStartTurn === 99);
check('segment double start rejected',
  applyHardcoreEvent(seg, { type: 'segment_start' }).reason === 'segment_already_started');
check('segment clear same turn rejected',
  applyHardcoreEvent(seg, { type: 'segment_clear' }).ok === false);
seg = applyHardcoreEvent(seg, { type: 'segment_clear', turnsUsed: 1 }).state;
check('segment turns from saved start/end',
  seg.segmentEndTurn === 100 && seg.segmentClearTurns === 1 && seg.turns === 100);
const segCleared = applyHardcoreEvent(seg, { type: 'clear', clearTurns: 1 }).state;
check('cumulative 100 clearTurns:1 becomes 100',
  segCleared.clearTurns === 100 && segCleared.turns === 100);
const segFinal = finalizeRun(segCleared, () => 0);
check('receipt fastest_clear is cumulative 100',
  segFinal.records.find((e) => e.type === 'fastest_clear').value === 100);
check('receipt fastest_segment separate 1',
  segFinal.records.find((e) => e.type === 'fastest_segment').value === 1);
check('segment ranking separate from cumulative',
  sortRecords([segFinal.receipt], 'fastest_clear').ranking[0].value === 100
  && sortRecords([segFinal.receipt], 'fastest_segment').ranking[0].value === 1);
check('ladder clearTurns cumulative, segment separate field',
  rankLadder([segFinal.receipt]).ranking[0].clearTurns === 100
  && rankLadder([segFinal.receipt]).ranking[0].segmentClearTurns === 1);
const segHall = updateHallFromReceipt({}, segFinal.receipt);
check('hall fastest_clear 100 not segment 1',
  segHall.ok === true && segHall.records.fastest_clear.value === 100
  && segHall.records.fastest_segment.value === 1);
check('judge segmentClearTurns tampered',
  judgeHardcore({ ...seg, segmentClearTurns: 50 }).reason === 'invalid_state');

// finalizeRun: 생존 중 확정 거부 + 난수 미소비, RNG 양쪽 형식 동일 결과
let draws = 0;
const countingFn = () => { draws += 1; return 0.5; };
const aliveFinal = finalizeRun(s, countingFn);
check('finalize alive rejected', aliveFinal.ok === false
  && aliveFinal.reason === 'run_not_finished' && aliveFinal.entry === null);
check('finalize alive rng not consumed', draws === 0);

draws = 0;
const deadFinalFn = finalizeRun(dead, countingFn);
check('finalize dead ok', deadFinalFn.ok === true && deadFinalFn.entry.status === 'dead'
  && DEATH_EPITHETS.includes(deadFinalFn.entry.epithet));
check('finalize rng consumed once', draws === 1);
check('finalize returns receipt embedded in state',
  isValidReceipt(deadFinalFn.receipt)
  && deadFinalFn.state.finalizationReceipt.epithet === deadFinalFn.entry.epithet
  && deadFinalFn.receipt.runId === 'run-1');
check('finalize input state unchanged', dead.finalizationReceipt === undefined);
let nextDraws = 0;
const deadFinalObj = finalizeRun(dead, { next() { nextDraws += 1; return 0.5; } });
check('finalize rng object form same epithet',
  deadFinalObj.entry.epithet === deadFinalFn.entry.epithet && nextDraws === 1);
check('finalize records entries', deadFinalFn.records.length === 2
  && deadFinalFn.records[0].type === 'abyss_depth' && deadFinalFn.records[0].value === 12
  && deadFinalFn.records[1].type === 'single_hit' && deadFinalFn.records[1].value === 287.20896);
const clearFinal = finalizeRun(cleared, () => 0);
check('finalize cleared epithet+record', CLEAR_EPITHETS.includes(clearFinal.entry.epithet)
  && clearFinal.records.some((e) => e.type === 'fastest_clear' && e.value === 120));
const noHitDead = applyHardcoreEvent(
  createHardcoreRun({ runId: 'run-nohit' }).state, { type: 'death', cause: 'trap' },
).state;
check('finalize zero records excluded', finalizeRun(noHitDead, () => 0).records.length === 0);
for (const [name, rng] of [['missing', undefined], ['NaN', () => NaN], ['over 1', () => 2],
  ['negative', () => -1], ['string', 'rng'], ['next NaN', { next: () => NaN }]]) {
  const res = finalizeRun(dead, rng);
  check(`finalize rng ${name} deterministic`, res.ok === true
    && DEATH_EPITHETS.includes(res.entry.epithet));
}
check('finalize rng 0 first epithet', finalizeRun(dead, () => 0).entry.epithet === DEATH_EPITHETS[0]);
check('finalize invalid state', finalizeRun({ ...dead, lives: 1 }, () => 0).ok === false);

// 닷 반례 1: 같은 사망 런을 저장·재불러온 뒤 다시 확정해도 칭호·기록 고정,
// 재시도에서는 난수를 뽑지 않는다(내장 영수증 / ID별 외부 영수증 모두).
const savedDead = clone(deadFinalFn.state); // 저장 후 재불러오기 시뮬레이션
let retryDraws = 0;
const retry = finalizeRun(savedDead, () => { retryDraws += 1; return 0; });
check('refinalize after reload ok already_finalized',
  retry.ok === true && retry.reason === 'already_finalized');
check('refinalize epithet unchanged despite different rng',
  retry.entry.epithet === deadFinalFn.entry.epithet);
check('refinalize records unchanged',
  JSON.stringify(retry.records) === JSON.stringify(deadFinalFn.records));
check('refinalize rng not consumed', retryDraws === 0);
const retry2 = finalizeRun(clone(retry.state), () => { retryDraws += 1; return 0.99; });
check('refinalize twice still fixed, rng still unused',
  retry2.entry.epithet === deadFinalFn.entry.epithet && retryDraws === 0);
// 영수증을 ID별 맵으로 따로 저장한 경우: 원본(영수증 없는 상태)+맵으로 재확정
let extDraws = 0;
const extRetry = finalizeRun(clone(dead), () => { extDraws += 1; return 0; },
  { 'run-1': clone(deadFinalFn.receipt) });
check('refinalize with external receipt map fixed, no rng',
  extRetry.ok === true && extRetry.reason === 'already_finalized'
  && extRetry.entry.epithet === deadFinalFn.entry.epithet && extDraws === 0
  && extRetry.state.finalizationReceipt.epithet === deadFinalFn.entry.epithet);
const extRetryArr = finalizeRun(clone(dead), () => { extDraws += 1; return 0; },
  [clone(deadFinalFn.receipt)]);
check('refinalize with external receipt array fixed, no rng',
  extRetryArr.entry.epithet === deadFinalFn.entry.epithet && extDraws === 0);
// 위조/충돌 영수증은 재추첨으로 덮지 않고 거부, 난수 미소비
const tamperedReceipt = clone(deadFinalFn.receipt);
tamperedReceipt.epithet = DEATH_EPITHETS[0] === deadFinalFn.entry.epithet
  ? DEATH_EPITHETS[1] : DEATH_EPITHETS[0];
tamperedReceipt.entry.epithet = tamperedReceipt.epithet;
let tamperDraws = 0;
const savedNoEmbedded = clone(deadFinalFn.state);
delete savedNoEmbedded.finalizationReceipt;
const tamperRes = finalizeRun(savedNoEmbedded, () => { tamperDraws += 1; return 0; },
  { 'run-1': tamperedReceipt });
check('external receipt epithet tampered vs saved state rejected, no rng',
  tamperRes.ok === false && tamperRes.reason === 'invalid_receipt' && tamperDraws === 0);
const forgedReceipt = clone(deadFinalFn.receipt);
forgedReceipt.records[0].value = 999;
const forgedRes = finalizeRun(clone(dead), () => { tamperDraws += 1; return 0; },
  { 'run-1': forgedReceipt });
check('forged receipt records rejected, no rng',
  forgedRes.ok === false && forgedRes.reason === 'invalid_receipt' && tamperDraws === 0);
const otherRunReceipt = receiptFor({ runId: 'someone-else', bestDepth: 99, turns: 35 });
const conflictRes = finalizeRun(clone(deadFinalFn.state), () => { tamperDraws += 1; return 0; },
  { 'run-1': otherRunReceipt });
check('embedded vs external conflict rejected, no rng',
  conflictRes.ok === false && conflictRes.reason === 'invalid_receipt' && tamperDraws === 0);
check('embedded tampered receipt state invalid',
  judgeHardcore({ ...clone(deadFinalFn.state), finalizationReceipt: forgedReceipt }).ok === false);
check('isValidReceipt rejects raw entry / null',
  isValidReceipt(dead) === false && isValidReceipt(null) === false
  && isValidReceipt({ type: 'fastest_clear', value: 1, runId: 'x' }) === false);

// updateBestRecord: 영수증에서만 읽는다. 갱신/미갱신/동률/반례
let records = {};
let u = updateBestRecord(records,
  receiptFor({ runId: 'run-1', name: '카엘라', bestDepth: 12, turns: 35 }), 'abyss_depth');
check('first record', u.ok === true && u.updated === true && u.reason === 'new_record'
  && u.records.abyss_depth.value === 12);
check('records input unchanged', Object.keys(records).length === 0);
records = u.records;
u = updateBestRecord(records, receiptFor({ runId: 'run-2', bestDepth: 9, turns: 10 }), 'abyss_depth');
check('lower not record', u.updated === false && u.reason === 'not_a_record'
  && u.records.abyss_depth.runId === 'run-1');
u = updateBestRecord(records, receiptFor({ runId: 'run-2', bestDepth: 12, turns: 40 }), 'abyss_depth');
check('tie later kept earlier', u.updated === false && u.reason === 'tie_kept_earlier'
  && u.records.abyss_depth.runId === 'run-1');
u = updateBestRecord(records, receiptFor({ runId: 'run-0', bestDepth: 12, turns: 20 }), 'abyss_depth');
check('tie earlier replaces', u.updated === true && u.reason === 'tie_earlier'
  && u.records.abyss_depth.runId === 'run-0' && u.previous.runId === 'run-1');
records = u.records;
u = updateBestRecord(records, receiptFor({ runId: 'run-3', bestDepth: 15, turns: 99 }), 'abyss_depth');
check('higher updates', u.updated === true && u.records.abyss_depth.value === 15);
records = u.records;

// 최단 클리어(lower): 작을수록 갱신. 값은 영수증의 누적 턴이다.
records = updateBestRecord(records,
  receiptFor({ runId: 'run-clear', status: 'cleared', turns: 120 }), 'fastest_clear').records;
u = updateBestRecord(records,
  receiptFor({ runId: 'run-4', status: 'cleared', turns: 150 }), 'fastest_clear');
check('slower clear not record', u.updated === false && u.records.fastest_clear.value === 120);
u = updateBestRecord(records,
  receiptFor({ runId: 'run-5', status: 'cleared', turns: 90 }), 'fastest_clear');
check('faster clear updates', u.updated === true && u.records.fastest_clear.value === 90);
u = updateBestRecord(u.records,
  receiptFor({ runId: 'run-6', status: 'cleared', turns: 90 }), 'fastest_clear');
check('fastest tie kept first', u.updated === false && u.records.fastest_clear.runId === 'run-5');

// updateBestRecord 반례: 원본/임의 항목/위조 영수증은 무변경 거부
const recordsSnapshot = clone(records);
const negReceipt = receiptFor({ runId: 'r', bestDepth: 10, turns: 5 });
negReceipt.records[0].value = -1;
const nanReceipt = receiptFor({ runId: 'r', bestSingleHit: 10, turns: 5 });
nanReceipt.entry.bestSingleHit = NaN;
const noRunReceipt = receiptFor({ runId: 'r', bestDepth: 99, turns: 5 });
delete noRunReceipt.runId;
for (const [name, receipt, typeId, reason] of [
  ['unknown type', receiptFor({ runId: 'r', bestDepth: 100 }), 'gold', 'unknown_record_type'],
  ['negative value in receipt', negReceipt, 'abyss_depth', 'invalid_receipt'],
  ['NaN in receipt', nanReceipt, 'single_hit', 'invalid_receipt'],
  ['missing runId in receipt', noRunReceipt, 'abyss_depth', 'invalid_receipt'],
  ['null receipt', null, 'abyss_depth', 'invalid_receipt'],
  ['raw candidate not receipt', { type: 'abyss_depth', value: 999, runId: 'r' }, 'abyss_depth', 'invalid_receipt'],
  ['raw run state not receipt', dead, 'abyss_depth', 'invalid_receipt'],
]) {
  const res = updateBestRecord(records, receipt, typeId);
  check(`update reject ${name}`, res.ok === false && res.reason === reason && res.updated === false);
}
check('records unchanged after rejects', JSON.stringify(records) === JSON.stringify(recordsSnapshot));
check('update null records starts empty',
  updateBestRecord(null, receiptFor({ runId: 'r', bestSingleHit: 10 }), 'single_hit').updated === true);
check('update array records rejected',
  updateBestRecord([], receiptFor({ runId: 'r', bestSingleHit: 10 }), 'single_hit').reason === 'invalid_records');
check('update no record for type',
  updateBestRecord(records, receiptFor({ runId: 'r', bestDepth: 0 }), 'abyss_depth').reason === 'no_record_for_type');
const healed = updateBestRecord(
  { abyss_depth: { type: 'abyss_depth', value: -50, runId: 'tampered' } },
  receiptFor({ runId: 'run-ok', bestDepth: 3, turns: 5 }), 'abyss_depth',
);
check('tampered existing replaced', healed.updated === true && healed.records.abyss_depth.value === 3);
const noAtTurn = updateBestRecord(
  { abyss_depth: { type: 'abyss_depth', value: 10, runId: 'old' } },
  receiptFor({ runId: 'new', bestDepth: 10, turns: 5 }), 'abyss_depth',
);
check('tie with atTurn beats missing atTurn', noAtTurn.updated === true);
check('hall from raw entry rejected',
  updateHallFromReceipt({}, { type: 'fastest_clear', value: 1, runId: 'forge' }).ok === false);

// sortRecords: 영수증 배열에서만 읽는다. 정렬/동률 순위/중복/무효 제외
const receiptList = [
  receiptFor({ runId: 'b-run', name: 'B', bestDepth: 12, turns: 40 }),
  receiptFor({ runId: 'a-run', name: 'A', bestDepth: 20, turns: 80 }),
  receiptFor({ runId: 'c-run', name: 'C', bestDepth: 12, turns: 30 }),
  receiptFor({ runId: 'd-run', name: 'D', bestDepth: 5, turns: 10 }),
];
const receiptSnapshot = clone(receiptList);
const sorted = sortRecords(receiptList, 'abyss_depth');
check('sort higher desc', sorted.ok === true
  && sorted.ranking.map((e) => e.runId).join(',') === 'a-run,c-run,b-run,d-run');
check('tie same rank 1,2,2,4', sorted.ranking.map((e) => e.rank).join(',') === '1,2,2,4');
check('sort input unchanged', JSON.stringify(receiptList) === JSON.stringify(receiptSnapshot));
check('sort limit', sortRecords(receiptList, 'abyss_depth', { limit: 2 }).ranking.length === 2);
check('sort limit NaN all', sortRecords(receiptList, 'abyss_depth', { limit: NaN }).ranking.length === 4);
check('sort limit negative empty', sortRecords(receiptList, 'abyss_depth', { limit: -1 }).ranking.length === 0);
check('sort unknown type', sortRecords(receiptList, 'gold').ok === false
  && sortRecords(receiptList, 'gold').reason === 'unknown_record_type');
check('sort empty', sortRecords([], 'abyss_depth').ranking.length === 0);
check('sort non-array', sortRecords(null, 'abyss_depth').ranking.length === 0);

const fastest = sortRecords([
  receiptFor({ runId: 'slow', status: 'cleared', turns: 120 }),
  receiptFor({ runId: 'fast-b', status: 'cleared', turns: 90 }),
  receiptFor({ runId: 'fast-a', status: 'cleared', turns: 90 }),
], 'fastest_clear');
check('sort lower asc + tie runId order',
  fastest.ranking.map((e) => e.runId).join(',') === 'fast-a,fast-b,slow'
  && fastest.ranking[0].rank === 1 && fastest.ranking[1].rank === 1
  && fastest.ranking[2].rank === 3);

const messy = sortRecords([
  receiptFor({ runId: 'dup', bestDepth: 10, turns: 50 }),
  receiptFor({ runId: 'dup', bestDepth: 14, turns: 60 }),
  { type: 'abyss_depth', value: -3, runId: 'neg' },
  { type: 'abyss_depth', value: NaN, runId: 'nan' },
  { type: 'abyss_depth', value: 99 },
  { type: 'single_hit', value: 999, runId: 'other-type' },
  null,
  receiptFor({ runId: 'aaa', bestDepth: 14, turns: 60 }),
], 'abyss_depth');
check('sort duplicate runId first receipt wins',
  messy.ranking.filter((e) => e.runId === 'dup').length === 1
  && messy.ranking.find((e) => e.runId === 'dup').value === 10);
check('sort raw/invalid excluded count', messy.excluded === 6 && messy.ranking.length === 2);
check('sort order by value', messy.ranking[0].runId === 'aaa' && messy.ranking[1].runId === 'dup'
  && messy.ranking[0].rank === 1 && messy.ranking[1].rank === 2);

// 닷 반례: 위조 영수증(clearTurns:1, turns:100)과 원본 항목은
// 유형별/종합 순위 어디에도 들어가지 않는다.
const forgedClear = receiptFor({ runId: 'forge', status: 'cleared', turns: 100 });
forgedClear.entry.clearTurns = 1;
forgedClear.records.find((e) => e.type === 'fastest_clear').value = 1;
check('forged clear receipt invalid', isValidReceipt(forgedClear) === false);
check('forged clear excluded from type ranking',
  sortRecords([forgedClear], 'fastest_clear').ranking.length === 0
  && sortRecords([forgedClear], 'fastest_clear').excluded === 1);
check('forged clear excluded from ladder',
  rankLadder([forgedClear]).ranking.length === 0 && rankLadder([forgedClear]).excluded === 1);
check('raw fastest entry excluded from type ranking',
  sortRecords([{ type: 'fastest_clear', value: 1, runId: 'forge', atTurn: 1 }],
    'fastest_clear').ranking.length === 0);
check('raw run excluded from ladder',
  rankLadder([{
    runId: 'forge', mode: 'hardcore', status: 'cleared',
    bestDepth: 99, bestSingleHit: 99, clearTurns: 1, turns: 100,
  }]).ranking.length === 0);

// rankLadder: 종합 정렬 기준 + 제외 반례 (영수증 전용)
const ladderReceipts = [
  receiptFor({ runId: 'deep-dead', name: '깊은자', bestDepth: 20, bestSingleHit: 100, turns: 90 }),
  receiptFor({
    runId: 'deep-clear', name: '정복자', status: 'cleared', bestDepth: 20, bestSingleHit: 100, turns: 80,
  }),
  receiptFor({
    runId: 'shallow-clear', name: '얕은자', status: 'cleared', bestDepth: 10, bestSingleHit: 500, turns: 40,
  }),
  receiptFor({ runId: 'deep-hit', name: '한방', bestDepth: 20, bestSingleHit: 300, turns: 70 }),
];
const ladderSnapshot = clone(ladderReceipts);
const ladder = rankLadder(ladderReceipts);
check('ladder order depth>hit>clear',
  ladder.ranking.map((e) => e.runId).join(',') === 'deep-hit,deep-clear,deep-dead,shallow-clear');
check('ladder input unchanged', JSON.stringify(ladderReceipts) === JSON.stringify(ladderSnapshot));
check('ladder limit', rankLadder(ladderReceipts, { limit: 1 }).ranking[0].runId === 'deep-hit');
check('ladder carries epithet from receipt',
  ladder.ranking.every((e) => DEATH_EPITHETS.includes(e.epithet)
    || CLEAR_EPITHETS.includes(e.epithet)));

const ladderTie = rankLadder([
  receiptFor({ runId: 't2', bestDepth: 10, bestSingleHit: 50, turns: 60 }),
  receiptFor({ runId: 't1', bestDepth: 10, bestSingleHit: 50, turns: 30 }),
  receiptFor({ runId: 't3', bestDepth: 5, bestSingleHit: 50, turns: 10 }),
]);
check('ladder tie same rank earlier first',
  ladderTie.ranking.map((e) => e.runId).join(',') === 't1,t2,t3'
  && ladderTie.ranking.map((e) => e.rank).join(',') === '1,1,3');

const ladderMessy = rankLadder([
  { runId: 'alive', mode: 'hardcore', status: 'alive', bestDepth: 30, bestSingleHit: 10, clearTurns: null },
  { runId: 'normal', mode: 'normal', status: 'dead', bestDepth: 30, bestSingleHit: 10, clearTurns: null },
  { runId: 'nan', mode: 'hardcore', status: 'dead', bestDepth: NaN, bestSingleHit: 10, clearTurns: null },
  { runId: 'neg', mode: 'hardcore', status: 'dead', bestDepth: 3, bestSingleHit: -1, clearTurns: null },
  { mode: 'hardcore', status: 'dead', bestDepth: 3, bestSingleHit: 1, clearTurns: null },
  { runId: 'fake-clear', mode: 'hardcore', status: 'cleared', bestDepth: 3, bestSingleHit: 1, clearTurns: null },
  receiptFor({ runId: 'ok', bestDepth: 3, bestSingleHit: 1, turns: 9 }),
]);
check('ladder excludes raw/alive/normal/invalid', ladderMessy.ranking.length === 1
  && ladderMessy.ranking[0].runId === 'ok' && ladderMessy.excluded === 6);
check('ladder includeAlive cannot resurrect raw alive run',
  rankLadder([{
    runId: 'alive', mode: 'hardcore', status: 'alive', bestDepth: 30, bestSingleHit: 10, clearTurns: null,
  }], { includeAlive: true }).ranking.length === 0);
check('ladder empty', rankLadder([]).ranking.length === 0 && rankLadder(null).ranking.length === 0);
const ladderDup = rankLadder([
  receiptFor({ runId: 'dup', bestDepth: 5, bestSingleHit: 10, turns: 10 }),
  receiptFor({ runId: 'dup', bestDepth: 9, bestSingleHit: 10, turns: 20 }),
]);
check('ladder duplicate runId first receipt wins', ladderDup.ranking.length === 1
  && ladderDup.ranking[0].bestDepth === 5 && ladderDup.excluded === 1);
check('judge cleared with deathCause tampered',
  judgeHardcore({ ...cleared, deathCause: 'azgoras' }).reason === 'invalid_state');
check('judge dead with clearTurns tampered',
  judgeHardcore({ ...dead, clearTurns: 10 }).reason === 'invalid_state');
check('judge alive with finishedAtTurn tampered',
  judgeHardcore({ ...s, finishedAtTurn: 3 }).reason === 'invalid_state');
const resubmit = updateBestRecord(records,
  receiptFor({ runId: 'run-3', bestDepth: 15, turns: 99 }), 'abyss_depth');
check('record resubmit idempotent', resubmit.updated === false
  && resubmit.records.abyss_depth.runId === 'run-3');

// 통합 흐름: 확정 영수증 -> 명예의 전당 갱신 -> 유형별/종합 랭킹 (영수증 전용 경로)
let hall = {};
hall = updateHallFromReceipt(hall, deadFinalFn.receipt).records;
hall = updateHallFromReceipt(hall, clearFinal.receipt).records;
check('integration hall records', hall.abyss_depth.value === 20
  && hall.single_hit.value === 287.20896 && hall.fastest_clear.value === 120);
const hallRanking = sortRecords([deadFinalFn.receipt, clearFinal.receipt], 'abyss_depth');
check('integration ranking', hallRanking.ranking[0].runId === 'run-clear'
  && hallRanking.ranking[1].runId === 'run-1');
const hallLadder = rankLadder([deadFinalFn.receipt, clearFinal.receipt]);
check('integration ladder from receipts only',
  hallLadder.ranking.length === 2 && hallLadder.ranking[0].runId === 'run-clear'
  && hallLadder.excluded === 0);
// 재확정 영수증으로 다시 제출해도 칭호·기록·순위가 바뀌지 않는다
const hallAgain = updateHallFromReceipt(hall, retry.receipt);
check('integration refinalized receipt resubmit idempotent',
  hallAgain.ok === true && JSON.stringify(hallAgain.records) === JSON.stringify(hall));

console.log(`rpg_hardcore_ladder_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
