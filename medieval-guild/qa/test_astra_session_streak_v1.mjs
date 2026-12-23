import assert from 'node:assert/strict';
import {createLongSessionMonitor} from '../src/dungeon/astra_long_session_monitor_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
let seed=77;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let trial=0;trial<100;trial++){
 const a=createLongSessionMonitor({trackStreaks:true}),b=createLongSessionMonitor(),history=[];let t=0;
 for(let i=0;i<200;i++){
  const gap=rnd()%5===0?1:0,duration=1+rnd()%100,budget=['over','within','unknown'][rnd()%3],invalid=rnd()%11===0;
  const start=t+gap,end=start+duration;
  const args=invalid?[start,start,budget]:[start,end,budget];
  const x=a.record(...args),y=b.record(...args);const {streaks,...legacy}=x;eq(JSON.stringify(legacy),JSON.stringify(y));
  history.push(invalid?null:{start,end,budget});if(!invalid)t=end;
  let kind=null,ms=0,over=0,within=0,last=null;
  for(const row of history){
   if(!row||row.budget==='unknown'){kind=null;ms=0;if(row)last=row.end;continue;}
   ms=kind===row.budget&&last===row.start?ms+row.end-row.start:row.end-row.start;kind=row.budget;last=row.end;
   if(kind==='over')over=Math.max(over,ms);else within=Math.max(within,ms);
  }
  eq(streaks.kind,kind);eq(streaks.durationMs,ms);eq(streaks.longestOverMs,over);eq(streaks.longestWithinMs,within);
 }
}
console.log('ASTRA session streak QA '+checks+' PASS');
