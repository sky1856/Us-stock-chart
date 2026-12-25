// node medieval-guild/qa/test_adapter_unique_cooking_v1.mjs [--json]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../modules/adapter_unique_cooking_v1.js');
const results = [];
const t = (name, fn) => { try { results.push({ name, pass: !!fn() }); } catch { results.push({ name, pass: false }); } };
const unique = { itemId: 'dawn_hearth_greatsword', effectId: 'hearth_ignite', trigger: 'on_hit', ownerId: 'owner-1', instanceId: 'uid-001' };
const cooking = { recipeId: 'grilled_meat', ownerId: 'owner-1', stockVersion: 7 };
const proof = { source: 'host_ledger', ownerId: 'owner-1', instanceId: 'uid-001', itemId: 'dawn_hearth_greatsword', recipeId: 'grilled_meat', stockVersion: 7, receiptId: 'rcpt-1' };

t('no-proof-apply-forbidden', () => {
  const r = A.evaluateAdapter({ unique, cooking, hostProof: null });
  return !r.ok && r.reason === 'host-proof-required' && r.applied === false && r.projection === null && r.readyForHostApply === false;
});
t('proof-mismatch-denied-no-projection', () => {
  const r = A.evaluateAdapter({ unique, cooking, hostProof: { ...proof, stockVersion: 8 } });
  return !r.ok && r.reason === 'host-proof-mismatch' && r.projection === null && r.applied === false;
});
t('proof-owner-mismatch-denied', () => !A.evaluateAdapter({ unique, cooking, hostProof: { ...proof, ownerId: 'owner-2' } }).ok);
t('with-proof-projection-not-applied', () => {
  const r = A.evaluateAdapter({ unique, cooking, hostProof: proof });
  // grilled_meat attack 1500 + hearth_ignite axis 900 = 2400 (under cap)
  return r.ok && r.applied === false && r.readyForHostApply === true
    && r.projection.axisBp.attackBp === 2400 && r.projection.buffMinutes === 10;
});
t('stack-cap', () => {
  const u2 = { itemId: 'ash_commander_helm', effectId: 'ash_command', trigger: 'party_aura', ownerId: 'owner-1', instanceId: 'uid-002' };
  const c2 = { recipeId: 'herb_stew', ownerId: 'owner-1', stockVersion: 1 };
  const p2 = { source: 'host_ledger', ownerId: 'owner-1', instanceId: 'uid-002', itemId: 'ash_commander_helm', recipeId: 'herb_stew', stockVersion: 1, receiptId: 'rcpt-2' };
  const r = A.evaluateAdapter({ unique: u2, cooking: c2, hostProof: p2 });
  // defense 2000+800=2800 under cap; use fortress+ash_command attack 800 only.
  return r.ok && r.projection.axisBp.defenseBp === 2800 && r.projection.axisBp.attackBp === 800;
});
t('unknown-item/recipe-denied', () =>
  A.evaluateAdapter({ unique: { ...unique, itemId: 'nope' }, cooking, hostProof: proof }).reason === 'unknown-unique-item'
  && A.evaluateAdapter({ unique, cooking: { ...cooking, recipeId: 'nope' }, hostProof: proof }).reason === 'unknown-recipe');
t('effect-mismatch-denied', () =>
  A.evaluateAdapter({ unique: { ...unique, effectId: 'ash_bleed' }, cooking, hostProof: proof }).reason === 'unique-effect-mismatch');
t('instance-equals-item-denied', () =>
  !A.evaluateAdapter({ unique: { ...unique, instanceId: 'dawn_hearth_greatsword' }, cooking, hostProof: proof }).ok);
t('getter-proof-fail-closed', () => {
  let called = false;
  const evil = { ...proof };
  Object.defineProperty(evil, 'receiptId', { enumerable: true, get() { called = true; throw new Error('boom'); } });
  const r = A.evaluateAdapter({ unique, cooking, hostProof: evil });
  return !r.ok && !called && r.projection === null;
});
t('contract-checks-pass-approval-false', () => {
  const r = A.runContractChecks({
    unique: { moduleId: 'unique_items_8pack_v1', exportVersion: 1, manifestVersion: '1.1.0', exports: [...A.UNIQUE_SOURCE.requiredExports, 'extra'] },
    cooking: { moduleId: 'campfire_cooking_4recipes_v1', version: '2.0.0', exports: [...A.COOKING_SOURCE.requiredExports] },
  });
  return r.ok && r.passed === r.total && r.applied === false
    && r.approval.mergeAllowed === false && r.approval.finalPass === false && r.approval.integrationApproved === false;
});
t('contract-version-drift-fails', () => {
  const r = A.runContractChecks({
    unique: { moduleId: 'unique_items_8pack_v1', exportVersion: 2, manifestVersion: '1.1.0', exports: [...A.UNIQUE_SOURCE.requiredExports] },
    cooking: { moduleId: 'campfire_cooking_4recipes_v1', version: '2.0.0', exports: [...A.COOKING_SOURCE.requiredExports] },
  });
  return !r.ok && r.checks.some((c) => c.name === 'unique-export-version' && !c.pass);
});
t('contract-missing-export-fails', () => {
  const r = A.runContractChecks({
    unique: { moduleId: 'unique_items_8pack_v1', exportVersion: 1, manifestVersion: '1.1.0', exports: ['listUniqueItems'] },
    cooking: { moduleId: 'campfire_cooking_4recipes_v1', version: '2.0.0', exports: [...A.COOKING_SOURCE.requiredExports] },
  });
  return !r.ok && r.passed < r.total;
});
t('catalog-sizes', () => A.listUniqueCatalog().length === 8 && A.listRecipeCatalog().length === 4);
t('frozen', () => Object.isFrozen(A.CONTRACT) && Object.isFrozen(A.evaluateAdapter({ unique, cooking, hostProof: proof }).projection));

const passed = results.filter((r) => r.pass).length;
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: 'adapter_unique_cooking_v1', results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}`); console.log(`${passed}/${results.length} PASS`); }
process.exit(passed === results.length ? 0 : 1);
