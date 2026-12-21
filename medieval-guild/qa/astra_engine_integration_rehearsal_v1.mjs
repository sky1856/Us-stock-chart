// Independent cross-core rehearsal; injected modules must be pinned by host.
export async function rehearseEngine({recordReplay,verifyReplay,createProfiler,createRecovery,sweepMovingCapsule,createStreamCoordinator}){
  let checks=0;const check=(ok,label)=>{if(!ok)throw Error(label);checks++;};
  const geometry={p0:[0,0,0],p1:[0,0,0],a0:[-1,1,0],a1:[-1,-1,0],b0:[1,1,0],b1:[1,-1,0],radius:.1};
  const contact=sweepMovingCapsule(geometry);
  check(contact.kind==='possible'&&contact.lo<=.45&&contact.hi>=.44998&&contact.hi<=.45002,'known contact interval');
  check(sweepMovingCapsule({...geometry,a1:geometry.a0,b1:geometry.b0}).kind==='clear','known separation');
  const unresolved=sweepMovingCapsule({...geometry,maxNodes:1});
  check(unresolved.kind==='budget'&&unresolved.lo<=.45&&unresolved.hi>=.45,'unresolved conservative block');
  let t=0;
  const profiler=createProfiler({clock:()=>t,capacity:8});
  const recovery=createRecovery({clock:()=>t,threshold:1,cooldownMs:5});
  const config={initialState:{possibleContacts:0},seed:42,stepMs:16,inputs:[0,1,2,3]};
  const step=(state,input)=>profiler.measure('tick',()=>{
    const r=recovery.run(()=>sweepMovingCapsule({p0:[0,0,0],p1:[0,0,0],a0:[-1,1,0],a1:[-1,-1,0],b0:[1,1,0],b1:[1,-1,0],radius:.1}));
    if(!r.ok)throw Error('physics unavailable');
    t++;if(r.value.kind!=='possible')throw Error('unexpected collision status');return {possibleContacts:state.possibleContacts+1};
  });
  const tape=recordReplay(config,step);
  const verified=verifyReplay(tape,step);
  check(verified.ok,'replay mismatch');
  check(verified.state.possibleContacts===4,'possible contact count');
  check(profiler.snapshot()[0].count===8,'profile count');
  check(profiler.snapshot()[0].max===1,'profile duration');
  check(recovery.run(()=>{throw Error('fault');}).kind==='operation','fault isolation');
  check(recovery.run(()=>1).kind==='open','circuit open');
  t+=5;check(recovery.run(()=>42).value===42,'recovery');
  const disposed=[];let release;
  const stream=createStreamCoordinator({concurrency:1,maxPending:1,load:()=>new Promise(r=>{release=r;}),dispose:v=>disposed.push(v)});
  const pending=stream.request('mesh');const rejection=pending.then(()=>false,()=>true);
  await Promise.resolve();
  check(stream.cancel('mesh'),'cancel');
  check(await rejection,'cancel rejection');
  release('mesh');for(let i=0;i<20;i++)await Promise.resolve();
  check(disposed.length===1&&disposed[0]==='mesh','late resource disposal');
  check(stream.snapshot().active===0&&stream.snapshot().pending===0,'stream cleanup');
  stream.close();check(stream.snapshot().closed,'stream closed');
  return {checks};
}
