// 여관 도박 순수 모듈 테스트 — node qa/rpg_tavern_gamble_test.js (ESM)
// 닷 반례 핵심: 잔액 부족·음수/0 베팅·오염 잔액 무변경, 소수 은화 보존,
// 중복 ID 재제출 차단, 천장 경계, 일일 한도 경계, RNG 양쪽 형식, 입력 무변경,
// 무효 난수(NaN/Infinity/범위 밖/누락/비정상) 시 잔액·보상·횟수·원장 무변경 거부.
import tavern, {
  playDice, pullGacha, streakMultiplier, gradeForRoll, initialTavernState,
  drawRng, TAVERN_CONFIG, MIN_BET, PULL_COST, PITY_LIMIT,
  DAILY_DICE_LIMIT, DAILY_GACHA_LIMIT, GACHA_WEIGHTS,
} from '../src/rpg/tavern_gamble.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const deepFreeze = o => {
  Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(o);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 순서대로 값을 내는 RNG + 호출 수 기록. 함수형과 {next()}형 양쪽 생성.
function seqRng(values, asObject = false) {
  let i = 0;
  const next = () => { seqRng.calls++; return values[Math.min(i++, values.length - 1)]; };
  seqRng.calls = 0;
  return asObject ? { next } : next;
}
const WIN = [0.99, 0.99, 0, 0];   // 6+6 vs 1+1
const LOSE = [0, 0, 0.99, 0.99];  // 1+1 vs 6+6
const PUSH = [0.5, 0.5, 0.5, 0.5]; // 4+4 vs 4+4
const frac = v => Math.abs((v % 1) - 0.20896) < 1e-9;

// 설정/초기 state
check('config frozen', Object.isFrozen(TAVERN_CONFIG));
check('weights sum to 1', Math.abs(
  GACHA_WEIGHTS.common + GACHA_WEIGHTS.fine + GACHA_WEIGHTS.rare + GACHA_WEIGHTS.relic - 1) < 1e-12);
check('initial state fractional silver preserved', initialTavernState(287.20896).silver === 287.20896);
check('initial state corrupt silver null',
  initialTavernState('287') === null && initialTavernState(NaN) === null
  && initialTavernState(-1) === null && initialTavernState(Infinity) === null);
check('default export has functions',
  typeof tavern.playDice === 'function' && typeof tavern.pullGacha === 'function');

// 주사위 승리: 소수 은화 보존 + 고정 추첨 4회 + 원장/일일 기록 + 입력 무변경
{
  const st = deepFreeze({ silver: 287.20896, winStreak: 0, pity: 3, daily: {}, processedIds: [], memo: 'keep' });
  const rng = seqRng(WIN);
  const r = playDice(st, 100, rng, { gameId: 'g1', dayKey: '2026-12-18' });
  check('dice win ok', r.ok && r.outcome === 'win' && r.playerSum === 12 && r.houseSum === 2);
  check('dice win payout 1.9x', r.multiplier === 1.9 && r.payout === 190 && r.net === 90);
  check('dice win silver fractional preserved',
    r.state.silver === 287.20896 - 100 + 190 && frac(r.state.silver));
  check('dice success draws exactly 4', seqRng.calls === 4);
  check('dice win streak/daily/ledger recorded atomically',
    r.state.winStreak === 1 && r.state.daily['2026-12-18'].dice === 1
    && eq(r.state.processedIds, ['dice:g1']) && r.state.pity === 3 && r.state.memo === 'keep');
  check('dice input unchanged, new state ref',
    r.state !== st && st.silver === 287.20896 && st.processedIds.length === 0
    && eq(st.daily, {}));
}

// 패배: 연승 리셋 / 동점: 베팅 반환 + 연승 유지
{
  const st = deepFreeze({ silver: 500, winStreak: 5, pity: 0, daily: {}, processedIds: [] });
  const lose = playDice(st, 50.5, seqRng(LOSE), { gameId: 'g2', dayKey: 'd1' });
  check('dice lose fractional bet deducted exactly',
    lose.ok && lose.outcome === 'lose' && lose.payout === 0 && lose.state.silver === 449.5);
  check('dice lose streak reset', lose.state.winStreak === 0);
  const push = playDice(st, 50, seqRng(PUSH), { gameId: 'g3', dayKey: 'd1' });
  check('dice push returns bet, streak kept',
    push.ok && push.outcome === 'push' && push.payout === 50
    && push.state.silver === 500 && push.state.winStreak === 5);
}

// 연승 배수 + 상한
check('streak multiplier curve and cap',
  streakMultiplier(0) === 1.9 && streakMultiplier(1) === 2 && streakMultiplier(3) === 2.2
  && streakMultiplier(6) === 2.5 && streakMultiplier(100) === 2.5
  && streakMultiplier(-3) === 1.9 && streakMultiplier(NaN) === 1.9);
{
  const st = deepFreeze({ silver: 1000, winStreak: 100, pity: 0, daily: {}, processedIds: [] });
  const r = playDice(st, 10, seqRng(WIN), { gameId: 'gcap', dayKey: 'd1' });
  check('dice payout capped at 2.5x', r.ok && r.multiplier === 2.5 && r.payout === 25);
}

// 닷 반례: 잔액 부족 / 음수·0·오염 베팅 / 최소 베팅 미만 — 무변경 + RNG 미소비
{
  const st = deepFreeze({ silver: 287.20896, winStreak: 2, pity: 0, daily: {}, processedIds: [] });
  const rng = seqRng(WIN);
  const over = playDice(st, 287.20897, rng, { gameId: 'gx', dayKey: 'd1' });
  check('insufficient silver rejected same ref', !over.ok && over.reason === 'insufficient_silver' && over.state === st);
  for (const bad of [0, -5, NaN, '10', Infinity, null]) {
    const r = playDice(st, bad, rng, { gameId: 'gx', dayKey: 'd1' });
    check('invalid bet rejected: ' + String(bad), !r.ok && r.reason === 'invalid_bet' && r.state === st);
  }
  const small = playDice(st, MIN_BET - 0.01, rng, { gameId: 'gx', dayKey: 'd1' });
  check('bet below minimum rejected', !small.ok && small.reason === 'bet_too_small' && small.state === st);
  check('rejected dice never consumes RNG', seqRng.calls === 0);
  const allIn = playDice(st, 287.20896, seqRng(LOSE), { gameId: 'gall', dayKey: 'd1' });
  check('all-in exact fractional balance allowed, lose to 0',
    allIn.ok && allIn.state.silver === 0);
}

// 닷 반례: 오염 잔액(문자열/NaN/음수/누락) — 차감 없이 거부
for (const badSilver of ['287.20896', NaN, -10, undefined, Infinity]) {
  const st = deepFreeze({ silver: badSilver, winStreak: 0, pity: 0, daily: {}, processedIds: [] });
  const rng = seqRng(WIN);
  const r = playDice(st, 10, rng, { gameId: 'gb', dayKey: 'd1' });
  check('corrupt balance dice rejected: ' + String(badSilver),
    !r.ok && r.reason === 'invalid_balance' && r.state === st && seqRng.calls === 0);
  const p = pullGacha(st, rng, { pullId: 'pb', dayKey: 'd1' });
  check('corrupt balance gacha rejected: ' + String(badSilver),
    !p.ok && p.reason === 'invalid_balance' && p.state === st && seqRng.calls === 0);
}
check('null state rejected', playDice(null, 10, seqRng(WIN), { gameId: 'g', dayKey: 'd' }).ok === false
  && pullGacha(null, seqRng([0, 0]), { pullId: 'p', dayKey: 'd' }).ok === false);

// 멱등: 같은 게임 ID 재제출 — 중복 차감/지급 차단, 날짜를 바꿔도 차단
{
  const st0 = deepFreeze(initialTavernState(1000));
  const first = playDice(st0, 100, seqRng(WIN), { gameId: 'dup', dayKey: 'd1' });
  check('first game ok', first.ok && first.state.silver === 1090);
  const rng = seqRng(WIN);
  const again = playDice(deepFreeze(first.state), 100, rng, { gameId: 'dup', dayKey: 'd1' });
  check('duplicate game id rejected, no double payout',
    !again.ok && again.reason === 'duplicate_id' && again.state === first.state && seqRng.calls === 0);
  const nextDay = playDice(first.state, 100, rng, { gameId: 'dup', dayKey: 'd2' });
  check('duplicate id blocked even on another dayKey',
    !nextDay.ok && nextDay.reason === 'duplicate_id' && seqRng.calls === 0);
  // 같은 문자열 ID라도 뽑기와 주사위는 원장 네임스페이스가 달라 허용
  const pull = pullGacha(first.state, seqRng([0, 0]), { pullId: 'dup', dayKey: 'd1' });
  check('same id string allowed across dice/gacha namespace', pull.ok);
}

// ID/dayKey 누락은 우회 방지를 위해 거부, 턴 번호 dayKey는 허용
{
  const st = deepFreeze(initialTavernState(1000));
  const rng = seqRng(WIN);
  for (const badId of [undefined, '', '   ', 123, null]) {
    const r = playDice(st, 10, rng, { gameId: badId, dayKey: 'd1' });
    check('missing game id rejected: ' + String(badId), !r.ok && r.reason === 'missing_id' && r.state === st);
  }
  for (const badKey of [undefined, '', '  ', null, {}]) {
    const r = playDice(st, 10, rng, { gameId: 'gk', dayKey: badKey });
    check('missing dayKey rejected: ' + JSON.stringify(badKey),
      !r.ok && r.reason === 'missing_day_key' && r.state === st);
  }
  check('rejections consumed no RNG', seqRng.calls === 0);
  const turn = playDice(st, 10, seqRng(WIN), { gameId: 'gt', dayKey: 42 });
  check('numeric turn dayKey allowed', turn.ok && turn.state.daily['42'].dice === 1);
}

// 일일 한도 경계: 한도-1에서 성공해 한도 도달, 다음 판 거부, 다음 날 허용
{
  const st = deepFreeze({
    silver: 10000, winStreak: 0, pity: 0,
    daily: { d1: { dice: DAILY_DICE_LIMIT - 1, gacha: 0 } }, processedIds: [],
  });
  const last = playDice(st, 10, seqRng(WIN), { gameId: 'last', dayKey: 'd1' });
  check('daily dice limit-1 succeeds to limit',
    last.ok && last.state.daily.d1.dice === DAILY_DICE_LIMIT);
  const rng = seqRng(WIN);
  const over = playDice(last.state, 10, rng, { gameId: 'over', dayKey: 'd1' });
  check('daily dice limit reached rejected, no RNG',
    !over.ok && over.reason === 'daily_limit' && over.state === last.state && seqRng.calls === 0);
  const tomorrow = playDice(last.state, 10, seqRng(WIN), { gameId: 'tom', dayKey: 'd2' });
  check('new dayKey resets daily count', tomorrow.ok && tomorrow.state.daily.d2.dice === 1
    && tomorrow.state.daily.d1.dice === DAILY_DICE_LIMIT);
  const pull = pullGacha(last.state, seqRng([0, 0]), { pullId: 'gp', dayKey: 'd1' });
  check('dice limit does not block gacha same day', pull.ok && pull.state.daily.d1.gacha === 1);
}

// RNG 양쪽 형식 일치 + 오염 RNG
{
  const st = deepFreeze(initialTavernState(1000));
  const a = playDice(st, 10, seqRng(WIN), { gameId: 'rf', dayKey: 'd1' });
  const b = playDice(st, 10, seqRng(WIN, true), { gameId: 'rf', dayKey: 'd1' });
  check('dice fn rng vs {next()} rng identical', eq(a, b));
  const pa = pullGacha(st, seqRng([0.95, 0.5]), { pullId: 'rf', dayKey: 'd1' });
  const pb = pullGacha(st, seqRng([0.95, 0.5], true), { pullId: 'rf', dayKey: 'd1' });
  check('gacha fn rng vs {next()} rng identical', eq(pa, pb));
  check('drawRng both forms', drawRng(() => 0.5) === 0.5 && drawRng({ next: () => 0.5 }) === 0.5);
  for (const badRng of [null, undefined, {}, 42, 'rng']) {
    const r = playDice(st, 10, badRng, { gameId: 'rb', dayKey: 'd1' });
    check('invalid rng rejected: ' + String(badRng), !r.ok && r.reason === 'invalid_rng' && r.state === st);
  }
}

// 닷 반례: 무효 난수면 주사위·뽑기 모두 무변경 거부 (클램프/대체값 금지)
// 재현: 잔액 200에서 RNG NaN 뽑기가 성공해 120으로 차감되던 버그.
{
  const BAD_ROLLS = [NaN, Infinity, -Infinity, 1, 1.0001, 2, -0.0001, -1,
    undefined, null, '0.5', {}, [], true, 0n];
  for (const bad of BAD_ROLLS) {
    const st = deepFreeze({
      silver: 200, winStreak: 3, pity: 7,
      daily: { d1: { dice: 2, gacha: 2 } }, processedIds: ['dice:old'],
    });
    const snapshot = JSON.stringify(st);
    const pull = pullGacha(st, seqRng([bad, 0]), { pullId: 'badpull', dayKey: 'd1' });
    check('invalid roll gacha rejected unchanged: ' + String(bad),
      !pull.ok && pull.reason === 'invalid_rng' && pull.state === st
      && pull.state.silver === 200 && pull.grade === undefined
      && pull.slot === undefined && JSON.stringify(st) === snapshot);
    const dice = playDice(st, 10, seqRng([bad, 0, 0, 0]), { gameId: 'baddice', dayKey: 'd1' });
    check('invalid roll dice rejected unchanged: ' + String(bad),
      !dice.ok && dice.reason === 'invalid_rng' && dice.state === st
      && dice.state.silver === 200 && dice.payout === undefined
      && dice.outcome === undefined && JSON.stringify(st) === snapshot);
    check('drawRng/gradeForRoll invalid is NaN/null: ' + String(bad),
      Number.isNaN(drawRng(() => bad)) && gradeForRoll(bad) === null);
  }
  // 어느 추첨 위치가 무효여도 거부 (주사위 4위치, 뽑기 2위치 전부)
  for (let pos = 0; pos < 4; pos++) {
    const st = deepFreeze(initialTavernState(200));
    const seq = [0.99, 0.99, 0, 0]; seq[pos] = NaN;
    const r = playDice(st, 10, seqRng(seq), { gameId: 'pos' + pos, dayKey: 'd1' });
    check('dice NaN at draw position ' + pos + ' rejected unchanged',
      !r.ok && r.reason === 'invalid_rng' && r.state === st
      && st.silver === 200 && st.processedIds.length === 0 && eq(st.daily, {}));
  }
  for (let pos = 0; pos < 2; pos++) {
    const st = deepFreeze({ silver: 200, winStreak: 0, pity: 5, daily: {}, processedIds: [] });
    const seq = [0, 0]; seq[pos] = Infinity;
    const r = pullGacha(st, seqRng(seq), { pullId: 'pos' + pos, dayKey: 'd1' });
    check('gacha Infinity at draw position ' + pos + ' rejected unchanged',
      !r.ok && r.reason === 'invalid_rng' && r.state === st
      && st.silver === 200 && st.pity === 5
      && st.processedIds.length === 0 && eq(st.daily, {}));
  }
  // 천장 확정 차례라도 무효 난수면 relic 지급 없이 거부, 천장 카운터 유지
  const pitySt = deepFreeze({
    silver: 200, winStreak: 0, pity: PITY_LIMIT - 1, daily: {}, processedIds: [],
  });
  const pityBad = pullGacha(pitySt, () => NaN, { pullId: 'pitybad', dayKey: 'd1' });
  check('pity-trigger pull with NaN rng rejected, no relic, pity kept',
    !pityBad.ok && pityBad.reason === 'invalid_rng' && pityBad.state === pitySt
    && pitySt.silver === 200 && pitySt.pity === PITY_LIMIT - 1);
  // {next()} 형식 무효값 + 예외를 던지는 RNG도 동일하게 거부
  const st = deepFreeze(initialTavernState(200));
  check('object rng NaN rejected unchanged',
    pullGacha(st, { next: () => NaN }, { pullId: 'objbad', dayKey: 'd1' }).state === st
    && playDice(st, 10, { next: () => 1 }, { gameId: 'objbad', dayKey: 'd1' }).state === st);
  const throwing = () => { throw new Error('rng broken'); };
  check('throwing rng rejected unchanged (dice+gacha)',
    playDice(st, 10, throwing, { gameId: 'throw', dayKey: 'd1' }).reason === 'invalid_rng'
    && pullGacha(st, throwing, { pullId: 'throw', dayKey: 'd1' }).reason === 'invalid_rng'
    && st.silver === 200 && st.processedIds.length === 0);
  // 거부된 ID는 원장에 남지 않으므로 같은 ID로 정상 재시도 가능
  const retryPull = pullGacha(st, seqRng([0, 0]), { pullId: 'objbad', dayKey: 'd1' });
  check('same pull id retry after invalid rng succeeds',
    retryPull.ok && retryPull.state.silver === 120);
  const retryDice = playDice(st, 10, seqRng(WIN), { gameId: 'throw', dayKey: 'd1' });
  check('same game id retry after invalid rng succeeds', retryDice.ok);
  // 경계 유효값: 0과 1 미만 최대 근접값은 정상 성공
  check('boundary rolls 0 and just-below-1 valid',
    drawRng(() => 0) === 0 && drawRng(() => 0.999999999) === 0.999999999
    && pullGacha(st, seqRng([0.999999999, 0]), { pullId: 'edge', dayKey: 'd1' }).ok
    && playDice(st, 10, seqRng([0.999999999, 0.999999999, 0, 0]),
      { gameId: 'edge', dayKey: 'd1' }).ok);
}

// 뽑기 등급 경계 + 부위
check('grade boundaries',
  gradeForRoll(0) === 'common' && gradeForRoll(0.6799) === 'common'
  && gradeForRoll(0.68) === 'fine' && gradeForRoll(0.9199) === 'fine'
  && gradeForRoll(0.92) === 'rare' && gradeForRoll(0.9899) === 'rare'
  && gradeForRoll(0.99) === 'relic' && gradeForRoll(0.9999) === 'relic');
{
  const st = deepFreeze(initialTavernState(10000));
  const rare = pullGacha(st, seqRng([0.95, 0.5]), { pullId: 'pr', dayKey: 'd1' });
  check('gacha rare pull + slot', rare.ok && rare.grade === 'rare' && rare.slot === 'armor'
    && rare.cost === PULL_COST && rare.state.silver === 10000 - PULL_COST);
  check('gacha success draws exactly 2', seqRng.calls === 2);
  const relic = pullGacha(st, seqRng([0.995, 0]), { pullId: 'prel', dayKey: 'd1' });
  check('natural relic slot is relic', relic.ok && relic.grade === 'relic' && relic.slot === 'relic');
}

// 뽑기 소수 은화 보존 + 잔액 부족 무변경
{
  const st = deepFreeze({ silver: 287.20896, winStreak: 0, pity: 7, daily: {}, processedIds: [] });
  const r = pullGacha(st, seqRng([0, 0]), { pullId: 'pf', dayKey: 'd1' });
  check('gacha fractional silver preserved',
    r.ok && r.state.silver === 287.20896 - PULL_COST && frac(r.state.silver));
  const exact = pullGacha(
    deepFreeze({ silver: PULL_COST + 0.20896, winStreak: 0, pity: 0, daily: {}, processedIds: [] }),
    seqRng([0, 0]), { pullId: 'pe', dayKey: 'd1' });
  check('gacha leaves fractional remainder', exact.ok && Math.abs(exact.state.silver - 0.20896) < 1e-9);
  const poor = deepFreeze({ silver: PULL_COST - 0.01, winStreak: 0, pity: 7, daily: {}, processedIds: [] });
  const rng = seqRng([0.99, 0]);
  const no = pullGacha(poor, rng, { pullId: 'pp', dayKey: 'd1' });
  check('gacha insufficient rejected, pity unchanged, no RNG',
    !no.ok && no.reason === 'insufficient_silver' && no.state === poor
    && no.state.pity === 7 && seqRng.calls === 0);
}

// 천장 경계: 직전(28→29 미확정) / 도달(29→확정+리셋) / 초과 오염값 리셋 / 자연 relic 리셋
{
  const mk = pity => deepFreeze({ silver: 10000, winStreak: 0, pity, daily: {}, processedIds: [] });
  const before = pullGacha(mk(PITY_LIMIT - 2), seqRng([0, 0]), { pullId: 'c1', dayKey: 'd1' });
  check('pity just before limit not forced',
    before.ok && before.grade === 'common' && !before.pityTriggered
    && before.pityAfter === PITY_LIMIT - 1 && before.state.pity === PITY_LIMIT - 1);
  const rng = seqRng([0, 0]); // 등급 추첨은 common이어도 천장 확정
  const hit = pullGacha(mk(PITY_LIMIT - 1), rng, { pullId: 'c2', dayKey: 'd1' });
  check('pity reached forces relic and resets',
    hit.ok && hit.grade === 'relic' && hit.slot === 'relic' && hit.pityTriggered
    && hit.pityAfter === 0 && hit.state.pity === 0);
  check('pity pull still draws exactly 2', seqRng.calls === 2);
  const over = pullGacha(mk(999), seqRng([0, 0]), { pullId: 'c3', dayKey: 'd1' });
  check('pity above limit self-heals via forced relic',
    over.ok && over.grade === 'relic' && over.state.pity === 0);
  const natural = pullGacha(mk(5), seqRng([0.995, 0]), { pullId: 'c4', dayKey: 'd1' });
  check('natural relic resets pity', natural.ok && natural.grade === 'relic'
    && !natural.pityTriggered && natural.state.pity === 0);
  const grown = pullGacha(mk(5), seqRng([0, 0]), { pullId: 'c5', dayKey: 'd1' });
  check('non-relic increments pity by 1', grown.ok && grown.state.pity === 6);
}

// 뽑기 멱등 + 일일 한도 경계 + ID/dayKey 누락
{
  const st0 = deepFreeze(initialTavernState(10000));
  const first = pullGacha(st0, seqRng([0, 0]), { pullId: 'pdup', dayKey: 'd1' });
  check('first pull ok', first.ok && first.state.pity === 1);
  const rng = seqRng([0.99, 0]);
  const again = pullGacha(deepFreeze(first.state), rng, { pullId: 'pdup', dayKey: 'd2' });
  check('duplicate pull id rejected across dayKeys, no double charge/pity',
    !again.ok && again.reason === 'duplicate_id' && again.state === first.state && seqRng.calls === 0);

  const capped = deepFreeze({
    silver: 10000, winStreak: 0, pity: 0,
    daily: { d1: { dice: 0, gacha: DAILY_GACHA_LIMIT - 1 } }, processedIds: [],
  });
  const last = pullGacha(capped, seqRng([0, 0]), { pullId: 'plast', dayKey: 'd1' });
  check('daily gacha limit-1 succeeds to limit',
    last.ok && last.state.daily.d1.gacha === DAILY_GACHA_LIMIT);
  const over = pullGacha(last.state, seqRng([0, 0]), { pullId: 'pover', dayKey: 'd1' });
  check('daily gacha limit reached rejected',
    !over.ok && over.reason === 'daily_limit' && over.state === last.state);
  check('pull missing id/dayKey rejected',
    pullGacha(st0, seqRng([0, 0]), { dayKey: 'd1' }).reason === 'missing_id'
    && pullGacha(st0, seqRng([0, 0]), { pullId: 'px' }).reason === 'missing_day_key');
}

// 입력 무변경 종합: frozen state에서 성공/거부 모두 동작, 원본 원장/일일 불변
{
  const st = deepFreeze({
    silver: 1000, winStreak: 1, pity: 2,
    daily: { d1: { dice: 1, gacha: 1 } }, processedIds: ['dice:old'],
  });
  const snapshot = JSON.stringify(st);
  const win = playDice(st, 10, seqRng(WIN), { gameId: 'new', dayKey: 'd1' });
  const pull = pullGacha(st, seqRng([0, 0]), { pullId: 'new', dayKey: 'd1' });
  check('frozen input success paths work', win.ok && pull.ok);
  check('input state deep-unchanged', JSON.stringify(st) === snapshot);
  check('returned ledgers are copies',
    win.state.processedIds !== st.processedIds && win.state.daily !== st.daily
    && win.state.daily.d1 !== st.daily.d1 && eq(st.processedIds, ['dice:old']));
}

console.log(`rpg_tavern_gamble_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
