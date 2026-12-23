import assert from 'node:assert/strict';
import {createDeviceRecoveryEvidence} from '../src/dungeon/astra_device_recovery_evidence_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let trial=0;trial<100;trial++){
 const m=createDeviceRecoveryEvidence({capacity:2,budgetMs:10});let t=0,completed=0,interrupted=0,timedOut=0,overBudget=0,maxMs=null,old=null;
 for(let i=0;i<200;i++){
  const token=m.begin('same',t);eq(!!token,true);eq(m.begin('same',t),null);eq(m.finish(old,t,'recovered'),false);eq(m.finish({id:'same'},t,'recovered'),false);
  const elapsed=i%21;const end=t+elapsed;
  if(i%4===0){eq(m.interrupt(end),true);interrupted++;}
  else if(i%4===1&&elapsed>=10){eq(m.finish(token,end,'timeout'),true);timedOut++;}
  else{eq(m.finish(token,t,'timeout'),false);eq(m.finish(token,end,'recovered'),true);completed++;if(elapsed>10)overBudget++;maxMs=maxMs===null?elapsed:Math.max(maxMs,elapsed);}
  eq(m.finish(token,end,'recovered'),false);const s=m.snapshot();eq(s.completed,completed);eq(s.interrupted,interrupted);eq(s.timedOut,timedOut);eq(s.overBudget,overBudget);eq(s.maxMs,maxMs);eq(s.active,0);eq(s.status,timedOut||overBudget?'failure-observed':interrupted||!completed?'incomplete':'recovery-observed');old=token;t=end+1;
 }
}
console.log('ASTRA device recovery evidence QA '+checks+' PASS');
