// Inject exact #508 baseline and candidate snapshot factories.
export function rehearse(base,candidate){
 let checks=0;const eq=(a,b)=>{checks++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error('mismatch '+checks);};
 let seed=82347;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const pos=n=>[rnd()*n-n/2,rnd()*n-n/2,rnd()*n-n/2];
 for(let scene=0;scene<160;scene++){
  const scale=[.001,10,100,1000000][scene%4];
  const targets=Array.from({length:128},(_,i)=>{const a=pos(scale),b=pos(scale);return {slot:127-i,generation:scene+1,a,b,delta:pos(scale),radius:Math.max(1e-6,rnd()*scale/20)};});
  const opts={cellSize:Math.max(.01,scale/10),maxCellsPerTarget:scene%3===0?1:128,maxReferences:scene%5===0?0:2048,maxCellsPerQuery:scene%7===0?1:4096};
  const a=base(targets,opts),b=candidate(targets,opts);eq(a.stats,b.stats);
  for(let j=0;j<40;j++){const p0=pos(scale),p1=j%8===0?p0.slice():pos(scale),r=Math.max(1e-6,rnd()*scale/20);
   const x=a.query(p0,p1,r),y=b.query(p0,p1,r);eq(x,y);eq(Object.isFrozen(y.targets),true);eq(y.targets.every((t,i)=>i===0||t.slot<y.targets[i-1].slot),true);
  }
 }
 // Maximum-size scene: stacked floors in the same XZ grid cells.
 const targets=Array.from({length:65536},(_,i)=>({slot:65535-i,generation:1,a:[0,i*2,0],b:[0,i*2+1,0],radius:.1}));
 for(const opts of [{cellSize:4,maxReferences:262144},{cellSize:4,maxReferences:0},{cellSize:4,maxCellsPerQuery:1}]){
  const a=base(targets,opts),b=candidate(targets,opts);eq(a.stats,b.stats);
  for(const y of [0,1.1,200,12345,131070]){const p0=[-1,y,0],p1=[1,y,0];eq(a.query(p0,p1,.1),b.query(p0,p1,.1));}
 }
 return checks;
}
