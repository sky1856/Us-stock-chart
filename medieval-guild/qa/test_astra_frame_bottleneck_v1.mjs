import assert from 'node:assert/strict';
import {createFrameBottleneck,MODULE_ID,MODULE_VERSION,BLOCK_META} from '../src/dungeon/astra_frame_bottleneck_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const make=()=>createFrameBottleneck({capacity:5,minPairs:3,budgetMs:10,dominanceRatio:2,minCoverage:.8});
for(const [cpu,gpu,expected] of [[21,10,'cpu'],[10,21,'gpu'],[12,12,'mixed'],[10,10,'within-budget'],[11,0,'cpu'],[0,11,'gpu'],[0,0,'within-budget']]){
 const x=make();for(let frame=0;frame<5;frame++)eq(x.record({frame,cpuMs:cpu,gpuMs:gpu}),true);eq(x.snapshot().status,expected);
 eq(x.record({frame:4,cpuMs:0,gpuMs:0}),false);eq(x.snapshot().status,expected);
 eq(x.record({frame:7,cpuMs:cpu,gpuMs:gpu}),true);eq(x.snapshot().status,'unknown');eq(x.snapshot().count,1);
}
const x=make();for(let frame=0;frame<5;frame++)x.record({frame,cpuMs:20,gpuMs:1,disjoint:frame<2});
eq(x.snapshot().status,'unknown');eq(x.snapshot().pairs,3);
x.record({frame:5,cpuMs:20,gpuMs:1});eq(x.snapshot().status,'cpu');
x.reset();eq(x.snapshot().count,0);eq(x.snapshot().lastFrame,-1);
for(const v of [-1,NaN,Infinity,'1'])eq(x.record({frame:0,cpuMs:v,gpuMs:1}),false);
let seed=17;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let trial=0;trial<100;trial++){
 const d=make(),history=[];
 for(let frame=0;frame<100;frame++){
  const cpu=rnd()%31,gpu=rnd()%31,missing=rnd()%5===0;
  d.record({frame,cpuMs:cpu,gpuMs:missing?null:gpu});
  history.push(missing?'unknown':Math.max(cpu,gpu)<=10?'within-budget':cpu>10&&cpu>=2*gpu?'cpu':gpu>10&&gpu>=2*cpu?'gpu':'mixed');
  const recent=history.slice(-5),known=recent.filter(k=>k!=='unknown'),s=d.snapshot();
  const expected=known.length<3||known.length/recent.length<.8?'unknown':['cpu','gpu','within-budget'].find(k=>known.filter(v=>v===k).length>known.length/2)??'mixed';
  eq(s.status,expected);eq(s.count,recent.length);eq(s.pairs,known.length);
  for(const k of Object.keys(s.counts))eq(s.counts[k],recent.filter(v=>v===k).length);
 }
}
eq(MODULE_ID,'astra_frame_bottleneck_v1');eq(MODULE_VERSION,'1.0.2');eq(BLOCK_META.id,MODULE_ID);eq(BLOCK_META.version,MODULE_VERSION);eq(BLOCK_META.kind,'pure');eq(Object.isFrozen(BLOCK_META),true);eq(Object.isFrozen(BLOCK_META.deps),true);
const guard=make();guard.record({frame:0,cpuMs:20,gpuMs:1});const before=JSON.stringify(guard.snapshot());let reads=0;
for(const key of ['frame','cpuMs','gpuMs','disjoint']){
 const sample={frame:1,cpuMs:20,gpuMs:1,disjoint:false};Object.defineProperty(sample,key,{get(){reads++;throw Error('getter');}});
 eq(guard.record(sample),false);eq(JSON.stringify(guard.snapshot()),before);
}
for(const sample of [null,undefined,0,'x',{},Object.create({frame:1,cpuMs:20}),new Proxy({},{getOwnPropertyDescriptor(){throw Error('trap');}})]){
 eq(guard.record(sample),false);eq(JSON.stringify(guard.snapshot()),before);
}
eq(reads,0);eq(guard.record({frame:1,cpuMs:20,gpuMs:undefined}),true);
console.log('ASTRA frame bottleneck QA '+checks+' PASS');

// Independent sliding-window oracle, including wrap, gap, invalid and reset.
for(const capacity of [1,2,5,120,1000,10000]){
 const d=createFrameBottleneck({capacity,minPairs:1,budgetMs:10,dominanceRatio:2,minCoverage:.8});
 let history=[],last=-1;
 for(let i=0;i<capacity*2+100;i++){
  if(i===capacity+50){d.reset();history=[];last=-1;}
  const frame=last+1+(i===capacity+25?3:0);
  const cpu=rnd()%31,gpu=rnd()%31,disjoint=rnd()%7===0,missing=rnd()%11===0;
  if(i%19===0){eq(d.record({frame,cpuMs:-1,gpuMs:gpu}),false);}
  eq(d.record({frame,cpuMs:cpu,gpuMs:missing?null:gpu,disjoint}),true);
  if(last>=0&&frame!==last+1)history=[];
  last=frame;
  history.push(disjoint||missing?'unknown':Math.max(cpu,gpu)<=10?'within-budget':cpu>10&&cpu>=2*gpu?'cpu':gpu>10&&gpu>=2*cpu?'gpu':'mixed');
  if(history.length>capacity)history.shift();
  const s=d.snapshot(),counts={cpu:0,gpu:0,mixed:0,'within-budget':0,unknown:0};
  for(const k of history)counts[k]++;
  eq(s.count,history.length);eq(s.lastFrame,last);
  for(const k of Object.keys(counts))eq(s.counts[k],counts[k]);
  const pairs=history.length-counts.unknown;eq(s.pairs,pairs);eq(s.coverage,pairs/history.length);
  eq(s.status,pairs<1||pairs/history.length<.8?'unknown':['cpu','gpu','within-budget'].find(k=>counts[k]>pairs/2)??'mixed');
  s.counts.cpu=99999;eq(d.snapshot().counts.cpu,counts.cpu);
 }
}
console.log('ASTRA frame bottleneck rolling QA '+checks+' PASS');
