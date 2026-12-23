import assert from 'node:assert/strict';
import {createWorkerTasks} from '../src/dungeon/astra_worker_task_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
{
 let dead=0;const w=createWorkerTasks({slots:1,createWorker:()=>({terminate(){dead++}})});
 const j=w.submit(0);w.pump(0);eq((await j.result).reason,'dispatch-error');eq(dead,1);eq(w.snapshot().running,0);
}
for(const stage of ['onmessage','onerror','onmessageerror']){
 let dead=0,sent=0,p,w;
 w=createWorkerTasks({slots:1,createWorker:()=>{
  p={postMessage(){sent++},terminate(){dead++}};
  let handler=null;Object.defineProperty(p,stage,{get(){return handler},set(v){if(typeof v==='function')w.cancel(1);handler=v;}});
  return p;
 }});
 const j=w.submit(0);w.pump(0);eq((await j.result).reason,'cancelled');eq(dead,1);eq(sent,0);eq(w.snapshot().running,0);
 for(const key of ['onmessage','onerror','onmessageerror'])eq(typeof p[key]==='function',false);
}
{
 let dead=0;const p={postMessage(){},terminate(){dead++}};
 const w=createWorkerTasks({slots:2,createWorker:()=>p});
 const a=w.submit(1),b=w.submit(2);w.pump(0);eq((await b.result).reason,'dispatch-error');eq(dead,0);eq(typeof p.onmessage,'function');eq(w.snapshot().running,1);
 p.onmessage({data:{id:a.id,ok:true,value:7}});eq((await a.result).value,7);eq(dead,1);
}
{
 let dead=0;const p={postMessage(){},terminate(){dead++}};
 Object.defineProperty(p,'onmessage',{set(v){if(v===null)throw Error('detach');}});
 const w=createWorkerTasks({createWorker:()=>p});const j=w.submit(1);w.pump(0);w.cancel(j.id);
 eq((await j.result).reason,'cancelled');eq(p.onerror,null);eq(p.onmessageerror,null);eq(dead,1);
}
// DOT: a second getter read must never occur between final guard and send.
{
 let reads=0,sent=0,dead=0,w;
 const p={get postMessage(){if(++reads===2)w.cancel(1);return function(m){eq(this,p);sent++;this.sent=m;}},terminate(){eq(this,p);dead++;}};
 w=createWorkerTasks({createWorker:()=>p,slots:1});const j=w.submit('test');w.pump(0);
 eq(reads,1);eq(sent,1);eq(dead,0);p.onmessage({data:{id:j.id,ok:true,value:9}});
 eq((await j.result).value,9);eq(dead,1);
}
for(const stage of ['postMessage','terminate'])for(const mode of ['cancel','close']){
 let reads=0,dead=0,sent=0,w;
 const p={postMessage(){sent++},terminate(){dead++}};
 const fn=p[stage];
 Object.defineProperty(p,stage,{get(){reads++;if(mode==='cancel')w.cancel(1);else w.close();return fn;}});
 w=createWorkerTasks({createWorker:()=>p,slots:1});const j=w.submit('test');w.pump(0);
 eq((await j.result).reason,mode==='cancel'?'cancelled':'closed');eq(reads,1);eq(dead,1);eq(sent,0);eq(w.snapshot().running,0);
}
{
 let reads=0,dead=0;const p={postMessage(){},get terminate(){reads++;return function(){eq(this,p);dead++;}}};
 const w=createWorkerTasks({createWorker:()=>p});const j=w.submit(0);w.pump(0);w.cancel(j.id);w.close();
 eq((await j.result).reason,'cancelled');eq(reads,1);eq(dead,1);
}
console.log('ASTRA worker dispatch cleanup QA '+checks+' PASS');
