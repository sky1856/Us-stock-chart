// DDD6 QA: 1막 퀘스트 15종 선행조건·완료 검증
import assert from 'node:assert/strict';
import {
  ACT1_QUESTS, BOSS_DEFEAT_RECORD, MAX_LEDGER_ENTRIES, receiptIdFor,
  validateCatalog, validateQuest, getQuest, listQuests,
  planAvailable, planAccept, planComplete,
} from '../src/rpg/act1_quest_chain_v48.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log('ok', name); };

const MAIN_CHAIN = ACT1_QUESTS.filter((x) => x.kind === 'main').map((x) => x.id);

t('catalog 15 = main9 + side6', () => {
  const v = validateCatalog();
  assert.equal(v.ok, true); assert.equal(v.count, 15);
  assert.equal(v.main, 9); assert.equal(v.side, 6);
  assert.equal(listQuests('main').length, 9);
  assert.equal(listQuests('side').length, 6);
  assert.deepEqual(listQuests('constructor'), []);
  assert.equal(getQuest('constructor'), null);
  assert.equal(receiptIdFor('main_01_ashen_gate'), 'act1_quest:main_01_ashen_gate');
  assert.equal(receiptIdFor('nope'), null);
});

t('quest spec tampering rejected', () => {
  const base = ACT1_QUESTS[0];
  assert.equal(validateQuest({ ...base, silver: 99999 }).ok, false);
  assert.equal(validateQuest({ ...base, titleKo: 'English' }).ok, false);
  assert.equal(validateQuest({ ...base, titleKo: 123 }).ok, false);
  assert.equal(validateQuest({ ...base, zone: 'constructor' }).ok, false);
  assert.equal(validateQuest({ ...base, minLevel: 1e250 }).ok, false);
  assert.equal(validateQuest({ ...base, minLevel: Number.MAX_VALUE }).ok, false);
  assert.equal(validateQuest({ ...base, objective: { type: 'talk', targetId: 'blood_wolf', quantity: 1 } }).ok, false);
  assert.equal(validateQuest({ ...base, objective: { type: 'fly', targetId: 'gate_captain', quantity: 1 } }).ok, false);
  assert.equal(validateQuest({ ...base, prereqIds: ['main_09_blood_lord'] }).ok, false);
  assert.equal(validateQuest({ id: 'constructor' }).ok, false);
  const dup = [...ACT1_QUESTS]; dup[1] = dup[0];
  assert.equal(validateCatalog(dup).ok, false);
  const sparse = [...ACT1_QUESTS]; delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
});

t('available at start: only first main quest', () => {
  const r = planAvailable({ level: 1, completedQuestIds: [], activeQuestIds: [] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.available, ['main_01_ashen_gate']);
  assert.equal(r.locked.length, 14);
  assert.equal(r.activeSlotsFree, 5);
});

t('accept gates: prereq, level, duplicate, cap', () => {
  assert.equal(planAccept({ questId: 'main_02_goddess_prayer', level: 5, completedQuestIds: [], activeQuestIds: [] }).reason, 'prereq-missing');
  assert.equal(planAccept({ questId: 'main_03_wasteland_scout', level: 1, completedQuestIds: MAIN_CHAIN.slice(0, 2), activeQuestIds: [] }).reason, 'level-insufficient');
  const ok = planAccept({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], activeQuestIds: [] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.nextActiveQuestIds, ['main_01_ashen_gate']);
  assert.equal(planAccept({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], activeQuestIds: ['main_01_ashen_gate'] }).reason, 'already-active');
  assert.equal(planAccept({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: ['main_01_ashen_gate'], activeQuestIds: [] }).reason, 'already-completed');
  const five = ['side_01_smith_errand', 'side_02_inn_rumor', 'side_03_moon_herbs', 'side_04_bandit_escort', 'side_05_rusty_key'];
  const done = MAIN_CHAIN.slice(0, 5);
  assert.equal(planAccept({ questId: 'side_06_shrine_pilgrimage', level: 5, completedQuestIds: [...done, 'side_02_inn_rumor'], activeQuestIds: five.filter((x) => x !== 'side_02_inn_rumor').concat('main_06_tainted_altar') }).reason, 'active-cap');
  assert.equal(planAccept({ questId: 'constructor', level: 1, completedQuestIds: [], activeQuestIds: [] }).ok, false);
});

t('complete happy path pays once with fixed receipt', () => {
  const r = planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], claimedReceiptIds: [], records: [], objectiveCount: 1 });
  assert.equal(r.ok, true); assert.equal(r.silver, 50); assert.equal(r.xp, 100);
  assert.equal(r.receiptId, 'act1_quest:main_01_ashen_gate');
  assert.deepEqual(r.nextCompletedQuestIds, ['main_01_ashen_gate']);
  const again = planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: r.nextCompletedQuestIds, claimedReceiptIds: [r.receiptId], records: [], objectiveCount: 1 });
  assert.equal(again.ok, true); assert.equal(again.duplicate, true); assert.equal(again.silver, 0);
});

t('partial state never re-pays', () => {
  const onlyCompleted = planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: ['main_01_ashen_gate'], claimedReceiptIds: [], objectiveCount: 1 });
  assert.equal(onlyCompleted.duplicate, true); assert.equal(onlyCompleted.silver, 0); assert.equal(onlyCompleted.partialState, true);
  const onlyReceipt = planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], claimedReceiptIds: ['act1_quest:main_01_ashen_gate'], objectiveCount: 1 });
  assert.equal(onlyReceipt.duplicate, true); assert.equal(onlyReceipt.silver, 0); assert.equal(onlyReceipt.partialState, true);
});

t('complete gates: prereq, level, objective count', () => {
  assert.equal(planComplete({ questId: 'main_04_blood_wolves', level: 5, completedQuestIds: [], objectiveCount: 5 }).reason, 'prereq-missing');
  assert.equal(planComplete({ questId: 'main_04_blood_wolves', level: 1, completedQuestIds: MAIN_CHAIN.slice(0, 3), objectiveCount: 5 }).reason, 'level-insufficient');
  const short = planComplete({ questId: 'main_04_blood_wolves', level: 2, completedQuestIds: MAIN_CHAIN.slice(0, 3), objectiveCount: 4 });
  assert.equal(short.reason, 'objective-incomplete'); assert.equal(short.remaining, 1); assert.equal(short.silver, 0);
  assert.equal(planComplete({ questId: 'main_04_blood_wolves', level: 2, completedQuestIds: MAIN_CHAIN.slice(0, 3), objectiveCount: 1e250 }).ok, false);
  assert.equal(planComplete({ questId: 'main_04_blood_wolves', level: 2, completedQuestIds: MAIN_CHAIN.slice(0, 3), objectiveCount: -1 }).ok, false);
});

t('finale requires canonical boss record and mints none', () => {
  const before = MAIN_CHAIN.slice(0, 8);
  const noRecord = planComplete({ questId: 'main_09_blood_lord', level: 5, completedQuestIds: before, claimedReceiptIds: [], records: [], objectiveCount: 1 });
  assert.equal(noRecord.ok, false); assert.equal(noRecord.reason, 'boss-record-missing'); assert.equal(noRecord.silver, 0);
  assert.equal(noRecord.grantsRecord, null);
  const aliasOnly = planComplete({ questId: 'main_09_blood_lord', level: 5, completedQuestIds: before, records: ['boss_defeat:azgorath'], objectiveCount: 1 });
  assert.equal(aliasOnly.ok, false);
  const ok = planComplete({ questId: 'main_09_blood_lord', level: 5, completedQuestIds: before, records: [BOSS_DEFEAT_RECORD], objectiveCount: 1 });
  assert.equal(ok.ok, true); assert.equal(ok.silver, 1000); assert.equal(ok.grantsRecord, null);
});

t('forged completed / claimed rejected, other ledger entries ignored', () => {
  assert.equal(planComplete({ questId: 'main_02_goddess_prayer', level: 5, completedQuestIds: ['main_03_wasteland_scout'], objectiveCount: 1 }).ok, false);
  assert.equal(planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: ['main_01_ashen_gate', 'main_01_ashen_gate'], objectiveCount: 1 }).ok, false);
  assert.equal(planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], claimedReceiptIds: ['act1_quest:forged_quest'], objectiveCount: 1 }).reason, 'claimed-forged');
  assert.equal(planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], claimedReceiptIds: ['act1_quest:main_02_goddess_prayer', 'act1_quest:main_02_goddess_prayer'], objectiveCount: 1 }).reason, 'claimed-duplicate');
  const otherLedger = planComplete({
    questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [],
    claimedReceiptIds: ['boss_defeat:blood_lord', 'act3_snow_clear:stage_1', 'boss_defeat:blood_lord'],
    objectiveCount: 1,
  });
  assert.equal(otherLedger.ok, true); assert.equal(otherLedger.silver, 50);
});

t('external receiptId injection rejected', () => {
  const r = planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], objectiveCount: 1, receiptId: 'act1_quest:other' });
  assert.equal(r.ok, false); assert.equal(r.silver, 0);
});

t('save capacity precheck before payout', () => {
  const full = Array.from({ length: MAX_LEDGER_ENTRIES }, (_, i) => `other_system:${i}`);
  const r = planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], claimedReceiptIds: full, objectiveCount: 1 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'save-capacity'); assert.equal(r.silver, 0);
  const fits = planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], claimedReceiptIds: full.slice(0, 999), objectiveCount: 1 });
  assert.equal(fits.ok, true);
});

t('throwing getters never execute; sparse rejected', () => {
  let calls = 0;
  const evil = { questId: 'main_01_ashen_gate', level: 1, completedQuestIds: [], objectiveCount: 1 };
  Object.defineProperty(evil, 'claimedReceiptIds', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planComplete(evil).ok, false);
  assert.equal(calls, 0);
  const evilQuest = { ...ACT1_QUESTS[0] };
  Object.defineProperty(evilQuest, 'silver', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(validateQuest(evilQuest).ok, false);
  assert.equal(calls, 0);
  const sparseCompleted = []; sparseCompleted.length = 2;
  assert.equal(planComplete({ questId: 'main_01_ashen_gate', level: 1, completedQuestIds: sparseCompleted, objectiveCount: 1 }).ok, false);
  assert.equal(planAvailable({ level: Number.MAX_VALUE, completedQuestIds: [], activeQuestIds: [] }).ok, false);
});

t('full main chain walkthrough', () => {
  let completed = [];
  let claimed = [];
  let silver = 0;
  for (const quest of listQuests('main')) {
    const r = planComplete({
      questId: quest.id, level: 5, completedQuestIds: completed, claimedReceiptIds: claimed,
      records: quest.finale ? [BOSS_DEFEAT_RECORD] : [], objectiveCount: quest.objective.quantity,
    });
    assert.equal(r.ok, true, quest.id);
    completed = r.nextCompletedQuestIds;
    claimed = [...claimed, r.receiptId];
    silver += r.silver;
  }
  assert.equal(completed.length, 9);
  assert.equal(silver, 50 + 50 + 80 + 120 + 120 + 180 + 200 + 300 + 1000);
  const after = planAvailable({ level: 5, completedQuestIds: completed, activeQuestIds: [] });
  assert.ok(after.available.includes('side_01_smith_errand'));
  assert.ok(!after.available.some((id) => id.startsWith('main_')));
});

console.log(`\n${pass} pass, 0 fail`);
