// world_boss_schedule.js 단위 테스트 (블록27, MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_world_boss_schedule_test.js
import {
  TURN_SCHEDULE, TIME_SCHEDULE, WORLD_BOSSES, getWorldBoss, bossForCycle,
  invasionAtTurn, invasionAtTime, invasionSchedule, createInvasion, invasionWindow,
  applyInvasionHit as rawHit, recordSupportContribution as rawSupport,
  SUPPORT_CONTRIBUTION_CAP, SUPPORT_TOTAL_CAP,
  applyGateDamage as rawGate, expireInvasion as rawExpire,
  contributionTier, MIN_REWARD_CONTRIBUTION, effectiveContribution,
  claimDefenseReward, validateWorldBossData, drawRng,
} from '../src/rpg/world_boss_schedule.js';

// 기존 시나리오용 헬퍼: 고유 actionId와 구간 내 시계(턴31/시각0), 종료는
// 실제 종료 턴41/시각1시간을 자동으로 넣는다. 중복·시계 반례는 raw*로 직접 호출.
let actionSeq = 0;
const withAction = (state, opts = {}) => ({
  actionId: `test-action-${actionSeq += 1}`,
  ...(state && state.mode === 'time' ? { nowMs: 0 } : { turn: 31 }),
  ...opts,
});
const applyInvasionHit = (state, dmg, opts) => rawHit(state, dmg, withAction(state, opts));
const recordSupportContribution = (state, pts, opts) => rawSupport(state, pts, withAction(state, opts));
const applyGateDamage = (state, dmg, opts) => rawGate(state, dmg, withAction(state, opts));
const expireInvasion = (state, opts) => rawExpire(state, opts
  ?? (state && state.mode === 'time' ? { nowMs: 60 * 60 * 1000 } : { turn: 41 }));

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

// 닷 반례: 동일 지원 행동 14번 제출 — 중복 차단 + 총량 상한 + 종료 판정 연결
{
  // (1) 같은 actionId 14번: 첫 1회만 인정, 보스 체력 9000 그대로, 기여 300뿐
  let st = createInvasion(invasionAtTurn(31));
  check('window fields turn', st.startsAtTurn === 31 && st.endsAtTurn === 41
    && invasionAtTurn(31).startTurn === 31 && invasionAtTurn(31).endTurn === 41
    && invasionAtTurn(71).endTurn === 81 && invasionWindow('turn', 1).endTurn === 81);
  let first = null; let dups = 0;
  for (let i = 0; i < 14; i += 1) {
    const r = rawSupport(st, SUPPORT_CONTRIBUTION_CAP, { actionId: 'support-1', turn: 31 });
    if (i === 0) first = r;
    else if (!r.ok && r.reason === 'duplicate_action' && r.contributionGained === 0 && r.state === st) dups += 1;
    st = r.state;
  }
  check('same support action x14 only once', first.contributionGained === 300 && dups === 13);
  check('dup support hp/contribution', st.hp === 9000 && st.contribution === 300
    && st.supportContribution === 300 && effectiveContribution(st) === 300);
  // 구간 안 종료 시도(턴31/40)·시계 없음·다른 모드 시계로는 생존 종료 불가
  check('expire at spawn turn blocked', rawExpire(st, { turn: 31 }).reason === 'not_ended'
    && rawExpire(st, { turn: 31 }).state === st);
  check('expire last active turn blocked', rawExpire(st, { turn: 40 }).reason === 'not_ended');
  check('expire without clock blocked', rawExpire(st).reason === 'missing_clock'
    && rawExpire(st, {}).reason === 'missing_clock');
  check('expire wrong-mode clock blocked', rawExpire(st, { nowMs: 999999999 }).reason === 'missing_clock');
  let calls = 0;
  const earlyClaim = claimDefenseReward(rawExpire(st, { turn: 40 }).state,
    { rng: () => { calls += 1; return 0; } });
  check('early expire cannot claim', !earlyClaim.ok && earlyClaim.reason === 'not_resolved' && calls === 0);
  // 실제 종료 턴41에서만 생존 종료, 등급은 브론즈(전설 아님), 은화 249
  const ended = rawExpire(st, { turn: 41 });
  check('expire at end turn survived', ended.ok && ended.state.outcome === 'survived'
    && ended.state.resolvedAtTurn === 41);
  const claim = claimDefenseReward(ended.state, { rng: () => 0.99 });
  check('dup support reward not legend', claim.ok && claim.reward.tierId === 'bronze'
    && claim.reward.silver === 249);

  // (2) 서로 다른 actionId·플레이어로 14번 반복해도 총량 상한 1000에서 멈춤
  let st2 = createInvasion(invasionAtTurn(31));
  const gains = [];
  for (let i = 0; i < 14; i += 1) {
    const r = rawSupport(st2, SUPPORT_CONTRIBUTION_CAP,
      { actionId: `support-${i}`, turn: 31 + (i % 10), playerId: `p${i}` });
    gains.push(r.contributionGained);
    if (i >= 4) check(`support cap reached #${i}`, !r.ok && r.reason === 'support_cap_reached' && r.state === st2);
    st2 = r.state;
  }
  check('support total capped gains', JSON.stringify(gains.slice(0, 4)) === '[300,300,300,100]'
    && gains.slice(4).every((g) => g === 0));
  check('support-only total/hp', st2.hp === 9000 && st2.contribution === SUPPORT_TOTAL_CAP
    && st2.supportContribution === SUPPORT_TOTAL_CAP && SUPPORT_TOTAL_CAP < 1500);
  const claim2 = claimDefenseReward(rawExpire(st2, { turn: 41 }).state, { rng: () => 0.99 });
  check('support-only reward silver tier max', claim2.ok && claim2.reward.tierId === 'silver'
    && claim2.reward.silver === 570);
  // 총량 필드만 부풀려도 유효 기여도는 구성 요소 상한으로 눌린다
  const inflated = { ...rawExpire(st2, { turn: 41 }).state, contribution: 4200 };
  check('inflated contribution capped in claim', effectiveContribution(inflated) === SUPPORT_TOTAL_CAP
    && claimDefenseReward(inflated, { rng: () => 0.99 }).reward.tierId === 'silver');

  // (3) actionId 없음/중복(피해·성문·행동 종류 교차) 차단, 상태 무변경
  const s0 = createInvasion(invasionAtTurn(31));
  check('missing action id support', rawSupport(s0, 300, { turn: 31 }).reason === 'missing_action_id'
    && rawSupport(s0, 300, { turn: 31 }).state === s0);
  check('missing action id hit/gate', rawHit(s0, 100, { turn: 31 }).reason === 'missing_action_id'
    && rawGate(s0, 100, { turn: 31 }).reason === 'missing_action_id');
  const hit1 = rawHit(s0, 1000, { actionId: 'hit-1', turn: 32 });
  const hitDup = rawHit(hit1.state, 1000, { actionId: 'hit-1', turn: 33 });
  check('duplicate hit blocked', !hitDup.ok && hitDup.reason === 'duplicate_action'
    && hitDup.state === hit1.state && hit1.state.hp === 8000 && hit1.state.contribution === 1000);
  check('action id reuse across types blocked',
    rawSupport(hit1.state, 300, { actionId: 'hit-1', turn: 33 }).reason === 'duplicate_action'
    && rawGate(hit1.state, 100, { actionId: 'hit-1', turn: 33 }).reason === 'duplicate_action');
  // 행동 시계: 구간 전/후/없음/다른 모드 차단
  check('action before window blocked', rawHit(s0, 100, { actionId: 'a1', turn: 30 }).reason === 'not_started');
  check('action at end turn blocked', rawHit(s0, 100, { actionId: 'a2', turn: 41 }).reason === 'event_ended'
    && rawSupport(s0, 100, { actionId: 'a3', turn: 41 }).reason === 'event_ended');
  check('action without clock blocked', rawHit(s0, 100, { actionId: 'a4' }).reason === 'missing_clock'
    && rawHit(s0, 100, { actionId: 'a5', nowMs: 0 }).reason === 'missing_clock');
  check('action last turn ok', rawHit(s0, 100, { actionId: 'a6', turn: 40 }).ok);

  // (4) 시간 모드: 종료 시각 전 expire 차단, 종료 시각에 생존, 구간 후 행동 차단
  const t0 = createInvasion(invasionAtTime(0));
  check('window fields time', t0.startsAtMs === 0 && t0.endsAtMs === H
    && invasionAtTime(0).endMs === H);
  const tSup = rawSupport(t0, 300, { actionId: 't-support', nowMs: H - 1 });
  check('time support in window', tSup.ok && tSup.state.contribution === 300);
  check('time expire before end blocked', rawExpire(tSup.state, { nowMs: H - 1 }).reason === 'not_ended'
    && rawExpire(tSup.state, { turn: 41 }).reason === 'missing_clock');
  check('time action at end blocked',
    rawSupport(tSup.state, 300, { actionId: 't-late', nowMs: H }).reason === 'event_ended');
  const tEnded = rawExpire(tSup.state, { nowMs: H });
  check('time expire at end survived', tEnded.ok && tEnded.state.outcome === 'survived'
    && tEnded.state.resolvedAtMs === H
    && claimDefenseReward(tEnded.state, { rng: () => 0.99 }).reward.tierId === 'bronze');

  // (5) 조작 일정/종료 결과 위조 차단
  check('crafted schedule mismatch null',
    createInvasion({ ...invasionAtTurn(31), eventId: 'world_boss_turn_9' }) === null
    && createInvasion({ ...invasionAtTurn(31), boss: bossForCycle(1) }) === null);
  const forgedSurvived = { ...applyInvasionHit(s0, 2000).state, status: 'defended', outcome: 'survived' };
  check('forged survived without end clock blocked',
    claimDefenseReward(forgedSurvived, { rng: () => 0 }).reason === 'not_resolved');
  const forgedSlain = { ...applyInvasionHit(s0, 2000).state, status: 'defended', outcome: 'slain' };
  check('forged slain with hp left blocked',
    claimDefenseReward(forgedSlain, { rng: () => 0 }).reason === 'not_resolved');
}

console.log(`rpg_world_boss_schedule_test: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
