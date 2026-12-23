// QA only: pinned, trusted source text. Never evaluate arbitrary external input.
export const PINS=Object.freeze([
 ['recovery','f8b2e27f844ba6225ddf41af1f48066bfe1446ef','astra_runtime_recovery_core_v1.mjs','41ee5ff782001852e9091c97149bc3f1e8ce69d7','createRecovery'],
 ['resource','5c34c51e2dc51d7d53478082e5ff10b935b61122','astra_resource_core_v49.js','48e7b350a783e01387c9c2f1bdb1699373e0698a','createResourceCore'],
 ['lifecycle','5f69c5853cb425c7a778186fe65402eb47b665f8','astra_lifecycle_core_v49.js','07507059ab0e9a762cc2a0d995288005a0121a0a','createLifecycleCore'],
 ['scheduler','3177c90561170bd0831e7797171408c4f091ee18','astra_frame_work_scheduler_v49.js','7b36d117f39277c6cf614cea31bbb14273da8f9f','createFrameWorkScheduler'],
 ['shared','0b62f0981354c4aab3788df26bc4c371e38e2a02','astra_sync_boundary_v1.mjs','d81c650ee512bf1f80fd98568f6eb0dc79c4cd76','isAsyncResult,describeSyncError']
].map(Object.freeze));
function helperBounds(source){
 const start=source.indexOf('// Only observe'),fn=source.indexOf('function isAsyncResult',start),end=source.indexOf('\n}',fn)+2;
 if(start<0||fn<0||end<2)throw Error('helper missing');return [start,end];
}
export function migrateSource(source,key,canonical){
 const [start,end]=helperBounds(source);
 if(source.slice(start,end)!==canonical)throw Error('helper drift '+key);
 let result=source.slice(0,start)+source.slice(end);
 const diagnostics={
  resource:['describeDisposalError','unprintable disposal error',null],
  lifecycle:['describeHookError','unprintable lifecycle error',null],
  scheduler:['describeError','unprintable scheduler error','scheduler error']
 };
 if(diagnostics[key]){
  const [name,fallback,empty]=diagnostics[key];
  const a=result.indexOf('function '+name+'('),b=result.indexOf('\n}',a)+2;
  if(a<0||b<2)throw Error('diagnostic missing '+key);
  result=result.slice(0,a)+'function '+name+'(e){return describeSyncError(e,'+JSON.stringify(fallback)+','+JSON.stringify(empty)+');}'+result.slice(b);
 }
 return result;
}
export function loadRehearsal(sources,migrated){
 const shared=sources.shared,[a,b]=helperBounds(shared);
 const canonical=shared.slice(a,b).replace('export function isAsyncResult','function isAsyncResult');
 const load=(source,names,bindings={})=>new Function(...Object.keys(bindings),source.replace(/^export /gm,'')+'\nreturn {'+names+'};')(...Object.values(bindings));
 const common=load(shared,'isAsyncResult,describeSyncError');
 const result={};
 for(const [key,,, ,names] of PINS){
  if(key==='shared')continue;
  const s=migrated?migrateSource(sources[key],key,canonical):sources[key];
  Object.assign(result,load(s,names,migrated?common:{}));
 }
 return result;
}
// One host-like scenario across four real pure cores, injected clocks only.
export function rehearse(api,mode){
 let checks=0,t=0,peer=0,attempts=0,cleaned=0,side=0;
 const check=(ok,label)=>{if(!ok)throw Error(label);checks++;};
 const recovery=api.createRecovery({threshold:1,cooldownMs:10,clock:()=>t});
 const resource=api.createResourceCore({gpuBudget:100,cpuBudget:100});
 const scheduler=api.createFrameWorkScheduler({now:()=>t});
 const lifecycle=api.createLifecycleCore();
 const fault=()=>{if(mode===0)return Error('ordinary');if(mode===1)return {get message(){throw Error('getter')}};if(mode===2)return {message:{toString(){throw Error('conversion')}}};return Error('');};
 const bad=resource.admit({id:'bad',resource:{},gpuBytes:30,cpuBytes:10,dispose(){if(++attempts===1)throw fault();}}).lease;
 const good=resource.admit({id:'good',resource:{},gpuBytes:20,cpuBytes:5,dispose(){cleaned++;}}).lease;
 lifecycle.register({id:'bad',init(){},update(){const r=recovery.run(()=>{side++;throw fault();});if(!r.ok)throw r.error;},dispose(){bad.release();}});
 lifecycle.register({id:'child',deps:['bad'],init(){},update(){throw Error('child unexpectedly ran');},dispose(){}});
 lifecycle.register({id:'peer',init(){},update(){peer++;},dispose(){good.release();}});
 lifecycle.start();
 scheduler.submit({id:'frame',priority:10,run(){const r=lifecycle.update(.016);check(r.ran.join()==='peer','healthy lifecycle peer');throw fault();}});
 scheduler.submit({id:'dependent',deps:['frame'],run(){throw Error('dependent unexpectedly ran');}});
 scheduler.submit({id:'healthy',run(){return {done:true};}});
 const first=scheduler.runFrame({budgetMs:10}),second=scheduler.runFrame({budgetMs:10});
 check(first.ran===2&&second.ran===0,'slice once');
 check(side===1&&peer===1,'no repeated effects');
 check(scheduler.inspect().jobs.map(x=>x.state).join()==='failed,blocked,done','scheduler states');
 check(recovery.run(()=>0).kind==='open','open breaker');
 t=10;check(recovery.run(()=>42).value===42,'recovered breaker');
 const shutdown=lifecycle.stop();check(shutdown.shutdown.join()==='peer,child,bad','reverse shutdown');
 const remaining=resource.close();check(!remaining.complete&&remaining.gpuBytes===30&&remaining.cpuBytes===10&&cleaned===1,'failed resource charged');
 check(resource.retryFailed('bad')&&resource.close().complete,'explicit retry drains');
 return {checks,first,second,jobs:scheduler.inspect().jobs,shutdown,remaining,final:resource.inspect(),recovery:recovery.snapshot()};
}
export function runComparison(sources){
 const before=loadRehearsal(sources,false),after=loadRehearsal(sources,true);
 let checks=0;
 for(let mode=0;mode<4;mode++){
  const a=rehearse(before,mode),b=rehearse(after,mode);
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error('migration divergence '+mode);
  checks+=a.checks+b.checks+1;
 }
 return {checks,scenarios:4};
}
