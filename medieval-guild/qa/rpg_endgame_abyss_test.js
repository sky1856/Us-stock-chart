// endgame_abyss.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_endgame_abyss_test.js
import {
  ABYSS_MIN_STAGE, ABYSS_MAX_STAGE, ELITE_AFFIXES, ABYSS_MILESTONES,
  drawRng, validStage, isAbyssUnlocked, canEnterAbyss, stageScaling,
  affixesForStage, abyssEnemy, stageReward, emptyAbyssProgress,
  recordClear, abyssProgressSummary, validateAbyssData,
  RIFT_MIN, RIFT_MAX, riftUnlocked, nextRiftLevel, recordRiftClear,
} from '../src/rpg/endgame_abyss.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}

const unlocked = { bossDefeated: { azgoras: true } };
const locked = { bossDefeated: {} };
const base = { hp: 200, atk: 30, def: 10 };

// 데이터 무결성
check('data valid', validateAbyssData().length === 0);
check('stage range 1-20', ABYSS_MIN_STAGE === 1 && ABYSS_MAX_STAGE === 20);
check('affixes present', ELITE_AFFIXES.length >= 5);
check('milestones at 5/10/15/20',
  ABYSS_MILESTONES.map((m) => m.stage).join(',') === '5,10,15,20');

// 닷 반례: 1·20단계 경계 (밖은 클램프 없이 무효)
check('stage 1 valid', validStage(1) === 1);
check('stage 20 valid', validStage(20) === 20);
check('stage 0 invalid', validStage(0) === null);
check('stage 21 invalid', validStage(21) === null);
check('stage non-integer invalid', validStage(1.5) === null && validStage(NaN) === null
  && validStage('3') === null && validStage(undefined) === null);
check('scaling 0/21 null', stageScaling(0) === null && stageScaling(21) === null);
check('enemy 0/21 null', abyssEnemy(0, base, () => 0.99) === null
  && abyssEnemy(21, base, () => 0.99) === null);
check('reward 0/21 null', stageReward(0) === null && stageReward(21) === null);

// 스케일링: 1단계 기준, 단조 증가, 20단계 상한
const s1 = stageScaling(1); const s20 = stageScaling(20);
check('stage1 baseline x1', s1.hpMul === 1 && s1.atkMul === 1 && s1.rewardMul === 1 && s1.defBonus === 0);
check('stage20 scaled up', s20.hpMul > 5 && s20.atkMul > 4 && s20.rewardMul > 6);
check('scaling monotonic all', (() => {
  let prev = stageScaling(1);
  for (let s = 2; s <= 20; s += 1) {
    const cur = stageScaling(s);
    if (!(cur.hpMul > prev.hpMul && cur.atkMul > prev.atkMul && cur.rewardMul > prev.rewardMul
      && cur.eliteChance >= prev.eliteChance)) return false;
    prev = cur;
  }
  return true;
})());
check('elite chance capped', s20.eliteChance <= 0.65);
check('affix count tiers', stageScaling(1).affixCount === 1
  && stageScaling(5).affixCount === 2 && stageScaling(12).affixCount === 3
  && stageScaling(20).affixCount === 3);

// 닷 반례: 3막 보스 처치 전 전 단계 잠금
check('locked before boss', !isAbyssUnlocked(locked) && !isAbyssUnlocked({}) && !isAbyssUnlocked(null));
check('unlocked by bossDefeated', isAbyssUnlocked(unlocked));
check('unlocked by flag', isAbyssUnlocked({ flags: { act3_boss_defeated: true } })
  && isAbyssUnlocked({ flags: { azgoras_defeated: true } }));
check('enter stage1 locked pre-boss',
  canEnterAbyss(locked, 1, emptyAbyssProgress()).reason === 'act3_boss_not_defeated');
check('enter stage20 locked pre-boss even with progress',
  canEnterAbyss(locked, 20, { highestCleared: 19 }).reason === 'act3_boss_not_defeated');
check('recordClear locked pre-boss, progress unchanged', (() => {
  const p = emptyAbyssProgress();
  const r = recordClear(locked, p, 1);
  return !r.ok && r.reason === 'act3_boss_not_defeated' && r.progress === p && r.reward === null;
})());

// 순차 해금 + 재입장
check('enter stage1 after boss', canEnterAbyss(unlocked, 1, emptyAbyssProgress()).ok === true);
check('skip to stage2 blocked', canEnterAbyss(unlocked, 2, emptyAbyssProgress()).reason === 'stage_locked');
check('skip to stage20 blocked', canEnterAbyss(unlocked, 20, { highestCleared: 3 }).reason === 'stage_locked');
check('next stage after clear', canEnterAbyss(unlocked, 2, { highestCleared: 1 }).ok === true);
check('replay cleared allowed', (() => {
  const e = canEnterAbyss(unlocked, 1, { highestCleared: 5 });
  return e.ok && e.replay === true;
})());
check('enter invalid stage', canEnterAbyss(unlocked, 0, {}).reason === 'invalid_stage'
  && canEnterAbyss(unlocked, 21, {}).reason === 'invalid_stage');
check('highest from clearedStages list',
  canEnterAbyss(unlocked, 4, { clearedStages: [1, 2, 3] }).ok === true);

// 정예 변이 어픽스 + RNG 양쪽 호환
check('non-elite roll high', (() => {
  const e = abyssEnemy(1, base, () => 0.99);
  return e.elite === false && e.affixes.length === 0 && e.hp === 200 && e.atk === 30 && e.def === 10;
})());
check('elite roll low stage1 one affix', (() => {
  const seq = [0.01, 0.0]; let i = 0;
  const e = abyssEnemy(1, base, () => seq[i++]);
  return e.elite === true && e.affixes.length === 1 && e.rewardMul > 1;
})());
check('elite stage20 three unique affixes', (() => {
  const seq = [0.01, 0.0, 0.5, 0.99]; let i = 0;
  const e = abyssEnemy(20, base, () => seq[i++ % seq.length]);
  return e.elite === true && e.affixes.length === 3 && new Set(e.affixes).size === 3;
})());
check('affix minStage gate', affixesForStage(1).every((a) => a.minStage <= 1)
  && !affixesForStage(1).some((a) => a.id === 'abyss_overlord')
  && affixesForStage(20).some((a) => a.id === 'abyss_overlord'));
check('rng forms agree', [0.01, 0.5, 0.99].every((v) => {
  const a = abyssEnemy(10, base, () => v);
  const b = abyssEnemy(10, base, { next: () => v });
  return a.elite === b.elite && a.hp === b.hp && a.affixes.join() === b.affixes.join();
}));
check('drawRng invalid fallback 0', drawRng({}) === 0 && drawRng(null) === 0
  && drawRng({ next: () => NaN }) === 0 && drawRng(() => 2) === 0.999999);
check('enemy base immutable', (() => {
  const b = { hp: 200, atk: 30, def: 10 };
  abyssEnemy(20, b, () => 0.01);
  return b.hp === 200 && b.atk === 30 && b.def === 10;
})());
check('enemy stats grow with stage',
  abyssEnemy(20, base, () => 0.99).hp > abyssEnemy(1, base, () => 0.99).hp
  && abyssEnemy(20, base, () => 0.99).atk > abyssEnemy(1, base, () => 0.99).atk);

// 보상: 단계/최초/정예
check('reward grows', stageReward(20).gold > stageReward(1).gold
  && stageReward(20).abyssShards > stageReward(1).abyssShards);
check('first clear bonus', stageReward(5, { firstClear: true }).gold > stageReward(5).gold);
check('elite bonus', stageReward(5, { elite: true }).gold > stageReward(5).gold);
check('milestone only first clear', stageReward(5, { firstClear: true }).milestoneItem === 'abyss_shard_pouch'
  && stageReward(5).milestoneItem === null
  && stageReward(20, { firstClear: true }).milestoneItem === 'abyss_ledger_page'
  && stageReward(3, { firstClear: true }).milestoneItem === null);

// 클리어 기록: 순차 진행, 반복, 마일스톤 중복 방지, 입력 불변
check('recordClear progression 1->2', (() => {
  const p0 = emptyAbyssProgress();
  const r1 = recordClear(unlocked, p0, 1);
  const r2 = recordClear(unlocked, r1.progress, 2);
  return r1.ok && r1.firstClear && r1.progress.highestCleared === 1
    && r2.ok && r2.progress.highestCleared === 2
    && r2.progress.clearedStages.join(',') === '1,2' && r2.progress.totalClears === 2
    && p0.highestCleared === 0 && p0.clearedStages.length === 0;
})());
check('recordClear skip blocked', recordClear(unlocked, emptyAbyssProgress(), 5).reason === 'stage_locked');
check('recordClear replay reduced + count', (() => {
  const r1 = recordClear(unlocked, emptyAbyssProgress(), 1);
  const r2 = recordClear(unlocked, r1.progress, 1);
  return r2.ok && !r2.firstClear && r2.reward.gold < r1.reward.gold
    && r2.progress.clearCounts[1] === 2 && r2.progress.highestCleared === 1;
})());
check('milestone claimed once', (() => {
  let p = { highestCleared: 4, clearedStages: [1, 2, 3, 4], clearCounts: {}, totalClears: 4, claimedMilestones: [] };
  const r1 = recordClear(unlocked, p, 5);
  const r2 = recordClear(unlocked, r1.progress, 5);
  return r1.reward.milestoneItem === 'abyss_shard_pouch'
    && r2.reward.milestoneItem === null
    && r2.progress.claimedMilestones.filter((x) => x === 'abyss_shard_pouch').length === 1;
})());
check('summary next/completed', (() => {
  const a = abyssProgressSummary(emptyAbyssProgress());
  const b = abyssProgressSummary({ highestCleared: 20, totalClears: 25 });
  return a.nextStage === 1 && !a.completed && b.nextStage === null && b.completed && b.totalClears === 25;
})());
check('full climb 1..20', (() => {
  let p = emptyAbyssProgress();
  for (let s = 1; s <= 20; s += 1) {
    const r = recordClear(unlocked, p, s);
    if (!r.ok) return false;
    p = r.progress;
  }
  return p.highestCleared === 20 && p.claimedMilestones.length === 4
    && recordClear(unlocked, p, 21).reason === 'invalid_stage';
})());

// 닷 반례: 같은 전투 완료 영수증 재처리 멱등, 새 영수증 반복 클리어는 보상
check('same completionId reprocess no reward, same progress ref', (() => {
  const r1 = recordClear(unlocked, emptyAbyssProgress(), 1, { completionId: 'battle_1' });
  const saved = JSON.parse(JSON.stringify(r1.progress)); // 저장·재접속
  const r2 = recordClear(unlocked, saved, 1, { completionId: 'battle_1' });
  return r1.reward.gold > 0 && r2.alreadyProcessed === true && r2.reward === null
    && r2.progress === saved && r2.progress.totalClears === 1;
})());
check('new completionId replay farming rewards once', (() => {
  const r1 = recordClear(unlocked, emptyAbyssProgress(), 1, { completionId: 'battle_1' });
  const r2 = recordClear(unlocked, r1.progress, 1, { completionId: 'battle_2' });
  const r3 = recordClear(unlocked, r2.progress, 1, { completionId: 'battle_2' });
  return r2.reward.gold > 0 && !r2.firstClear && r3.alreadyProcessed && r3.reward === null
    && r2.progress.processedCompletionIds.join(',') === 'battle_1,battle_2';
})());
check('#78 alias API unified on #84', (() => {
  const prog = { azgorasCleared: true, highestCleared: 0, clearedStages: [], processedCompletionIds: [] };
  const r1 = recordRiftClear(prog, 1, () => 0.5, { completionId: 'rift_battle_1' });
  const r2 = recordRiftClear(r1.progress, 1, () => 0.5, { completionId: 'rift_battle_1' });
  return RIFT_MIN === 1 && RIFT_MAX === 20 && riftUnlocked(prog)
    && nextRiftLevel(r1.progress) === 2 && r1.reward.silver > 0
    && r2.alreadyProcessed && r2.reward.silver === 0 && r2.progress === r1.progress;
})());

console.log(`rpg_endgame_abyss_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
