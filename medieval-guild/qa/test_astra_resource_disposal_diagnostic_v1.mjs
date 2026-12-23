import {createResourceCore} from '../src/dungeon/astra_resource_core_v49.js';
let checks=0;
function check(name,ok){if(!ok)throw Error(name);checks++;}
const add=(r,id,dispose,g=10,c=1)=>{const x=r.admit({id,resource:{id},gpuBytes:g,cpuBytes:c,dispose});if(!x.ok)throw Error('admit '+id);x.lease.release();};
const badGetter=()=>({get message(){throw Error('bad message');}});
const badString=()=>({message:{toString(){throw Error('bad conversion');}}});
for(const bad of [badGetter,badString,()=>Object.create(null)]){
 const r=createResourceCore({gpuBudget:100,cpuBudget:100});
 let cleaned=0,attempts=0;
 add(r,'bad',()=>{if(++attempts===1)throw bad();});
 add(r,'good',()=>cleaned++);
 const out=r.close();
 check('close returns incomplete',!out.complete);
 check('healthy peer cleaned',cleaned===1);
 check('failed resource retained',out.entries.length===1&&out.entries[0].id==='bad'&&out.entries[0].state==='failed');
 check('diagnostic fallback',out.entries[0].error==='unprintable disposal error');
 check('charges retained',out.gpuBytes===10&&out.cpuBytes===1);
 check('failure counted',out.failures===1&&out.evictions===1);
 check('failed retry succeeds',r.retryFailed('bad'));
 check('close completes',r.close().complete&&r.inspect().gpuBytes===0&&r.inspect().cpuBytes===0);
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100});let cleaned=0;
 add(r,'bad',()=>{throw badGetter();},30,30);
 add(r,'good',()=>cleaned++,50,50);
 const x=r.admit({id:'new',resource:{},gpuBytes:60,cpuBytes:60,dispose(){}});
 check('admission continues past diagnostic failure',x.ok&&cleaned===1);
 check('remaining charges accurate',r.inspect().gpuBytes===90&&r.inspect().cpuBytes===90);
 check('failed resource inaccessible',r.acquire('bad')===null);
 x.lease.release();
 check('healthy new resource cleaned',!r.close().complete&&r.inspect().gpuBytes===30);
}
{
 const r=createResourceCore({gpuBudget:100});let blocked=false;
 add(r,'bad',()=>{throw {get message(){try{r.close();}catch{blocked=true;}throw Error('bad');}};});
 check('reentry contained',!r.evict('bad')&&blocked);
 check('guard released',r.inspect().failures===1);
 add(r,'healthy',()=>{});
 check('healthy operations remain available',r.evict('healthy'));
}
for(const [value,expected] of [[Error('normal'),'normal'],[null,'null'],[undefined,'undefined'],[Symbol('x'),'Symbol(x)'],[Error('x'.repeat(500)),'x'.repeat(240)]]){
 const r=createResourceCore({gpuBudget:100});
 add(r,'bad',()=>{throw value;});
 check('ordinary diagnostic preserved',!r.evict('bad')&&r.inspect().entries[0].error===expected);
}
console.log('ASTRA resource disposal diagnostic QA '+checks+' PASS');
