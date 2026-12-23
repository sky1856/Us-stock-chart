export const PINS=Object.freeze([
 ['astra_device_qa_scenario_runner_v1','e1e4951b087463ad45e75d46c91e419a8dd10f52','9892edf84caa183be9a1ed00c55ed88d15bf4969','createDeviceQaScenarioRunner'],
 ['astra_device_qa_render_evidence_v1','0eedaf25c494435d9a276762bab0b23983f379a4','915109f9a9b03cc837d9cfc2d904c7e4de5ea27b','createDeviceQaRenderEvidence']
].map(([file,head,blob,name])=>Object.freeze({path:'medieval-guild/src/dungeon/'+file+'.mjs',head,blob,name})));
export function rehearse(scenario,render){
 let n=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error(a+' != '+b);n++;};
 const plan=['enter','move','combat','loot','return','exit'].map(id=>({id,timeoutMs:100}));
 for(let i=0;i<1000;i++)for(const mode of ['success','fail','unknown','timeout','cancel']){
  const s=scenario(plan),r=render(),g=r.attach(0);let t=0,old=null;
  for(let j=0;j<plan.length;j++){
   const k=s.begin(t);eq(k.id,plan[j].id);
   if(old)eq(s.finish(old,t,'pass','stale'),false);
   const draw=r.begin(g,t);
   if(j===2&&mode!=='success'){
    r.interrupt(g,t+1);eq(r.finish(g,draw,t+2,true),false);
    if(mode==='cancel')eq(s.cancel(t+2),true);
    else if(mode==='timeout')eq(s.tick(t+100),true);
    else eq(s.finish(k,t+2,mode,mode==='unknown'?null:'synthetic-fault'),true);
    eq(s.finish(k,t+101,'pass','late'),false);eq(s.begin(t+101),null);
    eq(s.snapshot().state,mode==='cancel'?'cancelled':'blocked');eq(s.snapshot().records.length,3);
    eq(s.snapshot().records[2].outcome,mode==='cancel'?'cancelled':mode);
    eq(r.snapshot().status,'incomplete');break;
   }
   eq(r.finish(g,draw,t+1,true),true);eq(s.finish(k,t+1,'pass','synthetic-receipt'),true);
   old=k;t+=10;
  }
  if(mode==='success'){eq(s.snapshot().state,'completed');eq(s.snapshot().records.length,6);eq(s.begin(t),null);}
  eq(s.snapshot().attested,false);eq(r.snapshot().attested,false);
 }
 return n;
}
