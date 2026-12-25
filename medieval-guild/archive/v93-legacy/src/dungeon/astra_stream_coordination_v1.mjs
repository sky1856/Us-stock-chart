// Bounded asynchronous load coordination. Host owns resource leases and disposal.
export function createStreamCoordinator({load,dispose,concurrency=2,maxPending=128}={}){
  if(typeof load!=='function'||typeof dispose!=='function'||!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>64||!Number.isSafeInteger(maxPending)||maxPending<1||maxPending>10000)throw new TypeError('invalid config');
  const jobs=new Map(),heap=[];let active=0,closed=false,disposalFailures=0,seq=0n;
  // Indexed max heap: stable FIFO ties, no stale cancelled entries.
  const better=(a,b)=>a.priority>b.priority||(a.priority===b.priority&&a.order<b.order);
  function swap(i,j){const a=heap[i];heap[i]=heap[j];heap[j]=a;heap[i].index=i;heap[j].index=j;}
  function up(i){while(i>0){const p=(i-1)>>1;if(!better(heap[i],heap[p]))break;swap(i,p);i=p;}}
  function down(i){for(;;){let k=i,l=i*2+1,r=l+1;if(l<heap.length&&better(heap[l],heap[k]))k=l;if(r<heap.length&&better(heap[r],heap[k]))k=r;if(k===i)return;swap(i,k);i=k;}}
  function push(j){j.index=heap.length;heap.push(j);up(j.index);}
  function remove(j){const i=j.index,last=heap.pop();j.index=-1;if(last===j)return;heap[i]=last;last.index=i;up(i);down(last.index);}

  function pump(){
    while(!closed&&active<concurrency){
      const job=heap[0];
      if(!job)return;
      remove(job);job.started=true;active++;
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
    if(old){if(old.cancelled)return Promise.reject(Error('cancellation pending'));old.priority=Math.max(old.priority,priority);if(!old.started)up(old.index);return old.promise;}
    if(jobs.size>=maxPending)return Promise.reject(Error('queue full'));
    let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});
    const job={key,priority,promise,resolve,reject,started:false,cancelled:false,order:seq++,index:-1};
    jobs.set(key,job);push(job);pump();return promise;
  }
  function cancel(key){
    const j=jobs.get(key);if(!j||j.cancelled)return false;
    j.cancelled=true;j.reject(Error('cancelled'));if(!j.started){remove(j);jobs.delete(key);}return true;
  }
  function close(){closed=true;for(const key of jobs.keys())cancel(key);}
  return Object.freeze({request,cancel,close,diagnostics:()=>Object.freeze({disposalFailures}),snapshot:()=>({active,pending:jobs.size,closed})});
}
