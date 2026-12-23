// Differential runner: inject exact base f22d386 scheduler and candidate factory.
export function rehearse(base,candidate){
 let checks=0;const eq=(a,b)=>{checks++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error('mismatch '+checks);};
 let seed=1234567;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 for(let trial=0;trial<100;trial++){
  const make=f=>{let t=0;const events=[];const s=f({now:()=>t,maxJobs:128,maxSlices:8,maxSliceMs:2,agingFrames:3});return {s,events,add(id,deps,priority,left,fail,ms){return s.submit({id,deps,priority,estimateMs:ms,run(){events.push(id);t+=ms;if(fail&&left===1)throw Error('failure');return {done:--left===0,nextEstimateMs:ms};}});}};};
  const a=make(base),b=make(candidate);
  for(let i=0;i<400;i++){
   const jobs=a.s.inspect().jobs,ids=jobs.map(j=>j.id),op=rnd(10);
   if(op<5){const deps=ids.filter(()=>rnd(12)===0).slice(0,5),id='j'+i,priority=rnd(21)-10,left=1+rnd(4),fail=rnd(5)===0,ms=(1+rnd(8))/8;eq(a.add(id,deps,priority,left,fail,ms),b.add(id,deps,priority,left,fail,ms));}
   else if(op===5&&ids.length){const id=ids[rnd(ids.length)];eq(a.s.cancel(id),b.s.cancel(id));}
   else if(op===6&&ids.length){const id=ids[rnd(ids.length)];eq(a.s.forget(id),b.s.forget(id));}
   else {const opts={budgetMs:rnd(33)/8,maxSlices:rnd(9)};eq(a.s.runFrame(opts),b.s.runFrame(opts));}
   eq(a.s.inspect(),b.s.inspect());eq(a.events,b.events);
  }
  eq(a.s.close(),b.s.close());
  for(const j of a.s.inspect().jobs.slice().reverse())eq(a.s.forget(j.id),b.s.forget(j.id));
  eq(a.s.inspect(),b.s.inspect());
 }
 // Deep chain, iterative cancellation and leaf removal / ID reuse.
 const s=candidate({now:()=>0,maxJobs:16384});
 for(let i=0;i<10000;i++)eq(s.submit({id:'d'+i,deps:i?['d'+(i-1)]:[],run:()=>({done:true})}).ok,true);
 eq(s.cancel('d0'),true);eq(s.inspect().jobs.every((j,i)=>j.state===(i?'blocked':'cancelled')),true);
 for(let i=9999;i>=0;i--)eq(s.forget('d'+i),true);
 eq(s.submit({id:'d0',run:()=>({done:true})}).ok,true);eq(s.runFrame({budgetMs:5}).ran,1);eq(s.inspect().jobs[0].state,'done');
 return checks;
}

export function verifyInputBoundary(candidate){
 let checks=0;const eq=(a,b)=>{checks++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error('boundary '+checks);};
 const throws=f=>{try{f();return false;}catch{return true;}};
 for(let trial=0;trial<1000;trial++){
  const s=candidate({now:()=>0,maxDependencyEdges:1}),events=[];let n=0,reads=0;
  s.submit({id:'p',run(){events.push('p');return {done:++n===2};}});
  const deps=['p'];for(const k of ['map','slice','some',Symbol.iterator])Object.defineProperty(deps,k,{get(){reads++;throw Error('custom method');}});
  eq(s.submit({id:'c',deps,priority:10,run(){events.push('c');return {done:true};}}).ok,true);
  eq(reads,0);deps[0]='changed';
  eq(s.submit({id:'extra',deps:['p'],run:()=>({done:true})}).reason,'dependency-capacity');
  s.runFrame({budgetMs:5});eq(events,['p']);s.runFrame({budgetMs:5});eq(events,['p','p']);
  eq(s.forget('p'),false);s.runFrame({budgetMs:5});eq(events,['p','p','c']);
  eq(s.forget('c'),true);eq(s.submit({id:'c',deps:['p'],run:()=>({done:true})}).ok,true);
  s.runFrame({budgetMs:5});eq(s.forget('c'),true);eq(s.forget('p'),true);
  for(const bad of [Array(1),['p','p'],Object.defineProperty([], '0',{get(){reads++;return 'p';}})]){
   eq(throws(()=>s.submit({id:'bad',deps:bad,run:()=>({done:true})})),true);
  }
  eq(throws(()=>s.submit({get id(){reads++;return 'bad';},run:()=>({done:true})})),true);
  eq(reads,0);eq(s.inspect().jobs.length,0);
 }
 return checks;
}
