// Inject exact prior and candidate factories. Controlled promise resolution.
export async function rehearse(base,candidate){
 let checks=0;const eq=(a,b)=>{checks++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error('mismatch '+checks);};
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
 let seed=71321;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 for(let trial=0;trial<80;trial++){
  const make=f=>{const gates=new Map(),events=[],out=[],disposed=[],promises=new Map();
   const s=f({concurrency:1+trial%4,maxPending:40,load:key=>{events.push(key);return new Promise((resolve,reject)=>gates.set(key,{resolve,reject}));},dispose:value=>{disposed.push(value);if(value%5===0)return false;}});
   return {s,gates,events,out,disposed,request(key,p){const x=s.request(key,p),same=promises.get(key)===x;promises.set(key,x);x.then(v=>out.push([key,'ok',v]),e=>out.push([key,'error',e.message]));return same;},finish(key,value,fail){const g=gates.get(key);gates.delete(key);if(fail)g.reject(Error('load failed'));else g.resolve(value);}};
  };
  const a=make(base),b=make(candidate);
  for(let i=0;i<240;i++){
   const op=rnd(10),key='r'+rnd(65),p=[-Number.MAX_VALUE,-1,0,0,1,5,Number.MAX_VALUE][rnd(7)];
   if(op<6)eq(a.request(key,p),b.request(key,p));
   else if(op<8)eq(a.s.cancel(key),b.s.cancel(key));
   else if(a.gates.size){const k=[...a.gates.keys()][rnd(a.gates.size)],value=rnd(100),fail=rnd(7)===0;a.finish(k,value,fail);b.finish(k,value,fail);}
   await flush();eq(a.s.snapshot(),b.s.snapshot());eq(a.events,b.events);eq(a.out,b.out);eq(a.disposed,b.disposed);eq(a.s.diagnostics(),b.s.diagnostics());
  }
  a.s.close();b.s.close();await flush();
  for(const k of a.gates.keys()){a.finish(k,10,false);b.finish(k,10,false);}
  await flush();eq(a.s.snapshot(),b.s.snapshot());eq(a.s.snapshot().pending,0);eq(a.out,b.out);eq(a.disposed,b.disposed);eq(a.s.diagnostics(),b.s.diagnostics());
 }
 // Large bounded queue: priority bump, cancellation, FIFO among equal priorities.
 let release;const order=[];const s=candidate({concurrency:1,maxPending:10000,load:key=>{order.push(key);return key==='gate'?new Promise(r=>release=r):key;},dispose:()=>{}});
 const gate=s.request('gate');await flush();const ps=[];
 for(let i=0;i<9999;i++)ps.push(s.request('r'+i,i%3).catch(()=>null));
 eq(s.snapshot().pending,10000);eq(s.request('r0',10),s.request('r0',10));eq(s.cancel('r1'),true);release('gate');await gate;await Promise.all(ps);
 const expected=['gate','r0'];for(const p of [2,1,0])for(let i=2;i<9999;i++)if(i%3===p)expected.push('r'+i);
 eq(order,expected);eq(s.snapshot().pending,0);eq(s.snapshot().active,0);
 return checks;
}
