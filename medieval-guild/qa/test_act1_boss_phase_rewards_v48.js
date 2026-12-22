// HHH4 QA — node medieval-guild/qa/test_act1_boss_phase_rewards_v48.js
import {
  PART_REWARDS, CONDITIONAL_BONUSES, DEFEAT_RECORD,
  validateCatalog, validatePartReward, validateBonus,
  getPartReward, listPartRewards, listBonuses, previewPartReward,
  partReceiptId, bonusReceiptId, partBreakRecord, defeatRecordForRun,
  planPartBreakReward, planConditionalBonuses, resolveBossId,
} from '../src/rpg/act1_boss_phase_rewards_v48.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error('FAIL', name); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const allPartIds = PART_REWARDS.map((p) => p.partId);
const allBreakRecords = (runId) => allPartIds.map((id) => partBreakRecord(runId, id));

// 카탈로그
check('catalog valid', validateCatalog() === true);
check('parts 6, 2 per phase', PART_REWARDS.length === 6
  && [1, 2, 3].every((i) => PART_REWARDS.filter((p) => p.phaseIndex === i).length === 2));
check('bonuses 5', CONDITIONAL_BONUSES.length === 5 && listBonuses().length === 5);
check('chance sums 100', PART_REWARDS.every(
  (p) => Math.abs(p.drops.reduce((s, d) => s + d.chancePct, 0) - 100) < 1e-9));
check('list by phase', listPartRewards('phase_2').length === 2 && listPartRewards('phase_9') === null);
check('get unknown part', getPartReward('constructor') === null && getPartReward('__proto__') === null);
check('boss alias mapping', resolveBossId('azgorath') === 'blood_lord' && resolveBossId('blood_lord') === 'blood_lord'
  && resolveBossId('abyss_avatar') === null);
check('preview query only', (() => {
  const r = previewPartReward('abyss_heart');
  return r.ok && r.queryOnly && r.silver === 0 && r.xp === 0 && r.part.partId === 'abyss_heart';
})());
check('preview unknown', previewPartReward('nope').ok === false);

// 카탈로그 변조 반례
check('tampered chance sum', (() => {
  const parts = clone(PART_REWARDS); parts[0].drops[0].chancePct = 61;
  return validateCatalog(parts) === false;
})());
check('tampered phase assignment', (() => {
  const parts = clone(PART_REWARDS); parts[0].phaseId = 'phase_3'; parts[0].phaseIndex = 3;
  return validateCatalog(parts) === false;
})());
check('numeric part name', (() => {
  const p = clone(PART_REWARDS[0]); p.nameKo = '12345';
  return validatePartReward(p) === false;
})());
check('huge silver', (() => {
  const p = clone(PART_REWARDS[0]); p.silver = Number.MAX_VALUE;
  return validatePartReward(p) === false;
})());
check('bonus tamper', (() => {
  const b = clone(CONDITIONAL_BONUSES[0]); b.xp = -1;
  return validateBonus(b) === false;
})());
check('sparse catalog', (() => {
  const parts = clone(PART_REWARDS); delete parts[2];
  return validateCatalog(parts) === false;
})());
check('throwing getter not executed', (() => {
  let calls = 0;
  const p = clone(PART_REWARDS[0]);
  Object.defineProperty(p, 'silver', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  return validatePartReward(p) === false && calls === 0;
})());

// 부위파괴 보상
const basePart = {
  runId: 'run_1', partId: 'crimson_horn', bossHpPct: 80, partDamage: 900,
  records: [partBreakRecord('run_1', 'crimson_horn')], receipts: [], rng: () => 0,
};
check('part reward basic', (() => {
  const r = planPartBreakReward(basePart);
  return r.ok && !r.duplicate && r.silver === 120 && r.xp === 90
    && r.drops[0].itemId === 'crimson_horn_fragment'
    && r.receiptId === 'act1_boss_part:run_1:crimson_horn'
    && r.nextReceipts.length === 1 && r.grantsRecord === null;
})());
check('drop table roll bands', (() => {
  const rare = planPartBreakReward({ ...basePart, rng: () => 0.7 });
  const legendary = planPartBreakReward({ ...basePart, rng: { next: () => 0.99 } });
  return rare.drops[0].grade === 'rare' && legendary.drops[0].grade === 'legendary';
})());
check('duplicate receipt pays 0, rng untouched', (() => {
  let calls = 0;
  const r = planPartBreakReward({
    ...basePart, receipts: [partReceiptId('run_1', 'crimson_horn')],
    rng: () => { calls += 1; return 0; },
  });
  return r.ok && r.duplicate && r.silver === 0 && r.drops.length === 0 && calls === 0;
})());
check('new run pays again', (() => {
  const r = planPartBreakReward({
    ...basePart, runId: 'run_2',
    records: [partBreakRecord('run_2', 'crimson_horn')],
    receipts: [partReceiptId('run_1', 'crimson_horn')],
  });
  return r.ok && !r.duplicate && r.silver === 120;
})());
check('missing break record pays 0', (() => {
  const r = planPartBreakReward({ ...basePart, records: [] });
  return !r.ok && r.reason === 'break-record-missing' && r.silver === 0
    && r.requiresRecord === 'boss_part_break:run_1:crimson_horn';
})());
check('other run record does not count', (() => {
  const r = planPartBreakReward({ ...basePart, records: [partBreakRecord('run_9', 'crimson_horn')] });
  return !r.ok && r.reason === 'break-record-missing';
})());
check('phase not reached', (() => {
  const r = planPartBreakReward({
    runId: 'run_1', partId: 'abyss_heart', bossHpPct: 26, partDamage: 9999,
    records: [partBreakRecord('run_1', 'abyss_heart')], receipts: [], rng: () => 0,
  });
  return !r.ok && r.reason === 'phase-not-reached' && r.silver === 0;
})());
check('phase boundary 25 reaches phase3', (() => {
  const r = planPartBreakReward({
    runId: 'run_1', partId: 'abyss_heart', bossHpPct: 25, partDamage: 2200,
    records: [partBreakRecord('run_1', 'abyss_heart')], receipts: [], rng: () => 0,
  });
  return r.ok && r.silver === 420;
})());
check('late claim after phase passed', (() => {
  const r = planPartBreakReward({ ...basePart, bossHpPct: 10 });
  return r.ok && r.silver === 120;
})());
check('part not broken yet', (() => {
  const r = planPartBreakReward({ ...basePart, partDamage: 899 });
  return !r.ok && r.reason === 'part-not-broken' && r.remainingDamage === 1 && r.silver === 0;
})());
check('invalid rng no substitute payout', (() => {
  const bad = [() => 1, () => -0.1, () => Number.NaN, () => { throw new Error('x'); }, null, 0.5];
  return bad.every((rng) => {
    const r = planPartBreakReward({ ...basePart, rng });
    return !r.ok && r.reason === 'invalid-rng' && r.silver === 0 && r.drops.length === 0;
  });
})());
check('external receiptId injection rejected', (() => {
  const r = planPartBreakReward({ ...basePart, receiptId: 'act1_boss_part:run_1:blood_claw' });
  return !r.ok && r.silver === 0;
})());
check('forged own receipt rejected, foreign ignored', (() => {
  const forged = planPartBreakReward({ ...basePart, receipts: ['act1_boss_part:run_1:unknown_part'] });
  const foreign = planPartBreakReward({ ...basePart, receipts: ['act1_quest:finale', 'story:ch10'] });
  return !forged.ok && foreign.ok && foreign.silver === 120;
})());
check('forged own record rejected', (() => {
  const r = planPartBreakReward({
    ...basePart, records: ['boss_part_break:run_1:unknown_part', ...basePart.records],
  });
  return !r.ok && r.reason === 'invalid-records';
})());
check('alias defeat record rejected', (() => {
  const r = planPartBreakReward({ ...basePart, records: ['boss_defeat:azgorath', ...basePart.records] });
  return !r.ok && r.silver === 0;
})());
check('ledger capacity precheck', (() => {
  const receipts = Array.from({ length: 1000 }, (_, i) => `other:${i}`);
  const r = planPartBreakReward({ ...basePart, receipts });
  return !r.ok && r.reason === 'save-capacity' && r.silver === 0;
})());
check('huge hp/damage rejected', (() => {
  const a = planPartBreakReward({ ...basePart, bossHpPct: Number.MAX_VALUE });
  const b = planPartBreakReward({ ...basePart, partDamage: Number.POSITIVE_INFINITY });
  return !a.ok && !b.ok;
})());
check('input getter not executed', (() => {
  let calls = 0;
  const input = { ...basePart };
  Object.defineProperty(input, 'partDamage', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  const r = planPartBreakReward(input);
  return !r.ok && calls === 0;
})());
check('sparse receipts rejected', (() => {
  const receipts = ['act1_quest:a']; receipts.length = 3;
  return planPartBreakReward({ ...basePart, receipts }).ok === false;
})());

// 조건부 보너스
const baseBonus = {
  runId: 'run_1', records: [DEFEAT_RECORD, defeatRecordForRun('run_1'), ...allBreakRecords('run_1')], receipts: [],
  clearTimeSec: 240, deaths: 0, potionsUsed: 0, brokenPartIds: allPartIds, enrageSeen: false,
};
check('all bonuses granted', (() => {
  const r = planConditionalBonuses(baseBonus);
  return r.ok && r.bonuses.length === 5 && r.silver === 1350 && r.xp === 1000
    && r.receiptIds.length === 5 && r.grantsRecord === null;
})());
check('no defeat record, no bonus', (() => {
  const r = planConditionalBonuses({ ...baseBonus, records: allBreakRecords('run_1') });
  return !r.ok && r.reason === 'defeat-record-missing' && r.silver === 0
    && r.requiresRecord === defeatRecordForRun('run_1');
})());
check('global defeat flag alone does not open bonus', (() => {
  const r = planConditionalBonuses({ ...baseBonus, records: [DEFEAT_RECORD, ...allBreakRecords('run_1')] });
  return !r.ok && r.reason === 'defeat-record-missing' && r.silver === 0;
})());
check('other run defeat record does not open bonus', (() => {
  const r = planConditionalBonuses({ ...baseBonus, records: [defeatRecordForRun('run_2'), ...allBreakRecords('run_1')] });
  return !r.ok && r.reason === 'defeat-record-missing' && r.silver === 0;
})());
check('conditions filter bonuses', (() => {
  const r = planConditionalBonuses({
    ...baseBonus, clearTimeSec: 301, deaths: 1, potionsUsed: 2,
    brokenPartIds: allPartIds.slice(0, 5), enrageSeen: true,
  });
  return r.ok && r.bonuses.length === 0 && r.silver === 0 && !r.duplicate;
})());
check('swift boundary 300', (() => {
  const r = planConditionalBonuses({ ...baseBonus, clearTimeSec: 300 });
  return r.bonuses.some((b) => b.bonusId === 'swift_clear');
})());
check('all-parts claim needs break records', (() => {
  const r = planConditionalBonuses({ ...baseBonus, records: [defeatRecordForRun('run_1')] });
  return r.ok && !r.bonuses.some((b) => b.bonusId === 'all_parts_broken') && r.bonuses.length === 4;
})());
check('duplicate bonuses pay 0', (() => {
  const first = planConditionalBonuses(baseBonus);
  const second = planConditionalBonuses({ ...baseBonus, receipts: first.nextReceipts });
  return second.ok && second.duplicate && second.silver === 0
    && second.duplicateBonusIds.length === 5;
})());
check('partial duplicate pays rest once', (() => {
  const r = planConditionalBonuses({
    ...baseBonus, receipts: [bonusReceiptId('run_1', 'swift_clear'), 'other:receipt'],
  });
  return r.ok && r.bonuses.length === 4 && r.silver === 1050
    && r.duplicateBonusIds.includes('swift_clear');
})());
check('bonus ledger capacity precheck', (() => {
  const receipts = Array.from({ length: 999 }, (_, i) => `other:${i}`);
  const r = planConditionalBonuses({ ...baseBonus, receipts });
  return !r.ok && r.reason === 'save-capacity' && r.silver === 0;
})());
check('invalid bonus inputs', (() => {
  const cases = [
    { clearTimeSec: 0 }, { clearTimeSec: Number.MAX_VALUE }, { deaths: -1 },
    { potionsUsed: 1.5 }, { enrageSeen: 'no' }, { brokenPartIds: ['crimson_horn', 'crimson_horn'] },
    { brokenPartIds: ['unknown_part'] }, { runId: 'bad run!' },
  ];
  return cases.every((patch) => planConditionalBonuses({ ...baseBonus, ...patch }).ok === false);
})());
check('bonus getter not executed', (() => {
  let calls = 0;
  const input = { ...baseBonus };
  Object.defineProperty(input, 'deaths', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  return planConditionalBonuses(input).ok === false && calls === 0;
})());

console.log(`HHH4 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
