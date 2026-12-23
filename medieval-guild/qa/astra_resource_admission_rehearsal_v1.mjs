// Inject exact pre-optimization and candidate resource core factories.
export function rehearse(base,candidate){
 let checks=0;const eq=(a,b)=>{checks++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error('mismatch '+checks);};
 let seed=81923;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 for(let trial=0;trial<100;trial++){
  const g=trial%2?1000:100,c=trial%3?100:1000;
  const make=f=>{const core=f({gpuBudget:g,cpuBudget:c}),events=[],leases=[],objects=new Map();return {core,events,leases,add(id,gpu,cpu,pinned,fail,objid){
   if(!objects.has(objid))objects.set(objid,{id:objid});
   let calls=0;const x=core.admit({id,resource:objects.get(objid),gpuBytes:gpu,cpuBytes:cpu,pinned,dispose(){events.push(id);if(fail&&++calls===1)throw Error('driver');}});
   if(x.ok)leases.push(x.lease);return {ok:x.ok,reason:x.reason};
  },acquire(id){const h=core.acquire(id);if(h)leases.push(h);return !!h;},release(i){return leases[i].release();}};};
  const a=make(base),b=make(candidate);
  for(let i=0;i<500;i++){
   const ids=a.core.inspect().entries.map(e=>e.id),id=ids.length?ids[rnd(ids.length)]:'none',op=rnd(12);
   if(op<5){const key='r'+(rnd(5)===0?rnd(i+1):i),gpu=rnd(150),cpu=rnd(150),pin=rnd(5)===0,fail=rnd(5)===0,obj='o'+(rnd(5)===0?rnd(i+1):i);eq(a.add(key,gpu,cpu,pin,fail,obj),b.add(key,gpu,cpu,pin,fail,obj));}
   else if(op===5)eq(a.acquire(id),b.acquire(id));
   else if(op===6&&a.leases.length){const j=rnd(a.leases.length);eq(a.release(j),b.release(j));}
   else if(op===7){const pin=rnd(2)===0;eq(a.core.setPinned(id,pin),b.core.setPinned(id,pin));}
   else if(op===8)eq(a.core.evict(id),b.core.evict(id));
   else if(op===9)eq(a.core.retryFailed(id),b.core.retryFailed(id));
   else{const g=rnd(150),c=rnd(150);eq(a.core.resize(id,g,c),b.core.resize(id,g,c));}
   eq(a.core.inspect(),b.core.inspect());eq(a.events,b.events);
  }
  for(let i=0;i<a.leases.length;i++)eq(a.release(i),b.release(i));
  eq(a.core.close(),b.core.close());eq(a.events,b.events);
 }
 // Large idle population and ordinary admission: no disposal under budget.
 const r=candidate({gpuBudget:20000,cpuBudget:20000});let disposed=0;
 for(let i=0;i<10000;i++){const x=r.admit({id:'r'+i,resource:{},gpuBytes:1,cpuBytes:1,dispose(){disposed++;}});eq(x.ok,true);eq(x.lease.release(),true);}
 eq(disposed,0);eq(r.inspect().gpuBytes,10000);eq(r.inspect().cpuBytes,10000);eq(r.close().complete,true);eq(disposed,10000);
 return checks;
}
