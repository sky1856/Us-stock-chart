import assert from 'node:assert/strict';
import {createDeviceFrameStats} from '../src/dungeon/astra_device_frame_stats_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
let seed=15;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let trial=0;trial<100;trial++){
 const capacity=1+rnd()%150,m=createDeviceFrameStats({capacity,budgetMs:20});let history=[],frame=0;
 for(let i=0;i<200;i++){
  const gap=rnd()%17===0;frame+=gap?2:1;if(gap)history=[];
  const ms=1+rnd()%100;history.push(ms);history=history.slice(-capacity);
  eq(m.record(frame,ms),true);const a=[...history].sort((x,y)=>x-y),n=a.length,sum=a.reduce((s,x)=>s+x,0),tail=Math.ceil(n/100),slow=a.slice(-tail).reduce((s,x)=>s+x,0);
  const s=m.snapshot();eq(s.count,n);eq(s.meanFps,1000*n/sum);eq(s.low1Fps,1000*tail/slow);eq(s.p95Ms,a[Math.ceil(n*.95)-1]);eq(s.p99Ms,a[Math.ceil(n*.99)-1]);eq(s.maxMs,a[n-1]);eq(s.overBudget,a.filter(x=>x>20).length);eq(s.observedMs,sum);eq(s.lastFrame,frame);
 }
}
const m=createDeviceFrameStats();eq(m.snapshot().meanFps,null);eq(m.record(1,0),false);eq(m.record(1,Infinity),false);eq(m.record(1,16),true);eq(m.record(1,20),false);eq(m.snapshot().count,1);m.reset();eq(m.snapshot().count,0);
console.log('ASTRA device frame stats QA '+checks+' PASS');
