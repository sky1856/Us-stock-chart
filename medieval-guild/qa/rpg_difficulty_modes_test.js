// difficulty_modes.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_difficulty_modes_test.js
import assert from 'node:assert/strict';
import def, {
  DIFFICULTIES, DIFFICULTY_PROFILES, EXCLUSIVE_DROP_TABLE,
  RESIST_CAP, DROP_RATE_CAP,
  isDifficultyId, difficultyIndex, nextDifficulty, getDifficultyProfile,
  createDifficultyProgress, validateDifficultyProgress, canEnterDifficulty,
  attemptUnlockDifficulty, recordDifficultyClear,
  FINAL_BOSS_RESULT_KIND, createFinalBossResult, validateFinalBossResult,
  recordFinalBossClear,
  scaleElementalResist, scaleDropRate, scaleMonsterStats,
  getExclusiveDropCoefficient, exclusiveDropWeights,
  rollDrop, rollExclusiveDrop,
} from '../src/rpg/difficulty_modes.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const seq = (...vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
const seqNext = (...vals) => { let i = 0; return { next: () => vals[Math.min(i++, vals.length - 1)] }; };
const fresh = () => createDifficultyProgress().progress;
const boss = { bossDefeated: true };

// --- 기본형 / 프로필 단조성 ---
check('difficulties order', assert.deepEqual([...DIFFICULTIES], ['normal', 'nightmare', 'hell']) === undefined);
check('default export mirrors named', def.DIFFICULTIES === DIFFICULTIES && typeof def.scaleMonsterStats === 'function');
check('isDifficultyId', isDifficultyId('hell') && !isDifficultyId('Hell') && !isDifficultyId(null) && !isDifficultyId(2));
check('difficultyIndex/next', difficultyIndex('nightmare') === 1 && difficultyIndex('x') === -1
  && nextDifficulty('normal') === 'nightmare' && nextDifficulty('hell') === null && nextDifficulty('x') === null);
for (const key of ['hpMultiplier', 'atkMultiplier', 'resistBonus', 'dropRateMultiplier', 'exclusiveDropCoefficient']) {
  check(`monotonic ${key}`, DIFFICULTY_PROFILES.normal[key] < DIFFICULTY_PROFILES.nightmare[key]
    && DIFFICULTY_PROFILES.nightmare[key] < DIFFICULTY_PROFILES.hell[key]);
}
check('caps below 100', RESIST_CAP < 100 && DROP_RATE_CAP < 100);
check('profile copy isolation', (() => {
  const p = getDifficultyProfile('hell').profile; p.hpMultiplier = 1;
  return getDifficultyProfile('hell').profile.hpMultiplier === DIFFICULTY_PROFILES.hell.hpMultiplier;
})());
check('profile invalid', getDifficultyProfile('inferno').ok === false);

// --- 해금: 정상 경로 ---
{
  const p0 = fresh();
  check('initial progress valid', validateDifficultyProgress(p0).ok);
  check('initial entry', canEnterDifficulty(p0, 'normal').allowed
    && !canEnterDifficulty(p0, 'nightmare').allowed && !canEnterDifficulty(p0, 'hell').allowed);
  const r1 = recordDifficultyClear(p0, 'normal', boss);
  check('normal clear unlocks nightmare', r1.ok && r1.newlyUnlocked === 'nightmare'
    && r1.progress.unlocked.join() === 'normal,nightmare' && r1.progress.cleared.join() === 'normal');
  check('input progress unchanged', p0.unlocked.join() === 'normal' && p0.cleared.length === 0 && p0.bossDefeated.normal === false);
  const r2 = recordDifficultyClear(r1.progress, 'nightmare', { finalBossDefeated: true });
  check('nightmare clear unlocks hell', r2.ok && r2.newlyUnlocked === 'hell'
    && canEnterDifficulty(r2.progress, 'hell').allowed);
  const r3 = recordDifficultyClear(r2.progress, 'hell', boss);
  check('hell clear no next', r3.ok && r3.newlyUnlocked === null && r3.progress.cleared.length === 3);
  const r4 = recordDifficultyClear(r3.progress, 'hell', boss);
  check('duplicate clear idempotent', r4.ok && r4.alreadyCleared
    && JSON.stringify(r4.progress) === JSON.stringify(r3.progress));
  const r5 = recordDifficultyClear(r2.progress, 'normal', boss);
  check('re-clear earlier idempotent', r5.ok && r5.alreadyCleared && r5.newlyUnlocked === null
    && JSON.stringify(r5.progress) === JSON.stringify(r2.progress));
}

// --- 해금: 경계/건너뛰기/조건 미달 ---
{
  const p0 = fresh();
  check('skip unlock hell blocked', attemptUnlockDifficulty(p0, 'hell').reason === 'difficulty_skip_blocked');
  check('unlock nightmare without clear blocked',
    attemptUnlockDifficulty(p0, 'nightmare').reason === 'prerequisite_not_cleared');
  check('clear locked nightmare blocked', recordDifficultyClear(p0, 'nightmare', boss).reason === 'difficulty_locked');
  check('clear locked hell blocked (skip)', recordDifficultyClear(p0, 'hell', boss).reason === 'difficulty_locked');
  check('no boss evidence rejected', recordDifficultyClear(p0, 'normal', {}).reason === 'clear_condition_not_met');
  check('boss false rejected', recordDifficultyClear(p0, 'normal', { bossDefeated: false }).reason === 'clear_condition_not_met');
  check('evidence null rejected no throw', recordDifficultyClear(p0, 'normal', null).reason === 'clear_condition_not_met');
  check('failed clear leaves progress unchanged',
    JSON.stringify(recordDifficultyClear(p0, 'normal', {}).progress) === JSON.stringify(p0));
  check('unlock normal idempotent', attemptUnlockDifficulty(p0, 'normal').alreadyUnlocked === true);
  // 클리어했지만 해금 미적용 중간 상태 → 명시 해금으로 마저 적용
  const pending = { unlocked: ['normal'], cleared: ['normal'],
    bossDefeated: { normal: true, nightmare: false, hell: false } };
  check('pending-unlock state valid', validateDifficultyProgress(pending).ok);
  const applied = attemptUnlockDifficulty(pending, 'nightmare');
  check('pending unlock applied', applied.ok && applied.newlyUnlocked === 'nightmare'
    && pending.unlocked.length === 1);
  const viaClear = recordDifficultyClear(pending, 'normal', boss);
  check('re-clear applies pending unlock', viaClear.ok && viaClear.alreadyCleared
    && viaClear.newlyUnlocked === 'nightmare');
  check('invalid target', attemptUnlockDifficulty(p0, 'inferno').reason === 'invalid_difficulty');
}

// --- 오염 진행도 거부 ---
{
  const corrupt = [
    null, undefined, 42, 'normal', [],
    {},
    { unlocked: [], cleared: [], bossDefeated: {} },
    { unlocked: ['nightmare'], cleared: [], bossDefeated: { nightmare: false } },
    { unlocked: ['normal', 'hell'], cleared: ['normal'], bossDefeated: { normal: true } }, // 건너뜀
    { unlocked: ['normal', 'normal'], cleared: [], bossDefeated: {} }, // 중복
    { unlocked: ['normal', 'nightmare'], cleared: [], bossDefeated: {} }, // 선행 클리어 없음
    { unlocked: ['normal', 'nightmare', 'hell'], cleared: ['normal'],
      bossDefeated: { normal: true, nightmare: false, hell: false } }, // 지옥 해금에 악몽 클리어 없음
    { unlocked: ['normal'], cleared: ['normal'], bossDefeated: { normal: false } }, // cleared≠boss
    { unlocked: ['normal'], cleared: [], bossDefeated: { normal: true } }, // boss≠cleared
    { unlocked: ['normal'], cleared: ['nightmare'],
      bossDefeated: { normal: false, nightmare: true } }, // 잠긴 난이도 클리어
    { unlocked: ['normal'], cleared: [], bossDefeated: { normal: 'yes' } },
    { unlocked: ['normal'], cleared: [], bossDefeated: { inferno: true } },
    { unlocked: 'normal', cleared: [], bossDefeated: {} },
    { unlocked: ['normal'], cleared: null, bossDefeated: {} },
  ];
  corrupt.forEach((c, i) => {
    check(`corrupt progress #${i} rejected`, validateDifficultyProgress(c).ok === false);
    check(`corrupt progress #${i} clear rejected`, recordDifficultyClear(c, 'normal', boss).ok === false);
    check(`corrupt progress #${i} entry rejected`, canEnterDifficulty(c, 'normal').ok === false);
  });
}

// --- 스케일링: 값/단조성/반올림 ---
{
  const base = { name: 'goblin', hp: 100, atk: 10, elementalResist: 10, dropRate: 10 };
  const n = scaleMonsterStats(base, 'normal').stats;
  const nm = scaleMonsterStats(base, 'nightmare').stats;
  const h = scaleMonsterStats(base, 'hell').stats;
  check('normal identity scale', n.hp === 100 && n.atk === 10 && n.elementalResist === 10 && n.dropRate === 10);
  check('nightmare scale', nm.hp === 350 && nm.atk === 22 && nm.elementalResist === 30 && nm.dropRate === 15);
  check('hell scale', h.hp === 900 && h.atk === 45 && h.elementalResist === 50 && h.dropRate === 25);
  check('scale monotonic hp/atk/resist/drop',
    n.hp < nm.hp && nm.hp < h.hp && n.atk < nm.atk && nm.atk < h.atk
    && n.elementalResist < nm.elementalResist && nm.elementalResist < h.elementalResist
    && n.dropRate < nm.dropRate && nm.dropRate < h.dropRate);
  check('extra fields preserved', h.name === 'goblin' && h.difficulty === 'hell');
  check('base stats unchanged', JSON.stringify(base)
    === JSON.stringify({ name: 'goblin', hp: 100, atk: 10, elementalResist: 10, dropRate: 10 }));
  // 반올림 규칙: Math.round (.5 올림), 최소 1
  check('rounding half up', scaleMonsterStats({ hp: 1, atk: 1 }, 'nightmare').stats.hp === 4); // 3.5→4
  check('rounding min 1', scaleMonsterStats({ hp: 0.1, atk: 0.1 }, 'normal').stats.hp === 1
    && scaleMonsterStats({ hp: 0.1, atk: 0.1 }, 'normal').stats.atk === 1);
  check('resist/drop 2dp rounding', scaleDropRate(3.333, 'nightmare').dropRate === 5
    && scaleElementalResist(10.126, 'normal').resist === 10.13);
  // resistances 맵
  const withMap = { hp: 50, atk: 5, resistances: { fire: 80, cold: 0 } };
  const scaledMap = scaleMonsterStats(withMap, 'hell').stats;
  check('resistances map scaled+capped', scaledMap.resistances.fire === RESIST_CAP
    && scaledMap.resistances.cold === 40);
  check('resistances input unchanged', withMap.resistances.fire === 80);
  // 기본값
  const defaults = scaleMonsterStats({ hp: 10, atk: 2 }, 'nightmare').stats;
  check('defaults resist/drop', defaults.elementalResist === 20 && defaults.dropRate === 0);
}

// --- 캡: 저항 면역 방지 / 드랍률 상한 ---
{
  check('resist cap hell', scaleElementalResist(80, 'hell').resist === RESIST_CAP);
  check('resist 100 capped not immune', scaleElementalResist(100, 'normal').resist === RESIST_CAP
    && scaleElementalResist(100, 'hell').resist === RESIST_CAP);
  check('resist at cap boundary', scaleElementalResist(55, 'hell').resist === 95
    && scaleElementalResist(54, 'hell').resist === 94);
  check('drop cap hell', scaleDropRate(50, 'hell').dropRate === DROP_RATE_CAP);
  check('drop 100 capped', scaleDropRate(100, 'normal').dropRate === DROP_RATE_CAP);
  check('drop zero stays zero', scaleDropRate(0, 'hell').dropRate === 0);
}

// --- 오염 스탯 거부 (무예외) ---
{
  const bad = [NaN, Infinity, -Infinity, -1, 0, '100', null, undefined, {}, []];
  for (const v of bad) {
    check(`bad hp ${String(v)}`, scaleMonsterStats({ hp: v, atk: 10 }, 'normal').reason === 'invalid_stats');
    check(`bad atk ${String(v)}`, scaleMonsterStats({ hp: 10, atk: v }, 'normal').reason === 'invalid_stats');
  }
  for (const v of [NaN, Infinity, -5, 101, '10', null]) {
    check(`bad resist ${String(v)}`, scaleElementalResist(v, 'hell').reason === 'invalid_stats');
    check(`bad drop ${String(v)}`, scaleDropRate(v, 'hell').reason === 'invalid_stats');
    check(`bad resist in stats ${String(v)}`,
      scaleMonsterStats({ hp: 10, atk: 1, elementalResist: v }, 'normal').ok === false);
  }
  check('bad resistances map', scaleMonsterStats({ hp: 10, atk: 1, resistances: { fire: NaN } }, 'normal').ok === false
    && scaleMonsterStats({ hp: 10, atk: 1, resistances: 5 }, 'normal').ok === false);
  check('bad stats container', scaleMonsterStats(null, 'normal').ok === false
    && scaleMonsterStats([], 'normal').ok === false
    && scaleMonsterStats({ hp: 10, atk: 1 }, 'inferno').reason === 'invalid_difficulty');
}

// --- 전용 드랍 계수/테이블 ---
{
  check('exclusive coefficient monotonic', getExclusiveDropCoefficient('normal').coefficient === 0
    && getExclusiveDropCoefficient('nightmare').coefficient === 1
    && getExclusiveDropCoefficient('hell').coefficient === 2.5);
  const n = exclusiveDropWeights('normal');
  check('normal no exclusive eligibility', n.entries.every((e) => !e.eligible && e.weight === 0));
  const nm = exclusiveDropWeights('nightmare');
  check('nightmare only nightmare-tier eligible',
    nm.entries.find((e) => e.id === 'nightmare_sigil').weight === 10
    && nm.entries.find((e) => e.id === 'hellfire_core').eligible === false);
  const h = exclusiveDropWeights('hell');
  check('hell weights scaled by coefficient',
    h.entries.find((e) => e.id === 'nightmare_sigil').weight === 25
    && h.entries.find((e) => e.id === 'hellfire_core').weight === 10
    && h.entries.find((e) => e.id === 'abyssal_relic').weight === 2.5);
  check('exclusive table frozen', Object.isFrozen(EXCLUSIVE_DROP_TABLE)
    && Object.isFrozen(DIFFICULTY_PROFILES.hell));
}

// --- RNG: 함수형/{next()}, 결정론, 비정상 거부 ---
{
  check('rollDrop function rng hit', rollDrop(10, 'normal', seq(0.05)).dropped === true);
  check('rollDrop {next} rng miss', rollDrop(10, 'normal', seqNext(0.5)).dropped === false);
  check('rollDrop scaled rate used', rollDrop(10, 'hell', seq(0.2)).dropped === true); // 25% > 20
  check('rollDrop boundary exclusive', rollDrop(10, 'normal', seq(0.1)).dropped === false);
  check('rollDrop deterministic', rollDrop(10, 'hell', seq(0.2)).dropped
    === rollDrop(10, 'hell', seq(0.2)).dropped);
  const badRngs = [null, undefined, 42, {}, { next: 1 }, () => NaN, () => Infinity,
    () => -0.1, () => 1, () => 1.5, () => '0.5', { next: () => NaN },
    () => { throw new Error('boom'); }];
  badRngs.forEach((r, i) => {
    check(`invalid rng #${i} rollDrop`, rollDrop(10, 'normal', r).reason === 'invalid_rng');
    check(`invalid rng #${i} rollExclusive`, rollExclusiveDrop('hell', r).reason === 'invalid_rng');
  });
  check('exclusive normal no drop', rollExclusiveDrop('normal', seq(0)).dropped === false);
  check('exclusive nightmare picks sigil', rollExclusiveDrop('nightmare', seq(0.99)).item === 'nightmare_sigil');
  // hell 가중치 25/10/2.5 (합 37.5): 0→sigil, 0.8→core(30), 0.99→relic
  check('exclusive hell weighted picks', rollExclusiveDrop('hell', seq(0)).item === 'nightmare_sigil'
    && rollExclusiveDrop('hell', seq(0.8)).item === 'hellfire_core'
    && rollExclusiveDrop('hell', seqNext(0.99)).item === 'abyssal_relic');
  check('exclusive deterministic', rollExclusiveDrop('hell', seq(0.8)).item
    === rollExclusiveDrop('hell', seq(0.8)).item);
  check('roll invalid difficulty', rollExclusiveDrop('inferno', seq(0)).reason === 'invalid_difficulty'
    && rollDrop(10, 'inferno', seq(0)).reason === 'invalid_difficulty');
}

// --- 통합: 최종 보스 결과 어댑터 (닷 보완) ---
// 본편 연결 시나리오를 그대로 재현한다: 일반 보스 처치는 다음 난이도를
// 열지 못하고, 해당 난이도 최종 보스 결과만 해금으로 이어진다.
{
  check('adapter in default export', def.recordFinalBossClear === recordFinalBossClear
    && def.createFinalBossResult === createFinalBossResult
    && def.FINAL_BOSS_RESULT_KIND === FINAL_BOSS_RESULT_KIND);
  const finalResult = (difficulty, bossId) => createFinalBossResult({
    bossKind: 'final', isFinalBoss: true, difficulty, bossId, defeated: true,
  }).result;

  // 1) 일반 보스: 발급 거부 + 결과 객체를 직접 넘겨도 해금 없음
  let progress = fresh();
  for (const bossKind of ['normal', 'regular', 'elite', 'miniboss', undefined]) {
    const issued = createFinalBossResult({
      bossKind, isFinalBoss: bossKind === undefined ? undefined : false,
      difficulty: 'normal', bossId: 'gatekeeper', defeated: true,
    });
    check(`regular boss (${String(bossKind)}) issuance rejected`,
      issued.ok === false && issued.reason === 'not_final_boss');
  }
  check('final kind but isFinalBoss false rejected', createFinalBossResult({
    bossKind: 'final', isFinalBoss: false, difficulty: 'normal',
    bossId: 'x', defeated: true,
  }).reason === 'not_final_boss');
  const regularResult = { bossKind: 'regular', isFinalBoss: false, difficulty: 'normal',
    bossId: 'gatekeeper', defeated: true, bossDefeated: true };
  const afterRegular = recordFinalBossClear(progress, regularResult);
  check('regular boss result does not unlock nightmare', afterRegular.ok === false
    && !canEnterDifficulty(afterRegular.progress, 'nightmare').allowed
    && afterRegular.progress.cleared.length === 0);
  check('progress unchanged after regular boss', JSON.stringify(progress) === JSON.stringify(fresh()));

  // 2) 위조 플래그: 플래그만/형태 흉내/복사본 전부 거부
  const forged = [
    { bossDefeated: true },
    { finalBossDefeated: true },
    { finalBossDefeated: true, difficulty: 'normal' },
    { kind: FINAL_BOSS_RESULT_KIND, bossKind: 'final', isFinalBoss: true,
      difficulty: 'normal', bossId: 'abyss_lord', defeated: true, outcome: 'defeated' },
    null, undefined, true, 'normal', [],
  ];
  forged.forEach((f, i) => {
    const r = recordFinalBossClear(progress, f);
    check(`forged flag #${i} rejected, no unlock`, r.ok === false
      && r.reason === 'invalid_final_boss_result'
      && !canEnterDifficulty(r.progress, 'nightmare').allowed);
  });
  const genuine = finalResult('normal', 'abyss_lord');
  check('issued result frozen + valid', Object.isFrozen(genuine)
    && validateFinalBossResult(genuine).ok
    && validateFinalBossResult(genuine, 'normal').difficulty === 'normal');
  check('spread copy of issued result rejected',
    recordFinalBossClear(progress, { ...genuine }).ok === false);
  check('JSON-restored copy rejected',
    recordFinalBossClear(progress, JSON.parse(JSON.stringify(genuine))).ok === false);
  check('Object.assign copy rejected',
    validateFinalBossResult(Object.assign({}, genuine)).ok === false);

  // 3) 미처치/모순/오염 descriptor 발급 거부 (무예외)
  const badDescriptors = [
    { bossKind: 'final', isFinalBoss: true, difficulty: 'normal', bossId: 'x', defeated: false },
    { bossKind: 'final', isFinalBoss: true, difficulty: 'normal', bossId: 'x' },
    { bossKind: 'final', isFinalBoss: true, difficulty: 'normal', bossId: 'x',
      defeated: true, outcome: 'escaped' },
    { bossKind: 'final', isFinalBoss: true, difficulty: 'normal', bossId: 'x',
      defeated: true, finalBossDefeated: false },
    { bossKind: 'final', isFinalBoss: true, difficulty: 'inferno', bossId: 'x', defeated: true },
    { bossKind: 'final', isFinalBoss: true, difficulty: 'normal', bossId: '  ', defeated: true },
    { bossKind: 'final', isFinalBoss: true, difficulty: 'normal', defeated: true },
    null, 42, [],
    { get bossKind() { throw new Error('boom'); } },
  ];
  badDescriptors.forEach((d, i) => {
    check(`bad final-boss descriptor #${i} rejected`, createFinalBossResult(d).ok === false);
  });
  // getter가 읽을 때마다 값을 바꿔도 발급 결과는 최초 읽은 값으로 고정
  let flips = 0;
  const flipIssued = createFinalBossResult({
    bossKind: 'final', isFinalBoss: true, bossId: 'x', defeated: true,
    get difficulty() { flips += 1; return flips === 1 ? 'normal' : 'hell'; },
  });
  check('getter flip cannot change issued difficulty',
    flipIssued.ok && flipIssued.result.difficulty === 'normal');

  // 4) 다른 난이도 최종 보스: 기대 난이도 불일치 + 잠긴 난이도 건너뛰기 차단
  const nightmareFinal = finalResult('nightmare', 'nightmare_abyss_lord');
  const mismatch = recordFinalBossClear(progress, 'normal', nightmareFinal);
  check('other-difficulty final boss mismatch rejected',
    mismatch.ok === false && mismatch.reason === 'final_boss_difficulty_mismatch'
    && !canEnterDifficulty(mismatch.progress, 'nightmare').allowed);
  const skip = recordFinalBossClear(progress, nightmareFinal);
  check('locked-difficulty final boss cannot skip-unlock',
    skip.ok === false && skip.reason === 'difficulty_locked'
    && skip.progress.unlocked.join() === 'normal' && skip.progress.cleared.length === 0);
  const hellFinal = finalResult('hell', 'hell_abyss_lord');
  check('hell final boss first cannot unlock anything',
    recordFinalBossClear(progress, hellFinal).reason === 'difficulty_locked');
  check('invalid expected difficulty rejected',
    recordFinalBossClear(progress, 'inferno', genuine).reason === 'invalid_difficulty');

  // 5) 정상 통합 흐름: 보통 최종 보스 → 악몽만, 악몽 일반 보스 → 지옥 안 열림,
  //    악몽 최종 보스 → 지옥. 중복 기록 멱등.
  const step1 = recordFinalBossClear(progress, 'normal', genuine);
  check('normal final boss unlocks nightmare only', step1.ok
    && step1.newlyUnlocked === 'nightmare' && step1.difficulty === 'normal'
    && step1.bossId === 'abyss_lord' && step1.source === FINAL_BOSS_RESULT_KIND
    && canEnterDifficulty(step1.progress, 'nightmare').allowed
    && !canEnterDifficulty(step1.progress, 'hell').allowed);
  check('input progress still unchanged', JSON.stringify(progress) === JSON.stringify(fresh()));
  progress = step1.progress;
  const dup = recordFinalBossClear(progress, genuine);
  check('duplicate final boss record idempotent', dup.ok && dup.alreadyCleared
    && dup.newlyUnlocked === null
    && JSON.stringify(dup.progress) === JSON.stringify(progress));
  const nightmareRegular = recordFinalBossClear(progress, {
    bossKind: 'regular', isFinalBoss: false, difficulty: 'nightmare',
    bossId: 'nightmare_gatekeeper', defeated: true, bossDefeated: true,
  });
  check('nightmare regular boss does not unlock hell', nightmareRegular.ok === false
    && !canEnterDifficulty(nightmareRegular.progress, 'hell').allowed);
  const step2 = recordFinalBossClear(progress, nightmareFinal);
  check('nightmare final boss unlocks hell', step2.ok && step2.newlyUnlocked === 'hell'
    && canEnterDifficulty(step2.progress, 'hell').allowed);
  const step3 = recordFinalBossClear(step2.progress, hellFinal);
  check('hell final boss clears with no next', step3.ok && step3.newlyUnlocked === null
    && step3.progress.cleared.join() === 'normal,nightmare,hell'
    && validateDifficultyProgress(step3.progress).ok);
  // 오염 progress + 진짜 결과여도 거부, 입력 무변경
  const corruptProgress = { unlocked: ['normal', 'hell'], cleared: [], bossDefeated: {} };
  check('corrupt progress rejected via adapter',
    recordFinalBossClear(corruptProgress, genuine).reason === 'invalid_progress'
    && corruptProgress.unlocked.join() === 'normal,hell');
}

console.log(`rpg_difficulty_modes_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
