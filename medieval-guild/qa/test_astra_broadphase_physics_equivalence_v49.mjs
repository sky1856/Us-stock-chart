// Cross-PR #502. Geometry equivalence, not measured runtime or GPU speed.
import {createDynamicCcdSnapshot} from '../src/dungeon/astra_dynamic_ccd_broadphase_v49.js';
import {traceProjectile,createProjectileLedger} from '../src/dungeon/astra_physics_ccd_v49.js';
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
let seed=502;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const range=(n)=>rnd()*n-n/2;
let total=0,candidates=0,actualHits=0;
for(let scene=0;scene<80;scene++){
 const targets=Array.from({length:128},(_,slot)=>{const a=[range(80),range(4),range(80)];return {slot,generation:scene+1,a,b:[a[0]+range(1),a[1]+2,a[2]+range(1)],delta:[range(6),range(1),range(6)],radius:.2+rnd()*.5};});
 const s=createDynamicCcdSnapshot(targets,{cellSize:4,maxCellsPerTarget:scene%3===0?2:128,maxReferences:scene%5===0?64:262144,maxCellsPerQuery:scene%4===0?2:4096});
 const walls=[{id:'wall',center:[range(40),1,range(40)],half:[.05,4,4],yaw:range(6.28)}];
 for(let j=0;j<25;j++){
  const target=targets[Math.floor(rnd()*128)],p0=j%2===0?[target.a[0]-4,target.a[1]+1,target.a[2]]:[range(80),range(4),range(80)];
  const p1=j%2===0?[target.a[0]+4,target.a[1]+1,target.a[2]]:[p0[0]+range(12),p0[1]+range(2),p0[2]+range(12)];
  const radius=.05+rnd()*.4,ledger=createProjectileLedger();if(j%7===0)ledger.record(target.slot,target.generation);
  const common={p0,p1,radius,walls,pierce:j%4,ledger,bounds:{min:[-50,-10,-50],max:[50,10,50]}};
  const q=s.query(p0,p1,radius),a=traceProjectile({...common,targets}),b=traceProjectile({...common,targets:q.targets});
  check('exact trace equivalence '+scene+':'+j,JSON.stringify(a)===JSON.stringify(b));
  total+=targets.length;candidates+=q.targets.length;actualHits+=a.hits.length;
 }
}
check('nontrivial hit coverage',actualHits>100);check('candidate count reduction',candidates<total/5);
console.log('ASTRA #502 broadphase equivalence '+pass+'/'+(pass+fail)+' PASS');
console.log('candidate counts '+candidates+'/'+total+', actor hits '+actualHits);if(fail)throw Error('QA failed');
