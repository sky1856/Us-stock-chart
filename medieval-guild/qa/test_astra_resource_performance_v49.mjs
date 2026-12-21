// node medieval-guild/qa/test_astra_resource_performance_v49.mjs
import {createResourceCore,estimateTextureBytes} from '../src/dungeon/astra_resource_core_v49.js';
import {createAdaptiveQuality,createFixedStepPlanner} from '../src/dungeon/astra_performance_core_v49.js';
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
const throws=f=>{try{f();return false;}catch{return true;}};
const near=(a,b)=>Math.abs(a-b)<1e-9;
check('rgba mip chain',estimateTextureBytes({width:512,height:512,levels:10})===1398100);
check('block rounded',estimateTextureBytes({width:5,height:5,blockWidth:4,blockHeight:4,bytesPerBlock:16})===64);
check('cube layers',estimateTextureBytes({width:4,height:4,layers:6})===384);
check('mip invalid',throws(()=>estimateTextureBytes({width:1,height:1,levels:2})));
check('overflow',throws(()=>estimateTextureBytes({width:1e9,height:1e9})));
const spec=(id,g,c,dispose=()=>{})=>({id,resource:{id},gpuBytes:g,cpuBytes:c,dispose});
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:80}),events=[];
 const a=r.admit(spec('a',60,40,()=>events.push('a'))),b=r.acquire('a');
 check('two leases',r.inspect().entries[0].refs===2);
 check('held not evictable',!r.evict('a'));
 check('held budget reject',r.admit(spec('b',60,20)).reason==='budget-held');
 check('release idempotent',a.lease.release()&&!a.lease.release());
 check('released getter blocks',throws(()=>a.lease.resource));
 check('one still holds',!r.evict('a'));
 b.release();const d=r.admit(spec('b',60,20));check('LRU eviction',d.ok&&events.join()==='a'&&r.inspect().gpuBytes===60);
 check('resize fail atomic',!r.resize('b',101,20)&&r.inspect().gpuBytes===60);
 check('resize success',r.resize('b',50,30)&&r.inspect().gpuBytes===50&&r.inspect().cpuBytes===30);
 check('close waits for lease',!r.close().complete&&r.acquire('b')===null);
 d.lease.release();check('close finishes',r.close().complete&&r.inspect().gpuBytes===0);
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100});let calls=0;
 const a=spec('a',80,10,()=>{calls++;if(calls===1)throw Error('driver');});
 const h=r.admit(a).lease;h.release();
 check('failed disposal charged',r.admit(spec('b',80,10)).reason==='disposal-failed'&&r.inspect().gpuBytes===80);
 check('failed resource cannot acquire',r.acquire('a')===null);
 check('retry',r.retryFailed('a')&&r.inspect().gpuBytes===0&&calls===2);
 check('retired object no reuse',r.admit({...a,id:'new'}).reason==='duplicate-or-retired');
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100}),events=[];
 const a=r.admit({...spec('a',30,30,()=>events.push('a')),pinned:true}).lease;a.release();
 const b=r.admit(spec('b',30,30,()=>events.push('b'))).lease;b.release();
 check('preflight no unnecessary eviction',r.admit(spec('c',80,80)).reason==='budget-held'&&events.length===0);
 check('pinned protected',!r.evict('a'));
 r.setPinned('a',false);const c=r.admit(spec('c',80,80));check('both idle evicted',c.ok&&events.join()==='a,b');
 c.lease.release();r.close();
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:40});
 const a=r.admit(spec('a',10,30)).lease;
 check('cpu budget independent',r.admit(spec('b',10,20)).reason==='budget-held');
 a.release();check('CPU eviction',r.admit(spec('b',10,20)).ok);
}
{
 const r=createResourceCore({gpuBudget:100});let blocked=false;
 const a=r.admit(spec('a',10,0,()=>{blocked=throws(()=>r.admit(spec('x',1,0)));})).lease;a.release();r.evict('a');check('reentrant disposal blocked',blocked&&r.inspect().entries.length===0);
}

{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100}),events=[];
 const add=(id,g,c)=>r.admit(spec(id,g,c,()=>events.push(id))).lease.release();
 add('gpu-only',60,0);add('cpu-only',0,70);
 const a=r.admit(spec('new',0,60));
 check('DOT CPU deficit preserves older GPU texture',a.ok&&events.join()==='cpu-only'&&r.inspect().gpuBytes===60);
 check('GPU resource remains available',r.inspect().entries.some(e=>e.id==='gpu-only'));
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100}),events=[];
 const add=(id,g,c)=>r.admit(spec(id,g,c,()=>events.push(id))).lease.release();
 add('cpu-only',0,60);add('gpu-only',70,0);
 const a=r.admit(spec('new',60,0));
 check('GPU deficit preserves CPU resource',a.ok&&events.join()==='gpu-only'&&r.inspect().cpuBytes===60);
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100}),events=[];
 const add=(id,g,c)=>r.admit(spec(id,g,c,()=>events.push(id))).lease.release();
 add('gpu-a',50,0);add('gpu-b',30,0);add('cpu-a',0,80);
 const a=r.admit(spec('new',40,40));
 check('two deficits recomputed after each disposal',a.ok&&events.join()==='gpu-a,cpu-a'&&r.inspect().entries.some(e=>e.id==='gpu-b'));
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100}),events=[];
 r.admit(spec('gpu',70,0,()=>events.push('gpu'))).lease.release();
 r.admit(spec('cpu-fail',0,40,()=>{events.push('cpu-fail');throw Error('failure');})).lease.release();
 r.admit(spec('cpu-ok',0,50,()=>events.push('cpu-ok'))).lease.release();
 const a=r.admit(spec('new',0,50));
 check('failed contributing candidate skipped without unrelated eviction',a.ok&&events.join()==='cpu-fail,cpu-ok'&&r.inspect().gpuBytes===70&&r.inspect().failures===1);
 check('failed bytes retained',r.inspect().cpuBytes===90);
}
{
 const r=createResourceCore({gpuBudget:100,cpuBudget:100}),events=[];
 r.admit(spec('zero',0,0,()=>events.push('zero'))).lease.release();
 r.admit(spec('cpu',0,90,()=>events.push('cpu'))).lease.release();
 check('zero-byte objects preserved under pressure',r.admit(spec('new',0,20)).ok&&events.join()==='cpu');
}

let seed=20261222;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
{
 const r=createResourceCore({gpuBudget:1024,cpuBudget:768}),leases=[],disposed=new Set();let id=0;
 for(let i=0;i<1500;i++){
  if(rnd()<.6){const key='r'+(++id),x=r.admit(spec(key,1+Math.floor(rnd()*128),1+Math.floor(rnd()*96),()=>{if(disposed.has(key))throw Error('duplicate dispose');disposed.add(key);}));
   if(x.ok)leases.push(x.lease);
  }else if(leases.length){const j=Math.floor(rnd()*leases.length);leases.splice(j,1)[0].release();}
  const s=r.inspect();check('budget invariant '+i,s.gpuBytes<=1024&&s.cpuBytes<=768&&s.gpuBytes===s.entries.reduce((a,e)=>a+e.gpuBytes,0)&&s.cpuBytes===s.entries.reduce((a,e)=>a+e.cpuBytes,0)&&s.entries.every(e=>e.refs>=0&&!disposed.has(e.id)));
 }
 for(const h of leases)h.release();check('stress drains',r.close().complete);
}
{
 const a=createAdaptiveQuality({window:8,downWindows:2,upWindows:2,cooldownFrames:0});
 for(let i=0;i<15;i++)check('no early shift '+i,a.sample(22)===null);
 check('downshift',a.sample(22)?.level===1);
 for(let i=0;i<15;i++)a.sample(10);
 check('upshift',a.sample(10)?.level===0);
 check('invalid sample',throws(()=>a.sample(NaN)));
 for(let i=0;i<2;i++)check('severe debounce',a.sample(55)===null);
 check('severe downshift',a.sample(55)?.reason==='severe');
 a.resetHistory();check('reset samples',a.inspect().samples===0);
}
{
 const a=createAdaptiveQuality({window:8,initialLevel:2,cooldownFrames:100,upWindows:1});
 a.resetHistory();for(let i=0;i<8;i++)a.sample(10,9);
 check('cooldown prevents rebound',a.inspect().level===2&&a.inspect().gpuP95===9);
 for(let i=0;i<3;i++)a.sample(55);check('emergency bypass',a.inspect().level===3);
}
{
 const p=createFixedStepPlanner();let total=0;
 for(let i=0;i<120;i++)total+=p.advance(1/120).steps;
 check('fixed step 120hz render',total===60);
 const r=p.advance(1);check('spiral cap',r.steps===5&&near(r.droppedSeconds,1-5/60));
 check('alpha valid',r.alpha>=0&&r.alpha<1);p.reset();check('reset fixed step',p.inspect().totalSteps===0);
}
{
 const p=createFixedStepPlanner({hz:60,maxSteps:5,maxFrameSeconds:.25});let input=0,steps=0,dropped=0;
 for(let i=0;i<1500;i++){
  const dt=rnd()*.4,r=p.advance(dt);input+=dt;steps+=r.steps;dropped+=r.droppedSeconds;
  check('time conservation '+i,r.steps<=5&&r.alpha>=0&&r.alpha<=1&&Math.abs(input-steps/60-dropped-p.inspect().remainder)<1e-8);
 }
}
console.log('ASTRA resource/performance QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
