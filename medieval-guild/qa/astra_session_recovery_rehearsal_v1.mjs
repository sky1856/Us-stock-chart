export const PINS=Object.freeze([
 {path:'medieval-guild/src/dungeon/astra_long_session_monitor_v1.mjs',head:'c012e247ad3ca82d6c2197c69db87119206ac003',blob:'e156616c47278243c1bcb528ab8e436eb531de4c',name:'createLongSessionMonitor'},
 {path:'medieval-guild/src/dungeon/astra_recovery_latency_v1.mjs',head:'573c22a915b7858b10ed498eb59c1e0447c9e7bc',blob:'ee9307073ae4dd905e0c02b84a28e49b2367bebc',name:'createRecoveryLatency'},
 {path:'medieval-guild/src/dungeon/astra_device_recovery_evidence_v1.mjs',head:'f4d4d66012666b19436525bbe1d061d0695613bc',blob:'e1a8767f5d49b42179110d34c64eafe67106bc64',name:'createDeviceRecoveryEvidence'}
].map(Object.freeze));
export function rehearse(createLongSessionMonitor,createRecoveryLatency,createDeviceRecoveryEvidence){
 let checks=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error('expected '+b+' got '+a);checks++;};
 for(let trial=0;trial<100;trial++){
  const s=createLongSessionMonitor({targetMs:3600000,maxIntervalMs:10000,trackStreaks:true}),r=createRecoveryLatency(),e=createDeviceRecoveryEvidence({budgetMs:5000});
  let t=0,epoch=0,completed=0,interrupted=0,timeout=0,over=0,gap=0,unknown=0,faults=0,old=null;
  for(let i=0;i<360;i++){
   const id='incident-'+i,mode=i%6;
   if(mode===0||mode===1||mode===2){faults++;eq(r.begin(id,t,epoch),true);const token=e.begin('reused',t);eq(!!token,true);eq(e.finish(old,t,'recovered'),false);
    if(mode===0){eq(r.end(id,t+2000,epoch),true);eq(e.finish(token,t+2000,'recovered'),true);completed++;}
    else{eq(r.interrupt(t+6000,epoch),true);epoch++;interrupted++;if(mode===1){eq(e.finish(token,t+6000,'timeout'),true);timeout++;}else{eq(e.interrupt(t+6000),true);}}
    old=token;
   }
   const budget=mode===2?'unknown':mode===1?'over':'within';
   eq(s.record(t,t+10000,budget,mode<3?1:0).ok,true);
   if(mode===1)over+=10000;if(mode===2)unknown+=10000;
   t+=10000;if(mode===2){t+=1000;gap+=1000;}
  }
  const a=s.snapshot(),b=r.snapshot(),c=e.snapshot();
  eq(a.observedMs,3600000);eq(a.durationMet,true);eq(a.evidenceComplete,false);eq(a.gapMs,gap);eq(a.unknownBudgetMs,unknown);eq(a.overBudgetMs,over);eq(a.faultCount,faults);eq(a.streaks.longestOverMs,10000);
  eq(b.completed,completed);eq(b.interrupted,interrupted);eq(b.active,0);eq(c.completed,completed);eq(c.timedOut,timeout);eq(c.interrupted,interrupted-timeout);eq(c.active,0);eq(c.status,'failure-observed');eq(c.maxMs,2000);
 }
 return checks;
}
