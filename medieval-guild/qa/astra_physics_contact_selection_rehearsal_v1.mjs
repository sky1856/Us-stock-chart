// Inject exact original and candidate #502 trace functions.
export function rehearse(base,candidate,makeLedger){
 let checks=0;const eq=(a,b)=>{checks++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error('mismatch '+checks);};
 let seed=91231;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 for(let scene=0;scene<120;scene++){
  const targets=Array.from({length:256},(_,i)=>{const x=rnd(161)/4-20,z=(rnd(17)-8)/4;return {slot:255-i,generation:scene+1,a:[x,0,z],b:[x,2,z],delta:[rnd(5)-2,0,rnd(5)-2],radius:.5};});
  const ledger=makeLedger();for(const t of targets)if(rnd(7)===0)ledger.record(t.slot,t.generation);
  for(let j=0;j<24;j++){
   const input={p0:[-25,1,0],p1:[25,1,0],radius:.25,targets,walls:j%3===0?[{center:[rnd(21)-10,1,0],half:[.05,2,2],yaw:0}]:[],pierce:[0,1,2,8,32,128][j%6],ledger,bounds:{min:[-30,-10,-10],max:[30,10,10]}};
   const before=ledger.size(),a=base(input),b=candidate(input);
   eq(a,b);eq(ledger.size(),before);eq(b.hits.length<=input.pierce+1,true);
  }
 }
 // Dense equal-time contacts in reversed slot order, including maximum pierce.
 const targets=Array.from({length:65536},(_,i)=>({slot:65535-i,generation:1,a:[0,0,0],b:[0,2,0],radius:.5}));
 for(const pierce of [0,1,32,128]){
  const input={p0:[0,1,0],p1:[1,1,0],radius:.1,targets,pierce};
  const a=base(input),b=candidate(input);eq(a,b);eq(b.hits.map(h=>h.slot),Array.from({length:pierce+1},(_,i)=>i));eq(b.stop.slot,pierce);
 }
 const throws=f=>{try{f();return false;}catch{return true;}};
 for(const target of [{...targets[0],slot:targets[1].slot},{...targets[0],radius:-1},{...targets[0],generation:0}]){
  const input={p0:[0,1,0],p1:[1,1,0],radius:.1,targets:[targets[1],target],pierce:0};
  eq(throws(()=>base(input)),true);eq(throws(()=>candidate(input)),true);
 }
 return checks;
}
