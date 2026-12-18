// hardcore_ladder.js 단위 테스트 (MUSE, 블록30) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_hardcore_ladder_test.js
import { readFileSync } from 'node:fs';
import {
  RECORD_TYPES, DEATH_EPITHETS, CLEAR_EPITHETS, getRecordType, listRecordTypes,
  isValidRecordValue, createHardcoreRun, judgeHardcore, canProgress,
  applyHardcoreEvent, finalizeRun, updateBestRecord, sortRecords, rankLadder,
  validateHardcoreData,
} from '../src/rpg/hardcore_ladder.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 데이터 무결성 / 규칙
check('data valid', validateHardcoreData().length === 0);
check('record types 3', RECORD_TYPES.length === 3 && listRecordTypes().length === 3);
check('directions', getRecordType('abyss_depth').direction === 'higher'
  && getRecordType('single_hit').direction === 'higher'
  && getRecordType('fastest_clear').direction === 'lower');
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
]) {
  const res = applyHardcoreEvent(dead, ev);
  check(`blocked ${name}`, res.ok === false && res.reason === 'hardcore_dead' && res.state === dead);
}
const revive = applyHardcoreEvent(dead, { type: 'revive' });
check('revive after death blocked', revive.ok === false
  && revive.reason === 'hardcore_no_revive' && revive.state === dead);
check('death cause default', applyHardcoreEvent(s, { type: 'death' }).state.deathCause === 'unknown');

// 클리어 -> 종료 후 진행 차단, 0턴 클리어 거부
let c = createHardcoreRun({ runId: 'run-clear', name: '세라' }).state;
check('clear at turn 0 rejected', applyHardcoreEvent(c, { type: 'clear' }).ok === false);
check('clear negative turns rejected',
  applyHardcoreEvent(c, { type: 'clear', clearTurns: -3 }).ok === false);
check('clear NaN turns rejected',
  applyHardcoreEvent(c, { type: 'clear', clearTurns: NaN }).ok === false);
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
check('clear explicit turns', explicit.state.clearTurns === 42);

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

// updateBestRecord: 갱신/미갱신/동률/반례
let records = {};
let u = updateBestRecord(records, { type: 'abyss_depth', value: 12, runId: 'run-1', name: '카엘라', atTurn: 35 });
check('first record', u.ok === true && u.updated === true && u.reason === 'new_record'
  && u.records.abyss_depth.value === 12);
check('records input unchanged', Object.keys(records).length === 0);
records = u.records;
u = updateBestRecord(records, { type: 'abyss_depth', value: 9, runId: 'run-2', atTurn: 10 });
check('lower not record', u.updated === false && u.reason === 'not_a_record'
  && u.records.abyss_depth.runId === 'run-1');
u = updateBestRecord(records, { type: 'abyss_depth', value: 12, runId: 'run-2', atTurn: 40 });
check('tie later kept earlier', u.updated === false && u.reason === 'tie_kept_earlier'
  && u.records.abyss_depth.runId === 'run-1');
u = updateBestRecord(records, { type: 'abyss_depth', value: 12, runId: 'run-0', atTurn: 20 });
check('tie earlier replaces', u.updated === true && u.reason === 'tie_earlier'
  && u.records.abyss_depth.runId === 'run-0' && u.previous.runId === 'run-1');
records = u.records;
u = updateBestRecord(records, { type: 'abyss_depth', value: 15, runId: 'run-3', atTurn: 99 });
check('higher updates', u.updated === true && u.records.abyss_depth.value === 15);
records = u.records;

// 최단 클리어(lower): 작을수록 갱신
records = updateBestRecord(records,
  { type: 'fastest_clear', value: 120, runId: 'run-clear', atTurn: 120 }).records;
u = updateBestRecord(records, { type: 'fastest_clear', value: 150, runId: 'run-4', atTurn: 150 });
check('slower clear not record', u.updated === false && u.records.fastest_clear.value === 120);
u = updateBestRecord(records, { type: 'fastest_clear', value: 90, runId: 'run-5', atTurn: 90 });
check('faster clear updates', u.updated === true && u.records.fastest_clear.value === 90);
u = updateBestRecord(u.records, { type: 'fastest_clear', value: 90, runId: 'run-6', atTurn: 95 });
check('fastest tie later kept', u.updated === false && u.records.fastest_clear.runId === 'run-5');

// updateBestRecord 반례: 무변경
const recordsSnapshot = clone(records);
for (const [name, cand, reason] of [
  ['unknown type', { type: 'gold', value: 100, runId: 'r' }, 'unknown_record_type'],
  ['negative value', { type: 'abyss_depth', value: -1, runId: 'r' }, 'invalid_record_value'],
  ['NaN value', { type: 'single_hit', value: NaN, runId: 'r' }, 'invalid_record_value'],
  ['zero value', { type: 'abyss_depth', value: 0, runId: 'r' }, 'invalid_record_value'],
  ['missing runId', { type: 'abyss_depth', value: 99 }, 'invalid_run_id'],
  ['null candidate', null, 'unknown_record_type'],
]) {
  const res = updateBestRecord(records, cand);
  check(`update reject ${name}`, res.ok === false && res.reason === reason && res.updated === false);
}
check('records unchanged after rejects', JSON.stringify(records) === JSON.stringify(recordsSnapshot));
check('update null records starts empty',
  updateBestRecord(null, { type: 'single_hit', value: 10, runId: 'r' }).updated === true);
check('update array records rejected',
  updateBestRecord([], { type: 'single_hit', value: 10, runId: 'r' }).reason === 'invalid_records');
const healed = updateBestRecord(
  { abyss_depth: { type: 'abyss_depth', value: -50, runId: 'tampered' } },
  { type: 'abyss_depth', value: 3, runId: 'run-ok', atTurn: 5 },
);
check('tampered existing replaced', healed.updated === true && healed.records.abyss_depth.value === 3);
const noAtTurn = updateBestRecord(
  { abyss_depth: { type: 'abyss_depth', value: 10, runId: 'old' } },
  { type: 'abyss_depth', value: 10, runId: 'new', atTurn: 5 },
);
check('tie with atTurn beats missing atTurn', noAtTurn.updated === true);

// sortRecords: 정렬/동률 순위/중복/무효 제외
const entries = [
  { type: 'abyss_depth', value: 12, runId: 'b-run', name: 'B', atTurn: 40 },
  { type: 'abyss_depth', value: 20, runId: 'a-run', name: 'A', atTurn: 80 },
  { type: 'abyss_depth', value: 12, runId: 'c-run', name: 'C', atTurn: 30 },
  { type: 'abyss_depth', value: 5, runId: 'd-run', name: 'D', atTurn: 10 },
];
const entriesSnapshot = clone(entries);
const sorted = sortRecords(entries, 'abyss_depth');
check('sort higher desc', sorted.ok === true
  && sorted.ranking.map((e) => e.runId).join(',') === 'a-run,c-run,b-run,d-run');
check('tie same rank 1,2,2,4', sorted.ranking.map((e) => e.rank).join(',') === '1,2,2,4');
check('sort input unchanged', JSON.stringify(entries) === JSON.stringify(entriesSnapshot));
check('sort limit', sortRecords(entries, 'abyss_depth', { limit: 2 }).ranking.length === 2);
check('sort limit NaN all', sortRecords(entries, 'abyss_depth', { limit: NaN }).ranking.length === 4);
check('sort limit negative empty', sortRecords(entries, 'abyss_depth', { limit: -1 }).ranking.length === 0);
check('sort unknown type', sortRecords(entries, 'gold').ok === false
  && sortRecords(entries, 'gold').reason === 'unknown_record_type');
check('sort empty', sortRecords([], 'abyss_depth').ranking.length === 0);
check('sort non-array', sortRecords(null, 'abyss_depth').ranking.length === 0);

const fastest = sortRecords([
  { type: 'fastest_clear', value: 120, runId: 'slow', atTurn: 120 },
  { type: 'fastest_clear', value: 90, runId: 'fast-b', atTurn: 200 },
  { type: 'fastest_clear', value: 90, runId: 'fast-a', atTurn: 90 },
], 'fastest_clear');
check('sort lower asc + tie earlier first',
  fastest.ranking.map((e) => e.runId).join(',') === 'fast-a,fast-b,slow'
  && fastest.ranking[0].rank === 1 && fastest.ranking[1].rank === 1
  && fastest.ranking[2].rank === 3);

const messy = sortRecords([
  { type: 'abyss_depth', value: 10, runId: 'dup', atTurn: 50 },
  { type: 'abyss_depth', value: 14, runId: 'dup', atTurn: 60 },
  { type: 'abyss_depth', value: -3, runId: 'neg' },
  { type: 'abyss_depth', value: NaN, runId: 'nan' },
  { type: 'abyss_depth', value: 99 },
  { type: 'single_hit', value: 999, runId: 'other-type' },
  null,
  { type: 'abyss_depth', value: 14, runId: 'aaa', atTurn: 60 },
], 'abyss_depth');
check('sort dedup keeps best per run', messy.ranking.filter((e) => e.runId === 'dup').length === 1
  && messy.ranking.find((e) => e.runId === 'dup').value === 14);
check('sort invalid excluded count', messy.excluded === 5 && messy.ranking.length === 2);
check('sort full tie runId order', messy.ranking[0].runId === 'aaa' && messy.ranking[1].runId === 'dup'
  && messy.ranking[0].rank === 1 && messy.ranking[1].rank === 1);

// rankLadder: 종합 정렬 기준 + 제외 반례
const ladderRuns = [
  { runId: 'deep-dead', name: '깊은자', mode: 'hardcore', status: 'dead', bestDepth: 20, bestSingleHit: 100, clearTurns: null, atTurn: 90 },
  { runId: 'deep-clear', name: '정복자', mode: 'hardcore', status: 'cleared', bestDepth: 20, bestSingleHit: 100, clearTurns: 80, atTurn: 80 },
  { runId: 'shallow-clear', name: '얕은자', mode: 'hardcore', status: 'cleared', bestDepth: 10, bestSingleHit: 500, clearTurns: 40, atTurn: 40 },
  { runId: 'deep-hit', name: '한방', mode: 'hardcore', status: 'dead', bestDepth: 20, bestSingleHit: 300, clearTurns: null, atTurn: 70 },
];
const ladderSnapshot = clone(ladderRuns);
const ladder = rankLadder(ladderRuns);
check('ladder order depth>hit>clear',
  ladder.ranking.map((e) => e.runId).join(',') === 'deep-hit,deep-clear,deep-dead,shallow-clear');
check('ladder input unchanged', JSON.stringify(ladderRuns) === JSON.stringify(ladderSnapshot));
check('ladder limit', rankLadder(ladderRuns, { limit: 1 }).ranking[0].runId === 'deep-hit');

const ladderTie = rankLadder([
  { runId: 't2', mode: 'hardcore', status: 'dead', bestDepth: 10, bestSingleHit: 50, clearTurns: null, atTurn: 60 },
  { runId: 't1', mode: 'hardcore', status: 'dead', bestDepth: 10, bestSingleHit: 50, clearTurns: null, atTurn: 30 },
  { runId: 't3', mode: 'hardcore', status: 'dead', bestDepth: 5, bestSingleHit: 50, clearTurns: null, atTurn: 10 },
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
  { runId: 'ok', mode: 'hardcore', status: 'dead', bestDepth: 3, bestSingleHit: 1, clearTurns: null, atTurn: 9 },
]);
check('ladder excludes alive/normal/invalid', ladderMessy.ranking.length === 1
  && ladderMessy.ranking[0].runId === 'ok' && ladderMessy.excluded === 6);
check('ladder includeAlive', rankLadder(ladderMessy.ranking.length ? [
  { runId: 'alive', mode: 'hardcore', status: 'alive', bestDepth: 30, bestSingleHit: 10, clearTurns: null },
] : [], { includeAlive: true }).ranking.length === 1);
check('ladder empty', rankLadder([]).ranking.length === 0 && rankLadder(null).ranking.length === 0);
const ladderDup = rankLadder([
  { runId: 'dup', mode: 'hardcore', status: 'dead', bestDepth: 5, bestSingleHit: 10, clearTurns: null, atTurn: 10 },
  { runId: 'dup', mode: 'hardcore', status: 'dead', bestDepth: 9, bestSingleHit: 10, clearTurns: null, atTurn: 20 },
]);
check('ladder dedup keeps best per run', ladderDup.ranking.length === 1
  && ladderDup.ranking[0].bestDepth === 9);
check('judge cleared with deathCause tampered',
  judgeHardcore({ ...cleared, deathCause: 'azgoras' }).reason === 'invalid_state');
check('judge dead with clearTurns tampered',
  judgeHardcore({ ...dead, clearTurns: 10 }).reason === 'invalid_state');
check('judge alive with finishedAtTurn tampered',
  judgeHardcore({ ...s, finishedAtTurn: 3 }).reason === 'invalid_state');
const resubmit = updateBestRecord(records,
  { type: 'abyss_depth', value: 15, runId: 'run-3', atTurn: 99 });
check('record resubmit idempotent', resubmit.updated === false
  && resubmit.records.abyss_depth.runId === 'run-3');

// 통합 흐름: 사망 런 확정 -> 기록 갱신 -> 랭킹
let hall = {};
for (const rec of deadFinalFn.records) hall = updateBestRecord(hall, rec).records;
for (const rec of clearFinal.records) hall = updateBestRecord(hall, rec).records;
check('integration hall records', hall.abyss_depth.value === 20
  && hall.single_hit.value === 287.20896 && hall.fastest_clear.value === 120);
const hallRanking = sortRecords(
  [...deadFinalFn.records, ...clearFinal.records], 'abyss_depth',
);
check('integration ranking', hallRanking.ranking[0].runId === 'run-clear'
  && hallRanking.ranking[1].runId === 'run-1');

console.log(`rpg_hardcore_ladder_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
