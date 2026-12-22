// ZZ5 QA — node medieval-guild/qa/test_act2_harbor_quests_zz5.js
import {
  ACT2_HARBOR_QUESTS_ZZ5, BOSS_DEFEAT_RECORD, ENTRY_RECORD,
  validateCatalog, validateStage, getStage, listStages, planProgress, planComplete,
} from '../src/rpg/act2_harbor_quests_zz5.js';

let pass = 0; let fail = 0;
const check = (name, cond) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const ids = ACT2_HARBOR_QUESTS_ZZ5.map((s) => s.id);
const evFor = (s) => ({ type: s.objective.type, targetId: s.objective.targetId, count: s.objective.quantity });
const base = (over = {}) => ({
  level: 30, records: [ENTRY_RECORD], completedStageIds: [],
  stageId: ids[0], claimedReceiptIds: [], objectiveEvidence: evFor(ACT2_HARBOR_QUESTS_ZZ5[0]), ...over,
});

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('8 stages', ACT2_HARBOR_QUESTS_ZZ5.length === 8 && listStages().length === 8);
check('finale boss single', ACT2_HARBOR_QUESTS_ZZ5[7].objective.targetId === 'fallen_archbishop'
  && ACT2_HARBOR_QUESTS_ZZ5.filter((s) => s.objective.targetId === 'fallen_archbishop').length === 1);
check('levels monotonic', ACT2_HARBOR_QUESTS_ZZ5.every((s, i, a) => i === 0 || s.recommendedLevel >= a[i - 1].recommendedLevel));
check('getStage', getStage(ids[3]).order === 4 && getStage('constructor') === null && getStage(42) === null);

// 카탈로그 반례
{
  const c = clone(ACT2_HARBOR_QUESTS_ZZ5); c[1].objective.type = 'fly';
  check('unregistered type rejected', validateCatalog(c).ok === false);
  const c2 = clone(ACT2_HARBOR_QUESTS_ZZ5); c2[1].objective.targetId = 'fallen_archbishop';
  check('boss outside finale rejected', validateCatalog(c2).ok === false);
  const c3 = clone(ACT2_HARBOR_QUESTS_ZZ5); c3[2].objective.targetId = 'constructor';
  check('prototype target rejected', validateCatalog(c3).ok === false);
  const c4 = clone(ACT2_HARBOR_QUESTS_ZZ5); c4[0].reward.silver = 1e250;
  check('huge reward rejected', validateCatalog(c4).ok === false);
  const c5 = clone(ACT2_HARBOR_QUESTS_ZZ5); c5[4].recommendedLevel = 18;
  check('level regress rejected', validateCatalog(c5).ok === false);
  const c6 = clone(ACT2_HARBOR_QUESTS_ZZ5); c6[7].objective.quantity = 2;
  check('finale qty 2 rejected', validateCatalog(c6).ok === false);
  const c7 = clone(ACT2_HARBOR_QUESTS_ZZ5); c7[3].titleKo = 'English Title';
  check('english title rejected', validateCatalog(c7).ok === false);
  const c8 = clone(ACT2_HARBOR_QUESTS_ZZ5); c8[5].receiptId = 'act2_harbor:other';
  check('receipt mismatch rejected', validateCatalog(c8).ok === false);
  check('7 stages rejected', validateCatalog(clone(ACT2_HARBOR_QUESTS_ZZ5).slice(0, 7)).ok === false);
  check('validateStage ok', validateStage(clone(ACT2_HARBOR_QUESTS_ZZ5[0])).ok === true);
}

// 진입/진행
check('entry locked no record', planProgress({ level: 30, records: [], completedStageIds: [] }).state === 'entry_locked');
check('entry locked low level', planProgress({ level: 17, records: [ENTRY_RECORD], completedStageIds: [] }).entryMet === false);
check('progress next s1', planProgress({ level: 18, records: [ENTRY_RECORD], completedStageIds: [] }).nextStageId === ids[0]);
check('progress prefix ok', planProgress({ level: 30, records: [ENTRY_RECORD], completedStageIds: ids.slice(0, 3) }).nextStageId === ids[3]);
check('forged prefix rejected', planProgress({ level: 30, records: [ENTRY_RECORD], completedStageIds: [ids[1]] }).ok === false);
check('duplicate completed rejected', planProgress({ level: 30, records: [ENTRY_RECORD], completedStageIds: [ids[0], ids[0]] }).ok === false);
{
  const p = planProgress({ level: 30, records: [ENTRY_RECORD], completedStageIds: ids });
  check('all done no canonical -> awaiting, no mint', p.state === 'awaiting_canonical_boss_defeat' && p.bossDefeatRecordMinted === false);
  const p2 = planProgress({ level: 30, records: [ENTRY_RECORD, BOSS_DEFEAT_RECORD], completedStageIds: ids });
  check('all done with canonical -> complete', p2.state === 'chain_complete');
}

// 완료 계획
{
  const r = planComplete(base());
  check('s1 complete reward', r.ok && r.reward.silver === 120 && r.nextStageId === ids[1] && r.receiptId === 'act2_harbor:' + ids[0]);
  check('atomic save spec', r.atomicSave.writeTogether.includes('receiptId'));
  check('skip rejected', planComplete(base({ stageId: ids[2], objectiveEvidence: evFor(ACT2_HARBOR_QUESTS_ZZ5[2]) })).ok === false);
  check('evidence mismatch', planComplete(base({ objectiveEvidence: { type: 'talk', targetId: 'salt_merchant_odo', count: 1 } })).reason === 'evidence_mismatch');
  check('objective incomplete', planComplete(base({
    completedStageIds: [ids[0]], stageId: ids[1],
    objectiveEvidence: { type: 'collect', targetId: 'salt_cargo_manifest', count: 2 },
  })).reason === 'objective_incomplete');
  check('huge count rejected', planComplete(base({
    objectiveEvidence: { type: 'talk', targetId: 'harbor_captain_mira', count: Number.MAX_VALUE },
  })).ok === false);
  check('entry locked complete', planComplete(base({ records: [] })).reason === 'entry_locked');
  check('level gate', planComplete(base({ level: 18, completedStageIds: ids.slice(0, 7), stageId: ids[7], objectiveEvidence: evFor(ACT2_HARBOR_QUESTS_ZZ5[7]), records: [ENTRY_RECORD, BOSS_DEFEAT_RECORD] })).reason === 'level_too_low');
}

// 영수증: 중복 0, 타 유형 장부 무시, 위조 접두사 거부, 완료+미수령 복구
{
  const dup = planComplete(base({ claimedReceiptIds: ['act2_harbor:' + ids[0]] }));
  check('duplicate receipt zero', dup.ok && dup.duplicate === true && dup.reward.silver === 0);
  const mixed = planComplete(base({ claimedReceiptIds: ['act3_snow:s1_x', 'boss_defeat:blood_lord', 'act2_harbor:' + ids[1]] }));
  check('other ledger receipts ignored', mixed.ok && mixed.duplicate === false && mixed.reward.silver === 120);
  check('forged own-prefix receipt rejected', planComplete(base({ claimedReceiptIds: ['act2_harbor:forged'] })).reason === 'forged_receipt');
  const rec = planComplete(base({ completedStageIds: [ids[0]] }));
  check('completed unclaimed recovery', rec.ok && rec.recoveryClaim === true && rec.reward.silver === 120);
  const recDup = planComplete(base({ completedStageIds: [ids[0]], claimedReceiptIds: ['act2_harbor:' + ids[0]] }));
  check('reconnect duplicate zero', recDup.ok && recDup.duplicate === true && recDup.reward.xp === 0);
}

// 최종 보스 정본 계약: 기록 없으면 보상 0 + 생성 금지, 있으면 1회 지급
{
  const finaleBase = {
    completedStageIds: ids.slice(0, 7), stageId: ids[7],
    objectiveEvidence: evFor(ACT2_HARBOR_QUESTS_ZZ5[7]),
  };
  const noCanon = planComplete(base(finaleBase));
  check('finale without canonical rejected', noCanon.ok === false
    && noCanon.reason === 'canonical_boss_defeat_required'
    && noCanon.reward.silver === 0 && noCanon.bossDefeatRecordMinted === false);
  const withCanon = planComplete(base({ ...finaleBase, records: [ENTRY_RECORD, BOSS_DEFEAT_RECORD] }));
  check('finale with canonical pays once', withCanon.ok && withCanon.reward.silver === 600
    && withCanon.nextStageId === null && withCanon.bossDefeatRecordMinted === false
    && withCanon.completedStageIdsAfter.length === 8);
  const finaleDup = planComplete(base({
    ...finaleBase, records: [ENTRY_RECORD, BOSS_DEFEAT_RECORD],
    claimedReceiptIds: ['act2_harbor:' + ids[7]],
  }));
  check('finale duplicate zero', finaleDup.ok && finaleDup.duplicate === true && finaleDup.reward.silver === 0);
}

// 오염 입력: getter 미실행, sparse, 프로토타입 키, 거대 수치
{
  let calls = 0;
  const evil = base();
  Object.defineProperty(evil, 'stageId', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  const r = planComplete(evil);
  check('throwing getter not executed', r.ok === false && calls === 0);
  let calls2 = 0;
  const evil2 = base();
  Object.defineProperty(evil2, 'records', { enumerable: false, get() { calls2++; return [ENTRY_RECORD]; } });
  check('non-enumerable getter not executed', planComplete(evil2).ok === false && calls2 === 0);
  const sparse = base({ completedStageIds: [,] }); // eslint-disable-line no-sparse-arrays
  check('sparse completed rejected', planComplete(sparse).ok === false);
  check('huge level rejected', planComplete(base({ level: 1e250 })).ok === false);
  check('unknown key rejected', planComplete(base({ extra: 1 })).ok === false);
  check('null input rejected', planComplete(null).ok === false && planProgress(undefined).ok === false);
  const protoKey = base({ stageId: 'constructor' });
  check('prototype stage rejected', planComplete(protoKey).ok === false);
}

console.log(`ZZ5 QA ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
