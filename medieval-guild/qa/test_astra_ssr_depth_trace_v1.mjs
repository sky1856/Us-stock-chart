import assert from 'node:assert/strict';
import {buildSSRDepthHierarchy as build,traceSSRDepth as trace} from '../src/dungeon/astra_ssr_depth_trace_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
let seed=931;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
// Independent exhaustive pixel slab oracle; no hierarchy or pruning.
function oracle(w,h,depth,o){
 let best=null;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,z=depth[i];if(z===0)continue;
  const lo=[x,y,z],hi=[x+1,y+1,z+o.thickness];
  let a=o.minT,b=o.maxT;
  for(let k=0;k<3;k++){
   const f=o.from[k],d=o.to[k]-f;
   if(d===0){if(f<lo[k]||f>hi[k]){a=Infinity;break;}}
   else{const u=(lo[k]-f)/d,v=(hi[k]-f)/d;a=Math.max(a,Math.min(u,v));b=Math.min(b,Math.max(u,v));}
  }
  if(a<=b&&(!best||a<best.t))best={index:i,t:a,depth:z};
 }
 return best;
}
function compare(w,h,depth,o,tree=build({width:w,height:h,depth})){
 const a=trace(tree,o),b=oracle(w,h,depth,o);
 ok(a.hit===!!b,'hit equivalence');
 if(b){ok(a.candidate.index===b.index,'first hit');ok(Math.abs(a.candidate.t-b.t)<1e-12,'hit t');ok(a.candidate.depth===b.depth,'depth');}
 ok(a.leavesTested<=w*h);return a;
}
const simple={from:[-1,.5,1],to:[5,.5,7],thickness:.1,minT:0,maxT:1};
ok(compare(4,1,[0,3,0,0],simple).hit);
ok(!compare(4,1,[0,0,0,0],simple).hit);
const edge={from:[1,1,2],to:[1,1,2],thickness:0,minT:0,maxT:1};
ok(compare(2,2,[2,2,2,2],edge).candidate.index===0);
for(let i=0;i<300;i++){
 const w=1+Math.floor(rand()*19),h=1+Math.floor(rand()*19);
 const depth=Array.from({length:w*h},()=>rand()<.3?0:1+Math.floor(rand()*30)/3);
 const tree=build({width:w,height:h,depth});
 for(let j=0;j<30;j++){
  const p=()=>[(rand()*1.6-.3)*w,(rand()*1.6-.3)*h,rand()*14];
  const from=p(),to=p();if(j%7===0)to[0]=from[0];if(j%11===0)to[2]=from[2];
  compare(w,h,depth,{from,to,thickness:j%5===0?0:rand()*.5,minT:j%4===0?.1:0,maxT:j%3===0?.8:1},tree);
 }
}
const w=128,h=128,depth=new Float64Array(w*h).fill(100);
depth[64*w+64]=5;
const sample={from:[0,64.5,5],to:[127.9,64.5,5],thickness:0,minT:0,maxT:1};
const r=compare(w,h,depth,sample);ok(r.hit&&r.leavesTested===1);ok(r.nodesVisited<100);
const snapshot=build({width:1,height:1,depth:[2]});
ok(Object.isFrozen(snapshot.root));
for(const d of [[NaN],[-1],[Infinity],new Array(1)]){assert.throws(()=>build({width:1,height:1,depth:d}),RangeError);checks++;}
assert.throws(()=>trace(snapshot,{from:[0,0,0],to:[1,1,1],minT:.9,maxT:.1}),RangeError);checks++;
console.log('PASS '+checks+' checks; 9000 randomized rays; sparse example nodes='+r.nodesVisited+', leaves='+r.leavesTested+' vs exhaustive '+w*h);

const custom=[2];custom[Symbol.iterator]=function*(){};
const ray={from:[.5,.5,1],to:[.5,.5,3],thickness:0,minT:0,maxT:1};
ok(trace(build({width:1,height:1,depth:custom}),ray).hit,'iterator ignored');
let called=0;const getter=[2];Object.defineProperty(getter,'0',{get(){called++;return 2;}});
assert.throws(()=>build({width:1,height:1,depth:getter}),RangeError);checks++;ok(called===0);
const typed=new Float32Array([2]);typed[Symbol.iterator]=()=>{throw Error('must not run');};
ok(trace(build({width:1,height:1,depth:typed}),ray).hit);
const inherited=new Array(1);Object.setPrototypeOf(inherited,{0:2});
assert.throws(()=>build({width:1,height:1,depth:inherited}),RangeError);checks++;
console.log('Fixed indexed snapshot PASS; total '+checks);
