import assert from 'node:assert';
import { BLOCK_META, planDungeon, analyzeDropTable, simulateEconomy, validateDifficultyCurve, detectBalanceOutliers }
  from '../src/rpg/dark_muse_content_balance_v49.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('meta', () => { assert.equal(BLOCK_META.version, '2.2.1'); assert.ok(Object.isFrozen(BLOCK_META)); });
t('dungeon deterministic+connected', () => {
  const a = planDungeon({ seed: 42, width: 40, height: 30, roomCount: 8 });
  const b = planDungeon({ seed: 42, width: 40, height: 30, roomCount: 8 });
  assert.ok(a.ok && a.allConnected); assert.deepEqual(a.rows, b.rows);
  assert.equal(a.corridors.length, 7);
});
t('dungeon seed differs', () => {
  const a = planDungeon({ seed: 1, width: 40, height: 30, roomCount: 8 });
  const b = planDungeon({ seed: 2, width: 40, height: 30, roomCount: 8 });
  assert.notDeepEqual(a.rows, b.rows);
});
t('dungeon invalid', () => {
  assert.equal(planDungeon({ seed: -1, width: 40, height: 30, roomCount: 8 }).ok, false);
  assert.equal(planDungeon({ seed: 1, width: 5, height: 30, roomCount: 8 }).ok, false);
});
t('drop expected+variance', () => {
  const r = analyzeDropTable({ rolls: 100, entries: [
    { id: 'none', chancePct: 90, valueSilver: '0' },
    { id: 'gem', chancePct: 10, valueSilver: '287.20896' }] });
  assert.ok(r.ok); assert.equal(r.expectedSilverPerRoll, '28.720896');
  assert.equal(r.expectedSilverTotal, '2872.0896');
  assert.ok(Number(r.varianceSilverSq) > 0);
});
t('drop sum not 100 rejected', () => {
  assert.equal(analyzeDropTable({ rolls: 1, entries: [{ id: 'a', chancePct: 99.99, valueSilver: '1' }] }).reason, 'chance-sum-not-100');
});
t('drop precision silver preserved', () => {
  const r = analyzeDropTable({ rolls: 1, entries: [{ id: 'a', chancePct: 100, valueSilver: '287.20896' }] });
  assert.equal(r.expectedSilverPerRoll, '287.20896'); assert.equal(r.varianceSilverSq, '0');
});
t('economy balanced', () => {
  const r = simulateEconomy({ initialSilver: '100000', days: 30, players: 100,
    sources: [{ id: 'quest', perPlayerPerDaySilver: '50' }],
    sinks: [{ id: 'repair', perPlayerPerDaySilver: '48' }] });
  assert.ok(r.ok); assert.equal(r.verdict, 'balanced'); assert.equal(r.netPerDaySilver, '200');
  assert.equal(r.finalSilver, '106000');
});
t('economy inflation risk', () => {
  const r = simulateEconomy({ initialSilver: '1000', days: 10, players: 10,
    sources: [{ id: 'drop', perPlayerPerDaySilver: '100' }], sinks: [] });
  assert.equal(r.verdict, 'inflation-risk');
});
t('economy supply growth overrides ratio (DOT counterexample)', () => {
  // 시작 100, 하루 유입 100·유출 90, 30일 → 400(+300%). 비율 0.9여도 balanced 아님
  const r = simulateEconomy({ initialSilver: '100', days: 30, players: 1,
    sources: [{ id: 'drop', perPlayerPerDaySilver: '100' }],
    sinks: [{ id: 'repair', perPlayerPerDaySilver: '90' }] });
  assert.ok(r.ok); assert.equal(r.finalSilver, '400');
  assert.equal(r.sinkSourceRatio, 0.9);
  assert.equal(r.moneySupplyChangePct, 300);
  assert.equal(r.verdict, 'inflation-risk');
  assert.ok(r.verdictReasons.includes('money-supply-growth-high'));
  // 통화량 변화와 물가 상승률 구분: 가격지수 없으면 null
  assert.equal(r.priceInflationPct, null);
  assert.equal('inflationPct' in r, false);
});
t('economy price inflation separate from money supply', () => {
  const r = simulateEconomy({ initialSilver: '100000', days: 30, players: 100,
    sources: [{ id: 'quest', perPlayerPerDaySilver: '50' }],
    sinks: [{ id: 'repair', perPlayerPerDaySilver: '48' }],
    priceIndex: { start: 100, end: 112 } });
  assert.ok(r.ok); assert.equal(r.verdict, 'balanced');
  assert.equal(r.moneySupplyChangePct, 6);
  assert.ok(Math.abs(r.priceInflationPct - 12) < 1e-9);
  assert.equal(simulateEconomy({ initialSilver: '100', days: 1, players: 1,
    sources: [], sinks: [], priceIndex: { start: 0, end: 1 } }).ok, false);
});
t('economy supply shrink overrides ratio', () => {
  // 비율 1.1(밴드 안)이어도 30일에 통화량 -75%면 deflation-risk
  const r = simulateEconomy({ initialSilver: '400', days: 30, players: 1,
    sources: [{ id: 'quest', perPlayerPerDaySilver: '100' }],
    sinks: [{ id: 'tax', perPlayerPerDaySilver: '110' }] });
  assert.ok(r.ok); assert.equal(r.finalSilver, '100');
  assert.equal(r.moneySupplyChangePct, -75);
  assert.equal(r.verdict, 'deflation-risk');
  assert.ok(r.verdictReasons.includes('money-supply-shrink-high'));
});
t('economy negative rejected', () => {
  assert.equal(simulateEconomy({ initialSilver: '10', days: 10, players: 10,
    sources: [], sinks: [{ id: 'tax', perPlayerPerDaySilver: '100' }] }).ok, false);
});
t('difficulty valid', () => {
  const r = validateDifficultyCurve({ points: [
    { level: 1, power: 100, rewardSilver: '10' },
    { level: 2, power: 130, rewardSilver: '15' },
    { level: 3, power: 170, rewardSilver: '22' }] });
  assert.ok(r.ok && r.valid);
});
t('difficulty spike+decrease', () => {
  const r = validateDifficultyCurve({ points: [
    { level: 1, power: 100, rewardSilver: '10' },
    { level: 2, power: 300, rewardSilver: '5' }] });
  assert.equal(r.valid, false);
  assert.ok(r.issues.some(i => i.kind === 'power-spike'));
  assert.ok(r.issues.some(i => i.kind === 'reward-decrease'));
});
t('outliers', () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ id: 'item_' + i, power: 100 + i, costSilver: '100' }));
  items.push({ id: 'broken', power: 10000, costSilver: '100' });
  const r = detectBalanceOutliers({ items });
  assert.ok(r.ok); assert.ok(r.outliers.some(o => o.id === 'broken' && o.kind === 'overpowered'));
});
t('getter not executed', () => {
  let called = 0; const evil = {};
  Object.defineProperty(evil, 'seed', { enumerable: true, get() { called++; throw new Error('x'); } });
  assert.equal(planDungeon(evil).ok, false); assert.equal(called, 0);
});
t('sparse/proto/huge rejected', () => {
  const sparse = []; sparse.length = 3;
  assert.equal(analyzeDropTable({ rolls: 1, entries: sparse }).ok, false);
  assert.equal(planDungeon(JSON.parse('{"__proto__":1,"seed":1,"width":40,"height":30,"roomCount":8}')).ok, false);
  assert.equal(simulateEconomy({ initialSilver: '1', days: 1e13, players: 1, sources: [], sinks: [] }).ok, false);
});
t('duplicate ids rejected', () => {
  assert.equal(analyzeDropTable({ rolls: 1, entries: [
    { id: 'a', chancePct: 50, valueSilver: '1' }, { id: 'a', chancePct: 50, valueSilver: '1' }] }).ok, false);
});

console.log(`PASS ${n}/${n}`);
