// Actual Resource Core API regression: mutable admission descriptor during LRU eviction.
import {createResourceCore} from '../src/dungeon/astra_resource_core_v49.js';
function run(){
let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
const core=createResourceCore({gpuBudget:10,cpuBudget:10});let originalDisposed=0,replacementDisposed=0;
const target={};const existing={};const spec={id:'new',resource:target,dispose(){originalDisposed++},gpuBytes:6,cpuBytes:6,pinned:false};
const keep=core.admit({id:'keep',resource:existing,dispose(){},gpuBytes:4,cpuBytes:4});
const idle=core.admit({id:'idle',resource:{},gpuBytes:6,cpuBytes:6,dispose(){spec.id='keep';spec.resource=existing;spec.dispose=()=>replacementDisposed++;spec.pinned=true;spec.gpuBytes=0;spec.cpuBytes=0;}});
idle.lease.release();
const r=core.admit(spec);
check('admit original id',r.ok&&r.lease.id==='new');check('admit original object',r.lease.resource===target);check('existing lease intact',keep.lease.resource===existing);
let snap=core.inspect();check('accounting exact',snap.entries.length===2&&snap.gpuBytes===10&&snap.cpuBytes===10&&snap.entries.reduce((x,e)=>x+e.gpuBytes,0)===10);
check('pinned snapshot',snap.entries.find(e=>e.id==='new').pinned===false);
check('duplicate object guard',!core.admit({id:'alias',resource:target,dispose(){},gpuBytes:0,cpuBytes:0}).ok);
r.lease.release();check('original disposer',core.evict('new')&&originalDisposed===1&&replacementDisposed===0);
keep.lease.release();check('close consistent',core.close().complete&&core.inspect().gpuBytes===0);
const c2=createResourceCore({gpuBudget:10});let reads=0;const obj={};const access={get id(){reads++;return reads===1?'stable':'changed'},resource:obj,dispose(){},gpuBytes:1,cpuBytes:0};const l=c2.admit(access);
check('read identity once',reads===1&&l.lease.id==='stable');
let caught=false;const c3=createResourceCore({gpuBudget:10});const res=c3.admit({get id(){try{c3.close()}catch{caught=true}return 'x'},resource:{},dispose(){},gpuBytes:1,cpuBytes:0});
check('guard during normalization',caught&&res.ok&&!c3.inspect().closing);
try{c3.admit({get id(){throw Error('getter')},resource:{},dispose(){},gpuBytes:1,cpuBytes:0})}catch{}
check('guard cleared after throw',c3.admit({id:'y',resource:{},dispose(){},gpuBytes:1,cpuBytes:0}).ok);
return n;

}
console.log('ASTRA resource admission snapshot: '+run()+' PASS');
