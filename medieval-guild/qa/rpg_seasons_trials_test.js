// seasons_trials.js 단위 테스트 (MUSE, 블록11) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_seasons_trials_test.js
import {
  TIME_ATTACK_LIMIT_SEC, TRIALS, SEASONS,
  validateTrial, validateTrialData, createTrialRegistry,
  listTrials, getTrial, evaluateTrial, createTrialState, claimTrialReward,
  COMBAT_RECEIPT_SOURCE, createCombatReceipt, settleTrialReward,
} from '../src/rpg/seasons_trials.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
function codes(result) {
  return result.failures.map((f) => f.code);
}

// 데이터 무결성
check('trial data valid', validateTrialData().length === 0);
check('trials 3종', TRIALS.length === 3);
check('season 존재', SEASONS.length >= 1 && listTrials('season_1').length === 3);
check('getTrial unknown null', getTrial('nope') === null);
check('time limit 180', TIME_ATTACK_LIMIT_SEC === 180);

// 노히트 보스
const noHitRun = { cleared: true, bossDefeated: true, hitsTaken: 0, seasonId: 'season_1' };
check('노히트 보스 통과', evaluateTrial('trial_no_hit_boss', noHitRun).passed === true);
check('반례: 1대 맞으면 실패',
  codes(evaluateTrial('trial_no_hit_boss', { ...noHitRun, hitsTaken: 1 })).includes('hit_taken'));
check('반례: 보스 미처치 실패',
  codes(evaluateTrial('trial_no_hit_boss', { ...noHitRun, bossDefeated: false }))
    .includes('boss_not_defeated'));
check('반례: hitsTaken 누락은 증명 불가로 실패',
  evaluateTrial('trial_no_hit_boss', { cleared: true, bossDefeated: true }).passed === false);
check('반례: hitsTaken 음수/소수 실패',
  evaluateTrial('trial_no_hit_boss', { ...noHitRun, hitsTaken: -1 }).passed === false
  && evaluateTrial('trial_no_hit_boss', { ...noHitRun, hitsTaken: 0.5 }).passed === false);

// 180초 타임어택 — 경계 포함
check('정확히 180초 통과',
  evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: 180 }).passed === true);
check('179.9초 통과',
  evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: 179.9 }).passed === true);
check('반례: 180.1초 시간초과',
  codes(evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: 180.1 }))
    .includes('time_exceeded'));
check('반례: 181초 시간초과',
  codes(evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: 181 }))
    .includes('time_exceeded'));
check('반례: elapsedSec 누락/NaN/Infinity/음수/0/문자 실패',
  evaluateTrial('trial_time_attack_180', { cleared: true }).passed === false
  && evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: NaN }).passed === false
  && evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: Infinity }).passed === false
  && evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: -1 }).passed === false
  && evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: 0 }).passed === false
  && evaluateTrial('trial_time_attack_180', { cleared: true, elapsedSec: '180' }).passed === false);

// 노물약
check('노물약 통과',
  evaluateTrial('trial_no_potion', { cleared: true, potionsUsed: 0 }).passed === true);
check('반례: 물약 1병 사용 실패',
  codes(evaluateTrial('trial_no_potion', { cleared: true, potionsUsed: 1 }))
    .includes('potion_used'));
check('반례: potionsUsed 누락 실패',
  evaluateTrial('trial_no_potion', { cleared: true }).passed === false);

// 공통 반례: 조건미달
check('반례: 미클리어 실패',
  codes(evaluateTrial('trial_no_potion', { cleared: false, potionsUsed: 0 }))
    .includes('not_cleared'));
check('반례: cleared 누락 실패',
  evaluateTrial('trial_no_potion', { potionsUsed: 0 }).passed === false);
check('반례: unknown trial 실패',
  codes(evaluateTrial('nope', { cleared: true })).includes('unknown_trial'));
check('반례: run 없음 실패', evaluateTrial('trial_no_potion', null).passed === false);
check('반례: 시즌 불일치 실패',
  codes(evaluateTrial('trial_no_potion',
    { cleared: true, potionsUsed: 0, seasonId: 'season_99' })).includes('season_mismatch'));

// 보상 지급 + 중복지급 차단
const s0 = createTrialState();
const claim1 = claimTrialReward(s0, 'trial_no_hit_boss', noHitRun);
check('보상 지급: 칭호+유물 2건', claim1.passed === true && claim1.granted.length === 2);
check('보상 상태 기록',
  claim1.state.titles.includes('title_untouched_blade')
  && claim1.state.relics.includes('relic_glass_heart')
  && claim1.state.completedTrials.length === 1);
check('입력 state 불변', s0.titles.length === 0 && s0.completedTrials.length === 0);

const claimDup = claimTrialReward(claim1.state, 'trial_no_hit_boss', noHitRun);
check('반례: 같은 시련 재클리어 중복지급 차단',
  claimDup.passed === true && claimDup.alreadyCompleted === true
  && claimDup.granted.length === 0
  && claimDup.state.titles.length === 1 && claimDup.state.relics.length === 1);

// 다른 시련이 같은 칭호/유물을 주는 경우에도 id 기준 1회만
const copycat = {
  id: 'trial_copycat', seasonId: 'season_1', name: '복제 시련',
  conditions: [{ kind: 'no_potion' }],
  rewards: [
    { kind: 'title', id: 'title_untouched_blade' },
    { kind: 'relic', id: 'relic_new_one' },
  ],
};
const regCopy = createTrialRegistry([copycat]);
check('추가 시련 레지스트리 ok', regCopy.ok === true && regCopy.trials.length === 4);
const claimCopy = claimTrialReward(claim1.state, 'trial_copycat',
  { cleared: true, potionsUsed: 0 }, regCopy);
check('반례: 기보유 칭호는 빼고 새 유물만 지급',
  claimCopy.granted.length === 1 && claimCopy.granted[0].id === 'relic_new_one'
  && claimCopy.duplicateRewards.length === 1
  && claimCopy.duplicateRewards[0].id === 'title_untouched_blade'
  && claimCopy.state.titles.filter((t) => t === 'title_untouched_blade').length === 1);
check('완료 기록은 남음',
  claimCopy.state.completedTrials.some((e) => e.trialId === 'trial_copycat'));

// 판정 실패 시 지급 없음 + 상태 그대로
const claimFail = claimTrialReward(s0, 'trial_time_attack_180',
  { cleared: true, elapsedSec: 181 });
check('반례: 시간초과 시 보상 없음',
  claimFail.passed === false && claimFail.granted.length === 0 && claimFail.state === s0);
const claimPotion = claimTrialReward(s0, 'trial_no_potion',
  { cleared: true, potionsUsed: 2 });
check('반례: 물약 사용 시 보상 없음',
  claimPotion.passed === false && claimPotion.granted.length === 0);

// 깨진 상태에서는 지급 차단(초기화 재지급 방지)
const broken = claimTrialReward({ titles: 'oops' }, 'trial_no_potion',
  { cleared: true, potionsUsed: 0 });
check('반례: 깨진 state 지급 차단',
  broken.passed === false && broken.granted.length === 0
  && codes(broken).includes('invalid_state'));

// 시련 추가 가능: 복합 조건 커스텀 시련
const hardcore = {
  id: 'trial_hardcore', seasonId: 'season_1', name: '복합 시련',
  conditions: [
    { kind: 'boss_defeated' }, { kind: 'no_hit' },
    { kind: 'time_limit', limitSec: 180 }, { kind: 'no_potion' },
    { kind: 'max_stat', field: 'deaths', max: 0 },
    { kind: 'min_stat', field: 'score', min: 1000 },
    { kind: 'flag_true', field: 'soloClear' },
  ],
  rewards: [{ kind: 'title', id: 'title_hardcore' }],
};
const regHard = createTrialRegistry([hardcore]);
const hardRun = {
  cleared: true, bossDefeated: true, hitsTaken: 0, elapsedSec: 180,
  potionsUsed: 0, deaths: 0, score: 1000, soloClear: true,
};
check('복합 시련 통과(180 경계 포함)',
  evaluateTrial('trial_hardcore', hardRun, regHard).passed === true);
check('반례: 복합 시련 조건미달(score)',
  codes(evaluateTrial('trial_hardcore', { ...hardRun, score: 999 }, regHard))
    .includes('condition_unmet'));
check('반례: 복합 시련 조건미달(deaths)',
  evaluateTrial('trial_hardcore', { ...hardRun, deaths: 1 }, regHard).passed === false);
check('시련 객체 직접 판정도 가능', evaluateTrial(hardcore, hardRun).passed === true);

// 잘못된 추가 시련은 레지스트리 전체 거부(부분 적용 없음)
const regDupId = createTrialRegistry([{ ...hardcore, id: 'trial_no_potion' }]);
check('반례: id 중복 추가 거부',
  regDupId.ok === false && regDupId.trials.length === TRIALS.length);
const regBadCond = createTrialRegistry([{
  id: 'trial_bad', conditions: [{ kind: 'fly' }],
  rewards: [{ kind: 'title', id: 'title_bad' }],
}]);
check('반례: 알 수 없는 조건 종류 거부', regBadCond.ok === false);
check('반례: 잘못된 시련 정의 검증',
  validateTrial({ id: 'x', conditions: [], rewards: [] }).length > 0
  && validateTrial(null).length > 0);
check('반례: 시련 내 보상 중복 검증',
  validateTrial({
    id: 'x', conditions: [{ kind: 'no_potion' }],
    rewards: [{ kind: 'title', id: 't' }, { kind: 'title', id: 't' }],
  }).some((e) => e.startsWith('reward_duplicated_in_trial')));

// 닷 반례: 전투 직접 기록 영수증만, 보상+수령기록 원자 저장, 재도착 멱등
check('atomic settle grants and records receipt together', (() => {
  const receipt = createCombatReceipt('battle_1', 'trial_time_attack_180',
    { cleared: true, elapsedSec: 180, seasonId: 'season_1' });
  const r = settleTrialReward(createTrialState(), receipt);
  return receipt.source === COMBAT_RECEIPT_SOURCE && r.passed && r.granted.length === 2
    && r.state.processedReceiptIds.includes('battle_1')
    && r.state.completedTrials.length === 1 && r.state.titles.length === 1;
})());
check('same receipt after save/reload grants nothing', (() => {
  const receipt = createCombatReceipt('battle_2', 'trial_no_potion',
    { cleared: true, potionsUsed: 0, seasonId: 'season_1' });
  const r1 = settleTrialReward(createTrialState(), receipt);
  const saved = JSON.parse(JSON.stringify(r1.state));
  const r2 = settleTrialReward(saved, receipt);
  return r2.alreadyProcessed && r2.granted.length === 0
    && r2.state.titles.length === 1 && r2.state.relics.length === 1;
})());
check('non-combat source receipt rejected, state unchanged', (() => {
  const s = createTrialState();
  const fake = { receiptId: 'ui_1', trialId: 'trial_no_potion', source: 'ui_input',
    cleared: true, potionsUsed: 0 };
  const r = settleTrialReward(s, fake);
  return !r.passed && r.granted.length === 0 && r.state === s
    && codes(r).includes('invalid_receipt_source');
})());
check('failed receipt not consumed, corrected combat receipt can settle', (() => {
  const bad = createCombatReceipt('battle_3', 'trial_time_attack_180',
    { cleared: true, elapsedSec: 180.1 });
  const s = createTrialState();
  const r1 = settleTrialReward(s, bad);
  const good = createCombatReceipt('battle_4', 'trial_time_attack_180',
    { cleared: true, elapsedSec: 180 });
  const r2 = settleTrialReward(r1.state, good);
  return !r1.passed && r1.state === s && r2.passed && r2.granted.length === 2;
})());

console.log(`rpg_seasons_trials_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
