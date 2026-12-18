// 여관 도박 모듈 (뮤즈) — 거점 여관 주사위 대결 + 미확인 장비 뽑기. 순수 함수만.
// DOM 접근·무작위 직접 호출·상태 저장 없음: 입력 state를 바꾸지 않고 새 state를 반환한다.
// 난수는 인자로만 받는다: 함수 rng() 또는 시드 RNG 객체 {next()} 양쪽 호환.
// 추첨 수는 고정(주사위 4회, 뽑기 2회). 사전 검증 거부 시 RNG를 소비하지 않고,
// 추첨값이 무효(NaN/Infinity/범위 밖/누락/비정상 타입/예외)면 클램프·대체값 없이
// 거부한다. 어느 거부든 입력 state를 같은 참조로 그대로 반환한다
// (잔액·보상·연승/천장·일일 횟수·처리 원장 전부 무변경).
//
// state 형태(호출자 소유):
//   { silver, winStreak, pity, daily: { [dayKey]: { dice, gacha } }, processedIds: [] }
// - silver: 소수 은화 그대로 보존한다(내림/반올림 금지). 문자열/NaN/음수 잔액은 거부.
// - processedIds: 처리 완료 게임/뽑기 ID 원장. 성공과 같은 반환 state에 원자적으로
//   기록되므로 같은 ID 재제출은 중복 차감·지급 없이 거부된다. 원장을 지우면
//   재제출 방지가 풀리니 호출자는 임의로 비우지 않는다.
// - daily: 날짜/턴 키(dayKey)별 일일 횟수. dayKey가 없으면 거부해 한도 우회를 막는다.
//
// 주의: 여관 은화 베팅·뽑기는 본편 반영 전 별도 확인이 필요한 기능이다.
// 이 모듈은 계산만 담당하고 본체 조립 파일과 연결돼 있지 않다.

const isFiniteNum = v => typeof v === 'number' && Number.isFinite(v);
// 유효 난수는 [0,1) 유한 숫자뿐이다. 1·음수·NaN·Infinity·문자열 등 나머지는 전부 무효.
const isValidRoll = v => isFiniteNum(v) && v >= 0 && v < 1;
// 카운터(연승/천장/일일 횟수)는 누락 시 0, 오염 시 0 이상 정수로 정리한다.
// 은화(silver)와 베팅액은 정리하지 않고 오염이면 그대로 거부한다.
const counter = v => (isFiniteNum(v) ? Math.max(0, Math.floor(v)) : 0);

// 난수 1회 추첨. 유효값 [0,1)이면 그대로, 무효값·누락·RNG 예외면 NaN을 반환한다.
// (예전처럼 0으로 클램프하면 NaN RNG로도 뽑기가 성공해 차감되는 사고가 난다.)
export function drawRng(rng) {
  let v;
  try {
    v = typeof rng === 'function' ? rng()
      : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  } catch {
    return NaN;
  }
  return isValidRoll(v) ? v : NaN;
}
const isRng = rng => typeof rng === 'function'
  || !!(rng && typeof rng.next === 'function');
// 고정 횟수만큼 전부 추첨한 뒤 검증한다. 하나라도 무효면 null —
// 호출자는 차감·지급·카운터·원장을 건드리기 전에 거부해야 한다.
function drawAll(rng, count) {
  const rolls = [];
  for (let i = 0; i < count; i++) rolls.push(drawRng(rng));
  return rolls.every(isValidRoll) ? rolls : null;
}

// ---- 주사위 대결 설정 ----
// 양쪽 2d6 합 대결. 동점이면 베팅액 반환(push, 연승 유지).
// 배수는 원금 포함 총지급 배수. 기본 1.9배, 연승 1회당 +0.1, 상한 2.5배.
export const DICE_SIDES = 6;
export const DICE_DRAWS = 4; // 성공 시 고정 추첨 수(플레이어 2 + 여관 2)
export const MIN_BET = 1; // 먼지 베팅으로 연승만 쌓는 우회 방지
export const BASE_MULTIPLIER = 1.9;
export const STREAK_STEP = 0.1;
export const MAX_MULTIPLIER = 2.5;
export const DAILY_DICE_LIMIT = 10;

// ---- 미확인 장비 뽑기 설정 ----
export const GACHA_DRAWS = 2; // 성공 시 고정 추첨 수(등급 1 + 부위 1, 천장 시에도 동일)
export const PULL_COST = 80;
export const PITY_LIMIT = 30; // 이 횟수째 뽑기는 relic 확정 후 카운터 리셋
export const DAILY_GACHA_LIMIT = 10;
export const GACHA_GRADES = Object.freeze(['common', 'fine', 'rare', 'relic']);
// 누적 확률 경계: common 68% / fine 24% / rare 7% / relic 1%
export const GACHA_WEIGHTS = Object.freeze({ common: 0.68, fine: 0.24, rare: 0.07, relic: 0.01 });
export const GACHA_SLOTS = Object.freeze(['weapon', 'armor', 'wagon', 'relic']);

export const TAVERN_CONFIG = Object.freeze({
  diceSides: DICE_SIDES, diceDraws: DICE_DRAWS, minBet: MIN_BET,
  baseMultiplier: BASE_MULTIPLIER, streakStep: STREAK_STEP,
  maxMultiplier: MAX_MULTIPLIER, dailyDiceLimit: DAILY_DICE_LIMIT,
  gachaDraws: GACHA_DRAWS, pullCost: PULL_COST, pityLimit: PITY_LIMIT,
  dailyGachaLimit: DAILY_GACHA_LIMIT,
});

// 연승 배수: 게임 시작 시점 연승 기준. 정수 십분율로 계산해 부동소수 오차를 줄인다.
export function streakMultiplier(winStreak) {
  return Math.min(25, 19 + counter(winStreak)) / 10;
}

// 새 state 생성. 오염된 은화(문자열/NaN/음수)면 null — 조용히 0으로 만들지 않는다.
export function initialTavernState(silver = 0) {
  if (!isFiniteNum(silver) || silver < 0) return null;
  return { silver, winStreak: 0, pity: 0, daily: {}, processedIds: [] };
}

const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

// 공통 사전 검증. 실패하면 {reason}, 통과하면 정규화된 재료들을 반환한다.
// 검사 순서: state/잔액 오염 → ID → 중복 ID → dayKey → 일일 한도 → RNG 형태.
// (베팅액/잔액 부족 검사는 종류별로 호출자가 끼워 넣는다.)
function precheck(state, kind, id, dayKey) {
  if (!isPlainObject(state)) return { reason: 'invalid_state' };
  if (!isFiniteNum(state.silver) || state.silver < 0) return { reason: 'invalid_balance' };
  if (state.processedIds !== undefined && !Array.isArray(state.processedIds)) {
    return { reason: 'invalid_state' };
  }
  if (state.daily !== undefined && !isPlainObject(state.daily)) {
    return { reason: 'invalid_state' };
  }
  if (typeof id !== 'string' || id.trim() === '') return { reason: 'missing_id' };
  const ledgerId = kind + ':' + id;
  const processedIds = state.processedIds || [];
  if (processedIds.includes(ledgerId)) return { reason: 'duplicate_id' };
  // dayKey: 날짜 문자열 또는 턴 번호. 없으면 일일 한도를 우회할 수 있어 거부.
  const key = isFiniteNum(dayKey) ? String(dayKey)
    : typeof dayKey === 'string' ? dayKey.trim() : '';
  if (key === '') return { reason: 'missing_day_key' };
  const daily = state.daily || {};
  const today = isPlainObject(daily[key]) ? daily[key] : {};
  const used = counter(today[kind]);
  const limit = kind === 'dice' ? DAILY_DICE_LIMIT : DAILY_GACHA_LIMIT;
  if (used >= limit) return { reason: 'daily_limit' };
  return { ledgerId, processedIds, daily, today, dayKey: key, used };
}

// 성공 시 새 state 조립: 잔액/카운터/일일 횟수/ID 원장을 한 번에 반영한다.
function commit(state, pre, kind, patch) {
  const today = {
    dice: counter(pre.today.dice),
    gacha: counter(pre.today.gacha),
  };
  today[kind] = pre.used + 1;
  return {
    ...state,
    ...patch,
    daily: { ...pre.daily, [pre.dayKey]: today },
    processedIds: [...pre.processedIds, pre.ledgerId],
  };
}

const reject = (state, reason) => ({ ok: false, reason, state });

// 주사위 대결 1판. bet은 소수 가능(최소 MIN_BET), 잔액 초과·0·음수·오염은 거부.
export function playDice(state, bet, rng, opts = {}) {
  const pre = precheck(state, 'dice', opts && opts.gameId, opts && opts.dayKey);
  if (pre.reason) return reject(state, pre.reason);
  if (!isFiniteNum(bet) || bet <= 0) return reject(state, 'invalid_bet');
  if (bet < MIN_BET) return reject(state, 'bet_too_small');
  if (bet > state.silver) return reject(state, 'insufficient_silver');
  if (!isRng(rng)) return reject(state, 'invalid_rng');

  const rolls = drawAll(rng, DICE_DRAWS);
  if (!rolls) return reject(state, 'invalid_rng');
  const face = r => 1 + Math.floor(r * DICE_SIDES);
  const playerDice = [face(rolls[0]), face(rolls[1])];
  const houseDice = [face(rolls[2]), face(rolls[3])];
  const playerSum = playerDice[0] + playerDice[1];
  const houseSum = houseDice[0] + houseDice[1];
  const streakBefore = counter(state.winStreak);
  const multiplier = streakMultiplier(streakBefore);

  let outcome, payout, winStreak;
  if (playerSum > houseSum) {
    outcome = 'win';
    payout = bet * multiplier; // 원금 포함 총지급, 소수 그대로
    winStreak = streakBefore + 1;
  } else if (playerSum < houseSum) {
    outcome = 'lose';
    payout = 0;
    winStreak = 0;
  } else {
    outcome = 'push';
    payout = bet; // 동점: 베팅액 그대로 반환, 연승 유지
    winStreak = streakBefore;
  }
  const next = commit(state, pre, 'dice', {
    silver: state.silver - bet + payout,
    winStreak,
    pity: counter(state.pity),
  });
  return {
    ok: true, outcome, playerDice, houseDice, playerSum, houseSum,
    bet, multiplier, payout, net: payout - bet,
    winStreakBefore: streakBefore, state: next,
  };
}

// 등급 추첨: 누적 경계 미만이면 해당 등급. 무효 난수면 등급 없이 null.
export function gradeForRoll(r) {
  if (!isValidRoll(r)) return null;
  if (r < 0.68) return 'common';
  if (r < 0.92) return 'fine';
  if (r < 0.99) return 'rare';
  return 'relic';
}

// 미확인 장비 뽑기 1회. 천장 카운터는 성공 뽑기에서만 증가하고,
// PITY_LIMIT번째 뽑기는 relic 확정 지급 후 리셋, 자연 relic도 리셋한다.
export function pullGacha(state, rng, opts = {}) {
  const pre = precheck(state, 'gacha', opts && opts.pullId, opts && opts.dayKey);
  if (pre.reason) return reject(state, pre.reason);
  if (state.silver < PULL_COST) return reject(state, 'insufficient_silver');
  if (!isRng(rng)) return reject(state, 'invalid_rng');

  const pityBefore = counter(state.pity);
  const pityTriggered = pityBefore + 1 >= PITY_LIMIT;
  // 천장 확정이어도 추첨 수는 고정 2회(등급 추첨 결과를 버리고 relic 확정).
  // 단 무효 난수면 천장 확정이어도 보상 없이 거부하고 천장 카운터도 그대로 둔다.
  const rolls = drawAll(rng, GACHA_DRAWS);
  if (!rolls) return reject(state, 'invalid_rng');
  const [gradeRoll, slotRoll] = rolls;
  const grade = pityTriggered ? 'relic' : gradeForRoll(gradeRoll);
  const slot = grade === 'relic' ? 'relic'
    : GACHA_SLOTS[Math.floor(slotRoll * 3)]; // weapon/armor/wagon
  const pityAfter = grade === 'relic' ? 0 : pityBefore + 1;

  const next = commit(state, pre, 'gacha', {
    silver: state.silver - PULL_COST, // 소수 잔액 그대로 차감
    winStreak: counter(state.winStreak),
    pity: pityAfter,
  });
  return {
    ok: true, grade, slot, cost: PULL_COST,
    pityBefore, pityAfter, pityTriggered, state: next,
  };
}

export default {
  drawRng, streakMultiplier, initialTavernState, gradeForRoll,
  playDice, pullGacha, TAVERN_CONFIG,
  DICE_SIDES, DICE_DRAWS, MIN_BET, BASE_MULTIPLIER, STREAK_STEP,
  MAX_MULTIPLIER, DAILY_DICE_LIMIT, GACHA_DRAWS, PULL_COST, PITY_LIMIT,
  DAILY_GACHA_LIMIT, GACHA_GRADES, GACHA_WEIGHTS, GACHA_SLOTS,
};
