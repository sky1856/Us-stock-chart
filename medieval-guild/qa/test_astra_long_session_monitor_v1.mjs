import assert from 'node:assert/strict';
import {createLongSessionMonitor} from '../src/dungeon/astra_long_session_monitor_v1.mjs';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++};
const throws=f=>{assert.throws(f);checks++};
for(const opt of [{targetMs:0},{targetMs:1.5},{maxIntervalMs:-1},{maxIntervalMs:Infinity}])throws(()=>createLongSessionMonitor(opt));
const create=()=>createLongSessionMonitor({targetMs:30,maxIntervalMs:10});
const m=create();eq(m.snapshot().coverage,0);eq(m.snapshot().evidenceComplete,false);
m.record(100,110,'within');m.record(110,120,'over',2);
const a=m.record(120,130,'within');eq(a.evidenceComplete,true);eq(a.overBudgetMs,10);eq(a.faultCount,2);eq(a.durationMet,true);eq(a.coverage,1);
const g=create();g.record(0,10,'within');g.record(20,30,'within');const b=g.record(30,40,'within');eq(b.gapMs,10);eq(b.observedMs,30);eq(b.spanMs,40);eq(b.coverage,.75);eq(b.evidenceComplete,false);
const u=create();u.record(0,10,'unknown');u.record(10,20,'within');eq(u.record(20,30,'within').evidenceComplete,false);eq(u.snapshot().unknownBudgetMs,10);
const x=create();x.record(0,10,'within');
for(const args of [[0,10,'within'],[9,19,'within'],[10,21,'within'],[10,10,'within'],[10,20,'good'],[10,20,'within',-1],[10,20,'within',NaN],[NaN,20,'within'],[10,Infinity,'within']]){
 eq(x.record(...args).ok,false);eq(x.snapshot().observedMs,10);eq(x.snapshot().lastEndMs,10);
}
x.record(10,20,'within');eq(x.record(20,30,'within').evidenceComplete,false);eq(x.snapshot().invalidCount,9);
const max=Number.MAX_SAFE_INTEGER;const y=create();eq(y.record(max-10,max,'within',max).ok,true);
const z=create();z.record(0,10,'within',max);eq(z.record(10,20,'within',1).ok,false);eq(z.snapshot().faultCount,max);eq(z.snapshot().lastEndMs,10);
for(let seed=0;seed<100;seed++){
 const d=create();let t=0,obs=0,gap=0,over=0,unknown=0,faults=0;
 for(let j=0;j<100;j++){
  const skip=(seed+j)%7===0?3:0;const dur=1+(seed+j)%10;
  const budget=['within','over','unknown'][(seed+j)%3],f=(seed+j)%4;
  const r=d.record(t+skip,t+skip+dur,budget,f);if(j)gap+=skip;obs+=dur;t+=skip+dur;faults+=f;
  if(budget==='over')over+=dur;if(budget==='unknown')unknown+=dur;
  eq(r.ok,true);eq(r.observedMs,obs);eq(r.gapMs,gap);eq(r.spanMs,obs+gap);
  eq(r.overBudgetMs,over);eq(r.unknownBudgetMs,unknown);eq(r.faultCount,faults);
 }
}
console.log('ASTRA long session checks: '+checks);
