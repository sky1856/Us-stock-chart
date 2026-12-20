// test_bounty_board_quests_yy5.js — YY5 현상수배 의뢰 15종 QA
import {
  BOUNTY_QUESTS, MAX_ACTIVE_BOUNTIES, DAILY_BOARD_SIZE,
  validateQuest, validateCatalog, getQuest, listQuests,
  planDailyBoard, planAccept, planComplete,
} from '../src/rpg/bounty_board_quests_yy5.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL ${name}`); }
}
const clone = (q) => ({ ...q, objective: { ...q.objective }, reward: { ...q.reward } });

// 카탈로그 기본
check('catalog ok', validateCatalog().ok);
check('15 quests', BOUNTY_QUESTS.length === 15);
check('daily 9', listQuests({ cadence: 'daily' }).quests.length === 9);
check('repeatable 6', listQuests({ cadence: 'repeatable' }).quests.length === 6);
check('wanted 2', listQuests({ tier: 'wanted' }).quests.length === 2);
check('elite 5', listQuests({ tier: 'elite' }).quests.length === 5);
check('normal 8', listQuests({ tier: 'normal' }).quests.length === 8);
for (const q of BOUNTY_QUESTS) check(`validate ${q.id}`, validateQuest(q).ok);
check('unique ids', new Set(BOUNTY_QUESTS.map((q) => q.id)).size === 15);
check('getQuest copy', getQuest('bounty_salt_bandits').nameKo === '소금 도적 소탕');
check('getQuest unknown', getQuest('constructor') === null);
check('getQuest numeric', getQuest(42) === null);
check('list filter bad cadence', !listQuests({ cadence: 'weekly' }).ok);
check('list filter getter', !listQuests(Object.defineProperty({}, 'tier', { enumerable: true, get() { throw new Error('x'); } })).ok);

// 변조 반례
const base = clone(BOUNTY_QUESTS[0]);
check('english name rejected', !validateQuest({ ...base, nameKo: 'Bandits' }).ok);
check('numeric name rejected', !validateQuest({ ...base, nameKo: 123 }).ok);
check('unregistered zone', !validateQuest({ ...base, zoneId: 'nowhere' }).ok);
check('prototype zone', !validateQuest({ ...base, zoneId: 'constructor' }).ok);
check('unregistered cadence', !validateQuest({ ...base, cadence: 'weekly' }).ok);
check('objective type fly', !validateQuest({ ...base, objective: { type: 'fly', targetId: 'salt_bandit', count: 1 } }).ok);
check('objective target mismatch', !validateQuest({ ...base, objective: { type: 'defeat', targetId: 'marsh_herb', count: 3 } }).ok);
check('objective count huge', !validateQuest({ ...base, objective: { type: 'defeat', targetId: 'salt_bandit', count: 1e250 } }).ok);
check('objective count zero', !validateQuest({ ...base, objective: { type: 'defeat', targetId: 'salt_bandit', count: 0 } }).ok);
check('reward above band', !validateQuest({ ...base, reward: { silver: 500, xp: 120 } }).ok);
check('reward NaN', !validateQuest({ ...base, reward: { silver: NaN, xp: 120 } }).ok);
check('level below tier min', !validateQuest({ ...clone(BOUNTY_QUESTS.find((q) => q.tier === 'wanted')), requiredLevel: 5 }).ok);
check('wanted repeatable rejected', !validateQuest({ ...clone(BOUNTY_QUESTS.find((q) => q.tier === 'wanted')), cadence: 'repeatable' }).ok);
check('wanted count 2 rejected', !validateQuest({ ...clone(BOUNTY_QUESTS.find((q) => q.tier === 'wanted')), objective: { type: 'defeat', targetId: 'catacomb_warden', count: 2 } }).ok);
check('extra key rejected', !validateQuest({ ...base, cheat: true }).ok);
check('missing key rejected', !validateQuest((() => { const q = clone(base); delete q.reward; return q; })()).ok);
let getterRan = false;
const evil = clone(base);
Object.defineProperty(evil, 'reward', { enumerable: true, get() { getterRan = true; return { silver: 1, xp: 1 }; } });
check('throwing getter rejected', !validateQuest(evil).ok && getterRan === false);
check('catalog empty rejected', !validateCatalog([]).ok);
const sparse = [...BOUNTY_QUESTS];
delete sparse[3];
check('catalog sparse rejected', !validateCatalog(sparse).ok);
check('catalog duplicate rejected', !validateCatalog([...BOUNTY_QUESTS.slice(0, 14), BOUNTY_QUESTS[0]]).ok);

// 일일 게시판 결정론
const board = planDailyBoard('2026-12-21');
check('board ok', board.ok);
check('board daily size', board.dailyQuestIds.length === DAILY_BOARD_SIZE);
check('board repeatable 6', board.repeatableQuestIds.length === 6);
check('board unique', new Set(board.questIds).size === board.questIds.length);
check('board has wanted', board.dailyQuestIds.some((id) => getQuest(id).tier === 'wanted'));
check('board deterministic', JSON.stringify(planDailyBoard('2026-12-21').questIds) === JSON.stringify(board.questIds));
for (const day of ['2026-12-22', '2027-01-01', '2027-02-28', '2028-02-29']) {
  const b = planDailyBoard(day);
  check(`board ${day} wanted`, b.ok && b.dailyQuestIds.some((id) => getQuest(id).tier === 'wanted'));
}
check('board bad day', !planDailyBoard('2026-02-30').ok);
check('board bad format', !planDailyBoard('20261221').ok);
check('board numeric day', !planDailyBoard(20261221).ok);

// 수락 계획
const onBoard = board.dailyQuestIds[0];
const onBoardQuest = getQuest(onBoard);
const acceptBase = { questId: onBoard, playerLevel: 30, activeQuestIds: [], completedDailyIds: [], dayKey: '2026-12-21' };
check('accept daily ok', planAccept(acceptBase).ok);
check('accept expires same day', planAccept(acceptBase).expiresDayKey === '2026-12-21');
check('accept level low', !planAccept({ ...acceptBase, playerLevel: onBoardQuest.requiredLevel - 1 }).ok);
check('accept already active', !planAccept({ ...acceptBase, activeQuestIds: [onBoard] }).ok);
check('accept full', !planAccept({ ...acceptBase, activeQuestIds: ['a', 'b', 'c'] }).ok && MAX_ACTIVE_BOUNTIES === 3);
check('accept completed today', !planAccept({ ...acceptBase, completedDailyIds: [onBoard] }).ok);
const offBoard = BOUNTY_QUESTS.find((q) => q.cadence === 'daily' && !board.dailyQuestIds.includes(q.id));
check('accept off board rejected', !planAccept({ ...acceptBase, questId: offBoard.id }).ok);
check('accept repeatable ok', planAccept({ questId: 'bounty_salt_delivery', playerLevel: 2, activeQuestIds: [], completedDailyIds: [], dayKey: '2026-12-21' }).ok);
check('accept unknown quest', !planAccept({ ...acceptBase, questId: 'bounty_nope' }).ok);
check('accept sparse active', !planAccept({ ...acceptBase, activeQuestIds: [,] }).ok);
check('accept duplicate active', !planAccept({ ...acceptBase, activeQuestIds: ['a', 'a'] }).ok);

// 완료/보상 1회 지급
const completeDaily = { questId: onBoard, progress: onBoardQuest.objective.count, claimedReceiptIds: [], dayKey: '2026-12-21', runId: null };
const done = planComplete(completeDaily);
check('complete daily ok', done.ok && done.reward.silver === onBoardQuest.reward.silver);
check('complete receipt day key', done.reward.receiptId === `bounty:${onBoard}:2026-12-21`);
const again = planComplete({ ...completeDaily, claimedReceiptIds: [done.reward.receiptId] });
check('complete duplicate zero', !again.ok && again.reward.silver === 0 && again.reward.xp === 0);
check('complete incomplete progress', !planComplete({ ...completeDaily, progress: onBoardQuest.objective.count - 1 }).ok);
check('complete daily runId rejected', !planComplete({ ...completeDaily, runId: 'run1' }).ok);
check('complete off board rejected', !planComplete({ questId: offBoard.id, progress: 99, claimedReceiptIds: [], dayKey: '2026-12-21', runId: null }).ok);
const rep = { questId: 'bounty_salt_delivery', progress: 4, claimedReceiptIds: [], dayKey: '2026-12-21', runId: 'run-1' };
check('complete repeatable ok', planComplete(rep).ok);
check('complete repeatable same run duplicate', !planComplete({ ...rep, claimedReceiptIds: [planComplete(rep).reward.receiptId] }).ok);
check('complete repeatable new run ok', planComplete({ ...rep, runId: 'run-2', claimedReceiptIds: [planComplete(rep).reward.receiptId] }).ok);
check('complete repeatable missing runId', !planComplete({ ...rep, runId: null }).ok);
check('complete progress huge', !planComplete({ ...rep, progress: Number.MAX_VALUE }).ok);
check('complete getter input', !planComplete(Object.defineProperty({}, 'questId', { enumerable: true, get() { throw new Error('x'); } })).ok);

console.log(`YY5 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
