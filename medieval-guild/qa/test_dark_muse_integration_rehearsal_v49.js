// Dark Muse Engine v2.6.0 integration rehearsal QA (independent Node test).
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, BLOCK_META, planContractTests, planBridgeRehearsal,
  defineSaveReconnectE2e, planFailureInjection, generateIntegrationChecklist,
  evaluateRehearsal,
} from '../src/rpg/dark_muse_integration_rehearsal_v49.js';

let passed = 0;
const t = (name, fn) => { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); };

const layers = [
  { id: 'common_module_core', version: '49.0.0', kind: 'pure', exports: ['planSilverLedgerCommit'], deps: [] },
  { id: 'block_assembly_engine', version: '49.0.0', kind: 'pure', exports: ['defineBlock'], deps: ['common_module_core'] },
  { id: 'dark_muse_autoreview', version: '1.9.0', kind: 'pure', exports: ['runAuditReview'], deps: ['block_assembly_engine'] },
  { id: 'dark_muse_intelligence', version: '2.0.1', kind: 'pure', exports: ['scoreFinding'], deps: ['dark_muse_autoreview'] },
  { id: 'dark_muse_unified', version: '1.8.0', kind: 'pure', exports: ['planActivation'], deps: ['dark_muse_intelligence', 'common_module_core'] },
];
const contracts = [
  { from: 'block_assembly_engine', to: 'common_module_core', export: 'planSilverLedgerCommit' },
  { from: 'dark_muse_intelligence', to: 'dark_muse_autoreview', export: 'runAuditReview' },
  { from: 'dark_muse_unified', to: 'dark_muse_intelligence', export: 'scoreFinding' },
];

t('meta frozen, version 2.6.0', () => {
  assert.equal(ENGINE_VERSION, '2.6.1');
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.kind, 'pure');
});
t('contract plan waves deps-first + cases', () => {
  const r = planContractTests({ layers, contracts });
  assert.equal(r.ok, true);
  assert.equal(r.caseCount, 3);
  assert.deepEqual(r.waves[0], ['common_module_core']);
  assert.equal(r.waves.at(-1)[0], 'dark_muse_unified');
  assert.equal(r.executesCode, false);
});
t('missing export fails closed', () => {
  const r = planContractTests({ layers, contracts: [{ from: 'block_assembly_engine', to: 'common_module_core', export: 'nope' }] });
  assert.equal(r.ok, false); assert.equal(r.reason, 'missing-export'); assert.equal(r.payout, 0);
});
t('undeclared dep fails closed', () => {
  const r = planContractTests({ layers, contracts: [{ from: 'dark_muse_unified', to: 'dark_muse_autoreview', export: 'runAuditReview' }] });
  assert.equal(r.ok, false); assert.equal(r.reason, 'undeclared-dep');
});
t('raw numeric version rejected', () => {
  const bad = layers.map((l) => ({ ...l }));
  bad[0] = { ...bad[0], version: 49 };
  assert.equal(planContractTests({ layers: bad, contracts }).reason, 'invalid-layer');
});
t('dependency cycle rejected', () => {
  const cyc = [
    { id: 'a_layer', version: '1.0.0', kind: 'pure', exports: ['x'], deps: ['b_layer'] },
    { id: 'b_layer', version: '1.0.0', kind: 'pure', exports: ['y'], deps: ['a_layer'] },
  ];
  assert.equal(planContractTests({ layers: cyc, contracts: [] }).reason, 'dependency-cycle');
});
t('bridge rehearsal pure via adapter + lifecycle direct', () => {
  const r = planBridgeRehearsal({
    modules: [
      { id: 'common_module_core', version: '49.0.0', kind: 'pure', adapted: true },
      { id: 'darkchoco_town', version: '49.12.0', kind: 'lifecycle', hasInit: true, hasUpdate: true, hasDispose: true },
    ],
    bridge: { acceptsKinds: ['lifecycle'], requiresSemver: true },
  });
  assert.equal(r.ok, true);
  assert.equal(r.steps.find((s) => s.module === 'common_module_core').via, 'adapter');
  assert.equal(r.registersAnything, false);
});
t('bridge rehearsal unadapted pure rejected', () => {
  const r = planBridgeRehearsal({
    modules: [{ id: 'common_module_core', version: '49.0.0', kind: 'pure' }],
    bridge: { acceptsKinds: ['lifecycle'] },
  });
  assert.equal(r.reason, 'pure-needs-adapter');
});
t('bridge rehearsal duplicate id + incomplete lifecycle rejected', () => {
  const dup = planBridgeRehearsal({
    modules: [
      { id: 'x_mod', version: '1.0.0', kind: 'lifecycle', hasInit: true, hasUpdate: true, hasDispose: true },
      { id: 'x_mod', version: '1.0.0', kind: 'lifecycle', hasInit: true, hasUpdate: true, hasDispose: true },
    ],
    bridge: { acceptsKinds: ['lifecycle'] },
  });
  assert.equal(dup.reason, 'duplicate-module-id');
  const inc = planBridgeRehearsal({
    modules: [{ id: 'y_mod', version: '1.0.0', kind: 'lifecycle', hasInit: true, hasUpdate: true, hasDispose: false }],
    bridge: { acceptsKinds: ['lifecycle'] },
  });
  assert.equal(inc.reason, 'lifecycle-incomplete');
});
t('e2e scenario decimal silver + duplicate paid 0', () => {
  const r = defineSaveReconnectE2e({ receiptId: 'boss:act1:run1', rewardSilver: '287.20896', balanceBefore: '100' });
  assert.equal(r.ok, true);
  const replay = r.steps.find((s) => s.step === 'replay-same-receipt');
  assert.equal(replay.expectPaid, 0);
  assert.equal(replay.expectRequested, '287.20896');
});
t('e2e over-capacity + bad decimal rejected', () => {
  assert.equal(defineSaveReconnectE2e({ receiptId: 'r1', rewardSilver: '10', balanceBefore: '0', saveChars: 100001 }).reason, 'save-over-capacity');
  assert.equal(defineSaveReconnectE2e({ receiptId: 'r1', rewardSilver: '1e3', balanceBefore: '0' }).ok, false);
  assert.equal(defineSaveReconnectE2e({ receiptId: 'r1', rewardSilver: '10', balanceBefore: '0', ledgerEntries: 1001 }).reason, 'ledger-over-capacity');
});
t('failure injection 429/approval no-retry, corrupt-save backup', () => {
  const r = planFailureInjection({ cases: [{ kind: 'http-429' }, { kind: 'approval-denied' }, { kind: 'corrupt-save' }] });
  assert.equal(r.ok, true);
  for (const p of r.plans) assert.equal(p.retry, false);
  assert.equal(r.plans.find((p) => p.kind === 'corrupt-save').action, 'restore-verified-backup-preserve-both');
  assert.equal(planFailureInjection({ cases: [{ kind: 'explode' }] }).reason, 'unknown-failure-kind');
});
t('checklist blocks merge without final approval', () => {
  const r = generateIntegrationChecklist({ finalApproval: false, bridgeChecked: true, layers: ['common_module_core'] });
  assert.equal(r.ok, true);
  assert.equal(r.mergeAllowed, false);
  assert.ok(r.blockers.includes('dot-astra-final-explicit-approval'));
  assert.equal(r.verification.device, 'not-verified');
});
t('checklist merge allowed only when all gates done', () => {
  const r = generateIntegrationChecklist({
    finalApproval: true, bridgeChecked: true, contractTestsPassed: true,
    bridgeRehearsalPassed: true, e2ePassed: true, commit: '9e71bc7', evidenceBound: true, layers: ['common_module_core'],
  });
  assert.equal(r.mergeAllowed, true);
  assert.deepEqual(r.blockers, []);
});
t('empty rehearsal results are hold, never pass', () => {
  const r = evaluateRehearsal({ required: ['contract:a'], results: [] });
  assert.equal(r.verdict, 'hold');
});
t('incomplete/skipped required is hold, fail is fail, all pass is pass', () => {
  assert.equal(evaluateRehearsal({ required: ['a_case', 'b_case'], results: [{ id: 'a_case', status: 'pass' }] }).verdict, 'hold');
  assert.equal(evaluateRehearsal({ required: ['a_case'], results: [{ id: 'a_case', status: 'skipped' }] }).verdict, 'hold');
  assert.equal(evaluateRehearsal({ required: ['a_case'], results: [{ id: 'a_case', status: 'fail' }] }).verdict, 'fail');
  assert.equal(evaluateRehearsal({ required: ['a_case'], results: [{ id: 'a_case', status: 'pass' }] }).verdict, 'pass');
});
t('unexpected failure surfaces, reference failure separate (DOT 7917760685)', () => {
  const r = evaluateRehearsal({ required: ['contract'], reference: ['ref_case'], results: [
    { id: 'contract', status: 'pass' }, { id: 'save_reconnect', status: 'fail' }, { id: 'ref_case', status: 'fail' }] });
  assert.equal(r.verdict, 'fail');
  assert.deepEqual(r.unexpectedFailures, ['save_reconnect']);
  assert.deepEqual(r.referenceFailures, ['ref_case']);
  const r2 = evaluateRehearsal({ required: ['contract'], reference: ['ref_case'], results: [
    { id: 'contract', status: 'pass' }, { id: 'ref_case', status: 'fail' }] });
  assert.equal(r2.verdict, 'pass');
  assert.deepEqual(r2.referenceFailures, ['ref_case']);
  assert.equal(r2.mergeGateReady, false);
});
t('merge gate binds fixed commit + required traces', () => {
  const base = { required: ['contract', 'save_reconnect'], commit: '9e71bc7' };
  const noEv = evaluateRehearsal({ ...base, results: [
    { id: 'contract', status: 'pass' }, { id: 'save_reconnect', status: 'pass' }] });
  assert.equal(noEv.verdict, 'pass'); assert.equal(noEv.mergeGateReady, false);
  assert.deepEqual(noEv.missingEvidence, ['contract', 'save_reconnect']);
  const wrong = evaluateRehearsal({ ...base, results: [
    { id: 'contract', status: 'pass', evidence: { commit: 'aaaaaaa', traceId: 't1' } },
    { id: 'save_reconnect', status: 'pass', evidence: { commit: '9e71bc7', traceId: 't2' } }] });
  assert.equal(wrong.mergeGateReady, false);
  const good = evaluateRehearsal({ ...base, results: [
    { id: 'contract', status: 'pass', evidence: { commit: '9e71bc7', traceId: 't1' } },
    { id: 'save_reconnect', status: 'pass', evidence: { commit: '9e71bc7', traceId: 't2' } }] });
  assert.equal(good.mergeGateReady, true); assert.equal(good.evidenceBound, true);
  const gate = generateIntegrationChecklist({ finalApproval: true, bridgeChecked: true,
    contractTestsPassed: true, bridgeRehearsalPassed: true, e2ePassed: true,
    layers: ['common_module_core'] });
  assert.equal(gate.mergeAllowed, false);
  assert.ok(gate.blockers.includes('fixed-commit-required-evidence'));
});
t('throwing getter never executed, sparse/proto/huge rejected', () => {
  let touched = false;
  const evil = {};
  Object.defineProperty(evil, 'layers', { enumerable: true, get() { touched = true; return layers; } });
  assert.equal(planContractTests(evil).ok, false);
  assert.equal(touched, false);
  const sparse = { layers: [layers[0], , layers[1]], contracts: [] };
  assert.equal(planContractTests(sparse).ok, false);
  assert.equal(planContractTests(JSON.parse('{"layers":[],"contracts":[],"__proto__":{}}')).ok, false);
  assert.equal(defineSaveReconnectE2e({ receiptId: 'r1', rewardSilver: '10', balanceBefore: '0', saveChars: Number.MAX_VALUE }).ok, false);
});
t('deterministic repeat', () => {
  const a = planContractTests({ layers, contracts });
  const b = planContractTests({ layers, contracts });
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

console.log(`PASS ${passed}/${passed}`);
