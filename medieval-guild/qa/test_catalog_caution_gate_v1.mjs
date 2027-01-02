import { evaluateCatalogGate } from '../modules/catalog_caution_gate_v1.js';
let pass = 0, fail = 0;
const t = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const A = [{id:'a-normal',status:'normal'},{id:'b-caution',status:'caution'},{id:'c-blocked',status:'blocked'}];

let r = evaluateCatalogGate({assets:A});
t('normal places', r.ok && r.decisions.find(d=>d.id==='a-normal').place);
t('caution quarantined by default', r.decisions.find(d=>d.id==='b-caution').via==='caution_quarantined');
t('blocked never', !r.decisions.find(d=>d.id==='c-blocked').place);
t('summary', r.summary.place===1 && r.summary.quarantined===1 && r.summary.blocked===1);
t('verified/applied false', r.verified===false && r.applied===false);

r = evaluateCatalogGate({assets:A, allowlist:[{id:'b-caution',reason:'checked on device',fallbackId:'a-normal'}]});
t('allowlisted caution places w/ fallback', r.ok && r.decisions.find(d=>d.id==='b-caution').place && r.decisions.find(d=>d.id==='b-caution').fallbackId==='a-normal');

const badCases = [
  ['empty assets', {assets:[]}],
  ['duplicate asset', {assets:[A[0],A[0]]}],
  ['unknown status', {assets:[{id:'x',status:'ok'}]}],
  ['smuggled verified', {assets:[{id:'x',status:'normal',verified:true}]}],
  ['unknown top field', {assets:A, force:true}],
  ['allowlist normal asset', {assets:A, allowlist:[{id:'a-normal',reason:'why not',fallbackId:'a-normal'}]}],
  ['allowlist blocked asset', {assets:A, allowlist:[{id:'c-blocked',reason:'why not',fallbackId:'a-normal'}]}],
  ['fallback not normal', {assets:A, allowlist:[{id:'b-caution',reason:'checked',fallbackId:'c-blocked'}]}],
  ['fallback missing', {assets:A, allowlist:[{id:'b-caution',reason:'checked',fallbackId:'zzz'}]}],
  ['fallback self', {assets:A, allowlist:[{id:'b-caution',reason:'checked',fallbackId:'b-caution'}]}],
  ['reason too short', {assets:A, allowlist:[{id:'b-caution',reason:'ok',fallbackId:'a-normal'}]}],
  ['duplicate allowlist', {assets:A, allowlist:[{id:'b-caution',reason:'checked',fallbackId:'a-normal'},{id:'b-caution',reason:'again ok',fallbackId:'a-normal'}]}],
  ['bad id chars', {assets:[{id:'../x',status:'normal'}]}],
  ['null input', null],
  ['array input', []],
  ['over cap', {assets:Array.from({length:1025},(_,i)=>({id:'a'+i,status:'normal'}))}],
];
for (const [name, input] of badCases) t('reject: '+name, evaluateCatalogGate(input).ok===false);

// determinism / order independence
const r1 = evaluateCatalogGate({assets:A});
const r2 = evaluateCatalogGate({assets:[...A].reverse()});
t('digest order-independent', r1.digest===r2.digest && r1.digest.length===8);

// --- DOT HOLD 8282980779 counterexamples ---
// status getter flip caution->normal must not approve; getter never invoked
{
  let n = 0; const evil = { id: 'b-caution' };
  Object.defineProperty(evil, 'status', { enumerable: true, get() { n++; return n === 1 ? 'caution' : 'normal'; } });
  const rr = evaluateCatalogGate({ assets: [{ id: 'a-normal', status: 'normal' }, evil] });
  t('status getter rejected, never invoked', rr.ok === false && n === 0);
}
// throw getter contained, no leak
{
  const boom = { id: 'x' };
  Object.defineProperty(boom, 'status', { enumerable: true, get() { throw new Error('boom-secret'); } });
  let rr, threw = false;
  try { rr = evaluateCatalogGate({ assets: [boom] }); } catch { threw = true; }
  t('throw getter contained ok:false', !threw && rr.ok === false && !JSON.stringify(rr).includes('boom-secret'));
}
// id / reason / fallbackId / top-level getters rejected uninvoked
for (const [name, make] of [
  ['id getter', () => { const o = { status: 'blocked' }; Object.defineProperty(o, 'id', { enumerable: true, get() { return 'a-normal'; } }); return { assets: [o] }; }],
  ['reason getter', () => { const o = { id: 'b-caution', fallbackId: 'a-normal' }; Object.defineProperty(o, 'reason', { enumerable: true, get() { return 'checked ok'; } }); return { assets: A, allowlist: [o] }; }],
  ['fallback getter', () => { const o = { id: 'b-caution', reason: 'checked ok' }; Object.defineProperty(o, 'fallbackId', { enumerable: true, get() { return 'a-normal'; } }); return { assets: A, allowlist: [o] }; }],
  ['assets getter', () => { const o = {}; Object.defineProperty(o, 'assets', { enumerable: true, get() { return A; } }); return o; }],
  ['allowlist getter', () => { const o = { assets: A }; Object.defineProperty(o, 'allowlist', { enumerable: true, get() { return []; } }); return o; }],
  ['array element getter', () => { const arr = []; Object.defineProperty(arr, '0', { enumerable: true, get() { return A[0]; } }); arr.length = 1; return { assets: arr }; }],
]) t('reject: ' + name, evaluateCatalogGate(make()).ok === false);

// iterator override / extra array props / holes / subclass rejected
{
  const arr = [{ id: 'a-normal', status: 'normal' }];
  arr[Symbol.iterator] = function* () { yield { id: 'z-blocked', status: 'blocked' }; };
  t('reject: iterator override', evaluateCatalogGate({ assets: arr }).ok === false);
  const arr2 = [...A]; arr2.extra = 1;
  t('reject: array extra prop', evaluateCatalogGate({ assets: arr2 }).ok === false);
  const arr3 = [A[0], , A[1]]; // eslint-disable-line no-sparse-arrays
  t('reject: array hole', evaluateCatalogGate({ assets: arr3 }).ok === false);
  class Sub extends Array {}
  t('reject: array subclass', evaluateCatalogGate({ assets: Sub.from(A) }).ok === false);
}
// symbol key / non-enumerable smuggled field rejected, not ignored
{
  const o = { id: 'x', status: 'normal', [Symbol('s')]: 1 };
  t('reject: symbol key', evaluateCatalogGate({ assets: [o] }).ok === false);
  const o2 = { id: 'x', status: 'normal' };
  Object.defineProperty(o2, 'verified', { value: true, enumerable: false });
  t('reject: non-enumerable field', evaluateCatalogGate({ assets: [o2] }).ok === false);
  const o3 = { id: 'x' };
  Object.defineProperty(o3, 'status', { value: 'normal', enumerable: false });
  t('reject: non-enumerable status', evaluateCatalogGate({ assets: [o3] }).ok === false);
}
// hostile Proxy contained
{
  const p = new Proxy({}, { getPrototypeOf() { throw new Error('trap-secret'); } });
  let rr, threw = false;
  try { rr = evaluateCatalogGate(p); } catch { threw = true; }
  t('proxy trap contained', !threw && rr.ok === false && !JSON.stringify(rr).includes('trap-secret'));
  const { proxy, revoke } = Proxy.revocable({ assets: A }, {}); revoke();
  t('revoked proxy contained', evaluateCatalogGate(proxy).ok === false);
}
// reason bound into decision + digest; whitespace canonicalized
{
  const d1 = evaluateCatalogGate({ assets: A, allowlist: [{ id: 'b-caution', reason: 'reason one', fallbackId: 'a-normal' }] });
  const d2 = evaluateCatalogGate({ assets: A, allowlist: [{ id: 'b-caution', reason: 'reason two', fallbackId: 'a-normal' }] });
  t('reason one/two digest differs', d1.ok && d2.ok && d1.digest !== d2.digest);
  t('reason in decision', d1.decisions.find(d => d.id === 'b-caution').reason === 'reason one');
  const d3 = evaluateCatalogGate({ assets: A, allowlist: [{ id: 'b-caution', reason: '  reason one  ', fallbackId: 'a-normal' }] });
  t('reason trim canonical digest', d3.digest === d1.digest);
  t('reject: control char reason', evaluateCatalogGate({ assets: A, allowlist: [{ id: 'b-caution', reason: 'bad\nreason', fallbackId: 'a-normal' }] }).ok === false);
  t('reject: allowlist undefined', evaluateCatalogGate({ assets: A, allowlist: undefined }).ok === false);
}
// frozen output
{
  const rr = evaluateCatalogGate({ assets: A });
  t('result/decisions/summary frozen', Object.isFrozen(rr) && Object.isFrozen(rr.decisions) && Object.isFrozen(rr.decisions[0]) && Object.isFrozen(rr.summary));
  t('version 1.1.0', rr.version === '1.1.0');
}

console.log(`QA ${pass}/${pass+fail}`);
process.exit(fail ? 1 : 0);
