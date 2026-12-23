import assert from 'node:assert/strict';
import {createDeviceTimingAlign} from '../src/dungeon/astra_device_timing_align_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let trial=0;trial<100;trial++){
 const m=createDeviceTimingAlign({capacity:64}),tokens=[];
 for(let i=0;i<64;i++)tokens.push(m.register(i,i+1));
 eq(m.register(64,1),null);
 for(let i=63;i>=0;i--)if(i%3!==0){eq(m.resolve(tokens[i],i+2,i%3===1),true);eq(m.resolve(tokens[i],99),false);}
 for(let start=0;start<64;start+=8){
  const out=m.drainThrough(start+7);eq(out.length,8);
  for(let j=0;j<8;j++){const i=start+j,p=out[j];eq(p.frame,i);eq(p.cpuMs,i+1);eq(p.gpuMs,i%3===2?i+2:null);eq(p.disjoint,i%3===1);eq(m.resolve(tokens[i],10),false);}
 }
 eq(m.pendingCount(),0);m.reset();const t=m.register(0,1);eq(m.resolve(tokens[0],1),false);eq(m.resolve(t,0),true);eq(m.drainThrough(0)[0].gpuMs,0);
}
console.log('ASTRA device timing alignment QA '+checks+' PASS');
