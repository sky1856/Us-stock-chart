// node medieval-guild/qa/test_mercenary_roster_v1.mjs [--json]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../modules/mercenary_roster_v1.js');
const results = [];
const t = (name, fn) => { try { results.push({ name, pass: !!fn() }); } catch { results.push({ name, pass: false }); } };
const receipt = (id, action, mercenaryId, amountGold, dayIndex, ownerId = 'owner-1') =>
  ({ receiptId: id, ownerId, action, mercenaryId, amountGold, dayIndex, source: 'host_ledger' });
let s = M.createState({ ownerId: 'owner-1' }).state;

t('create+empty-summary', () => s && M.summarizeRoster(s).hiredCount === 0 && M.summarizeRoster(s).applied === false);
t('hire-without-receipt-denied', () => {
  const r = M.hire(s, { mercenaryId: 'bram_shield', dayIndex: 1, hostReceipt: null });
  return !r.ok && r.state === s;
});
t('hire-amount-mismatch-denied', () => {
  const r = M.hire(s, { mercenaryId: 'bram_shield', dayIndex: 1, hostReceipt: receipt('r0', 'hire', 'bram_shield', 299, 1) });
  return !r.ok && r.reason === 'host-receipt-amount-mismatch' && r.state === s;
});
t('hire-ok-trait', () => {
  const r = M.hire(s, { mercenaryId: 'bram_shield', dayIndex: 1, hostReceipt: receipt('r1', 'hire', 'bram_shield', 300, 1) });
  if (!r.ok) return false; s = r.state;
  const sum = M.summarizeRoster(s);
  return sum.hiredCount === 1 && sum.traitEffectsBp.defenseBp === 1200 && sum.totalWagePerDayGold === 40;
});
t('receipt-replay-denied', () => {
  const r = M.hire(s, { mercenaryId: 'sera_blade', dayIndex: 1, hostReceipt: receipt('r1', 'hire', 'sera_blade', 350, 1) });
  return !r.ok && r.reason === 'receipt-replay';
});
t('hire-second-ok', () => {
  const r = M.hire(s, { mercenaryId: 'sera_blade', dayIndex: 2, hostReceipt: receipt('r2', 'hire', 'sera_blade', 350, 2) });
  if (!r.ok) return false; s = r.state; return M.summarizeRoster(s).hiredCount === 2;
});
t('hire-third-roster-full', () => {
  const r = M.hire(s, { mercenaryId: 'tomo_runner', dayIndex: 2, hostReceipt: receipt('r3', 'hire', 'tomo_runner', 250, 2) });
  return !r.ok && r.reason === 'roster-full' && r.state === s;
});
t('duplicate-hire-denied', () => !M.hire(s, { mercenaryId: 'bram_shield', dayIndex: 2, hostReceipt: receipt('r3b', 'hire', 'bram_shield', 300, 2) }).ok);
t('wear-and-quote', () => {
  const r = M.wearGear(s, { mercenaryId: 'bram_shield', amount: 30, dayIndex: 3 });
  if (!r.ok) return false; s = r.state;
  const q = M.quoteRepair(s, { mercenaryId: 'bram_shield' });
  return q.info.gearDurability === 70 && q.info.repairCostGold === 60; // 30 * 2
});
t('repair-ok', () => {
  const r = M.repairGear(s, { mercenaryId: 'bram_shield', dayIndex: 3, hostReceipt: receipt('r4', 'repair', 'bram_shield', 60, 3) });
  if (!r.ok) return false; s = r.state;
  return M.quoteRepair(s, { mercenaryId: 'bram_shield' }).info.repairCostGold === 0;
});
t('repair-full-denied', () => M.repairGear(s, { mercenaryId: 'bram_shield', dayIndex: 3, hostReceipt: receipt('r5', 'repair', 'bram_shield', 0, 3) }).reason === 'already-full-durability');
t('broken-trait-inactive+broken-repair-cost', () => {
  const r = M.wearGear(s, { mercenaryId: 'sera_blade', amount: 100, dayIndex: 4 });
  if (!r.ok || !r.info.broken) return false; s = r.state;
  const sum = M.summarizeRoster(s);
  const q = M.quoteRepair(s, { mercenaryId: 'sera_blade' });
  // sera trait inactive; bram defense remains. broken cost 100*2*2=400
  return sum.traitEffectsBp.attackBp === undefined && sum.traitEffectsBp.defenseBp === 1200 && q.info.repairCostGold === 400;
});
t('dismiss-severance', () => {
  const bad = M.dismiss(s, { mercenaryId: 'sera_blade', dayIndex: 5, hostReceipt: receipt('r6', 'dismiss', 'sera_blade', 44, 5) });
  if (bad.ok) return false;
  const r = M.dismiss(s, { mercenaryId: 'sera_blade', dayIndex: 5, hostReceipt: receipt('r6', 'dismiss', 'sera_blade', 135, 5) }); // 45*3
  if (!r.ok) return false; s = r.state;
  return M.summarizeRoster(s).hiredCount === 1;
});
t('rehire-same-day-denied-next-day-ok', () => {
  const same = M.hire(s, { mercenaryId: 'sera_blade', dayIndex: 5, hostReceipt: receipt('r7', 'hire', 'sera_blade', 350, 5) });
  if (same.ok || same.reason !== 'rehire-same-day-forbidden') return false;
  const next = M.hire(s, { mercenaryId: 'sera_blade', dayIndex: 6, hostReceipt: receipt('r7', 'hire', 'sera_blade', 350, 6) });
  if (!next.ok) return false; s = next.state;
  return M.quoteRepair(s, { mercenaryId: 'sera_blade' }).info.gearDurability === 100;
});
t('day-regression-denied', () => M.wearGear(s, { mercenaryId: 'bram_shield', amount: 1, dayIndex: 1 }).reason === 'day-regression');
t('getter-fail-closed', () => {
  let called = false;
  const evil = { mercenaryId: 'tomo_runner', dayIndex: 7 };
  Object.defineProperty(evil, 'hostReceipt', { enumerable: true, get() { called = true; throw new Error('boom'); } });
  const r = M.hire(s, evil);
  return !r.ok && !called && r.state === s;
});
t('getter-in-state-fail-closed', () => {
  const evil = { ...s };
  Object.defineProperty(evil, 'members', { enumerable: true, get() { throw new Error('boom'); } });
  const r = M.summarizeRoster(evil);
  return !r.ok && r.state === null;
});
t('tampered-state-denied', () => {
  const bad = JSON.parse(JSON.stringify(s));
  bad.members.push({ mercenaryId: 'tomo_runner', traitId: 'swift_boots', gearDurability: 100, hiredDayIndex: 6 });
  return !M.validateState(bad).ok; // 3 members > max 2
});
t('frozen-output', () => Object.isFrozen(s) && Object.isFrozen(s.members) && Object.isFrozen(M.listCandidates()));
t('unknown-ids-null', () => M.getCandidate('constructor') === null && M.getTrait('__proto__') === null);

const passed = results.filter((r) => r.pass).length;
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: 'mercenary_roster_v1', results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}`); console.log(`${passed}/${results.length} PASS`); }
process.exit(passed === results.length ? 0 : 1);
