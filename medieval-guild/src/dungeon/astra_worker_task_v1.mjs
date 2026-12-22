// Worker-compatible dedicated ports, one active job per port. Host calls pump/tick.
// No automatic retry: tasks must be pure; host owns payload/result size and worker script.
export const MODULE_ID='astra_worker_task_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export function createWorkerTasks({createWorker,slots=2,maxPending=64,timeoutMs=5000}={}){
 if(typeof createWorker!=='function'||!int(slots,1,32)||!int(maxPending,1,1024)||!int(timeoutMs,1,Number.MAX_SAFE_INTEGER))throw new TypeError('configuration');
 let next=0,last=0,closed=false,pumping=false;const waiting=[],active=new Map(),used=new WeakSet();
 const count=()=>waiting.length+active.size;
 function release(rec,ok,reason,value){
  if(active.get(rec.id)!==rec)return false;
  active.delete(rec.id);
  if(rec.port){try{rec.port.onmessage=null;rec.port.onerror=null;rec.port.onmessageerror=null;}catch{}
  try{rec.port.terminate();}catch{}}
  rec.resolve(Object.freeze({id:rec.id,ok,reason,value}));return true;
 }
 function submit(payload,priority=0){
  if(closed||count()>=maxPending||next===Number.MAX_SAFE_INTEGER||!int(priority,-1000,1000))return {ok:false,reason:'unavailable'};
  const id=++next;let resolve;const result=new Promise(r=>{resolve=r});
  waiting.push({id,payload,priority,resolve});return Object.freeze({ok:true,id,result});
 }
 function cancel(id){
  const i=waiting.findIndex(x=>x.id===id);
  if(i>=0){const [r]=waiting.splice(i,1);r.resolve(Object.freeze({id,ok:false,reason:'cancelled'}));return true;}
  const r=active.get(id);return r?release(r,false,'cancelled'):false;
 }
 function pump(now){
  if(!int(now,last,Number.MAX_SAFE_INTEGER)||pumping||closed)return false;
  last=now;pumping=true;
  try{
   for(const r of [...active.values()])if(now-r.start>=timeoutMs)release(r,false,'timeout');
   waiting.sort((a,b)=>b.priority-a.priority||a.id-b.id);
   // Bound dispatch work even if factory/postMessage fail synchronously.
   const limit=Math.min(slots-active.size,waiting.length);
   for(let i=0;i<limit&&!closed&&waiting.length;i++){
    const r=waiting.shift();let p;
    // Reserve capacity before calling a potentially reentrant factory.
    r.start=now;active.set(r.id,r);
    try{
     p=createWorker();
     if(!p||typeof p.postMessage!=='function'||typeof p.terminate!=='function'||used.has(p))throw Error('invalid port');
     used.add(p);
     if(active.get(r.id)!==r){try{p.terminate()}catch{};continue;}
     r.port=p;
     p.onmessage=e=>{
      if(active.get(r.id)!==r)return;
      const d=e?.data;
      if(!d||d.id!==r.id||typeof d.ok!=='boolean')return;
      release(r,d.ok,d.ok?'completed':'worker-failed',d.ok?d.value:undefined);
     };
     p.onerror=()=>release(r,false,'worker-error');
     p.onmessageerror=()=>release(r,false,'message-error');
     if(active.get(r.id)===r)p.postMessage({id:r.id,payload:r.payload});r.payload=undefined;
    }catch{
     if(!release(r,false,'dispatch-error'))r.resolve(Object.freeze({id:r.id,ok:false,reason:'dispatch-error'}));
    }
   }
   return true;
  }finally{pumping=false;}
 }
 function close(){
  if(closed)return;closed=true;
  for(const r of waiting.splice(0))r.resolve(Object.freeze({id:r.id,ok:false,reason:'closed'}));
  for(const r of [...active.values()])release(r,false,'closed');
 }
 return Object.freeze({submit,cancel,pump,close,snapshot:()=>Object.freeze({closed,queued:waiting.length,running:active.size})});
}
