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
  assert.equal(report.salvage.ok, true);
  assert.equal(report.salvage.violations.length, 0);
  assert.equal(report.enhance.spikeCount, 0);
  assert.equal(report.enhance.ok, true);
  assert.equal(report.enhance.complete, true);
  assert.equal(report.stages.ok, true);
  assert.equal(report.migration.ok, true);
  // 하드코딩 가설 표기
  assert.equal(report.hypothesis, true);
  assert.equal(report.verification.runtimeShopLoopsAudited, false);
  assert.equal(report.verification.device, 'not-verified');
  assert.ok(report.notes.length >= 3);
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

test('DOT counterexample: auditSalvageArbitrage rejects NaN salvageSilver with concrete violations', () => {
  const res = ECON.auditSalvageArbitrage({ common: { salvageSilver: NaN } }, { common: 60 });
  assert.equal(res.ok, false);
  assert.equal(res.loopCount, 0);
  assert.ok(res.violations.some((v) => v.rarity === 'common' && v.reason === 'invalid_salvage_silver' && Number.isNaN(v.salvageSilver)));
  // 필수 rarity set 누락도 violation 으로 잡는다.
  for (const rarity of ['magic', 'rare', 'epic', 'legendary']) {
    assert.ok(res.violations.some((v) => v.rarity === rarity && v.reason === 'missing_rarity_rule'));
    assert.ok(res.violations.some((v) => v.rarity === rarity && v.reason === 'missing_buy_price'));
  }
});

test('DOT counterexample: empty / null / invalid rules & prices return ok:false', () => {
  const empty = ECON.auditSalvageArbitrage({}, {});
  assert.equal(empty.ok, false);
  assert.ok(empty.violations.length >= ECON.REQUIRED_RARITIES.length * 2);
  assert.ok(empty.violations.some((v) => v.reason === 'missing_rarity_rule'));
  assert.ok(empty.violations.some((v) => v.reason === 'missing_buy_price'));

  const nullInputs = ECON.auditSalvageArbitrage(null, null);
  assert.equal(nullInputs.ok, false);
  assert.ok(nullInputs.violations.some((v) => v.reason === 'invalid_rarity_rules_input'));
  assert.ok(nullInputs.violations.some((v) => v.reason === 'invalid_buy_prices_input'));

  // 음수/비유한/0 이하 가격·환급 검증
  const negative = ECON.auditSalvageArbitrage(
    { common: { salvageSilver: -1 }, magic: { salvageSilver: 45 }, rare: { salvageSilver: 110 }, epic: { salvageSilver: 260 }, legendary: { salvageSilver: 520 } },
    { common: 60, magic: 150, rare: 360, epic: 850, legendary: 1800 },
  );
  assert.equal(negative.ok, false);
  assert.ok(negative.violations.some((v) => v.rarity === 'common' && v.reason === 'invalid_salvage_silver'));

  const badPrice = ECON.auditSalvageArbitrage(
    { common: { salvageSilver: 18 }, magic: { salvageSilver: 45 }, rare: { salvageSilver: 110 }, epic: { salvageSilver: 260 }, legendary: { salvageSilver: 520 } },
    { common: 0, magic: Infinity, rare: 360, epic: 850, legendary: 1800 },
  );
  assert.equal(badPrice.ok, false);
  assert.ok(badPrice.violations.some((v) => v.rarity === 'common' && v.reason === 'invalid_buy_price'));
  assert.ok(badPrice.violations.some((v) => v.rarity === 'magic' && v.reason === 'invalid_buy_price'));
});

test('DOT counterexample: auditEnhancementSpikes([NaN, 45]) returns ok:false with invalid_cost', () => {
  const res = ECON.auditEnhancementSpikes([NaN, 45]);
  assert.equal(res.ok, false);
  assert.equal(res.complete, false);
  assert.ok(res.spikes.some((s) => s.level === 0 && s.reason === 'invalid_cost'));
  assert.ok(res.spikes.some((s) => s.reason === 'incomplete_enhancement_table'));
  assert.ok(res.violations.length > 0);

  const neg = ECON.auditEnhancementSpikes([0, -5, 90, 170, 310, 540, 920, 1520, 2450, 3850, 5900]);
  assert.equal(neg.ok, false);
  assert.ok(neg.spikes.some((s) => s.level === 1 && s.reason === 'invalid_cost'));

  assert.equal(ECON.auditEnhancementSpikes([]).ok, false);
  assert.ok(ECON.auditEnhancementSpikes([]).spikes.some((s) => s.reason === 'incomplete_enhancement_table'));
  assert.equal(ECON.auditEnhancementSpikes('bad').ok, false);
});

test('DOT counterexample: first cost, step limit, and +0..+10 completeness are validated', () => {
  // 첫 비용(+0) NaN
  const badFirst = [NaN, ...ECON.ENHANCE_COSTS.slice(1)];
  const first = ECON.auditEnhancementSpikes(badFirst);
  assert.equal(first.ok, false);
  assert.ok(first.spikes.some((s) => s.level === 0 && s.reason === 'invalid_cost'));

  // 스텝 limit 비정상
  for (const badLimit of [NaN, 0, -1, Infinity, 'x']) {
    const res = ECON.auditEnhancementSpikes(ECON.ENHANCE_COSTS, badLimit);
    assert.equal(res.ok, false);
    assert.ok(res.spikes.some((s) => s.reason === 'invalid_step_limit'));
  }

  // 11단계 완비가 아니면 ok:false
  const short = ECON.auditEnhancementSpikes(ECON.ENHANCE_COSTS.slice(0, 10));
  assert.equal(short.ok, false);
  assert.equal(short.complete, false);
  assert.ok(short.spikes.some((s) => s.reason === 'incomplete_enhancement_table'));
});

test('DOT counterexample: 0→mid→0→large cost spike is detected (spike_from_zero)', () => {
  const costs = [0, 45, 0, 5000, 9000, 15000, 25000, 40000, 65000, 100000, 160000];
  const res = ECON.auditEnhancementSpikes(costs);
  assert.equal(res.ok, false);
  assert.ok(res.spikes.some((s) => s.level === 2 && s.reason === 'non_monotonic_drop'));
  assert.ok(res.spikes.some((s) => s.level === 3 && s.reason === 'spike_from_zero'));

  const zeroZeroJump = [0, 0, 5000, 9000, 15000, 25000, 40000, 65000, 100000, 160000, 250000];
  const res2 = ECON.auditEnhancementSpikes(zeroZeroJump);
  assert.equal(res2.ok, false);
  assert.ok(res2.spikes.some((s) => s.level === 1 && s.reason === 'non_monotonic_drop'));
  assert.ok(res2.spikes.some((s) => s.level === 2 && s.reason === 'spike_from_zero'));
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
  assert.equal(res.violations.length, 0);
  for (const s of res.stages) {
    assert.ok(s.totalIncome > 0);
    assert.ok(s.totalOutflow > 0);
    assert.ok(s.sustainabilityRatio >= 1.0 && s.sustainabilityRatio <= 3.5);
  }
});

test('enhancement costs are strictly monotonic for +1..+10', () => {
  assert.equal(ECON.ENHANCE_COSTS.length, ECON.ENHANCE_LEVEL_COUNT);
  for (let i = 1; i < ECON.ENHANCE_COSTS.length; i++) {
    assert.ok(ECON.ENHANCE_COSTS[i] > ECON.ENHANCE_COSTS[i - 1]);
  }
});

console.log(`ALL PASS: ${passed}/${passed} tests (${ECON.MODULE_ID} v${ECON.MODULE_VERSION})`);
