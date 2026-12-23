import assert from 'node:assert/strict';
import * as ECON from './audit_act1_to_act2_economy_gemini.mjs';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
}

test('full economy audit passes all gates', () => {
  const report = ECON.runFullEconomyAudit();
  assert.equal(report.ok, true);
  assert.equal(report.salvage.loopCount, 0);
  assert.equal(report.enhance.spikeCount, 0);
  assert.equal(report.stages.ok, true);
  assert.equal(report.migration.ok, true);
});

test('salvage arbitrage detector catches infinite loop', () => {
  const broken = {
    common: { salvageSilver: 100 },
  };
  const res = ECON.auditSalvageArbitrage(broken, { common: 60 });
  assert.equal(res.ok, false);
  assert.equal(res.loopCount, 1);
  assert.equal(res.loops[0].netGain, 40);
});

test('enhancement spike detector catches abnormal jump & drop', () => {
  const spikeCosts = [0, 50, 200, 150];
  const res = ECON.auditEnhancementSpikes(spikeCosts, 2.5);
  assert.equal(res.ok, false);
  assert.ok(res.spikes.some((s) => s.reason === 'spike_exceeds_limit'));
  assert.ok(res.spikes.some((s) => s.reason === 'non_monotonic_drop'));
});

test('stage economy sustainability across act1_grad -> act2_entry -> act2_mid', () => {
  const res = ECON.simulateStageEconomy();
  assert.equal(res.stages.length, 3);
  for (const s of res.stages) {
    assert.ok(s.totalIncome > 0);
    assert.ok(s.totalOutflow > 0);
    assert.ok(s.sustainabilityRatio >= 1.0 && s.sustainabilityRatio <= 3.5);
  }
});

test('enhancement costs are strictly monotonic for +1..+10', () => {
  for (let i = 1; i < ECON.ENHANCE_COSTS.length; i++) {
    assert.ok(ECON.ENHANCE_COSTS[i] > ECON.ENHANCE_COSTS[i - 1]);
  }
});

console.log(`ALL PASS: ${passed}/${passed} tests (${ECON.MODULE_ID} v${ECON.MODULE_VERSION})`);
