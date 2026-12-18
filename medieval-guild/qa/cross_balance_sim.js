// cross_balance_sim.js — 통합 밸런스 검증용 결정론 시뮬레이터 (QA 전용, 독립 모듈)
//
// 목적: 블록 1~30개를 동시에 켰을 때 은화 인플레이션, 턴별 파산율,
//       전설 아이템·강화석 수급 속도를 같은 시드의 OFF/ON 짝 비교로 점검하고,
//       반복 교환/분해/재판매로 순발행이 양수가 되는 무한 골드 루프를 탐지한다.
//
// 주의: 아래 모든 수치는 테스트 가설(hypothesis)이다. 실제 게임 데이터나
//       다른 블록 모듈에 의존하지 않으며, 이 시뮬레이션 결과만으로
//       밸런스가 검증됐다고 주장할 수 없다. 닷 검수에서 실제 수치로 교체·대조할 것.
//
// 순수/결정론: DOM 없음, 전역 난수 없음(자체 seeded PRNG), 상태 저장 없음.
// 입력 객체는 변경하지 않는다. 브라우저 ES module + Node import 양쪽에서 동작한다.

export const LEDGER_TOLERANCE = 1e-9;

export const DEFAULT_PARAMS = Object.freeze({
  seedCount: 200,
  seedStart: 1,
  turns: 60,
  // 소수 잔액 보존 검증용 가설값: 소수 시작 잔액을 0으로 취급하면 안 된다.
  startingSilver: 287.20896,
  enabledBlocks: 30, // ON 조건에서 켜는 블록 수 (1~30)
  settlementEveryTurns: 10,
  settlementBaseReward: 12,
  settlementPerBlockReward: 0.4,
  // 무한 루프 탐지용 교환/분해/재판매 가설 파라미터 (정상: 모든 경로 순손실)
  loop: Object.freeze({
    exchangeBuyPrice: 100, // 교환소에서 아이템 1개 구매가
    resellPrice: 82, // 재판매가 (수수료 차감 전)
    resellFeeRate: 0.05,
    disassembleSilverYield: 38, // 분해 시 은화 회수
    disassembleStoneYield: 2, // 분해 시 강화석 회수 개수
    stoneSellPrice: 14, // 강화석 1개 판매가
    craftSilverCost: 55, // 제작 은화 비용
    craftStoneCost: 3, // 제작 강화석 비용 (기회비용으로 환산)
    exchangeFee: 4, // 교환 1회 고정 수수료
  }),
});

// mulberry32: 32비트 seeded PRNG. 같은 시드 -> 같은 수열 (결정론).
export function createSeededRng(seed) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- 멱등 claim 원장 -------------------------------------------------------
// claim id 단위로 1회만 보상한다. 재시도/재접속으로 같은 id를 다시 청구하면
// 보상 0. 원장은 불변 값으로 다룬다: 입력 원장을 변경하지 않고 새 원장을 반환.
export function createClaimLedger() {
  return Object.freeze({ claimedIds: Object.freeze([]) });
}

export function claimReward(ledger, claimId, reward) {
  const ids = ledger && Array.isArray(ledger.claimedIds) ? ledger.claimedIds : [];
  if (ids.includes(claimId)) {
    return { ledger, granted: 0, duplicate: true };
  }
  const amount = Number(reward);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError(`claimReward: reward must be a finite number >= 0, got ${reward}`);
  }
  return {
    ledger: Object.freeze({ claimedIds: Object.freeze([...ids, claimId]) }),
    granted: amount,
    duplicate: false,
  };
}

// --- 무한 골드 루프 탐지 ---------------------------------------------------
// 반복 가능한 경로마다 1사이클 순발행(net)을 계산한다. net > 허용오차인
// 경로가 있으면 무한 반복으로 은화가 무한 발행되므로 이상치로 보고한다.
export function analyzeExchangeLoops(loopParams) {
  const p = { ...DEFAULT_PARAMS.loop, ...(loopParams || {}) };
  for (const [key, value] of Object.entries(p)) {
    if (!Number.isFinite(Number(value))) {
      throw new RangeError(`analyzeExchangeLoops: loop.${key} must be finite, got ${value}`);
    }
  }
  const paths = [
    {
      name: 'exchange_resell',
      description: '교환소 구매 -> 재판매 반복',
      netPerCycle:
        p.resellPrice * (1 - p.resellFeeRate) - p.exchangeBuyPrice - p.exchangeFee,
    },
    {
      name: 'buy_disassemble_sell_stones',
      description: '구매 -> 분해(은화+강화석) -> 강화석 판매 반복',
      netPerCycle:
        p.disassembleSilverYield +
        p.disassembleStoneYield * p.stoneSellPrice -
        p.exchangeBuyPrice -
        p.exchangeFee,
    },
    {
      name: 'craft_disassemble',
      description: '제작(은화+강화석 투입) -> 분해 회수 반복',
      netPerCycle:
        p.disassembleSilverYield +
        p.disassembleStoneYield * p.stoneSellPrice -
        p.craftSilverCost -
        p.craftStoneCost * p.stoneSellPrice,
    },
  ].map((path) => ({ ...path, anomalous: path.netPerCycle > LEDGER_TOLERANCE }));

  return {
    paths,
    anomalies: paths
      .filter((path) => path.anomalous)
      .map((path) => ({
        type: 'infinite_gold_loop',
        path: path.name,
        netPerCycle: path.netPerCycle,
      })),
  };
}

export function detectAnomalies(params) {
  const merged = mergeParams(params);
  return analyzeExchangeLoops(merged.loop).anomalies;
}

// --- 파라미터 --------------------------------------------------------------
function mergeParams(params) {
  const input = params || {};
  const merged = {
    ...DEFAULT_PARAMS,
    ...input,
    loop: { ...DEFAULT_PARAMS.loop, ...(input.loop || {}) },
  };
  if (!Number.isInteger(merged.seedCount) || merged.seedCount < 1) {
    throw new RangeError(`seedCount must be a positive integer, got ${merged.seedCount}`);
  }
  if (!Number.isInteger(merged.seedStart)) {
    throw new RangeError(`seedStart must be an integer, got ${merged.seedStart}`);
  }
  if (!Number.isInteger(merged.turns) || merged.turns < 0) {
    throw new RangeError(`turns must be an integer >= 0, got ${merged.turns}`);
  }
  if (!Number.isInteger(merged.enabledBlocks) || merged.enabledBlocks < 0 || merged.enabledBlocks > 30) {
    throw new RangeError(`enabledBlocks must be an integer in 0..30, got ${merged.enabledBlocks}`);
  }
  if (!Number.isFinite(merged.startingSilver)) {
    throw new RangeError(`startingSilver must be finite, got ${merged.startingSilver}`);
  }
  if (!Number.isInteger(merged.settlementEveryTurns) || merged.settlementEveryTurns < 1) {
    throw new RangeError(
      `settlementEveryTurns must be a positive integer, got ${merged.settlementEveryTurns}`,
    );
  }
  return merged;
}

// --- 1판 시뮬레이션 --------------------------------------------------------
// OFF(blocks=0)와 ON(blocks=enabledBlocks)은 같은 시드에서 출발하고, 턴마다
// 고정 개수의 난수를 같은 순서로 뽑아(common random numbers) 짝 비교가
// 성립하게 한다. 블록 유무가 난수 수열 자체를 바꾸지 않는다.
const DRAWS_PER_TURN = 12;

export function simulateGame(seed, params, blocksOverride) {
  const p = mergeParams(params);
  const blocks = blocksOverride === undefined ? p.enabledBlocks : blocksOverride;
  if (!Number.isInteger(blocks) || blocks < 0 || blocks > 30) {
    throw new RangeError(`blocks must be an integer in 0..30, got ${blocks}`);
  }
  const rng = createSeededRng(seed);

  let balance = p.startingSilver; // 소수 잔액 그대로 보존
  let totalGained = 0;
  let totalSpent = 0;
  const netIssuanceBySource = {};
  const addSource = (source, delta) => {
    netIssuanceBySource[source] = (netIssuanceBySource[source] || 0) + delta;
    if (delta >= 0) totalGained += delta;
    else totalSpent += -delta;
    balance += delta;
  };

  let ledger = createClaimLedger();
  let retryAttempts = 0;
  let retryRewardTotal = 0;
  let legendaryCount = 0;
  let stoneCount = 0;
  let firstLegendaryTurn = null;
  let bankrupt = false;
  let bankruptTurn = null;
  let turnsPlayed = 0;

  for (let turn = 1; turn <= p.turns; turn += 1) {
    const u = Array.from({ length: DRAWS_PER_TURN }, () => rng());
    turnsPlayed = turn;

    // 기본 경제 (OFF/ON 공통)
    addSource('trade', 6 + u[0] * 46);
    addSource('upkeep', -(14 + u[1] * 14));
    if (u[2] < 0.07) addSource('shockLoss', -(50 + u[3] * 110));
    if (u[4] < 0.25) addSource('repair', -(4 + u[5] * 16));

    // 블록 경제 (ON에서만; OFF는 0이라 장부에 흔적이 남지 않는다)
    if (blocks > 0) {
      const blockIncome = blocks * (0.2 + u[6] * 0.5); // 블록당 평균 0.45/턴
      addSource('quest', blockIncome * 0.4);
      addSource('dungeon', blockIncome * 0.35);
      addSource('bounty', blockIncome * 0.25);
      const blockSink = blocks * (0.14 + u[7] * 0.32); // 블록당 평균 0.30/턴
      addSource('crafting', -blockSink * 0.6);
      addSource('enhancement', -blockSink * 0.4);
    }

    // 전설·강화석 수급 (같은 난수, ON에서 임계값만 높아진다)
    const legendaryChance = 0.001 + blocks * 0.0009;
    if (u[8] < legendaryChance) {
      legendaryCount += 1;
      if (firstLegendaryTurn === null) firstLegendaryTurn = turn;
    }
    const stoneChance = 0.02 + blocks * 0.012;
    if (u[9] < stoneChance) {
      stoneCount += 1 + (u[10] < 0.15 ? 1 : 0);
    }

    // 주기 정산: 최초 청구 1회만 보상, 재시도+재접속 재청구는 보상 0
    if (turn % p.settlementEveryTurns === 0) {
      const claimId = `settlement:${seed}:${turn}`;
      const reward = p.settlementBaseReward + blocks * p.settlementPerBlockReward;
      const first = claimReward(ledger, claimId, reward);
      ledger = first.ledger;
      if (first.granted > 0) addSource('settlement', first.granted);
      for (let retry = 0; retry < 2; retry += 1) {
        const again = claimReward(ledger, claimId, reward);
        ledger = again.ledger;
        retryAttempts += 1;
        retryRewardTotal += again.granted;
      }
    }

    if (balance < 0) {
      bankrupt = true;
      bankruptTurn = turn;
      break;
    }
  }

  const endingSilver = balance;
  return {
    seed,
    blocks,
    turnsPlayed,
    startingSilver: p.startingSilver,
    totalGained,
    totalSpent,
    endingSilver,
    netIssuance: endingSilver - p.startingSilver,
    netIssuanceBySource,
    // 장부 정합 오차: 시작 + 획득 - 지출 - 종료 (0이어야 한다)
    ledgerError: p.startingSilver + totalGained - totalSpent - endingSilver,
    bankrupt,
    bankruptTurn,
    legendaryCount,
    stoneCount,
    firstLegendaryTurn,
    retryAttempts,
    retryRewardTotal,
  };
}

// --- 집계 ------------------------------------------------------------------
function summarize(games, turns) {
  const n = games.length;
  const bankruptCount = games.filter((g) => g.bankrupt).length;
  const totalLegendary = games.reduce((sum, g) => sum + g.legendaryCount, 0);
  const totalStones = games.reduce((sum, g) => sum + g.stoneCount, 0);
  const totalTurnsPlayed = games.reduce((sum, g) => sum + g.turnsPlayed, 0);
  const firstTurns = games
    .map((g) => g.firstLegendaryTurn)
    .filter((t) => t !== null);

  const netIssuanceBySource = {};
  for (const game of games) {
    for (const [source, delta] of Object.entries(game.netIssuanceBySource)) {
      netIssuanceBySource[source] = (netIssuanceBySource[source] || 0) + delta;
    }
  }
  const netIssuanceBySourcePerGame = {};
  for (const [source, total] of Object.entries(netIssuanceBySource)) {
    netIssuanceBySourcePerGame[source] = total / n;
  }

  // 턴별 파산율: 누적 파산 비율 + 해당 턴 신규 파산 위험률(hazard)
  const bankruptcyRateByTurn = [];
  const bankruptcyHazardByTurn = [];
  for (let turn = 1; turn <= turns; turn += 1) {
    const bankruptByTurn = games.filter(
      (g) => g.bankrupt && g.bankruptTurn <= turn,
    ).length;
    const aliveAtStart = games.filter(
      (g) => !g.bankrupt || g.bankruptTurn >= turn,
    ).length;
    const newBankrupt = games.filter(
      (g) => g.bankrupt && g.bankruptTurn === turn,
    ).length;
    bankruptcyRateByTurn.push(bankruptByTurn / n);
    bankruptcyHazardByTurn.push(aliveAtStart > 0 ? newBankrupt / aliveAtStart : 0);
  }

  const sortedEnding = games.map((g) => g.endingSilver).sort((a, b) => a - b);
  return {
    games: n,
    bankruptcyCount: bankruptCount,
    bankruptcyRate: bankruptCount / n,
    bankruptcyRateByTurn,
    bankruptcyHazardByTurn,
    avgEndingSilver: games.reduce((sum, g) => sum + g.endingSilver, 0) / n,
    medianEndingSilver:
      n % 2 === 1
        ? sortedEnding[(n - 1) / 2]
        : (sortedEnding[n / 2 - 1] + sortedEnding[n / 2]) / 2,
    avgNetIssuance: games.reduce((sum, g) => sum + g.netIssuance, 0) / n,
    totalNetIssuance: games.reduce((sum, g) => sum + g.netIssuance, 0),
    netIssuanceBySource,
    netIssuanceBySourcePerGame,
    totalLegendary,
    legendaryPerGame: totalLegendary / n,
    legendaryPer100Turns:
      totalTurnsPlayed > 0 ? (totalLegendary / totalTurnsPlayed) * 100 : 0,
    avgFirstLegendaryTurn:
      firstTurns.length > 0
        ? firstTurns.reduce((sum, t) => sum + t, 0) / firstTurns.length
        : null,
    totalStones,
    stonesPerGame: totalStones / n,
    stonesPer100Turns:
      totalTurnsPlayed > 0 ? (totalStones / totalTurnsPlayed) * 100 : 0,
    retryAttempts: games.reduce((sum, g) => sum + g.retryAttempts, 0),
    retryRewardTotal: games.reduce((sum, g) => sum + g.retryRewardTotal, 0),
    ledgerMaxAbsError: Math.max(...games.map((g) => Math.abs(g.ledgerError))),
  };
}

// --- OFF/ON 짝 비교 본체 ---------------------------------------------------
// 같은 seedCount개 시드로 OFF(blocks=0)와 ON(blocks=enabledBlocks)을 각각
// 돌려 짝지어 비교한다. 기본값은 200판.
export function runCrossBalanceSim(params) {
  const p = mergeParams(params);
  const seeds = Array.from({ length: p.seedCount }, (_, i) => p.seedStart + i);

  const offGames = seeds.map((seed) => simulateGame(seed, p, 0));
  const onGames = seeds.map((seed) => simulateGame(seed, p, p.enabledBlocks));
  const off = summarize(offGames, p.turns);
  const on = summarize(onGames, p.turns);
  const loopAnalysis = analyzeExchangeLoops(p.loop);

  return {
    hypothesis: true,
    disclaimer:
      '수치는 테스트 가설이며 실제 게임 데이터가 아니다. 밸런스 검증 완료를 뜻하지 않는다.',
    seedCount: p.seedCount,
    seeds,
    turns: p.turns,
    startingSilver: p.startingSilver,
    enabledBlocks: p.enabledBlocks,
    off: { ...off, gamesDetail: offGames },
    on: { ...on, gamesDetail: onGames },
    paired: {
      sameSeeds:
        offGames.length === onGames.length &&
        offGames.every((game, i) => game.seed === onGames[i].seed),
      bankruptcyRateDelta: on.bankruptcyRate - off.bankruptcyRate,
      avgEndingSilverDelta: on.avgEndingSilver - off.avgEndingSilver,
      avgNetIssuanceDelta: on.avgNetIssuance - off.avgNetIssuance,
      legendaryPerGameDelta: on.legendaryPerGame - off.legendaryPerGame,
      stonesPerGameDelta: on.stonesPerGame - off.stonesPerGame,
      // 짝별 종료 은화 차이 (ON - OFF), 같은 시드끼리 대응
      endingSilverDeltaBySeed: onGames.map(
        (game, i) => game.endingSilver - offGames[i].endingSilver,
      ),
    },
    loopAnalysis,
    anomalies: loopAnalysis.anomalies,
  };
}

export default {
  LEDGER_TOLERANCE,
  DEFAULT_PARAMS,
  createSeededRng,
  createClaimLedger,
  claimReward,
  analyzeExchangeLoops,
  detectAnomalies,
  simulateGame,
  runCrossBalanceSim,
};
