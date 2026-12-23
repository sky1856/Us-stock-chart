// Pinned integration rehearsal; inject exact verified source exports.
export const PINS=Object.freeze([
 Object.freeze({path:'medieval-guild/src/dungeon/astra_frame_bottleneck_v1.mjs',head:'66d23d8a0c778e9ac56a507c9c50dbfeb3f1cbde',blob:'b92c061db7ad72edebdbedc68b23f4acd00b064c',name:'createFrameBottleneck'}),
 Object.freeze({path:'medieval-guild/src/dungeon/astra_bottleneck_action_routing_v1.mjs',head:'438706073b527d2629e7dbcacd284c3bc3973df2',blob:'13f9cdf94f046ba01ae4528719b654c7f5e54f7a',name:'routeBottleneckAction'})
]);
export function rehearse(createFrameBottleneck,routeBottleneckAction){
 let checks=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error('expected '+b+' got '+a);checks++;};
 for(let trial=0;trial<100;trial++){
  const m=createFrameBottleneck({capacity:8,minPairs:4,budgetMs:16,minCoverage:.75});let epoch=0,frame=0;
  const actions=[{id:'cpu',domain:'cpu',optional:true,enabled:true,priority:1,lastAppliedFrame:null},{id:'gpu',domain:'gpu',optional:true,enabled:true,priority:2,lastAppliedFrame:null},{id:'essential',domain:'gpu',optional:false,enabled:true,priority:999,lastAppliedFrame:null}];
  const route=(d,pressure=true,age=0)=>routeBottleneckAction({frame:frame+age,epoch,diagnosis:d,overBudget:pressure,actions,maxAge:2,cooldown:4});
  for(const [cpuMs,gpuMs,expected] of [[30,5,'cpu'],[5,30,'gpu'],[30,30,'gpu'],[5,5,null],[30,null,null]]){
   m.reset();epoch++;for(let i=0;i<8;i++)eq(m.record({frame:++frame,cpuMs,gpuMs}),true);
   const d={...m.snapshot(),epoch};eq(route(d).action,expected);eq(route(d,false).action,null);eq(route(d,true,3).action,null);eq(route({...d,epoch:epoch-1}).action,null);
   if(expected){const a=actions.find(x=>x.id===expected);a.lastAppliedFrame=frame;eq(route(d).action===expected,false);a.lastAppliedFrame=null;}
   eq(m.record({frame:frame+=2,cpuMs,gpuMs}),true);eq(route({...m.snapshot(),epoch}).action,null);
  }
 }
 return checks;
}
