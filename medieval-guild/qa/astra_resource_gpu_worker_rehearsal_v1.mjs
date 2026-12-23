export const PINS=Object.freeze([
 {path:'medieval-guild/src/dungeon/astra_resource_core_v49.js',head:'5c34c51e2dc51d7d53478082e5ff10b935b61122',blob:'48e7b350a783e01387c9c2f1bdb1699373e0698a',name:'createResourceCore'},
 {path:'medieval-guild/src/dungeon/astra_gpu_context_recovery_v1.mjs',head:'11fdfd64714a75736b5326e6edec3dc24f1c1cdd',blob:'caca25ff30539f59060c508dae93c4fe62ab9834',name:'createGpuContextRecovery'},
 {path:'medieval-guild/src/dungeon/astra_worker_task_v1.mjs',head:'967100991b2327748f4590df110b2ff5894ac3b6',blob:'bd4a38ba3ecb9dae16d539c3961d5ebb53a42a6c',name:'createWorkerTasks'}
].map(Object.freeze));
export async function rehearse(createResourceCore,createGpuContextRecovery,createWorkerTasks){
 let checks=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error('expected '+b+' got '+a);checks++;};
 for(let i=0;i<100;i++){
  const gpu=createGpuContextRecovery(),res=createResourceCore({gpuBudget:100,cpuBudget:100});let port,terminated=0,fail=true;
  const worker=createWorkerTasks({slots:1,createWorker:()=>port={postMessage(){},terminate(){terminated++;}}});
  const old=gpu.resourceToken(),lease=res.admit({id:'old',resource:{},gpuBytes:80,cpuBytes:80,dispose(){return !fail;}}).lease;
  const job=worker.submit({});worker.pump(0);const late=port.onmessage;
  eq(gpu.lost(0).ok,true);eq(gpu.canUseResource(old),false);eq(worker.cancel(job.id),true);late({data:{id:job.id,ok:true,value:{}}});eq((await job.result).ok,false);eq(terminated,1);
  eq(lease.release(),true);eq(res.evict('old'),false);eq(res.inspect().gpuBytes,80);eq(res.acquire('old'),null);
  const a=gpu.begin().token;eq(gpu.complete(a,false).ok,true);const b=gpu.begin().token;eq(gpu.complete(b,true).ok,true);eq(gpu.canUseResource(a),false);eq(gpu.canUseResource(b),true);
  const spec={id:'new',resource:{},gpuBytes:80,cpuBytes:80,dispose(){return true;}};
  eq(res.admit(spec).ok,false);fail=false;eq(res.retryFailed('old'),true);eq(res.inspect().gpuBytes,0);
  const next=worker.submit({});worker.pump(1);port.onmessage({data:{id:next.id,ok:true,value:{}}});eq((await next.result).ok,true);eq(terminated,2);
  eq(gpu.canUseResource(b),true);const fresh=res.admit(spec);eq(fresh.ok,true);eq(res.inspect().gpuBytes,80);eq(fresh.lease.release(),true);eq(res.close().complete,true);eq(res.inspect().gpuBytes,0);worker.close();gpu.close();eq(gpu.canUseResource(b),false);
 }
 return checks;
}
