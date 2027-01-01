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

console.log(`QA ${pass}/${pass+fail}`);
process.exit(fail ? 1 : 0);
