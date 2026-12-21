import assert from 'node:assert/strict';
import {
  validateCatalog, getDataset, listDatasets, evaluateReadiness, planReleaseGate,
  SLOT14, REQUIRED_DATASETS,
} from '../src/rpg/act1_release_readiness_qa.js';

let pass = 0; const t = (name, fn) => { fn(); pass++; console.log('ok', name); };
const good = () => ({
  datasets: Object.fromEntries(REQUIRED_DATASETS.map((d) => [d.id, d.minCount])),
  save: { fromVersion: '4.7', toVersion: '4.8', lossless: true, serializedChars: 50000, records: 100, receipts: 100 },
  slots: [...SLOT14], capeCosmeticOnly: true,
  boss: { id: 'blood_lord', record: 'boss_defeat:blood_lord', phaseThresholds: [70, 40], enrageHpPct: 15, enrageSeconds: 300, arenaRadiusM: 22, pillars: 4 },
  qa: { passed: 500, total: 500 },
  device: { iphoneSafariVerified: true, portrait390Verified: true },
});

t('catalog', () => { assert.equal(validateCatalog().ok, true); assert.equal(listDatasets().length, 12); assert.equal(getDataset('gear').minCount, 30); assert.equal(getDataset('constructor'), null); });
t('all ready', () => { const r = evaluateReadiness(good()); assert.equal(r.moduleReady, true); assert.equal(r.releaseReady, true); assert.equal(r.score, 100); assert.deepEqual(r.blockers, []); });
t('device unverified blocks release only', () => { const g = good(); g.device.iphoneSafariVerified = false; const r = evaluateReadiness(g); assert.equal(r.moduleReady, true); assert.equal(r.releaseReady, false); assert.equal(planReleaseGate(g).allowRelease, false); });
t('dataset shortfall', () => { const g = good(); g.datasets.gear = 29; const r = evaluateReadiness(g); assert.equal(r.moduleReady, false); assert.ok(r.blockers.some((x) => x.includes('장비'))); });
t('unknown dataset', () => { const g = good(); g.datasets.constructor = 5; assert.equal(evaluateReadiness(g).moduleReady, false); });
t('save version/size/ledger', () => {
  for (const mut of [(g) => { g.save.fromVersion = '4.4'; }, (g) => { g.save.toVersion = '4.7'; },
    (g) => { g.save.lossless = false; }, (g) => { g.save.serializedChars = 100001; },
    (g) => { g.save.records = 1001; }, (g) => { g.save.receipts = 1e250; }]) {
    const g = good(); mut(g); assert.equal(evaluateReadiness(g).moduleReady, false);
  }
  const g = good(); g.save.serializedChars = 100000; g.save.records = 1000; assert.equal(evaluateReadiness(g).releaseReady, true);
});
t('slots', () => {
  for (const mut of [(g) => { g.slots = g.slots.slice(0, 13); }, (g) => { g.slots[0] = 'cape'; },
    (g) => { g.capeCosmeticOnly = false; }]) { const g = good(); mut(g); assert.equal(evaluateReadiness(g).moduleReady, false); }
});
t('boss alias/record/phase/arena', () => {
  for (const mut of [(g) => { g.boss.id = 'azgorath'; }, (g) => { g.boss.record = 'boss_defeat:azgorath'; },
    (g) => { g.boss.phaseThresholds = [40, 70]; }, (g) => { g.boss.enrageHpPct = 0; },
    (g) => { g.boss.arenaRadiusM = 100; }, (g) => { g.boss.pillars = 1; }]) {
    const g = good(); mut(g); assert.equal(evaluateReadiness(g).moduleReady, false);
  }
});
t('qa not all pass', () => { const g = good(); g.qa.passed = 499; assert.equal(evaluateReadiness(g).moduleReady, false); });
t('getter not executed / sparse / huge', () => {
  let calls = 0; const g = good();
  Object.defineProperty(g, 'boss', { enumerable: true, get() { calls++; throw new Error('x'); } });
  assert.equal(evaluateReadiness(g).ok, false); assert.equal(calls, 0);
  const g2 = good(); g2.slots = [...SLOT14]; delete g2.slots[3];
  assert.equal(evaluateReadiness(g2).ok, false);
  const g3 = good(); g3.datasets.gear = Number.MAX_VALUE;
  assert.equal(evaluateReadiness(g3).moduleReady, false);
  assert.equal(evaluateReadiness(null).ok, false);
  assert.equal(planReleaseGate(undefined).allowRelease, false);
});
console.log(`PASS ${pass}`);
