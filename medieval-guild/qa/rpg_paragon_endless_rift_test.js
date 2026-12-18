// paragon_endless_rift.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_paragon_endless_rift_test.js
import assert from 'node:assert/strict';
import def, {
  PARAGON_STATE_VERSION,
  POINTS_PER_LEVEL, MAX_PARAGON_LEVEL, CATEGORY_POINT_CAP,
  PARAGON_CATEGORIES, PARAGON_CATEGORY_IDS, RIFT_MILESTONES,
  isAwakenedHero, xpForParagonLevel, paragonLevelForXp,
  createParagonRiftState, validateParagonRiftState, summarizeParagonRift,
  computeParagonBonuses, gainParagonXp, allocateParagonPoints,
  resetParagonPoints, riftStageProfile, claimRiftClear, maxUnlockedRiftStage,
} from '../src/rpg/paragon_endless_rift.js';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.log(`FAIL: ${name}`); }
}
const hero = { awakened: true, level: 10 };
const fresh = (silver) => createParagonRiftState(silver === undefined ? undefined : { silver }).state;
const roundTrip = (s) => JSON.parse(JSON.stringify(s));
const seq = (...vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
const seqNext = (...vals) => { let i = 0; return { next: () => vals[Math.min(i++, vals.length - 1)] }; };
// 순차 해금: bestStage+1 단계씩 클리어해 target까지 오른다. 마지막 결과 반환.
function climb(state, target, prefix = 'climb', elapsedMs = 60000) {
  let cur = state; let last = null;
  for (let stage = cur.bestStage + 1; stage <= target; stage += 1) {
    last = claimRiftClear(cur, { clearId: `${prefix}-${stage}`, stage, elapsedMs, hero });
    if (!last.ok) return last;
    cur = last.state;
  }
  return last || { ok: true, state: cur, rewards: { milestoneIds: [] } };
}

// --- 데이터 무결성 ---
check('default export mirrors named', def.claimRiftClear === claimRiftClear && def.PARAGON_CATEGORIES === PARAGON_CATEGORIES
  && def.maxUnlockedRiftStage === maxUnlockedRiftStage);
check('state version v2 clearRecords', PARAGON_STATE_VERSION === 2);
check('maxUnlockedRiftStage', maxUnlockedRiftStage(0) === 1 && maxUnlockedRiftStage(4) === 5
  && maxUnlockedRiftStage(Number.MAX_SAFE_INTEGER) === Number.MAX_SAFE_INTEGER
  && maxUnlockedRiftStage(-1) === null && maxUnlockedRiftStage(1.5) === null);
check('4 categories', PARAGON_CATEGORY_IDS.join() === 'offense,defense,utility,resource');
for (const catId of PARAGON_CATEGORY_IDS) {
  const cat = PARAGON_CATEGORIES[catId];
  check(`${catId} cap`, cat.cap === CATEGORY_POINT_CAP);
  check(`${catId} has 4 stats`, Object.keys(cat.stats).length === 4);
  for (const [statId, s] of Object.entries(cat.stats)) {
    check(`${catId}.${statId} def`, Number.isInteger(s.cap) && s.cap > 0
      && Number.isInteger(s.requiredLevel) && s.requiredLevel >= 0
      && Number.isFinite(s.perPoint) && s.perPoint > 0);
  }
}
check('milestones er_ ids ascending', RIFT_MILESTONES.every((m, i) => m.id === `er_milestone_${m.stage}`
  && (i === 0 || m.stage > RIFT_MILESTONES[i - 1].stage)));

// --- 각성 게이트 ---
check('awakened hero', isAwakenedHero(hero) && isAwakenedHero({ awakened: true, level: 99 }));
for (const bad of [{ awakened: false, level: 10 }, { awakened: true, level: 9 },
  { awakened: true }, { level: 10 }, null, undefined, 'hero', { awakened: 'true', level: 10 },
  { awakened: true, level: NaN }, { awakened: true, level: '10' }]) {
  check(`not awakened ${JSON.stringify(bad)}`, !isAwakenedHero(bad));
}
{
  const s = fresh(287.2089609);
  const before = JSON.stringify(s);
  for (const badHero of [{ awakened: false, level: 10 }, { awakened: true, level: 9 }, null]) {
    check('xp not_awakened', gainParagonXp(s, 100, badHero).reason === 'not_awakened');
    check('alloc not_awakened', allocateParagonPoints(s, 'offense', 'damage', 1, badHero).reason === 'not_awakened');
    check('reset not_awakened', resetParagonPoints(s, badHero).reason === 'not_awakened');
    check('rift not_awakened', claimRiftClear(s, { clearId: 'c1', stage: 1, elapsedMs: 1000, hero: badHero }).reason === 'not_awakened');
  }
  check('not_awakened state unchanged', JSON.stringify(s) === before);
}

// --- 레벨/경험치 공식 ---
check('xp table', xpForParagonLevel(0) === 0 && xpForParagonLevel(1) === 100
  && xpForParagonLevel(2) === 250 && xpForParagonLevel(3) === 450);
check('xp table invalid', xpForParagonLevel(-1) === null && xpForParagonLevel(1.5) === null
  && xpForParagonLevel(MAX_PARAGON_LEVEL + 1) === null);
check('level for xp boundaries', paragonLevelForXp(0) === 0 && paragonLevelForXp(99) === 0
  && paragonLevelForXp(100) === 1 && paragonLevelForXp(249) === 1 && paragonLevelForXp(250) === 2);
check('level cap', paragonLevelForXp(xpForParagonLevel(MAX_PARAGON_LEVEL)) === MAX_PARAGON_LEVEL
  && paragonLevelForXp(Number.MAX_SAFE_INTEGER) === MAX_PARAGON_LEVEL);
check('level invalid xp', paragonLevelForXp(-1) === null && paragonLevelForXp(NaN) === null && paragonLevelForXp(1.5) === null);

// --- 상태 생성/검증/오염 ---
{
  const s = fresh();
  check('fresh valid', validateParagonRiftState(s).ok && s.silver === 0 && s.paragonLevel === 0);
  const sum = summarizeParagonRift(s);
  check('fresh summary', sum.ok && sum.pointsEarned === 0 && sum.pointsAvailable === 0
    && sum.xpToNextLevel === 100 && sum.bestStage === 0 && sum.maxUnlockedStage === 1 && sum.totalClears === 0);
  check('fresh clearRecords empty', JSON.stringify(s.clearRecords) === '{}');
  check('decimal silver preserved at create', fresh(287.2089609).silver === 287.2089609);
  for (const bad of [{ silver: -1 }, { silver: NaN }, { silver: Infinity }, { silver: '1' }, null, 5]) {
    check(`create invalid ${JSON.stringify(bad)}`, createParagonRiftState(bad).ok === false);
  }
  const corrupt = (mutate) => { const c = roundTrip(s); mutate(c); return !validateParagonRiftState(c).ok; };
  check('corrupt kind', corrupt((c) => { c.kind = 'x'; }));
  check('corrupt extra key', corrupt((c) => { c.extra = 1; }));
  check('corrupt level mismatch', corrupt((c) => { c.paragonLevel = 1; }));
  check('corrupt points mismatch', corrupt((c) => { c.pointsEarned = 4; }));
  check('corrupt silver negative', corrupt((c) => { c.silver = -0.5; }));
  check('corrupt alloc over cap', corrupt((c) => { c.allocations.offense.damage = 51; }));
  check('corrupt alloc unknown stat', corrupt((c) => { c.allocations.offense.hack = 0; }));
  check('corrupt spent over earned', corrupt((c) => { c.allocations.offense.damage = 1; }));
  check('corrupt dup clearIds', corrupt((c) => { c.clearIds = ['a', 'a']; }));
  check('corrupt bestStage w/o record', corrupt((c) => { c.bestStage = 3; c.clearIds = ['a']; }));
  check('corrupt bestTime zero', corrupt((c) => { c.bestTimes = { 1: 0 }; c.bestStage = 1; c.clearIds = ['a']; }));
  check('corrupt milestone unknown', corrupt((c) => { c.claimedMilestones = ['er_milestone_7']; }));
  check('corrupt milestone beyond best', corrupt((c) => { c.claimedMilestones = ['er_milestone_5']; }));
  check('corrupt old version v1', corrupt((c) => { c.version = 1; }));
  check('corrupt clearRecords missing key set', corrupt((c) => { delete c.clearRecords; }));
  // 실제 완료 기록에 묶인 검증: 순차 클리어로 만든 유효 상태를 오염시킨다.
  const climbed5 = climb(fresh(), 5, 'corrupt-base').state;
  check('climbed5 valid', validateParagonRiftState(roundTrip(climbed5)).ok
    && climbed5.claimedMilestones.join() === 'er_milestone_5');
  const corrupt5 = (mutate) => { const c = roundTrip(climbed5); mutate(c); return !validateParagonRiftState(c).ok; };
  check('corrupt milestone unclaimed despite best', corrupt5((c) => { c.claimedMilestones = []; }));
  check('corrupt bestTimes gap', corrupt5((c) => { delete c.bestTimes['3']; }));
  check('corrupt bestTime not record min', corrupt5((c) => { c.bestTimes['5'] = 1; }));
  check('corrupt clearRecord removed', corrupt5((c) => { delete c.clearRecords['corrupt-base-3']; }));
  check('corrupt clearRecord extra', corrupt5((c) => { c.clearRecords.extra = { stage: 5, elapsedMs: 1000 }; }));
  check('corrupt clearRecord stage beyond best', corrupt5((c) => { c.clearRecords['corrupt-base-5'].stage = 6; }));
  check('corrupt clearRecord elapsed zero', corrupt5((c) => { c.clearRecords['corrupt-base-5'].elapsedMs = 0; }));
  check('corrupt clearRecord elapsed over limit', corrupt5((c) => { c.clearRecords['corrupt-base-5'].elapsedMs = 999999; }));
  check('corrupt clearRecord extra field', corrupt5((c) => { c.clearRecords['corrupt-base-5'].silver = 1; }));
  check('corrupt forged jump state', corrupt5((c) => {
    c.bestStage = 200; c.bestTimes = { 200: 1 };
    c.clearIds = ['forged']; c.clearRecords = { forged: { stage: 200, elapsedMs: 1 } };
    c.claimedMilestones = ['er_milestone_5', 'er_milestone_10', 'er_milestone_25', 'er_milestone_50', 'er_milestone_100'];
  }));
  for (const bad of [null, undefined, 5, 'x', [], { kind: 'er_paragon_rift' }]) {
    check('validate polluted no throw', validateParagonRiftState(bad).ok === false
      && summarizeParagonRift(bad).ok === false && computeParagonBonuses(bad).ok === false);
  }
}

// --- 경험치 지급 원장 ---
{
  let s = fresh();
  const r1 = gainParagonXp(s, 100, hero, 'grant-1');
  check('xp gain level up', r1.ok && !r1.duplicate && r1.state.paragonLevel === 1
    && r1.state.pointsEarned === POINTS_PER_LEVEL && r1.levelsGained === 1 && r1.pointsGained === 4);
  check('xp gain input unchanged', s.paragonXp === 0);
  s = roundTrip(r1.state);
  const dup = gainParagonXp(s, 100, hero, 'grant-1');
  check('xp grant duplicate after JSON reload', dup.ok && dup.duplicate && dup.state.paragonXp === 100);
  const r2 = gainParagonXp(s, 150, hero);
  check('xp gain no grantId', r2.ok && r2.state.paragonLevel === 2 && r2.state.pointsEarned === 8);
  for (const badAmt of [0, -5, NaN, Infinity, 1.5, '100', null, undefined]) {
    check(`xp invalid amount ${String(badAmt)}`, gainParagonXp(s, badAmt, hero).ok === false);
  }
  check('xp invalid grantId', gainParagonXp(s, 10, hero, '').ok === false
    && gainParagonXp(s, 10, hero, 5).ok === false);
  check('summary after xp', (() => { const m = summarizeParagonRift(r2.state);
    return m.pointsAvailable === 8 && m.xpToNextLevel === 200; })());
}

// --- 배분: 정상/상한/원자성 ---
{
  let s = gainParagonXp(fresh(), xpForParagonLevel(30), hero).state; // 120 points
  check('level30 points', s.pointsEarned === 120);
  const a1 = allocateParagonPoints(s, 'offense', 'damage', 50, hero);
  check('alloc to stat cap', a1.ok && a1.state.allocations.offense.damage === 50 && a1.pointsAvailable === 70);
  check('alloc input unchanged', s.allocations.offense.damage === 0);
  s = a1.state;
  const before = JSON.stringify(s);
  check('stat cap exceeded', allocateParagonPoints(s, 'offense', 'damage', 1, hero).reason === 'stat_cap_exceeded');
  check('unknown category', allocateParagonPoints(s, 'magic', 'damage', 1, hero).reason === 'unknown_category');
  check('unknown stat', allocateParagonPoints(s, 'offense', 'constructor', 1, hero).reason === 'unknown_stat');
  check('unknown category proto', allocateParagonPoints(s, '__proto__', 'damage', 1, hero).reason === 'unknown_category');
  for (const badPts of [0, -1, NaN, Infinity, 1.5, '1', null]) {
    check(`alloc invalid points ${String(badPts)}`, allocateParagonPoints(s, 'defense', 'vitality', badPts, hero).reason === 'invalid_points');
  }
  check('failed allocs atomic', JSON.stringify(s) === before);
  // 분류 상한 80: damage 50 + attack_speed 25 = 75, critical_chance 6 -> 81 초과
  s = allocateParagonPoints(s, 'offense', 'attack_speed', 25, hero).state;
  check('category cap exceeded', allocateParagonPoints(s, 'offense', 'critical_chance', 6, hero).reason === 'category_cap_exceeded');
  s = allocateParagonPoints(s, 'offense', 'critical_chance', 5, hero).state;
  check('category exactly at cap', summarizeParagonRift(s).categorySpent.offense === 80);
  // 보유 포인트 초과: 남은 40, defense vitality 50 시도 (상한 내지만 포인트 부족)
  check('insufficient points', allocateParagonPoints(s, 'defense', 'vitality', 41, hero).reason === 'insufficient_points');
  const bonuses = computeParagonBonuses(s);
  check('bonuses sum', bonuses.ok && bonuses.bonuses.offense.damage.bonus === 25
    && bonuses.bonuses.offense.attack_speed.bonus === 10
    && bonuses.bonuses.offense.critical_chance.bonus === 1);
  // 필요 레벨 미달
  const low = gainParagonXp(fresh(), xpForParagonLevel(3), hero).state;
  check('required level not met', allocateParagonPoints(low, 'offense', 'critical_chance', 1, hero).reason === 'required_level_not_met');
  check('required level met at boundary', (() => {
    const s5 = gainParagonXp(fresh(), xpForParagonLevel(5), hero).state;
    return allocateParagonPoints(s5, 'offense', 'critical_chance', 1, hero).ok;
  })());
}

// --- 리셋 정확성 + 소수 은화 보존 ---
{
  let s = gainParagonXp(fresh(287.2089609), xpForParagonLevel(20), hero).state; // 80 points
  s = allocateParagonPoints(s, 'offense', 'damage', 30, hero).state;
  s = allocateParagonPoints(s, 'defense', 'vitality', 20, hero).state;
  s = allocateParagonPoints(s, 'utility', 'gold_find', 10, hero).state;
  check('pre-reset ledger', summarizeParagonRift(s).pointsSpent === 60
    && summarizeParagonRift(s).pointsAvailable === 20);
  const catReset = resetParagonPoints(s, hero, 'offense');
  check('category reset refunds exact', catReset.ok && catReset.refundedPoints === 30
    && catReset.pointsAvailable === 50 && catReset.state.allocations.defense.vitality === 20);
  check('reset preserves decimal silver exactly', catReset.state.silver === 287.2089609
    && catReset.silver === 287.2089609);
  check('reset unknown scope', resetParagonPoints(s, hero, 'magic').reason === 'unknown_category');
  // 리셋/재배분 반복에도 복제/소실 없음
  let cur = catReset.state;
  for (let i = 0; i < 5; i += 1) {
    cur = allocateParagonPoints(cur, 'resource', 'max_mana', 10, hero).state;
    const sum = summarizeParagonRift(cur);
    check(`cycle ${i} ledger`, sum.pointsSpent + sum.pointsAvailable === sum.pointsEarned);
    cur = resetParagonPoints(cur, hero).state;
    const sum2 = summarizeParagonRift(cur);
    check(`cycle ${i} full reset`, sum2.pointsSpent === 0 && sum2.pointsAvailable === 80
      && cur.silver === 287.2089609);
  }
  const emptyReset = resetParagonPoints(cur, hero);
  check('reset empty ok refund 0', emptyReset.ok && emptyReset.refundedPoints === 0);
}

// --- 균열 스케일링 유한성 ---
{
  for (const stage of [1, 2, 10, 100, 1000, 10000, 100000, 1e9, 1e15, Number.MAX_SAFE_INTEGER]) {
    const r = riftStageProfile(stage);
    check(`stage ${stage} profile finite`, r.ok
      && [r.profile.hpMultiplier, r.profile.atkMultiplier, r.profile.defMultiplier,
        r.profile.monsterLevel, r.profile.timeLimitMs, r.profile.rewards.silver,
        r.profile.rewards.paragonXp].every(Number.isFinite));
  }
  const p1 = riftStageProfile(1).profile;
  const p10 = riftStageProfile(10).profile;
  const pHuge = riftStageProfile(Number.MAX_SAFE_INTEGER).profile;
  check('scaling monotonic early', p10.hpMultiplier > p1.hpMultiplier && p10.monsterLevel > p1.monsterLevel);
  check('scaling clamped huge', pHuge.effectiveStage === 10000 && pHuge.hpMultiplier <= 1e12
    && pHuge.monsterLevel <= 10010 && pHuge.timeLimitMs === 300000);
  check('stage1 rewards', p1.rewards.silver === 13.25 && p1.rewards.paragonXp === 55
    && p1.rewards.materials.er_rift_shard === 1);
  for (const bad of [0, -1, NaN, Infinity, 1.5, '1', null, undefined]) {
    check(`invalid stage ${String(bad)}`, riftStageProfile(bad).reason === 'invalid_stage');
  }
}

// --- 타임어택 판정: 누락/0/NaN/음수 실패, 보상 없음 ---
{
  const s = fresh(287.2089609);
  const before = JSON.stringify(s);
  for (const badElapsed of [undefined, null, 0, -1, NaN, Infinity, '1000', {}]) {
    const r = claimRiftClear(s, { clearId: 'run-bad', stage: 1, elapsedMs: badElapsed, hero });
    check(`invalid elapsed ${String(badElapsed)}`, r.ok === false && r.reason === 'invalid_elapsed');
  }
  const expired = claimRiftClear(s, { clearId: 'run-slow', stage: 1, elapsedMs: 241001, hero });
  check('time expired', expired.ok === false && expired.reason === 'time_expired');
  check('failed attempts no state change / no record', JSON.stringify(s) === before);
  // 실패한 clearId는 소모되지 않아 유효한 재시도가 성공한다
  const retry = claimRiftClear(s, { clearId: 'run-bad', stage: 1, elapsedMs: 60000, hero });
  check('retry after invalid elapsed succeeds', retry.ok && !retry.duplicate && retry.cleared);
  check('clear reward silver decimal no round6', retry.state.silver === 287.2089609 + 13.25);
  check('clear reward xp/points', retry.rewards.paragonXp === 55 && retry.state.paragonXp === 55);
  check('best record set', retry.state.bestStage === 1 && retry.state.bestTimes['1'] === 60000 && retry.isBestTime);
  // 제한 시간 경계: 정확히 limit 이면 클리어
  const atLimit = claimRiftClear(fresh(), { clearId: 'run-limit', stage: 1, elapsedMs: 241000, hero });
  check('elapsed exactly at limit clears', atLimit.ok && atLimit.cleared);
}

// --- 멱등: clearId/마일스톤 JSON 재로드 (순차 해금 기준) ---
{
  let s = fresh(100);
  // 1~4단계는 마일스톤 없음, 5단계 첫 클리어에서만 er_milestone_5 지급.
  const to4 = climb(s, 4, 'run');
  check('no milestone before stage5', to4.ok && to4.state.claimedMilestones.length === 0
    && to4.state.bestStage === 4 && summarizeParagonRift(to4.state).maxUnlockedStage === 5);
  const first = claimRiftClear(to4.state, { clearId: 'run-5', stage: 5, elapsedMs: 90000, hero });
  check('milestone first clear', first.ok && first.isNewBestStage
    && first.rewards.milestoneIds.join() === 'er_milestone_5'
    && first.rewards.silver === riftStageProfile(5).profile.rewards.silver + 500
    && first.rewards.materials.er_rift_core === 1);
  s = roundTrip(first.state);
  const dup = claimRiftClear(s, { clearId: 'run-5', stage: 5, elapsedMs: 90000, hero });
  check('duplicate clearId after JSON reload', dup.ok && dup.duplicate && dup.rewards.silver === 0
    && dup.state.silver === s.silver && dup.state.paragonXp === s.paragonXp
    && dup.state.pointsEarned === s.pointsEarned);
  // 같은 단계 새 clearId: 기본 보상만, 마일스톤 재지급 없음, 최고기록 갱신
  const again = claimRiftClear(s, { clearId: 'run-5b', stage: 5, elapsedMs: 80000, hero });
  check('milestone not re-granted', again.ok && !again.isNewBestStage
    && again.rewards.milestoneIds.length === 0
    && again.isBestTime && again.state.bestTimes['5'] === 80000);
  const slower = claimRiftClear(again.state, { clearId: 'run-5c', stage: 5, elapsedMs: 85000, hero });
  check('slower time keeps best', slower.ok && !slower.isBestTime && slower.state.bestTimes['5'] === 80000);
  // 마일스톤은 단계마다 그 단계 첫 클리어 때만 1개씩 — 일괄 지급 없음.
  const to10 = climb(slower.state, 10, 'run');
  check('milestone stage10 only', to10.ok && to10.rewards.milestoneIds.join() === 'er_milestone_10'
    && to10.state.claimedMilestones.join() === 'er_milestone_5,er_milestone_10');
  const to25 = climb(to10.state, 25, 'run');
  check('milestone stage25 only', to25.ok && to25.rewards.milestoneIds.join() === 'er_milestone_25'
    && to25.state.bestStage === 25
    && to25.state.claimedMilestones.join() === 'er_milestone_5,er_milestone_10,er_milestone_25');
  check('climbed state valid after JSON reload', validateParagonRiftState(roundTrip(to25.state)).ok);
  check('invalid clearId', claimRiftClear(s, { clearId: '', stage: 1, elapsedMs: 1000, hero }).reason === 'invalid_clear_id'
    && claimRiftClear(s, { stage: 1, elapsedMs: 1000, hero }).reason === 'invalid_clear_id');
  check('invalid stage on claim', claimRiftClear(s, { clearId: 'x', stage: 0, elapsedMs: 1000, hero }).reason === 'invalid_stage');
  check('polluted input no throw', claimRiftClear(s, null).ok === false
    && claimRiftClear(null, { clearId: 'x', stage: 1, elapsedMs: 1, hero }).ok === false);
}

// --- RNG 보너스: 양쪽 형태, 무효 거부 ---
{
  const s = fresh();
  const bonus = claimRiftClear(s, { clearId: 'rng-1', stage: 1, elapsedMs: 1000, hero, rng: seq(0.1) });
  check('rng function bonus shard', bonus.ok && bonus.bonusShard === 1 && bonus.rewards.materials.er_rift_shard === 2);
  const noBonus = claimRiftClear(s, { clearId: 'rng-2', stage: 1, elapsedMs: 1000, hero, rng: seqNext(0.9) });
  check('rng {next()} no bonus', noBonus.ok && noBonus.bonusShard === 0 && noBonus.rewards.materials.er_rift_shard === 1);
  for (const badRng of [seq(NaN), seq(1), seq(-0.1), seq('0.5'), 42, { next: () => { throw new Error('x'); } }]) {
    const r = claimRiftClear(s, { clearId: 'rng-bad', stage: 1, elapsedMs: 1000, hero, rng: badRng });
    check('invalid rng rejected no reward', r.ok === false && r.reason === 'invalid_rng');
  }
  check('invalid rng state unchanged', s.clearIds.length === 0 && s.silver === 0);
}

// --- DOT 회귀 7843629382: 단계 점프·일괄 마일스톤·clearId 충돌 ---
{
  // 재현: bestStage=0에서 stage=200, elapsedMs=1, 새 clearId.
  const s = fresh(287.2089609);
  const before = JSON.stringify(s);
  const jump = claimRiftClear(s, { clearId: 'dot-jump', stage: 200, elapsedMs: 1, hero });
  check('DOT stage200 from best0 locked', jump.ok === false && jump.reason === 'stage_locked'
    && jump.bestStage === 0 && jump.maxUnlockedStage === 1);
  check('DOT jump no record/reward/milestone', JSON.stringify(s) === before
    && s.bestStage === 0 && s.claimedMilestones.length === 0 && s.silver === 287.2089609);
  // 잠긴 시도의 clearId는 소모되지 않아 1단계로 재사용할 수 있다.
  const stage1 = claimRiftClear(s, { clearId: 'dot-jump', stage: 1, elapsedMs: 60000, hero });
  check('locked attempt clearId not consumed', stage1.ok && stage1.state.bestStage === 1
    && stage1.maxUnlockedStage === 2);
  // 처음엔 1단계만: 2단계도 bestStage=0에서는 잠긴다.
  check('stage2 locked from best0', claimRiftClear(fresh(), { clearId: 'dot-2', stage: 2, elapsedMs: 1000, hero }).reason === 'stage_locked');
  // 해금 경계: bestStage=1이면 2단계는 열리고 3단계는 잠긴다.
  check('stage3 locked from best1', claimRiftClear(stage1.state, { clearId: 'dot-3', stage: 3, elapsedMs: 1000, hero }).reason === 'stage_locked');
  const stage2 = claimRiftClear(stage1.state, { clearId: 'dot-2b', stage: 2, elapsedMs: 50000, hero });
  check('stage2 unlocked after stage1', stage2.ok && stage2.state.bestStage === 2);
  // 해금된 하위 단계 재플레이는 허용되고 bestStage는 유지된다.
  const replay = claimRiftClear(stage2.state, { clearId: 'dot-replay1', stage: 1, elapsedMs: 40000, hero });
  check('unlocked lower stage replay ok', replay.ok && replay.state.bestStage === 2
    && replay.state.bestTimes['1'] === 40000 && replay.rewards.milestoneIds.length === 0);
  // 마일스톤 단계로 점프해도 일괄 지급이 없다.
  for (const target of [5, 10, 25, 50, 100]) {
    const r = claimRiftClear(fresh(), { clearId: `dot-ms-${target}`, stage: target, elapsedMs: 1, hero });
    check(`milestone stage ${target} locked from best0`, r.ok === false && r.reason === 'stage_locked');
  }
  // 같은 clearId 다른 시간: 충돌로 구분, 새 지급·기록 변경 없음.
  const base = stage2.state;
  const baseJson = JSON.stringify(base);
  const conflictTime = claimRiftClear(base, { clearId: 'dot-jump', stage: 1, elapsedMs: 1, hero });
  check('clearId conflict different elapsed', conflictTime.ok === false
    && conflictTime.reason === 'clear_id_conflict' && conflictTime.conflict === true
    && conflictTime.duplicate === false && conflictTime.rewards.silver === 0
    && conflictTime.recordedStage === 1 && conflictTime.recordedElapsedMs === 60000);
  check('conflict leaves state and bestTime unchanged', JSON.stringify(base) === baseJson
    && base.bestTimes['1'] === 60000);
  // 같은 clearId 다른 단계: 역시 충돌(해금된 단계여도).
  const conflictStage = claimRiftClear(base, { clearId: 'dot-jump', stage: 2, elapsedMs: 60000, hero });
  check('clearId conflict different stage', conflictStage.ok === false
    && conflictStage.reason === 'clear_id_conflict' && JSON.stringify(base) === baseJson);
  // 같은 clearId 같은 단계·시간: 기존 duplicate 멱등 유지.
  const exactDup = claimRiftClear(roundTrip(base), { clearId: 'dot-jump', stage: 1, elapsedMs: 60000, hero });
  check('clearId exact duplicate after JSON reload', exactDup.ok && exactDup.duplicate
    && exactDup.rewards.silver === 0 && exactDup.state.silver === base.silver);
  const conflictAfterReload = claimRiftClear(roundTrip(base), { clearId: 'dot-jump', stage: 1, elapsedMs: 59000, hero });
  check('clearId conflict after JSON reload', conflictAfterReload.reason === 'clear_id_conflict');
  // '__proto__' clearId도 원장에 안전하게 기록되고 중복/충돌이 구분된다.
  const proto = claimRiftClear(fresh(), { clearId: '__proto__', stage: 1, elapsedMs: 30000, hero });
  check('proto clearId recorded', proto.ok
    && Object.prototype.hasOwnProperty.call(roundTrip(proto.state).clearRecords, '__proto__')
    && validateParagonRiftState(roundTrip(proto.state)).ok);
  check('proto clearId duplicate/conflict', claimRiftClear(roundTrip(proto.state),
    { clearId: '__proto__', stage: 1, elapsedMs: 30000, hero }).duplicate === true
    && claimRiftClear(roundTrip(proto.state),
      { clearId: '__proto__', stage: 1, elapsedMs: 29000, hero }).reason === 'clear_id_conflict');
  // 0초 invalid와 소수 은화 보존은 해금 게이트 도입 후에도 유지된다.
  check('zero elapsed still invalid on unlocked stage',
    claimRiftClear(fresh(), { clearId: 'dot-zero', stage: 1, elapsedMs: 0, hero }).reason === 'invalid_elapsed');
  const decimal = claimRiftClear(fresh(287.2089609), { clearId: 'dot-dec', stage: 1, elapsedMs: 60000, hero });
  check('decimal silver preserved on clear', decimal.state.silver === 287.2089609 + 13.25);
}

// --- 거대한 단계: 프로필은 유한하지만 해금 전에는 입장 불가 ---
{
  const s = fresh(287.2089609);
  const before = JSON.stringify(s);
  const r = claimRiftClear(s, { clearId: 'run-huge', stage: 1000000000, elapsedMs: 1000, hero });
  check('huge stage locked before unlock', r.ok === false && r.reason === 'stage_locked'
    && r.maxUnlockedStage === 1 && JSON.stringify(s) === before);
  const maxStage = claimRiftClear(s,
    { clearId: 'run-max', stage: Number.MAX_SAFE_INTEGER, elapsedMs: 1000, hero });
  check('max safe stage locked no overflow', maxStage.ok === false && maxStage.reason === 'stage_locked');
  // 순차 클리어 원장 일관성(마일스톤 5·10 포함 구간).
  const climbed = climb(fresh(287.2089609), 10, 'ledger');
  const sum = summarizeParagonRift(climbed.state);
  check('sequential climb ledger', climbed.ok && sum.bestStage === 10 && sum.maxUnlockedStage === 11
    && sum.totalClears === 10 && sum.pointsSpent + sum.pointsAvailable === sum.pointsEarned
    && sum.claimedMilestones.join() === 'er_milestone_5,er_milestone_10'
    && validateParagonRiftState(roundTrip(climbed.state)).ok);
}

// --- assert 사용 확인 (deepEqual 경로) ---
check('allocations shape', assert.deepEqual(
  Object.keys(fresh().allocations).sort(), [...PARAGON_CATEGORY_IDS].sort()) === undefined);

console.log(`paragon_endless_rift: ${pass} passed, ${failCount} failed`);
if (failCount > 0) process.exit(1);
