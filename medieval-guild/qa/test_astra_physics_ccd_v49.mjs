// node medieval-guild/qa/test_astra_physics_ccd_v49.mjs
import {sweepTranslatedCapsule,sweepSphereOBB,sweepWorldBounds,createTargetGenerations,createProjectileLedger,traceProjectile} from '../src/dungeon/astra_physics_ccd_v49.js';
let pass=0,fail=0;
const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
const near=(a,b,e=1e-8)=>Number.isFinite(a)&&Math.abs(a-b)<=e;
const throws=f=>{try{f();return false;}catch{return true;}};
const capsule=(x,z=0,delta=[0,0,0],slot=0,generation=1)=>({a:[x,0,z],b:[x,2,z],radius:.25,delta,slot,generation});
const box=(x,z=0,yaw=0)=>({center:[x,1,z],half:[.05,2,2],yaw});
const start=[-2,1,0],end=[2,1,0],r=.1;
const crossing=sweepTranslatedCapsule(start,end,capsule(0,-2,[0,0,4]),r);
check('moving crossing',near(crossing?.t,.5-.35/Math.sqrt(32)));
check('stationary miss',sweepTranslatedCapsule(start,end,capsule(0,2),r)===null);
check('relative co-motion miss',sweepTranslatedCapsule(start,end,capsule(0,0,[4,0,0]),r)===null);
check('moving into stationary',near(sweepTranslatedCapsule([0,1,0],[0,1,0],capsule(-2,0,[4,0,0]),r)?.t,.4125));
check('static capsule',near(sweepTranslatedCapsule(start,end,capsule(0),r)?.t,.4125));
check('initial inside',sweepTranslatedCapsule([0,1,0],end,capsule(0),r)?.t===0);
check('end contact',near(sweepTranslatedCapsule([-1.35,1,0],[-.35,1,0],capsule(0),r)?.t,1));
check('sphere cap tangent',near(sweepTranslatedCapsule([-2,2.35,0],[2,2.35,0],capsule(0),r)?.t,.5,1e-7));
check('near tangent miss',sweepTranslatedCapsule([-2,2.350001,0],[2,2.350001,0],capsule(0),r)===null);
check('zero segment sphere',near(sweepTranslatedCapsule(start,end,{a:[0,1,0],b:[0,1,0],radius:.25},r)?.t,.4125));
check('wall earliest',near(sweepSphereOBB(start,end,box(0),r)?.t,.4625));
check('thin high speed',near(sweepSphereOBB([-1000,1,0],[1000,1,0],{center:[0,1,0],half:[.001,2,2]},.02)?.t,.4999895));
check('rotated box',near(sweepSphereOBB(start,end,box(0,0,Math.PI/4),r)?.t,(2-.15*Math.SQRT2)/4));
check('rounded corner false positive avoided',sweepSphereOBB([1.09,1.09,0],[1.09,1.09,0],{center:[0,0,0],half:[1,1,1]},.1)===null);
check('rounded corner actual hit',sweepSphereOBB([1.06,1.06,0],[1.06,1.06,0],{center:[0,0,0],half:[1,1,1]},.1)?.t===0);
check('bounds endpoint',near(sweepWorldBounds([0,0,0],[.9,0,0],{min:[-1,-1,-1],max:[1,1,1]},.1)?.t,1));
check('bounds initial outside',sweepWorldBounds([2,0,0],[0,0,0],{min:[-1,-1,-1],max:[1,1,1]},.1)?.t===0);
const gen=createTargetGenerations(8),ledger=createProjectileLedger(),g1=gen.allocate(0);
check('first generation',g1===1);check('record first hit',ledger.record(0,g1));check('same hit blocked',!ledger.record(0,g1));
check('remove first',gen.remove(0,g1));const g2=gen.allocate(0);check('reuse generation',g2===2&&!ledger.has(0,g2));
check('stale remove rejected',!gen.remove(0,g1)&&gen.isCurrent(0,g2));
check('new actor hit',traceProjectile({p0:start,p1:end,radius:r,targets:[capsule(0,0,[0,0,0],0,g2)],ledger}).hits.length===1);
check('query pure',!ledger.has(0,g2));ledger.record(0,g2);
check('stale hit rejected',!ledger.record(0,g1)&&ledger.has(0,g1));ledger.clear();
const query=(targets,walls,pierce=0)=>traceProjectile({p0:start,p1:end,radius:r,targets,walls,pierce});
check('wall before actor',query([capsule(1)],[box(0)]).stop.kind==='wall');
check('actor before wall',query([capsule(-1)],[box(0)]).stop.kind==='actor');
check('wall tie wins',query([capsule(0)],[box(-.2)]).stop.kind==='wall');
check('pierce then wall',query([capsule(-1,0,[0,0,0],1),capsule(1,0,[0,0,0],2)],[box(0)],2).hits.length===1);
check('pierce exhausted',query([capsule(-1,0,[0,0,0],1),capsule(1,0,[0,0,0],2)],[],1).stop.slot===2);
check('no wall no target',query([],[]).stop===null);
check('duplicate live slots',throws(()=>query([capsule(0),capsule(1)],[])));
check('nan rejects',throws(()=>sweepTranslatedCapsule([NaN,0,0],end,capsule(0),r)));
check('sparse vector rejects',throws(()=>sweepTranslatedCapsule(new Array(3),end,capsule(0),r)));
check('negative radius rejects',throws(()=>sweepSphereOBB(start,end,box(0),-1)));
check('invalid generation rejects',throws(()=>ledger.record(0,0)));
let seed=4217;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const rv=()=>[rand()*12-6,rand()*12-6,rand()*12-6];
const len=v=>Math.hypot(...v),sub=(a,b)=>a.map((x,i)=>x-b[i]),add=(a,b)=>a.map((x,i)=>x+b[i]),mul=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0),at=(a,b,t)=>add(a,mul(sub(b,a),t));
function distCaps(p,a,b){const e=sub(b,a),w=sub(p,a),ee=dot(e,e);return len(sub(w,mul(e,ee?Math.max(0,Math.min(1,dot(w,e)/ee)):0)));}
for(let i=0;i<1000;i++){
 const a=rv(),b=rv(),delta=rv(),p0=rv(),p1=rv(),radius=.1+rand()*1.2,rr=.05+rand()*.4;
 const h=sweepTranslatedCapsule(p0,p1,{a,b,delta,radius},rr);
 const distance=t=>distCaps(sub(at(p0,p1,t),mul(delta,t)),a,b);
 let sampled=false;for(let j=0;j<=256;j++)if(distance(j/256)<=radius+rr){sampled=true;break;}
 check('capsule no sampled miss '+i,!sampled||!!h);
 if(h){check('capsule contact valid '+i,h.t>=0&&h.t<=1&&distance(h.t)<=radius+rr+1e-8);check('capsule first contact '+i,h.t===0||distance(Math.max(0,h.t-1e-6))>=radius+rr-1e-8);}
 const offset=rv(),boost=rv(),shifted=sweepTranslatedCapsule(add(p0,offset),add(add(p1,offset),boost),{a:add(a,offset),b:add(b,offset),delta:add(delta,boost),radius},rr);
 check('Galilean invariance '+i,!!h===!!shifted&&(!h||near(h.t,shifted.t)));
}
for(let i=0;i<1000;i++){
 const p0=rv(),p1=rv(),center=rv(),half=[.02+rand(),.02+rand(),.02+rand()],yaw=rand()*6.28,rr=.05+rand();
 const h=sweepSphereOBB(p0,p1,{center,half,yaw},rr);
 const c=Math.cos(yaw),s=Math.sin(yaw);
 const distance=t=>{const p=sub(at(p0,p1,t),center),q=[c*p[0]-s*p[2],p[1],s*p[0]+c*p[2]];return len(q.map((x,j)=>Math.max(0,Math.abs(x)-half[j])));};
 let sampled=false;for(let j=0;j<=256;j++)if(distance(j/256)<=rr){sampled=true;break;}
 check('box no sampled miss '+i,!sampled||!!h);
 if(h){check('box valid contact '+i,distance(h.t)<=rr+1e-8);check('box first contact '+i,h.t===0||distance(Math.max(0,h.t-1e-6))>=rr-1e-8);}
}
console.log('ASTRA physics QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
