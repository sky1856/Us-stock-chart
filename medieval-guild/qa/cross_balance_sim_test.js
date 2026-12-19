// cross_balance_sim_test.js — 반례 중심 단위 테스트 (Node 실행)
// 실행: node medieval-guild/qa/cross_balance_sim_test.js
// 수치는 테스트 가설이며, 통과가 실제 밸런스 검증 완료를 뜻하지 않는다.
import { readFileSync } from 'node:fs';
import sim, {
  LEDGER_TOLERANCE,
  analyzeExchangeLoops,
  claimReward,
  createClaimLedger,
  createSeededRng,
  detectAnomalies,
  runCrossBalanceSim,
  simulateGame,
} from './cross_balance_sim.js';

let checks = 0;
let failures = 0;
function check(name, condition) {
  checks += 1;
  if (condition) {
    console.log(`ok ${checks} - ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL ${checks} - ${name}`);
  }
}
function throwsRange(fn) {
  try {
    fn();
    return false;
  } catch (err) {
    return err instanceof RangeError;
  }
}
const approx = (a, b, tol = LEDGER_TOLERANCE) => Math.abs(a - b) <= tol;

// 1) 기본 200판 실행 + 결정론: 같은 입력 -> 같은 결과
const result = runCrossBalanceSim();
const rerun = runCrossBalanceSim();
check('기본 시드 수 200', result.seedCount === 200 && result.seeds.length === 200);
check('결정론: 200판 재실행 결과 동일', JSON.stringify(result) === JSON.stringify(rerun));
check('가설 표기 존재', result.hypothesis === true && result.disclaimer.length > 0);

// 2) OFF/ON 짝 시드 동일성 (paired comparison)
check('paired sameSeeds', result.paired.sameSeeds === true);
check(
  'OFF/ON 게임별 시드 순서 동일',
  result.off.gamesDetail.every((g, i) => g.seed === result.on.gamesDetail[i].seed),
);
check(
  '짝별 종료 은화 차이 길이 = 시드 수',
  result.paired.endingSilverDeltaBySeed.length === 200,
);

// 3) 장부 정합: 시작 + 획득 - 지출 = 종료 (허용오차 LEDGER_TOLERANCE=1e-9)
for (const label of ['off', 'on']) {
  const side = result[label];
  check(
    `${label} 전 게임 장부 오차 <= ${LEDGER_TOLERANCE}`,
    side.gamesDetail.every((g) => Math.abs(g.ledgerError) <= LEDGER_TOLERANCE),
  );
  check(`${label} ledgerMaxAbsError <= 허용오차`, side.ledgerMaxAbsError <= LEDGER_TOLERANCE);
  check(
    `${label} 보상별 순발행 합 = 총 순발행`,
    approx(
      Object.values(side.netIssuanceBySource).reduce((s, v) => s + v, 0),
      side.totalNetIssuance,
      1e-6,
    ),
  );
}

// 4) 소수 시작 잔액 보존 (287.20896을 0으로 취급 금지)
const fractional = simulateGame(42, { turns: 0, startingSilver: 287.20896 }, 30);
check('소수 시작 잔액 그대로 보존', fractional.startingSilver === 287.20896);
check('0턴 종료 잔액 = 소수 시작 잔액', fractional.endingSilver === 287.20896);
const fractionalPlayed = simulateGame(42, { turns: 60, startingSilver: 287.20896 }, 30);
check(
  '소수 시작 잔액에서도 장부 정합',
  approx(
    fractionalPlayed.startingSilver +
      fractionalPlayed.totalGained -
      fractionalPlayed.totalSpent,
    fractionalPlayed.endingSilver,
  ),
);

// 5) 파산율 범위와 턴별 지표
for (const label of ['off', 'on']) {
  const side = result[label];
  check(`${label} 파산율 0..1`, side.bankruptcyRate >= 0 && side.bankruptcyRate <= 1);
  check(
    `${label} 턴별 누적 파산율 길이=턴 수, 단조 비감소, 최종=전체 파산율`,
    side.bankruptcyRateByTurn.length === result.turns &&
      side.bankruptcyRateByTurn.every(
        (v, i) => i === 0 || v >= side.bankruptcyRateByTurn[i - 1],
      ) &&
      approx(side.bankruptcyRateByTurn[result.turns - 1], side.bankruptcyRate),
  );
  check(
    `${label} 턴별 파산 위험률 0..1`,
    side.bankruptcyHazardByTurn.every((v) => v >= 0 && v <= 1),
  );
}

// 6) 정산 재시도/재접속 보상 0 (멱등 claim)
check('OFF 재시도 보상 총합 0 (시도 > 0)', result.off.retryAttempts > 0 && result.off.retryRewardTotal === 0);
check('ON 재시도 보상 총합 0 (시도 > 0)', result.on.retryAttempts > 0 && result.on.retryRewardTotal === 0);
{
  const empty = createClaimLedger();
  const first = claimReward(empty, 'claim-1', 50);
  const retry = claimReward(first.ledger, 'claim-1', 50);
  const reconnect = claimReward(retry.ledger, 'claim-1', 50);
  check('claim 최초 보상 지급', first.granted === 50 && first.duplicate === false);
  check('claim 재시도 보상 0', retry.granted === 0 && retry.duplicate === true);
  check('claim 재접속 재청구 보상 0', reconnect.granted === 0 && reconnect.duplicate === true);
  check('claim 원장 입력 무변경', empty.claimedIds.length === 0 && first.ledger.claimedIds.length === 1);
  const other = claimReward(first.ledger, 'claim-2', 50);
  check('다른 claim id는 정상 지급', other.granted === 50);
}

// 7) 무한 루프 탐지: 정상 파라미터 0건, 악성 주입 시 탐지
check('정상 파라미터 이상치 0건', result.anomalies.length === 0 && detectAnomalies().length === 0);
check(
  '정상 파라미터 모든 경로 순손실',
  analyzeExchangeLoops().paths.every((p) => p.netPerCycle < 0 && !p.anomalous),
);
{
  const evilResell = detectAnomalies({ loop: { resellPrice: 200 } });
  check(
    '악성 재판매가 주입 -> exchange_resell 탐지',
    evilResell.some((a) => a.type === 'infinite_gold_loop' && a.path === 'exchange_resell' && a.netPerCycle > 0),
  );
  const evilDisassemble = detectAnomalies({ loop: { disassembleSilverYield: 500 } });
  check(
    '악성 분해 수익 주입 -> 분해 경로 탐지',
    evilDisassemble.some((a) => a.path === 'buy_disassemble_sell_stones') &&
      evilDisassemble.some((a) => a.path === 'craft_disassemble'),
  );
  const evilSim = runCrossBalanceSim({ seedCount: 3, loop: { stoneSellPrice: 1000 } });
  check('악성 파라미터 시뮬레이션 결과에도 이상치 보고', evilSim.anomalies.length > 0);
}

// 8) 입력 무변경 (중첩 loop 포함)
{
  const params = { seedCount: 5, turns: 10, enabledBlocks: 7, loop: { resellPrice: 90 } };
  const snapshot = JSON.stringify(params);
  runCrossBalanceSim(params);
  check('입력 params 무변경', JSON.stringify(params) === snapshot);
}

// 9) 시드 수 변경 가능 + 블록 수 경계
{
  const small = runCrossBalanceSim({ seedCount: 7, seedStart: 100 });
  check('시드 수 변경 (7판)', small.off.games === 7 && small.on.games === 7 && small.seeds[0] === 100);
  check('블록 1개 ON 실행', runCrossBalanceSim({ seedCount: 3, enabledBlocks: 1 }).on.gamesDetail.every((g) => g.blocks === 1));
  check('블록 30개 ON 실행', runCrossBalanceSim({ seedCount: 3, enabledBlocks: 30 }).on.gamesDetail.every((g) => g.blocks === 30));
  check('블록 31개 거부', throwsRange(() => runCrossBalanceSim({ enabledBlocks: 31 })));
  check('블록 -1개 거부', throwsRange(() => runCrossBalanceSim({ enabledBlocks: -1 })));
  check('시드 수 0 거부', throwsRange(() => runCrossBalanceSim({ seedCount: 0 })));
}

// 10) 전설·강화석 수급 지표 (결정론 기본값 기준 ON > OFF)
check('ON 전설 총획득 > OFF', result.on.totalLegendary > result.off.totalLegendary);
check('ON 강화석 총획득 > OFF', result.on.totalStones > result.off.totalStones);
check(
  '수급 속도 지표 유한값',
  [result.off, result.on].every((s) =>
    [s.legendaryPerGame, s.legendaryPer100Turns, s.stonesPerGame, s.stonesPer100Turns].every(Number.isFinite),
  ),
);

// 11) PRNG 결정론 + 범위
{
  const a = createSeededRng(123);
  const b = createSeededRng(123);
  const seqA = Array.from({ length: 100 }, () => a());
  const seqB = Array.from({ length: 100 }, () => b());
  check('seeded PRNG 같은 시드 같은 수열', JSON.stringify(seqA) === JSON.stringify(seqB));
  check('seeded PRNG 값 범위 [0,1)', seqA.every((v) => v >= 0 && v < 1));
}

// 12) 순수성: 소스에 DOM/전역 난수 없음, default export 존재
{
  const source = readFileSync(new URL('./cross_balance_sim.js', import.meta.url), 'utf8');
  check('DOM/전역 난수 미사용', !/Math\.random|document\.|window\.|localStorage/.test(source));
  check('default export에 runCrossBalanceSim 포함', typeof sim.runCrossBalanceSim === 'function');
}

// 실행 결과 요약 (가설 수치)
const fmt = (v, digits = 2) => Number(v).toFixed(digits);
console.log('\n--- 200판 OFF vs ON 요약 (테스트 가설 수치, 검증 완료 아님) ---');
for (const label of ['off', 'on']) {
  const s = result[label];
  console.log(
    `${label.toUpperCase()}: 파산율 ${fmt(s.bankruptcyRate * 100, 1)}% (${s.bankruptcyCount}/200), ` +
      `평균 종료 은화 ${fmt(s.avgEndingSilver)}, 평균 순발행 ${fmt(s.avgNetIssuance)}, ` +
      `전설 ${s.totalLegendary}개 (${fmt(s.legendaryPerGame, 3)}/판, ${fmt(s.legendaryPer100Turns, 3)}/100턴), ` +
      `강화석 ${s.totalStones}개 (${fmt(s.stonesPerGame)}/판, ${fmt(s.stonesPer100Turns)}/100턴), ` +
      `재시도 ${s.retryAttempts}회 보상 ${s.retryRewardTotal}, 장부 최대 오차 ${s.ledgerMaxAbsError.toExponential(2)}`,
  );
  console.log(
    `  보상별 순발행/판: ${Object.entries(s.netIssuanceBySourcePerGame)
      .map(([source, v]) => `${source} ${fmt(v)}`)
      .join(', ')}`,
  );
}
console.log(
  `paired delta: 파산율 ${fmt(result.paired.bankruptcyRateDelta * 100, 1)}%p, ` +
    `평균 순발행 ${fmt(result.paired.avgNetIssuanceDelta)}, 이상치 ${result.anomalies.length}건`,
);

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  process.exitCode = 1;
}
