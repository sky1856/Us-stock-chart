// act_journey_log.js 단위 테스트 (MUSE, Y 모듈) — node 실행 전용.
// 실행: node medieval-guild/qa/rpg_act_journey_log_test.js
import {
  ACT_JOURNEY_LOG_VERSION, BOSS_CLEAR_TIMER_KIND,
  JOURNEY_ACTS, JOURNEY_BOSSES, JOURNEY_WAYPOINTS, JOURNEY_MILESTONES,
  canonicalBossId, getJourneyBoss, getJourneyWaypoint, getJourneyMilestone,
  journeyGrantId, createJourneyLogState, normalizeJourneyLogState,
  serializeJourneyLogState, deserializeJourneyLogState,
  deriveJourneyProgress, getJourneyLog,
  claimJourneyMilestone, claimEligibleJourneyMilestones,
  validateJourneyLogData,
} from '../src/rpg/act_journey_log.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const deepFreeze = (o) => {
  if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); }
  return o;
};

// 데이터 무결성
check('validate data ok', validateJourneyLogData().ok);
check('acts 1-4', eq(JOURNEY_ACTS.map((a) => a.act), [1, 2, 3, 4]));
check('bosses 4 waypoints 15', JOURNEY_BOSSES.length === 4 && JOURNEY_WAYPOINTS.length === 15);
check('milestones 20 unique titles',
  JOURNEY_MILESTONES.length === 20
  && new Set(JOURNEY_MILESTONES.map((m) => m.titleId)).size === 20);
check('boss alias canonical',
  canonicalBossId('boss_andariel') === 'act1_corruption_queen'
  && canonicalBossId('act4_azgoras') === 'act4_azgoras'
  && canonicalBossId('nope') === null && canonicalBossId(42) === null);
check('getters unknown null',
  getJourneyBoss('nope') === null && getJourneyWaypoint(null) === null
  && getJourneyMilestone('nope') === null);
check('grant id canonical',
  journeyGrantId('journey_kills_100') === 'journey-milestone:journey_kills_100');

// 빈 source / 빈 상태
{
  const s = createJourneyLogState();
  check('create state', eq(s, { version: ACT_JOURNEY_LOG_VERSION, claimed: [] }));
  const view = getJourneyLog(s, undefined);
  check('empty view ok grants empty', view.ok && eq(view.grants, []));
  check('empty totals zero',
    view.view.totals.kills === 0 && view.view.totals.bossesDefeated === 0
    && view.view.totals.fastestBossClearMs === null
    && view.view.eligibleMilestoneIds.length === 0);
  check('serialize roundtrip',
    eq(deserializeJourneyLogState(serializeJourneyLogState(s)), s));
}

// 기존 완료 기록 읽기: M 상태 + R defeatRecord + 전투/유니크/타이머
const fullSource = () => ({
  combatRecords: [
    { recordId: 'combat:1', act: 1, kills: 120, maxCombo: 12 },
    { recordId: 'combat:2', act: 2, kills: 900, maxCombo: 30 },
    { recordId: 'combat:1', act: 1, kills: 120, maxCombo: 12 }, // 재전송
  ],
  defeatRecords: [{
    schema: 'act_boss_defeat_record_v1',
    receiptId: 'act-boss-defeat:enc1:act1_corruption_queen',
    encounterId: 'enc1', bossId: 'act1_corruption_queen', act: 1,
    settledByR: false,
  }],
  bossDefeats: [{ recordId: 'boss-record:duriel:1', bossId: 'boss_duriel' }],
  waypointState: {
    version: 1, silver: 123.45, inventory: {},
    currentWaypointId: 'act1_cold_plains',
    unlockedWaypoints: ['act1_rogue_encampment', 'act1_cold_plains', 'act1_dark_wood', 'act1_monastery'],
    defeatedBosses: ['boss_andariel'],
    ledger: [
      { seq: 1, type: 'unlock_waypoint', waypointId: 'act1_rogue_encampment', basisId: 'start', cost: 0 },
      { seq: 2, type: 'boss_defeat', bossId: 'boss_andariel', recordId: 'boss:boss_andariel' },
    ],
  },
  waypointDiscoveries: [
    { recordId: 'wp:lut', waypointId: 'act2_lut_gholein' },
    'act2_lut_gholein', // 같은 발견 재전송
  ],
  uniqueAcquisitions: [
    { dropId: 'drop:1', uniqueId: 'unique_salt_blade', act: 1 },
    { dropId: 'drop:2', uniqueId: 'unique_salt_blade', act: 2 }, // 같은 유니크 재획득
    { dropId: 'drop:1', uniqueId: 'unique_salt_blade', act: 1 }, // 같은 drop 재전송
    { dropId: 'drop:3', uniqueId: 'unique_ash_ring' },
  ],
  bossClearTimers: [
    {
      timerRecordId: 'timer:1', kind: BOSS_CLEAR_TIMER_KIND,
      bossId: 'boss_andariel', elapsedMs: 45000.5,
      receiptId: 'act-boss-defeat:enc1:act1_corruption_queen',
    },
    {
      timerRecordId: 'timer:2', kind: BOSS_CLEAR_TIMER_KIND,
      bossId: 'act2_sand_lord', elapsedMs: 90000,
      receiptId: 'boss-record:duriel:1',
    },
    { // 같은 타이머 재전송
      timerRecordId: 'timer:1', kind: BOSS_CLEAR_TIMER_KIND,
      bossId: 'boss_andariel', elapsedMs: 45000.5,
      receiptId: 'act-boss-defeat:enc1:act1_corruption_queen',
    },
  ],
});
{
  const derived = deriveJourneyProgress(fullSource());
  check('derive ok', derived.ok);
  const t = derived.progress.totals;
  check('kills deduped by recordId', t.kills === 1020);
  check('max combo', t.maxCombo === 30);
  check('bosses canonical dedupe (R+M same boss once)', t.bossesDefeated === 2);
  check('waypoints from M state + discoveries dedupe', t.waypointsDiscovered === 5);
  check('unique codex distinct, acquisitions by dropId',
    t.uniquesDiscovered === 2 && t.uniqueAcquisitions === 3);
  check('unknown act unique listed', eq(t.unknownActUniques, ['unique_ash_ring']));
  check('fastest timer only, decimal preserved', t.fastestBossClearMs === 45000.5);
  const act1 = derived.progress.acts[0];
  check('act1 complete (boss + all waypoints)', act1.actComplete === true);
  check('act1 uniques', eq(act1.uniquesDiscovered, ['unique_salt_blade']));
  check('actsCompleted 1', t.actsCompleted === 1);
}

// 조회는 지급하지 않는다 (반복 조회·재접속 포함)
{
  const s = createJourneyLogState();
  const src = fullSource();
  const v1 = getJourneyLog(s, src);
  const v2 = getJourneyLog(deserializeJourneyLogState(serializeJourneyLogState(s)), src);
  check('view grants always empty', eq(v1.grants, []) && eq(v2.grants, []));
  check('view eligible listed, titles not yet owned',
    v1.view.eligibleMilestoneIds.includes('journey_kills_100')
    && v1.view.titles.length === 0);
  check('view does not mutate state', eq(s, createJourneyLogState()));
}

// 마일스톤 1회 지급 + 재청구/재로드 재지급 금지
{
  const src = fullSource();
  let s = createJourneyLogState();
  const first = claimJourneyMilestone(s, src, 'journey_kills_100');
  check('claim ok grant once',
    first.ok && !first.duplicate && first.grants.length === 1
    && first.grants[0].grantId === 'journey-milestone:journey_kills_100'
    && first.reward.silver === getJourneyMilestone('journey_kills_100').rewardSilver);
  s = first.state;
  const again = claimJourneyMilestone(s, src, 'journey_kills_100');
  check('reclaim duplicate no reward',
    again.ok && again.duplicate && eq(again.grants, []) && again.reward === null);
  const reloaded = deserializeJourneyLogState(serializeJourneyLogState(s));
  const afterReload = claimJourneyMilestone(reloaded, src, 'journey_kills_100');
  check('reconnect reclaim no reward',
    afterReload.duplicate && eq(afterReload.grants, []));
  const view = getJourneyLog(reloaded, src);
  check('title owned after claim',
    view.view.titles.length === 1
    && view.view.titles[0].titleId === 'title_salt_hunter');
  check('claimed status in view',
    view.view.milestones.find((m) => m.milestoneId === 'journey_kills_100').status === 'claimed');
  // source 기록이 사라져도 칭호 유지 + 재지급 없음
  const shrunk = claimJourneyMilestone(reloaded, {}, 'journey_kills_100');
  check('source shrink keeps claim, no regrant', shrunk.duplicate && eq(shrunk.grants, []));
}

// 일괄 청구: 달성분 전부 1회, 두 번째는 0건
{
  const src = fullSource();
  const all = claimEligibleJourneyMilestones(createJourneyLogState(), src);
  check('claim eligible ok', all.ok && all.grants.length > 0);
  const ids = all.grants.map((g) => g.milestoneId);
  check('eligible includes speed 60s not 30s',
    ids.includes('journey_speed_60s') && !ids.includes('journey_speed_30s'));
  check('eligible includes boss2/waypoints5/combo25',
    ids.includes('journey_boss_2') && ids.includes('journey_waypoints_5')
    && ids.includes('journey_combo_25'));
  check('grantIds unique',
    new Set(all.grants.map((g) => g.grantId)).size === all.grants.length);
  const second = claimEligibleJourneyMilestones(
    deserializeJourneyLogState(serializeJourneyLogState(all.state)), src,
  );
  check('second bulk claim zero grants', second.ok && eq(second.grants, []));
  const view = getJourneyLog(all.state, src);
  check('no eligible left after bulk', view.view.eligibleMilestoneIds.length === 0);
}

// 미달성/미지 마일스톤 거부, 상태 무변경
{
  const s = createJourneyLogState();
  const notYet = claimJourneyMilestone(s, {}, 'journey_kills_100');
  check('not reached rejected', !notYet.ok && notYet.reason === 'milestone_not_reached'
    && eq(notYet.state, s) && eq(notYet.grants, []));
  const unknown = claimJourneyMilestone(s, {}, 'nope');
  check('unknown milestone rejected', !unknown.ok && unknown.reason === 'unknown_milestone');
  const speedNoTimer = claimJourneyMilestone(s, {
    bossDefeats: ['boss_andariel'],
  }, 'journey_speed_120s');
  check('boss defeat without timer record: no speed milestone',
    !speedNoTimer.ok && speedNoTimer.reason === 'milestone_not_reached'
    && speedNoTimer.metricValue === null);
}

// 타이머 경계: 프레임 환산·격파 없는 타이머·receipt 불일치 거부
{
  const base = { bossDefeats: [{ receiptId: 'r1', bossId: 'boss_andariel' }] };
  const frameTimer = deriveJourneyProgress({
    ...base,
    bossClearTimers: [{
      timerRecordId: 't1', kind: BOSS_CLEAR_TIMER_KIND, bossId: 'boss_andariel',
      elapsedMs: 1000, frameCount: 60, fps: 60,
    }],
  });
  check('frame-derived timer rejected', !frameTimer.ok);
  const noKind = deriveJourneyProgress({
    ...base,
    bossClearTimers: [{ timerRecordId: 't1', bossId: 'boss_andariel', elapsedMs: 1000 }],
  });
  check('timer without kind rejected', !noKind.ok);
  const noDefeat = deriveJourneyProgress({
    bossClearTimers: [{
      timerRecordId: 't1', kind: BOSS_CLEAR_TIMER_KIND,
      bossId: 'boss_andariel', elapsedMs: 1000,
    }],
  });
  check('timer without boss defeat rejected', !noDefeat.ok);
  const badReceipt = deriveJourneyProgress({
    ...base,
    bossClearTimers: [{
      timerRecordId: 't1', kind: BOSS_CLEAR_TIMER_KIND, bossId: 'boss_andariel',
      elapsedMs: 1000, receiptId: 'forged',
    }],
  });
  check('timer receipt mismatch rejected', !badReceipt.ok);
  for (const elapsedMs of [0, -1, NaN, Infinity, '1000', 86400001]) {
    const bad = deriveJourneyProgress({
      ...base,
      bossClearTimers: [{
        timerRecordId: 't1', kind: BOSS_CLEAR_TIMER_KIND,
        bossId: 'boss_andariel', elapsedMs,
      }],
    });
    check(`invalid elapsedMs ${String(elapsedMs)} rejected`, !bad.ok);
  }
  const conflict = deriveJourneyProgress({
    ...base,
    bossClearTimers: [
      { timerRecordId: 't1', kind: BOSS_CLEAR_TIMER_KIND, bossId: 'boss_andariel', elapsedMs: 1000 },
      { timerRecordId: 't1', kind: BOSS_CLEAR_TIMER_KIND, bossId: 'boss_andariel', elapsedMs: 999 },
    ],
  });
  check('same timer id different elapsed conflict', !conflict.ok);
  // 정확히 임계값 경계
  const exact = claimJourneyMilestone(createJourneyLogState(), {
    bossDefeats: ['boss_andariel'],
    bossClearTimers: [{
      timerRecordId: 't1', kind: BOSS_CLEAR_TIMER_KIND,
      bossId: 'boss_andariel', elapsedMs: 30000,
    }],
  }, 'journey_speed_30s');
  check('exactly 30000ms reaches speed milestone', exact.ok && exact.grants.length === 1);
}

// 같은 ID 다른 payload 충돌은 전체 거부 (부분 지급 없음)
{
  const s = createJourneyLogState();
  const conflictSrc = {
    combatRecords: [
      { recordId: 'c1', act: 1, kills: 100, maxCombo: 0 },
      { recordId: 'c1', act: 1, kills: 9999, maxCombo: 0 },
    ],
  };
  const res = claimEligibleJourneyMilestones(s, conflictSrc);
  check('combat id conflict blocks all grants',
    !res.ok && res.reason === 'invalid_source' && eq(res.grants, []) && eq(res.state, s));
  check('unique drop id conflict', !deriveJourneyProgress({
    uniqueAcquisitions: [
      { dropId: 'd1', uniqueId: 'u1' },
      { dropId: 'd1', uniqueId: 'u2' },
    ],
  }).ok);
  check('boss receipt id conflict', !deriveJourneyProgress({
    bossDefeats: [
      { receiptId: 'r1', bossId: 'boss_andariel' },
      { receiptId: 'r1', bossId: 'boss_duriel' },
    ],
  }).ok);
  check('waypoint record id conflict', !deriveJourneyProgress({
    waypointDiscoveries: [
      { recordId: 'w1', waypointId: 'act1_cold_plains' },
      { recordId: 'w1', waypointId: 'act1_dark_wood' },
    ],
  }).ok);
}

// 오염 source 거부
{
  const badSources = [
    null, 42, 'x', [],
    { unknownKey: [] },
    { combatRecords: [{ recordId: 'c1', act: 5, kills: 1, maxCombo: 0 }] },
    { combatRecords: [{ recordId: 'c1', act: 1, kills: -1, maxCombo: 0 }] },
    { combatRecords: [{ recordId: 'c1', act: 1, kills: 1.5, maxCombo: 0 }] },
    { combatRecords: [{ act: 1, kills: 1, maxCombo: 0 }] },
    { bossDefeats: ['boss_unknown'] },
    { waypointDiscoveries: ['act9_nowhere'] },
    { uniqueAcquisitions: [{ dropId: 'd1', uniqueId: '__proto__' }] },
    { uniqueAcquisitions: [{ dropId: 'd1', uniqueId: 'u1', act: 9 }] },
    JSON.parse('{"__proto__":{"polluted":true}}'),
    { waypointState: { unlockedWaypoints: ['act1_cold_plains'], defeatedBosses: [], ledger: [{ type: 'boss_defeat', bossId: 'boss_andariel', recordId: 'x' }] } },
  ];
  badSources.forEach((src, i) => {
    check(`bad source ${i} rejected`, !deriveJourneyProgress(src).ok);
  });
  check('prototype unpolluted', {}.polluted === undefined);
}

// 오염/위조 상태 거부
{
  const good = claimJourneyMilestone(
    createJourneyLogState(), fullSource(), 'journey_kills_100',
  ).state;
  const forgedReward = clone(good);
  forgedReward.claimed[0].rewardSilver = 999999;
  check('forged reward state invalid', normalizeJourneyLogState(forgedReward) === null);
  const forgedMetric = clone(good);
  forgedMetric.claimed[0].metricValue = 3;
  check('unreached metric state invalid', normalizeJourneyLogState(forgedMetric) === null);
  const dup = clone(good);
  dup.claimed.push({ ...clone(good.claimed[0]), seq: 2 });
  check('duplicate claim state invalid', normalizeJourneyLogState(dup) === null);
  const badSeq = clone(good);
  badSeq.claimed[0].seq = 7;
  check('bad seq invalid', normalizeJourneyLogState(badSeq) === null);
  for (const bad of [null, {}, { version: 2, claimed: [] }, { version: 1 }, 'x']) {
    check(`bad state ${JSON.stringify(bad)}`, normalizeJourneyLogState(bad) === null);
  }
  const res = claimJourneyMilestone(forgedReward, fullSource(), 'journey_kills_1000');
  check('claim with forged state rejected, original returned',
    !res.ok && res.reason === 'invalid_state' && res.state === forgedReward);
  check('deserialize garbage null',
    deserializeJourneyLogState('{bad') === null
    && deserializeJourneyLogState(42) === null);
}

// 입력 무변경 (frozen 입력에서도 동작)
{
  const s = deepFreeze(createJourneyLogState());
  const src = deepFreeze(fullSource());
  const view = getJourneyLog(s, src);
  const claimed = claimEligibleJourneyMilestones(s, src);
  check('frozen inputs ok', view.ok && claimed.ok && claimed.grants.length > 0);
  check('frozen state unchanged', eq(s, createJourneyLogState()));
}

// 전체 달성 시나리오: actsCompleted 4 + 최종 칭호
{
  const src = {
    combatRecords: [{ recordId: 'c:all', act: 4, kills: 10000, maxCombo: 50 }],
    bossDefeats: JOURNEY_BOSSES.map((b) => b.id),
    waypointDiscoveries: JOURNEY_WAYPOINTS.map((w) => w.id),
    uniqueAcquisitions: Array.from({ length: 15 }, (_, i) => ({
      dropId: `drop:${i}`, uniqueId: `unique_${i}`, act: (i % 4) + 1,
    })),
    bossClearTimers: [{
      timerRecordId: 'timer:final', kind: BOSS_CLEAR_TIMER_KIND,
      bossId: 'act4_azgoras', elapsedMs: 25000,
    }],
  };
  const all = claimEligibleJourneyMilestones(createJourneyLogState(), src);
  check('all 20 milestones claimed at once',
    all.ok && all.grants.length === JOURNEY_MILESTONES.length);
  const view = getJourneyLog(all.state, src);
  check('all titles owned', view.view.titles.length === 20);
  check('actsCompleted 4', view.view.totals.actsCompleted === 4);
  const again = claimEligibleJourneyMilestones(all.state, src);
  check('full reclaim zero', eq(again.grants, []));
}

console.log(`rpg_act_journey_log_test: ${pass}/${pass + fail} checks passed`);
if (fail > 0) process.exit(1);
