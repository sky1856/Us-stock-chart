import {createDynamicCcdSnapshot} from '../src/dungeon/astra_dynamic_ccd_broadphase_v49.js';
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
const throws=f=>{try{f();return false;}catch{return true;}};
const c=(slot,x,z,delta=[0,0,0],y=0)=>({slot,generation:1,a:[x,y,z],b:[x,y+2,z],delta,radius:.25});
{
 const targets=[c(0,0,-2,[0,0,4]),c(1,0,15),c(2,0,0,[0,0,0],20),c(3,-4,0),c(4,4,0)];
 const s=createDynamicCcdSnapshot(targets,{cellSize:1}),r=s.query([-2,1,0],[2,1,0],.1);
 check('crossing target retained',r.targets.map(x=>x.slot).join()==='0');
 check('vertical filter',!r.targets.some(x=>x.slot===2));
 check('query snapshot frozen',Object.isFrozen(r.targets)&&Object.isFrozen(r.targets[0].a));
 targets[0].a[2]=100;targets[0].delta[2]=0;
 check('caller mutation isolated',s.query([-2,1,0],[2,1,0],.1).targets[0].a[2]===-2);
}
{
 const targets=[c(0,-100,0,[200,0,0]),c(1,0,0),c(2,100,0)];
 const s=createDynamicCcdSnapshot(targets,{cellSize:1,maxCellsPerTarget:4,maxReferences:0,maxCellsPerQuery:4});
 check('zero index capacity explicit overflow',s.stats.references===0&&s.stats.overflowTargets===3);
 const r=s.query([-1,1,0],[1,1,0],.1);
 check('overflow retained',r.targets.map(x=>x.slot).join()==='0,1');
 const long=s.query([-100,1,0],[100,1,0],.1);
 check('large query fallback',long.stats.fallback&&long.targets.length===3);
}
{
 const s=createDynamicCcdSnapshot([c(0,-1,-1)],{cellSize:1});
 check('negative cell',s.query([-2,1,-1],[-.65,1,-1],.1).targets.length===1);
 check('tangent candidate',s.query([-1,1,-.65],[-1,1,-.65],.1).targets.length===1);
 check('duplicate rejects',throws(()=>createDynamicCcdSnapshot([c(0,0,0),c(0,1,0)])));
 check('generation rejects',throws(()=>createDynamicCcdSnapshot([{...c(0,0,0),generation:0}])));
 check('sparse vector rejects',throws(()=>createDynamicCcdSnapshot([{...c(0,0,0),a:new Array(3)}])));
 check('target capacity rejects',throws(()=>createDynamicCcdSnapshot([c(0,0,0),c(1,1,0)],{maxTargets:1})));
 check('radius rejects',throws(()=>s.query([0,0,0],[1,0,0],0)));
}
let seed=90210;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const pos=()=>[rnd()*100-50,rnd()*20-10,rnd()*100-50],move=()=>[rnd()*10-5,rnd()*4-2,rnd()*10-5];
function overlapReference(t,p0,p1,r){
 for(let j=0;j<3;j++){
  const lo=Math.min(t.a[j],t.b[j],t.a[j]+t.delta[j],t.b[j]+t.delta[j])-t.radius,hi=Math.max(t.a[j],t.b[j],t.a[j]+t.delta[j],t.b[j]+t.delta[j])+t.radius;
  if(lo>Math.max(p0[j],p1[j])+r||hi<Math.min(p0[j],p1[j])-r)return false;
 }
 return true;
}
for(let scene=0;scene<100;scene++){
 const targets=Array.from({length:128},(_,slot)=>{const a=pos();return {slot,generation:scene+1,a,b:[a[0]+rnd()*2,a[1]+2,a[2]-rnd()*2],delta:move(),radius:.1+rnd()};});
 const s=createDynamicCcdSnapshot(targets,{cellSize:.5+rnd()*8,maxCellsPerTarget:1+Math.floor(rnd()*128),maxReferences:Math.floor(rnd()*1500),maxCellsPerQuery:1+Math.floor(rnd()*4096)});
 for(let j=0;j<20;j++){
  const p0=pos(),p1=pos(),r=.01+rnd(),result=s.query(p0,p1,r),ids=result.targets.map(x=>x.slot),expected=targets.filter(t=>overlapReference(t,p0,p1,r)).map(t=>t.slot);
  check('no AABB omissions '+scene+':'+j,expected.every(id=>ids.includes(id)));
  check('unique stable order '+scene+':'+j,new Set(ids).size===ids.length&&ids.every((id,k)=>k===0||ids[k-1]<id));
  check('count valid '+scene+':'+j,result.stats.candidates===ids.length&&result.stats.scanned>=ids.length&&result.stats.scanned<=targets.length);
 }
}
console.log('ASTRA dynamic broadphase QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
