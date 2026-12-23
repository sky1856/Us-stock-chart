import assert from 'node:assert/strict';
import {createRecoveryLatency} from '../src/dungeon/astra_recovery_latency_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
let seed=9;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let trial=0;trial<100;trial++){
 const m=createRecoveryLatency({capacity:4});let t=0,epoch=0,last=-1,completed=0,interrupted=0,maxMs=0,lastMs=null;const active=new Map();
 for(let i=0;i<200;i++){
  t+=rnd()%5;const id='i'+rnd()%8,op=rnd()%3,e=epoch+(rnd()%7===0?1:0);let ok=false;
  if(op===0){ok=e===epoch&&!active.has(id)&&active.size<4;if(ok)active.set(id,t);eq(m.begin(id,t,e),ok);}
  if(op===1){ok=e===epoch&&active.has(id);if(ok){lastMs=t-active.get(id);maxMs=Math.max(maxMs,lastMs);active.delete(id);completed++;}eq(m.end(id,t,e),ok);}
  if(op===2){ok=e===epoch;if(ok){interrupted+=active.size;active.clear();epoch++;}eq(m.interrupt(t,e),ok);}
  if(ok)last=t;
  eq(JSON.stringify(m.snapshot()),JSON.stringify({epoch,lastTimeMs:last,active:active.size,completed,interrupted,maxMs,lastMs}));
 }
}
const m=createRecoveryLatency({capacity:1});eq(m.begin('a',0,0),true);eq(m.begin('b',1,0),false);eq(m.end('a',-1,0),false);eq(m.interrupt(2,0),true);eq(m.end('a',3,0),false);eq(m.snapshot().completed,0);eq(m.snapshot().interrupted,1);eq(m.begin('a',3,1),true);eq(m.end('a',3,1),true);eq(m.snapshot().lastMs,0);
console.log('ASTRA recovery latency QA '+checks+' PASS');
