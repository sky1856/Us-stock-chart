// Bounded asynchronous load coordination. Host owns resource leases and disposal.
export function createStreamCoordinator({load,dispose,concurrency=2,maxPending=128}={}){
  if(typeof load!=='function'||typeof dispose!=='function'||!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>64||!Number.isSafeInteger(maxPending)||maxPending<1||maxPending>10000)throw new TypeError('invalid config');
  const jobs=new Map();let active=0,closed=false,disposalFailures=0;
  function pump(){
    while(!closed&&active<concurrency){
      const job=[...jobs.values()].filter(j=>!j.started&&!j.cancelled).sort((a,b)=>b.priority-a.priority)[0];
      if(!job)return;
      job.started=true;active++;
      const finish=()=>{active--;if(jobs.get(job.key)===job)jobs.delete(job.key);pump();};
      Promise.resolve().then(()=>{if(job.cancelled)throw Error('cancelled');return load(job.key);}).then(async value=>{
        if(job.cancelled||closed){
          try{if(await dispose(value)===false)throw Error('disposer returned false');}
          catch{disposalFailures=Math.min(Number.MAX_SAFE_INTEGER,disposalFailures+1);}
          finally{finish();}
          return;
        }
        finish();job.resolve(value);
      },error=>{finish();if(!job.cancelled)job.reject(error);}).catch(()=>{/* unexpected internal rejection; disposal failures counted above */});
    }
  }
  function request(key,priority=0){
    if(closed||typeof key!=='string'||!key.length||key.length>256||!Number.isFinite(priority))return Promise.reject(new TypeError('invalid request'));
    const old=jobs.get(key);
    if(old){if(old.cancelled)return Promise.reject(Error('cancellation pending'));old.priority=Math.max(old.priority,priority);return old.promise;}
    if(jobs.size>=maxPending)return Promise.reject(Error('queue full'));
    let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});
    jobs.set(key,{key,priority,promise,resolve,reject,started:false,cancelled:false});pump();return promise;
  }
  function cancel(key){
    const j=jobs.get(key);if(!j||j.cancelled)return false;
    j.cancelled=true;j.reject(Error('cancelled'));if(!j.started)jobs.delete(key);return true;
  }
  function close(){closed=true;for(const key of jobs.keys())cancel(key);}
  return Object.freeze({request,cancel,close,diagnostics:()=>Object.freeze({disposalFailures}),snapshot:()=>({active,pending:jobs.size,closed})});
}
