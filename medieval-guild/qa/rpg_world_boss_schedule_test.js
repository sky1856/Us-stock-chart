// world_boss_schedule.js 단위 테스트 (블록27, MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_world_boss_schedule_test.js
import {
  TURN_SCHEDULE, TIME_SCHEDULE, WORLD_BOSSES, getWorldBoss, bossForCycle,
  invasionAtTurn, invasionAtTime, invasionSchedule, createInvasion,
  applyInvasionHit, recordSupportContribution, SUPPORT_CONTRIBUTION_CAP,
  applyGateDamage, expireInvasion, contributionTier, MIN_REWARD_CONTRIBUTION,
  claimDefenseReward, validateWorldBossData, drawRng,
} from '../src/rpg/world_boss_schedule.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}

// 데이터 무결성
check('data valid', validateWorldBossData().length === 0);
check('bosses exist', WORLD_BOSSES.length === 3 && getWorldBoss('abyss_siege_beast').name === '심연의 공성괴수');
check('unknown boss null', getWorldBoss('nope') === null);
check('boss rotation', bossForCycle(0).id !== bossForCycle(1).id
  && bossForCycle(3).id === bossForCycle(0).id);
check('boss hp scales capped', bossForCycle(10).maxHp > bossForCycle(0).maxHp
  && bossForCycle(1000).maxHp === Math.round(WORLD_BOSSES[1000 % 3].baseHp * 1.5));
check('negative cycle clamped', bossForCycle(-5).cycleIndex === 0);

// 턴 경계: 40턴 주기, 31~40턴 활성(시작 포함·종료 제외), 26~30턴 예고
check('turn schedule consts', TURN_SCHEDULE.cycleTurns === 40 && TURN_SCHEDULE.durationTurns === 10);
check('turn 1 idle', invasionAtTurn(1).phase === 'idle' && !invasionAtTurn(1).active);
check('turn 25 idle before warning', invasionAtTurn(25).phase === 'idle');
check('turn 26 warning start', invasionAtTurn(26).phase === 'warning' && invasionAtTurn(26).startsIn === 5);
check('turn 30 warning last', invasionAtTurn(30).phase === 'warning' && invasionAtTurn(30).startsIn === 1);
check('turn 31 active start inclusive', invasionAtTurn(31).active && invasionAtTurn(31).endsIn === 10);
check('turn 40 active last', invasionAtTurn(40).active && invasionAtTurn(40).endsIn === 1);
check('turn 41 end exclusive idle', !invasionAtTurn(41).active && invasionAtTurn(41).phase === 'idle');
check('turn 71 next cycle active', invasionAtTurn(71).active && invasionAtTurn(71).cycleIndex === 1);
check('turn event ids differ per cycle', invasionAtTurn(31).eventId !== invasionAtTurn(71).eventId);
check('turn idle startsIn', invasionAtTurn(41).startsIn === 30);
check('turn fractional floored', invasionAtTurn(31.9).active && invasionAtTurn(30.9).phase === 'warning');
// 음수/0/NaN 턴은 미등장
check('turn 0 invalid', !invasionAtTurn(0).active && invasionAtTurn(0).reason === 'invalid_turn');
check('turn negative invalid', !invasionAtTurn(-40).active);
check('turn NaN invalid', !invasionAtTurn(NaN).active && invasionAtTurn(NaN).eventId === null);

// 시간 경계: 6시간 주기, 첫 1시간 활성(시작 포함·종료 제외), 30분 전 예고
const H = 60 * 60 * 1000;
check('time 0 active start inclusive', invasionAtTime(0).active && invasionAtTime(0).endsIn === H);
check('time just before end active', invasionAtTime(H - 1).active);
check('time end exclusive idle', !invasionAtTime(H).active && invasionAtTime(H).phase === 'idle');
check('time warning start', invasionAtTime(6 * H - 30 * 60 * 1000).phase === 'warning');
check('time before warning idle', invasionAtTime(6 * H - 30 * 60 * 1000 - 1).phase === 'idle');
check('time next cycle active', invasionAtTime(6 * H).active && invasionAtTime(6 * H).cycleIndex === 1);
check('time event ids differ', invasionAtTime(0).eventId !== invasionAtTime(6 * H).eventId);
check('time negative invalid', !invasionAtTime(-1).active && invasionAtTime(-1).reason === 'invalid_time');
check('time NaN invalid', !invasionAtTime(NaN).active);

// 통합 판정: 턴 우선(시계 조작 무효), 턴 없으면 시간 보조, 둘 다 없으면 미등장
check('turn wins over time', invasionSchedule({ turn: 1, nowMs: 0 }).active === false
  && invasionSchedule({ turn: 1, nowMs: 0 }).mode === 'turn');
check('turn active wins over idle time', invasionSchedule({ turn: 31, nowMs: 2 * H }).active === true);
check('time fallback', invasionSchedule({ nowMs: 0 }).active === true
  && invasionSchedule({ nowMs: 0 }).mode === 'time');
check('invalid turn falls back to time', invasionSchedule({ turn: -1, nowMs: 0 }).active === true);
check('no clock idle', invasionSchedule({}).active === false && invasionSchedule({}).reason === 'no_clock');
check('no args idle', invasionSchedule().active === false);

// 미등장 차단: idle/예고 일정으로는 침공 상태 생성 불가, 보상도 차단 + rng 미소비
check('create from idle null', createInvasion(invasionAtTurn(1)) === null);
check('create from warning null', createInvasion(invasionAtTurn(28)) === null);
check('create from null null', createInvasion(null) === null);
{
  let calls = 0;
  const counting = () => { calls += 1; return 0; };
  const r = claimDefenseReward(null, { rng: counting });
  check('reward not spawned blocked', !r.ok && r.reason === 'not_spawned' && r.reward === null);
  check('not spawned does not consume rng', calls === 0);
  check('hit not spawned blocked', applyInvasionHit(null, 1000).reason === 'not_spawned');
  check('support not spawned blocked', recordSupportContribution(null, 100).reason === 'not_spawned');
  check('gate damage not spawned blocked', applyGateDamage(null, 100).reason === 'not_spawned');
  check('expire not spawned blocked', expireInvasion(null).reason === 'not_spawned');
  check('fake state blocked', claimDefenseReward({ eventId: 'x', bossId: 'nope', status: 'defended', outcome: 'slain', contribution: 99999 }).reason === 'not_spawned');
}

// 활성 침공: 기여도 기록, 입력 불변, 음수/NaN 클램프, 오버킬 기여 상한
{
  const s0 = createInvasion(invasionAtTurn(31));
  check('create active state', s0.status === 'active' && s0.hp === s0.maxHp && s0.contribution === 0);
  const r1 = applyInvasionHit(s0, 1000, { playerId: 'a' });
  check('hit contribution', r1.dealt === 1000 && r1.state.contribution === 1000
    && r1.state.contributions.a === 1000 && r1.state.hp === s0.maxHp - 1000);
  check('input state unchanged', s0.hp === s0.maxHp && s0.contribution === 0);
  check('negative damage clamped', applyInvasionHit(s0, -500).dealt === 0
    && applyInvasionHit(s0, -500).state.contribution === 0);
  check('NaN damage clamped', applyInvasionHit(s0, NaN).dealt === 0);
  const over = applyInvasionHit(s0, s0.maxHp * 10);
  check('overkill contribution capped at hp', over.dealt === s0.maxHp && over.state.contribution === s0.maxHp);
  check('overkill slays', over.defeated && over.state.status === 'defended' && over.state.outcome === 'slain');
  check('hit after resolved blocked', applyInvasionHit(over.state, 100).reason === 'already_resolved');
}

// 지원 기여: 상한, 음수 클램프, 체력 무변경
{
  const s0 = createInvasion(invasionAtTurn(31));
  const r = recordSupportContribution(s0, 99999);
  check('support capped', r.contributionGained === SUPPORT_CONTRIBUTION_CAP && r.state.hp === s0.maxHp);
  check('support negative clamped', recordSupportContribution(s0, -100).contributionGained === 0);
  check('support NaN clamped', recordSupportContribution(s0, NaN).contributionGained === 0);
}

// 성문 함락 = 방어 실패, 이후 행동 차단
{
  const s0 = createInvasion(invasionAtTurn(31));
  const hit = applyInvasionHit(s0, 2000).state;
  const fallen = applyGateDamage(hit, 99999);
  check('gate fallen failed', fallen.gateFallen && fallen.state.status === 'failed'
    && fallen.state.outcome === 'gate_fallen' && fallen.state.gateHp === 0);
  check('gate negative clamped', applyGateDamage(s0, -100).dealt === 0 && applyGateDamage(s0, -100).state.gateHp === s0.gateHp);
  check('hit after gate fallen blocked', applyInvasionHit(fallen.state, 100).reason === 'already_resolved');
  // 실패해도 최소 기여 충족 시 위로 보상(25%), 중복 차단
  const claim = claimDefenseReward(fallen.state, { rng: () => 0.99 });
  check('failed consolation reward', claim.ok && claim.reward.scale === 0.25 && claim.reward.silver > 0);
  const again = claimDefenseReward(claim.state, { rng: () => 0.99 });
  check('duplicate claim blocked', !again.ok && again.reason === 'already_claimed' && again.reward === null);
}

// 구간 종료: 성문 생존 = 방어 성공(60%), 멱등, 미종료 보상 차단 + rng 미소비
{
  const s0 = createInvasion(invasionAtTurn(31));
  let calls = 0;
  const early = claimDefenseReward(applyInvasionHit(s0, 2000).state, { rng: () => { calls += 1; return 0; } });
  check('reward before resolve blocked', !early.ok && early.reason === 'not_resolved');
  check('not resolved does not consume rng', calls === 0);
  const survived = expireInvasion(applyInvasionHit(s0, 2000).state);
  check('expire survived defended', survived.state.status === 'defended' && survived.state.outcome === 'survived');
  check('expire idempotent', expireInvasion(survived.state).state === survived.state);
  const claim = claimDefenseReward(survived.state, { rng: () => 0.99 });
  check('survived reward 60pct', claim.ok && claim.reward.scale === 0.6);
}

// 기여 부족/음수 기여도: 보상 차단, 주장값으로 우회 불가
{
  const s0 = createInvasion(invasionAtTurn(31));
  const low = expireInvasion(applyInvasionHit(s0, MIN_REWARD_CONTRIBUTION - 1).state).state;
  check('insufficient contribution blocked',
    claimDefenseReward(low, { rng: () => 0 }).reason === 'insufficient_contribution');
  check('claimed contribution cannot bypass',
    claimDefenseReward(low, { rng: () => 0, contribution: 999999 }).reason === 'insufficient_contribution');
  const exact = expireInvasion(applyInvasionHit(s0, MIN_REWARD_CONTRIBUTION).state).state;
  check('exact minimum contribution rewarded', claimDefenseReward(exact, { rng: () => 0.99 }).ok);
  check('tier negative null', contributionTier(-100) === null && contributionTier(NaN) === null);
  check('tier boundaries', contributionTier(99) === null && contributionTier(100).id === 'bronze'
    && contributionTier(500).id === 'silver' && contributionTier(1500).id === 'gold'
    && contributionTier(4000).id === 'legend');
}

// 격파 보상: 등급·은화·아이템 추첨, RNG 양쪽 동일, rng 없으면 아이템 없음
{
  const s0 = createInvasion(invasionAtTurn(31));
  const slain = applyInvasionHit(s0, s0.maxHp).state; // 기여 = maxHp(9000) -> legend
  const fn = claimDefenseReward(slain, { rng: () => 0.01 });
  const obj = claimDefenseReward(slain, { rng: { next: () => 0.01 } });
  check('slain full reward', fn.ok && fn.reward.scale === 1 && fn.reward.tierId === 'legend');
  check('rng both forms same reward', fn.reward.silver === obj.reward.silver
    && fn.reward.itemTier === obj.reward.itemTier && fn.reward.itemTier === 'legendary');
  const noRng = claimDefenseReward(slain, {});
  check('no rng silver only', noRng.ok && noRng.reward.silver === fn.reward.silver && noRng.reward.itemTier === null);
  const lose = claimDefenseReward(slain, { rng: () => 0.99 });
  check('item roll lose', lose.ok && lose.reward.itemTier === null);
  // 중복 수령: 같은 이벤트 재요청 차단 + rng 미소비 + 상태 무변경
  let calls = 0;
  const dup = claimDefenseReward(fn.state, { rng: () => { calls += 1; return 0; } });
  check('duplicate slain claim blocked', !dup.ok && dup.reason === 'already_claimed' && dup.state === fn.state);
  check('duplicate does not consume rng', calls === 0);
  check('claimed ledger recorded', fn.state.claimedEventIds.includes(s0.eventId) && fn.state.rewardClaimed);
}

// drawRng 양쪽 호환·클램프
check('drawRng function', drawRng(() => 0.5) === 0.5);
check('drawRng engine object', drawRng({ next: () => 0.5 }) === 0.5);
check('drawRng missing null', drawRng(undefined) === null && drawRng({}) === null);
check('drawRng clamps', drawRng(() => 1) < 1 && drawRng(() => -1) === 0);
check('drawRng NaN null', drawRng(() => NaN) === null);

console.log(`rpg_world_boss_schedule_test: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
