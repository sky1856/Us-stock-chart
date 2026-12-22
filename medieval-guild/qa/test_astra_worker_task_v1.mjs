import assert from 'node:assert/strict';
import {createWorkerTasks} from '../src/dungeon/astra_worker_task_v1.mjs';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++};
const ports=[];
const factory=()=>{const p={sent:null,dead:0,postMessage(v){this.sent=v},terminate(){this.dead++}};ports.push(p);return p};
const w=createWorkerTasks({createWorker:factory,slots:2,maxPending:3,timeoutMs:10});
const a=w.submit('a'),b=w.submit('b',3),c=w.submit('c',3);
eq(w.submit('d').ok,false);eq(w.pump(0),true);eq(ports[0].sent.id,b.id);eq(ports[1].sent.id,c.id);eq(w.snapshot().running,2);
const late=ports[0].onmessage;
late({data:{id:a.id,ok:true,value:9}});eq(w.snapshot().running,2);
late({data:{id:b.id,ok:true,value:7}});eq((await b.result).value,7);eq(ports[0].dead,1);
eq(w.pump(1),true);eq(ports[2].sent.id,a.id);
eq(w.cancel(c.id),true);eq((await c.result).reason,'cancelled');eq(ports[1].dead,1);
late({data:{id:b.id,ok:true,value:99}});eq(w.snapshot().running,1);
eq(w.pump(0),false);eq(w.pump(10),true);eq(w.snapshot().running,1);
eq(w.pump(11),true);eq((await a.result).reason,'timeout');eq(ports[2].dead,1);
const d=w.submit('d');eq(w.cancel(d.id),true);eq((await d.result).reason,'cancelled');
const e=w.submit('e');w.pump(12);ports[3].onerror();eq((await e.result).reason,'worker-error');
const f=w.submit('f');w.pump(13);ports[4].onmessageerror();eq((await f.result).reason,'message-error');
const h=w.submit('h');w.pump(14);ports[5].onmessage({data:{id:h.id,ok:false}});eq((await h.result).reason,'worker-failed');
const j=w.submit('j');w.pump(15);const k=w.submit('k');w.close();w.close();eq((await j.result).reason,'closed');eq((await k.result).reason,'closed');eq(w.submit(1).ok,false);eq(w.snapshot().running,0);
const bad=createWorkerTasks({createWorker:()=>{throw Error()},slots:1});const q=bad.submit(0);bad.pump(0);eq((await q.result).reason,'dispatch-error');
const broken=createWorkerTasks({createWorker:()=>({postMessage(){throw Error()},terminate(){}})});const z=broken.submit(0);broken.pump(0);eq((await z.result).reason,'dispatch-error');
for(let seed=0;seed<100;seed++){
 const list=[];const x=createWorkerTasks({slots:3,maxPending:16,createWorker:()=>{const p={postMessage(m){this.m=m},terminate(){this.dead=true}};list.push(p);return p}});
 const jobs=Array.from({length:16},(_,i)=>x.submit(i,(seed+i)%4));
 for(let round=0;round<6;round++){
  x.pump(round);eq(x.snapshot().running<=3,true);
  for(const p of list)if(!p.dead)p.onmessage({data:{id:p.m.id,ok:true,value:p.m.payload}});
 }
 const results=await Promise.all(jobs.map(j=>j.result));
 for(let i=0;i<16;i++){eq(results[i].ok,true);eq(results[i].value,i);}
 eq(x.snapshot().running,0);eq(x.snapshot().queued,0);x.close();
}

// Factory reentrancy: the in-construction job consumes capacity and can be cancelled.
let nested, during;const re=createWorkerTasks({slots:1,maxPending:1,createWorker:()=>{during=re.snapshot();nested=re.submit('inner');return {postMessage(){},terminate(){}}}});
const outer=re.submit('outer');re.pump(0);eq(nested.ok,false);eq(during.running,1);eq(re.snapshot().queued,0);re.close();eq((await outer.result).reason,'closed');
let cancelled, dead=0,sent=0;const cancelFactory=createWorkerTasks({slots:1,maxPending:1,createWorker:()=>{cancelled=cancelFactory.cancel(1);return {postMessage(){sent++},terminate(){dead++}}}});
const cf=cancelFactory.submit(0);cancelFactory.pump(0);eq(cancelled,true);eq((await cf.result).reason,'cancelled');eq(dead,1);eq(sent,0);eq(cancelFactory.snapshot().running,0);
let closedDead=0;const closeFactory=createWorkerTasks({slots:1,maxPending:2,createWorker:()=>{closeFactory.close();return {postMessage(){sent++},terminate(){closedDead++}}}});
const ca=closeFactory.submit(0),cb=closeFactory.submit(1);closeFactory.pump(0);eq((await ca.result).reason,'closed');eq((await cb.result).reason,'closed');eq(closedDead,1);eq(sent,0);eq(closeFactory.snapshot().running,0);
const throwingClose=createWorkerTasks({createWorker:()=>{throwingClose.close();throw Error('factory')}});
const tc=throwingClose.submit(0);throwingClose.pump(0);eq((await tc.result).reason,'closed');eq(throwingClose.snapshot().running,0);

console.log('ASTRA worker checks: '+checks);
