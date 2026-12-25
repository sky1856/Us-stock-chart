// node medieval-guild/qa/test_qa_contract_aggregator_v1.mjs [--json]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Q = require('../modules/qa_contract_aggregator_v1.js');
const results = [];
const t = (name, fn) => { try { results.push({ name, pass: !!fn() }); } catch { results.push({ name, pass: false }); } };
const desc = (moduleId, version, contract, dependencies = [], qa = { passed: 10, total: 10 }, contractHash = null) =>
  ({ moduleId, version, kind: 'pure-logic', contract, contractHash, dependencies, qa });

t('canonical-key-order-stable', () => {
  const a = Q.hashContract({ b: 1, a: [2, { d: 4, c: 3 }] });
  const b = Q.hashContract({ a: [2, { c: 3, d: 4 }], b: 1 });
  return a.ok && a.hash === b.hash && /^[0-9a-f]{16}$/.test(a.hash);
});
t('canonical-different-value-different-hash', () =>
  Q.hashContract({ a: 1 }).hash !== Q.hashContract({ a: 2 }).hash);
t('getter-uncanonicalizable-not-called', () => {
  let called = false;
  const evil = {};
  Object.defineProperty(evil, 'x', { enumerable: true, get() { called = true; throw new Error('boom'); } });
  const r = Q.hashContract(evil);
  return !r.ok && !called && r.hash === null;
});
t('cycle-rejected', () => { const o = { a: 1 }; o.self = o; return !Q.hashContract(o).ok; });
t('aggregate-compatible-approval-false', () => {
  const r = Q.aggregateContracts({ modules: [
    desc('mod_a', '1.0.0', { exports: ['x'] }),
    desc('mod_b', '1.2.0', { exports: ['y'] }, [{ moduleId: 'mod_a', requirement: '^1.0.0' }]),
  ] });
  return r.ok && r.compatible && r.issues.length === 0 && r.aggregateHash
    && r.approval.finalPass === false && r.approval.mergeAllowed === false
    && r.approval.integrationApproved === false && r.approval.deployAllowed === false
    && r.applied === false && r.modules[0].moduleId === 'mod_a';
});
t('hash-mismatch-detected', () => {
  const good = Q.hashContract({ exports: ['x'] }).hash;
  const r = Q.aggregateContracts({ modules: [desc('mod_a', '1.0.0', { exports: ['x'] }, [], { passed: 1, total: 1 }, '0000000000000000')] });
  return !r.compatible && r.issues.some((i) => i.code === 'contract-hash-mismatch') && good !== '0000000000000000';
});
t('hash-match-ok', () => {
  const h = Q.hashContract({ exports: ['x'] }).hash;
  const r = Q.aggregateContracts({ modules: [desc('mod_a', '1.0.0', { exports: ['x'] }, [], { passed: 1, total: 1 }, h)] });
  return r.compatible && r.modules[0].contractHash === h;
});
t('duplicate-module', () => {
  const r = Q.aggregateContracts({ modules: [desc('mod_a', '1.0.0', {}), desc('mod_a', '1.0.0', {})] });
  return !r.compatible && r.issues.some((i) => i.code === 'duplicate-module');
});
t('missing-dependency', () => {
  const r = Q.aggregateContracts({ modules: [desc('mod_b', '1.0.0', {}, [{ moduleId: 'ghost', requirement: '1.0.0' }])] });
  return r.issues.some((i) => i.code === 'missing-dependency');
});
t('version-requirements', () => {
  const mk = (req) => Q.aggregateContracts({ modules: [
    desc('mod_a', '2.1.0', {}),
    desc('mod_b', '1.0.0', {}, [{ moduleId: 'mod_a', requirement: req }]),
  ] }).compatible;
  return mk('2.1.0') && mk('^2.0.0') && mk('>=1.5.0') && !mk('^1.0.0') && !mk('2.0.0') && !mk('garbage');
});
t('qa-incomplete', () => {
  const r = Q.aggregateContracts({ modules: [desc('mod_a', '1.0.0', {}, [], { passed: 9, total: 10 })] });
  return !r.compatible && r.issues.some((i) => i.code === 'qa-incomplete') && r.approval.finalPass === false;
});
t('dependency-cycle', () => {
  const r = Q.aggregateContracts({ modules: [
    desc('mod_a', '1.0.0', {}, [{ moduleId: 'mod_b', requirement: '1.0.0' }]),
    desc('mod_b', '1.0.0', {}, [{ moduleId: 'mod_a', requirement: '1.0.0' }]),
  ] });
  return r.issues.some((i) => i.code === 'dependency-cycle');
});
t('empty-input-fail-closed', () => {
  const r = Q.aggregateContracts({ modules: [] });
  return !r.ok && !r.compatible && r.approval.mergeAllowed === false;
});
t('getter-descriptor-fail-closed', () => {
  let called = false;
  const evil = desc('mod_a', '1.0.0', {});
  Object.defineProperty(evil, 'version', { enumerable: true, get() { called = true; throw new Error('boom'); } });
  const r = Q.aggregateContracts({ modules: [evil] });
  return !r.compatible && !called;
});
t('deterministic-aggregate-hash', () => {
  const input = { modules: [desc('mod_b', '1.0.0', { z: 1 }), desc('mod_a', '1.0.0', { a: 1 })] };
  return Q.aggregateContracts(input).aggregateHash === Q.aggregateContracts(input).aggregateHash;
});
t('frozen-approval', () => Object.isFrozen(Q.APPROVAL) && Q.APPROVAL.finalPass === false);

const passed = results.filter((r) => r.pass).length;
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: 'qa_contract_aggregator_v1', results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}`); console.log(`${passed}/${results.length} PASS`); }
process.exit(passed === results.length ? 0 : 1);
