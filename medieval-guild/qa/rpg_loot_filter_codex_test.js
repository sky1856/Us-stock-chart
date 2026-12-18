// loot_filter_codex.js 단위 테스트 (MUSE, 블록 14) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_loot_filter_codex_test.js
import {
  LOOT_GRADES, LOOT_PRESETS, DEFAULT_LOOT_SETTINGS, LOOT_CODEX,
  normalizeGrade, gradeRank, getPreset, listPresets, rngValue,
  protectionReason, isProtected, statScore, validateFilter, resolveFilter,
  validDropId, dropIdOf, hasDropId, isPreviewItem, requireDropId,
  DROP_ID_REQUIRED_ACTIONS,
  dismantleYield, evaluateLoot, evaluateLootBatch, settleLootDismantles,
  validateLootFilterData,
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
  { uid: 'p1', grade: 'common', statScore: 1 }, { preset: '초반 수집' }).action === 'pickup');
check('early dismantles common stat4 (on)', evaluateLoot(
  { uid: 'p2', grade: 'common', statScore: 4 }, { preset: 'early_collection', autoDismantle: true }).action === 'dismantle');
check('early boundary stat5 pickup (on)', evaluateLoot(
  { uid: 'p3', grade: 'common', statScore: 5 }, { preset: 'early_collection', autoDismantle: true }).action === 'pickup');
check('hunt rare pickup', evaluateLoot(
  { uid: 'p4', grade: 'rare', statScore: 1 }, { preset: 'legendary_hunt', autoDismantle: true }).action === 'pickup');
check('hunt fine stat40 boundary pickup', evaluateLoot(
  { uid: 'p5', grade: 'fine', statScore: 40 }, { preset: 'legendary_hunt', autoDismantle: true }).action === 'pickup');
check('hunt fine stat39 dismantle', evaluateLoot(
  { uid: 'p6', grade: 'fine', statScore: 39 }, { preset: 'legendary_hunt', autoDismantle: true }).action === 'dismantle');
check('speed common stat25 boundary pickup', evaluateLoot(
  { uid: 'p7', grade: 'common', statScore: 25 }, { preset: 'speed_run', autoDismantle: true }).action === 'pickup');
check('speed common stat24 dismantle', evaluateLoot(
  { uid: 'p8', grade: 'common', statScore: 24 }, { preset: 'speed_run', autoDismantle: true }).action === 'dismantle');
check('speed fine low pickup by grade', evaluateLoot(
  { uid: 'p9', grade: 'fine', statScore: 1 }, { preset: 'speed_run', autoDismantle: true }).action === 'pickup');
check('unknown preset preserve', (() => {
  const d = evaluateLoot({ uid: 'p10', grade: 'common', statScore: 1 }, { preset: 'nope', autoDismantle: true });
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
  { uid: 'c1', grade: 'rare', statScore: 5 },
  { autoDismantle: true, filter: { dismantleGrades: ['rare'], dismantleBelowStat: 10 } },
).action === 'dismantle');
check('custom threshold boundary pickup', evaluateLoot(
  { uid: 'c2', grade: 'rare', statScore: 10 },
  { autoDismantle: true, filter: { dismantleGrades: ['rare'], dismantleBelowStat: 10 } },
).action === 'pickup');

// 분해 전환값 + RNG 양쪽 호환
const rareItem = { uid: 'y1', grade: 'rare', statScore: 20 };
const yNoRng = dismantleYield(rareItem);
check('yield deterministic no rng', yNoRng.silver === 30 && yNoRng.stones === 1 && !yNoRng.bonusStone);
check('yield fn rng bonus', dismantleYield(rareItem, () => 0.1).stones === 2);
check('yield obj rng bonus', dismantleYield(rareItem, { next: () => 0.1 }).stones === 2);
check('yield rng boundary 0.2 no bonus', dismantleYield(rareItem, () => 0.2).stones === 1
  && dismantleYield(rareItem, { next: () => 0.99 }).stones === 1);
check('yield bad rng ignored', dismantleYield(rareItem, () => NaN).stones === 1
  && dismantleYield(rareItem, {}).stones === 1);
check('yield price cap', dismantleYield({ uid: 'y2', grade: 'epic', statScore: 100, price: 100 }).silver === 40);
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
  { grade: 'common', statScore: 1 }, // ID 없음: 미리보기 보존(보상 0)
  { grade: 'common', statScore: 1 },
  { uid: 'd3', grade: 'rare', statScore: 50 },
];
const snapshot = JSON.stringify(batchItems);
const batch = evaluateLootBatch(batchItems, { preset: 'speed_run', autoDismantle: true });
check('batch duplicate preserved', batch.decisions[1].action === 'preserve'
  && batch.decisions[1].reason === 'duplicate_item' && batch.decisions[1].yield.silver === 0);
check('batch totals', batch.totals.dismantle === 1 && batch.totals.preserve === 4
  && batch.totals.pickup === 1 && batch.totals.silver === 3 && batch.totals.stones === 0);
check('batch no-id preserved', batch.decisions[3].reason === 'missing_drop_id'
  && batch.decisions[4].reason === 'missing_drop_id'
  && batch.decisions[3].yield.silver === 0 && batch.decisions[4].yield.silver === 0);
check('batch input unchanged', JSON.stringify(batchItems) === snapshot);
check('batch non-array empty', evaluateLootBatch(null).decisions.length === 0
  && evaluateLootBatch('x').totals.silver === 0);
const batchOff = evaluateLootBatch(batchItems, { preset: 'speed_run' });
check('batch default off no dismantle', batchOff.totals.dismantle === 0 && batchOff.totals.silver === 0);

// 유효 드롭 ID 필수 (닷 #91 리뷰 7833563065): ID 없는 미리보기는 보존·보상0·난수 미소비
check('validDropId', validDropId('drop_1') === 'drop_1' && validDropId('') === null
  && validDropId('   ') === null && validDropId(null) === null && validDropId(7) === null);
check('dropIdOf uid/dropId only', dropIdOf({ uid: 'a' }) === 'a'
  && dropIdOf({ dropId: 'b' }) === 'b' && dropIdOf({ id: 'template_1' }) === null
  && dropIdOf({ uid: '', dropId: 'b' }) === 'b' && dropIdOf(null) === null);
check('hasDropId/isPreviewItem', hasDropId({ uid: 'a' }) && !hasDropId({ grade: 'common' })
  && isPreviewItem({ grade: 'common' }) && !isPreviewItem({ uid: 'a' }) && !isPreviewItem(null));
check('requireDropId actions', DROP_ID_REQUIRED_ACTIONS.join(',') === 'grant,equip,dismantle,persist'
  && requireDropId({ uid: 'a' }, 'dismantle').ok
  && requireDropId({ grade: 'common' }, 'grant').reason === 'missing_drop_id'
  && requireDropId({ uid: 'a' }, 'sell').reason === 'unknown_action');
check('codex drop id rule', LOOT_CODEX.previewReason === 'missing_drop_id'
  && LOOT_CODEX.dropIdRequiredActions.includes('dismantle'));

// 닷 반례 그대로: ID 없는 일반 장비 한 개를 같은 배열에 두 번, 세 프리셋 모두
for (const preset of ['early_collection', 'legendary_hunt', 'speed_run']) {
  const preview = { grade: 'common', statScore: 1 };
  let calls = 0;
  const b = evaluateLootBatch([preview, preview], {
    preset, autoDismantle: true, rng: () => { calls += 1; return 0; },
  });
  check(`dot counterexample ${preset}`, b.totals.dismantle === 0 && b.totals.preserve === 2
    && b.totals.silver === 0 && b.totals.stones === 0 && calls === 0
    && b.decisions.every((d) => d.action === 'preserve' && d.reason === 'missing_drop_id'
      && d.yield.silver === 0 && d.yield.stones === 0));
}
// 잘못된 ID 형태 전부 미리보기 취급 + 줍기(지급)도 차단 + yield 직접 호출도 0
for (const bad of [null, '', '   ', 7, {}, []]) {
  let calls = 0;
  const rng = () => { calls += 1; return 0; };
  const item = { uid: bad, grade: 'rare', statScore: 99 };
  const d = evaluateLoot(item, { preset: 'legendary_hunt', autoDismantle: true, rng });
  const y = dismantleYield({ uid: bad, grade: 'common', statScore: 1 }, rng);
  check(`bad drop id ${JSON.stringify(bad)}`, d.action === 'preserve'
    && d.reason === 'missing_drop_id' && y.silver === 0 && y.stones === 0 && calls === 0);
}
check('template id is not drop id', evaluateLoot(
  { id: 'sword_common', grade: 'common', statScore: 1 },
  { preset: 'speed_run', autoDismantle: true }).reason === 'missing_drop_id');
check('dropId alias dismantles', evaluateLoot(
  { dropId: 'drop_9', grade: 'common', statScore: 1 },
  { preset: 'speed_run', autoDismantle: true }).action === 'dismantle');

// 정산: 전리품 제거·보상·처리 ID를 하나의 새 state 로 한 번에 반환
const settleState = {
  loot: [
    { uid: 's1', grade: 'common', statScore: 1 }, // 분해: 은화 3 + 보너스 강화석 1
    { uid: 's2', grade: 'legendary', statScore: 1 }, // 보호: 잔류
    { grade: 'common', statScore: 1 }, // ID 없음: 잔류·보상 0
    { uid: 's3', grade: 'rare', statScore: 50 }, // 줍기 판정: 잔류(지급은 본체)
  ],
  silver: 287.20896, stones: 2, processedDropIds: ['old1'],
};
const settleSnapshot = JSON.stringify(settleState);
let settleRngCalls = 0;
const settled = settleLootDismantles(settleState, {
  preset: 'speed_run', autoDismantle: true,
  rng: () => { settleRngCalls += 1; return 0; },
});
check('settle ok one removal', settled.ok && settled.removedIds.join(',') === 's1'
  && settled.state !== settleState && settled.state.loot.length === 3
  && !settled.state.loot.some((it) => it.uid === 's1'));
check('settle reward+processed together', settled.reward.silver === 3 && settled.reward.stones === 1
  && Math.abs(settled.state.silver - 290.20896) < 1e-9 && settled.state.stones === 3
  && settled.state.processedDropIds.join(',') === 'old1,s1' && settleRngCalls === 1);
check('settle input unchanged', JSON.stringify(settleState) === settleSnapshot);
// 저장→재로딩 후 같은 정산 재시도: 무변경·보상 0·난수 미소비
const reloaded = JSON.parse(JSON.stringify(settled.state));
let retryRngCalls = 0;
const retried = settleLootDismantles(reloaded, {
  preset: 'speed_run', autoDismantle: true,
  rng: () => { retryRngCalls += 1; return 0; },
});
check('settle retry after reload idempotent', retried.ok && retried.state === reloaded
  && retried.removedIds.length === 0 && retried.reward.silver === 0
  && retried.reward.stones === 0 && retryRngCalls === 0);
// 옛 loot 재생(처리 ID는 이미 원장에 있음): 제거·보상·난수 없이 보존
const stale = {
  loot: [{ uid: 's1', grade: 'common', statScore: 1 }],
  silver: 10, stones: 0, processedDropIds: ['s1'],
};
let staleRngCalls = 0;
const staleResult = settleLootDismantles(stale, {
  preset: 'speed_run', autoDismantle: true,
  rng: () => { staleRngCalls += 1; return 0; },
});
check('settle already processed preserved', staleResult.ok && staleResult.state === stale
  && staleResult.decisions[0].reason === 'already_processed'
  && staleResult.reward.silver === 0 && staleRngCalls === 0);
// 같은 유효 ID 중복 loot: 1개만 제거·보상, 처리 ID 1회 기록
const dupState = {
  loot: [
    { uid: 'd9', grade: 'common', statScore: 1 },
    { uid: 'd9', grade: 'common', statScore: 1 },
    { uid: 'd10', grade: 'common', statScore: 1 },
  ],
  silver: 0, stones: 0, processedDropIds: [],
};
const dupSettled = settleLootDismantles(dupState, { preset: 'speed_run', autoDismantle: true });
check('settle duplicate id once', dupSettled.ok
  && dupSettled.removedIds.join(',') === 'd9,d10' && dupSettled.reward.silver === 6
  && dupSettled.state.loot.length === 1
  && dupSettled.state.processedDropIds.join(',') === 'd9,d10'
  && dupSettled.decisions[1].reason === 'duplicate_item');
// 자동 분해 꺼짐: 제거·보상 없이 원본 참조 그대로
const offSettled = settleLootDismantles(settleState, { preset: 'speed_run' });
check('settle auto off no-op', offSettled.ok && offSettled.state === settleState
  && offSettled.removedIds.length === 0 && offSettled.reward.silver === 0);
// 손상 state/미지 프리셋: 전체 거부·원본 참조·난수 미소비 (0으로 덮지 않음)
const corruptStates = [
  ['negative silver', { loot: [], silver: -1, stones: 0, processedDropIds: [] }],
  ['nan silver', { loot: [], silver: NaN, stones: 0, processedDropIds: [] }],
  ['string silver', { loot: [], silver: '10', stones: 0, processedDropIds: [] }],
  ['fractional stones', { loot: [], silver: 0, stones: 1.5, processedDropIds: [] }],
  ['negative stones', { loot: [], silver: 0, stones: -1, processedDropIds: [] }],
  ['loot not array', { loot: {}, silver: 0, stones: 0, processedDropIds: [] }],
  ['processed not array', { loot: [], silver: 0, stones: 0, processedDropIds: 's1' }],
  ['processed bad id', { loot: [], silver: 0, stones: 0, processedDropIds: [''] }],
  ['processed duplicate', { loot: [], silver: 0, stones: 0, processedDropIds: ['s1', 's1'] }],
];
for (const [name, badState] of corruptStates) {
  let calls = 0;
  const r = settleLootDismantles(
    { ...badState, loot: Array.isArray(badState.loot) && badState.loot.length === 0
      ? [{ uid: 'x1', grade: 'common', statScore: 1 }] : badState.loot },
    { preset: 'speed_run', autoDismantle: true, rng: () => { calls += 1; return 0; } },
  );
  check(`settle corrupt ${name}`, !r.ok && r.reward.silver === 0 && calls === 0);
}
check('settle corrupt keeps reference', (() => {
  const badState = { loot: [], silver: -5, stones: 0, processedDropIds: [] };
  return settleLootDismantles(badState, { autoDismantle: true }).state === badState;
})());
check('settle unknown preset rejected', (() => {
  let calls = 0;
  const r = settleLootDismantles(settleState, {
    preset: 'nope', autoDismantle: true, rng: () => { calls += 1; return 0; },
  });
  return !r.ok && r.reason === 'unknown_preset' && r.state === settleState && calls === 0;
})());
check('settle invalid state', !settleLootDismantles(null).ok
  && !settleLootDismantles([]).ok && settleLootDismantles(null).state === null);

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
