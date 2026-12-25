// test_endgame_leaderboard_local_v49.js — MMM9 로컬 리더보드 QA
// 실행: node medieval-guild/qa/test_endgame_leaderboard_local_v49.js
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS,
  NUMERIC_HYPOTHESES,
  SUPPORTED_JOBS,
  parseSeasonKey,
  isValidSeasonKey,
  weeksInIsoYear,
  seasonKeyFromKstDate,
  createState,
  validateState,
  planRegisterRecord,
  planArchiveSeason,
  getPlayerRecord,
  listLeaderboard,
  getArchive,
  listArchives,
  compareRecords,
} from '../src/rpg/endgame_leaderboard_local_v49.js';

let passed = 0;
let total = 0;
function check(name, fn) {
  total += 1;
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 정산 장부에 증명이 미리 기록된 상태를 흉내 낸다(이 모듈은 증명을 발급하지 않음).
function proof(n, overrides = {}) {
  return {
    proofId: `proof-${n}`,
    playerId: `player-${n}`,
    seasonKey: '2026-W52',
    floor: 50,
    clearTimeMs: 600000,
    jobId: 'warrior',
    runId: `run-${n}`,
    ...overrides,
  };
}
function stateWithProofs(proofs, seasonKey = '2026-W52') {
  return {
    version: 1,
    currentSeasonKey: seasonKey,
    entries: [],
    proofs,
    receipts: [],
    archive: [],
    nextSeq: 1,
  };
}
function requestFor(p, overrides = {}) {
  return {
    playerId: p.playerId,
    displayName: '소금기사',
    seasonKey: p.seasonKey,
    floor: p.floor,
    clearTimeMs: p.clearTimeMs,
    jobId: p.jobId,
    build: { jobId: p.jobId, level: 80, mainSkillId: 'salt-slash', gearScore: 50000 },
    proofId: p.proofId,
    ...overrides,
  };
}

// --- 시즌 키 ------------------------------------------------------------------
check('iso week season keys valid', () => {
  assert.equal(isValidSeasonKey('2026-W52'), true);
  assert.equal(isValidSeasonKey('2026-W53'), true); // 2026은 53주
  assert.equal(isValidSeasonKey('2020-W53'), true);
  assert.deepEqual(parseSeasonKey('2026-W52'), {
    ok: true, kind: 'iso-week', year: 2026, week: 52, key: '2026-W52',
  });
});
check('nonexistent iso weeks rejected', () => {
  assert.equal(isValidSeasonKey('2021-W53'), false); // 2021은 52주
  assert.equal(isValidSeasonKey('2026-W00'), false);
  assert.equal(isValidSeasonKey('2026-W54'), false);
  assert.equal(isValidSeasonKey('2026-W5'), false);
  assert.equal(isValidSeasonKey('2026-w52'), false);
  assert.equal(isValidSeasonKey('2019-W01'), false);
  assert.equal(weeksInIsoYear(2021), 52);
  assert.equal(weeksInIsoYear(2026), 53);
  assert.equal(weeksInIsoYear(1e250), null);
});
check('numbered season keys', () => {
  assert.equal(isValidSeasonKey('S1'), true);
  assert.equal(isValidSeasonKey('S999'), true);
  assert.equal(isValidSeasonKey('S0'), false);
  assert.equal(isValidSeasonKey('S01'), false);
  assert.equal(isValidSeasonKey('S1000'), false);
  assert.equal(isValidSeasonKey('s1'), false);
});
check('kst date to iso season key boundaries', () => {
  assert.equal(seasonKeyFromKstDate({ year: 2026, month: 12, day: 21 }).seasonKey, '2026-W52');
  assert.equal(seasonKeyFromKstDate({ year: 2027, month: 1, day: 1 }).seasonKey, '2026-W53');
  assert.equal(seasonKeyFromKstDate({ year: 2023, month: 1, day: 1 }).seasonKey, '2022-W52');
  assert.equal(seasonKeyFromKstDate({ year: 2024, month: 2, day: 29 }).seasonKey, '2024-W09');
});
check('nonexistent kst dates rejected', () => {
  assert.equal(seasonKeyFromKstDate({ year: 2023, month: 2, day: 29 }).ok, false);
  assert.equal(seasonKeyFromKstDate({ year: 2026, month: 4, day: 31 }).ok, false);
  assert.equal(seasonKeyFromKstDate({ year: 2026, month: 13, day: 1 }).ok, false);
  assert.equal(seasonKeyFromKstDate({ year: 2026, month: 1 }).ok, false);
});

// --- 등록/순위 ------------------------------------------------------------------
check('register with matching proof and rank', () => {
  const p = proof(1);
  const state = stateWithProofs([p]);
  const before = clone(state);
  const result = planRegisterRecord(state, requestFor(p));
  assert.equal(result.ok, true);
  assert.equal(result.outcome, 'registered');
  assert.equal(result.rank, 1);
  assert.equal(result.receipt.receiptId, 'rcpt-1');
  assert.equal(result.entry.build.mainSkillId, 'salt-slash');
  assert.deepEqual(state, before); // 입력 불변
  assert.equal(Object.isFrozen(result.state), true);
  assert.equal(Object.isFrozen(result.state.entries[0].build), true);
  assert.equal(validateState(result.state).ok, true);
});
check('ranking floor desc, time asc, registration order', () => {
  const proofs = [
    proof(1, { floor: 60, clearTimeMs: 700000 }),
    proof(2, { floor: 70, clearTimeMs: 900000 }),
    proof(3, { floor: 60, clearTimeMs: 650000 }),
    proof(4, { floor: 60, clearTimeMs: 650000 }),
  ];
  let state = stateWithProofs(proofs);
  const names = ['가나다', '라마바', '사아자', '차카타'];
  proofs.forEach((p, i) => {
    const r = planRegisterRecord(state, requestFor(p, { displayName: names[i] }));
    assert.equal(r.ok, true, r.code);
    state = r.state;
  });
  const list = listLeaderboard(state);
  assert.deepEqual(list.rows.map((r) => r.playerId), ['player-2', 'player-3', 'player-4', 'player-1']);
  assert.deepEqual(list.rows.map((r) => r.rank), [1, 2, 3, 4]);
  // 결정론: 반복 호출 동일
  assert.deepEqual(listLeaderboard(state).rows, list.rows);
  assert.equal(getPlayerRecord(state, { playerId: 'player-4' }).rank, 3);
  assert.equal(getPlayerRecord(state, { playerId: 'player-9' }).found, false);
});
check('compareRecords deterministic and rejects getter', () => {
  assert.ok(compareRecords({ floor: 10, clearTimeMs: 100000, seq: 2 }, { floor: 9, clearTimeMs: 50000, seq: 1 }) < 0);
  assert.ok(compareRecords({ floor: 10, clearTimeMs: 100000, seq: 2 }, { floor: 10, clearTimeMs: 100000, seq: 1 }) > 0);
  let calls = 0;
  const evil = { clearTimeMs: 100000, seq: 1 };
  Object.defineProperty(evil, 'floor', { enumerable: true, get() { calls += 1; return 10; } });
  assert.equal(compareRecords(evil, { floor: 9, clearTimeMs: 50000, seq: 1 }), null);
  assert.equal(calls, 0);
});

// --- 위조 거부 ------------------------------------------------------------------
check('forged record without clear proof rejected', () => {
  const state = stateWithProofs([]);
  const p = proof(1, { floor: 100, clearTimeMs: 600000 });
  const r = planRegisterRecord(state, requestFor(p));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'unproven-clear');
});
check('proof mismatch fields rejected', () => {
  const p = proof(1);
  const state = stateWithProofs([p]);
  for (const over of [
    { floor: 51 }, { clearTimeMs: 599000 }, { playerId: 'player-2' },
    { seasonKey: '2026-W51' }, { jobId: 'mage', build: { jobId: 'mage', level: 1, mainSkillId: 'salt-bolt', gearScore: 0 } },
  ]) {
    const r = planRegisterRecord(state, requestFor(p, over));
    assert.equal(r.ok, false, JSON.stringify(over));
  }
});
check('state entry without proof fails validation', () => {
  const p = proof(1);
  const registered = planRegisterRecord(stateWithProofs([p]), requestFor(p)).state;
  const forged = clone(registered);
  forged.proofs = [];
  assert.equal(validateState(forged).ok, false);
  const inflated = clone(registered);
  inflated.entries[0].floor = 100;
  assert.equal(validateState(inflated).ok, false);
});

// --- 직업/수치/이름 ---------------------------------------------------------------
check('jobs: only warrior/mage/rogue/ranger', () => {
  assert.deepEqual([...SUPPORTED_JOBS], ['warrior', 'mage', 'rogue', 'ranger']);
  for (const jobId of ['archer', 'paladin']) {
    const p = proof(1, { jobId });
    const state = stateWithProofs([p]);
    assert.equal(validateState(state).ok, false); // 증명 자체도 거부
    const r = planRegisterRecord(stateWithProofs([proof(1)]), requestFor(proof(1), {
      jobId, build: { jobId, level: 1, mainSkillId: 'salt-shot', gearScore: 0 },
    }));
    assert.equal(r.code, 'unsupported-job');
  }
  for (const jobId of SUPPORTED_JOBS) {
    const p = proof(1, { jobId });
    const r = planRegisterRecord(stateWithProofs([p]), requestFor(p));
    assert.equal(r.ok, true, jobId);
  }
});
check('floor and clear time bounds', () => {
  const p = proof(1);
  const state = stateWithProofs([p]);
  for (const floor of [0, 101, 1.5, '50', 1e250, Number.MAX_VALUE, NaN]) {
    assert.equal(planRegisterRecord(state, requestFor(p, { floor })).ok, false, String(floor));
  }
  // 층당 최소 5초 가설: 50층은 250000ms 미만 거부, 24시간 초과 거부
  const fast = proof(2, { clearTimeMs: 249999 });
  assert.equal(planRegisterRecord(stateWithProofs([fast]), requestFor(fast)).ok, false); // 증명 자체가 비현실적
  assert.equal(planRegisterRecord(state, requestFor(p, { clearTimeMs: 249999 })).code, 'invalid-clear-time');
  const slow = proof(3, { clearTimeMs: 86400001 });
  assert.equal(planRegisterRecord(stateWithProofs([slow]), requestFor(slow)).ok, false);
  const edge = proof(4, { floor: 100, clearTimeMs: 500000 });
  assert.equal(planRegisterRecord(stateWithProofs([edge]), requestFor(edge)).ok, true);
});
check('display name rejects numeric and english', () => {
  const p = proof(1);
  const state = stateWithProofs([p]);
  for (const displayName of ['1234', 'hero', '소금123', '소금 hero', '소', '가'.repeat(13), '', 123]) {
    assert.equal(planRegisterRecord(state, requestFor(p, { displayName })).code, 'invalid-display-name', String(displayName));
  }
  assert.equal(planRegisterRecord(state, requestFor(p, { displayName: '잿빛길드장' })).ok, true);
});
check('build snapshot validation', () => {
  const p = proof(1);
  const state = stateWithProofs([p]);
  const badBuilds = [
    { jobId: 'mage', level: 80, mainSkillId: 'salt-bolt', gearScore: 1 },
    { jobId: 'warrior', level: 0, mainSkillId: 'salt-slash', gearScore: 1 },
    { jobId: 'warrior', level: 101, mainSkillId: 'salt-slash', gearScore: 1 },
    { jobId: 'warrior', level: 80, mainSkillId: 'Salt Slash', gearScore: 1 },
    { jobId: 'warrior', level: 80, mainSkillId: 'salt-slash', gearScore: -1 },
    { jobId: 'warrior', level: 80, mainSkillId: 'salt-slash' },
    { jobId: 'warrior', level: 80, mainSkillId: 'salt-slash', gearScore: 1, extra: 1 },
  ];
  for (const build of badBuilds) {
    assert.equal(planRegisterRecord(state, requestFor(p, { build })).ok, false);
  }
});

// --- 경신/동점/멱등 ---------------------------------------------------------------
check('record break replaces, tie and worse keep', () => {
  const base = proof(1, { floor: 50, clearTimeMs: 600000 });
  const better = proof(2, { playerId: 'player-1', floor: 50, clearTimeMs: 590000 });
  const tied = proof(3, { playerId: 'player-1', floor: 50, clearTimeMs: 590000 });
  const worse = proof(4, { playerId: 'player-1', floor: 49, clearTimeMs: 500000 });
  let state = stateWithProofs([base, better, tied, worse]);
  state = planRegisterRecord(state, requestFor(base)).state;
  const entryId = state.entries[0].entryId;

  const broken = planRegisterRecord(state, requestFor(better));
  assert.equal(broken.outcome, 'record-broken');
  assert.equal(broken.entry.entryId, entryId); // 엔트리 ID 유지
  assert.equal(broken.state.entries.length, 1);
  assert.equal(broken.state.receipts.length, 2);
  state = broken.state;

  const tie = planRegisterRecord(state, requestFor(tied));
  assert.equal(tie.outcome, 'tie-kept');
  assert.equal(tie.changed, false);
  assert.deepEqual(clone(tie.state), clone(state));

  const low = planRegisterRecord(state, requestFor(worse));
  assert.equal(low.outcome, 'not-better');
  assert.equal(low.changed, false);
  assert.equal(validateState(state).ok, true);
});
check('duplicate registration idempotent receipt', () => {
  const p = proof(1);
  const first = planRegisterRecord(stateWithProofs([p]), requestFor(p));
  const again = planRegisterRecord(first.state, requestFor(p));
  assert.equal(again.outcome, 'duplicate');
  assert.equal(again.changed, false);
  assert.equal(again.receipt.receiptId, first.receipt.receiptId);
  assert.deepEqual(clone(again.state), clone(first.state));
  // 같은 증명, 다른 내용이면 충돌
  const conflict = planRegisterRecord(first.state, requestFor(p, { displayName: '다른이름' }));
  assert.equal(conflict.code, 'duplicate-payload-mismatch');
});
check('external receiptId/entryId rejected', () => {
  const p = proof(1);
  const state = stateWithProofs([p]);
  for (const extra of [{ receiptId: 'rcpt-99' }, { entryId: 'entry-99' }, { seq: 99 }, { rank: 1 }]) {
    const r = planRegisterRecord(state, { ...requestFor(p), ...extra });
    assert.equal(r.code, 'external-id-forbidden', JSON.stringify(extra));
  }
});

// --- 아카이브 -------------------------------------------------------------------
check('season archive and next season registration', () => {
  const p1 = proof(1, { floor: 60, clearTimeMs: 700000 });
  const p2 = proof(2, { floor: 70, clearTimeMs: 900000 });
  const nextProof = proof(3, { seasonKey: '2026-W53', floor: 10, clearTimeMs: 100000 });
  const lateProof = proof(4, { floor: 55, clearTimeMs: 600000 });
  let state = stateWithProofs([p1, p2, nextProof, lateProof]);
  state = planRegisterRecord(state, requestFor(p1)).state;
  state = planRegisterRecord(state, requestFor(p2, { displayName: '라마바' })).state;

  const archived = planArchiveSeason(state, { seasonKey: '2026-W52', nextSeasonKey: '2026-W53' });
  assert.equal(archived.ok, true, archived.code);
  state = archived.state;
  assert.equal(state.currentSeasonKey, '2026-W53');
  assert.equal(state.entries.length, 0);
  assert.equal(validateState(state).ok, true);

  const old = listLeaderboard(state, { seasonKey: '2026-W52' });
  assert.deepEqual(old.rows.map((r) => r.playerId), ['player-2', 'player-1']);
  assert.equal(getArchive(state, { seasonKey: '2026-W52' }).total, 2);
  assert.equal(listArchives(state).seasons[0].champion.playerId, 'player-2');
  assert.equal(getPlayerRecord(state, { playerId: 'player-1', seasonKey: '2026-W52' }).rank, 2);

  // 아카이브된 시즌 신규 등록 거부, 새 시즌 등록 허용.
  // 이미 등록된 기록의 재시도는 아카이브 뒤에도 멱등 영수증을 돌려준다.
  assert.equal(planRegisterRecord(state, requestFor(lateProof)).code, 'season-not-open');
  const retry = planRegisterRecord(state, requestFor(p1));
  assert.equal(retry.outcome, 'duplicate');
  assert.equal(retry.changed, false);
  assert.equal(planRegisterRecord(state, requestFor(nextProof)).ok, true);
});
check('archive rejects reuse and backwards seasons', () => {
  const state = createState({ seasonKey: 'S5' }).state;
  assert.equal(planArchiveSeason(state, { seasonKey: 'S5', nextSeasonKey: 'S5' }).ok, false);
  assert.equal(planArchiveSeason(state, { seasonKey: 'S5', nextSeasonKey: 'S4' }).ok, false);
  assert.equal(planArchiveSeason(state, { seasonKey: 'S4', nextSeasonKey: 'S6' }).code, 'season-not-open');
  const moved = planArchiveSeason(state, { seasonKey: 'S5', nextSeasonKey: 'S6' }).state;
  assert.equal(planArchiveSeason(moved, { seasonKey: 'S6', nextSeasonKey: 'S5' }).code, 'season-already-archived');
  assert.equal(listLeaderboard(moved, { seasonKey: 'S9' }).code, 'season-not-found');
});

// --- 장부 상한/안전정수 -----------------------------------------------------------
check('ledger cap 1000 precheck', () => {
  const filler = [];
  for (let i = 1; i <= 998; i += 1) filler.push(proof(i, { playerId: `filler-${i}` }));
  const target = proof(9999, { playerId: 'target-1' });
  // 998 증명 + 등록(엔트리+영수증 2) = 1000 허용, 단 target 증명 포함 999면 거부
  const okState = stateWithProofs([...filler.slice(0, 997), target]);
  assert.equal(validateState(okState).ledgerRecords, 998);
  const ok = planRegisterRecord(okState, requestFor(target));
  assert.equal(ok.ok, true, ok.code);
  assert.equal(validateState(ok.state).ledgerRecords, 1000);

  const fullState = stateWithProofs([...filler, target]);
  assert.equal(validateState(fullState).ledgerRecords, 999);
  assert.equal(planRegisterRecord(fullState, requestFor(target)).code, 'ledger-full');

  const overState = stateWithProofs([...filler, target, proof(10000, { playerId: 'extra-1' })]);
  assert.equal(validateState(overState).ok, true); // 정확히 1000
  overState.proofs.push(proof(10001, { playerId: 'extra-2' }));
  assert.equal(validateState(overState).code, 'ledger-overflow');
});
check('safe integer seq precheck', () => {
  const p = proof(1);
  const huge = stateWithProofs([p]);
  huge.nextSeq = 1e250;
  assert.equal(validateState(huge).ok, false);
  const maxed = stateWithProofs([p]);
  maxed.nextSeq = Number.MAX_SAFE_INTEGER;
  assert.equal(validateState(maxed).ok, false);
  const edge = stateWithProofs([p]);
  edge.nextSeq = Number.MAX_SAFE_INTEGER - 1;
  assert.equal(validateState(edge).ok, true);
  assert.equal(planRegisterRecord(edge, requestFor(p)).code, 'seq-exhausted');
});

// --- 오염 fail-closed -------------------------------------------------------------
check('getter not executed, enumerable and non-enumerable', () => {
  const p = proof(1);
  let calls = 0;
  const evilRequest = requestFor(p);
  delete evilRequest.floor;
  Object.defineProperty(evilRequest, 'floor', { enumerable: true, get() { calls += 1; return 50; } });
  assert.equal(planRegisterRecord(stateWithProofs([p]), evilRequest).ok, false);
  assert.equal(calls, 0);

  const hidden = requestFor(p);
  Object.defineProperty(hidden, 'receiptId', { enumerable: false, get() { calls += 1; return 'rcpt-1'; } });
  assert.equal(planRegisterRecord(stateWithProofs([p]), hidden).ok, false);
  assert.equal(calls, 0);

  const evilState = stateWithProofs([p]);
  Object.defineProperty(evilState, 'nextSeq', { enumerable: false, get() { calls += 1; return 1; } });
  assert.equal(validateState(evilState).ok, false);
  assert.equal(calls, 0);

  const evilBuild = requestFor(p);
  evilBuild.build = { jobId: 'warrior', level: 80, mainSkillId: 'salt-slash' };
  Object.defineProperty(evilBuild.build, 'gearScore', { enumerable: true, get() { calls += 1; return 1; } });
  assert.equal(planRegisterRecord(stateWithProofs([p]), evilBuild).ok, false);
  assert.equal(calls, 0);
});
check('sparse arrays and extra array props rejected', () => {
  const p = proof(1);
  const sparse = stateWithProofs([p]);
  sparse.proofs = new Array(2);
  sparse.proofs[1] = p;
  assert.equal(validateState(sparse).ok, false);
  const extra = stateWithProofs([p]);
  extra.proofs.extra = 1;
  assert.equal(validateState(extra).ok, false);
  const getterElem = stateWithProofs([]);
  let calls = 0;
  Object.defineProperty(getterElem.proofs, '0', { enumerable: true, get() { calls += 1; return p; } });
  getterElem.proofs.length = 1;
  assert.equal(validateState(getterElem).ok, false);
  assert.equal(calls, 0);
});
check('constructor and __proto__ keys rejected', () => {
  const p = proof(1);
  const withCtor = JSON.parse(JSON.stringify(requestFor(p)));
  withCtor.constructor = { prototype: {} };
  assert.equal(planRegisterRecord(stateWithProofs([p]), withCtor).ok, false);
  const withProto = JSON.parse(`{"__proto__":{"polluted":true},${JSON.stringify(requestFor(p)).slice(1)}`);
  assert.equal(planRegisterRecord(stateWithProofs([p]), withProto).ok, false);
  assert.equal({}.polluted, undefined);
  const stateProto = JSON.parse(`{"__proto__":{},${JSON.stringify(stateWithProofs([p])).slice(1)}`);
  assert.equal(validateState(stateProto).ok, false);
  const symbolKey = requestFor(p);
  symbolKey[Symbol('x')] = 1;
  assert.equal(planRegisterRecord(stateWithProofs([p]), symbolKey).ok, false);
});
check('duplicate and missing fields rejected', () => {
  const p = proof(1);
  const dupProof = stateWithProofs([p, { ...p, runId: 'run-other' }]);
  assert.equal(validateState(dupProof).code, 'duplicate-proof');
  const dupRun = stateWithProofs([p, proof(2, { runId: 'run-1' })]);
  assert.equal(validateState(dupRun).code, 'duplicate-proof');
  const missing = requestFor(p);
  delete missing.build;
  assert.equal(planRegisterRecord(stateWithProofs([p]), missing).ok, false);
  const extraField = { ...requestFor(p), note: 'x' };
  assert.equal(planRegisterRecord(stateWithProofs([p]), extraField).ok, false);
  const registered = planRegisterRecord(stateWithProofs([p, proof(2)]), requestFor(p)).state;
  const dupPlayer = clone(registered);
  dupPlayer.entries.push({ ...clone(registered.entries[0]), entryId: 'entry-9', proofId: 'proof-2', seq: 9 });
  assert.equal(validateState(dupPlayer).ok, false);
});
check('huge numbers rejected everywhere', () => {
  const p = proof(1);
  for (const bad of [1e250, Number.MAX_VALUE, Infinity, -0]) {
    assert.equal(planRegisterRecord(stateWithProofs([p]), requestFor(p, { clearTimeMs: bad })).ok, false);
    const s = stateWithProofs([proof(1, { floor: bad })]);
    assert.equal(validateState(s).ok, false);
  }
});

// --- get/list 경계 ------------------------------------------------------------------
check('list limit bounds', () => {
  const state = createState({ seasonKey: 'S1' }).state;
  assert.equal(listLeaderboard(state, { limit: 0 }).ok, false);
  assert.equal(listLeaderboard(state, { limit: 101 }).ok, false);
  assert.equal(listLeaderboard(state, { limit: 1.5 }).ok, false);
  assert.equal(listLeaderboard(state, { limit: 100 }).ok, true);
  assert.equal(listLeaderboard(state, { seasonKey: 'bogus' }).ok, false);
  assert.equal(createState({ seasonKey: '2021-W53' }).ok, false);
});
check('forged entryId origin rejected', () => {
  const p = proof(1);
  const registered = planRegisterRecord(stateWithProofs([p]), requestFor(p)).state;
  const forged = clone(registered);
  forged.entries[0].entryId = 'entry-7';
  forged.receipts[0].entryId = 'entry-7';
  assert.equal(validateState(forged).code, 'entry-origin-mismatch');
});
check('verification levels and hypotheses exported', () => {
  assert.equal(VERIFICATION_LEVELS.integration, 'not-verified');
  assert.equal(VERIFICATION_LEVELS.device, 'not-verified');
  assert.equal(NUMERIC_HYPOTHESES.maxFloor, 100);
  assert.equal(NUMERIC_HYPOTHESES.maxLedgerRecords, 1000);
});

console.log(`endgame_leaderboard_local_v49 QA: ${passed}/${total} PASS`);
if (passed !== total) process.exit(1);
