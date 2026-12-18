// loot_filter_codex.js 단위 테스트 (MUSE, 블록 14) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_loot_filter_codex_test.js
import {
  LOOT_GRADES, LOOT_PRESETS, DEFAULT_LOOT_SETTINGS, LOOT_CODEX,
  normalizeGrade, gradeRank, getPreset, listPresets, rngValue,
  protectionReason, isProtected, statScore, validateFilter, resolveFilter,
  dismantleYield, evaluateLoot, evaluateLootBatch, validateLootFilterData,
} from '../src/rpg/loot_filter_codex.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}

// 데이터/프리셋
check('data valid', validateLootFilterData().length === 0);
check('grades 6', LOOT_GRADES.length === 6);
check('presets 3', LOOT_PRESETS.length === 3 && listPresets().length === 3);
check('preset names', ['초반 수집', '전설 사냥', '스피드 런'].every((n) => getPreset(n)));
check('preset by id', getPreset('speed_run').name === '스피드 런');
check('preset unknown null', getPreset('nope') === null && getPreset(null) === null);
check('default autoDismantle off', DEFAULT_LOOT_SETTINGS.autoDismantle === false
  && LOOT_CODEX.defaultAutoDismantle === false);
check('resolve default off', resolveFilter().autoDismantle === false);
check('resolve explicit on', resolveFilter({ autoDismantle: true }).autoDismantle === true);
check('resolve truthy-not-true stays off', resolveFilter({ autoDismantle: 1 }).autoDismantle === false
  && resolveFilter({ autoDismantle: 'yes' }).autoDismantle === false);
check('resolve unknown preset null', resolveFilter({ preset: 'nope' }) === null);

// 등급 정규화
check('grade ko aliases', normalizeGrade('전설') === 'legendary' && normalizeGrade('일반') === 'common'
  && normalizeGrade('유물') === 'relic' && normalizeGrade('희귀') === 'rare');
check('grade rank order', gradeRank('common') < gradeRank('rare')
  && gradeRank('rare') < gradeRank('legendary'));
check('grade unknown null', normalizeGrade('mythic') === null && gradeRank('???') === null
  && normalizeGrade(undefined) === null && normalizeGrade(3) === null);

// 스탯 점수
check('statScore explicit', statScore({ statScore: 42, stats: { atk: 1 } }) === 42);
check('statScore sum', statScore({ stats: { atk: 5, def: 3, speed: -1 } }) === 7);
check('statScore effects', statScore({ effects: { atk: 2, luck: 2 } }) === 4);
check('statScore invalid 0', statScore(null) === 0 && statScore({ stats: { atk: NaN } }) === 0
  && statScore({ statScore: -5 }) === 0);

// 보호 가드: 전설/세트/보석/유물/퀘스트/장착/잠금/미지등급
const protectedItems = [
  ['legendary', { grade: 'legendary', statScore: 1 }],
  ['legendary ko', { grade: '전설', statScore: 1 }],
  ['set', { grade: 'common', setId: 'salt_set', statScore: 1 }],
  ['set tag', { grade: 'fine', tags: ['세트'], statScore: 1 }],
  ['gem', { grade: 'common', kind: 'gem', statScore: 1 }],
  ['gem socketed', { grade: 'rare', socketedGems: ['ruby'], statScore: 1 }],
  ['relic grade', { grade: 'relic', statScore: 1 }],
  ['relic flag low grade', { grade: 'common', isRelic: true, statScore: 1 }],
  ['quest', { grade: 'common', questItem: true, statScore: 1 }],
  ['quest tag', { grade: 'fine', tags: ['quest'], statScore: 1 }],
  ['equipped', { grade: 'common', equipped: true, statScore: 1 }],
  ['locked', { grade: 'common', locked: true, statScore: 1 }],
  ['unknown grade', { grade: 'mythic', statScore: 1 }],
  ['missing grade', { statScore: 1 }],
];
for (const [name, item] of protectedItems) {
  check(`protected ${name}`, isProtected(item) && protectionReason(item) !== null);
  // 어떤 프리셋 + 자동분해 켜짐 + 악성 커스텀 필터에서도 절대 분해 안 됨
  for (const preset of ['early_collection', 'legendary_hunt', 'speed_run']) {
    const d = evaluateLoot(item, {
      preset, autoDismantle: true,
      filter: { dismantleGrades: ['common', 'fine', 'rare', 'legendary', 'relic'], dismantleBelowStat: 999 },
    });
    check(`never dismantle ${name} @${preset}`, d.action === 'preserve' && d.yield.silver === 0);
  }
  const y = dismantleYield(item, () => 0);
  check(`yield zero ${name}`, y.silver === 0 && y.stones === 0);
}
check('unprotected common', !isProtected({ grade: 'common', statScore: 1 }));
check('empty sockets not gem', !isProtected({ grade: 'rare', sockets: [null, null] }));

// 자동 분해 기본 끔 (닷 ACK)
const junk = { uid: 'a1', grade: 'fine', statScore: 10 };
const offDecision = evaluateLoot(junk, { preset: 'legendary_hunt' });
check('default off leaves junk', offDecision.action === 'leave'
  && offDecision.reason === 'auto_dismantle_off' && offDecision.yield.silver === 0);
const onDecision = evaluateLoot(junk, { preset: 'legendary_hunt', autoDismantle: true });
check('explicit on dismantles junk', onDecision.action === 'dismantle' && onDecision.yield.silver > 0);

// 프리셋 판정 + 경계값
check('early picks common low (off)', evaluateLoot(
  { grade: 'common', statScore: 1 }, { preset: '초반 수집' }).action === 'pickup');
check('early dismantles common stat4 (on)', evaluateLoot(
  { grade: 'common', statScore: 4 }, { preset: 'early_collection', autoDismantle: true }).action === 'dismantle');
check('early boundary stat5 pickup (on)', evaluateLoot(
  { grade: 'common', statScore: 5 }, { preset: 'early_collection', autoDismantle: true }).action === 'pickup');
check('hunt rare pickup', evaluateLoot(
  { grade: 'rare', statScore: 1 }, { preset: 'legendary_hunt', autoDismantle: true }).action === 'pickup');
check('hunt fine stat40 boundary pickup', evaluateLoot(
  { grade: 'fine', statScore: 40 }, { preset: 'legendary_hunt', autoDismantle: true }).action === 'pickup');
check('hunt fine stat39 dismantle', evaluateLoot(
  { grade: 'fine', statScore: 39 }, { preset: 'legendary_hunt', autoDismantle: true }).action === 'dismantle');
check('speed common stat25 boundary pickup', evaluateLoot(
  { grade: 'common', statScore: 25 }, { preset: 'speed_run', autoDismantle: true }).action === 'pickup');
check('speed common stat24 dismantle', evaluateLoot(
  { grade: 'common', statScore: 24 }, { preset: 'speed_run', autoDismantle: true }).action === 'dismantle');
check('speed fine low pickup by grade', evaluateLoot(
  { grade: 'fine', statScore: 1 }, { preset: 'speed_run', autoDismantle: true }).action === 'pickup');
check('unknown preset preserve', (() => {
  const d = evaluateLoot({ grade: 'common', statScore: 1 }, { preset: 'nope', autoDismantle: true });
  return d.action === 'preserve' && d.reason === 'unknown_preset' && d.ok === false;
})());
check('invalid item preserve', evaluateLoot(null, { autoDismantle: true }).action === 'preserve'
  && evaluateLoot('sword', {}).ok === false);

// 커스텀 필터 검증 (잘못된 입력 반례)
check('validate ok empty', validateFilter(null).length === 0 && validateFilter({}).length === 0);
check('validate legendary dismantle flagged',
  validateFilter({ dismantleGrades: ['legendary'] }).includes('protected_grade_dismantle:legendary'));
check('validate relic dismantle flagged',
  validateFilter({ dismantleGrades: ['유물'] }).includes('protected_grade_dismantle:relic'));
check('validate unknown grade flagged',
  validateFilter({ dismantleGrades: ['mythic'] }).some((e) => e.startsWith('unknown_grade')));
check('validate unknown preset flagged',
  validateFilter({ preset: 'nope' }).some((e) => e.startsWith('unknown_preset')));
check('validate bad threshold flagged',
  validateFilter({ dismantleBelowStat: -1 }).length === 1
  && validateFilter({ pickupMinRank: 99 }).length === 1);
check('custom dismantleGrades rare', evaluateLoot(
  { grade: 'rare', statScore: 5 },
  { autoDismantle: true, filter: { dismantleGrades: ['rare'], dismantleBelowStat: 10 } },
).action === 'dismantle');
check('custom threshold boundary pickup', evaluateLoot(
  { grade: 'rare', statScore: 10 },
  { autoDismantle: true, filter: { dismantleGrades: ['rare'], dismantleBelowStat: 10 } },
).action === 'pickup');

// 분해 전환값 + RNG 양쪽 호환
const rareItem = { grade: 'rare', statScore: 20 };
const yNoRng = dismantleYield(rareItem);
check('yield deterministic no rng', yNoRng.silver === 30 && yNoRng.stones === 1 && !yNoRng.bonusStone);
check('yield fn rng bonus', dismantleYield(rareItem, () => 0.1).stones === 2);
check('yield obj rng bonus', dismantleYield(rareItem, { next: () => 0.1 }).stones === 2);
check('yield rng boundary 0.2 no bonus', dismantleYield(rareItem, () => 0.2).stones === 1
  && dismantleYield(rareItem, { next: () => 0.99 }).stones === 1);
check('yield bad rng ignored', dismantleYield(rareItem, () => NaN).stones === 1
  && dismantleYield(rareItem, {}).stones === 1);
check('yield price cap', dismantleYield({ grade: 'epic', statScore: 100, price: 100 }).silver === 40);
check('rngValue both forms', rngValue(() => 0.5) === 0.5 && rngValue({ next: () => 0.5 }) === 0.5
  && rngValue(null) === null && rngValue(() => 2) === 0.999999);
// 보호 아이템은 RNG 를 소비하지 않는다
let rngCalls = 0;
evaluateLoot({ grade: 'legendary', statScore: 1 },
  { autoDismantle: true, rng: () => { rngCalls += 1; return 0; } });
dismantleYield({ grade: 'common', locked: true }, { next: () => { rngCalls += 1; return 0; } });
check('protected does not consume rng', rngCalls === 0);

// 배치: 중복 uid 1회만, 입력 무변경, 합계
const batchItems = [
  { uid: 'd1', grade: 'common', statScore: 1 },
  { uid: 'd1', grade: 'common', statScore: 1 }, // 중복: 보상 중복 계산 금지
  { uid: 'd2', grade: 'legendary', statScore: 1 },
  { grade: 'common', statScore: 1 }, // uid 없음: 별도 드롭
  { grade: 'common', statScore: 1 },
  { uid: 'd3', grade: 'rare', statScore: 50 },
];
const snapshot = JSON.stringify(batchItems);
const batch = evaluateLootBatch(batchItems, { preset: 'speed_run', autoDismantle: true });
check('batch duplicate preserved', batch.decisions[1].action === 'preserve'
  && batch.decisions[1].reason === 'duplicate_item' && batch.decisions[1].yield.silver === 0);
check('batch totals', batch.totals.dismantle === 3 && batch.totals.preserve === 2
  && batch.totals.pickup === 1 && batch.totals.silver === 9);
check('batch input unchanged', JSON.stringify(batchItems) === snapshot);
check('batch non-array empty', evaluateLootBatch(null).decisions.length === 0
  && evaluateLootBatch('x').totals.silver === 0);
const batchOff = evaluateLootBatch(batchItems, { preset: 'speed_run' });
check('batch default off no dismantle', batchOff.totals.dismantle === 0 && batchOff.totals.silver === 0);

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
