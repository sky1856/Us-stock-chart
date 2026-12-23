export const PINS=Object.freeze([
 ['frame_stats','eccbd6b202e18a42a3b1e2475530e881a134590e','8dfb081afd0c629c2926b247d9da1f69dc69d1d8','createDeviceFrameStats'],
 ['qa_policy','19cb95c210997a377ed5179e9d4836c5aee70985','1f8ec1b1eca74b0ef2f73490fc6a00aab284599b','createDeviceQaPolicy'],
 ['timing_align','c39a944ade9af396ce5ac0659ddc0799827762b1','886148b2df288f56251b675cd6a67d54a9ae94c9','createDeviceTimingAlign'],
 ['memory_evidence','ac4a2a72bcfa3a08c7787cb350d44e0f0681bf92','8c80eabfc6abaad831d34a6fa1e5927f597e2f7c','createDeviceMemoryEvidence'],
 ['recovery_evidence','f4d4d66012666b19436525bbe1d061d0695613bc','e1a8767f5d49b42179110d34c64eafe67106bc64','createDeviceRecoveryEvidence']
].map(([s,head,blob,name])=>Object.freeze({path:'medieval-guild/src/dungeon/astra_device_'+s+'_v1.mjs',head,blob,name})));
export function rehearse(frame,policy,align,memory,recovery){
 let checks=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error('expected '+b+' got '+a);checks++;};
 for(let mode=0;mode<16;mode++){
 const f=frame({capacity:120}),a=align({capacity:120}),m=memory({metric:'heap',context:'test'}),r=recovery({budgetMs:100});
 const tokens=[];for(let i=0;i<120;i++){eq(f.record(i,mode&1?40:16),true);tokens.push(a.register(i,5));eq(!!tokens[i],true);}
 for(let i=119;i>=0;i--)eq(a.resolve(tokens[i],8,!!(mode&2)),true);
 const rows=a.drainThrough(119);eq(rows.length,120);eq(a.resolve(tokens[0],8),false);
 for(let i=0;i<120;i++){eq(rows[i].frame,i);eq(rows[i].gpuMs,mode&2?null:8);}
 eq(m.record(0,'heap','test',100,mode&4?'suspect':'no-trend'),true);
 const t=r.begin('test',0);eq(r.finish(t,mode&8?200:50,mode&8?'timeout':'recovered'),true);
 const metrics=[{id:'fps',unit:'fps',value:f.snapshot().meanFps},{id:'gpu',unit:'ms',value:rows.every(x=>x.gpuMs!==null)?8:null},{id:'memorySuspect',unit:'count',value:m.snapshot().suspect},{id:'recoveryTimeout',unit:'count',value:r.snapshot().timedOut}];
 const p=policy({id:'synthetic-test',scenario:'demo',device:'mock',renderer:'mock',minDurationMs:1000,minSamples:100,minCoverage:1,metrics:metrics.map((x,i)=>({id:x.id,unit:x.unit,direction:i===0?'min':'max',limit:[30,16,0,0][i],required:true}))});
 const e={policyId:'synthetic-test',scenario:'demo',device:'mock',renderer:'mock',source:'synthetic',durationMs:f.snapshot().observedMs,samples:120,coverage:1,metrics};
 const result=p.evaluate(e);eq(result.status,mode&13?'fail':'incomplete');eq(result.attested,false);
 eq(p.evaluate({...e,source:'physical-device'}).status,mode&13?'fail':mode&2?'incomplete':'reported-pass');
 eq(p.evaluate({...e,renderer:'other'}).status,'invalid');
 }
 return checks;
}
