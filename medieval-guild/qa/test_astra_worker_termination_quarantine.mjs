// Actual Worker Task API with mock ports; no real worker performance assertion.
import {createWorkerTasks} from '../src/dungeon/astra_worker_task_v1.mjs';
async function run(){
let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
function mk(term,slots=1){const ports=[];const w=createWorkerTasks({slots,maxPending:8,createWorker(){const p={postMessage(m){this.m=m},terminate(){return term(this)}};ports.push(p);return p}});return {w,ports}}
for(const [name,term] of [['throw',()=>{throw Error('fault')}],['false',()=>false],['async',()=>Promise.reject(Error('async'))]]){
 const {w,ports}=mk(term);const a=w.submit('a'),b=w.submit('b');w.pump(0);
 ports[0].onmessage({data:{id:a.id,ok:true,value:1}});
 check(name+' result preserved',(await a.result).ok);
 check(name+' queued terminal',(await b.result).reason==='capacity-quarantined');
 check(name+' new refused',w.submit('c').reason==='capacity-quarantined');
 w.pump(1);check(name+' no replacement',ports.length===1);
 check(name+' diagnostic',w.diagnostics().quarantined===1&&w.diagnostics().availableSlots===0);
 w.close();
}
{const {w,ports}=mk(()=>undefined);const a=w.submit('a'),b=w.submit('b');w.pump(0);ports[0].onmessage({data:{id:a.id,ok:true}});w.pump(1);check('normal slot reused',ports.length===2&&w.diagnostics().quarantined===0);w.close();check('normal closed',(await b.result).reason==='closed');}
{let calls=0;const {w,ports}=mk(()=>{if(++calls===1)throw Error('fault')},2);const a=w.submit(1),b=w.submit(2),c=w.submit(3);w.pump(0);ports[0].onmessage({data:{id:a.id,ok:true}});w.pump(1);check('one slot quarantine',ports.length===2&&w.diagnostics().quarantined===1);ports[1].onmessage({data:{id:b.id,ok:true}});w.pump(2);check('healthy slot reused',ports.length===3&&w.diagnostics().quarantined===1);w.close();await c.result;}
{let w,ports=[];w=createWorkerTasks({slots:1,createWorker(){const p={postMessage(m){this.m=m},terminate(){w.pump(1);return false}};ports.push(p);return p}});const a=w.submit(1),b=w.submit(2);w.pump(0);ports[0].onmessage({data:{id:a.id,ok:true}});check('reentrant pump cannot oversubscribe',ports.length===1);check('reentrant queue resolved',(await b.result).reason==='capacity-quarantined');}
{const w=createWorkerTasks({slots:1,createWorker:()=>({postMessage(){}})});const a=w.submit(1);w.pump(0);check('missing terminate quarantine',(await a.result).reason==='dispatch-error'&&w.diagnostics().quarantined===1);}
return n;

}
console.log('ASTRA worker termination quarantine: '+await run()+' PASS');
