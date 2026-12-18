// expedition_offline.js 단위 테스트 (MUSE, 블록 17) — node 실행 전용.
// 실행: node medieval-guild/qa/rpg_expedition_offline_test.js
import {
  EXPEDITION_SITES, rngValue, normalizeSite, getSite, listSites,
  mercenaryIdOf, mercenaryBusyReason, createExpeditionState,
  activeExpeditions, findExpedition, isMercenaryAvailable, clampDuration,
  dispatchExpedition, elapsedTurns, claimableInterval, expeditionProgress,
  isExpeditionComplete, computeReward, claimKeyOf, settleExpedition,
  recallExpedition, validateExpeditionData,
} from '../src/rpg/expedition_offline.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}

// 데이터/파견지
check('data valid', validateExpeditionData().length === 0);
check('sites 3', EXPEDITION_SITES.length === 3 && listSites().length === 3);
check('site ko aliases', normalizeSite('광산') === 'mine'
  && normalizeSite('정찰') === 'scout' && normalizeSite('유적') === 'ruins'
  && getSite('mine').name === '광산' && getSite('ruins').resource === 'artifact');
check('site unknown null', getSite('바다') === null && normalizeSite(null) === null
  && normalizeSite(3) === null);

// 용병 식별/상태
check('mercenary id forms', mercenaryIdOf('m1') === 'm1'
  && mercenaryIdOf({ uid: 'm2' }) === 'm2' && mercenaryIdOf({ id: 7 }) === '7'
  && mercenaryIdOf({}) === null && mercenaryIdOf('') === null);
check('idle statuses ok', mercenaryBusyReason({ status: 'idle' }) === null
  && mercenaryBusyReason({ status: '대기' }) === null
  && mercenaryBusyReason({}) === null && mercenaryBusyReason('m1') === null);
check('busy statuses', mercenaryBusyReason({ status: '출전중' }) === 'mercenary_deployed'
  && mercenaryBusyReason({ inParty: true }) === 'mercenary_deployed'
  && mercenaryBusyReason({ status: '파견중' }) === 'already_dispatched'
  && mercenaryBusyReason({ injured: true }) === 'mercenary_injured'
  && mercenaryBusyReason({ status: '???' }) === 'mercenary_unavailable');

// 기간 클램프 (음수/역전/초과/소수)
check('duration clamp', clampDuration('mine', -5) === 1
  && clampDuration('mine', 0) === 1 && clampDuration('mine', 999) === 24
  && clampDuration('mine', 3.9) === 3 && clampDuration('mine', NaN) === 1
  && clampDuration('mine', undefined) === 1);

// 파견 성공 + 결정적 id + 입력 무변경
const s0 = createExpeditionState();
const d1 = dispatchExpedition(s0, {
  mercenary: { id: 'm1', status: '대기', power: 0 },
  site: '광산', currentTurn: 10, durationTurns: 10,
});
check('dispatch ok', d1.ok && d1.expedition.id === 'm1:mine:10'
  && d1.expedition.endTurn === 20 && d1.expedition.claimedThroughTurn === 10
  && d1.expedition.status === 'active');
check('dispatch input unchanged', s0.expeditions.length === 0
  && d1.state !== s0 && activeExpeditions(d1.state).length === 1);
check('find expedition', findExpedition(d1.state, 'm1:mine:10').mercenaryId === 'm1'
  && findExpedition(d1.state, 'nope') === null);

// 출전 중/파견 중 중복 파견 차단 (닷 ACK)
const dup = dispatchExpedition(d1.state, {
  mercenary: 'm1', site: 'scout', currentTurn: 11, durationTurns: 4,
});
check('already dispatched blocked', !dup.ok && dup.reason === 'already_dispatched'
  && dup.state === d1.state);
check('deployed status blocked', dispatchExpedition(s0, {
  mercenary: { id: 'm2', status: '출전중' }, site: 'mine', currentTurn: 0,
}).reason === 'mercenary_deployed');
check('inParty blocked', dispatchExpedition(s0, {
  mercenary: { id: 'm2', inParty: true }, site: 'mine', currentTurn: 0,
}).reason === 'mercenary_deployed');
check('deployedIds blocked', dispatchExpedition(s0, {
  mercenary: 'm2', site: 'mine', currentTurn: 0, deployedIds: ['m2'],
}).reason === 'mercenary_deployed');
check('injured blocked', dispatchExpedition(s0, {
  mercenary: { id: 'm2', status: '부상' }, site: 'mine', currentTurn: 0,
}).reason === 'mercenary_injured');
check('unknown site blocked', dispatchExpedition(s0, {
  mercenary: 'm2', site: '바다', currentTurn: 0,
}).reason === 'unknown_site');
check('invalid mercenary blocked', dispatchExpedition(s0, {
  mercenary: {}, site: 'mine', currentTurn: 0,
}).reason === 'invalid_mercenary');
const dupId = dispatchExpedition(d1.state, {
  mercenary: 'm9', site: 'scout', currentTurn: 10,
  expeditionId: 'm1:mine:10',
});
check('duplicate expedition id blocked', !dupId.ok
  && dupId.reason === 'duplicate_expedition');
check('availability', isMercenaryAvailable(d1.state, 'm2')
  && !isMercenaryAvailable(d1.state, 'm1')
  && !isMercenaryAvailable(s0, { id: 'm3', status: '전투중' })
  && !isMercenaryAvailable(s0, 'm3', { deployedIds: ['m3'] }));

// 음수 턴/기간 파견 클램프
const neg = dispatchExpedition(s0, {
  mercenary: 'm4', site: 'ruins', currentTurn: -7, durationTurns: -3,
});
check('negative turn/duration clamped', neg.ok
  && neg.expedition.startTurn === 0 && neg.expedition.durationTurns === 1
  && neg.expedition.endTurn === 1);

// 경과: 턴 기준 우선 (닷 ACK) — 벽시계가 아무리 커도 턴이 기준
const exp = d1.expedition;
check('elapsed by turn', elapsedTurns(exp, { currentTurn: 14 }) === 4
  && elapsedTurns(exp, { currentTurn: 14.9 }) === 4);
check('turn priority over wall clock', elapsedTurns(
  { ...exp, startMs: 0 },
  { currentTurn: 10, nowMs: 999 * 3600000 }) === 0);
check('elapsed reversed turn clamped', elapsedTurns(exp, { currentTurn: 3 }) === 0
  && elapsedTurns(exp, { currentTurn: -100 }) === 0);
check('elapsed capped at duration', elapsedTurns(exp, { currentTurn: 999 }) === 10);
check('elapsed wall clock fallback', elapsedTurns(
  { ...exp, startMs: 0 }, { nowMs: 3 * 3600000 }) === 3);
check('elapsed wall clock reversed clamped', elapsedTurns(
  { ...exp, startMs: 5000 }, { nowMs: 1000 }) === 0);
check('elapsed wall clock capped', elapsedTurns(
  { ...exp, startMs: 0 }, { nowMs: 999 * 3600000 }) === 10);
check('elapsed no basis zero', elapsedTurns(exp, {}) === 0
  && elapsedTurns(null, { currentTurn: 5 }) === 0
  && elapsedTurns({ ...exp, startMs: 0 }, { nowMs: 3600000, msPerTurn: -1 }) === 0);
check('progress clamp', expeditionProgress(exp, { currentTurn: 15 }) === 0.5
  && expeditionProgress(exp, { currentTurn: 999 }) === 1
  && expeditionProgress(exp, { currentTurn: 0 }) === 0);
check('complete check', !isExpeditionComplete(exp, { currentTurn: 19 })
  && isExpeditionComplete(exp, { currentTurn: 20 }));
check('claimable interval', (() => {
  const iv = claimableInterval(exp, { currentTurn: 14 });
  return iv.fromTurn === 10 && iv.toTurn === 14 && iv.turns === 4;
})());
check('claimable reversed empty', claimableInterval(exp, { currentTurn: 5 }).turns === 0);

// 보상 계산 + 음수 클램프 + RNG 양쪽
check('reward mine', (() => {
  const r = computeReward('mine', 4);
  return r.silver === 32 && r.resource === 'ore' && r.resourceAmount === 8
    && !r.bonus && r.turns === 4;
})());
check('reward power scaling', computeReward('mine', 4, { power: 50 }).silver === 52);
check('reward negative turns zero', computeReward('mine', -3).silver === 0
  && computeReward('mine', NaN).silver === 0);
check('reward negative rates clamped', computeReward('mine', 4, {
  rates: { silverPerTurn: -10, resourcePerTurn: -2 },
}).silver === 0);
check('reward unknown site zero', computeReward('바다', 4).silver === 0);
check('reward fn rng bonus', computeReward('mine', 4, { rng: () => 0.1 }).silver === 57);
check('reward obj rng bonus', computeReward('mine', 4, { rng: { next: () => 0.1 } }).silver === 57);
check('reward rng boundary no bonus', computeReward('mine', 4, { rng: () => 0.2 }).silver === 32
  && computeReward('mine', 4, { rng: () => 0.99 }).bonus === false);
check('reward bad rng ignored', computeReward('mine', 4, { rng: () => NaN }).silver === 32
  && computeReward('mine', 4, { rng: {} }).silver === 32);
check('rngValue both forms', rngValue(() => 0.5) === 0.5
  && rngValue({ next: () => 0.5 }) === 0.5 && rngValue(null) === null
  && rngValue(() => 2) === 0.999999 && rngValue(() => -1) === 0);
let rngCalls = 0;
computeReward('mine', 0, { rng: () => { rngCalls += 1; return 0; } });
computeReward('mine', -2, { rng: { next: () => { rngCalls += 1; return 0; } } });
check('zero reward does not consume rng', rngCalls === 0);

// 정산: 부분 → 나머지 → 완료, 같은 구간 재수령 차단 (닷 ACK)
const snapshot = JSON.stringify(d1.state);
const settle1 = settleExpedition(d1.state, 'm1:mine:10', { currentTurn: 14 });
check('settle partial', settle1.ok && settle1.rewards.silver === 32
  && settle1.interval.fromTurn === 10 && settle1.interval.toTurn === 14
  && settle1.claimKey === claimKeyOf('m1:mine:10', 10, 14)
  && settle1.expedition.claimedThroughTurn === 14
  && settle1.expedition.status === 'active');
check('settle input unchanged', JSON.stringify(d1.state) === snapshot);
const again = settleExpedition(settle1.state, 'm1:mine:10', { currentTurn: 14 });
check('same interval re-claim blocked', !again.ok
  && again.reason === 'nothing_to_claim' && again.rewards.silver === 0
  && again.state === settle1.state);
const reversed = settleExpedition(settle1.state, 'm1:mine:10', { currentTurn: 11 });
check('reversed turn settle blocked', !reversed.ok && reversed.rewards.silver === 0);
const settle2 = settleExpedition(settle1.state, 'm1:mine:10', { currentTurn: 999 });
check('settle remainder capped + completed', settle2.ok
  && settle2.interval.fromTurn === 14 && settle2.interval.toTurn === 20
  && settle2.rewards.silver === 48
  && settle2.expedition.status === 'completed');
const afterDone = settleExpedition(settle2.state, 'm1:mine:10', { currentTurn: 999 });
check('settle after completed blocked', !afterDone.ok
  && afterDone.reason === 'already_settled' && afterDone.rewards.silver === 0);
check('total paid equals duration reward',
  settle1.rewards.silver + settle2.rewards.silver === computeReward('mine', 10).silver);
check('mercenary freed after completion',
  isMercenaryAvailable(settle2.state, 'm1')
  && dispatchExpedition(settle2.state, {
    mercenary: 'm1', site: 'scout', currentTurn: 20, durationTurns: 2,
  }).ok);

// claimedThroughTurn 이 되감겨도 claimKey 로 같은 구간 재수령 차단
const rewound = {
  expeditions: settle1.state.expeditions.map((e) => ({
    ...e, claimedThroughTurn: 10, status: 'active',
  })),
  settledClaimKeys: [...settle1.state.settledClaimKeys],
};
const dupClaim = settleExpedition(rewound, 'm1:mine:10', { currentTurn: 14 });
check('rewound duplicate claim blocked', !dupClaim.ok
  && dupClaim.reason === 'duplicate_claim' && dupClaim.rewards.silver === 0);

// 미경과 정산은 난수 미소비 + 보상 0
let settleRngCalls = 0;
const early = settleExpedition(d1.state, 'm1:mine:10', {
  currentTurn: 10, rng: () => { settleRngCalls += 1; return 0; },
});
check('nothing to claim no rng', !early.ok && early.rewards.silver === 0
  && settleRngCalls === 0 && early.state === d1.state);
check('settle unknown expedition', settleExpedition(d1.state, 'nope', {
  currentTurn: 99,
}).reason === 'expedition_not_found');
check('settle wall clock fallback', settleExpedition(
  dispatchExpedition(s0, {
    mercenary: 'm5', site: 'scout', currentTurn: 0,
    durationTurns: 10, startMs: 0,
  }).state, 'm5:scout:0', { nowMs: 2 * 3600000 },
).rewards.silver === 10);
check('settle turn priority blocks clock cheat', (() => {
  const st = dispatchExpedition(s0, {
    mercenary: 'm6', site: 'ruins', currentTurn: 5,
    durationTurns: 10, startMs: 0,
  }).state;
  const r = settleExpedition(st, 'm6:ruins:5', {
    currentTurn: 5, nowMs: 999 * 3600000,
  });
  return !r.ok && r.rewards.silver === 0;
})());
check('settle rng bonus both forms', (() => {
  const mk = () => dispatchExpedition(s0, {
    mercenary: 'm7', site: 'ruins', currentTurn: 0, durationTurns: 4,
  }).state;
  const a = settleExpedition(mk(), 'm7:ruins:0', { currentTurn: 4, rng: () => 0 });
  const b = settleExpedition(mk(), 'm7:ruins:0', { currentTurn: 4, rng: { next: () => 0 } });
  return a.rewards.silver === 108 && b.rewards.silver === 108
    && a.rewards.resourceAmount === 4;
})());

// 조기 귀환: 부분 정산 후 종료, 재귀환/재정산 차단, 용병 해제
const recall = recallExpedition(d1.state, 'm1:mine:10', { currentTurn: 13 });
check('recall partial settle', recall.ok && recall.rewards.silver === 24
  && recall.expedition.status === 'recalled'
  && recall.expedition.claimedThroughTurn === 13);
check('recall again blocked', !recallExpedition(
  recall.state, 'm1:mine:10', { currentTurn: 20 }).ok);
check('settle after recall blocked', settleExpedition(
  recall.state, 'm1:mine:10', { currentTurn: 20 }).reason === 'already_settled');
check('mercenary freed after recall', isMercenaryAvailable(recall.state, 'm1'));
const recallEarly = recallExpedition(d1.state, 'm1:mine:10', { currentTurn: 10 });
check('recall before elapsed zero reward', recallEarly.ok
  && recallEarly.rewards.silver === 0
  && recallEarly.expedition.status === 'recalled');
check('recall unknown blocked', recallExpedition(d1.state, 'nope', {
  currentTurn: 1,
}).reason === 'expedition_not_found');

// 잘못된 상태 입력에도 죽지 않는다
check('garbage state safe', dispatchExpedition(null, {
  mercenary: 'm8', site: 'mine', currentTurn: 0,
}).ok && settleExpedition(null, 'x', { currentTurn: 1 }).ok === false
  && activeExpeditions('junk').length === 0);

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
