// FFF10 QA — Act I integration contract counterexamples.
import {
  evaluateIntegration, planIntegrationGate, listRequiredCounts, REQUIRED_COUNTS,
} from '../src/rpg/act1_integration_qa_fff10.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

const good = () => ({
  counts: { ...REQUIRED_COUNTS },
  save: { version: '4.8', chars: 42000, ledgerEntries: 128, migrationLossless: true, restoreOk: true },
  boss: { id: 'blood_lord', record: 'boss_defeat:blood_lord', aliasMapped: true, defeatReceiptCount: 1, endingWithoutEnrage: true },
  rewards: { duplicatePayout: 0, reconnectPayout: 0, forgedRecordPayout: 0 },
  ual: { slotCount: 14, capeCosmeticOnly: true, mirrorPairsMatch: true },
  qa: { passed: 459, total: 459 },
  device: { iphoneSafari: false, portrait390: false },
});

let r = evaluateIntegration(good());
t('integration ready without device', r.integrationReady && !r.releaseReady && r.moduleReady);
t('device blockers only', r.blockers.join() === 'device:iphone-safari,device:portrait-390');
let g = planIntegrationGate(good());
t('gate blocks release, never merges', g.allowIntegration && !g.allowRelease && !g.allowMergeToMain);

const dev = good(); dev.device = { iphoneSafari: true, portrait390: true };
r = evaluateIntegration(dev);
t('release ready with device', r.releaseReady && r.blockers.length === 0);

const under = good(); under.counts.quests = 14;
t('under-count blocked', !evaluateIntegration(under).integrationReady);
const typo = good(); typo.counts.quest = 15;
t('unknown count key blocked', evaluateIntegration(typo).blockers.includes('count:unknown-keys'));
const huge = good(); huge.counts.quests = 1e250;
t('huge count blocked', !evaluateIntegration(huge).integrationReady);
const nan = good(); nan.counts.quests = NaN;
t('NaN count blocked', !evaluateIntegration(nan).integrationReady);

const bigSave = good(); bigSave.save.chars = 100001;
t('save over restore limit blocked', evaluateIntegration(bigSave).blockers.includes('save:size'));
const edgeSave = good(); edgeSave.save.chars = 100000; edgeSave.save.ledgerEntries = 1000;
t('save/ledger exact edge ok', evaluateIntegration(edgeSave).integrationReady);
const fullLedger = good(); fullLedger.save.ledgerEntries = 1001;
t('ledger over cap blocked', evaluateIntegration(fullLedger).blockers.includes('save:ledger'));
const oldSave = good(); oldSave.save.version = '4.7';
t('old schema blocked', !evaluateIntegration(oldSave).integrationReady);

const alias = good(); alias.boss.id = 'azgorath'; alias.boss.record = 'boss_defeat:azgorath';
r = evaluateIntegration(alias);
t('alias as canonical blocked', r.blockers.includes('boss:canonical-id') && r.blockers.includes('boss:record'));
const twice = good(); twice.boss.defeatReceiptCount = 2;
t('double defeat receipt blocked', evaluateIntegration(twice).blockers.includes('boss:exactly-once'));
const noEnding = good(); noEnding.boss.endingWithoutEnrage = false;
t('missing enrage-less ending blocked', !evaluateIntegration(noEnding).integrationReady);

const dup = good(); dup.rewards.duplicatePayout = 40;
t('duplicate payout blocked', !evaluateIntegration(dup).integrationReady);
const forged = good(); forged.rewards.forgedRecordPayout = 1;
t('forged payout blocked', !evaluateIntegration(forged).integrationReady);

const cape = good(); cape.ual.capeCosmeticOnly = false;
t('cape as save slot blocked', !evaluateIntegration(cape).integrationReady);
const qaFail = good(); qaFail.qa.passed = 458;
r = evaluateIntegration(qaFail);
t('qa not all pass', !r.moduleReady && !r.integrationReady);
const qaZero = good(); qaZero.qa = { passed: 0, total: 0 };
t('qa zero total blocked', !evaluateIntegration(qaZero).integrationReady);

// Polluted inputs fail closed; getters never run.
let getterCalls = 0;
const evil = good();
Object.defineProperty(evil, 'counts', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
r = evaluateIntegration(evil);
t('throwing getter not executed', getterCalls === 0 && !r.integrationReady);
const evil2 = good();
Object.defineProperty(evil2.save, 'chars', { enumerable: false, get() { getterCalls++; return 1; } });
r = evaluateIntegration(evil2);
t('non-enumerable getter not executed', getterCalls === 0 && !r.integrationReady);
const sparse = good(); sparse.counts = [10, , 15];
t('sparse array blocked', !evaluateIntegration(sparse).integrationReady);
t('null blocked', !evaluateIntegration(null).integrationReady);
t('array blocked', !evaluateIntegration([]).integrationReady);
t('string blocked', !evaluateIntegration('ok').integrationReady);
const proto = JSON.parse('{"counts":{"__proto__":{"polluted":1}}}');
t('proto key blocked', !evaluateIntegration(proto).integrationReady && !({}).polluted);
const truthy = good(); truthy.save.restoreOk = 'yes';
t('truthy non-boolean blocked', !evaluateIntegration(truthy).integrationReady);
t('required counts frozen copy', Object.isFrozen(listRequiredCounts()) && listRequiredCounts().ualSlots === 14);

console.log(`FFF10 QA ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
