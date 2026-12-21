import {createFrameWorkScheduler} from '../src/dungeon/astra_frame_work_scheduler_v49.js';
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
const throws=f=>{try{f();return false;}catch{return true;}};
const state=(s,id)=>s.inspect().jobs.find(x=>x.id===id)?.state;
{
 let time=0,events=[];const s=createFrameWorkScheduler({now:()=>time,maxSliceMs:2,maxSlices:4});
 const add=(id,deps=[],priority=0)=>s.submit({id,deps,priority,estimateMs:1,run(){events.push(id);time+=1;return {done:true};}});
 check('missing dependency',add('bad',['missing']).reason==='missing-dependency');
 check('add parent',add('parent').ok);check('add child',add('child',['parent'],100).ok);
 check('add independent',add('other',[],10).ok);
 check('duplicate',add('parent').reason==='duplicate');
 check('zero budget',s.runFrame({budgetMs:0}).ran===0);
 check('priority and budget',s.runFrame({budgetMs:1}).ran===1&&events.join()==='other');
 check('parent before child',s.runFrame({budgetMs:4}).ran===1&&events.join()==='other,parent');
 check('child next frame',s.runFrame({budgetMs:4}).ran===1&&state(s,'child')==='done');
 check('dependent prevents forget',!s.forget('parent'));check('leaf then parent forget',s.forget('child')&&s.forget('parent'));
}
{
 let t=0,events=[];const s=createFrameWorkScheduler({now:()=>t,maxSliceMs:2});
 s.submit({id:'long',estimateMs:2,priority:100,run(){events.push('long');t+=8;return {done:true};}});
 s.submit({id:'short',estimateMs:.5,run(){events.push('short');t+=.5;return {done:true};}});
 const a=s.runFrame({budgetMs:1});check('skip non-fitting job',a.ran===1&&events.join()==='short');
 const b=s.runFrame({budgetMs:2});check('overrun visible',b.ran===1&&b.overrunMs===6&&b.maxSliceOverruns===1);
}
{
 let t=0;const s=createFrameWorkScheduler({now:()=>t,maxSliceMs:1,agingFrames:1,maxSlices:1});
 s.submit({id:'high',priority:2,estimateMs:.1,run(){t+=.1;return {done:false,nextEstimateMs:.1};}});
 s.submit({id:'low',priority:-2,estimateMs:.1,run(){t+=.1;return {done:true};}});
 for(let i=0;i<8;i++)s.runFrame({budgetMs:1});
 check('aging prevents starvation',state(s,'low')==='done');
}
{
 let t=0;const s=createFrameWorkScheduler({now:()=>t,maxSliceMs:1});
 const add=(id,deps,run)=>s.submit({id,deps,estimateMs:.1,run});
 add('bad',[],()=>{throw Error('failure');});add('child',['bad'],()=>({done:true}));add('grand',['child'],()=>({done:true}));add('good',[],()=>({done:true}));
 s.runFrame({budgetMs:1});check('failure isolation',state(s,'bad')==='failed'&&state(s,'child')==='blocked'&&state(s,'grand')==='blocked'&&state(s,'good')==='done');
 add('cancel',[],()=>({done:true}));add('cancel-child',['cancel'],()=>({done:true}));check('cancel propagates',s.cancel('cancel')&&state(s,'cancel-child')==='blocked');
 add('invalid',[],()=>({done:false,nextEstimateMs:99}));add('reentrant',[],()=>{s.cancel('invalid');return {done:true};});
 s.runFrame({budgetMs:1});check('invalid continuation fails',state(s,'invalid')==='failed');check('reentry rejected',state(s,'reentrant')==='failed');
 check('close terminal',s.close().closed&&s.submit({id:'x',run:()=>({done:true})}).reason==='closed'&&s.runFrame({budgetMs:1}).ran===0);
}
{
 let t=0;const s=createFrameWorkScheduler({now:()=>t,maxSliceMs:1,maxJobs:1});s.submit({id:'a',estimateMs:.1,run(){t=-1;return {done:false};}});
 check('capacity',s.submit({id:'b',run:()=>({done:true})}).reason==='capacity');
 const r=s.runFrame({budgetMs:1});check('clock failure quarantines',r.ran===1&&r.clockError&&r.elapsedMs===null&&state(s,'a')==='failed');
}
{
 let t=0,seed=98765,order=0;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const s=createFrameWorkScheduler({now:()=>t,maxSliceMs:1,maxJobs:64,maxSlices:8});
 for(let i=0;i<1800;i++){
  if(rnd()<.8){let left=1+Math.floor(rnd()*5),ms=.05+rnd()*.45;const id='j'+(++order);
   s.submit({id,priority:Math.floor(rnd()*9)-4,estimateMs:ms,run(){t+=ms;return {done:--left===0,nextEstimateMs:ms};}});
  }
  const budget=.2+rnd()*3,r=s.runFrame({budgetMs:budget}),snapshot=s.inspect();
  check('bounded slice count '+i,r.ran<=8);
  check('synthetic budget '+i,r.elapsedMs<=budget+1e-8&&!r.clockError);
  check('capacity and accounting '+i,snapshot.jobs.length<=64&&snapshot.jobs.every(x=>x.slices>=0&&x.totalMs>=0&&Number.isFinite(x.totalMs)));
  for(const j of snapshot.jobs)if(j.state==='done')s.forget(j.id);
 }
 check('invalid budget',throws(()=>s.runFrame({budgetMs:NaN})));
}
console.log('ASTRA frame scheduler QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
